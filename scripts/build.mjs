import { readFile, writeFile, mkdir, copyFile, cp, rm } from 'node:fs/promises';
import { fingerprint, validateConfig } from './lib.mjs';
const root = new URL('../', import.meta.url);
const config = JSON.parse(await readFile(new URL('family.config.json', root), 'utf8'));
validateConfig(config);
let event;
try { event = JSON.parse(await readFile(new URL('data/event.json', root), 'utf8')); }
catch { throw new Error('Ingen sparad lottning finns. Kör npm run draw:demo eller npm run draw först.'); }
if (event.configFingerprint !== fingerprint(config)) throw new Error('Familjeuppgifterna har ändrats. Kör npm run draw (eller draw:demo) före bygget.');
await mkdir(new URL('dist/', root), { recursive: true });
for (const file of ['index.html', 'styles.css', 'app.js', 'scratch.js', 'winter.js', 'personal-codes.js', 'favicon.svg']) await copyFile(new URL(file, root), new URL(`dist/${file}`, root));
// Changed entry files get new URLs, so returning visitors fetch the latest code.
const versions = Object.fromEntries(await Promise.all(['app.js', 'styles.css'].map(async file => [file, fingerprint(await readFile(new URL(file, root), 'utf8')).slice(0, 12)])));
const indexTarget = new URL('dist/index.html', root);
const html = (await readFile(indexTarget, 'utf8')).replace(/(\.\/(?:app\.js|styles\.css))(?:\?[^"']*)?(?=["'])/g, (_, path) => `${path}?v=${versions[path.slice(2)]}`);
await writeFile(indexTarget, html);
for (const removed of ['game.js', 'scores.js']) await rm(new URL(`dist/${removed}`, root), { force: true });
await cp(new URL('data/', root), new URL('dist/data/', root), { recursive: true });
await cp(new URL('assets/', root), new URL('dist/assets/', root), { recursive: true });
console.log('Klart! dist/ är redo för GitHub Pages. Lottningen är oförändrad.');
