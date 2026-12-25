'use strict';
let state = null;
const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
const W = 900, H = 520, TAU = Math.PI * 2, GROUND = 438, PPM = 112;
const START_H = 1.0, TOP_H = 2.0, STEP_H = 0.1;
const RUN_X = 84, PLANT_X = 420, BAR_X = 600, BAR_HALF = 24, CRUISE_Y = 366, LAND_Y = GROUND - 18;
const BODY_L = 30, BODY_R = 8, BAR_R = 3.5, LAUNCH_VX = 250, BEST_KEY = 'best-pole-vault';
const RUN_HINT = 'Tap ◀ or ▶ (or ← → keys) to start running, then alternate to fill the green pace zone before the plant line!';
const FONT = '"Baloo 2", "Comic Sans MS", "Segoe UI", sans-serif';
// Every window tightens and the run-up gets faster as the tier rises.
const DIFFS = {
  easy: { runTime: 3.2, gain: 0.055, decay: 0.04, start: 0.35, lo: 0.55, hi: 0.90, markSpeed: 0.60, winW: 0.22, winShrink: 0.006, winMin: 0.09, spin: 6.0, drift: 0.5, clear: 38 },
  medium: { runTime: 2.8, gain: 0.050, decay: 0.06, start: 0.32, lo: 0.60, hi: 0.88, markSpeed: 0.75, winW: 0.17, winShrink: 0.008, winMin: 0.06, spin: 7.0, drift: 0.7, clear: 34 },
  hard: { runTime: 2.5, gain: 0.050, decay: 0.065, start: 0.30, lo: 0.64, hi: 0.86, markSpeed: 0.90, winW: 0.125, winShrink: 0.010, winMin: 0.045, spin: 8.0, drift: 1.0, clear: 30 }
};
const el = {
  score: $('#score'), height: $('#height'), hearts: $('#hearts'), best: $('#best'),
  hint: $('#hint'), action: $('#btn-action'), left: $('#btn-left'), right: $('#btn-right')
};

// Tracked timers: this single animation loop is the only timer the game runs.
let frameId = 0, generation = 0;
function clearTimers() { generation++; if (frameId) cancelAnimationFrame(frameId); frameId = 0; }
function startLoop() {
  const mine = generation; let last = 0;
  const frame = (now) => {
    if (mine !== generation || !state) return; // stale callback: never re-arm
    frameId = requestAnimationFrame(frame);
    const t = typeof now === 'number' ? now : last + 16.7;
    if (!last) last = t;
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
    last = t;
    if (dt > 0) update(dt);
    draw();
  };
  frameId = requestAnimationFrame(frame);
}
const m = (h) => h.toFixed(2) + ' m';
function readBest() {
  try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (e) { return 0; }
}
function saveBest(v) { try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* storage off */ } }
function popup(title, text) { if (typeof window.showModal === 'function') window.showModal(title, text, 'Play Again', () => init(state.diff)); }
function closeModal() { if (typeof window.hideModal === 'function') window.hideModal(); else $('#modal').classList.add('hidden'); }

function init(diff) {
  clearTimers();
  if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
  const key = DIFFS[diff] ? diff : 'easy';
  state = {
    diff: key, cfg: DIFFS[key], phase: 'run', pause: null, pauseT: 0, pose: 'run',
    hearts: 3, score: 0, clears: 0, best: readBest(), record: false, won: false, barH: START_H, bar: null,
    pace: DIFFS[key].start, nextFoot: 0, runT: 0, stride: 0, dustT: 0, started: false, markT: 0, markDir: 1, winW: 0,
    hipX: RUN_X, hipY: CRUISE_Y, vy: 0, grav: 0, rot: -Math.PI / 2, flightT: 0,
    tuck: false, hit: false, passed: false, landed: false, msg: '', msgT: 0, msgColor: '#fff', t: 0, shake: 0, fx: []
  };
  closeModal(); setHint(RUN_HINT); syncHud(); syncButtons(); syncFeet(); draw(); startLoop();
}
function syncHud() {
  const s = state;
  if (el.score) el.score.textContent = String(s.score);
  if (el.height) el.height.textContent = m(s.barH);
  if (el.hearts) el.hearts.textContent = '❤️'.repeat(s.hearts) + '🤍'.repeat(3 - s.hearts);
  if (el.best) el.best.textContent = s.best > 0 ? String(s.best) : '—';
}
function setHint(text) { if (el.hint) el.hint.textContent = text; }
function syncButtons() {
  const s = state;
  if (!s) return;
  const p = s.phase, active = p === 'plant' || (p === 'vault' && !s.hit && !s.landed);
  if (el.left) el.left.disabled = p !== 'run';
  if (el.right) el.right.disabled = p !== 'run';
  if (el.action) { el.action.disabled = !active; el.action.textContent = p === 'plant' ? '🌱 Plant!' : p === 'vault' ? (s.tuck ? '🤸 Tap to EXTEND!' : '🌀 Tap to TUCK!') : p === 'run' ? (s.started ? '🏃 Sprinting to the line…' : '🏃 Tap ◀ or ▶ to run!') : p === 'over' ? '🏁 Finished' : '⏳ Get set…'; }
}
function syncFeet() {
  const s = state;
  if (!s || !el.left || !el.right) return;
  const running = s.phase === 'run';
  el.left.classList.toggle('next', running && s.nextFoot === -1);
  el.right.classList.toggle('next', running && s.nextFoot === 1);
}

