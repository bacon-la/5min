import React, { useEffect, useMemo, useState } from 'react';
import { Check, Play, X } from 'lucide-react';
import { Category, DIFFICULTY_LABELS, Difficulty, ListItem } from '../types';
import { getTodayKey } from '../utils/dates';

export interface ManualLogPreset {
  category: Category;
  title?: string;
  difficulty?: Difficulty;
  sourceItemId?: string;
  minutes?: number;
  date?: string;
  fromTimer?: boolean;
}

interface ManualLogModalProps {
  open: boolean;
  preset: ManualLogPreset | null;
  tasks: ListItem[];
  pleasureItems: ListItem[];
  onClose: () => void;
  onSaveLog: (input: {
    date: string;
    category: Category;
    title: string;
    minutes: number;
    difficulty: Difficulty;
    note?: string;
    sourceItemId?: string;
    markTaskComplete?: boolean;
    fromTimer?: boolean;
  }) => void;
  onStartTimerInstead: (input: {
    category: Category;
    title?: string;
    difficulty: Difficulty;
    sourceItemId?: string;
  }) => void;
}

const PRESET_MINUTES = [5, 10, 15, 25, 45];
const DIFFICULTIES: Difficulty[] = [1, 2, 3, 4, 5];
const ONE_OFF_VALUE = '__one_off__';

