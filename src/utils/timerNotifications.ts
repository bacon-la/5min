import { ActiveTimer, Category } from '../types';
import { formatElapsedClock } from './dates';

export const TIMER_NOTIFICATION_TAG = 'fivemin-timer';
export const TIMER_NOTIFICATIONS_PREF_KEY = 'fivemin_timer_notifications_enabled';
export const TIMER_SW_CHANNEL_NAME = 'fivemin-timer-channel';

const TIMER_DB_NAME = 'fivemin-timer';
const TIMER_DB_VERSION = 1;
const TIMER_STORE_NAME = 'state';
const TIMER_RECORD_KEY = 'active';

export type TimerSwAction = 'pause' | 'resume' | 'finish' | 'open';

export interface TimerSwActionMessage {
  type: 'FIVEMIN_TIMER_ACTION';
  action: TimerSwAction;
  eventId?: string;
}

export interface TimerNotificationRecord {
  startedAtMs: number | null;
  accumulatedMs: number;
  isRunning: boolean;
  category: Category;
  taskTitle?: string;
  startClockMs: number;
  updatedAt: number;
  pendingAction?: 'finish';
}

let cachedRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function isTimerNotificationsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'Notification' in window
  );
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isTimerNotificationsSupported()) return 'unsupported';
  try {
    return Notification.permission;
  } catch {
    return 'unsupported';
  }
}

export function getTimerNotificationsEnabled(): boolean {
  try {
    return localStorage.getItem(TIMER_NOTIFICATIONS_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setTimerNotificationsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(TIMER_NOTIFICATIONS_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage failure
  }
}

export function computeTimerElapsedMs(
  timer: Pick<
    ActiveTimer,
    'startedAtMs' | 'accumulatedMs' | 'isRunning' | 'segmentStartedAtMs' | 'accumulatedSeconds' | 'isPaused'
  >,
  nowMs = Date.now()
): number {
  const isRunning =
    typeof timer.isRunning === 'boolean' ? timer.isRunning : !timer.isPaused;
  const accumulatedMs =
    typeof timer.accumulatedMs === 'number' && Number.isFinite(timer.accumulatedMs)
      ? Math.max(0, timer.accumulatedMs)
      : Math.max(0, Math.round((timer.accumulatedSeconds || 0) * 1000));
  const startedAtMs =
    isRunning
      ? typeof timer.startedAtMs === 'number' && Number.isFinite(timer.startedAtMs)
        ? timer.startedAtMs
        : timer.segmentStartedAtMs
      : null;

  return accumulatedMs + (isRunning && startedAtMs !== null ? Math.max(0, nowMs - startedAtMs) : 0);
}

export function computeTimerElapsedSeconds(
  timer: Pick<
    ActiveTimer,
    'startedAtMs' | 'accumulatedMs' | 'isRunning' | 'segmentStartedAtMs' | 'accumulatedSeconds' | 'isPaused'
  >,
  nowMs = Date.now()
): number {
  return Math.floor(computeTimerElapsedMs(timer, nowMs) / 1000);
}

/**
 * Compact header clock: "4:12" under 1 hour, "1:05:20" at 1 hour+.
 */
export function formatCompactHeaderClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    const mm = String(mins).padStart(2, '0');
    return `${hrs}:${mm}:${ss}`;
  }
  return `${mins}:${ss}`;
}

