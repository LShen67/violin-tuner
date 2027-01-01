// Violin tuner: the Songs page. Which string to bow and which finger to press, one step at a time.

import { SONGS, FINGER_NAMES, Follower, pitch } from './songs.js';
import { targets } from './reader.js';
import { board } from './pictures.js';

const BEAT = 0.8;                      // seconds: slow
const $ = (id) => document.getElementById(id);
const text = (id, words) => { if ($(id).textContent !== words) $(id).textContent = words; };

const step = ({ string, finger, low }) => `${string} string, ${finger ? `${low ? 'low ' : ''}finger ${finger}` : 'no finger'}`;
const press = ({ finger, low }) => (!finger ? 'No finger: leave it open'
  : low ? `Press it with low finger ${finger}: close to finger ${finger - 1}` : `Press it with finger ${finger}, the ${FINGER_NAMES[finger]} finger`);

/** The strings that the bow should not touch but did, while that is worth showing. */
export function touched({ hint, also, now }) {
  const which = hint ? hint.strings || [] : also ? [also.string] : [];
  return which.filter((string) => string !== now.string);
}

/** What to say to the player about the last note. follow: a Follower. */
export function remark(follow) {
  const { hint, got, now } = follow;
  if (hint) {
    if (hint.kind === 'low') return 'A little too low. Slide the finger towards the bridge.';
    if (hint.kind === 'high') return 'A little too high. Slide the finger towards the scroll.';
    if (hint.kind === 'tune') return 'Nearly. Lift all fingers. Still off? Tune this string.';
    if (hint.kind === 'two') return `Two strings at once: ${hint.strings.join(' and ')}. Bow only the ${now.string} string.`;
    return hint.string ? `That was the ${step(hint)}. Try again.` : 'That was another note. Try again.';
  }
  const [other] = touched(follow);
  if (!got && !other) return 'Listening. Take your time.';
  return `Good!${got && got < now.times ? ` ${got} of ${now.times}.` : ''}${other ? ` But the bow also touched the ${other} string.` : ''}`;
}

