import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Clock, Copy, X } from 'lucide-react';
import { ActivityLog, Category, EnergyScore, MoodScore } from '../types';
import {
  addDays,
  formatCompactDuration,
  formatShortWeekLabel,
  getLogStartDate,
  getTodayKey,
  parseDateKey,
} from '../utils/dates';

const WEEKDAY_ARRIVAL_STORAGE_KEY = 'fivemin_weekday_arrival';
const DEFAULT_WEEKDAY_ARRIVAL = '14:30';
const LAUNCH_WINDOW_MINUTES = 90;
const LOGICAL_DAY_CUTOFF_MINUTES = 5 * 60; // 5:00 AM

interface WeeklyReportModalProps {
  open: boolean;
  onClose: () => void;
  logs: ActivityLog[];
  moods: Record<string, MoodScore>;
  energy: Record<string, EnergyScore>;
  sleepHours: Record<string, number>;
}

interface MetricSummary {
  avg: number | null;
  min: number | null;
  max: number | null;
  count: number;
  priorAvg: number | null;
  delta: number | null;
}

interface AggregatedActivity {
  key: string;
  title: string;
  totalMinutes: number;
  sessionCount: number;
  avgRating: number | null;
}

interface MoodSplitBucket {
  avg: number;
  count: number;
}

interface MoodSplitComparison {
  leftLabel: string;
  rightLabel: string;
  left: MoodSplitBucket;
  right: MoodSplitBucket;
}

interface TimelineDot {
  id: string;
  dateKey: string;
  dayLabel: string;
  category: Category;
  title: string;
  logicalMinutes: number;
  timeLabel: string;
  isFirst: boolean;
}

interface TimelineDayRow {
  dateKey: string;
  dayLabel: string;
  isWeekend: boolean;
  dots: TimelineDot[];
  firstStartMins: number | null;
  totalSessionsCount: number;
}

interface EarlyLateGroupStats {
  dayCount: number;
  avgSessions: number;
  avgMood: number | null;
  moodDays: number;
}

interface CompletedSubItemEntry {
  key: string;
  label: string;
  taskTitle: string;
  date: string;
  sortKey: string;
}

function readStoredWeekdayArrival(): string {
  try {
    const raw = window.localStorage.getItem(WEEKDAY_ARRIVAL_STORAGE_KEY);
    if (raw && /^\d{2}:\d{2}$/.test(raw)) {
      const [h, m] = raw.split(':').map(Number);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        return raw;
      }
    }
  } catch {
    // Ignore storage read failures
  }
  return DEFAULT_WEEKDAY_ARRIVAL;
}

function parseTimeToLogicalMinutes(hhmm: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
  const h = match ? Number(match[1]) : 14;
  const m = match ? Number(match[2]) : 30;
  const raw = h * 60 + m;
  return raw < LOGICAL_DAY_CUTOFF_MINUTES ? raw + 24 * 60 : raw;
}

function dateToLogicalMinutes(date: Date): number {
  const raw = date.getHours() * 60 + date.getMinutes();
  return raw < LOGICAL_DAY_CUTOFF_MINUTES ? raw + 24 * 60 : raw;
}

