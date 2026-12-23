import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Check,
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
import { PleasureItemStats } from '../hooks/useAppStore';
import { Category, DIFFICULTY_LABELS, Difficulty, ListItem, SubtaskItem } from '../types';
import {
  formatLoggedDuration,
  formatRelativeLocalDate,
  formatShortWeekLabel,
  getTodayKey,
} from '../utils/dates';
import { ReturnDatePicker } from './ReturnDatePicker';

interface ListsViewProps {
  activeListTab: Category;
  onChangeActiveListTab: (tab: Category) => void;
  tasks: ListItem[];
  pleasureItems: ListItem[];
  itemLoggedMinutes: Record<string, number>;
  pleasureItemStats: Record<string, PleasureItemStats>;
  onAddItem: (
    category: Category,
    input: {
      title: string;
      difficulty: Difficulty;
      repeatable?: boolean;
      subtasks?: { text: string; completed?: boolean }[];
    }
  ) => void;
  onUpdateItem: (
    category: Category,
    id: string,
    updates: {
      title?: string;
      difficulty?: Difficulty;
      repeatable?: boolean;
      shelved?: boolean;
      unshelveDate?: string | null;
      subtasks?: SubtaskItem[];
    }
  ) => void;
  onSetTaskCompleted: (id: string, completed: boolean) => void;
  onSetTaskShelved: (id: string, shelved: boolean, unshelveDate?: string | null) => void;
  onSetPleasureShelved: (id: string, shelved: boolean, unshelveDate?: string | null) => void;
  onMoveFiniteTask: (id: string, direction: 'up' | 'down' | 'top') => void;
  onMovePleasureItem: (id: string, direction: 'up' | 'down' | 'top') => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onAddSubtask: (taskId: string, text: string) => void;
  onRequestCompleteTask: (task: ListItem) => void;
  onRequestMoveToLater: (task: ListItem) => void;
  onDeleteItem: (category: Category, id: string) => void;
  onStartTimer: (input: {
    category: Category;
    title?: string;
    difficulty?: Difficulty;
    sourceItemId?: string;
  }) => void;
  onOpenManualLog: (preset: {
    category: Category;
    title?: string;
    difficulty?: Difficulty;
    sourceItemId?: string;
    lockCategory?: boolean;
    fromPleasureCheckmark?: boolean;
  }) => void;
}

const DIFFICULTIES: Difficulty[] = [1, 2, 3, 4, 5];

function sortByCustomOrder(items: ListItem[]): ListItem[] {
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const oa = typeof a.item.order === 'number' ? a.item.order : Number.MAX_SAFE_INTEGER;
      const ob = typeof b.item.order === 'number' ? b.item.order : Number.MAX_SAFE_INTEGER;
      return oa !== ob ? oa - ob : a.idx - b.idx;
    })
    .map(({ item }) => item);
}

function getLaterDateKey(item: ListItem): string {
  const raw = typeof item.unshelveDate === 'string' ? item.unshelveDate.trim() : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
}

function sortLaterItems(items: ListItem[]): ListItem[] {
  return items
    .map((item, idx) => ({ item, idx, dateKey: getLaterDateKey(item) }))
    .sort((a, b) => {
      const aHasDate = a.dateKey.length > 0;
      const bHasDate = b.dateKey.length > 0;
      if (!aHasDate && bHasDate) return -1;
      if (aHasDate && !bHasDate) return 1;
      if (aHasDate && bHasDate && a.dateKey !== b.dateKey) {
        return a.dateKey.localeCompare(b.dateKey);
      }
      const oa = typeof a.item.order === 'number' ? a.item.order : Number.MAX_SAFE_INTEGER;
      const ob = typeof b.item.order === 'number' ? b.item.order : Number.MAX_SAFE_INTEGER;
      return oa !== ob ? oa - ob : a.idx - b.idx;
    })
    .map(({ item }) => item);
}

interface CategoryColumnProps {
  category: Category;
  items: ListItem[];
  itemLoggedMinutes: Record<string, number>;
  pleasureItemStats: Record<string, PleasureItemStats>;
  onAddItem: ListsViewProps['onAddItem'];
  onUpdateItem: ListsViewProps['onUpdateItem'];
  onSetTaskCompleted: ListsViewProps['onSetTaskCompleted'];
  onSetShelved: (id: string, shelved: boolean, unshelveDate?: string | null) => void;
  onMoveFiniteTask: ListsViewProps['onMoveFiniteTask'];
  onMovePleasureItem: ListsViewProps['onMovePleasureItem'];
  onToggleSubtask: ListsViewProps['onToggleSubtask'];
  onAddSubtask: ListsViewProps['onAddSubtask'];
  onRequestCompleteTask: ListsViewProps['onRequestCompleteTask'];
  onRequestMoveToLater: ListsViewProps['onRequestMoveToLater'];
  onDeleteItem: ListsViewProps['onDeleteItem'];
  onStartTimer: ListsViewProps['onStartTimer'];
  onOpenManualLog: ListsViewProps['onOpenManualLog'];
}

