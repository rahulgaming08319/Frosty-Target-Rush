import {
  ACHIEVEMENTS,
  ACHIEVEMENT_MAP,
  HUD_FRAMES,
  SNOWBALL_SKINS,
  isHudFrameUnlocked,
  isSkinUnlocked,
} from './achievements';
import {
  AVATAR_COSTUMES,
  AVATAR_COSTUME_MAP,
  AVATAR_HATS,
  AVATAR_HAT_MAP,
  drawFrostSpiritToCanvas,
  drawSnowAvatarToCanvas,
  isAvatarCostumeUnlocked,
  isAvatarHatUnlocked,
} from './avatar';
import { DAILY_MUTATORS, buildDailyLeaderboard } from './daily';
import { TOTAL_LEVELS, WINTER_ZONES, getLevelConfig } from './levels';
import {
  AchievementDef,
  ActivePowerUpState,
  AuroraCrystalChallengeState,
  AuroraGuardianState,
  AvatarCostumeId,
  AvatarHatId,
  DailyChallengeConfig,
  DailyLeaderboardEntry,
  FriendToastEvent,
  GamePublicState,
  HudFrameId,
  RivalEntry,
  SaveData,
  SnowballSkinId,
  YetiBossState,
} from './types';
import { ytPlayables } from './ytPlayables';

interface FloatingPopup {
  el: HTMLDivElement;
  age: number;
  maxAge: number;
  x: number;
  y: number;
}

export interface GhostLabelProjection {
  id: string;
  name: string;
  color: string;
  score: number;
  progress: number;
  overtaken: boolean;
  x: number;
  y: number;
  visible: boolean;
}

export interface UICallbacks {
  onStartLevel: (level: number) => void;
  onStartDaily: () => void;
  onStartEndless: () => void;
  onRetryLevel: () => void;
  onNextLevel: () => void;
  onWatchRewardedAd: () => void;
  onReturnTitle: () => void;
  onToggleMute: () => void;
  onPauseForModal: (paused: boolean) => void;
  onEquipSkin: (skin: SnowballSkinId) => void;
  onEquipHudFrame: (frame: HudFrameId) => void;
  onEquipAvatarHat: (hat: AvatarHatId) => void;
  onEquipAvatarCostume: (costume: AvatarCostumeId) => void;
  onToggleCompanion: (enabled: boolean) => void;
  onOpenPhotoMode: () => void;
}

export interface ReticleTelemetry {
  locked: boolean;
  label: string | null;
  accent: 'cyan' | 'gold' | 'ice' | 'coral';
  windValue: number;
  dropOffsetPx?: number;
  frostActive: boolean;
}

type ArmoryTab = 'badges' | 'avatar' | 'skins' | 'frames';

interface CrystalEdgeCluster {
  /** Edge: 0=top, 1=right, 2=bottom, 3=left */
  edge: number;
  /** Position along the edge in [0, 1] */
  t: number;
  /** Base inward reach factor */
  reach: number;
  /** Width factor along the edge */
  spread: number;
  /** Slight angle skew in radians */
  skew: number;
  /** Minimum freeze intensity threshold for this cluster to start growing */
  threshold: number;
  /** Corner cluster flag (grows longer & sharper) */
  isCorner: boolean;
  /** Shimmer phase */
  phase: number;
}

export class GameUI {
  private callbacks: UICallbacks;

  private gameContainer = document.getElementById('game-container')!;
  private hudLayer = document.getElementById('hud-layer')!;
  private frostVignette = document.getElementById('frost-vignette')!;
  private iceShieldVignette = document.getElementById('ice-shield-vignette')!;
  private crystalChillVignette = document.getElementById('crystal-chill-vignette');
  private crystalChillFlashTimer = 0;
  private blizzardVignette = document.getElementById('blizzard-vignette')!;
  private avalancheFreezeVignette = document.getElementById('avalanche-freeze-vignette');
  private avalancheCrystalCanvas = document.getElementById('avalanche-crystal-canvas') as HTMLCanvasElement | null;
  private avalancheCrystalCtx: CanvasRenderingContext2D | null = null;
  private avalancheFreezeIntensity = 0;
  private lastCrystalDrawIntensity = -1;
  private avalancheCrystalCleared = true;
  private avalancheCrystalClusters: CrystalEdgeCluster[] = [];
  private stormSnowCanvas = document.getElementById('storm-snow-overlay') as HTMLCanvasElement | null;
  private stormSnowCtx: CanvasRenderingContext2D | null = null;
  private stormFlakes: Array<{
    x: number;
    y: number;
    r: number;
    speedX: number;
    speedY: number;
    swirlPhase: number;
    swirlFreq: number;
    alpha: number;
    isStreak: boolean;
  }> = [];
  private stormIntensity = 0;
  private stormWindValue = 0;
  private stormElapsed = 0;
  private stormCanvasCleared = true;
  private yetiSplatVignette = document.getElementById('yeti-splat-vignette')!;
  private ghostLabelsLayer = document.getElementById('ghost-labels-layer')!;
  private titleOverlay = document.getElementById('title-overlay')!;
  private dailyModal = document.getElementById('daily-modal')!;
  private levelsModal = document.getElementById('levels-modal')!;
  private armoryModal = document.getElementById('armory-modal')!;
  private summaryOverlay = document.getElementById('summary-overlay')!;
  private reticleEl = document.getElementById('reticle')!;
  private reticleBrackets = document.getElementById('reticle-brackets')!;
  private reticleLockTag = document.getElementById('reticle-lock-tag')!;
  private reticleWindDot = document.getElementById('reticle-wind-dot')!;
  private reticleLeadLine = document.getElementById('reticle-lead-line')!;
  private windChevron = document.getElementById('reticle-wind-chevron')!;
  private popupsContainer = document.getElementById('floating-popups')!;
  private toastStack = document.getElementById('toast-stack')!;

  private hudLevelTag = document.getElementById('hud-level-tag')!;
  private hudMutatorsStrip = document.getElementById('hud-mutators-strip')!;
  private hudScore = document.getElementById('hud-score')!;
  private hudGoal = document.getElementById('hud-goal')!;
  private hudGoalBar = document.getElementById('hud-goal-bar')!;
  private timerWindPill = document.getElementById('timer-wind-pill')!;
  private hudTimerLabel = document.getElementById('hud-timer-label')!;
  private hudTimer = document.getElementById('hud-timer')!;
  private hudFreezeBadge = document.getElementById('hud-freeze-badge')!;
  private hudWindArrow = document.getElementById('hud-wind-arrow')!;
  private hudWindText = document.getElementById('hud-wind-text')!;
  private hudWindBar = document.getElementById('hud-wind-bar')!;
  private bossHudBar = document.getElementById('boss-hud-bar')!;
  private bossHudName = document.getElementById('boss-hud-name')!;
  private bossHudHits = document.getElementById('boss-hud-hits')!;
  private bossHudFill = document.getElementById('boss-hud-fill')!;
  private hudCombo = document.getElementById('hud-combo')!;
  private hudRank = document.getElementById('hud-rank')!;
  private rivalsList = document.getElementById('rivals-list')!;
  private blizzardBanner = document.getElementById('blizzard-banner')!;
  private blizzardBannerText = document.getElementById('blizzard-banner-text')!;
  private blizzardBar = document.getElementById('blizzard-bar')!;
  private blizzardTimer = document.getElementById('blizzard-timer')!;
  private crystalChallengeBanner = document.getElementById('crystal-challenge-banner')!;
  private crystalChallengeProgress = document.getElementById('crystal-challenge-progress')!;
  private crystalChallengeBar = document.getElementById('crystal-challenge-bar')!;
  private crystalChallengeTimer = document.getElementById('crystal-challenge-timer')!;
  private frostClockBanner = document.getElementById('frost-clock-banner')!;
  private frostClockTimer = document.getElementById('frost-clock-timer')!;
  private frostClockBar = document.getElementById('frost-clock-bar')!;
  private iceShieldBanner = document.getElementById('ice-shield-banner')!;
  private iceShieldTimer = document.getElementById('ice-shield-timer')!;
  private iceShieldBar = document.getElementById('ice-shield-bar')!;
  private powerUpBanner = document.getElementById('powerup-banner')!;
  private powerUpName = document.getElementById('powerup-name')!;
  private powerUpCharges = document.getElementById('powerup-charges')!;
  private controlHint = document.getElementById('hud-control-hint')!;

  private btnMute = document.getElementById('btn-hud-mute') as HTMLButtonElement;
  private btnHudLevels = document.getElementById('btn-hud-levels') as HTMLButtonElement;
  private btnHudPhoto = document.getElementById('btn-hud-photo') as HTMLButtonElement;
  private btnPlayStart = document.getElementById('btn-play-start') as HTMLButtonElement;
  private btnStartEndless = document.getElementById('btn-start-endless') as HTMLButtonElement;
  private btnOpenDaily = document.getElementById('btn-open-daily') as HTMLButtonElement;
  private btnCloseDaily = document.getElementById('btn-close-daily') as HTMLButtonElement;
  private btnStartDaily = document.getElementById('btn-start-daily') as HTMLButtonElement;
  private btnDailyBack = document.getElementById('btn-daily-back') as HTMLButtonElement;
  private btnOpenLevels = document.getElementById('btn-open-levels') as HTMLButtonElement;
  private btnCloseLevels = document.getElementById('btn-close-levels') as HTMLButtonElement;
  private btnOpenArmory = document.getElementById('btn-open-armory') as HTMLButtonElement;
  private btnCloseArmory = document.getElementById('btn-close-armory') as HTMLButtonElement;
  private btnOpenPhoto = document.getElementById('btn-open-photo') as HTMLButtonElement;
  private btnSummaryArmory = document.getElementById('btn-summary-armory') as HTMLButtonElement;
  private btnSummaryPhoto = document.getElementById('btn-summary-photo') as HTMLButtonElement;
  private levelsScroll = document.getElementById('levels-scroll')!;
  private armoryBadgeCount = document.getElementById('armory-badge-count')!;
  private armoryContent = document.getElementById('armory-content')!;
  private armoryTabBadges = document.getElementById('tab-armory-badges') as HTMLButtonElement;
  private armoryTabAvatar = document.getElementById('tab-armory-avatar') as HTMLButtonElement;
  private armoryTabSkins = document.getElementById('tab-armory-skins') as HTMLButtonElement;
  private armoryTabFrames = document.getElementById('tab-armory-frames') as HTMLButtonElement;

