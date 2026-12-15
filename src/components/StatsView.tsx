import React, { useMemo, useState } from 'react';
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

interface StatsViewProps {
  logs: ActivityLog[];
  moods: Record<string, MoodScore>;
  energy: Record<string, EnergyScore>;
  daySummaries: Record<string, DaySummary>;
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

export const StatsView: React.FC<StatsViewProps> = ({ logs, moods, energy, daySummaries }) => {
  const [moodRange, setMoodRange] = useState<14 | 30>(14);
  const [selectedWeekIndex, setSelectedWeekIndex] = useState<number>(5);
  const [selectedMoodIndex, setSelectedMoodIndex] = useState<number | null>(null);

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

  // Daily mood & energy series for last 14 or 30 days
  const dailyPoints = useMemo(() => {
    const arr: { dateKey: string; label: string; mood: MoodScore | null; energy: EnergyScore | null }[] = [];
    for (let i = moodRange - 1; i >= 0; i--) {
      const dk = addDays(todayKey, -i);
      arr.push({
        dateKey: dk,
        label: formatShortDayLabel(dk),
        mood: moods[dk] ?? null,
        energy: energy[dk] ?? null,
      });
    }
    return arr;
  }, [moods, energy, moodRange, todayKey]);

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
  const avgMood =
    ratedMoods.length > 0
      ? (ratedMoods.reduce((sum, p) => sum + (p.mood ?? 0), 0) / ratedMoods.length).toFixed(1)
      : null;
  const avgEnergy =
    ratedEnergy.length > 0
      ? (ratedEnergy.reduce((sum, p) => sum + (p.energy ?? 0), 0) / ratedEnergy.length).toFixed(1)
      : null;

  const activeMoodPoint =
    selectedMoodIndex !== null && dailyPoints[selectedMoodIndex]
      ? dailyPoints[selectedMoodIndex]
      : [...dailyPoints].reverse().find((p) => p.mood !== null || p.energy !== null) ?? null;

  // Helpers for difficulty line path
  const buildPolylineSegments = (values: (number | null)[], width: number, height: number, padX: number, padY: number) => {
    const plotW = width - padX * 2;
    const plotH = height - padY * 2;
    const stepX = values.length > 1 ? plotW / (values.length - 1) : 0;

    const coords = values.map((v, i) => {
      if (v === null) return null;
      const x = padX + i * stepX;
      const y = padY + plotH - ((v - 1) / 4) * plotH;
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

  const diffChartW = 540;
  const diffChartH = 190;
  const diffPadX = 44;
  const diffPadY = 22;
  const accDiffGraph = buildPolylineSegments(
    weeks.map((w) => w.accAvgDiff),
    diffChartW,
    diffChartH,
    diffPadX,
    diffPadY
  );
  const pleDiffGraph = buildPolylineSegments(
    weeks.map((w) => w.pleAvgDiff),
    diffChartW,
    diffChartH,
    diffPadX,
    diffPadY
  );

  // Mood & Energy chart coordinates
  const moodChartW = 540;
  const moodChartH = 190;
  const moodPadX = 36;
  const moodPadY = 22;
  const moodGraph = buildPolylineSegments(
    dailyPoints.map((p) => p.mood),
    moodChartW,
    moodChartH,
    moodPadX,
    moodPadY
  );
  const energyGraph = buildPolylineSegments(
    dailyPoints.map((p) => p.energy),
    moodChartW,
    moodChartH,
    moodPadX,
    moodPadY
  );

  // Build area path for mood chart when >= 2 points exist
  const moodDefinedCoords = moodGraph.coords.filter(
    (c): c is { x: number; y: number; v: number; i: number } => c !== null
  );
  const moodAreaPath =
    moodDefinedCoords.length >= 2
      ? `M ${moodDefinedCoords[0].x.toFixed(1)} ${(moodChartH - moodPadY).toFixed(1)} ` +
        moodDefinedCoords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ') +
        ` L ${moodDefinedCoords[moodDefinedCoords.length - 1].x.toFixed(1)} ${(moodChartH - moodPadY).toFixed(1)} Z`
      : '';

  const thisWeek = weeks[weeks.length - 1];
  const lastWeek = weeks[weeks.length - 2];

  return (
    <div className="space-y-6">
      {/* Top Weekly Snapshot Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="rounded-2xl bg-[#192028] border border-white/[0.08] p-4">
          <span className="text-xs font-medium text-[#d68563]">Accomplishment · This Week</span>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-[#f2f4f7] tabular-nums">
              {thisWeek.accMinutes} <span className="text-xs font-sans font-normal text-[#9aa6b5]">min</span>
            </span>
            <span className="text-xs text-[#9aa6b5] tabular-nums">
              Last wk: {lastWeek.accMinutes}m
            </span>
          </div>
          <p className="mt-1.5 text-xs text-[#8492a3] tabular-nums">
            {thisWeek.accCheckDays} of 7 checkmark days
          </p>
        </div>

        <div className="rounded-2xl bg-[#192028] border border-white/[0.08] p-4">
          <span className="text-xs font-medium text-[#85ab8e]">Pleasure · This Week</span>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-[#f2f4f7] tabular-nums">
              {thisWeek.pleMinutes} <span className="text-xs font-sans font-normal text-[#9aa6b5]">min</span>
            </span>
            <span className="text-xs text-[#9aa6b5] tabular-nums">
              Last wk: {lastWeek.pleMinutes}m
            </span>
          </div>
          <p className="mt-1.5 text-xs text-[#8492a3] tabular-nums">
            {thisWeek.pleCheckDays} of 7 checkmark days
          </p>
        </div>

        <div className="rounded-2xl bg-[#192028] border border-white/[0.08] p-4">
          <span className="text-xs font-medium text-[#7cbce6]">Mood &amp; Energy ({moodRange}d)</span>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-[#f2f4f7] tabular-nums">
              {avgMood ?? '—'} <span className="text-xs font-sans font-normal text-[#9aa6b5]">mood</span>
            </span>
            <span className="font-mono text-sm font-semibold text-[#a5b4fc] tabular-nums">
              {avgEnergy ?? '—'} <span className="text-xs font-sans font-normal text-[#9aa6b5]">energy</span>
            </span>
          </div>
          <p className="mt-1.5 text-xs text-[#8492a3] tabular-nums">
            {ratedMoods.length}m · {ratedEnergy.length}e days rated
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart A: Week-over-Week Minutes (Accomplishment vs Pleasure) */}
        <section
          aria-label="Weekly Accomplishment versus Pleasure minutes"
          className="rounded-2xl bg-[#192028] border border-white/[0.08] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#f2f4f7]">Weekly Minutes</h2>
              <p className="text-xs text-[#9aa6b5] mt-0.5">
                Accomplishment vs. Pleasure over the last 6 weeks
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#9aa6b5]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#d68563]" aria-hidden="true" />
                <span>Accomplishment</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#85ab8e]" aria-hidden="true" />
                <span>Pleasure</span>
              </span>
            </div>
          </div>

          {/* Selected week detail readout */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#12161b] px-3.5 py-2.5 text-xs tabular-nums">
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

          {/* Grouped Bar Chart SVG */}
          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 540 210" className="w-full h-auto min-w-[300px]" role="img" aria-label="Grouped bar chart of weekly minutes">
              {/* Horizontal gridlines */}
              {[0, 0.5, 1].map((frac) => {
                const y = 172 - frac * 144;
                const val = Math.round(yMaxMin * frac);
                return (
                  <g key={frac}>
                    <line
                      x1="36"
                      y1={y}
                      x2="528"
                      y2={y}
                      stroke="rgba(255,255,255,0.08)"
                      strokeDasharray={frac === 0 ? undefined : '3 4'}
                    />
                    <text
                      x="30"
                      y={y + 4}
                      textAnchor="end"
                      fill="#8492a3"
                      fontSize="11"
                      fontFamily="Space Mono, monospace"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Week bars */}
              {weeks.map((w, idx) => {
                const slotW = (528 - 44) / weeks.length;
                const centerX = 44 + slotW * idx + slotW / 2;
                const barW = 20;
                const gap = 4;
                const accH = Math.max(w.accMinutes > 0 ? 4 : 0, (w.accMinutes / yMaxMin) * 144);
                const pleH = Math.max(w.pleMinutes > 0 ? 4 : 0, (w.pleMinutes / yMaxMin) * 144);
                const isSelected = idx === selectedWeekIndex;

                return (
                  <g
                    key={w.weekStart}
                    onClick={() => setSelectedWeekIndex(idx)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <rect
                        x={centerX - slotW * 0.42}
                        y={18}
                        width={slotW * 0.84}
                        height={160}
                        rx="10"
                        fill="rgba(61, 136, 186, 0.12)"
                      />
                    )}
                    {/* Accomplishment bar */}
                    <rect
                      x={centerX - barW - gap / 2}
                      y={172 - accH}
                      width={barW}
                      height={accH}
                      rx="5"
                      fill="#d68563"
                      opacity={isSelected ? 1 : 0.8}
                    />
                    {/* Pleasure bar */}
                    <rect
                      x={centerX + gap / 2}
                      y={172 - pleH}
                      width={barW}
                      height={pleH}
                      rx="5"
                      fill="#85ab8e"
                      opacity={isSelected ? 1 : 0.8}
                    />
                    {/* X-axis label */}
                    <text
                      x={centerX}
                      y="196"
                      textAnchor="middle"
                      fill={isSelected ? '#f2f4f7' : '#8492a3'}
                      fontSize="11"
                      fontWeight={isSelected ? '600' : '400'}
                    >
                      {w.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Chart B: Average Difficulty Rating Over Time */}
        <section
          aria-label="Average difficulty rating over time"
          className="rounded-2xl bg-[#192028] border border-white/[0.08] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#f2f4f7]">Average Difficulty</h2>
              <p className="text-xs text-[#9aa6b5] mt-0.5">
                Weekly average effort &amp; difficulty rating (1–5)
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#9aa6b5]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#d68563]" aria-hidden="true" />
                <span>Accomplishment</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rotate-45 bg-[#85ab8e]" aria-hidden="true" />
                <span>Pleasure</span>
              </span>
            </div>
          </div>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#12161b] px-3.5 py-2.5 text-xs tabular-nums">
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

          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${diffChartW} ${diffChartH + 20}`} className="w-full h-auto min-w-[300px]" role="img" aria-label="Line chart of weekly average difficulty ratings">
              {[1, 2, 3, 4, 5].map((lvl) => {
                const y = diffPadY + (diffChartH - diffPadY * 2) - ((lvl - 1) / 4) * (diffChartH - diffPadY * 2);
                return (
                  <g key={lvl}>
                    <line
                      x1={diffPadX}
                      y1={y}
                      x2={diffChartW - 18}
                      y2={y}
                      stroke="rgba(255,255,255,0.08)"
                      strokeDasharray={lvl === 1 ? undefined : '3 4'}
                    />
                    <text
                      x={diffPadX - 10}
                      y={y + 4}
                      textAnchor="end"
                      fill="#8492a3"
                      fontSize="11"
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
                  strokeWidth="2.5"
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
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={pts}
                />
              ))}

              {/* Interactive vertical week columns + points */}
              {weeks.map((w, idx) => {
                const plotW = diffChartW - diffPadX * 2;
                const x = diffPadX + (weeks.length > 1 ? (idx * plotW) / (weeks.length - 1) : 0);
                const accPt = accDiffGraph.coords[idx];
                const plePt = pleDiffGraph.coords[idx];
                const isSelected = idx === selectedWeekIndex;

                return (
                  <g
                    key={w.weekStart}
                    onClick={() => setSelectedWeekIndex(idx)}
                    className="cursor-pointer"
                  >
                    <rect x={x - 28} y={10} width="56" height={diffChartH} fill="transparent" />
                    {isSelected && (
                      <line
                        x1={x}
                        y1={diffPadY}
                        x2={x}
                        y2={diffChartH - diffPadY}
                        stroke="rgba(61, 136, 186, 0.35)"
                        strokeWidth="1.5"
                      />
                    )}
                    {accPt && (
                      <circle
                        cx={accPt.x}
                        cy={accPt.y}
                        r={isSelected ? 6 : 4.5}
                        fill="#d68563"
                        stroke="#192028"
                        strokeWidth="2"
                      />
                    )}
                    {plePt && (
                      <rect
                        x={plePt.x - (isSelected ? 5 : 4)}
                        y={plePt.y - (isSelected ? 5 : 4)}
                        width={isSelected ? 10 : 8}
                        height={isSelected ? 10 : 8}
                        transform={`rotate(45 ${plePt.x} ${plePt.y})`}
                        fill="#85ab8e"
                        stroke="#192028"
                        strokeWidth="2"
                      />
                    )}
                    <text
                      x={x}
                      y={diffChartH + 6}
                      textAnchor="middle"
                      fill={isSelected ? '#f2f4f7' : '#8492a3'}
                      fontSize="11"
                      fontWeight={isSelected ? '600' : '400'}
                    >
                      {w.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>
      </div>

      {/* Chart C: Daily Mood & Energy Trend */}
      <section
        aria-label="Daily mood and energy trend"
        className="rounded-2xl bg-[#192028] border border-white/[0.08] p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-[#f2f4f7]">Daily Mood &amp; Energy</h2>
            <p className="text-xs text-[#9aa6b5] mt-0.5">
              Compare daily mood and energy levels alongside your 5-minute checkmarks
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-3 text-xs text-[#9aa6b5]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#3d88ba]" aria-hidden="true" />
                <span>Mood</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rotate-45 bg-[#a5b4fc]" aria-hidden="true" />
                <span>Energy</span>
              </span>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#12161b] border border-white/[0.08]">
              {([14, 30] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => {
                    setMoodRange(days);
                    setSelectedMoodIndex(null);
                  }}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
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
        </div>

        {/* Selected day readout */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#12161b] px-3.5 py-2.5 text-xs tabular-nums">
          {activeMoodPoint && (activeMoodPoint.mood || activeMoodPoint.energy) ? (
            <>
              <span className="font-medium text-[#f2f4f7]">
                {formatReadableDate(activeMoodPoint.dateKey)}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[#7cbce6] font-mono">
                  Mood:{' '}
                  {activeMoodPoint.mood
                    ? `${activeMoodPoint.mood}/5 · ${MOOD_LABELS[activeMoodPoint.mood]}`
                    : '—'}
                </span>
                <span aria-hidden="true" className="text-[#556170]">·</span>
                <span className="text-[#a5b4fc] font-mono">
                  Energy:{' '}
                  {activeMoodPoint.energy
                    ? `${activeMoodPoint.energy}/5 · ${ENERGY_LABELS[activeMoodPoint.energy]}`
                    : '—'}
                </span>
              </div>
            </>
          ) : (
            <span className="text-[#9aa6b5]">
              No mood or energy entries recorded in the last {moodRange} days yet. Rate them on the Calendar tab.
            </span>
          )}
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${moodChartW} ${moodChartH + 22}`}
            className="w-full h-auto min-w-[300px]"
            role="img"
            aria-label="Daily mood and energy trend chart"
          >
            <defs>
              <linearGradient id="moodAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3d88ba" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#3d88ba" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {[1, 2, 3, 4, 5].map((lvl) => {
              const y = moodPadY + (moodChartH - moodPadY * 2) - ((lvl - 1) / 4) * (moodChartH - moodPadY * 2);
              return (
                <g key={lvl}>
                  <line
                    x1={moodPadX}
                    y1={y}
                    x2={moodChartW - 14}
                    y2={y}
                    stroke="rgba(255,255,255,0.08)"
                    strokeDasharray={lvl === 1 ? undefined : '3 4'}
                  />
                  <text
                    x={moodPadX - 10}
                    y={y + 4}
                    textAnchor="end"
                    fill="#8492a3"
                    fontSize="11"
                    fontFamily="Space Mono, monospace"
                  >
                    {lvl}
                  </text>
                </g>
              );
            })}

            {moodAreaPath && <path d={moodAreaPath} fill="url(#moodAreaGrad)" />}

            {/* Mood line (#3d88ba) */}
            {moodGraph.segments.map((pts, i) => (
              <polyline
                key={`mood-seg-${i}`}
                fill="none"
                stroke="#3d88ba"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={pts}
              />
            ))}

            {/* Energy line (#a5b4fc) */}
            {energyGraph.segments.map((pts, i) => (
              <polyline
                key={`energy-seg-${i}`}
                fill="none"
                stroke="#a5b4fc"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={pts}
              />
            ))}

            {dailyPoints.map((pt, idx) => {
              const plotW = moodChartW - moodPadX * 2;
              const x = moodPadX + (dailyPoints.length > 1 ? (idx * plotW) / (dailyPoints.length - 1) : 0);
              const moodCoord = moodGraph.coords[idx];
              const energyCoord = energyGraph.coords[idx];
              const hasAny = pt.mood !== null || pt.energy !== null;
              const isSelected = activeMoodPoint?.dateKey === pt.dateKey && hasAny;
              const showLabel =
                idx === 0 ||
                idx === dailyPoints.length - 1 ||
                idx % (moodRange === 14 ? 3 : 6) === 0;

              return (
                <g
                  key={pt.dateKey}
                  onClick={() => hasAny && setSelectedMoodIndex(idx)}
                  className={hasAny ? 'cursor-pointer' : undefined}
                >
                  {hasAny && (
                    <rect x={x - 14} y={moodPadY - 6} width="28" height={moodChartH - moodPadY} fill="transparent" />
                  )}
                  {isSelected && (
                    <line
                      x1={x}
                      y1={moodPadY}
                      x2={x}
                      y2={moodChartH - moodPadY}
                      stroke="rgba(255, 255, 255, 0.16)"
                      strokeWidth="1.5"
                    />
                  )}
                  {energyCoord && (
                    <rect
                      x={energyCoord.x - (isSelected ? 4.8 : 3.8)}
                      y={energyCoord.y - (isSelected ? 4.8 : 3.8)}
                      width={isSelected ? 9.6 : 7.6}
                      height={isSelected ? 9.6 : 7.6}
                      transform={`rotate(45 ${energyCoord.x} ${energyCoord.y})`}
                      fill="#a5b4fc"
                      stroke="#192028"
                      strokeWidth="1.75"
                    />
                  )}
                  {moodCoord && (
                    <circle
                      cx={moodCoord.x}
                      cy={moodCoord.y}
                      r={isSelected ? 5.5 : 4}
                      fill="#3d88ba"
                      stroke="#192028"
                      strokeWidth="1.75"
                    />
                  )}
                  {showLabel && (
                    <text
                      x={x}
                      y={moodChartH + 8}
                      textAnchor="middle"
                      fill="#8492a3"
                      fontSize="10"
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
      </section>
    </div>
  );
};