const CategoryColumn: React.FC<CategoryColumnProps> = ({
  category,
  items,
  itemLoggedMinutes,
  pleasureItemStats,
  onAddItem,
  onUpdateItem,
  onSetTaskCompleted,
  onSetShelved,
  onMoveFiniteTask,
  onMovePleasureItem,
  onToggleSubtask,
  onAddSubtask,
  onRequestCompleteTask,
  onRequestMoveToLater,
  onDeleteItem,
  onStartTimer,
  onOpenManualLog,
}) => {
  const isAcc = category === 'accomplishment';
  const accentHex = isAcc ? '#d68563' : '#85ab8e';
  const accentTextClass = isAcc ? 'text-[#d68563]' : 'text-[#85ab8e]';

  // Add form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<Difficulty>(isAcc ? 3 : 2);
  const [newRepeatable, setNewRepeatable] = useState<boolean>(!isAcc);
  const [newSubtasks, setNewSubtasks] = useState<string[]>([]);
  const [newSubtaskDraft, setNewSubtaskDraft] = useState('');

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDifficulty, setEditDifficulty] = useState<Difficulty>(3);
  const [editRepeatable, setEditRepeatable] = useState<boolean>(false);
  const [editShelved, setEditShelved] = useState<boolean>(false);
  const [editUnshelveDate, setEditUnshelveDate] = useState<string>('');
  const [editSubtasks, setEditSubtasks] = useState<SubtaskItem[]>([]);
  const [editSubtaskDraft, setEditSubtaskDraft] = useState('');

  // Quick inline "+ Sub-item" state on a finite card
  const [quickSubtaskTaskId, setQuickSubtaskTaskId] = useState<string | null>(null);
  const [quickSubtaskText, setQuickSubtaskText] = useState('');

  // Collapsible drawers & tap-based reorder mode
  const [showRepeatable, setShowRepeatable] = useState(false);
  const [showLater, setShowLater] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  // Track taskId:subtaskId keys checked off during this Lists view visit (clears on unmount)
  const [sessionCompletedSubtasks, setSessionCompletedSubtasks] = useState<Set<string>>(
    () => new Set()
  );

  const handleToggleSubtaskInList = (taskId: string, sub: SubtaskItem) => {
    const key = `${taskId}:${sub.id}`;
    setSessionCompletedSubtasks((prev) => {
      const next = new Set(prev);
      if (!sub.completed) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return next;
    });
    onToggleSubtask(taskId, sub.id);
  };

  const { repeatableItems, finiteActiveItems, shelvedItems, completedItems } = useMemo(() => {
    if (!isAcc) {
      const active: ListItem[] = [];
      const shv: ListItem[] = [];
      for (const item of items) {
        if (item.shelved) {
          shv.push(item);
        } else {
          active.push(item);
        }
      }
      return {
        repeatableItems: sortByCustomOrder(active),
        finiteActiveItems: [] as ListItem[],
        shelvedItems: sortLaterItems(shv),
        completedItems: [] as ListItem[],
      };
    }
    const rep: ListItem[] = [];
    const fin: ListItem[] = [];
    const shv: ListItem[] = [];
    const comp: ListItem[] = [];
    for (const item of items) {
      if (item.completed && !item.repeatable) {
        comp.push(item);
      } else if (item.shelved) {
        shv.push(item);
      } else if (item.repeatable) {
        rep.push(item);
      } else {
        fin.push(item);
      }
    }
    return {
      repeatableItems: rep,
      finiteActiveItems: sortByCustomOrder(fin),
      shelvedItems: sortLaterItems(shv),
      completedItems: comp,
    };
  }, [isAcc, items]);

  const firstDatedLaterIndex = useMemo(
    () => shelvedItems.findIndex((item) => getLaterDateKey(item).length > 0),
    [shelvedItems]
  );

  const activeItems = useMemo(
    () => [...finiteActiveItems, ...repeatableItems],
    [finiteActiveItems, repeatableItems]
  );

  const handleAddNewSubtaskDraft = () => {
    const clean = newSubtaskDraft.trim();
    if (!clean) return;
    setNewSubtasks((prev) => [...prev, clean.slice(0, 140)]);
    setNewSubtaskDraft('');
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const pendingDraft = newSubtaskDraft.trim();
    const combinedSubtasks = pendingDraft
      ? [...newSubtasks, pendingDraft.slice(0, 140)]
      : newSubtasks;

    onAddItem(category, {
      title: newTitle,
      difficulty: newDifficulty,
      repeatable: isAcc ? newRepeatable : true,
      subtasks:
        isAcc && !newRepeatable && combinedSubtasks.length > 0
          ? combinedSubtasks.map((text) => ({ text, completed: false }))
          : undefined,
    });
    if (isAcc && newRepeatable) {
      setShowRepeatable(true);
    }
    setNewTitle('');
    setNewDifficulty(isAcc ? 3 : 2);
    setNewRepeatable(!isAcc);
    setNewSubtasks([]);
    setNewSubtaskDraft('');
    setShowAddForm(false);
  };

  const beginEdit = (item: ListItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDifficulty(item.difficulty);
    setEditRepeatable(isAcc ? Boolean(item.repeatable) : true);
    setEditShelved(Boolean(item.shelved));
    setEditUnshelveDate(item.unshelveDate ?? '');
    setEditSubtasks(item.subtasks ? item.subtasks.map((s) => ({ ...s })) : []);
    setEditSubtaskDraft('');
    setQuickSubtaskTaskId(null);
  };

  const handleAddEditSubtaskDraft = () => {
    const clean = editSubtaskDraft.trim();
    if (!clean) return;
    setEditSubtasks((prev) => [
      ...prev,
      {
        id: `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        text: clean.slice(0, 140),
        completed: false,
      },
    ]);
    setEditSubtaskDraft('');
  };

  const handleEditSave = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    if (!editTitle.trim()) return;
    const pendingDraft = editSubtaskDraft.trim();
    const finalSubtasks = pendingDraft
      ? [
          ...editSubtasks,
          {
            id: `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            text: pendingDraft.slice(0, 140),
            completed: false,
          },
        ]
      : editSubtasks;
    const cleanUnshelveDate =
      editShelved && /^\d{4}-\d{2}-\d{2}$/.test(editUnshelveDate)
        ? editUnshelveDate
        : null;

    onUpdateItem(category, id, {
      title: editTitle,
      difficulty: editDifficulty,
      repeatable: isAcc ? editRepeatable : true,
      shelved: editShelved,
      unshelveDate: cleanUnshelveDate,
      subtasks: finalSubtasks,
    });
    if (isAcc && editRepeatable && !editShelved) {
      setShowRepeatable(true);
    }
    setEditingId(null);
  };

  const beginQuickSubtask = (item: ListItem) => {
    setQuickSubtaskTaskId(item.id);
    setQuickSubtaskText('');
  };

  const saveQuickSubtask = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    const clean = quickSubtaskText.trim();
    if (!clean) {
      setQuickSubtaskTaskId(null);
      return;
    }
    onAddSubtask(id, clean);
    setQuickSubtaskText('');
  };

  const reorderableCount = isAcc ? finiteActiveItems.length : activeItems.length;
  const effectiveReordering = isReordering && reorderableCount >= 2;

  const renderItemRow = (item: ListItem) => {
    const isEditing = editingId === item.id;
    const isFiniteTask = isAcc && !item.repeatable;
    const loggedMins = itemLoggedMinutes[item.id] ?? 0;
    const pStats = !isAcc ? pleasureItemStats[item.id] : undefined;
    const finiteIndex = isFiniteTask ? finiteActiveItems.findIndex((t) => t.id === item.id) : -1;
    const pleasureIndex = !isAcc ? activeItems.findIndex((p) => p.id === item.id) : -1;
    const reorderIndex = isAcc ? finiteIndex : pleasureIndex;
    const reorderLength = isAcc ? finiteActiveItems.length : activeItems.length;
    const subtasks = item.subtasks ?? [];
    const showReorderControls =
      effectiveReordering &&
      (isAcc
        ? isFiniteTask && !item.shelved && !item.completed && finiteIndex !== -1
        : pleasureIndex !== -1);
    const handleMoveRow = (direction: 'up' | 'down' | 'top') => {
      if (isAcc) {
        onMoveFiniteTask(item.id, direction);
      } else {
        onMovePleasureItem(item.id, direction);
      }
    };

    if (isEditing) {
      return (
        <li key={item.id}>
          <form
            onSubmit={(e) => handleEditSave(e, item.id)}
            className="rounded-xl bg-[#12161b] border border-white/[0.12] p-3 space-y-3"
          >
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              maxLength={140}
              aria-label="Edit activity name"
              className="w-full min-h-[42px] rounded-xl bg-[#192028] border border-white/[0.12] px-3 text-sm text-[#f2f4f7]"
            />

            {/* Priority reorder & Status / Bucket control (Accomplishment & Pleasure) */}
            <div className="space-y-2.5 min-w-0">
              {isAcc && !editRepeatable ? (
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-xs font-medium text-[#9aa6b5]">List bucket</span>
                    {!editShelved && finiteIndex !== -1 && finiteActiveItems.length > 1 && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={finiteIndex <= 0}
                          onClick={() => onMoveFiniteTask(item.id, 'up')}
                          className="min-h-[30px] px-2 rounded-lg bg-[#192028] border border-white/[0.08] text-[11px] font-medium text-[#d9e0e8] hover:bg-[#212a34] disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 transition"
                        >
                          <ArrowUp className="w-3 h-3" aria-hidden="true" />
                          <span>Up</span>
                        </button>
                        <button
                          type="button"
                          disabled={finiteIndex >= finiteActiveItems.length - 1}
                          onClick={() => onMoveFiniteTask(item.id, 'down')}
                          className="min-h-[30px] px-2 rounded-lg bg-[#192028] border border-white/[0.08] text-[11px] font-medium text-[#d9e0e8] hover:bg-[#212a34] disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 transition"
                        >
                          <ArrowDown className="w-3 h-3" aria-hidden="true" />
                          <span>Down</span>
                        </button>
                      </div>
                    )}
                  </div>
                  <div
                    className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#192028] border border-white/[0.08]"
                    role="radiogroup"
                    aria-label="Task bucket"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!editShelved}
                      onClick={() => {
                        setEditShelved(false);
                        setEditUnshelveDate('');
                      }}
                      className={`min-h-[36px] rounded-lg text-xs font-semibold transition ${
                        !editShelved
                          ? 'bg-[#d68563] text-[#12161b]'
                          : 'text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-white/[0.04]'
                      }`}
                    >
                      Active
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={editShelved}
                      onClick={() => setEditShelved(true)}
                      className={`min-h-[36px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                        editShelved
                          ? 'bg-[#d68563] text-[#12161b]'
                          : 'text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-white/[0.04]'
                      }`}
                    >
                      <Archive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Later</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (editShelved) {
                        setEditShelved(false);
                        setEditUnshelveDate('');
                        if (item.shelved) {
                          if (isAcc && editRepeatable) {
                            setShowRepeatable(true);
                          }
                          onSetShelved(item.id, false);
                          setEditingId(null);
                        }
                      } else {
                        setEditShelved(true);
                      }
                    }}
                    className={`ml-auto min-h-[36px] px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition ${
                      editShelved
                        ? isAcc
                          ? 'bg-[#d68563]/16 border-[#d68563]/45 text-[#e6a082] hover:bg-[#d68563]/25'
                          : 'bg-[#85ab8e]/16 border-[#85ab8e]/45 text-[#a5c7ad] hover:bg-[#85ab8e]/25'
                        : 'bg-[#192028] border-white/[0.08] text-[#c7d0db] hover:bg-[#212a34]'
                    }`}
                  >
                    {editShelved ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Restore to Active</span>
                      </>
                    ) : (
                      <>
                        <Archive className="w-3.5 h-3.5 text-[#9aa6b5]" aria-hidden="true" />
                        <span>Move to Later</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Optional Return Date editor when item is in Later */}
              {editShelved && (
                <ReturnDatePicker
                  baseDate={getTodayKey()}
                  value={editUnshelveDate}
                  onChange={setEditUnshelveDate}
                  accent={isAcc ? 'accomplishment' : 'pleasure'}
                  inputId={`edit-unshelve-date-${item.id}`}
                  compact
                />
              )}
            </div>

            {isAcc && (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#192028] border border-white/[0.08] px-3 py-2">
                <div className="min-w-0">
                  <span className="block text-xs font-medium text-[#f2f4f7]">
                    Repeatable (keep on list)
                  </span>
                  <span className="block text-[11px] text-[#8492a3]">
                    Stays on list and is never checked off
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={editRepeatable}
                  onClick={() => setEditRepeatable((v) => !v)}
                  className={`min-h-[36px] min-w-[52px] px-3 rounded-lg border text-xs font-semibold transition shrink-0 ${
                    editRepeatable
                      ? 'bg-[#d68563] border-[#d68563] text-[#12161b]'
                      : 'bg-[#12161b] border-white/[0.1] text-[#9aa6b5]'
                  }`}
                >
                  {editRepeatable ? 'On' : 'Off'}
                </button>
              </div>
            )}

            {/* Lightweight Sub-items editor (finite Accomplishment tasks, or any item that already has subtasks) */}
            {((isAcc && !editRepeatable) || editSubtasks.length > 0) && (
              <div className="space-y-1.5">
                <label
                  htmlFor={`edit-subtask-${item.id}`}
                  className="block text-xs font-medium text-[#9aa6b5]"
                >
                  Sub-items (optional)
                </label>

                {editSubtasks.length > 0 && (
                  <ul className="space-y-1">
                    {editSubtasks.map((sub) => (
                      <li
                        key={sub.id}
                        className="flex items-center gap-2 rounded-lg bg-[#192028] border border-white/[0.07] px-2.5 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setEditSubtasks((prev) =>
                              prev.map((s) =>
                                s.id === sub.id ? { ...s, completed: !s.completed } : s
                              )
                            )
                          }
                          aria-label={sub.completed ? `Uncheck ${sub.text}` : `Check ${sub.text}`}
                          className={`h-4 w-4 shrink-0 rounded-[4px] border flex items-center justify-center transition ${
                            sub.completed
                              ? 'bg-[#d68563] border-[#d68563] text-[#12161b]'
                              : 'border-white/30 bg-transparent'
                          }`}
                        >
                          {sub.completed && <Check className="w-3 h-3 stroke-[3]" />}
                        </button>
                        <span
                          className={`flex-1 min-w-0 text-xs leading-tight break-words ${
                            sub.completed ? 'line-through text-[#6e7b8b]' : 'text-[#d9e0e8]'
                          }`}
                        >
                          {sub.text}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditSubtasks((prev) => prev.filter((s) => s.id !== sub.id))
                          }
                          aria-label={`Remove sub-item ${sub.text}`}
                          className="h-6 w-6 flex items-center justify-center rounded text-[#8492a3] hover:text-[#f2f4f7] hover:bg-white/[0.06] shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex items-center gap-1.5">
                  <input
                    id={`edit-subtask-${item.id}`}
                    type="text"
                    value={editSubtaskDraft}
                    onChange={(e) => setEditSubtaskDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddEditSubtaskDraft();
                      }
                    }}
                    placeholder="Add a sub-item and press Enter..."
                    maxLength={140}
                    className="flex-1 min-w-0 min-h-[38px] rounded-lg bg-[#192028] border border-white/[0.12] px-2.5 text-xs text-[#f2f4f7] placeholder:text-[#6e7b8b]"
                  />
                  <button
                    type="button"
                    onClick={handleAddEditSubtaskDraft}
                    disabled={!editSubtaskDraft.trim()}
                    aria-label="Add sub-item"
                    className="h-[38px] px-2.5 rounded-lg bg-[#192028] border border-white/[0.12] text-xs font-medium text-[#d9e0e8] hover:bg-[#212a34] disabled:opacity-40 flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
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
                    className={`min-h-[40px] rounded-xl border font-mono text-sm font-semibold tabular-nums transition ${
                      selected ? '' : 'bg-[#192028] border-white/[0.08] text-[#c7d0db]'
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="submit"
                className="flex-1 min-h-[40px] rounded-xl bg-[#3d88ba] text-sm font-semibold text-white flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  onOpenManualLog({
                    category,
                    title: item.title,
                    difficulty: item.difficulty,
                    sourceItemId: item.id,
                  });
                }}
                title="Manual log for this activity"
                className="min-h-[40px] px-3 rounded-xl bg-[#192028] border border-white/[0.08] text-xs font-medium text-[#c7d0db] hover:bg-[#212a34] flex items-center gap-1 whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5 text-[#9aa6b5]" />
                <span>Log</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="min-h-[40px] px-3 rounded-xl bg-[#192028] border border-white/[0.08] text-xs text-[#9aa6b5] hover:text-[#f2f4f7]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  onDeleteItem(category, item.id);
                }}
                aria-label={`Delete ${item.title}`}
                title="Delete item"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#192028] border border-white/[0.08] text-[#8492a3] hover:text-[#f2f4f7] hover:bg-white/[0.06] transition shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </form>
        </li>
      );
    }

    const visibleSubtasks = subtasks.filter(
      (s) => !s.completed || sessionCompletedSubtasks.has(`${item.id}:${s.id}`)
    );
    const showSubtaskArea =
      visibleSubtasks.length > 0 || (isFiniteTask && quickSubtaskTaskId === item.id);

    return (
      <li
        key={item.id}
        className="rounded-xl bg-[#12161b]/75 border border-white/[0.06] py-2 px-3"
      >
        {/* Main compact horizontal row */}
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Left: Prominent circular Done / Quick-Log button (finite Accomplishment tasks & Pleasure items) */}
          {isFiniteTask && (
            <button
              type="button"
              onClick={() => onRequestCompleteTask(item)}
              aria-label={`Mark ${item.title} done`}
              title="Mark done"
              className="h-8 w-8 shrink-0 flex items-center justify-center rounded-full border-[1.5px] border-[#d68563] bg-[#d68563]/16 text-[#d68563] hover:bg-[#d68563] hover:text-[#12161b] active:scale-95 transition"
            >
              <Check className="w-4 h-4 stroke-[2.75]" aria-hidden="true" />
            </button>
          )}
          {!isAcc && (
            <button
              type="button"
              onClick={() =>
                onOpenManualLog({
                  category: 'pleasure',
                  title: item.title,
                  difficulty: item.difficulty,
                  sourceItemId: item.id,
                  lockCategory: true,
                  fromPleasureCheckmark: true,
                })
              }
              aria-label={`Log ${item.title}`}
              title="Log completed session"
              className="h-8 w-8 shrink-0 flex items-center justify-center rounded-full border-[1.5px] border-[#85ab8e] bg-[#85ab8e]/16 text-[#85ab8e] hover:bg-[#85ab8e] hover:text-[#12161b] active:scale-95 transition"
            >
              <Check className="w-4 h-4 stroke-[2.75]" aria-hidden="true" />
            </button>
          )}

          {/* Center: Task title + subtle inline time badge (only when > 0m) + compact metadata */}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
              <p className="text-sm font-medium text-[#f2f4f7] leading-snug break-words">
                {item.title}
              </p>
              {isFiniteTask && loggedMins > 0 && (
                <span className="font-mono text-[11px] leading-tight text-[#e6a082] tabular-nums whitespace-nowrap">
                  {loggedMins}m logged
                </span>
              )}
              {!isAcc && pStats && pStats.totalMinutes > 0 && (
                <span className="font-mono text-[11px] leading-tight text-[#85ab8e] tabular-nums whitespace-nowrap">
                  {formatLoggedDuration(pStats.totalMinutes)}
                </span>
              )}
            </div>

            <div className="mt-0.5 text-xs leading-tight text-[#8492a3] tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
              {isAcc && item.repeatable && (
                <>
                  <span className="inline-flex items-center gap-0.5 text-[#d68563]">
                    <Repeat className="w-3 h-3" aria-hidden="true" />
                    <span>Repeatable</span>
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className={accentTextClass}>
                {isAcc ? 'Diff' : 'Effort'} {item.difficulty}/5
              </span>
              {!isAcc && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{DIFFICULTY_LABELS[item.difficulty]}</span>
                </>
              )}
              {isFiniteTask && quickSubtaskTaskId !== item.id && !showReorderControls && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => beginQuickSubtask(item)}
                    className="text-xs leading-tight text-[#738294] hover:text-[#c7d0db] transition"
                  >
                    + Sub-item
                  </button>
                </>
              )}
              {isFiniteTask && !item.shelved && !item.completed && !showReorderControls && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => onRequestMoveToLater(item)}
                    className="text-xs leading-tight text-[#738294] hover:text-[#c7d0db] transition"
                  >
                    Later
                  </button>
                </>
              )}
            </div>

            {!isAcc && (
              <p className="mt-0.5 text-xs leading-tight text-[#738294] tabular-nums">
                {pStats && pStats.sessionCount > 0 && pStats.lastDate
                  ? `${pStats.sessionCount} ${
                      pStats.sessionCount === 1 ? 'session' : 'sessions'
                    } · Last: ${formatRelativeLocalDate(pStats.lastDate)}`
                  : 'Not logged yet'}
              </p>
            )}
          </div>

          {/* Right: Reorder buttons (when Reorder mode is active) OR Compact Play + Edit buttons */}
          {showReorderControls ? (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={reorderIndex <= 0}
                onClick={() => handleMoveRow('up')}
                aria-label={`Move ${item.title} up`}
                title="Move up"
                className="h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center rounded-lg bg-[#192028] border border-white/[0.1] text-[#d9e0e8] hover:bg-[#212a34] active:scale-95 disabled:opacity-25 disabled:cursor-not-allowed transition shrink-0"
              >
                <ArrowUp className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={reorderIndex >= reorderLength - 1}
                onClick={() => handleMoveRow('down')}
                aria-label={`Move ${item.title} down`}
                title="Move down"
                className="h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center rounded-lg bg-[#192028] border border-white/[0.1] text-[#d9e0e8] hover:bg-[#212a34] active:scale-95 disabled:opacity-25 disabled:cursor-not-allowed transition shrink-0"
              >
                <ArrowDown className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={reorderIndex <= 0}
                onClick={() => handleMoveRow('top')}
                aria-label={`Move ${item.title} to top`}
                title="Move to top"
                className={`h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center rounded-lg border active:scale-95 disabled:opacity-25 disabled:cursor-not-allowed transition shrink-0 ${
                  isAcc
                    ? 'bg-[#d68563]/14 border-[#d68563]/35 text-[#e6a082] hover:bg-[#d68563]/24'
                    : 'bg-[#85ab8e]/14 border-[#85ab8e]/35 text-[#9bc0a4] hover:bg-[#85ab8e]/24'
                }`}
              >
                <ArrowUpToLine className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1 shrink-0">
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
                aria-label={`Start timer for ${item.title}`}
                title="Start 5-min timer"
                style={{
                  backgroundColor: `${accentHex}1c`,
                  borderColor: `${accentHex}55`,
                  color: accentHex,
                }}
                className="h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center rounded-lg border hover:brightness-110 active:scale-95 transition shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => beginEdit(item)}
                aria-label={`Edit ${item.title}`}
                title="Edit item"
                className="h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center rounded-lg text-[#8492a3] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition shrink-0"
              >
                <Edit3 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Lightweight Sub-Items (incomplete + checked off during this visit; hidden when none remain) */}
        {showSubtaskArea && (
          <div className={`mt-1.5 ${isFiniteTask ? 'pl-[42px]' : 'pl-1'} pr-1 space-y-1`}>
            {visibleSubtasks.length > 0 && (
              <ul className="space-y-0.5">
                {visibleSubtasks.map((sub) => (
                  <li key={sub.id}>
                    <button
                      type="button"
                      onClick={() => handleToggleSubtaskInList(item.id, sub)}
                      role="checkbox"
                      aria-checked={sub.completed}
                      className="group w-full flex items-start gap-2 py-0.5 text-left rounded hover:bg-white/[0.03] transition"
                    >
                      <span
                        aria-hidden="true"
                        style={
                          sub.completed
                            ? { backgroundColor: accentHex, borderColor: accentHex, color: '#12161b' }
                            : undefined
                        }
                        className={`mt-[1px] h-3.5 w-3.5 shrink-0 rounded-[4px] border flex items-center justify-center transition ${
                          sub.completed
                            ? ''
                            : 'border-white/30 bg-transparent group-hover:border-white/55'
                        }`}
                      >
                        {sub.completed && <Check className="w-2.5 h-2.5 stroke-[3.2]" />}
                      </span>
                      <span
                        className={`text-xs leading-tight break-words transition ${
                          sub.completed
                            ? 'line-through text-[#6e7b8b]'
                            : 'text-[#c7d0db] group-hover:text-[#f2f4f7]'
                        }`}
                      >
                        {sub.text}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {quickSubtaskTaskId === item.id && (
              <form
                onSubmit={(e) => saveQuickSubtask(e, item.id)}
                className="flex items-center gap-1 pt-0.5"
              >
                <input
                  type="text"
                  value={quickSubtaskText}
                  onChange={(e) => setQuickSubtaskText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setQuickSubtaskTaskId(null);
                  }}
                  placeholder="Add sub-item..."
                  autoFocus
                  maxLength={140}
                  aria-label={`New sub-item for ${item.title}`}
                  className="flex-1 min-w-0 h-7 rounded-lg bg-[#192028] border border-white/[0.14] px-2 text-xs text-[#f2f4f7] placeholder:text-[#6e7b8b]"
                />
                <button
                  type="submit"
                  aria-label="Save sub-item"
                  className="h-7 w-7 flex items-center justify-center rounded-lg bg-[#3d88ba] text-white shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setQuickSubtaskTaskId(null)}
                  aria-label="Close sub-item input"
                  className="h-7 w-7 flex items-center justify-center rounded-lg bg-[#192028] border border-white/[0.08] text-[#9aa6b5] shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <section
      aria-label={isAcc ? 'Accomplishment List' : 'Pleasure Menu'}
      className="rounded-2xl bg-[#192028] border border-white/[0.08] p-3.5 sm:p-4 w-full max-w-full overflow-x-hidden"
    >
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2.5 pb-2.5 border-b border-white/[0.07] min-w-0">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-[#f2f4f7] leading-tight">
            {isAcc ? 'Accomplishment List' : 'Pleasure Menu'}
          </h2>
          <p className="mt-0.5 text-xs text-[#8492a3] leading-tight">
            {isAcc
              ? repeatableItems.length > 0
                ? 'Finite tasks first; repeatable routines tucked below.'
                : 'Finite tasks you can check off as you go.'
              : 'Reusable enjoyable activities.'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {!isAcc && activeItems.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setEditingId(null);
                setIsReordering((v) => !v);
              }}
              aria-pressed={effectiveReordering}
              className={`min-h-[38px] px-2.5 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                effectiveReordering
                  ? 'bg-[#85ab8e] text-[#12161b] hover:brightness-105'
                  : 'bg-white/[0.05] text-[#9aa6b5] hover:bg-white/[0.09] hover:text-[#f2f4f7]'
              }`}
            >
              {effectiveReordering ? 'Done' : 'Reorder'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setIsReordering(false);
              setShowAddForm((v) => !v);
            }}
            style={{
              backgroundColor: showAddForm ? 'rgba(255,255,255,0.06)' : accentHex,
              borderColor: showAddForm ? 'rgba(255,255,255,0.12)' : accentHex,
              color: showAddForm ? '#f2f4f7' : '#000000',
            }}
            className="min-h-[38px] px-3 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-1 hover:brightness-105 active:scale-[0.98] transition whitespace-nowrap shrink-0"
          >
            {showAddForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4 stroke-[2.5]" />}
            <span>{showAddForm ? 'Cancel' : 'Add'}</span>
          </button>
        </div>
      </div>

      {/* Inline Add Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="mt-3 rounded-xl bg-[#12161b] border border-white/[0.08] p-3.5 space-y-3"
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
              placeholder={isAcc ? 'e.g., Tidy or Christmas party' : 'e.g., Listen to a favorite podcast'}
              autoFocus
              maxLength={140}
              className="w-full min-h-[44px] rounded-xl bg-[#192028] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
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
                    ? 'Stays on list and is never checked off'
                    : 'Finite task · stays until marked complete'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={newRepeatable}
                onClick={() => setNewRepeatable((v) => !v)}
                className={`min-h-[38px] min-w-[54px] px-3 rounded-xl border text-xs font-semibold transition shrink-0 ${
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
            <div className="space-y-1.5">
              <label
                htmlFor={`add-subtask-${category}`}
                className="block text-xs font-medium text-[#9aa6b5]"
              >
                Sub-items (optional)
              </label>

              {newSubtasks.length > 0 && (
                <ul className="space-y-1">
                  {newSubtasks.map((text, idx) => (
                    <li
                      key={`${text}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[#192028] border border-white/[0.07] px-2.5 py-1.5 text-xs text-[#d9e0e8]"
                    >
                      <span className="truncate">{text}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setNewSubtasks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove ${text}`}
                        className="h-5 w-5 flex items-center justify-center rounded text-[#8492a3] hover:text-[#f2f4f7] shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  id={`add-subtask-${category}`}
                  type="text"
                  value={newSubtaskDraft}
                  onChange={(e) => setNewSubtaskDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddNewSubtaskDraft();
                    }
                  }}
                  placeholder="e.g., photo ornaments, bottle holders..."
                  maxLength={140}
                  className="flex-1 min-w-0 min-h-[40px] rounded-xl bg-[#192028] border border-white/[0.12] px-3 text-xs text-[#f2f4f7] placeholder:text-[#6e7b8b]"
                />
                <button
                  type="button"
                  onClick={handleAddNewSubtaskDraft}
                  disabled={!newSubtaskDraft.trim()}
                  className="min-h-[40px] px-3 rounded-xl bg-[#192028] border border-white/[0.12] text-xs font-medium text-[#d9e0e8] hover:bg-[#212a34] disabled:opacity-40 shrink-0"
                >
                  + Add
                </button>
              </div>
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
                    className={`min-h-[42px] rounded-xl border font-mono text-sm font-semibold tabular-nums transition ${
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
            className="w-full min-h-[44px] rounded-xl bg-[#3d88ba] text-sm font-semibold text-white hover:bg-[#4996ca] disabled:opacity-45 disabled:cursor-not-allowed transition"
          >
            {isAcc ? 'Save Task' : 'Add to Pleasure Menu'}
          </button>
        </form>
      )}

      {/* Items List */}
      {activeItems.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-white/[0.1] px-4 py-6 text-center">
          <p className="text-sm text-[#9aa6b5]">
            {isAcc
              ? 'No active Accomplishment items.'
              : shelvedItems.length > 0
              ? 'No active Pleasure activities.'
              : 'Your Pleasure Menu is empty.'}
          </p>
          <p className="mt-1 text-xs text-[#6e7b8b]">
            {isAcc
              ? 'Add finite tasks or repeatable routines—or restore a task from Later below.'
              : shelvedItems.length > 0
              ? 'Add enjoyable activities—or restore one from Later below.'
              : 'Add low-effort activities that bring calm, curiosity, or enjoyment.'}
          </p>
        </div>
      ) : isAcc ? (
        <div className="mt-2.5 min-w-0">
          {finiteActiveItems.length > 0 && (
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2 mb-1.5 px-0.5 min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#8492a3]">
                  Finite Tasks
                </p>
                {finiteActiveItems.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setQuickSubtaskTaskId(null);
                      setIsReordering((v) => !v);
                    }}
                    aria-pressed={effectiveReordering}
                    className={`min-h-[26px] px-2.5 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                      effectiveReordering
                        ? 'bg-[#d68563] text-[#12161b] hover:brightness-105'
                        : 'bg-white/[0.05] text-[#9aa6b5] hover:bg-white/[0.09] hover:text-[#f2f4f7]'
                    }`}
                  >
                    {effectiveReordering ? 'Done' : 'Reorder'}
                  </button>
                )}
              </div>
              <ul className="space-y-1.5">
                {finiteActiveItems.map(renderItemRow)}
              </ul>
            </div>
          )}
          {repeatableItems.length > 0 && (
            <div
              className={`min-w-0 ${
                finiteActiveItems.length > 0 ? 'mt-3 pt-2 border-t border-white/10' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => setShowRepeatable((v) => !v)}
                aria-expanded={showRepeatable}
                className="flex items-center justify-between w-full py-2 px-1 min-h-[40px] rounded-lg text-[11px] font-medium uppercase tracking-wider text-[#8492a3] hover:text-[#c7d0db] hover:bg-white/[0.03] transition min-w-0"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <ChevronRight
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                      showRepeatable ? 'rotate-90' : ''
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">Repeatable ({repeatableItems.length})</span>
                </span>
                <span className="text-[11px] font-normal normal-case tracking-normal text-[#6e7b8b] shrink-0 ml-2">
                  {showRepeatable ? 'Hide' : 'Show'}
                </span>
              </button>
              {showRepeatable && (
                <ul className="mt-1.5 space-y-1.5">{repeatableItems.map(renderItemRow)}</ul>
              )}
            </div>
          )}
        </div>
      ) : (
        <ul className="mt-2.5 space-y-1.5">{activeItems.map(renderItemRow)}</ul>
      )}

      {/* Collapsible "Later (N)" Drawer (both Accomplishment & Pleasure) */}
      {shelvedItems.length > 0 && (
        <div className="mt-3 pt-2 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={() => setShowLater((v) => !v)}
            className="w-full min-h-[38px] flex items-center justify-between text-xs font-medium text-[#9aa6b5] hover:text-[#f2f4f7] transition"
          >
            <span>Later ({shelvedItems.length})</span>
            {showLater ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>

          {showLater && (
            <ul className="mt-1 space-y-1 min-w-0">
              {shelvedItems.map((item, idx) => {
                const showDatedDivider = firstDatedLaterIndex > 0 && idx === firstDatedLaterIndex;
                if (editingId === item.id) {
                  return (
                    <React.Fragment key={item.id}>
                      {showDatedDivider && (
                        <li
                          aria-hidden="true"
                          role="separator"
                          className="border-t border-white/10 my-1.5"
                        />
                      )}
                      {renderItemRow(item)}
                    </React.Fragment>
                  );
                }
                const loggedMins = itemLoggedMinutes[item.id] ?? 0;
                const pStats = !isAcc ? pleasureItemStats[item.id] : undefined;
                const subCount = isAcc ? item.subtasks?.length ?? 0 : 0;
                const showRepTag = isAcc && Boolean(item.repeatable);
                const dateKey = getLaterDateKey(item);
                const hasReturnDate = dateKey.length > 0;
                const todayKey = getTodayKey();
                const returnDateLabel = hasReturnDate
                  ? dateKey === todayKey
                    ? 'Returns today'
                    : dateKey < todayKey
                    ? `Due back (${formatShortWeekLabel(dateKey)})`
                    : `Returns ${formatShortWeekLabel(dateKey)}`
                  : '';
                return (
                  <React.Fragment key={item.id}>
                    {showDatedDivider && (
                      <li
                        aria-hidden="true"
                        role="separator"
                        className="border-t border-white/10 my-1.5"
                      />
                    )}
                    <li
                      className="rounded-lg bg-[#12161b]/55 border border-white/[0.05] py-1.5 px-2.5 flex items-center justify-between gap-2 min-w-0"
                    >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
                        <p className="text-xs font-medium text-[#9aa6b5] truncate">{item.title}</p>
                        {isAcc && loggedMins > 0 && (
                          <span className="text-[11px] text-[#e6a082]/80 font-mono tabular-nums shrink-0">
                            {loggedMins}m
                          </span>
                        )}
                        {!isAcc && pStats && pStats.totalMinutes > 0 && (
                          <span className="text-[11px] text-[#85ab8e]/85 font-mono tabular-nums shrink-0">
                            {formatLoggedDuration(pStats.totalMinutes)}
                          </span>
                        )}
                      </div>
                      {(showRepTag || hasReturnDate || subCount > 0) && (
                        <div className="mt-1 text-[11px] text-[#6e7b8b] leading-tight flex flex-wrap items-center gap-1.5">
                          {hasReturnDate && (
                            <span
                              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium leading-none tabular-nums ${
                                isAcc
                                  ? 'bg-white/[0.05] border-white/[0.09] text-[#c7d0db]'
                                  : 'bg-[#85ab8e]/10 border-[#85ab8e]/25 text-[#9bc0a4]'
                              }`}
                            >
                              {returnDateLabel}
                            </span>
                          )}
                          {showRepTag && (
                            <span className="inline-flex items-center gap-0.5 text-[#d68563]/85">
                              <Repeat className="w-3 h-3" aria-hidden="true" />
                              <span>Repeatable</span>
                            </span>
                          )}
                          {subCount > 0 && (
                            <span>
                              {item.subtasks!.filter((s) => s.completed).length}/{subCount} sub-items
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (isAcc && item.repeatable) {
                            setShowRepeatable(true);
                          }
                          onSetShelved(item.id, false);
                        }}
                        aria-label={`Restore ${item.title} to active list`}
                        className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-medium active:scale-95 flex items-center gap-1 transition whitespace-nowrap ${
                          isAcc
                            ? 'bg-[#d68563]/16 border-[#d68563]/40 text-[#e6a082] hover:bg-[#d68563]/26'
                            : 'bg-[#85ab8e]/16 border-[#85ab8e]/40 text-[#a5c7ad] hover:bg-[#85ab8e]/26'
                        }`}
                      >
                        <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => beginEdit(item)}
                        aria-label={`Edit ${item.title}`}
                        title={isAcc ? 'Edit task or return date' : 'Edit activity or return date'}
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-[#6e7b8b] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteItem(category, item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-[#6e7b8b] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                  </React.Fragment>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Completed Finite Tasks Disclosure (Accomplishment only) */}
      {isAcc && completedItems.length > 0 && (
        <div
          className={`${
            shelvedItems.length > 0 ? 'mt-1.5 pt-1.5' : 'mt-3 pt-2'
          } border-t border-white/[0.08]`}
        >
          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            className="w-full min-h-[38px] flex items-center justify-between text-xs font-medium text-[#9aa6b5] hover:text-[#f2f4f7] transition"
          >
            <span>Completed Tasks ({completedItems.length})</span>
            {showCompleted ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>

          {showCompleted && (
            <ul className="mt-1 space-y-1">
              {completedItems.map((item) => {
                const loggedMins = itemLoggedMinutes[item.id] ?? 0;
                return (
                  <li
                    key={item.id}
                    className="rounded-lg bg-[#12161b]/50 py-1.5 px-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex items-baseline gap-2">
                      <p className="text-xs text-[#8492a3] line-through truncate">{item.title}</p>
                      {loggedMins > 0 && (
                        <span className="text-[11px] text-[#6e7b8b] font-mono tabular-nums shrink-0">
                          {loggedMins}m
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSetTaskCompleted(item.id, false)}
                        aria-label={`Restore ${item.title}`}
                        title="Restore to active list"
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-[#8492a3] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteItem('accomplishment', item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-[#8492a3] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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
  activeListTab,
  onChangeActiveListTab,
  tasks,
  pleasureItems,
  itemLoggedMinutes,
  pleasureItemStats,
  onAddItem,
  onUpdateItem,
  onSetTaskCompleted,
  onSetTaskShelved,
  onSetPleasureShelved,
  onMoveFiniteTask,
  onMovePleasureItem,
  onToggleSubtask,
  onAddSubtask,
  onRequestCompleteTask,
  onRequestMoveToLater,
  onDeleteItem,
  onStartTimer,
  onOpenManualLog,
}) => {
  const activeTaskCount = useMemo(
    () => tasks.filter((t) => !t.completed && !t.shelved).length,
    [tasks]
  );
  const activePleasureCount = useMemo(
    () => pleasureItems.filter((p) => !p.shelved).length,
    [pleasureItems]
  );

  return (
    <div className="space-y-3.5 w-full max-w-full overflow-x-hidden">
      {/* Toolbar: Mobile Segmented Toggle / Desktop Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#192028] border border-white/[0.08] lg:hidden"
          role="tablist"
          aria-label="Choose list"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeListTab === 'accomplishment'}
            onClick={() => onChangeActiveListTab('accomplishment')}
            className={`min-h-[40px] rounded-lg px-3 text-sm font-semibold transition whitespace-nowrap ${
              activeListTab === 'accomplishment'
                ? 'bg-[#d68563] text-[#12161b]'
                : 'text-[#9aa6b5] hover:text-[#f2f4f7]'
            }`}
          >
            Accomplishment ({activeTaskCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeListTab === 'pleasure'}
            onClick={() => onChangeActiveListTab('pleasure')}
            className={`min-h-[40px] rounded-lg px-3 text-sm font-semibold transition whitespace-nowrap ${
              activeListTab === 'pleasure'
                ? 'bg-[#85ab8e] text-[#12161b]'
                : 'text-[#9aa6b5] hover:text-[#f2f4f7]'
            }`}
          >
            Pleasure ({activePleasureCount})
          </button>
        </div>

        <div className="hidden lg:block">
          <h1 className="text-lg font-bold text-[#f2f4f7] leading-tight">Browse Lists</h1>
          <p className="text-xs text-[#9aa6b5] mt-0.5">
            Prioritize finite tasks with Reorder, check off sub-items, or hit play to start a timer.
          </p>
        </div>
      </div>

      {/* Desktop 2-column grid / Mobile active panel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <div className={`${activeListTab === 'accomplishment' ? 'block' : 'hidden lg:block'} min-w-0`}>
          <CategoryColumn
            category="accomplishment"
            items={tasks}
            itemLoggedMinutes={itemLoggedMinutes}
            pleasureItemStats={pleasureItemStats}
            onAddItem={onAddItem}
            onUpdateItem={onUpdateItem}
            onSetTaskCompleted={onSetTaskCompleted}
            onSetShelved={onSetTaskShelved}
            onMoveFiniteTask={onMoveFiniteTask}
            onMovePleasureItem={onMovePleasureItem}
            onToggleSubtask={onToggleSubtask}
            onAddSubtask={onAddSubtask}
            onRequestCompleteTask={onRequestCompleteTask}
            onRequestMoveToLater={onRequestMoveToLater}
            onDeleteItem={onDeleteItem}
            onStartTimer={onStartTimer}
            onOpenManualLog={onOpenManualLog}
          />
        </div>

        <div className={`${activeListTab === 'pleasure' ? 'block' : 'hidden lg:block'} min-w-0`}>
          <CategoryColumn
            category="pleasure"
            items={pleasureItems}
            itemLoggedMinutes={itemLoggedMinutes}
            pleasureItemStats={pleasureItemStats}
            onAddItem={onAddItem}
            onUpdateItem={onUpdateItem}
            onSetTaskCompleted={onSetTaskCompleted}
            onSetShelved={onSetPleasureShelved}
            onMoveFiniteTask={onMoveFiniteTask}
            onMovePleasureItem={onMovePleasureItem}
            onToggleSubtask={onToggleSubtask}
            onAddSubtask={onAddSubtask}
            onRequestCompleteTask={onRequestCompleteTask}
            onRequestMoveToLater={onRequestMoveToLater}
            onDeleteItem={onDeleteItem}
            onStartTimer={onStartTimer}
            onOpenManualLog={onOpenManualLog}
          />
        </div>
      </div>
    </div>
  );
};
