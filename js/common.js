/* ============================================================
   Kids Game Land — Shared helpers for all games
   ============================================================ */
'use strict';

// ---------- DOM helpers ----------
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

// ---------- Random helpers ----------
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// ---------- Private-mode / sandboxed storage guard ----------
// Many games read/write high scores without try/catch. In private browsing or
// sandboxed iframes, localStorage throws SecurityError and would stop the game
// on boot. Swallow only storage-access / quota errors, keep everything else.
if (typeof Storage !== 'undefined' && !Object.prototype.hasOwnProperty.call(Storage.prototype, '_kglGuarded')) {
  ['getItem', 'setItem', 'removeItem'].forEach((method) => {
    const original = Storage.prototype[method];
    Object.defineProperty(Storage.prototype, method, {
      configurable: true,
      writable: true,
      value: function (...args) {
      try {
        return original.apply(this, args);
      } catch (err) {
        if (err && (err.name === 'SecurityError' || err.name === 'QuotaExceededError')) return null;
        throw err;
      }
      }
    });
  });
  Object.defineProperty(Storage.prototype, '_kglGuarded', { value: true });
}

// ---------- Confetti ----------
function burstConfetti() {
  const colors = ['#ff7e67', '#ffd166', '#06d6a0', '#4cc9f0', '#9b7edb', '#f47ba1'];
  for (let i = 0; i < 45; i++) {
    const piece = document.createElement('div');
    piece.className = 'confetti-piece';
    piece.style.left = Math.random() * 100 + 'vw';
    piece.style.background = pick(colors);
    piece.style.animationDuration = (1.2 + Math.random() * 1.3).toFixed(2) + 's';
    piece.style.animationDelay = (Math.random() * 0.4).toFixed(2) + 's';
    document.body.appendChild(piece);
    setTimeout(() => piece.remove(), 3200);
  }
}

// ---------- Game frame init ----------
/**
 * options = {
 *   title: string,
 *   emoji: string,
 *   difficulties: [{value, label}] (leave empty to hide the selector),
 *   defaultDifficulty: string,
 *   onDifficulty: fn(value),
 *   onRestart: fn()
 * }
 */
