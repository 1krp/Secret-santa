import { readLeaderboard, recordScore } from './scores.js';

export function createGame({ store, onFinish }) {
  const $ = selector => document.querySelector(selector);
  const canvas = $('#game-canvas');
  const ctx = canvas.getContext('2d');
  let width = 800, height = 440, player = .5, score = 0, elapsed = 0, spawn = 0;
  let items = [], particles = [], running = false, paused = false, frame, lastTime, bestKey = 'julhemligt:best:family';
  let people = [], eventId = '', personId = null;
  const held = new Set();
  const best = () => Number(store.get(bestKey)) || 0;
  function stats() { $('#game-score').textContent = score; $('#game-time').textContent = Math.max(0, Math.ceil(30 - elapsed)); $('#game-best').textContent = best(); }
  function renderLeaderboard() {
    const standings = readLeaderboard(store, eventId, people);
    const chosen = people.find(person => person.id === personId);
    $('#game-player').textContent = chosen ? `Du spelar som ${chosen.name}` : 'Ange din personliga kod för att spara poängen i topplistan.';
    $('#leaderboard-enter-code').hidden = Boolean(chosen);
    $('#leaderboard-hint').textContent = standings.some(entry => entry.score !== null)
      ? 'Spela en hel omgång för att förbättra din placering.'
      : 'Spela en hel omgång och ta första platsen!';
    $('#leaderboard-rows').replaceChildren(...standings.map(entry => {
      const row = document.createElement('tr'); row.dataset.person = entry.id;
      if (entry.id === personId) { row.classList.add('is-you'); row.setAttribute('aria-current', 'true'); }
      if (entry.rank !== null && entry.rank <= 3) row.classList.add('top-three');
      const rank = document.createElement('td'); rank.className = 'leaderboard-rank'; rank.textContent = entry.rank === null ? '–' : `${entry.rank}.`;
      const name = document.createElement('th'); name.scope = 'row'; name.textContent = entry.name;
      if (entry.id === personId) { const you = document.createElement('span'); you.className = 'you-label'; you.textContent = 'du'; name.append(you); }
      const points = document.createElement('td'); points.className = 'leaderboard-score'; points.textContent = entry.score === null ? 'Inte spelat än' : `${entry.score} poäng`;
      if (entry.score === null) points.classList.add('not-played');
      row.append(rank, name, points); return row;
    }));
  }
  function resize() {
    const rect = canvas.getBoundingClientRect(); if (!rect.width) return;
    width = rect.width; height = rect.height;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); render();
  }
  function pine(x, y, scale, color) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x, y - 70 * scale); ctx.lineTo(x - 30 * scale, y); ctx.lineTo(x + 30 * scale, y); ctx.closePath(); ctx.fill();
    ctx.fillRect(x - 3 * scale, y, 6 * scale, 14 * scale);
  }
  function cookie(item) {
    ctx.save(); ctx.translate(item.x, item.y); ctx.rotate(item.rotation);
    ctx.strokeStyle = '#a96b3e'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(0, 8); ctx.moveTo(-11, -1); ctx.lineTo(11, -1); ctx.moveTo(0, 7); ctx.lineTo(-8, 17); ctx.moveTo(0, 7); ctx.lineTo(8, 17); ctx.stroke();
    ctx.fillStyle = '#b77b48'; ctx.beginPath(); ctx.arc(0, -12, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff4d8'; for (const [x, y, r] of [[-2.7, -13, 1], [2.7, -13, 1], [0, 1, 1.3], [0, 6, 1.3]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = '#fff4d8'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, -11, 3, .2, Math.PI - .2); ctx.stroke(); ctx.restore();
  }
  function coal(item) {
    ctx.save(); ctx.translate(item.x, item.y); ctx.rotate(item.rotation); ctx.fillStyle = '#3e4741'; ctx.beginPath(); ctx.moveTo(-11, -4); ctx.lineTo(-3, -12); ctx.lineTo(9, -8); ctx.lineTo(14, 3); ctx.lineTo(5, 12); ctx.lineTo(-9, 9); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#68716a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-5, -4); ctx.lineTo(3, -6); ctx.lineTo(7, -1); ctx.stroke(); ctx.restore();
  }
  function santa() {
    const x = player * width, y = height - 51;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#d4ddcf'; ctx.beginPath(); ctx.ellipse(0, 38, 36, 7, 0, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = '#3a4b3d'; ctx.fillRect(-17, 23, 13, 12); ctx.fillRect(4, 23, 13, 12);
    ctx.fillStyle = '#a7473b'; ctx.beginPath(); ctx.roundRect(-22, -4, 44, 33, 11); ctx.fill();
    ctx.fillStyle = '#eedcc2'; ctx.beginPath(); ctx.arc(0, -16, 14, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = '#fff9e9'; ctx.beginPath(); ctx.moveTo(-14, -12); ctx.quadraticCurveTo(-12, 19, 0, 19); ctx.quadraticCurveTo(12, 17, 14, -12); ctx.quadraticCurveTo(0, -2, -14, -12); ctx.fill();
    ctx.fillStyle = '#a7473b'; ctx.beginPath(); ctx.moveTo(-15, -24); ctx.quadraticCurveTo(9, -60, 20, -23); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff9e9'; ctx.beginPath(); ctx.roundRect(-17, -27, 34, 7, 3); ctx.fill(); ctx.beginPath(); ctx.arc(20, -23, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#cd8a6a'; ctx.beginPath(); ctx.arc(0, -9, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#283b30'; ctx.beginPath(); ctx.arc(-5, -16, 1.1, 0, Math.PI * 2); ctx.arc(5, -16, 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#bd9459'; ctx.beginPath(); ctx.roundRect(-34, 5, 68, 18, [2, 2, 8, 8]); ctx.fill(); ctx.fillStyle = '#d3b47c'; ctx.fillRect(-36, 4, 72, 5);
    ctx.strokeStyle = '#9a743f'; ctx.lineWidth = 1; for (let i = -24; i < 30; i += 12) { ctx.beginPath(); ctx.moveTo(i, 9); ctx.lineTo(i, 21); ctx.stroke(); }
    ctx.restore();
  }
  function render() {
    ctx.clearRect(0, 0, width, height);
    const gradient = ctx.createLinearGradient(0, 0, 0, height); gradient.addColorStop(0, '#dce6d8'); gradient.addColorStop(1, '#f2f2e6'); ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
    pine(20, height - 24, 1.8, '#c6d5bd'); pine(width - 20, height - 24, 2.2, '#c6d5bd'); pine(width - 75, height - 20, 1.1, '#d2dec9');
    ctx.fillStyle = '#fffdf1'; for (let i = 0; i < 36; i++) { ctx.beginPath(); ctx.arc((i * 173.3 + 30) % width, (i * 81.7 + 20) % height, i % 3 === 0 ? 2 : 1, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#f7f7eb'; ctx.beginPath(); ctx.ellipse(width / 2, height + 80, width, 110, 0, 0, 2 * Math.PI); ctx.fill();
    for (const item of items) item.type === 'cookie' ? cookie(item) : coal(item);
    santa();
    for (const particle of particles) { ctx.globalAlpha = Math.max(0, particle.life); ctx.fillStyle = particle.value > 0 ? '#47613c' : '#a34238'; ctx.font = '600 16px Arial'; ctx.textAlign = 'center'; ctx.fillText(particle.value > 0 ? '+10' : '−15', particle.x, particle.y); } ctx.globalAlpha = 1;
  }
  function end() {
    running = false; paused = false; held.clear();
    const chosen = people.find(person => person.id === personId);
    const record = Boolean(chosen) && recordScore(store, eventId, personId, score);
    renderLeaderboard();
    if (record && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const row = [...$('#leaderboard-rows').rows].find(row => row.dataset.person === personId);
      row?.animate([{ backgroundColor: '#f2dba0', transform: 'scale(1.015)' }, { backgroundColor: '#edf2e5', transform: 'scale(1)' }], { duration: 900, easing: 'ease-out' });
    }
    stats(); $('#game-overlay-title').textContent = record ? 'Nytt rekord, lilla tomte!' : score >= 150 ? 'Julfikat är räddat!' : 'Vilket härligt julbus!';
    $('#game-overlay-copy').textContent = `Du fick ${score} poäng. ${record ? 'Ditt bästa hittills på den här enheten!' : 'Det finns alltid plats för en pepparkaka till.'}`;
    $('#game-start').textContent = 'En gång till'; $('#game-overlay').hidden = false;
    $('#game-live').textContent = `Spelet är slut. Du fick ${score} poäng.${record ? ' Nytt personligt rekord!' : ''}`;
    $('#game-start').focus({ preventScroll: true }); onFinish(score);
  }
  function tick(now) {
    if (!running) return;
    const dt = Math.min((now - lastTime) / 1000, .05); lastTime = now; elapsed += dt;
    if (elapsed >= 30) { end(); return; }
    if (held.has('left')) player -= dt * .85;
    if (held.has('right')) player += dt * .85;
    player = Math.max(38 / width, Math.min(1 - 38 / width, player));
    spawn += dt;
    if (spawn > .52) { spawn = 0; items.push({ x: 30 + Math.random() * (width - 60), y: -25, speed: height * (.2 + Math.random() * .16), type: Math.random() < .2 ? 'coal' : 'cookie', rotation: Math.random() * .8 - .4 }); }
    items = items.filter(item => {
      item.y += item.speed * dt; item.rotation += dt * .35;
      if (Math.abs(item.x - player * width) < 42 && item.y >= height - 53 && item.y < height - 25) {
        const value = item.type === 'cookie' ? 10 : -15; score = Math.max(0, score + value); particles.push({ x: item.x, y: height - 75, value, life: 1 }); return false;
      }
      return item.y < height + 25;
    });
    particles = particles.filter(p => { p.life -= dt * 1.6; p.y -= dt * 30; return p.life > 0; });
    stats(); render(); frame = requestAnimationFrame(tick);
  }
  function start() {
    if (!paused) { elapsed = 0; spawn = 0; score = 0; player = .5; items = []; particles = []; }
    paused = false; running = true; held.clear(); $('#game-overlay').hidden = true; $('#game-live').textContent = 'Spelet har börjat. Fånga pepparkakorna!';
    lastTime = performance.now(); stats(); frame = requestAnimationFrame(tick);
  }
  function stop() { running = false; paused = false; held.clear(); cancelAnimationFrame(frame); }
  function pause() {
    if (!running) return;
    running = false; paused = true; held.clear(); cancelAnimationFrame(frame);
    $('#game-overlay-title').textContent = 'Paus för lite julmys'; $('#game-overlay-copy').textContent = 'Pepparkakorna väntar tills du är tillbaka.'; $('#game-start').textContent = 'Fortsätt spela'; $('#game-overlay').hidden = false;
  }
  function move(e) { if (!running) return; const rect = canvas.getBoundingClientRect(); player = Math.max(38 / width, Math.min(1 - 38 / width, (e.clientX - rect.left) / width)); }
  canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerdown', e => { if (running) { canvas.setPointerCapture(e.pointerId); move(e); } });
  window.addEventListener('keydown', e => { if (!running) return; const direction = e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : null; if (direction) { e.preventDefault(); held.add(direction); } if (e.key === 'Escape') pause(); });
  window.addEventListener('keyup', e => { if (e.key === 'ArrowLeft') held.delete('left'); if (e.key === 'ArrowRight') held.delete('right'); });
  window.addEventListener('blur', pause);
  for (const direction of ['left', 'right']) {
    const button = $(`#game-${direction}`);
    button.addEventListener('pointerdown', e => { if (!running) return; e.preventDefault(); button.setPointerCapture(e.pointerId); held.add(direction); });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(name, () => held.delete(direction));
  }
  $('#game-start').addEventListener('click', start);
  window.addEventListener('storage', e => { if (e.key?.startsWith(`julhemligt:${eventId}:best:`)) { stats(); renderLeaderboard(); } });
  new ResizeObserver(resize).observe(canvas.parentElement);
  return {
    stop, pause,
    setFamily(participants, id) { people = participants.map(({ id, name }) => ({ id, name })); eventId = id; renderLeaderboard(); },
    setPlayer(id, familyEventId) { personId = id; eventId = familyEventId; bestKey = `julhemligt:${eventId}:best:${id}`; stats(); renderLeaderboard(); },
    show() { stop(); elapsed = 0; score = 0; items = []; particles = []; player = .5; stats(); resize(); renderLeaderboard(); $('#game-overlay-title').textContent = 'Redo, lilla tomte?'; $('#game-overlay-copy').replaceChildren(document.createTextNode('30 sekunder. Så många pepparkakor du hinner.'), document.createElement('br'), document.createTextNode('Pepparkaka +10 · Kol −15')); $('#game-start').textContent = 'Nu kör vi!'; $('#game-overlay').hidden = false; }
  };
}
