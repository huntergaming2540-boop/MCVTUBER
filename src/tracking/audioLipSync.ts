/**
 * Real-time Web Audio API Microphone Lip-Sync Engine.
 * Computes speech-band (200Hz–3400Hz) FFT formant energy blended with time-domain RMS
 * using a noise gate and fast-attack / smooth-release envelope for expressive VTuber mouth motion.
 */
export class AudioLipSyncEngine {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;
  private timeBins: Float32Array<ArrayBuffer> | null = null;

  private active = false;
  private smoothedLevel = 0;

  isActive(): boolean {
    return this.active;
  }

  async start(): Promise<void> {
    if (this.active) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone capture is not supported in this browser.');
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        throw new Error('Microphone permission was denied. Allow microphone access to enable audio lip-sync.');
      }
      if (err instanceof DOMException && err.name === 'NotFoundError') {
        throw new Error('No microphone was detected on this device.');
      }
      throw new Error('Unable to access microphone for audio lip-sync.');
    }

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const audioCtx = new AudioCtxCtor();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.55;

    const source = audioCtx.createMediaStreamSource(stream);
    source.connect(analyser);

    this.stream = stream;
    this.audioCtx = audioCtx;
    this.analyser = analyser;
    this.source = source;
    this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.timeBins = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
    this.smoothedLevel = 0;
    this.active = true;
  }

  /** Re-activates the Web Audio context if browser occlusion suspended it. */
  ensureRunning(): void {
    if (this.active && this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
  }

  /** Samples current normalized speech amplitude (0..1) with speech-band gating. */
  sampleLevel(dtSec: number): number {
    if (!this.active || !this.analyser || !this.freqBins || !this.timeBins || !this.audioCtx) {
      this.smoothedLevel = Math.max(0, this.smoothedLevel - dtSec * 6);
      return this.smoothedLevel;
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }

    this.analyser.getByteFrequencyData(this.freqBins);
    this.analyser.getFloatTimeDomainData(this.timeBins);

    // 1. Speech formant band energy (~200Hz .. 3400Hz)
    const binHz = this.audioCtx.sampleRate / this.analyser.fftSize;
    const minBin = Math.max(1, Math.floor(200 / binHz));
    const maxBin = Math.min(this.freqBins.length - 1, Math.ceil(3400 / binHz));
    let bandSum = 0;
    let bandCount = 0;
    for (let i = minBin; i <= maxBin; i++) {
      bandSum += this.freqBins[i] / 255;
      bandCount++;
    }
    const bandEnergy = bandCount > 0 ? bandSum / bandCount : 0;

    // 2. Time-domain RMS amplitude
    let sqSum = 0;
    for (let i = 0; i < this.timeBins.length; i++) {
      const s = this.timeBins[i];
      sqSum += s * s;
    }
    const rms = Math.sqrt(sqSum / this.timeBins.length);

    // Combine speech band + RMS with noise floor gate (suppresses room fan hum)
    const raw = Math.max(bandEnergy * 2.1, rms * 5.2);
    const noiseFloor = 0.055;
    const gated = Math.max(0, Math.min(1, (raw - noiseFloor) / (0.62 - noiseFloor)));

    // Fast attack (mouth pops open on syllables), smooth natural release
    const rate = gated > this.smoothedLevel ? 28 : 13;
    const alpha = 1 - Math.exp(-rate * Math.min(dtSec, 0.05));
    this.smoothedLevel += (gated - this.smoothedLevel) * alpha;
    return this.smoothedLevel;
  }

  stop(): void {
    this.active = false;
    this.smoothedLevel = 0;
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.freqBins = null;
    this.timeBins = null;
  }

  dispose(): void {
    this.stop();
  }
}
