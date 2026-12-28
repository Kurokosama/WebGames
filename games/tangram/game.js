'use strict';

var W = 640, H = 560, BEST_KEY = 'best-tangram';
var CX = 400, CY = 190, CS = 210; // target square area

var PIECES = [
  { name: 'Large Triangle', color: '#7cf6d8', poly: [[0, 0], [1, 0], [0.5, 0.5]], target: [0.5, 0.5], rot: 0 },
  { name: 'Large Triangle', color: '#4caf9b', poly: [[0, 0], [0.5, 0.5], [0, 1]], target: [0.75, 0.5], rot: 0 },
  { name: 'Medium Triangle', color: '#f6c453', poly: [[0, 0], [0.5, 0], [0.5, 0.5]], target: [0.25, 0.25], rot: 0 },
  { name: 'Square', color: '#ff8a6b', poly: [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]], target: [0.5, 0.25], rot: 0 },
  { name: 'Parallelogram', color: '#9b7edb', poly: [[0.2, 0], [0.5, 0], [0.3, 0.5], [0, 0.5]], target: [0.35, 0.75], rot: 0 },
  { name: 'Small Triangle', color: '#f47ba1', poly: [[0, 0], [0.5, 0], [0, 0.5]], target: [0.75, 0.75], rot: 0 },
  { name: 'Small Triangle', color: '#4a90c4', poly: [[0, 0], [0.5, 0], [0.5, 0.5]], target: [0.85, 0.4], rot: 0 }
];

var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');
var state = null, raf = null, lastTime = 0;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function setMessage(t) { var el = document.getElementById('message'); if (el) el.textContent = t; }
function updateStats() {
  var map = { pieces: state.placed + '/' + state.pieces.length, time: state.placed >= state.pieces.length ? '-' : Math.ceil(state.seconds), best: state.best || readBest() };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && !map[k] ? '—' : String(map[k]); }
}

var DIFF_SETS = {
  easy: { set: [0, 1, 3], targets: [[0.5, 0.35], [0.3, 0.72], [0.72, 0.72]] },
  medium: { set: [0, 1, 2, 3, 4], targets: [[0.5, 0.5], [0.75, 0.5], [0.25, 0.25], [0.5, 0.25], [0.35, 0.75]] },
  hard: { set: [0, 1, 2, 3, 4, 5, 6], targets: [[0.5, 0.5], [0.75, 0.5], [0.25, 0.25], [0.5, 0.25], [0.35, 0.75], [0.75, 0.75], [0.85, 0.4]] }
};

function makePieces(diff) {
  var cfg = DIFF_SETS[diff] || DIFF_SETS.medium;
  var traySpots = [[100, 420], [230, 420], [100, 500], [230, 500], [360, 470], [470, 470], [540, 520]];
  var spots = cfg.set.map(function (_, i) {
    return [90 + i * (460 / Math.max(1, cfg.set.length - 1)), 460];
  });
  return cfg.set.map(function (pi, i) {
    var def = PIECES[pi];
    var t = cfg.targets[i];
    var scale = 130;
    return {
      idx: pi, name: def.name, color: def.color, poly: def.poly, rot: def.rot,
      x: spots[i][0], y: spots[i][1], size: scale, placed: false,
      target: [CX - CS / 2 + t[0] * CS, CY - CS / 2 + t[1] * CS]
    };
  });
}

function init(diff) {
  if (raf) cancelAnimationFrame(raf);
  raf = null; lastTime = 0;
  state = {
    diff: diff || 'medium', pieces: makePieces(diff), dragging: null, dragDX: 0, dragDY: 0,
    dragStartX: 0, dragStartY: 0, moved: false, placed: 0, seconds: 0,
    best: readBest(), status: 'playing', startTime: performance.now(), particles: []
  };
  updateStats();
  setMessage('Drag the ' + state.pieces.length + ' pieces into the square. Tap a piece to rotate it!');
  raf = requestAnimationFrame(loop);
}

function piecePolygon(p) {
  var rad = p.rot * Math.PI / 180;
  return p.poly.map(function (pt) {
    var x = (pt[0] - 0.5) * p.size, y = (pt[1] - 0.5) * p.size;
    return { x: p.x + x * Math.cos(rad) - y * Math.sin(rad), y: p.y + x * Math.sin(rad) + y * Math.cos(rad) };
  });
}

