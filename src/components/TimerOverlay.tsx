import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, Pause, Play, Square, Volume2, VolumeX, X } from 'lucide-react';
import { ActiveTimer, DIFFICULTY_LABELS, Difficulty, FIVE_MINUTE_THRESHOLD } from '../types';
import { playFiveMinuteChime } from '../utils/audio';
import { formatElapsedClock } from '../utils/dates';

interface TimerOverlayProps {
  timer: ActiveTimer | null;
  hiddenForModal?: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onTogglePause: () => void;
  onUpdateTimer: (patch: Partial<ActiveTimer>) => void;
  onCancel: () => void;
  onRequestStopAndSave: (minutes: number, difficulty: Difficulty) => void;
}

const FIVE_MIN_SECONDS = FIVE_MINUTE_THRESHOLD * 60;
const DIFFICULTIES: Difficulty[] = [1, 2, 3, 4, 5];

function computeElapsedSeconds(timer: ActiveTimer): number {
  if (timer.isPaused) {
    return Math.floor(timer.accumulatedSeconds);
  }
  const runningDelta = Math.max(0, (Date.now() - timer.segmentStartedAtMs) / 1000);
  return Math.floor(timer.accumulatedSeconds + runningDelta);
}

export const TimerOverlay: React.FC<TimerOverlayProps> = ({
  timer,
  hiddenForModal = false,
  soundEnabled,
  onToggleSound,
  onTogglePause,
  onUpdateTimer,
  onCancel,
  onRequestStopAndSave,
}) => {
  const [minimized, setMinimized] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Reset minimized state whenever a brand-new timer session starts
  useEffect(() => {
    if (timer) {
      setMinimized(false);
      setElapsedSeconds(computeElapsedSeconds(timer));
    }
  }, [timer?.segmentStartedAtMs, timer?.category, timer?.sourceItemId, timer?.title]);

  // Live tick synced to wall-clock timestamps (stays accurate if phone screen locks)
  useEffect(() => {
    if (!timer) return;
    const sync = () => {
      const secs = computeElapsedSeconds(timer);
      setElapsedSeconds(secs);
      if (secs >= FIVE_MIN_SECONDS && !timer.fiveMinAlerted) {
        onUpdateTimer({ fiveMinAlerted: true });
        if (soundEnabled) {
          playFiveMinuteChime();
        }
      }
    };

    sync();
    if (timer.isPaused) return;
    const id = window.setInterval(sync, 250);
    return () => window.clearInterval(id);
  }, [timer, soundEnabled, onUpdateTimer]);

  if (!timer || hiddenForModal) return null;

  const isAcc = timer.category === 'accomplishment';
  const accentHex = isAcc ? '#d68563' : '#85ab8e';
  const displayTitle = timer.title?.trim()
    ? timer.title
    : isAcc
    ? 'Accomplishment Session'
    : 'Pleasure Session';
  const isUntagged = !timer.title?.trim();

  const reachedFiveMin = elapsedSeconds >= FIVE_MIN_SECONDS;
  const progressRatio = Math.min(1, elapsedSeconds / FIVE_MIN_SECONDS);
  const remainingToFive = Math.max(0, FIVE_MIN_SECONDS - elapsedSeconds);
  const minutesToSave = Math.max(1, Math.round(elapsedSeconds / 60));

  // SVG Ring math
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - progressRatio);

  if (minimized) {
    return (
      <div className="fixed bottom-[76px] lg:bottom-6 left-4 right-4 lg:left-auto lg:right-6 lg:w-96 z-40">
        <div
          className="rounded-2xl bg-[#192028]/95 backdrop-blur-md border p-3 flex items-center justify-between gap-3 shadow-2xl"
          style={{ borderColor: reachedFiveMin ? accentHex : 'rgba(61, 136, 186, 0.55)' }}
        >
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[44px]"
          >
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold"
              style={{
                backgroundColor: reachedFiveMin ? accentHex : `${accentHex}24`,
                color: reachedFiveMin ? '#12161b' : accentHex,
              }}
            >
              {reachedFiveMin ? <Check className="w-5 h-5 stroke-[2.75]" /> : '5m'}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#f2f4f7] truncate">{displayTitle}</p>
              <p className="text-xs text-[#9aa6b5] font-mono tabular-nums">
                <span className="font-bold text-[#f2f4f7]">{formatElapsedClock(elapsedSeconds)}</span>
                {reachedFiveMin ? ' · Checkmark earned' : ` · ${formatElapsedClock(remainingToFive)} left`}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onRequestStopAndSave(minutesToSave, timer.difficulty)}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#3d88ba] text-xs font-semibold text-white hover:bg-[#4996ca] whitespace-nowrap shrink-0"
          >
            Stop &amp; Save
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#12161b]/95 backdrop-blur-md flex flex-col justify-between overflow-y-auto px-5 py-5 pb-safe"
      role="dialog"
      aria-modal="true"
      aria-label="Activity timer"
    >
      {/* Top Bar */}
      <div className="w-full max-w-lg mx-auto flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMinimized(true)}
          aria-label="Minimize timer"
          className="min-h-[44px] px-3 rounded-xl bg-[#192028] border border-white/[0.08] text-xs font-medium text-[#c7d0db] hover:text-[#f2f4f7] flex items-center gap-1.5 transition"
        >
          <ChevronDown className="w-4 h-4" />
          <span>Minimize</span>
        </button>

        <span className="font-mono text-xs font-bold" style={{ color: accentHex }}>
          {isAcc ? 'Accomplishment Timer' : 'Pleasure Timer'}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute 5-minute chime' : 'Enable 5-minute chime'}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#192028] border border-white/[0.08] text-[#c7d0db] hover:text-[#f2f4f7] transition"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-[#8492a3]" />}
          </button>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Discard timer"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#192028] border border-white/[0.08] text-[#9aa6b5] hover:text-[#f2f4f7] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Center Display */}
      <div className="w-full max-w-lg mx-auto my-auto py-6 flex flex-col items-center text-center">
        <h2 className="text-xl sm:text-2xl font-bold text-[#f2f4f7] text-balance max-w-md">
          {displayTitle}
        </h2>
        {isUntagged && (
          <p className="mt-1.5 text-xs text-[#9aa6b5]">
            Choose or type what you did when you tap Stop &amp; Save.
          </p>
        )}

        {/* 5-Minute Goal Ring */}
        <div className="relative mt-6 flex items-center justify-center">
          <svg className="w-60 h-60 sm:w-64 sm:h-64 -rotate-90" viewBox="0 0 240 240" aria-hidden="true">
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="12"
            />
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke={reachedFiveMin ? accentHex : '#3d88ba'}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
              style={{ transition: 'stroke-dashoffset 250ms linear, stroke 300ms ease' }}
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-5xl sm:text-[52px] font-bold text-[#f2f4f7] tabular-nums tracking-tight">
              {formatElapsedClock(elapsedSeconds)}
            </span>
            <span className="mt-2 text-xs text-[#9aa6b5] font-mono tabular-nums">
              {reachedFiveMin
                ? '5:00 goal reached · Counting up'
                : `${formatElapsedClock(remainingToFive)} to 5:00 checkmark`}
            </span>
          </div>
        </div>

        {/* 5-Minute Goal Marker Bar & Cue */}
        <div className="w-full max-w-sm mt-6 space-y-2.5">
          {reachedFiveMin ? (
            <div
              role="status"
              style={{
                backgroundColor: `${accentHex}20`,
                borderColor: `${accentHex}66`,
              }}
              className="rounded-xl border px-4 py-3 flex items-center justify-center gap-2.5 text-left"
            >
              <span
                style={{ backgroundColor: accentHex }}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#12161b]"
              >
                <Check className="w-4 h-4 stroke-[3]" />
              </span>
              <p className="text-sm font-medium text-[#f2f4f7]">
                Checkmark earned! Keep going or tap Stop &amp; Save anytime.
              </p>
            </div>
          ) : (
            <div className="px-2">
              <div className="flex items-center justify-between text-xs text-[#9aa6b5] tabular-nums mb-1.5">
                <span>0:00</span>
                <span className="font-medium text-[#7cbce6]">5:00 Checkmark Goal</span>
              </div>
              <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#3d88ba]"
                  style={{ width: `${Math.round(progressRatio * 100)}%`, transition: 'width 250ms linear' }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Difficulty Adjustment */}
        <div className="w-full max-w-sm mt-7 text-left">
          <div className="flex items-center justify-between text-xs text-[#9aa6b5] mb-2">
            <span>Difficulty rating</span>
            <span className="tabular-nums text-[#d9e0e8]">
              {timer.difficulty}/5 · {DIFFICULTY_LABELS[timer.difficulty]}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {DIFFICULTIES.map((d) => {
              const selected = timer.difficulty === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onUpdateTimer({ difficulty: d })}
                  style={
                    selected
                      ? { backgroundColor: accentHex, borderColor: accentHex, color: '#12161b' }
                      : undefined
                  }
                  className={`min-h-[44px] rounded-xl border font-mono text-sm font-semibold tabular-nums transition ${
                    selected ? '' : 'bg-[#192028] border-white/[0.08] text-[#c7d0db]'
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Controls (Thumb Zone) */}
      <div className="w-full max-w-lg mx-auto grid grid-cols-12 gap-3 pt-3">
        <button
          type="button"
          onClick={onTogglePause}
          className="col-span-5 min-h-[52px] flex items-center justify-center gap-2 rounded-xl bg-[#192028] border border-white/[0.12] text-sm font-semibold text-[#f2f4f7] hover:bg-[#212a34] active:scale-[0.98] transition"
        >
          {timer.isPaused ? (
            <>
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>Resume</span>
            </>
          ) : (
            <>
              <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>Pause</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => onRequestStopAndSave(minutesToSave, timer.difficulty)}
          className="col-span-7 min-h-[52px] flex items-center justify-center gap-2 rounded-xl bg-[#3d88ba] text-sm font-semibold text-white hover:bg-[#4996ca] active:scale-[0.98] transition whitespace-nowrap"
        >
          <Square className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
          <span>Stop &amp; Save ({minutesToSave}m)</span>
        </button>
      </div>
    </div>
  );
};
