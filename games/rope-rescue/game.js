'use strict';
let state = null;
/* Rope Rescue — cut the ropes and swing the candy into the hungry frog!
   Every attached rope is a position-based pendulum constraint, so when a rope
   is cut the candy simply stops being pulled and keeps all of its momentum. */
const BEST_KEY = 'best-rope-rescue';
const W = 900, H = 600, GROUND = 566, CANDY_R = 20, STAR_R = 28, FROG_R = 42, PI2 = Math.PI * 2, SUBSTEP = 1 / 240;
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const GAME_FONT = '"Baloo 2", "Trebuchet MS", sans-serif';
// Difficulty: gravity = swing tempo, pad = extra frog catch radius, hint = show the
// solution, movers = moving ledges on Hard, hazardPad = how forgiving collisions are.
const DIFFS = {
  easy:   { gravity: 1250, pad: 20, hearts: 4, hint: true,  movers: false, hazardPad: -4, label: 'Easy' },
  medium: { gravity: 1475, pad: 10, hearts: 3, hint: false, movers: false, hazardPad: 0,  label: 'Medium' },
  hard:   { gravity: 1700, pad: 0,  hearts: 3, hint: false, movers: true,  hazardPad: 2,  label: 'Hard' }
};
// Each rope is as long as the distance from its peg to the starting spot, so all ropes
// begin taut. Movers only appear on Hard. Five levels, two stars each.
const LEVELS = [
  { name: 'Sweet Drop', start: { x: 450, y: 170 }, ropes: [{ x: 450, y: 50 }], frog: { x: 450, y: 528 },
    stars: [{ x: 450, y: 300 }, { x: 450, y: 430 }], hazards: [], movers: [],
    hint: 'Tap the rope to cut it — the candy drops straight into the frog!' },
  { name: 'Swing Time', start: { x: 140, y: 210 }, ropes: [{ x: 130, y: 42 }, { x: 570, y: 60 }], frog: { x: 570, y: 530 },
    stars: [{ x: 318, y: 432 }, { x: 522, y: 500 }], hazards: [], movers: [],
    hint: 'Cut the LEFT rope and the candy swings right into the frog! Leave the right rope alone.' },
  { name: 'Picky Pendulum', start: { x: 450, y: 190 }, ropes: [{ x: 640, y: 40 }, { x: 250, y: 50 }, { x: 450, y: 40 }], frog: { x: 640, y: 288 },
    stars: [{ x: 545, y: 263 }, { x: 600, y: 281 }],
    hazards: [{ kind: 'fire', x: 250, y: 300, r: 30 }, { kind: 'spike', x: 390, y: 534, w: 120, h: 32 }],
    movers: [{ x: 390, y: 470, w: 120, h: 18, dx: 0, dy: 40, period: 2.4, phase: 0 }],
    hint: 'Cut the TOP rope and the LEFT rope. Ride the right-hand rope into the frog — the left side is fiery!' },
  { name: 'Hot Landing', start: { x: 300, y: 180 }, ropes: [{ x: 290, y: 50 }, { x: 520, y: 40 }], frog: { x: 820, y: 530 },
    stars: [{ x: 432, y: 287 }, { x: 700, y: 368 }],
    hazards: [{ kind: 'fire', x: 300, y: 526, r: 30 }, { kind: 'spike', x: 380, y: 538, w: 110, h: 28 }],
    movers: [{ x: 420, y: 470, w: 110, h: 18, dx: 34, dy: 0, period: 2.2, phase: 0.6 }],
    hint: 'Cut the left rope first. Then cut the right rope when the candy swings low and it flies all the way to the frog!' },
  { name: 'Mover Mayhem', start: { x: 300, y: 190 }, ropes: [{ x: 290, y: 50 }, { x: 500, y: 45 }, { x: 420, y: 30 }], frog: { x: 800, y: 530 },
    stars: [{ x: 416, y: 277 }, { x: 700, y: 386 }],
    hazards: [{ kind: 'fire', x: 300, y: 526, r: 30 }, { kind: 'spike', x: 560, y: 538, w: 150, h: 28 }],
    movers: [{ x: 380, y: 470, w: 120, h: 18, dx: 0, dy: 44, period: 2.4, phase: 0 },
             { x: 740, y: 300, w: 92, h: 18, dx: 0, dy: 50, period: 2.2, phase: 1 }],
    hint: 'Cut the TOP rope and the LEFT rope, then release the middle rope when the candy is low — and watch those moving ledges!' }
];
const TOTAL_STARS = LEVELS.reduce((n, lv) => n + lv.stars.length, 0);
const canvas = $('#canvas');
const ctx = canvas.getContext ? canvas.getContext('2d') : null;
canvas.width = W;
canvas.height = H;
let rafId = 0, timeoutId = 0, generation = 0;
function cancelPending() { if (timeoutId) { clearTimeout(timeoutId); timeoutId = 0; } }
// Bumping the generation makes every callback from an old run a no-op.
function clearTimers() {
  generation++;
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  cancelPending();
}
function requestFrame() {
  if (rafId || !state || state.over) return;
  if (state.phase !== 'playing' && state.phase !== 'failed') return;
  const gen = generation;
  rafId = requestAnimationFrame((now) => {
    if (gen !== generation) return; // stale frame: touch nothing
    rafId = 0;
    if (!state || state.over) return;
    frame(now);
  });
}
function later(fn, ms) {
  cancelPending();
  const gen = generation;
  timeoutId = setTimeout(() => {
    if (gen !== generation) return; // stale timeout: touch nothing
    timeoutId = 0;
    if (!state || state.over) return;
    fn();
  }, ms);
}
function readBest() {
  try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n >= 0 ? n : null; } catch (err) { return null; }
}
function saveBest(n) { try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* still playable */ } }
function circleRect(cx, cy, r, rc) {
  const nx = Math.max(rc.x, Math.min(cx, rc.x + rc.w)), ny = Math.max(rc.y, Math.min(cy, rc.y + rc.h)), dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}
