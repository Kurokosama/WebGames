'use strict';

let state = null;

/* ============================================================
   Hidden Objects — find every treasure on the list in one busy scene.
   A seeded random layout places each target exactly once; tapped
   targets are ticked off the list, stray taps count as slips.
   ============================================================ */

const BEST_KEY = 'best-hidden-objects';

// Targets are picked from this pool; everything left over becomes clutter.
const ITEMS = [
  { e: '🍎', n: 'apple' }, { e: '🍌', n: 'banana' }, { e: '🍇', n: 'grapes' }, { e: '🍓', n: 'strawberry' },
  { e: '🍉', n: 'watermelon' }, { e: '🍒', n: 'cherries' }, { e: '🥕', n: 'carrot' }, { e: '🌽', n: 'corn' },
  { e: '🍄', n: 'mushroom' }, { e: '🍕', n: 'pizza' }, { e: '🍩', n: 'donut' }, { e: '🧁', n: 'cupcake' },
  { e: '🍦', n: 'ice cream' }, { e: '🍭', n: 'lollipop' }, { e: '🐶', n: 'puppy' }, { e: '🐱', n: 'kitten' },
  { e: '🐸', n: 'frog' }, { e: '🦊', n: 'fox' }, { e: '🐼', n: 'panda' }, { e: '🦁', n: 'lion' },
  { e: '🐝', n: 'bee' }, { e: '🦋', n: 'butterfly' }, { e: '🐢', n: 'turtle' }, { e: '🐙', n: 'octopus' },
  { e: '🦄', n: 'unicorn' }, { e: '🐠', n: 'fish' }, { e: '🐞', n: 'ladybug' }, { e: '🐧', n: 'penguin' },
  { e: '🐘', n: 'elephant' }, { e: '🚗', n: 'car' }, { e: '🚀', n: 'rocket' }, { e: '⚽', n: 'soccer ball' },
  { e: '🎈', n: 'balloon' }, { e: '🎸', n: 'guitar' }, { e: '🥁', n: 'drum' }, { e: '⭐', n: 'star' },
  { e: '🌈', n: 'rainbow' }, { e: '☀️', n: 'sun' }, { e: '🌙', n: 'moon' }, { e: '🌸', n: 'blossom' },
  { e: '🌻', n: 'sunflower' }, { e: '🔑', n: 'key' }, { e: '🎩', n: 'top hat' }, { e: '🧸', n: 'teddy bear' },
  { e: '⚓', n: 'anchor' }, { e: '🪁', n: 'kite' }, { e: '🎁', n: 'gift' }, { e: '🕰️', n: 'clock' },
  { e: '🪄', n: 'magic wand' }, { e: '🎺', n: 'trumpet' }
];

const DIFFS = {
  easy:   { size: 8,  targets: 4, clutter: 0.35, label: 'Easy · 8×8 picture' },
  medium: { size: 9,  targets: 5, clutter: 0.65, label: 'Medium · 9×9 picture' },
  hard:   { size: 10, targets: 6, clutter: 0.9,  label: 'Hard · crowded 10×10 picture' }
};

// ---------- ONE tracked timer helper for the whole game ----------
// Timeouts and the play clock all pass through here. clearTimers() bumps
// the generation, so a callback that somehow survives can never touch
// a newer game.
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

function every(fn, ms) {
  const gen = clock.gen;
  const id = setInterval(() => {
    if (gen !== clock.gen || !state) return;
    fn();
  }, ms);
  clock.handles.set(id, 'i');
  return id;
}

// ---------- tiny helpers ----------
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
const fmtTime = (seconds) => {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  return m + ':' + String(total % 60).padStart(2, '0');
};
const diffName = (key) => key.charAt(0).toUpperCase() + key.slice(1);

// ---------- best results: { easy: { slips, seconds }, ... } ----------
function readBests() {
  try {
    const raw = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
    const out = {};
    if (raw && typeof raw === 'object') {
      Object.keys(DIFFS).forEach((key) => {
        const r = raw[key];
        if (r && typeof r === 'object' && Number.isFinite(r.slips) && Number.isFinite(r.seconds) && r.slips >= 0 && r.seconds >= 0) {
          out[key] = { slips: Math.floor(r.slips), seconds: Math.floor(r.seconds) };
        }
      });
    }
    return out;
  } catch (err) { return {}; }
}

