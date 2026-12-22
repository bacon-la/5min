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
      className="grid grid-cols-2 gap-2.5 w-full items-stretch overflow-x-hidden"
    >
      <button
        type="button"
        onClick={() => onJustStart('accomplishment')}
        className="min-w-0 rounded-2xl bg-[#d68563] px-3 py-2.5 text-[#12161b] hover:bg-[#df9474] active:scale-[0.985] transition flex items-center gap-2 sm:gap-2.5 text-left"
      >
        <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg bg-[#12161b]/15">
          <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" aria-hidden="true" />
        </span>
        <div className="min-w-0 text-left">
          <span className="block text-[10px] font-semibold uppercase tracking-wider opacity-75 leading-tight">
            Start
          </span>
          <span className="block text-xs sm:text-sm font-semibold leading-tight truncate">
            Accomplishment
          </span>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onJustStart('pleasure')}
        className="min-w-0 rounded-2xl bg-[#85ab8e] px-3 py-2.5 text-[#12161b] hover:bg-[#95ba9e] active:scale-[0.985] transition flex items-center gap-2 sm:gap-2.5 text-left"
      >
        <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg bg-[#12161b]/15">
          <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" aria-hidden="true" />
        </span>
        <div className="min-w-0 text-left">
          <span className="block text-[10px] font-semibold uppercase tracking-wider opacity-75 leading-tight">
            Start
          </span>
          <span className="block text-xs sm:text-sm font-semibold leading-tight truncate">
            Pleasure
          </span>
        </div>
      </button>
    </section>
  );
};
