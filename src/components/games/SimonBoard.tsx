"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createScoreStore, type ScoreStore } from "@/lib/game-record";
import { createToneDeck, type ToneDeck } from "@/lib/simon-audio";
import {
  LIVES,
  MODE_BLURB,
  MODE_LABEL,
  PADS,
  beginRepeat,
  createInitialState,
  describeSequence,
  nextRound,
  padById,
  pressPad,
  randomPad,
  roundOf,
  startGame,
  tempoFor,
  type Mode,
  type PadId,
} from "@/lib/simon";

const MODES: Mode[] = ["normal", "strict"];

/** Module scope, so the stores outlive re-renders. One best per mode —
    a strict run and a three-life run are not the same achievement. */
const BEST: Record<Mode, ScoreStore> = {
  normal: createScoreStore("nga:simon:best:normal"),
  strict: createScoreStore("nga:simon:best:strict"),
};

/** Dead air before playback. Without it the sequence starts on top of the
    player's own last press and the round boundary disappears. */
const LEAD_IN_MS = 620;
/** How long a pad the player pressed stays lit. Short — it's an echo. */
const TAP_MS = 170;
/** The beat between clearing a round and the next one starting. */
const ROUND_GAP_MS = 700;

/** Which quadrant each pad occupies. Reading order: TL, TR, BL, BR. */
const CORNER = [
  "rounded-tl-full",
  "rounded-tr-full",
  "rounded-bl-full",
  "rounded-br-full",
];

