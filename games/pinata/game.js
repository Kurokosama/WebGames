(() => {
  'use strict';

  const W = 900;
  const H = 560;
  const CX = 450;
  const BEAM_Y = 62;
  const PIÑATA_Y = 208;
  const GROUND = 420;
  const BEST_KEY = 'best-pinata';
  const SWING_RANGE = 260;

  const DIFFS = {
    easy: { time: 70, pinatas: 3, cracks: 5, speed: 1.1, zone: 56, mult: 1.0 },
    medium: { time: 65, pinatas: 3, cracks: 5, speed: 1.45, zone: 45, mult: 1.15 },
    hard: { time: 60, pinatas: 3, cracks: 5, speed: 1.75, zone: 36, mult: 1.3 }
  };

  const CANDY_COLORS = ['#ff6b6b', '#ffd166', '#6bcB77', '#4d96ff', '#c780fa', '#ff9f43'];

  const state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'swing',
    timeLeft: 70,
    score: 0,
    best: 0,
    piñataIdx: 0,
    cracks: 0,
    combo: 0,
    maxCombo: 0,
    angleT: 0,
    pinataX: CX,
    pinataY: PIÑATA_Y,
    swingT: 0,
    cooldown: 0,
    burstTimer: 0,
    msg: '',
    msgTimer: 0,
    shake: 0,
    flash: 0,
    floats: [],
    candies: [],
    confetti: [],
    result: null,
    modal: null
  };

  const el = (id) => document.getElementById(id);
  const rand = (a, b) => a + Math.random() * (b - a);

  function loadBest() {
    try {
      const saved = Number(localStorage.getItem(BEST_KEY) || 0);
      state.best = Number.isFinite(saved) ? saved : 0;
    } catch (e) {
      state.best = 0;
    }
  }

  function setText(id, value) {
    const node = el(id);
    if (node) node.textContent = String(value);
  }

  function say(text, seconds) {
    state.msg = text;
    state.msgTimer = seconds || 1.5;
  }

  function floatText(text, x, y, color) {
    state.floats.push({ text: text, x: x, y: y, life: 1.15, color: color || '#ff7043' });
  }

  function spawnCandies(x, y, count, power) {
    for (let i = 0; i < count; i++) {
      const angle = rand(-Math.PI, 0);
      const speed = rand(120, 320) * (power || 1);
      state.candies.push({
        x: x + rand(-30, 30),
        y: y + rand(-18, 18),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: rand(6, 11),
        color: CANDY_COLORS[Math.floor(Math.random() * CANDY_COLORS.length)],
        rot: rand(0, Math.PI),
        spin: rand(-6, 6),
        life: rand(1.2, 2.0)
      });
    }
  }

  function spawnConfetti(count) {
    for (let i = 0; i < count; i++) {
      state.confetti.push({
        x: rand(80, W - 80),
        y: rand(-40, 40),
        vx: rand(-40, 40),
        vy: rand(40, 140),
        w: rand(5, 10),
        h: rand(8, 14),
        color: CANDY_COLORS[i % CANDY_COLORS.length],
        rot: rand(0, Math.PI * 2),
        spin: rand(-8, 8),
        life: rand(1.6, 2.6)
      });
    }
  }

  function syncStats() {
    setText('stat-time', Math.max(0, Math.ceil(state.timeLeft)));
    setText('stat-pinata', Math.min(state.piñataIdx + 1, state.cfg.pinatas) + '/' + state.cfg.pinatas);
    setText('stat-score', state.score);
    setText('stat-best', state.best);
  }

  function showModal(show, title, text) {
    if (show) state.modal = { title: title, text: text, shown: true };
    const modal = el('modal');
    if (!modal) return;
    const titleNode = el('modal-title');
    const textNode = el('modal-text');
    if (title && titleNode) titleNode.textContent = title;
    if (text && textNode) textNode.textContent = text;
    if (show) modal.classList.remove('hidden');
    else modal.classList.add('hidden');
  }

  function newGame(diffKey) {
    const key = DIFFS[diffKey] ? diffKey : 'easy';
    state.diff = key;
    state.cfg = DIFFS[key];
    loadBest();
    state.phase = 'swing';
    state.timeLeft = state.cfg.time;
    state.score = 0;
    state.piñataIdx = 0;
    state.cracks = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.angleT = rand(0, Math.PI * 2);
    state.swingT = 0;
    state.cooldown = 0;
    state.burstTimer = 0;
    state.msg = '';
    state.msgTimer = 0;
    state.shake = 0;
    state.flash = 0;
    state.floats = [];
    state.candies = [];
    state.confetti = [];
    state.result = null;
    showModal(false);
    syncStats();
  }

  function pinataAt(angleT) {
    return {
      x: CX + Math.sin(angleT) * SWING_RANGE,
      y: PIÑATA_Y + Math.sin(angleT * 2) * 5
    };
  }

  function inSweetSpot() {
    return Math.abs(Math.sin(state.angleT) * SWING_RANGE) <= state.cfg.zone;
  }

  function hit() {
    state.cracks += 1;
    state.combo += 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    const gain = 100 + Math.min(80, (state.combo - 1) * 15);
    state.score += gain;
    state.flash = 0.22;
    spawnCandies(state.pinataX, state.pinataY, 14, 1);
    floatText('+' + gain + (state.combo > 1 ? ' · combo ' + state.combo : ''), state.pinataX, state.pinataY - 60, '#ff6b3d');
    if (state.cracks >= state.cfg.cracks) {
      burst();
    } else {
      say('💥 Whack! ' + state.cracks + ' / ' + state.cfg.cracks + ' — keep swinging!', 1.1);
    }
    syncStats();
  }

  function miss() {
    state.combo = 0;
    state.score = Math.max(0, state.score - 20);
    state.shake = 0.3;
    floatText('MISS −20', CX, 320, '#9f4a2c');
    say('😵 Missed! Wait for the sweet spot.', 1.3);
    syncStats();
  }

  function burst() {
    state.phase = 'burst';
    state.burstTimer = 1.15;
    state.score += 300;
    spawnConfetti(50);
    state.candies.length = 0;
    spawnCandies(CX, 260, 34, 1.4);
    say('🎉 PIÑATA BURST! +300 candy bonus!', 1.8);
    syncStats();
  }

  function advancePinata() {
    if (state.piñataIdx + 1 >= state.cfg.pinatas) {
      finish(true);
      return;
    }
    state.piñataIdx += 1;
    state.cracks = 0;
    state.combo = 0;
    state.phase = 'swing';
    state.angleT = rand(0, Math.PI * 2);
    state.burstTimer = 0;
    say('🪅 Piñata ' + (state.piñataIdx + 1) + ' is ready!', 1.4);
    syncStats();
  }

  function swing() {
    if (state.phase !== 'swing') return false;
    if (state.cooldown > 0) return false;
    state.cooldown = 0.34;
    state.swingT = 0.28;
    if (inSweetSpot()) {
      hit();
      return true;
    }
    miss();
    return false;
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    const timeBonus = won ? Math.round(state.timeLeft * 2) : 0;
    const finalScore = Math.round((state.score + timeBonus) * state.cfg.mult);
    if (finalScore > state.best) {
      state.best = finalScore;
      try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) {}
    }
    let title = '🪅 Nice Swings!';
    if (finalScore >= 1800) title = '🏆 Piñata Champion!';
    else if (finalScore >= 1000) title = '✨ Candy Crusher!';
    const burstCount = won ? state.cfg.pinatas : state.piñataIdx;
    const text = 'You burst ' + burstCount + ' of ' + state.cfg.pinatas + ' piñatas for ' + finalScore +
      ' points (best combo ' + state.maxCombo + '). Best: ' + state.best + '.';
    state.result = { score: finalScore, pinatas: burstCount, won: !!won };
    showModal(true, title, text);
    syncStats();
  }

  function update(dt) {
    if (state.phase === 'over') return;
    if (dt > 0.05) dt = 0.05;

    state.msgTimer = Math.max(0, state.msgTimer - dt);
    state.shake = Math.max(0, state.shake - dt);
    state.flash = Math.max(0, state.flash - dt);
    state.cooldown = Math.max(0, state.cooldown - dt);
    state.swingT = Math.max(0, state.swingT - dt);

    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.y -= 42 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    for (let i = state.candies.length - 1; i >= 0; i--) {
      const c = state.candies[i];
      c.vy += 620 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.spin * dt;
      if (c.y > GROUND + 40) {
        c.vy *= -0.32;
        c.vx *= 0.6;
        c.y = GROUND + 40;
      }
      c.life -= dt;
      if (c.life <= 0) state.candies.splice(i, 1);
    }
    for (let i = state.confetti.length - 1; i >= 0; i--) {
      const p = state.confetti[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      p.life -= dt;
      if (p.life <= 0 || p.y > H + 30) state.confetti.splice(i, 1);
    }

    if (state.phase === 'swing') {
      state.angleT += dt * state.cfg.speed;
      const pos = pinataAt(state.angleT);
      state.pinataX = pos.x;
      state.pinataY = pos.y;
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        finish(false);
      }
      return;
    }

    if (state.phase === 'burst') {
      state.burstTimer -= dt;
      if (state.burstTimer <= 0) advancePinata();
    }
  }

  // ---------- drawing ----------
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawBackground(ctx) {
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, '#ffb37a');
    sky.addColorStop(0.45, '#ffc99a');
    sky.addColorStop(1, '#ffe9c9');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, GROUND);

    // sun
    const sun = ctx.createRadialGradient(720, 150, 10, 720, 150, 90);
    sun.addColorStop(0, 'rgba(255, 245, 190, 0.95)');
    sun.addColorStop(1, 'rgba(255, 220, 150, 0)');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(720, 150, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(720, 150, 42, 0, Math.PI * 2);
    ctx.fill();

    // clouds
    ctx.fillStyle = 'rgba(255, 250, 240, 0.75)';
    const clouds = [[180, 110, 46], [250, 94, 32], [600, 84, 36], [660, 96, 26]];
    for (const [x, y, r] of clouds) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.arc(x + r * 0.9, y + 6, r * 0.7, 0, Math.PI * 2);
      ctx.arc(x - r * 0.8, y + 8, r * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // distant hills
    ctx.fillStyle = '#9ccf87';
    ctx.beginPath();
    ctx.ellipse(200, GROUND, 320, 130, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#88c374';
    ctx.beginPath();
    ctx.ellipse(700, GROUND, 360, 110, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // grass
    const grass = ctx.createLinearGradient(0, GROUND - 30, 0, H);
    grass.addColorStop(0, '#8ccf74');
    grass.addColorStop(1, '#5da84f');
    ctx.fillStyle = grass;
    ctx.fillRect(0, GROUND - 8, W, H - GROUND + 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (let x = 0; x < W; x += 42) ctx.fillRect(x, GROUND + 10, 22, 4);

    // garden fence
    ctx.fillStyle = '#f3d9b5';
    for (let x = 20; x < W; x += 56) {
      ctx.fillRect(x, GROUND - 96, 26, 88);
      ctx.fillStyle = '#ffe9cc';
      ctx.fillRect(x + 8, GROUND - 88, 8, 76);
      ctx.fillStyle = '#f3d9b5';
    }
    ctx.fillStyle = '#e6c49c';
    ctx.fillRect(0, GROUND - 66, W, 10);

    // bunting between poles
    ctx.strokeStyle = '#c9734a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(70, 24);
    ctx.quadraticCurveTo(W / 2, 62, W - 70, 24);
    ctx.stroke();
    const flagColors = ['#ff8fab', '#ffd166', '#8fd3f4', '#9ee493', '#c780fa'];
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      const x = 70 + t * (W - 140);
      const y = 24 + Math.sin(t * Math.PI) * 34;
      ctx.fillStyle = flagColors[i % flagColors.length];
      ctx.beginPath();
      ctx.moveTo(x - 13, y);
      ctx.lineTo(x + 13, y);
      ctx.lineTo(x, y + 24);
      ctx.closePath();
      ctx.fill();
    }

    // two poles holding the rope
    ctx.fillStyle = '#a97447';
    ctx.fillRect(56, 30, 14, GROUND - 30);
    ctx.fillRect(W - 70, 30, 14, GROUND - 30);
    ctx.fillStyle = '#8a5a35';
    ctx.fillRect(48, GROUND - 14, 30, 12);
    ctx.fillRect(W - 76, GROUND - 14, 30, 12);
    ctx.strokeStyle = '#8a5a35';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(63, 34);
    ctx.lineTo(W - 63, 34);
    ctx.stroke();
  }

  function drawPiñata(ctx) {
    const x = state.pinataX;
    const y = state.pinataY;
    const swinging = Math.cos(state.angleT);

    ctx.save();
    // rope from beam to the piñata
    ctx.strokeStyle = '#b98a5a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - swinging * 6, BEAM_Y);
    ctx.quadraticCurveTo(x - swinging * 18, (BEAM_Y + y) / 2, x, y - 46);
    ctx.stroke();
    ctx.translate(x, y);
    ctx.rotate(swinging * 0.12);

    // legs
    ctx.fillStyle = '#e8703a';
    for (const lx of [-32, -8, 20, 40]) ctx.fillRect(lx, 30, 10, 26);
    // tail
    ctx.fillStyle = '#f7c34d';
    ctx.beginPath();
    ctx.ellipse(52, 6, 16, 10, -0.5, 0, Math.PI * 2);
    ctx.fill();
    // body
    const body = ctx.createLinearGradient(0, -34, 0, 36);
    body.addColorStop(0, '#ffd166');
    body.addColorStop(1, '#f5a623');
    ctx.fillStyle = body;
    roundRect(ctx, -48, -30, 96, 62, 26);
    ctx.fill();
    // stripes
    const stripeColors = ['#ff6b6b', '#4d96ff', '#6bcB77', '#c780fa'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = stripeColors[i];
      ctx.globalAlpha = 0.85;
      roundRect(ctx, -30 + i * 20, -28, 9, 58, 5);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // head
    ctx.fillStyle = '#f5a623';
    roundRect(ctx, -86, -34, 48, 46, 18);
    ctx.fill();
    // ears
    ctx.fillStyle = '#e8703a';
    ctx.beginPath();
    ctx.moveTo(-78, -34);
    ctx.lineTo(-70, -58);
    ctx.lineTo(-58, -34);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-64, -34);
    ctx.lineTo(-56, -56);
    ctx.lineTo(-44, -34);
    ctx.closePath();
    ctx.fill();
    // muzzle + eyes
    ctx.fillStyle = '#ffb3c7';
    ctx.beginPath();
    ctx.ellipse(-74, -8, 16, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5b3a1a';
    ctx.beginPath();
    ctx.arc(-72, -22, 3.2, 0, Math.PI * 2);
    ctx.arc(-60, -22, 3.2, 0, Math.PI * 2);
    ctx.fill();
    // paper fringe
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const fx = -44 + i * 10;
      ctx.beginPath();
      ctx.moveTo(fx, -30);
      ctx.lineTo(fx + 4, -40);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSweetSpot(ctx) {
    const zone = state.cfg.zone;
    const active = state.phase === 'swing' && Math.abs(state.pinataX - CX) <= zone;
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = active ? 'rgba(255, 236, 130, 0.95)' : 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.moveTo(CX - zone, 300);
    ctx.lineTo(CX - zone, GROUND + 6);
    ctx.moveTo(CX + zone, 300);
    ctx.lineTo(CX + zone, GROUND + 6);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = active ? 'rgba(255, 236, 130, 0.28)' : 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(CX - zone, 302, zone * 2, GROUND - 296);
    ctx.beginPath();
    ctx.ellipse(CX, GROUND + 10, zone, 16, 0, 0, Math.PI * 2);
    ctx.fillStyle = active ? 'rgba(255, 236, 130, 0.55)' : 'rgba(255, 255, 255, 0.25)';
    ctx.fill();
    ctx.fillStyle = active ? '#7a5200' : 'rgba(120, 80, 40, 0.65)';
    ctx.font = '800 13px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(active ? 'HIT!' : 'SWEET SPOT', CX, GROUND + 46);
    ctx.restore();
  }

  function drawPlayer(ctx) {
    const px = CX;
    const py = 470;
    ctx.save();
    // shadow
    ctx.fillStyle = 'rgba(60, 60, 20, 0.18)';
    ctx.beginPath();
    ctx.ellipse(px, py + 44, 42, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    // bat arm
    const swingFrac = state.swingT > 0 ? Math.sin((1 - state.swingT / 0.28) * Math.PI) : 0;
    ctx.strokeStyle = '#b07a45';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px + 26, py - 2);
    ctx.lineTo(px + 74 + swingFrac * 26, py - 42 - swingFrac * 58);
    ctx.stroke();
    ctx.strokeStyle = '#e0b073';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(px + 74 + swingFrac * 26, py - 42 - swingFrac * 58);
    ctx.lineTo(px + 96 + swingFrac * 30, py - 74 - swingFrac * 66);
    ctx.stroke();
    // body
    ctx.fillStyle = '#4d96ff';
    roundRect(ctx, px - 26, py - 6, 52, 46, 16);
    ctx.fill();
    // head
    ctx.fillStyle = '#ffd9b3';
    ctx.beginPath();
    ctx.arc(px, py - 26, 22, 0, Math.PI * 2);
    ctx.fill();
    // hair
    ctx.fillStyle = '#5b3a1a';
    ctx.beginPath();
    ctx.arc(px, py - 34, 22, Math.PI, Math.PI * 2);
    ctx.fill();
    // eyes + smile
    ctx.fillStyle = '#3b2a1a';
    ctx.beginPath();
    ctx.arc(px - 7, py - 26, 2.6, 0, Math.PI * 2);
    ctx.arc(px + 7, py - 26, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3b2a1a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py - 20, 6, 0.2, Math.PI - 0.2);
    ctx.stroke();
    ctx.restore();
  }

  function drawKids(ctx) {
    const kids = [
      { x: 150, y: 486, color: '#ff8fab', bag: '#ffd166' },
      { x: 240, y: 502, color: '#c780fa', bag: '#8fd3f4' },
      { x: 760, y: 490, color: '#6bcB77', bag: '#ff6b6b' }
    ];
    for (const kid of kids) {
      ctx.fillStyle = kid.color;
      roundRect(ctx, kid.x - 16, kid.y - 18, 32, 34, 12);
      ctx.fill();
      ctx.fillStyle = '#ffd9b3';
      ctx.beginPath();
      ctx.arc(kid.x, kid.y - 28, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5b3a1a';
      ctx.beginPath();
      ctx.arc(kid.x, kid.y - 33, 12, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3b2a1a';
      ctx.beginPath();
      ctx.arc(kid.x - 4, kid.y - 28, 1.8, 0, Math.PI * 2);
      ctx.arc(kid.x + 4, kid.y - 28, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = kid.bag;
      roundRect(ctx, kid.x + 12, kid.y - 8, 16, 18, 5);
      ctx.fill();
    }
  }

  function drawHud(ctx) {
    const barW = 250;
    const barX = (W - barW) / 2;
    const barY = 26;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    roundRect(ctx, barX, barY, barW, 18, 9);
    ctx.fill();
    const frac = state.cfg.time ? Math.max(0, Math.min(1, state.timeLeft / state.cfg.time)) : 0;
    ctx.fillStyle = frac > 0.25 ? '#ff9f43' : '#ff5252';
    roundRect(ctx, barX, barY, Math.max(8, barW * frac), 18, 9);
    ctx.fill();
    ctx.fillStyle = 'rgba(90, 45, 10, 0.55)';
    roundRect(ctx, barX + barW - 118, barY + 24, 118, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 13px "Nunito", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('PARTY ' + Math.max(0, Math.ceil(state.timeLeft)) + 's', barX + barW - 8, barY + 40);

    // crack meter (top right)
    ctx.textAlign = 'left';
    ctx.font = '800 14px "Nunito", sans-serif';
    ctx.fillStyle = 'rgba(90, 45, 10, 0.6)';
    ctx.fillText('PIÑATA', W - 196, 36);
    for (let i = 0; i < state.cfg.cracks; i++) {
      const filled = i < state.cracks;
      ctx.font = '18px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.globalAlpha = filled ? 1 : 0.28;
      ctx.fillText(filled ? '⭐' : '☆', W - 196 + i * 26, 62);
      ctx.globalAlpha = 1;
    }

    // combo pill
    if (state.combo > 1) {
      ctx.fillStyle = 'rgba(255, 159, 67, 0.92)';
      roundRect(ctx, 22, 26, 128, 34, 17);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '800 16px "Nunito", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('🔥 COMBO ×' + state.combo, 36, 49);
    }

    // message
    if (state.msgTimer > 0) {
      ctx.globalAlpha = Math.min(1, state.msgTimer * 2);
      ctx.fillStyle = 'rgba(110, 55, 20, 0.88)';
      roundRect(ctx, 250, 92, 400, 42, 21);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '800 16px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, 450, 119);
      ctx.globalAlpha = 1;
    }

    // burst banner
    if (state.phase === 'burst') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, state.burstTimer * 3);
      ctx.fillStyle = 'rgba(255, 236, 130, 0.9)';
      roundRect(ctx, 300, 200, 300, 74, 24);
      ctx.fill();
      ctx.fillStyle = '#b34700';
      ctx.font = '900 30px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🎉 PIÑATA BURST!', 450, 248);
      ctx.restore();
    }

    // floats
    ctx.textAlign = 'center';
    ctx.font = '800 18px "Nunito", sans-serif';
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.6));
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawCandies(ctx) {
    for (const c of state.candies) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.globalAlpha = Math.max(0, Math.min(1, c.life));
      ctx.fillStyle = c.color;
      roundRect(ctx, -c.size / 2, -c.size / 2, c.size, c.size, c.size * 0.32);
      ctx.fill();
      ctx.restore();
    }
    for (const p of state.confetti) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    const canvas = el('game-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    const shake = state.shake > 0 ? Math.sin(state.shake * 90) * state.shake * 12 : 0;
    ctx.translate(shake, 0);
    drawBackground(ctx);
    drawSweetSpot(ctx);
    drawKids(ctx);
    if (state.phase !== 'burst' || state.burstTimer > 0.75) drawPiñata(ctx);
    drawPlayer(ctx);
    drawCandies(ctx);
    ctx.restore();
    drawHud(ctx);
    if (state.flash > 0) {
      ctx.fillStyle = 'rgba(255, 250, 210, ' + Math.min(0.4, state.flash * 1.4) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ---------- input ----------
  function bind() {
    const canvas = el('game-canvas');
    if (canvas) canvas.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      swing();
    });
    const swingBtn = el('pinata-swing');
    if (swingBtn) {
      swingBtn.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        swingBtn.classList.add('active');
      });
      swingBtn.addEventListener('pointerup', () => swingBtn.classList.remove('active'));
      swingBtn.addEventListener('pointerleave', () => swingBtn.classList.remove('active'));
      swingBtn.addEventListener('click', (event) => {
        event.preventDefault();
        swing();
      });
    }
    document.addEventListener('keydown', (event) => {
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        swing();
      }
    });

    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: 'Piñata Party',
        emoji: '🪅',
        difficulties: [
          { value: 'easy', label: 'Easy' },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Hard' }
        ],
        defaultDifficulty: 'easy',
        onDifficulty: function (key) { newGame(key); },
        onRestart: function () { newGame(state.diff); }
      });
    }
  }

  function init() {
    loadBest();
    bind();
    newGame('easy');
    let last = 0;
    function loop(now) {
      if (!last) last = now;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      update(dt);
      draw();
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }

  window.__pinata = {
    state: state,
    init: init,
    newGame: newGame,
    update: update,
    draw: draw,
    swing: swing,
    finish: finish,
    inSweetSpot: inSweetSpot,
    pinataAt: pinataAt,
    cfg: DIFFS,
    W: W,
    H: H,
    CX: CX,
    SWING_RANGE: SWING_RANGE
  };

  init();
})();
