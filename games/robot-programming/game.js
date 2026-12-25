'use strict';

let state = null;

/* Robo Steps — program a short path for 🤖, press Run, and reach ⭐.
   Levels come from a real path, re-checked by the solver inside the slot budget. */
const BEST_KEY = 'best-robot-programming';
const LEVELS = 5;
const STEP_MS = 280;
const DIRS = ['up', 'down', 'left', 'right'];
const DELTA = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };
const ARROW = { up: '↑', down: '↓', left: '←', right: '→' };
const DIR_WORD = { up: 'up', down: 'down', left: 'left', right: 'right' };

// slots = buffer length; runs/maxRun = hidden path per level; maxRepeat 3 = REPEAT on hard.
const DIFFS = {
  easy: { name: 'Easy', size: 5, slots: 8, maxRepeat: 1, runs: [3, 4, 5, 6, 7], maxRun: [1, 1, 1, 1, 1], wallBase: 0.06, wallStep: 0.012, holeBase: 0.02, holeStep: 0.008 },
  medium: { name: 'Medium', size: 6, slots: 7, maxRepeat: 1, runs: [4, 5, 6, 7, 7], maxRun: [1, 1, 1, 1, 1], wallBase: 0.08, wallStep: 0.015, holeBase: 0.035, holeStep: 0.01 },
  hard: { name: 'Hard', size: 7, slots: 5, maxRepeat: 3, runs: [2, 3, 4, 4, 5], maxRun: [2, 2, 3, 3, 3], wallBase: 0.10, wallStep: 0.015, holeBase: 0.05, holeStep: 0.012 }
};

// ---------- ONE tracked timer helper: clearTimers() bumps the generation ----------
const clock = { gen: 0, handles: new Map() };

function clearTimers() {
  clock.gen++;
  clock.handles.forEach((kind, id) => { if (kind === 'i') clearInterval(id); else clearTimeout(id); });
  clock.handles.clear();
}

function later(fn, ms) {
  const gen = clock.gen;
  const id = setTimeout(() => {
    clock.handles.delete(id);
    if (gen !== clock.gen || !state) return;
    fn();
  }, ms);
  clock.handles.set(id, 't');
  return id;
}

// ---------- seeded randomness ----------
const makeRng = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const rngInt = (rng, n) => Math.floor(rng() * n);

// ---------- best results: { easy: 14, medium: 16, hard: 12 } total commands ----------
function readBests() {
  try {
    const raw = JSON.parse(localStorage.getItem(BEST_KEY) || '{}'), out = {};
    if (raw && typeof raw === 'object') Object.keys(DIFFS).forEach((key) => {
      if (Number.isFinite(raw[key]) && raw[key] >= 0) out[key] = Math.floor(raw[key]);
    });
    return out;
  } catch (err) { return {}; }
}
function saveBests(map) { try { localStorage.setItem(BEST_KEY, JSON.stringify(map)); } catch (err) { /* storage blocked */ } }
function bestNumber(bests, diff) { const v = bests ? bests[diff] : null; return Number.isFinite(v) && v >= 0 ? v : null; }

// ---------- maze generation, gated by the solver ----------
// Shortest commands to the star: a command moves 1..maxRepeat safe cells; passing ⭐ wins.
function solveLevel(level, maxRepeat) {
  const size = level.size, cells = level.cells, total = size * size;
  const start = level.start.r * size + level.start.c;
  const dist = new Array(total).fill(-1);
  dist[start] = 0;
  const queue = [start];
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi], r = Math.floor(cur / size), c = cur % size;
    for (let d = 0; d < DIRS.length; d++) {
      const [dr, dc] = DELTA[DIRS[d]];
      let nr = r, nc = c;
      for (let k = 1; k <= maxRepeat; k++) {
        nr += dr; nc += dc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
        const next = nr * size + nc, kind = cells[next];
        if (kind === 'wall' || kind === 'hole') break;
        if (kind === 'goal') return dist[cur] + 1;
        if (dist[next] === -1) { dist[next] = dist[cur] + 1; queue.push(next); }
      }
    }
  }
  return 0;
}

