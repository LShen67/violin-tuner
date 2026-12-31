// Violin tuner: the easy songs, and following someone who plays one. No page and no clock of its own, like reader.js.

import { cents, targets, NAMES } from './reader.js';

/** How far above the open string each finger is, in cents: the first pattern everyone learns, with the 2nd finger high. */
export const FINGERS = [0, 200, 400, 500];
export const FINGER_NAMES = ['', 'index', 'middle', 'ring'];
const LOW = 100;                       // "low 2" is a semitone lower: finger 2 right next to finger 1

// One line of the screen each. A2 is the A string with finger 2, AL2 the same with low 2; 0 is no finger. *2 is two beats
// long. Then the word sung.
const twinkle = ['A0 Twin, A0 kle, E0 twin, E0 kle, E1 lit, E1 tle, E0*2 star', 'A3 How, A3 I, A2 won, A2 der, A1 what, A1 you, A0*2 are'];
const ode = 'D2, D2, D3, A0, A0, D3, D2, D1';
const jingle = ['D2 Jin, D2 gle, D2*2 bells, D2 jin, D2 gle, D2*2 bells', 'D2 Jin, A0 gle, D0*1.5 all, D1*.5 the, D2*4 way',
  'D3 Oh, D3 what, D3*1.5 fun, D3*.5 it, D3 is, D2 to, D2 ride, D2*.5 in, D2*.5 a'];
const LIST = [
  { id: 'buns', name: 'Hot Cross Buns', about: 'A string only, fingers 1 and 2', lines: ['A2 Hot, A1 cross, A0*2 buns', 'A2 Hot, A1 cross, A0*2 buns',
    'A0*.5 One, A0*.5 a, A0*.5 pen, A0*.5 ny, A1*.5 two, A1*.5 a, A1*.5 pen, A1*.5 ny', 'A2 Hot, A1 cross, A0*2 buns'] },
  { id: 'mary', name: 'Mary Had a Little Lamb', about: 'A string only, fingers 1 and 2', lines: ['A2 Ma, A1 ry, A0 had, A1 a, A2 lit, A2 tle, A2*2 lamb',
    'A1 lit, A1 tle, A1*2 lamb, A2 lit, A2 tle, A2*2 lamb', 'A2 Ma, A1 ry, A0 had, A1 a, A2 lit, A2 tle, A2 lamb, A2 its', 'A1 fleece, A1 was, A2 white, A1 as, A0*4 snow'] },
  { id: 'twinkle', name: 'Twinkle, Twinkle, Little Star', about: 'A and E strings, fingers 1 to 3', lines: [...twinkle, 'E0 Up, E0 a, A3 bove, A3 the, A2 world, A2 so, A1*2 high',
    'E0 Like, E0 a, A3 dia, A3 mond, A2 in, A2 the, A1*2 sky', ...twinkle] },
  { id: 'ode', name: 'Ode to Joy', about: 'The famous part. D and A strings, fingers 1 to 3', lines: [ode, 'D0, D0, D1, D2, D2*1.5, D1*.5, D1*2', ode, 'D0, D0, D1, D2, D1*1.5, D0*.5, D0*2'] },
  { id: 'jingle', name: 'Jingle Bells', about: 'The chorus. D and A strings, fingers 1 to 3', lines: [...jingle, 'D2 one, D1 horse, D1 o, D2 pen, D1*2 sleigh, A0*2 hey',
    ...jingle, 'A0 one, A0 horse, D3 o, D1 pen, D0*4 sleigh'] },
  { id: 'birthday', name: 'Happy Birthday', about: 'D and A strings, fingers 1 to 3, and a new place for finger 2', bar: 3, lines: [
    'D0*.5 Hap, D0*.5 py, D1 birth, D0 day, D3 to, D2*2 you', 'D0*.5 Hap, D0*.5 py, D1 birth, D0 day, A0 to, D3*2 you',
    'D0*.5 Hap, D0*.5 py, A3 birth, A1 day, D3 dear, D2 some, D1 one', 'AL2*.5 Hap, AL2*.5 py, A1 birth, D3 day, A0 to, D3*2 you'] },
];

/** The same string and the same place on it? */
const same = (a, b) => a.string === b.string && a.finger === b.finger && !a.low === !b.low;

