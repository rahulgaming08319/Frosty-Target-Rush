import * as THREE from 'three';
import { AudioController } from './audio';
import {
  DailyGhostProfile,
  buildDailyGhostRivals,
  evaluateGhostScoreAtTime,
  getDailyChallengeConfig,
} from './daily';
import { TOTAL_LEVELS, getEndlessAvalancheConfig, getLevelConfig } from './levels';
import { platform } from './platform';
import { RivalManager } from './rivals';
import { DEPTH_LANES_3D, TARGET_3D_SPECS, Target3DSpec, comboMultiplierForStreak } from './targets';
import {
  AchievementId,
  ActivePowerUpState,
  AuroraCrystalChallengeState,
  AuroraGuardianState,
  AvatarCostumeId,
  AvatarHatId,
  DailyChallengeConfig,
  DailyGhostState,
  DailyMutatorId,
  GameHandle,
  GameMode,
  GamePublicState,
  GameScreen,
  HudFrameId,
  LevelConfig,
  PowerUpKind,
  RivalEntry,
  SaveData,
  SnowballSkinId,
  TargetKind,
  WindTelemetry,
  YetiBossState,
} from './types';
import { PhotoModeController } from './photomode';
import { GameUI, GhostLabelProjection } from './ui';
import { AuroraGuardianRig, WinterWorld3D, YetiBossRig } from './world3d';
import { REWARD_IDS, ytPlayables } from './ytPlayables';

interface ActiveTarget {
  id: number;
  kind: TargetKind;
  spec: Target3DSpec;
  group: THREE.Group;
  armorMesh: THREE.Mesh | null;
  auraGroup: THREE.Group | null;
  laneIdx: number;
  x: number;
  y: number;
  z: number;
  baseY: number;
  hoverOffset: number;
  scale: number;
  vx: number;
  phase: number;
  age: number;
  lifetime: number;
  trailTimer: number;
  hp: number;
  maxHp: number;
  spawnAnim: number; // 0..1 elastic pop-in spawn progress
  hitAnim: number; // >0 while shattering / spinning away
  hitSpinDir: number;
  wobble: number;  // >0 when armor cracked
  destroyed: boolean;
}

interface ActiveObstacle {
  group: THREE.Group;
  crystalMaterials: THREE.MeshStandardMaterial[];
  glowRing: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  moving: boolean;
  baseX: number;
  moveAmp: number;
  moveSpeed: number;
  phase: number;
  hitFlash: number;
}

interface ActivePowerUpOrb {
  kind: PowerUpKind;
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  baseY: number;
  vx: number;
  phase: number;
  age: number;
  lifetime: number;
  radius: number;
}

interface ActiveSnowball {
  mesh: THREE.Mesh;
  launchPos: THREE.Vector3;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
  maxAge: number;
  trailTimer: number;
  comboAtLaunch: number;
  frostAtLaunch: boolean;
  powerUp: PowerUpKind | null;
  fromMultiSplit: boolean;
  fromCompanion?: boolean;
  hitSomething: boolean;
}

interface ActiveDailyGhost {
  profile: DailyGhostProfile;
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  score: number;
  progress: number;
  overtaken: boolean;
  trailTimer: number;
}

interface ActiveYetiBoss {
  rig: YetiBossRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  hp: number;
  maxHp: number;
  hitRadius: number;
  centerOffsetY: number;
  walkPhase: number;
  state: 'lumber' | 'windup' | 'throw' | 'defeated';
  stateTimer: number;
  throwCooldown: number;
  hitFlash: number;
  stagger: number;
  defeatAnim: number;
}

interface ActiveGiantSnowball {
  group: THREE.Group;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  age: number;
  trailTimer: number;
}

interface ActiveRollingSnowball {
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  maxRadius: number;
  growthRate: number;
  rollAngle: number;
  age: number;
  trailTimer: number;
}

interface ActiveFallingIcicle {
  group: THREE.Group;
  glint: THREE.Mesh;
  shadowRing: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  groundY: number;
  vy: number;
  state: 'telegraph' | 'falling';
  telegraphTimer: number;
  telegraphDuration: number;
  isThreat: boolean;
  trailTimer: number;
  hitRadius: number;
}

interface ActiveVolatileCrystal {
  group: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
  shardsGroup: THREE.Group;
  x: number;
  y: number;
  z: number;
  baseY: number;
  radius: number;
  nearPlayer: boolean;
  phase: number;
  age: number;
  lifetime: number;
  detonated: boolean;
  isChallengeCrystal?: boolean;
}

interface ActiveAuroraGuardian {
  rig: AuroraGuardianRig;
  x: number;
  y: number;
  z: number;
  baseY: number;
  glidePhase: number;
  glideSpeed: number;
  hp: number;
  maxHp: number;
  coreHitRadius: number;
  state: 'active' | 'defeated';
  hitFlash: number;
  defeatAnim: number;
  trailTimer: number;
  chimeTimer: number;
}

// Fine-tuned ballistic snowball physics: crisp arc drop + satisfying wind drift on long throws
const GRAVITY = 16.2;
const WIND_ACCEL = 5.4;
const AIR_DRAG = 0.14;
const THROW_SPEED = 36.5;
const ZERO_RANGE = 16.5;
const THROW_COOLDOWN = 0.22;
const THROW_COOLDOWN_FROST = 0.065;
const THROW_COOLDOWN_CHILL_MULT = 2.15;
const CRYSTAL_CHILL_DURATION = 2.4;
const CRYSTAL_BLAST_RADIUS = 7.2;
const FROST_CLOCK_DURATION = 5.0;
const ICE_SHIELD_DURATION = 10.0;
const BLIZZARD_DURATION = 14.0;
const BLIZZARD_CAMPAIGN_MIN_LEVEL = 15;
const ENDLESS_STORM_INTERVAL = 60.0;
const ENDLESS_BLIZZARD_DURATION = 22.0;
const ENDLESS_MAX_LIVES = 3;
const ENDLESS_ESCAPES_PER_DAMAGE = 8;
const PIP_MAX_LEVEL = 5;
const PIP_XP_THRESHOLDS = [0, 120, 300, 560, 900];

export class FrostyTargetRush3D {
  private world: WinterWorld3D;
  private audio: AudioController;
  private ui: GameUI;
  private photoMode: PhotoModeController;
  private rivals = new RivalManager();

  private timer = new THREE.Timer();
  private rafId = 0;
  private elapsed = 0;
  private matchElapsed = 0;
  private paused = false;
  private systemPaused = false;
  private modalPaused = false;
  private adInFlight = false;
  private rewardedUsedThisRound = false;
  private roundsCompletedSinceAd = 0;
  private unsubscribeYtAudio: () => void = () => {};
  private unsubscribeYtPause: () => void = () => {};
  private unsubscribeYtResume: () => void = () => {};
  private visibilityListener: () => void = () => {};

  private screen: GameScreen = 'title';
  private mode: GameMode = 'campaign';
  private dailyCfg: DailyChallengeConfig = getDailyChallengeConfig();
  private dailyNewBest = false;
  private levelCfg: LevelConfig = getLevelConfig(1);
  private levelCleared = false;
  private starsEarned = 0;

  // Endless Avalanche survival mode state
  private survivalTime = 0;
  private endlessWave = 1;
  private endlessStormCount = 0;
  private nextEndlessStormSec = ENDLESS_STORM_INTERVAL;
  private nextEndlessYetiSec = 22;
  private nextEndlessBossIsAurora = true;
  private endlessLives = ENDLESS_MAX_LIVES;
  private endlessEscapedCount = 0;
  private endlessNewBest = false;
  private rollingSnowballTimer = 6.5;
  private fallingIcicleTimer = 5.0;
  private endlessIceShieldTimer = 13.5;

  // Aurora Spirit Guardian & Aurora Crystal Challenge state
  private auroraGuardian: ActiveAuroraGuardian | null = null;
  private auroraGuardianDefeatedCount = 0;
  private auroraGuardianRingDeflects = 0;
  private auroraGuardianWeakPointHits = 0;
  private auroraTrailChimeTimer = 5.5;
  private crystalChallengeActive = false;
  private crystalChallengeWaveNum = 0;
  private crystalChallengeTargetCount = 5;
  private crystalChallengeShattered = 0;
  private crystalChallengeDuration = 12.5;
  private crystalChallengeTimeLeft = 0;
  private crystalChallengeCompletedCount = 0;
  private crystalChallengeLastTickSec = 0;
  private nextCrystalChallengeSec = 42.0;

  // Snow crunch footstep stride & ambient stance-shift tracking
  private footstepAccum = 0;
  private ambientStepTimer = 3.0;
  private prevAimNdcX = 0;
  private prevAimNdcY = 0.04;

  private score = 0;
  private timeLeft = 45;
  private frostClockRemaining = 0;
  private iceShieldRemaining = 0;
  private iceShieldDeflections = 0;
  private playerChillRemaining = 0;
  private blizzardRemaining = 0;
  private blizzardTriggeredThisMatch = false;
  private streak = 0;
  private combo = 1;
  private maxCombo = 1;
  private hits = 0;
  private shots = 0;
  private bullseyes = 0;
  private goldenBellsHit = 0;

  private wind: WindTelemetry = { value: 0, label: 'CALM' };
  private windTarget = 0;
  private windChangeTimer = 4.0;
  private prevWindValue = 0;
  private windSpikeEnergy = 0;
  private stormGustTimer = 2.6;
  private rushWhistleCooldown = 0;

  private powerUp: ActivePowerUpState = { kind: null, shotsLeft: 0 };

  private targets: ActiveTarget[] = [];
  private obstacles: ActiveObstacle[] = [];
  private powerUpOrbs: ActivePowerUpOrb[] = [];
  private snowballs: ActiveSnowball[] = [];
  private dailyGhosts: ActiveDailyGhost[] = [];
  private yetiBoss: ActiveYetiBoss | null = null;
  private yetiBossSpawnedThisMatch = false;
  private yetiBossDefeatedThisMatch = false;
  private yetiSpawnDelay = 1.2;
  private yetiWindupParticleTimer = 0;
  private giantSnowballs: ActiveGiantSnowball[] = [];
  private rollingSnowballs: ActiveRollingSnowball[] = [];
  private fallingIcicles: ActiveFallingIcicle[] = [];
  private volatileCrystals: ActiveVolatileCrystal[] = [];
  private nextTargetId = 1;

  private spawnTimer = 0.6;
  private powerUpTimer = 8.0;
  private goldenBellTimer = 6.0;
  private volatileCrystalTimer = 5.5;
  private throwCooldown = 0;

  // Baby Frost Spirit companion streak-assist & Endless survival leveling state
  private companionEnabled = true;
  private companionLevel = 1;
  private companionXp = 0;
  private companionAssistCooldown = 4.2;
  private companionAssists = 0;
  private companionWasPerked = false;
  private companionNextIsToss = true;
  private avalancheFreezeIntensity = 0;

  // Aim coordinates in normalized device coords (-1..+1)
  private aimNdcX = 0;
  private aimNdcY = 0.04;
  private lockedTargetLabel: string | null = null;
  private lockedTargetAccent: 'cyan' | 'gold' | 'ice' | 'coral' = 'cyan';
  private keys = new Set<string>();
  private gamepadThrowWasDown = false;
  private isPointerHeld = false;
  private isTouchDragging = false;
  private hudSyncAccum = 0;

  private unsubscribeAutoSave: () => void = () => {};
  private handle: GameHandle;

  constructor(canvas: HTMLCanvasElement) {
    this.world = new WinterWorld3D(canvas);
    this.world.onAllModelsLoaded = () => {
      if (this.screen === 'title') {
        this.spawnDemoTargetsForTitle();
      }
    };
    this.audio = new AudioController(false);
    ytPlayables.installHealthHooks();
    if (!ytPlayables.isAudioEnabled()) {
      this.audio.setSystemMuted(true);
    }

    this.photoMode = new PhotoModeController({
      onCaptureCanvas: (forceAurora) => this.world.capturePhotoSnapshot(forceAurora),
      onRestoreAtmosphere: () => this.world.restorePhotoAtmosphere(),
      onPlayShutter: () => {
        this.audio.unlockAndStartBgm();
        this.audio.playPhotoShutter();
      },
      onPlayUiClick: () => {
        this.audio.unlockAndStartBgm();
        this.audio.play('sfx_ui', 0.5);
      },
      onOpenChange: (open) => {
        this.modalPaused = open;
        if (this.screen === 'playing') {
          this.audio.setGameplayMusicActive(!open);
        }
        this.syncPublicState();
      },
    });

    this.ui = new GameUI({
      onStartLevel: (lvl) => this.startRound(lvl),
      onStartDaily: () => this.startDailyChallenge(),
      onStartEndless: () => this.startEndlessAvalanche(),
      onRetryLevel: () => {
        void this.maybeShowInterstitialThen(() => {
          if (this.mode === 'daily') {
            this.startDailyChallenge();
          } else if (this.mode === 'endless') {
            this.startEndlessAvalanche();
          } else {
            this.startRound(this.levelCfg.level);
          }
        });
      },
      onNextLevel: () => {
        void this.maybeShowInterstitialThen(() => {
          this.startRound(Math.min(TOTAL_LEVELS, this.levelCfg.level + 1));
        });
      },
      onWatchRewardedAd: () => {
        void this.handleRewardedSecondChance();
      },
      onReturnTitle: () => this.returnToTitle(),
      onToggleMute: () => {
        this.audio.unlockAndStartBgm();
        const muted = this.audio.toggleMute();
        this.ui.setMutedLabel(muted);
        platform.persist({ muted: this.audio.isUserMuted() });
      },
      onPauseForModal: (p) => {
        this.modalPaused = p;
        if (this.screen === 'playing') {
          this.audio.setGameplayMusicActive(!p);
        }
      },
      onEquipSkin: (skin) => this.equipSkin(skin),
      onEquipHudFrame: (frame) => this.equipHudFrame(frame),
      onEquipAvatarHat: (hat) => this.equipAvatarHat(hat),
      onEquipAvatarCostume: (costume) => this.equipAvatarCostume(costume),
      onToggleCompanion: (enabled) => this.setCompanionEnabled(enabled),
      onOpenPhotoMode: () => this.openPhotoMode(),
    });

    this.handle = {
      state: this.buildPublicState(),
      sim: (seconds: number) => this.simStep(seconds),
      pause: () => {
        this.paused = true;
      },
      resume: () => {
        this.paused = false;
      },
      startRound: (level?: number) => this.startRound(level),
      startDailyChallenge: () => this.startDailyChallenge(),
      startEndlessAvalanche: () => this.startEndlessAvalanche(),
      endRound: () => this.finishRound(),
      selectLevel: (level: number) => this.startRound(level),
      spawnPowerUp: (kind?: PowerUpKind) => this.spawnPowerUpOrb(kind),
      activateIceShield: (duration?: number) => this.activateIceShield(duration),
      spawnGoldenBell: () => this.spawnTarget('golden_bell'),
      triggerBlizzard: () => this.triggerBlizzard(),
      spawnYetiBoss: () => this.spawnYetiBoss(),
      spawnAuroraGuardian: () => this.spawnAuroraGuardian(),
      startAuroraCrystalChallenge: () => this.startAuroraCrystalChallenge(),
      triggerYetiBoulderThrow: () => this.triggerYetiBoulderThrow(),
      spawnRollingSnowball: () => this.spawnRollingSnowball(),
      spawnFallingIcicle: () => this.spawnFallingIcicle(),
      spawnVolatileCrystal: (nearPlayer?: boolean) => this.spawnVolatileCrystal(nearPlayer),
      triggerFrostBreathExhale: () => {
        this.world.triggerFrostBreathExhale(this.combo, 1.15);
        this.syncPublicState();
      },
      setCompanionEnabled: (enabled: boolean) => this.setCompanionEnabled(enabled),
      triggerCompanionAssist: () => this.triggerCompanionAssist(),
      addCompanionXp: (amount: number) => this.addCompanionXp(amount),
      setCombo: (combo: number) => {
        this.combo = Math.max(1, Math.min(8, Math.floor(combo)));
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        this.syncPublicState();
      },
      equipSkin: (skin: SnowballSkinId) => this.equipSkin(skin),
      equipHudFrame: (frame: HudFrameId) => this.equipHudFrame(frame),
      equipAvatarHat: (hat: AvatarHatId) => this.equipAvatarHat(hat),
      equipAvatarCostume: (costume: AvatarCostumeId) => this.equipAvatarCostume(costume),
      unlockAchievement: (id: AchievementId) => this.unlockAchievementManually(id),
      openArmory: () => this.ui.openArmoryModal(),
      closeArmory: () => this.ui.closeArmoryModal(),
      openPhotoMode: () => this.openPhotoMode(),
      closePhotoMode: () => this.closePhotoMode(),
    };
    window.game = this.handle;

    this.bindInputs();
    this.bindYouTubePlayablesLifecycle();
    this.hydrateAndBoot();
  }

  private bindYouTubePlayablesLifecycle(): void {
    this.unsubscribeYtAudio = ytPlayables.onAudioEnabledChange((enabled) => {
      this.audio.setSystemMuted(!enabled);
      this.ui.setMutedLabel(this.audio.isMuted());
      this.syncPublicState();
    });

    const enterSystemPause = () => {
      if (this.systemPaused) return;
      this.systemPaused = true;
      this.paused = true;
      this.isPointerHeld = false;
      this.isTouchDragging = false;
      this.keys.clear();
      this.audio.setSystemPaused(true);
      platform.flushSave();
    };

    const exitSystemPause = () => {
      if (!this.systemPaused) return;
      this.systemPaused = false;
      if (!this.adInFlight) {
        this.paused = false;
        this.timer.update(performance.now());
        this.audio.setSystemPaused(false);
        this.ui.setMutedLabel(this.audio.isMuted());
      }
      void ytPlayables.getLanguage().then(() => {
        this.ui.syncSaveToTitle(
          platform.getSave(),
          platform.getTotalStars(),
          this.dailyCfg,
          platform.getDailyBestScore(this.dailyCfg.dateKey),
        );
        this.ui.setMutedLabel(this.audio.isMuted());
      });
    };

    this.unsubscribeYtPause = ytPlayables.onPause(enterSystemPause);
    this.unsubscribeYtResume = ytPlayables.onResume(exitSystemPause);

    this.visibilityListener = () => {
      if (document.hidden) {
        enterSystemPause();
      } else {
        exitSystemPause();
      }
    };
    document.addEventListener('visibilitychange', this.visibilityListener);
  }

  private async maybeShowInterstitialThen(next: () => void): Promise<void> {
    if (this.adInFlight) return;
    if (ytPlayables.isInPlayablesEnv() && this.roundsCompletedSinceAd >= 2) {
      this.roundsCompletedSinceAd = 0;
      this.adInFlight = true;
      this.paused = true;
      this.audio.setSystemPaused(true);
      try {
        await ytPlayables.requestInterstitialAd();
      } finally {
        this.adInFlight = false;
        if (!this.systemPaused) {
          this.paused = false;
          this.timer.update(performance.now());
          this.audio.setSystemPaused(false);
        }
      }
    }
    next();
  }

  private async handleRewardedSecondChance(): Promise<void> {
    if (
      this.adInFlight ||
      this.rewardedUsedThisRound ||
      this.screen !== 'gameover' ||
      !ytPlayables.isInPlayablesEnv()
    ) {
      return;
    }

    this.adInFlight = true;
    this.paused = true;
    this.audio.setSystemPaused(true);
    let earned = false;
    try {
      earned = await ytPlayables.requestRewardedAd(REWARD_IDS.SECOND_CHANCE);
    } finally {
      this.adInFlight = false;
      if (!this.systemPaused) {
        this.paused = false;
        this.timer.update(performance.now());
        this.audio.setSystemPaused(false);
      }
    }

    if (!earned) {
      this.ui.showFriendToast({
        text: 'Ad closed before reward earned',
        subtext: 'Try again to claim +15s second chance',
        accentColor: '#ffd44d',
        badge: 'AD',
      });
      return;
    }

    this.rewardedUsedThisRound = true;
    this.screen = 'playing';
    this.modalPaused = false;
    this.levelCleared = false;
    this.timeLeft = this.mode === 'endless' ? Math.max(this.timeLeft, 30) : 15;
    this.activateIceShield(6);
    this.audio.unlockAndStartBgm();
    this.audio.setGameplayMusicActive(true);
    this.ui.showScreen('playing');
    this.ui.showFriendToast({
      text: this.mode === 'endless' ? 'REVIVED! +SHIELD ACTIVE!' : '+15s SECOND CHANCE!',
      subtext: 'REWARD CLAIMED • RUSH CONTINUES',
      accentColor: '#6bffb8',
      badge: 'BONUS',
    });
    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
  }

  private equipSkin(skin: SnowballSkinId): void {
    if (!platform.equipSkin(skin)) return;
    this.audio.unlockAndStartBgm();
    this.audio.play('sfx_ui', 0.55);
    this.world.setSnowballSkin(skin);
    const save = platform.getSave();
    this.ui.syncSaveToTitle(
      save,
      platform.getTotalStars(),
      this.dailyCfg,
      platform.getDailyBestScore(this.dailyCfg.dateKey),
    );
    this.syncPublicState();
  }

  private equipHudFrame(frame: HudFrameId): void {
    if (!platform.equipHudFrame(frame)) return;
    this.audio.unlockAndStartBgm();
    this.audio.play('sfx_ui', 0.55);
    this.ui.applyHudFrame(frame);
    const save = platform.getSave();
    this.ui.syncSaveToTitle(
      save,
      platform.getTotalStars(),
      this.dailyCfg,
      platform.getDailyBestScore(this.dailyCfg.dateKey),
    );
    this.syncPublicState();
  }

  private equipAvatarHat(hat: AvatarHatId): void {
    if (!platform.equipAvatarHat(hat)) return;
    this.audio.unlockAndStartBgm();
    this.audio.play('sfx_ui', 0.55);
    const save = platform.getSave();
    this.ui.syncSaveToTitle(
      save,
      platform.getTotalStars(),
      this.dailyCfg,
      platform.getDailyBestScore(this.dailyCfg.dateKey),
    );
    this.syncPublicState();
  }

  private equipAvatarCostume(costume: AvatarCostumeId): void {
    if (!platform.equipAvatarCostume(costume)) return;
    this.audio.unlockAndStartBgm();
    this.audio.play('sfx_ui', 0.55);
    this.world.setAvatarCostume(costume);
    const save = platform.getSave();
    this.ui.syncSaveToTitle(
      save,
      platform.getTotalStars(),
      this.dailyCfg,
      platform.getDailyBestScore(this.dailyCfg.dateKey),
    );
    this.syncPublicState();
  }

  private setCompanionEnabled(enabled: boolean): void {
    this.companionEnabled = Boolean(enabled);
    platform.setCompanionEnabled(this.companionEnabled);
    this.world.setCompanionEnabled(this.companionEnabled);
    this.audio.unlockAndStartBgm();
    if (this.companionEnabled) {
      this.audio.playFrostSpiritChirp(false);
    } else {
      this.audio.play('sfx_ui', 0.45);
    }
    const save = platform.getSave();
    this.ui.syncSaveToTitle(
      save,
      platform.getTotalStars(),
      this.dailyCfg,
      platform.getDailyBestScore(this.dailyCfg.dateKey),
    );
    this.syncPublicState();
    if (this.screen === 'playing') {
      this.ui.updateHud(this.handle.state);
    }
  }

  private getCompanionBonusMultiplier(): number {
    return Math.max(1, Math.min(PIP_MAX_LEVEL, this.companionLevel));
  }

  private getCompanionNextLevelXp(): number {
    return PIP_XP_THRESHOLDS[this.companionLevel] ?? PIP_XP_THRESHOLDS[PIP_MAX_LEVEL - 1];
  }

  private getCompanionAssistCooldown(): number {
    // Faster snowball toss & bonus assist cadence as Pip levels up in Endless Avalanche
    const baseByLevel = [5.2, 4.1, 3.2, 2.5, 1.9];
    const jitterByLevel = [2.2, 1.7, 1.3, 1.0, 0.75];
    const idx = Math.max(0, Math.min(PIP_MAX_LEVEL - 1, this.companionLevel - 1));
    return baseByLevel[idx] + Math.random() * jitterByLevel[idx];
  }

  /** Grants survival/hit/combo XP to Pip during Endless Avalanche runs and handles level-ups */
  private addCompanionXp(amount: number): void {
    if (
      !this.companionEnabled ||
      this.mode !== 'endless' ||
      this.screen !== 'playing' ||
      amount <= 0
    ) {
      return;
    }
    if (this.companionLevel >= PIP_MAX_LEVEL) return;

    this.companionXp += amount;
    let leveledUp = false;
    while (
      this.companionLevel < PIP_MAX_LEVEL &&
      this.companionXp >= PIP_XP_THRESHOLDS[this.companionLevel]
    ) {
      this.companionLevel += 1;
      leveledUp = true;
    }

    if (leveledUp) {
      const bonusMult = this.getCompanionBonusMultiplier();
      this.world.triggerCompanionLevelUp(this.companionLevel);
      this.audio.playFrostSpiritLevelUp(this.companionLevel);
      // Immediately trim current cooldown so the faster toss cadence is felt right away
      this.companionAssistCooldown = Math.min(this.companionAssistCooldown, 1.4);

      this.ui.showFriendToast({
        text: `Pip Lv. ${this.companionLevel}! Faster tosses & +${bonusMult}x bonus`,
        subtext:
          this.companionLevel >= PIP_MAX_LEVEL
            ? 'MAX FROST SPIRIT POWER UNLOCKED!'
            : 'ENDLESS COMPANION UPGRADE',
        accentColor: this.companionLevel >= 4 ? '#ffd44d' : '#6ef6ff',
        badge: `PIP LV.${this.companionLevel}`,
      });

      const spiritPos = this.world.getCompanionWorldPosition();
      const scr = this.world.projectToScreen(spiritPos);
      if (scr.visible) {
        this.ui.spawnFloatingPopup(
          scr.x + 26,
          scr.y - 46,
          `✦ PIP LV.${this.companionLevel}!`,
          'bullseye',
        );
      }

      this.syncPublicState();
      this.ui.updateHud(this.handle.state);
    }
  }

