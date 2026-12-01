/**
 * The bip of a shop reader, made by the phone itself (Web Audio): no
 * sound file to load, and it works offline. One sound for all screens.
 */
let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Audio =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Audio) return null;
  context ??= new Audio();
  return context;
}

/**
 * Phones play sound only after a touch: called when the scanner opens
 * (a touch), and again at the first touch inside it.
 */
export function unlockBeep(): void {
  const ctx = audio();
  if (ctx?.state === 'suspended')
    ctx.resume().catch((error: unknown) => {
      console.warn('Son du scanner bloqué par le navigateur', error);
    });
}

/**
 * A code read: a short high bip and a short vibration when it is taken,
 * a low double bip and a longer vibration when it is not (unknown code).
 */
export function signalScan(ok: boolean): void {
  navigator.vibrate?.(ok ? 80 : [80, 60, 80]);
  const ctx = audio();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    // Allowed if the page was touched; otherwise the vibration stays alone.
    ctx
      .resume()
      .then(() => play(ctx, ok))
      .catch((error: unknown) => {
        console.warn('Son du scanner bloqué par le navigateur', error);
      });
    return;
  }
  play(ctx, ok);
}

function play(ctx: AudioContext, ok: boolean): void {
  const tones = ok ? [0] : [0, 0.16];
  for (const start of tones) {
    const at = ctx.currentTime + start;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'square';
    oscillator.frequency.value = ok ? 2_000 : 440;
    // A quick rise and fall: no click at the start or the end.
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.15, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.13);
  }
}
