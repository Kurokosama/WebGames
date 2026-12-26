#!/usr/bin/env node
'use strict';
/*
 * qa-harness.mjs — Kids Game Land local QA harness (15-round objective).
 *
 * For EVERY html page in the repo (lobby, retro menu, every games/<slug>/
 * page, plus stray dev pages) each round:
 *   1. Loads the page in headless Chrome at a desktop 1280x900 viewport,
 *      waits for load + fonts + settle.
 *   2. Captures a desktop screenshot (shot1) — the visual-review artifact.
 *   3. ACTUALLY PLAYS the page with real CDP input events: start/overlay
 *      buttons, canvas clicks/drags/holds, keyboard keys (biased by the
 *      how-to-play text), DOM buttons / pointer-cursor cells, text inputs,
 *      plus per-round profile hooks (difficulty change, viewport resize,
 *      restart + post-restart mini play, rapid double-clicks). Depth grows
 *      round over round (PROFILES below).
 *   4. Collects console errors, uncaught exceptions, Log errors, failed
 *      requests, HTTP 4xx/5xx, JS dialogs (auto-accepted + recorded).
 *   5. Runs programmatic render checks: page-level horizontal overflow,
 *      broken images, blank canvas, modal/game-over state, title.
 *   6. Fingerprints state before/after play (DOM text hash, canvas pixel
 *      sum, status-bar text) to prove the play changed something.
 *   7. Saves a post-play screenshot (shot2) for flagged pages only.
 *
 * Outputs (under --out):
 *   <slug>.png            shot1 for every page (input to visual review)
 *   <slug>-after.png      shot2 for flagged pages
 *   results.jsonl         one record per page
 *   summary.json          aggregates
 *   anomalies.txt         human-readable flag list
 *   vision-task-<i>.txt   shot1 path batches for visual-review subagents
 *
 * Usage: node scripts/qa-harness.mjs --round 1 --port 8790 --workers 8 --out /tmp/qa-r1
 *        [--only slug1,slug2] [--limit N]
 */
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { stat, readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize, relative } from 'node:path';

const ROOT = process.cwd();
const ARGV = process.argv.slice(2);
const arg = (name, d) => { const i = ARGV.indexOf(name); return i >= 0 ? ARGV[i + 1] : d; };
const ROUND = Number(arg('--round', '1'));
const PORT = Number(arg('--port', '8790'));
const WORKERS = Math.max(1, Math.min(10, Number(arg('--workers', '8'))));
const OUT = arg('--out', '/tmp/qa-r' + ROUND);
const ONLY = arg('--only', '') ? String(arg('--only', '')).split(',').map(s => s.trim()).filter(Boolean) : null;
const LIMIT = Number(arg('--limit', '0')) || 0;
const BASE = 'http://127.0.0.1:' + PORT;
const VIEWPORT = { width: 1280, height: 900 };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* Round depth profiles: how much actual play each page gets. */
const PROFILES = {
  1:  { actions: 8,  restart: false, difficulty: false, resize: false, hold: false, drag: false, rapid: false },
  2:  { actions: 12, restart: true,  difficulty: false, resize: false, hold: false, drag: false, rapid: false },
  3:  { actions: 16, restart: true,  difficulty: true,  resize: false, hold: false, drag: false, rapid: false },
  4:  { actions: 16, restart: true,  difficulty: true,  resize: false, hold: true,  drag: true,  rapid: false },
  5:  { actions: 18, restart: true,  difficulty: true,  resize: true,  hold: true,  drag: true,  rapid: false },
  6:  { actions: 20, restart: true,  difficulty: true,  resize: true,  hold: true,  drag: true,  rapid: true },
  7:  { actions: 20, restart: true,  difficulty: true,  resize: true,  hold: true,  drag: true,  rapid: true },
  8:  { actions: 22, restart: true,  difficulty: true,  resize: true,  hold: true,  drag: true,  rapid: true },
  9:  { actions: 24, restart: true,  difficulty: true,  resize: true,  hold: true,  drag: true,  rapid: true },
  10: { actions: 26, restart: true,  difficulty: true,  resize: true,  hold: true,  drag: true,  rapid: true },
  11: { actions: 26, restart: true,  difficulty: true,  resize: true,  hold: true,  drag: true,  rapid: true },
  12: { actions: 28, restart: true,  difficulty: true,  resize: true,  hold: true,  drag: true,  rapid: true },
  13: { actions: 28, restart: true,  difficulty: true,  resize: true,  hold: true,  drag: true,  rapid: true },
  14: { actions: 30, restart: true,  difficulty: true,  resize: true,  hold: true,  drag: true,  rapid: true },
  15: { actions: 32, restart: true,  difficulty: true,  resize: true,  hold: true,  drag: true,  rapid: true }
};
const profile = PROFILES[Math.min(15, Math.max(1, ROUND))] || PROFILES[1];

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
  '.map': 'application/json', '.md': 'text/markdown; charset=utf-8',
  '.fayaa': 'application/json'
};

