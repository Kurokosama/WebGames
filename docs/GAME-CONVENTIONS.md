# Kids Game Land — house conventions for a new game

Read `games/lights-out/` (DOM/grid example), `games/snake/game.js` (canvas example),
`js/common.js` (shared helpers) and `css/games.css` (shared frame classes) before writing.

Create **exactly three files**: `games/<slug>/index.html`, `games/<slug>/game.js`, `games/<slug>/style.css`.
Do not touch any other file (no lobby, no README, no sitemap, no `css/`, no `js/`).

## index.html skeleton

Copy the structure of `games/lights-out/index.html` exactly. It must contain:

- `<link rel="stylesheet" href="/css/common.css">`, `/css/games.css`, `style.css`
- `<script src="/js/common.js"></script>` and `<script src="game.js"></script>`
- `id="game-title"`, `id="modal"`, `id="modal-btn"`, `id="restart-btn"`, `id="difficulty-wrap"`,
  `class="btn back-btn"` with `href="/"`, a `.status-bar`, a `.game-area`, and a `.how-to-play` paragraph
- `<body class="game-page">`

## game.js rules

- Starts with `'use strict';`
- Top-level `let state = null;` and `function init(diff)` that **clears all timers** and fully resets state
- Ends with `initGameFrame({ title, emoji, difficulties, defaultDifficulty, onDifficulty, onRestart })` then `init('easy')`
- Best score persisted to `localStorage` under `best-<slug>`
- Every id selected with `$('#id')` must exist in `index.html`; no duplicate ids
- No network, no images, no fonts, no libraries — emoji + CSS + Canvas only
- Kid-friendly; single player, the opponent is the computer
- Playable end-to-end, restart-safe (no timer fires after a restart), win/lose shown with `showModal(...)`
- Three difficulty levels (`easy` / `medium` / `hard`) that genuinely change the game
- Keep `game.js` under ~450 lines, `style.css` under ~140 lines; use the shared CSS variables
  (`--mint`, `--coral`, `--sky`, `--cream`, `--shadow`, `--font`)

## Before finishing

1. `node --check games/<slug>/game.js` — fix any error.
2. Re-read your own three files and confirm every `$('#id')` exists in the HTML.
3. Run `node scripts/verify-games.mjs` — your folder may be reported as "not listed in the lobby"; that is
   expected and fine, but **no other error about your game** is acceptable.

## Reply format

Reply with a compact block:

```
slug: <slug>
name: <display name>
emoji: <one emoji>
desc: <one line, max 90 chars, kid-friendly voice, matching what you actually built>
diff: easy|medium|hard
summary: 2-3 lines — the rules implemented and how you verified them
```
