'use strict';

/* ============================================================
   Packing Time — pack each trip's checklist into the suitcase
   and leave the silly decoys on the shelf.
   ============================================================ */

const BEST_KEY = 'best-packing-time';

// Each difficulty changes trip count, checklist length, shelf size and spare slots.
const DIFFS = {
  easy:   { trips: 3, need: 3, decoys: 5,  extraSlots: 1 }, //  8 shelf items, 4 slots
  medium: { trips: 4, need: 4, decoys: 8,  extraSlots: 0 }, // 12 shelf items, 4 slots
  hard:   { trips: 5, need: 5, decoys: 11, extraSlots: 0 }  // 16 shelf items, 5 slots
};

// good = things that make sense for the trip. silly = decoys that belong to another kind of day.
const DESTINATIONS = {
  beach: {
    name: 'Beach Day', emoji: '🏖️', note: 'Sun, sand and big waves!',
    good: [
      ['🩱', 'Swimsuit'], ['🧴', 'Sunscreen'], ['🏖️', 'Beach umbrella'], ['🤿', 'Snorkel'],
      ['🩴', 'Flip-flops'], ['🕶️', 'Sunglasses'], ['🪁', 'Kite'], ['⚽', 'Beach ball']
    ],
    silly: [
      ['🥾', 'Snow boots'], ['🛷', 'Sled'], ['⛸️', 'Ice skates'], ['🥽', 'Ski goggles'],
      ['🧤', 'Winter gloves'], ['🧣', 'Cozy scarf'], ['🧢', 'Warm hat'], ['⛷️', 'Skis'],
      ['🧦', 'Wool socks'], ['🧥', 'Puffy coat'], ['🪵', 'Firewood'], ['🍲', 'Camp stew']
    ]
  },
  ski: {
    name: 'Ski Trip', emoji: '⛷️', note: 'Zooming down snowy mountains!',
    good: [
      ['🧤', 'Ski gloves'], ['🧢', 'Warm hat'], ['🥾', 'Snow boots'], ['🥽', 'Ski goggles'],
      ['🧣', 'Cozy scarf'], ['🧦', 'Wool socks'], ['⛷️', 'Skis'], ['🛷', 'Sled']
    ],
    silly: [
      ['🩱', 'Swimsuit'], ['🧴', 'Sunscreen'], ['🩴', 'Flip-flops'], ['🤿', 'Snorkel'],
      ['🏖️', 'Beach umbrella'], ['🕶️', 'Sunglasses'], ['🪁', 'Kite'], ['⚽', 'Beach ball'],
      ['🍉', 'Watermelon'], ['🩳', 'Swim shorts'], ['👒', 'Sun hat'], ['🍦', 'Ice cream']
    ]
  },
  camp: {
    name: 'Camping Trip', emoji: '⛺', note: 'Sleeping under the stars!',
    good: [
      ['⛺', 'Tent'], ['🔦', 'Flashlight'], ['🛏️', 'Sleeping bag'], ['🍿', 'Trail snacks'],
      ['🗺️', 'Map'], ['🧭', 'Compass'], ['🥾', 'Hiking boots'], ['🪵', 'Firewood']
    ],
    silly: [
      ['🏖️', 'Beach umbrella'], ['🤿', 'Snorkel'], ['🩴', 'Flip-flops'], ['🩱', 'Swimsuit'],
      ['🕶️', 'Sunglasses'], ['🧴', 'Sunscreen'], ['🎮', 'Video game'], ['🛋️', 'Couch'],
      ['🛁', 'Bathtub'], ['🍦', 'Ice cream'], ['💻', 'Laptop'], ['📺', 'Television']
    ]
  },
  rain: {
    name: 'Rainy Day', emoji: '🌧️', note: 'Splashing through puddles!',
    good: [
      ['☂️', 'Umbrella'], ['🧥', 'Raincoat'], ['🥾', 'Rain boots'], ['🧦', 'Cozy socks'],
      ['🍪', 'Cookie snack'], ['📖', 'Story book'], ['☕', 'Warm cocoa'], ['🎒', 'Backpack']
    ],
    silly: [
      ['🕶️', 'Sunglasses'], ['🩴', 'Flip-flops'], ['🩱', 'Swimsuit'], ['🤿', 'Snorkel'],
      ['🧴', 'Sunscreen'], ['🏖️', 'Beach umbrella'], ['⛷️', 'Skis'], ['🛷', 'Sled'],
      ['🥽', 'Ski goggles'], ['🧤', 'Ski gloves'], ['👒', 'Sun hat'], ['🪁', 'Kite']
    ]
  }
};
const DEST_KEYS = Object.keys(DESTINATIONS);

