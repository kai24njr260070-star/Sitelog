export const dayOrder = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
export const editableDays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
export const dayLabels = {
  sunday: "日曜日",
  monday: "月曜日",
  tuesday: "火曜日",
  wednesday: "水曜日",
  thursday: "木曜日",
  friday: "金曜日",
  saturday: "土曜日"
};

export const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  timeZone: "Asia/Tokyo"
});

export const dateFormatter = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "long",
  timeZone: "Asia/Tokyo"
});

export const timeFormatter = new Intl.DateTimeFormat("ja-JP", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "Asia/Tokyo"
});

const STORAGE_KEY = "nchutobu-clock-state-v2";

const defaultScheduleTemplate = {
  monday: [
     { name: "朝の会", start: "09:30", end: "09:40", note: "出席確認・連絡" },
    { name: "1限", start: "09:45", end: "10:35", note: "PBL" },
    { name: "2限", start: "10:45", end: "11:35", note: "PBL" },
    { name: "3限", start: "11:45", end: "12:35", note: "科目学習サポート" },
    { name: "昼休み", start: "12:35", end: "13:15", note: "ランチタイム" },
    { name: "4限", start: "13:15", end: "14:05", note: "科目学習サポート" },
    { name: "5限", start: "14:15", end: "15:05", note: "プログラミング" },
    { name: "6限", start: "15:15", end: "16:05", note: "選択授業" },
    { name: "終わりの会", start: "16:05", end: "16:25", note: "振り返り・連絡" },
    { name: "放課後", start: "16:25", end: "17:00", note: "交流・帰宅" }
  ],
  tuesday: [
   { name: "朝の会", start: "09:30", end: "09:40", note: "出席確認・連絡" },
    { name: "1限", start: "09:45", end: "10:35", note: "PBL" },
    { name: "2限", start: "10:45", end: "11:35", note: "PBL" },
    { name: "3限", start: "11:45", end: "12:35", note: "科目学習サポート" },
    { name: "昼休み", start: "12:35", end: "13:15", note: "ランチタイム" },
    { name: "4限", start: "13:15", end: "14:05", note: "科目学習サポート" },
    { name: "5限", start: "14:15", end: "15:05", note: "プログラミング" },
    { name: "6限", start: "15:15", end: "16:05", note: "選択授業" },
    { name: "終わりの会", start: "16:05", end: "16:25", note: "振り返り・連絡" },
    { name: "放課後", start: "16:25", end: "17:00", note: "交流・帰宅" }
  ],
  wednesday: [
    { name: "朝の会", start: "09:30", end: "09:40", note: "出席確認・連絡" },
    { name: "1限", start: "09:45", end: "10:35", note: "PBL" },
    { name: "2限", start: "10:45", end: "11:35", note: "PBL" },
    { name: "3限", start: "11:45", end: "12:35", note: "科目学習サポート" },
    { name: "昼休み", start: "12:35", end: "13:15", note: "ランチタイム" },
    { name: "4限", start: "13:15", end: "14:05", note: "科目学習サポート" },
    { name: "5限", start: "14:15", end: "15:05", note: "プログラミング" },
    { name: "6限", start: "15:15", end: "16:05", note: "選択授業" },
    { name: "終わりの会", start: "16:05", end: "16:25", note: "振り返り・連絡" },
    { name: "放課後", start: "16:25", end: "17:00", note: "交流・帰宅" }
  ],
  thursday: [
     { name: "朝の会", start: "09:30", end: "09:40", note: "出席確認・連絡" },
    { name: "1限", start: "09:45", end: "10:35", note: "PBL" },
    { name: "2限", start: "10:45", end: "11:35", note: "PBL" },
    { name: "3限", start: "11:45", end: "12:35", note: "科目学習サポート" },
    { name: "昼休み", start: "12:35", end: "13:15", note: "ランチタイム" },
    { name: "4限", start: "13:15", end: "14:05", note: "科目学習サポート" },
    { name: "5限", start: "14:15", end: "15:05", note: "プログラミング" },
    { name: "6限", start: "15:15", end: "16:05", note: "選択授業" },
    { name: "終わりの会", start: "16:05", end: "16:25", note: "振り返り・連絡" },
    { name: "放課後", start: "16:25", end: "17:00", note: "交流・帰宅" }
  ],
  friday: [
      { name: "朝の会", start: "09:30", end: "09:40", note: "出席確認・連絡" },
    { name: "1限", start: "09:45", end: "10:35", note: "PBL" },
    { name: "2限", start: "10:45", end: "11:35", note: "PBL" },
    { name: "3限", start: "11:45", end: "12:35", note: "科目学習サポート" },
    { name: "昼休み", start: "12:35", end: "13:15", note: "ランチタイム" },
    { name: "4限", start: "13:15", end: "14:05", note: "科目学習サポート" },
    { name: "5限", start: "14:15", end: "15:05", note: "プログラミング" },
    { name: "6限", start: "15:15", end: "16:05", note: "選択授業" },
    { name: "終わりの会", start: "16:05", end: "16:25", note: "振り返り・連絡" },
    { name: "放課後", start: "16:25", end: "17:00", note: "交流・帰宅" }
  ],
  saturday: [
    { name: "オープンキャンパス", start: "10:00", end: "12:00", note: "学校説明・体験" },
    { name: "オープンキャンパス", start: "13:00", end: "15:00", note: "校舎見学・個別相談" }
  ],
  sunday: [
    { name: "オープンキャンパス", start: "10:00", end: "12:30", note: "体験・見学デー" }
  ]
};

