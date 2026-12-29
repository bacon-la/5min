import React, { useEffect, useState } from 'react';
import { Clock, X } from 'lucide-react';
import { formatHHMMTo12Hour, getCurrentLocalTimeHHMM } from '../utils/dates';

interface StartTimePickerProps {
  /** Local HH:MM string (e.g. "09:15"), or "" when untimed (No time) */
  value: string;
  /** Called whenever the user manually edits the time, taps Now, or taps × No time */
  onChange: (nextTimeHHMM: string) => void;
  /** Input element id for accessible labeling */
  inputId: string;
  /** Compact variant for inline row editing (Day Detail) */
  compact?: boolean;
}

export const StartTimePicker: React.FC<StartTimePickerProps> = ({
  value,
  onChange,
  inputId,
  compact = false,
}) => {
  const [nowHHMM, setNowHHMM] = useState<string>(() => getCurrentLocalTimeHHMM());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowHHMM(getCurrentLocalTimeHHMM());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const formatted = formatHHMMTo12Hour(value);
  const hasValidTime = formatted.length > 0;
  const showNowButton = !hasValidTime || value !== nowHHMM;

  const handleSetNow = () => {
    const current = getCurrentLocalTimeHHMM();
    setNowHHMM(current);
    onChange(current);
  };

  return (
    <div className="w-full min-w-0">
      {/* Label row */}
      <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
        <label
          htmlFor={inputId}
          className="text-xs font-medium text-[#9aa6b5] inline-flex items-center gap-1.5 shrink-0"
        >
          <Clock className="w-3.5 h-3.5 text-[#8492a3] shrink-0" aria-hidden="true" />
          <span>Start Time</span>
        </label>

        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <span
            className={`text-xs tabular-nums whitespace-nowrap ${
              hasValidTime ? 'text-[#c7d0db]' : 'text-[#8492a3]'
            }`}
          >
            {hasValidTime ? formatted : 'No time'}
          </span>
          {showNowButton && (
            <button
              type="button"
              onClick={handleSetNow}
              className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.1] text-[11px] font-medium text-[#c7d0db] hover:bg-white/[0.11] hover:text-[#f2f4f7] active:scale-[0.97] transition whitespace-nowrap shrink-0"
            >
              Now
            </button>
          )}
        </div>
      </div>

      {/* Input row: native <input type="time"> + compact × No time button */}
      <div className="flex items-center gap-2 w-full min-w-0">
        <input
          id={inputId}
          type="time"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`flex-1 min-w-0 border border-white/[0.12] text-[#f2f4f7] tabular-nums [color-scheme:dark] ${
            compact
              ? 'min-h-[40px] rounded-lg bg-[#192028] px-3 text-xs sm:text-sm'
              : 'min-h-[46px] rounded-xl bg-[#12161b] px-3.5 text-sm'
          }`}
        />
        <button
          type="button"
          onClick={() => onChange('')}
          disabled={!hasValidTime}
          aria-label="Clear start time"
          title="Save without a start time"
          className={`border text-xs font-medium inline-flex items-center gap-1 transition whitespace-nowrap shrink-0 ${
            compact ? 'min-h-[40px] px-2.5 rounded-lg' : 'min-h-[46px] px-2.5 rounded-xl'
          } ${
            hasValidTime
              ? compact
                ? 'bg-[#192028] border-white/[0.12] text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] active:scale-[0.98]'
                : 'bg-[#12161b] border-white/[0.12] text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] active:scale-[0.98]'
              : 'bg-transparent border-white/[0.06] text-[#6e7b8b] cursor-default'
          }`}
        >
          <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>No time</span>
        </button>
      </div>
    </div>
  );
};
