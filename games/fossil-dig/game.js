'use strict';

const BEST_KEY = 'best-fossil-dig';

// Budgets are Math.round(cells * budgetMult) — see notes: these are tight enough
// that careless brushing can run out (max spend is cells + fossil cells).
const DIFFS = {
  easy: { size: 6, fossils: 2, budgetMult: 1.15, shapes: ['straight3', 'corner3'] },
  medium: { size: 7, fossils: 3, budgetMult: 1.13, shapes: ['straight3', 'straight4', 'corner3', 'elbow4', 'tee4'] },
  hard: { size: 9, fossils: 5, budgetMult: 1.11, shapes: ['straight3', 'straight4', 'elbow4', 'tee4'] }
};

// Fossil shapes as [x, y] cell offsets. Every shape is rotated when placed.
const SHAPES = {
  straight3: [[0, 0], [1, 0], [2, 0]],
  straight4: [[0, 0], [1, 0], [2, 0], [3, 0]],
  corner3: [[0, 0], [1, 0], [1, 1]],
  elbow4: [[0, 0], [1, 0], [2, 0], [2, 1]],
  tee4: [[0, 0], [1, 0], [2, 0], [1, 1]]
};

let state = null;
let timers = [];
let best = readBest();

function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) {
    return null;
  }
}

function later(fn, ms) {
  const id = setTimeout(fn, ms);
  timers.push(id);
  return id;
}

function clearTimers() {
  timers.forEach((id) => clearTimeout(id));
  timers = [];
}

// Rotate a shape clockwise `turns` times and normalise it to the top-left corner.
function rotate(cells, turns) {
  let out = cells.map(([x, y]) => [x, y]);
  for (let t = 0; t < turns; t++) out = out.map(([x, y]) => [-y, x]);
  const minX = Math.min(...out.map((c) => c[0]));
  const minY = Math.min(...out.map((c) => c[1]));
  return out.map(([x, y]) => [x - minX, y - minY]);
}

// Every distinct position + rotation for one shape on a size x size grid.
function placements(shape, size) {
  const list = [];
  const seen = {};
  for (let turns = 0; turns < 4; turns++) {
    const cells = rotate(SHAPES[shape], turns);
    const w = Math.max(...cells.map((c) => c[0])) + 1;
    const h = Math.max(...cells.map((c) => c[1])) + 1;
    for (let y = 0; y <= size - h; y++) {
      for (let x = 0; x <= size - w; x++) {
        const idx = cells.map(([cx, cy]) => (y + cy) * size + x + cx);
        const key = idx.join(',');
        if (!seen[key]) {
          seen[key] = true;
          list.push(idx);
        }
      }
    }
  }
  return list;
}

// Scatter the fossils on free cells; if one cannot fit, restart the whole layout.
function placeFossils(cfg) {
  const total = cfg.size * cfg.size;
  for (let attempt = 0; attempt < 400; attempt++) {
    const owner = new Array(total).fill(-1);
    const fossils = [];
    let ok = true;
    for (let f = 0; f < cfg.fossils; f++) {
      const shape = pick(cfg.shapes);
      const free = placements(shape, cfg.size).filter((p) => p.every((i) => owner[i] === -1));
      if (!free.length) {
        ok = false;
        break;
      }
      const cells = pick(free);
      cells.forEach((i) => { owner[i] = f; });
      fossils.push({ shape, cells, dug: 0, complete: false });
    }
    if (ok) return { owner, fossils };
  }
  // Practically unreachable on boards this small: lay matching bones in rows.
  const owner = new Array(total).fill(-1);
  const fossils = [];
  for (let f = 0; f < cfg.fossils; f++) {
    const cells = [f * 3, f * 3 + 1, f * 3 + 2];
    cells.forEach((i) => { owner[i] = f; });
    fossils.push({ shape: 'straight3', cells, dug: 0, complete: false });
  }
  return { owner, fossils };
}

function buildBoard() {
  const board = $('#board');
  board.innerHTML = '';
  board.style.setProperty('--cols', String(state.size));
  const label = `Fossil Dig sand grid, ${state.size} rows by ${state.size} columns`;
  board.setAttribute('aria-label', label);
  for (let i = 0; i < state.total; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fossil-cell covered';
    btn.dataset.index = String(i);
    btn.addEventListener('click', () => brush(i));
    board.appendChild(btn);
  }
  paint();
}

