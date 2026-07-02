const STORAGE_KEY = "nchutobu-mini-timer-state-v1";
const DEFAULT_DURATION_MS = 20 * 60 * 1000;

let state = {
  durationMs: DEFAULT_DURATION_MS,
  remainingMs: DEFAULT_DURATION_MS,
  startedAt: 0,
  running: false
};
let pipWindow = null;
let popupWindow = null;
let tickId = null;

const styleText = `
  :host, * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    overflow: hidden;
    background:
      radial-gradient(circle at top, rgba(117, 210, 255, 0.18), transparent 30%),
      linear-gradient(180deg, rgba(234, 245, 255, 0.96), rgba(219, 233, 247, 0.98));
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .pip-shell {
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: 16px;
  }
  .pip-card {
    width: min(100%, 360px);
    padding: 16px;
    border: 1px solid rgba(154, 216, 255, 0.34);
    border-radius: 24px;
    background:
      radial-gradient(circle at top right, rgba(86, 188, 255, 0.14), transparent 28%),
      linear-gradient(180deg, rgba(246, 252, 255, 0.985), rgba(229, 242, 255, 0.965));
    box-shadow: 0 24px 72px rgba(5, 24, 49, 0.24);
  }
  .pip-head {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 10px;
  }
  .pip-eyebrow {
    margin: 0;
    color: #6c8399;
    font-size: 0.7rem;
    font-weight: 800;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .pip-title {
    margin: 4px 0 0;
    color: #19324d;
    font-size: 1.08rem;
  }
  .pip-close {
    width: 34px;
    height: 34px;
    border: 1px solid rgba(118, 147, 177, 0.2);
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.76);
    color: #19324d;
    cursor: pointer;
  }
  .pip-ring {
    --progress: 1;
    width: min(72vw, 280px);
    aspect-ratio: 1;
    margin: 14px auto 0;
    padding: 12px;
    border-radius: 50%;
    background:
      conic-gradient(from -90deg, rgba(176, 214, 237, 0.24) calc((1 - var(--progress)) * 1turn), rgba(45, 165, 236, 0.98) 0turn);
    box-shadow:
      0 0 0 10px rgba(164, 219, 255, 0.08),
      0 20px 48px rgba(13, 76, 126, 0.16);
  }
  .pip-ring-core {
    width: 100%;
    height: 100%;
    display: grid;
    align-content: center;
    justify-items: center;
    border-radius: 50%;
    background:
      radial-gradient(circle at top, rgba(164, 219, 255, 0.2), transparent 55%),
      linear-gradient(180deg, rgba(244, 251, 255, 0.98), rgba(228, 243, 255, 0.96));
    box-shadow: inset 0 0 0 1px rgba(160, 210, 243, 0.26);
  }
  .pip-caption {
    margin: -4px 0 6px;
    color: rgba(83, 112, 139, 0.8);
    font-size: 0.7rem;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .pip-display {
    margin: 0;
    color: #19324d;
    font-size: clamp(2.2rem, 5.8vw, 3.8rem);
    font-weight: 800;
    line-height: 0.95;
  }
  .pip-inputs {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin-top: 14px;
  }
  .pip-field .label {
    display: block;
    margin-bottom: 6px;
    color: #5a7691;
    font-size: 0.8rem;
    font-weight: 700;
  }
  .pip-field input {
    width: 100%;
    min-height: 46px;
    padding: 0 14px;
    border: 1px solid rgba(118, 147, 177, 0.2);
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.94);
    color: #19324d;
    font: inherit;
    font-size: 1rem;
    font-weight: 700;
  }
  .pip-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
    margin-top: 12px;
  }
  .pip-actions button {
    border: 0;
    border-radius: 999px;
    padding: 11px 16px;
    cursor: pointer;
    font: inherit;
    font-weight: 700;
  }
  .pip-start { background: #2d8de4; color: #fff; }
  .pip-pause, .pip-reset { background: rgba(255,255,255,0.86); color: #19324d; box-shadow: inset 0 0 0 1px rgba(118, 147, 177, 0.16); }
  .pip-status {
    margin: 10px 0 0;
    min-height: 20px;
    color: #5a7691;
    font-size: 0.9rem;
    text-align: center;
  }
`;

function pad2(value) {
  return String(value).padStart(2, "0");
}

function formatTime(totalMs) {
  const safeSeconds = Math.max(0, Math.ceil(totalMs / 1000));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

function storageGet() {
  return new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_KEY], (items) => resolve(items[STORAGE_KEY] ?? null));
  });
}

function storageSet(nextState) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [STORAGE_KEY]: nextState }, () => resolve());
  });
}

function storageRemove() {
  return new Promise((resolve) => {
    chrome.storage.local.remove([STORAGE_KEY], () => resolve());
  });
}

