'use strict';

let state = null;

const BEST_KEY = 'best-silly-story';

/* Difficulty = how many blanks the player fills, plus how many word choices each blank offers. */
const DIFFS = {
  easy: { blanks: 6, pool: 4, step: 78 },
  medium: { blanks: 8, pool: 5, step: 64 },
  hard: { blanks: 10, pool: 6, step: 54 }
};

/* Word pools: "emoji word" pairs separated by |. */
const POOL_DATA = {
  adj: { label: 'Adjective', prompt: 'Pick a describing word!', list: '🦄 Sparkly|🐌 Squishy|😴 Sleepy|🍋 Zesty|🧦 Soggy|🚀 Mighty|🤪 Wobbly|🐘 Gigantic' },
  animal: { label: 'Animal', prompt: 'Pick an animal!', list: '🐉 Dragon|🐢 Turtle|🦙 Llama|🐙 Octopus|🦔 Hedgehog|🐸 Frog|🦩 Flamingo|🐿️ Squirrel' },
  thing: { label: 'Thing', prompt: 'Pick a silly thing!', list: '🧦 Sock|🪥 Toothbrush|🎈 Balloon|🌮 Taco|🪩 Disco ball|🥒 Pickle|🧸 Teddy bear|☂️ Umbrella' },
  plural: { label: 'Plural thing', prompt: 'Pick more than one thing!', list: '🥞 Pancakes|👟 Sneakers|🐝 Bees|🎩 Hats|🧁 Cupcakes|⭐ Stars|🦆 Ducks|🧩 Puzzles' },
  place: { label: 'Place', prompt: 'Pick a place!', list: '🏰 Castle|🌋 Volcano|🛁 Bathtub|🌳 Treehouse|🧊 Igloo|🎪 Circus|🌙 Moon|🏝️ Island' },
  verb_ing: { label: 'Action', prompt: 'Pick an action that ends in -ing!', list: '🕺 Dancing|🎤 Singing|🛌 Napping|🍽️ Munching|🤸 Tumbling|🎨 Painting|🐸 Hopping|🤫 Whispering' },
  food: { label: 'Food', prompt: 'Pick a yummy food!', list: '🍕 Pizza|🍩 Donut|🥦 Broccoli|🍦 Ice cream|🌮 Tacos|🫐 Blueberries|🥞 Pancakes|🍫 Chocolate' },
  color: { label: 'Color', prompt: 'Pick a color!', list: '🟣 Purple|🟢 Green|🟠 Orange|🔴 Red|🔵 Blue|🟡 Yellow|🟤 Brown|⚪ Silver' },
  sound: { label: 'Sound', prompt: 'Pick a silly sound!', list: '🎺 Toot|💥 Kaboom|🐽 Snort|🎶 La-la-la|🐮 Moo|🛎️ Ding|🎷 Honk|🐭 Squeak' },
  exclaim: { label: 'Happy shout', prompt: 'Pick a happy shout!', list: '🤯 Wow|😂 Tee-hee|🫢 Oops|🥳 Yippee|😱 Whoa|🙌 Hooray|🤨 Huh|🤩 Amazing' }
};

/* Five story templates, each with 10 blanks: {n} marks a blank, blanks are "category:fallback". */
const STORY_DATA = [
  {
    id: 'pancake-dragon', title: 'The Pancake Dragon', emoji: '🐉🥞',
    text: `Deep inside a very {0} castle on the {1}, there lived the {2} who loved {3} more than anything. Every morning, it started {4} in the kitchen. "Today I will make {5} {6}!" it cheered. When the oven went "{7}", the {8} laughed, shouted "{9}", and shared the feast with everyone.`,
    blanks: 'adj:silly|place:hill|animal:bear|food:pie|verb_ing:humming|adj:fluffy|plural:buns|sound:ding|animal:bear|exclaim:hooray'
  },
  {
    id: 'bathtub-spaceship', title: 'The Bathtub Spaceship', emoji: '🛁🚀',
    text: `One sunny morning, the {0} climbed into a {1} spaceship shaped like a giant {2}. "Blast off to {3}!" shouted the brave pilot. The engines went "{4}" and the rockets started {5}. On {6}, the crew found {7} doing somersaults. They all shouted "{8}" and flew home just in time for {9}.`,
    blanks: 'animal:frog|adj:shiny|thing:teapot|place:Mars|sound:zoom|verb_ing:giggling|place:Jupiter|plural:penguins|exclaim:hooray|food:supper'
  },
  {
    id: 'sock-mystery', title: 'The Great Sock Mystery', emoji: '🧦🕵️',
    text: `Detective {0} was the most {1} detective in all of {2}. One rainy day, a {3} {4} disappeared. "Aha!" said the detective, chewing on a bit of {5}. The clues led to the {6}, where the very {7} suspect was busy {8}. "You did it!" shouted Detective {0}. "Now shout {9} and promise to wash the dishes!"`,
    blanks: 'animal:Llama|adj:clever|place:town|color:red|thing:sock|food:cookie|place:garden|adj:grumpy|verb_ing:snoring|exclaim:oops'
  },
  {
    id: 'moon-picnic', title: 'Picnic on the Moon', emoji: '🌙🧺',
    text: `The {0} family packed a {1} picnic and tumbled into their rocket. "Next stop: the {2}!" they sang while {3} with excitement. When they landed, {4} were everywhere, shouting "{5}". For lunch they ate sandwiches with {6} on top and told jokes about a very {7} {8}. "Best picnic ever!" they cheered. "Let's come back after {9}!"`,
    blanks: 'animal:Bear|adj:tasty|place:beach|verb_ing:skipping|plural:Puppies|sound:woof|food:jam|adj:funny|thing:spoon|food:breakfast'
  },
  {
    id: 'talent-show', title: 'The Zoo Talent Show', emoji: '🦁🎤',
    text: `Welcome to the {0} {1} Talent Show! First up, the {2} will {3} while balancing a {4} {5} on its nose. The judges hold up score cards and cheer "{6}"! Next, the {2} sings a very {7} song about {8} that makes everyone giggle. At the end, the whole crowd shouts "{9}" and dances until the stars come out!`,
    blanks: 'adj:shiny|place:park|animal:Lion|verb_ing:dancing|color:red|thing:hat|exclaim:hooray|adj:jolly|food:pizza|sound:ta-da'
  }
];

