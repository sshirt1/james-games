// The last step of every change to the site. Run: node tools/release.mjs
//   - raises the site's version (CACHE in sw.js) by one
//   - writes sw-files.json: a fingerprint of every file sw.js saves, so a device updating to the new version only downloads
//     the files that changed (see install() in sw.js)
//   - writes stats/site-size.json: how big the site is, folder by folder, for the owner's 🚦 Limits (stats/usage.html)
// node tools/release.mjs --same    writes sw-files.json again without raising the version (while still working on a change)
// node tools/release.mjs --check   changes nothing; fails if sw-files.json doesn't match the files
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url), at = (f) => new URL(f, root);
let sw = readFileSync(at('sw.js'), 'utf8');
const list = /const FILES = (\[[\s\S]*?\]);/.exec(sw);
const FILES = [...new Set(new Function(`return ${list[1]}`)())];
const re = /(const CACHE = PREFIX \+ 'v)(\d+)'/;
const print = (f) => createHash('sha256').update(readFileSync(at(f.endsWith('/') ? `${f}index.html` : f))).digest('hex').slice(0, 16);
const files = Object.fromEntries(FILES.map((f) => [f, print(f)]));

if (process.argv.includes('--check')) {
  const now = JSON.parse(readFileSync(at('sw-files.json'), 'utf8')), v = `v${re.exec(sw)[2]}`;
  const off = [...new Set([...FILES, ...Object.keys(now.files)])].filter((f) => files[f] !== now.files[f]);
  if (now.version !== v || off.length) { console.error(`sw-files.json is out of date (${now.version}, site ${v}): ${off.join(', ') || 'version'}\nRun: node tools/release.mjs`); process.exit(1); }
  console.log(`OK: ${v}, ${FILES.length} files`);
} else {
  if (!process.argv.includes('--same')) sw = sw.replace(re, (m, a, n) => `${a}${+n + 1}'`);
  writeFileSync(at('sw.js'), sw);
  const version = `v${re.exec(sw)[2]}`;
  writeFileSync(at('sw-files.json'), `${JSON.stringify({ version, files }, null, 0).replace(/","/g, '",\n"')}\n`);
  const size = (u) => (statSync(u).isDirectory() ? readdirSync(u).filter((f) => f !== 'node_modules').reduce((a, f) => a + size(new URL(`${u.href.replace(/\/?$/, '/')}${encodeURIComponent(f)}`)), 0) : statSync(u).size);
  const skip = ['.git', 'node_modules'], sizes = Object.fromEntries(readdirSync(root).filter((f) => !skip.includes(f)).map((f) => [statSync(at(f)).isDirectory() ? f : 'home', f]).reduce((m, [k, f]) => m.set(k, (m.get(k) || 0) + size(at(f))), new Map()));
  writeFileSync(at('stats/site-size.json'), `${JSON.stringify(sizes).replace(/,"/g, ',\n"')}\n`);
  console.log(`${version}: ${FILES.length} files`);
}
