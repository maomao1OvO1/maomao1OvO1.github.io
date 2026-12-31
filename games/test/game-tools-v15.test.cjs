// 运行：node --test-isolation=none --test games/test/game-tools-v15.test.cjs
/* ============================================================================
   文件：games/test/game-tools-v15.test.cjs —— 2026-12-30 第十五轮：棋类本地悔棋 + 三款本机战绩重置 + 中国象棋本地 AI
   【范围】games/gomoku.html、tictactoe.html、chess.html、go/index.html（新增本地悔棋）；
           games/monopoly.html、junqi.html、xiangqi.html（「重置统计」）；games/xiangqi.html + games/xiangqi-ai.js（本地 AI）。
   【钉住】
     1) 静态：四个悔棋按钮位于「重新开始」之后、图标 icon-ui-recycle、class gt-btn--soft、文字「悔棋」；
        三个重置按钮位于本机战绩卡统计块下方、class gt-btn--danger、图标 icon-ui-broom、文字「重置统计」；
        象棋模式按钮顺序 双人模式→普通AI→困难AI→AI先手→重新开始→悔棋→认输→求和→提示→音效，图标与文案正确；
        象棋页面规则/元信息写明 AI，不再出现“没有 AI/没有电脑对手”；xiangqi-ai.js 已加载并入 SW 缓存。
     2) 浏览器（Playwright-core + Firefox）：
        - 四款棋类悔棋：双人撤一手；AI 模式撤“玩家+AI”整轮；AI 先手开场禁用；AI 思考中可悔棋取消；
          空历史禁用；终局禁用；联机禁用/离开恢复；井字棋消失队列/获胜线、围棋停手/劫、国际象棋完整局面与旧
          Stockfish Worker/定时器取消、五子棋棋盘/回合完整恢复；象棋双人/人机悔棋正确。
        - 三个重置统计：取消不清；确认只清对应键并刷新显示，当前棋局/设置/hints 保留；不发送网络请求；联机禁用。
        - 象棋 AI 浏览器流程：模式切换、AI 先手执红、AI 思考锁棋盘、旧搜索取消不落子、人机终局计入本机战绩一次、
          重置统计清空。
        - 七页 390/1440 × 亮/暗：0 console/pageerror、无横向溢出、控件高度 ≥44、每按钮最多一个图标。
   【运行方式】仓库根目录 node --test-isolation=none --test games/test/game-tools-v15.test.cjs
        浏览器用例需要 Playwright-core + Firefox（找不到自动 skip）；自起静态服务端口 3188（G15_PORT 可覆盖）；
        外部请求一律中止；联机用路由桩替换 /js/online-client.js（不联网、不写排行榜）；截图仅在设置 G15_EVIDENCE 时写入。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PAGES = { xiangqi: 'games/xiangqi.html', junqi: 'games/junqi.html', monopoly: 'games/monopoly.html', gomoku: 'games/gomoku.html', tictactoe: 'games/tictactoe.html', chess: 'games/chess.html', go: 'games/go/index.html' };
const HTML = Object.fromEntries(Object.entries(PAGES).map(([k, v]) => [k, read(v)]));
const EVIDENCE_DIR = process.env.G15_EVIDENCE || '';
if (EVIDENCE_DIR) fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const R = require('../xiangqi-rules.js');
const UNDO_GAMES = ['gomoku', 'tictactoe', 'chess', 'go'];
const RESET_GAMES = ['xiangqi', 'junqi', 'monopoly'];
const ICONS = { undo: 'icon-ui-recycle.png', reset: 'icon-ui-broom.png', visitors: 'icon-stat-visitors.png', robot: 'icon-ui-robot.png', flame: 'icon-ui-flame.png', play: 'icon-ui-play.png', refresh: 'icon-ui-refresh.png' };

function ctrlHtml(html) {
  const m = html.match(/<div class="[^"]*gt-controls[^"]*"[^>]*>[\s\S]*?<\/div>\s*(?=<p|<div class="gt-info|<\/div>)/);
  return m ? m[0] : html;
}
function buttonsIn(fragment) { return (fragment.match(/<button\b[\s\S]*?<\/button>/g) || []); }
function btnText(b) { return b.replace(/<img\b[^>]*>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); }
function hasIcon(b, icon) { return b.includes('/assets/icons/' + icon); }
function iconCount(b) { return (b.match(/<img\b/g) || []).length + (b.match(/<svg\b/g) || []).length; }
// 重置统计的“无网络请求”断言只看数据/接口类请求：忽略浏览器按需补取的同源图标/CSS/JS/字体等静态资源
// （如按钮滚入视口时浏览器才拉取 icon-ui-broom.png）。真正上报/接口路径没有静态扩展名，会被计入。
function dataRequestsSince(reqs, n) {
  return reqs.slice(n).filter((u) => !/\.(?:html|js|css|png|jpe?g|webp|gif|svg|ico|mp3|wav|ogg|woff2?|json|wasm)(?:[?#]|$)/i.test(u));
}

test('静态：四款新增悔棋按钮（位置、图标、class、文案）', () => {
  for (const g of UNDO_GAMES) {
    const html = HTML[g];
    const ctrls = ctrlHtml(html);
    const restartIdx = ctrls.indexOf('重新开始');
    const undoIdx = ctrls.indexOf('undoBtn');
    assert.ok(restartIdx !== -1 && undoIdx !== -1 && undoIdx > restartIdx, g + ' 悔棋按钮应在重新开始之后');
    const undoBtn = buttonsIn(ctrls).find((b) => /id="undoBtn"/.test(b));
    assert.ok(undoBtn, g + ' 应有 #undoBtn');
    assert.ok(hasIcon(undoBtn, ICONS.undo), g + ' 悔棋应使用 icon-ui-recycle.png');
    assert.ok(/class="[^"]*\bgt-btn\b[^"]*\bgt-btn--soft\b/.test(undoBtn), g + ' 悔棋应使用 gt-btn gt-btn--soft');
    assert.equal(btnText(undoBtn), '悔棋', g + ' 悔棋按钮文字');
    assert.equal(iconCount(undoBtn), 1, g + ' 悔棋按钮只能有一个图标');
    // 顺序：重新开始 → 悔棋 → 后续操作（音效/结束棋局等）
    const soundIdx = ctrls.search(/game-sfx-toggle|endGame\(\)|认输/);
    assert.ok(soundIdx === -1 || undoIdx < soundIdx, g + ' 悔棋应紧跟在重新开始之后、其它操作之前');
  }
});

test('静态：三个重置统计按钮（本机战绩卡内、统计块下方、图标/颜色/确认文案）', () => {
  for (const g of RESET_GAMES) {
    const html = HTML[g];
    assert.ok(/id="resetStatsBtn"/.test(html), g + ' 应有 #resetStatsBtn');
    const b = buttonsIn(html).find((x) => /id="resetStatsBtn"/.test(x));
    assert.ok(b, g + ' 重置统计按钮应存在');
    assert.ok(hasIcon(b, ICONS.reset), g + ' 重置统计应使用 icon-ui-broom.png');
    assert.ok(/class="[^"]*\bgt-btn\b[^"]*\bgt-btn--danger\b/.test(b), g + ' 重置统计应使用 gt-btn gt-btn--danger');
    assert.equal(btnText(b), '重置统计', g + ' 重置统计按钮文字');
    assert.equal(iconCount(b), 1, g + ' 重置统计按钮只能有一个图标');
    // 位于本机战绩卡片：在 stats-title 之后、规则卡之前（xq/junqi/monopoly 的 gt-info 区）
    const statsTitleIdx = html.search(/id="(?:statsTitle|jq-stats-title|mp-stats-title)"/);
    assert.ok(statsTitleIdx !== -1 && html.indexOf('id="resetStatsBtn"') > statsTitleIdx, g + ' 重置统计应在本机战绩卡片内');
    const gridEnd = html.indexOf('gt-stat-grid', statsTitleIdx);
    assert.ok(gridEnd !== -1 && gridEnd < html.indexOf('id="resetStatsBtn"'), g + ' 重置统计应在统计数字块之后');
    // 确认文案：只清本机记录，不影响当前对局/线上成绩
    assert.ok(html.includes('确定清空本机战绩吗？只清当前浏览器记录，不影响当前对局和线上成绩'), g + ' 确认文案应统一');
    // 在按钮行里不应出现重置统计
    const ctrls = ctrlHtml(html);
    assert.ok(!/id="resetStatsBtn"/.test(ctrls), g + ' 重置统计不应放在对局操作行');
  }
});

test('静态：象棋 AI 模式按钮顺序/图标/文案与页面说明；xiangqi-ai.js 已接入并进 SW 缓存', () => {
  const html = HTML.xiangqi;
  const ctrls = html.slice(html.indexOf('class="xq-controls gt-controls"'));
  const order = [
    ['双人模式', 'icon-stat-visitors.png', 'data-mode="player"'],
    ['普通AI', 'icon-ui-robot.png', 'data-mode="normal"'],
    ['困难AI', 'icon-ui-flame.png', 'data-mode="hard"'],
    ['AI先手：关闭', 'icon-ui-play.png', 'id="aiFirstBtn"'],
    ['重新开始', 'icon-ui-refresh.png', 'id="restartBtn"'],
    ['悔棋', 'icon-ui-recycle.png', 'id="undoBtn"'],
    ['认输', 'icon-ui-flag.png', 'id="resignBtn"'],
    ['求和', 'icon-status-handshake.png', 'id="drawBtn"'],
  ];
  let last = -1;
  for (const [text, icon, marker] of order) {
    const pos = ctrls.indexOf(marker);
    assert.ok(pos > last, '按钮顺序错误：' + text + ' 应在上一项之后');
    last = pos;
    const btn = buttonsIn(ctrls).find((b) => b.includes(marker));
    assert.ok(btn, '找不到按钮 ' + text);
    assert.ok(hasIcon(btn, icon), text + ' 应使用 ' + icon);
    assert.ok(btnText(btn).includes(text), text + ' 按钮文案不正确：' + btnText(btn));
    assert.equal(iconCount(btn), 1, text + ' 只能有一个图标');
    assert.ok(/class="[^"]*\bgt-btn\b/.test(btn), text + ' 应使用 gt-btn');
    if (['双人模式', '普通AI', '困难AI', 'AI先手：关闭'].includes(text)) {
      assert.ok(/gt-btn--soft/.test(btn), text + ' 应使用 gt-btn--soft');
      assert.ok(/aria-pressed=/.test(btn), text + ' 应有选中态 aria-pressed');
    }
  }
  // AI 先手带 mmg-c-info；模式按钮带 data-mode（共享按钮样式据此分色）
  const aiFirst = buttonsIn(ctrls).find((b) => b.includes('id="aiFirstBtn"'));
  assert.ok(/\bmmg-c-info\b/.test(aiFirst), 'AI先手应带 mmg-c-info');
  for (const m of ['player', 'normal', 'hard']) assert.ok(ctrls.includes('data-mode="' + m + '"'), '模式按钮应带 data-mode=' + m);
  // 页面说明：模式标签/简介/规则/元信息写明 AI，删除旧“没有 AI/没有电脑对手”
  assert.ok(html.includes('<span class="gt-mode">本地双人 · AI · 联机</span>'), '模式标签应更新');
  assert.ok(html.includes('普通AI') && html.includes('困难AI') && html.includes('AI先手') && html.includes('AI 思考中'), '规则速览/完整规则应写明人机细节');
  assert.ok(html.includes('本地人机') && html.includes('人机对局'), '规则应说明本地人机与人机战绩');
  assert.ok(!html.includes('没有 AI') && !html.includes('没有电脑对手') && !html.includes('没有 AI/没有电脑对手'), '页面不应再写“没有 AI/没有电脑对手”');
  assert.ok(/<meta name="description"[^>]*普通AI\/困难AI/.test(html), 'meta description 应更新含 AI');
  assert.ok(/property="og:description"[^>]*普通AI\/困难AI/.test(html), 'og:description 应更新含 AI');
  assert.ok(/<meta name="twitter:description"[^>]*普通AI\/困难AI/.test(html), 'twitter:description 应更新含 AI');
  assert.ok(html.includes('<script src="xiangqi-ai.js?v=1"></script>'), '棋子页应加载 xiangqi-ai.js?v=1');
  assert.ok(html.indexOf('xiangqi-rules.js') < html.indexOf('xiangqi-ai.js?v=1'), 'xiangqi-ai.js 应在规则模块之后加载');
  assert.ok(html.includes('window.MMXiangqiDebug = Object.freeze'), '应有只读调试接口 MMXiangqiDebug.snapshot()');
  const sw = read('sw.js');
  assert.ok(sw.includes('/games/xiangqi-ai.js?v=1'), 'xiangqi-ai.js 必须纳入 SW 预缓存');
});

// ---------- 真实浏览器回归（Playwright-core + Firefox） ----------
const PW_CANDIDATES = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean);
function loadPlaywright() { for (const p of PW_CANDIDATES) { try { return require(p); } catch (e) {} } return null; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const PORT = Number(process.env.G15_PORT || 3188);
function startServer() {
  const srv = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); return res.end('bad url'); }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.normalize(path.join(ROOT, pathname));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('forbidden'); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(PORT, '127.0.0.1', () => resolve({ srv, base: 'http://127.0.0.1:' + PORT })); });
}
const ONLINE_STUB = (callOnRoom) => `window.MMOnline = {
  getSession: function(){ return null; },
  mount: function(opts){
    window.__mm = {
      enter: function(){ var room = {status:'waiting', you:{seat:0}, actions:[], state:null};
        opts.onEnterRoom && opts.onEnterRoom(room);
        if (${callOnRoom ? 'true' : 'false'}) opts.onRoom && opts.onRoom(room);
      },
      leave: function(){ opts.onLeaveRoom && opts.onLeaveRoom(); }
    };
    return { getSession: function(){ return null; }, refresh: function(){ return Promise.resolve(); } };
  }
};`;

let server = null, browser = null, pw = null;
async function baseUrl() {
  if (!server) { pw = loadPlaywright(); server = await startServer(); }
  return server.base;
}
async function newPage({ theme = 'dark', w = 1440, h = 900, stubOnline = false, callOnRoom = false, initScript = '', dialogs = () => true, requests = null } = {}) {
  const base = await baseUrl();
  if (!browser) browser = await pw.firefox.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: w, height: h }, locale: 'zh-CN' });
  const errors = [];
  if (theme === 'light') await context.addInitScript(() => { try { localStorage.setItem('theme', 'light'); } catch (e) {} });
  if (initScript) await context.addInitScript(initScript);
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (requests) requests.push(u);
    return (u.startsWith(base + '/') || u.startsWith('data:') || u.startsWith('blob:')) ? route.continue() : route.abort();
  });
  if (stubOnline) await context.route('**/js/online-client.js*', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: ONLINE_STUB(callOnRoom) }));
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', (d) => { if (dialogs(d.message())) d.accept().catch(() => {}); else d.dismiss().catch(() => {}); });
  return { context, page, errors, base };
}
async function openGame(g, opts = {}) {
  const env = await newPage(opts);
  await env.page.goto(env.base + '/games/' + g + '.html', { waitUntil: 'load', timeout: 45000 });
  await env.page.waitForTimeout(450);
  return env;
}
async function closeEnv(env) { try { await env.context.close(); } catch (e) {} }
test.after(async () => {
  if (browser) { try { await browser.close(); } catch (e) {} }
  if (server && server.srv) { await new Promise((r) => server.srv.close(r)); }
});

