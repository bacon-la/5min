import React, { useEffect, useRef, useState } from 'react';

interface SleepSliderProps {
  id: string;
  labelledBy?: string;
  value: number | null;
  onCommit: (hours: number) => void;
  onDraftChange?: (draftHours: number | null) => void;
}

type GesturePhase = 'idle' | 'pending' | 'dragging' | 'cancelled';

const MIN_HOURS = 6;
const MAX_HOURS = 10;
const DEFAULT_CENTER_HOURS = 8;
const STEP_HOURS = 0.5;
const SLEEP_TICKS = [6, 7, 8, 9, 10] as const;

const THUMB_HIT_HALF_X = 26;
const THUMB_HIT_HALF_Y = 22;

const POSITION_CLASSES: Record<number, string> = {
  6: 'left-0',
  6.25: 'left-[6.25%]',
  6.5: 'left-[12.5%]',
  6.75: 'left-[18.75%]',
  7: 'left-[25%]',
  7.25: 'left-[31.25%]',
  7.5: 'left-[37.5%]',
  7.75: 'left-[43.75%]',
  8: 'left-[50%]',
  8.25: 'left-[56.25%]',
  8.5: 'left-[62.5%]',
  8.75: 'left-[68.75%]',
  9: 'left-[75%]',
  9.25: 'left-[81.25%]',
  9.5: 'left-[87.5%]',
  9.75: 'left-[93.75%]',
  10: 'left-full',
};

function clampToTrack(hours: number): number {
  return Math.max(MIN_HOURS, Math.min(MAX_HOURS, hours));
}

function snapQuarter(hours: number): number {
  return Math.round(clampToTrack(hours) * 4) / 4;
}

function snapHalf(hours: number): number {
  return Math.round(clampToTrack(hours) * 2) / 2;
}

function formatAriaHours(hours: number): string {
  const num = Number(hours.toFixed(2));
  return `${num} ${num === 1 ? 'hour' : 'hours'}`;
}

