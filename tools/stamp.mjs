// Writes the list of the app's files and a version made from their contents into sw.js, so devices notice a change.
//   node tools/stamp.mjs     run after changing any file (a test fails when this was forgotten)
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const files = () => ['index.html', 'style.css', 'app.js', 'reader.js', 'pitch.js', 'pictures.js', 'songs.js', 'play.js', 'shelf.js', 'manifest.webmanifest',
  ...readdirSync(root + 'fonts').filter((f) => f.endsWith('.woff2')).map((f) => 'fonts/' + f), ...readdirSync(root + 'icons').map((f) => 'icons/' + f)].sort();

export function stamped() {
  const hash = createHash('sha256');
  for (const f of files()) hash.update(f).update(readFileSync(root + f));
  const block = `// ---- written ----\nconst VERSION = '${hash.digest('hex').slice(0, 12)}';\nconst FILES = ${JSON.stringify(files(), null, 2).replace(/"/g, "'").replace(/'\n\]/, "',\n]")};\n// ---- end ----`;
  return readFileSync(root + 'sw.js', 'utf8').replace(/\/\/ ---- written ----[\s\S]*?\/\/ ---- end ----/, () => block);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(root + 'sw.js', stamped());
