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
const DEFAULT_OPENROUTER_IMAGE_MODEL = 'google/gemini-3.1-flash-lite-image';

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
  const roomAreaSqFt = (roomLenIn * roomWidIn) / 144;
  const longWallIn = Math.max(roomLenIn, roomWidIn);
  const shortWallIn = Math.min(roomLenIn, roomWidIn);

  let furnitureFootprintSqFt = 0;
  const mathNotes: string[] = [];

  for (const item of items) {
    if (item.category === 'furniture') {
      const wIn = toTotalInches(item.widthFt, item.widthIn);
      const dIn = toTotalInches(item.depthFt, item.depthIn);
      furnitureFootprintSqFt += (wIn * dIn) / 144;
      if (wIn > longWallIn) {
        mathNotes.push(
          `${item.label} width (${formatFtIn(item.widthFt, item.widthIn)}) is wider than the longest wall (${formatFtIn(Math.floor(longWallIn / 12), longWallIn % 12)}).`
        );
      } else if (wIn > shortWallIn) {
        mathNotes.push(
          `${item.label} width (${formatFtIn(item.widthFt, item.widthIn)}) only fits along the longer wall (${formatFtIn(Math.floor(longWallIn / 12), longWallIn % 12)}), not the shorter wall (${formatFtIn(Math.floor(shortWallIn / 12), shortWallIn % 12)}).`
        );
      }
      if (dIn + 30 > shortWallIn && roomLenIn > 0 && roomWidIn > 0) {
        mathNotes.push(
          `${item.label} depth (${formatFtIn(item.depthFt, item.depthIn)}) leaves less than 30 in of walkway if placed opposite another piece across the ${formatFtIn(Math.floor(shortWallIn / 12), shortWallIn % 12)} span.`
        );
      }
    }
  }

  const coveragePct = roomAreaSqFt > 0 ? Math.round((furnitureFootprintSqFt / roomAreaSqFt) * 100) : 0;

  return {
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
  const roomLen = toTotalInches(payload.room.lengthFt, payload.room.lengthIn);
  const roomWid = toTotalInches(payload.room.widthFt, payload.room.widthIn);
  if (roomLen <= 0 || roomWid <= 0) {
    return { ok: false, error: 'Please enter both the room length and width in feet and inches.' };
  }
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return { ok: false, error: 'Please add at least one piece of furniture, soft furnishing, or artwork.' };
  }
  for (const item of payload.items) {
    if (!item.label || !item.label.trim()) {
      return { ok: false, error: 'Every item needs a name before we arrange your space.' };
    }
    if (item.category === 'furniture') {
      const w = toTotalInches(item.widthFt, item.widthIn);
      const d = toTotalInches(item.depthFt, item.depthIn);
      if (w <= 0 || d <= 0) {
        return {
          ok: false,
          error: `Please enter width and depth in feet and inches for "${item.label}".`,
        };
      }
    }
  }
  return { ok: true, data: payload };
}

