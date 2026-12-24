import {
  AchievementDef,
  AchievementId,
  HudFrameDef,
  HudFrameId,
  SaveData,
  SnowballSkinDef,
  SnowballSkinId,
} from './types';

export const SNOWBALL_SKINS: SnowballSkinDef[] = [
  {
    id: 'classic_frost',
    name: 'Classic Frost',
    description: 'Hand-packed alpine snow with crisp powder trails.',
    trailLabel: 'Powder Mist Trail',
    previewPrimary: '#f2fbff',
    previewSecondary: '#7cd8ff',
    previewGlow: 'rgba(124, 216, 255, 0.55)',
    requiredAchievement: null,
  },
  {
    id: 'crystal_ice',
    name: 'Crystal Ice',
    description: 'Faceted glacial crystal core leaving diamond frost shards.',
    trailLabel: 'Diamond Shard Trail',
    previewPrimary: '#7ef6ff',
    previewSecondary: '#1db5ff',
    previewGlow: 'rgba(62, 232, 255, 0.72)',
    requiredAchievement: 'high_score_1500',
  },
  {
    id: 'golden_bell_core',
    name: 'Golden Bell Core',
    description: 'Radiant gilded winter orb shedding golden bell stardust.',
    trailLabel: 'Golden Stardust Trail',
    previewPrimary: '#ffe878',
    previewSecondary: '#ff9d1c',
    previewGlow: 'rgba(255, 212, 77, 0.78)',
    requiredAchievement: 'golden_bells_3',
  },
  {
    id: 'aurora_prism',
    name: 'Aurora Prism',
    description: 'Iridescent polar prism rippling with emerald & violet light.',
    trailLabel: 'Northern Lights Trail',
    previewPrimary: '#4affc4',
    previewSecondary: '#a66bff',
    previewGlow: 'rgba(107, 255, 184, 0.78)',
    requiredAchievement: 'blizzard_survivor',
  },
];