function pointInPoly(px, py, poly) {
  var inside = false;
  for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    var xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function canvasPos(e) {
  var rect = canvas.getBoundingClientRect();
  var scaleX = W / rect.width, scaleY = H / rect.height;
  return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
}

function onDown(e) {
  if (!state || state.status !== 'playing') return;
  var pos = canvasPos(e);
  for (var i = state.pieces.length - 1; i >= 0; i--) {
    var p = state.pieces[i];
    if (p.placed) continue;
    if (pointInPoly(pos.x, pos.y, piecePolygon(p))) {
      state.dragging = p;
      state.dragDX = p.x - pos.x;
      state.dragDY = p.y - pos.y;
      state.dragStartX = pos.x; state.dragStartY = pos.y;
      state.moved = false;
      state.pieces.splice(i, 1); state.pieces.push(p);
      return;
    }
  }
}

function onMove(e) {
  if (!state || !state.dragging) return;
  var pos = canvasPos(e);
  if (Math.abs(pos.x - state.dragStartX) > 6 || Math.abs(pos.y - state.dragStartY) > 6) state.moved = true;
  state.dragging.x = pos.x + state.dragDX;
  state.dragging.y = pos.y + state.dragDY;
}

function onUp(e) {
  if (!state || !state.dragging) return;
  var p = state.dragging;
  state.dragging = null;
  if (!state.moved) {
    p.rot = (p.rot + 90) % 360;
    setMessage(p.name + ' rotated to ' + p.rot + '°.');
    return;
  }
  var dx = p.x - p.target[0], dy = p.y - p.target[1];
  if (Math.hypot(dx, dy) < 30) {
    p.x = p.target[0]; p.y = p.target[1];
    p.placed = true;
    state.placed += 1;
    updateStats();
    burst(p.x, p.y, p.color, 14);
    setMessage('Nice! ' + p.name + ' placed.');
    if (state.placed >= state.pieces.length) win();
  } else {
    setMessage('Almost — drag ' + p.name + ' onto its matching outline.');
  }
}

function win() {
  state.status = 'over';
  state.best = state.best ? Math.min(state.best, Math.ceil(state.seconds)) : Math.ceil(state.seconds);
  try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  updateStats();
  burstConfetti(40);
  showModal('🎉 Tangram Complete!', 'All ' + state.pieces.length + ' pieces placed in ' + Math.ceil(state.seconds) + ' seconds. Best: ' + state.best + ' s.', 'Play Again', function () { init(state.diff); });
}

function burst(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 120;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5, color: color });
  }
}

function draw() {
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#152040'); bg.addColorStop(1, '#0a0c1e');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 8]);
  ctx.strokeRect(CX - CS / 2, CY - CS / 2, CS, CS);
  ctx.restore();

  state.pieces.forEach(function (p) {
    if (p.placed) return;
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = p.color;
    var targetPoly = p.poly.map(function (pt) { return { x: p.target[0] + (pt[0] - 0.5) * p.size, y: p.target[1] + (pt[1] - 0.5) * p.size }; });
    ctx.beginPath();
    targetPoly.forEach(function (pt, i) { if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); });
    ctx.closePath(); ctx.fill();
    ctx.restore();
  });

  state.pieces.forEach(function (p) {
    if (p.placed) return;
    var poly = piecePolygon(p);
    var grad = ctx.createLinearGradient(p.x - p.size / 2, p.y - p.size / 2, p.x + p.size / 2, p.y + p.size / 2);
    grad.addColorStop(0, p.color);
    grad.addColorStop(1, 'rgba(255,255,255,0.35)');
    ctx.fillStyle = grad;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    poly.forEach(function (pt, i) { if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); });
    ctx.closePath(); ctx.fill(); ctx.stroke();
  });

  if (state.particles.length) {
    state.particles.forEach(function (q) {
      ctx.globalAlpha = Math.max(0, q.life * 2);
      ctx.fillStyle = q.color;
      ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  if (state.status === 'over') {
    ctx.fillStyle = 'rgba(10,12,30,0.55)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff'; ctx.font = '800 40px "Baloo 2", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Tangram Complete!', W / 2, H / 2);
  }
}

function loop(now) {
  var dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
  lastTime = now;
  if (state) {
    if (state.status === 'playing') state.seconds += dt;
    state.particles.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
    state.particles = state.particles.filter(function (q) { return q.life > 0; });
    draw();
    updateStats();
  }
  raf = requestAnimationFrame(loop);
}

canvas.addEventListener('pointerdown', onDown);
canvas.addEventListener('pointermove', onMove);
canvas.addEventListener('pointerup', onUp);
canvas.addEventListener('pointercancel', function () { if (state) state.dragging = null; });

initGameFrame({
  title: 'Tangram', emoji: '🔺',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'easy',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('easy');