let state = null;

// ---------- Small helpers ----------

function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (e) {
    return null;
  }
}

function setText(sel, text) {
  const el = $(sel);
  if (el) el.textContent = text;
}

// Pending animation timers live on state so init() can cancel every one of them.
function clearTimers() {
  if (!state) return;
  (state.timeouts || []).forEach((id) => clearTimeout(id));
  state.timeouts = [];
}

function later(fn, ms) {
  const s = state;
  if (!s) return;
  const id = setTimeout(() => {
    if (state === s) fn();
  }, ms);
  s.timeouts.push(id);
}

function say(text, tone) {
  const el = $('#pack-hint');
  if (!el) return;
  el.textContent = text;
  el.className = 'pack-hint' + (tone ? ' ' + tone : '');
}

function findItem(id) {
  const shelf = state.trip.shelf;
  for (let i = 0; i < shelf.length; i++) {
    if (shelf[i].id === id) return shelf[i];
  }
  return null;
}

// ---------- Trip generation ----------

// Spread destinations so the same one never comes twice in a row.
function makeQueue(count) {
  const queue = [];
  while (queue.length < count) {
    const round = shuffle(DEST_KEYS);
    const last = queue[queue.length - 1];
    if (round.length > 1 && round[0] === last) round.push(round.shift());
    for (let i = 0; i < round.length && queue.length < count; i++) queue.push(round[i]);
  }
  return queue;
}

function makeTrip(key, cfg, used) {
  const dest = DESTINATIONS[key];
  let chosen = [];
  let sig = '';
  for (let attempt = 0; attempt < 30; attempt++) {
    chosen = shuffle(dest.good).slice(0, cfg.need);
    sig = key + ':' + chosen.map((it) => it[1]).sort().join('|');
    if (!used.has(sig)) break; // a repeated destination gets a fresh checklist when possible
  }
  used.add(sig);
  const needed = chosen.map((it, i) => ({ id: key + '-n' + i, emoji: it[0], name: it[1] }));
  const decoys = shuffle(dest.silly).slice(0, cfg.decoys)
    .map((it, i) => ({ id: key + '-d' + i, emoji: it[0], name: it[1] }));
  return {
    destKey: key,
    dest,
    needed,
    shelf: shuffle(needed.concat(decoys)),
    slots: cfg.need + cfg.extraSlots
  };
}

// ---------- Rendering ----------

function updateStatus() {
  if (!state) return;
  setText('#trip-count', Math.min(state.tripIndex + 1, state.trips.length) + '/' + state.trips.length);
  setText('#pack-score', String(state.score));
  setText('#streak', String(state.streak));
  setText('#best', state.best === null ? '—' : String(state.best));
}

