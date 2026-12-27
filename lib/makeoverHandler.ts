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

export interface PaintColorChoice {
  name: string;
  hex: string;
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
    paintColor?: PaintColorChoice | null;
    photos: RoomPhotoPayload[];
  };
  items: ItemPayload[];
  editNote?: string;
}

export interface MakeoverPlan {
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
const FALLBACK_DISTINCT_PAINT: PaintColorChoice = { name: 'Sage olive', hex: '#7D9075' };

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

function normalizePaintChoice(raw: unknown): PaintColorChoice | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as { name?: unknown; hex?: unknown };
  const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
  const hex = typeof candidate.hex === 'string' ? candidate.hex.trim() : '';
  if (!name || !/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  return { name, hex: hex.toUpperCase() };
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
        'That took a bit too long to come back. Your room photo and selected items are still saved here — please try again.',
    };
  }
  const safeDetail = rawMessage.replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]').slice(0, 220);
  return {
    status: 502,
    message:
      provider === 'openrouter'
        ? `Something interrupted the room preview (${safeDetail}). Your room photo and selected items are saved safely — please try again.`
        : 'Something interrupted the room preview before it finished. Your room photo and selected items are saved safely — please try again.',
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
      error: 'Please select at least one item from the list before creating your makeover.',
    };
  }

  const normalizedItems: ItemPayload[] = [];
  for (const item of payload.items) {
    const trimmedLabel = typeof item?.label === 'string' ? item.label.trim() : '';
    if (!trimmedLabel) {
      return {
        ok: false,
        error: 'Every selected item needs a name before we arrange your space.',
      };
    }
    normalizedItems.push({
      ...item,
      label: trimmedLabel,
      // Intentionally ignore any legacy cached furniture photos from older drafts.
      photoDataUrl: null,
      photoDataUrls: [],
    });
  }

  const editNote =
    typeof payload.editNote === 'string' ? payload.editNote.trim().slice(0, 600) : '';

  const normalizedPaintColor = payload.room.allowPaint
    ? normalizePaintChoice(payload.room.paintColor)
    : null;

  return {
    ok: true,
    data: {
      room: {
        ...payload.room,
        allowPaint: Boolean(payload.room.allowPaint),
        paintColor: normalizedPaintColor,
      },
      items: normalizedItems,
      editNote: editNote || undefined,
    },
  };
}

function resolveAppliedPaint(
  room: MakeoverRequestPayload['room'],
  parsedPlan: MakeoverPlan
): PaintColorChoice | null {
  if (!room.allowPaint) return null;
  if (room.paintColor) return room.paintColor;
  const firstShade = parsedPlan.paintSuggestion?.shades?.[0];
  if (firstShade?.name && firstShade?.hex && /^#[0-9a-fA-F]{6}$/.test(firstShade.hex.trim())) {
    return { name: firstShade.name.trim(), hex: firstShade.hex.trim().toUpperCase() };
  }
  return FALLBACK_DISTINCT_PAINT;
}

