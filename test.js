import {
  countProgress,
  dateFormatter,
  dayLabels,
  editableDays,
  escapeHtml,
  formatRemaining,
  getTokyoNow,
  loadState,
  parseTimeToMinutes,
  timeFormatter,
  runCinematicAd
} from "./shared.js";


const simDayEl = document.querySelector("[data-sim-day]");
const simTimeEl = document.querySelector("[data-sim-time]");
const runTimeSimButtonEl = document.querySelector("[data-run-time-sim]");
const simToggleRunButtonEl = document.querySelector("[data-sim-toggle-run]");
const useNowButtonEl = document.querySelector("[data-sim-use-now]");
const simCurrentTimeEl = document.querySelector("[data-sim-current-time]");
const simDateEl = document.querySelector("[data-sim-date]");
const simCurrentPeriodEl = document.querySelector("[data-sim-current-period]");
const simCurrentFocusEl = document.querySelector("[data-sim-current-focus]");
const simCurrentNoteEl = document.querySelector("[data-sim-current-note]");
const simNextFocusEl = document.querySelector("[data-sim-next-focus]");
const simCountdownEl = document.querySelector("[data-sim-countdown]");
const simProgressEl = document.querySelector("[data-sim-progress]");
const simTodayLabelEl = document.querySelector("[data-sim-today-label]");
const simTodayScheduleEl = document.querySelector("[data-sim-today-schedule]");
const simWeekGridEl = document.querySelector("[data-sim-week-grid]");
const simRemainingCountEl = document.querySelector("[data-sim-remaining-count]");
const simSummaryEl = document.querySelector("[data-sim-summary]");
const journalScheduleListEl = document.querySelector("[data-journal-schedule-list]");
const testLessonEndOverlayButtonEl = document.querySelector("[data-test-lesson-end-overlay]");
const testCollabAdButtonEl = document.querySelector("[data-test-collab-ad]");

const runAllTestsButtonEl = document.querySelector("[data-run-all-tests]");
const clearTestLogButtonEl = document.querySelector("[data-clear-test-log]");
const testSummaryEl = document.querySelector("[data-test-summary]");
const testResultsEl = document.querySelector("[data-test-results]");
const testBadgeEl = document.querySelector("[data-test-badge]");
const soundStatusEl = document.querySelector("[data-sound-status]");
const soundButtons = [...document.querySelectorAll("[data-sound]")];

let audioContext = null;
let lessonEndOverlayTimerId = null;
let lessonEndOverlayTickTimerId = null;
let simClockTimerId = null;
let isSimClockRunning = false;
let simulatedDay = "monday";
let simulatedSecondsOfDay = 0;

function pad2(value) {
  return String(value).padStart(2, "0");
}

