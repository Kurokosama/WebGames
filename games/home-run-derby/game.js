'use strict';

/* Home Run Derby — time your swing, read the wind and launch ten pitches. */

const W = 720;
const H = 520;
const PLATE_X = 214;
const BATTER_X = 168;
const BEST_KEY = 'best-home-run-derby';
const ATTEMPTS = 10;

const DIFFS = {
  easy:   { fence: 360, pitchSpeed: 400, zoneHalf: 86, windMax: 0.6 },
  medium: { fence: 400, pitchSpeed: 470, zoneHalf: 68, windMax: 1.0 },
  hard:   { fence: 430, pitchSpeed: 545, zoneHalf: 52, windMax: 1.5 }
};

let state = null;
let raf = 0;
let last = 0;
let inputBound = false;
let ctx = null;

function byId(id) { return document.getElementById(id); }
function readBest() {
  const value = Number(localStorage.getItem(BEST_KEY));
  return Number.isFinite(value) ? value : 0;
}
function saveBest(homers) {
  if (homers > readBest()) localStorage.setItem(BEST_KEY, String(homers));
}
function updateStats() {
  if (!state) return;
  byId('homers').textContent = String(state.homers);
  byId('swings').textContent = state.attempts + ' / ' + ATTEMPTS;
  byId('best').textContent = String(Math.max(state.best, state.homers));
}
function setMessage(text) {
  const el = byId('message');
  if (el) el.textContent = text;
}
function addBurst(x, y, color, n) {
  for (let i = 0; i < (n || 8); i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 40 + Math.random() * 150;
    state.particles.push({
      x: x, y: y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: 0.4 + Math.random() * 0.5,
      max: 0.9,
      color: color,
      size: 2 + Math.random() * 3
    });
  }
}

function nextPitch() {
  if (!state || state.status !== 'playing') return;
  state.pitch = {
    active: true,
    x: 690,
    y: 336,
    vx: -state.cfg.pitchSpeed,
    vy: (Math.random() - 0.5) * 26,
    swung: false
  };
  state.wind = (Math.random() * 2 - 1) * state.cfg.windMax;
  state.windShow = 2.4;
  state.result = null;
  state.swingT = 0;
  setMessage('Read the pitch — swing when it crosses the plate!');
}

function swing() {
  if (!state || state.status !== 'playing') return;
  if (state.result) return;
  if (!state.pitch || !state.pitch.active || state.pitch.swung) return;
  const pitch = state.pitch;
  pitch.swung = true;
  state.swingT = 0.3;

  // timing quality: 1 when the ball is on the plate, falling off quickly
  const offset = Math.abs(pitch.x - (PLATE_X + 22));
  const quality = Math.max(0, 1 - offset / (state.cfg.zoneHalf * 1.6));
  const luck = Math.random() * 22 - 11;
  const distance = Math.round(212 + quality * 214 + state.wind * 26 + luck);

  const home = distance >= state.cfg.fence;
  state.attempts++;
  if (home) {
    state.homers++;
    saveBest(state.homers);
    burstConfetti(26);
    addBurst(360, 250, '#ffd166', 18);
  }
  state.result = {
    text: home ? 'HOME RUN! ' + distance + ' ft' : distance + ' ft' + (distance > state.cfg.fence - 40 ? ' — so close!' : ''),
    good: home,
    time: 1.9
  };
  pitch.active = false;

  const power = 0.35 + quality;
  state.hit = {
    active: true,
    x: pitch.x + 16,
    y: 348,
    vx: -360 * power,
    vy: -430 * power,
    life: 1.5
  };
  addBurst(pitch.x + 16, 348, '#ffffff', 10);
  updateStats();
  flashText(home ? 'HOME RUN!' : noiseResult(distance));
  setTimeout(() => { if (state && state.status === 'playing') nextAttempt(); }, 1450);
}

function noiseResult(distance) {
  if (distance > 330) return 'DEEP FLY!';
  if (distance > 250) return 'LINE DRIVE!';
  return 'POP UP!';
}

function flashText(text) {
  state.banner = text;
  state.bannerT = 1.4;
}

function strike() {
  if (!state || state.status !== 'playing' || state.result) return;
  state.pitch.active = false;
  state.attempts++;
  state.result = { text: 'Strike!', good: false, time: 1.7 };
  flashText('STRIKE!');
  updateStats();
  setTimeout(() => { if (state && state.status === 'playing') nextAttempt(); }, 1350);
}

function nextAttempt() {
  if (!state || state.status !== 'playing') return;
  state.hit.active = false;
  if (state.attempts >= ATTEMPTS) {
    state.status = 'over';
    saveBest(state.homers);
    updateStats();
    setMessage('Round over — ' + state.homers + ' home run' + (state.homers === 1 ? '' : 's') + '!');
    showModal('⚾ Round Over!', 'You hit ' + state.homers + ' home run' + (state.homers === 1 ? '' : 's') + ' out of ' + ATTEMPTS + '. Best: ' + readBest() + '.', 'Play Again', () => init(state.diff));
    return;
  }
  nextPitch();
}

