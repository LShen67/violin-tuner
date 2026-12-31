import test from 'node:test';
import assert from 'node:assert/strict';
import { PitchFinder } from '../pitch.js';
import { targets } from '../reader.js';
import { SONGS, Follower, pairs, pitch } from '../songs.js';
import { remark, touched } from '../play.js';
import { bow, join, quiet, random, RATE, SIZE, STEP } from './helpers.mjs';

const goal = targets(440, 'fifths');
const song = (id) => SONGS.find((s) => s.id === id);
const numbers = (s) => s.notes.map((n) => (s.id === 'twinkle' ? n.string : '') + (s.id !== 'twinkle' && n.string === 'A' && !['buns', 'mary'].includes(s.id) ? 4 : n.finger)).join('');

/** What the app reads from a sound, look by look. */
function read(sound) {
  const finder = new PitchFinder(SIZE, RATE);
  const looks = [];
  for (let at = SIZE; at <= sound.length; at += STEP) {
    const x = sound.subarray(at - SIZE, at);
    let sum = 0;
    for (let i = SIZE - 2048; i < SIZE; i += 1) sum += x[i] ** 2;
    let found = null;
    const partials = () => { found = found || finder.partials(x, 170, 4200); return found; };
    looks.push({ reading: { ...finder.find(x, 180, 1000), tail: Math.sqrt(sum / 2048), partials }, now: (at / RATE) * 1000 });
  }
  return looks;
}
/** Plays a sound, or what was read from it, to a follower the way the app does. -> what it said at every look. */
function play(follower, sound) {
  return (Array.isArray(sound) ? sound : read(sound)).map(({ reading, now }) => {
    follower.feed(reading, now);
    return { step: follower.step, got: follower.got, hint: follower.hint, finished: follower.finished, says: remark(follower), off: touched(follower) };
  });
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

test('Happy Birthday: the published notes, on the D and A strings, with low 2 for the C and nowhere else', () => {
  // en.wikipedia.org/wiki/Happy_Birthday_to_You (the score, in G) and noobnotes.net/happy-birthday-traditional. The two short notes are even here, as in versions for beginners.
  const s = song('birthday');
  const letters = ['A', 'A#', 'B', 'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#'];
  const said = s.lines.map((_, r) => s.notes.filter((x) => x.row === r).map((x) => letters[(Math.round(12 * Math.log2(pitch(goal, x) / 440)) + 24) % 12]).join(' '));
  assert.deepEqual(said, ['D D E D G F#', 'D D E D A G', 'D D D B G F# E', 'C C B G A G']);
  assert.ok(Math.abs(1200 * Math.log2(pitch(goal, s.notes[14]) / pitch(goal, s.notes[12])) - 1200) < 3, 'the high D is an octave above the open string');
  assert.deepEqual(s.notes.filter((x) => x.low).map((x) => x.string + x.finger + x.word), ['A2Hap', 'A2py']);
  assert.ok(SONGS.filter((x) => x !== s).every((x) => x.notes.every((y) => !y.low)));
});

test('every line has whole bars', () => {
  for (const s of SONGS) s.lines.forEach((_, r) => assert.equal(s.notes.filter((n) => n.row === r).reduce((sum, n) => sum + n.beats, 0) % (s.bar || 4), 0, `${s.id} ${r}`));
});

test('the notes are the right ones: finger 1 on A is B, 2 is C sharp, 3 is D', () => {
  const hz = (string, finger) => pitch(goal, { string, finger });
  assert.ok(Math.abs(hz('A', 1) - 493.9) < 0.1 && Math.abs(hz('A', 2) - 554.4) < 0.1 && Math.abs(hz('A', 3) - 587.3) < 0.1);
  assert.ok(Math.abs(pitch(goal, { string: 'A', finger: 2, low: true }) - 523.3) < 0.1, 'low 2 on A is C');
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
  assert.deepEqual(said({ string: 'D', finger: 2 }), { kind: 'other', string: 'D', finger: 2, low: false });
  const f = new Follower(song('twinkle'), 440, 'fifths');
  play(f, note({ string: 'A', finger: 0 }, 1.2, -70));
  assert.equal(f.hint.kind, 'tune');
});

test('hiss and silence move nothing', () => {
  const f = new Follower(song('buns'), 440, 'fifths');
  play(f, join(quiet(1), bow(3, () => 440, { noise: 60, loud: 0.002 }), quiet(1)));
  assert.deepEqual([f.step, f.got, f.hint], [0, 0, null]);
});

// ---- the bow on two strings ----
const n = (name) => ({ string: name[0], finger: Number(name[1]) });
/** Two notes at once, the second one `loud` times as loud. */
const both = (one, other, loud = 0.6, seconds = 1.2) => {
  const second = bow(seconds, () => pitch(goal, n(other)), { seed: 23 });
  return bow(seconds, () => pitch(goal, n(one))).map((v, i) => v + loud * second[i]);
};
/** A song of one note, and then another one that is never played here. */
const only = (name, then = 'G3') => new Follower({ notes: [], steps: [{ ...n(name), first: 0, times: 1 }, { ...n(then), first: 1, times: 1 }] }, 440, 'fifths');
const OCTAVES = ['D0A3', 'A3D0', 'D3G0'];           // these two share every overtone: nobody can tell

test('the right note counts when the bow touches the next string as well, and it is said which one', () => {
  for (const name of ['D0', 'D1', 'D2', 'D3', 'A0', 'A1', 'A2', 'A3', 'E0', 'E1']) {
    const at = 'GDAE'.indexOf(name[0]);
    for (const next of ['GDAE'[at - 1], 'GDAE'[at + 1]].filter(Boolean)) {
      if (OCTAVES.includes(name + next + '0')) continue;
      for (const loud of [0.5, 1]) {
        const f = only(name);
        const seen = play(f, join(quiet(0.3), both(name, next + '0', loud), quiet(0.5)));
        const what = `${name} with ${next} at ${loud}`;
        assert.equal(f.step, 1, `${what} counts`);
        assert.ok(seen.every((v) => !v.hint), `${what}: nothing is called wrong`);
        // Where a light touch did not get in the way, nothing has to be said.
        const said = seen.filter((v) => /also touched/.test(v.says));
        assert.ok(said.every((v) => v.says === `Good! But the bow also touched the ${next} string.` && v.off.join() === next), what);
        if (loud === 1) assert.ok(said.length > 10, `${what} is mentioned`);
      }
    }
  }
});

test('mostly on the wrong string, or on two wrong ones: that does not count, and both are named', () => {
  for (const [wanted, one, other, names] of [['A2', 'E0', 'A2', 'A and E'], ['A2', 'A0', 'D0', 'D and A'], ['E0', 'A0', 'D0', 'D and A'], ['D1', 'D0', 'A0', 'D and A']]) {
    const f = only(wanted);
    const seen = play(f, join(quiet(0.3), both(one, other, 0.4), quiet(0.5)));
    assert.deepEqual([f.step, f.got], [0, 0], `${wanted} wanted`);
    assert.equal(seen.at(-1).says, `Two strings at once: ${names}. Bow only the ${wanted[0]} string.`);
    assert.ok(!seen.at(-1).off.includes(wanted[0]));
  }
});

test('a note that is not there is never found in the sound of two others', () => {
  const all = ['D0', 'D1', 'D2', 'D3', 'A0', 'A1', 'A2', 'A3', 'E0', 'E1'];
  for (const [one, other] of [['A0', 'E0'], ['D0', 'A0'], ['E1', 'A0'], ['A1', 'E0'], ['D2', 'A0'], ['A2', 'D0'], ['D0', 'G0'], ['A3', 'E0']]) {
    const sound = read(join(quiet(0.3), both(one, other, 0.8), quiet(0.5)));
    for (const wanted of all.filter((x) => x !== one && x !== other)) {
      const f = only(wanted);
      play(f, sound);
      assert.deepEqual([f.step, f.got], [0, 0], `${wanted} in ${one} and ${other}`);
    }
  }
});

test('one string alone is never two, not even a low one on a phone that loses the bass', () => {
  for (const string of 'GDAE') for (const finger of [0, 1, 2, 3]) for (const strong of [[0.1, 0.9, 0.8, 0.7, 0.5, 0.4, 0.3, 0.2], [0, 0.3, 0.8, 0.7, 0.5, 0.4, 0.3, 0.2]]) {
    const rnd = random(5);
    const starts = strong.map(() => rnd() * 6.283);
    const x = Float32Array.from({ length: SIZE }, (_, i) => strong.reduce((v, a, h) => v + a * Math.sin((2 * Math.PI * pitch(goal, { string, finger }) * (h + 1) * i) / RATE + starts[h]), 0));
    const found = pairs(new PitchFinder(SIZE, RATE).partials(x, 170, 4200), goal).filter(({ notes }) => notes.every((v) => v.sure));
    assert.deepEqual(found, [], `${string}${finger}`);
  }
});

test('the open string that still rings from the note before was not touched', () => {
  const f = new Follower({ notes: [], steps: [{ ...n('E0'), first: 0, times: 1 }, { ...n('A2'), first: 1, times: 1 }, { ...n('G3'), first: 2, times: 1 }] }, 440, 'fifths');
  const seen = play(f, join(quiet(0.3), bow(0.8, () => pitch(goal, n('E0'))), quiet(0.2), both('A2', 'E0', 0.6, 0.9), quiet(0.4)));
  assert.equal(f.step, 2);
  assert.ok(seen.every((v) => !/also/.test(v.says) && !v.hint));
});

test('the word about the other string stays long enough to read, and a clean stroke clears it', () => {
  const late = only('A1', 'D2');
  const stays = play(late, join(quiet(0.3), both('A1', 'E0'), quiet(6))).filter((v) => v.step === 1 && /But the bow/.test(v.says)).length * 50;
  assert.ok(stays > 3000 && stays < 4500, `${stays} ms after the stroke`);
  const f = only('A1', 'A2');
  const seen = play(f, join(quiet(0.3), both('A1', 'E0'), quiet(0.4), bow(0.8, () => pitch(goal, n('A2')))));
  assert.deepEqual([seen.at(-1).says, f.also], ['Good!', null]);
});

test('Twinkle with a second string under many of the notes: followed to the end', () => {
  const f = new Follower(song('twinkle'), 440, 'fifths');
  const second = { A0: 'E0', E0: 'A0', E1: 'A0', A2: 'D0', A1: 'E0' };
  play(f, join(quiet(0.3), ...f.song.notes.flatMap((x, i) => {
    const name = x.string + x.finger;
    return [i % 2 && second[name] ? both(name, second[name], 0.7, 0.7) : note(x, 0.7), quiet(0.3)];
  }), quiet(0.5)));
  assert.ok(f.finished);
});

// ---- low 2, and strings that ring on ----
const low2 = { string: 'A', finger: 2, low: true };
const lowOnly = () => new Follower({ notes: [], steps: [{ ...low2, first: 0, times: 1 }, { ...n('G3'), first: 1, times: 1 }] }, 440, 'fifths');

test('low 2: the usual finger 2 is too high and finger 1 too low, and both are said', () => {
  const said = (note_) => { const f = lowOnly(); play(f, bow(1.2, () => pitch(goal, note_))); assert.equal(f.got, 0); return remark(f); };
  assert.match(said(n('A2')), /^A little too high. Slide the finger towards the scroll/);
  assert.match(said(n('A1')), /^A little too low. Slide the finger towards the bridge/);
  const f = new Follower(song('birthday'), 440, 'fifths');
  play(f, bow(1.2, () => pitch(goal, low2)));
  assert.equal(remark(f), 'That was the A string, low finger 2. Try again.');
});

test('low 2 counts when the bow touches the next string as well', () => {
  for (const next of ['D0', 'E0']) {
    const f = lowOnly();
    const second = bow(1.2, () => pitch(goal, n(next)), { seed: 23 });
    const seen = play(f, join(quiet(0.3), bow(1.2, () => pitch(goal, low2)).map((v, i) => v + 0.8 * second[i]), quiet(0.5)));
    assert.equal(f.step, 1);
    assert.ok(seen.some((v) => v.says === `Good! But the bow also touched the ${next[0]} string.`));
  }
});

/** An open string bowed for `seconds`, that then rings on: down to a third in half a second, as a real D string does. */
const ringing = (string, seconds, after) => bow(seconds + after, () => goal[string]).map((v, i) => v * Math.min(1, Math.exp((seconds - i / RATE) / 0.5)));
/** Sounds on top of each other: [[seconds from the start, sound]]. */
const mix = (parts) => {
  const out = new Float32Array(Math.round(Math.max(...parts.map(([at, x]) => at * RATE + x.length))) + 1);
  for (const [at, x] of parts) x.forEach((v, i) => { out[Math.round(at * RATE) + i] += v; });
  return out;
};
const high = song('birthday').steps.findIndex((s) => s.string === 'A' && s.finger === 3);

test('"Hap-py birth": finger 3 on A is heard while the open D, an octave lower, still rings', () => {
  for (const gap of [0.1, 0.3, 0.5]) {
    const f = new Follower(song('birthday'), 440, 'fifths');
    f.go(high - 1);
    const seen = play(f, mix([[0.3, bow(0.6, () => goal.D)], [1.1, ringing('D', 0.6, 2)], [1.7 + gap, bow(0.9, () => pitch(goal, n('A3')), { seed: 23 })], [4.5, quiet(0.5)]]));
    assert.ok(f.step > high, `${gap} s after the stroke on D`);
    assert.ok(seen.every((v) => !v.hint));
  }
});

test('the open D alone, softer the second time, is not taken for finger 3 an octave higher', () => {
  for (const loud of [1, 0.5, 0.25]) {
    const f = new Follower(song('birthday'), 440, 'fifths');
    f.go(high - 1);
    const seen = play(f, join(quiet(0.3), bow(0.7, () => goal.D), quiet(0.6), bow(0.9, () => goal.D, { loud: 0.05 * loud, seed: 23 }), quiet(0.3)));
    assert.ok(seen.every((v) => v.step < high || v.got === 0), `${loud} as loud`);
  }
});

test('a string that still rings faintly after a stop is not called a wrong note', () => {
  const f = new Follower({ notes: [], steps: [{ ...n('A2'), first: 0, times: 1 }, { ...n('A1'), first: 1, times: 1 }] }, 440, 'fifths');
  const faint = bow(3, () => goal.D, { loud: 0.004 });
  const seen = play(f, mix([[0.3, bow(0.8, () => pitch(goal, n('A2')))], [0.3, faint]]));
  assert.equal(f.step, 1);
  assert.ok(seen.every((v) => !v.hint));
  play(f, bow(1.2, () => goal.D));     // but a real stroke on it is
  assert.equal(remark(f), 'That was the D string, no finger. Try again.');
});
