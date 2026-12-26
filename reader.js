// Violin tuner: from single readings to advice. Which string is it, is it too low or too high, and is it in tune yet?
// No page and no clock of its own: every reading comes with its time, so recordings can be played through it in a test.

export const NAMES = ['G', 'D', 'A', 'E'];
export const IN_TUNE = 2;              // cents. A cent is a hundredth of a semitone
const OUT_AGAIN = 3.2;                 // once in tune, it takes a little more than that to be out again
const HOLD = 700;                      // ms it must stay in tune to count
const AVERAGE = 700;                   // ms of sound behind the number on the screen: a bow stroke wavers
const MEMORY = 1300;                   // ms looked back to see whether the note is steady
const KEEP = 1600;                     // ms the last number stays when the sound stops
const KEEP_ADVICE = 60000;             // ms it stays when there is something to turn: both hands are busy then
const CLEAR = 0.85;                    // how clean a sound must be to count
const LOST = 220;                      // cents: further from every string than this, only the player knows which one it is

export const cents = (hz, target) => 1200 * Math.log2(hz / target);

/**
 * What the four strings should be, from the A. 'fifths': each string is a pure fifth (3:2) from the next, which is how
 * a violin is tuned by ear. 'piano': the equal steps of a piano or a keyboard tuner.
 */
export function targets(a, tuning) {
  if (tuning === 'piano') return { G: a * 2 ** (-14 / 12), D: a * 2 ** (-7 / 12), A: a, E: a * 2 ** (7 / 12) };
  return { G: (a * 4) / 9, D: (a * 2) / 3, A: a, E: (a * 3) / 2 };
}

const middle = (list) => {
  const s = [...list].sort((x, y) => x - y);
  const n = s.length >> 1;
  return s.length % 2 ? s[n] : (s[n - 1] + s[n]) / 2;
};

export class Reader {
  constructor(opts) {
    this.set(opts || {});
    this.restart();
  }

  /** a: the A in Hz. tuning: 'fifths' or 'piano'. only: one string's name, or null to find it by itself. */
  set({ a, tuning, only }) {
    if (a !== undefined) this.a = a;
    if (tuning !== undefined) this.tuning = tuning;
    if (only !== undefined) this.only = only;
    this.goal = targets(this.a || 440, this.tuning || 'fifths');
    this.clear();
  }

  /** Forget the sound so far, but not which strings are done. */
  clear() {
    this.heard = [];
    this.odd = 0;
    this.inSince = null;
    this.outSince = null;
    this.inTune = false;
    this.last = null;
  }

  restart() {
    this.done = { G: false, D: false, A: false, E: false };
    this.clear();
  }

  /** Where to look for the pitch: well past any string that could still be brought into tune. */
  range() {
    if (!this.only) return [130, 1000];
    const t = this.goal[this.only];
    return [t * 0.62, t * 1.5];
  }

  /**
   * One reading: { hz, clarity, level } at `now` (ms).
   * -> { state, string, cents, hz, steady, inTune, justDone, done }
   *    state 'quiet': nothing to go by. 'note': string and cents are valid. 'which': a steady note, but far from every string.
   */
  feed(reading, now) {
    const good = reading.hz && reading.clarity >= CLEAR;
    if (good) this.take(reading.hz, now);
    this.heard = this.heard.filter((h) => now - h.t <= MEMORY);
    const fresh = this.heard.filter((h) => now - h.t <= AVERAGE);

    if (fresh.length < 3) {
      this.inSince = null;
      if (this.last && now - this.last.at <= (this.last.view.inTune ? KEEP : KEEP_ADVICE)) return { ...this.last.view, justDone: false, fading: true, done: { ...this.done } };
      this.inTune = false;
      return this.view('quiet');
    }

    // The middle half of the last strokes' readings, averaged: one scratch of the bow changes nothing.
    const sorted = fresh.map((h) => h.hz).sort((x, y) => x - y);
    const cut = Math.floor(sorted.length / 4);
    const core = sorted.slice(cut, sorted.length - cut);
    const hz = core.reduce((s, x) => s + x, 0) / core.length;

    const string = this.only || NAMES.reduce((best, n) => (Math.abs(cents(hz, this.goal[n])) < Math.abs(cents(hz, this.goal[best])) ? n : best), 'G');
    const off = cents(hz, this.goal[string]);
    const all = this.heard.map((h) => h.hz).sort((x, y) => x - y);
    const spread = cents(all[Math.floor(all.length * 0.9)], all[Math.floor(all.length * 0.1)]);
    const long = now - this.heard[0].t > 600;

    if (!this.only && Math.abs(off) > LOST) {
      this.inSince = null;
      this.inTune = false;
      return long && spread < 30 ? this.view('which', { hz }) : this.view('quiet');
    }

    // In tune: only when it stays there.
    const away = Math.abs(off);
    let justDone = false;
    if (away <= (this.inTune ? OUT_AGAIN : IN_TUNE)) {
      this.outSince = null;
      if (this.inSince === null || this.inString !== string) {
        this.inSince = now;
        this.inString = string;
      }
      if (now - this.inSince >= HOLD) {
        justDone = !this.inTune;
        this.inTune = true;
        this.done[string] = true;
      }
    } else {
      this.inSince = null;
      this.inTune = false;
      if (this.outSince === null) this.outSince = now;
      if (away > 6 && now - this.outSince >= HOLD) this.done[string] = false;       // it has slipped, or it was turned again
    }
    const view = this.view('note', { string, cents: off, hz, steady: !long || spread < 8, inTune: this.inTune, justDone });
    this.last = { at: now, view };
    return view;
  }

