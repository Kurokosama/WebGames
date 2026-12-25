'use strict';

/* Bridge Builder — planks + posts on a snap grid, then test the bridge with a cart.
   Deterministic support rules: a plank needs a post under its midpoint. On Hard a
   plank may instead be held up by a chain of planks anchored to a cliff or a post,
   and Hard level 3 sends a heavy truck that needs posts at most 2 cells apart. */

const W = 760, H = 430, CLIFF_W = 120, DECK_Y = 190, FLOOR_Y = 336;
const GRID_LEFT = CLIFF_W, CART_START = 46, CART_END = W - 38, CART_SPEED = 235;
const LEVEL_COUNT = 3, BEST_KEY = 'best-bridge-builder';

const DIFFS = {
  easy:   { maxSpan: 2, chain: false, gaps: [4, 6, 8], budgets: [5, 7, 9] },
  medium: { maxSpan: 3, chain: false, gaps: [4, 6, 8], budgets: [5, 5, 7] },
  hard:   { maxSpan: 4, chain: true,  gaps: [4, 6, 8], budgets: [2, 3, 6] }
};

let state = null;
let canvas = null, ctx = null, rafId = 0;
/* ---------- storage ---------- */
function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) { return null; }
}
function saveScore() {
  if (state.best === null || state.score > state.best) {
    state.best = state.score;
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (err) { /* storage may be blocked */ }
  }
}
/* ---------- geometry + support rules ---------- */
function cellW() { return (W - 2 * CLIFF_W) / state.gap; }
function gx(col) { return GRID_LEFT + col * cellW(); }

// A post sits "under the midpoint" at the centre point of an even span,
// or at either of the two centre points of an odd span.
function midCols(p) {
  const mid = (p.a + p.b) / 2;
  return Number.isInteger(mid) ? [mid] : [Math.floor(mid), Math.ceil(mid)];
}
function midPost(p) { return midCols(p).some((c) => state.posts.indexOf(c) !== -1); }
function computeSupport() {
  const adj = Array.from({ length: state.gap + 1 }, () => []);
  state.planks.forEach((p) => { adj[p.a].push(p.b); adj[p.b].push(p.a); });
  const seen = new Array(state.gap + 1).fill(false), queue = [];
  state.posts.concat([0, state.gap]).forEach((c) => { if (!seen[c]) { seen[c] = true; queue.push(c); } });
  for (let q = 0; q < queue.length; q++) adj[queue[q]].forEach((n) => { if (!seen[n]) { seen[n] = true; queue.push(n); } });
  const chain = DIFFS[state.diff].chain;
  return state.planks.map((p) => midPost(p) || (chain && seen[p.a] && seen[p.b]));
}

