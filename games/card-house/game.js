'use strict';

/* Card House — a calm, strategic stacking puzzle (no timers in play).
   Pick a card from the hand, place it in a pyramid slot, and watch the wobble meter.
   weight x layerHeight adds wobble; long cards on the base calm it by 2; a card that
   is too long for its layer adds +25. Wobble 100% topples the house. */

const BEST_KEY = 'best-card-house';
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = [
  { suit: '♠', red: false }, { suit: '♥', red: true },
  { suit: '♣', red: false }, { suit: '♦', red: true }
];
const ROW_SLOTS = [3, 2, 1, 1, 1, 1];          // base, middle, top, then extra top rows
const LEN_LABEL = { short: 'Short', normal: 'Normal', long: 'Long' };
const LEN_RULE = { 0: 'any length', 1: 'short or normal', 2: 'short only' };
const DIFFS = {
  easy:   { rows: 2, cap: 6, weights: [1, 1, 1, 2, 2, 3], lengths: ['short', 'short', 'short', 'normal', 'normal', 'long'] },
  medium: { rows: 3, cap: 6, weights: [1, 1, 2, 2, 2, 3], lengths: ['short', 'short', 'normal', 'normal', 'long', 'long'] },
  hard:   { rows: 4, cap: 6, weights: [1, 2, 2, 3, 3, 3], lengths: ['short', 'normal', 'normal', 'normal', 'long', 'long'] }
};

let state = null;
let collapseTimer = null;

/* ---------- storage + small helpers ---------- */
function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) { return null; }
}

function saveBest() {
  if (state.best === null || state.score > state.best) {
    state.best = state.score;
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (err) { /* storage may be blocked */ }
  }
}

function setText(id, text) { const el = $('#' + id); if (el) el.textContent = text; }

// 0 = BASE (any length), 1 = MIDDLE (short or normal), 2 = TOP (short only)
function ruleFor(row) { return row === 0 ? 0 : row === 1 ? 1 : 2; }
function allowed(row, length) {
  const rule = ruleFor(row);
  return rule === 0 || (rule === 1 ? length !== 'long' : length === 'short');
}
function layerName(row) { return row === 0 ? 'BASE' : row === 1 ? 'MIDDLE' : 'TOP'; }

function say(text, kind) {
  state.tip = { text: text, kind: kind || 'info' };
}

/* ---------- cards + slots ---------- */
function makeCard() {
  const cfg = DIFFS[state.diff];
  const suit = pick(SUITS);
  return {
    id: state.nextCard++, rank: pick(RANKS), suit: suit.suit, red: suit.red,
    weight: pick(cfg.weights), length: pick(cfg.lengths)
  };
}

function fillHand() {
  state.hand = [];
  for (let i = 0; i < 5; i++) state.hand.push(makeCard());
}

function buildSlots() {
  state.slots = [];
  for (let r = 0; r < state.target; r++) {
    for (let c = 0; c < ROW_SLOTS[r]; c++) state.slots.push({ row: r, col: c, card: null });
  }
}

function countRows() {
  let done = 0;
  for (let r = 0; r < state.target; r++) {
    const filled = state.slots.filter((s) => s.row === r && s.card).length;
    if (filled === ROW_SLOTS[r]) done++;
  }
  return done;
}

function cardFace(card) {
  return '<span class="pcard-face"><span class="pcard-rank">' + card.rank + '</span>' +
    '<span class="pcard-suit">' + card.suit + '</span></span>' +
    '<span class="pcard-stats"><span class="pcard-weight" title="Weight">' + '⬤'.repeat(card.weight) + '</span>' +
    '<span class="pcard-len">' + LEN_LABEL[card.length] + '</span></span>';
}

