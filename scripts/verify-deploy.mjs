#!/usr/bin/env node
/**
 * verify-deploy.mjs
 * -----------------
 * Guards the *deployment contract* of Kids Game Land. The site is deployed on
 * Cloudflare Pages at https://web-fun-games.pages.dev (project `web-fun-games`),
 * so every public URL we emit — canonical links, Open Graph/Twitter URLs,
 * JSON-LD, sitemap.xml, robots.txt — must use that origin. A stale or wrong
 * origin silently splits SEO signals and links visitors to the wrong host.
 *
 * Checks performed:
 *   1. lobby index.html: canonical, og:url and JSON-LD @type WebSite url
 *   2. every games/<slug>/index.html: canonical == BASE/games/<slug>/
 *   3. sitemap.xml: every <loc> starts with BASE; URL count == games + 2 pages
 *   4. robots.txt: Sitemap line points at BASE
 *   5. no legacy/foreign origin (e.g. kurokosama.github.io) in any HTML/XML/txt
 *
 * Usage: node scripts/verify-deploy.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.CF_PAGES_BASE || 'https://web-fun-games.pages.dev';
const errors = [];
const fail = (msg) => errors.push(msg);

const gamesDir = 'games';
const slugs = readdirSync(gamesDir).filter((name) => {
  try { return statSync(join(gamesDir, name)).isDirectory(); } catch { return false; }
});

// 1. Lobby
const lobby = readFileSync('index.html', 'utf8');
if (!lobby.includes(`<link rel="canonical" href="${BASE}/">`)) fail('index.html canonical is missing or not the Cloudflare Pages origin');
if (!lobby.includes(`<meta property="og:url" content="${BASE}/">`)) fail('index.html og:url is missing or wrong');
if (!lobby.includes(`"url":"${BASE}/"`)) fail('index.html JSON-LD WebSite url is missing or wrong');
const itemCount = (lobby.match(/"@type":"ListItem"/g) || []).length;
if (itemCount !== slugs.length) fail(`lobby JSON-LD lists ${itemCount} games but games/ has ${slugs.length} folders`);

// 2. Game pages
for (const slug of slugs) {
  const path = join(gamesDir, slug, 'index.html');
  let html;
  try { html = readFileSync(path, 'utf8'); } catch { fail(`${path} is unreadable`); continue; }
  if (!html.includes(`<link rel="canonical" href="${BASE}/games/${slug}/">`)) fail(`${path} canonical is missing or not ${BASE}/games/${slug}/`);
  if (!html.includes(`<meta property="og:url" content="${BASE}/games/${slug}/">`)) fail(`${path} og:url is missing or wrong`);
}

// 3. Sitemap
const sitemap = readFileSync('sitemap.xml', 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const badLocs = locs.filter((u) => !u.startsWith(`${BASE}/`));
if (badLocs.length) fail(`sitemap.xml has ${badLocs.length} URL(s) outside ${BASE} (e.g. ${badLocs[0]})`);
if (locs.length !== slugs.length + 2) fail(`sitemap.xml has ${locs.length} URLs, expected ${slugs.length + 2} (lobby + retro menu + games)`);

// 4. robots.txt
const robots = readFileSync('robots.txt', 'utf8');
if (!robots.includes(`Sitemap: ${BASE}/sitemap.xml`)) fail('robots.txt sitemap points at the wrong origin');

// 5. No foreign origin anywhere in public pages / metadata
const LEGACY = /kurokosama\.github\.io/i;
const scan = ['index.html', 'retro-games.html', 'sitemap.xml', 'robots.txt', 'manifest.webmanifest', 'README.md'];
for (const slug of slugs) scan.push(join(gamesDir, slug, 'index.html'));
for (const file of scan) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { continue; }
  if (LEGACY.test(text)) fail(`${file} still references the legacy GitHub Pages origin`);
}

if (errors.length) {
  console.error(`\n❌ Deployment contract failed (${errors.length} problem(s)):`);
  for (const e of errors) console.error(`   • ${e}`);
  process.exit(1);
}
console.log(`\n✅ Deployment contract OK — ${slugs.length} game pages, sitemap and robots all use ${BASE}`);