// First grid cell where the heavy truck would be too heavy (supports more than 2 apart), or -1.
function truckFailCell() {
  if (!state.heavy) return -1;
  const s = state.posts.concat([0, state.gap]).sort((a, b) => a - b);
  for (let i = 0; i < s.length - 1; i++) if (s[i + 1] - s[i] > 2) return s[i];
  return -1;
}
/* ---------- state helpers ---------- */
function setText(id, text) { const el = $('#' + id); if (el) el.textContent = text; }
function tip(text, kind) {
  state.tip = { text: text, kind: kind || 'info' };
  const el = $('#tip');
  if (el) { el.textContent = text; el.className = 'tip' + (kind && kind !== 'info' ? ' ' + kind : ''); }
}
function updateUI() {
  if (!state) return;
  const cfg = DIFFS[state.diff], build = state.phase === 'build';
  setText('level', (state.level + 1) + ' / ' + LEVEL_COUNT);
  setText('budget', String(state.budget));
  setText('score', String(state.score));
  setText('best', state.best === null ? '—' : String(state.best));
  setText('span-value', String(state.span));
  setText('span-max', 'max ' + cfg.maxSpan);
  [['tool-plank', 'plank'], ['tool-post', 'post']].forEach(([id, tool]) => {
    const el = $('#' + id);
    if (!el) return;
    el.className = 'tool-btn' + (state.tool === tool ? ' is-active' : '');
    el.setAttribute('aria-pressed', String(state.tool === tool));
  });
  const minus = $('#span-minus'), plus = $('#span-plus'), test = $('#test-btn');
  if (minus) minus.disabled = !build || state.span <= 2;
  if (plus) plus.disabled = !build || state.span >= cfg.maxSpan;
  if (test) test.disabled = !build;
  const tipEl = $('#tip');
  if (tipEl) { tipEl.textContent = state.tip.text; tipEl.className = 'tip' + (state.tip.kind !== 'info' ? ' ' + state.tip.kind : ''); }
}
/* ---------- level setup ---------- */
function boardReset(message) {
  const cfg = DIFFS[state.diff];
  Object.assign(state, {
    budget: state.levelBudget, planks: [], posts: [], tool: 'plank',
    span: Math.min(cfg.maxSpan, 2), phase: 'build', vehicle: state.heavy ? '🚚' : '🛒',
    cart: { x: CART_START, fall: 0, vy: 0 }, sag: null, fail: null, failKind: '',
    failCell: -1, support: [], heavyFail: -1, lastT: 0, tip: { text: message, kind: 'info' }
  });
}
function loadLevel(index) {
  const cfg = DIFFS[state.diff];
  state.level = index;
  state.gap = cfg.gaps[index];
  state.levelBudget = cfg.budgets[index];
  state.heavy = state.diff === 'hard' && index === LEVEL_COUNT - 1;
  boardReset('Level ' + (index + 1) + ': a ' + state.gap + '-cell gap. Build across it, then press ▶ TEST!');
  updateUI(); draw();
}
function retryLevel() {
  cancelAnimationFrame(rafId); rafId = 0;
  boardReset('Fresh start! You have ' + state.levelBudget + ' pieces for the ' + state.gap + '-cell gap.');
  updateUI(); draw();
}
function nextLevel() {
  if (state && state.phase === 'done' && state.level < LEVEL_COUNT - 1) loadLevel(state.level + 1);
}
function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  cancelAnimationFrame(rafId); rafId = 0;
  state = {
    diff: key, level: 0, score: 0, best: readBest(), gap: 4, heavy: false, levelBudget: 5, budget: 5,
    planks: [], posts: [], tool: 'plank', span: 2, phase: 'build', vehicle: '🛒',
    cart: { x: CART_START, fall: 0, vy: 0 }, sag: null, fail: null, failKind: '', failCell: -1,
    support: [], heavyFail: -1, nextId: 1, lastT: 0, tip: { text: '', kind: 'info' }
  };
  hideModal();
  setupCanvas();
  loadLevel(0);
}
function setupCanvas() {
  canvas = $('#canvas');
  if (!canvas) return;
  const dpr = Math.min((window && window.devicePixelRatio) || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx = canvas.getContext('2d');
  if (ctx && ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
/* ---------- building actions ---------- */
function needPiece() {
  if (state.budget > 0) return false;
  tip('No pieces left! Click a placed piece to remove it and get it back.', 'warn');
  updateUI();
  return true;
}
function placePlank(start) {
  const span = state.span;
  let a = start, b = start + span;
  if (start === state.gap) { b = state.gap; a = state.gap - span; }
  if (a < 0 || b > state.gap) { tip('A ' + span + '-cell plank does not fit from that dot. Try another dot or a shorter span.', 'warn'); updateUI(); return; }
  if (state.planks.some((p) => a < p.b && p.a < b)) { tip('That would overlap another plank — click the old one to remove it first.', 'warn'); updateUI(); return; }
  // Refuse a placement that would strand a 1-cell gap: no plank can ever fill it.
  let run = 0, lonely = false;
  const covered = new Array(state.gap).fill(false);
  state.planks.concat([{ a: a, b: b }]).forEach((p) => { for (let c = p.a; c < p.b; c++) covered[c] = true; });
  for (let c = 0; c <= state.gap; c++) {
    if (c < state.gap && !covered[c]) run++;
    else { if (run === 1) lonely = true; run = 0; }
  }
  if (lonely) { tip('That would leave a 1-cell gap — every plank needs at least 2 cells!', 'warn'); updateUI(); return; }
  if (needPiece()) return;
  state.planks.push({ id: state.nextId++, a: a, b: b });
  state.budget--;
  tip('Plank placed, spanning ' + span + ' cells. Press ▶ TEST when your bridge is ready!', 'info');
  updateUI();
  draw();
}
function placePost(col) {
  const at = state.posts.indexOf(col);
  if (at !== -1) { removePostAt(at); return; }
  if (col <= 0 || col >= state.gap) { tip('Posts stand on a dot between the cliffs — the cliffs hold themselves up!', 'warn'); updateUI(); return; }
  if (needPiece()) return;
  state.posts.push(col);
  state.budget--;
  tip('Post added. It holds up any plank whose middle sits above it.', 'info');
  updateUI();
  draw();
}
function refundPiece(name) {
  state.budget++;
  tip(name + ' removed — your piece is back in the box.', 'info');
  updateUI();
  draw();
}
function removePlankAt(i) { state.planks.splice(i, 1); refundPiece('Plank'); }
function removePostAt(i) { state.posts.splice(i, 1); refundPiece('Post'); }
function selectTool(tool) {
  if (!state || state.phase !== 'build') return;
  state.tool = tool;
  tip(tool === 'post'
    ? 'Post tool: click a dot (or its column) to stand a post on the gap floor; click a post to remove it.'
    : 'Plank tool: click a dot to lay a plank to the right; click a plank\'s middle to remove it.', 'info');
  updateUI();
}
function changeSpan(delta) {
  if (!state || state.phase !== 'build') return;
  const cfg = DIFFS[state.diff];
  state.span = Math.max(2, Math.min(cfg.maxSpan, state.span + delta));
  updateUI();
}
/* ---------- pointer input ---------- */
function onCanvasClick(e) {
  if (!state || state.phase !== 'build' || !canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect || !rect.width || !rect.height) return;
  const x = (e.clientX - rect.left) * (W / rect.width), y = (e.clientY - rect.top) * (H / rect.height);
  if (x < 0 || x > W || y < 0 || y > H) return;

  // 1) with the plank tool, clicking a plank's middle removes it (piece refunded)
  if (state.tool === 'plank' && y >= DECK_Y - 12 && y <= DECK_Y + 24) {
    // only the middle of a plank removes it, so its end dots stay free for the next piece
    const pi = state.planks.findIndex((p) => x > gx(p.a) + 14 && x < gx(p.b) - 14);
    if (pi !== -1) { removePlankAt(pi); return; }
  }
  // 2) clicking a post's shaft below the deck removes that post
  if (y > DECK_Y + 24) {
    const cw = cellW();
    for (let i = 0; i < state.posts.length; i++) {
      if (Math.abs(x - gx(state.posts[i])) <= Math.max(9, cw * 0.2)) { removePostAt(i); return; }
    }
  }
  // 3) otherwise place the selected tool at the nearest grid column
  const col = Math.round((x - GRID_LEFT) / cellW());
  if (col < 0 || col > state.gap) return;
  if (state.tool === 'post') placePost(col);
  else placePlank(col);
}
/* ---------- TEST run (rAF only animates the cart; the rules are decided synchronously) ---------- */
function pressTest() {
  if (!state || state.phase !== 'build') return;
  if (state.planks.length === 0) { tip('Add at least one plank before testing!', 'warn'); updateUI(); return; }
  state.support = computeSupport();
  state.heavyFail = truckFailCell();
  state.phase = 'testing';
  state.cart = { x: CART_START, fall: 0, vy: 0 };
  state.sag = null;
  state.lastT = 0;
  tip(state.heavy ? '🚚 Heavy truck rolling… it needs posts at least every 2 cells!' : '🛒 Here rolls the cart… fingers crossed!', 'info');
  updateUI();
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(loop);
  draw();
}
function beginFail(kind, col, plankIndex) {
  state.phase = 'failing';
  state.failKind = kind;
  state.failCell = col;
  state.fail = { t: 0 };
  state.cart.vy = 0;
  state.sag = kind === 'sag' ? { id: state.planks[plankIndex].id, t: 0 } : null;
  if (kind === 'hole') tip('Oh no — the cart found a gap in the deck!', 'warn');
  else if (kind === 'sag') tip('That plank wobbled and snapped! Give every plank a strong middle.', 'warn');
  else tip('Too heavy! The truck needs posts at most 2 cells apart.', 'warn');
  updateUI();
}
function finishFail() {
  if (!state || state.phase !== 'failing') return;
  state.phase = 'done';
  rafId = 0;
  const why = state.failKind === 'hole'
    ? 'The cart ran out of deck and took a tumble.'
    : state.failKind === 'heavy'
      ? 'The heavy truck needs posts at least every 2 cells.'
      : 'A plank sagged and snapped — it needs a post under its middle' + (DIFFS[state.diff].chain ? ', or a chain of planks reaching a cliff or post.' : '.');
  draw();
  showModal('🧰 Oops, the cart tumbled!', why + ' No worries — all your pieces are back. Let\'s fix the bridge!', '🔨 Rebuild', retryLevel);
}
function winLevel() {
  cancelAnimationFrame(rafId); rafId = 0;
  const bonus = 1 + state.budget; // one point for the level + one for every spare piece
  state.score += bonus;
  saveScore();
  state.phase = 'done';
  updateUI();
  draw();
  if (state.level >= LEVEL_COUNT - 1) {
    burstConfetti();
    showModal('🏆 Bridge Builder Champion!',
      'All 3 bridges crossed! Final score: ' + state.score + ' (levels + spare pieces). Best: ' + state.best + '. Tap the button to build again.',
      '🔁 Build again', () => init(state.diff));
  } else {
    showModal('🎉 Bridge crossed!',
      'The ' + (state.heavy ? 'truck' : 'cart') + ' rolled across with ' + state.budget + ' piece' + (state.budget === 1 ? '' : 's') + ' to spare. You earned ' + bonus + ' point' + (bonus === 1 ? '' : 's') + '! Total: ' + state.score + '. The next bridge is wider…',
      '▶ Next bridge', nextLevel);
  }
}
function step(dt) {
  if (state.phase === 'testing') {
    state.cart.x += CART_SPEED * dt;
    if (state.cart.x > GRID_LEFT && state.cart.x < W - CLIFF_W) {
      const col = Math.min(state.gap - 1, Math.max(0, Math.floor((state.cart.x - GRID_LEFT) / cellW())));
      const pi = state.planks.findIndex((p) => p.a <= col && col < p.b);
      if (pi === -1) { beginFail('hole', col, -1); return; }
      if (!state.support[pi]) { beginFail('sag', col, pi); return; }
      if (state.heavy && state.heavyFail === col) { beginFail('heavy', col, -1); return; }
    }
    if (state.cart.x >= CART_END) winLevel();
  } else if (state.phase === 'failing') {
    state.fail.t += dt;
    if (state.sag) state.sag.t = state.fail.t;
    if (state.fail.t > (state.failKind === 'sag' ? 0.3 : 0.05)) {
      state.cart.vy += 1500 * dt;
      state.cart.fall += state.cart.vy * dt;
    }
    if (state.cart.fall > H - DECK_Y + 80 || state.fail.t > 2.5) finishFail();
  }
}
function loop(now) {
  if (!state || (state.phase !== 'testing' && state.phase !== 'failing')) return;
  const t = typeof now === 'number' ? now : 0;
  const dt = state.lastT ? Math.min(0.05, Math.max(0.001, (t - state.lastT) / 1000)) : 0.016;
  state.lastT = t;
  step(dt);
  draw();
  if (state.phase === 'testing' || state.phase === 'failing') rafId = requestAnimationFrame(loop);
}
/* ---------- drawing ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function drawCloud(x, y, s) {
  ctx.fillStyle = 'rgba(255,255,255,0.86)'; ctx.beginPath();
  ctx.arc(x, y, 18 * s, 0, Math.PI * 2); ctx.arc(x + 22 * s, y - 8 * s, 22 * s, 0, Math.PI * 2);
  ctx.arc(x + 48 * s, y, 17 * s, 0, Math.PI * 2); ctx.fill();
}
function drawCliff(x, w, flip) {
  ctx.fillStyle = '#b98256'; ctx.fillRect(x, DECK_Y, w, H - DECK_Y);
  ctx.fillStyle = '#a06d44';
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(x + (flip ? w - 22 - i * 24 : 22 + i * 24), DECK_Y + 72 + (i % 2) * 56, 11, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#6fbf73'; ctx.fillRect(x, DECK_Y, w, 16);
  ctx.fillStyle = '#93dc94'; ctx.fillRect(x, DECK_Y, w, 6);
  ctx.fillStyle = '#fff8e7'; ctx.beginPath();
  ctx.arc(x + w * 0.3, DECK_Y + 5, 3, 0, Math.PI * 2); ctx.arc(x + w * 0.7, DECK_Y + 7, 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(flip ? x : x + w - 3, DECK_Y + 16, 3, H - DECK_Y - 16);
}
function drawPost(col) {
  const x = gx(col);
  ctx.fillStyle = '#7a5230'; ctx.beginPath();
  ctx.moveTo(x - 6, FLOOR_Y + 6); ctx.lineTo(x - 4, DECK_Y + 6);
  ctx.lineTo(x + 4, DECK_Y + 6); ctx.lineTo(x + 6, FLOOR_Y + 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a9743f'; ctx.fillRect(x - 2, DECK_Y + 9, 4, FLOOR_Y - DECK_Y - 3);
  ctx.fillStyle = '#6b4423'; ctx.beginPath(); ctx.ellipse(x, FLOOR_Y + 6, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8b5a2b'; ctx.fillRect(x - 9, DECK_Y + 8, 18, 7);
}
function drawPlank(p, supported) {
  const x1 = gx(p.a) - 3, x2 = gx(p.b) + 3, midX = (x1 + x2) / 2;
  const t = state.sag && state.sag.id === p.id ? state.sag.t : 0;
  const bend = t < 0.35 ? Math.sin(Math.min(1, t / 0.35) * Math.PI / 2) : 1;
  if (t < 0.35) { // whole: wood plank bending along a quadratic curve while it sags
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = 15; ctx.beginPath();
    ctx.moveTo(x1, DECK_Y + 4); ctx.quadraticCurveTo(midX, DECK_Y + 4 + bend * 46, x2, DECK_Y + 4); ctx.stroke();
    ctx.strokeStyle = '#cf9558'; ctx.lineWidth = 10; ctx.beginPath();
    ctx.moveTo(x1, DECK_Y + 3); ctx.quadraticCurveTo(midX, DECK_Y + 3 + bend * 46, x2, DECK_Y + 3); ctx.stroke();
    ctx.fillStyle = '#6b4423'; ctx.beginPath();
    ctx.arc(x1 + 6, DECK_Y + 4, 3, 0, Math.PI * 2); ctx.arc(x2 - 6, DECK_Y + 4, 3, 0, Math.PI * 2); ctx.fill();
  } else { // snapped: two halves droop from their end dots
    const drop = Math.min(1, (t - 0.35) / 0.35), half = (x2 - x1) / 2 - 2;
    ctx.fillStyle = '#cf9558';
    ctx.save(); ctx.translate(x1, DECK_Y + 4); ctx.rotate(0.95 * drop); ctx.fillRect(0, -6, half, 12); ctx.restore();
    ctx.save(); ctx.translate(x2, DECK_Y + 4); ctx.rotate(-0.95 * drop); ctx.fillRect(-half, -6, half, 12); ctx.restore();
  }
  if (state.phase === 'build') { // middle ring(s): green when the plank is supported right now
    ctx.strokeStyle = supported ? 'rgba(46,125,80,0.85)' : 'rgba(214,72,48,0.85)'; ctx.lineWidth = 2.5;
    midCols(p).forEach((c) => { ctx.beginPath(); ctx.arc(gx(c), DECK_Y + 4, 8, 0, Math.PI * 2); ctx.stroke(); });
  }
}
function drawCart() {
  const x = state.cart.x, y = DECK_Y + 5 + state.cart.fall;
  const bob = state.phase === 'testing' ? Math.sin(x / 16) * 1.5 : 0;
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.arc(x, y - 17 + bob, 22, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(51,80,94,0.16)'; ctx.beginPath();
  ctx.ellipse(x, DECK_Y + 11 + state.cart.fall, 20, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.font = '36px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.fillText(state.vehicle, x, y + bob);
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
}
function draw() {
  if (!ctx || !state) return;
  ctx.clearRect(0, 0, W, H);
  // sky + sun + clouds
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#bfe7ff'); sky.addColorStop(0.62, '#e8f7ff'); sky.addColorStop(1, '#fdf3d8');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(676, 64, 34, 0, Math.PI * 2); ctx.fill();
  drawCloud(64, 78, 1); drawCloud(330, 54, 0.8); drawCloud(470, 120, 0.55);
  // far hills + valley floor
  ctx.fillStyle = '#bfe3c8'; ctx.beginPath(); ctx.moveTo(CLIFF_W, FLOOR_Y);
  ctx.quadraticCurveTo(CLIFF_W + 110, FLOOR_Y - 100, CLIFF_W + 240, FLOOR_Y - 30);
  ctx.quadraticCurveTo(CLIFF_W + 340, FLOOR_Y - 86, W - CLIFF_W, FLOOR_Y);
  ctx.lineTo(W - CLIFF_W, H); ctx.lineTo(CLIFF_W, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d9c08e'; ctx.fillRect(CLIFF_W, FLOOR_Y, W - 2 * CLIFF_W, H - FLOOR_Y);
  ctx.fillStyle = '#ecd6a9'; ctx.fillRect(CLIFF_W, FLOOR_Y, W - 2 * CLIFF_W, 8);
  ctx.fillStyle = '#c9ad7c';
  for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(CLIFF_W + 40 + i * 58, FLOOR_Y + 34 + (i % 3) * 22, 6, 0, Math.PI * 2); ctx.fill(); }
  // cliffs
  drawCliff(0, GRID_LEFT, false); drawCliff(W - CLIFF_W, CLIFF_W, true);
  // snap-grid guides + build dots along the deck line
  ctx.strokeStyle = 'rgba(51,80,94,0.20)'; ctx.lineWidth = 2; ctx.setLineDash([5, 7]);
  for (let c = 1; c < state.gap; c++) { ctx.beginPath(); ctx.moveTo(gx(c), DECK_Y + 20); ctx.lineTo(gx(c), FLOOR_Y + 8); ctx.stroke(); }
  ctx.setLineDash([]);
  for (let c = 0; c <= state.gap; c++) {
    if (state.posts.indexOf(c) !== -1) continue;
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#b98256'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(gx(c), DECK_Y + 8, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  // posts, planks, cart
  const supportNow = computeSupport();
  state.posts.forEach(drawPost); state.planks.forEach((p, i) => drawPlank(p, supportNow[i])); drawCart();
  // in-canvas labels
  ctx.fillStyle = '#33505e'; ctx.font = '700 17px "Baloo 2", "Comic Sans MS", sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('Level ' + (state.level + 1) + ' · gap ' + state.gap + ' cells', 20, 34);
  if (state.heavy) {
    ctx.fillStyle = 'rgba(255,126,103,0.92)'; rr(W - 262, 14, 244, 32, 16); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '700 15px "Baloo 2", "Comic Sans MS", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🚚 Heavy truck: posts ≤ 2 cells apart', W - 140, 36); ctx.textAlign = 'left';
  }
  if (state.phase === 'build' && state.planks.length === 0) {
    ctx.fillStyle = 'rgba(51,80,94,0.72)'; ctx.font = '700 19px "Baloo 2", "Comic Sans MS", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Click a grid dot on the gap to start building', W / 2, 140); ctx.textAlign = 'left';
  }
}
/* ---------- wire up + boot ---------- */
function listen(id, fn) { const el = $('#' + id); if (el) el.addEventListener('click', fn); }

listen('canvas', onCanvasClick);
listen('tool-plank', () => selectTool('plank'));
listen('tool-post', () => selectTool('post'));
listen('span-minus', () => changeSpan(-1)); listen('span-plus', () => changeSpan(1));
listen('test-btn', pressTest);

initGameFrame({
  title: 'Bridge Builder',
  emoji: '🛠️',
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
