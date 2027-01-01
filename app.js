// Violin tuner: the page. Microphone in, bead out. The listening is in pitch.js and the judging in reader.js.

import { PitchFinder } from './pitch.js';
import { Reader, verdict, guide, targets, NAMES } from './reader.js';
import { picture } from './pictures.js';
import { songsPage } from './play.js';

const LOOK = 8192;                     // samples behind each look: about a sixth of a second
const TAIL = 2048;
const EVERY = 50;                      // ms between looks
const SAVED = 'violin-tuner';
const A_LOW = 415;
const A_HIGH = 446;
const $ = (id) => document.getElementById(id);

// ---- what is remembered on this device ----
const settings = { a: 440, tuning: 'fifths', tuners: 'all' };
try {
  const kept = JSON.parse(localStorage.getItem(SAVED)) || {};
  if (kept.a >= A_LOW && kept.a <= A_HIGH) settings.a = Math.round(kept.a);
  if (kept.tuning === 'piano') settings.tuning = 'piano';
  if (kept.tuners === 'e') settings.tuners = 'e';
} catch (err) { /* the usual settings, then */ }
const keep = () => { try { localStorage.setItem(SAVED, JSON.stringify(settings)); } catch (err) { /* only a convenience */ } };

const reader = new Reader({ ...settings, only: null });
let view = reader.view('quiet');
let running = false;
let tab = 'tuner';                     // or 'songs'
let problem = null;                    // [what to do, more about it]

// ---- the picture: the front of a violin, drawn to fit ----
const NS = 'http://www.w3.org/2000/svg';
const svg = $('violin');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let shape = null;
const parts = {};

function el(name, attrs, parent) {
  const node = document.createElementNS(NS, name);
  for (const k in attrs) node.setAttribute(k, attrs[k]);
  if (parent) parent.append(node);
  return node;
}

/** Where a number of cents sits: near the line the scale is wide open, further out it closes up. */
const REACH = 50;
const height = (c) => {
  const v = Math.max(-REACH, Math.min(REACH, c));
  return shape.line - (shape.room * Math.asinh(v / 5)) / Math.asinh(REACH / 5);
};
/** Strings lean apart a little towards the bridge, as they do on the violin. */
const across = (i, y) => shape.mid + (i - 1.5) * (shape.gap + (shape.gap * 0.32 * (y - shape.line)) / shape.h);

