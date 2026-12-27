import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, MoveHorizontal } from 'lucide-react';

type CompareMode = 'before' | 'split' | 'after';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeWidth?: number;
  beforeHeight?: number;
  beforeAlt?: string;
  afterAlt?: string;
}

export function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  beforeWidth,
  beforeHeight,
  beforeAlt = 'Your original room photo',
  afterAlt = 'Your rearranged room preview',
}: BeforeAfterSliderProps) {
  const [position, setPosition] = useState(50);
  const [mode, setMode] = useState<CompareMode>('split');
  const [hasInteracted, setHasInteracted] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [detectedRatio, setDetectedRatio] = useState<number | null>(() =>
    beforeWidth && beforeHeight && beforeHeight > 0 ? beforeWidth / beforeHeight : null
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    lockedHorizontal: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
  }>({
    active: false,
    lockedHorizontal: false,
    pointerId: null,
    startX: 0,
    startY: 0,
  });

  // Reset cleanly whenever a new room preview is generated
  useEffect(() => {
    setPosition(50);
    setMode('split');
    if (beforeWidth && beforeHeight && beforeHeight > 0) {
      setDetectedRatio(beforeWidth / beforeHeight);
    }
  }, [beforeUrl, afterUrl, beforeWidth, beforeHeight]);

  const clampedRatio = Math.min(16 / 9, Math.max(3 / 4, detectedRatio ?? 4 / 3));

  const updateFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    const clamped = Math.min(96, Math.max(4, raw));
    setPosition(clamped);
  }, []);

  const selectMode = (nextMode: CompareMode) => {
    setHasInteracted(true);
    setMode(nextMode);
    if (nextMode === 'before') {
      setPosition(100);
    } else if (nextMode === 'after') {
      setPosition(0);
    } else {
      setPosition(50);
    }
  };

  const beginDrag = (e: React.PointerEvent<HTMLElement>, lockImmediately: boolean) => {
    setHasInteracted(true);
    dragStateRef.current = {
      active: true,
      lockedHorizontal: lockImmediately,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
    };
    if (lockImmediately) {
      e.stopPropagation();
      setMode('split');
      setIsDragging(true);
      containerRef.current?.setPointerCapture(e.pointerId);
      updateFromClientX(e.clientX);
    }
  };

  const handleContainerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;

    if (!state.lockedHorizontal) {
      const dx = Math.abs(e.clientX - state.startX);
      const dy = Math.abs(e.clientY - state.startY);
      // Let vertical scrolling pass straight through on touch devices
      if (dy > 8 && dy > dx) {
        state.active = false;
        return;
      }
      if (dx > 6 && dx >= dy) {
        state.lockedHorizontal = true;
        setMode('split');
        setIsDragging(true);
        try {
          containerRef.current?.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture is unavailable
        }
      } else {
        return;
      }
    }

    updateFromClientX(e.clientX);
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state.active && !isDragging) return;
    if (state.pointerId !== null && containerRef.current?.hasPointerCapture(state.pointerId)) {
      try {
        containerRef.current.releasePointerCapture(state.pointerId);
      } catch {
        // Ignore release errors
      }
    }
    dragStateRef.current = {
      active: false,
      lockedHorizontal: false,
      pointerId: null,
      startX: 0,
      startY: 0,
    };
    setIsDragging(false);

    // Quick tap anywhere on desktop/mobile smoothly jumps the divider in Split mode
    const moved =
      Math.abs(e.clientX - state.startX) < 6 && Math.abs(e.clientY - state.startY) < 6;
    if (moved && !state.lockedHorizontal && mode === 'split') {
      updateFromClientX(e.clientX);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    setHasInteracted(true);
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setMode('split');
      setPosition((p) => Math.max(4, p - 5));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setMode('split');
      setPosition((p) => Math.min(96, p + 5));
    } else if (e.key === 'Home') {
      e.preventDefault();
      selectMode('after');
    } else if (e.key === 'End') {
      e.preventDefault();
      selectMode('before');
    }
  };

  const showDivider = mode === 'split';
  const transitionClass = isDragging ? '' : 'transition-[clip-path,left] duration-200 ease-out';

  return (
    <div className="space-y-3">
      {/* Full-width Before | Split | After toggle visible on mobile & desktop */}
      <div
        role="group"
        aria-label="Comparison view mode"
        className="grid grid-cols-3 gap-1 bg-ivory border border-sand-border rounded-[12px] p-1 shadow-warm-soft"
      >
        {(
          [
            { id: 'before', label: 'Before' },
            { id: 'split', label: 'Split' },
            { id: 'after', label: 'After' },
          ] as Array<{ id: CompareMode; label: string }>
        ).map((option) => {
          const active = mode === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              onClick={() => selectMode(option.id)}
              className={`h-10 rounded-[9px] text-[14px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-sage text-white shadow-sm'
                  : 'text-charcoal hover:bg-oatmeal/50'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {/* Comparison image card sized to natural photo ratio with scroll-safe touch handling */}
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label="Compare before and after room preview"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position)}
        onPointerDown={(e) => beginDrag(e, e.pointerType === 'mouse')}
        onPointerMove={handleContainerPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={handleKeyDown}
        style={{
          aspectRatio: String(clampedRatio),
          maxWidth: `min(100%, calc(72vh * ${clampedRatio.toFixed(4)}))`,
        }}
        className="relative w-full mx-auto rounded-[16px] overflow-hidden bg-oatmeal/50 border border-sand-border select-none touch-pan-y cursor-ew-resize shadow-warm focus-visible:outline-2 focus-visible:outline-sage"
      >
        {/* After image (base layer) */}
        <img
          src={afterUrl}
          alt={afterAlt}
          referrerPolicy="no-referrer"
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />

        {/* Before image (clipped on the left side) */}
        <div
          className={`absolute inset-0 overflow-hidden pointer-events-none ${transitionClass}`}
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <img
            src={beforeUrl}
            alt={beforeAlt}
            referrerPolicy="no-referrer"
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0 && !detectedRatio) {
                setDetectedRatio(img.naturalWidth / img.naturalHeight);
              }
            }}
            className="absolute inset-0 w-full h-full object-cover"
          />
        </div>

        {/* Quiet corner badges */}
        {mode !== 'after' && (
          <span className="absolute top-3.5 left-3.5 bg-charcoal/75 text-white text-[12px] font-medium px-2.5 py-1 rounded-[8px] backdrop-blur-xs pointer-events-none">
            Before
          </span>
        )}
        {mode !== 'before' && (
          <span className="absolute top-3.5 right-3.5 bg-sage/90 text-white text-[12px] font-medium px-2.5 py-1 rounded-[8px] backdrop-blur-xs pointer-events-none">
            After
          </span>
        )}

        {/* Center divider line + thumb-friendly 44x44px drag handle */}
        {showDivider && (
          <div
            className={`absolute top-0 bottom-0 w-[2px] bg-white/95 shadow-[0_0_10px_rgba(0,0,0,0.28)] ${transitionClass}`}
            style={{ left: `${position}%`, transform: 'translateX(-50%)' }}
          >
            <div
              onPointerDown={(e) => beginDrag(e, true)}
              className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 touch-none ${
                !hasInteracted ? 'animate-slider-nudge' : ''
              }`}
            >
              {!hasInteracted && (
                <ChevronLeft
                  className="w-4 h-4 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)] pointer-events-none"
                  aria-hidden="true"
                />
              )}
              <div className="w-11 h-11 rounded-full bg-ivory border-2 border-sage shadow-[0_4px_14px_rgba(53,59,53,0.28)] flex items-center justify-center text-sage active:scale-95 transition-transform">
                <MoveHorizontal className="w-5 h-5" aria-hidden="true" />
              </div>
              {!hasInteracted && (
                <ChevronRight
                  className="w-4 h-4 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)] pointer-events-none"
                  aria-hidden="true"
                />
              )}
            </div>
          </div>
        )}
      </div>

      <p className="text-center text-[13px] text-charcoal-muted">
        Swipe the handle or tap Before / After
      </p>
    </div>
  );
}
