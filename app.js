import { createGame } from './game.js?v=personal-codes-1';
import { createScratch } from './scratch.js';
import { startWinter } from './winter.js';
import { normalizePersonalCode, personalCodePrefix } from './personal-codes.js';

startWinter(document.querySelector('#winter-canvas'));

const $ = selector => document.querySelector(selector);
const utf8 = new TextEncoder();
const fromBase64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const toBase64 = value => btoa(String.fromCharCode(...new Uint8Array(value)));
const store = {
  get(key, session = false) { try { return (session ? sessionStorage : localStorage).getItem(key); } catch { return null; } },
  set(key, value, session = false) { try { (session ? sessionStorage : localStorage).setItem(key, value); } catch { /* The site also works without storage. */ } },
  remove(key, session = false) { try { (session ? sessionStorage : localStorage).removeItem(key); } catch { /* Storage may be disabled. */ } }
};
let event, family, key, personalKey, currentPerson, recipient, scratch;
let previousGameView = 'code';
let backgroundViewing = false, backgroundScrollY = 0;
let introTimer = null;
const sessionKey = () => `julhemligt:${event.eventId}:session`;
const introKey = () => `julhemligt:${event.eventId}:intro`;
const personKey = () => `julhemligt:${event.eventId}:${event.drawId}:person`;
const personalSessionKey = () => `julhemligt:${event.eventId}:${event.drawId}:personal-access`;
const game = createGame({ store, onFinish: () => {} });

async function decrypt(envelope, withKey = key) {
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(envelope.iv) }, withKey, fromBase64(envelope.ciphertext));
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function passwordKey(password, salt = event.crypto.salt) {
  const material = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: fromBase64(salt), iterations: event.crypto.iterations, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}