function minutesToTime(minutes) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${pad2(hours)}:${pad2(mins)}`;
}

function secondsToTime(totalSeconds) {
  const safeSeconds = ((totalSeconds % 86400) + 86400) % 86400;
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

function getNextDay(day) {
  const index = editableDays.indexOf(day);
  if (index < 0) {
    return "monday";
  }

  return editableDays[(index + 1) % editableDays.length];
}

function stopSimClock() {
  window.clearInterval(simClockTimerId);
  simClockTimerId = null;
  isSimClockRunning = false;

  if (simToggleRunButtonEl) {
    simToggleRunButtonEl.textContent = "この時刻から動かす";
  }
}

function syncSimInputs(day, totalSeconds) {
  if (simDayEl) {
    simDayEl.value = day;
  }

  if (simTimeEl) {
    simTimeEl.value = minutesToTime(Math.floor(totalSeconds / 60));
  }
}

function getPeriodState(schedule, currentMinutes) {
  let activeIndex = -1;
  let nextIndex = -1;
  let completedCount = 0;

  for (let index = 0; index < schedule.length; index += 1) {
    const slot = schedule[index];
    const start = parseTimeToMinutes(slot.start);
    const end = parseTimeToMinutes(slot.end);

    if (currentMinutes >= end) {
      completedCount += 1;
      continue;
    }

    if (currentMinutes >= start && currentMinutes < end) {
      activeIndex = index;
      nextIndex = index + 1 < schedule.length ? index + 1 : -1;
      break;
    }

    if (currentMinutes < start) {
      nextIndex = index;
      break;
    }
  }

  return { activeIndex, nextIndex, completedCount };
}

function isLessonSlot(slot) {
  return /^\d+限$/.test(slot.name);
}

function isJournalTime(slot, remainingSeconds) {
  return isLessonSlot(slot) && remainingSeconds > 0 && remainingSeconds <= 5 * 60;
}

function getLessonEndSlot(schedule, currentMinutes) {
  return schedule.find((slot) => isLessonSlot(slot) && parseTimeToMinutes(slot.end) === currentMinutes) ?? null;
}

function renderWeekGrid(todayKey, state) {
  simWeekGridEl.innerHTML = editableDays
    .map((day) => {
      const items = (state.schedule[day] ?? [])
        .map(
          (slot) => `
            <div class="week-item">
              <strong>${escapeHtml(slot.name)}</strong>
              <span>${slot.start} - ${slot.end}</span>
            </div>
          `
        )
        .join("");
      const progress = countProgress(state, day);

      return `
        <article class="week-column ${day === todayKey ? "is-today" : ""}">
          <div class="week-column-top">
            <div>
              <p class="week-day">${day.slice(0, 3)}</p>
              <h3>${dayLabels[day]}</h3>
            </div>
            <span class="week-progress">${progress.done}/${progress.total}</span>
          </div>
          <div class="week-list">${items}</div>
        </article>
      `;
    })
    .join("");
}

function renderTodaySchedule(todayKey, currentMinutes, state) {
  const schedule = state.schedule[todayKey] ?? [];
  const { activeIndex, nextIndex, completedCount } = getPeriodState(schedule, currentMinutes);

  if (schedule.length === 0) {
    simTodayScheduleEl.innerHTML = `
      <article class="period-card">
        <p class="period-name">本日の授業はありません</p>
        <p class="period-note">予定変更ページで時間割を追加できます。</p>
      </article>
    `;
    return { schedule, activeIndex: -1, nextIndex: -1, completedCount: 0 };
  }

  simTodayScheduleEl.innerHTML = schedule
    .map((slot, index) => {
      const isActive = index === activeIndex;
      const isNext = index === nextIndex;
      const isDone = index < completedCount;
      const badgeLabel = isActive ? "Now" : isNext ? "Next" : isDone ? "Done" : "Later";
      const badgeClass = isActive
        ? "status-now"
        : isNext
          ? "status-next"
          : isDone
            ? "status-done"
            : "";

      return `
        <article class="period-card ${isActive ? "is-active" : ""} ${isNext ? "is-next" : ""} ${isDone ? "is-done" : ""}">
          <div class="period-top">
            <p class="period-name">${escapeHtml(slot.name)}</p>
            <span class="badge period-status ${badgeClass}">${badgeLabel}</span>
          </div>
          <div class="period-bottom">
            <p class="period-time">${slot.start} - ${slot.end}</p>
            <p class="period-note">${escapeHtml(formatSlotNote(slot))}</p>
          </div>
        </article>
      `;
    })
    .join("");

  return { schedule, activeIndex, nextIndex, completedCount };
}

function countRemainingClassesUntilClosing(schedule, currentMinutes) {
  const closingSlot = schedule.find((slot) => slot.name === "終わりの会");
  const closingStart = closingSlot ? parseTimeToMinutes(closingSlot.start) : Number.POSITIVE_INFINITY;

  return schedule.filter((slot) => {
    if (!/^\d+限$/.test(slot.name)) {
      return false;
    }

    const slotStart = parseTimeToMinutes(slot.start);
    return slotStart > currentMinutes && slotStart < closingStart;
  }).length;
}

function formatNextFocus(slot) {
  if (slot.name === "放課後") {
    return "お疲れ様！\nまた明日👋";
  }

  return `${slot.name}\n${slot.start}から`;
}

function formatSlotNote(slot) {
  const noteText = slot?.note?.trim() || "";
  const splitText = slot?.split?.trim() || "";

  if (splitText) {
    return `分岐: ${splitText}`;
  }

  return noteText || "メモなし";
}

function getLessonEndOverlay() {
  let overlayEl = document.querySelector(".lesson-end-overlay");
  if (overlayEl) {
    return overlayEl;
  }

  overlayEl = document.createElement("div");
  overlayEl.className = "lesson-end-overlay";
  overlayEl.innerHTML = `
    <div class="lesson-end-box">
      <div class="lesson-end-ripple" data-lesson-end-ripple aria-hidden="true"></div>
      <div class="lesson-end-ripple lesson-end-ripple-outer" data-lesson-end-ripple-outer aria-hidden="true"></div>
      <p class="lesson-end-label">Lesson Complete</p>
      <p class="lesson-end-clock" data-lesson-end-clock>--:--:--</p>
      <p class="lesson-end-text" data-lesson-end-text>授業終了まであと5秒</p>
    </div>
  `;
  document.body.append(overlayEl);
  return overlayEl;
}

function hideLessonEndOverlay() {
  const overlayEl = document.querySelector(".lesson-end-overlay");
  if (!overlayEl) {
    return;
  }

  window.clearTimeout(lessonEndOverlayTimerId);
  window.clearInterval(lessonEndOverlayTickTimerId);
  lessonEndOverlayTimerId = null;
  lessonEndOverlayTickTimerId = null;
  overlayEl.classList.add("is-leaving");
  document.body.classList.remove("has-lesson-end-overlay");

  window.setTimeout(() => {
    overlayEl.classList.remove("is-active", "is-leaving");
  }, 480);
}

function renderLessonEndOverlayFrame(hour, minute, second, remainingSeconds) {
  const overlayEl = getLessonEndOverlay();
  const clockEl = overlayEl.querySelector("[data-lesson-end-clock]");
  const textEl = overlayEl.querySelector("[data-lesson-end-text]");
  const rippleEl = overlayEl.querySelector("[data-lesson-end-ripple]");
  const rippleOuterEl = overlayEl.querySelector("[data-lesson-end-ripple-outer]");
  if (clockEl) {
    clockEl.textContent = `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
  }

  if (textEl) {
    textEl.textContent = remainingSeconds === 0
      ? "授業が終わりました"
      : `授業終了まであと${remainingSeconds}秒`;
  }

  if (rippleEl && remainingSeconds === 0) {
    rippleEl.classList.remove("is-rippling");
    void rippleEl.offsetWidth;
    rippleEl.classList.add("is-rippling");
  }

  if (rippleOuterEl && remainingSeconds === 0) {
    rippleOuterEl.classList.remove("is-rippling");
    void rippleOuterEl.offsetWidth;
    rippleOuterEl.classList.add("is-rippling");
  }
}

