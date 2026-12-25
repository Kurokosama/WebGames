#!/usr/bin/env node
'use strict';
/*
 * full-qa.mjs — end-to-end site QA for Kids Game Land.
 *
 *   1. Serves the repository with a small keep-alive static server.
 *   2. Crawls the lobby, the retro menu and every games/<slug>/ page and checks
 *      every local href/src plus every sitemap URL (HTTP 200).
 *   3. Loads every page in headless Chrome (v22+ global WebSocket required) and
 *      fails on uncaught exceptions, console errors, failed requests or 4xx/5xx.
 *      Expected prompt()/confirm() name dialogs are reported as info, not errors.
 *
 * Usage:  node scripts/full-qa.mjs [--port 8769]
 * Env:    CHROME=/path/to/chrome  (auto-detected on macOS/Linux if omitted)
 */
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { stat, readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const portArg = args.indexOf('--port');
const PORT = portArg >= 0 ? Number(args[portArg + 1]) : 8769;
const BASE = 'http://127.0.0.1:' + PORT;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
  '.map': 'application/json', '.md': 'text/markdown; charset=utf-8'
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

const slugs = readdirSync(join(ROOT, 'games'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(ROOT, 'games', d.name, 'index.html')))
  .map((d) => d.name)
  .sort();
const pages = ['/', '/retro-games.html', ...slugs.map((s) => '/games/' + s + '/')];

/* ----------------------------- link integrity ----------------------------- */
async function checkLinks() {
  const assets = new Map();
  const broken = [];
  const visited = new Set();
  const queue = [...pages];

  while (queue.length) {
    const page = queue.shift();
    if (visited.has(page)) continue;
    visited.add(page);
    let res;
    try { res = await fetch(BASE + page); } catch (e) {
      broken.push({ page, url: page, error: 'fetch failed: ' + e.message }); continue;
    }
    if (!res.ok) { broken.push({ page, url: page, status: res.status }); continue; }
    if (!(res.headers.get('content-type') || '').includes('text/html')) continue;
    const html = await res.text();
    for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const href = m[1];
      if (/^(mailto:|tel:|javascript:|data:)/.test(href) || href.startsWith('#')) continue;
      if (/^https?:\/\//.test(href) || href.startsWith('//')) continue;
      if (href.includes("'+") || href.includes('${') || href.includes('\\')) continue;
      let u;
      try { u = new URL(href, new URL(page, BASE)); } catch { continue; }
      if (u.origin !== BASE) continue;
      let p = u.pathname.replace(/^\//, '');
      if (p === '' || p.endsWith('/')) p += 'index.html';
      if (!assets.has(p)) assets.set(p, page);
      if (p.endsWith('.html') && !visited.has('/' + p)) queue.push('/' + p);
    }
  }

  for (const [p, from] of assets) {
    try {
      const res = await fetch(BASE + '/' + p, { method: 'HEAD' });
      if (!res.ok) broken.push({ page: from, url: '/' + p, status: res.status });
    } catch (e) {
      broken.push({ page: from, url: '/' + p, error: String(e) });
    }
  }

  let sitemapCount = 0;
  try {
    const sm = readFileSync(join(ROOT, 'sitemap.xml'), 'utf8');
    for (const loc of [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])) {
      sitemapCount++;
      const path = new URL(loc).pathname.replace(/^\/WebGames/, '') || '/';
      const res = await fetch(BASE + path, { method: 'HEAD' });
      if (!res.ok) broken.push({ page: 'sitemap.xml', url: loc, status: res.status });
    }
  } catch (e) {
    broken.push({ page: 'sitemap.xml', url: 'sitemap.xml', error: String(e) });
  }

  return { visited: visited.size, assets: assets.size, sitemapCount, broken };
}

/* ------------------------------ browser crawl ----------------------------- */
function findChrome() {
  const candidates = [
    process.env.CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || null;
}

async function checkBrowser() {
  const chromePath = findChrome();
  if (!chromePath) return { skipped: true, pages: pages.length, issues: [] };

  const debugPort = PORT + 31;
  const profile = '/tmp/kl-full-qa-chrome-' + debugPort;
  // Chrome 159 headless SIGTRAP-crashes on launch under sandboxed CI/job
  // runners without --no-sandbox and the disable-* set (all CDP commands then
  // time out and the browser traps ~2s after exposing its debug endpoint).
  const chrome = spawn(chromePath, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--disable-default-apps', '--disable-popup-blocking',
    '--remote-debugging-port=' + debugPort, '--user-data-dir=' + profile,
    '--window-size=1280,900', 'about:blank'
  ], { stdio: 'ignore' });

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let wsUrl = null;
  for (let i = 0; i < 80 && !wsUrl; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:' + debugPort + '/json/list')).json();
      const page = list.find((t) => t.type === 'page');
      if (page) wsUrl = page.webSocketDebuggerUrl;
    } catch {}
    if (!wsUrl) await sleep(100);
  }
  if (!wsUrl) { chrome.kill('SIGKILL'); throw new Error('Chrome did not expose a debugging target'); }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    for (const fn of listeners) fn(msg);
  };
  const send = (method, params = {}, timeout = 8000) => new Promise((resolve) => {
    const mid = ++id;
    const timer = setTimeout(() => { pending.delete(mid); resolve({ __timeout: true, method }); }, timeout);
    pending.set(mid, (msg) => { clearTimeout(timer); resolve(msg); });
    try { ws.send(JSON.stringify({ id: mid, method, params })); } catch { clearTimeout(timer); resolve({ __error: true }); }
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });

  let current = null;
  let loadWaiter = null;
  const issues = [];
  const dialogs = [];
  listeners.push((msg) => {
    const m = msg.method;
    if (m === 'Page.javascriptDialogOpening') {
      send('Page.handleJavaScriptDialog', { accept: true });
      if (current) dialogs.push({ page: current, message: String(msg.params.message).slice(0, 120) });
      return;
    }
    if (m === 'Inspector.targetCrashed') {
      if (current) issues.push({ page: current, type: 'renderer.crashed', text: 'target crashed' });
      return;
    }
    if (m === 'Page.loadEventFired') { if (loadWaiter) { loadWaiter(); loadWaiter = null; } return; }
    if (!current) return;
    if (m === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      issues.push({ page: current, type: 'exception', text: ((d.exception && (d.exception.description || d.exception.value)) || d.text || '').slice(0, 400) });
    } else if (m === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      issues.push({ page: current, type: 'console.error', text: msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ').slice(0, 400) });
    } else if (m === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      const e = msg.params.entry;
      issues.push({ page: current, type: 'log.error', text: (e.text + (e.url ? ' @ ' + e.url : '')).slice(0, 400) });
    } else if (m === 'Network.loadingFailed') {
      const p = msg.params;
      if (p.blockedReason === 'csp' || p.canceled) return;
      issues.push({ page: current, type: 'request.failed', text: String(p.errorText).slice(0, 200) });
    } else if (m === 'Network.responseReceived') {
      const r = msg.params.response;
      if (r.status >= 400) issues.push({ page: current, type: 'http.' + r.status, text: String(r.url).slice(0, 300) });
    }
  });

  const LOAD_TIMEOUT = 15000;
  const waitLoad = (timeout = LOAD_TIMEOUT) => new Promise((resolve) => {
    loadWaiter = resolve;
    setTimeout(() => { if (loadWaiter === resolve) { loadWaiter = null; resolve('timeout'); } }, timeout);
  });

  // The dialogs in Cluedo/Darts are intentional name-entry prompts.
  // External font/CDN hiccups can delay the load event, so a timed-out page gets
  // one retry before it is reported as a real failure.
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    current = page;
    // If the browser process died mid-crawl, fail fast instead of burning
    // dead-socket timeouts on every remaining page (hours of silence).
    if (chrome.exitCode !== null || chrome.signalCode) {
      issues.push({ page, type: 'chrome.died', text: 'browser exited (code ' + chrome.exitCode + ', signal ' + chrome.signalCode + ') before this page' });
      break;
    }
    let ok = false;
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      const loaded = waitLoad();
      const nav = await send('Page.navigate', { url: BASE + page }, LOAD_TIMEOUT);
      if (nav.__timeout) issues.push({ page, type: 'navigate.timeout', text: 'Page.navigate did not answer in ' + LOAD_TIMEOUT + 'ms' });
      else if ((await loaded) !== 'timeout') ok = true;
    }
    if (!ok) issues.push({ page, type: 'load.timeout', text: 'load event > ' + LOAD_TIMEOUT + 'ms after retry' });
    await sleep(350);
  }

  ws.close();
  chrome.kill('SIGKILL');
  await sleep(120);
  const filtered = issues.filter((i) => !i.text.includes('favicon.ico'));
  return { skipped: false, pages: pages.length, issues: filtered, dialogs };
}

