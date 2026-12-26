import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Frame,
  PaintRoller,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { formatFtIn, getItemPhotos } from '../lib/storage';
import type { BelongingItem, MakeoverResult, RoomState } from '../types';
import { BeforeAfterSlider } from './BeforeAfterSlider';

interface StepThreeMakeoverProps {
  room: RoomState;
  items: BelongingItem[];
  result: MakeoverResult | null;
  isGenerating: boolean;
  error: string | null;
  onTogglePaintAndRegenerate: (nextAllowPaint: boolean) => void;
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
  error,
  onTogglePaintAndRegenerate,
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
  const artworkCount = items.filter((i) => i.category === 'artwork').length;
  const photographedItems = items
    .map((item) => ({ item, photos: getItemPhotos(item) }))
    .filter((entry) => entry.photos.length > 0);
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
            We’re arranging your {room.type.toLowerCase()}
            {hasRoomDims ? ` (${roomDimsDisplay})` : ''} using your {items.length}{' '}
            {items.length === 1 ? 'piece' : 'pieces'}. This usually takes 15–30 seconds.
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

      {/* CORE FEATURE: Full-width 2-column desktop layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-9 items-start mb-10">
        {/* Left: Before / After Slider */}
        <div className="lg:col-span-7 space-y-4">
          <BeforeAfterSlider
            beforeUrl={primaryPhotoUrl}
            afterUrl={result.afterImageUrl}
            beforeAlt={`Your original ${room.type.toLowerCase()} photo`}
            afterAlt={`Your rearranged ${room.type.toLowerCase()} preview using your belongings`}
          />

          {room.photos.length > 1 && (
            <div className="flex items-center gap-3 text-[13px] text-charcoal-muted bg-oatmeal/35 border border-sand-border/70 rounded-[12px] p-3">
              <img
                src={room.photos[1].dataUrl}
                alt="Second room angle used for layout context"
                referrerPolicy="no-referrer"
                className="w-16 h-12 rounded-[8px] object-cover border border-sand-border shrink-0"
              />
              <p>
                Your second room photo was also used to understand door swings, wall depth, and light direction.
              </p>
            </div>
          )}

