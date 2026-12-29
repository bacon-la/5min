import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveTimer,
  ActivityLog,
  AppData,
  Category,
  CompletedAutoDeleteSetting,
  Difficulty,
  EnergyScore,
  FIVE_MINUTE_THRESHOLD,
  ListItem,
  MoodScore,
  SubtaskItem,
} from '../types';
import { addDays, daysBetweenIsoAndNow, getLogStartDate, getTodayKey, toDateKey } from '../utils/dates';
import {
  getLastDriveBackupAt,
  getLastLocalBackupAt,
  setLastDriveBackupAt,
  setLastLocalBackupAt,
} from '../utils/googleDrive';
import {
  clearActiveTimerFromIdb,
  readActiveTimerFromIdb,
  toNotificationRecord,
  writeActiveTimerToIdb,
} from '../utils/timerNotifications';

const STORAGE_KEY = 'fivemin_ba_data_v1';
const TIMER_STORAGE_KEY = 'fivemin_ba_active_timer_v1';

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function createInitialData(): AppData {
  const now = new Date().toISOString();
  return {
    version: 1,
    tasks: [
      {
        id: 'task_starter_3',
        title: 'Clear inbox and reply to waiting messages',
        difficulty: 3,
        repeatable: false,
        shelved: false,
        order: 0,
        subtasks: [
          { id: 'sub_starter_1', text: 'Answer the oldest thread', completed: false },
          { id: 'sub_starter_2', text: 'Archive read newsletters', completed: false },
        ],
        completed: false,
        createdAt: now,
      },
      {
        id: 'task_starter_4',
        title: 'Organize desk & paperwork pile',
        difficulty: 3,
        repeatable: false,
        shelved: false,
        order: 1,
        completed: false,
        createdAt: now,
      },
      {
        id: 'task_starter_1',
        title: 'Tidy',
        difficulty: 2,
        repeatable: true,
        createdAt: now,
      },
      {
        id: 'task_starter_2',
        title: 'Step outside for a brief walk',
        difficulty: 2,
        repeatable: true,
        createdAt: now,
      },
    ],
    pleasureItems: [
      { id: 'fun_starter_1', title: 'Make a warm cup of tea or coffee', difficulty: 1, repeatable: true, shelved: false, unshelveDate: null, order: 0, createdAt: now },
      { id: 'fun_starter_2', title: 'Listen to a favorite album with eyes closed', difficulty: 1, repeatable: true, shelved: false, unshelveDate: null, order: 1, createdAt: now },
      { id: 'fun_starter_3', title: 'Read a chapter of a good book', difficulty: 2, repeatable: true, shelved: false, unshelveDate: null, order: 2, createdAt: now },
      { id: 'fun_starter_4', title: 'Stretch gently or sit in sunlight', difficulty: 1, repeatable: true, shelved: false, unshelveDate: null, order: 3, createdAt: now },
    ],
    logs: [],
    moods: {},
    energy: {},
    sleepHours: {},
    dailyNote: {},
    vraylarTaken: {},
    backup: {
      lastExportAt: null,
      lastLocalBackupAt: null,
      lastDriveBackupAt: null,
      logsSinceExport: 0,
    },
    settings: {
      showMoodOnCalendar: true,
      timerSoundEnabled: true,
      completedAutoDelete: '30',
    },
  };
}

const VALID_COMPLETED_AUTO_DELETE = new Set<CompletedAutoDeleteSetting>([
  '30',
  '60',
  '90',
  '14',
  '7',
  'off',
]);

function sanitizeCompletedAutoDelete(val: unknown): CompletedAutoDeleteSetting {
  if (typeof val === 'string' && VALID_COMPLETED_AUTO_DELETE.has(val as CompletedAutoDeleteSetting)) {
    return val as CompletedAutoDeleteSetting;
  }
  return '30';
}

function extractLocalDateKey(value: string | undefined): string | null {
  if (!value || typeof value !== 'string') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return toDateKey(parsed);
}

/**
 * Ensures every logged session stores its own standalone snapshot of title & difficulty
 * so deleting completed tasks never breaks Calendar, Stats, or Weekly Report.
 */
function snapshotLogsFromItems(
  logs: ActivityLog[],
  tasks: ListItem[],
  pleasureItems: ListItem[]
): { logs: ActivityLog[]; changed: boolean } {
  const itemById = new Map<string, ListItem>();
  for (const t of tasks) itemById.set(t.id, t);
  for (const p of pleasureItems) itemById.set(p.id, p);

  let changed = false;
  const nextLogs = logs.map((log) => {
    const linked = log.sourceItemId ? itemById.get(log.sourceItemId) : undefined;
    const hasTitle = typeof log.title === 'string' && log.title.trim().length > 0;
    const hasDifficulty =
      typeof log.difficulty === 'number' && log.difficulty >= 1 && log.difficulty <= 5;
    if (hasTitle && hasDifficulty) return log;

    changed = true;
    return {
      ...log,
      title: hasTitle
        ? log.title
        : linked?.title || (log.category === 'accomplishment' ? 'Accomplishment' : 'Pleasure'),
      difficulty: hasDifficulty ? log.difficulty : linked?.difficulty ?? (log.category === 'pleasure' ? 2 : 3),
    };
  });

  return { logs: changed ? nextLogs : logs, changed };
}

/**
 * Strictly local-date auto-delete for Completed Tasks ONLY.
 * - Never touches FINITE TASKS, REPEATABLE, Later, or Pleasure items.
 * - Backfills missing completedAt on pre-existing completed tasks to todayLocal
 *   so they get a fresh countdown instead of disappearing unexpectedly.
 */
function applyCompletedTasksAutoDelete(
  tasks: ListItem[],
  setting: CompletedAutoDeleteSetting,
  todayKey: string
): { tasks: ListItem[]; changed: boolean } {
  const cutoffKey = setting !== 'off' ? addDays(todayKey, -Number(setting)) : null;
  let changed = false;
  const nextTasks: ListItem[] = [];

  for (const t of tasks) {
    if (!t.completed || t.repeatable) {
      nextTasks.push(t);
      continue;
    }

    const existingDateKey = extractLocalDateKey(t.completedAt);
    if (!existingDateKey) {
      // Pre-existing completed task missing completedAt -> initialize to todayLocal
      changed = true;
      nextTasks.push({ ...t, completedAt: todayKey });
      continue;
    }

    if (cutoffKey && existingDateKey <= cutoffKey) {
      changed = true;
      continue;
    }

    nextTasks.push(t);
  }

  return { tasks: changed ? nextTasks : tasks, changed };
}

function clamp1To5(val: unknown, fallback: 1 | 2 | 3 | 4 | 5 = 3): 1 | 2 | 3 | 4 | 5 {
  const n = Math.round(Number(val));
  if (n >= 1 && n <= 5) return n as 1 | 2 | 3 | 4 | 5;
  return fallback;
}

