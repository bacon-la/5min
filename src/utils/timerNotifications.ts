import { ActiveTimer, Category } from '../types';
import { formatElapsedClock } from './dates';

export const TIMER_NOTIFICATION_TAG = 'fivemin-timer';
export const TIMER_NOTIFICATIONS_PREF_KEY = 'fivemin_timer_notifications_enabled';
export const TIMER_SW_CHANNEL_NAME = 'fivemin-timer-channel';

const TIMER_DB_NAME = 'fivemin-timer';
const TIMER_DB_VERSION = 1;
const TIMER_STORE_NAME = 'state';
const TIMER_RECORD_KEY = 'active';
const SW_ACTIVATION_TIMEOUT_MS = 5000;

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
  icon?: string;
  badge?: string;
}

export type TimerNotificationResult =
  | { ok: true }
  | { ok: false; error: string };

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

  const icon = getAppIconUrl();
  const badge = getNotificationBadgeDataUrl();

  return {
    startedAtMs,
    accumulatedMs,
    isRunning,
    category: timer.category,
    taskTitle,
    startClockMs,
    updatedAt,
    icon,
    ...(badge ? { badge } : {}),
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
            icon: typeof raw.icon === 'string' && raw.icon.trim() ? raw.icon : undefined,
            badge: typeof raw.badge === 'string' && raw.badge.trim() ? raw.badge : undefined,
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

function formatShortError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    const clean = err.message.replace(/\s+/g, ' ').trim();
    return clean.length > 90 ? `${clean.slice(0, 89)}…` : clean;
  }
  if (typeof err === 'string' && err.trim()) {
    const clean = err.replace(/\s+/g, ' ').trim();
    return clean.length > 90 ? `${clean.slice(0, 89)}…` : clean;
  }
  return fallback;
}

function waitForSwActivation(
  registration: ServiceWorkerRegistration | undefined,
  timeoutMs: number
): Promise<ServiceWorkerRegistration | null> {
  if (registration?.active) {
    return Promise.resolve(registration);
  }

  const pendingWorker = registration?.installing || registration?.waiting || null;

  return new Promise<ServiceWorkerRegistration | null>((resolve) => {
    let settled = false;
    const finish = (reg: ServiceWorkerRegistration | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timerId);
      if (pendingWorker) {
        pendingWorker.removeEventListener('statechange', onStateChange);
      }
      resolve(reg);
    };

    const onStateChange = () => {
      if (registration?.active) {
        finish(registration);
      } else if (pendingWorker && pendingWorker.state === 'redundant') {
        finish(null);
      }
    };

    const timerId = window.setTimeout(() => {
      finish(registration?.active ? registration : null);
    }, timeoutMs);

    if (pendingWorker) {
      pendingWorker.addEventListener('statechange', onStateChange);
    }

    navigator.serviceWorker.ready
      .then((readyReg) => {
        if (readyReg && readyReg.active) {
          finish(readyReg);
        }
      })
      .catch(() => {
        // Ignore ready rejection; statechange or timeout will settle
      });
  });
}

/**
 * Returns the active vite-plugin-pwa Service Worker registration in production.
 * In dev/preview (import.meta.env.DEV), returns null without registering a SW
 * to guarantee zero dev-mode reload loops.
 */
export async function getActiveSwRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (import.meta.env.DEV) {
    return null;
  }

  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  let registration =
    (await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)) ??
    (await navigator.serviceWorker.getRegistration());

  if (registration?.active) {
    return registration;
  }

  // If vite-plugin-pwa hasn't finished registering yet on initial load, give ready a brief chance
  if (!registration) {
    const readyEarly = await waitForSwActivation(undefined, 1500);
    if (readyEarly?.active) {
      return readyEarly;
    }
    registration =
      (await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)) ??
      (await navigator.serviceWorker.getRegistration());
  }

  // Fallback only if no registration exists at all (registers the same dist/sw.js)
  if (!registration) {
    const swUrl = new URL('sw.js', document.baseURI).href;
    registration = await navigator.serviceWorker.register(swUrl);
  }

  if (registration.active) {
    return registration;
  }

  const activated = await waitForSwActivation(registration, SW_ACTIVATION_TIMEOUT_MS);
  if (activated?.active) {
    return activated;
  }
  if (registration.active) {
    return registration;
  }

  return null;
}