/* Turn the compact data above into option lists and blank descriptions (plain data work only). */
const POOLS = {};
Object.keys(POOL_DATA).forEach((key) => {
  const p = POOL_DATA[key];
  POOLS[key] = {
    label: p.label,
    prompt: p.prompt,
    options: p.list.split('|').map((item) => {
      const sp = item.indexOf(' ');
      return { emoji: item.slice(0, sp), word: item.slice(sp + 1) };
    })
  };
});
const STORIES = STORY_DATA.map((s) => ({
  id: s.id,
  title: s.title,
  emoji: s.emoji,
  text: s.text,
  blanks: s.blanks.split('|').map((item) => {
    const c = item.indexOf(':');
    return { cat: item.slice(0, c), fallback: item.slice(c + 1) };
  })
}));

let best = null;
let timers = [];
let runId = 0;

function clearTimers() {
  timers.forEach((t) => clearTimeout(t.id));
  timers = [];
}

/* The single tracked timer helper. Every callback is generation-guarded. */
function later(fn, ms) {
  const gen = state ? state.gen : 0;
  const entry = { id: 0, gen };
  entry.id = setTimeout(() => {
    timers = timers.filter((t) => t !== entry);
    if (!state || state.gen !== gen) return;
    fn();
  }, ms);
  timers.push(entry);
  return entry.id;
}

function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) { return null; }
}

function saveBest() {
  try { localStorage.setItem(BEST_KEY, String(best)); } catch (err) { /* storage may be unavailable */ }
}

function wireOnce() {
  if (wireOnce.done) return;
  wireOnce.done = true;
  $('#read-again-btn').addEventListener('click', readAgain);
  $('#new-story-btn').addEventListener('click', newStory);
}

function pickTemplate() {
  const others = STORIES.filter((t) => t !== state.template);
  state.template = pick(others.length ? others : STORIES);
}

function renderStats() {
  $('#stories').textContent = String(state.stories);
  $('#best').textContent = best === null ? '—' : String(best);
  renderProgress();
}

function renderProgress() {
  const total = state.active.length;
  const shown = state.phase === 'pick' ? Math.min(state.step + 1, total) : total;
  $('#progress').textContent = shown + ' of ' + total;
}

/* Draw the story as word tokens. Unfilled blanks become dashed spaces; a picked word and any
   punctuation attached to its placeholder share one highlight chip, so quotes and periods stay snug. */
function renderStory(hidden) {
  const box = $('#story-text');
  box.innerHTML = '';
  state.wordEls = [];
  if (hidden) box.classList.add('revealing'); else box.classList.remove('revealing');
  state.template.text.split(/\s+/).forEach((raw) => {
    if (!raw) return;
    const word = document.createElement('span');
    word.className = hidden ? 'word' : 'word show';
    let chip = null;
    raw.split(/(\{\d+\})/).forEach((seg) => {
      if (!seg) return;
      const m = seg.match(/^\{(\d+)\}$/);
      if (!m) {
        if (chip) { chip.textContent += seg; return; }
        const txt = document.createElement('span');
        txt.className = 'txt';
        txt.textContent = seg;
        word.appendChild(txt);
        return;
      }
      const fill = state.fills[parseInt(m[1], 10)];
      if (fill) {
        chip = document.createElement('span');
        chip.className = fill.chosen ? 'pick' : 'given';
        chip.textContent = fill.chosen ? fill.emoji + ' ' + fill.word : fill.word;
        word.appendChild(chip);
      } else {
        chip = null;
        const bl = document.createElement('span');
        bl.className = 'blank';
        bl.textContent = '_____';
        word.appendChild(bl);
      }
    });
    box.appendChild(word);
    state.wordEls.push(word);
    if (typeof document.createTextNode === 'function') box.appendChild(document.createTextNode(' '));
  });
}

