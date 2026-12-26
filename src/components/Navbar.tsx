import type { AppView } from '../types';

interface NavbarProps {
  currentView: AppView;
  onNavigateHome: (sectionId?: string) => void;
  onOpenStudio: () => void;
}

export function Navbar({ currentView, onNavigateHome, onOpenStudio }: NavbarProps) {
  return (
    <header className="w-full border-b border-sand-border/70 bg-linen/95 backdrop-blur-sm sticky top-0 z-30">
      <div className="max-w-[1200px] mx-auto px-6 md:px-10 h-[72px] flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onNavigateHome()}
          className="font-display text-[28px] leading-none font-semibold tracking-tight text-sage hover:text-sage-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="sajaa. home"
        >
          sajaa.
        </button>

        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-5 sm:gap-8 text-[14px] md:text-[15px] font-medium text-charcoal"
        >
          <button
            type="button"
            onClick={() => onNavigateHome('how-it-works')}
            className="hidden sm:inline-block hover:text-sage transition-colors underline-offset-4 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            How it works
          </button>
          <button
            type="button"
            onClick={() => onNavigateHome('what-it-helps-with')}
            className="hidden sm:inline-block hover:text-sage transition-colors underline-offset-4 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            What it helps with
          </button>
          <button
            type="button"
            onClick={onOpenStudio}
            className={`px-4 py-2 rounded-[10px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentView === 'studio'
                ? 'bg-sage-soft text-sage font-semibold'
                : 'text-sage hover:bg-oatmeal/60 font-semibold'
            }`}
          >
            The Studio
          </button>
        </nav>
      </div>
    </header>
  );
}
