import type { BelongingItem, RoomState, SajaaDraft } from '../types';

export const DRAFT_STORAGE_KEY = 'sajaa_draft_v1';

export function createEmptyDraft(): SajaaDraft {
  return {
    room: {
      type: 'Living Room',
      lengthFt: 0,
      lengthIn: 0,
      widthFt: 0,
      widthIn: 0,
      heightFt: 8,
      heightIn: 0,
      obstacles: [],
      allowPaint: false,
      photos: [],
    },
    items: [],
    latestResult: null,
  };
}

export function loadDraft(): SajaaDraft {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return createEmptyDraft();
    const parsed = JSON.parse(raw) as Partial<SajaaDraft>;
    const fallback = createEmptyDraft();
    return {
      room: {
        ...fallback.room,
        ...(parsed.room ?? {}),
        obstacles: Array.isArray(parsed.room?.obstacles) ? parsed.room!.obstacles : [],
        photos: Array.isArray(parsed.room?.photos) ? parsed.room!.photos : [],
      },
      items: Array.isArray(parsed.items)
        ? parsed.items.map((item) => {
            const urls = getItemPhotos(item);
            return {
              ...item,
              photoDataUrls: urls,
              photoDataUrl: urls[0] ?? null,
            };
          })
        : [],
      latestResult: parsed.latestResult ?? null,
    };
  } catch {
    return createEmptyDraft();
  }
}

export function getItemPhotos(item: {
  photoDataUrl?: string | null;
  photoDataUrls?: string[];
}): string[] {
  if (Array.isArray(item.photoDataUrls) && item.photoDataUrls.length > 0) {
    return item.photoDataUrls.filter((u): u is string => typeof u === 'string' && u.length > 0);
  }
  if (typeof item.photoDataUrl === 'string' && item.photoDataUrl.length > 0) {
    return [item.photoDataUrl];
  }
  return [];
}

export function saveDraft(draft: SajaaDraft): void {
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Gracefully stay within browser storage limits by dropping cached image preview first if needed
    if (
      draft.latestResult &&
      (draft.latestResult.afterImageUrl || (draft.latestResult.afterViews?.length ?? 0) > 0)
    ) {
      try {
        const trimmed: SajaaDraft = {
          ...draft,
          latestResult: {
            ...draft.latestResult,
            afterImageUrl: '',
            afterViews: [],
          },
        };
        window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(trimmed));
      } catch {
        // Ignore if storage is disabled or completely full
      }
    }
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function toTotalInches(ft: number | null | undefined, inches: number | null | undefined): number {
  return Math.max(0, (Number(ft) || 0) * 12 + (Number(inches) || 0));
}

export function formatFtIn(ft: number | null | undefined, inches: number | null | undefined): string {
  const total = Math.round(toTotalInches(ft, inches));
  if (total <= 0) return '';
  const wholeFt = Math.floor(total / 12);
  const remIn = total % 12;
  if (wholeFt > 0 && remIn > 0) return `${wholeFt}ft ${remIn}in`;
  if (wholeFt > 0) return `${wholeFt}ft`;
  return `${remIn}in`;
}

export function formatItemDimensions(item: BelongingItem): string {
  const wStr = formatFtIn(item.widthFt, item.widthIn);
  const dStr = formatFtIn(item.depthFt, item.depthIn);
  const hStr = formatFtIn(item.heightFt, item.heightIn);
  if (wStr && dStr) {
    return hStr ? `${wStr} × ${dStr} × ${hStr} H` : `${wStr} × ${dStr}`;
  }
  if (wStr) return `${wStr} wide`;
  if (dStr) return `${dStr} deep`;
  return 'Size optional';
}

export function computeRoomSqFt(room: RoomState): number {
  const lenIn = toTotalInches(room.lengthFt, room.lengthIn);
  const widIn = toTotalInches(room.widthFt, room.widthIn);
  if (lenIn <= 0 || widIn <= 0) return 0;
  return Math.round((lenIn * widIn) / 144);
}

export interface CompressedImage {
  dataUrl: string;
  width: number;
  height: number;
}

export function compressImageFile(
  file: File,
  maxDimension = 1200,
  quality = 0.78
): Promise<CompressedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Unexpected image format.'));
        return;
      }
      compressDataUrl(result, maxDimension, quality).then(resolve).catch(reject);
    };
    reader.readAsDataURL(file);
  });
}

export function compressDataUrl(
  sourceDataUrl: string,
  maxDimension = 1200,
  quality = 0.78
): Promise<CompressedImage> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Could not process that image file.'));
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas is unavailable in this browser.'));
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      resolve({ dataUrl, width: canvas.width, height: canvas.height });
    };
    img.src = sourceDataUrl;
  });
}