  /**
   * Triggers the Baby Frost Spirit companion's combo-streak assist:
   * either tosses an extra glowing snowball toward a nearby active target
   * or grants a floating "+BONUS" points burst with a celebratory animation.
   */
  private triggerCompanionAssist(): void {
    if (!this.companionEnabled || this.screen !== 'playing') return;

    const spiritPos = this.world.getCompanionWorldPosition();
    const stormMult = this.blizzardRemaining > 0 ? 2 : 1;
    const pipBonusMult = this.getCompanionBonusMultiplier();

    // Pick a nearby active target if tossing a bonus snowball
    const activeTargets = this.targets.filter((t) => !t.destroyed && t.z < -4);
    const shouldToss = this.companionNextIsToss && activeTargets.length > 0;
    this.companionNextIsToss = !this.companionNextIsToss;
    this.companionAssists += 1;

    if (shouldToss) {
      // Choose the closest / most central active target for a satisfying assist shot
      let chosen = activeTargets[0];
      let bestScore = Infinity;
      for (const t of activeTargets) {
        const d = Math.abs(t.x) * 1.4 + Math.abs(t.z + 18) * 0.5;
        if (d < bestScore) {
          bestScore = d;
          chosen = t;
        }
      }

      const targetCenter = new THREE.Vector3(
        chosen.x,
        chosen.y + chosen.spec.centerOffsetY * chosen.scale,
        chosen.z,
      );
      const dist = Math.max(6, targetCenter.distanceTo(spiritPos));
      const tossSpeed = 38.0 + (this.companionLevel - 1) * 4.2;
      const flightTime = Math.max(0.22, Math.min(0.54, dist / tossSpeed));
      const grav = this.getEffectiveGravity();
      const windAccel = this.wind.value * this.getEffectiveWindAccel();
      // Predict target horizontal drift and compensate for gravity & wind
      const leadX = targetCenter.x + chosen.vx * flightTime - 0.5 * windAccel * flightTime * flightTime;
      const dragBoost = 1 + AIR_DRAG * flightTime * 0.48;
      const vx = ((leadX - spiritPos.x) / flightTime) * dragBoost;
      const vz = ((targetCenter.z - spiritPos.z) / flightTime) * dragBoost;
      const vy = ((targetCenter.y - spiritPos.y + 0.5 * grav * flightTime * flightTime) / flightTime) * dragBoost;

      const mesh = this.world.createSnowballMesh(null, Math.max(3, this.combo), true);
      mesh.scale.setScalar(0.84 + (this.companionLevel - 1) * 0.04);
      mesh.position.copy(spiritPos);
      this.world.scene.add(mesh);

      this.snowballs.push({
        mesh,
        launchPos: spiritPos.clone(),
        pos: spiritPos.clone(),
        prevPos: spiritPos.clone(),
        vel: new THREE.Vector3(vx, vy, vz),
        spin: new THREE.Vector3(10, -12, 8),
        age: 0,
        maxAge: 2.0,
        trailTimer: 0,
        comboAtLaunch: Math.max(3, this.combo),
        frostAtLaunch: true,
        powerUp: null,
        fromMultiSplit: true,
        fromCompanion: true,
        hitSomething: false,
      });

      this.world.triggerCompanionCelebrate('toss');
      this.audio.playFrostSpiritChirp(true);

      const scr = this.world.projectToScreen(spiritPos);
      if (scr.visible) {
        const tag =
          this.companionLevel > 1 ? `❄ PIP LV.${this.companionLevel} ASSIST!` : '❄ PIP ASSIST!';
        this.ui.spawnFloatingPopup(scr.x + 26, scr.y - 14, tag, 'bullseye');
      }
    } else {
      const bonusPts = (120 + Math.max(1, this.combo) * 30) * pipBonusMult * stormMult;
      this.score += bonusPts;
      this.world.triggerCompanionCelebrate('bonus');
      this.audio.playFrostSpiritChirp(true);

      const scr = this.world.projectToScreen(spiritPos);
      if (scr.visible) {
        const multTag = pipBonusMult > 1 ? ` +${pipBonusMult}x` : '';
        this.ui.spawnFloatingPopup(
          scr.x + 28,
          scr.y - 16,
          `✦ +${bonusPts} BONUS${multTag}!${stormMult > 1 ? ' 2X' : ''}`,
          'bullseye',
        );
      }
    }

    this.syncPublicState();
  }

  private openPhotoMode(): void {
    const save = platform.getSave();
    this.photoMode.open({
      score: this.screen === 'title' ? save.bestScore : this.score,
      combo: this.screen === 'title' ? save.bestCombo : this.combo,
      maxCombo: this.screen === 'title' ? save.bestCombo : this.maxCombo,
      level: this.levelCfg.level,
      zoneName: this.levelCfg.zone.name,
      mode: this.mode,
      auroraActive: this.world.isAuroraActive(),
      hatId: save.equippedAvatarHat,
      costumeId: save.equippedAvatarCostume,
    });
  }

  private closePhotoMode(): void {
    this.photoMode.close();
  }

  private unlockAchievementManually(id: AchievementId): void {
    const def = platform.forceUnlockAchievement(id);
    if (!def) return;
    this.ui.showAchievementToast(def);
    this.audio.playAchievementUnlock();
    const save = platform.getSave();
    this.ui.syncSaveToTitle(
      save,
      platform.getTotalStars(),
      this.dailyCfg,
      platform.getDailyBestScore(this.dailyCfg.dateKey),
    );
    this.syncPublicState();
  }

  private evaluateAchievements(patch?: Partial<SaveData>): void {
    const newlyEarned = platform.checkAndUnlockAchievements(patch);
    if (newlyEarned.length === 0) return;

    for (const ach of newlyEarned) {
      this.ui.showAchievementToast(ach);
    }
    this.audio.playAchievementUnlock();
    this.audio.speakCallout(`Winter Badge Unlocked! ${newlyEarned[0].title}!`, {
      priority: 'high',
      motif: 'badge',
      pitch: 1.24,
    });

    const save = platform.getSave();
    this.ui.syncSaveToTitle(
      save,
      platform.getTotalStars(),
      this.dailyCfg,
      platform.getDailyBestScore(this.dailyCfg.dateKey),
    );
    this.syncPublicState();
  }

  private hasDailyMutator(id: DailyMutatorId): boolean {
    return this.mode === 'daily' && this.dailyCfg.mutators.some((m) => m.id === id);
  }

  private getEffectiveGravity(): number {
    return this.hasDailyMutator('low_gravity') ? GRAVITY * 0.55 : GRAVITY;
  }

  private getEffectiveWindAccel(): number {
    const mult =
      (this.hasDailyMutator('high_wind') ? 1.45 : 1.0) *
      (this.blizzardRemaining > 0 ? 1.25 : 1.0);
    return WIND_ACCEL * mult;
  }

  private isBlizzardEligible(): boolean {
    if (this.mode === 'daily') {
      return this.hasDailyMutator('blizzard_rush');
    }
    return this.levelCfg.level >= BLIZZARD_CAMPAIGN_MIN_LEVEL;
  }

  private returnToTitle(): void {
    this.screen = 'title';
    this.frostClockRemaining = 0;
    this.iceShieldRemaining = 0;
    this.iceShieldDeflections = 0;
    this.playerChillRemaining = 0;
    this.blizzardRemaining = 0;
    this.avalancheFreezeIntensity = 0;
    this.companionLevel = 1;
    this.companionXp = 0;
    this.prevWindValue = 0;
    this.windSpikeEnergy = 0;
    this.world.setCompanionLevel(1);
    this.world.resetFrostBreath();
    this.audio.setFrostClockMusicMode(false);
    this.audio.setGameplayMusicActive(false);
    this.dailyCfg = getDailyChallengeConfig();
    this.ui.syncSaveToTitle(
      platform.getSave(),
      platform.getTotalStars(),
      this.dailyCfg,
      platform.getDailyBestScore(this.dailyCfg.dateKey),
    );
    this.ui.showScreen('title');
    this.spawnDemoTargetsForTitle();
    this.syncPublicState();
  }

  private async hydrateAndBoot(): Promise<void> {
    // Immediately show live title scene without blocking on storage
    this.dailyCfg = getDailyChallengeConfig();
    const initialSave = platform.getSave();
    this.levelCfg = getLevelConfig(initialSave.currentLevel);
    this.companionEnabled = initialSave.companionEnabled !== false;
    this.world.setCompanionEnabled(this.companionEnabled);
    this.world.setSnowballSkin(initialSave.equippedSkin);
    this.world.setAvatarCostume(initialSave.equippedAvatarCostume);
    this.ui.applyHudFrame(initialSave.equippedHudFrame);
    this.world.applyZoneAtmosphere(this.levelCfg.zone, this.levelCfg.level);
    this.ui.syncSaveToTitle(
      initialSave,
      platform.getTotalStars(),
      this.dailyCfg,
      platform.getDailyBestScore(this.dailyCfg.dateKey),
    );
    this.ui.showScreen('title');
    this.ui.setMutedLabel(this.audio.isMuted());
    this.spawnDemoTargetsForTitle();
    this.startLoop();

    // Hydrate YouTube language and saved progress in parallel
    try {
      const [, save] = await Promise.all([
        ytPlayables.getLanguage(),
        platform.hydrate(),
      ]);
      this.audio.setMuted(save.muted);
      this.ui.setMutedLabel(this.audio.isMuted());
      this.companionEnabled = save.companionEnabled !== false;
      this.world.setCompanionEnabled(this.companionEnabled);
      this.world.setSnowballSkin(save.equippedSkin);
      this.world.setAvatarCostume(save.equippedAvatarCostume);
      this.ui.applyHudFrame(save.equippedHudFrame);
      this.ui.syncSaveToTitle(
        save,
        platform.getTotalStars(),
        this.dailyCfg,
        platform.getDailyBestScore(this.dailyCfg.dateKey),
      );
      this.ui.setMutedLabel(this.audio.isMuted());
      if (this.screen === 'title') {
        this.levelCfg = getLevelConfig(save.currentLevel);
        this.world.applyZoneAtmosphere(this.levelCfg.zone, this.levelCfg.level);
      }

      this.unsubscribeAutoSave = platform.registerAutoSave(() => platform.getSave());
    } catch {
      // Fallback safely to default save state if storage is unavailable
    } finally {
      // Title screen is fully interactive with no blocking loading screen
      ytPlayables.notifyGameReady();
    }
  }

  private spawnDemoTargetsForTitle(): void {
    this.clearDynamicEntities();
    // Spawn 3 scenic targets drifting peacefully in the live background behind Title
    this.spawnTarget('bullseye', 0);
    this.spawnTarget('snowman', 1);
    this.spawnTarget('ice_ring', 2);
  }

  private bindInputs(): void {
    const canvas = this.world.canvas;

    const updateAimFromClient = (clientX: number, clientY: number): void => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
      this.aimNdcX = THREE.MathUtils.clamp(nx, -0.94, 0.94);
      this.aimNdcY = THREE.MathUtils.clamp(ny, -0.86, 0.86);
      this.syncReticleToAim();
    };

    window.addEventListener('pointermove', (e) => {
      if (this.screen !== 'playing' || this.modalPaused) return;
      if (e.pointerType === 'touch' && !this.isTouchDragging) return;
      updateAimFromClient(e.clientX, e.clientY);
    });

    canvas.addEventListener('pointerdown', (e) => {
      this.audio.unlockAndStartBgm();
      if (this.screen !== 'playing' || this.modalPaused) return;
      updateAimFromClient(e.clientX, e.clientY);
      if (e.pointerType === 'touch') {
        this.isTouchDragging = true;
      } else {
        this.isPointerHeld = true;
        this.tryThrowSnowball();
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch' && this.isTouchDragging) {
        this.isTouchDragging = false;
        if (this.screen === 'playing' && !this.modalPaused) {
          updateAimFromClient(e.clientX, e.clientY);
          this.tryThrowSnowball();
        }
      } else {
        this.isPointerHeld = false;
      }
    });

    window.addEventListener('pointercancel', () => {
      this.isPointerHeld = false;
      this.isTouchDragging = false;
    });

