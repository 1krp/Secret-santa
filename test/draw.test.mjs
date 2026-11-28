import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvent, deriveKey, unseal, drawNames, validateConfig } from '../scripts/lib.mjs';

const fixture = () => ({ id: 'test-2026', title: 'Testjul', year: 2026, budget: null, currency: 'SEK', exchangeDate: null, exclusions: [], participants: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => ({ id, name: id.toUpperCase(), wishes: { love: '', enjoy: '', avoid: '' } })) });
const password = 'test-password-never-used-for-the-family';
async function assignments(event, pass = password) {
  const key = await deriveKey(pass, event.crypto.salt);
  const payload = await unseal(event.payload, key);
  return Object.fromEntries(await Promise.all(payload.participants.map(async p => [p.id, await unseal(p.assignment, key)])));
}
test('each person gives and receives exactly once, never themselves', () => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = drawNames(fixture());
    assert.equal(Object.keys(result).length, 7);
    assert.equal(new Set(Object.values(result)).size, 7);
    for (const [giver, recipient] of Object.entries(result)) assert.notEqual(giver, recipient);
  }
});
test('couple exclusions apply in both directions', () => {
  const config = fixture(); config.exclusions = [['a', 'b'], ['c', 'd']];
  for (let attempt = 0; attempt < 40; attempt++) {
    const result = drawNames(config);
    assert.notEqual(result.a, 'b'); assert.notEqual(result.b, 'a'); assert.notEqual(result.c, 'd'); assert.notEqual(result.d, 'c');
  }
});

test('a fixed giver keeps their recipient while all other gifts remain unique', () => {
  const config = fixture(); config.fixedAssignments = [['a', 'e']]; config.exclusions = [['c', 'd']];
  for (let attempt = 0; attempt < 60; attempt++) {
    const result = drawNames(config);
    assert.equal(result.a, 'e');
    assert.equal(new Set(Object.values(result)).size, config.participants.length);
    for (const [giver, recipient] of Object.entries(result)) assert.notEqual(giver, recipient);
    assert.notEqual(result.c, 'd'); assert.notEqual(result.d, 'c');
  }
});

test('fixed assignments reject self-pairing, unknown identities and duplicate givers or recipients', () => {
  for (const fixedAssignments of [[['a', 'a']], [['a', 'missing']], [['a', 'b'], ['a', 'c']], [['a', 'c'], ['b', 'c']]]) {
    const config = fixture(); config.fixedAssignments = fixedAssignments;
    assert.throws(() => validateConfig(config), /fast/);
  }
  const config = fixture(); config.fixedAssignments = [['a', 'b']]; config.exclusions = [['b', 'a']];
  assert.throws(() => validateConfig(config), /konflikt/);
});

test('an impossible fixed assignment set cannot leave the final person drawing themselves', () => {
  const config = fixture(); config.participants = config.participants.slice(0, 3); config.fixedAssignments = [['a', 'b'], ['b', 'a']];
  assert.throws(() => drawNames(config), /går inte att lotta/);
});

test('a fully fixed valid cycle is supported', () => {
  const config = fixture(); const ids = config.participants.map(person => person.id);
  config.fixedAssignments = ids.map((id, index) => [id, ids[(index + 1) % ids.length]]);
  assert.deepEqual(drawNames(config), Object.fromEntries(config.fixedAssignments));
});

test('fixed assignments survive metadata updates and changing them requires an explicit redraw', async () => {
  const config = fixture(); config.fixedAssignments = [['a', 'b']];
  const first = await createEvent(config, password);
  assert.equal((await assignments(first)).a, 'b');
  config.budget = 400;
  const updated = await createEvent(config, password, first);
  assert.deepEqual(await assignments(updated), await assignments(first));
  assert.equal(updated.drawId, first.drawId);
  config.fixedAssignments = [['a', 'c']];
  await assert.rejects(createEvent(config, password, updated), /--redraw/);
  const redrawn = await createEvent(config, password, updated, true);
  assert.equal((await assignments(redrawn)).a, 'c');
  assert.notEqual(redrawn.drawId, first.drawId);
});
test('impossible exclusions fail rather than looping forever', () => {
  const config = fixture(); config.participants = config.participants.slice(0, 2); config.exclusions = [['a', 'b']];
  assert.throws(() => drawNames(config), /går inte att lotta/);
});
test('duplicate identities and invalid exclusions are rejected', () => {
  const config = fixture(); config.participants[1].id = 'a'; assert.throws(() => validateConfig(config), /unika/);
  const invalid = fixture(); invalid.exclusions = [['a', 'missing']]; assert.throws(() => validateConfig(invalid), /undantag/);
});
test('encrypted draw rejects a wrong password and modified ciphertext', async () => {
  const event = await createEvent(fixture(), password);
  const wrongKey = await deriveKey('wrong-password', event.crypto.salt);
  await assert.rejects(unseal(event.payload, wrongKey));
  const key = await deriveKey(password, event.crypto.salt);
  const tampered = structuredClone(event.payload);
  const bytes = Buffer.from(tampered.ciphertext, 'base64'); bytes[0] ^= 1; tampered.ciphertext = bytes.toString('base64');
  await assert.rejects(unseal(tampered, key));
  assert.equal(Object.keys(await assignments(event)).length, 7);
});
test('updating budget, date and wishes preserves every pairing and draw identity', async () => {
  const config = fixture(); const first = await createEvent(config, password);
  const before = await assignments(first);
  config.budget = 250; config.exchangeDate = '2026-12-24'; config.participants[0].wishes.love = 'En bok';
  const updated = await createEvent(config, password, first);
  assert.equal(updated.drawId, first.drawId); assert.deepEqual(await assignments(updated), before);
  assert.notEqual(updated.payload.ciphertext, first.payload.ciphertext);
});
test('changing the shared password preserves the pairings', async () => {
  const config = fixture(); const first = await createEvent(config, password);
  const nextPassword = 'another-test-password';
  const changed = await createEvent(config, nextPassword, first, false, password);
  assert.deepEqual(await assignments(changed, nextPassword), await assignments(first));
  assert.equal(changed.drawId, first.drawId);
});
test('roster changes and wrong passwords cannot silently replace an existing draw', async () => {
  const config = fixture(); const first = await createEvent(config, password);
  await assert.rejects(createEvent(config, 'wrong-password', first), /matchar inte/);
  config.participants.push({ id: 'h', name: 'H' });
  await assert.rejects(createEvent(config, password, first), /--redraw/);
  const replacement = await createEvent(config, password, first, true);
  assert.notEqual(replacement.drawId, first.drawId); assert.equal(Object.keys(await assignments(replacement)).length, 8);
});
