import test from 'node:test';
import assert from 'node:assert/strict';
import { PitchFinder } from '../pitch.js';
import { targets } from '../reader.js';
import { SONGS, Follower, pitch } from '../songs.js';
import { bow, join, quiet, RATE, SIZE, STEP } from './helpers.mjs';

const goal = targets(440, 'fifths');
const song = (id) => SONGS.find((s) => s.id === id);
const numbers = (s) => s.notes.map((n) => (s.id === 'twinkle' ? n.string : '') + (s.id !== 'twinkle' && n.string === 'A' && !['buns', 'mary'].includes(s.id) ? 4 : n.finger)).join('');

/** Plays a sound to a follower the way the app does. -> what it said at every look. */
function play(follower, sound) {
  const finder = new PitchFinder(SIZE, RATE);
  const seen = [];
  for (let at = SIZE; at <= sound.length; at += STEP) {
    const x = sound.subarray(at - SIZE, at);
    let sum = 0;
    for (let i = SIZE - 2048; i < SIZE; i += 1) sum += x[i] ** 2;
    follower.feed({ ...finder.find(x, 180, 1000), tail: Math.sqrt(sum / 2048) }, (at / RATE) * 1000);
    seen.push({ step: follower.step, got: follower.got, hint: follower.hint, finished: follower.finished });
  }
  return seen;
}
const note = (n, seconds = 0.6, off = 0) => bow(seconds, () => pitch(goal, n) * 2 ** (off / 1200));

test('the tunes are the published ones (finger 4 on D is the open A)', () => {
  // meadowlarkviolin.squarespace.com/violinblog/easiest-violin-songs-ever-free-violin-tab-music
  assert.equal(numbers(song('buns')), '21021000001111210');
  assert.equal(numbers(song('mary')), '2101222111222' + '21012222' + '11210');
  assert.equal(numbers(song('ode')), '223443210012211' + '223443210012100');
  // The page leaves out one "in a"; noobnotes.net/jingle-bells-traditional has it.
  assert.equal(numbers(song('jingle')), '2222222401233333222221121' + '4' + '22222224012' + '333332222' + '44310');
  assert.equal(numbers(song('twinkle')), 'A0A0E0E0E1E1E0A3A3A2A2A1A1A0' + 'E0E0A3A3A2A2A1'.repeat(2) + 'A0A0E0E0E1E1E0A3A3A2A2A1A1A0');
});

test('every line has whole bars of four beats', () => {
  for (const s of SONGS) s.lines.forEach((_, r) => assert.equal(s.notes.filter((n) => n.row === r).reduce((sum, n) => sum + n.beats, 0) % 4, 0, `${s.id} ${r}`));
});

test('the notes are the right ones: finger 1 on A is B, 2 is C sharp, 3 is D', () => {
  const hz = (string, finger) => pitch(goal, { string, finger });
  assert.ok(Math.abs(hz('A', 1) - 493.9) < 0.1 && Math.abs(hz('A', 2) - 554.4) < 0.1 && Math.abs(hz('A', 3) - 587.3) < 0.1);
});

for (const s of SONGS) {
  test(`${s.name}: played with a stop after every note, it is followed to the end`, () => {
    const f = new Follower(s, 440, 'fifths');
    const seen = play(f, join(quiet(0.3), ...s.notes.flatMap((n) => [note(n, 0.5), quiet(0.25)]), quiet(0.5)));
    assert.ok(f.finished);
    assert.ok(seen.every((v) => !v.hint), 'nothing is called wrong');
  });
  test(`${s.name}: played without stops, it is followed too`, () => {
    const f = new Follower(s, 440, 'fifths');
    play(f, join(quiet(0.3), ...s.steps.map((n) => note(n, 0.6)), quiet(2)));
    assert.ok(f.finished);
  });
}

test('it waits for all strokes, and does not run ahead', () => {
  const f = new Follower(song('twinkle'), 440, 'fifths');
  play(f, join(note({ string: 'A', finger: 0 }, 2), quiet(1)));
  assert.deepEqual([f.step, f.got], [0, 1]);
  play(f, join(quiet(0.2), note({ string: 'A', finger: 0 }), quiet(0.5)));
  assert.deepEqual([f.step, f.got], [1, 0]);
});

test('too low, too high, another string, an open string out of tune: each is said', () => {
  const said = (n, off) => { const f = new Follower(song('buns'), 440, 'fifths'); play(f, note(n, 1.2, off)); assert.equal(f.got, 0); return f.hint; };
  assert.equal(said({ string: 'A', finger: 2 }, -60).kind, 'low');
  assert.equal(said({ string: 'A', finger: 2 }, 60).kind, 'high');
  assert.deepEqual(said({ string: 'D', finger: 2 }), { kind: 'other', string: 'D', finger: 2 });
  const f = new Follower(song('twinkle'), 440, 'fifths');
  play(f, note({ string: 'A', finger: 0 }, 1.2, -70));
  assert.equal(f.hint.kind, 'tune');
});

test('hiss and silence move nothing', () => {
  const f = new Follower(song('buns'), 440, 'fifths');
  play(f, join(quiet(1), bow(3, () => 440, { noise: 60, loud: 0.002 }), quiet(1)));
  assert.deepEqual([f.step, f.got, f.hint], [0, 0, null]);
});