  private titleUnlocked = document.getElementById('title-unlocked')!;
  private titleBest = document.getElementById('title-best')!;
  private titleStars = document.getElementById('title-stars')!;
  private titleDailyBest = document.getElementById('title-daily-best')!;
  private titleEndlessBest = document.getElementById('title-endless-best')!;
  private titleBadges = document.getElementById('title-badges')!;

  private dailySeedMeta = document.getElementById('daily-seed-meta')!;
  private dailyZoneTag = document.getElementById('daily-zone-tag')!;
  private dailyMutatorsList = document.getElementById('daily-mutators-list')!;
  private dailyPlayerRank = document.getElementById('daily-player-rank')!;
  private dailyLbList = document.getElementById('daily-lb-list')!;

  private summaryKicker = document.getElementById('summary-kicker')!;
  private summaryTitle = document.getElementById('summary-title')!;
  private summaryStars = document.getElementById('summary-stars')!;
  private sumScoreLabel = document.getElementById('sum-score-label')!;
  private sumScore = document.getElementById('sum-score')!;
  private sumCombo = document.getElementById('sum-combo')!;
  private sumAccuracy = document.getElementById('sum-accuracy')!;
  private sumRankLabel = document.getElementById('sum-rank-label')!;
  private sumRank = document.getElementById('sum-rank')!;
  private summaryDailyLbWrap = document.getElementById('summary-daily-lb-wrap')!;
  private summaryDailySeed = document.getElementById('summary-daily-seed')!;
  private summaryDailyLbList = document.getElementById('summary-daily-lb-list')!;
  private btnRewardBoost = document.getElementById('btn-reward-boost') as HTMLButtonElement | null;
  private btnNextLevel = document.getElementById('btn-next-level') as HTMLButtonElement;
  private btnRetryLevel = document.getElementById('btn-retry-level') as HTMLButtonElement;
  private btnSummaryLevels = document.getElementById('btn-summary-levels') as HTMLButtonElement;
  private btnSummaryTitle = document.getElementById('btn-summary-title') as HTMLButtonElement;

  private popups: FloatingPopup[] = [];
  private ghostLabelEls = new Map<string, HTMLDivElement>();
  private hitFlashTimer = 0;
  private bossHitFlashTimer = 0;
  private yetiSplatTimer = 0;
  private iceShieldFlashTimer = 0;
  private levelsOpen = false;
  private dailyOpen = false;
  private armoryOpen = false;
  private activeArmoryTab: ArmoryTab = 'avatar';
  private latestSave: SaveData | null = null;
  private selectedLevel = 1;
  private lastMutatorKey = '';