function normalizeState(rawState) {
  if (!rawState || typeof rawState !== "object") {
    return { ...state };
  }

  const durationMs = Number(rawState.durationMs);
  const remainingMs = Number(rawState.remainingMs);
  const startedAt = Number(rawState.startedAt);

  return {
    durationMs: Number.isFinite(durationMs) && durationMs > 0 ? durationMs : DEFAULT_DURATION_MS,
    remainingMs: Number.isFinite(remainingMs) && remainingMs >= 0 ? remainingMs : DEFAULT_DURATION_MS,
    startedAt: Number.isFinite(startedAt) ? startedAt : 0,
    running: Boolean(rawState.running)
  };
}

function getRemainingMs() {
  if (!state.running) {
    return state.remainingMs;
  }

  return Math.max(0, state.remainingMs - (Date.now() - state.startedAt));
}

function getDurationFromInputs(doc) {
  const minutesValue = Number(doc.querySelector("[data-minutes]")?.value || 0);
  const secondsValue = Number(doc.querySelector("[data-seconds]")?.value || 0);
  const safeMinutes = Math.max(0, Math.floor(minutesValue));
  const safeSeconds = Math.max(0, Math.min(59, Math.floor(secondsValue)));
  return ((safeMinutes * 60) + safeSeconds) * 1000;
}

function setStatus(doc, message) {
  const statusEl = doc.querySelector("[data-status]");
  if (statusEl) {
    statusEl.textContent = message;
  }
}

function syncDoc(doc) {
  const remainingMs = getRemainingMs();
  const durationMs = state.durationMs || DEFAULT_DURATION_MS;
  const progress = durationMs > 0 ? Math.max(0, Math.min(1, remainingMs / durationMs)) : 0;

  const displayEl = doc.querySelector("[data-display]");
  const ringEl = doc.querySelector("[data-ring]");
  const pauseButtonEl = doc.querySelector("[data-pause]");
  const tabTimeEl = doc.querySelector("[data-tab-time]");

  if (displayEl) {
    displayEl.textContent = formatTime(remainingMs);
  }

  if (ringEl) {
    ringEl.style.setProperty("--progress", String(progress));
  }

  if (pauseButtonEl) {
    pauseButtonEl.textContent = state.running ? "一時停止" : "再開";
    pauseButtonEl.disabled = !state.running && state.remainingMs <= 0;
  }

  if (tabTimeEl) {
    tabTimeEl.textContent = state.running || state.remainingMs !== state.durationMs ? formatTime(remainingMs) : "M";
  }
}

function clearTick() {
  window.clearInterval(tickId);
  tickId = null;
}

function startTick() {
  clearTick();
  tickId = window.setInterval(async () => {
    syncAllDocs();

    if (getRemainingMs() > 0) {
      return;
    }

    clearTick();
    state.running = false;
    state.remainingMs = 0;
    state.startedAt = 0;
    await storageSet(state);
    syncAllDocs();
  }, 250);
}

function syncAllDocs() {
  if (document.documentPictureInPicture?.window?.document) {
    syncDoc(document.documentPictureInPicture.window.document);
  }

  if (popupWindow?.document) {
    syncDoc(popupWindow.document);
  }
}

function buildDoc(doc, { allowClose = true } = {}) {
  doc.head.innerHTML = "";
  doc.body.innerHTML = `
    <div class="pip-shell">
      <section class="pip-card">
        <div class="pip-head">
          <div>
            <p class="pip-eyebrow">Floating Timer</p>
            <h2 class="pip-title">端っこのタイマー</h2>
          </div>
          ${allowClose ? '<button class="pip-close" type="button" data-close aria-label="閉じる">×</button>' : ""}
        </div>
        <div class="pip-ring" data-ring style="--progress: 1;">
          <div class="pip-ring-core">
            <p class="pip-caption">Remaining</p>
            <div class="pip-display" data-display>00:00</div>
          </div>
        </div>
        <div class="pip-inputs">
          <label class="pip-field">
            <span class="label">分</span>
            <input type="number" min="0" max="999" step="1" value="20" data-minutes>
          </label>
          <label class="pip-field">
            <span class="label">秒</span>
            <input type="number" min="0" max="59" step="1" value="0" data-seconds>
          </label>
        </div>
        <div class="pip-actions">
          <button class="pip-start" type="button" data-start>開始</button>
          <button class="pip-pause" type="button" data-pause>一時停止</button>
          <button class="pip-reset" type="button" data-reset>リセット</button>
          <button class="pip-reset" type="button" data-pip-toggle>PiP</button>
        </div>
        <p class="pip-status" data-status>Mキーで開閉できます。</p>
      </section>
    </div>
  `;

  const styleEl = doc.createElement("style");
  styleEl.textContent = styleText;
  doc.head.append(styleEl);

  doc.querySelector("[data-start]")?.addEventListener("click", () => {
    startTimer(doc).catch(() => {});
  });
  doc.querySelector("[data-pause]")?.addEventListener("click", () => {
    togglePause(doc).catch(() => {});
  });
  doc.querySelector("[data-reset]")?.addEventListener("click", () => {
    resetTimer(doc).catch(() => {});
  });
  doc.querySelector("[data-close]")?.addEventListener("click", () => {
    closePiP();
  });
  doc.querySelector("[data-pip-toggle]")?.addEventListener("click", () => {
    togglePiP().catch(() => {});
  });
  doc.querySelector("[data-minutes]")?.addEventListener("input", () => syncDoc(doc));
  doc.querySelector("[data-seconds]")?.addEventListener("input", () => syncDoc(doc));

  syncDoc(doc);
}