function startServer() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, BASE);
      let file = normalize(join(ROOT, decodeURIComponent(url.pathname)));
      if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
      let st = null;
      try { st = await stat(file); } catch {}
      if (st && st.isDirectory()) { file = join(file, 'index.html'); try { st = await stat(file); } catch { st = null; } }
      if (!st || !st.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const body = await readFile(file);
      res.writeHead(200, {
        'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': body.length,
        'Cache-Control': 'no-store'
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(500); res.end('server error');
    }
  });
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

function slugFor(rel) {
  if (rel === 'index.html') return 'lobby';
  if (rel === 'retro-games.html') return 'retro';
  const m = rel.match(/^games\/([^/]+)\/(.+)\.html$/);
  if (m) return m[2] === 'index' ? m[1] : m[1] + '-' + m[2];
  return rel.replace(/\.html$/, '').replace(/\//g, '-');
}

function enumeratePages() {
  const out = [];
  const SKIP = new Set(['.git', 'node_modules', '.dsh', '.wrangler']);
  (function walk(dir) {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name);
      if (ent.isDirectory()) { if (!SKIP.has(ent.name)) walk(p); }
      else if (ent.name.endsWith('.html')) out.push(relative(ROOT, p));
    }
  })(ROOT);
  out.sort();
  return out.map(rel => ({ rel, url: BASE + '/' + rel, slug: slugFor(rel) }));
}

function findChrome() {
  const candidates = [
    process.env.CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
  ].filter(Boolean);
  return candidates.find(p => existsSync(p)) || null;
}

/* ------------------------------- CDP client ------------------------------- */
class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) { this.pending.get(m.id)(m); this.pending.delete(m.id); return; }
      for (const h of this.handlers) { try { h(m); } catch {} }
    };
  }
  send(method, params = {}, timeout = 8000) {
    return new Promise((resolve) => {
      const mid = ++this.id;
      const t = setTimeout(() => { this.pending.delete(mid); resolve({ __timeout: true, method }); }, timeout);
      this.pending.set(mid, (msg) => { clearTimeout(t); resolve(msg); });
      try { this.ws.send(JSON.stringify({ id: mid, method, params })); }
      catch { clearTimeout(t); resolve({ __error: true, method }); }
    });
  }
  on(fn) { this.handlers.push(fn); }
}

async function ev(cdp, expression, timeout = 20000) {
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true }, timeout);
  if (r.__timeout) throw new Error('evaluate timeout: ' + expression.slice(0, 60));
  const rd = r.result || {};
  if (rd.exceptionDetails) {
    const d = rd.exceptionDetails;
    throw new Error('evaluate threw: ' + (((d.exception && d.exception.description) || d.text) || '').slice(0, 200));
  }
  return rd.result ? rd.result.value : undefined;
}

/* --------------------------- injected page code --------------------------- */
const FP_SRC = `(() => {
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h; };
  const text = document.body ? document.body.innerText : '';
  let canvasHash = null;
  const c = document.querySelector('canvas');
  if (c) { try { const ctx = c.getContext('2d'); if (ctx && c.width > 0 && c.height > 0) { const w = Math.min(c.width, 300), h = Math.min(c.height, 300); const d = ctx.getImageData(0, 0, w, h).data; let sum = 0; for (let i = 0; i < d.length; i += 89) sum = (sum + d[i]) >>> 0; canvasHash = sum; } } catch (e) { canvasHash = 'err'; } }
  const stat = document.querySelector('.status-bar, .stat');
  // form values: solver/demo pages change state via textarea/select values,
  // which innerText never reflects
  let formHash = null;
  try {
    const vals = [...document.querySelectorAll('input,textarea,select')].map(el => (el.value !== undefined && el.value !== null ? String(el.value) : '')).join('|');
    formHash = vals ? hash(vals) : null;
  } catch (e) { formHash = 'err'; }
  return { textHash: hash(text), textLen: text.length, canvasHash, formHash, stat: (stat ? stat.innerText : '').replace(/\\s+/g, ' ').slice(0, 90) };
})()`;

const CHECKS_SRC = `(() => {
  const de = document.documentElement;
  const hOverflow = de.scrollWidth > window.innerWidth + 2;
  const brokenImgs = [...document.images].filter(im => im.getAttribute('src') && im.complete && im.naturalWidth === 0).length;
  let hasCanvas = false, canvasBlank = false;
  const c = document.querySelector('canvas');
  if (c) { hasCanvas = true; try { const ctx = c.getContext('2d'); if (ctx && c.width > 0 && c.height > 0) { const w = Math.min(c.width, 400), h = Math.min(c.height, 400); const d = ctx.getImageData(0, 0, w, h).data; const f0 = d[0], f1 = d[1], f2 = d[2], f3 = d[3]; let blank = true; for (let i = 0; i < d.length; i += 4) { if (d[i] !== f0 || d[i+1] !== f1 || d[i+2] !== f2 || d[i+3] !== f3) { blank = false; break; } } canvasBlank = blank; } } catch (e) {} }
  const modal = document.querySelector('#modal:not(.hidden)');
  const modalText = modal ? (((modal.querySelector('#modal-title') || {}).textContent || '') + ' ' + ((modal.querySelector('#modal-text') || {}).textContent || '')) : '';
  return { hOverflow, brokenImgs, hasCanvas, canvasBlank, modalVisible: !!modal,
    modalText: modalText.replace(/\\s+/g, ' ').trim().slice(0, 140),
    title: document.title || '', url: location.href, innerW: window.innerWidth };
})()`;

