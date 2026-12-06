'use strict';

const BEST_KEY = 'best-shikaku';

// Difficulty really changes the puzzle: bigger grids need bigger rectangles.
const DIFFS = {
  easy: { size: 5, maxSize: 6 },
  medium: { size: 7, maxSize: 9 },
  hard: { size: 9, maxSize: 12 }
};

const PALETTE = [
  'var(--mint-light)', 'var(--sky-light)', 'var(--cream-light)',
  'var(--coral-light)', 'var(--lavender-light)', 'var(--pink-light)'
];

let state = null;
let tickTimer = null;
const timeouts = new Set();

function later(ms, fn) {
  const id = setTimeout(() => { timeouts.delete(id); fn(); }, ms);
  timeouts.add(id);
}

function clearAllTimers() {
  clearTimeout(tickTimer);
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

function rectCells(start, w, h, size) {
  const row = Math.floor(start / size);
  const col = start % size;
  const out = [];
  for (let r = row; r < row + h; r++) {
    for (let c = col; c < col + w; c++) out.push(r * size + c);
  }
  return out;
}

// Build a random rectangle partition, then show only the numbers.
// Numbers sit on a corner of their rectangle so the tap-number-then-corner
// gesture can always reach the intended solution.
function generatePartition(size, maxSize) {
  const cells = size * size;
  const owner = new Array(cells).fill(-1);
  const rects = [];
  let nodes = 0;

  function fill() {
    if (nodes++ > 20000) return false;
    let idx = -1;
    for (let i = 0; i < cells; i++) {
      if (owner[i] === -1) { idx = i; break; }
    }
    if (idx === -1) return true;
    const row = Math.floor(idx / size);
    const col = idx % size;
    const dims = [];
    for (let w = 1; w <= size - col; w++) {
      for (let h = 1; h <= size - row; h++) {
        const area = w * h;
        if (area < 2 || area > maxSize) continue;
        dims.push([w, h]);
      }
    }
    for (const [w, h] of shuffle(dims)) {
      const group = rectCells(idx, w, h, size);
      if (group.some((c) => owner[c] !== -1)) continue; // a strip may reach past earlier rectangles
      group.forEach((c) => { owner[c] = rects.length; });
      rects.push({ cells: group, number: w * h });
      if (fill()) return true;
      group.forEach((c) => { owner[c] = -1; });
      rects.pop();
    }
    return false;
  }

  if (fill()) return rects;

  // Fallback: row-by-row strips, always covers the grid.
  const rects2 = [];
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      const remain = size - c;
      const w = remain === 1 ? 1 : Math.min(maxSize, remain);
      const group = [];
      for (let cc = c; cc < c + w; cc++) group.push(r * size + cc);
      rects2.push({ cells: group, number: w });
      c += w;
    }
  }
  return rects2;
}

function cornerOf(rect, size) {
  const rows = rect.cells.map((i) => Math.floor(i / size));
  const cols = rect.cells.map((i) => i % size);
  const r0 = Math.min(...rows), r1 = Math.max(...rows);
  const c0 = Math.min(...cols), c1 = Math.max(...cols);
  return pick([r0 * size + c0, r0 * size + c1, r1 * size + c0, r1 * size + c1]);
}

function buildBoard() {
  const wrap = $('#board');
  wrap.innerHTML = '';
  wrap.style.gridTemplateColumns = 'repeat(' + state.size + ', 1fr)';
  for (let i = 0; i < state.size * state.size; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shikaku-cell';
    btn.dataset.index = String(i);
    const n = state.numbers[i];
    if (n > 0) {
      btn.classList.add('num');
      btn.textContent = String(n);
      btn.setAttribute('aria-label', 'Number ' + n);
    } else {
      btn.setAttribute('aria-label', 'Square ' + (i + 1));
    }
    btn.addEventListener('click', () => pressCell(i));
    wrap.appendChild(btn);
  }
}

function paint() {
  const { size, numbers, rects, owner, selected } = state;
  const buttons = $$('#board .shikaku-cell');
  buttons.forEach((btn, i) => {
    btn.classList.remove('selected', 'covered', 'edge-t', 'edge-r', 'edge-b', 'edge-l');
    btn.style.background = '';
    if (selected === i) btn.classList.add('selected');
    const rid = owner[i];
    if (rid < 0) return;
    const rect = rects[rid];
    btn.classList.add('covered');
    btn.style.background = PALETTE[rid % PALETTE.length];
    const rows = rect.cells.map((c) => Math.floor(c / size));
    const cols = rect.cells.map((c) => c % size);
    const r0 = Math.min(...rows), r1 = Math.max(...rows);
    const c0 = Math.min(...cols), c1 = Math.max(...cols);
    const r = Math.floor(i / size), c = i % size;
    if (r === r0) btn.classList.add('edge-t');
    if (r === r1) btn.classList.add('edge-b');
    if (c === c0) btn.classList.add('edge-l');
    if (c === c1) btn.classList.add('edge-r');
    if (numbers[i] > 0) return; // keep the number visible
  });
}