export async function registerTimerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (import.meta.env.DEV) return null;
  if (!isTimerNotificationsSupported()) return null;
  try {
    return await getActiveSwRegistration();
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

let cachedBadgeDataUrl: string | null = null;

/**
 * Resolves the full-color 192x192 PNG app icon URL relative to document.baseURI
 * (safe for both root "/" and GitHub Pages "/5min/").
 */
export function getAppIconUrl(): string {
  if (typeof document !== 'undefined' && document.baseURI) {
    return new URL('pwa-192x192.png', document.baseURI).href;
  }
  const base = import.meta.env.BASE_URL || '/';
  return `${base.endsWith('/') ? base : `${base}/`}pwa-192x192.png`;
}

/**
 * Renders a 96x96 transparent monochrome PNG silhouette of the FiveMin mark
 * (two bold interlocking white circles on an alpha=0 transparent canvas) for
 * Android's status-bar notification badge so it never renders as a white square.
 */
export function getNotificationBadgeDataUrl(): string | undefined {
  if (cachedBadgeDataUrl) return cachedBadgeDataUrl;
  if (typeof document === 'undefined') return undefined;
  try {
    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Two interlocking FiveMin loops (left: Accomplishment, right: Pleasure)
    // Outer edges sit at x=11.25..84.75 and y=24.25..71.75 (>= 11px padding on all sides)
    ctx.beginPath();
    ctx.arc(35, 48, 20, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(61, 48, 20, 0, Math.PI * 2);
    ctx.stroke();

    const dataUrl = canvas.toDataURL('image/png');
    if (dataUrl && dataUrl.startsWith('data:image/png')) {
      cachedBadgeDataUrl = dataUrl;
      return cachedBadgeDataUrl;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

interface NotificationActionOption {
  action: string;
  title: string;
}

interface ExtendedNotificationOptions extends NotificationOptions {
  renotify?: boolean;
  actions?: NotificationActionOption[];
}

export async function showTimerNotification(
  record: TimerNotificationRecord
): Promise<TimerNotificationResult> {
  if (!isTimerNotificationsSupported()) {
    return { ok: false, error: 'Notifications unsupported in this browser' };
  }

  if (import.meta.env.DEV) {
    return { ok: false, error: 'Notifications disabled in dev preview' };
  }

  const permission = getNotificationPermission();
  if (permission === 'denied') {
    return { ok: false, error: 'Blocked in browser settings' };
  }
  if (permission !== 'granted') {
    return { ok: false, error: 'Permission not granted' };
  }

  let reg: ServiceWorkerRegistration | null;
  try {
    reg = await getActiveSwRegistration();
  } catch (err) {
    return {
      ok: false,
      error: formatShortError(err, 'Service Worker registration failed'),
    };
  }

  if (!reg) {
    return {
      ok: false,
      error: 'Service Worker did not activate',
    };
  }

  const categoryLabel = record.category === 'pleasure' ? 'Pleasure' : 'Accomplishment';
  const shortTask = truncateTaskTitle(record.taskTitle);
  const startTimeStr = formatStartClockTime(record.startClockMs);
  const iconUrl = record.icon || getAppIconUrl();
  const badgeUrl = record.badge || getNotificationBadgeDataUrl();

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
    requireInteraction: true,
    icon: iconUrl,
    ...(badgeUrl ? { badge: badgeUrl } : {}),
    data: { url: new URL('./', document.baseURI).href },
    actions,
  };

  try {
    await reg.showNotification(title, options);
    return { ok: true };
  } catch (err) {
    if (err instanceof TypeError) {
      try {
        const { actions: _omitted, ...fallbackOptions } = options;
        await reg.showNotification(title, fallbackOptions);
        return { ok: true };
      } catch (retryErr) {
        return {
          ok: false,
          error: formatShortError(retryErr, 'Could not display notification'),
        };
      }
    }
    return {
      ok: false,
      error: formatShortError(err, 'Could not display notification'),
    };
  }
}

export async function clearTimerNotification(): Promise<void> {
  if (import.meta.env.DEV) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg =
      (await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)) ??
      (await navigator.serviceWorker.getRegistration(document.baseURI)) ??
      (await navigator.serviceWorker.getRegistration());
    if (!reg) return;
    const notes = await reg.getNotifications({ tag: TIMER_NOTIFICATION_TAG });
    notes.forEach((n) => n.close());
  } catch {
    // Ignore notification close failures in restricted contexts/iframes
  }
}
