'use strict';

let state = null;

/* River Crossing — farmer, fox, goat and cabbage (plus a snake on Hard) cross a river. */

const BEST_KEY = 'best-river-crossing';
const CROSS_MS = 740;   // must match the boat's CSS slide (0.7s)
const BOUNCE_MS = 740;  // slide back after an “Oh no!”

const ITEMS = {
  fox: { emoji: '🦊', name: 'Fox' },
  goat: { emoji: '🐐', name: 'Goat' },
  cabbage: { emoji: '🥬', name: 'Cabbage' },
  snake: { emoji: '🐍', name: 'Snake' }
};

// [eater, snack, message] — a conflict only matters on a bank with no farmer.
const CONFLICTS = [
  ['fox', 'goat', 'the 🦊 fox would eat the 🐐 goat!'],
  ['goat', 'cabbage', 'the 🐐 goat would eat the 🥬 cabbage!'],
  ['goat', 'snake', 'the 🐍 snake would eat the 🐐 goat!']
];

// Hard adds the snake. With the goat having three enemies a one-seat boat can
// never solve the puzzle (checked by BFS), so Hard's boat carries two items
// (solvable in 5 crossings) and keeps the 11-move limit.
const DIFFS = {
  easy: {
    items: ['fox', 'goat', 'cabbage'], cap: 1, limit: 0, hint: true,
    note: 'Easy: click an item, then the 🚤 boat. A 💡 hint shows the next safe crossing.'
  },
  medium: {
    items: ['fox', 'goat', 'cabbage'], cap: 1, limit: 0, hint: false,
    note: 'Classic: the boat carries you + 1 item and there are no hints. You have got this!'
  },
  hard: {
    items: ['fox', 'goat', 'cabbage', 'snake'], cap: 2, limit: 11, hint: false,
    note: 'Hard: 🐍 snake alert! The big boat carries you + 2 items, but you only get 11 moves.'
  }
};

// ---- tracked timers: every setTimeout goes through later() ----
const clock = { gen: 0, pending: new Set() };

function clearTimers() {
  clock.gen++;
  clock.pending.forEach((id) => clearTimeout(id));
  clock.pending.clear();
}

function later(fn, ms) {
  const gen = clock.gen;
  const id = setTimeout(() => {
    if (!clock.pending.has(id)) return;
    clock.pending.delete(id);
    if (gen !== clock.gen || !state) return;
    fn();
  }, ms);
  clock.pending.add(id);
  return id;
}

function cancelLater(id) {
  if (id === null || id === undefined) return;
  clearTimeout(id);
  clock.pending.delete(id);
}

// ---- storage + small helpers ----
function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) {
    return null;
  }
}

function saveBest(n) {
  try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage unavailable */ }
}

function setMessage(text) {
  const el = $('#message');
  if (el) el.textContent = text;
}

function itemLabel(id) {
  return ITEMS[id].emoji + ' ' + ITEMS[id].name;
}

function theList(ids) {
  return ids.map((id) => 'the ' + itemLabel(id)).join(' and ');
}

// ---- safe-move planner (BFS over side + which items are on the far bank) ----
function planNext(side, items, cfg) {
  const ids = cfg.items;
  const n = ids.length;
  const full = (1 << n) - 1;
  const cap = cfg.cap;
  let startMask = 0;
  ids.forEach((id, i) => { if (items[id] === 'right') startMask |= 1 << i; });
  const safeRight = (m) => CONFLICTS.every(([a, b]) => {
    const ia = ids.indexOf(a);
    const ib = ids.indexOf(b);
    return ia < 0 || ib < 0 || !((m >> ia & 1) && (m >> ib & 1));
  });
  const safeLeft = (m) => safeRight(full & ~m);
  const start = (side === 'left' ? 0 : 1) * 64 + startMask;
  const goal = 64 + full;
  const prev = new Map();
  const seen = new Set([start]);
  const queue = [start];
  let found = start === goal;
  while (queue.length && !found) {
    const key = queue.shift();
    const s = key >> 6;
    const m = key & 63;
    const mine = [];
    for (let i = 0; i < n; i++) if ((s === 1) === !!(m >> i & 1)) mine.push(i);
    const combos = [[]];
    for (let i = 0; i < mine.length; i++) {
      combos.push([mine[i]]);
      if (cap >= 2) for (let j = i + 1; j < mine.length; j++) combos.push([mine[i], mine[j]]);
    }
    for (const cargo of combos) {
      if (cargo.length > cap) continue;
      let cm = 0;
      cargo.forEach((i) => { cm |= 1 << i; });
      const ns = 1 - s;
      const nm = s === 0 ? (m | cm) : (m & ~cm);
      // The bank the farmer just left must be safe without the carried items.
      if (!(s === 0 ? safeLeft(nm) : safeRight(nm))) continue;
      const nk = ns * 64 + nm;
      if (seen.has(nk)) continue;
      seen.add(nk);
      prev.set(nk, { from: key, cargo });
      if (nk === goal) { found = true; break; }
      queue.push(nk);
    }
  }
  if (!found) return null;
  let cur = goal;
  let first = [];
  let moves = 0;
  while (cur !== start) {
    const p = prev.get(cur);
    first = p.cargo;
    cur = p.from;
    moves++;
  }
  return { cargo: first.map((i) => ids[i]), moves };
}

