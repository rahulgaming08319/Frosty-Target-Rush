export type GameScreen = 'title' | 'playing' | 'gameover';

export type GameMode = 'campaign' | 'daily' | 'endless';

export type DailyMutatorId =
  | 'high_wind'
  | 'rapid_bells'
  | 'dense_pillars'
  | 'low_gravity'
  | 'double_powerups'
  | 'blizzard_rush';

export interface DailyMutatorDef {
  id: DailyMutatorId;
  name: string;
  shortTag: string;
  description: string;
  accentColor: string;
}

export interface DailyChallengeConfig {
  dateKey: string;
  seed: number;
  seedCode: string;
  mutators: DailyMutatorDef[];
  levelConfig: LevelConfig;
}

export interface DailyLeaderboardEntry {
  rank: number;
  name: string;
  score: number;
  isPlayer: boolean;
}

export type TargetKind = 'bullseye' | 'snowman' | 'ice_ring' | 'golden_bell';

export type PowerUpKind = 'explosive_ice' | 'multi_split' | 'frost_clock' | 'ice_shield';

export interface ActivePowerUpState {
  kind: PowerUpKind | null;
  shotsLeft: number;
}

export interface WindTelemetry {
  /** Normalized horizontal wind: -1 (left) .. 0 (calm) .. +1 (right) */
  value: number;
  label: string;
}

export interface RivalEntry {
  id: string;
  name: string;
  score: number;
  color: string;
  isPlayer?: boolean;
}

export interface FriendToastEvent {
  text: string;
  subtext?: string;
  accentColor: string;
  badge: string;
}

export interface ZoneTheme {
  id: string;
  name: string;
  levelStart: number;
  levelEnd: number;
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  auroraStrength: number;
}

export interface DailyGhostState {
  id: string;
  name: string;
  color: string;
  score: number;
  progress: number;
  overtaken: boolean;
}

export interface YetiBossState {
  active: boolean;
  hp: number;
  maxHp: number;
  defeated: boolean;
  throwing: boolean;
  incomingSnowballs: number;
  level: number;
}

export interface AuroraGuardianState {
  active: boolean;
  hp: number;
  maxHp: number;
  defeated: boolean;
  defeatedCount: number;
  ringDeflects: number;
  weakPointHits: number;
}

export interface AuroraCrystalChallengeState {
  active: boolean;
  waveNumber: number;
  shattered: number;
  targetCount: number;
  timeRemaining: number;
  duration: number;
  completedCount: number;
}

export interface LevelConfig {
  level: number;
  name: string;
  zone: ZoneTheme;
  isBossLevel?: boolean;
  durationSec: number;
  targetScore: number;
  star2Score: number;
  star3Score: number;
  targetSpeedMult: number;
  targetScaleMult: number;
  maxWind: number;
  armoredChance: number;
  coverCount: number;
  movingCover: boolean;
  maxConcurrentTargets: number;
  spawnIntervalSec: number;
  powerUpIntervalSec: number;
  targetWeights: Record<TargetKind, number>;
}

export type SnowballSkinId =
  | 'classic_frost'
  | 'crystal_ice'
  | 'golden_bell_core'
  | 'aurora_prism';

export type HudFrameId =
  | 'standard_cyan'
  | 'frosted_gold'
  | 'aurora_neon'
  | 'blizzard_obsidian';

export type AvatarHatId =
  | 'elf_hat'
  | 'santa_beanie'
  | 'reindeer_antlers'
  | 'aurora_crown';

export type AvatarCostumeId =
  | 'gingerbread_scarf'
  | 'festive_sweater'
  | 'candy_cane_cape'
  | 'aurora_parka';

export type PolaroidFrameId =
  | 'classic_polaroid'
  | 'aurora_holo'
  | 'festive_holly';

export type PhotoStickerKind =
  | 'avatar'
  | 'snowflake'
  | 'elf_hat'
  | 'candy_cane'
  | 'golden_bell'
  | 'yeti'
  | 'combo_badge';

export type AchievementId =
  | 'high_score_1500'
  | 'high_score_3500'
  | 'high_score_6000'
  | 'combo_5'
  | 'golden_bells_3'
  | 'frost_clock_use'
  | 'blizzard_survivor'
  | 'daily_first'
  | 'daily_ace';

export interface SnowballSkinDef {
  id: SnowballSkinId;
  name: string;
  description: string;
  trailLabel: string;
  previewPrimary: string;
  previewSecondary: string;
  previewGlow: string;
  requiredAchievement: AchievementId | null;
}

export interface HudFrameDef {
  id: HudFrameId;
  name: string;
  description: string;
  accentPrimary: string;
  accentSecondary: string;
  bgTint: string;
  requiredAchievement: AchievementId | null;
}

export interface AvatarHatDef {
  id: AvatarHatId;
  name: string;
  description: string;
  badgeTag: string;
  accentColor: string;
  requiredAchievement: AchievementId | null;
}

export interface AvatarCostumeDef {
  id: AvatarCostumeId;
  name: string;
  description: string;
  badgeTag: string;
  accentColor: string;
  gloveHex: number;
  cuffHex: number;
  requiredAchievement: AchievementId | null;
}

