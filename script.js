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
  resetSchedule
} from "./shared.js";

const clockEl = document.querySelector("[data-clock]");
const dateEl = document.querySelector("[data-date]");
const currentPeriodEl = document.querySelector("[data-current-period]");
const countdownEl = document.querySelector("[data-countdown]");
const progressEl = document.querySelector("[data-progress]");
const todayScheduleEl = document.querySelector("[data-today-schedule]");
const todayLabelEl = document.querySelector("[data-today-label]");
const weekGridEl = document.querySelector("[data-week-grid]");
const currentFocusEl = document.querySelector("[data-current-focus]");
const currentNoteEl = document.querySelector("[data-current-note]");
const nextFocusEl = document.querySelector("[data-next-focus]");
const remainingCountEl = document.querySelector("[data-remaining-count]");

const PATCH_NOTES_VERSION = "Ver null";
const PATCH_NOTES_ITEMS = [
  "現在、このバージョンには修正不可能な不具合を起こしております",
  "7/2 11:15:06に新バージョンに移行したためURLの変更をお願いします",
  "https://clockboard.pages.dev/",
  "何か不明な点などあればslack @K.Kaiに連絡をお願いします",
  "迷惑をおかけし申し訳ございません"
  
  
];
const STARTUP_UX_SKIP_ONCE_KEY = `nchutobu-clock-startup-skip-once-${PATCH_NOTES_VERSION}`;

const tokyoDayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Tokyo"
});

let secondTickTimerId = null;
let fiveMinuteSyncTimerId = null;
let isFullscreenTransitioning = false;
let journalOverlayTimerId = null;
let lessonEndOverlayTimerId = null;
let lessonEndOverlayTickTimerId = null;
let audioContext = null;
let wakeLockSentinel = null;
let wakeLockRetryTimerId = null;
let lastJournalAlertDayKey = "";
let lastTickDayKey = "";
let lastTickSecondsOfDay = null;
let fullscreenTimerState = null;
let fullscreenTimerTickTimerId = null;
let shouldOpenTimerAfterFullscreen = false;
let fullscreenMode = null;
let forceAdState = null; // null | "show" | "hide"

const triggeredWarnings = new Set();
const triggeredAlarms = new Set();

const journalAlertKeys = new Set();

function pad2(value) {
  return String(value).padStart(2, "0");
}

function getFullscreenTimerOverlay() {
  let overlayEl = document.querySelector(".fullscreen-timer-overlay");
  if (overlayEl) {
    return overlayEl;
  }

  overlayEl = document.createElement("div");
  overlayEl.className = "fullscreen-timer-overlay";
  overlayEl.innerHTML = `
    <section class="fullscreen-timer-card" role="dialog" aria-modal="true" aria-labelledby="fullscreen-timer-title">
      <div class="fullscreen-timer-heading">
        <p class="fullscreen-timer-label">Timer</p>
        <h2 id="fullscreen-timer-title" class="fullscreen-timer-title">全画面タイマー</h2>
      </div>
      <div class="fullscreen-timer-layout">
        <div class="fullscreen-timer-visual">
          <div class="fullscreen-timer-ring" data-fullscreen-timer-ring style="--timer-progress: 1;">
            <div class="fullscreen-timer-ring-core">
              <p class="fullscreen-timer-caption">Remaining</p>
              <div class="fullscreen-timer-display" data-fullscreen-timer-display>20:00</div>
            </div>
          </div>
        </div>
        <div class="fullscreen-timer-controls">
          <div class="fullscreen-timer-inputs">
            <label class="toolbar-field fullscreen-timer-field">
              <span class="toolbar-label">分</span>
              <input class="toolbar-input" type="number" min="0" max="999" step="1" value="20" data-fullscreen-timer-minutes>
            </label>
            <label class="toolbar-field fullscreen-timer-field">
              <span class="toolbar-label">秒</span>
              <input class="toolbar-input" type="number" min="0" max="59" step="1" value="0" data-fullscreen-timer-seconds>
            </label>
          </div>
          <div class="button-row fullscreen-timer-actions">
            <button class="action-button" type="button" data-fullscreen-timer-start>タイマー開始</button>
            <button class="ghost-button" type="button" data-fullscreen-timer-pause>一時停止</button>
            <button class="ghost-button" type="button" data-fullscreen-timer-reset>リセット</button>
            <button class="ghost-button" type="button" data-fullscreen-timer-close>閉じる</button>
          </div>
          <p class="editor-status fullscreen-timer-status" data-fullscreen-timer-status></p>
        </div>
      </div>
    </section>
  `;

  document.body.append(overlayEl);
  return overlayEl;
}

function getFullscreenTimerDurationMs() {
  const minutesValue = Number(document.querySelector("[data-fullscreen-timer-minutes]")?.value || 0);
  const secondsValue = Number(document.querySelector("[data-fullscreen-timer-seconds]")?.value || 0);
  const safeMinutes = Math.max(0, Math.floor(minutesValue));
  const safeSeconds = Math.max(0, Math.min(59, Math.floor(secondsValue)));
  return ((safeMinutes * 60) + safeSeconds) * 1000;
}

