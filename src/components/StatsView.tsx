import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { DaySummary } from '../hooks/useAppStore';
import { ActivityLog, ENERGY_LABELS, EnergyScore, MOOD_LABELS, MoodScore } from '../types';
import {
  addDays,
  formatReadableDate,
  formatShortDayLabel,
  formatShortWeekLabel,
  getTodayKey,
  getWeekStartKey,
} from '../utils/dates';
import { TimeOfDayMomentumCard } from './TimeOfDayMomentumCard';
import { WeeklyReportModal } from './WeeklyReportModal';

interface StatsViewProps {
  logs: ActivityLog[];
  moods: Record<string, MoodScore>;
  energy: Record<string, EnergyScore>;
  sleepHours: Record<string, number>;
  daySummaries: Record<string, DaySummary>;
}

function formatSleepHours(hours: number): string {
  return `${Number(hours.toFixed(2))}h`;
}

function buildRoundedTopBarPath(
  xLeft: number,
  yTop: number,
  width: number,
  yBottom: number,
  maxRadius = 4
): string {
  const height = Math.max(0, yBottom - yTop);
  const r = Math.min(maxRadius, width / 2, height);
  const xRight = xLeft + width;
  return (
    `M ${xLeft.toFixed(1)} ${yBottom.toFixed(1)} ` +
    `L ${xLeft.toFixed(1)} ${(yTop + r).toFixed(1)} ` +
    `Q ${xLeft.toFixed(1)} ${yTop.toFixed(1)} ${(xLeft + r).toFixed(1)} ${yTop.toFixed(1)} ` +
    `L ${(xRight - r).toFixed(1)} ${yTop.toFixed(1)} ` +
    `Q ${xRight.toFixed(1)} ${yTop.toFixed(1)} ${xRight.toFixed(1)} ${(yTop + r).toFixed(1)} ` +
    `L ${xRight.toFixed(1)} ${yBottom.toFixed(1)} Z`
  );
}

interface WeekBucket {
  weekStart: string;
  label: string;
  accMinutes: number;
  pleMinutes: number;
  accAvgDiff: number | null;
  pleAvgDiff: number | null;
  accCheckDays: number;
  pleCheckDays: number;
}