function initGameFrame(options = {}) {
  const { title, emoji = '', difficulties = [], difficulty = [], defaultDifficulty, onDifficulty, onRestart } = options;
  const diffs = (difficulties.length ? difficulties : difficulty).map((d) => (
    typeof d === 'string'
      ? { value: d, label: d.charAt(0).toUpperCase() + d.slice(1) }
      : {
        value: d.value !== undefined ? d.value : d.key,
        label: d.label || d.value || d.key,
        default: !!d.default
      }
  ));

  document.title = (emoji ? emoji + ' ' : '') + title + ' · Kids Game Land';
  const titleEl = $('#game-title');
  if (titleEl) titleEl.textContent = (emoji ? emoji + ' ' : '') + title;

  // Announce score/status and message updates to screen readers across games.
  $$('.status-bar, #message, #feedback, #banner, #toast, #status, #msg, .message, .feedback, .toast')
    .forEach((el) => {
      if (!el.hasAttribute('aria-live')) el.setAttribute('aria-live', 'polite');
      const isStatus = el.classList.contains('status-bar')
        || /^(status|message|feedback|banner|toast)$/.test(el.id);
      if (isStatus && !el.hasAttribute('role')) {
        el.setAttribute('role', 'status');
      }
    });

  // Difficulty selector (accepts both `difficulties` and legacy `difficulty`)
  const wrap = $('#difficulty-wrap');
  if (wrap) {
    if (diffs.length > 1) {
      const sel = document.createElement('select');
      sel.className = 'difficulty-select';
      diffs.forEach((d) => {
        const opt = document.createElement('option');
        opt.value = d.value;
        opt.textContent = d.label;
        sel.appendChild(opt);
      });
      const marked = diffs.find((d) => d.default);
      sel.value = defaultDifficulty || (marked ? marked.value : diffs[0].value);
      sel.addEventListener('change', () => { if (onDifficulty) onDifficulty(sel.value); });
      wrap.appendChild(sel);
    } else {
      wrap.remove();
    }
  }

  // Restart button
  const restartBtn = $('#restart-btn');
  if (restartBtn) restartBtn.addEventListener('click', () => {
    // A modal overlay would otherwise keep covering the board after a restart.
    if (typeof window.hideModal === 'function') window.hideModal();
    if (onRestart) onRestart();
  });

  // Optional pause control (opt-in via `pausable: true`). It only flips
  // `document.body.dataset.paused` and announces it; each game decides what
  // its own countdown/animation timers do with that flag.
  if (options.pausable) {
    const controls = document.querySelector('.header-controls');
    if (controls) {
      const pauseBtn = document.createElement('button');
      pauseBtn.type = 'button';
      pauseBtn.className = 'btn pause-btn';
      const paint = () => {
        const paused = document.body.dataset.paused === '1';
        pauseBtn.textContent = paused ? '▶ Resume' : '⏸ Pause';
        pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
      };
      pauseBtn.addEventListener('click', () => {
        const paused = document.body.dataset.paused !== '1';
        document.body.dataset.paused = paused ? '1' : '';
        paint();
        window.dispatchEvent(new CustomEvent('game-pause', { detail: { paused } }));
      });
      paint();
      controls.appendChild(pauseBtn);
    }
  }

  // Modal helpers — guarded because a few standalone pages have no #modal markup.
  let modalReturnFocus = null;
  let modalKeyHandler = null;
  window.showModal = (title, text = '', btnText = 'Play Again', onPlayAgain) => {
    // Tolerate legacy calls that passed the restart callback in the btnText slot.
    if (typeof btnText === 'function' && onPlayAgain === undefined) {
      onPlayAgain = btnText;
      btnText = 'Play Again';
    }
    const modal = $('#modal');
    if (!modal) return;
    const heading = $('#modal-title');
    const body = $('#modal-text');
    const btn = $('#modal-btn');
    if (heading) heading.textContent = title;
    if (body) body.textContent = text;
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    if (heading) modal.setAttribute('aria-labelledby', 'modal-title');
    if (body) modal.setAttribute('aria-describedby', 'modal-text');
    if (btn) {
      btn.textContent = btnText;
      btn.onclick = () => { hideModal(); if (onPlayAgain) onPlayAgain(); };
    }
    modalReturnFocus = document.activeElement || null;
    modal.classList.remove('hidden');
    if (btn && typeof btn.focus === 'function') btn.focus();
    if (typeof document.addEventListener === 'function') {
      if (modalKeyHandler) document.removeEventListener('keydown', modalKeyHandler);
      modalKeyHandler = (e) => {
        if (modal.classList.contains('hidden')) return;
        if (e.key === 'Escape') { e.preventDefault(); hideModal(); }
        else if (e.key === 'Tab' && btn) { e.preventDefault(); btn.focus(); }
      };
      document.addEventListener('keydown', modalKeyHandler);
    }
  };
  window.hideModal = () => {
    const modal = $('#modal');
    if (!modal) return;
    modal.classList.add('hidden');
    if (modalKeyHandler && typeof document.removeEventListener === 'function') {
      document.removeEventListener('keydown', modalKeyHandler);
      modalKeyHandler = null;
    }
    const back = modalReturnFocus;
    modalReturnFocus = null;
    if (back && back.isConnected !== false && typeof back.focus === 'function') back.focus();
  };
}

// ---------- Expose globals ----------
window.$ = $;
window.$$ = $$;
window.randInt = randInt;
window.pick = pick;
window.shuffle = shuffle;
window.burstConfetti = burstConfetti;
window.initGameFrame = initGameFrame;

