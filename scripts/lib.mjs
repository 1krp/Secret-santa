import { webcrypto, randomInt, randomUUID, createHash } from 'node:crypto';
import { normalizePersonalCode, personalCodePrefix, validatePersonalCodes } from '../personal-codes.js';

const { subtle } = webcrypto;
export const ITERATIONS = 210000;
const encode = value => Buffer.from(value).toString('base64');
const decode = value => Buffer.from(value, 'base64');
export const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function rosterFingerprint(config) {
  const roster = { id: config.id, people: config.participants.map(p => p.id).sort(), exclusions: (config.exclusions || []).map(pair => [...pair].sort()).sort() };
  if (config.fixedAssignments?.length) roster.fixedAssignments = config.fixedAssignments.map(pair => [...pair]).sort(([a], [b]) => a.localeCompare(b));
  return fingerprint(roster);
}

export function validateConfig(config) {
  if (!config.id || !Number.isInteger(config.year)) throw new Error('Ange id och år i family.config.json.');
  if (!Array.isArray(config.participants) || config.participants.length < 2) throw new Error('Minst två deltagare behövs.');
  const ids = new Set();
  for (const person of config.participants) {
    if (!/^[a-z0-9-]+$/.test(person.id) || !person.name?.trim()) throw new Error('Varje deltagare behöver ett unikt id (a–z, 0–9, bindestreck) och ett namn.');
    if (ids.has(person.id)) throw new Error('Deltagar-id måste vara unika.');
    ids.add(person.id);
  }
  for (const pair of config.exclusions || []) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(id => ids.has(id)) || pair[0] === pair[1]) throw new Error('Varje undantag måste innehålla två olika deltagar-id.');
  }
  const fixed = config.fixedAssignments ?? [];
  if (!Array.isArray(fixed)) throw new Error('Fasta parningar måste vara en lista.');
  const fixedGivers = new Set(), fixedRecipients = new Set();
  const excluded = new Set((config.exclusions || []).flatMap(([a, b]) => [`${a}:${b}`, `${b}:${a}`]));
  for (const pair of fixed) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(id => ids.has(id)) || pair[0] === pair[1]) throw new Error('Varje fast parning måste innehålla två olika deltagar-id.');
    if (fixedGivers.has(pair[0]) || fixedRecipients.has(pair[1])) throw new Error('En deltagare kan bara ge och få en gång i de fasta parningarna.');
    if (excluded.has(`${pair[0]}:${pair[1]}`)) throw new Error('En fast parning står i konflikt med ett undantag.');
    fixedGivers.add(pair[0]); fixedRecipients.add(pair[1]);
  }
  if (config.budget !== null && (!Number.isFinite(config.budget) || config.budget < 0)) throw new Error('Budgeten måste vara ett positivt tal, noll eller null.');
  if (config.exchangeDate !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(config.exchangeDate) || !Number.isFinite(Date.parse(config.exchangeDate)))) throw new Error('Ange ett giltigt datum som ÅÅÅÅ-MM-DD eller null.');
  new Intl.NumberFormat('sv-SE', { style: 'currency', currency: config.currency });
}

