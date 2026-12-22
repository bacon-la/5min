import React, { useEffect, useState } from 'react';
import { Archive, Calendar, X } from 'lucide-react';
import { ListItem } from '../types';
import { addDays, formatReadableDate, getTodayKey } from '../utils/dates';

interface MoveToLaterModalProps {
  open: boolean;
  task: ListItem | null;
  onClose: () => void;
  onConfirm: (taskId: string, laterUntil: string | null) => void;
}

const QUICK_OFFSETS: { label: string; days: number }[] = [
  { label: 'Tomorrow', days: 1 },
  { label: '3 days', days: 3 },
  { label: '1 week', days: 7 },
  { label: '2 weeks', days: 14 },
  { label: '1 month', days: 30 },
];

export const MoveToLaterModal: React.FC<MoveToLaterModalProps> = ({
  open,
  task,
  onClose,
  onConfirm,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>('');

  useEffect(() => {
    if (!open || !task) return;
    setSelectedDate(
      typeof task.unshelveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(task.unshelveDate)
        ? task.unshelveDate
        : ''
    );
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

  const todayKey = getTodayKey();
  const hasValidDate = /^\d{4}-\d{2}-\d{2}$/.test(selectedDate);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(task.id, hasValidDate ? selectedDate : null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-to-later-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-sm max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-2xl bg-[#192028] border-t sm:border border-white/[0.1] px-5 pt-3 pb-5 sm:p-5 pb-safe shadow-2xl">
        <div
          className="w-10 h-1.5 bg-white/20 rounded-full mx-auto mb-3 sm:hidden"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-3.5 min-w-0">
          <div className="min-w-0">
            <h2
              id="move-to-later-modal-title"
              className="text-base font-bold text-[#f2f4f7] leading-tight"
            >
              Move to Later
            </h2>
            <p className="mt-1 text-sm font-medium text-[#e6a082] break-words leading-snug">
              {task.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[40px] min-w-[40px] -mt-1 -mr-1 flex items-center justify-center rounded-xl text-[#9aa6b5] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 min-w-0">
          {/* Quick-select return date chips */}
          <div className="space-y-2 min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <label
                htmlFor="quick-defer-date"
                className="text-xs font-medium text-[#9aa6b5] inline-flex items-center gap-1.5 shrink-0"
              >
                <Calendar className="w-3.5 h-3.5 text-[#8492a3] shrink-0" aria-hidden="true" />
                <span>Return on</span>
              </label>
              <span
                className={`text-xs tabular-nums truncate ${
                  hasValidDate ? 'text-[#e6a082] font-medium' : 'text-[#8492a3]'
                }`}
              >
                {hasValidDate ? `Returns ${formatReadableDate(selectedDate)}` : 'No date'}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedDate('')}
                className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold transition active:scale-[0.98] whitespace-nowrap ${
                  !hasValidDate
                    ? 'bg-[#d68563] border-[#d68563] text-[#12161b]'
                    : 'bg-[#12161b] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34]'
                }`}
              >
                No date
              </button>
              {QUICK_OFFSETS.map((chip) => {
                const targetDate = addDays(todayKey, chip.days);
                const selected = hasValidDate && selectedDate === targetDate;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => setSelectedDate(targetDate)}
                    className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold transition active:scale-[0.98] whitespace-nowrap ${
                      selected
                        ? 'bg-[#d68563] border-[#d68563] text-[#12161b]'
                        : 'bg-[#12161b] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {/* Native local date input synced to chips */}
            <input
              id="quick-defer-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full min-h-[42px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3 text-sm text-[#f2f4f7] tabular-nums [color-scheme:dark]"
            />

            <p className="text-[11px] text-[#8492a3] leading-snug">
              {hasValidDate
                ? `Automatically returns to Finite Tasks on ${formatReadableDate(selectedDate)}. No time logged.`
                : 'Moves to Later without logging time or affecting stats.'}
            </p>
          </div>

          {/* Actions */}
          <div className="pt-0.5 flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl bg-[#12161b] border border-white/[0.1] text-sm font-medium text-[#c7d0db] hover:bg-[#212a34] active:scale-[0.98] transition shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-[#d68563] px-3.5 text-sm font-semibold text-[#12161b] hover:brightness-105 active:scale-[0.99] transition flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Archive className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Move to Later</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
