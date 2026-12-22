import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarDays, HardDriveDownload, ListChecks, Play, Plus } from 'lucide-react';
import { BackupBanner } from './components/BackupBanner';
import { BackupView } from './components/BackupView';
import { CalendarView } from './components/CalendarView';
import { CompleteTaskModal, TaskAfterAction } from './components/CompleteTaskModal';
import { ListsView } from './components/ListsView';
import { ManualLogModal, ManualLogPreset } from './components/ManualLogModal';
import { MoveToLaterModal } from './components/MoveToLaterModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { StatsView } from './components/StatsView';
import { TimerOverlay } from './components/TimerOverlay';
import { useAppStore } from './hooks/useAppStore';
import { ActiveTab, Category, Difficulty, FIVE_MINUTE_THRESHOLD, ListItem } from './types';
import { formatReadableDate, formatShortWeekLabel, getTodayKey } from './utils/dates';
import {
  backupJsonToGoogleDrive,
  hasDriveLinked,
  requestDriveAccessToken,
  setLastDriveBackupAt,
} from './utils/googleDrive';

const ACTIVE_LIST_TAB_KEY = 'fivemin_active_list_tab';

const NAV_ITEMS: { id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Calendar', icon: CalendarDays },
  { id: 'lists', label: 'Lists', icon: ListChecks },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'backup', label: 'Backup', icon: HardDriveDownload },
];

