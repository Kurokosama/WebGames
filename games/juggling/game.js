'use strict';

let state = null;
let runGen = 0;

const BEST_KEY = 'best-juggling';
const W = 900;
const H = 560;
const HAND_Y = 430;
const HANDS = [{ x: 224, y: HAND_Y, r: 48 }, { x: 676, y: HAND_Y, r: 48 }];
const BALL_EMOJI = ['🟡', '🔵', '🟣'];
const BALL_COLOR = ['#f4c33d', '#4a9fe6', '#9a70dd'];
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const FONT = '"Baloo 2", "Comic Sans MS", "Segoe UI", sans-serif';
const DIFFS = {
  easy: { startBalls: 3, maxBalls: 4, period: 1180, minPeriod: 1000, speedUp: 0.97, window: 200, hearts: 4 },
  medium: { startBalls: 3, maxBalls: 5, period: 1000, minPeriod: 840, speedUp: 0.965, window: 155, hearts: 3 },
  hard: { startBalls: 4, maxBalls: 5, period: 860, minPeriod: 700, speedUp: 0.96, window: 115, hearts: 3 }
};

/* One helper owns every timer: setTimeout, setInterval and requestAnimationFrame. */
const Timer = {
  timeouts: new Set(), intervals: new Set(), frames: new Set(),
  after(ms, fn) {
    const gen = runGen;
    const id = setTimeout(() => { Timer.timeouts.delete(id); if (gen === runGen) fn(); }, ms);
    Timer.timeouts.add(id); return id;
  },
  every(ms, fn) {
    const gen = runGen;
    const id = setInterval(() => { if (gen === runGen) fn(); }, ms);
    Timer.intervals.add(id); return id;
  },
  frame(fn) {
    const gen = runGen;
    const id = requestAnimationFrame((now) => { Timer.frames.delete(id); if (gen === runGen) fn(now); });
    Timer.frames.add(id); return id;
  },
  clear() {
    Timer.timeouts.forEach((id) => clearTimeout(id));
    Timer.intervals.forEach((id) => clearInterval(id));
    Timer.frames.forEach((id) => cancelAnimationFrame(id));
    Timer.timeouts.clear(); Timer.intervals.clear(); Timer.frames.clear();
  }
};
function clearTimers() { Timer.clear(); }

const canvas = document.getElementById('game-canvas');
const ctx = canvas ? canvas.getContext('2d') : null;
if (canvas) { canvas.width = W; canvas.height = H; }
function el(id) { return document.getElementById(id); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
// Catch beats alternate hands: even beats arrive at the right hand (1), odd beats at the left (0).
function handOf(beat) { return ((beat % 2) + 2) % 2 === 0 ? 1 : 0; }
function periodFor(level, cfg) { return Math.max(cfg.minPeriod, cfg.period * Math.pow(cfg.speedUp, level - 1)); }
function ballsFor(level, cfg) { return Math.min(cfg.maxBalls, cfg.startBalls + level - 1); }
function setText(id, value) { const node = el(id); if (node) node.textContent = value; }
function readBest() {
  try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (e) { return 0; }
}
function say(text, tone, hold) {
  if (!state) return;
  state.msg = text; state.tone = tone || 'calm'; state.msgUntil = state.time + (hold || 1.2);
}
function syncStats() {
  const s = state;
  if (!s) return;
  setText('catches', String(s.catches)); setText('level', String(s.level));
  setText('best', String(s.best)); setText('lives', s.hearts > 0 ? '❤️'.repeat(s.hearts) : '💔');
}
function currentTarget() {
  const s = state;
  if (!s || !s.balls.length) return null;
  let best = s.balls[0];
  for (let i = 1; i < s.balls.length; i++) if (s.balls[i].arriveAt < best.arriveAt) best = s.balls[i];
  return best;
}
function paintHands() {
  const s = state;
  if (!s) return;
  let aim = -1, hot = false;
  if (s.phase === 'playing') { const t = currentTarget(); if (t) { aim = t.to; hot = s.time >= t.arriveAt - s.cfg.window / 1000; } }
  if (aim === s.aimHand && hot === s.aimHot) return;
  s.aimHand = aim; s.aimHot = hot;
  const left = el('hand-left'), right = el('hand-right');
  if (left) { left.classList.toggle('aim', aim === 0); left.classList.toggle('hot', aim === 0 && hot); }
  if (right) { right.classList.toggle('aim', aim === 1); right.classList.toggle('hot', aim === 1 && hot); }
}
function spawnBurst(kind, hand) {
  const s = state;
  const x = kind === 'drop' ? W / 2 : HANDS[hand].x;
  const y = kind === 'drop' ? 250 : HANDS[hand].y - 30;
  const palette = kind === 'drop' ? ['#9fb3bd', '#c9d6dd', '#ffb199'] : ['#ffe066', '#8fe0a5', '#8fd0ff', '#ffb3c7'];
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 150;
    s.burst.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 70, life: 0.55 + Math.random() * 0.3, r: 3 + Math.random() * 4, color: palette[i % palette.length] });
  }
}

