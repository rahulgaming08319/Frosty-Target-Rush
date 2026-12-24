import {
  AvatarCostumeDef,
  AvatarCostumeId,
  AvatarHatDef,
  AvatarHatId,
  SaveData,
} from './types';

export const AVATAR_HATS: AvatarHatDef[] = [
  {
    id: 'elf_hat',
    name: 'Jingle Elf Hat',
    description: 'Pointy evergreen elf cap trimmed in snow-white fleece with a golden jingle bell.',
    badgeTag: 'FESTIVE STARTER',
    accentColor: '#48e59b',
    requiredAchievement: null,
  },
  {
    id: 'santa_beanie',
    name: 'Cozy Holiday Beanie',
    description: 'Plush crimson knit winter beanie topped with a bouncy frosted pom-pom.',
    badgeTag: 'FESTIVE STARTER',
    accentColor: '#ff5c6c',
    requiredAchievement: null,
  },
  {
    id: 'reindeer_antlers',
    name: 'Starlight Antlers',
    description: 'Festive reindeer headband strung with glowing holiday fairy lights.',
    badgeTag: 'COMBO UNLOCK',
    accentColor: '#ffd44d',
    requiredAchievement: 'combo_5',
  },
  {
    id: 'aurora_crown',
    name: 'Aurora Ice Crown',
    description: 'Crystalline polar tiara shimmering with northern lights starlight.',
    badgeTag: 'SCORE UNLOCK',
    accentColor: '#6ef6ff',
    requiredAchievement: 'high_score_3500',
  },
];

export const AVATAR_COSTUMES: AvatarCostumeDef[] = [
  {
    id: 'gingerbread_scarf',
    name: 'Gingerbread Scarf',
    description: 'Warm cinnamon-and-cream striped scarf pinned with a cheerful gingerbread charm.',
    badgeTag: 'FESTIVE STARTER',
    accentColor: '#f5a65b',
    gloveHex: 0xb85d28,
    cuffHex: 0xfff3e0,
    requiredAchievement: null,
  },
  {
    id: 'festive_sweater',
    name: 'Festive Knit Sweater',
    description: 'Cozy emerald & crimson Nordic snowflake sweater knitted for frosty ranges.',
    badgeTag: 'POWER-UP UNLOCK',
    accentColor: '#ff6b7a',
    gloveHex: 0xc92a3e,
    cuffHex: 0x269e68,
    requiredAchievement: 'frost_clock_use',
  },
  {
    id: 'candy_cane_cape',
    name: 'Candy Cane Cape',
    description: 'Peppermint-striped winter cloak with a gleaming gold clasp for daily racers.',
    badgeTag: 'DAILY UNLOCK',
    accentColor: '#ff7a90',
    gloveHex: 0xd93848,
    cuffHex: 0xffffff,
    requiredAchievement: 'daily_first',
  },
  {
    id: 'aurora_parka',
    name: 'Northern Lights Parka',
    description: 'Iridescent polar expedition coat woven with emerald and violet aurora threads.',
    badgeTag: 'STORM UNLOCK',
    accentColor: '#52ffba',
    gloveHex: 0x1e8f7a,
    cuffHex: 0x9b6bff,
    requiredAchievement: 'blizzard_survivor',
  },
];

export const AVATAR_HAT_MAP = new Map<AvatarHatId, AvatarHatDef>(
  AVATAR_HATS.map((h) => [h.id, h]),
);

export const AVATAR_COSTUME_MAP = new Map<AvatarCostumeId, AvatarCostumeDef>(
  AVATAR_COSTUMES.map((c) => [c.id, c]),
);

export function isAvatarHatUnlocked(hatId: AvatarHatId, save: SaveData): boolean {
  const def = AVATAR_HAT_MAP.get(hatId);
  if (!def) return false;
  if (!def.requiredAchievement) return true;
  return save.unlockedAchievements.includes(def.requiredAchievement);
}

export function isAvatarCostumeUnlocked(costumeId: AvatarCostumeId, save: SaveData): boolean {
  const def = AVATAR_COSTUME_MAP.get(costumeId);
  if (!def) return false;
  if (!def.requiredAchievement) return true;
  return save.unlockedAchievements.includes(def.requiredAchievement);
}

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

