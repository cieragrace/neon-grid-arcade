/**
 * Simon rules.
 *
 * Same shape as the other cabinets: pure functions over immutable state, no
 * React, no timers, no audio. The component owns the clock, the speaker and
 * the pixels; this file owns the rules.
 *
 * The one impurity a memory game needs is the coin flip that picks the next
 * pad, and even that is injectable — `randomPad` takes its entropy as an
 * argument so the rule ("uniform over the four pads, repeats allowed") lives
 * here while the randomness stays outside.
 */

export type PadId = 0 | 1 | 2 | 3;

export interface PadSpec {
  readonly id: PadId;
  /** Spoken name — used for the screen-reader readout, not just decoration. */
  readonly name: string;
  /** Keyboard binding, in addition to the pad being a focusable button. */
  readonly key: string;
  /** A token from globals.css, never a raw hex. */
  readonly colorVar: string;
  /** Oscillator pitch in hertz. */
  readonly hz: number;
}

/**
 * The four pads in reading order — top left, top right, bottom left, bottom
 * right — which is also how Q, W, A and S sit on the keyboard.
 *
 * The pitches are the real ones: a Simon plays an A major triad plus the
 * octave below — E4, C#4, A3, E3 — which is why the sequences sound musical
 * rather than like four arbitrary beeps. Worth keeping.
 */
export const PADS: readonly PadSpec[] = [
  { id: 0, name: "Cyan", key: "Q", colorVar: "var(--color-neon-cyan)", hz: 329.63 },
  { id: 1, name: "Pink", key: "W", colorVar: "var(--color-neon-pink)", hz: 277.18 },
  { id: 2, name: "Magenta", key: "A", colorVar: "var(--color-neon-magenta)", hz: 220.0 },
  { id: 3, name: "Gold", key: "S", colorVar: "var(--color-neon-gold)", hz: 164.81 },
];

export const padById = (id: PadId): PadSpec => PADS[id];

export type SimonStatus =
  /** Nothing has started; the pads are dark. */
  | "idle"
  /** The machine is playing the sequence back. Input is ignored. */
  | "watch"
  /** The player's turn to echo it. */
  | "repeat"
  /** Out of lives. */
  | "over";

export type Mode = "normal" | "strict";

/** Normal gives you slack; strict is the original arcade contract. */
export const LIVES: Record<Mode, number> = { normal: 3, strict: 1 };

export const MODE_LABEL: Record<Mode, string> = {
  normal: "Normal",
  strict: "Strict",
};

export const MODE_BLURB: Record<Mode, string> = {
  normal: "Three slips. A miss replays the same sequence.",
  strict: "One slip and the machine wins.",
};

export interface SimonState {
  readonly sequence: readonly PadId[];
  /** How many pads of the sequence the player has echoed correctly so far. */
  readonly progress: number;
  readonly lives: number;
  readonly status: SimonStatus;
}

/** The round number is the sequence length — never stored twice. */
export const roundOf = (state: SimonState): number => state.sequence.length;

/**
 * Deterministic, so the server prerender and the client's first render agree.
 * Randomness only starts once the player presses start.
 */
export function createInitialState(): SimonState {
  return { sequence: [], progress: 0, lives: 0, status: "idle" };
}

/** Uniform over the four pads. Repeats are allowed — a real Simon does. */
export function randomPad(rand: number): PadId {
  return Math.min(3, Math.floor(rand * 4)) as PadId;
}

export function startGame(mode: Mode, first: PadId): SimonState {
  return { sequence: [first], progress: 0, lives: LIVES[mode], status: "watch" };
}

/** Extends the sequence by one and hands the turn back to the machine. */
export function nextRound(state: SimonState, pad: PadId): SimonState {
  return {
    ...state,
    sequence: [...state.sequence, pad],
    progress: 0,
    status: "watch",
  };
}

/** Playback finished — the player is on the hook. */
export function beginRepeat(state: SimonState): SimonState {
  return { ...state, progress: 0, status: "repeat" };
}

/**
 * What a press did. A tagged union rather than a bag of booleans so the
 * component has to handle every branch, and so "wrong but survivable" can
 * never be confused with "wrong and finished".
 */
export type PressResult =
  | { readonly kind: "ignored"; readonly state: SimonState }
  | { readonly kind: "correct"; readonly state: SimonState }
  | { readonly kind: "round-complete"; readonly state: SimonState }
  | { readonly kind: "wrong"; readonly state: SimonState }
  | { readonly kind: "over"; readonly state: SimonState };

export function pressPad(state: SimonState, pad: PadId): PressResult {
  // The second guard covers the beat between clearing a round and the next
  // one starting: the status is still "repeat" but the sequence is exhausted,
  // and without it an eager press would be judged against `undefined` and
  // score as a miss.
  if (state.status !== "repeat" || state.progress >= state.sequence.length) {
    return { kind: "ignored", state };
  }

  if (state.sequence[state.progress] !== pad) {
    const lives = state.lives - 1;
    // Out of lives ends it. Otherwise the same sequence comes back around —
    // the progress reset is what makes a miss cost the whole round.
    if (lives <= 0) {
      return { kind: "over", state: { ...state, lives: 0, status: "over" } };
    }
    return {
      kind: "wrong",
      state: { ...state, lives, progress: 0, status: "watch" },
    };
  }

  const progress = state.progress + 1;
  if (progress < state.sequence.length) {
    return { kind: "correct", state: { ...state, progress } };
  }
  return { kind: "round-complete", state: { ...state, progress } };
}

export interface Tempo {
  /** How long a pad stays lit. */
  readonly onMs: number;
  /** The dark gap before the next one. */
  readonly offMs: number;
}

/**
 * Playback speeds up in tiers, the way the 1978 unit did — the difficulty
 * curve is as much about tempo as it is about length.
 */
export function tempoFor(round: number): Tempo {
  if (round >= 14) return { onMs: 200, offMs: 80 };
  if (round >= 6) return { onMs: 290, offMs: 110 };
  return { onMs: 380, offMs: 150 };
}

/** Reads a sequence aloud for the screen-reader readout: "Cyan, Gold, Pink". */
export const describeSequence = (sequence: readonly PadId[]): string =>
  sequence.map((id) => padById(id).name).join(", ");
