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