/* Serve a fresh pattern from the current level. Balls arrive one per beat, alternating hands. */
function beginRound(msg) {
  const s = state;
  const n = ballsFor(s.level, s.cfg), P = periodFor(s.level, s.cfg) / 1000;
  s.period = P; s.balls = []; s.phase = 'playing'; s.resetTimer = 0;
  const t0 = s.time + 2.15;
  for (let k = 0; k < n; k++) {
    const arriveAt = t0 + k * P;
    s.balls.push({ id: s.nextId, come: s.nextId % 3, arriveBeat: k, arriveAt: arriveAt, startAt: arriveAt - n * P, from: handOf(k - n), to: handOf(k) });
    s.nextId += 1;
  }
  say(msg || 'Catch the ball as the ring closes!', 'calm', 2.0);
  paintHands();
}
function init(diff) {
  clearTimers();
  runGen += 1;
  const d = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[d];
  state = {
    diff: d, cfg: cfg, phase: 'playing', time: 0, lastTs: 0,
    level: 1, catches: 0, hearts: cfg.hearts, period: periodFor(1, cfg) / 1000,
    balls: [], nextId: 0, best: readBest(), msg: '', tone: 'calm', msgUntil: 0,
    shake: 0, flash: 0, burst: [], resetTimer: 0, resetTotal: 1.5, resetWhy: '', resetDetail: '',
    aimHand: -1, aimHot: false, result: null
  };
  if (typeof window.hideModal === 'function') window.hideModal();
  syncStats();
  beginRound('Watch the ring — tap ← or → as it closes!');
  draw();
  Timer.frame(frame);
}

/* A catch moves the caught ball to the back of the queue, keeps the beat grid steady,
   and grows the pattern (and quickens it) on every tenth catch. */