export interface AchievementDef {
  id: AchievementId;
  title: string;
  description: string;
  icon: string;
  accentColor: string;
  rewardLabel: string;
  rewardSkin?: SnowballSkinId;
  rewardFrame?: HudFrameId;
  rewardAvatarHat?: AvatarHatId;
  rewardAvatarCostume?: AvatarCostumeId;
  goalValue: number;
  getProgress: (save: SaveData) => number;
}

export type CompanionState = 'hidden' | 'idle' | 'perked' | 'celebrate';

export interface SaveData {
  schemaVersion: number;
  bestScore: number;
  bestCombo: number;
  totalHits: number;
  muted: boolean;
  unlockedLevel: number;
  currentLevel: number;
  levelStars: Record<number, number>;
  levelBestScores: Record<number, number>;
  dailyBestScores: Record<string, number>;
  unlockedAchievements: AchievementId[];
  equippedSkin: SnowballSkinId;
  equippedHudFrame: HudFrameId;
  equippedAvatarHat: AvatarHatId;
  equippedAvatarCostume: AvatarCostumeId;
  companionEnabled: boolean;
  lifetimeGoldenBells: number;
  lifetimeFrostClocks: number;
  lifetimeBlizzardsSurvived: number;
  lifetimeDailyCompleted: number;
  bestDailyScore: number;
  bestEndlessScore: number;
  bestEndlessSurvivalSec: number;
}

export interface GamePublicState {
  screen: GameScreen;
  mode: GameMode;
  dailyDateKey: string;
  dailySeedCode: string;
  dailyMutators: DailyMutatorId[];
  dailyBestScore: number;
  dailyNewBest: boolean;
  survivalTime: number;
  endlessWave: number;
  endlessSpeedMult: number;
  endlessStormCount: number;
  nextEndlessStormIn: number;
  bestEndlessScore: number;
  bestEndlessSurvivalSec: number;
  endlessNewBest: boolean;
  level: number;
  totalLevels: number;
  unlockedLevel: number;
  zoneName: string;
  targetScore: number;
  levelCleared: boolean;
  starsEarned: number;
  score: number;
  bestScore: number;
  lives: number;
  timeLeft: number;
  frostClockRemaining: number;
  frostClockActive: boolean;
  iceShieldRemaining: number;
  iceShieldActive: boolean;
  iceShieldDeflections: number;
  cameraTrauma: number;
  blizzardActive: boolean;
  blizzardRemaining: number;
  stormIntensity: number;
  avalancheFreezeIntensity: number;
  auroraActive: boolean;
  auroraNightMode: boolean;
  playerChilled: boolean;
  playerChillRemaining: number;
  companionEnabled: boolean;
  companionState: CompanionState;
  companionAssists: number;
  companionLevel: number;
  companionXp: number;
  companionNextLevelXp: number;
  companionBonusMult: number;
  windAudioIntensity: number;
  windAudioPan: number;
  frostBreathActive: boolean;
  frostBreathTier: number;
  frostBreathParticles: number;
  frostBreathExhales: number;
  pointMultiplier: number;
  combo: number;
  maxCombo: number;
  streak: number;
  hits: number;
  shots: number;
  bullseyes: number;
  goldenBellsHit: number;
  accuracy: number;
  activeTargets: number;
  activePowerUpOrbs: number;
  activeObstacles: number;
  activeRollingSnowballs: number;
  activeFallingIcicles: number;
  activeVolatileCrystals: number;
  powerUp: ActivePowerUpState;
  wind: WindTelemetry;
  lockedTarget: string | null;
  equippedSkin: SnowballSkinId;
  equippedHudFrame: HudFrameId;
  equippedAvatarHat: AvatarHatId;
  equippedAvatarCostume: AvatarCostumeId;
  photoModeOpen: boolean;
  unlockedAchievements: AchievementId[];
  player: {
    aimX: number;
    aimY: number;
    muted: boolean;
  };
  rivals: RivalEntry[];
  dailyGhosts: DailyGhostState[];
  yetiBoss: YetiBossState;
  auroraGuardian: AuroraGuardianState;
  auroraCrystalChallenge: AuroraCrystalChallengeState;
}

export interface GameHandle {
  state: GamePublicState;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startRound(level?: number): void;
  startDailyChallenge(): void;
  startEndlessAvalanche(): void;
  endRound(): void;
  selectLevel(level: number): void;
  spawnPowerUp(kind?: PowerUpKind): void;
  activateIceShield(duration?: number): void;
  spawnGoldenBell(): void;
  triggerBlizzard(): void;
  spawnYetiBoss(): void;
  spawnAuroraGuardian(): void;
  startAuroraCrystalChallenge(): void;
  triggerYetiBoulderThrow(): void;
  spawnRollingSnowball(): void;
  spawnFallingIcicle(): void;
  spawnVolatileCrystal(nearPlayer?: boolean): void;
  triggerFrostBreathExhale(): void;
  setCompanionEnabled(enabled: boolean): void;
  triggerCompanionAssist(): void;
  addCompanionXp(amount: number): void;
  setCombo(combo: number): void;
  equipSkin(skin: SnowballSkinId): void;
  equipHudFrame(frame: HudFrameId): void;
  equipAvatarHat(hat: AvatarHatId): void;
  equipAvatarCostume(costume: AvatarCostumeId): void;
  unlockAchievement(id: AchievementId): void;
  openArmory(): void;
  closeArmory(): void;
  openPhotoMode(): void;
  closePhotoMode(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
  }
}
