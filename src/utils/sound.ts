// Lightweight Web Audio API synthesized sound effects (no external audio assets required)

class SoundController {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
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
    gainVal = 0.08,
    delay = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playCardDraw() {
    this.playTone(420, 0.07, 'triangle', 0.06);
    this.playTone(540, 0.06, 'sine', 0.04, 0.03);
  }

  playCardDiscard() {
    this.playTone(300, 0.07, 'triangle', 0.07);
    this.playTone(210, 0.06, 'sine', 0.05, 0.025);
  }

  playKolamTake() {
    this.playTone(523.25, 0.08, 'triangle', 0.07, 0);
    this.playTone(659.25, 0.09, 'triangle', 0.07, 0.06);
    this.playTone(783.99, 0.12, 'sine', 0.07, 0.12);
  }

  playCekiAlert() {
    this.playTone(740, 0.11, 'sawtooth', 0.06, 0);
    this.playTone(987.77, 0.18, 'sawtooth', 0.07, 0.11);
  }

  playBomReveal() {
    this.playTone(150, 0.22, 'sawtooth', 0.09, 0);
    this.playTone(110, 0.3, 'triangle', 0.1, 0.12);
  }

  playWinFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'triangle', 0.08, idx * 0.09);
    });
  }

  playShuffleRiffle() {
    // Rapid soft clicks simulating a deck riffle shuffle
    for (let i = 0; i < 6; i++) {
      this.playTone(190 + i * 28, 0.035, 'triangle', 0.04, i * 0.042);
    }
  }

  playDealCard(step = 0) {
    const pitch = 340 + (step % 4) * 35;
    this.playTone(pitch, 0.045, 'triangle', 0.038);
  }
}

export const soundFX = new SoundController();
