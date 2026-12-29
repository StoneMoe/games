import type { NearMissArea } from './scene.ts';

type Mark = { x: number; y: number; color: string; life: number };
type Particle = Mark & { vx: number; vy: number; size: number; spin: number };
type Label = Mark & { text: string };
type Wave = Mark & { radius: number };
export type CelebrationKind = 'fever' | 'jackpot';
type Celebration = { kind: CelebrationKind; age: number; stopped: number; duration: number };
export type Effects = ReturnType<typeof createEffects>;

export function createEffects(canvas: HTMLCanvasElement, banner: HTMLElement, tank: HTMLElement,
  onReelStop: (index: number, kind: CelebrationKind) => void) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('水箱特效初始化失败');
  const ctx = context;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let particles: Particle[] = [];
  let labels: Label[] = [];
  let waves: Wave[] = [];
  let flash = 0;
  let celebration: Celebration | null = null;
  let bannerTimer: number | undefined;
  let width = 0;
  let height = 0;
  let impact = 0;
  let nearMissAge = 3;
  const stopTimes = [0.8, 1.35, 2.1];

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function announce(title: string, subtitle?: string) {
    banner.textContent = title;
    if (subtitle) {
      const small = document.createElement('small');
      small.textContent = subtitle;
      banner.appendChild(small);
    }
    banner.classList.remove('show');
    void banner.offsetWidth;
    banner.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(() => banner.classList.remove('show'), 2400);
  }

  function burst(x: number, y: number, points: number | null, color: string, big = false) {
    const amount = reducedMotion ? 8 : big ? 110 : 45;
    for (let i = 0; i < amount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (big ? 90 : 40) + Math.random() * 170;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color, size: 1 + Math.random() * 3, spin: Math.random() * 6 });
    }
    waves.push({ x, y, radius: 8, life: 1, color });
    if (points !== null) labels.push({ x, y: y - 22, text: `+${points}`, life: 1.3, color });
    if (!reducedMotion) flash = big ? 0.22 : 0.06;
  }

  function celebrate(kind: CelebrationKind) {
    celebration = { kind, age: 0, stopped: 0, duration: kind === 'jackpot' ? 4.4 : 3.6 };
    if (!reducedMotion) flash = 0.15;
  }

  function stopReel(index: number, kind: CelebrationKind) {
    const size = reelSize();
    const x = width / 2 + (index - 1) * size * 0.98;
    const y = height * 0.43 + size * 1.1;
    const final = index === 2;
    const color = kind === 'jackpot' ? '#ffe59a' : '#ff9de2';
    burst(x, y, null, color, final);
    onReelStop(index, kind);
    if (reducedMotion) return;
    impact = Math.min(width / 80, 8) * (final ? 1 : .5);
    flash = final ? 0.3 : 0.12;
    if (!final) return;
    for (let i = 0; i < 3; i++) {
      waves.push({ x: width / 2, y, radius: i * 35, life: 1.4, color });
    }
    burst(width * 0.1, height * 0.65, null, '#abf5d5', true);
    burst(width * 0.9, height * 0.65, null, color, true);
    announce(kind === 'jackpot' ? 'JACKPOT' : 'FEVER TIME', kind === 'jackpot' ? 'PERFECT CATCH   +3000' : '得分翻倍');
  }

  function drawCelebration(dt: number) {
    if (!celebration) return;
    celebration.age += dt;
    const { age, duration, kind } = celebration;
    if (age > duration) { celebration = null; return; }
    // 停轮音效和爆发由同一个动画时钟触发，暂停时不会提前播放。
    while (celebration.stopped < 3 && age >= stopTimes[celebration.stopped]) {
      stopReel(celebration.stopped++, kind);
    }
    const fade = Math.min(1, age * 5, (duration - age) * 3);
    const cx = width / 2;
    const cy = height * 0.43;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = fade * (age > stopTimes[2] ? 0.34 : 0.2);
    for (let i = 0; i < 24; i++) {
      const angle = i / 24 * Math.PI * 2 + (reducedMotion ? 0 : age * 0.24);
      ctx.fillStyle = i % 2 ? '#abf5d5' : '#ffb582';
      ctx.beginPath(); ctx.moveTo(Math.cos(angle) * 70, Math.sin(angle) * 70);
      ctx.lineTo(Math.cos(angle - 0.035) * width, Math.sin(angle - 0.035) * width);
      ctx.lineTo(Math.cos(angle + 0.035) * width, Math.sin(angle + 0.035) * width);
      ctx.closePath(); ctx.fill();
    }
    drawReels(age, fade, kind);
    ctx.restore(); ctx.textBaseline = 'alphabetic';
  }

  // 777 转轮属于中奖反馈，保留与 FEVER 和 JACKPOT 同步的停轮动画。
  function reelSize() {
    return Math.min(width * .14, height * .2, 96);
  }

  function drawReels(age: number, fade: number, kind: CelebrationKind) {
    const size = reelSize();
    ctx.globalAlpha = fade;
    ctx.font = `italic 900 ${size * .9}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * size * 0.98;
      const spinning = age < stopTimes[i];
      const sinceStop = age - stopTimes[i];
      const slam = reducedMotion || sinceStop < 0 ? 1 : 1 + Math.exp(-sinceStop * 9) * 0.45;
      const digit = spinning ? String((Math.floor(age * 28) + i * 3) % 10) : '7';
      ctx.save();
      ctx.translate(x, size * 1.1);
      ctx.scale(slam, slam);
      ctx.fillStyle = '#fff9e6'; ctx.strokeStyle = '#252328'; ctx.lineWidth = Math.max(2, size * .05);
      ctx.shadowColor = '#252328'; ctx.shadowOffsetY = 3;
      ctx.beginPath(); ctx.roundRect(-size * 0.4, -size * 0.55, size * 0.8, size * 1.1, 7); ctx.fill(); ctx.stroke();
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = spinning ? '#c8bbfc' : kind === 'jackpot' ? '#ffcb28' : '#ff7e7b';
      const glyph = reducedMotion && spinning ? '7' : digit;
      ctx.lineJoin = 'round'; ctx.lineWidth = size * .08;
      ctx.strokeText(glyph, -size * .035, -size * .03);
      ctx.fillText(glyph, -size * .035, -size * .03);
      ctx.restore();
    }
  }

  function drawParticles(dt: number) {
    particles = particles.filter(p => p.life > 0);
    for (const p of particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += dt * 100; p.vx *= Math.exp(-dt * 1.2); p.life -= dt * 0.8;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.spin + p.life * 3);
      ctx.fillRect(-p.size / 2, -p.size, p.size, p.size * 2); ctx.restore();
    }
  }

  function drawWaves(dt: number) {
    waves = waves.filter(w => w.life > 0);
    for (const w of waves) {
      w.radius += dt * 160; w.life -= dt * 1.5;
      ctx.globalAlpha = Math.max(0, w.life) * 0.6;
      ctx.strokeStyle = w.color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function drawLabels(dt: number) {
    labels = labels.filter(label => label.life > 0);
    for (const label of labels) {
      label.y -= dt * 28; label.life -= dt;
      ctx.globalAlpha = Math.min(1, Math.max(0, label.life));
      ctx.fillStyle = label.color; ctx.strokeStyle = '#252328'; ctx.lineJoin = 'round';
      const size = Math.max(18,Math.min(32, width * .055));
      ctx.font = `900 ${size}px system-ui, sans-serif`; ctx.textAlign = 'center';
      ctx.lineWidth = size * .21;
      ctx.strokeText(label.text, label.x, label.y);
      ctx.fillText(label.text, label.x, label.y);
    }
  }

  function nearMiss() {
    if (nearMissAge < 2.8) return;
    nearMissAge = 0;
  }

  function drawNearMiss(dt: number, area: NearMissArea) {
    nearMissAge += dt;
    if (nearMissAge >= 2.8 || celebration) return;
    const size = Math.min(24, width / 13, (area.bottom - area.top) / 2.8);
    if (size < 10) return;
    const travel = (width + size * 12) / 2;
    const enter = Math.min(1, nearMissAge / 0.38);
    const leave = Math.max(0, (nearMissAge - 2.25) / 0.55);
    const slide = reducedMotion ? 0 : -travel * (1 - enter) ** 3 + travel * leave ** 3;
    ctx.save();
    // 所有运动和光晕限制在提示通道内，横幅划入时也不会扫过水箱。
    ctx.beginPath(); ctx.rect(0, area.top, width, area.bottom - area.top); ctx.clip();
    ctx.translate(width / 2 + slide, (area.top + area.bottom) / 2);
    ctx.rotate(-.035);
    ctx.globalAlpha = reducedMotion ? Math.min(1, nearMissAge * 8, (2.8 - nearMissAge) * 4) : 1;
    drawRibbon(size);
    ctx.fillStyle = '#252328';
    ctx.font = `900 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('这次你一定能套中', 0, 0);
    ctx.restore();
  }

  function drawRibbon(size: number) {
    ctx.fillStyle = '#ff7e76';
    ctx.strokeStyle = '#252328'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    for (const direction of [-1, 1]) {
      ctx.save(); ctx.scale(direction, 1);
      ctx.beginPath(); ctx.moveTo(size * 4.7, -size * 0.7);
      ctx.lineTo(size * 6, -size * 0.7); ctx.lineTo(size * 5.6, size * 0.2);
      ctx.lineTo(size * 6, size * 1.1); ctx.lineTo(size * 4.7, size * 1.1);
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    ctx.fillStyle = '#ffda53';
    ctx.beginPath(); ctx.roundRect(-size * 5.1, -size, size * 10.2, size * 2, 4); ctx.fill(); ctx.stroke();
  }

  function render(dt: number, fever: boolean, nearMissArea: NearMissArea) {
    ctx.clearRect(0, 0, width, height);
    drawCelebration(dt);
    drawParticles(dt); drawWaves(dt); drawLabels(dt);
    drawNearMiss(dt, nearMissArea);
    if (flash > 0) {
      ctx.globalAlpha = flash; ctx.fillStyle = '#fff0b6'; ctx.fillRect(0, 0, width, height);
      flash = Math.max(0, flash - dt * 0.4);
    }
    ctx.globalAlpha = 1;
    impact *= Math.exp(-dt * 14);
    const shake = reducedMotion ? 0 : impact;
    const age = celebration?.age ?? 0;
    tank.style.translate = shake > .05 ? `${Math.sin(age * 85) * shake}px ${Math.cos(age * 110) * shake * 0.6}px` : '';
    tank.classList.toggle('fever', fever);
  }

  function reset() {
    particles = []; labels = []; waves = []; flash = 0; celebration = null;
    impact = 0;
    nearMissAge = 3;
    tank.style.translate = '';
    tank.classList.remove('fever');
    clearTimeout(bannerTimer);
    banner.classList.remove('show');
    banner.textContent = '';
  }

  function dispose() {
    observer.disconnect();
    reset();
    canvas.width = canvas.height = 0;
  }
  return { burst, announce, celebrate, nearMiss, render, reset, dispose };
}
