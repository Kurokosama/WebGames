# R07 fixes — batch B (agent-2)

Scope: the four items assigned to agent-2. No git commit performed (lead commits).
All work verified in live `bsk` sessions against `http://127.0.0.1:8765`.

Environment note that shaped several results: the bsk **agent window is never the
on-screen window**, so every page reports `document.visibilityState === "hidden"`.
Consequences measured directly:

- `requestAnimationFrame` fires **zero** times in a hidden tab.
- `setInterval` still fires, throttled to ~1 Hz (3 ticks in 3 s for a 100 ms interval).
- `bsk tab select <id>` and `bsk window resize` do **not** change `visibilityState`.

So a wall-clock "timer stops changing" test is only meaningful for
`setInterval`-driven games. For the rAF-driven game the gate was proven by driving
its own loop with synthetic timestamps. Both methods are reported below.

Also: after every `bsk open` a `bsk reload --hard` is required, otherwise the
browser serves a cached `js/common.js` / `game.js` and the new code is absent
(symptom: `.pause-btn` missing right after open, present after hard reload).
`bsk evaluate` additionally needs a fresh `bsk sync` after navigation/reload, or
it fails with "the control context no longer belongs to the current document".
Pages with a running animation (typing-race) need `--unverified`.

---

## Item 1 — R6-08 opt-in pause control (DONE, verified)

### Shell control

`js/common.js:96-116` — inside `initGameFrame`, gated on `options.pausable`:

- Appends `<button type="button" class="btn pause-btn">` to `.header-controls`.
- Click handler flips `document.body.dataset.paused` between `"1"` and `""`,
  repaints the label (`"⏸ Pause"` / `"▶ Resume"`) and sets `aria-pressed`.
- Dispatches `new CustomEvent("game-pause", { detail: { paused } })` on `window`.
- Starts/stops nothing else — the game owns its own timers.

### Game timers gated on the flag

| Game | File:lines | Timer | Gate |
|---|---|---|---|
| laser-maze | `games/laser-maze/game.js:602-606` | `loop()` rAF | re-arms rAF and returns **before** `dt` is consumed, so `state.lastTs` stays aligned and the paused stretch is not dumped into one tick |
| laser-maze | `games/laser-maze/game.js:639` | — | `pausable: true` |
| typing-race | `games/typing-race/game.js:42` | 1000 ms countdown `setInterval` | `return` before `state.time--` |
| typing-race | `games/typing-race/game.js:61-64` | rAF word motion | re-arms rAF and returns before `state.y` advances; `state.last` realigned |
| typing-race | `games/typing-race/game.js:126` | — | `pausable: true` |
| virtual-pet | `games/virtual-pet/game.js:148` | 100 ms `tick()` interval | `return` before `state.time` / stat decay |
| virtual-pet | `games/virtual-pet/game.js:266` | — | `pausable: true` |

Elapsed time is **frozen, not lost**: each gate returns without advancing the
clock, and the rAF gates re-arm the frame so no burst is queued up.

### Verification (1280x800 bsk session)

Button present on all three, inside `.header-controls`, initial label `"⏸ Pause"`:

```
laser-maze     {"pauseBtn":true,"txt":"⏸ Pause","inHeaderControls":true}
typing-race    {"pauseBtn":true,"txt":"⏸ Pause","inHeaderControls":true}
virtual-pet    {"pauseBtn":true,"txt":"⏸ Pause","inHeaderControls":true}
```

Real clicks toggle the flag and the label (laser-maze): click 1 →
`dataset.paused === "1"`, text `"▶ Resume"`; click 2 → `""`, text `"⏸ Pause"`.

**Deterministic gate tests** — each drives the game's own timer primitive N times
per phase with the gate flipped (rAF overridden with a queue + synthetic
timestamps for laser-maze; the real interval callback captured and invoked for
the other two):

