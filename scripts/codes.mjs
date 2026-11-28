import { readFile, writeFile } from 'node:fs/promises';
import { randomInt } from 'node:crypto';
import { normalizePersonalCode, validatePersonalCodes } from '../personal-codes.js';

const config = JSON.parse(await readFile(new URL('../family.config.json', import.meta.url), 'utf8'));
const target = new URL('../.personal-codes.json', import.meta.url);
let codes;
try { codes = JSON.parse(await readFile(target, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
if (!codes) {
  codes = Object.fromEntries(config.participants.map(person => [person.id, `${normalizePersonalCode(person.name)}${String(randomInt(1000)).padStart(3, '0')}`]));
  validatePersonalCodes(codes, config.participants);
  await writeFile(target, `${JSON.stringify(codes, null, 2)}\n`, { flag: 'wx' });
}
validatePersonalCodes(codes, config.participants);
const list = [`Secret santa ${config.year} – personliga koder`, 'Dela bara varje kod med rätt person. Publicera inte denna lista.', '', ...config.participants.map(person => `${person.name}: ${codes[person.id]}`), ''].join('\n');
await writeFile(new URL('../personliga-koder.txt', import.meta.url), list);
console.log('Personliga koder klara. Den privata listan finns i personliga-koder.txt. Koderna skrivs inte ut och ska inte läggas på GitHub.');
