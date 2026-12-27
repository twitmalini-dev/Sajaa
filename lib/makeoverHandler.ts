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
    photos: RoomPhotoPayload[];
  };
  items: ItemPayload[];
  editNote?: string;
}

export interface MakeoverHandlerResult {
  status: number;
  body: Record<string, unknown>;
}

interface ParsedRoomView {
  photoId: string;
  label?: string;
  mimeType: string;
  data: string;
  fullUrl: string;
  aspectRatio: SupportedAspectRatio;
}

const MAX_ROOM_VIEWS = 4;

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

function buildSharedLayoutPlanPrompt(args: {
  room: MakeoverRequestPayload['room'];
  views: ParsedRoomView[];
  itemsSummaryText: string;
  appliedPaint: PaintColorChoice | null;
  editNote?: string;
}): string {
  const { room, views, itemsSummaryText, appliedPaint, editNote } = args;
  const viewNames = views
    .map((v, i) => `View ${i + 1}${v.label?.trim() ? ` ("${v.label.trim()}")` : ''}`)
    .join(', ');

  return `You are creating ONE locked, exact floor plan for a ${room.type.toLowerCase()} photographed from multiple angles: ${viewNames}.
Selected items to place:
${itemsSummaryText}
${appliedPaint ? `Wall paint color: ${appliedPaint.name} (${appliedPaint.hex}) on all main walls.` : 'Wall paint: keep existing wall color unchanged.'}
${Array.isArray(room.obstacles) && room.obstacles.length > 0 ? `Keep unobstructed: ${room.obstacles.join(', ')}.` : 'Keep doors, windows, closets, and walkways unobstructed.'}
${editNote ? `Renter requested change: ${editNote}` : ''}

Write a SHORT, STRICT plain-text floor plan (no JSON, no markdown headings, max ~180 words) using these exact sections:
WALL MAP: Briefly identify how the walls relate across ${viewNames} using visible doors, windows, corners, and outlets.
FIXED FURNITURE POSITIONS: Assign EACH selected item to ONE specific wall or exact floor spot ONCE (never twice), and give each major item a fixed color/material (e.g. warm oatmeal linen sofa, walnut coffee table, cream wool rug).
${views
  .map(
    (v, i) =>
      `VIEW ${i + 1}${v.label?.trim() ? ` (${v.label.trim()})` : ''}: List (a) which assigned items ARE visible here and from which side (front / back / left end / right end), and (b) which assigned items are strictly OFF-CAMERA behind the photographer and MUST NOT appear.`
  )
  .join('\n')}`;
}

