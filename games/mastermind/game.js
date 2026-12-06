'use strict';

/* Mastermind — crack the secret color code using black / white peg hints. */

const DIFFS = {
  easy: { pegs: 3, colors: 5, tries: 8 },
  medium: { pegs: 4, colors: 6, tries: 10 },
  hard: { pegs: 5, colors: 7, tries: 12 }
};

const COLORS = [
  { name: 'Cherry', css: '#ff6b6b', dark: '#c92a2a' },
  { name: 'Ocean', css: '#4dabf7', dark: '#1864ab' },
  { name: 'Sun', css: '#ffd43b', dark: '#e67700' },
  { name: 'Leaf', css: '#51cf66', dark: '#2b8a3e' },
  { name: 'Grape', css: '#b197fc', dark: '#6741d9' },
  { name: 'Orange', css: '#ffa94d', dark: '#d9480f' },
  { name: 'Bubblegum', css: '#ff8fab', dark: '#c2255c' }
];

const BEST_KEY = 'best-mastermind';

let state = null;

function blankRow(n) {
  return new Array(n).fill(null);
}

function randomSecret(pegs, colors) {
  const out = [];
  for (let i = 0; i < pegs; i++) out.push(randInt(0, colors - 1));
  return out;
}

/* Standard Mastermind feedback with duplicate colors. */
function evaluateGuess(secret, guess) {
  let blacks = 0;
  const secretLeft = [];
  const guessLeft = [];
  for (let i = 0; i < secret.length; i++) {
    if (secret[i] === guess[i]) blacks++;
    else {
      secretLeft.push(secret[i]);
      guessLeft.push(guess[i]);
    }
  }
  let whites = 0;
  for (let i = 0; i < guessLeft.length; i++) {
    const at = secretLeft.indexOf(guessLeft[i]);
    if (at !== -1) {
      whites++;
      secretLeft.splice(at, 1);
    }
  }
  return { blacks, whites };
}

function makePeg(colorIndex, extraClass) {
  const peg = document.createElement('span');
  peg.className = 'mm-peg ' + (extraClass || '');
  if (colorIndex !== null && colorIndex !== undefined) {
    peg.style.setProperty('--peg', COLORS[colorIndex].css);
    peg.style.setProperty('--peg-dark', COLORS[colorIndex].dark);
    peg.classList.add('filled');
    peg.title = COLORS[colorIndex].name;
  }
  return peg;
}

function renderBoard() {
  const board = $('#board');
  board.innerHTML = '';
  const totalRows = state.tries;

  for (let row = 0; row < totalRows; row++) {
    const rowEl = document.createElement('div');
    rowEl.className = 'mm-row';
    const historyEntry = state.history[row];
    if (historyEntry) rowEl.classList.add('done');
    if (!historyEntry && row === state.history.length) rowEl.classList.add('current');

    const label = document.createElement('span');
    label.className = 'mm-row-num';
    label.textContent = String(row + 1);
    rowEl.appendChild(label);

    const guessWrap = document.createElement('div');
    guessWrap.className = 'mm-guess';
    const rowPegs = historyEntry ? historyEntry.pegs : (row === state.history.length ? state.current : blankRow(state.pegs));
    for (let slot = 0; slot < state.pegs; slot++) {
      if (historyEntry) {
        const peg = makePeg(rowPegs[slot], '');
        peg.classList.add('pegged');
        peg.style.animationDelay = (slot * 60) + 'ms';
        guessWrap.appendChild(peg);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mm-slot';
        btn.dataset.slot = String(slot);
        btn.setAttribute('aria-label', 'Slot ' + (slot + 1));
        const value = rowPegs[slot];
        if (value !== null && value !== undefined) {
          const peg = makePeg(value, '');
          btn.appendChild(peg);
        } else {
          const dot = document.createElement('span');
          dot.className = 'mm-empty';
          dot.textContent = '·';
          btn.appendChild(dot);
        }
        btn.addEventListener('click', () => setSlot(slot));
        guessWrap.appendChild(btn);
      }
    }
    rowEl.appendChild(guessWrap);

    const feedback = document.createElement('div');
    feedback.className = 'mm-feedback';
    if (historyEntry) {
      const blacks = historyEntry.blacks;
      const whites = historyEntry.whites;
      for (let i = 0; i < blacks; i++) {
        const dot = document.createElement('span');
        dot.className = 'mm-result black';
        dot.textContent = '●';
        dot.style.animationDelay = (i * 70) + 'ms';
        feedback.appendChild(dot);
      }
      for (let i = 0; i < whites; i++) {
        const dot = document.createElement('span');
        dot.className = 'mm-result white';
        dot.textContent = '○';
        dot.style.animationDelay = ((blacks + i) * 70) + 'ms';
        feedback.appendChild(dot);
      }
      if (!blacks && !whites) {
        const dot = document.createElement('span');
        dot.className = 'mm-result none';
        dot.textContent = '✕';
        feedback.appendChild(dot);
      }
    }
    rowEl.appendChild(feedback);
    board.appendChild(rowEl);

    if (row === state.history.length && state.history.length < totalRows) {
      rowEl.scrollIntoView && rowEl.scrollIntoView({ block: 'nearest' });
    }
  }

  renderSecret();
}

function renderSecret() {
  const wrap = $('#secret');
  wrap.innerHTML = '';
  const revealed = state.over;
  for (let i = 0; i < state.pegs; i++) {
    const peg = makePeg(revealed ? state.secret[i] : null, revealed ? 'revealed' : 'unknown');
    if (!revealed) peg.textContent = '?';
    wrap.appendChild(peg);
  }
}