```
laser-maze   {"t0":"90","f0":89.936,"afterRun_f":88.976,"afterRun_text":"89",
              "paused_f":88.976,"paused_text":"89",
              "resumed_f":88.016,"resumed_text":"88"}
typing-race  {"t0":"60s","afterRun":"55s","paused":"55s","resumed":"50s"}
virtual-pet  {"t0":"100","f0":99.7,"afterRun":"99","afterRun_f":98.2,
              "paused":"99","paused_f":98.2,"resumed":"97","resumed_f":96.7}
```

In every case the paused burst leaves the value **bit-identical**, then it
resumes decreasing. laser-maze: 88.976 → 88.976 across 60 paused frames.

**Real-time tests with real clicks** (the method the task specifies):

- virtual-pet, reading the float `state.time`: t0 `99.9` → paused 3 s → `99.9`
  → paused 5 s → `99.9` → resumed 3 s → `99.6`. Frozen, then resumes.
- typing-race, reading the DOM `#time` text: t0 `"60s"` → paused 3 s → `"60s"`
  → paused 5 s → `"60s"` → resumed 3 s → `"57s"`. Frozen, then resumes.

Screenshots (paused state, button reads "▶ Resume"):
`/tmp/r07/pause-laser-maze.png`, `/tmp/r07/pause-typing-race.png`,
`/tmp/r07/pause-virtual-pet.png`.

### Caveat (honest)

- **laser-maze real-time is vacuous**: rAF is fully suppressed in the hidden
  agent tab, so `#stat-time` stays `90` whether paused or not. The
  rAF-pump test above is the real evidence for that game.
- **virtual-pet's `#time` DOM text** is `Math.ceil(state.time)` and decays 0.1
  per ~1 s tick, so the integer text legitimately does not change within 3 s
  even while running. The float `state.time` was used as the observable there.

---

## Item 2 — R4-02 residual: bowling difficulty wiring (DONE, verified)

`games/bowling/index.html:39-88` — the inline classic script no longer routes
through `window.__bowlingHooks`:

- `gutterFor(value)` (`:51`) maps `medium → 38`, otherwise `70`.
- `applyGutter(value, canQueue)` (`:54-59`) sets `#gutterRange.value` directly
  and dispatches `new Event("input", { bubbles: true })`, which
  `games/bowling/js/main.js` already listens for (it updates `#gutterValue`,
  `gutterWidth` and clamps the ball).
- `applyRestart(canQueue)` (`:60-65`) clicks the game's own restart control
  `#newRollBtn`; falls back to `window.__bowlingHooks.reset()` if present,
  otherwise queues.
- `onDifficulty` / `onRestart` / `applyDefault` all call the above (`:73-80`).
- `window.__bowlingFlush` (`:82-88`) still exists and replays the queue; the
  `canQueue` flag stops an item whose target is still missing from being
  re-queued forever.

Why the indirection never worked: `typeof window.__m1 / __m2 / __bowlingHooks`
are all `"undefined"` from the classic/evaluate world, yet `#hud` reads
"AIM • Charging power: 0" — the module *did* run. Module-world `window` writes
are simply not visible to the classic script, so direct DOM writes are correct.

### Verification (1280x800 bsk session, `?v=final`)

```
{"title":"🎳 Bowling · Kids Game Land","titleHasBowling":true,
 "initial":{"gv":"70","rv":"70","sel":"easy"},
 "medium":{"gv":"38","rv":"38"},
 "easy":{"gv":"70","rv":"70"},
 "flushIsFn":"function",
 "afterRestartClick":{"gv":"70","rv":"70"}}
```

- `#gutterValue` = `70` for the easy default after `applyDefault` runs; both
  `#gutterValue` and `#gutterRange.value` agree.
- `.difficulty-select` → medium + `change` → `38`; back to easy → `70`.
- `document.title` contains "Bowling".
- `window.__bowlingFlush` is still a function.
- Clicking `#newRollBtn` (the new `onRestart` path) does not throw and leaves
  the gutter intact.
- Screenshot: `/tmp/r07/bowling-1280x800.png`.

---

## Item 3 — R6-04 coloring fold + win modal (DONE, verified)

### Root cause