function buildImageEditPrompt(args: {
  room: MakeoverRequestPayload['room'];
  itemsSummaryText: string;
  appliedPaint: PaintColorChoice | null;
  editNote?: string;
  viewIndex: number;
  totalViews: number;
  viewLabel?: string;
  hasReferenceView?: boolean;
  referenceViewLabel?: string;
  sharedLayoutPlan?: string;
}): string {
  const {
    room,
    itemsSummaryText,
    appliedPaint,
    editNote,
    viewIndex,
    totalViews,
    viewLabel,
    hasReferenceView = false,
    referenceViewLabel,
    sharedLayoutPlan,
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

  const obstaclesLine =
    Array.isArray(room.obstacles) && room.obstacles.length > 0
      ? `CLEARANCES TO RESPECT: Keep ${room.obstacles.join(', ').toLowerCase()} unobstructed.`
      : 'CLEARANCES TO RESPECT: Keep all visible doorways, closets, windows, radiators, and walkways unobstructed.';

  const labelSnippet = viewLabel?.trim() ? ` ("${viewLabel.trim()}")` : '';
  const refLabelSnippet = referenceViewLabel?.trim() ? ` ("${referenceViewLabel.trim()}")` : '';

  const lockedPlanBlock = sharedLayoutPlan?.trim()
    ? `LOCKED FLOOR PLAN FOR ALL VIEWS (STRICTLY FOLLOW — DO NOT MOVE ITEMS BETWEEN WALLS):\n${sharedLayoutPlan.trim()}`
    : '';

  const angleNote = hasReferenceView
    ? `CAMERA VIEW & SPATIAL CONSISTENCY (CRITICAL — EXACT SAME LAYOUT):
This is View ${viewIndex + 1} of ${totalViews}${labelSnippet} of the exact same room. IMAGE 2 is the finished makeover of View 1${refLabelSnippet}.
- Follow ONLY the "VIEW ${viewIndex + 1}" line in the LOCKED FLOOR PLAN above. Every piece belongs on ONE wall/spot only — DO NOT move or duplicate a sofa, bed, table, console, or artwork onto a different wall!
- Match IMAGE 2's exact furniture colors, fabrics, wood tones, cushions, artwork frames, rug pattern, and matte wall paint color so every view shows the exact same layout from a different camera angle.
- Items listed as OFF-CAMERA for View ${viewIndex + 1} MUST NOT appear against this wall.`
    : totalViews > 1
    ? `CAMERA VIEW: This is View 1 of ${totalViews}${labelSnippet} — the anchor view for the rest of the room. Strictly follow the "VIEW 1" visibility line in the LOCKED FLOOR PLAN above so items assigned to other walls stay naturally off-camera.`
    : labelSnippet
    ? `CAMERA VIEW: This photo shows the${labelSnippet} wall of the room.`
    : '';

  const selectedItemsHeader = hasReferenceView
    ? `FULL SELECTED ITEM LIST (reference only — render ONLY the items assigned to View ${viewIndex + 1} in the locked floor plan):`
    : totalViews > 1 && lockedPlanBlock
    ? `FULL SELECTED ITEM LIST (follow exact wall assignments in the locked floor plan):`
    : `SELECTED ITEMS TO INCLUDE (arrange naturally for this room):`;

  const stagingGuidance = hasReferenceView
    ? `STAGING GUIDANCE: Keep IMAGE 1's perspective truthful to the real room layout established in IMAGE 2 and the locked floor plan. If IMAGE 1 contains existing clutter, boxes, or conflicting furniture where pieces belong, cleanly remove or replace it so the finished layout matches seamlessly.`
    : `STAGING GUIDANCE: Arrange every item naturally at realistic scale in a warm, calm, cohesive renter-friendly style suited to the room. Place rugs under main seating or dining tables and hang selected artwork at eye level or 6–8 in above furniture. If IMAGE 1 contains existing clutter, boxes, or conflicting furniture where the selected pieces should sit, cleanly remove or replace it so the selected layout reads clearly.`;

  return [
    `TASK: Create a realistic edited photograph of IMAGE 1 (the renter's real ${room.type.toLowerCase()} photo) inside the finished room makeover.`,
    lockedPlanBlock,
    angleNote,
    `ARCHITECTURE LOCK: Keep the exact same room layout, camera angle, ceiling, flooring, doors, windows, radiators/vents, and daylight direction from IMAGE 1. Do not widen the room or turn it into a different house.`,
    paintInstruction,
    roomDimsLine,
    obstaclesLine,
    `${selectedItemsHeader}\n${itemsSummaryText}`,
    stagingGuidance,
    editNote ? `REQUESTED REVISION FROM RENTER (MUST APPLY): ${editNote}` : '',
    `REALISM: Grounded contact shadows beneath every leg, chair, table, sofa, rug edge, and frame; believable reflections and natural lighting matching IMAGE 1's white balance. No text, labels, collages, split-screens, or watermarks.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

async function runWithOpenRouter(args: {
  room: MakeoverRequestPayload['room'];
  views: ParsedRoomView[];
  itemsSummaryText: string;
  appliedPaint: PaintColorChoice | null;
  editNote?: string;
}): Promise<{
  afterImageUrl: string;
  afterViews: Array<{ photoId: string; afterImageUrl: string }>;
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
  const imageModel = process.env.OPENROUTER_IMAGE_MODEL?.trim() || DEFAULT_OPENROUTER_IMAGE_MODEL;
  const referer = process.env.APP_URL?.trim() || 'https://sajaa.app';

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': referer,
    'X-Title': 'sajaa.',
  };

  const startedAt = Date.now();
  const hasMultipleViews = args.views.length > 1;
  const primaryView = args.views[0];
  const textModel = process.env.OPENROUTER_TEXT_MODEL?.trim() || DEFAULT_OPENROUTER_TEXT_MODEL;

  // Stage 0 (multi-view only): Plain-text shared wall-by-wall floor plan (never JSON!)
  let sharedLayoutPlan = '';
  if (hasMultipleViews) {
    const planController = new AbortController();
    const planTimeoutId = setTimeout(() => planController.abort(), 11_000);
    try {
      const planParts: Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } }
      > = [];
      for (let i = 0; i < args.views.length; i++) {
        const v = args.views[i];
        planParts.push({
          type: 'text',
          text: `View ${i + 1}${v.label?.trim() ? ` (${v.label.trim()})` : ''}:`,
        });
        planParts.push({ type: 'image_url', image_url: { url: v.fullUrl } });
      }
      planParts.push({
        type: 'text',
        text: buildSharedLayoutPlanPrompt({
          room: args.room,
          views: args.views,
          itemsSummaryText: args.itemsSummaryText,
          appliedPaint: args.appliedPaint,
          editNote: args.editNote,
        }),
      });

      const planResp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers,
        signal: planController.signal,
        body: JSON.stringify({
          model: textModel,
          messages: [
            {
              role: 'system',
              content:
                'You are an interior space planner. Respond strictly in concise plain text — never JSON, never markdown.',
            },
            { role: 'user', content: planParts },
          ],
          max_tokens: 380,
        }),
      });
      if (planResp.ok) {
        const planJson = (await planResp.json().catch(() => ({}))) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        sharedLayoutPlan = planJson.choices?.[0]?.message?.content?.trim() || '';
        console.log('OpenRouter shared plain-text floor plan ready:', {
          length: sharedLayoutPlan.length,
          viewCount: args.views.length,
        });
      }
    } catch (planErr) {
      console.warn('Shared floor plan step skipped, continuing with anchor image:', planErr);
    } finally {
      clearTimeout(planTimeoutId);
    }
  }

  const generateSingleView = async (
    view: ParsedRoomView,
    viewIndex: number,
    referenceAfterUrl?: string
  ) => {
    const imagePrompt = buildImageEditPrompt({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      appliedPaint: args.appliedPaint,
      editNote: args.editNote,
      viewIndex,
      totalViews: args.views.length,
      viewLabel: view.label,
      hasReferenceView: Boolean(referenceAfterUrl),
      referenceViewLabel: primaryView.label,
      sharedLayoutPlan,
    });

    console.log('OpenRouter makeover anchored image edit:', {
      imageModel,
      view: viewIndex + 1,
      totalViews: args.views.length,
      usedAnchorReference: Boolean(referenceAfterUrl),
      hasSharedPlan: Boolean(sharedLayoutPlan),
      allowPaint: args.room.allowPaint,
      appliedPaint: args.appliedPaint,
    });

    const contentParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image_url'; image_url: { url: string } }
    > = [
      {
        type: 'text',
        text: `IMAGE 1 — BASE ROOM PHOTO TO EDIT (View ${viewIndex + 1} of ${args.views.length}${
          view.label?.trim() ? ` — ${view.label.trim()}` : ''
        }):`,
      },
      { type: 'image_url', image_url: { url: view.fullUrl } },
    ];

    if (referenceAfterUrl) {
      contentParts.push({
        type: 'text',
        text: `IMAGE 2 — FINISHED MAKEOVER OF VIEW 1${
          primaryView.label?.trim() ? ` (${primaryView.label.trim()})` : ''
        } (spatial & style anchor — do NOT duplicate furniture from View 1's wall onto IMAGE 1's wall; show only what naturally belongs or is visible from IMAGE 1's angle):`,
      });
      contentParts.push({ type: 'image_url', image_url: { url: referenceAfterUrl } });
    }

    contentParts.push({ type: 'text', text: imagePrompt });

    const timeoutMs = hasMultipleViews ? 28_000 : 45_000;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const imageResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: imageModel,
          messages: [{ role: 'user', content: contentParts }],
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

  // Stage 1: Generate View 1 first to establish exact furniture style, color, and wall placement
  const primaryResult = await generateSingleView(primaryView, 0);
  const afterViews: Array<{ photoId: string; afterImageUrl: string }> = [primaryResult];

  // Stage 2: Generate Views 2–4 in parallel using View 1's finished makeover as IMAGE 2 anchor
  if (args.views.length > 1) {
    const elapsedMs = Date.now() - startedAt;
    if (elapsedMs < 36_000) {
      const secondaryResults = await Promise.allSettled(
        args.views
          .slice(1)
          .map((view, idx) => generateSingleView(view, idx + 1, primaryResult.afterImageUrl))
      );
      for (let i = 0; i < secondaryResults.length; i++) {
        const res = secondaryResults[i];
        if (res.status === 'fulfilled') {
          afterViews.push(res.value);
        } else {
          console.warn(
            `OpenRouter view ${i + 2} generation failed, keeping completed views:`,
            res.reason
          );
        }
      }
    } else {
      console.warn('Skipping secondary views to stay within serverless timeout:', { elapsedMs });
    }
  }

  return {
    afterImageUrl: primaryResult.afterImageUrl,
    afterViews,
  };
}

