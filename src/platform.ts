import {
  ACHIEVEMENT_MAP,
  HUD_FRAME_MAP,
  SNOWBALL_SKIN_MAP,
  evaluateNewAchievements,
  isHudFrameUnlocked,
  isSkinUnlocked,
} from './achievements';
import {
  AVATAR_COSTUME_MAP,
  AVATAR_HAT_MAP,
  isAvatarCostumeUnlocked,
  isAvatarHatUnlocked,
} from './avatar';
import { TOTAL_LEVELS } from './levels';
import {
  AchievementDef,
  AchievementId,
  AvatarCostumeId,
  AvatarHatId,
  HudFrameId,
  SaveData,
  SnowballSkinId,
} from './types';
import { ytPlayables } from './ytPlayables';

const SAVE_KEY = 'frosty_target_rush_save_v1';
const HIGH_SCORE_KEY = 'high_score';
const ACHIEVEMENTS_LOCAL_KEY = 'frosty_achievements_v1';

const DEFAULT_SAVE: SaveData = {
  schemaVersion: 5,
  bestScore: 0,
  bestCombo: 1,
  totalHits: 0,
  muted: false,
  unlockedLevel: 1,
  currentLevel: 1,
  levelStars: {},
  levelBestScores: {},
  dailyBestScores: {},
  unlockedAchievements: [],
  equippedSkin: 'classic_frost',
  equippedHudFrame: 'standard_cyan',
  equippedAvatarHat: 'elf_hat',
  equippedAvatarCostume: 'gingerbread_scarf',
  companionEnabled: true,
  lifetimeGoldenBells: 0,
  lifetimeFrostClocks: 0,
  lifetimeBlizzardsSurvived: 0,
  lifetimeDailyCompleted: 0,
  bestDailyScore: 0,
  bestEndlessScore: 0,
  bestEndlessSurvivalSec: 0,
};

const DAILY_LOCAL_PREFIX = 'frosty_daily_best_';

const memoryFallback = new Map<string, unknown>();

function safeLocalGet(key: string): unknown {
  try {
    const raw = window.localStorage?.getItem(key);
    if (raw != null) return JSON.parse(raw);
  } catch {
    // Sandboxed iframe — use memory fallback
  }
  return memoryFallback.get(key) ?? null;
}

function safeLocalSet(key: string, value: unknown): void {
  memoryFallback.set(key, value);
  try {
    window.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Sandboxed iframe — ignore
  }
}

function sanitizeNumberRecord(input: unknown, maxVal: number): Record<number, number> {
  const out: Record<number, number> = {};
  if (!input || typeof input !== 'object') return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const lvl = Number(k);
    const val = Number(v);
    if (Number.isInteger(lvl) && lvl >= 1 && lvl <= TOTAL_LEVELS && Number.isFinite(val) && val > 0) {
      out[lvl] = Math.min(maxVal, Math.floor(val));
    }
  }
  return out;
}

function sanitizeDailyRecord(input: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!input || typeof input !== 'object') return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const val = Number(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(val) && val > 0) {
      out[k] = Math.min(9999999, Math.floor(val));
    }
  }
  return out;
}

function sanitizeAchievements(input: unknown): AchievementId[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<AchievementId>();
  for (const item of input) {
    if (typeof item === 'string' && ACHIEVEMENT_MAP.has(item as AchievementId)) {
      seen.add(item as AchievementId);
    }
  }
  return Array.from(seen);
}

function sanitizeSkin(input: unknown): SnowballSkinId {
  if (typeof input === 'string' && SNOWBALL_SKIN_MAP.has(input as SnowballSkinId)) {
    return input as SnowballSkinId;
  }
  return 'classic_frost';
}

function sanitizeHudFrame(input: unknown): HudFrameId {
  if (typeof input === 'string' && HUD_FRAME_MAP.has(input as HudFrameId)) {
    return input as HudFrameId;
  }
  return 'standard_cyan';
}

function sanitizeAvatarHat(input: unknown): AvatarHatId {
  if (typeof input === 'string' && AVATAR_HAT_MAP.has(input as AvatarHatId)) {
    return input as AvatarHatId;
  }
  return 'elf_hat';
}

