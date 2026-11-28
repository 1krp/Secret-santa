import { readFile, mkdir, copyFile, cp } from 'node:fs/promises';
import { fingerprint, validateConfig } from './lib.mjs';
const root = new URL('../', import.meta.url);
const config = JSON.parse(await readFile(new URL('family.config.json', root), 'utf8'));
validateConfig(config);
let event;
try { event = JSON.parse(await readFile(new URL('data/event.json', root), 'utf8')); }
catch { throw new Error('Ingen sparad lottning finns. Kör npm run draw:demo eller npm run draw först.'); }
if (event.configFingerprint !== fingerprint(config)) throw new Error('Familjeuppgifterna har ändrats. Kör npm run draw (eller draw:demo) före bygget.');
await mkdir(new URL('dist/', root), { recursive: true });
for (const file of ['index.html', 'styles.css', 'app.js', 'game.js', 'scores.js', 'scratch.js', 'winter.js', 'personal-codes.js', 'favicon.svg']) await copyFile(new URL(file, root), new URL(`dist/${file}`, root));
await cp(new URL('data/', root), new URL('dist/data/', root), { recursive: true });
await cp(new URL('assets/', root), new URL('dist/assets/', root), { recursive: true });
console.log('Klart! dist/ är redo för GitHub Pages. Lottningen är oförändrad.');
