import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  Loader2,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { AppData, CompletedAutoDeleteSetting } from '../types';
import { playFiveMinuteChime } from '../utils/audio';
import {
  backupJsonToGoogleDrive,
  disconnectGoogleDrive,
  downloadDriveBackupFile,
  DriveBackupFileMeta,
  findDriveBackupFile,
  getDriveConnectionStatus,
  getLastDriveBackupAt,
  isGoogleDriveConfigured,
  requestDriveAccessToken,
  setLastDriveBackupAt,
} from '../utils/googleDrive';
import { PWAInstallButton } from './PWAInstallButton';

const WEEKDAY_ARRIVAL_STORAGE_KEY = 'fivemin_weekday_arrival';
const DEFAULT_WEEKDAY_ARRIVAL = '14:30';

interface BackupViewProps {
  data: AppData;
  backupStatus: {
    lastExportAt: string | null;
    lastLocalBackupAt: string | null;
    lastDriveBackupAt: string | null;
    logsSinceExport: number;
    daysSinceExport: number | null;
    needsBackup: boolean;
  };
  onBuildBackupJson: (exportedAt?: string, source?: 'local' | 'drive') => string;
  onMarkBackupCompleted: (exportedAt?: string, source?: 'local' | 'drive') => void;
  onExportJson: () => void;
  onImportJson: (
    jsonText: string,
    mode: 'replace' | 'merge'
  ) => { ok: true; summary: string } | { ok: false; error: string };
  onUpdateSettings: (patch: Partial<AppData['settings']>) => void;
  onClearCompletedTasks: () => number;
  onDriveUpdatedToast?: () => void;
}

function formatCompactTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Never';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDriveFullTimestamp(iso?: string): string {
  if (!iso) return 'Unknown time';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function loadWeekdayArrival(): string {
  try {
    const raw = localStorage.getItem(WEEKDAY_ARRIVAL_STORAGE_KEY);
    if (raw && /^\d{2}:\d{2}$/.test(raw)) return raw;
  } catch {
    // Ignore storage read failure
  }
  return DEFAULT_WEEKDAY_ARRIVAL;
}

const AUTO_DELETE_OPTIONS: { value: CompletedAutoDeleteSetting; label: string }[] = [
  { value: '30', label: 'After 30 days' },
  { value: '60', label: 'After 60 days' },
  { value: '90', label: 'After 90 days' },
  { value: '14', label: 'After 14 days' },
  { value: '7', label: 'After 7 days' },
  { value: 'off', label: 'Off (keep all)' },
];

