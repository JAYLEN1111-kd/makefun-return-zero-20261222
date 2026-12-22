# 《退件零号台》Return Desk Zero

[![make.fun 悬赏](https://make.fun/badge/best-escape-room-game-20261221-1600.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)
[![排名](https://make.fun/badge/best-escape-room-game-20261221-1600/JAYLEN1111-kd/makefun-return-zero-20261222/rank.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)
[![奖励](https://make.fun/badge/best-escape-room-game-20261221-1600/JAYLEN1111-kd/makefun-return-zero-20261222/reward.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)

单空间退件车间 · 夜班解谜。奶白珐琅墙板、钴蓝传送轨道、橙色分流器——
你是零号台今晚唯一的柜员。轨道上停着一件不该回来的错投包裹，维修门锁着。
把包裹正确退回、封存账目，门才会打开。

纯 2D canvas 代码绘制，无外部素材、无网络请求、无构建步骤。
WebAudio 程序化音效（点击 / 盖章 / 蜂鸣 / 拉杆 / 开门），可静音。

## 玩法：八步谜题链

每一步都有互锁门控，顺序错了会被蜂鸣拒绝并说明原因；所有错误都可恢复，绝不软锁。

1. **校准** — 空秤显示 +0.35 kg 漂移。先按「校准」归零；未校准称重只会得到误导读数。
2. **认件** — 称包裹后打开记录夹：三张候选退件记录申报重量各不相同。
   界面给出算式「原始读数 − 漂移 = 真实重量」，只有一张记录在计入漂移后吻合。
   选错互锁蜂鸣，可重试。
3. **授权单互锁** — 先作废旧标签、再盖授权章，顺序反了盖不下去。
4. **轨道逆向** — 拨动橙色分流器，轨道箭头从「出库」翻成「逆向返送」。
   未逆向就拉杆，包裹走错方向绕一圈回来，可恢复。
5. **孔码** — 授权单送进压孔机，压出的孔位图案由记录号派生；
   每列一个孔，孔所在行（自上而下 1–4）就是该位数字，单据下方也印着数字。
6. **键盘** — 在 1–4 孔码键盘上输入 4 位孔码（点按或数字键）；错码清空蜂鸣，无限重试。
7. **拉杆返送** — 包裹沿逆向轨道滑入退件槽。
8. **封存账目** — 盖章封存账本，维修门解锁打开。胜利画面显示用时、失误与得分。

## 操作

- **鼠标 / 触摸**：悬停热点高亮并显示标签，点按操作。
- **纯键盘可通关**：`Tab` / 方向键移动焦点框，`Enter` / 空格激活，
  数字键 `1`–`4` 输码，`Backspace` 清空，`H` 三级提示，`M` 静音，`R` 重开，`Esc` 收起记录夹。
- 顶部目标行始终显示当前目标；底部托盘是物品栏（记录卡 / 授权单 / 孔码单 / 封章）；
  计时器与失误计数在右上角。
- URL 参数 `?shot=start|mid|end` 可直达分阶段状态（截图用）：
  `mid` 为已校准、已认件、已压孔且物品栏齐全，`end` 为门开胜利画面。
- 画面按 16:9 自适应，适配 720p–1080p 与窄屏。

## 运行方式

本地游玩（静态服务器，默认 8080 端口）：

```bash
node serve.ts
# 或指定端口：node serve.ts --port 9000
```

然后打开 <http://localhost:8080/>。

make.fun 打包（把 `game/` 与 `screenshots/` 复制到输出目录并生成 `dossier.json`）：

```bash
MAKEFUN_OUTPUT_DIR=out node main.ts
```

## 结构

- `game/index.html` — canvas 入口，module 加载 `game/src/main.js`。
- `game/src/main.js` — 整游戏：纯函数状态机（可 Node 测试）+ canvas 渲染层。
- `main.ts` — 打包入口，用 `vendor/makefun-game.ts` 的 `buildDossier` 生成 dossier。
- `serve.ts` — 极简静态服务器（MIME 正确、拒绝路径穿越）。
- `shots.json` — 截图阶段清单（start / mid / end）。
- `screenshots/` — 三张阶段截图。

## 许可证

本仓库代码按仓库根目录 `LICENSE` 文件所载许可证发布。
游戏内画面与音效均为代码程序化生成，不含第三方素材。