async function runWithGemini(args: {
  room: MakeoverRequestPayload['room'];
  views: ParsedRoomView[];
  itemsSummaryText: string;
  appliedPaint: PaintColorChoice | null;
  editNote?: string;
}): Promise<{
  afterImageUrl: string;
  afterViews: Array<{ photoId: string; afterImageUrl: string }>;
}> {
  const ai = getAiClient();
  const primaryView = args.views[0];

  // Stage 0 (multi-view only): Plain-text shared wall-by-wall floor plan (never JSON!)
  let sharedLayoutPlan = '';
  if (args.views.length > 1) {
    try {
      const planParts: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
      > = [];
      for (let i = 0; i < args.views.length; i++) {
        const v = args.views[i];
        planParts.push({
          type: 'text',
          text: `View ${i + 1}${v.label?.trim() ? ` (${v.label.trim()})` : ''}:`,
        });
        planParts.push({ type: 'image', mime_type: v.mimeType, data: v.data });
      }
      planParts.push({
        type: 'text',
        text: buildSharedLayoutPlanPrompt({
          room: args.room,
          views: args.views,
          itemsSummaryText: args.itemsSummaryText,
          appliedPaint: args.appliedPaint,
          editNote: args.editNote,
        }),
      });
      const planInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        input: planParts,
        system_instruction:
          'You are an interior space planner. Respond strictly in concise plain text — never JSON, never markdown.',
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });
      sharedLayoutPlan = (planInteraction.output_text || '').trim();
    } catch (planErr) {
      console.warn('Gemini shared floor plan step skipped, continuing with anchor image:', planErr);
    }
  }

  const generateSingleGeminiView = async (
    view: ParsedRoomView,
    viewIndex: number,
    referenceAfterUrl?: string
  ) => {
    const parsedRef = referenceAfterUrl ? parseDataUrl(referenceAfterUrl) : null;
    const imagePrompt = buildImageEditPrompt({
      room: args.room,
      itemsSummaryText: args.itemsSummaryText,
      appliedPaint: args.appliedPaint,
      editNote: args.editNote,
      viewIndex,
      totalViews: args.views.length,
      viewLabel: view.label,
      hasReferenceView: Boolean(parsedRef),
      referenceViewLabel: primaryView.label,
      sharedLayoutPlan,
    });

    const inputParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
    > = [
      {
        type: 'text',
        text: `IMAGE 1 — BASE ROOM PHOTO TO EDIT (View ${viewIndex + 1} of ${args.views.length}${
          view.label?.trim() ? ` — ${view.label.trim()}` : ''
        }):`,
      },
      {
        type: 'image',
        mime_type: view.mimeType,
        data: view.data,
      },
    ];

    if (parsedRef) {
      inputParts.push({
        type: 'text',
        text: `IMAGE 2 — FINISHED MAKEOVER OF VIEW 1${
          primaryView.label?.trim() ? ` (${primaryView.label.trim()})` : ''
        } (spatial & style anchor — do NOT duplicate furniture from View 1's wall onto IMAGE 1's wall; show only what naturally belongs or is visible from IMAGE 1's angle):`,
      });
      inputParts.push({
        type: 'image',
        mime_type: parsedRef.mimeType,
        data: parsedRef.data,
      });
    }

    inputParts.push({ type: 'text', text: imagePrompt });

    const imageInteraction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: inputParts,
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

  // Stage 1: Generate View 1 first to anchor furniture style and placement
  const primaryResult = await generateSingleGeminiView(primaryView, 0);
  const afterViews: Array<{ photoId: string; afterImageUrl: string }> = [primaryResult];

  // Stage 2: Generate Views 2–4 in parallel anchored to View 1's finished preview
  if (args.views.length > 1) {
    const secondaryResults = await Promise.allSettled(
      args.views
        .slice(1)
        .map((view, idx) => generateSingleGeminiView(view, idx + 1, primaryResult.afterImageUrl))
    );
    for (let i = 0; i < secondaryResults.length; i++) {
      const res = secondaryResults[i];
      if (res.status === 'fulfilled') {
        afterViews.push(res.value);
      } else {
        console.warn(
          `Gemini view ${i + 2} generation failed, keeping completed views:`,
          res.reason
        );
      }
    }
  }

  return {
    afterImageUrl: primaryResult.afterImageUrl,
    afterViews,
  };
}

