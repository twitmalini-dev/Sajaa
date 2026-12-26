import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Armchair,
  Check,
  Frame,
  ImagePlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ITEM_PRESETS, type ItemPreset } from '../lib/presets';
import {
  compressImageFile,
  createId,
  formatItemDimensions,
  getItemPhotos,
  toTotalInches,
} from '../lib/storage';
import type { BelongingItem, ItemCategory, RoomState } from '../types';

const MAX_PHOTOS_PER_ITEM = 4;

interface StepTwoBelongingsProps {
  room: RoomState;
  items: BelongingItem[];
  onChangeItems: (next: BelongingItem[]) => void;
  onBack: () => void;
  onGenerate: (itemsOverride?: BelongingItem[]) => void;
}

const CATEGORY_TABS: Array<{ id: ItemCategory; label: string; hint: string }> = [
  {
    id: 'furniture',
    label: 'Furniture',
    hint: 'Add photos, measurements, or both — leave sizes blank to arrange visually from your photos.',
  },
  {
    id: 'soft_furnishing',
    label: 'Soft furnishings',
    hint: 'Rugs, curtains, throws, and cushions. Sizes are optional here.',
  },
  {
    id: 'artwork',
    label: 'Artwork & mirrors',
    hint: 'Frames, gallery sets, paintings, and mirrors. Sizes are optional here.',
  },
];

function parseOptionalInt(raw: string, max: number): number | null {
  if (raw.trim() === '') return null;
  const num = Math.max(0, Math.floor(Number(raw) || 0));
  return Math.min(max, num);
}

