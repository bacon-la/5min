import React from 'react';
import { CloudUpload, Download, Link2, Loader2, ShieldAlert, X } from 'lucide-react';
import { formatRelativeTimestamp } from '../utils/dates';

interface BackupBannerProps {
  logsSinceExport: number;
  daysSinceExport: number | null;
  dueByCount: boolean;
  dueByDays: boolean;
  lastLocalBackupAt: string | null;
  lastDriveBackupAt: string | null;
  driveLinked: boolean;
  driveUpdating: boolean;
  driveError: string | null;
  onUpdateDrive: () => void;
  onLinkDrive: () => void;
  onDownloadNow: () => void;
  onDismiss: () => void;
}

export const BackupBanner: React.FC<BackupBannerProps> = ({
  logsSinceExport,
  daysSinceExport,
  dueByCount,
  dueByDays,
  lastLocalBackupAt,
  lastDriveBackupAt,
  driveLinked,
  driveUpdating,
  driveError,
  onUpdateDrive,
  onLinkDrive,
  onDownloadNow,
  onDismiss,
}) => {
  const reasonParts: string[] = [];
  if (dueByCount) {
    reasonParts.push(`${logsSinceExport} new ${logsSinceExport === 1 ? 'log' : 'logs'}`);
  }
  if (dueByDays && daysSinceExport !== null) {
    reasonParts.push(`${daysSinceExport}d since backup`);
  }

  const localStatus = formatRelativeTimestamp(lastLocalBackupAt, 'Never');
  const driveStatus = driveLinked
    ? formatRelativeTimestamp(lastDriveBackupAt, 'Linked')
    : 'Not linked';

  return (
    <section
      aria-label="Backup reminder"
      className="mb-4 rounded-2xl bg-[#192028] border border-[#3d88ba]/45 p-3.5 space-y-2.5 w-full max-w-full overflow-x-hidden min-w-0"
    >
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#3d88ba]/15 text-[#3d88ba]">
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#f2f4f7] leading-tight truncate">
              Back up your history
            </h2>
            {reasonParts.length > 0 && (
              <p className="mt-0.5 text-[11px] text-[#9aa6b5] leading-tight truncate">
                {reasonParts.join(' · ')}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss backup reminder"
          className="h-7 px-2 -mr-1 -mt-0.5 rounded-lg text-[11px] font-medium text-[#8492a3] hover:text-[#f2f4f7] hover:bg-white/[0.06] inline-flex items-center gap-1 transition shrink-0"
        >
          <span>Later</span>
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Side-by-side Drive + Local Backup actions */}
      <div className="grid grid-cols-2 gap-2 min-w-0">
        {driveLinked ? (
          <button
            type="button"
            onClick={onUpdateDrive}
            disabled={driveUpdating}
            className="min-h-[40px] w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#3d88ba] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4996ca] disabled:opacity-60 active:scale-[0.98] transition whitespace-nowrap min-w-0"
          >
            {driveUpdating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                <span className="truncate">Updating...</span>
              </>
            ) : (
              <>
                <CloudUpload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Update Drive</span>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onLinkDrive}
            className="min-h-[40px] w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#3d88ba] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4996ca] active:scale-[0.98] transition whitespace-nowrap min-w-0"
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Link Drive</span>
          </button>
        )}

        <button
          type="button"
          onClick={onDownloadNow}
          disabled={driveUpdating}
          className="min-h-[40px] w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#12161b] border border-white/[0.14] px-3 py-2 text-xs font-semibold text-[#f2f4f7] hover:bg-[#212a34] disabled:opacity-60 active:scale-[0.98] transition whitespace-nowrap min-w-0"
        >
          <Download className="w-3.5 h-3.5 text-[#9aa6b5] shrink-0" aria-hidden="true" />
          <span className="truncate">Local Backup</span>
        </button>
      </div>

      {/* Compact single-line status */}
      <p className="text-[11px] text-[#8492a3] leading-tight truncate tabular-nums">
        Local: {localStatus} · Drive: {driveStatus}
      </p>

      {driveError && (
        <p role="alert" className="text-[11px] text-[#f0baa3] leading-snug break-words">
          {driveError}
        </p>
      )}
    </section>
  );
};
