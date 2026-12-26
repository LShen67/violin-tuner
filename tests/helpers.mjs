// Made-up violin notes and a small bow, for the tests.
import { PitchFinder } from '../pitch.js';
import { Reader } from '../reader.js';

export const RATE = 48000;
export const SIZE = 8192;
export const STEP = 2400;              // a look every 50 ms, as in the app

export function random(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

const PARTIALS = [0.1, 0.9, 0.8, 0.7, 0.5, 0.4, 0.3, 0.2];       // a phone hears little of the lowest one
/** A bowed note. pitch(t) -> Hz at t seconds. noise: hiss next to the note. */
export function bow(seconds, pitch, { noise = 0.05, loud = 0.05, seed = 7, rate = RATE } = {}) {
  const rnd = random(seed);
  const starts = PARTIALS.map(() => rnd() * 2 * Math.PI);
  const out = new Float32Array(Math.round(seconds * rate));
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const hz = pitch(i / rate);
    phase += (2 * Math.PI * hz) / rate;
    let v = 0;
    for (let h = 0; h < PARTIALS.length; h += 1) if (hz * (h + 1) < rate * 0.45) v += PARTIALS[h] * Math.sin(phase * (h + 1) + starts[h]);
    out[i] = loud * (v + noise * 2 * Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd()));
  }
  return out;
}
export const quiet = (seconds, rate = RATE) => new Float32Array(Math.round(seconds * rate));
export function join(...parts) {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Plays a sound to a reader the way the app does. -> every view, with its time in ms. */
export function listen(sound, reader = new Reader({ a: 440, tuning: 'fifths', only: null }), rate = RATE) {
  const finder = new PitchFinder(SIZE, rate);
  const views = [];
  for (let at = SIZE; at <= sound.length; at += STEP) {
    const now = (at / rate) * 1000;
    views.push({ now, ...reader.feed(finder.find(sound.subarray(at - SIZE, at), ...reader.range()), now) });
  }
  return views;
}