function formatFullscreenTimer(totalMs) {
  const totalSeconds = Math.max(0, Math.ceil(totalMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

function setFullscreenTimerStatus(message, tone = "info") {
  const statusEl = document.querySelector("[data-fullscreen-timer-status]");
  if (!statusEl) {
    return;
  }

  statusEl.textContent = message;
  if (tone === "info") {
    statusEl.removeAttribute("data-tone");
  } else {
    statusEl.dataset.tone = tone;
  }
}

function getFullscreenTimerRemainingMs() {
  if (!fullscreenTimerState) {
    return getFullscreenTimerDurationMs();
  }

  if (!fullscreenTimerState.running) {
    return fullscreenTimerState.remainingMs;
  }

  const elapsedMs = Date.now() - fullscreenTimerState.startedAt;
  return Math.max(0, fullscreenTimerState.remainingMs - elapsedMs);
}

function syncFullscreenTimerDisplay() {
  const displayEl = document.querySelector("[data-fullscreen-timer-display]");
  const ringEl = document.querySelector("[data-fullscreen-timer-ring]");
  const pauseButtonEl = document.querySelector("[data-fullscreen-timer-pause]");
  const remainingMs = getFullscreenTimerRemainingMs();
  const durationMs = fullscreenTimerState?.durationMs ?? getFullscreenTimerDurationMs();
  const progress = durationMs > 0 ? Math.max(0, Math.min(1, remainingMs / durationMs)) : 0;

  if (displayEl) {
    displayEl.textContent = formatFullscreenTimer(remainingMs);
  }
  if (ringEl) {
    ringEl.style.setProperty("--timer-progress", String(progress));
  }
  if (pauseButtonEl) {
    pauseButtonEl.textContent = fullscreenTimerState?.running ? "一時停止" : "再開";
    pauseButtonEl.disabled = !fullscreenTimerState;
  }
}

function clearFullscreenTimerTick() {
  window.clearInterval(fullscreenTimerTickTimerId);
  fullscreenTimerTickTimerId = null;
}

function runFullscreenTimerTick() {
  clearFullscreenTimerTick();
  fullscreenTimerTickTimerId = window.setInterval(() => {
    const remainingMs = getFullscreenTimerRemainingMs();
    syncFullscreenTimerDisplay();

    if (remainingMs > 0) {
      return;
    }

    clearFullscreenTimerTick();
    if (fullscreenTimerState) {
      fullscreenTimerState.running = false;
      fullscreenTimerState.remainingMs = 0;
    }
    syncFullscreenTimerDisplay();
    setFullscreenTimerStatus("タイマーが終了しました。", "success");
    playFullscreenTimerCompleteSound().catch(() => {});
  }, 33);
}

async function playFullscreenTimerCompleteSound() {
  const context = getAudioContext();
  if (!context) {
    return;
  }

  if (context.state === "suspended") {
    await context.resume();
  }

  const now = context.currentTime;
  const tones = [
    { frequency: 880, startAt: 0, duration: 0.12, volume: 0.11, type: "sine" },
    { frequency: 880, startAt: 0.42, duration: 0.12, volume: 0.11, type: "sine" },
    { frequency: 987.77, startAt: 0.84, duration: 0.16, volume: 0.12, type: "triangle" }
  ];

  for (const tone of tones) {
    const oscillator = context.createOscillator();
    const gainNode = context.createGain();

    oscillator.type = tone.type ?? "sine";
    oscillator.frequency.value = tone.frequency;
    gainNode.gain.value = tone.volume ?? 0.1;

    oscillator.connect(gainNode);
    gainNode.connect(context.destination);

    const startAt = now + tone.startAt;
    oscillator.start(startAt);
    oscillator.stop(startAt + tone.duration);
  }
}

function showFullscreenTimerOverlay() {
  const overlayEl = getFullscreenTimerOverlay();
  overlayEl.classList.add("is-active");
  document.body.classList.add("has-fullscreen-timer-overlay");
  document.body.classList.add("timer-presentation-mode");
  syncFullscreenTimerDisplay();
  setFullscreenTimerStatus("分と秒を入れてタイマー開始を押してください。");
}

function hideFullscreenTimerOverlay() {
  const overlayEl = document.querySelector(".fullscreen-timer-overlay");
  if (!overlayEl) {
    return;
  }
  overlayEl.classList.remove("is-active");
  document.body.classList.remove("has-fullscreen-timer-overlay");
  document.body.classList.remove("timer-presentation-mode");
}

function startFullscreenTimer() {
  const durationMs = getFullscreenTimerDurationMs();
  if (durationMs <= 0) {
    setFullscreenTimerStatus("1秒以上の時間を入れてください。", "error");
    return;
  }

  fullscreenTimerState = {
    durationMs,
    remainingMs: durationMs,
    startedAt: Date.now(),
    running: true
  };
  syncFullscreenTimerDisplay();
  runFullscreenTimerTick();
  setFullscreenTimerStatus(`${formatFullscreenTimer(durationMs)} のタイマーを開始しました。`, "success");
}

function toggleFullscreenTimerPause() {
  if (!fullscreenTimerState) {
    setFullscreenTimerStatus("先にタイマー開始を押してください。", "error");
    return;
  }

  if (fullscreenTimerState.running) {
    fullscreenTimerState.remainingMs = getFullscreenTimerRemainingMs();
    fullscreenTimerState.running = false;
    clearFullscreenTimerTick();
    setFullscreenTimerStatus("タイマーを一時停止しました。", "success");
  } else {
    fullscreenTimerState.startedAt = Date.now();
    fullscreenTimerState.running = true;
    runFullscreenTimerTick();
    setFullscreenTimerStatus("タイマーを再開しました。", "success");
  }

  syncFullscreenTimerDisplay();
}

function resetFullscreenTimer() {
  const durationMs = getFullscreenTimerDurationMs();
  clearFullscreenTimerTick();
  if (durationMs <= 0) {
    fullscreenTimerState = null;
    syncFullscreenTimerDisplay();
    setFullscreenTimerStatus("1秒以上の時間を入れてください。", "error");
    return;
  }

  fullscreenTimerState = {
    durationMs,
    remainingMs: durationMs,
    startedAt: Date.now(),
    running: false
  };
  syncFullscreenTimerDisplay();
  setFullscreenTimerStatus("タイマーをリセットしました。", "success");
}

function initFullscreenTimerOverlay() {
  const overlayEl = getFullscreenTimerOverlay();
  overlayEl.querySelector("[data-fullscreen-timer-start]")?.addEventListener("click", startFullscreenTimer);
  overlayEl.querySelector("[data-fullscreen-timer-pause]")?.addEventListener("click", toggleFullscreenTimerPause);
  overlayEl.querySelector("[data-fullscreen-timer-reset]")?.addEventListener("click", resetFullscreenTimer);
  overlayEl.querySelector("[data-fullscreen-timer-close]")?.addEventListener("click", hideFullscreenTimerOverlay);
  overlayEl.querySelector("[data-fullscreen-timer-minutes]")?.addEventListener("input", () => {
    if (!fullscreenTimerState?.running) {
      syncFullscreenTimerDisplay();
    }
  });
  overlayEl.querySelector("[data-fullscreen-timer-seconds]")?.addEventListener("input", () => {
    if (!fullscreenTimerState?.running) {
      syncFullscreenTimerDisplay();
    }
  });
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

function renderWeekGrid(todayKey, state) {
  weekGridEl.innerHTML = editableDays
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
    todayScheduleEl.innerHTML = `
      <article class="period-card">
        <p class="period-name">本日の授業はありません</p>
        <p class="period-note">予定変更ページで時間割を追加できます。</p>
      </article>
    `;
    return { schedule, activeIndex: -1, nextIndex: -1, completedCount: 0 };
  }

  todayScheduleEl.innerHTML = schedule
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

function getPatchNotesOverlay() {
  let overlayEl = document.querySelector(".patch-notes-overlay");
  if (overlayEl) {
    return overlayEl;
  }

  const listHtml = PATCH_NOTES_ITEMS.map((item) => `<li>${escapeHtml(item)}</li>`).join("");

  overlayEl = document.createElement("div");
  overlayEl.className = "patch-notes-overlay";
  overlayEl.innerHTML = `
    <section class="patch-notes-card" role="dialog" aria-modal="true" aria-labelledby="patch-notes-title">
      <p class="patch-notes-label">UPDATE INFO</p>
      <h2 id="patch-notes-title" class="patch-notes-title">ClockBoardが更新されました</h2>
      <p class="patch-notes-version">Version ${PATCH_NOTES_VERSION} の更新内容</p>
      <ul class="patch-notes-list">${listHtml}</ul>
      <button class="patch-notes-close" type="button" data-patch-notes-close>確認しました</button>
    </section>
  `;

  document.body.append(overlayEl);
  return overlayEl;
}

function hidePatchNotes() {
  const overlayEl = document.querySelector(".patch-notes-overlay");
  if (!overlayEl) {
    return;
  }

  primeAudioContext();
  overlayEl.classList.remove("is-active");
  document.body.classList.remove("has-patch-notes");
}

function showPatchNotes() {
  const overlayEl = getPatchNotesOverlay();
  overlayEl.classList.add("is-active");
  document.body.classList.add("has-patch-notes");
}

function isPatchNotesActive() {
  const overlayEl = document.querySelector(".patch-notes-overlay");
  return Boolean(overlayEl?.classList.contains("is-active"));
}

function initPatchNotes() {
  const overlayEl = getPatchNotesOverlay();
  const closeButton = overlayEl.querySelector("[data-patch-notes-close]");
  closeButton?.addEventListener("click", hidePatchNotes);
}

function createCollabSplash() {
  const el = document.createElement("div");
  el.className = "collab-splash";
  el.innerHTML = `
    <div class="collab-particles" data-collab-particles></div>
    <div class="collab-beam"></div>
    <div class="collab-orb collab-orb-left"></div>
    <div class="collab-orb collab-orb-right"></div>
    <div class="collab-stage">
      <div class="collab-logo-wrap logo-left">
        <div class="collab-logo-card">
          <img class="collab-logo-img logo-glitch-new" src="./assets/yoshi.png" alt="YoshiYoshi New">
          <img class="collab-logo-img logo-glitch-old" src="./assets/yoshiyoshi-logo.png" alt="YoshiYoshi" onerror="this.style.opacity='0.3'">
        </div>
        <p class="collab-logo-name">YoshiYoshi</p>
      </div>
      <div class="collab-x-wrap">
        <div class="collab-x-ring">
          <span class="collab-x-text">×</span>
        </div>
      </div>
      <div class="collab-logo-wrap logo-right">
        <div class="collab-logo-card">
          <img class="collab-logo-img" src="./assets/clockboard-logo-icon.png" alt="Clock Board">
        </div>
        <p class="collab-logo-name">Clock Board</p>
      </div>
    </div>
    <div class="collab-tagline-wrap">
      <p class="collab-tagline">🎉 コラボ開催中！</p>
      <p class="collab-tagline-sub">YoshiYoshi × Clock Board Special Collaboration</p>
      <button class="collab-ok-btn" data-collab-ok>OK</button>
    </div>
  `;
  document.body.append(el);

  // Generate floating particles
  const particlesEl = el.querySelector("[data-collab-particles]");
  for (let i = 0; i < 18; i++) {
    const p = document.createElement("div");
    p.className = "collab-particle";
    const size = 4 + Math.random() * 8;
    p.style.cssText = [
      `left: ${Math.random() * 100}%`,
      `width: ${size}px`,
      `height: ${size}px`,
      `animation-duration: ${3 + Math.random() * 5}s`,
      `animation-delay: ${Math.random() * 3}s`,
      `opacity: ${0.3 + Math.random() * 0.5}`
    ].join(";");
    particlesEl.append(p);
  }

  // Canvas-based glitch blocks synchronized with CSS animation phases
  const leftCard = el.querySelector(".logo-left .collab-logo-card");
  if (leftCard) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;inset:0;z-index:20;pointer-events:none;border-radius:28px;width:100%;height:100%;";
    leftCard.appendChild(canvas);

    const COLORS = [
      "rgba(255,0,0,0.75)", "rgba(0,255,255,0.75)", "rgba(255,0,255,0.6)",
      "rgba(0,255,0,0.5)", "rgba(255,255,255,0.9)", "rgba(0,0,0,0.95)",
      "rgba(255,200,0,0.65)", "rgba(79,195,247,0.8)"
    ];

    function drawGlitch(intensity = 1) {
      canvas.width = leftCard.offsetWidth;
      canvas.height = leftCard.offsetHeight;
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const blocks = Math.floor((4 + Math.random() * 10) * intensity);
      for (let i = 0; i < blocks; i++) {
        const color = COLORS[Math.floor(Math.random() * COLORS.length)];
        const x = Math.random() * canvas.width;
        const y = Math.random() * canvas.height;
        const w = 6 + Math.random() * 90 * intensity;
        const h = 2 + Math.random() * 14;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
        // Horizontal corruption strip
        if (Math.random() > 0.55) {
          ctx.fillStyle = `rgba(255,255,255,${0.08 + Math.random() * 0.25})`;
          ctx.fillRect(0, y + Math.random() * 8, canvas.width, 1 + Math.random() * 3);
        }
        // Full-width dark band
        if (Math.random() > 0.78) {
          ctx.fillStyle = `rgba(0,0,0,${0.3 + Math.random() * 0.5})`;
          ctx.fillRect(0, Math.random() * canvas.height, canvas.width, 2 + Math.random() * 6);
        }
      }
    }

    function runGlitchBurst(durationMs, intensity, clearAfter = true) {
      const end = Date.now() + durationMs;
      const tick = () => {
        if (Date.now() >= end) {
          if (clearAfter) {
            canvas.width = leftCard.offsetWidth;
            canvas.height = leftCard.offsetHeight;
          }
          return;
        }
        drawGlitch(intensity);
        window.setTimeout(tick, 30 + Math.random() * 40);
      };
      tick();
    }

    // Phase 1 – RGB split glitch: 875ms, 175ms burst
    window.setTimeout(() => runGlitchBurst(200, 1.2), 875);
    // Phase 2 – Rapid flicker: 1540ms, heavy 250ms burst
    window.setTimeout(() => runGlitchBurst(280, 2), 1540);
    // Phase 3 – Final breakdown: 1960ms, extreme intensity, then vanish
    window.setTimeout(() => runGlitchBurst(220, 5, true), 1960);
    // Clean up canvas after animation
    window.setTimeout(() => canvas.remove(), 2300);
  }

  return el;
}

function showCollabSplash(onComplete = () => {}) {
  const el = createCollabSplash();

  function dismiss() {
    // Disable button immediately to prevent double-click
    const okBtn = el.querySelector("[data-collab-ok]");
    if (okBtn) {
      okBtn.disabled = true;
      okBtn.style.pointerEvents = "none";
    }

    // Stage 1: Burst flash overlay
    const burst = document.createElement("div");
    burst.style.cssText = `
      position:absolute; inset:0; z-index:10;
      background: radial-gradient(ellipse at center, rgba(255,255,255,0.95) 0%, rgba(79,195,247,0.8) 30%, transparent 70%);
      opacity:0; pointer-events:none;
      animation: collab-burst-flash 0.55s cubic-bezier(0.16,1,0.3,1) forwards;
    `;
    el.appendChild(burst);

    // Stage 2: While burst plays, shrink logos inward
    const stage = el.querySelector(".collab-stage");
    const tagline = el.querySelector(".collab-tagline-wrap");
    if (stage) stage.style.cssText += "transition: transform 0.4s cubic-bezier(0.7,0,0.84,0), opacity 0.4s ease; transform: scale(1.08); opacity:0;";
    if (tagline) tagline.style.cssText += "transition: transform 0.3s ease, opacity 0.3s ease; transform: translateY(12px); opacity:0;";

    // Stage 3: Snap to pitch black, then fluorescent flicker on
    window.setTimeout(() => {
      const blackout = document.createElement("div");
      blackout.style.cssText = `
        position: fixed; inset: 0; z-index: 99999;
        background: #000; pointer-events: none;
      `;
      document.body.appendChild(blackout);
      
      el.remove();
      onComplete();

      // Start flicker after a longer, suspenseful dark pause (1.2 seconds)
      window.setTimeout(() => {
        blackout.style.animation = "fluorescent-flicker 1.8s ease-out forwards";
        window.setTimeout(() => blackout.remove(), 1900);
      }, 1200);

    }, 450);
  }

  // Animate in
  void el.offsetWidth;
  el.classList.add("is-entering");

  window.setTimeout(() => {
    el.classList.remove("is-entering");
    el.classList.add("is-visible");
  }, 500);

  // Wait for OK button click
  el.querySelector("[data-collab-ok]")?.addEventListener("click", dismiss);
}

function runStartupAfterSplash() {
  showCollabSplash(() => {
    showPatchNotes();
  });
}

function initEntrySplash(onComplete = () => {}) {
  const splashEl = document.querySelector("[data-entry-splash]");
  if (!splashEl) {
    onComplete();
    return;
  }

  document.body.classList.add("has-entry-splash");

  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const visibleDuration = reduceMotion ? 1000 : 3000;
  const hideDuration = reduceMotion ? 260 : 560;

  window.setTimeout(() => {
    splashEl.classList.add("is-hidden");
    document.body.classList.remove("has-entry-splash");
  }, visibleDuration);

  window.setTimeout(() => {
    splashEl.remove();
    onComplete();
  }, visibleDuration + hideDuration + 40);
}

function dismissEntrySplashImmediately() {
  const splashEl = document.querySelector("[data-entry-splash]");
  if (!splashEl) {
    return;
  }

  document.body.classList.remove("has-entry-splash");
  splashEl.remove();
}

function getSessionStorageSafe() {
  try {
    return window.sessionStorage;
  } catch (error) {
    return null;
  }
}

function shouldSkipStartupUxOnce() {
  const storage = getSessionStorageSafe();
  if (!storage) {
    return false;
  }

  return storage.getItem(STARTUP_UX_SKIP_ONCE_KEY) === "1";
}

function setStartupUxSkipOnce() {
  const storage = getSessionStorageSafe();
  if (!storage) {
    return;
  }

  storage.setItem(STARTUP_UX_SKIP_ONCE_KEY, "1");
}

function consumeStartupUxSkipOnce() {
  const storage = getSessionStorageSafe();
  if (!storage) {
    return;
  }

  storage.removeItem(STARTUP_UX_SKIP_ONCE_KEY);
}

function initStartupUxSkipOnInternalNavigation() {
  const internalLinks = document.querySelectorAll('a[href="./edit.html"], a[href="./test.html"]');

  internalLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      const isPlainNavigation =
        event.button === 0 &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        !event.altKey;

      if (!isPlainNavigation) {
        return;
      }

      setStartupUxSkipOnce();
    });
  });
}