function read(song) {
  const notes = [];
  song.lines.forEach((line, row) => {
    for (const part of line.split(', ')) {
      const [, string, low, finger, beats, word] = /^([GDAE])(L(?=2))?([0-3])(?:\*([\d.]+))?(?: (.+))?$/.exec(part);
      notes.push({ string, finger: Number(finger), low: !!low, beats: Number(beats || 1), word: word || '', row });
    }
  });
  // The same note several times over is one thing to do: "play it 3 times".
  const steps = [];
  notes.forEach((n, i) => {
    const last = steps[steps.length - 1];
    if (last && same(last, n)) last.times += 1;
    else steps.push({ string: n.string, finger: n.finger, low: n.low, first: i, times: 1 });
  });
  return { ...song, notes, steps };
}
export const SONGS = LIST.map(read);

export const pitch = (goal, { string, finger, low }) => goal[string] * 2 ** ((FINGERS[finger] - (low ? LOW : 0)) / 1200);

/** Where the fingers go in a song. Low 2 is only looked for where it is used. */
const places = (song) => [...FINGERS.keys()].map((finger) => ({ finger, low: false })).concat(song.steps.some((s) => s.low) ? { finger: 2, low: true } : []);

const NEAR = 40;                       // cents: right enough for a beginner, and still not the note next door
const HEARD = 200;                     // ms a right note must sound to count
const WRONG = 450;                     // ms a wrong note must sound before anything is said about it
const RINGS = 1500;                    // ms the note before may ring on
const FAINT = 0.3;                     // a sound this much softer than the strokes before it is a string still ringing: nothing to remark on
const DONE = 1200;                     // ms of silence that end the song, when its last notes were played in one stroke
const CLEAR = 0.85;
const TOUCHED = 5;                     // looks with a second string in them, in one stroke, before it is mentioned
const SAID = 4000;                     // ms that this stays on the screen

// ---- two strings at once ----
const PLACE = 22;                      // cents: an overtone this close to its place belongs to the note
const LEFT = 0.1;                      // this much of the sound may belong to neither string
const OWN = 0.03;                      // and this much must be there that only the one string can have made, and only the other
const RIVAL = 0.015;                   // pairs that explain nearly as much as the best one count as well
const ALONE = 0.005;                   // one string that explains this much more than the best pair is one string
const LOUDER = 0.4;                    // the right string may be weaker than the other one, but not by more than this

/** Which overtone of a note at `hz` this is, or 0. */
const overtone = (partial, hz) => {
  const n = Math.round(partial.hz / hz);
  return n >= 1 && n <= 10 && Math.abs(cents(partial.hz, n * hz)) <= PLACE ? n : 0;
};

/**
 * A beginner's bow often touches the next string as well. The two sounds together repeat like one much lower note, so
 * there is no pitch to go by, but every overtone still belongs to one string, to the other, or to both.
 * partials: from pitch.js. at: the places the fingers can be. -> the pairs of neighbouring strings that explain the sound, the best first:
 * [{ notes: [{ string, finger, hz, own, sure }, { ... }], left }]   own: the part of the sound that only this string can have
 * made. sure: it cannot be the note an octave higher. left: the part that neither explains.
 */
export function pairs(partials, goal, at = places({ steps: [] })) {
  const all = partials.reduce((sum, p) => sum + p.power, 0);
  // Every note that could be there, at each exact pitch that one of its first three overtones speaks for.
  const here = NAMES.map((string) => at.flatMap((place) => {
    const note = { string, ...place };
    const could = partials.flatMap((p) => [p.hz, p.hz / 2, p.hz / 3]).filter((hz) => Math.abs(cents(hz, pitch(goal, note))) <= NEAR);
    return could.filter((hz, i) => !could.slice(0, i).some((other) => Math.abs(cents(hz, other)) < 6)).map((hz) => ({ ...note, hz }));
  }));
  const found = [];
  for (let s = 0; s + 1 < NAMES.length; s += 1) {
    for (const low of here[s]) {
      for (const high of here[s + 1]) {
        const notes = [low, high].map((note) => ({ ...note, own: 0, odd: 0, first: false, later: 0 }));
        let left = 0;
        for (const p of partials) {
          const n = notes.map((note) => overtone(p, note.hz));
          if (!n[0] && !n[1]) left += p.power / all;
          notes.forEach((note, i) => {
            if (n[i] === 1) note.first = true;
            if (!n[i] || n[1 - i]) return;
            note.own += p.power / all;
            if (n[i] % 2) note.odd += p.power / all;
            if (n[i] === 3 || n[i] === 5) note.later += 1;
          });
        }
        for (const note of notes) note.sure = note.odd >= OWN / 3 && (note.first || note.later > 1);
        if (left <= LEFT && notes.every((note) => note.own >= OWN) && notes.some((note) => note.sure)) found.push({ notes, left });
      }
    }
  }
  found.sort((x, y) => x.left - y.left);
  // A phone can lose the lowest overtones of a low string, and what remains looks like two higher ones. Then that one string
  // explains it better.
  const alone = Math.min(...here.flat().map((note) => partials.reduce((sum, p) => sum + (overtone(p, note.hz) ? 0 : p.power / all), 0)));
  return found.length && alone < found[0].left - ALONE ? [] : found.filter((pair) => pair.left <= found[0].left + RIVAL);
}

