import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActiveTimer,
  ActivityLog,
  AppData,
  Category,
  Difficulty,
  FIVE_MINUTE_THRESHOLD,
  ListItem,
  MoodScore,
} from '../types';
import { daysBetweenIsoAndNow, getTodayKey } from '../utils/dates';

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
      { id: 'task_starter_1', title: 'Clear kitchen counter or wash dishes', difficulty: 2, createdAt: now },
      { id: 'task_starter_2', title: 'Reply to one waiting message or email', difficulty: 3, createdAt: now },
      { id: 'task_starter_3', title: 'Step outside for a brief walk', difficulty: 2, createdAt: now },
      { id: 'task_starter_4', title: 'Tidy desk or sort one pile of clutter', difficulty: 3, createdAt: now },
    ],
    pleasureItems: [
      { id: 'fun_starter_1', title: 'Make a warm cup of tea or coffee', difficulty: 1, createdAt: now },
      { id: 'fun_starter_2', title: 'Listen to a favorite album with eyes closed', difficulty: 1, createdAt: now },
      { id: 'fun_starter_3', title: 'Read a chapter of a good book', difficulty: 2, createdAt: now },
      { id: 'fun_starter_4', title: 'Stretch gently or sit in sunlight', difficulty: 1, createdAt: now },
    ],
    logs: [],
    moods: {},
    backup: {
      lastExportAt: null,
      logsSinceExport: 0,
    },
    settings: {
      showMoodOnCalendar: true,
      timerSoundEnabled: true,
    },
  };
}

function clamp1To5(val: unknown, fallback: 1 | 2 | 3 | 4 | 5 = 3): 1 | 2 | 3 | 4 | 5 {
  const n = Math.round(Number(val));
  if (n >= 1 && n <= 5) return n as 1 | 2 | 3 | 4 | 5;
  return fallback;
}

function sanitizeImportedData(raw: unknown): AppData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const sanitizeList = (arr: unknown, prefix: string): ListItem[] => {
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item) => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id : createId(prefix),
        title: typeof item.title === 'string' ? item.title.trim().slice(0, 140) : '',
        difficulty: clamp1To5(item.difficulty, 3),
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      }))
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
        const minutes = Math.max(1, Math.min(1440, Math.round(Number(item.minutes) || 0)));
        return {
          id: typeof item.id === 'string' && item.id.trim() ? item.id : createId('log'),
          date,
          category,
          title: typeof item.title === 'string' ? item.title.trim().slice(0, 140) : 'Activity',
          minutes,
          difficulty: clamp1To5(item.difficulty, 3),
          sourceItemId: typeof item.sourceItemId === 'string' ? item.sourceItemId : undefined,
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        };
      })
      .filter((item) => item.title.length > 0);
  };

  const sanitizeMoods = (m: unknown): Record<string, MoodScore> => {
    if (!m || typeof m !== 'object') return {};
    const out: Record<string, MoodScore> = {};
    for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
        const n = Math.round(Number(v));
        if (n >= 1 && n <= 5) {
          out[k] = n as MoodScore;
        }
      }
    }
    return out;
  };

  const hasExpectedShape =
    Array.isArray(obj.tasks) ||
    Array.isArray(obj.pleasureItems) ||
    Array.isArray(obj.logs) ||
    (obj.moods && typeof obj.moods === 'object');

  if (!hasExpectedShape) return null;

  const backupRaw = (obj.backup && typeof obj.backup === 'object'
    ? obj.backup
    : {}) as Record<string, unknown>;
  const settingsRaw = (obj.settings && typeof obj.settings === 'object'
    ? obj.settings
    : {}) as Record<string, unknown>;

  return {
    version: 1,
    tasks: sanitizeList(obj.tasks, 'task'),
    pleasureItems: sanitizeList(obj.pleasureItems, 'fun'),
    logs: sanitizeLogs(obj.logs),
    moods: sanitizeMoods(obj.moods),
    backup: {
      lastExportAt: typeof backupRaw.lastExportAt === 'string' ? backupRaw.lastExportAt : null,
      logsSinceExport: Math.max(0, Math.round(Number(backupRaw.logsSinceExport) || 0)),
    },
    settings: {
      showMoodOnCalendar:
        typeof settingsRaw.showMoodOnCalendar === 'boolean' ? settingsRaw.showMoodOnCalendar : true,
      timerSoundEnabled:
        typeof settingsRaw.timerSoundEnabled === 'boolean' ? settingsRaw.timerSoundEnabled : true,
    },
  };
}

function loadInitialData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialData();
    const parsed = JSON.parse(raw);
    return sanitizeImportedData(parsed) ?? createInitialData();
  } catch {
    return createInitialData();
  }
}

function loadInitialTimer(): ActiveTimer | null {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveTimer;
    if (!parsed || typeof parsed.title !== 'string') return null;
    return parsed;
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
}

