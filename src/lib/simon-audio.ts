/**
 * The cabinet's speaker.
 *
 * Separate from `simon.ts` on purpose. The rules engine is pure functions over
 * immutable state; an AudioContext is the opposite of that — a stateful
 * browser resource that must be created inside a user gesture and torn down on
 * unmount. Mixing the two would make the rules untestable, and burying the
 * audio in the component would bury 90 lines of envelope maths in JSX.
 *
 * No library: four oscillators is exactly the amount of Web Audio you can
 * hand-write and still read.
 */

export interface ToneDeck {
  /** Must be called from inside a user gesture, or the context stays suspended. */
  unlock: () => void;
  /** A pad's tone. `ms` is the lit duration; the release tail runs past it. */
  play: (hz: number, ms: number) => void;
  /** The failure buzz. */
  buzz: () => void;
  /** Silences anything still ringing — used when a game is abandoned. */
  silence: () => void;
  dispose: () => void;
}

type AudioContextCtor = typeof AudioContext;

function resolveCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const legacy = (window as unknown as { webkitAudioContext?: AudioContextCtor })
    .webkitAudioContext;
  return window.AudioContext ?? legacy ?? null;
}

/** Attack and release, in seconds. Without them every tone starts and ends
    with an audible click — a step discontinuity is a click, by definition. */
const ATTACK = 0.008;
const RELEASE = 0.06;
const PEAK = 0.16;

export function createToneDeck(): ToneDeck {
  let ctx: AudioContext | null = null;
  /** Voices still ringing, so `silence` can cut them short. */
  let voices: { osc: OscillatorNode; gain: GainNode }[] = [];

  const context = (): AudioContext | null => {
    if (ctx) return ctx;
    const Ctor = resolveCtor();
    if (!Ctor) return null; // No Web Audio — the game stays fully playable, just mute.
    try {
      ctx = new Ctor();
    } catch {
      ctx = null;
    }
    return ctx;
  };

  const voice = (
    hz: number,
    seconds: number,
    type: OscillatorType,
    cutoff: number,
  ) => {
    const audio = context();
    if (!audio) return;

    const now = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    // A raw square wave is genuinely unpleasant through laptop speakers. The
    // lowpass rolls off the upper harmonics and leaves the 1978 character.
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;

    osc.type = type;
    osc.frequency.value = hz;

    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(PEAK, now + ATTACK);
    gain.gain.setValueAtTime(PEAK, now + Math.max(seconds, ATTACK));
    gain.gain.linearRampToValueAtTime(
      0.0001,
      now + Math.max(seconds, ATTACK) + RELEASE,
    );

    osc.connect(filter).connect(gain).connect(audio.destination);
    osc.start(now);
    osc.stop(now + Math.max(seconds, ATTACK) + RELEASE);

    const entry = { osc, gain };
    voices.push(entry);
    osc.onended = () => {
      voices = voices.filter((v) => v !== entry);
      osc.disconnect();
      gain.disconnect();
      filter.disconnect();
    };
  };

  return {
    unlock() {
      const audio = context();
      // Autoplay policy parks a fresh context in "suspended" until a gesture
      // resumes it. Start is that gesture.
      if (audio && audio.state === "suspended") void audio.resume();
    },

    play(hz, ms) {
      voice(hz, ms / 1000, "square", 1200);
    },

    buzz() {
      // Low, dirty and slightly detuned against itself — reads as "wrong"
      // without needing a sample.
      voice(98, 0.34, "sawtooth", 700);
      voice(101, 0.34, "sawtooth", 700);
    },

    silence() {
      const audio = ctx;
      if (!audio) return;
      const now = audio.currentTime;
      voices.forEach(({ gain }) => {
        try {
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(gain.gain.value, now);
          gain.gain.linearRampToValueAtTime(0.0001, now + 0.02);
        } catch {
          // A voice that already ended throws; nothing to silence.
        }
      });
    },

    dispose() {
      voices.forEach(({ osc }) => {
        try {
          osc.stop();
        } catch {
          // Already stopped.
        }
      });
      voices = [];
      void ctx?.close().catch(() => {});
      ctx = null;
    },
  };
}