function saveBests(map) {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(map)); } catch (err) { /* storage can be blocked */ }
}

function bestFor(bests, diff) {
  const r = bests ? bests[diff] : null;
  return r && Number.isFinite(r.slips) && Number.isFinite(r.seconds) ? r : null;
}

// Fewest slips wins; a faster time breaks a tie.
function isBetter(candidate, previous) {
  if (!previous) return true;
  if (candidate.slips !== previous.slips) return candidate.slips < previous.slips;
  return candidate.seconds < previous.seconds;
}

function fmtBest(record) {
  if (!record) return '—';
  return record.slips + (record.slips === 1 ? ' slip' : ' slips') + ' · ' + fmtTime(record.seconds);
}

// ---------- seeded scene generation ----------
function generateScene(seed, cfg) {
  const rng = makeRng(seed);
  const size = cfg.size, total = size * size;

  // Pick this game's targets, then shuffle the remaining pool for clutter.
  const bag = ITEMS.slice();
  for (let i = 0; i < cfg.targets; i++) {
    const j = i + rngInt(rng, bag.length - i);
    const tmp = bag[i]; bag[i] = bag[j]; bag[j] = tmp;
  }
  const targets = bag.slice(0, cfg.targets).map((it) => ({ e: it.e, n: it.n, done: false, el: null, markEl: null }));
  const rest = bag.slice(cfg.targets);

  // Shuffle every cell position; the first `targets` spots hold the targets.
  const order = [];
  for (let i = 0; i < total; i++) order.push(i);
  for (let i = 0; i < total; i++) {
    const j = i + rngInt(rng, total - i);
    const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
  }
  const targetAt = {};
  for (let t = 0; t < cfg.targets; t++) targetAt[order[t]] = t;

  const board = [];
  for (let i = 0; i < total; i++) {
    const t = targetAt[i];
    const isTarget = t !== undefined;
    const it = isTarget ? targets[t] : rest[rngInt(rng, rest.length)];
    let clutter = null, clutterTilt = 0;
    if (rng() < cfg.clutter) {
      clutter = rest[rngInt(rng, rest.length)].e; // clutter is never a target
      clutterTilt = Math.round(rng() * 50 - 25);
    }
    board.push({
      emoji: it.e, name: it.n, target: isTarget, found: false,
      tilt: Math.round(rng() * 30 - 15), clutter, clutterTilt, el: null
    });
  }
  return { targets, board };
}

// ---------- DOM ----------
function setFeedback(text, cls) {
  const el = $('#feedback');
  if (!el) return;
  el.textContent = text;
  el.className = 'feedback' + (cls ? ' ' + cls : '');
}

function buildChecklist() {
  const s = state;
  const list = $('#checklist');
  list.innerHTML = '';
  s.targets.forEach((t) => {
    const li = document.createElement('li');
    li.className = 'check-item';
    li.dataset.emoji = t.e;
    const mark = document.createElement('span');
    mark.className = 'check-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = '▢';
    const face = document.createElement('span');
    face.className = 'check-emoji';
    face.setAttribute('aria-hidden', 'true');
    face.textContent = t.e;
    const name = document.createElement('span');
    name.className = 'check-name';
    name.textContent = t.n;
    li.appendChild(mark); li.appendChild(face); li.appendChild(name);
    list.appendChild(li);
    t.el = li; t.markEl = mark;
  });
}

function buildScene() {
  const s = state;
  const scene = $('#scene');
  scene.innerHTML = '';
  scene.className = 'scene scene-' + s.size;
  scene.style.gridTemplateColumns = 'repeat(' + s.size + ', 1fr)';
  s.board.forEach((cell, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scene-cell';
    btn.dataset.index = String(i);
    btn.dataset.emoji = cell.emoji;
    btn.setAttribute('aria-label', cell.name);
    const face = document.createElement('span');
    face.className = 'cell-emoji';
    face.setAttribute('aria-hidden', 'true');
    face.style.transform = 'rotate(' + cell.tilt + 'deg)';
    face.textContent = cell.emoji;
    btn.appendChild(face);
    if (cell.clutter) {
      const ghost = document.createElement('span');
      ghost.className = 'cell-clutter';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.transform = 'rotate(' + cell.clutterTilt + 'deg)';
      ghost.textContent = cell.clutter;
      btn.appendChild(ghost);
    }
    btn.addEventListener('click', () => { if (state === s) tapCell(i); });
    scene.appendChild(btn);
    cell.el = btn;
  });
}