  take(hz, now) {
    if (this.heard.length) {
      const jump = Math.abs(cents(hz, middle(this.heard.slice(-5).map((h) => h.hz))));
      if (jump > 60) {
        // One odd reading is a scratch. Three in a row are another string.
        this.odd += 1;
        this.next = [...(this.odd > 1 ? this.next : []), { hz, t: now }];
        if (this.odd < 3) return;
        this.heard = this.next;
        this.odd = 0;
        this.inTune = false;
        this.inSince = null;
        this.outSince = null;
        return;
      }
    }
    this.odd = 0;
    this.heard.push({ hz, t: now });
  }

  view(state, more) {
    return {
      state, string: this.only, cents: null, hz: null, steady: true, inTune: false, justDone: false, fading: false, done: { ...this.done }, ...(more || {}),
    };
  }
}

/** The word for a view, big enough to read from a music stand. */
export function verdict(view) {
  if (view.state === 'which') return 'Which string?';
  if (view.state !== 'note') return ORDER.every((n) => view.done[n]) ? 'All four in tune' : 'Listening';
  if (view.inTune) return 'In tune';
  const c = view.cents;
  if (Math.abs(c) <= IN_TUNE) return 'Hold it';
  return `${Math.abs(c) > 50 ? 'Much too' : Math.abs(c) > 10 ? 'Too' : 'A little'} ${c < 0 ? 'low' : 'high'}`;
}

const ORDER = ['A', 'D', 'G', 'E'];                       // the usual order: A first, because the others are set by it
const FINE = 50;                                          // cents: up to here the fine tuner, beyond it the peg

/**
 * What to do with your hands.
 * tuners: 'all' when every string has a fine tuner (the small screws on the tailpiece), 'e' when only the E string has.
 * -> { tool, string, turn, what, how }   tool: 'tuner', 'peg', 'bow' or 'done'. turn: 1 tightens, -1 loosens.
 */
export function guide(view, tuners = 'all') {
  const say = (tool, string, turn, what, how) => ({ tool, string, turn, what, how });
  if (view.state === 'which') return say('bow', null, 0, 'Tap the string you are playing', 'This note is far from all four, so the tuner cannot tell.');
  const next = ORDER.find((n) => !view.done[n]);
  if (view.state !== 'note') {
    if (view.string) return say('bow', view.string, 0, `Play the open ${view.string} string`, 'One long, light bow stroke.');
    if (!next) return say('bow', 'A', 0, 'Play A once more', 'Tuning one string can move the others a little.');
    return say('bow', next, 0, next === 'A' ? 'Play the open A string' : `Now play ${next}`, 'One long, light bow stroke. No fingers on the strings.');
  }

  const c = view.cents;
  const s = view.string;
  const away = Math.abs(c);
  if (view.inTune) {
    return say('done', s, 0, `${s} is right. Leave it.`, !view.steady ? 'Try once more with a lighter bow, to be sure.' : next ? `Next, play ${next}.` : 'All four are done. Play A once more to check.');
  }
  if (away <= IN_TUNE) return say('bow', s, 0, 'Keep the bow moving', 'It looks right. Hold the note for a second.');
  if (!view.steady && away < 12) return say('bow', s, 0, 'Bow more lightly', 'The note is moving. A slow, light bow shows where it really is.');

  const up = c < 0;
  if (away <= FINE && (tuners === 'all' || s === 'E')) {
    const much = away > 20 ? 'About one full turn' : away > 8 ? 'About half a turn' : 'Just a touch';
    return say('tuner', s, up ? 1 : -1, `Turn the ${s} fine tuner ${up ? 'right' : 'left'}`, `${much}, ${up ? 'clockwise' : 'anticlockwise'}. Then play ${s} again.`);
  }
  if (c > 100) return say('peg', s, -1, `Loosen ${s} first. It could snap.`, `Turn the ${s} peg down, away from the scroll.`);
  const how = away <= FINE ? 'A hair at a time. Push the peg in as you turn.'
    : s === 'E' && up ? 'Tiny turns: E snaps easily. Push the peg in as you turn.'
      : up ? 'An eighth of a turn at most. Push the peg in as you turn.'
        : 'Go just below the note, then come back up. Push the peg in.';
  return say('peg', s, up ? 1 : -1, `Turn the ${s} peg ${up ? 'up, to the scroll' : 'down, from the scroll'}`, how);
}
