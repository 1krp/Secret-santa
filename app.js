import { createGame } from './game.js';
import { createScratch } from './scratch.js';
import { startWinter } from './winter.js';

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
let event, family, key, currentPerson, recipient, pendingPerson, scratch;
let previousGameView = 'people';
let backgroundViewing = false, backgroundScrollY = 0;
let introTimer = null;
const sessionKey = () => `julhemligt:${event.eventId}:session`;
const introKey = () => `julhemligt:${event.eventId}:intro`;
const personKey = () => `julhemligt:${event.eventId}:${event.drawId}:person`;
const game = createGame({ store, onFinish: () => {} });

async function decrypt(envelope, withKey = key) {
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(envelope.iv) }, withKey, fromBase64(envelope.ciphertext));
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function passwordKey(password) {
  const material = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: fromBase64(event.crypto.salt), iterations: event.crypto.iterations, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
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
function renderPeople() {
  $('#ticket-year').textContent = `JULEN ${family.year}`;
  $('#people-grid').replaceChildren(...family.participants.map(person => {
    const button = safeText('button', '', 'person-card');
    button.type = 'button';
    const avatar = safeText('span', person.name.slice(0, 1), 'person-avatar'); avatar.setAttribute('aria-hidden', 'true');
    const name = safeText('strong', person.name, 'person-label');
    const star = safeText('span', '✧', 'person-star'); star.setAttribute('aria-hidden', 'true');
    button.append(avatar, name, star);
    button.addEventListener('click', () => confirmPerson(person));
    return button;
  }));
  renderDetails($('#people-details'));
}
function confirmPerson(person) {
  pendingPerson = person;
  $('#dialog-avatar').textContent = person.name.slice(0, 1);
  $('#identity-title').textContent = `Är du verkligen ${person.name}?`;
  $('#confirm-identity').textContent = `Ja, jag är ${person.name}`;
  $('#identity-dialog').showModal();
  $('#confirm-identity').focus();
}
async function openTicket(person) {
  currentPerson = person;
  store.set(personKey(), person.id);
  const recipientId = await decrypt(person.assignment);
  recipient = family.participants.find(p => p.id === recipientId);
  if (!recipient) throw new Error('Din sparade biljett kunde inte hittas.');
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
      showView('people');
      return;
    }
    const first = elapsed < 5000;
    const message = first
      ? 'Välkommen till årets secret santa tilldelning'
      : 'Välj ditt namn för att få reda på vem du har blivit tilldelad';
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
  renderPeople();
  const pendingIntro = store.get(introKey(), true);
  if (introduction || pendingIntro !== null) {
    const savedStart = Number(pendingIntro);
    const startedAt = introduction || !Number.isFinite(savedStart) ? Date.now() : savedStart;
    store.set(introKey(), String(startedAt), true);
    store.remove(personKey());
    currentPerson = null;
    recipient = null;
    game.setPlayer('family', event.eventId);
    playIntroduction(startedAt);
    return;
  }
  const remembered = family.participants.find(p => p.id === store.get(personKey()));
  if (remembered) await openTicket(remembered); else showView('people');
  game.setPlayer(remembered?.id || 'family', event.eventId);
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
  store.remove(sessionKey(), true); key = null; family = null; currentPerson = null; recipient = null;
  scratch?.destroy(); $('#recipient-name').textContent = ''; $('#reveal-message').textContent = ''; $('#identity-pill').textContent = '';
  showView('login');
});
let dialogClosing = null;
function closeDialog() {
  if (dialogClosing) return dialogClosing;
  pendingPerson = null;
  const dialog = $('#identity-dialog');
  dialogClosing = (async () => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const animation = dialog.animate([{ opacity: 1, transform: 'translateY(0) scale(1)' }, { opacity: 0, transform: 'translateY(12px) scale(.94)' }], { duration: 160, easing: 'ease-in', fill: 'forwards' });
      await animation.finished.catch(() => {}); dialog.close(); animation.cancel();
    } else dialog.close();
  })().finally(() => { dialogClosing = null; });
  return dialogClosing;
}
$('#close-dialog').addEventListener('click', closeDialog); $('#cancel-identity').addEventListener('click', closeDialog);
$('#identity-dialog').addEventListener('cancel', e => { e.preventDefault(); closeDialog(); });
$('#identity-dialog').addEventListener('click', e => { if (e.target === $('#identity-dialog')) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog(); } });
$('#confirm-identity').addEventListener('click', async () => {
  const person = pendingPerson; await closeDialog(); if (!person) return;
  try { await openTicket(person); game.setPlayer(person.id, event.eventId); } catch (error) { fatal(error); }
});
$('#switch-person').addEventListener('click', () => { store.remove(personKey()); currentPerson = null; recipient = null; showView('people'); game.setPlayer('family', event.eventId); });
$('#reveal-button').addEventListener('click', () => revealTicket(true));
$('#scratch-again').addEventListener('click', async () => {
  if (!currentPerson) return;
  try {
    await openTicket(currentPerson);
    $('#scratch-wrap').scrollIntoView({ block: 'center', behavior: 'instant' });
    $('#scratch-canvas').focus({ preventScroll: true });
  } catch (error) { fatal(error); }
});
$('#home-link').addEventListener('click', () => { if (currentPerson) showView('ticket'); else showView('people'); });
function openGame() {
  if (!family || !key) return;
  previousGameView = currentPerson ? 'ticket' : 'people'; showView('game'); game.show();
}
$('#game-link').addEventListener('click', openGame); document.querySelectorAll('.open-game').forEach(button => button.addEventListener('click', openGame));
$('#game-back').addEventListener('click', () => showView(previousGameView));
$('#leaderboard-choose-person').addEventListener('click', () => showView('people'));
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
    if (event.schemaVersion !== 1) throw new Error('Lottningen har ett format som sidan inte känner igen.');
    const saved = store.get(sessionKey(), true);
    if (saved) {
      try { key = await crypto.subtle.importKey('raw', fromBase64(saved), 'AES-GCM', true, ['decrypt']); await afterUnlock(); return; }
      catch { store.remove(sessionKey(), true); key = null; family = null; }
    }
    showView('login', false);
  } catch (error) { fatal(error); }
}
init();
