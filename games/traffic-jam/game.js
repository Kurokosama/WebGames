 'use strict';

/* Traffic Jam — slide the cars to free the red car through the EXIT. */

const W = 6;
const H = 6;
const BEST_KEY = 'best-traffic-jam';

const CAR_COLORS = ['#f6a821', '#4a90c4', '#51cf66', '#b197fc', '#ff9f43', '#3bc9db', '#f47ba1', '#74c0fc', '#e599f7', '#94d82d', '#ffd43b', '#ff8787'];

/* Puzzle data: [row, col, length, vertical] — the first car is the player. */
const PUZZLES = {"easy":[{"diff":"easy","par":2,"cars":[[2,1,2,0],[3,2,3,1],[4,3,2,1],[0,4,2,0],[3,0,2,0],[2,4,3,1],[4,1,2,1],[3,5,3,1]]},{"diff":"easy","par":2,"cars":[[2,2,2,0],[2,5,2,1],[5,3,3,0],[0,2,2,1],[2,0,2,0],[4,1,3,0],[3,1,2,0],[1,3,2,0]]},{"diff":"easy","par":4,"cars":[[2,1,2,0],[3,5,3,1],[0,3,3,1],[1,4,2,0],[5,2,2,0],[3,4,3,1],[0,4,2,0],[4,2,2,0]]}],"medium":[{"diff":"medium","par":7,"cars":[[2,1,2,0],[0,4,2,0],[5,2,2,0],[2,4,2,1],[4,1,2,1],[4,4,2,1],[0,0,2,1],[3,2,2,1],[3,3,2,1],[0,2,2,1],[3,5,2,1]]},{"diff":"medium","par":6,"cars":[[2,2,2,0],[0,0,2,0],[4,1,2,0],[4,4,2,0],[3,0,3,0],[5,1,2,0],[3,4,2,0],[4,0,2,1],[0,3,2,0],[0,5,3,1],[1,4,2,1]]},{"diff":"medium","par":5,"cars":[[2,0,2,0],[4,4,2,1],[5,1,2,0],[3,3,2,0],[0,0,2,1],[1,4,2,1],[0,2,2,1],[4,1,2,0],[0,3,2,1],[1,5,2,1],[2,2,2,1]]}],"hard":[{"diff":"hard","par":11,"cars":[[2,0,2,0],[1,3,2,0],[5,3,3,0],[4,1,3,0],[3,0,3,0],[0,3,2,0],[2,4,2,1],[0,1,2,0],[4,0,2,1],[2,3,2,1],[2,5,2,1],[0,5,2,1]]},{"diff":"hard","par":14,"cars":[[2,3,2,0],[2,2,3,1],[3,3,3,1],[3,0,2,0],[0,5,3,1],[1,0,2,1],[0,0,2,0],[1,2,3,0],[5,4,2,0],[0,2,2,0],[4,0,2,0],[1,1,2,1]]},{"diff":"hard","par":12,"cars":[[2,2,2,0],[2,0,2,1],[0,1,2,0],[1,2,2,0],[4,4,2,0],[1,1,2,1],[1,4,3,1],[4,3,2,1],[5,4,2,0],[1,5,2,1],[0,0,2,1],[3,1,3,0]]}]};

let state = {
  diff: 'medium',
  puzzleIndex: 0,
  cars: [],
  moves: 0,
  par: 0,
  best: null,
  selected: -1,
  undo: [],
  won: false,
  els: [],
  hints: []
};

/* ---------- board helpers ---------- */

function puzzleList(diff) {
  return PUZZLES[diff] || PUZZLES.medium;
}

function bestMap() {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY)) || {};
  } catch {
    return {};
  }
}

function puzzleKey() {
  return state.diff + '-' + state.puzzleIndex;
}

function savedBest() {
  const map = bestMap();
  return Number.isFinite(map[puzzleKey()]) ? map[puzzleKey()] : null;
}

function saveBest(moves) {
  const map = bestMap();
  const current = map[puzzleKey()];
  if (!Number.isFinite(current) || moves < current) {
    map[puzzleKey()] = moves;
    localStorage.setItem(BEST_KEY, JSON.stringify(map));
  }
}

function updateStats() {
  $('#moves').textContent = state.moves;
  $('#par').textContent = state.par;
  $('#best').textContent = state.best === null ? '—' : state.best;
}

function setMessage(text) {
  $('#message').textContent = text;
}

/* ---------- colours ---------- */

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  if (amount > 0) {
    r += (255 - r) * amount;
    g += (255 - g) * amount;
    b += (255 - b) * amount;
  } else {
    r *= 1 + amount;
    g *= 1 + amount;
    b *= 1 + amount;
  }
  return 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ')';
}

/* ---------- puzzle loading ---------- */