function render() {
  const slots = state.trip.slots;

  let slotHtml = '';
  for (let i = 0; i < slots; i++) {
    const item = state.packed[i] ? findItem(state.packed[i]) : null;
    if (!item) {
      slotHtml += '<div class="slot empty">Empty</div>';
    } else {
      const fresh = item.id === state.fresh ? ' pop' : '';
      slotHtml += '<button type="button" class="slot filled' + fresh + '" data-id="' + item.id
        + '" aria-label="Unpack ' + item.name + '"><span class="slot-emoji">' + item.emoji
        + '</span><span class="slot-name">' + item.name + '</span></button>';
    }
  }
  const slotsEl = $('#slots');
  if (slotsEl) slotsEl.innerHTML = slotHtml;
  setText('#slot-count', state.packed.length + '/' + slots);

  const listEl = $('#checklist');
  if (listEl) {
    listEl.innerHTML = state.trip.needed.map((item) => {
      const done = state.packed.indexOf(item.id) !== -1;
      return '<li class="check-item' + (done ? ' done' : '') + '"><span class="ci-box">'
        + (done ? '✅' : '⬜') + '</span><span class="ci-emoji">' + item.emoji
        + '</span><span>' + item.name + '</span></li>';
    }).join('');
  }

  const shelfEl = $('#shelf');
  if (shelfEl) {
    shelfEl.innerHTML = state.trip.shelf.map((item) => {
      const packed = state.packed.indexOf(item.id) !== -1;
      return '<button type="button" class="shelf-item' + (packed ? ' packed' : '') + '" data-id="' + item.id
        + '" aria-pressed="' + packed + '" aria-label="' + (packed ? 'Unpack ' : 'Pack ') + item.name
        + '"><span class="it-emoji">' + item.emoji + '</span><span class="it-name">' + item.name + '</span></button>';
    }).join('');
  }

  state.fresh = null;
  updateStatus();
}

function loadTrip(index) {
  state.tripIndex = index;
  state.trip = state.trips[index];
  state.packed = [];
  state.fresh = null;
  state.tripMistakes = 0;
  state.awaiting = false;
  setText('#dest-emoji', state.trip.dest.emoji);
  setText('#dest-name', state.trip.dest.name);
  setText('#dest-note', state.trip.dest.note);
  setText('#trip-label', 'Trip ' + (index + 1) + ' of ' + state.trips.length);
  const card = $('#dest-card');
  if (card) card.classList.remove('cheer');
  const suitcase = $('#suitcase');
  if (suitcase) suitcase.classList.remove('shake');
  render();
  say('Pack everything on the checklist, then press ✅ Done!', '');
}

// ---------- Packing actions ----------

function shakeCase() {
  const el = $('#suitcase');
  if (!el) return;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
  later(() => el.classList.remove('shake'), 450);
}

function clickShelf(id) {
  if (!state || state.awaiting) return;
  if (state.packed.indexOf(id) !== -1) {
    unpackItem(id);
    return;
  }
  const item = findItem(id);
  if (!item) return;
  if (state.packed.length >= state.trip.slots) {
    shakeCase();
    say('Your suitcase is full! Tap something inside it to take it out first.', 'error');
    return;
  }
  state.packed.push(id);
  state.fresh = id;
  render();
  say('Packed the ' + item.name + '! ' + state.packed.length + ' of ' + state.trip.slots + ' spots filled.', 'good');
}

function unpackItem(id) {
  if (!state || state.awaiting) return;
  const at = state.packed.indexOf(id);
  const item = findItem(id);
  if (at === -1 || !item) return;
  state.packed.splice(at, 1);
  state.fresh = null;
  render();
  say('Took the ' + item.name + ' out of the suitcase. Pick again when you are ready!', '');
}

// ---------- Checking the suitcase ----------

function done() {
  if (!state || state.awaiting) return;
  const trip = state.trip;
  const missing = trip.needed.filter((item) => state.packed.indexOf(item.id) === -1);
  const extras = state.packed.map((id) => findItem(id))
    .filter((item) => item && trip.needed.indexOf(item) === -1);

  if (!missing.length && !extras.length) {
    tripSuccess();
    return;
  }

  // Gentle correction: explain what is off, keep every card, and retry the same trip.
  state.tripMistakes++;
  state.streak = 0;
  state.awaiting = true;
  updateStatus();
  const fmt = (items) => items.map((it) => it.emoji + ' ' + it.name).join(', ');
  let msg;
  if (missing.length && extras.length) {
    msg = 'Almost! You still need: ' + fmt(missing) + '. And these do not belong on this trip: '
      + fmt(extras) + '. Tap the extra things in the suitcase to take them out, then try Done again!';
  } else if (missing.length) {
    msg = 'You packed the right things so far — but you still need: ' + fmt(missing)
      + '. Find them on the shelf and pack them, then try Done again!';
  } else {
    msg = 'You packed everything on the checklist! But these do not belong on this trip: ' + fmt(extras)
      + '. Tap them in the suitcase to take them out, then try Done again!';
  }
  say('Almost there — check the checklist and try again!', 'error');
  showModal('🧳 Almost There!', msg, 'Keep Packing', () => {
    if (state) state.awaiting = false;
  });
}

