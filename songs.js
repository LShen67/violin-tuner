// Violin tuner: the easy songs, and following someone who plays one. No page and no clock of its own, like reader.js.

import { cents, targets, NAMES } from './reader.js';

/** How far above the open string each finger is, in cents: the first pattern everyone learns, with the 2nd finger high. */
export const FINGERS = [0, 200, 400, 500];
export const FINGER_NAMES = ['', 'index', 'middle', 'ring'];

// One line of the screen each. A2 is the A string with finger 2; 0 is no finger. *2 is two beats long. Then the word sung.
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
];

function read(song) {
  const notes = [];
  song.lines.forEach((line, row) => {
    for (const part of line.split(', ')) {
      const [, string, finger, beats, word] = /^([GDAE])([0-3])(?:\*([\d.]+))?(?: (.+))?$/.exec(part);
      notes.push({ string, finger: Number(finger), beats: Number(beats || 1), word: word || '', row });
    }
  });
  // The same note several times over is one thing to do: "play it 3 times".
  const steps = [];
  notes.forEach((n, i) => {
    const last = steps[steps.length - 1];
    if (last && last.string === n.string && last.finger === n.finger) last.times += 1;
    else steps.push({ string: n.string, finger: n.finger, first: i, times: 1 });
  });
  return { ...song, notes, steps };
}
export const SONGS = LIST.map(read);

export const pitch = (goal, { string, finger }) => goal[string] * 2 ** (FINGERS[finger] / 1200);

const NEAR = 40;                       // cents: right enough for a beginner, and still not the note next door
const HEARD = 200;                     // ms a right note must sound to count
const WRONG = 450;                     // ms a wrong note must sound before anything is said about it
const RINGS = 1500;                    // ms the note before may ring on
const DONE = 1200;                     // ms of silence that end the song, when its last notes were played in one stroke
const CLEAR = 0.85;

/**
 * Listens along. It goes on to the next step when the next note is heard, or when the sound stops after all the strokes.
 * One long stroke for "3 times" is therefore no dead end: just play the next note.
 */
export class Follower {
  constructor(song, a, tuning) {
    this.song = song;
    this.goal = targets(a, tuning);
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
  }

  get now() { return this.song.steps[this.step]; }
  get next() { return this.song.steps[this.step + 1] || null; }

  advance(now, sounding) {
    if (!this.next) { this.finished = true; return; }
    const before = pitch(this.goal, this.now);
    this.go(this.step + 1);
    this.before = before;
    this.movedAt = now;
    if (sounding) { this.got = 1; this.stroke = true; this.soundAt = now; }
  }

  /** One reading of pitch.js, with `tail`: how loud the last moment of it was. hint: null, or { kind, string, finger }. */
  feed({ hz, clarity, tail }, now) {
    if (this.finished) return;
    this.peak = Math.max(this.peak * 0.97, tail);
    const stopped = tail < 1e-5 || tail < this.peak * 0.3;
    const clear = !stopped && hz && clarity >= CLEAR;
    const near = (step) => clear && step && Math.abs(cents(hz, pitch(this.goal, step))) <= NEAR;
    if (stopped) {
      this.stroke = false;
      this.since = null;
      this.nextSince = null;
      this.wrong = [];
      if (this.got >= this.now.times) this.advance(now, false);
      else if (!this.next && this.got && now - this.soundAt > DONE) this.finished = true;
      return;
    }
    if (near(this.now)) {
      this.soundAt = now;
      this.hint = null;
      this.wrong = [];
      this.nextSince = null;
      if (this.since === null) this.since = now;
      if (!this.stroke && now - this.since >= HEARD) {
        this.stroke = true;
        this.got = Math.min(this.now.times, this.got + 1);
        if (!this.next && this.got >= this.now.times) this.finished = true;
      }
      return;
    }
    this.since = null;
    if (this.got && near(this.next)) {
      if (this.nextSince === null) this.nextSince = now;
      if (now - this.nextSince >= HEARD) this.advance(now, true);
      if (!this.next && this.got >= this.now.times) this.finished = true;
      return;
    }
    this.nextSince = null;
    if (!clear || (this.before && now - this.movedAt < RINGS && Math.abs(cents(hz, this.before)) <= NEAR)) { this.wrong = []; return; }
    this.wrong.push({ hz, t: now });
    const list = this.wrong.filter((w) => now - w.t <= WRONG + 50);
    const all = list.map((w) => w.hz);
    if (now - this.wrong[0].t < WRONG || cents(Math.max(...all), Math.min(...all)) > 40) return;
    this.wrong = list;
    this.hint = this.judge(hz);
  }

  judge(hz) {
    const off = cents(hz, pitch(this.goal, this.now));
    if (Math.abs(off) <= 150) return { kind: this.now.finger ? (off < 0 ? 'low' : 'high') : 'tune' };
    for (const string of NAMES) {
      for (let finger = 0; finger < FINGERS.length; finger += 1) {
        if (Math.abs(cents(hz, pitch(this.goal, { string, finger }))) <= NEAR) return { kind: 'other', string, finger };
      }
    }
    return { kind: 'other' };
  }
}