test('浏览器：五子棋/井字棋/国际象棋/围棋 悔棋（双人、AI 整轮、先手禁用、思考中取消、终局禁用、State 恢复）', { skip: !loadPlaywright(), timeout: 180000 }, async () => {
  // ---- 五子棋 ----
  {
    const env = await openGame('gomoku');
    const p = env.page;
    const cell = (i) => p.locator('#board .cell').nth(i);
    await cell(7 * 15 + 7).click(); await cell(7 * 15 + 8).click(); await p.waitForTimeout(80);
    assert.equal(await p.evaluate(() => ({ turn, n: board.flat().filter(Boolean).length, hist: gomokuHistory.length, dis: document.getElementById('undoBtn').disabled })).then((r) => r.n === 2 && r.turn === 1 && r.hist === 2 && !r.dis), true, '五子棋双人落两手后应可悔棋');
    await p.locator('#undoBtn').click(); await p.waitForTimeout(80);
    let r = await p.evaluate(() => ({ turn, n: board.flat().filter(Boolean).length, hist: gomokuHistory.length }));
    assert.equal(r.n, 1, '双人悔棋应只撤最近一手'); assert.equal(r.turn, 2, '双人悔棋后应轮到白方');
    await p.locator('button[onclick^="setMode"][onclick*="\'ai\'"]').click(); await p.waitForTimeout(400);
    await cell(7 * 15 + 7).click();
    await p.waitForFunction(() => turn === 1 && board.flat().filter(Boolean).length === 2, null, { timeout: 20000 });
    r = await p.evaluate(() => ({ hist: gomokuHistory.map((x) => x.byAI) }));
    assert.deepEqual(r.hist, [false, true], 'AI 模式应记录玩家与 AI 各一手');
    await p.locator('#undoBtn').click(); await p.waitForTimeout(80);
    r = await p.evaluate(() => ({ n: board.flat().filter(Boolean).length, hist: gomokuHistory.length, dis: document.getElementById('undoBtn').disabled }));
    assert.equal(r.n, 0, 'AI 模式悔棋应撤玩家+AI一整轮'); assert.equal(r.dis, true, '空历史应禁用悔棋');
    // AI 思考中取消（在 500ms 定时器触发前点悔棋）
    await cell(7 * 15 + 7).click(); await p.waitForTimeout(60);
    assert.equal(await p.evaluate(() => document.getElementById('undoBtn').disabled), false, 'AI 思考中悔棋应可点');
    await p.locator('#undoBtn').click(); await p.waitForTimeout(700);
    r = await p.evaluate(() => ({ n: board.flat().filter(Boolean).length, timer: aiTimer, hist: gomokuHistory.length }));
    assert.equal(r.n, 0, 'AI 思考中悔棋应取消 AI 定时器'); assert.equal(r.timer, null); assert.equal(r.hist, 0);
    await p.locator('button[onclick^="toggleAIFirst"]').click();
    await p.waitForFunction(() => turn === 1 && board.flat().filter(Boolean).length === 1, null, { timeout: 20000 });
    assert.equal(await p.evaluate(() => document.getElementById('undoBtn').disabled), true, 'AI 先手开场、玩家未走时悔棋应禁用');
    // 终局禁用：双人模式黑棋连五（黑 (7,3..7)，白 (8,3..6) 穿插）
    await p.evaluate(() => { setMode('player'); restart(); });
    await p.waitForTimeout(300);
    for (const [x, y] of [[7, 3], [8, 3], [7, 4], [8, 4], [7, 5], [8, 5], [7, 6], [8, 6], [7, 7]]) {
      await p.evaluate(([x, y]) => play(x, y, false), [x, y]);
    }
    await p.waitForTimeout(100);
    r = await p.evaluate(() => ({ end: gameEnd, dis: document.getElementById('undoBtn').disabled }));
    assert.equal(r.end, true, '五子棋连五应终局');
    assert.equal(r.dis, true, '五子棋终局后悔棋应禁用');
    assert.deepEqual(env.errors, [], '五子棋不应有报错：' + env.errors.join(' | '));
    await closeEnv(env);
  }

  // ---- 井字棋（消失版）：双人撤一手 / AI 整轮 / 先手 / 终局 ----
  {
    const env = await openGame('tictactoe'); const p = env.page;
    const cells = p.locator('.ttt-cell');
    await cells.nth(0).click(); await cells.nth(1).click(); await p.waitForTimeout(80);
    await p.locator('#undoBtn').click(); await p.waitForTimeout(80);
    let aria = await p.locator('.ttt-cell').nth(0).getAttribute('aria-label');
    assert.ok(aria.includes('X'), '井字棋双人悔棋应撤掉 O，留下 X：' + aria);
    await p.locator('.ttt-mode-btn[data-mode="normal"]').click(); await p.waitForTimeout(120);
    await cells.nth(4).click(); await p.waitForTimeout(500);
    let st = await p.locator('#status').textContent();
    assert.ok(/你/.test(st), '人机 AI 走完后应轮到玩家：' + st);
    await p.locator('#undoBtn').click(); await p.waitForTimeout(100);
    aria = await p.locator('.ttt-cell').nth(4).getAttribute('aria-label');
    assert.ok(!aria.includes('X') && !aria.includes('O'), 'AI 模式悔棋应撤掉玩家与 AI 整轮：' + aria);
    assert.equal(await p.locator('#undoBtn').isDisabled(), true, '空历史禁用');
    await p.locator('#aiFirstBtn').click(); await p.waitForTimeout(450);
    st = await p.locator('#status').textContent();
    assert.ok(/O|X/.test(st), 'AI 先手应已落子');
    assert.equal(await p.locator('#undoBtn').isDisabled(), true, 'AI 先手开场未轮到玩家时悔棋禁用');
    // 玩家走一步，AI 应手；然后悔棋回到 AI 先手开场
    await cells.nth(0).click(); await p.waitForTimeout(500);
    let opening = await p.evaluate(() => document.querySelectorAll('.ttt-cell svg').length);
    assert.ok(opening >= 2, '玩家+AI 落子后棋盘至少有 2 子');
    await p.locator('#undoBtn').click(); await p.waitForTimeout(120);
    let now = await p.evaluate(() => document.querySelectorAll('.ttt-cell svg').length);
    assert.equal(now, 1, 'AI 模式悔棋应回到 AI 先手开场（只留 AI 一子）：' + now);
    assert.equal(await p.locator('#undoBtn').isDisabled(), true);
    // 终局禁用：双人模式三连
    await p.locator('.ttt-mode-btn[data-mode="player"]').click(); await p.waitForTimeout(100);
    for (const i of [0, 3, 1, 4, 2]) await cells.nth(i).click();
    await p.waitForTimeout(100);
    assert.equal(await p.locator('#undoBtn').isDisabled(), true, '井字棋终局后悔棋应禁用');
    assert.deepEqual(env.errors, [], '井字棋不应有报错：' + env.errors.join(' | '));
    await closeEnv(env);
  }

  // ---- 国际象棋：双人撤一手 / AI 整轮 / 取消 Stockfish / 终局禁用 ----
  {
    const env = await openGame('chess'); const p = env.page;
    const cell = (x, y) => p.locator(`#board .cell[data-x="${x}"][data-y="${y}"]`);
    await cell(6, 4).click(); await cell(4, 4).click(); await p.waitForTimeout(380);
    await cell(1, 4).click(); await cell(3, 4).click(); await p.waitForTimeout(380);
    let r = await p.evaluate(() => ({ turn, n: board.flat().filter(Boolean).length, hist: chessHistory.length }));
    assert.equal(r.hist, 2); assert.equal(r.n, 32);
    await p.locator('#undoBtn').click(); await p.waitForTimeout(100);
    r = await p.evaluate(() => ({ turn, hist: chessHistory.length, e4: board[4][4], e2: board[6][4], e5: board[3][4], e7: board[1][4] }));
    assert.equal(r.turn, 'black', '双人悔棋应撤黑方最近一手，轮到黑方'); assert.equal(r.e4, '♙'); assert.equal(r.e2, ''); assert.equal(r.e5, ''); assert.equal(r.e7, '♟');
    // 新局 + AI 模式
    await p.locator('button[onclick="restart()"]').click(); await p.waitForTimeout(380);
    await p.locator('button[onclick^="setMode"][onclick*="normal"]').click(); await p.waitForTimeout(300);
    await cell(6, 3).click(); await cell(4, 3).click(); await p.waitForTimeout(380);
    await p.waitForFunction(() => chessHistory.length === 2 && !animating, null, { timeout: 20000 });
    r = await p.evaluate(() => ({ turn, hist: chessHistory.map((x) => x.byAI) }));
    assert.equal(r.turn, 'white'); assert.deepEqual(r.hist, [false, true]);
    await p.locator('#undoBtn').click(); await p.waitForTimeout(100);
    r = await p.evaluate(() => ({ turn, hist: chessHistory.length, d2: board[6][3], d4: board[4][3] }));
    assert.equal(r.turn, 'white'); assert.equal(r.hist, 0); assert.equal(r.d2, '♙'); assert.equal(r.d4, '');
    // Stockfish 搜索中取消并撤销：不残留旧 Worker/定时器，等待后不会落子
    await p.locator('button[onclick^="setMode"][onclick*="stockfish"]').click(); await p.waitForTimeout(250);
    await cell(7, 5).click(); await cell(5, 5).click(); await p.waitForTimeout(500); // f2-f4 或非法则不产生历史
    let hasMove = await p.evaluate(() => chessHistory.length > 0);
    if (hasMove) {
      await p.locator('#undoBtn').click(); await p.waitForTimeout(150);
      r = await p.evaluate(() => ({ stockfish: stockfish, timer: aiTimer, hist: chessHistory.length, turn }));
      assert.equal(r.stockfish, null, '悔棋应终止旧 Stockfish Worker'); assert.equal(r.timer, null, '悔棋应清除 AI 定时器');
      const h = r.hist;
      await p.waitForTimeout(1500);
      r = await p.evaluate(() => ({ hist: chessHistory.length, turn, animating }));
      assert.equal(r.hist, h, '取消的旧搜索不得在新状态落子'); assert.equal(r.animating, false);
    }
    // 终局禁用：愚人杀（双人）：f3 e5 g4 Qh4#
    await p.locator('button[onclick^="setMode"][onclick*="player"]').click(); await p.waitForTimeout(400);
    await p.locator('button[onclick="restart()"]').click(); await p.waitForTimeout(700);
    for (const [a, b, c, d] of [[6, 5, 5, 5], [1, 4, 3, 4], [6, 6, 4, 6], [0, 3, 4, 7]]) {
      await cell(a, b).click(); await p.waitForTimeout(80); await cell(c, d).click(); await p.waitForTimeout(500);
      await p.waitForFunction(() => !animating, null, { timeout: 3000 }).catch(() => {});
    }
    await p.waitForFunction(() => gameEnd === true, null, { timeout: 3000 }).catch(() => {});
    r = await p.evaluate(() => ({ end: gameEnd, dis: document.getElementById('undoBtn').disabled }));
    assert.equal(r.end, true, '愚人杀应终局'); assert.equal(r.dis, true, '国际象棋终局后悔棋应禁用');
    assert.deepEqual(env.errors, [], '国际象棋不应有报错：' + env.errors.join(' | '));
    await closeEnv(env);
  }

  // ---- 围棋：双人撤一手 / 停手按历史撤 / AI 整轮 / 先手 / 终局 ----
  {
    const env = await openGame('go/index'); const p = env.page;
    const cellAt = (r, c) => p.locator('.cell').nth(r * 19 + c);
    await p.locator('.gt-controls button[onclick^="startGame"]').first().click(); await p.waitForTimeout(400);
    await cellAt(9, 9).click(); await p.waitForTimeout(80); await cellAt(9, 10).click(); await p.waitForTimeout(80);
    let r = await p.evaluate(() => ({ turn, stones: boardData.flat().filter(Boolean).length, hist: goHistory.length }));
    assert.equal(r.stones, 2); assert.equal(r.hist, 2);
    await p.locator('#undoBtn').click(); await p.waitForTimeout(80);
    r = await p.evaluate(() => ({ turn, stones: boardData.flat().filter(Boolean).length, hist: goHistory.length }));
    assert.equal(r.stones, 1, '围棋双人悔棋应只撤最近一手'); assert.equal(r.turn, 'white'); assert.equal(r.hist, 1);
    await p.locator('button[onclick="endGame()"]').click(); await p.waitForTimeout(80);
    assert.equal(await p.evaluate(() => passCount), 1, '停手一次 passCount=1');
    await p.locator('#undoBtn').click(); await p.waitForTimeout(80);
    r = await p.evaluate(() => ({ passCount, turn, stones: boardData.flat().filter(Boolean).length, hist: goHistory.length }));
    assert.equal(r.passCount, 0, '停手也算一手，悔棋应恢复连续停手计数'); assert.equal(r.turn, 'white'); assert.equal(r.stones, 1);
    // AI 模式
    await p.locator('.gt-controls button[onclick^="startGame"][onclick*="普通AI"]').click(); await p.waitForTimeout(400);
    await cellAt(9, 9).click();
    await p.waitForFunction(() => turn === 'black' && boardData.flat().filter(Boolean).length === 2, null, { timeout: 20000 });
    r = await p.evaluate(() => ({ hist: goHistory.map((x) => x.byAI) }));
    assert.deepEqual(r.hist, [false, true], '围棋 AI 模式应记录玩家与 AI 落子');
    await p.locator('#undoBtn').click(); await p.waitForTimeout(100);
    r = await p.evaluate(() => ({ stones: boardData.flat().filter(Boolean).length, turn, hist: goHistory.length, dis: document.getElementById('undoBtn').disabled }));
    assert.equal(r.stones, 0); assert.equal(r.turn, 'black'); assert.equal(r.dis, true);
    // AI 思考中悔棋取消（普通AI 500ms 定时器）
    await cellAt(9, 9).click(); await p.waitForTimeout(80);
    await p.locator('#undoBtn').click(); await p.waitForTimeout(700);
    r = await p.evaluate(() => ({ stones: boardData.flat().filter(Boolean).length, aiThinking, timer: aiMoveTimer }));
    assert.equal(r.stones, 0, 'AI 思考中悔棋应取消 AI 定时器并撤手'); assert.equal(r.timer, null);
    // AI 先手
    await p.locator('button[onclick^="toggleAIFirst"]').click();
    await p.waitForFunction(() => turn === 'white' && boardData.flat().filter(Boolean).length === 1, null, { timeout: 20000 });
    assert.equal(await p.locator('#undoBtn').isDisabled(), true, '围棋 AI 先手开场未轮到玩家时悔棋禁用');
    await cellAt(0, 0).click(); await p.waitForFunction(() => turn === 'black' && boardData.flat().filter(Boolean).length === 2, null, { timeout: 20000 }); // AI 先手随机在中心 10 点之一，玩家改点角上保证空位
    await p.locator('#undoBtn').click(); await p.waitForTimeout(100);
    r = await p.evaluate(() => ({ stones: boardData.flat().filter(Boolean).length, turn, dis: document.getElementById('undoBtn').disabled }));
    assert.equal(r.stones, 1, '围棋 AI 模式悔棋应回到 AI 先手开场'); assert.equal(r.turn, 'white'); assert.equal(r.dis, true);
    // 终局：双人模式停手两次（桩掉旧版 /win 上报的 fetch，避免测试网络被中止后产生无关的 CORS 控制台报错）
    await p.evaluate(() => {
      try { window.reportScore = function () {}; } catch (e) {}
      try { window.fetch = function () { return Promise.resolve({ ok: true, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(''); } }); }; } catch (e) {}
    });
    await p.locator('.gt-controls button[onclick^="startGame"]:not([onclick*="AI"])').first().click(); await p.waitForTimeout(400);
    await p.locator('button[onclick="endGame()"]').click(); await p.waitForTimeout(60);
    await p.locator('button[onclick="endGame()"]').click(); await p.waitForTimeout(150);
    r = await p.evaluate(() => ({ over: gameOver, dis: document.getElementById('undoBtn').disabled }));
    assert.equal(r.over, true, '连续两次停手应终局'); assert.equal(r.dis, true, '围棋终局后悔棋应禁用');
    assert.deepEqual(env.errors, [], '围棋不应有报错：' + env.errors.join(' | '));
    await closeEnv(env);
  }
});

