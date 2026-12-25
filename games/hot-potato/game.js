'use strict';

let state = null;
let runGen = 0;

const BEST_KEY = 'best-hot-potato';
const N_KIDS = 5;
const KID_NAMES = ['You', 'Mia', 'Leo', 'Zoe', 'Sam'];
const KID_POS = [];
for (let i = 0; i < N_KIDS; i++) {
  const a = (90 + i * 72) * Math.PI / 180;
  KID_POS.push({ x: 50 + 34 * Math.cos(a), y: 50 + 34 * Math.sin(a) });
}
const DIFFS = {
  easy: { beat: 640, jitter: 0, countdown: 1.0, passDelay: 0.10, beatsMin: 3, beatsMax: 7, youChance: 0.40, goal: 8, hearts: 3 },
  medium: { beat: 560, jitter: 70, countdown: 0.85, passDelay: 0.18, beatsMin: 3, beatsMax: 6, youChance: 0.45, goal: 10, hearts: 3 },
  hard: { beat: 500, jitter: 120, countdown: 0.70, passDelay: 0.26, beatsMin: 2, beatsMax: 6, youChance: 0.50, goal: 12, hearts: 3 }
};

/* One helper owns every timer: setTimeout, setInterval and requestAnimationFrame. */
const Timer = {
  timeouts: new Set(), intervals: new Set(), frames: new Set(),
  after(ms, fn) {
    const gen = runGen;
    const id = setTimeout(() => { Timer.timeouts.delete(id); if (gen === runGen) fn(); }, ms);
    Timer.timeouts.add(id); return id;
  },
  every(ms, fn) {
    const gen = runGen;
    const id = setInterval(() => { if (gen === runGen) fn(); }, ms);
    Timer.intervals.add(id); return id;
  },
  frame(fn) {
    const gen = runGen;
    const id = requestAnimationFrame((now) => { Timer.frames.delete(id); if (gen === runGen) fn(now); });
    Timer.frames.add(id); return id;
  },
  clear() {
    Timer.timeouts.forEach((id) => clearTimeout(id));
    Timer.intervals.forEach((id) => clearInterval(id));
    Timer.frames.forEach((id) => cancelAnimationFrame(id));
    Timer.timeouts.clear(); Timer.intervals.clear(); Timer.frames.clear();
  }
};
function clearTimers() { Timer.clear(); }

/* Sound is optional. Audio is only created after the first tap or key press, inside try/catch. */
let audio = null;
let audioTried = false;
function unlockAudio() {
  if (audioTried) return;
  audioTried = true;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio = new AC();
    if (audio.state === 'suspended' && audio.resume) {
      const p = audio.resume();
      if (p && p.catch) p.catch(() => {});
    }
  } catch (e) { audio = null; }
}
const SOUNDS = {
  beat: [520, 0.06, 0.06, 'sine'],
  freeze: [160, 0.3, 0.15, 'sawtooth'],
  pass: [880, 0.08, 0.11, 'triangle'],
  save: [700, 0.16, 0.11, 'triangle'],
  boom: [90, 0.3, 0.15, 'square']
};
function blip(kind) {
  if (!state || !state.sound || !audio) return;
  try {
    const cfg = SOUNDS[kind] || SOUNDS.beat;
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = cfg[3];
    osc.frequency.setValueAtTime(cfg[0], t);
    gain.gain.setValueAtTime(cfg[2], t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + cfg[1]);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(t);
    osc.stop(t + cfg[1] + 0.02);
  } catch (e) { /* the game plays fine in silence */ }
}