function renderPalette() {
  const palette = $('#palette');
  if (palette.childElementCount === state.colors) {
    Array.prototype.forEach.call(palette.children, (btn, i) => {
      btn.classList.toggle('selected', i === state.selected);
      btn.setAttribute('aria-pressed', String(i === state.selected));
    });
    return;
  }
  palette.innerHTML = '';
  for (let i = 0; i < state.colors; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mm-swatch';
    btn.dataset.color = String(i);
    btn.style.setProperty('--peg', COLORS[i].css);
    btn.style.setProperty('--peg-dark', COLORS[i].dark);
    btn.setAttribute('aria-label', COLORS[i].name);
    btn.setAttribute('aria-pressed', String(i === state.selected));
    if (i === state.selected) btn.classList.add('selected');
    btn.addEventListener('click', () => selectColor(i));
    palette.appendChild(btn);
  }
}

function selectColor(i) {
  state.selected = i;
  renderPalette();
  $('#message').textContent = COLORS[i].name + ' selected!';
}

function setSlot(slot) {
  if (state.over) return;
  state.current[slot] = state.selected;
  renderBoard();
  $('#message').textContent = 'Now press Check when your guess is ready.';
}

function updateStats() {
  $('#tries').textContent = String(state.history.length);
  $('#limit').textContent = String(state.tries);
  $('#peg-count').textContent = String(state.pegs);
  $('#best').textContent = state.best === null ? '—' : String(state.best);
}

function submitGuess() {
  if (state.over) return;
  if (state.current.indexOf(null) !== -1) {
    shakeCurrentRow();
    $('#message').textContent = 'Fill every slot first!';
    return;
  }
  const guess = state.current.slice();
  const result = evaluateGuess(state.secret, guess);
  state.history.push({ pegs: guess, blacks: result.blacks, whites: result.whites });
  state.current = blankRow(state.pegs);
  updateStats();
  renderBoard();

  if (result.blacks === state.pegs) {
    finish(true);
    return;
  }
  if (state.history.length >= state.tries) {
    finish(false);
    return;
  }
  $('#message').textContent = result.blacks + ' black · ' + result.whites + ' white — keep going!';
}

function shakeCurrentRow() {
  const rows = $$('.mm-row.current');
  if (!rows.length) return;
  rows[0].classList.remove('shake');
  void rows[0].offsetWidth;
  rows[0].classList.add('shake');
}

function finish(win) {
  state.over = true;
  renderBoard();
  renderSecret();
  $('#hint-btn').disabled = true;
  if (win) {
    const used = state.history.length;
    if (state.best === null || used < state.best) {
      state.best = used;
      localStorage.setItem(BEST_KEY, String(used));
    }
    updateStats();
    burstConfetti();
    showModal('🎉 You cracked it!', 'Solved the secret code in ' + used + ' guess' + (used === 1 ? '' : 'es') + '! Fancy another challenge?', 'Play Again', () => init(state.diff));
  } else {
    showModal('💥 Out of guesses!', 'The secret code is revealed at the top. Try a new code and look for patterns!', 'Try Again', () => init(state.diff));
  }
}

function useHint() {
  if (state.over || state.hintUsed) return;
  const wrongSlots = [];
  for (let i = 0; i < state.pegs; i++) {
    if (state.current[i] !== state.secret[i]) wrongSlots.push(i);
  }
  if (!wrongSlots.length) return;
  const slot = pick(wrongSlots);
  state.current[slot] = state.secret[slot];
  state.hintUsed = true;
  $('#hint-btn').disabled = true;
  renderBoard();
  $('#message').textContent = '💡 One peg was revealed — that slot is now correct!';
}

function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  const bestRaw = parseInt(localStorage.getItem(BEST_KEY), 10);
  state = {
    diff: key,
    pegs: cfg.pegs,
    colors: cfg.colors,
    tries: cfg.tries,
    secret: randomSecret(cfg.pegs, cfg.colors),
    current: blankRow(cfg.pegs),
    history: [],
    selected: 0,
    hintUsed: false,
    over: false,
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : null
  };
  hideModal();
  $('#hint-btn').disabled = false;
  $('#message').textContent = 'Pick a color, fill the slots, then press Check!';
  renderPalette();
  renderBoard();
  updateStats();
}

function onKey(event) {
  if (!state) return;
  if (event.key === 'Enter') { submitGuess(); return; }
  if (event.key === 'Backspace') {
    for (let i = state.pegs - 1; i >= 0; i--) {
      if (state.current[i] !== null) { state.current[i] = null; renderBoard(); break; }
    }
    return;
  }
  const n = parseInt(event.key, 10);
  if (n >= 1 && n <= state.colors) selectColor(n - 1);
}

initGameFrame({
  title: 'Mastermind',
  difficulties: [
    { value: 'easy', label: 'Easy · 3 pegs' },
    { value: 'medium', label: 'Medium · 4 pegs' },
    { value: 'hard', label: 'Hard · 5 pegs' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

$('#submit-btn').addEventListener('click', submitGuess);
$('#clear-btn').addEventListener('click', () => {
  if (!state || state.over) return;
  state.current = blankRow(state.pegs);
  renderBoard();
  $('#message').textContent = 'Cleared — start a fresh guess.';
});
$('#hint-btn').addEventListener('click', useHint);
document.addEventListener('keydown', onKey);

init('easy');
