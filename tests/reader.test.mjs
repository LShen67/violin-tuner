import test from 'node:test';
import assert from 'node:assert/strict';
import { Reader, guide, verdict, cents, targets, NAMES } from '../reader.js';
import { bow, join, listen, quiet, random, RATE } from './helpers.mjs';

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
      assert.equal(guide(v).turn, off < 0 ? 1 : -1);
      assert.match(verdict(v), off < 0 ? /low/ : /high/);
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
  assert.equal(guide(v).tool, 'bow');
  assert.match(guide(v).what, /Bow more lightly/);
});

test('far from every string it asks, and a tap on the string settles it', () => {
  const low = up(T.D, -330);                       // a new D string, nearly three semitones low: closer to nothing
  const v = last(listen(bow(2, () => low)));
  assert.equal(v.state, 'which');
  const told = last(listen(bow(2, () => low), new Reader({ a: 440, tuning: 'fifths', only: 'D' })));
  assert.deepEqual([told.state, told.string, Math.round(told.cents)], ['note', 'D', -330]);
  assert.equal(guide(v).what, 'Tap the string you are playing');
  assert.equal(guide(told).what, 'Turn the D peg up');
});

test('far too high is said loudly, because the string could snap', () => {
  const v = last(listen(bow(2, () => up(T.E, 150))));
  assert.deepEqual([guide(v).tool, guide(v).turn], ['peg', -1]);
  assert.match(guide(v).what, /Loosen E first.*snap/);
  assert.doesNotMatch(guide(v).how, /up/);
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

// ---- what to do with your hands ----
const note = (string, off, more) => ({ state: 'note', string, cents: off, steady: true, inTune: false, done: { G: false, D: false, A: false, E: false }, ...more });

test('a little out: the fine tuner, right to go up and left to come down', () => {
  for (const s of NAMES) {
    const low = guide(note(s, -15));
    const high = guide(note(s, 15));
    assert.deepEqual([low.tool, low.turn, low.what], ['tuner', 1, `Turn the ${s} fine tuner right`]);
    assert.deepEqual([high.tool, high.turn, high.what], ['tuner', -1, `Turn the ${s} fine tuner left`]);
    assert.match(low.how, /, clockwise/);
    assert.match(high.how, /, anticlockwise/);
  }
  assert.match(guide(note('A', -40)).how, /full turn/);
  assert.match(guide(note('A', -4)).how, /touch/);
});

test('far out: the peg, up to the scroll to tighten and down from it to loosen', () => {
  for (const s of NAMES) {
    assert.deepEqual([guide(note(s, -80)).tool, guide(note(s, -80)).turn, guide(note(s, 80)).turn], ['peg', 1, -1]);
    assert.match(guide(note(s, -80)).what, /peg up$/);
    assert.match(guide(note(s, -80)).how, /^Towards the scroll/);
    assert.match(guide(note(s, 80)).what, /peg down$/);
    assert.match(guide(note(s, 80)).how, /^Away from the scroll/);
  }
  assert.match(guide(note('E', -80)).how, /snaps easily/);
});

test('with a fine tuner on E only, the other strings use the peg even for a little', () => {
  for (const s of ['G', 'D', 'A']) assert.equal(guide(note(s, -15), 'e').tool, 'peg');
  assert.equal(guide(note('E', -15), 'e').tool, 'tuner');
});

test('the words and the picture never disagree about the direction', () => {
  for (const tuners of ['all', 'e']) {
    for (const s of NAMES) {
      for (let c = -300; c <= 300; c += 7) {
        const g = guide(note(s, c), tuners);
        if (Math.abs(c) <= 2) continue;
        assert.equal(g.turn, c < 0 ? 1 : -1, `${s} ${c}`);
        const text = `${g.what} ${g.how}`;
        assert.doesNotMatch(text, c < 0 ? /\bleft\b|anticlockwise|down|Loosen|Away/ : /\bright\b|, clockwise|peg up|Towards/, `${s} ${c}: ${text}`);
      }
    }
  }
});

test('the advice stays while the bow is down and the hands are busy, and goes with the next note', () => {
  const reader = new Reader({ a: 440, tuning: 'fifths', only: null });
  const views = listen(join(bow(1.5, () => up(T.A, -30)), quiet(20), bow(1.5, () => up(T.A, -6))), reader);
  const pause = views.filter((v) => v.now > 4000 && v.now < 21000);
  assert.ok(pause.length > 100 && pause.every((v) => v.fading && guide(v).what === 'Turn the A fine tuner right' && Math.abs(v.cents + 30) < 0.3));
  assert.ok(Math.abs(last(views).cents + 6) < 0.3 && !last(views).fading);
});

test('it says what comes next: A, D, G, E, and A once more', () => {
  const done = (...list) => Object.fromEntries(NAMES.map((n) => [n, list.includes(n)]));
  const rest = (d) => guide({ state: 'quiet', string: null, done: d }).what;
  assert.deepEqual([rest(done()), rest(done('A')), rest(done('A', 'D')), rest(done('A', 'D', 'G')), rest(done(...NAMES))],
    ['Play the open A string', 'Now play D', 'Now play G', 'Now play E', 'Play A once more']);
  assert.equal(guide(note('A', 0.4, { inTune: true, done: done('A') })).how, 'Next, play D.');
});

// ---- faults that were found once, and must not come back ----
test('A was chosen but D is played: it asks, and never says to tighten A', () => {
  for (const [chosen, played] of [['A', 'D'], ['D', 'G'], ['E', 'A'], ['D', 'A'], ['G', 'D']]) {
    const views = listen(bow(2, () => up(T[played], 7)), new Reader({ a: 440, tuning: 'fifths', only: chosen }));
    assert.ok(views.every((v) => v.state !== 'note'), `${chosen} chosen, ${played} played`);
    const g = guide(last(views));
    assert.deepEqual([last(views).like, g.turn, g.what], [played, 0, `Is that the ${played} string?`]);
  }
});

test('when the chosen string is in tune, the tuner goes back to finding strings by itself', () => {
  const reader = new Reader({ a: 440, tuning: 'fifths', only: 'A' });
  assert.equal(last(listen(bow(2, () => T.A), reader)).inTune, true);
  assert.equal(reader.only, null);
  const next = listen(join(quiet(0.4), bow(1.5, () => up(T.D, -9))), new Reader({ a: 440, tuning: 'fifths', only: reader.only }));
  assert.equal(last(next).string, 'D');
});

test('a string is not in tune because the one before it was', () => {
  for (const pause of [0.1, 0.3, 0.8, 1.2, 1.4, 1.55, 1.7]) {
    const views = listen(join(bow(2, () => T.A), quiet(pause), bow(1.2, () => up(T.D, 3))));
    assert.ok(views.every((v) => !(v.string === 'D' && v.inTune)), `after ${pause} s`);
    assert.equal(last(views).done.D, false);
  }
});

test('silence after a short stroke does not count as holding it', () => {
  const views = listen(join(bow(0.55, () => T.A), quiet(5)));
  assert.equal(last(views).done.A, false);
});

test('"which string?" stays until it is answered, and older advice does not come back', () => {
  const v = last(listen(join(bow(1.2, () => up(T.A, -20)), quiet(1.5), bow(1.5, () => up(T.D, -330)), quiet(8))));
  assert.deepEqual([v.state, v.fading], ['which', true]);
});

test('talking while the hands are busy does not wipe the advice', () => {
  const rnd = random(11);
  const words = [];
  for (let i = 0; i < 30; i += 1) {
    // a syllable: a fifth to a third of a second, sliding by a tone or more
    const from = 170 + 130 * rnd();
    const slide = (rnd() < 0.5 ? -1 : 1) * (60 + 200 * rnd());
    words.push(bow(0.2 + 0.14 * rnd(), (t) => from + slide * t, { seed: i + 1, loud: 0.03 }), quiet(0.06 + 0.1 * rnd()));
  }
  const views = listen(join(bow(1.3, () => up(T.A, -20)), quiet(1), ...words)).filter((v) => v.now > 2500);
  assert.ok(views.length > 100);
  assert.ok(views.every((v) => v.string === 'A' && v.fading && Math.abs(v.cents + 20) < 0.5));
});

test('a chosen string and another one played: never advice that would snap a good string', () => {
  for (const only of NAMES) for (const played of NAMES) for (const off of [-30, 0, 30]) {
    if (only === played) continue;
    const v = last(listen(bow(1.2, () => up(T[played], off)), new Reader({ a: 440, tuning: 'fifths', only })));
    const right = !(v.state === 'note' && v.string === only);
    assert.ok(right, `${only} chosen, ${played} ${off} played: ${v.state} ${v.string} ${v.cents}`);
  }
});

test('A and E bowed together are not a G that is much too high', () => {
  const a = bow(1.6, () => T.A), e = bow(1.6, () => T.E, { seed: 11 });
  const v = last(listen(a.map((x, i) => x + 0.6 * e[i])));
  assert.ok(v.state !== 'note' || v.string !== 'G', `${v.state} ${v.string} ${v.cents}`);
});

test('the centimetres in the help are where the songs expect the fingers', async () => {
  const { readFileSync } = await import('node:fs');
  const said = /finger 1 goes about ([\d.]+) cm from it, finger 2 about ([\d.]+) cm and finger 3 about ([\d.]+) cm/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'));
  for (const length of [26, 26.7]) [2, 4, 5].forEach((steps, i) => {
    const off = 1200 * Math.log2(length / (length - Number(said[i + 1]))) - steps * 100;
    assert.ok(Math.abs(off) < 40, `finger ${i + 1} on ${length} cm: ${off.toFixed(0)} cents`);
  });
  const [, small, full] = /about ([\d.]+) cm from the ridge on a 1\/4 violin and ([\d.]+) cm on a full-size one/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'));
  for (const [length, at] of [[26, small], [32.8, full]]) assert.ok(Math.abs(1200 * Math.log2(length / (length - Number(at))) - 300) < 25, `low 2 on ${length} cm`);
});

test('a phone that loses the bass: the string that was chosen is not read an octave too high', () => {
  for (const only of ['G', 'D', 'A']) for (const off of [-300, -150, -30, 0, 30, 100]) {
    const strong = [0.2, 1, 0.1, 0.5, 0.1, 0.3, 0.05, 0.2];
    const rnd = random(5), starts = strong.map(() => rnd() * 6.283), hz = up(T[only], off);
    const x = Float32Array.from({ length: 1.4 * RATE }, (_, i) => strong.reduce((v, a, h) => v + 0.05 * a * Math.sin((2 * Math.PI * hz * (h + 1) * i) / RATE + starts[h]), 0));
    const heard = listen(x, new Reader({ a: 440, tuning: 'fifths', only })).filter((v) => v.state === 'note');
    assert.ok(heard.length && heard.every((v) => v.string !== only || Math.abs(v.cents - off) < 5), `${only} ${off}`);
    assert.ok(heard.every((v) => v.string === only), `${only} ${off}: ${heard.map((v) => v.string).join('')}`);
  }
});
