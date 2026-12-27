import { GoogleGenAI } from '@google/genai';

export type SupportedAspectRatio =
  | '1:1'
  | '2:3'
  | '3:2'
  | '3:4'
  | '4:3'
  | '4:5'
  | '5:4'
  | '9:16'
  | '16:9';

export interface RoomPhotoPayload {
  id: string;
  name: string;
  dataUrl: string;
  width?: number;
  height?: number;
}

export interface ItemPayload {
  id: string;
  category: 'furniture' | 'soft_furnishing' | 'artwork';
  label: string;
  widthFt: number | null;
  widthIn: number | null;
  depthFt: number | null;
  depthIn: number | null;
  heightFt?: number | null;
  heightIn?: number | null;
  isPreset: boolean;
  photoDataUrl?: string | null;
  photoDataUrls?: string[];
}

function getItemPhotoList(item: ItemPayload): string[] {
  if (Array.isArray(item.photoDataUrls) && item.photoDataUrls.length > 0) {
    return item.photoDataUrls.filter((u): u is string => typeof u === 'string' && u.length > 0);
  }
  if (typeof item.photoDataUrl === 'string' && item.photoDataUrl.length > 0) {
    return [item.photoDataUrl];
  }
  return [];
}

export interface MakeoverRequestPayload {
  room: {
    type: string;
    lengthFt: number;
    lengthIn: number;
    widthFt: number;
    widthIn: number;
    heightFt: number;
    heightIn?: number;
    obstacles: string[];
    allowPaint: boolean;
    photos: RoomPhotoPayload[];
  };
  items: ItemPayload[];
  editNote?: string;
}

export interface MakeoverPlan {
  visualInventory?: Array<{
    itemLabel: string;
    visualDescription: string;
  }>;
  placementTips?: string[];
  paintSuggestion?: {
    hasSuggestion?: boolean;
    summary?: string;
    shades?: Array<{ name: string; hex: string; reason: string }>;
  };
  artGuide?: Array<{
    itemLabel: string;
    wallZone: string;
    hangingHeightInches: string;
    spacingInches: string;
    groupingTip: string;
    mountingMethod: string;
    damageFreeNote: string;
  }>;
  clearanceFlags?: Array<{
    itemLabel: string;
    issueType: string;
    explanation: string;
    suggestion: string;
  }>;
  layoutImagePrompt?: string;
}

export interface MakeoverHandlerResult {
  status: number;
  body: Record<string, unknown>;
}

const DEFAULT_OPENROUTER_TEXT_MODEL = 'google/gemini-helium';
const DEFAULT_OPENROUTER_IMAGE_MODEL = 'google/gemini-3.1-flash-image';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 120_000,
    },
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string; fullUrl: string } | null {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const cleanData = match[2].replace(/\s+/g, '');
  return { mimeType, data: cleanData, fullUrl: `data:${mimeType};base64,${cleanData}` };
}

function toTotalInches(ft: number | null | undefined, inches: number | null | undefined): number {
  return Math.max(0, (Number(ft) || 0) * 12 + (Number(inches) || 0));
}

function formatFtIn(ft: number | null | undefined, inches: number | null | undefined): string {
  const total = Math.round(toTotalInches(ft, inches));
  if (total <= 0) return 'size not specified';
  const wholeFt = Math.floor(total / 12);
  const remIn = total % 12;
  if (wholeFt > 0 && remIn > 0) return `${wholeFt} ft ${remIn} in`;
  if (wholeFt > 0) return `${wholeFt} ft`;
  return `${remIn} in`;
}

function formatItemSize(item: ItemPayload): string {
  const w = toTotalInches(item.widthFt, item.widthIn);
  const d = toTotalInches(item.depthFt, item.depthIn);
  const h = toTotalInches(item.heightFt, item.heightIn);
  const sizeParts: string[] = [];
  if (w > 0 && d > 0) {
    sizeParts.push(
      `${formatFtIn(item.widthFt, item.widthIn)} W × ${formatFtIn(item.depthFt, item.depthIn)} D`
    );
  } else if (w > 0) {
    sizeParts.push(`${formatFtIn(item.widthFt, item.widthIn)} W`);
  }
  if (h > 0) {
    sizeParts.push(`${formatFtIn(item.heightFt, item.heightIn)} H`);
  }
  return sizeParts.join(', ');
}

interface SelectedItemPhotoEntry {
  item: ItemPayload;
  sizeText: string;
  photos: Array<{
    mimeType: string;
    data: string;
    fullUrl: string;
    angleIndex: number;
    totalAngles: number;
  }>;
}

/**
 * Selects reference photos across items using round-robin ordering:
 * Pass 1 takes the first photo of every photographed item so no piece is starved;
 * subsequent passes attach additional angles up to `maxTotalPhotos`.
 */
function selectItemPhotosRoundRobin(
  items: ItemPayload[],
  maxTotalPhotos: number
): SelectedItemPhotoEntry[] {
  const parsedByItem = items.map((item) => {
    const valid = getItemPhotoList(item)
      .map((url) => parseDataUrl(url))
      .filter((p): p is { mimeType: string; data: string; fullUrl: string } => p !== null);
    return {
      item,
      sizeText: formatItemSize(item),
      valid,
      chosen: [] as SelectedItemPhotoEntry['photos'],
    };
  });

  const maxAngles = parsedByItem.reduce((max, entry) => Math.max(max, entry.valid.length), 0);
  let totalAttached = 0;

  for (let round = 0; round < maxAngles && totalAttached < maxTotalPhotos; round++) {
    for (const entry of parsedByItem) {
      if (totalAttached >= maxTotalPhotos) break;
      const photo = entry.valid[round];
      if (!photo) continue;
      entry.chosen.push({
        ...photo,
        angleIndex: round + 1,
        totalAngles: entry.valid.length,
      });
      totalAttached++;
    }
  }

  return parsedByItem
    .filter((entry) => entry.chosen.length > 0)
    .map((entry) => ({
      item: entry.item,
      sizeText: entry.sizeText,
      photos: entry.chosen,
    }));
}

function pickClosestAspectRatio(width?: number, height?: number): SupportedAspectRatio {
  if (!width || !height || width <= 0 || height <= 0) return '4:3';
  const target = width / height;
  const candidates: Array<{ label: SupportedAspectRatio; value: number }> = [
    { label: '1:1', value: 1 },
    { label: '4:3', value: 4 / 3 },
    { label: '3:4', value: 3 / 4 },
    { label: '3:2', value: 3 / 2 },
    { label: '2:3', value: 2 / 3 },
    { label: '5:4', value: 5 / 4 },
    { label: '4:5', value: 4 / 5 },
    { label: '16:9', value: 16 / 9 },
    { label: '9:16', value: 9 / 16 },
  ];
  let best = candidates[1];
  let bestDiff = Math.abs(target - best.value);
  for (const c of candidates) {
    const diff = Math.abs(target - c.value);
    if (diff < bestDiff) {
      best = c;
      bestDiff = diff;
    }
  }
  return best.label;
}

