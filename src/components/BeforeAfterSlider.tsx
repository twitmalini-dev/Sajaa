import { useCallback, useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeAlt?: string;
  afterAlt?: string;
}

export function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  beforeAlt = 'Your original room photo',
  afterAlt = 'Your rearranged room preview',
}: BeforeAfterSliderProps) {
  const [position, setPosition] = useState(50);
  const containerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    const clamped = Math.min(96, Math.max(4, raw));
    setPosition(clamped);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setPosition((p) => Math.max(4, p - 4));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setPosition((p) => Math.min(96, p + 4));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setPosition(4);
    } else if (e.key === 'End') {
      e.preventDefault();
      setPosition(96);
    }
  };

  return (
    <div className="space-y-2.5">
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label="Compare before and after room preview"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        className="relative w-full aspect-[4/3] rounded-[14px] overflow-hidden bg-oatmeal/50 border border-sand-border select-none touch-none cursor-ew-resize shadow-warm focus-visible:outline-2 focus-visible:outline-sage"
      >
        {/* After image (full base layer) */}
        <img
          src={afterUrl}
          alt={afterAlt}
          referrerPolicy="no-referrer"
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />

        {/* Before image (clipped on the left side) */}
        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <img
            src={beforeUrl}
            alt={beforeAlt}
            referrerPolicy="no-referrer"
            draggable={false}
            className="absolute inset-0 w-full h-full object-cover"
          />
        </div>

        {/* Quiet corner labels */}
        <span className="absolute top-3.5 left-3.5 bg-charcoal/75 text-white text-[12px] font-medium px-2.5 py-1 rounded-[8px] backdrop-blur-xs pointer-events-none">
          Before
        </span>
        <span className="absolute top-3.5 right-3.5 bg-sage/90 text-white text-[12px] font-medium px-2.5 py-1 rounded-[8px] backdrop-blur-xs pointer-events-none">
          After
        </span>

        {/* Divider line + handle */}
        <div
          className="absolute top-0 bottom-0 w-[2px] bg-white/95 shadow-[0_0_8px_rgba(0,0,0,0.28)] pointer-events-none"
          style={{ left: `${position}%`, transform: 'translateX(-50%)' }}
        >
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-ivory border-2 border-sage shadow-warm flex items-center justify-center text-sage">
            <MoveHorizontal className="w-4 h-4" aria-hidden="true" />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-[13px] text-charcoal-muted px-0.5">
        <span>Drag the handle left or right to compare with your real room.</span>
        <div className="hidden sm:flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setPosition(95)}
            className="hover:text-sage transition-colors cursor-pointer"
          >
            View before
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setPosition(5)}
            className="hover:text-sage transition-colors cursor-pointer"
          >
            View after
          </button>
        </div>
      </div>
    </div>
  );
}
