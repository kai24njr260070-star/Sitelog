import {
  countProgress,
  createEditableSlot,
  dayLabels,
  editableDays,
  escapeHtml,
  getTokyoNow,
  loadState,
  resetSchedule,
  resetProgress,
  updateSchedule
} from "./shared.js";
import { installFloatingTimer } from "./floating_timer.js";

const dayTabsEl = document.querySelector("[data-day-tabs]");
const editorListEl = document.querySelector("[data-editor-list]");
const editorTitleEl = document.querySelector("[data-editor-title]");
const progressNoteEl = document.querySelector("[data-progress-note]");
const addSlotButtonEl = document.querySelector("[data-add-slot]");
const saveDayButtonEl = document.querySelector("[data-save-day]");
const resetScheduleButtonEl = document.querySelector("[data-reset-schedule]");
const resetProgressButtonEl = document.querySelector("[data-reset-progress]");
const statusEl = document.querySelector("[data-editor-status]");

let state = loadState();
let workingSchedule = cloneWorkingSchedule(state.schedule);
let activeDay = getInitialDay();

function getInitialDay() {
  const { weekday } = getTokyoNow();
  return editableDays.includes(weekday) ? weekday : "monday";
}

function cloneWorkingSchedule(schedule) {
  return editableDays.reduce((accumulator, day) => {
    const daySchedule = Array.isArray(schedule?.[day]) ? schedule[day] : [];
    accumulator[day] = daySchedule.map((slot) => ({ ...createEditableSlot(slot) }));
    return accumulator;
  }, {});
}

