import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'full'
            ? 'w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#3d88ba] px-4 py-3 text-sm font-semibold text-white hover:bg-[#4996ca] active:scale-[0.99] transition whitespace-nowrap'
            : 'min-h-[44px] flex items-center gap-2 rounded-xl bg-[#3d88ba] px-3.5 py-2 text-sm font-medium text-white hover:bg-[#4996ca] active:scale-[0.98] transition whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'full'
              ? 'w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-[#212a34] px-4 py-3 text-sm font-semibold text-[#f2f4f7] hover:bg-[#2a3441] transition whitespace-nowrap'
              : 'min-h-[44px] flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#212a34] px-3.5 py-2 text-sm font-medium text-[#f2f4f7] hover:bg-[#2a3441] transition whitespace-nowrap shrink-0'
          }
        >
          <Share className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#192028] border border-white/[0.1] p-6">
              <div className="flex items-center justify-between gap-4">
                <h3 id="ios-install-title" className="text-lg font-bold text-[#f2f4f7]">
                  Install on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close instructions"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9aa6b5] hover:bg-white/[0.06] hover:text-[#f2f4f7] transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm text-[#c7d0db] leading-relaxed list-decimal list-inside">
                <li>
                  Tap the <strong className="text-[#f2f4f7]">Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-[#f2f4f7]">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-[#f2f4f7]">Add</strong> to launch FiveMin fullscreen and offline.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[48px] rounded-xl bg-[#3d88ba] text-sm font-semibold text-white hover:bg-[#4996ca] transition"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
