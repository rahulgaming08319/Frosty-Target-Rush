import { PowerUpKind } from './types';

export type SfxKey =
  | 'sfx_throw'
  | 'sfx_splat'
  | 'sfx_hit'
  | 'sfx_bullseye'
  | 'sfx_combo'
  | 'sfx_alert'
  | 'sfx_miss'
  | 'sfx_finish'
  | 'sfx_ui'
  | 'sfx_yeti_pound'
  | 'sfx_boulder_impact'
  | 'sfx_shield_activate'
  | 'sfx_shield_deflect'
  | 'yeti_roar'
  | 'yeti_hurl'
  | 'yeti_pound';

const SFX_ASSET_PATHS: Record<SfxKey, string> = {
  sfx_throw: 'assets/audio/sfx_throw.wav',
  sfx_splat: 'assets/audio/sfx_splat.wav',
  sfx_hit: 'assets/audio/sfx_hit.wav',
  sfx_bullseye: 'assets/audio/sfx_bullseye.wav',
  sfx_combo: 'assets/audio/sfx_combo.wav',
  sfx_alert: 'assets/audio/sfx_alert.wav',
  sfx_miss: 'assets/audio/sfx_miss.wav',
  sfx_finish: 'assets/audio/sfx_finish.wav',
  sfx_ui: 'assets/audio/sfx_ui.wav',
  sfx_yeti_pound: 'assets/audio/sfx_yeti_pound.wav',
  sfx_boulder_impact: 'assets/audio/sfx_boulder_impact.wav',
  sfx_shield_activate: 'assets/audio/sfx_shield_activate.wav',
  sfx_shield_deflect: 'assets/audio/sfx_shield_deflect.wav',
  yeti_roar: 'assets/audio/yeti_roar.mp3',
  yeti_hurl: 'assets/audio/yeti_hurl.mp3',
  yeti_pound: 'assets/audio/yeti_pound.mp3',
};

export class AudioController {
  private ctx: AudioContext | null = null;
  private buffers = new Map<SfxKey, AudioBuffer>();
  private noiseBuffer: AudioBuffer | null = null;
  private activeYetiVoiceSource: AudioBufferSourceNode | null = null;
  private lastYetiVoiceMs = 0;
  private bgmGain: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private bgmTimerId: number | null = null;
  private bgmNextNoteTime = 0;
  private bgmStep = 0;
  private gameplayMusicActive = false;
  private frostClockMusicMode = false;
  private unlocked = false;
  private userMuted = false;
  private systemMuted = false;
  private systemPaused = false;
  private loadingStarted = false;

  private get muted(): boolean {
    return this.userMuted || this.systemMuted || this.systemPaused;
  }
  private lastAnnounceMs = 0;
  private preferredVoice: SpeechSynthesisVoice | null = null;
  private voiceInitDone = false;

  // Continuous spatial atmospheric winter wind & alpine gale howling loop nodes
  private windLoopBuffer: AudioBuffer | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windRumbleFilter: BiquadFilterNode | null = null;
  private windRumbleGain: GainNode | null = null;
  private windLowFilter: BiquadFilterNode | null = null;
  private windHowlFilter: BiquadFilterNode | null = null;
  private windHighFilter: BiquadFilterNode | null = null;
  private windLowGain: GainNode | null = null;
  private windHowlGain: GainNode | null = null;
  private windHighGain: GainNode | null = null;
  private windBodyPanner: StereoPannerNode | null = null;
  private windHowlPanner: StereoPannerNode | null = null;
  private windCompressor: DynamicsCompressorNode | null = null;
  private windMasterGain: GainNode | null = null;
  private windLfoA: OscillatorNode | null = null;
  private windLfoB: OscillatorNode | null = null;
  private windHowlLfo: OscillatorNode | null = null;
  private windHowlLfoGain: GainNode | null = null;
  private windPanLfo: OscillatorNode | null = null;
  private windPanLfoGain: GainNode | null = null;
  private windStarted = false;
  private lastWindSigned = 0;
  private lastWindStrength = 0;
  private lastBlizzardIntensity = 0;
  private lastRushIntensity = 0;
  private lastWindSpike = 0;
  private lastIsEndless = false;
  private lastWindActive = false;
  private lastWindAudioIntensity = 0;
  private lastWindAudioPan = 0;
  private lastGustMs = 0;
  private lastRushWhistleMs = 0;
  private lastFootstepMs = 0;
  private lastFrostFlourishMs = 0;

  // Original upbeat winter chiptune melody in F major (128 sixteenth-note steps = 8 bars)
  // MIDI note numbers (0 = rest). Bright, bouncy sleigh-arcade winter theme.
  private static readonly LEAD_NOTES: number[] = [
    // Bar 1 (Fmaj)
    77, 0, 81, 0, 84, 0, 81, 0, 86, 0, 84, 0, 81, 0, 77, 0,
    // Bar 2 (Dm7)
    74, 0, 77, 0, 81, 0, 77, 0, 84, 0, 81, 0, 79, 0, 0, 0,
    // Bar 3 (Bbmaj)
    70, 0, 74, 0, 77, 0, 81, 0, 82, 0, 81, 0, 77, 0, 74, 0,
    // Bar 4 (C7)
    72, 0, 76, 0, 79, 0, 82, 0, 84, 0, 0, 0, 79, 0, 0, 0,
    // Bar 5 (Am7 -> Dm7)
    81, 0, 84, 0, 88, 0, 86, 0, 84, 0, 81, 0, 77, 0, 81, 0,
    // Bar 6 (Gm7)
    79, 0, 82, 0, 86, 0, 84, 0, 82, 0, 79, 0, 74, 0, 0, 0,
    // Bar 7 (Bbmaj -> C7)
    77, 0, 79, 0, 81, 0, 82, 0, 84, 0, 86, 0, 88, 0, 84, 0,
    // Bar 8 (Fmaj turnaround)
    89, 0, 84, 0, 81, 0, 77, 0, 84, 0, 0, 0, 0, 0, 0, 0,
  ];

  // Sparkling winter arpeggio chords per bar (8 bars x 4 chord tones)
  private static readonly ARP_CHORDS: number[][] = [
    [65, 69, 72, 77], // Fmaj
    [62, 65, 69, 72], // Dm7
    [58, 62, 65, 69], // Bbmaj7
    [60, 64, 67, 70], // C7
    [57, 60, 64, 69], // Am
    [55, 58, 62, 65], // Gm7
    [58, 62, 65, 70], // Bb / C
    [65, 69, 72, 77], // Fmaj
  ];

  // Bouncy octave bass roots per bar (MIDI)
  private static readonly BASS_ROOTS: number[] = [
    41, // F2
    38, // D2
    46, // Bb2
    48, // C3
    45, // A2
    43, // G2
    46, // Bb2
    41, // F2
  ];

  constructor(initialMuted = false) {
    this.userMuted = initialMuted;
  }

