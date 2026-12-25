'use strict';

const BEST_KEY = 'best-kakuro';

// Difficulty really changes the puzzle: bigger grids, longer runs, more clues.
// Hard also starts with a few digits already filled in.
const DIFFS = {
  easy:   { size: 6, blackProb: 0.45, minWhite: 12, maxRun: 4, given: 0 },
  medium: { size: 7, blackProb: 0.40, minWhite: 18, maxRun: 6, given: 0 },
  hard:   { size: 8, blackProb: 0.35, minWhite: 24, maxRun: 8, given: 4 }
};

let state = null;
let tickTimer = null;

function clearAllTimers() {
  clearTimeout(tickTimer);
  tickTimer = null;
}

function readBest() {
  const n = parseFloat(localStorage.getItem(BEST_KEY));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function fmt(sec) { return sec.toFixed(1) + 's'; }

// ---------- Generation ----------

// Maximal white runs of length >= 2 in both directions. Row 0 and column 0
// are always clue cells, so every run has a black cell holding its clue.
function findRuns(cells, size) {
  const runs = [];
  const runOfA = new Array(size * size).fill(-1);
  const runOfD = new Array(size * size).fill(-1);
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (cells[r * size + c] !== 'white') { c++; continue; }
      let end = c;
      while (end < size && cells[r * size + end] === 'white') end++;
      if (end - c >= 2) {
        const list = [];
        for (let k = c; k < end; k++) {
          list.push(r * size + k);
          runOfA[r * size + k] = runs.length;
        }
        runs.push({ dir: 'across', cells: list, clue: 0 });
      }
      c = end;
    }
  }
  for (let c = 0; c < size; c++) {
    let r = 0;
    while (r < size) {
      if (cells[r * size + c] !== 'white') { r++; continue; }
      let end = r;
      while (end < size && cells[end * size + c] === 'white') end++;
      if (end - r >= 2) {
        const list = [];
        for (let k = r; k < end; k++) {
          list.push(k * size + c);
          runOfD[k * size + c] = runs.length;
        }
        runs.push({ dir: 'down', cells: list, clue: 0 });
      }
      r = end;
    }
  }
  return { runs, runOfA, runOfD };
}

// Pick a random shape, then repair it: every white cell must sit in both an
// across-run and a down-run, and no run may be longer than maxRun.
function generateShape(size, cfg) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const cells = new Array(size * size).fill('white');
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (r === 0 || c === 0) cells[r * size + c] = 'black';
        else if (Math.random() < cfg.blackProb) cells[r * size + c] = 'black';
      }
    }
    let changed = true;
    while (changed) {
      changed = false;
      const { runs, runOfA, runOfD } = findRuns(cells, size);
      for (let i = 0; i < size * size; i++) {
        if (cells[i] !== 'white') continue;
        const a = runs[runOfA[i]];
        const d = runs[runOfD[i]];
        if (!a || !d || a.cells.length > cfg.maxRun || d.cells.length > cfg.maxRun) {
          cells[i] = 'black';
          changed = true;
        }
      }
    }
    if (cells.filter((v) => v === 'white').length >= cfg.minWhite) return cells;
  }
  return null;
}

// Fill the grid with digits first (no repeats inside a run), so the clues we
// derive from it are guaranteed solvable.
function assignDigits(cells, size, cfg) {
  const { runs, runOfA, runOfD } = findRuns(cells, size);
  const white = [];
  for (let i = 0; i < size * size; i++) if (cells[i] === 'white') white.push(i);
  // Longest runs first makes the backtracking fast.
  white.sort((a, b) => {
    const la = Math.max(runs[runOfA[a]].cells.length, runs[runOfD[a]].cells.length);
    const lb = Math.max(runs[runOfA[b]].cells.length, runs[runOfD[b]].cells.length);
    return lb - la;
  });

  const digits = new Array(size * size).fill(0);
  const bt = (pos) => {
    if (pos === white.length) return true;
    const i = white[pos];
    const used = new Set();
    runs[runOfA[i]].cells.forEach((c) => { if (digits[c]) used.add(digits[c]); });
    runs[runOfD[i]].cells.forEach((c) => { if (digits[c]) used.add(digits[c]); });
    for (const d of shuffle(Array.from({ length: 9 }, (_, k) => k + 1))) {
      if (used.has(d)) continue;
      digits[i] = d;
      if (bt(pos + 1)) return true;
      digits[i] = 0;
    }
    return false;
  };
  return bt(0) ? digits : null;
}

