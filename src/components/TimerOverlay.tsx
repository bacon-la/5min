import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronRight,
  Pause,
  Play,
  Plus,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ActiveTimer,
  DIFFICULTY_LABELS,
  Difficulty,
  FIVE_MINUTE_THRESHOLD,
  ListItem,
  SubtaskItem,
} from '../types';
import { playFiveMinuteChime } from '../utils/audio';
import { formatElapsedClock } from '../utils/dates';
import { computeTimerElapsedSeconds } from '../utils/timerNotifications';

interface TimerOverlayProps {
  timer: ActiveTimer | null;
  linkedItem?: ListItem | null;
  hiddenForModal?: boolean;
  expandSignal?: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  notificationsSupported: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  notificationsEnabled: boolean;
  notificationError?: string | null;
  onToggleNotifications: () => void;
  onTogglePause: () => void;
  onUpdateTimer: (patch: Partial<ActiveTimer>) => void;
  onCancel: () => void;
  onRequestStopAndSave: (minutes: number, difficulty: Difficulty) => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onAddSubtask: (taskId: string, text: string) => void;
  onMoveSubtask: (
    taskId: string,
    subtaskId: string,
    direction: 'up' | 'down',
    visibleSubtaskIds?: string[]
  ) => void;
}

const FIVE_MIN_SECONDS = FIVE_MINUTE_THRESHOLD * 60;
const DIFFICULTIES: Difficulty[] = [1, 2, 3, 4, 5];

