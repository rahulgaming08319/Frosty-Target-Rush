import { WINTER_ZONES } from './levels';
import { DailyChallengeConfig, DailyLeaderboardEntry, DailyMutatorDef, DailyMutatorId, LevelConfig } from './types';

export const DAILY_MUTATORS: Record<DailyMutatorId, DailyMutatorDef> = {
  high_wind: {
    id: 'high_wind',
    name: 'High Wind',
    shortTag: 'HIGH WIND',
    description: 'Fierce alpine crosswinds curve snowballs sharply',
    accentColor: '#5eeeff',
  },
  rapid_bells: {
    id: 'rapid_bells',
    name: 'Rapid Bells',
    shortTag: 'RAPID BELLS',
    description: 'Golden Bells zip across twice as often for huge bonuses',
    accentColor: '#ffd44d',
  },
  dense_pillars: {
    id: 'dense_pillars',
    name: 'Dense Ice Pillars',
    shortTag: '4 ICE PILLARS',
    description: 'Four fast-sweeping crystal barriers guard the target lanes',
    accentColor: '#7be8ff',
  },
  low_gravity: {
    id: 'low_gravity',
    name: 'Low Gravity Lob',
    shortTag: 'LOW GRAVITY',
    description: 'Floaty 0.55x gravity creates long, graceful snowball arcs',
    accentColor: '#b996ff',
  },
  double_powerups: {
    id: 'double_powerups',
    name: 'Double Power-Ups',
    shortTag: '2X POWER-UPS',
    description: 'Power-up orbs spawn twice as fast with +1 bonus charge',
    accentColor: '#6bffb8',
  },
  blizzard_rush: {
    id: 'blizzard_rush',
    name: 'Blizzard Rush',
    shortTag: 'BLIZZARD 2X',
    description: 'Guaranteed mid-match Blizzard Storm with 2x target points',
    accentColor: '#a6e4ff',
  },
};

const ALL_MUTATOR_IDS: DailyMutatorId[] = [
  'high_wind',
  'rapid_bells',
  'dense_pillars',
  'low_gravity',
  'double_powerups',
  'blizzard_rush',
];

const ARCADE_RIVAL_HANDLES = [
  'FROSTBYTE',
  'GLACIER_99',
  'YUKON_ACE',
  'AURORA_K',
  'SUBZERO_X',
  'SNOWDRIFT',
  'ICE_HAWK',
  'CRYO_VEX',
  'ALPINE_7',
  'POLAR_ARC',
  'DRIFT_KING',
  'SLEET_PRO',
];

/** Returns deterministic local date string YYYY-MM-DD */
export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** FNV-1a 32-bit hash for deterministic daily seeding */
export function hashStringToSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 0x9e3779b9;
}

/** Mulberry32 deterministic PRNG */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generates a human-friendly seed code like FROST-A7C9 */
function formatSeedCode(seed: number, dateKey: string): string {
  const hex = (seed & 0xffff).toString(16).toUpperCase().padStart(4, '0');
  const compactDate = dateKey.replace(/-/g, '').slice(4); // MMDD
  return `SEED-${hex}-${compactDate}`;
}

/** Builds today's deterministic Daily Challenge configuration */
export function getDailyChallengeConfig(dateKey = getTodayDateKey()): DailyChallengeConfig {
  const seed = hashStringToSeed(`frosty_daily_v1:${dateKey}`);
  const rng = createSeededRng(seed);

  // Pick 2 or 3 distinct mutators deterministically
  const mutatorCount = rng() < 0.65 ? 3 : 2;
  const pool = [...ALL_MUTATOR_IDS];
  const selectedIds: DailyMutatorId[] = [];
  for (let i = 0; i < mutatorCount && pool.length > 0; i++) {
    const idx = Math.floor(rng() * pool.length);
    selectedIds.push(pool.splice(idx, 1)[0]);
  }
  const mutators = selectedIds.map((id) => DAILY_MUTATORS[id]);
  const has = (id: DailyMutatorId) => selectedIds.includes(id);

  // Pick a scenic zone theme deterministically (favoring dramatic mid/late zones)
  const zoneIdx = Math.floor(rng() * WINTER_ZONES.length);
  const zone = WINTER_ZONES[zoneIdx];

  const targetScore = 2400 + (has('rapid_bells') ? 450 : 0) + (has('blizzard_rush') ? 400 : 0);
  const star2Score = Math.round((targetScore * 1.4) / 50) * 50;
  const star3Score = Math.round((targetScore * 1.85) / 50) * 50;

  const levelConfig: LevelConfig = {
    level: 25,
    name: `Daily Challenge — ${dateKey}`,
    zone,
    durationSec: 60,
    targetScore,
    star2Score,
    star3Score,
    targetSpeedMult: 1.32 + (has('rapid_bells') ? 0.12 : 0),
    targetScaleMult: 0.94,
    maxWind: has('high_wind') ? 1.0 : 0.48,
    armoredChance: 0.24,
    coverCount: has('dense_pillars') ? 4 : 2,
    movingCover: true,
    maxConcurrentTargets: 5,
    spawnIntervalSec: 0.85,
    powerUpIntervalSec: has('double_powerups') ? 5.0 : 9.5,
    targetWeights: {
      bullseye: 0.28,
      snowman: 0.24,
      ice_ring: 0.24,
      golden_bell: has('rapid_bells') ? 0.34 : 0.16,
    },
  };

  return {
    dateKey,
    seed,
    seedCode: formatSeedCode(seed, dateKey),
    mutators,
    levelConfig,
  };
}

export interface DailyGhostProfile {
  id: string;
  name: string;
  color: string;
  colorHex: number;
  finalScore: number;
  laneZ: number;
  direction: 1 | -1;
  phase: number;
  strideSpeed: number;
  /** Deterministic score curve sampled across the 60s run */
  checkpoints: Array<{ timeSec: number; score: number }>;
}

