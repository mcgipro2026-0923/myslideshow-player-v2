import type { AudioAnalysisFrame, AudioTrackMeta } from '../types/studio';

/**
 * Generates a warm, chill downtempo 96 BPM demo beat directly in memory
 * using OfflineAudioContext so users can audition beat-sync immediately
 * with zero external audio fetches.
 */
async function renderDemoTrackBuffer(): Promise<AudioBuffer> {
  const sampleRate = 44100;
  const bpm = 96;
  const beatDur = 60 / bpm; // 0.625s
  const bars = 8; // 32 beats => 20.0s seamless loop
  const totalDuration = bars * 4 * beatDur;
  const offline = new OfflineAudioContext(2, Math.floor(sampleRate * totalDuration), sampleRate);

  const master = offline.createGain();
  master.gain.value = 0.72;
  master.connect(offline.destination);

  // Soft warm compressor so demo groove feels studio-mastered
  const comp = offline.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 18;
  comp.ratio.value = 3.5;
  comp.attack.value = 0.01;
  comp.release.value = 0.18;
  comp.connect(master);

  // Warm chord progression (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
  const chords = [
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [164.81, 196.0, 246.94, 293.66], // Em7
    [146.83, 174.61, 220.0, 261.63], // Dm7
    [130.81, 164.81, 196.0, 246.94], // Cmaj7
  ];

  // Rhodes-like warm electric piano pad
  for (let bar = 0; bar < bars; bar++) {
    const startTime = bar * 4 * beatDur;
    const chord = chords[bar % chords.length];
    const barLen = 4 * beatDur;

    // Gentle rhythmic comping on beat 1 and syncopated 2.5
    const hits = [0, 2.5 * beatDur];
    hits.forEach((offset, hitIdx) => {
      const t = startTime + offset;
      const dur = hitIdx === 0 ? 2.3 * beatDur : 1.45 * beatDur;
      chord.forEach((freq, noteIdx) => {
        const osc = offline.createOscillator();
        const overtone = offline.createOscillator();
        const filter = offline.createBiquadFilter();
        const env = offline.createGain();

        osc.type = 'triangle';
        osc.frequency.value = freq;
        overtone.type = 'sine';
        overtone.frequency.value = freq * 2;

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(hitIdx === 0 ? 1450 : 980, t);
        filter.frequency.exponentialRampToValueAtTime(520, t + dur);

        const peak = (hitIdx === 0 ? 0.085 : 0.05) * (noteIdx === 0 ? 1.1 : 0.9);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(peak, t + 0.028);
        env.gain.exponentialRampToValueAtTime(0.0008, t + dur);

        const overtoneGain = offline.createGain();
        overtoneGain.gain.value = 0.22;

        osc.connect(filter);
        overtone.connect(overtoneGain);
        overtoneGain.connect(filter);
        filter.connect(env);
        env.connect(comp);

        osc.start(t);
        overtone.start(t);
        osc.stop(t + dur + 0.05);
        overtone.stop(t + dur + 0.05);
      });
    });

    // Warm sub bass following chord root
    const bassFreq = chord[0] / 2;
    const bassOsc = offline.createOscillator();
    const bassGain = offline.createGain();
    bassOsc.type = 'sine';
    bassOsc.frequency.value = bassFreq;
    bassGain.gain.setValueAtTime(0.0001, startTime);
    bassGain.gain.linearRampToValueAtTime(0.24, startTime + 0.04);
    bassGain.gain.exponentialRampToValueAtTime(0.06, startTime + barLen * 0.9);
    bassGain.gain.linearRampToValueAtTime(0.0001, startTime + barLen);
    bassOsc.connect(bassGain);
    bassGain.connect(comp);
    bassOsc.start(startTime);
    bassOsc.stop(startTime + barLen + 0.05);
  }

  // Reusable noise buffer for snare & hi-hat
  const noiseBuffer = offline.createBuffer(1, Math.floor(sampleRate * 0.4), sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseData.length; i++) {
    noiseData[i] = Math.random() * 2 - 1;
  }

  // Crisp chill-hop drum pattern across every beat
  for (let beat = 0; beat < bars * 4; beat++) {
    const t = beat * beatDur;
    const posInBar = beat % 4;

    // Kick on 1 & 3 (plus subtle ghost on 2.75 every second bar)
    if (posInBar === 0 || posInBar === 2) {
      triggerKick(offline, comp, t, posInBar === 0 ? 0.92 : 0.78);
    }
    if (Math.floor(beat / 4) % 2 === 1 && posInBar === 2) {
      triggerKick(offline, comp, t + beatDur * 0.75, 0.45);
    }

    // Soft rim/snare on 2 & 4
    if (posInBar === 1 || posInBar === 3) {
      const src = offline.createBufferSource();
      src.buffer = noiseBuffer;
      const bp = offline.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1850;
      bp.Q.value = 1.4;
      const env = offline.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.24, t + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
      src.connect(bp);
      bp.connect(env);
      env.connect(comp);
      src.start(t);
      src.stop(t + 0.16);

      // Subtle wooden body tone
      const tone = offline.createOscillator();
      const toneEnv = offline.createGain();
      tone.type = 'triangle';
      tone.frequency.setValueAtTime(215, t);
      tone.frequency.exponentialRampToValueAtTime(115, t + 0.07);
      toneEnv.gain.setValueAtTime(0.12, t);
      toneEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      tone.connect(toneEnv);
      toneEnv.connect(comp);
      tone.start(t);
      tone.stop(t + 0.09);
    }

    // Brushed eighth-note hi-hats
    for (let sub = 0; sub < 2; sub++) {
      const ht = t + sub * (beatDur * 0.52);
      if (ht >= totalDuration) continue;
      const hat = offline.createBufferSource();
      hat.buffer = noiseBuffer;
      const hp = offline.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = sub === 0 ? 7200 : 8800;
      const env = offline.createGain();
      const vol = sub === 0 ? 0.065 : 0.04;
      env.gain.setValueAtTime(0.0001, ht);
      env.gain.linearRampToValueAtTime(vol, ht + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0005, ht + 0.055);
      hat.connect(hp);
      hp.connect(env);
      env.connect(comp);
      hat.start(ht);
      hat.stop(ht + 0.07);
    }
  }

  return offline.startRendering();
}