const DIFF_SRC = `(() => {
  const s = document.querySelector('select.difficulty-select');
  if (!s || s.options.length < 2) return 'none';
  s.selectedIndex = (s.selectedIndex + 1) % s.options.length;
  s.dispatchEvent(new Event('change', { bubbles: true }));
  return s.options[s.selectedIndex].value;
})()`;

/* The planner: inspects the live DOM and returns a list of input actions.
 * phase 'init' = dismiss start overlays / press start; phase 'play' = gameplay. */
const PLAN_SRC = `(function (profile, phase, hint, slug) {
  const vis = el => { if (!el || !el.getBoundingClientRect) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none' && parseFloat(s.opacity) > 0.05; };
  const NAV_RE = /back|home|menu|lobby|retro|exit|quit/i;
  const START_RE = /start|play|begin|ready|new game|again|tap|click|go|resume|continue/i;
  const actions = [];
  const info = { canvas: null, clickables: 0, startClicked: null, strategy: 'none' };
  const canvas = document.querySelector('canvas');
  let rect = null;
  if (canvas && vis(canvas)) { const r = canvas.getBoundingClientRect(); rect = { x: r.x, y: r.y, w: r.width, h: r.height }; }
  info.canvas = rect;
  const isLobby = (slug === 'lobby' || slug === 'retro');
  const clickables = (() => {
    let els = [...document.querySelectorAll('button,[role="button"],.btn,a.btn,select,input[type="button"],input[type="submit"],[onclick]')];
    const pointerEls = [...document.querySelectorAll('.game-area *, main *')].filter(el => { try { return getComputedStyle(el).cursor === 'pointer'; } catch (e) { return false; } });
    els = els.concat(pointerEls);
    const seen = new Set(); const out = [];
    for (const el of els) {
      if (seen.has(el)) continue; seen.add(el);
      if (!vis(el)) continue;
      if (el.closest && el.closest('.game-header')) continue;
      // cursor:pointer is inherited — never treat link descendants as their own
      // targets (clicking one would navigate through the ancestor anchor)
      if (el.closest && el.closest('a[href]')) continue;
      if (el.id === 'modal-btn' && phase !== 'init') continue;
      if (el.tagName === 'A') {
        const h = el.getAttribute('href') || '';
        // menu pages probe game cards separately (processPage); any anchor in
        // the play pool would navigate away mid-play
        if (isLobby) continue;
        if (h.startsWith('/')) continue;
        const t = (el.textContent || '').trim();
        if (NAV_RE.test(t) && t.length < 24) continue;
      }
      out.push(el);
    }
    info.clickables = out.length;
    return out;
  })();
  const rectOf = el => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  if (phase === 'init') {
    const modal = document.querySelector('#modal:not(.hidden)');
    if (modal) {
      const mb = modal.querySelector('#modal-btn, button');
      if (mb && vis(mb)) { const p = rectOf(mb); actions.push({ type: 'click', x: Math.round(p.x), y: Math.round(p.y) }); info.startClicked = (mb.id || (mb.textContent || '').trim()).slice(0, 24); info.strategy = 'modal'; return { actions, info }; }
    }
    const startEl = clickables.find(el => START_RE.test(((el.textContent || '') + ' ' + (el.value || '')).trim()));
    if (startEl) { const p = rectOf(startEl); actions.push({ type: 'click', x: Math.round(p.x), y: Math.round(p.y) }); info.startClicked = ((startEl.textContent || startEl.value || '').trim()).slice(0, 24); info.strategy = 'start-button'; return { actions, info }; }
    info.strategy = 'no-start';
    return { actions, info };
  }
  const n = profile.actions;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const keyList = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'w', 'a', 's', 'd', 'Enter'];
  const hintKeys = [];
  if (/arrow|left|right|up|down/i.test(hint)) hintKeys.push('ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown');
  if (/space/i.test(hint)) hintKeys.push(' ');
  if (/wasd/i.test(hint)) hintKeys.push('w', 'a', 's', 'd');
  if (/enter|return/i.test(hint)) hintKeys.push('Enter');
  if (rect) {
    info.strategy = 'canvas';
    const inset = 0.18;
    const px = () => Math.round(rnd(rect.x + rect.w * inset, rect.x + rect.w * (1 - inset)));
    const py = () => Math.round(rnd(rect.y + rect.h * inset, rect.y + rect.h * (1 - inset)));
    const nClicks = Math.max(3, Math.round(n * 0.45));
    for (let i = 0; i < nClicks; i++) actions.push({ type: 'click', x: px(), y: py(), rapid: profile.rapid && i % 3 === 2 });
    {
      // every canvas game gets at least one drag (drag-based games like Klotski
      // never respond to clicks alone); profile.drag adds a vertical drag too
      const cy = Math.round(rect.y + rect.h / 2);
      actions.push({ type: 'drag', x1: Math.round(rect.x + rect.w * 0.25), y1: cy, x2: Math.round(rect.x + rect.w * 0.75), y2: cy, steps: 10 });
      if (profile.drag) {
        const cx = Math.round(rect.x + rect.w / 2);
        actions.push({ type: 'drag', x1: cx, y1: Math.round(rect.y + rect.h * 0.3), x2: cx, y2: Math.round(rect.y + rect.h * 0.7), steps: 10 });
      }
    }
    if (profile.hold) { actions.push({ type: 'key', key: ' ', hold: 550 }); actions.push({ type: 'key', key: 'ArrowUp', hold: 550 }); }
    const pool = hintKeys.length ? hintKeys.concat(keyList) : keyList;
    const nKeys = Math.max(2, n - actions.length);
    for (let i = 0; i < nKeys; i++) actions.push({ type: 'key', key: pool[Math.floor(Math.random() * pool.length)] });
    while (actions.length > n) actions.pop();
    while (actions.length < n) actions.push({ type: 'click', x: px(), y: py() });
  } else {
    const inputs = [...document.querySelectorAll('input[type="text"],input[type="search"],input[type="number"],input:not([type]),textarea')].filter(vis);
    inputs.forEach((inp, i) => { inp.setAttribute('data-qa-input', String(i)); actions.push({ type: 'focus-input', sel: '[data-qa-input="' + i + '"]', text: i === 0 ? 'play' : 'test' }); });
    const pool = clickables.slice();
    const k = Math.min(pool.length, Math.max(2, n - actions.length));
    const start = Math.floor(Math.random() * Math.max(1, pool.length - k));
    for (let i = 0; i < k; i++) { const el = pool[(start + i) % pool.length]; if (!el) break; const p = rectOf(el); actions.push({ type: 'click', x: Math.round(p.x), y: Math.round(p.y), rapid: profile.rapid && i % 4 === 3 }); }
    info.strategy = inputs.length || pool.length ? 'dom' : 'none';
    if (!actions.length) actions.push({ type: 'wait', ms: 600 });
  }
  return { actions, info };
})`;

