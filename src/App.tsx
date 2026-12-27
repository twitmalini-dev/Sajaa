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
  const [isGeneratingSecondView, setIsGeneratingSecondView] = useState(false);
  const [secondViewError, setSecondViewError] = useState<string | null>(null);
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

  const requestSingleView = async (args: {
    room: RoomState;
    photoIndex: number;
    items: BelongingItem[];
    editNote?: string;
    referenceViewUrl?: string;
    referenceViewLabel?: string;
  }): Promise<Partial<MakeoverResult> & { afterImageUrl: string }> => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 90_000);
    const targetPhoto = args.room.photos[args.photoIndex];
    try {
      const response = await fetch('/api/makeover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room: {
            ...args.room,
            viewLabel: targetPhoto.label?.trim() || `View ${args.photoIndex + 1}`,
            ...(args.referenceViewUrl
              ? {
                  referenceViewUrl: args.referenceViewUrl,
                  referenceViewLabel: args.referenceViewLabel || 'View 1',
                }
              : {}),
            photos: [targetPhoto],
          },
          items: args.items,
          ...(args.editNote?.trim() ? { editNote: args.editNote.trim() } : {}),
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

      return data as Partial<MakeoverResult> & { afterImageUrl: string };
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const runSecondView = async (
    roomToUse: RoomState,
    itemsToUse: BelongingItem[],
    firstViewAfterUrl: string,
    editNote?: string
  ) => {
    if (roomToUse.photos.length < 2) return;
    setIsGeneratingSecondView(true);
    setSecondViewError(null);
    try {
      let refDataUrl: string | undefined;
      try {
        const compressedRef = await compressDataUrl(firstViewAfterUrl, 960, 0.72);
        refDataUrl = compressedRef.dataUrl;
      } catch {
        // Fallback: if recompressing fails (e.g. CORS external URL), proceed without inline ref
        if (firstViewAfterUrl.startsWith('data:image/')) {
          refDataUrl = firstViewAfterUrl;
        }
      }

      const secondData = await requestSingleView({
        room: roomToUse,
        photoIndex: 1,
        items: itemsToUse,
        editNote,
        referenceViewUrl: refDataUrl,
        referenceViewLabel: roomToUse.photos[0].label?.trim() || 'View 1',
      });

      let secondAfterUrl = secondData.afterImageUrl;
      try {
        const compressed = await compressDataUrl(secondData.afterImageUrl, 1200, 0.8);
        secondAfterUrl = compressed.dataUrl;
      } catch {
        // Keep original URL if recompression isn't needed or fails
      }

      setDraft((prev) => {
        if (!prev.latestResult) return prev;
        const viewTwoPhotoId = roomToUse.photos[1].id;
        const existingViews = (prev.latestResult.afterViews ?? []).filter(
          (v) => v.photoId !== viewTwoPhotoId
        );
        return {
          ...prev,
          latestResult: {
            ...prev.latestResult,
            afterViews: [
              ...existingViews,
              {
                photoId: viewTwoPhotoId,
                afterImageUrl: secondAfterUrl,
              },
            ],
          },
        };
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setSecondViewError('View 2 took too long to finish. Click retry to generate just View 2.');
      } else {
        setSecondViewError(
          err instanceof Error ? err.message : 'Could not finish View 2. Please try again.'
        );
      }
    } finally {
      setIsGeneratingSecondView(false);
    }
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
    setIsGeneratingSecondView(false);
    setSecondViewError(null);
    setGenerationError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    let firstViewAfterUrl = '';
    try {
      const firstData = await requestSingleView({
        room: roomToUse,
        photoIndex: 0,
        items: itemsToUse,
        editNote,
      });

      firstViewAfterUrl = firstData.afterImageUrl;
      try {
        const compressed = await compressDataUrl(firstData.afterImageUrl, 1200, 0.8);
        firstViewAfterUrl = compressed.dataUrl;
      } catch {
        // Keep original dataUrl if recompression isn't needed or fails
      }

      const nextResult: MakeoverResult = {
        afterImageUrl: firstViewAfterUrl,
        afterViews: [
          {
            photoId: roomToUse.photos[0]?.id || 'photo_1',
            afterImageUrl: firstViewAfterUrl,
          },
        ],
        placementTips: Array.isArray(firstData.placementTips) ? firstData.placementTips : [],
        paintSuggestion: firstData.paintSuggestion ?? null,
        artGuide: Array.isArray(firstData.artGuide) ? firstData.artGuide : [],
        clearanceFlags: Array.isArray(firstData.clearanceFlags) ? firstData.clearanceFlags : [],
        generatedAt: firstData.generatedAt || new Date().toISOString(),
        generatedWithPaint: Boolean(firstData.generatedWithPaint),
        usedItemPhotoCount:
          typeof firstData.usedItemPhotoCount === 'number'
            ? firstData.usedItemPhotoCount
            : undefined,
        usedItemPhotoLabels: Array.isArray(firstData.usedItemPhotoLabels)
          ? firstData.usedItemPhotoLabels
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
      setIsGenerating(false);
      return;
    }

    setIsGenerating(false);

    if (roomToUse.photos.length >= 2 && firstViewAfterUrl) {
      await runSecondView(roomToUse, itemsToUse, firstViewAfterUrl, editNote);
    }
  };

  const handleRetrySecondView = () => {
    const firstPhotoId = draft.room.photos[0]?.id;
    const firstViewUrl =
      draft.latestResult?.afterViews?.find((v) => v.photoId === firstPhotoId)?.afterImageUrl ||
      draft.latestResult?.afterImageUrl;
    if (!firstViewUrl || draft.room.photos.length < 2) {
      void runMakeover();
      return;
    }
    void runSecondView(draft.room, draft.items, firstViewUrl);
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
    setIsGeneratingSecondView(false);
    setSecondViewError(null);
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
              isGeneratingSecondView={isGeneratingSecondView}
              secondViewError={secondViewError}
              onRetrySecondView={handleRetrySecondView}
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