  constructor(callbacks: UICallbacks) {
    this.callbacks = callbacks;

    // Device-aware control hint
    const isCoarse = window.matchMedia?.('(pointer: coarse)')?.matches;
    if (isCoarse) {
      this.controlHint.textContent = 'Tap or Drag & Release to Throw • Hold during Frost Clock for Rapid-Fire';
    }

    if (this.avalancheCrystalCanvas) {
      this.avalancheCrystalCtx = this.avalancheCrystalCanvas.getContext('2d');
      this.initAvalancheCrystalClusters();
    }

    if (this.stormSnowCanvas) {
      this.stormSnowCtx = this.stormSnowCanvas.getContext('2d');
      this.resizeStormOverlay();
      const flakeCount = isCoarse ? 56 : 96;
      for (let i = 0; i < flakeCount; i++) {
        this.stormFlakes.push({
          x: Math.random(),
          y: Math.random(),
          r: 1.5 + Math.random() * 3.8,
          speedX: 0.25 + Math.random() * 0.55,
          speedY: 0.22 + Math.random() * 0.45,
          swirlPhase: Math.random() * Math.PI * 2,
          swirlFreq: 1.6 + Math.random() * 2.8,
          alpha: 0.35 + Math.random() * 0.55,
          isStreak: i % 3 === 0,
        });
      }
    }

    this.btnPlayStart.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onStartLevel(this.selectedLevel);
    });
    this.btnStartEndless.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onStartEndless();
    });
    this.btnOpenDaily.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openDailyModal();
    });
    this.btnCloseDaily.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeDailyModal();
    });
    this.btnDailyBack.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeDailyModal();
    });
    this.btnStartDaily.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeDailyModal();
      this.callbacks.onStartDaily();
    });
    this.btnOpenLevels.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openLevelsModal();
    });
    this.btnHudLevels.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openLevelsModal();
    });
    this.btnHudPhoto.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onOpenPhotoMode();
    });
    this.btnOpenPhoto.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onOpenPhotoMode();
    });
    this.btnSummaryPhoto.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onOpenPhotoMode();
    });
    this.btnSummaryLevels.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openLevelsModal();
    });
    this.btnOpenArmory.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openArmoryModal();
    });
    this.btnSummaryArmory.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openArmoryModal();
    });
    this.btnCloseArmory.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeArmoryModal();
    });
    this.armoryTabBadges.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setArmoryTab('badges');
    });
    this.armoryTabAvatar.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setArmoryTab('avatar');
    });
    this.armoryTabSkins.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setArmoryTab('skins');
    });
    this.armoryTabFrames.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setArmoryTab('frames');
    });
    this.btnSummaryTitle.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onReturnTitle();
    });
    this.btnCloseLevels.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeLevelsModal();
    });
    this.btnMute.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onToggleMute();
    });
    this.btnRewardBoost?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onWatchRewardedAd();
    });
    this.btnNextLevel.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onNextLevel();
    });
    this.btnRetryLevel.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onRetryLevel();
    });
  }

  isLevelsModalOpen(): boolean {
    return this.levelsOpen;
  }

  isDailyModalOpen(): boolean {
    return this.dailyOpen;
  }

  isArmoryModalOpen(): boolean {
    return this.armoryOpen;
  }

  applyHudFrame(frame: HudFrameId): void {
    this.gameContainer.dataset.hudFrame = frame;
  }

  syncSaveToTitle(
    save: SaveData,
    totalStars: number,
    dailyCfg?: DailyChallengeConfig,
    dailyBest = 0,
  ): void {
    this.latestSave = save;
    this.selectedLevel = save.currentLevel;
    this.titleUnlocked.textContent = `LVL ${save.unlockedLevel} / ${TOTAL_LEVELS}`;
    this.titleBest.textContent = ytPlayables.formatNumber(save.bestScore);
    this.titleStars.textContent = `${totalStars} / ${TOTAL_LEVELS * 3}`;
    this.titleDailyBest.textContent = dailyBest > 0 ? ytPlayables.formatNumber(dailyBest) : '—';
    this.titleEndlessBest.textContent =
      save.bestEndlessScore > 0 ? ytPlayables.formatNumber(save.bestEndlessScore) : '—';
    this.titleBadges.textContent = `${save.unlockedAchievements.length} / ${ACHIEVEMENTS.length}`;
    this.btnPlayStart.textContent = `PLAY LEVEL ${save.currentLevel}`;
    this.btnMute.textContent = save.muted ? 'MUTE' : 'SFX';
    this.applyHudFrame(save.equippedHudFrame);
    this.buildLevelsGrid(save);
    this.renderArmoryContent();
    if (dailyCfg) {
      this.syncDailyModal(dailyCfg, dailyBest);
    }
  }

  private setArmoryTab(tab: ArmoryTab): void {
    this.activeArmoryTab = tab;
    this.armoryTabBadges.classList.toggle('active', tab === 'badges');
    this.armoryTabAvatar.classList.toggle('active', tab === 'avatar');
    this.armoryTabSkins.classList.toggle('active', tab === 'skins');
    this.armoryTabFrames.classList.toggle('active', tab === 'frames');
    this.renderArmoryContent();
  }

  renderArmoryContent(saveOverride?: SaveData): void {
    const save = saveOverride ?? this.latestSave;
    if (!save) return;
    this.latestSave = save;
    this.armoryBadgeCount.textContent = `${save.unlockedAchievements.length} / ${ACHIEVEMENTS.length} BADGES UNLOCKED`;
    this.armoryContent.innerHTML = '';

    if (this.activeArmoryTab === 'avatar') {
      const equippedHat = AVATAR_HAT_MAP.get(save.equippedAvatarHat);
      const equippedCostume = AVATAR_COSTUME_MAP.get(save.equippedAvatarCostume);

      // Full-width Snow-Avatar Live Showcase Card
      const showcase = document.createElement('div');
      showcase.className = 'avatar-showcase-card';
      showcase.innerHTML = `
        <canvas class="avatar-preview-canvas" width="176" height="176"></canvas>
        <div class="avatar-showcase-info">
          <div class="armory-reward-tag">LIVE SNOW-AVATAR PREVIEW</div>
          <div class="avatar-showcase-title">YOUR HOLIDAY SNOW-AVATAR</div>
          <div class="armory-card-sub">
            Deck out your snow-avatar with festive hats and holiday outfits! Your costume also tints your 3D winter mittens in-game and appears in AR Photo Mode stickers.
          </div>
          <div class="avatar-equipped-pills">
            <span class="avatar-pill">HAT: <strong>${equippedHat?.name ?? 'Jingle Elf Hat'}</strong></span>
            <span class="avatar-pill">OUTFIT: <strong>${equippedCostume?.name ?? 'Gingerbread Scarf'}</strong></span>
          </div>
        </div>
      `;
      const previewCanvas = showcase.querySelector<HTMLCanvasElement>('.avatar-preview-canvas');
      if (previewCanvas) {
        const ctx = previewCanvas.getContext('2d');
        if (ctx) {
          drawSnowAvatarToCanvas(
            ctx,
            88,
            92,
            164,
            save.equippedAvatarHat,
            save.equippedAvatarCostume,
            true,
          );
        }
      }
      this.armoryContent.appendChild(showcase);

      // Section 0: Friendly Baby Frost Spirit Companion
      const companionHeading = document.createElement('div');
      companionHeading.className = 'avatar-section-heading';
      companionHeading.textContent = 'FROST SPIRIT COMPANION';
      this.armoryContent.appendChild(companionHeading);

      const companionOn = save.companionEnabled !== false;
      const companionCard = document.createElement('div');
      companionCard.className = `armory-card unlocked${companionOn ? ' equipped' : ''}`;
      companionCard.style.gridColumn = '1 / -1';
      companionCard.innerHTML = `
        <div class="armory-card-head">
          <canvas class="avatar-mini-canvas" width="56" height="56"></canvas>
          <div>
            <div class="armory-card-title">Pip — Baby Frost Spirit</div>
            <div class="armory-reward-tag" style="color:#6ef6ff">${companionOn ? 'ACTIVE COMPANION • READY' : 'COMPANION RESTING'}</div>
          </div>
        </div>
        <div class="armory-card-sub">
          An adorable glowing frost wisp that flutters beside your AR visor! During x3+ combo streaks, Pip perks up, chirps softly, and tosses bonus snowballs or bursts +BONUS points. In Endless Avalanche, Pip levels up over long runs for faster tosses and up to +5x bonus multipliers!
        </div>
      `;
      const spiritCanvas = companionCard.querySelector<HTMLCanvasElement>('.avatar-mini-canvas');
      const sctx = spiritCanvas?.getContext('2d');
      if (sctx) {
        drawFrostSpiritToCanvas(sctx, 28, 28, 54);
      }
      const companionBtn = document.createElement('button');
      companionBtn.className = `armory-action-btn${companionOn ? ' equipped' : ''}`;
      companionBtn.textContent = companionOn ? 'ACTIVE • TAP TO REST' : 'SUMMON PIP';
      companionBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onToggleCompanion(!companionOn);
      });
      companionCard.appendChild(companionBtn);
      this.armoryContent.appendChild(companionCard);

      // Section 1: Festive Hats
      const hatHeading = document.createElement('div');
      hatHeading.className = 'avatar-section-heading';
      hatHeading.textContent = 'FESTIVE HATS & HEADGEAR';
      this.armoryContent.appendChild(hatHeading);

      for (const hat of AVATAR_HATS) {
        const unlocked = isAvatarHatUnlocked(hat.id, save);
        const equipped = save.equippedAvatarHat === hat.id;
        const reqDef = hat.requiredAchievement ? ACHIEVEMENT_MAP.get(hat.requiredAchievement) : null;

        const card = document.createElement('div');
        card.className = `armory-card${unlocked ? ' unlocked' : ''}${equipped ? ' equipped' : ''}`;
        card.innerHTML = `
          <div class="armory-card-head">
            <canvas class="avatar-mini-canvas" width="52" height="52"></canvas>
            <div>
              <div class="armory-card-title">${hat.name}</div>
              <div class="armory-reward-tag" style="color:${hat.accentColor}">${hat.badgeTag}</div>
            </div>
          </div>
          <div class="armory-card-sub">${hat.description}</div>
        `;
        const mini = card.querySelector<HTMLCanvasElement>('.avatar-mini-canvas');
        const mctx = mini?.getContext('2d');
        if (mctx) {
          drawSnowAvatarToCanvas(mctx, 26, 28, 48, hat.id, save.equippedAvatarCostume, true);
        }

        const btn = document.createElement('button');
        btn.className = `armory-action-btn${equipped ? ' equipped' : ''}`;
        btn.disabled = !unlocked;
        btn.textContent = equipped
          ? 'EQUIPPED'
          : unlocked
            ? 'EQUIP HAT'
            : `LOCKED • ${reqDef ? reqDef.title : 'BADGE'}`;
        if (unlocked && !equipped) {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.callbacks.onEquipAvatarHat(hat.id);
          });
        }
        card.appendChild(btn);
        this.armoryContent.appendChild(card);
      }

      // Section 2: Holiday Costumes
      const costumeHeading = document.createElement('div');
      costumeHeading.className = 'avatar-section-heading';
      costumeHeading.textContent = 'HOLIDAY COSTUMES & SCARVES';
      this.armoryContent.appendChild(costumeHeading);

      for (const costume of AVATAR_COSTUMES) {
        const unlocked = isAvatarCostumeUnlocked(costume.id, save);
        const equipped = save.equippedAvatarCostume === costume.id;
        const reqDef = costume.requiredAchievement
          ? ACHIEVEMENT_MAP.get(costume.requiredAchievement)
          : null;

        const card = document.createElement('div');
        card.className = `armory-card${unlocked ? ' unlocked' : ''}${equipped ? ' equipped' : ''}`;
        card.innerHTML = `
          <div class="armory-card-head">
            <canvas class="avatar-mini-canvas" width="52" height="52"></canvas>
            <div>
              <div class="armory-card-title">${costume.name}</div>
              <div class="armory-reward-tag" style="color:${costume.accentColor}">${costume.badgeTag}</div>
            </div>
          </div>
          <div class="armory-card-sub">${costume.description}</div>
        `;
        const mini = card.querySelector<HTMLCanvasElement>('.avatar-mini-canvas');
        const mctx = mini?.getContext('2d');
        if (mctx) {
          drawSnowAvatarToCanvas(mctx, 26, 28, 48, save.equippedAvatarHat, costume.id, true);
        }

        const btn = document.createElement('button');
        btn.className = `armory-action-btn${equipped ? ' equipped' : ''}`;
        btn.disabled = !unlocked;
        btn.textContent = equipped
          ? 'EQUIPPED'
          : unlocked
            ? 'EQUIP OUTFIT'
            : `LOCKED • ${reqDef ? reqDef.title : 'BADGE'}`;
        if (unlocked && !equipped) {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.callbacks.onEquipAvatarCostume(costume.id);
          });
        }
        card.appendChild(btn);
        this.armoryContent.appendChild(card);
      }
      return;
    }

    if (this.activeArmoryTab === 'badges') {
      for (const ach of ACHIEVEMENTS) {
        const unlocked = save.unlockedAchievements.includes(ach.id);
        const rawProg = ach.getProgress(save);
        const clampedProg = Math.min(ach.goalValue, Math.max(0, rawProg));
        const pct = unlocked ? 100 : Math.min(100, Math.round((clampedProg / Math.max(1, ach.goalValue)) * 100));

        const card = document.createElement('div');
        card.className = `armory-card${unlocked ? ' unlocked' : ''}`;
        card.style.setProperty('--card-accent', ach.accentColor);
        card.innerHTML = `
          <div class="armory-card-head">
            <div class="badge-icon-orb">${ach.icon}</div>
            <div>
              <div class="armory-card-title">${ach.title}</div>
              <div class="armory-reward-tag">${unlocked ? '✓ UNLOCKED' : ach.rewardLabel}</div>
            </div>
          </div>
          <div class="armory-card-sub">${ach.description}</div>
          <div class="armory-progress-row">
            <span>${unlocked ? ach.rewardLabel : 'PROGRESS'}</span>
            <span>${unlocked ? 'COMPLETE' : `${ytPlayables.formatNumber(clampedProg)} / ${ytPlayables.formatNumber(ach.goalValue)}`}</span>
          </div>
          <div class="armory-progress-track">
            <div class="armory-progress-fill" style="width:${pct}%"></div>
          </div>
        `;
        this.armoryContent.appendChild(card);
      }
      return;
    }

    if (this.activeArmoryTab === 'skins') {
      for (const skin of SNOWBALL_SKINS) {
        const unlocked = isSkinUnlocked(skin.id, save);
        const equipped = save.equippedSkin === skin.id;
        const reqDef = skin.requiredAchievement ? ACHIEVEMENT_MAP.get(skin.requiredAchievement) : null;

        const card = document.createElement('div');
        card.className = `armory-card${unlocked ? ' unlocked' : ''}${equipped ? ' equipped' : ''}`;
        card.innerHTML = `
          <div class="armory-card-head">
            <div class="skin-preview-orb" style="background:radial-gradient(circle at 32% 32%, ${skin.previewPrimary}, ${skin.previewSecondary});box-shadow:0 0 14px ${skin.previewGlow}"></div>
            <div>
              <div class="armory-card-title">${skin.name}</div>
              <div class="armory-reward-tag">${skin.trailLabel}</div>
            </div>
          </div>
          <div class="armory-card-sub">${skin.description}</div>
        `;

        const btn = document.createElement('button');
        btn.className = `armory-action-btn${equipped ? ' equipped' : ''}`;
        btn.disabled = !unlocked;
        btn.textContent = equipped
          ? 'EQUIPPED'
          : unlocked
            ? 'EQUIP SKIN'
            : `LOCKED • ${reqDef ? reqDef.title : 'BADGE'}`;
        if (unlocked && !equipped) {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.callbacks.onEquipSkin(skin.id);
          });
        }
        card.appendChild(btn);
        this.armoryContent.appendChild(card);
      }
      return;
    }

    for (const frame of HUD_FRAMES) {
      const unlocked = isHudFrameUnlocked(frame.id, save);
      const equipped = save.equippedHudFrame === frame.id;
      const reqDef = frame.requiredAchievement ? ACHIEVEMENT_MAP.get(frame.requiredAchievement) : null;

      const card = document.createElement('div');
      card.className = `armory-card${unlocked ? ' unlocked' : ''}${equipped ? ' equipped' : ''}`;
      card.innerHTML = `
        <div class="armory-card-head">
          <div class="frame-preview-box" style="--frame-accent:${frame.accentPrimary};background:${frame.bgTint}"></div>
          <div>
            <div class="armory-card-title">${frame.name}</div>
            <div class="armory-reward-tag">AR VISOR THEME</div>
          </div>
        </div>
        <div class="armory-card-sub">${frame.description}</div>
      `;

      const btn = document.createElement('button');
      btn.className = `armory-action-btn${equipped ? ' equipped' : ''}`;
      btn.disabled = !unlocked;
      btn.textContent = equipped
        ? 'EQUIPPED'
        : unlocked
          ? 'EQUIP FRAME'
          : `LOCKED • ${reqDef ? reqDef.title : 'BADGE'}`;
      if (unlocked && !equipped) {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.callbacks.onEquipHudFrame(frame.id);
        });
      }
      card.appendChild(btn);
      this.armoryContent.appendChild(card);
    }
  }

  openArmoryModal(): void {
    this.armoryOpen = true;
    this.renderArmoryContent();
    this.armoryModal.classList.add('active');
    this.callbacks.onPauseForModal(true);
  }

  closeArmoryModal(): void {
    if (!this.armoryOpen) return;
    this.armoryOpen = false;
    this.armoryModal.classList.remove('active');
    this.callbacks.onPauseForModal(false);
  }

  showAchievementToast(ach: AchievementDef): void {
    const el = document.createElement('div');
    el.className = 'ar-toast achievement-toast';
    el.style.setProperty('--toast-accent', ach.accentColor);
    el.innerHTML = `<span class="ar-toast-badge" style="background:${ach.accentColor}">${ach.icon} BADGE</span><div class="ar-toast-body"><span>${ach.title}</span><span class="ar-toast-sub">${ach.rewardLabel}</span></div>`;
    this.toastStack.appendChild(el);
    while (this.toastStack.children.length > 3) {
      this.toastStack.firstElementChild?.remove();
    }
    window.setTimeout(() => {
      el.classList.add('exiting');
      window.setTimeout(() => {
        el.remove();
      }, 280);
    }, 3600);
  }

  private renderLeaderboardRows(entries: DailyLeaderboardEntry[], container: HTMLElement): void {
    let html = '';
    for (const e of entries) {
      const rankCls = e.rank <= 3 ? ` rank-${e.rank}` : '';
      const playerCls = e.isPlayer ? ' is-player' : '';
      const scoreText = e.score > 0 ? ytPlayables.formatNumber(e.score) : '—';
      html += `<div class="daily-lb-row${rankCls}${playerCls}"><span class="daily-lb-rank">#${e.rank}</span><span>${e.name}</span><span>${scoreText}</span></div>`;
    }
    container.innerHTML = html;
  }

  private syncDailyModal(dailyCfg: DailyChallengeConfig, dailyBest: number): void {
    this.dailySeedMeta.textContent = `${dailyCfg.dateKey} • ${dailyCfg.seedCode}`;
    this.dailyZoneTag.textContent = dailyCfg.levelConfig.zone.name.toUpperCase();

    let mutHtml = '';
    for (const m of dailyCfg.mutators) {
      mutHtml += `<div class="mutator-card" style="--mut-accent:${m.accentColor}"><div class="mutator-card-name">${m.name}</div><div class="mutator-card-desc">${m.description}</div></div>`;
    }
    this.dailyMutatorsList.innerHTML = mutHtml;

    const { entries, playerRank } = buildDailyLeaderboard(dailyCfg.dateKey, dailyBest);
    this.dailyPlayerRank.textContent = dailyBest > 0 ? `YOUR RANK #${playerRank}` : 'UNRANKED';
    this.renderLeaderboardRows(entries, this.dailyLbList);
  }

  private buildLevelsGrid(save: SaveData): void {
    this.levelsScroll.innerHTML = '';
    for (const zone of WINTER_ZONES) {
      const wrap = document.createElement('div');
      const header = document.createElement('div');
      header.className = 'zone-group-title';
      header.innerHTML = `<span>${zone.name}</span><span>Levels ${zone.levelStart}–${zone.levelEnd}</span>`;
      wrap.appendChild(header);

      const grid = document.createElement('div');
      grid.className = 'levels-grid';
      for (let lvl = zone.levelStart; lvl <= zone.levelEnd; lvl++) {
        const btn = document.createElement('button');
        const unlocked = lvl <= save.unlockedLevel;
        const stars = save.levelStars[lvl] ?? 0;
        btn.className = 'lvl-btn';
        if (stars > 0) btn.classList.add('cleared');
        if (lvl === save.currentLevel) btn.classList.add('current');
        btn.disabled = !unlocked;

        const cfg = getLevelConfig(lvl);
        if (cfg.isBossLevel) btn.classList.add('boss-level');
        btn.title = `${cfg.name} (Goal: ${cfg.targetScore})`;
        const starStr = unlocked ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '🔒';
        const bossTag = cfg.isBossLevel ? '<span class="lvl-boss-tag">YETI</span>' : '';
        btn.innerHTML = `<span class="lvl-num">${lvl}</span>${bossTag}<span class="lvl-stars">${starStr}</span>`;
        if (unlocked) {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.closeLevelsModal();
            this.callbacks.onStartLevel(lvl);
          });
        }
        grid.appendChild(btn);
      }
      wrap.appendChild(grid);
      this.levelsScroll.appendChild(wrap);
    }
  }

  openLevelsModal(): void {
    this.levelsOpen = true;
    this.levelsModal.classList.add('active');
    this.callbacks.onPauseForModal(true);
  }

  closeLevelsModal(): void {
    if (!this.levelsOpen) return;
    this.levelsOpen = false;
    this.levelsModal.classList.remove('active');
    this.callbacks.onPauseForModal(false);
  }

  openDailyModal(): void {
    this.dailyOpen = true;
    this.dailyModal.classList.add('active');
    this.callbacks.onPauseForModal(true);
  }

  closeDailyModal(): void {
    if (!this.dailyOpen) return;
    this.dailyOpen = false;
    this.dailyModal.classList.remove('active');
    this.callbacks.onPauseForModal(false);
  }

  showScreen(screen: 'title' | 'playing' | 'gameover'): void {
    this.titleOverlay.classList.toggle('active', screen === 'title');
    this.hudLayer.classList.toggle('active', screen === 'playing');
    this.reticleEl.classList.toggle('active', screen === 'playing');
    this.summaryOverlay.classList.toggle('active', screen === 'gameover');
    if (screen !== 'playing') {
      this.toastStack.innerHTML = '';
      this.frostVignette.classList.remove('active');
      this.iceShieldVignette.classList.remove('active', 'deflect-flash');
      this.blizzardVignette.classList.remove('active');
      this.blizzardVignette.style.setProperty('--storm-intensity', '0');
      this.stormIntensity = 0;
      this.clearStormSnowCanvas();
      this.avalancheFreezeVignette?.style.setProperty('--freeze-intensity', '0');
      this.avalancheFreezeIntensity = 0;
      this.clearAvalancheCrystalCanvas();
      this.yetiSplatVignette.classList.remove('active');
      this.crystalChillVignette?.classList.remove('active', 'flash');
      this.crystalChillFlashTimer = 0;
      this.bossHudBar.classList.remove('active', 'hit-flash', 'aurora-boss');
      this.clearGhostLabels();
      this.frostClockBanner.classList.remove('active');
      this.iceShieldBanner.classList.remove('active', 'deflect-flash');
      this.blizzardBanner.classList.remove('active');
      this.crystalChallengeBanner.classList.remove('active', 'urgent');
      this.timerWindPill.classList.remove('frozen');
      this.hudTimer.classList.remove('frozen');
      this.hudFreezeBadge.classList.remove('active');
    }
  }

  setMutedLabel(muted: boolean): void {
    this.btnMute.textContent = muted ? 'MUTE' : 'SFX';
  }

  private formatSurvivalTime(totalSeconds: number): string {
    const secs = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  updateHud(state: GamePublicState): void {
    const isEndless = state.mode === 'endless';

    if (state.mode === 'daily') {
      this.hudLevelTag.textContent = `DAILY • ${state.dailyDateKey}`;
      const mutKey = `daily:${state.dailyMutators.join(',')}`;
      if (mutKey !== this.lastMutatorKey) {
        this.lastMutatorKey = mutKey;
        this.hudMutatorsStrip.innerHTML = state.dailyMutators
          .map((id) => {
            const def = DAILY_MUTATORS[id];
            return `<span class="hud-mutator-pill" style="border-color:${def.accentColor}">${def.shortTag}</span>`;
          })
          .join('');
      }
      this.hudMutatorsStrip.classList.add('active');
    } else if (isEndless) {
      this.hudLevelTag.textContent = `AVALANCHE • WAVE ${state.endlessWave}`;
      const shields = '♥'.repeat(Math.max(0, state.lives)) + '♡'.repeat(Math.max(0, 3 - state.lives));
      const nextStormSec = Math.max(0, Math.ceil(state.nextEndlessStormIn));
      const iceShieldTagSec = state.iceShieldActive ? Math.ceil(state.iceShieldRemaining) : 0;
      const pipKey = state.companionEnabled ? `pip${state.companionLevel}` : 'nopip';
      const endlessKey = `endless:${state.lives}:${state.endlessSpeedMult.toFixed(1)}:${nextStormSec}:${state.blizzardActive ? 1 : 0}:${iceShieldTagSec}:${pipKey}`;
      if (endlessKey !== this.lastMutatorKey) {
        this.lastMutatorKey = endlessKey;
        const stormTag = state.blizzardActive
          ? `<span class="hud-mutator-pill" style="border-color:#52ffba">STORM 2X</span>`
          : `<span class="hud-mutator-pill" style="border-color:#5eeeff">STORM ${nextStormSec}s</span>`;
        const iceShieldPill =
          iceShieldTagSec > 0
            ? `<span class="hud-mutator-pill" style="border-color:#88f4ff;color:#d6feff">🛡 ICE ${iceShieldTagSec}s</span>`
            : '';
        const pipBorder = state.companionLevel >= 4 ? '#ffd44d' : '#6ef6ff';
        const pipPill = state.companionEnabled
          ? `<span class="hud-mutator-pill" style="border-color:${pipBorder};color:#e0fcff">❄ PIP LV.${state.companionLevel}</span>`
          : '';
        this.hudMutatorsStrip.innerHTML =
          `<span class="hud-mutator-pill" style="border-color:#ff6b7a">SHIELD ${shields}</span>` +
          iceShieldPill +
          pipPill +
          `<span class="hud-mutator-pill" style="border-color:#ffd44d">SPD ${state.endlessSpeedMult.toFixed(2)}x</span>` +
          stormTag;
      }
      this.hudMutatorsStrip.classList.add('active');
    } else {
      this.hudLevelTag.textContent = `LVL ${state.level} • ${state.zoneName.toUpperCase()}`;
      this.hudMutatorsStrip.classList.remove('active');
    }

    this.hudScore.textContent = ytPlayables.formatNumber(state.score);
    if (isEndless) {
      const displayBest = Math.max(state.bestEndlessScore, state.score);
      this.hudGoal.textContent = `BEST ${ytPlayables.formatNumber(displayBest)}`;
      const stormCyclePct = Math.min(100, ((state.survivalTime % 60) / 60) * 100);
      this.hudGoalBar.style.width = `${stormCyclePct.toFixed(1)}%`;
      this.hudGoalBar.classList.toggle('cleared', state.blizzardActive);
    } else {
      this.hudGoal.textContent = `/ ${ytPlayables.formatNumber(state.targetScore)}`;
      const pct = Math.min(100, (state.score / Math.max(1, state.targetScore)) * 100);
      this.hudGoalBar.style.width = `${pct.toFixed(1)}%`;
      this.hudGoalBar.classList.toggle('cleared', state.score >= state.targetScore);
    }

    const secs = Math.max(0, Math.ceil(state.timeLeft));
    const frozen = state.frostClockActive && state.screen === 'playing';
    const iceShielded = state.iceShieldActive && state.screen === 'playing';
    const blizzard = state.blizzardActive && state.screen === 'playing';
    this.hudTimerLabel.textContent = isEndless ? 'SURVIVED' : 'TIME';
    this.hudTimer.textContent = isEndless ? this.formatSurvivalTime(state.survivalTime) : String(secs);
    this.hudTimer.classList.toggle(
      'urgent',
      !isEndless && !frozen && secs <= 10 && state.screen === 'playing',
    );
    this.hudTimer.classList.toggle('frozen', frozen);
    this.timerWindPill.classList.toggle('frozen', frozen);
    this.frostVignette.classList.toggle('active', frozen);
    this.iceShieldVignette.classList.toggle('active', iceShielded);
    this.crystalChillVignette?.classList.toggle(
      'active',
      state.playerChilled && state.screen === 'playing',
    );
    this.blizzardVignette.classList.toggle('active', blizzard);

    // Blizzard / Avalanche Snowstorm 2X banner
    this.blizzardBanner.classList.toggle('active', blizzard);
    if (blizzard) {
      this.blizzardBannerText.textContent = isEndless
        ? '❄ AVALANCHE SNOWSTORM — 2X POINTS'
        : '❄ BLIZZARD STORM — 2X POINTS';
      this.blizzardTimer.textContent = `${state.blizzardRemaining.toFixed(1)}s`;
      const maxDur = isEndless ? 22.0 : 14.0;
      const blizzPct = Math.min(100, Math.max(0, (state.blizzardRemaining / maxDur) * 100));
      this.blizzardBar.style.width = `${blizzPct.toFixed(1)}%`;
    }

    // Frozen timer badge + Frost Clock rapid-fire banner
    this.hudFreezeBadge.classList.toggle('active', frozen);
    this.frostClockBanner.classList.toggle('active', frozen);
    if (frozen) {
      const rem = state.frostClockRemaining.toFixed(1);
      this.hudFreezeBadge.textContent = `❄ ${rem}s`;
      this.frostClockTimer.textContent = `${rem}s`;
      const frostPct = Math.min(100, Math.max(0, (state.frostClockRemaining / 5.0) * 100));
      this.frostClockBar.style.width = `${frostPct.toFixed(1)}%`;
    }

    // Temporary Ice Shield countdown banner
    this.iceShieldBanner.classList.toggle('active', iceShielded);
    if (iceShielded) {
      const rem = state.iceShieldRemaining.toFixed(1);
      this.iceShieldTimer.textContent = `${rem}s`;
      const shieldPct = Math.min(100, Math.max(0, (state.iceShieldRemaining / 10.0) * 100));
      this.iceShieldBar.style.width = `${shieldPct.toFixed(1)}%`;
    }

    // Futuristic animated AR wind vector & speed readout
    const wVal = state.wind.value;
    const absW = Math.abs(wVal);
    this.hudWindBar.style.width = `${Math.min(100, Math.round(absW * 100))}%`;
    this.hudWindArrow.classList.remove('dir-left', 'dir-right');
    if (absW < 0.08) {
      this.hudWindText.textContent = 'CALM';
      this.hudWindArrow.textContent = '◎';
    } else {
      const dirTag = wVal > 0 ? 'E' : 'W';
      this.hudWindText.textContent = `${state.wind.label} ${dirTag}`;
      this.hudWindArrow.textContent = wVal > 0 ? '›››' : '‹‹‹';
      this.hudWindArrow.classList.add(wVal > 0 ? 'dir-right' : 'dir-left');
      const speedDur = Math.max(0.35, 1.15 - absW * 0.75);
      this.hudWindArrow.style.animationDuration = `${speedDur.toFixed(2)}s`;
    }

    // Combo badge
    this.hudCombo.textContent = blizzard ? `x${state.combo} • 2X` : `x${state.combo}`;
    this.hudCombo.classList.toggle('hot', state.combo >= 3 || blizzard);

    // Power-up banner
    this.updatePowerUp(state.powerUp);

    // Aurora Crystal Challenge timed wave banner
    this.updateCrystalChallengeBanner(state.auroraCrystalChallenge, state.screen === 'playing');

    // Boss health bar HUD (Giant Yeti Boss or Aurora Spirit Guardian)
    this.updateBossHud(
      state.yetiBoss,
      state.auroraGuardian,
      state.screen === 'playing',
      isEndless,
      state.endlessWave,
    );

    // Rivals standings
    this.updateRivals(state.rivals);
  }

  private updateCrystalChallengeBanner(
    challenge: AuroraCrystalChallengeState,
    isPlaying: boolean,
  ): void {
    const show = isPlaying && challenge.active;
    this.crystalChallengeBanner.classList.toggle('active', show);
    if (!show) {
      this.crystalChallengeBanner.classList.remove('urgent');
      return;
    }
    this.crystalChallengeProgress.textContent = `${challenge.shattered} / ${challenge.targetCount}`;
    const pct = Math.max(0, Math.min(100, (challenge.timeRemaining / Math.max(1, challenge.duration)) * 100));
    this.crystalChallengeBar.style.width = `${pct.toFixed(1)}%`;
    this.crystalChallengeTimer.textContent = `${challenge.timeRemaining.toFixed(1)}s`;
    this.crystalChallengeBanner.classList.toggle('urgent', challenge.timeRemaining <= 3.5);
  }

  private updateBossHud(
    boss: YetiBossState,
    auroraBoss: AuroraGuardianState,
    isPlaying: boolean,
    isEndless = false,
    endlessWave = 1,
  ): void {
    const showAurora = isPlaying && auroraBoss.active && !auroraBoss.defeated;
    const showYeti = !showAurora && isPlaying && boss.active && !boss.defeated;
    const show = showAurora || showYeti;
    this.bossHudBar.classList.toggle('active', show);
    this.bossHudBar.classList.toggle('aurora-boss', showAurora);
    this.toastStack.classList.toggle('boss-offset', show);
    if (!show) return;

    if (showAurora) {
      this.bossHudName.textContent = `✦ AURORA GUARDIAN • W${endlessWave}`;
      this.bossHudHits.textContent = `${auroraBoss.hp} / ${auroraBoss.maxHp} HITS`;
      const pct = Math.max(0, Math.min(100, (auroraBoss.hp / Math.max(1, auroraBoss.maxHp)) * 100));
      this.bossHudFill.style.width = `${pct.toFixed(1)}%`;
    } else {
      this.bossHudName.textContent = isEndless
        ? `❄ YETI MINI-BOSS • WAVE ${endlessWave}`
        : `❄ GIANT YETI BOSS • LVL ${boss.level}`;
      this.bossHudHits.textContent = `${boss.hp} / ${boss.maxHp} HITS`;
      const pct = Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100));
      this.bossHudFill.style.width = `${pct.toFixed(1)}%`;
    }
  }

  flashBossHudHit(): void {
    this.bossHitFlashTimer = 0.16;
    this.bossHudBar.classList.add('hit-flash');
  }

  flashYetiSplat(): void {
    this.yetiSplatTimer = 0.55;
    this.yetiSplatVignette.classList.add('active');
  }

  flashIceShieldDeflect(): void {
    this.iceShieldFlashTimer = 0.24;
    this.iceShieldVignette.classList.add('deflect-flash');
    this.iceShieldBanner.classList.add('deflect-flash');
  }

  flashCrystalChill(): void {
    this.crystalChillFlashTimer = 0.32;
    this.crystalChillVignette?.classList.add('active', 'flash');
  }

  clearGhostLabels(): void {
    for (const el of this.ghostLabelEls.values()) {
      el.remove();
    }
    this.ghostLabelEls.clear();
  }

  updateGhostLabels(projections: GhostLabelProjection[]): void {
    const activeIds = new Set<string>();
    const placed: Array<{ x: number; y: number }> = [];

    for (const g of projections) {
      activeIds.add(g.id);
      let el = this.ghostLabelEls.get(g.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'ghost-nameplate';
        el.style.setProperty('--ghost-accent', g.color);
        el.innerHTML = `
          <div class="ghost-np-head">
            <span class="ghost-np-name"></span>
            <span class="ghost-np-score">0</span>
          </div>
          <div class="ghost-np-track"><div class="ghost-np-fill"></div></div>
          <div class="ghost-np-status">PASSED ✓</div>
        `;
        this.ghostLabelsLayer.appendChild(el);
        this.ghostLabelEls.set(g.id, el);
      }

      if (!g.visible || g.x < 40 || g.x > window.innerWidth - 40 || g.y < 76 || g.y > window.innerHeight - 60) {
        el.style.opacity = '0';
        continue;
      }

      // Prevent horizon ghost nameplates from overlapping when rivals cross paths
      let py = g.y;
      for (const prev of placed) {
        if (Math.abs(g.x - prev.x) < 112 && Math.abs(py - prev.y) < 36) {
          py = Math.max(84, prev.y - 38);
        }
      }
      placed.push({ x: g.x, y: py });

      el.style.opacity = g.overtaken ? '0.78' : '0.96';
      el.style.left = `${g.x.toFixed(1)}px`;
      el.style.top = `${py.toFixed(1)}px`;
      el.classList.toggle('overtaken', g.overtaken);

      const nameEl = el.querySelector('.ghost-np-name');
      const scoreEl = el.querySelector('.ghost-np-score');
      const fillEl = el.querySelector('.ghost-np-fill') as HTMLDivElement | null;
      if (nameEl) nameEl.textContent = g.name;
      if (scoreEl) scoreEl.textContent = ytPlayables.formatNumber(g.score);
      if (fillEl) fillEl.style.width = `${Math.min(100, Math.round(g.progress * 100))}%`;
    }

    for (const [id, el] of this.ghostLabelEls.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        this.ghostLabelEls.delete(id);
      }
    }
  }

  updateReticleTelemetry(info: ReticleTelemetry): void {
    this.reticleEl.classList.toggle('locked', info.locked);
    this.reticleEl.classList.toggle('lock-gold', info.locked && info.accent === 'gold');
    this.reticleEl.classList.toggle('lock-ice', info.locked && info.accent === 'ice');
    this.reticleEl.classList.toggle('lock-coral', info.locked && info.accent === 'coral');
    this.reticleEl.classList.toggle('frost-active', info.frostActive);

    const strokeColor =
      info.locked && info.accent === 'gold'
        ? '#ffd44d'
        : info.locked && info.accent === 'ice'
          ? '#a8fbff'
          : info.locked && info.accent === 'coral'
            ? '#ff6b7a'
            : '#5eeeff';
    this.reticleBrackets.setAttribute('stroke', strokeColor);

    if (info.locked && info.label) {
      this.reticleLockTag.textContent = `LOCK • ${info.label}`;
    }

    // Wind drift + subtle long-range arc drop lead indicator on reticle
    const absW = Math.abs(info.windValue);
    const dropPx = Math.max(0, Math.min(12, info.dropOffsetPx ?? 4.5));
    const driftPx = Math.max(-18, Math.min(18, info.windValue * 18));

    if (absW < 0.08 && dropPx < 1) {
      this.windChevron.setAttribute('opacity', '0');
      this.reticleWindDot.setAttribute('opacity', '0');
      this.reticleLeadLine.setAttribute('opacity', '0');
    } else {
      const dotOp = String(Math.min(0.95, 0.42 + absW * 0.55));
      const dotX = (36 + driftPx).toFixed(1);
      const dotY = (36 + dropPx).toFixed(1);
      this.reticleWindDot.setAttribute('cx', dotX);
      this.reticleWindDot.setAttribute('cy', dotY);
      this.reticleWindDot.setAttribute('opacity', dotOp);

      this.reticleLeadLine.setAttribute('x2', dotX);
      this.reticleLeadLine.setAttribute('y2', dotY);
      this.reticleLeadLine.setAttribute('opacity', String(Math.min(0.7, 0.25 + absW * 0.45)));

      if (absW >= 0.08) {
        const chevOp = String(Math.min(1, 0.4 + absW * 0.65));
        this.windChevron.setAttribute('opacity', chevOp);
        this.windChevron.setAttribute(
          'transform',
          info.windValue > 0 ? 'rotate(90 36 36)' : 'rotate(-90 36 36)',
        );
      } else {
        this.windChevron.setAttribute('opacity', '0');
      }
    }
  }

  private updatePowerUp(pu: ActivePowerUpState): void {
    if (!pu.kind || pu.shotsLeft <= 0) {
      this.powerUpBanner.classList.remove('active', 'explosive', 'split');
      return;
    }
    this.powerUpBanner.classList.add('active');
    this.powerUpBanner.classList.toggle('explosive', pu.kind === 'explosive_ice');
    this.powerUpBanner.classList.toggle('split', pu.kind === 'multi_split');
    this.powerUpName.textContent =
      pu.kind === 'explosive_ice' ? '❄ EXPLOSIVE ICE' : '✦ MULTI-SPLIT x3';
    this.powerUpCharges.textContent = `${pu.shotsLeft} ${pu.shotsLeft === 1 ? 'SHOT' : 'SHOTS'}`;
  }

  private updateRivals(rivals: RivalEntry[]): void {
    const rank = Math.max(1, rivals.findIndex((r) => r.isPlayer) + 1);
    this.hudRank.textContent = `#${rank}`;
    let html = '';
    for (let i = 0; i < rivals.length; i++) {
      const r = rivals[i];
      const cls = r.isPlayer ? 'rival-row is-player' : 'rival-row';
      html += `<div class="${cls}"><span style="color:${r.color}">${i + 1}. ${r.name}</span><span>${r.score}</span></div>`;
    }
    this.rivalsList.innerHTML = html;
  }

  updateReticlePosition(screenX: number, screenY: number): void {
    this.reticleEl.style.left = `${screenX}px`;
    this.reticleEl.style.top = `${screenY}px`;
  }

  flashReticleHit(): void {
    this.hitFlashTimer = 0.14;
    this.reticleEl.classList.add('hit-flash');
  }

  spawnFloatingPopup(x: number, y: number, text: string, variant: 'normal' | 'bullseye' | 'sub' = 'normal'): void {
    const el = document.createElement('div');
    el.className = `score-popup${variant === 'bullseye' ? ' bullseye' : variant === 'sub' ? ' sub' : ''}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.popupsContainer.appendChild(el);
    this.popups.push({
      el,
      age: 0,
      maxAge: variant === 'bullseye' ? 1.05 : 0.85,
      x,
      y,
    });
  }

  showFriendToast(toast: FriendToastEvent): void {
    const el = document.createElement('div');
    el.className = 'ar-toast';
    el.style.setProperty('--toast-accent', toast.accentColor);
    const subHtml = toast.subtext ? `<span class="ar-toast-sub">${toast.subtext}</span>` : '';
    el.innerHTML = `<span class="ar-toast-badge" style="background:${toast.accentColor}">${toast.badge}</span><div class="ar-toast-body"><span>${toast.text}</span>${subHtml}</div>`;
    this.toastStack.appendChild(el);
    while (this.toastStack.children.length > 2) {
      this.toastStack.firstElementChild?.remove();
    }
    window.setTimeout(() => {
      el.classList.add('exiting');
      window.setTimeout(() => {
        el.remove();
      }, 280);
    }, 3000);
  }

  showSummary(
    state: GamePublicState,
    dailyCfg?: DailyChallengeConfig,
    rewardAvailable = false,
  ): void {
    const isDaily = state.mode === 'daily' && Boolean(dailyCfg);
    const isEndless = state.mode === 'endless';
    const cleared = state.levelCleared;

    if (this.btnRewardBoost) {
      this.btnRewardBoost.style.display = rewardAvailable ? 'inline-flex' : 'none';
      this.btnRewardBoost.textContent = isEndless ? 'WATCH AD: REVIVE' : 'WATCH AD: +15s';
    }

    if (isEndless) {
      const survStr = this.formatSurvivalTime(state.survivalTime);
      this.summaryDailyLbWrap.classList.remove('active');
      this.summaryKicker.textContent = `ENDLESS AVALANCHE • WAVE ${state.endlessWave} • ${state.endlessStormCount} ${state.endlessStormCount === 1 ? 'STORM' : 'STORMS'}`;
      this.summaryTitle.textContent =
        state.endlessNewBest && state.score > 0 ? 'NEW AVALANCHE RECORD!' : 'AVALANCHE RUN COMPLETE!';
      this.summaryStars.textContent = `⏱ ${survStr} SURVIVED`;
      this.summaryStars.style.opacity = '1';

      this.sumScoreLabel.textContent = 'Score / Best';
      this.sumScore.textContent = `${ytPlayables.formatNumber(state.score)} / ${ytPlayables.formatNumber(state.bestEndlessScore)}`;
      this.sumCombo.textContent = `x${state.maxCombo}`;
      this.sumAccuracy.textContent = `${Math.round(state.accuracy * 100)}%`;
      this.sumRankLabel.textContent = 'Wave / Speed';
      this.sumRank.textContent = `W${state.endlessWave} • ${state.endlessSpeedMult.toFixed(2)}x`;

      this.btnNextLevel.style.display = 'none';
      this.btnRetryLevel.textContent = 'SURVIVE AGAIN';
      this.btnSummaryTitle.style.display = 'inline-flex';
      this.showScreen('gameover');
      return;
    }

    if (isDaily && dailyCfg) {
      this.summaryKicker.textContent = `DAILY CHALLENGE • ${dailyCfg.dateKey} • ${dailyCfg.seedCode}`;
      this.summaryTitle.textContent =
        state.dailyNewBest && state.score > 0 ? 'NEW DAILY BEST!' : 'DAILY RUN COMPLETE!';
      this.summaryStars.textContent = cleared
        ? '★'.repeat(state.starsEarned) + '☆'.repeat(3 - state.starsEarned)
        : '☆☆☆';
      this.summaryStars.style.opacity = cleared ? '1' : '0.55';

      this.sumScoreLabel.textContent = 'Run / Daily Best';
      this.sumScore.textContent = `${ytPlayables.formatNumber(state.score)} / ${ytPlayables.formatNumber(state.dailyBestScore)}`;
      this.sumCombo.textContent = `x${state.maxCombo}`;
      this.sumAccuracy.textContent = `${Math.round(state.accuracy * 100)}%`;

      const { entries, playerRank } = buildDailyLeaderboard(
        dailyCfg.dateKey,
        state.dailyBestScore,
        state.score,
      );
      this.sumRankLabel.textContent = 'Global Rank';
      this.sumRank.textContent = `#${playerRank}`;

      this.summaryDailySeed.textContent = dailyCfg.seedCode;
      this.renderLeaderboardRows(entries, this.summaryDailyLbList);
      this.summaryDailyLbWrap.classList.add('active');

      this.btnNextLevel.style.display = 'none';
      this.btnRetryLevel.textContent = 'RETRY DAILY';
      this.btnSummaryTitle.style.display = 'inline-flex';
      this.showScreen('gameover');
      return;
    }

    this.summaryDailyLbWrap.classList.remove('active');
    this.btnSummaryTitle.style.display = 'none';
    this.sumScoreLabel.textContent = 'Score / Goal';
    this.sumRankLabel.textContent = 'Rival Rank';

    this.summaryKicker.textContent = `LEVEL ${state.level} • ${state.zoneName.toUpperCase()}`;
    this.summaryTitle.textContent = cleared
      ? state.level >= TOTAL_LEVELS
        ? 'CAMPAIGN MASTERED!'
        : 'LEVEL CLEARED!'
      : 'TIME UP!';

    const stars = state.starsEarned;
    this.summaryStars.textContent = cleared
      ? '★'.repeat(stars) + '☆'.repeat(3 - stars)
      : '☆☆☆';
    this.summaryStars.style.opacity = cleared ? '1' : '0.45';

    this.sumScore.textContent = `${ytPlayables.formatNumber(state.score)} / ${ytPlayables.formatNumber(state.targetScore)}`;
    this.sumCombo.textContent = `x${state.maxCombo}`;
    this.sumAccuracy.textContent = `${Math.round(state.accuracy * 100)}%`;
    const rank = Math.max(1, state.rivals.findIndex((r) => r.isPlayer) + 1);
    this.sumRank.textContent = `#${rank}`;

    const hasNext = cleared && state.level < TOTAL_LEVELS;
    this.btnNextLevel.style.display = hasNext ? 'inline-flex' : 'none';
    this.btnNextLevel.textContent = `NEXT LEVEL (${state.level + 1})`;
    this.btnRetryLevel.textContent = cleared ? 'REPLAY' : 'RETRY LEVEL';

    this.showScreen('gameover');
  }

  resizeStormOverlay(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    if (this.stormSnowCanvas) {
      this.stormSnowCanvas.width = Math.round(w * dpr);
      this.stormSnowCanvas.height = Math.round(h * dpr);
      this.stormCanvasCleared = true;
    }
    if (this.avalancheCrystalCanvas) {
      this.avalancheCrystalCanvas.width = Math.round(w * dpr);
      this.avalancheCrystalCanvas.height = Math.round(h * dpr);
      this.avalancheCrystalCleared = true;
      this.lastCrystalDrawIntensity = -1;
    }
  }

  private clearStormSnowCanvas(): void {
    if (!this.stormSnowCanvas || !this.stormSnowCtx || this.stormCanvasCleared) return;
    this.stormSnowCtx.clearRect(0, 0, this.stormSnowCanvas.width, this.stormSnowCanvas.height);
    this.stormCanvasCleared = true;
  }

  private clearAvalancheCrystalCanvas(): void {
    if (!this.avalancheCrystalCanvas || !this.avalancheCrystalCtx || this.avalancheCrystalCleared) {
      return;
    }
    this.avalancheCrystalCtx.clearRect(
      0,
      0,
      this.avalancheCrystalCanvas.width,
      this.avalancheCrystalCanvas.height,
    );
    this.avalancheCrystalCleared = true;
    this.lastCrystalDrawIntensity = 0;
  }

  /** Builds deterministic perimeter ice-shard & dendritic frost crystal clusters around all 4 edges & corners */
  private initAvalancheCrystalClusters(): void {
    const clusters: CrystalEdgeCluster[] = [];
    // Deterministic pseudo-random helper so crystal geometry never jitters on resize
    let seed = 4219;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // 4 heavy corner crystal formations (2 overlapping spears per corner)
    const cornerSpecs: Array<[number, number, number]> = [
      [0, 0.02, 0.42],
      [3, 0.03, -0.38],
      [0, 0.98, -0.42],
      [1, 0.03, 0.38],
      [2, 0.02, -0.42],
      [3, 0.97, 0.38],
      [2, 0.98, 0.42],
      [1, 0.97, -0.38],
    ];
    for (const [edge, t, skew] of cornerSpecs) {
      clusters.push({
        edge,
        t,
        reach: 0.145 + rand() * 0.045,
        spread: 0.055 + rand() * 0.022,
        skew,
        threshold: 0.04,
        isCorner: true,
        phase: rand() * Math.PI * 2,
      });
    }

    // Perimeter edge ice-crystal clusters creeping inward along top, right, bottom, left borders
    const perEdge = 7;
    for (let edge = 0; edge < 4; edge++) {
      for (let i = 0; i < perEdge; i++) {
        const t = 0.08 + (i / (perEdge - 1)) * 0.84 + (rand() - 0.5) * 0.04;
        const nearCorner = Math.min(t, 1 - t) < 0.22;
        clusters.push({
          edge,
          t: Math.max(0.04, Math.min(0.96, t)),
          reach: (nearCorner ? 0.095 : 0.062) + rand() * 0.032,
          spread: 0.032 + rand() * 0.02,
          skew: (rand() - 0.5) * 0.48,
          threshold: nearCorner ? 0.12 : 0.22 + rand() * 0.18,
          isCorner: false,
          phase: rand() * Math.PI * 2,
        });
      }
    }

    this.avalancheCrystalClusters = clusters;
  }

  /** Continuously drives the dynamic Endless Avalanche freezing ice-crystal edge overlay (0..1) */
  setAvalancheFreezeState(intensity: number): void {
    const clamped = Math.max(0, Math.min(1, intensity));
    this.avalancheFreezeIntensity = clamped;
    if (this.avalancheFreezeVignette) {
      this.avalancheFreezeVignette.style.setProperty('--freeze-intensity', clamped.toFixed(3));
    }
    if (clamped <= 0.005) {
      this.clearAvalancheCrystalCanvas();
    }
  }

  private renderAvalancheCrystalVignette(): void {
    if (!this.avalancheCrystalCanvas || !this.avalancheCrystalCtx) return;
    const intensity = this.avalancheFreezeIntensity;
    if (intensity <= 0.005) {
      this.clearAvalancheCrystalCanvas();
      return;
    }

    // Only redraw when intensity shifts meaningfully or gentle frost shimmer ticks
    const shimmer = Math.sin(this.stormElapsed * 2.2) * 0.03;
    const effective = Math.max(0, Math.min(1, intensity + shimmer * intensity));
    if (
      !this.avalancheCrystalCleared &&
      Math.abs(effective - this.lastCrystalDrawIntensity) < 0.0045
    ) {
      return;
    }
    this.lastCrystalDrawIntensity = effective;
    this.avalancheCrystalCleared = false;

    const ctx = this.avalancheCrystalCtx;
    const w = this.avalancheCrystalCanvas.width;
    const h = this.avalancheCrystalCanvas.height;
    const minDim = Math.min(w, h);
    ctx.clearRect(0, 0, w, h);

    // Draw sharp faceted crystalline frost shards creeping inward from every edge & corner
    for (const c of this.avalancheCrystalClusters) {
      if (effective <= c.threshold) continue;
      const growth = Math.min(1, (effective - c.threshold) / Math.max(0.15, 1 - c.threshold));
      const eased = growth * (2 - growth); // smooth ease-out inward creep

      let ox = 0;
      let oy = 0;
      let baseAngle = 0;
      if (c.edge === 0) {
        ox = c.t * w;
        oy = -2;
        baseAngle = Math.PI * 0.5;
      } else if (c.edge === 1) {
        ox = w + 2;
        oy = c.t * h;
        baseAngle = Math.PI;
      } else if (c.edge === 2) {
        ox = c.t * w;
        oy = h + 2;
        baseAngle = -Math.PI * 0.5;
      } else {
        ox = -2;
        oy = c.t * h;
        baseAngle = 0;
      }

      const len = c.reach * minDim * (0.35 + eased * 0.92);
      const halfW = c.spread * minDim * (0.55 + eased * 0.55);
      const angle = baseAngle + c.skew;
      const shimmerAlpha = 0.85 + Math.sin(this.stormElapsed * 3.1 + c.phase) * 0.15;
      const alpha = Math.min(0.92, (c.isCorner ? 0.86 : 0.72) * eased * shimmerAlpha);

      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(angle);

      // Primary sharp faceted ice-crystal spear
      const grad = ctx.createLinearGradient(0, 0, len, 0);
      grad.addColorStop(0, `rgba(232, 253, 255, ${(alpha * 0.92).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(148, 236, 255, ${(alpha * 0.58).toFixed(3)})`);
      grad.addColorStop(1, `rgba(74, 212, 255, ${(alpha * 0.08).toFixed(3)})`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -halfW);
      ctx.lineTo(len * 0.48, -halfW * 0.56);
      ctx.lineTo(len, 0);
      ctx.lineTo(len * 0.48, halfW * 0.56);
      ctx.lineTo(0, halfW);
      ctx.closePath();
      ctx.fill();

      // Bright specular crystalline bevel edge & central spine
      ctx.strokeStyle = `rgba(240, 254, 255, ${(alpha * 0.88).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.1, (c.isCorner ? 2.1 : 1.5) * (minDim / 720));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len * 0.96, 0);
      // Dendritic frost side-needles branching off the crystal spine
      const branchA = len * 0.36;
      const branchB = len * 0.64;
      ctx.moveTo(branchA, 0);
      ctx.lineTo(branchA + len * 0.22, -halfW * 0.72);
      ctx.moveTo(branchA, 0);
      ctx.lineTo(branchA + len * 0.22, halfW * 0.72);
      ctx.moveTo(branchB, 0);
      ctx.lineTo(branchB + len * 0.17, -halfW * 0.42);
      ctx.moveTo(branchB, 0);
      ctx.lineTo(branchB + len * 0.17, halfW * 0.42);
      ctx.stroke();

      // Secondary sharp diagonal ice-shard splinter for thicker freeze stages
      if (eased > 0.35) {
        const subLen = len * 0.68 * ((eased - 0.35) / 0.65);
        ctx.fillStyle = `rgba(216, 250, 255, ${(alpha * 0.44).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(len * 0.12, -halfW * 0.45);
        ctx.lineTo(len * 0.12 + subLen * 0.88, -halfW * 1.05);
        ctx.lineTo(len * 0.12 + subLen * 0.42, -halfW * 0.18);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(len * 0.12, halfW * 0.45);
        ctx.lineTo(len * 0.12 + subLen * 0.88, halfW * 1.05);
        ctx.lineTo(len * 0.12 + subLen * 0.42, halfW * 0.18);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  /** Continuously drives the dynamic edge frost vignette and swirling camera snow overlay (0..1) */
  setStormOverlayState(intensity: number, windValue: number): void {
    const clamped = Math.max(0, Math.min(1, intensity));
    this.stormIntensity = clamped;
    this.stormWindValue = windValue;
    this.blizzardVignette.style.setProperty('--storm-intensity', clamped.toFixed(3));
    if (clamped <= 0.005) {
      this.clearStormSnowCanvas();
    }
  }

  private renderStormSnowOverlay(dt: number): void {
    if (!this.stormSnowCanvas || !this.stormSnowCtx) return;
    if (this.stormIntensity <= 0.005) {
      this.clearStormSnowCanvas();
      return;
    }

    const ctx = this.stormSnowCtx;
    const w = this.stormSnowCanvas.width;
    const h = this.stormSnowCanvas.height;
    ctx.clearRect(0, 0, w, h);
    this.stormCanvasCleared = false;

    this.stormElapsed += dt;
    const intensity = this.stormIntensity;
    const windDir = Math.abs(this.stormWindValue) > 0.08 ? Math.sign(this.stormWindValue) : 1;
    const windMag = 0.65 + Math.abs(this.stormWindValue) * 1.15;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    // Subtle swirling frost-mist arcs near screen corners (keeps center aim zone crisp and readable)
    const swirlPulse = 0.72 + Math.sin(this.stormElapsed * 2.4) * 0.28;
    const edgeGrad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.34,
      w * 0.5,
      h * 0.5,
      Math.hypot(w, h) * 0.56,
    );
    edgeGrad.addColorStop(0, 'rgba(180, 238, 255, 0)');
    edgeGrad.addColorStop(0.68, `rgba(176, 234, 255, ${(0.08 * intensity * swirlPulse).toFixed(3)})`);
    edgeGrad.addColorStop(1, `rgba(224, 250, 255, ${(0.28 * intensity * swirlPulse).toFixed(3)})`);
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, w, h);

    // Swirling wind-driven snow flakes & diagonal snow streaks across the visor
    const activeCount = Math.max(12, Math.floor(this.stormFlakes.length * (0.25 + intensity * 0.75)));
    ctx.lineCap = 'round';

    for (let i = 0; i < activeCount; i++) {
      const f = this.stormFlakes[i];
      const swirl = Math.sin(this.stormElapsed * f.swirlFreq + f.swirlPhase);
      const dx = (f.speedX * windMag * windDir + swirl * 0.14) * dt * (0.65 + intensity * 0.85);
      const dy = (f.speedY + Math.cos(this.stormElapsed * f.swirlFreq * 0.8 + f.swirlPhase) * 0.12) * dt * (0.7 + intensity * 0.75);

      f.x += dx;
      f.y += dy;
      if (f.x > 1.06) f.x -= 1.12;
      if (f.x < -0.06) f.x += 1.12;
      if (f.y > 1.06) {
        f.y -= 1.12;
        f.x = Math.random();
      }

      const px = f.x * w;
      const py = f.y * h;

      // Soften particles near the central crosshair so aiming stays crisp & fair
      const nx = (f.x - 0.5) * 2;
      const ny = (f.y - 0.5) * 2;
      const centerDist = Math.hypot(nx, ny);
      const centerFade = Math.min(1, 0.28 + Math.max(0, centerDist - 0.24) * 1.15);
      const alpha = f.alpha * intensity * centerFade;
      if (alpha <= 0.02) continue;

      if (f.isStreak) {
        const len = (14 + f.r * 5.2) * dpr * (0.55 + intensity * 0.65);
        ctx.strokeStyle = `rgba(232, 250, 255, ${(alpha * 0.75).toFixed(3)})`;
        ctx.lineWidth = Math.max(1, f.r * 0.55 * dpr);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - windDir * len * 0.9, py - len * 0.42);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(244, 252, 255, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, f.r * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  updateEffects(dt: number): void {
    this.renderStormSnowOverlay(dt);
    this.renderAvalancheCrystalVignette();

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      if (this.hitFlashTimer <= 0) {
        this.reticleEl.classList.remove('hit-flash');
      }
    }
    if (this.bossHitFlashTimer > 0) {
      this.bossHitFlashTimer -= dt;
      if (this.bossHitFlashTimer <= 0) {
        this.bossHudBar.classList.remove('hit-flash');
      }
    }
    if (this.yetiSplatTimer > 0) {
      this.yetiSplatTimer -= dt;
      if (this.yetiSplatTimer <= 0) {
        this.yetiSplatVignette.classList.remove('active');
      }
    }
    if (this.iceShieldFlashTimer > 0) {
      this.iceShieldFlashTimer -= dt;
      if (this.iceShieldFlashTimer <= 0) {
        this.iceShieldVignette.classList.remove('deflect-flash');
        this.iceShieldBanner.classList.remove('deflect-flash');
      }
    }
    if (this.crystalChillFlashTimer > 0) {
      this.crystalChillFlashTimer -= dt;
      if (this.crystalChillFlashTimer <= 0) {
        this.crystalChillVignette?.classList.remove('flash');
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.el.remove();
        this.popups.splice(i, 1);
        continue;
      }
      const prog = p.age / p.maxAge;
      const lift = prog * 54;
      p.el.style.top = `${p.y - lift}px`;
      p.el.style.opacity = String(Math.max(0, 1 - Math.pow(prog, 1.8)));
    }
  }
}
