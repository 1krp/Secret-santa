export const scoreKey = (eventId, personId) => `julhemligt:${eventId}:best:${personId}`;

export function readLeaderboard(store, eventId, people) {
  return people.map(person => {
    const saved = store.get(scoreKey(eventId, person.id));
    const value = saved === null ? null : Number(saved);
    const score = Number.isSafeInteger(value) && value >= 0 ? value : null;
    return { id: person.id, name: person.name, score };
  }).sort((a, b) => {
    if (a.score === null && b.score !== null) return 1;
    if (a.score !== null && b.score === null) return -1;
    return (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name, 'sv');
  }).map((entry, index, sorted) => ({
    ...entry,
    rank: entry.score === null ? null : sorted.findIndex(row => row.score === entry.score) + 1
  }));
}

export function recordScore(store, eventId, personId, score) {
  if (!Number.isSafeInteger(score) || score < 0) return false;
  const key = scoreKey(eventId, personId);
  const saved = store.get(key);
  const previous = saved === null ? null : Number(saved);
  if (Number.isSafeInteger(previous) && previous >= score) return false;
  store.set(key, String(score));
  return true;
}