function updateStats() {
  const total = state.numbers.filter((n) => n > 0).length;
  $('#time').textContent = fmt(state.elapsed);
  const best = readBest();
  $('#best').textContent = best === null ? '—' : fmt(best);
  $('#solved').textContent = state.rects.length;
  $('#total').textContent = total;
}

function scheduleTick() {
  clearTimeout(tickTimer);
  if (!state || state.over) return;
  tickTimer = setTimeout(() => {
    state.elapsed += 0.1;
    $('#time').textContent = fmt(state.elapsed);
    scheduleTick();
  }, 100);
}

function flashBad(index) {
  const btn = $$('#board .shikaku-cell')[index];
  btn.classList.add('bad');
  later(350, () => btn.classList.remove('bad'));
}

function removeRect(rid) {
  state.rects[rid].cells.forEach((c) => { state.owner[c] = -1; });
  state.rects.splice(rid, 1);
  // Owner ids shift after splice; rebuild the owner map to keep it simple.
  state.rects.forEach((rect, id) => rect.cells.forEach((c) => { state.owner[c] = id; }));
}

function tryDraw(from, to) {
  const size = state.size;
  const need = state.numbers[from];
  const r0 = Math.min(Math.floor(from / size), Math.floor(to / size));
  const r1 = Math.max(Math.floor(from / size), Math.floor(to / size));
  const c0 = Math.min(from % size, to % size);
  const c1 = Math.max(from % size, to % size);
  const group = [];
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) group.push(r * size + c);

  if (group.length !== need || group.some((c) => state.owner[c] >= 0)) {
    flashBad(to);
    flashBad(from);
    return;
  }

  const rid = state.rects.length;
  state.rects.push({ cells: group, number: need });
  group.forEach((c) => { state.owner[c] = rid; });
  state.selected = -1;
  if (!state.started) {
    state.started = true;
    state.elapsed = 0;
    scheduleTick();
  }

  const btn = $$('#board .shikaku-cell')[to];
  btn.classList.add('pop');
  later(320, () => btn.classList.remove('pop'));

  paint();
  updateStats();
  if (state.owner.every((o) => o >= 0)) win();
}

function pressCell(index) {
  if (!state || state.over) return;
  const buttons = $$('#board .shikaku-cell');
  const btn = buttons[index];
  btn.classList.add('pop');
  later(320, () => btn.classList.remove('pop'));

  if (state.numbers[index] > 0) {
    if (state.selected === index) {
      state.selected = -1;
    } else if (state.owner[index] >= 0) {
      removeRect(state.owner[index]); // tap a drawn number to erase it
    } else {
      state.selected = index;
    }
    paint();
    updateStats();
    return;
  }

  const rid = state.owner[index];
  if (rid >= 0) {
    removeRect(rid); // tap inside a rectangle to erase it
    paint();
    updateStats();
    return;
  }

  if (state.selected >= 0) tryDraw(state.selected, index);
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
    ? 'Every rectangle matches its number in ' + fmt(state.elapsed) + ' — a new record!'
    : 'Every rectangle matches its number in ' + fmt(state.elapsed) + '. Your best is still ' + fmt(previous) + '.';

  showModal('🎉 You Win!', text, 'Play Again', () => init(state.diff));
}

function init(diff) {
  clearAllTimers();

  const cfg = DIFFS[diff] || DIFFS.easy;
  const cells = cfg.size * cfg.size;
  const partition = generatePartition(cfg.size, cfg.maxSize);

  state = {
    diff,
    size: cfg.size,
    numbers: new Array(cells).fill(0),
    rects: [],
    owner: new Array(cells).fill(-1),
    selected: -1,
    elapsed: 0,
    started: false,
    over: false
  };

  partition.forEach((rect) => {
    state.numbers[cornerOf(rect, cfg.size)] = rect.number;
  });

  hideModal();
  $('#board').classList.remove('won');
  buildBoard();
  paint();
  updateStats();
}

initGameFrame({
  title: 'Shikaku',
  emoji: '🧩',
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
