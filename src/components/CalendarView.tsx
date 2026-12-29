import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Eye, EyeOff, FileText, Pill } from 'lucide-react';
import { DaySummary } from '../hooks/useAppStore';
import { Category, Difficulty, EnergyScore, MoodScore } from '../types';
import { addDays, buildMonthGrid, formatMonthYear, getTodayKey, parseDateKey } from '../utils/dates';
import { DailyCheckIn } from './DailyCheckIn';
import { DayDetailContent, DayDetailDrawer } from './DayDetailDrawer';

interface CalendarViewProps {
  daySummaries: Record<string, DaySummary>;
  itemDifficultyById: Record<string, Difficulty>;
  showMoodOnCalendar: boolean;
  onToggleShowMood: (next: boolean) => void;
  onSetMood: (dateKey: string, mood: MoodScore | null) => void;
  onSetEnergy: (dateKey: string, energy: EnergyScore | null) => void;
  onSetSleepHours: (dateKey: string, hours: number | null) => void;
  onSetNote: (dateKey: string, note: string) => void;
  onSetVraylarTaken: (dateKey: string, taken: boolean) => void;
  onDeleteLog: (logId: string) => void;
  onUpdateLogStartTime: (logId: string, startedAt: string | null) => void;
  onQuickLogForDate: (dateKey: string, defaultCategory?: Category) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const ENERGY_TILE_STYLES: Record<EnergyScore, string> = {
  1: 'bg-[rgba(91,80,122,0.28)] border-[rgba(155,140,196,0.28)]',
  2: 'bg-[rgba(116,98,168,0.30)] border-[rgba(167,148,218,0.30)]',
  3: 'bg-[rgba(139,115,206,0.36)] border-[rgba(182,160,238,0.36)]',
  4: 'bg-[rgba(167,139,250,0.44)] border-[rgba(196,174,254,0.44)]',
  5: 'bg-[rgba(180,155,252,0.54)] border-[rgba(216,198,255,0.56)]',
};

const ENERGY_LEVELS: EnergyScore[] = [1, 2, 3, 4, 5];

function formatTileSleep(hours: number | null | undefined): string | null {
  if (hours === null || hours === undefined || !Number.isFinite(hours)) return null;
  return parseFloat(hours.toFixed(1)).toString();
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  daySummaries,
  itemDifficultyById,
  showMoodOnCalendar,
  onToggleShowMood,
  onSetMood,
  onSetEnergy,
  onSetSleepHours,
  onSetNote,
  onSetVraylarTaken,
  onDeleteLog,
  onUpdateLogStartTime,
  onQuickLogForDate,
}) => {
  const todayKey = getTodayKey();
  const todayDate = parseDateKey(todayKey);

  const [viewYear, setViewYear] = useState(todayDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(todayDate.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const monthStats = useMemo(() => {
    let accDays = 0;
    let pleDays = 0;
    let bothDays = 0;
    for (const c of cells) {
      if (!c.inCurrentMonth) continue;
      const s = daySummaries[c.dateKey];
      if (s?.hasAccomplishmentCheck) accDays += 1;
      if (s?.hasPleasureCheck) pleDays += 1;
      if (s?.hasAccomplishmentCheck && s?.hasPleasureCheck) bothDays += 1;
    }
    return { accDays, pleDays, bothDays };
  }, [cells, daySummaries]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const now = parseDateKey(getTodayKey());
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDateKey(getTodayKey());
  };

  const syncMonthForDate = (dateKey: string) => {
    const parsed = parseDateKey(dateKey);
    const nextYear = parsed.getFullYear();
    const nextMonth = parsed.getMonth();
    if (nextYear !== viewYear) setViewYear(nextYear);
    if (nextMonth !== viewMonth) setViewMonth(nextMonth);
  };

  const handleSelectDate = (dateKey: string) => {
    setSelectedDateKey(dateKey);
    syncMonthForDate(dateKey);
    setMobileDrawerOpen(true);
  };

  const handleStepSelectedDay = (delta: -1 | 1) => {
    const nextKey = addDays(selectedDateKey, delta);
    setSelectedDateKey(nextKey);
    syncMonthForDate(nextKey);
  };

  const todaySummary = daySummaries[todayKey];
  const selectedSummary = daySummaries[selectedDateKey];

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Monthly Calendar + Today Quick Mood */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          {/* Monthly Calendar Card */}
          <section
            aria-label="Monthly behavioral activation calendar"
            className="rounded-2xl bg-[#192028] border border-white/[0.08] p-2.5 sm:p-5 w-full max-w-full overflow-hidden"
          >
            {/* Month controls */}
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  aria-label="Previous month"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#12161b] border border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] transition"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  aria-label="Next month"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#12161b] border border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] transition"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>

              <h1 className="text-base sm:text-lg font-bold text-[#f2f4f7] tracking-tight truncate">
                {formatMonthYear(viewYear, viewMonth)}
              </h1>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="min-h-[44px] px-3 rounded-xl bg-[#12161b] border border-white/[0.08] text-xs font-medium text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] transition whitespace-nowrap"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => onToggleShowMood(!showMoodOnCalendar)}
                  aria-pressed={showMoodOnCalendar}
                  aria-label={
                    showMoodOnCalendar
                      ? 'Hide energy colors and mood numbers on calendar'
                      : 'Show energy colors and mood numbers on calendar'
                  }
                  title={
                    showMoodOnCalendar
                      ? 'Hide energy colors and mood numbers'
                      : 'Show energy colors and mood numbers'
                  }
                  className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition ${
                    showMoodOnCalendar
                      ? 'bg-[#3d88ba]/18 border-[#3d88ba]/45 text-[#7cbce6]'
                      : 'bg-[#12161b] border-white/[0.08] text-[#8492a3] hover:text-[#f2f4f7]'
                  }`}
                >
                  {showMoodOnCalendar ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Unboxed legend & month totals */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 mb-3 border-b border-white/[0.07] text-xs text-[#9aa6b5]">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#d68563] text-[#12161b]">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                  <span>Accomplishment (5m+)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#85ab8e] text-[#12161b]">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                  <span>Pleasure (5m+)</span>
                </span>
              </div>
              <span className="tabular-nums text-[#8492a3]">
                {monthStats.accDays} A · {monthStats.pleDays} P
              </span>
            </div>

            {/* Weekday headers */}
            <div className="grid grid-cols-7 gap-[3px] sm:gap-1 mb-1.5 text-center">
              {WEEKDAYS.map((day) => (
                <div key={day} className="text-[11px] font-medium text-[#8492a3] py-1">
                  {day}
                </div>
              ))}
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-[3px] sm:gap-1 w-full">
              {cells.map((cell) => {
                const s = daySummaries[cell.dateKey];
                const isSelected = selectedDateKey === cell.dateKey;
                const accEarned = !!s?.hasAccomplishmentCheck;
                const pleEarned = !!s?.hasPleasureCheck;
                const accPartial = !accEarned && (s?.accomplishmentMinutes ?? 0) > 0;
                const plePartial = !pleEarned && (s?.pleasureMinutes ?? 0) > 0;
                const mood = s?.mood;
                const energy = s?.energy;
                const hasNote = Boolean(s?.dailyNote && s.dailyNote.trim().length > 0);
                const vraylarTaken = s?.vraylarTaken === true;
                const tileSleep = formatTileSleep(s?.sleepHours);
                const showEnergyFill = showMoodOnCalendar && cell.inCurrentMonth && Boolean(energy);

                let surfaceClasses: string;
                if (!cell.inCurrentMonth) {
                  surfaceClasses =
                    'bg-transparent border-transparent text-white/25 hover:bg-white/[0.03]';
                } else if (showEnergyFill && energy) {
                  surfaceClasses = `${ENERGY_TILE_STYLES[energy]} text-white hover:brightness-110`;
                } else if (cell.isToday) {
                  surfaceClasses = 'bg-[#12161b] border-[#3d88ba]/55 text-white hover:bg-[#1a222c]';
                } else {
                  surfaceClasses =
                    'bg-[#12161b]/85 border-white/[0.06] text-[#f2f4f7] hover:bg-[#1e2630]';
                }

                const highlightClasses = isSelected
                  ? 'ring-2 ring-white/85 border-white/80 z-10'
                  : cell.isToday && showEnergyFill
                  ? 'ring-1 ring-white/70 border-white/65'
                  : '';

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => handleSelectDate(cell.dateKey)}
                    aria-label={`${cell.dateKey}${accEarned ? ', Accomplishment earned' : ''}${
                      pleEarned ? ', Pleasure earned' : ''
                    }${mood ? `, Mood ${mood} of 5` : ''}${
                      energy ? `, Energy ${energy} of 5` : ''
                    }${hasNote ? ', has daily note' : ''}${
                      vraylarTaken ? ', Vraylar taken' : ''
                    }${
                      tileSleep !== null ? `, Sleep ${tileSleep} hours` : ''
                    }`}
                    className={`relative min-w-0 w-full min-h-[68px] sm:min-h-[74px] flex flex-col justify-between rounded-xl px-[3px] sm:px-1 py-1 border transition active:scale-[0.97] overflow-hidden ${surfaceClasses} ${highlightClasses}`}
                  >
                    {/* Tier 1: Top row — Date left, larger Sleep right */}
                    <div className="flex items-center justify-between w-full leading-none gap-1 shrink-0 min-w-0">
                      <span
                        className={`text-[9px] sm:text-[10px] font-normal tracking-tight tabular-nums leading-none shrink-0 ${
                          !cell.inCurrentMonth
                            ? 'text-white/25'
                            : cell.isToday || isSelected
                            ? 'text-white/75'
                            : 'text-white/50'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                      {tileSleep !== null && (
                        <span
                          className={`text-[11px] sm:text-[12px] font-semibold tracking-tight tabular-nums leading-none shrink-0 ${
                            !cell.inCurrentMonth
                              ? 'text-[#7cbce6]/40'
                              : 'text-[#7cbce6] [text-shadow:0_1px_2px_rgba(0,0,0,0.45)]'
                          }`}
                          title={`Sleep: ${tileSleep}h`}
                        >
                          {tileSleep}
                        </span>
                      )}
                    </div>

                    {/* Tier 2: Middle row — Faint Pill icon left, dead-center Mood digit, Note icon right */}
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center w-full min-w-0 flex-1 my-0.5 min-h-[16px]">
                      <div className="justify-self-start flex items-center min-w-0">
                        {vraylarTaken && (
                          <Pill
                            strokeWidth={1.75}
                            className={`w-[9.5px] h-[9.5px] sm:w-[10.5px] sm:h-[10.5px] shrink-0 ${
                              !cell.inCurrentMonth
                                ? 'text-white/20'
                                : showEnergyFill && energy && energy >= 4
                                ? 'text-white/45'
                                : 'text-white/40'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <div className="justify-self-center flex items-center justify-center">
                        {showMoodOnCalendar && mood && (
                          <span
                            className={`font-mono text-[15px] font-bold tabular-nums leading-none ${
                              cell.inCurrentMonth
                                ? 'text-[#bae6fd] [text-shadow:0_1px_2px_rgba(0,0,0,0.45)]'
                                : 'text-[#bae6fd]/40'
                            }`}
                            title={`Daily Mood: ${mood}/5`}
                          >
                            {mood}
                          </span>
                        )}
                      </div>
                      <div className="justify-self-end flex items-center min-w-0">
                        {hasNote && (
                          <FileText
                            strokeWidth={1.9}
                            className={`w-[10px] h-[10px] sm:w-[11px] sm:h-[11px] shrink-0 ${
                              !cell.inCurrentMonth ? 'text-white/30' : 'text-white/75'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    </div>

                    {/* Tier 3: Bottom row — Accomplishment & Pleasure checkmarks only */}
                    <div
                      className={`shrink-0 flex items-center justify-center gap-1 sm:gap-1.5 w-full ${
                        !cell.inCurrentMonth ? 'opacity-50' : ''
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 sm:h-[18px] sm:w-[18px] shrink-0 items-center justify-center rounded-full transition-transform ${
                          accEarned
                            ? `bg-[#d68563] text-[#12161b] ${showEnergyFill ? 'ring-1 ring-[#12161b]/50' : ''}`
                            : accPartial
                            ? 'border-[1.5px] border-[#d68563] bg-[#12161b]/35'
                            : showEnergyFill
                            ? 'bg-[#12161b]/30 border border-white/15'
                            : 'bg-white/[0.06]'
                        }`}
                      >
                        {accEarned && <Check className="w-2.5 h-2.5 stroke-[3.2]" />}
                      </span>

                      <span
                        className={`flex h-4 w-4 sm:h-[18px] sm:w-[18px] shrink-0 items-center justify-center rounded-full transition-transform ${
                          pleEarned
                            ? `bg-[#85ab8e] text-[#12161b] ${showEnergyFill ? 'ring-1 ring-[#12161b]/50' : ''}`
                            : plePartial
                            ? 'border-[1.5px] border-[#85ab8e] bg-[#12161b]/35'
                            : showEnergyFill
                            ? 'bg-[#12161b]/30 border border-white/15'
                            : 'bg-white/[0.06]'
                        }`}
                      >
                        {pleEarned && <Check className="w-2.5 h-2.5 stroke-[3.2]" />}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Compact Energy, Mood & Sleep Legend */}
            <div className="mt-3 pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[11px] text-[#9aa6b5]">
              <div className="inline-flex items-center gap-1.5">
                <span>Energy</span>
                <span className="font-mono text-[10px] text-[#8492a3] tabular-nums">1</span>
                <span className="inline-flex items-center gap-1" aria-label="Energy 1 to 5 color scale">
                  {ENERGY_LEVELS.map((level) => (
                    <span
                      key={level}
                      title={`Energy ${level}/5`}
                      className={`h-3 w-3 rounded-[4px] border ${ENERGY_TILE_STYLES[level]}`}
                    />
                  ))}
                </span>
                <span className="font-mono text-[10px] text-[#8492a3] tabular-nums">5</span>
              </div>
              <div className="inline-flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-mono font-bold text-[#bae6fd] tabular-nums">1–5</span>
                  <span>Mood</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="font-mono font-semibold text-[#7cbce6] tabular-nums">7.5</span>
                  <span>Sleep (h)</span>
                </span>
              </div>
            </div>
          </section>

          {/* Quick Today Mood & Summary Card */}
          <section
            aria-label="Today's quick mood and progress"
            className="rounded-2xl bg-[#192028] border border-white/[0.08] p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#f2f4f7]">Today&apos;s Check-In</h2>
                <p className="mt-0.5 text-xs text-[#9aa6b5] tabular-nums">
                  <span className="text-[#d68563]">{todaySummary?.accomplishmentMinutes ?? 0}m Accomplishment</span>
                  <span aria-hidden="true"> · </span>
                  <span className="text-[#85ab8e]">{todaySummary?.pleasureMinutes ?? 0}m Pleasure</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSelectDate(todayKey)}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#212a34] border border-white/[0.08] text-xs font-medium text-[#f2f4f7] hover:bg-[#2a3441] transition whitespace-nowrap lg:hidden"
              >
                Open Today
              </button>
            </div>

            <DailyCheckIn
              dateKey={`home-${todayKey}`}
              mood={todaySummary?.mood}
              energy={todaySummary?.energy}
              sleepHours={todaySummary?.sleepHours}
              dailyNote={todaySummary?.dailyNote}
              vraylarTaken={todaySummary?.vraylarTaken}
              onChangeMood={(mood) => onSetMood(todayKey, mood)}
              onChangeEnergy={(energy) => onSetEnergy(todayKey, energy)}
              onChangeSleepHours={(hours) => onSetSleepHours(todayKey, hours)}
              onChangeDailyNote={(note) => onSetNote(todayKey, note)}
              onChangeVraylarTaken={(taken) => onSetVraylarTaken(todayKey, taken)}
            />
          </section>
        </div>

        {/* Right column on Desktop: Live Day Zoom-In Panel */}
        <aside
          aria-label="Selected day details"
          className="hidden lg:flex lg:flex-col lg:col-span-5 rounded-2xl bg-[#192028] border border-white/[0.08] p-5 sticky top-20 max-h-[calc(100dvh-6rem)] overflow-hidden"
        >
          <DayDetailContent
            dateKey={selectedDateKey}
            summary={selectedSummary}
            itemDifficultyById={itemDifficultyById}
            onSetMood={onSetMood}
            onSetEnergy={onSetEnergy}
            onSetSleepHours={onSetSleepHours}
            onSetNote={onSetNote}
            onSetVraylarTaken={onSetVraylarTaken}
            onDeleteLog={onDeleteLog}
            onUpdateLogStartTime={onUpdateLogStartTime}
            onQuickLogForDate={onQuickLogForDate}
            onStepDay={handleStepSelectedDay}
          />
        </aside>

        {/* Mobile Bottom Sheet Zoom-In Drawer */}
        <DayDetailDrawer
          open={mobileDrawerOpen}
          onClose={() => setMobileDrawerOpen(false)}
          dateKey={selectedDateKey}
          summary={selectedSummary}
          itemDifficultyById={itemDifficultyById}
          onSetMood={onSetMood}
          onSetEnergy={onSetEnergy}
          onSetSleepHours={onSetSleepHours}
          onSetNote={onSetNote}
          onSetVraylarTaken={onSetVraylarTaken}
          onDeleteLog={onDeleteLog}
          onUpdateLogStartTime={onUpdateLogStartTime}
          onQuickLogForDate={(dateKey, cat) => {
            setMobileDrawerOpen(false);
            onQuickLogForDate(dateKey, cat);
          }}
          onStepDay={handleStepSelectedDay}
        />
      </div>
    </div>
  );
};