function formatShortClock(logicalMinutes: number): string {
  const wrapped = ((Math.round(logicalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  const suffix = h24 >= 12 ? 'p' : 'a';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}:${String(m).padStart(2, '0')}${suffix}`;
}

function formatFull12hClock(logicalMinutes: number): string {
  const wrapped = ((Math.round(logicalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function formatMinutesDelta(deltaMins: number | null): {
  text: string;
  tone: 'earlier' | 'later' | 'same' | 'none';
} {
  if (deltaMins === null || !Number.isFinite(deltaMins)) {
    return { text: '—', tone: 'none' };
  }
  const rounded = Math.round(deltaMins);
  if (Math.abs(rounded) < 1) {
    return { text: 'same', tone: 'same' };
  }
  const abs = Math.abs(rounded);
  const dur = formatCompactDuration(abs);
  if (rounded < 0) {
    return { text: `-${dur} earlier`, tone: 'earlier' };
  }
  return { text: `+${dur} later`, tone: 'later' };
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function isWeekendDateKey(dateKey: string): boolean {
  const dow = parseDateKey(dateKey).getDay();
  return dow === 0 || dow === 6;
}

function getShortWeekdayLabel(dateKey: string): string {
  return parseDateKey(dateKey).toLocaleDateString('en-US', { weekday: 'short' });
}

function getDateWindow(endDateKey: string, length: number): string[] {
  const keys: string[] = [];
  for (let i = length - 1; i >= 0; i--) {
    keys.push(addDays(endDateKey, -i));
  }
  return keys;
}

function formatDateRangeLabel(startKey: string, endKey: string): string {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  const sameYear = start.getFullYear() === end.getFullYear();
  const startStr = start.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  const endStr = end.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `${startStr} – ${endStr}`;
}

function computeMetricSummary(
  currentKeys: string[],
  priorKeys: string[],
  lookup: (dateKey: string) => number | null
): MetricSummary {
  const currVals: number[] = [];
  for (const dk of currentKeys) {
    const v = lookup(dk);
    if (v !== null && Number.isFinite(v)) {
      currVals.push(v);
    }
  }
  const priorVals: number[] = [];
  for (const dk of priorKeys) {
    const v = lookup(dk);
    if (v !== null && Number.isFinite(v)) {
      priorVals.push(v);
    }
  }

  const avg =
    currVals.length > 0
      ? currVals.reduce((sum, n) => sum + n, 0) / currVals.length
      : null;
  const priorAvg =
    priorVals.length > 0
      ? priorVals.reduce((sum, n) => sum + n, 0) / priorVals.length
      : null;
  const min = currVals.length > 0 ? Math.min(...currVals) : null;
  const max = currVals.length > 0 ? Math.max(...currVals) : null;
  const delta =
    avg !== null && priorAvg !== null
      ? Number((avg - priorAvg).toFixed(1))
      : null;

  return {
    avg,
    min,
    max,
    count: currVals.length,
    priorAvg,
    delta,
  };
}

function formatDeltaLabel(delta: number | null, suffix = ''): string {
  if (delta === null) return '—';
  if (Math.abs(delta) < 0.05) return 'No change';
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta.toFixed(1)}${suffix}`;
}

function aggregateActivities(
  logs: ActivityLog[],
  category: Category
): AggregatedActivity[] {
  const groups = new Map<
    string,
    {
      title: string;
      latestSortKey: string;
      totalMinutes: number;
      sessionCount: number;
      ratingSum: number;
      ratingCount: number;
    }
  >();

  for (const log of logs) {
    if (log.category !== category) continue;
    const trimmed = log.title.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    const sortKey = `${log.date}_${log.createdAt ?? ''}`;
    const existing = groups.get(key);
    const hasRating =
      typeof log.difficulty === 'number' &&
      log.difficulty >= 1 &&
      log.difficulty <= 5 &&
      (log.minutes > 0 || !log.isCompletion);

    if (!existing) {
      groups.set(key, {
        title: trimmed,
        latestSortKey: sortKey,
        totalMinutes: log.minutes,
        sessionCount: 1,
        ratingSum: hasRating ? log.difficulty : 0,
        ratingCount: hasRating ? 1 : 0,
      });
    } else {
      existing.totalMinutes += log.minutes;
      existing.sessionCount += 1;
      if (hasRating) {
        existing.ratingSum += log.difficulty;
        existing.ratingCount += 1;
      }
      if (sortKey >= existing.latestSortKey) {
        existing.title = trimmed;
        existing.latestSortKey = sortKey;
      }
    }
  }

  return Array.from(groups.entries())
    .map(([key, g]) => ({
      key,
      title: g.title,
      totalMinutes: g.totalMinutes,
      sessionCount: g.sessionCount,
      avgRating: g.ratingCount > 0 ? g.ratingSum / g.ratingCount : null,
    }))
    .sort((a, b) => {
      if (b.totalMinutes !== a.totalMinutes) return b.totalMinutes - a.totalMinutes;
      if (b.sessionCount !== a.sessionCount) return b.sessionCount - a.sessionCount;
      return a.title.localeCompare(b.title);
    });
}

export const WeeklyReportModal: React.FC<WeeklyReportModalProps> = ({
  open,
  onClose,
  logs,
  moods,
  energy,
  sleepHours,
}) => {
  const [weekOffset, setWeekOffset] = useState(0);
  const [showAllAcc, setShowAllAcc] = useState(false);
  const [showAllPle, setShowAllPle] = useState(false);
  const [showDeeperPatterns, setShowDeeperPatterns] = useState(true);
  const [showSubItemsList, setShowSubItemsList] = useState(false);
  const [weekdayArrival, setWeekdayArrival] = useState<string>(() =>
    readStoredWeekdayArrival()
  );
  const [editingArrival, setEditingArrival] = useState(false);
  const [selectedDot, setSelectedDot] = useState<TimelineDot | null>(null);
  const [copied, setCopied] = useState(false);

  const todayKey = getTodayKey();

  const handleUpdateWeekdayArrival = (nextVal: string) => {
    if (!/^\d{2}:\d{2}$/.test(nextVal)) return;
    const [h, m] = nextVal.split(':').map(Number);
    if (h < 0 || h > 23 || m < 0 || m > 59) return;
    setWeekdayArrival(nextVal);
    try {
      window.localStorage.setItem(WEEKDAY_ARRIVAL_STORAGE_KEY, nextVal);
    } catch {
      // Ignore storage write failures
    }
  };

  // Reset to current rolling 7-day window whenever modal opens
  useEffect(() => {
    if (!open) return;
    setWeekOffset(0);
    setShowAllAcc(false);
    setShowAllPle(false);
    setShowDeeperPatterns(true);
    setShowSubItemsList(false);
    setEditingArrival(false);
    setSelectedDot(null);
    setCopied(false);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(id);
  }, [copied]);

  const endDateKey = useMemo(
    () => addDays(todayKey, weekOffset * 7),
    [todayKey, weekOffset]
  );
  const startDateKey = useMemo(() => addDays(endDateKey, -6), [endDateKey]);
  const priorEndDateKey = useMemo(() => addDays(endDateKey, -7), [endDateKey]);
  const priorStartDateKey = useMemo(
    () => addDays(priorEndDateKey, -6),
    [priorEndDateKey]
  );

  const currentKeys = useMemo(() => getDateWindow(endDateKey, 7), [endDateKey]);
  const priorKeys = useMemo(
    () => getDateWindow(priorEndDateKey, 7),
    [priorEndDateKey]
  );

  const dateRangeLabel = useMemo(
    () => formatDateRangeLabel(startDateKey, endDateKey),
    [startDateKey, endDateKey]
  );

  const report = useMemo(() => {
    const moodSummary = computeMetricSummary(currentKeys, priorKeys, (dk) => {
      const v = moods[dk];
      return typeof v === 'number' ? v : null;
    });
    const energySummary = computeMetricSummary(currentKeys, priorKeys, (dk) => {
      const v = energy[dk];
      return typeof v === 'number' ? v : null;
    });
    const sleepSummary = computeMetricSummary(currentKeys, priorKeys, (dk) => {
      const v = sleepHours[dk];
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    });

    const windowLogs = logs.filter(
      (l) => l.date >= startDateKey && l.date <= endDateKey
    );

    let accMinutes = 0;
    let pleMinutes = 0;
    let accSessions = 0;
    let pleSessions = 0;
    const accDaySet = new Set<string>();
    const pleDaySet = new Set<string>();
    let timedMinutesSum = 0;
    let timedSessionCount = 0;

    for (const log of windowLogs) {
      if (log.category === 'accomplishment') {
        accMinutes += log.minutes;
        accSessions += 1;
        accDaySet.add(log.date);
      } else {
        pleMinutes += log.minutes;
        pleSessions += 1;
        pleDaySet.add(log.date);
      }
      if (log.minutes > 0) {
        timedMinutesSum += log.minutes;
        timedSessionCount += 1;
      }
    }

    let bothDays = 0;
    let oneDays = 0;
    let noneDays = 0;
    for (const dk of currentKeys) {
      const hasAcc = accDaySet.has(dk);
      const hasPle = pleDaySet.has(dk);
      if (hasAcc && hasPle) bothDays += 1;
      else if (hasAcc || hasPle) oneDays += 1;
      else noneDays += 1;
    }

    const totalMinutes = accMinutes + pleMinutes;
    const accShare =
      totalMinutes > 0 ? Math.round((accMinutes / totalMinutes) * 100) : 0;
    const pleShare = totalMinutes > 0 ? 100 - accShare : 0;
    const avgSessionMinutes =
      timedSessionCount > 0 ? Math.round(timedMinutesSum / timedSessionCount) : null;

    const topAccomplishments = aggregateActivities(windowLogs, 'accomplishment');
    const topPleasure = aggregateActivities(windowLogs, 'pleasure');

    // --- Deeper Patterns: 1. Difficulty vs. Effort Breakdown ---
    let accRatingSum = 0;
    let accRatingCount = 0;
    let hardestTask: {
      title: string;
      difficulty: number;
      minutes: number;
      sortKey: string;
    } | null = null;

    let pleRatingSum = 0;
    let pleRatingCount = 0;
    let pleLightCount = 0;
    let pleModCount = 0;
    let pleChallengingCount = 0;

    // --- Deeper Patterns: 3. Time of Day & Start Momentum ---
    const arrivalLogicalMins = parseTimeToLogicalMinutes(weekdayArrival);
    const launchCutoffMins = arrivalLogicalMins + LAUNCH_WINDOW_MINUTES;
    const eveningCutoffMins = launchCutoffMins + 180; // default 7:00 PM when Home is 2:30 PM

    const dayAllSessionCounts = new Map<string, number>();
    const dayTimedDots = new Map<string, TimelineDot[]>();
    for (const dk of currentKeys) {
      dayAllSessionCounts.set(dk, 0);
      dayTimedDots.set(dk, []);
    }

    let todTimedTotal = 0;
    let todUntimedTotal = 0;

    // --- Deeper Patterns: 4. Completed Sub-Items Summary ---
    const completedSubItemEntries: CompletedSubItemEntry[] = [];
    let subItemSessionCount = 0;

    for (const log of windowLogs) {
      dayAllSessionCounts.set(
        log.date,
        (dayAllSessionCounts.get(log.date) ?? 0) + 1
      );

      const hasRating =
        typeof log.difficulty === 'number' &&
        Number.isFinite(log.difficulty) &&
        log.difficulty >= 1 &&
        log.difficulty <= 5 &&
        (log.minutes > 0 || !log.isCompletion);

      if (hasRating) {
        if (log.category === 'accomplishment') {
          accRatingSum += log.difficulty;
          accRatingCount += 1;
          const cleanTitle = log.title.trim();
          if (cleanTitle) {
            const sortKey = `${log.date}_${log.startedAt ?? log.createdAt ?? ''}`;
            const isHarder =
              !hardestTask ||
              log.difficulty > hardestTask.difficulty ||
              (log.difficulty === hardestTask.difficulty &&
                log.minutes > hardestTask.minutes) ||
              (log.difficulty === hardestTask.difficulty &&
                log.minutes === hardestTask.minutes &&
                sortKey > hardestTask.sortKey);
            if (isHarder) {
              hardestTask = {
                title: cleanTitle,
                difficulty: log.difficulty,
                minutes: log.minutes,
                sortKey,
              };
            }
          }
        } else {
          pleRatingSum += log.difficulty;
          pleRatingCount += 1;
          if (log.difficulty <= 2) pleLightCount += 1;
          else if (log.difficulty === 3) pleModCount += 1;
          else pleChallengingCount += 1;
        }
      }

      // Timed start extraction (exclude untimed / backdated entries)
      const startDate = getLogStartDate(log);
      if (startDate && dayTimedDots.has(log.date)) {
        const logicalMins = dateToLogicalMinutes(startDate);
        dayTimedDots.get(log.date)!.push({
          id: log.id,
          dateKey: log.date,
          dayLabel: getShortWeekdayLabel(log.date),
          category: log.category,
          title:
            log.title.trim() ||
            (log.category === 'accomplishment' ? 'Accomplishment' : 'Pleasure'),
          logicalMinutes: logicalMins,
          timeLabel: formatFull12hClock(logicalMins),
          isFirst: false,
        });
        todTimedTotal += 1;
      } else {
        todUntimedTotal += 1;
      }

      // Completed sub-items (Accomplishment sessions)
      if (
        log.category === 'accomplishment' &&
        Array.isArray(log.completedSubItems) &&
        log.completedSubItems.length > 0
      ) {
        const cleanSubs = log.completedSubItems
          .map((s) => (typeof s === 'string' ? s.trim() : ''))
          .filter(Boolean);
        if (cleanSubs.length > 0) {
          subItemSessionCount += 1;
          const sortKey = `${log.date}_${log.startedAt ?? log.createdAt ?? ''}`;
          const taskTitle = log.title.trim() || 'Accomplishment';
          cleanSubs.forEach((label, idx) => {
            completedSubItemEntries.push({
              key: `${log.id}_${idx}`,
              label,
              taskTitle,
              date: log.date,
              sortKey,
            });
          });
        }
      }
    }

    completedSubItemEntries.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

    // Build chronological 7-day timeline rows & current-window first-start stats
    const timelineRows: TimelineDayRow[] = [];
    const currWeekdayFirstStarts: number[] = [];
    const currWeekendFirstStarts: number[] = [];
    let totalWeekdaysInWindow = 0;
    let weekdayLaunchWindowCount = 0;
    let weekdayTimedDaysCount = 0;

    let preArrivalCount = 0;
    let launchBucketCount = 0;
    let midEveningCount = 0;
    let lateEveningCount = 0;

    const earlyWeekdayRows: TimelineDayRow[] = [];
    const laterWeekdayRows: TimelineDayRow[] = [];

    let minPlottedMins = 7 * 60; // 7:00 AM default left bound
    let maxPlottedMins = 23 * 60; // 11:00 PM default right bound

    for (const dk of currentKeys) {
      const weekend = isWeekendDateKey(dk);
      if (!weekend) totalWeekdaysInWindow += 1;
      const dots = (dayTimedDots.get(dk) ?? []).sort(
        (a, b) => a.logicalMinutes - b.logicalMinutes
      );
      if (dots.length > 0) {
        dots[0].isFirst = true;
        for (const d of dots) {
          if (d.logicalMinutes < minPlottedMins) minPlottedMins = d.logicalMinutes;
          if (d.logicalMinutes > maxPlottedMins) maxPlottedMins = d.logicalMinutes;
        }
      }
      const firstStartMins = dots.length > 0 ? dots[0].logicalMinutes : null;
      const row: TimelineDayRow = {
        dateKey: dk,
        dayLabel: getShortWeekdayLabel(dk),
        isWeekend: weekend,
        dots,
        firstStartMins,
        totalSessionsCount: dayAllSessionCounts.get(dk) ?? 0,
      };
      timelineRows.push(row);

      if (firstStartMins !== null) {
        if (weekend) {
          currWeekendFirstStarts.push(firstStartMins);
        } else {
          currWeekdayFirstStarts.push(firstStartMins);
          weekdayTimedDaysCount += 1;
          if (firstStartMins < launchCutoffMins) {
            weekdayLaunchWindowCount += 1;
            earlyWeekdayRows.push(row);
          } else {
            laterWeekdayRows.push(row);
          }
        }

        if (firstStartMins < arrivalLogicalMins) preArrivalCount += 1;
        else if (firstStartMins < launchCutoffMins) launchBucketCount += 1;
        else if (firstStartMins < eveningCutoffMins) midEveningCount += 1;
        else lateEveningCount += 1;
      }
    }

    // Ensure axis bounds cleanly include default 7a-11p, arrival line, and any early/late sessions
    const axisMinMins = Math.max(
      LOGICAL_DAY_CUTOFF_MINUTES,
      Math.floor(Math.min(7 * 60, minPlottedMins, arrivalLogicalMins) / 60) * 60
    );
    const axisMaxMins = Math.min(
      29 * 60,
      Math.ceil(Math.max(23 * 60, maxPlottedMins, arrivalLogicalMins + 60) / 60) * 60
    );

    // Prior 7-day window first-start medians (Mon–Fri vs prior Mon–Fri; Sat–Sun vs prior Sat–Sun)
    const priorWindowLogs = logs.filter(
      (l) => l.date >= priorStartDateKey && l.date <= priorEndDateKey
    );
    const priorDayEarliest = new Map<string, number>();
    for (const log of priorWindowLogs) {
      const startDate = getLogStartDate(log);
      if (!startDate) continue;
      const lm = dateToLogicalMinutes(startDate);
      const prev = priorDayEarliest.get(log.date);
      if (prev === undefined || lm < prev) {
        priorDayEarliest.set(log.date, lm);
      }
    }
    const priorWeekdayFirstStarts: number[] = [];
    const priorWeekendFirstStarts: number[] = [];
    for (const dk of priorKeys) {
      const earliest = priorDayEarliest.get(dk);
      if (earliest === undefined) continue;
      if (isWeekendDateKey(dk)) priorWeekendFirstStarts.push(earliest);
      else priorWeekdayFirstStarts.push(earliest);
    }

    const weekdayMedianMins = computeMedian(currWeekdayFirstStarts);
    const priorWeekdayMedianMins = computeMedian(priorWeekdayFirstStarts);
    const weekdayDeltaMins =
      weekdayMedianMins !== null && priorWeekdayMedianMins !== null
        ? Math.round(weekdayMedianMins - priorWeekdayMedianMins)
        : null;

    const weekendMedianMins = computeMedian(currWeekendFirstStarts);
    const priorWeekendMedianMins = computeMedian(priorWeekendFirstStarts);
    const weekendDeltaMins =
      weekendMedianMins !== null && priorWeekendMedianMins !== null
        ? Math.round(weekendMedianMins - priorWeekendMedianMins)
        : null;

    // Early vs. Later weekday payoff (guard: >= 2 days in both groups)
    const buildEarlyLateStats = (rows: TimelineDayRow[]): EarlyLateGroupStats => {
      const totalSess = rows.reduce((sum, r) => sum + r.totalSessionsCount, 0);
      const moodVals: number[] = [];
      for (const r of rows) {
        const m = moods[r.dateKey];
        if (typeof m === 'number' && Number.isFinite(m)) {
          moodVals.push(m);
        }
      }
      return {
        dayCount: rows.length,
        avgSessions: totalSess / rows.length,
        avgMood:
          moodVals.length > 0
            ? moodVals.reduce((s, v) => s + v, 0) / moodVals.length
            : null,
        moodDays: moodVals.length,
      };
    };

    const earlyVsLaterWeekday =
      earlyWeekdayRows.length >= 2 && laterWeekdayRows.length >= 2
        ? {
            early: buildEarlyLateStats(earlyWeekdayRows),
            later: buildEarlyLateStats(laterWeekdayRows),
          }
        : null;

    // --- Deeper Patterns: 2. Simple Split Comparisons (Small-Sample Guard >= 2 per bucket) ---
    const sleepLowMoods: number[] = [];
    const sleepHighMoods: number[] = [];
    const pleYesMoods: number[] = [];
    const pleNoMoods: number[] = [];

    for (const dk of currentKeys) {
      const m = moods[dk];
      if (typeof m !== 'number' || !Number.isFinite(m)) continue;

      const s = sleepHours[dk];
      if (typeof s === 'number' && Number.isFinite(s)) {
        if (s < 7) sleepLowMoods.push(m);
        else sleepHighMoods.push(m);
      }

      if (pleDaySet.has(dk)) pleYesMoods.push(m);
      else pleNoMoods.push(m);
    }

    const avgOf = (arr: number[]) =>
      arr.reduce((sum, v) => sum + v, 0) / arr.length;

    const sleepMoodSplit: MoodSplitComparison | null =
      sleepLowMoods.length >= 2 && sleepHighMoods.length >= 2
        ? {
            leftLabel: '< 7h',
            rightLabel: '≥ 7h',
            left: { avg: avgOf(sleepLowMoods), count: sleepLowMoods.length },
            right: { avg: avgOf(sleepHighMoods), count: sleepHighMoods.length },
          }
        : null;

    const pleasureMoodSplit: MoodSplitComparison | null =
      pleYesMoods.length >= 2 && pleNoMoods.length >= 2
        ? {
            leftLabel: 'Logged',
            rightLabel: 'None',
            left: { avg: avgOf(pleYesMoods), count: pleYesMoods.length },
            right: { avg: avgOf(pleNoMoods), count: pleNoMoods.length },
          }
        : null;

    return {
      mood: moodSummary,
      energy: energySummary,
      sleep: sleepSummary,
      accMinutes,
      pleMinutes,
      totalMinutes,
      accShare,
      pleShare,
      accSessions,
      pleSessions,
      accActiveDays: accDaySet.size,
      pleActiveDays: pleDaySet.size,
      bothDays,
      oneDays,
      noneDays,
      avgSessionMinutes,
      topAccomplishments,
      topPleasure,
      deeper: {
        accAvgDifficulty:
          accRatingCount > 0 ? accRatingSum / accRatingCount : null,
        accRatedCount: accRatingCount,
        hardestTask,
        pleAvgEffort: pleRatingCount > 0 ? pleRatingSum / pleRatingCount : null,
        pleRatedCount: pleRatingCount,
        pleLightCount,
        pleModCount,
        pleChallengingCount,
        sleepMoodSplit,
        pleasureMoodSplit,
        momentum: {
          arrivalLogicalMins,
          launchCutoffMins,
          eveningCutoffMins,
          axisMinMins,
          axisMaxMins,
          timelineRows,
          todTimedTotal,
          todUntimedTotal,
          weekdayMedianMins,
          weekdayDeltaMins,
          weekdayTimedDaysCount,
          totalWeekdaysInWindow,
          weekdayLaunchWindowCount,
          weekendMedianMins,
          weekendDeltaMins,
          weekendTimedDaysCount: currWeekendFirstStarts.length,
          firstStartCounts: {
            preArrival: preArrivalCount,
            launchWindow: launchBucketCount,
            midEvening: midEveningCount,
            lateEvening: lateEveningCount,
          },
          earlyVsLaterWeekday,
        },
        completedSubItemEntries,
        subItemSessionCount,
      },
    };
  }, [
    currentKeys,
    priorKeys,
    moods,
    energy,
    sleepHours,
    logs,
    startDateKey,
    endDateKey,
    priorStartDateKey,
    priorEndDateKey,
    weekdayArrival,
  ]);

  const buildPlainTextSummary = (): string => {
    const lines: string[] = [];
    lines.push(`FiveMin Weekly Report (${dateRangeLabel})`);
    lines.push('');

    lines.push('WELLNESS (7-DAY ROLLING)');
    const formatWellnessLine = (
      label: string,
      m: MetricSummary,
      isSleep: boolean
    ) => {
      if (m.avg === null) {
        return `- ${label}: — (0/7 days)`;
      }
      const avgStr = isSleep ? `${m.avg.toFixed(1)}h` : `${m.avg.toFixed(1)}/5`;
      const rangeStr = isSleep
        ? `${(m.min ?? 0).toFixed(1)}–${(m.max ?? 0).toFixed(1)}h`
        : `${m.min}–${m.max}`;
      const deltaStr = formatDeltaLabel(m.delta, isSleep ? 'h' : '');
      const deltaPart = m.delta !== null ? `, vs prior 7d: ${deltaStr}` : '';
      return `- ${label}: ${avgStr} (Range ${rangeStr}${deltaPart}, ${m.count}/7 days)`;
    };
    lines.push(formatWellnessLine('Mood', report.mood, false));
    lines.push(formatWellnessLine('Energy', report.energy, false));
    lines.push(formatWellnessLine('Sleep', report.sleep, true));
    lines.push('');

    lines.push('ACTIVITY BALANCE & CONSISTENCY');
    lines.push(
      `- Accomplishment: ${formatCompactDuration(report.accMinutes)} (${report.accShare}%) · ${report.accSessions} ${report.accSessions === 1 ? 'session' : 'sessions'} · ${report.accActiveDays}/7 days`
    );
    lines.push(
      `- Pleasure: ${formatCompactDuration(report.pleMinutes)} (${report.pleShare}%) · ${report.pleSessions} ${report.pleSessions === 1 ? 'session' : 'sessions'} · ${report.pleActiveDays}/7 days`
    );
    lines.push(
      `- Daily mix: Both ${report.bothDays}d · One ${report.oneDays}d · None ${report.noneDays}d · Avg session: ${
        report.avgSessionMinutes !== null
          ? formatCompactDuration(report.avgSessionMinutes)
          : '—'
      }`
    );
    lines.push('');

    lines.push('TOP ACCOMPLISHMENTS');
    if (report.topAccomplishments.length === 0) {
      lines.push('- None logged');
    } else {
      for (const item of report.topAccomplishments.slice(0, 5)) {
        const ratingPart =
          item.avgRating !== null ? `, Avg Diff ${item.avgRating.toFixed(1)}/5` : '';
        lines.push(
          `- ${item.title}: ${formatCompactDuration(item.totalMinutes)} (${item.sessionCount} ${item.sessionCount === 1 ? 'session' : 'sessions'}${ratingPart})`
        );
      }
    }
    lines.push('');

    lines.push('TOP PLEASURE ACTIVITIES');
    if (report.topPleasure.length === 0) {
      lines.push('- None logged');
    } else {
      for (const item of report.topPleasure.slice(0, 5)) {
        const ratingPart =
          item.avgRating !== null ? `, Avg Effort ${item.avgRating.toFixed(1)}/5` : '';
        lines.push(
          `- ${item.title}: ${formatCompactDuration(item.totalMinutes)} (${item.sessionCount} ${item.sessionCount === 1 ? 'session' : 'sessions'}${ratingPart})`
        );
      }
    }

    const deeperLines: string[] = [];
    const { deeper } = report;

    if (deeper.accAvgDifficulty !== null) {
      const hardestPart = deeper.hardestTask
        ? ` · Hardest: ${deeper.hardestTask.title} (${deeper.hardestTask.difficulty}/5)`
        : '';
      deeperLines.push(
        `- Accomplishment Diff: ${deeper.accAvgDifficulty.toFixed(1)}/5${hardestPart}`
      );
    }
    if (deeper.pleAvgEffort !== null) {
      deeperLines.push(
        `- Pleasure Effort: ${deeper.pleAvgEffort.toFixed(1)}/5 (Light 1–2: ${deeper.pleLightCount} · Mod 3: ${deeper.pleModCount} · Challenging 4–5: ${deeper.pleChallengingCount})`
      );
    }
    if (deeper.sleepMoodSplit) {
      const s = deeper.sleepMoodSplit;
      deeperLines.push(
        `- Mood by Sleep: ${s.leftLabel} ${s.left.avg.toFixed(1)} (${s.left.count}d) vs. ${s.rightLabel} ${s.right.avg.toFixed(1)} (${s.right.count}d)`
      );
    }
    if (deeper.pleasureMoodSplit) {
      const p = deeper.pleasureMoodSplit;
      deeperLines.push(
        `- Mood by Pleasure: ${p.leftLabel} ${p.left.avg.toFixed(1)} (${p.left.count}d) vs. ${p.rightLabel} ${p.right.avg.toFixed(1)} (${p.right.count}d)`
      );
    }
    const mom = deeper.momentum;
    if (mom.todTimedTotal > 0) {
      const arrivalShort = formatShortClock(mom.arrivalLogicalMins);
      const launchShort = formatShortClock(mom.launchCutoffMins);
      const launchFull = formatFull12hClock(mom.launchCutoffMins);
      const eveningShort = formatShortClock(mom.eveningCutoffMins);

      if (mom.weekdayMedianMins !== null) {
        const wdDelta = formatMinutesDelta(mom.weekdayDeltaMins);
        const wdDeltaPart =
          wdDelta.tone !== 'none' ? ` (${wdDelta.text} vs prior 7d)` : '';
        deeperLines.push(
          `- Weekday First Start: ${formatFull12hClock(mom.weekdayMedianMins)}${wdDeltaPart} · ≤${launchFull}: ${mom.weekdayLaunchWindowCount}/${mom.totalWeekdaysInWindow}`
        );
      }
      if (mom.weekendMedianMins !== null) {
        const weDelta = formatMinutesDelta(mom.weekendDeltaMins);
        const weDeltaPart =
          weDelta.tone !== 'none' ? ` (${weDelta.text} vs prior 7d)` : '';
        deeperLines.push(
          `- Weekend First Start: ${formatFull12hClock(mom.weekendMedianMins)}${weDeltaPart}`
        );
      }
      const untimedNote =
        mom.todUntimedTotal > 0 ? ` (${mom.todUntimedTotal} untimed excluded)` : '';
      deeperLines.push(
        `- First Starts: Pre-${arrivalShort}: ${mom.firstStartCounts.preArrival} · ${arrivalShort}–${launchShort}: ${mom.firstStartCounts.launchWindow} · ${launchShort}–${eveningShort}: ${mom.firstStartCounts.midEvening} · ${eveningShort}+: ${mom.firstStartCounts.lateEvening}${untimedNote}`
      );
      if (mom.earlyVsLaterWeekday) {
        const { early, later } = mom.earlyVsLaterWeekday;
        const moodPart =
          early.avgMood !== null && later.avgMood !== null
            ? ` · Mood ${early.avgMood.toFixed(1)} vs ${later.avgMood.toFixed(1)}`
            : '';
        deeperLines.push(
          `- Weekday Early (<${launchFull}) vs Later: ${early.avgSessions.toFixed(1)} vs ${later.avgSessions.toFixed(1)} sessions/day${moodPart}`
        );
      }
    }
    if (deeper.completedSubItemEntries.length > 0) {
      const n = deeper.completedSubItemEntries.length;
      const sc = deeper.subItemSessionCount;
      deeperLines.push(
        `- Completed Sub-Items: ${n} across ${sc} ${sc === 1 ? 'session' : 'sessions'}`
      );
    }

    if (deeperLines.length > 0) {
      lines.push('');
      lines.push('DEEPER PATTERNS');
      lines.push(...deeperLines);
    }

    return lines.join('\n');
  };

  const handleCopyText = async () => {
    const text = buildPlainTextSummary();
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        return;
      }
    } catch {
      // Fall through to legacy textarea copy fallback
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.className = 'fixed -top-[9999px] left-0 opacity-0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
    } catch {
      // Ignore if clipboard is completely unavailable
    }
  };

  if (!open) return null;

  const visibleAcc = showAllAcc
    ? report.topAccomplishments
    : report.topAccomplishments.slice(0, 5);
  const visiblePle = showAllPle
    ? report.topPleasure
    : report.topPleasure.slice(0, 5);

  const wellnessCards = [
    {
      label: 'Mood',
      colorClass: 'text-[#bae6fd]',
      metric: report.mood,
      valueStr: report.mood.avg !== null ? `${report.mood.avg.toFixed(1)}/5` : '—',
      rangeStr:
        report.mood.min !== null && report.mood.max !== null
          ? `Range ${report.mood.min}–${report.mood.max}`
          : '—',
      deltaStr: formatDeltaLabel(report.mood.delta),
    },
    {
      label: 'Energy',
      colorClass: 'text-[#c4b5fd]',
      metric: report.energy,
      valueStr: report.energy.avg !== null ? `${report.energy.avg.toFixed(1)}/5` : '—',
      rangeStr:
        report.energy.min !== null && report.energy.max !== null
          ? `Range ${report.energy.min}–${report.energy.max}`
          : '—',
      deltaStr: formatDeltaLabel(report.energy.delta),
    },
    {
      label: 'Sleep',
      colorClass: 'text-[#7cc8ca]',
      metric: report.sleep,
      valueStr: report.sleep.avg !== null ? `${report.sleep.avg.toFixed(1)}h` : '—',
      rangeStr:
        report.sleep.min !== null && report.sleep.max !== null
          ? `${report.sleep.min.toFixed(1)}–${report.sleep.max.toFixed(1)}h`
          : '—',
      deltaStr: formatDeltaLabel(report.sleep.delta, 'h'),
    },
  ];

  const handleStepWeek = (delta: number) => {
    setWeekOffset((prev) => Math.min(0, prev + delta));
    setShowAllAcc(false);
    setShowAllPle(false);
    setShowSubItemsList(false);
    setSelectedDot(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4 overscroll-contain overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="weekly-report-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-w-full box-border max-h-[90dvh] rounded-t-3xl sm:rounded-2xl bg-[#192028] border-t sm:border border-white/[0.1] px-4 sm:px-5 pt-2.5 sm:pt-4 flex flex-col overflow-hidden">
        <div
          className="w-10 h-1.5 bg-white/20 rounded-full mx-auto mb-2.5 sm:hidden shrink-0"
          aria-hidden="true"
        />

        {/* Pinned Header */}
        <div className="shrink-0 pb-3.5 border-b border-white/[0.08] space-y-2.5 w-full max-w-full min-w-0">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <h2
                id="weekly-report-heading"
                className="text-lg font-bold text-[#f2f4f7] leading-snug"
              >
                Weekly Report
              </h2>
              <p className="mt-0.5 text-xs text-[#9aa6b5] truncate">
                {weekOffset === 0
                  ? 'Rolling 7 days ending today'
                  : 'Rolling 7-day window'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close weekly report"
              className="min-h-[40px] min-w-[40px] -mt-1 -mr-1 flex items-center justify-center rounded-xl text-[#9aa6b5] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 7-Day Range Stepper */}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#12161b] border border-white/[0.08] px-1.5 py-1 min-w-0">
            <button
              type="button"
              onClick={() => handleStepWeek(-1)}
              aria-label="Previous 7 days"
              className="h-8 w-8 flex items-center justify-center rounded-lg text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] active:scale-95 transition shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono text-xs sm:text-sm font-semibold text-[#f2f4f7] tabular-nums text-center truncate min-w-0">
              {dateRangeLabel}
            </span>
            <button
              type="button"
              onClick={() => handleStepWeek(1)}
              disabled={weekOffset >= 0}
              aria-label="Next 7 days"
              className="h-8 w-8 flex items-center justify-center rounded-lg text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Single Unified Scrollable Body */}
        <div className="flex-1 min-h-0 w-full max-w-full box-border overflow-y-auto overflow-x-hidden overscroll-contain py-4 space-y-5">
          {/* 1. Wellness Summary Card (Mood, Energy, Sleep) */}
          <section aria-label="Wellness summary" className="w-full max-w-full min-w-0">
            <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#9aa6b5]">
                Wellness
              </h3>
              <span className="text-[11px] text-[#8492a3] truncate">
                Delta vs. prior 7 days
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5 w-full max-w-full">
              {wellnessCards.map((card) => (
                <div
                  key={card.label}
                  className="min-w-0 rounded-xl bg-[#12161b] border border-white/[0.08] p-2.5 sm:p-3 flex flex-col justify-between"
                >
                  <span className="text-[11px] font-medium text-[#9aa6b5] truncate">
                    {card.label}
                  </span>
                  <p
                    className={`mt-1.5 font-mono text-lg sm:text-xl font-semibold leading-tight tabular-nums ${card.colorClass}`}
                  >
                    {card.valueStr}
                  </p>
                  <div className="mt-2 space-y-0.5 text-[11px] leading-snug tabular-nums">
                    <p className="text-[#c7d0db] truncate">{card.rangeStr}</p>
                    <p className="text-[#9aa6b5] truncate">
                      {card.metric.delta !== null ? (
                        <span
                          className={
                            card.metric.delta > 0
                              ? 'text-[#a5c7ad]'
                              : card.metric.delta < 0
                              ? 'text-[#e6a082]'
                              : 'text-[#9aa6b5]'
                          }
                        >
                          {card.deltaStr}
                        </span>
                      ) : (
                        <span className="text-[#6e7b8b]">—</span>
                      )}
                    </p>
                    <p className="text-[10px] text-[#8492a3] truncate">
                      {card.metric.count}/7 days
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 2. Activity Balance & Consistency */}
          <section
            aria-label="Activity balance and consistency"
            className="rounded-xl bg-[#12161b] border border-white/[0.08] p-3.5 space-y-3 w-full max-w-full min-w-0"
          >
            <div className="flex items-center justify-between gap-2 min-w-0">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#9aa6b5]">
                Activity Balance
              </h3>
              <span className="font-mono text-xs text-[#c7d0db] tabular-nums shrink-0">
                {formatCompactDuration(report.totalMinutes)} total
              </span>
            </div>

            {/* Split Proportion Bar */}
            <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden" aria-hidden="true">
              {report.totalMinutes > 0 && (
                <svg
                  viewBox="0 0 100 8"
                  preserveAspectRatio="none"
                  className="h-full w-full block"
                >
                  {report.accShare > 0 && (
                    <rect x="0" y="0" width={report.accShare} height="8" fill="#d68563" />
                  )}
                  {report.pleShare > 0 && (
                    <rect
                      x={report.accShare}
                      y="0"
                      width={report.pleShare}
                      height="8"
                      fill="#85ab8e"
                    />
                  )}
                </svg>
              )}
            </div>

            {/* Side-by-side Category Metrics */}
            <div className="grid grid-cols-2 gap-2.5 w-full max-w-full">
              <div className="min-w-0 rounded-lg bg-[#192028] border border-white/[0.06] p-2.5">
                <div className="flex items-baseline justify-between gap-1.5 min-w-0">
                  <span className="text-xs font-medium text-[#d68563] truncate">
                    Accomplishment
                  </span>
                  <span className="font-mono text-[11px] text-[#d68563] tabular-nums shrink-0">
                    {report.accShare}%
                  </span>
                </div>
                <p className="mt-1 font-mono text-base font-semibold text-[#f2f4f7] tabular-nums">
                  {formatCompactDuration(report.accMinutes)}
                </p>
                <p className="mt-0.5 text-[11px] text-[#9aa6b5] tabular-nums truncate">
                  {report.accSessions} {report.accSessions === 1 ? 'session' : 'sessions'} ·{' '}
                  {report.accActiveDays}/7 days
                </p>
              </div>

              <div className="min-w-0 rounded-lg bg-[#192028] border border-white/[0.06] p-2.5">
                <div className="flex items-baseline justify-between gap-1.5 min-w-0">
                  <span className="text-xs font-medium text-[#85ab8e] truncate">
                    Pleasure
                  </span>
                  <span className="font-mono text-[11px] text-[#85ab8e] tabular-nums shrink-0">
                    {report.pleShare}%
                  </span>
                </div>
                <p className="mt-1 font-mono text-base font-semibold text-[#f2f4f7] tabular-nums">
                  {formatCompactDuration(report.pleMinutes)}
                </p>
                <p className="mt-0.5 text-[11px] text-[#9aa6b5] tabular-nums truncate">
                  {report.pleSessions} {report.pleSessions === 1 ? 'session' : 'sessions'} ·{' '}
                  {report.pleActiveDays}/7 days
                </p>
              </div>
            </div>

            {/* Compact Consistency & Avg Session Breakdown */}
            <div className="pt-2 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-[#9aa6b5] tabular-nums">
              <span>
                Both: <span className="text-[#f2f4f7] font-medium">{report.bothDays}d</span> · One:{' '}
                <span className="text-[#f2f4f7] font-medium">{report.oneDays}d</span> · None:{' '}
                <span className="text-[#f2f4f7] font-medium">{report.noneDays}d</span>
              </span>
              <span className="text-[#8492a3]">
                Avg session:{' '}
                <span className="font-mono text-[#c7d0db]">
                  {report.avgSessionMinutes !== null
                    ? formatCompactDuration(report.avgSessionMinutes)
                    : '—'}
                </span>
              </span>
            </div>
          </section>

          {/* 3. Top Accomplishments */}
          <section aria-label="Top accomplishments" className="w-full max-w-full min-w-0">
            <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#d68563] truncate">
                Top Accomplishments
              </h3>
              {report.topAccomplishments.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllAcc((v) => !v)}
                  className="text-xs font-medium text-[#9aa6b5] hover:text-[#f2f4f7] transition shrink-0"
                >
                  {showAllAcc ? 'Show top 5' : `Show all (${report.topAccomplishments.length})`}
                </button>
              )}
            </div>

            {visibleAcc.length === 0 ? (
              <p className="rounded-xl bg-[#12161b] border border-white/[0.06] px-3.5 py-3 text-xs text-[#8492a3]">
                No accomplishments logged in this 7-day window.
              </p>
            ) : (
              <ul className="rounded-xl bg-[#12161b] border border-white/[0.08] divide-y divide-white/[0.06] w-full max-w-full">
                {visibleAcc.map((item) => (
                  <li key={item.key} className="px-3.5 py-2.5 min-w-0">
                    <div className="flex items-baseline justify-between gap-2.5 min-w-0">
                      <span className="min-w-0 flex-1 text-sm font-medium text-[#f2f4f7] leading-snug break-words [overflow-wrap:anywhere]">
                        {item.title}
                      </span>
                      <span className="shrink-0 font-mono text-xs font-semibold text-[#d68563] tabular-nums whitespace-nowrap">
                        {formatCompactDuration(item.totalMinutes)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#8492a3] tabular-nums">
                      {item.sessionCount} {item.sessionCount === 1 ? 'session' : 'sessions'}
                      {item.avgRating !== null && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>Avg Diff {item.avgRating.toFixed(1)}/5</span>
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 4. Top Pleasure Activities */}
          <section aria-label="Top pleasure activities" className="w-full max-w-full min-w-0">
            <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#85ab8e] truncate">
                Top Pleasure Activities
              </h3>
              {report.topPleasure.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllPle((v) => !v)}
                  className="text-xs font-medium text-[#9aa6b5] hover:text-[#f2f4f7] transition shrink-0"
                >
                  {showAllPle ? 'Show top 5' : `Show all (${report.topPleasure.length})`}
                </button>
              )}
            </div>

            {visiblePle.length === 0 ? (
              <p className="rounded-xl bg-[#12161b] border border-white/[0.06] px-3.5 py-3 text-xs text-[#8492a3]">
                No pleasure activities logged in this 7-day window.
              </p>
            ) : (
              <ul className="rounded-xl bg-[#12161b] border border-white/[0.08] divide-y divide-white/[0.06] w-full max-w-full">
                {visiblePle.map((item) => (
                  <li key={item.key} className="px-3.5 py-2.5 min-w-0">
                    <div className="flex items-baseline justify-between gap-2.5 min-w-0">
                      <span className="min-w-0 flex-1 text-sm font-medium text-[#f2f4f7] leading-snug break-words [overflow-wrap:anywhere]">
                        {item.title}
                      </span>
                      <span className="shrink-0 font-mono text-xs font-semibold text-[#85ab8e] tabular-nums whitespace-nowrap">
                        {formatCompactDuration(item.totalMinutes)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#8492a3] tabular-nums">
                      {item.sessionCount} {item.sessionCount === 1 ? 'session' : 'sessions'}
                      {item.avgRating !== null && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>Avg Effort {item.avgRating.toFixed(1)}/5</span>
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 5. Deeper Patterns */}
          <section aria-label="Deeper patterns" className="w-full max-w-full min-w-0">
            <button
              type="button"
              onClick={() => setShowDeeperPatterns((v) => !v)}
              aria-expanded={showDeeperPatterns}
              className="flex items-center justify-between w-full py-1 mb-2 rounded-lg text-left hover:bg-white/[0.03] transition min-w-0"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <ChevronRight
                  className={`w-3.5 h-3.5 text-[#9aa6b5] shrink-0 transition-transform duration-150 ${
                    showDeeperPatterns ? 'rotate-90' : ''
                  }`}
                  aria-hidden="true"
                />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#9aa6b5] truncate">
                  Deeper Patterns
                </h3>
              </span>
              <span className="text-[11px] text-[#6e7b8b] shrink-0 ml-2">
                {showDeeperPatterns ? 'Hide' : 'Show'}
              </span>
            </button>

            {showDeeperPatterns && (
              <div className="space-y-2.5 w-full max-w-full min-w-0">
                {/* 5A. Difficulty vs. Effort Breakdown */}
                <div className="rounded-xl bg-[#12161b] border border-white/[0.08] p-3 space-y-2.5 w-full max-w-full min-w-0">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#9aa6b5]">
                    Difficulty vs. Effort
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-full">
                    {/* Accomplishment Difficulty */}
                    <div className="rounded-lg bg-[#192028] border border-white/[0.06] p-2.5 min-w-0 space-y-1">
                      <div className="flex items-baseline justify-between gap-2 min-w-0">
                        <span className="text-[11px] font-medium text-[#9aa6b5] truncate">
                          Accomplishment
                        </span>
                        <span className="font-mono text-sm font-semibold text-[#d68563] tabular-nums shrink-0">
                          {report.deeper.accAvgDifficulty !== null
                            ? `Diff ${report.deeper.accAvgDifficulty.toFixed(1)}/5`
                            : '—'}
                        </span>
                      </div>
                      {report.deeper.hardestTask ? (
                        <p className="text-[11px] text-[#c7d0db] leading-snug truncate">
                          <span className="text-[#8492a3]">Hardest: </span>
                          <span className="text-[#f2f4f7]">{report.deeper.hardestTask.title}</span>{' '}
                          <span className="font-mono text-[#d68563] tabular-nums">
                            ({report.deeper.hardestTask.difficulty}/5)
                          </span>
                        </p>
                      ) : (
                        <p className="text-[11px] text-[#6e7b8b] leading-snug">
                          No rated tasks this period.
                        </p>
                      )}
                    </div>

                    {/* Pleasure Effort */}
                    <div className="rounded-lg bg-[#192028] border border-white/[0.06] p-2.5 min-w-0 space-y-1">
                      <div className="flex items-baseline justify-between gap-2 min-w-0">
                        <span className="text-[11px] font-medium text-[#9aa6b5] truncate">
                          Pleasure
                        </span>
                        <span className="font-mono text-sm font-semibold text-[#85ab8e] tabular-nums shrink-0">
                          {report.deeper.pleAvgEffort !== null
                            ? `Effort ${report.deeper.pleAvgEffort.toFixed(1)}/5`
                            : '—'}
                        </span>
                      </div>
                      {report.deeper.pleRatedCount > 0 ? (
                        <p className="text-[11px] text-[#9aa6b5] leading-snug tabular-nums">
                          Light (1–2):{' '}
                          <span className="text-[#f2f4f7] font-medium">
                            {report.deeper.pleLightCount}
                          </span>{' '}
                          · Mod (3):{' '}
                          <span className="text-[#f2f4f7] font-medium">
                            {report.deeper.pleModCount}
                          </span>{' '}
                          · Challenging (4–5):{' '}
                          <span className="text-[#f2f4f7] font-medium">
                            {report.deeper.pleChallengingCount}
                          </span>
                        </p>
                      ) : (
                        <p className="text-[11px] text-[#6e7b8b] leading-snug">
                          No rated pleasure sessions this period.
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* 5B. Simple Split Comparisons (Average Mood with >= 2d/bucket guard) */}
                <div className="rounded-xl bg-[#12161b] border border-white/[0.08] p-3 space-y-2 w-full max-w-full min-w-0">
                  <div className="flex items-baseline justify-between gap-2 min-w-0">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#9aa6b5] truncate">
                      Mood Comparisons
                    </h4>
                    <span className="text-[10px] text-[#8492a3] shrink-0">Avg Mood (1–5)</span>
                  </div>

                  {report.deeper.sleepMoodSplit || report.deeper.pleasureMoodSplit ? (
                    <div
                      className={`grid gap-2 w-full max-w-full ${
                        report.deeper.sleepMoodSplit && report.deeper.pleasureMoodSplit
                          ? 'grid-cols-2'
                          : 'grid-cols-1'
                      }`}
                    >
                      {report.deeper.sleepMoodSplit && (
                        <div className="rounded-lg bg-[#192028] border border-white/[0.06] p-2.5 min-w-0 space-y-1.5">
                          <p className="text-[11px] font-medium text-[#7cc8ca] truncate">
                            By Sleep
                          </p>
                          <div className="space-y-1 tabular-nums">
                            <div className="flex items-baseline justify-between gap-1.5 min-w-0">
                              <span className="text-[11px] text-[#9aa6b5] whitespace-nowrap">
                                {report.deeper.sleepMoodSplit.leftLabel}
                              </span>
                              <span className="text-xs whitespace-nowrap shrink-0">
                                <span className="font-mono font-semibold text-[#bae6fd]">
                                  {report.deeper.sleepMoodSplit.left.avg.toFixed(1)}
                                </span>{' '}
                                <span className="text-[10px] text-[#8492a3]">
                                  ({report.deeper.sleepMoodSplit.left.count}d)
                                </span>
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between gap-1.5 min-w-0">
                              <span className="text-[11px] text-[#9aa6b5] whitespace-nowrap">
                                {report.deeper.sleepMoodSplit.rightLabel}
                              </span>
                              <span className="text-xs whitespace-nowrap shrink-0">
                                <span className="font-mono font-semibold text-[#bae6fd]">
                                  {report.deeper.sleepMoodSplit.right.avg.toFixed(1)}
                                </span>{' '}
                                <span className="text-[10px] text-[#8492a3]">
                                  ({report.deeper.sleepMoodSplit.right.count}d)
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      {report.deeper.pleasureMoodSplit && (
                        <div className="rounded-lg bg-[#192028] border border-white/[0.06] p-2.5 min-w-0 space-y-1.5">
                          <p className="text-[11px] font-medium text-[#85ab8e] truncate">
                            By Pleasure
                          </p>
                          <div className="space-y-1 tabular-nums">
                            <div className="flex items-baseline justify-between gap-1.5 min-w-0">
                              <span className="text-[11px] text-[#9aa6b5] whitespace-nowrap">
                                {report.deeper.pleasureMoodSplit.leftLabel}
                              </span>
                              <span className="text-xs whitespace-nowrap shrink-0">
                                <span className="font-mono font-semibold text-[#bae6fd]">
                                  {report.deeper.pleasureMoodSplit.left.avg.toFixed(1)}
                                </span>{' '}
                                <span className="text-[10px] text-[#8492a3]">
                                  ({report.deeper.pleasureMoodSplit.left.count}d)
                                </span>
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between gap-1.5 min-w-0">
                              <span className="text-[11px] text-[#9aa6b5] whitespace-nowrap">
                                {report.deeper.pleasureMoodSplit.rightLabel}
                              </span>
                              <span className="text-xs whitespace-nowrap shrink-0">
                                <span className="font-mono font-semibold text-[#bae6fd]">
                                  {report.deeper.pleasureMoodSplit.right.avg.toFixed(1)}
                                </span>{' '}
                                <span className="text-[10px] text-[#8492a3]">
                                  ({report.deeper.pleasureMoodSplit.right.count}d)
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#8492a3] leading-snug">
                      Need 2+ logged days per group in this 7-day window to show mood comparisons.
                    </p>
                  )}
                </div>

                {/* 5C. Time of Day & Start Momentum */}
                {(() => {
                  const mom = report.deeper.momentum;
                  const arrivalShort = formatShortClock(mom.arrivalLogicalMins);
                  const launchShort = formatShortClock(mom.launchCutoffMins);
                  const launchFull = formatFull12hClock(mom.launchCutoffMins);
                  const eveningShort = formatShortClock(mom.eveningCutoffMins);

                  const wdDelta = formatMinutesDelta(mom.weekdayDeltaMins);
                  const weDelta = formatMinutesDelta(mom.weekendDeltaMins);
                  const deltaColorClass = (tone: 'earlier' | 'later' | 'same' | 'none') =>
                    tone === 'earlier'
                      ? 'text-[#85ab8e]'
                      : tone === 'later'
                      ? 'text-[#d68563]'
                      : 'text-[#8492a3]';

                  const svgW = 260;
                  const padX = 8;
                  const plotW = svgW - padX * 2;
                  const spanMins = Math.max(60, mom.axisMaxMins - mom.axisMinMins);
                  const xForMins = (mins: number) =>
                    padX +
                    ((Math.max(mom.axisMinMins, Math.min(mom.axisMaxMins, mins)) -
                      mom.axisMinMins) /
                      spanMins) *
                      plotW;

                  const homeX = xForMins(mom.arrivalLogicalMins);

                  // Build non-overlapping top axis ticks anchored around Home time
                  const baseTickMins = [8 * 60, 12 * 60, 18 * 60, 22 * 60];
                  if (mom.axisMaxMins > 23 * 60) {
                    baseTickMins.push(24 * 60);
                  }
                  const axisTicks: { mins: number; label: string; isHome: boolean }[] = [
                    {
                      mins: mom.arrivalLogicalMins,
                      label: arrivalShort,
                      isHome: true,
                    },
                    ...baseTickMins
                      .filter(
                        (m) =>
                          m >= mom.axisMinMins &&
                          m <= mom.axisMaxMins &&
                          Math.abs(m - mom.arrivalLogicalMins) >= 75
                      )
                      .map((m) => ({
                        mins: m,
                        label: formatShortClock(m),
                        isHome: false,
                      })),
                  ].sort((a, b) => a.mins - b.mins);

                  const missingWeekdayTimes =
                    mom.totalWeekdaysInWindow - mom.weekdayTimedDaysCount;

                  return (
                    <div className="rounded-xl bg-[#12161b] border border-white/[0.08] p-3 space-y-2.5 w-full max-w-full min-w-0">
                      {/* Card Header + Configurable Home Anchor Chip */}
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#9aa6b5] truncate">
                          Time of Day &amp; Start Momentum
                        </h4>
                        <button
                          type="button"
                          onClick={() => setEditingArrival((v) => !v)}
                          aria-expanded={editingArrival}
                          title="Adjust weekday arrival home time"
                          className={`min-h-[26px] px-2 rounded-lg border text-[11px] font-medium tabular-nums inline-flex items-center gap-1 transition whitespace-nowrap shrink-0 ${
                            editingArrival
                              ? 'bg-[#212a34] border-white/[0.2] text-[#f2f4f7]'
                              : 'bg-[#192028] border-white/[0.1] text-[#c7d0db] hover:border-white/[0.18] hover:text-[#f2f4f7]'
                          }`}
                        >
                          <Clock className="w-3 h-3 text-[#8492a3] shrink-0" aria-hidden="true" />
                          <span>Home: {arrivalShort}</span>
                        </button>
                      </div>

                      {/* Lightweight Inline Arrival Time Editor */}
                      {editingArrival && (
                        <div className="rounded-lg bg-[#192028] border border-white/[0.1] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 min-w-0">
                          <label
                            htmlFor="weekly-report-weekday-arrival"
                            className="text-[11px] text-[#9aa6b5] whitespace-nowrap"
                          >
                            Weekday home time
                          </label>
                          <div className="flex items-center gap-1.5 ml-auto">
                            <input
                              id="weekly-report-weekday-arrival"
                              type="time"
                              value={weekdayArrival}
                              onChange={(e) => handleUpdateWeekdayArrival(e.target.value)}
                              className="h-8 rounded-lg bg-[#12161b] border border-white/[0.14] px-2 text-xs text-[#f2f4f7] font-mono tabular-nums [color-scheme:dark]"
                            />
                            {weekdayArrival !== DEFAULT_WEEKDAY_ARRIVAL && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateWeekdayArrival(DEFAULT_WEEKDAY_ARRIVAL)
                                }
                                className="h-8 px-2 rounded-lg bg-[#12161b] border border-white/[0.1] text-[11px] text-[#9aa6b5] hover:text-[#f2f4f7] transition whitespace-nowrap"
                              >
                                Reset
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingArrival(false)}
                              className="h-8 px-2.5 rounded-lg bg-[#3d88ba] text-[11px] font-semibold text-white hover:bg-[#4996ca] transition whitespace-nowrap"
                            >
                              Done
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Weekday vs. Weekend First-Start KPIs */}
                      <div className="grid grid-cols-2 gap-2 w-full max-w-full">
                        <div className="rounded-lg bg-[#192028] border border-white/[0.06] p-2.5 min-w-0 space-y-0.5">
                          <div className="flex items-baseline justify-between gap-1 min-w-0">
                            <span className="text-[11px] font-medium text-[#9aa6b5] truncate">
                              Weekdays
                            </span>
                            <span className="text-[10px] text-[#6e7b8b] shrink-0">Mon–Fri</span>
                          </div>
                          <p className="font-mono text-sm sm:text-base font-semibold text-[#f2f4f7] tabular-nums leading-tight">
                            {mom.weekdayMedianMins !== null
                              ? formatFull12hClock(mom.weekdayMedianMins)
                              : '—'}
                          </p>
                          <p
                            className={`text-[10px] tabular-nums leading-tight truncate ${deltaColorClass(
                              wdDelta.tone
                            )}`}
                          >
                            {wdDelta.tone !== 'none' ? wdDelta.text : 'Median 1st start'}
                          </p>
                          <p className="pt-0.5 text-[10px] text-[#9aa6b5] tabular-nums leading-tight truncate">
                            ≤{launchFull}:{' '}
                            <span className="text-[#f2f4f7] font-medium">
                              {mom.weekdayLaunchWindowCount}/{mom.totalWeekdaysInWindow}
                            </span>{' '}
                            wkdys
                            {missingWeekdayTimes > 0 && (
                              <span className="text-[#6e7b8b]">
                                {' '}
                                ({missingWeekdayTimes} no time)
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="rounded-lg bg-[#192028] border border-white/[0.06] p-2.5 min-w-0 space-y-0.5">
                          <div className="flex items-baseline justify-between gap-1 min-w-0">
                            <span className="text-[11px] font-medium text-[#c4b5fd] truncate">
                              Weekends
                            </span>
                            <span className="text-[10px] text-[#6e7b8b] shrink-0">Sat–Sun</span>
                          </div>
                          <p className="font-mono text-sm sm:text-base font-semibold text-[#f2f4f7] tabular-nums leading-tight">
                            {mom.weekendMedianMins !== null
                              ? formatFull12hClock(mom.weekendMedianMins)
                              : '—'}
                          </p>
                          <p
                            className={`text-[10px] tabular-nums leading-tight truncate ${deltaColorClass(
                              weDelta.tone
                            )}`}
                          >
                            {weDelta.tone !== 'none' ? weDelta.text : 'Median 1st start'}
                          </p>
                          <p className="pt-0.5 text-[10px] text-[#8492a3] tabular-nums leading-tight truncate">
                            {mom.weekendTimedDaysCount}/2 days timed
                          </p>
                        </div>
                      </div>

                      {/* Compact 7-Day First-Start Timeline Strip */}
                      <div className="space-y-1 w-full max-w-full min-w-0 pt-0.5">
                        {/* Legend & Tick Labels */}
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-9 shrink-0 flex items-center gap-1" aria-hidden="true">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#d68563]" />
                            <span className="h-1.5 w-1.5 rounded-full bg-[#85ab8e]" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <svg
                              viewBox={`0 0 ${svgW} 14`}
                              className="w-full h-3.5 block"
                              aria-hidden="true"
                            >
                              {axisTicks.map((tick) => {
                                const tx = xForMins(tick.mins);
                                const anchor =
                                  tx < padX + 16
                                    ? 'start'
                                    : tx > svgW - padX - 16
                                    ? 'end'
                                    : 'middle';
                                return (
                                  <text
                                    key={`${tick.mins}-${tick.isHome}`}
                                    x={tx}
                                    y="11"
                                    textAnchor={anchor}
                                    fontSize="9"
                                    fill={tick.isHome ? '#c7d0db' : '#6e7b8b'}
                                    fontWeight={tick.isHome ? '600' : '400'}
                                  >
                                    {tick.label}
                                  </text>
                                );
                              })}
                            </svg>
                          </div>
                        </div>

                        {/* 7 Chronological Day Rows */}
                        <div className="space-y-0.5">
                          {mom.timelineRows.map((row) => {
                            // Draw non-first dots first, then first/selected on top
                            const orderedDots = [...row.dots].sort((a, b) => {
                              const aPri =
                                (selectedDot?.id === a.id ? 2 : 0) + (a.isFirst ? 1 : 0);
                              const bPri =
                                (selectedDot?.id === b.id ? 2 : 0) + (b.isFirst ? 1 : 0);
                              return aPri - bPri;
                            });

                            return (
                              <div
                                key={row.dateKey}
                                className="flex items-center gap-2 min-w-0"
                              >
                                <span
                                  className={`w-9 shrink-0 text-[10px] leading-tight text-center tabular-nums ${
                                    row.isWeekend
                                      ? 'italic font-medium text-[#c4b5fd]/85 bg-[#c4b5fd]/[0.08] rounded py-0.5'
                                      : 'font-medium text-[#9aa6b5]'
                                  }`}
                                >
                                  {row.dayLabel}
                                </span>
                                <div className="flex-1 min-w-0">
                                  <svg
                                    viewBox={`0 0 ${svgW} 20`}
                                    className="w-full h-5 block"
                                    role="img"
                                    aria-label={
                                      row.dots.length > 0
                                        ? `${row.dayLabel}: ${row.dots.length} timed ${
                                            row.dots.length === 1 ? 'session' : 'sessions'
                                          }, earliest at ${row.dots[0].timeLabel}`
                                        : `${row.dayLabel}: no timed sessions`
                                    }
                                  >
                                    {/* Subtle reference tick marks */}
                                    {axisTicks
                                      .filter((t) => !t.isHome)
                                      .map((tick) => (
                                        <line
                                          key={tick.mins}
                                          x1={xForMins(tick.mins)}
                                          y1="6"
                                          x2={xForMins(tick.mins)}
                                          y2="14"
                                          stroke="rgba(255,255,255,0.06)"
                                          strokeWidth="1"
                                        />
                                      ))}

                                    {/* Base track line */}
                                    <line
                                      x1={padX}
                                      y1="10"
                                      x2={svgW - padX}
                                      y2="10"
                                      stroke={
                                        row.dots.length > 0
                                          ? 'rgba(255,255,255,0.12)'
                                          : 'rgba(255,255,255,0.06)'
                                      }
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                    />

                                    {/* Faint vertical dashed Home line on weekdays only */}
                                    {!row.isWeekend && (
                                      <line
                                        x1={homeX}
                                        y1="1"
                                        x2={homeX}
                                        y2="19"
                                        stroke="rgba(255,255,255,0.24)"
                                        strokeWidth="1"
                                        strokeDasharray="2.5 2.5"
                                      />
                                    )}

                                    {/* Session dots */}
                                    {orderedDots.map((dot) => {
                                      const cx = xForMins(dot.logicalMinutes);
                                      const fill =
                                        dot.category === 'accomplishment'
                                          ? '#d68563'
                                          : '#85ab8e';
                                      const isSelected = selectedDot?.id === dot.id;
                                      return (
                                        <g
                                          key={dot.id}
                                          role="button"
                                          tabIndex={0}
                                          aria-label={`${dot.dayLabel} ${dot.timeLabel} ${dot.title}`}
                                          onClick={() =>
                                            setSelectedDot((prev) =>
                                              prev?.id === dot.id ? null : dot
                                            )
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                              e.preventDefault();
                                              setSelectedDot((prev) =>
                                                prev?.id === dot.id ? null : dot
                                              );
                                            }
                                          }}
                                          className="cursor-pointer outline-none"
                                        >
                                          {/* Forgiving touch target */}
                                          <circle cx={cx} cy="10" r="8.5" fill="transparent" />
                                          {/* Bright ring for earliest start or selected dot */}
                                          {(dot.isFirst || isSelected) && (
                                            <circle
                                              cx={cx}
                                              cy="10"
                                              r={isSelected ? '6.4' : '5.8'}
                                              fill="none"
                                              stroke={
                                                isSelected
                                                  ? '#f2f4f7'
                                                  : 'rgba(242,244,247,0.55)'
                                              }
                                              strokeWidth={isSelected ? '1.4' : '1.1'}
                                            />
                                          )}
                                          <circle
                                            cx={cx}
                                            cy="10"
                                            r={dot.isFirst ? '4' : '3.1'}
                                            fill={fill}
                                          />
                                        </g>
                                      );
                                    })}
                                  </svg>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Tapped Dot Caption */}
                        {selectedDot && (
                          <div className="mt-1 rounded-lg bg-[#192028] border border-white/[0.1] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] min-w-0">
                            <p className="min-w-0 truncate text-[#c7d0db] tabular-nums">
                              <span className="font-semibold text-[#f2f4f7]">
                                {selectedDot.dayLabel}
                              </span>{' '}
                              ·{' '}
                              <span
                                className={
                                  selectedDot.category === 'accomplishment'
                                    ? 'font-mono text-[#d68563]'
                                    : 'font-mono text-[#85ab8e]'
                                }
                              >
                                {selectedDot.timeLabel}
                              </span>{' '}
                              · <span className="text-[#f2f4f7]">{selectedDot.title}</span>
                            </p>
                            <button
                              type="button"
                              onClick={() => setSelectedDot(null)}
                              aria-label="Clear selected session"
                              className="text-[#8492a3] hover:text-[#f2f4f7] shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Schedule-Aligned First-Start Counts */}
                      {mom.todTimedTotal === 0 ? (
                        <p className="text-[11px] text-[#8492a3]">
                          No timestamped sessions this period.
                        </p>
                      ) : (
                        <p className="pt-1.5 border-t border-white/[0.06] text-[11px] text-[#9aa6b5] leading-snug tabular-nums">
                          <span className="text-[#8492a3]">First starts — </span>
                          Pre-{arrivalShort}:{' '}
                          <span className="text-[#f2f4f7] font-medium">
                            {mom.firstStartCounts.preArrival}
                          </span>{' '}
                          · {arrivalShort}–{launchShort}:{' '}
                          <span className="text-[#f2f4f7] font-medium">
                            {mom.firstStartCounts.launchWindow}
                          </span>{' '}
                          · {launchShort}–{eveningShort}:{' '}
                          <span className="text-[#f2f4f7] font-medium">
                            {mom.firstStartCounts.midEvening}
                          </span>{' '}
                          · {eveningShort}+:{' '}
                          <span className="text-[#f2f4f7] font-medium">
                            {mom.firstStartCounts.lateEvening}
                          </span>
                        </p>
                      )}

                      {/* Early vs. Later Weekday Payoff (Guarded >= 2 per group) */}
                      <div className="pt-1.5 border-t border-white/[0.06] min-w-0">
                        {mom.earlyVsLaterWeekday ? (
                          <div className="space-y-1.5 min-w-0">
                            <p className="text-[10px] font-medium uppercase tracking-wider text-[#8492a3]">
                              Weekday Early (&lt;{launchFull}) vs. Later
                            </p>
                            <div className="grid grid-cols-2 gap-2 w-full max-w-full">
                              <div className="rounded-lg bg-[#192028] border border-white/[0.06] p-2 min-w-0 space-y-1 tabular-nums">
                                <p className="text-[10px] text-[#9aa6b5] truncate">
                                  Avg sessions/day
                                </p>
                                <div className="flex items-baseline justify-between gap-1 text-[11px]">
                                  <span className="text-[#8492a3]">Early</span>
                                  <span className="font-mono font-semibold text-[#f2f4f7]">
                                    {mom.earlyVsLaterWeekday.early.avgSessions.toFixed(1)}{' '}
                                    <span className="font-sans font-normal text-[10px] text-[#8492a3]">
                                      ({mom.earlyVsLaterWeekday.early.dayCount}d)
                                    </span>
                                  </span>
                                </div>
                                <div className="flex items-baseline justify-between gap-1 text-[11px]">
                                  <span className="text-[#8492a3]">Later</span>
                                  <span className="font-mono font-semibold text-[#f2f4f7]">
                                    {mom.earlyVsLaterWeekday.later.avgSessions.toFixed(1)}{' '}
                                    <span className="font-sans font-normal text-[10px] text-[#8492a3]">
                                      ({mom.earlyVsLaterWeekday.later.dayCount}d)
                                    </span>
                                  </span>
                                </div>
                              </div>

                              <div className="rounded-lg bg-[#192028] border border-white/[0.06] p-2 min-w-0 space-y-1 tabular-nums">
                                <p className="text-[10px] text-[#9aa6b5] truncate">Avg Mood</p>
                                <div className="flex items-baseline justify-between gap-1 text-[11px]">
                                  <span className="text-[#8492a3]">Early</span>
                                  <span className="font-mono font-semibold text-[#bae6fd]">
                                    {mom.earlyVsLaterWeekday.early.avgMood !== null
                                      ? mom.earlyVsLaterWeekday.early.avgMood.toFixed(1)
                                      : '—'}
                                    {mom.earlyVsLaterWeekday.early.moodDays > 0 && (
                                      <span className="font-sans font-normal text-[10px] text-[#8492a3]">
                                        {' '}
                                        ({mom.earlyVsLaterWeekday.early.moodDays}d)
                                      </span>
                                    )}
                                  </span>
                                </div>
                                <div className="flex items-baseline justify-between gap-1 text-[11px]">
                                  <span className="text-[#8492a3]">Later</span>
                                  <span className="font-mono font-semibold text-[#bae6fd]">
                                    {mom.earlyVsLaterWeekday.later.avgMood !== null
                                      ? mom.earlyVsLaterWeekday.later.avgMood.toFixed(1)
                                      : '—'}
                                    {mom.earlyVsLaterWeekday.later.moodDays > 0 && (
                                      <span className="font-sans font-normal text-[10px] text-[#8492a3]">
                                        {' '}
                                        ({mom.earlyVsLaterWeekday.later.moodDays}d)
                                      </span>
                                    )}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <p className="text-[11px] text-[#8492a3] leading-snug">
                            Need 2+ early and 2+ later weekdays in this 7-day window to compare
                            momentum &amp; mood.
                          </p>
                        )}
                      </div>

                      {/* Untimed Excluded Footnote (only when > 0) */}
                      {mom.todUntimedTotal > 0 && (
                        <p className="text-[10px] text-[#6e7b8b] tabular-nums">
                          {mom.todUntimedTotal} untimed excluded
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* 5D. Completed Sub-Items Summary */}
                <div className="rounded-xl bg-[#12161b] border border-white/[0.08] p-3 w-full max-w-full min-w-0">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#9aa6b5]">
                        Completed Sub-Items
                      </h4>
                      {report.deeper.completedSubItemEntries.length > 0 ? (
                        <p className="mt-0.5 text-xs text-[#c7d0db] tabular-nums">
                          <span className="font-mono font-semibold text-[#d68563]">
                            {report.deeper.completedSubItemEntries.length}{' '}
                            {report.deeper.completedSubItemEntries.length === 1
                              ? 'sub-item'
                              : 'sub-items'}
                          </span>{' '}
                          completed across{' '}
                          <span className="text-[#f2f4f7] font-medium">
                            {report.deeper.subItemSessionCount}
                          </span>{' '}
                          {report.deeper.subItemSessionCount === 1 ? 'session' : 'sessions'}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-[11px] text-[#8492a3]">
                          No sub-items completed this period.
                        </p>
                      )}
                    </div>

                    {report.deeper.completedSubItemEntries.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowSubItemsList((v) => !v)}
                        aria-expanded={showSubItemsList}
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#192028] border border-white/[0.08] text-[11px] font-medium text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] transition inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <span>{showSubItemsList ? 'Hide' : 'Show list'}</span>
                        <ChevronRight
                          className={`w-3 h-3 transition-transform duration-150 ${
                            showSubItemsList ? 'rotate-90' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </div>

                  {showSubItemsList && report.deeper.completedSubItemEntries.length > 0 && (
                    <ul className="mt-2.5 pt-2 border-t border-white/[0.07] space-y-1.5">
                      {report.deeper.completedSubItemEntries.map((entry) => (
                        <li
                          key={entry.key}
                          className="flex items-start justify-between gap-2 text-xs min-w-0"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[#f2f4f7] leading-snug break-words [overflow-wrap:anywhere]">
                              {entry.label}
                            </p>
                            <p className="text-[11px] text-[#8492a3] truncate">
                              {entry.taskTitle}
                            </p>
                          </div>
                          <span className="font-mono text-[10px] text-[#8492a3] tabular-nums whitespace-nowrap shrink-0 pt-0.5">
                            {formatShortWeekLabel(entry.date)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Pinned Footer with Copy Text & Close */}
        <div className="shrink-0 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-4 border-t border-white/[0.08] flex items-center gap-2.5 w-full max-w-full">
          <button
            type="button"
            onClick={handleCopyText}
            className={`flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition ${
              copied
                ? 'bg-[#85ab8e] text-[#12161b]'
                : 'bg-[#3d88ba] text-white hover:bg-[#4996ca]'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 stroke-[2.5] shrink-0" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Copy Text</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl bg-[#12161b] border border-white/[0.1] text-sm font-semibold text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] active:scale-[0.98] transition shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
