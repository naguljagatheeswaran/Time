(() => {
  const DEFAULT_TITLE = "January 20, 2027";
  const PROGRESS_START_MS = new Date(2026, 0, 1, 0, 0, 0, 0).getTime();

  const STORAGE_KEYS = {
    deadlines: "tc_deadlines_v1",
    tasks: "tc_tasks_v1",
    focusPrefix: "tc_focus_",
  };

  let useUTC = false;
  let soundEnabled = false;
  let zenMode = false;
  let activeMode = "countdown"; // "countdown" | "timer"
  let customTitle = DEFAULT_TITLE;
  let customTargetMs = null;
  let lastSecondTick = -1;
  let countdownFinishedChimed = false;

  // Timer & Pomodoro state
  let timerTotalMs = 5 * 60 * 1000;
  let timerRemainingMs = timerTotalMs;
  let timerRunning = false;
  let timerLastPerf = 0;

  let pomoEnabled = false;
  let pomoPhase = "focus"; // "focus" | "break"
  let pomoSession = 1;
  const POMO_FOCUS_MS = 25 * 60 * 1000;
  const POMO_BREAK_MS = 5 * 60 * 1000;
  const POMO_MAX_SESSIONS = 4;

  // Daily focus tracker (accumulated ms)
  let focusAccumMs = 0;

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
    saveDeadlineBtn: document.getElementById("save-deadline-btn"),
    shareBtn: document.getElementById("share-btn"),
    customForm: document.getElementById("custom-form"),
    customTitleInput: document.getElementById("custom-title-input"),
    customDateInput: document.getElementById("custom-date-input"),
    resetTargetBtn: document.getElementById("reset-target-btn"),
    deadlinesCard: document.getElementById("deadlines-card"),
    deadlinesList: document.getElementById("deadlines-list"),
    soundToggle: document.getElementById("sound-toggle"),
    themeToggle: document.getElementById("theme-toggle"),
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
    pomodoroToggle: document.getElementById("pomodoro-toggle"),
    pomodoroStatus: document.getElementById("pomodoro-status"),
    dailyFocusBadge: document.getElementById("daily-focus-badge"),
    timerHms: document.getElementById("timer-hms"),
    timerMs: document.getElementById("timer-ms"),
    timerProgressFill: document.getElementById("timer-progress-fill"),
    timerInputs: document.getElementById("timer-inputs"),
    timerPresets: document.getElementById("timer-presets"),
    tHrs: document.getElementById("t-hrs"),
    tMin: document.getElementById("t-min"),
    tSec: document.getElementById("t-sec"),
    timerStart: document.getElementById("timer-start"),
    timerPause: document.getElementById("timer-pause"),
    timerReset: document.getElementById("timer-reset"),
    taskForm: document.getElementById("task-form"),
    taskInput: document.getElementById("task-input"),
    taskList: document.getElementById("task-list"),
    clearDoneTasks: document.getElementById("clear-done-tasks"),
  };

  // Load URL params if present
  const params = new URLSearchParams(window.location.search);
  if (params.get("title")) customTitle = params.get("title");
  if (params.get("date")) {
    const parsed = new Date(params.get("date"));
    if (!Number.isNaN(parsed.getTime())) customTargetMs = parsed.getTime();
  }

  // --- Daily Focus Tracker ---
  function todayKey() {
    const d = new Date();
    return `${STORAGE_KEYS.focusPrefix}${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function loadDailyFocus() {
    try {
      const saved = parseInt(localStorage.getItem(todayKey()) || "0", 10);
      focusAccumMs = Number.isFinite(saved) ? saved : 0;
    } catch {
      focusAccumMs = 0;
    }
    renderDailyFocus();
  }

  function saveDailyFocus() {
    try {
      localStorage.setItem(todayKey(), String(Math.floor(focusAccumMs)));
    } catch {}
  }

  function renderDailyFocus() {
    const totalMin = Math.floor(focusAccumMs / 60000);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    els.dailyFocusBadge.textContent =
      h > 0 ? `Focused today: ${h}h ${m}m` : `Focused today: ${m}m`;
  }

  // --- Saved Deadlines ---
  function loadDeadlines() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.deadlines) || "[]");
    } catch {
      return [];
    }
  }

  function saveDeadlines(list) {
    try {
      localStorage.setItem(STORAGE_KEYS.deadlines, JSON.stringify(list));
    } catch {}
  }

  function renderDeadlines() {
    const list = loadDeadlines();
    if (list.length === 0) {
      els.deadlinesCard.classList.add("hidden");
      return;
    }
    els.deadlinesCard.classList.remove("hidden");
    els.deadlinesList.innerHTML = "";
    const nowMs = Date.now();
    list.forEach((item, idx) => {
      const daysLeft = Math.max(0, Math.ceil((item.ms - nowMs) / 86400000));
      const chip = document.createElement("div");
      chip.className = "deadline-chip";
      if (customTargetMs === item.ms && customTitle === item.title) {
        chip.classList.add("active");
      }
      chip.innerHTML = `<span>${escapeHtml(item.title)}</span><span class="dl-days">${daysLeft}d</span><button type="button" class="dl-del" title="Remove">&times;</button>`;
      chip.addEventListener("click", (e) => {
        if (e.target.classList.contains("dl-del")) {
          const next = loadDeadlines().filter((_, i) => i !== idx);
          saveDeadlines(next);
          renderDeadlines();
          return;
        }
        customTitle = item.title;
        customTargetMs = item.ms;
        updateHeaderDisplay();
        renderDeadlines();
      });
      els.deadlinesList.appendChild(chip);
    });
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));
  }

  // --- Study Task Checklist ---
  function loadTasks() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.tasks) || "[]");
    } catch {
      return [];
    }
  }

  function saveTasks(list) {
    try {
      localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(list));
    } catch {}
  }

  function renderTasks() {
    const tasks = loadTasks();
    els.taskList.innerHTML = "";
    tasks.forEach((task, idx) => {
      const li = document.createElement("li");
      li.className = `task-item${task.done ? " done" : ""}`;
      li.innerHTML = `<label><input type="checkbox" ${task.done ? "checked" : ""} /><span>${escapeHtml(task.text)}</span></label><button type="button" class="task-del" title="Delete">&times;</button>`;
      li.querySelector("input").addEventListener("change", (e) => {
        const list = loadTasks();
        list[idx].done = e.target.checked;
        saveTasks(list);
        renderTasks();
      });
      li.querySelector(".task-del").addEventListener("click", () => {
        const list = loadTasks().filter((_, i) => i !== idx);
        saveTasks(list);
        renderTasks();
      });
      els.taskList.appendChild(li);
    });
  }

  function getTargetDate() {
    if (customTargetMs !== null) return new Date(customTargetMs);
    if (useUTC) return new Date(Date.UTC(2027, 0, 20, 0, 0, 0, 0));
    return new Date(2027, 0, 20, 0, 0, 0, 0);
  }

  function addMonths(date, months, utc) {
    const d = new Date(date.getTime());
    if (utc) d.setUTCMonth(d.getUTCMonth() + months);
    else d.setMonth(d.getMonth() + months);
    return d;
  }

  function calculateCalendarBreakdown(now, target, utc) {
    if (now >= target) {
      return { months: 0, weeks: 0, days: 0, hours: 0, minutes: 0, seconds: 0, ms: 0 };
    }
    let months = 0;
    while (true) {
      const next = addMonths(now, months + 1, utc);
      if (next <= target) months++;
      else break;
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

  function pad2(n) { return String(n).padStart(2, "0"); }
  function pad3(n) { return String(n).padStart(3, "0"); }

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
      els.modeBadge.textContent = pomoEnabled ? "Pomodoro Cycle" : "Focus Timer";
      els.eventTitle.textContent = pomoEnabled
        ? (pomoPhase === "focus" ? "Focus Session" : "Short Break")
        : "Countdown Timer";
      els.targetInfo.textContent = pomoEnabled
        ? `Session ${pomoSession} of ${POMO_MAX_SESSIONS}`
        : "Set a duration and start";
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
      if (diffMs > 0 && activeMode === "countdown") playTick();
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
      const label = pomoEnabled ? (pomoPhase === "focus" ? "Focus" : "Break") : "Timer";
      document.title = `${pad2(h)}:${pad2(m)}:${pad2(s)} — ${label}`;
    }
  }

  function syncTimerFromInputs() {
    if (pomoEnabled) {
      timerTotalMs = pomoPhase === "focus" ? POMO_FOCUS_MS : POMO_BREAK_MS;
      timerRemainingMs = timerTotalMs;
      renderTimer();
      return;
    }
    const h = Math.max(0, parseInt(els.tHrs.value, 10) || 0);
    const m = Math.max(0, Math.min(59, parseInt(els.tMin.value, 10) || 0));
    const s = Math.max(0, Math.min(59, parseInt(els.tSec.value, 10) || 0));
    timerTotalMs = (h * 3600 + m * 60 + s) * 1000;
    timerRemainingMs = timerTotalMs;
    renderTimer();
  }

  function updatePomodoroUI() {
    els.pomodoroToggle.textContent = pomoEnabled ? "Pomodoro: On" : "Pomodoro: Off";
    els.pomodoroStatus.classList.toggle("hidden", !pomoEnabled);
    els.timerInputs.classList.toggle("hidden", pomoEnabled);
    els.timerPresets.classList.toggle("hidden", pomoEnabled);
    els.pomodoroStatus.textContent = `${pomoPhase === "focus" ? "Focus" : "Break"} • Session ${pomoSession} / ${POMO_MAX_SESSIONS}`;
    updateHeaderDisplay();
  }

  function startTimer() {
    if (timerRemainingMs <= 0) syncTimerFromInputs();
    if (timerRemainingMs <= 0) return;
    if (soundEnabled) ensureAudio();
    timerRunning = true;
    timerLastPerf = performance.now();
    els.timerStart.disabled = true;
    els.timerPause.disabled = false;
  }

  function pauseTimer() {
    timerRunning = false;
    els.timerStart.disabled = false;
    els.timerPause.disabled = true;
    saveDailyFocus();
  }

  function resetTimer() {
    timerRunning = false;
    els.timerStart.disabled = false;
    els.timerPause.disabled = true;
    if (pomoEnabled) {
      pomoPhase = "focus";
      pomoSession = 1;
      updatePomodoroUI();
    }
    syncTimerFromInputs();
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
      if (!Number.isNaN(d.getTime())) customTargetMs = d.getTime();
    }
    els.customForm.classList.add("hidden");
    updateHeaderDisplay();
    renderDeadlines();
  });

  els.resetTargetBtn.addEventListener("click", () => {
    customTitle = DEFAULT_TITLE;
    customTargetMs = null;
    els.customForm.classList.add("hidden");
    window.history.replaceState({}, "", window.location.pathname);
    updateHeaderDisplay();
    renderDeadlines();
  });

  els.saveDeadlineBtn.addEventListener("click", () => {
    const list = loadDeadlines();
    const ms = getTargetDate().getTime();
    const exists = list.some((d) => d.title === customTitle && d.ms === ms);
    if (!exists) {
      list.push({ title: customTitle, ms });
      saveDeadlines(list);
      renderDeadlines();
    }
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

  // Sky Blue Mode toggle
  function setSkyMode(enabled) {
    document.body.classList.toggle("sky-mode", enabled);
    els.themeToggle.textContent = enabled ? "Black Mode" : "Sky Mode";
    try {
      localStorage.setItem("tc_theme_v1", enabled ? "sky" : "dark");
    } catch {}
  }

  try {
    if (localStorage.getItem("tc_theme_v1") === "sky") {
      setSkyMode(true);
    }
  } catch {}

  els.themeToggle.addEventListener("click", () => {
    setSkyMode(!document.body.classList.contains("sky-mode"));
  });

  // Pomodoro toggle
  els.pomodoroToggle.addEventListener("click", () => {
    pomoEnabled = !pomoEnabled;
    timerRunning = false;
    els.timerStart.disabled = false;
    els.timerPause.disabled = true;
    pomoPhase = "focus";
    pomoSession = 1;
    updatePomodoroUI();
    syncTimerFromInputs();
  });

  // Timer controls
  [els.tHrs, els.tMin, els.tSec].forEach((inp) => {
    inp.addEventListener("change", () => {
      if (!timerRunning && !pomoEnabled) syncTimerFromInputs();
    });
  });

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (pomoEnabled) return;
      const sec = parseInt(btn.dataset.sec, 10);
      els.tHrs.value = Math.floor(sec / 3600);
      els.tMin.value = Math.floor((sec % 3600) / 60);
      els.tSec.value = sec % 60;
      if (!timerRunning) syncTimerFromInputs();
    });
  });

  els.timerStart.addEventListener("click", startTimer);
  els.timerPause.addEventListener("click", pauseTimer);
  els.timerReset.addEventListener("click", resetTimer);

  // Study tasks
  els.taskForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = els.taskInput.value.trim();
    if (!text) return;
    const list = loadTasks();
    list.push({ text, done: false });
    saveTasks(list);
    els.taskInput.value = "";
    renderTasks();
  });

  els.clearDoneTasks.addEventListener("click", () => {
    const list = loadTasks().filter((t) => !t.done);
    saveTasks(list);
    renderTasks();
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    const tag = e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (e.key === "Escape" && zenMode) {
      setZen(false);
    } else if (e.key.toLowerCase() === "z") {
      setZen(!zenMode);
    } else if (e.code === "Space" && activeMode === "timer") {
      e.preventDefault();
      if (timerRunning) pauseTimer();
      else startTimer();
    } else if (e.key.toLowerCase() === "r" && activeMode === "timer") {
      resetTimer();
    }
  });

  let focusSaveCounter = 0;

  function loop(perfNow) {
    const now = new Date();
    updateCountdown(now);

    if (timerRunning) {
      const dt = perfNow - timerLastPerf;
      timerLastPerf = perfNow;
      timerRemainingMs = Math.max(0, timerRemainingMs - dt);

      if (!pomoEnabled || pomoPhase === "focus") {
        focusAccumMs += dt;
        focusSaveCounter += dt;
        if (focusSaveCounter >= 5000) {
          focusSaveCounter = 0;
          saveDailyFocus();
          renderDailyFocus();
        }
      }

      renderTimer();

      if (timerRemainingMs === 0) {
        playChime();
        saveDailyFocus();
        renderDailyFocus();
        if (pomoEnabled) {
          if (pomoPhase === "focus") {
            pomoPhase = "break";
          } else {
            pomoPhase = "focus";
            pomoSession = pomoSession >= POMO_MAX_SESSIONS ? 1 : pomoSession + 1;
          }
          updatePomodoroUI();
          syncTimerFromInputs();
          timerLastPerf = performance.now();
        } else {
          timerRunning = false;
          els.timerStart.disabled = false;
          els.timerPause.disabled = true;
        }
      }
    }

    requestAnimationFrame(loop);
  }

  loadDailyFocus();
  renderDeadlines();
  renderTasks();
  updateHeaderDisplay();
  renderTimer();
  requestAnimationFrame(loop);
})();

// --- 3D Infinite Sky & Drifting Clouds ---
(() => {
  const canvas = document.getElementById("sky-3d");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  let w = 0;
  let h = 0;
  const STAR_COUNT = 220;
  const CLOUD_COUNT = 14;
  const DEPTH = 1000;

  const stars = [];
  const clouds = [];

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }

  function initParticles() {
    stars.length = 0;
    for (let i = 0; i < STAR_COUNT; i++) {
      stars.push({
        x: (Math.random() - 0.5) * 2000,
        y: (Math.random() - 0.5) * 2000,
        z: Math.random() * DEPTH,
        yellow: Math.random() < 0.25,
      });
    }
    clouds.length = 0;
    for (let i = 0; i < CLOUD_COUNT; i++) {
      clouds.push({
        x: (Math.random() - 0.5) * 2200,
        y: (Math.random() - 0.5) * 1400,
        z: Math.random() * DEPTH,
        r: 140 + Math.random() * 180,
        yellow: Math.random() < 0.3,
      });
    }
  }

  function draw() {
    const isSky = document.body.classList.contains("sky-mode");
    if (isSky) {
      ctx.clearRect(0, 0, w, h);
    } else {
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fillRect(0, 0, w, h);
    }

    const cx = w / 2;
    const cy = h / 2;

    // 3D Clouds
    for (const c of clouds) {
      c.z -= isSky ? 0.65 : 0.45;
      if (c.z <= 1) {
        c.z = DEPTH;
        c.x = (Math.random() - 0.5) * 2200;
        c.y = (Math.random() - 0.5) * 1400;
      }
      const scale = 320 / c.z;
      const sx = cx + c.x * scale;
      const sy = cy + c.y * scale;
      const sr = c.r * scale;
      const alpha = isSky
        ? Math.min(0.32, (1 - c.z / DEPTH) * 0.36)
        : Math.min(0.14, (1 - c.z / DEPTH) * 0.16);

      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
      if (isSky) {
        grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
        grad.addColorStop(0.5, `rgba(224, 242, 254, ${alpha * 0.6})`);
      } else if (c.yellow) {
        grad.addColorStop(0, `rgba(250, 204, 21, ${alpha})`);
      } else {
        grad.addColorStop(0, `rgba(180, 180, 200, ${alpha})`);
      }
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3D Stars
    for (const s of stars) {
      s.z -= 1.6;
      if (s.z <= 1) {
        s.z = DEPTH;
        s.x = (Math.random() - 0.5) * 2000;
        s.y = (Math.random() - 0.5) * 2000;
      }
      const scale = 300 / s.z;
      const sx = cx + s.x * scale;
      const sy = cy + s.y * scale;
      const size = Math.max(0.6, (1 - s.z / DEPTH) * 2.6);
      const alpha = Math.min(1, (1 - s.z / DEPTH) * 1.1);

      ctx.fillStyle = s.yellow
        ? `rgba(250, 204, 21, ${alpha})`
        : `rgba(255, 255, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, size, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(draw);
  }

  window.addEventListener("resize", resize);
  resize();
  initParticles();
  requestAnimationFrame(draw);
})();
