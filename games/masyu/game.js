'use strict';

/* Masyu Pearls — draw one closed loop through every cell.
   White pearl: loop goes straight through, and turns in the very next cell on
   both sides. Black pearl: loop turns there, and goes straight in the next cell
   on both sides. Puzzle boards are generated from a random Hamiltonian cycle,
   then pearls are picked where that cycle satisfies the pearl rules, so every
   board has at least one solution. */

const BEST_KEY = 'best-masyu';
const DIFFS = {
  easy: { size: 6, pearls: 7 },
  medium: { size: 8, pearls: 12 },
  hard: { size: 10, pearls: 17 }
};
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const TAU = Math.PI * 2;

let state = null;
let tickTimer = null;
let canvas = null;
let ctx = null;
let cellSize = 60;
let inset = 0;
let currentHover = null;
let animFrame = 0;

function readBest() {
  const n = parseFloat(localStorage.getItem(BEST_KEY));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function fmt(sec) {
  return sec.toFixed(1) + 's';
}

/* ---------------- cycle generation ---------------- */

function isAdjacent(a, b, size) {
  const ar = Math.floor(a / size);
  const ac = a % size;
  const br = Math.floor(b / size);
  const bc = b % size;
  return Math.abs(ar - br) + Math.abs(ac - bc) === 1;
}

/* Always-valid Hamiltonian cycle for an even board: snake the rows while
   leaving the first column free, then climb back up that column to close. */
function snakeCycle(size) {
  const cycle = [];
  for (let c = 0; c < size; c++) cycle.push(c);
  for (let r = 1; r < size; r++) {
    if (r % 2 === 1) {
      for (let c = size - 1; c >= 1; c--) cycle.push(r * size + c);
    } else {
      for (let c = 1; c < size; c++) cycle.push(r * size + c);
    }
  }
  for (let r = size - 1; r >= 1; r--) cycle.push(r * size);
  return cycle;
}

/* Recursive ring construction: take the outer border and a Hamiltonian cycle
   on the inner (n-2) board, then splice the two loops through a random pair of
   adjacent cells. Works for every even size and produces genuinely varied
   loops before 2-opt polishing. */
function ringCells(size) {
  const ring = [];
  for (let c = 0; c < size; c++) ring.push(c);
  for (let r = 1; r < size; r++) ring.push(r * size + size - 1);
  for (let c = size - 2; c >= 0; c--) ring.push((size - 1) * size + c);
  for (let r = size - 2; r >= 1; r--) ring.push(r * size);
  return ring;
}

function ringCycle(size) {
  if (size === 2) return [0, 1, 3, 2];
  const innerRaw = ringCycle(size - 2);
  if (!innerRaw) return null;
  const inner = innerRaw.map((cell) => {
    const r = Math.floor(cell / (size - 2));
    const c = cell % (size - 2);
    return (r + 1) * size + (c + 1);
  });
  let ring = ringCells(size);
  if (Math.random() < 0.5) ring = ring.slice().reverse();
  const rot = randInt(0, ring.length - 1);
  ring = ring.slice(rot).concat(ring.slice(0, rot));

  const m = inner.length;
  const candidates = [];
  for (let ip = 0; ip < ring.length; ip++) {
    const p = ring[ip];
    const p2 = ring[(ip + 1) % ring.length];
    for (let iq = 0; iq < m; iq++) {
      const q = inner[iq];
      const q1 = inner[(iq + 1) % m];
      if (isAdjacent(p, q, size) && isAdjacent(p2, q1, size)) candidates.push({ ip, iq });
      if (isAdjacent(p, q1, size) && isAdjacent(p2, q, size)) candidates.push({ ip, iq, swap: true });
    }
  }
  if (!candidates.length) return null;
  const pick = candidates[randInt(0, candidates.length - 1)];
  const p = ring[pick.ip];
  const p2 = ring[(pick.ip + 1) % ring.length];
  const order = [];
  const startIdx = pick.swap ? pick.iq + 1 : pick.iq;
  const dir = pick.swap ? 1 : -1;
  for (let k = 0; k < m; k++) order.push(inner[((startIdx + dir * k) % m + m) % m]);
  const ringOrder = [];
  let j = (pick.ip + 1) % ring.length;
  for (let k = 0; k < ring.length; k++) { ringOrder.push(ring[j]); j = (j + 1) % ring.length; }
  return [p].concat(order).concat([p2]).concat(ringOrder.slice(1, -1));
}

/* Randomise a Hamiltonian cycle with 2-opt moves (reversing a segment while
   keeping a single cycle). */
function randomCycle(size) {
  let cycle = ringCycle(size);
  if (!cycle || !cycleIsValid(cycle, size)) cycle = snakeCycle(size);
  if (!cycleIsValid(cycle, size)) return null;
  for (let attempt = 0; attempt < 700; attempt++) {
    const m = cycle.length;
    const i = randInt(0, m - 4);
    const j = randInt(i + 2, m - 2);
    const a = cycle[i];
    const b = cycle[i + 1];
    const c = cycle[j];
    const d = cycle[j + 1];
    if (!isAdjacent(a, c, size) || !isAdjacent(b, d, size)) continue;
    const next = cycle.slice(0, i + 1)
      .concat(cycle.slice(i + 1, j + 1).reverse())
      .concat(cycle.slice(j + 1));
    if (cycleIsValid(next, size)) cycle = next;
  }
  return cycle;
}

function cycleIsValid(cycle, size) {
  if (cycle.length !== size * size) return false;
  if (new Set(cycle).size !== cycle.length) return false;
  for (let i = 0; i < cycle.length; i++) {
    if (!isAdjacent(cycle[i], cycle[(i + 1) % cycle.length], size)) return false;
  }
  return true;
}

/* ---------------- pearls from the solution cycle ---------------- */

function stepDir(from, to, size) {
  return [
    Math.floor(to / size) - Math.floor(from / size),
    (to % size) - (from % size)
  ];
}

function isStraightAt(cycle, i) {
  const m = cycle.length;
  const size = Math.round(Math.sqrt(m));
  const prev = cycle[(i - 1 + m) % m];
  const next = cycle[(i + 1) % m];
  const a = stepDir(cycle[i], prev, size);
  const b = stepDir(cycle[i], next, size);
  return a[0] === -b[0] && a[1] === -b[1];
}

function pickPearls(cycle, size, wanted) {
  const m = cycle.length;
  const whites = [];
  const blacks = [];
  for (let i = 0; i < m; i++) {
    if (isStraightAt(cycle, i)) {
      // White pearl needs a turn immediately before and after along the line.
      if (!isStraightAt(cycle, (i - 1 + m) % m) && !isStraightAt(cycle, (i + 1) % m)) whites.push(cycle[i]);
    } else {
      // Black pearl needs straight-through neighbours on both sides.
      if (isStraightAt(cycle, (i - 1 + m) % m) && isStraightAt(cycle, (i + 1) % m)) blacks.push(cycle[i]);
    }
  }
  const whiteCount = Math.max(1, Math.round(wanted * 0.55));
  const blackCount = Math.max(1, wanted - whiteCount);
  const picked = shuffle(whites).slice(0, whiteCount).map((cell) => ({ cell, type: 'white' }));
  picked.push(...shuffle(blacks).slice(0, blackCount).map((cell) => ({ cell, type: 'black' })));
  return picked;
}

/* ---------------- edges ---------------- */

function makeEdges(boardSize) {
  const size = boardSize || (state ? state.size : 0);
  return {
    h: new Uint8Array(size * (size - 1)),
    v: new Uint8Array((size - 1) * size)
  };
}

function hIndex(r, c) { return r * (state.size - 1) + c; }
function vIndex(r, c) { return r * state.size + c; }

function edgeBetween(a, b) {
  const size = state.size;
  const ar = Math.floor(a / size);
  const ac = a % size;
  const br = Math.floor(b / size);
  const bc = b % size;
  if (ar === br && Math.abs(ac - bc) === 1) {
    return { kind: 'h', index: hIndex(ar, Math.min(ac, bc)) };
  }
  if (ac === bc && Math.abs(ar - br) === 1) {
    return { kind: 'v', index: vIndex(Math.min(ar, br), ac) };
  }
  return null;
}

function toggleEdge(a, b) {
  const edge = edgeBetween(a, b);
  if (!edge) return false;
  const bank = state.edges[edge.kind];
  bank[edge.index] = bank[edge.index] ? 0 : 1;
  return true;
}

function incidentEdges(cell) {
  const size = state.size;
  const r = Math.floor(cell / size);
  const c = cell % size;
  const list = [];
  if (c > 0 && state.edges.h[hIndex(r, c - 1)]) list.push(cell - 1);
  if (c < size - 1 && state.edges.h[hIndex(r, c)]) list.push(cell + 1);
  if (r > 0 && state.edges.v[vIndex(r - 1, c)]) list.push(cell - size);
  if (r < size - 1 && state.edges.v[vIndex(r, c)]) list.push(cell + size);
  return list;
}

function playerTurnAt(cell) {
  const list = incidentEdges(cell);
  if (list.length !== 2) return null;
  const a = stepDir(cell, list[0], state.size);
  const b = stepDir(cell, list[1], state.size);
  return !(a[0] === -b[0] && a[1] === -b[1]);
}

function playerStraightAt(cell) {
  const turn = playerTurnAt(cell);
  return turn === null ? null : !turn;
}

function playerDirToCell(from, to) {
  const size = state.size;
  const dr = Math.floor(to / size) - Math.floor(from / size);
  const dc = (to % size) - (from % size);
  return [dr, dc];
}

function pearlHappy(pearl) {
  const cell = pearl.cell;
  const list = incidentEdges(cell);
  if (list.length !== 2) return false;
  const turn = playerTurnAt(cell);
  if (pearl.type === 'white') {
    if (turn !== false) return false; // must be straight
    // both next cells must turn
    for (const next of list) {
      const nextList = incidentEdges(next);
      if (nextList.length !== 2) return false;
      const t = playerTurnAt(next);
      if (t !== true) return false;
    }
    return true;
  }
  if (turn !== true) return false; // black must turn
  for (const next of list) {
    const dir = playerDirToCell(cell, next);
    const nextList = incidentEdges(next);
    if (nextList.length !== 2) return false;
    // The neighbour must go straight on: one edge back to the pearl, one
    // edge continuing in the same direction.
    // compute the cell that continues the same direction
    const sr = Math.floor(next / state.size);
    const sc = next % state.size;
    const contR = sr + dir[0];
    const contC = sc + dir[1];
    if (contR < 0 || contC < 0 || contR >= state.size || contC >= state.size) return false;
    const cont = contR * state.size + contC;
    if (!nextList.includes(cont)) return false;
  }
  return true;
}

function allCellsHaveDegreeTwo() {
  for (let i = 0; i < state.size * state.size; i++) {
    if (incidentEdges(i).length !== 2) return false;
  }
  return true;
}

function singleLoop() {
  const size = state.size;
  if (!allCellsHaveDegreeTwo()) return false;
  const seen = new Uint8Array(size * size);
  const queue = [0];
  seen[0] = 1;
  let count = 0;
  while (queue.length) {
    const cell = queue.pop();
    count++;
    for (const next of incidentEdges(cell)) {
      if (!seen[next]) { seen[next] = 1; queue.push(next); }
    }
  }
  return count === size * size;
}

function rulesSatisfied() {
  if (!state) return false;
  if (!singleLoop()) return false;
  return state.pearls.every(pearlHappy);
}

function happyCount() {
  return state.pearls.filter(pearlHappy).length;
}

/* ---------------- drawing ---------------- */

function setupCanvas() {
  canvas = $('#canvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d');
  resizeCanvas();
}

function resizeCanvas() {
  if (!canvas || !state) return;
  const maxW = Math.min(640, (canvas.parentElement && canvas.parentElement.clientWidth) || 640);
  const px = Math.max(300, maxW);
  cellSize = Math.floor((px - 32) / state.size);
  const boardPx = cellSize * state.size + 32;
  inset = 16;
  const ratio = (window.devicePixelRatio || 1);
  canvas.style.width = boardPx + 'px';
  canvas.style.height = boardPx + 'px';
  canvas.width = Math.round(boardPx * ratio);
  canvas.height = Math.round(boardPx * ratio);
  if (ctx && ctx.setTransform) ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  draw();
}

function cellCenter(cell) {
  const size = state.size;
  const r = Math.floor(cell / size);
  const c = cell % size;
  return [inset + c * cellSize + cellSize / 2, inset + r * cellSize + cellSize / 2];
}

function cellAtPoint(x, y) {
  const c = Math.floor((x - inset) / cellSize);
  const r = Math.floor((y - inset) / cellSize);
  if (r < 0 || c < 0 || r >= state.size || c >= state.size) return null;
  return r * state.size + c;
}

function draw() {
  if (!ctx || !state) return;
  const size = state.size;
  const boardPx = cellSize * size + inset * 2;
  ctx.clearRect(0, 0, boardPx, boardPx);

  // Soft board backdrop.
  const grd = ctx.createLinearGradient(0, 0, boardPx, boardPx);
  grd.addColorStop(0, '#ffffff');
  grd.addColorStop(1, '#f3fbf8');
  ctx.fillStyle = grd;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(0, 0, boardPx, boardPx, 18);
  else ctx.rect(0, 0, boardPx, boardPx);
  ctx.fill();

  // Grid dots give the lattice a clearly visible, accessible structure.
  ctx.fillStyle = '#6d8c85';
  for (let r = 0; r <= size; r++) {
    for (let c = 0; c <= size; c++) {
      ctx.beginPath();
      ctx.arc(inset + c * cellSize, inset + r * cellSize, 2.2, 0, TAU);
      ctx.fill();
    }
  }

  // Ghost line from the selected cell to the hovered neighbour.
  if (state.selected !== null && currentHover !== null && edgeBetween(state.selected, currentHover)) {
    const [ax, ay] = cellCenter(state.selected);
    const [bx, by] = cellCenter(currentHover);
    ctx.strokeStyle = 'rgba(76, 175, 155, 0.35)';
    ctx.lineWidth = Math.max(4, cellSize * 0.12);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  // Player loop.
  ctx.strokeStyle = state.won ? '#e0a800' : '#4caf9b';
  ctx.lineWidth = Math.max(5, cellSize * 0.16);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size - 1; c++) {
      if (!state.edges.h[hIndex(r, c)]) continue;
      const [ax, ay] = cellCenter(r * size + c);
      const [bx, by] = cellCenter(r * size + c + 1);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
  }
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size; c++) {
      if (!state.edges.v[vIndex(r, c)]) continue;
      const [ax, ay] = cellCenter(r * size + c);
      const [bx, by] = cellCenter((r + 1) * size + c);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
  }

  // Pearls.
  for (const pearl of state.pearls) {
    const [x, y] = cellCenter(pearl.cell);
    const happy = pearlHappy(pearl);
    const radius = cellSize * 0.27;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    if (pearl.type === 'white') {
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = happy ? '#4caf9b' : '#33505e';
      ctx.lineWidth = Math.max(3, cellSize * 0.075);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#33505e';
      ctx.fill();
      ctx.strokeStyle = happy ? '#06d6a0' : '#33505e';
      ctx.lineWidth = Math.max(3, cellSize * 0.075);
      ctx.stroke();
    }
    if (happy) {
      ctx.beginPath();
      ctx.arc(x, y, radius + Math.max(3, cellSize * 0.09), 0, TAU);
      ctx.strokeStyle = 'rgba(6, 214, 160, 0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // Selection ring.
  if (state.selected !== null) {
    const [x, y] = cellCenter(state.selected);
    ctx.beginPath();
    ctx.arc(x, y, cellSize * 0.34, 0, TAU);
    ctx.strokeStyle = 'rgba(74, 144, 196, 0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/* ---------------- interaction ---------------- */

function pointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / (window.devicePixelRatio || 1) / rect.width;
  const scaleY = canvas.height / (window.devicePixelRatio || 1) / rect.height;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY
  };
}

function onCanvasClick(event) {
  if (!state || state.won) return;
  const p = pointerPosition(event);
  const cell = cellAtPoint(p.x, p.y);
  if (cell === null) return;
  startTimer();
  if (state.selected === null) {
    state.selected = cell;
    draw();
    return;
  }
  if (state.selected === cell) {
    state.selected = null;
    draw();
    return;
  }
  if (edgeBetween(state.selected, cell)) {
    toggleEdge(state.selected, cell);
    const nextSelected = cell;
    state.selected = nextSelected;
    afterChange();
    return;
  }
  state.selected = cell;
  draw();
}

function onCanvasMove(event) {
  if (!state || state.won) return;
  const p = pointerPosition(event);
  const cell = cellAtPoint(p.x, p.y);
  if (cell !== currentHover) {
    currentHover = cell;
    draw();
  }
}

function afterChange() {
  draw();
  updateStats();
  if (rulesSatisfied()) win();
}

function clearLines() {
  if (!state || state.won) return;
  state.edges = makeEdges();
  state.selected = null;
  draw();
  updateStats();
}

function giveHint() {
  if (!state || state.won) return;
  startTimer();
  // Find a solution edge the player has not drawn yet and draw it.
  const cycle = state.solution;
  for (let i = 0; i < cycle.length; i++) {
    const a = cycle[i];
    const b = cycle[(i + 1) % cycle.length];
    const edge = edgeBetween(a, b);
    if (!edge) continue;
    if (!state.edges[edge.kind][edge.index]) {
      state.edges[edge.kind][edge.index] = 1;
      state.selected = null;
      afterChange();
      return;
    }
  }
}

/* ---------------- timer / win ---------------- */

function startTimer() {
  if (state.started) return;
  state.started = true;
  tickTimer = setInterval(() => {
    if (!state || state.won) return;
    state.elapsed += 0.1;
    $('#time').textContent = fmt(state.elapsed);
  }, 100);
}

function stopTimer() {
  clearInterval(tickTimer);
  tickTimer = null;
}

function updateStats() {
  if (!state) return;
  $('#time').textContent = fmt(state.elapsed);
  $('#best').textContent = state.best === null ? '—' : fmt(state.best);
  $('#happy').textContent = String(happyCount());
  $('#pearl-count').textContent = String(state.pearls.length);
}

function win() {
  state.won = true;
  stopTimer();
  const isRecord = state.best === null || state.elapsed < state.best;
  if (isRecord) {
    state.best = state.elapsed;
    localStorage.setItem(BEST_KEY, String(state.elapsed));
  }
  draw();
  updateStats();
  burstConfetti();
  const text = isRecord
    ? 'One perfect loop in ' + fmt(state.elapsed) + ' — a new record!'
    : 'One perfect loop in ' + fmt(state.elapsed) + '. Your best is still ' + fmt(state.best) + '.';
  showModal('🎉 You Win!', text, 'Play Again', () => init(state.diff));
}

/* ---------------- setup ---------------- */

function init(diff) {
  stopTimer();
  const cfg = DIFFS[diff] || DIFFS.easy;
  const solution = randomCycle(cfg.size) || snakeCycle(cfg.size);
  state = {
    diff,
    size: cfg.size,
    solution,
    pearls: pickPearls(solution, cfg.size, cfg.pearls),
    edges: makeEdges(cfg.size),
    selected: null,
    elapsed: 0,
    started: false,
    won: false,
    best: readBest()
  };
  currentHover = null;
  hideModal();
  setupCanvas();
  updateStats();
}

initGameFrame({
  title: 'Masyu Pearls',
  emoji: '🔮',
  difficulties: [
    { value: 'easy', label: 'Easy 6×6' },
    { value: 'medium', label: 'Medium 8×8' },
    { value: 'hard', label: 'Hard 10×10' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

window.addEventListener('resize', () => resizeCanvas());
if ($('#canvas')) {
  $('#canvas').addEventListener('click', onCanvasClick);
  $('#canvas').addEventListener('mousemove', onCanvasMove);
  $('#canvas').addEventListener('mouseleave', () => { currentHover = null; if (state) draw(); });
}
if ($('#hint-btn')) $('#hint-btn').addEventListener('click', giveHint);
if ($('#clear-btn')) $('#clear-btn').addEventListener('click', clearLines);

init('easy');