function parseJsonLeniently(raw: string): MakeoverPlan {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as MakeoverPlan;
  } catch {
    const objMatch = candidate.match(/(\{[\s\S]*\})/);
    if (objMatch) {
      return JSON.parse(objMatch[1]) as MakeoverPlan;
    }
    throw new Error('Could not parse the layout plan JSON returned by the model.');
  }
}

function mapApiError(err: unknown, provider: 'openrouter' | 'gemini'): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage === 'MISSING_API_KEY') {
    return {
      status: 500,
      message:
        'No API key is configured yet. Add OPENROUTER_API_KEY (or GEMINI_API_KEY) in your server environment variables and redeploy.',
    };
  }
  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('unauthorized')
  ) {
    const safeDetail = rawMessage.replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]').slice(0, 220);
    return {
      status: 403,
      message:
        provider === 'openrouter'
          ? `OpenRouter rejected the request (${safeDetail}). Double-check OPENROUTER_API_KEY in Vercel Environment Variables and redeploy.`
          : 'We could not connect with the configured GEMINI_API_KEY. Please check your key and try again.',
    };
  }
  if (lower.includes('insufficient') || lower.includes('402') || lower.includes('credits')) {
    return {
      status: 402,
      message:
        'Your OpenRouter account appears to be out of credits for image generation. Please add credits at openrouter.ai and try again.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('429')) {
    if (lower.includes('free tier') || lower.includes('limit: 0')) {
      return {
        status: 429,
        message:
          'Room image generation (gemini-3.1-flash-lite-image) returned a 429 Free Tier limit error: 0 requests per day are allowed on a free-tier key. Attach a billing-enabled Gemini API key or configure OPENROUTER_API_KEY in your environment variables.',
      };
    }
    return {
      status: 429,
      message:
        'The image service has reached its rate limit for the moment. Please wait a short while and try again.',
    };
  }
  if (lower.includes('timeout') || lower.includes('aborted') || lower.includes('deadline')) {
    return {
      status: 504,
      message:
        'That took a bit too long to come back. Your photos and measurements are still saved here — please try again.',
    };
  }
  const safeDetail = rawMessage.replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]').slice(0, 220);
  return {
    status: 502,
    message:
      provider === 'openrouter'
        ? `Something interrupted the room preview (${safeDetail}). Your photos and measurements are saved safely — please try again.`
        : 'Something interrupted the room preview before it finished. Your photos and measurements are saved safely — please try again.',
  };
}

function extractTextFromInteraction(interaction: {
  output_text?: string;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  if (interaction.output_text && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  let combined = '';
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text' && block.text) {
          combined += block.text;
        }
      }
    }
  }
  return combined.trim();
}

function extractImageDataUrlFromInteraction(interaction: {
  output_image?: { data?: string; mime_type?: string };
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; data?: string; mime_type?: string }>;
  }>;
}): string | null {
  if (interaction.output_image?.data) {
    const mime = interaction.output_image.mime_type || 'image/png';
    return `data:${mime};base64,${interaction.output_image.data}`;
  }
  for (let i = (interaction.steps?.length ?? 0) - 1; i >= 0; i--) {
    const step = interaction.steps?.[i];
    if (step?.type === 'model_output') {
      for (let j = (step.content?.length ?? 0) - 1; j >= 0; j--) {
        const block = step.content?.[j];
        if (block?.type === 'image' && block.data) {
          const mime = block.mime_type || 'image/png';
          return `data:${mime};base64,${block.data}`;
        }
      }
    }
  }
  return null;
}

function extractImageUrlFromOpenRouterMessage(message: unknown): string | null {
  if (!message || typeof message !== 'object') return null;
  const msg = message as {
    images?: Array<{ image_url?: { url?: string } | string; url?: string }>;
    content?: Array<{ type?: string; image_url?: { url?: string } | string }> | string;
  };

  if (Array.isArray(msg.images)) {
    for (const img of msg.images) {
      if (typeof img?.image_url === 'string' && img.image_url.startsWith('data:image/')) {
        return img.image_url;
      }
      if (typeof img?.image_url === 'object' && img.image_url?.url?.startsWith('data:image/')) {
        return img.image_url.url;
      }
      if (typeof img?.image_url === 'object' && img.image_url?.url?.startsWith('http')) {
        return img.image_url.url;
      }
      if (typeof img?.url === 'string' && (img.url.startsWith('data:image/') || img.url.startsWith('http'))) {
        return img.url;
      }
    }
  }

  if (Array.isArray(msg.content)) {
    for (const part of msg.content) {
      if (part?.type === 'image_url') {
        if (typeof part.image_url === 'string' && part.image_url.startsWith('data:image/')) {
          return part.image_url;
        }
        if (typeof part.image_url === 'object' && part.image_url?.url) {
          return part.image_url.url;
        }
      }
    }
  }

  return null;
}

function buildMathSummary(room: MakeoverRequestPayload['room'], items: ItemPayload[]) {
  const roomLenIn = toTotalInches(room.lengthFt, room.lengthIn);
  const roomWidIn = toTotalInches(room.widthFt, room.widthIn);
  const roomCeilIn = toTotalInches(room.heightFt, room.heightIn ?? 0) || 96;
  const hasRoomDims = roomLenIn > 0 && roomWidIn > 0;
  const roomAreaSqFt = hasRoomDims ? (roomLenIn * roomWidIn) / 144 : 0;
  const longWallIn = Math.max(roomLenIn, roomWidIn);
  const shortWallIn = Math.min(roomLenIn, roomWidIn);

  let furnitureFootprintSqFt = 0;
  let sizedFurnitureCount = 0;
  const mathNotes: string[] = [];

  for (const item of items) {
    if (item.category === 'furniture') {
      const wIn = toTotalInches(item.widthFt, item.widthIn);
      const dIn = toTotalInches(item.depthFt, item.depthIn);
      if (wIn <= 0 || dIn <= 0) continue;
      sizedFurnitureCount++;
      furnitureFootprintSqFt += (wIn * dIn) / 144;
      if (!hasRoomDims) continue;
      if (wIn > longWallIn) {
        mathNotes.push(
          `${item.label} width (${formatFtIn(item.widthFt, item.widthIn)}) is wider than the longest wall (${formatFtIn(Math.floor(longWallIn / 12), longWallIn % 12)}).`
        );
      } else if (wIn > shortWallIn) {
        mathNotes.push(
          `${item.label} width (${formatFtIn(item.widthFt, item.widthIn)}) only fits along the longer wall (${formatFtIn(Math.floor(longWallIn / 12), longWallIn % 12)}), not the shorter wall (${formatFtIn(Math.floor(shortWallIn / 12), shortWallIn % 12)}).`
        );
      }
      if (dIn + 30 > shortWallIn) {
        mathNotes.push(
          `${item.label} depth (${formatFtIn(item.depthFt, item.depthIn)}) leaves less than 30 in of walkway if placed opposite another piece across the ${formatFtIn(Math.floor(shortWallIn / 12), shortWallIn % 12)} span.`
        );
      }
    }
  }

  const coveragePct = roomAreaSqFt > 0 ? Math.round((furnitureFootprintSqFt / roomAreaSqFt) * 100) : 0;

  return {
    hasRoomDims,
    sizedFurnitureCount,
    roomLenIn,
    roomWidIn,
    roomCeilIn,
    roomAreaSqFt: Math.round(roomAreaSqFt),
    furnitureFootprintSqFt: Math.round(furnitureFootprintSqFt),
    coveragePct,
    mathNotes,
  };
}