function buildPlanInstructions(args: {
  room: MakeoverRequestPayload['room'];
  itemsSummaryText: string;
  roomDimensionsText: string;
  artworkCount: number;
}): string {
  const { room, itemsSummaryText, roomDimensionsText, artworkCount } = args;
  return `${roomDimensionsText}\n\nBelongings the renter is bringing:\n${itemsSummaryText}\n\nReturn a single valid JSON object with these exact keys:
1. "placementTips": array of 3 to 5 warm, plain-English strings explaining where to place each item in THIS specific room photo and why (walkway clearance in inches/feet, natural light, focal point, keeping existing pieces working together).
2. "paintSuggestion": ${
    room.allowPaint
      ? 'object with { "hasSuggestion": true, "summary": "1-2 calm sentences", "shades": [{ "name": "...", "hex": "#...", "reason": "..." }] } (1 to 2 warm, renter-friendly paint shades).'
      : '{ "hasSuggestion": false, "summary": "", "shades": [] }. Do not suggest painting the walls.'
  }
3. "artGuide": ${
    artworkCount > 0
      ? 'array with one entry per artwork/mirror item listed above, each having { "itemLabel", "wallZone", "hangingHeightInches", "spacingInches", "groupingTip", "mountingMethod", "damageFreeNote" }. Use inches and renter-friendly damage-free mounting like Command strips, leaning frames on a console/dresser, or picture rails.'
      : 'empty array [] since the renter did not add any artwork or mirrors.'
  }
4. "clearanceFlags": array of honest, practical concerns using BOTH the exact ft/in room math AND what you see in the photo (doors, closet doors, windows, radiators/vents, tight walkways under 30 in). Each entry: { "itemLabel", "issueType", "explanation", "suggestion" }. Return [] ONLY if everything genuinely fits with comfortable walking room.
5. "layoutImagePrompt": concise, concrete 1-paragraph art-direction prompt describing the exact final arrangement of the renter's items inside the primary room photo (where each piece sits relative to left wall, right wall, window, floor, back wall, rugs under furniture, art hung on the wall). If Allowed to paint walls is NO, explicitly instruct keeping the existing wall color unchanged.

Never use the word "AI", never use all-caps shouting, and never push buying new furniture.`;
}