`fitGameArea` (`js/common.js:216-246`) pins the `.game-area` bottom at
`innerHeight − 24` and scales it with `zoom`. Anything placed *below* the
picture therefore always lands under the fold, no matter how the margins are
tightened: with the tool row below, its bottom is pinned at
`522 + margin + 55 ≈ 590` against a 546 px viewport. Moving the row **above**
the picture is the only structural fix; the task explicitly sanctions it
("move the button row up").

### Changes

- `games/coloring/index.html:39-42` — moved the `.tools` row (Undo / New
  picture) above `.game-area`.
- `games/coloring/index.html:54` — added `<button class="modal-close"
  id="modal-close" aria-label="Close" title="Close">×</button>` to `.modal-box`.
- `games/coloring/style.css:7` — `.palette` margin-bottom 18px → 10px.
- `games/coloring/style.css:14` — `.game-main` padding `20px 24px 40px` →
  `12px 24px 24px`.
- `games/coloring/style.css:16` — `.status-bar` margin-bottom 16px → 10px.
- `games/coloring/style.css:54` — `.tools` margin-top 18px → `margin: 10px 0 14px`.
- `games/coloring/style.css:61-78` — `.modal-box { position: relative }` and
  `.modal-close` styling (34px round button, top-right of the box).
- `games/coloring/game.js:169-175` — `closeModal` resolves `window.hideModal`
  lazily and is bound to `#modal-close` and to backdrop clicks.

`window.hideModal` is only installed by `initGameFrame()`, which runs *after*
these listener registrations, so referencing the bare identifier `hideModal`
threw `ReferenceError` and aborted the rest of `game.js` (palette and picture
never built). The lazy `typeof window.hideModal === 'function'` check fixes it.

### Verification (1440x723 bsk session → innerHeight 546)

```
{"innerW":1440,"innerH":546,"scrollH":641,
 "header":{"top":0,"bottom":76},"statusBar":{"top":87,"bottom":134},
 "palette":{"top":144,"bottom":190},
 "tools":{"top":210,"bottom":265},"undo":{"top":210,"bottom":265},
 "newBtn":{"top":210,"bottom":265},
 "pictureWrap":{"top":279,"bottom":531},"howTo":{"top":549,"bottom":616}}
```

- `#undo-btn` bottom = **265**, `#new-btn` bottom = **265**, both
  `<= innerHeight (546)`. Acceptance criterion met with 281 px of margin.
- Before the fix at the same viewport the tool row sat at 535-590 (44 px
  below the fold); `scrollH` also improved 715 → 641.
- The picture is still scaled by `fitGameArea` (bottom 531 <= 546).

Win-modal blocking, measured with `document.elementFromPoint` at the Undo
button's centre after filling all 7 regions:

```
{"regionCount":7,"modalVisibleAfterWin":true,"modalTitle":"🎨 Beautiful!",
 "undoHitWithModalOpen":"modal-title",     <- modal DID block the button
 "modalCloseExists":true,
 "modalHiddenAfterClose":true,
 "undoHitAfterClose":"undo-btn",           <- no longer blocked
 "modalReopened":true,
 "modalHiddenAfterBackdrop":true}
```

Both the × button and a backdrop click dismiss the modal, after which the tool
row is hit-testable again.

Screenshots: `/tmp/r07/coloring-1440x723.png` (buttons above the fold),
`/tmp/r07/coloring-win-modal.png` (win modal with the × close affordance).

### Caveat (honest)

The `.how-to-play` paragraph (549-616) still falls below the 546 px fold, so
`scrollH` (641) exceeds `innerHeight` (546) and the page can still scroll.
This is pre-existing shared behaviour: `fitGameArea` reserves only
`innerHeight − 24` for the game area and does not account for the help text
that every game renders beneath it. It is not part of the acceptance
criterion (both buttons clear the fold) and it improved versus before.

---

## Item 4 — extreme-short-viewport clamp 0.7 → 0.6 (DONE, verified)

`js/common.js:244`:

```js
// 0.6 floor (not 0.7) so 8x8 boards still fit on ~546px-tall viewports.
const clamped = Math.max(0.6, Math.min(1.8, scale));
```

