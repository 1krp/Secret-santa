import test from 'node:test';
import assert from 'node:assert/strict';
import { readLeaderboard, recordScore, scoreKey } from '../scores.js';

const participants = [{ id: 'a', name: 'Anna' }, { id: 'o', name: 'Örjan' }, { id: 'e', name: 'Erik' }, { id: 'z', name: 'Zara' }];
function storage() {
  const values = new Map();
  return { get: key => values.get(key) ?? null, set: (key, value) => values.set(key, value) };
}
test('an empty leaderboard lists the family without pretending they have played', () => {
  const rows = readLeaderboard(storage(), 'test', participants);
  assert.deepEqual(rows.map(p => p.name), ['Anna', 'Erik', 'Zara', 'Örjan']);
  assert.ok(rows.every(p => p.score === null && p.rank === null));
});
test('personal records are sorted highest first and ties share a rank', () => {
  const store = storage();
  recordScore(store, 'test', 'a', 150); recordScore(store, 'test', 'e', 150); recordScore(store, 'test', 'o', 100);
  const rows = readLeaderboard(store, 'test', participants);
  assert.deepEqual(rows.map(p => [p.id, p.rank, p.score]), [['a', 1, 150], ['e', 1, 150], ['o', 3, 100], ['z', null, null]]);
});
test('a lower result never overwrites a record, while a completed zero counts as played', () => {
  const store = storage();
  assert.equal(recordScore(store, 'test', 'a', 0), true);
  assert.equal(recordScore(store, 'test', 'a', 100), true);
  assert.equal(recordScore(store, 'test', 'a', 50), false);
  assert.equal(recordScore(store, 'test', 'a', 100), false);
  assert.equal(readLeaderboard(store, 'test', participants)[0].score, 100);
  assert.equal(recordScore(store, 'test', 'z', 0), true);
  assert.equal(readLeaderboard(store, 'test', participants).find(p => p.id === 'z').score, 0);
});
test('different Christmas events have independent scores and invalid values are ignored', () => {
  const store = storage(); recordScore(store, '2026', 'a', 200);
  assert.equal(readLeaderboard(store, '2027', participants).find(p => p.id === 'a').score, null);
  assert.equal(recordScore(store, '2026', 'a', -2), false);
  assert.equal(recordScore(store, '2026', 'a', 1.5), false);
  store.set(scoreKey('2026', 'o'), 'not-a-score'); store.set(scoreKey('2026', 'e'), '-100');
  const rows = readLeaderboard(store, '2026', participants);
  assert.equal(rows.find(p => p.id === 'o').score, null); assert.equal(rows.find(p => p.id === 'e').score, null);
});
