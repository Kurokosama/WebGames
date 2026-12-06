'use strict';

const BEST_KEY = 'best-star-battle';
const ALL8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

// Difficulty genuinely changes the puzzle: a bigger board with bigger regions.
const DIFFS = {
  easy: { size: 6, region: [2, 3] },
  medium: { size: 8, region: [2, 4] },
  hard: { size: 9, region: [3, 3] }
};

let state = null;
let tickTimer = null;
const timeouts = new Set();

function later(ms, fn) {
  const id = setTimeout(() => { timeouts.delete(id); fn(); }, ms);
  timeouts.add(id);
}

function clearAllTimers() {
  clearInterval(tickTimer);
  tickTimer = null;
  timeouts.forEach(clearTimeout);
  timeouts.clear();
}

function readBest() {
  const n = parseFloat(localStorage.getItem(BEST_KEY));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function fmt(sec) {
  return sec.toFixed(1) + 's';
}

function regionOf(row, col) {
  const { size, rh, rw } = state;
  return Math.floor(row / rh) * (size / rw) + Math.floor(col / rw);
}

// Generation builds a real solved board first: one star per row, per column
// and per region, with no two stars touching. We then show only the regions,
// so the puzzle is always solvable.
function generatePlacement(size, rh, rw) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const stars = new Array(size).fill(-1);
    const usedCol = new Array(size).fill(false);
    const regionStar = new Array(size).fill(-1);

    function bt(row) {
      if (row === size) return true;
      for (const col of shuffle(Array.from({ length: size }, (_, i) => i))) {
        if (usedCol[col]) continue;
        const region = Math.floor(row / rh) * (size / rw) + Math.floor(col / rw);
        if (regionStar[region] !== -1) continue;
        // Only the previous row can hold a touching star.
        if (row > 0 && stars[row - 1] !== -1 && Math.abs(stars[row - 1] - col) <= 1) continue;
        stars[row] = col;
        usedCol[col] = true;
        regionStar[region] = row * size + col;
        if (bt(row + 1)) return true;
        stars[row] = -1;
        usedCol[col] = false;
        regionStar[region] = -1;
      }
      return false;
    }
    if (bt(0)) return stars;
  }
  return null;
}

function buildBoard() {
  const wrap = $('#board');
  wrap.innerHTML = '';
  wrap.style.gridTemplateColumns = 'repeat(' + state.size + ', 1fr)';
  for (let i = 0; i < state.size * state.size; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'star-cell';
    btn.dataset.index = String(i);
    btn.addEventListener('click', () => pressCell(i));
    wrap.appendChild(btn);
  }
}

function counts() {
  const { size, stars } = state;
  const rows = new Array(size).fill(0);
  const cols = new Array(size).fill(0);
  const regions = new Array(size).fill(0);
  for (let i = 0; i < size * size; i++) {
    if (!stars[i]) continue;
    const row = Math.floor(i / size);
    const col = i % size;
    rows[row]++;
    cols[col]++;
    regions[regionOf(row, col)]++;
  }
  return { rows, cols, regions };
}

function touchesAnother(row, col) {
  const { size, stars } = state;
  return ALL8.some(([dr, dc]) => {
    const r = row + dr;
    const c = col + dc;
    if (r < 0 || c < 0 || r >= size || c >= size) return false;
    return stars[r * size + c];
  });
}

function paint() {
  const { size, stars } = state;
  const { rows, cols, regions } = counts();
  $$('#board .star-cell').forEach((btn, i) => {
    const row = Math.floor(i / size);
    const col = i % size;
    const region = regionOf(row, col);

    for (let k = 0; k < 6; k++) btn.classList.remove('region-' + k);
    btn.classList.add('region-' + (region % 6));
    btn.classList.toggle('edge-right', col + 1 < size && regionOf(row, col + 1) !== region);
    btn.classList.toggle('edge-bottom', row + 1 < size && regionOf(row + 1, col) !== region);

    if (!stars[i]) {
      btn.classList.remove('star', 'good', 'bad');
      btn.setAttribute('aria-label', 'Square ' + (i + 1));
      return;
    }
    btn.classList.add('star');
    const happy = rows[row] === 1 && cols[col] === 1 && regions[region] === 1 && !touchesAnother(row, col);
    btn.classList.toggle('good', happy);
    btn.classList.toggle('bad', !happy);
    btn.setAttribute('aria-label', 'Star in row ' + (row + 1) + ', column ' + (col + 1));
  });
}

function updateStats() {
  const placed = state.stars.filter(Boolean).length;
  $('#stars').textContent = placed;
  $('#star-total').textContent = state.size;
  $('#time').textContent = fmt(state.elapsed);
  const best = readBest();
  $('#best').textContent = best === null ? '—' : fmt(best);
}

function scheduleTick() {
  clearInterval(tickTimer);
  if (!state || state.over) return;
  tickTimer = setInterval(() => {
    if (!state || state.over) return;
    state.elapsed += 0.1;
    $('#time').textContent = fmt(state.elapsed);
  }, 100);
}

function pressCell(index) {
  if (!state || state.over) return;

  state.stars[index] = !state.stars[index];
  if (!state.started) {
    state.started = true;
    state.elapsed = 0;
    scheduleTick();
  }

  const btn = $$('#board .star-cell')[index];
  btn.classList.add('pop');
  later(320, () => btn.classList.remove('pop'));

  paint();
  updateStats();
  if (checkWin()) win();
}

function checkWin() {
  const { size, stars } = state;
  const { rows, cols, regions } = counts();
  for (let i = 0; i < size * size; i++) {
    if (stars[i] && touchesAnother(Math.floor(i / size), i % size)) return false;
  }
  for (let i = 0; i < size; i++) {
    if (rows[i] !== 1 || cols[i] !== 1 || regions[i] !== 1) return false;
  }
  return true;
}

function win() {
  state.over = true;
  clearAllTimers();

  const previous = readBest();
  const isRecord = previous === null || state.elapsed < previous;
  if (isRecord) localStorage.setItem(BEST_KEY, String(state.elapsed));

  $('#board').classList.add('won');
  burstConfetti();

  const text = isRecord
    ? 'One star in every row, column and region in ' + fmt(state.elapsed) + ' — a new record!'
    : 'One star in every row, column and region in ' + fmt(state.elapsed) + '. Your best is still ' + fmt(previous) + '.';

  showModal('🎉 You Win!', text, 'Play Again', () => init(state.diff));
}

function init(diff) {
  clearAllTimers();

  const cfg = DIFFS[diff] || DIFFS.easy;
  const shape = cfg.region[0] === cfg.region[1] ? cfg.region : shuffle(cfg.region);
  const size = cfg.size;
  const rh = shape[0];
  const rw = shape[1];

  // A valid placement is generated first so the board is always solvable;
  // only the regions are shown, the stars are for the player to find.
  generatePlacement(size, rh, rw);
  state = {
    diff,
    size,
    rh,
    rw,
    stars: new Array(size * size).fill(false),
    elapsed: 0,
    started: false,
    over: false
  };

  hideModal();
  $('#board').classList.remove('won');
  buildBoard();
  paint();
  updateStats();
}

initGameFrame({
  title: 'Star Battle',
  emoji: '⭐',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state.diff)
});

init('easy');