export function SimonBoard() {
  const [mode, setMode] = useState<Mode>("normal");
  const [game, setGame] = useState(createInitialState);
  const [lit, setLit] = useState<PadId | null>(null);
  const [muted, setMuted] = useState(false);
  const [announcement, setAnnouncement] = useState("Press start.");

  const round = roundOf(game);

  const bestStore = BEST[mode];
  const best = Number(
    useSyncExternalStore(
      bestStore.subscribe,
      bestStore.getSnapshot,
      bestStore.getServerSnapshot,
    ),
  );

  /** The speaker is built on first use, which is always inside a click —
      a context created before a gesture is born suspended. */
  const deckRef = useRef<ToneDeck | null>(null);
  const deck = useCallback((): ToneDeck => {
    deckRef.current ??= createToneDeck();
    return deckRef.current;
  }, []);

  /** Read inside timers and listeners, so toggling sound mid-round doesn't
      restart playback the way a dependency would. */
  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  /** Timers owned outside the playback effect: the player's own tap flash and
      the gap before the next round. */
  const tapTimer = useRef(0);
  const gapTimer = useRef(0);

  useEffect(
    () => () => {
      window.clearTimeout(tapTimer.current);
      window.clearTimeout(gapTimer.current);
      deckRef.current?.dispose();
    },
    [],
  );

  const tone = useCallback(
    (pad: PadId, ms: number) => {
      if (mutedRef.current) return;
      deck().play(padById(pad).hz, ms);
    },
    [deck],
  );

  /**
   * Playback. The machine's turn is the only place this component runs a
   * clock, and it is a chain of timeouts rather than an interval because the
   * on and off halves of a beat have different lengths.
   *
   * Re-runs whenever the sequence or the phase changes — including on a miss,
   * which sends the same sequence back around by flipping status to "watch".
   */
  useEffect(() => {
    if (game.status !== "watch") return;

    const sequence = game.sequence;
    const tempo = tempoFor(sequence.length);
    let cancelled = false;
    let timer = 0;

    const step = (index: number) => {
      if (cancelled) return;

      if (index >= sequence.length) {
        setLit(null);
        setGame((current) =>
          current.status === "watch" ? beginRepeat(current) : current,
        );
        setAnnouncement(
          `Your turn. ${sequence.length} ${sequence.length === 1 ? "pad" : "pads"}.`,
        );
        return;
      }

      const pad = sequence[index];
      setLit(pad);
      tone(pad, tempo.onMs);
      // The position is part of the announcement so consecutive repeats of the
      // same pad still register as a change — a live region that reads the
      // same string twice announces it once.
      setAnnouncement(`${padById(pad).name}, ${index + 1} of ${sequence.length}`);

      timer = window.setTimeout(() => {
        if (cancelled) return;
        setLit(null);
        timer = window.setTimeout(() => step(index + 1), tempo.offMs);
      }, tempo.onMs);
    };

    // The "Round N. Watch." announcement is made by whatever *caused* the
    // turn to change — starting, clearing a round, missing — rather than
    // here, so no state is set synchronously in an effect body.
    timer = window.setTimeout(() => step(0), LEAD_IN_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [game.status, game.sequence, tone]);

  const flashTap = (pad: PadId) => {
    window.clearTimeout(tapTimer.current);
    setLit(pad);
    tapTimer.current = window.setTimeout(() => setLit(null), TAP_MS);
  };

  const press = (pad: PadId) => {
    const result = pressPad(game, pad);
    if (result.kind === "ignored") return;

    setGame(result.state);

    if (result.kind === "correct" || result.kind === "round-complete") {
      flashTap(pad);
      tone(pad, TAP_MS);
    } else {
      // A miss flashes the pad the player *should* have hit, so the mistake
      // teaches something instead of just ending.
      flashTap(result.state.sequence[game.progress]);
      if (!mutedRef.current) deck().buzz();
    }

    if (result.kind === "round-complete") {
      const cleared = result.state.sequence.length;
      // Banked here, on the press that clears the round, rather than in an
      // effect watching the score — an effect re-fires on remount.
      bestStore.submit(cleared);
      setAnnouncement(`Correct. Round ${cleared} cleared.`);
      gapTimer.current = window.setTimeout(() => {
        setGame((current) => nextRound(current, randomPad(Math.random())));
        setAnnouncement(`Round ${cleared + 1}. Watch.`);
      }, ROUND_GAP_MS);
      return;
    }

    if (result.kind === "wrong") {
      const left = result.state.lives;
      setAnnouncement(
        `Miss. ${left} ${left === 1 ? "life" : "lives"} left. Watch again.`,
      );
      return;
    }

    if (result.kind === "over") {
      setAnnouncement(
        `Game over. You cleared ${round - 1} ${round - 1 === 1 ? "round" : "rounds"}. The sequence was ${describeSequence(result.state.sequence)}.`,
      );
    }
  };

  // Keyboard. The pads are real buttons, so Enter and Space already work on a
  // focused pad; this adds the four hotkeys so the whole board is reachable
  // without tabbing between every press.
  useEffect(() => {
    if (game.status !== "repeat") return;

    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toUpperCase();
      const pad = PADS.find((p) => p.key === key || String(p.id + 1) === key);
      if (!pad) return;
      event.preventDefault();
      press(pad.id);
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // `press` closes over the current game state, which the status/sequence
    // deps already track.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  const start = () => {
    window.clearTimeout(gapTimer.current);
    // This click is the gesture that lets the audio context out of "suspended".
    deck().unlock();
    setLit(null);
    setGame(startGame(mode, randomPad(Math.random())));
    setAnnouncement("Round 1. Watch.");
  };

  const changeMode = (next: Mode) => {
    window.clearTimeout(gapTimer.current);
    deckRef.current?.silence();
    setMode(next);
    setLit(null);
    setGame(createInitialState());
    setAnnouncement("Press start.");
  };

  const livesLeft = game.status === "idle" ? LIVES[mode] : game.lives;

  const headline =
    game.status === "idle"
      ? "Press start."
      : game.status === "watch"
        ? "Watch."
        : game.status === "repeat"
          ? "Your turn."
          : `Game over — ${round - 1} cleared.`;

  const headlineColor =
    game.status === "over"
      ? "text-neon-pink"
      : game.status === "repeat"
        ? "text-neon-cyan"
        : "text-ink-dim";

  return (
    <div className="flex flex-col items-center gap-8">
      {/* Mode */}
      <fieldset className="w-full max-w-md">
        <legend className="mb-3 w-full text-center font-arcade text-[9px] tracking-widest text-ink-dim">
          MODE
        </legend>
        <div className="flex gap-2">
          {MODES.map((option) => {
            const active = option === mode;
            return (
              <button
                key={option}
                type="button"
                onClick={() => changeMode(option)}
                aria-pressed={active}
                title={MODE_BLURB[option]}
                className={`flex-1 rounded-md border px-3 py-2.5 font-display text-xs font-bold uppercase tracking-widest transition-all ${
                  active
                    ? "border-neon-magenta bg-neon-magenta/15 text-neon-magenta text-glow-soft"
                    : "border-white/15 bg-abyss/60 text-ink-dim hover:border-white/35 hover:text-ink"
                }`}
              >
                {MODE_LABEL[option]}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-center text-sm text-ink-dim/80">
          {MODE_BLURB[mode]}
        </p>
      </fieldset>

      {/* Visible status. The live region below carries the same information
          plus the per-pad readout, so this copy is hidden from readers to
          avoid announcing everything twice. */}
      <p
        aria-hidden="true"
        className={`font-display text-lg font-bold uppercase tracking-[0.2em] ${headlineColor} ${
          game.status === "over" ? "text-glow-soft" : ""
        }`}
      >
        {headline}
      </p>

      {/* A board that is only *drawn* is invisible to a screen reader: every
          flash is mirrored here as text, on the same clock. */}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {/* The disc */}
      <div
        className="relative aspect-square w-full max-w-md"
        role="group"
        aria-label="Simon pads"
      >
        <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-3">
          {PADS.map((pad, index) => {
            const isLit = lit === pad.id;
            // Not just the phase: the beat after a round is cleared is still
            // "repeat", but nothing is owed yet.
            const live =
              game.status === "repeat" &&
              game.progress < game.sequence.length;

            return (
              <button
                key={pad.id}
                type="button"
                onClick={() => press(pad.id)}
                // aria-disabled rather than disabled: a disabled button drops
                // out of the tab order, so focus would be thrown off the board
                // every time the machine took its turn. Presses outside the
                // player's turn are refused by the engine anyway.
                aria-disabled={!live}
                aria-label={`${pad.name} pad, key ${pad.key}`}
                style={{
                  "--glow": pad.colorVar,
                  backgroundColor: isLit
                    ? pad.colorVar
                    : `color-mix(in oklab, ${pad.colorVar} 16%, transparent)`,
                  borderColor: isLit
                    ? pad.colorVar
                    : `color-mix(in oklab, ${pad.colorVar} 45%, transparent)`,
                } as React.CSSProperties}
                className={`${CORNER[index]} border-2 transition-[background-color,border-color,box-shadow,transform] duration-100 ${
                  isLit ? "box-glow-lg scale-[1.015]" : ""
                } ${live ? "cursor-pointer hover:brightness-125" : "cursor-default"}`}
              >
                <span className="sr-only">{pad.name}</span>
              </button>
            );
          })}
        </div>

        {/* Hub. Decorative pulse only — the global reduced-motion rule stops
            it, while the pad flashes above are gameplay and stay. */}
        <div
          className={`pointer-events-none absolute top-1/2 left-1/2 flex h-[34%] w-[34%] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 border-white/15 bg-void ${
            game.status === "watch" ? "animate-pulse-glow" : ""
          }`}
        >
          <span className="font-arcade text-[8px] tracking-widest text-ink-dim">
            ROUND
          </span>
          <span className="mt-1 font-body text-4xl font-bold tabular-nums text-ink">
            {round}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={start}
          className="rounded-md border-2 border-neon-gold/70 bg-neon-gold/10 px-8 py-3 font-display text-sm font-bold uppercase tracking-[0.2em] text-neon-gold transition-all hover:bg-neon-gold/20 hover:text-glow-soft"
        >
          {game.status === "idle"
            ? "Start"
            : game.status === "over"
              ? "Play Again"
              : "Restart"}
        </button>

        <button
          type="button"
          onClick={() => {
            if (!muted) deckRef.current?.silence();
            setMuted((m) => !m);
          }}
          aria-pressed={muted}
          className="rounded-md border border-white/15 bg-abyss/60 px-5 py-3 font-display text-xs font-bold uppercase tracking-widest text-ink-dim transition-all hover:border-white/35 hover:text-ink"
        >
          {muted ? "Sound Off" : "Sound On"}
        </button>
      </div>

      <p className="text-center text-sm text-ink-dim/80">
        Click a pad, or use{" "}
        <span className="font-arcade text-[9px] text-ink">Q W A S</span> — the
        four keys sit the same way the pads do.
      </p>

      {/* Lives and best */}
      <dl className="grid w-full max-w-md grid-cols-2 gap-3 border-t border-white/10 pt-6">
        <div className="text-center">
          <dt className="font-arcade text-[8px] tracking-widest text-ink-dim">
            LIVES
          </dt>
          <dd className="mt-2 flex h-10 items-center justify-center gap-2">
            {Array.from({ length: LIVES[mode] }, (_, index) => (
              <span
                key={index}
                className={`h-3.5 w-3.5 rounded-full border transition-colors ${
                  index < livesLeft
                    ? "border-neon-pink bg-neon-pink"
                    : "border-white/20 bg-transparent"
                }`}
              />
            ))}
            <span className="sr-only">
              {livesLeft} of {LIVES[mode]}
            </span>
          </dd>
        </div>
        <div className="text-center">
          <dt className="font-arcade text-[8px] tracking-widest text-ink-dim">
            BEST
          </dt>
          {/* Rajdhani with tabular numerals, no glow — Orbitron's slashed zero
              fills in at this size and a blurred shadow floods the counter. */}
          <dd className="mt-2 font-body text-4xl font-bold tabular-nums text-neon-gold">
            {best}
          </dd>
        </div>
      </dl>
    </div>
  );
}