function validateRequest(
  body: unknown
): { ok: true; data: MakeoverRequestPayload } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Missing room details. Please check your inputs and try again.' };
  }
  const payload = body as MakeoverRequestPayload;
  if (!payload.room || !Array.isArray(payload.room.photos) || payload.room.photos.length === 0) {
    return { ok: false, error: 'Please upload at least one real photo of your room.' };
  }
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return {
      ok: false,
      error: 'Please add at least one piece (or upload a photo of a belonging you are bringing).',
    };
  }

  const normalizedItems: ItemPayload[] = [];
  for (let idx = 0; idx < payload.items.length; idx++) {
    const item = payload.items[idx];
    const hasPhoto = getItemPhotoList(item).length > 0;
    const trimmedLabel = typeof item.label === 'string' ? item.label.trim() : '';
    if (!trimmedLabel && !hasPhoto) {
      return {
        ok: false,
        error: 'Every item needs either a short name or at least one photo before we arrange your space.',
      };
    }
    const fallbackLabel =
      item.category === 'artwork'
        ? `Artwork piece ${idx + 1}`
        : item.category === 'soft_furnishing'
        ? `Soft furnishing ${idx + 1}`
        : `Furniture piece ${idx + 1}`;
    normalizedItems.push({
      ...item,
      label: trimmedLabel || fallbackLabel,
    });
  }

  const editNote =
    typeof payload.editNote === 'string' ? payload.editNote.trim().slice(0, 600) : '';

  return {
    ok: true,
    data: {
      room: payload.room,
      items: normalizedItems,
      editNote: editNote || undefined,
    },
  };
}

function buildPlanInstructions(args: {
  room: MakeoverRequestPayload['room'];
  itemsSummaryText: string;
  roomDimensionsText: string;
  artworkCount: number;
  photographedItemLabels: string[];
  editNote?: string;
}): string {
  const { room, itemsSummaryText, roomDimensionsText, artworkCount, photographedItemLabels, editNote } = args;
  const inventoryInstruction =
    photographedItemLabels.length > 0
      ? `array with one entry for each item that has attached photo(s) (${photographedItemLabels.map((l) => `"${l}"`).join(', ')}). Each entry: { "itemLabel": exact item name, "visualDescription": 1 dense, objective sentence describing strictly what is visible in that item's photo(s) — exact color/shade, fabric or material texture, wood/metal tone, silhouette, cushion/back/arm/leg style, pattern, frame style, and distinctive hardware/details. Ignore the background of the item photo.`
      : 'empty array [] since no item photos were attached.';

  const editNoteBlock = editNote
    ? `\n\nRenter's requested change for this revision: "${editNote}"\nFollow this change closely in placementTips, clearanceFlags (note if it causes any issue), and layoutImagePrompt.`
    : '';

  return `${roomDimensionsText}\n\nBelongings the renter is bringing:\n${itemsSummaryText}${editNoteBlock}\n\nReturn a single valid JSON object with these exact keys:
1. "visualInventory": ${inventoryInstruction}
2. "placementTips": array of 1 to 2 very short, plain-English bullet sentences (max ~18 words each) explaining the key placement move for the uploaded item(s) in this room. Keep it crisp and scannable — no long paragraphs.
3. "paintSuggestion": ${
    room.allowPaint
      ? 'object with { "hasSuggestion": true, "summary": "1 short sentence", "shades": [{ "name": "...", "hex": "#...", "reason": "short phrase" }] } (1 to 2 warm, renter-friendly paint shades).'
      : '{ "hasSuggestion": false, "summary": "", "shades": [] }. Do not suggest painting the walls.'
  }
4. "artGuide": ${
    artworkCount > 0
      ? 'array with one concise entry per uploaded artwork/mirror item, each having { "itemLabel", "wallZone", "hangingHeightInches", "spacingInches", "groupingTip", "mountingMethod", "damageFreeNote" }. Keep every value short (a brief phrase in inches, renter-friendly damage-free mounting).'
      : 'empty array [] since no artwork or mirrors were uploaded.'
  }
5. "clearanceFlags": array of honest, real fit issues ONLY if something genuinely looks too big or blocks a door/closet/window/radiator/walkway. Keep explanation and suggestion to 1 short sentence each. Return [] if everything looks like it fits comfortably.
6. "layoutImagePrompt": concise, concrete 1-paragraph art-direction prompt describing the exact final arrangement of the uploaded items inside the primary room photo (where each piece sits relative to left wall, right wall, window, floor, back wall, rugs under furniture, art hung on the wall). Whenever an item has attached photo(s), refer to its exact color, material, and style from visualInventory so it is not replaced with a generic piece. If Allowed to paint walls is NO, explicitly instruct keeping the existing wall color unchanged.

Never use the word "AI", never use all-caps shouting, and never push buying new furniture.`;
}

type EditStage = 'all' | 'floor' | 'finishing';

function lookupVisualDescription(parsedPlan: MakeoverPlan, itemLabel: string): string {
  if (!Array.isArray(parsedPlan.visualInventory)) return '';
  const target = itemLabel.trim().toLowerCase();
  const match = parsedPlan.visualInventory.find(
    (entry) => entry && typeof entry.itemLabel === 'string' && entry.itemLabel.trim().toLowerCase() === target
  );
  return match?.visualDescription?.trim() || '';
}

