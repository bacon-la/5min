import React from 'react';
import { Calendar, X } from 'lucide-react';
import { addDays, formatReadableDate, getTodayKey } from '../utils/dates';

interface ReturnDatePickerProps {
  /** Base local YYYY-MM-DD date from which quick offset chips are calculated (defaults to today) */
  baseDate?: string;
  /** Current local YYYY-MM-DD return date, or '' when no date is set */
  value: string;
  onChange: (nextDate: string) => void;
  /** Accent theme for active quick-select chips */
  accent?: 'accomplishment' | 'pleasure';
  /** Input element id for accessible labeling */
  inputId: string;
  /** Optional subtle surface variant for nested cards */
  compact?: boolean;
}

const QUICK_OFFSETS: { label: string; days: number }[] = [
  { label: 'Tomorrow', days: 1 },
  { label: '3 days', days: 3 },
  { label: '1 week', days: 7 },
  { label: '2 weeks', days: 14 },
  { label: '1 month', days: 30 },
];

export const ReturnDatePicker: React.FC<ReturnDatePickerProps> = ({
  baseDate,
  value,
  onChange,
  accent = 'accomplishment',
  inputId,
  compact = false,
}) => {
  const anchorDate =
    baseDate && /^\d{4}-\d{2}-\d{2}$/.test(baseDate) ? baseDate : getTodayKey();
  const hasValidDate = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const isAcc = accent === 'accomplishment';

  const activeChipClasses = isAcc
    ? 'bg-[#d68563] border-[#d68563] text-[#12161b]'
    : 'bg-[#85ab8e] border-[#85ab8e] text-[#12161b]';

  return (
    <div
      className={`mt-2 rounded-xl border border-white/[0.08] min-w-0 ${
        compact ? 'bg-[#192028] p-2.5 space-y-2' : 'bg-[#12161b] p-3 space-y-2.5'
      }`}
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <label
          htmlFor={inputId}
          className="text-xs font-medium text-[#9aa6b5] inline-flex items-center gap-1.5 shrink-0"
        >
          <Calendar className="w-3.5 h-3.5 text-[#8492a3] shrink-0" aria-hidden="true" />
          <span>Return on</span>
        </label>
        <span
          className={`text-xs tabular-nums truncate ${
            hasValidDate
              ? isAcc
                ? 'text-[#e6a082] font-medium'
                : 'text-[#9bc0a4] font-medium'
              : 'text-[#8492a3]'
          }`}
        >
          {hasValidDate ? `Returns ${formatReadableDate(value)}` : 'No date (stays in Later)'}
        </span>
      </div>

      {/* Quick-select offset chips relative to anchorDate */}
      <div className="flex flex-wrap gap-1.5 min-w-0">
        {QUICK_OFFSETS.map((chip) => {
          const targetDate = addDays(anchorDate, chip.days);
          const selected = hasValidDate && value === targetDate;
          return (
            <button
              key={chip.label}
              type="button"
              onClick={() => onChange(targetDate)}
              className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold transition active:scale-[0.98] whitespace-nowrap ${
                selected
                  ? activeChipClasses
                  : compact
                  ? 'bg-[#12161b] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34]'
                  : 'bg-[#192028] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34]'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {/* Native local date input + No date / Clear control */}
      <div className="flex items-center gap-1.5 min-w-0">
        <input
          id={inputId}
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`flex-1 min-w-0 min-h-[40px] rounded-lg border border-white/[0.12] px-3 text-xs sm:text-sm text-[#f2f4f7] tabular-nums [color-scheme:dark] ${
            compact ? 'bg-[#12161b]' : 'bg-[#192028]'
          }`}
        />
        <button
          type="button"
          onClick={() => onChange('')}
          disabled={!hasValidDate}
          aria-label="Clear return date"
          title="Keep in Later without a return date"
          className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 transition whitespace-nowrap shrink-0 ${
            hasValidDate
              ? 'bg-[#192028] border-white/[0.12] text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] active:scale-[0.98]'
              : 'bg-transparent border-white/[0.06] text-[#6e7b8b] cursor-default'
          }`}
        >
          <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>No date</span>
        </button>
      </div>
    </div>
  );
};