const GHOST_ACCENTS: Array<{ css: string; hex: number }> = [
  { css: '#38e8ff', hex: 0x38e8ff },
  { css: '#ff7ae6', hex: 0xff7ae6 },
  { css: '#ffd44d', hex: 0xffd44d },
];

/** Builds 3 deterministically seeded rival ghost replays racing across the Daily Challenge horizon */
export function buildDailyGhostRivals(dateKey: string, durationSec = 60): DailyGhostProfile[] {
  const cfg = getDailyChallengeConfig(dateKey);
  const rng = createSeededRng(hashStringToSeed(`frosty_daily_ghosts_v1:${dateKey}`));
  const handles = [...ARCADE_RIVAL_HANDLES];

  const baseGoal = cfg.levelConfig.targetScore;
  const tierMultipliers = [0.78, 1.12, 1.52];
  const laneZs = [-35.5, -37.8, -40.2];

  const ghosts: DailyGhostProfile[] = [];
  for (let i = 0; i < 3; i++) {
    const hIdx = Math.floor(rng() * handles.length);
    const name = handles.splice(hIdx, 1)[0];
    const jitter = (rng() - 0.5) * 260;
    const finalScore = Math.max(
      950,
      Math.round((baseGoal * tierMultipliers[i] + jitter) / 50) * 50,
    );

    // Build 12 realistic deterministic score checkpoints with combo bursts across the run
    const steps = 12;
    const rawWeights: number[] = [];
    let weightSum = 0;
    for (let s = 0; s < steps; s++) {
      // Simulate organic streak surges & occasional lulls
      const w = 0.45 + rng() * 1.35 + (s > 7 ? 0.25 : 0);
      rawWeights.push(w);
      weightSum += w;
    }

    const checkpoints: Array<{ timeSec: number; score: number }> = [{ timeSec: 0, score: 0 }];
    let accum = 0;
    for (let s = 0; s < steps; s++) {
      accum += rawWeights[s];
      const tSec = ((s + 1) / steps) * durationSec;
      const sc =
        s === steps - 1
          ? finalScore
          : Math.round(((accum / weightSum) * finalScore) / 25) * 25;
      checkpoints.push({ timeSec: tSec, score: sc });
    }

    ghosts.push({
      id: `ghost_${i}_${name.toLowerCase()}`,
      name,
      color: GHOST_ACCENTS[i].css,
      colorHex: GHOST_ACCENTS[i].hex,
      finalScore,
      laneZ: laneZs[i],
      direction: i % 2 === 0 ? 1 : -1,
      phase: rng() * Math.PI * 2,
      strideSpeed: 0.92 + rng() * 0.34,
      checkpoints,
    });
  }

  return ghosts;
}

/** Evaluates a ghost's deterministic score at a given elapsed time in the run */
export function evaluateGhostScoreAtTime(ghost: DailyGhostProfile, elapsedSec: number): number {
  const cps = ghost.checkpoints;
  if (elapsedSec <= 0 || cps.length === 0) return 0;
  const last = cps[cps.length - 1];
  if (elapsedSec >= last.timeSec) return last.score;

  for (let i = 0; i < cps.length - 1; i++) {
    const a = cps[i];
    const b = cps[i + 1];
    if (elapsedSec >= a.timeSec && elapsedSec <= b.timeSec) {
      const span = Math.max(1e-4, b.timeSec - a.timeSec);
      const t = (elapsedSec - a.timeSec) / span;
      // Smoothstep easing so score climbs in lively bursts
      const eased = t * t * (3 - 2 * t);
      return Math.round((a.score + (b.score - a.score) * eased) / 10) * 10;
    }
  }
  return last.score;
}

/** Generates today's seeded global arcade leaderboard merged with the player's daily best */
export function buildDailyLeaderboard(
  dateKey: string,
  playerBestScore: number,
  currentRunScore?: number,
): { entries: DailyLeaderboardEntry[]; playerRank: number } {
  const cfg = getDailyChallengeConfig(dateKey);
  const rng = createSeededRng(hashStringToSeed(`frosty_daily_lb_v1:${dateKey}`));

  const handles = [...ARCADE_RIVAL_HANDLES];
  const rivalCount = 7;
  const baseTop = cfg.levelConfig.star3Score + 650;
  const baseMin = Math.max(900, Math.round(cfg.levelConfig.targetScore * 0.52));

  const entries: DailyLeaderboardEntry[] = [];
  for (let i = 0; i < rivalCount; i++) {
    const hIdx = Math.floor(rng() * handles.length);
    const name = handles.splice(hIdx, 1)[0];
    // Spread rival scores across realistic tiers from top ace down to bronze contender
    const tierFrac = 1 - i / (rivalCount - 0.3);
    const jitter = (rng() - 0.5) * 320;
    const rawScore = baseMin + (baseTop - baseMin) * Math.pow(tierFrac, 1.12) + jitter;
    const score = Math.max(600, Math.round(rawScore / 50) * 50);
    entries.push({
      rank: 0,
      name,
      score,
      isPlayer: false,
    });
  }

  const bestDisplay = Math.max(0, Math.floor(Math.max(playerBestScore, currentRunScore ?? 0)));
  entries.push({
    rank: 0,
    name: 'YOU',
    score: bestDisplay,
    isPlayer: true,
  });

  entries.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.isPlayer ? -1 : b.isPlayer ? 1 : 0;
  });

  let playerRank = entries.length;
  entries.forEach((entry, idx) => {
    entry.rank = idx + 1;
    if (entry.isPlayer) playerRank = entry.rank;
  });

  return { entries, playerRank };
}
