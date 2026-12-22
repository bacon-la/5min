import React, { useRef, useState } from 'react';
import { Check, Download, Upload, Volume2 } from 'lucide-react';
import { AppData } from '../types';
import { playFiveMinuteChime } from '../utils/audio';
import { PWAInstallButton } from './PWAInstallButton';

interface BackupViewProps {
  data: AppData;
  backupStatus: {
    lastExportAt: string | null;
    logsSinceExport: number;
    daysSinceExport: number | null;
    needsBackup: boolean;
  };
  onExportJson: () => void;
  onImportJson: (jsonText: string, mode: 'replace' | 'merge') => { ok: true; summary: string } | { ok: false; error: string };
  onUpdateSettings: (patch: Partial<AppData['settings']>) => void;
}

export const BackupView: React.FC<BackupViewProps> = ({
  data,
  backupStatus,
  onExportJson,
  onImportJson,
  onUpdateSettings,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importFeedback, setImportFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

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

  const formattedLastExport = backupStatus.lastExportAt
    ? new Date(backupStatus.lastExportAt).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'Never exported yet';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Export & Import JSON */}
      <div className="lg:col-span-7 space-y-5">
        <section className="rounded-2xl bg-[#192028] border border-white/[0.08] p-5 space-y-5">
          <div>
            <h1 className="text-lg font-bold text-[#f2f4f7]">Local Data &amp; JSON Backups</h1>
            <p className="mt-1 text-sm text-[#9aa6b5] leading-relaxed">
              FiveMin saves everything automatically to your browser&apos;s local storage so it works 100% offline. Export a JSON backup regularly so you never lose your history if you clear browser data or switch phones.
            </p>
          </div>

          {/* Backup status metrics */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#12161b] border border-white/[0.08] p-3.5">
              <span className="text-xs text-[#9aa6b5]">New logs since backup</span>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-[#f2f4f7] tabular-nums">
                {backupStatus.logsSinceExport}
              </p>
              <p className="mt-1 text-xs text-[#8492a3]">
                Reminder triggers at 3+ logs or 3+ days
              </p>
            </div>
            <div className="rounded-xl bg-[#12161b] border border-white/[0.08] p-3.5">
              <span className="text-xs text-[#9aa6b5]">Last JSON export</span>
              <p className="mt-1.5 text-sm font-semibold text-[#f2f4f7] leading-snug">
                {formattedLastExport}
              </p>
              <p className="mt-1 text-xs text-[#8492a3] tabular-nums">
                {data.logs.length} logs · {Object.keys(data.moods).length} mood · {Object.keys(data.energy).length} energy · {Object.keys(data.sleepHours).length} sleep · {Object.keys(data.dailyNote).length} notes
              </p>
            </div>
          </div>

          {/* Export JSON primary CTA */}
          <button
            type="button"
            onClick={onExportJson}
            className="w-full min-h-[50px] flex items-center justify-center gap-2 rounded-xl bg-[#3d88ba] px-4 py-3 text-sm font-semibold text-white hover:bg-[#4996ca] active:scale-[0.99] transition"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Export JSON Backup</span>
          </button>

          {/* Divider */}
          <div className="border-t border-white/[0.08] pt-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#f2f4f7]">Import JSON Backup</h2>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#12161b] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setImportMode('merge')}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition ${
                    importMode === 'merge' ? 'bg-[#3d88ba] text-white' : 'text-[#9aa6b5]'
                  }`}
                >
                  Merge
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition ${
                    importMode === 'replace' ? 'bg-[#d68563] text-[#12161b]' : 'text-[#9aa6b5]'
                  }`}
                >
                  Replace All
                </button>
              </div>
            </div>

            <p className="text-xs text-[#9aa6b5]">
              {importMode === 'merge'
                ? 'Merge adds missing logs, moods, and list items from your backup file without deleting existing local entries.'
                : 'Replace All overwrites current local storage with the contents of your backup JSON file.'}
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Choose JSON backup file"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#12161b] border border-white/[0.14] px-4 py-3 text-sm font-semibold text-[#f2f4f7] hover:bg-[#212a34] active:scale-[0.99] transition"
            >
              <Upload className="w-4 h-4 text-[#9aa6b5] shrink-0" aria-hidden="true" />
              <span>Import JSON File</span>
            </button>

            {importFeedback && (
              <div
                role="status"
                className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
                  importFeedback.kind === 'success'
                    ? 'bg-[#85ab8e]/12 border-[#85ab8e]/40 text-[#bfd9c5]'
                    : 'bg-[#d68563]/14 border-[#d68563]/45 text-[#f0baa3]'
                }`}
              >
                {importFeedback.text}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Right: Preferences & PWA Install */}
      <div className="lg:col-span-5 space-y-5">
        <section className="rounded-2xl bg-[#192028] border border-white/[0.08] p-5 space-y-4">
          <h2 className="text-base font-bold text-[#f2f4f7]">Preferences</h2>

          <div className="divide-y divide-white/[0.07]">
            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#f2f4f7]">Show mood on calendar</p>
                <p className="text-xs text-[#9aa6b5] mt-0.5">
                  Display subtle 1–5 daily mood numbers on each calendar day.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={data.settings.showMoodOnCalendar}
                onClick={() =>
                  onUpdateSettings({ showMoodOnCalendar: !data.settings.showMoodOnCalendar })
                }
                className={`min-h-[44px] min-w-[56px] px-3 rounded-xl border text-xs font-semibold transition shrink-0 ${
                  data.settings.showMoodOnCalendar
                    ? 'bg-[#3d88ba] border-[#3d88ba] text-white'
                    : 'bg-[#12161b] border-white/[0.1] text-[#9aa6b5]'
                }`}
              >
                {data.settings.showMoodOnCalendar ? 'On' : 'Off'}
              </button>
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#f2f4f7]">5-minute audio chime</p>
                <p className="text-xs text-[#9aa6b5] mt-0.5">
                  Play a gentle offline bell cue when the timer reaches 5:00.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={data.settings.timerSoundEnabled}
                onClick={() =>
                  onUpdateSettings({ timerSoundEnabled: !data.settings.timerSoundEnabled })
                }
                className={`min-h-[44px] min-w-[56px] px-3 rounded-xl border text-xs font-semibold transition shrink-0 ${
                  data.settings.timerSoundEnabled
                    ? 'bg-[#3d88ba] border-[#3d88ba] text-white'
                    : 'bg-[#12161b] border-white/[0.1] text-[#9aa6b5]'
                }`}
              >
                {data.settings.timerSoundEnabled ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={playFiveMinuteChime}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#12161b] border border-white/[0.1] text-xs font-medium text-[#d9e0e8] hover:bg-[#212a34] transition"
          >
            <Volume2 className="w-4 h-4 text-[#9aa6b5]" aria-hidden="true" />
            <span>Preview 5-Minute Chime</span>
          </button>
        </section>

        <section className="rounded-2xl bg-[#192028] border border-white/[0.08] p-5 space-y-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#85ab8e]/18 text-[#85ab8e]">
              <Check className="w-4 h-4 stroke-[2.5]" />
            </span>
            <h2 className="text-base font-bold text-[#f2f4f7]">Offline App &amp; Home Screen</h2>
          </div>
          <p className="text-xs text-[#9aa6b5] leading-relaxed">
            Install FiveMin as a standalone Progressive Web App on your phone for instant launch, fullscreen layout, and full offline support.
          </p>
          <PWAInstallButton variant="full" />
        </section>
      </div>
    </div>
  );
};