// Build a full puzzle: shape, solution digits, then clues derived from them.
function generatePuzzle(cfg) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const cells = generateShape(cfg.size, cfg);
    if (!cells) continue;
    const solution = assignDigits(cells, cfg.size, cfg);
    if (!solution) continue;

    const { runs, runOfA, runOfD } = findRuns(cells, cfg.size);
    runs.forEach((run) => {
      run.clue = run.cells.reduce((s, i) => s + solution[i], 0);
    });

    // Which black cell shows which clue.
    const clueOf = new Array(cfg.size * cfg.size).fill(null);
    runs.forEach((run, idx) => {
      const first = run.cells[0];
      const holder = run.dir === 'across' ? first - 1 : first - cfg.size;
      if (!clueOf[holder]) clueOf[holder] = {};
      clueOf[holder][run.dir] = idx;
    });

    return { cells, solution, runs, runOfA, runOfD, clueOf };
  }
  return null;
}

// ---------- Board ----------

function buildBoard() {
  const wrap = $('#board');
  wrap.innerHTML = '';
  wrap.style.gridTemplateColumns = 'repeat(' + state.size + ', 1fr)';
  for (let i = 0; i < state.size * state.size; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kak-cell';
    btn.dataset.index = String(i);
    btn.addEventListener('click', () => selectCell(i));
    wrap.appendChild(btn);
  }
}

function buildNumpad() {
  const pad = $('#numpad');
  pad.innerHTML = '';
  for (let d = 1; d <= 9; d++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pad-btn';
    btn.textContent = String(d);
    btn.addEventListener('click', () => setDigit(state.selected, d));
    pad.appendChild(btn);
  }
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'pad-btn pad-clear';
  clear.textContent = '⌫';
  clear.addEventListener('click', () => setDigit(state.selected, 0));
  pad.appendChild(clear);
}

function runSatisfied(run) {
  const seen = new Set();
  for (const i of run.cells) {
    const d = state.player[i];
    if (!d) return false;
    if (seen.has(d)) return false;
    seen.add(d);
  }
  return run.cells.reduce((s, i) => s + state.player[i], 0) === run.clue;
}

function paint() {
  const { size, cells, runs, runOfA, runOfD, clueOf, player, given } = state;
  $$('#board .kak-cell').forEach((btn, i) => {
    btn.className = 'kak-cell ' + (cells[i] === 'black' ? 'black' : 'white');
    if (cells[i] === 'black') {
      const clues = clueOf[i] || {};
      btn.innerHTML = '';
      if (clues.across !== undefined && clues.down !== undefined) btn.classList.add('both-clues');
      ['across', 'down'].forEach((dir) => {
        if (clues[dir] === undefined) return;
        const span = document.createElement('span');
        span.className = 'clue clue-' + dir;
        span.textContent = String(runs[clues[dir]].clue);
        btn.appendChild(span);
      });
      return;
    }
    btn.textContent = player[i] ? String(player[i]) : '';
    if (given[i]) btn.classList.add('given');
    if (i === state.selected) btn.classList.add('selected');
    const inRuns = [runs[runOfA[i]], runs[runOfD[i]]].filter(Boolean);
    if (inRuns.some((r) => r.cells.includes(i))) {
      btn.classList.add('in-run');
      if (inRuns.some(runSatisfied)) btn.classList.add('happy-run');
    }
    if (player[i]) {
      const dup = inRuns.some((r) => r.cells.filter((c) => player[c] === player[i]).length > 1);
      if (dup) btn.classList.add('bad');
    }
  });
}

