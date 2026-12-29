/*
 * games/test/game-ui-audit10.test.cjs
 * 2026-12-29 第十轮统一 UI 审计回归（静态）：13 个游戏页 × 共享 game-layout.css / game-ui.js。
 * 覆盖本轮确认并修复的点：
 *  1) 围棋 h1 原先把「五子棋图标 + 围棋图标」两个图标并排显示，现只保留围棋图标（与其它 12 页单图标一致）；
 *  2) 军旗 390 宽下简介被 -webkit-line-clamp:2 截断（“本地默认暗棋遮屏/25 子/明棋练习”被裁掉），现完整显示；
 *  3) 中国象棋「规则」按钮原先只在棋盘下方操作行，首屏（390×844）看不到；现移到页首 .xq-hero-actions，与联机入口同组，且只保留一个 #rulesBtn；
 *  4) 共享 game-ui.js 把贪吃蛇结算面板转成全屏遮罩（mmg-modal）后 aria-modal 仍为 false；现置 true，并为鱼/蛇结算面板补 Tab 焦点圈定；
 *  5) game-ui.js 的 .mmg-actions 容器清单必须覆盖 13 页实际顶部操作容器（防止再次脱节）。
 * 运行：node --test games/test/game-ui-audit10.test.cjs
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PAGES = [
  '2048', 'snake', 'fish', 'typing', 'guess', 'gomoku', 'tictactoe', 'chess',
  'go/index', 'airplane', 'monopoly', 'junqi', 'xiangqi',
];
const SHARED_CSS = read('games/game-layout.css');
const SHARED_JS = read('games/game-ui.js');
const GO = read('games/go/index.html');
const JUNQI = read('games/junqi.html');
const XIANGQI = read('games/xiangqi.html');

test('13 个游戏页都引入共享外壳样式/脚本且 h1 唯一', () => {
  for (const p of PAGES) {
    const html = read(`games/${p}.html`);
    assert.match(html, /game-layout\.css\?v=\d+/, `${p} 缺少 game-layout.css`);
    assert.match(html, /game-ui\.js\?v=\d+/, `${p} 缺少 game-ui.js`);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${p} 应恰好一个 h1`);
  }
});

test('围棋 h1 只保留围棋图标（不再与五子棋图标并排）', () => {
  const m = /<h1[\s\S]*?<\/h1>/.exec(GO);
  assert.ok(m, '应能定位围棋 h1');
  const imgs = m[0].match(/<img\b/g) || [];
  assert.equal(imgs.length, 1, 'h1 应只有一个图标');
  assert.match(m[0], /icon-game-go\.png/);
  assert.doesNotMatch(m[0], /icon-game-gomoku\.png/);
  assert.match(m[0], /围棋/);
});

test('军旗简介在窄屏不再 line-clamp 截断', () => {
  const m = /\.jq-lead\{[^}]*\}/g;
  const blocks = JUNQI.match(m) || [];
  assert.ok(blocks.length >= 2, '应有桌面与窄屏两条 .jq-lead 规则');
  for (const b of blocks) {
    assert.doesNotMatch(b, /-webkit-line-clamp/, '不应再用行数截断');
    assert.doesNotMatch(b, /overflow:\s*hidden/, '不应再用 overflow:hidden 裁切简介');
  }
  assert.match(JUNQI, /\.jq-lead\{font-size:13px;line-height:1\.7;\}/, '390 下仍保留紧凑字号/行高');
  assert.match(JUNQI, /也可以切到明棋练习/, '简介完整文案保留');
});

test('中国象棋规则按钮位于页首操作区且唯一（第十一轮统一模板 .gt-actions）', () => {
  assert.equal((XIANGQI.match(/id="rulesBtn"/g) || []).length, 1, '#rulesBtn 必须唯一');
  const hero = /<div class="gt-actions">([\s\S]*?)<\/div>/.exec(XIANGQI);
  assert.ok(hero, '应存在 .gt-actions 页首操作区');
  assert.match(hero[1], /id="rulesBtn"/, '规则按钮应在页首操作区');
  assert.match(hero[1], /data-open-rules/, '保留原 data-open-rules 绑定');
  const controls = /<div class="xq-controls gt-controls"[\s\S]*?<\/div>/.exec(XIANGQI);
  assert.ok(controls, '应存在底部操作行');
  assert.doesNotMatch(controls[0], /id="rulesBtn"/, '下方操作行不再重复规则按钮');
});

test('贪吃蛇结算面板转模态后 aria-modal=true，并补 Tab 焦点圈定', () => {
  assert.match(SHARED_JS, /panel\.setAttribute\("aria-modal", "true"\)/, 'aria-modal 应与遮罩视觉一致');
  assert.match(SHARED_JS, /if \(ev\.key !== "Tab"\) return;/, '应有 Tab 圈定处理');
  assert.match(SHARED_JS, /modal\.contains\(active\)/, 'Tab 圈定只在当前模态面板内循环');
  assert.match(SHARED_JS, /resultPanel/);
  assert.match(SHARED_JS, /fishOverlay/);
});

test('统一模板覆盖：13 页都有 .gt-actions/.gt-controls 模板容器，game-ui 不再给模板内层加强制对齐', () => {
  const PAGES = [
    '2048', 'snake', 'fish', 'typing', 'guess', 'gomoku', 'tictactoe', 'chess', 'go/index',
    'airplane', 'monopoly', 'junqi', 'xiangqi',
  ];
  for (const p of PAGES) {
    const html = read(`games/${p}.html`);
    assert.match(html, /class="[^"]*\bgt-actions\b[^"]*"/, `${p} 应有 .gt-actions`);
    assert.match(html, /class="gt-topline"/, `${p} 应有 .gt-topline`);
    assert.match(html, /class="gt-back"/, `${p} 应有唯一返回大厅入口 .gt-back`);
    assert.ok(!/class="back-home"/.test(html), `${p} 不应保留旧返回大厅 .back-home`);
    // 联机挂载容器仍在 .gt-actions（8 款）：4 款棋类保留原容器类放在 .gt-actions 上；新 4 款直接用 .gt-actions
    if (['gomoku', 'tictactoe', 'chess', 'go/index', 'airplane', 'monopoly', 'junqi', 'xiangqi'].includes(p)) {
      const mounted = /buttonContainer:\s*document\.querySelector\(\"\.(gk-controls|ttt-controls|chess-controls|mode-buttons|gt-actions)\"\)/.exec(html);
      assert.ok(mounted, `${p} 联机挂载容器应在 .gt-actions 体系内`);
      if (p === 'airplane' || p === 'monopoly' || p === 'junqi' || p === 'xiangqi') assert.equal(mounted[1], 'gt-actions', `${p} 应直接挂 .gt-actions`);
    }
  }
  // game-ui.js 仍给旧页面的已知容器加 .mmg-actions（保持兼容），但模板内的容器要跳过，避免覆盖模板居中
  assert.match(SHARED_JS, /el\.closest\("\.gt-actions, \.gt-controls"\)\) return;/);
});

test('共享外壳：弹窗关闭 X / 遮罩 / focus-visible / 44px 规则仍然存在', () => {
  assert.match(SHARED_CSS, /\.mmg-close\s*\{/);
  assert.match(SHARED_CSS, /--mmg-close-size:\s*44px/);
  assert.match(SHARED_CSS, /body\.mmg-page button:focus-visible/);
  assert.match(SHARED_CSS, /body\.mmg-page #fishOverlay\.mmg-modal/);
  assert.match(SHARED_CSS, /body\.mmg-page #resultPanel\.mmg-modal/);
  assert.match(SHARED_JS, /function mkClose\(/);
  assert.match(SHARED_JS, /if \(window\.__MMG_UI_LOADED__\) return;/);
});

test('共享 game-ui.js 语法可解析（避免编辑引入语法错误）', () => {
  assert.doesNotThrow(() => new Function(SHARED_JS));
});
