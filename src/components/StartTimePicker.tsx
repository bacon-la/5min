import React, { useEffect, useState } from 'react';
import { Clock, X } from 'lucide-react';
import {
  computeAutoStartTime,
  formatCompactDuration,
  formatHHMMTo12Hour,
  getCurrentLocalTimeHHMM,
} from '../utils/dates';

export interface StartTimeAutoConfig {
  /** Whether the selected date is today (Auto only applies to today) */
  isToday: boolean;
  /** Current valid duration in minutes (0 when empty/invalid/zero) */
  durationMinutes: number;
  /** True when Start Time is currently auto-linked to now - duration */
  isAutoLinked: boolean;
  /** True once the user has manually edited or cleared Start Time */
  hasEditedTime: boolean;
  /** Resets reference time to Date.now(), clears hasEditedTime, and recalculates Start Time */
  onResetAuto: () => void;
}

interface StartTimePickerProps {
  /** Local HH:MM string (e.g. "09:15"), or "" when untimed (No time) */
  value: string;
  /** Called whenever the user manually edits the time, taps Now, or taps × No time */
  onChange: (nextTimeHHMM: string) => void;
  /** Input element id for accessible labeling */
  inputId: string;
  /** Compact variant for inline row editing (Day Detail) */
  compact?: boolean;
  /** Optional duration-linked Auto mode (replaces Now shortcut with Auto + subtle inline hint) */
  autoConfig?: StartTimeAutoConfig;
}

export const StartTimePicker: React.FC<StartTimePickerProps> = ({
  value,
  onChange,
  inputId,
  compact = false,
  autoConfig,
}) => {
  const [tickMs, setTickMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      setTickMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const nowHHMM = getCurrentLocalTimeHHMM(new Date(tickMs));
  const formatted = formatHHMMTo12Hour(value);
  const hasValidTime = formatted.length > 0;

  // Auto shortcut visibility (when autoConfig is provided)
  const liveAutoHHMM = autoConfig
    ? computeAutoStartTime(tickMs, autoConfig.durationMinutes)
    : '';
  const showAutoButton = Boolean(
    autoConfig &&
      autoConfig.isToday &&
      autoConfig.durationMinutes > 0 &&
      (autoConfig.hasEditedTime || value !== liveAutoHHMM)
  );

  // Fallback Now shortcut (only when autoConfig is NOT provided, e.g., Day Detail or post-timer)
  const showNowButton = !autoConfig && (!hasValidTime || value !== nowHHMM);

  // Determine whether an auto-linked 00:00 value was clamped at local midnight
  const isMidnightClamped = (() => {
    if (!autoConfig || !autoConfig.isAutoLinked || value !== '00:00' || autoConfig.durationMinutes <= 0) {
      return false;
    }
    const now = new Date(tickMs);
    const startOfDayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
    return tickMs - autoConfig.durationMinutes * 60_000 < startOfDayMs;
  })();

  const autoHintSuffix =
    autoConfig && autoConfig.isAutoLinked && hasValidTime && autoConfig.durationMinutes > 0
      ? isMidnightClamped
        ? 'Auto'
        : `${formatCompactDuration(autoConfig.durationMinutes)} ago`
      : null;

  const handleSetNow = () => {
    const now = Date.now();
    setTickMs(now);
    onChange(getCurrentLocalTimeHHMM(new Date(now)));
  };

  const handleResetAuto = () => {
    if (!autoConfig) return;
    setTickMs(Date.now());
    autoConfig.onResetAuto();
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

        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`text-xs tabular-nums truncate ${
              hasValidTime ? 'text-[#c7d0db]' : 'text-[#8492a3]'
            }`}
          >
            {hasValidTime ? formatted : 'No time'}
            {autoHintSuffix && (
              <span className="text-[#8492a3]"> · {autoHintSuffix}</span>
            )}
          </span>
          {showAutoButton && (
            <button
              type="button"
              onClick={handleResetAuto}
              title="Reset start time to now minus duration"
              className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.1] text-[11px] font-medium text-[#c7d0db] hover:bg-white/[0.11] hover:text-[#f2f4f7] active:scale-[0.97] transition whitespace-nowrap shrink-0"
            >
              Auto
            </button>
          )}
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