function el(id) { return document.getElementById(id); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function setText(id, value) { const node = el(id); if (node) node.textContent = value; }

function readBest() {
  try { const n = parseInt(localStorage.getItem(BEST_KEY), 10); return Number.isFinite(n) && n > 0 ? n : 0; } catch (e) { return 0; }
}
function sampleBeat() {
  const c = state.cfg; return Math.max(0.28, (c.beat + (Math.random() * 2 - 1) * c.jitter) / 1000);
}

/* Pick how many beats of music play before the next freeze. The last beat lands on a chosen kid:
   often YOU, otherwise one of the friends, so the player gets real "tap PASS" moments. */
function planSteps(holder) {
  const c = state.cfg;
  const all = [], you = [], other = [];
  for (let s = c.beatsMin; s <= c.beatsMax; s++) { all.push(s); if ((holder + s) % N_KIDS === 0) you.push(s); else other.push(s); }
  if (you.length && Math.random() < c.youChance) return you[Math.floor(Math.random() * you.length)];
  const pool = other.length ? other : all;
  return pool[Math.floor(Math.random() * pool.length)];
}
function syncStats() {
  const s = state;
  if (!s) return;
  setText('score', String(s.score)); setText('round', Math.min(s.rounds, s.cfg.goal) + '/' + s.cfg.goal);
  setText('lives', s.hearts > 0 ? '❤️'.repeat(s.hearts) : '💔'); setText('best', String(s.best));
}
function resetDom() {
  const s = state;
  if (typeof window.hideModal === 'function') window.hideModal();
  for (let i = 0; i < N_KIDS; i++) {
    const kid = el('kid-' + i);
    if (!kid) continue;
    kid.style.left = KID_POS[i].x + '%'; kid.style.top = KID_POS[i].y + '%';
    kid.classList.toggle('has', i === s.holder);
  }
  const pass = el('pass-btn');
  if (pass) { pass.disabled = true; pass.textContent = '🔥 PASS!'; pass.classList.remove('armed'); }
  const cd = el('countdown');
  if (cd) cd.classList.add('hidden');
  const fill = el('countdown-fill');
  if (fill) { fill.style.width = '100%'; fill.classList.remove('low'); }
  const prompt = el('center-prompt');
  if (prompt) prompt.classList.remove('show', 'good', 'bad');
  const flash = el('freeze-flash');
  if (flash) flash.style.opacity = '0';
  const potato = el('potato');
  if (potato) {
    potato.style.opacity = '1'; potato.style.left = KID_POS[s.holder].x + '%'; potato.style.top = KID_POS[s.holder].y + '%';
    potato.classList.toggle('mine', s.holder === 0);
  }
  const ring = el('pulse-ring'); if (ring) ring.style.opacity = '0';
  const toast = el('toast'); if (toast) { toast.style.opacity = '0'; toast.textContent = ''; }
  setText('prompt-title', ''); setText('prompt-sub', '');
  const snd = el('sound-btn');
  if (snd) { snd.textContent = s.sound ? '🔊 Sound on' : '🔇 Sound off'; snd.setAttribute('aria-pressed', String(s.sound)); }
}
function init(diff) {
  clearTimers();
  runGen += 1;
  const d = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[d];
  state = {
    diff: d, cfg: cfg, phase: 'music', time: 0, lastTs: 0,
    holder: 0, hop: null, rounds: 0, score: 0, hearts: cfg.hearts, best: readBest(),
    beatTimer: 0, beatsLeft: 0, freezeTimer: 0, freezeTotal: cfg.countdown, frozenYou: false,
    passTimer: 0, passTotal: cfg.passDelay, passTo: 1, passBonus: 0,
    reliefTimer: 0, afterFail: false, reliefTitle: '', reliefSub: '',
    pulse: 0, flash: 0, sound: true, hidePotato: false, toast: '', toastUntil: 0, pendingFreeze: false,
    won: false, result: null, uiHolder: -1
  };
  resetDom();
  syncStats();
  startMusic(1.0);
  render();
  Timer.frame(frame);
}
function startMusic(lead) {
  const s = state;
  s.phase = 'music'; s.frozenYou = false; s.afterFail = false; s.hidePotato = false; s.freezeTimer = 0;
  s.pendingFreeze = false; s.beatsLeft = planSteps(s.holder);
  s.beatTimer = lead !== undefined ? Math.max(0.25, lead) : sampleBeat();
  syncStats();
}
function advanceHolder(next, dur) {
  const s = state;
  s.hop = { from: s.holder, to: next, t: 0, dur: dur || 0.24 }; s.holder = next;
}
function beat() {
  const s = state;
  advanceHolder((s.holder + 1) % N_KIDS, 0.26);
  s.beatsLeft -= 1;
  s.pulse = 1;
  blip('beat');
  if (s.beatsLeft <= 0) { if (s.hop) s.pendingFreeze = true; else freezeNow(); }
  else s.beatTimer = sampleBeat();
}
function freezeNow() {
  const s = state;
  s.phase = 'freeze'; s.frozenYou = s.holder === 0; s.flash = 1; s.pulse = 1;
  s.freezeTotal = s.cfg.countdown; s.passBonus = 0;
  if (s.frozenYou) { s.freezeTimer = s.cfg.countdown; blip('freeze'); }
  else { s.reliefTimer = 0.95; blip('beat'); }
  syncStats();
}
function botClears() {
  const s = state;
  const name = KID_NAMES[s.holder];
  s.rounds += 1; s.score += 10; s.pulse = 1; s.frozenYou = false;
  s.toast = 'Phew! ' + name + ' passed it on. +10'; s.toastUntil = s.time + 1.25;
  blip('save'); syncStats();
  if (s.rounds >= s.cfg.goal) { winGame(); return; }
  advanceHolder((s.holder + 1) % N_KIDS, 0.28);
  startMusic(0.75);
}
function pressPass() {
  const s = state;
  if (!s || s.phase !== 'freeze' || !s.frozenYou) return { type: 'idle' };
  s.phase = 'passing'; s.passTimer = s.cfg.passDelay; s.passTotal = s.cfg.passDelay; s.passTo = 1;
  s.passBonus = Math.round(15 * clamp(s.freezeTimer / s.freezeTotal, 0, 1));
  s.pulse = 1; blip('pass');
  return { type: 'passing' };
}
function passLanded() {
  const s = state;
  s.holder = s.passTo; s.hop = null; s.frozenYou = false; s.hidePotato = false;
  s.rounds += 1; const gain = 10 + s.passBonus; s.score += gain; s.pulse = 1;
  blip('save'); syncStats();
  if (s.rounds >= s.cfg.goal) { winGame(); return; }
  s.phase = 'relief'; s.afterFail = false;
  s.reliefTitle = '🎉 PHEW! Passed it on!';
  s.reliefSub = '+' + gain + ' points' + (s.passBonus >= 8 ? ' — speedy!' : '!');
  s.reliefTimer = 0.8;
}
function failFreeze(kind) {
  const s = state;
  if (s.phase !== 'freeze' && s.phase !== 'passing') return;
  s.frozenYou = false; s.hearts -= 1; s.flash = 1; s.pulse = 1; s.hidePotato = true; s.hop = null;
  blip('boom'); syncStats();
  if (s.hearts <= 0) { gameOver(); return; }
  s.phase = 'relief'; s.afterFail = true;
  s.reliefTitle = kind === 'in-flight' ? '💥 Too slow — it popped mid-pass!' : '💥 POP! Too slow!';
  s.reliefSub = s.hearts + ' heart' + (s.hearts === 1 ? '' : 's') + ' left — you will get the next one!';
  s.reliefTimer = 1.1;
}
function endRelief() {
  const s = state;
  s.afterFail = false; s.hidePotato = false;
  if (s.holder === 0) advanceHolder(1, 0.3);
  startMusic(0.7);
}
function finishRun(won) {
  const s = state;
  s.frozenYou = false;
  const record = s.score > s.best;
  if (record) { s.best = s.score; try { localStorage.setItem(BEST_KEY, String(s.best)); } catch (e) { /* storage may be unavailable */ } }
  s.result = { won: won, score: s.score, rounds: s.rounds, best: s.best, record: record };
  syncStats();
  const title = won ? '🏆 Hot Potato Hero!' : s.rounds >= 2 ? '😅 So Close!' : '🌱 Good Try!';
  const text = won
    ? 'You kept cool through ' + s.cfg.goal + ' rounds and scored ' + s.score + ' points!' + (record ? ' That is a new best!' : ' Best: ' + s.best + '.')
    : 'The potato popped after ' + s.rounds + ' of ' + s.cfg.goal + ' rounds. You scored ' + s.score + ' points. Best: ' + s.best + '. You will get the next one!';
  const d = s.diff;
  if (typeof window.showModal === 'function') window.showModal(title, text, 'Play Again', () => init(d));
  if (won && typeof window.burstConfetti === 'function') window.burstConfetti();
  return s.result;
}
function winGame() {
  state.phase = 'over';
  state.won = true;
  return finishRun(true);
}
function gameOver() {
  state.phase = 'over';
  state.won = false;
  return finishRun(false);
}
function update(dt) {
  const s = state;
  if (!s) return;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;
  s.time += dt;
  if (s.pulse > 0) s.pulse = Math.max(0, s.pulse - dt * 2.8);
  if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 2.2);
  if (s.hop) {
    s.hop.t += dt;
    if (s.hop.t >= s.hop.dur) { s.hop = null; if (s.pendingFreeze) { s.pendingFreeze = false; freezeNow(); } }
  }
  if (s.phase === 'music') {
    if (!s.pendingFreeze) { s.beatTimer -= dt; if (s.beatTimer <= 0) beat(); }
  } else if (s.phase === 'freeze') {
    if (s.frozenYou) { s.freezeTimer -= dt; if (s.freezeTimer <= 0) failFreeze('timeout'); }
    else { s.reliefTimer -= dt; if (s.reliefTimer <= 0) botClears(); }
  } else if (s.phase === 'passing') {
    s.passTimer -= dt; s.freezeTimer -= dt;
    if (s.passTimer <= 0) passLanded();
    else if (s.freezeTimer <= 0) failFreeze('in-flight');
  } else if (s.phase === 'relief') {
    s.reliefTimer -= dt; if (s.reliefTimer <= 0) endRelief();
  }
}
function frame(now) {
  if (!state) return;
  if (!state.lastTs) state.lastTs = now;
  const dt = (now - state.lastTs) / 1000;
  state.lastTs = now;
  update(dt);
  render();
  if (state && state.phase !== 'over') Timer.frame(frame);
}
function arcPos(a, b, p) {
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p - Math.sin(Math.PI * p) * 7 };
}
function potatoPos() {
  const s = state;
  if (s.phase === 'passing') {
    const p = 1 - clamp(s.passTimer / (s.passTotal || 0.01), 0, 1);
    return arcPos(KID_POS[0], KID_POS[s.passTo], p);
  }
  if (s.hop) {
    const p = clamp(s.hop.t / (s.hop.dur || 0.01), 0, 1);
    return arcPos(KID_POS[s.hop.from], KID_POS[s.hop.to], p * p * (3 - 2 * p));
  }
  return KID_POS[s.holder];
}
function render() {
  const s = state;
  if (!s) return;
  if (s.uiHolder !== s.holder) {
    s.uiHolder = s.holder;
    for (let i = 0; i < N_KIDS; i++) { const kid = el('kid-' + i); if (kid) kid.classList.toggle('has', i === s.holder); }
  }
  const pos = potatoPos(), potato = el('potato');
  if (potato) {
    potato.style.left = pos.x + '%'; potato.style.top = pos.y + '%'; potato.style.opacity = s.hidePotato ? '0' : '1';
    potato.classList.toggle('mine', s.holder === 0 && s.phase !== 'passing');
  }
  const ring = el('pulse-ring');
  if (ring) {
    const kp = KID_POS[s.holder], pulse = clamp(s.pulse, 0, 1);
    ring.style.left = kp.x + '%'; ring.style.top = kp.y + '%'; ring.style.opacity = String(pulse * 0.9);
    ring.style.transform = 'translate(-50%, -50%) scale(' + (1.12 + (1 - pulse) * 0.85).toFixed(3) + ')';
  }
  const flash = el('freeze-flash');
  if (flash) {
    const f = clamp(s.flash, 0, 1);
    flash.style.opacity = String(Math.min(1, f * 1.7));
    flash.style.transform = 'translate(-50%, -50%) rotate(-6deg) scale(' + (1.28 - f * 0.28).toFixed(3) + ')';
  }
  let title = '', sub = '', showing = false, mood = '';
  if (s.phase === 'freeze') {
    showing = true;
    if (s.frozenYou) { mood = 'bad'; title = '🥔 You have it!'; sub = 'Tap PASS before the bar runs out!'; }
    else { title = '🧊 FREEZE!'; sub = KID_NAMES[s.holder] + ' has the potato — phew!'; }
  } else if (s.phase === 'passing') {
    showing = true; title = '🏃 Passing…'; sub = 'Come on, come on…';
  } else if (s.phase === 'relief') {
    showing = true; title = s.reliefTitle; sub = s.reliefSub;
    if (!s.afterFail) mood = 'good';
  }
  setText('prompt-title', title); setText('prompt-sub', sub);
  const prompt = el('center-prompt');
  if (prompt) {
    prompt.classList.toggle('show', showing);
    prompt.classList.toggle('good', mood === 'good');
    prompt.classList.toggle('bad', mood === 'bad');
  }
  const cdOn = (s.phase === 'freeze' && s.frozenYou) || s.phase === 'passing';
  const cd = el('countdown');
  if (cd) cd.classList.toggle('hidden', !cdOn);
  if (cdOn) {
    const frac = clamp(s.freezeTimer / (s.freezeTotal || 0.01), 0, 1);
    const fill = el('countdown-fill');
    if (fill) { fill.style.width = (frac * 100).toFixed(2) + '%'; fill.classList.toggle('low', frac < 0.34); }
  }
  const btn = el('pass-btn');
  if (btn) {
    const armed = s.phase === 'freeze' && s.frozenYou && s.freezeTimer > 0;
    btn.disabled = !armed; btn.classList.toggle('armed', armed);
    const label = s.phase === 'passing' ? '🏃 Passing…' : '🔥 PASS!';
    if (btn.textContent !== label) btn.textContent = label;
  }
  const toast = el('toast');
  if (toast) { const on = !!s.toast && s.time < s.toastUntil; setText('toast', on ? s.toast : ''); toast.style.opacity = on ? '1' : '0'; }
}
function toggleSound() {
  const s = state;
  if (!s) return;
  s.sound = !s.sound;
  if (s.sound) { unlockAudio(); blip('beat'); }
  const snd = el('sound-btn');
  if (snd) { snd.textContent = s.sound ? '🔊 Sound on' : '🔇 Sound off'; snd.setAttribute('aria-pressed', String(s.sound)); }
}
function bindInput() {
  window.addEventListener('keydown', (e) => {
    unlockAudio();
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Spacebar' || e.key === 'Enter') { e.preventDefault(); pressPass(); }
  });
  window.addEventListener('pointerdown', unlockAudio);
  const pass = el('pass-btn');
  if (pass) pass.addEventListener('click', (e) => { if (e && e.preventDefault) e.preventDefault(); pressPass(); });
  const snd = el('sound-btn');
  if (snd) snd.addEventListener('click', () => { toggleSound(); if (snd.blur) snd.blur(); });
}

window.__hotPotato = {
  get state() { return state; },
  init: init, update: update, render: render, pressPass: pressPass, planSteps: planSteps,
  potatoPos: potatoPos, KID_POS: KID_POS, DIFFS: DIFFS
};

bindInput();

initGameFrame({
  title: 'Hot Potato',
  emoji: '🥔',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
