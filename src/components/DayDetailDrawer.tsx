import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Clock, Plus, Trash2, X } from 'lucide-react';
import { DaySummary } from '../hooks/useAppStore';
import { Category, Difficulty, EnergyScore, FIVE_MINUTE_THRESHOLD, MoodScore } from '../types';
import {
  combineLocalDateAndTime,
  formatCompactDuration,
  formatFullDate,
  formatLocal12HourTime,
  getCurrentLocalTimeHHMM,
  getLogStartDate,
} from '../utils/dates';
import { DailyCheckIn } from './DailyCheckIn';
import { StartTimePicker } from './StartTimePicker';

interface DayDetailContentProps {
  dateKey: string;
  summary?: DaySummary;
  itemDifficultyById: Record<string, Difficulty>;
  onSetMood: (dateKey: string, mood: MoodScore | null) => void;
  onSetEnergy: (dateKey: string, energy: EnergyScore | null) => void;
  onSetSleepHours: (dateKey: string, hours: number | null) => void;
  onSetNote: (dateKey: string, note: string) => void;
  onSetVraylarTaken: (dateKey: string, taken: boolean) => void;
  onDeleteLog: (logId: string) => void;
  onUpdateLogStartTime?: (logId: string, startedAt: string | null) => void;
  onQuickLogForDate: (dateKey: string, defaultCategory?: Category) => void;
  onStepDay?: (delta: -1 | 1) => void;
  onClose?: () => void;
  inModal?: boolean;
}

function shouldIgnoreSwipeTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('input, textarea, select, button, [data-no-swipe]'));
}