function showLessonEndOverlay(timeValue) {
  const [hour, minute] = timeValue.split(":").map(Number);
  let remainingSeconds = 5;
  const overlayEl = getLessonEndOverlay();
  overlayEl.classList.remove("is-leaving");
  overlayEl.classList.add("is-active");
  document.body.classList.add("has-lesson-end-overlay");

  window.clearTimeout(lessonEndOverlayTimerId);
  window.clearInterval(lessonEndOverlayTickTimerId);

  renderLessonEndOverlayFrame(hour, minute, 55, remainingSeconds);
  playLessonEndTickSound().catch((error) => {
    soundStatusEl.textContent = error instanceof Error ? error.message : "終了チャイムの再生でエラーが発生しました。";
    soundStatusEl.dataset.tone = "error";
  });

  lessonEndOverlayTickTimerId = window.setInterval(() => {
    remainingSeconds -= 1;
    const displaySecond = remainingSeconds === 0 ? 0 : 60 - remainingSeconds;
    renderLessonEndOverlayFrame(hour, minute, displaySecond, remainingSeconds);

    if (remainingSeconds >= 1) {
      playLessonEndTickSound().catch((error) => {
        soundStatusEl.textContent = error instanceof Error ? error.message : "終了チャイムの再生でエラーが発生しました。";
        soundStatusEl.dataset.tone = "error";
      });
    } else if (remainingSeconds === 0) {
      playSound("alarm").catch((error) => {
        soundStatusEl.textContent = error instanceof Error ? error.message : "終了チャイムの再生でエラーが発生しました。";
        soundStatusEl.dataset.tone = "error";
      });
    }

    if (remainingSeconds === 0) {
      window.clearInterval(lessonEndOverlayTickTimerId);
      lessonEndOverlayTickTimerId = null;
    }
  }, 1000);

  lessonEndOverlayTimerId = window.setTimeout(() => {
    hideLessonEndOverlay();
  }, 7000);
}

