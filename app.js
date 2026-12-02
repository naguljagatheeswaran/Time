(() => {
  const TARGET_YEAR = 2027;
  const TARGET_MONTH = 0; // January (0-indexed)
  const TARGET_DAY = 20;

  let useUTC = false;

  const els = {
    tzToggle: document.getElementById("tz-toggle"),
    targetInfo: document.getElementById("target-info"),
    nowDisplay: document.getElementById("now-display"),
    statusMessage: document.getElementById("status-message"),
    bdMonths: document.getElementById("bd-months"),
    bdWeeks: document.getElementById("bd-weeks"),
    bdDays: document.getElementById("bd-days"),
    bdHours: document.getElementById("bd-hours"),
    bdMinutes: document.getElementById("bd-minutes"),
    bdSeconds: document.getElementById("bd-seconds"),
    totMonths: document.getElementById("tot-months"),
    totWeeks: document.getElementById("tot-weeks"),
    totDays: document.getElementById("tot-days"),
    totHours: document.getElementById("tot-hours"),
    totMinutes: document.getElementById("tot-minutes"),
    totSeconds: document.getElementById("tot-seconds"),
  };

  function getTargetDate() {
    if (useUTC) {
      return new Date(Date.UTC(TARGET_YEAR, TARGET_MONTH, TARGET_DAY, 0, 0, 0, 0));
    }
    return new Date(TARGET_YEAR, TARGET_MONTH, TARGET_DAY, 0, 0, 0, 0);
  }

  function addMonths(date, months, utc) {
    const d = new Date(date.getTime());
    if (utc) {
      const targetMonth = d.getUTCMonth() + months;
      d.setUTCMonth(targetMonth);
    } else {
      const targetMonth = d.getMonth() + months;
      d.setMonth(targetMonth);
    }
    return d;
  }

  function calculateCalendarBreakdown(now, target, utc) {
    if (now >= target) {
      return { months: 0, weeks: 0, days: 0, hours: 0, minutes: 0, seconds: 0 };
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
    let remainingMs = target.getTime() - afterMonths.getTime();

    const msPerSecond = 1000;
    const msPerMinute = 60 * msPerSecond;
    const msPerHour = 60 * msPerMinute;
    const msPerDay = 24 * msPerHour;
    const msPerWeek = 7 * msPerDay;

    const weeks = Math.floor(remainingMs / msPerWeek);
    remainingMs %= msPerWeek;

    const days = Math.floor(remainingMs / msPerDay);
    remainingMs %= msPerDay;

    const hours = Math.floor(remainingMs / msPerHour);
    remainingMs %= msPerHour;

    const minutes = Math.floor(remainingMs / msPerMinute);
    remainingMs %= msPerMinute;

    const seconds = Math.floor(remainingMs / msPerSecond);

    return { months, weeks, days, hours, minutes, seconds };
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

  function update() {
    const now = new Date();
    const target = getTargetDate();
    const diffMs = Math.max(0, target.getTime() - now.getTime());

    const breakdown = calculateCalendarBreakdown(now, target, useUTC);

    els.bdMonths.textContent = breakdown.months;
    els.bdWeeks.textContent = breakdown.weeks;
    els.bdDays.textContent = breakdown.days;
    els.bdHours.textContent = pad2(breakdown.hours);
    els.bdMinutes.textContent = pad2(breakdown.minutes);
    els.bdSeconds.textContent = pad2(breakdown.seconds);

    const totalSeconds = diffMs / 1000;
    const totalMinutes = totalSeconds / 60;
    const totalHours = totalMinutes / 60;
    const totalDays = totalHours / 24;
    const totalWeeks = totalDays / 7;
    // Average Gregorian month length (365.2425 / 12 = 30.436875 days)
    const totalMonths = totalDays / 30.436875;

    els.totMonths.textContent = formatNumber(totalMonths, 2);
    els.totWeeks.textContent = formatNumber(totalWeeks, 2);
    els.totDays.textContent = formatNumber(totalDays, 2);
    els.totHours.textContent = formatNumber(totalHours, 2);
    els.totMinutes.textContent = formatNumber(totalMinutes, 1);
    els.totSeconds.textContent = formatNumber(Math.floor(totalSeconds), 0);

    els.nowDisplay.textContent = `Current time: ${
      useUTC ? now.toUTCString() : now.toLocaleString()
    }`;

    if (diffMs === 0) {
      els.statusMessage.textContent = "January 20, 2027 has arrived!";
    } else {
      els.statusMessage.textContent = "";
    }
  }

  els.tzToggle.addEventListener("click", () => {
    useUTC = !useUTC;
    els.tzToggle.textContent = useUTC ? "Switch to Local Time" : "Switch to UTC";
    els.targetInfo.textContent = useUTC
      ? "Target: Jan 20, 2027, 00:00:00 (UTC)"
      : "Target: Jan 20, 2027, 00:00:00 (Local Time)";
    update();
  });

  update();
  setInterval(update, 250);
})();