function renderChoices() {
  if (!state || state.phase !== 'pick') return;
  const idx = state.active[state.step];
  if (idx === undefined) return;
  const blank = state.template.blanks[idx];
  const cat = POOLS[blank.cat];
  const used = state.fills.filter((f) => f && f.chosen).map((f) => f.word);
  const fresh = cat.options.filter((o) => used.indexOf(o.word) < 0);
  const source = fresh.length >= state.cfg.pool ? fresh : cat.options;
  const opts = shuffle(source).slice(0, state.cfg.pool);
  state.options = opts;
  state.choiceEls = [];
  $('#pick-chip').textContent = cat.label;
  $('#pick-prompt').textContent = cat.prompt;
  const wrap = $('#choices');
  wrap.innerHTML = '';
  wrap.className = 'choices count-' + opts.length;
  opts.forEach((o, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice-btn';
    const em = document.createElement('span');
    em.className = 'choice-emoji';
    em.textContent = o.emoji;
    const wd = document.createElement('span');
    wd.className = 'choice-word';
    wd.textContent = o.word;
    btn.appendChild(em);
    btn.appendChild(wd);
    btn.addEventListener('click', () => choose(i));
    wrap.appendChild(btn);
    state.choiceEls.push(btn);
  });
  renderProgress();
}

function choose(i) {
  if (!state || state.phase !== 'pick') return;
  const o = state.options[i];
  if (!o) return;
  state.fills[state.active[state.step]] = { emoji: o.emoji, word: o.word, chosen: true };
  state.step++;
  renderStory(false);
  if (state.step >= state.active.length) beginReveal();
  else renderChoices();
  renderProgress();
}

function beginReveal() {
  state.phase = 'reveal';
  state.step = state.active.length;
  state.options = [];
  state.choiceEls = [];
  $('#pick-panel').classList.add('hidden');
  $('#reveal-actions').classList.add('hidden');
  $('#choices').innerHTML = '';
  renderStory(true);
  animateStory();
}

/* Reveal the story word by word with the single tracked timer helper. */
function animateStory() {
  if (!state) return;
  clearTimers();
  state.phase = 'reveal';
  $('#reveal-actions').classList.add('hidden');
  $('#read-again-btn').disabled = true;
  $('#story-book').classList.remove('finished');
  const words = state.wordEls;
  words.forEach((w) => w.classList.remove('show'));
  const step = state.cfg.step;
  words.forEach((w, i) => { later(() => w.classList.add('show'), 80 + i * step); });
  later(finishReveal, 80 + words.length * step + 380);
}

function finishReveal() {
  if (!state || state.phase !== 'reveal') return;
  state.phase = 'done';
  $('#story-book').classList.add('finished');
  $('#read-again-btn').disabled = false;
  $('#reveal-actions').classList.remove('hidden');
  if (!state.credited) {
    state.credited = true;
    state.stories++;
    if (best === null || state.stories > best) {
      best = state.stories;
      saveBest();
    }
    renderStats();
    if (typeof burstConfetti === 'function') burstConfetti();
  }
}

function readAgain() {
  if (!state || (state.phase !== 'done' && state.phase !== 'reveal')) return;
  animateStory();
}

function newStory() {
  if (!state) return;
  clearTimers();
  pickTemplate();
  startStory();
}

function startStory() {
  const t = state.template;
  const total = t.blanks.length;
  const want = Math.min(state.cfg.blanks, total);
  const active = [];
  if (want >= total) {
    for (let i = 0; i < total; i++) active.push(i);
  } else {
    /* Spread the player's blanks across the whole story; the rest keep gentle default words. */
    for (let i = 0; i < want; i++) active.push(Math.round((i * (total - 1)) / (want - 1)));
  }
  state.active = active;
  state.step = 0;
  state.phase = 'pick';
  state.credited = false;
  state.options = [];
  state.choiceEls = [];
  state.wordEls = [];
  state.fills = t.blanks.map((b, i) => (active.indexOf(i) < 0 ? { emoji: '', word: b.fallback, chosen: false } : null));
  $('#story-title').textContent = t.title;
  $('#story-art').textContent = t.emoji;
  $('#story-book').classList.remove('finished');
  $('#pick-panel').classList.remove('hidden');
  $('#reveal-actions').classList.add('hidden');
  $('#read-again-btn').disabled = true;
  renderStory(false);
  renderChoices();
  renderStats();
}

function init(diff) {
  clearTimers();
  runId++;
  hideModal();
  const key = DIFFS[diff] ? diff : 'easy';
  best = readBest();
  state = {
    gen: runId, diff: key, cfg: DIFFS[key],
    stories: 0, phase: 'pick', template: null, active: [],
    step: 0, fills: [], options: [], choiceEls: [], wordEls: [], credited: false
  };
  wireOnce();
  pickTemplate();
  startStory();
}

initGameFrame({
  title: 'Silly Story',
  emoji: '📖',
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
