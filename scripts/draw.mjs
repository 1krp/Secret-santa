import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createEvent } from './lib.mjs';

const config = JSON.parse(await readFile(new URL('../family.config.json', import.meta.url), 'utf8'));
try { process.loadEnvFile('.env.local'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const demo = process.argv.includes('--demo');
if (demo && !config.demo) throw new Error('--demo kan bara användas när demo är true.');
const password = demo ? 'julmys2026' : process.env.SECRET_SANTA_PASSWORD;
if (!config.personalCodesEnabled && !password) throw new Error('Sätt SECRET_SANTA_PASSWORD i .env.local först. Se .env.example.');
let personalCodes, previousPersonalCodes;
if (config.personalCodesEnabled) {
  try { personalCodes = JSON.parse(await readFile(process.env.PERSONAL_CODES_FILE || '.personal-codes.json', 'utf8')); }
  catch { throw new Error('Personliga koder saknas. Kör npm run codes först.'); }
  if (process.env.PREVIOUS_PERSONAL_CODES_FILE) previousPersonalCodes = JSON.parse(await readFile(process.env.PREVIOUS_PERSONAL_CODES_FILE, 'utf8'));
}
const target = new URL('../data/event.json', import.meta.url);
let previous;
try { previous = JSON.parse(await readFile(target, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const event = await createEvent(config, password, previous, process.argv.includes('--redraw'), process.env.PREVIOUS_SECRET_SANTA_PASSWORD || password, { personalCodes, previousPersonalCodes });
await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(target, `${JSON.stringify(event, null, 2)}\n`);
console.log(previous && previous.drawId === event.drawId ? 'Familjeuppgifterna är uppdaterade. Alla lottningar är oförändrade.' : 'Lottningen är sparad och krypterad. Inga parningar visas.');
if (demo && !config.personalCodesEnabled) console.log('Demolösenord: julmys2026');
