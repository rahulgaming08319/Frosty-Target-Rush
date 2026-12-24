import * as THREE from 'three';

/** Fast deterministic 2D hash in [0, 1) */
function hash2(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Smooth 2D value noise in [0, 1] */
export function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Standard Fractal Brownian Motion in [0, 1] */
export function fbm2D(x: number, y: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise2D(x * freq, y * freq);
    norm += amp;
    freq *= 2.04;
    amp *= 0.5;
  }
  return val / norm;
}

/** Ridged multifractal noise in [0, 1] — produces sharp alpine arêtes & craggy ridges */
export function ridgedFbm2D(x: number, y: number, octaves = 5): number {
  let val = 0;
  let amp = 0.55;
  let freq = 1;
  let weight = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(valueNoise2D(x * freq, y * freq) * 2 - 1);
    n = n * n * weight;
    weight = Math.min(1, Math.max(0.2, n * 1.8));
    val += n * amp;
    norm += amp;
    freq *= 2.12;
    amp *= 0.48;
  }
  return Math.min(1, val / norm);
}

/** Seamless tileable periodic 2D value noise */
function tileNoise2D(x: number, y: number, period: number): number {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const ix1 = (ix + 1) % period;
  const iy1 = (iy + 1) % period;

  const a = hash2(ix, iy);
  const b = hash2(ix1, iy);
  const c = hash2(ix, iy1);
  const d = hash2(ix1, iy1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/**
 * Generates seamless high-detail procedural alpine rock & snow-crust PBR normal + roughness maps
 * so distant craggy mountain peaks catch crisp raking sunlight & micro-relief.
 */
export function createAlpineRockPBR(
  size = 512,
  maxAniso = 8,
): { normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture } {
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;

      // Multi-octave ridged granite crevices + horizontal alpine strata
      const p1 = 8;
      const p2 = 16;
      const p3 = 32;
      const p4 = 64;

      const r1 = 1 - Math.abs(tileNoise2D(u * p1, v * p1, p1) * 2 - 1);
      const r2 = 1 - Math.abs(tileNoise2D(u * p2 + 3.1, v * p2 + 1.7, p2) * 2 - 1);
      const r3 = tileNoise2D(u * p3 + 7.4, v * p3 + 5.2, p3);
      const r4 = tileNoise2D(u * p4 + 11.3, v * p4 + 9.1, p4);
      const strata = Math.sin(v * Math.PI * 16 + r1 * 2.4) * 0.5 + 0.5;

      heights[y * size + x] = r1 * 0.42 + r2 * 0.26 + r3 * 0.14 + r4 * 0.08 + strata * 0.10;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const strength = 4.2;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heights[y * size + xm];
      const hR = heights[y * size + xp];
      const hD = heights[ym * size + x];
      const hU = heights[yp * size + x];
      const hC = heights[y * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      // Crevices slightly rougher, wind-scoured snow ridges slightly crisper
      const rough = Math.round(THREE.MathUtils.clamp(0.92 - hC * 0.34, 0.45, 0.96) * 255);
      roughData[idx] = rough;
      roughData[idx + 1] = rough;
      roughData[idx + 2] = rough;
      roughData[idx + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(8, 3);
  normalMap.anisotropy = maxAniso;
  normalMap.generateMipmaps = true;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(8, 3);
  roughnessMap.anisotropy = maxAniso;
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

/**
 * Generates a crisp tactile knitted-wool normal map for the foreground winter mitten viewmodel.
 */
export function createKnitNormalMap(size = 256, maxAniso = 8): THREE.DataTexture {
  const heights = new Float32Array(size * size);
  const cols = 16;
  const rows = 20;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cols;
      const v = (y / size) * rows;
      const fx = u - Math.floor(u);
      const fy = v - Math.floor(v);

      // Interlocking V-stitch knit loop profile
      const dx = Math.abs(fx - 0.5) * 2;
      const chevron = Math.sin((fy + dx * 0.45) * Math.PI);
      const rib = Math.sin(fx * Math.PI);
      const fiber = hash2(x * 0.7, y * 0.7) * 0.08;
      heights[y * size + x] = Math.max(0, chevron * rib) * 0.85 + fiber;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const dx = (heights[y * size + xm] - heights[y * size + xp]) * strength;
      const dy = (heights[ym * size + x] - heights[yp * size + x]) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp crystalline snowflake bokeh texture for snowfall particles.
 */
export function createCrispSnowflakeTexture(size = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 1, half, half, half - 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.32, 'rgba(235, 249, 255, 0.92)');
    grad.addColorStop(0.68, 'rgba(200, 236, 255, 0.35)');
    grad.addColorStop(1, 'rgba(200, 236, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle 6-point ice crystal star core
    ctx.save();
    ctx.translate(half, half);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(1.2, size * 0.032);
    ctx.lineCap = 'round';
    const arm = size * 0.32;
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -arm);
      ctx.stroke();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates seamless high-frequency procedural snow-sparkle PBR normal & roughness micro-detail maps.
 * Combines subtle wind-carved sastrugi snow ripples with razor-sharp tilted micro-crystal facets
 * and low-roughness ice-grain pits so sunlight glints realistically across the snow ground.
 */
export function createSnowSparklePBR(
  size = 512,
  maxAniso = 8,
): { normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture } {
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;

      // Subtle wind-swept snow ripples (anisotropic sastrugi ridges)
      const r1 = tileNoise2D(u * 6, v * 12, 12);
      const r2 = tileNoise2D(u * 14 + 2.3, v * 28 + 1.1, 28);
      // Fine granular packed-snow powder texture
      const grain1 = tileNoise2D(u * 48 + 5.7, v * 48 + 3.4, 48);
      const grain2 = tileNoise2D(u * 96 + 9.2, v * 96 + 7.8, 96);

      heights[y * size + x] = r1 * 0.42 + r2 * 0.24 + grain1 * 0.20 + grain2 * 0.14;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const slopeStrength = 3.1;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      let dx = (heights[y * size + xm] - heights[y * size + xp]) * slopeStrength;
      let dy = (heights[ym * size + x] - heights[yp * size + x]) * slopeStrength;
      let dz = 1.0;

      // Sparse crystalline snow facets: sharp tilted normals + ultra-crisp glossy ice roughness
      const sparkleSeed = hash2(x * 1.37 + 17.3, y * 1.91 + 41.7);
      let roughVal = 0.78 + (0.5 - heights[y * size + x]) * 0.18;

      if (sparkleSeed > 0.942) {
        const facetAng = hash2(x * 3.13 + 7.1, y * 2.71 + 13.9) * Math.PI * 2;
        const facetTilt = 0.42 + hash2(x * 5.23, y * 4.17) * 0.52;
        dx += Math.cos(facetAng) * facetTilt;
        dy += Math.sin(facetAng) * facetTilt;
        dz = 0.85;
        // Glossy crystalline glint facet
        roughVal = 0.08 + (1 - sparkleSeed) * 2.2;
      } else if (sparkleSeed > 0.87) {
        // Secondary frosted micro-grains
        roughVal = 0.36 + (0.942 - sparkleSeed) * 3.2;
      }

      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      const rByte = Math.round(THREE.MathUtils.clamp(roughVal, 0.06, 0.94) * 255);
      roughData[idx] = rByte;
      roughData[idx + 1] = rByte;
      roughData[idx + 2] = rByte;
      roughData[idx + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(34, 34);
  normalMap.anisotropy = maxAniso;
  normalMap.generateMipmaps = true;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(34, 34);
  roughnessMap.anisotropy = maxAniso;
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

