import React, { useEffect, useState } from 'react';
import { Archive, Calendar, Check, X } from 'lucide-react';
import { ListItem } from '../types';
import {
  combineLocalDateAndTime,
  computeAutoStartTime,
  formatReadableDate,
  getTodayKey,
} from '../utils/dates';
import { ReturnDatePicker } from './ReturnDatePicker';
import { StartTimePicker } from './StartTimePicker';

export type TaskAfterAction = 'done' | 'later' | 'keep';

interface CompleteTaskModalProps {
  open: boolean;
  task: ListItem | null;
  loggedMinutes: number;
  onClose: () => void;
  onConfirm: (input: {
    task: ListItem;
    minutes: number;
    date: string;
    startedAt: string | null;
    note?: string;
    afterAction: TaskAfterAction;
    unshelveDate?: string | null;
  }) => void;
  onMoveWithoutLogging: (taskId: string, laterUntil: string | null) => void;
}

const MINUTE_PRESETS = [5, 15, 25, 45];

export const CompleteTaskModal: React.FC<CompleteTaskModalProps> = ({
  open,
  task,
  loggedMinutes,
  onClose,
  onConfirm,
  onMoveWithoutLogging,
}) => {
  const [afterAction, setAfterAction] = useState<TaskAfterAction>('done');
  const [minutesText, setMinutesText] = useState('5');
  const [date, setDate] = useState(getTodayKey());
  const [openedAtMs, setOpenedAtMs] = useState<number>(() => Date.now());
  const [startTime, setStartTime] = useState<string>(() => computeAutoStartTime(Date.now(), 5));
  const [hasEditedTime, setHasEditedTime] = useState<boolean>(false);
  const [note, setNote] = useState('');
  const [unshelveDate, setUnshelveDate] = useState('');

  useEffect(() => {
    if (!open || !task) return;
    const nowMs = Date.now();
    const today = getTodayKey();
    setOpenedAtMs(nowMs);
    setAfterAction('done');
    setMinutesText('5');
    setDate(today);
    setStartTime(computeAutoStartTime(nowMs, 5));
    setHasEditedTime(false);
    setNote('');
    setUnshelveDate('');
  }, [open, task]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || !task) return null;

  const trimmedMinutes = minutesText.trim();
  const parsedRaw = trimmedMinutes === '' ? Number.NaN : Number(trimmedMinutes);
  const minAllowed = afterAction === 'keep' ? 1 : 0;
  const isValidMinutes =
    Number.isFinite(parsedRaw) &&
    Number.isInteger(parsedRaw) &&
    parsedRaw >= minAllowed &&
    parsedRaw <= 1440;
  const parsedMinutes = isValidMinutes ? parsedRaw : 0;

  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const todayKey = getTodayKey();
  const isBackdated = isValidDate && date < todayKey;
  const canSubmit = isValidMinutes && isValidDate;
  const hasValidUnshelveDate = /^\d{4}-\d{2}-\d{2}$/.test(unshelveDate);

  const handleMinutesChange = (nextMinutesText: string) => {
    setMinutesText(nextMinutesText);
    if (!hasEditedTime && date === getTodayKey()) {
      const trimmed = nextMinutesText.trim();
      const raw = trimmed === '' ? Number.NaN : Number(trimmed);
      const validMins =
        Number.isFinite(raw) && Number.isInteger(raw) && raw >= 1 && raw <= 1440 ? raw : 0;
      setStartTime(computeAutoStartTime(openedAtMs, validMins));
    }
  };

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    if (!hasEditedTime) {
      setStartTime(
        nextDate === getTodayKey() ? computeAutoStartTime(openedAtMs, parsedMinutes) : ''
      );
    }
  };

  const handleStartTimeChange = (nextTime: string) => {
    setStartTime(nextTime);
    setHasEditedTime(true);
  };

  const handleResetAutoStartTime = () => {
    const nowMs = Date.now();
    setOpenedAtMs(nowMs);
    setHasEditedTime(false);
    setStartTime(computeAutoStartTime(nowMs, parsedMinutes));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onConfirm({
      task,
      minutes: parsedMinutes,
      date,
      startedAt: combineLocalDateAndTime(date, startTime),
      note: note.trim() || undefined,
      afterAction,
      unshelveDate: afterAction === 'later' ? (hasValidUnshelveDate ? unshelveDate : null) : null,
    });
  };

  const headingText =
    afterAction === 'done'
      ? 'Complete Task'
      : afterAction === 'later'
      ? 'Log & Move to Later'
      : 'Log Progress';

  const submitLabel =
    afterAction === 'done'
      ? parsedMinutes === 0
        ? 'Complete (0m)'
        : `Log ${parsedMinutes}m & Complete`
      : afterAction === 'later'
      ? parsedMinutes === 0
        ? 'Move to Later (0m)'
        : `Log ${parsedMinutes}m & Move to Later`
      : `Log ${isValidMinutes ? `${parsedMinutes}m` : 'Session'} & Keep Active`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-task-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-2xl bg-[#192028] border border-white/[0.1] p-5 sm:p-6 pb-safe shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4 min-w-0">
          <div className="min-w-0">
            <h2 id="complete-task-modal-title" className="text-lg font-bold text-[#f2f4f7]">
              {headingText}
            </h2>
            <p className="mt-1 text-sm font-medium text-[#e6a082] break-words leading-snug">
              {task.title}
            </p>
            {loggedMinutes > 0 && (
              <p className="mt-1 text-xs text-[#9aa6b5] font-mono tabular-nums">
                {loggedMinutes}m already logged on this task
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] -mt-1 -mr-1 flex items-center justify-center rounded-xl text-[#9aa6b5] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 min-w-0">
          {/* Time Spent (minutes) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
              <label htmlFor="complete-task-minutes" className="text-xs font-medium text-[#9aa6b5] shrink-0">
                Time Spent (minutes)
              </label>
              <span className="text-xs text-[#8492a3] truncate">
                {afterAction === 'keep' ? '1+ min to log progress' : 'Enter 0 if logged earlier'}
              </span>
            </div>

            {/* Quick-tap preset chips */}
            <div className="grid grid-cols-4 gap-1.5 w-full">
              {MINUTE_PRESETS.map((preset) => {
                const selected = isValidMinutes && parsedMinutes === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleMinutesChange(String(preset))}
                    className={`min-h-[44px] rounded-xl border font-mono text-sm font-semibold tabular-nums transition active:scale-[0.98] ${
                      selected
                        ? 'bg-[#d68563] border-[#d68563] text-[#12161b]'
                        : 'bg-[#12161b] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34]'
                    }`}
                  >
                    {preset}m
                  </button>
                );
              })}
            </div>

            <div className="mt-2 flex items-center gap-2 min-w-0">
              <span className="text-xs text-[#8492a3] shrink-0">Custom</span>
              <input
                id="complete-task-minutes"
                type="number"
                inputMode="numeric"
                min={minAllowed}
                max={1440}
                step={1}
                value={minutesText}
                onChange={(e) => handleMinutesChange(e.target.value)}
                placeholder="Other minutes..."
                className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 font-mono text-sm font-semibold text-[#f2f4f7] tabular-nums placeholder:text-[#6e7b8b]"
              />
              <span className="text-xs text-[#8492a3] shrink-0">min</span>
            </div>
            <p className="mt-1.5 text-xs text-[#9aa6b5] leading-snug">
              {!isValidMinutes
                ? afterAction === 'keep'
                  ? 'Enter whole minutes from 1 to 1440.'
                  : 'Enter a whole number from 0 to 1440.'
                : parsedMinutes === 0
                ? afterAction === 'later'
                  ? 'Moves task to Later without adding extra minutes.'
                  : 'Completes task without adding extra minutes.'
                : parsedMinutes >= 5 || afterAction === 'done'
                ? `Logs ${parsedMinutes}m and earns Accomplishment checkmark.`
                : `Logs ${parsedMinutes}m toward today's 5-minute total.`}
            </p>
          </div>

          {/* Session Date (local YYYY-MM-DD) */}
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
              <label
                htmlFor="complete-task-date"
                className="text-xs font-medium text-[#9aa6b5] inline-flex items-center gap-1.5 shrink-0"
              >
                <Calendar className="w-3.5 h-3.5 text-[#8492a3]" aria-hidden="true" />
                <span>Date</span>
              </label>
              {isValidDate && (
                <span className="text-xs text-[#c7d0db] tabular-nums truncate">
                  {formatReadableDate(date)}
                  {date === todayKey ? ' · Today' : isBackdated ? ' · Backdated' : ''}
                </span>
              )}
            </div>
            <input
              id="complete-task-date"
              type="date"
              value={date}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full min-w-0 min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] tabular-nums [color-scheme:dark]"
            />
          </div>

          {/* Start Time Picker */}
          <StartTimePicker
            value={startTime}
            onChange={handleStartTimeChange}
            inputId="complete-task-start-time"
            autoConfig={{
              isToday: date === todayKey,
              durationMinutes: parsedMinutes,
              isAutoLinked: !hasEditedTime && date === todayKey && parsedMinutes > 0,
              hasEditedTime,
              onResetAuto: handleResetAutoStartTime,
            }}
          />

          {/* Optional Session Note */}
          <div>
            <label htmlFor="complete-task-note" className="block text-xs font-medium text-[#9aa6b5] mb-1.5">
              Session Note <span className="text-[#6e7b8b] font-normal">(optional)</span>
            </label>
            <input
              id="complete-task-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., finished final section, folded load..."
              maxLength={280}
              className="w-full min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
            />
          </div>

          {/* After Logging: 3-option segmented row */}
          <div className="min-w-0">
            <span className="block text-xs font-medium text-[#9aa6b5] mb-1.5">
              After logging
            </span>
            <div
              className="grid grid-cols-3 gap-1.5 w-full p-1 rounded-xl bg-[#12161b] border border-white/[0.08]"
              role="radiogroup"
              aria-label="Task action after logging"
            >
              <button
                type="button"
                role="radio"
                aria-checked={afterAction === 'done'}
                onClick={() => setAfterAction('done')}
                className={`min-h-[40px] px-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                  afterAction === 'done'
                    ? 'bg-[#d68563] text-[#12161b]'
                    : 'text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-white/[0.04]'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[2.75] shrink-0" aria-hidden="true" />
                <span>Complete</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={afterAction === 'later'}
                onClick={() => setAfterAction('later')}
                className={`min-h-[40px] px-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                  afterAction === 'later'
                    ? 'bg-[#d68563] text-[#12161b]'
                    : 'text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-white/[0.04]'
                }`}
              >
                <Archive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Move to Later</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={afterAction === 'keep'}
                onClick={() => setAfterAction('keep')}
                className={`min-h-[40px] px-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                  afterAction === 'keep'
                    ? 'bg-[#d68563] text-[#12161b]'
                    : 'text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-white/[0.04]'
                }`}
              >
                Keep active
              </button>
            </div>

            {afterAction === 'later' && (
              <>
                <ReturnDatePicker
                  baseDate={isValidDate ? date : todayKey}
                  value={unshelveDate}
                  onChange={setUnshelveDate}
                  accent="accomplishment"
                  inputId="complete-unshelve-date"
                />
                <div className="mt-1.5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onMoveWithoutLogging(task.id, hasValidUnshelveDate ? unshelveDate : null);
                      onClose();
                    }}
                    className="py-1 px-1 text-xs font-medium text-[#9aa6b5] hover:text-[#e6a082] underline underline-offset-2 decoration-white/25 hover:decoration-[#e6a082]/60 transition"
                  >
                    Move without logging time
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Actions */}
          <div className="pt-1 flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 rounded-xl bg-[#12161b] border border-white/[0.1] text-sm font-medium text-[#c7d0db] hover:bg-[#212a34] active:scale-[0.98] transition shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex-1 min-w-0 min-h-[48px] rounded-xl bg-[#d68563] px-3.5 text-sm font-semibold text-[#12161b] hover:brightness-105 active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed transition flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {afterAction === 'later' ? (
                <Archive className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <Check className="w-4 h-4 stroke-[2.75] shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{submitLabel}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