export function useAppStore() {
  const [data, setData] = useState<AppData>(loadInitialData);
  const [activeTimer, setActiveTimer] = useState<ActiveTimer | null>(loadInitialTimer);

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
        };
      }
      return map[dateKey];
    };

    for (const [dateKey, mood] of Object.entries(data.moods)) {
      const s = ensureDay(dateKey);
      s.mood = mood;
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
      s.hasAccomplishmentCheck = s.accomplishmentMinutes >= FIVE_MINUTE_THRESHOLD;
      s.hasPleasureCheck = s.pleasureMinutes >= FIVE_MINUTE_THRESHOLD;
      s.logs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    return map;
  }, [data.logs, data.moods]);

  // Backup urgency calculation: 3+ new logs OR 3+ days since last JSON export
  const backupStatus = useMemo(() => {
    const { lastExportAt, logsSinceExport } = data.backup;
    let daysSinceExport: number | null = null;
    if (lastExportAt) {
      daysSinceExport = daysBetweenIsoAndNow(lastExportAt);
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
      lastExportAt,
      logsSinceExport,
      daysSinceExport,
      dueByCount,
      dueByDays,
      needsBackup,
    };
  }, [data.backup, data.logs]);

  // CRUD: Lists
  const addListItem = useCallback((category: Category, title: string, difficulty: Difficulty) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const newItem: ListItem = {
      id: createId(category === 'accomplishment' ? 'task' : 'fun'),
      title: trimmed,
      difficulty,
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      tasks: category === 'accomplishment' ? [newItem, ...prev.tasks] : prev.tasks,
      pleasureItems: category === 'pleasure' ? [newItem, ...prev.pleasureItems] : prev.pleasureItems,
    }));
  }, []);

  const updateListItem = useCallback(
    (category: Category, id: string, updates: { title: string; difficulty: Difficulty }) => {
      const trimmed = updates.title.trim();
      if (!trimmed) return;
      setData((prev) => ({
        ...prev,
        tasks:
          category === 'accomplishment'
            ? prev.tasks.map((t) => (t.id === id ? { ...t, title: trimmed, difficulty: updates.difficulty } : t))
            : prev.tasks,
        pleasureItems:
          category === 'pleasure'
            ? prev.pleasureItems.map((p) =>
                p.id === id ? { ...p, title: trimmed, difficulty: updates.difficulty } : p
              )
            : prev.pleasureItems,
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
      sourceItemId?: string;
    }) => {
      const cleanTitle = input.title.trim() || (input.category === 'accomplishment' ? 'Task' : 'Pleasure Activity');
      const cleanMinutes = Math.max(1, Math.min(1440, Math.round(input.minutes)));
      const newLog: ActivityLog = {
        id: createId('log'),
        date: input.date || getTodayKey(),
        category: input.category,
        title: cleanTitle,
        minutes: cleanMinutes,
        difficulty: input.difficulty,
        sourceItemId: input.sourceItemId,
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({
        ...prev,
        logs: [newLog, ...prev.logs],
        backup: {
          ...prev.backup,
          logsSinceExport: prev.backup.logsSinceExport + 1,
        },
      }));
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

  // Daily Mood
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

  // Settings
  const updateSettings = useCallback((patch: Partial<AppData['settings']>) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  // Timer actions
  const startTimer = useCallback(
    (input: { category: Category; title: string; difficulty: Difficulty; sourceItemId?: string }) => {
      setActiveTimer({
        category: input.category,
        title: input.title,
        difficulty: input.difficulty,
        sourceItemId: input.sourceItemId,
        segmentStartedAtMs: Date.now(),
        accumulatedSeconds: 0,
        isPaused: false,
        fiveMinAlerted: false,
      });
    },
    []
  );

  const togglePauseTimer = useCallback(() => {
    setActiveTimer((prev) => {
      if (!prev) return null;
      if (prev.isPaused) {
        return {
          ...prev,
          isPaused: false,
          segmentStartedAtMs: Date.now(),
        };
      }
      const elapsedSegment = Math.max(0, (Date.now() - prev.segmentStartedAtMs) / 1000);
      return {
        ...prev,
        isPaused: true,
        accumulatedSeconds: prev.accumulatedSeconds + elapsedSegment,
      };
    });
  }, []);

  const updateActiveTimer = useCallback((patch: Partial<ActiveTimer>) => {
    setActiveTimer((prev) => (prev ? { ...prev, ...patch } : null));
  }, []);

  const cancelTimer = useCallback(() => {
    setActiveTimer(null);
  }, []);

  // Export & Import JSON
  const exportJson = useCallback(() => {
    const exportedAt = new Date().toISOString();
    const payload: AppData = {
      ...data,
      backup: {
        lastExportAt: exportedAt,
        logsSinceExport: 0,
      },
    };
    const jsonString = JSON.stringify(payload, null, 2);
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

    setData((prev) => ({
      ...prev,
      backup: {
        lastExportAt: exportedAt,
        logsSinceExport: 0,
      },
    }));

    return filename;
  }, [data]);

  const importJson = useCallback(
    (jsonText: string, mode: 'replace' | 'merge'): { ok: true; summary: string } | { ok: false; error: string } => {
      try {
        const parsed = JSON.parse(jsonText);
        const cleaned = sanitizeImportedData(parsed);
        if (!cleaned) {
          return { ok: false, error: 'That file does not match the FiveMin JSON backup format.' };
        }

        if (mode === 'replace') {
          setData({
            ...cleaned,
            backup: {
              lastExportAt: cleaned.backup.lastExportAt ?? new Date().toISOString(),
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
          const mergeById = <T extends { id: string }>(existing: T[], incoming: T[]): T[] => {
            const seen = new Set(existing.map((i) => i.id));
            return [...existing, ...incoming.filter((i) => !seen.has(i.id))];
          };
          return {
            ...prev,
            tasks: mergeById(prev.tasks, cleaned.tasks),
            pleasureItems: mergeById(prev.pleasureItems, cleaned.pleasureItems),
            logs: mergeById(prev.logs, cleaned.logs),
            moods: { ...prev.moods, ...cleaned.moods },
            backup: {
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
    backupStatus,
    activeTimer,
    addListItem,
    updateListItem,
    deleteListItem,
    addLog,
    deleteLog,
    setDayMood,
    updateSettings,
    startTimer,
    togglePauseTimer,
    updateActiveTimer,
    cancelTimer,
    exportJson,
    importJson,
  };
}