/* ------------------------------ input helpers ----------------------------- */
const VK = { 'ArrowLeft': 37, 'ArrowUp': 38, 'ArrowRight': 39, 'ArrowDown': 40, ' ': 32, 'Enter': 13, 'Escape': 27, 'w': 87, 'a': 65, 's': 83, 'd': 68, 'r': 82 };
const CODE = { 'ArrowLeft': 'ArrowLeft', 'ArrowUp': 'ArrowUp', 'ArrowRight': 'ArrowRight', 'ArrowDown': 'ArrowDown', ' ': 'Space', 'Enter': 'Enter', 'Escape': 'Escape', 'w': 'KeyW', 'a': 'KeyA', 's': 'KeyS', 'd': 'KeyD', 'r': 'KeyR' };

async function clickAt(cdp, x, y, rapid) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }, 5000);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }, 5000);
  if (rapid) {
    await sleep(60);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 2 }, 5000);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 2 }, 5000);
  }
}

async function dragPath(cdp, a) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x1, y: a.y1, button: 'none' }, 5000);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x1, y: a.y1, button: 'left', clickCount: 1, buttons: 1 }, 5000);
  const steps = a.steps || 10;
  for (let i = 1; i <= steps; i++) {
    const x = Math.round(a.x1 + (a.x2 - a.x1) * i / steps);
    const y = Math.round(a.y1 + (a.y2 - a.y1) * i / steps);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 }, 5000);
    await sleep(24);
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: a.x2, y: a.y2, button: 'left', clickCount: 1 }, 5000);
}

async function keyEvent(cdp, key, hold) {
  const vk = VK[key] !== undefined ? VK[key] : key.toUpperCase().charCodeAt(0);
  const code = CODE[key] || ('Key' + key.toUpperCase());
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }, 5000);
  await sleep(hold || 70);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }, 5000);
}

async function execActions(cdp, actions) {
  for (const a of actions) {
    try {
      if (a.type === 'click') await clickAt(cdp, a.x, a.y, a.rapid);
      else if (a.type === 'drag') await dragPath(cdp, a);
      else if (a.type === 'key') await keyEvent(cdp, a.key, a.hold);
      else if (a.type === 'focus-input') {
        await ev(cdp, `(() => { const el = document.querySelector('${a.sel}'); if (el) { el.focus(); if (el.select) el.select(); } return !!el; })()`, 5000);
        await cdp.send('Input.insertText', { text: a.text || 'play' }, 5000);
        await keyEvent(cdp, 'Enter', 70);
      }
      else if (a.type === 'wait') await sleep(a.ms || 300);
    } catch (e) { /* one bad action must not kill the page run */ }
    await sleep(220 + Math.floor(Math.random() * 200));
  }
}

async function resizeHook(cdp) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false }, 5000);
  await sleep(650);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false }, 5000);
  await sleep(450);
}

/* -------------------------------- worker ---------------------------------- */
const chromes = [];