// ---------- Same speed on every screen ----------
// Many games move a fixed step per animation frame, so on a 120Hz screen they
// ran twice as fast. Hand out frames at 60 a second at most.
(() => {
  const native = window.requestAnimationFrame;
  if (typeof native !== 'function') return;
  const FRAME = 1000 / 60;
  const waiting = new Map();
  let nextId = 1;
  let due = 0;
  let scheduled = false;
  const pump = () => {
    if (scheduled) return;
    scheduled = true;
    native.call(window, tick);
  };
  const tick = (now) => {
    scheduled = false;
    if (now < due - 3) return pump(); // too early: skip this screen refresh
    due = now - due > 100 ? now + FRAME : due + FRAME;
    const batch = [...waiting.keys()];
    batch.forEach((id) => {
      const run = waiting.get(id);
      if (!run) return;
      waiting.delete(id);
      try { run(now); } catch (error) { setTimeout(() => { throw error; }, 0); }
    });
    if (waiting.size) pump();
  };
  window.requestAnimationFrame = (callback) => {
    const id = nextId++;
    waiting.set(id, callback);
    pump();
    return id;
  };
  window.cancelAnimationFrame = (id) => { waiting.delete(id); };
})();

// ---------- Sounds, big-screen fit, frame extras ----------
// Wrapped so these names never clash with a game's own.
(() => {
const SOUND_KEY = 'kgl.sound';
let soundOn = true;
let audioCtx = null;
try { soundOn = localStorage.getItem(SOUND_KEY) !== 'off'; } catch (e) { /* private mode */ }

function sfx(kind) {
  if (!soundOn) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  // [frequency, start, length, volume, wave]
  const notes = {
    tap: [[520, 0, 0.05, 0.05, 'triangle']],
    slice: [[900, 0, 0.07, 0.07, 'sawtooth'], [420, 0.03, 0.09, 0.08, 'triangle']],
    good: [[660, 0, 0.1, 0.08, 'triangle'], [880, 0.08, 0.14, 0.08, 'triangle']],
    bad: [[220, 0, 0.16, 0.09, 'square'], [165, 0.1, 0.2, 0.07, 'square']],
    win: [[523, 0, 0.18, 0.09, 'triangle'], [659, 0.11, 0.18, 0.09, 'triangle'], [784, 0.22, 0.18, 0.09, 'triangle'], [1047, 0.33, 0.35, 0.1, 'triangle']],
  }[kind] || [];
  for (const [freq, start, length, volume, wave] of notes) {
    const at = audioCtx.currentTime + start;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }
}

// ---------- Big-screen fit ----------
// Grow the play area to use the window. Only when the browser's `zoom` keeps
// pointer coordinates and element rects consistent (checked once).
function fitGameArea() {
  const main = document.querySelector('.game-main');
  if (!main) return;
  const own = main.querySelector('.game-area');
  // most games have one .game-area; the rest are a few blocks between the score bar and the help text
  const parts = own ? [own] : Array.from(main.children)
    .filter((el) => !el.matches('.status-bar, .how-to-play, .modal, .game-actions, script'));
  if (!parts.length) return;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;width:100px;height:10px;zoom:2;visibility:hidden';
  document.body.appendChild(probe);
  const reliable = Math.round(probe.getBoundingClientRect().width) === 200;
  probe.remove();
  if (!reliable) return;
  // what actually takes up room: the blocks themselves, or what is inside the full-width .game-area
  const boxes = () => (own ? Array.from(own.children) : parts.flatMap((el) => (el.children.length ? Array.from(el.children) : [el])))
    .map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height);
  const apply = () => {
    parts.forEach((el) => { el.style.zoom = ''; });
    const rects = boxes();
    if (!rects.length) return;
    const width = Math.max(...rects.map((r) => r.right)) - Math.min(...rects.map((r) => r.left));
    const top = Math.min(...rects.map((r) => r.top)) + window.scrollY;
    const height = Math.max(...rects.map((r) => r.bottom)) + window.scrollY - top;
    const scale = Math.min(1.8, (window.innerWidth - 40) / width, (window.innerHeight - top - 24) / height);
    // Grow AND shrink: on short windows (kids' laptops ~720-840px tall) the
    // play area must fit inside the viewport instead of spilling below the fold.
    // Allow a deeper shrink on very short viewports (~546px tall) so control pads
    // and canvases never spill below the fold; keep the 0.6 floor elsewhere.
    const floor = window.innerHeight < 620 ? 0.45 : 0.6;
    const clamped = Math.max(floor, Math.min(1.8, scale));
    if (Math.abs(clamped - 1) > 0.04) parts.forEach((el) => { el.style.zoom = String(Math.floor(clamped * 20) / 20); });
  };
  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(apply, 150); };
  window.addEventListener('resize', later);
  // boards are often built after load, and change size with the difficulty
  if (window.ResizeObserver) {
    let last = '';
    const watched = own ? Array.from(own.children) : parts;
    const observer = new ResizeObserver(() => {
      const size = watched.map((el) => `${Math.round(el.offsetWidth / 4)}x${Math.round(el.offsetHeight / 4)}`).join();
      if (size !== last) { last = size; later(); }
    });
    watched.forEach((el) => observer.observe(el));
  }
  later();
}

