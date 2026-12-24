import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { AVATAR_COSTUME_MAP } from './avatar';
import {
  createAlpineRockPBR,
  createCrispSnowflakeTexture,
  createKnitNormalMap,
  createSnowSparklePBR,
  fbm2D,
  ridgedFbm2D,
} from './proceduralTextures';
import { AvatarCostumeId, PowerUpKind, SnowballSkinId, ZoneTheme } from './types';
import { WINTER_ZONES } from './levels';

export type ModelKey =
  | 'pine_tree'
  | 'mountain_cabin'
  | 'target_bullseye'
  | 'target_snowman'
  | 'target_ice_ring'
  | 'target_golden_bell'
  | 'ice_pillar'
  | 'yeti_boss';

export interface YetiBossRig {
  group: THREE.Group;
  torso: THREE.Object3D | null;
  head: THREE.Object3D | null;
  armL: THREE.Object3D | null;
  armR: THREE.Object3D | null;
  legL: THREE.Object3D | null;
  legR: THREE.Object3D | null;
  heldSnowball: THREE.Mesh;
  materials: THREE.MeshStandardMaterial[];
}

export interface AuroraGuardianRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  mantleMat: THREE.ShaderMaterial;
  antlerMat: THREE.MeshStandardMaterial;
  ribbonMats: THREE.ShaderMaterial[];
  innerRingGroup: THREE.Group;
  outerRingGroup: THREE.Group;
  ringMatInner: THREE.MeshBasicMaterial;
  ringMatOuter: THREE.MeshBasicMaterial;
  weakNodes: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    angle: number;
    radius: number;
  }>;
  blockerNodes: Array<{
    mesh: THREE.Mesh;
    angle: number;
    radius: number;
  }>;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  maxAge: number;
  gravity: number;
  baseScale: number;
  auroraPhase?: number;
  auroraSpeed?: number;
  twinklePhase?: number;
}

interface Shockwave3D {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxRadius: number;
}

interface FrostBreathPuff {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  startSize: number;
  endSize: number;
  peakOpacity: number;
  angle: number;
  angVel: number;
  swirlRadius: number;
  swirlFreq: number;
  swirlPhase: number;
  swirlDir: number;
  tint: number;
}

interface FrostBreathCrystal {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  size: number;
  peakOpacity: number;
  phase: number;
  swirlFreq: number;
  swirlDir: number;
  tint: number;
}

interface ChimneySmokePuff {
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  startSize: number;
  endSize: number;
  phase: number;
  angle: number;
  angVel: number;
}