function hintFor() {
  const s = state;
  if (!s || !s.cfg.hint || s.phase !== 'play') return '';
  const plan = planNext(s.farmer, s.items, s.cfg);
  if (!plan) return '';
  const want = plan.cargo;
  const have = s.boat.slice();
  const ready = want.length === have.length && want.every((id) => have.indexOf(id) >= 0);
  if (ready) return want.length ? '💡 Hint: Click the 🚤 boat and cross with ' + theList(want) + '!' : '💡 Hint: Click the 🚤 boat and cross alone!';
  if (!want.length) return '💡 Hint: Unload ' + theList(have) + ', then cross alone.';
  return '💡 Hint: ' + (have.length ? 'Unload first, then take ' : 'Take ') + theList(want) + ' across (' + plan.moves + (plan.moves === 1 ? ' move' : ' moves') + ' to go).';
}

// ---- puzzle rules ----
function conflictOn(side) {
  const s = state;
  const present = s.cfg.items.filter((id) => s.items[id] === side && s.boat.indexOf(id) < 0);
  for (const [a, b, msg] of CONFLICTS) {
    if (present.indexOf(a) >= 0 && present.indexOf(b) >= 0) return msg;
  }
  return '';
}

function hideOhNo() {
  const el = $('#ohno');
  if (el) el.classList.remove('show');
}

function loadItem(id) {
  const s = state;
  if (!s || s.phase !== 'play' || s.items[id] !== s.farmer || s.boat.indexOf(id) >= 0) return;
  if (s.boat.length >= s.cfg.cap) {
    const wrap = $('#boat-wrap');
    wrap.classList.remove('nudge');
    void wrap.offsetWidth;
    wrap.classList.add('nudge');
    setMessage('The boat is full! Click the 🚤 boat to cross, or click a rider to unload it.');
    return;
  }
  s.boat.push(id);
  setMessage(itemLabel(id) + ' hopped into the boat. Click the 🚤 boat to cross!');
  render();
}

function unloadItem(id) {
  const s = state;
  if (!s || s.phase !== 'play') return;
  const at = s.boat.indexOf(id);
  if (at < 0) return;
  s.boat.splice(at, 1);
  setMessage(itemLabel(id) + ' hopped back onto the bank.');
  render();
}

function cross() {
  const s = state;
  if (!s || s.phase !== 'play') return;
  s.from = s.farmer;
  s.to = s.farmer === 'left' ? 'right' : 'left';
  s.farmer = s.to;
  s.boatSide = s.to;
  s.phase = 'crossing';
  hideOhNo();
  setMessage(s.boat.length ? '🚤 Pushing off with ' + theList(s.boat) + '…' : '🚤 Pushing off alone…');
  render();
  s.timer = later(afterCross, CROSS_MS);
}

function afterCross() {
  const s = state;
  if (!s || s.phase !== 'crossing') return;
  s.timer = null;
  const bad = conflictOn(s.from);
  if (bad) {
    // Unattended bank has a dangerous pair: the whole boatload rides back.
    s.phase = 'bounce';
    s.farmer = s.from;
    s.boatSide = s.from;
    $('#ohno-text').textContent = '😱 Oh no! ' + bad.charAt(0).toUpperCase() + bad.slice(1) + ' The boat rides back!';
    $('#ohno').classList.add('show');
    setMessage('😱 Oh no! ' + bad.charAt(0).toUpperCase() + bad.slice(1) + ' The boat turns around — it still counts as a move.');
    render();
    s.timer = later(afterBounce, BOUNCE_MS);
    return;
  }
  // Safe landing: everyone in the boat stays on the new bank.
  s.boat.forEach((id) => { s.items[id] = s.to; });
  s.boat = [];
  s.moves++;
  s.phase = 'play';
  if (s.cfg.items.every((id) => s.items[id] === 'right') && s.farmer === 'right') {
    setMessage('🎉 Everyone is safely across!');
    render();
    winGame();
    return;
  }
  setMessage('🚤 Safe landing on the ' + (s.to === 'right' ? 'far' : 'home') + ' bank. ' + (s.farmer === 'right' ? 'Now who needs a ride back?' : 'Load up for the next trip!'));
  if (s.cfg.limit && s.moves >= s.cfg.limit) {
    render();
    loseGame();
    return;
  }
  render();
}

function afterBounce() {
  const s = state;
  if (!s || s.phase !== 'bounce') return;
  s.timer = null;
  hideOhNo();
  s.phase = 'play';
  s.moves++;
  setMessage('Phew! Everyone is back where they started. Try carrying someone else — nothing bad happened.');
  if (s.cfg.limit && s.moves >= s.cfg.limit) {
    render();
    loseGame();
    return;
  }
  render();
}