function catchBall(target, hand, offsetMs) {
  const s = state, cfg = s.cfg;
  const oldN = s.balls.length, beatTime = target.arriveAt, b = target.arriveBeat;
  s.catches += 1;
  target.arriveBeat = b + oldN; target.from = hand; target.startAt = s.time;
  target.to = handOf(target.arriveBeat);
  const newLevel = 1 + Math.floor(s.catches / 10);
  const leveled = newLevel > s.level;
  let grew = false;
  if (leveled) {
    s.level = newLevel;
    s.period = periodFor(s.level, cfg) / 1000;
    const want = ballsFor(s.level, cfg);
    for (let k = oldN; k < want; k++) {
      const id = s.nextId; s.nextId += 1;
      s.balls.push({ id: id, come: id % 3, arriveBeat: b + k + 1, arriveAt: 0, startAt: s.time, from: hand, to: handOf(b + k + 1) });
      grew = true;
    }
  }
  const sorted = s.balls.slice().sort((p, q) => p.arriveBeat - q.arriveBeat);
  for (let i = 0; i < sorted.length; i++) sorted[i].arriveAt = beatTime + (i + 1) * s.period;
  const perfect = Math.abs(offsetMs) <= cfg.window * 0.35;
  s.flash = 0.55; s.shake = 0.25;
  spawnBurst('catch', hand);
  if (leveled && grew) say('Level ' + s.level + '! ' + ballsFor(s.level, cfg) + ' balls — you can do it!', 'good', 1.6);
  else if (leveled) say('Level ' + s.level + '! A little faster now — keep the rhythm!', 'good', 1.6);
  else say(perfect ? 'Perfect catch!' : 'Nice catch!', 'good', 0.7);
  syncStats();
  return { type: 'catch', hand: hand, perfect: perfect, level: s.level, balls: s.balls.length, score: s.catches };
}
function drop(reason, hand) {
  const s = state;
  if (!s || s.phase !== 'playing') return { type: 'idle' };
  s.hearts -= 1; s.shake = 1; s.flash = 1; s.balls = [];
  spawnBurst('drop', 0);
  syncStats();
  const why = reason === 'wrong' ? 'Wrong hand!' : reason === 'early' ? 'Too early!' : 'Too late!';
  let detail = 'Tap as the ring meets the hand.';
  if (reason === 'wrong') detail = 'That one was heading for the ' + (hand === 0 ? 'right' : 'left') + ' hand.';
  else if (reason === 'early') detail = 'Wait for the ring to close around the hand.';
  if (s.hearts <= 0) return gameOver();
  s.phase = 'reset'; s.resetTimer = 1.5; s.resetTotal = 1.5;
  s.resetWhy = why; s.resetDetail = detail; paintHands();
  return { type: 'drop', reason: reason, hearts: s.hearts, over: false };
}
function gameOver() {
  const s = state;
  s.phase = 'over'; s.balls = [];
  paintHands();
  const record = s.catches > s.best;
  if (record) { s.best = s.catches; try { localStorage.setItem(BEST_KEY, String(s.best)); } catch (e) { /* storage may be unavailable */ } }
  syncStats();
  s.result = { catches: s.catches, best: s.best, record: record };
  const title = record ? '🏆 New Best!' : s.catches >= 10 ? '😅 Great Juggling!' : '🌱 Good Try!';
  const text = record
    ? 'You caught ' + s.catches + ' in a row — a brand-new best! Your best is now ' + s.best + '.'
    : 'You caught ' + s.catches + ' ball' + (s.catches === 1 ? '' : 's') + ' before the last drop. Your best is ' + s.best + '. Shake it off and try again!';
  const d = s.diff;
  if (typeof window.showModal === 'function') window.showModal(title, text, 'Play Again', () => init(d));
  if (record && typeof window.burstConfetti === 'function') window.burstConfetti();
  return { type: 'over', catches: s.catches, best: s.best, record: record };
}
function pressHand(hand) {
  const s = state;
  if (!s || s.phase !== 'playing') return { type: 'idle' };
  const target = currentTarget();
  if (!target) return { type: 'idle' };
  const offset = (s.time - target.arriveAt) * 1000;
  if (hand !== target.to) return drop('wrong', hand);
  if (offset < -s.cfg.window) return drop('early', hand);
  if (offset > s.cfg.window) return drop('late', hand);
  return catchBall(target, hand, offset);
}
function update(dt) {
  const s = state;
  if (!s) return;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;
  s.time += dt;
  if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 2.2);
  if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 2.6);
  for (let i = s.burst.length - 1; i >= 0; i--) {
    const p = s.burst[i];
    p.life -= dt;
    if (p.life <= 0) { s.burst.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt;
  }
  if (s.phase === 'reset') { s.resetTimer -= dt; if (s.resetTimer <= 0) beginRound('Here comes the next one — you got this!'); }
  else if (s.phase === 'playing') { const t = currentTarget(); if (t && s.time > t.arriveAt + s.cfg.window / 1000) drop('late', t.to); }
  paintHands();
}
function frame(now) {
  if (!state) return;
  if (!state.lastTs) state.lastTs = now;
  const dt = (now - state.lastTs) / 1000;
  state.lastTs = now;
  update(dt);
  draw();
  if (state && state.phase !== 'over') Timer.frame(frame);
}

