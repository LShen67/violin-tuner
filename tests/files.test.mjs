import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { files, root, stamped } from '../tools/stamp.mjs';

test('sw.js lists the files as they are now (if not, run: node tools/stamp.mjs)', () => {
  assert.equal(readFileSync(root + 'sw.js', 'utf8'), stamped());
});

test('everything the page asks for is on the list, and nothing comes from another address', () => {
  const have = new Set(files());
  const page = readFileSync(root + 'index.html', 'utf8');
  const css = readFileSync(root + 'style.css', 'utf8');
  const asked = [...page.matchAll(/(?:href|src)="([^"#]+)"/g), ...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]);
  const icons = JSON.parse(readFileSync(root + 'manifest.webmanifest', 'utf8')).icons.map((i) => i.src);
  for (const f of [...asked, ...icons]) assert.ok(have.has(f), `${f} is missing`);
  for (const f of ['app.js', 'reader.js', 'pitch.js', 'pictures.js', 'songs.js', 'play.js', 'shelf.js']) {
    for (const [, from] of readFileSync(root + f, 'utf8').matchAll(/^import .* from '\.\/(.+)';$/gm)) assert.ok(have.has(from));
  }
});