export const StatsView: React.FC<StatsViewProps> = ({
  logs,
  moods,
  energy,
  sleepHours,
  daySummaries,
}) => {
  const [moodRange, setMoodRange] = useState<14 | 30>(14);
  const [selectedWeekIndex, setSelectedWeekIndex] = useState<number>(5);
  const [selectedMoodIndex, setSelectedMoodIndex] = useState<number | null>(null);
  const [weeklyReportOpen, setWeeklyReportOpen] = useState(false);
  const moodChartWrapRef = useRef<HTMLDivElement | null>(null);
  const [moodChartWidth, setMoodChartWidth] = useState<number>(312);

  useEffect(() => {
    const el = moodChartWrapRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.max(260, Math.round(el.getBoundingClientRect().width));
      setMoodChartWidth((prev) => (prev === next ? prev : next));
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

  const weeklyChartWrapRef = useRef<HTMLDivElement | null>(null);
  const diffChartWrapRef = useRef<HTMLDivElement | null>(null);
  const [weeklyChartWidth, setWeeklyChartWidth] = useState<number>(312);
  const [diffChartWidth, setDiffChartWidth] = useState<number>(312);

  useEffect(() => {
    const weeklyEl = weeklyChartWrapRef.current;
    const diffEl = diffChartWrapRef.current;
    if (!weeklyEl && !diffEl) return;

    const updateWidths = () => {
      if (weeklyEl) {
        const nextW = Math.max(260, Math.round(weeklyEl.getBoundingClientRect().width));
        setWeeklyChartWidth((prev) => (prev === nextW ? prev : nextW));
      }
      if (diffEl) {
        const nextD = Math.max(260, Math.round(diffEl.getBoundingClientRect().width));
        setDiffChartWidth((prev) => (prev === nextD ? prev : nextD));
      }
    };

    updateWidths();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => updateWidths());
      if (weeklyEl) ro.observe(weeklyEl);
      if (diffEl) ro.observe(diffEl);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateWidths);
    return () => window.removeEventListener('resize', updateWidths);
  }, []);

  const todayKey = getTodayKey();

  // Build 6 week-over-week buckets ending with current week
  const weeks = useMemo<WeekBucket[]>(() => {
    const currentWeekStart = getWeekStartKey(todayKey);
    const list: WeekBucket[] = [];

    for (let offset = -5; offset <= 0; offset++) {
      const weekStart = addDays(currentWeekStart, offset * 7);
      const weekEnd = addDays(weekStart, 6);

      let accMinutes = 0;
      let pleMinutes = 0;
      let accDiffSum = 0;
      let accDiffCount = 0;
      let pleDiffSum = 0;
      let pleDiffCount = 0;

      for (const log of logs) {
        if (log.date >= weekStart && log.date <= weekEnd) {
          if (log.category === 'accomplishment') {
            accMinutes += log.minutes;
            if (log.minutes > 0 || !log.isCompletion) {
              accDiffSum += log.difficulty;
              accDiffCount += 1;
            }
          } else {
            pleMinutes += log.minutes;
            pleDiffSum += log.difficulty;
            pleDiffCount += 1;
          }
        }
      }

      let accCheckDays = 0;
      let pleCheckDays = 0;
      for (let d = 0; d < 7; d++) {
        const dk = addDays(weekStart, d);
        const s = daySummaries[dk];
        if (s?.hasAccomplishmentCheck) accCheckDays += 1;
        if (s?.hasPleasureCheck) pleCheckDays += 1;
      }

      list.push({
        weekStart,
        label: offset === 0 ? 'This wk' : formatShortWeekLabel(weekStart),
        accMinutes,
        pleMinutes,
        accAvgDiff: accDiffCount > 0 ? Number((accDiffSum / accDiffCount).toFixed(1)) : null,
        pleAvgDiff: pleDiffCount > 0 ? Number((pleDiffSum / pleDiffCount).toFixed(1)) : null,
        accCheckDays,
        pleCheckDays,
      });
    }

    return list;
  }, [logs, daySummaries, todayKey]);

  // Daily mood, energy & sleep series for last 14 or 30 days
  const dailyPoints = useMemo(() => {
    const arr: {
      dateKey: string;
      label: string;
      mood: MoodScore | null;
      energy: EnergyScore | null;
      sleep: number | null;
    }[] = [];
    for (let i = moodRange - 1; i >= 0; i--) {
      const dk = addDays(todayKey, -i);
      const rawSleep = sleepHours[dk];
      const sleep =
        typeof rawSleep === 'number' && Number.isFinite(rawSleep) ? rawSleep : null;
      arr.push({
        dateKey: dk,
        label: formatShortDayLabel(dk),
        mood: moods[dk] ?? null,
        energy: energy[dk] ?? null,
        sleep,
      });
    }
    return arr;
  }, [moods, energy, sleepHours, moodRange, todayKey]);

  const activeWeek = weeks[selectedWeekIndex] ?? weeks[weeks.length - 1];
  const prevWeek = weeks[Math.max(0, selectedWeekIndex - 1)];

  const maxWeekMinutes = Math.max(
    30,
    ...weeks.map((w) => Math.max(w.accMinutes, w.pleMinutes))
  );
  // Round nice ceiling to nearest 15 or 30
  const yMaxMin = Math.ceil(maxWeekMinutes / 30) * 30;

  const ratedMoods = dailyPoints.filter((p) => p.mood !== null);
  const ratedEnergy = dailyPoints.filter((p) => p.energy !== null);
  const loggedSleep = dailyPoints.filter((p) => p.sleep !== null);
  const avgMood =
    ratedMoods.length > 0
      ? (ratedMoods.reduce((sum, p) => sum + (p.mood ?? 0), 0) / ratedMoods.length).toFixed(1)
      : null;
  const avgEnergy =
    ratedEnergy.length > 0
      ? (ratedEnergy.reduce((sum, p) => sum + (p.energy ?? 0), 0) / ratedEnergy.length).toFixed(1)
      : null;
  const avgSleep =
    loggedSleep.length > 0
      ? `${(loggedSleep.reduce((sum, p) => sum + (p.sleep ?? 0), 0) / loggedSleep.length).toFixed(1)}h`
      : null;

  const activeMoodPoint =
    selectedMoodIndex !== null && dailyPoints[selectedMoodIndex]
      ? dailyPoints[selectedMoodIndex]
      : [...dailyPoints]
          .reverse()
          .find((p) => p.mood !== null || p.energy !== null || p.sleep !== null) ?? null;

  // Helpers for line chart paths
  const buildPolylineSegments = (
    values: (number | null)[],
    width: number,
    height: number,
    padLeft: number,
    padTop: number,
    padRight = padLeft,
    padBottom = padTop
  ) => {
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const stepX = values.length > 1 ? plotW / (values.length - 1) : 0;

    const coords = values.map((v, i) => {
      if (v === null) return null;
      const x = padLeft + i * stepX;
      const y = padTop + plotH - ((v - 1) / 4) * plotH;
      return { x, y, v, i };
    });

    const segments: string[] = [];
    let current: string[] = [];
    for (const pt of coords) {
      if (pt) {
        current.push(`${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
      } else if (current.length > 0) {
        if (current.length > 1) segments.push(current.join(' '));
        current = [];
      }
    }
    if (current.length > 1) segments.push(current.join(' '));

    return { coords, segments };
  };

  // Weekly Minutes chart coordinates (1:1 CSS pixels matching Average Difficulty)
  const weeklyChartW = weeklyChartWidth;
  const weeklyChartH = Math.max(132, Math.min(240, Math.round(weeklyChartW * 0.42)));
  const weeklyAxisLeft = yMaxMin >= 1000 ? 34 : yMaxMin >= 100 ? 28 : 22;
  const weeklyAxisRight = 6;
  const weeklyPadTop = 13;
  const weeklyPadBottom = 25;
  const weeklyPlotH = weeklyChartH - weeklyPadTop - weeklyPadBottom;
  const weeklyBottomY = weeklyChartH - weeklyPadBottom;
  const weeklyInnerSpan = Math.max(120, weeklyChartW - weeklyAxisLeft - weeklyAxisRight);
  const weeklySlotW = weeklyInnerSpan / Math.max(1, weeks.length);

  const yForWeeklyMin = (mins: number) =>
    weeklyBottomY - (Math.max(0, Math.min(yMaxMin, mins)) / Math.max(1, yMaxMin)) * weeklyPlotH;

  const accMinCoords = weeks.map((w, idx) => ({
    x: weeklyAxisLeft + (idx + 0.5) * weeklySlotW,
    y: yForWeeklyMin(w.accMinutes),
  }));
  const pleMinCoords = weeks.map((w, idx) => ({
    x: weeklyAxisLeft + (idx + 0.5) * weeklySlotW,
    y: yForWeeklyMin(w.pleMinutes),
  }));
  const accMinPolyline = accMinCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const pleMinPolyline = pleMinCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  // Average Difficulty chart coordinates (1:1 CSS pixels matching Daily Mood, Energy & Sleep)
  const diffChartW = diffChartWidth;
  const diffChartH = Math.max(132, Math.min(240, Math.round(diffChartW * 0.42)));
  const diffAxisLeft = 16;
  const diffAxisRight = 6;
  const diffPadTop = 13;
  const diffPadBottom = 24;
  const diffPlotH = diffChartH - diffPadTop - diffPadBottom;
  const diffBottomY = diffChartH - diffPadBottom;
  const diffInnerSpan = Math.max(120, diffChartW - diffAxisLeft - diffAxisRight);
  const diffSlotW = diffInnerSpan / Math.max(1, weeks.length);
  const diffPlotLeft = diffAxisLeft + diffSlotW / 2;
  const diffPlotRight = diffAxisRight + diffSlotW / 2;

  const accDiffGraph = buildPolylineSegments(
    weeks.map((w) => w.accAvgDiff),
    diffChartW,
    diffChartH,
    diffPlotLeft,
    diffPadTop,
    diffPlotRight,
    diffPadBottom
  );
  const pleDiffGraph = buildPolylineSegments(
    weeks.map((w) => w.pleAvgDiff),
    diffChartW,
    diffChartH,
    diffPlotLeft,
    diffPadTop,
    diffPlotRight,
    diffPadBottom
  );

  // Dynamic Sleep right-hand Y-axis bounds (defaults 4h–10h, expands automatically if < 4 or > 10)
  const { sleepAxisMin, sleepAxisMax, sleepAxisTicks } = useMemo(() => {
    let minVal = 4;
    let maxVal = 10;
    if (loggedSleep.length > 0) {
      const dataMin = Math.min(...loggedSleep.map((p) => p.sleep as number));
      const dataMax = Math.max(...loggedSleep.map((p) => p.sleep as number));
      if (dataMin < 4) {
        minVal = Math.max(0, Math.floor(dataMin / 2) * 2);
      }
      if (dataMax > 10) {
        maxVal = Math.min(24, Math.ceil(dataMax / 2) * 2);
      }
    }
    if (maxVal <= minVal) {
      maxVal = minVal + 6;
    }

    let ticks: number[];
    if (minVal === 4 && maxVal === 10) {
      ticks = [4, 6, 8, 10];
    } else {
      const span = maxVal - minVal;
      const rawTicks = [
        minVal,
        Math.round(minVal + span / 3),
        Math.round(minVal + (span * 2) / 3),
        maxVal,
      ];
      ticks = Array.from(new Set(rawTicks)).sort((a, b) => a - b);
    }

    return { sleepAxisMin: minVal, sleepAxisMax: maxVal, sleepAxisTicks: ticks };
  }, [loggedSleep]);

  // Mood, Energy & Sleep chart coordinates (1:1 CSS pixels; dual Y-axis: 1–5 left, Sleep hours right)
  const is14DayView = moodRange === 14;
  const moodChartW = moodChartWidth;
  const moodChartH = Math.max(132, Math.min(240, Math.round(moodChartW * 0.42)));
  const moodAxisLeft = 16;
  const moodAxisRight = sleepAxisMax >= 10 ? 30 : 24;
  const moodInnerSpan = Math.max(120, moodChartW - moodAxisLeft - moodAxisRight);
  const moodSlotW = moodInnerSpan / Math.max(1, dailyPoints.length);
  const moodPlotLeft = moodAxisLeft + moodSlotW / 2;
  const moodPlotRight = moodAxisRight + moodSlotW / 2;
  const moodPadTop = 13;
  const moodPadBottom = 24;
  const moodPlotH = moodChartH - moodPadTop - moodPadBottom;
  const moodBottomY = moodChartH - moodPadBottom;

  const sleepToY = (hours: number) => {
    const clamped = Math.max(sleepAxisMin, Math.min(sleepAxisMax, hours));
    const frac = (clamped - sleepAxisMin) / Math.max(1, sleepAxisMax - sleepAxisMin);
    return moodPadTop + moodPlotH - frac * moodPlotH;
  };

  const moodGraph = buildPolylineSegments(
    dailyPoints.map((p) => p.mood),
    moodChartW,
    moodChartH,
    moodPlotLeft,
    moodPadTop,
    moodPlotRight,
    moodPadBottom
  );
  const energyGraph = buildPolylineSegments(
    dailyPoints.map((p) => p.energy),
    moodChartW,
    moodChartH,
    moodPlotLeft,
    moodPadTop,
    moodPlotRight,
    moodPadBottom
  );

  // Build area path for mood chart when >= 2 points exist
  const moodDefinedCoords = moodGraph.coords.filter(
    (c): c is { x: number; y: number; v: number; i: number } => c !== null
  );
  const moodAreaPath =
    moodDefinedCoords.length >= 2
      ? `M ${moodDefinedCoords[0].x.toFixed(1)} ${moodBottomY.toFixed(1)} ` +
        moodDefinedCoords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ') +
        ` L ${moodDefinedCoords[moodDefinedCoords.length - 1].x.toFixed(1)} ${moodBottomY.toFixed(1)} Z`
      : '';

  const thisWeek = weeks[weeks.length - 1];
  const lastWeek = weeks[weeks.length - 2];

  return (
    <div className="space-y-2.5 sm:space-y-4 w-full max-w-full overflow-x-hidden">
      {/* Stats Top Bar with Weekly Report Entry Point */}
      <div className="flex items-center justify-between gap-2.5 min-w-0">
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-bold text-[#f2f4f7] tracking-tight truncate">
            Stats &amp; Trends
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setWeeklyReportOpen(true)}
          className="min-h-[38px] px-3 rounded-xl bg-[#192028] border border-white/[0.12] text-xs sm:text-sm font-semibold text-[#f2f4f7] hover:bg-[#212a34] hover:border-white/[0.2] active:scale-[0.98] transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FileText className="w-4 h-4 text-[#7cbce6] shrink-0" aria-hidden="true" />
          <span>Weekly Report</span>
        </button>
      </div>

      {/* Compact Top Snapshot: Side-by-Side Weekly Totals + Tight Averages Strip */}
      <div className="space-y-2 w-full max-w-full">
        <div className="grid grid-cols-2 gap-2 w-full max-w-full">
          <div className="rounded-xl sm:rounded-2xl bg-[#192028] border border-white/[0.08] px-3 py-2.5 min-w-0 space-y-0.5 leading-tight">
            <div className="flex items-baseline justify-between gap-1 min-w-0">
              <span className="text-xs font-medium text-[#d68563] truncate">Accomplishment</span>
              <span className="text-[10px] text-[#8492a3] whitespace-nowrap shrink-0">This wk</span>
            </div>
            <div className="pt-0.5 flex items-baseline justify-between gap-1 min-w-0">
              <span className="font-mono text-xl sm:text-2xl font-semibold text-[#f2f4f7] tabular-nums leading-tight">
                {thisWeek.accMinutes}
                <span className="ml-0.5 text-[11px] font-sans font-normal text-[#9aa6b5]">m</span>
              </span>
              <span className="text-[11px] text-[#9aa6b5] tabular-nums whitespace-nowrap shrink-0">
                Prev {lastWeek.accMinutes}m
              </span>
            </div>
            <p className="text-[11px] text-[#8492a3] tabular-nums leading-tight truncate">
              {thisWeek.accCheckDays}/7 checkmark days
            </p>
          </div>

          <div className="rounded-xl sm:rounded-2xl bg-[#192028] border border-white/[0.08] px-3 py-2.5 min-w-0 space-y-0.5 leading-tight">
            <div className="flex items-baseline justify-between gap-1 min-w-0">
              <span className="text-xs font-medium text-[#85ab8e] truncate">Pleasure</span>
              <span className="text-[10px] text-[#8492a3] whitespace-nowrap shrink-0">This wk</span>
            </div>
            <div className="pt-0.5 flex items-baseline justify-between gap-1 min-w-0">
              <span className="font-mono text-xl sm:text-2xl font-semibold text-[#f2f4f7] tabular-nums leading-tight">
                {thisWeek.pleMinutes}
                <span className="ml-0.5 text-[11px] font-sans font-normal text-[#9aa6b5]">m</span>
              </span>
              <span className="text-[11px] text-[#9aa6b5] tabular-nums whitespace-nowrap shrink-0">
                Prev {lastWeek.pleMinutes}m
              </span>
            </div>
            <p className="text-[11px] text-[#8492a3] tabular-nums leading-tight truncate">
              {thisWeek.pleCheckDays}/7 checkmark days
            </p>
          </div>
        </div>

        <div className="rounded-xl sm:rounded-2xl bg-[#192028] border border-white/[0.08] px-3 py-2.5 min-w-0">
          <div className="flex items-baseline justify-between gap-2 mb-1.5 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9aa6b5] shrink-0">
              Averages ({moodRange}d)
            </span>
            <span className="text-[11px] text-[#8492a3] tabular-nums truncate">
              {ratedMoods.length}m · {ratedEnergy.length}e · {loggedSleep.length}s days
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 w-full max-w-full">
            <div className="min-w-0">
              <p className="font-mono text-xl xl:text-2xl font-semibold text-[#bae6fd] tabular-nums leading-tight">
                {avgMood ?? '—'}
              </p>
              <p className="text-[11px] font-medium text-[#9aa6b5] leading-tight truncate">Mood</p>
            </div>
            <div className="min-w-0">
              <p className="font-mono text-xl xl:text-2xl font-semibold text-[#c4b5fd] tabular-nums leading-tight">
                {avgEnergy ?? '—'}
              </p>
              <p className="text-[11px] font-medium text-[#9aa6b5] leading-tight truncate">Energy</p>
            </div>
            <div className="min-w-0">
              <p className="font-mono text-xl xl:text-2xl font-semibold text-[#7cc8ca] tabular-nums leading-tight">
                {avgSleep ?? '—'}
              </p>
              <p className="text-[11px] font-medium text-[#9aa6b5] leading-tight truncate">Sleep</p>
            </div>
          </div>
        </div>
      </div>

      {/* Chart C: Daily Mood, Energy & Sleep Trend */}
      <section
        aria-label="Daily mood, energy, and sleep trend"
        className="rounded-2xl bg-[#192028] border border-white/[0.08] px-3 py-3.5 sm:p-5 w-full max-w-full min-w-0 overflow-hidden"
      >
        <h2 className="text-base font-bold text-[#f2f4f7]">Daily Mood, Energy &amp; Sleep</h2>

        <div
          ref={moodChartWrapRef}
          className="mt-2.5 -mx-1 sm:mx-0 min-w-0"
        >
          <svg
            viewBox={`0 0 ${moodChartW} ${moodChartH}`}
            className="w-full h-auto block overflow-visible"
            role="img"
            aria-label="Daily mood, energy, and sleep trend chart"
          >
            <defs>
              <linearGradient id="moodAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3d88ba" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#3d88ba" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Left Y-axis gridlines & labels (Mood / Energy 1–5) */}
            {[1, 2, 3, 4, 5].map((lvl) => {
              const y = moodPadTop + moodPlotH - ((lvl - 1) / 4) * moodPlotH;
              return (
                <g key={lvl}>
                  <line
                    x1={moodAxisLeft}
                    y1={y}
                    x2={moodChartW - moodAxisRight}
                    y2={y}
                    stroke="rgba(255,255,255,0.09)"
                    strokeDasharray={lvl === 1 ? undefined : '3 4'}
                  />
                  <text
                    x={moodAxisLeft - 4}
                    y={y + 4}
                    textAnchor="end"
                    fill="#a3b1c2"
                    fontSize="11.5"
                    fontWeight="500"
                    fontFamily="Space Mono, monospace"
                  >
                    {lvl}
                  </text>
                </g>
              );
            })}

            {/* Right Y-axis labels (Sleep hours) */}
            {sleepAxisTicks.map((hr) => {
              const y = sleepToY(hr);
              return (
                <text
                  key={`sleep-tick-${hr}`}
                  x={moodChartW - moodAxisRight + 5}
                  y={y + 4}
                  textAnchor="start"
                  fill="#7cc8ca"
                  fillOpacity="0.95"
                  fontSize="11"
                  fontWeight="500"
                  fontFamily="Space Mono, monospace"
                >
                  {hr}h
                </text>
              );
            })}

            {/* Sleep translucent vertical bars (behind Mood & Energy lines; omitted when unlogged) */}
            {dailyPoints.map((pt, idx) => {
              if (pt.sleep === null) return null;
              const x = moodAxisLeft + (idx + 0.5) * moodSlotW;
              const barW = moodSlotW * (is14DayView ? 0.68 : 0.64);
              const rawTopY = sleepToY(pt.sleep);
              const barTopY = Math.min(rawTopY, moodBottomY - 5);
              const isSelected = activeMoodPoint?.dateKey === pt.dateKey;
              return (
                <path
                  key={`sleep-bar-${pt.dateKey}`}
                  d={buildRoundedTopBarPath(
                    x - barW / 2,
                    barTopY,
                    barW,
                    moodBottomY,
                    is14DayView ? 3.5 : 2.5
                  )}
                  fill="#6db9bb"
                  fillOpacity={isSelected ? 0.48 : 0.30}
                />
              );
            })}

            {moodAreaPath && <path d={moodAreaPath} fill="url(#moodAreaGrad)" />}

            {/* Mood line (#3d88ba) */}
            {moodGraph.segments.map((pts, i) => (
              <polyline
                key={`mood-seg-${i}`}
                fill="none"
                stroke="#3d88ba"
                strokeWidth={is14DayView ? 2.75 : 2}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={pts}
              />
            ))}

            {/* Energy line (#c4b5fd) */}
            {energyGraph.segments.map((pts, i) => (
              <polyline
                key={`energy-seg-${i}`}
                fill="none"
                stroke="#c4b5fd"
                strokeWidth={is14DayView ? 2.75 : 2}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={pts}
              />
            ))}

            {dailyPoints.map((pt, idx) => {
              const x = moodAxisLeft + (idx + 0.5) * moodSlotW;
              const moodCoord = moodGraph.coords[idx];
              const energyCoord = energyGraph.coords[idx];
              const hasAny = pt.mood !== null || pt.energy !== null || pt.sleep !== null;
              const isSelected = activeMoodPoint?.dateKey === pt.dateKey && hasAny;
              const lastIdx = dailyPoints.length - 1;
              const tickStep = is14DayView ? 3 : 6;
              const minEndGap = is14DayView ? 2 : 4;
              const showLabel =
                idx === 0 ||
                idx === lastIdx ||
                (idx % tickStep === 0 && lastIdx - idx >= minEndGap);

              const energyHalf = isSelected
                ? is14DayView
                  ? 5.8
                  : 4.0
                : is14DayView
                  ? 5.2
                  : 3.5;
              const energyHaloHalf = is14DayView ? 7.6 : 5.5;
              const moodRadius = isSelected
                ? is14DayView
                  ? 4.8
                  : 3.5
                : is14DayView
                  ? 4.2
                  : 3.0;
              const moodHaloRadius = is14DayView ? 6.4 : 4.8;

              return (
                <g
                  key={pt.dateKey}
                  onClick={() => hasAny && setSelectedMoodIndex(idx)}
                  onMouseEnter={() => hasAny && setSelectedMoodIndex(idx)}
                  className={hasAny ? 'cursor-pointer' : undefined}
                >
                  {hasAny && (
                    <rect
                      x={x - moodSlotW / 2}
                      y={moodPadTop - 8}
                      width={moodSlotW}
                      height={moodPlotH + 16}
                      fill="transparent"
                    />
                  )}
                  {isSelected && (
                    <line
                      x1={x}
                      y1={moodPadTop - 2}
                      x2={x}
                      y2={moodBottomY}
                      stroke="rgba(255, 255, 255, 0.22)"
                      strokeWidth="1.5"
                    />
                  )}
                  {energyCoord && isSelected && (
                    <polygon
                      points={`${energyCoord.x},${energyCoord.y - energyHaloHalf} ${energyCoord.x + energyHaloHalf},${energyCoord.y} ${energyCoord.x},${energyCoord.y + energyHaloHalf} ${energyCoord.x - energyHaloHalf},${energyCoord.y}`}
                      fill="none"
                      stroke="#c4b5fd"
                      strokeWidth={is14DayView ? 1.5 : 1.25}
                      strokeOpacity="0.75"
                    />
                  )}
                  {energyCoord && (
                    <polygon
                      points={`${energyCoord.x},${energyCoord.y - energyHalf} ${energyCoord.x + energyHalf},${energyCoord.y} ${energyCoord.x},${energyCoord.y + energyHalf} ${energyCoord.x - energyHalf},${energyCoord.y}`}
                      fill="#c4b5fd"
                      stroke="#192028"
                      strokeWidth={is14DayView ? 1.6 : 1.3}
                      strokeLinejoin="round"
                    />
                  )}
                  {moodCoord && isSelected && (
                    <circle
                      cx={moodCoord.x}
                      cy={moodCoord.y}
                      r={moodHaloRadius}
                      fill="none"
                      stroke="#7cbce6"
                      strokeWidth={is14DayView ? 1.6 : 1.35}
                      strokeOpacity="0.85"
                    />
                  )}
                  {moodCoord && (
                    <circle
                      cx={moodCoord.x}
                      cy={moodCoord.y}
                      r={moodRadius}
                      fill="#3d88ba"
                      stroke="#192028"
                      strokeWidth={is14DayView ? 1.75 : 1.35}
                    />
                  )}
                  {showLabel && (
                    <text
                      x={x}
                      y={moodBottomY + 18}
                      textAnchor="middle"
                      fill={isSelected ? '#d9e0e8' : '#9aa6b5'}
                      fontSize="10.5"
                      fontWeight={isSelected ? '600' : '500'}
                      fontFamily="Space Mono, monospace"
                    >
                      {pt.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Legend & range toggle */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 text-xs text-[#9aa6b5]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#3d88ba]" aria-hidden="true" />
              <span>Mood</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rotate-45 bg-[#c4b5fd]" aria-hidden="true" />
              <span>Energy</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-3 w-2 rounded-t-[2px] bg-[#6db9bb]/45 border border-[#7cc8ca]/60"
                aria-hidden="true"
              />
              <span>Sleep</span>
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#12161b] border border-white/[0.08] shrink-0">
            {([14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => {
                  setMoodRange(days);
                  setSelectedMoodIndex(null);
                }}
                className={`min-h-[34px] sm:min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                  moodRange === days
                    ? 'bg-[#3d88ba] text-white'
                    : 'text-[#9aa6b5] hover:text-[#f2f4f7]'
                }`}
              >
                {days} Days
              </button>
            ))}
          </div>
        </div>

        {/* Selected day readout / tooltip */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#12161b] px-3.5 py-2.5 text-xs tabular-nums min-w-0">
          {activeMoodPoint &&
          (activeMoodPoint.mood !== null ||
            activeMoodPoint.energy !== null ||
            activeMoodPoint.sleep !== null) ? (
            <>
              <span className="font-medium text-[#f2f4f7]">
                {formatReadableDate(activeMoodPoint.dateKey)}
              </span>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="text-[#7cbce6] font-mono">
                  Mood:{' '}
                  {activeMoodPoint.mood
                    ? `${activeMoodPoint.mood}/5 · ${MOOD_LABELS[activeMoodPoint.mood]}`
                    : '—'}
                </span>
                <span aria-hidden="true" className="text-[#556170]">·</span>
                <span className="text-[#c4b5fd] font-mono">
                  Energy:{' '}
                  {activeMoodPoint.energy
                    ? `${activeMoodPoint.energy}/5 · ${ENERGY_LABELS[activeMoodPoint.energy]}`
                    : '—'}
                </span>
                <span aria-hidden="true" className="text-[#556170]">·</span>
                <span className="text-[#7cc8ca] font-mono">
                  Sleep:{' '}
                  {activeMoodPoint.sleep !== null
                    ? formatSleepHours(activeMoodPoint.sleep)
                    : '—'}
                </span>
              </div>
            </>
          ) : (
            <span className="text-[#9aa6b5]">
              No mood, energy, or sleep entries recorded in the last {moodRange} days yet. Log them on the Calendar tab.
            </span>
          )}
        </div>

        <p className="mt-2 text-xs text-[#9aa6b5]">
          Compare daily mood and energy lines against sleep duration bars
        </p>
      </section>

      {/* Time of Day & Start Momentum */}
      <TimeOfDayMomentumCard logs={logs} moods={moods} />

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-5 min-w-0">
        {/* Chart A: Week-over-Week Minutes (Accomplishment vs Pleasure) */}
        <section
          aria-label="Weekly Accomplishment versus Pleasure minutes"
          className="rounded-2xl bg-[#192028] border border-white/[0.08] px-3 py-3.5 sm:p-5 w-full max-w-full min-w-0 overflow-hidden"
        >
          <h2 className="text-base font-bold text-[#f2f4f7]">Weekly Minutes</h2>

          {/* Two-Line Chart SVG */}
          <div ref={weeklyChartWrapRef} className="mt-2.5 -mx-1 sm:mx-0 min-w-0">
            <svg
              viewBox={`0 0 ${weeklyChartW} ${weeklyChartH}`}
              className="w-full h-auto block overflow-visible"
              role="img"
              aria-label="Line chart of weekly minutes"
            >
              {/* Horizontal gridlines */}
              {[0, 0.5, 1].map((frac) => {
                const y = weeklyBottomY - frac * weeklyPlotH;
                const val = Math.round(yMaxMin * frac);
                return (
                  <g key={frac}>
                    <line
                      x1={weeklyAxisLeft}
                      y1={y}
                      x2={weeklyChartW - weeklyAxisRight}
                      y2={y}
                      stroke="rgba(255,255,255,0.09)"
                      strokeDasharray={frac === 0 ? undefined : '3 4'}
                    />
                    <text
                      x={weeklyAxisLeft - 4}
                      y={y + 4}
                      textAnchor="end"
                      fill="#a3b1c2"
                      fontSize="11.5"
                      fontWeight="500"
                      fontFamily="Space Mono, monospace"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Accomplishment line */}
              {accMinCoords.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#d68563"
                  strokeWidth={2.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={accMinPolyline}
                />
              )}

              {/* Pleasure line */}
              {pleMinCoords.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#85ab8e"
                  strokeWidth={2.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={pleMinPolyline}
                />
              )}

              {/* Interactive vertical week columns + points */}
              {weeks.map((w, idx) => {
                const x = weeklyAxisLeft + (idx + 0.5) * weeklySlotW;
                const accPt = accMinCoords[idx];
                const plePt = pleMinCoords[idx];
                const isSelected = idx === selectedWeekIndex;
                const pleHalf = isSelected ? 5.8 : 5.2;
                const pleHaloHalf = 7.6;
                const accRadius = isSelected ? 4.8 : 4.2;
                const accHaloRadius = 6.4;

                return (
                  <g
                    key={w.weekStart}
                    onClick={() => setSelectedWeekIndex(idx)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x - weeklySlotW / 2}
                      y={weeklyPadTop - 8}
                      width={weeklySlotW}
                      height={weeklyPlotH + 31}
                      fill="transparent"
                    />
                    {isSelected && (
                      <line
                        x1={x}
                        y1={weeklyPadTop - 2}
                        x2={x}
                        y2={weeklyBottomY}
                        stroke="rgba(255, 255, 255, 0.22)"
                        strokeWidth="1.5"
                      />
                    )}
                    {isSelected && (
                      <polygon
                        points={`${plePt.x},${plePt.y - pleHaloHalf} ${plePt.x + pleHaloHalf},${plePt.y} ${plePt.x},${plePt.y + pleHaloHalf} ${plePt.x - pleHaloHalf},${plePt.y}`}
                        fill="none"
                        stroke="#85ab8e"
                        strokeWidth={1.5}
                        strokeOpacity="0.75"
                      />
                    )}
                    <polygon
                      points={`${plePt.x},${plePt.y - pleHalf} ${plePt.x + pleHalf},${plePt.y} ${plePt.x},${plePt.y + pleHalf} ${plePt.x - pleHalf},${plePt.y}`}
                      fill="#85ab8e"
                      stroke="#192028"
                      strokeWidth={1.6}
                      strokeLinejoin="round"
                    />
                    {isSelected && (
                      <circle
                        cx={accPt.x}
                        cy={accPt.y}
                        r={accHaloRadius}
                        fill="none"
                        stroke="#d68563"
                        strokeWidth={1.6}
                        strokeOpacity="0.85"
                      />
                    )}
                    <circle
                      cx={accPt.x}
                      cy={accPt.y}
                      r={accRadius}
                      fill="#d68563"
                      stroke="#192028"
                      strokeWidth={1.75}
                    />
                    {/* X-axis label */}
                    <text
                      x={x}
                      y={weeklyBottomY + 19}
                      textAnchor="middle"
                      fill={isSelected ? '#f2f4f7' : '#9aa6b5'}
                      fontSize="10.5"
                      fontWeight={isSelected ? '600' : '500'}
                      letterSpacing="-0.04em"
                      fontFamily="Space Mono, monospace"
                    >
                      {w.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Legend */}
          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-[#9aa6b5] min-w-0">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#d68563]" aria-hidden="true" />
              <span>Accomplishment</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rotate-45 bg-[#85ab8e]" aria-hidden="true" />
              <span>Pleasure</span>
            </span>
          </div>

          {/* Selected week detail readout */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#12161b] px-3.5 py-2.5 text-xs tabular-nums min-w-0">
            <span className="font-medium text-[#f2f4f7]">
              Week of {formatShortWeekLabel(activeWeek.weekStart)}
            </span>
            <div className="flex items-center gap-3 text-[#c7d0db]">
              <span className="text-[#d68563] font-mono">{activeWeek.accMinutes}m A</span>
              <span aria-hidden="true" className="text-[#556170]">·</span>
              <span className="text-[#85ab8e] font-mono">{activeWeek.pleMinutes}m P</span>
              {selectedWeekIndex > 0 && (
                <>
                  <span aria-hidden="true" className="text-[#556170]">·</span>
                  <span className="text-[#9aa6b5]">
                    Prev: {prevWeek.accMinutes + prevWeek.pleMinutes}m total
                  </span>
                </>
              )}
            </div>
          </div>

          <p className="mt-2 text-xs text-[#9aa6b5]">
            Accomplishment vs. Pleasure over the last 6 weeks
          </p>
        </section>

        {/* Chart B: Average Difficulty Rating Over Time */}
        <section
          aria-label="Average difficulty rating over time"
          className="rounded-2xl bg-[#192028] border border-white/[0.08] px-3 py-3.5 sm:p-5 w-full max-w-full min-w-0 overflow-hidden"
        >
          <h2 className="text-base font-bold text-[#f2f4f7]">Average Difficulty</h2>

          <div ref={diffChartWrapRef} className="mt-2.5 -mx-1 sm:mx-0 min-w-0">
            <svg
              viewBox={`0 0 ${diffChartW} ${diffChartH}`}
              className="w-full h-auto block overflow-visible"
              role="img"
              aria-label="Line chart of weekly average difficulty ratings"
            >
              {[1, 2, 3, 4, 5].map((lvl) => {
                const y = diffPadTop + diffPlotH - ((lvl - 1) / 4) * diffPlotH;
                return (
                  <g key={lvl}>
                    <line
                      x1={diffAxisLeft}
                      y1={y}
                      x2={diffChartW - diffAxisRight}
                      y2={y}
                      stroke="rgba(255,255,255,0.09)"
                      strokeDasharray={lvl === 1 ? undefined : '3 4'}
                    />
                    <text
                      x={diffAxisLeft - 4}
                      y={y + 4}
                      textAnchor="end"
                      fill="#a3b1c2"
                      fontSize="11.5"
                      fontWeight="500"
                      fontFamily="Space Mono, monospace"
                    >
                      {lvl}
                    </text>
                  </g>
                );
              })}

              {/* Accomplishment lines */}
              {accDiffGraph.segments.map((pts, i) => (
                <polyline
                  key={`acc-seg-${i}`}
                  fill="none"
                  stroke="#d68563"
                  strokeWidth={2.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={pts}
                />
              ))}

              {/* Pleasure lines */}
              {pleDiffGraph.segments.map((pts, i) => (
                <polyline
                  key={`ple-seg-${i}`}
                  fill="none"
                  stroke="#85ab8e"
                  strokeWidth={2.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={pts}
                />
              ))}

              {/* Interactive vertical week columns + points */}
              {weeks.map((w, idx) => {
                const x = diffAxisLeft + (idx + 0.5) * diffSlotW;
                const accPt = accDiffGraph.coords[idx];
                const plePt = pleDiffGraph.coords[idx];
                const isSelected = idx === selectedWeekIndex;
                const pleHalf = isSelected ? 5.8 : 5.2;
                const pleHaloHalf = 7.6;
                const accRadius = isSelected ? 4.8 : 4.2;
                const accHaloRadius = 6.4;

                return (
                  <g
                    key={w.weekStart}
                    onClick={() => setSelectedWeekIndex(idx)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x - diffSlotW / 2}
                      y={diffPadTop - 8}
                      width={diffSlotW}
                      height={diffPlotH + 30}
                      fill="transparent"
                    />
                    {isSelected && (
                      <line
                        x1={x}
                        y1={diffPadTop - 2}
                        x2={x}
                        y2={diffBottomY}
                        stroke="rgba(255, 255, 255, 0.22)"
                        strokeWidth="1.5"
                      />
                    )}
                    {plePt && isSelected && (
                      <polygon
                        points={`${plePt.x},${plePt.y - pleHaloHalf} ${plePt.x + pleHaloHalf},${plePt.y} ${plePt.x},${plePt.y + pleHaloHalf} ${plePt.x - pleHaloHalf},${plePt.y}`}
                        fill="none"
                        stroke="#85ab8e"
                        strokeWidth={1.5}
                        strokeOpacity="0.75"
                      />
                    )}
                    {plePt && (
                      <polygon
                        points={`${plePt.x},${plePt.y - pleHalf} ${plePt.x + pleHalf},${plePt.y} ${plePt.x},${plePt.y + pleHalf} ${plePt.x - pleHalf},${plePt.y}`}
                        fill="#85ab8e"
                        stroke="#192028"
                        strokeWidth={1.6}
                        strokeLinejoin="round"
                      />
                    )}
                    {accPt && isSelected && (
                      <circle
                        cx={accPt.x}
                        cy={accPt.y}
                        r={accHaloRadius}
                        fill="none"
                        stroke="#d68563"
                        strokeWidth={1.6}
                        strokeOpacity="0.85"
                      />
                    )}
                    {accPt && (
                      <circle
                        cx={accPt.x}
                        cy={accPt.y}
                        r={accRadius}
                        fill="#d68563"
                        stroke="#192028"
                        strokeWidth={1.75}
                      />
                    )}
                    <text
                      x={x}
                      y={diffBottomY + 18}
                      textAnchor="middle"
                      fill={isSelected ? '#f2f4f7' : '#9aa6b5'}
                      fontSize="10.5"
                      fontWeight={isSelected ? '600' : '500'}
                      letterSpacing="-0.04em"
                      fontFamily="Space Mono, monospace"
                    >
                      {w.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Legend */}
          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-[#9aa6b5] min-w-0">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#d68563]" aria-hidden="true" />
              <span>Accomplishment</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rotate-45 bg-[#85ab8e]" aria-hidden="true" />
              <span>Pleasure</span>
            </span>
          </div>

          {/* Selected week detail readout */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#12161b] px-3.5 py-2.5 text-xs tabular-nums min-w-0">
            <span className="font-medium text-[#f2f4f7]">
              Week of {formatShortWeekLabel(activeWeek.weekStart)}
            </span>
            <div className="flex items-center gap-3">
              <span className="text-[#d68563] font-mono">
                A: {activeWeek.accAvgDiff !== null ? `${activeWeek.accAvgDiff}/5` : '—'}
              </span>
              <span aria-hidden="true" className="text-[#556170]">·</span>
              <span className="text-[#85ab8e] font-mono">
                P: {activeWeek.pleAvgDiff !== null ? `${activeWeek.pleAvgDiff}/5` : '—'}
              </span>
            </div>
          </div>

          <p className="mt-2 text-xs text-[#9aa6b5]">
            Weekly average effort &amp; difficulty rating (1–5)
          </p>
        </section>
      </div>

      <WeeklyReportModal
        open={weeklyReportOpen}
        onClose={() => setWeeklyReportOpen(false)}
        logs={logs}
        moods={moods}
        energy={energy}
        sleepHours={sleepHours}
      />
    </div>
  );
};