// ---------- Frame extras: sound button, tap/win sounds, easy start ----------
const baseInitGameFrame = window.initGameFrame;
window.initGameFrame = function (options = {}) {
  baseInitGameFrame(options);
  const controls = document.querySelector('.header-controls');
  if (controls) {
    const button = document.createElement('button');
    button.className = 'btn sound-btn';
    const paint = () => {
      button.textContent = soundOn ? '🔊' : '🔇';
      button.setAttribute('aria-label', soundOn ? 'Mute sounds' : 'Turn sounds on');
    };
    button.addEventListener('click', () => {
      soundOn = !soundOn;
      try { localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off'); } catch (e) { /* private mode */ }
      paint();
      sfx('tap');
    });
    paint();
    controls.prepend(button);
  }
  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest && e.target.closest('button, .game-area [role="gridcell"]')) sfx('tap');
  });
  const show = window.showModal;
  window.showModal = (title, ...rest) => {
    sfx(/over|lose|lost|oops|try again|wins|💥|💔|😢/i.test(title) && !/you win/i.test(title) ? 'bad' : 'win');
    show(title, ...rest);
  };
  // Start gently: games that offer "easy" open on it.
  const select = document.querySelector('.difficulty-select');
  if (select && options.onDifficulty && Array.from(select.options).some((o) => o.value === 'easy') && select.value !== 'easy') {
    setTimeout(() => { select.value = 'easy'; options.onDifficulty('easy'); }, 0);
  }
  watchStats();
  fitGameArea();
};
window.sfx = sfx;

// Score going up pops and floats "+N"; losing a heart shakes the play area.
function watchStats() {
  if (!window.MutationObserver) return;
  let lastBlip = 0;
  document.querySelectorAll('.status-bar .stat b').forEach((el) => {
    const label = (el.parentElement.textContent || '').toLowerCase();
    const isScore = /score|points|coins|stars|matches|lines/.test(label) && !/best|high|target|goal/.test(label);
    const isLife = /lives|hearts/.test(label);
    let last = parseInt(el.textContent, 10);
    new MutationObserver(() => {
      const now = parseInt(el.textContent, 10);
      const diff = now - last;
      last = now;
      if (!Number.isFinite(diff) || !diff) return;
      el.parentElement.classList.remove('stat-pop', 'stat-hurt');
      void el.parentElement.offsetWidth; // restart the animation
      if (isScore && diff > 0) {
        el.parentElement.classList.add('stat-pop');
        const float = document.createElement('span');
        float.className = 'score-float';
        float.textContent = '+' + diff;
        const box = el.getBoundingClientRect();
        float.style.left = box.left + box.width / 2 + 'px';
        float.style.top = box.top + window.scrollY + 'px';
        document.body.appendChild(float);
        setTimeout(() => float.remove(), 800);
        if (Date.now() - lastBlip > 120) { lastBlip = Date.now(); sfx('good'); }
      } else if (isLife && diff < 0) {
        el.parentElement.classList.add('stat-hurt');
        const area = document.querySelector('.game-main');
        if (area) { area.classList.remove('shake'); void area.offsetWidth; area.classList.add('shake'); }
        sfx('bad');
      }
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });
}
})();