async function spawnWorker(i, pages, results) {
  const chromePath = spawnWorker.chromePath;
  const debugPort = 9301 + i;
  const profileDir = '/tmp/qa-harness-r' + ROUND + '-w' + i;
  try { rmSync(profileDir, { recursive: true, force: true }); } catch {}
  const chrome = spawn(chromePath, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--disable-default-apps', '--disable-popup-blocking',
    '--remote-debugging-port=' + debugPort, '--user-data-dir=' + profileDir,
    '--window-size=' + VIEWPORT.width + ',' + VIEWPORT.height, 'about:blank'
  ], { stdio: 'ignore' });
  chromes.push(chrome);

  let wsUrl = null;
  for (let t = 0; t < 100 && !wsUrl; t++) {
    try {
      const list = await (await fetch('http://127.0.0.1:' + debugPort + '/json/list')).json();
      const page = list.find(x => x.type === 'page');
      if (page) wsUrl = page.webSocketDebuggerUrl;
    } catch {}
    if (!wsUrl) await sleep(100);
  }
  if (!wsUrl) { console.log('[w' + i + '] chrome did not expose CDP — worker skipped'); return { died: true, done: 0 }; }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws error')); setTimeout(() => rej(new Error('ws open timeout')), 10000); });
  const cdp = new Cdp(ws);

  const w = { i, current: null, issues: [], dialogs: [], loadWaiter: null };
  cdp.on(msg => {
    const m = msg.method;
    if (m === 'Page.javascriptDialogOpening') {
      cdp.send('Page.handleJavaScriptDialog', { accept: true, promptText: 'QA Player' }, 5000);
      if (w.current) w.dialogs.push({ page: w.current, message: String(msg.params.message).slice(0, 120) });
      return;
    }
    if (m === 'Inspector.targetCrashed') { if (w.current) w.issues.push({ page: w.current, type: 'renderer.crashed', text: 'target crashed' }); return; }
    if (m === 'Page.loadEventFired') { if (w.loadWaiter) { w.loadWaiter(); w.loadWaiter = null; } return; }
    if (!w.current) return;
    if (m === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      w.issues.push({ page: w.current, type: 'exception', text: ((d.exception && (d.exception.description || d.exception.value)) || d.text || '').slice(0, 400) });
    } else if (m === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      w.issues.push({ page: w.current, type: 'console.error', text: msg.params.args.map(a => a.value ?? a.description ?? a.type).join(' ').slice(0, 400) });
    } else if (m === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      const e = msg.params.entry;
      w.issues.push({ page: w.current, type: 'log.error', text: ((e.text + (e.url ? ' @ ' + e.url : ''))).slice(0, 400) });
    } else if (m === 'Network.loadingFailed') {
      const p = msg.params;
      if (p.blockedReason === 'csp' || p.canceled) return;
      w.issues.push({ page: w.current, type: 'request.failed', text: String(p.errorText).slice(0, 200) });
    } else if (m === 'Network.responseReceived') {
      const r = msg.params.response;
      if (r.status >= 400) w.issues.push({ page: w.current, type: 'http.' + r.status, text: String(r.url).slice(0, 300) });
    }
  });

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

  const waitLoad = (timeout = 15000) => new Promise((resolve) => {
    w.loadWaiter = resolve;
    setTimeout(() => { if (w.loadWaiter === resolve) { w.loadWaiter = null; resolve('timeout'); } }, timeout);
  });

  let done = 0;
  for (let idx = workerQueue.next(); idx < pages.length; idx = workerQueue.next()) {
    if (chrome.exitCode !== null || chrome.signalCode) {
      console.log('[w' + i + '] CHROME DIED before page ' + idx);
      results.push({ slug: pages[idx].slug, url: pages[idx].url, round: ROUND, fatal: 'chrome.died', durationMs: 0 });
      workerQueue.unshift(idx);
      break;
    }
    const page = pages[idx];
    const rec = await processPage(cdp, w, page, waitLoad, results.length);
    results.push(rec);
    done++;
    if (rec.anomalies && rec.anomalies.length) console.log('[w' + i + '] ' + rec.slug + ' FLAGS: ' + rec.anomalies.join(', '));
    else console.log('[w' + i + '] ' + rec.slug + ' ok (' + (rec.durationMs / 1000).toFixed(1) + 's, ' + rec.play.strategy + ')');
  }
  try { ws.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  return { died: chrome.exitCode !== null && chrome.signalCode === null && done < pages.length, done };
}

/* simple shared queue cursor */
const workerQueue = { pos: 0, next() { return this.pos++; }, unshift(i) { this.pos = Math.min(this.pos, i); } };

const GAMEOVER_RE = /game over|time.?s? ?up|out of|lost|fail|try again|no .* left|游戏结束/i;