function buildImageEditPrompt(args: {
  room: MakeoverRequestPayload['room'];
  itemsSummaryText: string;
  itemPhotoRefs: string[];
  parsedPlan: MakeoverPlan;
}): string {
  const { room, itemsSummaryText, itemPhotoRefs, parsedPlan } = args;
  const paintInstruction =
    room.allowPaint &&
    parsedPlan.paintSuggestion?.hasSuggestion &&
    parsedPlan.paintSuggestion.shades?.length
      ? `WALL PAINT: Repaint the main visible walls in a subtle, matte, renter-friendly shade of ${parsedPlan.paintSuggestion.shades[0].name} (${parsedPlan.paintSuggestion.shades[0].hex}). Keep ceilings, trim, doors, and windows crisp and unchanged.`
      : `WALL PAINT: STRICTLY PRESERVE the exact existing wall color, paint finish, baseboards, trim, and texture from the original room photo. Do NOT repaint or tint the walls.`;

  return [
    `Edit the first image (the user's real ${room.type.toLowerCase()} photo) to arrange the renter's existing belongings inside this exact room.`,
    `ARCHITECTURE LOCK: Keep the exact same camera angle, lens perspective, ceiling, flooring, doors, closets, windows, radiators/vents, outlets, trim, and natural daylight direction from the first photo. Do not widen the room or alter structural walls.`,
    paintInstruction,
    `ROOM DIMENSIONS: ${formatFtIn(room.lengthFt, room.lengthIn)} × ${formatFtIn(room.widthFt, room.widthIn)}, ceiling ${formatFtIn(room.heightFt, room.heightIn ?? 0)}. Respect realistic real-world scale.`,
    `ITEMS TO PLACE:\n${itemsSummaryText}`,
    itemPhotoRefs.length > 0 ? itemPhotoRefs.join('\n') : '',
    parsedPlan.layoutImagePrompt ? `ARRANGEMENT PLAN: ${parsedPlan.layoutImagePrompt}` : '',
    `REALISM: Natural soft shadows under furniture and rugs, realistic floor contact, lived-in calm warmth, matching the original photo's white balance and grain. Do not add extra unrequested furniture, do not cover doors/windows/radiators, and include no text, labels, or watermarks.`,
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
}): Promise<{ parsedPlan: MakeoverPlan; afterImageUrl: string }> {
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

  let attachedItemPhotos = 0;
  for (const item of args.items) {
    const photos = getItemPhotoList(item);
    for (let pIdx = 0; pIdx < photos.length && attachedItemPhotos < 8; pIdx++) {
      const parsedItemImg = parseDataUrl(photos[pIdx]);
      if (parsedItemImg) {
        const angleLabel =
          photos.length > 1 ? ` (photo ${pIdx + 1} of ${photos.length})` : '';
        planContent.push({
          type: 'text',
          text: `Photo of the renter's ${item.category.replace('_', ' ')}: "${item.label}"${angleLabel}`,
        });
        planContent.push({ type: 'image_url', image_url: { url: parsedItemImg.fullUrl } });
        attachedItemPhotos++;
      }
    }
  }

  planContent.push({
    type: 'text',
    text: buildPlanInstructions({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      roomDimensionsText: args.roomDimensionsText,
      artworkCount: args.artworkCount,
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

  // Step 2: Real After room makeover image via OpenRouter
  const imageContent: Array<
    | { type: 'text'; text: string }
    | { type: 'image_url'; image_url: { url: string } }
  > = [{ type: 'image_url', image_url: { url: args.primaryPhoto.fullUrl } }];

  let itemPhotoCount = 0;
  const itemPhotoRefs: string[] = [];
  for (const item of args.items) {
    const photos = getItemPhotoList(item);
    const attachedIndices: number[] = [];
    for (let pIdx = 0; pIdx < photos.length && itemPhotoCount < 6; pIdx++) {
      const parsedItemImg = parseDataUrl(photos[pIdx]);
      if (parsedItemImg) {
        imageContent.push({ type: 'image_url', image_url: { url: parsedItemImg.fullUrl } });
        attachedIndices.push(itemPhotoCount + 2);
        itemPhotoCount++;
      }
    }
    if (attachedIndices.length === 1) {
      itemPhotoRefs.push(
        `Reference image ${attachedIndices[0]} is the renter's actual "${item.label}". Match its shape, color, material, and style closely.`
      );
    } else if (attachedIndices.length > 1) {
      itemPhotoRefs.push(
        `Reference images ${attachedIndices.join(', ')} show the renter's actual "${item.label}" from multiple angles. Match its exact shape, color, fabric/material, and details closely.`
      );
    }
  }

  imageContent.push({
    type: 'text',
    text: buildImageEditPrompt({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      itemPhotoRefs,
      parsedPlan,
    }),
  });

  const imageResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers,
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
    const errMsg = imageJson.error?.message || `OpenRouter image request failed (${imageResponse.status})`;
    console.error('OpenRouter image step failed:', { status: imageResponse.status, model: imageModel, keyDiag, errMsg });
    throw new Error(`${imageResponse.status} ${errMsg} [${keyDiag}, model=${imageModel}]`);
  }

  const afterImageUrl = extractImageUrlFromOpenRouterMessage(imageJson.choices?.[0]?.message);
  if (!afterImageUrl) {
    throw new Error('OpenRouter did not return a makeover image preview. Please try again.');
  }

  return { parsedPlan, afterImageUrl };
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
}): Promise<{ parsedPlan: MakeoverPlan; afterImageUrl: string }> {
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

  let attachedItemPhotos = 0;
  for (const item of args.items) {
    const photos = getItemPhotoList(item);
    for (let pIdx = 0; pIdx < photos.length && attachedItemPhotos < 8; pIdx++) {
      const parsedItemImg = parseDataUrl(photos[pIdx]);
      if (parsedItemImg) {
        const angleLabel =
          photos.length > 1 ? ` (photo ${pIdx + 1} of ${photos.length})` : '';
        planInput.push({
          type: 'text',
          text: `Photo of the renter's ${item.category.replace('_', ' ')}: "${item.label}"${angleLabel}`,
        });
        planInput.push({
          type: 'image',
          mime_type: parsedItemImg.mimeType,
          data: parsedItemImg.data,
        });
        attachedItemPhotos++;
      }
    }
  }

  planInput.push({
    type: 'text',
    text: buildPlanInstructions({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      roomDimensionsText: args.roomDimensionsText,
      artworkCount: args.artworkCount,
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
        required: ['placementTips', 'paintSuggestion', 'artGuide', 'clearanceFlags', 'layoutImagePrompt'],
      },
    },
    store: false,
  });

  const planRaw = extractTextFromInteraction(planInteraction);
  if (!planRaw) {
    throw new Error('Empty placement plan returned.');
  }
  const parsedPlan = parseJsonLeniently(planRaw);

  // Step 2: Nano Banana 2 Lite (gemini-3.1-flash-lite-image) real room photo edit
  const imageInput: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [
    {
      type: 'image',
      mime_type: args.primaryPhoto.mimeType,
      data: args.primaryPhoto.data,
    },
  ];

  let itemPhotoCount = 0;
  const itemPhotoRefs: string[] = [];
  for (const item of args.items) {
    const photos = getItemPhotoList(item);
    const attachedIndices: number[] = [];
    for (let pIdx = 0; pIdx < photos.length && itemPhotoCount < 6; pIdx++) {
      const parsedItemImg = parseDataUrl(photos[pIdx]);
      if (parsedItemImg) {
        imageInput.push({
          type: 'image',
          mime_type: parsedItemImg.mimeType,
          data: parsedItemImg.data,
        });
        attachedIndices.push(itemPhotoCount + 2);
        itemPhotoCount++;
      }
    }
    if (attachedIndices.length === 1) {
      itemPhotoRefs.push(
        `Reference image ${attachedIndices[0]} is the renter's actual "${item.label}". Match its shape, color, material, and style closely.`
      );
    } else if (attachedIndices.length > 1) {
      itemPhotoRefs.push(
        `Reference images ${attachedIndices.join(', ')} show the renter's actual "${item.label}" from multiple angles. Match its exact shape, color, fabric/material, and details closely.`
      );
    }
  }

  imageInput.push({
    type: 'text',
    text: buildImageEditPrompt({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      itemPhotoRefs,
      parsedPlan,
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

  const afterImageUrl = extractImageDataUrlFromInteraction(imageInteraction);
  if (!afterImageUrl) {
    throw new Error('The image model did not return a preview image. Please try again.');
  }

  return { parsedPlan, afterImageUrl };
}

export async function handleMakeoverRequest(rawBody: unknown): Promise<MakeoverHandlerResult> {
  const validation = validateRequest(rawBody);
  if (!validation.ok) {
    return { status: 400, body: { error: validation.error } };
  }

  const { room, items } = validation.data;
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
    const photoCount = getItemPhotoList(item).length;
    const photoNote =
      photoCount === 1
        ? ' (1 photo attached)'
        : photoCount > 1
        ? ` (${photoCount} photos attached)`
        : '';
    return `- ${item.label}${sizeParts.length ? ` · ${sizeParts.join(', ')}` : ' · size optional'}${photoNote}`;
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

  const roomDimensionsText = `Room type: ${room.type}
Dimensions: ${formatFtIn(room.lengthFt, room.lengthIn)} length × ${formatFtIn(room.widthFt, room.widthIn)} width × ${formatFtIn(room.heightFt, room.heightIn ?? 0)} ceiling height (approx. ${mathSummary.roomAreaSqFt} sq ft)
Furniture footprint: approx. ${mathSummary.furnitureFootprintSqFt} sq ft (${mathSummary.coveragePct}% of floor area)
Obstacles noted by renter: ${room.obstacles.length > 0 ? room.obstacles.join(', ') : 'None checked (still check the room photos visually)'}
Allowed to paint walls?: ${room.allowPaint ? 'YES — renter is open to a subtle, warm, renter-friendly paint refresh.' : 'NO — strictly keep the existing wall paint color unchanged.'}
Dimension math notes: ${mathSummary.mathNotes.length > 0 ? mathSummary.mathNotes.join(' ') : 'No hard dimension conflicts detected by math alone; still inspect doors, closets, windows, radiators, and walkways visually.'}`;

  const aspectRatio = pickClosestAspectRatio(room.photos[0].width, room.photos[0].height);
  const provider: 'openrouter' | 'gemini' = process.env.OPENROUTER_API_KEY?.trim()
    ? 'openrouter'
    : 'gemini';

  try {
    const { parsedPlan, afterImageUrl } =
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
      },
    };
  } catch (err) {
    console.error(`Makeover generation failed (${provider}):`, err);
    const mapped = mapApiError(err, provider);
    return { status: mapped.status, body: { error: mapped.message } };
  }
}
