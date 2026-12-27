import { formatFtIn } from '../lib/storage';
import type { FloorPlanData, FloorPlanItem, RoomState } from '../types';

interface FloorPlanCardProps {
  room: RoomState;
  floorPlan: FloorPlanData;
}

function isCurtainLabel(label: string): boolean {
  return /\b(curtain|curtains|drape|drapes|drapery|blind|blinds|shade|shades)\b/i.test(label);
}

function isRugLabel(label: string): boolean {
  return /\brug|carpet|runner\b/i.test(label);
}

function isLampLabel(label: string): boolean {
  return /\blamp|sconce|light\b/i.test(label);
}

function isPillowOrThrow(label: string): boolean {
  return /\b(pillow|cushion|throw|blanket|bedding|duvet)\b/i.test(label);
}

function shortenLabel(label: string): string {
  const cleaned = label.replace(/\s*\([^)]*\)/g, '').trim();
  return cleaned.length > 15 ? `${cleaned.slice(0, 14)}…` : cleaned;
}

export function FloorPlanCard({ room, floorPlan }: FloorPlanCardProps) {
  const lengthStr = formatFtIn(room.lengthFt, room.lengthIn);
  const widthStr = formatFtIn(room.widthFt, room.widthIn);
  const hasRoomDims = Boolean(lengthStr && widthStr);

  // Inner room rectangle inside SVG viewBox (0 0 420 330)
  const rx = 68;
  const ry = 46;
  const rw = 284;
  const rh = 228;

  const hasCurtains = floorPlan.placements.some(
    (p) => p.category === 'soft_furnishing' && isCurtainLabel(p.label)
  );
  const rugs = floorPlan.placements.filter((p) => p.category === 'soft_furnishing' && isRugLabel(p.label));
  const curtains = floorPlan.placements.filter(
    (p) => p.category === 'soft_furnishing' && isCurtainLabel(p.label)
  );
  const artItems = floorPlan.placements.filter((p) => p.category === 'artwork');
  const mainItems = floorPlan.placements.filter(
    (p) =>
      p.category === 'furniture' ||
      (p.category === 'soft_furnishing' && !isRugLabel(p.label) && !isCurtainLabel(p.label))
  );

  // Separate wall-aligned furniture/soft items from central ones so rugs draw underneath
  const centerMain = mainItems.filter((p) => p.wall === 'center');
  const wallMain = mainItems.filter((p) => p.wall !== 'center');

  const getItemRect = (item: FloorPlanItem) => {
    const pct = Math.min(82, Math.max(18, item.offsetPct)) / 100;
    const isLamp = isLampLabel(item.label);
    const isSmall = isPillowOrThrow(item.label) || /\b(nightstand|side table|stool|pouf|ottoman)\b/i.test(item.label);

    let w = isLamp ? 18 : isSmall ? 34 : 76;
    let h = isLamp ? 18 : isSmall ? 30 : 34;

    if (item.wall === 'center') {
      const yPct = Math.min(72, Math.max(30, item.yPct ?? 50)) / 100;
      const cw = /\bdining\b/i.test(item.label) ? 92 : /\bcoffee\b/i.test(item.label) ? 68 : 60;
      const ch = /\bdining\b/i.test(item.label) ? 50 : /\bcoffee\b/i.test(item.label) ? 34 : 34;
      return {
        x: rx + rw * pct - cw / 2,
        y: ry + rh * yPct - ch / 2,
        w: cw,
        h: ch,
        isCircle: isLamp,
      };
    }

    if (item.wall === 'left' || item.wall === 'right') {
      const tmp = w;
      w = h;
      h = tmp;
      const x = item.wall === 'left' ? rx + 8 : rx + rw - 8 - w;
      const y = ry + rh * pct - h / 2;
      return { x, y, w, h, isCircle: isLamp };
    }

    const x = rx + rw * pct - w / 2;
    const y = item.wall === 'top' ? ry + 12 : ry + rh - 10 - h;
    return { x, y, w, h, isCircle: isLamp };
  };

  const getArtMarker = (item: FloorPlanItem) => {
    const pct = Math.min(82, Math.max(18, item.offsetPct)) / 100;
    const span = 48;
    const thick = 6;
    if (item.wall === 'left') {
      return {
        x: rx + 1,
        y: ry + rh * pct - span / 2,
        w: thick,
        h: span,
        tx: rx - 8,
        ty: ry + rh * pct,
        anchor: 'end' as const,
      };
    }
    if (item.wall === 'right') {
      return {
        x: rx + rw - thick - 1,
        y: ry + rh * pct - span / 2,
        w: thick,
        h: span,
        tx: rx + rw + 8,
        ty: ry + rh * pct,
        anchor: 'start' as const,
      };
    }
    if (item.wall === 'bottom') {
      return {
        x: rx + rw * pct - span / 2,
        y: ry + rh - thick - 1,
        w: span,
        h: thick,
        tx: rx + rw * pct,
        ty: ry + rh + 16,
        anchor: 'middle' as const,
      };
    }
    return {
      x: rx + rw * pct - span / 2,
      y: ry + 1,
      w: span,
      h: thick,
      tx: rx + rw * pct,
      ty: ry - 10,
      anchor: 'middle' as const,
    };
  };

  return (
    <div className="bg-ivory border border-sand-border rounded-[16px] p-5 md:p-6 shadow-warm-soft space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[21px] leading-snug font-medium text-charcoal">
          2D floor plan
        </h2>
        {hasRoomDims && (
          <span className="text-[12px] text-charcoal-muted tabular-nums">
            {lengthStr} × {widthStr}
          </span>
        )}
      </div>

      <div className="bg-linen/60 border border-sand-border/80 rounded-[12px] p-2">
        <svg
          viewBox="0 0 420 330"
          className="w-full h-auto block"
          role="img"
          aria-label={`Top-down 2D floor plan of your ${room.type.toLowerCase()} showing where every selected item sits`}
        >
          {/* Room floor surface */}
          <rect
            x={rx}
            y={ry}
            width={rw}
            height={rh}
            rx="4"
            fill="#FAF8F3"
            stroke="#353B35"
            strokeWidth="3.5"
          />

          {/* Top window opening + wavy curtains indicator */}
          {floorPlan.hasWindowOnTop && (
            <g>
              <rect x={rx + 78} y={ry - 3.5} width={128} height={7} fill="#DCE8EF" stroke="#5A7A8C" strokeWidth="1.2" />
              <line x1={rx + 80} y1={ry} x2={rx + 204} y2={ry} stroke="#5A7A8C" strokeWidth="1" />
              {hasCurtains && (
                <g aria-label="Curtains on window wall">
                  <line x1={rx + 60} y1={ry + 6} x2={rx + 224} y2={ry + 6} stroke="#8A5A46" strokeWidth="1.6" strokeLinecap="round" />
                  <path
                    d={`M${rx + 62},${ry + 6} q6,8 12,0 q6,8 12,0 q6,8 12,0`}
                    fill="none"
                    stroke="#C98268"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                  <path
                    d={`M${rx + 186},${ry + 6} q6,8 12,0 q6,8 12,0 q6,8 12,0`}
                    fill="none"
                    stroke="#C98268"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                </g>
              )}
            </g>
          )}

          {/* Bottom entry door opening & swing arc */}
          {floorPlan.hasDoorOnBottom && (
            <g>
              <rect x={rx + 18} y={ry + rh - 3.5} width={44} height={7} fill="#FAF8F3" />
              <line x1={rx + 18} y1={ry + rh} x2={rx + 18} y2={ry + rh - 40} stroke="#353B35" strokeWidth="2.2" />
              <path
                d={`M${rx + 18},${ry + rh - 40} A40,40 0 0,1 ${rx + 58},${ry + rh}`}
                fill="none"
                stroke="#A8A196"
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />
            </g>
          )}

          {/* Rugs (drawn underneath furniture) */}
          {rugs.map((rug, i) => (
            <g key={`rug_${rug.label}_${i}`}>
              <rect
                x={rx + 68}
                y={ry + 56}
                width={rw - 136}
                height={rh - 112}
                rx="4"
                fill="#E8DFCE"
                stroke="#C3B398"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
              <text
                x={rx + rw / 2}
                y={ry + rh - 62}
                textAnchor="middle"
                fontSize="8.5"
                fill="#6C675E"
                fontFamily="DM Sans, sans-serif"
              >
                {shortenLabel(rug.label)}
              </text>
            </g>
          ))}

          {/* Curtain label right below window if curtains selected */}
          {curtains.length > 0 && floorPlan.hasWindowOnTop && (
            <text
              x={rx + rw / 2}
              y={ry + 24}
              textAnchor="middle"
              fontSize="8.5"
              fontWeight="600"
              fill="#9E5B43"
              fontFamily="DM Sans, sans-serif"
            >
              {shortenLabel(curtains[0].label)}
            </text>
          )}

          {/* Central furniture */}
          {centerMain.map((item, idx) => {
            const r = getItemRect(item);
            return (
              <g key={`center_${item.label}_${idx}`}>
                <rect
                  x={r.x}
                  y={r.y}
                  width={r.w}
                  height={r.h}
                  rx="5"
                  fill="#DDE5D8"
                  stroke="#53684F"
                  strokeWidth="1.5"
                />
                <text
                  x={r.x + r.w / 2}
                  y={r.y + r.h / 2 + 3}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="500"
                  fill="#2C352B"
                  fontFamily="DM Sans, sans-serif"
                >
                  {shortenLabel(item.label)}
                </text>
              </g>
            );
          })}

          {/* Wall-aligned furniture & soft items */}
          {wallMain.map((item, idx) => {
            const r = getItemRect(item);
            const isSoft = item.category === 'soft_furnishing';
            const fill = isSoft ? '#F3E3DA' : '#DDE5D8';
            const stroke = isSoft ? '#C98268' : '#53684F';
            return (
              <g key={`wall_${item.label}_${idx}`}>
                {r.isCircle ? (
                  <circle
                    cx={r.x + r.w / 2}
                    cy={r.y + r.h / 2}
                    r={r.w / 2}
                    fill="#F4E7C1"
                    stroke="#B68B2E"
                    strokeWidth="1.4"
                  />
                ) : (
                  <rect
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={r.h}
                    rx="4"
                    fill={fill}
                    stroke={stroke}
                    strokeWidth="1.5"
                  />
                )}
                <text
                  x={r.x + r.w / 2}
                  y={r.y + r.h / 2 + 3}
                  textAnchor="middle"
                  fontSize="7.8"
                  fontWeight="500"
                  fill="#2C352B"
                  fontFamily="DM Sans, sans-serif"
                >
                  {shortenLabel(item.label)}
                </text>
              </g>
            );
          })}

          {/* Artwork & mirrors mounted along walls */}
          {artItems.map((art, idx) => {
            const m = getArtMarker(art);
            return (
              <g key={`art_${art.label}_${idx}`}>
                <rect
                  x={m.x}
                  y={m.y}
                  width={m.w}
                  height={m.h}
                  rx="2"
                  fill="#C98268"
                />
                <text
                  x={m.tx}
                  y={m.ty}
                  textAnchor={m.anchor}
                  fontSize="7.6"
                  fontWeight="600"
                  fill="#9E5B43"
                  fontFamily="DM Sans, sans-serif"
                >
                  {shortenLabel(art.label)}
                </text>
              </g>
            );
          })}

          {/* Wall labels outside perimeter */}
          <text
            x={rx + rw / 2}
            y={20}
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill="#5C5851"
            fontFamily="DM Sans, sans-serif"
          >
            {floorPlan.wallLabels.top}
          </text>
          <text
            x={rx + rw / 2}
            y={316}
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill="#5C5851"
            fontFamily="DM Sans, sans-serif"
          >
            {floorPlan.wallLabels.bottom}
          </text>
          <text
            x={16}
            y={ry + rh / 2}
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill="#5C5851"
            fontFamily="DM Sans, sans-serif"
            transform={`rotate(-90 16 ${ry + rh / 2})`}
          >
            {floorPlan.wallLabels.left}
          </text>
          <text
            x={404}
            y={ry + rh / 2}
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill="#5C5851"
            fontFamily="DM Sans, sans-serif"
            transform={`rotate(90 404 ${ry + rh / 2})`}
          >
            {floorPlan.wallLabels.right}
          </text>
        </svg>
      </div>

      {/* Compact color key */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-charcoal-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-[#DDE5D8] border border-sage" aria-hidden="true" />
          Furniture
        </span>
        {rugs.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[3px] bg-[#E8DFCE] border border-[#C3B398]" aria-hidden="true" />
            Rug
          </span>
        )}
        {curtains.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-1 rounded-full bg-terracotta" aria-hidden="true" />
            Curtains (window wall)
          </span>
        )}
        {artItems.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-1.5 rounded-[2px] bg-terracotta" aria-hidden="true" />
            Artwork / mirrors
          </span>
        )}
      </div>
    </div>
  );
}
