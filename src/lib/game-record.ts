/**
 * A win/loss/draw tally persisted to localStorage.
 *
 * Exposed as an external store rather than loaded with an effect so it can be
 * read through useSyncExternalStore: that gives a server snapshot for the
 * prerender and the real value on the client, with no hydration mismatch and
 * no setState-in-an-effect.
 *
 * Shared deliberately — every cabinet keeps a record under its own key.
 */

export interface GameRecord {
  wins: number;
  losses: number;
  draws: number;
}

export const EMPTY_RECORD: GameRecord = { wins: 0, losses: 0, draws: 0 };

/** getSnapshot must be referentially stable, so snapshots are raw JSON
    strings (compared by value) and parsed by the caller. */
const EMPTY_JSON = JSON.stringify(EMPTY_RECORD);

export interface RecordStore {
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => string;
  getServerSnapshot: () => string;
  save: (record: GameRecord) => void;
}

export function createRecordStore(key: string): RecordStore {
  const listeners = new Set<() => void>();

  return {
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },

    getSnapshot() {
      try {
        return window.localStorage.getItem(key) ?? EMPTY_JSON;
      } catch {
        // Private browsing or blocked storage — play on without a record.
        return EMPTY_JSON;
      }
    },

    // Nothing is persisted on the server; the prerender always shows zeroes.
    getServerSnapshot() {
      return EMPTY_JSON;
    },

    save(record) {
      try {
        window.localStorage.setItem(key, JSON.stringify(record));
      } catch {
        // Non-fatal: the game still plays, the tally just won't survive.
      }
      listeners.forEach((listener) => listener());
    },
  };
}

/**
 * A single persisted high score, for cabinets that keep a number rather than
 * a win/loss tally. Snapshots are strings for the same referential-stability
 * reason as above.
 */
export interface ScoreStore {
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => string;
  getServerSnapshot: () => string;
  /** Stores `value` only if it beats what's already there. Returns true if so. */
  submit: (value: number) => boolean;
}

export function createScoreStore(key: string): ScoreStore {
  const listeners = new Set<() => void>();

  const read = (): number => {
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw === null ? 0 : Number.parseInt(raw, 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  };

  return {
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },

    getSnapshot() {
      return String(read());
    },

    getServerSnapshot() {
      return "0";
    },

    submit(value) {
      if (value <= read()) return false;
      try {
        window.localStorage.setItem(key, String(value));
      } catch {
        // Non-fatal — the score just won't survive a reload.
      }
      listeners.forEach((listener) => listener());
      return true;
    },
  };
}

export function parseRecord(json: string): GameRecord {
  try {
    const parsed = JSON.parse(json) as Partial<GameRecord>;
    return {
      wins: parsed.wins ?? 0,
      losses: parsed.losses ?? 0,
      draws: parsed.draws ?? 0,
    };
  } catch {
    return EMPTY_RECORD;
  }
}