function sanitizeAvatarCostume(input: unknown): AvatarCostumeId {
  if (typeof input === 'string' && AVATAR_COSTUME_MAP.has(input as AvatarCostumeId)) {
    return input as AvatarCostumeId;
  }
  return 'gingerbread_scarf';
}

export class PlatformAdapter {
  private save: SaveData = {
    ...DEFAULT_SAVE,
    levelStars: {},
    levelBestScores: {},
    dailyBestScores: {},
    unlockedAchievements: [],
  };
  private lastSentBestScore = -1;
  private hasHydrated = false;
  private hasDirtySave = false;
  private saveInFlight = false;
  private saveQueued = false;

  getSave(): SaveData {
    return {
      ...this.save,
      levelStars: { ...this.save.levelStars },
      levelBestScores: { ...this.save.levelBestScores },
      dailyBestScores: { ...this.save.dailyBestScores },
      unlockedAchievements: [...this.save.unlockedAchievements],
    };
  }

  getTotalStars(): number {
    return Object.values(this.save.levelStars).reduce((sum, s) => sum + s, 0);
  }

  getDailyBestScore(dateKey: string): number {
    const fromSave = this.save.dailyBestScores[dateKey] ?? 0;
    const fromLocalRaw = safeLocalGet(`${DAILY_LOCAL_PREFIX}${dateKey}`);
    const fromLocal = Number.isFinite(fromLocalRaw) ? Math.max(0, Math.floor(Number(fromLocalRaw))) : 0;
    return Math.max(fromSave, fromLocal);
  }

