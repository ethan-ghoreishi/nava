// The data model. Two append-only streams, both kept on every device and on the NAS:
//  - ws:     raw Web Scrobbler webhook bodies, as the receiver stored them (facts about listening).
//  - events: everything authored in Nava (moments, verdicts, merges, manual plays...).
// Everything else (tracks, signals, the Lab) is derived from these two in memory.

/**
 * A raw webhook line from the receiver's ws log. `id` is "<yyyy-mm>:<byte offset>", stable forever,
 * but the same body can arrive twice: plays get their own content-derived ids when parsed.
 */
export interface WsRecord {
  id: string;
  /** Server receive time, ms. */
  t: number;
  /** The webhook body as Web Scrobbler sent it. Parsed defensively: it's Web Scrobbler's internal format. */
  body: unknown;
}

/** What Nava knows about a track when it isn't from a play (seed, Explore, paste). */
export interface TrackRef {
  artist: string;
  title: string;
  album?: string;
  url?: string;
  art?: string;
  /** Apple catalogue id, when it came from Apple search. */
  appleId?: number;
  /** Apple Music page, for the attribution link. */
  appleUrl?: string;
}

export interface Play extends TrackRef {
  id: string;
  /** Start time, ms. */
  at: number;
  /** Seconds. */
  duration?: number;
  /** Where it played: Web Scrobbler's connector label ("SoundCloud"), or "manual". */
  source: string;
}

/** Why a moment was described: what brought the track up, or 'chosen' when you opened it yourself. */
export type Trigger = 'repeat' | 'return' | 'love' | 'paste' | 'seed' | 'chosen';

interface Base {
  /** Random id: union-by-id makes syncing idempotent. */
  id: string;
  /** Event format version. */
  v: 1;
  /** Authored time, ms. */
  at: number;
}

/** A listening fact entered by hand (pasted link, seed). */
export interface PlayEvent extends Base {
  type: 'play';
  track: TrackRef;
  /** When it was heard, ms (defaults to `at`). */
  heard?: number;
}

/** ♥ from Nava itself. Web Scrobbler's ♥ arrives in the ws stream. */
export interface LoveEvent extends Base {
  type: 'love';
  track: TrackRef;
}

/**
 * A described moment. Editing writes a new event with the same `moment` id; the newest wins.
 * `deleted` tombstones it.
 */
export interface MomentEvent extends Base {
  type: 'moment';
  moment: string;
  track: TrackRef;
  trigger: Trigger;
  enjoyment?: 'yes' | 'mixed' | 'no';
  resists?: string[];
  felt: string[];
  sounds?: string;
  pulls: string[];
  dastgah?: string;
  note?: string;
  deleted?: boolean;
}

export interface LinkEvent extends Base {
  type: 'link';
  track: TrackRef;
  url: string | null;
}

/** Put an inbox item away without describing it. */
export interface DismissEvent extends Base {
  type: 'dismiss';
  key: string;
}

/** A seed favourite ("songs that made you"). `removed` takes it back out. */
export interface SeedEvent extends Base {
  type: 'seed';
  track: TrackRef;
  removed?: boolean;
}

/** Explore verdict on a suggestion. */
export interface VerdictEvent extends Base {
  type: 'verdict';
  track: TrackRef;
  thread: string;
  keep: boolean;
  /** Why it was suggested (the seed track's key or the mode), for display. */
  because?: string;
}

// Events never store derived keys: normalisation rules may improve, so keys are recomputed on every fold.

/** Same track under another name. `into: null` undoes it. Newest per `from` wins. */
export interface MergeEvent extends Base {
  type: 'merge';
  from: TrackRef;
  into: TrackRef | null;
}

/** Same artist under another name (e.g. Latin vs Persian script). `into: null` undoes it. */
export interface ArtistMergeEvent extends Base {
  type: 'artist-merge';
  from: string;
  into: string | null;
}

/** Artist language, confirmed by you. Newest per artist wins. */
export interface ArtistEvent extends Base {
  type: 'artist';
  artist: string;
  persian: boolean | null;
}

/** Track-level aesthetic judgement: admire it as music? Newest per track wins. */
export interface AdmireEvent extends Base {
  type: 'admire';
  track: TrackRef;
  value: 'yes' | 'no' | null;
}

export interface ExperimentEvent extends Base {
  type: 'experiment';
  experiment: string;
  kind: 'version' | 'setar' | 'words-off' | 'other';
  question: string;
  a?: TrackRef;
  b?: TrackRef;
  /** Which of the question's answers this experiment supports, if any. */
  answer?: string;
  note?: string;
  deleted?: boolean;
}

/** "Not me" on a Lab stand-out: hidden, and counted. */
export interface NotMeEvent extends Base {
  type: 'notme';
  finding: string;
  /** Shown again (undo). Newest per finding wins. */
  back?: boolean;
}

export type NavaEvent =
  | (Base & { type: 'discovery'; track: TrackRef })
  | LinkEvent
  | PlayEvent
  | LoveEvent
  | MomentEvent
  | DismissEvent
  | SeedEvent
  | VerdictEvent
  | MergeEvent
  | ArtistMergeEvent
  | ArtistEvent
  | AdmireEvent
  | ExperimentEvent
  | NotMeEvent;

export type EventType = NavaEvent['type'];
