// The whole app in a real browser, with made-up violin notes as its microphone. Needs Playwright with Chromium.
// Run: node tests/browser.cjs        SHOTS=<folder> keeps pictures, ONLY=<pattern> runs some of it
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const PHONE = { viewport: { width: 412, height: 839 }, hasTouch: true, isMobile: true };
const box = (width, height) => ({ viewport: { width, height } });
let failed = 0;
const check = (name, ok, more) => {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${more === undefined ? '' : `   [${more}]`}`);
};

function wav(file, x, rate) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  fs.writeFileSync(file, b);
}

(async () => {
  const { bow, join, quiet, RATE } = await import('./helpers.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'violin-'));
  const up = (hz, c) => hz * 2 ** (c / 1200);
  const sounds = {
    silent: quiet(20),
    low: bow(25, () => up(440, -24)), good: bow(25, () => up(1760 / 9, 0.6)), far: bow(25, () => up(880 / 3, -330)), snap: bow(25, () => up(660, 140)),
    waver: bow(25, (t) => up(440, 6 + 9 * Math.sin(10 * t))),
    tour: join(quiet(0.5), bow(2.6, () => 440), quiet(0.3), bow(2.6, () => 880 / 3), quiet(0.3), bow(2.6, () => 1760 / 9), quiet(0.3), bow(2.6, () => 660), quiet(8)),
  };
  // Hot Cross Buns, with a stop after every note.
  const { SONGS, pitch } = await import('../songs.js');
  const { targets } = await import('../reader.js');
  sounds.song = join(...SONGS[0].notes.flatMap((n) => [bow(0.5, () => pitch(targets(440, 'fifths'), n)), quiet(0.3)]), quiet(6));
  // The same by a beginner: the bow touches the E string all the time.
  const open = bow(0.6, () => 660, { seed: 23 });
  sounds.touching = join(...SONGS[0].notes.flatMap((n) => [bow(0.6, () => pitch(targets(440, 'fifths'), n)).map((v, i) => v + 0.7 * open[i]), quiet(0.3)]), quiet(6));
  // Happy Birthday, with a stop after every note.
  sounds.birthday = join(...SONGS.find((s) => s.id === 'birthday').notes.flatMap((n) => [bow(0.5, () => pitch(targets(440, 'fifths'), n)), quiet(0.3)]), quiet(6));
  sounds.wrong = join(...Array.from({ length: 12 }, () => [bow(1, () => 880 / 3).map((v, i, all) => v + 0.7 * Math.sin((2 * Math.PI * 440 * i) / RATE) * 0.1 * (i < all.length - 900 ? 1 : 0)), quiet(0.3)]).flat());
  for (const name of Object.keys(sounds)) wav(path.join(dir, `${name}.wav`), sounds[name], RATE);
  let newer = false;                   // the host has a newer version of the app
  const server = http.createServer((q, r) => {
    const file = path.join(ROOT, path.normalize(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html').replace(/^\/violin-tuner\//, '/'));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    let body = fs.readFileSync(file);
    if (newer && file.endsWith('sw.js')) body = String(body).replace(/VERSION = '[^']*'/, "VERSION = 'newer'");
    if (newer && file.endsWith('index.html')) body = String(body).replace('<title>Violin tuner<', '<title>Violin tuner, newer<');
    r.end(body);
  });
  await new Promise((done) => { server.listen(0, done); });
  const { port } = server.address();

  async function run(name, sound, device, fn, { host = '127.0.0.1', before } = {}) {
    if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
    const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path.join(dir, `${sound}.wav`)}${['tour', 'song', 'touching', 'birthday'].includes(sound) ? '%noloop' : ''}`];
    const browser = await chromium.launch({ args: sound ? args : [] });
    const context = await browser.newContext(device);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const base = `http://${host}:${port}/${host === 'localhost' ? 'violin-tuner/' : ''}`;       // as on GitHub Pages
    if (before) await page.addInitScript(before);
    const wrong = [];
    page.on('pageerror', (e) => wrong.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    page.on('request', (q) => { if (!q.url().startsWith(base)) wrong.push(`asked ${q.url()}`); });
    const t = {
      page, context,
      view: () => page.evaluate(() => window.tuner.view),
      words: () => page.evaluate(() => ['word', 'todo-what', 'todo-how', 'number'].map((id) => document.getElementById(id).textContent).join(' | ')),
      until: (test) => page.waitForFunction(test),
      shot: async (as) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${as}.png`) }); },
      fits: async () => check(`${name}: everything fits, nothing scrolls`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight
        && ['say', 'stage', 'guide'].every((id) => document.getElementById(id).scrollHeight <= document.getElementById(id).clientHeight + 1)
        && document.querySelector('nav').getBoundingClientRect().bottom <= innerHeight + 0.5)),
    };
    try {
      await page.goto(base);
      await page.waitForSelector('#violin circle', { state: 'attached' });
      await fn(t);
    } catch (err) {
      check(`${name} came to a stop: ${err.message.split('\n')[0]}`, false);
    }
    check(`${name}: no errors, and nothing asked of another address`, !wrong.length, wrong.join(' | ') || undefined);
    await browser.close();
  }

  const leave = (page) => page.evaluate(() => {
    for (const v of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });

  /** In the page: puts every word and piece of advice there is on the screen, and lists what does not fit. */
  const everyText = async () => {
    const { guide, verdict } = await import('./reader.js');
    const $ = (id) => document.getElementById(id);
    const none = { G: false, D: false, A: false, E: false };
    const views = [{ state: 'which', done: none }, { state: 'which', string: 'A', like: 'D', done: none }, { state: 'quiet', done: none },
      { state: 'quiet', done: { G: true, D: true, A: true, E: true } }, { state: 'quiet', string: 'D', done: none }];
    for (const string of 'GDAE') {
      for (const cents of [-300, -80, -40, -15, -5, -1, 5, 15, 40, 80, 150]) {
        for (const steady of [true, false]) views.push({ state: 'note', string, cents, steady, inTune: Math.abs(cents) < 2 && steady, done: none });
      }
    }
    const texts = views.flatMap((v) => ['all', 'e'].map((t) => [verdict(v), guide(v, t).what, guide(v, t).how]));
    texts.push(['No microphone', 'Allow the microphone, then tap Start', 'Inside another app? Open this page in Chrome or Safari.'],
      ['Silence', 'Nothing is coming in', 'Play close by. Still nothing? Another app may hold the microphone.'], ['Ready', 'Tap Start, then play one open string', 'Tap here to see how pegs and fine tuners work.']);
    const bad = new Set();
    $('number').textContent = '\u2212330 cents, 1242.4 Hz';
    for (const [word, what, how] of texts) {
      $('word').textContent = word;
      $('todo-what').textContent = what;
      $('todo-how').textContent = how;
      const row = $('guide').getBoundingClientRect();
      const words = $('guide').querySelector('span').getBoundingClientRect();
      if (words.height > row.height - 2 || words.right > innerWidth) bad.add(`${what} / ${how}`);
      const say = $('say').getBoundingClientRect();
      if ($('word').getBoundingClientRect().top < say.top - 1 || $('number').getBoundingClientRect().bottom > say.bottom + 1 || $('word').scrollWidth > innerWidth) bad.add(word);
    }
    if (document.documentElement.scrollHeight > innerHeight || document.querySelector('nav').getBoundingClientRect().bottom > innerHeight + 1) bad.add('the page is too tall');
    if ($('stage').clientHeight < 130) bad.add(`the violin is only ${$('stage').clientHeight} high`);
    return [...bad];
  };

  await Promise.all([
    run('too low', 'low', PHONE, async (t) => {
      await t.shot('ready');
      await t.page.click('#start');
      await t.until(() => window.tuner.view.state === 'note');
      await t.page.waitForTimeout(900);
      const v = await t.view();
      check('A, 24 cents low, is read as exactly that', v.string === 'A' && Math.abs(v.cents + 24) < 0.25, `${v.cents.toFixed(2)}; ${await t.words()}`);
      await t.fits();
      check('it says what to turn and which way', /Turn the A fine tuner right/.test(await t.words()));
      await t.shot('low');
      await t.page.click('#guide');
      check('a tap on the advice shows how to do it', await t.page.isVisible('#pic-peg') && /towards the scroll/.test(await t.page.textContent('#help')));
      await t.shot('help');
      await t.page.click('#close-help');
      await t.page.click('#open-settings');
      await t.page.click('#tuners-e');
      await t.page.click('#close-settings');
      check('with a fine tuner on E only, it is the peg', /Turn the A peg up/.test(await t.words()), await t.words());
      await t.shot('peg');
      await t.page.click('#open-settings');
      await t.shot('settings');
      await t.page.click('#a-less');
      await t.page.click('#tuning-piano');
      await t.page.click('#close-settings');
      await t.page.waitForTimeout(1200);
      check('another A moves the reading', Math.abs((await t.view()).cents + 20.06) < 0.3, (await t.view()).cents.toFixed(2));
      await t.page.reload();
      check('the settings are remembered', (await t.page.textContent('#a-now')) === '439' && await t.page.isChecked('#tuning-piano') && await t.page.isChecked('#tuners-e'));
    }),
    run('in tune', 'good', PHONE, async (t) => {
      await t.page.click('#start');
      await t.until(() => window.tuner.view.inTune);
      await t.page.waitForTimeout(500);
      check('in tune: green, and ticked', await t.page.evaluate(() => document.getElementById('app').className === 'tuned' && document.getElementById('string-G').className.includes('done')), await t.words());
      await t.shot('good');
      await t.page.click('#hear');
      await t.page.waitForTimeout(500);
      check('while a note is played to you, nothing is judged', /This is G/.test(await t.words()) && (await t.view()).state === 'quiet', await t.words());
      await t.fits();
      await t.page.click('#hear');
      await t.until(() => window.tuner.view.state === 'note');
      await t.page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      check('out of sight, the microphone is off', !(await t.page.evaluate(() => window.tuner.running)) && await t.page.isVisible('#start'));
    }),
    run('sideways', 'far', box(780, 360), async (t) => {
      await t.page.click('#start');
      await t.until(() => window.tuner.view.state === 'which');
      check('far from every string, it asks', /Which string/.test(await t.words()));
      await t.fits();
      await t.page.click('#string-D');
      await t.until(() => window.tuner.view.state === 'note');
      await t.page.waitForTimeout(800);
      check('a tap on D settles it', Math.round((await t.view()).cents) === -330, await t.words());
      await t.shot('side');
    }),
    run('about to snap', 'snap', box(360, 640), async (t) => {
      await t.page.click('#start');
      await t.until(() => window.tuner.view.state === 'note');
      await t.page.waitForTimeout(500);
      check('much too high is a warning', /Loosen E first/.test(await t.words()), await t.words());
      await t.fits();
      await t.shot('snap');
    }),
    run('wavering bow', 'waver', box(360, 640), async (t) => {
      await t.page.click('#start');
      await t.until(() => window.tuner.view.state === 'note' && !window.tuner.view.steady);
      check('a wavering bow is told apart from a wrong string', /bow/.test(await t.words()), await t.words());
      await t.fits();
    }),
    run('all four', 'tour', box(1024, 768), async (t) => {
      await t.page.click('#start');
      await t.page.waitForFunction(() => Object.values(window.tuner.view.done).every(Boolean), null, { timeout: 20000 });
      await t.until(() => window.tuner.view.state === 'quiet');
      check('A, D, G and E, one after the other: four ticks', /All four in tune/.test(await t.words()), await t.words());
      await t.fits();
      await t.shot('tablet');
    }),
    run('no microphone', null, PHONE, async (t) => {
      await t.page.click('#start');
      await t.until(() => /No microphone/.test(document.getElementById('word').textContent));
      check('without a microphone it says so, and can be tried again', await t.page.isEnabled('#start'), await t.words());
      await t.fits();
    }),
    run('offline', 'low', PHONE, async (t) => {
      await t.page.evaluate(() => navigator.serviceWorker.ready);
      await t.page.waitForFunction(() => !!navigator.serviceWorker.controller);
      await t.context.setOffline(true);
      await t.page.reload();
      await t.page.click('#start');
      await t.until(() => window.tuner.view.state === 'note');
      check('without the internet it opens and works', (await t.view()).string === 'A');
      await t.context.setOffline(false);
      const cdp = await t.context.newCDPSession(t.page);
      const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
      check('nothing stops it being installed', !installabilityErrors.length, installabilityErrors.map((e) => e.errorId).join() || undefined);
    }, { host: 'localhost' }),

    // ---- faults that were found once ----
    run('a note left playing', null, PHONE, async (t) => {
      await t.page.click('#hear');
      check('the note says which it is', /This is A/.test(await t.words()));
      await leave(t.page);
      check('after leaving, the note is off and the button says so', /^Hear/.test(await t.page.textContent('#hear')) && /Ready/.test(await t.words()));
    }),
    run('leaving while it asks for the microphone', 'good', PHONE, async (t) => {
      await t.page.click('#start');
      await t.page.waitForTimeout(100);
      await leave(t.page);
      await t.page.waitForTimeout(1200);
      check('the microphone does not go on behind your back', !(await t.page.evaluate(() => window.tuner.running || window.tracks.some((x) => x.readyState === 'live'))) && await t.page.isEnabled('#start'));
      await t.page.click('#start');
      await t.until(() => window.tuner.view.state === 'note');
      check('and it can be started afterwards', true);
    }, { before: () => {
      window.tracks = [];
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (x) => {
        await new Promise((done) => { setTimeout(done, 700); });
        const s = await real(x);
        window.tracks.push(...s.getTracks());
        return s;
      };
    } }),
    run('a phone whose sound does not wake up', 'good', PHONE, async (t) => {
      await t.page.click('#start');
      await t.until(() => /did not start/.test(document.getElementById('todo-what').textContent));
      check('it says so, and Start works again', await t.page.isEnabled('#start'), await t.words());
      await t.page.evaluate(() => { window.asleep = false; });
      await t.page.click('#start');
      await t.until(() => window.tuner.view.state === 'note');
      check('the second try works', (await t.view()).string === 'G');
    }, { before: () => {
      window.asleep = true;
      const wake = AudioContext.prototype.resume;
      const state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
      Object.defineProperty(AudioContext.prototype, 'state', { get() { return window.asleep ? 'suspended' : state.call(this); } });
      AudioContext.prototype.resume = function resume() { return window.asleep ? new Promise(() => {}) : wake.call(this); };
    } }),
    run('a slow answer to the phone\'s question', 'good', PHONE, async (t) => {
      await t.page.click('#start');
      await t.until(() => window.tuner.view.state === 'note');
      check('answering after more than three seconds is fine', (await t.view()).string === 'G');
    }, { before: () => {
      let answered = false;
      const wake = AudioContext.prototype.resume;
      const state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
      Object.defineProperty(AudioContext.prototype, 'state', { get() { return answered ? state.call(this) : 'suspended'; } });
      AudioContext.prototype.resume = function resume() { return answered ? wake.call(this) : new Promise(() => {}); };
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (x) => {
        await new Promise((done) => { setTimeout(done, 3200); });
        answered = true;
        return real(x);
      };
    } }),
    run('a song that cannot sound', 'good', PHONE, async (t) => {
      await t.page.click('#tab-songs');
      await t.page.evaluate(() => { window.asleep = true; });
      await t.page.locator('#song-list button').first().click();
      await t.page.click('#p-song');
      await t.until(() => /did not sound/.test(document.getElementById('songs').innerText));
      check('it says so on Songs as well', true);
    }, { before: () => {
      const wake = AudioContext.prototype.resume;
      const state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
      Object.defineProperty(AudioContext.prototype, 'state', { get() { return window.asleep ? 'suspended' : state.call(this); } });
      AudioContext.prototype.resume = function resume() { return window.asleep ? new Promise(() => {}) : wake.call(this); };
    } }),
    run('an alarm while a note is played to you', 'good', PHONE, async (t) => {
      await t.page.click('#start');
      await t.until(() => window.tuner.view.state === 'note');
      await t.page.click('#hear');
      await t.page.evaluate(() => { window.asleep = true; });
      await t.page.click('#string-D');
      await t.until(() => /interrupted/.test(document.getElementById('todo-what').textContent));
      await t.page.evaluate(() => { window.asleep = false; });
      await t.page.click('#string-D');
      await t.page.click('#start');
      await t.until(() => window.tuner.view.state === 'note');
      check('it says so, and the tuner goes on after Start', (await t.view()).string === 'G', await t.words());
    }, { before: () => {
      const wake = AudioContext.prototype.resume;
      const state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
      Object.defineProperty(AudioContext.prototype, 'state', { get() { return window.asleep ? 'suspended' : state.call(this); } });
      AudioContext.prototype.resume = function resume() { return window.asleep ? new Promise(() => {}) : wake.call(this); };
    } }),
    run('a silent microphone', 'silent', PHONE, async (t) => {
      await t.page.click('#start');
      await t.until(() => /Nothing is coming in/.test(document.getElementById('todo-what').textContent));
      check('a microphone that gives nothing is mentioned', true, await t.words());
      await t.fits();
    }),
    run('every text on every screen', null, box(320, 568), async (t) => {
      for (const [w, h] of [[320, 568], [360, 560], [360, 640], [390, 664], [412, 839], [568, 320], [667, 375], [740, 360], [844, 390], [768, 1024], [820, 1180], [1024, 690], [1133, 744], [1180, 820], [1366, 768], [1366, 1024], [590, 820], [694, 740], [704, 768], [800, 700], [850, 640], [900, 600]]) {
        await t.page.setViewportSize({ width: w, height: h });
        await t.page.waitForTimeout(60);
        const bad = await t.page.evaluate(everyText);
        check(`${w} x ${h}: every text fits, and the violin has room`, !bad.length, bad.slice(0, 3).join('; ') || undefined);
      }
    }),
    run('a song', 'song', PHONE, async (t) => {
      const at = () => t.page.evaluate(() => window.tuner.song);
      await t.page.click('#tab-songs');
      check('six songs to choose from', await t.page.locator('#song-list button').count() === 6);
      await t.shot('songs');
      await t.page.click('#how-to');
      await t.shot('fingers');
      await t.page.click('#close-fingers');
      await t.page.click('#song-buns');
      check('it says which string to bow and which finger to press', /Bow the A string.*finger 2, the middle/s.test(await t.page.textContent('#p-now')), await t.page.textContent('#p-now div'));
      await t.shot('song');
      await t.page.click('#p-next');
      await t.page.click('#p-next');
      check('Next goes on by hand', /No finger/.test(await t.page.textContent('#p-how')) && (await at()).step === 2);
      await t.page.click('#p-back');
      await t.page.click('#p-back');
      await t.page.click('#p-song');
      await t.page.waitForTimeout(1300);
      check('the song is played, and the picture goes along', /finger 1/.test(await t.page.textContent('#p-how')) && (await at()).step === 0, await t.page.textContent('#p-how'));
      await t.page.click('#p-song');
      await t.page.click('#p-listen');
      await t.page.waitForFunction(() => window.tuner.song.step >= 3);
      await t.shot('song-playing');
      await t.page.waitForFunction(() => window.tuner.song.finished, null, { timeout: 20000 });
      check('played into the microphone, it is followed to the end', /Well done/.test(await t.page.textContent('#p-what')));
      await t.shot('song-done');
      await t.page.click('#p-listen');
      check('Again starts at the beginning', (await at()).step === 0 && !(await at()).finished);
      await t.page.click('#song-close');
      check('leaving the song switches the microphone off', !(await t.page.evaluate(() => window.tuner.running)));
      await t.page.click('#tab-tuner');
      await t.page.click('#start');
      await t.until(() => window.tuner.view.state !== 'quiet');
      check('and the tuner still works', await t.page.isVisible('#violin'));
      await t.fits();
    }),
    run('Happy Birthday', 'birthday', PHONE, async (t) => {
      await t.page.click('#tab-songs');
      await t.page.click('#song-birthday');
      const low = await t.page.evaluate(async () => { const { SONGS } = await import('./songs.js'); return SONGS.find((s) => s.id === 'birthday').steps.findIndex((s) => s.low); });
      for (let i = 0; i < low; i += 1) await t.page.click('#p-next');
      check('low 2 is explained', /Bow the A string.*low finger 2: close to finger 1/s.test(await t.page.textContent('#p-now')), await t.page.textContent('#p-now div'));
      check('and drawn close to finger 1, with the same name as in the notes', await t.page.evaluate(() => {
        const dot = Number(document.querySelector('#p-board circle[r="13"]').getAttribute('cy'));
        return dot > 85 && dot < 105 && /L2/.test(document.getElementById('p-board').textContent) && [...document.querySelectorAll('.note.now b')].map((b) => b.textContent).join() === 'AL2,AL2';
      }));
      await t.shot('birthday-low');
      for (let i = 0; i < low; i += 1) await t.page.click('#p-back');
      await t.shot('birthday');
      await t.page.click('#p-listen');
      await t.page.waitForFunction(() => window.tuner.song.finished, null, { timeout: 40000 });
      check('played into the microphone, the whole song is followed', /Well done/.test(await t.page.textContent('#p-what')));
      await t.shot('birthday-done');
    }),
    run('a song, with the bow on two strings', 'touching', PHONE, async (t) => {
      await t.page.click('#tab-songs');
      await t.page.click('#song-buns');
      await t.page.click('#p-listen');
      await t.until(() => /But the bow also touched the E string/.test(document.getElementById('p-say').textContent));
      check('the right note counts, and the other string is mentioned', (await t.page.evaluate(() => window.tuner.song.step + window.tuner.song.got)) > 0, await t.page.textContent('#p-say'));
      check('the picture marks that string as well', await t.page.evaluate(() => document.getElementById('p-board').dataset.key.endsWith('E') && document.getElementById('songs-one').classList.contains('good')));
      await t.shot('song-touching');
      await t.page.waitForFunction(() => window.tuner.song.finished, null, { timeout: 25000 });
      check('the whole song is followed all the same', /Well done/.test(await t.page.textContent('#p-what')) && await t.page.evaluate(() => document.getElementById('p-board').dataset.key.length === 2));
    }),
    run('a song, on two wrong strings', 'wrong', PHONE, async (t) => {
      await t.page.click('#tab-songs');
      await t.page.click('#song-buns');
      await t.page.click('#p-listen');
      await t.until(() => /Two strings at once: D and A. Bow only the A string/.test(document.getElementById('p-say').textContent));
      check('it does not count, and says what to do', (await t.page.evaluate(() => window.tuner.song.step + window.tuner.song.got)) === 0, await t.page.textContent('#p-say'));
      await t.shot('song-wrong');
    }),
    run('a tablet turned during a song', null, box(1180, 740), async (t) => {
      await t.page.click('#tab-songs');
      await t.page.click('#song-jingle');
      for (let i = 0; i < 12; i += 1) await t.page.click('#p-next');
      for (const [w, h] of [[740, 1180], [1024, 690], [694, 740], [375, 740], [1180, 740]]) {
        await t.page.setViewportSize({ width: w, height: h });
        await t.page.waitForTimeout(150);
        check(`${w} x ${h}: the note to play is still in view`, await t.page.evaluate(() => {
          const all = document.getElementById('score').getBoundingClientRect();
          const one = document.querySelector('.note.now').getBoundingClientRect();
          return one.top >= all.top - 1 && one.bottom <= all.bottom + 1;
        }));
      }
    }),
    run('songs removed and put back', null, PHONE, async (t) => {
      const ALLSONGS = SONGS.map((s) => s.id);
      const ids = (where) => t.page.evaluate((w) => [...document.querySelectorAll(`#${w} button`)].map((b) => b.id.slice(5)), where);
      await t.page.click('#tab-songs');
      check('a song cannot be removed by a plain tap', (await t.page.textContent('#song-change')) === 'Remove songs' && !(await t.page.isVisible('#song-removed')));
      await t.page.click('#song-change');
      await t.page.click('#song-mary');
      await t.page.click('#song-jingle');
      check('two are removed, and can be seen', (await ids('song-gone')).join() === 'mary,jingle' && (await ids('song-list')).length === ALLSONGS.length - 2 && await t.page.isVisible('#song-removed'), await t.page.textContent('#song-said'));
      await t.page.click('#song-change');
      check('after Done they are out of sight', !(await t.page.isVisible('#song-mary')) && !(await t.page.isVisible('#song-removed')));
      await t.page.click('#song-buns');
      check('and a tap opens a song again', await t.page.isVisible('#songs-one'));
      await t.page.reload();
      await t.page.click('#tab-songs');
      check('it is remembered', (await ids('song-list')).length === ALLSONGS.length - 2 && !(await t.page.isVisible('#song-mary')));
      await t.page.click('#song-change');
      await t.page.click('#song-mary');
      check('put back in its old place', (await ids('song-list')).indexOf('mary') === ALLSONGS.filter((x) => x !== 'jingle').indexOf('mary'));
      await t.page.click('#tab-tuner');
      await t.page.click('#tab-songs');
      check('changing pages ends the removing', (await t.page.getAttribute('#song-change', 'aria-pressed')) === 'false');
      await t.page.click('#song-change');
      for (const id of await ids('song-list')) await t.page.click(`#song-${id}`);
      check('all of them can go, and it says how to get them back', await t.page.isVisible('#song-none'));
      for (const [w, h] of [[320, 568], [412, 839], [844, 390], [1180, 820], [820, 1180]]) {
        await t.page.setViewportSize({ width: w, height: h });
        check(`${w} x ${h}: the list fits`, await t.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#songs-all button')].every((b) => b.scrollWidth <= b.clientWidth + 1)));
      }
      await t.page.evaluate(() => localStorage.setItem('violin-tuner-removed', '{"x":1}'));
      await t.page.reload();
      await t.page.click('#tab-songs');
      check('nonsense in the memory shows them all', (await ids('song-list')).length === ALLSONGS.length);
    }),
    run('the screen stays on for a song', 'silent', PHONE, async (t) => {
      const held = async () => { await t.page.waitForTimeout(150); return t.page.evaluate(() => window.held); };
      const pass = (minutes) => t.page.evaluate((m) => { window.skipped += m * 60000; }, minutes);
      check('the screen may go off before anything is started', (await held()) === 0);
      await t.page.click('#tab-songs');
      await t.page.click('#song-buns');
      check('with a song open the screen stays on, without the microphone', (await held()) === 1 && !(await t.page.evaluate(() => window.tuner.running)));
      await pass(19);
      check('still after 19 minutes', (await held()) === 1);
      await t.page.click('#p-next');
      await pass(19);
      check('a touch starts the time again', (await held()) === 1);
      await pass(2);
      check('forgotten, it may go off', (await held()) === 0);
      await t.page.click('#p-next');
      check('and a touch keeps it on again', (await held()) === 1);
      await t.page.click('#p-listen');
      await t.page.waitForFunction(() => window.tuner.running);
      await pass(60);
      check('while it listens, it stays on however long that is', (await held()) === 1);
      await t.page.click('#song-close');
      check('with the song closed, nothing is left on', (await held()) === 0);
      await t.page.click('#tab-tuner');
      await t.page.click('#hear');
      await pass(1);
      check('a note to listen to keeps it on too', (await held()) === 1);
      await t.page.click('#hear');
      check('until it stops', (await held()) === 0);
    }, { before: () => {
      window.held = 0;
      window.skipped = 0;                          // ms that have gone by without waiting for them
      const now = performance.now.bind(performance);
      performance.now = () => now() + window.skipped;
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (f) => frame((t) => f(t + window.skipped));
      const request = async () => { window.held += 1; const lock = new EventTarget(); lock.release = async () => { window.held -= 1; lock.dispatchEvent(new Event('release')); }; return lock; };
      Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    } }),
    run('a song, left while it plays', 'low', PHONE, async (t) => {
      await t.page.click('#tab-songs');
      await t.page.click('#song-twinkle');
      await t.page.click('#p-song');
      await leave(t.page);
      check('out of sight, the song stops', /Hear the song/.test(await t.page.textContent('#p-song')));
      await t.page.click('#p-listen');
      await t.until(() => window.tuner.running);
      await t.page.click('#tab-tuner');
      check('going to the tuner switches the microphone off', !(await t.page.evaluate(() => window.tuner.running)) && await t.page.isVisible('#start'));
    }),
    run('a song without a microphone', null, PHONE, async (t) => {
      await t.page.click('#tab-songs');
      await t.page.click('#song-ode');
      await t.page.click('#p-listen');
      await t.until(() => /microphone/.test(document.getElementById('p-say').textContent));
      check('it says so, and can be tried again', await t.page.isEnabled('#p-listen'), await t.page.textContent('#p-say'));
    }),
    run('songs on every screen', null, box(320, 568), async (t) => {
      await t.page.click('#tab-songs');
      for (const [w, h] of [[320, 568], [360, 640], [390, 664], [412, 839], [568, 320], [667, 375], [844, 390], [768, 1024], [820, 1180], [1024, 690], [1133, 744], [1180, 820], [1366, 1024], [590, 820], [694, 740], [704, 768], [800, 700], [850, 640], [900, 600]]) {
        await t.page.setViewportSize({ width: w, height: h });
        const bad = [];
        for (const id of ['buns', 'jingle', 'birthday']) {
          await t.page.click(`#song-${id}`);
          for (let k = 0; k < (id === 'birthday' ? 17 : 6); k += 1) {        // up to low 2
            bad.push(...await t.page.evaluate(() => {
              const $ = (x) => document.getElementById(x);
              const out = [];
              const now = $('p-now').getBoundingClientRect();
              const words = $('p-now').querySelector('div').getBoundingClientRect();
              if (getComputedStyle($('p-now')).display !== 'contents' && words.height > now.height + 1) out.push(`words ${words.height} in ${now.height}`);
              if ($('p-keys').getBoundingClientRect().bottom > innerHeight || document.documentElement.scrollWidth > innerWidth) out.push('too big');
              if ($('p-board').getBoundingClientRect().height < 120) out.push(`the picture is only ${$('p-board').getBoundingClientRect().height} high`);
              const parts = ['song-bar', 'p-say', 'score', 'p-keys', 'p-board'].map((x) => [x, $(x).getBoundingClientRect()]).concat([['words', words]]);
              parts.forEach(([a, p], i) => parts.slice(i + 1).forEach(([b, q]) => {
                if (a === 'song-bar' && b === 'p-board') return;           // it has room for the bar at its top
                if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) out.push(`${a} is over ${b}`);
              }));
              if (innerWidth >= 1000 && innerWidth > innerHeight && $('p-keys').getBoundingClientRect().right - $('p-board').getBoundingClientRect().left < innerWidth * 0.9) out.push('the width is not used');
              if ($('score').clientHeight < 45) out.push(`the notes have only ${$('score').clientHeight}`);
              for (const b of document.querySelectorAll('#p-keys button, .note, header button')) if (b.scrollWidth > b.clientWidth + 1) out.push(`${b.textContent} is cut`);
              return out;
            }));
            await t.page.click('#p-next');
          }
          if (id !== 'buns') await t.shot(`song-${id === 'jingle' ? '' : 'birthday-'}${w}`);
          // Everything that can be said about a note.
          bad.push(...await t.page.evaluate(async () => {
            const { remark } = await import('./play.js');
            const now = { string: 'A', finger: 2, times: 7 };
            const states = [['low'], ['high'], ['tune'], ['other'], ['other', 'D', 3], ['other', 'E', 0], ['other', 'A', 2, true]].map(([kind, string, finger, low]) => ({ now, got: 0, hint: { kind, string, finger, low } }));
            states.push({ now, got: 0, hint: { kind: 'two', strings: ['G', 'D'] } }, { now, got: 3, hint: null, also: { string: 'D' } }, { now, got: 7, hint: null, also: { string: 'E' } }, { now, got: 0, hint: null });
            const box = document.getElementById('p-say');
            const before = box.textContent;
            const out = [];
            for (const s of states) {
              box.textContent = remark(s);
              if (box.scrollWidth > box.clientWidth || box.scrollHeight > box.clientHeight + 1) out.push(`${box.textContent} is cut`);
              if (document.getElementById('p-keys').getBoundingClientRect().bottom > innerHeight || document.getElementById('score').clientHeight < 45) out.push(`no room for: ${box.textContent}`);
              const line = parseFloat(getComputedStyle(box).lineHeight);
              if (box.clientHeight > 2 * line + 12) out.push(`more than two lines: ${box.textContent}`);
            }
            box.textContent = before;
            return out;
          }));
          await t.page.click('#song-close');
        }
        check(`${w} x ${h}: a song fits`, !bad.length, [...new Set(bad)].slice(0, 4).join('; ') || undefined);
      }
    }),
    run('a new version', 'low', PHONE, async (t) => {
      await t.page.evaluate(() => navigator.serviceWorker.ready);
      await t.page.waitForFunction(() => !!navigator.serviceWorker.controller);
      const names = () => t.page.evaluate(() => caches.keys());
      const [old] = await names();
      newer = true;
      await t.page.reload();
      for (let i = 0; i < 40 && (await names()).join() === old; i += 1) await t.page.waitForTimeout(200);
      for (let i = 0; i < 20 && (await names()).length > 1; i += 1) await t.page.waitForTimeout(200);
      check('a new version is fetched and takes over', (await names())[0] === 'violin-tuner-newer');
      await t.page.reload();
      check('and is seen the next time', await t.page.title() === 'Violin tuner, newer');
      newer = false;
    }, { host: 'localhost' }),
  ]);
  server.close();
  fs.rmSync(dir, { recursive: true });
  console.log(failed ? `${failed} FAILED` : 'All passed');
  process.exit(failed ? 1 : 0);
})();