function getTokyoDayKey(now) {
  return tokyoDayKeyFormatter.format(now);
}

function syncJournalAlertDay(now) {
  const dayKey = getTokyoDayKey(now);
  if (dayKey === lastJournalAlertDayKey) {
    return;
  }

  lastJournalAlertDayKey = dayKey;
  journalAlertKeys.clear();
}

function isLessonSlot(slot) {
  return /^\d+限$/.test(slot.name);
}

function isWeekendDay(weekday) {
  return weekday === "saturday" || weekday === "sunday";
}

function isFiveMinuteNotifyWindow(activeSlot, remainingSeconds, weekday) {
  if (!activeSlot || remainingSeconds <= 0 || remainingSeconds > 5 * 60) {
    return false;
  }

  if (isWeekendDay(weekday)) {
    return true;
  }

  return isLessonSlot(activeSlot);
}

function shouldShowJournalText(activeSlot, remainingSeconds, weekday) {
  if (isWeekendDay(weekday)) {
    return false;
  }

  return isLessonSlot(activeSlot) && remainingSeconds > 0 && remainingSeconds <= 5 * 60;
}

function getJournalOverlay() {
  let overlayEl = document.querySelector(".journal-alert-overlay");
  if (overlayEl) {
    return overlayEl;
  }

  overlayEl = document.createElement("div");
  overlayEl.className = "journal-alert-overlay";
  overlayEl.innerHTML = `
    <div class="journal-alert-box">
      <p class="journal-alert-label">Reminder</p>
      <p class="journal-alert-text">日誌の時間です</p>
    </div>
  `;
  document.body.append(overlayEl);
  return overlayEl;
}

