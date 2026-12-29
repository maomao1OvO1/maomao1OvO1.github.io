// 运行：node --test-isolation=none --test games/test/round10-final-regressions.test.cjs
// 锁定最终 QA 发现并修复的 3 处：飞行棋 #resultPanel 不能加 aria-modal（axe aria-allowed-attr）、
// 大富翁日志区可键盘聚焦（axe scrollable-region-focusable）、联机交易结果有可见 toast。
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.join(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("game-ui.js：aria-modal 只在原本有 aria-modal 或 role=dialog/alertdialog 的面板上设置", () => {
  const t = read("games/game-ui.js");
  assert.match(t, /if \(panel\.hasAttribute\("aria-modal"\) \|\| \/\^\(dialog\|alertdialog\)\$\/\.test\(panel\.getAttribute\("role"\) \|\| ""\)\) \{/);
  assert.match(t, /panel\.setAttribute\("aria-modal", "true"\);/);
  // 飞行棋 #resultPanel 是普通区域（无 role=dialog / aria-modal），静态标记不得被加上模态语义
  const ap = read("games/airplane.html");
  assert.match(ap, /<div class="ap-result" id="resultPanel" hidden>/);
  assert.ok(!/id="resultPanel"[^>]*aria-modal/.test(ap), "飞行棋 #resultPanel 不能有 aria-modal");
  // 蛇的结算面板有 role=dialog + 原 aria-modal=false，由 game-ui 升级为 true
  const snake = read("games/snake.html");
  assert.match(snake, /id="resultPanel"[^>]*role="dialog"[^>]*aria-modal="false"/);
});

test("大富翁：#logList 可键盘聚焦（scrollable-region-focusable）", () => {
  const t = read("games/monopoly.html");
  assert.match(t, /<ol class="mp-log" id="logList" aria-label="对局记录（最新在上）" tabindex="0"><\/ol>/);
});

test("大富翁联机交易：接受/拒绝/撤回在联机同步路径有可见 toast（与本地一致）", () => {
  const t = read("games/monopoly.html");
  assert.match(t, /act\.type === "tradeAccept"\) \{ sfx\("monopoly\/trade"\); showToast\("交易成交，资产已转移。", "success"\); \}/);
  assert.match(t, /act\.type === "tradeReject"\) \{ sfx\("common\/toggle"\); showToast\("对方拒绝了交易。", "info"\); \}/);
  assert.match(t, /act\.type === "cancelTrade"\) \{ sfx\("common\/toggle"\); showToast\("对方撤回了交易报价。", "info"\); \}/);
});
