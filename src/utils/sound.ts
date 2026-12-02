class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public setEnabled(val: boolean) {
    this.enabled = val;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (this.ctx && this.ctx.state === 'closed') {
      this.ctx = null;
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
        } catch {
          return null;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.06,
    delay = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };

      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignore AudioContext scheduling errors in restricted browser environments
    }
  }

  public playClick() {
    this.playTone(520, 0.06, 'triangle', 0.035);
  }

  public playStep() {
    this.playTone(440, 0.07, 'sine', 0.03);
  }

  public playError() {
    this.playTone(210, 0.14, 'sawtooth', 0.04, 0);
    this.playTone(165, 0.18, 'sawtooth', 0.035, 0.1);
  }

  public playSuccess() {
    this.playTone(523.25, 0.12, 'triangle', 0.05, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.05, 0.09);
    this.playTone(783.99, 0.24, 'triangle', 0.055, 0.18);
  }

  public playLevelUp() {
    this.playTone(523.25, 0.12, 'sine', 0.05, 0);
    this.playTone(659.25, 0.12, 'sine', 0.05, 0.08);
    this.playTone(783.99, 0.12, 'sine', 0.05, 0.16);
    this.playTone(1046.5, 0.3, 'triangle', 0.06, 0.24);
  }
}

export const soundFX = new SoundEngine();