/* ---------- drawing ---------- */
function skin(x0, y0, x1, y1, c0, c1) {
  try {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    if (g && typeof g.addColorStop === 'function') { g.addColorStop(0, c0); g.addColorStop(1, c1); return g; }
  } catch (e) { /* fall through to a flat color */ }
  return c0;
}
function rr(x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
function ballXY(ball, p) {
  const a = HANDS[ball.from], b = HANDS[ball.to];
  const ay = a.y - 26, by = b.y - 26;
  return { x: a.x + (b.x - a.x) * p, y: ay + (by - ay) * p - Math.sin(Math.PI * p) * 232 };
}
function drawBackdrop() {
  ctx.fillStyle = skin(0, 0, 0, H, '#e2f4ff', '#fff4dd'); ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255, 222, 150, 0.32)';
  ctx.beginPath(); ctx.arc(450, 330, 255, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  for (let i = 0; i < 6; i++) {
    const cx = 84 + i * 150, cy = 300 + (i % 2 ? 36 : -30);
    ctx.beginPath();
    ctx.arc(cx, cy, 25, 0, Math.PI * 2); ctx.arc(cx + 28, cy - 9, 19, 0, Math.PI * 2); ctx.arc(cx - 26, cy + 4, 17, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(91, 122, 134, 0.45)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 22); ctx.quadraticCurveTo(450, 58, 900, 22); ctx.stroke();
  const flagColors = ['#ff8f7a', '#ffd166', '#7ed6c1', '#7fc4f0', '#c4a3f0'];
  for (let i = 0; i < 15; i++) {
    const t = (i + 0.5) / 15, gx = t * W, gy = 22 + 72 * t * (1 - t);
    ctx.fillStyle = flagColors[i % flagColors.length];
    ctx.beginPath(); ctx.moveTo(gx - 15, gy); ctx.lineTo(gx + 15, gy); ctx.lineTo(gx, gy + 32); ctx.closePath(); ctx.fill();
  }
  for (let i = 0; i < 16; i++) {
    const dx = 40 + ((i * 173) % 820), dy = 150 + ((i * 97) % 300);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath(); ctx.arc(dx, dy, 4 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
}
function drawStage() {
  ctx.fillStyle = '#e7c38a';
  ctx.beginPath(); ctx.ellipse(450, 498, 402, 56, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f8dfb6';
  ctx.beginPath(); ctx.ellipse(450, 492, 382, 46, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(450, 492, 300, 32, 0, 0, Math.PI * 2); ctx.stroke();
}
function drawBalls(s) {
  const target = s.phase === 'playing' ? currentTarget() : null;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < s.balls.length; i++) {
      const b = s.balls[i], isT = b === target;
      if ((pass === 0) === isT || s.time < b.startAt) continue;
      const p = clamp((s.time - b.startAt) / Math.max(0.05, b.arriveAt - b.startAt), 0, 1);
      const pos = ballXY(b, p);
      for (let k = 3; k >= 1; k--) {
        const tp = p - k * 0.04;
        if (tp <= 0) continue;
        const tr = ballXY(b, tp);
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (0.26 - k * 0.06) + ')';
        ctx.beginPath(); ctx.arc(tr.x, tr.y, 19 - k * 3, 0, Math.PI * 2); ctx.fill();
      }
      const r = isT ? 29 : 25;
      if (isT) { ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'; ctx.beginPath(); ctx.arc(pos.x, pos.y, r + 11, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = BALL_COLOR[b.come % 3];
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = isT ? '#ffffff' : 'rgba(255, 255, 255, 0.7)'; ctx.lineWidth = isT ? 5 : 3; ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.beginPath(); ctx.arc(pos.x - r * 0.34, pos.y - r * 0.36, r * 0.17, 0, Math.PI * 2); ctx.fill();
      ctx.font = (isT ? 34 : 28) + 'px ' + EMOJI_FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff';
      ctx.fillText(BALL_EMOJI[b.come % 3], pos.x, pos.y + 2);
      ctx.textBaseline = 'alphabetic';
    }
  }
}
function drawHands(s) {
  const target = s.phase === 'playing' ? currentTarget() : null;
  for (let h = 0; h < 2; h++) {
    const hd = HANDS[h], isT = !!target && target.to === h;
    const lead = isT ? target.arriveAt - s.time : 0;
    const hot = isT && Math.abs(lead) <= s.cfg.window / 1000;
    if (isT) {
      ctx.fillStyle = hot ? 'rgba(83, 203, 126, 0.36)' : 'rgba(255, 209, 102, 0.4)';
      ctx.beginPath(); ctx.arc(hd.x, hd.y, 88 + Math.sin(s.time * 8) * 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = isT ? (hot ? '#c8f7d6' : '#fff0b9') : '#ffffff';
    ctx.beginPath(); ctx.arc(hd.x, hd.y, hd.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = isT ? (hot ? '#2fae66' : '#f0b23c') : 'rgba(91, 122, 134, 0.22)'; ctx.lineWidth = isT ? 6 : 3; ctx.stroke();
    ctx.font = '50px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff';
    ctx.fillText('🤲', hd.x, hd.y + 2);
    if (isT) {
      const outer = hd.r + 8 + clamp(lead, 0, 0.92) * 72;
      ctx.strokeStyle = hot ? '#2fae66' : 'rgba(255, 255, 255, 0.92)'; ctx.lineWidth = hot ? 8 : 5;
      ctx.beginPath(); ctx.arc(hd.x, hd.y, outer, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.textBaseline = 'alphabetic'; ctx.font = '800 23px ' + FONT;
    rr(hd.x - 68, hd.y + 56, 136, 36, 18);
    ctx.fillStyle = isT ? (hot ? '#2fae66' : '#33505e') : 'rgba(51, 80, 94, 0.55)'; ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillText(h === 0 ? '← LEFT' : 'RIGHT →', hd.x, hd.y + 82);
    if (isT && hot) {
      rr(hd.x - 44, hd.y - 106, 88, 36, 18); ctx.fillStyle = '#1c7a45'; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = '800 22px ' + FONT; ctx.fillText('NOW!', hd.x, hd.y - 80);
    }
  }
}
function drawBurst(s) {
  for (let i = 0; i < s.burst.length; i++) {
    const p = s.burst[i], a = clamp(p.life / 0.35, 0, 1);
    ctx.fillStyle = p.color; ctx.globalAlpha = a;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, p.r * (0.35 + a * 0.65)), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function textWidth(label, fallback) {
  try {
    const m = ctx.measureText(label);
    if (m && typeof m.width === 'number' && isFinite(m.width)) return m.width;
  } catch (e) { /* use the fallback */ }
  return fallback;
}
function drawHud(s) {
  const label = 'Level ' + s.level + ' · ' + ballsFor(s.level, s.cfg) + ' balls';
  ctx.font = '800 21px ' + FONT; ctx.textAlign = 'left';
  const pillW = Math.min(300, textWidth(label, 208) + 34);
  rr(18, 22, pillW, 42, 21); ctx.fillStyle = 'rgba(51, 80, 94, 0.84)'; ctx.fill();
  ctx.fillStyle = '#fff8e8'; ctx.fillText(label, 36, 51);
  ctx.textAlign = 'right'; ctx.font = '26px ' + EMOJI_FONT;
  ctx.fillText(s.hearts > 0 ? '❤️'.repeat(s.hearts) : '💔', 882, 54);
  if (s.msg && s.time < s.msgUntil) {
    ctx.font = '800 27px ' + FONT; ctx.textAlign = 'center';
    const w = Math.min(780, textWidth(s.msg, 420) + 70);
    rr(450 - w / 2, 78, w, 48, 24);
    ctx.fillStyle = s.tone === 'bad' ? 'rgba(214, 84, 62, 0.94)' : s.tone === 'good' ? 'rgba(47, 150, 95, 0.94)' : 'rgba(51, 80, 94, 0.86)';
    ctx.fill();
    ctx.fillStyle = '#fffaf0'; ctx.fillText(s.msg, 450, 111);
  }
}
function drawReset(s) {
  rr(160, 194, 580, 196, 28); ctx.fillStyle = 'rgba(255, 250, 240, 0.94)'; ctx.fill();
  ctx.strokeStyle = '#ffc94d'; ctx.lineWidth = 6; ctx.stroke();
  ctx.textAlign = 'center'; ctx.fillStyle = '#c2452f'; ctx.font = '800 42px ' + FONT;
  ctx.fillText(s.resetWhy || 'Oops!', 450, 256);
  ctx.fillStyle = '#33505e'; ctx.font = '700 23px ' + FONT; ctx.fillText(s.resetDetail || '', 450, 296);
  ctx.fillStyle = '#5b7a86'; ctx.font = '700 21px ' + FONT;
  ctx.fillText(s.hearts + ' heart' + (s.hearts === 1 ? '' : 's') + ' left — take a breath, here comes the next ball!', 450, 330);
  rr(330, 350, 240, 14, 7); ctx.fillStyle = 'rgba(51, 80, 94, 0.15)'; ctx.fill();
  const frac = clamp(s.resetTimer / (s.resetTotal || 1), 0, 1);
  if (frac > 0.03) { rr(330, 350, 240 * frac, 14, 7); ctx.fillStyle = '#ffb23c'; ctx.fill(); }
}
function draw() {
  const s = state;
  if (!s || !ctx) return;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (s.shake > 0) ctx.translate(Math.sin(s.time * 80) * 6 * s.shake, 0);
  drawBackdrop();
  drawStage();
  drawBalls(s);
  drawHands(s);
  drawBurst(s);
  drawHud(s);
  if (s.phase === 'reset') drawReset(s);
  ctx.restore();
}

/* ---------- input ---------- */
function pressFromButton(hand) {
  return function (e) {
    if (e && e.preventDefault) e.preventDefault();
    pressHand(hand);
  };
}
function bindInput() {
  const left = el('hand-left'), right = el('hand-right');
  if (left) left.addEventListener('pointerdown', pressFromButton(0));
  if (right) right.addEventListener('pointerdown', pressFromButton(1));
  if (canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      if (e && e.preventDefault) e.preventDefault();
      const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { left: 0, width: W };
      const x = ((e.clientX - rect.left) / (rect.width || W)) * W;
      pressHand(x < W / 2 ? 0 : 1);
    });
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const key = e.key;
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') { e.preventDefault(); pressHand(0); }
    else if (key === 'ArrowRight' || key === 'd' || key === 'D') { e.preventDefault(); pressHand(1); }
  });
}

window.__juggleUp = {
  get state() { return state; },
  init: init, update: update, draw: draw, press: pressHand,
  currentTarget: currentTarget, ballsFor: ballsFor, periodFor: periodFor, DIFFS: DIFFS
};

bindInput();

initGameFrame({
  title: 'Juggle Up',
  emoji: '🤹',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