function triggerKick(
  ctx: OfflineAudioContext,
  destination: AudioNode,
  time: number,
  strength: number
): void {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(145, time);
  osc.frequency.exponentialRampToValueAtTime(46, time + 0.095);
  osc.frequency.exponentialRampToValueAtTime(34, time + 0.24);

  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(0.75 * strength, time + 0.008);
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.28);

  osc.connect(env);
  env.connect(destination);
  osc.start(time);
  osc.stop(time + 0.3);
}

/**
 * Computes normalized waveform bars for rendering an interactive scrubber.
 */
export function extractWaveform(buffer: AudioBuffer, bars = 120): number[] {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
  const blockSize = Math.max(1, Math.floor(ch0.length / bars));
  const raw: number[] = [];
  let maxVal = 0;

  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    const end = Math.min(ch0.length, start + blockSize);
    let sumSq = 0;
    const step = Math.max(1, Math.floor((end - start) / 256));
    let count = 0;
    for (let j = start; j < end; j += step) {
      const s = 0.5 * (ch0[j] + ch1[j]);
      sumSq += s * s;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    raw.push(rms);
    if (rms > maxVal) maxVal = rms;
  }

  const norm = maxVal > 0.001 ? maxVal : 1;
  return raw.map((v) => Math.max(0.08, Math.min(1, v / norm)));
}

/**
 * Offline onset/beat peak detector on energy envelope to locate beat timestamps
 * and estimate overall BPM for any uploaded audio file.
 */
