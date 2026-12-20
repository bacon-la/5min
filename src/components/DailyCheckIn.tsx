import React from 'react';
import { X } from 'lucide-react';
import { ENERGY_LABELS, EnergyScore, MOOD_LABELS, MoodScore } from '../types';

interface DailyCheckInProps {
  dateKey: string;
  mood?: MoodScore;
  energy?: EnergyScore;
  dailyNote?: string;
  onChangeMood: (mood: MoodScore | null) => void;
  onChangeEnergy: (energy: EnergyScore | null) => void;
  onChangeDailyNote: (note: string) => void;
  moodLabel?: string;
}

const SCORES: (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];

export const DailyCheckIn: React.FC<DailyCheckInProps> = ({
  dateKey,
  mood,
  energy,
  dailyNote,
  onChangeMood,
  onChangeEnergy,
  onChangeDailyNote,
  moodLabel,
}) => {
  const noteValue = dailyNote ?? '';

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      {/* Mood (1–5) */}
      <div className="w-full max-w-full min-w-0">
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
      <div className="w-full max-w-full min-w-0">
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

      {/* Compact, auto-saving Daily Note directly beneath Energy */}
      <div className="w-full max-w-full min-w-0">
        <div className="flex items-baseline justify-between gap-2 mb-1.5 min-w-0">
          <label htmlFor={`daily-note-${dateKey}`} className="text-sm font-medium text-[#f2f4f7] truncate">
            Daily Note
          </label>
          <span className="text-xs text-[#8492a3] shrink-0">
            {noteValue.trim().length > 0 ? 'Auto-saved' : 'Optional'}
          </span>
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