async function processPage(cdp, w, page, waitLoad) {
  w.current = page.slug;
  w.issues = [];
  w.dialogs = [];
  const rec = { slug: page.slug, url: page.url, round: ROUND, profile: profile };
  // filesystem-safe slug: nested demo pages (games/klotski/hashmap/…) produce
  // slugs with slashes that would break join(OUT, slug + '.png')
  const fsSlug = page.slug.replace(/[^A-Za-z0-9._-]/g, '-');
  const t0 = Date.now();
  let shot2Wanted = false;
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false }, 8000);
    // navigate + wait for load (one retry, like full-qa)
    let loaded = false;
    for (let attempt = 0; attempt < 2 && !loaded; attempt++) {
      const lw = waitLoad(15000);
      const nav = await cdp.send('Page.navigate', { url: page.url }, 15000);
      if (nav.__timeout) w.issues.push({ page: page.slug, type: 'navigate.timeout', text: 'Page.navigate unanswered in 15s' });
      else if ((await lw) !== 'timeout') loaded = true;
    }
    rec.loadOk = loaded;
    if (!loaded) w.issues.push({ page: page.slug, type: 'load.timeout', text: 'load event > 15s after retry' });
    // fonts best-effort + settle
    try { await cdp.send('Runtime.evaluate', { expression: 'document.fonts.ready', awaitPromise: true }, 4000); } catch {}
    await sleep(1100);
    // Boot wait: heavy canvas pages (e.g. spider-solitaire inlines ~1.5MB of
    // Phaser) show their own loading spinner until the engine boots; shooting
    // during boot records a blank felt + spinner (round-2 false P0). Poll until
    // every visible loading/spinner overlay is gone, max 5s, then settle 250ms.
    try {
      await cdp.send('Runtime.evaluate', { expression: `(async () => {
        const t0 = Date.now();
        const sel = '.pleasewait, .lds-spinner, [class*="loading"], [class*="spinner"], [id*="loading"], [id*="spinner"]';
        const visible = () => [...document.querySelectorAll(sel)].filter(el => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
        });
        while (Date.now() - t0 < 5000) { if (visible().length === 0) break; await new Promise(r => setTimeout(r, 150)); }
        return true;
      })()`, awaitPromise: true }, 8000);
    } catch {}
    // canvas readiness gate: slow-booting engines (Phaser ~1.5MB inline, e.g.
    // spider-solitaire) leave a blank felt + spinner mid-boot; the overlay poll
    // can be fooled by zero-size spinner containers. Wait until the first canvas
    // has actual drawn pixels (luma variance), max 6s, then settle.
    try {
      await cdp.send('Runtime.evaluate', {
        expression: `(async function () {
          const t0 = Date.now();
          while (Date.now() - t0 < 6000) {
            const c = document.querySelector('canvas');
            if (c && c.width > 0) {
              const tmp = document.createElement('canvas'); tmp.width = 60; tmp.height = 40;
              const x = tmp.getContext('2d');
              try {
                x.drawImage(c, 0, 0, 60, 40);
                const d = x.getImageData(0, 0, 60, 40).data;
                let mn = 255, mx = 0;
                for (let i = 0; i < d.length; i += 4) { const l = 0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2]; if (l < mn) mn = l; if (l > mx) mx = l; }
                if (mx - mn > 12) return true;
              } catch (e) {}
            }
            await new Promise(r => setTimeout(r, 200));
          }
          return false;
        })()`,
        awaitPromise: true,
      }, 9000);
    } catch {}
    await sleep(1800); // intro fades (canvas-internal, e.g. qix) finish within ~2s
    // shot1 — the visual-review artifact for EVERY page.
    // Round 34: under 8-worker load a single 15s Page.captureScreenshot can time
    // out (monopoly) and the silent skip left a MISSING SHOT tile in the sheet.
    // Retry up to 3 times before giving up so a loaded machine still yields a shot.
    rec.shot1 = null;
    let shot = null;
    for (let attempt = 0; attempt < 3 && !(shot && shot.result && shot.result.data); attempt++) {
      if (attempt > 0) await sleep(2500);
      shot = await cdp.send('Page.captureScreenshot', { format: 'png' }, 15000);
    }
    // CDP responses wrap the payload in { id, result } — unwrap before reading
    if (shot && shot.result && shot.result.data) {
      const p = join(OUT, fsSlug + '.png');
      await writeFile(p, Buffer.from(shot.result.data, 'base64'));
      rec.shot1 = p;
    }
    // pre-play fingerprint + hint
    const pre = await ev(cdp, FP_SRC);
    const hint = await ev(cdp, `(() => { const el = document.querySelector('.how-to-play'); return el ? el.textContent.slice(0, 400) : ''; })()`, 8000);
    // init phase: dismiss start overlay / press start
    const initPlan = await ev(cdp, '(' + PLAN_SRC + ')(' + JSON.stringify(profile) + ',"init",' + JSON.stringify(hint || '') + ',' + JSON.stringify(page.slug) + ')');
    await execActions(cdp, (initPlan && initPlan.actions) || []);
    await sleep(650);
    // lobby/retro: opening game cards IS the play — probe up to 3 cards with
    // real clicks, then navigate back so post-checks run on the menu page
    let cardProbed = null;
    if (page.slug === 'lobby' || page.slug === 'retro') {
      const issueMark = w.issues.length;
      const dialogMark = w.dialogs.length;
      try {
        const hrefs = await ev(cdp, `(() => {
          const out = [];
          for (const a of document.querySelectorAll('a[href]')) {
            const h = a.getAttribute('href') || '';
            if (!h || h.indexOf('games/') < 0) continue;
            const r = a.getBoundingClientRect();
            if (r.width < 10 || r.height < 10) continue;
            out.push(h);
            if (out.length >= 3) break;
          }
          return out;
        })()`, 8000);
        for (const h of (Array.isArray(hrefs) ? hrefs : [])) {
          // cards may sit below the fold — scroll into view, then click the fresh center
          const pt = await ev(cdp, `(() => {
            const a = [...document.querySelectorAll('a[href]')].find(el => (el.getAttribute('href') || '') === ${JSON.stringify(h)});
            if (!a) return null;
            a.scrollIntoView({ block: 'center' });
            const r = a.getBoundingClientRect();
            return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
          })()`, 8000);
          if (!pt) continue;
          await clickAt(cdp, pt.x, pt.y, false);
          await sleep(950);
          cardProbed = h;
          const lw = waitLoad(15000);
          await cdp.send('Page.navigate', { url: page.url }, 15000);
          await lw;
          await sleep(900);
        }
      } catch { /* best-effort probe */ }
      // game-document noise from the probe belongs to that game's own record later
      w.issues.length = Math.min(issueMark, w.issues.length);
      w.dialogs.length = Math.min(dialogMark, w.dialogs.length);
      rec.cardProbed = cardProbed;
    }
    // difficulty hook
    if (profile.difficulty) {
      try { rec.difficultyChanged = await ev(cdp, DIFF_SRC, 8000); } catch { rec.difficultyChanged = 'err'; }
      await sleep(500);
    }
    // play phase
    const playPlan = await ev(cdp, '(' + PLAN_SRC + ')(' + JSON.stringify(profile) + ',"play",' + JSON.stringify(hint || '') + ',' + JSON.stringify(page.slug) + ')');
    rec.play = { strategy: (playPlan && playPlan.info && playPlan.info.strategy) || 'none', startClicked: (initPlan && initPlan.info && initPlan.info.startClicked) || null, clickables: (playPlan && playPlan.info && playPlan.info.clickables) || 0 };
    const seq = (playPlan && playPlan.actions) || [];
    rec.play.planned = seq.length;
    let executed = 0;
    for (let i = 0; i < seq.length; i++) {
      if (profile.resize && i === Math.floor(seq.length / 2)) await resizeHook(cdp);
      await execActions(cdp, [seq[i]]);
      executed++;
    }
    rec.play.executed = executed;
    // restart hook + post-restart mini play
    if (profile.restart) {
      const r = await ev(cdp, `(() => { const b = document.querySelector('#restart-btn'); if (!b) return null; const rr = b.getBoundingClientRect(); return (rr.width > 4 && rr.height > 4) ? { x: rr.x + rr.width / 2, y: rr.y + rr.height / 2 } : null; })()`, 8000);
      if (r) {
        await clickAt(cdp, Math.round(r.x), Math.round(r.y), false);
        await sleep(550);
        const p2 = await ev(cdp, '(' + PLAN_SRC + ')(' + JSON.stringify(profile) + ',"play",' + JSON.stringify(hint || '') + ',' + JSON.stringify(page.slug) + ')');
        await execActions(cdp, ((p2 && p2.actions) || []).slice(0, 5));
        rec.play.restarted = true;
      }
    }
    // post fingerprint + checks
    const post = await ev(cdp, FP_SRC);
    const checks = await ev(cdp, CHECKS_SRC);
    rec.checks = checks;
    rec.stateChanged = {
      text: pre.textHash !== post.textHash || pre.textLen !== post.textLen,
      canvas: pre.canvasHash !== post.canvasHash,
      stat: pre.stat !== post.stat,
      form: pre.formHash !== post.formHash
    };
    rec.gameOverSeen = !!(checks.modalVisible && GAMEOVER_RE.test(checks.modalText));
    // navigation detection
    const preUrl = page.url.replace(/\/$/, '');
    const postUrl = String(checks.url || '').replace(/\/$/, '');
    rec.navigatedTo = postUrl !== preUrl && postUrl !== 'about:blank' ? checks.url : null;
    // error consolidation (favicon noise filtered, like full-qa)
    rec.errors = w.issues.filter(x => !String(x.text).includes('favicon.ico'));
    rec.dialogs = w.dialogs.slice();
    // anomalies
    const anomalies = [];
    if (!rec.loadOk) anomalies.push('load-fail');
    for (const e of rec.errors) anomalies.push(e.type);
    if (checks.hOverflow) anomalies.push('h-overflow');
    if (checks.brokenImgs > 0) anomalies.push('broken-img:' + checks.brokenImgs);
    if (checks.hasCanvas && checks.canvasBlank) anomalies.push('canvas-blank');
    const anyChanged = rec.stateChanged.text || rec.stateChanged.canvas || rec.stateChanged.stat || rec.stateChanged.form;
    // menu pages prove interactivity by opening cards (cardProbed)
    if (!anyChanged && !cardProbed) anomalies.push('no-state-change');
    if (rec.navigatedTo && page.slug !== 'lobby' && page.slug !== 'retro') anomalies.push('unexpected-nav');
    rec.anomalies = anomalies;
    shot2Wanted = anomalies.length > 0;
    if (shot2Wanted) {
      const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' }, 15000);
      if (shot2 && shot2.result && shot2.result.data) {
        const p = join(OUT, fsSlug + '-after.png');
        await writeFile(p, Buffer.from(shot2.result.data, 'base64'));
        rec.shot2 = p;
      }
    }
  } catch (e) {
    rec.fatal = String((e && e.message) || e).slice(0, 300);
    rec.anomalies = ['fatal:' + rec.fatal.slice(0, 60)];
    shot2Wanted = true;
    try {
      const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' }, 8000);
      if (shot2 && shot2.result && shot2.result.data) {
        const p = join(OUT, fsSlug + '-after.png');
        await writeFile(p, Buffer.from(shot2.result.data, 'base64'));
        rec.shot2 = p;
      }
    } catch {}
  }
  rec.durationMs = Date.now() - t0;
  w.current = null;
  return rec;
}