export function detectBeatsAndBpm(buffer: AudioBuffer): {
  beatTimes: number[];
  bpm: number;
} {
  const sampleRate = buffer.sampleRate;
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;

  // Frame size ~23ms with ~11.5ms hop
  const hop = Math.max(256, Math.floor(sampleRate * 0.015));
  const frames = Math.floor(ch0.length / hop);
  const energy = new Float32Array(frames);

  // Simple one-pole low-pass filter to emphasize kick/bass transients (~180Hz)
  const rc = 1 / (2 * Math.PI * 180);
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);
  let lp = 0;

  for (let f = 0; f < frames; f++) {
    const start = f * hop;
    const end = Math.min(ch0.length, start + hop);
    let sum = 0;
    for (let i = start; i < end; i++) {
      const mono = 0.5 * (ch0[i] + ch1[i]);
      lp = lp + alpha * (mono - lp);
      sum += lp * lp;
    }
    energy[f] = Math.sqrt(sum / Math.max(1, end - start));
  }

  // Positive flux onset envelope
  const flux = new Float32Array(frames);
  for (let f = 1; f < frames; f++) {
    const diff = energy[f] - energy[f - 1];
    flux[f] = diff > 0 ? diff : 0;
  }

  // Adaptive local threshold peak picking
  const windowFrames = Math.floor(0.65 / (hop / sampleRate));
  const minGapFrames = Math.floor(0.32 / (hop / sampleRate)); // <= ~187 BPM
  const beatTimes: number[] = [];
  let lastPeakFrame = -minGapFrames;

  for (let f = 2; f < frames - 2; f++) {
    const val = flux[f];
    if (val <= 0) continue;
    if (val < flux[f - 1] || val < flux[f + 1]) continue;
    if (f - lastPeakFrame < minGapFrames) continue;

    const wStart = Math.max(0, f - windowFrames);
    const wEnd = Math.min(frames, f + windowFrames);
    let mean = 0;
    let count = 0;
    for (let k = wStart; k < wEnd; k++) {
      mean += flux[k];
      count++;
    }
    mean /= Math.max(1, count);

    if (val > mean * 1.48 && val > 0.008) {
      beatTimes.push((f * hop) / sampleRate);
      lastPeakFrame = f;
    }
  }

  // Estimate BPM from inter-beat interval histogram
  if (beatTimes.length < 4) {
    return { beatTimes, bpm: 96 };
  }

  const intervals: number[] = [];
  for (let i = 1; i < beatTimes.length; i++) {
    const d = beatTimes[i] - beatTimes[i - 1];
    if (d >= 0.3 && d <= 1.2) {
      intervals.push(d);
    }
  }

  if (intervals.length < 3) {
    return { beatTimes, bpm: 96 };
  }

  // Bin rounded BPMs to find the dominant tempo
  const bins = new Map<number, number>();
  for (const iv of intervals) {
    let candidate = 60 / iv;
    while (candidate < 75) candidate *= 2;
    while (candidate > 165) candidate /= 2;
    const rounded = Math.round(candidate / 2) * 2;
    bins.set(rounded, (bins.get(rounded) || 0) + 1);
  }

  let bestBpm = 96;
  let bestCount = -1;
  bins.forEach((count, bpmVal) => {
    if (count > bestCount) {
      bestCount = count;
      bestBpm = bpmVal;
    }
  });

  // If sparse peaks missed some steady beats, gently normalize
  return { beatTimes, bpm: Math.max(68, Math.min(168, bestBpm)) };
}

function isBufferSilent(buffer: AudioBuffer): boolean {
  const ch0 = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(ch0.length / 2000));
  let peak = 0;
  for (let i = 0; i < ch0.length; i += step) {
    const a = Math.abs(ch0[i]);
    if (a > peak) peak = a;
    if (peak > 0.002) return false;
  }
  return true;
}