function renderJournalWindowList(schedule, currentMinutes) {
  const lessonSlots = schedule.filter((slot) => isLessonSlot(slot));

  if (lessonSlots.length === 0) {
    journalScheduleListEl.innerHTML = `
      <li class="test-result-item">
        <div class="test-result-top">
          <strong>日誌時間テスト</strong>
          <span class="badge test-result-badge">INFO</span>
        </div>
        <p class="test-result-detail">この曜日には○限の授業がありません。</p>
      </li>
    `;
    return;
  }

  journalScheduleListEl.innerHTML = lessonSlots.map((slot) => {
    const slotEnd = parseTimeToMinutes(slot.end);
    const journalStart = Math.max(parseTimeToMinutes(slot.start), slotEnd - 5);
    const isNow = currentMinutes >= journalStart && currentMinutes < slotEnd;
    const status = isNow ? "いま日誌時間" : "待機中";
    const statusClass = isNow ? "is-pass" : "";

    return `
      <li class="test-result-item ${statusClass}">
        <div class="test-result-top">
          <strong>${slot.name} 日誌時間テスト</strong>
          <span class="badge test-result-badge">${status}</span>
        </div>
        <p class="test-result-detail">日誌時間: ${minutesToTime(journalStart)} - ${slot.end}</p>
      </li>
    `;
  }).join("");
}

function renderSimulationAt(day, totalSeconds) {
  const timeValue = secondsToTime(totalSeconds);
  const currentMinutes = Math.floor(totalSeconds / 60);
  const currentSeconds = totalSeconds % 60;
  const state = loadState();
  const scheduleState = renderTodaySchedule(day, currentMinutes, state);
  const { schedule, activeIndex, nextIndex, completedCount } = scheduleState;
  const remainingClasses = countRemainingClassesUntilClosing(schedule, currentMinutes);
  const fakeNow = new Date();
  const [hours, minutes, seconds] = timeValue.split(":").map(Number);
  fakeNow.setHours(hours, minutes, seconds, 0);

  renderWeekGrid(day, state);
  simCurrentTimeEl.textContent = timeFormatter.format(fakeNow);
  simDateEl.textContent = `${dateFormatter.format(fakeNow)} / テスト曜日: ${dayLabels[day]}`;
  simTodayLabelEl.textContent = dayLabels[day] ?? day.toUpperCase();
  simRemainingCountEl.textContent = `${remainingClasses}コマ`;

  let countdownSeconds = 0;
  let progress = 0;

  if (activeIndex >= 0) {
    const activeSlot = schedule[activeIndex];
    const slotStart = parseTimeToMinutes(activeSlot.start);
    const slotEnd = parseTimeToMinutes(activeSlot.end);
    const nowSeconds = currentMinutes * 60 + currentSeconds;

    countdownSeconds = slotEnd * 60 - nowSeconds;
    progress = ((currentMinutes - slotStart) * 60 + currentSeconds) / ((slotEnd - slotStart) * 60);

    simCurrentPeriodEl.textContent = isJournalTime(activeSlot, countdownSeconds)
      ? "日誌の時間です"
      : `${activeSlot.name} の時間です`;
    simCurrentFocusEl.textContent = activeSlot.name;
    simCurrentNoteEl.textContent = formatSlotNote(activeSlot);
    simNextFocusEl.textContent = activeSlot.name === "放課後"
      ? "お疲れ様！\nまた明日👋"
      : nextIndex >= 0
        ? formatNextFocus(schedule[nextIndex])
        : "このあとは\n予定なし";
  } else if (nextIndex >= 0 && currentMinutes < parseTimeToMinutes(schedule[nextIndex].start)) {
    const nextSlot = schedule[nextIndex];
    countdownSeconds = parseTimeToMinutes(nextSlot.start) * 60 - (currentMinutes * 60 + currentSeconds);
    simCurrentPeriodEl.textContent = `次は ${nextSlot.name}`;
    simCurrentFocusEl.textContent = "開始前";
    simCurrentNoteEl.textContent = `${nextSlot.start} から ${nextSlot.name} が始まります。`;
    simNextFocusEl.textContent = formatNextFocus(nextSlot);
  } else {
    simCurrentPeriodEl.textContent = "授業時間外";
    simCurrentFocusEl.textContent = completedCount > 0 ? "終了しました" : "本日の授業はありません";
    simCurrentNoteEl.textContent = completedCount > 0
      ? "今日の予定はすべて終わりました。"
      : "予定変更ページから時間割を追加できます。";
    simNextFocusEl.textContent = "また明日";
  }

  simCountdownEl.textContent = formatRemaining(countdownSeconds);
  simProgressEl.style.width = `${Math.max(0, Math.min(progress, 1)) * 100}%`;

  const lessonEndSlot = getLessonEndSlot(schedule, currentMinutes);
  simSummaryEl.textContent = lessonEndSlot
    ? `${dayLabels[day]} ${timeValue} は ${lessonEndSlot.name} の終了時刻です。終了アニメーションのボタンでそのまま確認できます。`
    : `${dayLabels[day]} ${timeValue} の時計表示をテスト中です。`;
  simSummaryEl.dataset.tone = "info";
  renderJournalWindowList(schedule, currentMinutes);
}