          {photographedItems.length > 0 && (
            <div className="bg-oatmeal/35 border border-sand-border/70 rounded-[12px] p-3.5 space-y-2.5">
              <p className="text-[12px] font-medium text-charcoal">
                Referenced from your uploaded photos ({photographedItems.reduce((sum, e) => sum + e.photos.length, 0)})
              </p>
              <div className="flex flex-wrap gap-2.5">
                {photographedItems.map(({ item, photos }) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 bg-ivory border border-sand-border/80 rounded-[10px] pr-2.5 p-1"
                  >
                    <img
                      src={photos[0]}
                      alt={item.label}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-[7px] object-cover border border-sand-border/60 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-[12px] font-medium text-charcoal truncate max-w-[140px]">
                        {item.label}
                      </p>
                      {photos.length > 1 && (
                        <p className="text-[11px] text-charcoal-muted tabular-nums">
                          {photos.length} angles
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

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
              Keeps your uploaded room and furniture photos — or use Edit room / Edit items above to swap photos or sizes.
            </p>
          </form>
        </div>

        {/* Right: Plain-English placement tips + paint toggle */}
        <div className="lg:col-span-5 bg-ivory border border-sand-border rounded-[16px] p-6 md:p-7 shadow-warm-soft space-y-6">
          <div>
            <h2 className="font-display text-[24px] leading-snug font-medium text-charcoal">
              Where everything belongs
            </h2>
            <p className="text-[14px] text-charcoal-muted mt-1">
              Why this arrangement works with your real floor plan and light.
            </p>
          </div>

          <ul className="space-y-4">
            {result.placementTips.map((tip, index) => (
              <li
                key={index}
                className="flex items-start gap-3 text-[15px] leading-[1.6] text-charcoal"
              >
                <span className="text-[13px] font-semibold text-sage tabular-nums mt-0.5 shrink-0 w-5">
                  {index + 1}.
                </span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>

          {/* Paint refresh suggestion (only when allowPaint is true) */}
          {result.paintSuggestion && result.paintSuggestion.shades.length > 0 && (
            <div className="border-t border-sand-border/70 pt-5 space-y-3">
              <p className="text-[14px] font-semibold text-charcoal">
                Suggested wall paint refresh
              </p>
              {result.paintSuggestion.summary && (
                <p className="text-[14px] leading-relaxed text-charcoal-muted">
                  {result.paintSuggestion.summary}
                </p>
              )}
              <div className="space-y-2.5">
                {result.paintSuggestion.shades.map((shade) => (
                  <div
                    key={shade.name}
                    className="flex items-start gap-3 bg-linen/80 border border-sand-border/70 rounded-[12px] p-3"
                  >
                    <span
                      className="w-9 h-9 rounded-[8px] border border-charcoal/15 shrink-0 mt-0.5"
                      style={{ backgroundColor: shade.hex }}
                      aria-hidden="true"
                    />
                    <div className="text-[13px] leading-relaxed">
                      <p className="font-semibold text-charcoal">
                        {shade.name}{' '}
                        <span className="font-normal text-charcoal-muted">({shade.hex})</span>
                      </p>
                      <p className="text-charcoal-muted">{shade.reason}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Inline paint toggle */}
          <div className="border-t border-sand-border/70 pt-5">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-[14px] font-medium text-charcoal">
                  <PaintRoller className="w-4 h-4 text-sage shrink-0" aria-hidden="true" />
                  <span>Allowed to paint walls?</span>
                </div>
                <p className="text-[12px] text-charcoal-muted">
                  {room.allowPaint
                    ? 'On — click to keep original walls and regenerate'
                    : 'Off — click to try a paint refresh and regenerate'}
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
          </div>
        </div>
      </div>

      {/* 2-column grid directly below for the 2 SMALL FEATURES */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start mb-12">
        {/* Small Feature 1: Artwork placement guide */}
        <article className="bg-ivory border border-sand-border rounded-[16px] p-6 md:p-7 shadow-warm-soft">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-[10px] bg-oatmeal/75 flex items-center justify-center text-sage shrink-0">
              <Frame className="w-4 h-4" aria-hidden="true" />
            </div>
            <h2 className="font-display text-[24px] leading-snug font-medium text-charcoal">
              Artwork placement guide
            </h2>
          </div>
          <p className="text-[14px] text-charcoal-muted mb-5">
            Where to hang or lean your frames and mirrors—without risking your security deposit.
          </p>

          {result.artGuide.length > 0 ? (
            <div className="space-y-4">
              {result.artGuide.map((entry, idx) => (
                <div
                  key={`${entry.itemLabel}_${idx}`}
                  className="bg-oatmeal/45 border border-sand-border/80 rounded-[12px] p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-[19px] font-medium text-charcoal">
                      {entry.itemLabel}
                    </h3>
                    <span className="text-[13px] font-medium text-sage">
                      {entry.wallZone}
                    </span>
                  </div>
                  <div className="text-[13px] text-charcoal-muted space-y-1 tabular-nums">
                    <p>
                      <span className="font-medium text-charcoal">Height:</span>{' '}
                      {entry.hangingHeightInches}
                    </p>
                    <p>
                      <span className="font-medium text-charcoal">Spacing:</span>{' '}
                      {entry.spacingInches}
                    </p>
                    <p>
                      <span className="font-medium text-charcoal">Grouping:</span>{' '}
                      {entry.groupingTip}
                    </p>
                  </div>
                  <p className="text-[13px] leading-relaxed text-charcoal pt-2 border-t border-sand-border/60">
                    <span className="font-medium text-sage">Damage-free tip:</span>{' '}
                    {entry.mountingMethod}. {entry.damageFreeNote}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-oatmeal/35 border border-sand-border/70 rounded-[12px] p-5 text-[14px] leading-relaxed text-charcoal-muted">
              {artworkCount === 0
                ? 'You didn’t add any framed art or mirrors this time. If you decide to add some later, return to Step 2 and we’ll map out heights, spacing in inches, and damage-free rental mounting.'
                : 'Try centering your main piece at 57 inches from the floor, or 6–8 inches above your sofa back, using heavy-duty Command strips or leaning frames on a console.'}
            </div>
          )}
        </article>

        {/* Small Feature 2: What doesn't fit */}
        <article className="bg-ivory border border-sand-border rounded-[16px] p-6 md:p-7 shadow-warm-soft">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-[10px] bg-terracotta-soft flex items-center justify-center text-terracotta-deep shrink-0">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </div>
            <h2 className="font-display text-[24px] leading-snug font-medium text-charcoal">
              What doesn’t fit
            </h2>
          </div>
          <p className="text-[14px] text-charcoal-muted mb-5">
            {hasRoomDims
              ? 'A calm check on doors, closets, windows, radiators, and tight walkways based on your measurements.'
              : 'A calm visual check on doors, closets, windows, radiators, and walkways from your photos.'}
          </p>

          {result.clearanceFlags.length === 0 ? (
            <div className="bg-sage-soft border border-sage/25 rounded-[14px] p-6 flex items-start gap-3.5">
              <CheckCircle2 className="w-6 h-6 text-sage shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-display text-[20px] font-medium text-sage">
                  Everything fits with comfortable walking room.
                </p>
                <p className="text-[14px] leading-relaxed text-charcoal mt-1.5">
                  {hasRoomDims
                    ? `Based on your ${roomDimsDisplay} dimensions and the room photo, none of your pieces look like they will crowd a doorway, window, or radiator.`
                    : 'Based on your room photo and uploaded pieces, none of them look like they will crowd a doorway, window, or radiator.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {result.clearanceFlags.map((flag, idx) => (
                <div
                  key={`${flag.itemLabel}_${idx}`}
                  className="bg-terracotta-soft/55 border border-terracotta/35 rounded-[12px] p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-[19px] font-medium text-charcoal">
                      {flag.itemLabel}
                    </h3>
                    <span className="text-[12px] font-semibold text-terracotta-deep bg-ivory/90 px-2.5 py-0.5 rounded-full border border-terracotta/30">
                      {flag.issueType}
                    </span>
                  </div>
                  <p className="text-[14px] leading-relaxed text-charcoal">
                    {flag.explanation}
                  </p>
                  <p className="text-[14px] leading-relaxed text-charcoal-muted pt-1.5 border-t border-terracotta/20">
                    <span className="font-medium text-charcoal">Try instead:</span>{' '}
                    {flag.suggestion}
                  </p>
                </div>
              ))}
            </div>
          )}
        </article>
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