// A self-avoiding path from straight pieces (easy/medium: 1 square; hard: 1-3 = one REPEAT).
function walkMaze(rng, size, runs, maxRun) {
  const total = size * size;
  for (let attempt = 0; attempt < 100; attempt++) {
    const start = rngInt(rng, total), visited = {}, path = [start], commands = [];
    visited[start] = true;
    let r = Math.floor(start / size), c = start % size, ok = true;
    for (let k = 0; k < runs; k++) {
      const order = DIRS.slice();
      for (let i = order.length - 1; i > 0; i--) { const j = rngInt(rng, i + 1); [order[i], order[j]] = [order[j], order[i]]; }
      let placed = false;
      for (let d = 0; d < order.length && !placed; d++) {
        const dir = order[d], len = 1 + rngInt(rng, maxRun), [dr, dc] = DELTA[dir];
        let nr = r, nc = c, fits = true;
        const added = [];
        for (let step = 0; step < len; step++) {
          nr += dr; nc += dc;
          const idx = nr * size + nc;
          if (nr < 0 || nr >= size || nc < 0 || nc >= size || visited[idx]) { fits = false; break; }
          added.push(idx);
        }
        if (!fits) continue;
        for (let a = 0; a < added.length; a++) { visited[added[a]] = true; path.push(added[a]); }
        r = nr; c = nc;
        commands.push({ dir: dir, repeat: len });
        placed = true;
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return { start: start, path: path, commands: commands };
  }
  return null;
}

// Last-resort straight corridor, only if path-first generation never fits the budget.
function fallbackLevel(cfg, levelIdx) {
  const size = cfg.size, row = Math.floor(size / 2), len = Math.min(size - 1, Math.max(1, cfg.runs[levelIdx]));
  const cells = new Array(size * size).fill('floor'), start = row * size, commands = [];
  cells[start] = 'start'; cells[start + len] = 'goal';
  for (let i = 0; i < len; i++) commands.push({ dir: 'right', repeat: 1 });
  return { size: size, cells: cells, start: { r: row, c: 0 }, goal: { r: row, c: len }, path: [], commands: commands, sol: len };
}

function generateLevel(rng, cfg, levelIdx) {
  const size = cfg.size, total = size * size, runs = cfg.runs[levelIdx], maxRun = cfg.maxRun[levelIdx];
  const wallRate = Math.min(0.3, cfg.wallBase + cfg.wallStep * levelIdx);
  const holeRate = Math.min(0.2, cfg.holeBase + cfg.holeStep * levelIdx);
  for (let attempt = 0; attempt < 160; attempt++) {
    const walked = walkMaze(rng, size, runs, maxRun);
    if (!walked) continue;
    const onPath = {}, cells = new Array(total);
    for (let i = 0; i < walked.path.length; i++) onPath[walked.path[i]] = true;
    for (let i = 0; i < total; i++) {
      if (onPath[i]) { cells[i] = 'floor'; continue; }
      const roll = rng();
      cells[i] = roll < holeRate ? 'hole' : roll < holeRate + wallRate ? 'wall' : 'floor';
    }
    const startIdx = walked.start, goalIdx = walked.path[walked.path.length - 1];
    cells[startIdx] = 'start'; cells[goalIdx] = 'goal';
    const level = {
      size: size, cells: cells,
      start: { r: Math.floor(startIdx / size), c: startIdx % size },
      goal: { r: Math.floor(goalIdx / size), c: goalIdx % size },
      path: walked.path, commands: walked.commands, sol: 0
    };
    level.sol = solveLevel(level, cfg.maxRepeat);
    if (level.sol > 0 && level.sol <= cfg.slots) return level;
  }
  return fallbackLevel(cfg, levelIdx);
}

// ---------- DOM helpers ----------
function setFeedback(text, cls) {
  const el = $('#feedback');
  if (!el) return;
  el.textContent = text;
  el.className = 'feedback' + (cls ? ' ' + cls : '');
}

function updateHud() {
  const s = state;
  if (!s) return;
  $('#level').textContent = (s.levelIndex + 1) + '/' + LEVELS;
  $('#commands').textContent = String(s.commandsUsed);
  const best = bestNumber(s.bests, s.diff);
  $('#best').textContent = best === null ? '—' : String(best);
}

function placeRobot(instant) {
  const s = state, robot = $('#robot'), pct = 100 / s.board.size;
  const next = 'translate(' + (s.robot.c * 100) + '%, ' + (s.robot.r * 100) + '%)';
  robot.style.width = pct + '%'; robot.style.height = pct + '%';
  robot.classList.remove('bump', 'cheer');
  if (!instant) { robot.style.transform = next; return; }
  robot.classList.add('snap');
  robot.style.transform = next;
  if (robot.offsetWidth !== undefined) { void robot.offsetWidth; }
  robot.classList.remove('snap');
}

function syncControls() {
  const s = state;
  if (!s) return;
  const editing = s.phase === 'edit';
  ['#btn-up', '#btn-down', '#btn-left', '#btn-right', '#btn-undo', '#btn-clear'].forEach((id) => { $(id).disabled = !editing; });
  const rep2 = $('#btn-rep2'), rep3 = $('#btn-rep3');
  rep2.classList.toggle('hidden', s.cfg.maxRepeat < 2);
  rep3.classList.toggle('hidden', s.cfg.maxRepeat < 3);
  rep2.disabled = !editing; rep3.disabled = !editing;
  rep2.classList.toggle('armed', editing && s.pendingRepeat === 2);
  rep3.classList.toggle('armed', editing && s.pendingRepeat === 3);
  $('#btn-play').disabled = !editing || s.program.length === 0;
}

function renderProgram() {
  const s = state, wrap = $('#program');
  wrap.innerHTML = '';
  wrap.style.gridTemplateColumns = 'repeat(' + s.cfg.slots + ', minmax(0, 1fr))';
  for (let i = 0; i < s.cfg.slots; i++) {
    const cmd = s.program[i], slot = document.createElement('div');
    slot.className = 'slot' + (cmd ? ' filled' : '');
    if (cmd) {
      slot.dataset.dir = cmd.dir;
      slot.dataset.repeat = String(cmd.repeat);
      slot.setAttribute('aria-label', 'Step ' + (i + 1) + ': move ' + DIR_WORD[cmd.dir] + (cmd.repeat > 1 ? ' ×' + cmd.repeat : ''));
      const arrow = document.createElement('span');
      arrow.className = 'slot-arrow'; arrow.textContent = ARROW[cmd.dir];
      slot.appendChild(arrow);
      if (cmd.repeat > 1) {
        const badge = document.createElement('span');
        badge.className = 'slot-rep'; badge.textContent = '×' + cmd.repeat;
        slot.appendChild(badge);
      }
    } else {
      const dot = document.createElement('span');
      dot.className = 'slot-dot'; dot.textContent = '·';
      slot.appendChild(dot);
    }
    wrap.appendChild(slot);
  }
  $('#slot-count').textContent = s.program.length + '/' + s.cfg.slots;
  syncControls();
}

function renderLevel() {
  const s = state, board = s.board, maze = $('#maze');
  maze.innerHTML = '';
  maze.style.gridTemplateColumns = 'repeat(' + board.size + ', 1fr)';
  $('#maze-stage').className = 'maze-stage size-' + board.size;
  for (let i = 0; i < board.cells.length; i++) {
    const kind = board.cells[i], cell = document.createElement('div');
    cell.className = 'cell ' + kind;
    cell.dataset.kind = kind; cell.dataset.index = String(i);
    cell.textContent = kind === 'wall' ? '🧱' : kind === 'hole' ? '🕳️' : kind === 'goal' ? '⭐' : '';
    maze.appendChild(cell);
  }
  placeRobot(true);
  $('#level-label').textContent = s.cfg.name + ' · Level ' + (s.levelIndex + 1) + ' of ' + LEVELS + ' · ' + board.size + '×' + board.size;
  renderProgram();
  updateHud();
}

// ---------- editing the program ----------
function pressDir(dir) {
  const s = state;
  if (!s || s.phase !== 'edit' || !DELTA[dir]) return;
  if (s.program.length >= s.cfg.slots) {
    setFeedback('Your program is full (' + s.cfg.slots + ' slots)! Press ▶ Run or ⌫ Undo to change it.', 'warn');
    return;
  }
  s.program.push({ dir: dir, repeat: s.pendingRepeat });
  s.pendingRepeat = 1;
  setFeedback(s.program.length >= s.cfg.slots ? 'Program full — press ▶ Run when you are ready!' : 'Step added! Keep building or press ▶ Run.', '');
  renderProgram();
}

function pressRepeat(n) {
  const s = state;
  if (!s || s.phase !== 'edit' || s.cfg.maxRepeat < n) return;
  s.pendingRepeat = s.pendingRepeat === n ? 1 : n;
  setFeedback(s.pendingRepeat > 1 ? 'REPEAT ×' + n + ' is ready — now tap a direction arrow!' : 'REPEAT is off — the next arrow moves one square.', '');
  syncControls();
}

function undoStep() {
  const s = state;
  if (!s || s.phase !== 'edit') return;
  if (!s.program.length) { setFeedback('There is no step to undo yet.', ''); return; }
  s.program.pop(); s.pendingRepeat = 1;
  setFeedback('Last step removed. Adjust your plan and run it again!', '');
  renderProgram();
}

function clearProgram() {
  const s = state;
  if (!s || s.phase !== 'edit') return;
  if (!s.program.length) { setFeedback('The program is already empty.', ''); return; }
  s.program = []; s.pendingRepeat = 1;
  setFeedback('Program cleared — build a fresh path!', '');
  renderProgram();
}

// ---------- running the program ----------
function runProgram() {
  const s = state;
  if (!s || s.phase !== 'edit') return;
  if (!s.program.length) { setFeedback('Add some steps first, then press ▶ Run!', 'warn'); return; }
  const steps = [];
  for (let i = 0; i < s.program.length; i++) for (let k = 0; k < s.program[i].repeat; k++) steps.push(s.program[i].dir);
  s.queue = steps; s.queuePos = 0; s.pendingRepeat = 1; s.phase = 'running';
  syncControls();
  setFeedback('🤖 Running… watch each step!', '');
  later(stepRobot, STEP_MS);
}

function failRun(reason) {
  const s = state;
  s.phase = 'failed';
  syncControls();
  const msg = reason === 'wall' ? 'Bonk! The robot bumped into a wall. 🧱' : reason === 'hole' ? 'Whoops! The robot fell into a hole. 🕳️' : 'The robot stepped off the board!';
  if (reason !== 'hole') {
    const robot = $('#robot');
    robot.classList.remove('bump');
    if (robot.offsetWidth !== undefined) { void robot.offsetWidth; }
    robot.classList.add('bump');
  }
  setFeedback(msg + ' Press Try Again, then fix your program with Undo.', 'warn');
  showModal('🤖 Oops, try again!', msg + ' Your program is safe — press Try Again, undo or add a step, then run it again.', 'Try Again', () => {
    if (state !== s) return;
    s.robot = { r: s.board.start.r, c: s.board.start.c };
    s.phase = 'edit'; s.queue = []; s.queuePos = 0;
    placeRobot(true);
    setFeedback('Program is still here. Fix it if you like, then press ▶ Run!', '');
    syncControls();
  });
}

function finishShort() {
  const s = state;
  if (!s || s.phase !== 'running') return;
  s.robot = { r: s.board.start.r, c: s.board.start.c };
  s.phase = 'edit'; s.queue = []; s.queuePos = 0;
  placeRobot(false);
  setFeedback('The robot stopped short of the ⭐. Add or undo a step, then press ▶ Run again!', 'warn');
  syncControls();
}

function stepRobot() {
  const s = state;
  if (!s || s.phase !== 'running') return;
  if (s.queuePos >= s.queue.length) { finishShort(); return; }
  const dir = s.queue[s.queuePos++], [dr, dc] = DELTA[dir];
  const nr = s.robot.r + dr, nc = s.robot.c + dc, size = s.board.size;
  if (nr < 0 || nr >= size || nc < 0 || nc >= size) { failRun('off'); return; }
  const kind = s.board.cells[nr * size + nc];
  if (kind === 'wall') { failRun('wall'); return; }
  s.robot = { r: nr, c: nc };
  placeRobot(false);
  if (kind === 'hole') { failRun('hole'); return; }
  if (kind === 'goal') { clearLevel(); return; }
  if (s.queuePos >= s.queue.length) { later(finishShort, STEP_MS + 80); return; }
  later(stepRobot, STEP_MS);
}

function clearLevel() {
  const s = state;
  s.phase = 'cleared'; s.commandsUsed += s.program.length; s.cleared++;
  updateHud(); syncControls();
  const robot = $('#robot');
  robot.classList.remove('cheer');
  if (robot.offsetWidth !== undefined) { void robot.offsetWidth; }
  robot.classList.add('cheer');
  setFeedback('⭐ The robot reached the star!', 'good');
  const used = s.program.length;
  if (s.levelIndex >= LEVELS - 1) { winGame(); return; }
  showModal('🎉 Level ' + (s.levelIndex + 1) + ' Clear!',
    'The robot reached the star using ' + used + (used === 1 ? ' command' : ' commands') + '. Ready for the next maze?',
    'Next Level ▶', () => {
      if (state !== s) return;
      s.levelIndex++;
      showLevel();
    });
}

function winGame() {
  const s = state;
  s.phase = 'done';
  clearTimers();
  const previous = bestNumber(s.bests, s.diff);
  const isRecord = previous === null || s.commandsUsed < previous;
  if (isRecord) { s.bests[s.diff] = s.commandsUsed; saveBests(s.bests); }
  updateHud();
  burstConfetti();
  const text = 'You cleared all ' + LEVELS + ' levels using ' + s.commandsUsed + ' ' +
    (s.commandsUsed === 1 ? 'command' : 'commands') + ' in total!' +
    (isRecord ? ' That is a new best for ' + s.cfg.name + '!'
      : ' Your best for ' + s.cfg.name + ' is ' + previous + (previous === 1 ? ' command.' : ' commands.'));
  showModal('🏆 All Levels Clear!', text, 'Play Again', () => init(s.diff));
}

// ---------- level / game flow ----------
function showLevel() {
  const s = state;
  s.board = s.levels[s.levelIndex];
  s.robot = { r: s.board.start.r, c: s.board.start.c };
  s.program = []; s.pendingRepeat = 1; s.queue = []; s.queuePos = 0; s.phase = 'edit';
  renderLevel();
  setFeedback('Tap arrows to build a path to the ⭐, then press ▶ Run!', '');
  syncControls();
}

function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  hideModal();
  const cfg = DIFFS[key];
  const seed = (Math.random() * 4294967296) >>> 0;
  const rng = makeRng(seed), levels = [];
  for (let i = 0; i < LEVELS; i++) levels.push(generateLevel(rng, cfg, i));
  state = {
    diff: key, cfg: cfg, seed: seed, levels: levels, levelIndex: 0, board: null,
    robot: { r: 0, c: 0 }, program: [], pendingRepeat: 1, queue: [], queuePos: 0,
    phase: 'edit', cleared: 0, commandsUsed: 0, bests: readBests()
  };
  const sel = $('.difficulty-select');
  if (sel && sel.value !== key) sel.value = key;
  showLevel();
}

// ---------- one-time bindings + frame ----------
function bindControls() {
  $('#btn-up').addEventListener('click', () => pressDir('up'));
  $('#btn-down').addEventListener('click', () => pressDir('down'));
  $('#btn-left').addEventListener('click', () => pressDir('left'));
  $('#btn-right').addEventListener('click', () => pressDir('right'));
  $('#btn-rep2').addEventListener('click', () => pressRepeat(2));
  $('#btn-rep3').addEventListener('click', () => pressRepeat(3));
  $('#btn-play').addEventListener('click', runProgram);
  $('#btn-undo').addEventListener('click', undoStep);
  $('#btn-clear').addEventListener('click', clearProgram);
}

bindControls();
initGameFrame({
  title: 'Robo Steps',
  emoji: '🤖',
  difficulties: [
    { value: 'easy', label: 'Easy (5×5 · 8 slots)' },
    { value: 'medium', label: 'Medium (6×6 · 7 slots)' },
    { value: 'hard', label: 'Hard (7×7 · 5 slots + REPEAT)' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
