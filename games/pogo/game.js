(() => {
  'use strict';

  const W = 900;
  const H = 560;
  const GROUND_Y = 424;
  const PX = 240;
  const BEST_KEY = 'best-pogo';
  const SWEET_LO = 0.62;
  const SWEET_HI = 0.92;

  const DIFFS = {
    easy: { time: 60, speed: 205, gravity: 1500, jumpBase: 520, jumpPer: 380, spawn: 1.55, mult: 1.0 },
    medium: { time: 55, speed: 245, gravity: 1650, jumpBase: 540, jumpPer: 400, spawn: 1.25, mult: 1.15 },
    hard: { time: 50, speed: 285, gravity: 1800, jumpBase: 560, jumpPer: 430, spawn: 1.05, mult: 1.3 }
  };

  const OBSTACLE_KINDS = [
    { type: 'crate', h: 52, w: 46, color: '#c98a4b' },
    { type: 'rock', h: 68, w: 40, color: '#9aa3ad' },
    { type: 'fence', h: 44, w: 52, color: '#e0b073' },
    { type: 'log', h: 60, w: 54, color: '#a97447' }
  ];

  const state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'playing',
    timeLeft: 60,
    lives: 3,
    score: 0,
    best: 0,
    y: 0,
    vy: 0,
    charging: false,
    charge: 0,
    invuln: 0,
    worldT: 0,
    spawnT: 0.9,
    obstacles: [],
    stars: [],
    puffs: [],
    floats: [],
    clouds: [],
    msg: '',
    msgTimer: 0,
    shake: 0,
    lastHop: 0,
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

  function syncStats() {
    setText('stat-time', Math.max(0, Math.ceil(state.timeLeft)));
    setText('stat-hearts', Math.max(0, state.lives));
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

  function say(text, seconds) {
    state.msg = text;
    state.msgTimer = seconds || 1.2;
  }

  function puff(x, y, count, color) {
    for (let i = 0; i < count; i++) {
      state.puffs.push({
        x: x + rand(-14, 14),
        y: y + rand(-8, 8),
        vx: rand(-70, 70),
        vy: rand(-40, 90),
        r: rand(4, 9),
        life: rand(0.35, 0.7),
        color: color || 'rgba(230, 240, 255, 0.7)'
      });
    }
  }

  function floatText(text, x, y, color) {
    state.floats.push({ text: text, x: x, y: y, life: 1.1, color: color || '#ffe066' });
  }

  function newGame(diffKey) {
    const key = DIFFS[diffKey] ? diffKey : 'easy';
    state.diff = key;
    state.cfg = DIFFS[key];
    loadBest();
    state.phase = 'playing';
    state.timeLeft = state.cfg.time;
    state.lives = 3;
    state.score = 0;
    state.y = 0;
    state.vy = 0;
    state.charging = false;
    state.charge = 0;
    state.invuln = 0;
    state.worldT = 0;
    state.spawnT = 1.0;
    state.obstacles = [];
    state.stars = [];
    state.puffs = [];
    state.floats = [];
    state.msg = '';
    state.msgTimer = 0;
    state.shake = 0;
    state.result = null;
    showModal(false);
    const holdBtn = el('pogo-hold');
    if (holdBtn) holdBtn.classList.remove('charging');
    syncStats();
  }

  function holdStart() {
    if (state.phase !== 'playing') return false;
    if (state.y > 1) return false;
    state.charging = true;
    state.charge = 0;
    const holdBtn = el('pogo-hold');
    if (holdBtn) holdBtn.classList.add('charging');
    return true;
  }

  function release() {
    if (!state.charging) return false;
    state.charging = false;
    const charge = state.charge;
    state.charge = 0;
    const holdBtn = el('pogo-hold');
    if (holdBtn) holdBtn.classList.remove('charging');
    if (state.phase !== 'playing') return false;

    let jumpVy = state.cfg.jumpBase + state.cfg.jumpPer * charge;
    const perfect = charge >= SWEET_LO && charge <= SWEET_HI;
    if (perfect) {
      jumpVy += 90;
      state.score += 30;
      floatText('PERFECT +30', PX, GROUND_Y - 190, '#b6ff5c');
      say('💚 Perfect hop! +30', 0.9);
      puff(PX, GROUND_Y, 14, 'rgba(182, 255, 92, 0.8)');
    } else if (charge < 0.12) {
      say('Too weak — charge longer!', 0.9);
    }
    state.vy = jumpVy;
    state.lastHop = 1;
    puff(PX, GROUND_Y, 10, 'rgba(210, 230, 255, 0.65)');
    syncStats();
    return true;
  }

  function holdEnd() {
    if (!state.charging) return false;
    return release();
  }

  function spawnObstacle() {
    const kind = OBSTACLE_KINDS[Math.floor(Math.random() * OBSTACLE_KINDS.length)];
    state.obstacles.push({
      x: W + 60,
      h: kind.h + rand(-6, 10),
      w: kind.w,
      type: kind.type,
      color: kind.color,
      cleared: false
    });
    if (Math.random() < 0.8) {
      state.stars.push({
        x: W + 60 + rand(-10, 10),
        y: GROUND_Y - rand(120, 210),
        taken: false,
        bob: rand(0, Math.PI * 2)
      });
    }
  }

  function hit(obstacle) {
    if (state.invuln > 0) return;
    state.lives -= 1;
    state.invuln = 1.3;
    state.shake = 0.45;
    obstacle.hit = true;
    say('💥 Ouch! Watch the hurdle!', 1.2);
    floatText('OUCH', PX, GROUND_Y - 120, '#ff6b6b');
    puff(PX, GROUND_Y - 20, 12, 'rgba(255, 140, 140, 0.6)');
    syncStats();
    if (state.lives <= 0) finish(false);
  }

  function finish(won) {
    if (state.phase === 'over') return;
    state.phase = 'over';
    state.charging = false;
    const holdBtn = el('pogo-hold');
    if (holdBtn) holdBtn.classList.remove('charging');
    const timeBonus = won ? Math.round(state.timeLeft * 3) : 0;
    const finalScore = Math.round((state.score + timeBonus) * state.cfg.mult);
    if (finalScore > state.best) {
      state.best = finalScore;
      try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) {}
    }
    let title = '🦘 Hop Along!';
    if (finalScore >= 3000) title = '🏆 Pogo Legend!';
    else if (finalScore >= 1600) title = '✨ Spring Sprinter!';
    const text = 'You scored ' + finalScore + ' points with ' + Math.max(0, state.lives) +
      ' hearts to spare' + (won ? ' when the clock ran out.' : ' before wiping out.') + ' Best: ' + state.best + '.';
    state.result = { score: finalScore, lives: Math.max(0, state.lives), won: !!won };
    showModal(true, title, text);
    syncStats();
  }

  function update(dt) {
    if (state.phase === 'over') return;
    if (dt > 0.05) dt = 0.05;

    state.worldT += dt;
    state.msgTimer = Math.max(0, state.msgTimer - dt);
    state.shake = Math.max(0, state.shake - dt);
    state.invuln = Math.max(0, state.invuln - dt);

    for (let i = state.puffs.length - 1; i >= 0; i--) {
      const p = state.puffs[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.puffs.splice(i, 1);
    }
    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.y -= 40 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }

    // charging fills the spring
    if (state.charging) {
      state.charge = Math.min(1, state.charge + 1.35 * dt);
    }

    // vertical physics
    if (state.y > 0 || state.vy > 0) {
      state.vy -= state.cfg.gravity * dt;
      state.y += state.vy * dt;
      if (state.y <= 0) {
        state.y = 0;
        state.vy = 0;
      }
    }

    const speed = state.cfg.speed + Math.min(95, state.score * 0.025);
    state.spawnT -= dt;
    if (state.spawnT <= 0) {
      spawnObstacle();
      state.spawnT = state.cfg.spawn + rand(-0.15, 0.25);
    }

    for (let i = state.obstacles.length - 1; i >= 0; i--) {
      const ob = state.obstacles[i];
      ob.x -= speed * dt;
      const half = ob.w / 2 + 16;
      if (Math.abs(ob.x - PX) < half) {
        if (ob.hit) {
          // already counted, ignore
        } else if (state.y < ob.h - 6) {
          hit(ob);
        }
      } else if (!ob.cleared && ob.x < PX - 60) {
        ob.cleared = true;
        state.score += 10 + Math.round(ob.h * 0.1);
        floatText('+' + (10 + Math.round(ob.h * 0.1)), ob.x + 20, GROUND_Y - ob.h - 30, '#9fe8a6');
        syncStats();
      }
      if (ob.x < -80) state.obstacles.splice(i, 1);
    }

    for (let i = state.stars.length - 1; i >= 0; i--) {
      const st = state.stars[i];
      st.x -= speed * dt;
      st.bob += dt * 3;
      if (!st.taken && Math.abs(st.x - (PX + 6)) < 42 && Math.abs(st.y - (state.y + 96)) < 58) {
        st.taken = true;
        state.score += 30;
        floatText('+30 ⭐', st.x, st.y - 20, '#ffd166');
        puff(st.x, st.y, 8, 'rgba(255, 224, 130, 0.85)');
        syncStats();
      }
      if (st.x < -40 || st.taken) state.stars.splice(i, 1);
    }

    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finish(true);
    }
  }

  // ---------- drawing ----------
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawSky(ctx) {
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, '#12294d');
    sky.addColorStop(0.55, '#274d7c');
    sky.addColorStop(1, '#f2a65a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, GROUND_Y);

    // background stars
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (let i = 0; i < 40; i++) {
      const x = (i * 227 + 41) % W;
      const y = (i * 97 + 23) % 200;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(state.worldT * 0.8 + i));
      ctx.globalAlpha = tw;
      ctx.fillRect(x, y, 2.5, 2.5);
    }
    ctx.globalAlpha = 1;

    // moon
    const moon = ctx.createRadialGradient(736, 92, 8, 736, 92, 58);
    moon.addColorStop(0, 'rgba(255, 246, 213, 0.95)');
    moon.addColorStop(1, 'rgba(255, 236, 180, 0)');
    ctx.fillStyle = moon;
    ctx.beginPath();
    ctx.arc(736, 92, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(736, 92, 30, 0, Math.PI * 2);
    ctx.fill();

    // clouds
    for (const c of state.clouds) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.arc(c.x + c.r * 0.9, c.y + 8, c.r * 0.7, 0, Math.PI * 2);
      ctx.arc(c.x - c.r * 0.85, c.y + 9, c.r * 0.66, 0, Math.PI * 2);
      ctx.fill();
    }

    // hills
    ctx.fillStyle = '#22456b';
    ctx.beginPath();
    ctx.ellipse(190, GROUND_Y, 340, 120, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b3857';
    ctx.beginPath();
    ctx.ellipse(690, GROUND_Y, 380, 100, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // road
    const road = ctx.createLinearGradient(0, GROUND_Y - 8, 0, H);
    road.addColorStop(0, '#3d4c63');
    road.addColorStop(1, '#242f40');
    ctx.fillStyle = road;
    ctx.fillRect(0, GROUND_Y - 6, W, H - GROUND_Y + 6);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    const off = (state.worldT * 160) % 90;
    for (let x = -90 + off; x < W; x += 90) ctx.fillRect(x, GROUND_Y + 34, 44, 5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(0, GROUND_Y - 6, W, 3);
  }

  function drawObstacle(ctx, ob) {
    ctx.save();
    // shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(ob.x, GROUND_Y + 6, ob.w * 0.7, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    const left = ob.x - ob.w / 2;
    const top = GROUND_Y - ob.h;
    if (ob.type === 'crate') {
      ctx.fillStyle = ob.color;
      roundRect(ctx, left, top, ob.w, ob.h, 6);
      ctx.fill();
      ctx.strokeStyle = '#8a5a2b';
      ctx.lineWidth = 4;
      ctx.strokeRect(left + 4, top + 4, ob.w - 8, ob.h - 8);
      ctx.beginPath();
      ctx.moveTo(left + 4, top + 4);
      ctx.lineTo(left + ob.w - 4, top + ob.h - 4);
      ctx.moveTo(left + ob.w - 4, top + 4);
      ctx.lineTo(left + 4, top + ob.h - 4);
      ctx.stroke();
    } else if (ob.type === 'rock') {
      const grad = ctx.createLinearGradient(left, top, left, top + ob.h);
      grad.addColorStop(0, '#d6dde6');
      grad.addColorStop(1, '#9aa6b4');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(left, GROUND_Y);
      ctx.quadraticCurveTo(left - 4, top + 18, ob.x - 4, top + 4);
      ctx.quadraticCurveTo(ob.x + 12, top - 2, left + ob.w, top + 22);
      ctx.lineTo(left + ob.w, GROUND_Y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ob.x - 8, top + 20);
      ctx.lineTo(ob.x + 4, top + 34);
      ctx.stroke();
    } else if (ob.type === 'fence') {
      ctx.fillStyle = ob.color;
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(left + i * (ob.w / 3) + 3, top, ob.w / 3 - 8, ob.h);
      }
      ctx.fillRect(left - 2, top + 10, ob.w + 4, 6);
      ctx.fillRect(left - 2, top + ob.h - 14, ob.w + 4, 6);
    } else {
      // log
      ctx.fillStyle = ob.color;
      roundRect(ctx, left, top + 10, ob.w, ob.h - 10, 14);
      ctx.fill();
      ctx.fillStyle = '#8a5a35';
      ctx.beginPath();
      ctx.ellipse(left + ob.w, top + ob.h / 2 + 5, 8, ob.h / 2 - 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90, 55, 25, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(left + 8, top + 22);
      ctx.lineTo(left + ob.w - 12, top + 22);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStar(ctx, st) {
    ctx.save();
    ctx.translate(st.x, st.y + Math.sin(st.bob) * 5);
    ctx.rotate(Math.sin(st.bob * 0.6) * 0.2);
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 15 : 6.5;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawPlayer(ctx) {
    const feetY = GROUND_Y - state.y;
    const squash = state.charging ? state.charge * 0.35 : 0;
    const bodyLift = 118 * (1 - squash * 0.5);

    // shadow on the ground
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(PX, GROUND_Y + 6, 36, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(PX, feetY);

    if (state.invuln > 0 && Math.floor(state.invuln * 12) % 2 === 0) ctx.globalAlpha = 0.45;

    // legs and body
    const legTop = -bodyLift + 40;
    ctx.strokeStyle = '#2f7d8c';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-10, legTop + 26);
    ctx.lineTo(-12, -14);
    ctx.moveTo(10, legTop + 26);
    ctx.lineTo(12, -14);
    ctx.stroke();

    ctx.fillStyle = '#37b6c9';
    roundRect(ctx, -24, legTop, 48, 52, 18);
    ctx.fill();
    // arms
    ctx.strokeStyle = '#ffd9b3';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-18, legTop + 10);
    ctx.lineTo(-34, legTop - 2 + squash * 10);
    ctx.moveTo(18, legTop + 10);
    ctx.lineTo(34, legTop - 2 + squash * 10);
    ctx.stroke();
    // head
    ctx.fillStyle = '#ffd9b3';
    ctx.beginPath();
    ctx.arc(0, legTop - 20, 22, 0, Math.PI * 2);
    ctx.fill();
    // helmet
    ctx.fillStyle = '#ff6b6b';
    ctx.beginPath();
    ctx.arc(0, legTop - 24, 22, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-22, legTop - 26, 44, 6);
    // face
    ctx.fillStyle = '#3b2a1a';
    ctx.beginPath();
    ctx.arc(-8, legTop - 18, 2.8, 0, Math.PI * 2);
    ctx.arc(8, legTop - 18, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3b2a1a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, legTop - 12, 6, 0.2, Math.PI - 0.2);
    ctx.stroke();
    // helmet stripe
    ctx.fillStyle = '#ffe066';
    ctx.fillRect(-3, legTop - 46, 6, 12);

    // pogo stick: handle bar, shaft and spring in front of the rider
    const handleY = legTop + 18;
    const springTop = -18;
    const springBottom = -4;
    ctx.strokeStyle = '#b71c3c';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.lineTo(0, handleY);
    ctx.stroke();
    // spring
    ctx.strokeStyle = '#dbe4ee';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    for (let i = 0; i <= 9; i++) {
      const yy = springBottom + ((springTop - springBottom) * i) / 9 + squash * 16;
      const xx = i % 2 === 0 ? -11 : 11;
      if (i === 0) ctx.moveTo(0, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
    // pegs
    ctx.fillStyle = '#4a2f18';
    ctx.fillRect(-22, -8, 44, 7);
    // handlebars
    ctx.strokeStyle = '#b71c3c';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-20, handleY);
    ctx.lineTo(20, handleY);
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(-22, handleY, 5, 0, Math.PI * 2);
    ctx.arc(22, handleY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // charge meter above the player
    if (state.charging || state.charge > 0.02) {
      const mw = 132;
      const mx = PX - mw / 2;
      const my = GROUND_Y - 300;
      ctx.fillStyle = 'rgba(8, 20, 30, 0.65)';
      roundRect(ctx, mx - 6, my - 8, mw + 12, 30, 15);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      roundRect(ctx, mx, my, mw, 14, 7);
      ctx.fill();
      ctx.fillStyle = state.charge >= SWEET_LO && state.charge <= SWEET_HI ? '#b6ff5c' : '#ffd166';
      const fill = Math.max(6, mw * state.charge);
      roundRect(ctx, mx, my, fill, 14, 7);
      ctx.fill();
      // sweet zone marker stays visible above the fill
      ctx.fillStyle = 'rgba(30, 70, 10, 0.35)';
      ctx.fillRect(mx + mw * SWEET_LO, my, mw * (SWEET_HI - SWEET_LO), 14);
      ctx.strokeStyle = '#d6ff9e';
      ctx.lineWidth = 2;
      ctx.strokeRect(mx + mw * SWEET_LO, my + 1, mw * (SWEET_HI - SWEET_LO), 12);
      ctx.fillStyle = '#fff';
      ctx.font = '800 12px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SPRING POWER', PX, my - 14);
    }
  }

  function drawHud(ctx) {
    // hearts
    for (let i = 0; i < 3; i++) {
      ctx.font = '24px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.globalAlpha = i < state.lives ? 1 : 0.25;
      ctx.fillText('❤️', 24 + i * 30, 42);
    }
    ctx.globalAlpha = 1;

    // timer
    const barW = 240;
    const barX = (W - barW) / 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    roundRect(ctx, barX, 24, barW, 16, 8);
    ctx.fill();
    const frac = state.cfg.time ? Math.max(0, state.timeLeft / state.cfg.time) : 0;
    ctx.fillStyle = frac > 0.25 ? '#7bd88f' : '#ff6b6b';
    roundRect(ctx, barX, 24, Math.max(8, barW * frac), 16, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(6, 18, 28, 0.72)';
    roundRect(ctx, barX + 82, 46, 96, 24, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 13px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TIME ' + Math.max(0, Math.ceil(state.timeLeft)) + 's', barX + 130, 63);

    // score
    ctx.fillStyle = 'rgba(6, 18, 28, 0.65)';
    roundRect(ctx, W - 190, 22, 166, 40, 20);
    ctx.fill();
    ctx.fillStyle = '#ffe066';
    ctx.font = '900 20px "Nunito", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('⭐ ' + state.score, W - 172, 49);

    // message pill
    if (state.msgTimer > 0) {
      ctx.globalAlpha = Math.min(1, state.msgTimer * 2);
      ctx.fillStyle = 'rgba(10, 28, 40, 0.88)';
      roundRect(ctx, 250, 88, 400, 42, 21);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '800 16px "Nunito", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, 450, 115);
      ctx.globalAlpha = 1;
    }

    // floats
    ctx.font = '800 17px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.7));
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    const canvas = el('game-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    const shake = state.shake > 0 ? Math.sin(state.shake * 90) * state.shake * 14 : 0;
    ctx.translate(shake, 0);
    drawSky(ctx);
    for (const st of state.stars) drawStar(ctx, st);
    for (const ob of state.obstacles) drawObstacle(ctx, ob);
    drawPlayer(ctx);
    // puffs
    for (const p of state.puffs) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.8));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    drawHud(ctx);
  }

  // ---------- input ----------
  function bind() {
    const canvas = el('game-canvas');
    if (canvas) {
      canvas.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        holdStart();
      });
      canvas.addEventListener('pointerup', (event) => {
        event.preventDefault();
        holdEnd();
      });
      canvas.addEventListener('pointercancel', () => holdEnd());
      canvas.addEventListener('pointerleave', () => holdEnd());
    }
    const holdBtn = el('pogo-hold');
    if (holdBtn) {
      holdBtn.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        holdBtn.setPointerCapture && holdBtn.setPointerCapture(event.pointerId);
        holdStart();
      });
      holdBtn.addEventListener('pointerup', (event) => {
        event.preventDefault();
        holdEnd();
      });
      holdBtn.addEventListener('pointercancel', () => holdEnd());
      holdBtn.addEventListener('pointerleave', () => holdEnd());
      holdBtn.addEventListener('click', (event) => event.preventDefault());
    }
    let spaceDown = false;
    document.addEventListener('keydown', (event) => {
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        if (!spaceDown) {
          spaceDown = true;
          holdStart();
        }
      }
    });
    document.addEventListener('keyup', (event) => {
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        spaceDown = false;
        holdEnd();
      }
    });

    if (typeof window.initGameFrame === 'function') {
      window.initGameFrame({
        title: 'Pogo Stick',
        emoji: '🦘',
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
    for (let i = 0; i < 5; i++) {
      state.clouds.push({ x: rand(0, W), y: rand(60, 200), r: rand(30, 52) });
    }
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

  window.__pogo = {
    state: state,
    init: init,
    newGame: newGame,
    update: update,
    draw: draw,
    holdStart: holdStart,
    holdEnd: holdEnd,
    release: release,
    finish: finish,
    cfg: DIFFS,
    W: W,
    H: H,
    GROUND_Y: GROUND_Y,
    PX: PX,
    SWEET_LO: SWEET_LO,
    SWEET_HI: SWEET_HI
  };

  init();
})();