async function openPiP() {
  if (document.documentPictureInPicture?.window && !document.documentPictureInPicture.window.closed) {
    pipWindow = document.documentPictureInPicture.window;
    buildDoc(pipWindow.document, { allowClose: true });
    pipWindow.addEventListener("pagehide", () => {
      pipWindow = null;
    }, { once: true });
    return;
  }

  if (window.documentPictureInPicture?.requestWindow) {
    pipWindow = await window.documentPictureInPicture.requestWindow({
      width: 360,
      height: 520,
      preferInitialWindowPlacement: true,
      disallowReturnToOpener: false
    });

    buildDoc(pipWindow.document, { allowClose: true });
    pipWindow.addEventListener("pagehide", () => {
      pipWindow = null;
    }, { once: true });
    syncDoc(pipWindow.document);
    return;
  }

  popupWindow = window.open("", "nchutobu-mini-timer", "popup,width=360,height=520");
  if (!popupWindow) {
    return;
  }

  popupWindow.document.open();
  popupWindow.document.write("<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><title>Mini Timer</title></head><body></body></html>");
  popupWindow.document.close();
  buildDoc(popupWindow.document, { allowClose: true });
}

function closePiP() {
  if (pipWindow && !pipWindow.closed) {
    pipWindow.close();
    pipWindow = null;
  }

  if (popupWindow && !popupWindow.closed) {
    popupWindow.close();
    popupWindow = null;
  }
}

async function togglePiP() {
  if (pipWindow && !pipWindow.closed) {
    closePiP();
    return;
  }

  await openPiP();
}

async function startTimer(doc = document) {
  const durationMs = getDurationFromInputs(doc);
  if (durationMs <= 0) {
    setStatus(doc, "1秒以上の時間を入れてください。");
    return;
  }

  state = {
    durationMs,
    remainingMs: durationMs,
    startedAt: Date.now(),
    running: true
  };

  await storageSet(state);
  syncAllDocs();
  startTick();
  setStatus(doc, "タイマーを開始しました。");
}

async function togglePause(doc = document) {
  if (state.remainingMs <= 0 && !state.running) {
    setStatus(doc, "先にタイマーを設定してください。");
    return;
  }

  if (state.running) {
    state.remainingMs = getRemainingMs();
    state.running = false;
    state.startedAt = 0;
    clearTick();
    setStatus(doc, "タイマーを一時停止しました。");
  } else {
    state.startedAt = Date.now();
    state.running = true;
    startTick();
    setStatus(doc, "タイマーを再開しました。");
  }

  await storageSet(state);
  syncAllDocs();
}

async function resetTimer(doc = document) {
  clearTick();
  state = {
    durationMs: DEFAULT_DURATION_MS,
    remainingMs: DEFAULT_DURATION_MS,
    startedAt: 0,
    running: false
  };

  await storageSet(state);
  syncAllDocs();
  setStatus(doc, "リセットしました。");
}

async function loadState() {
  state = normalizeState(await storageGet());
  syncAllDocs();
  if (state.running && getRemainingMs() <= 0) {
    state.running = false;
    state.remainingMs = 0;
    state.startedAt = 0;
    await storageSet(state);
  }

  if (state.running) {
    startTick();
  }
}

function installKeyListener() {
  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const isTypingTarget = target instanceof HTMLElement && (
      target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
    );

    if (isTypingTarget || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }

    if (event.key.toLowerCase() === "m") {
      event.preventDefault();
      togglePiP().catch(() => {});
    }
  }, true);

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "toggle-mini-timer") {
      togglePiP().catch(() => {});
    }
  });
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !changes[STORAGE_KEY]) {
    return;
  }

  state = normalizeState(changes[STORAGE_KEY].newValue);
  syncAllDocs();
});

installKeyListener();
loadState().catch(() => {});