export function StepTwoBelongings({
  room,
  items,
  onChangeItems,
  onBack,
  onGenerate,
}: StepTwoBelongingsProps) {
  const [activeTab, setActiveTab] = useState<ItemCategory>('furniture');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Quick custom add form state
  const [customLabel, setCustomLabel] = useState('');
  const [customWFt, setCustomWFt] = useState('');
  const [customWIn, setCustomWIn] = useState('');
  const [customDFt, setCustomDFt] = useState('');
  const [customDIn, setCustomDIn] = useState('');
  const [customHFt, setCustomHFt] = useState('');
  const [customHIn, setCustomHIn] = useState('');
  const [customPhotos, setCustomPhotos] = useState<string[]>([]);
  const [isUploadingCustom, setIsUploadingCustom] = useState(false);

  const customFileRef = useRef<HTMLInputElement>(null);
  const cardFileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const currentTabMeta = CATEGORY_TABS.find((t) => t.id === activeTab)!;

  const resetCustomForm = () => {
    setCustomLabel('');
    setCustomWFt('');
    setCustomWIn('');
    setCustomDFt('');
    setCustomDIn('');
    setCustomHFt('');
    setCustomHIn('');
    setCustomPhotos([]);
    if (customFileRef.current) customFileRef.current.value = '';
  };

  const addPreset = (preset: ItemPreset) => {
    setValidationError(null);
    const newItem: BelongingItem = {
      id: createId('item'),
      category: preset.category,
      label: preset.label,
      widthFt: preset.widthFt,
      widthIn: preset.widthIn,
      depthFt: preset.depthFt,
      depthIn: preset.depthIn,
      heightFt: preset.heightFt ?? null,
      heightIn: preset.heightIn ?? null,
      isPreset: true,
      photoDataUrl: null,
      photoDataUrls: [],
    };
    onChangeItems([...items, newItem]);
  };

  const handleCustomPhotos = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = MAX_PHOTOS_PER_ITEM - customPhotos.length;
    if (remaining <= 0) {
      setUploadError(`You can attach up to ${MAX_PHOTOS_PER_ITEM} photos per item.`);
      return;
    }
    const imageFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      setUploadError('Please choose JPG, PNG, or WebP photos.');
      return;
    }
    setUploadError(null);
    setIsUploadingCustom(true);
    try {
      const added: string[] = [];
      for (const file of imageFiles.slice(0, remaining)) {
        const compressed = await compressImageFile(file, 720, 0.72);
        added.push(compressed.dataUrl);
      }
      setCustomPhotos((prev) => [...prev, ...added].slice(0, MAX_PHOTOS_PER_ITEM));
      if (imageFiles.length > remaining) {
        setUploadError(`Added the first ${remaining} photo${remaining === 1 ? '' : 's'} (limit is ${MAX_PHOTOS_PER_ITEM} per item).`);
      }
    } catch {
      setUploadError('We could not read one of those images. Please try another file.');
    } finally {
      setIsUploadingCustom(false);
      if (customFileRef.current) customFileRef.current.value = '';
    }
  };

  const removeCustomPhotoAt = (index: number) => {
    setCustomPhotos((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    const trimmed = customLabel.trim();
    if (!trimmed && customPhotos.length === 0) {
      setValidationError('Give your item a short name or attach at least one photo before adding it.');
      return;
    }

    const wFt = parseOptionalInt(customWFt, 50);
    const wIn = parseOptionalInt(customWIn, 11);
    const dFt = parseOptionalInt(customDFt, 50);
    const dIn = parseOptionalInt(customDIn, 11);
    const hFt = parseOptionalInt(customHFt, 20);
    const hIn = parseOptionalInt(customHIn, 11);

    const sameCategoryCount = items.filter((i) => i.category === activeTab).length + 1;
    const autoLabel =
      activeTab === 'artwork'
        ? `Artwork piece ${sameCategoryCount}`
        : activeTab === 'soft_furnishing'
        ? `Soft furnishing ${sameCategoryCount}`
        : `Furniture piece ${sameCategoryCount}`;

    const newItem: BelongingItem = {
      id: createId('item'),
      category: activeTab,
      label: trimmed || autoLabel,
      widthFt: wFt,
      widthIn: wIn,
      depthFt: dFt,
      depthIn: dIn,
      heightFt: hFt,
      heightIn: hIn,
      isPreset: false,
      photoDataUrl: customPhotos[0] ?? null,
      photoDataUrls: customPhotos,
    };

    onChangeItems([...items, newItem]);
    resetCustomForm();
  };

  const updateItem = (id: string, patch: Partial<BelongingItem>) => {
    setValidationError(null);
    onChangeItems(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const handleCardPhotos = async (id: string, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const target = items.find((i) => i.id === id);
    if (!target) return;
    const existing = getItemPhotos(target);
    const remaining = MAX_PHOTOS_PER_ITEM - existing.length;
    if (remaining <= 0) {
      setUploadError(`"${target.label}" already has ${MAX_PHOTOS_PER_ITEM} photos. Remove one to add another.`);
      return;
    }
    const imageFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      setUploadError('Please choose JPG, PNG, or WebP photos.');
      return;
    }
    setUploadError(null);
    try {
      const added: string[] = [];
      for (const file of imageFiles.slice(0, remaining)) {
        const compressed = await compressImageFile(file, 720, 0.72);
        added.push(compressed.dataUrl);
      }
      const merged = [...existing, ...added].slice(0, MAX_PHOTOS_PER_ITEM);
      updateItem(id, {
        photoDataUrls: merged,
        photoDataUrl: merged[0] ?? null,
      });
      if (imageFiles.length > remaining) {
        setUploadError(`Added ${remaining} more photo${remaining === 1 ? '' : 's'} to "${target.label}" (limit is ${MAX_PHOTOS_PER_ITEM} per item).`);
      }
    } catch {
      setUploadError('Could not process one of those item photos. Please try another file.');
    } finally {
      const input = cardFileInputRefs.current[id];
      if (input) input.value = '';
    }
  };

  const removeCardPhotoAt = (id: string, photoIndex: number) => {
    const target = items.find((i) => i.id === id);
    if (!target) return;
    const nextPhotos = getItemPhotos(target).filter((_, idx) => idx !== photoIndex);
    updateItem(id, {
      photoDataUrls: nextPhotos,
      photoDataUrl: nextPhotos[0] ?? null,
    });
  };

  const removeItem = (id: string) => {
    if (editingId === id) setEditingId(null);
    onChangeItems(items.filter((item) => item.id !== id));
  };

  const buildPendingCustomItem = (existingItems: BelongingItem[]): BelongingItem | null => {
    const trimmed = customLabel.trim();
    if (!trimmed && customPhotos.length === 0) return null;

    const wFt = parseOptionalInt(customWFt, 50);
    const wIn = parseOptionalInt(customWIn, 11);
    const dFt = parseOptionalInt(customDFt, 50);
    const dIn = parseOptionalInt(customDIn, 11);
    const hFt = parseOptionalInt(customHFt, 20);
    const hIn = parseOptionalInt(customHIn, 11);

    const sameCategoryCount = existingItems.filter((i) => i.category === activeTab).length + 1;
    const autoLabel =
      activeTab === 'artwork'
        ? `Artwork piece ${sameCategoryCount}`
        : activeTab === 'soft_furnishing'
        ? `Soft furnishing ${sameCategoryCount}`
        : `Furniture piece ${sameCategoryCount}`;

    return {
      id: createId('item'),
      category: activeTab,
      label: trimmed || autoLabel,
      widthFt: wFt,
      widthIn: wIn,
      depthFt: dFt,
      depthIn: dIn,
      heightFt: hFt,
      heightIn: hIn,
      isPreset: false,
      photoDataUrl: customPhotos[0] ?? null,
      photoDataUrls: customPhotos,
    };
  };

  const handleSubmit = () => {
    if (isUploadingCustom) {
      setValidationError('Still preparing your photos — please try again in a second.');
      return;
    }
    if (room.photos.length === 0) {
      setValidationError('Your room photo is missing. Please go back to Step 1 and add at least 1 photo.');
      return;
    }

    const pendingItem = buildPendingCustomItem(items);
    const itemsToSubmit = pendingItem ? [...items, pendingItem] : items;

    if (itemsToSubmit.length === 0) {
      setValidationError('Add at least one piece — or attach a photo of something you are bringing — so we can arrange your room.');
      return;
    }

    if (pendingItem) {
      onChangeItems(itemsToSubmit);
      resetCustomForm();
    }

    setValidationError(null);
    onGenerate(itemsToSubmit);
  };

  const categoryIcon = (cat: ItemCategory) => {
    if (cat === 'furniture') return <Armchair className="w-5 h-5 text-sage" aria-hidden="true" />;
    if (cat === 'artwork') return <Frame className="w-5 h-5 text-terracotta-deep" aria-hidden="true" />;
    return <Sparkles className="w-5 h-5 text-sage" aria-hidden="true" />;
  };

  const categoryName = (cat: ItemCategory) => {
    if (cat === 'furniture') return 'Furniture';
    if (cat === 'soft_furnishing') return 'Soft furnishing';
    return 'Artwork & mirror';
  };

  const itemsInTabCount = (cat: ItemCategory) => items.filter((i) => i.category === cat).length;

  return (
    <section className="max-w-[1200px] mx-auto px-6 md:px-10 py-10 md:py-14 animate-gentle-rise">
      <div className="max-w-[680px] mb-9">
        <h1 className="font-display text-[34px] md:text-[42px] leading-[1.16] font-medium text-charcoal">
          What you’re bringing
        </h1>
        <p className="mt-2.5 text-[16px] leading-relaxed text-charcoal-muted">
          Add the pieces you already own. You can tap a quick preset, or simply upload photos of your pieces below — names and sizes are optional when a photo is attached.
        </p>
      </div>

      {/* Category tabs */}
      <div
        role="tablist"
        aria-label="Item categories"
        className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-[14px] bg-oatmeal/70 border border-sand-border/80 mb-7"
      >
        {CATEGORY_TABS.map((tab) => {
          const active = activeTab === tab.id;
          const count = itemsInTabCount(tab.id);
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.id);
                setValidationError(null);
              }}
              className={`px-4 py-2.5 rounded-[10px] text-[14px] md:text-[15px] font-medium transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2 ${
                active
                  ? 'bg-ivory text-sage shadow-sm'
                  : 'text-charcoal-muted hover:text-charcoal'
              }`}
            >
              <span>{tab.label}</span>
              {count > 0 && (
                <span className="text-[12px] tabular-nums text-charcoal-muted">
                  ({count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Add area: Presets + Custom Item Form */}
      <div className="bg-ivory border border-sand-border rounded-[16px] p-6 md:p-7 shadow-warm-soft mb-10 space-y-6">
        <div>
          <p className="text-[14px] font-medium text-charcoal mb-1">
            Quick presets
          </p>
          <p className="text-[13px] text-charcoal-muted mb-4">
            {currentTabMeta.hint}
          </p>

          <div className="flex flex-wrap gap-2.5">
            {ITEM_PRESETS[activeTab].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => addPreset(preset)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] border border-sand-border bg-linen/85 hover:bg-oatmeal/70 hover:border-sage/50 text-[14px] text-charcoal transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-sage shrink-0" aria-hidden="true" />
                <span className="font-medium">{preset.label}</span>
                {preset.displayMeta !== 'Size optional' && (
                  <span className="text-[13px] text-charcoal-muted tabular-nums">
                    · {preset.displayMeta}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Custom item form */}
        <form
          onSubmit={handleAddCustom}
          className="border-t border-sand-border/60 pt-6 space-y-4"
        >
          <p className="text-[14px] font-medium text-charcoal">
            Or add your own {activeTab === 'furniture' ? 'furniture piece' : activeTab === 'artwork' ? 'art piece or mirror' : 'soft furnishing'}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className={activeTab === 'furniture' ? 'md:col-span-4' : 'md:col-span-5'}>
              <label htmlFor="custom-item-label" className="block text-[13px] font-medium text-charcoal mb-1.5">
                Item name <span className="text-charcoal-muted font-normal">(optional with photo)</span>
              </label>
              <input
                id="custom-item-label"
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder={
                  activeTab === 'furniture'
                    ? 'e.g., Green velvet armchair'
                    : activeTab === 'soft_furnishing'
                    ? 'e.g., Woven jute runner'
                    : 'e.g., Botanical watercolor print'
                }
                className="w-full h-11 px-3.5 rounded-[10px] border border-sand-border bg-linen/70 text-[14px] text-charcoal focus:border-sage focus:bg-ivory"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-[13px] font-medium text-charcoal mb-1.5">
                Width <span className="text-charcoal-muted font-normal">(optional)</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={customWFt}
                    onChange={(e) => setCustomWFt(e.target.value)}
                    placeholder="0"
                    aria-label="Item width in feet"
                    className="w-full h-11 pl-3 pr-7 rounded-[10px] border border-sand-border bg-linen/70 text-[14px] tabular-nums focus:border-sage focus:bg-ivory"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-charcoal-muted pointer-events-none">
                    ft
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={11}
                    value={customWIn}
                    onChange={(e) => setCustomWIn(e.target.value)}
                    placeholder="0"
                    aria-label="Item width in inches"
                    className="w-full h-11 pl-3 pr-7 rounded-[10px] border border-sand-border bg-linen/70 text-[14px] tabular-nums focus:border-sage focus:bg-ivory"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-charcoal-muted pointer-events-none">
                    in
                  </span>
                </div>
              </div>
            </div>

            <div className="md:col-span-3">
              <label className="block text-[13px] font-medium text-charcoal mb-1.5">
                Depth <span className="text-charcoal-muted font-normal">(optional)</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={customDFt}
                    onChange={(e) => setCustomDFt(e.target.value)}
                    placeholder="0"
                    aria-label="Item depth in feet"
                    className="w-full h-11 pl-3 pr-7 rounded-[10px] border border-sand-border bg-linen/70 text-[14px] tabular-nums focus:border-sage focus:bg-ivory"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-charcoal-muted pointer-events-none">
                    ft
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={11}
                    value={customDIn}
                    onChange={(e) => setCustomDIn(e.target.value)}
                    placeholder="0"
                    aria-label="Item depth in inches"
                    className="w-full h-11 pl-3 pr-7 rounded-[10px] border border-sand-border bg-linen/70 text-[14px] tabular-nums focus:border-sage focus:bg-ivory"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-charcoal-muted pointer-events-none">
                    in
                  </span>
                </div>
              </div>
            </div>

            {activeTab === 'furniture' && (
              <div className="md:col-span-2">
                <label className="block text-[13px] font-medium text-charcoal mb-1.5">
                  Height <span className="text-charcoal-muted font-normal">(opt)</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={customHFt}
                      onChange={(e) => setCustomHFt(e.target.value)}
                      placeholder="0"
                      aria-label="Item height in feet"
                      className="w-full h-11 pl-2.5 pr-6 rounded-[10px] border border-sand-border bg-linen/70 text-[14px] tabular-nums focus:border-sage focus:bg-ivory"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-charcoal-muted pointer-events-none">
                      ft
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={11}
                      value={customHIn}
                      onChange={(e) => setCustomHIn(e.target.value)}
                      placeholder="0"
                      aria-label="Item height in inches"
                      className="w-full h-11 pl-2.5 pr-6 rounded-[10px] border border-sand-border bg-linen/70 text-[14px] tabular-nums focus:border-sage focus:bg-ivory"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-charcoal-muted pointer-events-none">
                      in
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={customFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={(e) => void handleCustomPhotos(e.target.files)}
              />
              {customPhotos.length < MAX_PHOTOS_PER_ITEM && (
                <button
                  type="button"
                  onClick={() => customFileRef.current?.click()}
                  className="inline-flex items-center gap-2 text-[14px] font-medium text-sage hover:text-sage-hover transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isUploadingCustom
                      ? 'Preparing photos…'
                      : customPhotos.length === 0
                      ? `Attach photos (up to ${MAX_PHOTOS_PER_ITEM}, optional)`
                      : `Add more photos (${customPhotos.length}/${MAX_PHOTOS_PER_ITEM})`}
                  </span>
                </button>
              )}
              {customPhotos.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {customPhotos.map((src, idx) => (
                    <div key={`${idx}_${src.slice(0, 24)}`} className="relative group">
                      <img
                        src={src}
                        alt={`Selected item photo ${idx + 1}`}
                        className="w-11 h-11 rounded-[8px] object-cover border border-sand-border"
                      />
                      <button
                        type="button"
                        onClick={() => removeCustomPhotoAt(idx)}
                        aria-label={`Remove selected photo ${idx + 1}`}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-charcoal text-white flex items-center justify-center shadow-sm hover:bg-terracotta-deep transition-colors cursor-pointer"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-oatmeal hover:bg-oatmeal-soft text-charcoal text-[14px] font-medium border border-sand-border transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add item</span>
            </button>
          </div>

          {customPhotos.length > 0 && (
            <p className="text-[12px] text-charcoal-muted">
              Photos ready — click <span className="font-medium text-charcoal">Add item</span> to add another piece, or <span className="font-medium text-sage">See my makeover</span> to include {customPhotos.length === 1 ? 'it' : 'them'} right now.
            </p>
          )}

          {uploadError && (
            <p role="alert" className="text-[13px] text-terracotta-deep">
              {uploadError}
            </p>
          )}
        </form>
      </div>

      {/* Added items grid */}
      <div className="mb-10">
        <div className="flex items-baseline justify-between gap-4 mb-5">
          <h2 className="font-display text-[26px] font-medium text-charcoal">
            Your list
          </h2>
          <span className="text-[14px] text-charcoal-muted tabular-nums">
            {items.length} {items.length === 1 ? 'item' : 'items'} added
          </span>
        </div>

        {items.length === 0 ? (
          <div className="bg-oatmeal/40 border border-dashed border-sand-border rounded-[16px] p-10 text-center">
            <p className="font-display text-[20px] text-charcoal">
              Nothing on your list yet
            </p>
            <p className="text-[14px] text-charcoal-muted mt-1.5 max-w-[46ch] mx-auto">
              Tap one of the quick presets above or add your own piece so we know what to place inside your room.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {items.map((item) => {
              const isEditing = editingId === item.id;
              const itemPhotos = getItemPhotos(item);
              const hasSize =
                toTotalInches(item.widthFt, item.widthIn) > 0 ||
                toTotalInches(item.depthFt, item.depthIn) > 0;
              const sizeLabel = hasSize
                ? formatItemDimensions(item)
                : itemPhotos.length > 0
                ? 'Sized from photo'
                : 'Size optional';

              return (
                <article
                  key={item.id}
                  className="rounded-[14px] p-5 border transition-colors bg-oatmeal/55 border-sand-border"
                >
                  <div className="flex items-start gap-3.5">
                    {itemPhotos.length > 0 ? (
                      <div className="relative shrink-0">
                        <img
                          src={itemPhotos[0]}
                          alt={item.label}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-[10px] object-cover border border-sand-border"
                        />
                        {itemPhotos.length === 1 && (
                          <button
                            type="button"
                            onClick={() => removeCardPhotoAt(item.id, 0)}
                            aria-label={`Remove photo from ${item.label}`}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-charcoal text-white flex items-center justify-center shadow-sm hover:bg-terracotta-deep transition-colors cursor-pointer"
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-[10px] bg-ivory border border-sand-border/70 flex items-center justify-center shrink-0">
                        {categoryIcon(item.category)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] text-charcoal-muted">
                        {categoryName(item.category)}
                        {itemPhotos.length > 1 && (
                          <span className="tabular-nums"> · {itemPhotos.length} photos</span>
                        )}
                      </p>
                      <h3 className="font-display text-[19px] font-medium text-charcoal leading-snug truncate">
                        {item.label}
                      </h3>
                      <p className="text-[13px] mt-0.5 tabular-nums text-charcoal-muted">
                        {sizeLabel}
                      </p>
                    </div>
                  </div>

                  {itemPhotos.length > 1 && (
                    <div className="mt-3.5 flex flex-wrap items-center gap-2">
                      {itemPhotos.map((src, idx) => (
                        <div key={`${item.id}_p_${idx}`} className="relative">
                          <img
                            src={src}
                            alt={`${item.label} photo ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-[8px] object-cover border border-sand-border"
                          />
                          <button
                            type="button"
                            onClick={() => removeCardPhotoAt(item.id, idx)}
                            aria-label={`Remove photo ${idx + 1} from ${item.label}`}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-charcoal text-white flex items-center justify-center shadow-sm hover:bg-terracotta-deep transition-colors cursor-pointer"
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {isEditing && (
                    <div className="mt-4 pt-4 border-t border-sand-border/70 space-y-3">
                      <div>
                        <label className="block text-[12px] font-medium text-charcoal mb-1">
                          Name
                        </label>
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) => updateItem(item.id, { label: e.target.value })}
                          className="w-full h-9 px-3 rounded-[8px] border border-sand-border bg-ivory text-[13px]"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[12px] font-medium text-charcoal mb-1">
                            Width (ft / in)
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={50}
                              value={item.widthFt ?? ''}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  widthFt: parseOptionalInt(e.target.value, 50),
                                })
                              }
                              placeholder="ft"
                              aria-label={`${item.label} width feet`}
                              className="w-full h-9 px-2 rounded-[8px] border border-sand-border bg-ivory text-[13px] tabular-nums"
                            />
                            <input
                              type="number"
                              min={0}
                              max={11}
                              value={item.widthIn ?? ''}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  widthIn: parseOptionalInt(e.target.value, 11),
                                })
                              }
                              placeholder="in"
                              aria-label={`${item.label} width inches`}
                              className="w-full h-9 px-2 rounded-[8px] border border-sand-border bg-ivory text-[13px] tabular-nums"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[12px] font-medium text-charcoal mb-1">
                            Depth (ft / in)
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={50}
                              value={item.depthFt ?? ''}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  depthFt: parseOptionalInt(e.target.value, 50),
                                })
                              }
                              placeholder="ft"
                              aria-label={`${item.label} depth feet`}
                              className="w-full h-9 px-2 rounded-[8px] border border-sand-border bg-ivory text-[13px] tabular-nums"
                            />
                            <input
                              type="number"
                              min={0}
                              max={11}
                              value={item.depthIn ?? ''}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  depthIn: parseOptionalInt(e.target.value, 11),
                                })
                              }
                              placeholder="in"
                              aria-label={`${item.label} depth inches`}
                              className="w-full h-9 px-2 rounded-[8px] border border-sand-border bg-ivory text-[13px] tabular-nums"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 text-[13px] font-medium text-sage hover:text-sage-hover cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Done</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="mt-4 pt-3 border-t border-sand-border/60 flex items-center justify-between gap-2 text-[13px]">
                    <div className="flex items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(isEditing ? null : item.id)}
                        className="inline-flex items-center gap-1 text-charcoal-muted hover:text-charcoal transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isEditing ? 'Close' : 'Edit size'}</span>
                      </button>

                      <input
                        ref={(el) => {
                          cardFileInputRefs.current[item.id] = el;
                        }}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        className="hidden"
                        onChange={(e) => void handleCardPhotos(item.id, e.target.files)}
                      />
                      {itemPhotos.length < MAX_PHOTOS_PER_ITEM && (
                        <button
                          type="button"
                          onClick={() => cardFileInputRefs.current[item.id]?.click()}
                          className="inline-flex items-center gap-1 text-sage hover:text-sage-hover transition-colors cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {itemPhotos.length === 0
                              ? 'Add photos'
                              : `Add photo (${itemPhotos.length}/${MAX_PHOTOS_PER_ITEM})`}
                          </span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="inline-flex items-center gap-1 text-charcoal-muted hover:text-terracotta-deep transition-colors cursor-pointer"
                      aria-label={`Remove ${item.label}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {validationError && (
        <div
          role="alert"
          className="mb-6 bg-terracotta-soft border border-terracotta/40 text-charcoal rounded-[12px] px-4 py-3 text-[14px]"
        >
          {validationError}
        </div>
      )}

      {/* Navigation buttons */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-sand-border/70 pt-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-[12px] border border-sand-border bg-ivory hover:bg-oatmeal/50 text-charcoal text-[15px] font-medium transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back</span>
        </button>

        <button
          type="button"
          onClick={handleSubmit}
          className="inline-flex items-center gap-2 bg-sage hover:bg-sage-hover text-white text-[15px] font-medium px-7 py-3.5 rounded-[12px] shadow-warm-soft transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>See my makeover</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
