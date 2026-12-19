import React, { useEffect, useState } from 'react';
import { Archive, Calendar, Check, X } from 'lucide-react';
import { ListItem } from '../types';
import { formatReadableDate, getTodayKey } from '../utils/dates';

interface CompleteTaskModalProps {
  open: boolean;
  task: ListItem | null;
  loggedMinutes: number;
  onClose: () => void;
  onConfirm: (input: { task: ListItem; minutes: number; date: string; note?: string }) => void;
  onMoveToLater: (task: ListItem) => void;
}

const MINUTE_PRESETS = [5, 10, 15, 30];

export const CompleteTaskModal: React.FC<CompleteTaskModalProps> = ({
  open,
  task,
  loggedMinutes,
  onClose,
  onConfirm,
  onMoveToLater,
}) => {
  const [minutesText, setMinutesText] = useState('5');
  const [date, setDate] = useState(getTodayKey());
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open || !task) return;
    setMinutesText('5');
    setDate(getTodayKey());
    setNote('');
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
  const isValidMinutes = Number.isFinite(parsedRaw) && parsedRaw >= 0 && parsedRaw <= 1440;
  const parsedMinutes = isValidMinutes ? Math.round(parsedRaw) : 0;

  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const todayKey = getTodayKey();
  const isBackdated = isValidDate && date < todayKey;
  const canSubmit = isValidMinutes && isValidDate;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onConfirm({
      task,
      minutes: parsedMinutes,
      date,
      note: note.trim() || undefined,
    });
  };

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
      <div className="w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#192028] border border-white/[0.1] p-5 sm:p-6 pb-safe shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 id="complete-task-modal-title" className="text-lg font-bold text-[#f2f4f7]">
              Update Task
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

        {/* Status Choice: Mark Done (default) vs Move to Later (immediate shelve) */}
        <div
          className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#12161b] border border-white/[0.08] mb-5"
          role="group"
          aria-label="Task status action"
        >
          <button
            type="button"
            aria-pressed="true"
            className="min-h-[44px] rounded-lg bg-[#d68563] text-[#12161b] px-3 text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Check className="w-4 h-4 stroke-[2.75] shrink-0" aria-hidden="true" />
            <span>Mark Done</span>
          </button>
          <button
            type="button"
            onClick={() => onMoveToLater(task)}
            className="min-h-[44px] rounded-lg bg-transparent text-[#c7d0db] hover:bg-white/[0.06] hover:text-[#f2f4f7] active:scale-[0.98] px-3 text-sm font-medium flex items-center justify-center gap-1.5 transition whitespace-nowrap"
          >
            <Archive className="w-4 h-4 text-[#9aa6b5] shrink-0" aria-hidden="true" />
            <span>Move to Later</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Time Spent (minutes) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label htmlFor="complete-task-minutes" className="text-xs font-medium text-[#9aa6b5]">
                Time Spent (minutes)
              </label>
              <span className="text-xs text-[#8492a3]">Enter 0 if logged earlier</span>
            </div>

            {/* Quick-tap preset chips */}
            <div className="grid grid-cols-4 gap-2 mb-2.5">
              {MINUTE_PRESETS.map((preset) => {
                const selected = isValidMinutes && parsedMinutes === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMinutesText(String(preset))}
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

            <div className="flex items-center gap-2.5">
              <input
                id="complete-task-minutes"
                type="number"
                inputMode="numeric"
                min={0}
                max={1440}
                step={1}
                value={minutesText}
                onChange={(e) => setMinutesText(e.target.value)}
                className="w-28 min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 font-mono text-base font-semibold text-[#f2f4f7] tabular-nums"
              />
              <span className="text-xs text-[#9aa6b5] leading-snug">
                {!isValidMinutes
                  ? 'Enter a number from 0 to 1440.'
                  : parsedMinutes === 0
                  ? 'Completes task without adding extra minutes.'
                  : `Logs ${parsedMinutes}m and earns Accomplishment checkmark.`}
              </span>
            </div>
          </div>

          {/* Completion Date (local YYYY-MM-DD) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="complete-task-date"
                className="text-xs font-medium text-[#9aa6b5] inline-flex items-center gap-1.5"
              >
                <Calendar className="w-3.5 h-3.5 text-[#8492a3]" aria-hidden="true" />
                <span>Completion Date</span>
              </label>
              {isValidDate && (
                <span className="text-xs text-[#c7d0db] tabular-nums">
                  {formatReadableDate(date)}
                  {date === todayKey ? ' · Today' : isBackdated ? ' · Backdated' : ''}
                </span>
              )}
            </div>
            <input
              id="complete-task-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] tabular-nums [color-scheme:dark]"
            />
          </div>

          {/* Optional Session Note */}
          <div>
            <label htmlFor="complete-task-note" className="block text-xs font-medium text-[#9aa6b5] mb-1.5">
              Session Note (optional)
            </label>
            <input
              id="complete-task-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., finished final section, dropped off package..."
              maxLength={280}
              className="w-full min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
            />
          </div>

          {/* Actions */}
          <div className="pt-1 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 rounded-xl bg-[#12161b] border border-white/[0.1] text-sm font-medium text-[#c7d0db] hover:bg-[#212a34] active:scale-[0.98] transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex-1 min-h-[48px] rounded-xl bg-[#d68563] px-4 text-sm font-semibold text-[#12161b] hover:brightness-105 active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed transition flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Check className="w-4 h-4 stroke-[2.75] shrink-0" aria-hidden="true" />
              <span>
                {parsedMinutes === 0 ? 'Mark Done (0m)' : `Mark Done & Log ${parsedMinutes}m`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