test('浏览器：象棋本地 AI（模式切换、AI 先手执红、思考锁棋盘、取消不残留、人机计战绩一次、重置清空）', { skip: !loadPlaywright(), timeout: 120000 }, async () => {
  const env = await openGame('xiangqi'); const p = env.page;
  const snap = () => p.evaluate(() => window.MMXiangqiDebug.snapshot());
  const cell = (label) => p.locator('.xq-point[aria-label^="' + label + '"]');
  // 普通AI：人类红先走，AI 合法应手；AI 着法必须符合当前局面的规则
  await p.locator('.xq-mode-btn[data-mode="normal"]').click(); await p.waitForTimeout(200);
  let s0 = await snap();
  assert.equal(s0.mode, 'normal'); assert.equal(s0.aiFirst, false); assert.equal(s0.humanColor, 'r'); assert.equal(s0.aiColor, 'b');
  const beforeState = R.createState({ board: s0.board.slice(), turn: s0.turn });
  await cell('第7行第1列').click(); await cell('第6行第1列').click();
  let s1 = await snap();
  assert.equal(s1.historyLength, 1); assert.equal(s1.turn, 'b');
  if (s1.status === 'playing') {
    assert.equal(s1.aiThinking, true, '人类走完轮到 AI 时应立即进入思考锁定');
    assert.equal(await p.locator('#board').getAttribute('aria-busy'), 'true', 'AI 思考中棋盘 aria-busy=true');
    const hm = s1.lastMove;
    const afterHuman = R.applyMove(beforeState, hm.from, hm.to);
    await p.waitForFunction(() => { const s = window.MMXiangqiDebug.snapshot(); return !s.aiThinking && (s.turn === s.humanColor || s.finished); }, null, { timeout: 20000 });
    const s2 = await snap();
    assert.equal(s2.aiThinking, false);
    if (s2.lastAI) {
      assert.ok(R.isLegalMove(afterHuman, s2.lastAI.from, s2.lastAI.to), 'AI 着法必须由规则接口判定合法：' + JSON.stringify(s2.lastAI));
      const afterAI = R.applyMove(afterHuman, s2.lastAI.from, s2.lastAI.to);
      assert.deepEqual(s2.board, afterAI.board, 'AI 走子后棋盘应与规则推演一致');
      assert.equal(s2.lastAI.depth >= 1, true);
    }
    assert.equal(s2.historyLength, 2, '玩家+AI 应各记一手');
    // 悔棋撤一整轮
    await p.locator('#undoBtn').click(); await p.waitForTimeout(80);
    const s3 = await snap();
    assert.equal(s3.historyLength, 0); assert.equal(s3.turn, 'r'); assert.deepEqual(s3.board, s0.board);
  }
  // AI 思考中悔棋取消：走完立刻悔；等待后也不得有旧回调落子
  await cell('第7行第3列').click(); await cell('第6行第3列').click();
  assert.equal((await snap()).aiThinking, true);
  await p.locator('#undoBtn').click(); await p.waitForTimeout(900);
  let s = await snap();
  assert.equal(s.aiThinking, false); assert.equal(s.historyLength, 0); assert.equal(s.turn, 'r'); assert.deepEqual(s.board, s0.board, '取消的 AI 搜索不得再落子');
  // 困难AI + 重新开始/切换模式 取消旧搜索，不残留
  await p.locator('.xq-mode-btn[data-mode="hard"]').click(); await p.waitForTimeout(200);
  await cell('第7行第1列').click(); await cell('第6行第1列').click();
  assert.equal((await snap()).aiThinking, true);
  await p.locator('#restartBtn').click(); await p.waitForTimeout(900);
  s = await snap();
  assert.equal(s.mode, 'hard'); assert.equal(s.aiThinking, false); assert.equal(s.historyLength, 0); assert.equal(s.turn, 'r');
  await cell('第7行第1列').click(); await cell('第6行第1列').click(); await p.waitForTimeout(60);
  await p.locator('.xq-mode-btn[data-mode="player"]').click(); await p.waitForTimeout(900);
  s = await snap();
  assert.equal(s.mode, 'player'); assert.equal(s.aiThinking, false); assert.equal(s.historyLength, 0); assert.equal(s.undoEnabled, false);
  // 普通AI + AI先手：AI 执红先走，玩家执黑；开场未走时悔棋禁用；玩家+AI 一轮后可悔回到开场
  await p.locator('.xq-mode-btn[data-mode="normal"]').click(); await p.waitForTimeout(200);
  await p.locator('#aiFirstBtn').click();
  await p.waitForFunction(() => { const s = window.MMXiangqiDebug.snapshot(); return !s.aiThinking && s.historyLength === 1 && s.turn === s.humanColor; }, null, { timeout: 20000 });
  s = await snap();
  assert.equal(s.aiFirst, true); assert.equal(s.aiColor, 'r'); assert.equal(s.humanColor, 'b'); assert.equal(s.turn, 'b');
  assert.equal(s.undoEnabled, false, 'AI 先手开场且玩家尚未落子时悔棋禁用');
  assert.ok(s.lastAI && s.lastAI.depth >= 1);
  const openingBoard = s.board.slice();
  await cell('第4行第1列').click(); await cell('第5行第1列').click();
  await p.waitForFunction(() => { const s = window.MMXiangqiDebug.snapshot(); return !s.aiThinking && s.historyLength === 3 && s.turn === s.humanColor; }, null, { timeout: 20000 });
  await p.locator('#undoBtn').click(); await p.waitForTimeout(100);
  s = await snap();
  assert.equal(s.historyLength, 1); assert.equal(s.turn, 'b'); assert.deepEqual(s.board, openingBoard, 'AI 先手模式悔棋应回到开场局面');
  assert.equal(s.undoEnabled, false);
  // 换算：AI 先手离线，普通AI；人机终局计入本机战绩一次（认输红方 → 黑胜）
  await p.locator('#aiFirstBtn').click(); await p.waitForTimeout(400);
  await p.evaluate(() => { try { localStorage.removeItem('xiangqi_stats_v1'); } catch (e) {} });
  await p.locator('#resignBtn').click(); await p.waitForSelector('#resignDialog[open]');
  await p.locator('#resignRedBtn').click(); await p.waitForTimeout(200);
  s = await snap();
  assert.equal(s.finished, true); assert.equal(s.result.winner, 'b'); assert.equal(s.result.reason, 'resign');
  assert.equal(s.stats.finished, 1, '人机终局应计入本机战绩一次'); assert.equal(s.stats.blackWins, 1); assert.equal(s.statsKeyPresent, true);
  // 终局禁用悔棋
  assert.equal(await p.locator('#undoBtn').isDisabled(), true, '象棋终局后悔棋应禁用');
  // 重置统计：清空本地战绩，不影响当前终局棋局与模式
  await p.locator('#resetStatsBtn').click(); await p.waitForTimeout(150);
  assert.equal(await p.locator('.mm-icon-alert-title').textContent(), '请确认');
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(200);
  s = await snap();
  assert.equal(s.stats.finished, 0); assert.equal(s.statsKeyPresent, false);
  assert.equal(s.finished, true, '重置统计不得回滚当前棋局'); assert.equal(s.mode, 'normal', '重置统计不得改模式');
  assert.equal(env.errors.length, 0, '象棋 AI 测试不应有报错：' + env.errors.join(' | '));
  await closeEnv(env);
});

