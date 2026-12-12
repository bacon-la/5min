import React, { useEffect, useState } from 'react';
import { Play, X } from 'lucide-react';
import { Category, DIFFICULTY_LABELS, Difficulty } from '../types';
import { getTodayKey } from '../utils/dates';

export interface ManualLogPreset {
  category: Category;
  title?: string;
  difficulty?: Difficulty;
  sourceItemId?: string;
  date?: string;
}

interface ManualLogModalProps {
  open: boolean;
  preset: ManualLogPreset | null;
  onClose: () => void;
  onSaveLog: (input: {
    date: string;
    category: Category;
    title: string;
    minutes: number;
    difficulty: Difficulty;
    sourceItemId?: string;
  }) => void;
  onStartTimerInstead: (input: {
    category: Category;
    title: string;
    difficulty: Difficulty;
    sourceItemId?: string;
  }) => void;
}

const PRESET_MINUTES = [5, 10, 15, 25, 45];
const DIFFICULTIES: Difficulty[] = [1, 2, 3, 4, 5];

export const ManualLogModal: React.FC<ManualLogModalProps> = ({
  open,
  preset,
  onClose,
  onSaveLog,
  onStartTimerInstead,
}) => {
  const [category, setCategory] = useState<Category>('accomplishment');
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState<string>('10');
  const [difficulty, setDifficulty] = useState<Difficulty>(3);
  const [date, setDate] = useState<string>(getTodayKey());

  useEffect(() => {
    if (!open) return;
    setCategory(preset?.category ?? 'accomplishment');
    setTitle(preset?.title ?? '');
    setDifficulty(preset?.difficulty ?? (preset?.category === 'pleasure' ? 2 : 3));
    setDate(preset?.date ?? getTodayKey());
    setMinutes('10');
  }, [open, preset]);

  if (!open) return null;

  const isAcc = category === 'accomplishment';
  const accentHex = isAcc ? '#d68563' : '#95c2a0';
  const parsedMinutes = Math.max(0, Math.round(Number(minutes) || 0));
  const canSubmit = title.trim().length > 0 && parsedMinutes >= 1;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onSaveLog({
      date,
      category,
      title: title.trim(),
      minutes: parsedMinutes,
      difficulty,
      sourceItemId: preset?.sourceItemId,
    });
    onClose();
  };

  const handleStartTimer = () => {
    const cleanTitle = title.trim() || (isAcc ? 'Accomplishment session' : 'Pleasure session');
    onStartTimerInstead({
      category,
      title: cleanTitle,
      difficulty,
      sourceItemId: preset?.sourceItemId,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-log-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#192028] border-t sm:border border-white/[0.1] px-5 pt-3 pb-6 pb-safe">
        <div className="w-10 h-1.5 bg-white/20 rounded-full mx-auto mb-3 sm:hidden" aria-hidden="true" />

        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
          <h2 id="manual-log-heading" className="text-lg font-bold text-[#f2f4f7]">
            {preset?.title ? 'Log Activity Time' : 'Log One-Off Activity'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#9aa6b5] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-5">
          {/* Category Segmented Control */}
          <div>
            <span className="block text-xs font-medium text-[#9aa6b5] mb-2">Category</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCategory('accomplishment')}
                className={`min-h-[46px] rounded-xl border text-sm font-semibold transition ${
                  isAcc
                    ? 'bg-[#d68563] border-[#d68563] text-[#12161b]'
                    : 'bg-[#12161b] border-white/[0.08] text-[#9aa6b5] hover:text-[#f2f4f7]'
                }`}
              >
                Accomplishment
              </button>
              <button
                type="button"
                onClick={() => setCategory('pleasure')}
                className={`min-h-[46px] rounded-xl border text-sm font-semibold transition ${
                  !isAcc
                    ? 'bg-[#95c2a0] border-[#95c2a0] text-[#12161b]'
                    : 'bg-[#12161b] border-white/[0.08] text-[#9aa6b5] hover:text-[#f2f4f7]'
                }`}
              >
                Pleasure
              </button>
            </div>
          </div>

          {/* Activity Title */}
          <div>
            <label htmlFor="manual-log-title" className="block text-xs font-medium text-[#9aa6b5] mb-1.5">
              Activity
            </label>
            <input
              id="manual-log-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isAcc ? 'What did you work on?' : 'What did you enjoy?'}
              maxLength={140}
              required
              className="w-full min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
            />
          </div>

          {/* Minutes Input + Quick Presets */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="manual-log-minutes" className="text-xs font-medium text-[#9aa6b5]">
                Minutes
              </label>
              <span className="text-xs text-[#9aa6b5]">
                {parsedMinutes >= 5 ? 'Meets 5-minute checkmark' : 'Counts toward 5-minute total'}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5 mb-2.5">
              {PRESET_MINUTES.map((m) => {
                const active = parsedMinutes === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMinutes(String(m))}
                    className={`min-h-[44px] rounded-xl border font-mono text-sm font-semibold tabular-nums transition ${
                      active
                        ? 'bg-[#3d88ba] border-[#3d88ba] text-white'
                        : 'bg-[#12161b] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34]'
                    }`}
                  >
                    {m}m
                  </button>
                );
              })}
            </div>

            <input
              id="manual-log-minutes"
              type="number"
              inputMode="numeric"
              min={1}
              max={1440}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              className="w-full min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 font-mono text-base tabular-nums text-[#f2f4f7]"
            />
          </div>

          {/* Difficulty 1–5 */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-[#9aa6b5]">Difficulty (1–5)</span>
              <span className="text-xs text-[#c7d0db] tabular-nums">
                {difficulty}/5 · {DIFFICULTY_LABELS[difficulty]}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {DIFFICULTIES.map((d) => {
                const selected = difficulty === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    style={
                      selected
                        ? { backgroundColor: accentHex, borderColor: accentHex, color: '#12161b' }
                        : undefined
                    }
                    className={`min-h-[44px] rounded-xl border font-mono text-sm font-semibold tabular-nums transition ${
                      selected ? '' : 'bg-[#12161b] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34]'
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date Picker */}
          <div>
            <label htmlFor="manual-log-date" className="block text-xs font-medium text-[#9aa6b5] mb-1.5">
              Date
            </label>
            <input
              id="manual-log-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] [color-scheme:dark]"
            />
          </div>

          {/* Actions */}
          <div className="pt-1 space-y-2.5">
            <button
              type="submit"
              disabled={!canSubmit}
              className="w-full min-h-[48px] rounded-xl bg-[#3d88ba] text-sm font-semibold text-white hover:bg-[#4996ca] disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.99] transition"
            >
              Save {parsedMinutes > 0 ? `${parsedMinutes} min` : 'Activity'}
            </button>

            {date === getTodayKey() && (
              <button
                type="button"
                onClick={handleStartTimer}
                className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-[#12161b] border border-white/[0.1] text-sm font-medium text-[#d9e0e8] hover:bg-[#212a34] transition"
              >
                <Play className="w-4 h-4 text-[#3d88ba] fill-current" aria-hidden="true" />
                <span>Start 5-Minute Timer Instead</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
