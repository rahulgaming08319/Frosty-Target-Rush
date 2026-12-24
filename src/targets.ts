import { TargetKind } from './types';

export interface Target3DSpec {
  kind: TargetKind;
  modelKey: 'target_bullseye' | 'target_snowman' | 'target_ice_ring' | 'target_golden_bell';
  label: string;
  basePoints: number;
  bullseyePoints: number;
  /** Vertical offset from model base (minY=0) to bullseye center in unscaled model units */
  centerOffsetY: number;
  /** Hit sphere radius in unscaled model units */
  hitRadius: number;
  /** Bullseye inner radius ratio (fraction of hitRadius) */
  bullseyeRatio: number;
  /** Base 3D world scale */
  baseScale: number;
  /** Motion style */
  motion: 'glide' | 'bob' | 'wave' | 'zip';
  /** Base horizontal speed (world units / sec) */
  baseSpeed: number;
  /** Lifetime in seconds before exiting */
  lifetimeSec: number;
  /** Floating height above ground (0 for grounded stands/snowmen) */
  hoverHeight: number;
}

export const TARGET_3D_SPECS: Record<TargetKind, Target3DSpec> = {
  bullseye: {
    kind: 'bullseye',
    modelKey: 'target_bullseye',
    label: 'BULLSEYE',
    basePoints: 100,
    bullseyePoints: 220,
    centerOffsetY: 1.38,
    hitRadius: 0.92,
    bullseyeRatio: 0.38,
    baseScale: 1.15,
    motion: 'glide',
    baseSpeed: 3.1,
    lifetimeSec: 8.2,
    hoverHeight: 0.0,
  },
  snowman: {
    kind: 'snowman',
    modelKey: 'target_snowman',
    label: 'SNOWMAN',
    basePoints: 150,
    bullseyePoints: 320,
    centerOffsetY: 1.35,
    hitRadius: 0.95,
    bullseyeRatio: 0.4,
    baseScale: 1.05,
    motion: 'bob',
    baseSpeed: 2.8,
    lifetimeSec: 7.4,
    hoverHeight: 0.0,
  },
  ice_ring: {
    kind: 'ice_ring',
    modelKey: 'target_ice_ring',
    label: 'ICE RING',
    basePoints: 220,
    bullseyePoints: 450,
    centerOffsetY: 0.85,
    hitRadius: 0.96,
    bullseyeRatio: 0.42,
    baseScale: 1.08,
    motion: 'wave',
    baseSpeed: 3.8,
    lifetimeSec: 7.0,
    hoverHeight: 1.65,
  },
  golden_bell: {
    kind: 'golden_bell',
    modelKey: 'target_golden_bell',
    label: 'GOLDEN BELL',
    basePoints: 400,
    bullseyePoints: 750,
    centerOffsetY: 0.68,
    hitRadius: 0.88,
    bullseyeRatio: 0.45,
    baseScale: 1.2,
    motion: 'zip',
    baseSpeed: 6.4,
    lifetimeSec: 6.2,
    hoverHeight: 2.55,
  },
};

export interface Lane3D {
  name: 'near' | 'mid' | 'far';
  z: number;
  xHalfSpan: number;
  scaleBoost: number;
}

export const DEPTH_LANES_3D: Lane3D[] = [
  { name: 'near', z: -13.5, xHalfSpan: 7.8, scaleBoost: 0.95 },
  { name: 'mid', z: -20.5, xHalfSpan: 11.4, scaleBoost: 1.08 },
  { name: 'far', z: -28.0, xHalfSpan: 15.2, scaleBoost: 1.24 },
];

export function comboMultiplierForStreak(streak: number): number {
  if (streak >= 12) return 6;
  if (streak >= 9) return 5;
  if (streak >= 6) return 4;
  if (streak >= 4) return 3;
  if (streak >= 2) return 2;
  return 1;
}
