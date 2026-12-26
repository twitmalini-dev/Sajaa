import { useState } from 'react';
import { ArrowRight, Frame, ShieldCheck, Sparkles, Compass, RotateCcw } from 'lucide-react';

interface HomePageProps {
  onOpenStudio: () => void;
  hasSavedDraft: boolean;
  onStartOver: () => void;
}

export function HomePage({ onOpenStudio, hasSavedDraft, onStartOver }: HomePageProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);

  return (
    <main className="w-full">
      {/* Hero section */}
      <section className="max-w-[1200px] mx-auto px-6 md:px-10 pt-14 pb-20 md:pt-20 md:pb-28">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
          <div className="lg:col-span-7 space-y-7 animate-gentle-rise">
            <h1 className="font-display text-[40px] sm:text-[52px] lg:text-[60px] leading-[1.08] tracking-[-0.02em] font-medium text-charcoal">
              New place? Let’s make it feel like yours.
            </h1>
            <p className="text-[17px] md:text-[18px] leading-[1.65] text-charcoal-muted max-w-[54ch]">
              You have the furniture. You have the things you love. Let’s figure out where they belong.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onOpenStudio}
                className="inline-flex items-center gap-2.5 bg-sage hover:bg-sage-hover text-white text-[15px] md:text-[16px] font-medium px-7 py-3.5 rounded-[12px] shadow-warm-soft transition-all duration-150 cursor-pointer whitespace-nowrap"
              >
                <span>Let’s figure out my space</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              {hasSavedDraft && (
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="text-[14px] font-medium text-sage hover:text-sage-hover underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Continue your saved room
                  </button>
                  {!confirmingReset ? (
                    <button
                      type="button"
                      onClick={() => setConfirmingReset(true)}
                      className="inline-flex items-center gap-1.5 text-[14px] font-medium text-charcoal-muted hover:text-terracotta-deep transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Start over</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2.5 bg-terracotta-soft/75 border border-terracotta/35 px-3 py-1.5 rounded-[10px] text-[13px] whitespace-nowrap">
                      <span className="text-charcoal">Clear saved room?</span>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmingReset(false);
                          onStartOver();
                        }}
                        className="font-semibold text-terracotta-deep hover:underline cursor-pointer"
                      >
                        Yes, start over
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingReset(false)}
                        className="text-charcoal-muted hover:text-charcoal cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
            <p className="text-[13px] text-charcoal-muted pt-1">
              Make your new place feel like yours. No account needed, and your photos stay in your browser.
            </p>
          </div>

          {/* Right column: Clean warm botanical 3-step promise card (no fake photos or sliders) */}
          <div className="lg:col-span-5 animate-gentle-rise">
            <div className="bg-ivory border border-sand-border rounded-[16px] p-7 md:p-8 shadow-warm">
              <p className="text-[13px] font-medium text-sage mb-6">
                Three calm steps from boxes to belonging
              </p>

              <ol className="space-y-6">
                <li className="flex items-start gap-4">
                  <div className="w-11 h-11 rounded-[12px] bg-oatmeal/75 flex items-center justify-center shrink-0">
                    <svg
                      viewBox="0 0 28 28"
                      fill="none"
                      className="w-6 h-6 text-sage"
                      aria-hidden="true"
                    >
                      <rect
                        x="4"
                        y="6"
                        width="20"
                        height="16"
                        rx="2.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      />
                      <path
                        d="M9 12h10M9 16.5h6"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                      <path
                        d="M17.5 16.5h2.5v2.5"
                        stroke="#C98268"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                  <div className="pt-0.5">
                    <p className="font-display text-[19px] font-medium text-charcoal leading-snug">
                      Upload your room
                    </p>
                    <p className="text-[14px] leading-relaxed text-charcoal-muted mt-1">
                      Share one or two honest photos along with your room dimensions in feet and inches.
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-4 border-t border-sand-border/60 pt-6">
                  <div className="w-11 h-11 rounded-[12px] bg-oatmeal/75 flex items-center justify-center shrink-0">
                    <svg
                      viewBox="0 0 28 28"
                      fill="none"
                      className="w-6 h-6 text-sage"
                      aria-hidden="true"
                    >
                      <path
                        d="M5 17v-3.5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2V17"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                      <path
                        d="M4 15.5h20v4a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 4 19.5v-4Z"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      />
                      <path
                        d="M11 8.5h6"
                        stroke="#C98268"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                  <div className="pt-0.5">
                    <p className="font-display text-[19px] font-medium text-charcoal leading-snug">
                      Add what you’re bringing
                    </p>
                    <p className="text-[14px] leading-relaxed text-charcoal-muted mt-1">
                      List the sofa, bed, rug, and frames you already own—quick presets or your own photos.
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-4 border-t border-sand-border/60 pt-6">
                  <div className="w-11 h-11 rounded-[12px] bg-sage-soft flex items-center justify-center shrink-0">
                    <svg
                      viewBox="0 0 28 28"
                      fill="none"
                      className="w-6 h-6 text-sage"
                      aria-hidden="true"
                    >
                      <rect
                        x="5"
                        y="5"
                        width="18"
                        height="18"
                        rx="3"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      />
                      <line
                        x1="14"
                        y1="5"
                        x2="14"
                        y2="23"
                        stroke="#C98268"
                        strokeWidth="1.6"
                        strokeDasharray="2 2"
                      />
                      <circle cx="14" cy="14" r="2.2" fill="#D9B96E" />
                    </svg>
                  </div>
                  <div className="pt-0.5">
                    <p className="font-display text-[19px] font-medium text-charcoal leading-snug">
                      See it come together
                    </p>
                    <p className="text-[14px] leading-relaxed text-charcoal-muted mt-1">
                      Slide between your real empty room and a thoughtful layout built around your things.
                    </p>
                  </div>
                </li>
              </ol>

              {/* Minimal botanical floorplan rule accent */}
              <div className="mt-7 pt-5 border-t border-sand-border/60 flex items-center justify-between text-[12px] text-charcoal-muted">
                <span>Uses what you already own</span>
                <span aria-hidden="true" className="text-terracotta font-semibold">·</span>
                <span>Measured in ft &amp; in</span>
                <span aria-hidden="true" className="text-terracotta font-semibold">·</span>
                <span>Renter-friendly</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Empathy section */}
      <section className="w-full bg-oatmeal/55 border-y border-sand-border/60">
        <div className="max-w-[920px] mx-auto px-6 md:px-10 py-16 md:py-22 text-center">
          <h2 className="font-display text-[32px] sm:text-[38px] md:text-[42px] leading-[1.18] font-medium text-charcoal">
            We know the feeling.
          </h2>
          <p className="mt-6 text-[17px] md:text-[18px] leading-[1.75] text-charcoal-muted max-w-[60ch] mx-auto">
            New walls, familiar furniture, and a strange moment where the sofa suddenly looks twice as big as it did in your last apartment. Your framed prints are leaning along the baseboard waiting for a spot, and you’re still figuring out which way the room actually flows.
          </p>
          <p className="mt-5 font-display text-[20px] md:text-[22px] italic text-sage">
            Before you buy, sell or move anything, let’s see what else is possible.
          </p>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="max-w-[1200px] mx-auto px-6 md:px-10 py-20 md:py-24 scroll-mt-20">
        <div className="max-w-[620px] mb-12">
          <h2 className="font-display text-[32px] sm:text-[38px] md:text-[42px] leading-[1.16] font-medium text-charcoal">
            How it works
          </h2>
          <p className="mt-3 text-[16px] md:text-[17px] leading-[1.6] text-charcoal-muted">
            Practical pacing, zero guesswork, and no heavy lifting before you feel confident.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
          <article className="bg-ivory border border-sand-border rounded-[16px] p-7 md:p-8 shadow-warm-soft flex flex-col">
            <span className="text-[13px] font-medium text-terracotta-deep mb-4 tabular-nums">
              01
            </span>
            <h3 className="font-display text-[24px] leading-[1.25] font-medium text-charcoal">
              Show us your room.
            </h3>
            <p className="mt-3 text-[15px] leading-[1.65] text-charcoal-muted">
              Snap a wide photo from the doorway or a corner. Add your length, width, and any doors, closets, windows, or radiators we should work around.
            </p>
          </article>

          <article className="bg-ivory border border-sand-border rounded-[16px] p-7 md:p-8 shadow-warm-soft flex flex-col">
            <span className="text-[13px] font-medium text-terracotta-deep mb-4 tabular-nums">
              02
            </span>
            <h3 className="font-display text-[24px] leading-[1.25] font-medium text-charcoal">
              Tell us what you’re bringing.
            </h3>
            <p className="mt-3 text-[15px] leading-[1.65] text-charcoal-muted">
              Tap quick presets or upload photos of your own furniture, rugs, curtains, and artwork. Only furniture dimensions are required so we can keep the scale honest.
            </p>
          </article>

          <article className="bg-ivory border border-sand-border rounded-[16px] p-7 md:p-8 shadow-warm-soft flex flex-col">
            <span className="text-[13px] font-medium text-terracotta-deep mb-4 tabular-nums">
              03
            </span>
            <h3 className="font-display text-[24px] leading-[1.25] font-medium text-charcoal">
              Explore how it could all come together.
            </h3>
            <p className="mt-3 text-[15px] leading-[1.65] text-charcoal-muted">
              Preview your actual room rearranged with your belongings, along with friendly placement notes, artwork guidance, and any tight clearance spots to watch.
            </p>
          </article>
        </div>
      </section>

      {/* What sajaa. helps with */}
      <section id="what-it-helps-with" className="w-full bg-ivory border-y border-sand-border/70 scroll-mt-20">
        <div className="max-w-[1200px] mx-auto px-6 md:px-10 py-20 md:py-24">
          <div className="max-w-[620px] mb-12">
            <h2 className="font-display text-[32px] sm:text-[38px] md:text-[42px] leading-[1.16] font-medium text-charcoal">
              What sajaa. helps with
            </h2>
            <p className="mt-3 text-[16px] md:text-[17px] leading-[1.6] text-charcoal-muted">
              The small details that turn a blank rental into a calm home you recognize as yours.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            <article className="bg-oatmeal/55 border border-sand-border/80 rounded-[16px] p-7 md:p-8">
              <div className="w-10 h-10 rounded-[10px] bg-ivory flex items-center justify-center mb-5 text-sage">
                <Frame className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-[22px] leading-[1.28] font-medium text-charcoal">
                Find a place for your art
              </h3>
              <p className="mt-3 text-[15px] leading-[1.65] text-charcoal-muted">
                Get practical advice on grouping frames and mirrors, hanging height and spacing in inches, and damage-free rental mounting that protects your deposit.
              </p>
            </article>

            <article className="bg-oatmeal/55 border border-sand-border/80 rounded-[16px] p-7 md:p-8">
              <div className="w-10 h-10 rounded-[10px] bg-ivory flex items-center justify-center mb-5 text-terracotta-deep">
                <Compass className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-[22px] leading-[1.28] font-medium text-charcoal">
                Mind the awkward bits
              </h3>
              <p className="mt-3 text-[15px] leading-[1.65] text-charcoal-muted">
                Catch doorways, closet swings, low windows, and radiators before you drag a sofa across the floor—paired with realistic backup spots when things run tight.
              </p>
            </article>

            <article className="bg-oatmeal/55 border border-sand-border/80 rounded-[16px] p-7 md:p-8">
              <div className="w-10 h-10 rounded-[10px] bg-ivory flex items-center justify-center mb-5 text-sage">
                <Sparkles className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-[22px] leading-[1.28] font-medium text-charcoal">
                Make the room feel complete
              </h3>
              <p className="mt-3 text-[15px] leading-[1.65] text-charcoal-muted">
                See how your rugs, linen curtains, throws, and accent cushions soften the room and tie your existing pieces together—with an optional paint refresh if your lease allows.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Privacy reassurance note */}
      <section className="max-w-[1200px] mx-auto px-6 md:px-10 pt-16 pb-4">
        <div className="max-w-[780px] mx-auto bg-sage-soft/75 border border-sage/20 rounded-[14px] px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="w-9 h-9 rounded-[10px] bg-ivory flex items-center justify-center shrink-0 text-sage">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="text-[15px] leading-relaxed text-charcoal">
            <span className="font-semibold">Your home photos are personal. We treat them that way.</span>{' '}
            Your photos, measurements, and latest draft are saved locally in your browser—no sign-up, no public gallery, and nothing kept on our servers after your preview is created.
          </p>
        </div>
      </section>

      {/* Emotional close + CTA */}
      <section className="max-w-[1200px] mx-auto px-6 md:px-10 py-20 md:py-24 text-center">
        <h2 className="font-display text-[34px] sm:text-[42px] md:text-[48px] leading-[1.14] font-medium text-charcoal max-w-[18ch] mx-auto">
          A little rearranging. A whole new feeling.
        </h2>
        <div className="mt-8">
          <button
            type="button"
            onClick={onOpenStudio}
            className="inline-flex items-center gap-2.5 bg-sage hover:bg-sage-hover text-white text-[16px] font-medium px-8 py-4 rounded-[12px] shadow-warm-soft transition-all duration-150 cursor-pointer whitespace-nowrap"
          >
            <span>Let’s figure out my space</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-sand-border/80 bg-linen">
        <div className="max-w-[1200px] mx-auto px-6 md:px-10 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[14px] text-charcoal-muted">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-[22px] font-semibold text-sage">sajaa.</span>
            <span>Make your new place feel like yours.</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={onOpenStudio}
              className="hover:text-sage transition-colors cursor-pointer"
            >
              The Studio
            </button>
            <span>Saved locally in your browser</span>
          </div>
        </div>
      </footer>
    </main>
  );
}
