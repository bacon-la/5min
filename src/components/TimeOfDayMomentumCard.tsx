import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, X } from 'lucide-react';
import { ActivityLog, Category, MoodScore } from '../types';
import {
  addDays,
  formatCompactDuration,
  formatShortDayLabel,
  getLogStartDate,
  getTodayKey,
  parseDateKey,
} from '../utils/dates';

const WEEKDAY_ARRIVAL_STORAGE_KEY = 'fivemin_weekday_arrival';
const DEFAULT_WEEKDAY_ARRIVAL = '14:30';
const LAUNCH_WINDOW_MINUTES = 90;
const LOGICAL_DAY_CUTOFF_MINUTES = 5 * 60; // 5:00 AM
const DAY_OF_WEEK_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

type MomentumRange = 7 | 14 | 30;

interface TimeOfDayMomentumCardProps {
  logs: ActivityLog[];
  moods: Record<string, MoodScore>;
}

interface TimelineDot {
  id: string;
  dateKey: string;
  dayLabel: string;
  shortDateLabel: string;
  category: Category;
  title: string;
  logicalMinutes: number;
  timeLabel: string;
  isFirst: boolean;
}

interface SwimlaneRow {
  key: string;
  dayLabel: string;
  isWeekend: boolean;
  dots: TimelineDot[];
}

interface DaySummaryRow {
  dateKey: string;
  totalSessionsCount: number;
}

