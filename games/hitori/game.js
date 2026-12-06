'use strict';

/* Hitori — shade out repeated numbers.
   Rules implemented:
   - no digit appears twice inside a run (black cells split runs) of any row/column
   - no two shaded cells share an edge
   The puzzle is generated from a real solution: a Latin square supplies the
   white digits, an independent set of cells is shaded, and every shaded cell
   displays a duplicate digit from its own row — so the board cannot be solved
   without shading and a valid solution always exists. */

const BEST_KEY = 'best-hitori';
const SIZES = { easy: 4, medium: 5, hard: 6 };
const BLACK_RATIO = { easy: 0.28, medium: 0.32, hard: 0.36 };
const GEN_TRIES = 80;

let difficulty = 'easy';
let state = null;
let timerInterval = null;
let elapsed = 0;
let started = false;
let locked = false;
let best = readBest();

function readBest() {
  const n = parseInt(localStorage.getItem(BEST_KEY), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ':' + String(s).padStart(2, '0');
}

function orthNeighbours(i, n) {
  const r = Math.floor(i / n);
  const c = i % n;
  const out = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
}

function shuffleInPlace(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/* A grid is solved when every row and column run has unique digits and no two
   shaded cells touch. Returns true/false; used for both generation and win. */
function isSolved(numbers, shaded, n) {
  for (let i = 0; i < n * n; i++) {
    if (!shaded[i]) continue;
    if (orthNeighbours(i, n).some((j) => shaded[j])) return false;
  }
  for (let line = 0; line < n; line++) {
    for (let mode = 0; mode < 2; mode++) {
      const seen = new Set();
      for (let k = 0; k < n; k++) {
        const i = mode ? k * n + line : line * n + k;
        if (shaded[i]) { seen.clear(); continue; }
        if (seen.has(numbers[i])) return false;
        seen.add(numbers[i]);
      }
    }
  }
  return true;
}

function whiteConnected(shaded, n) {
  const total = n * n;
  let start = -1;
  let whites = 0;
  for (let i = 0; i < total; i++) {
    if (!shaded[i]) { whites++; if (start === -1) start = i; }
  }
  if (whites === 0) return false;
  const seen = new Uint8Array(total);
  seen[start] = 1;
  const queue = [start];
  let reached = 0;
  while (queue.length) {
    const i = queue.pop();
    reached++;
    for (const j of orthNeighbours(i, n)) {
      if (!shaded[j] && !seen[j]) { seen[j] = 1; queue.push(j); }
    }
  }
  return reached === whites;
}

/* Pick an independent set of shaded cells that keeps the white cells joined. */
function makeShadedSet(n, wanted) {
  const total = n * n;
  const order = shuffleInPlace(Array.from({ length: total }, (_, i) => i));
  const shaded = new Array(total).fill(false);
  let count = 0;
  for (const i of order) {
    if (count >= wanted) break;
    if (orthNeighbours(i, n).some((j) => shaded[j])) continue;
    shaded[i] = true;
    if (!whiteConnected(shaded, n)) shaded[i] = false;
    else count++;
  }
  return count >= Math.max(2, Math.floor(wanted * 0.6)) ? shaded : null;
}

function makeLatinSquare(n) {
  const base = shuffleInPlace(Array.from({ length: n }, (_, i) => i + 1));
  const rowOrder = shuffleInPlace(Array.from({ length: n }, (_, i) => i));
  const grid = [];
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) row.push(base[(rowOrder[r] + c) % n]);
    grid.push(row);
  }
  // Permute columns so the square does not look like a pattern.
  const colOrder = shuffleInPlace(Array.from({ length: n }, (_, i) => i));
  return grid.map((row) => colOrder.map((c) => row[c]));
}