// ---- tiny fx ----
function puff(x, y, color) { state.fx.push({ x, y, vx: -18 - Math.random() * 36, vy: -8 - Math.random() * 22, g: 30, life: 0.45, max: 0.45, r: 4 + Math.random() * 3, grow: 1, color }); }
function spark(x, y, color) {
  const a = Math.random() * TAU, v = 50 + Math.random() * 130;
  state.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, g: 180, life: 0.6 + Math.random() * 0.4, max: 1, r: 2 + Math.random() * 2.5, color });
}
function fxFloat(x, y, text, color) { state.fx.push({ x, y, vx: 0, vy: -44, g: 0, life: 1.1, max: 1.1, text, color }); }
function updateFx(dt) {
  const fx = state.fx;
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.life -= dt;
    if (f.life <= 0) { fx.splice(i, 1); continue; }
    f.x += f.vx * dt; f.y += f.vy * dt; f.vy += (f.g || 0) * dt;
  }
}

// ---- state machine ----
function resetRun() {
  const s = state;
  s.phase = 'run'; s.pause = null; s.pose = 'run'; s.bar = null; s.runT = 0; s.flightT = 0; s.dustT = 0; s.pace = s.cfg.start; s.nextFoot = 0; s.stride = 0; s.started = false;
  s.hipX = RUN_X; s.hipY = CRUISE_Y; s.rot = -Math.PI / 2; s.tuck = false; s.hit = false; s.passed = false; s.landed = false;
  s.msg = ''; s.msgT = 0; s.winW = 0; s.markT = 0; s.markDir = 1;
  setHint(RUN_HINT); syncButtons(); syncFeet();
}
function tapFoot(dir) {
  const s = state;
  if (!s || s.phase !== 'run') return;
  if (s.nextFoot !== 0 && dir !== s.nextFoot) { s.msg = 'Other foot!'; s.msgT = 0.55; s.msgColor = '#ffe08a'; return; }
  s.started = true;
  s.pace = Math.min(1.15, s.pace + s.cfg.gain); s.nextFoot = -dir; s.stride += 1.25;
  puff(s.hipX - 8, GROUND - 2, '#f7e3c8'); syncFeet();
}
function foul(msg, hint) {
  const s = state;
  s.phase = 'pause'; s.pause = 'foul'; s.pauseT = 1.2; s.msg = msg; s.msgT = 1.2; s.msgColor = '#ffe08a';
  setHint('💪 ' + hint); syncButtons(); syncFeet();
}
function updateRun(dt) {
  const s = state, c = s.cfg;
  if (!s.started) { s.hipX = RUN_X; s.hipY = CRUISE_Y; return; } // wait for the first tap
  s.runT += dt; s.pace = Math.max(0.04, s.pace - c.decay * dt);
  s.hipX = RUN_X + (PLANT_X - RUN_X) * Math.min(1, s.runT / c.runTime); s.hipY = CRUISE_Y;
  s.stride += dt * (7 + s.pace * 11); s.dustT -= dt;
  if (s.dustT <= 0) { s.dustT = 0.075; puff(s.hipX - 14, GROUND - 2, '#f4dcc0'); }
  if (s.runT >= c.runTime) arrive();
}
function arrive() {
  const s = state, c = s.cfg;
  if (s.pace < c.lo) foul('Too slow — no lift!', 'Tap a little faster next run — fill the green zone before the plant line.');
  else if (s.pace > c.hi) foul('Too fast to plant!', 'Ease off the taps next run — stop inside the green zone at the plant line.');
  else startPlant();
}
function startPlant() {
  const s = state, c = s.cfg;
  s.phase = 'plant'; s.pose = 'plant'; s.hipX = PLANT_X; s.hipY = CRUISE_Y; s.markT = 0; s.markDir = 1;
  s.winW = Math.max(c.winMin, c.winW - c.winShrink * Math.round((s.barH - START_H) / STEP_H + 1e-6));
  s.msg = 'Good pace! Now plant.'; s.msgT = 0.9; s.msgColor = '#c9ffe0';
  setHint('🌱 Plant! Press SPACE (or the green button) when the marker is inside the green zone.');
  syncButtons(); syncFeet();
  for (let i = 0; i < 6; i++) spark(PLANT_X, GROUND - 2, '#ffe08a');
}
function updatePlant(dt) {
  const s = state;
  s.markT += s.markDir * s.cfg.markSpeed * dt;
  if (s.markT >= 1) { s.markT = 1; s.markDir = -1; } else if (s.markT <= 0) { s.markT = 0; s.markDir = 1; }
}
function tryPlant() {
  const s = state;
  if (Math.abs(s.markT - 0.5) <= s.winW + 1e-9) launchVault();
  else foul('Slipped the plant!', 'Wait for the marker to reach the green zone, then press SPACE. You have got this!');
}
function launchVault() {
  const s = state, c = s.cfg, rise = CRUISE_Y - (GROUND - s.barH * PPM - c.clear), T = (BAR_X - PLANT_X) / LAUNCH_VX;
  s.phase = 'vault'; s.pose = 'vault'; s.hipX = PLANT_X; s.hipY = CRUISE_Y;
  s.vy = -2 * rise / T; s.grav = 2 * rise / (T * T);
  s.rot = -Math.PI / 2; s.tuck = false; s.hit = false; s.passed = false; s.landed = false; s.flightT = 0;
  s.msg = 'Up we go!'; s.msgT = 0.75; s.msgColor = '#e6f7ff';
  setHint('🤸 Vault! Press SPACE (or the button) to tuck and spin — press it again to extend level over the bar.');
  syncButtons(); syncFeet();
  for (let i = 0; i < 8; i++) spark(PLANT_X, GROUND - 6, '#ffe08a');
}
function toggleTuck() {
  const s = state;
  if (!s || s.phase !== 'vault' || s.hit || s.landed) return;
  s.tuck = !s.tuck;
  syncButtons();
}
function checkBar() {
  const s = state;
  if (s.hipX > BAR_X + BAR_HALF + BODY_L + 4) { s.passed = true; s.tuck = false; s.msg = 'Over the bar!'; s.msgT = 0.7; s.msgColor = '#c9ffe0'; syncButtons(); return; }
  const barY = GROUND - s.barH * PPM;
  if (s.hipY > barY + 70) return; // still too low to reach the bar
  const dx = Math.cos(s.rot), dy = Math.sin(s.rot);
  for (let k = -6; k <= 6; k++) {
    const px = s.hipX + dx * BODY_L * k / 6, py = s.hipY + dy * BODY_L * k / 6;
    const qx = Math.max(BAR_X - BAR_HALF, Math.min(BAR_X + BAR_HALF, px));
    if (Math.hypot(px - qx, py - barY) < BODY_R + BAR_R) { knockBar(); return; }
  }
}
function knockBar() {
  const s = state;
  s.hit = true; s.tuck = false; s.bar = { x: BAR_X, y: GROUND - s.barH * PPM, vx: 125, vy: -175, rot: 0, rotV: 4.4 };
  s.shake = 1; s.msg = 'Clipped the bar!'; s.msgT = 0.95; s.msgColor = '#ffc0b3'; syncButtons();
}
function updateVault(dt) {
  const s = state, t = (s.flightT += dt);
  s.hipX = PLANT_X + LAUNCH_VX * t; s.hipY = CRUISE_Y + s.vy * t + 0.5 * s.grav * t * t;
  if (s.hit) s.rot -= 5.5 * dt;
  else if (s.passed) s.rot += (0 - s.rot) * Math.min(1, dt * 6);
  else s.rot += (s.tuck ? s.cfg.spin : s.cfg.drift) * dt;
  if (!s.hit && !s.passed) checkBar();
  if (s.hipY >= LAND_Y) land();
}
function land() {
  const s = state;
  s.landed = true; s.tuck = false; s.hipY = LAND_Y;
  for (let i = 0; i < 8; i++) puff(s.hipX - 6 + i * 3, LAND_Y + 8, '#eaf2ff');
  finishAttempt();
}
function finishAttempt() {
  const s = state;
  if (s.hit) {
    s.hearts = Math.max(0, s.hearts - 1); syncHud();
    if (s.hearts <= 0) { gameOver(false); return; }
    s.phase = 'pause'; s.pause = 'hit'; s.pauseT = 1.35; s.msg = 'Clipped the bar — one heart lost!'; s.msgT = 1.3; s.msgColor = '#ffc0b3';
    setHint('💔 So close! ' + s.hearts + ' heart' + (s.hearts > 1 ? 's' : '') + ' left — the bar stays at ' + m(s.barH) + '. Shake it off and run again!');
    syncButtons(); return;
  }
  if (!s.passed) { foul('So close!', 'Let us line that up again — run, plant and vault!'); return; }
  const pts = Math.round(s.barH * 100) + 1, clearedH = s.barH;
  s.score += pts; s.clears++;
  if (s.score > s.best) { s.best = s.score; s.record = true; saveBest(s.best); }
  fxFloat(BAR_X, GROUND - clearedH * PPM - 42, '+' + pts, '#b6ff9e');
  for (let i = 0; i < 14; i++) spark(BAR_X + (Math.random() - 0.5) * 90, GROUND - clearedH * PPM - 8, i % 2 ? '#ffe08a' : '#b6ff9e');
  syncHud();
  if (clearedH + 0.001 >= TOP_H) { gameOver(true); return; }
  s.barH = Math.round((clearedH + STEP_H) * 100) / 100;
  s.phase = 'pause'; s.pause = 'clear'; s.pauseT = 1.2; s.msg = 'CLEARED! +' + pts; s.msgT = 1.1; s.msgColor = '#b6ff9e';
  setHint('🎉 Cleared ' + m(clearedH) + '! +' + pts + ' points. Next bar: ' + m(s.barH) + ' — here we go!');
  syncButtons(); syncHud();
}
function actionPress() {
  const s = state;
  if (!s) return;
  if (s.phase === 'plant') tryPlant(); else if (s.phase === 'vault') toggleTuck();
}
function gameOver(won) {
  const s = state;
  s.phase = 'over'; s.pause = null; s.won = won; s.tuck = false;
  if (s.score > s.best) { s.best = s.score; s.record = true; saveBest(s.best); }
  syncHud(); syncButtons(); syncFeet();
  if (won) {
    if (typeof burstConfetti === 'function') burstConfetti();
    s.msg = 'CHAMPION!'; s.msgT = 1.6; s.msgColor = '#ffe08a';
    setHint('🏆 You are a champion vaulter! Press Play Again to defend your best score.');
    popup('🏆 Champion Vaulter!', 'You cleared every bar up to ' + m(TOP_H) + ' with ' + s.hearts + ' heart' + (s.hearts === 1 ? '' : 's') +
      ' to spare! Score: ' + s.score + ' · Best: ' + s.best + '.' + (s.record ? ' That is a new best!' : ''));
  } else {
    setHint('💪 Great jumping! Press Play Again for another run at the bar.');
    s.msg = 'Great jumping!'; s.msgT = 1.6; s.msgColor = '#ffe08a';
    const effort = s.clears === 0 ? 'No bars cleared this time — the first one is always the trickiest! ' : 'You cleared ' + s.clears + ' ' + (s.clears === 1 ? 'bar' : 'bars') + ' and reached ' + m(s.barH) + ' for ' + s.score + ' points. ';
    popup('💪 Great Vaulting!', effort + (s.record ? 'That is a new best score! ' : (s.best > 0 ? 'Your best is ' + s.best + '. ' : '')) + 'Every champion clips a bar now and then — run again!');
  }
}
function update(dt) {
  const s = state;
  s.t += dt; s.msgT = Math.max(0, s.msgT - dt); s.shake = Math.max(0, s.shake - dt * 3);
  updateFx(dt);
  if (s.bar) {
    const b = s.bar; b.vy += 980 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.rotV * dt;
    if (b.y >= GROUND + 8) { b.y = GROUND + 8; b.vx = 0; b.vy = 0; b.rotV = 0; }
  }
  if (s.phase === 'run') updateRun(dt); else if (s.phase === 'plant') updatePlant(dt);
  else if (s.phase === 'vault') updateVault(dt); else if (s.phase === 'pause') { s.pauseT -= dt; if (s.pauseT <= 0) resetRun(); }
}