test('浏览器：三个重置统计按钮（取消不清、确认清键刷新、保留当前棋局/设置/hints、无网络请求）', { skip: !loadPlaywright(), timeout: 120000 }, async () => {
  // ---------- 象棋：清 xiangqi_stats_v1，保留 xiangqi_hints_v1 / 当前棋局 / 历史 ----------
  {
    const accept = { v: false }; const reqs = [];
    const env = await openGame('xiangqi', {
      initScript: () => {
        localStorage.setItem('xiangqi_stats_v1', JSON.stringify({ finished: 3, redWins: 2, blackWins: 1, draws: 0, lastResult: { winner: 'r', reason: 'resign', at: 1 } }));
        localStorage.setItem('xiangqi_hints_v1', '0');
        localStorage.setItem('xq_unrelated_keep', 'keep');
      },
      dialogs: (msg) => { assert.match(msg, /确定清空本机战绩吗？只清当前浏览器记录，不影响当前对局和线上成绩/); return accept.v; },
      requests: reqs
    });
    const p = env.page;
    assert.equal(await p.locator('#hintState').textContent(), '关', 'hints 本地设置为关');
    // 当前棋局：走一步（双人模式）
    await p.locator('.xq-point[aria-label^="第7行第1列"]').click(); await p.locator('.xq-point[aria-label^="第6行第1列"]').click(); await p.waitForTimeout(100);
    let snap0 = await p.evaluate(() => window.MMXiangqiDebug.snapshot());
    assert.equal(snap0.historyLength, 1); assert.equal(snap0.hintsOn, false);
    const beforeReq = reqs.length;
    accept.v = false;
    await p.locator('#resetStatsBtn').click(); await p.waitForTimeout(150);
    await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(100);
    let r = await p.evaluate(() => ({ key: localStorage.getItem('xiangqi_stats_v1'), hints: localStorage.getItem('xiangqi_hints_v1'), keep: localStorage.getItem('xq_unrelated_keep'), ui: document.getElementById('statFinished').textContent }));
    assert.ok(r.key && r.key.includes('"finished":3'), '取消不应清统计键'); assert.equal(r.ui, '3'); assert.equal(r.hints, '0'); assert.equal(r.keep, 'keep');
    assert.deepEqual(dataRequestsSince(reqs, beforeReq), [], '取消重置不应发数据请求');
    accept.v = true;
    await p.locator('#resetStatsBtn').click(); await p.waitForTimeout(150);
    await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(200);
    r = await p.evaluate(() => ({ key: localStorage.getItem('xiangqi_stats_v1'), hints: localStorage.getItem('xiangqi_hints_v1'), keep: localStorage.getItem('xq_unrelated_keep'), ui: document.getElementById('statFinished').textContent, last: document.getElementById('lastResult').textContent, note: document.getElementById('moveMessage').textContent, snap: window.MMXiangqiDebug.snapshot() }));
    assert.equal(r.key, null, '确认后应清掉 xiangqi_stats_v1');
    assert.equal(r.hints, '0', 'hints 设置不能被重置统计清掉');
    assert.equal(r.keep, 'keep', '其它本地键不能被清');
    assert.equal(r.ui, '0'); assert.match(r.last, /暂无/); assert.match(r.note, /本机战绩已清空/);
    assert.equal(r.snap.stats.finished, 0); assert.equal(r.snap.stats.lastResult, null);
    assert.equal(r.snap.mode, 'player'); assert.equal(r.snap.hintsOn, false);
    assert.equal(r.snap.historyLength, 1, '当前棋局历史不能被动'); assert.equal(r.snap.board[54], '', '当前棋盘不能被动（红兵已从 54 走到 45）'); assert.equal(r.snap.board[45], 'rP');
    assert.deepEqual(dataRequestsSince(reqs, beforeReq), [], '确认重置统计不应发任何数据请求');
    assert.equal(env.errors.length, 0, env.errors.join(' | '));
    await closeEnv(env);
  }
  // ---------- 军棋：清 junqi_stats_v1，保留当前棋盘/模式/其它键 ----------
  {
    const accept = { v: false }; const reqs = [];
    const env = await openGame('junqi', {
      initScript: () => { localStorage.setItem('junqi_stats_v1', JSON.stringify({ version: 1, games: 5 })); localStorage.setItem('jq_unrelated_keep', 'keep'); },
      dialogs: (msg) => { assert.match(msg, /确定清空本机战绩吗？/); return accept.v; },
      requests: reqs
    });
    const p = env.page;
    const before = await p.evaluate(() => ({ board: document.getElementById('jq-board').innerHTML, pressed: [...document.querySelectorAll('.jq-mode-btn')].map((b) => b.getAttribute('aria-pressed')), stats: document.getElementById('jqStatGames').textContent }));
    assert.equal(before.stats, '5');
    const beforeReq = reqs.length;
    accept.v = false; await p.locator('#resetStatsBtn').click(); await p.waitForTimeout(150);
    await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(100);
    let r = await p.evaluate(() => ({ key: localStorage.getItem('junqi_stats_v1'), ui: document.getElementById('jqStatGames').textContent, ctrl: document.getElementById('resetStatsBtn').disabled }));
    assert.ok(r.key && r.key.includes('"games":5'), '取消不应清统计键'); assert.equal(r.ui, '5'); assert.equal(r.ctrl, false, '本地重置统计应可用');
    accept.v = true; await p.locator('#resetStatsBtn').click(); await p.waitForTimeout(150);
    await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(200);
    r = await p.evaluate(() => ({
      key: localStorage.getItem('junqi_stats_v1'), keep: localStorage.getItem('jq_unrelated_keep'),
      ui: document.getElementById('jqStatGames').textContent, txt: document.getElementById('jq-stats').textContent,
      live: document.getElementById('jq-live').textContent, board: document.getElementById('jq-board').innerHTML,
      pressed: [...document.querySelectorAll('.jq-mode-btn')].map((b) => b.getAttribute('aria-pressed'))
    }));
    assert.equal(r.key, null, '确认后应清掉 junqi_stats_v1'); assert.equal(r.keep, 'keep');
    assert.equal(r.ui, '0'); assert.match(r.txt, /本机已完成 0 局/); assert.match(r.live, /本机战绩已清空/);
    assert.equal(r.board, before.board, '重置统计不得重绘/改动当前棋盘');
    assert.deepEqual(r.pressed, before.pressed, '重置统计不得改模式');
    assert.deepEqual(dataRequestsSince(reqs, beforeReq), [], '军棋重置统计不应发数据请求');
    assert.equal(env.errors.length, 0, env.errors.join(' | '));
    await closeEnv(env);
  }
  // ---------- 大富翁：清 monopoly_records_v1，保留 monopoly_settings_v1 / 当前对局 ----------
  {
    const accept = { v: false }; const reqs = [];
    const env = await openGame('monopoly', {
      initScript: () => {
        localStorage.setItem('monopoly_records_v1', JSON.stringify([{ winner: '甲', players: 4, when: '12月30日 20:00' }, { winner: '乙', players: 3, when: '12月30日 19:00' }]));
        localStorage.setItem('monopoly_settings_v1', JSON.stringify({ count: 4, names: ['A', 'B', 'C', 'D'] }));
        localStorage.setItem('mp_unrelated_keep', 'keep');
      },
      dialogs: (msg) => { assert.match(msg, /确定清空本机战绩吗？/); return accept.v; },
      requests: reqs
    });
    const p = env.page;
    const before = await p.evaluate(() => ({
      board: document.getElementById('mpBoard').innerHTML, ui: document.getElementById('mpStatGames').textContent,
      last: document.getElementById('localRecordLine').textContent, settings: localStorage.getItem('monopoly_settings_v1'),
      recs: localStorage.getItem('monopoly_records_v1')
    }));
    assert.equal(before.ui, '2'); assert.ok(before.last.includes('甲'));
    const beforeReq = reqs.length;
    accept.v = false; await p.locator('#resetStatsBtn').click(); await p.waitForTimeout(150);
    await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(100);
    let r = await p.evaluate(() => ({ recs: localStorage.getItem('monopoly_records_v1'), ui: document.getElementById('mpStatGames').textContent }));
    assert.ok(r.recs && r.recs.includes('甲'), '取消不应清记录'); assert.equal(r.ui, '2');
    accept.v = true; await p.locator('#resetStatsBtn').click(); await p.waitForTimeout(150);
    await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(200);
    r = await p.evaluate(() => ({
      recs: localStorage.getItem('monopoly_records_v1'), settings: localStorage.getItem('monopoly_settings_v1'), keep: localStorage.getItem('mp_unrelated_keep'),
      ui: document.getElementById('mpStatGames').textContent, last: document.getElementById('localRecordLine').textContent,
      rules: document.getElementById('rulesRecords').textContent, live: document.getElementById('liveRegion').textContent,
      board: document.getElementById('mpBoard').innerHTML
    }));
    assert.equal(r.recs, null, '确认后应清掉 monopoly_records_v1');
    assert.equal(r.settings, before.settings, '玩家设置不能被动'); assert.equal(r.keep, 'keep');
    assert.equal(r.ui, '0'); assert.match(r.last, /本机战绩：暂无/); assert.match(r.rules, /还没有完成的对局记录/);
    assert.match(r.live, /本机战绩已清空/);
    assert.equal(r.board, before.board, '重置统计不得重绘/改动当前对局');
    assert.deepEqual(dataRequestsSince(reqs, beforeReq), [], '大富翁重置统计不应发数据请求');
    assert.equal(env.errors.length, 0, env.errors.join(' | '));
    await closeEnv(env);
  }
});

