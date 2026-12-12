import React, { useState } from 'react';
import { Clock, Edit3, Play, Plus, Trash2, X, Check } from 'lucide-react';
import { Category, DIFFICULTY_LABELS, Difficulty, ListItem } from '../types';

interface ListsViewProps {
  tasks: ListItem[];
  pleasureItems: ListItem[];
  onAddItem: (category: Category, title: string, difficulty: Difficulty) => void;
  onUpdateItem: (category: Category, id: string, updates: { title: string; difficulty: Difficulty }) => void;
  onDeleteItem: (category: Category, id: string) => void;
  onStartTimer: (input: {
    category: Category;
    title: string;
    difficulty: Difficulty;
    sourceItemId?: string;
  }) => void;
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
  onAddItem: (category: Category, title: string, difficulty: Difficulty) => void;
  onUpdateItem: (category: Category, id: string, updates: { title: string; difficulty: Difficulty }) => void;
  onDeleteItem: (category: Category, id: string) => void;
  onStartTimer: ListsViewProps['onStartTimer'];
  onOpenManualLog: ListsViewProps['onOpenManualLog'];
}

const CategoryColumn: React.FC<CategoryColumnProps> = ({
  category,
  items,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onStartTimer,
  onOpenManualLog,
}) => {
  const isAcc = category === 'accomplishment';
  const accentHex = isAcc ? '#d68563' : '#95c2a0';
  const accentTextClass = isAcc ? 'text-[#d68563]' : 'text-[#95c2a0]';

  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<Difficulty>(isAcc ? 3 : 2);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDifficulty, setEditDifficulty] = useState<Difficulty>(3);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onAddItem(category, newTitle, newDifficulty);
    setNewTitle('');
    setNewDifficulty(isAcc ? 3 : 2);
    setShowAddForm(false);
  };

  const beginEdit = (item: ListItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDifficulty(item.difficulty);
  };

  const handleEditSave = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    if (!editTitle.trim()) return;
    onUpdateItem(category, id, { title: editTitle, difficulty: editDifficulty });
    setEditingId(null);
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
              ? 'Everyday tasks rated by difficulty. No due dates or overdue pressure.'
              : 'Reusable enjoyable activities. Items stay here whenever you log them.'}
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
              placeholder={isAcc ? 'e.g., Fold laundry for 5 minutes' : 'e.g., Listen to a favorite podcast'}
              autoFocus
              maxLength={140}
              className="w-full min-h-[46px] rounded-xl bg-[#192028] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
            />
          </div>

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
      {items.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-white/[0.1] px-4 py-8 text-center">
          <p className="text-sm text-[#9aa6b5]">
            {isAcc ? 'Your Accomplishment List is empty.' : 'Your Pleasure Menu is empty.'}
          </p>
          <p className="mt-1 text-xs text-[#6e7b8b]">
            {isAcc
              ? 'Add small, approachable tasks you can start for just 5 minutes.'
              : 'Add low-effort activities that bring calm, curiosity, or enjoyment.'}
          </p>
        </div>
      ) : (
        <ul className="mt-2 divide-y divide-white/[0.07]">
          {items.map((item) => {
            const isEditing = editingId === item.id;
            if (isEditing) {
              return (
                <li key={item.id} className="py-4">
                  <form
                    onSubmit={(e) => handleEditSave(e, item.id)}
                    className="rounded-xl bg-[#12161b] border border-white/[0.1] p-3.5 space-y-3"
                  >
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      maxLength={140}
                      aria-label="Edit activity name"
                      className="w-full min-h-[44px] rounded-xl bg-[#192028] border border-white/[0.12] px-3 text-sm text-[#f2f4f7]"
                    />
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
                              selected
                                ? ''
                                : 'bg-[#192028] border-white/[0.08] text-[#c7d0db]'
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
                  <div className="min-w-0">
                    <p className="text-[15px] font-medium text-[#f2f4f7] leading-snug break-words">
                      {item.title}
                    </p>
                    <p className="mt-1 text-xs text-[#9aa6b5] tabular-nums">
                      <span className={accentTextClass}>
                        {isAcc ? 'Difficulty' : 'Effort'} {item.difficulty}/5
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{DIFFICULTY_LABELS[item.difficulty]}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-1">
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
          })}
        </ul>
      )}
    </section>
  );
};

export const ListsView: React.FC<ListsViewProps> = ({
  tasks,
  pleasureItems,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onStartTimer,
  onOpenManualLog,
}) => {
  const [mobileListTab, setMobileListTab] = useState<Category>('accomplishment');

  return (
    <div className="space-y-5">
      {/* Top toolbar: Mobile Segmented Toggle + One-Off Quick Log */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        {/* Segmented control shown on mobile/tablet (< lg); desktop shows both columns side-by-side */}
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
            Accomplishment ({tasks.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileListTab === 'pleasure'}
            onClick={() => setMobileListTab('pleasure')}
            className={`min-h-[44px] rounded-lg px-3 text-sm font-semibold transition whitespace-nowrap ${
              mobileListTab === 'pleasure'
                ? 'bg-[#95c2a0] text-[#12161b]'
                : 'text-[#9aa6b5] hover:text-[#f2f4f7]'
            }`}
          >
            Pleasure ({pleasureItems.length})
          </button>
        </div>

        <div className="hidden lg:block">
          <h1 className="text-xl font-bold text-[#f2f4f7]">Your Activation Lists</h1>
          <p className="text-xs text-[#9aa6b5] mt-0.5">
            Start a 5-minute timer or log minutes directly from either list.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenManualLog({ category: mobileListTab })}
          className="min-h-[48px] w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-[#3d88ba] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4996ca] active:scale-[0.98] transition whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Log One-Off Activity</span>
        </button>
      </div>

      {/* Desktop 2-column grid / Mobile active panel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className={mobileListTab === 'accomplishment' ? 'block' : 'hidden lg:block'}>
          <CategoryColumn
            category="accomplishment"
            items={tasks}
            onAddItem={onAddItem}
            onUpdateItem={onUpdateItem}
            onDeleteItem={onDeleteItem}
            onStartTimer={onStartTimer}
            onOpenManualLog={onOpenManualLog}
          />
        </div>

        <div className={mobileListTab === 'pleasure' ? 'block' : 'hidden lg:block'}>
          <CategoryColumn
            category="pleasure"
            items={pleasureItems}
            onAddItem={onAddItem}
            onUpdateItem={onUpdateItem}
            onDeleteItem={onDeleteItem}
            onStartTimer={onStartTimer}
            onOpenManualLog={onOpenManualLog}
          />
        </div>
      </div>
    </div>
  );
};