// ---- canvas helpers ----
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function fillR(x, y, w, h, r, col) { ctx.fillStyle = col; rr(x, y, w, h, r); ctx.fill(); }
function dot(x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
function seg(pts, col, w) {
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.stroke();
}
function txt(str, x, y, size, col, align) {
  ctx.fillStyle = col; ctx.font = '800 ' + size + 'px ' + FONT; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// ---- stadium ----
function cloud(x, y, sc) {
  ctx.fillStyle = 'rgba(255,255,255,0.86)'; ctx.beginPath();
  ctx.arc(x, y, 22 * sc, 0, TAU); ctx.arc(x + 26 * sc, y - 10 * sc, 26 * sc, 0, TAU);
  ctx.arc(x + 56 * sc, y, 20 * sc, 0, TAU); ctx.arc(x + 28 * sc, y + 8 * sc, 22 * sc, 0, TAU); ctx.fill();
}
function drawStadium() {
  const sky = ctx.createLinearGradient(0, 0, 0, 320);
  sky.addColorStop(0, '#7cc6f5'); sky.addColorStop(0.62, '#c9ecff'); sky.addColorStop(1, '#fff2d9');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, 322);
  dot(776, 84, 56, 'rgba(255,236,170,0.45)'); dot(776, 84, 32, '#ffe38f');
  cloud(140, 72, 1); cloud(388, 50, 0.76); cloud(590, 112, 0.6); cloud(44, 128, 0.48);
  ctx.fillStyle = '#93d9b8'; ctx.beginPath(); ctx.moveTo(0, 300);
  ctx.quadraticCurveTo(140, 234, 300, 284); ctx.quadraticCurveTo(460, 228, 640, 282); ctx.quadraticCurveTo(790, 242, 900, 290); ctx.lineTo(900, 340); ctx.lineTo(0, 340); ctx.fill();
  for (const fx of [46, 850]) { ctx.fillStyle = '#6d8294'; ctx.fillRect(fx - 3, 150, 6, 170); fillR(fx - 26, 132, 52, 24, 8, '#4b6072'); for (let i = 0; i < 3; i++) dot(fx - 15 + i * 15, 144, 6, '#fff3b0'); }
  ctx.fillStyle = '#4f839c'; ctx.fillRect(0, 246, W, 36); ctx.fillStyle = '#3c6a82'; ctx.fillRect(0, 282, W, 38);
  const cols = ['#ffd166', '#ff8a75', '#7fe0cf', '#b7a4f5', '#f9f1e3', '#f47ba1'];
  for (let i = 0; i < 96; i++) dot(12 + ((i * 149) % 880), 256 + (i % 3) * 19 + ((i * 7) % 5), 4.4, cols[i % 6]);
  ctx.fillStyle = '#2b556c'; ctx.fillRect(0, 238, W, 8);
  for (let i = 0; i < 30; i++) { ctx.fillStyle = cols[i % 6]; ctx.beginPath(); ctx.moveTo(i * 31, 246); ctx.lineTo(i * 31 + 22, 246); ctx.lineTo(i * 31 + 11, 260); ctx.fill(); }
  const gr = ctx.createLinearGradient(0, 318, 0, GROUND + 2); gr.addColorStop(0, '#93d77f'); gr.addColorStop(1, '#5eb260');
  ctx.fillStyle = gr; ctx.fillRect(0, 318, W, GROUND - 316);
  ctx.fillStyle = 'rgba(255,255,255,0.075)';
  for (let x = -30; x < W; x += 96) { ctx.beginPath(); ctx.moveTo(x, 320); ctx.lineTo(x + 38, 320); ctx.lineTo(x + 4, GROUND); ctx.lineTo(x - 44, GROUND); ctx.fill(); }
}
function drawBarStrip() {
  fillR(-BAR_HALF, -3.5, BAR_HALF * 2, 7, 3.5, '#e85f4c'); fillR(-BAR_HALF + 3, -3.5, BAR_HALF * 2 - 6, 3, 1.5, '#ff9d8a');
  for (let i = 0; i < 4; i++) fillR(-BAR_HALF + 8 + i * 11, -3.5, 4, 7, 2, '#fff');
}
function drawField() {
  const s = state, barY = GROUND - s.barH * PPM;
  const tr = ctx.createLinearGradient(0, GROUND, 0, H); tr.addColorStop(0, '#e98463'); tr.addColorStop(1, '#c95f44');
  ctx.fillStyle = tr; ctx.fillRect(0, GROUND, 478, H - GROUND);
  const g2 = ctx.createLinearGradient(0, GROUND, 0, H); g2.addColorStop(0, '#69bb66'); g2.addColorStop(1, '#4d9b57');
  ctx.fillStyle = g2; ctx.beginPath(); ctx.moveTo(478, GROUND); ctx.lineTo(W, GROUND); ctx.lineTo(W, H); ctx.lineTo(452, H); ctx.fill();
  ctx.lineCap = 'round';
  seg([0, GROUND + 1, 478, GROUND + 1], 'rgba(255,255,255,0.8)', 3);
  for (const ly of [GROUND + 28, GROUND + 56]) seg([0, ly, 478, ly], 'rgba(255,255,255,0.4)', 2);
  fillR(PLANT_X - 20, GROUND - 2, 40, 9, 4, '#f5f8fb'); fillR(PLANT_X - 14, GROUND + 3, 28, 3, 1.5, '#c3cfda');
  fillR(654, 424, 232, 32, 10, '#4257a8'); fillR(654, 412, 232, 24, 10, '#4f7fe0'); fillR(654, 412, 232, 12, 8, '#8db9ff'); fillR(672, 418, 70, 5, 2.5, 'rgba(255,255,255,0.35)');
  for (const f of [[500, 470], [540, 498], [604, 486], [760, 482], [860, 470], [640, 500]]) {
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; dot(f[0] + Math.cos(a) * 4, f[1] + Math.sin(a) * 4, 2.6, 'rgba(255,255,255,0.85)'); }
    dot(f[0], f[1], 2.4, '#ffd166');
  }
  for (const ux of [BAR_X - BAR_HALF - 13, BAR_X + BAR_HALF + 13]) {
    fillR(ux - 5, barY - 22, 10, GROUND - barY + 22, 5, '#b8c7d6'); fillR(ux - 3, barY - 20, 4, GROUND - barY + 14, 2, '#eef3f8'); fillR(ux - 13, GROUND - 6, 26, 8, 4, '#476a85');
  }
  ctx.save(); if (s.bar) { ctx.translate(s.bar.x, s.bar.y); ctx.rotate(s.bar.rot); } else ctx.translate(BAR_X, barY);
  drawBarStrip(); ctx.restore();
}

