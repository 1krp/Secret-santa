export function normalizePersonalCode(value) {
  return String(value ?? '').normalize('NFKC').replace(/\s+/gu, '').toLocaleLowerCase('sv-SE');
}

export function personalCodePrefix(value) {
  const code = normalizePersonalCode(value);
  return /^\p{L}+\d{3}$/u.test(code) ? code.slice(0, -3) : null;
}

export function validatePersonalCodes(codes, people) {
  if (!codes || typeof codes !== 'object' || Array.isArray(codes)) throw new Error('Personliga koder saknas. Kör npm run codes först.');
  const prefixes = new Set();
  for (const person of people) {
    const prefix = personalCodePrefix(codes[person.id]);
    if (!prefix || prefix !== normalizePersonalCode(person.name)) throw new Error('Varje personlig kod ska bestå av deltagarens namn och exakt tre siffror.');
    if (prefixes.has(prefix)) throw new Error('Personliga koder behöver ha olika namn som prefix.');
    prefixes.add(prefix);
  }
}