// ---- the note an octave above an open string ----
const FADED = 0.35;                    // the odd overtones of a string that the bow has left are less than this part of what they were, the even ones are not
const RISEN = 4;                       // and next to the odd ones, the even ones are this many times as strong as they were

/** How strong the odd and the even overtones of a note at `hz` are. The note an octave higher has only even ones. */
function oddEven(partials, hz) {
  const strong = [0, 0];
  for (const p of partials) {
    const n = overtone(p, hz);
    if (n) strong[n % 2 ? 0 : 1] += p.power;
  }
  return { odd: strong[0], even: strong[1] };
}

/**
 * Listens along. It goes on to the next step when the next note is heard, or when the sound stops after all the strokes.
 * One long stroke for "3 times" is therefore no dead end: just play the next note.
 * The right note counts even when the bow touches the next string as well, as long as that is not much the louder one.
 */
export class Follower {
  constructor(song, a, tuning) {
    this.song = song;
    this.goal = targets(a, tuning);
    this.places = places(song);
    this.loud = 0;                     // how loud the strokes are, whatever the step
    this.go(0);
  }

  /** To a step, by hand. */
  go(step) {
    this.step = Math.max(0, Math.min(this.song.steps.length - 1, step));
    this.finished = false;
    this.before = null;
    this.got = 0;                      // strokes heard of this step
    this.stroke = false;               // one is sounding, and was counted
    this.since = null;
    this.nextSince = null;
    this.movedAt = -Infinity;
    this.wrong = [];
    this.hint = null;
    this.peak = 0;
    this.soundAt = null;
    this.under = null;                 // the open string of this step, bowed: { odd, even }, where the next step is an octave higher
    this.touch = { string: null, looks: 0 };       // a second string in this stroke
    this.also = null;                  // { string, t }: worth a word
  }

  get now() { return this.song.steps[this.step]; }
  get next() { return this.song.steps[this.step + 1] || null; }

  advance(now, sounding) {
    if (!this.next) { this.finished = true; return; }
    const before = pitch(this.goal, this.now);
    const { also, under } = this;
    this.go(this.step + 1);
    this.before = before;
    this.under = under;
    this.also = also;                  // there was no time to read it during the stroke
    this.movedAt = now;
    if (sounding) { this.got = 1; this.stroke = true; this.soundAt = now; }
  }

  /** Is the step after this one an octave higher? */
  leap(step) {
    const [low, high] = [this.song.steps[step], this.song.steps[step + 1]];
    return !!low && !!high && Math.abs(cents(pitch(this.goal, high), 2 * pitch(this.goal, low))) < 10;
  }

  /**
   * An open string rings on when the bow has left it. All the overtones of a note an octave higher are overtones of that string
   * as well, so `hz` stays that of the string. But its odd overtones, which the new note does not have, fade away.
   * -> the number of the step that is really played, or -1
   */
  leapt(hz, partials) {
    const from = this.leap(this.step) ? this.step : this.leap(this.step - 1) ? this.step - 1 : -1;
    if (from < 0 || Math.abs(cents(hz, pitch(this.goal, this.song.steps[from]))) > NEAR) return -1;
    const { odd, even } = oddEven(partials(), hz);
    const { under } = this;
    if (under && odd < under.odd * FADED && even > under.even * FADED && even * under.odd > under.even * odd * RISEN) return from + 1;
    if (from === this.step && (!under || odd > under.odd)) this.under = { odd, even };
    return -1;
  }

