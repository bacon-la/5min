/**
 * Local-timezone date utilities using YYYY-MM-DD keys so daily checkmarks
 * never shift across UTC boundaries.
 */

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayKey(): string {
  return toDateKey(new Date());
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(dateKey: string, delta: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}

export function formatReadableDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatFullDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatMonthYear(year: number, monthIndex: number): string {
  const d = new Date(year, monthIndex, 1, 12, 0, 0);
  return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function daysBetweenIsoAndNow(iso: string): number {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 0;
  return Math.floor((Date.now() - then) / (1000 * 60 * 60 * 24));
}

export interface CalendarCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

/**
 * Generates a 35- or 42-day grid (Sun–Sat) for the given month.
 */
export function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const todayKey = getTodayKey();
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0);
  const startDayOfWeek = firstOfMonth.getDay(); // 0 = Sun
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = startDayOfWeek + daysInMonth > 35 ? 42 : 35;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const dayOffset = i - startDayOfWeek;
    const cellDate = new Date(year, monthIndex, 1 + dayOffset, 12, 0, 0);
    const key = toDateKey(cellDate);
    cells.push({
      dateKey: key,
      dayNumber: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex,
      isToday: key === todayKey,
    });
  }
  return cells;
}

/**
 * Returns the Monday dateKey for the ISO week containing dateKey.
 */
export function getWeekStartKey(dateKey: string): string {
  const d = parseDateKey(dateKey);
  const day = d.getDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return toDateKey(d);
}

export function formatShortWeekLabel(weekStartKey: string): string {
  const d = parseDateKey(weekStartKey);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatShortDayLabel(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });
}

export function formatElapsedClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Formats a local YYYY-MM-DD date relative to today's local date (never UTC):
 * Today, Yesterday, Xd ago (2–13 days), or Mon D (e.g., Dec 12).
 */
export function formatRelativeLocalDate(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '';
  const today = parseDateKey(getTodayKey());
  const target = parseDateKey(dateKey);
  const diffDays = Math.round((today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays >= 2 && diffDays <= 13) return `${diffDays}d ago`;
  return formatShortWeekLabel(dateKey);
}

/**
 * Formats an ISO timestamp into a compact relative label in local time
 * (e.g., "Just now", "12m ago", "3h ago", "Yesterday", "4d ago", or "Dec 12").
 */
export function formatRelativeTimestamp(iso: string | null | undefined, fallback = 'Never'): string {
  if (!iso) return fallback;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return fallback;
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60_000) return 'Just now';
  if (diffMs < 60 * 60_000) return `${Math.floor(diffMs / 60_000)}m ago`;
  if (diffMs < 24 * 60 * 60_000 && toDateKey(date) === getTodayKey()) {
    return `${Math.floor(diffMs / (60 * 60_000))}h ago`;
  }
  return formatRelativeLocalDate(toDateKey(date));
}

/**
 * Formats cumulative logged minutes as "Xm logged" under 60m, or "Xh Ym logged" at 60m+.
 */
export function formatLoggedDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 60) return `${mins}m logged`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h}h ${rem}m logged` : `${h}h logged`;
}

/**
 * Formats a duration in compact form: "20m", "1h", "1h 10m".
 */
export function formatCompactDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

/**
 * Formats a Date into local 12-hour time like "2:15 PM".
 */
export function formatLocal12HourTime(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Returns local HH:MM (24-hour) string for the given Date (defaults to now).
 */
export function getCurrentLocalTimeHHMM(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Extracts local HH:MM from an ISO timestamp string, or '' if missing/invalid.
 */
export function isoToLocalTimeHHMM(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return getCurrentLocalTimeHHMM(d);
}

/**
 * Computes local HH:MM start time for an activity finishing at `referenceMs`
 * with duration `durationMinutes` (i.e. referenceMs - durationMinutes * 60_000).
 * - Returns '' (No time) when durationMinutes is missing or <= 0.
 * - Clamps to '00:00' if subtracting duration crosses midnight into the previous local day
 *   so tapping a duration pill never silently shifts the log to yesterday.
 */
export function computeAutoStartTime(
  referenceMs: number,
  durationMinutes: number | null | undefined
): string {
  if (
    !Number.isFinite(referenceMs) ||
    typeof durationMinutes !== 'number' ||
    !Number.isFinite(durationMinutes) ||
    durationMinutes <= 0
  ) {
    return '';
  }
  const refDate = new Date(referenceMs);
  if (Number.isNaN(refDate.getTime())) return '';
  const startOfLocalDayMs = new Date(
    refDate.getFullYear(),
    refDate.getMonth(),
    refDate.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const startMs = referenceMs - durationMinutes * 60_000;
  if (startMs < startOfLocalDayMs) {
    return '00:00';
  }
  return getCurrentLocalTimeHHMM(new Date(startMs));
}

/**
 * Formats a local HH:MM string (e.g., "09:15" or "14:30") into "9:15 AM" / "2:30 PM".
 */
export function formatHHMMTo12Hour(timeHHMM: string): string {
  const match = /^(\d{2}):(\d{2})$/.exec(timeHHMM.trim());
  if (!match) return '';
  const h24 = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h24) || !Number.isFinite(m) || h24 < 0 || h24 > 23 || m < 0 || m > 59) {
    return '';
  }
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * Combines a local YYYY-MM-DD date key and local HH:MM time into an ISO timestamp string
 * using local date math (never UTC string parsing). Returns null when timeHHMM is blank/invalid.
 */
export function combineLocalDateAndTime(dateKey: string, timeHHMM: string): string | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeHHMM.trim());
  if (!dateMatch || !timeMatch) return null;
  const y = Number(dateMatch[1]);
  const m = Number(dateMatch[2]);
  const d = Number(dateMatch[3]);
  const hh = Number(timeMatch[1]);
  const mm = Number(timeMatch[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  const combined = new Date(y, m - 1, d, hh, mm, 0, 0);
  if (Number.isNaN(combined.getTime())) return null;
  return combined.toISOString();
}

/**
 * Derives a session's local start Date when an actual time of day is available:
 * 1. Explicit `startedAt === null` -> explicitly untimed (returns null immediately).
 * 2. Explicit `startedAt` ISO string (timer sessions or user-chosen start time).
 * 3. Legacy fallback to `createdAt - duration` when `createdAt` falls on the same local `date`
 *    and is not a midnight placeholder (00:00:00.000).
 * Returns null for backdated or untimed manual entries.
 */
export function getLogStartDate(log: {
  date: string;
  minutes: number;
  startedAt?: string | null;
  createdAt?: string;
}): Date | null {
  if (log.startedAt === null) {
    return null;
  }
  if (typeof log.startedAt === 'string' && log.startedAt.trim()) {
    const start = new Date(log.startedAt);
    if (!Number.isNaN(start.getTime())) {
      return start;
    }
  }
  if (log.createdAt) {
    const end = new Date(log.createdAt);
    if (!Number.isNaN(end.getTime())) {
      const isMidnightPlaceholder =
        end.getHours() === 0 &&
        end.getMinutes() === 0 &&
        end.getSeconds() === 0 &&
        end.getMilliseconds() === 0;
      if (!isMidnightPlaceholder && toDateKey(end) === log.date) {
        return new Date(end.getTime() - Math.max(0, log.minutes) * 60_000);
      }
    }
  }
  return null;
}
