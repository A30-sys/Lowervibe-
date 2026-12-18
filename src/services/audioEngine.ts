import { EqPreset } from '../types';

/**
 * LOWERVIBE Dual-Deck Streaming Audio Engine
 * - Two HTMLAudioElement decks for real 0-12s equal-power crossfades and gapless transitions
 * - Working Web Audio 3-band EQ (flat | bass_boost | vocal | treble), DynamicsCompressor normalization, and Mono Audio
 * - Safe fallback to native <audio> playback if a remote stream lacks CORS headers
 */

export type SynthPreset =
  | 'rainy_rhodes'
  | 'tape_warmth'
  | 'midnight_drift'
  | 'tokyo_dawn'
  | 'ambient_dusk'
  | 'deep_chill';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private lowFilter: BiquadFilterNode | null = null;
  private midFilter: BiquadFilterNode | null = null;
  private highFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;

  private connectedSources = new WeakMap<HTMLAudioElement, MediaElementAudioSourceNode>();
  private elementGains = new WeakMap<HTMLAudioElement, GainNode>();

  private activeElement: HTMLAudioElement | null = null;
  private activeUrl: string | null = null;
  private preloadedElement: HTMLAudioElement | null = null;
  private preloadedUrl: string | null = null;

  private isPlaying: boolean = false;
  private isMuted: boolean = false;
  private volume: number = 0.85;
  private playbackRate: number = 1;
  private eqPreset: EqPreset = 'flat';
  private normalizeVolume: boolean = false;
  private monoAudio: boolean = false;
  private dataSaverMode: boolean = false;

  private incomingFadeFactor: number = 1;
  private incomingFadeTimer: number | null = null;
  private incomingFadeStepFn: (() => void) | null = null;
  private sleepFadeTimer: number | null = null;
  private outgoingCleanups: Set<() => void> = new Set();
  private visibilityListenerAttached: boolean = false;

  private stallTimer: number | null = null;
  private stallRecoveryAttempts: number = 0;
  private bufferingActive: boolean = false;
  private lastActivePosition: number = 0;
  private progressTickTimer: number | null = null;

  public onTimeUpdate: ((currentTime: number, duration: number) => void) | null = null;
  public onEnded: (() => void) | null = null;
  public onError: ((message: string) => void) | null = null;
  public onExternalPlayState: ((playing: boolean) => void) | null = null;
  public onBufferingChange: ((buffering: boolean) => void) | null = null;
  public onRecoverableStall: ((url: string, pausedAtSeconds: number) => void) | null = null;

  public init(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
          this.lowFilter = this.ctx.createBiquadFilter();
          this.lowFilter.type = 'lowshelf';
          this.lowFilter.frequency.value = 110;

          this.midFilter = this.ctx.createBiquadFilter();
          this.midFilter.type = 'peaking';
          this.midFilter.frequency.value = 2200;
          this.midFilter.Q.value = 1.1;

          this.highFilter = this.ctx.createBiquadFilter();
          this.highFilter.type = 'highshelf';
          this.highFilter.frequency.value = 8000;

          this.compressor = this.ctx.createDynamicsCompressor();
          this.applyNormalizationParams();

          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.value = 1;

          this.analyser = this.ctx.createAnalyser();
          this.analyser.fftSize = 128;
          this.analyser.smoothingTimeConstant = 0.85;

          this.lowFilter.connect(this.midFilter);
          this.midFilter.connect(this.highFilter);
          this.highFilter.connect(this.compressor);
          this.compressor.connect(this.masterGain);
          this.masterGain.connect(this.analyser);
          this.analyser.connect(this.ctx.destination);

          this.applyEqGains();
          this.applyMonoChannelCount();
        } catch {
          // AudioContext optional; HTMLAudioElement still plays directly
        }
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.visibilityListenerAttached && typeof document !== 'undefined') {
      this.visibilityListenerAttached = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          if (this.isPlaying && this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
          }
          this.incomingFadeStepFn?.();
        }
      });
    }

    return this.ctx;
  }

  private applyEqGains() {
    if (!this.lowFilter || !this.midFilter || !this.highFilter) return;
    let low = 0;
    let mid = 0;
    let high = 0;

    switch (this.eqPreset) {
      case 'bass_boost':
      case 'deep_sub':
        low = 6;
        mid = -1;
        high = 1;
        break;
      case 'vocal':
        low = -2;
        mid = 5;
        high = 2;
        break;
      case 'treble':
      case 'air_clarity':
        low = -1;
        mid = 1;
        high = 6;
        break;
      case 'warm_tape':
        low = 2.5;
        mid = 0.5;
        high = -2;
        break;
      case 'flat':
      case 'studio_flat':
      default:
        low = 0;
        mid = 0;
        high = 0;
        break;
    }

    this.lowFilter.gain.value = low;
    this.midFilter.gain.value = mid;
    this.highFilter.gain.value = high;
  }

  private applyNormalizationParams() {
    if (!this.compressor) return;
    if (this.normalizeVolume) {
      this.compressor.threshold.value = -18;
      this.compressor.knee.value = 24;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.2;
    } else {
      this.compressor.threshold.value = 0;
      this.compressor.knee.value = 0;
      this.compressor.ratio.value = 1;
    }
  }

  private applyMonoChannelCount() {
    if (!this.masterGain || !this.ctx) return;
    try {
      this.masterGain.channelCount = this.monoAudio ? 1 : 2;
      this.masterGain.channelCountMode = this.monoAudio ? 'explicit' : 'max';
    } catch {}
  }

  private attachWebAudioGraphIfSafe(el: HTMLAudioElement, url: string) {
    if (!this.ctx || !this.lowFilter) return;
    const isBlobOrSameOrigin =
      url.startsWith('/') ||
      url.startsWith('blob:') ||
      url.startsWith('data:') ||
      (typeof window !== 'undefined' && url.startsWith(window.location.origin));

    if (!isBlobOrSameOrigin) return;

    try {
      if (!this.connectedSources.has(el)) {
        const source = this.ctx.createMediaElementSource(el);
        const gain = this.ctx.createGain();
        gain.gain.value = 1;
        source.connect(gain);
        gain.connect(this.lowFilter);
        this.connectedSources.set(el, source);
        this.elementGains.set(el, gain);
      }
    } catch {
      // Safe fallback: native HTMLAudioElement playback remains intact
    }
  }

  private buildEqualPowerCurve(
    direction: 'in' | 'out',
    startGain: number,
    endGain: number,
    samples: number = 64
  ): Float32Array {
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const progress = i / (samples - 1);
      const shaped =
        direction === 'in'
          ? Math.sin(progress * Math.PI * 0.5)
          : Math.cos(progress * Math.PI * 0.5);
      const val =
        direction === 'in'
          ? startGain + (endGain - startGain) * shaped
          : endGain + (startGain - endGain) * shaped;
      curve[i] = Math.max(0, Math.min(1, val));
    }
    return curve;
  }

  private scheduleGainCurve(
    el: HTMLAudioElement,
    direction: 'in' | 'out',
    startGain: number,
    endGain: number,
    fadeSeconds: number
  ): boolean {
    const gainNode = this.elementGains.get(el);
    if (!gainNode || !this.ctx) return false;
    try {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      const now = this.ctx.currentTime;
      const safeDur = Math.max(0.05, fadeSeconds);
      const curve = this.buildEqualPowerCurve(direction, startGain, endGain);
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(Math.max(0, Math.min(1, startGain)), now);
      gainNode.gain.setValueCurveAtTime(curve, now, safeDur);
      return true;
    } catch {
      return false;
    }
  }

  private setElementGainImmediate(el: HTMLAudioElement, value: number) {
    const gainNode = this.elementGains.get(el);
    if (!gainNode || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(Math.max(0, Math.min(1, value)), now);
    } catch {}
  }

  public getIsActive(): boolean {
    return this.isPlaying;
  }

  public getIsBuffering(): boolean {
    return this.bufferingActive;
  }

  public getIsCustomAudio(): boolean {
    return Boolean(this.activeElement);
  }

  private clearStallWatchdog() {
    if (this.stallTimer !== null) {
      window.clearTimeout(this.stallTimer);
      this.stallTimer = null;
    }
    if (this.bufferingActive) {
      this.bufferingActive = false;
      this.onBufferingChange?.(false);
    }
  }

  private scheduleStallRecovery(el: HTMLAudioElement, url: string) {
    if (this.stallTimer !== null || !this.isPlaying || this.activeElement !== el || el.ended) return;
    if (!this.bufferingActive) {
      this.bufferingActive = true;
      this.onBufferingChange?.(true);
    }
    const stalledAt = Number.isFinite(el.currentTime) ? el.currentTime : this.lastActivePosition;

    this.stallTimer = window.setTimeout(() => {
      this.stallTimer = null;
      if (!this.isPlaying || this.activeElement !== el || el.ended) {
        this.clearStallWatchdog();
        return;
      }
      const nowPos = Number.isFinite(el.currentTime) ? el.currentTime : 0;
      // Playback resumed naturally while waiting
      if (!el.paused && nowPos > stalledAt + 0.15) {
        this.clearStallWatchdog();
        this.stallRecoveryAttempts = 0;
        return;
      }

      if (this.stallRecoveryAttempts < 2 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        this.stallRecoveryAttempts += 1;
        const resumePos = Math.max(0, nowPos || this.lastActivePosition);
        try {
          el.load();
          const restoreAndPlay = () => {
            if (this.activeElement !== el || !this.isPlaying) return;
            try {
              if (resumePos > 0.25 && Number.isFinite(el.duration) && el.duration > resumePos + 0.5) {
                el.currentTime = resumePos;
              }
            } catch {}
            el.play().catch(() => {});
          };
          if (el.readyState >= 1) {
            restoreAndPlay();
          } else {
            el.addEventListener('loadedmetadata', restoreAndPlay, { once: true });
          }
          // Schedule next watchdog cycle in case second reload stalls too
          this.scheduleStallRecovery(el, url);
        } catch {
          this.onRecoverableStall?.(url, resumePos);
        }
        return;
      }

      this.clearStallWatchdog();
      this.onRecoverableStall?.(url, Math.max(0, nowPos || this.lastActivePosition));
    }, 5500);
  }

  public setEqPreset(preset: EqPreset) {
    this.eqPreset = preset;
    this.applyEqGains();
  }

  public setNormalizeVolume(enabled: boolean) {
    this.normalizeVolume = enabled;
    this.applyNormalizationParams();
  }

  public setMonoAudio(enabled: boolean) {
    this.monoAudio = enabled;
    this.applyMonoChannelCount();
  }

  public setPlaybackRate(rate: number) {
    const safeRate = Math.max(0.5, Math.min(2, rate));
    this.playbackRate = safeRate;
    if (this.activeElement) {
      this.activeElement.playbackRate = safeRate;
      const elWithPitch = this.activeElement as HTMLAudioElement & {
        preservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
      };
      if ('preservesPitch' in elWithPitch) elWithPitch.preservesPitch = true;
      if ('webkitPreservesPitch' in elWithPitch) elWithPitch.webkitPreservesPitch = true;
    }
  }

  public setVolume(val: number) {
    this.volume = Math.max(0, Math.min(1, val));
    const target = this.isMuted ? 0 : this.volume;
    if (this.activeElement) {
      const usesGainNode = this.elementGains.has(this.activeElement);
      this.activeElement.volume = usesGainNode
        ? Math.max(0, Math.min(1, target))
        : Math.max(0, Math.min(1, target * this.incomingFadeFactor));
    }
  }

  public setMute(muted: boolean) {
    this.isMuted = muted;
    this.setVolume(this.volume);
  }

  private cancelIncomingFade(resetGainToFull: boolean = true) {
    if (this.incomingFadeTimer !== null) {
      window.clearInterval(this.incomingFadeTimer);
      this.incomingFadeTimer = null;
    }
    this.incomingFadeStepFn = null;
    this.incomingFadeFactor = 1;
    if (resetGainToFull && this.activeElement) {
      this.setElementGainImmediate(this.activeElement, 1);
      this.activeElement.volume = this.isMuted ? 0 : this.volume;
    }
  }

  private cancelSleepFade() {
    if (this.sleepFadeTimer !== null) {
      window.clearInterval(this.sleepFadeTimer);
      this.sleepFadeTimer = null;
    }
  }

  private clearAllOutgoing() {
    this.outgoingCleanups.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
    this.outgoingCleanups.clear();
  }

  private fadeOutCurrentSource(fadeSeconds: number) {
    if (!this.activeElement) return;
    const outgoingEl = this.activeElement;
    this.activeElement = null;
    this.activeUrl = null;

    outgoingEl.ontimeupdate = null;
    outgoingEl.onloadedmetadata = null;
    outgoingEl.ondurationchange = null;
    outgoingEl.onloadstart = null;
    outgoingEl.onwaiting = null;
    outgoingEl.onstalled = null;
    outgoingEl.onplaying = null;
    outgoingEl.oncanplay = null;
    outgoingEl.oncanplaythrough = null;
    outgoingEl.onseeking = null;
    outgoingEl.onseeked = null;
    outgoingEl.onended = null;
    outgoingEl.onerror = null;
    outgoingEl.onplay = null;
    outgoingEl.onpause = null;

    const durationMs = Math.max(150, fadeSeconds * 1000);
    const gainNode = this.elementGains.get(outgoingEl);
    const currentGainVal = gainNode ? gainNode.gain.value : 1;

    if (!outgoingEl.paused && outgoingEl.volume > 0.005 && currentGainVal > 0.005) {
      const startVol = outgoingEl.volume;
      const startMs = Date.now();
      let intervalId: number | null = null;
      let timeoutId: number | null = null;
      let finished = false;

      const usesWebAudioEnvelope = this.scheduleGainCurve(
        outgoingEl,
        'out',
        currentGainVal,
        0,
        durationMs / 1000
      );

      const finishOutgoing = () => {
        if (finished) return;
        finished = true;
        if (intervalId !== null) window.clearInterval(intervalId);
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        outgoingEl.ontimeupdate = null;
        outgoingEl.onended = null;
        try {
          if (usesWebAudioEnvelope) {
            this.setElementGainImmediate(outgoingEl, 0);
          }
          outgoingEl.volume = 0;
          outgoingEl.pause();
          outgoingEl.removeAttribute('src');
          outgoingEl.load();
        } catch {}
        this.outgoingCleanups.delete(finishOutgoing);
      };

      this.outgoingCleanups.add(finishOutgoing);

      const step = () => {
        if (finished) return;
        const elapsed = Date.now() - startMs;
        const progress = Math.min(1, elapsed / durationMs);
        if (!usesWebAudioEnvelope) {
          const gainFactor = Math.cos(progress * Math.PI * 0.5);
          try {
            outgoingEl.volume = Math.max(0, Math.min(1, startVol * gainFactor));
          } catch {}
        }
        if (progress >= 1 || outgoingEl.ended) {
          finishOutgoing();
        }
      };

      // Drive native fallback & cleanup via wall-clock timer + timeupdate + hard timeout
      // so locked screens / background throttling never leave outgoing audio dangling.
      intervalId = window.setInterval(step, usesWebAudioEnvelope ? 120 : 50);
      timeoutId = window.setTimeout(finishOutgoing, durationMs + 150);
      outgoingEl.ontimeupdate = step;
      outgoingEl.onended = finishOutgoing;
    } else {
      try {
        outgoingEl.pause();
        outgoingEl.removeAttribute('src');
        outgoingEl.load();
      } catch {}
    }
  }

  private startIncomingAudioFadeIn(targetEl: HTMLAudioElement, fadeSeconds: number) {
    this.cancelIncomingFade(false);
    const targetVol = this.isMuted ? 0 : this.volume;

    if (fadeSeconds <= 0) {
      this.incomingFadeFactor = 1;
      this.setElementGainImmediate(targetEl, 1);
      targetEl.volume = targetVol;
      return;
    }

    const durationMs = fadeSeconds * 1000;
    const startMs = Date.now();
    this.incomingFadeFactor = 0;

    // Web Audio GainNode envelope runs on the hardware audio thread even when the phone is locked
    const usesWebAudioEnvelope = this.scheduleGainCurve(targetEl, 'in', 0, 1, fadeSeconds);
    if (usesWebAudioEnvelope) {
      targetEl.volume = targetVol;
    } else {
      targetEl.volume = 0;
    }

    const step = () => {
      if (this.activeElement !== targetEl || !this.isPlaying) {
        if (this.incomingFadeTimer !== null) {
          window.clearInterval(this.incomingFadeTimer);
          this.incomingFadeTimer = null;
        }
        this.incomingFadeStepFn = null;
        return;
      }
      const elapsed = Date.now() - startMs;
      const progress = Math.min(1, elapsed / durationMs);
      this.incomingFadeFactor = Math.sin(progress * Math.PI * 0.5);

      if (!usesWebAudioEnvelope) {
        const liveTargetVol = this.isMuted ? 0 : this.volume;
        try {
          targetEl.volume = Math.max(0, Math.min(1, liveTargetVol * this.incomingFadeFactor));
        } catch {}
      }

      if (progress >= 1) {
        this.incomingFadeFactor = 1;
        if (this.incomingFadeTimer !== null) {
          window.clearInterval(this.incomingFadeTimer);
          this.incomingFadeTimer = null;
        }
        this.incomingFadeStepFn = null;
        if (usesWebAudioEnvelope) {
          this.setElementGainImmediate(targetEl, 1);
        } else {
          targetEl.volume = this.isMuted ? 0 : this.volume;
        }
      }
    };

    this.incomingFadeStepFn = step;
    this.incomingFadeTimer = window.setInterval(step, usesWebAudioEnvelope ? 120 : 50);
  }

  public setDataSaverMode(enabled: boolean) {
    this.dataSaverMode = enabled;
    if (enabled && this.preloadedElement && this.preloadedElement !== this.activeElement) {
      try {
        this.preloadedElement.removeAttribute('src');
        this.preloadedElement.load();
      } catch {}
      this.preloadedElement = null;
      this.preloadedUrl = null;
    }
  }

  public preloadNext(url?: string, dataSaver: boolean = false) {
    if (!url || typeof window === 'undefined' || dataSaver || this.dataSaverMode) return;
    if (
      this.preloadedUrl === url &&
      this.preloadedElement &&
      !this.preloadedElement.error &&
      this.preloadedElement.networkState !== 3
    ) {
      return;
    }

    if (this.preloadedElement && this.preloadedElement !== this.activeElement) {
      this.preloadedElement.onerror = null;
      try {
        this.preloadedElement.removeAttribute('src');
        this.preloadedElement.load();
      } catch {}
    }

    const el = new Audio();
    el.setAttribute('playsinline', 'true');
    el.setAttribute('webkit-playsinline', 'true');
    el.preload = 'auto';
    el.onerror = () => {
      if (this.preloadedElement === el) {
        this.preloadedElement = null;
        this.preloadedUrl = null;
      }
    };
    el.src = url;
    try {
      el.load();
    } catch {}

    this.preloadedElement = el;
    this.preloadedUrl = url;
  }

  public playCustomAudio(url: string, crossfadeSeconds: number = 0, startAtSeconds: number = 0) {
    this.cancelSleepFade();
    const shouldCrossfade = crossfadeSeconds > 0 && this.isPlaying && Boolean(this.activeElement);

    if (shouldCrossfade) {
      this.cancelIncomingFade(false);
      this.fadeOutCurrentSource(crossfadeSeconds);
    } else {
      this.stop();
    }

    this.init();
    this.isPlaying = true;

    let el: HTMLAudioElement;
    if (
      this.preloadedElement &&
      this.preloadedUrl === url &&
      !this.preloadedElement.error &&
      this.preloadedElement.networkState !== 3
    ) {
      el = this.preloadedElement;
      el.onerror = null;
      this.preloadedElement = null;
      this.preloadedUrl = null;
    } else {
      if (this.preloadedElement && this.preloadedElement !== this.activeElement) {
        this.preloadedElement.onerror = null;
        try {
          this.preloadedElement.removeAttribute('src');
          this.preloadedElement.load();
        } catch {}
        this.preloadedElement = null;
        this.preloadedUrl = null;
      }
      el = new Audio();
      el.setAttribute('playsinline', 'true');
      el.setAttribute('webkit-playsinline', 'true');
      el.preload = this.dataSaverMode ? 'metadata' : 'auto';
      el.src = url;
    }

    this.attachWebAudioGraphIfSafe(el, url);

    this.activeElement = el;
    this.activeUrl = url;
    this.stallRecoveryAttempts = 0;
    this.lastActivePosition = startAtSeconds > 0 ? startAtSeconds : 0;
    this.clearStallWatchdog();
    if (el.readyState < 3) {
      this.bufferingActive = true;
      this.onBufferingChange?.(true);
    } else {
      this.bufferingActive = false;
      this.onBufferingChange?.(false);
    }
    this.setPlaybackRate(this.playbackRate);

    if (startAtSeconds > 0) {
      const applyStartSeek = () => {
        if (this.activeElement !== el) return;
        try {
          const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : startAtSeconds + 1;
          el.currentTime = Math.max(0, Math.min(startAtSeconds, maxDur - 0.5));
        } catch {}
      };
      if (el.readyState >= 1) {
        applyStartSeek();
      } else {
        el.addEventListener('loadedmetadata', applyStartSeek, { once: true });
      }
    }

    const emitProgress = () => {
      if (this.activeElement !== el) return;
      const rawCurr = el.currentTime;
      const curr = Number.isFinite(rawCurr) && rawCurr >= 0 ? rawCurr : 0;
      const rawDur = el.duration;
      const dur = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0;
      if (curr > this.lastActivePosition + 0.2) {
        this.stallRecoveryAttempts = 0;
      }
      this.lastActivePosition = curr;
      if (el.readyState >= 3 || curr > 0) {
        this.clearStallWatchdog();
      }
      this.incomingFadeStepFn?.();
      this.onTimeUpdate?.(curr, dur);
    };

    el.onloadedmetadata = emitProgress;
    el.ondurationchange = emitProgress;

    el.onloadstart = () => {
      if (this.activeElement !== el || !this.isPlaying || el.ended) return;
      if (el.readyState < 3 && !this.bufferingActive) {
        this.bufferingActive = true;
        this.onBufferingChange?.(true);
      }
    };

    el.ontimeupdate = emitProgress;

    if (this.progressTickTimer !== null) {
      window.clearInterval(this.progressTickTimer);
      this.progressTickTimer = null;
    }
    this.progressTickTimer = window.setInterval(() => {
      if (this.activeElement !== el || !this.isPlaying || el.paused || el.ended) return;
      emitProgress();
    }, 200);

    el.onwaiting = () => {
      if (this.activeElement !== el || !this.isPlaying || el.ended) return;
      this.scheduleStallRecovery(el, url);
    };

    el.onstalled = () => {
      if (this.activeElement !== el || !this.isPlaying || el.ended) return;
      if (el.readyState < 3) {
        this.scheduleStallRecovery(el, url);
      }
    };

    el.onseeking = () => {
      if (this.activeElement !== el || !this.isPlaying || el.ended) return;
      if (el.readyState < 3 && !this.bufferingActive) {
        this.bufferingActive = true;
        this.onBufferingChange?.(true);
      }
    };

    el.onseeked = () => {
      if (this.activeElement !== el) return;
      if (el.readyState >= 3) {
        this.clearStallWatchdog();
      }
      emitProgress();
    };

    el.onplaying = () => {
      if (this.activeElement !== el) return;
      this.clearStallWatchdog();
    };

    el.oncanplay = () => {
      if (this.activeElement !== el) return;
      this.clearStallWatchdog();
    };

    el.oncanplaythrough = () => {
      if (this.activeElement !== el) return;
      this.clearStallWatchdog();
    };

    el.onended = () => {
      this.clearStallWatchdog();
      if (this.activeElement === el && this.onEnded) {
        this.onEnded();
      }
    };

    el.onplay = () => {
      if (this.activeElement === el && !this.isPlaying) {
        this.isPlaying = true;
        this.init();
        this.onExternalPlayState?.(true);
      }
    };

    el.onpause = () => {
      if (this.activeElement === el && this.isPlaying && !el.ended) {
        this.clearStallWatchdog();
        this.isPlaying = false;
        this.onExternalPlayState?.(false);
      }
    };

    el.onerror = () => {
      if (this.activeElement !== el) return;
      this.clearStallWatchdog();
      this.isPlaying = false;
      this.onError?.('Could not play this track. Check your connection or try another song.');
    };

    if (shouldCrossfade) {
      this.startIncomingAudioFadeIn(el, crossfadeSeconds);
    } else {
      this.incomingFadeFactor = 1;
      this.setElementGainImmediate(el, 1);
      el.volume = this.isMuted ? 0 : this.volume;
    }

    const playPromise = el.play();
    if (playPromise !== undefined) {
      playPromise.catch((err) => {
        if (this.activeElement !== el) return;
        if (err && err.name === 'AbortError') return;
        if (err && err.name === 'NotAllowedError') {
          this.isPlaying = false;
          this.onExternalPlayState?.(false);
          return;
        }
        this.isPlaying = false;
        this.onExternalPlayState?.(false);
        this.onError?.('Playback interrupted. Tap Play to try again.');
      });
    }
  }

  public getCurrentTime(): number {
    if (this.activeElement && Number.isFinite(this.activeElement.currentTime)) {
      return Math.max(0, this.activeElement.currentTime);
    }
    return 0;
  }

  public getDuration(): number {
    if (
      this.activeElement &&
      Number.isFinite(this.activeElement.duration) &&
      this.activeElement.duration > 0
    ) {
      return this.activeElement.duration;
    }
    return 0;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public seek(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    if (this.activeElement) {
      try {
        const hasFiniteDur =
          Number.isFinite(this.activeElement.duration) && this.activeElement.duration > 0;
        const dur = hasFiniteDur ? this.activeElement.duration : seconds + 1;
        const clamped = Math.max(0, Math.min(seconds, Math.max(0, dur - 0.05)));
        this.activeElement.currentTime = clamped;
        this.lastActivePosition = clamped;
        this.onTimeUpdate?.(clamped, hasFiniteDur ? this.activeElement.duration : 0);
      } catch {}
    }
  }

  public pause() {
    this.isPlaying = false;
    this.clearStallWatchdog();
    this.cancelIncomingFade();
    this.cancelSleepFade();
    this.clearAllOutgoing();
    if (this.activeElement) {
      this.activeElement.volume = this.isMuted ? 0 : this.volume;
      this.activeElement.pause();
    }
  }

  public fadeOutAndPause(fadeSeconds: number = 3, onComplete?: () => void) {
    if (!this.isPlaying || !this.activeElement) {
      this.pause();
      onComplete?.();
      return;
    }

    this.cancelIncomingFade();
    this.cancelSleepFade();

    const durationMs = Math.max(300, fadeSeconds * 1000);
    const startMs = Date.now();
    const el = this.activeElement;
    const startElVol = el.volume;
    const gainNode = this.elementGains.get(el);
    const startGain = gainNode ? gainNode.gain.value : 1;
    const usesWebAudioEnvelope = this.scheduleGainCurve(el, 'out', startGain, 0, durationMs / 1000);

    const step = () => {
      if (!this.isPlaying || this.activeElement !== el) {
        this.cancelSleepFade();
        this.pause();
        onComplete?.();
        return;
      }

      const elapsed = Date.now() - startMs;
      const progress = Math.min(1, elapsed / durationMs);

      if (!usesWebAudioEnvelope) {
        const gainFactor = Math.cos(progress * Math.PI * 0.5);
        try {
          el.volume = Math.max(0, Math.min(1, startElVol * gainFactor));
        } catch {}
      }

      if (progress >= 1) {
        this.cancelSleepFade();
        this.pause();
        onComplete?.();
      }
    };

    this.sleepFadeTimer = window.setInterval(step, usesWebAudioEnvelope ? 120 : 50);
  }

  public resume() {
    this.cancelSleepFade();
    this.init();
    if (this.activeElement && this.activeUrl) {
      const el = this.activeElement;
      this.isPlaying = true;
      if (el.readyState < 3 && !this.bufferingActive) {
        this.bufferingActive = true;
        this.onBufferingChange?.(true);
      }
      this.setElementGainImmediate(el, 1);
      el.volume = this.isMuted ? 0 : this.volume;
      el.play()
        .then(() => {
          if (this.activeElement === el) {
            this.isPlaying = true;
            if (el.readyState >= 3) {
              this.clearStallWatchdog();
            }
          }
        })
        .catch((err) => {
          if (this.activeElement !== el) return;
          if (err && err.name === 'AbortError') return;
          this.clearStallWatchdog();
          this.isPlaying = false;
          this.onExternalPlayState?.(false);
          if (err && err.name !== 'NotAllowedError') {
            this.onError?.('Tap Play again to resume audio.');
          }
        });
    }
  }

  public stop() {
    this.pause();
    if (this.progressTickTimer !== null) {
      window.clearInterval(this.progressTickTimer);
      this.progressTickTimer = null;
    }
    if (this.activeElement) {
      this.activeElement.ontimeupdate = null;
      this.activeElement.onloadedmetadata = null;
      this.activeElement.ondurationchange = null;
      this.activeElement.onloadstart = null;
      this.activeElement.onwaiting = null;
      this.activeElement.onstalled = null;
      this.activeElement.onplaying = null;
      this.activeElement.oncanplay = null;
      this.activeElement.oncanplaythrough = null;
      this.activeElement.onseeking = null;
      this.activeElement.onseeked = null;
      this.activeElement.onended = null;
      this.activeElement.onerror = null;
      this.activeElement.onplay = null;
      this.activeElement.onpause = null;
      try {
        this.activeElement.pause();
        this.activeElement.removeAttribute('src');
        this.activeElement.load();
      } catch {}
      this.activeElement = null;
      this.activeUrl = null;
    }
  }

  public getVisualizerData(): Uint8Array {
    if (!this.analyser) {
      return new Uint8Array(16);
    }
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    return data;
  }

  public getWaveformData(): Uint8Array {
    if (!this.analyser) {
      return new Uint8Array(64);
    }
    const data = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(data);
    return data;
  }

  public getVolumeLevelSnapshot(bandCount: number = 10): {
    volume: number;
    isMuted: boolean;
    isPlaying: boolean;
    effectiveVolume: number;
    signalRms: number;
    hasAnalyserSignal: boolean;
    bands: number[];
  } {
    const effectiveVolume = this.isMuted ? 0 : this.volume;
    const bands = new Array<number>(bandCount).fill(0);

    if (!this.analyser || !this.isPlaying) {
      return {
        volume: this.volume,
        isMuted: this.isMuted,
        isPlaying: this.isPlaying,
        effectiveVolume,
        signalRms: 0,
        hasAnalyserSignal: false,
        bands,
      };
    }

    const freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(freqData);

    let sumSq = 0;
    let nonZeroCount = 0;
    const usableBins = Math.max(bandCount, Math.floor(freqData.length * 0.75));
    const binsPerBand = Math.max(1, Math.floor(usableBins / bandCount));

    for (let b = 0; b < bandCount; b++) {
      let bandSum = 0;
      const start = b * binsPerBand;
      const end = Math.min(freqData.length, start + binsPerBand);
      for (let i = start; i < end; i++) {
        const norm = freqData[i] / 255;
        bandSum += norm;
        sumSq += norm * norm;
        if (freqData[i] > 0) nonZeroCount += 1;
      }
      const avg = end > start ? bandSum / (end - start) : 0;
      bands[b] = Math.min(1, avg * (0.25 + effectiveVolume * 0.95));
    }

    const signalRms = Math.min(1, Math.sqrt(sumSq / Math.max(1, usableBins)) * (0.25 + effectiveVolume * 0.95));

    return {
      volume: this.volume,
      isMuted: this.isMuted,
      isPlaying: this.isPlaying,
      effectiveVolume,
      signalRms,
      hasAnalyserSignal: nonZeroCount > 0,
      bands,
    };
  }
}

export const audioEngine = new AudioEngine();
