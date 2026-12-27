import type { ItemCategory, ObstacleOption, RoomType } from '../types';

export const ROOM_TYPES: RoomType[] = [
  'Living Room',
  'Bedroom',
  'Dining',
  'Home Office',
  'Studio',
];

export const OBSTACLE_OPTIONS: ObstacleOption[] = [
  'Doorway',
  'Closet door',
  'Window',
  'Radiator/Vent',
];

export const PAINT_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: 'Sage olive', hex: '#7D9075' },
  { name: 'Terracotta clay', hex: '#C27A5E' },
  { name: 'Dusty blue', hex: '#7B93A6' },
  { name: 'Warm greige', hex: '#AEA393' },
  { name: 'Soft ochre', hex: '#CFA862' },
  { name: 'Deep forest', hex: '#4B614C' },
];

export interface ItemPreset {
  category: ItemCategory;
  label: string;
  displayMeta: string;
  widthFt: number | null;
  widthIn: number | null;
  depthFt: number | null;
  depthIn: number | null;
  heightFt?: number | null;
  heightIn?: number | null;
}

export const ITEM_PRESETS: Record<ItemCategory, ItemPreset[]> = {
  furniture: [
    {
      category: 'furniture',
      label: '3-seater sofa',
      displayMeta: '7ft × 3ft',
      widthFt: 7,
      widthIn: 0,
      depthFt: 3,
      depthIn: 0,
    },
    {
      category: 'furniture',
      label: 'Loveseat',
      displayMeta: '5ft × 3ft',
      widthFt: 5,
      widthIn: 0,
      depthFt: 3,
      depthIn: 0,
    },
    {
      category: 'furniture',
      label: 'Coffee table',
      displayMeta: '4ft × 2ft',
      widthFt: 4,
      widthIn: 0,
      depthFt: 2,
      depthIn: 0,
    },
    {
      category: 'furniture',
      label: 'Queen bed',
      displayMeta: '5ft × 6ft 8in',
      widthFt: 5,
      widthIn: 0,
      depthFt: 6,
      depthIn: 8,
    },
    {
      category: 'furniture',
      label: 'Dresser',
      displayMeta: '4ft 6in × 1ft 6in',
      widthFt: 4,
      widthIn: 6,
      depthFt: 1,
      depthIn: 6,
    },
    {
      category: 'furniture',
      label: 'Bookshelf',
      displayMeta: '3ft × 1ft',
      widthFt: 3,
      widthIn: 0,
      depthFt: 1,
      depthIn: 0,
    },
    {
      category: 'furniture',
      label: 'Armchair',
      displayMeta: '2ft 8in × 2ft 8in',
      widthFt: 2,
      widthIn: 8,
      depthFt: 2,
      depthIn: 8,
    },
    {
      category: 'furniture',
      label: 'Desk',
      displayMeta: '4ft × 2ft',
      widthFt: 4,
      widthIn: 0,
      depthFt: 2,
      depthIn: 0,
    },
    {
      category: 'furniture',
      label: 'Dining table',
      displayMeta: '5ft × 3ft',
      widthFt: 5,
      widthIn: 0,
      depthFt: 3,
      depthIn: 0,
    },
    {
      category: 'furniture',
      label: 'Dining chairs (4)',
      displayMeta: 'Size optional',
      widthFt: null,
      widthIn: null,
      depthFt: null,
      depthIn: null,
    },
    {
      category: 'furniture',
      label: 'TV console',
      displayMeta: '5ft × 1ft 6in',
      widthFt: 5,
      widthIn: 0,
      depthFt: 1,
      depthIn: 6,
    },
    {
      category: 'furniture',
      label: 'Side table',
      displayMeta: '1ft 8in × 1ft 8in',
      widthFt: 1,
      widthIn: 8,
      depthFt: 1,
      depthIn: 8,
    },
    {
      category: 'furniture',
      label: 'Nightstand',
      displayMeta: '1ft 8in × 1ft 6in',
      widthFt: 1,
      widthIn: 8,
      depthFt: 1,
      depthIn: 6,
    },
  ],
  soft_furnishing: [
    {
      category: 'soft_furnishing',
      label: '5×8 Rug',
      displayMeta: '5ft × 8ft',
      widthFt: 5,
      widthIn: 0,
      depthFt: 8,
      depthIn: 0,
    },
    {
      category: 'soft_furnishing',
      label: '8×10 Rug',
      displayMeta: '8ft × 10ft',
      widthFt: 8,
      widthIn: 0,
      depthFt: 10,
      depthIn: 0,
    },
    {
      category: 'soft_furnishing',
      label: 'Linen curtains',
      displayMeta: 'Size optional',
      widthFt: null,
      widthIn: null,
      depthFt: null,
      depthIn: null,
    },
    {
      category: 'soft_furnishing',
      label: 'Throw blanket',
      displayMeta: 'Size optional',
      widthFt: null,
      widthIn: null,
      depthFt: null,
      depthIn: null,
    },
    {
      category: 'soft_furnishing',
      label: 'Accent cushions',
      displayMeta: 'Size optional',
      widthFt: null,
      widthIn: null,
      depthFt: null,
      depthIn: null,
    },
  ],
  artwork: [
    {
      category: 'artwork',
      label: 'Large framed print',
      displayMeta: 'Size optional',
      widthFt: null,
      widthIn: null,
      depthFt: null,
      depthIn: null,
    },
    {
      category: 'artwork',
      label: 'Gallery wall set (3)',
      displayMeta: 'Size optional',
      widthFt: null,
      widthIn: null,
      depthFt: null,
      depthIn: null,
    },
    {
      category: 'artwork',
      label: 'Round wall mirror',
      displayMeta: 'Size optional',
      widthFt: null,
      widthIn: null,
      depthFt: null,
      depthIn: null,
    },
    {
      category: 'artwork',
      label: 'Canvas painting',
      displayMeta: 'Size optional',
      widthFt: null,
      widthIn: null,
      depthFt: null,
      depthIn: null,
    },
  ],
};
