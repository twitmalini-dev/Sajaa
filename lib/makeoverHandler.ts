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
  label?: string;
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
    viewLabel?: string;
    referenceViewUrl?: string;
    referenceViewLabel?: string;
    photos: RoomPhotoPayload[];
  };
  items: ItemPayload[];
  editNote?: string;
}

export interface MakeoverHandlerResult {
  status: number;
  body: Record<string, unknown>;
}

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

function isCurtainItem(label: string): boolean {
  return /\b(curtain|curtains|drape|drapes|drapery|blind|blinds|shade|shades)\b/i.test(label);
}

function isRugItem(label: string): boolean {
  return /\brug|carpet|runner\b/i.test(label);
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
        'That took a bit too long to come back. Your room photos and selected items are still saved here — please try again.',
    };
  }
  const safeDetail = rawMessage.replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]').slice(0, 220);
  return {
    status: 502,
    message:
      provider === 'openrouter'
        ? `Something interrupted the room preview (${safeDetail}). Your room photos and selected items are saved safely — please try again.`
        : 'Something interrupted the room preview before it finished. Your room photos and selected items are saved safely — please try again.',
  };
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
        viewLabel:
          typeof payload.room.viewLabel === 'string'
            ? payload.room.viewLabel.trim().slice(0, 40)
            : undefined,
        referenceViewUrl:
          typeof payload.room.referenceViewUrl === 'string'
            ? payload.room.referenceViewUrl
            : undefined,
        referenceViewLabel:
          typeof payload.room.referenceViewLabel === 'string'
            ? payload.room.referenceViewLabel.trim().slice(0, 40)
            : undefined,
      },
      items: normalizedItems,
      editNote: editNote || undefined,
    },
  };
}