  async hydrate(): Promise<SaveData> {
    let raw: unknown = null;
    let legacyHigh: unknown = null;

    if (ytPlayables.isInPlayablesEnv()) {
      const ytRaw = await ytPlayables.loadData();
      if (ytRaw) {
        try {
          raw = JSON.parse(ytRaw);
        } catch {
          raw = null;
        }
      }
      if (!raw) {
        raw = safeLocalGet(SAVE_KEY);
        legacyHigh = safeLocalGet(HIGH_SCORE_KEY);
      }
    } else {
      raw = safeLocalGet(SAVE_KEY);
      legacyHigh = safeLocalGet(HIGH_SCORE_KEY);
    }

    const localAchRaw = safeLocalGet(ACHIEVEMENTS_LOCAL_KEY);
    const localAchObj =
      localAchRaw && typeof localAchRaw === 'object' ? (localAchRaw as Record<string, unknown>) : {};

    const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const bestFromObj = Number.isFinite(obj.bestScore) ? Number(obj.bestScore) : 0;
    const bestFromLegacy = Number.isFinite(legacyHigh) ? Number(legacyHigh) : 0;

    const unlockedRaw = Number.isFinite(obj.unlockedLevel) ? Math.floor(Number(obj.unlockedLevel)) : 1;
    const unlockedLevel = Math.max(1, Math.min(TOTAL_LEVELS, unlockedRaw));
    const currentRaw = Number.isFinite(obj.currentLevel) ? Math.floor(Number(obj.currentLevel)) : unlockedLevel;
    const currentLevel = Math.max(1, Math.min(unlockedLevel, currentRaw));

    const dailyBestScores = sanitizeDailyRecord(obj.dailyBestScores);
    const maxDailyFromMap = Object.values(dailyBestScores).reduce((m, v) => Math.max(m, v), 0);
    const dailyCountFromMap = Object.keys(dailyBestScores).length;

    const mergedAch = Array.from(
      new Set<AchievementId>([
        ...sanitizeAchievements(obj.unlockedAchievements),
        ...sanitizeAchievements(localAchObj.unlockedAchievements),
      ]),
    );

    const hydrated: SaveData = {
      schemaVersion: 5,
      bestScore: Math.max(0, Math.floor(Math.max(bestFromObj, bestFromLegacy))),
      bestCombo: Number.isFinite(obj.bestCombo) ? Math.max(1, Math.floor(Number(obj.bestCombo))) : 1,
      totalHits: Number.isFinite(obj.totalHits) ? Math.max(0, Math.floor(Number(obj.totalHits))) : 0,
      muted: typeof obj.muted === 'boolean' ? obj.muted : false,
      unlockedLevel,
      currentLevel,
      levelStars: sanitizeNumberRecord(obj.levelStars, 3),
      levelBestScores: sanitizeNumberRecord(obj.levelBestScores, 9999999),
      dailyBestScores,
      unlockedAchievements: mergedAch,
      equippedSkin: sanitizeSkin(obj.equippedSkin ?? localAchObj.equippedSkin),
      equippedHudFrame: sanitizeHudFrame(obj.equippedHudFrame ?? localAchObj.equippedHudFrame),
      equippedAvatarHat: sanitizeAvatarHat(obj.equippedAvatarHat ?? localAchObj.equippedAvatarHat),
      equippedAvatarCostume: sanitizeAvatarCostume(
        obj.equippedAvatarCostume ?? localAchObj.equippedAvatarCostume,
      ),
      companionEnabled:
        typeof obj.companionEnabled === 'boolean'
          ? obj.companionEnabled
          : typeof localAchObj.companionEnabled === 'boolean'
            ? localAchObj.companionEnabled
            : true,
      lifetimeGoldenBells: Math.max(
        Number.isFinite(obj.lifetimeGoldenBells) ? Math.floor(Number(obj.lifetimeGoldenBells)) : 0,
        Number.isFinite(localAchObj.lifetimeGoldenBells) ? Math.floor(Number(localAchObj.lifetimeGoldenBells)) : 0,
      ),
      lifetimeFrostClocks: Math.max(
        Number.isFinite(obj.lifetimeFrostClocks) ? Math.floor(Number(obj.lifetimeFrostClocks)) : 0,
        Number.isFinite(localAchObj.lifetimeFrostClocks) ? Math.floor(Number(localAchObj.lifetimeFrostClocks)) : 0,
      ),
      lifetimeBlizzardsSurvived: Math.max(
        Number.isFinite(obj.lifetimeBlizzardsSurvived) ? Math.floor(Number(obj.lifetimeBlizzardsSurvived)) : 0,
        Number.isFinite(localAchObj.lifetimeBlizzardsSurvived)
          ? Math.floor(Number(localAchObj.lifetimeBlizzardsSurvived))
          : 0,
      ),
      lifetimeDailyCompleted: Math.max(
        dailyCountFromMap,
        Number.isFinite(obj.lifetimeDailyCompleted) ? Math.floor(Number(obj.lifetimeDailyCompleted)) : 0,
        Number.isFinite(localAchObj.lifetimeDailyCompleted)
          ? Math.floor(Number(localAchObj.lifetimeDailyCompleted))
          : 0,
      ),
      bestDailyScore: Math.max(
        maxDailyFromMap,
        Number.isFinite(obj.bestDailyScore) ? Math.floor(Number(obj.bestDailyScore)) : 0,
        Number.isFinite(localAchObj.bestDailyScore) ? Math.floor(Number(localAchObj.bestDailyScore)) : 0,
      ),
      bestEndlessScore: Math.max(
        Number.isFinite(obj.bestEndlessScore) ? Math.floor(Number(obj.bestEndlessScore)) : 0,
        Number.isFinite(localAchObj.bestEndlessScore) ? Math.floor(Number(localAchObj.bestEndlessScore)) : 0,
      ),
      bestEndlessSurvivalSec: Math.max(
        Number.isFinite(obj.bestEndlessSurvivalSec) ? Math.floor(Number(obj.bestEndlessSurvivalSec)) : 0,
        Number.isFinite(localAchObj.bestEndlessSurvivalSec)
          ? Math.floor(Number(localAchObj.bestEndlessSurvivalSec))
          : 0,
      ),
    };

    // Retroactively grant any badges already earned by previous lifetime stats
    const retro = evaluateNewAchievements(hydrated);
    if (retro.length > 0) {
      hydrated.unlockedAchievements = Array.from(
        new Set<AchievementId>([...hydrated.unlockedAchievements, ...retro.map((a) => a.id)]),
      );
    }

    // Ensure equipped cosmetics are actually unlocked
    if (!isSkinUnlocked(hydrated.equippedSkin, hydrated)) {
      hydrated.equippedSkin = 'classic_frost';
    }
    if (!isHudFrameUnlocked(hydrated.equippedHudFrame, hydrated)) {
      hydrated.equippedHudFrame = 'standard_cyan';
    }
    if (!isAvatarHatUnlocked(hydrated.equippedAvatarHat, hydrated)) {
      hydrated.equippedAvatarHat = 'elf_hat';
    }
    if (!isAvatarCostumeUnlocked(hydrated.equippedAvatarCostume, hydrated)) {
      hydrated.equippedAvatarCostume = 'gingerbread_scarf';
    }

    this.save = hydrated;
    this.hasHydrated = true;
    if (this.saveQueued || this.hasDirtySave) {
      this.writeSaveToBackend(false);
    }
    if (this.save.bestScore > 0) {
      this.syncBestScoreToYouTube(this.save.bestScore);
    }
    return this.getSave();
  }

