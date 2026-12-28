# QA-8H progress log

Spec: /Users/arthur/Github/WebGames/QA-8H.md (supersedes QA-20-ROUNDS.md).

- Phase 0 start: 2026-12-27 20:31 CST (Sun Dec 27 2026).
- Local server: python3 -m http.server on port 8765, cwd = repo (pid 16956, pre-existing, verified serving repo root). Old port-8899 server (pid 5410) also up; will stop both in phase 4.
- Pre-existing uncommitted changes (NOT reverted per spec step 1): games/angry-birds/game.js, games/go/game.js, games/pac-man/game.js, games/snake/game.js, games/snake/index.html, games/xiangqi/index.html, js/common.js.
  - Two of these were made by me earlier under the old spec and browser-verified: go endGame() stale status fix (added render(); before showModal) and xiangqi index.html missing <meta charset> fix (Home link mojibake).
- Round logs: docs/qa20/rNN.md. Problem table lives in QA-8H.md ("问题记录").
- Helper scripts (browser driving) live in /tmp/kg/: help.sh (rd/shot/ck/pk wrappers), xq.sh, cc.sh, go.sh, othello.sh, gomoku.sh, cfour.sh. bsk note: after navigation run `bsk sync --quiet` and pass `--observation obs=` to drag/press, else "control context no longer belongs to the current document".

## Round times
| round | start | end | notes |
|-------|-------|-----|-------|
| 0 prep | 20:31 | | |

