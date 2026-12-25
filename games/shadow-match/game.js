'use strict';

/* ============================================================
   Shadow Match — which object is hiding in the silhouette?
   A blacked-out emoji floats in the spotlight with 3 candidates.
   Pick the match before the soft timer empties. 3 misses = game over.
   ============================================================ */

let state = null;

const BEST_KEY = 'best-shadow-match';
const HEARTS = 3;
const CORRECT_MS = 520, FEEDBACK_MS = 1200;
const KEYS = ['1', '2', '3'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Streak multiplier: ×1 for 0-2 in a row, then +1 every 3 correct picks (capped at ×5).
const multOf = (streak) => Math.min(5, 1 + Math.floor(streak / 3));
const readBest = () => { try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (err) { return 0; } };
const saveBest = (n) => { try { localStorage.setItem(BEST_KEY, String(n)); } catch (err) { /* storage may be off */ } };

// Difficulty = timer length (start, slow shrink each round, never below floor)
// + how many of the 3 choices are look-alikes from the target's own family.
const DIFFS = {
  easy:   { start: 6000, floor: 3600, step: 140, lookalikes: 0, label: 'Easy · clearly different choices' },
  medium: { start: 5000, floor: 2800, step: 150, lookalikes: 1, label: 'Medium · one sneaky look-alike' },
  hard:   { start: 3600, floor: 2000, step: 120, lookalikes: 2, label: 'Hard · all three are look-alikes' }
};

// Emoji families with similar outlines. Hard rounds draw all three choices from one family.
const FAMILIES = [
  [['🐳', 'spouting whale'], ['🐋', 'whale'], ['🐬', 'dolphin']],
  [['🦢', 'swan'], ['🕊️', 'dove'], ['🦜', 'parrot'], ['🦩', 'flamingo']],
  [['🐈', 'cat'], ['🦁', 'lion'], ['🐯', 'tiger face'], ['🐅', 'tiger']],
  [['🐻', 'bear'], ['🐼', 'panda'], ['🧸', 'teddy bear']],
  [['🐕', 'dog'], ['🐶', 'dog face'], ['🦊', 'fox'], ['🐺', 'wolf']],
  [['🐭', 'mouse face'], ['🐀', 'rat'], ['🐹', 'hamster'], ['🐿️', 'chipmunk']],
  [['🐴', 'horse face'], ['🦄', 'unicorn'], ['🦓', 'zebra'], ['🦌', 'deer']],
  [['🐝', 'honeybee'], ['🦋', 'butterfly'], ['🐞', 'lady beetle'], ['🪲', 'beetle']],
  [['🍎', 'red apple'], ['🍓', 'strawberry'], ['🍐', 'pear'], ['🍑', 'peach']],
  [['🐙', 'octopus'], ['🦑', 'squid'], ['🦀', 'crab'], ['🦞', 'lobster']],
  [['🚗', 'car'], ['🚕', 'taxi'], ['🚌', 'bus'], ['🚑', 'ambulance']],
  [['☀️', 'sun'], ['🌙', 'crescent moon'], ['⭐', 'star'], ['☁️', 'cloud']],
  [['🌸', 'cherry blossom'], ['🌷', 'tulip'], ['🌻', 'sunflower'], ['🌹', 'rose']],
  [['🎸', 'guitar'], ['🎻', 'violin'], ['🎺', 'trumpet'], ['🥁', 'drum']],
  [['✂️', 'scissors'], ['🔨', 'hammer'], ['🔧', 'wrench'], ['🪛', 'screwdriver']],
  [['🐘', 'elephant'], ['🦏', 'rhinoceros'], ['🦛', 'hippopotamus'], ['🐪', 'camel']],
  [['🐢', 'turtle'], ['🐍', 'snake'], ['🦎', 'lizard'], ['🐊', 'crocodile']],
  [['👕', 't-shirt'], ['👗', 'dress'], ['👖', 'jeans'], ['🧢', 'cap']]
];
const ITEMS = [];
FAMILIES.forEach((family, g) => family.forEach((pair) => ITEMS.push({ e: pair[0], n: pair[1], g })));

let generation = 0, rafId = 0;

// ---------- ONE tracked timer helper for the whole game ----------
// The rAF loop drives both the round timer and the short feedback pause.
// clearTimers() bumps the generation so a stale frame can never tick a new game.
function clearTimers() {
  generation++;
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
}
function schedule() {
  if (!state || state.phase === 'over') return;
  const gen = generation;
  rafId = requestAnimationFrame((now) => {
    if (gen !== generation || !state || state.phase === 'over') return;
    rafId = 0;
    tick(now);
  });
}
function tick(now) {
  const s = state, stamp = typeof now === 'number' && Number.isFinite(now) ? now : 0;
  const dt = s.last === null ? 0 : clamp(stamp - s.last, 0, 100);
  s.last = stamp;
  if (s.phase === 'playing') {
    s.left -= dt;
    if (s.left <= 0) { s.left = 0; updateTimerBar(); miss(-1, true); }
    else updateTimerBar();
  } else if (s.phase === 'feedback') {
    s.feedbackLeft -= dt;
    if (s.feedbackLeft <= 0) nextRound();
  }
  if (state === s && s.phase !== 'over') schedule();
}

// ---------- round building ----------
function buildRound() {
  const s = state, cfg = s.cfg;
  let target = ITEMS[Math.floor(Math.random() * ITEMS.length)], guard = 0;
  while (s.lastTarget && target.e === s.lastTarget.e && guard++ < 12) target = ITEMS[Math.floor(Math.random() * ITEMS.length)];
  s.lastTarget = target;
  // Family members other than the target are the look-alikes.
  const same = shuffle(FAMILIES[target.g].map((pair) => ({ e: pair[0], n: pair[1], g: target.g })).filter((it) => it.e !== target.e));
  const others = shuffle(ITEMS.filter((it) => it.g !== target.g));
  const picks = [];
  for (let i = 0; i < cfg.lookalikes && i < same.length; i++) picks.push(same[i]);
  while (picks.length < 2 && others.length) picks.push(others.pop());
  return { target, options: shuffle([target].concat(picks)) };
}

function setFeedback(text, cls) {
  const fb = $('#feedback');
  fb.textContent = text;
  fb.className = 'feedback' + (cls ? ' ' + cls : '');
}

function updateHud() {
  const s = state;
  $('#score').textContent = String(s.score);
  $('#streak').textContent = String(s.streak);
  $('#mult').textContent = '×' + multOf(s.streak);
  $('#lives').textContent = '❤️'.repeat(Math.max(0, s.lives)) + '🤍'.repeat(Math.max(0, HEARTS - s.lives));
  $('#best').textContent = s.best > 0 ? String(s.best) : '—';
}

function updateTimerBar() {
  const s = state, pct = s.phase === 'over' ? 0 : clamp(s.left / s.limit, 0, 1) * 100;
  const fill = $('#timer-fill');
  fill.style.width = pct.toFixed(1) + '%';
  fill.className = 'timer-fill' + (pct <= 25 ? ' low' : pct <= 55 ? ' mid' : '');
  $('#timer-track').setAttribute('aria-valuenow', String(Math.round(pct)));
}

function nextRound() {
  const s = state;
  if (!s || s.phase === 'over') return;
  s.round++;
  s.limit = Math.max(s.cfg.floor, s.cfg.start - (s.round - 1) * s.cfg.step);
  s.left = s.limit;
  s.feedbackLeft = 0;
  s.last = null;
  const built = buildRound();
  s.target = built.target;
  s.options = built.options;
  s.answer = built.options.findIndex((o) => o.e === built.target.e);
  s.phase = 'playing';
  $('#silhouette').textContent = built.target.e;
  $('#silhouette').setAttribute('aria-label', 'Mystery shadow of a hidden object');
  $('#stage').classList.remove('tier-up');
  setFeedback('Which one matches the shadow?', '');
  $('#round-label').textContent = 'Round ' + s.round;
  $('#mode-label').textContent = s.cfg.label;
  s.buttons.forEach((b, i) => {
    const opt = built.options[i];
    b.btn.disabled = false;
    b.btn.className = 'choice';
    b.btn.setAttribute('aria-label', 'Choice ' + (i + 1) + ': ' + opt.n);
    b.btn.setAttribute('data-emoji', opt.e);
    b.face.textContent = opt.e;
  });
  updateTimerBar();
  updateHud();
}

// ---------- answering ----------
function handlePick(index) {
  const s = state;
  if (!s || s.phase !== 'playing' || !(index >= 0 && index < 3)) return;
  if (index === s.answer) hit(index); else miss(index, false);
}

function hit(index) {
  const s = state;
  const before = multOf(s.streak);
  s.streak++;
  s.solved++;
  const mult = multOf(s.streak), pts = 10 * mult;
  s.score += pts;
  if (s.score > s.best) { s.best = s.score; saveBest(s.best); }
  s.phase = 'feedback';
  s.feedbackLeft = CORRECT_MS;
  s.buttons.forEach((b, i) => { b.btn.disabled = true; if (i === index) b.btn.classList.add('correct'); });
  setFeedback('✅ Yes! The shadow was the ' + s.target.n + ' ' + s.target.e + '  +' + pts + ' points' + (mult > 1 ? ' (×' + mult + ' streak bonus!)' : '!'), 'good');
  if (mult > before) {
    const stage = $('#stage');
    stage.classList.remove('tier-up');
    if (stage.offsetWidth !== undefined) void stage.offsetWidth;
    stage.classList.add('tier-up');
  }
  updateHud();
}

function miss(index, timedOut) {
  const s = state;
  s.lives--;
  s.misses++;
  s.streak = 0;
  s.phase = 'feedback';
  s.feedbackLeft = timedOut ? 900 : FEEDBACK_MS;
  s.buttons.forEach((b, i) => {
    b.btn.disabled = true;
    if (i === index) b.btn.classList.add('wrong');
    if (i === s.answer) b.btn.classList.add('correct');
  });
  setFeedback((timedOut ? '⏰ Time’s up! ' : 'Not quite! ') + 'The shadow was the ' + s.target.n + ' ' + s.target.e + '. Streak reset — you’ve got this!', 'bad');
  updateTimerBar();
  updateHud();
  if (s.lives <= 0) gameOver();
}

function gameOver() {
  const s = state;
  s.phase = 'over'; s.over = true;
  clearTimers();
  updateTimerBar();
  if (s.score > s.best) { s.best = s.score; saveBest(s.best); }
  updateHud();
  $('#stage').classList.add('over');
  const record = s.score > 0 && s.score > s.bestAtStart;
  showModal(
    '🌗 Great Matching!',
    'You matched ' + s.solved + ' shadow' + (s.solved === 1 ? '' : 's') + ' and scored ' + s.score + ' point' + (s.score === 1 ? '' : 's') + '.' + (record ? ' That is a new best score!' : ' Your best is ' + s.best + '.') + ' Every round sharpens your eyes — press Play Again!',
    'Play Again',
    () => init(s.diff)
  );
}

// ---------- start / restart ----------
function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  hideModal();
  state = {
    diff: key, cfg: DIFFS[key], last: null, phase: 'playing', over: false,
    round: 0, limit: DIFFS[key].start, left: DIFFS[key].start, feedbackLeft: 0,
    score: 0, streak: 0, solved: 0, misses: 0, lives: HEARTS, best: readBest(), bestAtStart: 0,
    target: null, options: [], answer: 0, lastTarget: null, buttons: []
  };
  state.bestAtStart = state.best;
  // Rebuild the three choice buttons for this run.
  const wrap = $('#choices');
  wrap.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice';
    btn.setAttribute('data-index', String(i));
    const face = document.createElement('span');
    face.className = 'choice-emoji';
    face.textContent = '❓';
    const num = document.createElement('span');
    num.className = 'choice-key';
    num.textContent = KEYS[i];
    btn.appendChild(face);
    btn.appendChild(num);
    btn.addEventListener('click', () => { if (state && state.buttons[i] && state.buttons[i].btn === btn) handlePick(i); });
    wrap.appendChild(btn);
    state.buttons.push({ btn, face });
  }
  $('#stage').classList.remove('over', 'tier-up');
  setFeedback('Look at the shadow, then tap the matching object below!', '');
  nextRound();
  schedule();
}

// ---------- input ----------
document.addEventListener('keydown', (e) => {
  if (!state || state.phase === 'over') return;
  const tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
  const idx = KEYS.indexOf(e.key);
  if (idx === -1) return;
  e.preventDefault();
  handlePick(idx);
});

initGameFrame({
  title: 'Shadow Match',
  emoji: '🌗',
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