/** app: { settings, context(), start(), stop(), hush(), state() } -> what app.js needs of this page. */
export function songsPage(app) {
  let song = null;
  let follow = null;
  let player = null;                   // { voice, out, from, notes: [{ i, at, end }], whole }
  let tiles = [];
  let shown = '';
  let row = null;                      // the line of notes being played

  for (const s of SONGS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'song-' + s.id;
    b.innerHTML = `<b>${s.name}</b><span>${s.about}</span>`;
    b.addEventListener('click', () => open(s));
    $('song-list').append(b);
  }

  function open(s) {
    song = s;
    renew();
    const widest = Math.max(...s.lines.map((_, r) => s.notes.filter((n) => n.row === r).reduce((sum, n) => sum + n.beats, 0)));
    tiles = [];
    $('score').replaceChildren(...s.lines.map((_, r) => {
      const row = document.createElement('div');
      for (const n of s.notes.filter((x) => x.row === r)) {
        const t = document.createElement('span');
        t.className = `note on-${n.string}${n.low ? ' low' : ''}`;
        t.style.flex = `${n.beats} 1 0`;
        t.innerHTML = `<b>${n.string}${n.low ? 'L' : ''}${n.finger}</b><small>${n.word}</small>`;
        tiles.push(t);
        row.append(t);
      }
      const beats = s.notes.filter((x) => x.row === r).reduce((sum, n) => sum + n.beats, 0);
      row.style.width = `${(100 * beats) / widest}%`;
      return row;
    }));
    $('songs-all').hidden = true;
    $('songs-one').hidden = false;
    shown = '';
    $('score').scrollTop = 0;
    paint();
  }
  function leave() {
    quiet(true);
    app.stop();
    song = null;
    follow = null;
    $('songs-one').hidden = true;
    $('songs-all').hidden = false;
  }
  function renew() {
    if (!song) return;
    const at = follow && follow.song === song ? follow.step : 0;
    follow = new Follower(song, app.settings.a, app.settings.tuning);
    follow.go(at);
  }

  // ---- played to you ----
  function sound(from, to, whole) {
    quiet(true);
    const ctx = app.context();
    app.sounded(true);
    app.wake(ctx).catch(() => { if (player && player.ctx === ctx) { app.sounded(false); quiet(); } });       // asleep for good: made anew at the next tap
    const goal = targets(app.settings.a, app.settings.tuning);
    const voice = ctx.createOscillator();
    voice.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(9), Float32Array.of(0, 1, 0.6, 0.42, 0.25, 0.16, 0.1, 0.07, 0.04)));
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, ctx.currentTime);
    voice.connect(out).connect(ctx.destination);
    let at = ctx.currentTime + 0.15;
    const notes = [];
    for (let i = from; i < to; i += 1) {
      const long = whole ? song.notes[i].beats * BEAT : 1.6;
      voice.frequency.setValueAtTime(pitch(goal, song.notes[i]), at);
      out.gain.setValueAtTime(0, at);
      out.gain.linearRampToValueAtTime(0.35, at + 0.04);
      out.gain.setValueAtTime(0.35, at + long - 0.1);
      out.gain.linearRampToValueAtTime(0, at + long - 0.03);
      notes.push({ i, at, end: at + long });
      at += long;
    }
    voice.start();
    voice.stop(at + 0.05);
    const mine = { voice, out, ctx, notes, whole };
    voice.onended = () => { if (player === mine) quiet(); };
    player = mine;
    paint();
  }
  function quiet(silently) {
    if (!player) return;
    const { voice, out } = player;
    player = null;
    voice.onended = null;
    voice.stop();
    out.disconnect();
    app.hush();                        // what is left of our own sound must not be judged
    if (!silently) paint();
  }

  // ---- the screen ----
  function says(state) {
    if (player) return player.whole ? 'Listen: this is how the song goes.' : 'This is how it should sound.';
    if (state.problem) return state.problem.join('. ').replace(/\.\. /, '. ').replace(/([Tt])ap Start/, '$1ap Listen to me');
    if (follow.finished) return 'You played the whole song!';
    if (!state.running) return 'Tap Listen to me: it moves on by itself as you play.';
    if (state.silent) return 'Nothing is coming in. Play close by.';
    return remark(follow);
  }

  /** Brings the line that is being played to the middle of the notes. */
  function reveal() {
    if (row) $('score').scrollTop = row.offsetTop - $('score').offsetTop - ($('score').clientHeight - row.offsetHeight) / 2;
  }
  new ResizeObserver(reveal).observe($('score'));          // the tablet was turned, or its window made smaller

  function paint() {
    if (!song) return;
    const state = app.state();
    let at = follow.now;
    let lit = [at.first, at.first + at.times];
    if (player) {
      const t = player.ctx.currentTime;
      const n = player.notes.find((x) => t < x.end) || player.notes[player.notes.length - 1];
      at = song.steps.find((s) => n.i < s.first + s.times);
      lit = [n.i, n.i + 1];
    }
    const done = follow.finished && !player;
    const next = song.steps[song.steps.indexOf(at) + 1];
    text('song-name', song.name);
    text('p-what', done ? 'Well done!' : `Bow the ${at.string} string`);
    text('p-how', done ? 'Tap Again to play it once more.' : press(at));
    text('p-times', done || at.times < 2 || (player && !player.whole) ? '' : `Play it ${at.times} times`);
    text('p-then', done ? '' : next ? `Then: ${step(next)}` : 'Then: the end');
    text('p-say', says(state));
    const off = player || done || !state.running ? [] : touched(follow);
    $('songs-one').classList.toggle('good', !player && (done || (state.running && !follow.hint && (follow.got > 0 || off.length > 0))));
    const key = `${at.string}${at.low ? 'L' : ''}${at.finger}${off}`;
    if ($('p-board').dataset.key !== key) {
      $('p-board').dataset.key = key;
      $('p-board').innerHTML = board(at, off);
    }
    const passed = done ? tiles.length : follow.now.first + follow.got;
    const now = `${lit}/${passed}/${done}/${!!player}`;
    if (now !== shown) {
      shown = now;
      tiles.forEach((t, i) => {
        t.classList.toggle('now', !done && i >= lit[0] && i < lit[1]);
        t.classList.toggle('done', !player && i < passed);
      });
      row = tiles[lit[0]].parentNode;
      reveal();
    }
    $('p-back').disabled = !!player || (follow.step === 0 && !done);
    $('p-next').disabled = !!player || done || !follow.next;
    text('p-listen', done ? 'Again' : state.running ? 'Stop listening' : 'Listen to me');
    $('p-listen').disabled = state.starting;
    text('p-note', player && !player.whole ? 'Stop' : 'Hear this note');
    text('p-song', player && player.whole ? 'Stop' : 'Hear the song');
    $('p-note').disabled = done || !!(player && player.whole);
  }

  $('p-back').addEventListener('click', () => { follow.go(follow.finished ? follow.step : follow.step - 1); paint(); });
  $('p-next').addEventListener('click', () => { follow.go(follow.step + 1); paint(); });
  $('p-listen').addEventListener('click', () => {
    quiet(true);
    if (follow.finished) follow.go(0);
    else if (app.state().running) app.stop();
    else { app.start(); return; }
    paint();
  });
  $('p-note').addEventListener('click', () => { if (player) quiet(); else sound(follow.now.first, follow.now.first + 1, false); });
  $('p-song').addEventListener('click', () => { if (player) quiet(); else sound(0, song.notes.length, true); });
  $('song-close').addEventListener('click', leave);
  $('how-to').addEventListener('click', () => { $('fingers').showModal(); $('fingers').scrollTop = 0; });
  $('fingers').addEventListener('click', (ev) => { if (ev.target === $('fingers')) $('fingers').close(); });

  return {
    paint,
    quiet,
    renew,
    get open() { return !!song; },
    get listening() { return !!song && !player; },
    get playing() { return !!player; },
    get at() { return follow && { step: follow.step, got: follow.got, finished: follow.finished, hint: follow.hint, also: follow.also && follow.also.string }; },
    feed(reading, now) { follow.feed(reading, now); paint(); },
  };
}