test('浏览器：联机中本地悔棋/AI 模式/重置统计禁用，离开联机恢复本地状态', { skip: !loadPlaywright(), timeout: 150000 }, async () => {
  const online = async (g, check) => {
    const env = await openGame(g, { stubOnline: true, callOnRoom: g === 'monopoly' });
    const p = env.page;
    await p.evaluate(() => window.__mm.enter()); await p.waitForTimeout(250);
    await check(p, true);
    await p.evaluate(() => window.__mm.leave()); await p.waitForTimeout(250);
    await check(p, false);
    assert.equal(env.errors.length, 0, g + ' 联机桩不应有页面错误：' + env.errors.join(' | '));
    await closeEnv(env);
  };
  // 象棋：先走一手（本地历史），联机禁用，离开恢复
  {
    const env = await openGame('xiangqi', { stubOnline: true });
    const p = env.page;
    await p.locator('.xq-point[aria-label^="第7行第1列"]').click(); await p.locator('.xq-point[aria-label^="第6行第1列"]').click(); await p.waitForTimeout(100);
    assert.equal(await p.evaluate(() => window.MMXiangqiDebug.snapshot().historyLength), 1);
    await p.evaluate(() => window.__mm.enter()); await p.waitForTimeout(250);
    let r = await p.evaluate(() => ({
      online: window.MMXiangqiDebug.snapshot().onlineActive,
      undo: document.getElementById('undoBtn').disabled, reset: document.getElementById('resetStatsBtn').disabled, aiFirst: document.getElementById('aiFirstBtn').disabled,
      modes: [...document.querySelectorAll('.xq-mode-btn')].map((b) => b.disabled), restart: document.getElementById('restartBtn').disabled
    }));
    assert.equal(r.online, true); assert.equal(r.undo, true); assert.equal(r.reset, true); assert.equal(r.aiFirst, true); assert.equal(r.restart, true);
    assert.ok(r.modes.every(Boolean), '联机时象棋模式按钮应全部禁用');
    await p.evaluate(() => window.__mm.leave()); await p.waitForTimeout(250);
    r = await p.evaluate(() => ({
      online: window.MMXiangqiDebug.snapshot().onlineActive, hist: window.MMXiangqiDebug.snapshot().historyLength,
      undo: document.getElementById('undoBtn').disabled, reset: document.getElementById('resetStatsBtn').disabled, aiFirst: document.getElementById('aiFirstBtn').disabled,
      modes: [...document.querySelectorAll('.xq-mode-btn')].map((b) => b.disabled)
    }));
    assert.equal(r.online, false); assert.equal(r.hist, 1, '离开联机应恢复本地棋局历史'); assert.equal(r.undo, false, '恢复本地后本地悔棋应重新可用');
    assert.equal(r.reset, false); assert.equal(r.aiFirst, true, '双人模式下 AI先手 仍应禁用'); assert.ok(r.modes.every((x) => !x));
    assert.equal(env.errors.length, 0, env.errors.join(' | '));
    await env.context.close();
  }
  // 五子棋 / 井字棋 / 国际象棋 / 围棋
  for (const g of ['gomoku', 'tictactoe', 'chess', 'go/index']) {
    await online(g, async (p, inOnline) => {
      const r = await p.evaluate((g) => {
        const dis = (sel) => { const arr = Array.from(document.querySelectorAll(sel)); return { n: arr.length, all: arr.length > 0 && arr.every((b) => b.disabled) }; };
        const out = { undo: document.getElementById('undoBtn').disabled, mode: dis('.ttt-mode-btn, .gt-controls button[onclick^="setMode"], .gt-controls button[onclick^="startGame("], .gt-controls button[onclick^="startGame()"]'), aiFirst: dis('#aiFirstBtn, button[onclick^="toggleAIFirst"]') };
        if (g === 'tictactoe') out.reset = document.getElementById('resetStatsBtn').disabled;
        if (g === 'gomoku') out.reset = document.querySelector('.gt-info-card button[onclick^="resetStats"]').disabled;
        if (g === 'gomoku' || g === 'chess' || g === 'go/index') {
          const r = Array.from(document.querySelectorAll('.gt-info-card button')).find((b) => (b.textContent || '').includes('重置统计'));
          out.reset = r ? r.disabled : null;
        }
        return out;
      }, g);
      if (inOnline) {
        assert.equal(r.undo, true, g + ' 联机时悔棋应禁用');
        assert.equal(r.reset, true, g + ' 联机时重置统计应禁用');
        assert.equal(r.mode.all, true, g + ' 联机时模式按钮应禁用');
        assert.equal(r.aiFirst.all, true, g + ' 联机时 AI先手 应禁用');
      } else {
        assert.equal(r.reset, false, g + ' 离开联机后重置统计应恢复');
        assert.equal(r.mode.all, false, g + ' 离开联机后模式按钮应恢复');
        assert.equal(r.undo, true, g + ' 无历史时悔棋仍应禁用');
      }
    });
  }
  // 军棋
  await online('junqi', async (p, inOnline) => {
    const r = await p.evaluate(() => ({ reset: document.getElementById('resetStatsBtn').disabled, modes: [...document.querySelectorAll('.jq-mode-btn')].map((b) => b.disabled), undo: document.getElementById('jq-undo').disabled }));
    if (inOnline) { assert.equal(r.reset, true); assert.equal(r.undo, true); assert.ok(r.modes.every(Boolean)); }
    else { assert.equal(r.reset, false); assert.ok(r.modes.every((x) => !x)); }
  });
  // 大富翁
  await online('monopoly', async (p, inOnline) => {
    const r = await p.evaluate(() => ({ reset: document.getElementById('resetStatsBtn').disabled, newGame: document.getElementById('newGameBtn').disabled }));
    if (inOnline) { assert.equal(r.reset, true, '大富翁联机时重置统计应禁用'); assert.equal(r.newGame, true); }
    else { assert.equal(r.reset, false, '大富翁离开联机后重置统计应恢复'); }
  });
});