// ---- end of a round ----
function winGame() {
  const s = state;
  s.phase = 'over';
  cancelLater(s.timer);
  s.timer = null;
  const record = s.best === null || s.moves < s.best;
  if (record) {
    s.best = s.moves;
    saveBest(s.moves);
  }
  render();
  burstConfetti();
  const title = s.diff === 'hard' && s.moves <= 7 ? '🏆 Snake Charmer!' : s.moves <= 7 ? '🏆 River Master!' : '🎉 Everyone Across!';
  let text = 'You brought the whole crew safely across in ' + s.moves + ' move' + (s.moves === 1 ? '' : 's') + '! ' +
    (record ? 'That is your new best!' : 'Your best is ' + s.best + ' moves.');
  if (s.diff === 'hard') text += ' You even handled the 🐍 snake!';
  else if (s.moves > 7) text += ' Can you find a 7-move route next time?';
  showModal(title, text, 'Play Again', () => init(s.diff));
}

function loseGame() {
  const s = state;
  s.phase = 'over';
  cancelLater(s.timer);
  s.timer = null;
  render();
  const waiting = s.cfg.items.filter((id) => s.items[id] !== 'right').map(itemLabel).join(', ');
  showModal('😅 Out of Moves!', 'You used all ' + s.cfg.limit + ' moves and ' + (waiting || 'someone') + ' still needs a ride across. Take a breath and try a new plan — you were so close!', 'Try Again', () => init(s.diff));
}

// ---- rendering ----
function render() {
  const s = state;
  if (!s) return;
  ['left', 'right'].forEach((side) => {
    const bank = side === 'left' ? $('#bank-left') : $('#bank-right');
    const mine = s.farmer === side;
    bank.innerHTML = '';
    bank.className = 'bank bank-' + side + (mine ? ' active' : '');
    s.cfg.items.forEach((id) => {
      if (s.items[id] !== side || s.boat.indexOf(id) >= 0) return;
      const it = ITEMS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'item' + (mine ? '' : ' far');
      if (!mine) btn.disabled = true;
      btn.setAttribute('aria-label', it.name + (mine ? ' — click to load it into the boat' : ' — waiting on the far bank'));
      const em = document.createElement('span');
      em.className = 'item-emoji';
      em.textContent = it.emoji;
      const label = document.createElement('span');
      label.className = 'item-name';
      label.textContent = it.name;
      btn.appendChild(em);
      btn.appendChild(label);
      if (mine) btn.addEventListener('click', () => loadItem(id));
      bank.appendChild(btn);
    });
  });

  const cargo = $('#cargo');
  cargo.innerHTML = '';
  s.boat.forEach((id) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'cargo-chip';
    chip.textContent = ITEMS[id].emoji;
    chip.setAttribute('aria-label', 'Take ' + ITEMS[id].name + ' out of the boat');
    chip.addEventListener('click', () => unloadItem(id));
    cargo.appendChild(chip);
  });

  const boat = $('#boat');
  boat.disabled = s.phase !== 'play';
  boat.setAttribute('aria-label', s.boat.length ? 'Cross the river with ' + s.boat.map((id) => ITEMS[id].name).join(' and ') : 'Cross the river alone');
  const wrap = $('#boat-wrap');
  wrap.classList.toggle('right', s.boatSide === 'right');

  $('#stat-moves').textContent = s.cfg.limit ? s.moves + ' / ' + s.cfg.limit : String(s.moves);
  $('#stat-best').textContent = s.best === null ? '—' : s.best + ' moves';

  const hintEl = $('#hint');
  const hint = s.phase === 'play' ? hintFor() : '';
  hintEl.textContent = hint;
  hintEl.classList.toggle('hidden', !hint);
}

// ---- boot ----
function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const items = {};
  cfg.items.forEach((id) => { items[id] = 'left'; });
  state = {
    diff: key,
    cfg,
    farmer: 'left',
    boatSide: 'left',
    items,
    boat: [],
    moves: 0,
    phase: 'play',
    timer: null,
    from: 'left',
    to: 'right',
    best: readBest()
  };
  hideOhNo();
  $('#modal').classList.add('hidden');
  const sel = $('.difficulty-select');
  if (sel) sel.value = key;
  $('#rule-note').textContent = cfg.note;
  $('#message').textContent = 'Click an item on your bank to load it, then click the 🚤 boat to cross.';
  render();
}

$('#boat').addEventListener('click', cross);

if (typeof window !== 'undefined') {
  window.__riverCrossing = {
    getState: () => state,
    init, loadItem, unloadItem, cross, afterCross, afterBounce, planNext, hintFor,
    DIFFS, ITEMS, CONFLICTS, BEST_KEY, CROSS_MS, BOUNCE_MS
  };
}

initGameFrame({
  title: 'River Crossing',
  emoji: '🚤',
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
