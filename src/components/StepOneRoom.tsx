import { useRef, useState } from 'react';
import { ArrowRight, ImagePlus, PaintRoller, Trash2, UploadCloud } from 'lucide-react';
import { OBSTACLE_OPTIONS, PAINT_SWATCHES, ROOM_TYPES } from '../lib/presets';
import { compressImageFile, computeRoomSqFt, createId } from '../lib/storage';
import type { ObstacleOption, RoomPhoto, RoomState } from '../types';

interface StepOneRoomProps {
  room: RoomState;
  onChange: (next: RoomState) => void;
  onNext: () => void;
}

const MAX_ROOM_PHOTOS = 4;
const WALL_LABEL_PLACEHOLDERS = [
  'e.g. Main wall / window side',
  'e.g. Opposite wall / entry door',
  'e.g. Left corner angle',
  'e.g. Right corner angle',
];

export function StepOneRoom({ room, onChange, onNext }: StepOneRoomProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const areaSqFt = computeRoomSqFt(room);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);
    setValidationError(null);

    const remainingSlots = MAX_ROOM_PHOTOS - room.photos.length;
    if (remainingSlots <= 0) {
      setUploadError(`You can add up to ${MAX_ROOM_PHOTOS} photos of this room. Remove one to replace it.`);
      return;
    }

    const candidates = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (candidates.length === 0) {
      setUploadError('Please choose a JPG, PNG, or WebP photo of your room.');
      return;
    }

    setIsProcessing(true);
    try {
      const added: RoomPhoto[] = [];
      for (const file of candidates.slice(0, remainingSlots)) {
        const compressed = await compressImageFile(file, 1000, 0.76);
        added.push({
          id: createId('room_photo'),
          name: file.name,
          label: '',
          dataUrl: compressed.dataUrl,
          width: compressed.width,
          height: compressed.height,
        });
      }
      const nextPhotos = [...room.photos, ...added];
      const hasValidPrimary = nextPhotos.some((p) => p.id === room.primaryPhotoId);
      onChange({
        ...room,
        primaryPhotoId: hasValidPrimary ? room.primaryPhotoId : nextPhotos[0]?.id,
        photos: nextPhotos,
      });
    } catch {
      setUploadError('We could not read one of those photos. Please try another image file.');
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const removePhoto = (photoId: string) => {
    const nextPhotos = room.photos.filter((p) => p.id !== photoId);
    onChange({
      ...room,
      primaryPhotoId:
        room.primaryPhotoId === photoId ? nextPhotos[0]?.id : room.primaryPhotoId,
      photos: nextPhotos,
    });
  };

  const selectPrimaryPhoto = (photoId: string) => {
    onChange({
      ...room,
      primaryPhotoId: photoId,
    });
  };

  const updatePhotoLabel = (photoId: string, label: string) => {
    onChange({
      ...room,
      photos: room.photos.map((p) => (p.id === photoId ? { ...p, label } : p)),
    });
  };

  const toggleObstacle = (obstacle: ObstacleOption) => {
    const exists = room.obstacles.includes(obstacle);
    onChange({
      ...room,
      obstacles: exists
        ? room.obstacles.filter((o) => o !== obstacle)
        : [...room.obstacles, obstacle],
    });
  };

  const updateNumberField = (
    field: 'lengthFt' | 'lengthIn' | 'widthFt' | 'widthIn' | 'heightFt' | 'heightIn',
    raw: string
  ) => {
    setValidationError(null);
    const parsed = raw === '' ? 0 : Math.max(0, Math.floor(Number(raw) || 0));
    const clamped = field.endsWith('In') ? Math.min(11, parsed) : Math.min(99, parsed);
    onChange({
      ...room,
      [field]: clamped,
    });
  };

  const handleContinue = () => {
    if (room.photos.length === 0) {
      setValidationError('Please upload at least 1 real photo of your room so we can build around your space.');
      return;
    }
    setValidationError(null);
    onNext();
  };

  return (
    <section className="max-w-[1200px] mx-auto px-6 md:px-10 py-10 md:py-14 animate-gentle-rise">
      <div className="max-w-[660px] mb-10">
        <h1 className="font-display text-[34px] md:text-[42px] leading-[1.16] font-medium text-charcoal">
          Show us your room
        </h1>
        <p className="mt-2.5 text-[16px] leading-relaxed text-charcoal-muted">
          An honest photo from the doorway or a corner works best—no tidying required. Everything stays saved in your browser.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left column: Photo upload */}
        <div className="lg:col-span-6 space-y-5">
          <div className="bg-ivory border border-sand-border rounded-[16px] p-6 md:p-7 shadow-warm-soft">
            <div className="flex items-baseline justify-between gap-4 mb-4">
              <h2 className="font-display text-[22px] font-medium text-charcoal">
                Room photos
              </h2>
              <span className="text-[13px] text-charcoal-muted tabular-nums">
                {room.photos.length} / {MAX_ROOM_PHOTOS} added
              </span>
            </div>

            {room.photos.length < MAX_ROOM_PHOTOS && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  void handleFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                aria-label="Upload room photos"
                className={`border-2 border-dashed rounded-[14px] p-8 md:p-10 text-center transition-colors cursor-pointer ${
                  isDragging
                    ? 'border-sage bg-sage-soft/60'
                    : 'border-sand-border bg-linen/75 hover:border-sage/70 hover:bg-oatmeal/35'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleFiles(e.target.files)}
                />
                <div className="w-12 h-12 rounded-[12px] bg-ivory border border-sand-border/80 flex items-center justify-center mx-auto mb-4 text-sage">
                  {room.photos.length === 0 ? (
                    <UploadCloud className="w-6 h-6" aria-hidden="true" />
                  ) : (
                    <ImagePlus className="w-6 h-6" aria-hidden="true" />
                  )}
                </div>
                <p className="text-[16px] font-medium text-charcoal">
                  {isProcessing
                    ? 'Preparing your photo…'
                    : room.photos.length === 0
                    ? 'Drag & drop 1–4 room photos here'
                    : 'Add another angle for context (optional)'}
                </p>
                <p className="text-[14px] text-charcoal-muted mt-1.5">
                  Extra photos help us understand the room — we’ll generate one makeover on your chosen main photo
                </p>
              </div>
            )}

            {uploadError && (
              <p role="alert" className="mt-3 text-[14px] text-terracotta-deep">
                {uploadError}
              </p>
            )}

            {room.photos.length > 0 && (
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {room.photos.map((photo, index) => {
                  const effectivePrimaryId = room.primaryPhotoId ?? room.photos[0]?.id;
                  const isMain = photo.id === effectivePrimaryId;
                  return (
                    <div
                      key={photo.id}
                      className={`relative rounded-[12px] overflow-hidden border bg-oatmeal/40 group transition-colors ${
                        isMain && room.photos.length > 1
                          ? 'border-sage ring-1 ring-sage/35'
                          : 'border-sand-border'
                      }`}
                    >
                      <img
                        src={photo.dataUrl}
                        alt={photo.label?.trim() || `Room photo ${index + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full aspect-[4/3] object-cover"
                      />
                      <div className="p-2.5 bg-ivory space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          {room.photos.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => selectPrimaryPhoto(photo.id)}
                              className={`text-[12px] font-semibold transition-colors cursor-pointer ${
                                isMain
                                  ? 'text-sage'
                                  : 'text-charcoal-muted hover:text-charcoal underline underline-offset-2'
                              }`}
                            >
                              {isMain ? 'Main makeover photo' : 'Use for makeover'}
                            </button>
                          ) : (
                            <span className="text-[12px] font-semibold text-charcoal">
                              Main makeover photo
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => removePhoto(photo.id)}
                            className="inline-flex items-center gap-1 text-[12px] text-charcoal-muted hover:text-terracotta-deep transition-colors cursor-pointer shrink-0"
                            aria-label={`Remove photo ${index + 1}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Remove</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          maxLength={40}
                          value={photo.label ?? ''}
                          onChange={(e) => updatePhotoLabel(photo.id, e.target.value)}
                          placeholder={WALL_LABEL_PLACEHOLDERS[index] || 'e.g. Wall name (optional)'}
                          aria-label={`Label for photo ${index + 1}`}
                          className="w-full h-9 px-2.5 rounded-[8px] border border-sand-border bg-linen/70 text-[12px] text-charcoal focus:border-sage focus:bg-ivory transition-colors"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <p className="text-[13px] leading-relaxed text-charcoal-muted px-1">
            Tip: Upload multiple angles so we can see doorways, windows, and walls. Pick whichever photo you’d like transformed — we’ll generate one clean, consistent makeover view.
          </p>
        </div>

        {/* Right column: Dimensions, room type, obstacles, paint toggle */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-ivory border border-sand-border rounded-[16px] p-6 md:p-7 shadow-warm-soft space-y-7">
            {/* Dimensions */}
            <div>
              <div className="mb-4">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="font-display text-[22px] font-medium text-charcoal">
                    Room dimensions
                  </h2>
                  {areaSqFt > 0 && (
                    <span className="text-[13px] text-sage font-medium tabular-nums">
                      About {areaSqFt} sq ft
                    </span>
                  )}
                </div>
                <p className="text-[13px] text-charcoal-muted mt-1">
                  Optional — leave blank if you just want to work from your photos.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-[14px] font-medium text-charcoal mb-2">
                    Room length <span className="text-[13px] font-normal text-charcoal-muted">(optional)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        max={99}
                        inputMode="numeric"
                        value={room.lengthFt || ''}
                        onChange={(e) => updateNumberField('lengthFt', e.target.value)}
                        placeholder="0"
                        aria-label="Room length in feet"
                        className="w-full h-11 pl-3.5 pr-9 rounded-[10px] border border-sand-border bg-linen/70 text-[15px] text-charcoal tabular-nums focus:border-sage focus:bg-ivory transition-colors"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-charcoal-muted pointer-events-none">
                        ft
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        max={11}
                        inputMode="numeric"
                        value={room.lengthIn || ''}
                        onChange={(e) => updateNumberField('lengthIn', e.target.value)}
                        placeholder="0"
                        aria-label="Room length in inches"
                        className="w-full h-11 pl-3.5 pr-9 rounded-[10px] border border-sand-border bg-linen/70 text-[15px] text-charcoal tabular-nums focus:border-sage focus:bg-ivory transition-colors"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-charcoal-muted pointer-events-none">
                        in
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[14px] font-medium text-charcoal mb-2">
                    Room width <span className="text-[13px] font-normal text-charcoal-muted">(optional)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        max={99}
                        inputMode="numeric"
                        value={room.widthFt || ''}
                        onChange={(e) => updateNumberField('widthFt', e.target.value)}
                        placeholder="0"
                        aria-label="Room width in feet"
                        className="w-full h-11 pl-3.5 pr-9 rounded-[10px] border border-sand-border bg-linen/70 text-[15px] text-charcoal tabular-nums focus:border-sage focus:bg-ivory transition-colors"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-charcoal-muted pointer-events-none">
                        ft
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        max={11}
                        inputMode="numeric"
                        value={room.widthIn || ''}
                        onChange={(e) => updateNumberField('widthIn', e.target.value)}
                        placeholder="0"
                        aria-label="Room width in inches"
                        className="w-full h-11 pl-3.5 pr-9 rounded-[10px] border border-sand-border bg-linen/70 text-[15px] text-charcoal tabular-nums focus:border-sage focus:bg-ivory transition-colors"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-charcoal-muted pointer-events-none">
                        in
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 max-w-[260px]">
                <label className="block text-[14px] font-medium text-charcoal mb-2">
                  Ceiling height <span className="text-[13px] font-normal text-charcoal-muted">(optional)</span>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="relative">
                    <input
                      type="number"
                      min={6}
                      max={30}
                      inputMode="numeric"
                      value={room.heightFt || ''}
                      onChange={(e) => updateNumberField('heightFt', e.target.value)}
                      placeholder="8"
                      aria-label="Ceiling height in feet"
                      className="w-full h-11 pl-3.5 pr-9 rounded-[10px] border border-sand-border bg-linen/70 text-[15px] text-charcoal tabular-nums focus:border-sage focus:bg-ivory transition-colors"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-charcoal-muted pointer-events-none">
                      ft
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={11}
                      inputMode="numeric"
                      value={room.heightIn || ''}
                      onChange={(e) => updateNumberField('heightIn', e.target.value)}
                      placeholder="0"
                      aria-label="Ceiling height in inches"
                      className="w-full h-11 pl-3.5 pr-9 rounded-[10px] border border-sand-border bg-linen/70 text-[15px] text-charcoal tabular-nums focus:border-sage focus:bg-ivory transition-colors"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-charcoal-muted pointer-events-none">
                      in
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Room type */}
            <div className="border-t border-sand-border/60 pt-6">
              <p className="text-[14px] font-medium text-charcoal mb-3">Room type</p>
              <div className="flex flex-wrap gap-2">
                {ROOM_TYPES.map((type) => {
                  const active = room.type === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => onChange({ ...room, type })}
                      className={`px-4 py-2 rounded-[10px] text-[14px] font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                        active
                          ? 'bg-sage text-white border-sage'
                          : 'bg-linen/80 text-charcoal border-sand-border hover:bg-oatmeal/60'
                      }`}
                    >
                      {type}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Obstacles */}
            <div className="border-t border-sand-border/60 pt-6">
              <p className="text-[14px] font-medium text-charcoal mb-1">
                Things to keep clear <span className="text-[13px] font-normal text-charcoal-muted">(optional)</span>
              </p>
              <p className="text-[13px] text-charcoal-muted mb-3.5">
                Check anything we should be careful not to block.
              </p>
              <div className="grid grid-cols-2 gap-3">
                {OBSTACLE_OPTIONS.map((obstacle) => {
                  const checked = room.obstacles.includes(obstacle);
                  return (
                    <label
                      key={obstacle}
                      className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] border text-[14px] cursor-pointer transition-colors ${
                        checked
                          ? 'bg-oatmeal/75 border-sage/50 text-charcoal font-medium'
                          : 'bg-linen/60 border-sand-border/80 text-charcoal-muted hover:text-charcoal hover:bg-oatmeal/35'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleObstacle(obstacle)}
                        className="w-4 h-4 accent-[#53684F] rounded cursor-pointer"
                      />
                      <span>{obstacle}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Allowed to paint toggle */}
            <div className="border-t border-sand-border/60 pt-6">
              <div className="flex items-start justify-between gap-5">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <PaintRoller className="w-4 h-4 text-sage shrink-0" aria-hidden="true" />
                    <span className="text-[15px] font-medium text-charcoal">
                      Allowed to paint walls?
                    </span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-charcoal-muted">
                    {room.allowPaint
                      ? 'Open to a paint refresh — we can suggest a calm, cohesive wall color.'
                      : 'Keep current walls — renter-friendly. Your wall color stays just as it is.'}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={room.allowPaint}
                  aria-label="Allowed to paint walls?"
                  onClick={() => onChange({ ...room, allowPaint: !room.allowPaint })}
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
                <div className="mt-4 pt-4 border-t border-sand-border/50 space-y-2.5">
                  <p className="text-[13px] font-medium text-charcoal">
                    Pick a wall paint color (applied in your makeover)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onChange({ ...room, paintColor: null })}
                      className={`px-3 py-1.5 rounded-[10px] text-[13px] border transition-colors cursor-pointer ${
                        !room.paintColor
                          ? 'bg-sage-soft border-sage text-sage font-medium'
                          : 'bg-linen/70 border-sand-border text-charcoal-muted hover:text-charcoal'
                      }`}
                    >
                      Suggest for me
                    </button>
                    {PAINT_SWATCHES.map((swatch) => {
                      const active = room.paintColor?.hex === swatch.hex;
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          onClick={() => onChange({ ...room, paintColor: swatch })}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-[10px] text-[13px] border transition-colors cursor-pointer ${
                            active
                              ? 'bg-sage-soft border-sage text-charcoal font-medium'
                              : 'bg-linen/70 border-sand-border text-charcoal-muted hover:text-charcoal'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-charcoal/20 shrink-0"
                            style={{ backgroundColor: swatch.hex }}
                            aria-hidden="true"
                          />
                          <span>{swatch.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {validationError && (
            <div
              role="alert"
              className="bg-terracotta-soft border border-terracotta/40 text-charcoal rounded-[12px] px-4 py-3 text-[14px]"
            >
              {validationError}
            </div>
          )}

          <div className="flex items-center justify-end pt-1">
            <button
              type="button"
              onClick={handleContinue}
              className="inline-flex items-center gap-2 bg-sage hover:bg-sage-hover text-white text-[15px] font-medium px-6 py-3.5 rounded-[12px] shadow-warm-soft transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Next: Add what you’re bringing</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