export const TimerOverlay: React.FC<TimerOverlayProps> = ({
  timer,
  linkedItem = null,
  hiddenForModal = false,
  expandSignal = 0,
  soundEnabled,
  onToggleSound,
  notificationsSupported,
  notificationPermission,
  notificationsEnabled,
  notificationError = null,
  onToggleNotifications,
  onTogglePause,
  onUpdateTimer,
  onCancel,
  onRequestStopAndSave,
  onToggleSubtask,
  onAddSubtask,
  onMoveSubtask,
}) => {
  const [minimized, setMinimized] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isReorderingSubtasks, setIsReorderingSubtasks] = useState(false);
  const [showEmptySubtaskInput, setShowEmptySubtaskInput] = useState(false);
  const [newSubtaskText, setNewSubtaskText] = useState('');
  const [completedThisSessionIds, setCompletedThisSessionIds] = useState<Set<string>>(
    () => new Set()
  );
  const [showPreviouslyCompleted, setShowPreviouslyCompleted] = useState(false);

  const hasActiveTimer = Boolean(timer);

  // Reset session-scoped subtask tracking when a timer starts/switches task or closes
  // (intentionally ignores Pause/Resume segmentStartedAtMs changes so mid-session check-offs persist)
  useEffect(() => {
    setCompletedThisSessionIds(new Set());
    setShowPreviouslyCompleted(false);
    setIsReorderingSubtasks(false);
    setShowEmptySubtaskInput(false);
    setNewSubtaskText('');
    if (hasActiveTimer) {
      setMinimized(false);
    }
  }, [hasActiveTimer, timer?.category, timer?.sourceItemId, timer?.title]);

  // Restore from minimized state when requested from header pill or notification tap
  useEffect(() => {
    if (expandSignal > 0 && hasActiveTimer) {
      setMinimized(false);
    }
  }, [expandSignal, hasActiveTimer]);

  // Keep elapsed display synced on timer start/pause/resume/IDB reconcile
  useEffect(() => {
    if (timer) {
      setElapsedSeconds(computeTimerElapsedSeconds(timer));
    }
  }, [
    timer?.segmentStartedAtMs,
    timer?.startedAtMs,
    timer?.accumulatedSeconds,
    timer?.accumulatedMs,
    timer?.isPaused,
    timer?.isRunning,
  ]);

  // Live tick synced to wall-clock timestamps (stays accurate if phone screen locks or tab backgrounds)
  useEffect(() => {
    if (!timer) return;
    const sync = () => {
      const secs = computeTimerElapsedSeconds(timer);
      setElapsedSeconds(secs);
      if (secs >= FIVE_MIN_SECONDS && !timer.fiveMinAlerted) {
        onUpdateTimer({ fiveMinAlerted: true });
        if (soundEnabled) {
          playFiveMinuteChime();
        }
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        sync();
      }
    };

    sync();
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', sync);

    if (timer.isPaused) {
      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
        window.removeEventListener('focus', sync);
      };
    }

    const id = window.setInterval(sync, 250);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', sync);
    };
  }, [timer, soundEnabled, onUpdateTimer]);

  if (!timer || hiddenForModal) return null;

  const isAcc = timer.category === 'accomplishment';
  const accentHex = isAcc ? '#d68563' : '#85ab8e';
  const displayTitle = linkedItem?.title?.trim()
    ? linkedItem.title
    : timer.title?.trim()
    ? timer.title
    : isAcc
    ? 'Accomplishment Session'
    : 'Pleasure Session';
  const isUntagged = !linkedItem && !timer.title?.trim();

  const reachedFiveMin = elapsedSeconds >= FIVE_MIN_SECONDS;
  const progressRatio = Math.min(1, elapsedSeconds / FIVE_MIN_SECONDS);
  const remainingToFive = Math.max(0, FIVE_MIN_SECONDS - elapsedSeconds);
  const minutesToSave = Math.max(1, Math.round(elapsedSeconds / 60));

  // Large ring math (Timer-First)
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - progressRatio);

  // Compact ring math (List-First pinned header)
  const compactRadius = 34;
  const compactCircumference = 2 * Math.PI * compactRadius;
  const compactStrokeOffset = compactCircumference * (1 - progressRatio);

  const subtasks = linkedItem?.subtasks ?? [];
  const mainSubtasks = subtasks.filter(
    (s) => !s.completed || completedThisSessionIds.has(s.id)
  );
  const previouslyCompletedSubtasks = subtasks.filter(
    (s) => s.completed && !completedThisSessionIds.has(s.id)
  );
  const mainSubtaskIds = mainSubtasks.map((s) => s.id);
  const completedSubCount = subtasks.filter((s) => s.completed).length;
  const effectiveReorderingSubtasks = isReorderingSubtasks && mainSubtasks.length >= 2;

  const handleToggleMainSubtask = (sub: SubtaskItem) => {
    if (!linkedItem) return;
    setCompletedThisSessionIds((prev) => {
      const next = new Set(prev);
      if (!sub.completed) {
        next.add(sub.id);
      } else {
        next.delete(sub.id);
      }
      return next;
    });
    onToggleSubtask(linkedItem.id, sub.id);
  };

  const handleUncheckPreviouslyCompleted = (sub: SubtaskItem) => {
    if (!linkedItem) return;
    setCompletedThisSessionIds((prev) => {
      if (!prev.has(sub.id)) return prev;
      const next = new Set(prev);
      next.delete(sub.id);
      return next;
    });
    onToggleSubtask(linkedItem.id, sub.id);
  };

  const handleAddSubtaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkedItem) return;
    const clean = newSubtaskText.trim();
    if (!clean) return;
    onAddSubtask(linkedItem.id, clean);
    setNewSubtaskText('');
  };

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

  // List-First Layout: Pinned top timer + controls, scrollable task title & live subtasks underneath
  if (linkedItem) {
    return (
      <div
        className="fixed inset-0 z-50 bg-[#12161b]/98 backdrop-blur-md flex flex-col h-dvh overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Activity timer with task subtasks"
      >
        {/* Pinned Top Section: Utility Bar + Compact Timer + Controls */}
        <div className="shrink-0 px-4 sm:px-5 pt-4 pb-3 border-b border-white/[0.08] bg-[#12161b]">
          <div className="w-full max-w-lg mx-auto space-y-3">
            {/* Top Utility Bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setMinimized(true)}
                  aria-label="Minimize timer"
                  className="min-h-[40px] px-3 rounded-xl bg-[#192028] border border-white/[0.08] text-xs font-medium text-[#c7d0db] hover:text-[#f2f4f7] flex items-center gap-1.5 transition shrink-0"
                >
                  <ChevronDown className="w-4 h-4" />
                  <span>Minimize</span>
                </button>

                <span className="font-mono text-xs font-bold truncate min-w-0" style={{ color: accentHex }}>
                  {isAcc ? 'Accomplishment Timer' : 'Pleasure Timer'}
                </span>

                <div className="flex items-center gap-1 shrink-0">
                  {notificationsSupported && (
                    <button
                      type="button"
                      onClick={onToggleNotifications}
                      aria-label={
                        notificationPermission === 'denied'
                          ? 'Timer notifications blocked in browser'
                          : notificationsEnabled && notificationPermission === 'granted'
                          ? 'Disable timer notification'
                          : 'Enable timer notification'
                      }
                      title={
                        notificationPermission === 'denied'
                          ? 'Blocked in browser'
                          : notificationsEnabled && notificationPermission === 'granted'
                          ? 'Disable timer notification'
                          : 'Enable timer notification'
                      }
                      className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition ${
                        notificationPermission === 'denied'
                          ? 'bg-[#192028] border-white/[0.06] text-[#6d7a89] opacity-60 hover:opacity-80'
                          : notificationsEnabled && notificationPermission === 'granted'
                          ? 'bg-[#3d88ba]/18 border-[#3d88ba]/45 text-[#7cc0ef] hover:text-[#f2f4f7]'
                          : 'bg-[#192028] border-white/[0.08] text-[#8492a3] hover:text-[#f2f4f7]'
                      }`}
                    >
                      {notificationsEnabled && notificationPermission === 'granted' ? (
                        <Bell className="w-4 h-4" />
                      ) : (
                        <BellOff className="w-4 h-4" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onToggleSound}
                    aria-label={soundEnabled ? 'Mute 5-minute chime' : 'Enable 5-minute chime'}
                    title={soundEnabled ? 'Mute 5-minute chime' : 'Enable 5-minute chime'}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#192028] border border-white/[0.08] text-[#c7d0db] hover:text-[#f2f4f7] transition"
                  >
                    {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-[#8492a3]" />}
                  </button>
                  <button
                    type="button"
                    onClick={onCancel}
                    aria-label="Discard timer"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#192028] border border-white/[0.08] text-[#9aa6b5] hover:text-[#f2f4f7] transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {notificationError && (
                <p
                  role="status"
                  className="text-[11px] leading-snug text-[#9aa6b5] text-right truncate min-w-0"
                  title={notificationError}
                >
                  {notificationError}
                </p>
              )}
            </div>

            {/* Compact Running Timer Display */}
            <div className="rounded-2xl bg-[#192028] border border-white/[0.08] p-3.5 space-y-3">
              <div className="flex items-center gap-4">
                {/* Compact 5-Minute Ring */}
                <div className="relative flex items-center justify-center shrink-0">
                  <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                    <circle
                      cx="40"
                      cy="40"
                      r={compactRadius}
                      fill="none"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="6"
                    />
                    <circle
                      cx="40"
                      cy="40"
                      r={compactRadius}
                      fill="none"
                      stroke={reachedFiveMin ? accentHex : '#3d88ba'}
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={compactCircumference}
                      strokeDashoffset={compactStrokeOffset}
                      style={{ transition: 'stroke-dashoffset 250ms linear, stroke 300ms ease' }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    {reachedFiveMin ? (
                      <span
                        style={{ backgroundColor: accentHex }}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-[#12161b]"
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                      </span>
                    ) : (
                      <span className="font-mono text-xs font-bold text-[#7cbce6] tabular-nums">
                        {Math.round(progressRatio * 100)}%
                      </span>
                    )}
                  </div>
                </div>

                {/* Elapsed Clock & 5-Min Goal Status */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-4xl font-bold text-[#f2f4f7] tabular-nums tracking-tight leading-none">
                      {formatElapsedClock(elapsedSeconds)}
                    </span>
                    {timer.isPaused && (
                      <span className="font-mono text-xs font-semibold text-[#e6a082]">Paused</span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-[#9aa6b5] font-mono tabular-nums">
                    {reachedFiveMin
                      ? '5:00 checkmark earned · Counting up'
                      : `${formatElapsedClock(remainingToFive)} to 5:00 checkmark`}
                  </p>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.round(progressRatio * 100)}%`,
                        backgroundColor: reachedFiveMin ? accentHex : '#3d88ba',
                        transition: 'width 250ms linear, background-color 300ms ease',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Pinned Pause/Resume & Stop & Save Controls */}
              <div className="grid grid-cols-12 gap-2.5">
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="col-span-5 min-h-[46px] flex items-center justify-center gap-1.5 rounded-xl bg-[#12161b] border border-white/[0.12] text-sm font-semibold text-[#f2f4f7] hover:bg-[#212a34] active:scale-[0.98] transition"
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
                  className="col-span-7 min-h-[46px] flex items-center justify-center gap-1.5 rounded-xl bg-[#3d88ba] text-sm font-semibold text-white hover:bg-[#4996ca] active:scale-[0.98] transition whitespace-nowrap"
                >
                  <Square className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  <span>Stop &amp; Save ({minutesToSave}m)</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable Task Title, Live Subtasks Checklist & Optional Difficulty */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 pb-safe">
          <div className="w-full max-w-lg mx-auto space-y-5">
            {/* Active Task Title */}
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#f2f4f7] leading-snug break-words">
                {displayTitle}
              </h2>
              {subtasks.length > 0 && (
                <p className="mt-1 text-xs text-[#8492a3] font-mono tabular-nums">
                  {completedSubCount}/{subtasks.length} sub-items checked
                </p>
              )}
            </div>

            {/* Live Subtasks Section */}
            <section aria-label="Task sub-items" className="space-y-2.5">
              {subtasks.length === 0 ? (
                showEmptySubtaskInput ? (
                  <form onSubmit={handleAddSubtaskSubmit} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newSubtaskText}
                      onChange={(e) => setNewSubtaskText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setShowEmptySubtaskInput(false);
                          setNewSubtaskText('');
                        }
                      }}
                      placeholder="Add a sub-item..."
                      autoFocus
                      maxLength={140}
                      aria-label="Add sub-item"
                      className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-[#192028] border border-white/[0.12] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
                    />
                    <button
                      type="submit"
                      disabled={!newSubtaskText.trim()}
                      style={{ backgroundColor: accentHex, color: '#12161b' }}
                      className="min-h-[44px] px-3.5 rounded-xl text-sm font-semibold disabled:opacity-40 transition shrink-0"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowEmptySubtaskInput(false);
                        setNewSubtaskText('');
                      }}
                      aria-label="Cancel adding sub-item"
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#192028] border border-white/[0.08] text-[#9aa6b5] hover:text-[#f2f4f7] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowEmptySubtaskInput(true)}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#192028] border border-white/[0.08] text-xs font-medium text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-[#212a34] inline-flex items-center gap-1.5 transition"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add sub-item</span>
                  </button>
                )
              ) : (
                <>
                  {/* Subtasks Header with Reorder / Done toggle */}
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[#8492a3]">
                      Sub-items
                    </span>
                    {mainSubtasks.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => setIsReorderingSubtasks((v) => !v)}
                        aria-pressed={effectiveReorderingSubtasks}
                        style={
                          effectiveReorderingSubtasks
                            ? { backgroundColor: accentHex, color: '#12161b' }
                            : undefined
                        }
                        className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                          effectiveReorderingSubtasks
                            ? 'hover:brightness-105'
                            : 'bg-white/[0.06] text-[#9aa6b5] hover:bg-white/[0.1] hover:text-[#f2f4f7]'
                        }`}
                      >
                        {effectiveReorderingSubtasks ? 'Done' : 'Reorder'}
                      </button>
                    )}
                  </div>

                  {/* Main Checklist Items (incomplete + checked off during this session) */}
                  {mainSubtasks.length > 0 && (
                    <ul className="space-y-1.5">
                      {mainSubtasks.map((sub, idx) => (
                        <li
                          key={sub.id}
                          className="rounded-xl bg-[#192028] border border-white/[0.07] px-3 py-2 flex items-center gap-2.5"
                        >
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={sub.completed}
                            onClick={() => handleToggleMainSubtask(sub)}
                            className="flex-1 min-w-0 min-h-[36px] flex items-center gap-3 text-left group"
                          >
                            <span
                              aria-hidden="true"
                              style={
                                sub.completed
                                  ? { backgroundColor: accentHex, borderColor: accentHex, color: '#12161b' }
                                  : { borderColor: `${accentHex}99` }
                              }
                              className="h-5 w-5 shrink-0 rounded-md border-[1.5px] flex items-center justify-center transition"
                            >
                              {sub.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </span>
                            <span
                              className={`text-sm leading-snug break-words transition ${
                                sub.completed
                                  ? 'line-through text-[#6e7b8b]'
                                  : 'text-[#f2f4f7] group-hover:text-white'
                              }`}
                            >
                              {sub.text}
                            </span>
                          </button>

                          {effectiveReorderingSubtasks && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={idx <= 0}
                                onClick={() =>
                                  onMoveSubtask(linkedItem.id, sub.id, 'up', mainSubtaskIds)
                                }
                                aria-label={`Move ${sub.text} up`}
                                title="Move up"
                                className="h-8 w-8 flex items-center justify-center rounded-lg bg-[#12161b] border border-white/[0.1] text-[#d9e0e8] hover:bg-[#212a34] active:scale-95 disabled:opacity-25 disabled:cursor-not-allowed transition shrink-0"
                              >
                                <ArrowUp className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={idx >= mainSubtasks.length - 1}
                                onClick={() =>
                                  onMoveSubtask(linkedItem.id, sub.id, 'down', mainSubtaskIds)
                                }
                                aria-label={`Move ${sub.text} down`}
                                title="Move down"
                                className="h-8 w-8 flex items-center justify-center rounded-lg bg-[#12161b] border border-white/[0.1] text-[#d9e0e8] hover:bg-[#212a34] active:scale-95 disabled:opacity-25 disabled:cursor-not-allowed transition shrink-0"
                              >
                                <ArrowDown className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Compact Inline "+ Add sub-item" Input */}
                  <form onSubmit={handleAddSubtaskSubmit} className="flex items-center gap-2 pt-0.5">
                    <input
                      type="text"
                      value={newSubtaskText}
                      onChange={(e) => setNewSubtaskText(e.target.value)}
                      placeholder="+ Add sub-item..."
                      maxLength={140}
                      aria-label="Add sub-item"
                      className="flex-1 min-w-0 min-h-[42px] rounded-xl bg-[#192028] border border-white/[0.1] px-3.5 text-sm text-[#f2f4f7] placeholder:text-[#6e7b8b]"
                    />
                    <button
                      type="submit"
                      disabled={!newSubtaskText.trim()}
                      style={
                        newSubtaskText.trim()
                          ? { backgroundColor: accentHex, borderColor: accentHex, color: '#12161b' }
                          : undefined
                      }
                      aria-label="Add sub-item"
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1 transition shrink-0 ${
                        newSubtaskText.trim()
                          ? 'hover:brightness-105'
                          : 'bg-[#192028] border-white/[0.08] text-[#6e7b8b] cursor-not-allowed'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  </form>

                  {/* Collapsible Previously Completed Subtasks Drawer */}
                  {previouslyCompletedSubtasks.length > 0 && (
                    <div className="pt-2 border-t border-white/[0.07]">
                      <button
                        type="button"
                        onClick={() => setShowPreviouslyCompleted((v) => !v)}
                        aria-expanded={showPreviouslyCompleted}
                        className="w-full min-h-[36px] px-0.5 flex items-center justify-between text-xs font-medium text-[#8492a3] hover:text-[#f2f4f7] transition"
                      >
                        <span>Completed ({previouslyCompletedSubtasks.length})</span>
                        {showPreviouslyCompleted ? (
                          <ChevronDown className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>

                      {showPreviouslyCompleted && (
                        <ul className="mt-1.5 space-y-1">
                          {previouslyCompletedSubtasks.map((sub) => (
                            <li
                              key={sub.id}
                              className="rounded-xl bg-[#192028]/60 border border-white/[0.05] px-3 py-1.5"
                            >
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={true}
                                onClick={() => handleUncheckPreviouslyCompleted(sub)}
                                className="w-full min-h-[32px] flex items-center gap-2.5 text-left group"
                              >
                                <span
                                  aria-hidden="true"
                                  style={{
                                    backgroundColor: `${accentHex}cc`,
                                    borderColor: `${accentHex}cc`,
                                    color: '#12161b',
                                  }}
                                  className="h-4 w-4 shrink-0 rounded-[5px] border flex items-center justify-center transition"
                                >
                                  <Check className="w-3 h-3 stroke-[3]" />
                                </span>
                                <span className="text-xs leading-snug break-words line-through text-[#6e7b8b] group-hover:text-[#9aa6b5] transition">
                                  {sub.text}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Difficulty Adjustment (compact, tucked at bottom of scroll area) */}
            <div className="pt-3 border-t border-white/[0.07]">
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
                      className={`min-h-[40px] rounded-xl border font-mono text-sm font-semibold tabular-nums transition ${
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
        </div>
      </div>
    );
  }

  // Timer-First Layout (clean timer-only view with no subtask section)
  return (
    <div
      className="fixed inset-0 z-50 bg-[#12161b]/95 backdrop-blur-md flex flex-col justify-between overflow-y-auto px-5 py-5 pb-safe"
      role="dialog"
      aria-modal="true"
      aria-label="Activity timer"
    >
      {/* Top Bar */}
      <div className="w-full max-w-lg mx-auto space-y-1">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            aria-label="Minimize timer"
            className="min-h-[44px] px-3 rounded-xl bg-[#192028] border border-white/[0.08] text-xs font-medium text-[#c7d0db] hover:text-[#f2f4f7] flex items-center gap-1.5 transition shrink-0"
          >
            <ChevronDown className="w-4 h-4" />
            <span>Minimize</span>
          </button>

          <span className="font-mono text-xs font-bold truncate min-w-0" style={{ color: accentHex }}>
            {isAcc ? 'Accomplishment Timer' : 'Pleasure Timer'}
          </span>

          <div className="flex items-center gap-1 shrink-0">
            {notificationsSupported && (
              <button
                type="button"
                onClick={onToggleNotifications}
                aria-label={
                  notificationPermission === 'denied'
                    ? 'Timer notifications blocked in browser'
                    : notificationsEnabled && notificationPermission === 'granted'
                    ? 'Disable timer notification'
                    : 'Enable timer notification'
                }
                title={
                  notificationPermission === 'denied'
                    ? 'Blocked in browser'
                    : notificationsEnabled && notificationPermission === 'granted'
                    ? 'Disable timer notification'
                    : 'Enable timer notification'
                }
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition ${
                  notificationPermission === 'denied'
                    ? 'bg-[#192028] border-white/[0.06] text-[#6d7a89] opacity-60 hover:opacity-80'
                    : notificationsEnabled && notificationPermission === 'granted'
                    ? 'bg-[#3d88ba]/18 border-[#3d88ba]/45 text-[#7cc0ef] hover:text-[#f2f4f7]'
                    : 'bg-[#192028] border-white/[0.08] text-[#8492a3] hover:text-[#f2f4f7]'
                }`}
              >
                {notificationsEnabled && notificationPermission === 'granted' ? (
                  <Bell className="w-4 h-4" />
                ) : (
                  <BellOff className="w-4 h-4" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute 5-minute chime' : 'Enable 5-minute chime'}
              title={soundEnabled ? 'Mute 5-minute chime' : 'Enable 5-minute chime'}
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
        {notificationError && (
          <p
            role="status"
            className="text-[11px] leading-snug text-[#9aa6b5] text-right truncate min-w-0"
            title={notificationError}
          >
            {notificationError}
          </p>
        )}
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