function runLine(run) {
  const sum = run.cells.reduce((s, i) => s + state.player[i], 0);
  const ok = runSatisfied(run);
  return '<div class="run-line' + (ok ? ' ok' : '') + '">'
    + '<span class="run-name">' + (run.dir === 'across' ? '➡️ Across' : '⬇️ Down') + '</span>'
    + '<span>current ' + sum + ' → clue ' + run.clue + '</span>'
    + (ok ? '<span class="run-check">✓ done!</span>' : '')
    + '</div>';
}

function showRunInfo() {
  const info = $('#run-info');
  const i = state.selected;
  if (i === -1 || state.cells[i] === 'black') {
    info.innerHTML = 'Tap a white cell, then press a number key or a number pad button.';
    return;
  }
  const lines = [state.runOfA[i], state.runOfD[i]]
    .filter((r) => r !== -1)
    .map((r) => runLine(state.runs[r]));
  info.innerHTML = lines.join('');
}

function updateStats() {
  $('#time').textContent = fmt(state.elapsed);
  const best = readBest();
  $('#best').textContent = best === null ? '—' : fmt(best);
  const done = state.runs.filter(runSatisfied).length;
  $('#clues-done').textContent = done + ' / ' + state.runs.length;
}

// ---------- Play ----------

function selectCell(i) {
  if (!state || state.over || state.cells[i] === 'black') return;
  state.selected = i;
  paint();
  showRunInfo();
}

function setDigit(i, d) {
  if (!state || state.over) return;
  if (i === -1 || state.cells[i] === 'black' || state.given[i]) return;
  state.player[i] = d;
  if (!state.started) {
    state.started = true;
    state.elapsed = 0;
    scheduleTick();
  }
  paint();
  showRunInfo();
  updateStats();
  if (checkWin()) win();
}

function checkWin() {
  return state.runs.every(runSatisfied);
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

function win() {
  state.over = true;
  clearAllTimers();

  const previous = readBest();
  const isRecord = previous === null || state.elapsed < previous;
  if (isRecord) localStorage.setItem(BEST_KEY, String(state.elapsed));

  $('#board').classList.add('won');
  burstConfetti();

  const text = isRecord
    ? 'Every clue adds up in ' + fmt(state.elapsed) + ' — a new record!'
    : 'Every clue adds up in ' + fmt(state.elapsed) + '. Your best is still ' + fmt(previous) + '.';

  showModal('🎉 You Win!', text, 'Play Again', () => init(state.diff));
}

document.addEventListener('keydown', (e) => {
  if (!state || state.over) return;
  if (e.key >= '1' && e.key <= '9') setDigit(state.selected, parseInt(e.key, 10));
  else if (e.key === '0' || e.key === 'Backspace' || e.key === 'Delete') setDigit(state.selected, 0);
});

// ---------- Init ----------

function init(diff) {
  clearAllTimers();

  const cfg = DIFFS[diff] || DIFFS.easy;
  const puzzle = generatePuzzle(cfg);
  if (!puzzle) {
    showModal('😅 Oops!', 'Could not build a puzzle — press Restart to try again.', 'Try Again', () => init(diff));
    return;
  }

  const total = puzzle.cells.length;
  const given = new Array(total).fill(0);
  if (cfg.given > 0) {
    const white = [];
    for (let i = 0; i < total; i++) if (puzzle.cells[i] === 'white') white.push(i);
    shuffle(white).slice(0, cfg.given).forEach((i) => { given[i] = puzzle.solution[i]; });
  }

  state = {
    diff,
    size: cfg.size,
    cells: puzzle.cells,
    solution: puzzle.solution,
    runs: puzzle.runs,
    runOfA: puzzle.runOfA,
    runOfD: puzzle.runOfD,
    clueOf: puzzle.clueOf,
    given,
    player: given.slice(),
    selected: -1,
    elapsed: 0,
    started: false,
    over: false
  };

  hideModal();
  $('#board').classList.remove('won');
  buildBoard();
  paint();
  showRunInfo();
  updateStats();
}

initGameFrame({
  title: 'Kakuro',
  emoji: '🧮',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state.diff)
});

buildNumpad();
init('easy');