// 本用例串行打开 7 页 × 2 视口 × 2 主题共 28 个浏览器上下文；低配 Windows 上实测可能超过 4 分钟，
// 超时放宽到 8 分钟（断言与覆盖范围不变）。
test('浏览器：七页 390/1440 亮/暗外观统一（按钮高度/图标/顺序、无横向溢出、0 报错、截图）', { skip: !loadPlaywright(), timeout: 480000 }, async () => {
  const gameKey = { 'go/index': 'go' };
  for (const g of ['gomoku', 'tictactoe', 'chess', 'xiangqi', 'go/index', 'monopoly', 'junqi']) {
    for (const w of [390, 1440]) {
      for (const theme of ['light', 'dark']) {
        const env = await openGame(g, { theme, w, h: w === 390 ? 844 : 900 });
        const p = env.page;
        const r = await p.evaluate(() => {
          const visible = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
          const btns = Array.from(document.querySelectorAll('.gt-controls button, .gt-info-card button')).filter(visible);
          const bad = [];
          for (const b of btns) {
            const iconN = Array.from(b.querySelectorAll('img, svg')).filter(visible).length;
            if (iconN > 1) bad.push((b.textContent || '').trim().slice(0, 12) + ' 图标数=' + iconN);
            const cls = b.className || '';
            if (/\b(?:gt-btn|mm-btn|jq-mode-btn|qk-mode-btn|ttt-mode-btn|gk-mode-btn|ap-chip|mp-count-btn)\b/.test(cls) || b.closest('.gt-controls')) {
              const h = b.getBoundingClientRect().height;
              if (h < 43.5) bad.push((b.textContent || '').trim().slice(0, 12) + ' 高度=' + h.toFixed(1));
            }
          }
          return {
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            bad, nBtns: btns.length,
            controls: Array.from(document.querySelectorAll('.gt-controls button')).filter(visible).map((b) => (b.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 18)),
            undoIcon: (() => { const b = document.getElementById('undoBtn'); return b ? Array.from(b.querySelectorAll('img')).map((i) => i.getAttribute('src').split('/').pop()) : null; })(),
            resetIcon: (() => { const b = document.getElementById('resetStatsBtn') || Array.from(document.querySelectorAll('.gt-info-card button')).find((x) => (x.textContent || '').trim() === '重置统计'); return b ? Array.from(b.querySelectorAll('img')).map((i) => i.getAttribute('src').split('/').pop()) : null; })()
          };
        });
        const tag = g + ' ' + w + ' ' + theme;
        assert.ok(r.overflow <= 1, tag + ' 横向溢出 ' + r.overflow + 'px');
        assert.deepEqual(r.bad, [], tag + ' 按钮问题：' + r.bad.join('; '));
        assert.ok(r.nBtns > 0, tag + ' 应有可见按钮');
        if (UNDO_GAMES.includes(g)) {
          assert.deepEqual(r.undoIcon, ['icon-ui-recycle.png'], tag + ' 悔棋图标');
          assert.deepEqual(r.resetIcon, ['icon-ui-broom.png'], tag + ' 重置统计图标');
          const ri = r.controls.indexOf('重新开始'), ui = r.controls.indexOf('悔棋');
          assert.ok(ri >= 0 && ui === ri + 1, tag + ' 悔棋应紧跟重新开始：' + JSON.stringify(r.controls));
        }
        if (g === 'xiangqi') {
          const want = ['双人模式', '普通AI', '困难AI', 'AI先手：关闭', '重新开始', '悔棋', '认输', '求和', '提示：开', '音效'];
          assert.deepEqual(r.controls, want, tag + ' 象棋控件顺序：' + JSON.stringify(r.controls));
          assert.deepEqual(r.resetIcon, ['icon-ui-broom.png'], tag + ' 重置统计图标');
        }
        if (g === 'monopoly' || g === 'junqi') {
          assert.deepEqual(r.resetIcon, ['icon-ui-broom.png'], tag + ' 重置统计图标');
        }
        assert.equal(env.errors.length, 0, tag + ' 不应有 console/pageerror：' + env.errors.join(' | '));
        if (EVIDENCE_DIR) {
          await p.screenshot({ path: path.join(EVIDENCE_DIR, `${gameKey[g] || g}-${w}-${theme}.png`), fullPage: false });
        }
        await closeEnv(env);
      }
    }
  }
});
