import { LevelConfig, TargetKind, ZoneTheme } from './types';

export const TOTAL_LEVELS = 60;

export const WINTER_ZONES: ZoneTheme[] = [
  {
    id: 'meadow',
    name: 'Sunlit Meadow',
    levelStart: 1,
    levelEnd: 10,
    skyTop: 0x12549e,
    skyHorizon: 0x8cccf5,
    skyBottom: 0xd0ecfc,
    fogColor: 0xaedaf4,
    fogDensity: 0.011,
    sunColor: 0xfff1d6,
    sunIntensity: 2.35,
    hemiSky: 0x88c8f5,
    hemiGround: 0x9ab8d0,
    hemiIntensity: 1.15,
    auroraStrength: 0.0,
  },
  {
    id: 'glade',
    name: 'Crystal Glade',
    levelStart: 11,
    levelEnd: 20,
    skyTop: 0x0f4c94,
    skyHorizon: 0x7bc9f0,
    skyBottom: 0xc2e6fa,
    fogColor: 0x99d2ef,
    fogDensity: 0.012,
    sunColor: 0xe6f4ff,
    sunIntensity: 2.4,
    hemiSky: 0x7ac6f5,
    hemiGround: 0x8eb4cc,
    hemiIntensity: 1.18,
    auroraStrength: 0.06,
  },
  {
    id: 'ridge',
    name: 'Frostbite Ridge',
    levelStart: 21,
    levelEnd: 30,
    skyTop: 0x26448a,
    skyHorizon: 0xffc6a5,
    skyBottom: 0xf7dfda,
    fogColor: 0xdfcbd6,
    fogDensity: 0.0145,
    sunColor: 0xffd2a1,
    sunIntensity: 3.2,
    hemiSky: 0xb0c8ff,
    hemiGround: 0xcab9c4,
    hemiIntensity: 1.45,
    auroraStrength: 0.12,
  },
  {
    id: 'blizzard',
    name: 'Blizzard Pass',
    levelStart: 31,
    levelEnd: 40,
    skyTop: 0x1c355e,
    skyHorizon: 0x8fb5d6,
    skyBottom: 0xc0d9ec,
    fogColor: 0x9dbdd8,
    fogDensity: 0.0175,
    sunColor: 0xd9ecff,
    sunIntensity: 2.6,
    hemiSky: 0x8cb8e0,
    hemiGround: 0x8aa8c2,
    hemiIntensity: 1.45,
    auroraStrength: 0.2,
  },
  {
    id: 'aurora',
    name: 'Aurora Summit',
    levelStart: 41,
    levelEnd: 50,
    skyTop: 0x0b1c3d,
    skyHorizon: 0x2b6e88,
    skyBottom: 0x5c9db0,
    fogColor: 0x35627e,
    fogDensity: 0.014,
    sunColor: 0xaef6ff,
    sunIntensity: 2.5,
    hemiSky: 0x56d8c8,
    hemiGround: 0x6280a0,
    hemiIntensity: 1.55,
    auroraStrength: 0.85,
  },
  {
    id: 'diamond',
    name: 'Diamond Peak',
    levelStart: 51,
    levelEnd: 60,
    skyTop: 0x102854,
    skyHorizon: 0x88d4ff,
    skyBottom: 0xd0f0ff,
    fogColor: 0x8cc2e8,
    fogDensity: 0.0135,
    sunColor: 0xffffff,
    sunIntensity: 3.3,
    hemiSky: 0x8ae8ff,
    hemiGround: 0xa8c8e2,
    hemiIntensity: 1.6,
    auroraStrength: 0.55,
  },
];

const LEVEL_TITLES = [
  'Frosty Warmup',
  'Snowball Sightline',
  'Pine Clearing',
  'Breezy Bullseyes',
  'Snowman Parade',
  'Glacier Drift',
  'Icicle Alley',
  'Golden Chimes',
  'Crisp Crosswind',
  'Meadow Crown',
];

export function getZoneForLevel(level: number): ZoneTheme {
  const clamped = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(level)));
  return (
    WINTER_ZONES.find((z) => clamped >= z.levelStart && clamped <= z.levelEnd) ??
    WINTER_ZONES[0]
  );
}