function buildCells() {
  const cells = $('#cells');
  if (cells.children.length === W * H) return;
  cells.innerHTML = '';
  for (let i = 0; i < W * H; i++) {
    const cell = document.createElement('div');
    const r = Math.floor(i / W);
    const c = i % W;
    cell.className = 'tj-cell' + ((r + c) % 2 ? ' alt' : '');
    cells.appendChild(cell);
  }
}

function loadPuzzle(diff, index) {
  state.diff = PUZZLES[diff] ? diff : 'medium';
  const list = puzzleList(state.diff);
  state.puzzleIndex = typeof index === 'number' ? ((index % list.length) + list.length) % list.length : 0;
  const puzzle = list[state.puzzleIndex];
  state.cars = puzzle.cars.map(([r, c, len, v], i) => ({
    r,
    c,
    len,
    v: Boolean(v),
    player: i === 0,
    color: i === 0 ? '#e7485e' : CAR_COLORS[(i - 1) % CAR_COLORS.length]
  }));
  state.moves = 0;
  state.par = puzzle.par;
  state.best = savedBest();
  state.selected = -1;
  state.undo = [];
  state.won = false;
  state.hints = [];
  buildCells();
  renderCars();
  updateStats();
  setMessage('Tap the red car, then tap a glowing spot to slide it.');
}

function renderCars() {
  const layer = $('#cars');
  layer.innerHTML = '';
  state.els = state.cars.map((car, i) => {
    const el = document.createElement('div');
    el.className = 'tj-car ' + (car.v ? 'v' : 'h') + (car.player ? ' player' : '');
    el.dataset.index = String(i);
    el.style.setProperty('--car', car.color);
    el.style.setProperty('--light', shade(car.color, 0.42));
    el.style.setProperty('--dark', shade(car.color, -0.28));
    const roof = document.createElement('span');
    roof.className = 'tj-roof';
    el.appendChild(roof);
    const glass = document.createElement('span');
    glass.className = 'tj-glass';
    el.appendChild(glass);
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      if (state.won) return;
      if (state.selected === i) clearSelection();
      else selectCar(i);
    });
    layer.appendChild(el);
    return el;
  });
  state.cars.forEach((car, i) => place(state.els[i], car.r, car.c, car.len, car.v));
}

function place(el, r, c, len, vertical) {
  el.style.left = (c / W) * 100 + '%';
  el.style.top = (r / H) * 100 + '%';
  el.style.width = ((vertical ? 1 : len) / W) * 100 + '%';
  el.style.height = ((vertical ? len : 1) / H) * 100 + '%';
}

/* ---------- move generation ---------- */

function gridFromPositions(positions) {
  const g = new Int8Array(W * H).fill(-1);
  state.cars.forEach((car, i) => {
    for (let k = 0; k < car.len; k++) {
      const r = positions[i][0] + (car.v ? k : 0);
      const c = positions[i][1] + (car.v ? 0 : k);
      g[r * W + c] = i;
    }
  });
  return g;
}

function movesFrom(positions) {
  const cars = state.cars;
  const g = gridFromPositions(positions);
  const out = [];
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    for (let k = 0; k < car.len; k++) {
      g[(positions[i][0] + (car.v ? k : 0)) * W + positions[i][1] + (car.v ? 0 : k)] = -1;
    }
    for (const sign of [-1, 1]) {
      for (let step = 1; ; step++) {
        const r = positions[i][0] + (car.v ? sign * step : 0);
        const c = positions[i][1] + (car.v ? 0 : sign * step);
        const entryR = car.v ? (sign > 0 ? r + car.len - 1 : r) : r;
        const entryC = car.v ? c : (sign > 0 ? c + car.len - 1 : c);
        if (entryR < 0 || entryR >= H || entryC < 0 || entryC >= W) break;
        if (g[entryR * W + entryC] !== -1) break;
        out.push({ i, r, c });
      }
    }
    for (let k = 0; k < car.len; k++) {
      g[(positions[i][0] + (car.v ? k : 0)) * W + positions[i][1] + (car.v ? 0 : k)] = i;
    }
  }
  return out;
}

function candidates(i) {
  return movesFrom(state.cars.map((car) => [car.r, car.c])).filter((m) => m.i === i);
}

function isSolved(positions) {
  return positions[0][1] + state.cars[0].len === W;
}

function positionsKey(positions) {
  return positions.map(([r, c]) => String.fromCharCode(33 + r * W + c)).join('');
}

function solveFirst(limit = 400000) {
  const start = state.cars.map((car) => [car.r, car.c]);
  if (isSolved(start)) return null;
  const seen = new Set([positionsKey(start)]);
  const queue = [{ pos: start, first: null }];
  let head = 0;
  while (head < queue.length && seen.size < limit) {
    const node = queue[head++];
    for (const mv of movesFrom(node.pos)) {
      if (node.pos[mv.i][0] === mv.r && node.pos[mv.i][1] === mv.c) continue;
      const np = node.pos.map((p) => p.slice());
      np[mv.i] = [mv.r, mv.c];
      const key = positionsKey(np);
      if (seen.has(key)) continue;
      seen.add(key);
      const first = node.first || mv;
      if (isSolved(np)) return first;
      queue.push({ pos: np, first });
    }
  }
  return null;
}