function buildPlanInstructions(args: {
  room: MakeoverRequestPayload['room'];
  itemsSummaryText: string;
  roomDimensionsText: string;
  artworkCount: number;
  editNote?: string;
}): string {
  const { room, itemsSummaryText, roomDimensionsText, artworkCount, editNote } = args;

  const paintJsonInstruction = !room.allowPaint
    ? '{ "hasSuggestion": false, "summary": "", "shades": [] }. Do not suggest painting the walls.'
    : room.paintColor
    ? `object locked to the renter's chosen wall color: { "hasSuggestion": true, "summary": "1 very short sentence on how ${room.paintColor.name} (${room.paintColor.hex}) works with the room's light and items.", "shades": [{ "name": "${room.paintColor.name}", "hex": "${room.paintColor.hex}", "reason": "Selected wall color" }] }.`
    : 'object with { "hasSuggestion": true, "summary": "1 very short sentence explaining the wall color change.", "shades": [{ "name": "...", "hex": "#RRGGBB", "reason": "short phrase" }] }. Choose ONE clearly noticeable, distinct, non-white warm renter-friendly wall color (for example sage olive, terracotta clay, dusty blue, warm greige, soft ochre, or deep forest) that visibly differs from the room\'s existing wall color. Do NOT pick pure white, cream, off-white, or a shade nearly identical to the current walls.';

  const editNoteBlock = editNote
    ? `\n\nRenter's requested change for this revision: "${editNote}"\nFollow this change closely in placementTips, clearanceFlags (note if it causes any issue), and layoutImagePrompt.`
    : '';

  return `${roomDimensionsText}\n\nSelected belongings the renter is bringing:\n${itemsSummaryText}${editNoteBlock}\n\nReturn a single valid JSON object with these exact keys:
1. "placementTips": array of 1 to 2 very short, plain-English bullet sentences (max ~18 words each) explaining the key placement move in this room. Keep it crisp and scannable — no long paragraphs.
2. "paintSuggestion": ${paintJsonInstruction}
3. "artGuide": ${
    artworkCount > 0
      ? 'array with one concise entry per selected artwork/mirror item, each having { "itemLabel", "wallZone", "hangingHeightInches", "spacingInches", "groupingTip", "mountingMethod", "damageFreeNote" }. Keep every value short (a brief phrase in inches, renter-friendly damage-free mounting).'
      : 'empty array [] since no artwork or mirrors were selected.'
  }
4. "clearanceFlags": array of honest, real fit issues ONLY if something genuinely looks too big or blocks a door/closet/window/radiator/walkway. Keep explanation and suggestion to 1 short sentence each. Return [] if everything fits comfortably.
5. "layoutImagePrompt": concise, concrete 1-paragraph art-direction prompt describing the exact arrangement of EVERY selected item inside the primary room photo (where each piece sits relative to the left wall, right wall, window, floor, and back wall; rugs under seating; artwork hung on walls). ${
    room.allowPaint
      ? room.paintColor
        ? `Explicitly describe ALL main visible walls freshly painted matte ${room.paintColor.name} (${room.paintColor.hex}), with trim, ceiling, doors, and windows kept unchanged.`
        : 'Explicitly describe ALL main visible walls freshly painted in your chosen distinct, non-white matte shade from paintSuggestion, with trim, ceiling, doors, and windows kept unchanged.'
      : 'Explicitly instruct keeping the existing wall color unchanged.'
  }

Never use the word "AI", never use all-caps shouting, and never push buying new furniture.`;
}

