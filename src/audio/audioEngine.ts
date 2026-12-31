import type { EngineSoundType } from '../types';

/**
 * Multi-layer Web Audio synthesizer routed through a master DynamicsCompressorNode.
 * Profiles:
 *  - piston_light / piston_heavy: propeller blade pulse & harmonic engine buzz (Cessna 172 / P-51D)
 *  - turbofan: deep rumble + high intake fan whine (Boeing 737)
 *  - jet_afterburner / sr71_j58: military turbine roar + crackling afterburner (>85% THR)
 * Dynamic layers: speed-filtered wind, sonic boom, stall warning horn, lock tone,
 * cannon bursts, metallic hit ping, missile whoosh, and deep-drop explosions.
 */
export class FlightAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous engine layers
  private engineGain: GainNode | null = null;
  private oscLow: OscillatorNode | null = null;
  private oscMid: OscillatorNode | null = null;
  private oscWhine: OscillatorNode | null = null;
  private oscLowGain: GainNode | null = null;
  private oscMidGain: GainNode | null = null;
  private oscWhineGain: GainNode | null = null;
  private propLfo: OscillatorNode | null = null;
  private propLfoGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private roarSource: AudioBufferSourceNode | null = null;
  private roarFilter: BiquadFilterNode | null = null;
  private roarGain: GainNode | null = null;

  // Afterburner crackle layer (>85% THR)
  private abSource: AudioBufferSourceNode | null = null;
  private abFilter: BiquadFilterNode | null = null;
  private abGain: GainNode | null = null;

  // Wind layer
  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private activeType: EngineSoundType = 'piston_light';
  private muted = false;
  private initialized = false;
  private lockBeepTimer = 0;
  private stallBeepTimer = 0;

  public unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -15;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6.5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Reusable 2s white noise buffer
      const sr = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Continuous engine bus
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 380;
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.compressor);

      this.oscLow = this.ctx.createOscillator();
      this.oscLow.type = 'sawtooth';
      this.oscLowGain = this.ctx.createGain();
      this.oscLowGain.gain.value = 0.18;
      this.oscLow.connect(this.oscLowGain);
      this.oscLowGain.connect(this.engineFilter);
      this.oscLow.start();

      this.oscMid = this.ctx.createOscillator();
      this.oscMid.type = 'triangle';
      this.oscMidGain = this.ctx.createGain();
      this.oscMidGain.gain.value = 0.12;
      this.oscMid.connect(this.oscMidGain);
      this.oscMidGain.connect(this.engineFilter);
      this.oscMid.start();

      // Propeller RPM pulsation LFO
      this.propLfo = this.ctx.createOscillator();
      this.propLfo.type = 'sine';
      this.propLfo.frequency.value = 14;
      this.propLfoGain = this.ctx.createGain();
      this.propLfoGain.gain.value = 0;
      this.propLfo.connect(this.propLfoGain);
      this.propLfoGain.connect(this.oscLowGain.gain);
      this.propLfo.start();

      this.oscWhine = this.ctx.createOscillator();
      this.oscWhine.type = 'sine';
      this.oscWhineGain = this.ctx.createGain();
      this.oscWhineGain.gain.value = 0;
      this.oscWhine.connect(this.oscWhineGain);
      this.oscWhineGain.connect(this.engineGain);
      this.oscWhine.start();

      // Jet / prop wash roar noise
      this.roarSource = this.ctx.createBufferSource();
      this.roarSource.buffer = this.noiseBuffer;
      this.roarSource.loop = true;
      this.roarFilter = this.ctx.createBiquadFilter();
      this.roarFilter.type = 'bandpass';
      this.roarFilter.frequency.value = 260;
      this.roarFilter.Q.value = 0.7;
      this.roarGain = this.ctx.createGain();
      this.roarGain.gain.value = 0;
      this.roarSource.connect(this.roarFilter);
      this.roarFilter.connect(this.roarGain);
      this.roarGain.connect(this.compressor);
      this.roarSource.start();

      // Dedicated crackling afterburner layer (>85% THR)
      const crackleBuf = this.ctx.createBuffer(1, sr * 2, sr);
      const cData = crackleBuf.getChannelData(0);
      for (let i = 0; i < cData.length; i++) {
        const base = Math.random() * 2 - 1;
        const burst = Math.random() > 0.96 ? 2.4 : 0.65;
        cData[i] = Math.max(-1, Math.min(1, base * burst));
      }
      this.abSource = this.ctx.createBufferSource();
      this.abSource.buffer = crackleBuf;
      this.abSource.loop = true;
      this.abFilter = this.ctx.createBiquadFilter();
      this.abFilter.type = 'bandpass';
      this.abFilter.frequency.value = 980;
      this.abFilter.Q.value = 0.55;
      this.abGain = this.ctx.createGain();
      this.abGain.gain.value = 0;
      this.abSource.connect(this.abFilter);
      this.abFilter.connect(this.abGain);
      this.abGain.connect(this.compressor);
      this.abSource.start();

      // Wind layer
      this.windSource = this.ctx.createBufferSource();
      this.windSource.buffer = this.noiseBuffer;
      this.windSource.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 420;
      this.windFilter.Q.value = 0.9;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      this.windSource.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.compressor);
      this.windSource.start();

      this.initialized = true;
    } catch {
      // Ignore Web Audio errors on restricted contexts
    }
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted() {
    return this.muted;
  }

  public setAircraftSound(type: EngineSoundType) {
    this.activeType = type;
    if (!this.oscLow || !this.oscMid) return;
    if (type === 'piston_light' || type === 'piston_heavy' || type === 'turboprop_heavy') {
      this.oscLow.type = 'sawtooth';
      this.oscMid.type = type === 'turboprop_heavy' ? 'triangle' : 'square';
    } else if (type === 'turbofan' || type === 'turbofan_heavy') {
      this.oscLow.type = 'triangle';
      this.oscMid.type = 'sine';
    } else {
      this.oscLow.type = 'sawtooth';
      this.oscMid.type = 'triangle';
    }
  }

  public update(
    dt: number,
    inFlight: boolean,
    throttle: number,
    speedMs: number,
    mach: number,
    lockState: 'none' | 'acquiring' | 'locked',
    stalling = false,
  ) {
    if (!this.initialized || !this.ctx || !this.engineGain || !this.windGain || !this.roarGain) return;
    const t = this.ctx.currentTime;

    if (!inFlight) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.roarGain.gain.setTargetAtTime(0, t, 0.08);
      this.abGain?.gain.setTargetAtTime(0, t, 0.08);
      this.windGain.gain.setTargetAtTime(0, t, 0.08);
      this.propLfoGain?.gain.setTargetAtTime(0, t, 0.05);
      return;
    }

    const thr = Math.max(0, Math.min(1, throttle));
    const speedFactor = Math.max(0, Math.min(1, speedMs / 360));

    if (this.activeType === 'piston_light') {
      this.oscLow?.frequency.setTargetAtTime(34 + thr * 72, t, 0.05);
      this.oscMid?.frequency.setTargetAtTime(68 + thr * 144, t, 0.05);
      this.engineFilter?.frequency.setTargetAtTime(180 + thr * 360, t, 0.06);
      this.oscLowGain?.gain.setTargetAtTime(0.12 + thr * 0.14, t, 0.05);
      this.oscMidGain?.gain.setTargetAtTime(0.05 + thr * 0.08, t, 0.05);
      this.oscWhineGain?.gain.setTargetAtTime(0, t, 0.05);
      this.propLfo?.frequency.setTargetAtTime(10 + thr * 28, t, 0.06);
      this.propLfoGain?.gain.setTargetAtTime(0.04 + thr * 0.05, t, 0.06);
      this.engineGain.gain.setTargetAtTime(0.14 + thr * 0.24, t, 0.06);
      this.roarGain.gain.setTargetAtTime(0.015 + thr * 0.08, t, 0.06);
      this.roarFilter?.frequency.setTargetAtTime(150 + thr * 220, t, 0.06);
      this.abGain?.gain.setTargetAtTime(0, t, 0.06);
    } else if (this.activeType === 'piston_heavy') {
      this.oscLow?.frequency.setTargetAtTime(42 + thr * 102, t, 0.05);
      this.oscMid?.frequency.setTargetAtTime(84 + thr * 204, t, 0.05);
      this.engineFilter?.frequency.setTargetAtTime(240 + thr * 520, t, 0.06);
      this.oscLowGain?.gain.setTargetAtTime(0.16 + thr * 0.18, t, 0.05);
      this.oscMidGain?.gain.setTargetAtTime(0.08 + thr * 0.12, t, 0.05);
      this.oscWhineGain?.gain.setTargetAtTime(0.02 + thr * 0.04, t, 0.05);
      this.oscWhine?.frequency.setTargetAtTime(190 + thr * 320, t, 0.06);
      this.propLfo?.frequency.setTargetAtTime(12 + thr * 34, t, 0.06);
      this.propLfoGain?.gain.setTargetAtTime(0.06 + thr * 0.07, t, 0.06);
      this.engineGain.gain.setTargetAtTime(0.18 + thr * 0.3, t, 0.06);
      this.roarGain.gain.setTargetAtTime(0.025 + thr * 0.12, t, 0.06);
      this.roarFilter?.frequency.setTargetAtTime(180 + thr * 300, t, 0.06);
      this.abGain?.gain.setTargetAtTime(0, t, 0.06);
    } else if (this.activeType === 'turboprop_heavy') {
      // C-130 4-engine synchronized low-frequency propeller beat + turbine hum
      this.oscLow?.frequency.setTargetAtTime(36 + thr * 48, t, 0.08);
      this.oscMid?.frequency.setTargetAtTime(72 + thr * 96, t, 0.08);
      this.oscWhine?.frequency.setTargetAtTime(260 + thr * 420, t, 0.08);
      this.engineFilter?.frequency.setTargetAtTime(190 + thr * 310, t, 0.08);
      this.oscLowGain?.gain.setTargetAtTime(0.18 + thr * 0.22, t, 0.08);
      this.oscMidGain?.gain.setTargetAtTime(0.09 + thr * 0.14, t, 0.08);
      this.oscWhineGain?.gain.setTargetAtTime(0.02 + thr * 0.055, t, 0.08);
      this.propLfo?.frequency.setTargetAtTime(11 + thr * 19, t, 0.08);
      this.propLfoGain?.gain.setTargetAtTime(0.075 + thr * 0.085, t, 0.08);
      this.engineGain.gain.setTargetAtTime(0.18 + thr * 0.28, t, 0.08);
      this.roarFilter?.frequency.setTargetAtTime(125 + thr * 185, t, 0.08);
      this.roarGain.gain.setTargetAtTime(0.04 + thr * 0.20, t, 0.08);
      this.abGain?.gain.setTargetAtTime(0, t, 0.06);
    } else if (this.activeType === 'turbofan' || this.activeType === 'turbofan_heavy') {
      const heavy = this.activeType === 'turbofan_heavy';
      this.oscLow?.frequency.setTargetAtTime((heavy ? 31 : 46) + thr * (heavy ? 38 : 54), t, 0.09);
      this.oscMid?.frequency.setTargetAtTime((heavy ? 62 : 92) + thr * (heavy ? 76 : 114), t, 0.09);
      this.oscWhine?.frequency.setTargetAtTime((heavy ? 240 : 360) + thr * (heavy ? 540 : 760), t, 0.09);
      this.engineFilter?.frequency.setTargetAtTime((heavy ? 120 : 160) + thr * (heavy ? 310 : 420), t, 0.09);
      this.oscLowGain?.gain.setTargetAtTime((heavy ? 0.20 : 0.15) + thr * (heavy ? 0.22 : 0.17), t, 0.09);
      this.oscMidGain?.gain.setTargetAtTime(0.06 + thr * 0.1, t, 0.09);
      this.oscWhineGain?.gain.setTargetAtTime(0.025 + thr * (heavy ? 0.08 : 0.095), t, 0.09);
      this.propLfoGain?.gain.setTargetAtTime(0, t, 0.06);
      this.engineGain.gain.setTargetAtTime((heavy ? 0.18 : 0.16) + thr * (heavy ? 0.29 : 0.26), t, 0.09);
      this.roarFilter?.frequency.setTargetAtTime((heavy ? 95 : 140) + thr * (heavy ? 220 : 300), t, 0.09);
      this.roarGain.gain.setTargetAtTime(0.04 + thr * (heavy ? 0.30 : 0.24), t, 0.09);
      this.abGain?.gain.setTargetAtTime(0, t, 0.06);
    } else {
      // jet_afterburner or sr71_j58 — crackling afterburner engages > 85% THR
      const isSr = this.activeType === 'sr71_j58';
      const ab = Math.max(0, (thr - 0.85) / 0.15);
      const machBoost = Math.min(0.45, Math.max(0, mach - 0.8) * 0.22);
      this.oscLow?.frequency.setTargetAtTime((isSr ? 50 : 64) + thr * (isSr ? 62 : 76), t, 0.06);
      this.oscMid?.frequency.setTargetAtTime((isSr ? 100 : 128) + thr * 145, t, 0.06);
      this.oscWhine?.frequency.setTargetAtTime((isSr ? 520 : 680) + thr * (isSr ? 1180 : 990), t, 0.06);
      this.engineFilter?.frequency.setTargetAtTime(220 + thr * 760 + ab * 960, t, 0.06);
      this.oscLowGain?.gain.setTargetAtTime(0.12 + thr * 0.18 + ab * 0.14, t, 0.06);
      this.oscMidGain?.gain.setTargetAtTime(0.05 + thr * 0.12, t, 0.06);
      this.oscWhineGain?.gain.setTargetAtTime(0.015 + thr * 0.075, t, 0.06);
      this.propLfoGain?.gain.setTargetAtTime(0, t, 0.05);
      this.engineGain.gain.setTargetAtTime(0.14 + thr * 0.24 + ab * 0.12, t, 0.06);
      this.roarFilter?.frequency.setTargetAtTime(220 + thr * 520 + ab * 420 + machBoost * 600, t, 0.06);
      this.roarGain.gain.setTargetAtTime(0.03 + thr * 0.26 + ab * 0.22 + machBoost * 0.12, t, 0.06);
      this.abFilter?.frequency.setTargetAtTime(650 + ab * 880 + (isSr ? 240 : 0), t, 0.06);
      this.abGain?.gain.setTargetAtTime(ab * (isSr ? 0.28 : 0.22), t, 0.05);
    }

    // Wind rush filtered by airspeed
    this.windFilter?.frequency.setTargetAtTime(280 + speedFactor * 1450, t, 0.08);
    this.windGain.gain.setTargetAtTime(speedFactor * 0.24, t, 0.08);

    // Radar lock tone
    if (lockState !== 'none') {
      this.lockBeepTimer -= dt;
      if (this.lockBeepTimer <= 0) {
        this.playLockTone(lockState === 'locked');
        this.lockBeepTimer = lockState === 'locked' ? 0.12 : 0.34;
      }
    } else {
      this.lockBeepTimer = 0;
    }

    // Stall warning horn
    if (stalling) {
      this.stallBeepTimer -= dt;
      if (this.stallBeepTimer <= 0) {
        this.playStallHorn();
        this.stallBeepTimer = 0.28;
      }
    } else {
      this.stallBeepTimer = 0;
    }
  }

  private playStallHorn() {
    if (!this.ctx || !this.compressor || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.linearRampToValueAtTime(495, t + 0.18);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  private playLockTone(solid: boolean) {
    if (!this.ctx || !this.compressor || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(solid ? 1280 : 760, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(solid ? 0.085 : 0.055, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (solid ? 0.11 : 0.09));
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  public playCannonShot(heavy: boolean) {
    if (!this.ctx || !this.compressor || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 640 : 980, t);
    filter.Q.value = 1.4;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.24 : 0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.075 : 0.05));
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    src.start(t);
    src.stop(t + 0.08);
  }

  public playHitMarker() {
    if (!this.ctx || !this.compressor || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2150, t);
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.06);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  public playMissileLaunch() {
    if (!this.ctx || !this.compressor || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, t);
    filter.frequency.exponentialRampToValueAtTime(340, t + 0.65);
    filter.Q.value = 1.1;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.32, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    src.start(t);
    src.stop(t + 0.72);
  }

  public playExplosion() {
    if (!this.ctx || !this.compressor || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(560, t);
    filter.frequency.exponentialRampToValueAtTime(48, t + 1.05);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.58, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    src.start(t);
    src.stop(t + 1.12);

    const boom = this.ctx.createOscillator();
    const boomGain = this.ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(102, t);
    boom.frequency.exponentialRampToValueAtTime(24, t + 0.55);
    boomGain.gain.setValueAtTime(0.48, t);
    boomGain.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
    boom.connect(boomGain);
    boomGain.connect(this.compressor);
    boom.start(t);
    boom.stop(t + 0.6);
  }

  public playSonicBoom() {
    if (!this.ctx || !this.compressor || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(860, t);
    filter.frequency.exponentialRampToValueAtTime(60, t + 0.58);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.52, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.64);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    src.start(t);
    src.stop(t + 0.66);

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(118, t);
    sub.frequency.exponentialRampToValueAtTime(28, t + 0.38);
    subGain.gain.setValueAtTime(0.42, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    sub.connect(subGain);
    subGain.connect(this.compressor);
    sub.start(t);
    sub.stop(t + 0.44);
  }

  public playGearToggle() {
    if (!this.ctx || !this.compressor || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.linearRampToValueAtTime(85, t + 0.22);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  public playStartupSequence(soundType: EngineSoundType) {
    if (!this.ctx || !this.compressor || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const isPiston = soundType === 'piston_light' || soundType === 'piston_heavy';

    if (isPiston) {
      // Rhythmic starter crank + ignition bark
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(28, t);
      osc.frequency.exponentialRampToValueAtTime(76, t + 1.5);
      osc.frequency.exponentialRampToValueAtTime(52, t + 2.4);
      gain.gain.setValueAtTime(0.01, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(t);
      osc.stop(t + 2.55);
    } else {
      // Rising turbine compressor spool-up whine
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(920, t + 2.6);
      gain.gain.setValueAtTime(0.005, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 1.8);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 2.8);
      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(t);
      osc.stop(t + 2.85);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isPiston ? 160 : 280, t);
    filter.frequency.exponentialRampToValueAtTime(isPiston ? 380 : 1080, t + 2.3);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.001, t);
    nGain.gain.linearRampToValueAtTime(isPiston ? 0.14 : 0.22, t + 1.6);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 2.6);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.compressor);
    src.start(t);
    src.stop(t + 2.7);
  }

  public playMissionComplete() {
    if (!this.ctx || !this.compressor || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      const st = t + i * 0.11;
      osc.frequency.setValueAtTime(freq, st);
      gain.gain.setValueAtTime(0.001, st);
      gain.gain.linearRampToValueAtTime(0.11, st + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, st + 0.36);
      osc.connect(gain);
      gain.connect(this.compressor!);
      osc.start(st);
      osc.stop(st + 0.38);
    });
  }

  public dispose() {
    try {
      this.oscLow?.stop();
      this.oscMid?.stop();
      this.oscWhine?.stop();
      this.propLfo?.stop();
      this.roarSource?.stop();
      this.abSource?.stop();
      this.windSource?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.initialized = false;
  }
}
