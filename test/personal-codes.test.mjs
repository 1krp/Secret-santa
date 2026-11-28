import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvent, deriveKey, seal, unseal } from '../scripts/lib.mjs';
import { normalizePersonalCode, personalCodePrefix, validatePersonalCodes } from '../personal-codes.js';

const config = () => ({ id: 'private-code-test', title: 'Test', year: 2026, budget: 400, currency: 'SEK', exchangeDate: '2026-12-24', exclusions: [], participants: [{ id: 'alpha', name: 'Alpha' }, { id: 'beta', name: 'Beta' }, { id: 'gamma', name: 'Gamma' }] });
const codes = { alpha: 'alpha101', beta: 'beta202', gamma: 'gamma303' };
const password = 'test-family-password';
async function readPairs(event, personalCodes) {
  const familyKey = event.schemaVersion === 3 ? null : await deriveKey(password, event.crypto.salt);
  const family = event.schemaVersion === 3 ? event.family : await unseal(event.payload, familyKey);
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
  assert.equal(next.schemaVersion, 3);
  assert.equal(next.drawId, previous.drawId);
  assert.deepEqual(await readPairs(next, codes), await readPairs(previous));
  for (const value of Object.values(codes)) assert.equal(JSON.stringify(next).includes(value), false);
});
test('personal codes work without a shared password and only decrypt their own ticket', async () => {
  const family = { ...config(), personalCodesEnabled: true };
  const event = await createEvent(family, undefined, undefined, false, undefined, { personalCodes: codes });
  assert.equal(event.schemaVersion, 3);
  assert.equal(event.payload, undefined);
  assert.equal(event.crypto.salt, undefined);
  const familyKey = await deriveKey(password, 'bGVnYWN5LXRlc3Qtc2FsdA==');
  const person = event.family.participants.find(person => person.id === 'alpha');
  await assert.rejects(unseal(person.assignment, familyKey));
  await assert.rejects(unseal(person.assignment, await deriveKey('alpha999', person.access.salt)));
  await assert.rejects(unseal(person.assignment, await deriveKey(codes.beta, person.access.salt)));
  assert.ok(await unseal(person.assignment, await deriveKey(codes.alpha, person.access.salt)));
});
test('removing the shared password from a version 2 event preserves all recipients and codes', async () => {
  const family = { ...config(), personalCodesEnabled: true };
  const source = await createEvent(family, undefined, undefined, false, undefined, { personalCodes: codes });
  const salt = 'bGVnYWN5LXRlc3Qtc2FsdA==';
  const previous = { ...source, schemaVersion: 2, crypto: { salt, iterations: source.crypto.iterations }, payload: await seal(source.family, await deriveKey(password, salt)) };
  delete previous.family;
  await assert.rejects(createEvent(family, undefined, previous, false, undefined, { personalCodes: codes }), /matchar inte/);
  const next = await createEvent(family, undefined, previous, false, password, { personalCodes: codes });
  assert.equal(next.drawId, previous.drawId);
  assert.deepEqual(await readPairs(next, codes), await readPairs(previous, codes));
  for (const value of Object.values(codes)) assert.equal(JSON.stringify(next).includes(value), false);
});
test('metadata changes retain personal codes and fixed recipients', async () => {
  const family = { ...config(), personalCodesEnabled: true, fixedAssignments: [['alpha', 'beta']] };
  const first = await createEvent(family, undefined, undefined, false, undefined, { personalCodes: codes });
  family.budget = 450;
  const next = await createEvent(family, undefined, first, false, undefined, { personalCodes: codes });
  assert.equal(next.drawId, first.drawId);
  assert.deepEqual(await readPairs(next, codes), await readPairs(first, codes));
  assert.equal((await readPairs(next, codes)).alpha, 'beta');
  await assert.rejects(createEvent(family, undefined, next), /Personliga koder/);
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
