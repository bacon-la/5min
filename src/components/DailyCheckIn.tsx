import React, { useEffect, useState } from 'react';
import { Check, Pencil, Pill, X } from 'lucide-react';
import { ENERGY_LABELS, EnergyScore, MOOD_LABELS, MoodScore } from '../types';

interface DailyCheckInProps {
  dateKey: string;
  mood?: MoodScore;
  energy?: EnergyScore;
  sleepHours?: number | null;
  dailyNote?: string;
  vraylarTaken?: boolean;
  onChangeMood: (mood: MoodScore | null) => void;
  onChangeEnergy: (energy: EnergyScore | null) => void;
  onChangeSleepHours: (hours: number | null) => void;
  onChangeDailyNote: (note: string) => void;
  onChangeVraylarTaken: (taken: boolean) => void;
  moodLabel?: string;
}

const SCORES: (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];
const SLEEP_TICKS = [6, 7, 8, 9, 10] as const;

function formatSleepHours(hours: number): string {
  return `${Number(hours.toFixed(2))}h`;
}

export const DailyCheckIn: React.FC<DailyCheckInProps> = ({
  dateKey,
  mood,
  energy,
  sleepHours,
  dailyNote,
  vraylarTaken,
  onChangeMood,
  onChangeEnergy,
  onChangeSleepHours,
  onChangeDailyNote,
  onChangeVraylarTaken,
  moodLabel,
}) => {
  const noteValue = dailyNote ?? '';
  const isVraylarTaken = vraylarTaken === true;
  const isSleepLogged = typeof sleepHours === 'number' && Number.isFinite(sleepHours);
  const clampedSliderValue = isSleepLogged ? Math.max(6, Math.min(10, sleepHours)) : 8;
  const isSleepOutOfRange = isSleepLogged && (sleepHours < 6 || sleepHours > 10);

  const [isEditingSleep, setIsEditingSleep] = useState(false);
  const [customSleepDraft, setCustomSleepDraft] = useState('');
  const [customSleepError, setCustomSleepError] = useState<string | null>(null);

  useEffect(() => {
    setIsEditingSleep(false);
    setCustomSleepDraft('');
    setCustomSleepError(null);
  }, [dateKey]);

  const openCustomSleepEditor = () => {
    setCustomSleepDraft(isSleepLogged ? String(Number(sleepHours.toFixed(2))) : '');
    setCustomSleepError(null);
    setIsEditingSleep(true);
  };

  const cancelCustomSleepEditor = () => {
    setIsEditingSleep(false);
    setCustomSleepError(null);
  };

  const commitCustomSleep = (closeIfEmpty = false) => {
    const trimmed = customSleepDraft.trim();
    if (!trimmed) {
      if (closeIfEmpty) {
        setIsEditingSleep(false);
        setCustomSleepError(null);
      } else {
        setCustomSleepError('Enter 0 to 24 hours.');
      }
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 24) {
      setCustomSleepError('Enter a value between 0 and 24 hours.');
      return;
    }
    onChangeSleepHours(Math.round(parsed * 100) / 100);
    setCustomSleepError(null);
    setIsEditingSleep(false);
  };

  const handleCustomSleepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    commitCustomSleep(false);
  };

  const handleCustomSleepBlur = (e: React.FocusEvent<HTMLFormElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      commitCustomSleep(true);
    }
  };

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      {/* Mood (1–5) */}
      <div className="w-full max-w-full min-w-0" data-no-swipe="true">
        <div className="flex items-baseline justify-between gap-2 mb-2 min-w-0">
          <span className="text-sm font-medium text-[#f2f4f7] truncate">{moodLabel ?? 'Mood (1–5)'}</span>
          <span className="text-xs text-[#9aa6b5] tabular-nums shrink-0">
            {mood ? `${mood}/5 · ${MOOD_LABELS[mood]}` : 'Not rated'}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1.5 sm:gap-2 w-full max-w-full" role="radiogroup" aria-label={moodLabel ?? 'Mood (1 to 5)'}>
          {SCORES.map((score) => {
            const isSelected = mood === score;
            return (
              <button
                key={score}
                type="button"
                role="radio"
                aria-checked={isSelected}
                aria-label={`Mood ${score} of 5: ${MOOD_LABELS[score]}`}
                onClick={() => onChangeMood(isSelected ? null : score)}
                className={`min-h-[48px] min-w-0 w-full overflow-hidden px-0.5 flex flex-col items-center justify-center rounded-xl border text-center transition active:scale-[0.97] ${
                  isSelected
                    ? 'bg-[#3d88ba] border-[#3d88ba] text-white font-semibold'
                    : 'bg-[#12161b] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7]'
                }`}
              >
                <span className="font-mono text-base font-bold tabular-nums leading-none">{score}</span>
                <span
                  className={`mt-1 text-[10px] leading-none truncate max-w-full px-0.5 ${
                    isSelected ? 'text-white/90' : 'text-[#8492a3]'
                  }`}
                >
                  {MOOD_LABELS[score]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Energy (1–5) directly beneath Mood */}
      <div className="w-full max-w-full min-w-0" data-no-swipe="true">
        <div className="flex items-baseline justify-between gap-2 mb-2 min-w-0">
          <span className="text-sm font-medium text-[#f2f4f7] truncate">Energy (1–5)</span>
          <span className="text-xs text-[#9aa6b5] tabular-nums shrink-0">
            {energy ? `${energy}/5 · ${ENERGY_LABELS[energy]}` : 'Not rated'}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1.5 sm:gap-2 w-full max-w-full" role="radiogroup" aria-label="Energy (1 to 5)">
          {SCORES.map((score) => {
            const isSelected = energy === score;
            return (
              <button
                key={score}
                type="button"
                role="radio"
                aria-checked={isSelected}
                aria-label={`Energy ${score} of 5: ${ENERGY_LABELS[score]}`}
                onClick={() => onChangeEnergy(isSelected ? null : score)}
                className={`min-h-[48px] min-w-0 w-full overflow-hidden px-0.5 flex flex-col items-center justify-center rounded-xl border text-center transition active:scale-[0.97] ${
                  isSelected
                    ? 'bg-[#a5b4fc] border-[#a5b4fc] text-[#12161b] font-semibold'
                    : 'bg-[#12161b] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7]'
                }`}
              >
                <span className="font-mono text-base font-bold tabular-nums leading-none">{score}</span>
                <span
                  className={`mt-1 text-[10px] leading-none truncate max-w-full px-0.5 ${
                    isSelected ? 'text-[#12161b]/80' : 'text-[#8492a3]'
                  }`}
                >
                  {ENERGY_LABELS[score]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sleep directly beneath Energy */}
      <div className="w-full max-w-full min-w-0">
        <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
          <label htmlFor={`daily-sleep-${dateKey}`} className="text-sm font-medium text-[#f2f4f7] truncate">
            Sleep
          </label>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={openCustomSleepEditor}
              aria-label={
                isSleepLogged
                  ? `Sleep ${formatSleepHours(sleepHours)}. Tap to enter custom sleep hours`
                  : 'Sleep not logged. Tap to enter custom sleep hours'
              }
              className={`min-h-[28px] px-2 rounded-lg border text-xs inline-flex items-center gap-1 tabular-nums transition active:scale-[0.98] ${
                isSleepLogged
                  ? 'bg-[#6aa6a8]/16 border-[#6aa6a8]/45 text-[#9fd2d4] font-medium hover:bg-[#6aa6a8]/24'
                  : 'bg-[#12161b] border-white/[0.1] text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-[#212a34]'
              }`}
            >
              {isSleepLogged ? (
                <>
                  <span>{formatSleepHours(sleepHours)}</span>
                  <Pencil className="w-3 h-3 opacity-80 shrink-0" aria-hidden="true" />
                </>
              ) : (
                <>
                  <span>Not logged</span>
                  <span aria-hidden="true" className="text-[#6e7b8b]">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[#88c1c3]">
                    <Pencil className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                    <span>Custom</span>
                  </span>
                </>
              )}
            </button>
            {isSleepLogged && (
              <button
                type="button"
                onClick={() => {
                  onChangeSleepHours(null);
                  setIsEditingSleep(false);
                  setCustomSleepError(null);
                }}
                aria-label="Clear sleep hours"
                title="Clear sleep"
                className="h-7 w-7 flex items-center justify-center rounded-lg text-[#8492a3] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div
          data-no-swipe="true"
          className="rounded-xl bg-[#12161b] border border-white/[0.08] px-3 pt-2.5 pb-2 w-full max-w-full min-w-0 box-border"
        >
          {isEditingSleep ? (
            <form
              onSubmit={handleCustomSleepSubmit}
              onBlur={handleCustomSleepBlur}
              className="space-y-1.5 w-full max-w-full min-w-0"
            >
              <div className="flex items-center gap-1.5 w-full max-w-full min-w-0">
                <input
                  id={`daily-sleep-custom-${dateKey}`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={24}
                  step={0.25}
                  value={customSleepDraft}
                  onChange={(e) => {
                    setCustomSleepDraft(e.target.value);
                    if (customSleepError) setCustomSleepError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      cancelCustomSleepEditor();
                    }
                  }}
                  placeholder="e.g. 5.5 or 11"
                  aria-label="Custom sleep hours (0 to 24)"
                  autoFocus
                  className="flex-1 min-w-0 min-h-[38px] rounded-lg bg-[#192028] border border-white/[0.14] px-2.5 text-sm font-mono tabular-nums text-[#f2f4f7] placeholder:text-[#6e7b8b]"
                />
                <button
                  type="submit"
                  onMouseDown={(e) => e.preventDefault()}
                  className="min-h-[38px] px-3 rounded-lg bg-[#6aa6a8] text-[#12161b] text-xs font-semibold hover:brightness-105 active:scale-[0.98] transition shrink-0"
                >
                  Save
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={cancelCustomSleepEditor}
                  className="min-h-[38px] px-2.5 rounded-lg bg-[#192028] border border-white/[0.08] text-xs text-[#9aa6b5] hover:text-[#f2f4f7] transition shrink-0"
                >
                  Cancel
                </button>
              </div>
              {customSleepError && (
                <p className="text-[11px] text-[#e6a082] leading-tight">{customSleepError}</p>
              )}
            </form>
          ) : (
            <div className="w-full max-w-full min-w-0">
              <div className="relative flex items-center h-9 w-full">
                {/* Subtle center marker at 8h */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[2px] h-3 rounded-full bg-white/20"
                />
                <input
                  id={`daily-sleep-${dateKey}`}
                  type="range"
                  min={6}
                  max={10}
                  step={0.5}
                  value={clampedSliderValue}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    if (Number.isFinite(nextVal)) {
                      onChangeSleepHours(nextVal);
                    }
                  }}
                  onPointerUp={(e) => {
                    if (!isSleepLogged) {
                      const nextVal = Number(e.currentTarget.value);
                      if (Number.isFinite(nextVal)) {
                        onChangeSleepHours(nextVal);
                      }
                    }
                  }}
                  onClick={(e) => {
                    if (!isSleepLogged) {
                      const nextVal = Number(e.currentTarget.value);
                      if (Number.isFinite(nextVal)) {
                        onChangeSleepHours(nextVal);
                      }
                    }
                  }}
                  onKeyDown={(e) => {
                    if (!isSleepLogged && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onChangeSleepHours(8);
                    }
                  }}
                  aria-label="Sleep hours"
                  aria-valuetext={isSleepLogged ? formatSleepHours(sleepHours) : 'Not logged, centered at 8 hours'}
                  className={`sleep-range w-full h-9 touch-pan-y relative z-10 ${
                    isSleepLogged ? '' : 'sleep-range--unlogged'
                  }`}
                />
              </div>

              {/* Clickable tick labels: 6h, 7h, 8h (center), 9h, 10h */}
              <div className="relative h-6 w-full mt-0.5">
                {SLEEP_TICKS.map((tick, idx) => {
                  const isActiveTick = isSleepLogged && Math.abs(sleepHours - tick) < 0.01;
                  const isCenter = tick === 8;
                  const positionClass =
                    idx === 0
                      ? 'left-0'
                      : idx === SLEEP_TICKS.length - 1
                      ? 'right-0'
                      : idx === 1
                      ? 'left-[25%] -translate-x-1/2'
                      : idx === 2
                      ? 'left-1/2 -translate-x-1/2'
                      : 'left-[75%] -translate-x-1/2';

                  return (
                    <button
                      key={tick}
                      type="button"
                      onClick={() => onChangeSleepHours(tick)}
                      aria-label={`Set sleep to ${tick} hours`}
                      className={`absolute top-0 ${positionClass} min-h-[24px] px-1 rounded font-mono text-[11px] tabular-nums leading-none transition ${
                        isActiveTick
                          ? 'text-[#9fd2d4] font-semibold'
                          : isCenter
                          ? isSleepLogged
                            ? 'text-[#c7d0db] font-medium hover:text-[#f2f4f7]'
                            : 'text-[#aeb9c7] font-semibold hover:text-[#f2f4f7]'
                          : 'text-[#738294] hover:text-[#c7d0db]'
                      }`}
                    >
                      {tick}h
                    </button>
                  );
                })}
              </div>

              {isSleepOutOfRange && (
                <p className="mt-1 text-[11px] text-[#8492a3] leading-tight">
                  Custom value ({formatSleepHours(sleepHours)}) saved · tap pill to edit or drag slider to set 6–10h.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Compact, auto-saving Daily Note directly beneath Sleep + inline Vraylar pill */}
      <div className="w-full max-w-full min-w-0">
        <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
          <label htmlFor={`daily-note-${dateKey}`} className="text-sm font-medium text-[#f2f4f7] truncate">
            Daily Note
          </label>
          <button
            type="button"
            role="checkbox"
            aria-checked={isVraylarTaken}
            aria-label="Vraylar taken"
            onClick={() => onChangeVraylarTaken(!isVraylarTaken)}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] leading-none shrink-0 cursor-pointer select-none transition active:scale-[0.97] ${
              isVraylarTaken
                ? 'border border-amber-200/40 bg-amber-200/12 text-amber-100'
                : 'border border-white/15 bg-transparent text-white/45 hover:border-white/25 hover:text-white/65'
            }`}
          >
            <span
              aria-hidden="true"
              className={`w-3 h-3 rounded-[3px] flex items-center justify-center shrink-0 transition ${
                isVraylarTaken
                  ? 'border border-amber-200/70 bg-amber-200/25 text-amber-100'
                  : 'border border-white/25 bg-transparent'
              }`}
            >
              {isVraylarTaken && <Check className="w-2.5 h-2.5 stroke-[3]" />}
            </span>
            <Pill className="w-[11px] h-[11px] shrink-0" aria-hidden="true" />
            <span>Vraylar</span>
          </button>
        </div>

        <div className="relative flex items-center w-full max-w-full min-w-0">
          <input
            id={`daily-note-${dateKey}`}
            type="text"
            value={noteValue}
            onChange={(e) => onChangeDailyNote(e.target.value)}
            placeholder="Optional day note: sleep, meds, stressors..."
            maxLength={500}
            className="w-full min-w-0 box-border min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.1] pl-3.5 pr-11 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
          />
          {noteValue.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeDailyNote('')}
              aria-label="Clear daily note"
              className="absolute right-0.5 min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg text-[#8492a3] hover:text-[#f2f4f7] transition"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
