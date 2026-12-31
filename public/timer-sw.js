/* FiveMin timer notification handler imported into vite-plugin-pwa's generated sw.js
 * via workbox.importScripts. Lifecycle (install/activate/skipWaiting/clients.claim)
 * is managed exclusively by vite-plugin-pwa.
 */
(() => {
  const TIMER_DB_NAME = 'fivemin-timer';
  const TIMER_DB_VERSION = 1;
  const TIMER_STORE_NAME = 'state';
  const TIMER_RECORD_KEY = 'active';
  const TIMER_NOTIFICATION_TAG = 'fivemin-timer';
  const TIMER_CHANNEL_NAME = 'fivemin-timer-channel';

  function getAppBaseUrl() {
    if (self.registration && typeof self.registration.scope === 'string' && self.registration.scope) {
      return self.registration.scope;
    }
    return new URL('./', self.location.href).href;
  }

  function getIconUrl() {
    return new URL('pwa-192x192.png', getAppBaseUrl()).href;
  }

  function openTimerDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(TIMER_DB_NAME, TIMER_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(TIMER_STORE_NAME)) {
          db.createObjectStore(TIMER_STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function readActiveTimerRecord() {
    try {
      const db = await openTimerDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(TIMER_STORE_NAME, 'readonly');
        const store = tx.objectStore(TIMER_STORE_NAME);
        const req = store.get(TIMER_RECORD_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
        tx.onerror = () => db.close();
      });
    } catch {
      return null;
    }
  }

  async function writeActiveTimerRecord(record) {
    try {
      const db = await openTimerDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(TIMER_STORE_NAME, 'readwrite');
        const store = tx.objectStore(TIMER_STORE_NAME);
        store.put(record, TIMER_RECORD_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      });
    } catch {
      // Ignore IDB write failures inside SW
    }
  }

  function formatClockMmSs(totalSeconds) {
    const clamped = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(clamped / 3600);
    const mins = Math.floor((clamped % 3600) / 60);
    const secs = clamped % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function formatStartClockTime(ms) {
    const safeMs = typeof ms === 'number' && Number.isFinite(ms) ? ms : Date.now();
    try {
      return new Date(safeMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  function truncateTaskTitle(title, maxLen = 34) {
    if (typeof title !== 'string') return '';
    const trimmed = title.trim();
    if (!trimmed) return '';
    if (trimmed.length <= maxLen) return trimmed;
    return `${trimmed.slice(0, maxLen - 1).trimEnd()}…`;
  }

  async function showNotificationForRecord(record) {
    const categoryLabel = record.category === 'pleasure' ? 'Pleasure' : 'Accomplishment';
    const shortTask = truncateTaskTitle(record.taskTitle);
    const startClockMs =
      typeof record.startClockMs === 'number' && Number.isFinite(record.startClockMs)
        ? record.startClockMs
        : typeof record.startedAtMs === 'number' && Number.isFinite(record.startedAtMs)
        ? record.startedAtMs
        : record.updatedAt || Date.now();
    const startTimeStr = formatStartClockTime(startClockMs);
    const iconUrl =
      typeof record.icon === 'string' && record.icon.trim() ? record.icon : getIconUrl();
    const badgeUrl =
      typeof record.badge === 'string' && record.badge.trim() ? record.badge : undefined;

    let title;
    let options;

    if (record.isRunning) {
      title = shortTask ? `${categoryLabel} running · ${shortTask}` : `${categoryLabel} running`;
      options = {
        body: startTimeStr ? `Started at ${startTimeStr}` : 'Timer running',
        tag: TIMER_NOTIFICATION_TAG,
        renotify: false,
        requireInteraction: true,
        icon: iconUrl,
        ...(badgeUrl ? { badge: badgeUrl } : {}),
        data: { url: getAppBaseUrl() },
        actions: [
          { action: 'pause', title: 'Pause' },
          { action: 'finish', title: 'Finish' },
        ],
      };
    } else {
      const pausedSeconds = Math.floor(Math.max(0, Number(record.accumulatedMs) || 0) / 1000);
      const pausedClock = formatClockMmSs(pausedSeconds);
      title = `${categoryLabel} paused`;
      options = {
        body: startTimeStr
          ? `Paused at ${pausedClock} · Started ${startTimeStr}`
          : `Paused at ${pausedClock}`,
        tag: TIMER_NOTIFICATION_TAG,
        renotify: false,
        requireInteraction: true,
        icon: iconUrl,
        ...(badgeUrl ? { badge: badgeUrl } : {}),
        data: { url: getAppBaseUrl() },
        actions: [
          { action: 'resume', title: 'Resume' },
          { action: 'finish', title: 'Finish' },
        ],
      };
    }

    try {
      await self.registration.showNotification(title, options);
    } catch (err) {
      if (err instanceof TypeError && options.actions) {
        const fallbackOptions = { ...options };
        delete fallbackOptions.actions;
        await self.registration.showNotification(title, fallbackOptions);
      }
    }
  }

  function broadcastActionToApp(message) {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel(TIMER_CHANNEL_NAME);
        channel.postMessage(message);
        channel.close();
      }
    } catch {
      // Ignore if BroadcastChannel is unavailable
    }
  }

  self.addEventListener('notificationclick', (event) => {
    event.notification.close();

    const rawAction = event.action || '';
    const action =
      rawAction === 'pause' || rawAction === 'resume' || rawAction === 'finish'
        ? rawAction
        : 'open';

    event.waitUntil(
      (async () => {
        const appBaseUrl = getAppBaseUrl();
        const allClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });

        const matchingClients = allClients.filter((client) => {
          try {
            return typeof client.url === 'string' && client.url.startsWith(appBaseUrl);
          } catch {
            return false;
          }
        });

        const targetClient =
          matchingClients.find((c) => c.focused) ||
          matchingClients.find((c) => c.visibilityState === 'visible') ||
          matchingClients[0] ||
          null;

        if (targetClient) {
          const payload = {
            type: 'FIVEMIN_TIMER_ACTION',
            action,
            eventId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          };

          if (action === 'finish' || action === 'open') {
            try {
              await targetClient.focus();
            } catch {
              // Focus may fail in some browsers; still send action message
            }
          }

          try {
            targetClient.postMessage(payload);
          } catch {
            // Fallback to BroadcastChannel below
          }
          broadcastActionToApp(payload);
          return;
        }

        // No open app window: read/update state in IndexedDB directly
        const record = await readActiveTimerRecord();
        const now = Date.now();

        if (action === 'pause') {
          if (record && record.isRunning) {
            const runningDelta =
              typeof record.startedAtMs === 'number' ? Math.max(0, now - record.startedAtMs) : 0;
            const updated = {
              ...record,
              accumulatedMs: Math.max(0, Number(record.accumulatedMs) || 0) + runningDelta,
              isRunning: false,
              startedAtMs: null,
              updatedAt: now,
            };
            delete updated.pendingAction;
            await writeActiveTimerRecord(updated);
            await showNotificationForRecord(updated);
          } else if (record) {
            await showNotificationForRecord(record);
          }
          return;
        }

        if (action === 'resume') {
          if (record && !record.isRunning) {
            const updated = {
              ...record,
              isRunning: true,
              startedAtMs: now,
              updatedAt: now,
            };
            delete updated.pendingAction;
            await writeActiveTimerRecord(updated);
            await showNotificationForRecord(updated);
          } else if (record) {
            await showNotificationForRecord(record);
          }
          return;
        }

        if (action === 'finish') {
          if (record) {
            const runningDelta =
              record.isRunning && typeof record.startedAtMs === 'number'
                ? Math.max(0, now - record.startedAtMs)
                : 0;
            const updated = {
              ...record,
              accumulatedMs: Math.max(0, Number(record.accumulatedMs) || 0) + runningDelta,
              isRunning: false,
              startedAtMs: null,
              pendingAction: 'finish',
              updatedAt: now,
            };
            await writeActiveTimerRecord(updated);
          }
          try {
            await self.clients.openWindow(appBaseUrl);
          } catch {
            // Ignore openWindow failure
          }
          return;
        }

        // Body tap with no open window: open the app
        try {
          await self.clients.openWindow(appBaseUrl);
        } catch {
          // Ignore openWindow failure
        }
      })()
    );
  });
})();