export default function App() {
  const {
    data,
    daySummaries,
    itemLoggedMinutes,
    pleasureItemStats,
    backupStatus,
    activeTimer,
    addListItem,
    updateListItem,
    setTaskCompleted,
    setTaskShelved,
    moveTaskToLater,
    setPleasureShelved,
    moveFiniteTask,
    movePleasureItem,
    toggleSubtask,
    addSubtask,
    moveSubtask,
    deleteListItem,
    addLog,
    deleteLog,
    setDayMood,
    setDayEnergy,
    setDaySleepHours,
    setDayNote,
    setDayVraylarTaken,
    updateSettings,
    startTimer,
    pauseTimer,
    togglePauseTimer,
    updateActiveTimer,
    cancelTimer,
    buildBackupJson,
    markBackupCompleted,
    exportJson,
    importJson,
    clearCompletedTasks,
    resurfacedNotice,
    checkDueLaterItems,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [activeListTab, setActiveListTab] = useState<Category>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_LIST_TAB_KEY);
      return saved === 'pleasure' ? 'pleasure' : 'accomplishment';
    } catch {
      return 'accomplishment';
    }
  });
  const [manualLogOpen, setManualLogOpen] = useState(false);
  const [manualLogPreset, setManualLogPreset] = useState<ManualLogPreset | null>(null);
  const [completingTask, setCompletingTask] = useState<ListItem | null>(null);
  const [deferringTask, setDeferringTask] = useState<ListItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [bannerDismissedAtCount, setBannerDismissedAtCount] = useState<number | null>(null);
  const [bannerDriveBusy, setBannerDriveBusy] = useState(false);
  const [bannerDriveError, setBannerDriveError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_LIST_TAB_KEY, activeListTab);
    } catch {
      // Ignore storage failures
    }
  }, [activeListTab]);

  const activeTimerLinkedItem = activeTimer?.sourceItemId
    ? (activeTimer.category === 'accomplishment' ? data.tasks : data.pleasureItems).find(
        (item) => item.id === activeTimer.sourceItemId
      ) ?? null
    : null;

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Run due-date resurfacing check whenever returning to the Lists tab
  useEffect(() => {
    if (activeTab === 'lists') {
      checkDueLaterItems();
    }
  }, [activeTab, checkDueLaterItems]);

  // Quiet non-blocking toast when 1+ scheduled Later tasks automatically resurface
  useEffect(() => {
    if (!resurfacedNotice || resurfacedNotice.titles.length === 0) return;
    const { titles } = resurfacedNotice;
    setToast(
      titles.length === 1
        ? `${titles[0]} returned from Later`
        : `${titles.length} tasks returned from Later`
    );
  }, [resurfacedNotice]);

  const openManualLog = (preset: ManualLogPreset) => {
    setManualLogPreset(preset);
    setManualLogOpen(true);
  };

  const handleJustStartTimer = (category: Category) => {
    startTimer({ category });
  };

  const itemDifficultyById = useMemo(() => {
    const map: Record<string, Difficulty> = {};
    for (const t of data.tasks) {
      map[t.id] = t.difficulty;
    }
    for (const p of data.pleasureItems) {
      map[p.id] = p.difficulty;
    }
    return map;
  }, [data.tasks, data.pleasureItems]);

  const handleRequestStopAndSaveTimer = (minutes: number, difficulty: Difficulty) => {
    if (!activeTimer) return;
    pauseTimer();
    openManualLog({
      category: activeTimer.category,
      title: activeTimer.title,
      sourceItemId: activeTimer.sourceItemId,
      difficulty,
      minutes,
      date: getTodayKey(),
      startedAt: activeTimer.startedAt,
      initialCompletedSubItemIds: activeTimer.initialCompletedSubItemIds ?? [],
      fromTimer: true,
    });
  };

  const handleSaveLog = (input: {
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
    isCompletion?: boolean;
    startedAt?: string;
    completedSubItems?: string[];
    fromTimer?: boolean;
  }) => {
    const prevDay = daySummaries[input.date];
    const prevEarned =
      input.category === 'accomplishment'
        ? Boolean(prevDay?.hasAccomplishmentCheck)
        : Boolean(prevDay?.hasPleasureCheck);
    const prevMins =
      input.category === 'accomplishment'
        ? prevDay?.accomplishmentMinutes ?? 0
        : prevDay?.pleasureMinutes ?? 0;

    addLog(input);
    if (input.fromTimer) {
      cancelTimer();
    }

    const newTotal = prevMins + input.minutes;
    const isTaskCompletion =
      input.isCompletion ??
      Boolean(input.markTaskComplete && input.category === 'accomplishment' && input.sourceItemId);
    const nowEarned =
      newTotal >= FIVE_MINUTE_THRESHOLD ||
      (input.category === 'accomplishment' && isTaskCompletion);
    const justEarned = !prevEarned && nowEarned;
    const label = input.category === 'accomplishment' ? 'Accomplishment' : 'Pleasure';
    const isToday = input.date === getTodayKey();
    const dateSuffix = isToday ? '' : ` on ${formatReadableDate(input.date)}`;

    const titleLabel = input.title.trim() || label;

    if (input.markTaskComplete) {
      const minsPrefix = input.minutes > 0 ? `Logged ${titleLabel} · ${input.minutes}m · ` : `${titleLabel} · `;
      setToast(
        justEarned
          ? `${minsPrefix}Completed${dateSuffix} & checkmark earned!`
          : `${minsPrefix}Completed${dateSuffix}`
      );
    } else if (input.moveTaskToLater) {
      const hasReturn =
        typeof input.unshelveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.unshelveDate);
      const laterSuffix = hasReturn
        ? `Later until ${formatShortWeekLabel(input.unshelveDate!)}`
        : 'Moved to Later';
      setToast(
        justEarned
          ? `Logged ${titleLabel} · ${input.minutes}m${dateSuffix} · ${laterSuffix} · Checkmark earned!`
          : `Logged ${titleLabel} · ${input.minutes}m${dateSuffix} · ${laterSuffix}`
      );
    } else {
      setToast(
        justEarned
          ? `Logged ${titleLabel} · ${input.minutes}m${dateSuffix} · ${label} checkmark earned!`
          : `Logged ${titleLabel} · ${input.minutes}m${dateSuffix}`
      );
    }
  };

  const handleMoveTaskToLater = (taskId: string, laterUntil: string | null) => {
    const moved = moveTaskToLater(taskId, laterUntil);
    if (!moved) return;
    setToast(
      moved.laterUntil
        ? `Moved ${moved.title} to Later until ${formatShortWeekLabel(moved.laterUntil)}`
        : `Moved ${moved.title} to Later`
    );
  };

  const handleUpdateListItem: typeof updateListItem = (category, id, updates) => {
    const prevTask =
      category === 'accomplishment' ? data.tasks.find((t) => t.id === id) : undefined;
    updateListItem(category, id, updates);
    if (category === 'accomplishment' && prevTask && !prevTask.shelved && updates.shelved === true) {
      const nextTitle = updates.title?.trim() || prevTask.title;
      const cleanDate =
        typeof updates.unshelveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(updates.unshelveDate)
          ? updates.unshelveDate
          : null;
      setToast(
        cleanDate
          ? `Moved ${nextTitle} to Later until ${formatShortWeekLabel(cleanDate)}`
          : `Moved ${nextTitle} to Later`
      );
    }
  };

  const handleConfirmCompleteTask = (input: {
    task: ListItem;
    minutes: number;
    date: string;
    note?: string;
    afterAction: TaskAfterAction;
    unshelveDate?: string | null;
  }) => {
    if (input.afterAction === 'later' && input.minutes === 0) {
      handleMoveTaskToLater(input.task.id, input.unshelveDate ?? null);
      setCompletingTask(null);
      return;
    }

    handleSaveLog({
      date: input.date,
      category: 'accomplishment',
      title: input.task.title,
      minutes: input.minutes,
      difficulty: input.task.difficulty,
      note: input.note,
      sourceItemId: input.task.id,
      markTaskComplete: input.afterAction === 'done',
      moveTaskToLater: input.afterAction === 'later',
      unshelveDate: input.afterAction === 'later' ? (input.unshelveDate ?? null) : undefined,
      isCompletion: input.afterAction === 'done',
    });
    setCompletingTask(null);
  };

  const handleDownloadBackup = () => {
    const filename = exportJson();
    setBannerDismissedAtCount(null);
    setBannerDriveError(null);
    setToast(`Backup saved as ${filename}`);
  };

  const handleBannerDriveBackup = () => {
    if (bannerDriveBusy) return;
    setBannerDriveError(null);
    setBannerDriveBusy(true);

    // Trigger GIS token request synchronously inside click handler for mobile PWA compatibility
    requestDriveAccessToken()
      .then(async (accessToken) => {
        const exportedAt = new Date().toISOString();
        const jsonString = buildBackupJson(exportedAt, 'drive');
        await backupJsonToGoogleDrive(accessToken, jsonString);
        setLastDriveBackupAt(exportedAt);
        markBackupCompleted(exportedAt, 'drive');
        setBannerDismissedAtCount(null);
        setToast('Google Drive backup updated');
      })
      .catch((err) => {
        setBannerDriveError(
          err instanceof Error ? err.message : 'Google Drive backup failed. Please try again.'
        );
      })
      .finally(() => {
        setBannerDriveBusy(false);
      });
  };

  const handleClearCompletedTasks = () => {
    const removed = clearCompletedTasks();
    if (removed > 0) {
      setToast(
        removed === 1
          ? 'Cleared 1 completed task (logs intact)'
          : `Cleared ${removed} completed tasks (logs intact)`
      );
    }
    return removed;
  };

  const showBackupBanner =
    backupStatus.needsBackup &&
    (bannerDismissedAtCount === null || backupStatus.logsSinceExport > bannerDismissedAtCount);

  return (
    <div className="min-h-dvh bg-[#12161b] text-[#f2f4f7] flex flex-col">
      {/* Top App Bar — sticky single-row header with brand + icon-only play actions & compact Quick Log */}
      <header className="sticky top-0 z-30 min-h-14 pt-[env(safe-area-inset-top,0px)] bg-[#12161b]/92 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-6xl mx-auto h-14 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="font-mono text-lg font-bold tracking-tight text-[#f2f4f7] whitespace-nowrap shrink-0 min-h-[44px] flex items-center gap-2"
          >
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt=""
              aria-hidden="true"
              className="w-7 h-7 rounded-lg shrink-0"
            />
            <span className="shrink-0 whitespace-nowrap">FiveMin</span>
          </button>

          {/* Zone 2: Desktop single-line text navigation */}
          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`min-h-[44px] px-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-[#3d88ba] text-[#f2f4f7]'
                      : 'border-transparent text-[#9aa6b5] hover:text-[#f2f4f7]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Quick start play buttons + compact Quick Log */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton variant="compact" />
            </div>
            <button
              type="button"
              onClick={() => handleJustStartTimer('accomplishment')}
              aria-label="Start Accomplishment"
              title="Start Accomplishment"
              className="w-9 h-9 rounded-lg bg-[#d68563] text-[#12161b] hover:bg-[#df9474] flex items-center justify-center shrink-0 active:scale-95 transition-transform"
            >
              <Play className="w-4 h-4 fill-current translate-x-[0.5px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleJustStartTimer('pleasure')}
              aria-label="Start Pleasure"
              title="Start Pleasure"
              className="w-9 h-9 rounded-lg bg-[#85ab8e] text-[#12161b] hover:bg-[#95ba9e] flex items-center justify-center shrink-0 active:scale-95 transition-transform"
            >
              <Play className="w-4 h-4 fill-current translate-x-[0.5px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => openManualLog({ category: 'accomplishment', date: getTodayKey() })}
              className="h-9 px-2.5 rounded-lg bg-[#3d88ba] text-xs font-semibold text-white hover:bg-[#4996ca] flex items-center gap-1 whitespace-nowrap shrink-0 active:scale-95 transition-transform"
            >
              <Plus className="w-3.5 h-3.5 shrink-0 stroke-[2.5]" aria-hidden="true" />
              <span>Quick Log</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-28 lg:pb-12">
        <OfflineIndicator />

        {showBackupBanner && (
          <BackupBanner
            logsSinceExport={backupStatus.logsSinceExport}
            daysSinceExport={backupStatus.daysSinceExport}
            dueByCount={backupStatus.dueByCount}
            dueByDays={backupStatus.dueByDays}
            lastLocalBackupAt={backupStatus.lastLocalBackupAt}
            lastDriveBackupAt={backupStatus.lastDriveBackupAt}
            driveLinked={hasDriveLinked()}
            driveUpdating={bannerDriveBusy}
            driveError={bannerDriveError}
            onUpdateDrive={handleBannerDriveBackup}
            onLinkDrive={() => {
              setBannerDriveError(null);
              setActiveTab('backup');
            }}
            onDownloadNow={handleDownloadBackup}
            onDismiss={() => setBannerDismissedAtCount(backupStatus.logsSinceExport)}
          />
        )}

        {activeTab === 'home' && (
          <CalendarView
            daySummaries={daySummaries}
            itemDifficultyById={itemDifficultyById}
            showMoodOnCalendar={data.settings.showMoodOnCalendar}
            onToggleShowMood={(next) => updateSettings({ showMoodOnCalendar: next })}
            onSetMood={setDayMood}
            onSetEnergy={setDayEnergy}
            onSetSleepHours={setDaySleepHours}
            onSetNote={setDayNote}
            onSetVraylarTaken={setDayVraylarTaken}
            onDeleteLog={deleteLog}
            onQuickLogForDate={(dateKey, defaultCategory) =>
              openManualLog({
                category: defaultCategory ?? 'accomplishment',
                date: dateKey,
              })
            }
          />
        )}

        {activeTab === 'lists' && (
          <ListsView
            activeListTab={activeListTab}
            onChangeActiveListTab={setActiveListTab}
            tasks={data.tasks}
            pleasureItems={data.pleasureItems}
            itemLoggedMinutes={itemLoggedMinutes}
            pleasureItemStats={pleasureItemStats}
            onAddItem={addListItem}
            onUpdateItem={handleUpdateListItem}
            onSetTaskCompleted={setTaskCompleted}
            onSetTaskShelved={setTaskShelved}
            onSetPleasureShelved={setPleasureShelved}
            onMoveFiniteTask={moveFiniteTask}
            onMovePleasureItem={movePleasureItem}
            onToggleSubtask={toggleSubtask}
            onAddSubtask={addSubtask}
            onRequestCompleteTask={(task) => setCompletingTask(task)}
            onRequestMoveToLater={(task) => setDeferringTask(task)}
            onDeleteItem={deleteListItem}
            onStartTimer={startTimer}
            onOpenManualLog={(preset) => openManualLog({ ...preset, date: getTodayKey() })}
          />
        )}

        {activeTab === 'stats' && (
          <StatsView
            logs={data.logs}
            moods={data.moods}
            energy={data.energy}
            sleepHours={data.sleepHours}
            daySummaries={daySummaries}
          />
        )}

        {activeTab === 'backup' && (
          <BackupView
            data={data}
            backupStatus={backupStatus}
            onBuildBackupJson={buildBackupJson}
            onMarkBackupCompleted={markBackupCompleted}
            onExportJson={handleDownloadBackup}
            onImportJson={importJson}
            onUpdateSettings={updateSettings}
            onClearCompletedTasks={handleClearCompletedTasks}
            onDriveUpdatedToast={() => setToast('Google Drive backup updated')}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar (< lg) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#192028]/95 backdrop-blur-md border-t border-white/[0.08] pb-safe"
      >
        <div className="grid grid-cols-4 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors ${
                  isActive ? 'text-[#3d88ba]' : 'text-[#8492a3] hover:text-[#d9e0e8]'
                }`}
              >
                <Icon className="w-[22px] h-[22px]" aria-hidden="true" />
                <span className="mt-1 text-[11px] font-medium tracking-tight leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Unified Post-Session & Manual Log Modal */}
      <ManualLogModal
        open={manualLogOpen}
        preset={manualLogPreset}
        tasks={data.tasks}
        pleasureItems={data.pleasureItems}
        onClose={() => setManualLogOpen(false)}
        onSaveLog={handleSaveLog}
        onStartTimerInstead={startTimer}
        onMoveTaskToLaterWithoutLogging={handleMoveTaskToLater}
      />

      {/* Finite Task Completion / Move to Later Modal */}
      <CompleteTaskModal
        open={Boolean(completingTask)}
        task={completingTask}
        loggedMinutes={completingTask ? itemLoggedMinutes[completingTask.id] ?? 0 : 0}
        onClose={() => setCompletingTask(null)}
        onConfirm={handleConfirmCompleteTask}
        onMoveWithoutLogging={handleMoveTaskToLater}
      />

      {/* Quick No-Log Move to Later Modal */}
      <MoveToLaterModal
        open={Boolean(deferringTask)}
        task={deferringTask}
        onClose={() => setDeferringTask(null)}
        onConfirm={handleMoveTaskToLater}
      />

      {/* Active Built-In 5-Minute Timer Overlay */}
      <TimerOverlay
        timer={activeTimer}
        linkedItem={activeTimerLinkedItem}
        hiddenForModal={manualLogOpen && Boolean(manualLogPreset?.fromTimer)}
        soundEnabled={data.settings.timerSoundEnabled}
        onToggleSound={() => updateSettings({ timerSoundEnabled: !data.settings.timerSoundEnabled })}
        onTogglePause={togglePauseTimer}
        onUpdateTimer={updateActiveTimer}
        onCancel={cancelTimer}
        onRequestStopAndSave={handleRequestStopAndSaveTimer}
        onToggleSubtask={toggleSubtask}
        onAddSubtask={addSubtask}
        onMoveSubtask={moveSubtask}
      />

      {/* Non-blocking Confirmation Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] rounded-xl bg-[#212a34] border border-white/[0.14] px-4 py-2.5 text-sm font-medium text-[#f2f4f7] shadow-xl text-center"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