function cellLabel(i) {
  const row = Math.floor(i / state.size) + 1;
  const col = (i % state.size) + 1;
  const place = `Row ${row}, column ${col}`;
  if (state.excavated[i]) return `${place}: fossil completely dug out`;
  if (!state.revealed[i]) return `${place}: sandy square, tap to brush it`;
  if (state.owner[i] >= 0) return `${place}: fossil fragment, tap again to dig it out`;
  return `${place}: just sand`;
}

function paint() {
  $$('#board .fossil-cell').forEach((el, i) => {
    const bone = state.owner[i] >= 0;
    const seen = state.revealed[i];
    el.classList.toggle('covered', !seen);
    el.classList.toggle('sand', seen && !bone);
    el.classList.toggle('fragment', seen && bone && !state.excavated[i]);
    el.classList.toggle('excavated', state.excavated[i]);
    el.textContent = seen && bone ? '🦴' : '';
    el.setAttribute('aria-label', cellLabel(i));
  });
}

function updateHud() {
  $('#found').textContent = String(state.found);
  $('#total').textContent = String(state.fossils.length);
  const digs = $('#digs');
  digs.textContent = String(Math.max(0, state.digsLeft));
  digs.classList.toggle('low', state.digsLeft > 0 && state.digsLeft <= 6);
  $('#best').textContent = best === null ? '—' : String(best);
}

function pop(el) {
  if (!el) return;
  el.classList.remove('pop');
  void el.offsetWidth; // restart the little bounce animation
  el.classList.add('pop');
  later(() => el.classList.remove('pop'), 420);
}

function brush(index) {
  if (!state || state.over) return;
  if (index < 0 || index >= state.total) return;
  const bone = state.owner[index] >= 0;
  // Only covered sand and unexcavated fragments cost a dig; everything else is free.
  if (state.revealed[index] && (!bone || state.excavated[index])) return;

  const wasFragment = state.revealed[index];
  state.revealed[index] = true;
  state.digsLeft--;
  const el = $$('#board .fossil-cell')[index];

  if (bone && wasFragment) {
    // Second tap on a fossil cell: fully excavated.
    state.excavated[index] = true;
    const fossil = state.fossils[state.owner[index]];
    fossil.dug++;
    if (fossil.dug === fossil.cells.length) {
      fossil.complete = true;
      state.found++;
    }
  }
  if (bone) pop(el);

  paint();
  updateHud();

  if (state.found === state.fossils.length) {
    win();
  } else if (state.digsLeft <= 0) {
    lose();
  }
}

function win() {
  state.over = true;
  const score = state.digsLeft; // score = unspent dig budget
  let record = false;
  if (score > 0 && (best === null || score > best)) {
    best = score;
    record = true;
    try {
      localStorage.setItem(BEST_KEY, String(best));
    } catch (err) { /* storage unavailable — the game still works */ }
  }
  updateHud();
  burstConfetti();

  const saved = score === 0
    ? 'You uncovered every fossil on your very last dig!'
    : `You uncovered all ${state.fossils.length} fossils and still had ${score} dig${score === 1 ? '' : 's'} to spare!`;
  let text = saved;
  if (record) text += ' That is your best score yet!';
  else if (best !== null) text += ` Your best is ${best} digs to spare.`;
  showModal('🎉 Great Digging!', text, 'Dig Again', () => init(state.diff));
}

function lose() {
  state.over = true;
  const left = state.fossils.length - state.found;
  const still = left === 1 ? 'One more fossil is peeking out' : `${left} more fossils are peeking out`;
  const text = `You brushed off ${state.found} of ${state.fossils.length} fossils before your digs ran out. ${still} — grab a fresh brush and try again!`;
  showModal('⛏️ Out of Digs!', text, 'Try Again', () => init(state.diff));
}

function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const cells = cfg.size * cfg.size;
  const budget = Math.round(cells * cfg.budgetMult);
  const layout = placeFossils(cfg);
  best = readBest();
  state = {
    diff: key,
    size: cfg.size,
    total: cells,
    budget,
    digsLeft: budget,
    owner: layout.owner,
    fossils: layout.fossils,
    revealed: new Array(cells).fill(false),
    excavated: new Array(cells).fill(false),
    found: 0,
    over: false
  };
  hideModal();
  buildBoard();
  updateHud();
}

initGameFrame({
  title: 'Fossil Dig',
  emoji: '🦴',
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