function buildImageEditPrompt(args: {
  room: MakeoverRequestPayload['room'];
  itemsSummaryText: string;
  selectedItemPhotos: SelectedItemPhotoEntry[];
  referenceMapLines: string[];
  parsedPlan: MakeoverPlan;
  stage: EditStage;
  editNote?: string;
}): string {
  const { room, itemsSummaryText, selectedItemPhotos, referenceMapLines, parsedPlan, stage, editNote } = args;

  const paintInstruction =
    stage === 'finishing'
      ? `WALL PAINT & FURNITURE LOCK: Keep the walls, lighting, and ALL furniture/rugs already placed in IMAGE 1 completely unchanged.`
      : room.allowPaint &&
        parsedPlan.paintSuggestion?.hasSuggestion &&
        parsedPlan.paintSuggestion.shades?.length
      ? `WALL PAINT: Repaint the main visible walls in a subtle, matte, renter-friendly shade of ${parsedPlan.paintSuggestion.shades[0].name} (${parsedPlan.paintSuggestion.shades[0].hex}). Keep ceilings, trim, doors, and windows crisp and unchanged.`
      : `WALL PAINT: STRICTLY PRESERVE the exact existing wall color, paint finish, baseboards, trim, and texture from IMAGE 1. Do NOT repaint or tint the walls.`;

  const stageChecklist = selectedItemPhotos.map((entry, idx) => {
    const visualDesc = lookupVisualDescription(parsedPlan, entry.item.label);
    return `${idx + 1}. "${entry.item.label}"${visualDesc ? ` — ${visualDesc}` : ''}`;
  });

  const stageInventoryLines =
    stage === 'finishing'
      ? stageChecklist
      : Array.isArray(parsedPlan.visualInventory)
      ? parsedPlan.visualInventory
          .filter((entry) => entry && entry.itemLabel && entry.visualDescription)
          .map((entry) => `- ${entry.itemLabel}: ${entry.visualDescription}`)
      : [];

  const photographedLabels = selectedItemPhotos.map((entry) => `"${entry.item.label}"`);

  const stageGoal =
    stage === 'finishing'
      ? `TASK: This is the finishing pass. IMAGE 1 already shows the renter's arranged room and furniture. KEEP every piece of furniture, rug, floor, window, and wall color in IMAGE 1 exactly where it is. Now add/hang/lean ONLY the uploaded artwork & mirror piece(s) (${photographedLabels.join(', ')}) onto the walls above or beside the furniture, matching their exact frames, colors, and artwork.`
      : stage === 'floor'
      ? `TASK: Reimagine and stage IMAGE 1 (the renter's real ${room.type.toLowerCase()} photo) by prominently placing the renter's exact uploaded furniture and soft furnishings (${photographedLabels.join(', ')}) inside this room. (Any framed artwork will be hung in a separate follow-up pass — focus 100% of your effort on placing the large furniture, tables, seating, and rugs right now!)`
      : `TASK: Create a realistic edited photograph of IMAGE 1 (the BASE ROOM PHOTO) showing the renter's existing belongings arranged inside that exact room.`;

  const reimagineDirective =
    stage === 'finishing'
      ? `STRICT ARTWORK FIDELITY: Reproduce the EXACT artwork/mirror image, colors, proportions, and frame style from each numbered reference photo. Ignore the old wall/background around the artwork in the reference photo. Hang at eye level or 6–8 in above furniture with realistic wall contact shadows.`
      : `CLEAR & REIMAGINE THE FLOOR SPACE (HIGHEST PRIORITY): You MUST visibly place EVERY single photographed furniture piece listed below (${photographedLabels.join(', ')}) prominently inside the main floor area of IMAGE 1. Reimagine each piece from its uploaded photo angle into the correct 3D perspective, scale, and warm natural daylight of IMAGE 1 — ignore the background/floor/walls of the furniture photos! If IMAGE 1 already has existing furniture, boxes, or clutter sitting where a sofa, dining table, chair, or rug should go, cleanly remove or replace it so the renter's uploaded pieces are clearly visible and look like they belong in this room. Preserve each piece's exact color, upholstery/fabric, wood tone, cushion count, legs, arms, and silhouette. Never leave out a sofa, dining table, or major piece.`;

  const hasRoomDims =
    toTotalInches(room.lengthFt, room.lengthIn) > 0 &&
    toTotalInches(room.widthFt, room.widthIn) > 0;
  const roomDimsLine = hasRoomDims
    ? `ROOM DIMENSIONS: ${formatFtIn(room.lengthFt, room.lengthIn)} × ${formatFtIn(room.widthFt, room.widthIn)}, ceiling ${formatFtIn(room.heightFt, room.heightIn ?? 0)}. Respect realistic real-world scale.`
    : `ROOM SCALE: Exact dimensions were not entered — match realistic real-world proportions directly from IMAGE 1's architecture (door frames, windows, baseboards, and floor planks) and the uploaded item photos.`;

  return [
    stageGoal,
    referenceMapLines.length > 0
      ? `REFERENCE IMAGE MAP:\n${referenceMapLines.join('\n')}`
      : '',
    `ARCHITECTURE LOCK: Keep the exact same room shell, camera angle, ceiling, flooring, doors, windows, radiators/vents, and daylight direction from IMAGE 1. Do not widen the room or turn it into a different house.`,
    paintInstruction,
    stage === 'finishing' ? '' : roomDimsLine,
    reimagineDirective,
    stageChecklist.length > 0
      ? `MANDATORY VISIBLE CHECKLIST (EVERY ITEM MUST APPEAR IN THE OUTPUT PHOTO):\n${stageChecklist.join('\n')}`
      : '',
    stage !== 'finishing' && stageInventoryLines.length > 0
      ? `EXACT VISUAL DETAILS OF UPLOADED PIECES:\n${stageInventoryLines.join('\n')}`
      : '',
    stage === 'all' ? `ALL ITEMS TO PLACE:\n${itemsSummaryText}` : '',
    stage !== 'finishing' && editNote
      ? `REQUESTED REVISION FROM RENTER (MUST APPLY): ${editNote}`
      : '',
    stage !== 'finishing' && parsedPlan.layoutImagePrompt
      ? `ARRANGEMENT PLAN: ${parsedPlan.layoutImagePrompt}`
      : '',
    `REALISM: Grounded contact shadows beneath every leg, chair, table, sofa, and frame; believable reflections and natural lighting matching IMAGE 1's white balance. No text, labels, collages, split-screens, or watermarks.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

async function runWithOpenRouter(args: {
  room: MakeoverRequestPayload['room'];
  items: ItemPayload[];
  primaryPhoto: { mimeType: string; data: string; fullUrl: string };
  secondaryPhoto: { mimeType: string; data: string; fullUrl: string } | null;
  itemsSummaryText: string;
  roomDimensionsText: string;
  aspectRatio: SupportedAspectRatio;
  artworkCount: number;
  editNote?: string;
}): Promise<{
  parsedPlan: MakeoverPlan;
  afterImageUrl: string;
  usedItemPhotoCount: number;
  usedItemPhotoLabels: string[];
}> {
  const rawKey = process.env.OPENROUTER_API_KEY || '';
  const apiKey = rawKey
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^OPENROUTER_API_KEY\s*=\s*/i, '')
    .replace(/^Bearer\s+/i, '')
    .replace(/^['"\u201C\u201D\u2018\u2019]+|['"\u201C\u201D\u2018\u2019]+$/g, '')
    .trim();
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }

  const keyDiag = `len=${apiKey.length}, startsWithSkOr=${apiKey.startsWith('sk-or-')}, startsWithSkOrV1=${apiKey.startsWith('sk-or-v1-')}, hasWhitespace=${/\s/.test(apiKey)}`;

  const textModel = process.env.OPENROUTER_TEXT_MODEL?.trim() || DEFAULT_OPENROUTER_TEXT_MODEL;
  const imageModel = process.env.OPENROUTER_IMAGE_MODEL?.trim() || DEFAULT_OPENROUTER_IMAGE_MODEL;
  const referer = process.env.APP_URL?.trim() || 'https://sajaa.app';

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': referer,
    'X-Title': 'sajaa.',
  };

  // Step 1: Structured room plan via OpenRouter
  const planContent: Array<
    | { type: 'text'; text: string }
    | { type: 'image_url'; image_url: { url: string } }
  > = [
    {
      type: 'text',
      text: 'You are helping a renter settle into their new apartment using the furniture and belongings they already own. Write like a warm, observant, calm friend who has good spatial instincts and never tells them to buy new furniture.\n\nPrimary room photo (the exact view we will edit for the makeover):',
    },
    { type: 'image_url', image_url: { url: args.primaryPhoto.fullUrl } },
  ];

  if (args.secondaryPhoto) {
    planContent.push({ type: 'text', text: 'Second room photo (additional angle for spatial context):' });
    planContent.push({ type: 'image_url', image_url: { url: args.secondaryPhoto.fullUrl } });
  }

  const planItemPhotos = selectItemPhotosRoundRobin(args.items, 10);
  for (const entry of planItemPhotos) {
    const sizeNote = entry.sizeText ? ` (${entry.sizeText})` : '';
    for (const photo of entry.photos) {
      const angleLabel =
        photo.totalAngles > 1 ? ` — angle ${photo.angleIndex} of ${photo.totalAngles}` : '';
      planContent.push({
        type: 'text',
        text: `Photo of the renter's ${entry.item.category.replace('_', ' ')}: "${entry.item.label}"${sizeNote}${angleLabel}`,
      });
      planContent.push({ type: 'image_url', image_url: { url: photo.fullUrl } });
    }
  }

  planContent.push({
    type: 'text',
    text: buildPlanInstructions({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      roomDimensionsText: args.roomDimensionsText,
      artworkCount: args.artworkCount,
      photographedItemLabels: planItemPhotos.map((entry) => entry.item.label),
      editNote: args.editNote,
    }),
  });

  const planResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: textModel,
      messages: [
        {
          role: 'system',
          content:
            'You are a warm, practical home-arranging friend helping renters use what they already own. Respond strictly with valid JSON in natural sentence case using feet and inches only.',
        },
        {
          role: 'user',
          content: planContent,
        },
      ],
      response_format: { type: 'json_object' },
    }),
  });

  const planJson = (await planResponse.json().catch(() => ({}))) as {
    error?: { message?: string; code?: number };
    choices?: Array<{ message?: { content?: string } }>;
  };

  if (!planResponse.ok) {
    const errMsg = planJson.error?.message || `OpenRouter plan request failed (${planResponse.status})`;
    console.error('OpenRouter plan step failed:', { status: planResponse.status, model: textModel, keyDiag, errMsg });
    throw new Error(`${planResponse.status} ${errMsg} [${keyDiag}, model=${textModel}]`);
  }

  const rawPlanText = planJson.choices?.[0]?.message?.content;
  if (!rawPlanText) {
    throw new Error('OpenRouter returned an empty layout plan.');
  }
  const parsedPlan = parseJsonLeniently(rawPlanText);

  // Step 2: Furniture-first two-pass image staging via OpenRouter
  const startedAt = Date.now();
  const floorItems = args.items.filter((i) => i.category !== 'artwork');
  const artworkItems = args.items.filter((i) => i.category === 'artwork');
  const floorItemPhotos = selectItemPhotosRoundRobin(floorItems, 8);
  const artworkItemPhotos = selectItemPhotosRoundRobin(artworkItems, 6);

  const runOpenRouterImagePass = async (
    baseImageUrl: string,
    stagePhotos: SelectedItemPhotoEntry[],
    stage: EditStage
  ): Promise<string | null> => {
    const referenceMapLines: string[] = ['IMAGE 1: Base room photo to edit'];
    let imageNumber = 1;

    const imageContent: Array<
      | { type: 'text'; text: string }
      | { type: 'image_url'; image_url: { url: string } }
    > = [
      {
        type: 'text',
        text:
          stage === 'finishing'
            ? 'IMAGE 1 — ALREADY-FURNISHED ROOM (keep all furniture, rugs, floor, and walls exactly as shown; only add the uploaded artwork/mirrors below):'
            : 'IMAGE 1 — BASE ROOM PHOTO (reimagine this exact room by placing all uploaded furniture and pieces below inside it):',
      },
      { type: 'image_url', image_url: { url: baseImageUrl } },
    ];

    for (const entry of stagePhotos) {
      const sizeNote = entry.sizeText ? ` (${entry.sizeText})` : '';
      const visualDesc = lookupVisualDescription(parsedPlan, entry.item.label);
      const visualNote = visualDesc ? ` — appearance: ${visualDesc}` : '';
      for (const photo of entry.photos) {
        imageNumber++;
        const angleLabel =
          entry.photos.length > 1 ? ` (angle ${photo.angleIndex} of ${entry.photos.length})` : '';
        referenceMapLines.push(
          `IMAGE ${imageNumber}: MUST PLACE "${entry.item.label}"${sizeNote}${angleLabel}${visualNote}`
        );
        imageContent.push({
          type: 'text',
          text: `IMAGE ${imageNumber} — MUST REIMAGINE AND PLACE "${entry.item.label}"${sizeNote}${angleLabel}${visualNote} inside IMAGE 1 (extract this exact object, ignore IMAGE ${imageNumber}'s old background, adapt angle & lighting naturally to IMAGE 1):`,
        });
        imageContent.push({ type: 'image_url', image_url: { url: photo.fullUrl } });
      }
    }

    console.log('OpenRouter makeover image pass:', {
      stage,
      imageModel,
      photoCount: imageNumber - 1,
      itemLabels: stagePhotos.map((entry) => entry.item.label),
    });

    imageContent.push({
      type: 'text',
      text: buildImageEditPrompt({
        room: args.room,
        itemsSummaryText: args.itemsSummaryText,
        selectedItemPhotos: stagePhotos,
        referenceMapLines,
        parsedPlan,
        stage,
        editNote: args.editNote,
      }),
    });

    const controller = new AbortController();
    const timeoutMs = stage === 'finishing' ? 20_000 : 36_000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const imageResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: imageModel,
          messages: [{ role: 'user', content: imageContent }],
          modalities: ['image', 'text'],
          image_config: {
            aspect_ratio: args.aspectRatio,
          },
        }),
      });

      const imageJson = (await imageResponse.json().catch(() => ({}))) as {
        error?: { message?: string; code?: number };
        choices?: Array<{ message?: unknown }>;
      };

      if (!imageResponse.ok) {
        const errMsg =
          imageJson.error?.message || `OpenRouter image request failed (${imageResponse.status})`;
        console.error('OpenRouter image step failed:', {
          stage,
          status: imageResponse.status,
          model: imageModel,
          keyDiag,
          errMsg,
        });
        throw new Error(`${imageResponse.status} ${errMsg} [${keyDiag}, model=${imageModel}]`);
      }

      return extractImageUrlFromOpenRouterMessage(imageJson.choices?.[0]?.message);
    } finally {
      clearTimeout(timeoutId);
    }
  };

  let afterImageUrl: string | null = null;
  let usedItemPhotoCount = 0;
  let usedItemPhotoLabels: string[] = [];

  if (floorItemPhotos.length > 0 && artworkItemPhotos.length > 0) {
    // Pass 1: Place sofa, dining table, seating, rugs first (never starved by artwork!)
    const floorResultUrl = await runOpenRouterImagePass(
      args.primaryPhoto.fullUrl,
      floorItemPhotos,
      'floor'
    );
    if (!floorResultUrl) {
      throw new Error('OpenRouter did not return a makeover image preview. Please try again.');
    }
    afterImageUrl = floorResultUrl;
    usedItemPhotoCount = floorItemPhotos.reduce((sum, e) => sum + e.photos.length, 0);
    usedItemPhotoLabels = floorItemPhotos.map((e) => e.item.label);

    // Pass 2: Hang/lean artwork on top of the furnished room (if time budget allows)
    const elapsedMs = Date.now() - startedAt;
    if (elapsedMs < 34_000) {
      try {
        const finishedUrl = await runOpenRouterImagePass(
          floorResultUrl,
          artworkItemPhotos,
          'finishing'
        );
        if (finishedUrl) {
          afterImageUrl = finishedUrl;
          usedItemPhotoCount += artworkItemPhotos.reduce((sum, e) => sum + e.photos.length, 0);
          usedItemPhotoLabels = [
            ...usedItemPhotoLabels,
            ...artworkItemPhotos.map((e) => e.item.label),
          ];
        }
      } catch (finishingErr) {
        console.warn('Pass 2 artwork finishing pass skipped, keeping Pass 1 furnished image:', finishingErr);
      }
    } else {
      console.warn('Skipping Pass 2 artwork pass to stay within serverless timeout:', { elapsedMs });
    }
  } else {
    const allPhotos =
      floorItemPhotos.length > 0
        ? floorItemPhotos
        : artworkItemPhotos.length > 0
        ? artworkItemPhotos
        : [];
    const singleStage: EditStage = floorItemPhotos.length > 0 ? 'floor' : 'all';
    afterImageUrl = await runOpenRouterImagePass(args.primaryPhoto.fullUrl, allPhotos, singleStage);
    usedItemPhotoCount = allPhotos.reduce((sum, e) => sum + e.photos.length, 0);
    usedItemPhotoLabels = allPhotos.map((e) => e.item.label);
  }

  if (!afterImageUrl) {
    throw new Error('OpenRouter did not return a makeover image preview. Please try again.');
  }

  return { parsedPlan, afterImageUrl, usedItemPhotoCount, usedItemPhotoLabels };
}