function sanitizeImportedData(raw: unknown): AppData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const sanitizeSubtasks = (rawSubtasks: unknown, legacyNextStep?: string): SubtaskItem[] | undefined => {
    if (Array.isArray(rawSubtasks)) {
      const cleaned = rawSubtasks
        .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
        .map((s) => ({
          id: typeof s.id === 'string' && s.id.trim() ? s.id : createId('sub'),
          text: typeof s.text === 'string' ? s.text.trim().slice(0, 140) : '',
          completed: s.completed === true,
        }))
        .filter((s) => s.text.length > 0);
      return cleaned.length > 0 ? cleaned : undefined;
    }
    if (legacyNextStep) {
      return [{ id: createId('sub'), text: legacyNextStep.slice(0, 140), completed: false }];
    }
    return undefined;
  };

  const sanitizeList = (
    arr: unknown,
    prefix: string,
    defaultRepeatable: boolean,
    orderAllItems = false
  ): ListItem[] => {
    if (!Array.isArray(arr)) return [];
    let orderFallback = 0;
    return arr
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item) => {
        const repeatable =
          typeof item.repeatable === 'boolean' ? item.repeatable : defaultRepeatable;
        const legacyNextStep =
          typeof item.nextStep === 'string' && item.nextStep.trim()
            ? item.nextStep.trim().slice(0, 200)
            : undefined;
        const allowLater = prefix === 'task' || prefix === 'fun';
        const completed = !repeatable && item.completed === true;
        const shelved = allowLater && !completed && item.shelved === true;
        const rawDateCandidate =
          typeof item.unshelveDate === 'string'
            ? item.unshelveDate
            : typeof item.laterUntil === 'string'
            ? item.laterUntil
            : null;
        const rawUnshelveDate =
          rawDateCandidate && /^\d{4}-\d{2}-\d{2}$/.test(rawDateCandidate)
            ? rawDateCandidate
            : null;
        const unshelveDate =
          allowLater && !completed ? (shelved ? rawUnshelveDate : null) : undefined;
        const rawOrder = typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : undefined;
        const order = !repeatable || orderAllItems ? (rawOrder ?? orderFallback++) : undefined;
        const subtasks = sanitizeSubtasks(item.subtasks, repeatable ? undefined : legacyNextStep);
        return {
          id: typeof item.id === 'string' && item.id.trim() ? item.id : createId(prefix),
          title: typeof item.title === 'string' ? item.title.trim().slice(0, 140) : '',
          difficulty: clamp1To5(item.difficulty, 3),
          repeatable,
          subtasks,
          shelved: allowLater ? shelved : undefined,
          unshelveDate,
          order,
          completed,
          completedAt: completed && typeof item.completedAt === 'string' ? item.completedAt : undefined,
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        };
      })
      .filter((item) => item.title.length > 0);
  };

  const sanitizeLogs = (arr: unknown): ActivityLog[] => {
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item) => {
        const category: Category = item.category === 'pleasure' ? 'pleasure' : 'accomplishment';
        const date =
          typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
            ? item.date
            : getTodayKey();
        const rawMinutes = Number(item.minutes);
        const isCompletion = item.isCompletion === true;
        const minAllowed = isCompletion ? 0 : 1;
        const minutes = Number.isFinite(rawMinutes)
          ? Math.max(minAllowed, Math.min(1440, Math.round(rawMinutes)))
          : minAllowed;
        const note =
          typeof item.note === 'string' && item.note.trim()
            ? item.note.trim().slice(0, 280)
            : undefined;
        const startedAt =
          item.startedAt === null
            ? null
            : typeof item.startedAt === 'string' && !Number.isNaN(Date.parse(item.startedAt))
            ? item.startedAt
            : undefined;
        const rawCompletedSubItems = Array.isArray(item.completedSubItems)
          ? item.completedSubItems
              .filter((s): s is string => typeof s === 'string')
              .map((s) => s.trim().slice(0, 140))
              .filter((s) => s.length > 0)
          : [];
        const completedSubItems =
          rawCompletedSubItems.length > 0 ? rawCompletedSubItems : undefined;
        return {
          id: typeof item.id === 'string' && item.id.trim() ? item.id : createId('log'),
          date,
          category,
          title: typeof item.title === 'string' ? item.title.trim().slice(0, 140) : 'Activity',
          minutes,
          difficulty: clamp1To5(item.difficulty, 3),
          note,
          sourceItemId: typeof item.sourceItemId === 'string' ? item.sourceItemId : undefined,
          isCompletion: isCompletion ? true : undefined,
          startedAt,
          completedSubItems,
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        };
      })
      .filter((item) => item.title.length > 0);
  };

  const sanitizeScoreMap = <T extends 1 | 2 | 3 | 4 | 5>(m: unknown): Record<string, T> => {
    if (!m || typeof m !== 'object') return {};
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
        const n = Math.round(Number(v));
        if (n >= 1 && n <= 5) {
          out[k] = n as T;
        }
      }
    }
    return out;
  };

  const sanitizeDailyNotes = (m: unknown): Record<string, string> => {
    if (!m || typeof m !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'string') {
        const cleaned = v.slice(0, 500);
        if (cleaned.trim().length > 0) {
          out[k] = cleaned;
        }
      }
    }
    return out;
  };

  const sanitizeSleepHours = (m: unknown): Record<string, number> => {
    if (!m || typeof m !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v !== null && v !== '') {
        const n = Number(v);
        if (Number.isFinite(n) && n >= 0 && n <= 24) {
          out[k] = Math.round(n * 100) / 100;
        }
      }
    }
    return out;
  };

  const sanitizeBooleanMap = (m: unknown): Record<string, boolean> => {
    if (!m || typeof m !== 'object') return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v === true) {
        out[k] = true;
      }
    }
    return out;
  };

  const hasExpectedShape =
    Array.isArray(obj.tasks) ||
    Array.isArray(obj.pleasureItems) ||
    Array.isArray(obj.logs) ||
    (obj.moods && typeof obj.moods === 'object') ||
    (obj.energy && typeof obj.energy === 'object') ||
    (obj.sleepHours && typeof obj.sleepHours === 'object') ||
    (obj.dailyNote && typeof obj.dailyNote === 'object') ||
    (obj.vraylarTaken && typeof obj.vraylarTaken === 'object');

  if (!hasExpectedShape) return null;

  const backupRaw = (obj.backup && typeof obj.backup === 'object'
    ? obj.backup
    : {}) as Record<string, unknown>;
  const settingsRaw = (obj.settings && typeof obj.settings === 'object'
    ? obj.settings
    : {}) as Record<string, unknown>;

  const tasks = sanitizeList(obj.tasks, 'task', false);
  const pleasureItems = sanitizeList(obj.pleasureItems, 'fun', true, true);
  const sanitizedLogs = snapshotLogsFromItems(sanitizeLogs(obj.logs), tasks, pleasureItems).logs;

  const lastExportAt = typeof backupRaw.lastExportAt === 'string' ? backupRaw.lastExportAt : null;
  const lastDriveBackupAt =
    typeof backupRaw.lastDriveBackupAt === 'string'
      ? backupRaw.lastDriveBackupAt
      : getLastDriveBackupAt();
  const lastLocalBackupAt =
    typeof backupRaw.lastLocalBackupAt === 'string'
      ? backupRaw.lastLocalBackupAt
      : getLastLocalBackupAt() ?? (lastExportAt && lastExportAt !== lastDriveBackupAt ? lastExportAt : null);

  return {
    version: 1,
    tasks,
    pleasureItems,
    logs: sanitizedLogs,
    moods: sanitizeScoreMap<MoodScore>(obj.moods),
    energy: sanitizeScoreMap<EnergyScore>(obj.energy),
    sleepHours: sanitizeSleepHours(obj.sleepHours),
    dailyNote: sanitizeDailyNotes(obj.dailyNote ?? obj.dailyNotes),
    vraylarTaken: sanitizeBooleanMap(obj.vraylarTaken),
    backup: {
      lastExportAt,
      lastLocalBackupAt,
      lastDriveBackupAt,
      logsSinceExport: Math.max(0, Math.round(Number(backupRaw.logsSinceExport) || 0)),
    },
    settings: {
      showMoodOnCalendar:
        typeof settingsRaw.showMoodOnCalendar === 'boolean' ? settingsRaw.showMoodOnCalendar : true,
      timerSoundEnabled:
        typeof settingsRaw.timerSoundEnabled === 'boolean' ? settingsRaw.timerSoundEnabled : true,
      completedAutoDelete: sanitizeCompletedAutoDelete(settingsRaw.completedAutoDelete),
    },
  };
}

function applyAutoUnshelve(
  tasks: ListItem[],
  todayKey: string
): { tasks: ListItem[]; changed: boolean; returnedTitles: string[] } {
  const dueFinite: ListItem[] = [];
  const dueRepeatableIds = new Set<string>();
  const returnedTitles: string[] = [];
  for (const t of tasks) {
    if (
      !t.completed &&
      t.shelved &&
      typeof t.unshelveDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(t.unshelveDate) &&
      t.unshelveDate <= todayKey
    ) {
      returnedTitles.push(t.title);
      if (t.repeatable) {
        dueRepeatableIds.add(t.id);
      } else {
        dueFinite.push(t);
      }
    }
  }
  if (dueFinite.length === 0 && dueRepeatableIds.size === 0) {
    return { tasks, changed: false, returnedTitles: [] };
  }

  const dueFiniteIds = new Set(dueFinite.map((t) => t.id));
  const existingActiveFinite = tasks
    .map((t, index) => ({ t, index }))
    .filter(({ t }) => !t.repeatable && !t.completed && !t.shelved && !dueFiniteIds.has(t.id))
    .sort((a, b) => {
      const oa = typeof a.t.order === 'number' ? a.t.order : Number.MAX_SAFE_INTEGER;
      const ob = typeof b.t.order === 'number' ? b.t.order : Number.MAX_SAFE_INTEGER;
      return oa !== ob ? oa - ob : a.index - b.index;
    })
    .map(({ t }) => t);

  const promotedFinite: ListItem[] = dueFinite.map((t, idx) => ({
    ...t,
    shelved: false,
    unshelveDate: null,
    order: idx,
  }));

  const shiftedActiveFinite: ListItem[] = existingActiveFinite.map((t, idx) => ({
    ...t,
    order: promotedFinite.length + idx,
  }));

  const handledIds = new Set([
    ...promotedFinite.map((t) => t.id),
    ...shiftedActiveFinite.map((t) => t.id),
  ]);
  const others = tasks
    .filter((t) => !handledIds.has(t.id))
    .map((t) =>
      dueRepeatableIds.has(t.id)
        ? { ...t, shelved: false, unshelveDate: null }
        : t
    );

  return {
    tasks: [...promotedFinite, ...shiftedActiveFinite, ...others],
    changed: true,
    returnedTitles,
  };
}