The floor is 0.6 and nothing can push it lower (`Math.max` with a 0.6 literal).

### Verification (1440x723 bsk session → innerHeight 546)

Measured twice per game with a 3 s settle; both games hit the new 0.6 floor.
The 0.7 column was measured by temporarily reverting the clamp, then restoring
it and re-confirming.

| Game | clamp | `scrollHeight` | overflow vs 546 | applied zoom |
|---|---|---|---|---|
| hidden-objects | 0.7 (before) | 835 | 289 | 0.7 |
| hidden-objects | **0.6 (after)** | **767** | **221** | 0.6 |
| crossword | 0.7 (before) | 913 | 367 | 0.7 |
| crossword | **0.6 (after)** | **827** | **281** | 0.6 |

Improvement: hidden-objects −68 px of overflow, crossword −86 px.

**Honest report: both still overflow.** Neither board fits a 546 px viewport
even at the 0.6 floor — hidden-objects needs 767 px and crossword 827 px.
The clamp change helps but does not solve R6-04 for these two games; a real
fix would need the board itself to shrink further (below the 0.6 floor) or the
surrounding chrome (header + status bar) to compress on short viewports.

---

## Verification suite

- `node --check` passes on every `.js` file I modified:
  `js/common.js`, `games/laser-maze/game.js`, `games/typing-race/game.js`,
  `games/virtual-pet/game.js`, `games/coloring/game.js`.
- `node scripts/regression-tests.mjs` → **60 targeted gameplay regressions passed.**
- `node scripts/verify-index.mjs` → ✅ Lobby and games/ in sync — 129 games.
- `node scripts/verify-deploy.mjs` → ✅ Deployment contract OK — 129 game pages.
- `node scripts/verify-games.mjs` → ❌ **8 errors, none of them mine** (see below).

### verify-games failures are pre-existing / another agent's

```
- basketball: missing <script src="game.js">
- burger-time: missing <script src="game.js">
- dig-dug: missing <script src="game.js">
- helicopter: missing <script src="game.js">
- piano-tiles: missing <script src="game.js">
- trivia-quiz: missing <script src="game.js">
- word-scramble: missing <script src="game.js">
- word-search: missing <script src="game.js">
```

Cause: `scripts/verify-games.mjs:144` does a literal
`html.includes('src="game.js"')`. Another agent added cache-busting query
strings in the working tree — `git show HEAD:games/basketball/index.html` has
`<script src="game.js"></script>` while the working tree has
`<script src="game.js?v=r7"></script>`. None of the eight games is in my
assigned file list, so I did not touch them.

Suggested one-line fix (not applied, `scripts/` is outside my scope): relax the
check to a regex such as `/src="game\.js(\?[^"]*)?"/`.

---

## Unresolved / for the lead

1. **`verify-games.mjs` fails with 8 errors** caused by another agent's
   `?v=r7` cache-busting, not by my edits. Needs either the checker relaxed or
   those eight files reverted. Decision needed before the lead's commit.
2. **crossword and hidden-objects still overflow a 546 px viewport** after the
   0.6 clamp (827 px and 767 px respectively). The clamp change is an
   improvement but not a complete R6-04 fix for them.
3. **coloring's `.how-to-play` paragraph still sits below the fold** at 546 px,
   so the page still scrolls. Pre-existing shared behaviour of `fitGameArea`;
   the assigned criterion (both buttons above the fold) is met.
4. **The bsk agent tab is always `visibilityState: "hidden"`**, which suppresses
   rAF entirely. Any future QA that relies on wall-clock animation timing in
   bsk will hit this; deterministic timer driving (as used here) is the
   reliable method.
5. Concurrent agents are editing this repo (many `index.html` files and
   `scripts/regression-tests.mjs` show as modified, and `docs/qa20/r07-fixes.md`
   is untracked from another batch). My diffs are confined to:
   `js/common.js`, `games/laser-maze/game.js`, `games/typing-race/game.js`,
   `games/virtual-pet/game.js`, `games/bowling/index.html`,
   `games/coloring/{index.html,style.css,game.js}`.