function shuffle(array) {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function drawNames(config) {
  validateConfig(config);
  const ids = config.participants.map(p => p.id);
  const forbidden = new Set((config.exclusions || []).flatMap(([a, b]) => [`${a}:${b}`, `${b}:${a}`]));
  const fixed = new Map(config.fixedAssignments || []);
  const reserved = new Set(fixed.values());
  const allowed = (a, b) => a !== b && !forbidden.has(`${a}:${b}`) && (fixed.has(a) ? fixed.get(a) === b : !reserved.has(b));
  // Rejection sampling gives every valid permutation the same chance.
  for (let attempt = 0; attempt < 10000; attempt++) {
    const recipients = shuffle(ids);
    if (ids.every((giver, i) => allowed(giver, recipients[i]))) return Object.fromEntries(ids.map((id, i) => [id, recipients[i]]));
  }
  // A bounded matching algorithm handles heavily restricted families and proves impossibility.
  const owners = new Map();
  function match(giver, seen) {
    for (const recipient of shuffle(ids.filter(id => allowed(giver, id)))) {
      if (seen.has(recipient)) continue;
      seen.add(recipient);
      if (!owners.has(recipient) || match(owners.get(recipient), seen)) {
        owners.set(recipient, giver);
        return true;
      }
    }
    return false;
  }
  for (const giver of shuffle(ids)) if (!match(giver, new Set())) throw new Error('Det går inte att lotta med de här undantagen. Ändra deltagarna eller undantagen.');
  return Object.fromEntries([...owners].map(([recipient, giver]) => [giver, recipient]));
}

export async function deriveKey(password, salt) {
  const material = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt: decode(salt), iterations: ITERATIONS, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function seal(value, key) {
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  return { iv: encode(iv), ciphertext: encode(ciphertext) };
}
export async function unseal(envelope, key) {
  const plaintext = await subtle.decrypt({ name: 'AES-GCM', iv: decode(envelope.iv) }, key, decode(envelope.ciphertext));
  return JSON.parse(new TextDecoder().decode(plaintext));
}

export async function createEvent(config, password, previous, redraw = false, previousPassword = password, options = {}) {
  validateConfig(config);
  const codes = options.personalCodes;
  const usesCodes = config.personalCodesEnabled || previous?.schemaVersion >= 2 || codes;
  if (usesCodes) validatePersonalCodes(codes, config.participants);
  else if (typeof password !== 'string' || password.length < 6) throw new Error('Välj ett lösenord med minst sex tecken.');
  let assignments;
  if (previous && !redraw) {
    if (previous.rosterFingerprint !== rosterFingerprint(config)) throw new Error('Deltagarna, undantagen eller de fasta parningarna har ändrats. Använd --redraw för att uttryckligen göra en ny lottning.');
    let oldKey, oldPayload;
    try {
      if (previous.schemaVersion === 3) oldPayload = previous.family;
      else {
        if (!previousPassword) throw new Error('Det gamla lösenordet behövs för migreringen.');
        oldKey = await deriveKey(previousPassword, previous.crypto.salt);
        oldPayload = await unseal(previous.payload, oldKey);
      }
    }
    catch { throw new Error('Lösenordet matchar inte den sparade lottningen. Ingenting har ändrats.'); }
    const oldCodes = options.previousPersonalCodes || codes;
    try {
      assignments = Object.fromEntries(await Promise.all(oldPayload.participants.map(async p => {
        const ticketKey = p.access ? await deriveKey(normalizePersonalCode(oldCodes?.[p.id]), p.access.salt) : oldKey;
        return [p.id, await unseal(p.assignment, ticketKey)];
      })));
    } catch { throw new Error('De personliga koderna matchar inte de sparade biljetterna. Ingenting har ändrats.'); }
  } else assignments = drawNames(config);
  const salt = codes ? null : encode(webcrypto.getRandomValues(new Uint8Array(16)));
  const key = codes ? null : await deriveKey(password, salt);
  const participants = await Promise.all(config.participants.map(async p => {
    if (!codes) return { ...p, assignment: await seal(assignments[p.id], key) };
    const access = { prefix: personalCodePrefix(codes[p.id]), salt: encode(webcrypto.getRandomValues(new Uint8Array(16))) };
    const ticketKey = await deriveKey(normalizePersonalCode(codes[p.id]), access.salt);
    return { ...p, access, assignment: await seal(assignments[p.id], ticketKey) };
  }));
  return {
    schemaVersion: codes ? 3 : 1,
    eventId: config.id,
    drawId: previous && !redraw ? previous.drawId : randomUUID(),
    configFingerprint: fingerprint(config),
    rosterFingerprint: rosterFingerprint(config),
    crypto: codes ? { iterations: ITERATIONS } : { salt, iterations: ITERATIONS },
    ...(codes ? { family: { ...config, participants } } : { payload: await seal({ ...config, participants }, key) })
  };
}