interface EarlyLateGroupStats {
  dayCount: number;
  avgSessions: number;
  avgMood: number | null;
  moodDays: number;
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

export const TimeOfDayMomentumCard: React.FC<TimeOfDayMomentumCardProps> = ({
  logs,
  moods,
}) => {
  const [rangeDays, setRangeDays] = useState<MomentumRange>(7);
  const [selectedDot, setSelectedDot] = useState<TimelineDot | null>(null);
  const [weekdayArrival, setWeekdayArrival] = useState<string>(() =>
    readStoredWeekdayArrival()
  );
  const [editingArrival, setEditingArrival] = useState(false);

  const chartWrapRef = useRef<HTMLDivElement | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(312);

  useEffect(() => {
    const el = chartWrapRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.max(260, Math.round(el.getBoundingClientRect().width));
      setChartWidth((prev) => (prev === next ? prev : next));
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => updateWidth());
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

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

  const todayKey = getTodayKey();

  const momentum = useMemo(() => {
    const currentKeys = getDateWindow(todayKey, rangeDays);
    const startDateKey = currentKeys[0];
    const endDateKey = currentKeys[currentKeys.length - 1];

    const priorEndDateKey = addDays(todayKey, -rangeDays);
    const priorKeys = getDateWindow(priorEndDateKey, rangeDays);
    const priorStartDateKey = priorKeys[0];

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

    for (const log of logs) {
      if (log.date < startDateKey || log.date > endDateKey) continue;
      dayAllSessionCounts.set(
        log.date,
        (dayAllSessionCounts.get(log.date) ?? 0) + 1
      );

      const startDate = getLogStartDate(log);
      if (startDate && dayTimedDots.has(log.date)) {
        const logicalMins = dateToLogicalMinutes(startDate);
        dayTimedDots.get(log.date)!.push({
          id: log.id,
          dateKey: log.date,
          dayLabel: getShortWeekdayLabel(log.date),
          shortDateLabel: formatShortDayLabel(log.date),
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
    }

    const currWeekdayFirstStarts: number[] = [];
    const currWeekendFirstStarts: number[] = [];
    let totalWeekdaysInWindow = 0;
    let totalWeekendsInWindow = 0;
    let weekdayLaunchWindowCount = 0;
    let weekdayTimedDaysCount = 0;

    let preArrivalCount = 0;
    let launchBucketCount = 0;
    let midEveningCount = 0;
    let lateEveningCount = 0;

    const earlyWeekdayRows: DaySummaryRow[] = [];
    const laterWeekdayRows: DaySummaryRow[] = [];

    let minPlottedMins = 7 * 60; // 7:00 AM default left bound
    let maxPlottedMins = 23 * 60; // 11:00 PM default right bound

    const perDateRows: SwimlaneRow[] = [];
    const dowGroupedDots: TimelineDot[][] = [[], [], [], [], [], [], []];

    for (const dk of currentKeys) {
      const dow = parseDateKey(dk).getDay();
      const weekend = dow === 0 || dow === 6;
      if (weekend) totalWeekendsInWindow += 1;
      else totalWeekdaysInWindow += 1;

      const dots = (dayTimedDots.get(dk) ?? []).sort(
        (a, b) => a.logicalMinutes - b.logicalMinutes
      );
      if (dots.length > 0) {
        dots[0].isFirst = true;
        for (const d of dots) {
          if (d.logicalMinutes < minPlottedMins) minPlottedMins = d.logicalMinutes;
          if (d.logicalMinutes > maxPlottedMins) maxPlottedMins = d.logicalMinutes;
          dowGroupedDots[dow].push(d);
        }
      }

      perDateRows.push({
        key: dk,
        dayLabel: getShortWeekdayLabel(dk),
        isWeekend: weekend,
        dots,
      });

      const firstStartMins = dots.length > 0 ? dots[0].logicalMinutes : null;
      if (firstStartMins !== null) {
        if (weekend) {
          currWeekendFirstStarts.push(firstStartMins);
        } else {
          currWeekdayFirstStarts.push(firstStartMins);
          weekdayTimedDaysCount += 1;
          const summaryRow: DaySummaryRow = {
            dateKey: dk,
            totalSessionsCount: dayAllSessionCounts.get(dk) ?? 0,
          };
          if (firstStartMins < launchCutoffMins) {
            weekdayLaunchWindowCount += 1;
            earlyWeekdayRows.push(summaryRow);
          } else {
            laterWeekdayRows.push(summaryRow);
          }
        }

        if (firstStartMins < arrivalLogicalMins) preArrivalCount += 1;
        else if (firstStartMins < launchCutoffMins) launchBucketCount += 1;
        else if (firstStartMins < eveningCutoffMins) midEveningCount += 1;
        else lateEveningCount += 1;
      }
    }

    // 7D shows 7 chronological date rows; 14D/30D group onto the same 7 Sun–Sat rows
    const swimlaneRows: SwimlaneRow[] =
      rangeDays === 7
        ? perDateRows
        : DAY_OF_WEEK_LABELS.map((label, dow) => ({
            key: `dow-${dow}`,
            dayLabel: label,
            isWeekend: dow === 0 || dow === 6,
            dots: dowGroupedDots[dow].sort(
              (a, b) => a.logicalMinutes - b.logicalMinutes
            ),
          }));

    const axisMinMins = Math.max(
      LOGICAL_DAY_CUTOFF_MINUTES,
      Math.floor(Math.min(7 * 60, minPlottedMins, arrivalLogicalMins) / 60) * 60
    );
    const axisMaxMins = Math.min(
      29 * 60,
      Math.ceil(Math.max(23 * 60, maxPlottedMins, arrivalLogicalMins + 60) / 60) * 60
    );

    // Prior equivalent window first-start medians
    const priorDayEarliest = new Map<string, number>();
    for (const log of logs) {
      if (log.date < priorStartDateKey || log.date > priorEndDateKey) continue;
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

    const buildEarlyLateStats = (rows: DaySummaryRow[]): EarlyLateGroupStats => {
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

    return {
      arrivalLogicalMins,
      launchCutoffMins,
      eveningCutoffMins,
      axisMinMins,
      axisMaxMins,
      swimlaneRows,
      todTimedTotal,
      todUntimedTotal,
      weekdayMedianMins,
      weekdayDeltaMins,
      weekdayTimedDaysCount,
      totalWeekdaysInWindow,
      totalWeekendsInWindow,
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
    };
  }, [logs, moods, rangeDays, todayKey, weekdayArrival]);

  // 1:1 CSS pixel SVG layout for the 7-row horizontal swimlane timeline
  const svgW = chartWidth;
  const labelColW = 36;
  const plotLeft = labelColW + 10; // generous left clearance for ringed dots near left edge
  const plotRight = svgW - 10; // generous right clearance for ringed dots near right edge
  const plotW = Math.max(120, plotRight - plotLeft);
  const headerH = 22;
  const rowH = 30;
  const bottomPad = 6;
  const svgH = headerH + momentum.swimlaneRows.length * rowH + bottomPad;

  const spanMins = Math.max(60, momentum.axisMaxMins - momentum.axisMinMins);
  const xForMins = (mins: number) =>
    plotLeft +
    ((Math.max(momentum.axisMinMins, Math.min(momentum.axisMaxMins, mins)) -
      momentum.axisMinMins) /
      spanMins) *
      plotW;

  const homeX = xForMins(momentum.arrivalLogicalMins);
  const arrivalShort = formatShortClock(momentum.arrivalLogicalMins);
  const launchShort = formatShortClock(momentum.launchCutoffMins);
  const launchFull = formatFull12hClock(momentum.launchCutoffMins);
  const eveningShort = formatShortClock(momentum.eveningCutoffMins);

  // Build non-overlapping top time axis ticks anchored around Home time
  const baseTickMins = [8 * 60, 12 * 60, 18 * 60, 22 * 60];
  if (momentum.axisMaxMins > 23 * 60) {
    baseTickMins.push(24 * 60);
  }
  const axisTicks: { mins: number; label: string; isHome: boolean }[] = [
    {
      mins: momentum.arrivalLogicalMins,
      label: arrivalShort,
      isHome: true,
    },
    ...baseTickMins
      .filter((m) => {
        if (m < momentum.axisMinMins || m > momentum.axisMaxMins) return false;
        const tx = xForMins(m);
        return Math.abs(tx - homeX) >= 34;
      })
      .map((m) => ({
        mins: m,
        label: formatShortClock(m),
        isHome: false,
      })),
  ].sort((a, b) => a.mins - b.mins);

  const wdDelta = formatMinutesDelta(momentum.weekdayDeltaMins);
  const weDelta = formatMinutesDelta(momentum.weekendDeltaMins);
  const deltaColorClass = (tone: 'earlier' | 'later' | 'same' | 'none') =>
    tone === 'earlier'
      ? 'text-[#85ab8e]'
      : tone === 'later'
      ? 'text-[#d68563]'
      : 'text-[#9aa6b5]';

  const missingWeekdayTimes =
    momentum.totalWeekdaysInWindow - momentum.weekdayTimedDaysCount;
  const timeframeLabel =
    rangeDays === 7 ? '7-day' : rangeDays === 14 ? '14-day' : '30-day';

  const nonFirstOpacity = rangeDays === 7 ? 0.95 : rangeDays === 14 ? 0.8 : 0.68;

  return (
    <section
      aria-label="Time of day and start momentum"
      className="rounded-2xl bg-[#192028] border border-white/[0.08] px-3 py-3.5 sm:p-5 w-full max-w-full min-w-0 overflow-hidden"
    >
      {/* 1. Title Only */}
      <h2 className="text-base font-bold text-[#f2f4f7]">
        Time of Day &amp; Start Momentum
      </h2>

      {/* 2. Horizontal Swimlane Dot Timeline Immediately Below Title */}
      <div ref={chartWrapRef} className="mt-2.5 -mx-1 sm:mx-0 min-w-0">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-auto block overflow-visible"
          role="img"
          aria-label="Horizontal 7-day time of day and first-start dot timeline"
        >
          {/* Top Time Axis Labels */}
          {axisTicks.map((tick) => {
            const tx = xForMins(tick.mins);
            const anchor =
              tx < plotLeft + 14
                ? 'start'
                : tx > plotRight - 14
                ? 'end'
                : 'middle';
            return (
              <text
                key={`axis-${tick.mins}-${tick.isHome}`}
                x={tx}
                y={13}
                textAnchor={anchor}
                fontSize="10.5"
                fontWeight={tick.isHome ? '700' : '500'}
                fill={tick.isHome ? '#f2f4f7' : '#9aa6b5'}
                fontFamily="Space Mono, monospace"
              >
                {tick.label}
              </text>
            );
          })}

          {/* 7 Horizontal Day Swimlane Rows */}
          {momentum.swimlaneRows.map((row, rowIdx) => {
            const cy = headerH + rowIdx * rowH + rowH / 2;

            // Draw non-first dots first, then first-start dots, then selected dot on top
            const orderedDots = [...row.dots].sort((a, b) => {
              const aPri = (selectedDot?.id === a.id ? 2 : 0) + (a.isFirst ? 1 : 0);
              const bPri = (selectedDot?.id === b.id ? 2 : 0) + (b.isFirst ? 1 : 0);
              return aPri - bPri;
            });

            return (
              <g key={row.key}>
                {/* Left Day Label (Lavender Pill on Weekend Rows) */}
                {row.isWeekend && (
                  <rect
                    x={1}
                    y={cy - 10}
                    width={labelColW - 2}
                    height={20}
                    rx={6}
                    fill="rgba(196, 181, 253, 0.14)"
                  />
                )}
                <text
                  x={labelColW / 2}
                  y={cy + 4}
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="500"
                  fontStyle={row.isWeekend ? 'italic' : 'normal'}
                  fill={row.isWeekend ? '#c4b5fd' : '#a3b1c2'}
                >
                  {row.dayLabel}
                </text>

                {/* Subtle Vertical Reference Tick Marks */}
                {axisTicks
                  .filter((t) => !t.isHome)
                  .map((tick) => (
                    <line
                      key={`${row.key}-tick-${tick.mins}`}
                      x1={xForMins(tick.mins)}
                      y1={cy - 5}
                      x2={xForMins(tick.mins)}
                      y2={cy + 5}
                      stroke="rgba(255,255,255,0.09)"
                      strokeWidth="1"
                    />
                  ))}

                {/* Horizontal Track Line */}
                <line
                  x1={plotLeft}
                  y1={cy}
                  x2={plotRight}
                  y2={cy}
                  stroke={
                    row.dots.length > 0
                      ? 'rgba(255,255,255,0.16)'
                      : 'rgba(255,255,255,0.09)'
                  }
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />

                {/* Dashed Vertical Home-Time Line (Weekdays Only) */}
                {!row.isWeekend && (
                  <line
                    x1={homeX}
                    y1={cy - 13}
                    x2={homeX}
                    y2={cy + 13}
                    stroke="rgba(255,255,255,0.32)"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                )}

                {/* Session Dots */}
                {orderedDots.map((dot) => {
                  const cx = xForMins(dot.logicalMinutes);
                  const fill =
                    dot.category === 'accomplishment' ? '#d68563' : '#85ab8e';
                  const isSelected = selectedDot?.id === dot.id;
                  const dotR = dot.isFirst ? 4.5 : 4.1;
                  const ringR = isSelected ? 8.0 : 7.6;

                  return (
                    <g
                      key={dot.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${dot.dayLabel} ${dot.shortDateLabel} ${dot.timeLabel} ${dot.title}`}
                      onClick={() =>
                        setSelectedDot((prev) => (prev?.id === dot.id ? null : dot))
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
                      {/* Generous invisible tap target */}
                      <circle cx={cx} cy={cy} r={11} fill="transparent" />

                      {/* Crisp outer ring for earliest-start or selected dot */}
                      {(dot.isFirst || isSelected) && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={ringR}
                          fill="none"
                          stroke={
                            isSelected ? '#f2f4f7' : 'rgba(242,244,247,0.72)'
                          }
                          strokeWidth={isSelected ? 2 : 1.65}
                        />
                      )}

                      {/* Session dot with thin dark card-matching outline */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={dotR}
                        fill={fill}
                        fillOpacity={dot.isFirst || isSelected ? 1 : nonFirstOpacity}
                        stroke="#192028"
                        strokeWidth="1.5"
                      />
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>

        {/* Tapped Dot Caption */}
        {selectedDot && (
          <div className="mt-2 mx-1 sm:mx-0 rounded-xl bg-[#12161b] border border-white/[0.1] px-3 py-2 flex items-center justify-between gap-2 text-xs min-w-0">
            <p className="min-w-0 truncate text-[#c7d0db] tabular-nums">
              <span className="font-semibold text-[#f2f4f7]">
                {selectedDot.dayLabel}
                {rangeDays > 7 ? ` ${selectedDot.shortDateLabel}` : ''}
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
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* 3. Legend, Home-Time Pill & Timeframe Controls Directly Below Timeline */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-[#9aa6b5] min-w-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#d68563]" aria-hidden="true" />
            <span>Accomplishment</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#85ab8e]" aria-hidden="true" />
            <span>Pleasure</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-3.5 w-3.5 rounded-full border-[1.5px] border-[#f2f4f7]/75 inline-flex items-center justify-center"
              aria-hidden="true"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#f2f4f7]/80" />
            </span>
            <span>First start</span>
          </span>
          <button
            type="button"
            onClick={() => setEditingArrival((v) => !v)}
            aria-expanded={editingArrival}
            title="Adjust weekday arrival home time"
            className={`min-h-[30px] px-2.5 rounded-lg border text-xs font-medium tabular-nums inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
              editingArrival
                ? 'bg-[#212a34] border-white/[0.22] text-[#f2f4f7]'
                : 'bg-[#12161b] border-white/[0.1] text-[#c7d0db] hover:border-white/[0.18] hover:text-[#f2f4f7]'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-[#8492a3] shrink-0" aria-hidden="true" />
            <span>Home: {arrivalShort}</span>
          </button>
        </div>

        <div className="flex items-center gap-0.5 p-1 rounded-xl bg-[#12161b] border border-white/[0.08] shrink-0">
          {([7, 14, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => {
                setRangeDays(days);
                setSelectedDot(null);
              }}
              className={`min-h-[32px] sm:min-h-[34px] px-2.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                rangeDays === days
                  ? 'bg-[#3d88ba] text-white'
                  : 'text-[#9aa6b5] hover:text-[#f2f4f7]'
              }`}
            >
              {days}D
            </button>
          ))}
        </div>
      </div>

      {/* Lightweight Inline Arrival Time Editor */}
      {editingArrival && (
        <div className="mt-2.5 rounded-xl bg-[#12161b] border border-white/[0.1] px-3 py-2 flex flex-wrap items-center justify-between gap-2 min-w-0">
          <label
            htmlFor="stats-weekday-arrival"
            className="text-xs text-[#9aa6b5] whitespace-nowrap"
          >
            Weekday home time
          </label>
          <div className="flex items-center gap-1.5 ml-auto">
            <input
              id="stats-weekday-arrival"
              type="time"
              value={weekdayArrival}
              onChange={(e) => handleUpdateWeekdayArrival(e.target.value)}
              className="h-8 rounded-lg bg-[#192028] border border-white/[0.14] px-2 text-xs text-[#f2f4f7] font-mono tabular-nums [color-scheme:dark]"
            />
            {weekdayArrival !== DEFAULT_WEEKDAY_ARRIVAL && (
              <button
                type="button"
                onClick={() => handleUpdateWeekdayArrival(DEFAULT_WEEKDAY_ARRIVAL)}
                className="h-8 px-2.5 rounded-lg bg-[#192028] border border-white/[0.1] text-xs text-[#9aa6b5] hover:text-[#f2f4f7] transition whitespace-nowrap"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditingArrival(false)}
              className="h-8 px-3 rounded-lg bg-[#3d88ba] text-xs font-semibold text-white hover:bg-[#4996ca] transition whitespace-nowrap"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* 4. Weekdays / Weekends Summary Cards & First-Starts Breakdown */}
      <div className="mt-2.5 grid grid-cols-2 gap-2.5 w-full max-w-full">
        <div className="rounded-xl bg-[#12161b] border border-white/[0.06] px-3 py-2.5 min-w-0 space-y-1">
          <div className="flex items-baseline justify-between gap-1.5 min-w-0">
            <span className="text-xs font-medium text-[#c7d0db] truncate">
              Weekdays
            </span>
            <span className="text-[11px] text-[#8492a3] shrink-0">Mon–Fri</span>
          </div>
          <p className="font-mono text-base sm:text-lg font-semibold text-[#f2f4f7] tabular-nums leading-tight">
            {momentum.weekdayMedianMins !== null
              ? formatFull12hClock(momentum.weekdayMedianMins)
              : '—'}
          </p>
          <p
            className={`text-[11px] font-medium tabular-nums leading-snug truncate ${deltaColorClass(
              wdDelta.tone
            )}`}
          >
            {wdDelta.tone !== 'none' ? wdDelta.text : 'Median 1st start'}
          </p>
          <p className="text-[11px] text-[#9aa6b5] tabular-nums leading-snug break-words">
            ≤{launchFull}:{' '}
            <span className="text-[#f2f4f7] font-semibold">
              {momentum.weekdayLaunchWindowCount}/{momentum.totalWeekdaysInWindow}
            </span>{' '}
            wkdys
            {missingWeekdayTimes > 0 && (
              <span className="text-[#8492a3]"> ({missingWeekdayTimes} no time)</span>
            )}
          </p>
        </div>

        <div className="rounded-xl bg-[#12161b] border border-white/[0.06] px-3 py-2.5 min-w-0 space-y-1">
          <div className="flex items-baseline justify-between gap-1.5 min-w-0">
            <span className="text-xs font-medium text-[#c4b5fd] truncate">
              Weekends
            </span>
            <span className="text-[11px] text-[#8492a3] shrink-0">Sat–Sun</span>
          </div>
          <p className="font-mono text-base sm:text-lg font-semibold text-[#f2f4f7] tabular-nums leading-tight">
            {momentum.weekendMedianMins !== null
              ? formatFull12hClock(momentum.weekendMedianMins)
              : '—'}
          </p>
          <p
            className={`text-[11px] font-medium tabular-nums leading-snug truncate ${deltaColorClass(
              weDelta.tone
            )}`}
          >
            {weDelta.tone !== 'none' ? weDelta.text : 'Median 1st start'}
          </p>
          <p className="text-[11px] text-[#9aa6b5] tabular-nums leading-snug truncate">
            {momentum.weekendTimedDaysCount}/{momentum.totalWeekendsInWindow} days timed
          </p>
        </div>
      </div>

      {/* First-Starts Breakdown Line */}
      {momentum.todTimedTotal === 0 ? (
        <p className="mt-2.5 text-xs text-[#9aa6b5]">
          No timestamped sessions in this {timeframeLabel} window.
        </p>
      ) : (
        <p className="mt-2.5 text-xs text-[#9aa6b5] leading-relaxed tabular-nums">
          <span className="text-[#8492a3]">First starts — </span>
          Pre-{arrivalShort}:{' '}
          <span className="text-[#f2f4f7] font-semibold">
            {momentum.firstStartCounts.preArrival}
          </span>{' '}
          · {arrivalShort}–{launchShort}:{' '}
          <span className="text-[#f2f4f7] font-semibold">
            {momentum.firstStartCounts.launchWindow}
          </span>{' '}
          · {launchShort}–{eveningShort}:{' '}
          <span className="text-[#f2f4f7] font-semibold">
            {momentum.firstStartCounts.midEvening}
          </span>{' '}
          · {eveningShort}+:{' '}
          <span className="text-[#f2f4f7] font-semibold">
            {momentum.firstStartCounts.lateEvening}
          </span>
        </p>
      )}

      {/* Early vs. Later Weekday Payoff (Guarded >= 2 per group) */}
      {momentum.earlyVsLaterWeekday && (
        <div className="mt-2.5 rounded-xl bg-[#12161b] border border-white/[0.06] p-3 space-y-2 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9aa6b5]">
            Weekday Early (&lt;{launchFull}) vs. Later
          </p>
          <div className="grid grid-cols-2 gap-2.5 w-full max-w-full">
            <div className="rounded-lg bg-[#192028] border border-white/[0.06] px-2.5 py-2 min-w-0 space-y-1 tabular-nums">
              <p className="text-[11px] text-[#9aa6b5] truncate">Avg sessions/day</p>
              <div className="flex items-baseline justify-between gap-1 text-xs">
                <span className="text-[#9aa6b5]">Early</span>
                <span className="font-mono font-semibold text-[#f2f4f7]">
                  {momentum.earlyVsLaterWeekday.early.avgSessions.toFixed(1)}{' '}
                  <span className="font-sans font-normal text-[11px] text-[#8492a3]">
                    ({momentum.earlyVsLaterWeekday.early.dayCount}d)
                  </span>
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-1 text-xs">
                <span className="text-[#9aa6b5]">Later</span>
                <span className="font-mono font-semibold text-[#f2f4f7]">
                  {momentum.earlyVsLaterWeekday.later.avgSessions.toFixed(1)}{' '}
                  <span className="font-sans font-normal text-[11px] text-[#8492a3]">
                    ({momentum.earlyVsLaterWeekday.later.dayCount}d)
                  </span>
                </span>
              </div>
            </div>

            <div className="rounded-lg bg-[#192028] border border-white/[0.06] px-2.5 py-2 min-w-0 space-y-1 tabular-nums">
              <p className="text-[11px] text-[#9aa6b5] truncate">Avg Mood</p>
              <div className="flex items-baseline justify-between gap-1 text-xs">
                <span className="text-[#9aa6b5]">Early</span>
                <span className="font-mono font-semibold text-[#bae6fd]">
                  {momentum.earlyVsLaterWeekday.early.avgMood !== null
                    ? momentum.earlyVsLaterWeekday.early.avgMood.toFixed(1)
                    : '—'}
                  {momentum.earlyVsLaterWeekday.early.moodDays > 0 && (
                    <span className="font-sans font-normal text-[11px] text-[#8492a3]">
                      {' '}
                      ({momentum.earlyVsLaterWeekday.early.moodDays}d)
                    </span>
                  )}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-1 text-xs">
                <span className="text-[#9aa6b5]">Later</span>
                <span className="font-mono font-semibold text-[#bae6fd]">
                  {momentum.earlyVsLaterWeekday.later.avgMood !== null
                    ? momentum.earlyVsLaterWeekday.later.avgMood.toFixed(1)
                    : '—'}
                  {momentum.earlyVsLaterWeekday.later.moodDays > 0 && (
                    <span className="font-sans font-normal text-[11px] text-[#8492a3]">
                      {' '}
                      ({momentum.earlyVsLaterWeekday.later.moodDays}d)
                    </span>
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Momentum & Mood Comparison Footer Line */}
      <p className="mt-2 text-xs text-[#9aa6b5] leading-snug tabular-nums">
        {momentum.earlyVsLaterWeekday
          ? `Comparing early (<${launchFull}) vs. later weekday starts across this ${timeframeLabel} window.`
          : `Need 2+ early and 2+ later weekdays in this ${timeframeLabel} window to compare momentum & mood.`}
        {momentum.todUntimedTotal > 0 && (
          <span className="text-[#8492a3]">
            {' '}
            · {momentum.todUntimedTotal} untimed excluded
          </span>
        )}
      </p>
    </section>
  );
};
