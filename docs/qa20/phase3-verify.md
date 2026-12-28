# QA-8H 阶段 3 复验记录（r02 未验证清单 + R2-01 残留）

时间：2026-12-27 21:24–21:43 CST。方法：bsk 0.7.1 真实 Chromium 会话，真实点击/按键/拖拽/页内派发 + 截图目视。
本地服务改为 no-cache 版（/tmp/nocache-server.py，端口 8765，替换原 `python3 -m http.server`）：此前 Chrome 对 games/*/game.js 等子资源用了内存缓存，导致多次"已验证"结果实际跑在旧代码上；no-store 头 + `bsk reload --hard` 后复测。

## r02 未验证清单复验（verifier-a / verifier-b 报告摘录）

| 游戏 | 结论 | 真实输入与观察到的效果 | 截图 |
|------|------|----------------------|------|
| space-invaders | 正常 | ArrowLeft×4 / Space×8 / ArrowRight×4 / Space×6；#score 0→10，一个绿色入侵者消失、子弹在飞 | /tmp/qa3-si-before.png, /tmp/qa3-si-after.png |
| fruit-ninja | 正常 | 8 次 canvas 拖拽（--dx/--dy）；#score 0→1、#best 1，草莓在飞 + "Missed!" 提示 | /tmp/qa3-fn-before.png, /tmp/qa3-fn-after.png |
| tower-defense | 正常 | 注入的 "▶ Play" 点击开局；按 1 武装 Turret；canvas 定点点击（capture id + --image-x/y）grid(7,3)；money 200→150、turrets 0→1、turretMap 第 3 行第 7 列得 '1' | /tmp/qa3-td-1.png, /tmp/qa3-td-2.png, /tmp/qa3-td-canvas.png |
| battle-city | 正常 | Enter 开局（此前失败是观测过期，非游戏 bug）；方向键/WASD + --hold-ms：tank x161→179 y401→349，开火 bulletArray 1→2→0 | /tmp/qa3-bc-menu.png, /tmp/qa3-bc-started.png, /tmp/qa3-bc-moved.png |
| retro-racers | 正常 | 点 "CLASSIC CIRCUIT" 开局 MENU→COUNTDOWN→RACING；canvas tabindex+focus 后按键：p1 [160,74]→[177,839]，HUD 0→1 km/h，镜头平移看到终点线 | /tmp/qa3-rr-final.png, /tmp/qa3-rr-speed.png, /tmp/qa3-rr-moved.png |
| spider-solitaire | 正常 | 难度弹窗点 "Easy: One Suit"；stock 点击发牌；拖拽 7♠ 堆到 8♠ 上：Moves 0→1、Score 500→499、tableuIdx 1→4。click-click 不放子是设计行为（250ms autoclick 窗口内取消选择，index.html:2234） | /tmp/qa3-spider-00.png … -07.png |
| plants-vs-zombies 种植 | 正常 | "🌿 Normal"→选卡界面点 Peashooter→Start→点 .grid-cell 3 种植；波次横幅 "Level 1 · Newspaper Boss … Wave 1"、草坪 18 只僵尸、植物发射豌豆、sun 300→350 | /tmp/qa3-pvz-01.png … -03.png |
| crimson-tide | 正常 | #btn-campaign→Mission 1 行→"▶ Deploy"；简报与 RTS HUD 字符串完整记录（"Mission 1: First Light"、"Destroy all enemy forces"、Build 面板等） | /tmp/qa3-crimsontide-01.png, -02.png |
| tic-tac-toe 连点（R2-01 残留） | 已修+已复验 | 见下节 | /tmp/qa3-tictactoe-02.png … -06.png |

## R2-01 残留修复（tic-tac-toe 单槽缓冲）

- 现象：aiThinking 期间只有单槽 `pendingMove`，同一帧内连点互相覆盖；且 init() 不清 pendingMove，上一轮残留会串到下一轮。verifier-b 的 same-tick 三连点实测丢子。
- 修复：games/tic-tac-toe/game.js 改队列 `pendingMoves = []`；init() 清空；新增 `drainPending()`，被电脑占掉的格子不再堵住后续缓冲点击。
- 复验：页内同帧三连点 cs[0]/cs[4]/cs[8].click() → 终局 ✕@0、◯@4(电脑)、◯@6(电脑)、✕@8，三个点击全部被尊重；console 追踪 HM 0/HM 4/HM 8/DRAIN 2/HM 4/DRAIN 1/HM 8 链路正确。300ms/800ms 间隔的 bsk 真实点击此前已生效。
- 门禁：node --check 通过；60 条回归测试通过。

## 工具链结论（供后续轮次复用）

1. strict 动作（press/focus/drag/evaluate）的观测是**一次性**的：每次动作前都要 `bsk sync` 取新 `obs=oN`。
2. 按住类按键（每帧采样 held key 的游戏）必须 `--hold-ms`；裸 keydown+keyup 同帧无效。
3. canvas 定点点击：先 `bsk screenshot --session ID --ref <canvasref>` 拿 capture id，再 `bsk click <ref> --capture <uuid> --image-x --image-y`。
4. bsk click 的 "covered/not actionable" 在遮罩层打开时可能是假阳性；用 `bsk evaluate` 的 elementFromPoint 裁决。
5. 子资源缓存：本地服务已 no-store；仍建议每次开新 URL 带 `?v=` 并对关键复验用 `bsk reload --hard`。