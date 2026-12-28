import test from 'node:test';
import assert from 'node:assert/strict';
import { PitchFinder } from '../pitch.js';
import { cents, targets } from '../reader.js';
import { bow, random, SIZE } from './helpers.mjs';

const strings = Object.values(targets(440, 'fifths'));

test('a clean note is found to a hundredth of a cent, whatever the device\'s sample rate', () => {
  const rnd = random(3);
  for (const rate of [16000, 22050, 44100, 48000, 96000]) {        // 16000: a Bluetooth headset
    const finder = new PitchFinder(SIZE, rate);
    for (const base of strings) {
      for (let i = 0; i < 6; i += 1) {
        const hz = base * 2 ** ((rnd() * 200 - 100) / 1200);
        const r = finder.find(bow(SIZE / rate, () => hz, { noise: 0, seed: i + 1, rate }), 130, 1000);
        assert.ok(Math.abs(cents(r.hz, hz)) < 0.01, `${hz} at ${rate}: ${r.hz}`);
        assert.ok(r.clarity > (rate < 44100 ? 0.93 : 0.99), `${rate}: ${r.clarity}`);
      }
    }
  }
});

test('with hiss around it, a note is still found to a quarter of a cent', () => {
  const rnd = random(5);
  const finder = new PitchFinder(SIZE, 48000);
  for (const base of strings) {
    for (let i = 0; i < 12; i += 1) {
      const hz = base * 2 ** ((rnd() * 200 - 100) / 1200);
      const r = finder.find(bow(SIZE / 48000, () => hz, { noise: 0.2, seed: i + 1 }), 130, 1000);
      assert.ok(Math.abs(cents(r.hz, hz)) < 0.25, `${hz}: off by ${cents(r.hz, hz)}`);
    }
  }
});

test('two notes at once: every overtone is found, to two cents', () => {
  const finder = new PitchFinder(8192, 48000);
  const x = Float32Array.from({ length: 8192 }, (_, i) => [1, 2, 3, 4].reduce((v, h) => v + Math.sin((2 * Math.PI * 440 * h * i) / 48000) / h + Math.sin((2 * Math.PI * 293.33 * h * i) / 48000 + h) / h, 0));
  const found = finder.partials(x, 170, 4200).map((p) => p.hz).sort((a, b) => a - b);
  const there = [293.33, 440, 586.66, 879.99, 1173.32, 1320, 1760];           // the third of D and the second of A are one
  assert.equal(found.length, there.length);
  there.forEach((hz, i) => assert.ok(Math.abs(1200 * Math.log2(found[i] / hz)) < 2, `${found[i]} for ${hz}`));
});

test('silence and hiss are not notes', () => {
  const finder = new PitchFinder(SIZE, 48000);
  assert.equal(finder.find(new Float32Array(SIZE), 130, 1000).hz, null);
  assert.equal(finder.find(new Float32Array(SIZE).fill(0.3), 130, 1000).hz, null, 'nor is a microphone that sits off zero');
  const rnd = random(9);
  for (let n = 0; n < 40; n += 1) {
    const r = finder.find(Float32Array.from({ length: SIZE }, () => rnd() - 0.5), 130, 1000);
    assert.ok(r.clarity < 0.5, `hiss looked like a note: ${r.clarity}`);
  }
});