  /**
   * Sends the player's best score to YouTube Playables if it improved since last send.
   */
  syncBestScoreToYouTube(score = this.save.bestScore): void {
    const floored = Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0;
    if (floored <= 0 || floored <= this.lastSentBestScore) return;
    this.lastSentBestScore = floored;
    void ytPlayables.sendScore(floored);
  }

  /**
   * Immediately flushes the current save payload to YouTube Playables cloud storage (e.g., onPause).
   */
  flushSave(): void {
    if (!this.hasDirtySave && !this.saveQueued) return;
    this.writeSaveToBackend(true);
  }

  private writeSaveToBackend(force = false): void {
    if (ytPlayables.isInPlayablesEnv()) {
      // YouTube Playables certification requires loadData() to complete before saveData()
      if (!this.hasHydrated) {
        this.saveQueued = true;
        return;
      }
      if (this.saveInFlight && !force) {
        this.saveQueued = true;
        return;
      }
      this.hasDirtySave = false;
      this.saveQueued = false;
      this.saveInFlight = true;
      let serialized = '';
      try {
        serialized = JSON.stringify(this.save);
      } catch {
        this.saveInFlight = false;
        return;
      }
      void ytPlayables.saveData(serialized).finally(() => {
        this.saveInFlight = false;
        if (this.saveQueued) {
          this.saveQueued = false;
          this.writeSaveToBackend(false);
        }
      });
      return;
    }

    this.hasDirtySave = false;
    safeLocalSet(SAVE_KEY, this.save);
    safeLocalSet(HIGH_SCORE_KEY, this.save.bestScore);
  }

  /** Updates lifetime counters/highs and unlocks any newly satisfied achievements */
  checkAndUnlockAchievements(patch?: Partial<SaveData>): AchievementDef[] {
    if (patch) {
      this.persist(patch);
    }
    const newlyEarned = evaluateNewAchievements(this.save);
    if (newlyEarned.length > 0) {
      const merged = Array.from(
        new Set<AchievementId>([
          ...this.save.unlockedAchievements,
          ...newlyEarned.map((a) => a.id),
        ]),
      );
      this.persist({ unlockedAchievements: merged });
    }
    return newlyEarned;
  }

  /** Explicitly unlocks a specific achievement (useful for deterministic testing) */
  forceUnlockAchievement(id: AchievementId): AchievementDef | null {
    const def = ACHIEVEMENT_MAP.get(id);
    if (!def) return null;
    if (!this.save.unlockedAchievements.includes(id)) {
      this.persist({
        unlockedAchievements: [...this.save.unlockedAchievements, id],
      });
    }
    return def;
  }

  equipSkin(skin: SnowballSkinId): boolean {
    if (!isSkinUnlocked(skin, this.save)) return false;
    this.persist({ equippedSkin: skin });
    return true;
  }

  equipHudFrame(frame: HudFrameId): boolean {
    if (!isHudFrameUnlocked(frame, this.save)) return false;
    this.persist({ equippedHudFrame: frame });
    return true;
  }

  equipAvatarHat(hat: AvatarHatId): boolean {
    if (!isAvatarHatUnlocked(hat, this.save)) return false;
    this.persist({ equippedAvatarHat: hat });
    return true;
  }

  equipAvatarCostume(costume: AvatarCostumeId): boolean {
    if (!isAvatarCostumeUnlocked(costume, this.save)) return false;
    this.persist({ equippedAvatarCostume: costume });
    return true;
  }