  /**
   * One reading of pitch.js, with `tail`: how loud the last moment of it was, and `partials()`: its overtones, when asked for.
   * hint: null, or { kind, string, finger, low }, or { kind: 'two', strings }.
   */
  feed({ hz, clarity, tail, partials }, now) {
    if (this.finished) return;
    if (this.also && now - this.also.t > SAID) this.also = null;
    this.peak = Math.max(this.peak * 0.97, tail);
    this.loud = Math.max(this.loud * 0.99, tail);
    const stopped = tail < 1e-5 || tail < this.peak * 0.3;
    const clear = !stopped && hz && clarity >= CLEAR;
    const leapt = clear && partials ? this.song.steps[this.leapt(hz, partials)] : null;
    const near = (step) => clear && step && (leapt ? step === leapt : Math.abs(cents(hz, pitch(this.goal, step))) <= NEAR);
    const rings = (pitched) => this.before && now - this.movedAt < RINGS && Math.abs(cents(pitched, this.before)) <= NEAR;
    if (stopped) {
      this.stroke = false;
      this.since = null;
      this.nextSince = null;
      this.wrong = [];
      this.touch = { string: null, looks: 0 };
      if (this.got >= this.now.times) this.advance(now, false);
      else if (!this.next && this.got && now - this.soundAt > DONE) this.finished = true;
      return;
    }
    // No single right note: is it one of two strings that sound at once?
    const alone = near(this.now) || (this.got && near(this.next));
    const two = alone || !partials ? [] : pairs(partials(), this.goal, this.places);
    const beside = (step) => {         // -> what the other string could be: nothing when this note is not there, or much the weaker one
      const others = [];
      for (const { notes } of step ? two : []) {
        const i = notes.findIndex((n) => n.sure && same(n, step));
        if (i >= 0 && notes[i].own >= notes[1 - i].own * LOUDER) others.push(notes[1 - i]);
      }
      return others.some((n) => n.sure) ? others.filter((n) => n.sure) : others;
    };
    const others = beside(this.now);
    if (near(this.now) || others.length) {
      const [other] = others;
      if (other && !rings(other.hz) && others.every((n) => n.string === other.string)) {
        this.touch = { string: other.string, looks: this.touch.string === other.string ? this.touch.looks + 1 : 1 };
        if (this.touch.looks >= TOUCHED) this.also = { string: other.string, t: now };
      }
      this.soundAt = now;
      this.hint = null;
      this.wrong = [];
      this.nextSince = null;
      if (this.since === null) this.since = now;
      if (!this.stroke && now - this.since >= HEARD) {
        this.stroke = true;
        this.got = Math.min(this.now.times, this.got + 1);
        if (!this.touch.looks) this.also = null;
        if (!this.next && this.got >= this.now.times) this.finished = true;
      }
      return;
    }
    this.since = null;
    if (this.got && (near(this.next) || beside(this.next).length)) {
      if (this.nextSince === null) this.nextSince = now;
      if (now - this.nextSince >= HEARD) this.advance(now, true);
      if (!this.next && this.got >= this.now.times) this.finished = true;
      return;
    }
    this.nextSince = null;
    const pair = two.find(({ notes }) => notes.every((n) => n.sure));
    if (tail < this.loud * FAINT || (pair ? pair.notes.some((n) => rings(n.hz)) : !clear || rings(hz))) { this.wrong = []; return; }
    this.wrong.push({ hz: pair ? pair.notes[0].hz : hz, t: now });
    const list = this.wrong.filter((w) => now - w.t <= WRONG + 50);
    const all = list.map((w) => w.hz);
    if (now - this.wrong[0].t < WRONG || cents(Math.max(...all), Math.min(...all)) > 40) return;
    this.wrong = list;
    this.hint = pair ? { kind: 'two', strings: pair.notes.map((n) => n.string) } : this.judge(hz);
  }

  judge(hz) {
    const off = cents(hz, pitch(this.goal, this.now));
    if (Math.abs(off) <= 150) return { kind: this.now.finger ? (off < 0 ? 'low' : 'high') : 'tune' };
    for (const string of NAMES) {
      for (const place of this.places) {
        if (Math.abs(cents(hz, pitch(this.goal, { string, ...place }))) <= NEAR) return { kind: 'other', string, ...place };
      }
    }
    return { kind: 'other' };
  }
}