function generateFallbackWaveform(bars = 110): number[] {
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const wave =
      0.38 +
      0.24 * Math.sin(i * 0.42) +
      0.16 * Math.cos(i * 0.91) +
      0.14 * Math.abs(Math.sin(i * 1.7));
    out.push(Math.max(0.16, Math.min(0.95, wave)));
  }
  return out;
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private mediaStreamDest: MediaStreamAudioDestinationNode | null = null;

  // Buffer-backed playback (MP3, WAV, M4A, OGG, and most MP4/MOV/WebM videos)
  private source: AudioBufferSourceNode | null = null;
  private buffer: AudioBuffer | null = null;

  // MediaElement fallback (for video containers decodeAudioData cannot parse directly)
  private mediaEl: HTMLVideoElement | null = null;
  private mediaElSource: MediaElementAudioSourceNode | null = null;
  private mediaElUrl: string | null = null;
  private mediaRoutedToWebAudio = false;
  private mode: 'buffer' | 'element' = 'buffer';

  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));
  private startedAt = 0;
  private offset = 0;
  private playing = false;
  private loop = true;
  private volume = 0.85;
  private muted = false;
  private lastBass = 0;
  private lastBeatHitTime = 0;
  private avgBassEnergy = 0.25;

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.65;
      this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : this.volume;

      this.mediaStreamDest = this.ctx.createMediaStreamDestination();

      this.gainNode.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.gainNode.connect(this.mediaStreamDest);
    }
    return this.ctx;
  }

  /**
   * Call synchronously inside a user click/tap gesture to reliably unlock
   * Web Audio on Chrome, Safari, iOS, and mobile WebViews.
   */
  public unlock(): void {
    try {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      // Play a tiny 1-sample silent buffer to satisfy iOS Safari hardware unlock
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const node = ctx.createBufferSource();
      node.buffer = silent;
      node.connect(ctx.destination);
      node.start(0);
    } catch {
      // Ignore unlock errors on restricted contexts
    }
  }

  public getAudioState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  public async loadDemoTrack(): Promise<AudioTrackMeta> {
    this.cleanupAllSources();
    const buf = await renderDemoTrackBuffer();
    this.mode = 'buffer';
    this.buffer = buf;
    this.offset = 0;
    this.playing = false;

    const bpm = 96;
    const beatDur = 60 / bpm;
    const beatTimes: number[] = [];
    for (let t = 0; t < buf.duration; t += beatDur) {
      beatTimes.push(t);
    }
    const waveform = extractWaveform(buf, 110);

    return {
      name: 'Sunset Groove (Demo Beat)',
      duration: buf.duration,
      bpm,
      isDemo: true,
      sourceType: 'demo',
      beatTimes,
      waveform,
    };
  }

  /**
   * Loads either an audio file (MP3, WAV, M4A, OGG, AAC) OR a video file
   * (MP4, MOV, WebM, MKV, M4V) and extracts its audio track for beat syncing.
   */
  public async loadMediaFile(file: File): Promise<AudioTrackMeta> {
    this.cleanupAllSources();
    const ctx = this.ensureContext();
    const isVideo =
      file.type.startsWith('video/') ||
      /\.(mp4|mov|webm|mkv|m4v|avi|3gp|ogv)$/i.test(file.name);
    const cleanName = file.name.replace(/\.[^/.]+$/, '');

    // Fast path: decode audio track straight into an AudioBuffer for exact waveform & BPM
    try {
      const arrayBuffer = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      if (decoded.duration > 0.1 && !isBufferSilent(decoded)) {
        this.mode = 'buffer';
        this.buffer = decoded;
        this.offset = 0;
        this.playing = false;

        const { beatTimes, bpm } = detectBeatsAndBpm(decoded);
        const waveform = extractWaveform(decoded, 110);

        return {
          name: cleanName,
          duration: decoded.duration,
          bpm,
          isDemo: false,
          sourceType: isVideo ? 'video' : 'audio',
          beatTimes,
          waveform,
          fileSizeBytes: file.size,
        };
      }
    } catch {
      // Fall through to HTMLVideoElement audio extraction fallback for tricky video containers
    }

    // Fallback path: play media via hidden in-DOM <video> element (no crossOrigin on local blob!)
    const url = URL.createObjectURL(file);
    const videoEl = document.createElement('video');
    videoEl.src = url;
    videoEl.preload = 'auto';
    videoEl.playsInline = true;
    videoEl.setAttribute('playsinline', '');
    videoEl.setAttribute('webkit-playsinline', '');
    videoEl.setAttribute('aria-hidden', 'true');
    videoEl.loop = this.loop;
    videoEl.muted = false;
    videoEl.volume = this.muted ? 0 : this.volume;
    videoEl.style.position = 'fixed';
    videoEl.style.width = '1px';
    videoEl.style.height = '1px';
    videoEl.style.opacity = '0';
    videoEl.style.pointerEvents = 'none';
    videoEl.style.bottom = '0';
    videoEl.style.left = '0';
    document.body.appendChild(videoEl);

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        reject(new Error('Timeout loading media metadata'));
      }, 15000);

      videoEl.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      videoEl.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Cannot play media file'));
      };
      videoEl.load();
    });

    if (!Number.isFinite(videoEl.duration) || videoEl.duration <= 0) {
      videoEl.remove();
      URL.revokeObjectURL(url);
      throw new Error('Empty media duration');
    }

    // Route through Web Audio API for FFT beat detection + WebM recording whenever possible
    let routed = false;
    try {
      const elemSource = ctx.createMediaElementSource(videoEl);
      elemSource.connect(this.gainNode!);
      this.mediaElSource = elemSource;
      videoEl.volume = 1; // GainNode handles volume/mute when routed
      routed = true;
    } catch {
      // If browser blocks MediaElementSource, let <video> output straight to speakers!
      this.mediaElSource = null;
      videoEl.volume = this.muted ? 0 : this.volume;
      routed = false;
    }

    this.mode = 'element';
    this.mediaEl = videoEl;
    this.mediaElUrl = url;
    this.mediaRoutedToWebAudio = routed;
    this.buffer = null;
    this.offset = 0;
    this.playing = false;

    videoEl.onended = () => {
      if (!this.loop && this.mediaEl === videoEl) {
        this.playing = false;
        this.offset = 0;
      }
    };

    const fallbackBpm = 104;
    const step = 60 / fallbackBpm;
    const beatTimes: number[] = [];
    for (let t = 0; t < videoEl.duration; t += step) {
      beatTimes.push(t);
    }

    return {
      name: cleanName,
      duration: videoEl.duration,
      bpm: fallbackBpm,
      isDemo: false,
      sourceType: isVideo ? 'video' : 'audio',
      beatTimes,
      waveform: generateFallbackWaveform(110),
      fileSizeBytes: file.size,
    };
  }

  public async loadAudioFile(file: File): Promise<AudioTrackMeta> {
    return this.loadMediaFile(file);
  }

  public async play(): Promise<void> {
    const ctx = this.ensureContext();

    // Ensure GainNode reflects latest volume/mute state immediately
    if (this.gainNode) {
      this.gainNode.gain.cancelScheduledValues(ctx.currentTime);
      this.gainNode.gain.value = this.muted ? 0 : this.volume;
    }

    if (ctx.state === 'suspended') {
      try {
        await Promise.race([
          ctx.resume(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
        ]);
      } catch {
        // Proceed anyway — element fallback may still play
      }
    }

    if (this.mode === 'element' && this.mediaEl) {
      this.mediaEl.loop = this.loop;
      this.mediaEl.muted = this.muted;
      if (!this.mediaRoutedToWebAudio) {
        this.mediaEl.volume = this.muted ? 0 : this.volume;
      } else {
        this.mediaEl.volume = 1;
      }
      await this.mediaEl.play();
      this.playing = true;
      return;
    }

    if (!this.buffer) {
      throw new Error('No audio track loaded');
    }
    this.stopBufferSource();

    const safeOffset =
      this.offset >= this.buffer.duration ? 0 : Math.max(0, this.offset);
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.loop = this.loop;
    src.connect(this.gainNode!);
    src.onended = () => {
      if (this.source === src && !this.loop) {
        this.playing = false;
        this.offset = 0;
      }
    };

    src.start(0, safeOffset);
    this.source = src;
    this.startedAt = ctx.currentTime - safeOffset;
    this.playing = true;

    // Warn caller if browser kept AudioContext blocked
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {
        // Ignore resume rejection
      }
    }
  }

  public pause(): void {
    if (!this.playing) return;
    if (this.mode === 'element' && this.mediaEl) {
      this.offset = this.mediaEl.currentTime;
      this.mediaEl.pause();
      this.playing = false;
      return;
    }
    if (!this.ctx || !this.buffer) return;
    this.offset = this.getCurrentTime();
    this.stopBufferSource();
    this.playing = false;
  }

  public seek(seconds: number): void {
    const dur = this.getDuration();
    if (dur <= 0) return;
    const clamped = Math.max(0, Math.min(dur - 0.01, seconds));
    this.offset = clamped;

    if (this.mode === 'element' && this.mediaEl) {
      this.mediaEl.currentTime = clamped;
      return;
    }

    if (this.playing) {
      void this.play();
    }
  }

  public setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
      this.gainNode.gain.value = this.muted ? 0 : this.volume;
    }
    if (this.mediaEl && !this.mediaRoutedToWebAudio) {
      this.mediaEl.volume = this.muted ? 0 : this.volume;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
      this.gainNode.gain.value = muted ? 0 : this.volume;
    }
    if (this.mediaEl) {
      this.mediaEl.muted = muted;
      if (!this.mediaRoutedToWebAudio) {
        this.mediaEl.volume = muted ? 0 : this.volume;
      }
    }
  }

  public setLoop(loop: boolean): void {
    this.loop = loop;
    if (this.source) {
      this.source.loop = loop;
    }
    if (this.mediaEl) {
      this.mediaEl.loop = loop;
    }
  }

  public getCurrentTime(): number {
    if (this.mode === 'element' && this.mediaEl) {
      return this.mediaEl.currentTime || 0;
    }
    if (!this.buffer) return 0;
    if (!this.playing || !this.ctx) {
      return this.offset;
    }
    const elapsed = Math.max(0, this.ctx.currentTime - this.startedAt);
    return this.loop
      ? elapsed % this.buffer.duration
      : Math.min(this.buffer.duration, elapsed);
  }

  public getDuration(): number {
    if (this.mode === 'element' && this.mediaEl) {
      return Number.isFinite(this.mediaEl.duration) ? this.mediaEl.duration : 0;
    }
    return this.buffer ? this.buffer.duration : 0;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public isUsingElementFallback(): boolean {
    return this.mode === 'element';
  }

  public getAudioStreamTrack(): MediaStreamTrack | null {
    if (!this.mediaStreamDest) return null;
    const tracks = this.mediaStreamDest.stream.getAudioTracks();
    return tracks.length > 0 ? tracks[0] : null;
  }

  public sampleFrame(): AudioAnalysisFrame {
    if (!this.playing || !this.analyser || !this.ctx) {
      return { bass: 0, mid: 0, overall: 0, beatHit: false };
    }

    this.analyser.getByteFrequencyData(this.freqData);
    const data = this.freqData;

    // Bins 1..8 emphasize punchy kick/bass (~40Hz..340Hz)
    let bassSum = 0;
    for (let i = 1; i <= 8; i++) bassSum += data[i];
    const bass = bassSum / (8 * 255);

    // Bins 9..44 cover vocals & snares (~380Hz..1.9kHz)
    let midSum = 0;
    for (let i = 9; i <= 44; i++) midSum += data[i];
    const mid = midSum / (36 * 255);

    let allSum = 0;
    for (let i = 0; i < 84; i++) allSum += data[i];
    const overall = allSum / (84 * 255);

    const now = performance.now();
    this.avgBassEnergy = this.avgBassEnergy * 0.94 + bass * 0.06;
    const delta = bass - this.lastBass;
    this.lastBass = this.lastBass * 0.68 + bass * 0.32;

    const minFloor = Math.max(0.24, this.avgBassEnergy * 1.12);
    let beatHit = false;
    if (delta > 0.06 && bass > minFloor && now - this.lastBeatHitTime > 240) {
      beatHit = true;
      this.lastBeatHitTime = now;
    }

    return { bass, mid, overall, beatHit };
  }

  private stopBufferSource(): void {
    if (this.source) {
      try {
        this.source.onended = null;
        this.source.stop();
      } catch {
        // Ignore already-stopped source errors
      }
      this.source.disconnect();
      this.source = null;
    }
  }

  private cleanupElementSource(): void {
    if (this.mediaEl) {
      this.mediaEl.pause();
      this.mediaEl.onended = null;
      this.mediaEl.removeAttribute('src');
      this.mediaEl.load();
      this.mediaEl.remove();
      this.mediaEl = null;
    }
    if (this.mediaElSource) {
      try {
        this.mediaElSource.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.mediaElSource = null;
    }
    if (this.mediaElUrl) {
      URL.revokeObjectURL(this.mediaElUrl);
      this.mediaElUrl = null;
    }
    this.mediaRoutedToWebAudio = false;
  }

  private cleanupAllSources(): void {
    this.stopBufferSource();
    this.cleanupElementSource();
    this.playing = false;
    this.avgBassEnergy = 0.25;
    this.lastBass = 0;
  }

  public dispose(): void {
    this.cleanupAllSources();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.analyser = null;
    this.gainNode = null;
    this.mediaStreamDest = null;
  }
}