  setCompanionEnabled(enabled: boolean): void {
    this.persist({ companionEnabled: Boolean(enabled) });
  }

  recordLevelResult(level: number, score: number, maxCombo: number, hits: number, stars: number, cleared: boolean): SaveData {
    const prevStars = this.save.levelStars[level] ?? 0;
    const prevBest = this.save.levelBestScores[level] ?? 0;

    const nextStars = { ...this.save.levelStars };
    if (stars > prevStars) nextStars[level] = stars;

    const nextLevelBest = { ...this.save.levelBestScores };
    if (score > prevBest) nextLevelBest[level] = Math.floor(score);

    const nextUnlocked = cleared
      ? Math.min(TOTAL_LEVELS, Math.max(this.save.unlockedLevel, level + 1))
      : this.save.unlockedLevel;

    const nextCurrent = cleared ? Math.min(TOTAL_LEVELS, level + 1) : level;

    this.persist({
      bestScore: Math.max(this.save.bestScore, Math.floor(score)),
      bestCombo: Math.max(this.save.bestCombo, Math.floor(maxCombo)),
      totalHits: this.save.totalHits + Math.max(0, Math.floor(hits)),
      unlockedLevel: nextUnlocked,
      currentLevel: nextCurrent,
      levelStars: nextStars,
      levelBestScores: nextLevelBest,
    });
    return this.getSave();
  }

  recordDailyResult(
    dateKey: string,
    score: number,
    maxCombo: number,
    hits: number,
  ): { save: SaveData; isNewBest: boolean; dailyBest: number } {
    const floored = Math.max(0, Math.floor(score));
    const prevBest = this.getDailyBestScore(dateKey);
    const isNewBest = floored > prevBest;
    const dailyBest = Math.max(prevBest, floored);

    const nextDaily = { ...this.save.dailyBestScores };
    if (dailyBest > 0) {
      nextDaily[dateKey] = dailyBest;
      // Keep only the most recent 14 daily keys so save stays lean
      const keys = Object.keys(nextDaily).sort();
      while (keys.length > 14) {
        const oldest = keys.shift();
        if (oldest) delete nextDaily[oldest];
      }
    }

    safeLocalSet(`${DAILY_LOCAL_PREFIX}${dateKey}`, dailyBest);

    this.persist({
      bestScore: Math.max(this.save.bestScore, floored),
      bestCombo: Math.max(this.save.bestCombo, Math.floor(maxCombo)),
      totalHits: this.save.totalHits + Math.max(0, Math.floor(hits)),
      dailyBestScores: nextDaily,
      lifetimeDailyCompleted: this.save.lifetimeDailyCompleted + 1,
      bestDailyScore: Math.max(this.save.bestDailyScore, floored),
    });

    return { save: this.getSave(), isNewBest, dailyBest };
  }

  recordEndlessResult(
    score: number,
    survivalSec: number,
    maxCombo: number,
    hits: number,
  ): {
    save: SaveData;
    isNewBest: boolean;
    bestEndlessScore: number;
    bestEndlessSurvivalSec: number;
  } {
    const floored = Math.max(0, Math.floor(score));
    const surv = Math.max(0, Math.floor(survivalSec));
    const isNewBest = floored > this.save.bestEndlessScore;
    const bestEndlessScore = Math.max(this.save.bestEndlessScore, floored);
    const bestEndlessSurvivalSec = Math.max(this.save.bestEndlessSurvivalSec, surv);

    this.persist({
      bestScore: Math.max(this.save.bestScore, floored),
      bestCombo: Math.max(this.save.bestCombo, Math.floor(maxCombo)),
      totalHits: this.save.totalHits + Math.max(0, Math.floor(hits)),
      bestEndlessScore,
      bestEndlessSurvivalSec,
    });

    return {
      save: this.getSave(),
      isNewBest,
      bestEndlessScore,
      bestEndlessSurvivalSec,
    };
  }

