/*
 * games/test/regression-new3.test.cjs
 * 2026-12-29 新增 3 款联机游戏（飞机棋/军旗/中国象棋）缺陷回归。
 * 本轮确认并修复：军旗「明棋·练习」终局（夺旗/无子可动/认输）后仍可点悔棋，
 * 回到进行中并把已记录统计的终局悄悄撤销（再结束也不再计数）。修复：终局时禁用
 * 悔棋按钮，且 undo() 在 state.status !== 'playing' 时直接返回。
 * 运行：node --test games/test/regression-new3.test.cjs
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const JUNQI = read('games/junqi.html');

test('军旗页面回归：终局时悔棋按钮禁用条件包含 !over', () => {
  assert.match(JUNQI, /els\.undoBtn\.disabled = !\(mode === "open" && !over && undoStack\.length > 0\);/);
  assert.doesNotMatch(JUNQI, /els\.undoBtn\.disabled = !\(mode === "open" && undoStack\.length > 0\);/);
});

test('军旗页面回归：undo() 对已结束对局直接返回（不只依赖按钮 disabled）', () => {
  const m = /function undo\(\) \{([\s\S]*?)\n  \}/.exec(JUNQI);
  assert.ok(m, '应能定位 undo 函数');
  const body = m[1];
  assert.match(body, /if \(!state \|\| state\.status !== "playing"\) return;/);
  assert.ok(body.indexOf('state.status !== "playing"') < body.indexOf('undoStack.pop()'), '终局守卫必须在 pop 之前');
});

test('三页联机动作协议与现有共享规则模块保持一致（静态）', () => {
  const airplane = read('games/airplane.html');
  const xiangqi = read('games/xiangqi.html');
  assert.match(airplane, /sendOnlineAction\(\{ type: "roll" \}\)/, '飞机棋掷骰动作');
  assert.match(airplane, /type: "move", plane: action\.pieceId/, '飞机棋移动动作');
  assert.match(airplane, /type: "pass"/, '飞机棋让过动作');
  assert.match(JUNQI, /sendAction\(\{ type: "move", from: from, to: to \}\)/, '军旗移动动作');
  assert.match(xiangqi, /sendAction\(\{ type: "move", from: from, to: to \}\)/, '象棋移动动作');
  for (const [name, html] of [['airplane', airplane], ['junqi', JUNQI], ['xiangqi', xiangqi]]) {
    assert.match(html, /online-client\.js\?v=7/, name + ' 仍使用共享联机客户端');
  }
});

/* 真实浏览器回归（本机存在 Playwright + 后端 mock 依赖时才跑；其它环境自动跳过） */
function browserDeps() {
  // 与其它浏览器用例统一：优先 PLAYWRIGHT_CORE；后端仓库优先 MAOMAO_ADMIN_API，其次手机固定路径、再找仓库同级克隆。
  const pwCandidates = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean);
  const PW = pwCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.js')));
  if (!PW) return null;
  const backendCandidates = [process.env.MAOMAO_ADMIN_API, '/storage/emulated/0/dsh/maomao-admin-api', path.resolve(ROOT, '..', 'maomao-admin-api')].filter(Boolean);
  const BACKEND = backendCandidates.find((dir) => fs.existsSync(path.join(dir, 'online.js')) && fs.existsSync(path.join(dir, 'node_modules', 'express')));
  if (!BACKEND) return null;
  return { PW, BACKEND };
}

test('军旗真实浏览器回归：明棋夺旗终局后悔棋按钮禁用且点击无效', { timeout: 120000 }, async (t) => {
  const deps = browserDeps();
  if (!deps) { t.skip('缺少本机 Playwright / 后端 mock 依赖，跳过浏览器回归'); return; }
  const { firefox } = require(deps.PW);
  const express = require(path.join(deps.BACKEND, 'node_modules', 'express'));
  const online = require(path.join(deps.BACKEND, 'online.js'));
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  app.use('/api/online', online.createRouter({ store: online.createMemoryStore(), verifyFirebaseToken: null, cleanupIntervalMs: 0 }));
  app.use(express.static(ROOT, { setHeaders: (res) => res.setHeader('Cache-Control', 'no-store') }));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await firefox.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { window.MM_ONLINE_API_BASE = location.origin; });
    await ctx.route('https://maomao-admin-api.onrender.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
    await ctx.route(/firebase|gstatic|identitytoolkit|firestore|googleapis\.com/i, (r) => r.abort());
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    await page.goto(base + '/games/junqi.html?debug=1', { waitUntil: 'load', timeout: 45000 });
    await page.waitForFunction(() => !!(window.JunqiDebug && window.JunqiRules), null, { timeout: 15000 });
    await page.evaluate(() => {
      const st = window.JunqiRules.createState({
        pieces: [
          { seat: 1, type: 'commander', pos: 6 }, { seat: 1, type: 'flag', pos: 56 },
          { seat: 2, type: 'platoon', pos: 24 }, { seat: 2, type: 'flag', pos: 1 }
        ],
        turn: 1, open: true
      });
      window.JunqiDebug.loadState(st);
    });
    await page.locator('.jq-cell[data-pos="6"]').click();
    await page.locator('.jq-cell[data-pos="1"]').click();
    await page.waitForFunction(() => window.JunqiDebug.getState().status === 'won');
    const over = await page.evaluate(() => ({
      status: window.JunqiDebug.getState().status,
      undoDisabled: document.getElementById('jq-undo').disabled,
      undoDepth: window.JunqiDebug.getUi().undoDepth,
      note: document.getElementById('jq-controls-note').innerText
    }));
    assert.equal(over.status, 'won');
    assert.equal(over.undoDepth, 1, '应确实存在可悔的一手');
    assert.equal(over.undoDisabled, true, '终局后悔棋按钮必须禁用');
    assert.match(over.note, /本局已结束/);
    // 即使绕过按钮 disabled 直接调用处理器，也不能回退终局
    await page.evaluate(() => { document.getElementById('jq-undo').disabled = false; document.getElementById('jq-undo').click(); });
    const after = await page.evaluate(() => ({ status: window.JunqiDebug.getState().status, undoDepth: window.JunqiDebug.getUi().undoDepth }));
    assert.equal(after.status, 'won', '绕过按钮也不得回退终局');
    assert.equal(after.undoDepth, 1, 'undo 守卫应在 pop 之前返回');
    await ctx.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