export function getLevelConfig(level: number): LevelConfig {
  const lvl = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(level)));
  const t = (lvl - 1) / (TOTAL_LEVELS - 1); // 0..1 across 60 levels
  const zone = getZoneForLevel(lvl);
  const inZoneIdx = (lvl - 1) % 10;

  // Score threshold ramps smoothly from 700 (Lv 1) up to 7800 (Lv 60)
  const rawGoal = 700 + (lvl - 1) * 95 + Math.pow(lvl - 1, 1.32) * 14;
  const targetScore = Math.round(rawGoal / 50) * 50;
  const star2Score = Math.round((targetScore * 1.38) / 50) * 50;
  const star3Score = Math.round((targetScore * 1.8) / 50) * 50;

  // Duration stays snappy (42s..54s), slightly tighter in late zones
  const durationSec = lvl <= 10 ? 45 : lvl <= 30 ? 48 : lvl <= 50 ? 50 : 52;

  // Speed increases steadily level by level
  const targetSpeedMult = +(0.86 + t * 1.38 + (inZoneIdx === 9 ? 0.14 : 0)).toFixed(3);

  // Target size gradually shrinks for precision challenge
  const targetScaleMult = +(1.1 - t * 0.34).toFixed(3);

  // Wind gusts start gentle at level 3 and scale up to strong crosswinds
  const maxWind = lvl <= 2 ? 0 : Math.min(1.0, +(0.18 + t * 0.85).toFixed(2));

  // Armored (2-HP frost-plated) targets introduced at level 11
  const armoredChance = lvl < 11 ? 0 : Math.min(0.45, +((lvl - 10) / 50 * 0.45).toFixed(2));

  // Moving 3D ice barrier pillars: 1 gentle slow pillar early, ramping up to 4 across higher levels
  const coverCount =
    lvl <= 3 ? 1 : lvl <= 11 ? 2 : lvl <= 29 ? 3 : 4;
  const movingCover = true;

  // More concurrent targets and faster spawning as difficulty rises
  const maxConcurrentTargets = Math.min(6, 3 + Math.floor((lvl + 4) / 14));
  const spawnIntervalSec = Math.max(0.62, +(1.35 - t * 0.68).toFixed(2));
  const powerUpIntervalSec = Math.max(8.5, +(11.5 - t * 2.5).toFixed(2));

  // Shift target weights toward agile Ice Rings & Golden Bells in higher levels
  const targetWeights: Record<TargetKind, number> = {
    bullseye: Math.max(0.2, 0.5 - t * 0.28),
    snowman: Math.max(0.2, 0.32 - t * 0.08),
    ice_ring: lvl < 3 ? 0.08 : 0.14 + t * 0.22,
    golden_bell: lvl < 4 ? 0.06 : 0.1 + t * 0.18,
  };

  const isBossLevel = lvl % 5 === 0;
  const suffix = isBossLevel
    ? inZoneIdx === 9
      ? `${zone.name} Yeti Boss`
      : 'Yeti Boss'
    : LEVEL_TITLES[inZoneIdx];

  return {
    level: lvl,
    name: `Level ${lvl} — ${suffix}`,
    zone,
    isBossLevel,
    durationSec,
    targetScore,
    star2Score,
    star3Score,
    targetSpeedMult,
    targetScaleMult,
    maxWind,
    armoredChance,
    coverCount,
    movingCover,
    maxConcurrentTargets,
    spawnIntervalSec,
    powerUpIntervalSec,
    targetWeights,
  };
}

export const AURORA_NIGHT_ZONE: ZoneTheme = {
  id: 'aurora_night',
  name: 'Aurora Borealis Night',
  levelStart: 1,
  levelEnd: 60,
  skyTop: 0x050e28,
  skyHorizon: 0x123656,
  skyBottom: 0x1e4c6e,
  fogColor: 0x152c4a,
  fogDensity: 0.0125,
  sunColor: 0xc2ecff,
  sunIntensity: 2.25,
  hemiSky: 0x52e8d8,
  hemiGround: 0x56749a,
  hemiIntensity: 1.48,
  auroraStrength: 1.0,
};

/** Base configuration for Endless Avalanche survival mode (Aurora Borealis Night Mode + continuous ramp) */
export function getEndlessAvalancheConfig(): LevelConfig {
  return {
    level: 1,
    name: 'Endless Avalanche',
    zone: AURORA_NIGHT_ZONE,
    isBossLevel: false,
    durationSec: 0,
    targetScore: 2500,
    star2Score: 5000,
    star3Score: 10000,
    targetSpeedMult: 1.0,
    targetScaleMult: 0.98,
    maxWind: 0.72,
    armoredChance: 0.16,
    coverCount: 3,
    movingCover: true,
    maxConcurrentTargets: 5,
    spawnIntervalSec: 1.05,
    powerUpIntervalSec: 9.5,
    targetWeights: {
      bullseye: 0.34,
      snowman: 0.28,
      ice_ring: 0.24,
      golden_bell: 0.14,
    },
  };
}

