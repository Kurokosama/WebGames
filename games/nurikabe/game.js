'use strict';

/* 🏝️ Nurikabe — paint the sea so every number becomes an island of exactly that size. */

const BEST_KEY = 'best-nurikabe';

const CONFIG = {
  easy:   { size: 6,  maxIsland: 4 },
  medium: { size: 8,  maxIsland: 6 },
  hard:   { size: 10, maxIsland: 8 }
};

const SEA = -1;          // grid marker for a sea cell
const UNKNOWN = 0;       // player marker: not decided yet
const LAND = 1;          // player marker: island land

let difficulty = 'easy';
let state = null;
let best = readBest();
let timerHandle = null;

function readBest() {
  const n = parseInt(localStorage.getItem(BEST_KEY), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function fmtTime(ms) {
  const s = Math.floor(ms / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function neighbors(i, size) {
  const r = Math.floor(i / size);
  const c = i % size;
  const out = [];
  if (r > 0) out.push(i - size);
  if (r < size - 1) out.push(i + size);
  if (c > 0) out.push(i - 1);
  if (c < size - 1) out.push(i + 1);
  return out;
}

// Connected components of cells matching `wanted` (a predicate).
function components(grid, size, wanted) {
  const seen = new Set();
  const comps = [];
  for (let i = 0; i < grid.length; i++) {
    if (!wanted(grid[i]) || seen.has(i)) continue;
    const comp = [i];
    seen.add(i);
    for (let k = 0; k < comp.length; k++) {
      for (const n of neighbors(comp[k], size)) {
        if (wanted(grid[n]) && !seen.has(n)) { seen.add(n); comp.push(n); }
      }
    }
    comps.push(comp);
  }
  return comps;
}

// Every 2x2 window whose four cells all satisfy `wanted`.
function blocks(grid, size, wanted) {
  const out = [];
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const b = [r * size + c, r * size + c + 1, (r + 1) * size + c, (r + 1) * size + c + 1];
      if (b.every((i) => wanted(grid[i]))) out.push(b);
    }
  }
  return out;
}

// Would removing `cell` from its island keep the rest connected?
function keepsIslandWhole(grid, size, cell) {
  const id = grid[cell];
  const others = [];
  for (let i = 0; i < grid.length; i++) if (grid[i] === id && i !== cell) others.push(i);
  if (!others.length) return true; // the island would vanish — that is fine
  const seen = new Set([others[0]]);
  const stack = [others[0]];
  while (stack.length) {
    const c = stack.pop();
    for (const n of neighbors(c, size)) {
      if (grid[n] === id && n !== cell && !seen.has(n)) { seen.add(n); stack.push(n); }
    }
  }
  return seen.size === others.length;
}

// Repair a random island/sea layout until all Nurikabe rules hold.
// Sea cells in a bad 2x2 become land (but never merge two islands or exceed
// maxIsland); land cells bridging two seas become sea.
function repair(grid, size, maxIsland) {
  const isLand = (v) => v !== SEA;
  const isSea = (v) => v === SEA;

  for (let iter = 0; iter < 120; iter++) {
    const bad = blocks(grid, size, isSea);
    if (bad.length) {
      const nextId = Math.max(...grid) + 1;
      const candidates = [];
      for (const b of bad) {
        for (const cell of b) {
          if (grid[cell] !== SEA) continue;
          const ids = new Set(neighbors(cell, size).filter((n) => grid[n] !== SEA).map((n) => grid[n]));
          if (ids.size > 1) continue; // would join two islands into one
          if (ids.size === 1) {
            const id = [...ids][0];
            let count = 0;
            for (let i = 0; i < grid.length; i++) if (grid[i] === id) count++;
            if (count >= maxIsland) continue;
          }
          candidates.push(cell);
        }
      }
      if (!candidates.length) return false;
      const cell = pick(candidates);
      const ids = new Set(neighbors(cell, size).filter((n) => grid[n] !== SEA).map((n) => grid[n]));
      grid[cell] = ids.size ? [...ids][0] : nextId;
      continue;
    }
    const seas = components(grid, size, isSea);
    if (seas.length <= 1) return true;
    const compOf = new Map();
    seas.forEach((comp, idx) => comp.forEach((c) => compOf.set(c, idx)));
    const bridges = [];
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === SEA) continue;
      const touching = new Set(neighbors(i, size).map((n) => compOf.get(n)).filter((v) => v !== undefined));
      if (touching.size >= 2 && keepsIslandWhole(grid, size, i)) bridges.push(i);
    }
    if (!bridges.length) return false;
    grid[pick(bridges)] = SEA;
  }
  return false;
}

// Build a valid solved grid: grow random islands, the rest is sea, then repair.
function generate(size, maxIsland) {
  const total = size * size;
  for (let attempt = 0; attempt < 400; attempt++) {
    const grid = new Array(total).fill(SEA);
    let landCount = 0;
    let islandId = 0;

    while (landCount < total * 0.6 && islandId < 12) {
      const free = [];
      // Never seed next to another island: touching islands would merge.
      for (let i = 0; i < total; i++) if (grid[i] === SEA && neighbors(i, size).every((n) => grid[n] === SEA)) free.push(i);
      if (!free.length) break;
      const seed = pick(free);
      const target = randInt(1, maxIsland);
      const id = islandId;
      islandId++;
      const cells = [seed];
      grid[seed] = id;
      while (cells.length < target) {
        const frontier = [];
        for (const c of cells) {
          for (const n of neighbors(c, size)) {
            if (grid[n] !== SEA) continue;
            if (!neighbors(n, size).every((x) => grid[x] === SEA || grid[x] === id)) continue;
            frontier.push(n);
          }
        }
        if (!frontier.length) break;
        const n = pick(frontier);
        grid[n] = id;
        cells.push(n);
      }
      landCount += cells.length;
    }

    if (!repair(grid, size, maxIsland)) continue;
    const islands = components(grid, size, (v) => v !== SEA);
    const seas = components(grid, size, (v) => v === SEA);
    // Every land component must be exactly one island (repair may have split one).
    const whole = islands.every((comp) => comp.every((i) => grid[i] === grid[comp[0]]));
    if (whole && islands.length >= 2 && seas.length === 1 && seas[0].length >= 4) return grid;
  }
  return fallbackGrid(size);
}