export async function handleMakeoverRequest(rawBody: unknown): Promise<MakeoverHandlerResult> {
  const validation = validateRequest(rawBody);
  if (!validation.ok) {
    return { status: 400, body: { error: validation.error } };
  }

  const { room, items, editNote } = validation.data;
  const parsedViews: ParsedRoomView[] = [];
  for (let i = 0; i < Math.min(room.photos.length, MAX_ROOM_VIEWS); i++) {
    const rawPhoto = room.photos[i];
    const parsed = parseDataUrl(rawPhoto.dataUrl);
    if (!parsed) continue;
    parsedViews.push({
      photoId: rawPhoto.id || `photo_${i + 1}`,
      label: typeof rawPhoto.label === 'string' ? rawPhoto.label.trim().slice(0, 40) : undefined,
      ...parsed,
      aspectRatio: pickClosestAspectRatio(rawPhoto.width, rawPhoto.height),
    });
  }
  if (parsedViews.length === 0) {
    return {
      status: 400,
      body: {
        error: 'The room photos could not be read. Please re-upload JPG, PNG, or WebP photos.',
      },
    };
  }

  const furnitureItems = items.filter((i) => i.category === 'furniture');
  const softItems = items.filter((i) => i.category === 'soft_furnishing');
  const artworkItems = items.filter((i) => i.category === 'artwork');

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

  const appliedPaint: PaintColorChoice | null = room.allowPaint
    ? room.paintColor ?? FALLBACK_DISTINCT_PAINT
    : null;

  const provider: 'openrouter' | 'gemini' = process.env.OPENROUTER_API_KEY?.trim()
    ? 'openrouter'
    : 'gemini';

  try {
    const { afterImageUrl, afterViews } =
      provider === 'openrouter'
        ? await runWithOpenRouter({
            room,
            views: parsedViews,
            itemsSummaryText,
            appliedPaint,
            editNote,
          })
        : await runWithGemini({
            room,
            views: parsedViews,
            itemsSummaryText,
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
        afterViews,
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