/**
 * Draws the player's cute decked-out Snow-Avatar wearing the equipped festive hat & costume
 * onto any 2D Canvas context (used in both the Armory Live Preview and AR Photo Mode stickers).
 */
export function drawSnowAvatarToCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  hatId: AvatarHatId,
  costumeId: AvatarCostumeId,
  withBackdrop = false,
): void {
  const s = size / 160;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);

  if (withBackdrop) {
    // Scenic miniature Aurora Borealis snow-globe backdrop
    const bgGrad = ctx.createRadialGradient(0, -18, 12, 0, 0, 82);
    bgGrad.addColorStop(0, '#16466d');
    bgGrad.addColorStop(0.55, '#0b2242');
    bgGrad.addColorStop(1, '#061326');
    ctx.beginPath();
    ctx.arc(0, 0, 76, 0, Math.PI * 2);
    ctx.fillStyle = bgGrad;
    ctx.fill();

    // Soft aurora ribbon behind avatar
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.clip();
    const aurGrad = ctx.createLinearGradient(-70, -56, 70, -14);
    aurGrad.addColorStop(0, 'rgba(62, 255, 184, 0.42)');
    aurGrad.addColorStop(0.5, 'rgba(72, 234, 255, 0.32)');
    aurGrad.addColorStop(1, 'rgba(170, 108, 255, 0.38)');
    ctx.fillStyle = aurGrad;
    ctx.beginPath();
    ctx.moveTo(-80, -34);
    ctx.quadraticCurveTo(-24, -64, 16, -38);
    ctx.quadraticCurveTo(52, -18, 80, -48);
    ctx.lineTo(80, -16);
    ctx.quadraticCurveTo(30, 2, -80, -10);
    ctx.closePath();
    ctx.fill();

    // Snowy ground mound
    ctx.fillStyle = '#d9f2ff';
    ctx.beginPath();
    ctx.ellipse(0, 72, 76, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(126, 240, 255, 0.6)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 76, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Soft drop shadow
  ctx.fillStyle = 'rgba(4, 18, 36, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 56, 36, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Back cape layer (Candy Cane Cape or Aurora Parka hood flare)
  if (costumeId === 'candy_cane_cape') {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-24, 6);
    ctx.quadraticCurveTo(-46, 34, -40, 55);
    ctx.lineTo(40, 55);
    ctx.quadraticCurveTo(46, 34, 24, 6);
    ctx.closePath();
    ctx.fillStyle = '#d92b40';
    ctx.fill();
    ctx.clip();
    // Diagonal peppermint stripes
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    for (let sx = -60; sx <= 60; sx += 18) {
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx + 26, 62);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#ffd44d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-24, 6);
    ctx.quadraticCurveTo(-46, 34, -40, 55);
    ctx.lineTo(40, 55);
    ctx.quadraticCurveTo(46, 34, 24, 6);
    ctx.closePath();
    ctx.stroke();
  }

  // Snow-avatar lower body sphere
  const bodyGrad = ctx.createRadialGradient(-10, 20, 4, 0, 32, 36);
  bodyGrad.addColorStop(0, '#ffffff');
  bodyGrad.addColorStop(0.75, '#e6f5ff');
  bodyGrad.addColorStop(1, '#b8dcf2');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(0, 30, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(130, 185, 222, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Costume torso overlay
  if (costumeId === 'festive_sweater') {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 30, 30, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#c92a3e';
    ctx.fillRect(-34, 8, 68, 44);
    // Emerald chest band with white snowflake dots
    ctx.fillStyle = '#1f8a5b';
    ctx.fillRect(-34, 22, 68, 14);
    ctx.fillStyle = '#ffffff';
    for (let dx = -20; dx <= 20; dx += 10) {
      ctx.beginPath();
      ctx.arc(dx, 29, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Gold zigzag trim
    ctx.strokeStyle = '#ffd44d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let dx = -30; dx <= 30; dx += 8) {
      ctx.lineTo(dx, dx % 16 === 0 ? 19 : 22);
    }
    ctx.stroke();
    ctx.restore();
  } else if (costumeId === 'aurora_parka') {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 30, 30, 0, Math.PI * 2);
    ctx.clip();
    const parkaGrad = ctx.createLinearGradient(-28, 8, 28, 56);
    parkaGrad.addColorStop(0, '#1a7f78');
    parkaGrad.addColorStop(0.5, '#1b4f8c');
    parkaGrad.addColorStop(1, '#6838a8');
    ctx.fillStyle = parkaGrad;
    ctx.fillRect(-34, 6, 68, 52);
    // Glowing cyan zipper + trim
    ctx.strokeStyle = '#6ef6ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(0, 56);
    ctx.stroke();
    // Fur hood collar
    ctx.fillStyle = '#e8fbff';
    ctx.beginPath();
    ctx.ellipse(0, 10, 24, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // Classic coal buttons for Gingerbread Scarf & Candy Cane Cape
    ctx.fillStyle = '#20364c';
    ctx.beginPath();
    ctx.arc(0, 25, 3, 0, Math.PI * 2);
    ctx.arc(0, 36, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Little stick/mitten arms
  const costumeDef = AVATAR_COSTUME_MAP.get(costumeId);
  const mittenColor = costumeDef
    ? `#${costumeDef.gloveHex.toString(16).padStart(6, '0')}`
    : '#1d4f8a';
  ctx.strokeStyle = '#6c4932';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-27, 24);
  ctx.lineTo(-42, 14);
  ctx.moveTo(27, 24);
  ctx.lineTo(42, 14);
  ctx.stroke();
  ctx.fillStyle = mittenColor;
  ctx.beginPath();
  ctx.arc(-43, 13, 6.5, 0, Math.PI * 2);
  ctx.arc(43, 13, 6.5, 0, Math.PI * 2);
  ctx.fill();

  // Snow-avatar head
  const headGrad = ctx.createRadialGradient(-7, -22, 3, 0, -14, 26);
  headGrad.addColorStop(0, '#ffffff');
  headGrad.addColorStop(0.75, '#ecf7ff');
  headGrad.addColorStop(1, '#c2e2f6');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(0, -14, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(130, 185, 222, 0.6)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Cheerful AR visor goggles / rosy cheeks / carrot nose / smile
  ctx.fillStyle = 'rgba(255, 130, 150, 0.42)';
  ctx.beginPath();
  ctx.ellipse(-12, -10, 4.5, 2.8, 0, 0, Math.PI * 2);
  ctx.ellipse(12, -10, 4.5, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sparkling eyes
  ctx.fillStyle = '#12263a';
  ctx.beginPath();
  ctx.arc(-8, -17, 2.9, 0, Math.PI * 2);
  ctx.arc(8, -17, 2.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-9, -18, 1.0, 0, Math.PI * 2);
  ctx.arc(7, -18, 1.0, 0, Math.PI * 2);
  ctx.fill();

  // Carrot nose
  ctx.fillStyle = '#ff8b2b';
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(10, -11.5);
  ctx.lineTo(0, -9);
  ctx.closePath();
  ctx.fill();

  // Warm smile
  ctx.strokeStyle = '#1d3752';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -11, 7.5, 0.22 * Math.PI, 0.78 * Math.PI);
  ctx.stroke();

  // Neck accessory: Gingerbread Scarf or Cape Clasp
  if (costumeId === 'gingerbread_scarf') {
    // Cozy striped scarf wrap
    ctx.fillStyle = '#b85d28';
    ctx.beginPath();
    roundRectPath(ctx, -21, 1, 42, 10, 5);
    ctx.fill();
    ctx.fillStyle = '#fff1d6';
    ctx.fillRect(-13, 1, 5, 10);
    ctx.fillRect(4, 1, 5, 10);
    // Hanging scarf tail
    ctx.fillStyle = '#b85d28';
    ctx.beginPath();
    roundRectPath(ctx, 8, 7, 11, 24, 4);
    ctx.fill();
    ctx.fillStyle = '#fff1d6';
    ctx.fillRect(8, 15, 11, 4);
    ctx.fillRect(8, 23, 11, 4);
    // Tiny gingerbread charm pin
    ctx.fillStyle = '#d97a36';
    ctx.beginPath();
    ctx.arc(-4, 6, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  } else if (costumeId === 'candy_cane_cape') {
    // Gold cape clasp at neck
    ctx.fillStyle = '#ffd44d';
    ctx.beginPath();
    ctx.arc(0, 6, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff5b8';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  // Equipped Festive Hat
  if (hatId === 'elf_hat') {
    // Pointy evergreen Elf Hat with jaunty bent tip & golden jingle bell
    ctx.fillStyle = '#1e9e5a';
    ctx.beginPath();
    ctx.moveTo(-21, -28);
    ctx.quadraticCurveTo(-8, -62, 24, -58);
    ctx.quadraticCurveTo(10, -40, 21, -28);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#126b3c';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Red zigzag cuff trim
    ctx.fillStyle = '#e0354b';
    ctx.beginPath();
    ctx.moveTo(-23, -27);
    ctx.lineTo(-14, -20);
    ctx.lineTo(-5, -27);
    ctx.lineTo(4, -20);
    ctx.lineTo(13, -27);
    ctx.lineTo(23, -21);
    ctx.lineTo(22, -31);
    ctx.lineTo(-22, -31);
    ctx.closePath();
    ctx.fill();

    // White fluffy rim
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    roundRectPath(ctx, -23, -33, 46, 8, 4);
    ctx.fill();

    // Golden jingle bell at the tip
    ctx.fillStyle = '#ffd44d';
    ctx.beginPath();
    ctx.arc(26, -56, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b57b00';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#fff7c2';
    ctx.beginPath();
    ctx.arc(24, -58, 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatId === 'santa_beanie') {
    // Cozy crimson holiday beanie with snow-white cuff & pom-pom
    ctx.fillStyle = '#d9283e';
    ctx.beginPath();
    ctx.arc(0, -29, 21, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    // Knit ribs
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    for (let rx = -12; rx <= 12; rx += 6) {
      ctx.beginPath();
      ctx.moveTo(rx, -30);
      ctx.quadraticCurveTo(rx * 0.7, -45, 0, -50);
      ctx.stroke();
    }
    // Fluffy white cuff
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    roundRectPath(ctx, -23, -34, 46, 10, 5);
    ctx.fill();
    // Pom-pom
    ctx.beginPath();
    ctx.arc(0, -53, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#cde8f8';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  } else if (hatId === 'reindeer_antlers') {
    // Festive headband
    ctx.strokeStyle = '#c92a3e';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, -18, 22, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    // Antlers
    ctx.strokeStyle = '#8b572a';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    // Left antler
    ctx.beginPath();
    ctx.moveTo(-12, -35);
    ctx.lineTo(-24, -58);
    ctx.moveTo(-17, -45);
    ctx.lineTo(-28, -46);
    ctx.moveTo(-20, -51);
    ctx.lineTo(-14, -58);
    // Right antler
    ctx.moveTo(12, -35);
    ctx.lineTo(24, -58);
    ctx.moveTo(17, -45);
    ctx.lineTo(28, -46);
    ctx.moveTo(20, -51);
    ctx.lineTo(14, -58);
    ctx.stroke();

    // Glowing fairy lights on antlers
    const lights: Array<[number, number, string]> = [
      [-24, -58, '#ffd44d'],
      [-28, -46, '#5eeeff'],
      [24, -58, '#ff5c6c'],
      [28, -46, '#6bffb8'],
    ];
    for (const [lx, ly, col] of lights) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(lx, ly, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (hatId === 'aurora_crown') {
    // Crystalline Aurora Ice Crown
    const crownGrad = ctx.createLinearGradient(-20, -56, 20, -28);
    crownGrad.addColorStop(0, '#52ffba');
    crownGrad.addColorStop(0.5, '#6ef6ff');
    crownGrad.addColorStop(1, '#b074ff');
    ctx.fillStyle = crownGrad;
    ctx.beginPath();
    ctx.moveTo(-20, -30);
    ctx.lineTo(-22, -48);
    ctx.lineTo(-10, -39);
    ctx.lineTo(0, -58);
    ctx.lineTo(10, -39);
    ctx.lineTo(22, -48);
    ctx.lineTo(20, -30);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Center star gem
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -40, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws the adorable glowing Baby Frost Spirit companion ("Pip") onto a 2D Canvas
 * for the Armory & Badges Companion card.
 */
export function drawFrostSpiritToCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
): void {
  const s = size / 120;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);

  // Polar frost medallion backdrop
  const bg = ctx.createRadialGradient(0, -10, 6, 0, 0, 56);
  bg.addColorStop(0, '#17547d');
  bg.addColorStop(0.65, '#0b2648');
  bg.addColorStop(1, '#061428');
  ctx.beginPath();
  ctx.arc(0, 0, 54, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(126, 244, 255, 0.72)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Soft outer cyan spirit aura glow
  const aura = ctx.createRadialGradient(0, 0, 8, 0, 0, 44);
  aura.addColorStop(0, 'rgba(130, 248, 255, 0.55)');
  aura.addColorStop(0.6, 'rgba(62, 224, 255, 0.18)');
  aura.addColorStop(1, 'rgba(62, 224, 255, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.fill();

  // Fluttering crystalline ice wings
  ctx.fillStyle = 'rgba(156, 248, 255, 0.72)';
  ctx.strokeStyle = '#e8feff';
  ctx.lineWidth = 1.4;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * 16, 2);
    ctx.quadraticCurveTo(dir * 42, -16, dir * 36, 4);
    ctx.quadraticCurveTo(dir * 32, 16, dir * 15, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Wispy floating teardrop tail
  const bodyGrad = ctx.createRadialGradient(-6, -8, 4, 0, 4, 30);
  bodyGrad.addColorStop(0, '#ffffff');
  bodyGrad.addColorStop(0.55, '#bdf8ff');
  bodyGrad.addColorStop(1, '#44d4ff');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-20, 4);
  ctx.arc(0, 0, 21, Math.PI * 0.92, Math.PI * 0.08, false);
  ctx.quadraticCurveTo(18, 24, 0, 34);
  ctx.quadraticCurveTo(-18, 24, -20, 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(224, 253, 255, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Tiny floating ice-crystal crown diamond
  ctx.fillStyle = '#d6feff';
  ctx.beginPath();
  ctx.moveTo(0, -35);
  ctx.lineTo(6, -27);
  ctx.lineTo(0, -21);
  ctx.lineTo(-6, -27);
  ctx.closePath();
  ctx.fill();

  // Rosy icy cheeks
  ctx.fillStyle = 'rgba(255, 152, 198, 0.5)';
  ctx.beginPath();
  ctx.ellipse(-11, 5, 4.2, 2.4, 0, 0, Math.PI * 2);
  ctx.ellipse(11, 5, 4.2, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Expressive sparkling dark sapphire eyes
  ctx.fillStyle = '#0c2340';
  ctx.beginPath();
  ctx.ellipse(-7.5, -1, 3.6, 4.4, 0, 0, Math.PI * 2);
  ctx.ellipse(7.5, -1, 3.6, 4.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-8.6, -2.6, 1.5, 0, Math.PI * 2);
  ctx.arc(6.4, -2.6, 1.5, 0, Math.PI * 2);
  ctx.arc(-6.4, 0.8, 0.75, 0, Math.PI * 2);
  ctx.arc(8.6, 0.8, 0.75, 0, Math.PI * 2);
  ctx.fill();

  // Tiny cheerful smile
  ctx.strokeStyle = '#15446b';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 3.5, 3.6, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.stroke();

  // Orbiting frost sparkles
  const sparks: Array<[number, number, number]> = [
    [-34, -22, 2.4],
    [32, -24, 2.1],
    [28, 26, 2.2],
    [-28, 28, 1.8],
  ];
  ctx.fillStyle = '#e8feff';
  for (const [sx, sy, sr] of sparks) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

