'use strict';

/* Slime Lab — read the customer's recipe card, tap the shelf ingredients in
   order, then stir the bowl. A wrong tap dumps the batch and restarts the
   order. Easy/medium/hard differ in order count, recipe length, stir step,
   shelf order and how many dumped batches end the shift. */

const BEST_KEY = 'best-slime-lab';

const DIFFS = {
  easy:   { orders: 5, steps: 2, stir: 0, dumpLimit: 0, penalty: 5,  base: 50, speedMax: 40, speedRate: 1.5, shuffleShelf: false },
  medium: { orders: 6, steps: 3, stir: 0, dumpLimit: 5, penalty: 10, base: 60, speedMax: 40, speedRate: 2,   shuffleShelf: true  },
  hard:   { orders: 8, steps: 4, stir: 3, dumpLimit: 3, penalty: 15, base: 70, speedMax: 50, speedRate: 2.5, shuffleShelf: true  }
};

const GLUE = { key: 'glue', kind: 'glue', emoji: '🧴', label: 'Glue', type: 'Base' };
const DYES = [
  { key: 'red',    kind: 'dye', name: 'Red',    label: 'Red dye',    hex: '#ff6b6b', type: 'Dye' },
  { key: 'blue',   kind: 'dye', name: 'Blue',   label: 'Blue dye',   hex: '#4d96e8', type: 'Dye' },
  { key: 'yellow', kind: 'dye', name: 'Yellow', label: 'Yellow dye', hex: '#f7c531', type: 'Dye' }
];
const ADDINS = [
  { key: 'glitter', kind: 'addin', name: 'Glitter', label: 'Glitter', emoji: '✨', type: 'Mix-in' },
  { key: 'beads',   kind: 'addin', name: 'Beads',   label: 'Beads',   emoji: '🟠', type: 'Mix-in' },
  { key: 'foam',    kind: 'addin', name: 'Foam',    label: 'Foam',    emoji: '☁️', type: 'Mix-in' }
];
const SHELF_ITEMS = [GLUE].concat(DYES, ADDINS);
const CUSTOMERS = ['🧒', '👧', '👦', '🐻', '🐰', '🦊', '🐼', '🐨'];
const YUMS = ['Yum! So fluffy!', 'Squishy perfection!', 'Best slime ever!', 'Wobbly and wonderful!', 'Fluff-tastic, thank you!'];

let state = null;
let timers = [];
let generation = 0;

function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) {
    return null;
  }
}