function tryGenerate(n) {
  const total = n * n;
  const wanted = Math.round(total * BLACK_RATIO[difficulty]);
  const shaded = makeShadedSet(n, wanted);
  if (!shaded) return null;

  const latin = makeLatinSquare(n);
  const numbers = new Array(total);
  for (let i = 0; i < total; i++) numbers[i] = latin[Math.floor(i / n)][i % n];

  // Every shaded cell shows a duplicate digit from its own row, making the
  // fully-unshaded board impossible — shading is genuinely required.
  for (let i = 0; i < total; i++) {
    if (!shaded[i]) continue;
    const r = Math.floor(i / n);
    const rowCells = [];
    for (let c = 0; c < n; c++) rowCells.push(r * n + c);
    const other = rowCells.find((j) => j !== i && !shaded[j] && numbers[j] !== numbers[i]);
    numbers[i] = numbers[other] !== undefined ? numbers[other] : numbers[rowCells[(i + 1) % n]];
  }

  // The intended solution must satisfy the rules; discard broken boards.
  if (!isSolved(numbers, shaded, n)) return null;
  // And the unsolved board must not already look solved.
  if (isSolved(numbers, new Array(total).fill(false), n)) return null;
  return { numbers, shaded };
}

function generate() {
  const n = SIZES[difficulty];
  for (let attempt = 0; attempt < GEN_TRIES; attempt++) {
    const puzzle = tryGenerate(n);
    if (puzzle) return { n, numbers: puzzle.numbers, shaded: puzzle.shaded };
  }
  return null;
}

function buildBoard() {
  const board = $('#board');
  board.innerHTML = '';
  board.style.gridTemplateColumns = 'repeat(' + state.n + ', 1fr)';
  for (let i = 0; i < state.n * state.n; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hitori-cell';
    btn.dataset.index = String(i);
    btn.addEventListener('click', () => toggleCell(i));
    board.appendChild(btn);
  }
}

function paint() {
  const cells = $$('#board .hitori-cell');
  cells.forEach((btn, i) => {
    const shaded = state.playerShaded[i];
    btn.classList.toggle('shaded', shaded);
    btn.textContent = String(state.numbers[i]);
    btn.setAttribute('aria-label', 'Row ' + (Math.floor(i / state.n) + 1) + ' column ' + ((i % state.n) + 1) + ', number ' + state.numbers[i] + (shaded ? ', shaded' : ''));
    btn.setAttribute('aria-pressed', String(shaded));
  });
}

function updateStats() {
  const shaded = state.playerShaded.filter(Boolean).length;
  $('#shaded').textContent = shaded;
  $('#timer').textContent = fmtTime(elapsed);
  $('#best').textContent = best === null ? '—' : fmtTime(best);
}

function startTimer() {
  if (started || locked) return;
  started = true;
  timerInterval = setInterval(() => {
    if (locked) return;
    elapsed++;
    $('#timer').textContent = fmtTime(elapsed);
  }, 1000);
}

function toggleCell(i) {
  if (locked || !state) return;
  startTimer();
  state.playerShaded[i] = !state.playerShaded[i];

  const btn = $$('#board .hitori-cell')[i];
  btn.classList.remove('pop');
  void btn.offsetWidth;
  btn.classList.add('pop');

  paint();
  updateStats();
  if (isSolved(state.numbers, state.playerShaded, state.n)) win();
}

function win() {
  locked = true;
  clearInterval(timerInterval);
  timerInterval = null;

  const isRecord = best === null || elapsed < best;
  if (isRecord) {
    best = elapsed;
    localStorage.setItem(BEST_KEY, String(best));
  }

  state.playerShaded = state.shaded.slice();
  paint();
  updateStats();
  $('#board').classList.add('won');
  burstConfetti();

  const text = isRecord
    ? 'Every number stands alone in ' + fmtTime(elapsed) + ' — a new record!'
    : 'Every number stands alone in ' + fmtTime(elapsed) + '. Your best is still ' + fmtTime(best) + '.';
  showModal('🎉 You Win!', text, 'Play Again', () => init(difficulty));
}

function init(diff) {
  clearInterval(timerInterval);
  timerInterval = null;
  elapsed = 0;
  started = false;
  locked = false;
  difficulty = diff;
  best = readBest();
  hideModal();
  $('#board').classList.remove('won');

  const puzzle = generate();
  if (!puzzle) {
    state = null;
    showModal('😅 Oops!', 'This puzzle took too long to make. Tap Play Again for a new one.', 'Play Again', () => init(difficulty));
    return;
  }
  state = {
    n: puzzle.n,
    numbers: puzzle.numbers,
    shaded: puzzle.shaded,
    playerShaded: puzzle.shaded.map(() => false)
  };
  buildBoard();
  paint();
  updateStats();
}

initGameFrame({
  title: 'Hitori',
  emoji: '🧩',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(difficulty)
});

init('easy');