/* ---------- interaction ---------- */

function clearSelection() {
  state.selected = -1;
  state.hints = [];
  state.els.forEach((el) => el.classList.remove('selected', 'tj-hint'));
  document.querySelectorAll('.tj-dot').forEach((el) => el.remove());
}

function cellDot(car, pos) {
  const cell = car.v ? pos.r + (pos.r > car.r ? car.len - 1 : 0) : pos.r;
  const col = car.v ? pos.c : pos.c + (pos.c > car.c ? car.len - 1 : 0);
  return { r: cell, c: col };
}

function addDot(car, pos, hint) {
  const cell = cellDot(car, pos);
  const dot = document.createElement('div');
  dot.className = 'tj-dot' + (hint ? ' hint' : '');
  dot.style.left = ((cell.c + 0.5) / W) * 100 + '%';
  dot.style.top = ((cell.r + 0.5) / H) * 100 + '%';
  dot.addEventListener('click', (event) => {
    event.stopPropagation();
    slideTo(state.cars.indexOf(car), pos.r, pos.c);
  });
  $('#cars').appendChild(dot);
  return dot;
}

function selectCar(i) {
  clearSelection();
  state.selected = i;
  state.els[i].classList.add('selected');
  const car = state.cars[i];
  if (!candidates(i).some((pos) => pos.r !== car.r || pos.c !== car.c)) {
    setMessage(i === 0
      ? 'The red car is boxed in — slide another car first!'
      : 'That car is stuck. Try another one.');
    return;
  }
  renderDots();
}

function renderDots() {
  if (state.selected < 0) return;
  const car = state.cars[state.selected];
  candidates(state.selected).forEach((pos) => {
    if (pos.r === car.r && pos.c === car.c) return;
    addDot(car, pos, false);
  });
}

function slideTo(i, r, c) {
  if (state.won) return;
  const car = state.cars[i];
  if (car.r === r && car.c === c) return;
  const moved = Math.abs(r - car.r) + Math.abs(c - car.c);
  state.undo.push({ i, r: car.r, c: car.c });
  car.r = r;
  car.c = c;
  place(state.els[i], r, c, car.len, car.v);
  state.moves++;
  updateStats();
  clearSelection();
  setMessage(moved > 1 ? 'Zoom! Careful with the corners.' : 'Nice slide!');
  setTimeout(checkWin, 260);
}

function checkWin() {
  if (state.won) return;
  const player = state.cars[0];
  if (player.c + player.len !== W) return;
  state.won = true;
  state.best = state.best === null ? state.moves : Math.min(state.best, state.moves);
  saveBest(state.moves);
  updateStats();
  const el = state.els[0];
  el.classList.add('exit-anim');
  burstConfetti();
  setTimeout(() => {
    const text = 'You cleared it in ' + state.moves + ' moves (par ' + state.par + '). ' +
      (state.moves <= state.par ? 'Perfect driving!' : 'Try again for fewer moves!');
    showModal('🚗 Cleared!', text, 'Next Puzzle', () => nextPuzzle());
  }, 520);
}

function nextPuzzle() {
  loadPuzzle(state.diff, state.puzzleIndex + 1);
}

function undoMove() {
  if (state.won || state.undo.length === 0) return;
  const last = state.undo.pop();
  const car = state.cars[last.i];
  car.r = last.r;
  car.c = last.c;
  place(state.els[last.i], car.r, car.c, car.len, car.v);
  state.moves = Math.max(0, state.moves - 1);
  clearSelection();
  updateStats();
}

function showHint() {
  if (state.won) return;
  setMessage('Thinking of the best move…');
  setTimeout(() => {
    const mv = solveFirst();
    if (!mv) {
      setMessage('No way through — hit Restart and try again.');
      return;
    }
    clearSelection();
    state.selected = mv.i;
    state.els[mv.i].classList.add('selected', 'tj-hint');
    addDot(state.cars[mv.i], { r: mv.r, c: mv.c }, true);
    setMessage('Hint: tap the gold dot to make this move.');
  }, 30);
}

/* ---------- boot ---------- */

initGameFrame({
  title: 'Traffic Jam',
  emoji: '🚗',
  difficulties: [
    { value: 'easy', label: 'Easy · 8 cars' },
    { value: 'medium', label: 'Medium · 11 cars' },
    { value: 'hard', label: 'Hard · 12 cars' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: (value) => loadPuzzle(value, 0),
  onRestart: () => loadPuzzle(state.diff, state.puzzleIndex)
});

$('#board').addEventListener('click', () => {
  if (state.selected >= 0) clearSelection();
});
$('#undo-btn').addEventListener('click', undoMove);
$('#hint-btn').addEventListener('click', showHint);

loadPuzzle('medium', 0);
