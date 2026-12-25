'use strict';

const BEST_KEY = 'best-hashiwokakero';
const CELL = 64;

// Difficulty really changes the board: bigger grid, more islands,
// more extra (double) bridges on top of the spanning tree.
const DIFFS = {
  easy:   { cols: 5, rows: 4, islands: 6,  extra: 0, maxDeg: 3 },
  medium: { cols: 6, rows: 5, islands: 8,  extra: 2, maxDeg: 4 },
  hard:   { cols: 7, rows: 6, islands: 10, extra: 3, maxDeg: 5 }
};

const canvas = $('#canvas');
const ctx = canvas.getContext('2d');

let state = null;
let clockTimer = null;

function readBest() {
  const n = parseInt(localStorage.getItem(BEST_KEY), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function fmtTime(sec) {
  if (sec < 60) return sec + 's';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? m + 'm ' + s + 's' : m + 'm';
}

// ---------- geometry ----------
function center(isle) {
  return { x: isle.x * CELL + CELL / 2, y: isle.y * CELL + CELL / 2 };
}

// Would another island sit between these two? Then no straight bridge is allowed.
function blockedBetween(islands, a, b) {
  if (a.x === b.x) {
    const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
    return islands.some((i) => i.x === a.x && i.y > lo && i.y < hi);
  }
  if (a.y === b.y) {
    const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
    return islands.some((i) => i.y === a.y && i.x > lo && i.x < hi);
  }
  return true;
}

// Two straight bridges cross only when one is horizontal and the other vertical,
// and they meet strictly inside both segments.
function crosses(a, b, c, d) {
  const abHoriz = a.y === b.y;
  const cdHoriz = c.y === d.y;
  if (abHoriz === cdHoriz) return false;
  const h = abHoriz ? [a, b] : [c, d];
  const v = abHoriz ? [c, d] : [a, b];
  const ix = v[0].x, iy = h[0].y;
  const insideH = ix > Math.min(h[0].x, h[1].x) && ix < Math.max(h[0].x, h[1].x);
  const insideV = iy > Math.min(v[0].y, v[1].y) && iy < Math.max(v[0].y, v[1].y);
  return insideH && insideV;
}

function connectablePairs(islands) {
  const pairs = [];
  for (let i = 0; i < islands.length; i++) {
    for (let j = i + 1; j < islands.length; j++) {
      const a = islands[i], b = islands[j];
      if ((a.x === b.x || a.y === b.y) && !blockedBetween(islands, a, b)) pairs.push([i, j]);
    }
  }
  return pairs;
}

// Random Prim with a degree cap — gives a natural-looking spanning tree.
function buildSpanningTree(islands, pairs, cap) {
  const inTree = new Set([0]);
  const deg = new Array(islands.length).fill(0);
  const edges = [];
  while (inTree.size < islands.length) {
    const cands = pairs.filter((p) => (inTree.has(p[0]) && !inTree.has(p[1])) || (inTree.has(p[1]) && !inTree.has(p[0])));
    const ok = cands.filter((p) => deg[p[0]] < cap && deg[p[1]] < cap);
    if (!ok.length) return null;
    const p = pick(ok);
    edges.push({ a: p[0], b: p[1], count: 1 });
    deg[p[0]]++; deg[p[1]]++;
    inTree.add(p[0]); inTree.add(p[1]);
  }
  return edges;
}

// Build a guaranteed-solvable puzzle: spanning tree + extra bridges,
// then keep only the numbers.
function generatePuzzle(cfg) {
  for (let attempt = 0; attempt < 400; attempt++) {
    // Sparse lattice placement: step-2 grid guarantees no orthogonal
    // adjacency (bridges stay visible) while keeping straight, unblocked
    // pairs common. Uniform random placement made the adjacency filter
    // reject ~99.5%+ of attempts (easy) and essentially all attempts
    // (medium/hard), so generatePuzzle returned null → blank board.
    const lattice = [];
    for (let y = 0; y < cfg.rows; y += 2) for (let x = 0; x < cfg.cols; x += 2) lattice.push({ x, y });
    if (lattice.length < cfg.islands) return null;
    const cells = shuffle(lattice).slice(0, cfg.islands);

    const islands = cells.map((c, i) => ({ id: i, x: c.x, y: c.y, target: 0 }));
    const pairs = connectablePairs(islands);
    if (pairs.length < cfg.islands - 1 + cfg.extra) continue;

    const edges = buildSpanningTree(islands, pairs, cfg.maxDeg);
    if (!edges) continue;

    for (const p of shuffle(pairs)) {
      if (edges.length >= cfg.islands - 1 + cfg.extra) break;
      if (edges.some((e) => e.a === p[0] && e.b === p[1])) continue;
      const A = islands[p[0]], B = islands[p[1]];
      if (edges.some((e) => crosses(A, B, islands[e.a], islands[e.b]))) continue;
      edges.push({ a: p[0], b: p[1], count: 2 });
    }

    edges.forEach((e) => { islands[e.a].target += e.count; islands[e.b].target += e.count; });
    if (islands.some((i) => i.target === 0)) continue;
    return islands;
  }
  return null;
}

// ---------- state ----------
function init(diff) {
  clearInterval(clockTimer);
  clockTimer = null;

  const cfg = DIFFS[diff];
  canvas.width = cfg.cols * CELL;
  canvas.height = cfg.rows * CELL;

  const islands = generatePuzzle(cfg);
  if (!islands) {
    // Generator exhausted its attempts: surface it instead of leaving a
    // dead empty board (QA round 4-7: silent return = blank puzzle, and
    // state stayed null so onRestart crashed).
    showModal('😕 Board failed to generate', 'This puzzle could not be generated. Give it another try!', 'Retry', () => init(diff));
    return;
  }

  state = {
    diff,
    cfg,
    islands,
    bridges: [],
    selected: null,
    seconds: 0,
    solved: false,
    best: readBest()
  };

  hideModal();
  updateStats();
  draw();
  clockTimer = setInterval(() => {
    if (!state || state.solved) return;
    state.seconds++;
    $('#time').textContent = fmtTime(state.seconds);
  }, 1000);
}

function bridgeCount() {
  return state.bridges.reduce((n, b) => n + b.count, 0);
}

function degreeOf(id) {
  return state.bridges.reduce((n, b) => n + (b.a === id || b.b === id ? b.count : 0), 0);
}

function graphConnected() {
  if (!state.bridges.length) return state.islands.length <= 1;
  const seen = new Set([state.bridges[0].a]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const b of state.bridges) {
      if (seen.has(b.a) && !seen.has(b.b)) { seen.add(b.b); grew = true; }
      if (seen.has(b.b) && !seen.has(b.a)) { seen.add(b.a); grew = true; }
    }
  }
  return seen.size === state.islands.length;
}

function updateStats() {
  $('#time').textContent = fmtTime(state.seconds);
  $('#best').textContent = state.best === null ? '—' : fmtTime(state.best);
  $('#bridges').textContent = bridgeCount();
}

// ---------- drawing ----------
function draw() {
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#eaf3ff';
  ctx.fillRect(0, 0, w, h);

  // gentle water dots
  ctx.fillStyle = 'rgba(74,144,196,0.16)';
  for (let y = 0; y < state.cfg.rows; y++) {
    for (let x = 0; x < state.cfg.cols; x++) {
      ctx.beginPath();
      ctx.arc(x * CELL + CELL / 2, y * CELL + CELL / 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // bridges
  state.bridges.forEach((b) => {
    const A = state.islands[b.a], B = state.islands[b.b];
    const p1 = center(A), p2 = center(B);
    const horiz = A.y === B.y;
    const offsets = b.count === 1 ? [0] : [-8, 8];
    offsets.forEach((off) => {
      ctx.strokeStyle = '#5b7a86';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (horiz) {
        ctx.moveTo(p1.x, p1.y + off);
        ctx.lineTo(p2.x, p2.y + off);
      } else {
        ctx.moveTo(p1.x + off, p1.y);
        ctx.lineTo(p2.x + off, p2.y);
      }
      ctx.stroke();
    });
  });

  // islands
  state.islands.forEach((isle) => {
    const p = center(isle);
    const done = degreeOf(isle.id) === isle.target;

    if (state.selected === isle.id) {
      ctx.strokeStyle = '#4a90c4';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = done ? '#d8f3ec' : '#fff3d6';
    ctx.strokeStyle = done ? '#4caf9b' : '#f6c453';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#33505e';
    ctx.font = '800 20px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(isle.target), p.x, p.y + 1);
  });
}

// ---------- play ----------
function findPair(a, b) {
  return state.bridges.find((br) => (br.a === a && br.b === b) || (br.a === b && br.b === a));
}

function tryBridge(a, b) {
  const A = state.islands[a], B = state.islands[b];
  const existing = findPair(a, b);

  if (existing) {
    // tap the same pair again: add a second bridge, or take them away
    if (existing.count === 1) {
      if (degreeOf(a) >= A.target || degreeOf(b) >= B.target) return flash('That island is already full!');
      existing.count = 2;
    } else {
      existing.count = 0;
      state.bridges = state.bridges.filter((br) => br !== existing);
    }
  } else {
    if (blockedBetween(state.islands, A, B)) return flash('A bridge cannot pass through another island!');
    if (state.bridges.some((br) => crosses(A, B, state.islands[br.a], state.islands[br.b]))) {
      return flash('Bridges cannot cross each other!');
    }
    if (degreeOf(a) >= A.target || degreeOf(b) >= B.target) return flash('That island is already full!');
    state.bridges.push({ a, b, count: 1 });
  }

  updateStats();
  draw();
  checkWin();
}

function flash(message) {
  const el = $('#hint');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(flash.timer);
  flash.timer = setTimeout(() => el.classList.remove('show'), 1600);
}

function checkWin() {
  const allMatch = state.islands.every((i) => degreeOf(i.id) === i.target);
  if (!allMatch || !graphConnected()) return;

  state.solved = true;
  clearInterval(clockTimer);
  clockTimer = null;

  const isRecord = state.best === null || state.seconds < state.best;
  if (isRecord) {
    state.best = state.seconds;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateStats();
  burstConfetti();

  const text = isRecord
    ? `Every island is connected in ${fmtTime(state.seconds)} — a new record!`
    : `Every island is connected in ${fmtTime(state.seconds)}. Your best is still ${fmtTime(state.best)}.`;

  showModal('🎉 You Win!', text, 'Play Again', () => init(state.diff));
}

canvas.addEventListener('click', (e) => {
  if (!state || state.solved) return;

  const rect = canvas.getBoundingClientRect();
  const px = (e.clientX - rect.left) * (canvas.width / rect.width);
  const py = (e.clientY - rect.top) * (canvas.height / rect.height);

  const hit = state.islands.find((isle) => {
    const p = center(isle);
    return Math.hypot(p.x - px, p.y - py) <= 26;
  });
  if (!hit) return;

  if (state.selected === null) {
    state.selected = hit.id;
    draw();
    return;
  }
  if (state.selected === hit.id) {
    state.selected = null;
    draw();
    return;
  }

  const first = state.selected;
  state.selected = null;
  tryBridge(first, hit.id);
  draw();
});

initGameFrame({
  title: 'Hashiwokakero',
  emoji: '🌉',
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