export function toNotificationRecord(
  timer: ActiveTimer,
  resolvedTaskTitle?: string
): TimerNotificationRecord {
  const isRunning =
    typeof timer.isRunning === 'boolean' ? timer.isRunning : !timer.isPaused;
  const accumulatedMs =
    typeof timer.accumulatedMs === 'number' && Number.isFinite(timer.accumulatedMs)
      ? Math.max(0, timer.accumulatedMs)
      : Math.max(0, Math.round((timer.accumulatedSeconds || 0) * 1000));
  const startedAtMs = isRunning
    ? typeof timer.startedAtMs === 'number' && Number.isFinite(timer.startedAtMs)
      ? timer.startedAtMs
      : timer.segmentStartedAtMs
    : null;
  const parsedStartedAt = timer.startedAt ? Date.parse(timer.startedAt) : Number.NaN;
  const startClockMs =
    typeof timer.startClockMs === 'number' && Number.isFinite(timer.startClockMs)
      ? timer.startClockMs
      : !Number.isNaN(parsedStartedAt)
      ? parsedStartedAt
      : timer.segmentStartedAtMs;
  const taskTitle = resolvedTaskTitle?.trim() || timer.title?.trim() || undefined;
  const updatedAt =
    typeof timer.updatedAt === 'number' && Number.isFinite(timer.updatedAt)
      ? timer.updatedAt
      : Date.now();

  return {
    startedAtMs,
    accumulatedMs,
    isRunning,
    category: timer.category,
    taskTitle,
    startClockMs,
    updatedAt,
  };
}

function openTimerDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(TIMER_DB_NAME, TIMER_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(TIMER_STORE_NAME)) {
          db.createObjectStore(TIMER_STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function readActiveTimerFromIdb(): Promise<TimerNotificationRecord | null> {
  const db = await openTimerDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(TIMER_STORE_NAME, 'readonly');
      const store = tx.objectStore(TIMER_STORE_NAME);
      const req = store.get(TIMER_RECORD_KEY);
      req.onsuccess = () => {
        const raw = req.result as Partial<TimerNotificationRecord> | undefined;
        if (
          raw &&
          (raw.category === 'accomplishment' || raw.category === 'pleasure') &&
          typeof raw.accumulatedMs === 'number' &&
          typeof raw.isRunning === 'boolean'
        ) {
          resolve({
            startedAtMs: typeof raw.startedAtMs === 'number' ? raw.startedAtMs : null,
            accumulatedMs: Math.max(0, raw.accumulatedMs),
            isRunning: raw.isRunning,
            category: raw.category,
            taskTitle: typeof raw.taskTitle === 'string' && raw.taskTitle.trim() ? raw.taskTitle.trim() : undefined,
            startClockMs:
              typeof raw.startClockMs === 'number' && Number.isFinite(raw.startClockMs)
                ? raw.startClockMs
                : typeof raw.startedAtMs === 'number'
                ? raw.startedAtMs
                : typeof raw.updatedAt === 'number'
                ? raw.updatedAt
                : Date.now(),
            updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
            pendingAction: raw.pendingAction === 'finish' ? 'finish' : undefined,
          });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function writeActiveTimerToIdb(record: TimerNotificationRecord): Promise<void> {
  const db = await openTimerDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(TIMER_STORE_NAME, 'readwrite');
      const store = tx.objectStore(TIMER_STORE_NAME);
      store.put(record, TIMER_RECORD_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearActiveTimerFromIdb(): Promise<void> {
  const db = await openTimerDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(TIMER_STORE_NAME, 'readwrite');
      const store = tx.objectStore(TIMER_STORE_NAME);
      store.delete(TIMER_RECORD_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function getTimerSwUrlAndScope(): { swUrl: string; scope: string } {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return {
    swUrl: `${normalizedBase}timer-sw.js`,
    scope: `${normalizedBase}timer-notifications/`,
  };
}

function waitForActiveWorker(reg: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  if (reg.active) return Promise.resolve(reg);
  const sw = reg.installing || reg.waiting;
  if (!sw) return Promise.resolve(reg);
  return new Promise((resolve) => {
    const done = () => {
      sw.removeEventListener('statechange', onStateChange);
      resolve(reg);
    };
    const onStateChange = () => {
      if (sw.state === 'activated' || sw.state === 'redundant') {
        done();
      }
    };
    sw.addEventListener('statechange', onStateChange);
    window.setTimeout(done, 2500);
  });
}

export function registerTimerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isTimerNotificationsSupported()) return Promise.resolve(null);
  if (cachedRegistrationPromise) return cachedRegistrationPromise;

  cachedRegistrationPromise = (async () => {
    try {
      const { swUrl, scope } = getTimerSwUrlAndScope();
      const reg = await navigator.serviceWorker.register(swUrl, { scope });
      return await waitForActiveWorker(reg);
    } catch {
      cachedRegistrationPromise = null;
      return null;
    }
  })();

  return cachedRegistrationPromise;
}

async function getExistingTimerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!isTimerNotificationsSupported()) return null;
  try {
    const { scope } = getTimerSwUrlAndScope();
    const absoluteScope = new URL(scope, window.location.origin).href;
    const existing = await navigator.serviceWorker.getRegistration(absoluteScope);
    if (existing) {
      return await waitForActiveWorker(existing);
    }
    return await registerTimerServiceWorker();
  } catch {
    return null;
  }
}

function truncateTaskTitle(title?: string, maxLen = 34): string {
  if (!title) return '';
  const trimmed = title.trim();
  if (!trimmed) return '';
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1).trimEnd()}…`;
}

function formatStartClockTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

function getAppIconUrl(): string {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return new URL(`${normalizedBase}pwa-192x192.png`, window.location.origin).href;
}

interface NotificationActionOption {
  action: string;
  title: string;
}

interface ExtendedNotificationOptions extends NotificationOptions {
  renotify?: boolean;
  actions?: NotificationActionOption[];
}

export async function showOrUpdateTimerNotification(
  record: TimerNotificationRecord
): Promise<boolean> {
  if (!isTimerNotificationsSupported()) return false;
  if (getNotificationPermission() !== 'granted') return false;

  try {
    const reg = await getExistingTimerRegistration();
    if (!reg || !reg.active) return false;

    const categoryLabel = record.category === 'pleasure' ? 'Pleasure' : 'Accomplishment';
    const shortTask = truncateTaskTitle(record.taskTitle);
    const startTimeStr = formatStartClockTime(record.startClockMs);
    const iconUrl = getAppIconUrl();

    let title: string;
    let body: string;
    let actions: NotificationActionOption[];

    if (record.isRunning) {
      title = shortTask
        ? `${categoryLabel} running · ${shortTask}`
        : `${categoryLabel} running`;
      body = startTimeStr ? `Started at ${startTimeStr}` : 'Timer running';
      actions = [
        { action: 'pause', title: 'Pause' },
        { action: 'finish', title: 'Finish' },
      ];
    } else {
      const pausedClock = formatElapsedClock(Math.floor(record.accumulatedMs / 1000));
      title = `${categoryLabel} paused`;
      body = startTimeStr
        ? `Paused at ${pausedClock} · Started ${startTimeStr}`
        : `Paused at ${pausedClock}`;
      actions = [
        { action: 'resume', title: 'Resume' },
        { action: 'finish', title: 'Finish' },
      ];
    }

    const options: ExtendedNotificationOptions = {
      body,
      tag: TIMER_NOTIFICATION_TAG,
      renotify: false,
      silent: true,
      requireInteraction: true,
      icon: iconUrl,
      badge: iconUrl,
      data: { url: new URL(import.meta.env.BASE_URL || '/', window.location.origin).href },
      actions,
    };

    await reg.showNotification(title, options);
    return true;
  } catch {
    return false;
  }
}

export async function clearTimerNotification(): Promise<void> {
  if (!isTimerNotificationsSupported()) return;
  try {
    const { scope } = getTimerSwUrlAndScope();
    const absoluteScope = new URL(scope, window.location.origin).href;
    const reg = await navigator.serviceWorker.getRegistration(absoluteScope);
    if (!reg) return;
    const notifications = await reg.getNotifications({ tag: TIMER_NOTIFICATION_TAG });
    for (const n of notifications) {
      n.close();
    }
  } catch {
    // Ignore notification close failures
  }
}