export class WinterWorld3D {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private isCoarsePointer = false;

  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private cabinWarmLight: THREE.PointLight;
  private cabinWindowGlowMats: THREE.SpriteMaterial[] = [];
  private chimneyOrigin = new THREE.Vector3(15.7, 6.2, -40.8);
  private chimneySmokePuffs: ChimneySmokePuff[] = [];
  private chimneySmokePoints: THREE.Points | null = null;
  private chimneySmokeMat: THREE.ShaderMaterial | null = null;
  private skyMat: THREE.ShaderMaterial;
  private mistMat: THREE.ShaderMaterial | null = null;
  private snowGlintUniforms = {
    uGlintSunDir: { value: new THREE.Vector3(0.48, 0.72, 0.42).normalize() },
    uGlintStrength: { value: 1.25 },
    uGlintColor: { value: new THREE.Color(0xfff7ea) },
  };
  private pineWindUniforms = {
    uWindTime: { value: 0 },
    uWindStrength: { value: 0.14 },
    uWindDir: { value: 1.0 },
  };
  private mountainRimUniforms = {
    uRimSunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78).normalize() },
    uRimColor: { value: new THREE.Color(0xfff4e0) },
    uRimStrength: { value: 0.88 },
  };
  private heroRimUniforms = {
    uHeroRimDir: { value: new THREE.Vector3(-0.32, 0.45, -0.83).normalize() },
    uHeroRimColor: { value: new THREE.Color(0xdcf6ff) },
    uHeroRimStrength: { value: 0.42 },
  };
  private fog: THREE.FogExp2;
  private baseFogColor = new THREE.Color(0xaedaf4);
  private baseFogDensity = 0.0062;
  private blizzardFogColor = new THREE.Color(0x284e6e);
  private auroraNightFogColor = new THREE.Color(0x132846);
  private baseSunColor = new THREE.Color(0xfff1d6);
  private baseSunIntensity = 2.45;
  private baseHemiSky = new THREE.Color(0x88c8f5);
  private baseHemiGround = new THREE.Color(0x9ab8d0);
  private baseHemiIntensity = 1.15;
  private blizzardIntensity = 0;
  private baseAuroraStrength = 0;
  private baseNightBlend = 0;
  private currentAuroraStrength = 0;
  private currentNightBlend = 0;
  private equippedSkin: SnowballSkinId = 'classic_frost';
  private maxAniso = 8;

  private models = new Map<ModelKey, THREE.Group>();
  private snowTexAlbedo: THREE.Texture;
  private snowTexNormal: THREE.Texture;
  private snowTexRough: THREE.Texture;
  private snowSparkleNormalTex: THREE.DataTexture;
  private snowSparkleRoughTex: THREE.DataTexture;
  private iceTexAlbedo: THREE.Texture;
  private iceTexNormal: THREE.Texture;
  private iceTexRough: THREE.Texture;
  private woodTexAlbedo: THREE.Texture;
  private woodTexNormal: THREE.Texture;
  private woodTexRough: THREE.Texture;
  private rockNormalTex: THREE.DataTexture;
  private rockRoughTex: THREE.DataTexture;
  private knitNormalTex: THREE.DataTexture;

  private snowPoints: THREE.Points;
  private snowVelocities: Float32Array;
  private dustMotes: THREE.Points | null = null;
  private dustMotesMat: THREE.ShaderMaterial | null = null;
  private groundMistPoints: THREE.Points | null = null;
  private groundMistSpeeds: Float32Array = new Float32Array(0);
  private groundMistMat: THREE.PointsMaterial | null = null;
  private contactShadowMat!: THREE.ShaderMaterial;
  private windStreaks: THREE.Mesh[] = [];

  private auroraRibbonsGroup = new THREE.Group();
  private auroraRibbonMats: THREE.ShaderMaterial[] = [];
  private arenaNeonCrystalMats: Array<{
    mat: THREE.MeshStandardMaterial;
    baseHex: number;
    phase: number;
  }> = [];
  private auroraTmpColor = new THREE.Color();
  private endlessNightActive = false;

  private particles: Particle3D[] = [];
  private shockwaves: Shockwave3D[] = [];
  private trajectoryDots: THREE.Mesh[] = [];
  private particleGeoSnow = new THREE.IcosahedronGeometry(0.11, 0);
  private particleGeoShard = new THREE.OctahedronGeometry(0.15, 0);
  private particleGeoCrystalPrism = new THREE.ConeGeometry(0.11, 0.42, 5);
  private particleGeoSpark = new THREE.OctahedronGeometry(0.09, 0);

  // First-person Endless Avalanche frost breath & cold vapor exhale system (camera-space)
  private frostBreathGroup = new THREE.Group();
  private frostBreathPuffs: FrostBreathPuff[] = [];
  private frostBreathPoints: THREE.Points | null = null;
  private frostBreathMat: THREE.ShaderMaterial | null = null;
  private frostBreathCrystals: FrostBreathCrystal[] = [];
  private frostBreathCrystalPoints: THREE.Points | null = null;
  private frostBreathCrystalMat: THREE.ShaderMaterial | null = null;
  private frostBreathActive = false;
  private frostBreathTier = 0;
  private frostBreathExhaleCount = 0;
  private frostBreathActiveCount = 0;
  private breathCycleTimer = 0.55;
  private exhaleActiveRemaining = 0;
  private exhaleEmitAccum = 0;
  private exhaleIsThrowBurst = false;
  private exhaleStrength = 1.0;
  private throwPace = 0;
  private throwExhaleCooldown = 0;

  // First-person foreground hand/snowball viewmodel with 3-phase throw, dip/scoop reload & idle sway
  private viewmodelGroup = new THREE.Group();
  private heldSnowball: THREE.Mesh;
  private heldAura: THREE.Mesh;
  private gloveMat!: THREE.MeshStandardMaterial;
  private cuffMat!: THREE.MeshStandardMaterial;
  private recoilAmount = 0;
  private throwAnimTime = 1.0; // 0..1 active throw/reload cycle, >=1 idle
  private throwAnimStrength = 1.0;
  private smoothAimX = 0;
  private smoothAimY = 0;
  private bobPhase = 0;

  // Friendly 3D Baby Frost Spirit Companion ("Pip") attached to camera-space upper-left flank
  private companionGroup = new THREE.Group();
  private companionBodyGroup = new THREE.Group();
  private companionWingL: THREE.Group | null = null;
  private companionWingR: THREE.Group | null = null;
  private companionEyeL: THREE.Mesh | null = null;
  private companionEyeR: THREE.Mesh | null = null;
  private companionCrown: THREE.Mesh | null = null;
  private companionCrownMat: THREE.MeshStandardMaterial | null = null;
  private companionAuraRing: THREE.Group | null = null;
  private companionAuraMoteMat: THREE.MeshBasicMaterial | null = null;
  private companionCoreMat: THREE.MeshPhysicalMaterial | null = null;
  private companionMantleMat: THREE.MeshBasicMaterial | null = null;
  private companionEnabled = true;
  private companionLevel = 1;
  private companionLevelFlash = 0;
  private companionCelebrateTimer = 0;
  private companionCelebrateKind: 'toss' | 'bonus' = 'bonus';
  private companionBlinkTimer = 2.6;
  private companionAuraEmitTimer = 0;
  private companionPhase = 0;

  // Saved atmosphere values when Photo Mode temporarily forces Aurora Borealis skybox
  private photoAuroraSaved: {
    aurora: number;
    night: number;
    fogColor: THREE.Color;
    hemiColor: THREE.Color;
    sunColor: THREE.Color;
    viewmodelVisible: boolean;
    companionVisible: boolean;
  } | null = null;

  // Scenic props container (populated when GLBs finish loading)
  private forestGroup = new THREE.Group();
  private cabinGroup = new THREE.Group();
  private propsPopulated = false;

  // Camera shake state (responsive directional impulse + proximity-scaled damped trauma)
  private shakeTrauma = 0;
  private shakeTime = 0;
  private shakeDir = 1;
  private shakeKickPos = new THREE.Vector3();
  private shakeKickPitch = 0;
  private shakeKickYaw = 0;
  private shakeKickRoll = 0;
  private shakeBiasX = 0;
  private shakeBiasY = 0;
  private cameraBasePos = new THREE.Vector3(0, 2.35, 0);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.isCoarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    const dpr = Math.min(window.devicePixelRatio || 1, this.isCoarsePointer ? 2.0 : 2.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    const initialZone = WINTER_ZONES[0];
    this.fog = new THREE.FogExp2(initialZone.fogColor, initialZone.fogDensity * 0.48);
    this.scene.fog = this.fog;

    // Shared crisp radial contact-shadow material for pine trees, ice barriers & grounded targets
    this.contactShadowMat = this.createSharedContactShadowMaterial();

    // Bake crisp procedural alpine sky/snow PMREM environment for authentic PBR reflections
    this.setupAlpineEnvironment();

    const w = Math.max(320, canvas.parentElement?.clientWidth || window.innerWidth);
    const h = Math.max(240, canvas.parentElement?.clientHeight || window.innerHeight);

    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.15, 260);
    this.camera.position.copy(this.cameraBasePos);
    this.scene.add(this.camera);

    // Post-processing composer (high-DPI render + half-res HDR selective UnrealBloomPass for crisp glow)
    this.renderer.setSize(w, h, false);
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(128, Math.floor(w * 0.5)), Math.max(128, Math.floor(h * 0.5))),
      0.24,
      0.38,
      1.24,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Load PBR textures with maximum anisotropic filtering for ultra-sharp snow, ice & wood surfaces
    const texLoader = new THREE.TextureLoader();
    this.maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const loadRepTex = (url: string, isColor: boolean, repeatX = 16, repeatY = 16): THREE.Texture => {
      const t = texLoader.load(url);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX, repeatY);
      t.anisotropy = this.maxAniso;
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    this.snowTexAlbedo = loadRepTex('assets/textures/snow_albedo.png', true, 22, 22);
    this.snowTexNormal = loadRepTex('assets/textures/snow_normal.png', false, 22, 22);
    this.snowTexRough = loadRepTex('assets/textures/snow_roughness.png', false, 22, 22);

    this.iceTexAlbedo = loadRepTex('assets/textures/ice_albedo.png', true, 2, 2);
    this.iceTexNormal = loadRepTex('assets/textures/ice_normal.png', false, 2, 2);
    this.iceTexRough = loadRepTex('assets/textures/ice_roughness.png', false, 2, 2);

    this.woodTexAlbedo = loadRepTex('assets/textures/wood_albedo.png', true, 3, 1);
    this.woodTexNormal = loadRepTex('assets/textures/wood_normal.png', false, 3, 1);
    this.woodTexRough = loadRepTex('assets/textures/wood_roughness.png', false, 3, 1);

    // High-resolution procedural PBR maps for snow-sparkle micro-detail, craggy alpine peaks & knitted mittens
    const snowSparklePbr = createSnowSparklePBR(512, this.maxAniso);
    this.snowSparkleNormalTex = snowSparklePbr.normalMap;
    this.snowSparkleRoughTex = snowSparklePbr.roughnessMap;
    const rockPbr = createAlpineRockPBR(512, this.maxAniso);
    this.rockNormalTex = rockPbr.normalMap;
    this.rockRoughTex = rockPbr.roughnessMap;
    this.knitNormalTex = createKnitNormalMap(256, this.maxAniso);

    // Cinematic 3-point + hemisphere alpine lighting rig (constant light count — zero shader recompiles)
    this.hemiLight = new THREE.HemisphereLight(
      initialZone.hemiSky,
      initialZone.hemiGround,
      initialZone.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    const shadowRes = this.isCoarsePointer ? 1024 : 2048;
    this.sunLight = new THREE.DirectionalLight(initialZone.sunColor, initialZone.sunIntensity);
    this.sunLight.position.set(18, 28, 16);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.near = 3;
    this.sunLight.shadow.camera.far = 74;
    this.sunLight.shadow.camera.left = -19;
    this.sunLight.shadow.camera.right = 19;
    this.sunLight.shadow.camera.top = 16;
    this.sunLight.shadow.camera.bottom = -12;
    this.sunLight.shadow.bias = -0.0002;
    this.sunLight.shadow.normalBias = 0.018;
    this.sunLight.shadow.radius = 2.8;
    this.scene.add(this.sunLight);

    // Cool sky-bounce opposite fill light for crisp sculptural shadow-side readability
    this.fillLight = new THREE.DirectionalLight(0x82c4f8, 0.42);
    this.fillLight.position.set(-22, 16, 14);
    this.scene.add(this.fillLight);

    // Crisp sun/moon rim light from behind the alpine horizon for glowing snow/ice silhouettes
    this.rimLight = new THREE.DirectionalLight(0xc6f0ff, 1.18);
    this.rimLight.position.set(-14, 15, -38);
    this.scene.add(this.rimLight);

    // Pre-allocated warm cabin hearth/window PointLight (controlled intensity prevents snow blowout)
    const cx = 14.5;
    const cz = -40.5;
    this.cabinWarmLight = new THREE.PointLight(0xffa438, 0, 22, 1.85);
    this.cabinWarmLight.position.set(cx - 1.0, this.getGroundHeight(cx, cz) + 2.5, cz + 3.4);
    this.scene.add(this.cabinWarmLight);

    // Procedural alpine sky dome with sunlit cirrus clouds, sun halo, & HDR Aurora Borealis shader
    this.skyMat = this.createSkyDome(initialZone);
    this.buildAuroraRibbons();

    // Build terrain, multi-layered craggy alpine peaks, snow-capped range rails, snow particles, wind streaks, viewmodel
    this.buildSnowTerrain();
    this.buildDistantMountains();
    this.buildRangeFence();
    this.buildArenaNeonCrystals();
    const snowSys = this.buildSnowfallParticles();
    this.snowPoints = snowSys.points;
    this.snowVelocities = snowSys.velocities;
    this.buildSunlitDustMotes();
    this.buildGroundMistDrifts();
    this.buildCabinChimneySmoke(w, h, dpr);
    this.buildWindStreaks();
    this.buildTrajectoryArcDots();
    const vm = this.buildViewmodel();
    this.heldSnowball = vm.ball;
    this.heldAura = vm.aura;
    this.buildFrostBreathSystem(w, h, dpr);
    this.buildFrostSpiritCompanion();

    this.scene.add(this.forestGroup);
    this.scene.add(this.cabinGroup);

    // Handle WebGL context loss gracefully
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    // Pre-warm WebGL2 shaders asynchronously so first draws have zero stutter
    this.renderer.compileAsync(this.scene, this.camera).catch(() => {});

    // Kick off async GLB model loading
    this.loadAllModels();
  }

  /** Bakes a rich procedural alpine sky + sun-glint + snow-bounce PMREM environment map for PBR reflections */
  private setupAlpineEnvironment(): void {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      const envGeo = new THREE.SphereGeometry(20, 32, 24);
      const envMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, -1.0, 1.0);
            vec3 zenith = vec3(0.14, 0.44, 0.88);
            vec3 midSky = vec3(0.46, 0.78, 0.98);
            vec3 horizon = vec3(0.88, 0.95, 1.0);
            vec3 snowBounce = vec3(0.68, 0.82, 0.94);
            vec3 deepGround = vec3(0.32, 0.46, 0.62);
            vec3 col;
            if (h >= 0.0) {
              vec3 lower = mix(horizon, midSky, smoothstep(0.0, 0.35, h));
              col = mix(lower, zenith, pow(max(h, 0.0001), 0.72));
            } else {
              col = mix(horizon, mix(snowBounce, deepGround, smoothstep(0.0, 0.7, -h)), pow(max(-h, 0.0001), 0.45));
            }
            vec3 sunDir = normalize(vec3(0.46, 0.56, 0.36));
            float sunDot = max(dot(vDir, sunDir), 0.0);
            col += vec3(1.8, 1.65, 1.4) * pow(sunDot, 56.0);
            col += vec3(0.65, 0.72, 0.85) * pow(sunDot, 6.0) * 0.35;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      envScene.add(new THREE.Mesh(envGeo, envMat));
      const envRT = pmrem.fromScene(envScene, 0.035);
      this.scene.environment = envRT.texture;
      this.scene.environmentIntensity = 0.68;
      envGeo.dispose();
      envMat.dispose();
      pmrem.dispose();
    } catch {
      // Fallback safely if PMREM is unavailable
    }
  }

  private createSkyDome(zone: ZoneTheme): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(zone.skyTop) },
        uHorizonColor: { value: new THREE.Color(zone.skyHorizon) },
        uBottomColor: { value: new THREE.Color(zone.skyBottom) },
        uAuroraStrength: { value: zone.auroraStrength },
        uNightBlend: { value: 0.0 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        uniform float uAuroraStrength;
        uniform float uNightBlend;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float cloudFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = p * 2.08 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return v;
        }

        float auroraCurtain(vec3 dir, float scaleX, float speed, float heightBase, float phaseOffset) {
          float h = dir.y;
          vec2 uv = dir.xz / max(0.22, h + 0.34);
          float fold1 = sin(uv.x * scaleX + uTime * speed + sin(uv.y * 2.1 + uTime * 0.24) * 1.4 + phaseOffset);
          float fold2 = sin(uv.x * (scaleX * 1.9) - uTime * (speed * 0.72) + uv.y * 1.6);
          float ribbon = smoothstep(0.16, 0.95, fold1 * 0.62 + fold2 * 0.38);

          // Crisp vertical shimmering light curtains
          float rays = 0.58 + 0.42 * sin(uv.x * 26.0 + fold1 * 4.5 + uTime * 1.65 + phaseOffset);
          float fineRays = 0.72 + 0.28 * sin(uv.x * 52.0 - uTime * 2.3 + fold2 * 3.0);

          float vMask = smoothstep(heightBase, heightBase + 0.13, h) * smoothstep(0.88, heightBase + 0.24, h);
          return pow(ribbon, 1.55) * rays * fineRays * vMask;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, -1.0, 1.0);

          vec3 nightTop = vec3(0.008, 0.020, 0.075);
          vec3 nightHorizon = vec3(0.028, 0.082, 0.185);
          vec3 nightBottom = vec3(0.055, 0.132, 0.245);

          vec3 topCol = mix(uTopColor, nightTop, uNightBlend);
          vec3 horCol = mix(uHorizonColor, nightHorizon, uNightBlend);
          vec3 botCol = mix(uBottomColor, nightBottom, uNightBlend);

          vec3 col = h >= 0.0
            ? mix(horCol, topCol, pow(max(h, 0.0001), 0.54))
            : mix(horCol, botCol, pow(max(-h, 0.0001), 0.5));

          // Crisp atmospheric horizon haze band for alpine depth separation
          float horizonBand = exp(-abs(h) * 8.2) * 0.22 * (1.0 - uNightBlend * 0.55);
          vec3 warmHorizonHaze = mix(horCol, vec3(0.96, 0.94, 0.90), 0.25);
          col += warmHorizonHaze * horizonBand;

          // Daytime sun disc + soft Mie scattering halo
          vec3 sunDir = normalize(vec3(0.45, 0.38, -0.81));
          float sunDot = max(0.0, dot(dir, sunDir));
          float dayFactor = 1.0 - uNightBlend * 0.94;
          col += vec3(1.0, 0.93, 0.80) * pow(sunDot, 10.0) * 0.22 * dayFactor;
          col += vec3(1.15, 1.05, 0.90) * pow(sunDot, 96.0) * 0.55 * dayFactor;
          col += vec3(1.4, 1.32, 1.15) * smoothstep(0.9965, 0.9992, sunDot) * 0.85 * dayFactor;

          // High-altitude sunlit alpine cirrus wisps (fade gracefully in Aurora night)
          if (h > 0.05 && dayFactor > 0.08) {
            vec2 cloudUv = dir.xz / (h + 0.28) * 1.45 + vec2(uTime * 0.008, -uTime * 0.004);
            float n = cloudFbm(cloudUv * vec2(1.0, 1.7));
            float wisp = smoothstep(0.54, 0.84, n) * smoothstep(0.05, 0.22, h) * smoothstep(0.85, 0.32, h);
            vec3 cloudCol = mix(vec3(0.88, 0.94, 1.0), vec3(1.0, 0.95, 0.86), pow(sunDot, 3.0) * 0.65);
            col = mix(col, cloudCol, wisp * 0.34 * dayFactor);
          }

          // Crisp multi-scale twinkling arctic starfield during night / Aurora Borealis phases
          if (uNightBlend > 0.04 && h > 0.04) {
            vec2 starUv = dir.xz / (h + 0.35) * 48.0;
            vec2 cell = floor(starUv);
            vec2 f = fract(starUv) - 0.5;
            float rnd = hash21(cell);
            if (rnd > 0.905) {
              float d = length(f);
              float twinkle = 0.62 + 0.38 * sin(uTime * (2.4 + rnd * 4.6) + rnd * 31.4);
              float star = smoothstep(0.17, 0.014, d) * twinkle;
              float starFade = smoothstep(0.04, 0.22, h);
              vec3 starTint = mix(vec3(0.76, 0.93, 1.0), vec3(1.0, 0.94, 0.80), fract(rnd * 17.0));
              col += starTint * star * starFade * uNightBlend * 1.45;
            }
            // Fine high-altitude diamond pinprick stars
            vec2 fineUv = dir.xz / (h + 0.28) * 96.0;
            vec2 fCell = floor(fineUv);
            vec2 ff = fract(fineUv) - 0.5;
            float rnd2 = hash21(fCell + 19.7);
            if (rnd2 > 0.925) {
              float d2 = length(ff);
              float twinkle2 = 0.55 + 0.45 * sin(uTime * (3.2 + rnd2 * 5.0) + rnd2 * 47.0);
              float star2 = smoothstep(0.14, 0.015, d2) * twinkle2 * smoothstep(0.08, 0.30, h);
              col += vec3(0.84, 0.95, 1.0) * star2 * uNightBlend * 0.92;
            }
          }

          // Multi-layered HDR-luminous Aurora Borealis curtains (emerald, cyan, violet, magenta)
          if (uAuroraStrength > 0.01 && h > 0.04) {
            float c1 = auroraCurtain(dir, 2.35, 0.42, 0.07, 0.0);
            float c2 = auroraCurtain(dir, 3.1, -0.32, 0.12, 2.3);
            float c3 = auroraCurtain(dir, 1.8, 0.25, 0.16, 4.7);

            vec3 emerald = vec3(0.08, 1.12, 0.60);
            vec3 cyan = vec3(0.10, 0.95, 1.16);
            vec3 violet = vec3(0.68, 0.28, 1.14);
            vec3 magenta = vec3(1.04, 0.26, 0.84);

            float heightGrad = smoothstep(0.10, 0.52, h);
            float colorWave = sin(dir.x * 3.2 + uTime * 0.35) * 0.5 + 0.5;
            float magWave = smoothstep(0.45, 0.92, sin(dir.x * 2.1 - uTime * 0.28 + 1.4) * 0.5 + 0.5);

            vec3 layer1Col = mix(emerald, cyan, heightGrad * 0.62 + colorWave * 0.24);
            vec3 layer2Col = mix(cyan, mix(violet, magenta, magWave * 0.58), smoothstep(0.14, 0.56, h));
            vec3 layer3Col = mix(emerald, mix(violet, magenta, 0.45), 0.48 + 0.45 * sin(dir.z * 2.5 - uTime * 0.28));

            vec3 aurora = layer1Col * c1 * 1.48 + layer2Col * c2 * 1.24 + layer3Col * c3 * 0.96;

            float horizonGlow = smoothstep(0.34, 0.05, h) * smoothstep(0.02, 0.1, h) * 0.36;
            aurora += mix(emerald, cyan, 0.45) * horizonGlow;

            col += aurora * uAuroraStrength;
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(210, 48, 32), mat);
    this.scene.add(dome);
    return mat;
  }

  /** Smoothly samples the 4-stop Aurora Borealis stardust palette: emerald -> cyan -> violet -> magenta */
  private sampleAuroraColor(phase: number, out: THREE.Color): THREE.Color {
    const stops = [
      0x24ff9c, // emerald
      0x26e8ff, // cyan
      0x9b5cff, // violet
      0xff4fd8, // magenta
    ];
    const wrapped = ((phase % 4) + 4) % 4;
    const idxA = Math.floor(wrapped);
    const idxB = (idxA + 1) % 4;
    const frac = wrapped - idxA;
    out.setHex(stops[idxA]);
    const nextCol = new THREE.Color(stops[idxB]);
    out.lerp(nextCol, frac);
    return out;
  }

  /**
   * Builds 3 sweeping 3D translucent Aurora Borealis light ribbons arching overhead across the alpine sky.
   * Driven by uniform uOpacity so zero shaders recompile when transitioning into Endless Avalanche Night Mode.
   */
  private buildAuroraRibbons(): void {
    const configs = [
      { z: -48, y: 24, width: 120, height: 18, arch: 9, curveZ: 12, phase: 0.0, speed: 0.55 },
      { z: -64, y: 31, width: 145, height: 22, arch: 12, curveZ: -14, phase: 2.1, speed: -0.44 },
      { z: -82, y: 38, width: 168, height: 25, arch: 14, curveZ: 16, phase: 4.3, speed: 0.38 },
    ];

    for (const cfg of configs) {
      const geo = new THREE.PlaneGeometry(cfg.width, cfg.height, 44, 6);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const u = x / (cfg.width * 0.5); // -1..1
        const archY = Math.cos(u * Math.PI * 0.5) * cfg.arch;
        const bendZ = Math.sin(u * Math.PI * 1.25 + cfg.phase) * cfg.curveZ - u * u * 10;
        pos.setY(i, y + archY);
        pos.setZ(i, bendZ);
      }
      geo.computeVertexNormals();

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0 },
          uPhase: { value: cfg.phase },
          uSpeed: { value: cfg.speed },
        },
        vertexShader: `
          uniform float uTime;
          uniform float uPhase;
          uniform float uSpeed;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec3 p = position;
            float wave = sin(uv.x * 7.5 + uTime * uSpeed + uPhase) * 2.2
                       + cos(uv.x * 13.0 - uTime * (uSpeed * 0.7)) * 1.1;
            p.z += wave * (0.4 + uv.y * 0.8);
            p.y += sin(uv.x * 4.5 + uTime * 0.45 + uPhase) * 1.4;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uOpacity;
          uniform float uPhase;
          uniform float uSpeed;
          varying vec2 vUv;
          void main() {
            if (uOpacity <= 0.005) discard;
            // Soft feathered edges horizontally and vertically (brighter near bottom curtain rim)
            float edgeX = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
            float edgeY = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
            // Vertical shimmering curtain rays
            float rays1 = 0.5 + 0.5 * sin(vUv.x * 38.0 + uTime * (1.8 * sign(uSpeed)) + uPhase);
            float rays2 = 0.5 + 0.5 * sin(vUv.x * 74.0 - uTime * 2.6 + vUv.y * 2.5);
            float curtain = pow(rays1 * 0.65 + rays2 * 0.35, 1.35);

            vec3 emerald = vec3(0.14, 1.15, 0.64);
            vec3 cyan = vec3(0.14, 0.94, 1.22);
            vec3 violet = vec3(0.66, 0.34, 1.18);
            vec3 magenta = vec3(1.08, 0.30, 0.86);

            float hueT = fract(vUv.x * 0.85 + uTime * 0.06 + uPhase * 0.15);
            vec3 baseCol = mix(emerald, cyan, smoothstep(0.0, 0.45, hueT));
            vec3 upperCol = mix(violet, magenta, smoothstep(0.35, 0.95, hueT));
            vec3 col = mix(baseCol, upperCol, smoothstep(0.18, 0.88, vUv.y));

            float alpha = edgeX * edgeY * (0.38 + curtain * 0.75) * uOpacity;
            gl_FragColor = vec4(col * 1.15, alpha);
          }
        `,
      });

      const ribbon = new THREE.Mesh(geo, mat);
      ribbon.position.set(0, cfg.y, cfg.z);
      ribbon.renderOrder = 1;
      this.auroraRibbonsGroup.add(ribbon);
      this.auroraRibbonMats.push(mat);
    }

    this.scene.add(this.auroraRibbonsGroup);
  }

  /**
   * Builds sculpted neon ice crystal spire accents framing the alpine arena perimeter.
   * Subtle frosted glacier crystals in daytime; vivid glowing emerald/cyan/violet/magenta neon accents in Aurora Night Mode!
   */
  private buildArenaNeonCrystals(): void {
    const group = new THREE.Group();
    const crystalPalette = [0x26e8ff, 0x24ff9c, 0xa864ff, 0xff52d8];
    const sharedMats = crystalPalette.map((hex, i) => {
      const mat = new THREE.MeshStandardMaterial({
        map: this.iceTexAlbedo,
        normalMap: this.iceTexNormal,
        roughness: 0.14,
        metalness: 0.22,
        color: 0xbcf6ff,
        emissive: new THREE.Color(hex),
        emissiveIntensity: 0.08,
        transparent: true,
        opacity: 0.92,
      });
      this.arenaNeonCrystalMats.push({ mat, baseHex: hex, phase: i * 1.57 });
      return mat;
    });

    const spireGeo = new THREE.ConeGeometry(0.42, 2.35, 6);
    spireGeo.translate(0, 1.175, 0);

    // Perimeter snowbank positions (clear of central target sightlines)
    const placements: Array<[number, number, number, number]> = [
      [-11.8, -10.5, 1.05, 0],
      [11.8, -10.8, 1.0, 1],
      [-15.2, -17.5, 1.32, 2],
      [15.4, -18.0, 1.28, 3],
      [-18.4, -25.2, 1.55, 0],
      [18.6, -26.0, 1.48, 2],
      [-14.6, -33.5, 1.42, 1],
      [14.8, -33.0, 1.38, 3],
      [-8.5, -36.5, 1.25, 2],
      [8.2, -36.8, 1.2, 0],
    ];

    for (const [cx, cz, scale, matIdx] of placements) {
      const cluster = new THREE.Group();
      const gy = this.getGroundHeight(cx, cz);
      cluster.position.set(cx, gy - 0.15, cz);
      const mat = sharedMats[matIdx % sharedMats.length];

      // Main tall crystal spire + 2 angled flanking shards
      const main = new THREE.Mesh(spireGeo, mat);
      main.scale.set(scale, scale, scale);
      main.rotation.set(0.06, cx * 0.4, cx < 0 ? -0.14 : 0.14);
      cluster.add(main);

      const shardA = new THREE.Mesh(spireGeo, mat);
      shardA.scale.set(scale * 0.62, scale * 0.66, scale * 0.62);
      shardA.position.set(cx < 0 ? 0.42 * scale : -0.42 * scale, 0, 0.28 * scale);
      shardA.rotation.set(0.24, 0.7, cx < 0 ? -0.34 : 0.34);
      cluster.add(shardA);

      const shardB = new THREE.Mesh(spireGeo, mat);
      shardB.scale.set(scale * 0.52, scale * 0.54, scale * 0.52);
      shardB.position.set(cx < 0 ? -0.35 * scale : 0.35 * scale, 0, -0.3 * scale);
      shardB.rotation.set(-0.22, -0.9, cx < 0 ? 0.28 : -0.28);
      cluster.add(shardB);

      group.add(cluster);
    }

    this.scene.add(group);
  }

  /** Evaluates natural rolling snow ground height at world (x, z) */
  getGroundHeight(x: number, z: number): number {
    const distFromCenter = Math.hypot(x * 0.65, (z + 20) * 0.5);
    const bowl = Math.max(0, (distFromCenter - 11) * 0.085);
    const undulation =
      Math.sin(x * 0.14) * Math.cos(z * 0.12) * 0.38 +
      Math.sin(x * 0.06 + z * 0.07) * 0.45;
    const playerFlat = Math.min(1, Math.hypot(x, z) / 6.5);
    return (undulation * 0.65 + bowl) * playerFlat;
  }

  private buildSnowTerrain(): void {
    const geo = new THREE.PlaneGeometry(180, 160, 144, 128);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) - 28;
      const y = this.getGroundHeight(x, z);
      pos.setZ(i, z);
      pos.setY(i, y);

      // Subtle cool glacial-blue snowdrift troughs vs crisp sunlit drift crests
      const driftNoise = fbm2D(x * 0.07 + 12.3, z * 0.07 - 4.1, 3);
      const crest = THREE.MathUtils.clamp(0.45 + (y * 0.14) + (driftNoise - 0.5) * 0.45, 0, 1);
      colors[i * 3] = THREE.MathUtils.lerp(0.84, 0.99, crest);
      colors[i * 3 + 1] = THREE.MathUtils.lerp(0.91, 1.0, crest);
      colors[i * 3 + 2] = THREE.MathUtils.lerp(0.98, 1.0, crest);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshPhysicalMaterial({
      map: this.snowTexAlbedo,
      normalMap: this.snowSparkleNormalTex,
      normalScale: new THREE.Vector2(1.32, 1.32),
      roughnessMap: this.snowSparkleRoughTex,
      roughness: 0.88,
      metalness: 0.01,
      clearcoat: 0.02,
      clearcoatRoughness: 0.65,
      sheen: 0.18,
      sheenColor: new THREE.Color(0xcce8fa),
      sheenRoughness: 0.78,
      envMapIntensity: 0.18,
      vertexColors: true,
      color: 0xd4e6f5,
    });

    // Inject lightweight view-dependent diamond snow-crystal micro-glint shader (compiled once)
    mat.customProgramCacheKey = () => 'alpine-snow-glint-v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uGlintSunDir = this.snowGlintUniforms.uGlintSunDir;
      shader.uniforms.uGlintStrength = this.snowGlintUniforms.uGlintStrength;
      shader.uniforms.uGlintColor = this.snowGlintUniforms.uGlintColor;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vSnowWorldPos;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vSnowWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uGlintSunDir;
          uniform float uGlintStrength;
          uniform vec3 uGlintColor;
          varying vec3 vSnowWorldPos;
          float snowHash(vec2 p) {
            p = fract(p * vec2(234.34, 435.345));
            p += dot(p, p + 34.23);
            return fract(p.x * p.y);
          }`,
        )
        .replace(
          '#include <dithering_fragment>',
          `{
            vec3 viewDirW = normalize(cameraPosition - vSnowWorldPos);
            float camDist = length(cameraPosition - vSnowWorldPos);
            float distFade = smoothstep(42.0, 3.5, camDist);
            vec2 cellA = floor(vSnowWorldPos.xz * 10.5);
            vec2 cellB = floor(vSnowWorldPos.xz * 23.0);
            float hA = snowHash(cellA);
            float hB = snowHash(cellB + 19.3);
            vec3 microNA = normalize(vec3((hA - 0.5) * 0.95, 1.0, (snowHash(cellA + 7.1) - 0.5) * 0.95));
            vec3 microNB = normalize(vec3((hB - 0.5) * 1.1, 1.0, (snowHash(cellB + 31.7) - 0.5) * 1.1));
            vec3 halfV = normalize(uGlintSunDir + viewDirW);
            float specA = pow(max(dot(microNA, halfV), 0.0), 56.0) * step(0.946, hA);
            float specB = pow(max(dot(microNB, halfV), 0.0), 38.0) * step(0.964, hB);
            vec3 iceTint = mix(uGlintColor, vec3(0.76, 0.95, 1.0), 0.35);
            float sparkle = (specA * 0.85 + specB * 0.58) * distFade * uGlintStrength;
            gl_FragColor.rgb += iceTint * sparkle;
          }
          #include <dithering_fragment>`,
        );
    };

    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);
  }

  /**
   * Builds 3 multi-layered, craggy alpine mountain ranges using ridged multifractal noise,
   * slope-aware rock/snow vertex shading, high-res procedural granite PBR maps, and valley mist.
   */
  private buildDistantMountains(): void {
    const group = new THREE.Group();

    const makeRangeMat = (tintHex: number, normalScale: number, envIntensity: number): THREE.MeshStandardMaterial => {
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        normalMap: this.rockNormalTex,
        normalScale: new THREE.Vector2(normalScale, normalScale),
        roughnessMap: this.rockRoughTex,
        roughness: 0.82,
        metalness: 0.05,
        envMapIntensity: envIntensity,
        color: tintHex,
      });
      // Crisp sunlit alpine rim lighting + lower-slope atmospheric horizon haze for depth separation
      mat.customProgramCacheKey = () => 'alpine-mountain-rim-v2';
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uRimSunDir = this.mountainRimUniforms.uRimSunDir;
        shader.uniforms.uRimColor = this.mountainRimUniforms.uRimColor;
        shader.uniforms.uRimStrength = this.mountainRimUniforms.uRimStrength;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            varying vec3 vMtnWorldPos;
            varying vec3 vMtnWorldNormal;`,
          )
          .replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>
            vMtnWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
            vMtnWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform vec3 uRimSunDir;
            uniform vec3 uRimColor;
            uniform float uRimStrength;
            varying vec3 vMtnWorldPos;
            varying vec3 vMtnWorldNormal;`,
          )
          .replace(
            '#include <dithering_fragment>',
            `{
              vec3 vDir = normalize(cameraPosition - vMtnWorldPos);
              vec3 nW = normalize(vMtnWorldNormal);
              float fresnel = pow(max(1.0 - max(dot(nW, vDir), 0.0), 0.001), 2.8);
              float sunSide = smoothstep(-0.22, 0.82, dot(nW, uRimSunDir));
              float ridgeMask = smoothstep(3.5, 24.0, vMtnWorldPos.y);
              gl_FragColor.rgb += uRimColor * fresnel * (0.32 + sunSide * 0.68) * ridgeMask * uRimStrength;
              // Crisp cool-luminous alpine horizon haze lifting distant foothills into depth layers
              float baseHaze = smoothstep(18.0, -1.0, vMtnWorldPos.y) * smoothstep(45.0, 125.0, length(vMtnWorldPos.xz));
              vec3 hazeCol = mix(vec3(0.68, 0.85, 0.98), uRimColor, 0.22);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeCol, baseHaze * 0.32);
            }
            #include <dithering_fragment>`,
          );
      };
      return mat;
    };

    interface AlpineBandConfig {
      arcSpan: number;
      innerRadius: number;
      outerRadius: number;
      baseY: number;
      maxHeight: number;
      seedX: number;
      seedZ: number;
      segsU: number;
      segsV: number;
      peakCenters: Array<{ angle: number; width: number; boost: number }>;
      rockColor: [number, number, number];
      snowColor: [number, number, number];
      snowLineBase: number;
      mat: THREE.MeshStandardMaterial;
    }

    const bands: AlpineBandConfig[] = [
      // Layer 1: Near craggy alpine foothills framing the clearing flanks and back valley
      {
        arcSpan: Math.PI * 1.14,
        innerRadius: 50,
        outerRadius: 74,
        baseY: -2.2,
        maxHeight: 22,
        seedX: 3.7,
        seedZ: 8.2,
        segsU: 112,
        segsV: 20,
        peakCenters: [
          { angle: -0.92, width: 0.22, boost: 1.04 },
          { angle: -0.56, width: 0.19, boost: 0.86 },
          { angle: 0.58, width: 0.20, boost: 0.88 },
          { angle: 0.94, width: 0.23, boost: 1.08 },
        ],
        rockColor: [0.08, 0.13, 0.22],
        snowColor: [0.94, 0.97, 1.0],
        snowLineBase: 0.48,
        mat: makeRangeMat(0xf4f9ff, 1.65, 0.42),
      },
      // Layer 2: Mid towering jagged alpine peaks (hero skyline with dramatic arêtes & ridges)
      {
        arcSpan: Math.PI * 1.24,
        innerRadius: 70,
        outerRadius: 108,
        baseY: -3.0,
        maxHeight: 45,
        seedX: 17.4,
        seedZ: 29.1,
        segsU: 144,
        segsV: 24,
        peakCenters: [
          { angle: -0.78, width: 0.19, boost: 0.96 },
          { angle: -0.44, width: 0.16, boost: 1.12 },
          { angle: -0.14, width: 0.14, boost: 0.84 },
          { angle: 0.12, width: 0.18, boost: 1.22 },
          { angle: 0.40, width: 0.17, boost: 1.02 },
          { angle: 0.74, width: 0.20, boost: 0.92 },
        ],
        rockColor: [0.10, 0.16, 0.27],
        snowColor: [0.96, 0.98, 1.0],
        snowLineBase: 0.42,
        mat: makeRangeMat(0xf6faff, 1.55, 0.48),
      },
      // Layer 3: Far monumental snow-crowned glacier massif receding into atmospheric haze
      {
        arcSpan: Math.PI * 1.3,
        innerRadius: 104,
        outerRadius: 146,
        baseY: -4.0,
        maxHeight: 62,
        seedX: 43.2,
        seedZ: 61.8,
        segsU: 120,
        segsV: 20,
        peakCenters: [
          { angle: -0.62, width: 0.22, boost: 1.0 },
          { angle: -0.22, width: 0.20, boost: 1.18 },
          { angle: 0.26, width: 0.23, boost: 1.14 },
          { angle: 0.66, width: 0.20, boost: 0.96 },
        ],
        rockColor: [0.18, 0.26, 0.40],
        snowColor: [0.95, 0.98, 1.0],
        snowLineBase: 0.36,
        mat: makeRangeMat(0xecf4fe, 1.2, 0.50),
      },
    ];

    for (const band of bands) {
      const cols = band.segsU + 1;
      const rows = band.segsV + 1;
      const positions = new Float32Array(cols * rows * 3);
      const uvs = new Float32Array(cols * rows * 2);
      const indices: number[] = [];

      for (let iv = 0; iv <= band.segsV; iv++) {
        const v = iv / band.segsV; // 0 = inner base, 0.5 = ridge crest, 1 = outer base
        const radius = THREE.MathUtils.lerp(band.innerRadius, band.outerRadius, v);
        // Asymmetric steep front face, sloping back shoulder
        const ridgeProfile = Math.pow(Math.sin(v * Math.PI), 1.14);

        for (let iu = 0; iu <= band.segsU; iu++) {
          const u = iu / band.segsU;
          const angle = (u - 0.5) * band.arcSpan; // 0 = straight ahead (-Z)
          const x = Math.sin(angle) * radius;
          const z = -Math.cos(angle) * radius - 6;

          // Sum sculpted peak envelopes for dramatic Matterhorn-like silhouettes
          let peakMask = 0.22;
          for (const pk of band.peakCenters) {
            const d = (angle - pk.angle) / pk.width;
            peakMask += Math.exp(-d * d * 1.65) * pk.boost * 0.78;
          }

          // Multi-octave ridged noise for sharp alpine arêtes & glacial couloirs
          const nPrimary = ridgedFbm2D(x * 0.028 + band.seedX, z * 0.028 + band.seedZ, 5);
          const nCrag = ridgedFbm2D(x * 0.074 - band.seedZ, z * 0.074 + band.seedX, 3);
          const nFine = fbm2D(x * 0.16 + band.seedX, z * 0.16, 2);

          // Taper smoothly at outer left/right edges so ranges merge cleanly into horizon
          const edgeFade = Math.sin(u * Math.PI);
          const height =
            band.baseY +
            ridgeProfile *
              Math.pow(edgeFade, 0.42) *
              peakMask *
              band.maxHeight *
              (0.36 + nPrimary * 0.56 + nCrag * 0.22 + (nFine - 0.5) * 0.09);

          const vi = iv * cols + iu;
          positions[vi * 3] = x;
          positions[vi * 3 + 1] = height;
          positions[vi * 3 + 2] = z;
          uvs[vi * 2] = u * 12;
          uvs[vi * 2 + 1] = v * 3.0;
        }
      }

      for (let iv = 0; iv < band.segsV; iv++) {
        for (let iu = 0; iu < band.segsU; iu++) {
          const a = iv * cols + iu;
          const b = a + 1;
          const c = (iv + 1) * cols + iu;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      // Slope-aware & altitude-aware alpine granite + glacial snow vertex coloring
      const normals = geo.attributes.normal as THREE.BufferAttribute;
      const colors = new Float32Array(cols * rows * 3);
      for (let i = 0; i < cols * rows; i++) {
        const px = positions[i * 3];
        const py = positions[i * 3 + 1];
        const pz = positions[i * 3 + 2];
        const ny = Math.abs(normals.getY(i));
        const hNorm = THREE.MathUtils.clamp((py - band.baseY) / band.maxHeight, 0, 1);

        // Steep cliff faces expose dark granite; flatter ledges & high summits hold bright sunlit snow
        const noiseShift = (fbm2D(px * 0.06, pz * 0.06, 2) - 0.5) * 0.18;
        const slopeSnow = THREE.MathUtils.smoothstep(ny, 0.56, 0.82);
        const altSnow = THREE.MathUtils.smoothstep(
          hNorm + noiseShift,
          band.snowLineBase,
          band.snowLineBase + 0.22,
        );
        const snowMix = THREE.MathUtils.clamp(Math.max(altSnow * 0.94, slopeSnow * (0.38 + hNorm * 0.78)), 0, 1);

        // Crisp cool glacier-blue shadow depth in lower valleys & crevices
        const valleyShadow = THREE.MathUtils.smoothstep(hNorm, 0.0, 0.34);
        const shade = 0.72 + valleyShadow * 0.28;

        colors[i * 3] = THREE.MathUtils.lerp(band.rockColor[0], band.snowColor[0], snowMix) * shade;
        colors[i * 3 + 1] = THREE.MathUtils.lerp(band.rockColor[1], band.snowColor[1], snowMix) * shade;
        colors[i * 3 + 2] =
          THREE.MathUtils.lerp(band.rockColor[2], band.snowColor[2], snowMix) * (0.82 + valleyShadow * 0.18);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const mesh = new THREE.Mesh(geo, band.mat);
      group.add(mesh);
    }

    // Subtle atmospheric mountain valley mist veil separating the forest clearing from the high massif
    const mistGeo = new THREE.CylinderGeometry(64, 64, 15, 48, 1, true, Math.PI * 0.58, Math.PI * 0.84);
    this.mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      uniforms: {
        uColor: { value: new THREE.Color(0xcce8fa) },
        uOpacity: { value: 0.22 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float vFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
          float hFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          gl_FragColor = vec4(uColor, vFade * hFade * uOpacity);
        }
      `,
    });
    const mistMesh = new THREE.Mesh(mistGeo, this.mistMat);
    mistMesh.position.set(0, 6.2, -6);
    group.add(mistMesh);

    this.scene.add(group);
  }

  private buildRangeFence(): void {
    // Detailed rustic wooden border rails with PBR roughness/normal maps, wrought-iron bands, and draped snow caps
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.woodTexAlbedo,
      normalMap: this.woodTexNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: this.woodTexRough,
      roughness: 0.86,
      metalness: 0.04,
      color: 0xdcc5ae,
    });
    const snowCapMat = new THREE.MeshPhysicalMaterial({
      map: this.snowTexAlbedo,
      normalMap: this.snowTexNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.68,
      clearcoat: 0.15,
      sheen: 0.25,
      color: 0xf6fbff,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x2c3844,
      roughness: 0.42,
      metalness: 0.78,
    });

    const postGeo = new THREE.CylinderGeometry(0.11, 0.135, 1.38, 10);
    const postCapSnowGeo = new THREE.SphereGeometry(0.13, 10, 8);
    postCapSnowGeo.scale(1.05, 0.55, 1.05);
    const bandGeo = new THREE.CylinderGeometry(0.125, 0.125, 0.07, 10);
    const railGeo = new THREE.BoxGeometry(0.13, 0.14, 5.28);
    const railSnowGeo = new THREE.BoxGeometry(0.15, 0.065, 5.22);

    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const z = -9.5 - i * 5.2;
        const x = side * (9.2 + i * 1.45);
        const gy = this.getGroundHeight(x, z);
        const post = new THREE.Mesh(postGeo, woodMat);
        post.position.set(x, gy + 0.62, z);
        post.castShadow = true;
        post.receiveShadow = true;
        this.scene.add(post);

        // Snow cap pillow resting on top of each fence post
        const postSnow = new THREE.Mesh(postCapSnowGeo, snowCapMat);
        postSnow.position.set(x, gy + 1.32, z);
        postSnow.receiveShadow = true;
        this.scene.add(postSnow);

        // Subtle iron collar band near rail joint
        const band = new THREE.Mesh(bandGeo, ironMat);
        band.position.set(x, gy + 0.94, z);
        this.scene.add(band);

        if (i < 3) {
          const nextX = side * (9.2 + (i + 1) * 1.45);
          const nextZ = -9.5 - (i + 1) * 5.2;
          const midX = (x + nextX) * 0.5;
          const midZ = (z + nextZ) * 0.5;
          const midY = this.getGroundHeight(midX, midZ);
          const yaw = Math.atan2(nextX - x, nextZ - z);

          const rail = new THREE.Mesh(railGeo, woodMat);
          rail.position.set(midX, midY + 0.92, midZ);
          rail.rotation.y = yaw;
          rail.castShadow = true;
          rail.receiveShadow = true;
          this.scene.add(rail);

          // Crisp snow ridge resting along top of rail
          const railSnow = new THREE.Mesh(railSnowGeo, snowCapMat);
          railSnow.position.set(midX, midY + 1.01, midZ);
          railSnow.rotation.y = yaw;
          railSnow.receiveShadow = true;
          this.scene.add(railSnow);
        }
      }
    }
  }

  private buildSnowfallParticles(): { points: THREE.Points; velocities: Float32Array } {
    const count = this.isCoarsePointer ? 720 : 1100;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 56;
      positions[i * 3 + 1] = Math.random() * 24;
      positions[i * 3 + 2] = -Math.random() * 44 + 2;
      velocities[i] = 1.5 + Math.random() * 2.2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const flakeTex = createCrispSnowflakeTexture(64);
    const mat = new THREE.PointsMaterial({
      map: flakeTex,
      size: 0.25,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    return { points, velocities };
  }

  private createSharedContactShadowMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      uniforms: {
        uOpacity: { value: 0.42 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float alpha = (1.0 - smoothstep(0.14, 1.0, d)) * uOpacity;
          gl_FragColor = vec4(0.05, 0.11, 0.22, alpha);
        }
      `,
    });
  }

  /** Creates a crisp grounded contact-shadow decal mesh (shared shader, zero extra program variants) */
  createContactShadowDecal(width = 2.0, depth = 2.0, opacity = 0.4): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(width, depth);
    geo.rotateX(-Math.PI / 2);
    const mat =
      Math.abs(opacity - 0.42) < 0.03
        ? this.contactShadowMat
        : (() => {
            const m = this.contactShadowMat.clone();
            m.uniforms = { uOpacity: { value: opacity } };
            return m;
          })();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.04;
    mesh.renderOrder = 1;
    return mesh;
  }

  /** Builds sunlit sparkling snow-dust motes twinkling gently in the alpine air */
  private buildSunlitDustMotes(): void {
    const count = this.isCoarsePointer ? 140 : 240;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 38;
      positions[i * 3 + 1] = 0.6 + Math.random() * 11.5;
      positions[i * 3 + 2] = -3.5 - Math.random() * 32;
      phases[i] = Math.random() * Math.PI * 2;
      sizes[i] = 0.6 + Math.random() * 1.1;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    this.dustMotesMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0xfff6e0) },
        uPixelRatio: { value: this.renderer.getPixelRatio() },
      },
      vertexShader: `
        attribute float aPhase;
        attribute float aSize;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.45 + aPhase) * 0.55;
          p.y += cos(uTime * 0.62 + aPhase * 1.3) * 0.32;
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          float sparkle = pow(0.5 + 0.5 * sin(uTime * 3.4 + aPhase * 5.7), 3.0);
          vTwinkle = 0.25 + sparkle * 0.75;
          gl_PointSize = clamp((16.0 * aSize * uPixelRatio) / max(1.0, -mvPos.z), 1.5, 11.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vTwinkle;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r = length(uv) * 2.0;
          if (r > 1.0) discard;
          float core = exp(-r * r * 5.5);
          float crossRay = max(
            exp(-abs(uv.x) * 18.0) * exp(-abs(uv.y) * 5.0),
            exp(-abs(uv.y) * 18.0) * exp(-abs(uv.x) * 5.0)
          ) * 0.55;
          float alpha = clamp((core + crossRay) * vTwinkle * 0.88, 0.0, 1.0);
          gl_FragColor = vec4(uColor * (1.1 + vTwinkle * 0.45), alpha);
        }
      `,
    });

    this.dustMotes = new THREE.Points(geo, this.dustMotesMat);
    this.scene.add(this.dustMotes);
  }

  /** Builds soft low-altitude ground mist / spindrift wisps skimming over the snow clearing */
  private buildGroundMistDrifts(): void {
    const count = this.isCoarsePointer ? 34 : 56;
    const positions = new Float32Array(count * 3);
    this.groundMistSpeeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 44;
      const z = -6 - Math.random() * 34;
      const gy = this.getGroundHeight(x, z);
      positions[i * 3] = x;
      positions[i * 3 + 1] = gy + 0.22 + Math.random() * 0.75;
      positions[i * 3 + 2] = z;
      this.groundMistSpeeds[i] = 0.65 + Math.random() * 0.9;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    // Soft radial puff texture for ground mist
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, 'rgba(235, 248, 255, 0.46)');
      grad.addColorStop(0.5, 'rgba(210, 236, 252, 0.18)');
      grad.addColorStop(1, 'rgba(200, 232, 250, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const mistTex = new THREE.CanvasTexture(c);
    mistTex.colorSpace = THREE.SRGBColorSpace;

    this.groundMistMat = new THREE.PointsMaterial({
      map: mistTex,
      size: 4.8,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.NormalBlending,
      color: 0xe6f4ff,
    });

    this.groundMistPoints = new THREE.Points(geo, this.groundMistMat);
    this.scene.add(this.groundMistPoints);
  }

  /**
   * Builds a gentle, pooled alpine cabin chimney smoke plume (1 draw call)
   * with soft multi-lobe billowing wisps that rise, expand, and drift with the live wind.
   */
  private buildCabinChimneySmoke(w: number, h: number, dpr: number): void {
    const count = this.isCoarsePointer ? 22 : 34;
    const viewportScale = Math.max(0.5, (Math.min(w, h) * dpr) / 720);

    // Default chimney top world position before cabin GLB finishes loading
    const cx = 14.5;
    const cz = -40.5;
    this.chimneyOrigin.set(cx + 1.25, this.getGroundHeight(cx, cz) + 5.75, cz - 0.95);

    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const angles = new Float32Array(count);
    const warms = new Float32Array(count);

    this.chimneySmokePuffs = [];
    for (let i = 0; i < count; i++) {
      const puff: ChimneySmokePuff = {
        age: 0,
        maxAge: 5.5,
        x: this.chimneyOrigin.x,
        y: this.chimneyOrigin.y,
        z: this.chimneyOrigin.z,
        vx: 0,
        vy: 1.0,
        vz: 0,
        startSize: 38,
        endSize: 135,
        phase: Math.random() * Math.PI * 2,
        angle: Math.random() * Math.PI * 2,
        angVel: (Math.random() - 0.5) * 0.45,
      };
      this.resetChimneySmokePuff(puff, (i / count) * 5.8);
      this.chimneySmokePuffs.push(puff);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
    geo.setAttribute('aWarm', new THREE.BufferAttribute(warms, 1));

    this.chimneySmokeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uViewportScale: { value: viewportScale },
        uNightBlend: { value: 0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aAngle;
        attribute float aWarm;
        uniform float uViewportScale;
        varying float vAlpha;
        varying float vAngle;
        varying float vWarm;
        void main() {
          vAlpha = aAlpha;
          vAngle = aAngle;
          vWarm = aWarm;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float dist = max(6.0, -mvPos.z);
          gl_PointSize = clamp((aSize * uViewportScale * 18.0) / dist, 4.0, 120.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uNightBlend;
        varying float vAlpha;
        varying float vAngle;
        varying float vWarm;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float c = cos(vAngle);
          float s = sin(vAngle);
          vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);

          // Soft organic multi-lobe chimney smoke cloud
          float d0 = length(rp);
          float d1 = length(rp - vec2(0.13, 0.07));
          float d2 = length(rp - vec2(-0.14, -0.04));
          float l0 = smoothstep(0.48, 0.04, d0);
          float l1 = smoothstep(0.36, 0.03, d1) * 0.72;
          float l2 = smoothstep(0.35, 0.03, d2) * 0.68;
          float density = clamp(l0 * 0.76 + max(l1, l2) * 0.58, 0.0, 1.0);
          float alpha = pow(density, 1.15) * vAlpha;
          if (alpha <= 0.008) discard;

          vec3 daySmoke = vec3(0.90, 0.94, 0.98);
          vec3 nightSmoke = vec3(0.56, 0.68, 0.82);
          vec3 hearthGlow = vec3(1.0, 0.80, 0.56);
          vec3 baseCol = mix(daySmoke, nightSmoke, uNightBlend * 0.72);
          vec3 col = mix(baseCol, hearthGlow, vWarm * (0.28 + uNightBlend * 0.32));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.chimneySmokePoints = new THREE.Points(geo, this.chimneySmokeMat);
    this.chimneySmokePoints.frustumCulled = false;
    this.scene.add(this.chimneySmokePoints);
    this.updateCabinChimneySmoke(0.016, 0, 0, false);
  }

  private resetChimneySmokePuff(p: ChimneySmokePuff, initialAge = 0): void {
    p.maxAge = 4.6 + Math.random() * 2.2;
    p.age = Math.min(initialAge, p.maxAge * 0.95);
    p.x = this.chimneyOrigin.x + (Math.random() - 0.5) * 0.24;
    p.y = this.chimneyOrigin.y + (Math.random() - 0.5) * 0.14;
    p.z = this.chimneyOrigin.z + (Math.random() - 0.5) * 0.24;
    p.vx = 0.22 + (Math.random() - 0.5) * 0.28;
    p.vy = 1.05 + Math.random() * 0.45;
    p.vz = (Math.random() - 0.5) * 0.18;
    p.startSize = 36 + Math.random() * 14;
    p.endSize = 132 + Math.random() * 44;
    p.phase = Math.random() * Math.PI * 2;
    p.angle = Math.random() * Math.PI * 2;
    p.angVel = (Math.random() - 0.5) * 0.5;
    if (initialAge > 0) {
      p.x += p.vx * initialAge;
      p.y += p.vy * initialAge;
      p.z += p.vz * initialAge;
    }
  }

  private updateCabinChimneySmoke(
    dt: number,
    elapsed: number,
    windValue: number,
    isFrozen: boolean,
  ): void {
    if (!this.chimneySmokePoints || !this.chimneySmokeMat) return;
    this.chimneySmokeMat.uniforms.uNightBlend.value = this.currentNightBlend;

    const geo = this.chimneySmokePoints.geometry;
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const sizeAttr = geo.attributes.aSize as THREE.BufferAttribute;
    const alphaAttr = geo.attributes.aAlpha as THREE.BufferAttribute;
    const angleAttr = geo.attributes.aAngle as THREE.BufferAttribute;
    const warmAttr = geo.attributes.aWarm as THREE.BufferAttribute;

    const simDt = dt * (isFrozen ? 0.28 : 1.0);
    const windDriftX = windValue * 1.9 + 0.34 + this.blizzardIntensity * 2.2 * (windValue >= 0 ? 1 : -1);

    for (let i = 0; i < this.chimneySmokePuffs.length; i++) {
      const p = this.chimneySmokePuffs[i];
      p.age += simDt;
      if (p.age >= p.maxAge) {
        this.resetChimneySmokePuff(p, 0);
      }

      const u = THREE.MathUtils.clamp(p.age / p.maxAge, 0, 1);
      const curlX = Math.sin(elapsed * 0.95 + p.phase + u * 3.8) * 0.35;
      const curlZ = Math.cos(elapsed * 0.8 + p.phase + u * 2.9) * 0.22;

      p.x += (p.vx + windDriftX * (0.45 + u * 0.9) + curlX) * simDt;
      p.y += p.vy * (1.0 - u * 0.35) * simDt;
      p.z += (p.vz + curlZ) * simDt;
      p.angle += p.angVel * simDt;

      const fadeIn = THREE.MathUtils.smoothstep(u, 0.0, 0.14);
      const fadeOut = Math.pow(Math.max(0, 1 - u), 1.35);
      const peakAlpha = THREE.MathUtils.lerp(0.46, 0.26, this.blizzardIntensity);
      const curSize = THREE.MathUtils.lerp(p.startSize, p.endSize, Math.pow(u, 0.72));

      posAttr.setXYZ(i, p.x, p.y, p.z);
      sizeAttr.setX(i, curSize);
      alphaAttr.setX(i, peakAlpha * fadeIn * fadeOut);
      angleAttr.setX(i, p.angle);
      warmAttr.setX(i, Math.max(0, 1 - u * 2.8));
    }

    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    angleAttr.needsUpdate = true;
    warmAttr.needsUpdate = true;
  }

  private buildWindStreaks(): void {
    const geo = new THREE.PlaneGeometry(3.4, 0.075);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xdaf6ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(geo, mat.clone());
      m.position.set(
        (Math.random() - 0.5) * 32,
        1.5 + Math.random() * 6.5,
        -10 - Math.random() * 24,
      );
      this.scene.add(m);
      this.windStreaks.push(m);
    }
  }

  private buildViewmodel(): { ball: THREE.Mesh; aura: THREE.Mesh } {
    this.viewmodelGroup.position.set(0.56, -0.44, -0.96);

    // Tactile packed-snow 3D snowball with physical sheen & normal relief
    const ballGeo = new THREE.IcosahedronGeometry(0.155, 4);
    const ballMat = new THREE.MeshPhysicalMaterial({
      map: this.snowTexAlbedo,
      normalMap: this.snowTexNormal,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: this.snowTexRough,
      roughness: 0.62,
      clearcoat: 0.22,
      clearcoatRoughness: 0.36,
      sheen: 0.3,
      sheenColor: new THREE.Color(0xdcf6ff),
      color: 0xffffff,
    });
    const ball = new THREE.Mesh(ballGeo, ballMat);
    this.viewmodelGroup.add(ball);

    // Translucent frost/split aura ring around the held snowball (visible when power-up active)
    const auraGeo = new THREE.SphereGeometry(0.195, 18, 14);
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0x5eeeff,
      transparent: true,
      opacity: 0.0,
      wireframe: true,
    });
    const aura = new THREE.Mesh(auraGeo, auraMat);
    this.viewmodelGroup.add(aura);

    // Cozy knitted winter mitten with tactile procedural wool knit normal map
    this.gloveMat = new THREE.MeshStandardMaterial({
      color: 0xb85d28,
      normalMap: this.knitNormalTex,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.86,
      metalness: 0.02,
    });
    this.cuffMat = new THREE.MeshStandardMaterial({
      color: 0xfff3e0,
      normalMap: this.knitNormalTex,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.92,
      metalness: 0.0,
    });
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.145, 18, 14), this.gloveMat);
    palm.scale.set(1.15, 0.72, 1.25);
    palm.position.set(0.03, -0.14, 0.06);
    this.viewmodelGroup.add(palm);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.13, 0.14, 16), this.cuffMat);
    cuff.rotation.x = Math.PI * 0.36;
    cuff.position.set(0.06, -0.22, 0.19);
    this.viewmodelGroup.add(cuff);

    this.camera.add(this.viewmodelGroup);
    return { ball, aura };
  }

  /**
   * Builds the pooled camera-space first-person frost breath & cold vapor exhale system
   * for Endless Avalanche mode (1 draw call for soft multi-lobe vapor plumes + 1 draw call
   * for swirling frost micro-crystal sparkles, pre-allocated before shader warm-up).
   */
  private buildFrostBreathSystem(w: number, h: number, dpr: number): void {
    const puffCount = this.isCoarsePointer ? 56 : 84;
    const crystalCount = this.isCoarsePointer ? 36 : 60;
    const viewportScale = Math.max(0.5, (Math.min(w, h) * dpr) / 720);

    // 1. Soft billowing cold-vapor plume particles
    const puffPos = new Float32Array(puffCount * 3);
    const puffSize = new Float32Array(puffCount);
    const puffAlpha = new Float32Array(puffCount);
    const puffAngle = new Float32Array(puffCount);
    const puffTint = new Float32Array(puffCount);

    this.frostBreathPuffs = [];
    for (let i = 0; i < puffCount; i++) {
      puffPos[i * 3 + 2] = 10; // Parked behind camera while inactive
      this.frostBreathPuffs.push({
        active: false,
        x: 0,
        y: -0.24,
        z: -0.5,
        vx: 0,
        vy: 0,
        vz: -0.6,
        age: 0,
        maxAge: 1,
        startSize: 48,
        endSize: 130,
        peakOpacity: 0.25,
        angle: 0,
        angVel: 0,
        swirlRadius: 0,
        swirlFreq: 0,
        swirlPhase: 0,
        swirlDir: 1,
        tint: 0,
      });
    }

    const puffGeo = new THREE.BufferGeometry();
    puffGeo.setAttribute('position', new THREE.BufferAttribute(puffPos, 3));
    puffGeo.setAttribute('aSize', new THREE.BufferAttribute(puffSize, 1));
    puffGeo.setAttribute('aAlpha', new THREE.BufferAttribute(puffAlpha, 1));
    puffGeo.setAttribute('aAngle', new THREE.BufferAttribute(puffAngle, 1));
    puffGeo.setAttribute('aTint', new THREE.BufferAttribute(puffTint, 1));

    this.frostBreathMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      uniforms: {
        uViewportScale: { value: viewportScale },
        uAuroraBoost: { value: 0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aAngle;
        attribute float aTint;
        uniform float uViewportScale;
        varying float vAlpha;
        varying float vAngle;
        varying float vTint;
        void main() {
          vAlpha = aAlpha;
          vAngle = aAngle;
          vTint = aTint;
          if (aAlpha <= 0.001) {
            gl_PointSize = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float dist = max(0.32, -mvPos.z);
          gl_PointSize = clamp((aSize * uViewportScale) / dist, 14.0, 340.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uAuroraBoost;
        varying float vAlpha;
        varying float vAngle;
        varying float vTint;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float c = cos(vAngle);
          float s = sin(vAngle);
          vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);

          // Soft organic multi-lobe vapor puff (avoids flat circular sprite edges)
          float d0 = length(rp * vec2(0.88, 1.06));
          float d1 = length((rp - vec2(0.14, 0.06)) * vec2(1.18, 1.28));
          float d2 = length((rp - vec2(-0.15, 0.04)) * vec2(1.24, 1.15));
          float d3 = length((rp - vec2(0.02, -0.11)) * vec2(1.12, 1.32));

          float lobe0 = smoothstep(0.49, 0.03, d0);
          float lobe1 = smoothstep(0.36, 0.02, d1) * 0.72;
          float lobe2 = smoothstep(0.37, 0.02, d2) * 0.68;
          float lobe3 = smoothstep(0.34, 0.03, d3) * 0.62;

          float ang = atan(rp.y, rp.x);
          float wispCurl = 0.82 + 0.18 * sin(ang * 3.0 + d0 * 7.5) * cos(ang * 2.0 - d0 * 5.0);
          float density = clamp((lobe0 * 0.78 + max(max(lobe1, lobe2), lobe3) * 0.64) * wispCurl, 0.0, 1.0);
          float alpha = pow(density, 1.05) * vAlpha;
          if (alpha <= 0.005) discard;

          // Cool glacial-cyan wispy rim + bright frosted white core for crisp readability over sunlit snow
          float coreMask = smoothstep(0.22, 0.86, density);
          vec3 coolRim = mix(vec3(0.44, 0.76, 0.94), vec3(0.22, 0.80, 0.98), clamp(vTint, 0.0, 1.0));
          vec3 coreCol = mix(vec3(0.92, 0.98, 1.0), vec3(0.76, 0.97, 1.0), clamp(vTint, 0.0, 1.0));
          vec3 col = mix(coolRim, coreCol, coreMask);
          vec3 auroraMint = vec3(0.48, 0.98, 0.90);
          col = mix(col, auroraMint, uAuroraBoost * 0.30 * clamp(vTint, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.frostBreathPoints = new THREE.Points(puffGeo, this.frostBreathMat);
    this.frostBreathPoints.frustumCulled = false;
    this.frostBreathPoints.renderOrder = 18;
    this.frostBreathGroup.add(this.frostBreathPoints);

    // 2. Swirling frost micro-crystal sparkles emerging in higher-combo breath plumes
    const crysPos = new Float32Array(crystalCount * 3);
    const crysSize = new Float32Array(crystalCount);
    const crysAlpha = new Float32Array(crystalCount);
    const crysPhase = new Float32Array(crystalCount);
    const crysTint = new Float32Array(crystalCount);

    this.frostBreathCrystals = [];
    for (let i = 0; i < crystalCount; i++) {
      crysPos[i * 3 + 2] = 10;
      this.frostBreathCrystals.push({
        active: false,
        x: 0,
        y: -0.24,
        z: -0.5,
        vx: 0,
        vy: 0,
        vz: -0.7,
        age: 0,
        maxAge: 1,
        size: 16,
        peakOpacity: 0.85,
        phase: Math.random() * Math.PI * 2,
        swirlFreq: 5,
        swirlDir: 1,
        tint: 0,
      });
    }

    const crysGeo = new THREE.BufferGeometry();
    crysGeo.setAttribute('position', new THREE.BufferAttribute(crysPos, 3));
    crysGeo.setAttribute('aSize', new THREE.BufferAttribute(crysSize, 1));
    crysGeo.setAttribute('aAlpha', new THREE.BufferAttribute(crysAlpha, 1));
    crysGeo.setAttribute('aPhase', new THREE.BufferAttribute(crysPhase, 1));
    crysGeo.setAttribute('aTint', new THREE.BufferAttribute(crysTint, 1));

    this.frostBreathCrystalMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      uniforms: {
        uViewportScale: { value: viewportScale },
        uTime: { value: 0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aPhase;
        attribute float aTint;
        uniform float uViewportScale;
        uniform float uTime;
        varying float vAlpha;
        varying float vTint;
        varying float vTwinkle;
        void main() {
          vAlpha = aAlpha;
          vTint = aTint;
          if (aAlpha <= 0.001) {
            gl_PointSize = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          vTwinkle = 0.62 + 0.38 * sin(uTime * 13.5 + aPhase * 6.2831);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float dist = max(0.32, -mvPos.z);
          gl_PointSize = clamp((aSize * uViewportScale) / dist, 5.0, 44.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying float vTint;
        varying float vTwinkle;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r = length(uv) * 2.0;
          if (r > 1.0) discard;
          float core = exp(-r * r * 7.5);
          float star = max(
            exp(-abs(uv.x) * 15.0) * exp(-abs(uv.y) * 4.2),
            exp(-abs(uv.y) * 15.0) * exp(-abs(uv.x) * 4.2)
          ) * 0.85;
          float halo = smoothstep(0.95, 0.15, r) * 0.38;
          float alpha = clamp((core + star + halo) * vAlpha * vTwinkle, 0.0, 1.0);
          if (alpha <= 0.008) discard;
          vec3 frostCyan = mix(vec3(0.24, 0.78, 0.98), vec3(0.14, 0.88, 1.0), clamp(vTint, 0.0, 1.0));
          vec3 col = mix(frostCyan, vec3(0.98, 1.0, 1.0), clamp(core + star * 0.7, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.frostBreathCrystalPoints = new THREE.Points(crysGeo, this.frostBreathCrystalMat);
    this.frostBreathCrystalPoints.frustumCulled = false;
    this.frostBreathCrystalPoints.renderOrder = 19;
    this.frostBreathGroup.add(this.frostBreathCrystalPoints);

    this.frostBreathGroup.visible = false;
    this.camera.add(this.frostBreathGroup);
  }

  /** Clears all active first-person frost breath particles and resets exhale timers */
  resetFrostBreath(): void {
    this.frostBreathActive = false;
    this.frostBreathTier = 0;
    this.frostBreathExhaleCount = 0;
    this.frostBreathActiveCount = 0;
    this.breathCycleTimer = 0.45;
    this.exhaleActiveRemaining = 0;
    this.exhaleEmitAccum = 0;
    this.exhaleIsThrowBurst = false;
    this.exhaleStrength = 1.0;
    this.throwPace = 0;
    this.throwExhaleCooldown = 0;

    for (const p of this.frostBreathPuffs) {
      p.active = false;
    }
    for (const c of this.frostBreathCrystals) {
      c.active = false;
    }
    this.syncFrostBreathBuffers();
    this.frostBreathGroup.visible = false;
  }

  /** Returns live first-person frost breath telemetry for HUD / debug state */
  getFrostBreathState(): {
    active: boolean;
    tier: number;
    particles: number;
    exhales: number;
  } {
    return {
      active: this.frostBreathActive,
      tier: this.frostBreathTier,
      particles: this.frostBreathActiveCount,
      exhales: this.frostBreathExhaleCount,
    };
  }

  /**
   * Triggers a responsive frost breath exhale puff synced with throwing a snowball
   * in Endless Avalanche mode. Intensifies with the player's current combo streak.
   */
  triggerFrostBreathExhale(combo: number, strength = 1.0): void {
    if (!this.frostBreathActive) return;
    this.throwPace = Math.min(3.5, this.throwPace + 0.9);
    if (this.throwExhaleCooldown > 0) return;

    const tier = combo >= 5 ? 3 : combo >= 3 ? 2 : 1;
    this.throwExhaleCooldown = tier === 3 ? 0.21 : tier === 2 ? 0.25 : 0.29;
    this.exhaleIsThrowBurst = true;
    this.exhaleStrength = Math.max(0.7, Math.min(1.5, strength));
    this.exhaleActiveRemaining = Math.max(
      this.exhaleActiveRemaining,
      tier === 3 ? 0.42 : tier === 2 ? 0.36 : 0.30,
    );
    this.frostBreathExhaleCount += 1;

    // Emit an immediate crisp exhale burst synced to the throw release
    const immediatePuffs = tier === 3 ? 5 : tier === 2 ? 3 : 2;
    for (let i = 0; i < immediatePuffs; i++) {
      this.spawnFrostBreathPuff(combo, true, this.exhaleStrength);
    }
    const immediateCrystals = tier === 3 ? 4 : tier === 2 ? 2 : 0;
    for (let i = 0; i < immediateCrystals; i++) {
      this.spawnFrostBreathCrystal(combo, true);
    }

    // Push the next resting exhale slightly back so throw exhales & resting breaths feel natural
    const minRestDelay = tier === 3 ? 0.85 : tier === 2 ? 1.2 : 1.75;
    if (this.breathCycleTimer < minRestDelay) {
      this.breathCycleTimer = minRestDelay;
    }
  }

  private spawnFrostBreathPuff(combo: number, isThrowBurst: boolean, strength: number): void {
    // Find an inactive puff slot, or recycle the oldest puff if the pool is full
    let slot: FrostBreathPuff | null = null;
    let oldestAge = -1;
    for (const p of this.frostBreathPuffs) {
      if (!p.active) {
        slot = p;
        break;
      }
      if (p.age > oldestAge) {
        oldestAge = p.age;
        slot = p;
      }
    }
    if (!slot) return;

    const tier = combo >= 5 ? 3 : combo >= 3 ? 2 : 1;
    const side = Math.random() < 0.5 ? -1 : 1;
    const spreadBias = (Math.random() * 0.68 + 0.32) * side;

    // Spawn near lower-center camera space (below mouth/chin) so the center reticle stays clear
    slot.active = true;
    slot.age = 0;
    slot.x = (Math.random() - 0.5) * 0.09 + spreadBias * 0.04;
    slot.y = -0.215 - Math.random() * 0.04;
    slot.z = -0.46 - Math.random() * 0.08;

    const forwardSpeed =
      (isThrowBurst ? 0.92 : 0.68) *
      (tier === 3 ? 1.18 : tier === 2 ? 1.08 : 0.96) *
      (0.84 + Math.random() * 0.34) *
      (0.88 + strength * 0.14);

    // Fan gently outward into the lower left/right thirds so vapor never blocks dead-center aim
    const lateralFan =
      spreadBias *
      (tier === 3 ? 0.38 : tier === 2 ? 0.28 : 0.20) *
      (isThrowBurst ? 1.18 : 1.0);
    const gentleRise = (0.065 + Math.random() * 0.055) * (tier === 3 ? 1.18 : 1.0);

    slot.vx = lateralFan;
    slot.vy = gentleRise;
    slot.vz = -forwardSpeed;

    slot.maxAge =
      (tier === 3 ? 1.38 : tier === 2 ? 1.18 : 1.0) * (0.85 + Math.random() * 0.3);

    const sizeMult =
      (tier === 3 ? 1.58 : tier === 2 ? 1.24 : 0.92) * (isThrowBurst ? 1.08 : 1.0);
    slot.startSize = (58 + Math.random() * 20) * sizeMult;
    slot.endSize = (155 + Math.random() * 55) * sizeMult;

    const baseOpacity =
      tier === 3
        ? 0.62 + Math.random() * 0.14
        : tier === 2
          ? 0.46 + Math.random() * 0.12
          : 0.30 + Math.random() * 0.10;
    slot.peakOpacity = Math.min(0.78, baseOpacity * (isThrowBurst ? 1.08 : 1.0));

    slot.angle = Math.random() * Math.PI * 2;
    slot.angVel =
      side *
      (tier === 3 ? 1.75 : tier === 2 ? 1.1 : 0.55) *
      (0.65 + Math.random() * 0.7);

    slot.swirlRadius =
      tier === 3
        ? 0.26 + Math.random() * 0.16
        : tier === 2
          ? 0.11 + Math.random() * 0.08
          : 0.03 + Math.random() * 0.03;
    slot.swirlFreq = tier === 3 ? 4.4 + Math.random() * 2.2 : 2.6 + Math.random() * 1.4;
    slot.swirlPhase = Math.random() * Math.PI * 2;
    slot.swirlDir = side;

    slot.tint =
      tier === 3
        ? 0.76 + Math.random() * 0.24
        : tier === 2
          ? 0.42 + Math.random() * 0.28
          : 0.14 + Math.random() * 0.18;
  }

  private spawnFrostBreathCrystal(combo: number, isThrowBurst: boolean): void {
    let slot: FrostBreathCrystal | null = null;
    let oldestAge = -1;
    for (const c of this.frostBreathCrystals) {
      if (!c.active) {
        slot = c;
        break;
      }
      if (c.age > oldestAge) {
        oldestAge = c.age;
        slot = c;
      }
    }
    if (!slot) return;

    const tier = combo >= 5 ? 3 : combo >= 3 ? 2 : 1;
    const side = Math.random() < 0.5 ? -1 : 1;

    slot.active = true;
    slot.age = 0;
    slot.x = (Math.random() - 0.5) * 0.12 + side * 0.04;
    slot.y = -0.21 - Math.random() * 0.045;
    slot.z = -0.46 - Math.random() * 0.09;

    slot.vx = side * (0.24 + Math.random() * 0.28) * (tier === 3 ? 1.25 : 1.0);
    slot.vy = 0.07 + Math.random() * 0.08;
    slot.vz = -(isThrowBurst ? 0.98 : 0.74) * (0.82 + Math.random() * 0.36);

    slot.maxAge = (tier === 3 ? 1.2 : 0.96) * (0.8 + Math.random() * 0.35);
    slot.size = (tier === 3 ? 16.5 : 12.0) + Math.random() * 7.5;
    slot.peakOpacity = tier === 3 ? 0.92 : 0.72;
    slot.phase = Math.random() * Math.PI * 2;
    slot.swirlFreq = tier === 3 ? 5.6 + Math.random() * 2.4 : 3.4 + Math.random() * 1.6;
    slot.swirlDir = side;
    slot.tint = tier === 3 ? 0.72 + Math.random() * 0.28 : 0.35 + Math.random() * 0.3;
  }

  private syncFrostBreathBuffers(): void {
    let liveCount = 0;

    if (this.frostBreathPoints) {
      const geo = this.frostBreathPoints.geometry;
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const sizeAttr = geo.attributes.aSize as THREE.BufferAttribute;
      const alphaAttr = geo.attributes.aAlpha as THREE.BufferAttribute;
      const angleAttr = geo.attributes.aAngle as THREE.BufferAttribute;
      const tintAttr = geo.attributes.aTint as THREE.BufferAttribute;

      for (let i = 0; i < this.frostBreathPuffs.length; i++) {
        const p = this.frostBreathPuffs[i];
        if (!p.active) {
          alphaAttr.setX(i, 0);
          continue;
        }
        liveCount += 1;
        const u = Math.min(1, p.age / Math.max(0.01, p.maxAge));
        const fadeIn = THREE.MathUtils.smoothstep(u, 0, 0.14);
        const fadeOut = Math.pow(Math.max(0, 1 - u), 1.22);
        const curSize = THREE.MathUtils.lerp(p.startSize, p.endSize, Math.pow(u, 0.68));

        posAttr.setXYZ(i, p.x, p.y, p.z);
        sizeAttr.setX(i, curSize);
        alphaAttr.setX(i, p.peakOpacity * fadeIn * fadeOut);
        angleAttr.setX(i, p.angle);
        tintAttr.setX(i, p.tint);
      }

      posAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      angleAttr.needsUpdate = true;
      tintAttr.needsUpdate = true;
    }

    if (this.frostBreathCrystalPoints) {
      const geo = this.frostBreathCrystalPoints.geometry;
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const sizeAttr = geo.attributes.aSize as THREE.BufferAttribute;
      const alphaAttr = geo.attributes.aAlpha as THREE.BufferAttribute;
      const phaseAttr = geo.attributes.aPhase as THREE.BufferAttribute;
      const tintAttr = geo.attributes.aTint as THREE.BufferAttribute;

      for (let i = 0; i < this.frostBreathCrystals.length; i++) {
        const c = this.frostBreathCrystals[i];
        if (!c.active) {
          alphaAttr.setX(i, 0);
          continue;
        }
        liveCount += 1;
        const u = Math.min(1, c.age / Math.max(0.01, c.maxAge));
        const fadeIn = THREE.MathUtils.smoothstep(u, 0, 0.14);
        const fadeOut = Math.pow(Math.max(0, 1 - u), 1.4);

        posAttr.setXYZ(i, c.x, c.y, c.z);
        sizeAttr.setX(i, c.size * (0.75 + u * 0.45));
        alphaAttr.setX(i, c.peakOpacity * fadeIn * fadeOut);
        phaseAttr.setX(i, c.phase);
        tintAttr.setX(i, c.tint);
      }

      posAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      phaseAttr.needsUpdate = true;
      tintAttr.needsUpdate = true;
    }

    this.frostBreathActiveCount = liveCount;
  }

  private updateFrostBreath(
    dt: number,
    elapsed: number,
    windValue: number,
    aimNdcX: number,
    aimNdcY: number,
    enabled: boolean,
    isFrozen: boolean,
    combo: number,
  ): void {
    this.frostBreathActive = enabled;
    const tier = !enabled ? 0 : combo >= 5 ? 3 : combo >= 3 ? 2 : 1;
    this.frostBreathTier = tier;

    if (this.frostBreathMat) {
      this.frostBreathMat.uniforms.uAuroraBoost.value = this.currentAuroraStrength;
    }
    if (this.frostBreathCrystalMat) {
      this.frostBreathCrystalMat.uniforms.uTime.value = elapsed;
    }

    if (enabled) {
      this.throwPace = Math.max(0, this.throwPace - dt * 0.45);
      this.throwExhaleCooldown = Math.max(0, this.throwExhaleCooldown - dt);

      // Natural resting exhale cadence scales up as combo streak and throwing pace rise
      const baseInterval =
        tier === 3 ? 1.08 : tier === 2 ? (combo >= 4 ? 1.46 : 1.78) : 2.55;
      const paceSpeedup = 1 + Math.min(0.45, this.throwPace * 0.16);
      const effectiveInterval = baseInterval / paceSpeedup;

      this.breathCycleTimer -= dt;
      if (this.breathCycleTimer <= 0) {
        this.breathCycleTimer = effectiveInterval * (0.92 + Math.random() * 0.16);
        this.exhaleIsThrowBurst = false;
        this.exhaleStrength = 1.0;
        this.exhaleActiveRemaining = tier === 3 ? 0.56 : tier === 2 ? 0.58 : 0.62;
        this.frostBreathExhaleCount += 1;
      }

      if (this.exhaleActiveRemaining > 0) {
        this.exhaleActiveRemaining = Math.max(0, this.exhaleActiveRemaining - dt);
        const emitRate =
          tier === 3
            ? 23.0
            : tier === 2
              ? combo >= 4
                ? 15.0
                : 12.0
              : 7.2;
        const stormBoost = 1 + this.blizzardIntensity * 0.25;
        this.exhaleEmitAccum += dt * emitRate * stormBoost;

        while (this.exhaleEmitAccum >= 1.0) {
          this.exhaleEmitAccum -= 1.0;
          this.spawnFrostBreathPuff(combo, this.exhaleIsThrowBurst, this.exhaleStrength);

          // Spawn swirling frost micro-crystals at higher combos (x3-x4 light shimmer, x5+ dramatic swirls)
          const crystalChance = tier === 3 ? 0.68 : tier === 2 ? 0.34 : 0.06;
          if (Math.random() < crystalChance) {
            this.spawnFrostBreathCrystal(combo, this.exhaleIsThrowBurst);
          }
        }
      }
    } else {
      this.exhaleActiveRemaining = 0;
      this.exhaleEmitAccum = 0;
    }

    // Advance active vapor puffs & frost crystals in camera space
    const simDt = dt * (isFrozen ? 0.45 : 1.0) * (enabled ? 1.0 : 2.6);
    const drag = Math.exp(-simDt * 1.85);
    const windShearX = (windValue * 0.22 + this.blizzardIntensity * 0.12 * (windValue >= 0 ? 1 : -1));
    const aimLagX = (this.smoothAimX - aimNdcX) * 0.32;
    const aimLagY = (this.smoothAimY - aimNdcY) * 0.18;
    let anyActive = false;

    for (const p of this.frostBreathPuffs) {
      if (!p.active) continue;
      p.age += simDt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      anyActive = true;
      p.vx *= drag;
      p.vy *= drag;
      p.vz *= drag;
      p.vy += 0.045 * simDt; // Gentle warm-air buoyancy

      const swirlAngle = p.age * p.swirlFreq + p.swirlPhase;
      const swirlX = Math.cos(swirlAngle) * p.swirlRadius * p.swirlDir;
      const swirlY = Math.sin(swirlAngle) * p.swirlRadius * 0.36;

      p.x += (p.vx + windShearX + aimLagX + swirlX) * simDt;
      p.y += (p.vy + aimLagY + swirlY) * simDt;
      // Keep vapor plumes in the lower view band so the center aim reticle stays completely clear
      if (p.y > -0.105 && Math.abs(p.x) < 0.18) {
        p.y = -0.105;
        p.x += (p.x >= 0 ? 1 : -1) * 0.16 * simDt;
      }
      p.z += p.vz * simDt;
      p.angle += p.angVel * simDt;
    }

    for (const c of this.frostBreathCrystals) {
      if (!c.active) continue;
      c.age += simDt;
      if (c.age >= c.maxAge) {
        c.active = false;
        continue;
      }
      anyActive = true;
      c.vx *= drag;
      c.vy *= drag;
      c.vz *= drag;

      const swirl = c.age * c.swirlFreq + c.phase;
      const swirlAmp = tier === 3 ? 0.34 : 0.16;
      c.x += (c.vx + windShearX * 1.15 + aimLagX + Math.cos(swirl) * swirlAmp * c.swirlDir) * simDt;
      c.y += (c.vy + aimLagY + Math.sin(swirl) * swirlAmp * 0.42) * simDt;
      if (c.y > -0.095 && Math.abs(c.x) < 0.16) {
        c.y = -0.095;
      }
      c.z += c.vz * simDt;
    }

    if (anyActive || this.frostBreathActiveCount > 0) {
      this.syncFrostBreathBuffers();
    }

    this.frostBreathGroup.visible =
      !this.photoAuroraSaved && (enabled || this.frostBreathActiveCount > 0);
  }

  /**
   * Builds the adorable glowing 3D Baby Frost Spirit companion ("Pip") that hovers
   * near the upper-left edge of the player's first-person view without blocking aiming.
   */
  private buildFrostSpiritCompanion(): void {
    this.companionGroup = new THREE.Group();
    this.companionBodyGroup = new THREE.Group();
    this.companionGroup.add(this.companionBodyGroup);

    // Smooth translucent glacial-cyan core body (teardrop wisp) with balanced emissive so eyes pop crisply
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0xa6ecff,
      emissive: 0x1cb8f2,
      emissiveIntensity: 0.42,
      roughness: 0.16,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      sheen: 0.5,
      sheenColor: new THREE.Color(0xffffff),
    });
    this.companionCoreMat = coreMat;

    const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 16), coreMat);
    headSphere.scale.set(1.04, 0.96, 0.94);
    this.companionBodyGroup.add(headSphere);

    // Cute tapering wisp tail beneath the round frost-sprite body
    const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.105, 14), coreMat);
    tailCone.rotation.x = Math.PI;
    tailCone.position.set(0, -0.068, -0.008);
    this.companionBodyGroup.add(tailCone);

    // Soft glowing outer ethereal frost mantle aura
    const mantleMat = new THREE.MeshBasicMaterial({
      color: 0x5eeeff,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.companionMantleMat = mantleMat;
    const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.092, 14, 12), mantleMat);
    mantle.scale.set(1.06, 1.15, 0.96);
    mantle.position.y = -0.012;
    this.companionBodyGroup.add(mantle);

    // Expressive sparkling sapphire eyes + twin white catchlights
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x07142b,
      roughness: 0.08,
      metalness: 0.15,
    });
    const sparkleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyeGeo = new THREE.SphereGeometry(0.016, 10, 10);
    const sparkleGeo = new THREE.SphereGeometry(0.0056, 8, 8);

    const makeEye = (side: number): THREE.Mesh => {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.scale.set(0.95, 1.24, 0.68);
      eye.position.set(side * 0.025, 0.006, 0.059);
      const catchlight = new THREE.Mesh(sparkleGeo, sparkleMat);
      catchlight.position.set(-0.004, 0.005, 0.012);
      eye.add(catchlight);
      return eye;
    };
    this.companionEyeL = makeEye(-1);
    this.companionEyeR = makeEye(1);
    this.companionBodyGroup.add(this.companionEyeL, this.companionEyeR);

    // Rosy icy cheeks for extra charm
    const cheekMat = new THREE.MeshBasicMaterial({
      color: 0xff86bd,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const cheekGeo = new THREE.SphereGeometry(0.0125, 8, 8);
    const cheekL = new THREE.Mesh(cheekGeo, cheekMat);
    cheekL.scale.set(1.22, 0.72, 0.45);
    cheekL.position.set(-0.042, -0.01, 0.053);
    const cheekR = cheekL.clone();
    cheekR.position.x = 0.042;
    this.companionBodyGroup.add(cheekL, cheekR);

    // Tiny floating ice-crystal crown diamond bobbing above Pip's head
    const crownMat = new THREE.MeshStandardMaterial({
      color: 0xc8fbff,
      emissive: 0x38d8ff,
      emissiveIntensity: 0.95,
      roughness: 0.08,
    });
    this.companionCrownMat = crownMat;
    const crown = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.02, 0),
      crownMat,
    );
    crown.scale.set(0.85, 1.35, 0.85);
    crown.position.set(0, 0.095, 0.006);
    this.companionCrown = crown;
    this.companionBodyGroup.add(crown);

    // Translucent faceted crystalline frost wings pivoted at the sides
    const wingMat = new THREE.MeshPhysicalMaterial({
      color: 0x9ef4ff,
      emissive: 0x26c8f5,
      emissiveIntensity: 0.55,
      roughness: 0.1,
      metalness: 0.15,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.quadraticCurveTo(0.055, 0.052, 0.088, 0.015);
    wingShape.quadraticCurveTo(0.068, -0.036, 0, -0.022);
    wingShape.closePath();
    const wingGeo = new THREE.ShapeGeometry(wingShape);

    const wingL = new THREE.Group();
    wingL.position.set(-0.056, 0.006, -0.012);
    const wingLMesh = new THREE.Mesh(wingGeo, wingMat);
    wingLMesh.scale.x = -1;
    wingL.add(wingLMesh);
    this.companionWingL = wingL;
    this.companionBodyGroup.add(wingL);

    const wingR = new THREE.Group();
    wingR.position.set(0.056, 0.006, -0.012);
    const wingRMesh = new THREE.Mesh(wingGeo, wingMat);
    wingR.add(wingRMesh);
    this.companionWingR = wingR;
    this.companionBodyGroup.add(wingR);

    // Orbiting soft cyan/ice-blue crystal motes aura ring
    const auraRing = new THREE.Group();
    const moteGeo = new THREE.OctahedronGeometry(0.0095, 0);
    const moteMat = new THREE.MeshBasicMaterial({
      color: 0x8ef6ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.companionAuraMoteMat = moteMat;
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const mote = new THREE.Mesh(moteGeo, moteMat);
      mote.position.set(
        Math.cos(ang) * 0.115,
        Math.sin(ang * 2) * 0.028,
        Math.sin(ang) * 0.075,
      );
      auraRing.add(mote);
    }
    this.companionAuraRing = auraRing;
    this.companionGroup.add(auraRing);

    this.companionGroup.visible = false;
    this.camera.add(this.companionGroup);
  }

  setCompanionEnabled(enabled: boolean): void {
    this.companionEnabled = enabled;
    if (!enabled) {
      this.companionGroup.visible = false;
      this.companionCelebrateTimer = 0;
    }
  }

  setCompanionLevel(level: number): void {
    this.companionLevel = Math.max(1, Math.min(5, Math.floor(level)));
  }

  triggerCompanionLevelUp(level: number): void {
    this.setCompanionLevel(level);
    this.companionLevelFlash = 0.75;
    this.companionCelebrateTimer = 0.95;
    this.companionCelebrateKind = 'bonus';
    const worldPos = this.getCompanionWorldPosition();
    this.spawnCompanionAuraParticle(worldPos, true, 7);
  }

  triggerCompanionCelebrate(kind: 'toss' | 'bonus'): void {
    this.companionCelebrateTimer = 0.88;
    this.companionCelebrateKind = kind;
    const worldPos = this.getCompanionWorldPosition();
    this.spawnCompanionAuraParticle(worldPos, true, 5 + Math.min(3, this.companionLevel - 1));
  }

  getCompanionWorldPosition(): THREE.Vector3 {
    const pos = new THREE.Vector3();
    this.camera.updateMatrixWorld(true);
    this.companionGroup.getWorldPosition(pos);
    return pos;
  }

  getCompanionState(isPlaying: boolean, combo: number): 'hidden' | 'idle' | 'perked' | 'celebrate' {
    if (!this.companionEnabled || !isPlaying) return 'hidden';
    if (this.companionCelebrateTimer > 0) return 'celebrate';
    return combo >= 3 ? 'perked' : 'idle';
  }

  /** Spawns glowing, color-shifting aurora stardust particles along Pip's flight path */
  spawnCompanionAuraParticle(worldPos: THREE.Vector3, excited = false, count = 1): void {
    if (this.particles.length > 340) return;
    const basePhase = performance.now() * 0.0022;
    for (let i = 0; i < count; i++) {
      const startPhase = basePhase + i * 0.65 + Math.random() * 0.4;
      const col = this.sampleAuroraColor(startPhase, new THREE.Color()).multiplyScalar(1.32);
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: excited ? 0.94 : 0.84,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.particleGeoSpark, mat);
      mesh.position.set(
        worldPos.x + (Math.random() - 0.5) * 0.14,
        worldPos.y + (Math.random() - 0.5) * 0.12,
        worldPos.z + (Math.random() - 0.5) * 0.08,
      );
      const scale = excited ? 0.16 + Math.random() * 0.12 : 0.12 + Math.random() * 0.09;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * (excited ? 1.15 : 0.42),
          (excited ? 0.35 : 0.14) + Math.random() * (excited ? 0.72 : 0.28),
          (Math.random() - 0.5) * (excited ? 0.7 : 0.25) - 0.18,
        ),
        rotVel: new THREE.Vector3(6, 8, 5),
        age: 0,
        maxAge: excited ? 0.62 + Math.random() * 0.26 : 0.54 + Math.random() * 0.24,
        gravity: excited ? 0.55 : -0.16,
        baseScale: scale,
        auroraPhase: startPhase,
        auroraSpeed: 2.2 + Math.random() * 1.1,
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  private updateFrostSpiritCompanion(
    dt: number,
    elapsed: number,
    aimNdcX: number,
    aimNdcY: number,
    isPlaying: boolean,
    combo: number,
  ): void {
    const visible = this.companionEnabled && isPlaying && !this.photoAuroraSaved;
    this.companionGroup.visible = visible;
    if (!visible) return;

    const perked = combo >= 3;
    const celebrating = this.companionCelebrateTimer > 0;
    if (this.companionCelebrateTimer > 0) {
      this.companionCelebrateTimer = Math.max(0, this.companionCelebrateTimer - dt);
    }
    if (this.companionLevelFlash > 0) {
      this.companionLevelFlash = Math.max(0, this.companionLevelFlash - dt * 1.4);
    }

    const lvlTier = Math.max(0, this.companionLevel - 1); // 0..4
    const levelScale = 1.0 + lvlTier * 0.08;
    const energy = (celebrating ? 2.2 : perked ? 1.45 : 1.0) * (1 + lvlTier * 0.08);
    this.companionPhase += dt * (2.6 * energy);

    // Responsive framing: stays on the left flank clear of center aim & top-left HUD score card
    const isPortrait = this.camera.aspect < 1.1;
    const anchorX = isPortrait ? -0.25 : -0.56;
    const anchorY = isPortrait ? 0.14 : 0.08;
    const anchorZ = isPortrait ? -1.18 : -1.16;

    const bobX = Math.cos(this.companionPhase * 0.65) * 0.036;
    const bobY = Math.sin(this.companionPhase) * 0.044 + (perked ? 0.035 : 0);

    // Cute joyful hop + 360° celebratory twirl when tossing a snowball or granting +BONUS
    let celebHopY = 0;
    let celebSpinY = 0;
    let celebScale = 1.0;
    if (celebrating) {
      const p = 1 - Math.min(1, this.companionCelebrateTimer / 0.88);
      celebHopY = Math.sin(p * Math.PI) * 0.095;
      celebSpinY = p * Math.PI * 2.0 * (this.companionCelebrateKind === 'toss' ? 1 : -1);
      celebScale = 1.0 + Math.sin(p * Math.PI) * 0.2;
    }

    this.companionGroup.position.set(
      anchorX + this.smoothAimX * 0.065 + bobX,
      anchorY + this.smoothAimY * 0.04 + bobY + celebHopY,
      anchorZ,
    );

    // Gently face toward the player's aim target + playful banking tilt
    const lookYaw = 0.26 + aimNdcX * 0.22 + celebSpinY;
    const lookPitch = -aimNdcY * 0.14;
    this.companionBodyGroup.rotation.set(
      lookPitch,
      lookYaw,
      Math.sin(this.companionPhase * 0.7) * 0.1,
    );
    this.companionBodyGroup.scale.setScalar(levelScale * celebScale);

    // Fluttering crystalline frost wings
    const wingBeat = Math.sin(elapsed * (celebrating ? 26 : perked ? 17 : 10.5));
    if (this.companionWingL) {
      this.companionWingL.rotation.y = 0.28 + wingBeat * 0.42;
      this.companionWingL.rotation.z = 0.12 + wingBeat * 0.18;
    }
    if (this.companionWingR) {
      this.companionWingR.rotation.y = -0.28 - wingBeat * 0.42;
      this.companionWingR.rotation.z = -0.12 - wingBeat * 0.18;
    }

    // Floating crown diamond & orbiting cyan/aurora aura ring (scales & brightens with Pip's level)
    if (this.companionCrown) {
      this.companionCrown.position.y = 0.095 + Math.sin(elapsed * 5.2) * 0.01;
      this.companionCrown.rotation.y += dt * (celebrating ? 7.5 : 2.8 + lvlTier * 0.85);
      const crownBoost = 1 + lvlTier * 0.12 + this.companionLevelFlash * 0.35;
      this.companionCrown.scale.set(0.85 * crownBoost, 1.35 * crownBoost, 0.85 * crownBoost);
    }
    if (this.companionCrownMat) {
      const crownHex =
        this.companionLevel >= 5
          ? 0xffe46b
          : this.companionLevel >= 4
            ? 0x82ffdf
            : this.companionLevel >= 3
              ? 0x52ffea
              : 0x38d8ff;
      this.companionCrownMat.emissive.setHex(crownHex);
      this.companionCrownMat.emissiveIntensity =
        0.72 + lvlTier * 0.08 + this.companionLevelFlash * 0.25;
    }
    if (this.companionAuraRing) {
      this.companionAuraRing.scale.setScalar(1.0 + lvlTier * 0.09);
      this.companionAuraRing.rotation.y += dt * (celebrating ? 5.6 : perked ? 3.2 : 1.7 + lvlTier * 0.55);
      this.companionAuraRing.rotation.z = Math.sin(elapsed * 2.1) * (0.18 + lvlTier * 0.04);
    }
    if (this.companionAuraMoteMat) {
      this.companionAuraMoteMat.color.setHex(
        this.companionLevel >= 5
          ? 0xffe67a
          : this.companionLevel >= 3
            ? 0x7effe0
            : 0x8ef6ff,
      );
      this.companionAuraMoteMat.opacity = Math.min(0.88, 0.72 + lvlTier * 0.03 + this.companionLevelFlash * 0.08);
    }

    // Expressive periodic blink (or happy squint during celebration)
    this.companionBlinkTimer -= dt;
    let eyeScaleY = 1.24;
    if (celebrating) {
      eyeScaleY = 0.78; // Happy joyful ^ ^ squint
    } else if (this.companionBlinkTimer <= 0) {
      if (this.companionBlinkTimer > -0.13) {
        eyeScaleY = 0.14;
      } else {
        this.companionBlinkTimer = 2.4 + Math.random() * 2.6;
      }
    }
    if (this.companionEyeL && this.companionEyeR) {
      this.companionEyeL.scale.y = eyeScaleY;
      this.companionEyeR.scale.y = eyeScaleY;
    }

    // Brighten cyan/aurora glow smoothly when perked up or leveled up without blowing out facial features
    if (this.companionCoreMat && this.companionMantleMat) {
      const targetEmissive =
        (celebrating ? 0.62 : perked ? 0.52 : 0.42) +
        lvlTier * 0.035 +
        this.companionLevelFlash * 0.14;
      this.companionCoreMat.emissiveIntensity +=
        (targetEmissive - this.companionCoreMat.emissiveIntensity) * Math.min(1, dt * 8);
      this.companionCoreMat.emissive.setHex(
        celebrating
          ? 0x38e8ff
          : this.companionLevel >= 4
            ? 0x32f0e6
            : perked
              ? 0x26d4ff
              : 0x1cb8f2,
      );
      this.companionMantleMat.color.setHex(
        this.companionLevel >= 5 ? 0xffe680 : this.companionLevel >= 3 ? 0x6bffea : 0x5eeeff,
      );
      this.companionMantleMat.opacity =
        (celebrating ? 0.2 : perked ? 0.16 : 0.12) +
        lvlTier * 0.015 +
        this.companionLevelFlash * 0.06 +
        Math.sin(elapsed * 6.5) * 0.03;
    }

    // Emit continuous glowing color-shifting aurora stardust along Pip's flight path
    this.companionAuraEmitTimer -= dt;
    if (this.companionAuraEmitTimer <= 0) {
      const baseInterval = celebrating ? 0.036 : perked ? 0.055 : 0.075;
      this.companionAuraEmitTimer = Math.max(0.032, baseInterval * (1 - lvlTier * 0.08));
      this.spawnCompanionAuraParticle(
        this.getCompanionWorldPosition(),
        perked || celebrating || this.companionLevel >= 4,
        celebrating ? 2 : 1,
      );
    }
  }

  onAllModelsLoaded?: () => void;

  /** Injects a lightweight sunlit Fresnel rim-light accent so targets, snowman, and pines pop with 3D depth */
  private injectHeroRimShader(mat: THREE.MeshStandardMaterial, rimBoost = 1.0): void {
    mat.customProgramCacheKey = () => `hero-fresnel-rim-v1-${rimBoost.toFixed(2)}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uHeroRimDir = this.heroRimUniforms.uHeroRimDir;
      shader.uniforms.uHeroRimColor = this.heroRimUniforms.uHeroRimColor;
      shader.uniforms.uHeroRimStrength = this.heroRimUniforms.uHeroRimStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vHeroWorldPos;
          varying vec3 vHeroWorldNormal;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vHeroWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vHeroWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uHeroRimDir;
          uniform vec3 uHeroRimColor;
          uniform float uHeroRimStrength;
          varying vec3 vHeroWorldPos;
          varying vec3 vHeroWorldNormal;`,
        )
        .replace(
          '#include <dithering_fragment>',
          `{
            vec3 vDirH = normalize(cameraPosition - vHeroWorldPos);
            vec3 nWH = normalize(vHeroWorldNormal);
            float rimF = pow(max(1.0 - max(dot(nWH, vDirH), 0.0), 0.001), 2.85);
            float upMask = smoothstep(-0.35, 0.75, nWH.y);
            float backBias = 0.48 + 0.52 * smoothstep(-0.25, 0.85, dot(nWH, uHeroRimDir));
            gl_FragColor.rgb += uHeroRimColor * rimF * upMask * backBias * uHeroRimStrength * ${rimBoost.toFixed(2)};
          }
          #include <dithering_fragment>`,
        );
    };
  }

  private enhanceModelPBR(key: ModelKey, root: THREE.Group): void {
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        if (m.map) m.map.anisotropy = this.maxAniso;
        if (m.normalMap) m.normalMap.anisotropy = this.maxAniso;
        if (m.roughnessMap) m.roughnessMap.anisotropy = this.maxAniso;

        const lum = m.color.r * 0.299 + m.color.g * 0.587 + m.color.b * 0.114;
        const nameLower = `${mesh.name} ${m.name}`.toLowerCase();

        if (key === 'pine_tree') {
          m.envMapIntensity = 0.72;
          if (!m.normalMap) {
            if (nameLower.includes('snow') || lum > 0.72) {
              m.normalMap = this.snowSparkleNormalTex;
              m.normalScale.set(0.58, 0.58);
              m.roughness = Math.min(m.roughness, 0.58);
            } else {
              m.normalMap = this.woodTexNormal;
              m.normalScale.set(0.45, 0.45);
              m.roughness = Math.max(m.roughness, 0.76);
            }
          }
          // GPU vertex-shader wind sway + crisp sunlit bough rim lighting
          m.customProgramCacheKey = () => 'pine-wind-sway-rim-v2';
          m.onBeforeCompile = (shader) => {
            shader.uniforms.uWindTime = this.pineWindUniforms.uWindTime;
            shader.uniforms.uWindStrength = this.pineWindUniforms.uWindStrength;
            shader.uniforms.uWindDir = this.pineWindUniforms.uWindDir;
            shader.uniforms.uHeroRimColor = this.heroRimUniforms.uHeroRimColor;
            shader.uniforms.uHeroRimStrength = this.heroRimUniforms.uHeroRimStrength;
            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                `#include <common>
                uniform float uWindTime;
                uniform float uWindStrength;
                uniform float uWindDir;
                varying vec3 vPineWorldPos;
                varying vec3 vPineWorldNormal;`,
              )
              .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                {
                  float hMask = smoothstep(0.45, 4.5, transformed.y);
                  vec3 worldRoot = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
                  float treePhase = worldRoot.x * 0.41 + worldRoot.z * 0.29;
                  float gust = sin(uWindTime * 1.85 + treePhase + transformed.y * 0.65)
                             + 0.42 * sin(uWindTime * 3.4 + treePhase * 1.7 - transformed.y * 0.4);
                  float sway = (gust * 0.55 + uWindDir * 0.45) * uWindStrength * hMask * hMask;
                  transformed.x += sway;
                  transformed.z += sway * 0.32 * cos(uWindTime * 1.15 + treePhase);
                }`,
              )
              .replace(
                '#include <worldpos_vertex>',
                `#include <worldpos_vertex>
                vPineWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
                vPineWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
              );
            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                `#include <common>
                uniform vec3 uHeroRimColor;
                uniform float uHeroRimStrength;
                varying vec3 vPineWorldPos;
                varying vec3 vPineWorldNormal;`,
              )
              .replace(
                '#include <dithering_fragment>',
                `{
                  vec3 vDirP = normalize(cameraPosition - vPineWorldPos);
                  vec3 nWP = normalize(vPineWorldNormal);
                  float rimP = pow(max(1.0 - max(dot(nWP, vDirP), 0.0), 0.001), 3.1);
                  float upP = smoothstep(-0.2, 0.8, nWP.y);
                  gl_FragColor.rgb += uHeroRimColor * rimP * upP * uHeroRimStrength * 0.55;
                }
                #include <dithering_fragment>`,
              );
          };
        } else if (key === 'mountain_cabin') {
          m.envMapIntensity = 0.72;
          const hasEmissive = m.emissive.r + m.emissive.g + m.emissive.b > 0.15;
          if (nameLower.includes('window') || nameLower.includes('glow') || hasEmissive) {
            m.emissive.setHex(0xffb440);
            m.emissiveIntensity = 2.25;
            m.roughness = 0.16;
          } else if (!m.normalMap) {
            m.normalMap = lum > 0.72 ? this.snowSparkleNormalTex : this.woodTexNormal;
            m.normalScale.set(0.8, 0.8);
          }
        } else if (key === 'target_golden_bell') {
          if (m.color.r > 0.65 && m.color.g > 0.45 && m.color.b < 0.45) {
            m.metalness = 0.88;
            m.roughness = 0.14;
            m.envMapIntensity = 1.75;
            m.emissive.setHex(0xffb824);
            m.emissiveIntensity = 0.42;
          }
          this.injectHeroRimShader(m, 0.85);
        } else if (key === 'target_ice_ring') {
          m.roughness = 0.08;
          m.metalness = 0.16;
          m.envMapIntensity = 1.65;
          if (!m.normalMap) {
            m.normalMap = this.iceTexNormal;
            m.normalScale.set(0.85, 0.85);
          }
          if (m.emissiveIntensity < 0.4) {
            m.emissive.setHex(0x1cb8ff);
            m.emissiveIntensity = 0.42;
          }
          this.injectHeroRimShader(m, 1.05);
        } else if (key === 'target_snowman') {
          m.envMapIntensity = 0.82;
          if (lum > 0.75 && !m.normalMap) {
            m.normalMap = this.snowSparkleNormalTex;
            m.normalScale.set(0.62, 0.62);
            m.roughness = 0.62;
          }
          this.injectHeroRimShader(m, 1.0);
        } else if (key === 'target_bullseye') {
          m.envMapIntensity = 0.86;
          m.roughness = Math.min(m.roughness, 0.44);
          this.injectHeroRimShader(m, 0.95);
        }
      }
    });
  }

  private loadAllModels(): void {
    const loader = new GLTFLoader();
    const keys: ModelKey[] = [
      'pine_tree',
      'mountain_cabin',
      'target_bullseye',
      'target_snowman',
      'target_ice_ring',
      'target_golden_bell',
      'ice_pillar',
      'yeti_boss',
    ];
    let loadedCount = 0;

    for (const key of keys) {
      loader.load(
        `assets/models/${key}.glb`,
        (gltf) => {
          const root = gltf.scene;
          this.enhanceModelPBR(key, root);
          this.models.set(key, root);
          loadedCount += 1;
          if (key === 'pine_tree' || key === 'mountain_cabin') {
            this.populateScenicProps();
          }
          if (loadedCount === keys.length) {
            this.onAllModelsLoaded?.();
          }
        },
        undefined,
        () => {
          // Graceful fallback handled by cloneModel()
        },
      );
    }
  }

  private createWarmWindowGlowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      g.addColorStop(0, 'rgba(255, 232, 168, 0.95)');
      g.addColorStop(0.32, 'rgba(255, 180, 68, 0.58)');
      g.addColorStop(0.68, 'rgba(255, 134, 34, 0.16)');
      g.addColorStop(1, 'rgba(255, 110, 20, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private populateScenicProps(): void {
    if (this.propsPopulated) return;
    const pineProto = this.models.get('pine_tree');
    const cabinProto = this.models.get('mountain_cabin');
    if (!pineProto || !cabinProto) return;
    this.propsPopulated = true;

    // Scatter lush 3D snow-laden pine trees framing the left, right, and distant clearing
    // Leave the central sightline (-12..+12 x, -32..0 z) & alpine cabin sightline unobstructed!
    const treePlacements: Array<[number, number, number]> = [
      // Left forest flank
      [-12.5, -12, 1.35], [-16.2, -16, 1.55], [-14.0, -22, 1.45], [-19.5, -26, 1.75],
      [-16.8, -32, 1.6], [-23.0, -19, 1.85], [-26.0, -34, 2.0], [-12.0, -36, 1.5],
      [-21.0, -40, 1.9], [-8.5, -42, 1.65], [-29.0, -25, 2.1], [-18.0, -9, 1.3],
      // Right forest flank (keeps cozy alpine cabin at (14.5, -40.5) cleanly framed)
      [12.8, -13, 1.4], [16.5, -17, 1.6], [14.5, -24, 1.5], [20.5, -28, 1.8],
      [18.8, -34, 1.65], [24.0, -20, 1.9], [27.0, -35, 2.05], [19.4, -39.5, 1.65],
      [22.5, -42, 1.95], [9.2, -44, 1.55], [30.0, -26, 2.1], [18.5, -10, 1.35],
      // Distant tree line behind the clearing
      [-4.0, -44, 1.7], [3.5, -46, 1.75], [-14.5, -48, 1.95], [16.0, -49, 1.9],
      [-25.0, -48, 2.1], [26.0, -48, 2.15],
    ];

    treePlacements.forEach(([x, z, scale], idx) => {
      const tree = pineProto.clone(true);
      const gy = this.getGroundHeight(x, z);
      tree.position.set(x, gy - 0.12, z);
      tree.scale.setScalar(scale);
      tree.rotation.y = (idx * 1.37) % (Math.PI * 2);
      this.forestGroup.add(tree);

      // Crisp grounded contact shadow under each pine tree
      const shadow = this.createContactShadowDecal(3.4 * scale, 3.4 * scale, 0.36);
      shadow.position.set(x, gy + 0.05, z);
      this.forestGroup.add(shadow);
    });

    // Cozy warm-lit alpine cabin nestled on the far right ridge
    const cabin = cabinProto.clone(true);
    const cx = 14.5;
    const cz = -40.5;
    cabin.position.set(cx, this.getGroundHeight(cx, cz) - 0.1, cz);
    cabin.scale.setScalar(1.32);
    cabin.rotation.y = -0.35;
    this.cabinGroup.add(cabin);
    cabin.updateMatrixWorld(true);

    // Anchor chimney smoke emitter precisely to the cabin's stone chimney top
    // (Blender chimney center (1.2, 0.5, 3.65) h=1.6 -> glTF Y-up local top (1.2, 4.48, -0.5))
    this.chimneyOrigin.copy(cabin.localToWorld(new THREE.Vector3(1.2, 4.48, -0.5)));
    for (let i = 0; i < this.chimneySmokePuffs.length; i++) {
      this.resetChimneySmokePuff(this.chimneySmokePuffs[i], (i / this.chimneySmokePuffs.length) * 5.4);
    }

    // Soft additive warm window-light glow halos over the two front alpine cabin windows
    const glowTex = this.createWarmWindowGlowTexture();
    this.cabinWindowGlowMats = [];
    for (const wx of [-1.15, 1.15]) {
      const glowMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xffc052,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.cabinWindowGlowMats.push(glowMat);
      const sprite = new THREE.Sprite(glowMat);
      const worldWinPos = cabin.localToWorld(new THREE.Vector3(wx, 1.38, 1.72));
      sprite.position.copy(worldWinPos);
      sprite.scale.set(2.35, 2.35, 1);
      this.cabinGroup.add(sprite);
    }

    // Warm golden hearth glow around the cabin (flickers gently in updateAtmosphereAndFx)
    this.cabinWarmLight.intensity = 20;
  }

  /** Clones a loaded .glb model or builds a clean textured fallback if still loading */
  cloneModel(key: ModelKey): THREE.Group {
    const proto = this.models.get(key);
    if (proto) {
      return proto.clone(true);
    }

    const fallback = new THREE.Group();
    if (key === 'ice_pillar') {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.65, 2.4, 7),
        new THREE.MeshStandardMaterial({
          map: this.iceTexAlbedo,
          normalMap: this.iceTexNormal,
          color: 0x7de4ff,
          roughness: 0.2,
          metalness: 0.1,
        }),
      );
      m.position.y = 1.2;
      m.castShadow = true;
      fallback.add(m);
      return fallback;
    }

    const colorMap: Record<string, number> = {
      target_bullseye: 0xee3344,
      target_snowman: 0xf4f9ff,
      target_ice_ring: 0x56e4ff,
      target_golden_bell: 0xffd23f,
    };
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.7, 16, 12),
      new THREE.MeshStandardMaterial({
        color: colorMap[key] ?? 0xffffff,
        roughness: 0.4,
      }),
    );
    m.position.y = 1.1;
    m.castShadow = true;
    fallback.add(m);
    return fallback;
  }

  /** Creates a 3D crystalline frost armor ring around an armored target */
  createArmorHalo(radius: number): THREE.Mesh {
    const geo = new THREE.TorusGeometry(radius, 0.085, 10, 24);
    const mat = new THREE.MeshPhysicalMaterial({
      map: this.iceTexAlbedo,
      normalMap: this.iceTexNormal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: this.iceTexRough,
      color: 0x8ef2ff,
      emissive: 0x1cb4f2,
      emissiveIntensity: 0.72,
      roughness: 0.1,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.88,
    });
    const mesh = new THREE.Mesh(geo, mat);
    return mesh;
  }

  /** Creates a refractive, physical crystalline 3D ice barrier pillar with glowing glide base */
  createIceBarrierPillar(scale = 1.0): {
    group: THREE.Group;
    crystalMaterials: THREE.MeshStandardMaterial[];
    glowRing: THREE.Mesh;
  } {
    const group = this.cloneModel('ice_pillar');
    group.scale.setScalar(scale);

    const crystalMaterials: THREE.MeshStandardMaterial[] = [];
    const iceMat = new THREE.MeshPhysicalMaterial({
      map: this.iceTexAlbedo,
      normalMap: this.iceTexNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: this.iceTexRough,
      color: 0xa6f4ff,
      emissive: 0x1284d4,
      emissiveIntensity: 0.34,
      roughness: 0.08,
      metalness: 0.04,
      transmission: 0.62,
      thickness: 1.5,
      ior: 1.31,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      attenuationColor: new THREE.Color(0x32c4ff),
      attenuationDistance: 1.85,
      envMapIntensity: 1.45,
      transparent: true,
      opacity: 0.92,
    });
    crystalMaterials.push(iceMat);

    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.material = iceMat;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    // Glowing cyan glide ring around the base so the moving barrier reads crisply on snow
    const glowRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.065, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0x76f6ff,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glowRing.rotation.x = Math.PI * 0.5;
    glowRing.position.y = 0.14;
    group.add(glowRing);

    // Subtle frosted crystalline crown ring near the upper silhouette
    const crownRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.036, 6, 20),
      new THREE.MeshBasicMaterial({
        color: 0xc2fcff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    crownRing.rotation.x = Math.PI * 0.5;
    crownRing.position.y = 2.05;
    group.add(crownRing);

    // Grounded contact shadow beneath the moving ice barrier pillar
    const shadow = this.createContactShadowDecal(2.3, 2.3, 0.44);
    shadow.position.y = 0.08;
    group.add(shadow);

    return { group, crystalMaterials, glowRing };
  }

  /** Updates the equipped cosmetic snowball skin on both the viewmodel and future throws */
  setSnowballSkin(skin: SnowballSkinId): void {
    this.equippedSkin = skin;
    this.applyHeldSnowballSkin(0);
  }

  private applyHeldSnowballSkin(elapsed: number): void {
    const mat = this.heldSnowball.material as THREE.MeshStandardMaterial;
    if (this.equippedSkin === 'crystal_ice') {
      mat.map = this.iceTexAlbedo;
      mat.normalMap = this.iceTexNormal;
      mat.color.setHex(0x88f6ff);
      mat.emissive.setHex(0x16a8e8);
      mat.emissiveIntensity = 0.55;
      mat.roughness = 0.14;
      mat.metalness = 0.22;
    } else if (this.equippedSkin === 'golden_bell_core') {
      mat.map = this.snowTexAlbedo;
      mat.normalMap = this.snowTexNormal;
      mat.color.setHex(0xffe478);
      mat.emissive.setHex(0xd98000);
      mat.emissiveIntensity = 0.62;
      mat.roughness = 0.22;
      mat.metalness = 0.58;
    } else if (this.equippedSkin === 'aurora_prism') {
      mat.map = this.iceTexAlbedo;
      mat.normalMap = this.iceTexNormal;
      const hue = (0.42 + Math.sin(elapsed * 1.4) * 0.17 + 1) % 1;
      mat.color.setHSL(hue, 0.85, 0.72);
      mat.emissive.setHSL((hue + 0.12) % 1, 0.9, 0.45);
      mat.emissiveIntensity = 0.78;
      mat.roughness = 0.12;
      mat.metalness = 0.35;
    } else {
      mat.map = this.snowTexAlbedo;
      mat.normalMap = this.snowTexNormal;
      mat.color.setHex(0xffffff);
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0;
      mat.roughness = 0.62;
      mat.metalness = 0.0;
    }
  }

  isAuroraActive(): boolean {
    return this.currentAuroraStrength >= 0.45;
  }

  isAuroraNightMode(): boolean {
    return this.currentNightBlend >= 0.65 && this.currentAuroraStrength >= 0.7;
  }

  /** Creates a glowing 3D snowball mesh that reflects equipped cosmetic skin, combo, & power-ups */
  createSnowballMesh(
    powerUp: PowerUpKind | null,
    combo = 1,
    frostActive = false,
  ): THREE.Mesh {
    const isHighCombo = combo >= 3;
    const radius = powerUp === 'explosive_ice' ? 0.25 : isHighCombo ? 0.215 : 0.19;
    const detail = this.equippedSkin === 'crystal_ice' || this.equippedSkin === 'aurora_prism' ? 1 : 2;
    const geo = new THREE.IcosahedronGeometry(radius, detail);

    let colorHex = 0xffffff;
    let emissiveHex = 0x18304a;
    let emissiveIntensity = 0.14;
    let roughness = isHighCombo || powerUp ? 0.28 : 0.48;
    let metalness = 0.04;
    let useIceTex = false;

    // Base appearance from equipped cosmetic skin
    if (this.equippedSkin === 'crystal_ice') {
      colorHex = 0x8ef6ff;
      emissiveHex = 0x1cc8ff;
      emissiveIntensity = 0.78;
      roughness = 0.12;
      metalness = 0.24;
      useIceTex = true;
    } else if (this.equippedSkin === 'golden_bell_core') {
      colorHex = 0xffe67a;
      emissiveHex = 0xe89610;
      emissiveIntensity = 0.85;
      roughness = 0.2;
      metalness = 0.64;
    } else if (this.equippedSkin === 'aurora_prism') {
      colorHex = 0x62ffcf;
      emissiveHex = 0x7b4dff;
      emissiveIntensity = 1.05;
      roughness = 0.1;
      metalness = 0.36;
      useIceTex = true;
    }

    // Power-up or high-combo energy overlays (calibrated to catch selective bloom)
    if (powerUp === 'explosive_ice') {
      colorHex = 0x9cf6ff;
      emissiveHex = 0x22d8ff;
      emissiveIntensity = 1.32;
    } else if (powerUp === 'multi_split') {
      colorHex = 0xbaffde;
      emissiveHex = 0x22f49c;
      emissiveIntensity = 1.24;
    } else if (frostActive) {
      colorHex = 0xd8fcff;
      emissiveHex = 0x52e8ff;
      emissiveIntensity = 1.18;
    } else if (combo >= 5 && this.equippedSkin === 'classic_frost') {
      colorHex = 0xfff3c4;
      emissiveHex = 0xffbb22;
      emissiveIntensity = 1.35;
    } else if (combo === 4 && this.equippedSkin === 'classic_frost') {
      colorHex = 0xe8dcff;
      emissiveHex = 0x8b66ff;
      emissiveIntensity = 1.15;
    } else if (combo === 3 && this.equippedSkin === 'classic_frost') {
      colorHex = 0xc8f8ff;
      emissiveHex = 0x36ddff;
      emissiveIntensity = 0.98;
    } else if (combo >= 3) {
      emissiveIntensity = Math.min(1.45, emissiveIntensity + 0.3);
    }

    const mat = new THREE.MeshPhysicalMaterial({
      map: useIceTex ? this.iceTexAlbedo : this.snowTexAlbedo,
      normalMap: useIceTex ? this.iceTexNormal : this.snowTexNormal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: useIceTex ? this.iceTexRough : this.snowTexRough,
      color: colorHex,
      emissive: emissiveHex,
      emissiveIntensity,
      roughness,
      metalness,
      clearcoat: useIceTex ? 0.9 : 0.22,
      clearcoatRoughness: useIceTex ? 0.1 : 0.36,
      sheen: useIceTex ? 0.0 : 0.25,
      sheenColor: new THREE.Color(0xdcf6ff),
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
  }

  /** Creates a shimmering golden halo ring for fast-moving Golden Bells (selective bloom glow) */
  createGoldenBellAura(): THREE.Group {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.045, 10, 32),
      new THREE.MeshStandardMaterial({
        color: 0xffe478,
        emissive: 0xffc832,
        emissiveIntensity: 1.55,
        roughness: 0.2,
        metalness: 0.6,
        transparent: true,
        opacity: 0.82,
      }),
    );
    group.add(ring);

    const sparkGeo = new THREE.OctahedronGeometry(0.095, 0);
    const sparkMat = new THREE.MeshStandardMaterial({
      color: 0xfff8cc,
      emissive: 0xffdc55,
      emissiveIntensity: 1.75,
      roughness: 0.15,
    });
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const s = new THREE.Mesh(sparkGeo, sparkMat);
      s.position.set(Math.cos(ang) * 0.92, Math.sin(ang) * 0.92, 0);
      group.add(s);
    }
    return group;
  }

  /** Creates a floating 3D Power-Up Orb (Explosive Ice, Multi-Split, or rare Frost Clock) */
  createPowerUpOrbMesh(kind: PowerUpKind): THREE.Group {
    const group = new THREE.Group();

    if (kind === 'frost_clock') {
      // Distinct icy crystalline Frost Clock orb with glowing clock face, hands, and rotating aura
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.09, 10, 28),
        new THREE.MeshStandardMaterial({
          map: this.iceTexAlbedo,
          normalMap: this.iceTexNormal,
          color: 0x9ef8ff,
          emissive: 0x26d8ff,
          emissiveIntensity: 1.25,
          roughness: 0.1,
          metalness: 0.35,
        }),
      );
      group.add(rim);

      // Luminous crystalline clock face disc
      const dial = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56, 0.56, 0.12, 24),
        new THREE.MeshStandardMaterial({
          color: 0xd6fcff,
          emissive: 0x18a8e8,
          emissiveIntensity: 0.72,
          roughness: 0.15,
          metalness: 0.2,
          transparent: true,
          opacity: 0.9,
        }),
      );
      dial.rotation.x = Math.PI * 0.5;
      group.add(dial);

      // Glowing 12-hour crystalline tick markers (4 cardinal + 8 minor)
      const tickMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const isCardinal = i % 3 === 0;
        const tick = new THREE.Mesh(
          new THREE.BoxGeometry(isCardinal ? 0.055 : 0.032, isCardinal ? 0.13 : 0.07, 0.16),
          tickMat,
        );
        tick.position.set(Math.sin(ang) * 0.44, Math.cos(ang) * 0.44, 0);
        tick.rotation.z = -ang;
        group.add(tick);
      }

      // Crisp glowing clock hands (minute & hour)
      const handMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const minuteHand = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.36, 0.18), handMat);
      minuteHand.position.set(0.0, 0.14, 0.01);
      group.add(minuteHand);

      const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.24, 0.18), handMat);
      hourHand.position.set(0.08, -0.04, 0.01);
      hourHand.rotation.z = -Math.PI * 0.65;
      group.add(hourHand);

      // Center frost gem hub
      const hub = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.1, 0),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      group.add(hub);

      // Outer rotating holographic ice aura ring + 4 orbiting frost diamonds
      const auraGroup = new THREE.Group();
      auraGroup.name = 'frostClockAura';
      const outerRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.92, 0.038, 8, 32),
        new THREE.MeshBasicMaterial({
          color: 0x7ef6ff,
          transparent: true,
          opacity: 0.78,
        }),
      );
      auraGroup.add(outerRing);

      const crystalGeo = new THREE.OctahedronGeometry(0.13, 0);
      const crystalMat = new THREE.MeshStandardMaterial({
        color: 0xc8fbff,
        emissive: 0x3ce8ff,
        emissiveIntensity: 1.35,
        roughness: 0.08,
      });
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2;
        const c = new THREE.Mesh(crystalGeo, crystalMat);
        c.position.set(Math.cos(ang) * 0.92, Math.sin(ang) * 0.92, 0);
        auraGroup.add(c);
      }
      group.add(auraGroup);
      return group;
    }

    if (kind === 'ice_shield') {
      // Glowing crystalline Ice Shield power-up orb for Endless Avalanche
      const shieldShape = new THREE.Shape();
      shieldShape.moveTo(0, 0.62);
      shieldShape.lineTo(0.46, 0.36);
      shieldShape.lineTo(0.4, -0.14);
      shieldShape.lineTo(0, -0.64);
      shieldShape.lineTo(-0.4, -0.14);
      shieldShape.lineTo(-0.46, 0.36);
      shieldShape.closePath();

      const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.05,
        bevelSize: 0.04,
        bevelSegments: 2,
      });
      shieldGeo.center();

      const shieldCore = new THREE.Mesh(
        shieldGeo,
        new THREE.MeshStandardMaterial({
          map: this.iceTexAlbedo,
          normalMap: this.iceTexNormal,
          color: 0xaef8ff,
          emissive: 0x24d4ff,
          emissiveIntensity: 1.35,
          roughness: 0.08,
          metalness: 0.35,
        }),
      );
      group.add(shieldCore);

      // Translucent faceted crystalline barrier bubble around the emblem
      const bubble = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.76, 1),
        new THREE.MeshBasicMaterial({
          color: 0x7ef6ff,
          transparent: true,
          opacity: 0.24,
          wireframe: true,
        }),
      );
      bubble.name = 'iceShieldBubble';
      group.add(bubble);

      // Rotating outer holographic shield ring + 6 orbiting ice crystals
      const auraGroup = new THREE.Group();
      auraGroup.name = 'iceShieldAura';
      const outerRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.042, 8, 32),
        new THREE.MeshBasicMaterial({
          color: 0x9cfaff,
          transparent: true,
          opacity: 0.85,
        }),
      );
      auraGroup.add(outerRing);

      const prismGeo = new THREE.OctahedronGeometry(0.12, 0);
      const prismMat = new THREE.MeshStandardMaterial({
        color: 0xd8feff,
        emissive: 0x3ae8ff,
        emissiveIntensity: 1.45,
        roughness: 0.08,
      });
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const p = new THREE.Mesh(prismGeo, prismMat);
        p.position.set(Math.cos(ang) * 0.95, Math.sin(ang) * 0.95, 0);
        auraGroup.add(p);
      }
      group.add(auraGroup);
      return group;
    }

    const isExplosive = kind === 'explosive_ice';
    const coreColor = isExplosive ? 0x38e8ff : 0x5effb0;

    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 1),
      new THREE.MeshStandardMaterial({
        color: coreColor,
        emissive: coreColor,
        emissiveIntensity: 1.15,
        roughness: 0.12,
        metalness: 0.25,
      }),
    );
    group.add(core);

    const shell = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.055, 8, 24),
      new THREE.MeshBasicMaterial({
        color: isExplosive ? 0xccf8ff : 0xc8ffe6,
        transparent: true,
        opacity: 0.85,
      }),
    );
    group.add(shell);

    if (!isExplosive) {
      // 3 orbiting mini snowballs for Multi-Split visual clarity
      const miniGeo = new THREE.SphereGeometry(0.14, 10, 8);
      const miniMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x44ffaa,
        emissiveIntensity: 0.6,
      });
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2;
        const orb = new THREE.Mesh(miniGeo, miniMat);
        orb.position.set(Math.cos(ang) * 0.72, Math.sin(ang) * 0.72, 0);
        group.add(orb);
      }
    }

    return group;
  }

  /** Lightweight golden shimmer trail particle behind fast-moving Golden Bells */
  spawnGoldenTrailParticle(pos: THREE.Vector3): void {
    if (this.particles.length > 260) return;
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffe46b,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.particleGeoSpark, mat);
    mesh.position.set(
      pos.x + (Math.random() - 0.5) * 0.35,
      pos.y + (Math.random() - 0.5) * 0.35,
      pos.z + (Math.random() - 0.5) * 0.2,
    );
    const scale = 0.55 + Math.random() * 0.55;
    mesh.scale.setScalar(scale);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 1.1,
        0.5 + Math.random() * 1.0,
        (Math.random() - 0.5) * 0.8,
      ),
      rotVel: new THREE.Vector3(4, 6, 3),
      age: 0,
      maxAge: 0.36 + Math.random() * 0.18,
      gravity: 2.2,
      baseScale: scale,
    });
  }

  /**
   * Emits sparkling, color-shifting aurora stardust trail particles behind flying snowballs
   * (shifting through emerald, cyan, violet, and magenta with additive/emissive blending).
   * Scales density, scale, and lifetime with combo streak (x3+) and active power-ups.
   */
  spawnSnowballTrailParticle(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    combo: number,
    powerUp: PowerUpKind | null,
    frostActive: boolean,
  ): void {
    if (this.particles.length > 340) return;

    const isHighCombo = combo >= 3;
    const basePhase = performance.now() * 0.0032 + pos.x * 0.35 - pos.z * 0.14;
    let baseScale = 0.72;
    let opacity = 0.88;
    let maxAge = 0.38;
    let count = 2;
    let forceShard = false;

    if (this.equippedSkin === 'crystal_ice') {
      baseScale = 0.86;
      opacity = 0.92;
      maxAge = 0.42;
      forceShard = true;
    } else if (this.equippedSkin === 'golden_bell_core') {
      baseScale = 0.9;
      opacity = 0.94;
      maxAge = 0.44;
    } else if (this.equippedSkin === 'aurora_prism') {
      baseScale = 1.02;
      opacity = 0.98;
      maxAge = 0.48;
      count = 3;
    }

    if (powerUp === 'explosive_ice' || powerUp === 'multi_split' || frostActive) {
      baseScale = Math.max(baseScale, 0.98);
      opacity = 0.96;
      maxAge = Math.max(maxAge, 0.45);
      count = Math.max(count, 2);
    } else if (combo >= 5) {
      baseScale = Math.max(baseScale, 1.15);
      opacity = 0.98;
      maxAge = 0.5;
      count = 3;
    } else if (isHighCombo) {
      baseScale = Math.max(baseScale, 0.94);
      opacity = 0.94;
      maxAge = 0.44;
      count = 2;
    }

    for (let i = 0; i < count; i++) {
      const startPhase = basePhase + i * 0.85 + Math.random() * 0.35;
      const col = this.sampleAuroraColor(startPhase, new THREE.Color()).multiplyScalar(1.38);
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const geo = forceShard && i === 0 ? this.particleGeoShard : this.particleGeoSpark;
      const mesh = new THREE.Mesh(geo, mat);
      const jitter = isHighCombo || powerUp !== null ? 0.2 : 0.14;
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * jitter,
        pos.y + (Math.random() - 0.5) * jitter,
        pos.z + (Math.random() - 0.5) * jitter,
      );
      const scale = baseScale * (0.72 + Math.random() * 0.5);
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);

      const drift = new THREE.Vector3(
        -vel.x * 0.035 + (Math.random() - 0.5) * 1.15,
        -vel.y * 0.025 + (Math.random() - 0.3) * 1.05,
        -vel.z * 0.035 + (Math.random() - 0.5) * 0.65,
      );

      this.particles.push({
        mesh,
        vel: drift,
        rotVel: new THREE.Vector3(6, 8, 5),
        age: 0,
        maxAge: maxAge * (0.85 + Math.random() * 0.32),
        gravity: 0.45,
        baseScale: scale,
        auroraPhase: startPhase,
        auroraSpeed: 2.6 + Math.random() * 1.4,
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  /** Spawns 3D particle burst (snow splat, ice shards, frost clock crystals, or golden sparkles) */
  spawnBurst(
    pos: THREE.Vector3,
    kind: 'snow' | 'ice' | 'gold' | 'explosive' | 'frost_clock',
    count = 16,
  ): void {
    const geo =
      kind === 'ice' || kind === 'explosive' || kind === 'frost_clock'
        ? this.particleGeoShard
        : kind === 'gold'
          ? this.particleGeoSpark
          : this.particleGeoSnow;

    const colorHex =
      kind === 'gold'
        ? 0xffdc55
        : kind === 'frost_clock'
          ? 0xa8faff
          : kind === 'ice'
            ? 0x76eeff
            : kind === 'explosive'
              ? 0x3ce8ff
              : 0xf4fbff;

    const emissiveHex =
      kind === 'gold'
        ? 0xffaa11
        : kind === 'frost_clock'
          ? 0x38e8ff
          : kind === 'snow'
            ? 0x000000
            : 0x22bbff;

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: emissiveHex,
        emissiveIntensity: kind === 'snow' ? 0 : kind === 'frost_clock' ? 1.1 : 0.85,
        roughness: kind === 'snow' ? 0.75 : 0.18,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      const scale =
        (0.7 + Math.random() * 1.1) *
        (kind === 'explosive' || kind === 'frost_clock' ? 1.4 : kind === 'gold' ? 1.25 : 1.0);
      mesh.scale.setScalar(scale);

      const speed =
        (kind === 'explosive' ? 11.5 : kind === 'gold' ? 8.4 : kind === 'frost_clock' ? 9.2 : 6.2) *
        (0.5 + Math.random() * 0.9);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.75;
      const vel = new THREE.Vector3(
        Math.cos(theta) * Math.sin(phi) * speed,
        Math.cos(phi) * speed * 0.9 + (kind === 'gold' ? 3.2 : 2.2),
        Math.sin(theta) * Math.sin(phi) * speed,
      );
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
      );

      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel,
        rotVel,
        age: 0,
        maxAge: kind === 'gold' ? 0.55 + Math.random() * 0.45 : 0.45 + Math.random() * 0.4,
        gravity: kind === 'gold' ? 5.8 : kind === 'frost_clock' ? 4.5 : 14.0,
        baseScale: scale,
      });
    }
  }

  /** Spawns a gorgeous multi-layered 3D ice-shatter crystal burst when Frost Clock activates */
  spawnFrostClockShatter(pos: THREE.Vector3): void {
    // 1. Jagged crystalline ice prism shards bursting radially outward
    const shardColors = [0xd8feff, 0x8ef6ff, 0x56e4ff, 0xffffff];
    for (let i = 0; i < 26; i++) {
      const colHex = shardColors[i % shardColors.length];
      const mat = new THREE.MeshStandardMaterial({
        color: colHex,
        emissive: 0x3ce8ff,
        emissiveIntensity: 1.15 + (i % 3) * 0.25,
        roughness: 0.08,
        metalness: 0.3,
        transparent: true,
        opacity: 0.96,
      });
      const geo = i % 2 === 0 ? this.particleGeoCrystalPrism : this.particleGeoShard;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.45,
        pos.y + (Math.random() - 0.5) * 0.45,
        pos.z + (Math.random() - 0.5) * 0.35,
      );
      const scale = 0.85 + Math.random() * 1.15;
      mesh.scale.set(scale * (0.7 + Math.random() * 0.5), scale * (1.0 + Math.random() * 0.8), scale * 0.7);
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);

      const speed = 6.5 + Math.random() * 9.5;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const vel = new THREE.Vector3(
        Math.cos(theta) * Math.sin(phi) * speed,
        Math.cos(phi) * speed * 0.85 + 2.4,
        Math.sin(theta) * Math.sin(phi) * speed,
      );
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18,
      );

      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel,
        rotVel,
        age: 0,
        maxAge: 0.72 + Math.random() * 0.45,
        gravity: 5.2,
        baseScale: scale,
      });
    }

    // 2. Shimmering diamond frost dust suspended in low gravity
    for (let i = 0; i < 22; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffffff : 0x9cf8ff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.particleGeoSpark, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.7,
        pos.y + (Math.random() - 0.5) * 0.7,
        pos.z + (Math.random() - 0.5) * 0.5,
      );
      const scale = 0.6 + Math.random() * 0.95;
      mesh.scale.setScalar(scale);

      const speed = 2.2 + Math.random() * 5.2;
      const theta = Math.random() * Math.PI * 2;
      const vel = new THREE.Vector3(
        Math.cos(theta) * speed,
        (Math.random() - 0.25) * speed + 1.2,
        Math.sin(theta) * speed,
      );

      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel,
        rotVel: new THREE.Vector3(6, 9, 5),
        age: 0,
        maxAge: 0.85 + Math.random() * 0.55,
        gravity: 1.1,
        baseScale: scale,
      });
    }

    // 3. Dual crystalline shockwave rings (bright inner flash + wide icy halo)
    this.spawnShockwave(pos, 5.4, 0xffffff);
    this.spawnShockwave(pos, 8.6, 0x76f4ff);
  }

  /**
   * Spawns dazzling high-speed 3D frost-shatter crystal shards, diamond sparkle glints,
   * and twin crystalline freeze rings when a fast/long-range/high-combo snowball impacts.
   */
  spawnFrostShatterBurst(
    pos: THREE.Vector3,
    impactVel?: THREE.Vector3,
    intensity = 1.0,
  ): void {
    const clampedIntensity = THREE.MathUtils.clamp(intensity, 0.7, 1.5);
    // Respect particle budget for smooth 60fps desktop & mobile performance
    const room = Math.max(0, 340 - this.particles.length);
    if (room < 6) {
      this.spawnShockwave(pos, 2.8 * clampedIntensity, 0x9cf8ff);
      return;
    }

    // Compute subtle bounce spray direction away from incoming snowball velocity
    const backDir = impactVel && impactVel.lengthSq() > 0.01
      ? impactVel.clone().normalize().multiplyScalar(-0.45)
      : new THREE.Vector3(0, 0.25, 0.45);

    const shardCount = Math.min(Math.round(14 * clampedIntensity), Math.floor(room * 0.58));
    const sparkCount = Math.min(Math.round(12 * clampedIntensity), Math.max(0, room - shardCount));
    const prismColors = [0xf2ffff, 0xa8fbff, 0x56e8ff, 0xd4f7ff, 0x7ce6ff];

    // 1. Faceted glowing ice crystal prisms & octahedral shards
    for (let i = 0; i < shardCount; i++) {
      const colHex = prismColors[i % prismColors.length];
      const mat = new THREE.MeshStandardMaterial({
        color: colHex,
        emissive: i % 3 === 0 ? 0x6ef6ff : 0x26c8ff,
        emissiveIntensity: 1.05 + (i % 3) * 0.3,
        roughness: 0.07,
        metalness: 0.35,
        transparent: true,
        opacity: 0.96,
      });
      const geo = i % 2 === 0 ? this.particleGeoCrystalPrism : this.particleGeoShard;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.35,
        pos.y + (Math.random() - 0.5) * 0.35,
        pos.z + (Math.random() - 0.5) * 0.28,
      );
      const baseScale = (0.72 + Math.random() * 0.92) * (0.85 + clampedIntensity * 0.22);
      mesh.scale.set(
        baseScale * (0.65 + Math.random() * 0.45),
        baseScale * (1.05 + Math.random() * 0.75),
        baseScale * 0.68,
      );
      mesh.rotation.set(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
      );

      const speed = (6.2 + Math.random() * 8.5) * clampedIntensity;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.85;
      const vel = new THREE.Vector3(
        (Math.cos(theta) * Math.sin(phi) + backDir.x) * speed,
        Math.abs(Math.cos(phi)) * speed * 0.75 + 2.2,
        (Math.sin(theta) * Math.sin(phi) + backDir.z) * speed,
      );
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 20,
      );

      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel,
        rotVel,
        age: 0,
        maxAge: 0.52 + Math.random() * 0.38,
        gravity: 8.6,
        baseScale,
      });
    }

    // 2. Dazzling additive diamond frost sparkle glints floating outward
    for (let i = 0; i < sparkCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffffff : 0x9ef8ff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.particleGeoSpark, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.5,
        pos.y + (Math.random() - 0.5) * 0.5,
        pos.z + (Math.random() - 0.5) * 0.35,
      );
      const scale = (0.55 + Math.random() * 0.85) * (0.9 + clampedIntensity * 0.18);
      mesh.scale.setScalar(scale);

      const speed = (2.8 + Math.random() * 5.2) * clampedIntensity;
      const theta = Math.random() * Math.PI * 2;
      const vel = new THREE.Vector3(
        Math.cos(theta) * speed + backDir.x * 2.5,
        (Math.random() - 0.15) * speed + 1.4,
        Math.sin(theta) * speed + backDir.z * 2.5,
      );

      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel,
        rotVel: new THREE.Vector3(8, 11, 6),
        age: 0,
        maxAge: 0.58 + Math.random() * 0.42,
        gravity: 1.6,
        baseScale: scale,
      });
    }

    // 3. Crisp dual crystalline freeze rings (bright flash + icy halo)
    this.spawnShockwave(pos, 2.3 * clampedIntensity, 0xffffff);
    this.spawnShockwave(pos, 4.1 * clampedIntensity, 0x76f4ff);
  }

  /** Spawns an expanding 3D shockwave ring for Explosive Ice, Frost Clock, or Golden Bell hits */
  spawnShockwave(pos: THREE.Vector3, maxRadius = 6.2, colorHex = 0x7ef4ff): void {
    const geo = new THREE.RingGeometry(0.78, 1.0, 32);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.lookAt(this.camera.position);
    this.scene.add(mesh);
    this.shockwaves.push({
      mesh,
      age: 0,
      maxAge: 0.44,
      maxRadius,
    });
  }

  triggerRecoil(strength = 1.0): void {
    this.recoilAmount = Math.min(1.4, this.recoilAmount + strength);
    this.throwAnimTime = 0.0;
    this.throwAnimStrength = THREE.MathUtils.clamp(strength, 0.55, 1.35);
  }

  /** Triggers crisp, punchy trauma-based screen shake (0..1 scale) without hurting aim */
  triggerShake(intensity: number): void {
    const clamped = Math.max(0, Math.min(1.0, intensity));
    // Boost trauma smoothly, capping at 1.0 so rapid hits stay crisp and readable
    this.shakeTrauma = Math.min(1.0, Math.max(this.shakeTrauma, clamped) + clamped * 0.18);
    this.shakeDir = -this.shakeDir;
  }

  /**
   * Triggers responsive, directional camera shake and trauma feedback scaled by proximity
   * to the player's camera viewpoint. Close impacts feel heavy and punchy while distant
   * impacts deliver a subtle rumble, decaying smoothly. Returns the proximity-scaled intensity.
   */
  triggerDirectionalImpactShake(
    worldPos: THREE.Vector3,
    baseIntensity: number,
    maxRange = 30,
  ): number {
    const dx = worldPos.x - this.cameraBasePos.x;
    const dy = worldPos.y - this.cameraBasePos.y;
    const dz = worldPos.z - this.cameraBasePos.z;
    const dist = Math.hypot(dx, dy, dz);

    // Smooth proximity curve: close impacts (< 6m) hit at full power, distant impacts rumble subtly
    const rawProx = THREE.MathUtils.clamp(1 - Math.max(0, dist - 2.0) / Math.max(4, maxRange), 0, 1);
    const proxCurve = Math.pow(rawProx, 1.3);
    const effective = THREE.MathUtils.clamp(baseIntensity * (0.14 + 0.86 * proxCurve), 0.08, 1.0);

    // Add trauma smoothly without jarring resets
    this.shakeTrauma = Math.min(1.0, Math.max(this.shakeTrauma, effective) + effective * 0.22);

    // Directional impulse away from the impact side so left/right/below hits feel physical
    const horizLen = Math.max(0.5, Math.hypot(dx, dz));
    const sideNorm = THREE.MathUtils.clamp(dx / horizLen, -1, 1);
    const upNorm = THREE.MathUtils.clamp(dy / Math.max(2.0, dist), -1, 1);

    const punch = effective * effective;
    this.shakeBiasX = sideNorm;
    this.shakeBiasY = upNorm;
    this.shakeDir = sideNorm >= 0 ? 1 : -1;

    // Immediate directional jolt that smoothly springs/decays back to zero
    this.shakeKickPos.x = THREE.MathUtils.clamp(
      this.shakeKickPos.x - sideNorm * punch * 0.18,
      -0.28,
      0.28,
    );
    this.shakeKickPos.y = THREE.MathUtils.clamp(
      this.shakeKickPos.y + (upNorm < 0 ? 0.16 : -0.11) * punch,
      -0.22,
      0.24,
    );
    this.shakeKickPos.z = THREE.MathUtils.clamp(
      this.shakeKickPos.z + punch * 0.22,
      -0.12,
      0.32,
    );
    this.shakeKickRoll = THREE.MathUtils.clamp(
      this.shakeKickRoll - sideNorm * punch * 0.048,
      -0.065,
      0.065,
    );
    this.shakeKickPitch = THREE.MathUtils.clamp(
      this.shakeKickPitch + (upNorm < 0 ? 0.032 : -0.022) * punch,
      -0.045,
      0.045,
    );
    this.shakeKickYaw = THREE.MathUtils.clamp(
      this.shakeKickYaw - sideNorm * punch * 0.024,
      -0.04,
      0.04,
    );

    if (this.isCoarsePointer && effective >= 0.45) {
      try {
        navigator.vibrate?.(Math.round(14 + effective * 26));
      } catch {
        // Ignore on unsupported devices
      }
    }

    return effective;
  }

  getShakeTrauma(): number {
    return this.shakeTrauma;
  }

  applyZoneAtmosphere(zone: ZoneTheme, level = 1, isEndless = false): void {
    this.endlessNightActive = isEndless || zone.id === 'aurora_night';
    this.skyMat.uniforms.uTopColor.value.setHex(zone.skyTop);
    this.skyMat.uniforms.uHorizonColor.value.setHex(zone.skyHorizon);
    this.skyMat.uniforms.uBottomColor.value.setHex(zone.skyBottom);

    // Endless Avalanche unveils full Aurora Borealis Night Mode; Lv 20+ also transitions into Aurora Night
    const isLateGame = level >= 20;
    const lateRamp = isLateGame ? Math.min(1, 0.72 + ((level - 20) / 30) * 0.28) : 0;
    this.baseAuroraStrength = this.endlessNightActive
      ? 1.0
      : isLateGame
        ? Math.max(zone.auroraStrength, 0.8 + lateRamp * 0.2)
        : zone.auroraStrength;
    this.baseNightBlend = this.endlessNightActive
      ? 0.94
      : isLateGame
        ? Math.max(0.76, lateRamp * 0.94)
        : 0;

    this.currentAuroraStrength = this.baseAuroraStrength;
    this.currentNightBlend = this.baseNightBlend;
    this.skyMat.uniforms.uAuroraStrength.value = this.currentAuroraStrength;
    this.skyMat.uniforms.uNightBlend.value = this.currentNightBlend;

    this.baseFogColor.setHex(zone.fogColor);
    this.baseFogDensity = zone.fogDensity * 0.50;
    this.blizzardIntensity = 0;
    this.fog.color.copy(this.baseFogColor).lerp(this.auroraNightFogColor, this.currentNightBlend * 0.65);
    this.fog.density = this.baseFogDensity;

    this.baseSunColor.setHex(zone.sunColor);
    this.baseSunIntensity = zone.sunIntensity;
    this.baseHemiSky.setHex(zone.hemiSky);
    this.baseHemiGround.setHex(zone.hemiGround);
    this.baseHemiIntensity = zone.hemiIntensity;

    this.sunLight.color.copy(this.baseSunColor);
    this.sunLight.intensity = this.baseSunIntensity;
    this.hemiLight.color.copy(this.baseHemiSky);
    this.hemiLight.groundColor.copy(this.baseHemiGround);
    this.hemiLight.intensity = this.baseHemiIntensity;
    if (this.mistMat) {
      this.mistMat.uniforms.uColor.value.copy(this.fog.color);
    }
    this.snowGlintUniforms.uGlintColor.value.copy(this.baseSunColor);
    this.mountainRimUniforms.uRimColor.value.copy(this.baseSunColor);
  }

  updateAtmosphereAndFx(
    dt: number,
    elapsed: number,
    windValue: number,
    aimNdcX: number,
    aimNdcY: number,
    activePowerUp: PowerUpKind | null,
    isPlaying: boolean,
    frostClockRemaining = 0,
    combo = 1,
    blizzardActive = false,
    endlessMode = false,
  ): void {
    this.skyMat.uniforms.uTime.value = elapsed;
    const isFrozen = frostClockRemaining > 0;

    // Smoothly ramp Blizzard Storm intensity (0..1) for fog, swirling snow, and wind streaks
    const targetBlizz = blizzardActive && isPlaying ? 1 : 0;
    this.blizzardIntensity += (targetBlizz - this.blizzardIntensity) * Math.min(1, dt * 2.4);
    if (this.blizzardIntensity < 0.002 && targetBlizz === 0) {
      this.blizzardIntensity = 0;
    }

    // Smoothly transition into shimmering Aurora Borealis night skybox in Endless Avalanche, Lv 20+, or Blizzard Storm
    const endlessNightBoost = isPlaying && endlessMode ? 1.0 : 0;
    const targetAurora = Math.max(this.baseAuroraStrength, this.blizzardIntensity * 1.0, endlessNightBoost);
    const targetNight = Math.max(this.baseNightBlend, this.blizzardIntensity * 0.88, endlessNightBoost * 0.94);
    this.currentAuroraStrength += (targetAurora - this.currentAuroraStrength) * Math.min(1, dt * 1.6);
    this.currentNightBlend += (targetNight - this.currentNightBlend) * Math.min(1, dt * 1.6);
    this.skyMat.uniforms.uAuroraStrength.value = this.currentAuroraStrength;
    this.skyMat.uniforms.uNightBlend.value = this.currentNightBlend;

    // Animate 3D overhead shimmering Aurora Borealis light ribbons
    const ribbonOpacity = THREE.MathUtils.clamp((this.currentAuroraStrength - 0.12) / 0.88, 0, 1) * 0.72;
    this.auroraRibbonsGroup.visible = ribbonOpacity > 0.01;
    if (this.auroraRibbonsGroup.visible) {
      for (let i = 0; i < this.auroraRibbonMats.length; i++) {
        const rm = this.auroraRibbonMats[i];
        rm.uniforms.uTime.value = elapsed;
        rm.uniforms.uOpacity.value = ribbonOpacity * (i === 0 ? 1.0 : i === 1 ? 0.84 : 0.68);
      }
    }

    // Pulse glowing neon ice crystal accents framing the arena during Aurora Borealis Night Mode
    const neonStrength = Math.max(this.currentNightBlend, this.currentAuroraStrength * 0.85);
    for (let i = 0; i < this.arenaNeonCrystalMats.length; i++) {
      const entry = this.arenaNeonCrystalMats[i];
      const pulse = 0.82 + 0.28 * Math.sin(elapsed * 2.4 + entry.phase);
      entry.mat.emissiveIntensity = THREE.MathUtils.lerp(0.08, 1.55 * pulse, neonStrength);
    }

    // Harmonize 3-point + hemisphere lighting with Aurora night while preserving crisp target visibility
    const auroraSkyTint = new THREE.Color(0x52e8c8);
    const moonSunTint = new THREE.Color(0xbcecff);
    const auroraRimTint = new THREE.Color(0x52ffca);
    const dayRimTint = new THREE.Color(0xb2ecff);
    this.hemiLight.color.copy(this.baseHemiSky).lerp(auroraSkyTint, this.currentNightBlend * 0.65);
    this.hemiLight.intensity = THREE.MathUtils.lerp(this.baseHemiIntensity, Math.max(1.35, this.baseHemiIntensity), this.currentNightBlend);
    this.sunLight.color.copy(this.baseSunColor).lerp(moonSunTint, this.currentNightBlend * 0.6);
    this.sunLight.intensity = THREE.MathUtils.lerp(this.baseSunIntensity, Math.max(2.05, this.baseSunIntensity * 0.84), this.currentNightBlend);
    this.rimLight.color.copy(dayRimTint).lerp(auroraRimTint, this.currentAuroraStrength * 0.72);
    this.rimLight.intensity = THREE.MathUtils.lerp(1.18, 1.48, this.currentAuroraStrength);
    this.fillLight.intensity = THREE.MathUtils.lerp(0.42, 0.54, this.currentNightBlend);

    // Warm cozy cabin hearth & window glow gentle flicker (stronger at dusk / Aurora night)
    if (this.propsPopulated) {
      const flicker =
        Math.sin(elapsed * 5.2) * 0.55 +
        Math.sin(elapsed * 11.7 + 1.3) * 0.3 +
        Math.sin(elapsed * 2.3) * 0.15;
      const baseHearth = THREE.MathUtils.lerp(20, 29, this.currentNightBlend);
      this.cabinWarmLight.intensity = baseHearth + flicker * 2.4;
      const haloBase = THREE.MathUtils.lerp(0.72, 0.96, this.currentNightBlend);
      for (let i = 0; i < this.cabinWindowGlowMats.length; i++) {
        this.cabinWindowGlowMats[i].opacity = THREE.MathUtils.clamp(
          haloBase + flicker * 0.08,
          0.55,
          1.0,
        );
      }
    }

    // Update gentle rising alpine cabin chimney smoke particles
    this.updateCabinChimneySmoke(dt, elapsed, windValue, isFrozen);

    // Update snow-crystal diamond glint, hero rim, & alpine mountain rim-lighting uniforms
    this.snowGlintUniforms.uGlintColor.value
      .copy(this.baseSunColor)
      .lerp(auroraRimTint, this.currentAuroraStrength * 0.45);
    this.snowGlintUniforms.uGlintStrength.value = THREE.MathUtils.lerp(1.28, 0.82, this.blizzardIntensity);
    this.mountainRimUniforms.uRimColor.value
      .copy(this.baseSunColor)
      .lerp(auroraRimTint, this.currentAuroraStrength * 0.62);
    this.mountainRimUniforms.uRimStrength.value = THREE.MathUtils.lerp(0.88, 0.55, this.blizzardIntensity);
    this.heroRimUniforms.uHeroRimColor.value
      .copy(dayRimTint)
      .lerp(this.baseSunColor, 0.32)
      .lerp(auroraRimTint, this.currentAuroraStrength * 0.65);
    this.heroRimUniforms.uHeroRimStrength.value = THREE.MathUtils.lerp(0.42, 0.56, this.currentAuroraStrength);

    // Update pine tree GPU wind-sway uniforms (gentle breeze at rest, stronger sway in gusts/blizzards)
    const windTimeScale = isFrozen ? 0.25 : 1.0;
    this.pineWindUniforms.uWindTime.value += dt * (1.0 + Math.abs(windValue) * 1.1 + this.blizzardIntensity * 1.4) * windTimeScale;
    const targetPineSway = 0.09 + Math.abs(windValue) * 0.22 + this.blizzardIntensity * 0.24;
    this.pineWindUniforms.uWindStrength.value += (targetPineSway - this.pineWindUniforms.uWindStrength.value) * Math.min(1, dt * 3.0);
    const targetPineDir = Math.abs(windValue) > 0.05 ? Math.sign(windValue) : 0.35;
    this.pineWindUniforms.uWindDir.value += (targetPineDir - this.pineWindUniforms.uWindDir.value) * Math.min(1, dt * 2.5);

    // Update sunlit sparkling snow-dust motes
    if (this.dustMotesMat) {
      this.dustMotesMat.uniforms.uTime.value = elapsed;
      this.dustMotesMat.uniforms.uColor.value
        .copy(this.baseSunColor)
        .lerp(auroraRimTint, this.currentAuroraStrength * 0.55);
    }

    // Update fog density, fog color, and distant valley mist smoothly (keeps scene.fog attached — no shader recompile!)
    const stormFogDensity = Math.max(this.baseFogDensity * 2.6, 0.028);
    this.fog.density = THREE.MathUtils.lerp(this.baseFogDensity, stormFogDensity, this.blizzardIntensity);
    this.fog.color
      .copy(this.baseFogColor)
      .lerp(this.auroraNightFogColor, this.currentNightBlend * 0.68)
      .lerp(this.blizzardFogColor, this.blizzardIntensity * 0.45);
    if (this.mistMat) {
      this.mistMat.uniforms.uColor.value.copy(this.fog.color);
      this.mistMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(0.18, 0.32, this.blizzardIntensity);
    }

    const comboBloomBoost = combo >= 5 ? 0.09 : combo >= 3 ? 0.05 : 0;
    const auroraBloomBoost = this.currentAuroraStrength * 0.1;
    this.bloomPass.strength = isFrozen
      ? 0.36 + Math.sin(elapsed * 6) * 0.04
      : 0.26 + comboBloomBoost + auroraBloomBoost + this.blizzardIntensity * 0.04;

    // Gentle first-person camera look sway following aim + responsive directional trauma shake
    const targetYaw = -aimNdcX * 0.24;
    const targetPitch = aimNdcY * 0.14 - 0.03;
    if (isPlaying) {
      this.camera.rotation.y += (targetYaw + this.shakeKickYaw - this.camera.rotation.y) * Math.min(1, dt * 10);
      this.camera.rotation.x += (targetPitch + this.shakeKickPitch - this.camera.rotation.x) * Math.min(1, dt * 10);
    } else {
      // Scenic gentle breathing pan on title screen
      this.camera.rotation.y = Math.sin(elapsed * 0.24) * 0.16;
      this.camera.rotation.x = -0.02 + Math.sin(elapsed * 0.18) * 0.03;
    }

    const kickDecay = Math.exp(-dt * 9.5);
    this.shakeKickPos.multiplyScalar(kickDecay);
    this.shakeKickRoll *= kickDecay;
    this.shakeKickPitch *= kickDecay;
    this.shakeKickYaw *= kickDecay;

    if (this.shakeTrauma > 0.002 || this.shakeKickPos.lengthSq() > 0.00001) {
      this.shakeTime += dt * 44.0;
      // Squared trauma curve gives a heavy, punchy initial impulse with a smooth seismic settle
      const mag = this.shakeTrauma * this.shakeTrauma;
      const sideBias = 1.0 + Math.abs(this.shakeBiasX) * 0.35;
      const vertBias = 1.0 + Math.abs(this.shakeBiasY) * 0.25;
      const offsetX =
        (Math.sin(this.shakeTime * 1.13) * 0.72 + (Math.random() - 0.5) * 0.28) *
          mag *
          0.16 *
          sideBias *
          this.shakeDir +
        this.shakeKickPos.x;
      const offsetY =
        (Math.cos(this.shakeTime * 1.47) * 0.72 + (Math.random() - 0.5) * 0.28) *
          mag *
          0.14 *
          vertBias +
        this.shakeKickPos.y;
      const offsetZ = Math.sin(this.shakeTime * 0.77) * mag * 0.06 + this.shakeKickPos.z;
      const rollZ = Math.sin(this.shakeTime * 0.91) * mag * 0.026 * this.shakeDir + this.shakeKickRoll;

      this.camera.position.set(
        this.cameraBasePos.x + offsetX,
        this.cameraBasePos.y + offsetY,
        this.cameraBasePos.z + offsetZ,
      );
      this.camera.rotation.z = rollZ;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.55);
    } else {
      this.shakeTrauma = 0;
      this.shakeKickPos.set(0, 0, 0);
      this.shakeKickRoll = 0;
      this.shakeKickPitch = 0;
      this.shakeKickYaw = 0;
      this.camera.position.copy(this.cameraBasePos);
      this.camera.rotation.z *= Math.max(0, 1 - dt * 16);
      if (Math.abs(this.camera.rotation.z) < 0.0005) {
        this.camera.rotation.z = 0;
      }
    }

    // Update foreground snowball launcher viewmodel with smooth 3-phase throw, dip/scoop reload & breathing bob
    this.viewmodelGroup.visible = isPlaying;
    if (isPlaying) {
      if (this.equippedSkin === 'aurora_prism') {
        this.applyHeldSnowballSkin(elapsed);
      }
      this.bobPhase += dt * (isFrozen ? 4.4 : 2.6);
      this.recoilAmount = Math.max(0, this.recoilAmount - dt * (isFrozen ? 9.5 : 5.2));
      const animSpeed = isFrozen ? 5.6 : 3.2;
      if (this.throwAnimTime < 1.0) {
        this.throwAnimTime = Math.min(1.0, this.throwAnimTime + dt * animSpeed);
      }

      // Smooth aim-lag inertia so the mitten feels weighted and responsive
      this.smoothAimX += (aimNdcX - this.smoothAimX) * Math.min(1, dt * 11);
      this.smoothAimY += (aimNdcY - this.smoothAimY) * Math.min(1, dt * 11);
      const lagX = (aimNdcX - this.smoothAimX) * -0.09;
      const lagY = (aimNdcY - this.smoothAimY) * -0.06;

      // Subtle figure-8 idle breathing bob
      const bobX = Math.cos(this.bobPhase * 0.5) * 0.012;
      const bobY = Math.sin(this.bobPhase) * 0.016;

      let throwX = 0;
      let throwY = 0;
      let throwZ = 0;
      let rotX = 0;
      let rotY = 0;
      let rotZ = 0;
      let ballScale = 1.0;

      if (this.throwAnimTime < 1.0) {
        const p = this.throwAnimTime;
        const amp = this.throwAnimStrength;
        if (p < 0.26) {
          // Phase 1: Crisp forward/upward throw snap!
          const u = Math.sin((p / 0.26) * Math.PI * 0.5);
          throwX = -0.10 * u * amp;
          throwY = 0.09 * u * amp;
          throwZ = -0.24 * u * amp;
          rotX = -0.52 * u * amp;
          rotY = 0.22 * u * amp;
          rotZ = 0.18 * u * amp;
          ballScale = p < 0.13 ? 1.0 : 0.01;
        } else if (p < 0.64) {
          // Phase 2: Smooth dip down-right to scoop & pack a fresh snowball
          const u = (p - 0.26) / 0.38;
          const dip = Math.sin(u * Math.PI);
          const returnBlend = THREE.MathUtils.smoothstep(u, 0, 1);
          throwX = THREE.MathUtils.lerp(-0.10 * amp, 0.06 * amp, returnBlend) + dip * 0.05;
          throwY = THREE.MathUtils.lerp(0.09 * amp, -0.06 * amp, returnBlend) - dip * 0.22 * amp;
          throwZ = THREE.MathUtils.lerp(-0.24 * amp, 0.14 * amp, returnBlend) + dip * 0.08;
          rotX = THREE.MathUtils.lerp(-0.52 * amp, 0.34 * amp, returnBlend) + dip * 0.22;
          rotY = THREE.MathUtils.lerp(0.22 * amp, -0.16 * amp, returnBlend);
          rotZ = THREE.MathUtils.lerp(0.18 * amp, -0.14 * amp, returnBlend);
          if (p < 0.44) {
            ballScale = 0.01;
          } else {
            const popU = (p - 0.44) / 0.20;
            ballScale = 0.01 + Math.min(1.08, Math.sin(popU * Math.PI * 0.62) * 1.12);
          }
        } else {
          // Phase 3: Elastic settle back into ready stance
          const u = (p - 0.64) / 0.36;
          const ease = 1 - Math.pow(1 - u, 3);
          throwX = THREE.MathUtils.lerp(0.06 * amp, 0, ease);
          throwY = THREE.MathUtils.lerp(-0.06 * amp, 0, ease);
          throwZ = THREE.MathUtils.lerp(0.14 * amp, 0, ease);
          rotX = THREE.MathUtils.lerp(0.34 * amp, 0, ease);
          rotY = THREE.MathUtils.lerp(-0.16 * amp, 0, ease);
          rotZ = THREE.MathUtils.lerp(-0.14 * amp, 0, ease);
          ballScale = THREE.MathUtils.lerp(1.08, 1.0, ease);
        }
      }

      this.viewmodelGroup.position.set(
        0.54 + this.smoothAimX * 0.1 + lagX + bobX + throwX,
        -0.44 + this.smoothAimY * 0.06 + lagY + bobY + throwY,
        -0.96 + throwZ,
      );
      this.viewmodelGroup.rotation.set(
        rotX + lagY * 0.65,
        rotY - lagX * 0.85,
        rotZ - lagX * 0.55 + Math.sin(this.bobPhase * 0.5) * 0.02,
      );
      this.heldSnowball.scale.setScalar(ballScale);
      this.heldSnowball.visible = ballScale > 0.05;
      this.heldAura.scale.setScalar(ballScale);
      this.heldSnowball.rotation.y += dt * (isFrozen ? 3.2 : 1.4);
      this.heldSnowball.rotation.x += dt * (isFrozen ? 2.0 : 0.8);

      const auraMat = this.heldAura.material as THREE.MeshBasicMaterial;
      if (isFrozen) {
        auraMat.color.setHex(0x88f8ff);
        auraMat.opacity = 0.65 + Math.sin(elapsed * 14) * 0.22;
        this.heldAura.rotation.y -= dt * 5.8;
      } else if (activePowerUp) {
        auraMat.color.setHex(activePowerUp === 'explosive_ice' ? 0x38e8ff : 0x6bffb8);
        auraMat.opacity = 0.55 + Math.sin(elapsed * 9) * 0.2;
        this.heldAura.rotation.y -= dt * 3.2;
      } else if (combo >= 3) {
        const comboHex = combo >= 5 ? 0xffdc55 : combo === 4 ? 0xa87cff : 0x4cf0ff;
        auraMat.color.setHex(comboHex);
        auraMat.opacity = 0.34 + Math.min(0.28, (combo - 2) * 0.08) + Math.sin(elapsed * 10) * 0.12;
        this.heldAura.rotation.y -= dt * (2.6 + combo * 0.45);
      } else if (this.equippedSkin !== 'classic_frost') {
        const skinAuraHex =
          this.equippedSkin === 'crystal_ice'
            ? 0x6ef4ff
            : this.equippedSkin === 'golden_bell_core'
              ? 0xffd95a
              : 0x56ffc8;
        auraMat.color.setHex(skinAuraHex);
        auraMat.opacity = 0.24 + Math.sin(elapsed * 5.5) * 0.08;
        this.heldAura.rotation.y -= dt * 1.8;
      } else {
        auraMat.opacity = 0;
      }
    }

    // Update responsive camera-space first-person frost breath & fog exhale animations (Endless Avalanche)
    this.updateFrostBreath(
      dt,
      elapsed,
      windValue,
      aimNdcX,
      aimNdcY,
      isPlaying && endlessMode,
      isFrozen,
      combo,
    );

    // Update adorable 3D Baby Frost Spirit companion hovering at upper-left flank
    this.updateFrostSpiritCompanion(
      dt,
      elapsed,
      aimNdcX,
      aimNdcY,
      isPlaying,
      combo,
    );

    // Update 3D falling snow particles pushed by live wind + Blizzard Storm swirling gusts
    const snowMat = this.snowPoints.material as THREE.PointsMaterial;
    snowMat.size = 0.24 + this.blizzardIntensity * 0.17;
    snowMat.opacity = 0.82 + this.blizzardIntensity * 0.16;

    const snowTimeScale = isFrozen ? 0.22 : 1.0;
    const fallBoost = 1.0 + this.blizzardIntensity * 1.15;
    const swirlAmp = 0.35 + this.blizzardIntensity * 4.8;
    const stormWindBoost = this.blizzardIntensity * (windValue >= 0 ? 1 : -1) * 14.5;
    const snowPos = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
    const windDx = (windValue * 6.8 + stormWindBoost) * dt * snowTimeScale;
    for (let i = 0; i < snowPos.count; i++) {
      const swirl = Math.sin(elapsed * (1.5 + this.blizzardIntensity * 3.2) + i * 0.7) * swirlAmp * dt * snowTimeScale;
      let x = snowPos.getX(i) + windDx + swirl;
      let y = snowPos.getY(i) - this.snowVelocities[i] * fallBoost * dt * snowTimeScale;
      let z = snowPos.getZ(i) + this.blizzardIntensity * Math.cos(elapsed * 2.4 + i) * 2.2 * dt * snowTimeScale;
      if (y < 0) {
        y = 22 + Math.random() * 4;
        x = (Math.random() - 0.5) * 56;
      }
      if (x > 28) x -= 56;
      if (x < -28) x += 56;
      if (z > 2) z -= 44;
      if (z < -42) z += 44;
      snowPos.setXYZ(i, x, y, z);
    }
    snowPos.needsUpdate = true;

    // Update low-altitude drifting ground mist / spindrift wisps across the snow clearing
    if (this.groundMistPoints && this.groundMistMat) {
      const mistPos = this.groundMistPoints.geometry.attributes.position as THREE.BufferAttribute;
      const mistDir = Math.abs(windValue) > 0.08 ? windValue : 0.24;
      const mistVelX = (mistDir * 3.4 + this.blizzardIntensity * Math.sign(mistDir) * 6.5) * dt * snowTimeScale;
      this.groundMistMat.opacity = THREE.MathUtils.lerp(0.16, 0.32, this.blizzardIntensity);
      this.groundMistMat.color.copy(this.fog.color).lerp(new THREE.Color(0xc8e4f6), 0.35);
      for (let i = 0; i < mistPos.count; i++) {
        let x = mistPos.getX(i) + mistVelX * this.groundMistSpeeds[i];
        const z = mistPos.getZ(i);
        if (x > 22) x -= 44;
        if (x < -22) x += 44;
        const gy = this.getGroundHeight(x, z);
        const y = gy + 0.35 + Math.sin(elapsed * 0.9 + i * 1.3) * 0.16;
        mistPos.setXYZ(i, x, y, z);
      }
      mistPos.needsUpdate = true;
    }

    // Update 3D wind gust streaks (intensified during Blizzard Storm)
    const effectiveWindAbs = Math.min(1.4, Math.abs(windValue) + this.blizzardIntensity * 0.85);
    const effectiveWindDir = Math.abs(windValue) > 0.05 ? Math.sign(windValue) : 1;
    for (let idx = 0; idx < this.windStreaks.length; idx++) {
      const s = this.windStreaks[idx];
      const m = s.material as THREE.MeshBasicMaterial;
      if (effectiveWindAbs < 0.14) {
        m.opacity = Math.max(0, m.opacity - dt * 1.5);
      } else {
        const targetOp = Math.min(0.6, 0.32 * effectiveWindAbs + this.blizzardIntensity * 0.18);
        m.opacity += (targetOp - m.opacity) * Math.min(1, dt * 3.0);
        const speed = (19.5 * Math.max(Math.abs(windValue), this.blizzardIntensity * 1.25)) * effectiveWindDir;
        s.position.x += speed * dt * snowTimeScale;
        s.position.y += Math.sin(elapsed * 4.2 + idx) * this.blizzardIntensity * 1.8 * dt * snowTimeScale;
        s.rotation.z = effectiveWindDir * -0.14 * this.blizzardIntensity;
        if (s.position.x > 20) s.position.x = -20;
        if (s.position.x < -20) s.position.x = 20;
      }
    }

    // Update 3D impact & aurora stardust particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      const life = 1 - p.age / p.maxAge;
      let scaleFactor = Math.max(0.05, life);
      if (p.twinklePhase !== undefined) {
        const twinkle = 0.72 + 0.42 * Math.sin(elapsed * 22.0 + p.twinklePhase);
        scaleFactor *= twinkle;
      }
      p.mesh.scale.setScalar(p.baseScale * scaleFactor);
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      if (p.auroraPhase !== undefined && mat.color) {
        p.auroraPhase += dt * (p.auroraSpeed ?? 2.4);
        this.sampleAuroraColor(p.auroraPhase, this.auroraTmpColor).multiplyScalar(1.36);
        mat.color.copy(this.auroraTmpColor);
      }
      mat.opacity = life;
    }

    // Update 3D frost shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.maxAge) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const prog = sw.age / sw.maxAge;
      const r = 0.6 + (sw.maxRadius - 0.6) * (1 - Math.pow(1 - prog, 2.4));
      sw.mesh.scale.setScalar(r);
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.9;
    }
  }

  private buildTrajectoryArcDots(): void {
    const dotGeo = new THREE.SphereGeometry(0.085, 8, 6);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x7ef6ff,
        transparent: true,
        opacity: 0.36 * (1 - i / 9.5),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const dot = new THREE.Mesh(dotGeo, mat);
      dot.visible = false;
      this.scene.add(dot);
      this.trajectoryDots.push(dot);
    }
  }

  /** Updates the subtle 3D dotted ballistic arc preview showing gravity drop & wind drift */
  updateTrajectoryArc(
    visible: boolean,
    startPos: THREE.Vector3,
    initVel: THREE.Vector3,
    gravity: number,
    windAccelX: number,
    dragRate: number,
    tintHex = 0x7ef6ff,
  ): void {
    if (!visible) {
      for (const dot of this.trajectoryDots) {
        dot.visible = false;
      }
      return;
    }

    const pos = startPos.clone();
    const vel = initVel.clone();
    const dtStep = 0.025;
    let t = 0;
    const sampleTimes = [0.16, 0.28, 0.40, 0.52, 0.64, 0.76, 0.88, 1.0];
    let nextIdx = 0;

    while (nextIdx < sampleTimes.length && t <= 1.05) {
      const dragFactor = Math.exp(-dragRate * dtStep);
      vel.multiplyScalar(dragFactor);
      vel.y -= gravity * dtStep;
      vel.x += windAccelX * dtStep;
      pos.addScaledVector(vel, dtStep);
      t += dtStep;

      if (t >= sampleTimes[nextIdx]) {
        const dot = this.trajectoryDots[nextIdx];
        const gy = this.getGroundHeight(pos.x, pos.z);
        if (pos.y > gy + 0.1) {
          dot.visible = true;
          dot.position.copy(pos);
          const s = 0.72 + nextIdx * 0.16;
          dot.scale.setScalar(s);
          const mat = dot.material as THREE.MeshBasicMaterial;
          mat.color.setHex(tintHex);
          mat.opacity = Math.max(0.1, 0.42 - nextIdx * 0.04);
        } else {
          dot.visible = false;
        }
        nextIdx += 1;
      }
    }
    for (let i = nextIdx; i < this.trajectoryDots.length; i++) {
      this.trajectoryDots[i].visible = false;
    }
  }

  /** Creates a semi-transparent glowing rival snow-avatar ("ghost") racing along the arena horizon */
  createGhostAvatarMesh(accentHex: number): THREE.Group {
    const group = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.15,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    });

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Sleek hooded snow-racer silhouette (lower base + torso + head + visor + fluttering scarf)
    const lower = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.35, 12), bodyMat);
    lower.position.y = 0.95;
    group.add(lower);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.54, 12, 10), bodyMat);
    torso.scale.set(1.0, 1.15, 0.85);
    torso.position.y = 1.68;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), bodyMat);
    head.position.y = 2.42;
    group.add(head);

    // Bright holographic ski-goggle visor
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.18, 0.26),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    visor.position.set(0, 2.44, 0.34);
    group.add(visor);

    // Inner spectral energy core
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), coreMat);
    core.position.y = 1.68;
    core.name = 'ghostCore';
    group.add(core);

    // Glowing hover ring under feet
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.06, 8, 24),
      new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.25;
    ring.name = 'ghostRing';
    group.add(ring);

    return group;
  }

  /** Emits subtle glowing spectral trail particles behind racing Daily Challenge horizon ghosts */
  spawnGhostTrailParticle(pos: THREE.Vector3, colorHex: number): void {
    if (this.particles.length > 280) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.particleGeoSpark, mat);
    mesh.position.set(
      pos.x + (Math.random() - 0.5) * 0.55,
      pos.y + 0.6 + Math.random() * 1.4,
      pos.z + (Math.random() - 0.5) * 0.35,
    );
    const scale = 0.9 + Math.random() * 0.8;
    mesh.scale.setScalar(scale);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 0.7,
        0.5 + Math.random() * 0.9,
        (Math.random() - 0.5) * 0.4,
      ),
      rotVel: new THREE.Vector3(3, 5, 2),
      age: 0,
      maxAge: 0.55 + Math.random() * 0.25,
      gravity: 0.4,
      baseScale: scale,
    });
  }

  /** Creates an articulated Giant 3D Yeti Boss rig from yeti_boss.glb (with grounded contact shadow & held giant snowball) */
  createYetiBossRig(scale = 1.38): YetiBossRig {
    const group = new THREE.Group();
    const proto = this.models.get('yeti_boss');
    const model = proto ? proto.clone(true) : this.buildFallbackYetiMesh();
    model.scale.setScalar(scale);

    const materials: THREE.MeshStandardMaterial[] = [];
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => {
            const cloned = m.clone();
            if (cloned instanceof THREE.MeshStandardMaterial) materials.push(cloned);
            return cloned;
          });
        } else if (mesh.material instanceof THREE.MeshStandardMaterial) {
          const cloned = mesh.material.clone();
          mesh.material = cloned;
          materials.push(cloned);
        }
      }
    });
    group.add(model);

    // Grounded contact shadow decal so the giant Yeti sits firmly on the snow
    const shadowGeo = new THREE.PlaneGeometry(5.6, 4.4);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      uniforms: { uOpacity: { value: 0.52 } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float alpha = (1.0 - smoothstep(0.18, 1.0, d)) * uOpacity;
          gl_FragColor = vec4(0.04, 0.08, 0.16, alpha);
        }
      `,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.position.y = 0.05;
    group.add(contactShadow);

    const torso = model.getObjectByName('YetiTorso') ?? null;
    const head = model.getObjectByName('YetiHead') ?? null;
    const armL = model.getObjectByName('YetiArmL') ?? null;
    const armR = model.getObjectByName('YetiArmR') ?? null;
    const legL = model.getObjectByName('YetiLegL') ?? null;
    const legR = model.getObjectByName('YetiLegR') ?? null;

    // Giant snowball held in Yeti's right hand during wind-up
    const heldSnowball = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.68, 2),
      new THREE.MeshStandardMaterial({
        map: this.snowTexAlbedo,
        normalMap: this.snowTexNormal,
        color: 0xeaf8ff,
        emissive: 0x38d8ff,
        emissiveIntensity: 0.45,
        roughness: 0.42,
      }),
    );
    heldSnowball.visible = false;
    if (armR) {
      heldSnowball.position.set(0.28, -1.72, 0.52);
      armR.add(heldSnowball);
    } else {
      heldSnowball.position.set(1.8, 3.6, 0.8);
      group.add(heldSnowball);
    }

    return {
      group,
      torso,
      head,
      armL,
      armR,
      legL,
      legR,
      heldSnowball,
      materials,
    };
  }

  private buildFallbackYetiMesh(): THREE.Group {
    const g = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({ color: 0xe6f3ff, roughness: 0.78 });
    const torso = new THREE.Mesh(new THREE.SphereGeometry(1.15, 14, 12), fur);
    torso.name = 'YetiTorso';
    torso.position.y = 2.2;
    torso.scale.set(1.2, 1.35, 0.9);
    g.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 10), fur);
    head.name = 'YetiHead';
    head.position.set(0, 1.35, 0.1);
    torso.add(head);
    return g;
  }

  /** Returns the current smoothed storm / blizzard intensity in [0, 1] */
  getBlizzardIntensity(): number {
    return this.blizzardIntensity;
  }

  /** Creates a menacing giant craggy snow boulder hurled by the Yeti Boss toward the player */
  createGiantSnowballMesh(isBoulder = true): THREE.Group {
    const group = new THREE.Group();
    const coreGroup = new THREE.Group();
    coreGroup.name = 'giantBallCore';

    const ball = new THREE.Mesh(
      new THREE.IcosahedronGeometry(isBoulder ? 0.94 : 0.86, 2),
      new THREE.MeshStandardMaterial({
        map: this.snowTexAlbedo,
        normalMap: this.snowTexNormal,
        roughnessMap: this.snowTexRough,
        color: 0xeef9ff,
        emissive: 0x2ec8ff,
        emissiveIntensity: 0.48,
        roughness: 0.44,
      }),
    );
    ball.castShadow = true;
    coreGroup.add(ball);

    // Embedded jagged glacier-ice shards & packed snow clumps so it reads as a massive snow boulder
    if (isBoulder) {
      const shardMat = new THREE.MeshStandardMaterial({
        map: this.iceTexAlbedo,
        normalMap: this.iceTexNormal,
        color: 0x8ef2ff,
        emissive: 0x22a8ff,
        emissiveIntensity: 0.72,
        roughness: 0.14,
        metalness: 0.25,
      });
      const spikeGeo = new THREE.ConeGeometry(0.24, 0.56, 5);
      const dirs = [
        [1, 0.25, 0.2],
        [-1, -0.2, 0.3],
        [0.2, 1, -0.2],
        [-0.3, -1, 0.2],
        [0.2, 0.15, 1],
        [-0.25, 0.3, -1],
      ];
      for (const [dx, dy, dz] of dirs) {
        const dir = new THREE.Vector3(dx, dy, dz).normalize();
        const spike = new THREE.Mesh(spikeGeo, shardMat);
        spike.position.copy(dir).multiplyScalar(0.84);
        spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        coreGroup.add(spike);
      }
    }
    group.add(coreGroup);

    // Pulsing warning ring around incoming Giant Snow Boulder so players immediately spot & intercept it!
    const warnRing = new THREE.Mesh(
      new THREE.TorusGeometry(isBoulder ? 1.24 : 1.14, 0.08, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0xff6b7a,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    warnRing.name = 'giantBallRing';
    group.add(warnRing);

    return group;
  }

  /** Creates a rolling snowball hazard mesh that grows and kicks up snow across the Endless Avalanche arena */
  createRollingSnowballMesh(): THREE.Group {
    const group = new THREE.Group();

    const rollCore = new THREE.Group();
    rollCore.name = 'rollingCore';

    const mainBall = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.0, 2),
      new THREE.MeshStandardMaterial({
        map: this.snowTexAlbedo,
        normalMap: this.snowTexNormal,
        roughnessMap: this.snowTexRough,
        color: 0xf4fbff,
        emissive: 0x38b8ff,
        emissiveIntensity: 0.22,
        roughness: 0.58,
      }),
    );
    mainBall.castShadow = true;
    mainBall.receiveShadow = true;
    rollCore.add(mainBall);

    // Craggy packed-snow ridges & ice chunks embedded in the rolling snowball so spin is visually crisp
    const ridgeMat = new THREE.MeshStandardMaterial({
      map: this.iceTexAlbedo,
      normalMap: this.iceTexNormal,
      color: 0xa6f2ff,
      emissive: 0x1ea4e8,
      emissiveIntensity: 0.42,
      roughness: 0.24,
      metalness: 0.18,
    });
    const lumpGeo = new THREE.DodecahedronGeometry(0.32, 0);
    const lumpOffsets = [
      [0.78, 0.28, 0.22],
      [-0.76, -0.25, 0.26],
      [0.18, 0.78, -0.3],
      [-0.22, -0.76, -0.25],
      [0.3, -0.15, 0.8],
      [-0.28, 0.22, -0.78],
    ];
    for (const [ox, oy, oz] of lumpOffsets) {
      const lump = new THREE.Mesh(lumpGeo, ridgeMat);
      lump.position.set(ox, oy, oz);
      rollCore.add(lump);
    }
    group.add(rollCore);

    // Subtle pulsing danger halo ring facing camera when rolling close
    const dangerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.065, 8, 24),
      new THREE.MeshBasicMaterial({
        color: 0xff7b88,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    dangerRing.name = 'rollingDangerRing';
    group.add(dangerRing);

    return group;
  }

  /** Creates a jagged 3D Falling Icicle hazard with overhead glint flare and ground shadow telegraph ring */
  createFallingIcicleMesh(isThreat: boolean): {
    group: THREE.Group;
    glint: THREE.Mesh;
    shadowRing: THREE.Mesh;
  } {
    const group = new THREE.Group();

    const iceMat = new THREE.MeshStandardMaterial({
      map: this.iceTexAlbedo,
      normalMap: this.iceTexNormal,
      roughnessMap: this.iceTexRough,
      color: isThreat ? 0xc2f6ff : 0x9ceeff,
      emissive: isThreat ? 0x38d8ff : 0x1ca8e8,
      emissiveIntensity: 0.78,
      roughness: 0.1,
      metalness: 0.28,
      transparent: true,
      opacity: 0.92,
    });

    // Main inverted spear-like icicle spike pointing downward
    const mainSpike = new THREE.Mesh(new THREE.ConeGeometry(0.46, 2.6, 6), iceMat);
    mainSpike.rotation.x = Math.PI;
    mainSpike.castShadow = true;
    group.add(mainSpike);

    // Secondary jagged side crystal shards at the upper root
    const sideGeo = new THREE.ConeGeometry(0.22, 1.35, 5);
    const sideOffsets: Array<[number, number, number, number]> = [
      [0.24, 0.52, 0.12, 0.16],
      [-0.22, 0.58, -0.1, -0.18],
      [0.04, 0.62, -0.24, 0.12],
    ];
    for (const [sx, sy, sz, rz] of sideOffsets) {
      const s = new THREE.Mesh(sideGeo, iceMat);
      s.rotation.x = Math.PI;
      s.rotation.z = rz;
      s.position.set(sx, sy, sz);
      group.add(s);
    }

    // Overhead warning glint star that flashes brightly during telegraph before dropping
    const glint = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshBasicMaterial({
        color: isThreat ? 0xffa6b0 : 0xd8feff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glint.position.set(0, -0.5, 0);
    group.add(glint);

    // Ground-projected telegraph shadow + target ring placed on the snow below
    const shadowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 1.15, 24),
      new THREE.MeshBasicMaterial({
        color: isThreat ? 0xff5a6e : 0x5eeeff,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    shadowRing.rotation.x = -Math.PI * 0.5;

    return { group, glint, shadowRing };
  }

  /**
   * Creates a volatile floating ice crystal trap with a pulsing neon/icy core,
   * faceted orbiting crystal shards, and an additive hazard ring.
   */
  createVolatileCrystalMesh(nearPlayer = false): {
    group: THREE.Group;
    coreMat: THREE.MeshStandardMaterial;
    ringMat: THREE.MeshBasicMaterial;
    shardsGroup: THREE.Group;
  } {
    const group = new THREE.Group();

    // Glowing neon/icy inner core
    const coreMat = new THREE.MeshStandardMaterial({
      color: nearPlayer ? 0xffb4f8 : 0x9cf8ff,
      emissive: new THREE.Color(nearPlayer ? 0xff44cc : 0x26e8ff),
      emissiveIntensity: nearPlayer ? 1.65 : 1.35,
      roughness: 0.12,
      metalness: 0.25,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), coreMat);
    core.scale.set(0.85, 1.48, 0.85);
    core.name = 'volatileCore';
    group.add(core);

    // Translucent outer crystalline prism shell
    const shellMat = new THREE.MeshPhysicalMaterial({
      map: this.iceTexAlbedo,
      normalMap: this.iceTexNormal,
      color: 0xd4fcff,
      emissive: new THREE.Color(nearPlayer ? 0xa848ff : 0x28c8ff),
      emissiveIntensity: 0.52,
      roughness: 0.08,
      metalness: 0.12,
      transmission: 0.25,
      transparent: true,
      opacity: 0.78,
    });
    const shell = new THREE.Mesh(new THREE.OctahedronGeometry(0.76, 0), shellMat);
    shell.scale.set(0.92, 1.55, 0.92);
    group.add(shell);

    // 3 orbiting satellite crystal shards
    const shardsGroup = new THREE.Group();
    shardsGroup.name = 'volatileShards';
    const shardGeo = new THREE.ConeGeometry(0.16, 0.74, 5);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const shard = new THREE.Mesh(shardGeo, coreMat);
      shard.position.set(Math.cos(ang) * 0.96, Math.sin(ang * 2) * 0.24, Math.sin(ang) * 0.96);
      shard.rotation.z = ang + 0.55;
      shard.rotation.x = 0.35;
      shardsGroup.add(shard);
    }
    group.add(shardsGroup);

    // Spinning additive neon hazard ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: nearPlayer ? 0xff5ce6 : 0x4ef6ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.055, 8, 28), ringMat);
    ring.name = 'volatileRing';
    group.add(ring);

    return { group, coreMat, ringMat, shardsGroup };
  }

  /** Explodes a Volatile Ice Crystal into glittering neon shrapnel shards, aurora sparks, and double shockwaves */
  spawnVolatileCrystalShatter(pos: THREE.Vector3): void {
    this.spawnShockwave(pos, 7.6, 0x42f2ff);
    this.spawnShockwave(pos, 5.2, 0xff5ce6);

    const shardCount = 26;
    const basePhase = performance.now() * 0.004;
    for (let i = 0; i < shardCount; i++) {
      if (this.particles.length > 360) break;
      const startPhase = basePhase + (i / shardCount) * 4.0;
      const col = this.sampleAuroraColor(startPhase, new THREE.Color()).multiplyScalar(1.42);
      const isPrism = i % 2 === 0;
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const geo = isPrism ? this.particleGeoCrystalPrism : this.particleGeoShard;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      const scale = isPrism ? 0.95 + Math.random() * 0.75 : 1.05 + Math.random() * 0.85;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);

      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.32) * Math.PI;
      const speed = 7.5 + Math.random() * 9.5;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(theta) * Math.cos(phi) * speed,
          Math.sin(phi) * speed + 2.8,
          Math.sin(theta) * Math.cos(phi) * speed,
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 18,
        ),
        age: 0,
        maxAge: 0.62 + Math.random() * 0.34,
        gravity: 9.2,
        baseScale: scale,
        auroraPhase: startPhase,
        auroraSpeed: 3.2 + Math.random() * 1.4,
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  /**
   * Creates the majestic 3D Aurora Spirit Guardian boss:
   * luminous Fresnel-shaded spectral silhouette, glowing spirit core, floating celestial antlers/crown,
   * undulating trailing aurora ribbons, and counter-rotating swirling stardust rings with
   * accuracy-testing blocker prisms and golden-cyan weak-point star nodes.
   */
  createAuroraGuardianRig(): AuroraGuardianRig {
    const group = new THREE.Group();
    const bodyGroup = new THREE.Group();
    group.add(bodyGroup);

    // 1. Sculpted translucent spectral mantle (LatheGeometry silhouette with Fresnel aurora shader)
    const mantlePoints = [
      new THREE.Vector2(0.05, -2.1),
      new THREE.Vector2(0.55, -1.55),
      new THREE.Vector2(1.05, -0.75),
      new THREE.Vector2(0.95, 0.15),
      new THREE.Vector2(0.68, 0.85),
      new THREE.Vector2(0.76, 1.38),
      new THREE.Vector2(0.45, 1.82),
      new THREE.Vector2(0.02, 2.02),
    ];
    const mantleGeo = new THREE.LatheGeometry(mantlePoints, 28);
    const mantleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uHitFlash: { value: 0 },
      },
      vertexShader: `
        uniform float uTime;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float wave = sin(p.y * 2.6 - uTime * 3.2) * 0.08 * (1.0 - smoothstep(-0.2, 1.8, p.y));
          p.x += wave;
          p.z += cos(p.y * 2.2 - uTime * 2.6) * 0.06 * (1.0 - smoothstep(-0.2, 1.8, p.y));
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uHitFlash;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec2 vUv;
        void main() {
          float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float fresnel = pow(max(1.0 - ndotv, 0.001), 1.8);
          vec3 deepTeal = vec3(0.05, 0.24, 0.36);
          vec3 emerald = vec3(0.10, 0.92, 0.60);
          vec3 cyan = vec3(0.14, 0.82, 1.05);
          vec3 violet = vec3(0.56, 0.26, 0.98);
          float band = fract(vUv.y * 1.15 - uTime * 0.24 + sin(vUv.x * 6.2831 + uTime) * 0.08);
          vec3 rimCol = mix(mix(emerald, cyan, smoothstep(0.0, 0.5, band)), violet, smoothstep(0.45, 0.95, vUv.y));
          vec3 col = mix(deepTeal, rimCol, 0.32 + fresnel * 0.68);
          col = mix(col, vec3(1.15, 1.35, 1.45), uHitFlash * 0.8);
          float alpha = (0.52 + fresnel * 0.44) * smoothstep(0.0, 0.16, vUv.y);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const mantleMesh = new THREE.Mesh(mantleGeo, mantleMat);
    bodyGroup.add(mantleMesh);

    // 2. Luminous faceted inner spirit core (main accuracy target)
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x8effea,
      emissive: new THREE.Color(0x18e8b8),
      emissiveIntensity: 1.28,
      roughness: 0.14,
      metalness: 0.25,
    });
    const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 1), coreMat);
    coreMesh.scale.set(0.9, 1.28, 0.9);
    coreMesh.position.set(0, 0.35, 0);
    bodyGroup.add(coreMesh);

    // Glowing ethereal eyes
    const eyeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    const eyeGeo = new THREE.SphereGeometry(0.11, 10, 8);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.24, 1.32, 0.62);
    eyeL.scale.set(1.2, 0.7, 0.8);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.24, 1.32, 0.62);
    eyeR.scale.set(1.2, 0.7, 0.8);
    bodyGroup.add(eyeL, eyeR);

    // 3. Floating majestic celestial antlers & aurora crown halo
    const antlerMat = new THREE.MeshStandardMaterial({
      color: 0xc8ffff,
      emissive: new THREE.Color(0x3af4ff),
      emissiveIntensity: 1.4,
      roughness: 0.18,
      metalness: 0.4,
    });

    const buildAntlerSide = (side: -1 | 1): THREE.Group => {
      const aGroup = new THREE.Group();
      const mainCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.34, 1.72, 0.05),
        new THREE.Vector3(side * 0.88, 2.25, -0.05),
        new THREE.Vector3(side * 1.48, 2.82, 0.08),
        new THREE.Vector3(side * 1.82, 3.42, 0.18),
      ]);
      const mainTube = new THREE.Mesh(new THREE.TubeGeometry(mainCurve, 18, 0.075, 8, false), antlerMat);
      aGroup.add(mainTube);

      const tine1 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.92, 2.28, -0.04),
        new THREE.Vector3(side * 0.78, 2.95, 0.14),
        new THREE.Vector3(side * 0.68, 3.38, 0.22),
      ]);
      aGroup.add(new THREE.Mesh(new THREE.TubeGeometry(tine1, 10, 0.052, 7, false), antlerMat));

      const tine2 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 1.42, 2.76, 0.06),
        new THREE.Vector3(side * 1.98, 2.92, -0.02),
        new THREE.Vector3(side * 2.24, 3.22, 0.04),
      ]);
      aGroup.add(new THREE.Mesh(new THREE.TubeGeometry(tine2, 10, 0.046, 7, false), antlerMat));

      // Glowing crystal star tip
      const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), antlerMat);
      tip.position.set(side * 1.82, 3.48, 0.18);
      aGroup.add(tip);
      return aGroup;
    };
    bodyGroup.add(buildAntlerSide(-1), buildAntlerSide(1));

    // Crown halo floating above head
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x62ffda,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.045, 8, 28), haloMat);
    halo.position.set(0, 2.48, 0);
    halo.rotation.x = Math.PI * 0.46;
    bodyGroup.add(halo);

    // 4. Four undulating trailing aurora ribbons flowing behind/below the guardian
    const ribbonMats: THREE.ShaderMaterial[] = [];
    const ribbonAngles = [-0.85, -0.28, 0.28, 0.85];
    for (let i = 0; i < ribbonAngles.length; i++) {
      const rGeo = new THREE.PlaneGeometry(0.46, 3.6, 4, 18);
      rGeo.translate(0, -1.8, 0);
      const rMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: i * 1.55 },
        },
        vertexShader: `
          uniform float uTime;
          uniform float uPhase;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec3 p = position;
            float tail = 1.0 - uv.y;
            p.x += sin(tail * 5.2 - uTime * 3.8 + uPhase) * 0.42 * tail;
            p.z += cos(tail * 4.4 - uTime * 3.1 + uPhase) * 0.34 * tail;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uPhase;
          varying vec2 vUv;
          void main() {
            float edgeX = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
            float fadeY = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
            vec3 c1 = vec3(0.16, 1.12, 0.72);
            vec3 c2 = vec3(0.22, 0.92, 1.25);
            vec3 c3 = vec3(0.95, 0.36, 0.95);
            float t = fract(vUv.y * 1.2 + uTime * 0.28 + uPhase * 0.14);
            vec3 col = mix(mix(c1, c2, smoothstep(0.0, 0.5, t)), c3, smoothstep(0.45, 0.95, t));
            gl_FragColor = vec4(col, edgeX * fadeY * 0.78);
          }
        `,
      });
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.position.set(Math.sin(ribbonAngles[i]) * 0.72, -0.35, -0.35 - Math.abs(i - 1.5) * 0.12);
      rMesh.rotation.z = ribbonAngles[i] * 0.32;
      bodyGroup.add(rMesh);
      ribbonMats.push(rMat);
    }

    // 5. Inner Swirling Stardust Ring (carries 3 orbiting stardust shield prism blockers)
    const innerRingGroup = new THREE.Group();
    innerRingGroup.position.set(0, 0.35, 0);
    innerRingGroup.rotation.set(0.42, 0.0, 0.26);
    group.add(innerRingGroup);

    const ringMatInner = new THREE.MeshBasicMaterial({
      color: 0x38f2ff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const innerRadius = 2.45;
    const innerTorus = new THREE.Mesh(new THREE.TorusGeometry(innerRadius, 0.075, 10, 48), ringMatInner);
    innerRingGroup.add(innerTorus);

    // 3 orbiting stardust shield blocker prisms on the inner ring (test snowball timing & accuracy)
    const blockerNodes: Array<{ mesh: THREE.Mesh; angle: number; radius: number }> = [];
    const blockerGeo = new THREE.OctahedronGeometry(0.42, 0);
    const blockerMat = new THREE.MeshStandardMaterial({
      color: 0xc2f6ff,
      emissive: new THREE.Color(0x9b5cff),
      emissiveIntensity: 1.35,
      roughness: 0.12,
      metalness: 0.35,
    });
    for (let i = 0; i < 3; i++) {
      const angle = (i / 3) * Math.PI * 2;
      const bMesh = new THREE.Mesh(blockerGeo, blockerMat);
      bMesh.scale.set(1.25, 0.75, 0.75);
      bMesh.position.set(Math.cos(angle) * innerRadius, Math.sin(angle) * innerRadius, 0);
      innerRingGroup.add(bMesh);
      blockerNodes.push({ mesh: bMesh, angle, radius: innerRadius });
    }

    // Orbiting stardust sparkles along inner ring
    const moteGeo = new THREE.OctahedronGeometry(0.11, 0);
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const mote = new THREE.Mesh(moteGeo, ringMatInner);
      mote.position.set(
        Math.cos(ang) * (innerRadius + (i % 2 === 0 ? 0.16 : -0.16)),
        Math.sin(ang) * (innerRadius + (i % 2 === 0 ? 0.16 : -0.16)),
        (i % 3 - 1) * 0.12,
      );
      innerRingGroup.add(mote);
    }

    // 6. Outer Swirling Stardust Ring (carries 3 glowing Golden-Cyan Weak-Point Star Nodes!)
    const outerRingGroup = new THREE.Group();
    outerRingGroup.position.set(0, 0.35, 0);
    outerRingGroup.rotation.set(-0.36, 0.0, -0.32);
    group.add(outerRingGroup);

    const ringMatOuter = new THREE.MeshBasicMaterial({
      color: 0xff62e0,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const outerRadius = 3.35;
    const outerTorus = new THREE.Mesh(new THREE.TorusGeometry(outerRadius, 0.065, 10, 56), ringMatOuter);
    outerRingGroup.add(outerTorus);

    const weakNodes: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshStandardMaterial;
      angle: number;
      radius: number;
    }> = [];
    const weakGeo = new THREE.OctahedronGeometry(0.46, 0);
    for (let i = 0; i < 3; i++) {
      const angle = (i / 3) * Math.PI * 2 + 0.5;
      const wMat = new THREE.MeshStandardMaterial({
        color: 0xfff6c2,
        emissive: new THREE.Color(0xffd44d),
        emissiveIntensity: 1.9,
        roughness: 0.1,
        metalness: 0.35,
      });
      const wMesh = new THREE.Mesh(weakGeo, wMat);
      wMesh.position.set(Math.cos(angle) * outerRadius, Math.sin(angle) * outerRadius, 0);
      outerRingGroup.add(wMesh);
      weakNodes.push({ mesh: wMesh, mat: wMat, angle, radius: outerRadius });
    }

    return {
      group,
      bodyGroup,
      coreMesh,
      coreMat,
      mantleMat,
      antlerMat,
      ribbonMats,
      innerRingGroup,
      outerRingGroup,
      ringMatInner,
      ringMatOuter,
      weakNodes,
      blockerNodes,
    };
  }

  /** Emits luminous color-shifting aurora stardust trail particles behind the gliding Aurora Spirit Guardian */
  spawnAuroraGuardianTrailParticle(pos: THREE.Vector3): void {
    if (this.particles.length > 340) return;
    const startPhase = (performance.now() * 0.0028 + Math.random() * 1.4) % 4;
    const col = this.sampleAuroraColor(startPhase, new THREE.Color()).multiplyScalar(1.42);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(this.particleGeoSpark, mat);
    mesh.position.set(
      pos.x + (Math.random() - 0.5) * 2.2,
      pos.y + (Math.random() - 0.5) * 1.9,
      pos.z + (Math.random() - 0.5) * 1.2,
    );
    const scale = 0.85 + Math.random() * 0.95;
    mesh.scale.setScalar(scale);
    this.scene.add(mesh);

    this.particles.push({
      mesh,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 1.4,
        0.5 + Math.random() * 1.1,
        (Math.random() - 0.5) * 1.0,
      ),
      rotVel: new THREE.Vector3(4, 6, 5),
      age: 0,
      maxAge: 0.65 + Math.random() * 0.45,
      gravity: -0.45,
      baseScale: scale,
      auroraPhase: startPhase,
      auroraSpeed: 2.8 + Math.random() * 1.2,
      twinklePhase: Math.random() * Math.PI * 2,
    });
  }

  /** Shimmering stardust deflection burst when a snowball clips the Guardian's swirling stardust ring */
  spawnAuroraRingDeflectBurst(pos: THREE.Vector3): void {
    this.spawnShockwave(pos, 2.8, 0x9b5cff);
    const count = 14;
    const basePhase = performance.now() * 0.004;
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 360) break;
      const startPhase = basePhase + (i / count) * 4.0;
      const col = this.sampleAuroraColor(startPhase, new THREE.Color()).multiplyScalar(1.45);
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.particleGeoSpark, mat);
      mesh.position.copy(pos);
      const scale = 0.9 + Math.random() * 0.7;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);
      const ang = (i / count) * Math.PI * 2;
      const spd = 5.0 + Math.random() * 5.0;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(ang) * spd, Math.sin(ang) * spd + 1.5, (Math.random() - 0.5) * 4.0),
        rotVel: new THREE.Vector3(8, 12, 9),
        age: 0,
        maxAge: 0.45 + Math.random() * 0.25,
        gravity: 3.5,
        baseScale: scale,
        auroraPhase: startPhase,
        auroraSpeed: 3.6,
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  /** Celebratory Aurora Burst when the Aurora Spirit Guardian is defeated */
  spawnAuroraGuardianDefeatBurst(pos: THREE.Vector3): void {
    this.spawnShockwave(pos, 11.5, 0x24ff9c);
    this.spawnShockwave(pos, 8.8, 0x26e8ff);
    this.spawnShockwave(pos, 6.2, 0xff5ce6);

    const count = 52;
    const basePhase = performance.now() * 0.0035;
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 380) break;
      const startPhase = basePhase + (i / count) * 4.0;
      const col = this.sampleAuroraColor(startPhase, new THREE.Color()).multiplyScalar(1.5);
      const isPrism = i % 3 === 0;
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(isPrism ? this.particleGeoCrystalPrism : this.particleGeoSpark, mat);
      mesh.position.copy(pos);
      const scale = isPrism ? 1.15 + Math.random() * 0.9 : 1.0 + Math.random() * 0.9;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);

      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.28) * Math.PI;
      const spd = 6.5 + Math.random() * 11.5;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(theta) * Math.cos(phi) * spd,
          Math.sin(phi) * spd + 3.4,
          Math.sin(theta) * Math.cos(phi) * spd,
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
        ),
        age: 0,
        maxAge: 0.85 + Math.random() * 0.55,
        gravity: 4.2,
        baseScale: scale,
        auroraPhase: startPhase,
        auroraSpeed: 3.4,
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  /** Celebratory aurora crystal wave-clear burst across the mid-arena */
  spawnCrystalChallengeCompleteBurst(pos: THREE.Vector3): void {
    this.spawnShockwave(pos, 10.5, 0x52ffba);
    this.spawnShockwave(pos, 7.2, 0xffd44d);
    this.spawnVolatileCrystalShatter(pos);
  }

  /** Kicks up a lively plume of snow particles behind a rolling snowball hazard */
  spawnRollingSnowTrail(pos: THREE.Vector3, radius: number): void {
    if (this.particles.length > 290) return;
    const count = 2;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xf4fbff,
        roughness: 0.82,
        transparent: true,
        opacity: 0.88,
      });
      const mesh = new THREE.Mesh(this.particleGeoSnow, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * radius * 0.9,
        pos.y - radius * 0.6 + Math.random() * 0.35,
        pos.z + (Math.random() - 0.5) * radius * 0.6,
      );
      const scale = (0.85 + Math.random() * 0.9) * Math.max(0.8, radius);
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 2.2,
          1.8 + Math.random() * 2.4,
          (Math.random() - 0.5) * 1.8,
        ),
        rotVel: new THREE.Vector3(4, 6, 5),
        age: 0,
        maxAge: 0.42 + Math.random() * 0.25,
        gravity: 9.5,
        baseScale: scale,
      });
    }
  }

  /** Emits swirling frost energy particles converging into the Giant Yeti's boulder during wind-up */
  spawnYetiWindupParticle(targetPos: THREE.Vector3): void {
    if (this.particles.length > 290) return;
    const mat = new THREE.MeshBasicMaterial({
      color: Math.random() < 0.5 ? 0x9ef8ff : 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.particleGeoSpark, mat);
    const angle = Math.random() * Math.PI * 2;
    const dist = 1.6 + Math.random() * 1.2;
    const startX = targetPos.x + Math.cos(angle) * dist;
    const startY = targetPos.y + (Math.random() - 0.4) * 1.8;
    const startZ = targetPos.z + Math.sin(angle) * dist;
    mesh.position.set(startX, startY, startZ);
    const scale = 0.8 + Math.random() * 0.7;
    mesh.scale.setScalar(scale);
    this.scene.add(mesh);

    const toCenter = new THREE.Vector3(
      targetPos.x - startX,
      targetPos.y - startY,
      targetPos.z - startZ,
    ).multiplyScalar(2.4);
    this.particles.push({
      mesh,
      vel: toCenter,
      rotVel: new THREE.Vector3(7, 9, 6),
      age: 0,
      maxAge: 0.36,
      gravity: 0,
      baseScale: scale,
    });
  }

  projectToScreen(worldPos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const v = worldPos.clone().project(this.camera);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z < 1.0 && v.z > -1.0,
    };
  }

  resize(): void {
    const w = Math.max(320, this.canvas.parentElement?.clientWidth || window.innerWidth);
    const h = Math.max(240, this.canvas.parentElement?.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.isCoarsePointer ? 2.0 : 2.5);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(
      Math.max(128, Math.floor(w * 0.5)),
      Math.max(128, Math.floor(h * 0.5)),
    );
    if (this.dustMotesMat) {
      this.dustMotesMat.uniforms.uPixelRatio.value = dpr;
    }
    const viewportScale = Math.max(0.5, (Math.min(w, h) * dpr) / 720);
    if (this.chimneySmokeMat) {
      this.chimneySmokeMat.uniforms.uViewportScale.value = viewportScale;
    }
    if (this.frostBreathMat) {
      this.frostBreathMat.uniforms.uViewportScale.value = viewportScale;
    }
    if (this.frostBreathCrystalMat) {
      this.frostBreathCrystalMat.uniforms.uViewportScale.value = viewportScale;
    }
  }

  /** Updates the first-person mitten & cuff colors to match the equipped holiday costume */
  setAvatarCostume(costumeId: AvatarCostumeId): void {
    const def = AVATAR_COSTUME_MAP.get(costumeId);
    if (!def || !this.gloveMat || !this.cuffMat) return;
    this.gloveMat.color.setHex(def.gloveHex);
    this.cuffMat.color.setHex(def.cuffHex);
  }

  /** Returns normalized blizzard visibility drop in [0, 1] combining fog density & storm intensity */
  getBlizzardVisibilityDrop(): number {
    if (this.blizzardIntensity <= 0.002) return 0;
    const stormFogDensity = Math.max(this.baseFogDensity * 2.6, 0.028);
    const fogSpan = Math.max(0.001, stormFogDensity - this.baseFogDensity);
    const fogFrac = THREE.MathUtils.clamp((this.fog.density - this.baseFogDensity) / fogSpan, 0, 1);
    return THREE.MathUtils.clamp(this.blizzardIntensity * 0.55 + fogFrac * 0.45, 0, 1);
  }

  /**
   * Captures a clean snapshot of the 3D scene onto an offscreen 2D canvas.
   * When forceAurora is true, temporarily unveils the Aurora Borealis night skybox for the photo!
   */
  capturePhotoSnapshot(forceAurora: boolean): HTMLCanvasElement {
    if (!this.photoAuroraSaved) {
      this.photoAuroraSaved = {
        aurora: this.skyMat.uniforms.uAuroraStrength.value as number,
        night: this.skyMat.uniforms.uNightBlend.value as number,
        fogColor: this.fog.color.clone(),
        hemiColor: this.hemiLight.color.clone(),
        sunColor: this.sunLight.color.clone(),
        viewmodelVisible: this.viewmodelGroup.visible,
        companionVisible: this.companionGroup.visible,
      };
    }

    if (forceAurora) {
      this.skyMat.uniforms.uAuroraStrength.value = 1.0;
      this.skyMat.uniforms.uNightBlend.value = 0.92;
      this.fog.color.copy(this.auroraNightFogColor);
      this.hemiLight.color.setHex(0x62f0d4);
      this.sunLight.color.setHex(0xc8f0ff);
    } else if (this.photoAuroraSaved) {
      this.skyMat.uniforms.uAuroraStrength.value = this.photoAuroraSaved.aurora;
      this.skyMat.uniforms.uNightBlend.value = this.photoAuroraSaved.night;
      this.fog.color.copy(this.photoAuroraSaved.fogColor);
      this.hemiLight.color.copy(this.photoAuroraSaved.hemiColor);
      this.sunLight.color.copy(this.photoAuroraSaved.sunColor);
    }

    // Hide held hand/snowball, companion, and breath overlay during photo capture so the landscape & Aurora sky shine cleanly
    this.viewmodelGroup.visible = false;
    this.companionGroup.visible = false;
    this.frostBreathGroup.visible = false;
    this.composer.render();

    const gl = this.renderer.getContext();
    const glW = gl.drawingBufferWidth || this.canvas.width || 960;
    const glH = gl.drawingBufferHeight || this.canvas.height || 540;

    const snap = document.createElement('canvas');
    snap.width = glW;
    snap.height = glH;
    const ctx = snap.getContext('2d');
    if (ctx) {
      try {
        const pixels = new Uint8Array(glW * glH * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, glW, glH, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

        // Flip Y from WebGL bottom-left origin to 2D Canvas top-left origin
        const imgData = ctx.createImageData(glW, glH);
        const dst = imgData.data;
        const rowBytes = glW * 4;
        for (let y = 0; y < glH; y++) {
          const srcOffset = (glH - 1 - y) * rowBytes;
          const dstOffset = y * rowBytes;
          dst.set(pixels.subarray(srcOffset, srcOffset + rowBytes), dstOffset);
        }
        // Ensure fully opaque alpha so Polaroid background never bleeds through
        for (let i = 3; i < dst.length; i += 4) {
          dst[i] = 255;
        }
        ctx.putImageData(imgData, 0, 0);
      } catch {
        ctx.drawImage(this.canvas, 0, 0, glW, glH);
      }
    }
    return snap;
  }

  /** Restores atmosphere & viewmodel visibility after closing AR Photo Mode */
  restorePhotoAtmosphere(): void {
    if (!this.photoAuroraSaved) return;
    this.skyMat.uniforms.uAuroraStrength.value = this.photoAuroraSaved.aurora;
    this.skyMat.uniforms.uNightBlend.value = this.photoAuroraSaved.night;
    this.fog.color.copy(this.photoAuroraSaved.fogColor);
    this.hemiLight.color.copy(this.photoAuroraSaved.hemiColor);
    this.sunLight.color.copy(this.photoAuroraSaved.sunColor);
    this.viewmodelGroup.visible = this.photoAuroraSaved.viewmodelVisible;
    this.companionGroup.visible = this.photoAuroraSaved.companionVisible;
    this.photoAuroraSaved = null;
    this.composer.render();
  }

  render(): void {
    this.composer.render();
  }
}
