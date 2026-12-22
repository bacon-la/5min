import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Eye, EyeOff, FileText } from 'lucide-react';
import { DaySummary } from '../hooks/useAppStore';
import { Category, Difficulty, EnergyScore, MoodScore } from '../types';
import { buildMonthGrid, formatMonthYear, getTodayKey, parseDateKey } from '../utils/dates';
import { DailyCheckIn } from './DailyCheckIn';
import { DayDetailContent, DayDetailDrawer } from './DayDetailDrawer';
import { QuickStartBar } from './QuickStartBar';

interface CalendarViewProps {
  daySummaries: Record<string, DaySummary>;
  itemDifficultyById: Record<string, Difficulty>;
  showMoodOnCalendar: boolean;
  onToggleShowMood: (next: boolean) => void;
  onSetMood: (dateKey: string, mood: MoodScore | null) => void;
  onSetEnergy: (dateKey: string, energy: EnergyScore | null) => void;
  onSetSleepHours: (dateKey: string, hours: number | null) => void;
  onSetNote: (dateKey: string, note: string) => void;
  onDeleteLog: (logId: string) => void;
  onQuickLogForDate: (dateKey: string, defaultCategory?: Category) => void;
  onJustStartTimer: (category: Category) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const CalendarView: React.FC<CalendarViewProps> = ({
  daySummaries,
  itemDifficultyById,
  showMoodOnCalendar,
  onToggleShowMood,
  onSetMood,
  onSetEnergy,
  onSetSleepHours,
  onSetNote,
  onDeleteLog,
  onQuickLogForDate,
  onJustStartTimer,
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

  const handleSelectDate = (dateKey: string) => {
    setSelectedDateKey(dateKey);
    setMobileDrawerOpen(true);
  };

  const todaySummary = daySummaries[todayKey];
  const selectedSummary = daySummaries[selectedDateKey];

  return (
    <div className="space-y-5">
      {/* Timer-First "Just Start" Quick Buttons */}
      <QuickStartBar onJustStart={onJustStartTimer} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Monthly Calendar + Today Quick Mood */}
        <div className="lg:col-span-7 space-y-5">
          {/* Monthly Calendar Card */}
          <section
            aria-label="Monthly behavioral activation calendar"
            className="rounded-2xl bg-[#192028] border border-white/[0.08] p-4 sm:p-5"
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
                  aria-label={showMoodOnCalendar ? 'Hide daily mood on calendar' : 'Show daily mood on calendar'}
                  title={showMoodOnCalendar ? 'Hide mood numbers on calendar' : 'Show mood numbers on calendar'}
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
            <div className="grid grid-cols-7 gap-1.5 mb-1.5 text-center">
              {WEEKDAYS.map((day) => (
                <div key={day} className="text-[11px] font-medium text-[#8492a3] py-1">
                  {day}
                </div>
              ))}
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-1.5">
              {cells.map((cell) => {
                const s = daySummaries[cell.dateKey];
                const isSelected = selectedDateKey === cell.dateKey;
                const accEarned = !!s?.hasAccomplishmentCheck;
                const pleEarned = !!s?.hasPleasureCheck;
                const accPartial = !accEarned && (s?.accomplishmentMinutes ?? 0) > 0;
                const plePartial = !pleEarned && (s?.pleasureMinutes ?? 0) > 0;
                const mood = s?.mood;
                const hasNote = Boolean(s?.dailyNote && s.dailyNote.trim().length > 0);

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => handleSelectDate(cell.dateKey)}
                    aria-label={`${cell.dateKey}${accEarned ? ', Accomplishment earned' : ''}${
                      pleEarned ? ', Pleasure earned' : ''
                    }${mood ? `, Mood ${mood} of 5` : ''}${hasNote ? ', has daily note' : ''}`}
                    className={`relative min-h-[60px] sm:min-h-[68px] flex flex-col items-center justify-between rounded-xl p-1.5 border transition active:scale-[0.97] ${
                      isSelected
                        ? 'bg-[#222d3a] border-[#3d88ba] text-[#f2f4f7]'
                        : cell.isToday
                        ? 'bg-[#12161b] border-[#3d88ba]/55 text-[#f2f4f7]'
                        : cell.inCurrentMonth
                        ? 'bg-[#12161b]/85 border-white/[0.06] text-[#d9e0e8] hover:bg-[#1e2630]'
                        : 'bg-transparent border-transparent text-[#556170] hover:bg-white/[0.03]'
                    }`}
                  >
                    {/* Top row: Day number + subtle note icon & optional mood score */}
                    <div className="w-full flex items-center justify-between gap-0.5 px-0.5">
                      <span
                        className={`font-mono text-xs sm:text-sm tabular-nums leading-none ${
                          cell.isToday ? 'font-bold text-[#7cbce6]' : 'font-medium'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                      <span className="inline-flex items-center gap-0.5 shrink-0">
                        {hasNote && (
                          <FileText
                            className="w-2.5 h-2.5 text-[#a5b4fc]/85"
                            aria-hidden="true"
                          />
                        )}
                        {showMoodOnCalendar && mood && (
                          <span
                            className="font-mono text-[10px] leading-none text-[#7cbce6]/90 tabular-nums"
                            title={`Daily Mood: ${mood}/5`}
                          >
                            {mood}
                          </span>
                        )}
                      </span>
                    </div>

                    {/* Bottom row: Two distinct checkmarks/dots for Accomplishment & Pleasure */}
                    <div className="flex items-center justify-center gap-1.5 pb-0.5">
                      <span
                        className={`flex h-4 w-4 sm:h-[18px] sm:w-[18px] items-center justify-center rounded-full transition-transform ${
                          accEarned
                            ? 'bg-[#d68563] text-[#12161b]'
                            : accPartial
                            ? 'border-[1.5px] border-[#d68563] bg-[#d68563]/15'
                            : 'bg-white/[0.06]'
                        }`}
                      >
                        {accEarned && <Check className="w-2.5 h-2.5 stroke-[3.2]" />}
                      </span>

                      <span
                        className={`flex h-4 w-4 sm:h-[18px] sm:w-[18px] items-center justify-center rounded-full transition-transform ${
                          pleEarned
                            ? 'bg-[#85ab8e] text-[#12161b]'
                            : plePartial
                            ? 'border-[1.5px] border-[#85ab8e] bg-[#85ab8e]/15'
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
              onChangeMood={(mood) => onSetMood(todayKey, mood)}
              onChangeEnergy={(energy) => onSetEnergy(todayKey, energy)}
              onChangeSleepHours={(hours) => onSetSleepHours(todayKey, hours)}
              onChangeDailyNote={(note) => onSetNote(todayKey, note)}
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
            onDeleteLog={onDeleteLog}
            onQuickLogForDate={onQuickLogForDate}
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
          onDeleteLog={onDeleteLog}
          onQuickLogForDate={(dateKey, cat) => {
            setMobileDrawerOpen(false);
            onQuickLogForDate(dateKey, cat);
          }}
        />
      </div>
    </div>
  );
};