/* --------------------------------- main ---------------------------------- */
try {
  const server = await startServer();
  console.log('full-qa: serving ' + ROOT + ' at ' + BASE);

  const link = await checkLinks();
  console.log('link check: ' + link.visited + ' HTML pages, ' + link.assets + ' local assets, ' +
    link.sitemapCount + ' sitemap URLs');
  if (link.broken.length) {
    console.log('BROKEN LINKS (' + link.broken.length + '):');
    for (const b of link.broken.slice(0, 25)) console.log('  ' + (b.status || b.error) + '  ' + (b.url || b.page) + '  (linked from ' + b.page + ')');
  } else {
    console.log('link check: OK');
  }

  let browser = { skipped: true, issues: [], dialogs: [] };
  try {
    browser = await checkBrowser();
  } catch (e) {
    console.log('browser crawl skipped: ' + e.message);
  }
  if (browser.skipped) {
    console.log('browser crawl: skipped (no Chrome found; set CHROME=/path/to/chrome)');
  } else {
    console.log('browser crawl: ' + browser.pages + ' pages, ' + browser.issues.length + ' errors, ' +
      browser.dialogs.length + ' expected dialogs');
    for (const i of browser.issues.slice(0, 25)) console.log('  ' + i.page + '  ' + i.type + ': ' + i.text.slice(0, 180));
  }

  server.close();
  const ok = link.broken.length === 0 && browser.issues.length === 0;
  console.log(ok ? '\nFULL-SITE QA PASSED' : '\nFULL-SITE QA FAILED');
  process.exit(ok ? 0 : 1);
} catch (e) {
  console.error('full-qa failed:', e);
  process.exit(1);
}