function draw() {
  const { width: w, height: h } = svg.getBoundingClientRect();
  if (!w || !h) return;
  const gap = Math.min(w * 0.125, h * 0.13, 58);
  shape = { w, h, mid: w / 2, gap, line: h * 0.5, room: h * 0.5 - 26 };
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.replaceChildren();
  const defs = el('defs', {}, svg);
  const grad = (id, stops, dir) => {
    const g = el('linearGradient', { id, x1: 0, y1: 0, x2: dir ? 0 : 1, y2: dir ? 1 : 0 }, defs);
    for (const [o, c] of stops) el('stop', { offset: o, 'stop-color': c }, g);
  };
  grad('wood', [[0, '#8a3211'], [0.28, '#b9521f'], [0.5, '#c9632a'], [0.72, '#b9521f'], [1, '#8a3211']]);
  grad('board', [[0, '#120b09'], [0.18, '#3a2721'], [0.5, '#241713'], [0.82, '#3a2721'], [1, '#120b09']]);
  el('rect', { width: w, height: h, fill: 'url(#wood)' }, svg);
  // the grain of the wood
  for (let x = 6, i = 0; x < w; x += 9 + (i * 7) % 6, i += 1) el('path', { d: `M${x} 0V${h}`, stroke: '#6f230d', 'stroke-opacity': 0.1 + ((i * 5) % 4) * 0.03, 'stroke-width': 1 }, svg);

  const half = gap * 2.15;
  // f-holes, one each side, as far as there is room for them
  const fy = h * 0.5;
  const room = w / 2 - half * 1.16 - 40;                    // beside the board and its scale
  const fs = Math.min(h / 330, Math.max(0.7, room / 64), 1.7);
  const fx = half * 1.16 + 42 + 32 * fs;
  const F = 'M16 -128C-2 -134 -14 -118 -6 -104C2 -94 14 -100 13 -110C24 -88 -2 -40 -8 -8C-15 34 -30 66 -18 100C-12 118 8 132 20 118C28 106 16 92 6 99C2 102 2 108 4 112C-10 96 6 50 12 14C18 -26 36 -62 30 -98C28 -114 24 -124 16 -128Z';
  for (const side of [-1, 1]) {
    const g = el('g', { transform: `translate(${w / 2 + side * fx} ${fy}) scale(${-side * fs} ${fs})` }, svg);
    el('path', { d: F, fill: '#e08a4e', transform: 'translate(1.6 1.6)', opacity: 0.55 }, g);
    el('path', { d: F, fill: '#1c0a05' }, g);
    el('path', { d: 'M-12 2L22 -4', stroke: '#1c0a05', 'stroke-width': 4 }, g);
  }

  const top = half * 0.84;
  const bot = half * 1.16;
  el('path', { d: `M${w / 2 - top - 5} 0L${w / 2 - bot - 5} ${h}H${w / 2 + bot + 12}L${w / 2 + top + 12} 0Z`, fill: '#3d1206', opacity: 0.45 }, svg);
  el('path', { d: `M${w / 2 - top} 0L${w / 2 - bot} ${h}H${w / 2 + bot}L${w / 2 + top} 0Z`, fill: 'url(#board)' }, svg);

  // the scale on the board
  for (const c of [-50, -20, -10, -5, 5, 10, 20, 50]) {
    const y = height(c);
    el('path', { d: `M${w / 2 - half * 0.86} ${y}H${w / 2 + half * 0.86}`, stroke: '#fdf1df', 'stroke-opacity': 0.13, 'stroke-width': 1.5 }, svg);
    const t = el('text', { x: w / 2 - half * 1.16 - 12, y: y + 5, 'text-anchor': 'end', fill: '#fdf1df', 'font-size': 14, 'font-weight': 600, 'paint-order': 'stroke', stroke: '#7a2b10', 'stroke-width': 3 }, svg);
    t.textContent = (c > 0 ? '+' : '−') + Math.abs(c);
  }
  parts.zone = el('rect', { x: w / 2 - half * 1.02, width: half * 2.04, y: height(2), height: height(-2) - height(2), rx: 4, fill: '#ffd9a0', opacity: 0.26 }, svg);
  parts.line = el('path', { d: `M${w / 2 - half * 1.3} ${shape.line}H${w / 2 + half * 1.3}`, stroke: '#ffd9a0', 'stroke-width': 4, 'stroke-linecap': 'round' }, svg);

  parts.strings = NAMES.map((name, i) => {
    const thick = [5, 4, 3, 2][i];
    el('path', { d: `M${across(i, 0) + 3} 0L${across(i, h) + 3} ${h}`, stroke: '#000', 'stroke-opacity': 0.5, 'stroke-width': thick }, svg);
    return el('path', { d: '', fill: 'none', stroke: i === 3 ? '#f4efe8' : '#d5cbbf', 'stroke-width': thick }, svg);
  });
  parts.bead = el('g', { opacity: 0 }, svg);
  parts.halo = el('circle', { r: gap * 0.52, fill: '#ffd9a0', opacity: 0.25 }, parts.bead);
  parts.ball = el('circle', { r: gap * 0.33, fill: '#fdf1df', stroke: '#1c1210', 'stroke-width': 3 }, parts.bead);
  parts.arrow = el('path', { d: '', fill: 'none', stroke: '#1c1210', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, parts.bead);
  still();
  paint();
}

function stringPath(i, swing) {
  const { h } = shape;
  if (!swing) return `M${across(i, 0)} 0L${across(i, h)} ${h}`;
  const pts = [];
  for (let k = 0; k <= 24; k += 1) {
    const y = (h * k) / 24;
    pts.push(`${(across(i, y) + swing * Math.sin((Math.PI * k) / 24)).toFixed(1)} ${y.toFixed(1)}`);
  }
  return `M${pts.join('L')}`;
}
function still() { parts.strings.forEach((p, i) => p.setAttribute('d', stringPath(i, 0))); }

// ---- the words, the number, the buttons ----
const strings = {};
for (const name of NAMES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.id = 'string-' + name;
  b.innerHTML = `${name}<span class="tick"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9" fill="none" stroke="#fdf1df" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
  b.addEventListener('click', () => {
    reader.set({ only: reader.only === name ? null : name });
    view = reader.view('quiet');
    if (tone) sound(name);
    paint();
  });
  $('strings').append(b);
  strings[name] = b;
}

const text = (id, words) => { if ($(id).textContent !== words) $(id).textContent = words; };
let saidAt = 0;

function paint() {
  if (tab === 'songs') { songs.paint(); return; }
  const heard = view.state === 'note';
  let word = verdict(view);
  let help = guide(view, settings.tuners);
  const other = (w, what, how) => { word = w; help = { tool: 'bow', string: null, turn: 0, what, how }; };
  if (tone) other(`This is ${tone.name}`, 'Match it by ear', `${tone.hz.toFixed(1)} Hz. Stop it to use the tuner again.`);
  else if (problem) other(problem[2] || 'No microphone', problem[0], problem[1]);
  else if (running && view.state === 'quiet' && performance.now() - soundAt > 3000) other('Silence', 'Nothing is coming in', 'Play close by. Still nothing? Another app may hold the microphone.');
  else if (!running) other('Ready', 'Tap Start, then play one open string', 'Tap here to see how pegs and fine tuners work.');
  text('word', word);
  text('todo-what', help.what);
  text('todo-how', help.how);
  const key = `${help.tool}${help.string}${help.turn}`;
  if ($('how').dataset.key !== key) {
    $('how').dataset.key = key;
    $('how').innerHTML = picture(help.tool, help.string, help.turn);
  }
  $('app').classList.toggle('tuned', heard && view.inTune && !tone);

  const c = view.cents;
  const show = heard && !tone;
  text('number', show ? `${c < 0 ? '−' : '+'}${Math.abs(c).toFixed(Math.abs(c) < 20 ? 1 : 0)} cents, ${view.hz.toFixed(1)} Hz` : '');
  $('number').style.opacity = view.fading ? 0.55 : 1;

  for (const n of NAMES) {
    const b = strings[n];
    b.classList.toggle('now', show && view.string === n);
    b.classList.toggle('done', !!view.done[n]);
    b.setAttribute('aria-pressed', String(reader.only === n));
    b.setAttribute('aria-label', `${n} string${view.done[n] ? ', in tune' : ''}`);
  }
  text('mode', reader.only ? `Only listening for ${reader.only}. Tap ${reader.only} again for all.` : 'Finds the string itself. Tap one to choose it.');
  const ref = tone ? tone.name : reader.only || (show && view.string) || 'A';
  text('hear', tone ? `Stop ${ref}` : `Hear ${ref}`);
  $('hear').setAttribute('aria-pressed', String(!!tone));
  $('start').hidden = running || !!tone;

  // For a screen reader: only when the words change, and not more than every second and a half.
  if (performance.now() - saidAt > 1500) {
    const words = running ? `${show ? view.string + '. ' : ''}${word}. ${help.what}. ${help.how}` : '';
    if ($('live').textContent !== words) {
      $('live').textContent = words;
      saidAt = performance.now();
    }
  }
}

// ---- the moving parts, at the screen's own pace ----
const bead = { c: 0, i: 2, shown: 0 };
let loud = 0;
function move(now) {
  if (!shape || tab === 'songs') return;
  const on = view.state === 'note' && !tone;
  const i = on ? NAMES.indexOf(view.string) : bead.i;
  if (on && (i !== bead.i || bead.shown < 0.05)) bead.c = view.cents;
  bead.i = i;
  if (on) bead.c += (view.cents - bead.c) * (calm.matches ? 1 : 0.22);
  bead.shown += ((on ? (view.fading ? 0.45 : 1) : 0) - bead.shown) * 0.2;
  const y = height(bead.c);
  parts.bead.setAttribute('transform', `translate(${across(i, y).toFixed(1)} ${y.toFixed(1)})`);
  parts.bead.setAttribute('opacity', bead.shown.toFixed(2));
  const tuned = on && view.inTune;
  parts.ball.setAttribute('fill', tuned ? '#0f7a50' : '#fdf1df');
  parts.ball.setAttribute('stroke', tuned ? '#fdf1df' : '#1c1210');
  parts.halo.setAttribute('fill', tuned ? '#3fd08f' : '#ffd9a0');
  const s = shape.gap * 0.15;
  const turn = on && !view.inTune ? (Math.abs(view.cents) <= 2 ? 0 : view.cents < 0 ? 1 : -1) : 0;
  parts.arrow.setAttribute('stroke', tuned ? '#fdf1df' : '#1c1210');
  parts.arrow.setAttribute('d', tuned ? `M${-s} ${s * 0.1}L${-s * 0.2} ${s * 0.8}L${s} ${-s * 0.8}`
    : turn ? `M0 ${s * turn}V${-s * turn}M${-s * 0.8} ${-s * 0.2 * turn}L0 ${-s * turn}L${s * 0.8} ${-s * 0.2 * turn}` : '');
  const swing = calm.matches ? 0 : Math.min(shape.gap * 0.16, loud * 60) * Math.sin(now / 17);
  parts.strings.forEach((p, k) => p.setAttribute('d', stringPath(k, on && !view.fading && k === i ? swing : 0)));
}

// ---- the microphone ----
let audio = null;
let stream = null;
let ear = null;                        // { analyser, finder, samples }
let lookedAt = 0;
let soundAt = 0;                       // when the microphone last gave anything at all
let lock = null;                       // keeps the screen on
let lockAsked = false;
let askAgain = 0;
const FORGOTTEN = 20 * 60000;          // ms: a song left open and untouched this long no longer keeps the screen on
let touchedAt = 0;
for (const kind of ['pointerdown', 'keydown']) window.addEventListener(kind, () => { touchedAt = performance.now(); }, true);

const TROUBLE = {
  NotAllowedError: ['Allow the microphone, then tap Start', 'Inside another app? Open this page in Chrome or Safari.'],
  NotFoundError: ['No microphone was found', 'This device has none that the page can use.'],
  NotReadableError: ['Another app is using it', 'Close that app and tap Start again.'],
};

function context() {
  if (!audio || audio.state === 'closed') audio = new (window.AudioContext || window.webkitAudioContext)();
  // iPhones mute the page's own notes with the ring switch, unless they are told that this is playback.
  if (navigator.audioSession) navigator.audioSession.type = stream || $('start').disabled ? 'play-and-record' : 'playback';       // also while the phone still asks
  return audio;
}

/** Wakes the sound system. Some phones never answer after a call or an alarm: then it is made anew the next time. */
async function wake(ctx) {
  const answer = ctx.resume();
  await Promise.race([answer, new Promise((done) => { setTimeout(done, 2500); })]);
  if (ctx.state === 'running') return;
  if (audio === ctx) {
    ctx.close().catch(() => {});
    audio = null;
  }
  throw new Error('the sound system is asleep');
}

let asking = 0;                        // counts the starts, so one that was overtaken by leaving the page is dropped
async function start() {
  problem = null;
  quietTone();
  const mine = ++asking;
  $('start').disabled = true;
  try {
    const ctx = context();                        // made during the tap, or iPhones keep it silent. Start is disabled: 'play-and-record'
    ctx.resume().catch(() => {});
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('no microphone here'), { name: 'NotAllowedError' });
    // Phones clean up speech: they cut hum, even out loudness and remove echoes. All of that bends a violin's sound.
    const heard = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (mine !== asking) {                        // the page was left meanwhile: off it goes again
      for (const t of heard.getTracks()) t.stop();
      return;
    }
    stream = heard;
    await wake(ctx);                              // only now: answering the phone's question may take a while
    if (mine !== asking) return;
    const source = ctx.createMediaStreamSource(stream);
    const filter = (type, hz) => new BiquadFilterNode(ctx, { type, frequency: hz, Q: 0 });
    const analyser = new AnalyserNode(ctx, { fftSize: LOOK });
    source.connect(filter('highpass', 150)).connect(filter('highpass', 150)).connect(filter('lowpass', 3500)).connect(analyser);
    ear = { source, analyser, finder: new PitchFinder(LOOK, ctx.sampleRate), samples: new Float32Array(LOOK), from: performance.now() + (LOOK / ctx.sampleRate) * 1000 };
    stream.getAudioTracks()[0].addEventListener('ended', () => stop(['The microphone was switched off', 'Tap Start to go on.']));
    reader.clear();
    running = true;
    soundAt = performance.now();
  } catch (err) {
    if (mine !== asking) return;
    letGo();
    problem = TROUBLE[err.name] || ['It did not start', 'Please tap Start again.'];
  }
  $('start').disabled = false;
  view = reader.view('quiet');
  paint();
}

function letGo() {
  if (stream) for (const t of stream.getTracks()) t.stop();
  if (ear) ear.source.disconnect();
  stream = null;
  ear = null;
}

function stop(why) {
  asking += 1;
  $('start').disabled = false;
  letGo();
  running = false;
  problem = why || null;
  reader.clear();
  view = reader.view('quiet');
  if (audio && !tone && !songs.playing) audio.suspend().catch(() => {});
  paint();
}

/** The screen stays on while the app listens, plays something, or has a song open. Asked for at every frame, so nothing is ever left on. */
async function stayAwake(wanted, now) {
  if (!wanted) {
    if (lock) lock.release().catch(() => {});
    lock = null;
    return;
  }
  if (lock || lockAsked || now < askAgain || !navigator.wakeLock) return;
  lockAsked = true;
  askAgain = now + 5000;                 // a phone that says no, as with a low battery, is not asked all the time
  try {
    const got = await navigator.wakeLock.request('screen');
    got.addEventListener('release', () => { if (lock === got) lock = null; });
    lock = got;
  } catch (err) { /* the screen may dim, that is all */ }
  lockAsked = false;
}

function look(now) {
  if (!running || tone || now - lookedAt < EVERY || now < ear.from) return;
  if (!audio || audio.state !== 'running') {      // a call, an alarm or Siri: the last sound would be read over and over
    stop(['The microphone was interrupted', 'Tap Start to go on.']);
    return;
  }
  if (tab === 'songs' && !songs.listening) return;
  lookedAt = now;
  ear.analyser.getFloatTimeDomainData(ear.samples);
  const found = ear.finder.find(ear.samples, ...(tab === 'songs' ? [180, 1000] : reader.range()));
  loud = found.level;
  if (loud > 1e-5) soundAt = now;
  if (tab === 'songs') {
    let sum = 0;                       // the last 40 ms by themselves: a short stop between two strokes shows there
    for (let i = LOOK - TAIL; i < LOOK; i += 1) sum += ear.samples[i] ** 2;
    songs.feed({ ...found, tail: Math.sqrt(sum / TAIL), partials: () => ear.finder.partials(ear.samples, 170, 4200) }, now);
    return;
  }
  view = reader.feed(found, now);
  if (view.justDone && navigator.vibrate) navigator.vibrate(60);
  paint();
}

function frame(now) {
  if (running) touchedAt = now;
  stayAwake(running || !!tone || songs.playing || (tab === 'songs' && songs.open && now - touchedAt < FORGOTTEN), now);
  look(now);
  move(now);
  if (songs.playing) songs.paint();
  requestAnimationFrame(frame);
}

// ---- a note to listen to: soft, with a few overtones, like a pitch pipe ----
let tone = null;                       // { name, hz, out, voice }
function sound(name) {
  const ctx = context();
  wake(ctx).catch(() => { if (!tone || tone.ctx !== ctx) return; quietTone(true); problem = ['It did not sound', 'Please tap Hear again.', 'No sound']; paint(); });
  problem = null;
  const hz = targets(settings.a, settings.tuning)[name];
  if (tone) {
    tone.voice.frequency.setTargetAtTime(hz, ctx.currentTime, 0.02);
    Object.assign(tone, { name, hz });
    return;
  }
  const voice = ctx.createOscillator();
  voice.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(9), Float32Array.of(0, 1, 0.6, 0.42, 0.25, 0.16, 0.1, 0.07, 0.04)));
  voice.frequency.value = hz;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, ctx.currentTime);
  out.gain.linearRampToValueAtTime(0.35, ctx.currentTime + 0.08);
  voice.connect(out).connect(ctx.destination);
  voice.start();
  tone = { name, hz, out, voice, ctx };
}
function quietTone(atOnce) {
  if (!tone) return;
  const { out, voice } = tone;
  tone = null;
  if (atOnce) {                        // the page is being left: nothing may be left over to sound on the way back
    voice.stop();
    out.disconnect();
    return;
  }
  out.gain.cancelScheduledValues(audio.currentTime);
  out.gain.setTargetAtTime(0, audio.currentTime, 0.03);
  voice.stop(audio.currentTime + 0.25);
  reader.clear();                      // the tuner must not judge what is left of its own note
  if (ear) ear.from = soundAt = performance.now() + 550;
}
$('hear').addEventListener('click', () => {
  if (tone) quietTone();
  else sound(reader.only || (view.state === 'note' && view.string) || 'A');
  view = reader.view('quiet');
  paint();
});

// ---- the two pages: the tuner and the songs ----
const songs = songsPage({
  settings,
  context,
  wake,
  start,
  stop: () => stop(),
  sounded(ok) { problem = ok ? null : ['It did not sound', 'Please tap it again.', 'No sound']; },
  hush: () => { if (ear) ear.from = soundAt = performance.now() + 550; },
  state: () => ({ running, problem, starting: $('start').disabled, silent: running && performance.now() - soundAt > 3000 }),
});
function show(which) {
  if (which === tab) return;
  quietTone(true);
  songs.quiet(true);
  stop();                              // each page starts the microphone itself
  tab = which;
  $('app').classList.remove('tuned');
  $('app').classList.toggle('singing', tab === 'songs');
  $('songs').hidden = tab !== 'songs';
  for (const t of ['tuner', 'songs']) $('tab-' + t).setAttribute('aria-pressed', String(t === tab));
  paint();
}
for (const t of ['tuner', 'songs']) $('tab-' + t).addEventListener('click', () => show(t));

// ---- settings ----
function showSettings() {
  text('a-now', String(settings.a));
  text('a-value', String(settings.a));
  $('a-less').disabled = settings.a <= A_LOW;
  $('a-more').disabled = settings.a >= A_HIGH;
  $('tuning-' + settings.tuning).checked = true;
  $('tuners-' + settings.tuners).checked = true;
  const t = targets(settings.a, settings.tuning);
  $('hertz').innerHTML = `<tr>${NAMES.map((n) => `<td><b>${n}</b>${t[n].toFixed(2)} Hz</td>`).join('')}</tr>`;
}
function change(patch) {
  Object.assign(settings, patch);
  keep();
  reader.set(settings);
  songs.renew();
  reader.restart();                    // the ticks were for other pitches
  view = reader.view('quiet');
  if (tone) sound(tone.name);
  showSettings();
  paint();
}
$('open-settings').addEventListener('click', () => { showSettings(); $('settings').showModal(); });
$('a-less').addEventListener('click', () => change({ a: Math.max(A_LOW, settings.a - 1) }));
$('a-more').addEventListener('click', () => change({ a: Math.min(A_HIGH, settings.a + 1) }));
for (const kind of ['fifths', 'piano']) $('tuning-' + kind).addEventListener('change', () => change({ tuning: kind }));
for (const which of ['all', 'e']) {
  $('tuners-' + which).addEventListener('change', () => {
    settings.tuners = which;
    keep();
    paint();
  });
}
$('guide').addEventListener('click', () => {
  // The pictures show the string and the direction you are at now; otherwise A, going up.
  const now = view.state === 'note' && !view.inTune ? guide(view, settings.tuners) : null;
  const string = (now && now.string) || reader.only || 'A';
  const turn = (now && now.turn) || 1;
  $('pic-tuner').innerHTML = picture('tuner', string, turn);
  $('pic-peg').innerHTML = picture('peg', string, turn);
  $('help').showModal();
  $('help').scrollTop = 0;
});
$('help').addEventListener('click', (ev) => { if (ev.target === $('help')) $('help').close(); });
$('again').addEventListener('click', () => { reader.restart(); view = reader.view('quiet'); $('settings').close(); paint(); });
$('settings').addEventListener('click', (ev) => { if (ev.target === $('settings')) $('settings').close(); });

// ---- the page itself ----
$('start').addEventListener('click', start);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    quietTone(true);
    songs.quiet(true);
    stop();                            // the microphone is never on behind your back
  }
});
new ResizeObserver(draw).observe(svg);
showSettings();
paint();
requestAnimationFrame(frame);

// A copy for use without the internet. A newer version takes over once this page has everything it needs, and is seen the
// next time the app is opened.
if ('serviceWorker' in navigator && /(^|\.)(github\.io|localhost)$/.test(location.hostname)) {
  const loaded = new Promise((done) => {
    const soon = () => setTimeout(done, 1500);
    if (document.readyState === 'complete') soon();
    else window.addEventListener('load', soon, { once: true });
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(async (reg) => {
    await Promise.all([loaded, document.fonts.ready]);
    const swap = () => { if (reg.waiting) reg.waiting.postMessage('take-over'); };
    const watch = (worker) => worker && worker.addEventListener('statechange', swap);
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    swap();
  }).catch(() => { /* it needs the internet, then */ });
}

window.tuner = { get view() { return view; }, get running() { return running; }, get song() { return songs.at; } };      // for the tests in a browser
