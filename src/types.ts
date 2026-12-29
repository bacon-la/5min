export type Category = 'accomplishment' | 'pleasure';
export type Difficulty = 1 | 2 | 3 | 4 | 5;
export type MoodScore = 1 | 2 | 3 | 4 | 5;
export type EnergyScore = 1 | 2 | 3 | 4 | 5;

export interface SubtaskItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface ListItem {
  id: string;
  title: string;
  difficulty: Difficulty;
  /** True for repeatable items that stay on the list and are never checked off */
  repeatable?: boolean;
  /** Optional legacy single next-step note (migrated into subtasks on load) */
  nextStep?: string;
  /** Lightweight optional sub-items for finite Accomplishment tasks */
  subtasks?: SubtaskItem[];
  /** True when an Accomplishment task or Pleasure activity is muted into the collapsible "Later" drawer */
  shelved?: boolean;
  /** Optional local YYYY-MM-DD date when a shelved item automatically returns to Active (null = indefinite) */
  unshelveDate?: string | null;
  /** Custom manual sort order for active finite Accomplishment tasks and Pleasure items */
  order?: number;
  /** True when a finite Accomplishment task has been explicitly completed */
  completed?: boolean;
  completedAt?: string;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  /** Local date key in YYYY-MM-DD format */
  date: string;
  category: Category;
  title: string;
  minutes: number;
  difficulty: Difficulty;
  /** Optional session specifics shown in Daily Zoom-In */
  note?: string;
  sourceItemId?: string;
  /** True when this log recorded the completion of a finite Accomplishment task */
  isCompletion?: boolean;
  /** Optional ISO timestamp when the session started (null = explicitly untimed) */
  startedAt?: string | null;
  /** Plain-text labels of sub-items newly completed during this timed session */
  completedSubItems?: string[];
  createdAt: string;
}

export type CompletedAutoDeleteSetting = '30' | '60' | '90' | '14' | '7' | 'off';

export interface BackupMeta {
  lastExportAt: string | null;
  lastLocalBackupAt?: string | null;
  lastDriveBackupAt?: string | null;
  logsSinceExport: number;
}

export interface AppSettings {
  showMoodOnCalendar: boolean;
  timerSoundEnabled: boolean;
  completedAutoDelete: CompletedAutoDeleteSetting;
}

export interface AppData {
  version: 1;
  tasks: ListItem[];
  pleasureItems: ListItem[];
  logs: ActivityLog[];
  moods: Record<string, MoodScore>;
  energy: Record<string, EnergyScore>;
  sleepHours: Record<string, number>;
  dailyNote: Record<string, string>;
  vraylarTaken: Record<string, boolean>;
  backup: BackupMeta;
  settings: AppSettings;
}

export interface ActiveTimer {
  category: Category;
  /** Pre-tagged item title when started from a list; empty when started via Timer-First "Just Start" */
  title?: string;
  difficulty: Difficulty;
  sourceItemId?: string;
  /** ISO timestamp when this timer session first started */
  startedAt?: string;
  /** Snapshot of sub-item IDs already completed before this timer session started */
  initialCompletedSubItemIds?: string[];
  /** Epoch ms when the current running segment started */
  segmentStartedAtMs: number;
  /** Seconds accumulated before the current running segment */
  accumulatedSeconds: number;
  isPaused: boolean;
  fiveMinAlerted: boolean;
  /** Additive wall-clock fields mirrored to IndexedDB for Service Worker timer notifications */
  startedAtMs?: number | null;
  accumulatedMs?: number;
  isRunning?: boolean;
  startClockMs?: number;
  updatedAt?: number;
}

export type ActiveTab = 'home' | 'lists' | 'stats' | 'backup';

export const FIVE_MINUTE_THRESHOLD = 5;

export const MOOD_LABELS: Record<MoodScore, string> = {
  1: 'Very Low',
  2: 'Low',
  3: 'Steady',
  4: 'Good',
  5: 'Great',
};

export const ENERGY_LABELS: Record<EnergyScore, string> = {
  1: 'Drained',
  2: 'Low',
  3: 'Steady',
  4: 'Good',
  5: 'High',
};

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  1: 'Minimal',
  2: 'Light',
  3: 'Moderate',
  4: 'Challenging',
  5: 'Heavy',
};