function setStatus(message, tone = "info") {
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

function minutesToTime(minutes) {
  const safeMinutes = Math.max(0, Math.min(minutes, 23 * 60 + 59));
  const hour = Math.floor(safeMinutes / 60);
  const minute = safeMinutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function parseTimeToMinutesLocal(value) {
  const [hours, minutes] = String(value || "00:00").split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return 0;
  }

  return (hours * 60) + minutes;
}

function sortDayScheduleByTime(daySchedule = []) {
  return [...daySchedule].sort((a, b) => {
    const startDiff = parseTimeToMinutesLocal(a.start) - parseTimeToMinutesLocal(b.start);
    if (startDiff !== 0) {
      return startDiff;
    }

    return parseTimeToMinutesLocal(a.end) - parseTimeToMinutesLocal(b.end);
  });
}

function renderEditorTitle() {
  if (!editorTitleEl) {
    return;
  }

  editorTitleEl.textContent = `${dayLabels[activeDay]}の予定変更`;
}

function renderProgressNote() {
  if (!progressNoteEl) {
    return;
  }

  const progress = countProgress(state, activeDay);
  progressNoteEl.textContent = `保存済み進行状況 ${progress.done}/${progress.total}`;
}

function renderDayTabs() {
  if (!dayTabsEl) {
    return;
  }

  dayTabsEl.innerHTML = editableDays
    .map((day) => {
      const activeClass = day === activeDay ? "is-active" : "";
      return `<button class="day-tab ${activeClass}" type="button" data-day-tab="${day}">${dayLabels[day]}</button>`;
    })
    .join("");
}

function renderDaySchedule() {
  if (!editorListEl) {
    return;
  }

  const daySchedule = workingSchedule[activeDay] ?? [];

  if (daySchedule.length === 0) {
    editorListEl.innerHTML = `<div class="editor-empty">この曜日の予定はありません。</div>`;
    return;
  }

  editorListEl.innerHTML = daySchedule
    .map((slot) => {
      const safeSlot = createEditableSlot(slot);
      return `
        <article class="editor-row" data-slot-id="${escapeHtml(safeSlot.id)}">
          <div class="editor-grid">
            <label class="editor-field">
              <span>予定名</span>
              <input class="editor-input" data-field="name" type="text" value="${escapeHtml(safeSlot.name)}" required>
            </label>
            <label class="editor-field">
              <span>開始</span>
              <input class="editor-input" data-field="start" type="time" value="${escapeHtml(safeSlot.start)}" required>
            </label>
            <label class="editor-field">
              <span>終了</span>
              <input class="editor-input" data-field="end" type="time" value="${escapeHtml(safeSlot.end)}" required>
            </label>
            <label class="editor-field editor-field-wide">
              <span>メモ</span>
              <input class="editor-input" data-field="note" type="text" value="${escapeHtml(safeSlot.note || "")}">
            </label>
            <label class="editor-field editor-field-full">
              <span>分岐（グループ別）</span>
              <input class="editor-input" data-field="split" type="text" placeholder="例: 初級英語 / 基礎学習" value="${escapeHtml(safeSlot.split || "")}">
            </label>
          </div>
          <div class="editor-row-actions">
            <button class="mini-button mini-button-danger" type="button" data-remove-slot="${escapeHtml(safeSlot.id)}">この予定を削除</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function collectDraftDaySchedule() {
  const rows = [...editorListEl.querySelectorAll(".editor-row")];

  const draft = rows.map((row) => {
    const id = row.dataset.slotId || createEditableSlot().id;
    const name = row.querySelector('[data-field="name"]')?.value.trim() || "新しい予定";
    const start = row.querySelector('[data-field="start"]')?.value || "09:00";
    const end = row.querySelector('[data-field="end"]')?.value || "09:30";
    const note = row.querySelector('[data-field="note"]')?.value.trim() || "";
    const split = row.querySelector('[data-field="split"]')?.value.trim() || "";

    return { id, name, start, end, note, split };
  });

  return sortDayScheduleByTime(draft);
}

function syncWorkingDayFromForm() {
  if (!editorListEl) {
    return;
  }

  const hasRows = editorListEl.querySelector(".editor-row");
  workingSchedule[activeDay] = hasRows ? collectDraftDaySchedule() : [];
}

function collectDaySchedule() {
  const rows = [...editorListEl.querySelectorAll(".editor-row")];

  const collected = rows.map((row) => {
    const name = row.querySelector('[data-field="name"]').value.trim();
    const start = row.querySelector('[data-field="start"]').value;
    const end = row.querySelector('[data-field="end"]').value;
    const note = row.querySelector('[data-field="note"]').value.trim();
    const split = row.querySelector('[data-field="split"]').value.trim();

    if (!name || !start || !end) {
      throw new Error("予定名・開始・終了は必ず入力してください。");
    }

    if (start >= end) {
      throw new Error("終了時刻は開始時刻より後にしてください。");
    }

    return {
      id: row.dataset.slotId,
      name,
      start,
      end,
      note,
      split
    };
  });

  return sortDayScheduleByTime(collected);
}

function saveCurrentDay() {
  try {
    const collected = collectDaySchedule();
    const nextSchedule = cloneWorkingSchedule(workingSchedule);
    nextSchedule[activeDay] = collected;

    state = updateSchedule(nextSchedule);
    workingSchedule = cloneWorkingSchedule(state.schedule);

    renderDaySchedule();
    renderProgressNote();
    setStatus(`${dayLabels[activeDay]}の予定を保存しました。`, "success");
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "保存に失敗しました。", "error");
  }
}

function addSlotForActiveDay() {
  syncWorkingDayFromForm();

  const daySchedule = sortDayScheduleByTime(workingSchedule[activeDay] ?? []);
  const lastSlot = daySchedule[daySchedule.length - 1];
  const defaultStartMinutes = lastSlot ? parseTimeToMinutesLocal(lastSlot.end) : (9 * 60);
  const defaultEndMinutes = Math.min(defaultStartMinutes + 30, 23 * 60 + 59);

  daySchedule.push(
    createEditableSlot({
      name: "新しい予定",
      start: minutesToTime(defaultStartMinutes),
      end: minutesToTime(defaultEndMinutes),
      note: "",
      split: ""
    })
  );

  workingSchedule[activeDay] = sortDayScheduleByTime(daySchedule);
  renderDaySchedule();
  setStatus(`${dayLabels[activeDay]}に予定を追加しました。`, "success");
}

function removeSlotForActiveDay(slotId) {
  if (!slotId) {
    return;
  }

  syncWorkingDayFromForm();

  const daySchedule = sortDayScheduleByTime(workingSchedule[activeDay] ?? []);
  const nextSchedule = daySchedule.filter((slot) => slot.id !== slotId);
  workingSchedule[activeDay] = sortDayScheduleByTime(nextSchedule);
  renderDaySchedule();
  setStatus(`${dayLabels[activeDay]}の予定を削除しました。`, "success");
}

function autoSortActiveDayByTime() {
  syncWorkingDayFromForm();
  workingSchedule[activeDay] = sortDayScheduleByTime(workingSchedule[activeDay] ?? []);
  renderDaySchedule();
  setStatus("時刻に合わせて順番を自動調整しました。", "success");
}

function switchDay(nextDay) {
  if (!editableDays.includes(nextDay) || nextDay === activeDay) {
    return;
  }

  syncWorkingDayFromForm();
  activeDay = nextDay;
  renderEditorTitle();
  renderProgressNote();
  renderDayTabs();
  renderDaySchedule();
  setStatus("");
}

function resetProgressState() {
  state = resetProgress();
  renderProgressNote();
  setStatus("進行状況をリセットしました。", "success");
}

function resetScheduleState() {
  const shouldReset = window.confirm("保存済みの予定をすべてデフォルトに戻しますか？");
  if (!shouldReset) {
    return;
  }

  state = resetSchedule();
  workingSchedule = cloneWorkingSchedule(state.schedule);
  renderEditorTitle();
  renderProgressNote();
  renderDayTabs();
  renderDaySchedule();
  setStatus("保存済みデータをデフォルトに戻しました。", "success");
}

function initializeEditor() {
  if (!dayTabsEl || !editorListEl || !saveDayButtonEl || !resetScheduleButtonEl || !resetProgressButtonEl) {
    return;
  }

  renderEditorTitle();
  renderProgressNote();
  renderDayTabs();
  renderDaySchedule();

  dayTabsEl.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    const button = target.closest("[data-day-tab]");
    if (!(button instanceof HTMLButtonElement)) {
      return;
    }

    switchDay(button.dataset.dayTab || "");
  });

  editorListEl.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    const button = target.closest("[data-remove-slot]");
    if (!(button instanceof HTMLButtonElement)) {
      return;
    }

    removeSlotForActiveDay(button.dataset.removeSlot || "");
  });

  editorListEl.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }

    const field = target.dataset.field;
    if (field !== "start" && field !== "end") {
      return;
    }

    autoSortActiveDayByTime();
  });

  addSlotButtonEl?.addEventListener("click", addSlotForActiveDay);
  saveDayButtonEl.addEventListener("click", saveCurrentDay);
  resetScheduleButtonEl.addEventListener("click", resetScheduleState);
  resetProgressButtonEl.addEventListener("click", resetProgressState);

  window.addEventListener("storage", () => {
    state = loadState();
    workingSchedule = cloneWorkingSchedule(state.schedule);
    renderEditorTitle();
    renderProgressNote();
    renderDayTabs();
    renderDaySchedule();
    setStatus("別タブの変更を反映しました。");
  });
}

initializeEditor();
installFloatingTimer();
