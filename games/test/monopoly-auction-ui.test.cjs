// 大富翁拍卖待办栏 UI 回归（零依赖静态断言，随 node --test 运行）。
// 说明：仓库测试环境没有浏览器/Playwright，无法在单测里真点按钮；这里锁定本次修复的三处渲染/提示源码，
// 防止以后重构把「最高出价者仍可点放弃」或「拍卖结束无可见提示」带回来。真实点击回归见
// /storage/emulated/0/dsh/audit14-20261229/monopoly/（本地 2–8 人 + 联机浏览器矩阵）。
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "monopoly.html"), "utf8");

test("拍卖待办栏：最高出价者不能放弃——按钮禁用并写明原因（与规则 HIGH_BIDDER_WAIT 一致）", () => {
  assert.match(html, /var currentIsHigh = a\.highBidder === a\.currentBidder;/);
  assert.match(html, /data-mp-action="pass" data-focus-key="decision-pass"'\s*\+\s*\(currentIsHigh \? ' disabled title="你是当前最高出价者，不能放弃；请等待其他玩家出价或放弃"' : ""\)/);
});

test("拍卖待办栏：加价按钮按现金禁用并给出原因；放弃按钮始终渲染", () => {
  assert.match(html, /data-mp-action="bid" data-inc="' \+ inc \+ '"/);
  assert.match(html, /var disabled = amount > bidder\.cash;/);
  assert.match(html, /现金不足，无法出价到/);
  assert.match(html, /data-mp-action="pass" data-focus-key="decision-pass"/);
});

test("拍卖结束（成交/流拍）有可见提示：本地与联机两条反馈路径都补 toast", () => {
  // 本地：runAction 成功且 phase 离开 auction 时，用最后一条战报弹 toast。
  assert.match(html, /action\.type === "auctionBid" \|\| action\.type === "auctionPass"\) && before\.phase === "auction" && state\.phase !== "auction"/);
  assert.match(html, /showToast\(auctionEndLog\.text, "info"\)/);
  // 联机：syncOnlineView 观察到 auction → 非 auction 相位变化（动作响应或轮询均可）时，用服务端最后一条战报弹 toast。
  assert.match(html, /if \(prev\.phase === "auction" && next\.phase !== "auction"\) \{/);
  assert.match(html, /showToast\(remoteAuctionLog\.text, "info"\)/);
});
