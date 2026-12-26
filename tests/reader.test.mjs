import test from 'node:test';
import assert from 'node:assert/strict';
import { Reader, advice, cents, targets, NAMES } from '../reader.js';
import { bow, join, listen, quiet, random } from './helpers.mjs';

const T = targets(440, 'fifths');
const up = (hz, c) => hz * 2 ** (c / 1200);
const last = (views) => views[views.length - 1];

test('the four strings: pure fifths, or the steps of a piano', () => {
  assert.deepEqual(Object.values(T).map((x) => x.toFixed(2)), ['195.56', '293.33', '440.00', '660.00']);
  assert.deepEqual(Object.values(targets(440, 'piano')).map((x) => x.toFixed(2)), ['196.00', '293.66', '440.00', '659.26']);
  assert.equal(targets(442, 'fifths').E, 663);
  for (const [low, high] of [['G', 'D'], ['D', 'A'], ['A', 'E']]) assert.ok(Math.abs(cents(T[high], T[low]) - 701.955) < 0.001);
});

test('each string is recognised, and the number is right to a fifth of a cent', () => {
  for (const name of NAMES) {
    for (const off of [-180, -35, -8, -2.5, 2.5, 6, 40, 170]) {
      const v = last(listen(bow(1.6, () => up(T[name], off))));
      assert.equal(v.state, 'note');
      assert.equal(v.string, name);
      assert.ok(Math.abs(v.cents - off) < 0.2, `${name} ${off}: ${v.cents}`);
      assert.equal(v.inTune, false);
      assert.equal(advice(v).turn, off < 0 ? 1 : -1);
      assert.match(advice(v).word, off < 0 ? /low/ : /high/);
    }
  }
});

test('in tune needs to last, is said once, and is remembered', () => {
  const views = listen(join(bow(2.5, () => up(T.A, 1)), quiet(3)));
  const when = views.findIndex((v) => v.inTune);
  assert.ok(views[when].now > 800 && views[when].now < 1800, `after ${views[when].now} ms`);
  assert.equal(views.filter((v) => v.justDone).length, 1);
  assert.equal(last(views).state, 'quiet');
  assert.deepEqual(last(views).done, { G: false, D: false, A: true, E: false });
});

test('passing through the right pitch while turning the peg does not count', () => {
  const views = listen(bow(3, (t) => up(T.D, -45 + 30 * t)));
  assert.ok(views.every((v) => !v.inTune));
});

test('a string that slips again loses its tick', () => {
  const reader = new Reader({ a: 440, tuning: 'fifths', only: null });
  assert.equal(last(listen(bow(2, () => T.G), reader)).done.G, true);
  reader.clear();
  assert.equal(last(listen(bow(2, () => up(T.G, -12)), reader)).done.G, false);
});

test('one scratch of the bow changes nothing, and going to the next string is quick', () => {
  const scratch = listen(join(bow(1.2, () => up(T.A, -7)), bow(0.05, () => 700, { noise: 1 }), bow(1.2, () => up(T.A, -7))));
  assert.ok(scratch.filter((v) => v.state === 'note').every((v) => v.string === 'A' && Math.abs(v.cents + 7) < 3));
  const views = listen(join(bow(1.5, () => T.A), bow(1.5, () => up(T.D, 9))));
  const seen = views.find((v) => v.string === 'D');
  assert.ok(seen.now < 1950, `D seen after ${seen.now} ms`);
  assert.ok(Math.abs(last(views).cents - 9) < 0.3);
});

test('a wavering bow: the number is the middle of the note, and the advice is about the bow', () => {
  const v = last(listen(bow(2.4, (t) => up(T.A, 5 + 9 * Math.sin(2 * Math.PI * 1.6 * t)))));
  assert.ok(Math.abs(v.cents - 5) < 6, `${v.cents}`);
  assert.equal(v.steady, false);
  assert.match(advice(v).todo, /bow/);
});

test('far from every string it asks, and a tap on the string settles it', () => {
  const low = up(T.D, -330);                       // a new D string, nearly three semitones low: closer to nothing
  const v = last(listen(bow(2, () => low)));
  assert.equal(v.state, 'which');
  const told = last(listen(bow(2, () => low), new Reader({ a: 440, tuning: 'fifths', only: 'D' })));
  assert.deepEqual([told.state, told.string, Math.round(told.cents)], ['note', 'D', -330]);
  assert.match(advice(told).todo, /Tighten D with the peg/);
});

test('far too high is said loudly, because the string could snap', () => {
  const v = last(listen(bow(2, () => up(T.E, 150))));
  assert.match(advice(v).todo, /Loosen E now.*snap/);
});

test('hiss, silence and a gliding voice give no reading', () => {
  const rnd = random(4);
  const hiss = Float32Array.from({ length: 96000 }, () => (rnd() - 0.5) * 0.1);
  assert.ok(listen(hiss).every((v) => v.state === 'quiet'));
  assert.ok(listen(quiet(2)).every((v) => v.state === 'quiet'));
  const voice = listen(bow(3, (t) => 150 + 60 * Math.sin(2 * Math.PI * 0.9 * t)));
  assert.ok(voice.every((v) => !v.inTune && v.state !== 'which'));
});

test('another A moves all four strings', () => {
  const v = last(listen(bow(2, () => 663), new Reader({ a: 442, tuning: 'fifths', only: null })));
  assert.deepEqual([v.string, v.inTune], ['E', true]);
});
