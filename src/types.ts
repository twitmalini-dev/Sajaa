export type AppView = 'home' | 'studio';

export type StudioStep = 1 | 2 | 3;

export type RoomType = 'Living Room' | 'Bedroom' | 'Dining' | 'Home Office' | 'Studio';

export type ItemCategory = 'furniture' | 'soft_furnishing' | 'artwork';

export type ObstacleOption = 'Doorway' | 'Closet door' | 'Window' | 'Radiator/Vent';

export interface RoomPhoto {
  id: string;
  name: string;
  label?: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface PaintColorChoice {
  name: string;
  hex: string;
}

export interface RoomState {
  type: RoomType;
  lengthFt: number;
  lengthIn: number;
  widthFt: number;
  widthIn: number;
  heightFt: number;
  heightIn: number;
  obstacles: ObstacleOption[];
  allowPaint: boolean;
  paintColor?: PaintColorChoice | null;
  photos: RoomPhoto[];
}

export interface BelongingItem {
  id: string;
  category: ItemCategory;
  label: string;
  widthFt: number | null;
  widthIn: number | null;
  depthFt: number | null;
  depthIn: number | null;
  heightFt: number | null;
  heightIn: number | null;
  isPreset: boolean;
  photoDataUrl: string | null;
  photoDataUrls?: string[];
}

export interface PaintShade {
  name: string;
  hex: string;
  reason: string;
}

export interface PaintSuggestion {
  summary: string;
  shades: PaintShade[];
}

export interface ArtGuideEntry {
  itemLabel: string;
  wallZone: string;
  hangingHeightInches: string;
  spacingInches: string;
  groupingTip: string;
  mountingMethod: string;
  damageFreeNote: string;
}

export interface ClearanceFlag {
  itemLabel: string;
  issueType: string;
  explanation: string;
  suggestion: string;
}

export interface MakeoverView {
  photoId: string;
  afterImageUrl: string;
}

export type FloorPlanWall = 'top' | 'right' | 'bottom' | 'left' | 'center';

export interface FloorPlanItem {
  label: string;
  category: ItemCategory;
  wall: FloorPlanWall;
  offsetPct: number;
  yPct?: number;
  widthFt?: number | null;
  depthFt?: number | null;
}

export interface FloorPlanData {
  wallLabels: {
    top: string;
    right: string;
    bottom: string;
    left: string;
  };
  hasWindowOnTop: boolean;
  hasDoorOnBottom: boolean;
  placements: FloorPlanItem[];
}

export interface MakeoverResult {
  afterImageUrl: string;
  afterViews?: MakeoverView[];
  floorPlan?: FloorPlanData | null;
  placementTips: string[];
  paintSuggestion: PaintSuggestion | null;
  artGuide: ArtGuideEntry[];
  clearanceFlags: ClearanceFlag[];
  generatedAt: string;
  generatedWithPaint: boolean;
  usedItemPhotoCount?: number;
  usedItemPhotoLabels?: string[];
}

export interface SajaaDraft {
  room: RoomState;
  items: BelongingItem[];
  latestResult: MakeoverResult | null;
}