export const HUD_FRAMES: HudFrameDef[] = [
  {
    id: 'standard_cyan',
    name: 'Standard AR Cyan',
    description: 'Clean arctic visor corners and cyan target lock-on.',
    accentPrimary: '#5eeeff',
    accentSecondary: '#1ea7f4',
    bgTint: 'rgba(8, 22, 42, 0.56)',
    requiredAchievement: null,
  },
  {
    id: 'frosted_gold',
    name: 'Frosted Gold',
    description: 'Gilded summit brackets with warm champagne telemetry glow.',
    accentPrimary: '#ffd95e',
    accentSecondary: '#ff9c38',
    bgTint: 'rgba(28, 22, 10, 0.62)',
    requiredAchievement: 'daily_first',
  },
  {
    id: 'aurora_neon',
    name: 'Aurora Neon',
    description: 'Shimmering emerald-to-violet northern lights visor frame.',
    accentPrimary: '#52ffba',
    accentSecondary: '#a76bff',
    bgTint: 'rgba(10, 26, 38, 0.62)',
    requiredAchievement: 'daily_ace',
  },
  {
    id: 'blizzard_obsidian',
    name: 'Blizzard Obsidian',
    description: 'Stealth dark-slate tactical visor with electric ice edges.',
    accentPrimary: '#98f6ff',
    accentSecondary: '#3b82f6',
    bgTint: 'rgba(5, 8, 16, 0.8)',
    requiredAchievement: 'high_score_6000',
  },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'high_score_1500',
    title: 'Snowfall Ace',
    description: 'Score 1,500+ points in a single round.',
    icon: '❄',
    accentColor: '#5eeeff',
    rewardLabel: 'Unlocks Crystal Ice Skin',
    rewardSkin: 'crystal_ice',
    goalValue: 1500,
    getProgress: (s) => s.bestScore,
  },
  {
    id: 'high_score_3500',
    title: 'Glacier Sharpshooter',
    description: 'Score 3,500+ points in a single round.',
    icon: '🎯',
    accentColor: '#7be8ff',
    rewardLabel: 'Unlocks Aurora Ice Crown',
    rewardAvatarHat: 'aurora_crown',
    goalValue: 3500,
    getProgress: (s) => s.bestScore,
  },
  {
    id: 'high_score_6000',
    title: 'Alpine Legend',
    description: 'Score 6,000+ points in a single round.',
    icon: '👑',
    accentColor: '#98f6ff',
    rewardLabel: 'Unlocks Blizzard Obsidian Frame',
    rewardFrame: 'blizzard_obsidian',
    goalValue: 6000,
    getProgress: (s) => s.bestScore,
  },
  {
    id: 'combo_5',
    title: 'Frost Streak Master',
    description: 'Reach a x5 combo multiplier in any round.',
    icon: '⚡',
    accentColor: '#ffd44d',
    rewardLabel: 'Unlocks Starlight Antlers Hat',
    rewardAvatarHat: 'reindeer_antlers',
    goalValue: 5,
    getProgress: (s) => s.bestCombo,
  },
  {
    id: 'golden_bells_3',
    title: 'Golden Bell Ringer',
    description: 'Hit 3 fast-moving Golden Bells across matches.',
    icon: '🔔',
    accentColor: '#ffd44d',
    rewardLabel: 'Unlocks Golden Bell Core Skin',
    rewardSkin: 'golden_bell_core',
    goalValue: 3,
    getProgress: (s) => s.lifetimeGoldenBells,
  },
  {
    id: 'frost_clock_use',
    title: 'Chrono Glaciologist',
    description: 'Activate a Frost Clock time-freeze power-up.',
    icon: '⏱',
    accentColor: '#8ef8ff',
    rewardLabel: 'Unlocks Festive Knit Sweater',
    rewardAvatarCostume: 'festive_sweater',
    goalValue: 1,
    getProgress: (s) => s.lifetimeFrostClocks,
  },
  {
    id: 'blizzard_survivor',
    title: 'Storm Tamer',
    description: 'Weather a Blizzard Storm during gameplay.',
    icon: '🌌',
    accentColor: '#52ffba',
    rewardLabel: 'Unlocks Aurora Skin & Parka',
    rewardSkin: 'aurora_prism',
    rewardAvatarCostume: 'aurora_parka',
    goalValue: 1,
    getProgress: (s) => s.lifetimeBlizzardsSurvived,
  },
  {
    id: 'daily_first',
    title: 'Daily Challenger',
    description: 'Complete your first Daily Challenge run.',
    icon: '📅',
    accentColor: '#ffd95e',
    rewardLabel: 'Unlocks Gold Frame & Candy Cape',
    rewardFrame: 'frosted_gold',
    rewardAvatarCostume: 'candy_cane_cape',
    goalValue: 1,
    getProgress: (s) => s.lifetimeDailyCompleted,
  },
  {
    id: 'daily_ace',
    title: 'Daily Summit Ace',
    description: 'Score 2,500+ points in a Daily Challenge.',
    icon: '✦',
    accentColor: '#a76bff',
    rewardLabel: 'Unlocks Aurora Neon Frame',
    rewardFrame: 'aurora_neon',
    goalValue: 2500,
    getProgress: (s) => s.bestDailyScore,
  },
];

export const ACHIEVEMENT_MAP = new Map<AchievementId, AchievementDef>(
  ACHIEVEMENTS.map((a) => [a.id, a]),
);

export const SNOWBALL_SKIN_MAP = new Map<SnowballSkinId, SnowballSkinDef>(
  SNOWBALL_SKINS.map((s) => [s.id, s]),
);

export const HUD_FRAME_MAP = new Map<HudFrameId, HudFrameDef>(
  HUD_FRAMES.map((f) => [f.id, f]),
);

export function isSkinUnlocked(skinId: SnowballSkinId, save: SaveData): boolean {
  const def = SNOWBALL_SKIN_MAP.get(skinId);
  if (!def) return false;
  if (!def.requiredAchievement) return true;
  return save.unlockedAchievements.includes(def.requiredAchievement);
}

export function isHudFrameUnlocked(frameId: HudFrameId, save: SaveData): boolean {
  const def = HUD_FRAME_MAP.get(frameId);
  if (!def) return false;
  if (!def.requiredAchievement) return true;
  return save.unlockedAchievements.includes(def.requiredAchievement);
}

/** Evaluates all achievements against the current SaveData and returns any newly earned definitions */
export function evaluateNewAchievements(save: SaveData): AchievementDef[] {
  const unlockedSet = new Set(save.unlockedAchievements);
  const newlyUnlocked: AchievementDef[] = [];
  for (const def of ACHIEVEMENTS) {
    if (unlockedSet.has(def.id)) continue;
    if (def.getProgress(save) >= def.goalValue) {
      newlyUnlocked.push(def);
    }
  }
  return newlyUnlocked;
}
