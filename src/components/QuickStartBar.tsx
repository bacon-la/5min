import React from 'react';
import { Play } from 'lucide-react';
import { Category } from '../types';

interface QuickStartBarProps {
  onJustStart: (category: Category) => void;
}

export const QuickStartBar: React.FC<QuickStartBarProps> = ({ onJustStart }) => {
  return (
    <section
      aria-label="Quick start timer"
      className="grid grid-cols-1 sm:grid-cols-2 gap-3"
    >
      <button
        type="button"
        onClick={() => onJustStart('accomplishment')}
        className="min-h-[56px] rounded-2xl bg-[#d68563] px-4 py-3 text-[#12161b] hover:bg-[#df9474] active:scale-[0.985] transition flex items-center justify-between gap-3 text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#12161b]/15">
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <span className="block font-mono text-sm font-bold leading-tight whitespace-nowrap truncate">
              Start Accomplishment
            </span>
            <span className="block text-xs text-[#12161b]/75 mt-0.5 truncate">
              Just start · 5m goal timer
            </span>
          </div>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onJustStart('pleasure')}
        className="min-h-[56px] rounded-2xl bg-[#7ca385] px-4 py-3 text-[#12161b] hover:bg-[#8db496] active:scale-[0.985] transition flex items-center justify-between gap-3 text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#12161b]/15">
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <span className="block font-mono text-sm font-bold leading-tight whitespace-nowrap truncate">
              Start Pleasure
            </span>
            <span className="block text-xs text-[#12161b]/75 mt-0.5 truncate">
              Just start · 5m goal timer
            </span>
          </div>
        </div>
      </button>
    </section>
  );
};
