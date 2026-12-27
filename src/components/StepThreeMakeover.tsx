import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  PaintRoller,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { PAINT_SWATCHES } from '../lib/presets';
import { formatFtIn } from '../lib/storage';
import type { BelongingItem, MakeoverResult, PaintColorChoice, RoomState } from '../types';
import { BeforeAfterSlider } from './BeforeAfterSlider';

interface StepThreeMakeoverProps {
  room: RoomState;
  items: BelongingItem[];
  result: MakeoverResult | null;
  isGenerating: boolean;
  isGeneratingSecondView?: boolean;
  secondViewError?: string | null;
  onRetrySecondView?: () => void;
  error: string | null;
  onTogglePaintAndRegenerate: (nextAllowPaint: boolean) => void;
  onSelectPaintColor: (paintColor: PaintColorChoice | null) => void;
  onRegenerate: () => void;
  onApplyEditNote: (editNote: string) => void;
  onEditRoom: () => void;
  onAdjustItems: () => void;
  onStartNewRoom: () => void;
}

const LOADING_MESSAGES = [
  'Taking a look at your space…',
  'Finding the best spot for your furniture…',
  'Checking doors, windows, and walkways…',
  'Bringing your room together…',
];

export function StepThreeMakeover({
  room,
  items,
  result,
  isGenerating,
  isGeneratingSecondView = false,
  secondViewError = null,
  onRetrySecondView,
  error,
  onTogglePaintAndRegenerate,
  onSelectPaintColor,
  onRegenerate,
  onApplyEditNote,
  onEditRoom,
  onAdjustItems,
  onStartNewRoom,
}: StepThreeMakeoverProps) {
  const [messageIdx, setMessageIdx] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const [editNote, setEditNote] = useState('');

  useEffect(() => {
    if (!isGenerating) {
      setMessageIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setMessageIdx((prev) => (prev + 1) % LOADING_MESSAGES.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [isGenerating]);

  const primaryPhotoUrl = room.photos[0]?.dataUrl ?? '';
  const lengthStr = formatFtIn(room.lengthFt, room.lengthIn);
  const widthStr = formatFtIn(room.widthFt, room.widthIn);
  const hasRoomDims = Boolean(lengthStr && widthStr);
  const roomDimsDisplay = hasRoomDims ? `${lengthStr} × ${widthStr}` : '';

  // Loading state
  if (isGenerating) {
    return (
      <section className="max-w-[720px] mx-auto px-6 md:px-10 py-20 md:py-28 text-center animate-gentle-rise">
        <div className="bg-ivory border border-sand-border rounded-[18px] p-10 md:p-14 shadow-warm">
          <div className="w-16 h-16 rounded-full bg-sage-soft mx-auto mb-7 flex items-center justify-center animate-soft-breathe">
            <svg viewBox="0 0 32 32" fill="none" className="w-8 h-8 text-sage" aria-hidden="true">
              <rect
                x="5"
                y="7"
                width="22"
                height="18"
                rx="3"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <path
                d="M11 19v-2.5a1.5 1.5 0 0 1 1.5-1.5h7a1.5 1.5 0 0 1 1.5 1.5V19"
                stroke="#C98268"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
              <path d="M10 19h12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </div>
          <h1 className="font-display text-[30px] md:text-[36px] leading-tight font-medium text-charcoal">
            {LOADING_MESSAGES[messageIdx]}
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-charcoal-muted max-w-[44ch] mx-auto">
            We’re arranging{' '}
            {room.photos.length > 1
              ? `${room.photos[0]?.label?.trim() || 'View 1'} of your ${room.type.toLowerCase()} first`
              : `your ${room.type.toLowerCase()}`}
            {hasRoomDims ? ` (${roomDimsDisplay})` : ''} and hanging finishing touches.
            {room.photos.length > 1
              ? ' View 2 will follow at full resolution right after.'
              : ' This usually takes 20–40 seconds.'}
          </p>
        </div>
      </section>
    );
  }

  // Honest error state (never show fake preview!)
  if (error || !result || !result.afterImageUrl) {
    return (
      <section className="max-w-[720px] mx-auto px-6 md:px-10 py-16 md:py-24 animate-gentle-rise">
        <div className="bg-ivory border border-sand-border rounded-[18px] p-8 md:p-12 shadow-warm text-center">
          <div className="w-12 h-12 rounded-[12px] bg-terracotta-soft text-terracotta-deep mx-auto mb-5 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-[30px] md:text-[34px] leading-tight font-medium text-charcoal">
            We couldn’t finish that preview just yet
          </h1>
          <p className="mt-3 text-[16px] leading-relaxed text-charcoal-muted max-w-[50ch] mx-auto">
            {error ||
              'The makeover image did not come back this time. All of your uploaded photos and measurements are saved safely right here.'}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={onRegenerate}
              className="inline-flex items-center gap-2 bg-sage hover:bg-sage-hover text-white text-[15px] font-medium px-6 py-3 rounded-[12px] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Try again</span>
            </button>
            <button
              type="button"
              onClick={onEditRoom}
              className="inline-flex items-center gap-2 border border-sand-border bg-linen hover:bg-oatmeal/50 text-charcoal text-[15px] font-medium px-5 py-3 rounded-[12px] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Edit room</span>
            </button>
            <button
              type="button"
              onClick={onAdjustItems}
              className="inline-flex items-center gap-2 border border-sand-border bg-linen hover:bg-oatmeal/50 text-charcoal text-[15px] font-medium px-5 py-3 rounded-[12px] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Edit items</span>
            </button>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-2 text-[14px] font-medium text-charcoal-muted hover:text-terracotta-deep transition-colors cursor-pointer px-3 py-3"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Start over</span>
              </button>
            ) : (
              <div className="flex items-center gap-2.5 bg-terracotta-soft/75 border border-terracotta/35 px-3.5 py-2 rounded-[10px] text-[14px]">
                <span className="text-charcoal">Clear room?</span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onStartNewRoom();
                  }}
                  className="font-semibold text-terracotta-deep hover:underline cursor-pointer"
                >
                  Yes, start over
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-charcoal-muted hover:text-charcoal cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1200px] mx-auto px-6 md:px-10 py-10 md:py-14 animate-gentle-rise">
      {/* Header row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-9">
        <div>
          <div className="flex items-center gap-2.5 text-[13px] text-charcoal-muted mb-2">
            <span className="font-medium text-sage">Live AI preview</span>
            <span aria-hidden="true">·</span>
            <span>{room.type}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {hasRoomDims ? roomDimsDisplay : 'From uploaded photos'}
            </span>
          </div>
          <h1 className="font-display text-[34px] md:text-[42px] leading-[1.15] font-medium text-charcoal">
            Here’s how your space could feel
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          <button
            type="button"
            onClick={onEditRoom}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[10px] border border-sand-border bg-ivory hover:bg-oatmeal/50 text-charcoal text-[14px] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Edit room</span>
          </button>
          <button
            type="button"
            onClick={onAdjustItems}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[10px] border border-sand-border bg-ivory hover:bg-oatmeal/50 text-charcoal text-[14px] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Edit items</span>
          </button>
          <button
            type="button"
            onClick={onRegenerate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] bg-sage hover:bg-sage-hover text-white text-[14px] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Regenerate</span>
          </button>
        </div>
      </div>

      {/* CORE FEATURE: Two separate full-resolution opposite before/after views (never stitched) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-9 items-start mb-10">
        {/* Left: Before / After Slider(s) */}
        <div className="lg:col-span-8 space-y-5">
          <div
            className={`grid gap-5 ${
              room.photos.length > 1 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {room.photos.slice(0, 2).map((photo, index) => {
              const viewTitle = photo.label?.trim() || `View ${index + 1}`;
              const viewData = result.afterViews?.find((v) => v.photoId === photo.id);
              const matchedAfterUrl =
                viewData?.afterImageUrl || (index === 0 ? result.afterImageUrl : '');
              const matchedBeforeUrl = photo.dataUrl || viewData?.beforeImageUrl || primaryPhotoUrl;

              if (index === 1 && isGeneratingSecondView) {
                return (
                  <div key={photo.id} className="space-y-2">
                    <p className="text-[13px] font-semibold text-charcoal">
                      {viewTitle}
                      <span className="font-normal text-charcoal-muted"> · 2 of 2</span>
                    </p>
                    <div className="relative aspect-[4/3] rounded-[14px] overflow-hidden border border-sand-border bg-oatmeal/50 flex flex-col items-center justify-center p-6 text-center shadow-warm-soft">
                      <img
                        src={photo.dataUrl}
                        alt={viewTitle}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover opacity-25"
                      />
                      <div className="relative z-10 bg-ivory/95 border border-sand-border rounded-[12px] px-5 py-4 shadow-warm-soft space-y-2 max-w-[260px]">
                        <RefreshCw
                          className="w-5 h-5 text-sage mx-auto animate-spin"
                          aria-hidden="true"
                        />
                        <p className="text-[14px] font-medium text-charcoal">
                          Styling {viewTitle}…
                        </p>
                        <p className="text-[12px] text-charcoal-muted">
                          Matching View 1’s paint, fabrics, and finishes at full resolution.
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }

              if (!matchedAfterUrl) {
                return (
                  <div
                    key={photo.id}
                    className="bg-ivory border border-sand-border rounded-[16px] p-4 space-y-3 shadow-warm-soft"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[13px] font-semibold text-charcoal">{viewTitle}</p>
                      <button
                        type="button"
                        onClick={onRetrySecondView ?? onRegenerate}
                        className="text-[12px] font-medium text-sage hover:text-sage-hover underline cursor-pointer"
                      >
                        {secondViewError ? 'Retry View 2' : 'Generate View 2'}
                      </button>
                    </div>
                    {secondViewError && (
                      <p role="alert" className="text-[12px] text-terracotta-deep">
                        {secondViewError}
                      </p>
                    )}
                    <img
                      src={photo.dataUrl}
                      alt={viewTitle}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-[4/3] rounded-[10px] object-cover border border-sand-border"
                    />
                  </div>
                );
              }

              return (
                <div key={photo.id} className="space-y-2">
                  {(room.photos.length > 1 || photo.label?.trim()) && (
                    <p className="text-[13px] font-semibold text-charcoal">
                      {viewTitle}
                      {room.photos.length > 1 && (
                        <span className="font-normal text-charcoal-muted">
                          {' '}
                          · {index + 1} of 2
                        </span>
                      )}
                    </p>
                  )}
                  <BeforeAfterSlider
                    beforeUrl={matchedBeforeUrl}
                    afterUrl={matchedAfterUrl}
                    beforeAlt={`${viewTitle}: your original ${room.type.toLowerCase()} photo`}
                    afterAlt={`${viewTitle}: your rearranged ${room.type.toLowerCase()} preview`}
                  />
                </div>
              );
            })}
          </div>

          {/* Direct edit request form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = editNote.trim();
              if (!trimmed) return;
              onApplyEditNote(trimmed);
              setEditNote('');
            }}
            className="bg-ivory border border-sand-border rounded-[12px] p-4 shadow-warm-soft space-y-2.5"
          >
            <label
              htmlFor="makeover-edit-note"
              className="block text-[14px] font-medium text-charcoal"
            >
              Want to tweak this layout?
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="makeover-edit-note"
                type="text"
                maxLength={600}
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                placeholder="e.g., Move the sofa closer to the window, turn the rug sideways…"
                className="flex-1 h-11 px-3.5 rounded-[10px] border border-sand-border bg-linen/70 text-[14px] text-charcoal focus:border-sage focus:bg-ivory transition-colors"
              />
              <button
                type="submit"
                disabled={!editNote.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 h-11 rounded-[10px] bg-sage hover:bg-sage-hover disabled:opacity-50 disabled:cursor-not-allowed text-white text-[14px] font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Apply edit</span>
              </button>
            </div>
            <p className="text-[12px] text-charcoal-muted">
              Keeps your uploaded room photo and selected items — or use Edit room / Edit items above to adjust details.
            </p>
          </form>
        </div>

        {/* Right: Clean wall paint controls */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-ivory border border-sand-border rounded-[16px] p-6 shadow-warm-soft space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-[15px] font-medium text-charcoal">
                <PaintRoller className="w-4 h-4 text-sage shrink-0" aria-hidden="true" />
                <span>Allowed to paint walls?</span>
              </div>
              <p className="text-[12px] text-charcoal-muted">
                {room.allowPaint
                  ? 'On — click to keep original walls'
                  : 'Off — click to try a paint color'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={room.allowPaint}
              aria-label="Toggle allowed to paint walls and regenerate"
              onClick={() => onTogglePaintAndRegenerate(!room.allowPaint)}
              className={`relative w-12 h-7 rounded-full shrink-0 transition-colors cursor-pointer ${
                room.allowPaint ? 'bg-sage' : 'bg-sand-border'
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-ivory shadow-sm transition-transform duration-150 ${
                  room.allowPaint ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {room.allowPaint && (
            <div className="border-t border-sand-border/70 pt-4 space-y-3">
              {result.paintSuggestion && result.paintSuggestion.shades.length > 0 && (
                <div className="flex items-center gap-3 bg-linen/80 border border-sand-border/70 rounded-[10px] p-2.5">
                  <span
                    className="w-8 h-8 rounded-[7px] border border-charcoal/15 shrink-0"
                    style={{ backgroundColor: result.paintSuggestion.shades[0].hex }}
                    aria-hidden="true"
                  />
                  <div className="text-[13px] leading-snug">
                    <p className="font-semibold text-charcoal">
                      {result.paintSuggestion.shades[0].name}{' '}
                      <span className="font-normal text-charcoal-muted">
                        ({result.paintSuggestion.shades[0].hex})
                      </span>
                    </p>
                    <p className="text-charcoal-muted">Applied wall color</p>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-[13px] font-medium text-charcoal">Try a different shade</p>
                <div className="flex flex-wrap gap-2">
                  {PAINT_SWATCHES.map((swatch) => {
                    const active =
                      room.paintColor?.hex === swatch.hex ||
                      (!room.paintColor &&
                        result.paintSuggestion?.shades?.[0]?.hex?.toUpperCase() ===
                          swatch.hex.toUpperCase());
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => onSelectPaintColor(swatch)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[9px] text-[12px] border transition-colors cursor-pointer ${
                          active
                            ? 'bg-sage-soft border-sage text-charcoal font-medium'
                            : 'bg-linen/80 border-sand-border text-charcoal-muted hover:text-charcoal'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-charcoal/20 shrink-0"
                          style={{ backgroundColor: swatch.hex }}
                          aria-hidden="true"
                        />
                        <span>{swatch.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Bottom standard inline buttons */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-sand-border/80 pt-7">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onEditRoom}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-[12px] border border-sand-border bg-ivory hover:bg-oatmeal/50 text-charcoal text-[15px] font-medium transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Edit room</span>
          </button>

          <button
            type="button"
            onClick={onAdjustItems}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-[12px] border border-sand-border bg-ivory hover:bg-oatmeal/50 text-charcoal text-[15px] font-medium transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Edit items</span>
          </button>

          <button
            type="button"
            onClick={onRegenerate}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-[12px] bg-sage hover:bg-sage-hover text-white text-[15px] font-medium transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Regenerate makeover</span>
          </button>
        </div>

        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-2 text-[14px] font-medium text-charcoal-muted hover:text-terracotta-deep transition-colors cursor-pointer px-2 py-2"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Start a new room</span>
          </button>
        ) : (
          <div className="flex items-center gap-3 bg-terracotta-soft/75 border border-terracotta/35 px-4 py-2 rounded-[10px] text-[14px]">
            <span className="text-charcoal">Clear saved room?</span>
            <button
              type="button"
              onClick={() => {
                setConfirmReset(false);
                onStartNewRoom();
              }}
              className="font-semibold text-terracotta-deep hover:underline cursor-pointer"
            >
              Yes, start fresh
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="text-charcoal-muted hover:text-charcoal cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