function saveBest(score) {
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch (err) {
    /* storage can be unavailable; the game still plays */
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// All game timers go through `later`, so init() can cancel every pending one.
function later(fn, ms) {
  const gen = generation;
  const id = setTimeout(() => {
    timers = timers.filter((t) => t !== id);
    if (gen === generation) fn();
  }, ms);
  timers.push(id);
  return id;
}

function clearTimers() {
  generation++;
  timers.forEach((id) => clearTimeout(id));
  timers = [];
}

// Restart a CSS animation class on an element and remove it afterwards.
function pulse(node, className, ms) {
  if (!node) return;
  node.classList.remove(className);
  void node.offsetWidth;
  node.classList.add(className);
  later(() => node.classList.remove(className), ms);
}

function say(text, tone) {
  const box = $('#message');
  if (!box) return;
  box.textContent = text;
  box.classList.toggle('good', tone === 'good');
  box.classList.toggle('bad', tone === 'bad');
}

function currentStep() {
  if (!state || !state.recipe) return null;
  return state.recipe.steps[state.stepIndex] || null;
}

/* ---------- Recipe + shelf ---------- */

function makeRecipe(cfg, orderIndex) {
  const dye = pick(DYES);
  const addin = pick(ADDINS);
  const steps = [{ kind: 'glue', ing: GLUE }];
  if (cfg.steps === 2) {
    // Easy alternates dye and mix-in so every order teaches a new ingredient.
    steps.push(orderIndex % 2 === 0 ? { kind: 'dye', ing: dye } : { kind: 'addin', ing: addin });
  } else {
    steps.push({ kind: 'dye', ing: dye }, { kind: 'addin', ing: addin });
  }
  if (cfg.steps >= 4) steps.push({ kind: 'stir', count: cfg.stir + (orderIndex % 2) });
  return { steps: steps };
}

function orderSpeech(recipe, isHard) {
  const dyeStep = recipe.steps.find((s) => s.kind === 'dye');
  const addinStep = recipe.steps.find((s) => s.kind === 'addin');
  if (dyeStep && addinStep) {
    return 'A ' + dyeStep.ing.name.toLowerCase() + ' ' + addinStep.ing.name.toLowerCase() +
      ' slime, please' + (isHard ? ' — extra fluffy!' : '!');
  }
  if (dyeStep) return 'A ' + dyeStep.ing.name.toLowerCase() + ' slime, please!';
  return 'A ' + addinStep.ing.name.toLowerCase() + ' slime, please!';
}

function buildRecipeList() {
  const list = $('#recipe-list');
  list.innerHTML = '';
  state.recipe.steps.forEach((step, i) => {
    const li = el('li', 'recipe-step');
    li.appendChild(el('span', 'step-no', String(i + 1)));
    if (step.kind === 'dye') {
      const dot = el('span', 'step-icon step-dot');
      dot.style.background = step.ing.hex;
      li.appendChild(dot);
      li.appendChild(el('span', 'step-label', step.ing.label));
    } else if (step.kind === 'stir') {
      li.appendChild(el('span', 'step-icon', '🥄'));
      li.appendChild(el('span', 'step-label', 'Stir ×' + step.count));
    } else {
      li.appendChild(el('span', 'step-icon', step.ing.emoji));
      li.appendChild(el('span', 'step-label', step.ing.label));
    }
    list.appendChild(li);
  });
}

function buildShelf() {
  const shelf = $('#shelf');
  shelf.innerHTML = '';
  // Easy keeps the shelf in a steady order; medium/hard reshuffle it per order.
  const items = state.cfg.shuffleShelf ? shuffle(SHELF_ITEMS) : SHELF_ITEMS;
  items.forEach((ing) => {
    const btn = el('button', 'ing ing--' + ing.kind);
    btn.type = 'button';
    btn.dataset.key = ing.key;
    btn.setAttribute('aria-label', ing.label + ' — ' + ing.type);
    if (ing.kind === 'dye') {
      const dot = el('span', 'ing-emoji ing-dot');
      dot.style.background = ing.hex;
      btn.appendChild(dot);
    } else {
      btn.appendChild(el('span', 'ing-emoji', ing.emoji));
    }
    btn.appendChild(el('span', 'ing-label', ing.label));
    btn.appendChild(el('span', 'ing-type', ing.type));
    shelf.appendChild(btn);
  });
}

/* ---------- Painting ---------- */

function paintStats() {
  const cfg = state.cfg;
  $('#stat-order').textContent = Math.min(state.orderIndex + 1, cfg.orders) + ' / ' + cfg.orders;
  $('#stat-served').textContent = state.served + ' / ' + cfg.orders;
  $('#stat-dumped').textContent = cfg.dumpLimit
    ? state.dumped + ' / ' + cfg.dumpLimit
    : String(state.dumped);
  $('#stat-score').textContent = String(state.score);
  $('#stat-best').textContent = state.best === null ? '—' : String(state.best);
}

function paintRecipe() {
  $$('#recipe-list .recipe-step').forEach((li, i) => {
    li.classList.toggle('done', i < state.stepIndex);
    li.classList.toggle('current', i === state.stepIndex && !state.busy && !state.over);
    const no = li.querySelector('.step-no');
    if (no) no.textContent = i < state.stepIndex ? '✓' : String(i + 1);
  });
  const steps = state.recipe.steps;
  const step = steps[state.stepIndex];
  const out = $('#progress-text');
  if (state.over) out.textContent = 'Lab shift finished — great mixing!';
  else if (state.busy) out.textContent = 'Yum! Serving your slime…';
  else if (!step) out.textContent = 'All done!';
  else if (step.kind === 'stir') out.textContent = 'Step ' + (state.stepIndex + 1) + ' of ' + steps.length + ' · tap the bowl to stir!';
  else out.textContent = 'Step ' + (state.stepIndex + 1) + ' of ' + steps.length + ' · tap ' + step.ing.label + ' on the shelf.';
}

function makeLayer(layer) {
  if (layer.kind === 'glue') return el('span', 'bowl-layer bowl-layer--glue');
  if (layer.kind === 'dye') {
    const node = el('span', 'bowl-layer bowl-layer--dye');
    node.style.background = layer.ing.hex;
    return node;
  }
  return el('span', 'bowl-layer bowl-layer--addin', layer.ing.emoji);
}

function renderLayers() {
  const wrap = $('#bowl-layers');
  wrap.innerHTML = '';
  state.layers.forEach((layer) => wrap.appendChild(makeLayer(layer)));
  $('#bowl').classList.toggle('has-slime', state.layers.length > 0);
}

function paintStir() {
  const step = currentStep();
  const stirring = !!step && step.kind === 'stir' && !state.busy && !state.over;
  $('#stir-badge').classList.toggle('off', !stirring);
  $('#stir-count').textContent = step && step.kind === 'stir'
    ? state.stirCount + ' / ' + step.count
    : '0 / 0';
  const bowl = $('#bowl');
  bowl.classList.toggle('needs-stir', stirring);
  bowl.setAttribute('aria-label', stirring ? 'Mixing bowl. Tap to stir!' : 'Mixing bowl');
}

/* ---------- Round flow ---------- */

function loadOrder(orderIndex) {
  state.orderIndex = orderIndex;
  state.recipe = makeRecipe(state.cfg, orderIndex);
  state.stepIndex = 0;
  state.stirCount = 0;
  state.layers = [];
  state.busy = false;
  state.orderStart = Date.now();
  const face = $('#customer-emoji');
  face.textContent = CUSTOMERS[orderIndex % CUSTOMERS.length];
  face.classList.remove('happy');
  $('#order-say').textContent = orderSpeech(state.recipe, state.cfg.steps >= 4);
  $('#order-number').textContent = String(orderIndex + 1);
  buildRecipeList();
  buildShelf();
  renderLayers();
  paintRecipe();
  paintStir();
  paintStats();
  say('');
}

function completeStep() {
  const step = currentStep();
  if (!step) return;
  state.stepIndex++;
  if (step.kind !== 'stir') {
    state.layers.push({ kind: step.kind, ing: step.ing });
    renderLayers();
  }
  if (state.stepIndex >= state.recipe.steps.length) {
    serve();
    return;
  }
  paintRecipe();
  paintStir();
  const next = currentStep();
  if (next.kind === 'stir') say('Great mixing! Now tap the bowl ' + next.count + ' times to stir. 🥄', 'good');
  else say('Nice! Next: ' + next.ing.label + '.', 'good');
}

function tapIngredient(key) {
  if (!state || state.busy || state.over) return;
  const step = currentStep();
  if (!step) return;
  const ing = SHELF_ITEMS.find((item) => item.key === key);
  if (!ing) return;
  if (step.kind !== 'stir' && step.ing.key === ing.key) completeStep();
  else dumpBatch(ing);
}

function tapBowl() {
  if (!state || state.busy || state.over) return;
  const step = currentStep();
  if (!step || step.kind !== 'stir') {
    say('We stir at the end! Follow the recipe card first. 🥄');
    return;
  }
  state.stirCount++;
  pulse($('#bowl'), 'stirring', 320);
  paintStir();
  if (state.stirCount >= step.count) completeStep();
  else say('Stirring… ' + (step.count - state.stirCount) + ' more to go!', 'good');
}

function dumpBatch(clicked) {
  const cfg = state.cfg;
  state.dumped++;
  state.score = Math.max(0, state.score - cfg.penalty);
  state.layers = [];
  state.stepIndex = 0;
  state.stirCount = 0;
  state.orderStart = Date.now();
  const closing = cfg.dumpLimit > 0 && state.dumped >= cfg.dumpLimit;
  if (closing) state.busy = true;
  pulse($('#bowl'), 'dumped', 520);
  renderLayers();
  paintRecipe();
  paintStir();
  paintStats();
  say('Oops! Dumped it. ' + clicked.label + ' does not go there yet — start this recipe again! (-' +
    cfg.penalty + ' points)', 'bad');
  if (closing) later(() => endGame(false), 700);
}

function serve() {
  const cfg = state.cfg;
  const elapsed = Math.max(0, (Date.now() - state.orderStart) / 1000);
  const bonus = Math.max(0, Math.floor(cfg.speedMax - elapsed * cfg.speedRate));
  const gained = cfg.base + bonus;
  state.score += gained;
  state.served++;
  state.busy = true;
  state.stepIndex = state.recipe.steps.length;
  $('#customer-emoji').classList.add('happy');
  pulse($('#bowl'), 'served', 700);
  $('#order-say').textContent = pick(YUMS);
  say('Order up! +' + gained + ' points (speed bonus +' + bonus + ').', 'good');
  paintRecipe();
  paintStir();
  paintStats();
  const last = state.served >= cfg.orders;
  later(() => {
    if (last) endGame(true);
    else loadOrder(state.orderIndex + 1);
  }, 1000);
}

function endGame(won) {
  if (!state || state.over) return;
  state.over = true;
  state.busy = true;
  paintRecipe();
  paintStir();
  const diff = state.diff;
  const isRecord = state.score > 0 && (state.best === null || state.score > state.best);
  if (isRecord) {
    state.best = state.score;
    saveBest(state.score);
  }
  paintStats();
  if (won) {
    burstConfetti();
    showModal(
      '🎉 Lab Complete!',
      'You served ' + state.served + ' fluffy slimes and scored ' + state.score + ' points! ' +
        (isRecord ? 'That is a brand-new best score!' : 'Your best score is ' + state.best + '.'),
      'Mix More Slimes',
      () => init(diff)
    );
  } else {
    showModal(
      '🧴 Lab Closing Time',
      state.cfg.dumpLimit + ' batches got dumped, so the lab is closing early today. You still served ' +
        state.served + ' slimes and scored ' + state.score + ' points! Every great scientist tries again.',
      'Try Again',
      () => init(diff)
    );
  }
}

/* ---------- Setup + events ---------- */

function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  if (typeof hideModal === 'function') hideModal();
  state = {
    diff: key,
    cfg: DIFFS[key],
    orderIndex: 0,
    served: 0,
    dumped: 0,
    score: 0,
    best: readBest(),
    recipe: null,
    stepIndex: 0,
    stirCount: 0,
    layers: [],
    busy: false,
    over: false,
    orderStart: Date.now()
  };
  loadOrder(0);
}

$('#shelf').addEventListener('click', (event) => {
  const btn = event.target && event.target.closest ? event.target.closest('.ing') : null;
  if (btn) tapIngredient(btn.dataset.key);
});

$('#bowl').addEventListener('click', tapBowl);

initGameFrame({
  title: 'Slime Lab',
  emoji: '🧴',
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