function runTimeSimulation() {
  simulatedDay = simDayEl?.value || "monday";
  simulatedSecondsOfDay = parseTimeToMinutes(simTimeEl?.value || "09:00") * 60;
  renderSimulationAt(simulatedDay, simulatedSecondsOfDay);
}

function initializeTimeSimulation() {
  if (!simDayEl || !simTimeEl) {
    return;
  }

  simDayEl.innerHTML = editableDays
    .map((day) => `<option value="${day}">${dayLabels[day]}</option>`)
    .join("");

  const { weekday, minutes } = getTokyoNow();
  const fallbackDay = editableDays.includes(weekday) ? weekday : "monday";
  simulatedDay = fallbackDay;
  simulatedSecondsOfDay = minutes * 60;
  syncSimInputs(simulatedDay, simulatedSecondsOfDay);
  renderSimulationAt(simulatedDay, simulatedSecondsOfDay);
}

function tickSimClock() {
  simulatedSecondsOfDay += 1;

  if (simulatedSecondsOfDay >= 86400) {
    simulatedSecondsOfDay = 0;
    simulatedDay = getNextDay(simulatedDay);
  }

  syncSimInputs(simulatedDay, simulatedSecondsOfDay);
  renderSimulationAt(simulatedDay, simulatedSecondsOfDay);
}

function startSimClock() {
  simulatedDay = simDayEl?.value || "monday";
  simulatedSecondsOfDay = parseTimeToMinutes(simTimeEl?.value || "09:00") * 60;
  renderSimulationAt(simulatedDay, simulatedSecondsOfDay);
  stopSimClock();
  isSimClockRunning = true;

  if (simToggleRunButtonEl) {
    simToggleRunButtonEl.textContent = "テスト時計を止める";
  }

  simClockTimerId = window.setInterval(() => {
    tickSimClock();
  }, 1000);
}

function createResultMarkup(result) {
  const statusClass = result.pass ? "is-pass" : "is-fail";
  const statusLabel = result.pass ? "PASS" : "FAIL";
  const detail = result.detail ? `<p class="test-result-detail">${result.detail}</p>` : "";

  return `
    <li class="test-result-item ${statusClass}">
      <div class="test-result-top">
        <strong>${result.name}</strong>
        <span class="badge test-result-badge">${statusLabel}</span>
      </div>
      ${detail}
    </li>
  `;
}

function renderResults(results = []) {
  if (results.length === 0) {
    testResultsEl.innerHTML = "";
    return;
  }

  testResultsEl.innerHTML = results.map((result) => createResultMarkup(result)).join("");
}

function clearResults() {
  renderResults([]);
  testSummaryEl.textContent = "まだテストは実行されていません。";
  testSummaryEl.dataset.tone = "info";
  testBadgeEl.textContent = "未実行";
}

function createTestCase(name, run) {
  return { name, run };
}