function buildImageEditPrompt(args: {
  room: MakeoverRequestPayload['room'];
  itemsSummaryText: string;
  parsedPlan: MakeoverPlan;
  appliedPaint: PaintColorChoice | null;
  editNote?: string;
  viewIndex?: number;
  totalViews?: number;
}): string {
  const {
    room,
    itemsSummaryText,
    parsedPlan,
    appliedPaint,
    editNote,
    viewIndex = 0,
    totalViews = 1,
  } = args;

  const paintInstruction = appliedPaint
    ? `WALL PAINT (MUST APPLY VISIBLY): Repaint ALL main visible wall surfaces in this exact color — ${appliedPaint.name} (${appliedPaint.hex}) — using a realistic matte interior paint finish that follows the room's natural daylight, corners, and shadows. The wall color change MUST be clearly noticeable compared to IMAGE 1. Keep the ceiling, baseboards, trim, doors, windows, radiators, and flooring in their original colors.`
    : `WALL PAINT: STRICTLY PRESERVE the exact existing wall color, paint finish, baseboards, trim, and texture from IMAGE 1. Do NOT repaint or tint the walls.`;

  const hasRoomDims =
    toTotalInches(room.lengthFt, room.lengthIn) > 0 &&
    toTotalInches(room.widthFt, room.widthIn) > 0;
  const roomDimsLine = hasRoomDims
    ? `ROOM DIMENSIONS: ${formatFtIn(room.lengthFt, room.lengthIn)} × ${formatFtIn(room.widthFt, room.widthIn)}, ceiling ${formatFtIn(room.heightFt, room.heightIn ?? 0)}. Respect realistic real-world scale.`
    : `ROOM SCALE: Exact dimensions were not entered — match realistic real-world proportions directly from IMAGE 1's architecture (door frames, windows, baseboards, and floor planks).`;

  const angleNote =
    totalViews > 1
      ? `CAMERA VIEW: This is View ${viewIndex + 1} of ${totalViews} of the exact same room makeover. Keep the furniture styles, materials, colors, rug, artwork, and wall paint color completely consistent with the shared arrangement plan, viewed naturally from IMAGE 1's specific camera angle.`
      : '';

  return [
    `TASK: Create a realistic edited photograph of IMAGE 1 (the renter's real ${room.type.toLowerCase()} photo) with the selected belongings thoughtfully arranged inside that exact room.`,
    angleNote,
    `ARCHITECTURE LOCK: Keep the exact same room layout, camera angle, ceiling, flooring, doors, windows, radiators/vents, and daylight direction from IMAGE 1. Do not widen the room or turn it into a different house.`,
    paintInstruction,
    roomDimsLine,
    `SELECTED ITEMS TO INCLUDE (MUST BE CLEARLY VISIBLE):\n${itemsSummaryText}`,
    `STAGING GUIDANCE: Arrange every selected item naturally at realistic scale in warm, cohesive renter-friendly style suited to the room. If IMAGE 1 contains existing clutter, boxes, or conflicting furniture where the selected pieces should sit, cleanly remove or replace it so the selected layout reads clearly.`,
    editNote ? `REQUESTED REVISION FROM RENTER (MUST APPLY): ${editNote}` : '',
    parsedPlan.layoutImagePrompt ? `ARRANGEMENT PLAN: ${parsedPlan.layoutImagePrompt}` : '',
    `REALISM: Grounded contact shadows beneath every leg, chair, table, sofa, rug edge, and frame; believable reflections and natural lighting matching IMAGE 1's white balance. No text, labels, collages, split-screens, or watermarks.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

interface ParsedRoomView {
  photoId: string;
  mimeType: string;
  data: string;
  fullUrl: string;
  aspectRatio: SupportedAspectRatio;
}

async function runWithOpenRouter(args: {
  room: MakeoverRequestPayload['room'];
  views: ParsedRoomView[];
  itemsSummaryText: string;
  roomDimensionsText: string;
  artworkCount: number;
  editNote?: string;
}): Promise<{
  parsedPlan: MakeoverPlan;
  afterImageUrl: string;
  afterViews: Array<{ photoId: string; afterImageUrl: string }>;
  appliedPaint: PaintColorChoice | null;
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

  const primaryPhoto = args.views[0];
  const secondaryPhoto = args.views[1] ?? null;

  // Step 1: Structured room plan via OpenRouter
  const planContent: Array<
    | { type: 'text'; text: string }
    | { type: 'image_url'; image_url: { url: string } }
  > = [
    {
      type: 'text',
      text: 'You are helping a renter settle into their new apartment using the furniture and belongings they selected. Write like a warm, observant, calm friend who has good spatial instincts and never tells them to buy new furniture.\n\nRoom photo 1 (first camera angle to edit):',
    },
    { type: 'image_url', image_url: { url: primaryPhoto.fullUrl } },
  ];

  if (secondaryPhoto) {
    planContent.push({
      type: 'text',
      text: 'Room photo 2 (second camera angle of the exact same room — we will also edit this view so both angles match):',
    });
    planContent.push({ type: 'image_url', image_url: { url: secondaryPhoto.fullUrl } });
  }

  planContent.push({
    type: 'text',
    text: buildPlanInstructions({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      roomDimensionsText: args.roomDimensionsText,
      artworkCount: args.artworkCount,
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
            'You are a warm, practical home-arranging friend helping renters arrange what they selected. Respond strictly with valid JSON in natural sentence case using feet and inches only.',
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
  const appliedPaint = resolveAppliedPaint(args.room, parsedPlan);

  // Step 2: Generate makeover edits for all uploaded views in parallel
  const generateSingleView = async (view: ParsedRoomView, viewIndex: number) => {
    const imagePrompt = buildImageEditPrompt({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      parsedPlan,
      appliedPaint,
      editNote: args.editNote,
      viewIndex,
      totalViews: args.views.length,
    });

    console.log('OpenRouter makeover single-pass image edit:', {
      imageModel,
      view: viewIndex + 1,
      totalViews: args.views.length,
      allowPaint: args.room.allowPaint,
      appliedPaint,
    });

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45_000);

    try {
      const imageResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: imageModel,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `IMAGE 1 — BASE ROOM PHOTO (View ${viewIndex + 1} of ${args.views.length} — edit this exact angle with the selected items and wall paint instruction below):`,
                },
                { type: 'image_url', image_url: { url: view.fullUrl } },
                { type: 'text', text: imagePrompt },
              ],
            },
          ],
          modalities: ['image', 'text'],
          image_config: {
            aspect_ratio: view.aspectRatio,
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
          view: viewIndex + 1,
          status: imageResponse.status,
          model: imageModel,
          keyDiag,
          errMsg,
        });
        throw new Error(`${imageResponse.status} ${errMsg} [${keyDiag}, model=${imageModel}]`);
      }

      const url = extractImageUrlFromOpenRouterMessage(imageJson.choices?.[0]?.message);
      if (!url) {
        throw new Error('OpenRouter did not return a makeover image preview. Please try again.');
      }

      return { photoId: view.photoId, afterImageUrl: url };
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const viewResults = await Promise.allSettled(
    args.views.map((view, idx) => generateSingleView(view, idx))
  );

  const primaryResult = viewResults[0];
  if (primaryResult.status === 'rejected') {
    throw primaryResult.reason;
  }

  const afterViews: Array<{ photoId: string; afterImageUrl: string }> = [primaryResult.value];
  for (let i = 1; i < viewResults.length; i++) {
    const res = viewResults[i];
    if (res.status === 'fulfilled') {
      afterViews.push(res.value);
    } else {
      console.warn(`OpenRouter view ${i + 1} generation failed, keeping primary view:`, res.reason);
    }
  }

  return {
    parsedPlan,
    afterImageUrl: primaryResult.value.afterImageUrl,
    afterViews,
    appliedPaint,
  };
}

async function runWithGemini(args: {
  room: MakeoverRequestPayload['room'];
  views: ParsedRoomView[];
  itemsSummaryText: string;
  roomDimensionsText: string;
  artworkCount: number;
  editNote?: string;
}): Promise<{
  parsedPlan: MakeoverPlan;
  afterImageUrl: string;
  afterViews: Array<{ photoId: string; afterImageUrl: string }>;
  appliedPaint: PaintColorChoice | null;
}> {
  const ai = getAiClient();

  const primaryPhoto = args.views[0];
  const secondaryPhoto = args.views[1] ?? null;

  const planInput: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [
    {
      type: 'text',
      text: 'You are helping a renter settle into their new apartment using the furniture and belongings they selected. Write like a warm, observant, calm friend who has good spatial instincts and never tells them to buy new furniture.\n\nRoom photo 1 (first camera angle to edit):',
    },
    { type: 'image', mime_type: primaryPhoto.mimeType, data: primaryPhoto.data },
  ];

  if (secondaryPhoto) {
    planInput.push({
      type: 'text',
      text: 'Room photo 2 (second camera angle of the exact same room — we will also edit this view so both angles match):',
    });
    planInput.push({
      type: 'image',
      mime_type: secondaryPhoto.mimeType,
      data: secondaryPhoto.data,
    });
  }

  planInput.push({
    type: 'text',
    text: buildPlanInstructions({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      roomDimensionsText: args.roomDimensionsText,
      artworkCount: args.artworkCount,
      editNote: args.editNote,
    }),
  });

  // Step 1: Gemini Flash structured spatial plan
  const planInteraction = await ai.interactions.create({
    model: 'gemini-helium',
    input: planInput,
    system_instruction:
      'You are a warm, practical home-arranging friend helping renters arrange what they selected. Write in natural sentence case, using feet and inches only. Be specific to the real room photo and measurements provided.',
    generation_config: {
      thinking_level: 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          placementTips: {
            type: 'array',
            items: { type: 'string' },
            description: '1 to 2 very short plain-English placement tips specific to the room photo.',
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
  const appliedPaint = resolveAppliedPaint(args.room, parsedPlan);

  // Step 2: Generate makeover edits for all uploaded views in parallel via Gemini
  const generateSingleGeminiView = async (view: ParsedRoomView, viewIndex: number) => {
    const imagePrompt = buildImageEditPrompt({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      parsedPlan,
      appliedPaint,
      editNote: args.editNote,
      viewIndex,
      totalViews: args.views.length,
    });

    const imageInteraction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: [
        {
          type: 'text',
          text: `IMAGE 1 — BASE ROOM PHOTO (View ${viewIndex + 1} of ${args.views.length} — edit this exact angle with the selected items and wall paint instruction below):`,
        },
        {
          type: 'image',
          mime_type: view.mimeType,
          data: view.data,
        },
        { type: 'text', text: imagePrompt },
      ],
      response_format: {
        type: 'image',
        aspect_ratio: view.aspectRatio,
      },
      store: false,
    });

    const url = extractImageDataUrlFromInteraction(imageInteraction);
    if (!url) {
      throw new Error('The image model did not return a preview image. Please try again.');
    }

    return { photoId: view.photoId, afterImageUrl: url };
  };

  const viewResults = await Promise.allSettled(
    args.views.map((view, idx) => generateSingleGeminiView(view, idx))
  );

  const primaryResult = viewResults[0];
  if (primaryResult.status === 'rejected') {
    throw primaryResult.reason;
  }

  const afterViews: Array<{ photoId: string; afterImageUrl: string }> = [primaryResult.value];
  for (let i = 1; i < viewResults.length; i++) {
    const res = viewResults[i];
    if (res.status === 'fulfilled') {
      afterViews.push(res.value);
    } else {
      console.warn(`Gemini view ${i + 1} generation failed, keeping primary view:`, res.reason);
    }
  }

  return {
    parsedPlan,
    afterImageUrl: primaryResult.value.afterImageUrl,
    afterViews,
    appliedPaint,
  };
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

  const parsedViews: ParsedRoomView[] = [
    {
      photoId: room.photos[0].id || 'photo_1',
      ...primaryPhoto,
      aspectRatio: pickClosestAspectRatio(room.photos[0].width, room.photos[0].height),
    },
  ];
  if (room.photos[1]) {
    const secondaryPhoto = parseDataUrl(room.photos[1].dataUrl);
    if (secondaryPhoto) {
      parsedViews.push({
        photoId: room.photos[1].id || 'photo_2',
        ...secondaryPhoto,
        aspectRatio: pickClosestAspectRatio(room.photos[1].width, room.photos[1].height),
      });
    }
  }
  const mathSummary = buildMathSummary(room, items);
  const artworkItems = items.filter((i) => i.category === 'artwork');
  const furnitureItems = items.filter((i) => i.category === 'furniture');
  const softItems = items.filter((i) => i.category === 'soft_furnishing');

  const describeItem = (item: ItemPayload) => {
    const sizeText = formatItemSize(item);
    return `- ${item.label}${sizeText ? ` · ${sizeText}` : ''}`;
  };

  const itemsSummaryText = [
    furnitureItems.length ? `Furniture:\n${furnitureItems.map(describeItem).join('\n')}` : '',
    softItems.length ? `Soft furnishings:\n${softItems.map(describeItem).join('\n')}` : '',
    artworkItems.length ? `Artwork & mirrors:\n${artworkItems.map(describeItem).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const dimensionsLine = mathSummary.hasRoomDims
    ? `Dimensions: ${formatFtIn(room.lengthFt, room.lengthIn)} length × ${formatFtIn(room.widthFt, room.widthIn)} width × ${formatFtIn(room.heightFt, room.heightIn ?? 0)} ceiling height (approx. ${mathSummary.roomAreaSqFt} sq ft)`
    : 'Dimensions: Not provided — estimate room proportions, ceiling height, and realistic furniture scale visually from the room photo(s).';
  const footprintLine =
    mathSummary.hasRoomDims && mathSummary.sizedFurnitureCount > 0
      ? `Furniture footprint: approx. ${mathSummary.furnitureFootprintSqFt} sq ft (${mathSummary.coveragePct}% of floor area)`
      : mathSummary.sizedFurnitureCount > 0
      ? `Furniture footprint (for items with measurements): approx. ${mathSummary.furnitureFootprintSqFt} sq ft`
      : 'Furniture footprint: Estimate realistic scale visually from the room photo.';
  const mathNotesLine = mathSummary.hasRoomDims
    ? mathSummary.mathNotes.length > 0
      ? mathSummary.mathNotes.join(' ')
      : 'No hard dimension conflicts detected by math alone; still inspect doors, closets, windows, radiators, and walkways visually.'
    : 'No room measurements were entered; rely strictly on visual inspection of the uploaded room photo for doors, closets, windows, radiators, and walkways.';

  const paintPreferenceLine = !room.allowPaint
    ? 'NO — strictly keep the existing wall paint color unchanged.'
    : room.paintColor
    ? `YES — renter chose ${room.paintColor.name} (${room.paintColor.hex}). Apply this exact color visibly to the walls.`
    : 'YES — renter wants a clearly visible, distinct, non-white warm renter-friendly paint color applied to the walls.';

  const roomDimensionsText = `Room type: ${room.type}
${dimensionsLine}
${footprintLine}
Obstacles noted by renter: ${room.obstacles.length > 0 ? room.obstacles.join(', ') : 'None checked (still check the room photos visually)'}
Allowed to paint walls?: ${paintPreferenceLine}
Dimension math notes: ${mathNotesLine}`;

  const provider: 'openrouter' | 'gemini' = process.env.OPENROUTER_API_KEY?.trim()
    ? 'openrouter'
    : 'gemini';

  try {
    const { parsedPlan, afterImageUrl, afterViews, appliedPaint } =
      provider === 'openrouter'
        ? await runWithOpenRouter({
            room,
            views: parsedViews,
            itemsSummaryText,
            roomDimensionsText,
            artworkCount: artworkItems.length,
            editNote,
          })
        : await runWithGemini({
            room,
            views: parsedViews,
            itemsSummaryText,
            roomDimensionsText,
            artworkCount: artworkItems.length,
            editNote,
          });

    const normalizedPaintSuggestion = appliedPaint
      ? {
          summary:
            parsedPlan.paintSuggestion?.summary?.trim() ||
            `Walls previewed in ${appliedPaint.name} (${appliedPaint.hex}).`,
          shades: room.paintColor
            ? [
                {
                  name: room.paintColor.name,
                  hex: room.paintColor.hex,
                  reason: 'Selected wall color applied in your preview.',
                },
              ]
            : (parsedPlan.paintSuggestion?.shades?.length ?? 0) > 0
            ? parsedPlan.paintSuggestion!.shades!
            : [
                {
                  name: appliedPaint.name,
                  hex: appliedPaint.hex,
                  reason: 'Warm renter-friendly refresh applied in your preview.',
                },
              ],
        }
      : null;

    const normalizedPlacementTips = Array.isArray(parsedPlan.placementTips)
      ? parsedPlan.placementTips
          .filter((tip): tip is string => typeof tip === 'string' && tip.trim().length > 0)
          .slice(0, 2)
      : [];

    return {
      status: 200,
      body: {
        afterImageUrl,
        afterViews,
        placementTips: normalizedPlacementTips,
        paintSuggestion: normalizedPaintSuggestion,
        artGuide:
          artworkItems.length > 0 && Array.isArray(parsedPlan.artGuide)
            ? parsedPlan.artGuide
            : [],
        clearanceFlags: Array.isArray(parsedPlan.clearanceFlags) ? parsedPlan.clearanceFlags : [],
        generatedAt: new Date().toISOString(),
        generatedWithPaint: room.allowPaint,
        usedItemPhotoCount: 0,
        usedItemPhotoLabels: [],
      },
    };
  } catch (err) {
    console.error(`Makeover generation failed (${provider}):`, err);
    const mapped = mapApiError(err, provider);
    return { status: mapped.status, body: { error: mapped.message } };
  }
}
