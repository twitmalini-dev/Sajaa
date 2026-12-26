import { useState } from 'react';
import { ArrowRight, Check, RotateCcw } from 'lucide-react';
import type { StudioStep } from '../types';

interface StepIndicatorProps {
  currentStep: StudioStep;
  maxReachableStep: StudioStep;
  onSelectStep: (step: StudioStep) => void;
  canStartOver: boolean;
  onStartOver: () => void;
}

const STEPS: Array<{ step: StudioStep; label: string }> = [
  { step: 1, label: '1. Your room' },
  { step: 2, label: '2. Your belongings' },
  { step: 3, label: '3. Your makeover' },
];

export function StepIndicator({
  currentStep,
  maxReachableStep,
  onSelectStep,
  canStartOver,
  onStartOver,
}: StepIndicatorProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);

  return (
    <nav
      aria-label="Studio progress"
      className="w-full border-b border-sand-border/70 bg-ivory/75"
    >
      <div className="max-w-[1200px] mx-auto px-6 md:px-10 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 sm:gap-4 overflow-x-auto">
          {STEPS.map((item, idx) => {
            const isActive = item.step === currentStep;
            const isCompleted = item.step < currentStep;
            const isClickable = item.step <= maxReachableStep;

            return (
              <div key={item.step} className="flex items-center gap-2 sm:gap-4 shrink-0">
                <button
                  type="button"
                  disabled={!isClickable}
                  onClick={() => isClickable && onSelectStep(item.step)}
                  className={`inline-flex items-center gap-2 text-[14px] md:text-[15px] py-1.5 px-3 rounded-[10px] transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-sage-soft text-sage font-semibold'
                      : isCompleted
                      ? 'text-sage hover:bg-oatmeal/50 font-medium cursor-pointer'
                      : isClickable
                      ? 'text-charcoal-muted hover:text-charcoal font-medium cursor-pointer'
                      : 'text-charcoal-muted/60 cursor-not-allowed'
                  }`}
                  aria-current={isActive ? 'step' : undefined}
                >
                  {isCompleted && <Check className="w-3.5 h-3.5 text-sage shrink-0" aria-hidden="true" />}
                  <span>{item.label}</span>
                </button>

                {idx < STEPS.length - 1 && (
                  <ArrowRight
                    className="w-3.5 h-3.5 text-sand-border shrink-0"
                    aria-hidden="true"
                  />
                )}
              </div>
            );
          })}
        </div>

        {canStartOver && (
          <div className="shrink-0">
            {!confirmingReset ? (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-[13px] font-medium text-charcoal-muted hover:text-terracotta-deep hover:bg-terracotta-soft/50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Start over</span>
              </button>
            ) : (
              <div className="flex items-center gap-2.5 bg-terracotta-soft/75 border border-terracotta/35 px-3 py-1.5 rounded-[10px] text-[13px] whitespace-nowrap">
                <span className="text-charcoal">Clear room?</span>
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
    </nav>
  );
}