const testCases = [
  createTestCase("時刻データ取得", () => {
    const { weekday, minutes, seconds } = getTokyoNow();

    if (typeof weekday !== "string" || !weekday) {
      throw new Error("曜日データが取得できません。");
    }

    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1439) {
      throw new Error(`分データが不正です: ${minutes}`);
    }

    if (!Number.isInteger(seconds) || seconds < 0 || seconds > 59) {
      throw new Error(`秒データが不正です: ${seconds}`);
    }

    return `${weekday} / ${minutes}分 / ${seconds}秒`;
  }),
  createTestCase("時間フォーマット", () => {
    const sampleA = formatRemaining(0);
    const sampleB = formatRemaining(65);

    if (sampleA !== "00分00秒") {
      throw new Error(`0秒の表示が不正です: ${sampleA}`);
    }

    if (sampleB !== "01分05秒") {
      throw new Error(`65秒の表示が不正です: ${sampleB}`);
    }

    return `${sampleA} / ${sampleB}`;
  }),
  createTestCase("曜日別スケジュール整合", () => {
    const state = loadState();

    for (const day of editableDays) {
      const daySchedule = state.schedule?.[day];

      if (!Array.isArray(daySchedule) || daySchedule.length === 0) {
        throw new Error(`${day} の予定が空です。`);
      }

      for (const slot of daySchedule) {
        const start = parseTimeToMinutes(slot.start);
        const end = parseTimeToMinutes(slot.end);

        if (!slot.name || Number.isNaN(start) || Number.isNaN(end)) {
          throw new Error(`${day} に不正な予定があります。`);
        }

        if (start >= end) {
          throw new Error(`${day}「${slot.name}」の開始/終了が逆です。`);
        }
      }
    }

    return "月〜金の予定データは有効です。";
  }),
  createTestCase("放課後スロット確認", () => {
    const state = loadState();

    for (const day of editableDays) {
      const daySchedule = state.schedule?.[day] ?? [];
      const afterSchool = daySchedule.find((slot) => slot.name === "放課後");

      if (!afterSchool) {
        throw new Error(`${day} に放課後がありません。`);
      }

      if (afterSchool.end !== "17:00") {
        throw new Error(`${day} の放課後終了時刻が ${afterSchool.end} です。`);
      }
    }

    return "放課後 17:00 までを確認しました。";
  }),
  createTestCase("進行状況データ整合", () => {
    const state = loadState();

    for (const day of editableDays) {
      const daySchedule = state.schedule?.[day] ?? [];
      const validSlotIds = new Set(daySchedule.map((slot) => slot.id));
      const dayProgress = state.progress?.[day] ?? {};

      for (const [slotId, checked] of Object.entries(dayProgress)) {
        if (!checked) {
          continue;
        }

        if (!validSlotIds.has(slotId)) {
          throw new Error(`${day} の進行状況に無効なIDがあります。`);
        }
      }
    }

    return "保存された進行状況と予定IDは一致しています。";
  })
];

function runAllTests() {
  const results = testCases.map((testCase) => {
    try {
      const detail = testCase.run();
      return {
        name: testCase.name,
        pass: true,
        detail
      };
    } catch (error) {
      return {
        name: testCase.name,
        pass: false,
        detail: error instanceof Error ? error.message : "不明なエラー"
      };
    }
  });

  const passedCount = results.filter((result) => result.pass).length;
  const totalCount = results.length;
  const isAllPass = passedCount === totalCount;

  testSummaryEl.textContent = `結果: ${passedCount}/${totalCount} テスト成功`;
  testSummaryEl.dataset.tone = isAllPass ? "success" : "error";
  testBadgeEl.textContent = isAllPass ? "ALL PASS" : `${passedCount}/${totalCount}`;
  renderResults(results);
}

function getAudioContext() {
  if (audioContext) {
    return audioContext;
  }

  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) {
    throw new Error("このブラウザでは音声テストに対応していません。");
  }

  audioContext = new Context();
  return audioContext;
}

async function playTones(pattern = []) {
  const context = getAudioContext();

  if (context.state === "suspended") {
    await context.resume();
  }

  const now = context.currentTime;

  for (const tone of pattern) {
    const oscillator = context.createOscillator();
    const gainNode = context.createGain();

    oscillator.type = tone.type ?? "sine";
    oscillator.frequency.value = tone.frequency;
    gainNode.gain.value = tone.volume ?? 0.08;

    oscillator.connect(gainNode);
    gainNode.connect(context.destination);

    const startAt = now + tone.startAt;
    const endAt = startAt + tone.duration;

    oscillator.start(startAt);
    oscillator.stop(endAt);
  }
}

