import React from 'react';
import { MOOD_LABELS, MoodScore } from '../types';

interface MoodSelectorProps {
  value?: MoodScore;
  onChange: (mood: MoodScore | null) => void;
  label?: string;
}

const MOOD_SCORES: MoodScore[] = [1, 2, 3, 4, 5];

export const MoodSelector: React.FC<MoodSelectorProps> = ({ value, onChange, label }) => {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-2.5">
        <span className="text-sm font-medium text-[#f2f4f7]">{label ?? 'Daily Mood'}</span>
        <span className="text-xs text-[#9aa6b5] tabular-nums">
          {value ? `${value}/5 · ${MOOD_LABELS[value]}` : 'Not rated yet'}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label={label ?? 'Daily Mood'}>
        {MOOD_SCORES.map((score) => {
          const isSelected = value === score;
          return (
            <button
              key={score}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={`Mood ${score} of 5: ${MOOD_LABELS[score]}`}
              onClick={() => onChange(isSelected ? null : score)}
              className={`min-h-[48px] flex flex-col items-center justify-center rounded-xl border text-center transition active:scale-[0.97] ${
                isSelected
                  ? 'bg-[#3d88ba] border-[#3d88ba] text-white font-semibold'
                  : 'bg-[#12161b] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7]'
              }`}
            >
              <span className="font-mono text-base font-semibold tabular-nums leading-none">{score}</span>
              <span
                className={`mt-1 text-[10px] leading-none truncate max-w-full px-1 ${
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
  );
};
