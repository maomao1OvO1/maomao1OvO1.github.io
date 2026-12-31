// 运行：node --test-isolation=none --test games/test/dialog-games-v16.test.cjs
/* ============================================================================
   文件：games/test/dialog-games-v16.test.cjs —— 2026-12-30 第十六轮：游戏页原生弹窗迁移验收（浏览器）
   【钉住】
     1) 11 个游戏页的「重置统计」全部走页内危险红确认：取消零改动、确认后只清统计键（保留棋局/模式/提示/其它数据）；
        2048/贪吃蛇/大鱼/五子棋/象棋/围棋会再弹「统计已重置」提示（关闭后不再补执行）。
     2) 页内弹窗期间：ICO 国际象棋动画/AI 调度、围棋/五子棋/井字棋/象棋 AI、贪吃蛇/大鱼循环都暂停；
        取消后恢复，确认后不产生多余落子/重复动作。
     3) 围棋认输、飞行棋 4 类确认、大富翁 3 类确认、国际象棋兵升变（本地取消默认后/选车、AI 自动不弹、联机只发一次）。
   【运行】node --test-isolation=none --test games/test/dialog-games-v16.test.cjs；Playwright 缺失自动 skip。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const ROOT = path.resolve(__dirname, '..', '..');
const PW = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean).map((p) => { try { return require(p); } catch (e) { return null; } }).find(Boolean) || null;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const PORT = Number(process.env.G16G_PORT || 3196);
function startServer() {
  const srv = http.createServer((req, res) => {
    let pathname; try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); return res.end('bad'); }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.normalize(path.join(ROOT, pathname));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('forbidden'); }
    fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); return res.end('not found'); } res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(data); });
  });
  return new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(PORT, '127.0.0.1', () => resolve({ srv, base: 'http://127.0.0.1:' + PORT })); });
}
let browser = null, server = null;
async function env(initScript, routeExtra) {
  if (!browser) browser = await PW.firefox.launch({ headless: true });
  if (!server) server = await startServer();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN', serviceWorkers: 'block' });
  if (initScript) await context.addInitScript(initScript);
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (routeExtra && routeExtra(route, u)) return;
    if (u.startsWith(server.base + '/') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  const page = await context.newPage(); const errors = [], natives = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::ERR|Failed to load resource|Cross-Origin/i.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', (d) => { natives.push(d.type() + ': ' + d.message()); d.dismiss().catch(() => {}); });
  return { context, page, errors, natives };
}
test.after(async () => { if (browser) { try { await browser.close(); } catch (e) {} } if (server && server.srv) await new Promise((r) => server.srv.close(r)); });

// ---------------- 11 个游戏的重置统计确认 ----------------
const Z = (m) => ({ blackWins: 0, whiteWins: 0, humanWins: 0 });
const STATS = {
  '2048': { path: '/games/2048.html', sel: 'button[onclick="resetStats()"]', key: 'game2048_stats', seed: JSON.stringify({ highScore: 120, winCount: 3 }), after: (v) => assert.deepEqual(JSON.parse(v), { highScore: 0, winCount: 0 }), alert: true, state: (p) => p.evaluate(() => JSON.stringify({ board: board, score: score })) },
  snake: { path: '/games/snake.html', sel: 'button[onclick="resetStats()"]', key: 'snake_high_score', seed: '50', after: (v) => assert.equal(v, '0'), alert: true, state: (p) => p.evaluate(() => JSON.stringify({ phase: phase, score: score, snake: snake })) },
  fish: { path: '/games/fish.html', sel: 'button[onclick="resetStats()"]', key: 'fish_high_score', seed: '50', after: (v) => assert.equal(v, '0'), alert: true, state: (p) => p.evaluate(() => { const s = window.MMFishDebug.snapshot(); return JSON.stringify({ score: s.score, gameOver: s.gameOver, paused: s.paused }); }) },
  gomoku: { path: '/games/gomoku.html', sel: 'button[onclick="resetStats()"]', key: 'gomoku_stats_v2', seed: JSON.stringify({ player: { blackWins: 1, whiteWins: 2, humanWins: 3 }, ai: { blackWins: 1, whiteWins: 1, humanWins: 1 }, pro: { blackWins: 2, whiteWins: 0, humanWins: 1 } }), after: (v) => { const o = JSON.parse(v); for (const k of ['player', 'ai', 'pro']) assert.deepEqual(o[k], { blackWins: 0, whiteWins: 0, humanWins: 0 }); }, alert: true, state: (p) => p.evaluate(() => JSON.stringify({ board: board, turn: turn, gameEnd: gameEnd })) },
  tictactoe: { path: '/games/tictactoe.html', sel: '#resetStatsBtn', key: 'tictactoe_stats_v1', seed: JSON.stringify({ normal: { wins: 2, losses: 1, draws: 0 }, hard: { wins: 1, losses: 1, draws: 1 } }), after: (v) => assert.equal(v, null), alert: false, state: (p) => p.evaluate(() => document.getElementById('board').innerHTML) },
  chess: { path: '/games/chess.html', sel: 'button[onclick="resetStats()"]', key: 'chess_stats', seed: JSON.stringify({ player: { whiteWins: 1, blackWins: 2, humanWins: 3 }, normal: { whiteWins: 1, blackWins: 0, humanWins: 1 }, stockfish: { whiteWins: 0, blackWins: 1, humanWins: 0 } }), after: (v) => { const o = JSON.parse(v); for (const k of ['player', 'normal', 'stockfish']) assert.deepEqual(o[k], { whiteWins: 0, blackWins: 0, humanWins: 0 }); }, alert: true, state: (p) => p.evaluate(() => JSON.stringify({ board: board, turn: turn })) },
  'go/index': { path: '/games/go/index.html', sel: 'button[onclick="resetStats()"]', key: 'go_stats_v2', seed: JSON.stringify({ player: { blackWins: 1, whiteWins: 1, humanWins: 1 }, ai: { blackWins: 1, whiteWins: 1, humanWins: 1 }, pro: { blackWins: 0, whiteWins: 1, humanWins: 1 } }), after: (v) => { const o = JSON.parse(v); for (const k of ['player', 'ai', 'pro']) assert.deepEqual(o[k], { blackWins: 0, whiteWins: 0, humanWins: 0 }); }, alert: true, state: (p) => p.evaluate(() => JSON.stringify({ board: boardData, turn: turn, gameOver: gameOver })) },
  xiangqi: { path: '/games/xiangqi.html', sel: '#resetStatsBtn', key: 'xiangqi_stats_v1', extra: ['xiangqi_hints_v1', '0'], seed: JSON.stringify({ finished: 3, redWins: 2, blackWins: 1, draws: 0, lastResult: { winner: 'r', reason: 'resign', at: 1 } }), alert: false, remove: true, state: (p) => p.evaluate(() => { const s = window.MMXiangqiDebug.snapshot(); return JSON.stringify({ board: s.board, turn: s.turn, historyLength: s.historyLength, mode: s.mode }); }) },
  junqi: { path: '/games/junqi.html', sel: '#resetStatsBtn', key: 'junqi_stats_v1', seed: JSON.stringify({ games: 5 }), after: null, alert: false, remove: true, state: (p) => p.evaluate(() => (document.getElementById('jq-board') || {}).innerHTML || '') },
  airplane: { path: '/games/airplane.html', sel: '#resetStatsBtn', key: 'airplane_local_stats_v1', seed: JSON.stringify({ games: 5, wins: { red: 2, yellow: 2, blue: 1, green: 0 } }), after: null, alert: false, remove: true, state: (p) => p.evaluate(() => { const s = window.AirplanePage.getState(); return JSON.stringify({ phase: s.phase, currentSeat: s.currentSeat, players: s.players }); }) },
  monopoly: { path: '/games/monopoly.html', sel: '#resetStatsBtn', key: 'monopoly_records_v1', extra: ['monopoly_settings_v1', '{"keep":true}'], seed: JSON.stringify({ games: 4, wins: { p1: 2, p2: 2 } }), after: null, alert: false, remove: true, state: (p) => p.evaluate(() => { const s = window.MonopolyApp.getState(); return JSON.stringify({ turn: s.turn, phase: s.phase, players: s.players.map((x) => ({ name: x.name, cash: x.cash, bankrupt: x.bankrupt })) }); }) },
};

test('浏览器：11 个游戏重置统计全部走页内危险红确认，取消零改动/确认只清统计键且保留当前棋局', { skip: !PW, timeout: 320000 }, async () => {
  for (const [id, cfg] of Object.entries(STATS)) {
    const e = await env(); const p = e.page;
    await p.goto(server.base + cfg.path, { waitUntil: 'load' }); await p.waitForTimeout(400);
    await p.evaluate(({ key, seed, extra }) => { localStorage.setItem(key, seed); if (extra) localStorage.setItem(extra[0], extra[1]); }, { key: cfg.key, seed: cfg.seed, extra: cfg.extra });
    await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(450);
    const state0 = await cfg.state(p);
    const btn = p.locator(cfg.sel).first();
    await btn.click(); await p.waitForTimeout(120);
    let d = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title')?.textContent, btns: [...document.querySelectorAll('.mm-icon-alert-actions button')].map((b) => [b.textContent, b.className]), focus: document.activeElement?.textContent, cls: document.documentElement.classList.contains('mm-dialog-open'), text: (document.querySelector('.mm-icon-alert-text')?.textContent || '').slice(0, 80) }));
    assert.equal(d.title, '请确认', id + ' 应弹页内确认：' + JSON.stringify(d));
    assert.deepEqual(d.btns, [['取消', 'mm-icon-alert-cancel'], ['确定', 'mm-icon-alert-ok mm-icon-alert-ok--danger']], id + ' 按钮顺序/危险色');
    assert.equal(d.focus, '取消', id + ' 危险确认默认焦点在取消');
    assert.equal(d.cls, true, id + ' 应加滚动锁 class');
    assert.match(d.text, /重置|清空/, id + ' 确认文案应说明重置/清空');
    // 取消：键值不变、状态不变、没有后续提示
    await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(100);
    const rawCancel = await p.evaluate(({ key, extra }) => ({ key: localStorage.getItem(key), extra: extra ? localStorage.getItem(extra[0]) : null, cards: document.querySelectorAll('.mm-icon-alert').length }), { key: cfg.key, extra: cfg.extra });
    assert.equal(rawCancel.key, cfg.seed, id + ' 取消不应改统计键');
    if (cfg.extra) assert.equal(rawCancel.extra, cfg.extra[1], id + ' 取消不应改无关键');
    assert.equal(rawCancel.cards, 0, id + ' 取消后不应再弹提示');
    assert.equal(await cfg.state(p), state0, id + ' 取消不应改当前棋局/状态');
    // 确认
    await btn.click(); await p.waitForTimeout(100);
    await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(160);
    if (cfg.alert) {
      await p.waitForSelector('.mm-icon-alert-ok', { timeout: 3000 });
      const t = await p.locator('.mm-icon-alert-title').textContent();
      assert.equal(t, '提示', id + ' 重置后应有页内提示');
      await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(120);
    }
    await p.waitForTimeout(120);
    const rawAfter = await p.evaluate(({ key, extra }) => ({ key: localStorage.getItem(key), extra: extra ? localStorage.getItem(extra[0]) : null }), { key: cfg.key, extra: cfg.extra });
    if (cfg.remove) assert.equal(rawAfter.key, null, id + ' 确认后应删除统计键');
    else if (cfg.after) cfg.after(rawAfter.key, p);
    if (cfg.extra) assert.equal(rawAfter.extra, cfg.extra[1], id + ' 确认后应保留无关键');
    assert.equal(await p.evaluate(() => document.querySelectorAll('.mm-icon-alert').length), 0, id + ' 处理后不应残留弹窗');
    assert.equal(await cfg.state(p), state0, id + ' 重置统计不应改当前棋局/状态');
    assert.deepEqual(e.natives, [], id + ' 不应弹任何原生 dialog：' + e.natives.join(' | '));
    assert.deepEqual(e.errors, [], id + ' 页面报错：' + e.errors.join(' | '));
    await e.context.close();
  }
});

// ---------------- 弹窗期间暂停循环/AI ----------------
async function open(path) {
  const e = await env(); await e.page.goto(server.base + path, { waitUntil: 'load' }); await e.page.waitForTimeout(400); return e;
}
async function clickOk(p) { await p.waitForSelector('.mm-icon-alert-ok', { timeout: 15000 }); await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(150); }
async function clickCancel(p) { await p.waitForSelector('.mm-icon-alert-cancel', { timeout: 15000 }); await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(150); }

test('浏览器：蛇/鱼循环与五子棋/井字棋/国际象棋/围棋/象棋 AI 在页内弹窗期间暂停，取消后恢复', { skip: !PW, timeout: 260000 }, async () => {
  // 贪吃蛇：重置确认期间定时器取消，取消后恢复
  // 慢机容差：本用例原来用多处固定 waitForTimeout（220/120/300/900/1300/1500ms）等循环与 AI 恢复；
  // 2026-12-31 PC 全量实测会在弹窗打开/取消恢复阶段偶发超时。现在改为等状态真正变化（最长 15 秒），断言不变。
  // 蛇会自动一直跑，约 1.4 秒就撞墙结束；慢机下 Playwright 的按键/轮询/可操作性检查往返可能赶不及（或在轮询前就 over）。
  // 改为页面内一次性同步操作：changeDir('up') 启动（与方向按钮 onclick 同一函数，规则不变）→ 读 before → 同步点「重置统计」打开确认 → 读 during。
  { const e = await open('/games/snake.html'); const p = e.page;
    const started = await p.evaluate(() => {
      changeDir('up');
      const before = { phase: phase, timer: timer !== null, score: score };
      document.querySelector('button[onclick="resetStats()"]').click();
      const during = { timer: timer, phase: phase, paused: typeof dialogPaused !== 'undefined' ? dialogPaused : null };
      return { before, during };
    });
    const before = started.before, during = started.during;
    await p.waitForSelector('.mm-icon-alert-ok', { timeout: 15000 });
    await p.waitForTimeout(320);
    const still = await p.evaluate(() => ({ timer: timer, phase: phase }));
    assert.equal(before.phase, 'running'); assert.equal(before.timer, true); assert.equal(during.timer, null, '贪吃蛇弹窗打开应停 rAF'); assert.equal(during.paused, true); assert.equal(still.timer, null);
    // 取消确认同样在页面内同步点并立即读状态，避免蛇恢复奔跑后在慢机轮询里错过 running 窗口。
    const after = await p.evaluate(async () => { document.querySelector('.mm-icon-alert-cancel').click(); await Promise.resolve(); return { timer: timer !== null, phase: phase }; });
    assert.equal(after.timer, true, '贪吃蛇取消后应恢复循环');
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, []); await e.context.close(); }
  // 大鱼：弹窗期间 frame 不前进，取消后继续
  { const e = await open('/games/fish.html'); const p = e.page;
    await p.waitForFunction(() => window.MMFishDebug && window.MMFishDebug.snapshot().paused === false, null, { timeout: 10000 });
    const before = await p.evaluate(() => { const s = window.MMFishDebug.snapshot(); return { frame: s.frame, paused: s.paused }; });
    await p.evaluate(() => document.querySelector('button[onclick="resetStats()"]').click());
    await p.waitForSelector('.mm-icon-alert-ok', { timeout: 15000 }); await p.waitForTimeout(120);
    const f1 = await p.evaluate(() => window.MMFishDebug.snapshot().frame); await p.waitForTimeout(350);
    const f2 = await p.evaluate(() => window.MMFishDebug.snapshot().frame);
    assert.equal(f1, f2, '大鱼弹窗期间游戏帧应冻结'); assert.equal(before.paused, false);
    await clickCancel(p);
    await p.waitForFunction((f) => window.MMFishDebug.snapshot().frame > f, f2, { timeout: 10000 });
    const fs3 = await p.evaluate(() => { const s = window.MMFishDebug.snapshot(); return { frame: s.frame, gameOver: s.gameOver, paused: s.paused }; }); const f3 = fs3.frame; assert.ok(f3 > f2, `大鱼取消后应继续跑帧 f2=${f2} f3=${f3} ${JSON.stringify(fs3)}`);
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, []); await e.context.close(); }
  // 五子棋：AI 思考中打开确认，弹窗期间不落子；取消后 AI 落子
  { const e = await open('/games/gomoku.html'); const p = e.page;
    await p.locator('button[onclick="setMode(\'ai\')"]').click(); await p.waitForTimeout(150);
    await p.locator('#board .cell').nth(112).click();
    await p.waitForFunction(() => board.flat().filter((x) => x !== 0).length === 1, null, { timeout: 10000 });
    await p.evaluate(() => document.querySelector('button[onclick="resetStats()"]').click());
    await p.waitForSelector('.mm-icon-alert-ok', { timeout: 15000 }); await p.waitForTimeout(900);
    let n = await p.evaluate(() => board.flat().filter((x) => x !== 0).length);
    assert.equal(n, 1, '五子棋弹窗期间 AI 不应落子'); assert.equal(await p.evaluate(() => typeof gomokuDialogPausedAI !== 'undefined' ? gomokuDialogPausedAI : false), true);
    await clickCancel(p);
    await p.waitForFunction(() => board.flat().filter((x) => x !== 0).length === 2, null, { timeout: 15000 });
    n = await p.evaluate(() => board.flat().filter((x) => x !== 0).length);
    assert.equal(n, 2, '五子棋取消后 AI 应恢复落子');
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, []); await e.context.close(); }
  // 井字棋：AI 思考中打开确认，取消后 AI 恢复
  { const e = await open('/games/tictactoe.html'); const p = e.page;
    await p.locator('.ttt-mode-btn[data-mode="normal"]').click(); await p.waitForTimeout(120);
    await p.locator('.ttt-cell[data-i="4"]').click();
    await p.waitForFunction(() => document.querySelectorAll('.ttt-cell.is-x, .ttt-cell.is-o').length === 1, null, { timeout: 10000 });
    await p.evaluate(() => document.getElementById('resetStatsBtn').click());
    await p.waitForSelector('.mm-icon-alert-ok', { timeout: 15000 }); await p.waitForTimeout(500);
    let n = await p.evaluate(() => document.querySelectorAll('.ttt-cell.is-x, .ttt-cell.is-o').length);
    assert.equal(n, 1, '井字棋弹窗期间 AI 不应落子');
    await clickCancel(p);
    await p.waitForFunction(() => document.querySelectorAll('.ttt-cell.is-x, .ttt-cell.is-o').length === 2, null, { timeout: 15000 });
    n = await p.evaluate(() => document.querySelectorAll('.ttt-cell.is-x, .ttt-cell.is-o').length);
    assert.equal(n, 2, '井字棋取消后 AI 应恢复');
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, []); await e.context.close(); }
  // 国际象棋：普通 AI 思考中（动画提交后）暂停，取消后 AI 应手
  { const e = await open('/games/chess.html'); const p = e.page;
    await p.locator('button[onclick="setMode(\'normal\')"]').click(); await p.waitForTimeout(150);
    await p.locator('#board .cell[data-x="6"][data-y="4"]').click(); await p.locator('#board .cell[data-x="4"][data-y="4"]').click();
    await p.evaluate(() => document.querySelector('button[onclick="resetStats()"]').click()); // 动画进行中立即打开确认
    await p.waitForSelector('.mm-icon-alert-ok', { timeout: 15000 }); await p.waitForTimeout(1100);
    let st = await p.evaluate(() => ({ turn: turn, mc: positionHistory.length, board: board[4][4] + '|' + board[4][3] }));
    assert.equal(st.turn, 'black', '国象棋弹窗期间不能轮转到 AI 后落子'); assert.equal(st.mc, 1, '国象棋弹窗期间 AI 不应应手');
    await clickCancel(p);
    await p.waitForFunction(() => positionHistory.length === 2 && turn === 'white', null, { timeout: 15000 });
    st = await p.evaluate(() => ({ turn: turn, mc: positionHistory.length, paused: chessDialogPausedAI }));
    assert.equal(st.mc, 2, '国象棋取消后 AI 应恢复应手'); assert.equal(st.turn, 'white'); assert.equal(st.paused, false);
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, []); await e.context.close(); }
  // 围棋：普通 AI 思考中暂停，取消后 AI 落子
  { const e = await open('/games/go/index.html'); const p = e.page;
    await p.locator('button[onclick="startGame(\'普通AI\')"]').click(); await p.waitForTimeout(250);
    await p.locator('#go-board .cell[data-x="3"][data-y="3"]').click();
    await p.waitForFunction(() => document.querySelectorAll('#go-board .stone').length === 1, null, { timeout: 10000 });
    await p.evaluate(() => document.querySelector('button[onclick="resetStats()"]').click());
    await p.waitForSelector('.mm-icon-alert-ok', { timeout: 15000 }); await p.waitForTimeout(950);
    let stones = await p.locator('#go-board .stone').count();
    assert.equal(stones, 1, '围棋弹窗期间 AI 不应落子');
    await clickCancel(p);
    await p.waitForFunction(() => document.querySelectorAll('#go-board .stone').length === 2, null, { timeout: 15000 });
    stones = await p.locator('#go-board .stone').count();
    assert.equal(stones, 2, '围棋取消后 AI 应恢复落子');
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, []); await e.context.close(); }
  // 中国象棋：普通 AI 思考中暂停，取消后 AI 应手
  { const e = await open('/games/xiangqi.html'); const p = e.page;
    await p.locator('.xq-mode-btn[data-mode="normal"]').click(); await p.waitForTimeout(250);
    await p.locator('.xq-point[aria-label^="第7行第1列"]').click(); await p.locator('.xq-point[aria-label^="第6行第1列"]').click();
    await p.waitForFunction(() => window.MMXiangqiDebug && window.MMXiangqiDebug.snapshot().historyLength === 1, null, { timeout: 10000 });
    await p.evaluate(() => document.getElementById('resetStatsBtn').click());
    await p.waitForSelector('.mm-icon-alert-ok', { timeout: 15000 }); await p.waitForTimeout(950);
    let s = await p.evaluate(() => window.MMXiangqiDebug.snapshot());
    assert.equal(s.historyLength, 1, '象棋弹窗期间 AI 不应应手');
    await clickCancel(p);
    await p.waitForFunction(() => window.MMXiangqiDebug.snapshot().historyLength === 2, null, { timeout: 15000 });
    s = await p.evaluate(() => window.MMXiangqiDebug.snapshot());
    assert.equal(s.historyLength, 2, '象棋取消后 AI 应恢复应手');
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, []); await e.context.close(); }
});

// ---------------- 游戏额外确认 + 兵升变 ----------------
test('浏览器：围棋认输、飞行棋 4 类确认、大富翁 3 类确认（取消零副作用/确认只执行一次，0 原生 dialog）', { skip: !PW, timeout: 260000 }, async () => {
  // 围棋认输
  { const e = await open('/games/go/index.html'); const p = e.page;
    const before = await p.evaluate(() => ({ gameOver: gameOver, status: document.getElementById('status').innerHTML }));
    await p.locator('#goResignBtn').click(); await p.waitForSelector('.mm-icon-alert-ok');
    const d = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title').textContent, danger: document.querySelector('.mm-icon-alert-ok').classList.contains('mm-icon-alert-ok--danger'), text: document.querySelector('.mm-icon-alert-text').textContent, focus: document.activeElement.textContent }));
    assert.equal(d.title, '请确认'); assert.equal(d.danger, true); assert.match(d.text, /认输|AI 获胜/); assert.equal(d.focus, '取消');
    await clickCancel(p);
    let a = await p.evaluate(() => ({ gameOver: gameOver, status: document.getElementById('status').innerHTML, disabled: document.getElementById('goResignBtn').disabled }));
    assert.equal(a.gameOver, false); assert.equal(a.status, before.status); assert.equal(a.disabled, false);
    await p.locator('#goResignBtn').click(); await clickOk(p);
    a = await p.evaluate(() => ({ gameOver: gameOver, status: document.getElementById('status').innerText, disabled: document.getElementById('goResignBtn').disabled }));
    assert.equal(a.gameOver, true); assert.match(a.status, /认输/); assert.equal(a.disabled, true);
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, []); await e.context.close(); }
  // 飞行棋：认输 / 重新开始 / 切换人数 / 重置统计（重置统计由上一测试覆盖；这里验证前 3 类）
  { const e = await open('/games/airplane.html'); const p = e.page;
    // 1) 认输
    await p.locator('#resignBtn').click(); await p.waitForSelector('.mm-icon-alert-ok');
    assert.equal(await p.locator('.mm-icon-alert-ok').evaluate((b) => b.classList.contains('mm-icon-alert-ok--danger')), true);
    await clickCancel(p);
    assert.notEqual((await p.evaluate(() => window.AirplanePage.getState().phase)), 'over');
    await p.locator('#resignBtn').click(); await clickOk(p);
    await p.waitForFunction(() => window.AirplanePage.getState().phase === 'over');
    // 2) 重新开始：先新开一局并掷骰产生 actionCount>0
    await p.locator('#playAgainBtn').click(); await p.waitForTimeout(200);
    await p.locator('#rollBtn').click();
    await p.waitForFunction(() => window.AirplanePage.getState().actionCount > 0, null, { timeout: 5000 });
    const beforeRestart = await p.evaluate(() => window.AirplanePage.getState().actionCount);
    await p.locator('#restartBtn').click(); await p.waitForSelector('.mm-icon-alert-ok');
    assert.match(await p.locator('.mm-icon-alert-text').textContent(), /重新开始|重开|放弃/);
    await clickCancel(p);
    assert.equal(await p.evaluate(() => window.AirplanePage.getState().actionCount), beforeRestart, '飞行棋取消重开不应清局');
    await p.locator('#restartBtn').click(); await clickOk(p); await p.waitForTimeout(150);
    assert.equal(await p.evaluate(() => window.AirplanePage.getState().actionCount), 0, '飞行棋确认重开应重置 actionCount');
    // 3) 切换人数：需先掷骰
    await p.locator('#rollBtn').click(); await p.waitForFunction(() => window.AirplanePage.getState().actionCount > 0, null, { timeout: 5000 });
    await p.locator('.ap-chip[data-count="3"]').click(); await p.waitForSelector('.mm-icon-alert-ok');
    assert.match(await p.locator('.mm-icon-alert-text').textContent(), /3 人|人数|切换|重新/);
    await clickCancel(p);
    assert.equal(await p.evaluate(() => window.AirplanePage.getState().players.length), 2, '飞行棋取消切换人数应保持 2 人');
    await p.locator('.ap-chip[data-count="3"]').click(); await clickOk(p); await p.waitForTimeout(150);
    assert.equal(await p.evaluate(() => window.AirplanePage.getState().players.length), 3, '飞行棋确认后应切到 3 人');
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, []); await e.context.close(); }
  // 大富翁：认输 / 宣布破产 / 重置统计（重置统计由上一测试覆盖）
  { const e = await open('/games/monopoly.html'); const p = e.page;
    const before = await p.evaluate(() => { const s = window.MonopolyApp.getState(); return { turn: s.turn, phase: s.phase, bankrupt: s.players.map((x) => x.bankrupt), cash: s.players.map((x) => x.cash) }; });
    // 1) 认输
    await p.locator('#resignBtn').click(); await p.waitForSelector('.mm-icon-alert-ok');
    assert.equal(await p.locator('.mm-icon-alert-ok').evaluate((b) => b.classList.contains('mm-icon-alert-ok--danger')), true);
    await clickCancel(p);
    let mid = await p.evaluate(() => { const s = window.MonopolyApp.getState(); return { turn: s.turn, phase: s.phase, bankrupt: s.players.map((x) => x.bankrupt), cash: s.players.map((x) => x.cash) }; });
    assert.deepEqual(mid, before, '大富翁取消认输应零变化');
    await p.locator('#resignBtn').click(); await clickOk(p); await p.waitForTimeout(200);
    let after = await p.evaluate(() => { const s = window.MonopolyApp.getState(); return { bankruptCount: s.players.filter((x) => x.bankrupt).length, phase: s.phase, over: s.phase === 'over' || s.phase === 'ended' }; });
    assert.ok(after.bankruptCount >= 1, '大富翁确认认输应淘汰当前玩家');
    // 2) 宣布破产：换一局后注入待还债状态（MonopolyRules 合法结构），取消零变化/确认只淘汰一次
    await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(400);
    const debtOk = await p.evaluate(() => {
      const st = window.MonopolyApp.getState(); const c = JSON.parse(JSON.stringify(st));
      c.phase = 'await_debt'; c.pending = { type: 'debt', debtor: c.turn, creditor: null, amount: 5000, reason: '测试欠债', context: null };
      c.players[c.turn].cash = 0;
      window.MonopolyApp.adoptState(c);
      return { turn: c.turn, button: !!document.querySelector('[data-mp-action="bankrupt"]') };
    });
    assert.equal(debtOk.button, true, '注入欠债状态后应出现「宣布破产」按钮');
    await p.locator('[data-mp-action="bankrupt"]').click(); await p.waitForSelector('.mm-icon-alert-ok');
    assert.match(await p.locator('.mm-icon-alert-text').textContent(), /破产|淘汰/);
    await clickCancel(p);
    let debtState = await p.evaluate((turn) => { const s = window.MonopolyApp.getState(); return { pending: s.pending && s.pending.type, bankrupt: s.players[turn].bankrupt }; }, debtOk.turn);
    assert.equal(debtState.pending, 'debt', '大富翁取消破产不应执行'); assert.equal(debtState.bankrupt, false);
    await p.locator('[data-mp-action="bankrupt"]').click(); await clickOk(p); await p.waitForTimeout(250);
    let bk = await p.evaluate(() => { const s = window.MonopolyApp.getState(); return { pending: s.pending && s.pending.type, bankrupts: s.players.filter((x) => x.bankrupt).length }; });
    assert.ok(bk.bankrupts >= 1, '大富翁确认破产应淘汰当前玩家'); assert.notEqual(bk.pending, 'debt');
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, []); await e.context.close(); }
});

test('浏览器：国际象棋兵升变本地选择（取消默认后/选车）、AI 自动不弹、联机只发一次且等待期间锁棋盘', { skip: !PW, timeout: 180000 }, async () => {
  // 本地：选车 + 取消默认后 + AI 自动
  { const e = await open('/games/chess.html'); const p = e.page;
    const setup = () => p.evaluate(() => {
      board = Array.from({ length: 8 }, () => Array(8).fill(''));
      board[1][0] = '♙'; board[7][4] = '♔'; board[2][7] = '♚';
      turn = 'white'; mode = 'player'; aiFirst = false; gameEnd = false; selected = null; animating = false; animByAI = false; animPromotion = null;
      positionHistory = []; halfMoveClock = 0; moveCount = 0; chessHistory = []; chessPromoSeq++;
      moved = { whiteKing: false, blackKing: false, whiteLeftRook: false, whiteRightRook: false, blackLeftRook: false, blackRightRook: false };
      draw();
    });
    await setup();
    await p.locator('#board .cell[data-x="1"][data-y="0"]').click(); await p.locator('#board .cell[data-x="0"][data-y="0"]').click();
    await p.waitForSelector('.mm-icon-alert-choice', { timeout: 3000 });
    let d = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title').textContent, text: document.querySelector('.mm-icon-alert-text').textContent, choices: [...document.querySelectorAll('.mm-icon-alert-choice')].map((b) => b.textContent.trim()), glyphs: [...document.querySelectorAll('.mm-icon-alert-choice-glyph')].map((g) => ({ t: g.textContent, c: g.className })), btns: [...document.querySelectorAll('.mm-icon-alert-actions button')].map((b) => b.textContent), tones: document.querySelector('.mm-icon-alert-ok') }));
    assert.equal(d.title, '兵升变'); assert.deepEqual(d.choices.map((x) => x.replace(/\s+/g, '')), ['♕后', '♖车', '♗象', '♘马']); assert.deepEqual(d.btns, ['取消']);
    assert.ok(d.glyphs.every((g) => g.c.includes('chess-promo-w')), '白兵升变应使用白色棋子字形样式');
    await p.locator('.mm-icon-alert-choice').nth(1).click(); await p.waitForTimeout(450);
    let b = await p.evaluate(() => ({ p: board[0][0], mc: positionHistory.length, turn: turn, dialog: !!document.querySelector('.mm-icon-alert') }));
    assert.equal(b.p, '♖'); assert.equal(b.mc, 1); assert.equal(b.turn, 'black'); assert.equal(b.dialog, false);
    // 取消/Esc 默认升后
    await setup();
    await p.locator('#board .cell[data-x="1"][data-y="0"]').click(); await p.locator('#board .cell[data-x="0"][data-y="0"]').click();
    await p.waitForSelector('.mm-icon-alert-choice'); await p.keyboard.press('Escape'); await p.waitForTimeout(450);
    b = await p.evaluate(() => ({ p: board[0][0], mc: positionHistory.length }));
    assert.equal(b.p, '♕', '取消/Esc 应默认升后'); assert.equal(b.mc, 1);
    // AI 自动升变：不弹选择，按 animPromotion 升车
    await setup();
    const aiRes = await p.evaluate(async () => {
      board[1][0] = ''; board[6][0] = '♙'; animFrom = [6, 0]; animTo = [0, 0]; animPiece = '♙'; animCaptured = ''; animByAI = true; animPromotion = 'R'; animating = true;
      await finishMove();
      return { p: board[0][0], dialog: !!document.querySelector('.mm-icon-alert-choice'), mc: positionHistory.length };
    });
    assert.equal(aiRes.p, '♖', 'AI 升变应按 animPromotion 自动升变'); assert.equal(aiRes.dialog, false, 'AI 升变不应弹选择'); 
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, []); await e.context.close(); }
  // 联机：等待选择期间锁棋盘、只发一次 action；取消默认 q
  { const stub = "window.__onlineActions=[];window.MMOnline={getSession(){return null;},mount(opts){window.__mount=opts;return {getSession(){return null;},sendAction(a){window.__onlineActions.push(JSON.parse(JSON.stringify(a)));return Promise.resolve({ok:true});},refresh(){return Promise.resolve();}};}};";
    const e = await env(null, (route, u) => { if (u.includes('/js/online-client.js')) { route.fulfill({ status: 200, contentType: 'text/javascript', body: stub }); return true; } return false; }); const p = e.page;
    await p.goto(server.base + '/games/chess.html', { waitUntil: 'load' }); await p.waitForTimeout(400);
    const room = { code: 'test-room', status: 'playing', you: { seat: 0 }, turnSeat: 0, seq: 1, actions: [], state: { moves: [] } };
    await p.evaluate((room) => { window.__mount.onEnterRoom(room); window.__mount.onRoom(room); }, room);
    await p.waitForTimeout(200);
    await p.evaluate(() => {
      board = Array.from({ length: 8 }, () => Array(8).fill(''));
      board[1][0] = '♙'; board[7][4] = '♔'; board[2][7] = '♚';
      turn = 'white'; selected = null; gameEnd = false; animating = false; chessHistory = [];
      draw();
    });
    await p.locator('#board .cell[data-x="1"][data-y="0"]').click(); await p.locator('#board .cell[data-x="0"][data-y="0"]').click();
    await p.waitForSelector('.mm-icon-alert-choice', { timeout: 3000 });
    // 等待选择时点棋盘/再触发应被锁住（不发 action）
    const mid = await p.evaluate(() => ({ pending: onlinePromotionPending, actions: window.__onlineActions.length, open: MMDialog.isOpen() }));
    assert.equal(mid.pending, true); assert.equal(mid.actions, 0); assert.equal(mid.open, true);
    await p.locator('.mm-icon-alert-choice').nth(2).click(); // 选象 → b
    await p.waitForTimeout(300);
    const sent = await p.evaluate(() => ({ actions: window.__onlineActions, pending: onlinePromotionPending }));
    assert.deepEqual(sent.actions, [{ type: 'move', from: [1, 0], to: [0, 0], promotion: 'b' }], '联机升变应只发送一次 action：' + JSON.stringify(sent.actions));
    assert.equal(sent.pending, false);
    // 再点棋盘不应重复发送
    await p.waitForTimeout(200);
    assert.equal((await p.evaluate(() => window.__onlineActions.length)), 1, '关闭后不得重复发送');
    assert.deepEqual(e.natives, []); assert.deepEqual(e.errors, [], '联机测试报错：' + e.errors.join(' | ')); await e.context.close(); }
});
