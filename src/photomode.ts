import { drawSnowAvatarToCanvas } from './avatar';
import {
  AvatarCostumeId,
  AvatarHatId,
  GameMode,
  PhotoStickerKind,
  PolaroidFrameId,
} from './types';
import { ytPlayables } from './ytPlayables';

export interface PhotoSnapshotMeta {
  score: number;
  combo: number;
  maxCombo: number;
  level: number;
  zoneName: string;
  mode: GameMode;
  auroraActive: boolean;
  hatId: AvatarHatId;
  costumeId: AvatarCostumeId;
}

interface PlacedSticker {
  id: number;
  kind: PhotoStickerKind;
  /** Normalized 0..1 coordinates inside the photo viewport area */
  nx: number;
  ny: number;
  scale: number;
  rotation: number;
}

export interface PhotoModeCallbacks {
  onCaptureCanvas: (forceAurora: boolean) => HTMLCanvasElement;
  onRestoreAtmosphere: () => void;
  onPlayShutter: () => void;
  onPlayUiClick: () => void;
  onOpenChange: (open: boolean) => void;
}

interface FrameDef {
  id: PolaroidFrameId;
  label: string;
}

const POLAROID_FRAMES: FrameDef[] = [
  { id: 'classic_polaroid', label: 'CLASSIC POLAROID' },
  { id: 'aurora_holo', label: 'AURORA HOLO' },
  { id: 'festive_holly', label: 'FESTIVE HOLLY' },
];

interface StickerPaletteItem {
  kind: PhotoStickerKind;
  label: string;
  icon: string;
}

const STICKER_PALETTE: StickerPaletteItem[] = [
  { kind: 'avatar', label: 'Snow-Avatar', icon: '☃' },
  { kind: 'elf_hat', label: 'Elf Hat', icon: '🧝' },
  { kind: 'snowflake', label: 'Snowflake', icon: '❄' },
  { kind: 'candy_cane', label: 'Candy Cane', icon: '🍬' },
  { kind: 'golden_bell', label: 'Golden Bell', icon: '🔔' },
  { kind: 'yeti', label: 'Giant Yeti', icon: '🦍' },
  { kind: 'combo_badge', label: 'Combo Streak', icon: '⚡' },
];