function tripSuccess() {
  state.awaiting = true;
  state.tripsDone++;
  const perfect = state.tripMistakes === 0;
  let gained = 1;
  if (perfect) {
    state.streak++;
    gained += state.streak; // streak bonus: +1, +2, +3 ...
  } else {
    state.streak = 0;
  }
  state.score += gained;
  updateStatus();
  burstConfetti();

  const dest = state.trip.dest;
  const card = $('#dest-card');
  if (card) {
    card.classList.remove('cheer');
    void card.offsetWidth;
    card.classList.add('cheer');
  }

  if (state.tripsDone >= state.trips.length) {
    win();
    return;
  }
  const detail = perfect
    ? 'Perfect first try! +1 for the trip and +' + state.streak + ' streak bonus.'
    : 'You fixed it and finished! +1 for the trip; the next perfect trip starts a fresh streak.';
  const text = 'You packed everything for ' + dest.name + '! ' + detail
    + ' Score so far: ' + state.score + '.';
  showModal('🎉 ' + dest.emoji + ' ' + dest.name + ' Packed!', text, 'Next Trip ▶', () => {
    if (state) loadTrip(state.tripIndex + 1);
  });
}

function win() {
  const total = state.trips.length;
  const isRecord = state.best === null || state.score > state.best;
  if (isRecord) {
    state.best = state.score;
    try { localStorage.setItem(BEST_KEY, String(state.score)); } catch (e) { /* storage unavailable */ }
  }
  updateStatus();
  const streakBonus = state.score - total;
  const recordLine = isRecord
    ? '🏆 That is a new best score!'
    : 'Your best score is ' + state.best + '.';
  const text = 'All ' + total + ' trips are packed! You scored ' + state.score + ' points: ' + total
    + ' for finishing trips and +' + streakBonus + ' in perfect streak bonuses. ' + recordLine;
  showModal('🌟 Bon Voyage!', text, 'Play Again', () => init(state.difficulty));
}

// ---------- Reset / entry point ----------

function init(diff) {
  clearTimers();
  const key = Object.prototype.hasOwnProperty.call(DIFFS, diff) ? diff : 'easy';
  const cfg = DIFFS[key];
  const used = new Set();
  state = {
    difficulty: key,
    cfg,
    trips: makeQueue(cfg.trips).map((destKey) => makeTrip(destKey, cfg, used)),
    tripIndex: 0,
    trip: null,
    packed: [],
    fresh: null,
    tripMistakes: 0,
    tripsDone: 0,
    score: 0,
    streak: 0,
    awaiting: false,
    best: readBest(),
    timeouts: []
  };
  hideModal();
  loadTrip(0);
}

function onSlotsClick(e) {
  if (!e || !e.target || typeof e.target.closest !== 'function') return;
  const btn = e.target.closest('.slot.filled');
  if (btn) unpackItem(btn.getAttribute('data-id'));
}

function onShelfClick(e) {
  if (!e || !e.target || typeof e.target.closest !== 'function') return;
  const btn = e.target.closest('.shelf-item');
  if (btn) clickShelf(btn.getAttribute('data-id'));
}

[['#slots', onSlotsClick], ['#shelf', onShelfClick], ['#done-btn', done]].forEach((pair) => {
  const el = $(pair[0]);
  if (el && typeof el.addEventListener === 'function') el.addEventListener('click', pair[1]);
});

initGameFrame({
  title: 'Packing Time',
  emoji: '🧳',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.difficulty : 'easy')
});

init('easy');
