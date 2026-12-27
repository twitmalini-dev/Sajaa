import { useEffect, useState } from 'react';
import { HomePage } from './components/HomePage';
import { Navbar } from './components/Navbar';
import { StepIndicator } from './components/StepIndicator';
import { StepOneRoom } from './components/StepOneRoom';
import { StepThreeMakeover } from './components/StepThreeMakeover';
import { StepTwoBelongings } from './components/StepTwoBelongings';
import {
  clearDraft,
  compressDataUrl,
  createEmptyDraft,
  loadDraft,
  saveDraft,
} from './lib/storage';
import type {
  AppView,
  BelongingItem,
  MakeoverResult,
  PaintColorChoice,
  RoomState,
  SajaaDraft,
  StudioStep,
} from './types';

export default function App() {
  const [draft, setDraft] = useState<SajaaDraft>(() => loadDraft());
  const [view, setView] = useState<AppView>('home');
  const [studioStep, setStudioStep] = useState<StudioStep>(1);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);

  // Persist draft automatically in browser localStorage under "sajaa_draft_v1"
  useEffect(() => {
    saveDraft(draft);
  }, [draft]);

  const hasSavedDraft =
    draft.room.photos.length > 0 ||
    draft.items.length > 0 ||
    Boolean(draft.latestResult?.afterImageUrl);

  const stepOneReady = draft.room.photos.length > 0;

  const maxReachableStep: StudioStep =
    draft.latestResult?.afterImageUrl || isGenerating || generationError
      ? 3
      : stepOneReady
      ? 2
      : 1;

  const handleNavigateHome = (sectionId?: string) => {
    setView('home');
    if (sectionId) {
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenStudio = () => {
    setView('studio');
    if (draft.latestResult?.afterImageUrl) {
      setStudioStep(3);
    } else if (stepOneReady && draft.items.length > 0) {
      setStudioStep(2);
    } else {
      setStudioStep(1);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRoomChange = (nextRoom: RoomState) => {
    setDraft((prev) => ({ ...prev, room: nextRoom }));
  };

  const handleItemsChange = (nextItems: BelongingItem[]) => {
    setDraft((prev) => ({ ...prev, items: nextItems }));
  };

  const runMakeover = async (
    overrideRoom?: RoomState,
    overrideItems?: BelongingItem[],
    editNote?: string
  ) => {
    const roomToUse = overrideRoom ?? draft.room;
    const itemsToUse = overrideItems ?? draft.items;
    setView('studio');
    setStudioStep(3);
    setIsGenerating(true);
    setGenerationError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 140_000);

    try {
      const response = await fetch('/api/makeover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room: roomToUse,
          items: itemsToUse,
          ...(editNote?.trim() ? { editNote: editNote.trim() } : {}),
        }),
        signal: controller.signal,
      });

      const data = (await response.json().catch(() => ({}))) as Partial<MakeoverResult> & {
        error?: string;
      };

      if (!response.ok || !data.afterImageUrl) {
        throw new Error(
          data.error ||
            'Something interrupted the room preview. Your photos and measurements are saved safely — please try again.'
        );
      }

      // Compress returned makeover image(s) slightly for reliable localStorage caching
      const rawViews =
        Array.isArray(data.afterViews) && data.afterViews.length > 0
          ? data.afterViews.filter(
              (v): v is { photoId: string; afterImageUrl: string } =>
                Boolean(v && typeof v.photoId === 'string' && typeof v.afterImageUrl === 'string' && v.afterImageUrl)
            )
          : [{ photoId: roomToUse.photos[0]?.id || 'photo_1', afterImageUrl: data.afterImageUrl }];

      const maxCachedDim = rawViews.length > 2 ? 960 : 1080;
      const cachedQuality = rawViews.length > 2 ? 0.72 : 0.78;
      const cachedViews = await Promise.all(
        rawViews.map(async (view) => {
          try {
            const compressed = await compressDataUrl(
              view.afterImageUrl,
              maxCachedDim,
              cachedQuality
            );
            return { photoId: view.photoId, afterImageUrl: compressed.dataUrl };
          } catch {
            return view;
          }
        })
      );

      const cachedAfterUrl = cachedViews[0]?.afterImageUrl || data.afterImageUrl;

      const nextResult: MakeoverResult = {
        afterImageUrl: cachedAfterUrl,
        afterViews: cachedViews,
        placementTips: Array.isArray(data.placementTips) ? data.placementTips : [],
        paintSuggestion: data.paintSuggestion ?? null,
        artGuide: Array.isArray(data.artGuide) ? data.artGuide : [],
        clearanceFlags: Array.isArray(data.clearanceFlags) ? data.clearanceFlags : [],
        generatedAt: data.generatedAt || new Date().toISOString(),
        generatedWithPaint: Boolean(data.generatedWithPaint),
        usedItemPhotoCount:
          typeof data.usedItemPhotoCount === 'number' ? data.usedItemPhotoCount : undefined,
        usedItemPhotoLabels: Array.isArray(data.usedItemPhotoLabels)
          ? data.usedItemPhotoLabels
          : undefined,
      };

      setDraft((prev) => ({
        ...prev,
        room: roomToUse,
        items: itemsToUse,
        latestResult: nextResult,
      }));
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setGenerationError(
          'That preview took a bit too long to arrive. Your photos and measurements are still saved here — please try again.'
        );
      } else {
        setGenerationError(
          err instanceof Error
            ? err.message
            : 'We could not finish your preview right now. Please try again.'
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsGenerating(false);
    }
  };

  const handleTogglePaintAndRegenerate = (nextAllowPaint: boolean) => {
    const nextRoom: RoomState = {
      ...draft.room,
      allowPaint: nextAllowPaint,
    };
    setDraft((prev) => ({ ...prev, room: nextRoom }));
    void runMakeover(nextRoom);
  };

  const handleSelectPaintColorAndRegenerate = (paintColor: PaintColorChoice | null) => {
    const nextRoom: RoomState = {
      ...draft.room,
      allowPaint: true,
      paintColor,
    };
    setDraft((prev) => ({ ...prev, room: nextRoom }));
    void runMakeover(nextRoom);
  };

  const handleStartNewRoom = () => {
    clearDraft();
    setDraft(createEmptyDraft());
    setGenerationError(null);
    setStudioStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-linen text-charcoal flex flex-col">
      <Navbar
        currentView={view}
        onNavigateHome={handleNavigateHome}
        onOpenStudio={handleOpenStudio}
      />

      {view === 'home' ? (
        <HomePage
          onOpenStudio={handleOpenStudio}
          hasSavedDraft={hasSavedDraft}
          onStartOver={() => {
            handleStartNewRoom();
            setView('studio');
          }}
        />
      ) : (
        <main className="flex-1 w-full">
          <StepIndicator
            currentStep={studioStep}
            maxReachableStep={maxReachableStep}
            onSelectStep={(step) => {
              setStudioStep(step);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            canStartOver={hasSavedDraft || Boolean(generationError)}
            onStartOver={handleStartNewRoom}
          />

          {studioStep === 1 && (
            <StepOneRoom
              room={draft.room}
              onChange={handleRoomChange}
              onNext={() => {
                setStudioStep(2);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}

          {studioStep === 2 && (
            <StepTwoBelongings
              room={draft.room}
              items={draft.items}
              onChangeItems={handleItemsChange}
              onBack={() => {
                setStudioStep(1);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onGenerate={(nextItems) => void runMakeover(undefined, nextItems)}
            />
          )}

          {studioStep === 3 && (
            <StepThreeMakeover
              room={draft.room}
              items={draft.items}
              result={draft.latestResult}
              isGenerating={isGenerating}
              error={generationError}
              onTogglePaintAndRegenerate={handleTogglePaintAndRegenerate}
              onSelectPaintColor={handleSelectPaintColorAndRegenerate}
              onRegenerate={() => void runMakeover()}
              onApplyEditNote={(note) => void runMakeover(undefined, undefined, note)}
              onEditRoom={() => {
                setStudioStep(1);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onAdjustItems={() => {
                setStudioStep(2);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onStartNewRoom={handleStartNewRoom}
            />
          )}
        </main>
      )}
    </div>
  );
}