function updateHud() {
  const s = state;
  if (!s) return;
  $('#found-count').textContent = s.found + '/' + s.targets.length;
  $('#slips').textContent = String(s.slips);
  $('#time').textContent = fmtTime(s.seconds);
  $('#best').textContent = fmtBest(bestFor(s.bests, s.diff));
  $('#level-label').textContent = s.cfg.label;
}

function markFound(emoji) {
  const s = state;
  for (let i = 0; i < s.targets.length; i++) {
    const t = s.targets[i];
    if (t.e === emoji) {
      t.done = true;
      if (t.el) t.el.classList.add('done');
      if (t.markEl) t.markEl.textContent = '✅';
      if (t.el) t.el.setAttribute('aria-label', t.n + ' found');
      return;
    }
  }
}

function sparkle(el) {
  const bit = document.createElement('span');
  bit.className = 'sparkle';
  bit.setAttribute('aria-hidden', 'true');
  bit.textContent = '✨';
  el.appendChild(bit);
  later(() => { bit.remove(); }, 650);
}

function tapCell(i) {
  const s = state;
  if (!s || s.over) return;
  const cell = s.board[i];
  if (!cell) return;
  if (cell.target) {
    if (cell.found) return;
    cell.found = true;
    s.found++;
    cell.el.classList.add('found');
    cell.el.disabled = true;
    cell.el.setAttribute('aria-label', cell.name + ' found');
    sparkle(cell.el);
    markFound(cell.emoji);
    setFeedback('✅ Yes! You found the ' + cell.name + '. ' + (s.found < s.targets.length ? 'Keep going!' : ''), 'good');
    updateHud();
    if (s.found >= s.targets.length) win();
  } else {
    if (cell.el.classList.contains('wrong')) return;
    s.slips++;
    cell.el.classList.add('wrong');
    setFeedback('That is not on your list — keep looking, you can do it!', 'bad');
    updateHud();
    later(() => { if (state === s) cell.el.classList.remove('wrong'); }, 420);
  }
}

function tick() {
  const s = state;
  if (!s || s.over) return;
  s.seconds++;
  $('#time').textContent = fmtTime(s.seconds);
}

function win() {
  const s = state;
  s.over = true;
  clearTimers();
  const previous = bestFor(s.bests, s.diff);
  const result = { slips: s.slips, seconds: s.seconds };
  const isRecord = isBetter(result, previous);
  if (isRecord) {
    s.bests[s.diff] = result;
    saveBests(s.bests);
  }
  updateHud();
  burstConfetti();
  const foundText = 'You found all ' + s.targets.length + ' treasures in ' + fmtTime(s.seconds) +
    ' with ' + s.slips + (s.slips === 1 ? ' slip' : ' slips') + '.';
  const bestText = isRecord
    ? ' That is a new best for ' + diffName(s.diff) + '!'
    : ' Your best for ' + diffName(s.diff) + ' is ' + fmtBest(previous) + '.';
  showModal('🎉 You Found Them All!', foundText + bestText, 'Play Again', () => init(s.diff));
}

// ---------- start / restart ----------
function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  hideModal();
  const cfg = DIFFS[key];
  const seed = (Math.random() * 4294967296) >>> 0;
  const fresh = generateScene(seed, cfg);
  state = {
    diff: key, cfg, seed, size: cfg.size,
    board: fresh.board, targets: fresh.targets,
    found: 0, slips: 0, seconds: 0, over: false,
    bests: readBests()
  };
  buildChecklist();
  buildScene();
  updateHud();
  setFeedback('Look closely, then tap the first treasure on your list!', '');
  const sel = $('.difficulty-select');
  if (sel && sel.value !== key) sel.value = key;
  every(tick, 1000);
}

initGameFrame({
  title: 'Hidden Objects',
  emoji: '🖼️',
  difficulties: [
    { value: 'easy', label: 'Easy (8×8)' },
    { value: 'medium', label: 'Medium (9×9)' },
    { value: 'hard', label: 'Hard (10×10)' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