  persist(patch: Partial<SaveData>): void {
    this.save = {
      ...this.save,
      ...patch,
      schemaVersion: 5,
      bestScore: Math.max(this.save.bestScore, Math.floor(patch.bestScore ?? 0)),
      bestCombo: Math.max(this.save.bestCombo, Math.floor(patch.bestCombo ?? 1)),
      unlockedLevel: Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(patch.unlockedLevel ?? this.save.unlockedLevel))),
      currentLevel: Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(patch.currentLevel ?? this.save.currentLevel))),
      levelStars: patch.levelStars ? { ...patch.levelStars } : this.save.levelStars,
      levelBestScores: patch.levelBestScores ? { ...patch.levelBestScores } : this.save.levelBestScores,
      dailyBestScores: patch.dailyBestScores ? { ...patch.dailyBestScores } : this.save.dailyBestScores,
      unlockedAchievements: patch.unlockedAchievements
        ? [...patch.unlockedAchievements]
        : this.save.unlockedAchievements,
      equippedSkin: patch.equippedSkin ?? this.save.equippedSkin,
      equippedHudFrame: patch.equippedHudFrame ?? this.save.equippedHudFrame,
      equippedAvatarHat: patch.equippedAvatarHat ?? this.save.equippedAvatarHat,
      equippedAvatarCostume: patch.equippedAvatarCostume ?? this.save.equippedAvatarCostume,
      companionEnabled:
        typeof patch.companionEnabled === 'boolean'
          ? patch.companionEnabled
          : this.save.companionEnabled,
      lifetimeGoldenBells: Math.max(
        this.save.lifetimeGoldenBells,
        Math.floor(patch.lifetimeGoldenBells ?? this.save.lifetimeGoldenBells),
      ),
      lifetimeFrostClocks: Math.max(
        this.save.lifetimeFrostClocks,
        Math.floor(patch.lifetimeFrostClocks ?? this.save.lifetimeFrostClocks),
      ),
      lifetimeBlizzardsSurvived: Math.max(
        this.save.lifetimeBlizzardsSurvived,
        Math.floor(patch.lifetimeBlizzardsSurvived ?? this.save.lifetimeBlizzardsSurvived),
      ),
      lifetimeDailyCompleted: Math.max(
        this.save.lifetimeDailyCompleted,
        Math.floor(patch.lifetimeDailyCompleted ?? this.save.lifetimeDailyCompleted),
      ),
      bestDailyScore: Math.max(
        this.save.bestDailyScore,
        Math.floor(patch.bestDailyScore ?? this.save.bestDailyScore),
      ),
      bestEndlessScore: Math.max(
        this.save.bestEndlessScore,
        Math.floor(patch.bestEndlessScore ?? this.save.bestEndlessScore),
      ),
      bestEndlessSurvivalSec: Math.max(
        this.save.bestEndlessSurvivalSec,
        Math.floor(patch.bestEndlessSurvivalSec ?? this.save.bestEndlessSurvivalSec),
      ),
    };

    // Mirror achievements & cosmetics locally when outside YouTube Playables for instant resilience
    if (!ytPlayables.isInPlayablesEnv()) {
      safeLocalSet(ACHIEVEMENTS_LOCAL_KEY, {
        unlockedAchievements: this.save.unlockedAchievements,
        equippedSkin: this.save.equippedSkin,
        equippedHudFrame: this.save.equippedHudFrame,
        equippedAvatarHat: this.save.equippedAvatarHat,
        equippedAvatarCostume: this.save.equippedAvatarCostume,
        companionEnabled: this.save.companionEnabled,
        lifetimeGoldenBells: this.save.lifetimeGoldenBells,
        lifetimeFrostClocks: this.save.lifetimeFrostClocks,
        lifetimeBlizzardsSurvived: this.save.lifetimeBlizzardsSurvived,
        lifetimeDailyCompleted: this.save.lifetimeDailyCompleted,
        bestDailyScore: this.save.bestDailyScore,
        bestEndlessScore: this.save.bestEndlessScore,
        bestEndlessSurvivalSec: this.save.bestEndlessSurvivalSec,
      });
    }

    this.hasDirtySave = true;
    this.writeSaveToBackend(false);

    if (this.save.bestScore > this.lastSentBestScore && this.save.bestScore > 0) {
      this.syncBestScoreToYouTube(this.save.bestScore);
    }
  }

  registerAutoSave(_getSnapshot: () => SaveData): () => void {
    return () => {};
  }
}

export const platform = new PlatformAdapter();