/* ---------- rendering ---------- */
function renderHouse() {
  const house = $('#house');
  if (!house) return;
  let html = '';
  for (let r = state.target - 1; r >= 0; r--) {
    const rule = ruleFor(r);
    html += '<div class="layer layer-' + r + '"><div class="layer-info"><span class="layer-name">' +
      layerName(r) + '</span><span class="layer-rule">' + LEN_RULE[rule] + '</span></div><div class="layer-slots">';
    state.slots.forEach((slot, i) => {
      if (slot.row !== r) return;
      if (slot.card) {
        html += '<div class="slot filled" data-slot="' + i + '"><div class="pcard len-' + slot.card.length +
          (slot.card.red ? ' red' : '') + '" role="img" aria-label="' + slot.card.rank + slot.card.suit + ', weight ' +
          slot.card.weight + ', ' + LEN_LABEL[slot.card.length] + '">' + cardFace(slot.card) + '</div></div>';
      } else {
        html += '<button type="button" class="slot empty' + (state.selectedSlot === i ? ' selected' : '') +
          '" data-slot="' + i + '" aria-label="Empty ' + layerName(r) + ' slot ' + (slot.col + 1) + '">＋</button>';
      }
    });
    html += '</div></div>';
  }
  house.innerHTML = html;
  house.className = 'house' + (!state.collapsing && state.wobble >= 70 ? ' wobbly' : '') + (state.collapsing ? ' collapsing' : '');
  if (state.collapsing) {
    $$('#house .pcard').forEach((el, i) => {
      el.style.setProperty('--tx', ((i % 2 ? 1 : -1) * (28 + (i * 29) % 70)) + 'px');
      el.style.setProperty('--ty', (120 + (i * 37) % 90) + 'px');
      el.style.setProperty('--rot', ((i % 2 ? -1 : 1) * (24 + (i * 23) % 70)) + 'deg');
    });
  }
}

function renderHand() {
  const hand = $('#hand');
  if (!hand) return;
  let html = '';
  state.hand.forEach((card) => {
    const selected = state.selectedCard === card.id;
    html += '<button type="button" class="pcard hand-card len-' + card.length + (card.red ? ' red' : '') +
      (selected ? ' selected' : '') + '" data-card="' + card.id + '" aria-pressed="' + selected +
      '" aria-label="' + card.rank + card.suit + ', weight ' + card.weight + ', ' + LEN_LABEL[card.length] + '">' +
      cardFace(card) + '</button>';
  });
  hand.innerHTML = html;
}

function renderStatus() {
  setText('rows', state.rowsBuilt + '/' + state.target);
  setText('wobble', state.wobble + '%');
  setText('hand-count', String(state.hand.length));
  setText('score', String(state.score));
  setText('best', state.best === null ? '—' : String(state.best));
  setText('house-num', String(state.houseNum));
  setText('goal', String(state.target));
  const fill = $('#wobble-fill'), meter = $('#wobble-meter');
  if (fill) {
    fill.style.width = state.wobble + '%';
    fill.className = 'wobble-fill' + (state.wobble >= 80 ? ' danger' : state.wobble >= 50 ? ' warn' : '');
  }
  if (meter) meter.setAttribute('aria-valuenow', String(state.wobble));
}

function render() {
  if (!state) return;
  renderHouse();
  renderHand();
  renderStatus();
  const tipEl = $('#tip');
  if (tipEl) {
    tipEl.textContent = state.tip.text;
    tipEl.className = 'tip' + (state.tip.kind !== 'info' ? ' ' + state.tip.kind : '');
  }
}

/* ---------- setup ---------- */
function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  clearTimeout(collapseTimer);
  collapseTimer = null;
  const cfg = DIFFS[key];
  state = {
    diff: key, target: cfg.rows, cap: cfg.cap, houseNum: 1, wobble: 0, rowsBuilt: 0,
    score: 0, best: readBest(), hand: [], slots: [], nextCard: 1, selectedCard: null,
    selectedSlot: -1, over: false, collapsing: false, busy: false, tip: { text: '', kind: 'info' }
  };
  fillHand();
  buildSlots();
  hideModal();
  say('House 1: fill ' + state.target + ' rows. Pick a card, then tap an empty ＋ slot.', 'info');
  render();
}

/* ---------- player actions ---------- */
function selectCard(id) {
  if (!state || state.over || state.collapsing || state.busy) return;
  if (state.selectedSlot >= 0) { placeCard(id, state.selectedSlot); return; }
  state.selectedCard = state.selectedCard === id ? null : id;
  if (state.selectedCard !== null) {
    say('Nice pick! Now tap an empty ＋ slot — or tap a slot first next time.', 'info');
  } else {
    say('Card put back in your hand. Tap a card when you are ready.', 'info');
  }
  render();
}

function selectSlot(index) {
  if (!state || state.over || state.collapsing || state.busy) return;
  const slot = state.slots[index];
  if (!slot) return;
  if (slot.card) {
    if (state.selectedCard !== null) { say('That slot is full — pick an empty ＋ slot.', 'warn'); render(); }
    return;
  }
  if (state.selectedCard !== null) { placeCard(state.selectedCard, index); return; }
  state.selectedSlot = state.selectedSlot === index ? -1 : index;
  if (state.selectedSlot >= 0) {
    say('Slot ready! Now tap a card in your hand to place it here.', 'info');
  } else {
    say('Slot unselected. Tap a card or an empty ＋ slot to continue.', 'info');
  }
  render();
}