function moverRect(m, t) {
  const ph = t * PI2 / m.period + (m.phase || 0);
  return { x: m.x + (m.dx || 0) * Math.sin(ph), y: m.y + (m.dy || 0) * Math.sin(ph), w: m.w, h: m.h };
}
function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy;
  const t = Math.max(0, Math.min(1, len2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / len2 : 0));
  const dx = px - (ax + vx * t), dy = py - (ay + vy * t);
  return Math.sqrt(dx * dx + dy * dy);
}
function syncHud() {
  const s = state;
  if (!s) return;
  $('#level').textContent = (s.level + 1) + ' / ' + LEVELS.length;
  $('#hearts').textContent = '❤️'.repeat(Math.max(0, s.hearts)) || '💔';
  $('#stars').textContent = s.runStars + ' / ' + TOTAL_STARS;
  $('#best').textContent = s.best === null ? '—' : String(s.best);
  $('#message').textContent = s.message;
  const hint = $('#hint'), showHint = s.cfg.hint && !s.over;
  hint.classList.toggle('hidden', !showHint);
  hint.textContent = showHint ? '💡 ' + LEVELS[s.level].hint : '';
  $('#retry-btn').disabled = s.over || s.phase === 'cleared';
}
function init(diff) {
  clearTimers();
  hideModal();
  const key = DIFFS[diff] ? diff : 'easy';
  state = { diff: key, cfg: DIFFS[key], level: 0, hearts: DIFFS[key].hearts, runStars: 0, lastStars: 0,
    best: readBest(), phase: 'playing', over: false, won: false, t: 0, acc: 0, last: 0,
    ropes: [], stars: [], candy: { x: 0, y: 0, vx: 0, vy: 0, angle: 0 }, banner: null, message: '' };
  loadLevel(0);
}
function loadLevel(index, msg) {
  const s = state, lv = LEVELS[index];
  cancelPending(); s.level = index; s.phase = 'playing'; s.t = 0; s.acc = 0; s.last = 0; s.banner = null; s.lastStars = 0;
  s.candy = { x: lv.start.x, y: lv.start.y, vx: 0, vy: 0, angle: 0 };
  s.ropes = lv.ropes.map((r, i) => ({ x: r.x, y: r.y, len: Math.hypot(lv.start.x - r.x, lv.start.y - r.y) || 1, active: true, fade: 0, id: i }));
  s.stars = lv.stars.map((st, i) => ({ x: st.x, y: st.y, got: false, id: i }));
  s.message = msg || ('Level ' + (index + 1) + ' · ' + lv.name + ' — tap a rope to cut it!');
  syncHud(); draw(); requestFrame();
}
function nextLevel() {
  const s = state;
  if (s && !s.over) { s.hearts = s.cfg.hearts; loadLevel(s.level + 1); } // a fresh level brings fresh hearts
}
function stepPhysics(h) {
  const s = state, c = s.candy;
  c.vy += s.cfg.gravity * h;
  let nx = c.x + c.vx * h, ny = c.y + c.vy * h;
  for (let it = 0; it < 4; it++) {
    for (let i = 0; i < s.ropes.length; i++) {
      const r = s.ropes[i];
      if (!r.active) continue;
      const dx = nx - r.x, dy = ny - r.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d > r.len && d > 1e-6) { const k = r.len / d; nx = r.x + dx * k; ny = r.y + dy * k; }
    }
  }
  // Velocity comes from the constrained motion, so a cut rope simply stops pulling.
  c.vx = (nx - c.x) / h; c.vy = (ny - c.y) / h; c.x = nx; c.y = ny;
  c.angle += c.vx * h / 80;
}
function update(dt) {
  const s = state;
  if (!s || s.phase !== 'playing') return;
  for (const r of s.ropes) if (r.fade > 0) r.fade = Math.max(0, r.fade - dt);
  s.acc += dt;
  while (s.acc >= SUBSTEP && s.phase === 'playing') {
    s.acc -= SUBSTEP; s.t += SUBSTEP; stepPhysics(SUBSTEP);
    if (s.phase === 'playing') checkCollisions();
  }
}
function checkCollisions() {
  const s = state, c = s.candy, cfg = s.cfg, lv = LEVELS[s.level];
  for (const st of s.stars) {
    const dx = c.x - st.x, dy = c.y - st.y;
    if (st.got || dx * dx + dy * dy >= STAR_R * STAR_R) continue;
    st.got = true;
    s.message = s.stars.every((x) => x.got) ? '⭐ Every star in this level — sweet!' : '⭐ Star collected! Keep going…';
    syncHud();
  }
  const fdx = c.x - lv.frog.x, fdy = c.y - lv.frog.y, fr = FROG_R + cfg.pad;
  if (fdx * fdx + fdy * fdy < fr * fr) { levelCleared(); return; }
  for (const hz of lv.hazards) {
    if (hz.kind === 'spike' && circleRect(c.x, c.y, CANDY_R + cfg.hazardPad, hz)) { miss('👟 Ouch! Spikes!'); return; }
    if (hz.kind === 'fire') {
      const dx = c.x - hz.x, dy = c.y - hz.y, rr = hz.r - 6 + CANDY_R + cfg.hazardPad;
      if (dx * dx + dy * dy < rr * rr) { miss('🔥 Too hot! The fire got the candy.'); return; }
    }
  }
  if (cfg.movers) for (const m of lv.movers) {
    if (circleRect(c.x, c.y, CANDY_R + cfg.hazardPad, moverRect(m, s.t))) { miss('🧱 Bonked a moving ledge!'); return; }
  }
  if (c.y > H + 34 || c.x < -34 || c.x > W + 34) miss('🍬 The candy swung out of reach!');
}
function levelCleared() {
  const s = state;
  if (!s || s.phase !== 'playing') return;
  s.phase = 'cleared';
  const got = s.stars.filter((st) => st.got).length;
  s.lastStars = got; s.runStars += got;
  if (s.best === null || s.runStars > s.best) { s.best = s.runStars; saveBest(s.best); }
  const last = s.level === LEVELS.length - 1;
  s.message = last ? '🎉 Last frog fed! What a rescue!' :
    '🎉 Level ' + (s.level + 1) + ' cleared with ' + got + ' star' + (got === 1 ? '' : 's') + '! Next level coming up…';
  syncHud();
  if (last) { winRun(); return; }
  s.banner = { title: 'Yum! Level ' + (s.level + 1) + ' cleared!',
    sub: got > 0 ? '⭐'.repeat(got) + '  ' + got + ' star' + (got === 1 ? '' : 's') : 'Got there with no stars — still tasty!' };
  draw();
  later(nextLevel, 1400);
}
function miss(why) {
  const s = state;
  if (!s || s.phase !== 'playing' || s.over) return;
  s.hearts--;
  s.phase = 'failed';
  if (s.hearts <= 0) { s.hearts = 0; gameOver(why); return; }
  s.message = why + ' No worries — ' + (s.hearts === 1 ? '1 heart' : s.hearts + ' hearts') + ' left. Resetting the ropes…';
  syncHud(); draw(); later(reattempt, 1500);
}
function freshAttemptMessage() { const s = state; return 'Fresh ropes! ' + (s.cfg.hint ? LEVELS[s.level].hint : 'Try a different rope — or a different moment.'); }
function reattempt() { const s = state; if (s && !s.over) loadLevel(s.level, freshAttemptMessage()); }
function retryLevel() { const s = state; if (s && !s.over && s.phase !== 'cleared') loadLevel(s.level, freshAttemptMessage()); }
function winRun() {
  const s = state;
  if (!s || s.over) return;
  s.over = true; s.won = true; s.phase = 'over'; clearTimers();
  s.message = '🏆 All ' + LEVELS.length + ' frogs fed — candy rescued with ' + s.runStars + ' of ' + TOTAL_STARS + ' stars!';
  syncHud(); draw();
  if (typeof burstConfetti === 'function') burstConfetti();
  showModal('🏆 Candy Rescue!',
    'You fed all ' + LEVELS.length + ' hungry frogs and saved the candy! You collected ' + s.runStars + ' of ' + TOTAL_STARS +
    ' stars on ' + DIFFS[s.diff].label + ', and your best star total is now ' + s.best + '. Want to go back for every single star?',
    'Play Again', () => init(s.diff));
}
function gameOver(why) {
  const s = state;
  if (!s || s.over) return;
  s.over = true; s.won = false; s.phase = 'over'; clearTimers();
  s.message = why; syncHud(); draw();
  showModal('💔 Out of Hearts!',
    why + ' But look how far you got: level ' + (s.level + 1) + ' of ' + LEVELS.length + ' with ' + s.runStars +
    ' star' + (s.runStars === 1 ? '' : 's') + ' saved! Take a breath and try again — you can do it!',
    'Try Again', () => init(s.diff));
}
function cutRope(index) {
  const s = state;
  if (!s || s.over || s.phase !== 'playing') return;
  const rope = s.ropes[index];
  if (!rope || !rope.active) return;
  rope.active = false; rope.fade = 0.35;
  const left = s.ropes.filter((r) => r.active).length;
  s.message = left === 0 ? '✂️ Snip! No ropes left — the candy is flying free!' :
    '✂️ Snip! The candy swings on ' + left + ' rope' + (left === 1 ? '' : 's') + ' now.';
  syncHud();
}
function ropeAt(x, y, hit) {
  const s = state;
  let best = -1, bestD = Infinity;
  for (let i = 0; i < s.ropes.length; i++) {
    const r = s.ropes[i];
    if (!r.active) continue;
    const d = pointSegmentDistance(x, y, r.x, r.y, s.candy.x, s.candy.y);
    if (d < hit && d < bestD) { bestD = d; best = i; }
  }
  return best;
}
function onPointerDown(ev) {
  if (!state || state.over || state.phase !== 'playing') return;
  if (ev.preventDefault) ev.preventDefault();
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const scale = W / rect.width, x = (ev.clientX - rect.left) * scale, y = (ev.clientY - rect.top) * (H / rect.height);
  const idx = ropeAt(x, y, Math.max(18, 24 * scale));
  if (idx >= 0) cutRope(idx);
}
function onKeyDown(ev) {
  if (!state || state.over || state.phase !== 'playing') return;
  const tag = ev.target && ev.target.tagName ? String(ev.target.tagName).toUpperCase() : '';
  if (tag === 'SELECT' || tag === 'INPUT') return;
  if (ev.key === '1' || ev.key === '2' || ev.key === '3') cutRope(Number(ev.key) - 1);
}
function frame(now) {
  const s = state;
  if (!s) return;
  if (!s.last) s.last = now;
  let dt = (now - s.last) / 1000;
  s.last = now;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.05) dt = 0.05;
  if (s.phase === 'playing') update(dt);
  draw(); requestFrame();
}
function disc(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, PI2); ctx.fill(); }
function rr(x, y, w, h, r) {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath(); ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q); ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q); ctx.arcTo(x, y, x + w, y, q); ctx.closePath();
}
function label(text, x, y, font, color, align) {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y);
}
function drawCloud(x, y, k) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)'; ctx.beginPath();
  ctx.arc(x, y, 26 * k, 0, PI2); ctx.arc(x + 30 * k, y + 5 * k, 21 * k, 0, PI2);
  ctx.arc(x - 30 * k, y + 7 * k, 19 * k, 0, PI2); ctx.arc(x + 58 * k, y + 12 * k, 15 * k, 0, PI2); ctx.fill();
}
function drawBackdrop(s, lv) {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
  sky.addColorStop(0, '#86cdf0'); sky.addColorStop(0.55, '#c6ebfb'); sky.addColorStop(1, '#fff2d8');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255, 240, 170, 0.35)'; disc(772, 96, 66); ctx.fillStyle = '#ffe38a'; disc(772, 96, 42);
  drawCloud(150 + (s.t * 8) % 150, 110, 1); drawCloud(420 + (s.t * 5) % 210, 190, 0.75); drawCloud(680 + (s.t * 7) % 240, 70, 0.9);
  ctx.fillStyle = '#b7e4a8';
  ctx.beginPath(); ctx.ellipse(150, GROUND + 30, 340, 160, 0, 0, PI2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(760, GROUND + 40, 400, 180, 0, 0, PI2); ctx.fill();
  for (const tree of [[64, 116], [846, 96]]) { // candy lollipop trees
    const tx = tree[0], ty = GROUND - tree[1];
    ctx.fillStyle = '#f3d3b0'; ctx.fillRect(tx - 4, ty, 8, tree[1]);
    ctx.fillStyle = '#ffb8cc'; disc(tx, ty - 22, 32); ctx.fillStyle = '#fff'; disc(tx - 10, ty - 32, 7);
    ctx.fillStyle = '#ff8fae'; disc(tx + 8, ty - 12, 9); ctx.fillStyle = '#ffd6e2'; disc(tx - 6, ty - 8, 5);
  }
  ctx.fillStyle = '#8fd06d'; ctx.fillRect(0, GROUND, W, H - GROUND); ctx.fillStyle = '#a8e084'; ctx.fillRect(0, GROUND, W, 8);
  ctx.fillStyle = '#6fb955';
  for (let i = 0; i < 20; i++) {
    const gx = 22 + i * 46, gh = 9 + ((i * 7) % 5) * 2;
    ctx.beginPath(); ctx.moveTo(gx, GROUND + 8); ctx.lineTo(gx + 5, GROUND + 8 - gh); ctx.lineTo(gx + 10, GROUND + 8); ctx.closePath(); ctx.fill();
  }
  label('Level ' + (s.level + 1) + ' · ' + lv.name, 18, 17, '800 16px ' + GAME_FONT, 'rgba(51, 80, 94, 0.72)');
  label('❤️'.repeat(Math.max(0, s.hearts)) || '💔', W - 16, 22, '24px ' + EMOJI_FONT, '#fff', 'right');
}
function drawRopes(s) {
  const c = s.candy;
  for (const r of s.ropes) {
    if (!r.active && !(r.fade > 0)) continue;
    ctx.globalAlpha = r.active ? 1 : Math.max(0, Math.min(1, r.fade / 0.35)); ctx.lineCap = 'round';
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(c.x, c.y); ctx.stroke();
    ctx.strokeStyle = '#e8bd80'; ctx.lineWidth = 3.5; ctx.setLineDash([8, 9]);
    ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(c.x, c.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#6d4622'; disc(r.x, r.y, 15); ctx.fillStyle = '#c08445'; disc(r.x, r.y, 10);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'; disc(r.x - 3, r.y - 3, 3); ctx.globalAlpha = 1;
  }
}
function starPath(cx, cy, outer, inner, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? outer : inner, a = rot + i * Math.PI / 5 - Math.PI / 2;
    const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}
function drawStars(s) {
  for (let i = 0; i < s.stars.length; i++) {
    const st = s.stars[i];
    if (st.got) continue;
    const bob = Math.sin(s.t * 3 + i * 1.7) * 3;
    ctx.fillStyle = 'rgba(255, 235, 130, 0.30)'; disc(st.x, st.y + bob, 30);
    starPath(st.x, st.y + bob, 18, 8.5, Math.sin(s.t * 2 + i) * 0.18);
    ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.strokeStyle = '#e59a00'; ctx.lineWidth = 3; ctx.stroke();
  }
}
function drawHazards(s, lv) {
  for (const hz of lv.hazards) {
    if (hz.kind === 'spike') {
      const n = Math.max(1, Math.floor(hz.w / 26)), bw = hz.w / n, base = hz.y + hz.h - 9;
      rr(hz.x, base, hz.w, 9, 4); ctx.fillStyle = '#5d6b7a'; ctx.fill();
      for (let i = 0; i < n; i++) {
        const x0 = hz.x + i * bw, grad = ctx.createLinearGradient(x0, hz.y, x0 + bw, hz.y + hz.h);
        grad.addColorStop(0, '#f1f5f9'); grad.addColorStop(0.55, '#cbd5e1'); grad.addColorStop(1, '#64748b');
        ctx.fillStyle = grad; ctx.beginPath();
        ctx.moveTo(x0 + 1.5, base + 1); ctx.lineTo(x0 + bw / 2, hz.y + 2); ctx.lineTo(x0 + bw - 1.5, base + 1); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.5; ctx.stroke();
      }
    } else {
      const pulse = 1 + 0.05 * Math.sin(s.t * 12 + hz.x);
      ctx.fillStyle = 'rgba(255, 96, 60, 0.16)'; disc(hz.x, hz.y, (hz.r + 8) * pulse);
      ctx.strokeStyle = 'rgba(255, 96, 60, 0.5)'; ctx.lineWidth = 2.5; ctx.setLineDash([5, 7]);
      ctx.beginPath(); ctx.arc(hz.x, hz.y, hz.r, 0, PI2); ctx.stroke(); ctx.setLineDash([]);
      label('🔥', hz.x, hz.y + 2, Math.round(hz.r * 2.5 * pulse) + 'px ' + EMOJI_FONT, '#fff', 'center');
    }
  }
  if (!s.cfg.movers) return;
  for (const m of lv.movers) { // moving spiky ledges (Hard only)
    const r = moverRect(m, s.t), teeth = Math.max(2, Math.floor(r.w / 26)), tw = r.w / teeth;
    ctx.fillStyle = '#ffd166';
    for (let i = 0; i < teeth; i++) {
      ctx.beginPath(); ctx.moveTo(r.x + i * tw + 1, r.y + 2); ctx.lineTo(r.x + i * tw + tw / 2, r.y - 8); ctx.lineTo(r.x + (i + 1) * tw - 1, r.y + 2);
      ctx.closePath(); ctx.fill();
    }
    rr(r.x, r.y, r.w, r.h, 8);
    const grad = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    grad.addColorStop(0, '#8ea2b8'); grad.addColorStop(1, '#4f6076');
    ctx.fillStyle = grad; ctx.fill(); ctx.strokeStyle = '#334155'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'; rr(r.x + 8, r.y + 5, r.w - 16, 3, 1.5); ctx.fill();
  }
}
function drawFrog(s, lv) {
  const fx = lv.frog.x, fy = lv.frog.y, R = FROG_R + s.cfg.pad, c = s.candy;
  const near = Math.hypot(c.x - fx, c.y - fy) < 160;
  if (fy + 44 < GROUND - 2) { // a mid-air frog sits on a lily pad
    ctx.fillStyle = '#5fae57'; ctx.beginPath(); ctx.ellipse(fx, fy + 44, 60, 16, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = '#8fd67c'; ctx.beginPath(); ctx.ellipse(fx, fy + 38, 54, 13, 0, 0, PI2); ctx.fill();
  }
  if (near) { ctx.fillStyle = 'rgba(255, 224, 102, 0.28)'; disc(fx, fy, R + 16); }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'; ctx.lineWidth = 3.5;
  ctx.setLineDash([8, 10]); ctx.lineDashOffset = -s.t * 24;
  ctx.beginPath(); ctx.arc(fx, fy, R + 6, 0, PI2); ctx.stroke();
  ctx.setLineDash([]); ctx.lineDashOffset = 0;
  label('🐸', fx, fy, Math.round(near ? 82 : 74) + 'px ' + EMOJI_FONT, '#fff', 'center');
}
function drawCandy(s) {
  const c = s.candy;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)'; disc(c.x, c.y, 32);
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.angle);
  label('🍬', 0, 2, '54px ' + EMOJI_FONT, '#fff', 'center');
  ctx.restore();
}
function drawOverlay(s) {
  if (s.phase === 'failed') { ctx.fillStyle = 'rgba(255, 80, 80, 0.13)'; ctx.fillRect(0, 0, W, H); }
  if (!s.banner) return;
  rr(W / 2 - 280, 220, 560, 150, 26); ctx.fillStyle = 'rgba(51, 80, 94, 0.88)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'; ctx.lineWidth = 3; ctx.stroke();
  label(s.banner.title, W / 2, 272, '800 38px ' + GAME_FONT, '#ffffff', 'center');
  label(s.banner.sub, W / 2, 328, '700 26px ' + GAME_FONT, '#ffe17d', 'center');
}
function draw() {
  const s = state;
  if (!s || !ctx) return;
  const lv = LEVELS[s.level];
  ctx.save();
  drawBackdrop(s, lv); drawRopes(s); drawStars(s); drawHazards(s, lv); drawFrog(s, lv); drawCandy(s); drawOverlay(s);
  ctx.restore();
}
canvas.addEventListener('pointerdown', onPointerDown);
document.addEventListener('keydown', onKeyDown);
$('#retry-btn').addEventListener('click', retryLevel);
initGameFrame({
  title: 'Rope Rescue',
  emoji: '✂️',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});
init('easy');