function showView(name, focus = true) {
  clearTimeout(introTimer);
  introTimer = null;
  setBackgroundViewing(false);
  game.stop();
  document.body.classList.toggle('intro-playing', name === 'intro');
  document.querySelectorAll('.view').forEach(view => { view.hidden = view.id !== `${name}-view`; });
  $('#loading').hidden = true;
  const unlocked = Boolean(family && key);
  const controlsVisible = unlocked && name !== 'intro';
  $('#home-link').hidden = !controlsVisible;
  $('#game-link').hidden = !controlsVisible;
  $('#logout').hidden = !controlsVisible;
  $('#background-toggle').hidden = !controlsVisible || name === 'login' || name === 'error';
  if (name === 'code') {
    $('#personal-code').value = ''; $('#personal-code').type = 'password';
    $('#personal-code-error').textContent = '';
    $('#toggle-personal-code').setAttribute('aria-label', 'Visa personlig kod');
    $('#toggle-personal-code').setAttribute('aria-pressed', 'false');
  }
  if (focus) { $('#main').focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: 'instant' }); }
}
function setBackgroundViewing(visible) {
  if (visible === backgroundViewing || (visible && (!family || !key || document.body.classList.contains('intro-playing')))) return;
  const toggle = $('#background-toggle');
  if (visible) {
    backgroundScrollY = window.scrollY;
    game.pause();
    toggle.focus({ preventScroll: true });
    $('#celebration').replaceChildren();
  }
  backgroundViewing = visible;
  document.body.classList.toggle('background-viewing', visible);
  for (const selector of ['#site-header', '#main']) $(selector).inert = visible;
  toggle.setAttribute('aria-pressed', String(visible));
  toggle.title = visible ? 'Visa sidans innehåll igen (Esc)' : 'Dölj innehållet och se familjens julkollage';
  $('#background-toggle-label').textContent = visible ? 'Visa sidan' : 'Visa bakgrunden';
  if (!visible) window.scrollTo({ top: backgroundScrollY, behavior: 'instant' });
}
function safeText(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}
function budgetText() {
  if (family.budget === null) return 'Bestäms snart';
  const amount = new Intl.NumberFormat('sv-SE', { style: 'currency', currency: family.currency, maximumFractionDigits: 0 }).format(family.budget);
  return family.budgetApproximate ? `ca ${amount}` : amount;
}
function dateText() {
  if (!family.exchangeDate) return 'Bestäms snart';
  if (family.exchangeDate.slice(5) === '12-24') return 'Julafton';
  return new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'long', timeZone: 'Europe/Stockholm' }).format(new Date(`${family.exchangeDate}T12:00:00Z`));
}
function renderDetails(container) {
  const items = [
    ['♧', 'JULKLAPPSBUDGET', budgetText()],
    ['✧', 'VI BYTER JULKLAPPAR', dateText(), [family.exchangeTime, family.location].filter(Boolean).join(' · ')],
    ['♡', 'EN LITEN PÅMINNELSE', 'Håll det hemligt']
  ];
  container.replaceChildren(...items.map(([symbol, title, value, note]) => {
    const card = safeText('div', '', 'detail');
    const icon = safeText('span', symbol, 'detail-symbol'); icon.setAttribute('aria-hidden', 'true');
    const content = document.createElement('div');
    content.append(safeText('small', title), safeText('strong', value));
    if (note) content.append(safeText('small', note, 'subdetail'));
    card.append(icon, content); return card;
  }));
}
function renderFamilyDetails() {
  $('#ticket-year').textContent = `JULEN ${family.year}`;
  renderDetails($('#code-details'));
}
function showCodeEntry() {
  store.remove(personalSessionKey(), true);
  store.remove(personKey());
  personalKey = null; currentPerson = null; recipient = null;
  $('#personal-code').value = ''; $('#personal-code-error').textContent = '';
  showView('code'); game.setPlayer('family', event.eventId);
}
async function openTicket(person, ticketKey = personalKey) {
  if (!ticketKey) { showCodeEntry(); return; }
  const recipientId = await decrypt(person.assignment, ticketKey);
  const assigned = family.participants.find(p => p.id === recipientId);
  if (!assigned) throw new Error('Din sparade biljett kunde inte hittas.');
  currentPerson = person; personalKey = ticketKey; recipient = assigned;
  store.set(personKey(), person.id);
  store.set(personalSessionKey(), JSON.stringify({ personId: person.id, salt: person.access.salt, key: toBase64(await crypto.subtle.exportKey('raw', ticketKey)) }), true);
  $('#identity-pill').textContent = `Du är ${person.name}`;
  $('#recipient-name').textContent = recipient.name;
  $('#recipient-underlay').setAttribute('aria-hidden', 'true');
  $('#reveal-details').hidden = true;
  $('#scratch-actions').hidden = false;
  $('#ticket-replay').hidden = true;
  $('#gold-ticket').classList.remove('revealed');
  $('#ticket-heading').replaceChildren(document.createTextNode('En gyllene liten '), safeText('em', 'hemlighet.'));
  $('#ticket-description').textContent = 'Skrapa fram namnet med fingret eller musen. Håll det sedan hemligt!';
  $('#reveal-message').textContent = '';
  renderDetails($('#recipient-details'));
  showView('ticket');
  scratch?.destroy();
  scratch = createScratch($('#scratch-canvas'), () => revealTicket(true));
}
function revealTicket(celebrate) {
  if ($('#gold-ticket').classList.contains('revealed')) return;
  scratch?.finish();
  $('#gold-ticket').classList.add('revealed');
  $('#recipient-underlay').setAttribute('aria-hidden', 'false');
  $('#scratch-canvas').tabIndex = -1;
  $('#scratch-actions').hidden = true;
  $('#ticket-replay').hidden = false;
  $('#reveal-details').hidden = false;
  $('#ticket-heading').replaceChildren(document.createTextNode('Din alldeles egna '), safeText('em', 'julhemlighet.'));
  $('#ticket-description').textContent = 'En person att göra lite extra glad i jul. Hemligheten stannar hos dig.';
  $('#reveal-message').textContent = `${currentPerson.name}, du är hemlig tomte åt ${recipient.name}. God jul!`;
  if (celebrate) {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const colors = ['#a34238', '#bd944c', '#234c3d', '#c9bb8b'];
      for (let i = 0; i < 36; i++) {
        const bit = safeText('span', ['✦', '✧', '▪'][i % 3], 'confetti');
        bit.style.left = `${Math.random() * 100}%`; bit.style.color = colors[i % colors.length];
        bit.style.animationDelay = `${Math.random() * .8}s`; bit.style.fontSize = `${12 + Math.random() * 18}px`;
        $('#celebration').append(bit); bit.addEventListener('animationend', () => bit.remove());
      }
    }
    if (document.activeElement === $('#reveal-button') || document.activeElement === $('#scratch-canvas')) {
      $('#reveal-message').tabIndex = -1; $('#reveal-message').focus({ preventScroll: true });
    }
  }
}
function playIntroduction(startedAt) {
  showView('intro');
  const text = $('#intro-text');
  function advance() {
    if (!family || !key || !document.body.classList.contains('intro-playing')) return;
    const elapsed = Math.max(0, Date.now() - startedAt);
    if (elapsed >= 10000) {
      store.remove(introKey(), true);
      showView('code');
      return;
    }
    const first = elapsed < 5000;
    const message = first
      ? 'Välkommen till årets secret santa tilldelning'
      : 'Skriv din personliga kod för att få reda på vem du har blivit tilldelad';
    if (text.textContent !== message) {
      text.textContent = message;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        text.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 400, easing: 'ease-out' });
      }
    }
    introTimer = setTimeout(advance, (first ? 5000 : 10000) - elapsed);
  }
  advance();
}
async function afterUnlock({ introduction = false } = {}) {
  family = await decrypt(event.payload);
  game.setFamily(family.participants, event.eventId);
  renderFamilyDetails();
  const pendingIntro = store.get(introKey(), true);
  if (introduction || pendingIntro !== null) {
    const savedStart = Number(pendingIntro);
    const startedAt = introduction || !Number.isFinite(savedStart) ? Date.now() : savedStart;
    store.set(introKey(), String(startedAt), true);
    store.remove(personKey());
    store.remove(personalSessionKey(), true);
    personalKey = null;
    currentPerson = null;
    recipient = null;
    game.setPlayer('family', event.eventId);
    playIntroduction(startedAt);
    return;
  }
  const savedAccess = store.get(personalSessionKey(), true);
  if (savedAccess) {
    try {
      const saved = JSON.parse(savedAccess);
      const remembered = family.participants.find(p => p.id === saved.personId && p.access?.salt === saved.salt);
      if (remembered) {
        const ticketKey = await crypto.subtle.importKey('raw', fromBase64(saved.key), 'AES-GCM', true, ['decrypt']);
        await openTicket(remembered, ticketKey);
        game.setPlayer(remembered.id, event.eventId);
        return;
      }
    } catch { /* An expired personal session returns to code entry. */ }
    store.remove(personalSessionKey(), true);
  }
  showCodeEntry();
}
function fatal(error) {
  console.error('Secret santa:', error.message);
  $('#fatal-error').textContent = error.message || 'Sidan kunde inte laddas. Försök igen om en liten stund.';
  showView('error');
}
$('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  if ($('#unlock-button').disabled) return;
  $('#unlock-button').disabled = true; $('#unlock-button').textContent = 'Vi öppnar julen…'; $('#login-error').textContent = '';
  try {
    key = await passwordKey($('#password').value);
    family = await decrypt(event.payload);
    store.set(sessionKey(), toBase64(await crypto.subtle.exportKey('raw', key)), true);
    $('#password').value = '';
    await afterUnlock({ introduction: true });
  } catch (error) {
    key = null; family = null;
    $('#login-error').textContent = 'Psst… det var inte rätt lösenord. Prova igen.';
    $('#password').focus();
  } finally { $('#unlock-button').disabled = false; $('#unlock-button').replaceChildren(document.createTextNode('Fortsätt '), safeText('span', '✧')); }
});
$('#toggle-password').addEventListener('click', () => {
  const visible = $('#password').type === 'password'; $('#password').type = visible ? 'text' : 'password';
  $('#toggle-password').setAttribute('aria-label', visible ? 'Dölj lösenord' : 'Visa lösenord'); $('#toggle-password').setAttribute('aria-pressed', String(visible));
});
$('#logout').addEventListener('click', () => {
  store.remove(introKey(), true);
  store.remove(personalSessionKey(), true);
  store.remove(sessionKey(), true); key = null; personalKey = null; family = null; currentPerson = null; recipient = null;
  $('#personal-code').value = '';
  scratch?.destroy(); $('#recipient-name').textContent = ''; $('#reveal-message').textContent = ''; $('#identity-pill').textContent = '';
  showView('login');
});
$('#personal-code-form').addEventListener('submit', async e => {
  e.preventDefault();
  const button = $('#personal-code-submit');
  if (button.disabled) return;
  button.disabled = true; button.textContent = 'Vi öppnar din biljett…'; $('#personal-code-error').textContent = '';
  try {
    const code = normalizePersonalCode($('#personal-code').value);
    const prefix = personalCodePrefix(code);
    const person = family.participants.find(p => prefix && p.access?.prefix === prefix);
    if (!person) throw new Error('Fel kod.');
    const ticketKey = await passwordKey(code, person.access.salt);
    await openTicket(person, ticketKey);
    $('#personal-code').value = '';
    game.setPlayer(person.id, event.eventId);
  } catch {
    $('#personal-code-error').textContent = 'Koden stämmer inte. Kontrollera koden du har fått och försök igen.';
    $('#personal-code').focus();
  } finally { button.disabled = false; button.textContent = 'Öppna min biljett'; }
});
$('#toggle-personal-code').addEventListener('click', () => {
  const visible = $('#personal-code').type === 'password';
  $('#personal-code').type = visible ? 'text' : 'password';
  $('#toggle-personal-code').setAttribute('aria-label', visible ? 'Dölj personlig kod' : 'Visa personlig kod');
  $('#toggle-personal-code').setAttribute('aria-pressed', String(visible));
});
$('#switch-person').addEventListener('click', showCodeEntry);
$('#reveal-button').addEventListener('click', () => revealTicket(true));
$('#scratch-again').addEventListener('click', async () => {
  if (!currentPerson) return;
  try {
    await openTicket(currentPerson);
    $('#scratch-wrap').scrollIntoView({ block: 'center', behavior: 'instant' });
    $('#scratch-canvas').focus({ preventScroll: true });
  } catch (error) { fatal(error); }
});
$('#home-link').addEventListener('click', () => { if (currentPerson) showView('ticket'); else showView('code'); });
function openGame() {
  if (!family || !key) return;
  previousGameView = currentPerson ? 'ticket' : 'code'; showView('game'); game.show();
}
$('#game-link').addEventListener('click', openGame); document.querySelectorAll('.open-game').forEach(button => button.addEventListener('click', openGame));
$('#game-back').addEventListener('click', () => showView(previousGameView));
$('#leaderboard-enter-code').addEventListener('click', showCodeEntry);
$('#retry').addEventListener('click', () => location.reload());
$('#background-toggle').addEventListener('click', () => setBackgroundViewing(!backgroundViewing));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && backgroundViewing) { e.preventDefault(); setBackgroundViewing(false); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) game.pause(); });

async function init() {
  try {
    if (!globalThis.crypto?.subtle) throw new Error('Öppna sidan via HTTPS eller localhost för att öppna julhemligheten.');
    const response = await fetch('./data/event.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Den sparade lottningen kunde inte laddas. Försök igen om en liten stund.');
    event = await response.json();
    if (event.schemaVersion !== 2) throw new Error('Sidan har uppdaterats med personliga koder. Ladda om sidan för att fortsätta.');
    const saved = store.get(sessionKey(), true);
    if (saved) {
      try { key = await crypto.subtle.importKey('raw', fromBase64(saved), 'AES-GCM', true, ['decrypt']); await afterUnlock(); return; }
      catch { store.remove(sessionKey(), true); key = null; family = null; }
    }
    showView('login', false);
  } catch (error) { fatal(error); }
}
init();
