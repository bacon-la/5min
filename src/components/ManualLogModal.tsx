import React, { useEffect, useMemo, useState } from 'react';
import { Archive, Check, Play, X } from 'lucide-react';
import { Category, DIFFICULTY_LABELS, Difficulty, ListItem } from '../types';
import {
  combineLocalDateAndTime,
  computeAutoStartTime,
  formatReadableDate,
  getCurrentLocalTimeHHMM,
  getTodayKey,
  isoToLocalTimeHHMM,
} from '../utils/dates';
import { ReturnDatePicker } from './ReturnDatePicker';
import { StartTimePicker } from './StartTimePicker';

export interface ManualLogPreset {
  category: Category;
  title?: string;
  difficulty?: Difficulty;
  sourceItemId?: string;
  minutes?: number;
  date?: string;
  startedAt?: string | null;
  fromTimer?: boolean;
  initialCompletedSubItemIds?: string[];
  lockCategory?: boolean;
  fromPleasureCheckmark?: boolean;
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
    moveTaskToLater?: boolean;
    unshelveDate?: string | null;
    startedAt?: string | null;
    completedSubItems?: string[];
    fromTimer?: boolean;
  }) => void;
  onStartTimerInstead: (input: {
    category: Category;
    title?: string;
    difficulty: Difficulty;
    sourceItemId?: string;
  }) => void;
  onMoveTaskToLaterWithoutLogging?: (taskId: string, laterUntil: string | null) => void;
}