// ---- athlete ----
function drawHead(hx, hy, tilt) {
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(tilt * 0.12);
  dot(0, 0, 12.5, '#ffd3ab'); ctx.fillStyle = '#4a3325'; ctx.beginPath(); ctx.arc(0, 0, 12.8, Math.PI * 0.98, Math.PI * 1.96); ctx.fill();
  seg([-11, -6, 8, -8], '#2f9e8f', 4); dot(6, 0, 2.1, '#33505e');
  ctx.strokeStyle = '#a8664a'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(4, 3, 4.5, 0.25, 1.25); ctx.stroke();
  ctx.restore();
}
function drawRunner(s) {
  const x = s.hipX, hip = s.hipY, bob = Math.sin(s.stride) * 5, amp = 0.55 + s.pace * 0.35;
  ctx.fillStyle = 'rgba(30,50,70,0.16)'; ctx.beginPath(); ctx.ellipse(x + 2, GROUND + 5, 30 + Math.sin(s.stride) * 4, 6, 0, 0, TAU); ctx.fill();
  seg([x - 14, hip - 20 + bob, x + 112, hip - 118 - bob], '#e2ad3c', 5); seg([x - 11, hip - 25 + bob, x + 109, hip - 120 - bob], '#fff1bf', 1.7);
  for (const k of [-1, 1]) {
    const ph = s.stride + (k === 1 ? Math.PI : 0), a = Math.sin(ph) * amp, bend = 0.25 + Math.max(0, Math.cos(ph)) * 1.25;
    const kx = x + Math.sin(a) * 34, ky = hip + Math.cos(a) * 34, fx = kx + Math.sin(a - bend) * 32, fy = Math.min(GROUND - 3, ky + Math.cos(a - bend) * 32);
    seg([x, hip, kx, ky, fx, fy], k === 1 ? '#f2b48c' : '#d99f78', 9);
    ctx.fillStyle = k === 1 ? '#ff7e67' : '#e3674f'; ctx.beginPath(); ctx.ellipse(fx + 4, fy + 1, 10, 5.5, 0.1, 0, TAU); ctx.fill();
  }
  seg([x - 1, hip - 2, x + 2, hip + 8], '#2f7f92', 16);
  const sh = { x: x + 8, y: hip - 38 };
  seg([x, hip - 3, sh.x, sh.y], '#ff7e67', 22); seg([x + 1, hip - 12, x + 5, hip - 28], 'rgba(255,255,255,0.9)', 4);
  seg([sh.x, sh.y + 4, sh.x - 16 + Math.sin(s.stride + Math.PI) * 16, sh.y + 24], '#d99f78', 8);
  seg([sh.x, sh.y + 4, x - 2, hip - 22 + bob], '#f2b48c', 8); drawHead(sh.x + 7, sh.y - 16, 1);
}
function drawPlanter(s) {
  const x = s.hipX, hip = s.hipY;
  ctx.fillStyle = 'rgba(30,50,70,0.16)'; ctx.beginPath(); ctx.ellipse(x + 2, GROUND + 5, 32, 6, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#e2ad3c'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(PLANT_X, GROUND - 2); ctx.quadraticCurveTo(PLANT_X + 4, hip - 62, PLANT_X + 42, hip - 152); ctx.stroke();
  ctx.strokeStyle = '#fff1bf'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(PLANT_X - 2, GROUND - 6); ctx.quadraticCurveTo(PLANT_X + 1, hip - 64, PLANT_X + 39, hip - 154); ctx.stroke();
  for (const k of [-1, 1]) {
    const kx = x + k * 10 + 6, fx = x + k * 20, fy = GROUND - 3;
    seg([x, hip, kx, hip + 32, fx, fy], k === 1 ? '#f2b48c' : '#d99f78', 9);
    ctx.fillStyle = k === 1 ? '#ff7e67' : '#e3674f'; ctx.beginPath(); ctx.ellipse(fx + 4, fy + 1, 10, 5.5, 0.1, 0, TAU); ctx.fill();
  }
  seg([x - 1, hip - 2, x + 3, hip + 9], '#2f7f92', 16);
  const sh = { x: x + 12, y: hip - 38 };
  seg([x, hip - 3, sh.x, sh.y], '#ff7e67', 22); seg([x + 4, hip - 12, x + 8, hip - 28], 'rgba(255,255,255,0.9)', 4);
  seg([sh.x, sh.y + 4, PLANT_X + 13, hip - 48], '#f2b48c', 8); seg([sh.x, sh.y + 4, PLANT_X + 21, hip - 72], '#f2b48c', 8);
  drawHead(sh.x + 8, sh.y - 15, 2);
}
function drawVaulter(s) {
  const x = s.hipX, hip = s.hipY, high = Math.max(0, GROUND - hip);
  ctx.fillStyle = 'rgba(30,50,70,' + (0.17 - Math.min(0.1, high * 0.0005)).toFixed(3) + ')';
  ctx.beginPath(); ctx.ellipse(x, GROUND + 6, Math.max(10, 28 - high * 0.05), 6, 0, 0, TAU); ctx.fill();
  if (!s.landed && !s.hit && !s.passed) {
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.62)'; ctx.lineWidth = 2; ctx.setLineDash([6, 7]); ctx.beginPath(); ctx.moveTo(x - 60, hip); ctx.lineTo(x + 60, hip); ctx.stroke(); ctx.restore(); // level guide
    const c = Math.cos(s.rot), sn = Math.sin(s.rot), hx = x + 11 * c + 13 * sn, hy = hip + 11 * sn - 13 * c, bend = Math.min(52, 12 + (CRUISE_Y - hip) * 0.16);
    ctx.strokeStyle = '#e2ad3c'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(PLANT_X, GROUND - 2); ctx.quadraticCurveTo((PLANT_X + hx) / 2 - bend, (GROUND + hy) / 2 + 4, hx, hy); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,241,191,0.8)'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(PLANT_X, GROUND - 4); ctx.quadraticCurveTo((PLANT_X + hx) / 2 - bend, (GROUND + hy) / 2 + 2, hx, hy - 1); ctx.stroke();
  }
  ctx.save(); ctx.translate(x, hip); ctx.rotate(s.rot);
  const tucked = s.tuck && !s.hit && !s.landed;
  for (const k of [-1, 1]) {
    const fx = tucked ? -26 : -34, fy = tucked ? k * 1.5 : k * 5.5, col = k === 1 ? '#f2b48c' : '#d99f78';
    if (tucked) seg([0, 0, -15, k * 14, fx, fy], col, 9); else seg([0, 0, fx, fy], col, 9);
    ctx.fillStyle = k === 1 ? '#ff7e67' : '#d95f48'; ctx.beginPath(); ctx.ellipse(fx - 3, fy, 8.5, 5, 0, 0, TAU); ctx.fill();
  }
  dot(-5, 0, 12.5, '#2f7f92'); seg([-2, 0, 15, 0], '#ff7e67', 22); seg([5, -7, 5, 7], 'rgba(255,255,255,0.92)', 4.5);
  seg([13, 0, tucked ? 0 : 7, tucked ? -17 : -11], '#f2b48c', 8);
  dot(30, 0, 12.5, '#ffd3ab'); ctx.fillStyle = '#4a3325'; ctx.beginPath(); ctx.arc(30, 0, 12.8, Math.PI * 0.86, Math.PI * 1.7); ctx.fill();
  seg([20, -8, 38, -9], '#2f9e8f', 4); dot(36, -1, 2.1, '#33505e');
  ctx.restore();
}
function drawFx() {
  for (const f of state.fx) {
    const a = Math.max(0, Math.min(1, f.life / f.max));
    ctx.globalAlpha = a;
    if (f.text) txt(f.text, f.x, f.y, 30, f.color, 'center'); else dot(f.x, f.y, f.r * (f.grow ? 1 + (1 - a) * 1.4 : 1), f.color);
  }
  ctx.globalAlpha = 1;
}
function drawHud() {
  const s = state, c = s.cfg;
  const panel = (w, h) => { const x = (W - w) / 2, y = 14; fillR(x, y, w, h, 18, 'rgba(16,40,54,0.76)'); return { x, y }; };
  fillR(20, 16, 148, 44, 20, 'rgba(16,40,54,0.72)'); txt('BAR', 36, 38, 15, '#bfe3ff'); txt(m(s.barH), 82, 38, 20, '#fff6d6');
  if (s.phase === 'run') {
    const p = panel(470, 58), bx = p.x + 102, bw = 344, by = p.y + 20, bh = 18, max = 1.15, inZone = s.pace >= c.lo && s.pace <= c.hi;
    fillR(bx, by, bw, bh, 9, 'rgba(255,255,255,0.2)'); fillR(bx + bw * c.hi / max, by, bw * (max - c.hi) / max, bh, 9, 'rgba(255,126,103,0.8)'); fillR(bx + bw * c.lo / max, by - 2, bw * (c.hi - c.lo) / max, bh + 4, 8, '#7fe3a6');
    fillR(bx + bw * Math.min(max, s.pace) / max - 4, by - 7, 8, bh + 14, 4, inZone ? '#f6ffdc' : '#ffffff');
    txt(inZone ? 'PACE!' : 'PACE', p.x + 18, p.y + 29, 20, inZone ? '#b6ff9e' : '#ffffff');
  } else if (s.phase === 'plant') {
    const p = panel(470, 58), bx = p.x + 100, bw = 344, by = p.y + 20, bh = 18, half = s.winW * bw, good = Math.abs(s.markT - 0.5) <= s.winW;
    fillR(bx, by, bw, bh, 9, 'rgba(255,255,255,0.2)'); fillR(bx + bw / 2 - half, by - 3, half * 2, bh + 6, 8, good ? '#c6ffb0' : '#7fe3a6');
    fillR(bx + bw * s.markT - 4, by - 8, 8, bh + 16, 4, good ? '#fff7c2' : '#ffffff'); txt('PLANT', p.x + 16, p.y + 29, 20, '#ffffff');
  } else if (s.phase === 'vault' && !s.landed) {
    const p = panel(430, 54);
    txt('VAULT', p.x + 20, p.y + 28, 20, '#ffffff'); txt(s.tuck ? '🌀 TUCKED — spinning!' : '➜ EXTENDED — gliding', p.x + 100, p.y + 28, 19, s.tuck ? '#ffe08a' : '#9ef0c2');
  }
  if (s.msgT > 0 && s.msg) {
    ctx.save(); ctx.globalAlpha = Math.min(1, s.msgT / 0.25); ctx.font = '800 25px ' + FONT;
    const tw = Math.min(720, ctx.measureText(s.msg).width + 70);
    fillR(W / 2 - tw / 2, 86, tw, 48, 24, 'rgba(16,40,54,0.86)'); txt(s.msg, W / 2, 111, 25, s.msgColor, 'center');
    ctx.restore();
  }
}
function draw() {
  const s = state;
  if (!ctx || !s) return;
  ctx.save(); ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.setLineDash([]); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (s.shake > 0) ctx.translate(Math.sin(s.t * 70) * 5 * s.shake, Math.cos(s.t * 60) * 2 * s.shake);
  drawStadium(); drawField(); if (s.pose === 'run') drawRunner(s); else if (s.pose === 'plant') drawPlanter(s); else drawVaulter(s);
  drawFx(); ctx.restore(); drawHud();
}