function showJournalOverlay() {
  const overlayEl = getJournalOverlay();
  overlayEl.classList.add("is-active");

  window.clearTimeout(journalOverlayTimerId);
  journalOverlayTimerId = window.setTimeout(() => {
    overlayEl.classList.remove("is-active");
  }, 4200);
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

function updateLessonEndOverlayClock(now) {
  const clockTextEl = document.querySelector("[data-lesson-end-clock]");
  if (!clockTextEl) {
    return;
  }

  clockTextEl.textContent = timeFormatter.format(now);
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

function renderLessonEndOverlayState(now, slotEndSeconds) {
  const overlayEl = getLessonEndOverlay();
  const textEl = overlayEl.querySelector("[data-lesson-end-text]");
  const rippleEl = overlayEl.querySelector("[data-lesson-end-ripple]");
  const rippleOuterEl = overlayEl.querySelector("[data-lesson-end-ripple-outer]");
  const parts = timeFormatter.formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  const second = Number(parts.find((part) => part.type === "second")?.value ?? 0);
  const currentSecondsOfDay = (hour * 60 * 60) + (minute * 60) + second;
  const remainingSeconds = Math.max(0, slotEndSeconds - currentSecondsOfDay);

  updateLessonEndOverlayClock(now);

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

function showLessonEndOverlay(now, slotEndSeconds) {
  const overlayEl = getLessonEndOverlay();
  let lastPlayedRemainingSeconds = null;
  renderLessonEndOverlayState(now, slotEndSeconds);
  overlayEl.classList.remove("is-leaving");
  overlayEl.classList.add("is-active");
  document.body.classList.add("has-lesson-end-overlay");

  window.clearTimeout(lessonEndOverlayTimerId);
  window.clearInterval(lessonEndOverlayTickTimerId);

  const runOverlayTick = () => {
    const tickNow = new Date();
    const parts = timeFormatter.formatToParts(tickNow);
    const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
    const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
    const second = Number(parts.find((part) => part.type === "second")?.value ?? 0);
    const currentSecondsOfDay = (hour * 60 * 60) + (minute * 60) + second;
    const remainingSeconds = Math.max(0, slotEndSeconds - currentSecondsOfDay);

    renderLessonEndOverlayState(tickNow, slotEndSeconds);

    if (remainingSeconds !== lastPlayedRemainingSeconds) {
      if (remainingSeconds >= 1 && remainingSeconds <= 5) {
        playLessonEndTickSound().catch(() => {});
      } else if (remainingSeconds === 0) {
        playLessonEndFinalSound().catch(() => {});
      }

      lastPlayedRemainingSeconds = remainingSeconds;
    }
  };

  runOverlayTick();
  lessonEndOverlayTickTimerId = window.setInterval(runOverlayTick, 1000);

  const overlayDuration = Math.max(1600, ((slotEndSeconds - ((now.getHours() * 3600) + (now.getMinutes() * 60) + now.getSeconds())) + 2) * 1000);
  lessonEndOverlayTimerId = window.setTimeout(() => {
    hideLessonEndOverlay();
  }, overlayDuration);
}

function getAudioContext() {
  if (audioContext) {
    return audioContext;
  }

  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) {
    return null;
  }

  audioContext = new Context();
  return audioContext;
}

async function playJournalAlertSound() {
  const context = getAudioContext();
  if (!context) {
    return;
  }

  if (context.state === "suspended") {
    await context.resume();
  }

  const now = context.currentTime;
  const tones = [
    { frequency: 659.25, startAt: 0, duration: 0.11 },
    { frequency: 783.99, startAt: 0.12, duration: 0.14 }
  ];

  for (const tone of tones) {
    const oscillator = context.createOscillator();
    const gainNode = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = tone.frequency;
    gainNode.gain.value = 0.08;

    oscillator.connect(gainNode);
    gainNode.connect(context.destination);

    const startAt = now + tone.startAt;
    oscillator.start(startAt);
    oscillator.stop(startAt + tone.duration);
  }
}

async function playLessonEndTickSound() {
  const context = getAudioContext();
  if (!context) return;

  if (context.state === "suspended") {
    await context.resume();
  }

  const now = context.currentTime;
  const oscillator = context.createOscillator();
  const gainNode = context.createGain();

  oscillator.type = "sine";
  oscillator.frequency.value = 440;
  gainNode.gain.value = 0.2;

  oscillator.connect(gainNode);
  gainNode.connect(context.destination);

  oscillator.start(now);
  oscillator.stop(now + 0.09);
}

async function playLessonEndFinalSound() {
  const context = getAudioContext();
  if (!context) return;

  if (context.state === "suspended") {
    await context.resume();
  }

  const now = context.currentTime;

  const tones = [
    { frequency: 885, startAt: 0, duration: 0.52, type: "triangle", volume: 0.16 }
  ];

  for (const tone of tones) {
    const oscillator = context.createOscillator();
    const gainNode = context.createGain();

    oscillator.type = tone.type ?? "sine";
    oscillator.frequency.value = tone.frequency;
    gainNode.gain.value = tone.volume ?? 0.12;

    oscillator.connect(gainNode);
    gainNode.connect(context.destination);

    const startAt = now + tone.startAt;
    oscillator.start(startAt);
    oscillator.stop(startAt + tone.duration);
  }
}

function primeAudioContext() {
  const context = getAudioContext();
  if (!context || context.state !== "suspended") {
    return;
  }

  context.resume().catch(() => {
    // Browsers may block audio until a trusted interaction.
  });
}

function runJournalReminder(activeSlot, weekday, now) {
  const dayKey = getTokyoDayKey(now);
  const slotKey = `${dayKey}:${weekday}:${activeSlot.id}`;

  if (journalAlertKeys.has(slotKey)) {
    return;
  }

  journalAlertKeys.add(slotKey);
  showJournalOverlay();
  playJournalAlertSound().catch((error) => {
    console.warn("Failed to play journal reminder sound", error);
  });
}

function runLessonEndChime(schedule, now) {
  const dayKey = getTokyoDayKey(now);
  const parts = timeFormatter.formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  const second = Number(parts.find((part) => part.type === "second")?.value ?? 0);
  const currentSecondsOfDay = (hour * 60 * 60) + (minute * 60) + second;

  if (lastTickDayKey !== dayKey || lastTickSecondsOfDay === null || currentSecondsOfDay < lastTickSecondsOfDay) {
    lastTickDayKey = dayKey;
    lastTickSecondsOfDay = currentSecondsOfDay;
    return;
  }

  for (const slot of schedule) {
    if (!isLessonSlot(slot)) {
      continue;
    }

    const slotEndSeconds = parseTimeToMinutes(slot.end) * 60;
    const countdownStartSeconds = slotEndSeconds - 5;
    const countdownKey = `${dayKey}:${slot.id}:countdown`;
    if (lastTickSecondsOfDay < slotEndSeconds && currentSecondsOfDay >= slotEndSeconds) {
      const alarmKey = `${dayKey}:${slot.id}:end`;
      if (!triggeredAlarms.has(alarmKey)) {
        triggeredAlarms.add(alarmKey);
      }
    }

    if (lastTickSecondsOfDay < countdownStartSeconds && currentSecondsOfDay >= countdownStartSeconds) {
      if (!triggeredWarnings.has(countdownKey)) {
        triggeredWarnings.add(countdownKey);
        showLessonEndOverlay(now, slotEndSeconds);
      }
    }
  }

  lastTickDayKey = dayKey;
  lastTickSecondsOfDay = currentSecondsOfDay;
}

function syncPresentationMode() {
  const isFullscreen = Boolean(document.fullscreenElement);
  document.body.classList.toggle("presentation-mode", isFullscreen);

  if (!isFullscreen) {
    shouldOpenTimerAfterFullscreen = false;
    fullscreenMode = null;
    hideFullscreenTimerOverlay();
    return;
  }

  document.body.classList.toggle("timer-presentation-mode", fullscreenMode === "timer");

  if (isFullscreen) {
    requestScreenWakeLock().catch(() => {});
  }

  if (shouldOpenTimerAfterFullscreen) {
    shouldOpenTimerAfterFullscreen = false;
    showFullscreenTimerOverlay();
  }
}

function getFullscreenCurtain() {
  let curtainEl = document.querySelector(".fullscreen-curtain");
  if (curtainEl) {
    return curtainEl;
  }

  curtainEl = document.createElement("div");
  curtainEl.className = "fullscreen-curtain";
  curtainEl.innerHTML = `
    <div class="fullscreen-curtain-ring fullscreen-curtain-ring-1"></div>
    <div class="fullscreen-curtain-ring fullscreen-curtain-ring-2"></div>
    <div class="fullscreen-curtain-ring fullscreen-curtain-ring-3"></div>
    <div class="fullscreen-curtain-hud">
      <div class="fullscreen-curtain-icon">⚡</div>
      <div class="fullscreen-curtain-dataline"></div>
      <p class="fullscreen-curtain-text">FULL SCREEN MODE</p>
      <p class="fullscreen-curtain-sub">ACTIVATING DISPLAY SYSTEM</p>
      <div class="fullscreen-curtain-dataline"></div>
    </div>
  `;
  document.body.append(curtainEl);
  return curtainEl;
}

async function playFullscreenTransition() {
  const curtainEl = getFullscreenCurtain();
  curtainEl.classList.remove("is-leaving", "is-entering");
  curtainEl.classList.add("is-active");
  void curtainEl.offsetWidth;
  curtainEl.classList.add("is-entering");

  await new Promise((resolve) => {
    window.setTimeout(resolve, 650);
  });

  curtainEl.classList.remove("is-entering");
}

async function releaseFullscreenTransition() {
  const curtainEl = getFullscreenCurtain();
  curtainEl.classList.remove("is-entering");
  curtainEl.classList.add("is-leaving");

  await new Promise((resolve) => {
    window.setTimeout(resolve, 320);
  });

  curtainEl.classList.remove("is-leaving", "is-active");
}

async function togglePresentationMode() {
  if (isPatchNotesActive()) {
    return;
  }

  if (isFullscreenTransitioning) {
    return;
  }

  try {
    primeAudioContext();
    if (!document.fullscreenElement) {
      isFullscreenTransitioning = true;
      fullscreenMode = "clock";
      await playFullscreenTransition();
      await document.documentElement.requestFullscreen();
      await releaseFullscreenTransition();
    } else {
      fullscreenMode = null;
      await document.exitFullscreen();
    }
  } catch (error) {
    getFullscreenCurtain().classList.remove("is-entering", "is-leaving", "is-active");
    console.error("Failed to toggle presentation mode", error);
  } finally {
    isFullscreenTransitioning = false;
  }
}

function updateClock() {
  const state = loadState();
  const { now, weekday, minutes, seconds } = getTokyoNow();
  updateLessonEndOverlayClock(now);
  syncJournalAlertDay(now);
  const {
    schedule,
    activeIndex,
    nextIndex,
    completedCount
  } = renderTodaySchedule(weekday, minutes, state);

  renderWeekGrid(weekday, state);
  runLessonEndChime(schedule, now);

  clockEl.textContent = timeFormatter.format(now);
  dateEl.textContent = dateFormatter.format(now);
  todayLabelEl.textContent = dayLabels[weekday] ?? weekday.toUpperCase();

  let countdownTargetSeconds = 0;
  let progress = 0;
  const remainingClasses = countRemainingClassesUntilClosing(schedule, minutes);

  remainingCountEl.textContent = `${remainingClasses}コマ`;

  if (activeIndex >= 0) {
    const activeSlot = schedule[activeIndex];
    const slotStart = parseTimeToMinutes(activeSlot.start);
    const slotEnd = parseTimeToMinutes(activeSlot.end);
    const nowSeconds = minutes * 60 + seconds;

    countdownTargetSeconds = slotEnd * 60 - nowSeconds;
    progress = ((minutes - slotStart) * 60 + seconds) / ((slotEnd - slotStart) * 60);
    const dayKey = getTokyoDayKey(now);
    const warningKey = `${dayKey}:${activeSlot.id}`;
    const shouldNotify = isFiveMinuteNotifyWindow(activeSlot, countdownTargetSeconds, weekday);
    const showJournalText = shouldShowJournalText(activeSlot, countdownTargetSeconds, weekday);

    if (shouldNotify && !triggeredWarnings.has(warningKey)) {
      triggeredWarnings.add(warningKey);
      playJournalAlertSound().catch(() => {});
    }

    currentPeriodEl.textContent = showJournalText
      ? "日誌の時間です"
      : `${activeSlot.name} の時間です`;
    currentFocusEl.textContent = activeSlot.name;
    currentNoteEl.textContent = formatSlotNote(activeSlot);
    if (activeSlot.name === "放課後") {
      nextFocusEl.textContent = "お疲れ様！\nまた明日👋";
    } else {
      nextFocusEl.textContent = nextIndex >= 0
        ? formatNextFocus(schedule[nextIndex])
        : "このあとは\n予定なし";
    }
  } else if (nextIndex >= 0 && minutes < parseTimeToMinutes(schedule[nextIndex].start)) {
    const nextSlot = schedule[nextIndex];
    const nowSeconds = minutes * 60 + seconds;

    countdownTargetSeconds = parseTimeToMinutes(nextSlot.start) * 60 - nowSeconds;
    progress = 0;
    currentPeriodEl.textContent = `次は ${nextSlot.name}`;
    currentFocusEl.textContent = "開始前";
    currentNoteEl.textContent = `${nextSlot.start} から ${nextSlot.name} が始まります。`;
    nextFocusEl.textContent = formatNextFocus(nextSlot);
    
  } else {
    currentPeriodEl.textContent = "授業時間外";
    currentFocusEl.textContent = completedCount > 0 ? "終了しました" : "本日の授業はありません";
    currentNoteEl.textContent = completedCount > 0
      ? "今日の予定はすべて終わりました。"
      : "予定変更ページから時間割を追加できます。";
    nextFocusEl.textContent = "また明日";
  }

  countdownEl.textContent = formatRemaining(countdownTargetSeconds);
  progressEl.style.width = `${Math.max(0, Math.min(progress, 1)) * 100}%`;

  const adHudClockEl = document.querySelector("[data-ad-hud-clock]");
  if (adHudClockEl) adHudClockEl.textContent = timeFormatter.format(now);
  
  const adHudCountdownEl = document.querySelector("[data-ad-hud-countdown]");
  if (adHudCountdownEl) adHudCountdownEl.textContent = formatRemaining(countdownTargetSeconds);

  const adOverlay = document.getElementById("yoshiAdOverlay");
  if (adOverlay) {
    if (activeIndex === -1 && nextIndex > 0) {
      const nextSlot = schedule[nextIndex];
      const prevSlot = schedule[nextIndex - 1];
      const breakMinutes = parseTimeToMinutes(nextSlot.start) - parseTimeToMinutes(prevSlot.end);
      
      // 10分休みのうち、5分経過後（残り5分以下）になったら表示する
      if (breakMinutes === 10 && countdownTargetSeconds > 0 && countdownTargetSeconds <= 300) {
        if (window.lastAutoAdIndex !== nextIndex) {
          window.lastAutoAdIndex = nextIndex;
          if (window.runCinematicAd) window.runCinematicAd();
        }
      }
    }
  }
}

function scheduleNextSecondTick() {
  window.clearTimeout(secondTickTimerId);

  const now = new Date();
  const delay = Math.max(50, 1000 - now.getMilliseconds());

  secondTickTimerId = window.setTimeout(() => {
    updateClock();
    scheduleNextSecondTick();
  }, delay);
}

function scheduleFiveMinuteResync() {
  window.clearTimeout(fiveMinuteSyncTimerId);

  const now = new Date();
  const elapsedInCurrentFiveMinutes =
    ((now.getMinutes() % 5) * 60 * 1000) +
    (now.getSeconds() * 1000) +
    now.getMilliseconds();
  const delay = Math.max(50, (5 * 60 * 1000) - elapsedInCurrentFiveMinutes);

  fiveMinuteSyncTimerId = window.setTimeout(() => {
    updateClock();
    scheduleNextSecondTick();
    scheduleFiveMinuteResync();
  }, delay);
}

function canUseWakeLock() {
  return typeof navigator !== "undefined" && "wakeLock" in navigator && typeof navigator.wakeLock?.request === "function";
}

function clearWakeLockRetryTimer() {
  window.clearTimeout(wakeLockRetryTimerId);
  wakeLockRetryTimerId = null;
}

function scheduleWakeLockRetry(delay = 20000) {
  if (!canUseWakeLock()) {
    return;
  }

  clearWakeLockRetryTimer();
  wakeLockRetryTimerId = window.setTimeout(() => {
    requestScreenWakeLock().catch(() => {});
  }, delay);
}

async function releaseScreenWakeLock() {
  clearWakeLockRetryTimer();

  if (!wakeLockSentinel) {
    return;
  }

  const currentSentinel = wakeLockSentinel;
  wakeLockSentinel = null;

  try {
    await currentSentinel.release();
  } catch (error) {
    // Ignore release failures from browser state changes.
  }
}

async function requestScreenWakeLock() {
  if (!canUseWakeLock() || document.visibilityState !== "visible" || wakeLockSentinel) {
    return;
  }

  try {
    wakeLockSentinel = await navigator.wakeLock.request("screen");

    wakeLockSentinel.addEventListener("release", () => {
      wakeLockSentinel = null;
      if (document.visibilityState === "visible") {
        scheduleWakeLockRetry(1200);
      }
    });
  } catch (error) {
    scheduleWakeLockRetry();
  }
}

function initScreenWakeLock() {
  if (!canUseWakeLock()) {
    return;
  }

  requestScreenWakeLock().catch(() => {});

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      requestScreenWakeLock().catch(() => {});
      return;
    }

    releaseScreenWakeLock().catch(() => {});
  });

  window.addEventListener("focus", () => {
    requestScreenWakeLock().catch(() => {});
  });

  document.addEventListener("pointerdown", () => {
    requestScreenWakeLock().catch(() => {});
  }, { passive: true });

  document.addEventListener("keydown", () => {
    requestScreenWakeLock().catch(() => {});
  });

  window.addEventListener("beforeunload", () => {
    releaseScreenWakeLock().catch(() => {});
  });
}