function applyAutoUnshelvePleasure(
  pleasureItems: ListItem[],
  todayKey: string
): { pleasureItems: ListItem[]; changed: boolean } {
  const dueItems: ListItem[] = [];
  for (const item of pleasureItems) {
    if (
      item.shelved &&
      typeof item.unshelveDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.unshelveDate) &&
      item.unshelveDate <= todayKey
    ) {
      dueItems.push(item);
    }
  }
  if (dueItems.length === 0) {
    return { pleasureItems, changed: false };
  }

  const dueIds = new Set(dueItems.map((p) => p.id));
  const existingActive = pleasureItems
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => !p.shelved && !dueIds.has(p.id))
    .sort((a, b) => {
      const oa = typeof a.p.order === 'number' ? a.p.order : Number.MAX_SAFE_INTEGER;
      const ob = typeof b.p.order === 'number' ? b.p.order : Number.MAX_SAFE_INTEGER;
      return oa !== ob ? oa - ob : a.index - b.index;
    })
    .map(({ p }) => p);

  const promoted: ListItem[] = dueItems.map((p, idx) => ({
    ...p,
    shelved: false,
    unshelveDate: null,
    order: idx,
  }));

  const shiftedActive: ListItem[] = existingActive.map((p, idx) => ({
    ...p,
    order: promoted.length + idx,
  }));

  const handledIds = new Set([
    ...promoted.map((p) => p.id),
    ...shiftedActive.map((p) => p.id),
  ]);
  const remainingShelved = pleasureItems.filter((p) => !handledIds.has(p.id));

  return {
    pleasureItems: [...promoted, ...shiftedActive, ...remainingShelved],
    changed: true,
  };
}

function loadInitialState(): { data: AppData; initialReturnedTitles: string[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { data: createInitialData(), initialReturnedTitles: [] };
    const parsed = JSON.parse(raw);
    const cleaned = sanitizeImportedData(parsed);
    if (!cleaned) return { data: createInitialData(), initialReturnedTitles: [] };
    const todayKey = getTodayKey();
    const snapLogs = snapshotLogsFromItems(cleaned.logs, cleaned.tasks, cleaned.pleasureItems);
    const unshelvedTasks = applyAutoUnshelve(cleaned.tasks, todayKey);
    const prunedTasks = applyCompletedTasksAutoDelete(
      unshelvedTasks.tasks,
      cleaned.settings.completedAutoDelete,
      todayKey
    );
    const unshelvedPleasure = applyAutoUnshelvePleasure(cleaned.pleasureItems, todayKey);
    const anyChanged =
      snapLogs.changed || unshelvedTasks.changed || prunedTasks.changed || unshelvedPleasure.changed;
    return {
      data: anyChanged
        ? {
            ...cleaned,
            logs: snapLogs.logs,
            tasks: prunedTasks.tasks,
            pleasureItems: unshelvedPleasure.pleasureItems,
          }
        : cleaned,
      initialReturnedTitles: unshelvedTasks.returnedTitles,
    };
  } catch {
    return { data: createInitialData(), initialReturnedTitles: [] };
  }
}

function normalizeActiveTimer(raw: ActiveTimer): ActiveTimer {
  const isRunning = typeof raw.isRunning === 'boolean' ? raw.isRunning : !raw.isPaused;
  const accumulatedMs =
    typeof raw.accumulatedMs === 'number' && Number.isFinite(raw.accumulatedMs)
      ? Math.max(0, raw.accumulatedMs)
      : Math.max(0, Math.round((raw.accumulatedSeconds || 0) * 1000));
  const startedAtMs = isRunning
    ? typeof raw.startedAtMs === 'number' && Number.isFinite(raw.startedAtMs)
      ? raw.startedAtMs
      : raw.segmentStartedAtMs
    : null;
  const parsedStartedAt = raw.startedAt ? Date.parse(raw.startedAt) : Number.NaN;
  const startClockMs =
    typeof raw.startClockMs === 'number' && Number.isFinite(raw.startClockMs)
      ? raw.startClockMs
      : !Number.isNaN(parsedStartedAt)
      ? parsedStartedAt
      : raw.segmentStartedAtMs;
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0;

  return {
    ...raw,
    isRunning,
    isPaused: !isRunning,
    accumulatedMs,
    accumulatedSeconds: accumulatedMs / 1000,
    startedAtMs,
    segmentStartedAtMs: startedAtMs ?? raw.segmentStartedAtMs,
    startClockMs,
    updatedAt,
  };
}

function loadInitialTimer(): ActiveTimer | null {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveTimer;
    if (!parsed || (parsed.category !== 'accomplishment' && parsed.category !== 'pleasure')) {
      return null;
    }
    return normalizeActiveTimer(parsed);
  } catch {
    return null;
  }
}

export interface DaySummary {
  accomplishmentMinutes: number;
  pleasureMinutes: number;
  hasAccomplishmentCheck: boolean;
  hasPleasureCheck: boolean;
  logs: ActivityLog[];
  mood?: MoodScore;
  energy?: EnergyScore;
  sleepHours?: number | null;
  dailyNote?: string;
  vraylarTaken?: boolean;
}

export interface PleasureItemStats {
  totalMinutes: number;
  sessionCount: number;
  lastDate: string | null;
}

export interface ResurfacedNotice {
  id: number;
  titles: string[];
}

