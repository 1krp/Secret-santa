export function startWinter(canvas) {
  const ctx = canvas.getContext('2d');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0, height = 0, frame = 0, previousTime = 0, flakes = [], spray = [];
  let bumps = [], velocity = [], spacing = 12, lastPointer = null, lastBrushTime = -Infinity;
  const randomFlake = (anywhere = false) => ({
    x: Math.random() * width, y: anywhere ? Math.random() * height : -12,
    size: 1.2 + Math.random() * 2.3, speed: 18 + Math.random() * 32,
    phase: Math.random() * Math.PI * 2, opacity: .42 + Math.random() * .5
  });
  function bankAt(x) {
    const edgeDepth = Math.min(width < 720 ? 62 : 86, height * .12);
    const spread = width * .23;
    const leftDrift = edgeDepth * Math.exp(-((x / spread) ** 2));
    const rightDrift = edgeDepth * Math.exp(-(((width - x) / spread) ** 2));
    return 30 + leftDrift + rightDrift + 12 * Math.sin(x / 190 + .5) ** 2 + 9 * Math.sin(x / 95 + 1.4) ** 2;
  }
  function resize() {
    width = innerWidth; height = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.ceil(width / spacing) + 2;
    bumps = Array(count).fill(0); velocity = Array(count).fill(0);
    flakes = Array.from({ length: Math.min(110, Math.max(30, Math.round(width * height / 16000))) }, () => randomFlake(true));
    spray = []; draw(0); restart();
  }
  function draw(dt) {
    ctx.clearRect(0, 0, width, height);
    for (const flake of flakes) {
      if (dt) {
        flake.phase += dt * .7;
        flake.x += Math.sin(flake.phase) * 12 * dt + dt * 5;
        flake.y += flake.speed * dt;
        if (flake.x > width + 8) flake.x = -8;
        if (flake.y > height - bankAt(flake.x)) Object.assign(flake, randomFlake());
      }
      ctx.beginPath(); ctx.fillStyle = `rgba(255,255,255,${flake.opacity})`;
      ctx.shadowColor = '#aebfc8'; ctx.shadowBlur = 1.5;
      ctx.arc(flake.x, flake.y, flake.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0;
    if (dt) {
      for (let i = 0; i < bumps.length; i++) {
        const neighbors = (bumps[i - 1] ?? bumps[i]) + (bumps[i + 1] ?? bumps[i]) - 2 * bumps[i];
        velocity[i] += (-bumps[i] * 12 + neighbors * 17) * dt;
        velocity[i] *= Math.exp(-5 * dt);
      }
      for (let i = 0; i < bumps.length; i++) bumps[i] = Math.max(-27, Math.min(15, bumps[i] + velocity[i] * dt));
    }
    ctx.beginPath(); ctx.moveTo(-10, height + 5);
    for (let i = 0; i < bumps.length; i++) {
      const x = i * spacing;
      const y = height - bankAt(x) - bumps[i];
      if (i === 0) ctx.lineTo(x - 10, y);
      else {
        const previousX = (i - 1) * spacing, previousY = height - bankAt(previousX) - bumps[i - 1];
        ctx.quadraticCurveTo(previousX, previousY, (previousX + x) / 2, (previousY + y) / 2);
      }
    }
    ctx.lineTo(width + 20, height + 5); ctx.closePath();
    ctx.fillStyle = '#fffefa'; ctx.shadowColor = '#bacbd849'; ctx.shadowBlur = 13; ctx.shadowOffsetY = -4; ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.strokeStyle = '#d5e0e4a0'; ctx.lineWidth = .7; ctx.stroke();
    for (const particle of spray) {
      if (dt) { particle.x += particle.vx * dt; particle.y += particle.vy * dt; particle.vy += 210 * dt; particle.life -= dt; }
      ctx.globalAlpha = Math.max(0, particle.life / .85); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#cad8de'; ctx.lineWidth = .5;
      ctx.beginPath(); ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1; spray = spray.filter(p => p.life > 0 && p.y < height + 10);
  }
  function tick(time) {
    const dt = Math.min((time - previousTime) / 1000 || .016, .04); previousTime = time;
    draw(dt); frame = requestAnimationFrame(tick);
  }
  function restart() {
    cancelAnimationFrame(frame); previousTime = 0;
    if (!motion.matches && !document.hidden) frame = requestAnimationFrame(tick);
    else draw(0);
  }
  function brush(e) {
    const now = performance.now(), previous = lastPointer;
    lastPointer = { x: e.clientX, y: e.clientY, time: now };
    if (motion.matches || e.clientY < height - bankAt(e.clientX) - 12) return;
    if (now - lastBrushTime < 16) return;
    lastBrushTime = now;
    const direction = previous ? Math.sign(e.clientX - previous.x) : 1;
    const speed = previous ? Math.min(20, Math.abs(e.clientX - previous.x)) : 4;
    for (let i = 0; i < bumps.length; i++) {
      const distance = Math.abs(i * spacing - e.clientX);
      if (distance < 65) { bumps[i] = Math.min(bumps[i], -(10 + speed * .6) * (1 - distance / 65)); velocity[i] -= 15 * (1 - distance / 65); }
    }
    for (let i = 0; i < 5 && spray.length < 150; i++) spray.push({
      x: e.clientX + Math.random() * 30 - 15, y: height - bankAt(e.clientX) + Math.random() * 8,
      vx: direction * (25 + Math.random() * 75) + Math.random() * 40 - 20,
      vy: -45 - Math.random() * 105, size: 1.5 + Math.random() * 3, life: .5 + Math.random() * .35
    });
  }
  window.addEventListener('pointermove', brush, { passive: true });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', restart);
  motion.addEventListener('change', restart);
  resize();
  return { stop() { cancelAnimationFrame(frame); window.removeEventListener('pointermove', brush); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', restart); motion.removeEventListener('change', restart); } };
}