window.addEventListener("storage", () => {
  updateClock();
});

document.addEventListener("pointerdown", primeAudioContext, { passive: true });
document.addEventListener("keydown", primeAudioContext);
document.addEventListener("fullscreenchange", syncPresentationMode);

document.addEventListener("keydown", (event) => {
  const isTypingTarget = event.target instanceof HTMLElement && (
    event.target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)
  );

  if (
    isPatchNotesActive() ||
    isTypingTarget ||
    event.repeat ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    !["f", "t", "y"].includes(event.key.toLowerCase())
  ) {
    return;
  }

  event.preventDefault();
  if (event.key.toLowerCase() === "y") {
    if (window.toggleYoshiAd) window.toggleYoshiAd();
    return;
  }

  if (event.key.toLowerCase() === "f") {
    fullscreenMode = document.fullscreenElement ? null : "clock";
    togglePresentationMode();
    return;
  }

  if (document.fullscreenElement) {
    fullscreenMode = "timer";
    showFullscreenTimerOverlay();
    return;
  }

  shouldOpenTimerAfterFullscreen = true;
  fullscreenMode = "timer";
  togglePresentationMode();
});

updateClock();
syncPresentationMode();
scheduleNextSecondTick();
scheduleFiveMinuteResync();
initScreenWakeLock();
initPatchNotes();
initFullscreenTimerOverlay();
initStartupUxSkipOnInternalNavigation();
if (shouldSkipStartupUxOnce()) {
  consumeStartupUxSkipOnce();
  dismissEntrySplashImmediately();
} else {
  initEntrySplash(runStartupAfterSplash);
}