// ---- input ----
function onKey(e) {
  if (!state) return;
  const tag = e.target && e.target.tagName, code = e.code || '', key = e.key || '';
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
  const left = code === 'ArrowLeft' || code === 'KeyA' || key === 'ArrowLeft' || key === 'a' || key === 'A';
  const right = code === 'ArrowRight' || code === 'KeyD' || key === 'ArrowRight' || key === 'd' || key === 'D';
  const action = code === 'Space' || code === 'KeyW' || code === 'ArrowUp' || code === 'Enter' || key === ' ' || key === 'Spacebar' || key === 'w' || key === 'W' || key === 'ArrowUp' || key === 'Enter';
  if (e.repeat) { if (left || right || action) e.preventDefault(); return; }
  if (left) { e.preventDefault(); tapFoot(-1); }
  else if (right) { e.preventDefault(); tapFoot(1); }
  else if (action) { if (tag === 'BUTTON') return; e.preventDefault(); actionPress(); } // focused buttons keep their own Space
}
function bindPointer(btn, fn) {
  if (!btn) return;
  btn.addEventListener('pointerdown', (e) => {
    if (e.preventDefault) e.preventDefault();
    fn();
    if (typeof btn.blur === 'function') btn.blur();
  });
}
bindPointer(el.left, () => tapFoot(-1));
bindPointer(el.right, () => tapFoot(1));
bindPointer(el.action, () => actionPress());
document.addEventListener('keydown', onKey);

// Read-only handle used by the automated play-test harness.
window.__poleVault = { get state() { return state; }, init, tapFoot, actionPress, DIFFS, TOP_H, START_H, STEP_H };
initGameFrame({
  title: 'Pole Vault',
  emoji: '🏅',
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
