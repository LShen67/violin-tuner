// The whole app in a real browser, with made-up violin notes as its microphone. Needs Playwright with Chromium.
// Run: node tests/browser.cjs        SHOTS=<folder> keeps pictures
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
    low: bow(25, () => up(440, -24)), good: bow(25, () => up(1760 / 9, 0.6)), far: bow(25, () => up(880 / 3, -330)), snap: bow(25, () => up(660, 140)),
    waver: bow(25, (t) => up(440, 6 + 9 * Math.sin(10 * t))),
    tour: join(quiet(0.5), bow(2.6, () => 440), quiet(0.3), bow(2.6, () => 880 / 3), quiet(0.3), bow(2.6, () => 1760 / 9), quiet(0.3), bow(2.6, () => 660), quiet(8)),
  };
  for (const name of Object.keys(sounds)) wav(path.join(dir, `${name}.wav`), sounds[name], RATE);
  const server = http.createServer((q, r) => {
    const file = path.join(ROOT, path.normalize(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    r.end(fs.readFileSync(file));
  });
  await new Promise((done) => { server.listen(0, done); });
  const { port } = server.address();

  async function run(name, sound, device, fn, host = '127.0.0.1') {
    const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path.join(dir, `${sound}.wav`)}${sound === 'tour' ? '%noloop' : ''}`];
    const browser = await chromium.launch({ args: sound ? args : [] });
    const context = await browser.newContext(device);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const base = `http://${host}:${port}/`;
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
    }, 'localhost'),
  ]);
  server.close();
  fs.rmSync(dir, { recursive: true });
  console.log(failed ? `${failed} FAILED` : 'All passed');
  process.exit(failed ? 1 : 0);
})();
