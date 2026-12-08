import type { StudioAsset } from '../assets/assetRegistry.js';

export interface CapturedPoint {
  x: number;
  y: number;
}

export interface CapturedPrimitive {
  order: number;
  kind: 'circle' | 'ellipse' | 'rect' | 'polygon' | 'stroke';
  fillColor: string;
  strokeColor: string;
  alpha: number;
  strokeWidth?: number;
  isStroke?: boolean;
  points: CapturedPoint[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  radius: number;
}

export interface Captured25DModel {
  primitives: CapturedPrimitive[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  centerX: number;
  height: number;
  width: number;
}

export function cssColorToHexInt(css: string, fallback?: number): number;
export function colorLuminance(hexInt: number): number;
export function isSkinToneHex(hexInt: number): boolean;
export function capture25DModel(
  asset: StudioAsset | null,
  action?: string,
  tSec?: number
): Captured25DModel;
export function check25DActionNeedsAssist(
  asset: StudioAsset | null,
  action: string
): boolean;
