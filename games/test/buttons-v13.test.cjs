// 运行：node --test --test-isolation=none games/test/buttons-v13.test.cjs
// 2026-12-30 第十三轮：小游戏按钮只用网站原有图标 + 功能语义彩色配色（同功能同色、不同功能不同色）。
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.resolve(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const GAMES = ["2048", "snake", "fish", "typing", "guess", "gomoku", "tictactoe", "chess", "go/index", "airplane", "monopoly", "junqi", "xiangqi"];
const BTN = read("games/game-buttons.css");
const stripComments = (s) => s.replace(/<!--[\s\S]*?-->/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<script[\s\S]*?<\/script>/g, "");
const buttons = (html) => [...stripComments(html).matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]);
const startTag = (b) => b.slice(0, b.indexOf(">") + 1);

test("game-buttons.css：无自绘图标（无 data URI / mask / 伪元素 / 图标 background-image）", () => {
  assert.ok(!/--mmg-ico-/.test(BTN), "不应再有 --mmg-ico-* 自绘图标 token");
  assert.ok(!/data:image/.test(BTN), "不应有 data URI 图标");
  assert.ok(!/mask\s*:|-webkit-mask/.test(BTN), "不应使用 CSS mask 图标");
  assert.ok(!/::before|::after/.test(BTN), "不应通过伪元素注入图标");
  assert.ok(!/background-image\s*:\s*url\(/.test(BTN), "不应通过 background-image 注入图标");
});

test("game-buttons.css：保留统一尺寸/触控 token，并补齐六种功能语义色（亮/暗各一套）", () => {
  for (const tok of ["--mmg-btn-h: 44px", "--mmg-btn-radius: 14px", "--mmg-btn-pad-x: 16px", "--mmg-btn-font-size: 13.5px", "--mmg-btn-font-weight: 800", "--mmg-btn-icon-size: 18px", "--mmg-btn-icon-only: 44px"]) {
    assert.ok(BTN.includes(tok), "几何 token 缺失：" + tok);
  }
  for (const fam of ["primary", "danger", "gold", "success", "info", "neutral"]) {
    for (const part of ["bg", "hover", "active", "ink", "line", "shadow", "shadow-active"]) {
      assert.match(BTN, new RegExp(`--mmg-${fam}-${part}:`), `缺少语义 token --mmg-${fam}-${part}`);
    }
  }
  assert.match(BTN, /background: var\(--mmg-c-bg, var\(--mmg-neutral-bg\)\)/, "未分类按钮默认必须回落到中性色（不是主紫）");
  assert.match(BTN, /body\.gt-page:not\(\.dark-mode\)/, "必须有亮色主题 token 覆盖");
  // 关键功能映射（共享选择器）
  for (const sel of ["#rulesBtn", ".game-sfx-toggle", ".restart", "#resignBtn", "#drawBtn", ".xq-hint-btn", ".mm-online-entry", "[data-mm-action=\"create-room\"]", "#jq-new"]) {
    assert.ok(BTN.includes(sel), "功能→颜色映射缺少 " + sel);
  }
});

test("13 页按钮静态检查：一个按钮最多一个图标，且都来自网站 assets/icons 或页面原有 SVG", () => {
  for (const g of GAMES) {
    const html = read(`games/${g}.html`);
    for (const b of buttons(html)) {
      if (/ttt-cell|mp-tile|ap-token|jq-cell/.test(startTag(b))) continue;
      const inner = b.slice(b.indexOf(">") + 1, -"</button>".length);
      const nImg = (inner.match(/<img\b/g) || []).length;
      const nSvg = (inner.match(/<svg\b/g) || []).length;
      assert.ok(nImg + nSvg <= 1, `${g} 按钮出现多个图标：` + startTag(b).slice(0, 120));
      for (const m of inner.matchAll(/<img\b[^>]*src="([^"]+)"/g)) {
        assert.match(m[1], /^\/assets\/icons\/[a-z0-9-]+\.png$/, `${g} 按钮图标必须是网站 assets/icons 原图：${m[1]}`);
        assert.ok(fs.existsSync(path.join(ROOT, m[1].replace(/^\//, ""))), `${g} 引用的图标文件不存在：${m[1]}`);
      }
    }
  }
});

test("同功能同图标：规则/重新开始/认输/求和/悔棋/重置/模式按钮跨页使用同一网站图标", () => {
  const expect = [
    ["games/2048.html", "id=\"rulesBtn\"", "icon-ui-clipboard.png"],
    ["games/xiangqi.html", "id=\"rulesBtn\"", "icon-ui-clipboard.png"],
    ["games/2048.html", "class=\"restart", "icon-ui-refresh.png"],
    ["games/xiangqi.html", "id=\"restartBtn\"", "icon-ui-refresh.png"],
    ["games/airplane.html", "id=\"restartBtn\"", "icon-ui-refresh.png"],
    ["games/xiangqi.html", "id=\"resignBtn\"", "icon-ui-flag.png"],
    ["games/junqi.html", "id=\"jq-resign\"", "icon-ui-flag.png"],
    ["games/airplane.html", "id=\"resignBtn\"", "icon-ui-flag.png"],
    ["games/xiangqi.html", "id=\"drawBtn\"", "icon-status-handshake.png"],
    ["games/junqi.html", "id=\"jq-undo\"", "icon-ui-recycle.png"],
    ["games/xiangqi.html", "id=\"undoBtn\"", "icon-ui-recycle.png"],
    ["games/2048.html", "onclick=\"resetStats()\"", "icon-ui-broom.png"],
    ["games/airplane.html", "id=\"resetStatsBtn\"", "icon-ui-broom.png"],
    ["games/chess.html", "setMode('normal')", "icon-ui-robot.png"],
    ["games/chess.html", "setMode('stockfish')", "icon-ui-flame.png"],
    ["games/tictactoe.html", "data-mode=\"player\"", "icon-stat-visitors.png"],
    ["games/go/index.html", "toggleAIFirst(this)", "icon-ui-play.png"],
    ["games/monopoly.html", "id=\"newGameBtn\"", "icon-ui-settings.png"]
  ];
  for (const [file, marker, icon] of expect) {
    const bs = buttons(read(file)).filter((b) => startTag(b).includes(marker));
    assert.ok(bs.length >= 1, `${file} 找不到按钮 ${marker}`);
    for (const b of bs) assert.ok(b.includes(icon), `${file} ${marker} 应使用网站图标 ${icon}`);
  }
  // 共享联机按钮：认输=旗帜、求和/接受和棋=握手、复制=链接、重试=刷新、开始=播放
  const online = read("js/online-client.js");
  assert.match(online, /BTN_IMG\('icon-ui-flag'\) \+ '认输</, "联机认输应用旗帜");
  assert.match(online, /BTN_IMG\('icon-ui-flag'\) \+ '确认认输</, "联机确认认输应用旗帜");
  assert.match(online, /BTN_IMG\('icon-status-handshake'\) \+ '求和</, "联机求和应用握手");
  assert.match(online, /BTN_IMG\('icon-status-handshake'\) \+ '接受和棋</, "联机接受和棋应用握手");
  assert.match(online, /BTN_IMG\('icon-ui-link'\) \+ '复制邀请/, "联机复制邀请应用链接图标");
  assert.match(online, /BTN_IMG\('icon-ui-refresh'\) \+ '重试发送/, "联机重试发送应用刷新图标");
  assert.match(online, /BTN_IMG\('icon-ui-play'\) \+ '<span class="mm-online-btn-label">开始对局/, "联机开始对局应用播放图标");
  assert.ok(!/class="mm-online-choice-go"/.test(online), "联机选择卡不应再带第二个箭头图标");
});

test("13 页都加载统一按钮样式（v3）且不含页面级自绘按钮图标", () => {
  for (const g of GAMES) {
    const html = read(`games/${g}.html`);
    assert.match(html, /<link rel="stylesheet" href="\/games\/game-buttons\.css\?v=3">/, `${g} 应加载 game-buttons.css?v=3`);
    assert.ok(!/data:image\/svg\+xml/.test(html), `${g} 不应内嵌自绘 data URI 图标`);
  }
});
