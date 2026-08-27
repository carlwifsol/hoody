/**
 * Web Audio API Sound Synthesizer for High-Tech Trading Cockpit Notifications
 * Generates custom synthesized chimes and alert tones without any external asset dependencies.
 */

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }

  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }

  return audioCtx;
}

/**
 * Celebratory 4-note ascending arpeggio for 2x/5x Take Profit triggers
 */
export function playTakeProfitSound(volume: number = 0.25): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    const noteDuration = 0.08;

    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + index * noteDuration);

      gain.gain.setValueAtTime(0, now + index * noteDuration);
      gain.gain.linearRampToValueAtTime(volume * 0.9, now + index * noteDuration + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + index * noteDuration + noteDuration + 0.15);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + index * noteDuration);
      osc.stop(now + index * noteDuration + noteDuration + 0.2);
    });
  } catch (err) {
    console.debug('[AudioAlert] TakeProfit sound suppressed:', err);
  }
}

/**
 * Urgent dual-pulse low-frequency tone for Critical Errors & Execution Failures
 */
export function playCriticalErrorSound(volume: number = 0.25): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const pulses = [
      { freq: 240, start: 0, dur: 0.14 },
      { freq: 190, start: 0.18, dur: 0.22 },
    ];

    pulses.forEach(({ freq, start, dur }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + start);

      gain.gain.setValueAtTime(0, now + start);
      gain.gain.linearRampToValueAtTime(volume * 0.8, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + start);
      osc.stop(now + start + dur + 0.05);
    });
  } catch (err) {
    console.debug('[AudioAlert] CriticalError sound suppressed:', err);
  }
}

/**
 * Two-tone warning chirp for Low Balance Threshold alerts
 */
export function playWarningSound(volume: number = 0.2): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.setValueAtTime(580, now + 0.09);

    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume * 0.7, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.28);
  } catch (err) {
    console.debug('[AudioAlert] Warning sound suppressed:', err);
  }
}