const PRESET_MINUTES = [5, 15, 25, 45];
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
  onMoveTaskToLaterWithoutLogging,
}) => {
  const [category, setCategory] = useState<Category>('accomplishment');
  const [selectedItemId, setSelectedItemId] = useState<string>(ONE_OFF_VALUE);
  const [customTitle, setCustomTitle] = useState('');
  const [minutes, setMinutes] = useState<string>('15');
  const [difficulty, setDifficulty] = useState<Difficulty>(3);
  const [note, setNote] = useState('');
  const [taskAction, setTaskAction] = useState<'keep' | 'later' | 'done'>('keep');
  const [unshelveDate, setUnshelveDate] = useState('');
  const [date, setDate] = useState<string>(getTodayKey());
  const [openedAtMs, setOpenedAtMs] = useState<number>(() => Date.now());
  const [startTime, setStartTime] = useState<string>(() => computeAutoStartTime(Date.now(), 15));
  const [hasEditedTime, setHasEditedTime] = useState<boolean>(false);

  const activeTasks = useMemo(
    () => tasks.filter((t) => !t.completed && !t.shelved),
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
        .filter((item) => !item.shelved)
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
    const nowMs = Date.now();
    const cat = preset?.category ?? 'accomplishment';
    const today = getTodayKey();
    const initialDate = preset?.date ?? today;
    const initialMinutes = preset?.minutes ?? 15;
    setOpenedAtMs(nowMs);
    setCategory(cat);
    setDate(initialDate);
    setMinutes(String(initialMinutes));
    setNote('');
    setUnshelveDate('');

    if (preset?.fromTimer) {
      const timerHHMM = isoToLocalTimeHHMM(preset.startedAt);
      setStartTime(timerHHMM || getCurrentLocalTimeHHMM(new Date(nowMs)));
      setHasEditedTime(true);
    } else if (preset?.startedAt !== undefined) {
      setStartTime(isoToLocalTimeHHMM(preset.startedAt));
      setHasEditedTime(true);
    } else {
      setStartTime(initialDate === today ? computeAutoStartTime(nowMs, initialMinutes) : '');
      setHasEditedTime(false);
    }

    const listForCat = cat === 'accomplishment' ? activeTasks : sortedPleasureItems;
    const matched = preset?.sourceItemId
      ? listForCat.find((item) => item.id === preset.sourceItemId)
      : undefined;

    if (matched) {
      setSelectedItemId(matched.id);
      setCustomTitle(preset?.title ?? matched.title);
      setDifficulty(preset?.difficulty ?? matched.difficulty);
      setTaskAction(cat === 'accomplishment' && !matched.repeatable ? 'done' : 'keep');
    } else {
      setSelectedItemId(ONE_OFF_VALUE);
      setCustomTitle(preset?.title ?? '');
      setDifficulty(preset?.difficulty ?? (cat === 'pleasure' ? 2 : 3));
      setTaskAction('keep');
    }
  }, [open, preset, activeTasks, sortedPleasureItems]);

  const currentList = category === 'accomplishment' ? activeTasks : sortedPleasureItems;
  const selectedItem = useMemo(
    () => (selectedItemId !== ONE_OFF_VALUE ? currentList.find((i) => i.id === selectedItemId) : undefined),
    [selectedItemId, currentList]
  );

  if (!open) return null;

  const isAcc = category === 'accomplishment';
  const isCategoryLocked = Boolean(preset?.lockCategory);
  const isPleasureQuickLog = Boolean(preset?.fromPleasureCheckmark);
  const accentHex = isAcc ? '#d68563' : '#85ab8e';

  const trimmedMinutes = minutes.trim();
  const rawMinutes = trimmedMinutes === '' ? Number.NaN : Number(trimmedMinutes);
  const isValidMinutes =
    Number.isFinite(rawMinutes) &&
    Number.isInteger(rawMinutes) &&
    rawMinutes >= 1 &&
    rawMinutes <= 1440;
  const parsedMinutes = isValidMinutes ? rawMinutes : 0;

  const effectiveTitle = isPleasureQuickLog
    ? customTitle.trim()
    : selectedItem
    ? selectedItem.title
    : customTitle.trim();
  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const canSubmit = effectiveTitle.length > 0 && isValidMinutes && isValidDate;
  const showTaskActionSelector = Boolean(selectedItem) && !isPleasureQuickLog;
  const canMarkDone = Boolean(isAcc && selectedItem && !selectedItem.repeatable);
  const effectiveTaskAction: 'keep' | 'later' | 'done' =
    taskAction === 'done' && !canMarkDone ? 'keep' : taskAction;

  const todayKey = getTodayKey();
  const hasValidUnshelveDate = /^\d{4}-\d{2}-\d{2}$/.test(unshelveDate);

  const handleCategorySwitch = (nextCategory: Category) => {
    if (isCategoryLocked || nextCategory === category) return;
    setCategory(nextCategory);
    setSelectedItemId(ONE_OFF_VALUE);
    setTaskAction('keep');
    setUnshelveDate('');
    setDifficulty(nextCategory === 'pleasure' ? 2 : 3);
  };

  const handleActivityChange = (nextValue: string) => {
    setSelectedItemId(nextValue);
    setUnshelveDate('');
    if (nextValue === ONE_OFF_VALUE) {
      setTaskAction('keep');
      setCustomTitle('');
      return;
    }
    const found = currentList.find((i) => i.id === nextValue);
    if (found) {
      setCustomTitle(found.title);
      setDifficulty(found.difficulty);
      setTaskAction(category === 'accomplishment' && !found.repeatable ? 'done' : 'keep');
    } else {
      setTaskAction('keep');
    }
  };

  const handleMinutesChange = (nextMinutesText: string) => {
    setMinutes(nextMinutesText);
    if (!hasEditedTime && !preset?.fromTimer && date === getTodayKey()) {
      const trimmed = nextMinutesText.trim();
      const raw = trimmed === '' ? Number.NaN : Number(trimmed);
      const validMins =
        Number.isFinite(raw) && Number.isInteger(raw) && raw >= 1 && raw <= 1440 ? raw : 0;
      setStartTime(computeAutoStartTime(openedAtMs, validMins));
    }
  };

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    if (!hasEditedTime && !preset?.fromTimer) {
      setStartTime(
        nextDate === getTodayKey() ? computeAutoStartTime(openedAtMs, parsedMinutes) : ''
      );
    }
  };

  const handleStartTimeChange = (nextTime: string) => {
    setStartTime(nextTime);
    setHasEditedTime(true);
  };

  const handleResetAutoStartTime = () => {
    const nowMs = Date.now();
    setOpenedAtMs(nowMs);
    setHasEditedTime(false);
    setStartTime(computeAutoStartTime(nowMs, parsedMinutes));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    const isMovingToLater = showTaskActionSelector && effectiveTaskAction === 'later';

    let completedSubItems: string[] | undefined;
    if (
      preset?.fromTimer &&
      isAcc &&
      selectedItem &&
      preset.sourceItemId &&
      selectedItem.id === preset.sourceItemId
    ) {
      const initialCompletedSet = new Set(preset.initialCompletedSubItemIds ?? []);
      const newlyCompleted = (selectedItem.subtasks ?? [])
        .filter((s) => s.completed && !initialCompletedSet.has(s.id))
        .map((s) => s.text.trim())
        .filter((text) => text.length > 0);
      if (newlyCompleted.length > 0) {
        completedSubItems = newlyCompleted;
      }
    }

    onSaveLog({
      date,
      category,
      title: effectiveTitle,
      minutes: parsedMinutes,
      difficulty,
      note: note.trim() || undefined,
      sourceItemId: selectedItem?.id ?? (isPleasureQuickLog ? preset?.sourceItemId : undefined),
      markTaskComplete: !isPleasureQuickLog && canMarkDone && effectiveTaskAction === 'done',
      moveTaskToLater: !isPleasureQuickLog && isMovingToLater,
      unshelveDate:
        !isPleasureQuickLog && isMovingToLater
          ? hasValidUnshelveDate
            ? unshelveDate
            : null
          : undefined,
      startedAt: combineLocalDateAndTime(date, startTime),
      completedSubItems,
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
      <div className="w-full sm:max-w-md max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-2xl bg-[#192028] border-t sm:border border-white/[0.1] px-5 pt-3 pb-6 pb-safe">
        <div className="w-10 h-1.5 bg-white/20 rounded-full mx-auto mb-3 sm:hidden" aria-hidden="true" />

        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08] min-w-0">
          <div className="min-w-0">
            <h2 id="manual-log-heading" className="text-lg font-bold text-[#f2f4f7]">
              {preset?.fromTimer
                ? 'Save Timed Session'
                : isPleasureQuickLog
                ? 'Log Pleasure'
                : 'Log Activity'}
            </h2>
            {preset?.fromTimer && (
              <p className="text-xs text-[#9aa6b5] mt-0.5">
                Timer paused · confirm details below or close to resume
              </p>
            )}
            {isPleasureQuickLog && (
              <p className="text-xs text-[#85ab8e] mt-0.5">
                Stays reusable on your Pleasure list
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={preset?.fromTimer ? 'Return to paused timer' : 'Close modal'}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#9aa6b5] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 min-w-0">
          {/* Category Segmented Control (hidden/locked when logging directly from Pleasure list) */}
          {isCategoryLocked ? (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#12161b] border border-[#85ab8e]/30 px-3.5 py-2.5 min-w-0">
              <span className="text-xs font-medium text-[#9aa6b5]">Category</span>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#85ab8e]">
                <span className="h-2 w-2 rounded-full bg-[#85ab8e]" aria-hidden="true" />
                <span>{isAcc ? 'Accomplishment' : 'Pleasure'}</span>
              </span>
            </div>
          ) : (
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
          )}

          {/* Activity Title (direct input for Pleasure quick-log, or selector + one-off for general log) */}
          {isPleasureQuickLog ? (
            <div>
              <label htmlFor="manual-log-title" className="block text-xs font-medium text-[#9aa6b5] mb-1.5">
                Activity
              </label>
              <input
                id="manual-log-title"
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="What did you enjoy?"
                maxLength={140}
                required
                className="w-full min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
              />
            </div>
          ) : (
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
          )}

          {/* Duration: Standardized 5 / 15 / 25 / 45m Presets + Manual Input */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
              <label htmlFor="manual-log-minutes" className="text-xs font-medium text-[#9aa6b5] shrink-0">
                Duration
              </label>
              <span className="text-xs text-[#9aa6b5] truncate">
                {!isValidMinutes
                  ? 'Enter whole minutes (1–1440)'
                  : parsedMinutes >= 5
                  ? 'Meets 5-minute checkmark'
                  : 'Counts toward 5-minute total'}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 w-full">
              {PRESET_MINUTES.map((m) => {
                const active = isValidMinutes && parsedMinutes === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleMinutesChange(String(m))}
                    className={`min-h-[44px] rounded-xl border font-mono text-sm font-semibold tabular-nums transition active:scale-[0.98] ${
                      active
                        ? isAcc
                          ? 'bg-[#d68563] border-[#d68563] text-[#12161b]'
                          : 'bg-[#85ab8e] border-[#85ab8e] text-[#12161b]'
                        : 'bg-[#12161b] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34]'
                    }`}
                  >
                    {m}m
                  </button>
                );
              })}
            </div>

            <div className="mt-2 flex items-center gap-2 min-w-0">
              <span className="text-xs text-[#8492a3] shrink-0">Custom</span>
              <input
                id="manual-log-minutes"
                type="number"
                inputMode="numeric"
                min={1}
                max={1440}
                step={1}
                value={minutes}
                onChange={(e) => handleMinutesChange(e.target.value)}
                placeholder="Other minutes..."
                className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 font-mono text-sm tabular-nums text-[#f2f4f7] placeholder:text-[#6e7b8b]"
              />
              <span className="text-xs text-[#8492a3] shrink-0">min</span>
            </div>
          </div>

          {/* Date Picker */}
          {!preset?.fromTimer && (
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
                <label htmlFor="manual-log-date" className="text-xs font-medium text-[#9aa6b5]">
                  Date
                </label>
                {isValidDate && (
                  <span className="text-xs text-[#c7d0db] tabular-nums shrink-0">
                    {formatReadableDate(date)}
                    {date === todayKey ? ' · Today' : ''}
                  </span>
                )}
              </div>
              <input
                id="manual-log-date"
                type="date"
                value={date}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full min-w-0 min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] tabular-nums [color-scheme:dark]"
              />
            </div>
          )}

          {/* Start Time Picker (directly underneath Date; also shown on post-timer completion) */}
          <StartTimePicker
            value={startTime}
            onChange={handleStartTimeChange}
            inputId="manual-log-start-time"
            autoConfig={
              !preset?.fromTimer
                ? {
                    isToday: date === todayKey,
                    durationMinutes: parsedMinutes,
                    isAutoLinked: !hasEditedTime && date === todayKey && parsedMinutes > 0,
                    hasEditedTime,
                    onResetAuto: handleResetAutoStartTime,
                  }
                : undefined
            }
          />

          {/* Difficulty / Effort 1–5 */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
              <span className="text-xs font-medium text-[#9aa6b5]">
                {isAcc ? 'Difficulty (1–5)' : 'Effort (1–5)'}
              </span>
              <span className="text-xs text-[#c7d0db] tabular-nums shrink-0">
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
              placeholder={
                isAcc
                  ? 'e.g., trash, dishes, opened Amazon boxes'
                  : 'e.g., finished two chapters, played co-op'
              }
              maxLength={280}
              className="w-full min-h-[46px] rounded-xl bg-[#12161b] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
            />
          </div>

          {/* Post-Session Action Selector (Accomplishment or Pleasure linked to an activity, hidden for Pleasure checkmark quick-log) */}
          {showTaskActionSelector && (
            <div className="min-w-0">
              <span className="block text-xs font-medium text-[#9aa6b5] mb-1.5">
                After logging
              </span>
              <div
                className={`grid ${canMarkDone ? 'grid-cols-3' : 'grid-cols-2'} gap-1.5 w-full p-1 rounded-xl bg-[#12161b] border border-white/[0.08]`}
                role="radiogroup"
                aria-label={isAcc ? 'Task action after logging' : 'Activity action after logging'}
              >
                {canMarkDone && (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={effectiveTaskAction === 'done'}
                    onClick={() => setTaskAction('done')}
                    className={`min-h-[40px] px-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                      effectiveTaskAction === 'done'
                        ? 'bg-[#d68563] text-[#12161b]'
                        : 'text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-white/[0.04]'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.75] shrink-0" aria-hidden="true" />
                    <span>Complete</span>
                  </button>
                )}
                {!canMarkDone && (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={effectiveTaskAction === 'keep'}
                    onClick={() => setTaskAction('keep')}
                    className={`min-h-[40px] px-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                      effectiveTaskAction === 'keep'
                        ? isAcc
                          ? 'bg-[#d68563] text-[#12161b]'
                          : 'bg-[#85ab8e] text-[#12161b]'
                        : 'text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-white/[0.04]'
                    }`}
                  >
                    Keep active
                  </button>
                )}
                <button
                  type="button"
                  role="radio"
                  aria-checked={effectiveTaskAction === 'later'}
                  onClick={() => setTaskAction('later')}
                  className={`min-h-[40px] px-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                    effectiveTaskAction === 'later'
                      ? isAcc
                        ? 'bg-[#d68563] text-[#12161b]'
                        : 'bg-[#85ab8e] text-[#12161b]'
                      : 'text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-white/[0.04]'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Move to Later</span>
                </button>
                {canMarkDone && (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={effectiveTaskAction === 'keep'}
                    onClick={() => setTaskAction('keep')}
                    className={`min-h-[40px] px-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                      effectiveTaskAction === 'keep'
                        ? 'bg-[#d68563] text-[#12161b]'
                        : 'text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-white/[0.04]'
                    }`}
                  >
                    Keep active
                  </button>
                )}
              </div>

              {effectiveTaskAction === 'later' && (
                <>
                  <ReturnDatePicker
                    baseDate={isValidDate ? date : todayKey}
                    value={unshelveDate}
                    onChange={setUnshelveDate}
                    accent={isAcc ? 'accomplishment' : 'pleasure'}
                    inputId="session-unshelve-date"
                  />
                  {isAcc && selectedItem && !preset?.fromTimer && onMoveTaskToLaterWithoutLogging && (
                    <div className="mt-1.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          onMoveTaskToLaterWithoutLogging(
                            selectedItem.id,
                            hasValidUnshelveDate ? unshelveDate : null
                          );
                          onClose();
                        }}
                        className="py-1 px-1 text-xs font-medium text-[#9aa6b5] hover:text-[#e6a082] underline underline-offset-2 decoration-white/25 hover:decoration-[#e6a082]/60 transition"
                      >
                        Move without logging time
                      </button>
                    </div>
                  )}
                </>
              )}

              {effectiveTaskAction === 'done' && (
                <p className="mt-1.5 text-[11px] text-[#8492a3] px-0.5">
                  Saves this session and moves the task to Completed Tasks.
                </p>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="pt-1 space-y-2.5">
            <button
              type="submit"
              disabled={!canSubmit}
              className={`w-full min-h-[48px] rounded-xl text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.99] transition ${
                isPleasureQuickLog
                  ? 'bg-[#85ab8e] text-[#12161b] hover:brightness-105'
                  : 'bg-[#3d88ba] text-white hover:bg-[#4996ca]'
              }`}
            >
              {isPleasureQuickLog
                ? `Log ${isValidMinutes ? `${parsedMinutes}m` : 'Session'}`
                : showTaskActionSelector && effectiveTaskAction === 'later'
                ? `Save ${isValidMinutes ? `${parsedMinutes}m` : 'Session'} & Move to Later`
                : showTaskActionSelector && effectiveTaskAction === 'done'
                ? `Save ${isValidMinutes ? `${parsedMinutes}m` : 'Session'} & Complete`
                : `Save ${isValidMinutes ? `${parsedMinutes} min` : 'Session'}`}
            </button>

            {!preset?.fromTimer && !isPleasureQuickLog && date === getTodayKey() && (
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