async function runWithGemini(args: {
  room: MakeoverRequestPayload['room'];
  items: ItemPayload[];
  primaryPhoto: { mimeType: string; data: string; fullUrl: string };
  secondaryPhoto: { mimeType: string; data: string; fullUrl: string } | null;
  itemsSummaryText: string;
  roomDimensionsText: string;
  aspectRatio: SupportedAspectRatio;
  artworkCount: number;
  editNote?: string;
}): Promise<{
  parsedPlan: MakeoverPlan;
  afterImageUrl: string;
  usedItemPhotoCount: number;
  usedItemPhotoLabels: string[];
}> {
  const ai = getAiClient();

  const planInput: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [
    {
      type: 'text',
      text: 'You are helping a renter settle into their new apartment using the furniture and belongings they already own. Write like a warm, observant, calm friend who has good spatial instincts and never tells them to buy new furniture.\n\nPrimary room photo (the exact view we will edit for the makeover):',
    },
    { type: 'image', mime_type: args.primaryPhoto.mimeType, data: args.primaryPhoto.data },
  ];

  if (args.secondaryPhoto) {
    planInput.push({ type: 'text', text: 'Second room photo (additional angle for spatial context):' });
    planInput.push({
      type: 'image',
      mime_type: args.secondaryPhoto.mimeType,
      data: args.secondaryPhoto.data,
    });
  }

  const planItemPhotos = selectItemPhotosRoundRobin(args.items, 10);
  for (const entry of planItemPhotos) {
    const sizeNote = entry.sizeText ? ` (${entry.sizeText})` : '';
    for (const photo of entry.photos) {
      const angleLabel =
        photo.totalAngles > 1 ? ` — angle ${photo.angleIndex} of ${photo.totalAngles}` : '';
      planInput.push({
        type: 'text',
        text: `Photo of the renter's ${entry.item.category.replace('_', ' ')}: "${entry.item.label}"${sizeNote}${angleLabel}`,
      });
      planInput.push({
        type: 'image',
        mime_type: photo.mimeType,
        data: photo.data,
      });
    }
  }

  planInput.push({
    type: 'text',
    text: buildPlanInstructions({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      roomDimensionsText: args.roomDimensionsText,
      artworkCount: args.artworkCount,
      photographedItemLabels: planItemPhotos.map((entry) => entry.item.label),
      editNote: args.editNote,
    }),
  });

  // Step 1: Gemini Flash structured spatial plan
  const planInteraction = await ai.interactions.create({
    model: 'gemini-helium',
    input: planInput,
    system_instruction:
      'You are a warm, practical home-arranging friend helping renters use what they already own. Write in natural sentence case, using feet and inches only. Be specific to the real photos and measurements provided.',
    generation_config: {
      thinking_level: 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          visualInventory: {
            type: 'array',
            description: 'Exact visual description of each item that has attached photo(s).',
            items: {
              type: 'object',
              properties: {
                itemLabel: { type: 'string' },
                visualDescription: { type: 'string' },
              },
              required: ['itemLabel', 'visualDescription'],
            },
          },
          placementTips: {
            type: 'array',
            items: { type: 'string' },
            description: '3 to 5 plain-English placement tips specific to the room photo.',
          },
          paintSuggestion: {
            type: 'object',
            properties: {
              hasSuggestion: { type: 'boolean' },
              summary: { type: 'string' },
              shades: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    hex: { type: 'string' },
                    reason: { type: 'string' },
                  },
                  required: ['name', 'hex', 'reason'],
                },
              },
            },
            required: ['hasSuggestion', 'summary', 'shades'],
          },
          artGuide: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                itemLabel: { type: 'string' },
                wallZone: { type: 'string' },
                hangingHeightInches: { type: 'string' },
                spacingInches: { type: 'string' },
                groupingTip: { type: 'string' },
                mountingMethod: { type: 'string' },
                damageFreeNote: { type: 'string' },
              },
              required: [
                'itemLabel',
                'wallZone',
                'hangingHeightInches',
                'spacingInches',
                'groupingTip',
                'mountingMethod',
                'damageFreeNote',
              ],
            },
          },
          clearanceFlags: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                itemLabel: { type: 'string' },
                issueType: { type: 'string' },
                explanation: { type: 'string' },
                suggestion: { type: 'string' },
              },
              required: ['itemLabel', 'issueType', 'explanation', 'suggestion'],
            },
          },
          layoutImagePrompt: {
            type: 'string',
            description: 'Concrete placement directive for editing the primary room photo.',
          },
        },
        required: [
          'visualInventory',
          'placementTips',
          'paintSuggestion',
          'artGuide',
          'clearanceFlags',
          'layoutImagePrompt',
        ],
      },
    },
    store: false,
  });

  const planRaw = extractTextFromInteraction(planInteraction);
  if (!planRaw) {
    throw new Error('Empty placement plan returned.');
  }
  const parsedPlan = parseJsonLeniently(planRaw);

  // Step 2: Furniture-first two-pass image staging via Gemini
  const floorItems = args.items.filter((i) => i.category !== 'artwork');
  const artworkItems = args.items.filter((i) => i.category === 'artwork');
  const floorItemPhotos = selectItemPhotosRoundRobin(floorItems, 8);
  const artworkItemPhotos = selectItemPhotosRoundRobin(artworkItems, 6);

  const runGeminiImagePass = async (
    basePhoto: { mimeType: string; data: string },
    stagePhotos: SelectedItemPhotoEntry[],
    stage: EditStage
  ): Promise<string | null> => {
    const referenceMapLines: string[] = ['IMAGE 1: Base room photo to edit'];
    let imageNumber = 1;

    const imageInput: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
    > = [
      {
        type: 'text',
        text:
          stage === 'finishing'
            ? 'IMAGE 1 — ALREADY-FURNISHED ROOM (keep all furniture, rugs, floor, and walls exactly as shown; only add the uploaded artwork/mirrors below):'
            : 'IMAGE 1 — BASE ROOM PHOTO (reimagine this exact room by placing all uploaded furniture and pieces below inside it):',
      },
      {
        type: 'image',
        mime_type: basePhoto.mimeType,
        data: basePhoto.data,
      },
    ];

    for (const entry of stagePhotos) {
      const sizeNote = entry.sizeText ? ` (${entry.sizeText})` : '';
      const visualDesc = lookupVisualDescription(parsedPlan, entry.item.label);
      const visualNote = visualDesc ? ` — appearance: ${visualDesc}` : '';
      for (const photo of entry.photos) {
        imageNumber++;
        const angleLabel =
          entry.photos.length > 1 ? ` (angle ${photo.angleIndex} of ${entry.photos.length})` : '';
        referenceMapLines.push(
          `IMAGE ${imageNumber}: MUST PLACE "${entry.item.label}"${sizeNote}${angleLabel}${visualNote}`
        );
        imageInput.push({
          type: 'text',
          text: `IMAGE ${imageNumber} — MUST REIMAGINE AND PLACE "${entry.item.label}"${sizeNote}${angleLabel}${visualNote} inside IMAGE 1 (extract this exact object, ignore IMAGE ${imageNumber}'s old background, adapt angle & lighting naturally to IMAGE 1):`,
        });
        imageInput.push({
          type: 'image',
          mime_type: photo.mimeType,
          data: photo.data,
        });
      }
    }

    imageInput.push({
      type: 'text',
      text: buildImageEditPrompt({
        room: args.room,
        itemsSummaryText: args.itemsSummaryText,
        selectedItemPhotos: stagePhotos,
        referenceMapLines,
        parsedPlan,
        stage,
        editNote: args.editNote,
      }),
    });

    const imageInteraction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: imageInput,
      response_format: {
        type: 'image',
        aspect_ratio: args.aspectRatio,
      },
      store: false,
    });

    return extractImageDataUrlFromInteraction(imageInteraction);
  };

  let afterImageUrl: string | null = null;
  let usedItemPhotoCount = 0;
  let usedItemPhotoLabels: string[] = [];

  if (floorItemPhotos.length > 0 && artworkItemPhotos.length > 0) {
    const floorResultUrl = await runGeminiImagePass(args.primaryPhoto, floorItemPhotos, 'floor');
    if (!floorResultUrl) {
      throw new Error('The image model did not return a preview image. Please try again.');
    }
    afterImageUrl = floorResultUrl;
    usedItemPhotoCount = floorItemPhotos.reduce((sum, e) => sum + e.photos.length, 0);
    usedItemPhotoLabels = floorItemPhotos.map((e) => e.item.label);

    const parsedFloorImg = parseDataUrl(floorResultUrl);
    if (parsedFloorImg) {
      try {
        const finishedUrl = await runGeminiImagePass(parsedFloorImg, artworkItemPhotos, 'finishing');
        if (finishedUrl) {
          afterImageUrl = finishedUrl;
          usedItemPhotoCount += artworkItemPhotos.reduce((sum, e) => sum + e.photos.length, 0);
          usedItemPhotoLabels = [
            ...usedItemPhotoLabels,
            ...artworkItemPhotos.map((e) => e.item.label),
          ];
        }
      } catch (finishingErr) {
        console.warn('Gemini Pass 2 artwork pass skipped, keeping Pass 1 furnished image:', finishingErr);
      }
    }
  } else {
    const allPhotos =
      floorItemPhotos.length > 0
        ? floorItemPhotos
        : artworkItemPhotos.length > 0
        ? artworkItemPhotos
        : [];
    const singleStage: EditStage = floorItemPhotos.length > 0 ? 'floor' : 'all';
    afterImageUrl = await runGeminiImagePass(args.primaryPhoto, allPhotos, singleStage);
    usedItemPhotoCount = allPhotos.reduce((sum, e) => sum + e.photos.length, 0);
    usedItemPhotoLabels = allPhotos.map((e) => e.item.label);
  }

  if (!afterImageUrl) {
    throw new Error('The image model did not return a preview image. Please try again.');
  }

  return { parsedPlan, afterImageUrl, usedItemPhotoCount, usedItemPhotoLabels };
}