async function playSound(kind) {
  if (kind === "warning") {
    await playTones([
      { frequency: 659.25, startAt: 0, duration: 0.1, volume: 0.06, type: "sine" },
      { frequency: 783.99, startAt: 0.12, duration: 0.12, volume: 0.06, type: "sine" }
    ]);
    soundStatusEl.textContent = "5分前通知音を再生しました。";
    soundStatusEl.dataset.tone = "success";
    return;
  }

  if (kind === "beep") {
    await playTones([
      { frequency: 659.25, startAt: 0, duration: 0.1, volume: 0.06, type: "sine" },
      { frequency: 783.99, startAt: 0.11, duration: 0.12, volume: 0.06, type: "sine" }
    ]);
    soundStatusEl.textContent = "通知音を再生しました。";
    soundStatusEl.dataset.tone = "success";
    return;
  }

  if (kind === "chime") {
    await playTones([
      { frequency: 523.25, startAt: 0, duration: 0.18, volume: 0.08, type: "triangle" },
      { frequency: 659.25, startAt: 0.2, duration: 0.2, volume: 0.08, type: "triangle" },
      { frequency: 783.99, startAt: 0.42, duration: 0.24, volume: 0.08, type: "triangle" }
    ]);
    soundStatusEl.textContent = "チャイムを再生しました。";
    soundStatusEl.dataset.tone = "success";
    return;
  }

  if (kind === "alarm") {
    await playTones([
      { frequency: 875, startAt: 0, duration: 0.52, volume: 0.16, type: "triangle" }
    ]);
    soundStatusEl.textContent = "授業終了チャイムを再生しました。";
    soundStatusEl.dataset.tone = "success";
    return;
  }

  await playTones([
    { frequency: 880, startAt: 0, duration: 0.12, volume: 0.1, type: "sawtooth" },
    { frequency: 740, startAt: 0.14, duration: 0.12, volume: 0.1, type: "sawtooth" },
    { frequency: 660, startAt: 0.28, duration: 0.16, volume: 0.1, type: "sawtooth" }
  ]);
  soundStatusEl.textContent = "アラートを再生しました。";
  soundStatusEl.dataset.tone = "success";
}

async function playLessonEndTickSound() {
  await playTones([
    { frequency: 440, startAt: 0, duration: 0.09, volume: 0.2, type: "sine" }
  ]);
}

runAllTestsButtonEl?.addEventListener("click", () => {
  runAllTests();
});

runTimeSimButtonEl?.addEventListener("click", () => {
  stopSimClock();
  runTimeSimulation();
});

simDayEl?.addEventListener("change", () => {
  stopSimClock();
  runTimeSimulation();
});

simTimeEl?.addEventListener("change", () => {
  stopSimClock();
  runTimeSimulation();
});

useNowButtonEl?.addEventListener("click", () => {
  stopSimClock();
  const { weekday, minutes } = getTokyoNow();
  simDayEl.value = editableDays.includes(weekday) ? weekday : "monday";
  simTimeEl.value = minutesToTime(minutes);
  runTimeSimulation();
});

simToggleRunButtonEl?.addEventListener("click", () => {
  if (isSimClockRunning) {
    stopSimClock();
    renderSimulationAt(simulatedDay, simulatedSecondsOfDay);
    return;
  }

  startSimClock();
});

testLessonEndOverlayButtonEl?.addEventListener("click", () => {
  const timeValue = simTimeEl?.value || "09:00";
  showLessonEndOverlay(timeValue);
  simSummaryEl.textContent = `${timeValue} のアニメーションをテスト再生しました。`;
  simSummaryEl.dataset.tone = "success";
});

testCollabAdButtonEl?.addEventListener("click", () => {
  runCinematicAd();
  simSummaryEl.textContent = `コラボ広告をテスト再生しました。`;
  simSummaryEl.dataset.tone = "success";
});

clearTestLogButtonEl?.addEventListener("click", () => {
  clearResults();
});

for (const button of soundButtons) {
  button.addEventListener("click", async () => {
    try {
      await playSound(button.dataset.sound);
    } catch (error) {
      soundStatusEl.textContent = error instanceof Error ? error.message : "サウンド再生でエラーが発生しました。";
      soundStatusEl.dataset.tone = "error";
    }
  });
}

clearResults();
initializeTimeSimulation();
