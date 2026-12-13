import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit3,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { Category, DIFFICULTY_LABELS, Difficulty, ListItem } from '../types';
import { QuickStartBar } from './QuickStartBar';

interface ListsViewProps {
  tasks: ListItem[];
  pleasureItems: ListItem[];
  itemLoggedMinutes: Record<string, number>;
  onAddItem: (
    category: Category,
    input: { title: string; difficulty: Difficulty; repeatable?: boolean; nextStep?: string }
  ) => void;
  onUpdateItem: (
    category: Category,
    id: string,
    updates: { title?: string; difficulty?: Difficulty; repeatable?: boolean; nextStep?: string }
  ) => void;
  onSetTaskCompleted: (id: string, completed: boolean) => void;
  onDeleteItem: (category: Category, id: string) => void;
  onStartTimer: (input: {
    category: Category;
    title?: string;
    difficulty?: Difficulty;
    sourceItemId?: string;
  }) => void;
  onJustStartTimer: (category: Category) => void;
  onOpenManualLog: (preset: {
    category: Category;
    title?: string;
    difficulty?: Difficulty;
    sourceItemId?: string;
  }) => void;
}

const DIFFICULTIES: Difficulty[] = [1, 2, 3, 4, 5];

interface CategoryColumnProps {
  category: Category;
  items: ListItem[];
  itemLoggedMinutes: Record<string, number>;
  onAddItem: ListsViewProps['onAddItem'];
  onUpdateItem: ListsViewProps['onUpdateItem'];
  onSetTaskCompleted: ListsViewProps['onSetTaskCompleted'];
  onDeleteItem: ListsViewProps['onDeleteItem'];
  onStartTimer: ListsViewProps['onStartTimer'];
  onOpenManualLog: ListsViewProps['onOpenManualLog'];
}