function update(dt) {
  if (!state || state.status !== 'playing') return;
  state.time += dt;
  if (state.windShow > 0) state.windShow -= dt;
  if (state.swingT > 0) state.swingT -= dt;
  if (state.bannerT > 0) state.bannerT -= dt;

  if (state.pitch && state.pitch.active) {
    const p = state.pitch;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x <= PLATE_X - 44) {
      if (!p.swung) strike();
      else p.active = false;
    }
  }

  if (state.hit && state.hit.active) {
    const b = state.hit;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vy += 420 * dt;
    b.life -= dt;
    if (b.life <= 0) b.active = false;
    if (Math.random() < 0.5) {
      state.particles.push({ x: b.x, y: b.y, vx: 0, vy: 0, life: 0.3, max: 0.3, color: '#fff8dc', size: 3 });
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 60 * dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  if (state.result) {
    state.result.time -= dt;
    if (state.result.time <= 0) state.result = null;
  }
}

/* ---------- drawing ---------- */

function drawSky() {
  const sky = ctx.createLinearGradient(0, 0, 0, 340);
  sky.addColorStop(0, '#79c9f2');
  sky.addColorStop(0.6, '#b9e5fb');
  sky.addColorStop(1, '#eaf7ff');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, 340);

  // sun
  ctx.save();
  ctx.fillStyle = 'rgba(255, 238, 150, 0.95)';
  ctx.shadowColor = '#ffe680';
  ctx.shadowBlur = 40;
  ctx.beginPath();
  ctx.arc(618, 74, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // clouds
  const clouds = [[110, 86, 1], [300, 56, 0.8], [470, 104, 0.7]];
  for (const [cx, cy, scale] of clouds) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.arc(cx, cy, 20 * scale, 0, Math.PI * 2);
    ctx.arc(cx + 24 * scale, cy + 5 * scale, 15 * scale, 0, Math.PI * 2);
    ctx.arc(cx - 24 * scale, cy + 6 * scale, 14 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // stands
  ctx.fillStyle = '#28415c';
  ctx.fillRect(0, 250, W, 96);
  ctx.fillStyle = '#1d3247';
  ctx.fillRect(0, 262, W, 12);
  for (let i = 0; i < 140; i++) {
    const x = 8 + (i % 35) * 20.5;
    const y = 282 + Math.floor(i / 35) * 14;
    ctx.fillStyle = ['#ffd166', '#ff8a6b', '#7cf6d8', '#c79bff', '#f8f8ff'][i % 5];
    ctx.globalAlpha = 0.85;
    ctx.fillRect(x, y, 6, 6);
  }
  ctx.globalAlpha = 1;
}

function drawField() {
  // outfield grass
  const grass = ctx.createLinearGradient(0, 340, 0, H);
  grass.addColorStop(0, '#4fae62');
  grass.addColorStop(1, '#2f7d43');
  ctx.fillStyle = grass;
  ctx.fillRect(0, 340, W, H - 340);

  // mowing stripes
  ctx.save();
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(0, 360 + i * 20, W, 12);
  }
  ctx.restore();

  // warning track + fence
  ctx.fillStyle = '#c98b4b';
  ctx.fillRect(0, 330, W, 14);
  ctx.fillStyle = '#f5f5f0';
  ctx.fillRect(0, 322, W, 8);
  ctx.fillStyle = '#22405c';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(30 + i * 120, 296, 84, 26);
    ctx.fillStyle = '#ffe066';
    ctx.font = '700 12px "Baloo 2", sans-serif';
    ctx.fillText('400 FT', 42 + i * 120, 313);
    ctx.fillStyle = '#22405c';
  }

  // batter's box / dirt
  ctx.fillStyle = '#c98b4b';
  ctx.beginPath();
  ctx.ellipse(200, 470, 150, 46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(198, 402, 46, 50);
  // home plate
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(216, 462);
  ctx.lineTo(226, 462);
  ctx.lineTo(229, 469);
  ctx.lineTo(221, 475);
  ctx.lineTo(213, 469);
  ctx.closePath();
  ctx.fill();

  // pitcher's mound
  ctx.fillStyle = '#d9a267';
  ctx.beginPath();
  ctx.ellipse(600, 436, 86, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff7e8';
  ctx.fillRect(588, 418, 26, 10);
}

function drawPitcher() {
  const p = state.pitch;
  let arm = 0;
  if (p && p.active) arm = Math.max(0, (p.x - 560) / 130);
  ctx.save();
  ctx.translate(610, 402);
  ctx.fillStyle = '#1f4e79';
  ctx.beginPath();
  ctx.arc(0, -26, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b6cb0';
  ctx.fillRect(-10, -16, 20, 34);
  ctx.fillStyle = '#15324a';
  ctx.fillRect(-8, 16, 7, 26);
  ctx.fillRect(2, 16, 7, 26);
  // throwing arm
  ctx.strokeStyle = '#1f4e79';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(8, -8);
  ctx.lineTo(8 + 22 * arm, -8 - 26 * arm);
  ctx.stroke();
  ctx.restore();
}

function drawBatter() {
  const swingT = state.swingT > 0 ? state.swingT / 0.3 : 0;
  const angle = -0.7 + (Math.PI * 1.5) * (1 - swingT) * (swingT > 0 ? 1 : 0);
  ctx.save();
  ctx.translate(BATTER_X, 430);
  // body
  ctx.fillStyle = '#ff8a6b';
  ctx.beginPath();
  ctx.arc(0, -46, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f6c453';
  ctx.fillRect(-12, -35, 24, 42);
  ctx.fillStyle = '#4a2c12';
  ctx.fillRect(-11, 6, 9, 34);
  ctx.fillRect(3, 6, 9, 34);

  // bat
  const swinging = state.swingT > 0;
  ctx.save();
  ctx.translate(0, -18);
  ctx.rotate(swinging ? 0.35 - (1 - swingT) * 2.6 : 0.35);
  ctx.strokeStyle = '#d8a45b';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(6, -66);
  ctx.stroke();
  ctx.restore();

  // helmet
  ctx.fillStyle = '#22405c';
  ctx.beginPath();
  ctx.arc(0, -52, 14, Math.PI, 0);
  ctx.fill();
  ctx.restore();
}

function drawPitch() {
  if (state.pitch && state.pitch.active) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#e05252';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(state.pitch.x, state.pitch.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawHit() {
  if (state.hit && state.hit.active) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffd166';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(state.hit.x, state.hit.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawParticles() {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function drawTimingBar() {
  if (!state.pitch || !state.pitch.active) return;
  const p = state.pitch;
  const x = 240;
  const y = 486;
  const w = 240;
  const zone = state.cfg.zoneHalf;
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = 'rgba(20, 40, 60, 0.55)';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x - w / 2, y - 8, w, 16, 8) : ctx.rect(x - w / 2, y - 8, w, 16);
  ctx.fill();
  ctx.fillStyle = 'rgba(124, 246, 216, 0.85)';
  ctx.fillRect(x - zone / 1.6, y - 6, zone / 0.8, 12);
  // ball marker: plate = centre
  const t = (p.x - (PLATE_X + 22)) / 120;
  const markerX = x + Math.max(-w / 2 + 8, Math.min(w / 2 - 8, t * (w / 2 - 8)));
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(markerX, y, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawWind() {
  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 18px "Baloo 2", sans-serif';
  ctx.textAlign = 'right';
  const arrow = state.wind > 0.1 ? '→' : (state.wind < -0.1 ? '←' : '↔');
  ctx.fillText('WIND ' + arrow + ' ' + Math.abs(state.wind * 12).toFixed(0) + ' mph', W - 22, 36);
  ctx.restore();
}

function drawBanner() {
  if (state.bannerT > 0 && state.banner) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.bannerT * 1.6);
    ctx.font = '800 46px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    const home = state.result && state.result.good;
    ctx.fillStyle = home ? '#ffdd66' : '#ffffff';
    ctx.shadowColor = home ? '#ff9f1c' : '#1f4e79';
    ctx.shadowBlur = 22;
    ctx.fillText(state.banner, W / 2, 150);
    ctx.restore();
  }
  if (state.result) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#16324a';
    ctx.fillRect(W / 2 - 170, 184, 340, 44);
    ctx.globalAlpha = 1;
    ctx.fillStyle = state.result.good ? '#ffe066' : '#ffffff';
    ctx.font = '700 22px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.result.text, W / 2, 214);
    ctx.restore();
  }
}

function draw() {
  drawSky();
  drawField();
  drawPitcher();
  drawBatter();
  drawPitch();
  drawHit();
  drawParticles();
  drawWind();
  drawTimingBar();
  drawBanner();
}

function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  update(dt);
  draw();
  raf = requestAnimationFrame(loop);
}

function bindInput() {
  if (inputBound) return;
  inputBound = true;
  window.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === 'Enter') {
      e.preventDefault();
      swing();
    }
  });
  const btn = byId('swing-btn');
  if (btn) {
    ['pointerdown', 'touchstart'].forEach(ev => btn.addEventListener(ev, (e) => { e.preventDefault(); swing(); }));
  }
}

function init(diff) {
  cancelAnimationFrame(raf);
  const key = Object.keys(DIFFS).includes(diff) ? diff : 'medium';
  state = {
    diff: key,
    cfg: DIFFS[key],
    status: 'playing',
    attempts: 0,
    homers: 0,
    best: readBest(),
    pitch: { active: false },
    hit: { active: false },
    swingT: 0,
    wind: 0,
    windShow: 0,
    result: null,
    banner: '',
    bannerT: 0,
    particles: [],
    time: 0
  };
  ctx = byId('canvas').getContext('2d');
  updateStats();
  setMessage('Ten pitches. Swing when the ball crosses the plate!');
  bindInput();
  last = performance.now();
  raf = requestAnimationFrame(loop);
  setTimeout(() => { if (state && state.status === 'playing') nextPitch(); }, 650);
}

initGameFrame({
  title: 'Home Run Derby',
  emoji: '⚾',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state ? state.diff : 'medium')
});

init('medium');
