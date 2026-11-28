export function createScratch(canvas, onReveal) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const effects = document.querySelector('#scratch-effects');
  const fx = effects.getContext('2d');
  const cursor = document.querySelector('#scratch-cursor');
  const ticket = document.querySelector('#gold-ticket');
  const progress = document.querySelector('#scratch-progress');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0, height = 0, down = false, last = null, active = true, moves = 0;
  let points = [], particles = [], frame = 0, lastTime = 0;
  canvas.tabIndex = 0;
  progress.setAttribute('aria-valuenow', '0'); progress.style.setProperty('--progress', '0%');
  function paint() {
    width = canvas.clientWidth; height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    for (const layer of [canvas, effects]) { layer.width = Math.round(width * dpr); layer.height = Math.round(height * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    const gold = ctx.createLinearGradient(0, 0, width, height);
    gold.addColorStop(0, '#b68a3f'); gold.addColorStop(.35, '#e7cb80'); gold.addColorStop(.6, '#d5b366'); gold.addColorStop(1, '#b88d43');
    ctx.fillStyle = gold; ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#fff3c428'; ctx.lineWidth = 1;
    for (let x = -height; x < width + height; x += 14) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + height, height); ctx.stroke(); }
    ctx.textAlign = 'center'; ctx.fillStyle = '#715321'; ctx.font = '32px Georgia'; ctx.fillText('✧', width / 2, height / 2 - 22);
    ctx.font = `700 ${width < 400 ? 19 : 24}px Georgia`; ctx.fillText('Skrapa fram namnet', width / 2, height / 2 + 12);
    ctx.font = '600 12px Arial'; ctx.fillText('ANVÄND FINGRET ELLER MUSEN', width / 2, height / 2 + 40);
    let previous = null;
    for (const point of points) { erase(point, point.start ? null : previous); previous = point; }
  }
  function erase(point, previous) {
    ctx.globalCompositeOperation = 'destination-out'; ctx.strokeStyle = '#000'; ctx.lineWidth = 48; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo((previous || point).x * width, (previous || point).y * height); ctx.lineTo(point.x * width + .01, point.y * height + .01); ctx.stroke();
  }
  function animateDust(time) {
    const dt = Math.min((time - lastTime) / 1000 || .016, .05); lastTime = time;
    fx.clearRect(0, 0, width, height);
    for (const particle of particles) {
      particle.x += particle.vx * dt; particle.y += particle.vy * dt; particle.vy += 95 * dt; particle.life -= dt; particle.rotation += dt * particle.spin;
      fx.save(); fx.globalAlpha = Math.max(0, particle.life / .65); fx.translate(particle.x, particle.y); fx.rotate(particle.rotation); fx.fillStyle = particle.color;
      fx.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size * .65); fx.restore();
    }
    particles = particles.filter(particle => particle.life > 0);
    if (particles.length) frame = requestAnimationFrame(animateDust); else { frame = 0; lastTime = 0; }
  }
  function dust(point, count = 4) {
    if (motion.matches) return;
    for (let i = 0; i < count && particles.length < 160; i++) particles.push({
      x: point.x * width, y: point.y * height, vx: Math.random() * 85 - 42, vy: -15 - Math.random() * 65,
      size: 1.5 + Math.random() * 4, life: .3 + Math.random() * .35,
      rotation: Math.random() * 6, spin: Math.random() * 7 - 3.5, color: ['#bd944c', '#f6dfa2', '#d5ad55'][i % 3]
    });
    if (!frame) frame = requestAnimationFrame(animateDust);
  }
  function finish() {
    active = false; down = false; ticket.classList.remove('is-scratching'); cursor.classList.remove('visible');
    progress.setAttribute('aria-valuenow', '100'); progress.style.setProperty('--progress', '100%');
  }
  function check() {
    if (!active) return;
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let cleared = 0, count = 0;
    for (let y = 0; y < image.height; y += 12) for (let x = 0; x < image.width; x += 12) { count++; if (image.data[(y * image.width + x) * 4 + 3] < 128) cleared++; }
    const fraction = cleared / count;
    const percent = Math.min(100, Math.round(fraction / .42 * 100));
    progress.setAttribute('aria-valuenow', String(percent)); progress.style.setProperty('--progress', `${percent}%`);
    if (fraction > .42) { finish(); onReveal(); }
  }
  function move(e) {
    if (!active) return;
    const rect = canvas.getBoundingClientRect();
    const point = { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height, start: !last };
    cursor.style.left = `${point.x * width}px`; cursor.style.top = `${point.y * height}px`;
    if (e.pointerType === 'mouse') cursor.classList.add('visible');
    if (!down) return;
    ticket.style.setProperty('--scratch-lean', `${(point.x - .5) * 1.8}deg`);
    erase(point, last); points.push(point); last = point; dust(point);
    if (++moves % 10 === 0) check();
  }
  const start = e => { if (!active) return; down = true; last = null; ticket.classList.add('is-scratching'); canvas.setPointerCapture(e.pointerId); move(e); };
  const end = () => { down = false; last = null; ticket.classList.remove('is-scratching'); check(); };
  const leave = () => cursor.classList.remove('visible');
  const keyboard = e => { if (active && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); finish(); onReveal(); } };
  canvas.addEventListener('pointerdown', start); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end); canvas.addEventListener('pointerleave', leave); canvas.addEventListener('keydown', keyboard);
  const observer = new ResizeObserver(paint); observer.observe(canvas.parentElement); paint();
  return {
    finish,
    destroy() {
      active = false; observer.disconnect(); cancelAnimationFrame(frame); fx.clearRect(0, 0, effects.width, effects.height); ticket.classList.remove('is-scratching'); cursor.classList.remove('visible');
      canvas.removeEventListener('pointerdown', start); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', end); canvas.removeEventListener('pointercancel', end); canvas.removeEventListener('pointerleave', leave); canvas.removeEventListener('keydown', keyboard);
    }
  };
}