const CategoryColumn: React.FC<CategoryColumnProps> = ({
  category,
  items,
  itemLoggedMinutes,
  onAddItem,
  onUpdateItem,
  onSetTaskCompleted,
  onDeleteItem,
  onStartTimer,
  onOpenManualLog,
}) => {
  const isAcc = category === 'accomplishment';
  const accentHex = isAcc ? '#d68563' : '#85ab8e';
  const accentTextClass = isAcc ? 'text-[#d68563]' : 'text-[#85ab8e]';

  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<Difficulty>(isAcc ? 3 : 2);
  const [newRepeatable, setNewRepeatable] = useState<boolean>(!isAcc);
  const [newNextStep, setNewNextStep] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDifficulty, setEditDifficulty] = useState<Difficulty>(3);
  const [editRepeatable, setEditRepeatable] = useState<boolean>(false);
  const [editNextStep, setEditNextStep] = useState('');

  const [quickNextStepId, setQuickNextStepId] = useState<string | null>(null);
  const [quickNextStepText, setQuickNextStepText] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);

  const { repeatableItems, finiteActiveItems, completedItems } = useMemo(() => {
    if (!isAcc) {
      return {
        repeatableItems: items,
        finiteActiveItems: [] as ListItem[],
        completedItems: [] as ListItem[],
      };
    }
    const rep: ListItem[] = [];
    const fin: ListItem[] = [];
    const comp: ListItem[] = [];
    for (const item of items) {
      if (item.repeatable) {
        rep.push(item);
      } else if (item.completed) {
        comp.push(item);
      } else {
        fin.push(item);
      }
    }
    return { repeatableItems: rep, finiteActiveItems: fin, completedItems: comp };
  }, [isAcc, items]);

  const activeItems = useMemo(
    () => [...repeatableItems, ...finiteActiveItems],
    [repeatableItems, finiteActiveItems]
  );

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onAddItem(category, {
      title: newTitle,
      difficulty: newDifficulty,
      repeatable: isAcc ? newRepeatable : true,
      nextStep: isAcc && !newRepeatable ? newNextStep : undefined,
    });
    setNewTitle('');
    setNewDifficulty(isAcc ? 3 : 2);
    setNewRepeatable(!isAcc);
    setNewNextStep('');
    setShowAddForm(false);
  };

  const beginEdit = (item: ListItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDifficulty(item.difficulty);
    setEditRepeatable(isAcc ? Boolean(item.repeatable) : true);
    setEditNextStep(item.nextStep ?? '');
    setQuickNextStepId(null);
  };

  const handleEditSave = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    if (!editTitle.trim()) return;
    onUpdateItem(category, id, {
      title: editTitle,
      difficulty: editDifficulty,
      repeatable: isAcc ? editRepeatable : true,
      nextStep: isAcc && !editRepeatable ? editNextStep : '',
    });
    setEditingId(null);
  };

  const beginQuickNextStep = (item: ListItem) => {
    setQuickNextStepId(item.id);
    setQuickNextStepText(item.nextStep ?? '');
  };

  const saveQuickNextStep = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    onUpdateItem('accomplishment', id, { nextStep: quickNextStepText });
    setQuickNextStepId(null);
  };

  const renderItemRow = (item: ListItem) => {
    const isEditing = editingId === item.id;
    const isFiniteTask = isAcc && !item.repeatable;
    const loggedMins = itemLoggedMinutes[item.id] ?? 0;

    if (isEditing) {
      return (
        <li key={item.id} className="py-4">
          <form
            onSubmit={(e) => handleEditSave(e, item.id)}
            className="rounded-xl bg-[#12161b] border border-white/[0.1] p-3.5 space-y-3.5"
          >
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              maxLength={140}
              aria-label="Edit activity name"
              className="w-full min-h-[44px] rounded-xl bg-[#192028] border border-white/[0.12] px-3 text-sm text-[#f2f4f7]"
            />

            {isAcc && (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#192028] border border-white/[0.08] px-3.5 py-2.5">
                <div className="min-w-0">
                  <span className="block text-xs font-medium text-[#f2f4f7]">
                    Repeatable (keep on list)
                  </span>
                  <span className="block text-[11px] text-[#8492a3]">
                    Pinned at top and never checked off
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={editRepeatable}
                  onClick={() => setEditRepeatable((v) => !v)}
                  className={`min-h-[38px] min-w-[54px] px-3 rounded-lg border text-xs font-semibold transition shrink-0 ${
                    editRepeatable
                      ? 'bg-[#d68563] border-[#d68563] text-[#12161b]'
                      : 'bg-[#12161b] border-white/[0.1] text-[#9aa6b5]'
                  }`}
                >
                  {editRepeatable ? 'On' : 'Off'}
                </button>
              </div>
            )}

            {isAcc && !editRepeatable && (
              <div>
                <label
                  htmlFor={`edit-next-step-${item.id}`}
                  className="block text-xs font-medium text-[#9aa6b5] mb-1.5"
                >
                  Next step (optional)
                </label>
                <input
                  id={`edit-next-step-${item.id}`}
                  type="text"
                  value={editNextStep}
                  onChange={(e) => setEditNextStep(e.target.value)}
                  placeholder="e.g., Open folder and sort top 5 papers"
                  maxLength={200}
                  className="w-full min-h-[44px] rounded-xl bg-[#192028] border border-white/[0.12] px-3 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
                />
              </div>
            )}

            <div className="grid grid-cols-5 gap-1.5">
              {DIFFICULTIES.map((d) => {
                const selected = editDifficulty === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setEditDifficulty(d)}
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

            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 min-h-[44px] rounded-xl bg-[#3d88ba] text-sm font-semibold text-white flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="min-h-[44px] px-4 rounded-xl bg-[#192028] border border-white/[0.08] text-sm text-[#9aa6b5]"
              >
                Cancel
              </button>
            </div>
          </form>
        </li>
      );
    }

    return (
      <li key={item.id} className="py-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-medium text-[#f2f4f7] leading-snug break-words">
              {item.title}
            </p>

            {/* Optional editable "Next step" note underneath finite Accomplishment tasks */}
            {isFiniteTask && (
              <div className="mt-1.5">
                {quickNextStepId === item.id ? (
                  <form
                    onSubmit={(e) => saveQuickNextStep(e, item.id)}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={quickNextStepText}
                      onChange={(e) => setQuickNextStepText(e.target.value)}
                      placeholder="Write the tiny next step..."
                      autoFocus
                      maxLength={200}
                      aria-label={`Next step for ${item.title}`}
                      className="flex-1 min-w-0 min-h-[40px] rounded-lg bg-[#12161b] border border-white/[0.14] px-2.5 text-xs text-[#f2f4f7] placeholder:text-[#6e7b8b]"
                    />
                    <button
                      type="submit"
                      aria-label="Save next step"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#3d88ba] text-white shrink-0"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickNextStepId(null)}
                      aria-label="Cancel next step edit"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#12161b] border border-white/[0.08] text-[#9aa6b5] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </form>
                ) : item.nextStep ? (
                  <button
                    type="button"
                    onClick={() => beginQuickNextStep(item)}
                    className="group text-left text-xs text-[#c7d0db] hover:text-[#f2f4f7] transition leading-relaxed"
                  >
                    <span className="text-[#8492a3]">Next step: </span>
                    <span className="underline decoration-white/15 underline-offset-2 group-hover:decoration-[#d68563]">
                      {item.nextStep}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => beginQuickNextStep(item)}
                    className="text-xs text-[#738294] hover:text-[#c7d0db] transition"
                  >
                    + Add next step
                  </button>
                )}
              </div>
            )}

            {/* Clean unboxed metadata row */}
            <p className="mt-1.5 text-xs text-[#9aa6b5] tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {isAcc && item.repeatable && (
                <>
                  <span className="inline-flex items-center gap-1 text-[#d68563]">
                    <Repeat className="w-3 h-3" aria-hidden="true" />
                    <span>Repeatable</span>
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className={accentTextClass}>
                {isAcc ? 'Difficulty' : 'Effort'} {item.difficulty}/5
              </span>
              <span aria-hidden="true">·</span>
              <span>{DIFFICULTY_LABELS[item.difficulty]}</span>
              {isFiniteTask && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-mono ${
                      loggedMins > 0 ? 'text-[#e6a082]' : 'text-[#6e7b8b]'
                    }`}
                  >
                    {loggedMins}m logged
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-1">
            {isFiniteTask && (
              <button
                type="button"
                onClick={() => onSetTaskCompleted(item.id, true)}
                aria-label={`Mark ${item.title} complete`}
                title="Mark complete"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#8492a3] hover:bg-[#d68563]/15 hover:text-[#d68563] transition"
              >
                <CheckCircle2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => beginEdit(item)}
              aria-label={`Edit ${item.title}`}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#8492a3] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteItem(category, item.id)}
              aria-label={`Delete ${item.title}`}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#8492a3] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Log Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              onStartTimer({
                category,
                title: item.title,
                difficulty: item.difficulty,
                sourceItemId: item.id,
              })
            }
            style={{
              backgroundColor: `${accentHex}1c`,
              borderColor: `${accentHex}4d`,
              color: accentHex,
            }}
            className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold hover:brightness-110 active:scale-[0.98] transition whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
            <span>Start Timer</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenManualLog({
                category,
                title: item.title,
                difficulty: item.difficulty,
                sourceItemId: item.id,
              })
            }
            className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-[#12161b] border border-white/[0.1] px-3 py-2 text-sm font-medium text-[#d9e0e8] hover:bg-[#212a34] active:scale-[0.98] transition whitespace-nowrap"
          >
            <Clock className="w-4 h-4 text-[#9aa6b5] shrink-0" aria-hidden="true" />
            <span>Manual Log</span>
          </button>
        </div>
      </li>
    );
  };

  return (
    <section
      aria-label={isAcc ? 'Accomplishment List' : 'Pleasure Menu'}
      className="rounded-2xl bg-[#192028] border border-white/[0.08] p-4 sm:p-5"
    >
      {/* Section Header */}
      <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#f2f4f7]">
            {isAcc ? 'Accomplishment List' : 'Pleasure Menu'}
          </h2>
          <p className="mt-1 text-xs text-[#9aa6b5] leading-relaxed">
            {isAcc
              ? 'Repeatable routines stay pinned at top; finite tasks track multi-day time until completed.'
              : 'Reusable enjoyable activities. All items stay on your menu whenever you log them.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          style={{
            backgroundColor: showAddForm ? 'rgba(255,255,255,0.06)' : `${accentHex}24`,
            borderColor: showAddForm ? 'rgba(255,255,255,0.12)' : `${accentHex}55`,
            color: showAddForm ? '#f2f4f7' : accentHex,
          }}
          className="min-h-[44px] px-3.5 rounded-xl border text-sm font-semibold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
        >
          {showAddForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{showAddForm ? 'Cancel' : 'Add'}</span>
        </button>
      </div>

      {/* Inline Add Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="mt-4 rounded-xl bg-[#12161b] border border-white/[0.08] p-4 space-y-4"
        >
          <div>
            <label
              htmlFor={`add-title-${category}`}
              className="block text-xs font-medium text-[#9aa6b5] mb-1.5"
            >
              {isAcc ? 'Task name' : 'Enjoyable activity'}
            </label>
            <input
              id={`add-title-${category}`}
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={isAcc ? 'e.g., Tidy or File tax receipts' : 'e.g., Listen to a favorite podcast'}
              autoFocus
              maxLength={140}
              className="w-full min-h-[46px] rounded-xl bg-[#192028] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
            />
          </div>

          {isAcc && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#192028] border border-white/[0.08] px-3.5 py-2.5">
              <div className="min-w-0">
                <span className="block text-xs font-medium text-[#f2f4f7]">
                  Repeatable (keep on list)
                </span>
                <span className="block text-[11px] text-[#8492a3]">
                  {newRepeatable
                    ? 'Pinned at top and never checked off'
                    : 'Finite task · stays until marked complete'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={newRepeatable}
                onClick={() => setNewRepeatable((v) => !v)}
                className={`min-h-[40px] min-w-[56px] px-3 rounded-xl border text-xs font-semibold transition shrink-0 ${
                  newRepeatable
                    ? 'bg-[#d68563] border-[#d68563] text-[#12161b]'
                    : 'bg-[#12161b] border-white/[0.1] text-[#9aa6b5]'
                }`}
              >
                {newRepeatable ? 'On' : 'Off'}
              </button>
            </div>
          )}

          {isAcc && !newRepeatable && (
            <div>
              <label
                htmlFor={`add-next-step-${category}`}
                className="block text-xs font-medium text-[#9aa6b5] mb-1.5"
              >
                Next step (optional)
              </label>
              <input
                id={`add-next-step-${category}`}
                type="text"
                value={newNextStep}
                onChange={(e) => setNewNextStep(e.target.value)}
                placeholder="e.g., Gather receipts from desk drawer"
                maxLength={200}
                className="w-full min-h-[44px] rounded-xl bg-[#192028] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
              />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-[#9aa6b5]">
                {isAcc ? 'Difficulty (1–5)' : 'Effort / Difficulty (1–5)'}
              </span>
              <span className="text-xs text-[#c7d0db] tabular-nums">
                {newDifficulty}/5 · {DIFFICULTY_LABELS[newDifficulty]}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {DIFFICULTIES.map((d) => {
                const selected = newDifficulty === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setNewDifficulty(d)}
                    style={
                      selected
                        ? { backgroundColor: accentHex, borderColor: accentHex, color: '#12161b' }
                        : undefined
                    }
                    className={`min-h-[44px] rounded-xl border font-mono text-sm font-semibold tabular-nums transition ${
                      selected
                        ? ''
                        : 'bg-[#192028] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34]'
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={!newTitle.trim()}
            className="w-full min-h-[46px] rounded-xl bg-[#3d88ba] text-sm font-semibold text-white hover:bg-[#4996ca] disabled:opacity-45 disabled:cursor-not-allowed transition"
          >
            {isAcc ? 'Save Task' : 'Add to Pleasure Menu'}
          </button>
        </form>
      )}

      {/* Items List */}
      {activeItems.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-white/[0.1] px-4 py-8 text-center">
          <p className="text-sm text-[#9aa6b5]">
            {isAcc ? 'No active Accomplishment items.' : 'Your Pleasure Menu is empty.'}
          </p>
          <p className="mt-1 text-xs text-[#6e7b8b]">
            {isAcc
              ? 'Add repeatable routines or finite tasks you can chip away at 5 minutes at a time.'
              : 'Add low-effort activities that bring calm, curiosity, or enjoyment.'}
          </p>
        </div>
      ) : isAcc && repeatableItems.length > 0 && finiteActiveItems.length > 0 ? (
        <div className="mt-3 space-y-4">
          <div>
            <p className="text-xs font-medium text-[#8492a3] mb-1">Pinned Repeatable</p>
            <ul className="divide-y divide-white/[0.07]">
              {repeatableItems.map(renderItemRow)}
            </ul>
          </div>
          <div className="pt-2 border-t border-white/[0.1]">
            <p className="text-xs font-medium text-[#8492a3] mb-1">Finite Tasks</p>
            <ul className="divide-y divide-white/[0.07]">
              {finiteActiveItems.map(renderItemRow)}
            </ul>
          </div>
        </div>
      ) : (
        <ul className="mt-2 divide-y divide-white/[0.07]">{activeItems.map(renderItemRow)}</ul>
      )}

      {/* Completed Finite Tasks Disclosure (Accomplishment only) */}
      {isAcc && completedItems.length > 0 && (
        <div className="mt-4 pt-3 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            className="w-full min-h-[44px] flex items-center justify-between text-xs font-medium text-[#9aa6b5] hover:text-[#f2f4f7] transition"
          >
            <span>Completed Tasks ({completedItems.length})</span>
            {showCompleted ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>

          {showCompleted && (
            <ul className="mt-1 divide-y divide-white/[0.06]">
              {completedItems.map((item) => {
                const loggedMins = itemLoggedMinutes[item.id] ?? 0;
                return (
                  <li key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm text-[#8492a3] line-through truncate">{item.title}</p>
                      <p className="text-xs text-[#6e7b8b] font-mono tabular-nums mt-0.5">
                        {loggedMins}m logged
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSetTaskCompleted(item.id, false)}
                        aria-label={`Restore ${item.title}`}
                        title="Restore to active list"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#8492a3] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteItem('accomplishment', item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#8492a3] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};

export const ListsView: React.FC<ListsViewProps> = ({
  tasks,
  pleasureItems,
  itemLoggedMinutes,
  onAddItem,
  onUpdateItem,
  onSetTaskCompleted,
  onDeleteItem,
  onStartTimer,
  onJustStartTimer,
  onOpenManualLog,
}) => {
  const [mobileListTab, setMobileListTab] = useState<Category>('accomplishment');

  const activeTaskCount = useMemo(
    () => tasks.filter((t) => t.repeatable || !t.completed).length,
    [tasks]
  );

  return (
    <div className="space-y-5">
      {/* Timer-First "Just Start" Quick Buttons */}
      <QuickStartBar onJustStart={onJustStartTimer} />

      {/* Toolbar: Mobile Segmented Toggle + One-Off Quick Log */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#192028] border border-white/[0.08] lg:hidden"
          role="tablist"
          aria-label="Choose list"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobileListTab === 'accomplishment'}
            onClick={() => setMobileListTab('accomplishment')}
            className={`min-h-[44px] rounded-lg px-3 text-sm font-semibold transition whitespace-nowrap ${
              mobileListTab === 'accomplishment'
                ? 'bg-[#d68563] text-[#12161b]'
                : 'text-[#9aa6b5] hover:text-[#f2f4f7]'
            }`}
          >
            Accomplishment ({activeTaskCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileListTab === 'pleasure'}
            onClick={() => setMobileListTab('pleasure')}
            className={`min-h-[44px] rounded-lg px-3 text-sm font-semibold transition whitespace-nowrap ${
              mobileListTab === 'pleasure'
                ? 'bg-[#85ab8e] text-[#12161b]'
                : 'text-[#9aa6b5] hover:text-[#f2f4f7]'
            }`}
          >
            Pleasure ({pleasureItems.length})
          </button>
        </div>

        <div className="hidden lg:block">
          <h1 className="text-xl font-bold text-[#f2f4f7]">Browse Lists</h1>
          <p className="text-xs text-[#9aa6b5] mt-0.5">
            Pick a specific item to pre-tag your timer, or log minutes directly.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenManualLog({ category: mobileListTab })}
          className="min-h-[48px] w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-[#3d88ba] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4996ca] active:scale-[0.98] transition whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Manual / One-Off Log</span>
        </button>
      </div>

      {/* Desktop 2-column grid / Mobile active panel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className={mobileListTab === 'accomplishment' ? 'block' : 'hidden lg:block'}>
          <CategoryColumn
            category="accomplishment"
            items={tasks}
            itemLoggedMinutes={itemLoggedMinutes}
            onAddItem={onAddItem}
            onUpdateItem={onUpdateItem}
            onSetTaskCompleted={onSetTaskCompleted}
            onDeleteItem={onDeleteItem}
            onStartTimer={onStartTimer}
            onOpenManualLog={onOpenManualLog}
          />
        </div>

        <div className={mobileListTab === 'pleasure' ? 'block' : 'hidden lg:block'}>
          <CategoryColumn
            category="pleasure"
            items={pleasureItems}
            itemLoggedMinutes={itemLoggedMinutes}
            onAddItem={onAddItem}
            onUpdateItem={onUpdateItem}
            onSetTaskCompleted={onSetTaskCompleted}
            onDeleteItem={onDeleteItem}
            onStartTimer={onStartTimer}
            onOpenManualLog={onOpenManualLog}
          />
        </div>
      </div>
    </div>
  );
};