export const ManualLogModal: React.FC<ManualLogModalProps> = ({
  open,
  preset,
  tasks,
  pleasureItems,
  onClose,
  onSaveLog,
  onStartTimerInstead,
}) => {
  const [category, setCategory] = useState<Category>('accomplishment');
  const [selectedItemId, setSelectedItemId] = useState<string>(ONE_OFF_VALUE);
  const [customTitle, setCustomTitle] = useState('');
  const [minutes, setMinutes] = useState<string>('10');
  const [difficulty, setDifficulty] = useState<Difficulty>(3);
  const [note, setNote] = useState('');
  const [markTaskComplete, setMarkTaskComplete] = useState(false);
  const [date, setDate] = useState<string>(getTodayKey());

  const activeTasks = useMemo(
    () => tasks.filter((t) => t.repeatable || (!t.completed && !t.shelved)),
    [tasks]
  );
  const repeatableTasks = useMemo(
    () => activeTasks.filter((t) => t.repeatable),
    [activeTasks]
  );
  const finiteTasks = useMemo(
    () =>
      activeTasks
        .filter((t) => !t.repeatable)
        .map((item, idx) => ({ item, idx }))
        .sort((a, b) => {
          const oa = typeof a.item.order === 'number' ? a.item.order : Number.MAX_SAFE_INTEGER;
          const ob = typeof b.item.order === 'number' ? b.item.order : Number.MAX_SAFE_INTEGER;
          return oa !== ob ? oa - ob : a.idx - b.idx;
        })
        .map(({ item }) => item),
    [activeTasks]
  );

  const sortedPleasureItems = useMemo(
    () =>
      pleasureItems
        .map((item, idx) => ({ item, idx }))
        .sort((a, b) => {
          const oa = typeof a.item.order === 'number' ? a.item.order : Number.MAX_SAFE_INTEGER;
          const ob = typeof b.item.order === 'number' ? b.item.order : Number.MAX_SAFE_INTEGER;
          return oa !== ob ? oa - ob : a.idx - b.idx;
        })
        .map(({ item }) => item),
    [pleasureItems]
  );

  // Initialize fields whenever the modal opens
  useEffect(() => {
    if (!open) return;
    const cat = preset?.category ?? 'accomplishment';
    setCategory(cat);
    setDate(preset?.date ?? getTodayKey());
    setMinutes(String(preset?.minutes ?? 10));
    setNote('');
    setMarkTaskComplete(false);

    const listForCat = cat === 'accomplishment' ? activeTasks : sortedPleasureItems;
    const matched = preset?.sourceItemId
      ? listForCat.find((item) => item.id === preset.sourceItemId)
      : undefined;

    if (matched) {
      setSelectedItemId(matched.id);
      setCustomTitle(matched.title);
      setDifficulty(preset?.difficulty ?? matched.difficulty);
    } else {
      setSelectedItemId(ONE_OFF_VALUE);
      setCustomTitle(preset?.title ?? '');
      setDifficulty(preset?.difficulty ?? (cat === 'pleasure' ? 2 : 3));
    }
  }, [open, preset, activeTasks, sortedPleasureItems]);

  const currentList = category === 'accomplishment' ? activeTasks : sortedPleasureItems;
  const selectedItem = useMemo(
    () => (selectedItemId !== ONE_OFF_VALUE ? currentList.find((i) => i.id === selectedItemId) : undefined),
    [selectedItemId, currentList]
  );

  if (!open) return null;

  const isAcc = category === 'accomplishment';
  const accentHex = isAcc ? '#d68563' : '#85ab8e';
  const parsedMinutes = Math.max(0, Math.round(Number(minutes) || 0));
  const effectiveTitle = selectedItem ? selectedItem.title : customTitle.trim();
  const canSubmit = effectiveTitle.length > 0 && parsedMinutes >= 1;
  const showCompleteCheckbox = Boolean(
    isAcc && selectedItem && !selectedItem.repeatable
  );

  const handleCategorySwitch = (nextCategory: Category) => {
    if (nextCategory === category) return;
    setCategory(nextCategory);
    setSelectedItemId(ONE_OFF_VALUE);
    setMarkTaskComplete(false);
    setDifficulty(nextCategory === 'pleasure' ? 2 : 3);
  };

  const handleActivityChange = (nextValue: string) => {
    setSelectedItemId(nextValue);
    setMarkTaskComplete(false);
    if (nextValue === ONE_OFF_VALUE) {
      setCustomTitle('');
      return;
    }
    const found = currentList.find((i) => i.id === nextValue);
    if (found) {
      setCustomTitle(found.title);
      setDifficulty(found.difficulty);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onSaveLog({
      date,
      category,
      title: effectiveTitle,
      minutes: parsedMinutes,
      difficulty,
      note: note.trim() || undefined,
      sourceItemId: selectedItem?.id,
      markTaskComplete: showCompleteCheckbox && markTaskComplete,
      fromTimer: preset?.fromTimer,
    });
    onClose();
  };

  const handleStartTimer = () => {
    onStartTimerInstead({
      category,
      title: effectiveTitle || undefined,
      difficulty,
      sourceItemId: selectedItem?.id,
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
      <div className="w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#192028] border-t sm:border border-white/[0.1] px-5 pt-3 pb-6 pb-safe">
        <div className="w-10 h-1.5 bg-white/20 rounded-full mx-auto mb-3 sm:hidden" aria-hidden="true" />

        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
          <div>
            <h2 id="manual-log-heading" className="text-lg font-bold text-[#f2f4f7]">
              {preset?.fromTimer ? 'Save Timed Session' : 'Log Activity'}
            </h2>
            {preset?.fromTimer && (
              <p className="text-xs text-[#9aa6b5] mt-0.5">
                Timer paused · confirm details below or close to resume
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={preset?.fromTimer ? 'Return to paused timer' : 'Close modal'}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#9aa6b5] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Category Segmented Control */}
          <div>
            <span className="block text-xs font-medium text-[#9aa6b5] mb-2">Category</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleCategorySwitch('accomplishment')}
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
                onClick={() => handleCategorySwitch('pleasure')}
                className={`min-h-[46px] rounded-xl border text-sm font-semibold transition ${
                  !isAcc
                    ? 'bg-[#85ab8e] border-[#85ab8e] text-[#12161b]'
                    : 'bg-[#12161b] border-white/[0.08] text-[#9aa6b5] hover:text-[#f2f4f7]'
                }`}
              >
                Pleasure
              </button>
            </div>
          </div>

          {/* Activity Selector (from category list OR one-off) */}
          <div className="space-y-2.5">
            <label htmlFor="session-activity-select" className="block text-xs font-medium text-[#9aa6b5]">
              Activity
            </label>
            <select
              id="session-activity-select"
              value={selectedItemId}
              onChange={(e) => handleActivityChange(e.target.value)}
              className="w-full min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] [color-scheme:dark]"
            >
              <option value={ONE_OFF_VALUE}>One-off activity (type below)</option>
              {isAcc ? (
                <>
                  {finiteTasks.length > 0 && (
                    <optgroup label="Finite Tasks">
                      {finiteTasks.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {repeatableTasks.length > 0 && (
                    <optgroup label="Repeatable">
                      {repeatableTasks.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </>
              ) : (
                sortedPleasureItems.length > 0 && (
                  <optgroup label="Pleasure Menu">
                    {sortedPleasureItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </optgroup>
                )
              )}
            </select>

            {selectedItemId === ONE_OFF_VALUE && (
              <input
                id="manual-log-title"
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={isAcc ? 'What did you work on?' : 'What did you enjoy?'}
                maxLength={140}
                required
                autoFocus={Boolean(preset?.fromTimer)}
                className="w-full min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
              />
            )}
          </div>

          {/* Optional Session Note */}
          <div>
            <label htmlFor="session-note-input" className="block text-xs font-medium text-[#9aa6b5] mb-1.5">
              Session Note <span className="text-[#6e7b8b] font-normal">(optional)</span>
            </label>
            <input
              id="session-note-input"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., trash, dishes, opened Amazon boxes"
              maxLength={280}
              className="w-full min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
            />
          </div>

          {/* Mark Task Complete checkbox (ONLY shown when a finite Accomplishment task is selected) */}
          {showCompleteCheckbox && (
            <button
              type="button"
              role="checkbox"
              aria-checked={markTaskComplete}
              onClick={() => setMarkTaskComplete((v) => !v)}
              className={`w-full min-h-[52px] rounded-xl border px-3.5 py-2.5 flex items-center gap-3 text-left transition ${
                markTaskComplete
                  ? 'bg-[#d68563]/16 border-[#d68563]/55 text-[#f2f4f7]'
                  : 'bg-[#12161b] border-white/[0.1] text-[#d9e0e8] hover:bg-[#212a34]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                  markTaskComplete
                    ? 'bg-[#d68563] border-[#d68563] text-[#12161b]'
                    : 'border-white/30 bg-transparent'
                }`}
              >
                {markTaskComplete && <Check className="w-3.5 h-3.5 stroke-[3]" />}
              </span>
              <div className="min-w-0">
                <span className="block text-sm font-medium leading-tight">Mark task complete</span>
                <span className="block text-xs text-[#9aa6b5] mt-0.5">
                  Moves this task off your active Accomplishment list
                </span>
              </div>
            </button>
          )}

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
          {!preset?.fromTimer && (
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
          )}

          {/* Actions */}
          <div className="pt-1 space-y-2.5">
            <button
              type="submit"
              disabled={!canSubmit}
              className="w-full min-h-[48px] rounded-xl bg-[#3d88ba] text-sm font-semibold text-white hover:bg-[#4996ca] disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.99] transition"
            >
              Save {parsedMinutes > 0 ? `${parsedMinutes} min` : 'Session'}
            </button>

            {!preset?.fromTimer && date === getTodayKey() && (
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