window.resetAll = function () {
  console.log("reset押された");
  resetSchedule();
  location.reload();
};

window.toggleYoshiAd = function () {
  if (window.isCinematicAdRunning) return;
  window.isCinematicAdRunning = true;

  // 1. コラボ画面のコピーを作成（OKボタンなし）
  const splash = createCollabSplash();
  const okBtn = splash.querySelector("[data-collab-ok]");
  if (okBtn) okBtn.remove();
  
  // 他の要素の上に強制表示
  splash.style.zIndex = "99990";
  document.body.appendChild(splash);
  
  // 入場アニメーション
  void splash.offsetWidth;
  splash.classList.add("is-entering");
  
  window.setTimeout(() => {
    splash.classList.remove("is-entering");
    splash.classList.add("is-visible");
  }, 500);

  // 2. 3.5秒後に暗転（フェードトゥブラック）
  window.setTimeout(() => {
    const fadeBlackout = document.createElement("div");
    fadeBlackout.style.cssText = `
      position: fixed; inset: 0; z-index: 99995;
      background: #000; opacity: 0; transition: opacity 0.8s ease; pointer-events: none;
    `;
    document.body.appendChild(fadeBlackout);
    
    void fadeBlackout.offsetWidth;
    fadeBlackout.style.opacity = "1";

    // 3. 暗転完了後、コラボ画面を消して10秒間の広告を表示
    window.setTimeout(() => {
      splash.remove();
      
      const adOverlay = document.getElementById("yoshiAdOverlay");
      if (adOverlay) {
        adOverlay.classList.add("is-active");
        adOverlay.style.zIndex = "99992";
      }

      // 暗転を解除して広告を露出
      fadeBlackout.style.opacity = "0";
      window.setTimeout(() => fadeBlackout.remove(), 800);

      // 4. 10秒後に終了アニメーション（バースト → ピカピカ点灯）
      window.setTimeout(() => {
        // バーストフラッシュ
        const burst = document.createElement("div");
        burst.style.cssText = `
          position:fixed; inset:0; z-index:99999;
          background: radial-gradient(ellipse at center, rgba(255,255,255,0.95) 0%, rgba(79,195,247,0.8) 30%, transparent 70%);
          opacity:0; pointer-events:none;
          animation: collab-burst-flash 0.55s cubic-bezier(0.16,1,0.3,1) forwards;
        `;
        document.body.appendChild(burst);

        // 広告カードをちょっと縮小させて消す
        const card = adOverlay.querySelector(".yoshi-ad-card");
        if(card) {
          card.style.transition = "transform 0.4s cubic-bezier(0.7,0,0.84,0), opacity 0.4s ease";
          card.style.transform = "scale(1.08)";
          card.style.opacity = "0";
        }

        // バーストのピークで真っ暗にスナップし、蛍光灯点滅で復帰
        window.setTimeout(() => {
          const exitBlackout = document.createElement("div");
          exitBlackout.style.cssText = `
            position: fixed; inset: 0; z-index: 99999;
            background: #000; pointer-events: none;
          `;
          document.body.appendChild(exitBlackout);
          
          burst.remove();
          if (adOverlay) {
            adOverlay.classList.remove("is-active");
            if(card) {
              card.style.transition = "";
              card.style.transform = "";
              card.style.opacity = "";
            }
          }

          // 1.2秒のタメの後、チカチカ点灯
          window.setTimeout(() => {
            exitBlackout.style.animation = "fluorescent-flicker 1.8s ease-out forwards";
            window.setTimeout(() => {
              exitBlackout.remove();
              window.isCinematicAdRunning = false;
            }, 1900);
          }, 1200);

        }, 450);

      }, 10000); // 10秒間の広告表示

    }, 800);

  }, 5000); // コラボ画面の表示時間（5秒）
};