export const BackupView: React.FC<BackupViewProps> = ({
  data,
  backupStatus,
  onBuildBackupJson,
  onMarkBackupCompleted,
  onExportJson,
  onImportJson,
  onUpdateSettings,
  onClearCompletedTasks,
  onDriveUpdatedToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importFeedback, setImportFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const [driveBusy, setDriveBusy] = useState<'backup' | 'check-restore' | 'apply-restore' | null>(
    null
  );
  const [driveStatus, setDriveStatus] = useState(() => getDriveConnectionStatus());
  const [lastDriveBackup, setLastDriveBackup] = useState<string | null>(
    () => backupStatus.lastDriveBackupAt ?? getLastDriveBackupAt()
  );
  const [driveFeedback, setDriveFeedback] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [pendingRestoreFile, setPendingRestoreFile] = useState<DriveBackupFileMeta | null>(null);

  const [weekdayArrival, setWeekdayArrival] = useState<string>(loadWeekdayArrival);
  const [confirmClearCompleted, setConfirmClearCompleted] = useState(false);

  const driveConfigured = isGoogleDriveConfigured();
  const effectiveLastDrive = backupStatus.lastDriveBackupAt ?? lastDriveBackup;
  const completedTaskCount = useMemo(
    () => data.tasks.filter((t) => t.completed && !t.repeatable).length,
    [data.tasks]
  );

  const refreshDriveStatus = () => {
    setDriveStatus(getDriveConnectionStatus());
  };

  const handleDriveBackup = () => {
    if (driveBusy) return;
    setDriveFeedback(null);
    setPendingRestoreFile(null);
    setDriveBusy('backup');

    // Trigger GIS token request synchronously inside click handler for mobile PWA compatibility
    requestDriveAccessToken()
      .then(async (accessToken) => {
        const exportedAt = new Date().toISOString();
        const jsonString = onBuildBackupJson(exportedAt, 'drive');
        const { created } = await backupJsonToGoogleDrive(accessToken, jsonString);
        setLastDriveBackupAt(exportedAt);
        setLastDriveBackup(exportedAt);
        onMarkBackupCompleted(exportedAt, 'drive');
        refreshDriveStatus();
        onDriveUpdatedToast?.();
        setDriveFeedback({
          kind: 'success',
          text: created
            ? 'Created fivemin-backup.json in Google Drive.'
            : 'Updated fivemin-backup.json in Google Drive.',
        });
      })
      .catch((err) => {
        refreshDriveStatus();
        setDriveFeedback({
          kind: 'error',
          text:
            err instanceof Error ? err.message : 'Google Drive backup failed. Please try again.',
        });
      })
      .finally(() => {
        setDriveBusy(null);
      });
  };

  const handleDriveRestoreStart = () => {
    if (driveBusy) return;
    setDriveFeedback(null);
    setPendingRestoreFile(null);
    setDriveBusy('check-restore');

    // Trigger GIS token request synchronously inside click handler for mobile PWA compatibility
    requestDriveAccessToken()
      .then(async (accessToken) => {
        refreshDriveStatus();
        const found = await findDriveBackupFile(accessToken);
        if (!found) {
          setDriveFeedback({
            kind: 'info',
            text: 'No backup file found in Google Drive.',
          });
          return;
        }
        setPendingRestoreFile(found);
      })
      .catch((err) => {
        refreshDriveStatus();
        setDriveFeedback({
          kind: 'error',
          text:
            err instanceof Error ? err.message : 'Could not check Google Drive for backups.',
        });
      })
      .finally(() => {
        setDriveBusy(null);
      });
  };

  const handleConfirmDriveRestore = () => {
    if (driveBusy || !pendingRestoreFile) return;
    const targetFile = pendingRestoreFile;
    setDriveFeedback(null);
    setDriveBusy('apply-restore');

    // Trigger synchronously inside click handler in case token needs refresh
    requestDriveAccessToken()
      .then(async (accessToken) => {
        const jsonText = await downloadDriveBackupFile(accessToken, targetFile.id);
        const result = onImportJson(jsonText, 'replace');
        refreshDriveStatus();
        if (result.ok) {
          setPendingRestoreFile(null);
          setDriveFeedback({
            kind: 'success',
            text: `Restored from Drive. ${result.summary}`,
          });
        } else {
          setDriveFeedback({
            kind: 'error',
            text: result.error,
          });
        }
      })
      .catch((err) => {
        refreshDriveStatus();
        setDriveFeedback({
          kind: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Failed to restore backup from Google Drive.',
        });
      })
      .finally(() => {
        setDriveBusy(null);
      });
  };

  const handleDisconnectDrive = () => {
    disconnectGoogleDrive();
    setLastDriveBackup(null);
    setPendingRestoreFile(null);
    setDriveStatus('not_linked');
    setDriveFeedback({
      kind: 'info',
      text: 'Google Drive unlinked in this browser. Your Drive file was not deleted.',
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = onImportJson(text, importMode);
      if (result.ok) {
        setImportFeedback({ kind: 'success', text: result.summary });
      } else {
        setImportFeedback({ kind: 'error', text: result.error });
      }
    } catch {
      setImportFeedback({ kind: 'error', text: 'Failed to read the selected file.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleWeekdayArrivalChange = (val: string) => {
    setWeekdayArrival(val);
    if (/^\d{2}:\d{2}$/.test(val)) {
      try {
        localStorage.setItem(WEEKDAY_ARRIVAL_STORAGE_KEY, val);
      } catch {
        // Ignore storage write errors
      }
    }
  };

  const handleConfirmClearCompleted = () => {
    onClearCompletedTasks();
    setConfirmClearCompleted(false);
  };

  const statusPill =
    driveStatus === 'connected'
      ? {
          label: 'Connected',
          cls: 'bg-[#85ab8e]/14 border-[#85ab8e]/35 text-[#9bc0a4]',
        }
      : driveStatus === 'expired'
      ? {
          label: 'Token expired',
          cls: 'bg-[#d68563]/14 border-[#d68563]/35 text-[#e6a082]',
        }
      : {
          label: 'Not linked',
          cls: 'bg-white/[0.04] border-white/[0.1] text-[#8492a3]',
        };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:gap-4 items-start w-full max-w-full overflow-x-hidden min-w-0">
      {/* Left column: Cloud Backup + Local Backup */}
      <div className="lg:col-span-7 space-y-2.5 min-w-0">
        {/* Cloud Backup (Google Drive) Card */}
        <section
          aria-label="Google Drive Backup"
          className="rounded-xl bg-[#192028] border border-white/[0.08] p-3 min-w-0 overflow-x-hidden"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#3d88ba]/18 text-[#7cbce6]">
                <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              <h1 className="text-sm font-bold text-[#f2f4f7] truncate">Google Drive Backup</h1>
            </div>
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-semibold leading-none whitespace-nowrap shrink-0 ${statusPill.cls}`}
            >
              {statusPill.label}
            </span>
          </div>

          <p className="mt-1.5 text-[11px] text-[#8492a3] tabular-nums truncate">
            Last backup: {formatCompactTimestamp(effectiveLastDrive)}
            <span className="text-[#6e7b8b]"> · fivemin-backup.json</span>
          </p>

          {!driveConfigured && (
            <p
              role="status"
              className="mt-2 rounded-lg border border-[#d68563]/40 bg-[#d68563]/12 px-2.5 py-1.5 text-[11px] text-[#f0baa3] leading-snug"
            >
              Google Drive sync unavailable (no Google OAuth Client ID configured).
            </p>
          )}

          <div className="grid grid-cols-2 gap-2 mt-2.5 min-w-0">
            <button
              type="button"
              onClick={handleDriveBackup}
              disabled={!driveConfigured || driveBusy !== null}
              className="h-9 w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#3d88ba] px-3 text-xs font-semibold text-white hover:bg-[#4996ca] disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] transition whitespace-nowrap min-w-0"
            >
              {driveBusy === 'backup' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                  <span className="truncate">Updating...</span>
                </>
              ) : (
                <>
                  <CloudUpload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {driveStatus === 'not_linked' ? 'Link & Back Up' : 'Update Backup'}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDriveRestoreStart}
              disabled={!driveConfigured || driveBusy !== null}
              className="h-9 w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#12161b] border border-white/[0.14] px-3 text-xs font-semibold text-[#f2f4f7] hover:bg-[#212a34] disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] transition whitespace-nowrap min-w-0"
            >
              {driveBusy === 'check-restore' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#9aa6b5] shrink-0" aria-hidden="true" />
                  <span className="truncate">Checking...</span>
                </>
              ) : (
                <>
                  <CloudDownload className="w-3.5 h-3.5 text-[#9aa6b5] shrink-0" aria-hidden="true" />
                  <span className="truncate">Restore</span>
                </>
              )}
            </button>
          </div>

          {driveStatus !== 'not_linked' && (
            <div className="mt-1.5 flex items-center justify-end gap-3">
              {driveStatus === 'expired' && (
                <button
                  type="button"
                  onClick={handleDriveBackup}
                  disabled={driveBusy !== null}
                  className="text-[11px] font-medium text-[#7cbce6] hover:text-[#a9d2ee] transition"
                >
                  Reconnect
                </button>
              )}
              <button
                type="button"
                onClick={handleDisconnectDrive}
                disabled={driveBusy !== null}
                className="text-[11px] font-medium text-[#8492a3] hover:text-[#f2f4f7] transition"
              >
                Disconnect
              </button>
            </div>
          )}

          {pendingRestoreFile && (
            <div
              role="dialog"
              aria-label="Confirm restore from Google Drive"
              className="mt-2.5 rounded-lg border border-[#d68563]/45 bg-[#12161b] p-3 space-y-2.5"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-[#d68563] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#f2f4f7]">
                    Replace local data with Drive backup?
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#9aa6b5] leading-snug break-words">
                    <span className="font-mono text-[#d9e0e8]">{pendingRestoreFile.name}</span> ·{' '}
                    {formatDriveFullTimestamp(pendingRestoreFile.modifiedTime)}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingRestoreFile(null)}
                  disabled={driveBusy === 'apply-restore'}
                  className="h-8 px-3 rounded-lg bg-[#192028] border border-white/[0.1] text-xs font-semibold text-[#c7d0db] hover:text-[#f2f4f7] disabled:opacity-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDriveRestore}
                  disabled={driveBusy === 'apply-restore'}
                  className="h-8 px-3 rounded-lg bg-[#d68563] text-xs font-semibold text-[#12161b] hover:bg-[#df9474] disabled:opacity-50 inline-flex items-center gap-1.5 transition"
                >
                  {driveBusy === 'apply-restore' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                      <span>Restoring...</span>
                    </>
                  ) : (
                    <span>Replace Local Data</span>
                  )}
                </button>
              </div>
            </div>
          )}

          {driveFeedback && (
            <div
              role={driveFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`mt-2 rounded-lg border px-2.5 py-2 text-[11px] leading-snug break-words ${
                driveFeedback.kind === 'success'
                  ? 'bg-[#85ab8e]/12 border-[#85ab8e]/40 text-[#bfd9c5]'
                  : driveFeedback.kind === 'error'
                  ? 'bg-[#d68563]/14 border-[#d68563]/45 text-[#f0baa3]'
                  : 'bg-[#3d88ba]/12 border-[#3d88ba]/35 text-[#a9d2ee]'
              }`}
            >
              {driveFeedback.text}
            </div>
          )}
        </section>

        {/* Local Backup Card */}
        <section
          aria-label="Local JSON Backup"
          className="rounded-xl bg-[#192028] border border-white/[0.08] p-3 min-w-0 overflow-x-hidden"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <h2 className="text-sm font-bold text-[#f2f4f7] truncate">Local JSON</h2>
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#12161b] border border-white/[0.08] shrink-0"
              role="group"
              aria-label="Import mode"
            >
              <button
                type="button"
                onClick={() => setImportMode('merge')}
                className={`h-6 px-2 rounded-md text-[11px] font-semibold transition ${
                  importMode === 'merge' ? 'bg-[#3d88ba] text-white' : 'text-[#8492a3] hover:text-[#f2f4f7]'
                }`}
              >
                Merge
              </button>
              <button
                type="button"
                onClick={() => setImportMode('replace')}
                className={`h-6 px-2 rounded-md text-[11px] font-semibold transition ${
                  importMode === 'replace'
                    ? 'bg-[#d68563] text-[#12161b]'
                    : 'text-[#8492a3] hover:text-[#f2f4f7]'
                }`}
              >
                Replace
              </button>
            </div>
          </div>

          <p className="mt-1.5 text-[11px] text-[#8492a3] tabular-nums truncate">
            Last export: {formatCompactTimestamp(backupStatus.lastLocalBackupAt)} · {data.logs.length} logs
            {backupStatus.logsSinceExport > 0 ? ` (${backupStatus.logsSinceExport} unsaved)` : ''}
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Choose JSON backup file"
          />

          <div className="grid grid-cols-2 gap-2 mt-2.5 min-w-0">
            <button
              type="button"
              onClick={onExportJson}
              className="h-9 w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#3d88ba] px-3 text-xs font-semibold text-white hover:bg-[#4996ca] active:scale-[0.98] transition whitespace-nowrap min-w-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Export JSON</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-9 w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#12161b] border border-white/[0.14] px-3 text-xs font-semibold text-[#f2f4f7] hover:bg-[#212a34] active:scale-[0.98] transition whitespace-nowrap min-w-0"
            >
              <Upload className="w-3.5 h-3.5 text-[#9aa6b5] shrink-0" aria-hidden="true" />
              <span className="truncate">Import JSON</span>
            </button>
          </div>

          {importFeedback && (
            <div
              role="status"
              className={`mt-2 rounded-lg border px-2.5 py-2 text-[11px] leading-snug break-words ${
                importFeedback.kind === 'success'
                  ? 'bg-[#85ab8e]/12 border-[#85ab8e]/40 text-[#bfd9c5]'
                  : 'bg-[#d68563]/14 border-[#d68563]/45 text-[#f0baa3]'
              }`}
            >
              {importFeedback.text}
            </div>
          )}
        </section>
      </div>

      {/* Right column: Compact Settings Card */}
      <div className="lg:col-span-5 space-y-2.5 min-w-0">
        <section
          aria-label="Settings"
          className="rounded-xl bg-[#192028] border border-white/[0.08] p-3 min-w-0 overflow-x-hidden"
        >
          <h2 className="text-sm font-bold text-[#f2f4f7] mb-1">Settings</h2>

          <div className="divide-y divide-white/10">
            {/* Show mood on calendar */}
            <div className="py-2.5 flex items-center justify-between gap-3 min-w-0">
              <span className="text-xs font-medium text-[#f2f4f7] truncate">
                Show mood on calendar
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={data.settings.showMoodOnCalendar}
                onClick={() =>
                  onUpdateSettings({ showMoodOnCalendar: !data.settings.showMoodOnCalendar })
                }
                className={`h-8 min-w-[48px] px-2.5 rounded-lg border text-xs font-semibold transition shrink-0 ${
                  data.settings.showMoodOnCalendar
                    ? 'bg-[#3d88ba] border-[#3d88ba] text-white'
                    : 'bg-[#12161b] border-white/[0.1] text-[#9aa6b5]'
                }`}
              >
                {data.settings.showMoodOnCalendar ? 'On' : 'Off'}
              </button>
            </div>

            {/* 5-minute audio chime */}
            <div className="py-2.5 flex items-center justify-between gap-2 min-w-0">
              <span className="text-xs font-medium text-[#f2f4f7] truncate">
                5-minute audio chime
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={playFiveMinuteChime}
                  aria-label="Preview 5-minute chime"
                  title="Preview chime"
                  className="h-8 w-8 flex items-center justify-center rounded-lg bg-[#12161b] border border-white/[0.1] text-[#9aa6b5] hover:text-[#f2f4f7] hover:bg-[#212a34] transition"
                >
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={data.settings.timerSoundEnabled}
                  onClick={() =>
                    onUpdateSettings({ timerSoundEnabled: !data.settings.timerSoundEnabled })
                  }
                  className={`h-8 min-w-[48px] px-2.5 rounded-lg border text-xs font-semibold transition shrink-0 ${
                    data.settings.timerSoundEnabled
                      ? 'bg-[#3d88ba] border-[#3d88ba] text-white'
                      : 'bg-[#12161b] border-white/[0.1] text-[#9aa6b5]'
                  }`}
                >
                  {data.settings.timerSoundEnabled ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            {/* Weekday Home arrival time */}
            <div className="py-2.5 flex items-center justify-between gap-3 min-w-0">
              <label
                htmlFor="settings-weekday-arrival"
                className="text-xs font-medium text-[#f2f4f7] truncate"
              >
                Weekday Home time
              </label>
              <input
                id="settings-weekday-arrival"
                type="time"
                value={weekdayArrival}
                onChange={(e) => handleWeekdayArrivalChange(e.target.value)}
                className="h-8 rounded-lg bg-[#12161b] border border-white/[0.12] px-2 text-xs font-mono text-[#f2f4f7] tabular-nums [color-scheme:dark] shrink-0"
              />
            </div>

            {/* Auto-delete completed tasks */}
            <div className="pt-2.5 pb-1 space-y-1.5 min-w-0">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <label
                  htmlFor="settings-completed-auto-delete"
                  className="text-xs font-medium text-[#f2f4f7] truncate"
                >
                  Auto-delete completed
                </label>
                <select
                  id="settings-completed-auto-delete"
                  value={data.settings.completedAutoDelete}
                  onChange={(e) =>
                    onUpdateSettings({
                      completedAutoDelete: e.target.value as CompletedAutoDeleteSetting,
                    })
                  }
                  className="h-8 rounded-lg bg-[#12161b] border border-white/[0.12] px-2 text-xs font-medium text-[#f2f4f7] [color-scheme:dark] shrink-0"
                >
                  {AUTO_DELETE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <p className="text-[11px] text-slate-400 leading-snug">
                Removes tasks from Completed Tasks only. Past logs and reports stay intact.
              </p>

              {completedTaskCount > 0 && (
                <div className="pt-1 flex items-center justify-end gap-1.5">
                  {confirmClearCompleted ? (
                    <>
                      <span className="text-[11px] text-[#9aa6b5] mr-auto">
                        Clear {completedTaskCount} completed{' '}
                        {completedTaskCount === 1 ? 'task' : 'tasks'}?
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmClearCompleted(false)}
                        className="h-7 px-2.5 rounded-lg bg-[#12161b] border border-white/[0.1] text-[11px] font-semibold text-[#c7d0db] hover:text-[#f2f4f7] transition"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmClearCompleted}
                        className="h-7 px-2.5 rounded-lg bg-[#d68563] text-[11px] font-semibold text-[#12161b] hover:bg-[#df9474] transition"
                      >
                        Confirm
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearCompleted(true)}
                      className="h-7 px-2.5 rounded-lg bg-[#12161b] border border-white/[0.1] text-[11px] font-semibold text-[#c7d0db] hover:bg-[#212a34] hover:text-[#f2f4f7] inline-flex items-center gap-1 transition"
                    >
                      <Trash2 className="w-3 h-3 text-[#9aa6b5]" aria-hidden="true" />
                      <span>Clear now ({completedTaskCount})</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Compact Offline App install bar */}
        <section
          aria-label="Offline App"
          className="rounded-xl bg-[#192028] border border-white/[0.08] p-3 flex items-center justify-between gap-2 min-w-0 overflow-x-hidden"
        >
          <div className="min-w-0">
            <h2 className="text-xs font-bold text-[#f2f4f7]">Install App</h2>
            <p className="text-[11px] text-slate-400 truncate">
              Works offline on your home screen.
            </p>
          </div>
          <div className="shrink-0">
            <PWAInstallButton variant="compact" />
          </div>
        </section>
      </div>
    </div>
  );
};