function buildBaseStagePrompt(args: {
  room: MakeoverRequestPayload['room'];
  baseItemsSummaryText: string;
  appliedPaint: PaintColorChoice | null;
  editNote?: string;
  hasFinishingPass: boolean;
  hasReferenceView: boolean;
}): string {
  const { room, baseItemsSummaryText, appliedPaint, editNote, hasFinishingPass, hasReferenceView } =
    args;
  const thisLabel = room.viewLabel || 'this view';
  const refLabel = room.referenceViewLabel || 'the opposite view';

  const oppositeViewInstruction = hasReferenceView
    ? `OPPOSITE-WALL REFERENCE (CRITICAL):
- IMAGE 1 is the REAL photo you must edit (${thisLabel}). STRICTLY preserve IMAGE 1's exact camera angle, room walls, doors, windows, ceiling, baseboards, radiators, and floor perspective.
- IMAGE 2 is the already-finished makeover of the OPPOSITE side of this exact same room (${refLabel}). Do NOT copy IMAGE 2's camera angle or swap the room layout.
- MATCH IMAGE 2's exact wall paint color, wood tones, upholstery fabrics, rug pattern/color, and overall style so both photos unmistakably belong to the same home.
- DO NOT duplicate wall-anchored furniture from IMAGE 2 onto the opposite wall in IMAGE 1! For example, if a sofa or bed sits against the main wall in IMAGE 2, do NOT put a second sofa or bed against the opposite wall in IMAGE 1 — place only the opposite-side furniture (like a TV console, sideboard, dining chairs, desk, or clean entry wall) plus only the back, side, or edge of central floor pieces (rug, coffee table, dining table) that would realistically be seen from this angle.`
    : '';

  const paintInstruction = appliedPaint
    ? `WALL PAINT (MUST APPLY VISIBLY): Repaint ALL main visible wall surfaces in IMAGE 1 in this exact color — ${appliedPaint.name} (${appliedPaint.hex})${hasReferenceView ? ' — matching the exact wall tone shown in IMAGE 2' : ''} — using a realistic matte interior paint finish that follows the room's natural daylight, corners, and shadows. The wall color change MUST be clearly noticeable compared to IMAGE 1. Keep ceilings, baseboards, trim, doors, windows, radiators, and flooring in their original colors.`
    : `WALL PAINT: STRICTLY PRESERVE the exact existing wall color, paint finish, baseboards, trim, and texture from IMAGE 1. Do NOT repaint or tint the walls.`;

  const hasRoomDims =
    toTotalInches(room.lengthFt, room.lengthIn) > 0 &&
    toTotalInches(room.widthFt, room.widthIn) > 0;
  const roomDimsLine = hasRoomDims
    ? `ROOM DIMENSIONS: ${formatFtIn(room.lengthFt, room.lengthIn)} × ${formatFtIn(room.widthFt, room.widthIn)}, ceiling ${formatFtIn(room.heightFt, room.heightIn ?? 0)}. Respect realistic real-world scale.`
    : `ROOM SCALE: Match realistic real-world proportions directly from IMAGE 1's door frames, windows, baseboards, and floor planks.`;

  const obstaclesLine =
    Array.isArray(room.obstacles) && room.obstacles.length > 0
      ? `CLEARANCES TO RESPECT: Keep ${room.obstacles.join(', ').toLowerCase()} unobstructed.`
      : 'CLEARANCES TO RESPECT: Keep all visible doorways, closets, windows, radiators, and walkways unobstructed.';

  const passNote = hasFinishingPass
    ? 'STAGE 1 (FURNITURE, RUGS & WALL PAINT): Focus cleanly on wall paint, main furniture, and area rugs right now. Curtains, throw pillows/blankets, lamps, and wall artwork will be added in a dedicated finishing pass next.'
    : '';

  return [
    `TASK: Create a realistic edited photograph of IMAGE 1 with a cohesive, thoughtfully arranged ${room.type.toLowerCase()} makeover.`,
    oppositeViewInstruction,
    passNote,
    paintInstruction,
    roomDimsLine,
    obstaclesLine,
    baseItemsSummaryText
      ? hasReferenceView
        ? `ITEMS FOR THIS SINGLE ROOM (PLACE ONLY WHAT BELONGS ON IMAGE 1'S SIDE, NO DUPLICATES FROM IMAGE 2):\n${baseItemsSummaryText}`
        : `ITEMS IN THIS SINGLE ROOM LAYOUT:\n${baseItemsSummaryText}`
      : 'Keep the room uncluttered and ready for finishing touches.',
    `STAGING GUIDANCE: Place items at realistic scale matching IMAGE 1's perspective. Place area rugs generously under main seating, dining tables, or beds. If IMAGE 1 contains existing clutter, boxes, or conflicting furniture where the selected pieces should sit, cleanly remove or replace it so the layout reads clearly.`,
    editNote ? `REQUESTED REVISION FROM RENTER (MUST APPLY): ${editNote}` : '',
    `REALISM: Grounded contact shadows beneath every leg, chair, table, sofa, and rug edge; natural lighting matching IMAGE 1's white balance. No text, labels, extra frames, or watermarks.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function buildFinishingTouchPrompt(args: {
  room: MakeoverRequestPayload['room'];
  curtainLabels: string[];
  otherSoftLabels: string[];
  artworkLabels: string[];
  editNote?: string;
  hasReferenceView: boolean;
}): string {
  const { room, curtainLabels, otherSoftLabels, artworkLabels, editNote, hasReferenceView } = args;
  const refLabel = room.referenceViewLabel || 'the opposite view';

  const directives: string[] = [];
  if (curtainLabels.length > 0) {
    directives.push(
      `1. CURTAINS / DRAPES (HIGHEST PRIORITY — MUST BE UNMISTAKABLY VISIBLE IF THERE IS A WINDOW): Add ${curtainLabels.join(', ')} to EVERY visible window in IMAGE 1! Mount a simple matte black or brushed brass curtain rod 6–8 inches ABOVE the top frame of each visible window (extending 6–10 inches wider than the window on both sides). Hang FULL-LENGTH, softly pleated linen/woven fabric curtain panels reaching from the rod down to the floor on BOTH the left and right sides of each window, letting daylight shine between the open panels.${hasReferenceView ? ` Match the exact curtain fabric color and rod finish shown in IMAGE 2 (${refLabel}) if curtains appear there.` : ''} If IMAGE 1 has no window, do NOT invent one.`
    );
  }
  if (otherSoftLabels.length > 0) {
    directives.push(
      `2. SOFT FURNISHINGS (MUST BE CLEARLY VISIBLE): Add ${otherSoftLabels.join(', ')} naturally into IMAGE 1 where matching furniture sits — arrange plush throw pillows and a draped woven blanket visibly on any sofa, bed, or chair visible in this angle, and switch on any selected lamp gently with warm inviting light.${hasReferenceView ? ' Match the exact fabric palette and lamp style from IMAGE 2.' : ''}`
    );
  }
  if (artworkLabels.length > 0) {
    directives.push(
      `3. ARTWORK & MIRRORS (MUST BE CLEARLY VISIBLE): Hang or lean ${artworkLabels.join(', ')} prominently on open visible wall space in IMAGE 1 (at eye level or 6–8 inches above a sofa, bed, dining table, or console) with crisp wooden or matte frames and realistic wall contact shadows.${hasReferenceView ? ' Match frame wood/finish from IMAGE 2, and do NOT duplicate the exact same artwork piece that already hangs on the opposite wall in IMAGE 2.' : ''}`
    );
  }

  return [
    `TASK: This is the finishing-touch pass on IMAGE 1 (the already-furnished ${room.type.toLowerCase()} preview).`,
    `STRICT LOCK: Keep IMAGE 1's EXACT camera angle, wall paint color, flooring, windows, doors, ceiling, rugs, and ALL furniture already in IMAGE 1 completely unchanged. Do NOT move, remove, duplicate, or restyle existing furniture.${hasReferenceView ? ` IMAGE 2 is only a style/color reference from the opposite wall (${refLabel}) — never copy IMAGE 2's layout.` : ''}`,
    `ADD ONLY THESE FINISHING DETAILS (EVERY APPLICABLE ONE MUST APPEAR VISIBLY):\n${directives.join('\n\n')}`,
    editNote ? `RENTER NOTE: ${editNote}` : '',
    `REALISM: Match IMAGE 1's natural daylight, perspective, and white balance with soft folds, realistic fabric texture, rod brackets, and crisp wall/floor shadows. No text, labels, or watermarks.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

async function runWithOpenRouter(args: {
  room: MakeoverRequestPayload['room'];
  primaryPhoto: { mimeType: string; data: string; fullUrl: string };
  referencePhoto: { mimeType: string; data: string; fullUrl: string } | null;
  aspectRatio: SupportedAspectRatio;
  baseItemsSummaryText: string;
  curtainLabels: string[];
  otherSoftLabels: string[];
  artworkLabels: string[];
  appliedPaint: PaintColorChoice | null;
  editNote?: string;
}): Promise<string> {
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
  const imageModel = process.env.OPENROUTER_IMAGE_MODEL?.trim() || DEFAULT_OPENROUTER_IMAGE_MODEL;
  const referer = process.env.APP_URL?.trim() || 'https://sajaa.app';

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': referer,
    'X-Title': 'sajaa.',
  };

  const hasFinishingPass =
    args.curtainLabels.length > 0 ||
    args.otherSoftLabels.length > 0 ||
    args.artworkLabels.length > 0;
  const hasReferenceView = Boolean(args.referencePhoto);

  const callImageEdit = async (
    baseImageUrl: string,
    promptText: string,
    stageLabel: string,
    timeoutMs: number
  ): Promise<string> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      console.log(`OpenRouter makeover ${stageLabel}:`, {
        imageModel,
        hasReferenceView,
        aspectRatio: args.aspectRatio,
        allowPaint: args.room.allowPaint,
        appliedPaint: args.appliedPaint,
      });

      const contentParts: Array<
        { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
      > = [
        { type: 'text', text: 'IMAGE 1 — ROOM PHOTO TO EDIT:' },
        { type: 'image_url', image_url: { url: baseImageUrl } },
      ];

      if (args.referencePhoto) {
        contentParts.push(
          {
            type: 'text',
            text: `IMAGE 2 — FINISHED MAKEOVER OF THE OPPOSITE WALL (${args.room.referenceViewLabel || 'View 1'}) FOR COLOR/STYLE MATCHING ONLY:`,
          },
          { type: 'image_url', image_url: { url: args.referencePhoto.fullUrl } }
        );
      }

      contentParts.push({ type: 'text', text: promptText });

      const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: imageModel,
          messages: [{ role: 'user', content: contentParts }],
          modalities: ['image', 'text'],
          image_config: {
            aspect_ratio: args.aspectRatio,
          },
        }),
      });

      const json = (await resp.json().catch(() => ({}))) as {
        error?: { message?: string; code?: number };
        choices?: Array<{ message?: unknown }>;
      };

      if (!resp.ok) {
        const errMsg = json.error?.message || `OpenRouter image request failed (${resp.status})`;
        console.error(`OpenRouter ${stageLabel} failed:`, { status: resp.status, keyDiag, errMsg });
        throw new Error(`${resp.status} ${errMsg} [${keyDiag}, model=${imageModel}]`);
      }

      const url = extractImageUrlFromOpenRouterMessage(json.choices?.[0]?.message);
      if (!url) {
        throw new Error('OpenRouter did not return a makeover image preview. Please try again.');
      }
      return url;
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const startedAt = Date.now();
  const basePrompt = buildBaseStagePrompt({
    room: args.room,
    baseItemsSummaryText: args.baseItemsSummaryText,
    appliedPaint: args.appliedPaint,
    editNote: args.editNote,
    hasFinishingPass,
    hasReferenceView,
  });

  const stageOneUrl = await callImageEdit(
    args.primaryPhoto.fullUrl,
    basePrompt,
    'pass-1-base',
    hasFinishingPass ? 28_000 : 45_000
  );

  if (!hasFinishingPass) return stageOneUrl;

  const elapsedMs = Date.now() - startedAt;
  if (elapsedMs >= 35_000) {
    console.warn('Skipping Pass 2 finishing touches to stay within serverless timeout:', {
      elapsedMs,
    });
    return stageOneUrl;
  }

  try {
    const finishPrompt = buildFinishingTouchPrompt({
      room: args.room,
      curtainLabels: args.curtainLabels,
      otherSoftLabels: args.otherSoftLabels,
      artworkLabels: args.artworkLabels,
      editNote: args.editNote,
      hasReferenceView,
    });
    return await callImageEdit(stageOneUrl, finishPrompt, 'pass-2-curtains-art', 24_000);
  } catch (finishErr) {
    console.warn('Pass 2 curtains/artwork pass failed, keeping Pass 1 result:', finishErr);
    return stageOneUrl;
  }
}

async function runWithGemini(args: {
  room: MakeoverRequestPayload['room'];
  primaryPhoto: { mimeType: string; data: string; fullUrl: string };
  referencePhoto: { mimeType: string; data: string; fullUrl: string } | null;
  aspectRatio: SupportedAspectRatio;
  baseItemsSummaryText: string;
  curtainLabels: string[];
  otherSoftLabels: string[];
  artworkLabels: string[];
  appliedPaint: PaintColorChoice | null;
  editNote?: string;
}): Promise<string> {
  const ai = getAiClient();

  const hasFinishingPass =
    args.curtainLabels.length > 0 ||
    args.otherSoftLabels.length > 0 ||
    args.artworkLabels.length > 0;
  const hasReferenceView = Boolean(args.referencePhoto);

  const callGeminiEdit = async (
    basePhoto: { mimeType: string; data: string },
    promptText: string
  ): Promise<string> => {
    const input: Array<
      { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
    > = [
      { type: 'text', text: 'IMAGE 1 — ROOM PHOTO TO EDIT:' },
      { type: 'image', mime_type: basePhoto.mimeType, data: basePhoto.data },
    ];

    if (args.referencePhoto) {
      input.push(
        {
          type: 'text',
          text: `IMAGE 2 — FINISHED MAKEOVER OF THE OPPOSITE WALL (${args.room.referenceViewLabel || 'View 1'}) FOR COLOR/STYLE MATCHING ONLY:`,
        },
        {
          type: 'image',
          mime_type: args.referencePhoto.mimeType,
          data: args.referencePhoto.data,
        }
      );
    }

    input.push({ type: 'text', text: promptText });

    const interaction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input,
      response_format: {
        type: 'image',
        aspect_ratio: args.aspectRatio,
      },
      store: false,
    });

    const url = extractImageDataUrlFromInteraction(interaction);
    if (!url) {
      throw new Error('The image model did not return a preview image. Please try again.');
    }
    return url;
  };

  const basePrompt = buildBaseStagePrompt({
    room: args.room,
    baseItemsSummaryText: args.baseItemsSummaryText,
    appliedPaint: args.appliedPaint,
    editNote: args.editNote,
    hasFinishingPass,
    hasReferenceView,
  });

  const stageOneUrl = await callGeminiEdit(args.primaryPhoto, basePrompt);
  if (!hasFinishingPass) return stageOneUrl;

  const parsedStageOne = parseDataUrl(stageOneUrl);
  if (!parsedStageOne) return stageOneUrl;

  try {
    const finishPrompt = buildFinishingTouchPrompt({
      room: args.room,
      curtainLabels: args.curtainLabels,
      otherSoftLabels: args.otherSoftLabels,
      artworkLabels: args.artworkLabels,
      editNote: args.editNote,
      hasReferenceView,
    });
    return await callGeminiEdit(parsedStageOne, finishPrompt);
  } catch (finishErr) {
    console.warn('Gemini Pass 2 curtains/artwork pass failed, keeping Pass 1 result:', finishErr);
    return stageOneUrl;
  }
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
        error: 'Your room photos could not be read. Please re-upload JPG, PNG, or WebP photos.',
      },
    };
  }

  const furnitureItems = items.filter((i) => i.category === 'furniture');
  const rugItems = items.filter((i) => i.category === 'soft_furnishing' && isRugItem(i.label));
  const curtainItems = items.filter(
    (i) => i.category === 'soft_furnishing' && isCurtainItem(i.label)
  );
  const otherSoftItems = items.filter(
    (i) => i.category === 'soft_furnishing' && !isRugItem(i.label) && !isCurtainItem(i.label)
  );
  const artworkItems = items.filter((i) => i.category === 'artwork');

  const describeItem = (item: ItemPayload) => {
    const sizeText = formatItemSize(item);
    return `- ${item.label}${sizeText ? ` · ${sizeText}` : ''}`;
  };

  const baseItemsSummaryText = [
    furnitureItems.length ? `Furniture:\n${furnitureItems.map(describeItem).join('\n')}` : '',
    rugItems.length ? `Area rugs:\n${rugItems.map(describeItem).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const appliedPaint: PaintColorChoice | null = room.allowPaint
    ? room.paintColor ?? FALLBACK_DISTINCT_PAINT
    : null;

  const referencePhoto = room.referenceViewUrl ? parseDataUrl(room.referenceViewUrl) : null;

  const aspectRatio = pickClosestAspectRatio(room.photos[0].width, room.photos[0].height);
  const provider: 'openrouter' | 'gemini' = process.env.OPENROUTER_API_KEY?.trim()
    ? 'openrouter'
    : 'gemini';

  try {
    const afterImageUrl =
      provider === 'openrouter'
        ? await runWithOpenRouter({
            room,
            primaryPhoto,
            referencePhoto,
            aspectRatio,
            baseItemsSummaryText,
            curtainLabels: curtainItems.map((i) => i.label),
            otherSoftLabels: otherSoftItems.map((i) => i.label),
            artworkLabels: artworkItems.map((i) => i.label),
            appliedPaint,
            editNote,
          })
        : await runWithGemini({
            room,
            primaryPhoto,
            referencePhoto,
            aspectRatio,
            baseItemsSummaryText,
            curtainLabels: curtainItems.map((i) => i.label),
            otherSoftLabels: otherSoftItems.map((i) => i.label),
            artworkLabels: artworkItems.map((i) => i.label),
            appliedPaint,
            editNote,
          });

    const normalizedPaintSuggestion = appliedPaint
      ? {
          summary: `Walls previewed in ${appliedPaint.name} (${appliedPaint.hex}).`,
          shades: [
            {
              name: appliedPaint.name,
              hex: appliedPaint.hex,
              reason: room.paintColor
                ? 'Selected wall color applied in your preview.'
                : 'Warm renter-friendly color applied in your preview.',
            },
          ],
        }
      : null;

    return {
      status: 200,
      body: {
        afterImageUrl,
        placementTips: [],
        paintSuggestion: normalizedPaintSuggestion,
        artGuide: [],
        clearanceFlags: [],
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
