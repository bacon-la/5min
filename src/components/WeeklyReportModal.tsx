import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, X } from 'lucide-react';
import { ActivityLog, Category, EnergyScore, MoodScore } from '../types';
import {
  addDays,
  formatCompactDuration,
  getTodayKey,
  parseDateKey,
} from '../utils/dates';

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
  const [copied, setCopied] = useState(false);

  const todayKey = getTodayKey();

  // Reset to current rolling 7-day window whenever modal opens
  useEffect(() => {
    if (!open) return;
    setWeekOffset(0);
    setShowAllAcc(false);
    setShowAllPle(false);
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
    };
  }, [currentKeys, priorKeys, moods, energy, sleepHours, logs, startDateKey, endDateKey]);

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
