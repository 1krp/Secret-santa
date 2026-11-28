import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvent, deriveKey, unseal } from '../scripts/lib.mjs';
import { normalizePersonalCode, personalCodePrefix, validatePersonalCodes } from '../personal-codes.js';

const config = () => ({ id: 'private-code-test', title: 'Test', year: 2026, budget: 400, currency: 'SEK', exchangeDate: '2026-12-24', exclusions: [], participants: [{ id: 'alpha', name: 'Alpha' }, { id: 'beta', name: 'Beta' }, { id: 'gamma', name: 'Gamma' }] });
const codes = { alpha: 'alpha101', beta: 'beta202', gamma: 'gamma303' };
const password = 'test-family-password';
async function readPairs(event, personalCodes) {
  const familyKey = await deriveKey(password, event.crypto.salt);
  const family = await unseal(event.payload, familyKey);
  return Object.fromEntries(await Promise.all(family.participants.map(async person => [person.id, await unseal(person.assignment, person.access ? await deriveKey(normalizePersonalCode(personalCodes[person.id]), person.access.salt) : familyKey)])));
}

test('codes accept case and spacing differences while preserving leading zeros', () => {
  assert.equal(normalizePersonalCode('  Åsa 007 '), 'åsa007');
  assert.equal(personalCodePrefix(' ALPHA 001 '), 'alpha');
  assert.equal(personalCodePrefix('alpha12'), null);
  assert.equal(personalCodePrefix('alpha1234'), null);
});
test('each participant needs a correctly formatted private code', () => {
  assert.doesNotThrow(() => validatePersonalCodes(codes, config().participants));
  assert.throws(() => validatePersonalCodes({ ...codes, alpha: 'alpha12' }, config().participants));
  assert.throws(() => validatePersonalCodes({ ...codes, beta: undefined }, config().participants));
  assert.throws(() => validatePersonalCodes({ ...codes, beta: 'alpha999' }, config().participants));
});
test('migrating to personal codes preserves the draw and every recipient', async () => {
  const family = config();
  const previous = await createEvent(family, password);
  family.personalCodesEnabled = true;
  const next = await createEvent(family, password, previous, false, password, { personalCodes: codes });
  assert.equal(next.schemaVersion, 2);
  assert.equal(next.drawId, previous.drawId);
  assert.deepEqual(await readPairs(next, codes), await readPairs(previous));
  for (const value of Object.values(codes)) assert.equal(JSON.stringify(next).includes(value), false);
});
test('only the correct personal code decrypts its ticket, not the family key or another code', async () => {
  const family = { ...config(), personalCodesEnabled: true };
  const event = await createEvent(family, password, undefined, false, password, { personalCodes: codes });
  const familyKey = await deriveKey(password, event.crypto.salt);
  const payload = await unseal(event.payload, familyKey);
  const person = payload.participants.find(person => person.id === 'alpha');
  await assert.rejects(unseal(person.assignment, familyKey));
  await assert.rejects(unseal(person.assignment, await deriveKey('alpha999', person.access.salt)));
  await assert.rejects(unseal(person.assignment, await deriveKey(codes.beta, person.access.salt)));
  assert.ok(await unseal(person.assignment, await deriveKey(codes.alpha, person.access.salt)));
});
test('metadata changes retain personal codes and fixed recipients', async () => {
  const family = { ...config(), personalCodesEnabled: true, fixedAssignments: [['alpha', 'beta']] };
  const first = await createEvent(family, password, undefined, false, password, { personalCodes: codes });
  family.budget = 450;
  const next = await createEvent(family, password, first, false, password, { personalCodes: codes });
  assert.equal(next.drawId, first.drawId);
  assert.deepEqual(await readPairs(next, codes), await readPairs(first, codes));
  assert.equal((await readPairs(next, codes)).alpha, 'beta');
  await assert.rejects(createEvent(family, password, next), /Personliga koder/);
});
test('a personal code can be changed without redrawing when its previous code is supplied', async () => {
  const family = { ...config(), personalCodesEnabled: true };
  const first = await createEvent(family, password, undefined, false, password, { personalCodes: codes });
  const updatedCodes = { ...codes, alpha: 'alpha404' };
  const next = await createEvent(family, password, first, false, password, { personalCodes: updatedCodes, previousPersonalCodes: codes });
  assert.deepEqual(await readPairs(next, updatedCodes), await readPairs(first, codes));
  assert.equal(next.drawId, first.drawId);
  await assert.rejects(readPairs(next, codes));
});
