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
const GAP = 250;                       // ms without sound that end a note (a change of bow is shorter)
const CLEAR = 0.85;                    // how clean a sound must be to count
const LOST = 220;                      // cents: a chosen string this far out, and close to another one, is that other one
const LOST_HIGH = 175;                 // none chosen, and this far above the nearest: more likely the next string, very slack, or A and E bowed together
const LOST_LOW = -185;                 // and this far below: more likely G or D, read an octave too high (204 below A and E)
const FAR_UP = 500;                    // no string gets this far above its note: it is another string, or an overtone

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
    this.odd = [];
    this.settled = false;
    this.soundAt = -Infinity;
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
    return [t * 0.62, 1000];                                 // any higher string too, or it would pass for one an octave or more lower
  }

  /**
   * One reading: { hz, clarity, level } at `now` (ms).
   * -> { state, string, like, cents, hz, steady, inTune, justDone, fading, done }
   *    state 'quiet': nothing to go by. 'note': string and cents are valid. 'which': a steady note, but not one of the
   *    four, or not the string that was chosen (then `like` is the string it sounds like).
   *    fading: the sound has stopped; this is what it was.
   */
  feed(reading, now) {
    if (reading.hz && reading.clarity >= CLEAR) {
      this.take(this.lowest(reading.hz), now);
      this.soundAt = now;
    }
    this.heard = this.heard.filter((h) => now - h.t <= MEMORY);
    if (!this.heard.length) this.settled = false;
    if (!this.settled) this.settled = this.isNote(now);
    const fresh = this.heard.filter((h) => now - h.t <= AVERAGE);
    if (!this.settled || fresh.length < 3 || now - this.soundAt > GAP) return this.kept(now);

    // The middle half of the last readings, averaged: one scratch of the bow changes nothing.
    const sorted = fresh.map((h) => h.hz).sort((x, y) => x - y);
    const cut = Math.floor(sorted.length / 4);
    const core = sorted.slice(cut, sorted.length - cut);
    const hz = core.reduce((s, x) => s + x, 0) / core.length;

    const string = this.only || this.nearest(hz);
    const off = cents(hz, this.goal[string]);
    const all = this.heard.map((h) => h.hz).sort((x, y) => x - y);
    const spread = cents(all[Math.floor(all.length * 0.9)], all[Math.floor(all.length * 0.1)]);
    const long = now - this.heard[0].t > 600;
    if (this.inTune && this.inString !== string) this.inTune = false;

    // Too far from every string, or the string that was chosen is not the one being played: never guess what to tighten.
    const like = this.only ? NAMES.find((n) => n !== this.only && Math.abs(cents(hz, this.goal[n])) < 60) || null : null;
    if (this.only ? off > FAR_UP || (like && Math.abs(off) > LOST) : off > LOST_HIGH || off < LOST_LOW) {
      this.inSince = null;
      this.inTune = false;
      return long && spread < 30 ? this.remember(this.view('which', { hz, like }), now) : this.kept(now);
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
        this.only = null;              // that string is finished: back to finding the next one by itself
      }
    } else {
      this.inSince = null;
      this.inTune = false;
      if (this.outSince === null) this.outSince = now;
      if (away > 6 && now - this.outSince >= HOLD) this.done[string] = false;       // it has slipped, or it was turned again
    }
    return this.remember(this.view('note', { string, cents: off, hz, steady: !long || spread < 8, inTune: this.inTune, justDone }), now);
  }

  /** Phones lose the lowest overtone, and the string that was chosen can then be read an octave too high. */
  lowest(hz) {
    if (!this.only || NAMES.some((n) => Math.abs(cents(hz, this.goal[n])) < 60)) return hz;
    return Math.abs(cents(hz / 2, this.goal[this.only])) < 350 ? hz / 2 : hz;
  }

  nearest(hz) {
    return NAMES.reduce((best, n) => (Math.abs(cents(hz, this.goal[n])) < Math.abs(cents(hz, this.goal[best])) ? n : best), 'G');
  }

  /**
   * Has a note begun? A string holds its pitch from the start; talking slides about. While advice is on the screen a new
   * note has to last a little longer, so that a word said meanwhile does not wipe it.
   */
  isNote(now) {
    const need = this.waiting(now) ? 500 : 200;
    const part = this.heard.filter((h) => now - h.t <= need);
    if (part.length < need / 70 || now - this.heard[0].t < need) return false;
    const list = part.map((h) => h.hz).sort((x, y) => x - y);
    return cents(list[list.length - 1], list[0]) < 28;
  }

  remember(view, now) {
    this.last = { at: now, view };
    return view;
  }

  /** Is there something on the screen to be done with both hands? It stays much longer. */
  waiting(now) {
    if (!this.last) return false;
    const { state, inTune, cents: off } = this.last.view;
    return now - this.last.at <= KEEP_ADVICE && (state === 'which' || (!inTune && Math.abs(off) > IN_TUNE));
  }

  /** No note now: what was on the screen, for as long as it is of use. */
  kept(now) {
    if (now - this.soundAt > GAP || !this.settled) this.inSince = null;             // silence does not count as in tune
    if (this.last && (this.waiting(now) || now - this.last.at <= KEEP)) {
      return { ...this.last.view, justDone: false, fading: true, done: { ...this.done } };
    }
    this.last = null;
    this.inTune = false;
    return this.view('quiet');
  }

  take(hz, now) {
    if (this.heard.length) {
      const jump = Math.abs(cents(hz, middle(this.heard.slice(-5).map((h) => h.hz))));
      if (jump > 60) {
        // One odd reading is a scratch. Three in a row are another note.
        this.odd = this.odd.filter((h) => now - h.t < 300 && Math.abs(cents(hz, h.hz)) < 60);
        this.odd.push({ hz, t: now });
        if (this.odd.length < 3) return;
        this.heard = this.odd;
        this.odd = [];
        this.settled = false;
        this.inTune = false;
        this.inSince = null;
        this.outSince = null;
        return;
      }
    }
    this.odd = [];
    this.heard.push({ hz, t: now });
  }

  view(state, more) {
    return {
      state, string: this.only, like: null, cents: null, hz: null, steady: true, inTune: false, justDone: false, fading: false, done: { ...this.done }, ...(more || {}),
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
  if (view.state === 'which') {
    return view.like ? say('bow', view.like, 0, `Is that the ${view.like} string?`, `You chose ${view.string}. Tap ${view.like} below to tune that one.`)
      : say('bow', null, 0, 'Tap the string you are playing', 'This note is far from all four. Then play it again.');
  }
  const next = ORDER.find((n) => !view.done[n]);
  if (view.state !== 'note') {
    if (view.string) return say('bow', view.string, 0, `Play the open ${view.string} string`, 'One long, light bow stroke.');
    if (!next) return say('bow', 'A', 0, 'Play A once more', 'Tuning one string can move the others a little.');
    return say('bow', next, 0, next === 'A' ? 'Play the open A string' : `Now play ${next}`, 'One long, light bow stroke, no fingers.');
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
  const way = up ? 'Towards the scroll' : 'Away from the scroll';
  const how = away <= FINE ? `${way}, just a hair. Push it in as you turn.`
    : s === 'E' && up ? `${way}, in tiny turns: E snaps easily. Push it in.`
      : up ? `${way}, an eighth of a turn at most. Push it in as you turn.`
        : `${way}, to just below the note. Then come back up.`;
  return say('peg', s, up ? 1 : -1, `Turn the ${s} peg ${up ? 'up' : 'down'}`, how);
}
