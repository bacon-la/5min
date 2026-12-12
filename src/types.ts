export type Category = 'accomplishment' | 'pleasure';
export type Difficulty = 1 | 2 | 3 | 4 | 5;
export type MoodScore = 1 | 2 | 3 | 4 | 5;

export interface ListItem {
  id: string;
  title: string;
  difficulty: Difficulty;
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
  sourceItemId?: string;
  createdAt: string;
}

export interface BackupMeta {
  lastExportAt: string | null;
  logsSinceExport: number;
}

export interface AppSettings {
  showMoodOnCalendar: boolean;
  timerSoundEnabled: boolean;
}

export interface AppData {
  version: 1;
  tasks: ListItem[];
  pleasureItems: ListItem[];
  logs: ActivityLog[];
  moods: Record<string, MoodScore>;
  backup: BackupMeta;
  settings: AppSettings;
}

export interface ActiveTimer {
  category: Category;
  title: string;
  difficulty: Difficulty;
  sourceItemId?: string;
  /** Epoch ms when the current running segment started */
  segmentStartedAtMs: number;
  /** Seconds accumulated before the current running segment */
  accumulatedSeconds: number;
  isPaused: boolean;
  fiveMinAlerted: boolean;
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

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  1: 'Minimal',
  2: 'Light',
  3: 'Moderate',
  4: 'Challenging',
  5: 'Heavy',
};