export async function handleMakeoverRequest(rawBody: unknown): Promise<MakeoverHandlerResult> {
  const validation = validateRequest(rawBody);
  if (!validation.ok) {
    return { status: 400, body: { error: validation.error } };
  }

  const { room, items, editNote } = validation.data;
  const primaryPhoto = parseDataUrl(room.photos[0].dataUrl);
  if (!primaryPhoto) {
    return {
      status: 400,
      body: {
        error: 'The primary room photo could not be read. Please re-upload a JPG, PNG, or WebP photo.',
      },
    };
  }

  const secondaryPhoto = room.photos[1] ? parseDataUrl(room.photos[1].dataUrl) : null;
  const mathSummary = buildMathSummary(room, items);
  const artworkItems = items.filter((i) => i.category === 'artwork');
  const furnitureItems = items.filter((i) => i.category === 'furniture');
  const softItems = items.filter((i) => i.category === 'soft_furnishing');

  const describeItem = (item: ItemPayload) => {
    const sizeText = formatItemSize(item);
    const photoCount = getItemPhotoList(item).length;
    const photoNote =
      photoCount === 1
        ? ' (1 photo attached)'
        : photoCount > 1
        ? ` (${photoCount} photos attached)`
        : '';
    return `- ${item.label}${sizeText ? ` · ${sizeText}` : ' · size not provided (estimate from photo)'}${photoNote}`;
  };

  const itemsSummaryText = [
    furnitureItems.length
      ? `Furniture:\n${furnitureItems.map(describeItem).join('\n')}`
      : 'Furniture: none listed',
    softItems.length
      ? `Soft furnishings:\n${softItems.map(describeItem).join('\n')}`
      : 'Soft furnishings: none listed',
    artworkItems.length
      ? `Artwork & mirrors:\n${artworkItems.map(describeItem).join('\n')}`
      : 'Artwork & mirrors: none listed',
  ].join('\n\n');

  const dimensionsLine = mathSummary.hasRoomDims
    ? `Dimensions: ${formatFtIn(room.lengthFt, room.lengthIn)} length × ${formatFtIn(room.widthFt, room.widthIn)} width × ${formatFtIn(room.heightFt, room.heightIn ?? 0)} ceiling height (approx. ${mathSummary.roomAreaSqFt} sq ft)`
    : 'Dimensions: Not provided — estimate room proportions, ceiling height, and realistic furniture scale visually from the room photo(s) and item photo(s).';
  const footprintLine =
    mathSummary.hasRoomDims && mathSummary.sizedFurnitureCount > 0
      ? `Furniture footprint: approx. ${mathSummary.furnitureFootprintSqFt} sq ft (${mathSummary.coveragePct}% of floor area)`
      : mathSummary.sizedFurnitureCount > 0
      ? `Furniture footprint (for items with measurements): approx. ${mathSummary.furnitureFootprintSqFt} sq ft`
      : 'Furniture footprint: Estimate visually from the uploaded photos.';
  const mathNotesLine = mathSummary.hasRoomDims
    ? mathSummary.mathNotes.length > 0
      ? mathSummary.mathNotes.join(' ')
      : 'No hard dimension conflicts detected by math alone; still inspect doors, closets, windows, radiators, and walkways visually.'
    : 'No room measurements were entered; rely strictly on visual inspection of the uploaded photos for doors, closets, windows, radiators, and walkways.';

  const roomDimensionsText = `Room type: ${room.type}
${dimensionsLine}
${footprintLine}
Obstacles noted by renter: ${room.obstacles.length > 0 ? room.obstacles.join(', ') : 'None checked (still check the room photos visually)'}
Allowed to paint walls?: ${room.allowPaint ? 'YES — renter is open to a subtle, warm, renter-friendly paint refresh.' : 'NO — strictly keep the existing wall paint color unchanged.'}
Dimension math notes: ${mathNotesLine}`;

  const aspectRatio = pickClosestAspectRatio(room.photos[0].width, room.photos[0].height);
  const provider: 'openrouter' | 'gemini' = process.env.OPENROUTER_API_KEY?.trim()
    ? 'openrouter'
    : 'gemini';

  try {
    const { parsedPlan, afterImageUrl, usedItemPhotoCount, usedItemPhotoLabels } =
      provider === 'openrouter'
        ? await runWithOpenRouter({
            room,
            items,
            primaryPhoto,
            secondaryPhoto,
            itemsSummaryText,
            roomDimensionsText,
            aspectRatio,
            artworkCount: artworkItems.length,
            editNote,
          })
        : await runWithGemini({
            room,
            items,
            primaryPhoto,
            secondaryPhoto,
            itemsSummaryText,
            roomDimensionsText,
            aspectRatio,
            artworkCount: artworkItems.length,
            editNote,
          });

    const normalizedPaintSuggestion =
      room.allowPaint &&
      parsedPlan.paintSuggestion?.hasSuggestion &&
      (parsedPlan.paintSuggestion.shades?.length ?? 0) > 0
        ? {
            summary: parsedPlan.paintSuggestion.summary || '',
            shades: parsedPlan.paintSuggestion.shades ?? [],
          }
        : null;

    return {
      status: 200,
      body: {
        afterImageUrl,
        placementTips: Array.isArray(parsedPlan.placementTips) ? parsedPlan.placementTips : [],
        paintSuggestion: normalizedPaintSuggestion,
        artGuide: Array.isArray(parsedPlan.artGuide) ? parsedPlan.artGuide : [],
        clearanceFlags: Array.isArray(parsedPlan.clearanceFlags) ? parsedPlan.clearanceFlags : [],
        generatedAt: new Date().toISOString(),
        generatedWithPaint: room.allowPaint,
        usedItemPhotoCount,
        usedItemPhotoLabels,
      },
    };
  } catch (err) {
    console.error(`Makeover generation failed (${provider}):`, err);
    const mapped = mapApiError(err, provider);
    return { status: mapped.status, body: { error: mapped.message } };
  }
}