function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `slot-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function createSlot(slot = {}) {
  return {
    id: slot.id ?? generateId(),
    name: slot.name?.trim() || "新しい予定",
    start: slot.start || "09:00",
    end: slot.end || "09:30",
    note: slot.note?.trim() || "",
    split: slot.split?.trim() || ""
  };
}

export function createEditableSlot(slot = {}) {
  return createSlot(slot);
}

export function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function cloneSchedule(schedule) {
  return editableDays.reduce((accumulator, day) => {
    const source = Array.isArray(schedule?.[day]) ? schedule[day] : [];
    accumulator[day] = source.map((slot) => ({ ...createSlot(slot) }));
    return accumulator;
  }, {});
}

export function getDefaultSchedule() {
  return cloneSchedule(defaultScheduleTemplate);
}

function upgradeDaySchedule(source = []) {
  const normalized = source.map((slot) => {
    const normalizedSlot = createSlot(slot);
    if (normalizedSlot.name === "放課後" && normalizedSlot.note === "自習・下校準備") {
      normalizedSlot.note = "交流・帰宅";
    }
    return normalizedSlot;
  });

  return normalized.sort((a, b) => {
    const startDiff = parseTimeToMinutes(a.start) - parseTimeToMinutes(b.start);
    if (startDiff !== 0) {
      return startDiff;
    }

    return parseTimeToMinutes(a.end) - parseTimeToMinutes(b.end);
  });
}

function normalizeSchedule(schedule) {
  const fallback = getDefaultSchedule();

  return editableDays.reduce((accumulator, day) => {
    const source = Array.isArray(schedule?.[day]) ? schedule[day] : fallback[day];
    accumulator[day] = upgradeDaySchedule(source);
    return accumulator;
  }, {});
}

function normalizeProgress(progress, schedule) {
  return editableDays.reduce((accumulator, day) => {
    const dayProgress = progress?.[day] ?? {};
    const validSlotIds = new Set((schedule[day] ?? []).map((slot) => slot.id));
    accumulator[day] = Object.fromEntries(
      Object.entries(dayProgress).filter(([slotId, checked]) => validSlotIds.has(slotId) && checked)
    );
    return accumulator;
  }, {});
}

function createDefaultState() {
  const schedule = getDefaultSchedule();
  return {
    schedule,
    progress: normalizeProgress({}, schedule)
  };
}

function normalizeState(rawState) {
  const schedule = normalizeSchedule(rawState?.schedule);
  return {
    schedule,
    progress: normalizeProgress(rawState?.progress, schedule)
  };
}

function migrateLegacyState(rawState) {
  if (!Array.isArray(rawState?.accounts) || rawState.accounts.length === 0) {
    return normalizeState(rawState);
  }

  const activeAccount = rawState.accounts.find((account) => account.id === rawState.activeAccountId) ?? rawState.accounts[0];
  return normalizeState({
    schedule: activeAccount?.schedule,
    progress: activeAccount?.progress
  });
}

function getSafeStorage() {
  try {
    return window.localStorage;
  } catch (error) {
    return null;
  }
}

export function loadState() {
  const storage = getSafeStorage();

  if (!storage) {
    return createDefaultState();
  }

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      const initialState = createDefaultState();
      saveState(initialState);
      return initialState;
    }

    const parsed = JSON.parse(raw);
    const normalized = migrateLegacyState(parsed);
    saveState(normalized);
    return normalized;
  } catch (error) {
    const fallback = createDefaultState();
    saveState(fallback);
    return fallback;
  }
}

export function saveState(state) {
  const storage = getSafeStorage();
  if (!storage) {
    return;
  }

  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function updateSchedule(schedule) {
  const state = loadState();
  const nextSchedule = normalizeSchedule(schedule);
  const nextState = {
    schedule: nextSchedule,
    progress: normalizeProgress(state.progress, nextSchedule)
  };
  saveState(nextState);
  return nextState;
}

export function resetSchedule() {
  const nextState = createDefaultState();
  saveState(nextState);
  return nextState;
}

export function resetDaySchedule(day) {
  const state = loadState();
  const defaultSchedule = getDefaultSchedule();
  const schedule = cloneSchedule(state.schedule);
  schedule[day] = defaultSchedule[day].map((slot) => ({ ...slot }));

  const nextState = {
    schedule,
    progress: normalizeProgress(state.progress, schedule)
  };
  saveState(nextState);
  return nextState;
}

export function setSlotProgress(day, slotId, checked) {
  const state = loadState();
  const nextDayProgress = {
    ...(state.progress?.[day] ?? {})
  };

  if (checked) {
    nextDayProgress[slotId] = true;
  } else {
    delete nextDayProgress[slotId];
  }

  const nextState = {
    ...state,
    progress: {
      ...state.progress,
      [day]: nextDayProgress
    }
  };
  saveState(nextState);
  return nextState;
}

export function resetProgress() {
  const state = loadState();
  const nextState = {
    ...state,
    progress: normalizeProgress({}, state.schedule)
  };
  saveState(nextState);
  return nextState;
}

export function countProgress(state, day) {
  const schedule = state?.schedule?.[day] ?? [];
  const progress = state?.progress?.[day] ?? {};
  const done = schedule.filter((slot) => progress[slot.id]).length;

  return {
    done,
    total: schedule.length
  };
}

export function parseTimeToMinutes(value) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export function getTokyoNow() {
  const now = new Date();
  const weekday = weekdayFormatter.format(now).toLowerCase();
  const parts = timeFormatter.formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  const second = Number(parts.find((part) => part.type === "second")?.value ?? 0);

  return {
    now,
    weekday,
    minutes: hour * 60 + minute,
    seconds: second
  };
}

export function formatRemaining(totalSeconds) {
  if (totalSeconds <= 0) {
    return "00分00秒";
  }

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}分${String(seconds).padStart(2, "0")}秒`;
}

export function resetAllDataAndReload() {
  const storage = getSafeStorage();
  if (storage) {
    storage.removeItem(STORAGE_KEY);
  }
  location.reload();
}