const COMP_W = 840;
const COMP_H = 980;
const PHOTO_X = 48;
const PHOTO_Y = 52;
const PHOTO_W = COMP_W - 96;
const PHOTO_H = 720;

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export class PhotoModeController {
  private callbacks: PhotoModeCallbacks;
  private modalEl = document.getElementById('photo-modal')!;
  private previewCanvas = document.getElementById('photo-preview-canvas') as HTMLCanvasElement;
  private previewCtx: CanvasRenderingContext2D | null =
    this.previewCanvas?.getContext('2d', { willReadFrequently: true }) ?? null;
  private frameButtonsWrap = document.getElementById('photo-frame-buttons')!;
  private stickerPaletteWrap = document.getElementById('photo-sticker-palette')!;
  private btnClose = document.getElementById('btn-close-photo') as HTMLButtonElement;
  private btnAuroraToggle = document.getElementById('btn-photo-aurora') as HTMLButtonElement;
  private btnCaptionToggle = document.getElementById('btn-photo-caption') as HTMLButtonElement;
  private btnClearStickers = document.getElementById('btn-photo-clear-stickers') as HTMLButtonElement;
  private btnShare = document.getElementById('btn-photo-share') as HTMLButtonElement;
  private statusEl = document.getElementById('photo-status-msg')!;

  private isOpen = false;
  private capturedImage: HTMLCanvasElement | null = null;
  private meta: PhotoSnapshotMeta = {
    score: 0,
    combo: 1,
    maxCombo: 1,
    level: 1,
    zoneName: 'Sunlit Meadow',
    mode: 'campaign',
    auroraActive: false,
    hatId: 'elf_hat',
    costumeId: 'gingerbread_scarf',
  };

  private selectedFrame: PolaroidFrameId = 'classic_polaroid';
  private forceAurora = true;
  private showCaption = true;
  private stickers: PlacedSticker[] = [];
  private nextStickerId = 1;
  private draggingStickerId: number | null = null;

  constructor(callbacks: PhotoModeCallbacks) {
    this.callbacks = callbacks;
    if (this.previewCanvas) {
      this.previewCanvas.width = COMP_W;
      this.previewCanvas.height = COMP_H;
    }

    this.buildFrameButtons();
    this.buildStickerButtons();
    this.bindEvents();
  }

  isPhotoModeOpen(): boolean {
    return this.isOpen;
  }

  open(meta: PhotoSnapshotMeta): void {
    this.meta = { ...meta };
    this.isOpen = true;
    // Default Aurora ON if already in Aurora or so players immediately get the Aurora Borealis skybox option
    this.forceAurora = true;
    this.updateToggleLabels();
    this.statusEl.textContent = 'Drag stickers on the Polaroid to customize your AR shot!';

    // Seed a default Snow-Avatar + Combo Badge sticker so the snapshot looks festive immediately
    if (this.stickers.length === 0) {
      this.stickers = [
        {
          id: this.nextStickerId++,
          kind: 'avatar',
          nx: 0.16,
          ny: 0.80,
          scale: 1.0,
          rotation: -0.05,
        },
        {
          id: this.nextStickerId++,
          kind: 'combo_badge',
          nx: 0.76,
          ny: 0.16,
          scale: 1.0,
          rotation: 0.05,
        },
      ];
    }

    this.callbacks.onOpenChange(true);
    this.captureSnapshot();
    this.modalEl.classList.add('active');
    this.callbacks.onPlayShutter();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.draggingStickerId = null;
    this.modalEl.classList.remove('active');
    this.callbacks.onRestoreAtmosphere();
    this.callbacks.onOpenChange(false);
  }

  private captureSnapshot(): void {
    this.capturedImage = this.callbacks.onCaptureCanvas(this.forceAurora);
    this.renderComposite();
  }

  private buildFrameButtons(): void {
    this.frameButtonsWrap.innerHTML = '';
    for (const f of POLAROID_FRAMES) {
      const btn = document.createElement('button');
      btn.className = `photo-chip-btn${f.id === this.selectedFrame ? ' active' : ''}`;
      btn.textContent = f.label;
      btn.dataset.frameId = f.id;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectedFrame = f.id;
        this.callbacks.onPlayUiClick();
        this.syncFrameButtons();
        this.renderComposite();
      });
      this.frameButtonsWrap.appendChild(btn);
    }
  }

  private syncFrameButtons(): void {
    const btns = this.frameButtonsWrap.querySelectorAll<HTMLButtonElement>('.photo-chip-btn');
    btns.forEach((b) => {
      b.classList.toggle('active', b.dataset.frameId === this.selectedFrame);
    });
  }

  private buildStickerButtons(): void {
    this.stickerPaletteWrap.innerHTML = '';
    for (const item of STICKER_PALETTE) {
      const btn = document.createElement('button');
      btn.className = 'photo-sticker-btn';
      btn.innerHTML = `<span class="photo-sticker-ico">${item.icon}</span><span>${item.label}</span>`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.addSticker(item.kind);
      });
      this.stickerPaletteWrap.appendChild(btn);
    }
  }

  private addSticker(kind: PhotoStickerKind): void {
    this.callbacks.onPlayUiClick();
    // Place near an uncluttered spot with slight jitter so multiple stickers don't stack directly
    const idx = this.stickers.length;
    const spots: Array<[number, number]> = [
      [0.2, 0.24],
      [0.8, 0.24],
      [0.5, 0.22],
      [0.2, 0.78],
      [0.8, 0.78],
      [0.5, 0.76],
    ];
    const [bx, by] = spots[idx % spots.length];
    const jitterX = ((idx * 37) % 10 - 5) * 0.012;
    const jitterY = ((idx * 53) % 10 - 5) * 0.012;
    this.stickers.push({
      id: this.nextStickerId++,
      kind,
      nx: Math.max(0.1, Math.min(0.9, bx + jitterX)),
      ny: Math.max(0.1, Math.min(0.9, by + jitterY)),
      scale: 1.0,
      rotation: ((idx % 3) - 1) * 0.08,
    });
    if (this.stickers.length > 14) {
      this.stickers.shift();
    }
    this.statusEl.textContent = 'Sticker added! Drag it anywhere on the snapshot.';
    this.renderComposite();
  }

  private updateToggleLabels(): void {
    this.btnAuroraToggle.textContent = this.forceAurora
      ? '🌌 AURORA SKYBOX: ON'
      : '🌌 AURORA SKYBOX: LIVE';
    this.btnAuroraToggle.classList.toggle('active', this.forceAurora);
    this.btnCaptionToggle.textContent = this.showCaption
      ? '🏷 COMBO STAMP: ON'
      : '🏷 COMBO STAMP: OFF';
    this.btnCaptionToggle.classList.toggle('active', this.showCaption);
  }

  private bindEvents(): void {
    this.btnClose.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onPlayUiClick();
      this.close();
    });

    this.btnAuroraToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      this.forceAurora = !this.forceAurora;
      this.updateToggleLabels();
      this.callbacks.onPlayShutter();
      this.captureSnapshot();
      this.statusEl.textContent = this.forceAurora
        ? 'Aurora Borealis skybox activated for snapshot!'
        : 'Restored live level skybox for snapshot.';
    });

    this.btnCaptionToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      this.showCaption = !this.showCaption;
      this.updateToggleLabels();
      this.callbacks.onPlayUiClick();
      this.renderComposite();
    });

    this.btnClearStickers.addEventListener('click', (e) => {
      e.stopPropagation();
      this.stickers = [];
      this.callbacks.onPlayUiClick();
      this.renderComposite();
      this.statusEl.textContent = 'Stickers cleared. Tap any sticker below to add!';
    });

    this.btnShare.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onPlayShutter();
      this.exportAndShare();
    });

    // Dragging placed stickers on the Polaroid preview canvas
    const clientToComp = (clientX: number, clientY: number): { x: number; y: number } => {
      const rect = this.previewCanvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / Math.max(1, rect.width)) * COMP_W;
      const y = ((clientY - rect.top) / Math.max(1, rect.height)) * COMP_H;
      return { x, y };
    };

    this.previewCanvas.addEventListener('pointerdown', (e) => {
      if (!this.isOpen) return;
      const pt = clientToComp(e.clientX, e.clientY);
      // Hit-test topmost sticker first
      for (let i = this.stickers.length - 1; i >= 0; i--) {
        const st = this.stickers[i];
        const sx = PHOTO_X + st.nx * PHOTO_W;
        const sy = PHOTO_Y + st.ny * PHOTO_H;
        if (Math.hypot(pt.x - sx, pt.y - sy) <= 78 * st.scale) {
          this.draggingStickerId = st.id;
          // Bring to front
          this.stickers.splice(i, 1);
          this.stickers.push(st);
          this.previewCanvas.setPointerCapture?.(e.pointerId);
          this.renderComposite();
          return;
        }
      }
    });

    this.previewCanvas.addEventListener('pointermove', (e) => {
      if (this.draggingStickerId === null) return;
      const st = this.stickers.find((s) => s.id === this.draggingStickerId);
      if (!st) return;
      const pt = clientToComp(e.clientX, e.clientY);
      st.nx = Math.max(0.06, Math.min(0.94, (pt.x - PHOTO_X) / PHOTO_W));
      st.ny = Math.max(0.06, Math.min(0.94, (pt.y - PHOTO_Y) / PHOTO_H));
      this.renderComposite();
    });

    const endDrag = (): void => {
      this.draggingStickerId = null;
    };
    this.previewCanvas.addEventListener('pointerup', endDrag);
    this.previewCanvas.addEventListener('pointercancel', endDrag);
  }

  renderComposite(): void {
    const ctx = this.previewCtx;
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, COMP_W, COMP_H);

    // 1. Frame outer background
    this.drawPolaroidFrameBase(ctx);

    // 2. Draw captured 3D AR scene inside the Polaroid photo viewport (cover fit)
    if (this.capturedImage && this.capturedImage.width > 0 && this.capturedImage.height > 0) {
      const srcW = this.capturedImage.width;
      const srcH = this.capturedImage.height;
      const srcAspect = srcW / srcH;
      const dstAspect = PHOTO_W / PHOTO_H;
      let sx = 0;
      let sy = 0;
      let sw = srcW;
      let sh = srcH;
      if (srcAspect > dstAspect) {
        sw = srcH * dstAspect;
        sx = (srcW - sw) * 0.5;
      } else {
        sh = srcW / dstAspect;
        sy = (srcH - sh) * 0.5;
      }
      ctx.drawImage(this.capturedImage, sx, sy, sw, sh, PHOTO_X, PHOTO_Y, PHOTO_W, PHOTO_H);
    } else {
      const fallbackGrad = ctx.createLinearGradient(0, PHOTO_Y, 0, PHOTO_Y + PHOTO_H);
      fallbackGrad.addColorStop(0, '#091f3e');
      fallbackGrad.addColorStop(1, '#1d4f82');
      ctx.fillStyle = fallbackGrad;
      ctx.fillRect(PHOTO_X, PHOTO_Y, PHOTO_W, PHOTO_H);
    }

    // Subtle AR visor corners inside the snapshot
    ctx.strokeStyle =
      this.selectedFrame === 'festive_holly'
        ? 'rgba(255, 212, 77, 0.85)'
        : 'rgba(110, 246, 255, 0.85)';
    ctx.lineWidth = 3.5;
    const cLen = 30;
    const pad = 16;
    ctx.beginPath();
    // TL
    ctx.moveTo(PHOTO_X + pad, PHOTO_Y + pad + cLen);
    ctx.lineTo(PHOTO_X + pad, PHOTO_Y + pad);
    ctx.lineTo(PHOTO_X + pad + cLen, PHOTO_Y + pad);
    // TR
    ctx.moveTo(PHOTO_X + PHOTO_W - pad - cLen, PHOTO_Y + pad);
    ctx.lineTo(PHOTO_X + PHOTO_W - pad, PHOTO_Y + pad);
    ctx.lineTo(PHOTO_X + PHOTO_W - pad, PHOTO_Y + pad + cLen);
    // BL
    ctx.moveTo(PHOTO_X + pad, PHOTO_Y + PHOTO_H - pad - cLen);
    ctx.lineTo(PHOTO_X + pad, PHOTO_Y + PHOTO_H - pad);
    ctx.lineTo(PHOTO_X + pad + cLen, PHOTO_Y + PHOTO_H - pad);
    // BR
    ctx.moveTo(PHOTO_X + PHOTO_W - pad - cLen, PHOTO_Y + PHOTO_H - pad);
    ctx.lineTo(PHOTO_X + PHOTO_W - pad, PHOTO_Y + PHOTO_H - pad);
    ctx.lineTo(PHOTO_X + PHOTO_W - pad, PHOTO_Y + PHOTO_H - pad - cLen);
    ctx.stroke();

    // 3. Draw placed stickers
    for (const st of this.stickers) {
      const sx = PHOTO_X + st.nx * PHOTO_W;
      const sy = PHOTO_Y + st.ny * PHOTO_H;
      this.drawSticker(ctx, st, sx, sy);
    }

    // Crisp inner photo bezel
    ctx.strokeStyle =
      this.selectedFrame === 'classic_polaroid'
        ? 'rgba(18, 42, 68, 0.25)'
        : this.selectedFrame === 'aurora_holo'
          ? 'rgba(82, 255, 186, 0.78)'
          : 'rgba(255, 212, 77, 0.82)';
    ctx.lineWidth = 3;
    ctx.strokeRect(PHOTO_X, PHOTO_Y, PHOTO_W, PHOTO_H);

    // 4. Frame foreground accents & Polaroid bottom caption stamp
    this.drawPolaroidFrameAccentsAndCaption(ctx);
  }

  private drawPolaroidFrameBase(ctx: CanvasRenderingContext2D): void {
    if (this.selectedFrame === 'classic_polaroid') {
      const g = ctx.createLinearGradient(0, 0, COMP_W, COMP_H);
      g.addColorStop(0, '#fcfdff');
      g.addColorStop(1, '#e6f2fa');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, COMP_W, COMP_H);
      ctx.strokeStyle = '#b9d4e8';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, COMP_W - 6, COMP_H - 6);
    } else if (this.selectedFrame === 'aurora_holo') {
      const g = ctx.createLinearGradient(0, 0, COMP_W, COMP_H);
      g.addColorStop(0, '#071a2f');
      g.addColorStop(0.5, '#0d2642');
      g.addColorStop(1, '#1a163d');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, COMP_W, COMP_H);
      const rim = ctx.createLinearGradient(0, 0, COMP_W, COMP_H);
      rim.addColorStop(0, '#52ffba');
      rim.addColorStop(0.5, '#5eeeff');
      rim.addColorStop(1, '#b074ff');
      ctx.strokeStyle = rim;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, COMP_W - 10, COMP_H - 10);
    } else {
      // Festive Holly Frame
      const g = ctx.createLinearGradient(0, 0, COMP_W, COMP_H);
      g.addColorStop(0, '#8f1b2b');
      g.addColorStop(0.5, '#b62436');
      g.addColorStop(1, '#155c3c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, COMP_W, COMP_H);
      ctx.strokeStyle = '#ffd44d';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, COMP_W - 10, COMP_H - 10);
    }
  }

  private drawPolaroidFrameAccentsAndCaption(ctx: CanvasRenderingContext2D): void {
    const isLight = this.selectedFrame === 'classic_polaroid';

    // Festive Holly corner sprigs
    if (this.selectedFrame === 'festive_holly') {
      const drawHolly = (hx: number, hy: number): void => {
        ctx.save();
        ctx.translate(hx, hy);
        ctx.fillStyle = '#23a65f';
        ctx.beginPath();
        ctx.ellipse(-18, -4, 18, 9, -0.4, 0, Math.PI * 2);
        ctx.ellipse(18, -4, 18, 9, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff3b52';
        ctx.beginPath();
        ctx.arc(-6, 4, 6.5, 0, Math.PI * 2);
        ctx.arc(6, 4, 6.5, 0, Math.PI * 2);
        ctx.arc(0, -4, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawHolly(56, 32);
      drawHolly(COMP_W - 56, 32);
      drawHolly(56, COMP_H - 36);
      drawHolly(COMP_W - 56, COMP_H - 36);
    }

    // Bottom Polaroid caption strip
    const titleY = PHOTO_Y + PHOTO_H + 66;
    const subY = PHOTO_Y + PHOTO_H + 112;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (this.showCaption) {
      const bestCombo = Math.max(this.meta.combo, this.meta.maxCombo);
      const modeTag =
        this.meta.mode === 'daily'
          ? 'DAILY CHALLENGE'
          : this.meta.mode === 'endless'
            ? 'ENDLESS AVALANCHE'
            : `LEVEL ${this.meta.level} • ${this.meta.zoneName.toUpperCase()}`;
      const skyTag = this.forceAurora || this.meta.auroraActive ? 'AURORA BOREALIS AR' : 'WINTER AR';

      ctx.font = '700 34px "ChakraPetch", sans-serif';
      ctx.fillStyle = isLight ? '#0c2744' : '#ffffff';
      ctx.fillText(
        `FROSTY TARGET RUSH  •  x${bestCombo} COMBO`,
        COMP_W * 0.5,
        titleY,
      );

      ctx.font = '700 22px "ChakraPetch", sans-serif';
      ctx.fillStyle = isLight
        ? '#1a6da8'
        : this.selectedFrame === 'aurora_holo'
          ? '#6bffb8'
          : '#ffe484';
      ctx.fillText(
        `SCORE ${ytPlayables.formatNumber(this.meta.score)}  •  ${modeTag}  •  ${skyTag}`,
        COMP_W * 0.5,
        subY,
      );
    } else {
      ctx.font = '700 28px "ChakraPetch", sans-serif';
      ctx.fillStyle = isLight ? '#174066' : '#d8f6ff';
      ctx.fillText('FROSTY TARGET RUSH • HOLIDAY AR', COMP_W * 0.5, PHOTO_Y + PHOTO_H + 92);
    }
  }

  private drawSticker(
    ctx: CanvasRenderingContext2D,
    st: PlacedSticker,
    cx: number,
    cy: number,
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(st.rotation);
    ctx.scale(st.scale, st.scale);

    // Subtle crisp sticker shadow (skip for avatar which uses nested clips)
    if (st.kind !== 'avatar') {
      ctx.shadowColor = 'rgba(4, 14, 30, 0.42)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
    }

    if (st.kind === 'avatar') {
      drawSnowAvatarToCanvas(
        ctx,
        0,
        0,
        156,
        this.meta.hatId,
        this.meta.costumeId,
        true,
      );
    } else if (st.kind === 'snowflake') {
      ctx.strokeStyle = '#d8fbff';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -48);
        ctx.moveTo(0, -28);
        ctx.lineTo(-14, -40);
        ctx.moveTo(0, -28);
        ctx.lineTo(14, -40);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#5eeeff';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
    } else if (st.kind === 'elf_hat') {
      // Standalone glossy Elf Hat sticker
      ctx.fillStyle = '#1fa35d';
      ctx.beginPath();
      ctx.moveTo(-44, 24);
      ctx.quadraticCurveTo(-16, -42, 46, -34);
      ctx.quadraticCurveTo(18, -2, 42, 24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#e0354b';
      ctx.beginPath();
      roundRectPath(ctx, -48, 16, 96, 18, 9);
      ctx.fill();
      ctx.fillStyle = '#ffd44d';
      ctx.beginPath();
      ctx.arc(48, -32, 13, 0, Math.PI * 2);
      ctx.fill();
    } else if (st.kind === 'candy_cane') {
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(10, 48);
      ctx.lineTo(10, -16);
      ctx.arc(-10, -16, 20, 0, Math.PI, true);
      ctx.stroke();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#e62e46';
      ctx.setLineDash([12, 14]);
      ctx.beginPath();
      ctx.moveTo(10, 48);
      ctx.lineTo(10, -16);
      ctx.arc(-10, -16, 20, 0, Math.PI, true);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (st.kind === 'golden_bell') {
      const grad = ctx.createLinearGradient(-34, -40, 34, 34);
      grad.addColorStop(0, '#fff4a3');
      grad.addColorStop(0.5, '#ffd44d');
      grad.addColorStop(1, '#d6820a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -44);
      ctx.quadraticCurveTo(36, -36, 40, 26);
      ctx.lineTo(-40, 26);
      ctx.quadraticCurveTo(-36, -36, 0, -44);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.fillStyle = '#b56304';
      ctx.beginPath();
      ctx.arc(0, 34, 11, 0, Math.PI * 2);
      ctx.fill();
    } else if (st.kind === 'yeti') {
      // Cute roaring Giant Yeti head badge sticker
      ctx.fillStyle = '#e6f5ff';
      ctx.beginPath();
      ctx.arc(0, 4, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#70e8ff';
      ctx.lineWidth = 4;
      ctx.stroke();
      // Ice horns
      ctx.fillStyle = '#5eeeff';
      ctx.beginPath();
      ctx.moveTo(-28, -24);
      ctx.lineTo(-42, -52);
      ctx.lineTo(-10, -34);
      ctx.closePath();
      ctx.moveTo(28, -24);
      ctx.lineTo(42, -52);
      ctx.lineTo(10, -34);
      ctx.closePath();
      ctx.fill();
      // Face plate & glowing eyes
      ctx.fillStyle = '#7da9cc';
      ctx.beginPath();
      ctx.ellipse(0, 8, 28, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5eeeff';
      ctx.beginPath();
      ctx.arc(-11, 2, 5, 0, Math.PI * 2);
      ctx.arc(11, 2, 5, 0, Math.PI * 2);
      ctx.fill();
      // Roaring mouth + fangs
      ctx.fillStyle = '#182b45';
      ctx.beginPath();
      roundRectPath(ctx, -14, 13, 28, 12, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-10, 13);
      ctx.lineTo(-6, 20);
      ctx.lineTo(-2, 13);
      ctx.moveTo(10, 13);
      ctx.lineTo(6, 20);
      ctx.lineTo(2, 13);
      ctx.fill();
    } else if (st.kind === 'combo_badge') {
      const bestCombo = Math.max(this.meta.combo, this.meta.maxCombo);
      const pillGrad = ctx.createLinearGradient(-96, -34, 96, 34);
      pillGrad.addColorStop(0, '#ff8d1a');
      pillGrad.addColorStop(1, '#ffd44d');
      ctx.fillStyle = pillGrad;
      ctx.beginPath();
      roundRectPath(ctx, -96, -34, 192, 68, 34);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1a1204';
      ctx.font = '700 25px "ChakraPetch", sans-serif';
      ctx.fillText(`⚡ x${bestCombo} STREAK`, 0, -5);
      ctx.font = '700 13px "ChakraPetch", sans-serif';
      ctx.fillText('FROST COMBO', 0, 18);
    }

    ctx.restore();
  }

  private async exportAndShare(): Promise<void> {
    this.renderComposite();
    const filename = `frosty-target-rush-x${Math.max(this.meta.combo, this.meta.maxCombo)}-ar.png`;

    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        this.previewCanvas.toBlob((b) => resolve(b), 'image/png'),
      );

      if (blob && typeof navigator !== 'undefined' && typeof File !== 'undefined') {
        const file = new File([blob], filename, { type: 'image/png' });
        const nav = navigator as Navigator & {
          canShare?: (data: { files?: File[] }) => boolean;
          share?: (data: { files?: File[]; title?: string; text?: string }) => Promise<void>;
        };
        if (nav.canShare?.({ files: [file] }) && nav.share) {
          try {
            await nav.share({
              files: [file],
              title: 'Frosty Target Rush — Holiday AR Snapshot',
              text: `Check out my x${Math.max(this.meta.combo, this.meta.maxCombo)} combo streak in Frosty Target Rush!`,
            });
            this.statusEl.textContent = '✓ Snapshot shared!';
            return;
          } catch {
            // User canceled share or unsupported — fall through to direct PNG download
          }
        }
      }

      // Direct PNG download fallback
      const dataUrl = this.previewCanvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = filename;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      link.remove();
      this.statusEl.textContent = `✓ Polaroid PNG downloaded (${filename})!`;
    } catch {
      this.statusEl.textContent = 'Snapshot ready! Right-click the Polaroid to save.';
    }
  }
}
