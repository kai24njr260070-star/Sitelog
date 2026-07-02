import { formatRemaining } from "./shared.js";

const STORAGE_KEY = "nchutobu-floating-timer-state-v1";

let floatingTimerRoot = null;
let floatingTimerState = null;
let floatingTimerTickId = null;
let floatingTimerVisible = false;
let floatingTimerPopupWindow = null;
let floatingTimerOptions = {
  autoOpen: false,
  hideTab: false,
  popoutMode: false
};

function pad2(value) {
  return String(value).padStart(2, "0");
}

function getSafeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function loadStoredState() {
  const storage = getSafeStorage();
  if (!storage) {
    return null;
  }

  try {
    const raw = storage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveStoredState() {
  const storage = getSafeStorage();
  if (!storage) {
    return;
  }

  try {
    if (!floatingTimerState) {
      storage.removeItem(STORAGE_KEY);
      return;
    }

    storage.setItem(STORAGE_KEY, JSON.stringify(floatingTimerState));
  } catch {
    // Ignore storage failures in private mode or restricted contexts.
  }
}

function syncStateFromStorage() {
  const storedState = loadStoredState();
  floatingTimerState = storedState ? { ...storedState } : null;
}

function getDurationMs() {
  const minutesValue = Number(document.querySelector("[data-floating-timer-minutes]")?.value || 0);
  const secondsValue = Number(document.querySelector("[data-floating-timer-seconds]")?.value || 0);
  const safeMinutes = Math.max(0, Math.floor(minutesValue));
  const safeSeconds = Math.max(0, Math.min(59, Math.floor(secondsValue)));
  return ((safeMinutes * 60) + safeSeconds) * 1000;
}

function formatClock(totalMs) {
  const totalSeconds = Math.max(0, Math.ceil(totalMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

function clearTick() {
  window.clearInterval(floatingTimerTickId);
  floatingTimerTickId = null;
}

function getRemainingMs() {
  if (!floatingTimerState) {
    return getDurationMs();
  }

  if (!floatingTimerState.running) {
    return floatingTimerState.remainingMs;
  }

  const elapsedMs = Date.now() - floatingTimerState.startedAt;
  return Math.max(0, floatingTimerState.remainingMs - elapsedMs);
}

function syncDisplay() {
  const displayEl = document.querySelector("[data-floating-timer-display]");
  const ringEl = document.querySelector("[data-floating-timer-ring]");
  const pauseButtonEl = document.querySelector("[data-floating-timer-pause]");
  const statusEl = document.querySelector("[data-floating-timer-status]");
  const openLabelEl = document.querySelector("[data-floating-timer-toggle-label]");
  const popupButtonEl = document.querySelector("[data-floating-timer-popout]");
  const remainingMs = getRemainingMs();
  const durationMs = floatingTimerState?.durationMs ?? getDurationMs();
  const progress = durationMs > 0 ? Math.max(0, Math.min(1, remainingMs / durationMs)) : 0;

  if (displayEl) {
    displayEl.textContent = formatClock(remainingMs);
  }

  if (ringEl) {
    ringEl.style.setProperty("--timer-progress", String(progress));
  }

  if (pauseButtonEl) {
    pauseButtonEl.textContent = floatingTimerState?.running ? "一時停止" : "再開";
    pauseButtonEl.disabled = !floatingTimerState;
  }

  if (statusEl && floatingTimerState) {
    statusEl.textContent = floatingTimerState.running
      ? `${formatRemaining(Math.ceil(remainingMs / 1000))} 残り`
      : "準備完了";
  }

  if (openLabelEl) {
    openLabelEl.textContent = floatingTimerVisible ? "M TIMER" : "M TIMER";
  }

  if (popupButtonEl) {
    popupButtonEl.textContent = floatingTimerPopupWindow && !floatingTimerPopupWindow.closed ? "別窓を開く" : "別窓で開く";
  }
}

function runTick() {
  clearTick();
  floatingTimerTickId = window.setInterval(() => {
    const remainingMs = getRemainingMs();
    syncDisplay();

    if (remainingMs > 0) {
      return;
    }

    clearTick();
    if (floatingTimerState) {
      floatingTimerState.running = false;
      floatingTimerState.remainingMs = 0;
      saveStoredState();
    }
    syncDisplay();
    const statusEl = document.querySelector("[data-floating-timer-status]");
    if (statusEl) {
      statusEl.textContent = "タイマーが終了しました。";
    }
  }, 33);
}

function showTimer() {
  if (!floatingTimerRoot) {
    return;
  }

  floatingTimerRoot.classList.add("is-open");
  floatingTimerVisible = true;
  syncDisplay();
}

function hideTimer() {
  if (!floatingTimerRoot) {
    return;
  }

  floatingTimerRoot.classList.remove("is-open");
  floatingTimerVisible = false;
}

function toggleTimer() {
  if (floatingTimerVisible) {
    hideTimer();
  } else {
    showTimer();
  }
}

function startTimer() {
  const durationMs = getDurationMs();
  if (durationMs <= 0) {
    const statusEl = document.querySelector("[data-floating-timer-status]");
    if (statusEl) {
      statusEl.textContent = "1秒以上の時間を入れてください。";
    }
    return;
  }

  floatingTimerState = {
    durationMs,
    remainingMs: durationMs,
    startedAt: Date.now(),
    running: true
  };
  saveStoredState();
  syncDisplay();
  runTick();
}

function togglePause() {
  if (!floatingTimerState) {
    const statusEl = document.querySelector("[data-floating-timer-status]");
    if (statusEl) {
      statusEl.textContent = "先にタイマー開始を押してください。";
    }
    return;
  }

  if (floatingTimerState.running) {
    floatingTimerState.remainingMs = getRemainingMs();
    floatingTimerState.running = false;
    clearTick();
  } else {
    floatingTimerState.startedAt = Date.now();
    floatingTimerState.running = true;
    runTick();
  }

  saveStoredState();
  syncDisplay();
}

function resetTimer() {
  clearTick();
  floatingTimerState = null;
  saveStoredState();
  syncDisplay();
  const statusEl = document.querySelector("[data-floating-timer-status]");
  if (statusEl) {
    statusEl.textContent = "リセットしました。";
  }
}

function openPopoutWindow() {
  if (floatingTimerPopupWindow && !floatingTimerPopupWindow.closed) {
    floatingTimerPopupWindow.focus();
    return;
  }

  floatingTimerPopupWindow = window.open(
    "./timer-popout.html",
    "nchutobu-clock-floating-timer",
    "popup,width=420,height=620"
  );

  if (!floatingTimerPopupWindow) {
    const statusEl = document.querySelector("[data-floating-timer-status]");
    if (statusEl) {
      statusEl.textContent = "ポップアップを開けませんでした。ブラウザの許可を確認してください。";
    }
    return;
  }

  floatingTimerPopupWindow.focus();
  syncDisplay();
}

function createFloatingTimer() {
  if (floatingTimerRoot) {
    return floatingTimerRoot;
  }

  syncStateFromStorage();

  floatingTimerRoot = document.createElement("div");
  floatingTimerRoot.className = `floating-timer-shell ${floatingTimerOptions.popoutMode ? "is-popout" : ""}`;
  floatingTimerRoot.innerHTML = `
    <button class="floating-timer-tab" type="button" data-floating-timer-toggle aria-label="タイマーを開く">
      <span class="floating-timer-tab-label" data-floating-timer-toggle-label>M TIMER</span>
      <span class="floating-timer-tab-sub">小さく表示</span>
    </button>
    <section class="floating-timer-panel" aria-label="フローティングタイマー">
      <div class="floating-timer-header">
        <div>
          <p class="floating-timer-eyebrow">Floating Timer</p>
          <h2 class="floating-timer-title">小さなタイマー</h2>
        </div>
        <div class="floating-timer-header-actions">
          <button class="floating-timer-close" type="button" data-floating-timer-popout aria-label="別窓で開く">別窓</button>
          <button class="floating-timer-close" type="button" data-floating-timer-close aria-label="閉じる">×</button>
        </div>
      </div>
      <div class="floating-timer-ring" data-floating-timer-ring style="--timer-progress: 1;">
        <div class="floating-timer-ring-core">
          <p class="floating-timer-caption">Remaining</p>
          <div class="floating-timer-display" data-floating-timer-display>00:00</div>
        </div>
      </div>
      <div class="floating-timer-inputs">
        <label class="toolbar-field floating-timer-field">
          <span class="toolbar-label">分</span>
          <input class="toolbar-input" type="number" min="0" max="999" step="1" value="20" data-floating-timer-minutes>
        </label>
        <label class="toolbar-field floating-timer-field">
          <span class="toolbar-label">秒</span>
          <input class="toolbar-input" type="number" min="0" max="59" step="1" value="0" data-floating-timer-seconds>
        </label>
      </div>
      <div class="button-row floating-timer-actions">
        <button class="action-button" type="button" data-floating-timer-start>開始</button>
        <button class="ghost-button" type="button" data-floating-timer-pause>一時停止</button>
        <button class="ghost-button" type="button" data-floating-timer-reset>リセット</button>
      </div>
      <p class="floating-timer-status" data-floating-timer-status>Mキーで開けます。</p>
    </section>
  `;

  document.body.append(floatingTimerRoot);

  floatingTimerRoot.querySelector("[data-floating-timer-toggle]")?.addEventListener("click", toggleTimer);
  floatingTimerRoot.querySelector("[data-floating-timer-close]")?.addEventListener("click", hideTimer);
  floatingTimerRoot.querySelector("[data-floating-timer-popout]")?.addEventListener("click", openPopoutWindow);
  floatingTimerRoot.querySelector("[data-floating-timer-start]")?.addEventListener("click", startTimer);
  floatingTimerRoot.querySelector("[data-floating-timer-pause]")?.addEventListener("click", togglePause);
  floatingTimerRoot.querySelector("[data-floating-timer-reset]")?.addEventListener("click", resetTimer);
  floatingTimerRoot.querySelector("[data-floating-timer-minutes]")?.addEventListener("input", () => {
    if (!floatingTimerState?.running) {
      syncDisplay();
    }
  });
  floatingTimerRoot.querySelector("[data-floating-timer-seconds]")?.addEventListener("input", () => {
    if (!floatingTimerState?.running) {
      syncDisplay();
    }
  });

  document.addEventListener("keydown", (event) => {
    const isTypingTarget = event.target instanceof HTMLElement && (
      event.target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)
    );

    if (isTypingTarget || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }

    if (event.key.toLowerCase() === "m") {
      event.preventDefault();
      toggleTimer();
    }
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) {
      return;
    }

    syncStateFromStorage();
    syncDisplay();
  });

  if (floatingTimerOptions.autoOpen) {
    showTimer();
  }

  return floatingTimerRoot;
}

export function installFloatingTimer(options = {}) {
  if (typeof document === "undefined") {
    return;
  }

  floatingTimerOptions = {
    ...floatingTimerOptions,
    ...options
  };
  createFloatingTimer();
}