export function useAppStore() {
  const initialRef = useRef<{ data: AppData; initialReturnedTitles: string[] } | null>(null);
  if (initialRef.current === null) {
    initialRef.current = loadInitialState();
  }

  const [data, setData] = useState<AppData>(() => initialRef.current!.data);
  const [activeTimer, setActiveTimer] = useState<ActiveTimer | null>(loadInitialTimer);
  const [resurfacedNotice, setResurfacedNotice] = useState<ResurfacedNotice | null>(() =>
    initialRef.current!.initialReturnedTitles.length > 0
      ? { id: 1, titles: initialRef.current!.initialReturnedTitles }
      : null
  );
  const dataRef = useRef<AppData>(data);
  dataRef.current = data;
  const activeTimerRef = useRef<ActiveTimer | null>(activeTimer);
  activeTimerRef.current = activeTimer;
  const noticeCounterRef = useRef<number>(1);

  // Auto-save to localStorage on every state update
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Handle storage quota gracefully
    }
  }, [data]);

  useEffect(() => {
    try {
      if (activeTimer) {
        localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(activeTimer));
      } else {
        localStorage.removeItem(TIMER_STORAGE_KEY);
      }
    } catch {
      // Ignore storage failure
    }
  }, [activeTimer]);

  const checkDueLaterItems = useCallback(() => {
    const todayKey = getTodayKey();
    const current = dataRef.current;
    const snapLogs = snapshotLogsFromItems(current.logs, current.tasks, current.pleasureItems);
    const taskResult = applyAutoUnshelve(current.tasks, todayKey);
    const prunedTasks = applyCompletedTasksAutoDelete(
      taskResult.tasks,
      current.settings.completedAutoDelete,
      todayKey
    );
    const pleasureResult = applyAutoUnshelvePleasure(current.pleasureItems, todayKey);
    if (!snapLogs.changed && !taskResult.changed && !prunedTasks.changed && !pleasureResult.changed) {
      return;
    }

    const nextData: AppData = {
      ...current,
      logs: snapLogs.logs,
      tasks: prunedTasks.tasks,
      pleasureItems: pleasureResult.pleasureItems,
    };
    dataRef.current = nextData;
    setData(nextData);

    if (taskResult.returnedTitles.length > 0) {
      noticeCounterRef.current += 1;
      setResurfacedNotice({
        id: noticeCounterRef.current,
        titles: taskResult.returnedTitles,
      });
    }
  }, []);

  // Auto-unshelve due tasks and pleasure items whenever the app becomes visible or regains focus
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkDueLaterItems();
      }
    };

    checkDueLaterItems();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', checkDueLaterItems);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', checkDueLaterItems);
    };
  }, [checkDueLaterItems]);

  // Precomputed map of daily summaries for fast calendar rendering
  const daySummaries = useMemo(() => {
    const map: Record<string, DaySummary> = {};

    const ensureDay = (dateKey: string): DaySummary => {
      if (!map[dateKey]) {
        map[dateKey] = {
          accomplishmentMinutes: 0,
          pleasureMinutes: 0,
          hasAccomplishmentCheck: false,
          hasPleasureCheck: false,
          logs: [],
          mood: data.moods[dateKey],
          energy: data.energy[dateKey],
          sleepHours: data.sleepHours[dateKey] ?? null,
          dailyNote: data.dailyNote[dateKey],
          vraylarTaken: data.vraylarTaken[dateKey] === true ? true : undefined,
        };
      }
      return map[dateKey];
    };

    for (const [dateKey, mood] of Object.entries(data.moods)) {
      const s = ensureDay(dateKey);
      s.mood = mood;
    }

    for (const [dateKey, energy] of Object.entries(data.energy)) {
      const s = ensureDay(dateKey);
      s.energy = energy;
    }

    for (const [dateKey, hours] of Object.entries(data.sleepHours)) {
      const s = ensureDay(dateKey);
      s.sleepHours = hours;
    }

    for (const [dateKey, note] of Object.entries(data.dailyNote)) {
      const s = ensureDay(dateKey);
      s.dailyNote = note;
    }

    for (const [dateKey, taken] of Object.entries(data.vraylarTaken)) {
      if (taken === true) {
        const s = ensureDay(dateKey);
        s.vraylarTaken = true;
      }
    }

    for (const log of data.logs) {
      const s = ensureDay(log.date);
      s.logs.push(log);
      if (log.category === 'accomplishment') {
        s.accomplishmentMinutes += log.minutes;
      } else {
        s.pleasureMinutes += log.minutes;
      }
    }

    for (const s of Object.values(map)) {
      const hasCompletedAccomplishment = s.logs.some(
        (l) => l.category === 'accomplishment' && l.isCompletion
      );
      s.hasAccomplishmentCheck =
        s.accomplishmentMinutes >= FIVE_MINUTE_THRESHOLD || hasCompletedAccomplishment;
      s.hasPleasureCheck = s.pleasureMinutes >= FIVE_MINUTE_THRESHOLD;
      s.logs.sort((a, b) => {
        const sa = getLogStartDate(a);
        const sb = getLogStartDate(b);
        if (sa && sb) {
          const diff = sa.getTime() - sb.getTime();
          if (diff !== 0) return diff;
        } else if (sa && !sb) {
          return -1;
        } else if (!sa && sb) {
          return 1;
        }
        return a.createdAt.localeCompare(b.createdAt);
      });
    }

    return map;
  }, [data.logs, data.moods, data.energy, data.sleepHours, data.dailyNote, data.vraylarTaken]);

  // Cumulative logged minutes per list item (for multi-day progress on finite Accomplishment tasks)
  const itemLoggedMinutes = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const log of data.logs) {
      if (log.sourceItemId) {
        totals[log.sourceItemId] = (totals[log.sourceItemId] ?? 0) + log.minutes;
      }
    }
    return totals;
  }, [data.logs]);

  // Dynamic stats per Pleasure activity derived from existing Pleasure session logs
  const pleasureItemStats = useMemo(() => {
    const stats: Record<string, PleasureItemStats> = {};
    const idSet = new Set<string>();
    const titleToId = new Map<string, string>();

    for (const item of data.pleasureItems) {
      idSet.add(item.id);
      const normTitle = item.title.trim().toLowerCase();
      if (normTitle && !titleToId.has(normTitle)) {
        titleToId.set(normTitle, item.id);
      }
    }

    for (const log of data.logs) {
      if (log.category !== 'pleasure') continue;
      let targetId: string | undefined;
      if (log.sourceItemId && idSet.has(log.sourceItemId)) {
        targetId = log.sourceItemId;
      } else if (!log.sourceItemId) {
        targetId = titleToId.get(log.title.trim().toLowerCase());
      }
      if (!targetId) continue;

      const entry = stats[targetId] ?? {
        totalMinutes: 0,
        sessionCount: 0,
        lastDate: null,
      };
      entry.totalMinutes += log.minutes;
      entry.sessionCount += 1;
      if (!entry.lastDate || log.date > entry.lastDate) {
        entry.lastDate = log.date;
      }
      stats[targetId] = entry;
    }

    return stats;
  }, [data.logs, data.pleasureItems]);

  // Backup urgency calculation: 3+ new logs OR 3+ days since last backup (local or Drive)
  const backupStatus = useMemo(() => {
    const { lastExportAt, logsSinceExport } = data.backup;
    const lastLocalBackupAt =
      data.backup.lastLocalBackupAt ??
      getLastLocalBackupAt() ??
      (lastExportAt && lastExportAt !== data.backup.lastDriveBackupAt ? lastExportAt : null);
    const lastDriveBackupAt = data.backup.lastDriveBackupAt ?? getLastDriveBackupAt();
    const latestBackupAt =
      [lastExportAt, lastLocalBackupAt, lastDriveBackupAt]
        .filter((v): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v)))
        .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;

    let daysSinceExport: number | null = null;
    if (latestBackupAt) {
      daysSinceExport = daysBetweenIsoAndNow(latestBackupAt);
    } else if (data.logs.length > 0) {
      const oldestLog = data.logs.reduce((oldest, curr) =>
        curr.createdAt < oldest.createdAt ? curr : oldest
      );
      daysSinceExport = daysBetweenIsoAndNow(oldestLog.createdAt);
    }

    const dueByCount = logsSinceExport >= 3;
    const dueByDays = daysSinceExport !== null && daysSinceExport >= 3 && data.logs.length > 0;
    const needsBackup = dueByCount || dueByDays;

    return {
      lastExportAt: latestBackupAt,
      lastLocalBackupAt,
      lastDriveBackupAt,
      logsSinceExport,
      daysSinceExport,
      dueByCount,
      dueByDays,
      needsBackup,
    };
  }, [data.backup, data.logs]);

  // CRUD: Lists
  const addListItem = useCallback(
    (
      category: Category,
      input: {
        title: string;
        difficulty: Difficulty;
        repeatable?: boolean;
        subtasks?: { text: string; completed?: boolean }[];
      }
    ) => {
      const trimmed = input.title.trim();
      if (!trimmed) return;
      const isRepeatable = category === 'pleasure' ? true : Boolean(input.repeatable);
      const cleanSubtasks: SubtaskItem[] | undefined = !isRepeatable && input.subtasks
        ? input.subtasks
            .map((s) => ({
              id: createId('sub'),
              text: s.text.trim().slice(0, 140),
              completed: Boolean(s.completed),
            }))
            .filter((s) => s.text.length > 0)
        : undefined;

      setData((prev) => {
        if (category === 'pleasure') {
          const activePleasure = prev.pleasureItems.filter((p) => !p.shelved);
          const minOrder = activePleasure.reduce(
            (min, p) => (typeof p.order === 'number' ? Math.min(min, p.order) : min),
            0
          );
          const newItem: ListItem = {
            id: createId('fun'),
            title: trimmed,
            difficulty: input.difficulty,
            repeatable: true,
            shelved: false,
            unshelveDate: null,
            order: minOrder - 1,
            createdAt: new Date().toISOString(),
          };
          return {
            ...prev,
            pleasureItems: [newItem, ...prev.pleasureItems],
          };
        }

        const activeFinite = prev.tasks.filter((t) => !t.repeatable && !t.completed && !t.shelved);
        const minOrder = activeFinite.reduce(
          (min, t) => (typeof t.order === 'number' ? Math.min(min, t.order) : min),
          0
        );
        const newItem: ListItem = {
          id: createId('task'),
          title: trimmed,
          difficulty: input.difficulty,
          repeatable: isRepeatable,
          subtasks: cleanSubtasks && cleanSubtasks.length > 0 ? cleanSubtasks : undefined,
          shelved: false,
          unshelveDate: null,
          order: isRepeatable ? undefined : minOrder - 1,
          completed: false,
          createdAt: new Date().toISOString(),
        };
        return {
          ...prev,
          tasks: [newItem, ...prev.tasks],
        };
      });
    },
    []
  );

  const updateListItem = useCallback(
    (
      category: Category,
      id: string,
      updates: {
        title?: string;
        difficulty?: Difficulty;
        repeatable?: boolean;
        shelved?: boolean;
        unshelveDate?: string | null;
        subtasks?: SubtaskItem[];
      }
    ) => {
      setData((prev) => ({
        ...prev,
        tasks:
          category === 'accomplishment'
            ? prev.tasks.map((t) => {
                if (t.id !== id) return t;
                const nextTitle = updates.title !== undefined ? updates.title.trim() : t.title;
                if (!nextTitle) return t;
                const nextRepeatable =
                  updates.repeatable !== undefined ? updates.repeatable : Boolean(t.repeatable);
                const rawSubtasks = updates.subtasks !== undefined ? updates.subtasks : t.subtasks;
                const cleanSubtasks = rawSubtasks
                  ? rawSubtasks
                      .map((s) => ({
                        id: s.id || createId('sub'),
                        text: s.text.trim().slice(0, 140),
                        completed: Boolean(s.completed),
                      }))
                      .filter((s) => s.text.length > 0)
                  : undefined;
                const nextCompleted = nextRepeatable ? false : t.completed;
                const nextShelved = nextCompleted
                  ? false
                  : updates.shelved !== undefined
                  ? updates.shelved
                  : Boolean(t.shelved);
                const rawDate =
                  updates.unshelveDate !== undefined ? updates.unshelveDate : t.unshelveDate;
                const nextUnshelveDate =
                  !nextCompleted && nextShelved
                    ? typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
                      ? rawDate
                      : null
                    : nextCompleted
                    ? undefined
                    : null;
                const isRestoringFinite = Boolean(t.shelved) && !nextShelved && !nextRepeatable && !nextCompleted;
                const minFiniteOrder = isRestoringFinite
                  ? prev.tasks
                      .filter((item) => item.id !== id && !item.repeatable && !item.completed && !item.shelved)
                      .reduce(
                        (min, item) => (typeof item.order === 'number' ? Math.min(min, item.order) : min),
                        0
                      )
                  : undefined;
                return {
                  ...t,
                  title: nextTitle,
                  difficulty: updates.difficulty ?? t.difficulty,
                  repeatable: nextRepeatable,
                  nextStep: undefined,
                  subtasks: cleanSubtasks && cleanSubtasks.length > 0 ? cleanSubtasks : undefined,
                  shelved: nextShelved,
                  unshelveDate: nextUnshelveDate,
                  order: isRestoringFinite ? (minFiniteOrder ?? 0) - 1 : nextRepeatable ? undefined : t.order,
                  completed: nextCompleted,
                  completedAt: nextRepeatable ? undefined : t.completedAt,
                };
              })
            : prev.tasks,
        pleasureItems:
          category === 'pleasure'
            ? prev.pleasureItems.map((p) => {
                if (p.id !== id) return p;
                const nextTitle = updates.title !== undefined ? updates.title.trim() : p.title;
                if (!nextTitle) return p;
                const rawSubtasks = updates.subtasks !== undefined ? updates.subtasks : p.subtasks;
                const cleanSubtasks = rawSubtasks
                  ? rawSubtasks
                      .map((s) => ({
                        id: s.id || createId('sub'),
                        text: s.text.trim().slice(0, 140),
                        completed: Boolean(s.completed),
                      }))
                      .filter((s) => s.text.length > 0)
                  : undefined;
                const nextShelved =
                  updates.shelved !== undefined ? updates.shelved : Boolean(p.shelved);
                const rawDate =
                  updates.unshelveDate !== undefined ? updates.unshelveDate : p.unshelveDate;
                const nextUnshelveDate = nextShelved
                  ? typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
                    ? rawDate
                    : null
                  : null;
                const isRestoring = Boolean(p.shelved) && !nextShelved;
                const minActiveOrder = isRestoring
                  ? prev.pleasureItems
                      .filter((item) => item.id !== id && !item.shelved)
                      .reduce(
                        (min, item) => (typeof item.order === 'number' ? Math.min(min, item.order) : min),
                        0
                      )
                  : undefined;
                return {
                  ...p,
                  title: nextTitle,
                  difficulty: updates.difficulty ?? p.difficulty,
                  subtasks: cleanSubtasks && cleanSubtasks.length > 0 ? cleanSubtasks : undefined,
                  shelved: nextShelved,
                  unshelveDate: nextUnshelveDate,
                  order: isRestoring ? (minActiveOrder ?? 0) - 1 : p.order,
                  repeatable: true,
                };
              })
            : prev.pleasureItems,
      }));
    },
    []
  );

  const setTaskCompleted = useCallback((id: string, completed: boolean) => {
    const todayKey = getTodayKey();
    setData((prev) => {
      const snapLogs = snapshotLogsFromItems(prev.logs, prev.tasks, prev.pleasureItems);
      const updatedTasks = prev.tasks.map((t) => {
        if (t.id !== id || t.repeatable) return t;
        return {
          ...t,
          completed,
          shelved: false,
          unshelveDate: null,
          completedAt: completed ? todayKey : undefined,
        };
      });
      const prunedTasks = applyCompletedTasksAutoDelete(
        updatedTasks,
        prev.settings.completedAutoDelete,
        todayKey
      );
      return {
        ...prev,
        logs: snapLogs.logs,
        tasks: prunedTasks.tasks,
      };
    });
  }, []);

  const clearCompletedTasks = useCallback((): number => {
    const current = dataRef.current;
    const count = current.tasks.filter((t) => t.completed && !t.repeatable).length;
    if (count === 0) return 0;
    const snapLogs = snapshotLogsFromItems(current.logs, current.tasks, current.pleasureItems);
    const remainingTasks = current.tasks.filter((t) => !(t.completed && !t.repeatable));
    const nextData: AppData = {
      ...current,
      logs: snapLogs.logs,
      tasks: remainingTasks,
    };
    dataRef.current = nextData;
    setData(nextData);
    return count;
  }, []);

  const setTaskShelved = useCallback(
    (id: string, shelved: boolean, unshelveDate?: string | null) => {
      const cleanUnshelveDate =
        shelved && typeof unshelveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(unshelveDate)
          ? unshelveDate
          : null;

      setData((prev) => {
        const target = prev.tasks.find((t) => t.id === id);
        if (!target || target.completed) return prev;

        // Restoring a finite task puts it at the top of FINITE TASKS
        if (!shelved && !target.repeatable) {
          const existingActiveFinite = prev.tasks
            .map((t, index) => ({ t, index }))
            .filter(({ t }) => t.id !== id && !t.repeatable && !t.completed && !t.shelved)
            .sort((a, b) => {
              const oa = typeof a.t.order === 'number' ? a.t.order : Number.MAX_SAFE_INTEGER;
              const ob = typeof b.t.order === 'number' ? b.t.order : Number.MAX_SAFE_INTEGER;
              return oa !== ob ? oa - ob : a.index - b.index;
            })
            .map(({ t }) => t);

          const restored: ListItem = {
            ...target,
            shelved: false,
            unshelveDate: null,
            order: 0,
          };
          const shiftedActive: ListItem[] = existingActiveFinite.map((t, idx) => ({
            ...t,
            order: idx + 1,
          }));
          const handledIds = new Set([restored.id, ...shiftedActive.map((t) => t.id)]);
          const others = prev.tasks.filter((t) => !handledIds.has(t.id));

          return {
            ...prev,
            tasks: [restored, ...shiftedActive, ...others],
          };
        }

        return {
          ...prev,
          tasks: prev.tasks.map((t) => {
            if (t.id !== id || t.completed) return t;
            return {
              ...t,
              shelved,
              unshelveDate: shelved ? cleanUnshelveDate : null,
            };
          }),
        };
      });
    },
    []
  );

  const moveTaskToLater = useCallback(
    (taskId: string, laterUntil: string | null): { title: string; laterUntil: string | null } | null => {
      const target = dataRef.current.tasks.find((t) => t.id === taskId);
      if (!target || target.completed) return null;

      const cleanDate =
        typeof laterUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(laterUntil)
          ? laterUntil
          : null;

      setTaskShelved(taskId, true, cleanDate);
      return { title: target.title, laterUntil: cleanDate };
    },
    [setTaskShelved]
  );

  const setPleasureShelved = useCallback(
    (id: string, shelved: boolean, unshelveDate?: string | null) => {
      const cleanUnshelveDate =
        shelved && typeof unshelveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(unshelveDate)
          ? unshelveDate
          : null;

      setData((prev) => {
        const target = prev.pleasureItems.find((p) => p.id === id);
        if (!target) return prev;

        // Restoring a shelved Pleasure activity places it at the top of the active Pleasure Menu
        if (!shelved) {
          const existingActive = prev.pleasureItems
            .map((p, index) => ({ p, index }))
            .filter(({ p }) => p.id !== id && !p.shelved)
            .sort((a, b) => {
              const oa = typeof a.p.order === 'number' ? a.p.order : Number.MAX_SAFE_INTEGER;
              const ob = typeof b.p.order === 'number' ? b.p.order : Number.MAX_SAFE_INTEGER;
              return oa !== ob ? oa - ob : a.index - b.index;
            })
            .map(({ p }) => p);

          const restored: ListItem = {
            ...target,
            shelved: false,
            unshelveDate: null,
            order: 0,
          };
          const shiftedActive: ListItem[] = existingActive.map((p, idx) => ({
            ...p,
            order: idx + 1,
          }));
          const handledIds = new Set([restored.id, ...shiftedActive.map((p) => p.id)]);
          const others = prev.pleasureItems.filter((p) => !handledIds.has(p.id));

          return {
            ...prev,
            pleasureItems: [restored, ...shiftedActive, ...others],
          };
        }

        return {
          ...prev,
          pleasureItems: prev.pleasureItems.map((p) =>
            p.id === id
              ? {
                  ...p,
                  shelved: true,
                  unshelveDate: cleanUnshelveDate,
                }
              : p
          ),
        };
      });
    },
    []
  );

  const reorderFiniteTasks = useCallback((orderedIds: string[]) => {
    if (orderedIds.length === 0) return;
    setData((prev) => {
      const orderMap = new Map<string, number>();
      orderedIds.forEach((id, idx) => orderMap.set(id, idx));

      const reorderedActive: ListItem[] = [];
      const others: ListItem[] = [];
      const byId = new Map(prev.tasks.map((t) => [t.id, t]));

      for (const id of orderedIds) {
        const found = byId.get(id);
        if (found) {
          reorderedActive.push({ ...found, order: orderMap.get(id) });
        }
      }

      for (const t of prev.tasks) {
        if (!orderMap.has(t.id)) {
          others.push(t);
        }
      }

      return {
        ...prev,
        tasks: [...reorderedActive, ...others],
      };
    });
  }, []);

  const moveFiniteTask = useCallback((id: string, direction: 'up' | 'down' | 'top') => {
    setData((prev) => {
      const activeFinite = prev.tasks
        .map((t, index) => ({ t, index }))
        .filter(({ t }) => !t.repeatable && !t.completed && !t.shelved)
        .sort((a, b) => {
          const oa = typeof a.t.order === 'number' ? a.t.order : Number.MAX_SAFE_INTEGER;
          const ob = typeof b.t.order === 'number' ? b.t.order : Number.MAX_SAFE_INTEGER;
          return oa !== ob ? oa - ob : a.index - b.index;
        })
        .map(({ t }) => t);

      const idx = activeFinite.findIndex((t) => t.id === id);
      if (idx === -1) return prev;
      const targetIdx =
        direction === 'top' ? 0 : direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= activeFinite.length || targetIdx === idx) return prev;

      const nextActive = [...activeFinite];
      const [moved] = nextActive.splice(idx, 1);
      nextActive.splice(targetIdx, 0, moved);

      const orderMap = new Map<string, number>();
      nextActive.forEach((t, i) => orderMap.set(t.id, i));

      const reorderedActive = nextActive.map((t, i) => ({ ...t, order: i }));
      const others = prev.tasks.filter((t) => !orderMap.has(t.id));

      return {
        ...prev,
        tasks: [...reorderedActive, ...others],
      };
    });
  }, []);

  const movePleasureItem = useCallback((id: string, direction: 'up' | 'down' | 'top') => {
    setData((prev) => {
      const activePleasure = prev.pleasureItems
        .map((p, index) => ({ p, index }))
        .filter(({ p }) => !p.shelved)
        .sort((a, b) => {
          const oa = typeof a.p.order === 'number' ? a.p.order : Number.MAX_SAFE_INTEGER;
          const ob = typeof b.p.order === 'number' ? b.p.order : Number.MAX_SAFE_INTEGER;
          return oa !== ob ? oa - ob : a.index - b.index;
        })
        .map(({ p }) => p);

      const idx = activePleasure.findIndex((p) => p.id === id);
      if (idx === -1) return prev;
      const targetIdx =
        direction === 'top' ? 0 : direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= activePleasure.length || targetIdx === idx) return prev;

      const nextActive = [...activePleasure];
      const [moved] = nextActive.splice(idx, 1);
      nextActive.splice(targetIdx, 0, moved);

      const activeIds = new Set(nextActive.map((p) => p.id));
      const reorderedActive = nextActive.map((p, i) => ({ ...p, order: i }));
      const others = prev.pleasureItems.filter((p) => !activeIds.has(p.id));

      return {
        ...prev,
        pleasureItems: [...reorderedActive, ...others],
      };
    });
  }, []);

  const toggleSubtask = useCallback((taskId: string, subtaskId: string) => {
    const updateItems = (list: ListItem[]) =>
      list.map((t) => {
        if (t.id !== taskId || !t.subtasks) return t;
        return {
          ...t,
          subtasks: t.subtasks.map((s) =>
            s.id === subtaskId ? { ...s, completed: !s.completed } : s
          ),
        };
      });

    setData((prev) => ({
      ...prev,
      tasks: updateItems(prev.tasks),
      pleasureItems: updateItems(prev.pleasureItems),
    }));
  }, []);

  const addSubtask = useCallback((taskId: string, text: string) => {
    const clean = text.trim().slice(0, 140);
    if (!clean) return;
    const newSub: SubtaskItem = { id: createId('sub'), text: clean, completed: false };
    const updateItems = (list: ListItem[]) =>
      list.map((t) => {
        if (t.id !== taskId) return t;
        return {
          ...t,
          subtasks: [...(t.subtasks ?? []), newSub],
        };
      });

    setData((prev) => ({
      ...prev,
      tasks: updateItems(prev.tasks),
      pleasureItems: updateItems(prev.pleasureItems),
    }));
  }, []);

  const moveSubtask = useCallback(
    (
      taskId: string,
      subtaskId: string,
      direction: 'up' | 'down',
      visibleSubtaskIds?: string[]
    ) => {
      const updateItems = (list: ListItem[]) =>
        list.map((t) => {
          if (t.id !== taskId || !t.subtasks || t.subtasks.length < 2) return t;

          if (visibleSubtaskIds && visibleSubtaskIds.length >= 2) {
            const visibleSet = new Set(visibleSubtaskIds);
            const visibleIndices: number[] = [];
            const visibleItems: SubtaskItem[] = [];
            t.subtasks.forEach((s, i) => {
              if (visibleSet.has(s.id)) {
                visibleIndices.push(i);
                visibleItems.push(s);
              }
            });
            const visIdx = visibleItems.findIndex((s) => s.id === subtaskId);
            if (visIdx === -1) return t;
            const targetVisIdx = direction === 'up' ? visIdx - 1 : visIdx + 1;
            if (targetVisIdx < 0 || targetVisIdx >= visibleItems.length) return t;

            const reorderedVisible = [...visibleItems];
            const [moved] = reorderedVisible.splice(visIdx, 1);
            reorderedVisible.splice(targetVisIdx, 0, moved);

            const next = [...t.subtasks];
            visibleIndices.forEach((slotIdx, i) => {
              next[slotIdx] = reorderedVisible[i];
            });
            return { ...t, subtasks: next };
          }

          const idx = t.subtasks.findIndex((s) => s.id === subtaskId);
          if (idx === -1) return t;
          const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
          if (targetIdx < 0 || targetIdx >= t.subtasks.length) return t;
          const next = [...t.subtasks];
          const [moved] = next.splice(idx, 1);
          next.splice(targetIdx, 0, moved);
          return { ...t, subtasks: next };
        });

      setData((prev) => ({
        ...prev,
        tasks: updateItems(prev.tasks),
        pleasureItems: updateItems(prev.pleasureItems),
      }));
    },
    []
  );

  const deleteListItem = useCallback((category: Category, id: string) => {
    setData((prev) => ({
      ...prev,
      tasks: category === 'accomplishment' ? prev.tasks.filter((t) => t.id !== id) : prev.tasks,
      pleasureItems:
        category === 'pleasure' ? prev.pleasureItems.filter((p) => p.id !== id) : prev.pleasureItems,
    }));
  }, []);

  // CRUD: Activity Logs
  const addLog = useCallback(
    (input: {
      date?: string;
      category: Category;
      title: string;
      minutes: number;
      difficulty: Difficulty;
      note?: string;
      sourceItemId?: string;
      markTaskComplete?: boolean;
      moveTaskToLater?: boolean;
      unshelveDate?: string | null;
      isCompletion?: boolean;
      startedAt?: string | null;
      completedSubItems?: string[];
    }) => {
      const cleanTitle =
        input.title.trim() || (input.category === 'accomplishment' ? 'Accomplishment' : 'Pleasure');
      const isCompletion =
        input.isCompletion ??
        Boolean(input.markTaskComplete && input.category === 'accomplishment' && input.sourceItemId);
      const minAllowed = isCompletion ? 0 : 1;
      const rawMinutes = Number.isFinite(input.minutes) ? Math.round(input.minutes) : minAllowed;
      const cleanMinutes = Math.max(minAllowed, Math.min(1440, rawMinutes));
      const cleanDate =
        input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : getTodayKey();
      const cleanNote = input.note?.trim() ? input.note.trim().slice(0, 280) : undefined;
      const cleanUnshelveDate =
        input.moveTaskToLater &&
        typeof input.unshelveDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(input.unshelveDate)
          ? input.unshelveDate
          : null;
      const cleanStartedAt: string | null | undefined =
        input.startedAt === null
          ? null
          : typeof input.startedAt === 'string' && !Number.isNaN(Date.parse(input.startedAt))
          ? input.startedAt
          : undefined;
      const cleanCompletedSubItems = Array.isArray(input.completedSubItems)
        ? input.completedSubItems
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim().slice(0, 140))
            .filter((s) => s.length > 0)
        : [];
      const nowIso = new Date().toISOString();
      const newLog: ActivityLog = {
        id: createId('log'),
        date: cleanDate,
        category: input.category,
        title: cleanTitle,
        minutes: cleanMinutes,
        difficulty: input.difficulty,
        note: cleanNote,
        sourceItemId: input.sourceItemId,
        isCompletion: isCompletion ? true : undefined,
        startedAt: cleanStartedAt,
        completedSubItems: cleanCompletedSubItems.length > 0 ? cleanCompletedSubItems : undefined,
        createdAt: nowIso,
      };
      const todayKey = getTodayKey();
      setData((prev) => {
        const snapLogs = snapshotLogsFromItems(prev.logs, prev.tasks, prev.pleasureItems);
        const rawNextTasks =
          input.category === 'accomplishment' && input.sourceItemId
            ? input.markTaskComplete
              ? prev.tasks.map((t) =>
                  t.id === input.sourceItemId && !t.repeatable
                    ? { ...t, completed: true, shelved: false, unshelveDate: null, completedAt: todayKey }
                    : t
                )
              : input.moveTaskToLater
              ? prev.tasks.map((t) =>
                  t.id === input.sourceItemId && !t.completed
                    ? { ...t, shelved: true, unshelveDate: cleanUnshelveDate }
                    : t
                )
              : prev.tasks
            : prev.tasks;
        const nextTasks = input.markTaskComplete
          ? applyCompletedTasksAutoDelete(rawNextTasks, prev.settings.completedAutoDelete, todayKey).tasks
          : rawNextTasks;
        return {
          ...prev,
          logs: [newLog, ...snapLogs.logs],
          tasks: nextTasks,
          pleasureItems:
            input.category === 'pleasure' && input.sourceItemId && input.moveTaskToLater
              ? prev.pleasureItems.map((p) =>
                  p.id === input.sourceItemId
                    ? { ...p, shelved: true, unshelveDate: cleanUnshelveDate }
                    : p
                )
              : prev.pleasureItems,
          backup: {
            ...prev.backup,
            logsSinceExport: prev.backup.logsSinceExport + 1,
          },
        };
      });
      return newLog;
    },
    []
  );

  const deleteLog = useCallback((logId: string) => {
    setData((prev) => ({
      ...prev,
      logs: prev.logs.filter((l) => l.id !== logId),
    }));
  }, []);

  const updateLogStartTime = useCallback((logId: string, startedAt: string | null) => {
    const cleanStartedAt: string | null =
      typeof startedAt === 'string' && !Number.isNaN(Date.parse(startedAt)) ? startedAt : null;
    setData((prev) => ({
      ...prev,
      logs: prev.logs.map((l) => (l.id === logId ? { ...l, startedAt: cleanStartedAt } : l)),
    }));
  }, []);

  // Daily Mood, Energy & Daily Note (all optional; partial entries save cleanly)
  const setDayMood = useCallback((dateKey: string, mood: MoodScore | null) => {
    setData((prev) => {
      const nextMoods = { ...prev.moods };
      if (mood === null) {
        delete nextMoods[dateKey];
      } else {
        nextMoods[dateKey] = mood;
      }
      return { ...prev, moods: nextMoods };
    });
  }, []);

  const setDayEnergy = useCallback((dateKey: string, energy: EnergyScore | null) => {
    setData((prev) => {
      const nextEnergy = { ...prev.energy };
      if (energy === null) {
        delete nextEnergy[dateKey];
      } else {
        nextEnergy[dateKey] = energy;
      }
      return { ...prev, energy: nextEnergy };
    });
  }, []);

  const setDaySleepHours = useCallback((dateKey: string, sleepHours: number | null) => {
    setData((prev) => {
      const nextSleep = { ...prev.sleepHours };
      if (sleepHours === null || !Number.isFinite(sleepHours)) {
        delete nextSleep[dateKey];
      } else {
        const clamped = Math.max(0, Math.min(24, sleepHours));
        nextSleep[dateKey] = Math.round(clamped * 100) / 100;
      }
      return { ...prev, sleepHours: nextSleep };
    });
  }, []);

  const setDayNote = useCallback((dateKey: string, note: string) => {
    setData((prev) => {
      const nextNotes = { ...prev.dailyNote };
      const bounded = note.slice(0, 500);
      if (bounded.trim().length === 0) {
        delete nextNotes[dateKey];
      } else {
        nextNotes[dateKey] = bounded;
      }
      return { ...prev, dailyNote: nextNotes };
    });
  }, []);

  const setDayVraylarTaken = useCallback((dateKey: string, taken: boolean) => {
    setData((prev) => {
      const next = { ...prev.vraylarTaken };
      if (taken) {
        next[dateKey] = true;
      } else {
        delete next[dateKey];
      }
      return { ...prev, vraylarTaken: next };
    });
  }, []);

  // Settings
  const updateSettings = useCallback((patch: Partial<AppData['settings']>) => {
    const todayKey = getTodayKey();
    setData((prev) => {
      const nextSettings: AppData['settings'] = { ...prev.settings, ...patch };
      if (patch.completedAutoDelete !== undefined) {
        const snapLogs = snapshotLogsFromItems(prev.logs, prev.tasks, prev.pleasureItems);
        const pruned = applyCompletedTasksAutoDelete(
          prev.tasks,
          nextSettings.completedAutoDelete,
          todayKey
        );
        return {
          ...prev,
          logs: snapLogs.logs,
          tasks: pruned.tasks,
          settings: nextSettings,
        };
      }
      return {
        ...prev,
        settings: nextSettings,
      };
    });
  }, []);

  // Timer actions (supports both Timer-First "Just Start" and List-First pre-tagged starts)
  const startTimer = useCallback(
    (input: { category: Category; title?: string; difficulty?: Difficulty; sourceItemId?: string }) => {
      const nowMs = Date.now();
      const list = input.category === 'accomplishment' ? data.tasks : data.pleasureItems;
      const linked = input.sourceItemId
        ? list.find((item) => item.id === input.sourceItemId)
        : undefined;
      const initialCompletedSubItemIds = linked
        ? (linked.subtasks ?? []).filter((s) => s.completed).map((s) => s.id)
        : [];
      const resolvedTitle = input.title?.trim() || linked?.title?.trim() || undefined;
      const nextTimer: ActiveTimer = {
        category: input.category,
        title: input.title?.trim() || undefined,
        difficulty: input.difficulty ?? (input.category === 'pleasure' ? 2 : 3),
        sourceItemId: input.sourceItemId,
        startedAt: new Date(nowMs).toISOString(),
        initialCompletedSubItemIds,
        segmentStartedAtMs: nowMs,
        accumulatedSeconds: 0,
        isPaused: false,
        fiveMinAlerted: false,
        startedAtMs: nowMs,
        accumulatedMs: 0,
        isRunning: true,
        startClockMs: nowMs,
        updatedAt: nowMs,
      };
      activeTimerRef.current = nextTimer;
      setActiveTimer(nextTimer);
      void writeActiveTimerToIdb(toNotificationRecord(nextTimer, resolvedTitle));
    },
    [data.tasks, data.pleasureItems]
  );

  const pauseTimer = useCallback(() => {
    const prev = activeTimerRef.current;
    if (!prev || prev.isPaused) return;
    const nowMs = Date.now();
    const prevStartedAtMs =
      typeof prev.startedAtMs === 'number' ? prev.startedAtMs : prev.segmentStartedAtMs;
    const prevAccumulatedMs =
      typeof prev.accumulatedMs === 'number'
        ? prev.accumulatedMs
        : Math.round(prev.accumulatedSeconds * 1000);
    const elapsedSegmentMs = Math.max(0, nowMs - prevStartedAtMs);
    const nextAccumulatedMs = prevAccumulatedMs + elapsedSegmentMs;
    const nextTimer: ActiveTimer = {
      ...prev,
      isPaused: true,
      isRunning: false,
      startedAtMs: null,
      accumulatedMs: nextAccumulatedMs,
      accumulatedSeconds: nextAccumulatedMs / 1000,
      updatedAt: nowMs,
    };
    activeTimerRef.current = nextTimer;
    setActiveTimer(nextTimer);
    const list = nextTimer.category === 'accomplishment' ? dataRef.current.tasks : dataRef.current.pleasureItems;
    const linkedTitle = nextTimer.sourceItemId
      ? list.find((item) => item.id === nextTimer.sourceItemId)?.title
      : undefined;
    void writeActiveTimerToIdb(toNotificationRecord(nextTimer, linkedTitle));
  }, []);

  const resumeTimer = useCallback(() => {
    const prev = activeTimerRef.current;
    if (!prev || !prev.isPaused) return;
    const nowMs = Date.now();
    const prevAccumulatedMs =
      typeof prev.accumulatedMs === 'number'
        ? prev.accumulatedMs
        : Math.round(prev.accumulatedSeconds * 1000);
    const nextTimer: ActiveTimer = {
      ...prev,
      isPaused: false,
      isRunning: true,
      startedAtMs: nowMs,
      segmentStartedAtMs: nowMs,
      accumulatedMs: prevAccumulatedMs,
      accumulatedSeconds: prevAccumulatedMs / 1000,
      updatedAt: nowMs,
    };
    activeTimerRef.current = nextTimer;
    setActiveTimer(nextTimer);
    const list = nextTimer.category === 'accomplishment' ? dataRef.current.tasks : dataRef.current.pleasureItems;
    const linkedTitle = nextTimer.sourceItemId
      ? list.find((item) => item.id === nextTimer.sourceItemId)?.title
      : undefined;
    void writeActiveTimerToIdb(toNotificationRecord(nextTimer, linkedTitle));
  }, []);

  const togglePauseTimer = useCallback(() => {
    const prev = activeTimerRef.current;
    if (!prev) return;
    if (prev.isPaused) {
      resumeTimer();
    } else {
      pauseTimer();
    }
  }, [pauseTimer, resumeTimer]);

  const updateActiveTimer = useCallback((patch: Partial<ActiveTimer>) => {
    setActiveTimer((prev) => {
      if (!prev) return null;
      const shouldTouchIdb =
        patch.title !== undefined ||
        patch.category !== undefined ||
        patch.isPaused !== undefined ||
        patch.isRunning !== undefined ||
        patch.accumulatedMs !== undefined ||
        patch.startedAtMs !== undefined;
      const next = normalizeActiveTimer({
        ...prev,
        ...patch,
        updatedAt: shouldTouchIdb ? Date.now() : prev.updatedAt,
      });
      activeTimerRef.current = next;
      if (shouldTouchIdb) {
        const list = next.category === 'accomplishment' ? dataRef.current.tasks : dataRef.current.pleasureItems;
        const linkedTitle = next.sourceItemId
          ? list.find((item) => item.id === next.sourceItemId)?.title
          : undefined;
        void writeActiveTimerToIdb(toNotificationRecord(next, linkedTitle));
      }
      return next;
    });
  }, []);

  const cancelTimer = useCallback(() => {
    activeTimerRef.current = null;
    setActiveTimer(null);
    void clearActiveTimerFromIdb();
  }, []);

  const reconcileTimerWithIdb = useCallback(async (): Promise<{
    pendingFinish: ActiveTimer | null;
  }> => {
    const idbRecord = await readActiveTimerFromIdb();
    const current = activeTimerRef.current;

    if (!idbRecord) {
      if (current) {
        const list =
          current.category === 'accomplishment'
            ? dataRef.current.tasks
            : dataRef.current.pleasureItems;
        const linkedTitle = current.sourceItemId
          ? list.find((item) => item.id === current.sourceItemId)?.title
          : undefined;
        void writeActiveTimerToIdb(toNotificationRecord(current, linkedTitle));
      }
      return { pendingFinish: null };
    }

    const currentUpdatedAt = current?.updatedAt ?? 0;
    const hasPendingFinish = idbRecord.pendingAction === 'finish';
    const isIdbNewer = !current || idbRecord.updatedAt > currentUpdatedAt || hasPendingFinish;

    if (!isIdbNewer) {
      if (current && currentUpdatedAt > idbRecord.updatedAt) {
        const list =
          current.category === 'accomplishment'
            ? dataRef.current.tasks
            : dataRef.current.pleasureItems;
        const linkedTitle = current.sourceItemId
          ? list.find((item) => item.id === current.sourceItemId)?.title
          : undefined;
        void writeActiveTimerToIdb(toNotificationRecord(current, linkedTitle));
      }
      return { pendingFinish: null };
    }

    const merged: ActiveTimer = normalizeActiveTimer({
      category: idbRecord.category,
      title: idbRecord.taskTitle ?? current?.title,
      difficulty: current?.difficulty ?? (idbRecord.category === 'pleasure' ? 2 : 3),
      sourceItemId:
        current && current.category === idbRecord.category ? current.sourceItemId : undefined,
      startedAt: current?.startedAt ?? new Date(idbRecord.startClockMs).toISOString(),
      initialCompletedSubItemIds: current?.initialCompletedSubItemIds ?? [],
      segmentStartedAtMs:
        idbRecord.startedAtMs ?? current?.segmentStartedAtMs ?? idbRecord.startClockMs,
      accumulatedSeconds: idbRecord.accumulatedMs / 1000,
      isPaused: !idbRecord.isRunning,
      fiveMinAlerted: current?.fiveMinAlerted ?? false,
      startedAtMs: idbRecord.isRunning ? idbRecord.startedAtMs : null,
      accumulatedMs: idbRecord.accumulatedMs,
      isRunning: idbRecord.isRunning,
      startClockMs: idbRecord.startClockMs,
      updatedAt: idbRecord.updatedAt,
    });

    activeTimerRef.current = merged;
    setActiveTimer(merged);

    if (hasPendingFinish) {
      const cleanedRecord = { ...idbRecord };
      delete cleanedRecord.pendingAction;
      await writeActiveTimerToIdb(cleanedRecord);
      return { pendingFinish: merged };
    }

    return { pendingFinish: null };
  }, []);

  // Export & Import JSON
  const buildBackupJson = useCallback(
    (exportedAt = new Date().toISOString(), source: 'local' | 'drive' = 'local') => {
      const payload: AppData = {
        ...data,
        backup: {
          lastExportAt: exportedAt,
          lastLocalBackupAt:
            source === 'local' ? exportedAt : data.backup.lastLocalBackupAt ?? getLastLocalBackupAt(),
          lastDriveBackupAt:
            source === 'drive' ? exportedAt : data.backup.lastDriveBackupAt ?? getLastDriveBackupAt(),
          logsSinceExport: 0,
        },
      };
      return JSON.stringify(payload, null, 2);
    },
    [data]
  );

  const markBackupCompleted = useCallback(
    (exportedAt = new Date().toISOString(), source: 'local' | 'drive' = 'local') => {
      if (source === 'drive') {
        setLastDriveBackupAt(exportedAt);
      } else {
        setLastLocalBackupAt(exportedAt);
      }
      setData((prev) => ({
        ...prev,
        backup: {
          lastExportAt: exportedAt,
          lastLocalBackupAt:
            source === 'local' ? exportedAt : prev.backup.lastLocalBackupAt ?? getLastLocalBackupAt(),
          lastDriveBackupAt:
            source === 'drive' ? exportedAt : prev.backup.lastDriveBackupAt ?? getLastDriveBackupAt(),
          logsSinceExport: 0,
        },
      }));
    },
    []
  );

  const exportJson = useCallback(() => {
    const exportedAt = new Date().toISOString();
    const jsonString = buildBackupJson(exportedAt, 'local');
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const filename = `fivemin-backup-${getTodayKey()}.json`;

    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    markBackupCompleted(exportedAt, 'local');

    return filename;
  }, [buildBackupJson, markBackupCompleted]);

  const importJson = useCallback(
    (jsonText: string, mode: 'replace' | 'merge'): { ok: true; summary: string } | { ok: false; error: string } => {
      try {
        const parsed = JSON.parse(jsonText);
        const cleaned = sanitizeImportedData(parsed);
        if (!cleaned) {
          return { ok: false, error: 'That file does not match the FiveMin JSON backup format.' };
        }

        if (mode === 'replace') {
          const todayKey = getTodayKey();
          const snapLogs = snapshotLogsFromItems(cleaned.logs, cleaned.tasks, cleaned.pleasureItems);
          const unshelvedTasks = applyAutoUnshelve(cleaned.tasks, todayKey);
          const prunedTasks = applyCompletedTasksAutoDelete(
            unshelvedTasks.tasks,
            cleaned.settings.completedAutoDelete,
            todayKey
          );
          const unshelvedPleasure = applyAutoUnshelvePleasure(cleaned.pleasureItems, todayKey);
          setData({
            ...cleaned,
            logs: snapLogs.logs,
            tasks: prunedTasks.tasks,
            pleasureItems: unshelvedPleasure.pleasureItems,
            backup: {
              lastExportAt: cleaned.backup.lastExportAt ?? new Date().toISOString(),
              lastLocalBackupAt: cleaned.backup.lastLocalBackupAt ?? getLastLocalBackupAt(),
              lastDriveBackupAt: cleaned.backup.lastDriveBackupAt ?? getLastDriveBackupAt(),
              logsSinceExport: 0,
            },
          });
          return {
            ok: true,
            summary: `Restored ${cleaned.logs.length} logs, ${cleaned.tasks.length} tasks, and ${cleaned.pleasureItems.length} pleasure items.`,
          };
        }

        // Merge mode: deduplicate by id
        setData((prev) => {
          const todayKey = getTodayKey();
          const mergeById = <T extends { id: string }>(existing: T[], incoming: T[]): T[] => {
            const seen = new Set(existing.map((i) => i.id));
            return [...existing, ...incoming.filter((i) => !seen.has(i.id))];
          };
          const mergedTasks = mergeById(prev.tasks, cleaned.tasks);
          const unshelvedTasks = applyAutoUnshelve(mergedTasks, todayKey);
          const existingPleasureIds = new Set(prev.pleasureItems.map((p) => p.id));
          const maxPleasureOrder = prev.pleasureItems.reduce(
            (max, p, idx) => Math.max(max, typeof p.order === 'number' ? p.order : idx),
            -1
          );
          const incomingNewPleasure = cleaned.pleasureItems
            .filter((p) => !existingPleasureIds.has(p.id))
            .map((item, idx) => ({ item, idx }))
            .sort((a, b) => {
              const oa = typeof a.item.order === 'number' ? a.item.order : Number.MAX_SAFE_INTEGER;
              const ob = typeof b.item.order === 'number' ? b.item.order : Number.MAX_SAFE_INTEGER;
              return oa !== ob ? oa - ob : a.idx - b.idx;
            })
            .map(({ item }, i) => ({ ...item, order: maxPleasureOrder + 1 + i }));
          const mergedPleasure = [...prev.pleasureItems, ...incomingNewPleasure];
          const unshelvedPleasure = applyAutoUnshelvePleasure(mergedPleasure, todayKey);
          const mergedLogs = snapshotLogsFromItems(
            mergeById(prev.logs, cleaned.logs),
            unshelvedTasks.tasks,
            unshelvedPleasure.pleasureItems
          ).logs;
          const prunedTasks = applyCompletedTasksAutoDelete(
            unshelvedTasks.tasks,
            prev.settings.completedAutoDelete,
            todayKey
          );
          return {
            ...prev,
            tasks: prunedTasks.tasks,
            pleasureItems: unshelvedPleasure.pleasureItems,
            logs: mergedLogs,
            moods: { ...prev.moods, ...cleaned.moods },
            energy: { ...prev.energy, ...cleaned.energy },
            sleepHours: { ...prev.sleepHours, ...cleaned.sleepHours },
            dailyNote: { ...prev.dailyNote, ...cleaned.dailyNote },
            vraylarTaken: { ...prev.vraylarTaken, ...cleaned.vraylarTaken },
            backup: {
              ...prev.backup,
              lastExportAt: new Date().toISOString(),
              logsSinceExport: 0,
            },
          };
        });
        return {
          ok: true,
          summary: `Merged ${cleaned.logs.length} logs and your lists into local storage.`,
        };
      } catch {
        return { ok: false, error: 'Could not read that file. Please choose a valid JSON backup.' };
      }
    },
    []
  );

  return {
    data,
    daySummaries,
    itemLoggedMinutes,
    pleasureItemStats,
    backupStatus,
    activeTimer,
    addListItem,
    updateListItem,
    setTaskCompleted,
    setTaskShelved,
    moveTaskToLater,
    setPleasureShelved,
    reorderFiniteTasks,
    moveFiniteTask,
    movePleasureItem,
    toggleSubtask,
    addSubtask,
    moveSubtask,
    deleteListItem,
    addLog,
    deleteLog,
    updateLogStartTime,
    setDayMood,
    setDayEnergy,
    setDaySleepHours,
    setDayNote,
    setDayVraylarTaken,
    updateSettings,
    startTimer,
    pauseTimer,
    resumeTimer,
    togglePauseTimer,
    updateActiveTimer,
    cancelTimer,
    reconcileTimerWithIdb,
    buildBackupJson,
    markBackupCompleted,
    exportJson,
    importJson,
    clearCompletedTasks,
    resurfacedNotice,
    checkDueLaterItems,
  };
}