/* --------------------------------- main ----------------------------------- */
try {
  mkdirSync(OUT, { recursive: true });
  const server = await startServer();
  console.log('qa-harness r' + ROUND + ': serving ' + ROOT + ' at ' + BASE + ' → ' + OUT);
  let pages = enumeratePages();
  if (ONLY) pages = pages.filter(p => ONLY.includes(p.slug));
  if (LIMIT) pages = pages.slice(0, LIMIT);
  console.log('qa-harness r' + ROUND + ': ' + pages.length + ' pages, ' + WORKERS + ' workers, profile actions=' + profile.actions);
  spawnWorker.chromePath = findChrome();
  if (!spawnWorker.chromePath) throw new Error('no Chrome found');

  const t0 = Date.now();
  const results = [];
  workerQueue.pos = 0;
  const workerResults = await Promise.all(
    Array.from({ length: Math.min(WORKERS, pages.length) }, (_, i) => spawnWorker(i, pages, results))
  );
  const durationMs = Date.now() - t0;

  // stable order by original page list
  const order = new Map(pages.map((p, i) => [p.slug, i]));
  results.sort((a, b) => (order.get(a.slug) ?? 1e9) - (order.get(b.slug) ?? 1e9));

  await writeFile(join(OUT, 'results.jsonl'), results.map(r => JSON.stringify(r)).join('\n') + '\n');

  const flagged = results.filter(r => (r.anomalies && r.anomalies.length));
  const summary = {
    round: ROUND, pages: pages.length, processed: results.length, durationMs,
    workers: workerResults.map(w => ({ died: !!w.died, done: w.done })),
    flagged: flagged.length,
    anomalyCounts: results.reduce((m, r) => { for (const a of (r.anomalies || [])) m[a] = (m[a] || 0) + 1; return m; }, {}),
    fatal: results.filter(r => r.fatal).map(r => r.slug + ': ' + r.fatal),
    chromeDied: workerResults.some(w => w.died)
  };
  await writeFile(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));

  const lines = results.filter(r => r.anomalies && r.anomalies.length)
    .map(r => r.slug + ': ' + r.anomalies.join(', ') + (r.errors && r.errors.length ? ' | ' + r.errors.map(e => e.type + ':' + e.text.slice(0, 100)).join(' ;; ') : ''));
  writeFileSync(join(OUT, 'anomalies.txt'), lines.join('\n') + (lines.length ? '\n' : ''));

  // vision batches: shot1 paths split across 8 review tasks
  const shots = results.filter(r => r.shot1).map(r => r.shot1);
  const TASKS = Math.min(8, Math.max(1, Math.ceil(shots.length / 5)));
  for (let t = 0; t < TASKS; t++) {
    const batch = [];
    for (let i = t; i < shots.length; i += TASKS) batch.push(shots[i]);
    writeFileSync(join(OUT, 'vision-task-' + (t + 1) + '.txt'), batch.join('\n') + '\n');
  }

  console.log('\n=== ROUND ' + ROUND + ' HARNESS SUMMARY ===');
  console.log('pages: ' + summary.processed + '/' + pages.length + ' in ' + (durationMs / 1000).toFixed(0) + 's');
  console.log('flagged pages: ' + flagged.length);
  console.log('anomaly counts: ' + JSON.stringify(summary.anomalyCounts));
  if (summary.fatal.length) console.log('fatal: ' + summary.fatal.join(' | '));
  if (summary.chromeDied) console.log('WARNING: a worker chrome died — re-run missing pages with --only');
  console.log('vision tasks: ' + TASKS + ' (vision-task-1..' + TASKS + '.txt)');

  try { server.close(); } catch {}
  for (const c of chromes) { try { c.kill('SIGKILL'); } catch {} }
  process.exit(summary.chromeDied || summary.fatal.length ? 1 : 0);
} catch (e) {
  console.error('qa-harness failed:', e);
  for (const c of chromes) { try { c.kill('SIGKILL'); } catch {} }
  process.exit(1);
}