import { afterEach, describe, expect, it, vi } from 'vitest';

/** A phone with sound and vibration, counting what is played. */
function fakePhone(state: AudioContextState = 'running') {
  const started: number[] = [];
  const frequencies: number[] = [];
  const node = () => ({ connect: (next: unknown) => next });
  class FakeAudio {
    state = state;
    currentTime = 0;
    destination = {};
    resume = vi.fn(async () => {
      this.state = 'running';
    });
    createGain() {
      return {
        ...node(),
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
      };
    }
    createOscillator() {
      const frequency = { value: 0 };
      return {
        ...node(),
        type: 'sine',
        frequency,
        start: (at: number) => {
          started.push(at);
          frequencies.push(frequency.value);
        },
        stop: vi.fn(),
      };
    }
  }
  const vibrate = vi.fn();
  vi.stubGlobal('window', { AudioContext: FakeAudio });
  vi.stubGlobal('navigator', { vibrate });
  return { started, frequencies, vibrate };
}

async function load() {
  vi.resetModules();
  return import('./beep');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('signalScan', () => {
  it('a code taken: one high bip and a short vibration', async () => {
    const phone = fakePhone();
    const { signalScan } = await load();
    signalScan(true);
    expect(phone.vibrate).toHaveBeenCalledWith(80);
    expect(phone.started).toHaveLength(1);
    expect(phone.frequencies[0]).toBeGreaterThan(1_000);
  });

  it('a code refused: two low bips and a longer vibration', async () => {
    const phone = fakePhone();
    const { signalScan } = await load();
    signalScan(false);
    expect(phone.vibrate).toHaveBeenCalledWith([80, 60, 80]);
    expect(phone.started).toHaveLength(2);
    expect(phone.frequencies.every((f) => f < 1_000)).toBe(true);
  });

  it('sound still asleep: woken, then played', async () => {
    const phone = fakePhone('suspended');
    const { signalScan } = await load();
    signalScan(true);
    await vi.waitFor(() => expect(phone.started).toHaveLength(1));
  });

  it('a phone without sound still vibrates', async () => {
    const vibrate = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { vibrate });
    const { signalScan } = await load();
    signalScan(true);
    expect(vibrate).toHaveBeenCalledWith(80);
  });
});