function placeCard(cardId, slotIndex) {
  if (!state || state.over || state.collapsing || state.busy) return;
  const hi = state.hand.findIndex((c) => c.id === cardId);
  const slot = state.slots[slotIndex];
  if (hi < 0 || !slot || slot.card) return;
  const card = state.hand[hi];
  const row = slot.row;

  // wobble = weight x layer height; long cards on the base calm the wobble by 2
  let added = card.weight * (row + 1);
  if (row === 0 && card.length === 'long') added = Math.max(0, added - 2);
  const mismatched = !allowed(row, card.length);
  if (mismatched) added += 25; // too long for this layer: warning + extra wobble

  slot.card = card;
  state.wobble = Math.min(100, state.wobble + added);
  state.hand.splice(hi, 1);
  state.hand.push(makeCard());
  state.selectedCard = null;
  state.selectedSlot = -1;
  state.rowsBuilt = countRows();

  if (mismatched) {
    say('⚠️ ' + card.rank + card.suit + ' is too long for the ' + layerName(row) + '! +' + added + ' wobble.', 'warn');
  } else if (row === 0 && card.length === 'long') {
    say('🪵 ' + card.rank + card.suit + ' lies flat on the BASE — long cards calm the wobble! +' + added + ' wobble.', 'good');
  } else {
    say(card.rank + card.suit + ' placed on the ' + layerName(row) + ': +' + added + ' wobble.', 'info');
  }

  if (state.wobble >= 100) { collapse(); return; }
  if (state.rowsBuilt >= state.target) { houseComplete(); return; }
  render();
}

/* ---------- house complete / tumbling ---------- */
function houseComplete() {
  state.busy = true;
  state.selectedCard = null;
  state.selectedSlot = -1;
  const stability = 100 - state.wobble;
  const award = state.target + stability; // rows + stability bonus (100 - wobble)
  state.score += award;
  saveBest();
  burstConfetti();
  const last = state.target >= state.cap;
  say('🎉 House complete! You earned ' + award + ' points.', 'good');
  render();
  showModal('🏠 House complete!',
    'You stacked ' + state.target + ' rows with ' + state.wobble + '% wobble. House score = ' + state.target +
    ' rows + ' + stability + ' stability = ' + award + '! Total this run: ' + state.score + '. ' +
    (last ? 'This house is at the tallest height — build another to polish your score.' : 'Next comes a taller house: +1 row!'),
    'Next house →', nextHouse);
}

function nextHouse() {
  if (!state || !state.busy || state.collapsing) return;
  state.houseNum++;
  state.target = Math.min(state.cap, state.target + 1);
  state.wobble = 0;
  state.rowsBuilt = 0;
  state.busy = false;
  state.selectedCard = null;
  state.selectedSlot = -1;
  fillHand();
  buildSlots();
  say('House ' + state.houseNum + ' needs ' + state.target + ' rows. Take your time — long and light cards make a steady base!', 'info');
  render();
}

function collapse() {
  state.collapsing = true;
  state.selectedCard = null;
  state.selectedSlot = -1;
  // In a tumbled house only the rows you finished count toward the run's score.
  state.score += state.rowsBuilt;
  saveBest();
  say('Uh-oh, the house is wobbling too much!', 'warn');
  render();
  clearTimeout(collapseTimer);
  collapseTimer = setTimeout(finishCollapse, 1000);
}

function finishCollapse() {
  collapseTimer = null;
  if (!state || !state.collapsing) return;
  state.collapsing = false;
  state.over = true;
  state.busy = false;
  render();
  showModal('🃏 Timber — the house toppled!',
    'Your house tumbled at 100% wobble after ' + state.rowsBuilt + ' finished row' + (state.rowsBuilt === 1 ? '' : 's') +
    ' this house. This run scores ' + state.score + ' point' + (state.score === 1 ? '' : 's') +
    ' (best: ' + (state.best === null ? '—' : state.best) + '). Tip: short cards up high, long light cards on the base, and avoid +25 mismatches!',
    'Build again', () => init(state.diff));
}

/* ---------- events + boot ---------- */
const handEl = $('#hand'), houseEl = $('#house');
if (handEl) {
  handEl.addEventListener('click', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-card]') : null;
    if (el) selectCard(Number(el.getAttribute('data-card')));
  });
}
if (houseEl) {
  houseEl.addEventListener('click', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-slot]') : null;
    if (el) selectSlot(Number(el.getAttribute('data-slot')));
  });
}

initGameFrame({
  title: 'Card House',
  emoji: '🏠',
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