    window.addEventListener('blur', () => {
      this.isPointerHeld = false;
      this.isTouchDragging = false;
    });

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'Escape') {
        if (this.photoMode.isPhotoModeOpen()) {
          this.photoMode.close();
          return;
        }
        if (this.ui.isArmoryModalOpen()) {
          this.ui.closeArmoryModal();
          return;
        }
        if (this.ui.isDailyModalOpen()) {
          this.ui.closeDailyModal();
          return;
        }
        if (this.ui.isLevelsModalOpen()) {
          this.ui.closeLevelsModal();
          return;
        }
      }
      if (this.screen === 'playing' && !this.modalPaused) {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          this.audio.unlockAndStartBgm();
          this.tryThrowSnowball();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('resize', () => {
      this.world.resize();
      this.ui.resizeStormOverlay();
      this.syncReticleToAim();
    });
  }

  private syncReticleToAim(): void {
    const w = this.world.canvas.clientWidth || window.innerWidth;
    const h = this.world.canvas.clientHeight || window.innerHeight;
    const sx = (this.aimNdcX * 0.5 + 0.5) * w;
    const sy = (-this.aimNdcY * 0.5 + 0.5) * h;
    this.ui.updateReticlePosition(sx, sy);
  }

  startRound(level?: number): void {
    this.mode = 'campaign';
    const save = platform.getSave();
    const chosen = level ?? save.currentLevel;
    const clampedLevel = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(chosen)));
    this.beginMatch(getLevelConfig(clampedLevel), clampedLevel * 997 + 1337);
  }

  startDailyChallenge(): void {
    this.mode = 'daily';
    this.dailyCfg = getDailyChallengeConfig();
    this.beginMatch(this.dailyCfg.levelConfig, this.dailyCfg.seed);
  }

  startEndlessAvalanche(): void {
    this.mode = 'endless';
    const seed = (Date.now() ^ 0x5a17) & 0xffff;
    this.beginMatch(getEndlessAvalancheConfig(), seed);
    this.ui.showFriendToast({
      text: 'AURORA NIGHT MODE — ENDLESS AVALANCHE!',
      subtext: 'SHIMMERING NORTHERN LIGHTS • VOLATILE CRYSTALS & SNOWSTORMS',
      accentColor: '#52ffba',
      badge: 'AURORA',
    });
  }

  private getEndlessSpeedMult(): number {
    if (this.mode !== 'endless') return 1.0;
    return Number((1.0 + Math.min(2.2, this.survivalTime * 0.014)).toFixed(3));
  }

  private beginMatch(cfg: LevelConfig, rivalSeed: number): void {
    this.audio.unlockAndStartBgm();
    this.audio.setFrostClockMusicMode(false);
    this.audio.setGameplayMusicActive(true);
    this.audio.play('sfx_ui', 0.55);

    this.levelCfg = cfg;
    this.world.applyZoneAtmosphere(this.levelCfg.zone, this.levelCfg.level, this.mode === 'endless');
    this.world.resetFrostBreath();

    this.screen = 'playing';
    this.modalPaused = false;
    this.rewardedUsedThisRound = false;
    this.levelCleared = false;
    this.starsEarned = 0;
    this.dailyNewBest = false;

    this.survivalTime = 0;
    this.endlessWave = 1;
    this.endlessStormCount = 0;
    this.nextEndlessStormSec = ENDLESS_STORM_INTERVAL;
    this.nextEndlessYetiSec = 22;
    this.nextEndlessBossIsAurora = true;
    this.auroraGuardianDefeatedCount = 0;
    this.auroraGuardianRingDeflects = 0;
    this.auroraGuardianWeakPointHits = 0;
    this.auroraTrailChimeTimer = 5.5;
    this.crystalChallengeActive = false;
    this.crystalChallengeWaveNum = 0;
    this.crystalChallengeTargetCount = 5;
    this.crystalChallengeShattered = 0;
    this.crystalChallengeDuration = 12.5;
    this.crystalChallengeTimeLeft = 0;
    this.crystalChallengeCompletedCount = 0;
    this.crystalChallengeLastTickSec = 0;
    this.nextCrystalChallengeSec = 42.0;
    this.endlessLives = ENDLESS_MAX_LIVES;
    this.endlessEscapedCount = 0;
    this.endlessNewBest = false;
    this.rollingSnowballTimer = 6.2;
    this.fallingIcicleTimer = 4.8;
    this.endlessIceShieldTimer = 13.5;
    this.yetiWindupParticleTimer = 0;

    this.footstepAccum = 0;
    this.ambientStepTimer = 2.8;
    this.prevAimNdcX = 0;
    this.prevAimNdcY = 0.04;

    this.score = 0;
    this.matchElapsed = 0;
    this.timeLeft = this.levelCfg.durationSec;
    this.frostClockRemaining = 0;
    this.iceShieldRemaining = 0;
    this.iceShieldDeflections = 0;
    this.playerChillRemaining = 0;
    this.blizzardRemaining = 0;
    this.avalancheFreezeIntensity = 0;
    this.blizzardTriggeredThisMatch = false;
    this.companionLevel = 1;
    this.companionXp = 0;
    this.world.setCompanionLevel(1);
    this.companionAssistCooldown = 4.2;
    this.companionAssists = 0;
    this.companionWasPerked = false;
    this.companionNextIsToss = true;
    this.prevWindValue = 0;
    this.windSpikeEnergy = 0;
    this.stormGustTimer = 2.4;
    this.rushWhistleCooldown = 0;
    this.yetiBossSpawnedThisMatch = false;
    this.yetiBossDefeatedThisMatch = false;
    this.yetiSpawnDelay = 1.2;
    this.streak = 0;
    this.combo = 1;
    this.maxCombo = 1;
    this.hits = 0;
    this.shots = 0;
    this.bullseyes = 0;
    this.goldenBellsHit = 0;
    this.powerUp = { kind: null, shotsLeft: 0 };

    this.wind = { value: 0, label: 'CALM' };
    this.windTarget = this.levelCfg.maxWind > 0 ? (Math.random() < 0.5 ? -1 : 1) * this.levelCfg.maxWind * 0.55 : 0;
    this.windChangeTimer = this.hasDailyMutator('high_wind') ? 3.2 : 5.5;

    this.spawnTimer = 0.25;
    this.powerUpTimer = this.levelCfg.powerUpIntervalSec * 0.72;
    this.goldenBellTimer = this.hasDailyMutator('rapid_bells')
      ? 2.8 + Math.random() * 1.6
      : 5.5 + Math.random() * 2.5;
    this.volatileCrystalTimer = this.mode === 'endless' ? 3.2 : 5.8;
    this.throwCooldown = 0;
    this.isPointerHeld = false;
    this.isTouchDragging = false;
    this.aimNdcX = 0;
    this.aimNdcY = 0.04;
    this.lockedTargetLabel = null;

    this.rivals.reset(rivalSeed);
    this.clearDynamicEntities();
    this.spawnLevelObstacles();

    // Spawn Daily Challenge Rival Ghosts racing across the distant snowy horizon!
    if (this.mode === 'daily') {
      this.spawnDailyChallengeGhosts();
    }

    // Immediately populate opening wave so frame 1 of gameplay is lively
    this.spawnTarget(undefined, 0);
    this.spawnTarget(undefined, 1);
    this.spawnTarget(undefined, 2);

    // Spawn an opening volatile floating ice crystal in Endless Avalanche so the arena gleams right away
    if (this.mode === 'endless') {
      this.spawnVolatileCrystal(false);
    }

    this.ui.closeLevelsModal();
    this.ui.closeDailyModal();
    this.ui.closeArmoryModal();
    this.ui.showScreen('playing');
    this.syncReticleToAim();
    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
  }

  triggerBlizzard(): void {
    if (this.screen !== 'playing') return;
    const isEndless = this.mode === 'endless';
    const stormDur = isEndless ? ENDLESS_BLIZZARD_DURATION : BLIZZARD_DURATION;
    this.blizzardTriggeredThisMatch = true;
    this.blizzardRemaining = stormDur;

    // Kick up a strong storm crosswind if currently mild
    const stormDir = Math.abs(this.windTarget) > 0.1 ? Math.sign(this.windTarget) : Math.random() < 0.5 ? -1 : 1;
    this.windTarget = stormDir * Math.max(isEndless ? 0.88 : 0.75, this.levelCfg.maxWind);
    this.windChangeTimer = 3.8;

    this.audio.playBlizzardStormStart();
    this.audio.speakCallout(
      isEndless ? 'Massive Avalanche Snowstorm! Double Points!' : 'Blizzard Storm! Double Points!',
      {
        priority: 'high',
        motif: 'blizzard',
        pitch: 1.12,
        rate: 1.08,
      },
    );
    this.world.triggerShake(isEndless ? 0.52 : 0.38);
    this.ui.showFriendToast({
      text: isEndless
        ? `AVALANCHE SNOWSTORM #${Math.max(1, this.endlessStormCount)} — 2X POINTS!`
        : 'BLIZZARD STORM — 2X TARGET POINTS!',
      subtext: `AURORA STORM • ${Math.round(stormDur)}s WHITEOUT`,
      accentColor: '#52ffba',
      badge: '2X',
    });
    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
  }

  private clearDynamicEntities(): void {
    for (const t of this.targets) {
      this.world.scene.remove(t.group);
    }
    this.targets = [];

    for (const o of this.obstacles) {
      this.world.scene.remove(o.group);
    }
    this.obstacles = [];

    for (const orb of this.powerUpOrbs) {
      this.world.scene.remove(orb.group);
    }
    this.powerUpOrbs = [];

    for (const sb of this.snowballs) {
      this.world.scene.remove(sb.mesh);
      sb.mesh.geometry.dispose();
      (sb.mesh.material as THREE.Material).dispose();
    }
    this.snowballs = [];

    for (const g of this.dailyGhosts) {
      this.world.scene.remove(g.group);
    }
    this.dailyGhosts = [];
    this.ui.clearGhostLabels();

    if (this.yetiBoss) {
      this.world.scene.remove(this.yetiBoss.rig.group);
      this.yetiBoss = null;
    }

    if (this.auroraGuardian) {
      this.world.scene.remove(this.auroraGuardian.rig.group);
      this.auroraGuardian = null;
    }

    for (const gs of this.giantSnowballs) {
      this.world.scene.remove(gs.group);
    }
    this.giantSnowballs = [];

    for (const rs of this.rollingSnowballs) {
      this.world.scene.remove(rs.group);
    }
    this.rollingSnowballs = [];

    for (const ic of this.fallingIcicles) {
      this.world.scene.remove(ic.group);
      this.world.scene.remove(ic.shadowRing);
    }
    this.fallingIcicles = [];

    for (const vc of this.volatileCrystals) {
      this.world.scene.remove(vc.group);
    }
    this.volatileCrystals = [];
  }

  private spawnLevelObstacles(): void {
    const count = this.levelCfg.coverCount;
    if (count <= 0) return;

    // Mid-range horizontal sweep lanes positioned between near (-13.5) and mid/far (-20.5 / -28.0) targets
    const slots: Array<{ baseX: number; z: number; moveAmp: number; phase: number; speedBias: number }> = [
      { baseX: 0.0, z: -16.8, moveAmp: 5.4, phase: 0.7, speedBias: 1.0 },
      { baseX: 0.5, z: -22.2, moveAmp: 6.4, phase: 3.85, speedBias: 1.15 },
      { baseX: -1.8, z: -18.4, moveAmp: 4.8, phase: 2.1, speedBias: 1.28 },
      { baseX: 2.2, z: -24.0, moveAmp: 6.8, phase: 5.1, speedBias: 1.38 },
    ];

    // Gentle sweep speed in early levels (0.52 rad/s at Lv 1), ramping smoothly to brisk in high levels
    const levelNorm = (this.levelCfg.level - 1) / Math.max(1, TOTAL_LEVELS - 1);
    const baseSweepSpeed = 0.52 + levelNorm * 0.92;

    for (let i = 0; i < Math.min(count, slots.length); i++) {
      const slot = slots[i];
      const scale = 0.96 + (i % 2) * 0.14;
      const { group, crystalMaterials, glowRing } = this.world.createIceBarrierPillar(scale);

      const startX = slot.baseX + Math.sin(slot.phase) * slot.moveAmp;
      const gy = this.world.getGroundHeight(startX, slot.z);
      group.position.set(startX, gy - 0.06, slot.z);
      this.world.scene.add(group);

      this.obstacles.push({
        group,
        crystalMaterials,
        glowRing,
        x: startX,
        y: gy,
        z: slot.z,
        radius: 0.9 * scale,
        height: 2.55 * scale,
        moving: this.levelCfg.movingCover,
        baseX: slot.baseX,
        moveAmp: slot.moveAmp,
        moveSpeed: baseSweepSpeed * slot.speedBias,
        phase: slot.phase,
        hitFlash: 0,
      });
    }
  }

  private pickTargetKind(): TargetKind {
    const w = this.levelCfg.targetWeights;
    const total = w.bullseye + w.snowman + w.ice_ring + w.golden_bell;
    let r = Math.random() * total;
    for (const kind of ['bullseye', 'snowman', 'ice_ring', 'golden_bell'] as TargetKind[]) {
      r -= w[kind];
      if (r <= 0) return kind;
    }
    return 'bullseye';
  }

  private spawnTarget(forceKind?: TargetKind, forceLaneIdx?: number): void {
    const kind = forceKind ?? this.pickTargetKind();
    const spec = TARGET_3D_SPECS[kind];
    const laneIdx =
      forceLaneIdx !== undefined
        ? forceLaneIdx % DEPTH_LANES_3D.length
        : Math.floor(Math.random() * DEPTH_LANES_3D.length);
    const lane = DEPTH_LANES_3D[laneIdx];

    const fromLeft = Math.random() < 0.5;
    const x = fromLeft
      ? -lane.xHalfSpan * (0.72 + Math.random() * 0.28)
      : lane.xHalfSpan * (0.72 + Math.random() * 0.28);
    const z = lane.z + (Math.random() - 0.5) * 1.6;
    const gy = this.world.getGroundHeight(x, z);
    // Golden Bells zip at varying dramatic heights across the arena
    const hoverOffset =
      kind === 'golden_bell'
        ? 1.75 + Math.random() * 2.45
        : spec.hoverHeight;
    const baseY = gy + hoverOffset;

    const scale = spec.baseScale * lane.scaleBoost * this.levelCfg.targetScaleMult;
    const group = this.world.cloneModel(spec.modelKey);
    group.scale.setScalar(this.screen === 'playing' ? 0.04 : scale);
    group.position.set(x, baseY, z);

    // Crisp grounded contact shadow beneath grounded targets (bullseye stand & snowman)
    if (spec.hoverHeight <= 0.05) {
      const shadowSize = kind === 'snowman' ? 1.85 : 1.55;
      const contactShadow = this.world.createContactShadowDecal(shadowSize, shadowSize * 0.85, 0.42);
      contactShadow.position.y = 0.04;
      group.add(contactShadow);
    }

    // Armored target (2 HP) on higher levels (Golden Bells stay crisp 1-hit bonus targets!)
    const effectiveArmoredChance =
      this.mode === 'endless'
        ? Math.min(0.48, this.levelCfg.armoredChance + (this.endlessWave - 1) * 0.04)
        : this.levelCfg.armoredChance;
    const isArmored =
      kind !== 'golden_bell' &&
      this.screen === 'playing' &&
      effectiveArmoredChance > 0 &&
      Math.random() < effectiveArmoredChance;
    let armorMesh: THREE.Mesh | null = null;
    if (isArmored) {
      armorMesh = this.world.createArmorHalo(spec.hitRadius * 1.04);
      armorMesh.position.y = spec.centerOffsetY;
      group.add(armorMesh);
    }

    // Shimmering golden halo around fast-moving Golden Bells
    let auraGroup: THREE.Group | null = null;
    if (kind === 'golden_bell') {
      auraGroup = this.world.createGoldenBellAura();
      auraGroup.position.y = spec.centerOffsetY;
      group.add(auraGroup);
    }

    this.world.scene.add(group);
    if (this.screen === 'playing') {
      this.world.spawnBurst(
        new THREE.Vector3(x, baseY + spec.centerOffsetY * scale * 0.5, z),
        kind === 'golden_bell' ? 'gold' : kind === 'ice_ring' ? 'ice' : 'snow',
        7,
      );
    }

    const speedVariance = kind === 'golden_bell' ? 1.0 + Math.random() * 0.36 : 0.88 + Math.random() * 0.28;
    const speed =
      spec.baseSpeed * this.levelCfg.targetSpeedMult * this.getEndlessSpeedMult() * speedVariance;

    this.targets.push({
      id: this.nextTargetId++,
      kind,
      spec,
      group,
      armorMesh,
      auraGroup,
      laneIdx,
      x,
      y: baseY,
      z,
      baseY,
      hoverOffset,
      scale,
      vx: fromLeft ? speed : -speed,
      phase: Math.random() * Math.PI * 2,
      age: 0,
      lifetime: spec.lifetimeSec,
      trailTimer: 0,
      hp: isArmored ? 2 : 1,
      maxHp: isArmored ? 2 : 1,
      spawnAnim: this.screen === 'playing' ? 0 : 1,
      hitAnim: 0,
      hitSpinDir: Math.random() < 0.5 ? 1 : -1,
      wobble: 0,
      destroyed: false,
    });
  }

  private spawnPowerUpOrb(forceKind?: PowerUpKind): void {
    if (!forceKind && this.powerUpOrbs.length >= 1) return;
    // In Endless Avalanche, Ice Shield periodically spawns alongside Frost Clock, Explosive Ice, and Multi-Split
    let kind: PowerUpKind;
    if (forceKind) {
      kind = forceKind;
    } else if (
      this.mode === 'endless' &&
      this.iceShieldRemaining <= 0 &&
      Math.random() < 0.3
    ) {
      kind = 'ice_shield';
    } else if (this.frostClockRemaining <= 0 && Math.random() < 0.2) {
      kind = 'frost_clock';
    } else {
      kind = Math.random() < 0.5 ? 'explosive_ice' : 'multi_split';
    }

    const lane = DEPTH_LANES_3D[1];
    const fromLeft = Math.random() < 0.5;
    const x = forceKind ? 0 : fromLeft ? -lane.xHalfSpan * 0.82 : lane.xHalfSpan * 0.82;
    const z = kind === 'ice_shield' ? -16.8 : -17.5;
    const baseY =
      kind === 'frost_clock' || kind === 'ice_shield'
        ? 3.35 + Math.random() * 1.1
        : 3.2 + Math.random() * 1.3;

    const group = this.world.createPowerUpOrbMesh(kind);
    group.position.set(x, baseY, z);
    this.world.scene.add(group);

    const orbSpeed = kind === 'frost_clock' || kind === 'ice_shield' ? 2.75 : 3.2;
    this.powerUpOrbs.push({
      kind,
      group,
      x,
      y: baseY,
      z,
      baseY,
      vx: fromLeft ? orbSpeed : -orbSpeed,
      phase: Math.random() * Math.PI * 2,
      age: 0,
      lifetime: kind === 'frost_clock' || kind === 'ice_shield' ? 11.0 : 9.0,
      radius: kind === 'frost_clock' || kind === 'ice_shield' ? 1.08 : 0.95,
    });
  }

  private getLauncherStartPos(): THREE.Vector3 {
    return new THREE.Vector3(0.42, 1.92, -0.7)
      .applyQuaternion(this.world.camera.quaternion)
      .add(this.world.camera.position);
  }

  /**
   * Computes initial 3D snowball velocity zeroed cleanly at ZERO_RANGE (16.5m) with crisp
   * parabolic arc drop beyond mid-range and readable lateral wind curve on long throws.
   */
  private computeThrowVelocity(startPos: THREE.Vector3, yawOffset = 0): THREE.Vector3 {
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(this.aimNdcX, this.aimNdcY), this.world.camera);
    const aimPoint = raycaster.ray.origin
      .clone()
      .addScaledVector(raycaster.ray.direction, ZERO_RANGE);

    if (yawOffset !== 0) {
      aimPoint.x += yawOffset * 2.1;
    }

    const delta = aimPoint.sub(startPos);
    const dist = Math.max(8, delta.length());
    const flightTime = Math.max(0.34, Math.min(0.62, dist / THROW_SPEED));
    const grav = this.getEffectiveGravity();
    // Compensate slightly for air drag over the zero-range segment so near/mid hits feel ultra-crisp,
    // while far targets (24-32m) exhibit a readable, skill-rewarding parabolic drop and wind curve.
    const dragBoost = 1 + AIR_DRAG * flightTime * 0.48;
    const vx = (delta.x / flightTime) * dragBoost;
    const vz = (delta.z / flightTime) * dragBoost;
    const vy = ((delta.y + 0.5 * grav * flightTime * flightTime) / flightTime) * dragBoost;
    return new THREE.Vector3(vx, vy, vz);
  }

  private tryThrowSnowball(): void {
    if (this.throwCooldown > 0 || this.screen !== 'playing' || this.modalPaused) return;
    const frostActive = this.frostClockRemaining > 0;
    const chillMult = !frostActive && this.playerChillRemaining > 0 ? THROW_COOLDOWN_CHILL_MULT : 1.0;
    this.throwCooldown = (frostActive ? THROW_COOLDOWN_FROST : THROW_COOLDOWN) * chillMult;

    const activeKind = this.powerUp.shotsLeft > 0 ? this.powerUp.kind : null;
    const startPos = this.getLauncherStartPos();

    const launchSingle = (yawOffset: number, fromMulti: boolean): void => {
      const vel = this.computeThrowVelocity(startPos, yawOffset);

      const mesh = this.world.createSnowballMesh(activeKind, this.combo, frostActive);
      mesh.position.copy(startPos);
      this.world.scene.add(mesh);

      this.snowballs.push({
        mesh,
        launchPos: startPos.clone(),
        pos: startPos.clone(),
        prevPos: startPos.clone(),
        vel,
        spin: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
        ),
        age: 0,
        maxAge: 2.35,
        trailTimer: 0,
        comboAtLaunch: this.combo,
        frostAtLaunch: frostActive,
        powerUp: activeKind,
        fromMultiSplit: fromMulti,
        hitSomething: false,
      });
    };

    if (activeKind === 'multi_split') {
      launchSingle(-1, true);
      launchSingle(0, false);
      launchSingle(1, true);
      this.audio.playMultiSplitThrow();
      this.world.triggerRecoil(1.1);
    } else {
      launchSingle(0, false);
      this.audio.play('sfx_throw', frostActive ? 0.45 : 0.6, (Math.random() - 0.5) * 140 + (frostActive ? 160 : 0));
      this.world.triggerRecoil(activeKind === 'explosive_ice' ? 1.25 : frostActive ? 0.55 : 0.85);
    }

    // Subtle boot-plant snow crunch when stepping into a throw
    if (!frostActive && Math.random() < 0.35) {
      this.audio.playSnowFootstep(0.45);
    }

    // Sync responsive first-person frost breath exhale puff with throwing pace in Endless Avalanche
    if (this.mode === 'endless') {
      const exhaleStrength =
        activeKind === 'explosive_ice' ? 1.3 : activeKind === 'multi_split' ? 1.2 : 1.0;
      this.world.triggerFrostBreathExhale(this.combo, exhaleStrength);
    }

    this.shots += 1;

    if (activeKind && this.powerUp.shotsLeft > 0) {
      this.powerUp.shotsLeft -= 1;
      if (this.powerUp.shotsLeft <= 0) {
        this.powerUp.kind = null;
      }
    }
  }

  private pollKeyboardAndGamepad(dt: number): void {
    if (this.screen !== 'playing' || this.modalPaused) return;

    const aimSpeed = this.playerChillRemaining > 0 && this.frostClockRemaining <= 0 ? 0.94 : 1.38;
    let dx = 0;
    let dy = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) dx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) dx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) dy += 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) dy -= 1;

    let gamepadFireHeld = false;
    // Hardware gamepad support
    const pads = navigator.getGamepads?.();
    if (pads) {
      for (const pad of pads) {
        if (!pad) continue;
        const ax = Math.abs(pad.axes[0] || 0) > 0.16 ? pad.axes[0] : 0;
        const ay = Math.abs(pad.axes[1] || 0) > 0.16 ? -pad.axes[1] : 0;
        dx += ax;
        dy += ay;
        const fireDown = Boolean(pad.buttons[0]?.pressed || pad.buttons[7]?.pressed);
        gamepadFireHeld = fireDown;
        if (fireDown && !this.gamepadThrowWasDown) {
          this.audio.unlockAndStartBgm();
          this.tryThrowSnowball();
        }
        this.gamepadThrowWasDown = fireDown;
        break;
      }
    }

    // Unlimited rapid-fire while Frost Clock freeze is active!
    if (
      this.frostClockRemaining > 0 &&
      (this.isPointerHeld ||
        this.isTouchDragging ||
        this.keys.has('Space') ||
        this.keys.has('Enter') ||
        gamepadFireHeld)
    ) {
      this.tryThrowSnowball();
    }

    if (dx !== 0 || dy !== 0) {
      this.aimNdcX = THREE.MathUtils.clamp(this.aimNdcX + dx * aimSpeed * dt, -0.94, 0.94);
      this.aimNdcY = THREE.MathUtils.clamp(this.aimNdcY + dy * aimSpeed * dt, -0.86, 0.86);
      this.syncReticleToAim();

      // Snow crunch footsteps when actively strafing/panning with WASD/Arrows or Gamepad
      this.footstepAccum += Math.hypot(dx, dy) * dt;
      if (this.footstepAccum >= 0.42) {
        this.footstepAccum = 0;
        this.audio.playSnowFootstep(0.68);
      }
    }
  }

  private updateWind(dt: number): void {
    const effectiveMaxWind = Math.max(this.levelCfg.maxWind, this.blizzardRemaining > 0 ? 0.92 : 0);
    if (effectiveMaxWind <= 0) {
      this.wind.value = 0;
      this.wind.label = 'CALM';
      this.prevWindValue = 0;
      this.windSpikeEnergy = Math.max(0, this.windSpikeEnergy - dt * 1.4);
      return;
    }

    this.windChangeTimer -= dt;
    if (this.windChangeTimer <= 0) {
      const fastShift = this.hasDailyMutator('high_wind') || this.blizzardRemaining > 0;
      this.windChangeTimer = fastShift ? 2.8 + Math.random() * 2.4 : 4.5 + Math.random() * 4.5;
      const dir = Math.random() < 0.5 ? -1 : 1;
      const minFrac = this.blizzardRemaining > 0 ? 0.65 : 0.35;
      const mag = (minFrac + Math.random() * (1 - minFrac)) * effectiveMaxWind;
      this.windTarget = dir * mag;
      if (Math.abs(this.windTarget) > 0.22) {
        const gustIntensity =
          Math.abs(this.windTarget) * (this.blizzardRemaining > 0 ? 1.25 : 0.85) +
          (this.mode === 'endless' && this.blizzardRemaining > 0 ? 0.18 : 0);
        this.windSpikeEnergy = Math.min(1, this.windSpikeEnergy + 0.55);
        this.audio.playWindGust(this.windTarget, gustIntensity);
      }
    }

    // Periodic shifting alpine gale gusts during active blizzard phases
    if (this.blizzardRemaining > 0) {
      this.stormGustTimer -= dt;
      if (this.stormGustTimer <= 0) {
        const endlessStorm = this.mode === 'endless';
        this.stormGustTimer = (endlessStorm ? 2.1 : 2.9) + Math.random() * 1.8;
        const stormInt = this.world.getBlizzardIntensity();
        if (stormInt > 0.25) {
          this.windSpikeEnergy = Math.min(1, this.windSpikeEnergy + 0.42);
          this.audio.playWindGust(
            this.wind.value || (Math.random() < 0.5 ? -1 : 1),
            (endlessStorm ? 0.92 : 0.72) + stormInt * 0.38,
          );
        }
      }
    } else {
      this.stormGustTimer = 2.4;
    }

    this.wind.value += (this.windTarget - this.wind.value) * Math.min(1, dt * 1.4);
    const windDelta = Math.abs(this.wind.value - this.prevWindValue) / Math.max(0.001, dt);
    this.prevWindValue = this.wind.value;
    if (windDelta > 0.14) {
      this.windSpikeEnergy = Math.min(1, this.windSpikeEnergy + windDelta * dt * 1.8);
    } else {
      this.windSpikeEnergy = Math.max(0, this.windSpikeEnergy - dt * 0.85);
    }

    const absW = Math.abs(this.wind.value);
    if (absW < 0.1) {
      this.wind.label = 'CALM';
    } else {
      const kts = Math.round(absW * (this.blizzardRemaining > 0 ? 24 : 18));
      this.wind.label = `${kts} KT`;
    }
  }

  private updateReticleLockOn(): void {
    if (this.screen !== 'playing') {
      this.lockedTargetLabel = null;
      return;
    }
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(this.aimNdcX, this.aimNdcY), this.world.camera);
    const ray = raycaster.ray;

    let label: string | null = null;
    let accent: 'cyan' | 'gold' | 'ice' | 'coral' = 'cyan';

    // Highest priority: incoming Giant Yeti Snow Boulders so players can intercept them mid-air!
    for (const gs of this.giantSnowballs) {
      const lockRad = gs.radius + 0.78;
      if (ray.distanceSqToPoint(gs.pos) <= lockRad * lockRad) {
        label = 'GIANT BOULDER';
        accent = 'coral';
        break;
      }
    }

    // Next: Endless Avalanche Rolling Snowball hazards & Falling Icicles
    if (!label) {
      for (const rs of this.rollingSnowballs) {
        const pos = new THREE.Vector3(rs.x, rs.y, rs.z);
        const lockRad = rs.radius + 0.65;
        if (ray.distanceSqToPoint(pos) <= lockRad * lockRad) {
          label = 'ROLLING SNOWBALL';
          accent = 'coral';
          break;
        }
      }
    }

    if (!label) {
      for (const ic of this.fallingIcicles) {
        const pos = new THREE.Vector3(ic.x, ic.y, ic.z);
        const lockRad = ic.hitRadius + 0.68;
        if (ray.distanceSqToPoint(pos) <= lockRad * lockRad) {
          label = 'FALLING ICICLE';
          accent = ic.isThreat ? 'coral' : 'ice';
          break;
        }
      }
    }

    if (!label) {
      for (const vc of this.volatileCrystals) {
        if (vc.detonated) continue;
        const pos = new THREE.Vector3(vc.x, vc.y, vc.z);
        const lockRad = vc.radius + 0.65;
        if (ray.distanceSqToPoint(pos) <= lockRad * lockRad) {
          label = vc.isChallengeCrystal
            ? 'CHALLENGE CRYSTAL'
            : vc.nearPlayer
              ? 'VOLATILE CRYSTAL!'
              : 'ICE CRYSTAL TRAP';
          accent = vc.isChallengeCrystal ? 'gold' : vc.nearPlayer ? 'coral' : 'ice';
          break;
        }
      }
    }

    if (!label && this.auroraGuardian && this.auroraGuardian.state !== 'defeated') {
      const ag = this.auroraGuardian;
      const wp = new THREE.Vector3();
      for (const wn of ag.rig.weakNodes) {
        wn.mesh.getWorldPosition(wp);
        if (ray.distanceSqToPoint(wp) <= 1.25 * 1.25) {
          label = 'AURORA WEAK POINT';
          accent = 'gold';
          break;
        }
      }
      if (!label) {
        const corePos = new THREE.Vector3(ag.x, ag.y + 0.35, ag.z);
        const coreRad = ag.coreHitRadius + 0.75;
        if (ray.distanceSqToPoint(corePos) <= coreRad * coreRad) {
          label = 'AURORA GUARDIAN';
          accent = 'ice';
        }
      }
    }

    // Next: power-up orbs
    if (!label) {
      for (const orb of this.powerUpOrbs) {
        const pos = new THREE.Vector3(orb.x, orb.y, orb.z);
        const distSq = ray.distanceSqToPoint(pos);
        const lockRad = orb.radius + 0.65;
        if (distSq <= lockRad * lockRad) {
          label =
            orb.kind === 'frost_clock'
              ? 'FROST CLOCK'
              : orb.kind === 'ice_shield'
                ? 'ICE SHIELD'
                : orb.kind === 'explosive_ice'
                  ? 'EXPLOSIVE ICE'
                  : 'MULTI-SPLIT';
          accent = orb.kind === 'frost_clock' || orb.kind === 'ice_shield' ? 'ice' : 'cyan';
          break;
        }
      }
    }

    // Next: Giant Yeti Boss
    if (!label && this.yetiBoss && this.yetiBoss.state !== 'defeated') {
      const bossCenter = new THREE.Vector3(
        this.yetiBoss.x,
        this.yetiBoss.y + this.yetiBoss.centerOffsetY,
        this.yetiBoss.z,
      );
      const lockRad = this.yetiBoss.hitRadius + 0.75;
      if (ray.distanceSqToPoint(bossCenter) <= lockRad * lockRad) {
        label = this.mode === 'endless' ? 'YETI MINI-BOSS' : 'YETI BOSS';
        accent = 'coral';
      }
    }

    if (!label) {
      for (const t of this.targets) {
        if (t.destroyed) continue;
        const center = new THREE.Vector3(t.x, t.y + t.spec.centerOffsetY * t.scale, t.z);
        const lockRad = t.spec.hitRadius * t.scale + 0.55;
        if (ray.distanceSqToPoint(center) <= lockRad * lockRad) {
          label = t.spec.label;
          accent = t.kind === 'golden_bell' ? 'gold' : 'cyan';
          break;
        }
      }
    }

    this.lockedTargetLabel = label;
    this.lockedTargetAccent = accent;
    const gravRatio = this.getEffectiveGravity() / GRAVITY;
    this.ui.updateReticleTelemetry({
      locked: label !== null,
      label,
      accent,
      windValue: this.wind.value,
      dropOffsetPx: 5.2 * gravRatio,
      frostActive: this.frostClockRemaining > 0,
    });
  }

  private updateStep(dt: number): void {
    this.elapsed += dt;
    this.throwCooldown = Math.max(0, this.throwCooldown - dt);

    this.pollKeyboardAndGamepad(dt);

    if (this.screen === 'playing' && !this.modalPaused) {
      this.matchElapsed += dt;

      // Subtle snow crunch footsteps when sweeping aim/shifting stance across the snowy ground
      const aimSweep = Math.hypot(this.aimNdcX - this.prevAimNdcX, this.aimNdcY - this.prevAimNdcY);
      this.prevAimNdcX = this.aimNdcX;
      this.prevAimNdcY = this.aimNdcY;
      if (aimSweep > 0.015) {
        this.footstepAccum += aimSweep * 0.42;
        if (this.footstepAccum >= 0.46) {
          this.footstepAccum = 0;
          this.audio.playSnowFootstep(0.54);
        }
      }
      this.ambientStepTimer -= dt;
      if (this.ambientStepTimer <= 0) {
        this.ambientStepTimer = 3.2 + Math.random() * 2.4;
        this.audio.playSnowFootstep(0.36);
      }

      // Frost Clock freezes the countdown timer for 5 seconds!
      if (this.frostClockRemaining > 0) {
        const prev = this.frostClockRemaining;
        this.frostClockRemaining = Math.max(0, this.frostClockRemaining - dt);
        // Subtle crisp clockwork tick cue at 2s and 1s remaining before freeze ends
        const prevCeil = Math.ceil(prev);
        const nextCeil = Math.ceil(this.frostClockRemaining);
        if (nextCeil < prevCeil && (nextCeil === 2 || nextCeil === 1)) {
          this.audio.playFrostClockTick(nextCeil);
        }
        if (prev > 0 && this.frostClockRemaining <= 0) {
          this.audio.setFrostClockMusicMode(false);
          this.audio.playFrostClockThaw();
          this.ui.showFriendToast({
            text: 'Timer Resumed!',
            subtext: 'FROST CLOCK THAWED',
            accentColor: '#7eefff',
            badge: 'THAW',
          });
        }
      } else if (this.mode !== 'endless') {
        this.timeLeft = Math.max(0, this.timeLeft - dt);
      }

      // Temporary Ice Shield 10-second barrier countdown
      if (this.iceShieldRemaining > 0) {
        const prevShield = this.iceShieldRemaining;
        this.iceShieldRemaining = Math.max(0, this.iceShieldRemaining - dt);
        if (prevShield > 0 && this.iceShieldRemaining <= 0) {
          this.audio.playIceShieldExpire();
          this.ui.showFriendToast({
            text: 'Ice Shield Faded!',
            subtext: 'WATCH FOR ROLLING SNOWBALLS & ICICLES',
            accentColor: '#7eefff',
            badge: 'SHIELD',
          });
        }
      }

      // Brief frostback chill cooldown slowdown from close Volatile Ice Crystal detonations
      if (this.playerChillRemaining > 0) {
        this.playerChillRemaining = Math.max(0, this.playerChillRemaining - dt);
      }

      // Endless Avalanche survival mode: continuous speed ramp, waves, 60s snowstorms & aggressive Yeti mini-bosses
      if (this.mode === 'endless') {
        this.survivalTime += dt;
        // Steady survival XP for Pip during long Endless Avalanche runs (boosted during blizzards)
        this.addCompanionXp(dt * (this.blizzardRemaining > 0 ? 5.0 : 3.5));

        const nextWave = 1 + Math.floor(this.survivalTime / 30);
        if (nextWave > this.endlessWave) {
          this.endlessWave = nextWave;
          this.ui.showFriendToast({
            text: `AVALANCHE WAVE ${this.endlessWave} — TARGETS ACCELERATING!`,
            subtext: `SPEED ${this.getEndlessSpeedMult().toFixed(2)}x • KEEP CHAINING COMBOS`,
            accentColor: '#ffd44d',
            badge: `W${this.endlessWave}`,
          });
        }

        // Every 60 seconds, a massive Avalanche Snowstorm rolls in!
        if (this.survivalTime >= this.nextEndlessStormSec) {
          this.nextEndlessStormSec += ENDLESS_STORM_INTERVAL;
          this.endlessStormCount += 1;
          this.triggerBlizzard();
          const noBossActive =
            (!this.yetiBoss || this.yetiBoss.state === 'defeated') &&
            (!this.auroraGuardian || this.auroraGuardian.state === 'defeated');
          if (noBossActive) {
            if (this.nextEndlessBossIsAurora) {
              this.spawnAuroraGuardian();
            } else {
              this.spawnYetiBoss();
            }
            this.nextEndlessBossIsAurora = !this.nextEndlessBossIsAurora;
            this.nextEndlessYetiSec = this.survivalTime + 36;
          }
        }

        // Alternate majestic Aurora Spirit Guardian & aggressive Yeti Mini-Bosses under the night sky
        const noBossActive =
          (!this.yetiBoss || this.yetiBoss.state === 'defeated') &&
          (!this.auroraGuardian || this.auroraGuardian.state === 'defeated');
        if (this.survivalTime >= this.nextEndlessYetiSec && noBossActive) {
          if (this.nextEndlessBossIsAurora) {
            this.spawnAuroraGuardian();
          } else {
            this.spawnYetiBoss();
          }
          this.nextEndlessBossIsAurora = !this.nextEndlessBossIsAurora;
          this.nextEndlessYetiSec = this.survivalTime + Math.max(26, 38 - this.endlessWave * 1.4);
        }

        // Periodic timed Aurora Crystal Challenge waves in Endless Avalanche
        if (this.survivalTime >= this.nextCrystalChallengeSec && !this.crystalChallengeActive) {
          this.startAuroraCrystalChallenge();
          this.nextCrystalChallengeSec = this.survivalTime + 52.0;
        }

        // Subtle ambient shimmering aurora stardust chimes drifting through the night sky
        this.auroraTrailChimeTimer -= dt;
        if (this.auroraTrailChimeTimer <= 0) {
          this.auroraTrailChimeTimer = 6.5 + Math.random() * 4.5;
          const pan = (Math.random() - 0.5) * 1.4;
          this.audio.playAuroraStardustChime(pan, 0.36, false);
        }

        // Periodic glowing Ice Shield power-up orb spawns in Endless Avalanche
        this.endlessIceShieldTimer -= dt;
        if (this.endlessIceShieldTimer <= 0) {
          const hasShieldOrb = this.powerUpOrbs.some((o) => o.kind === 'ice_shield');
          if (this.iceShieldRemaining <= 0 && !hasShieldOrb) {
            this.spawnPowerUpOrb('ice_shield');
          }
          this.endlessIceShieldTimer = 22.0 + Math.random() * 6.0;
        }

        // Rolling snowball hazards barreling across the Endless Avalanche arena
        const stormHazardBoost = this.blizzardRemaining > 0 ? 1.35 : 1.0;
        const maxRolling = this.blizzardRemaining > 0 || this.endlessWave >= 3 ? 3 : 2;
        this.rollingSnowballTimer -= dt * stormHazardBoost;
        if (this.rollingSnowballTimer <= 0) {
          if (this.rollingSnowballs.length < maxRolling) {
            this.spawnRollingSnowball();
          }
          const baseRollInt = Math.max(4.4, 8.2 - (this.endlessWave - 1) * 0.45);
          this.rollingSnowballTimer = baseRollInt * (0.78 + Math.random() * 0.44);
        }

        // Overhead falling icicles with glint & ground-shadow telegraph
        const maxIcicles = this.blizzardRemaining > 0 || this.endlessWave >= 3 ? 3 : 2;
        this.fallingIcicleTimer -= dt * stormHazardBoost;
        if (this.fallingIcicleTimer <= 0) {
          if (this.fallingIcicles.length < maxIcicles) {
            this.spawnFallingIcicle();
          }
          const baseIcicleInt = Math.max(3.8, 6.8 - (this.endlessWave - 1) * 0.38);
          this.fallingIcicleTimer = baseIcicleInt * (0.78 + Math.random() * 0.44);
        }
      } else {
        // Giant Yeti Boss spawns automatically on every 5th Campaign level (Lv 5, 10, 15, ..., 60)
        if (
          this.mode === 'campaign' &&
          this.levelCfg.isBossLevel &&
          !this.yetiBossSpawnedThisMatch
        ) {
          this.yetiSpawnDelay -= dt;
          if (this.yetiSpawnDelay <= 0) {
            this.spawnYetiBoss();
          }
        }

        // Blizzard Storm triggers halfway through high-level matches (Lv 15+) or Blizzard Rush mutator
        if (
          this.isBlizzardEligible() &&
          !this.blizzardTriggeredThisMatch &&
          this.timeLeft <= this.levelCfg.durationSec * 0.56
        ) {
          this.triggerBlizzard();
        }
      }

      if (this.blizzardRemaining > 0) {
        const prevB = this.blizzardRemaining;
        this.blizzardRemaining = Math.max(0, this.blizzardRemaining - dt);
        if (prevB > 0 && this.blizzardRemaining <= 0) {
          this.ui.showFriendToast({
            text: this.mode === 'endless' ? 'Avalanche Snowstorm Cleared!' : 'Blizzard Storm Cleared!',
            subtext: 'VISIBILITY RESTORED',
            accentColor: '#6bffb8',
            badge: 'CLEAR',
          });
          const save = platform.getSave();
          this.evaluateAchievements({
            lifetimeBlizzardsSurvived: save.lifetimeBlizzardsSurvived + 1,
          });
        }
      }

      this.updateWind(dt);

      // Spawn targets up to level/wave cap
      const maxTargets =
        this.mode === 'endless'
          ? Math.min(7, this.levelCfg.maxConcurrentTargets + Math.floor((this.endlessWave - 1) / 2))
          : this.levelCfg.maxConcurrentTargets;
      const baseSpawnInterval =
        this.mode === 'endless'
          ? Math.max(0.45, this.levelCfg.spawnIntervalSec - (this.endlessWave - 1) * 0.06)
          : this.levelCfg.spawnIntervalSec;
      const aliveTargets = this.targets.filter((t) => !t.destroyed).length;
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && aliveTargets < maxTargets) {
        this.spawnTarget();
        this.spawnTimer = baseSpawnInterval * (0.8 + Math.random() * 0.4);
      }

      // Dedicated fast-moving Golden Bell bonus pass spawner
      this.goldenBellTimer -= dt;
      if (this.goldenBellTimer <= 0) {
        const hasBell = this.targets.some((t) => !t.destroyed && t.kind === 'golden_bell');
        if (!hasBell) {
          this.spawnTarget('golden_bell');
        }
        this.goldenBellTimer = this.hasDailyMutator('rapid_bells')
          ? 3.4 + Math.random() * 2.2
          : 7.5 + Math.random() * 4.0;
      }

      // Spawn floating 3D Power-Up Orbs (Explosive Ice, Multi-Split, or rare Frost Clock)
      this.powerUpTimer -= dt;
      if (this.powerUpTimer <= 0) {
        this.spawnPowerUpOrb();
        this.powerUpTimer = this.levelCfg.powerUpIntervalSec;
      }

      // Spawn Volatile Floating Ice Crystal Traps (Endless Avalanche, Daily Challenge, and mid/late Campaign Lv 6+)
      const volatileEnabled =
        this.mode === 'endless' || this.mode === 'daily' || this.levelCfg.level >= 6;
      if (volatileEnabled) {
        const maxCrystals =
          this.mode === 'endless'
            ? this.endlessWave >= 3 || this.blizzardRemaining > 0
              ? 3
              : 2
            : this.levelCfg.level >= 20
              ? 2
              : 1;
        this.volatileCrystalTimer -= dt;
        if (this.volatileCrystalTimer <= 0) {
          if (this.volatileCrystals.length < maxCrystals) {
            this.spawnVolatileCrystal();
          }
          const baseInt =
            this.mode === 'endless'
              ? Math.max(4.6, 8.2 - (this.endlessWave - 1) * 0.45)
              : this.levelCfg.level >= 20
                ? 7.5
                : 10.5;
          this.volatileCrystalTimer = baseInt * (0.8 + Math.random() * 0.4);
        }
      }

      // Update live rivals & friend toasts + cheerful multiplayer voice alerts
      const toast = this.mode === 'daily' ? null : this.rivals.update(dt, this.score);
      if (toast) {
        this.ui.showFriendToast(toast);
        this.audio.play('sfx_alert', 0.45);
        if (toast.badge === '#1') {
          this.audio.speakCallout('Awesome! You took first place!', {
            priority: 'high',
            motif: 'rival',
            pitch: 1.24,
          });
        } else if (toast.badge.startsWith('#')) {
          this.audio.speakCallout(`Nice pass! ${toast.text}`, {
            priority: 'normal',
            motif: 'rival',
            pitch: 1.2,
          });
        } else {
          this.audio.speakCallout(toast.text, {
            priority: 'normal',
            motif: 'rival',
            pitch: 1.15,
          });
        }
      }

      // Baby Frost Spirit companion perks up and assists during combo streaks (faster & stronger as Pip levels up!)
      if (this.companionEnabled) {
        const minCombo = this.companionLevel >= 3 ? 2 : 3;
        if (this.combo >= minCombo) {
          if (!this.companionWasPerked) {
            this.companionWasPerked = true;
            this.audio.playFrostSpiritChirp(false);
            this.companionAssistCooldown = Math.min(
              this.companionAssistCooldown,
              Math.max(1.1, 2.6 - (this.companionLevel - 1) * 0.35),
            );
          }
          const streakSpeed =
            1 +
            Math.min(0.45, Math.max(0, this.combo - minCombo) * 0.12) +
            (this.companionLevel - 1) * 0.12;
          this.companionAssistCooldown -= dt * streakSpeed;
          if (this.companionAssistCooldown <= 0) {
            this.triggerCompanionAssist();
            this.companionAssistCooldown = this.getCompanionAssistCooldown();
          }
        } else {
          this.companionWasPerked = false;
          this.companionAssistCooldown = Math.min(4.2, this.companionAssistCooldown + dt * 0.35);
        }
      }

      if (this.mode !== 'endless' && this.timeLeft <= 0) {
        this.finishRound();
      }
    }

    // Compute high-speed target rush intensity & trigger subtle spatial whistling gusts on fast zip-bys
    let maxTargetSpeed = 0;
    let fastestPanX = 0;
    let hasGoldenBell = false;
    for (const t of this.targets) {
      if (t.destroyed) continue;
      const spd = Math.abs(t.vx);
      if (spd > maxTargetSpeed) {
        maxTargetSpeed = spd;
        fastestPanX = THREE.MathUtils.clamp(t.x / 11.5, -0.82, 0.82);
      }
      if (t.kind === 'golden_bell') {
        hasGoldenBell = true;
      }
    }
    const endlessRushBoost =
      this.mode === 'endless' ? Math.min(0.65, (this.getEndlessSpeedMult() - 1.0) * 0.45) : 0;
    const rushIntensity =
      this.screen === 'playing' && !this.modalPaused
        ? Math.min(
            1,
            Math.max(0, (maxTargetSpeed - 5.0) / 8.5) * 0.72 +
              (hasGoldenBell ? 0.25 : 0) +
              endlessRushBoost,
          )
        : 0;

    if (this.rushWhistleCooldown > 0) {
      this.rushWhistleCooldown = Math.max(0, this.rushWhistleCooldown - dt);
    }
    if (
      this.screen === 'playing' &&
      !this.modalPaused &&
      this.rushWhistleCooldown <= 0 &&
      maxTargetSpeed >= 7.2
    ) {
      const speedNorm = Math.min(1.2, (maxTargetSpeed - 5.5) / 6.5);
      this.audio.playTargetRushWhistle(fastestPanX, speedNorm);
      this.rushWhistleCooldown = hasGoldenBell ? 1.4 : 2.1;
    }

    // Continuously modulate spatial winter wind howling & alpine gale loop with smooth storm intensity
    const smoothBlizzardIntensity =
      this.screen === 'playing'
        ? Math.max(this.world.getBlizzardIntensity(), this.blizzardRemaining > 0 ? 0.22 : 0)
        : 0;
    this.audio.updateWinterWind(
      this.wind.value,
      smoothBlizzardIntensity,
      this.screen === 'playing' && !this.modalPaused,
      {
        isEndless: this.mode === 'endless',
        rushIntensity,
        windSpike: this.windSpikeEnergy,
      },
    );

    this.updateObstacles(dt);
    this.updateTargets(dt);
    this.updatePowerUpOrbs(dt);
    this.updateDailyGhosts(dt);
    this.updateYetiBoss(dt);
    this.updateAuroraGuardian(dt);
    this.updateAuroraCrystalChallenge(dt);
    this.updateGiantSnowballs(dt);
    this.updateRollingSnowballs(dt);
    this.updateFallingIcicles(dt);
    this.updateVolatileCrystals(dt);
    this.updateSnowballs(dt);

    this.world.updateAtmosphereAndFx(
      dt,
      this.elapsed,
      this.wind.value,
      this.aimNdcX,
      this.aimNdcY,
      this.powerUp.kind,
      this.screen === 'playing',
      this.frostClockRemaining,
      this.combo,
      this.blizzardRemaining > 0,
      this.mode === 'endless',
    );

    // Sync dynamic screen-edge frost vignette & swirling camera snow overlay with live storm intensity
    const stormOverlayIntensity =
      this.screen === 'playing' ? this.world.getBlizzardIntensity() : 0;
    this.ui.setStormOverlayState(stormOverlayIntensity, this.wind.value);

    // Endless Avalanche dynamic freezing ice-crystal edge overlay (thickens as blizzard visibility drops)
    const visDrop =
      this.screen === 'playing' && this.mode === 'endless'
        ? this.world.getBlizzardVisibilityDrop()
        : 0;
    const windChillBoost = visDrop > 0.01 ? Math.abs(this.wind.value) * 0.14 : 0;
    const targetFreeze = Math.min(1, visDrop * 1.05 + windChillBoost);
    const freezeRate = targetFreeze > this.avalancheFreezeIntensity ? 1.55 : 1.15;
    this.avalancheFreezeIntensity +=
      (targetFreeze - this.avalancheFreezeIntensity) * Math.min(1, dt * freezeRate);
    if (this.avalancheFreezeIntensity < 0.003 && targetFreeze === 0) {
      this.avalancheFreezeIntensity = 0;
    }
    this.ui.setAvalancheFreezeState(this.avalancheFreezeIntensity);

    // Update subtle 3D dotted ballistic arc preview showing arc drop + wind drift
    if (this.screen === 'playing' && !this.modalPaused) {
      const startPos = this.getLauncherStartPos();
      const initVel = this.computeThrowVelocity(startPos, 0);
      const arcTint =
        this.lockedTargetAccent === 'coral'
          ? 0xff7a88
          : this.lockedTargetAccent === 'gold'
            ? 0xffdc55
            : this.powerUp.kind === 'multi_split'
              ? 0x6bffb8
              : 0x7ef6ff;
      this.world.updateTrajectoryArc(
        true,
        startPos,
        initVel,
        this.getEffectiveGravity(),
        this.wind.value * this.getEffectiveWindAccel(),
        AIR_DRAG,
        arcTint,
      );
    } else {
      this.world.updateTrajectoryArc(
        false,
        new THREE.Vector3(),
        new THREE.Vector3(),
        GRAVITY,
        0,
        AIR_DRAG,
      );
    }

    this.updateReticleLockOn();
    this.ui.updateEffects(dt);

    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.06) {
      this.hudSyncAccum = 0;
      this.syncPublicState();
      if (this.screen === 'playing') {
        this.ui.updateHud(this.handle.state);
      }
    }
  }

  private updateObstacles(dt: number): void {
    const moveTimeScale = this.frostClockRemaining > 0 ? 0.28 : 1.0;
    for (const o of this.obstacles) {
      if (o.moving) {
        o.phase += dt * o.moveSpeed * moveTimeScale;
        o.x = o.baseX + Math.sin(o.phase) * o.moveAmp;
        o.y = this.world.getGroundHeight(o.x, o.z);
        o.group.position.set(o.x, o.y - 0.06, o.z);
      }

      // Subtle glowing glide ring pulse
      const ringMat = o.glowRing.material as THREE.MeshBasicMaterial;
      const baseRingOpacity = 0.62 + Math.sin(this.elapsed * 4.5 + o.phase) * 0.16;

      if (o.hitFlash > 0) {
        o.hitFlash = Math.max(0, o.hitFlash - dt * 3.8);
        o.group.rotation.z = Math.sin(this.elapsed * 55) * 0.075 * o.hitFlash;
        ringMat.opacity = Math.min(1, baseRingOpacity + o.hitFlash * 0.38);
        for (const mat of o.crystalMaterials) {
          mat.emissiveIntensity = 0.42 + o.hitFlash * 1.15;
          mat.opacity = 0.72 + o.hitFlash * 0.22;
        }
      } else {
        o.group.rotation.z = 0;
        ringMat.opacity = baseRingOpacity;
        for (const mat of o.crystalMaterials) {
          mat.emissiveIntensity = 0.42;
          mat.opacity = 0.72;
        }
      }
    }
  }

  private updateTargets(dt: number): void {
    const levelNorm = (this.levelCfg.level - 1) / Math.max(1, TOTAL_LEVELS - 1);
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];

      if (t.destroyed) {
        t.hitAnim += dt;
        const prog = Math.min(1, t.hitAnim / 0.36);
        // Punchy scale-pop on impact, then rapid multi-axis spin & shatter-shrink away
        const popCurve = prog < 0.22
          ? THREE.MathUtils.lerp(1.0, 1.24, prog / 0.22)
          : Math.max(0.01, 1.24 * Math.pow(1 - (prog - 0.22) / 0.78, 1.35));
        t.group.rotation.y += dt * 17.5 * t.hitSpinDir;
        t.group.rotation.x += dt * 8.5;
        t.group.rotation.z += dt * 6.5 * t.hitSpinDir;
        t.group.position.y += dt * (3.2 - prog * 4.0);
        t.group.scale.setScalar(t.scale * popCurve);
        if (t.hitAnim >= 0.36) {
          this.world.scene.remove(t.group);
          this.targets.splice(i, 1);
        }
        continue;
      }

      t.age += dt;
      t.phase += dt;

      const lane = DEPTH_LANES_3D[t.laneIdx];
      t.x += t.vx * dt;

      // Bounce cleanly inside lane edges
      if (t.x > lane.xHalfSpan) {
        t.x = lane.xHalfSpan;
        t.vx = -Math.abs(t.vx);
      } else if (t.x < -lane.xHalfSpan) {
        t.x = -lane.xHalfSpan;
        t.vx = Math.abs(t.vx);
      }

      const gy = this.world.getGroundHeight(t.x, t.z);
      t.baseY = gy + t.hoverOffset;

      // Level-scaled movement variety: higher levels add brisker bob/weave amplitude
      const agilityBoost = 1.0 + levelNorm * 0.38;
      if (t.spec.motion === 'bob') {
        t.y = t.baseY + Math.abs(Math.sin(t.phase * (3.1 + levelNorm * 1.1))) * (0.55 * agilityBoost);
      } else if (t.spec.motion === 'wave') {
        t.y = t.baseY + Math.sin(t.phase * (2.6 + levelNorm * 1.2)) * (0.85 * agilityBoost);
      } else if (t.spec.motion === 'zip') {
        t.y = t.baseY + Math.sin(t.phase * (4.8 + levelNorm * 1.4)) * (1.05 * agilityBoost);
      } else {
        // Bullseyes stay crisp early, gaining a gentle rhythmic weave in mid/late levels (Lv 15+)
        const lateWeave =
          this.levelCfg.level >= 15
            ? Math.abs(Math.sin(t.phase * 2.4)) * Math.min(0.42, (this.levelCfg.level - 14) * 0.012)
            : 0;
        t.y = t.baseY + lateWeave;
      }

      // Smooth elastic pop-in spawn animation (overshoot spring 0 -> 1.14 -> 1.0 over 0.34s)
      let spawnScale = 1.0;
      let spawnSpinY = 0;
      let spawnLift = 0;
      if (t.spawnAnim < 1.0) {
        t.spawnAnim = Math.min(1.0, t.spawnAnim + dt / 0.34);
        const p = t.spawnAnim;
        const c1 = 1.70158;
        const c3 = c1 + 1;
        spawnScale = Math.max(0.04, 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2));
        spawnSpinY = (1 - p) * (1 - p) * Math.PI * 1.4 * t.hitSpinDir;
        spawnLift = Math.sin(p * Math.PI) * 0.35;
      }

      t.group.position.set(t.x, t.y + spawnLift, t.z);

      // Subtle living motion, squash-and-stretch & recoil tilt on armor crack
      if (t.wobble > 0) {
        t.wobble = Math.max(0, t.wobble - dt * 3.2);
        const squash = 1.0 + Math.sin(t.wobble * Math.PI * 3.0) * 0.16 * t.wobble;
        const stretch = 1.0 / Math.sqrt(Math.max(0.65, squash));
        t.group.scale.set(
          t.scale * spawnScale * squash,
          t.scale * spawnScale * stretch,
          t.scale * spawnScale * squash,
        );
        t.group.rotation.z = Math.sin(t.phase * 38) * 0.28 * t.wobble;
        t.group.rotation.x = -0.26 * t.wobble;
      } else {
        t.group.scale.setScalar(t.scale * spawnScale);
        t.group.rotation.x = 0;
        t.group.rotation.z = t.kind === 'golden_bell' ? Math.sin(t.phase * 6.4) * 0.2 : 0;
      }

      if (t.kind === 'ice_ring') {
        t.group.rotation.y = Math.sin(t.phase * 1.4) * 0.28 + spawnSpinY;
      } else {
        t.group.rotation.y = Math.atan2(-t.x, -t.z) * 0.35 + spawnSpinY;
      }

      if (t.armorMesh) {
        t.armorMesh.rotation.z += dt * 2.2;
      }

      if (t.auraGroup) {
        t.auraGroup.rotation.z += dt * 3.4;
      }

      // Shimmering golden sparkle trail behind fast-moving Golden Bells
      if (t.kind === 'golden_bell') {
        t.trailTimer -= dt;
        if (t.trailTimer <= 0) {
          t.trailTimer = 0.065;
          this.world.spawnGoldenTrailParticle(
            new THREE.Vector3(t.x, t.y + t.spec.centerOffsetY * t.scale, t.z),
          );
        }
      }

      // Expire in gameplay (keep looping in title background)
      if (this.screen === 'playing' && t.age >= t.lifetime) {
        this.world.scene.remove(t.group);
        this.targets.splice(i, 1);

        if (this.mode === 'endless' && !this.modalPaused && t.kind !== 'golden_bell') {
          this.endlessEscapedCount += 1;
          if (this.endlessEscapedCount >= ENDLESS_ESCAPES_PER_DAMAGE) {
            this.endlessEscapedCount = 0;
            this.applyEndlessDamage('AVALANCHE SURGE! -1 SHIELD');
          }
        }
      }
    }
  }

  /** Deducts 1 Frost Shield life in Endless Avalanche survival mode and ends run at 0 shields */
  private applyEndlessDamage(reason: string): void {
    if (this.mode !== 'endless' || this.screen !== 'playing') return;
    this.endlessLives = Math.max(0, this.endlessLives - 1);
    this.world.triggerShake(0.65);
    this.ui.showFriendToast({
      text: reason,
      subtext:
        this.endlessLives > 0
          ? `${this.endlessLives} ${this.endlessLives === 1 ? 'FROST SHIELD' : 'FROST SHIELDS'} REMAINING`
          : 'SHIELDS SHATTERED — RUN COMPLETE',
      accentColor: '#ff6b7a',
      badge: this.endlessLives > 0 ? `♥ ${this.endlessLives}` : 'KO',
    });
    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
    if (this.endlessLives <= 0) {
      this.finishRound();
    }
  }

  private updatePowerUpOrbs(dt: number): void {
    for (let i = this.powerUpOrbs.length - 1; i >= 0; i--) {
      const orb = this.powerUpOrbs[i];
      orb.age += dt;
      orb.phase += dt;
      orb.x += orb.vx * dt;
      orb.y = orb.baseY + Math.sin(orb.phase * 3.2) * 0.45;
      orb.group.position.set(orb.x, orb.y, orb.z);

      if (orb.kind === 'frost_clock') {
        // Keep clock face clearly readable toward player while gently bobbing & spinning aura
        orb.group.rotation.y = Math.sin(orb.phase * 1.8) * 0.42;
        const aura = orb.group.getObjectByName('frostClockAura');
        if (aura) {
          aura.rotation.z += dt * 2.6;
        }
      } else if (orb.kind === 'ice_shield') {
        // Keep crystalline shield emblem facing player while spinning outer prism ring & bubble
        orb.group.rotation.y = Math.sin(orb.phase * 2.0) * 0.45;
        const aura = orb.group.getObjectByName('iceShieldAura');
        if (aura) {
          aura.rotation.z -= dt * 2.8;
        }
        const bubble = orb.group.getObjectByName('iceShieldBubble');
        if (bubble) {
          bubble.rotation.y += dt * 1.6;
          bubble.rotation.x += dt * 0.9;
        }
      } else {
        orb.group.rotation.y += dt * 2.4;
        orb.group.rotation.z += dt * 1.1;
      }

      if (orb.age >= orb.lifetime || Math.abs(orb.x) > 15) {
        this.world.scene.remove(orb.group);
        this.powerUpOrbs.splice(i, 1);
      }
    }
  }

  private spawnDailyChallengeGhosts(): void {
    const profiles = buildDailyGhostRivals(this.dailyCfg.dateKey, this.levelCfg.durationSec);
    for (const profile of profiles) {
      const group = this.world.createGhostAvatarMesh(profile.colorHex);
      const startX = -14.5 * profile.direction;
      const gy = this.world.getGroundHeight(startX, profile.laneZ);
      group.position.set(startX, gy + 0.15, profile.laneZ);
      this.world.scene.add(group);
      this.dailyGhosts.push({
        profile,
        group,
        x: startX,
        y: gy + 0.15,
        z: profile.laneZ,
        score: 0,
        progress: 0,
        overtaken: false,
        trailTimer: Math.random() * 0.12,
      });
    }
  }

  private updateDailyGhosts(dt: number): void {
    if (this.dailyGhosts.length === 0) return;
    if (this.screen !== 'playing') {
      this.ui.clearGhostLabels();
      return;
    }

    const dur = Math.max(1, this.levelCfg.durationSec);
    const runFrac = Math.min(1, this.matchElapsed / dur);
    const projections: GhostLabelProjection[] = [];

    for (const g of this.dailyGhosts) {
      const p = g.profile;
      g.score = evaluateGhostScoreAtTime(p, this.matchElapsed);
      g.progress = Math.min(1, g.score / Math.max(1, p.finalScore));

      // Deterministic horizon race stride along the snowy ridge (-15..+15m)
      const raceCycle = runFrac * 2.15 * p.strideSpeed + p.phase * 0.12;
      const sweep = Math.sin(raceCycle * Math.PI) * 14.5 * p.direction;
      const prevX = g.x;
      g.x = sweep;
      const gy = this.world.getGroundHeight(g.x, g.z);
      const hop = Math.abs(Math.sin(this.matchElapsed * (5.2 * p.strideSpeed) + p.phase)) * 0.55;
      g.y = gy + 0.18 + hop;

      g.group.position.set(g.x, g.y, g.z);
      const moveDir = g.x - prevX;
      g.group.rotation.y = moveDir >= 0 ? Math.PI * 0.36 : -Math.PI * 0.36;
      g.group.rotation.z = THREE.MathUtils.clamp(-moveDir * 1.4, -0.18, 0.18);

      const core = g.group.getObjectByName('ghostCore');
      if (core) core.rotation.y += dt * 3.8;
      const ring = g.group.getObjectByName('ghostRing');
      if (ring) ring.rotation.z -= dt * 2.6;

      // Subtle glowing ghost trail particles along the snowy ridge
      g.trailTimer -= dt;
      if (g.trailTimer <= 0) {
        g.trailTimer = 0.085;
        this.world.spawnGhostTrailParticle(new THREE.Vector3(g.x, g.y, g.z), p.colorHex);
      }

      // Celebratory burst & callout when the player overtakes a rival ghost's score!
      if (!g.overtaken && this.score > g.score && this.score >= 150 && this.matchElapsed >= 1.5) {
        g.overtaken = true;
        const burstPos = new THREE.Vector3(g.x, g.y + 1.8, g.z);
        this.world.spawnBurst(burstPos, 'gold', 24);
        this.world.spawnShockwave(burstPos, 5.2, p.colorHex);
        this.audio.playGhostOvertake();
        this.audio.speakCallout(`You overtook ${p.name}!`, {
          priority: 'normal',
          motif: 'rival',
          pitch: 1.24,
        });
        this.ui.showFriendToast({
          text: `OVERTAKEN! Passed ${p.name}!`,
          subtext: `HORIZON GHOST BEATEN • ${ytPlayables.formatNumber(g.score)} PTS`,
          accentColor: '#6bffb8',
          badge: 'PASS',
        });
      }

      const scr = this.world.projectToScreen(new THREE.Vector3(g.x, g.y + 3.25, g.z));
      projections.push({
        id: p.id,
        name: p.name,
        color: p.color,
        score: g.score,
        progress: g.progress,
        overtaken: g.overtaken,
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
      });
    }

    this.ui.updateGhostLabels(projections);
  }

  /** Spawns the Giant 3D Yeti Boss (every 5 campaign levels, periodic mini-bosses in Endless Avalanche, or debug handle) */
  spawnYetiBoss(): void {
    if (this.screen !== 'playing') return;
    if (this.yetiBoss && this.yetiBoss.state !== 'defeated') return;

    const isEndless = this.mode === 'endless';
    this.yetiBossSpawnedThisMatch = true;
    const bossTier = isEndless
      ? Math.max(1, this.endlessWave)
      : Math.max(1, Math.round(this.levelCfg.level / 5));
    const maxHp = isEndless
      ? Math.min(14, 6 + Math.floor(bossTier * 0.9))
      : Math.min(18, 8 + (bossTier - 1));
    const rig = this.world.createYetiBossRig(isEndless ? 1.32 : 1.42);

    const startFromLeft = Math.random() < 0.5;
    const startX = startFromLeft ? -11.5 : 11.5;
    const z = -24.6;
    const gy = this.world.getGroundHeight(startX, z);
    rig.group.position.set(startX, gy, z);
    this.world.scene.add(rig.group);

    const speedBase = isEndless
      ? 3.2 + Math.min(2.6, bossTier * 0.24)
      : 2.6 + Math.min(1.8, bossTier * 0.16);

    this.yetiBoss = {
      rig,
      x: startX,
      y: gy,
      z,
      vx: (startFromLeft ? 1 : -1) * speedBase,
      hp: maxHp,
      maxHp,
      hitRadius: 2.35,
      centerOffsetY: 3.1,
      walkPhase: 0,
      state: 'lumber',
      stateTimer: 0,
      throwCooldown: isEndless ? Math.max(2.1, 3.0 - bossTier * 0.12) : 3.4,
      hitFlash: 0,
      stagger: 0,
      defeatAnim: 0,
    };

    const feetPos = new THREE.Vector3(startX, gy, z);
    this.audio.playYetiBossVoice('roar', 0.9);
    this.audio.playYetiGroundPound(0.65);
    this.world.triggerDirectionalImpactShake(feetPos, 0.74, 36);
    this.audio.speakCallout(
      isEndless
        ? 'Aggressive Yeti Mini-Boss incoming! Defend your shield!'
        : 'Giant Yeti Boss spotted! Watch out for giant snowballs!',
      {
        priority: 'high',
        motif: 'blizzard',
        pitch: 0.96,
        rate: 1.06,
      },
    );
    this.ui.showFriendToast({
      text: isEndless
        ? `YETI MINI-BOSS CHARGING! (${maxHp} HITS)`
        : `GIANT YETI BOSS APPEARED! (${maxHp} HITS)`,
      subtext: isEndless
        ? 'DEFEAT TO RESTORE +1 FROST SHIELD'
        : 'SHOOT ITS GIANT SNOWBALLS FOR BONUS POINTS',
      accentColor: '#ff6b7a',
      badge: isEndless ? 'YETI' : 'BOSS',
    });
    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
  }

  private updateYetiBoss(dt: number): void {
    const boss = this.yetiBoss;
    if (!boss) return;

    const timeScale = this.frostClockRemaining > 0 ? 0.35 : 1.0;
    const scaledDt = dt * timeScale;

    if (boss.state === 'defeated') {
      boss.defeatAnim += dt;
      boss.rig.group.rotation.y += dt * 7.5;
      boss.rig.group.rotation.x = Math.min(1.1, boss.defeatAnim * 1.6);
      boss.rig.group.position.y -= dt * 1.4;
      const s = Math.max(0.01, 1 - boss.defeatAnim / 0.85);
      boss.rig.group.scale.setScalar(s);
      if (boss.defeatAnim >= 0.85) {
        this.world.scene.remove(boss.rig.group);
        this.yetiBoss = null;
      }
      return;
    }

    // Decay hit flash & stagger feedback
    if (boss.hitFlash > 0) {
      boss.hitFlash = Math.max(0, boss.hitFlash - dt * 5.0);
    }
    if (boss.stagger > 0) {
      boss.stagger = Math.max(0, boss.stagger - dt * 4.2);
    }
    for (const mat of boss.rig.materials) {
      if (mat.name === 'YetiEyes') continue;
      if (boss.hitFlash > 0.01) {
        mat.emissive.setHex(0x88f4ff);
        mat.emissiveIntensity = boss.hitFlash * 1.35;
      } else {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = mat.name === 'YetiIceCrystal' ? 0.45 : 0;
      }
    }

    const { torso, head, armL, armR, legL, legR, heldSnowball } = boss.rig;

    if (boss.state === 'lumber') {
      boss.x += boss.vx * scaledDt;
      if (boss.x > 9.8) {
        boss.x = 9.8;
        boss.vx = -Math.abs(boss.vx);
      } else if (boss.x < -9.8) {
        boss.x = -9.8;
        boss.vx = Math.abs(boss.vx);
      }

      boss.walkPhase += scaledDt * 4.6;
      const stride = Math.sin(boss.walkPhase);
      const lift = Math.abs(stride) * 0.24;
      boss.y = this.world.getGroundHeight(boss.x, boss.z);
      boss.rig.group.position.set(boss.x, boss.y + lift, boss.z);
      boss.rig.group.rotation.y = Math.atan2(-boss.x, -boss.z) * 0.42;

      if (legL) legL.rotation.x = stride * 0.48;
      if (legR) legR.rotation.x = -stride * 0.48;
      if (torso) {
        torso.rotation.z = stride * 0.08 + Math.sin(this.elapsed * 32) * 0.14 * boss.stagger;
        torso.rotation.x = -0.18 * boss.stagger;
      }
      if (armL) armL.rotation.x = -stride * 0.42;
      if (armR) armR.rotation.x = stride * 0.42;
      if (head) head.rotation.y = Math.sin(boss.walkPhase * 0.5) * 0.16;
      heldSnowball.visible = false;

      if (this.screen === 'playing' && !this.modalPaused) {
        boss.throwCooldown -= scaledDt;
        if (boss.throwCooldown <= 0) {
          boss.state = 'windup';
          boss.stateTimer = 0;
          this.yetiWindupParticleTimer = 0;
          const feetPos = new THREE.Vector3(boss.x, boss.y + 0.14, boss.z);
          this.audio.playYetiBossVoice('pound', 0.88);
          this.audio.playYetiGroundPound(0.72);
          this.world.triggerDirectionalImpactShake(feetPos, 0.78, 36);
          this.world.spawnShockwave(feetPos, 4.8, 0x9ef6ff);
          this.world.spawnBurst(feetPos, 'snow', 14);
        }
      }
    } else if (boss.state === 'windup') {
      boss.stateTimer += scaledDt;
      const windupDur = 0.96;
      const prog = Math.min(1, boss.stateTimer / windupDur);
      boss.y = this.world.getGroundHeight(boss.x, boss.z);
      const stompHop = Math.sin(prog * Math.PI) * 0.28;
      boss.rig.group.position.set(boss.x, boss.y + stompHop, boss.z);
      boss.rig.group.rotation.y = Math.atan2(-boss.x, -boss.z) * 0.55;

      // Dramatic telegraphing wind-up: heave both arms high overhead, lean torso back, and gather frost energy!
      if (armR) armR.rotation.x = -2.55 * prog;
      if (armL) armL.rotation.x = -1.65 * prog;
      if (torso) torso.rotation.x = -0.28 * prog - 0.16 * boss.stagger;
      if (head) head.rotation.x = -0.22 * prog;
      if (legL) legL.rotation.x *= 0.85;
      if (legR) legR.rotation.x *= 0.85;

      heldSnowball.visible = true;
      heldSnowball.scale.setScalar(0.38 + prog * 1.05);

      // Swirling frost wind-up particles converging into the charging boulder
      this.yetiWindupParticleTimer -= dt;
      if (this.yetiWindupParticleTimer <= 0) {
        this.yetiWindupParticleTimer = 0.055;
        this.world.spawnYetiWindupParticle(new THREE.Vector3(boss.x + 1.2, boss.y + 4.5, boss.z + 1.0));
      }

      if (boss.stateTimer >= windupDur) {
        boss.state = 'throw';
        boss.stateTimer = 0;
        heldSnowball.visible = false;
        this.hurlGiantSnowball(boss);
      }
    } else if (boss.state === 'throw') {
      boss.stateTimer += scaledDt;
      const prog = Math.min(1, boss.stateTimer / 0.45);
      if (armR) armR.rotation.x = THREE.MathUtils.lerp(-2.55, 0.9, prog);
      if (armL) armL.rotation.x = THREE.MathUtils.lerp(-1.65, 0.35, prog);
      if (torso) torso.rotation.x = THREE.MathUtils.lerp(-0.28, 0.28, prog);
      if (head) head.rotation.x = THREE.MathUtils.lerp(-0.22, 0.05, prog);

      if (boss.stateTimer >= 0.45) {
        boss.state = 'lumber';
        boss.stateTimer = 0;
        const bossTier =
          this.mode === 'endless'
            ? Math.max(1, this.endlessWave)
            : Math.max(1, Math.round(this.levelCfg.level / 5));
        boss.throwCooldown =
          this.mode === 'endless'
            ? Math.max(2.0, 3.5 - bossTier * 0.18)
            : Math.max(3.1, 4.8 - bossTier * 0.14);
      }
    }
  }

  /** Spawns the majestic Aurora Spirit Guardian boss under the night sky */
  spawnAuroraGuardian(): void {
    if (this.screen !== 'playing') return;
    if (this.auroraGuardian && this.auroraGuardian.state !== 'defeated') return;

    const bossTier = Math.max(1, this.endlessWave);
    const maxHp = Math.min(16, 8 + Math.floor(bossTier * 1.1));
    const rig = this.world.createAuroraGuardianRig();
    const z = -22.5;
    const baseY = 5.4;
    rig.group.position.set(0, baseY + 4.5, z);
    this.world.scene.add(rig.group);

    this.auroraGuardian = {
      rig,
      x: 0,
      y: baseY + 4.5,
      z,
      baseY,
      glidePhase: Math.random() * Math.PI * 2,
      glideSpeed: 0.62 + Math.min(0.42, (bossTier - 1) * 0.05),
      hp: maxHp,
      maxHp,
      coreHitRadius: 1.5,
      state: 'active',
      hitFlash: 0,
      defeatAnim: 0,
      trailTimer: 0,
      chimeTimer: 1.6,
    };

    this.audio.playAuroraBossSpawn();
    this.audio.speakCallout('Aurora Spirit Guardian descends! Strike through the stardust rings!', {
      priority: 'high',
      motif: 'badge',
      pitch: 1.24,
      rate: 1.04,
    });
    this.ui.showFriendToast({
      text: `AURORA SPIRIT GUARDIAN APPEARED! (${maxHp} HITS)`,
      subtext: 'HIT CORE OR GOLDEN STAR NODES THROUGH SWIRLING RINGS',
      accentColor: '#52ffba',
      badge: 'AURORA',
    });
    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
  }

  private updateAuroraGuardian(dt: number): void {
    const ag = this.auroraGuardian;
    if (!ag) return;

    const timeScale = this.frostClockRemaining > 0 ? 0.38 : 1.0;
    const scaledDt = dt * timeScale;

    if (ag.state === 'defeated') {
      ag.defeatAnim += dt;
      ag.rig.group.rotation.y += dt * 5.2;
      ag.rig.group.position.y += dt * 2.2;
      const s = Math.max(0.01, 1 - ag.defeatAnim / 0.9);
      ag.rig.group.scale.setScalar(s);
      if (ag.defeatAnim >= 0.9) {
        this.world.scene.remove(ag.rig.group);
        this.auroraGuardian = null;
        this.syncPublicState();
      }
      return;
    }

    if (ag.hitFlash > 0) {
      ag.hitFlash = Math.max(0, ag.hitFlash - dt * 4.5);
    }

    // Smooth majestic figure-8 glide across the mid-to-far arena under the night sky
    ag.glidePhase += scaledDt * ag.glideSpeed;
    const targetX = Math.sin(ag.glidePhase) * 9.2;
    const targetY = ag.baseY + Math.sin(ag.glidePhase * 2.0) * 1.15;
    ag.x = THREE.MathUtils.lerp(ag.x, targetX, Math.min(1, scaledDt * 3.8));
    ag.y = THREE.MathUtils.lerp(ag.y, targetY, Math.min(1, scaledDt * 3.2));
    ag.rig.group.position.set(ag.x, ag.y, ag.z);
    ag.rig.bodyGroup.rotation.y = Math.atan2(-ag.x, -ag.z) * 0.45;
    ag.rig.bodyGroup.rotation.z = -Math.cos(ag.glidePhase) * 0.12;

    // Animate Fresnel mantle, trailing aurora ribbons, and glowing core
    ag.rig.mantleMat.uniforms.uTime.value = this.elapsed;
    ag.rig.mantleMat.uniforms.uHitFlash.value = ag.hitFlash;
    for (const rMat of ag.rig.ribbonMats) {
      rMat.uniforms.uTime.value = this.elapsed;
    }
    ag.rig.coreMesh.rotation.y += scaledDt * 1.9;
    ag.rig.coreMesh.rotation.x += scaledDt * 0.85;
    const corePulse = 1.65 + 0.45 * Math.sin(this.elapsed * 4.2);
    ag.rig.coreMat.emissiveIntensity = ag.hitFlash > 0.05 ? 3.2 : corePulse;

    // Spin swirling stardust rings in opposite directions to test snowball accuracy
    ag.rig.innerRingGroup.rotation.z += scaledDt * 1.55;
    ag.rig.innerRingGroup.rotation.y = Math.sin(this.elapsed * 0.7) * 0.28;
    ag.rig.outerRingGroup.rotation.z -= scaledDt * 1.18;
    ag.rig.outerRingGroup.rotation.x = -0.36 + Math.cos(this.elapsed * 0.6) * 0.2;

    for (const wn of ag.rig.weakNodes) {
      wn.mesh.rotation.y += scaledDt * 3.2;
      wn.mesh.rotation.x += scaledDt * 2.1;
      wn.mat.emissiveIntensity = 1.6 + 0.55 * Math.sin(this.elapsed * 6.0 + wn.angle);
    }

    // Emit trailing aurora stardust particles
    ag.trailTimer -= dt;
    if (ag.trailTimer <= 0) {
      ag.trailTimer = 0.065;
      this.world.spawnAuroraGuardianTrailParticle(new THREE.Vector3(ag.x, ag.y, ag.z));
    }

    // Subtle spatial harmonic chime as the Guardian's stardust trails glide past
    if (this.screen === 'playing' && !this.modalPaused) {
      ag.chimeTimer -= dt;
      if (ag.chimeTimer <= 0) {
        ag.chimeTimer = 3.2 + Math.random() * 1.8;
        const pan = THREE.MathUtils.clamp(ag.x / 10.5, -0.82, 0.82);
        this.audio.playAuroraStardustChime(pan, 0.52, false);
      }
    }
  }

  private handleAuroraGuardianHit(
    hitPos: THREE.Vector3,
    damage = 1,
    isWeakPoint = false,
  ): void {
    const ag = this.auroraGuardian;
    if (!ag || ag.state === 'defeated') return;

    this.hits += 1;
    this.streak += 1;
    this.combo = comboMultiplierForStreak(this.streak);
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    if (isWeakPoint) {
      this.auroraGuardianWeakPointHits += 1;
    }

    ag.hp = Math.max(0, ag.hp - damage);
    ag.hitFlash = 1.0;

    const stormMult = this.blizzardRemaining > 0 ? 2 : 1;
    const basePts = isWeakPoint ? 280 : 180;
    const hitPoints = basePts * damage * this.combo * stormMult;
    this.score += hitPoints;

    this.ui.flashReticleHit();
    this.ui.flashBossHudHit();
    this.world.spawnBurst(hitPos, isWeakPoint ? 'gold' : 'ice', isWeakPoint ? 26 : 18);
    this.world.spawnShockwave(hitPos, isWeakPoint ? 3.8 : 2.5, isWeakPoint ? 0xffd44d : 0x52ffba);
    this.world.triggerShake(isWeakPoint ? 0.48 : 0.34);
    this.audio.playAuroraBossHit(isWeakPoint);

    if (ag.hp <= 0) {
      ag.state = 'defeated';
      ag.defeatAnim = 0;
      this.auroraGuardianDefeatedCount += 1;

      const defeatBonus = (1600 + this.endlessWave * 300) * stormMult;
      this.score += defeatBonus;
      if (this.mode === 'endless') {
        this.addCompanionXp(45);
      }

      let shieldRestored = false;
      if (this.mode === 'endless' && this.endlessLives < ENDLESS_MAX_LIVES) {
        this.endlessLives += 1;
        shieldRestored = true;
      }
      if (this.mode === 'endless') {
        this.nextEndlessYetiSec = this.survivalTime + Math.max(26, 38 - this.endlessWave * 1.4);
      }

      const boomPos = new THREE.Vector3(ag.x, ag.y + 0.35, ag.z);
      this.world.spawnAuroraGuardianDefeatBurst(boomPos);
      this.world.triggerShake(0.92);
      this.audio.playAuroraBossDefeat();
      this.audio.speakCallout('Aurora Spirit Guardian Defeated! Celestial Bonus!', {
        priority: 'high',
        motif: 'badge',
        pitch: 1.26,
      });

      const scr = this.world.projectToScreen(boomPos);
      if (scr.visible) {
        this.ui.spawnFloatingPopup(
          scr.x,
          scr.y,
          `✦ GUARDIAN DEFEATED! +${defeatBonus}${shieldRestored ? ' +1 SHIELD!' : '!'}`,
          'bullseye',
        );
      }
      this.ui.showFriendToast({
        text: `AURORA GUARDIAN DEFEATED! +${ytPlayables.formatNumber(defeatBonus)} PTS`,
        subtext: shieldRestored
          ? 'CELESTIAL AURORA BURST • +1 FROST SHIELD RESTORED!'
          : `WAVE ${this.endlessWave} AURORA VICTORY`,
        accentColor: '#52ffba',
        badge: '✦ KO!',
      });
    } else {
      const scr = this.world.projectToScreen(hitPos);
      if (scr.visible) {
        const tag = isWeakPoint
          ? `✦ WEAK POINT CRIT! +${hitPoints}`
          : `+${hitPoints} GUARDIAN HIT! (${ag.hp} LEFT)`;
        this.ui.spawnFloatingPopup(scr.x, scr.y, tag, isWeakPoint ? 'bullseye' : 'normal');
      }
    }

    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
  }

  /**
   * Starts a timed Aurora Crystal Challenge wave in Endless Avalanche:
   * spawns a constellation of volatile ice crystals that must be shattered before time runs out
   * for a massive score bonus and celebratory aurora burst.
   */
  startAuroraCrystalChallenge(): void {
    if (this.screen !== 'playing' || this.crystalChallengeActive) return;

    this.crystalChallengeActive = true;
    this.crystalChallengeWaveNum += 1;
    const count = Math.min(7, 5 + Math.floor((this.endlessWave - 1) / 2));
    const duration = Math.max(10.5, 12.5 - (this.crystalChallengeWaveNum - 1) * 0.4);
    this.crystalChallengeTargetCount = count;
    this.crystalChallengeShattered = 0;
    this.crystalChallengeDuration = duration;
    this.crystalChallengeTimeLeft = duration;
    this.crystalChallengeLastTickSec = Math.ceil(duration);

    // Spawn a readable constellation arc of volatile crystals across mid-to-far lanes
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) : 0.5; // 0..1
      const x = THREE.MathUtils.lerp(-8.2, 8.2, t);
      const z = -16.8 - Math.sin(t * Math.PI) * 5.2;
      const gy = this.world.getGroundHeight(x, z);
      const baseY = gy + 2.45 + Math.sin(t * Math.PI) * 2.1 + (i % 2 === 0 ? 0.35 : -0.25);

      const { group, coreMat, ringMat, shardsGroup } = this.world.createVolatileCrystalMesh(false);
      group.position.set(x, baseY, z);
      this.world.scene.add(group);

      this.volatileCrystals.push({
        group,
        coreMat,
        ringMat,
        shardsGroup,
        x,
        y: baseY,
        z,
        baseY,
        radius: 1.12,
        nearPlayer: false,
        phase: i * 0.85,
        age: 0,
        lifetime: duration + 2.0,
        detonated: false,
        isChallengeCrystal: true,
      });
    }

    this.audio.playCrystalChallengeStart();
    this.audio.speakCallout(`Aurora Crystal Challenge! Shatter ${count} crystals!`, {
      priority: 'high',
      motif: 'badge',
      pitch: 1.22,
      rate: 1.08,
    });
    this.ui.showFriendToast({
      text: `AURORA CRYSTAL CHALLENGE — SHATTER ${count} IN ${duration.toFixed(0)}s!`,
      subtext: 'CHAIN SHRAPNEL BLASTS FOR MASSIVE BONUS SCORE',
      accentColor: '#52ffba',
      badge: '✦ WAVE',
    });
    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
  }

  private updateAuroraCrystalChallenge(dt: number): void {
    if (!this.crystalChallengeActive || this.screen !== 'playing') return;

    // Respect Frost Clock time freeze!
    const timeScale = this.frostClockRemaining > 0 ? 0.25 : 1.0;
    this.crystalChallengeTimeLeft = Math.max(0, this.crystalChallengeTimeLeft - dt * timeScale);

    const ceilSec = Math.ceil(this.crystalChallengeTimeLeft);
    if (ceilSec > 0 && ceilSec <= 3 && ceilSec < this.crystalChallengeLastTickSec) {
      this.crystalChallengeLastTickSec = ceilSec;
      this.audio.playCrystalChallengeTick(ceilSec);
    }

    if (this.crystalChallengeTimeLeft <= 0) {
      this.expireAuroraCrystalChallenge();
    }
  }

  private completeAuroraCrystalChallenge(finalPos: THREE.Vector3): void {
    if (!this.crystalChallengeActive) return;
    this.crystalChallengeActive = false;
    this.crystalChallengeCompletedCount += 1;

    const stormMult = this.blizzardRemaining > 0 ? 2 : 1;
    const speedBonus = Math.round(this.crystalChallengeTimeLeft * 120);
    const totalBonus =
      (1200 + this.crystalChallengeTargetCount * 220 + speedBonus) * stormMult;
    this.score += totalBonus;
    if (this.mode === 'endless') {
      this.addCompanionXp(40);
    }

    this.world.spawnCrystalChallengeCompleteBurst(finalPos);
    this.world.triggerShake(0.75);
    this.audio.playCrystalChallengeSuccess();
    this.audio.speakCallout('Aurora Crystal Challenge Complete! Massive Bonus!', {
      priority: 'high',
      motif: 'badge',
      pitch: 1.28,
    });

    const scr = this.world.projectToScreen(finalPos);
    if (scr.visible) {
      this.ui.spawnFloatingPopup(
        scr.x,
        scr.y - 18,
        `✦ CHALLENGE CLEARED! +${ytPlayables.formatNumber(totalBonus)}!`,
        'bullseye',
      );
    }
    this.ui.showFriendToast({
      text: `AURORA CRYSTAL CHALLENGE CLEARED! +${ytPlayables.formatNumber(totalBonus)} PTS`,
      subtext: `${this.crystalChallengeTimeLeft.toFixed(1)}s LEFT • CELESTIAL BONUS`,
      accentColor: '#ffd44d',
      badge: '✦ CLEAR',
    });

    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
  }

  private expireAuroraCrystalChallenge(): void {
    if (!this.crystalChallengeActive) return;
    this.crystalChallengeActive = false;

    // Cleanly dissolve any remaining challenge crystals so normal play resumes smoothly
    for (let i = this.volatileCrystals.length - 1; i >= 0; i--) {
      const vc = this.volatileCrystals[i];
      if (vc.isChallengeCrystal && !vc.detonated) {
        this.world.scene.remove(vc.group);
        this.volatileCrystals.splice(i, 1);
      }
    }

    this.audio.playCrystalChallengeFail();
    this.ui.showFriendToast({
      text: `AURORA CRYSTAL CHALLENGE ENDED (${this.crystalChallengeShattered}/${this.crystalChallengeTargetCount})`,
      subtext: 'ENDLESS AVALANCHE RESUMING',
      accentColor: '#9ef8ff',
      badge: 'TIME UP',
    });
    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
  }

  /** Helper to immediately trigger a Giant Yeti Boss snow boulder wind-up & throw */
  triggerYetiBoulderThrow(): void {
    if (this.screen !== 'playing') return;
    if (!this.yetiBoss || this.yetiBoss.state === 'defeated') {
      this.spawnYetiBoss();
    }
    if (this.yetiBoss && this.yetiBoss.state !== 'defeated') {
      this.yetiBoss.state = 'windup';
      this.yetiBoss.stateTimer = 0;
      this.yetiWindupParticleTimer = 0;
      const feetPos = new THREE.Vector3(this.yetiBoss.x, this.yetiBoss.y + 0.14, this.yetiBoss.z);
      this.audio.playYetiBossVoice('pound', 0.88);
      this.audio.playYetiGroundPound(0.75);
      this.world.triggerDirectionalImpactShake(feetPos, 0.8, 36);
    }
  }

  private hurlGiantSnowball(boss: ActiveYetiBoss): void {
    const startPos = new THREE.Vector3(boss.x + 1.4, boss.y + 4.4, boss.z + 1.1);
    const targetPos = new THREE.Vector3(
      (Math.random() - 0.5) * 2.2,
      2.1 + (Math.random() - 0.5) * 0.6,
      -1.2,
    );
    const flightTime = this.mode === 'endless' ? 1.95 : 2.05;
    const grav = 8.4;
    const vx = (targetPos.x - startPos.x) / flightTime;
    const vz = (targetPos.z - startPos.z) / flightTime;
    const vy = (targetPos.y - startPos.y + 0.5 * grav * flightTime * flightTime) / flightTime;

    const group = this.world.createGiantSnowballMesh(true);
    group.position.copy(startPos);
    this.world.scene.add(group);

    this.giantSnowballs.push({
      group,
      pos: startPos.clone(),
      prevPos: startPos.clone(),
      vel: new THREE.Vector3(vx, vy, vz),
      radius: this.mode === 'endless' ? 1.04 : 0.96,
      age: 0,
      trailTimer: 0,
    });

    // Booming Yeti voice + heavy seismic ground-pound audio & directional camera shake when hurling!
    const feetPos = new THREE.Vector3(boss.x, boss.y + 0.14, boss.z);
    this.audio.playYetiBossVoice('hurl', 0.92);
    this.audio.playYetiGroundPound(0.78);
    this.audio.playYetiThrow();
    this.world.triggerDirectionalImpactShake(feetPos, 0.86, 36);
    this.world.spawnShockwave(feetPos, 6.2, 0xd4f4ff);
    this.world.spawnBurst(feetPos, 'snow', 18);
    this.world.spawnBurst(startPos, 'snow', 14);
  }

  private updateGiantSnowballs(dt: number): void {
    const timeScale = this.frostClockRemaining > 0 ? 0.35 : 1.0;
    const scaledDt = dt * timeScale;

    for (let i = this.giantSnowballs.length - 1; i >= 0; i--) {
      const gs = this.giantSnowballs[i];
      gs.age += scaledDt;
      gs.prevPos.copy(gs.pos);
      gs.vel.y -= 8.4 * scaledDt;
      gs.pos.addScaledVector(gs.vel, scaledDt);
      gs.group.position.copy(gs.pos);

      const core = gs.group.getObjectByName('giantBallCore');
      if (core) {
        core.rotation.x += scaledDt * 5.2;
        core.rotation.y += scaledDt * 3.8;
      }
      const ring = gs.group.getObjectByName('giantBallRing');
      if (ring) {
        ring.lookAt(this.world.camera.position);
        const pulse = 1.0 + Math.sin(this.elapsed * 16) * 0.12;
        ring.scale.setScalar(pulse);
      }

      gs.trailTimer -= dt;
      if (gs.trailTimer <= 0) {
        gs.trailTimer = 0.045;
        this.world.spawnGhostTrailParticle(gs.pos, 0x9ef6ff);
      }

      const groundY = this.world.getGroundHeight(gs.pos.x, gs.pos.z);
      const hitPlayerZone = gs.pos.z >= -1.8 || gs.age >= 3.5;
      const landedNearby = !hitPlayerZone && gs.pos.y <= groundY + gs.radius * 0.4;

      if (landedNearby) {
        const landPos = new THREE.Vector3(gs.pos.x, groundY + 0.35, gs.pos.z);
        this.world.scene.remove(gs.group);
        this.giantSnowballs.splice(i, 1);
        const proximityTrauma = this.world.triggerDirectionalImpactShake(landPos, 0.92, 28);
        this.audio.playYetiBoulderImpact(Math.max(0.35, proximityTrauma));
        this.world.spawnBurst(landPos, 'snow', 24);
        this.world.spawnBurst(landPos, 'ice', 12);
        this.world.spawnShockwave(landPos, 5.2, 0x9ef6ff);
        continue;
      }

      // Reached the player's side -> heavy directional trauma shake, physical boulder impact SFX & frost splat!
      if (hitPlayerZone) {
        const impactPos = gs.pos.clone();
        this.world.scene.remove(gs.group);
        this.giantSnowballs.splice(i, 1);
        if (this.screen === 'playing') {
          const proximityTrauma = this.world.triggerDirectionalImpactShake(impactPos, 1.0, 26);
          this.ui.flashYetiSplat();
          this.audio.playYetiBoulderImpact(Math.max(0.65, proximityTrauma));
          this.audio.playYetiGroundPound(Math.max(0.6, proximityTrauma));
          this.streak = 0;
          this.combo = 1;
          const w = this.world.canvas.clientWidth || window.innerWidth;
          const h = this.world.canvas.clientHeight || window.innerHeight;
          this.ui.spawnFloatingPopup(
            w * 0.5,
            h * 0.42,
            this.mode === 'endless' ? '❄ BOULDER IMPACT! -1 SHIELD!' : '❄ YETI BOULDER SPLAT!',
            'sub',
          );
          if (this.mode === 'endless') {
            this.applyEndlessDamage('YETI BOULDER IMPACT! -1 SHIELD');
          }
        }
      }
    }
  }

  private shatterGiantSnowball(gs: ActiveGiantSnowball, idx: number): void {
    const pos = gs.pos.clone();
    this.world.scene.remove(gs.group);
    this.giantSnowballs.splice(idx, 1);

    this.hits += 1;
    this.streak += 1;
    this.combo = comboMultiplierForStreak(this.streak);
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const stormMult = this.blizzardRemaining > 0 ? 2 : 1;
    const bonus = 350 * this.combo * stormMult;
    this.score += bonus;

    this.ui.flashReticleHit();
    this.world.spawnFrostShatterBurst(pos, gs.vel, 1.35);
    this.world.spawnBurst(pos, 'ice', 26);
    this.world.spawnBurst(pos, 'snow', 20);
    this.world.spawnShockwave(pos, 5.0, 0x9ef8ff);
    this.world.triggerShake(0.56);
    this.audio.playGiantSnowballShatter();

    const scr = this.world.projectToScreen(pos);
    if (scr.visible) {
      this.ui.spawnFloatingPopup(
        scr.x,
        scr.y,
        `❄ BOULDER SHATTERED! +${bonus}${stormMult > 1 ? ' 2X' : ''}!`,
        'bullseye',
      );
    }
  }

  /** Spawns a rolling snowball hazard that barrels across the Endless Avalanche arena, growing as it rolls */
  spawnRollingSnowball(): void {
    if (this.screen !== 'playing') return;
    const fromLeft = Math.random() < 0.5;
    const startX = fromLeft ? -14.2 : 14.2;
    const startZ = -19.5 + Math.random() * 6.5;
    const radius = 0.7;
    const gy = this.world.getGroundHeight(startX, startZ);

    const group = this.world.createRollingSnowballMesh();
    group.scale.setScalar(radius);
    group.position.set(startX, gy + radius * 0.92, startZ);
    this.world.scene.add(group);

    const speedBoost = this.getEndlessSpeedMult();
    const baseSpeedX = (5.4 + Math.random() * 2.4) * Math.min(1.85, speedBoost);
    // Angle slightly forward toward the foreground so unchecked boulders threaten the player's frost shield
    const angleTowardPlayer = Math.random() < 0.55;
    const vz = angleTowardPlayer ? 2.4 + Math.random() * 1.4 : 0.65 + Math.random() * 0.75;

    this.rollingSnowballs.push({
      group,
      x: startX,
      y: gy + radius * 0.92,
      z: startZ,
      vx: fromLeft ? baseSpeedX : -baseSpeedX,
      vz,
      radius,
      maxRadius: 1.18,
      growthRate: 0.11,
      rollAngle: 0,
      age: 0,
      trailTimer: 0,
    });
  }

  private updateRollingSnowballs(dt: number): void {
    const timeScale = this.frostClockRemaining > 0 ? 0.35 : 1.0;
    const scaledDt = dt * timeScale;

    for (let i = this.rollingSnowballs.length - 1; i >= 0; i--) {
      const rs = this.rollingSnowballs[i];
      rs.age += scaledDt;
      rs.x += rs.vx * scaledDt;
      rs.z += rs.vz * scaledDt;

      // Grow slightly as it accumulates snow across the arena
      rs.radius = Math.min(rs.maxRadius, rs.radius + rs.growthRate * scaledDt);
      const gy = this.world.getGroundHeight(rs.x, rs.z);
      rs.y = gy + rs.radius * 0.92;
      rs.group.position.set(rs.x, rs.y, rs.z);
      rs.group.scale.setScalar(rs.radius);

      // Physical rolling rotation
      const rollStep = (Math.hypot(rs.vx, rs.vz) * scaledDt) / Math.max(0.4, rs.radius);
      rs.rollAngle += rollStep;
      const core = rs.group.getObjectByName('rollingCore');
      if (core) {
        core.rotation.z -= Math.sign(rs.vx) * rollStep;
        core.rotation.x += rollStep * 0.45;
      }

      const ring = rs.group.getObjectByName('rollingDangerRing') as THREE.Mesh | undefined;
      if (ring) {
        ring.lookAt(this.world.camera.position);
        const closeness = THREE.MathUtils.clamp((rs.z + 16) / 14, 0, 1);
        const ringMat = ring.material as THREE.MeshBasicMaterial;
        ringMat.opacity = 0.25 + closeness * 0.65;
        ring.scale.setScalar(1.0 + Math.sin(this.elapsed * 12) * 0.08);
      }

      // Kick up snowy trail plume behind the rolling boulder
      rs.trailTimer -= dt;
      if (rs.trailTimer <= 0) {
        rs.trailTimer = 0.065;
        this.world.spawnRollingSnowTrail(new THREE.Vector3(rs.x, rs.y, rs.z), rs.radius);
      }

      // Active Ice Shield auto-deflection for incoming rolling snowballs
      if (this.iceShieldRemaining > 0 && rs.z >= -4.4 && Math.abs(rs.x) <= 5.4) {
        const deflectPos = new THREE.Vector3(rs.x, rs.y, rs.z);
        this.world.scene.remove(rs.group);
        this.rollingSnowballs.splice(i, 1);
        this.iceShieldDeflections += 1;

        const stormMult = this.blizzardRemaining > 0 ? 2 : 1;
        const bonus = 150 * this.combo * stormMult;
        this.score += bonus;

        this.world.spawnFrostShatterBurst(
          deflectPos,
          new THREE.Vector3(-rs.vx * 0.9, 5.4, -13.5),
          1.25,
        );
        this.world.spawnBurst(deflectPos, 'ice', 24);
        this.world.spawnBurst(deflectPos, 'snow', 16);
        this.world.spawnShockwave(deflectPos, 4.4, 0x8ef8ff);
        this.world.triggerDirectionalImpactShake(deflectPos, 0.36, 18);
        this.audio.playIceShieldDeflect();
        this.ui.flashIceShieldDeflect();

        const scr = this.world.projectToScreen(deflectPos);
        if (scr.visible) {
          this.ui.spawnFloatingPopup(scr.x, scr.y, `🛡 DEFLECTED! +${bonus}`, 'bullseye');
        }
        continue;
      }

      // Foreground player impact check
      if (rs.z >= -2.5 && Math.abs(rs.x) <= 4.6) {
        const impactPos = new THREE.Vector3(rs.x, rs.y, rs.z);
        this.world.scene.remove(rs.group);
        this.rollingSnowballs.splice(i, 1);
        if (this.screen === 'playing') {
          this.world.triggerDirectionalImpactShake(impactPos, 0.88, 20);
          this.ui.flashYetiSplat();
          this.audio.playRollingSnowballShatter();
          this.streak = 0;
          this.combo = 1;
          const w = this.world.canvas.clientWidth || window.innerWidth;
          const h = this.world.canvas.clientHeight || window.innerHeight;
          this.ui.spawnFloatingPopup(w * 0.5, h * 0.46, '❄ ROLLING SNOWBALL HIT! -1 SHIELD!', 'sub');
          if (this.mode === 'endless') {
            this.applyEndlessDamage('ROLLING SNOWBALL IMPACT! -1 SHIELD');
          }
        }
        continue;
      }

      // Despawn cleanly once it barrels past the arena flanks or foreground
      if (Math.abs(rs.x) > 16.8 || rs.z > -1.6 || rs.age > 12) {
        this.world.scene.remove(rs.group);
        this.rollingSnowballs.splice(i, 1);
      }
    }
  }

  private shatterRollingSnowball(rs: ActiveRollingSnowball, idx: number): void {
    const pos = new THREE.Vector3(rs.x, rs.y, rs.z);
    this.world.scene.remove(rs.group);
    this.rollingSnowballs.splice(idx, 1);

    this.hits += 1;
    this.streak += 1;
    this.combo = comboMultiplierForStreak(this.streak);
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const stormMult = this.blizzardRemaining > 0 ? 2 : 1;
    const sizeBonus = Math.round((rs.radius - 0.65) * 160);
    const bonus = (240 + Math.max(0, sizeBonus)) * this.combo * stormMult;
    this.score += bonus;

    this.ui.flashReticleHit();
    this.world.spawnBurst(pos, 'snow', 24);
    this.world.spawnBurst(pos, 'ice', 14);
    this.world.spawnShockwave(pos, 4.2, 0x9ef8ff);
    this.world.triggerDirectionalImpactShake(pos, 0.48, 24);
    this.audio.playRollingSnowballShatter();

    const scr = this.world.projectToScreen(pos);
    if (scr.visible) {
      this.ui.spawnFloatingPopup(
        scr.x,
        scr.y,
        `❄ SNOWBALL SHATTERED! +${bonus}${stormMult > 1 ? ' 2X' : ''}!`,
        'bullseye',
      );
    }
  }

  /** Spawns an overhead falling icicle with a brief glint + ground shadow telegraph before dropping */
  spawnFallingIcicle(): void {
    if (this.screen !== 'playing') return;
    // ~40% of icicles drop in the closer danger zone (red-tinted telegraph) for active survival tension
    const isThreat = Math.random() < 0.42;
    const x = isThreat ? (Math.random() - 0.5) * 6.8 : (Math.random() - 0.5) * 16.5;
    const z = isThreat ? -9.5 - Math.random() * 2.8 : -13.0 - Math.random() * 8.5;
    const groundY = this.world.getGroundHeight(x, z);
    const startY = groundY + (isThreat ? 9.8 : 11.2 + Math.random() * 2.0);

    const { group, glint, shadowRing } = this.world.createFallingIcicleMesh(isThreat);
    group.position.set(x, startY, z);
    shadowRing.position.set(x, groundY + 0.08, z);
    this.world.scene.add(group);
    this.world.scene.add(shadowRing);

    this.audio.playIcicleTelegraph();

    this.fallingIcicles.push({
      group,
      glint,
      shadowRing,
      x,
      y: startY,
      z,
      groundY,
      vy: 0,
      state: 'telegraph',
      telegraphTimer: 0,
      telegraphDuration: isThreat ? 1.05 : 0.9,
      isThreat,
      trailTimer: 0,
      hitRadius: 1.08,
    });
  }

  private updateFallingIcicles(dt: number): void {
    const timeScale = this.frostClockRemaining > 0 ? 0.35 : 1.0;
    const scaledDt = dt * timeScale;

    for (let i = this.fallingIcicles.length - 1; i >= 0; i--) {
      const ic = this.fallingIcicles[i];

      if (ic.state === 'telegraph') {
        ic.telegraphTimer += scaledDt;
        const prog = Math.min(1, ic.telegraphTimer / ic.telegraphDuration);
        // Quivering overhead shake + bright flashing glint star before release
        const jitter = Math.sin(this.elapsed * 52) * (0.06 + prog * 0.1);
        ic.group.position.set(ic.x + jitter, ic.y, ic.z);
        ic.glint.visible = true;
        const glintPulse = 0.8 + Math.sin(this.elapsed * 24) * 0.45 + prog * 0.65;
        ic.glint.scale.setScalar(glintPulse);
        ic.glint.rotation.y += dt * 7.5;
        ic.glint.rotation.z += dt * 5.2;

        // Ground shadow/warning ring tightens and brightens as drop approaches
        const ringScale = 1.35 - prog * 0.55;
        ic.shadowRing.scale.setScalar(ringScale);
        (ic.shadowRing.material as THREE.MeshBasicMaterial).opacity = 0.35 + prog * 0.58;

        if (ic.telegraphTimer >= ic.telegraphDuration) {
          ic.state = 'falling';
          ic.vy = -2.8;
          ic.glint.visible = false;
        }
      } else {
        // Accelerating vertical drop
        ic.vy -= 16.5 * scaledDt;
        ic.y += ic.vy * scaledDt;
        ic.group.position.set(ic.x, ic.y, ic.z);

        const heightFrac = THREE.MathUtils.clamp((ic.y - ic.groundY) / 10.5, 0, 1);
        ic.shadowRing.scale.setScalar(0.55 + heightFrac * 0.5);
        (ic.shadowRing.material as THREE.MeshBasicMaterial).opacity = 0.85 - heightFrac * 0.35;

        ic.trailTimer -= dt;
        if (ic.trailTimer <= 0) {
          ic.trailTimer = 0.04;
          this.world.spawnGhostTrailParticle(new THREE.Vector3(ic.x, ic.y + 0.8, ic.z), 0xa8f6ff);
        }

        // Active Ice Shield automatically deflects incoming threat icicles before they strike!
        if (this.iceShieldRemaining > 0 && ic.isThreat && ic.y <= ic.groundY + 2.6) {
          const deflectPos = new THREE.Vector3(ic.x, Math.max(ic.y, ic.groundY + 0.9), ic.z);
          this.world.scene.remove(ic.group);
          this.world.scene.remove(ic.shadowRing);
          this.fallingIcicles.splice(i, 1);
          this.iceShieldDeflections += 1;

          const stormMult = this.blizzardRemaining > 0 ? 2 : 1;
          const bonus = 150 * this.combo * stormMult;
          this.score += bonus;

          this.world.spawnFrostShatterBurst(
            deflectPos,
            new THREE.Vector3((Math.random() - 0.5) * 6, 7.5, -8.0),
            1.2,
          );
          this.world.spawnBurst(deflectPos, 'ice', 24);
          this.world.spawnShockwave(deflectPos, 4.0, 0x8ef8ff);
          this.world.triggerDirectionalImpactShake(deflectPos, 0.34, 22);
          this.audio.playIceShieldDeflect();
          this.ui.flashIceShieldDeflect();

          const scr = this.world.projectToScreen(deflectPos);
          if (scr.visible) {
            this.ui.spawnFloatingPopup(scr.x, scr.y, `🛡 ICICLE DEFLECTED! +${bonus}`, 'bullseye');
          }
          continue;
        }

        // Ground impact with proximity-scaled directional camera shake
        if (ic.y <= ic.groundY + 0.45) {
          const impactPos = new THREE.Vector3(ic.x, ic.groundY + 0.3, ic.z);
          this.world.scene.remove(ic.group);
          this.world.scene.remove(ic.shadowRing);
          this.fallingIcicles.splice(i, 1);

          this.world.spawnBurst(impactPos, 'ice', 18);
          this.world.spawnBurst(impactPos, 'snow', 12);
          this.world.spawnShockwave(impactPos, 3.4, ic.isThreat ? 0xff6b7a : 0x7ef6ff);
          this.audio.playIcicleCrash();
          this.world.triggerDirectionalImpactShake(impactPos, ic.isThreat ? 0.96 : 0.72, 26);

          if (ic.isThreat && this.screen === 'playing') {
            if (this.iceShieldRemaining > 0) {
              this.iceShieldDeflections += 1;
              this.audio.playIceShieldDeflect();
              this.ui.flashIceShieldDeflect();
              continue;
            }
            this.ui.flashYetiSplat();
            this.streak = 0;
            this.combo = 1;
            const w = this.world.canvas.clientWidth || window.innerWidth;
            const h = this.world.canvas.clientHeight || window.innerHeight;
            this.ui.spawnFloatingPopup(w * 0.5, h * 0.44, '❄ ICICLE SHARD BLAST! -1 SHIELD!', 'sub');
            if (this.mode === 'endless') {
              this.applyEndlessDamage('FALLING ICICLE IMPACT! -1 SHIELD');
            }
          }
        }
      }
    }
  }

  private shatterFallingIcicle(ic: ActiveFallingIcicle, idx: number): void {
    const pos = new THREE.Vector3(ic.x, ic.y, ic.z);
    const wasFalling = ic.state === 'falling';
    this.world.scene.remove(ic.group);
    this.world.scene.remove(ic.shadowRing);
    this.fallingIcicles.splice(idx, 1);

    this.hits += 1;
    this.streak += 1;
    this.combo = comboMultiplierForStreak(this.streak);
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const stormMult = this.blizzardRemaining > 0 ? 2 : 1;
    const basePts = wasFalling ? 300 : 220;
    const bonus = basePts * this.combo * stormMult;
    this.score += bonus;

    this.ui.flashReticleHit();
    this.world.spawnFrostShatterBurst(pos, new THREE.Vector3(0, -6, 0), 1.25);
    this.world.spawnBurst(pos, 'ice', 22);
    this.world.spawnShockwave(pos, 4.0, 0xa8faff);
    this.world.triggerShake(0.42);
    this.audio.playIcicleCrash();

    const scr = this.world.projectToScreen(pos);
    if (scr.visible) {
      this.ui.spawnFloatingPopup(
        scr.x,
        scr.y,
        `❄ ICICLE SHATTERED! +${bonus}${stormMult > 1 ? ' 2X' : ''}!`,
        'bullseye',
      );
    }
  }

  private handleYetiBossHit(hitPos: THREE.Vector3, damage = 1): void {
    const boss = this.yetiBoss;
    if (!boss || boss.state === 'defeated') return;

    this.hits += 1;
    this.streak += 1;
    this.combo = comboMultiplierForStreak(this.streak);
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    boss.hp = Math.max(0, boss.hp - damage);
    boss.hitFlash = 1.0;
    boss.stagger = 1.0;

    const stormMult = this.blizzardRemaining > 0 ? 2 : 1;
    const hitPoints = 150 * damage * this.combo * stormMult;
    this.score += hitPoints;

    this.ui.flashReticleHit();
    this.ui.flashBossHudHit();
    this.world.spawnBurst(hitPos, 'snow', 24);
    this.world.spawnBurst(hitPos, 'ice', 14);
    this.world.triggerShake(0.42);
    this.audio.playYetiHit();

    if (boss.hp <= 0) {
      boss.state = 'defeated';
      boss.defeatAnim = 0;
      boss.rig.heldSnowball.visible = false;
      this.yetiBossDefeatedThisMatch = true;

      const isEndless = this.mode === 'endless';
      const defeatBonus =
        (isEndless ? 1200 + this.endlessWave * 250 : 1500 + this.levelCfg.level * 25) * stormMult;
      this.score += defeatBonus;

      let shieldRestored = false;
      if (isEndless && this.endlessLives < ENDLESS_MAX_LIVES) {
        this.endlessLives += 1;
        shieldRestored = true;
      }
      if (isEndless) {
        this.nextEndlessYetiSec = this.survivalTime + Math.max(26, 38 - this.endlessWave * 1.5);
      }

      const boomPos = new THREE.Vector3(boss.x, boss.y + boss.centerOffsetY, boss.z);
      this.world.spawnBurst(boomPos, 'gold', 42);
      this.world.spawnBurst(boomPos, 'snow', 36);
      this.world.spawnBurst(boomPos, 'explosive', 28);
      this.world.spawnShockwave(boomPos, 8.5, 0xffd94a);
      this.world.spawnShockwave(boomPos, 11.2, 0x7ef6ff);
      this.world.triggerShake(0.95);
      this.audio.playYetiDefeat();
      this.audio.speakCallout('Yeti Boss Defeated! Massive Bonus!', {
        priority: 'high',
        motif: 'badge',
        pitch: 1.22,
      });

      const scr = this.world.projectToScreen(boomPos);
      if (scr.visible) {
        this.ui.spawnFloatingPopup(
          scr.x,
          scr.y,
          `★ YETI DEFEATED! +${defeatBonus}${shieldRestored ? ' +1 SHIELD!' : '!'}`,
          'bullseye',
        );
      }
      this.ui.showFriendToast({
        text: `${isEndless ? 'YETI MINI-BOSS' : 'GIANT YETI'} DEFEATED! +${ytPlayables.formatNumber(defeatBonus)} PTS`,
        subtext: isEndless
          ? shieldRestored
            ? 'FROST SHIELD RESTORED!'
            : `WAVE ${this.endlessWave} YETI CLEARED`
          : `LEVEL ${this.levelCfg.level} BOSS VICTORY`,
        accentColor: '#ffd44d',
        badge: 'KO!',
      });
    } else {
      const scr = this.world.projectToScreen(hitPos);
      if (scr.visible) {
        this.ui.spawnFloatingPopup(
          scr.x,
          scr.y,
          `+${hitPoints} YETI HIT! (${boss.hp} LEFT)`,
          damage > 1 ? 'bullseye' : 'normal',
        );
      }
    }

    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
  }

  private distPointToSegmentSq(
    p: THREE.Vector3,
    a: THREE.Vector3,
    b: THREE.Vector3,
  ): number {
    const ab = b.clone().sub(a);
    const ap = p.clone().sub(a);
    const lenSq = ab.lengthSq();
    if (lenSq < 1e-6) return ap.lengthSq();
    const t = Math.max(0, Math.min(1, ap.dot(ab) / lenSq));
    const closest = a.clone().addScaledVector(ab, t);
    return p.distanceToSquared(closest);
  }

  /** Segment distance squared in XZ plane for swept cylinder collision (ice barrier pillars) */
  private distPointToSegmentXZSq(
    cx: number,
    cz: number,
    a: THREE.Vector3,
    b: THREE.Vector3,
  ): { distSq: number; hitY: number; t: number } {
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    let t = 0;
    if (lenSq >= 1e-6) {
      t = Math.max(0, Math.min(1, ((cx - a.x) * abx + (cz - a.z) * abz) / lenSq));
    }
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const hitY = a.y + (b.y - a.y) * t;
    const dx = px - cx;
    const dz = pz - cz;
    return { distSq: dx * dx + dz * dz, hitY, t };
  }

  /**
   * Triggers dazzling 3D frost-shatter crystal particle bursts and crisp freezing/crystalline
   * sound flourishes whenever a snowball impacts at high speed, long range, or high combo.
   */
  private maybeTriggerFrostShatter(
    sb: ActiveSnowball,
    impactPos: THREE.Vector3,
    isObstacle = false,
  ): void {
    const impactSpeed = sb.vel.length();
    const travelDist = impactPos.distanceTo(sb.launchPos);
    const effectiveCombo = Math.max(sb.comboAtLaunch, this.combo);
    const isHighSpeed =
      impactSpeed >= 33.5 ||
      travelDist >= 21.0 ||
      effectiveCombo >= 3 ||
      sb.frostAtLaunch ||
      sb.powerUp === 'explosive_ice';

    if (!isHighSpeed) return;

    const speedBonus = Math.max(0, (impactSpeed - 32.0) / 14.0);
    const distBonus = Math.max(0, (travelDist - 20.0) / 18.0);
    const comboBonus = effectiveCombo >= 3 ? Math.min(0.45, (effectiveCombo - 2) * 0.12) : 0;
    const intensity = Math.min(
      1.45,
      (isObstacle ? 0.92 : 0.85) + speedBonus * 0.3 + distBonus * 0.25 + comboBonus,
    );

    this.world.spawnFrostShatterBurst(impactPos, sb.vel, intensity);
    this.audio.playFrostShatterFlourish(intensity, effectiveCombo);
  }

  private updateSnowballs(dt: number): void {
    const dragFactor = Math.exp(-AIR_DRAG * dt);
    for (let i = this.snowballs.length - 1; i >= 0; i--) {
      const sb = this.snowballs[i];
      sb.age += dt;
      sb.prevPos.copy(sb.pos);

      // Fine-tuned 3D ballistic arc: subtle air drag + crisp gravity drop + readable wind curve
      sb.vel.multiplyScalar(dragFactor);
      sb.vel.y -= this.getEffectiveGravity() * dt;
      sb.vel.x += this.wind.value * this.getEffectiveWindAccel() * dt;
      sb.pos.addScaledVector(sb.vel, dt);
      sb.mesh.position.copy(sb.pos);
      sb.mesh.rotation.x += sb.spin.x * dt;
      sb.mesh.rotation.y += sb.spin.y * dt;
      sb.mesh.rotation.z += sb.spin.z * dt;

      // Emit glowing 3D particle trails behind flying snowballs (scaling with combo x3+ & power-ups)
      sb.trailTimer -= dt;
      if (sb.trailTimer <= 0 && sb.age > 0.02) {
        const highEnergy = sb.comboAtLaunch >= 3 || sb.powerUp !== null || sb.frostAtLaunch;
        sb.trailTimer = sb.comboAtLaunch >= 5 ? 0.013 : highEnergy ? 0.017 : 0.028;
        this.world.spawnSnowballTrailParticle(
          sb.pos,
          sb.vel,
          sb.comboAtLaunch,
          sb.powerUp,
          sb.frostAtLaunch,
        );
      }

      let removeBall = false;

      // 0. Check incoming Giant Yeti Snow Boulders (mid-air intercept shatter!)
      for (let j = this.giantSnowballs.length - 1; j >= 0; j--) {
        const gs = this.giantSnowballs[j];
        const hitRad = gs.radius + 0.44;
        if (this.distPointToSegmentSq(gs.pos, sb.prevPos, sb.pos) <= hitRad * hitRad) {
          sb.hitSomething = true;
          this.maybeTriggerFrostShatter(sb, gs.pos, false);
          this.shatterGiantSnowball(gs, j);
          removeBall = true;
          break;
        }
      }

      // 0.5 Check Endless Avalanche Rolling Snowball hazards
      if (!removeBall) {
        for (let j = this.rollingSnowballs.length - 1; j >= 0; j--) {
          const rs = this.rollingSnowballs[j];
          const rsPos = new THREE.Vector3(rs.x, rs.y, rs.z);
          const hitRad = rs.radius + 0.38;
          if (this.distPointToSegmentSq(rsPos, sb.prevPos, sb.pos) <= hitRad * hitRad) {
            sb.hitSomething = true;
            this.maybeTriggerFrostShatter(sb, rsPos, false);
            if (sb.powerUp === 'explosive_ice') {
              this.detonateExplosiveIce(rsPos);
            } else {
              this.shatterRollingSnowball(rs, j);
            }
            removeBall = true;
            break;
          }
        }
      }

      // 0.75 Check Endless Avalanche Falling Icicles
      if (!removeBall) {
        for (let j = this.fallingIcicles.length - 1; j >= 0; j--) {
          const ic = this.fallingIcicles[j];
          const icPos = new THREE.Vector3(ic.x, ic.y, ic.z);
          const hitRad = ic.hitRadius + 0.36;
          if (this.distPointToSegmentSq(icPos, sb.prevPos, sb.pos) <= hitRad * hitRad) {
            sb.hitSomething = true;
            this.maybeTriggerFrostShatter(sb, icPos, false);
            if (sb.powerUp === 'explosive_ice') {
              this.detonateExplosiveIce(icPos);
            } else {
              this.shatterFallingIcicle(ic, j);
            }
            removeBall = true;
            break;
          }
        }
      }

      // 0.85 Check Volatile Floating Ice Crystal Traps (explode into glittering shrapnel!)
      if (!removeBall) {
        for (let j = this.volatileCrystals.length - 1; j >= 0; j--) {
          const vc = this.volatileCrystals[j];
          if (vc.detonated) continue;
          const vcPos = new THREE.Vector3(vc.x, vc.y, vc.z);
          const hitRad = vc.radius + 0.38;
          if (this.distPointToSegmentSq(vcPos, sb.prevPos, sb.pos) <= hitRad * hitRad) {
            sb.hitSomething = true;
            this.detonateVolatileCrystal(vc, j, 0);
            removeBall = true;
            break;
          }
        }
      }

      // 1. Check floating Power-Up Orbs
      if (!removeBall) {
        for (let j = this.powerUpOrbs.length - 1; j >= 0; j--) {
          const orb = this.powerUpOrbs[j];
          const orbPos = new THREE.Vector3(orb.x, orb.y, orb.z);
          const hitRad = orb.radius + 0.35;
          if (this.distPointToSegmentSq(orbPos, sb.prevPos, sb.pos) <= hitRad * hitRad) {
            sb.hitSomething = true;
            this.collectPowerUp(orb, j);
            removeBall = true;
            break;
          }
        }
      }

      // 2. Check Moving 3D Ice Barrier Pillars (swept XZ cylinder check so fast shots never tunnel)
      if (!removeBall) {
        for (const obs of this.obstacles) {
          const hitRad = obs.radius + 0.24;
          const { distSq, hitY, t } = this.distPointToSegmentXZSq(obs.x, obs.z, sb.prevPos, sb.pos);
          const inY = hitY >= obs.y - 0.1 && hitY <= obs.y + obs.height + 0.22;
          if (inY && distSq <= hitRad * hitRad) {
            const impactPos = sb.prevPos.clone().lerp(sb.pos, t);
            const obsCenter = new THREE.Vector3(obs.x, obs.y + obs.height * 0.5, obs.z);
            obs.hitFlash = 1.0;
            this.world.spawnBurst(impactPos, 'ice', 20);
            this.world.spawnShockwave(impactPos, 2.2, 0x9cf8ff);
            this.audio.playIceBarrierBlock();
            this.maybeTriggerFrostShatter(sb, impactPos, true);
            this.world.triggerShake(0.32);

            if (sb.powerUp === 'explosive_ice') {
              this.detonateExplosiveIce(obsCenter);
              sb.hitSomething = true;
            } else {
              const scr = this.world.projectToScreen(impactPos);
              if (scr.visible) {
                this.ui.spawnFloatingPopup(scr.x, scr.y, '❄ FROST SHATTER!', 'sub');
              }
            }
            removeBall = true;
            break;
          }
        }
      }

      // 2.5 Check Giant Yeti Boss
      if (!removeBall && this.yetiBoss && this.yetiBoss.state !== 'defeated') {
        const bossCenter = new THREE.Vector3(
          this.yetiBoss.x,
          this.yetiBoss.y + this.yetiBoss.centerOffsetY,
          this.yetiBoss.z,
        );
        const hitRad = this.yetiBoss.hitRadius + 0.34;
        if (this.distPointToSegmentSq(bossCenter, sb.prevPos, sb.pos) <= hitRad * hitRad) {
          sb.hitSomething = true;
          this.maybeTriggerFrostShatter(sb, sb.pos, false);
          if (sb.powerUp === 'explosive_ice') {
            this.detonateExplosiveIce(sb.pos);
          } else {
            this.handleYetiBossHit(sb.pos.clone(), 1);
          }
          removeBall = true;
        }
      }

      // 2.75 Check Aurora Spirit Guardian Boss (Weak-Point Star Nodes -> Ring Blockers -> Spirit Core)
      if (!removeBall && this.auroraGuardian && this.auroraGuardian.state !== 'defeated') {
        const ag = this.auroraGuardian;
        const nodePos = new THREE.Vector3();

        // First check golden-cyan Weak-Point Star Nodes on the outer stardust ring (2x CRIT!)
        for (const wn of ag.rig.weakNodes) {
          wn.mesh.getWorldPosition(nodePos);
          const weakRad = 0.88;
          if (this.distPointToSegmentSq(nodePos, sb.prevPos, sb.pos) <= weakRad * weakRad) {
            sb.hitSomething = true;
            this.maybeTriggerFrostShatter(sb, nodePos, false);
            this.handleAuroraGuardianHit(nodePos.clone(), 2, true);
            removeBall = true;
            break;
          }
        }

        // Next check swirling inner stardust ring shield blockers (deflects mistimed shots!)
        if (!removeBall) {
          for (const bn of ag.rig.blockerNodes) {
            bn.mesh.getWorldPosition(nodePos);
            const blockRad = 0.72;
            if (this.distPointToSegmentSq(nodePos, sb.prevPos, sb.pos) <= blockRad * blockRad) {
              sb.hitSomething = true;
              this.auroraGuardianRingDeflects += 1;
              this.world.spawnAuroraRingDeflectBurst(nodePos);
              this.audio.playAuroraRingDeflect();
              const scr = this.world.projectToScreen(nodePos);
              if (scr.visible) {
                this.ui.spawnFloatingPopup(scr.x, scr.y, '✦ RING DEFLECT!', 'normal');
              }
              removeBall = true;
              break;
            }
          }
        }

        // Finally check Guardian's luminous spirit core
        if (!removeBall) {
          const corePos = new THREE.Vector3(ag.x, ag.y + 0.35, ag.z);
          const coreRad = ag.coreHitRadius + 0.32;
          if (this.distPointToSegmentSq(corePos, sb.prevPos, sb.pos) <= coreRad * coreRad) {
            sb.hitSomething = true;
            this.maybeTriggerFrostShatter(sb, sb.pos, false);
            if (sb.powerUp === 'explosive_ice') {
              this.detonateExplosiveIce(sb.pos);
              this.handleAuroraGuardianHit(corePos, 2, false);
            } else {
              this.handleAuroraGuardianHit(sb.pos.clone(), 1, false);
            }
            removeBall = true;
          }
        }
      }

      // 3. Check 3D Targets
      if (!removeBall) {
        for (const t of this.targets) {
          if (t.destroyed) continue;
          const center = new THREE.Vector3(t.x, t.y + t.spec.centerOffsetY * t.scale, t.z);
          const hitRad = t.spec.hitRadius * t.scale + 0.28;
          const distSq = this.distPointToSegmentSq(center, sb.prevPos, sb.pos);
          if (distSq <= hitRad * hitRad) {
            sb.hitSomething = true;
            const dist = Math.sqrt(distSq);
            const isBullseye = dist <= hitRad * t.spec.bullseyeRatio;

            this.maybeTriggerFrostShatter(sb, center, false);
            if (this.world.isAuroraActive() && (t.kind === 'ice_ring' || t.kind === 'golden_bell')) {
              const pan = THREE.MathUtils.clamp(center.x / 11.0, -0.8, 0.8);
              this.audio.playAuroraStardustChime(pan, 0.62, false);
            }
            if (sb.powerUp === 'explosive_ice') {
              this.detonateExplosiveIce(center);
            } else {
              this.handleTargetHit(t, center, isBullseye);
            }
            removeBall = true;
            break;
          }
        }
      }

      // 4. Ground impact or expired
      const groundY = this.world.getGroundHeight(sb.pos.x, sb.pos.z);
      if (!removeBall && (sb.pos.y <= groundY + 0.12 || sb.age >= sb.maxAge || sb.pos.z < -48)) {
        if (sb.powerUp === 'explosive_ice' && sb.pos.y <= groundY + 0.2) {
          this.detonateExplosiveIce(sb.pos);
        } else {
          this.world.spawnBurst(sb.pos, 'snow', 10);
          this.audio.playSnowThud(Math.min(1, Math.abs(sb.pos.z) / 35));
          if (!sb.hitSomething && !sb.fromMultiSplit && this.screen === 'playing') {
            this.streak = 0;
            this.combo = 1;
          }
        }
        removeBall = true;
      }

      if (removeBall) {
        this.world.scene.remove(sb.mesh);
        sb.mesh.geometry.dispose();
        (sb.mesh.material as THREE.Material).dispose();
        this.snowballs.splice(i, 1);
      }
    }
  }

  /** Activates the temporary 10-second Ice Shield barrier (deflects rolling snowballs & falling icicles) */
  activateIceShield(duration = ICE_SHIELD_DURATION, burstPos?: THREE.Vector3): void {
    if (this.screen !== 'playing') return;
    this.iceShieldRemaining = Math.max(this.iceShieldRemaining, duration);
    this.audio.playIceShieldActivate();
    this.audio.speakCallout('Ice Shield active! Ten seconds of frost defense!', {
      priority: 'high',
      motif: 'powerup',
      pitch: 1.18,
    });
    if (burstPos) {
      this.world.spawnBurst(burstPos, 'ice', 28);
      this.world.spawnShockwave(burstPos, 5.2, 0x8ef8ff);
      const scr = this.world.projectToScreen(burstPos);
      if (scr.visible) {
        this.ui.spawnFloatingPopup(scr.x, scr.y, `🛡 ICE SHIELD! ${Math.round(duration)}s!`, 'bullseye');
      }
    }
    this.world.triggerShake(0.36);
    this.ui.showFriendToast({
      text: `ICE SHIELD ACTIVE — ${Math.round(duration)}s`,
      subtext: 'DEFLECTS ROLLING SNOWBALLS & FALLING ICICLES',
      accentColor: '#88f4ff',
      badge: '🛡 10s',
    });
    this.syncPublicState();
    this.ui.updateHud(this.handle.state);
  }

  private collectPowerUp(orb: ActivePowerUpOrb, idx: number): void {
    const pos = new THREE.Vector3(orb.x, orb.y, orb.z);
    this.world.scene.remove(orb.group);
    this.powerUpOrbs.splice(idx, 1);

    if (orb.kind === 'ice_shield') {
      this.activateIceShield(ICE_SHIELD_DURATION, pos);
      return;
    }

    if (orb.kind === 'frost_clock') {
      this.frostClockRemaining = FROST_CLOCK_DURATION;
      this.throwCooldown = 0;
      this.audio.setFrostClockMusicMode(true);
      this.audio.playFrostClockFreeze();
      this.audio.speakCallout('Frost Clock Freeze! Rapid fire!', {
        priority: 'high',
        motif: 'powerup',
        pitch: 1.22,
      });
      this.world.spawnFrostClockShatter(pos);
      this.world.triggerShake(0.62);

      const scr = this.world.projectToScreen(pos);
      if (scr.visible) {
        this.ui.spawnFloatingPopup(scr.x, scr.y, '❄ FROST CLOCK! 5s FREEZE!', 'bullseye');
      }
      this.ui.showFriendToast({
        text: 'TIME FROZEN — UNLIMITED RAPID-FIRE!',
        subtext: 'FROST CLOCK ACTIVATED • 5.0s',
        accentColor: '#5eeeff',
        badge: '❄ 5s',
      });
      const save = platform.getSave();
      this.evaluateAchievements({
        lifetimeFrostClocks: save.lifetimeFrostClocks + 1,
      });
      this.syncPublicState();
      this.ui.updateHud(this.handle.state);
      return;
    }

    const bonusShots = this.hasDailyMutator('double_powerups') ? 4 : 3;
    this.powerUp = { kind: orb.kind, shotsLeft: bonusShots };
    this.audio.playPowerUpCollect(orb.kind);
    this.audio.speakCallout(
      orb.kind === 'explosive_ice' ? 'Explosive Ice! Boom!' : 'Multi-Split! Triple snowballs!',
      {
        priority: 'high',
        motif: 'powerup',
        pitch: 1.2,
      },
    );
    this.world.spawnBurst(pos, orb.kind === 'explosive_ice' ? 'explosive' : 'gold', 22);
    this.world.triggerShake(0.42);

    const scr = this.world.projectToScreen(pos);
    if (scr.visible) {
      this.ui.spawnFloatingPopup(
        scr.x,
        scr.y,
        orb.kind === 'explosive_ice' ? `❄ EXPLOSIVE ICE x${bonusShots}!` : `✦ MULTI-SPLIT x${bonusShots}!`,
        'bullseye',
      );
    }
  }

  private detonateExplosiveIce(center: THREE.Vector3): void {
    this.audio.playExplosiveIce();
    this.world.spawnBurst(center, 'explosive', 32);
    this.world.spawnShockwave(center, 6.8, 0x7ef4ff);
    this.world.triggerShake(0.76);

    const blastRadius = 6.8;
    let hitAny = false;

    // Shatter any incoming Giant Yeti Snow Boulders caught in the blast
    for (let j = this.giantSnowballs.length - 1; j >= 0; j--) {
      const gs = this.giantSnowballs[j];
      if (gs.pos.distanceTo(center) <= blastRadius + gs.radius) {
        this.shatterGiantSnowball(gs, j);
        hitAny = true;
      }
    }

    // Shatter any Rolling Snowball hazards caught in the blast
    for (let j = this.rollingSnowballs.length - 1; j >= 0; j--) {
      const rs = this.rollingSnowballs[j];
      if (new THREE.Vector3(rs.x, rs.y, rs.z).distanceTo(center) <= blastRadius + rs.radius) {
        this.shatterRollingSnowball(rs, j);
        hitAny = true;
      }
    }

    // Shatter any Falling Icicles caught in the blast
    for (let j = this.fallingIcicles.length - 1; j >= 0; j--) {
      const ic = this.fallingIcicles[j];
      if (new THREE.Vector3(ic.x, ic.y, ic.z).distanceTo(center) <= blastRadius + ic.hitRadius) {
        this.shatterFallingIcicle(ic, j);
        hitAny = true;
      }
    }

    // Deal 2 damage to the Giant Yeti Boss if caught in Explosive Ice blast!
    if (this.yetiBoss && this.yetiBoss.state !== 'defeated') {
      const bossCenter = new THREE.Vector3(
        this.yetiBoss.x,
        this.yetiBoss.y + this.yetiBoss.centerOffsetY,
        this.yetiBoss.z,
      );
      if (bossCenter.distanceTo(center) <= blastRadius + this.yetiBoss.hitRadius) {
        this.handleYetiBossHit(bossCenter, 2);
        hitAny = true;
      }
    }

    for (const t of this.targets) {
      if (t.destroyed) continue;
      const tCenter = new THREE.Vector3(t.x, t.y + t.spec.centerOffsetY * t.scale, t.z);
      if (tCenter.distanceTo(center) <= blastRadius) {
        // Explosive Ice shatters armor instantly!
        t.hp = 1;
        this.handleTargetHit(t, tCenter, true, true);
        hitAny = true;
      }
    }
    if (!hitAny && this.screen === 'playing') {
      this.streak = 0;
      this.combo = 1;
    }
  }

  /**
   * Spawns a Volatile Floating Ice Crystal trap in the arena.
   * Mid/far crystals can be detonated to clear nearby targets for bonus points;
   * close crystals carry a volatile frostback risk that briefly chills the player unless Ice Shield is active.
   */
  spawnVolatileCrystal(forceNearPlayer?: boolean): void {
    if (this.screen !== 'playing') return;

    const nearPlayer =
      forceNearPlayer !== undefined ? forceNearPlayer : Math.random() < 0.28;

    let x: number;
    let z: number;
    if (nearPlayer) {
      x = (Math.random() - 0.5) * 7.2;
      z = -8.8 - Math.random() * 2.8; // close enough to trigger frostback chill!
    } else {
      // Favor near/mid target lanes so players can time shrapnel blasts to clear clusters
      const laneIdx = Math.random() < 0.62 ? 1 : 0;
      const lane = DEPTH_LANES_3D[laneIdx];
      x = (Math.random() - 0.5) * (lane.xHalfSpan * 1.45);
      z = lane.z + (Math.random() - 0.5) * 2.4;
    }

    const gy = this.world.getGroundHeight(x, z);
    const baseY = gy + (nearPlayer ? 2.15 + Math.random() * 0.7 : 2.35 + Math.random() * 1.45);
    const { group, coreMat, ringMat, shardsGroup } = this.world.createVolatileCrystalMesh(nearPlayer);
    group.position.set(x, baseY, z);
    this.world.scene.add(group);

    this.volatileCrystals.push({
      group,
      coreMat,
      ringMat,
      shardsGroup,
      x,
      y: baseY,
      z,
      baseY,
      radius: 1.05,
      nearPlayer,
      phase: Math.random() * Math.PI * 2,
      age: 0,
      lifetime: nearPlayer ? 11.5 : 15.0,
      detonated: false,
    });
  }

  private updateVolatileCrystals(dt: number): void {
    const timeScale = this.frostClockRemaining > 0 ? 0.35 : 1.0;
    const scaledDt = dt * timeScale;

    for (let i = this.volatileCrystals.length - 1; i >= 0; i--) {
      const vc = this.volatileCrystals[i];
      if (vc.detonated) {
        this.world.scene.remove(vc.group);
        this.volatileCrystals.splice(i, 1);
        continue;
      }

      vc.age += scaledDt;
      if (vc.age >= vc.lifetime) {
        this.world.scene.remove(vc.group);
        this.volatileCrystals.splice(i, 1);
        continue;
      }

      // Gentle vertical bobbing + crystalline rotation & pulsing neon core
      const bob = Math.sin(this.elapsed * 2.3 + vc.phase) * 0.34;
      vc.y = vc.baseY + bob;
      vc.group.position.set(vc.x, vc.y, vc.z);
      vc.group.rotation.y += scaledDt * 1.25;
      vc.shardsGroup.rotation.y -= scaledDt * 2.4;
      vc.shardsGroup.rotation.z = Math.sin(this.elapsed * 1.8 + vc.phase) * 0.25;

      const ring = vc.group.getObjectByName('volatileRing');
      if (ring) {
        ring.rotation.x += scaledDt * 1.9;
        ring.rotation.y += scaledDt * 1.3;
      }

      // Smoothly shift emissive core glow between icy cyan, violet, and neon magenta
      const pulse = 0.78 + 0.35 * Math.sin(this.elapsed * (vc.nearPlayer ? 6.5 : 3.8) + vc.phase);
      vc.coreMat.emissiveIntensity = (vc.nearPlayer ? 1.75 : 1.35) * pulse;
      vc.ringMat.opacity = 0.62 + 0.3 * Math.sin(this.elapsed * 5.0 + vc.phase);

      // Gentle elastic pop-in and fade-out scale
      const spawnScale = Math.min(1, vc.age / 0.28);
      const fadeScale = vc.age > vc.lifetime - 0.6 ? Math.max(0.05, (vc.lifetime - vc.age) / 0.6) : 1;
      vc.group.scale.setScalar(spawnScale * fadeScale);
    }
  }

  private detonateVolatileCrystal(
    vc: ActiveVolatileCrystal,
    idx: number,
    chainDepth: number,
  ): void {
    if (vc.detonated) return;
    vc.detonated = true;
    const center = new THREE.Vector3(vc.x, vc.y, vc.z);
    this.world.scene.remove(vc.group);
    if (idx >= 0 && idx < this.volatileCrystals.length && this.volatileCrystals[idx] === vc) {
      this.volatileCrystals.splice(idx, 1);
    }

    this.audio.playVolatileCrystalShatter(chainDepth);
    this.world.spawnVolatileCrystalShatter(center);
    this.world.triggerDirectionalImpactShake(center, 0.72, 30);

    const stormMult = this.blizzardRemaining > 0 ? 2 : 1;
    let clearedCount = 0;

    // 1. Clear nearby targets in shrapnel blast radius for bonus points!
    for (const t of this.targets) {
      if (t.destroyed) continue;
      const tCenter = new THREE.Vector3(t.x, t.y + t.spec.centerOffsetY * t.scale, t.z);
      if (tCenter.distanceTo(center) <= CRYSTAL_BLAST_RADIUS) {
        t.hp = 1;
        this.handleTargetHit(t, tCenter, true, true);
        clearedCount += 1;
      }
    }

    // 2. Shatter nearby hazards (rolling snowballs, falling icicles, giant Yeti snowballs)
    for (let j = this.giantSnowballs.length - 1; j >= 0; j--) {
      const gs = this.giantSnowballs[j];
      if (gs.pos.distanceTo(center) <= CRYSTAL_BLAST_RADIUS + gs.radius) {
        this.shatterGiantSnowball(gs, j);
        clearedCount += 1;
      }
    }
    for (let j = this.rollingSnowballs.length - 1; j >= 0; j--) {
      const rs = this.rollingSnowballs[j];
      if (new THREE.Vector3(rs.x, rs.y, rs.z).distanceTo(center) <= CRYSTAL_BLAST_RADIUS + rs.radius) {
        this.shatterRollingSnowball(rs, j);
        clearedCount += 1;
      }
    }
    for (let j = this.fallingIcicles.length - 1; j >= 0; j--) {
      const ic = this.fallingIcicles[j];
      if (new THREE.Vector3(ic.x, ic.y, ic.z).distanceTo(center) <= CRYSTAL_BLAST_RADIUS + ic.hitRadius) {
        this.shatterFallingIcicle(ic, j);
        clearedCount += 1;
      }
    }

    // 3. Damage Giant Yeti Boss or Aurora Spirit Guardian if caught in crystal shrapnel
    if (this.yetiBoss && this.yetiBoss.state !== 'defeated') {
      const bossCenter = new THREE.Vector3(
        this.yetiBoss.x,
        this.yetiBoss.y + this.yetiBoss.centerOffsetY,
        this.yetiBoss.z,
      );
      if (bossCenter.distanceTo(center) <= CRYSTAL_BLAST_RADIUS + this.yetiBoss.hitRadius) {
        this.handleYetiBossHit(bossCenter, 2);
        clearedCount += 1;
      }
    }
    if (this.auroraGuardian && this.auroraGuardian.state !== 'defeated') {
      const gCenter = new THREE.Vector3(
        this.auroraGuardian.x,
        this.auroraGuardian.y + 0.35,
        this.auroraGuardian.z,
      );
      if (gCenter.distanceTo(center) <= CRYSTAL_BLAST_RADIUS + this.auroraGuardian.coreHitRadius) {
        this.handleAuroraGuardianHit(gCenter, 2, false);
        clearedCount += 1;
      }
    }

    // 4. Chain-detonate any other volatile crystal within blast radius
    if (chainDepth < 3) {
      for (let j = this.volatileCrystals.length - 1; j >= 0; j--) {
        const other = this.volatileCrystals[j];
        if (other.detonated) continue;
        const otherPos = new THREE.Vector3(other.x, other.y, other.z);
        if (otherPos.distanceTo(center) <= CRYSTAL_BLAST_RADIUS) {
          this.detonateVolatileCrystal(other, j, chainDepth + 1);
        }
      }
    }

    // Track Aurora Crystal Challenge progress (any crystal shattered while challenge is active counts!)
    if (this.crystalChallengeActive) {
      this.crystalChallengeShattered = Math.min(
        this.crystalChallengeTargetCount,
        this.crystalChallengeShattered + 1,
      );
      const pan = THREE.MathUtils.clamp(center.x / 11.0, -0.8, 0.8);
      this.audio.playAuroraStardustChime(pan, 0.72, false);
      if (this.crystalChallengeShattered >= this.crystalChallengeTargetCount) {
        this.completeAuroraCrystalChallenge(center);
      }
    }

    // Award crystal shatter bonus points
    const shatterBonus = (150 + clearedCount * 150) * Math.max(1, this.combo) * stormMult;
    this.score += shatterBonus;
    this.hits += 1;
    if (this.mode === 'endless') {
      this.addCompanionXp(14 + clearedCount * 8);
    }

    const scr = this.world.projectToScreen(center);
    if (scr.visible) {
      const label =
        clearedCount > 0
          ? `✦ CRYSTAL SHRAPNEL! +${shatterBonus}`
          : `✦ CRYSTAL SHATTER! +${shatterBonus}`;
      this.ui.spawnFloatingPopup(scr.x, scr.y, label, 'bullseye');
    }

    // 5. Close-range volatile frostback: briefly chill the player unless Ice Shield is active (never on Challenge Crystals)
    const distToPlayer = center.distanceTo(this.world.camera.position);
    if (!vc.isChallengeCrystal && (vc.nearPlayer || vc.z > -12.5 || distToPlayer < 12.8)) {
      if (this.iceShieldRemaining > 0) {
        this.iceShieldDeflections += 1;
        this.audio.playIceShieldDeflect();
        this.ui.flashIceShieldDeflect();
        this.ui.showFriendToast({
          text: 'ICE SHIELD DEFLECTED FROSTBACK!',
          subtext: 'ZERO CHILL PENALTY',
          accentColor: '#88f4ff',
          badge: '🛡 BLOCK',
        });
      } else {
        this.playerChillRemaining = Math.max(this.playerChillRemaining, CRYSTAL_CHILL_DURATION);
        this.audio.playFrostbackChill();
        this.ui.flashCrystalChill();
        this.ui.showFriendToast({
          text: 'FROSTBACK CHILL! THROW SLOWED',
          subtext: 'TOO CLOSE TO VOLATILE CRYSTAL — 2.4s CHILL',
          accentColor: '#c084ff',
          badge: '❄ CHILL',
        });
      }
    }

    this.syncPublicState();
  }

  private handleTargetHit(
    target: ActiveTarget,
    hitPos: THREE.Vector3,
    isBullseye: boolean,
    fromExplosion = false,
  ): void {
    this.hits += 1;
    this.ui.flashReticleHit();
    const stormMult = this.blizzardRemaining > 0 ? 2 : 1;

    // Armored target takes 2 hits (unless shattered by Explosive Ice)
    if (target.hp > 1 && !fromExplosion) {
      target.hp -= 1;
      target.wobble = 1.0;
      if (target.armorMesh) {
        target.group.remove(target.armorMesh);
        target.armorMesh = null;
      }
      this.world.spawnBurst(hitPos, 'ice', 18);
      this.audio.playArmorCrack();
      this.world.triggerShake(0.32);
      const armorBonus = 75 * this.combo * stormMult;
      this.score += armorBonus;
      const scr = this.world.projectToScreen(hitPos);
      if (scr.visible) {
        this.ui.spawnFloatingPopup(
          scr.x,
          scr.y,
          `+${armorBonus} ARMOR CRACKED!${stormMult > 1 ? ' 2X' : ''}`,
          'sub',
        );
      }
      return;
    }

    target.destroyed = true;
    target.hitAnim = 0;

    const prevCombo = this.combo;
    this.streak += 1;
    this.combo = comboMultiplierForStreak(this.streak);
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    if (isBullseye) this.bullseyes += 1;
    const isGoldenBell = target.kind === 'golden_bell';
    if (isGoldenBell) this.goldenBellsHit += 1;

    const base = isBullseye ? target.spec.bullseyePoints : target.spec.basePoints;
    const armorBonus = target.maxHp > 1 ? 120 : 0;
    const isLongShot = !fromExplosion && target.z <= -24.0;
    const isWindTrickShot = !fromExplosion && Math.abs(this.wind.value) >= 0.35 && target.z <= -19.5;
    const trickBonus = isWindTrickShot ? 120 : isLongShot ? 100 : 0;
    const gained = (base + armorBonus + trickBonus) * this.combo * stormMult;
    this.score += gained;

    // Award Pip companion XP in Endless Avalanche from player hits & combo streaks
    if (this.mode === 'endless') {
      const hitXp = 14 + (isBullseye || isGoldenBell ? 8 : 0) + (this.combo >= 2 ? this.combo * 3 : 0);
      this.addCompanionXp(hitXp);
    }

    // 3D Impact shatter/burst particles & crisp shockwave rings
    if (isGoldenBell) {
      this.world.spawnBurst(hitPos, 'gold', 34);
      this.world.spawnBurst(hitPos, 'snow', 10);
      this.world.spawnShockwave(hitPos, 4.8, 0xffd94a);
    } else if (target.kind === 'ice_ring') {
      this.world.spawnBurst(hitPos, 'ice', 24);
      this.world.spawnShockwave(hitPos, 3.2, 0x7ef6ff);
    } else if (isBullseye) {
      this.world.spawnBurst(hitPos, 'gold', 22);
      this.world.spawnBurst(hitPos, 'snow', 12);
      this.world.spawnShockwave(hitPos, 3.4, 0xffe46b);
    } else {
      this.world.spawnBurst(hitPos, 'snow', 20);
      this.world.spawnBurst(hitPos, 'ice', 6);
    }

    const comboStepUp = this.combo >= 3 && this.combo > prevCombo;
    if (!fromExplosion) {
      const comboBonusShake = this.combo >= 3 ? Math.min(0.18, (this.combo - 2) * 0.05) : 0;

      if (isGoldenBell) {
        this.audio.playGoldenBellChime(this.combo);
        this.world.triggerShake(Math.min(0.88, 0.68 + comboBonusShake));
      } else {
        this.audio.play(isBullseye ? 'sfx_bullseye' : 'sfx_hit', 0.65);
        this.audio.playHitFlourish(this.combo, isBullseye);
        const baseShake = isBullseye ? 0.5 : 0.24;
        this.world.triggerShake(Math.min(0.8, baseShake + comboBonusShake + (comboStepUp ? 0.1 : 0)));
      }
      if (this.combo >= 3 && (comboStepUp || this.streak % 3 === 0)) {
        this.audio.play('sfx_combo', 0.55);
      }
    }

    // Cheerful announcer callouts for high combo streaks!
    if (comboStepUp) {
      if (this.combo >= 6) {
        this.audio.speakCallout('Unstoppable! x6 Frost Legend!', {
          priority: 'high',
          motif: 'combo',
          pitch: 1.26,
        });
      } else if (this.combo === 5) {
        this.audio.speakCallout('x5 Frost Streak! Unstoppable!', {
          priority: 'high',
          motif: 'combo',
          pitch: 1.24,
        });
      } else if (this.combo === 4) {
        this.audio.speakCallout('Quad Frost Combo! Amazing!', {
          priority: 'normal',
          motif: 'combo',
          pitch: 1.2,
        });
      } else if (this.combo === 3) {
        this.audio.speakCallout('Triple Streak! Keep it going!', {
          priority: 'normal',
          motif: 'combo',
          pitch: 1.18,
        });
      }
    }

    // Mid-game achievement checks (score milestones, high combo, golden bells)
    const save = platform.getSave();
    const patch: Partial<SaveData> = {};
    let shouldCheck = false;
    if (this.score > save.bestScore && this.score >= 1500) {
      patch.bestScore = this.score;
      shouldCheck = true;
    }
    if (this.mode === 'daily' && this.score > save.bestDailyScore && this.score >= 2500) {
      patch.bestDailyScore = this.score;
      shouldCheck = true;
    }
    if (this.combo >= 5 && this.combo > save.bestCombo) {
      patch.bestCombo = this.combo;
      shouldCheck = true;
    }
    if (isGoldenBell) {
      patch.lifetimeGoldenBells = save.lifetimeGoldenBells + 1;
      shouldCheck = true;
    }
    if (shouldCheck) {
      this.evaluateAchievements(patch);
    }

    const scr = this.world.projectToScreen(hitPos);
    if (scr.visible) {
      const stormTag = stormMult > 1 ? ' 2X' : '';
      const trickTag = isWindTrickShot ? ' WIND CURVE!' : isLongShot ? ' LONG SHOT!' : '';
      const label = isGoldenBell
        ? `★ +${gained} GOLDEN BELL${stormTag}!`
        : isBullseye
          ? `+${gained} BULLSEYE${trickTag}${stormTag}!`
          : `+${gained}${this.combo > 1 ? ` x${this.combo}` : ''}${trickTag}${stormTag}`;
      this.ui.spawnFloatingPopup(
        scr.x,
        scr.y,
        label,
        isGoldenBell || isBullseye || stormMult > 1 || trickBonus > 0 ? 'bullseye' : 'normal',
      );
    }
  }

  finishRound(): void {
    if (this.screen !== 'playing') return;
    const survivedBlizzardAtEnd = this.blizzardRemaining > 0;
    this.screen = 'gameover';
    this.roundsCompletedSinceAd++;
    this.frostClockRemaining = 0;
    this.blizzardRemaining = 0;
    this.audio.setFrostClockMusicMode(false);
    this.audio.setGameplayMusicActive(false);

    if (this.mode === 'endless') {
      this.levelCleared = this.survivalTime >= 60;
      this.starsEarned =
        this.survivalTime >= 180 ? 3 : this.survivalTime >= 120 ? 2 : this.survivalTime >= 60 ? 1 : 0;
      if (this.survivalTime >= 60) {
        this.audio.playLevelClear();
      } else {
        this.audio.play('sfx_finish', 0.65);
      }
      const res = platform.recordEndlessResult(
        this.score,
        this.survivalTime,
        this.maxCombo,
        this.hits,
      );
      this.endlessNewBest = res.isNewBest;
      this.evaluateAchievements(
        survivedBlizzardAtEnd
          ? { lifetimeBlizzardsSurvived: res.save.lifetimeBlizzardsSurvived + 1 }
          : undefined,
      );
      this.ui.syncSaveToTitle(
        platform.getSave(),
        platform.getTotalStars(),
        this.dailyCfg,
        platform.getDailyBestScore(this.dailyCfg.dateKey),
      );
      this.syncPublicState();
      platform.syncBestScoreToYouTube(platform.getSave().bestScore);
      this.ui.showSummary(
        this.handle.state,
        this.dailyCfg,
        ytPlayables.isInPlayablesEnv() && !this.rewardedUsedThisRound,
      );
      return;
    }

    this.levelCleared = this.score >= this.levelCfg.targetScore;
    if (this.levelCleared) {
      this.starsEarned =
        this.score >= this.levelCfg.star3Score
          ? 3
          : this.score >= this.levelCfg.star2Score
            ? 2
            : 1;
      this.audio.playLevelClear();
    } else {
      this.starsEarned = 0;
      this.audio.play('sfx_finish', 0.65);
    }

    if (this.mode === 'daily') {
      const res = platform.recordDailyResult(
        this.dailyCfg.dateKey,
        this.score,
        this.maxCombo,
        this.hits,
      );
      this.dailyNewBest = res.isNewBest;
      this.evaluateAchievements(
        survivedBlizzardAtEnd
          ? { lifetimeBlizzardsSurvived: res.save.lifetimeBlizzardsSurvived + 1 }
          : undefined,
      );
      this.ui.syncSaveToTitle(
        platform.getSave(),
        platform.getTotalStars(),
        this.dailyCfg,
        res.dailyBest,
      );
    } else {
      const updatedSave = platform.recordLevelResult(
        this.levelCfg.level,
        this.score,
        this.maxCombo,
        this.hits,
        this.starsEarned,
        this.levelCleared,
      );
      this.evaluateAchievements(
        survivedBlizzardAtEnd
          ? { lifetimeBlizzardsSurvived: updatedSave.lifetimeBlizzardsSurvived + 1 }
          : undefined,
      );
      this.ui.syncSaveToTitle(
        platform.getSave(),
        platform.getTotalStars(),
        this.dailyCfg,
        platform.getDailyBestScore(this.dailyCfg.dateKey),
      );
    }

    this.syncPublicState();
    platform.syncBestScoreToYouTube(platform.getSave().bestScore);
    this.ui.showSummary(
      this.handle.state,
      this.dailyCfg,
      ytPlayables.isInPlayablesEnv() && !this.rewardedUsedThisRound && !this.levelCleared,
    );
  }

  private buildPublicState(): GamePublicState {
    const save = platform.getSave();
    const dailyBest = Math.max(
      platform.getDailyBestScore(this.dailyCfg.dateKey),
      this.mode === 'daily' ? this.score : 0,
    );
    const endlessBest = Math.max(
      save.bestEndlessScore,
      this.mode === 'endless' ? this.score : 0,
    );
    const endlessBestSurv = Math.max(
      save.bestEndlessSurvivalSec,
      this.mode === 'endless' ? Math.floor(this.survivalTime) : 0,
    );

    const dailyGhosts: DailyGhostState[] = this.dailyGhosts.map((g) => ({
      id: g.profile.id,
      name: g.profile.name,
      color: g.profile.color,
      score: g.score,
      progress: Number(g.progress.toFixed(3)),
      overtaken: g.overtaken,
    }));

    let rivals: RivalEntry[];
    if (this.mode === 'daily' && this.dailyGhosts.length > 0) {
      rivals = [
        ...this.dailyGhosts.map((g) => ({
          id: g.profile.id,
          name: g.profile.name,
          score: g.score,
          color: g.profile.color,
          isPlayer: false,
        })),
        {
          id: 'player',
          name: 'YOU',
          score: this.score,
          color: '#ffffff',
          isPlayer: true,
        },
      ];
      rivals.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.isPlayer ? -1 : b.isPlayer ? 1 : 0;
      });
    } else {
      rivals = this.rivals.getStandings(this.score);
    }

    const yetiBoss: YetiBossState = this.yetiBoss
      ? {
          active: this.yetiBoss.state !== 'defeated',
          hp: this.yetiBoss.hp,
          maxHp: this.yetiBoss.maxHp,
          defeated: this.yetiBossDefeatedThisMatch,
          throwing: this.yetiBoss.state === 'windup' || this.yetiBoss.state === 'throw',
          incomingSnowballs: this.giantSnowballs.length,
          level: this.mode === 'endless' ? this.endlessWave : this.levelCfg.level,
        }
      : {
          active: false,
          hp: 0,
          maxHp: 0,
          defeated: this.yetiBossDefeatedThisMatch,
          throwing: false,
          incomingSnowballs: this.giantSnowballs.length,
          level: this.mode === 'endless' ? this.endlessWave : this.levelCfg.level,
        };

    const auroraGuardian: AuroraGuardianState = this.auroraGuardian
      ? {
          active: this.auroraGuardian.state !== 'defeated',
          hp: this.auroraGuardian.hp,
          maxHp: this.auroraGuardian.maxHp,
          defeated: this.auroraGuardian.state === 'defeated',
          defeatedCount: this.auroraGuardianDefeatedCount,
          ringDeflects: this.auroraGuardianRingDeflects,
          weakPointHits: this.auroraGuardianWeakPointHits,
        }
      : {
          active: false,
          hp: 0,
          maxHp: 0,
          defeated: false,
          defeatedCount: this.auroraGuardianDefeatedCount,
          ringDeflects: this.auroraGuardianRingDeflects,
          weakPointHits: this.auroraGuardianWeakPointHits,
        };

    const auroraCrystalChallenge: AuroraCrystalChallengeState = {
      active: this.crystalChallengeActive,
      waveNumber: this.crystalChallengeWaveNum,
      shattered: this.crystalChallengeShattered,
      targetCount: this.crystalChallengeTargetCount,
      timeRemaining: Number(this.crystalChallengeTimeLeft.toFixed(2)),
      duration: this.crystalChallengeDuration,
      completedCount: this.crystalChallengeCompletedCount,
    };

    return {
      screen: this.screen,
      mode: this.mode,
      dailyDateKey: this.dailyCfg.dateKey,
      dailySeedCode: this.dailyCfg.seedCode,
      dailyMutators: this.dailyCfg.mutators.map((m) => m.id),
      dailyBestScore: dailyBest,
      dailyNewBest: this.dailyNewBest,
      survivalTime: Number(this.survivalTime.toFixed(2)),
      endlessWave: this.endlessWave,
      endlessSpeedMult: this.getEndlessSpeedMult(),
      endlessStormCount: this.endlessStormCount,
      nextEndlessStormIn:
        this.mode === 'endless' ? Math.max(0, Number((this.nextEndlessStormSec - this.survivalTime).toFixed(1))) : 0,
      bestEndlessScore: endlessBest,
      bestEndlessSurvivalSec: endlessBestSurv,
      endlessNewBest: this.endlessNewBest,
      level: this.levelCfg.level,
      totalLevels: TOTAL_LEVELS,
      unlockedLevel: save.unlockedLevel,
      zoneName: this.mode === 'endless' ? 'Aurora Borealis Night' : this.levelCfg.zone.name,
      targetScore: this.levelCfg.targetScore,
      levelCleared: this.levelCleared,
      starsEarned: this.starsEarned,
      score: this.score,
      bestScore: Math.max(save.bestScore, this.score),
      lives: this.mode === 'endless' ? this.endlessLives : 3,
      timeLeft: Number(this.timeLeft.toFixed(2)),
      frostClockRemaining: Number(this.frostClockRemaining.toFixed(2)),
      frostClockActive: this.frostClockRemaining > 0,
      iceShieldRemaining: Number(this.iceShieldRemaining.toFixed(2)),
      iceShieldActive: this.iceShieldRemaining > 0,
      iceShieldDeflections: this.iceShieldDeflections,
      cameraTrauma: Number(this.world.getShakeTrauma().toFixed(3)),
      blizzardActive: this.blizzardRemaining > 0,
      blizzardRemaining: Number(this.blizzardRemaining.toFixed(2)),
      stormIntensity: Number(this.world.getBlizzardIntensity().toFixed(3)),
      avalancheFreezeIntensity: Number(this.avalancheFreezeIntensity.toFixed(3)),
      auroraActive: this.world.isAuroraActive(),
      auroraNightMode: this.world.isAuroraNightMode(),
      playerChilled: this.playerChillRemaining > 0,
      playerChillRemaining: Number(this.playerChillRemaining.toFixed(2)),
      companionEnabled: this.companionEnabled,
      companionState: this.world.getCompanionState(this.screen === 'playing', this.combo),
      companionAssists: this.companionAssists,
      companionLevel: this.companionLevel,
      companionXp: Math.round(this.companionXp),
      companionNextLevelXp: this.getCompanionNextLevelXp(),
      companionBonusMult: this.getCompanionBonusMultiplier(),
      windAudioIntensity: this.audio.getWindAudioTelemetry().intensity,
      windAudioPan: this.audio.getWindAudioTelemetry().pan,
      frostBreathActive: this.world.getFrostBreathState().active,
      frostBreathTier: this.world.getFrostBreathState().tier,
      frostBreathParticles: this.world.getFrostBreathState().particles,
      frostBreathExhales: this.world.getFrostBreathState().exhales,
      pointMultiplier: this.blizzardRemaining > 0 ? 2 : 1,
      combo: this.combo,
      maxCombo: this.maxCombo,
      streak: this.streak,
      hits: this.hits,
      shots: this.shots,
      bullseyes: this.bullseyes,
      goldenBellsHit: this.goldenBellsHit,
      accuracy: this.shots > 0 ? Math.min(1, this.hits / this.shots) : 0,
      activeTargets: this.targets.filter((t) => !t.destroyed).length,
      activePowerUpOrbs: this.powerUpOrbs.length,
      activeObstacles: this.obstacles.length,
      activeRollingSnowballs: this.rollingSnowballs.length,
      activeFallingIcicles: this.fallingIcicles.length,
      activeVolatileCrystals: this.volatileCrystals.filter((vc) => !vc.detonated).length,
      powerUp: { ...this.powerUp },
      wind: { ...this.wind },
      lockedTarget: this.lockedTargetLabel,
      equippedSkin: save.equippedSkin,
      equippedHudFrame: save.equippedHudFrame,
      equippedAvatarHat: save.equippedAvatarHat,
      equippedAvatarCostume: save.equippedAvatarCostume,
      photoModeOpen: this.photoMode.isPhotoModeOpen(),
      unlockedAchievements: save.unlockedAchievements,
      player: {
        aimX: Number(this.aimNdcX.toFixed(3)),
        aimY: Number(this.aimNdcY.toFixed(3)),
        muted: this.audio.isMuted(),
      },
      rivals,
      dailyGhosts,
      yetiBoss,
      auroraGuardian,
      auroraCrystalChallenge,
    };
  }

  private syncPublicState(): void {
    this.handle.state = this.buildPublicState();
  }

  private simStep(seconds: number): void {
    const fixedDt = 1 / 60;
    const steps = Math.max(1, Math.round(seconds / fixedDt));
    for (let i = 0; i < steps; i++) {
      this.updateStep(fixedDt);
    }
    this.syncPublicState();
  }

  private startLoop(): void {
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      this.timer.update(now);
      const dt = Math.min(0.05, Math.max(0.001, this.timer.getDelta()));
      if (!this.paused) {
        this.updateStep(dt);
      }
      this.world.render();
      ytPlayables.notifyFirstFrameReady();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.unsubscribeAutoSave();
    this.unsubscribeYtAudio();
    this.unsubscribeYtPause();
    this.unsubscribeYtResume();
    document.removeEventListener('visibilitychange', this.visibilityListener);
    platform.flushSave();
    this.audio.destroy();
  }
}