// Guaranteed-valid layout for the supported sizes (maxIsland >= 4): 2x2
// islands separated by one-cell sea rows/columns. Sea stays connected and
// no 2x2 block is all sea.
function fallbackGrid(size) {
  const grid = new Array(size * size).fill(SEA);
  let id = 0;
  for (let r0 = 0; r0 < size; r0 += 3) {
    for (let c0 = 0; c0 < size; c0 += 3) {
      for (let r = r0; r < Math.min(r0 + 2, size); r++) {
        for (let c = c0; c < Math.min(c0 + 2, size); c++) grid[r * size + c] = id;
      }
      id++;
    }
  }
  return grid;
}

function buildBoard(size) {
  const wrap = $('#board');
  wrap.innerHTML = '';
  wrap.style.setProperty('--cols', size);
  for (let i = 0; i < size * size; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cell';
    btn.setAttribute('aria-label', 'Cell ' + (i + 1));
    btn.addEventListener('click', () => toggleCell(i));
    wrap.appendChild(btn);
  }
}

function paint() {
  const { clues, cells } = state;
  const btns = $$('#board .cell');
  for (let i = 0; i < cells.length; i++) {
    const btn = btns[i];
    btn.classList.toggle('sea', cells[i] === SEA);
    btn.classList.toggle('land', cells[i] === LAND);
    btn.textContent = clues[i] !== null ? String(clues[i]) : '';
  }
}

// Evaluate the player's board against all four rules.
function evaluate() {
  const { size, cells, clues } = state;
  const landComps = components(cells, size, (v) => v === LAND);
  const seaComps = components(cells, size, (v) => v === SEA);

  const btns = $$('#board .cell');
  let islandsOk = 0;
  for (const comp of landComps) {
    const nums = comp.filter((i) => clues[i] !== null);
    const ok = nums.length === 1 && comp.length === clues[nums[0]];
    if (ok) islandsOk++;
    comp.forEach((i) => btns[i].classList.toggle('ok', ok));
  }
  const cluesOk = clues.every((v, i) => v === null || cells[i] === LAND);
  const seaOk = seaComps.length === 1 && seaComps[0].length > 0;
  const noBad2x2 = blocks(cells, size, (v) => v === SEA).length === 0;

  $('#islands-ok').textContent = islandsOk;
  $('#clue-total').textContent = clues.filter((v) => v !== null).length;
  $('#sea-count').textContent = cells.filter((v) => v === SEA).length;

  return cluesOk && landComps.every((comp) => {
    const nums = comp.filter((i) => clues[i] !== null);
    return nums.length === 1 && comp.length === clues[nums[0]];
  }) && seaOk && noBad2x2;
}

function stopTimer() {
  if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
}

function startTimer() {
  stopTimer();
  timerHandle = setInterval(() => {
    if (!state.won) $('#timer').textContent = fmtTime(Date.now() - state.startedAt);
  }, 1000);
}

function toggleCell(i) {
  if (!state || state.won) return;
  if (state.cells[i] === UNKNOWN) state.cells[i] = SEA;
  else if (state.cells[i] === SEA) state.cells[i] = LAND;
  else state.cells[i] = UNKNOWN;
  paint();
  if (evaluate()) win();
}

function win() {
  state.won = true;
  stopTimer();
  const elapsed = Date.now() - state.startedAt;
  const isRecord = best === null || elapsed < best;
  if (isRecord) {
    best = elapsed;
    localStorage.setItem(BEST_KEY, String(best));
  }
  $('#best').textContent = best === null ? '—' : fmtTime(best);
  $('#board').classList.add('won');
  burstConfetti();
  const text = isRecord
    ? `Every island is the right size and the sea is one connected ocean in ${fmtTime(elapsed)} — a new record!`
    : `Solved in ${fmtTime(elapsed)}. Your best is still ${fmtTime(best)}.`;
  showModal('🎉 You Win!', text, 'Play Again', () => init(difficulty));
}

function init(diff) {
  difficulty = diff;
  stopTimer();
  hideModal();
  $('#board').classList.remove('won');

  const cfg = CONFIG[diff];
  const solved = generate(cfg.size, cfg.maxIsland);
  if (!solved) { showModal('😅 Oops!', 'Could not make a puzzle this time — tap Play Again.', 'Try Again', () => init(diff)); return; }

  const clues = new Array(cfg.size * cfg.size).fill(null);
  for (const comp of components(solved, cfg.size, (v) => v !== SEA)) {
    clues[comp[0]] = comp.length;
  }

  state = {
    size: cfg.size,
    grid: solved,
    clues,
    cells: new Array(cfg.size * cfg.size).fill(UNKNOWN),
    startedAt: Date.now(),
    won: false
  };

  buildBoard(cfg.size);
  paint();
  $('#timer').textContent = '0:00';
  $('#best').textContent = best === null ? '—' : fmtTime(best);
  evaluate();
  startTimer();
}

initGameFrame({
  title: 'Nurikabe',
  emoji: '🏝️',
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