export const DayDetailContent: React.FC<DayDetailContentProps> = ({
  dateKey,
  summary,
  itemDifficultyById,
  onSetMood,
  onSetEnergy,
  onSetSleepHours,
  onSetNote,
  onSetVraylarTaken,
  onDeleteLog,
  onUpdateLogStartTime,
  onQuickLogForDate,
  onStepDay,
  onClose,
  inModal = false,
}) => {
  const accMins = summary?.accomplishmentMinutes ?? 0;
  const pleMins = summary?.pleasureMinutes ?? 0;
  const accEarned = summary?.hasAccomplishmentCheck ?? false;
  const pleEarned = summary?.hasPleasureCheck ?? false;
  const logs = summary?.logs ?? [];

  const [editingTimeLogId, setEditingTimeLogId] = useState<string | null>(null);
  const [editingTimeValue, setEditingTimeValue] = useState<string>('');

  useEffect(() => {
    setEditingTimeLogId(null);
    setEditingTimeValue('');
  }, [dateKey]);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!onStepDay || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    if (shouldIgnoreSwipeTarget(e.target)) {
      touchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!onStepDay || !start || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      // Swipe left (dx < 0) -> Next day; Swipe right (dx > 0) -> Previous day
      onStepDay(dx < 0 ? 1 : -1);
    }
  };

  const handleTouchCancel = () => {
    touchStartRef.current = null;
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full max-w-full box-border overflow-hidden">
      {/* Compact Pinned Header with Day-to-Day Arrows */}
      <div
        className={`shrink-0 flex items-start justify-between gap-1.5 pb-2.5 border-b border-white/[0.08] w-full max-w-full min-w-0 ${
          inModal ? 'pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-4' : ''
        }`}
      >
        <div className="flex items-start gap-1.5 min-w-0 flex-1">
          {onStepDay && (
            <button
              type="button"
              onClick={() => onStepDay(-1)}
              aria-label="Previous day"
              title="Previous day"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl bg-[#12161b] border border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] active:scale-95 transition shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0 flex-1 px-0.5 text-center sm:text-left">
            <h2 className="text-[15px] sm:text-lg font-bold text-[#f2f4f7] leading-snug break-words">
              {formatFullDate(dateKey)}
            </h2>
            <p className="mt-0.5 text-xs text-[#9aa6b5] tabular-nums truncate">
              {logs.length} {logs.length === 1 ? 'activity' : 'activities'} · {accMins + pleMins} min total
            </p>
          </div>
          {onStepDay && (
            <button
              type="button"
              onClick={() => onStepDay(1)}
              aria-label="Next day"
              title="Next day"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl bg-[#12161b] border border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] active:scale-95 transition shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close day details"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#9aa6b5] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Single Unified Scrollable Body (with guarded horizontal swipe) */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        className="flex-1 min-h-0 w-full max-w-full box-border overflow-y-auto overflow-x-hidden overscroll-contain pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4"
      >
        {/* 5-Minute Rule Status Summary */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 w-full max-w-full">
          <div className="min-w-0 overflow-hidden rounded-xl bg-[#12161b] border border-white/[0.08] p-2.5 sm:p-3">
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <span className="text-xs font-medium text-[#d68563] truncate">Accomplishment</span>
              <span
                aria-label={accEarned ? 'Accomplishment checkmark earned' : 'Accomplishment checkmark not earned yet'}
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                  accEarned
                    ? 'bg-[#d68563] text-[#12161b]'
                    : 'border border-[#d68563]/45 text-[#d68563]/40'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[2.75]" />
              </span>
            </div>
            <p className="mt-1.5 font-mono text-xl sm:text-2xl font-semibold text-[#f2f4f7] tabular-nums">
              {accMins} <span className="text-xs font-sans font-normal text-[#9aa6b5]">min</span>
            </p>
            <p className="mt-0.5 text-xs text-[#9aa6b5] break-words">
              {accEarned
                ? accMins >= FIVE_MINUTE_THRESHOLD
                  ? '5-min checkmark earned'
                  : 'Task completed · checkmark earned'
                : `${Math.max(1, FIVE_MINUTE_THRESHOLD - accMins)} min to checkmark`}
            </p>
          </div>

          <div className="min-w-0 overflow-hidden rounded-xl bg-[#12161b] border border-white/[0.08] p-2.5 sm:p-3">
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <span className="text-xs font-medium text-[#85ab8e] truncate">Pleasure</span>
              <span
                aria-label={pleEarned ? 'Pleasure checkmark earned' : 'Pleasure checkmark not earned yet'}
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                  pleEarned
                    ? 'bg-[#85ab8e] text-[#12161b]'
                    : 'border border-[#85ab8e]/45 text-[#85ab8e]/40'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[2.75]" />
              </span>
            </div>
            <p className="mt-1.5 font-mono text-xl sm:text-2xl font-semibold text-[#f2f4f7] tabular-nums">
              {pleMins} <span className="text-xs font-sans font-normal text-[#9aa6b5]">min</span>
            </p>
            <p className="mt-0.5 text-xs text-[#9aa6b5] break-words">
              {pleEarned
                ? '5-min checkmark earned'
                : `${Math.max(1, FIVE_MINUTE_THRESHOLD - pleMins)} min to checkmark`}
            </p>
          </div>
        </div>

        {/* Daily Check-In: Mood, Energy, Sleep, Vraylar & Daily Note (keyed per day to prevent state bleed) */}
        <DailyCheckIn
          key={dateKey}
          dateKey={`detail-${dateKey}`}
          compact
          mood={summary?.mood}
          energy={summary?.energy}
          sleepHours={summary?.sleepHours}
          dailyNote={summary?.dailyNote}
          vraylarTaken={summary?.vraylarTaken}
          onChangeMood={(mood) => onSetMood(dateKey, mood)}
          onChangeEnergy={(energy) => onSetEnergy(dateKey, energy)}
          onChangeSleepHours={(hours) => onSetSleepHours(dateKey, hours)}
          onChangeDailyNote={(note) => onSetNote(dateKey, note)}
          onChangeVraylarTaken={(taken) => onSetVraylarTaken(dateKey, taken)}
        />

        {/* Activity Log List */}
        <div className="w-full max-w-full min-w-0">
          <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
            <h3 className="text-sm font-bold text-[#f2f4f7] truncate">Logged Activities</h3>
            <span className="text-xs text-[#8492a3] tabular-nums shrink-0">{logs.length} total</span>
          </div>

          {logs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.1] px-4 py-6 text-center">
              <p className="text-sm text-[#9aa6b5]">No activities logged for this day yet.</p>
              <p className="mt-1 text-xs text-[#6e7b8b]">
                Log just 5 minutes of Accomplishment or Pleasure to earn a checkmark.
              </p>
            </div>
          ) : (
            <ul className="w-full max-w-full divide-y divide-white/[0.07] border-t border-b border-white/[0.07]">
              {logs.map((log) => {
                const isAcc = log.category === 'accomplishment';
                const startDate = getLogStartDate(log);
                const startTimeLabel = startDate ? formatLocal12HourTime(startDate) : '';
                const durationLabel =
                  log.minutes === 0 && log.isCompletion
                    ? 'Done'
                    : formatCompactDuration(log.minutes);

                const rawRating =
                  typeof log.difficulty === 'number' &&
                  log.difficulty >= 1 &&
                  log.difficulty <= 5
                    ? log.difficulty
                    : log.sourceItemId
                    ? itemDifficultyById[log.sourceItemId]
                    : undefined;
                const rating =
                  typeof rawRating === 'number' && rawRating >= 1 && rawRating <= 5
                    ? rawRating
                    : undefined;

                const isEditingTime = editingTimeLogId === log.id;
                const openTimeEditor = () => {
                  if (!onUpdateLogStartTime) return;
                  if (isEditingTime) {
                    setEditingTimeLogId(null);
                    return;
                  }
                  setEditingTimeLogId(log.id);
                  setEditingTimeValue(startDate ? getCurrentLocalTimeHHMM(startDate) : '');
                };

                return (
                  <li key={log.id} className="py-3 flex items-start gap-2.5 w-full max-w-full min-w-0">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                        isAcc
                          ? 'bg-[#d68563]/18 text-[#d68563]'
                          : 'bg-[#85ab8e]/18 text-[#85ab8e]'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    </span>

                    <div className="min-w-0 flex-1">
                      {/* Line 1: Activity/Task Name + Inline Colored Duration & Right-Side Actions */}
                      <div className="flex items-start justify-between gap-1.5 min-w-0">
                        <div className="pt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0 flex-1">
                          <p className="text-sm font-medium text-[#f2f4f7] leading-snug break-words [overflow-wrap:anywhere]">
                            {log.title}
                          </p>
                          <span
                            className={`font-mono text-xs font-normal tabular-nums leading-tight whitespace-nowrap ${
                              isAcc ? 'text-[#d68563]' : 'text-[#85ab8e]'
                            }`}
                          >
                            {durationLabel}
                          </span>
                        </div>
                        <div className="flex items-center -my-2 shrink-0">
                          {onUpdateLogStartTime && (
                            <button
                              type="button"
                              onClick={openTimeEditor}
                              aria-label={`Edit start time for ${log.title}`}
                              aria-expanded={isEditingTime}
                              title="Edit start time"
                              className={`min-h-[40px] min-w-[36px] flex items-center justify-center rounded-xl transition shrink-0 ${
                                isEditingTime
                                  ? 'bg-[#3d88ba]/18 text-[#7cc0ef]'
                                  : 'text-[#8492a3] hover:bg-white/[0.06] hover:text-[#f2f4f7]'
                              }`}
                            >
                              <Clock className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteLog(log.id)}
                            aria-label={`Delete ${log.title}`}
                            className="min-h-[40px] min-w-[36px] flex items-center justify-center rounded-xl text-[#8492a3] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Completed Sub-Items (only rendered when 1+ sub-items were completed in this session) */}
                      {log.completedSubItems && log.completedSubItems.length > 0 && (
                        <ul className="mt-1 space-y-0.5 w-full max-w-full min-w-0">
                          {log.completedSubItems.map((subLabel, subIdx) => (
                            <li
                              key={`${log.id}-sub-${subIdx}`}
                              className="text-xs text-slate-300/85 leading-snug break-words [overflow-wrap:anywhere] flex items-start gap-1.5 min-w-0"
                            >
                              <Check
                                className="w-3 h-3 text-[#d68563] opacity-80 shrink-0 mt-0.5 stroke-[2.5]"
                                aria-hidden="true"
                              />
                              <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                                {subLabel}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {/* Optional Session Note */}
                      {log.note && (
                        <p className="mt-0.5 text-xs text-slate-400 leading-relaxed break-words [overflow-wrap:anywhere]">
                          {log.note}
                        </p>
                      )}

                      {/* Line 3 (Optional): Calm Timestamp + Colored Diff/Effort */}
                      {(startTimeLabel || rating !== undefined) && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs min-w-0">
                          {startTimeLabel &&
                            (onUpdateLogStartTime ? (
                              <button
                                type="button"
                                onClick={openTimeEditor}
                                title="Edit start time"
                                className="font-mono font-normal tabular-nums text-slate-300 hover:text-[#f2f4f7] leading-snug whitespace-nowrap transition"
                              >
                                {startTimeLabel}
                              </button>
                            ) : (
                              <span className="font-mono font-normal tabular-nums text-slate-300 leading-snug whitespace-nowrap">
                                {startTimeLabel}
                              </span>
                            ))}
                          {startTimeLabel && rating !== undefined && (
                            <span aria-hidden="true" className="text-slate-500">
                              ·
                            </span>
                          )}
                          {rating !== undefined && (
                            <span
                              className={`font-normal tabular-nums whitespace-nowrap ${
                                isAcc ? 'text-[#d68563]' : 'text-[#85ab8e]'
                              }`}
                            >
                              {isAcc ? 'Diff' : 'Effort'} {rating}/5
                            </span>
                          )}
                        </div>
                      )}

                      {/* Compact Inline Start Time Editor */}
                      {isEditingTime && onUpdateLogStartTime && (
                        <div className="mt-2.5 rounded-xl bg-[#12161b] border border-white/[0.1] p-2.5 space-y-2.5 min-w-0">
                          <StartTimePicker
                            compact
                            value={editingTimeValue}
                            onChange={setEditingTimeValue}
                            inputId={`day-detail-edit-time-${log.id}`}
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingTimeLogId(null)}
                              className="min-h-[34px] px-3 rounded-lg bg-[#192028] border border-white/[0.1] text-xs font-medium text-[#c7d0db] hover:text-[#f2f4f7] transition"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const nextStartedAt = combineLocalDateAndTime(
                                  log.date,
                                  editingTimeValue
                                );
                                onUpdateLogStartTime(log.id, nextStartedAt);
                                setEditingTimeLogId(null);
                              }}
                              className="min-h-[34px] px-3 rounded-lg bg-[#3d88ba] text-xs font-semibold text-white hover:bg-[#4996ca] transition"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Pinned action footer */}
      <div className="shrink-0 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-4 lg:pb-0 border-t border-white/[0.08] grid grid-cols-2 gap-2.5 w-full max-w-full">
        <button
          type="button"
          onClick={() => onQuickLogForDate(dateKey, 'accomplishment')}
          className="min-h-[48px] min-w-0 w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#d68563]/16 border border-[#d68563]/35 px-2.5 sm:px-3 py-2.5 text-sm font-semibold text-[#e6a082] hover:bg-[#d68563]/24 active:scale-[0.98] transition whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Log Task</span>
        </button>
        <button
          type="button"
          onClick={() => onQuickLogForDate(dateKey, 'pleasure')}
          className="min-h-[48px] min-w-0 w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#85ab8e]/16 border border-[#85ab8e]/35 px-2.5 sm:px-3 py-2.5 text-sm font-semibold text-[#a5c7ad] hover:bg-[#85ab8e]/24 active:scale-[0.98] transition whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Log Pleasure</span>
        </button>
      </div>
    </div>
  );
};

interface DayDetailDrawerProps extends DayDetailContentProps {
  open: boolean;
  onClose: () => void;
}

export const DayDetailDrawer: React.FC<DayDetailDrawerProps> = ({ open, onClose, ...rest }) => {
  const onStepDayRef = useRef(rest.onStepDay);
  onStepDayRef.current = rest.onStepDay;

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      const stepDay = onStepDayRef.current;
      if (!stepDay) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepDay(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepDay(1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden flex items-stretch sm:items-center justify-center bg-black/70 backdrop-blur-sm overscroll-contain overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Day activity summary"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-full h-[100dvh] max-h-[100dvh] rounded-none m-0 sm:max-w-lg sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl sm:my-4 sm:border sm:border-white/[0.1] sm:shadow-2xl bg-[#192028] px-3.5 sm:px-5 flex flex-col overflow-hidden box-border">
        <DayDetailContent {...rest} onClose={onClose} inModal />
      </div>
    </div>
  );
};
