/**
 * SoundEffectService.ts
 *
 * Ultra-low latency, zero-external-dependency Audio Synthesizer built natively
 * on the Web Audio API. Provides pleasant, calming, and dopamine-elevating harmonic
 * auditory cues for trading events, milestone progression, agent arming, and UI interactions.
 *
 * Designed specifically to avoid abrasive harsh tones, sudden jarring spikes, or flashing triggers.
 * Instead utilizes warm pentatonic intervals, sine/triangle harmonic overtones, and soft exponential decays.
 */

class SoundEffectService {
  private ctx: AudioContext | null = null;
  private isEnabled: boolean = true;
  private volume: number = 0.6; // 0.0 to 1.0

  constructor() {
    // Load persisted preferences
    if (typeof window !== 'undefined') {
      const savedEnabled = localStorage.getItem('hoody_sound_enabled');
      const savedVolume = localStorage.getItem('hoody_sound_volume');

      if (savedEnabled !== null) {
        this.isEnabled = savedEnabled === 'true';
      }
      if (savedVolume !== null) {
        const v = parseFloat(savedVolume);
        if (!isNaN(v) && v >= 0 && v <= 1) {
          this.volume = v;
        }
      }
    }
  }

  /**
   * Lazy initializes the AudioContext upon first user interaction to comply with browser autoplay policies.
   */
  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  public setEnabled(enabled: boolean) {
    this.isEnabled = enabled;
    if (typeof window !== 'undefined') {
      localStorage.setItem('hoody_sound_enabled', String(enabled));
    }
    if (enabled) {
      this.playUiClick();
    }
  }

  public getEnabled(): boolean {
    return this.isEnabled;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (typeof window !== 'undefined') {
      localStorage.setItem('hoody_sound_volume', String(this.volume));
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  /**
   * Core tone synthesis helper with smooth exponential gain ramp-down.
   */
  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    startTimeOffset: number = 0,
    peakGain: number = 0.25
  ) {
    if (!this.isEnabled || this.volume <= 0) return;

    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime + startTimeOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      const effectiveGain = peakGain * this.volume;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(effectiveGain, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + durationSec + 0.05);
    } catch {
      // AudioContext failure gracefully swallowed
    }
  }

  /**
   * Celebratory Ascending Pentatonic Arpeggio
   * Triggered when a Take-Profit ladder rung is harvested (+50%, 2x, 5x).
   * Evokes immediate positive satisfaction via major 9th harmonic resonance (C5, E5, G5, B5, D6).
   */
  public playTakeProfit() {
    if (!this.isEnabled) return;
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66]; // C5, E5, G5, B5, D6
    notes.forEach((freq, idx) => {
      this.playTone(freq, 0.45, 'sine', idx * 0.07, 0.22);
      // Soft triangle harmonic overtone for warm bell timbre
      this.playTone(freq * 2, 0.3, 'triangle', idx * 0.07, 0.06);
    });
  }

  /**
   * Affirmative Tactile Buy Ingestion Chime
   * Triggered when an automated or manual order is submitted.
   * Evokes high-confidence tactical execution with a clean dual-harmonic punch.
   */
  public playBuySignal() {
    if (!this.isEnabled) return;
    this.playTone(440, 0.18, 'triangle', 0, 0.25); // A4
    this.playTone(880, 0.28, 'sine', 0.06, 0.28); // A5
    this.playTone(1320, 0.32, 'sine', 0.12, 0.15); // E6
  }

  public playBuyOrder() {
    this.playBuySignal();
  }

  /**
   * Protective Risk / Safety Bell
   * Triggered on trailing stop execution or shadow mode fallback.
   * Calming, gentle minor 3rd tone rather than an abrasive alarm.
   */
  public playRiskProtection() {
    if (!this.isEnabled) return;
    this.playTone(659.25, 0.3, 'sine', 0, 0.2); // E5
    this.playTone(523.25, 0.45, 'sine', 0.1, 0.18); // C5
  }

  public playSellOrder() {
    this.playRiskProtection();
  }

  /**
   * Futuristic Agent Power-Up Activation
   * Triggered when an agent (Fred, Greg, Carl) is armed.
   * Evokes energetic cybernetic readiness via a fast upward micro-sweep.
   */
  public playAgentArmed() {
    if (!this.isEnabled) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(900, now + 0.22);

      const effectiveGain = 0.2 * this.volume;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(effectiveGain, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    } catch {}
  }

  public playAgentArm() {
    this.playAgentArmed();
  }

  /**
   * Agent Standby / Deactivation Sound
   * Soft descending power-down hum.
   */
  public playAgentStandby() {
    if (!this.isEnabled) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.18);

      const effectiveGain = 0.15 * this.volume;
      gain.gain.setValueAtTime(effectiveGain, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch {}
  }

  /**
   * Milestone Reached / Graduation Level-Up Fanfare
   * Rich celestial shimmer for hitting $100k market cap milestones or completing daily quest streaks.
   */
  public playMilestoneCelebration() {
    if (!this.isEnabled) return;
    const chord = [329.63, 493.88, 659.25, 830.61, 987.77, 1318.51]; // E Major 9th chord
    chord.forEach((freq, idx) => {
      this.playTone(freq, 0.7, 'sine', idx * 0.05, 0.18);
      this.playTone(freq * 1.5, 0.5, 'triangle', idx * 0.05 + 0.02, 0.05);
    });
  }

  /**
   * Streak Multiplier Ding
   * Crisp, bright high chime for gaining trade streak or daily engagement combo points.
   */
  public playStreakMultiplier() {
    if (!this.isEnabled) return;
    this.playTone(1046.5, 0.2, 'sine', 0, 0.2); // C6
    this.playTone(2093.0, 0.45, 'triangle', 0.08, 0.25); // C7 (crystalline bell)
  }

  /**
   * Micro UI Tactile Click
   * Satisfying, ultra-short mechanical transient for tabs, filters, and toggles.
   */
  public playUiClick() {
    if (!this.isEnabled) return;
    this.playTone(1200, 0.03, 'sine', 0, 0.08);
  }
}

export const soundEffects = new SoundEffectService();