export const SleepSlider: React.FC<SleepSliderProps> = ({
  id,
  labelledBy,
  value,
  onCommit,
  onDraftChange,
}) => {
  const railRef = useRef<HTMLDivElement | null>(null);
  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;

  const gestureRef = useRef<{
    phase: GesturePhase;
    pointerId: number | null;
    startX: number;
    startY: number;
    draftValue: number | null;
    captured: boolean;
  }>({
    phase: 'idle',
    pointerId: null,
    startX: 0,
    startY: 0,
    draftValue: null,
    captured: false,
  });

  const [draftValue, setDraftValue] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isLogged = typeof value === 'number' && Number.isFinite(value);
  const committedVisualHours = isLogged ? snapQuarter(value) : DEFAULT_CENTER_HOURS;
  const activeVisualHours =
    isDragging && draftValue !== null ? draftValue : committedVisualHours;
  const isThumbLit = isDragging || isLogged;

  // Reset any in-flight gesture state if the target day/slider id changes
  useEffect(() => {
    gestureRef.current = {
      phase: 'idle',
      pointerId: null,
      startX: 0,
      startY: 0,
      draftValue: null,
      captured: false,
    };
    setDraftValue(null);
    setIsDragging(false);
    onDraftChangeRef.current?.(null);
  }, [id]);

  const computeSnappedValueFromClientX = (clientX: number): number => {
    const rail = railRef.current;
    if (!rail) return activeVisualHours;
    const rect = rail.getBoundingClientRect();
    if (rect.width <= 0) return activeVisualHours;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const rawHours = MIN_HOURS + ratio * (MAX_HOURS - MIN_HOURS);
    return snapHalf(rawHours);
  };

  const resetGesture = (target?: Element | null, pointerId?: number) => {
    const g = gestureRef.current;
    if (g.captured && target && typeof pointerId === 'number') {
      try {
        target.releasePointerCapture(pointerId);
      } catch {
        // Ignore if capture was already released
      }
    }
    gestureRef.current = {
      phase: 'idle',
      pointerId: null,
      startX: 0,
      startY: 0,
      draftValue: null,
      captured: false,
    };
    setIsDragging(false);
    setDraftValue(null);
    onDraftChange?.(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (gestureRef.current.phase !== 'idle') return;

    const rail = railRef.current;
    if (!rail) return;
    const rect = rail.getBoundingClientRect();
    if (rect.width <= 0) return;

    const ratio = (activeVisualHours - MIN_HOURS) / (MAX_HOURS - MIN_HOURS);
    const thumbCenterX = rect.left + ratio * rect.width;
    const thumbCenterY = rect.top + rect.height / 2;

    const withinThumbHitArea =
      Math.abs(e.clientX - thumbCenterX) <= THUMB_HIT_HALF_X &&
      Math.abs(e.clientY - thumbCenterY) <= THUMB_HIT_HALF_Y;

    if (!withinThumbHitArea) {
      return;
    }

    // Begin pending without preventDefault or setPointerCapture so vertical scroll passes through
    gestureRef.current = {
      phase: 'pending',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      draftValue: null,
      captured: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (g.pointerId !== e.pointerId) return;
    if (g.phase === 'idle' || g.phase === 'cancelled') return;

    if (g.phase === 'pending') {
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;

      if (Math.abs(dy) > 6 && Math.abs(dy) >= Math.abs(dx)) {
        g.phase = 'cancelled';
        return;
      }

      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        g.phase = 'dragging';
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
          g.captured = true;
        } catch {
          // Ignore capture failures on unsupported environments
        }
        const nextVal = computeSnappedValueFromClientX(e.clientX);
        g.draftValue = nextVal;
        setIsDragging(true);
        setDraftValue(nextVal);
        onDraftChange?.(nextVal);
      }
      return;
    }

    if (g.phase === 'dragging') {
      const nextVal = computeSnappedValueFromClientX(e.clientX);
      if (nextVal !== g.draftValue) {
        g.draftValue = nextVal;
        setDraftValue(nextVal);
        onDraftChange?.(nextVal);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (g.pointerId !== e.pointerId) return;
    const shouldCommit = g.phase === 'dragging' && g.draftValue !== null;
    const finalValue = g.draftValue;
    resetGesture(e.currentTarget, e.pointerId);
    if (shouldCommit && finalValue !== null) {
      onCommit(finalValue);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (g.pointerId !== e.pointerId) return;
    resetGesture(e.currentTarget, e.pointerId);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const base = isLogged ? clampToTrack(value) : DEFAULT_CENTER_HOURS;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onCommit(snapHalf(base - STEP_HOURS));
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onCommit(snapHalf(base + STEP_HOURS));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onCommit(MIN_HOURS);
    } else if (e.key === 'End') {
      e.preventDefault();
      onCommit(MAX_HOURS);
    }
  };

  const thumbPositionClass = POSITION_CLASSES[activeVisualHours] ?? 'left-[50%]';
  const ariaValueText =
    isDragging && draftValue !== null
      ? formatAriaHours(draftValue)
      : isLogged
      ? formatAriaHours(value)
      : 'Not logged';

  const highlightedTickValue =
    isDragging && draftValue !== null ? draftValue : isLogged ? value : null;

  return (
    <div className="w-full max-w-full min-w-0 select-none">
      {/* Scroll-safe interactive track (thumb-only drag with horizontal intent lock) */}
      <div
        data-no-swipe="true"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        className="relative flex items-center h-9 w-full touch-pan-y select-none"
      >
        {/* Full-width muted track bar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-white/[0.11]"
        />

        {/* Subtle center marker at 8h */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[2px] h-3 rounded-full bg-white/20"
        />

        {/* Inner coordinate rail inset by half-thumb width (11px) so thumb never clips */}
        <div ref={railRef} className="relative mx-[11px] h-full flex-1">
          <div
            id={id}
            role="slider"
            tabIndex={0}
            data-no-swipe="true"
            aria-label="Sleep hours"
            aria-labelledby={labelledBy}
            aria-valuemin={MIN_HOURS}
            aria-valuemax={MAX_HOURS}
            aria-valuenow={activeVisualHours}
            aria-valuetext={ariaValueText}
            onKeyDown={handleKeyDown}
            className={`absolute top-1/2 ${thumbPositionClass} -translate-x-1/2 -translate-y-1/2 w-[22px] h-[22px] rounded-full touch-pan-y cursor-grab active:cursor-grabbing transition-[transform,background-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-[#3d88ba] focus-visible:outline-offset-2 ${
              isThumbLit
                ? 'bg-[#6aa6a8] border-2 border-[#12161b] shadow-[0_0_0_3px_rgba(106,166,168,0.24)]'
                : 'bg-[#3d4b5a] border-2 border-white/[0.28] shadow-[0_0_0_2px_rgba(18,22,27,0.6)]'
            } ${isDragging ? 'scale-110' : ''}`}
          />
        </div>
      </div>

      {/* Intentional quick-tap tick buttons: 6h, 7h, 8h (center), 9h, 10h */}
      <div className="relative h-6 w-full mt-0.5">
        {SLEEP_TICKS.map((tick, idx) => {
          const isActiveTick =
            highlightedTickValue !== null && Math.abs(highlightedTickValue - tick) < 0.01;
          const isCenter = tick === DEFAULT_CENTER_HOURS;
          const positionClass =
            idx === 0
              ? 'left-0'
              : idx === SLEEP_TICKS.length - 1
              ? 'right-0'
              : idx === 1
              ? 'left-[25%] -translate-x-1/2'
              : idx === 2
              ? 'left-1/2 -translate-x-1/2'
              : 'left-[75%] -translate-x-1/2';

          return (
            <button
              key={tick}
              type="button"
              onClick={() => onCommit(tick)}
              aria-label={`Set sleep to ${tick} hours`}
              className={`absolute top-0 ${positionClass} min-h-[24px] px-1 rounded font-mono text-[11px] tabular-nums leading-none transition ${
                isActiveTick
                  ? 'text-[#9fd2d4] font-semibold'
                  : isCenter
                  ? isLogged
                    ? 'text-[#c7d0db] font-medium hover:text-[#f2f4f7]'
                    : 'text-[#aeb9c7] font-semibold hover:text-[#f2f4f7]'
                  : 'text-[#738294] hover:text-[#c7d0db]'
              }`}
            >
              {tick}h
            </button>
          );
        })}
      </div>
    </div>
  );
};
