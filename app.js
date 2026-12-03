(() => {
  const DEFAULT_TITLE = "January 20, 2027";
  const DEFAULT_DATE_ISO = "2027-01-20T00:00:00";
  const PROGRESS_START_MS = new Date(2026, 0, 1, 0, 0, 0, 0).getTime();

  let useUTC = false;
  let soundEnabled = false;
  let zenMode = false;
  let activeMode = "countdown"; // "countdown" | "timer"
  let customTitle = DEFAULT_TITLE;
  let customTargetMs = null; // null = default Jan 20, 2027
  let lastSecondTick = -1;
  let countdownFinishedChimed = false;

  // Timer state
  let timerTotalMs = 5 * 60 * 1000;
  let timerRemainingMs = timerTotalMs;
  let timerRunning = false;
  let timerLastPerf = 0;

  // Web Audio API
  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playTick() {
    if (!soundEnabled || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + 0.04);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  function playChime() {
    if (!soundEnabled || !audioCtx) return;
    const now = audioCtx.currentTime;
    [220, 277.18, 329.63].forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.linearRampToValueAtTime(0.12, now + idx * 0.12 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 1.8);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 1.85);
    });
  }

  const els = {
    modeCountdown: document.getElementById("mode-countdown"),
    modeTimer: document.getElementById("mode-timer"),
    countdownView: document.getElementById("countdown-view"),
    timerView: document.getElementById("timer-view"),
    countdownControls: document.getElementById("countdown-controls"),
    modeBadge: document.getElementById("mode-badge"),
    eventTitle: document.getElementById("event-title"),
    targetInfo: document.getElementById("target-info"),
    tzToggle: document.getElementById("tz-toggle"),
    customizeToggle: document.getElementById("customize-toggle"),
    shareBtn: document.getElementById("share-btn"),
    customForm: document.getElementById("custom-form"),
    customTitleInput: document.getElementById("custom-title-input"),
    customDateInput: document.getElementById("custom-date-input"),
    resetTargetBtn: document.getElementById("reset-target-btn"),
    soundToggle: document.getElementById("sound-toggle"),
    zenToggle: document.getElementById("zen-toggle"),
    exitZen: document.getElementById("exit-zen"),
    progressPct: document.getElementById("progress-pct"),
    progressFill: document.getElementById("progress-fill"),
    milestoneText: document.getElementById("milestone-text"),
    bdMonths: document.getElementById("bd-months"),
    bdWeeks: document.getElementById("bd-weeks"),
    bdDays: document.getElementById("bd-days"),
    bdHours: document.getElementById("bd-hours"),
    bdMinutes: document.getElementById("bd-minutes"),
    bdSeconds: document.getElementById("bd-seconds"),
    bdMs: document.getElementById("bd-ms"),
    totMonths: document.getElementById("tot-months"),
    totWeeks: document.getElementById("tot-weeks"),
    totDays: document.getElementById("tot-days"),
    totHours: document.getElementById("tot-hours"),
    totMinutes: document.getElementById("tot-minutes"),
    totSeconds: document.getElementById("tot-seconds"),
    nowDisplay: document.getElementById("now-display"),
    statusMessage: document.getElementById("status-message"),
    timerHms: document.getElementById("timer-hms"),
    timerMs: document.getElementById("timer-ms"),
    timerProgressFill: document.getElementById("timer-progress-fill"),
    tHrs: document.getElementById("t-hrs"),
    tMin: document.getElementById("t-min"),
    tSec: document.getElementById("t-sec"),
    timerStart: document.getElementById("timer-start"),
    timerPause: document.getElementById("timer-pause"),
    timerReset: document.getElementById("timer-reset"),
  };

  // Load URL params if present
  const params = new URLSearchParams(window.location.search);
  if (params.get("title")) {
    customTitle = params.get("title");
  }
  if (params.get("date")) {
    const parsed = new Date(params.get("date"));
    if (!Number.isNaN(parsed.getTime())) {
      customTargetMs = parsed.getTime();
    }
  }

  function getTargetDate() {
    if (customTargetMs !== null) {
      return new Date(customTargetMs);
    }
    if (useUTC) {
      return new Date(Date.UTC(2027, 0, 20, 0, 0, 0, 0));
    }
    return new Date(2027, 0, 20, 0, 0, 0, 0);
  }

  function addMonths(date, months, utc) {
    const d = new Date(date.getTime());
    if (utc) {
      d.setUTCMonth(d.getUTCMonth() + months);
    } else {
      d.setMonth(d.getMonth() + months);
    }
    return d;
  }

  function calculateCalendarBreakdown(now, target, utc) {
    if (now >= target) {
      return { months: 0, weeks: 0, days: 0, hours: 0, minutes: 0, seconds: 0, ms: 0 };
    }
    let months = 0;
    while (true) {
      const next = addMonths(now, months + 1, utc);
      if (next <= target) {
        months++;
      } else {
        break;
      }
    }
    const afterMonths = addMonths(now, months, utc);
    let rem = target.getTime() - afterMonths.getTime();

    const msPerSec = 1000;
    const msPerMin = 60 * msPerSec;
    const msPerHr = 60 * msPerMin;
    const msPerDay = 24 * msPerHr;
    const msPerWeek = 7 * msPerDay;

    const weeks = Math.floor(rem / msPerWeek); rem %= msPerWeek;
    const days = Math.floor(rem / msPerDay); rem %= msPerDay;
    const hours = Math.floor(rem / msPerHr); rem %= msPerHr;
    const minutes = Math.floor(rem / msPerMin); rem %= msPerMin;
    const seconds = Math.floor(rem / msPerSec); rem %= msPerSec;

    return { months, weeks, days, hours, minutes, seconds, ms: rem };
  }

  function formatNumber(num, decimals = 0) {
    return num.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function pad3(n) {
    return String(n).padStart(3, "0");
  }

  function updateMilestone(totalSeconds) {
    if (totalSeconds <= 0) {
      els.milestoneText.textContent = "Target reached";
      return;
    }
    const milestones = [
      { sec: 60, label: "60 seconds left" },
      { sec: 3600, label: "1 hour left" },
      { sec: 86400, label: "24 hours left" },
      { sec: 7 * 86400, label: "7 days left" },
      { sec: 14 * 86400, label: "14 days left" },
      { sec: 1000000, label: "1,000,000 seconds left" },
      { sec: 30 * 86400, label: "30 days left" },
      { sec: 45 * 86400, label: "45 days left" },
      { sec: 60 * 86400, label: "60 days left" },
    ];
    let next = null;
    for (const m of milestones) {
      if (totalSeconds > m.sec) {
        next = m;
        break;
      }
    }
    if (!next) {
      els.milestoneText.textContent = "Final stretch (< 60s)";
    } else {
      const diff = totalSeconds - next.sec;
      const d = Math.floor(diff / 86400);
      const h = Math.floor((diff % 86400) / 3600);
      els.milestoneText.textContent = `${next.label} (in ${d}d ${h}h)`;
    }
  }

  function updateHeaderDisplay() {
    if (activeMode === "timer") {
      els.modeBadge.textContent = "Atmospheric Timer";
      els.eventTitle.textContent = "Countdown Timer";
      els.targetInfo.textContent = "Set a duration and start";
      return;
    }
    els.modeBadge.textContent = "Live Exact Countdown";
    els.eventTitle.textContent = customTitle;
    const target = getTargetDate();
    els.targetInfo.textContent = `Target: ${
      useUTC ? target.toUTCString() : target.toLocaleString()
    }`;
  }

  function updateCountdown(now) {
    const target = getTargetDate();
    const diffMs = Math.max(0, target.getTime() - now.getTime());
    const breakdown = calculateCalendarBreakdown(now, target, useUTC);

    els.bdMonths.textContent = breakdown.months;
    els.bdWeeks.textContent = breakdown.weeks;
    els.bdDays.textContent = breakdown.days;
    els.bdHours.textContent = pad2(breakdown.hours);
    els.bdMinutes.textContent = pad2(breakdown.minutes);
    els.bdSeconds.textContent = pad2(breakdown.seconds);
    els.bdMs.textContent = pad3(breakdown.ms);

    const totalSeconds = diffMs / 1000;
    const totalMinutes = totalSeconds / 60;
    const totalHours = totalMinutes / 60;
    const totalDays = totalHours / 24;
    const totalWeeks = totalDays / 7;
    const totalMonths = totalDays / 30.436875;

    els.totMonths.textContent = formatNumber(totalMonths, 2);
    els.totWeeks.textContent = formatNumber(totalWeeks, 2);
    els.totDays.textContent = formatNumber(totalDays, 2);
    els.totHours.textContent = formatNumber(totalHours, 2);
    els.totMinutes.textContent = formatNumber(totalMinutes, 1);
    els.totSeconds.textContent = formatNumber(Math.floor(totalSeconds), 0);

    // Progress bar
    const startMs = Math.min(PROGRESS_START_MS, target.getTime() - 1000);
    const span = Math.max(1, target.getTime() - startMs);
    const pct = Math.min(100, Math.max(0, ((now.getTime() - startMs) / span) * 100));
    els.progressPct.textContent = `${pct.toFixed(4)}%`;
    els.progressFill.style.width = `${pct}%`;

    updateMilestone(Math.floor(totalSeconds));

    els.nowDisplay.textContent = `Current time: ${
      useUTC ? now.toUTCString() : now.toLocaleString()
    }`;

    const secFloor = Math.floor(totalSeconds);
    if (secFloor !== lastSecondTick) {
      lastSecondTick = secFloor;
      if (diffMs > 0 && activeMode === "countdown") {
        playTick();
      }
      if (activeMode === "countdown") {
        document.title =
          diffMs === 0
            ? `0d 00h 00m 00s — ${customTitle}`
            : `${Math.floor(totalDays)}d ${pad2(breakdown.hours)}h ${pad2(breakdown.minutes)}m ${pad2(breakdown.seconds)}s — ${customTitle}`;
      }
    }

    if (diffMs === 0) {
      els.statusMessage.textContent = `${customTitle} has arrived.`;
      if (!countdownFinishedChimed) {
        countdownFinishedChimed = true;
        playChime();
      }
    } else {
      els.statusMessage.textContent = "";
      countdownFinishedChimed = false;
    }
  }

  function renderTimer() {
    const clamped = Math.max(0, timerRemainingMs);
    const totalSec = Math.floor(clamped / 1000);
    const ms = Math.floor(clamped % 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;

    els.timerHms.textContent = `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
    els.timerMs.textContent = `.${pad3(ms)}`;

    const pct = timerTotalMs > 0 ? (clamped / timerTotalMs) * 100 : 0;
    els.timerProgressFill.style.width = `${pct}%`;

    if (activeMode === "timer") {
      document.title = `${pad2(h)}:${pad2(m)}:${pad2(s)} — Timer`;
    }
  }

  function syncTimerFromInputs() {
    const h = Math.max(0, parseInt(els.tHrs.value, 10) || 0);
    const m = Math.max(0, Math.min(59, parseInt(els.tMin.value, 10) || 0));
    const s = Math.max(0, Math.min(59, parseInt(els.tSec.value, 10) || 0));
    timerTotalMs = (h * 3600 + m * 60 + s) * 1000;
    timerRemainingMs = timerTotalMs;
    renderTimer();
  }

  // Event listeners
  els.modeCountdown.addEventListener("click", () => {
    activeMode = "countdown";
    els.modeCountdown.classList.add("active");
    els.modeTimer.classList.remove("active");
    els.countdownView.classList.remove("hidden");
    els.countdownControls.classList.remove("hidden");
    els.timerView.classList.add("hidden");
    updateHeaderDisplay();
  });

  els.modeTimer.addEventListener("click", () => {
    activeMode = "timer";
    els.modeTimer.classList.add("active");
    els.modeCountdown.classList.remove("active");
    els.timerView.classList.remove("hidden");
    els.countdownView.classList.add("hidden");
    els.countdownControls.classList.add("hidden");
    els.customForm.classList.add("hidden");
    updateHeaderDisplay();
    renderTimer();
  });

  els.tzToggle.addEventListener("click", () => {
    useUTC = !useUTC;
    els.tzToggle.textContent = useUTC ? "Switch to Local Time" : "Switch to UTC";
    updateHeaderDisplay();
  });

  els.customizeToggle.addEventListener("click", () => {
    els.customForm.classList.toggle("hidden");
    els.customTitleInput.value = customTitle;
  });

  els.customForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const t = els.customTitleInput.value.trim();
    if (t) customTitle = t;
    if (els.customDateInput.value) {
      const d = new Date(els.customDateInput.value);
      if (!Number.isNaN(d.getTime())) {
        customTargetMs = d.getTime();
      }
    }
    els.customForm.classList.add("hidden");
    updateHeaderDisplay();
  });

  els.resetTargetBtn.addEventListener("click", () => {
    customTitle = DEFAULT_TITLE;
    customTargetMs = null;
    els.customForm.classList.add("hidden");
    window.history.replaceState({}, "", window.location.pathname);
    updateHeaderDisplay();
  });

  els.shareBtn.addEventListener("click", async () => {
    const url = new URL(window.location.href);
    url.searchParams.set("title", customTitle);
    url.searchParams.set("date", getTargetDate().toISOString());
    try {
      await navigator.clipboard.writeText(url.toString());
      els.shareBtn.textContent = "Copied!";
      setTimeout(() => (els.shareBtn.textContent = "Copy Share Link"), 1800);
    } catch {
      els.shareBtn.textContent = "Copy failed";
    }
  });

  els.soundToggle.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    if (soundEnabled) ensureAudio();
    els.soundToggle.textContent = soundEnabled ? "Sound: On" : "Sound: Off";
  });

  function setZen(enabled) {
    zenMode = enabled;
    document.body.classList.toggle("zen-mode", zenMode);
    els.exitZen.classList.toggle("hidden", !zenMode);
  }

  els.zenToggle.addEventListener("click", () => setZen(!zenMode));
  els.exitZen.addEventListener("click", () => setZen(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && zenMode) setZen(false);
  });

  // Timer controls
  [els.tHrs, els.tMin, els.tSec].forEach((inp) => {
    inp.addEventListener("change", () => {
      if (!timerRunning) syncTimerFromInputs();
    });
  });

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sec = parseInt(btn.dataset.sec, 10);
      els.tHrs.value = Math.floor(sec / 3600);
      els.tMin.value = Math.floor((sec % 3600) / 60);
      els.tSec.value = sec % 60;
      if (!timerRunning) syncTimerFromInputs();
    });
  });

  els.timerStart.addEventListener("click", () => {
    if (timerRemainingMs <= 0) syncTimerFromInputs();
    if (timerRemainingMs <= 0) return;
    if (soundEnabled) ensureAudio();
    timerRunning = true;
    timerLastPerf = performance.now();
    els.timerStart.disabled = true;
    els.timerPause.disabled = false;
  });

  els.timerPause.addEventListener("click", () => {
    timerRunning = false;
    els.timerStart.disabled = false;
    els.timerPause.disabled = true;
  });

  els.timerReset.addEventListener("click", () => {
    timerRunning = false;
    els.timerStart.disabled = false;
    els.timerPause.disabled = true;
    syncTimerFromInputs();
  });

  function loop(perfNow) {
    const now = new Date();
    updateCountdown(now);

    if (timerRunning) {
      const dt = perfNow - timerLastPerf;
      timerLastPerf = perfNow;
      timerRemainingMs = Math.max(0, timerRemainingMs - dt);
      renderTimer();
      if (timerRemainingMs === 0) {
        timerRunning = false;
        els.timerStart.disabled = false;
        els.timerPause.disabled = true;
        playChime();
      }
    }

    requestAnimationFrame(loop);
  }

  updateHeaderDisplay();
  renderTimer();
  requestAnimationFrame(loop);
})();
