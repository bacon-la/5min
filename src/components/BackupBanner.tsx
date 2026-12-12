import React from 'react';
import { Download, ShieldAlert } from 'lucide-react';

interface BackupBannerProps {
  logsSinceExport: number;
  daysSinceExport: number | null;
  dueByCount: boolean;
  dueByDays: boolean;
  onDownloadNow: () => void;
}

export const BackupBanner: React.FC<BackupBannerProps> = ({
  logsSinceExport,
  daysSinceExport,
  dueByCount,
  dueByDays,
  onDownloadNow,
}) => {
  const reasonParts: string[] = [];
  if (dueByCount) {
    reasonParts.push(`${logsSinceExport} new ${logsSinceExport === 1 ? 'log' : 'logs'} since last backup`);
  }
  if (dueByDays && daysSinceExport !== null) {
    reasonParts.push(`${daysSinceExport} days since last export`);
  }

  return (
    <section
      aria-label="Backup reminder"
      className="mb-5 rounded-2xl bg-[#192028] border border-[#3d88ba]/45 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5"
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#3d88ba]/15 text-[#3d88ba]">
          <ShieldAlert className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#f2f4f7]">Back up your local history</h2>
          <p className="mt-0.5 text-xs text-[#9aa6b5] leading-relaxed">
            {reasonParts.join(' · ')}. Your logs stay on this device until you export a JSON copy.
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onDownloadNow}
        className="min-h-[44px] w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-[#3d88ba] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4996ca] active:scale-[0.98] transition whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Download Backup Now</span>
      </button>
    </section>
  );
};
