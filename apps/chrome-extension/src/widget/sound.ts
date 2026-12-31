export type MoveSoundKind = 'move' | 'capture' | 'check';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

export function classifySanMoveSound(san?: string): MoveSoundKind {
  if (!san) return 'move';
  if (san.includes('+') || san.includes('#')) return 'check';
  if (san.includes('x')) return 'capture';
  return 'move';
}

function playWoodTap(
  ctx: AudioContext,
  startAt: number,
  freqHz: number,
  gainPeak: number,
  durationSec: number
): void {
  // Short warm wooden knock (filtered sine + transient thud)
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freqHz, startAt);
  osc.frequency.exponentialRampToValueAtTime(Math.max(55, freqHz * 0.42), startAt + durationSec);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(gainPeak, startAt + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + durationSec + 0.01);
}

/**
 * Plays a subtle, 100% offline synthesized wood-piece click sound.
 */
export function playMoveSound(kind: MoveSoundKind = 'move'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (kind === 'move') {
      playWoodTap(ctx, now, 260, 0.16, 0.055);
    } else if (kind === 'capture') {
      playWoodTap(ctx, now, 210, 0.2, 0.05);
      playWoodTap(ctx, now + 0.032, 340, 0.14, 0.05);
    } else {
      // Check: crisp wooden tap + soft resonant chime accent
      playWoodTap(ctx, now, 280, 0.18, 0.055);
      playWoodTap(ctx, now + 0.045, 580, 0.12, 0.09);
    }
  } catch {
    // Ignore audio context errors in restricted environments
  }
}