  private midiToFreq(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.ensureBgmBus(this.ctx);
      return this.ctx;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
      this.ensureBgmBus(this.ctx);
    } catch {
      return null;
    }
    return this.ctx;
  }

  private ensureBgmBus(ctx: AudioContext): void {
    if (this.bgmGain && this.bgmFilter) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = this.frostClockMusicMode ? 1900 : 3800;
    filter.Q.value = this.frostClockMusicMode ? 3.2 : 0.7;

    const gain = ctx.createGain();
    gain.gain.value = this.muted || !this.gameplayMusicActive ? 0.0001 : 0.22;

    filter.connect(gain);
    gain.connect(ctx.destination);
    this.bgmFilter = filter;
    this.bgmGain = gain;
  }

  private preloadSfx(ctx: AudioContext): void {
    if (this.loadingStarted) return;
    this.loadingStarted = true;
    for (const [key, path] of Object.entries(SFX_ASSET_PATHS) as Array<[SfxKey, string]>) {
      fetch(path)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
        .then((buf) => {
          if (buf) this.buffers.set(key, buf);
        })
        .catch(() => {
          // Non-fatal in headless or restricted environments
        });
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  unlockAndStartBgm(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (ctx) {
      this.preloadSfx(ctx);
      this.ensureWinterWindLoop(ctx);
      this.syncWindGain();
      if (this.gameplayMusicActive && !this.muted) {
        this.startChiptuneLoop();
      }
    }
  }

  /** Starts or stops the upbeat procedural chiptune winter melody during active gameplay */
  setGameplayMusicActive(active: boolean): void {
    this.gameplayMusicActive = active;
    if (active && this.unlocked && !this.muted) {
      this.startChiptuneLoop();
    } else if (!active) {
      this.stopChiptuneLoop();
    }
    this.syncBgmGain();
  }

  /** Shifts the chiptune BGM to a crystalline music-box shimmer during Frost Clock timer freeze */
  setFrostClockMusicMode(frozen: boolean): void {
    if (this.frostClockMusicMode === frozen) return;
    this.frostClockMusicMode = frozen;
    if (this.ctx && this.bgmFilter) {
      const now = this.ctx.currentTime;
      this.bgmFilter.frequency.cancelScheduledValues(now);
      this.bgmFilter.frequency.setTargetAtTime(frozen ? 1850 : 3800, now, 0.08);
      this.bgmFilter.Q.cancelScheduledValues(now);
      this.bgmFilter.Q.setTargetAtTime(frozen ? 3.0 : 0.7, now, 0.08);
    }
  }

  private syncBgmGain(): void {
    if (!this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const target = !this.muted && this.gameplayMusicActive && this.unlocked ? 0.22 : 0.0001;
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setTargetAtTime(target, now, 0.04);
  }

  private startChiptuneLoop(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmFilter) return;
    this.syncBgmGain();
    if (this.bgmTimerId !== null) return;

    this.bgmNextNoteTime = ctx.currentTime + 0.05;
    this.bgmTimerId = window.setInterval(() => {
      this.scheduleChiptuneSteps();
    }, 25);
  }

  private stopChiptuneLoop(): void {
    if (this.bgmTimerId !== null) {
      window.clearInterval(this.bgmTimerId);
      this.bgmTimerId = null;
    }
    this.syncBgmGain();
  }

  private scheduleChiptuneSteps(): void {
    if (!this.ctx || !this.bgmFilter || this.muted || !this.gameplayMusicActive) return;
    if (this.ctx.state !== 'running') return;

    const bpm = this.frostClockMusicMode ? 116 : 138;
    const stepDuration = 60 / bpm / 4; // 16th-note duration
    const lookahead = 0.12;

    // Prevent runaway catch-up if tab was backgrounded
    if (this.bgmNextNoteTime < this.ctx.currentTime - 0.2) {
      this.bgmNextNoteTime = this.ctx.currentTime + 0.03;
    }

    while (this.bgmNextNoteTime < this.ctx.currentTime + lookahead) {
      this.scheduleSingleChiptuneStep(this.ctx, this.bgmStep, this.bgmNextNoteTime, stepDuration);
      this.bgmStep = (this.bgmStep + 1) % AudioController.LEAD_NOTES.length;
      this.bgmNextNoteTime += stepDuration;
    }
  }

  private scheduleSingleChiptuneStep(
    ctx: AudioContext,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    const dest = this.bgmFilter;
    if (!dest) return;

    const bar = Math.floor(step / 16) % AudioController.ARP_CHORDS.length;
    const inBar = step % 16;

    // 1. Lead channel: crisp winter chiptune square wave
    const leadMidi = AudioController.LEAD_NOTES[step];
    if (leadMidi > 0) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = this.frostClockMusicMode ? 'triangle' : 'square';
      const freq = this.midiToFreq(leadMidi + (this.frostClockMusicMode ? 12 : 0));
      osc.frequency.setValueAtTime(freq, time);
      const dur = stepDur * 1.65;
      g.gain.setValueAtTime(0.0005, time);
      g.gain.linearRampToValueAtTime(this.frostClockMusicMode ? 0.16 : 0.13, time + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, time + dur);
      osc.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.015);
    }

    // 2. Sparkling winter sleigh-bell arpeggio channel (triangle) on every 8th/16th
    if (inBar % 2 === 0) {
      const chord = AudioController.ARP_CHORDS[bar];
      const arpMidi = chord[(inBar / 2) % chord.length];
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this.midiToFreq(arpMidi), time);
      const dur = stepDur * 1.4;
      g.gain.setValueAtTime(0.0005, time);
      g.gain.linearRampToValueAtTime(0.095, time + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, time + dur);
      osc.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.015);
    }

    // 3. Bouncy octave bassline on 8th-note grid (suppressed slightly during Frost Clock)
    if (inBar % 2 === 0 && !this.frostClockMusicMode) {
      const rootMidi = AudioController.BASS_ROOTS[bar];
      const bassMidi = inBar % 4 === 2 ? rootMidi + 12 : rootMidi;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this.midiToFreq(bassMidi), time);
      const dur = stepDur * 1.6;
      g.gain.setValueAtTime(0.0005, time);
      g.gain.linearRampToValueAtTime(0.24, time + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, time + dur);
      osc.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.015);
    }

    // 4. Crisp chiptune sleigh percussion: soft kick on beats 1 & 3, snowy hi-hat on offbeats
    if (!this.frostClockMusicMode && (inBar === 0 || inBar === 8)) {
      const kick = ctx.createOscillator();
      const kg = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(145, time);
      kick.frequency.exponentialRampToValueAtTime(48, time + 0.085);
      kg.gain.setValueAtTime(0.22, time);
      kg.gain.exponentialRampToValueAtTime(0.001, time + 0.095);
      kick.connect(kg);
      kg.connect(dest);
      kick.start(time);
      kick.stop(time + 0.11);
    }

    if (inBar % 4 === 2) {
      const hat = ctx.createBufferSource();
      hat.buffer = this.getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(5200, time);
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.042, time);
      hg.gain.exponentialRampToValueAtTime(0.0008, time + 0.045);
      hat.connect(hp);
      hp.connect(hg);
      hg.connect(dest);
      hat.start(time);
      hat.stop(time + 0.05);
    }
  }

  setMuted(muted: boolean): void {
    this.userMuted = muted;
    this.applyEffectiveAudioState();
  }

  /**
   * Controlled exclusively by YouTube Playables SDK (isAudioEnabled / onAudioEnabledChange).
   * Does not overwrite the player's own mute preference.
   */
  setSystemMuted(muted: boolean): void {
    this.systemMuted = muted;
    this.applyEffectiveAudioState();
  }

  /**
   * Controlled by YouTube Playables onPause / onResume or tab visibility changes.
   * Suspends AudioContext so zero audio leaks while paused or in background.
   */
  setSystemPaused(paused: boolean): void {
    this.systemPaused = paused;
    this.applyEffectiveAudioState();
    if (this.ctx) {
      if (paused) {
        if (this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      } else if (!this.muted && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
  }

  private applyEffectiveAudioState(): void {
    if (this.muted) {
      this.stopChiptuneLoop();
      if (this.activeYetiVoiceSource) {
        try {
          this.activeYetiVoiceSource.stop();
        } catch {
          // Ignore
        }
        this.activeYetiVoiceSource = null;
      }
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // Ignore
      }
    } else if (this.gameplayMusicActive && this.unlocked) {
      this.startChiptuneLoop();
    }
    this.syncBgmGain();
    this.syncWindGain();
  }

  isMuted(): boolean {
    return this.muted;
  }

  isUserMuted(): boolean {
    return this.userMuted;
  }

  isSystemMuted(): boolean {
    return this.systemMuted;
  }

  toggleMute(): boolean {
    this.setMuted(!this.userMuted);
    if (!this.muted) {
      this.play('sfx_ui', 0.5);
    }
    return this.muted;
  }

  play(key: SfxKey, volume = 0.65, detune = 0): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const buf = this.buffers.get(key);
    if (!buf) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      if (detune !== 0) {
        src.detune.value = detune;
      }
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, volume));
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    } catch {
      // Ignore audio errors
    }
  }

  /** Crystalline ascending chime when collecting a power-up orb */
  playPowerUpCollect(kind: PowerUpKind): void {
    if (kind === 'frost_clock') {
      this.playFrostClockFreeze();
      return;
    }
    if (kind === 'ice_shield') {
      this.playIceShieldActivate();
      return;
    }
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes =
        kind === 'explosive_ice'
          ? [587.33, 739.99, 880, 1174.66, 1479.98]
          : [523.25, 659.25, 783.99, 1046.5, 1318.51];

      notes.forEach((freq, idx) => {
        const t0 = now + idx * 0.048;
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        overtone.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        overtone.frequency.setValueAtTime(freq * 2, t0);

        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.11, t0 + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.28);

        osc.connect(gain);
        overtone.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        overtone.start(t0);
        osc.stop(t0 + 0.3);
        overtone.stop(t0 + 0.3);
      });
    } catch {
      // Ignore
    }
  }

  /** Crisp icy time-freeze clock-stop + chime + shimmer sweep when Frost Clock activates */
  playFrostClockFreeze(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;

      // Crisp metallic clockwork stop "CLACK"
      const clickOsc = ctx.createOscillator();
      const clickGain = ctx.createGain();
      clickOsc.type = 'square';
      clickOsc.frequency.setValueAtTime(2200, now);
      clickOsc.frequency.exponentialRampToValueAtTime(640, now + 0.035);
      clickGain.gain.setValueAtTime(0.14, now);
      clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      clickOsc.connect(clickGain);
      clickGain.connect(ctx.destination);
      clickOsc.start(now);
      clickOsc.stop(now + 0.05);

      // Crystalline sparkling ascending ice chord
      const chimeFreqs = [1396.91, 1760.0, 2093.0, 2637.02, 3135.96, 3520.0];
      chimeFreqs.forEach((freq, i) => {
        const t0 = now + 0.015 + i * 0.036;
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        overtone.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.015, t0 + 0.44);
        overtone.frequency.setValueAtTime(freq * 1.5, t0);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.088, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.48);
        osc.connect(g);
        overtone.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        overtone.start(t0);
        osc.stop(t0 + 0.5);
        overtone.stop(t0 + 0.5);
      });

      // Deep time-stop bass drop sweep
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(290, now);
      sub.frequency.exponentialRampToValueAtTime(58, now + 0.46);
      subGain.gain.setValueAtTime(0.24, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.52);

      // High-frequency frost crystallization hiss
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3600, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.11, now + 0.035);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);
      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.44);
    } catch {
      // Ignore
    }
  }

  /** Dramatic howling arctic gale + crystalline synth swell when Blizzard Storm begins */
  playBlizzardStormStart(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;

      // Sweeping filtered wind howl
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      noise.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(320, now);
      bp.frequency.exponentialRampToValueAtTime(1450, now + 0.55);
      bp.frequency.exponentialRampToValueAtTime(620, now + 1.35);
      bp.Q.value = 3.2;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.22, now + 0.25);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 1.5);

      // Bold 2X alert dual-tone brassy shimmer
      [587.33, 880.0, 1174.66].forEach((freq, i) => {
        const t0 = now + 0.08 + i * 0.075;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2400;
        osc.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.065, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.42);
        osc.connect(lp);
        lp.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.45);
      });
    } catch {
      // Ignore
    }
  }

  /** Subtle icy clockwork tick warning in the final seconds of Frost Clock freeze */
  playFrostClockTick(secondsLeft: number): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const pitch = secondsLeft <= 1 ? 1980 : 1640;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(pitch, now);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.72, now + 0.055);
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(0.09, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.075);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.085);
    } catch {
      // Ignore
    }
  }

  /** Crisp clockwork tick-out + warm sparkling thaw chime when Frost Clock freeze ends */
  playFrostClockThaw(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;

      // Crisp clock-release double tick-tock
      [1760, 2217.46].forEach((freq, i) => {
        const t0 = now + i * 0.042;
        const tick = ctx.createOscillator();
        const tg = ctx.createGain();
        tick.type = 'square';
        tick.frequency.setValueAtTime(freq, t0);
        tg.gain.setValueAtTime(0.06, t0);
        tg.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.032);
        tick.connect(tg);
        tg.connect(ctx.destination);
        tick.start(t0);
        tick.stop(t0 + 0.04);
      });

      // Sparkling thaw chime resuming normal time
      const notes = [880.0, 1046.5, 1318.51];
      notes.forEach((freq, i) => {
        const t0 = now + 0.06 + i * 0.055;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.06, t0 + 0.18);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.085, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.24);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.26);
      });
    } catch {
      // Ignore
    }
  }

  /** Bright metallic golden bell chime with resonant partials on Golden Bell hit */
  playGoldenBellChime(combo = 1): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const pitchBoost = 1 + Math.min(5, Math.max(0, combo - 1)) * 0.04;
      const fundamental = 1046.5 * pitchBoost;
      // Classic metallic bell inharmonic partial ratios
      const partials: Array<{ ratio: number; amp: number; decay: number }> = [
        { ratio: 1.0, amp: 0.15, decay: 0.72 },
        { ratio: 2.0, amp: 0.11, decay: 0.56 },
        { ratio: 2.756, amp: 0.075, decay: 0.42 },
        { ratio: 4.07, amp: 0.05, decay: 0.30 },
      ];

      for (const p of partials) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(fundamental * p.ratio, now);
        g.gain.setValueAtTime(0.0005, now);
        g.gain.linearRampToValueAtTime(p.amp, now + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0006, now + p.decay);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + p.decay + 0.02);
      }

      // Celebratory second chime shimmer
      const shimmerFreqs = [fundamental * 1.25, fundamental * 1.5];
      shimmerFreqs.forEach((f, idx) => {
        const t0 = now + 0.07 + idx * 0.055;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.07, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.35);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.38);
      });
    } catch {
      // Ignore
    }
  }

  /** Frosty shockwave detonation + crystalline shatter for Explosive Ice */
  playExplosiveIce(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(175, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 0.28);
      subGain.gain.setValueAtTime(0.28, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.34);

      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(2400, now);
      hp.frequency.exponentialRampToValueAtTime(900, now + 0.25);
      hp.Q.value = 1.2;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.22, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.3);

      const shardFreqs = [1396.91, 1760, 2093, 2637];
      shardFreqs.forEach((f, i) => {
        const t0 = now + 0.02 + i * 0.026;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.06, t0);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.22);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.24);
      });
    } catch {
      // Ignore
    }
  }

  /** Crisp ice-shield crack sound when hitting armored targets or ice cover */
  playArmorCrack(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const freqs = [1567.98, 2093.0, 2637.02];
      freqs.forEach((f, i) => {
        const t0 = now + i * 0.018;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 0.72, t0 + 0.14);
        g.gain.setValueAtTime(0.09, t0);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.15);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.16);
      });
    } catch {
      // Ignore
    }
  }

  /** Snappy staggered triple-whoosh for Multi-Split snowball volleys */
  playMultiSplitThrow(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const pitches = [620, 780, 960];
      pitches.forEach((baseFreq, i) => {
        const t0 = now + i * 0.028;
        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(baseFreq, t0);
        bp.frequency.exponentialRampToValueAtTime(baseFreq * 2.1, t0 + 0.09);
        bp.Q.value = 2.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.11, t0 + 0.018);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
        noise.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        noise.start(t0);
        noise.stop(t0 + 0.14);
      });
    } catch {
      // Ignore
    }
  }

  /** Musical harmonic flourish scaling with combo on target hits */
  playHitFlourish(combo: number, isBullseye: boolean): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
      const idx = Math.min(scale.length - 1, Math.max(0, combo - 1));
      const root = scale[idx];
      const chord = isBullseye ? [root, root * 1.25, root * 1.5] : [root, root * 1.5];

      chord.forEach((freq, i) => {
        const t0 = now + i * 0.022;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(isBullseye ? 0.095 : 0.065, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + (isBullseye ? 0.24 : 0.16));
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.26);
      });
    } catch {
      // Ignore
    }
  }

  /** Triumphant crystalline fanfare on level clear */
  playLevelClear(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        const t0 = now + i * 0.085;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.11, t0 + 0.016);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.36);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.38);
      });
    } catch {
      // Ignore
    }
  }

  /** Soft snowy thud on misses / ground impacts */
  playSnowThud(depthFactor = 0.5): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const volScale = 0.7 + (1 - Math.min(1, Math.max(0, depthFactor))) * 0.35;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
      g.gain.setValueAtTime(0.14 * volScale, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch {
      // Ignore
    }
  }

  /** Spatial stereo-sweeping alpine gale gust when wind shifts or spikes during storm phases */
  playWindGust(windDir = 0, intensity = 0.65): void {
    if (this.muted || !this.unlocked) return;
    const nowMs = performance.now();
    if (nowMs - this.lastGustMs < 520) return;
    this.lastGustMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const clamped = Math.max(0.25, Math.min(1.35, intensity));
      const dir = Math.abs(windDir) > 0.08 ? Math.sign(windDir) : Math.random() < 0.5 ? -1 : 1;
      const dur = 0.72 + clamped * 0.45;

      const noise = ctx.createBufferSource();
      noise.buffer = this.getWindLoopBuffer(ctx);
      noise.loop = true;

      // Primary resonant howling mid-band sweep
      const howlBp = ctx.createBiquadFilter();
      howlBp.type = 'bandpass';
      const baseFreq = 320 + clamped * 190 + Math.random() * 65;
      howlBp.frequency.setValueAtTime(baseFreq * 0.78, now);
      howlBp.frequency.exponentialRampToValueAtTime(baseFreq * 1.62, now + dur * 0.42);
      howlBp.frequency.exponentialRampToValueAtTime(baseFreq * 0.85, now + dur);
      howlBp.Q.setValueAtTime(3.6 + clamped * 3.4, now);

      // Secondary airy icy-whistle upper band
      const airyBp = ctx.createBiquadFilter();
      airyBp.type = 'bandpass';
      airyBp.frequency.setValueAtTime(1050 + clamped * 450, now);
      airyBp.frequency.exponentialRampToValueAtTime(1780 + clamped * 620, now + dur * 0.45);
      airyBp.frequency.exponentialRampToValueAtTime(920, now + dur);
      airyBp.Q.setValueAtTime(4.5 + clamped * 2.5, now);

      const howlGain = ctx.createGain();
      howlGain.gain.value = 0.78;
      const airyGain = ctx.createGain();
      airyGain.gain.value = 0.28 + clamped * 0.16;

      // Smooth attack & release envelope (zero clicks/pops)
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.055 * clamped, now + dur * 0.34);
      env.gain.exponentialRampToValueAtTime(0.0005, now + dur);

      noise.connect(howlBp);
      howlBp.connect(howlGain);
      howlGain.connect(env);

      noise.connect(airyBp);
      airyBp.connect(airyGain);
      airyGain.connect(env);

      // Spatial stereo pan sweep matching the alpine gale direction
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        const startPan = Math.max(-0.85, Math.min(0.85, -dir * 0.68));
        const endPan = Math.max(-0.85, Math.min(0.85, dir * 0.74));
        panner.pan.setValueAtTime(startPan, now);
        panner.pan.linearRampToValueAtTime(endPan, now + dur);
        env.connect(panner);
        panner.connect(this.windCompressor ?? ctx.destination);
      } else {
        env.connect(this.windCompressor ?? ctx.destination);
      }

      noise.start(now, Math.random() * 1.4);
      noise.stop(now + dur + 0.04);
    } catch {
      // Ignore
    }
  }

  /** Subtle spatial whistling wind gust when a high-speed target zips across the range */
  playTargetRushWhistle(panX = 0, speedNorm = 0.7): void {
    if (this.muted || !this.unlocked) return;
    const nowMs = performance.now();
    if (nowMs - this.lastRushWhistleMs < 760) return;
    this.lastRushWhistleMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const spd = Math.max(0.3, Math.min(1.25, speedNorm));
      const dur = 0.34 + spd * 0.16;
      const clampedPan = Math.max(-0.82, Math.min(0.82, panX));

      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      noise.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const peakFreq = 1280 + spd * 780;
      bp.frequency.setValueAtTime(peakFreq * 0.72, now);
      bp.frequency.exponentialRampToValueAtTime(peakFreq, now + dur * 0.38);
      bp.frequency.exponentialRampToValueAtTime(peakFreq * 0.65, now + dur);
      bp.Q.setValueAtTime(6.2 + spd * 3.2, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.028 * spd, now + dur * 0.32);
      env.gain.exponentialRampToValueAtTime(0.0004, now + dur);

      noise.connect(bp);
      bp.connect(env);

      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(clampedPan, now);
        panner.pan.linearRampToValueAtTime(
          Math.max(-0.85, Math.min(0.85, clampedPan * 0.45)),
          now + dur,
        );
        env.connect(panner);
        panner.connect(this.windCompressor ?? ctx.destination);
      } else {
        env.connect(this.windCompressor ?? ctx.destination);
      }

      noise.start(now, Math.random() * 0.25);
      noise.stop(now + dur + 0.03);
    } catch {
      // Ignore
    }
  }

  /** Crisp icy clink + crystalline shatter when a snowball is blocked by a moving ice barrier */
  playIceBarrierBlock(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;

      // Sharp crystalline glass/ice clink partials
      const clinkFreqs = [1864.66, 2793.83, 3729.31];
      clinkFreqs.forEach((freq, i) => {
        const t0 = now + i * 0.012;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.86, t0 + 0.16);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.11 - i * 0.025, t0 + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.19);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.21);
      });

      // Short high-frequency icy shatter crackle
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(4200, now);
      bp.frequency.exponentialRampToValueAtTime(1900, now + 0.15);
      bp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.14, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.19);
    } catch {
      // Ignore
    }
  }

  private pickCheerfulVoice(): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    if (this.voiceInitDone && this.preferredVoice) return this.preferredVoice;
    try {
      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
        this.voiceInitDone = true;
        this.preferredVoice =
          voices.find((v) => /^en/i.test(v.lang) && /natural|google|samantha|aria|jenny|zira/i.test(v.name)) ||
          voices.find((v) => /^en/i.test(v.lang)) ||
          voices[0];
      }
    } catch {
      return null;
    }
    return this.preferredVoice;
  }

  /** Crisp vocal-style formant/chiptune announcer chime fallback when Web Speech is unavailable or silent */
  private playAnnouncerSynthMotif(
    motif: 'combo' | 'powerup' | 'blizzard' | 'rival' | 'badge',
  ): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const patterns: Record<typeof motif, number[]> = {
        combo: [659.25, 880.0, 1174.66, 1318.51],
        powerup: [587.33, 783.99, 1046.5, 1567.98],
        blizzard: [440.0, 659.25, 880.0, 1174.66, 1760.0],
        rival: [783.99, 987.77, 1174.66],
        badge: [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98],
      };
      const notes = patterns[motif];
      notes.forEach((freq, i) => {
        const t0 = now + i * 0.055;
        const osc = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        // Bandpass-shaped sawtooth creates a cheerful retro-arcade vocal/formant chirp
        osc.type = motif === 'badge' ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.03, t0 + 0.08);
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1400 + i * 260, t0);
        bp.Q.value = 2.6;
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.065, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.16);
        osc.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.18);
      });
    } catch {
      // Ignore
    }
  }

  /**
   * Speaks a cheerful announcer callout or friendly multiplayer voice alert via Web Speech API,
   * paired with a crisp synth chime and graceful fallback if speechSynthesis is unavailable.
   * Strictly respects the SFX/MUTE toggle.
   */
  speakCallout(
    text: string,
    opts?: {
      priority?: 'normal' | 'high';
      pitch?: number;
      rate?: number;
      motif?: 'combo' | 'powerup' | 'blizzard' | 'rival' | 'badge';
    },
  ): void {
    if (this.muted || !this.unlocked) return;

    const priority = opts?.priority ?? 'normal';
    const motif = opts?.motif ?? 'combo';
    const nowMs = performance.now();
    const minGapMs = priority === 'high' ? 450 : 1850;
    if (nowMs - this.lastAnnounceMs < minGapMs) return;
    this.lastAnnounceMs = nowMs;

    // Always play a light musical sting so callouts feel responsive even before speech starts
    this.playAnnouncerSynthMotif(motif);

    if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      return;
    }

    try {
      const synth = window.speechSynthesis;
      if (priority === 'high') {
        synth.cancel();
      } else if (synth.speaking || synth.pending) {
        return;
      }

      const utter = new SpeechSynthesisUtterance(text);
      const voice = this.pickCheerfulVoice();
      if (voice) utter.voice = voice;
      utter.lang = 'en-US';
      utter.rate = opts?.rate ?? 1.14;
      utter.pitch = opts?.pitch ?? 1.18;
      utter.volume = 0.76;
      synth.speak(utter);
    } catch {
      // Synth motif already played as graceful fallback
    }
  }

  /** Sparkling celebratory fanfare when unlocking a Winter Achievement Badge */
  playAchievementUnlock(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [587.33, 739.99, 880.0, 1174.66, 1479.98];
      notes.forEach((f, i) => {
        const t0 = now + i * 0.068;
        const osc = ctx.createOscillator();
        const over = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        over.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        over.frequency.setValueAtTime(f * 2, t0);
        g.gain.setValueAtTime(0.0006, t0);
        g.gain.linearRampToValueAtTime(0.11, t0 + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.42);
        osc.connect(g);
        over.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        over.start(t0);
        osc.stop(t0 + 0.44);
        over.stop(t0 + 0.44);
      });
    } catch {
      // Ignore
    }
  }

  /** Sparkling crystalline chime when overtaking a Daily Challenge rival ghost */
  playGhostOvertake(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [659.25, 880.0, 1174.66, 1567.98];
      notes.forEach((f, i) => {
        const t0 = now + i * 0.046;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 1.03, t0 + 0.24);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.11, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.28);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.3);
      });
    } catch {
      // Ignore
    }
  }

  /** Booming, layered arctic monster roar with throat-growl LFO modulation */
  playYetiRoar(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;

      // Primary growling vocal cords (detuned sawtooth pair + deep sub)
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const formant = ctx.createBiquadFilter();
      const master = ctx.createGain();

      oscA.type = 'sawtooth';
      oscB.type = 'sawtooth';
      sub.type = 'triangle';
      lfo.type = 'sine';

      oscA.frequency.setValueAtTime(162, now);
      oscA.frequency.exponentialRampToValueAtTime(104, now + 0.36);
      oscA.frequency.exponentialRampToValueAtTime(56, now + 1.05);

      oscB.frequency.setValueAtTime(155, now);
      oscB.frequency.exponentialRampToValueAtTime(98, now + 0.36);
      oscB.frequency.exponentialRampToValueAtTime(52, now + 1.05);

      sub.frequency.setValueAtTime(82, now);
      sub.frequency.exponentialRampToValueAtTime(38, now + 1.05);

      // Coarse monster throat flutter (24 Hz -> 14 Hz)
      lfo.frequency.setValueAtTime(24, now);
      lfo.frequency.linearRampToValueAtTime(14, now + 1.0);
      lfoGain.gain.setValueAtTime(28, now);
      lfo.connect(lfoGain);
      lfoGain.connect(oscA.frequency);
      lfoGain.connect(oscB.frequency);

      // Sweeping chesty monster formant filter
      formant.type = 'lowpass';
      formant.frequency.setValueAtTime(820, now);
      formant.frequency.exponentialRampToValueAtTime(460, now + 0.35);
      formant.frequency.exponentialRampToValueAtTime(195, now + 1.08);
      formant.Q.value = 3.4;

      master.gain.setValueAtTime(0.001, now);
      master.gain.linearRampToValueAtTime(0.28, now + 0.08);
      master.gain.setValueAtTime(0.25, now + 0.42);
      master.gain.exponentialRampToValueAtTime(0.001, now + 1.15);

      oscA.connect(formant);
      oscB.connect(formant);
      sub.connect(formant);
      formant.connect(master);
      master.connect(ctx.destination);

      // Breathy guttural noise roar layer
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      noise.loop = true;
      const nBp = ctx.createBiquadFilter();
      nBp.type = 'bandpass';
      nBp.frequency.setValueAtTime(620, now);
      nBp.frequency.exponentialRampToValueAtTime(280, now + 1.0);
      nBp.Q.value = 1.9;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.18, now + 0.1);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
      noise.connect(nBp);
      nBp.connect(nGain);
      nGain.connect(ctx.destination);

      oscA.start(now);
      oscB.start(now);
      sub.start(now);
      lfo.start(now);
      noise.start(now);

      oscA.stop(now + 1.18);
      oscB.stop(now + 1.18);
      sub.stop(now + 1.18);
      lfo.stop(now + 1.18);
      noise.stop(now + 1.08);
    } catch {
      // Ignore
    }
  }

  /**
   * Plays a booming, cavernous Giant Yeti voice clip (roar, boulder hurl, or ground pound)
   * layered with a deep resonant chest boost; respects SFX/MUTE toggle and falls back to synth roar.
   */
  playYetiBossVoice(kind: 'roar' | 'hurl' | 'pound', volume = 0.88): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Rate-limit overlapping voice clips slightly so rapid slams don't clip
    const nowMs = performance.now();
    if (nowMs - this.lastYetiVoiceMs < 750 && this.activeYetiVoiceSource) {
      return;
    }
    this.lastYetiVoiceMs = nowMs;

    const key: SfxKey =
      kind === 'hurl' ? 'yeti_hurl' : kind === 'pound' ? 'yeti_pound' : 'yeti_roar';
    const buf = this.buffers.get(key);
    if (!buf) {
      // Fallback to deep synthesized roar if MP3 is still decoding
      this.playYetiRoar();
      return;
    }

    try {
      if (this.activeYetiVoiceSource) {
        try {
          this.activeYetiVoiceSource.stop();
        } catch {
          // Ignore
        }
        this.activeYetiVoiceSource = null;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      // Slightly deepened colossal pitch for monumental Giant Yeti presence
      src.playbackRate.value = kind === 'pound' ? 0.82 : kind === 'hurl' ? 0.87 : 0.84;

      const lowBoost = ctx.createBiquadFilter();
      lowBoost.type = 'lowshelf';
      lowBoost.frequency.value = 210;
      lowBoost.gain.value = 6.5;

      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, volume));

      src.connect(lowBoost);
      lowBoost.connect(gain);
      gain.connect(ctx.destination);
      src.onended = () => {
        if (this.activeYetiVoiceSource === src) {
          this.activeYetiVoiceSource = null;
        }
      };
      this.activeYetiVoiceSource = src;
      src.start();
    } catch {
      // Ignore
    }
  }

  /** Heavy seismic ground-pound physical impact SFX scaled by proximity (0.25..1.0) */
  playYetiGroundPound(proximity = 1.0): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const prox = Math.max(0.28, Math.min(1.0, proximity));

    // Layer crisp pre-rendered seismic ground-pound WAV with live sub-bass punch
    this.play('sfx_yeti_pound', 0.42 + prox * 0.48, (Math.random() - 0.5) * 90);

    try {
      const now = ctx.currentTime;

      // 1. Deep seismic sub-bass slam drop
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(124, now);
      sub.frequency.exponentialRampToValueAtTime(30, now + 0.42);
      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(0.32 * prox, now + 0.014);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.54);

      // 2. Heavy low-pass ground rumble impact burst
      const rumble = ctx.createBufferSource();
      rumble.buffer = this.getNoiseBuffer(ctx);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(340, now);
      lp.frequency.exponentialRampToValueAtTime(85, now + 0.44);
      lp.Q.value = 1.6;
      const rGain = ctx.createGain();
      rGain.gain.setValueAtTime(0.001, now);
      rGain.gain.linearRampToValueAtTime(0.28 * prox, now + 0.018);
      rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      rumble.connect(lp);
      lp.connect(rGain);
      rGain.connect(ctx.destination);
      rumble.start(now);
      rumble.stop(now + 0.5);

      // 3. Crisp icy crust crunch transient
      const crunch = ctx.createBufferSource();
      crunch.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, now);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.16);
      bp.Q.value = 1.4;
      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.16 * prox, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      crunch.connect(bp);
      bp.connect(cGain);
      cGain.connect(ctx.destination);
      crunch.start(now);
      crunch.stop(now + 0.2);

      // 4. Subtle secondary shockwave aftershock thump
      const after = ctx.createOscillator();
      const afterGain = ctx.createGain();
      after.type = 'triangle';
      after.frequency.setValueAtTime(76, now + 0.11);
      after.frequency.exponentialRampToValueAtTime(32, now + 0.36);
      afterGain.gain.setValueAtTime(0.001, now + 0.11);
      afterGain.gain.linearRampToValueAtTime(0.16 * prox, now + 0.13);
      afterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      after.connect(afterGain);
      afterGain.connect(ctx.destination);
      after.start(now + 0.11);
      after.stop(now + 0.4);
    } catch {
      // Ignore
    }
  }

  /** Massive physical boulder crash + snow/ice impact SFX scaled by proximity */
  playYetiBoulderImpact(proximity = 1.0): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const prox = Math.max(0.25, Math.min(1.0, proximity));

    this.play('sfx_boulder_impact', 0.45 + prox * 0.5, (Math.random() - 0.5) * 110);

    try {
      const now = ctx.currentTime;
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(148, now);
      sub.frequency.exponentialRampToValueAtTime(28, now + 0.38);
      sg.gain.setValueAtTime(0.001, now);
      sg.gain.linearRampToValueAtTime(0.34 * prox, now + 0.012);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      sub.connect(sg);
      sg.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.48);
    } catch {
      // Ignore
    }
  }

  /** Shimmering crystalline Ice Shield barrier activation sound */
  playIceShieldActivate(): void {
    if (this.muted || !this.unlocked) return;
    this.play('sfx_shield_activate', 0.78);
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const chord = [659.25, 987.77, 1318.51, 1975.53];
      chord.forEach((f, idx) => {
        const t0 = now + idx * 0.038;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 1.02, t0 + 0.36);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.085, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.42);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.44);
      });
    } catch {
      // Ignore
    }
  }

  /** Crisp crystalline ricochet clang + frost burst when Ice Shield deflects a hazard */
  playIceShieldDeflect(): void {
    if (this.muted || !this.unlocked) return;
    this.play('sfx_shield_deflect', 0.82, (Math.random() - 0.5) * 140);
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const freqs = [1396.91, 2093.0, 2793.83];
      freqs.forEach((f, idx) => {
        const t0 = now + idx * 0.018;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 1.12, t0 + 0.14);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.095, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.22);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.24);
      });
    } catch {
      // Ignore
    }
  }

  /** Soft descending frost chime when the temporary Ice Shield expires */
  playIceShieldExpire(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [1174.66, 880.0, 659.25].forEach((f, idx) => {
        const t0 = now + idx * 0.06;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.075, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.24);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.26);
      });
    } catch {
      // Ignore
    }
  }

  /** Crisp camera shutter click for Holiday AR Photo Mode */
  playPhotoShutter(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2400, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.16, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      noise.connect(hp);
      hp.connect(ng);
      ng.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.06);

      const chime = ctx.createOscillator();
      const cg = ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(1567.98, now + 0.03);
      chime.frequency.exponentialRampToValueAtTime(2093.0, now + 0.13);
      cg.gain.setValueAtTime(0.001, now + 0.03);
      cg.gain.linearRampToValueAtTime(0.09, now + 0.045);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      chime.connect(cg);
      cg.connect(ctx.destination);
      chime.start(now + 0.03);
      chime.stop(now + 0.18);
    } catch {
      // Ignore
    }
  }

  /** Heavy snow-puff thud + low grunt when Yeti Boss takes a snowball hit */
  playYetiHit(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const thud = ctx.createOscillator();
      const g = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(195, now);
      thud.frequency.exponentialRampToValueAtTime(58, now + 0.16);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      thud.connect(g);
      g.connect(ctx.destination);
      thud.start(now);
      thud.stop(now + 0.2);

      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100, now);
      bp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.14, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.16);
    } catch {
      // Ignore
    }
  }

  /** Booming heave whoosh when Yeti Boss hurls a giant snowball */
  playYetiThrow(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(240, now);
      bp.frequency.exponentialRampToValueAtTime(860, now + 0.18);
      bp.frequency.exponentialRampToValueAtTime(320, now + 0.36);
      bp.Q.value = 1.8;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.24, now + 0.08);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.4);
    } catch {
      // Ignore
    }
  }

  /** Crisp dramatic shatter + chime when shooting down a Giant Yeti Snowball mid-air */
  playGiantSnowballShatter(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(240, now);
      sub.frequency.exponentialRampToValueAtTime(55, now + 0.22);
      sg.gain.setValueAtTime(0.25, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      sub.connect(sg);
      sg.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.26);

      [987.77, 1318.51, 1760.0].forEach((f, idx) => {
        const t0 = now + idx * 0.032;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.11, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.24);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.26);
      });
    } catch {
      // Ignore
    }
  }

  /** Heroic winter boss defeat fanfare */
  playYetiDefeat(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      chord.forEach((f, idx) => {
        const t0 = now + idx * 0.072;
        const osc = ctx.createOscillator();
        const over = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        over.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        over.frequency.setValueAtTime(f * 2, t0);
        g.gain.setValueAtTime(0.0006, t0);
        g.gain.linearRampToValueAtTime(0.13, t0 + 0.016);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.55);
        osc.connect(g);
        over.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        over.start(t0);
        osc.stop(t0 + 0.58);
        over.stop(t0 + 0.58);
      });
    } catch {
      // Ignore
    }
  }

  /** Creates a smooth 3-second seamless pink-tinted noise buffer for the atmospheric winter wind loop */
  private getWindLoopBuffer(ctx: AudioContext): AudioBuffer {
    if (this.windLoopBuffer && this.windLoopBuffer.sampleRate === ctx.sampleRate) {
      return this.windLoopBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 3.0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink-ish noise via simple 3-pole running filter for authentic alpine air body
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 0.9));
    }
    // Crossfade the loop seam over the last 4096 samples so looping is completely click-free
    const fadeSamples = Math.min(4096, Math.floor(len * 0.08));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      data[len - fadeSamples + i] = data[len - fadeSamples + i] * (1 - t) + data[i] * t;
    }
    this.windLoopBuffer = buf;
    return buf;
  }

  /** Starts the continuous 4-band spatial winter wind & alpine gale howling loop once WebAudio is unlocked */
  private ensureWinterWindLoop(ctx: AudioContext): void {
    if (this.windStarted) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = this.getWindLoopBuffer(ctx);
      src.loop = true;

      // Soft dynamics limiter on the wind bus so intense blizzard gales & gusts never clip
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.015;
      comp.release.value = 0.18;

      const master = ctx.createGain();
      master.gain.value = 0.0001;

      const bodyPanner =
        typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      const howlPanner =
        typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;

      // Layer 1: Deep alpine sub-rumble lowpass (gives fierce blizzard weight)
      const rumbleFilter = ctx.createBiquadFilter();
      rumbleFilter.type = 'lowpass';
      rumbleFilter.frequency.value = 180;
      rumbleFilter.Q.value = 1.0;

      const rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0.42;

      // Layer 2: Mid-band alpine mountain wind body
      const lowFilter = ctx.createBiquadFilter();
      lowFilter.type = 'bandpass';
      lowFilter.frequency.value = 250;
      lowFilter.Q.value = 2.2;

      const lowGain = ctx.createGain();
      lowGain.gain.value = 0.68;

      // Layer 3: Resonant howling arctic gale band (sweeps pitch & Q during blizzard phases)
      const howlFilter = ctx.createBiquadFilter();
      howlFilter.type = 'bandpass';
      howlFilter.frequency.value = 490;
      howlFilter.Q.value = 6.2;

      const howlGain = ctx.createGain();
      howlGain.gain.value = 0.08;

      // Layer 4: Crisp high-altitude spindrift & target-rush whistle
      const highFilter = ctx.createBiquadFilter();
      highFilter.type = 'bandpass';
      highFilter.frequency.value = 960;
      highFilter.Q.value = 4.8;

      const highGain = ctx.createGain();
      highGain.gain.value = 0.2;

      // Organic LFO breathing on body, spindrift, howl pitch, and spatial stereo sweep
      const lfoA = ctx.createOscillator();
      lfoA.type = 'sine';
      lfoA.frequency.value = 0.17;
      const lfoAGain = ctx.createGain();
      lfoAGain.gain.value = 58;
      lfoA.connect(lfoAGain);
      lfoAGain.connect(lowFilter.frequency);

      const lfoB = ctx.createOscillator();
      lfoB.type = 'sine';
      lfoB.frequency.value = 0.29;
      const lfoBGain = ctx.createGain();
      lfoBGain.gain.value = 195;
      lfoB.connect(lfoBGain);
      lfoBGain.connect(highFilter.frequency);

      const howlLfo = ctx.createOscillator();
      howlLfo.type = 'sine';
      howlLfo.frequency.value = 0.21;
      const howlLfoGain = ctx.createGain();
      howlLfoGain.gain.value = 85;
      howlLfo.connect(howlLfoGain);
      howlLfoGain.connect(howlFilter.frequency);

      let panLfo: OscillatorNode | null = null;
      let panLfoGain: GainNode | null = null;
      if (howlPanner) {
        panLfo = ctx.createOscillator();
        panLfo.type = 'sine';
        panLfo.frequency.value = 0.13;
        panLfoGain = ctx.createGain();
        panLfoGain.gain.value = 0.22;
        panLfo.connect(panLfoGain);
        panLfoGain.connect(howlPanner.pan);
      }

      // Connect body layers -> bodyPanner -> master -> comp -> destination
      src.connect(rumbleFilter);
      rumbleFilter.connect(rumbleGain);
      src.connect(lowFilter);
      lowFilter.connect(lowGain);

      if (bodyPanner) {
        rumbleGain.connect(bodyPanner);
        lowGain.connect(bodyPanner);
        bodyPanner.connect(master);
      } else {
        rumbleGain.connect(master);
        lowGain.connect(master);
      }

      // Connect howling & spindrift whistle layers -> howlPanner -> master
      src.connect(howlFilter);
      howlFilter.connect(howlGain);
      src.connect(highFilter);
      highFilter.connect(highGain);

      if (howlPanner) {
        howlGain.connect(howlPanner);
        highGain.connect(howlPanner);
        howlPanner.connect(master);
      } else {
        howlGain.connect(master);
        highGain.connect(master);
      }

      master.connect(comp);
      comp.connect(ctx.destination);

      src.start();
      lfoA.start();
      lfoB.start();
      howlLfo.start();
      panLfo?.start();

      this.windSource = src;
      this.windRumbleFilter = rumbleFilter;
      this.windRumbleGain = rumbleGain;
      this.windLowFilter = lowFilter;
      this.windHowlFilter = howlFilter;
      this.windHighFilter = highFilter;
      this.windLowGain = lowGain;
      this.windHowlGain = howlGain;
      this.windHighGain = highGain;
      this.windBodyPanner = bodyPanner;
      this.windHowlPanner = howlPanner;
      this.windCompressor = comp;
      this.windMasterGain = master;
      this.windLfoA = lfoA;
      this.windLfoB = lfoB;
      this.windHowlLfo = howlLfo;
      this.windHowlLfoGain = howlLfoGain;
      this.windPanLfo = panLfo;
      this.windPanLfoGain = panLfoGain;
      this.windStarted = true;
    } catch {
      // Ignore if audio context cannot start loop
    }
  }

  private syncWindGain(): void {
    const w = Math.min(1, Math.max(0, this.lastWindStrength));
    const b = Math.min(1, Math.max(0, this.lastBlizzardIntensity));
    const r = Math.min(1, Math.max(0, this.lastRushIntensity));
    const sp = Math.min(1, Math.max(0, this.lastWindSpike));
    const endlessBoost = this.lastIsEndless ? 1.18 : 1.0;

    // Combined normalized storm/howl intensity for telemetry & modulation
    const stormDrive = Math.min(
      1,
      (w * 0.42 + b * 0.78 * endlessBoost + r * 0.24 + sp * 0.3),
    );
    const targetPan = Math.max(-0.82, Math.min(0.82, this.lastWindSigned * (0.58 + b * 0.24)));
    this.lastWindAudioIntensity = this.lastWindActive ? stormDrive : 0.08;
    this.lastWindAudioPan = targetPan;

    if (!this.ctx || !this.windMasterGain) return;
    const now = this.ctx.currentTime;
    if (this.muted || !this.unlocked) {
      this.windMasterGain.gain.cancelScheduledValues(now);
      this.windMasterGain.gain.setTargetAtTime(0.0001, now, 0.06);
      return;
    }

    // Smooth master volume scaling (respects safe ceiling so nothing clips)
    const targetGain = this.lastWindActive
      ? Math.min(0.32, 0.042 + w * 0.082 + b * 0.135 * endlessBoost + r * 0.032 + sp * 0.04)
      : 0.026;

    this.windMasterGain.gain.cancelScheduledValues(now);
    this.windMasterGain.gain.setTargetAtTime(targetGain, now, 0.22);

    // Subtle playback-rate pitch modulation for natural alpine air velocity feel
    if (this.windSource) {
      const targetRate = 0.88 + w * 0.14 + b * 0.22 * endlessBoost + r * 0.09 + sp * 0.08;
      this.windSource.playbackRate.setTargetAtTime(
        Math.min(1.36, targetRate),
        now,
        0.28,
      );
    }

    // Deep lowpass alpine rumble swells heavily in Endless Avalanche blizzards
    if (this.windRumbleFilter) {
      const rumbleFreq = 155 + w * 85 + b * 145 * endlessBoost;
      this.windRumbleFilter.frequency.setTargetAtTime(rumbleFreq, now, 0.26);
      this.windRumbleFilter.Q.setTargetAtTime(0.9 + b * 1.4, now, 0.26);
    }
    if (this.windRumbleGain) {
      const rGain = 0.34 + w * 0.2 + b * 0.56 * endlessBoost;
      this.windRumbleGain.gain.setTargetAtTime(Math.min(1.05, rGain), now, 0.25);
    }

    // Mid-band alpine wind body
    if (this.windLowFilter) {
      const lowFreq = 215 + w * 145 + b * 185 * endlessBoost + sp * 75;
      this.windLowFilter.frequency.setTargetAtTime(lowFreq, now, 0.26);
      this.windLowFilter.Q.setTargetAtTime(2.0 + w * 1.2 + b * 1.8, now, 0.28);
    }
    if (this.windLowGain) {
      const lGain = 0.62 + w * 0.18 + b * 0.32;
      this.windLowGain.gain.setTargetAtTime(lGain, now, 0.24);
    }

    // Resonant arctic gale howling band (high-Q pitch-swept howling during heavy blizzards)
    if (this.windHowlFilter) {
      const howlFreq = 440 + w * 230 + b * 420 * endlessBoost + r * 140 + sp * 180;
      const howlQ = 5.2 + w * 2.4 + b * 5.8 * endlessBoost + sp * 2.0;
      this.windHowlFilter.frequency.setTargetAtTime(Math.min(1450, howlFreq), now, 0.24);
      this.windHowlFilter.Q.setTargetAtTime(Math.min(14.0, howlQ), now, 0.26);
    }
    if (this.windHowlGain) {
      const howlLvl = this.lastWindActive
        ? 0.04 + w * 0.18 + b * 0.54 * endlessBoost + sp * 0.22 + r * 0.1
        : 0.02;
      this.windHowlGain.gain.setTargetAtTime(Math.min(0.88, howlLvl), now, 0.24);
    }
    if (this.windHowlLfo && this.windHowlLfoGain) {
      this.windHowlLfo.frequency.setTargetAtTime(0.18 + b * 0.24 + sp * 0.12, now, 0.35);
      this.windHowlLfoGain.gain.setTargetAtTime(65 + w * 60 + b * 165 * endlessBoost, now, 0.3);
    }

    // Crisp icy spindrift & high-speed target rush whistle
    if (this.windHighFilter) {
      const highFreq = 860 + w * 460 + b * 640 * endlessBoost + r * 420 + sp * 240;
      const highQ = 4.4 + b * 2.8 + r * 2.4;
      this.windHighFilter.frequency.setTargetAtTime(Math.min(2400, highFreq), now, 0.22);
      this.windHighFilter.Q.setTargetAtTime(Math.min(10.0, highQ), now, 0.24);
    }
    if (this.windHighGain) {
      const hGain = 0.14 + w * 0.28 + b * 0.44 * endlessBoost + r * 0.28 + sp * 0.16;
      this.windHighGain.gain.setTargetAtTime(Math.min(0.92, hGain), now, 0.22);
    }

    // Spatial stereo panning following live crosswind direction + organic gust sweep
    if (this.windBodyPanner) {
      const bodyPan = Math.max(-0.6, Math.min(0.6, this.lastWindSigned * 0.44));
      this.windBodyPanner.pan.setTargetAtTime(bodyPan, now, 0.3);
    }
    if (this.windHowlPanner) {
      const howlPan = Math.max(-0.72, Math.min(0.72, this.lastWindSigned * 0.56));
      this.windHowlPanner.pan.setTargetAtTime(howlPan, now, 0.25);
    }
    if (this.windPanLfo && this.windPanLfoGain) {
      this.windPanLfo.frequency.setTargetAtTime(0.11 + b * 0.18 + r * 0.08, now, 0.35);
      this.windPanLfoGain.gain.setTargetAtTime(0.18 + b * 0.28 + w * 0.12, now, 0.3);
    }
  }

  /** Returns live normalized wind audio intensity & stereo pan for telemetry/HUD/tests */
  getWindAudioTelemetry(): { intensity: number; pan: number } {
    return {
      intensity: Number(this.lastWindAudioIntensity.toFixed(3)),
      pan: Number(this.lastWindAudioPan.toFixed(3)),
    };
  }

  /** Modulates the continuous spatial winter wind & howling gale loop in real time */
  updateWinterWind(
    windSigned: number,
    blizzardIntensity: number,
    active: boolean,
    opts?: {
      isEndless?: boolean;
      rushIntensity?: number;
      windSpike?: number;
    },
  ): void {
    this.lastWindSigned = Math.max(-1, Math.min(1, windSigned));
    this.lastWindStrength = Math.abs(this.lastWindSigned);
    this.lastBlizzardIntensity = Math.max(0, Math.min(1, blizzardIntensity));
    this.lastRushIntensity = Math.max(0, Math.min(1, opts?.rushIntensity ?? 0));
    this.lastWindSpike = Math.max(0, Math.min(1, opts?.windSpike ?? 0));
    this.lastIsEndless = Boolean(opts?.isEndless);
    this.lastWindActive = active;

    if (!this.unlocked || !this.ctx) {
      // Still update telemetry smoothly even before audio gesture unlock
      this.syncWindGain();
      return;
    }
    if (!this.windStarted) {
      this.ensureWinterWindLoop(this.ctx);
    }
    this.syncWindGain();
  }

  /** Realistic procedural packed-snow crunch footstep SFX (respects SFX/MUTE toggle) */
  playSnowFootstep(intensity = 0.7): void {
    if (this.muted || !this.unlocked) return;
    const nowMs = performance.now();
    if (nowMs - this.lastFootstepMs < 240) return;
    this.lastFootstepMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const vol = Math.max(0.2, Math.min(1.0, intensity));
      const pitchJitter = 0.88 + Math.random() * 0.24;

      // 1. Soft boot-heel compression thump into packed snow
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(118 * pitchJitter, now);
      thump.frequency.exponentialRampToValueAtTime(48, now + 0.055);
      thumpGain.gain.setValueAtTime(0.0005, now);
      thumpGain.gain.linearRampToValueAtTime(0.075 * vol, now + 0.008);
      thumpGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.068);
      thump.connect(thumpGain);
      thumpGain.connect(ctx.destination);
      thump.start(now);
      thump.stop(now + 0.075);

      // 2. Granular snow-crystal crunch (two-stage heel-to-toe squeeze)
      const crunch = ctx.createBufferSource();
      crunch.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2150 * pitchJitter, now);
      bp.frequency.exponentialRampToValueAtTime(1250 * pitchJitter, now + 0.13);
      bp.Q.value = 1.35;

      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0005, now);
      cg.gain.linearRampToValueAtTime(0.115 * vol, now + 0.018);
      cg.gain.linearRampToValueAtTime(0.055 * vol, now + 0.048);
      cg.gain.linearRampToValueAtTime(0.092 * vol, now + 0.072);
      cg.gain.exponentialRampToValueAtTime(0.0008, now + 0.155);

      crunch.connect(bp);
      bp.connect(cg);
      cg.connect(ctx.destination);
      crunch.start(now, Math.random() * 0.25);
      crunch.stop(now + 0.165);

      // 3. Crisp upper frost-crust crackle
      const crust = ctx.createBufferSource();
      crust.buffer = this.getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(4400 * pitchJitter, now);
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.0005, now + 0.01);
      hg.gain.linearRampToValueAtTime(0.042 * vol, now + 0.028);
      hg.gain.exponentialRampToValueAtTime(0.0008, now + 0.095);
      crust.connect(hp);
      hp.connect(hg);
      hg.connect(ctx.destination);
      crust.start(now + 0.01, Math.random() * 0.25);
      crust.stop(now + 0.105);
    } catch {
      // Ignore
    }
  }

  /**
   * Crisp high-speed freezing & crystalline shatter sound flourish when snowballs hit
   * targets or ice barriers at high velocity, long range, or high combo.
   */
  playFrostShatterFlourish(intensity = 1.0, combo = 1): void {
    if (this.muted || !this.unlocked) return;
    const nowMs = performance.now();
    if (nowMs - this.lastFrostFlourishMs < 80) return;
    this.lastFrostFlourishMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const clamped = Math.max(0.7, Math.min(1.4, intensity));
      const comboShift = 1 + Math.min(5, Math.max(0, combo - 1)) * 0.045;

      // 1. Sharp crystalline shatter crack
      const crack = ctx.createBufferSource();
      crack.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(5400, now);
      bp.frequency.exponentialRampToValueAtTime(2100, now + 0.13);
      bp.Q.value = 1.8;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.001, now);
      cg.gain.linearRampToValueAtTime(0.13 * clamped, now + 0.008);
      cg.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      crack.connect(bp);
      bp.connect(cg);
      cg.connect(ctx.destination);
      crack.start(now, Math.random() * 0.2);
      crack.stop(now + 0.18);

      // 2. Sparkling high-register glassy frost chime arpeggio
      const chimeFreqs = [1760.0, 2349.32, 2793.83, 3520.0, 4186.01];
      chimeFreqs.forEach((baseF, idx) => {
        const t0 = now + 0.008 + idx * 0.022;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        const f = baseF * comboShift;
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 1.03, t0 + 0.22);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime((0.052 - idx * 0.005) * clamped, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.25);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.27);
      });

      // 3. Sub-zero flash-freeze shimmer hiss
      const freeze = ctx.createBufferSource();
      freeze.buffer = this.getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(4200, now);
      hp.frequency.exponentialRampToValueAtTime(7600, now + 0.22);
      const fg = ctx.createGain();
      fg.gain.setValueAtTime(0.0005, now + 0.015);
      fg.gain.linearRampToValueAtTime(0.068 * clamped, now + 0.045);
      fg.gain.exponentialRampToValueAtTime(0.0007, now + 0.26);
      freeze.connect(hp);
      hp.connect(fg);
      fg.connect(ctx.destination);
      freeze.start(now + 0.015, Math.random() * 0.2);
      freeze.stop(now + 0.28);
    } catch {
      // Ignore
    }
  }

  /** Crisp high-pitched icy creak & crystalline glint ping when an overhead icicle telegraphs its drop */
  playIcicleTelegraph(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const freqs = [2489.02, 3135.96];
      freqs.forEach((f, i) => {
        const t0 = now + i * 0.055;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 1.09, t0 + 0.14);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.065, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.17);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.18);
      });
    } catch {
      // Ignore
    }
  }

  /** Sharp crystalline crash when a falling icicle shatters on the snow or mid-air */
  playIcicleCrash(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(4200, now);
      bp.frequency.exponentialRampToValueAtTime(1400, now + 0.18);
      bp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.18, now + 0.01);
      ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.21);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      noise.start(now, Math.random() * 0.2);
      noise.stop(now + 0.22);

      [1760, 2349.32, 3135.96].forEach((f, idx) => {
        const t0 = now + idx * 0.022;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 0.84, t0 + 0.16);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.075, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0007, t0 + 0.18);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.2);
      });
    } catch {
      // Ignore
    }
  }

  /** Punchy snowy crunch + chime when shattering a rolling snowball hazard */
  playRollingSnowballShatter(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const thump = ctx.createOscillator();
      const tg = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(190, now);
      thump.frequency.exponentialRampToValueAtTime(52, now + 0.19);
      tg.gain.setValueAtTime(0.22, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      thump.connect(tg);
      tg.connect(ctx.destination);
      thump.start(now);
      thump.stop(now + 0.24);

      const crunch = ctx.createBufferSource();
      crunch.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1900, now);
      bp.frequency.exponentialRampToValueAtTime(750, now + 0.18);
      bp.Q.value = 1.2;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.18, now);
      cg.gain.exponentialRampToValueAtTime(0.0008, now + 0.2);
      crunch.connect(bp);
      bp.connect(cg);
      cg.connect(ctx.destination);
      crunch.start(now, Math.random() * 0.2);
      crunch.stop(now + 0.22);
    } catch {
      // Ignore
    }
  }

  /** Adorable soft crystalline chirp/chime for the Baby Frost Spirit companion */
  playFrostSpiritChirp(excited = false): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = excited
        ? [1567.98, 2093.0, 2637.02, 3135.96]
        : [1396.91, 1975.53];

      notes.forEach((freq, idx) => {
        const t0 = now + idx * (excited ? 0.055 : 0.068);
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        overtone.type = 'triangle';
        osc.frequency.setValueAtTime(freq * 0.94, t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.07, t0 + 0.075);
        overtone.frequency.setValueAtTime(freq * 2.0, t0);
        overtone.frequency.exponentialRampToValueAtTime(freq * 2.12, t0 + 0.075);

        const peak = excited ? 0.068 : 0.052;
        g.gain.setValueAtTime(0.0004, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0005, t0 + (excited ? 0.22 : 0.16));

        osc.connect(g);
        overtone.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        overtone.start(t0);
        osc.stop(t0 + 0.24);
        overtone.stop(t0 + 0.24);
      });
    } catch {
      // Ignore
    }
  }

  /** Sparkling ascending crystalline fanfare when Pip levels up in Endless Avalanche */
  playFrostSpiritLevelUp(level: number): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const transpose = 1 + Math.min(4, Math.max(0, level - 2)) * 0.055;
      const notes = [1046.5, 1318.51, 1567.98, 2093.0, 2637.02];
      notes.forEach((baseF, idx) => {
        const t0 = now + idx * 0.058;
        const f = baseF * transpose;
        const osc = ctx.createOscillator();
        const shimmer = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        shimmer.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 1.03, t0 + 0.26);
        shimmer.frequency.setValueAtTime(f * 2.0, t0);

        const peak = idx === notes.length - 1 ? 0.095 : 0.068;
        g.gain.setValueAtTime(0.0004, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0005, t0 + (idx === notes.length - 1 ? 0.42 : 0.24));

        osc.connect(g);
        shimmer.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        shimmer.start(t0);
        osc.stop(t0 + 0.45);
        shimmer.stop(t0 + 0.45);
      });
    } catch {
      // Ignore
    }
  }

  /**
   * Magical crystalline shattering sound: crisp sub-bass crack + layered high-frequency
   * glass/ice shatter transients + shimmering harmonic crystal chimes when a Volatile Ice Crystal explodes.
   */
  playVolatileCrystalShatter(chainCount = 0): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const pitchShift = 1 + Math.min(4, chainCount) * 0.075;

      // 1. Crisp sub-bass fracture punch
      const sub = ctx.createOscillator();
      const subG = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(235 * pitchShift, now);
      sub.frequency.exponentialRampToValueAtTime(48, now + 0.24);
      subG.gain.setValueAtTime(0.22, now);
      subG.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      sub.connect(subG);
      subG.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.3);

      // 2. Layered high-frequency glass/ice shatter transients (staggered crisp crack bursts)
      const noiseBuf = this.getNoiseBuffer(ctx);
      const transientConfigs = [
        { delay: 0.0, freqStart: 7800, freqEnd: 2900, q: 1.4, peak: 0.21, dur: 0.14 },
        { delay: 0.018, freqStart: 5400, freqEnd: 1850, q: 1.8, peak: 0.18, dur: 0.24 },
        { delay: 0.044, freqStart: 9200, freqEnd: 4100, q: 2.2, peak: 0.12, dur: 0.18 },
      ];
      for (const tc of transientConfigs) {
        const t0 = now + tc.delay;
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(tc.freqStart, t0);
        bp.frequency.exponentialRampToValueAtTime(tc.freqEnd, t0 + tc.dur);
        bp.Q.value = tc.q;
        const nG = ctx.createGain();
        nG.gain.setValueAtTime(0.0008, t0);
        nG.gain.linearRampToValueAtTime(tc.peak, t0 + 0.004);
        nG.gain.exponentialRampToValueAtTime(0.0008, t0 + tc.dur);
        nSrc.connect(bp);
        bp.connect(nG);
        nG.connect(ctx.destination);
        nSrc.start(t0);
        nSrc.stop(t0 + tc.dur + 0.02);
      }

      // 3. Glassy micro-shard splinter pings (sharp metallic/crystalline inharmonic transients)
      const splinterFreqs = [3520, 4435, 5274, 6271];
      splinterFreqs.forEach((f, idx) => {
        const t0 = now + 0.004 + idx * 0.014;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f * pitchShift, t0);
        osc.frequency.exponentialRampToValueAtTime(f * pitchShift * 0.88, t0 + 0.075);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.055, t0 + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.085);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.095);
      });

      // 4. Shimmering magical harmonic chime cascade (Lydian crystal bells with glassy overtones)
      const chimeNotes = [1567.98, 2093.0, 2489.02, 3135.96, 3729.31, 4698.64];
      chimeNotes.forEach((f, i) => {
        const t0 = now + 0.014 + i * 0.026;
        const osc = ctx.createOscillator();
        const harmonic = ctx.createOscillator();
        const g = ctx.createGain();
        const hG = ctx.createGain();
        osc.type = 'sine';
        harmonic.type = 'triangle';
        const baseF = f * pitchShift;
        osc.frequency.setValueAtTime(baseF, t0);
        osc.frequency.exponentialRampToValueAtTime(baseF * 1.008, t0 + 0.36);
        harmonic.frequency.setValueAtTime(baseF * 2.0, t0);

        g.gain.setValueAtTime(0.0004, t0);
        g.gain.linearRampToValueAtTime(0.072, t0 + 0.007);
        g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.38);

        hG.gain.setValueAtTime(0.0003, t0);
        hG.gain.linearRampToValueAtTime(0.028, t0 + 0.005);
        hG.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.24);

        const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
        if (panner) {
          panner.pan.value = ((i % 2 === 0 ? -1 : 1) * (0.18 + i * 0.1));
          osc.connect(g);
          harmonic.connect(hG);
          g.connect(panner);
          hG.connect(panner);
          panner.connect(ctx.destination);
        } else {
          osc.connect(g);
          harmonic.connect(hG);
          g.connect(ctx.destination);
          hG.connect(ctx.destination);
        }

        osc.start(t0);
        harmonic.start(t0);
        osc.stop(t0 + 0.41);
        harmonic.stop(t0 + 0.27);
      });
    } catch {
      // Ignore
    }
  }

  private lastAuroraChimeMs = 0;

  /**
   * Subtle, pleasant shimmering harmonic chimes when aurora stardust trails pass by
   * or when hitting aurora-infused targets/rings. Respects mute and rate-limits gently.
   */
  playAuroraStardustChime(pan = 0, intensity = 0.65, force = false): void {
    if (this.muted || !this.unlocked) return;
    const nowMs = performance.now();
    if (!force && nowMs - this.lastAuroraChimeMs < 420) return;
    this.lastAuroraChimeMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const clampedPan = Math.max(-0.85, Math.min(0.85, pan));
      const amp = Math.max(0.02, Math.min(0.1, 0.055 * intensity));

      // Shimmering Lydian aurora chord voicings (Fmaj7#11 / Gmaj9 crystalline sparkle)
      const chordSets = [
        [1396.91, 1760.0, 2217.46, 2793.83],
        [1567.98, 1975.53, 2489.02, 3135.96],
        [1760.0, 2093.0, 2637.02, 3520.0],
      ];
      const notes = chordSets[Math.floor(Math.random() * chordSets.length)];

      const dest: AudioNode =
        typeof ctx.createStereoPanner === 'function'
          ? (() => {
              const p = ctx.createStereoPanner();
              p.pan.setValueAtTime(clampedPan, now);
              p.connect(ctx.destination);
              return p;
            })()
          : ctx.destination;

      notes.forEach((freq, idx) => {
        const t0 = now + idx * 0.048;
        const osc = ctx.createOscillator();
        const shimmer = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        shimmer.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.006, t0 + 0.52);
        shimmer.frequency.setValueAtTime(freq * 2.004, t0);

        g.gain.setValueAtTime(0.0003, t0);
        g.gain.linearRampToValueAtTime(amp * (1 - idx * 0.14), t0 + 0.028);
        g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.56);

        osc.connect(g);
        const sG = ctx.createGain();
        sG.gain.value = 0.22;
        shimmer.connect(sG);
        sG.connect(g);
        g.connect(dest);

        osc.start(t0);
        shimmer.start(t0);
        osc.stop(t0 + 0.6);
        shimmer.stop(t0 + 0.6);
      });
    } catch {
      // Ignore
    }
  }

  /** Ethereal celestial swell + ascending aurora harp chord when the Aurora Spirit Guardian manifests */
  playAuroraBossSpawn(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0];
      notes.forEach((f, idx) => {
        const t0 = now + idx * 0.065;
        const osc = ctx.createOscillator();
        const over = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        over.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        over.frequency.setValueAtTime(f * 2.0, t0);

        g.gain.setValueAtTime(0.0004, t0);
        g.gain.linearRampToValueAtTime(0.075, t0 + 0.035);
        g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.72);

        osc.connect(g);
        const oG = ctx.createGain();
        oG.gain.value = 0.35;
        over.connect(oG);
        oG.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        over.start(t0);
        osc.stop(t0 + 0.76);
        over.stop(t0 + 0.76);
      });
    } catch {
      // Ignore
    }
  }

  /** Crystalline harmonic chime hit when damaging the Aurora Spirit Guardian (extra sparkle on weak-point hits) */
  playAuroraBossHit(isWeakPoint = false): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const chord = isWeakPoint
        ? [1046.5, 1567.98, 2093.0, 3135.96, 4186.01]
        : [880.0, 1318.51, 1760.0, 2637.02];

      chord.forEach((f, idx) => {
        const t0 = now + idx * 0.022;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * (isWeakPoint ? 1.02 : 0.99), t0 + 0.34);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(isWeakPoint ? 0.095 : 0.075, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.36);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.39);
      });
    } catch {
      // Ignore
    }
  }

  /** Shimmering glass-bell deflection ping when a snowball clips the Guardian's swirling stardust rings */
  playAuroraRingDeflect(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const freqs = [1975.53, 2959.96, 3951.07];
      freqs.forEach((f, i) => {
        const t0 = now + i * 0.015;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 0.84, t0 + 0.16);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.068, t0 + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.18);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.2);
      });
    } catch {
      // Ignore
    }
  }

  /** Celebratory aurora burst fanfare when the Aurora Spirit Guardian is defeated */
  playAuroraBossDefeat(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const arp = [659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0, 2637.02, 3135.96];
      arp.forEach((f, idx) => {
        const t0 = now + idx * 0.052;
        const osc = ctx.createOscillator();
        const over = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        over.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        over.frequency.setValueAtTime(f * 2, t0);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.095, t0 + 0.016);
        g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.68);
        osc.connect(g);
        const oG = ctx.createGain();
        oG.gain.value = 0.35;
        over.connect(oG);
        oG.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        over.start(t0);
        osc.stop(t0 + 0.72);
        over.stop(t0 + 0.72);
      });
    } catch {
      // Ignore
    }
  }

  /** Shimmering crystalline alert when an Aurora Crystal Challenge wave begins */
  playCrystalChallengeStart(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [880, 1108.73, 1318.51, 1760, 2217.46];
      notes.forEach((f, i) => {
        const t0 = now + i * 0.048;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.09, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.36);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.38);
      });
    } catch {
      // Ignore
    }
  }

  /** Crisp crystal tick during the final 3 seconds of an Aurora Crystal Challenge wave */
  playCrystalChallengeTick(secsLeft: number): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const freq = secsLeft <= 1 ? 2637.02 : secsLeft <= 2 ? 2093.0 : 1760.0;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(0.085, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0006, now + 0.11);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } catch {
      // Ignore
    }
  }

  /** Triumphant crystal chime fanfare when all Aurora Challenge crystals are shattered in time */
  playCrystalChallengeSuccess(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [1046.5, 1318.51, 1567.98, 2093.0, 2637.02, 3135.96];
      notes.forEach((f, i) => {
        const t0 = now + i * 0.045;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.105, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.55);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.58);
      });
    } catch {
      // Ignore
    }
  }

  /** Soft descending crystal chime when an Aurora Crystal Challenge timer expires */
  playCrystalChallengeFail(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [1174.66, 987.77, 783.99];
      notes.forEach((f, i) => {
        const t0 = now + i * 0.08;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(0.075, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.28);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.3);
      });
    } catch {
      // Ignore
    }
  }

  /** Sharp icy frostback snap when a close volatile crystal chills the player */
  playFrostbackChill(): void {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;

      // Descending icy freeze-down sweep
      const sweep = ctx.createOscillator();
      const g = ctx.createGain();
      sweep.type = 'sawtooth';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3200, now);
      lp.frequency.exponentialRampToValueAtTime(420, now + 0.34);
      sweep.frequency.setValueAtTime(1180, now);
      sweep.frequency.exponentialRampToValueAtTime(220, now + 0.34);
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.38);
      sweep.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      sweep.start(now);
      sweep.stop(now + 0.4);

      // Crisp frost-bite crackle
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(4600, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.15, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      noise.connect(hp);
      hp.connect(ng);
      ng.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.24);
    } catch {
      // Ignore
    }
  }

  destroy(): void {
    this.stopChiptuneLoop();
    if (this.activeYetiVoiceSource) {
      try {
        this.activeYetiVoiceSource.stop();
      } catch {
        // Ignore
      }
      this.activeYetiVoiceSource = null;
    }
    try {
      this.windSource?.stop();
      this.windLfoA?.stop();
      this.windLfoB?.stop();
      this.windHowlLfo?.stop();
      this.windPanLfo?.stop();
    } catch {
      // Ignore
    }
    this.windStarted = false;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Ignore
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