## Phase 2 (unified fixes) — DONE 21:23 CST, commit f3bb1f4
- Fixed + browser-verified: R1-01 solitaire, R1-02 checkers, R1-03 sudoku, R1-04 chess, R1-05 tetris, R1-06 modal/header stacking, R2-01 ttt, R2-02 ludo, R2-03 pvz. See QA-8H.md table.
- R1-06 note: bsk click "covered" is a tool false positive; proven via bsk evaluate elementFromPoint (returns BUTTON#restart-btn, headerZ 1001 > modalZ 1000) + keyboard focus/Enter closes modal and resets board.
- Cache trap: subresources (main.js/games.css) stay stale in the bsk browser unless `bsk reload --hard`; several earlier "verified" results were re-checked after hard reload (ludo, pvz).
- Local gates green: verify-games / verify-index / verify-deploy / regression-tests (60) / node --check on all modified JS.
- Deploy target confirmed: Cloudflare Pages project web-fun-games → https://web-fun-games.pages.dev (live 200, title matches). GitHub Actions workflow "QA" (.github/workflows/ci.yml) runs on push.

## Phase 3 (re-verify queued items) — IN PROGRESS 21:24 CST
- verifier-a: space-invaders, fruit-ninja, tower-defense, battle-city, retro-racers.
- verifier-b: spider-solitaire, pvz planting, crimson-tide, ttt rapid-click regression.
- agent-1 still running QA rounds 5-6 (docs/qa20/r04.md untracked at time of writing).

## Phase 3 — DONE 21:43 CST
- r02 unverified queue all verified (verifier-a + verifier-b): space-invaders, fruit-ninja, tower-defense, battle-city, retro-racers, spider-solitaire, pvz planting, crimson-tide. Details: docs/qa20/phase3-verify.md.
- R2-01 residual fixed (ttt pendingMove single-slot → queue + drainPending) and re-verified same-tick.
- Local server replaced with no-cache variant (/tmp/nocache-server.py on 8765) after stale-subresource cache invalided several earlier checks.

## Phase 2b — DONE 21:59 CST
- R1-06 closed: css/games.css .modal z-index 1000 -> 1100 so modals paint above the sticky header (1001). Verified: chess #confirm-modal and minesweeper #modal both above header (elementFromPoint + screenshots /tmp/qa2-chess-confirm.png, /tmp/qa2-ms-modal.png).
- R2-02 closed: solitaire drag now pointer events (touch works) + empty-foundation suit gate (no unwinnable mis-ace). Verified: real bsk element-selector drag A(clubs) -> found-3, score 15 moves 1; synthetic touch-pointer drag of mismatched ace rejected.
- Gates green: verify-games/verify-index/verify-deploy/regression-tests.

## Phase 2c/2d — DONE 22:11 CST
- P1 fixes verified in browser: asteroids grace (lives 3 after 3.2s idle), 8-ball-pool right panel fits 1440 viewport + Home link, bowling shared shell (inline classic-script initGameFrame + __bowlingHooks; style.css clears sticky header).
- Bowling/bsk quirk recorded: static module scripts do not execute visibly in bsk sessions (markers/canvas blank from evaluate world) while DOM side effects of the module world appear; DOM-observable checks used instead. Shell verified: title "🎳 Bowling · Kids Game Land", difficulty select, Restart.
- Agent-1's 34 problems (S3-01…S6-08) recorded in QA-8H.md 问题记录 as R3-01…R6-08.
- Systemic fold fix: js/common.js fitGameArea now SHRINKS .game-main parts (zoom clamp 0.7) on short windows — fixes the 10-problem first-screen-crop cluster (R3-04, R4-05, R5-01, R5-02, R5-08, R6-01…R6-04). Verified scrollH drops on 7 games at 1440x723; drawing + hidden-objects screenshots intact.
- Back-label unify: 15 games "← All Games" → "🏠 Home" (R5-04).
- Targeted fixes: duck-hunt inverted "Ducks left" counter (R3-02), lunar-lander 2.5s slow-fall grace keeping regression semantics (R4-09), hangman end modal verified post z-index fix (R5-07).
- Gates: verify-games 129 / verify-index 129 / verify-deploy OK / regression-tests 60/60. node --check OK on all modified JS.

## Phase 3 — 全修（用户授权 m02333："全修, 按照的建议, 全修, 别问我, 你自己按照最佳实践去做"）— DONE 23:22 CST
- agent-1（r07-fixes.md）9/9：doudizhu 语法、dig-dug/burger-time 切档 toast、piano-tiles 惩罚冷却+残留、basketball 读数、helicopter hold 语义、word-search 拖选+说明、word-scramble −3s、trivia 25/21/18、7 个标题统一、5 处重开按钮统一（checkers 自决 Reset→Restart；chess/snap 转面 "🔄 Flip"）。
- agent-2（r07-fixes-b.md）4/4：js/common.js opt-in ⏸ Pause（pausable）+ game-pause 事件，laser-maze/typing-race/virtual-pet 接入；bowling 内联 onDifficulty/onRestart 直写 #gutterRange/#newRollBtn（活体 70/38/70）；coloring 按钮行上移（bottom 265≤546）+ 模态可关；fitGameArea clamp 0.7→0.6。
- lead：8-ball-pool 换儿童风+词汇儿童化+标题；tangram DIFF_SETS 3/5/7 块；asteroids 宽限 4.5s+首波减速+出石距离 180；burger-time 双冒号；balloon-pop 气球 role=button/aria/键盘；verify-games.mjs:144 放宽为允许 ?v= 缓存串；regression-tests.mjs:1065 trivia hard 常量 8→18。
- 门禁：regression 60/60、verify-games 129 ✅、verify-index 129 ✅、verify-deploy ✅。QA-8H 43 行全部更新；残留：crossword/hidden-objects 短视口仍溢出、coloring how-to 在首屏下。
- 工具教训：SimpleHTTP 无 Cache-Control → 复验前必须 bsk reload --hard；bsk 标签 visibilityState=hidden 抑制 rAF。

## Phase 4 — anomalies.txt 逐页复核 + 收尾 — DONE 01:28 CST
- 补做 QA-8H.md 阶段 1 收尾（此前无人记录）：`.dsh/qa20/a*/anomalies.txt` 并集 63 页逐页重开实测 + 4 页活体输入实测。结论 63/63 误报、0 真问题；详见 docs/qa20/anomalies-review.md。
- 线上抽验：首页 130 链接正常；asteroids 3s idle Lives:3（R3-01 线上生效）；crossword/drawing 渲染正常。
- 静态门禁复跑全绿（01:25）；本地 no-cache server（PID 2233）收尾停掉；本复核提交后 push + CI 确认。
