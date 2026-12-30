/*
 * games/test/template-board.test.cjs
 * 2026-12-29 第十一轮模板B：4 款棋类页（五子棋/井字棋/国际象棋/围棋）统一到中国象棋标准模板（gt-*）。
 * 覆盖：
 *  1) 静态：加载 /games/game-template.css?v=1 与 /games/game-template.js?v=1；body.gt-page + data-game-id；
 *     gt-shell → gt-topline → gt-hero → gt-play → gt-info → gt-tagline；唯一 h1/.gt-title/.gt-back；无旧 .back-home；
 *     .gt-actions 内保留规则按钮并仍是 online-client 的挂载容器（.gk-controls/.ttt-controls/.chess-controls/.mode-buttons）；
 *     本机战绩 4 个 .gt-stat 真实统计块；规则速览 + 查看完整规则按钮 + 原完整规则 details；原 DOM id 与关键函数保留；
 *  2) 真实浏览器（Playwright firefox，缺模块/浏览器自动 skip）：390/1440 × 亮/暗 0 console/pageerror、
 *     无横向溢出、1 返回、联机入口 1、规则开合、主要玩法（五子棋落子/AI、井字棋落子、国象走子/切模式保留棋盘、围棋落子/停手/认输）。
 * 运行：node --test-isolation=none --test games/test/template-board.test.cjs
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const url = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PAGES = [
  { key: 'gomoku', file: 'games/gomoku.html', id: 'gomoku', rules: 'gomoku-rules', mount: '.gk-controls' },
  { key: 'tictactoe', file: 'games/tictactoe.html', id: 'tictactoe', rules: 'ttt-rules', mount: '.ttt-controls' },
  { key: 'chess', file: 'games/chess.html', id: 'chess', rules: 'chess-rules', mount: '.chess-controls' },
  { key: 'go', file: 'games/go/index.html', id: 'go', rules: 'go-rules', mount: '.mode-buttons' },
];
const ORIGINAL_IDS = {
  gomoku: ['board', 'board-header', 'board-rows', 'board-wrapper', 'coordForm', 'coordInput', 'gomoku-help', 'gomoku-main', 'gomoku-online-help', 'gomokuCoordMsg', 'info', 'mode', 'stats'],
  tictactoe: ['aiFirstBtn', 'board', 'gameMain', 'hint', 'resetStatsBtn', 'restartBtn', 'stats', 'status', 'ttt-board-title', 'ttt-rules-title', 'ttt-stats-title', 'ttt-tips-title', 'winLine', 'winLineStroke'],
  chess: ['board', 'chess-board-title', 'chess-help', 'chess-main', 'chess-online-help', 'chess-rules', 'chessCoordForm', 'chessCoordInput', 'chessCoordMsg', 'info', 'stats'],
  go: ['go-board', 'go-board-help', 'go-main', 'go-online-help', 'go-rules', 'goCoordForm', 'goCoordInput', 'goCoordMsg', 'goResignBtn', 'stats', 'status'],
};
const OLD_SHELL = ['.gk-hero', '.gk-header', '.gk-footer', '.gk-scoreboard', '.gk-status-card', '.chess-hero-head', '.go-header', '.go-footer', '.ttt-hero', '.ttt-layout', '.ttt-side', '.ch-score-panel', '.go-score-panel'];
const stripCode = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, '');

test('4 页加载统一模板 CSS/JS，body.gt-page + data-game-id 与唯一 h1/标题/返回', () => {
  for (const p of PAGES) {
    const html = read(p.file);
    assert.match(html, /\/games\/game-template\.css\?v=3/, `${p.key} 缺少 /games/game-template.css?v=1`);
    assert.match(html, /\/games\/game-template\.js\?v=1/, `${p.key} 缺少 /games/game-template.js?v=1`);
    assert.match(html, new RegExp(`<body[^>]*class="[^"]*\\bgt-page\\b[^"]*"[^>]*data-game-id="${p.id}"`), `${p.key} body 应有 gt-page + data-game-id`);
    const body = stripCode(html);
    assert.equal((body.match(/<h1[\s>]/g) || []).length, 1, `${p.key} 应恰好一个 h1`);
    assert.equal((body.match(/class="[^"]*\bgt-title\b/g) || []).length, 1, `${p.key} 应恰好一个 .gt-title`);
    assert.equal((body.match(/class="[^"]*\bgt-back\b/g) || []).length, 1, `${p.key} 应恰好一个 .gt-back`);
    for (const cls of OLD_SHELL) {
      assert.ok(!new RegExp(`class="[^"]*\\b${cls.slice(1)}\\b`).test(body), `${p.key} 不应残留旧外层 ${cls}`);
    }
    assert.ok(!/class="back-home"/.test(body), `${p.key} 不应残留旧 .back-home 返回小游戏链接`);
    // 第十一轮标准模板：页面只保留唯一「返回游戏大厅」(.gt-back)；不再保留第二个返回入口 .mm-back-home/.back-home
    assert.ok(!/class="[^"]*\bmm-back-home\b/.test(body), `${p.key} 不应再有第二个返回入口 .mm-back-home`);
    assert.ok(!/class="[^"]*\bback-home\b/.test(body), `${p.key} 不应再有旧 .back-home`);
  }
});

test('4 页模板骨架顺序：gt-shell → gt-topline → gt-hero → gt-play → gt-info → gt-tagline', () => {
  for (const p of PAGES) {
    const html = read(p.file);
    const idx = ['gt-shell', 'gt-topline', 'gt-hero', 'gt-play', 'gt-info', 'gt-tagline'].map(c => html.indexOf(`class="${c}`));
    const alt = [0, 1, 2, 3, 4, 5].map(i => {
      const cls = ['gt-shell', 'gt-topline', 'gt-hero', 'gt-play', 'gt-info', 'gt-tagline'][i];
      return html.search(new RegExp(`class="[^"]*\\b${cls}\\b`));
    });
    for (let i = 0; i < alt.length; i++) assert.ok(alt[i] >= 0, `${p.key} 缺少 .${['gt-shell', 'gt-topline', 'gt-hero', 'gt-play', 'gt-info', 'gt-tagline'][i]}`);
    for (let i = 1; i < alt.length; i++) assert.ok(alt[i] > alt[i - 1], `${p.key} 模板骨架顺序错误：${i}`);
  }
});

test('4 页 .gt-actions 保留规则按钮与原联机挂载容器，online 挂载调用未改', () => {
  for (const p of PAGES) {
    const html = read(p.file);
    const block = /<div class="[^"]*\bgt-actions\b[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/header>/.exec(html);
    assert.ok(block, `${p.key} 应有 .gt-actions 在 hero 内`);
    assert.match(block[0], /data-open-rules/, `${p.key} .gt-actions 应有规则按钮`);
    assert.match(block[0], new RegExp(`\\b${p.mount.slice(1)}\\b`), `${p.key} .gt-actions 应保留原联机容器 ${p.mount}`);
    assert.ok(html.includes(`buttonContainer: document.querySelector("${p.mount}")`), `${p.key} online 挂载选择器应保持 ${p.mount}`);
    // 规则完整内容 details 与规则速览按钮
    assert.equal((html.match(/data-open-rules/g) || []).length >= 2, true, `${p.key} 应有页首规则 + 查看完整规则按钮`);
    assert.match(html, new RegExp(`<details[^>]*id="${p.rules}"[^>]*>`), `${p.key} 应保留完整规则 details #${p.rules}`);
    assert.ok(/<ul class="gt-rules-list">/.test(html), `${p.key} 应有 .gt-rules-list 规则速览`);
    const liCount = (/<ul class="gt-rules-list">([\s\S]*?)<\/ul>/.exec(html) || ['', ''])[1].split('<li>').length - 1;
    assert.ok(liCount >= 4 && liCount <= 6, `${p.key} 规则速览应 4–6 条，实际 ${liCount}`);
  }
});

test('4 页本机战绩为 4 个 .gt-stat 真实统计块，保留原 stats/reset 逻辑', () => {
  for (const p of PAGES) {
    const html = read(p.file);
    const info = /<div class="gt-info">([\s\S]*?)<p class="gt-tagline">/.exec(html);
    assert.ok(info, `${p.key} 应有 .gt-info 区域`);
    const cards = info[1].match(/class="gt-info-card"/g) || [];
    assert.equal(cards.length, 2, `${p.key} .gt-info 应两张卡（本机战绩 + 规则速览）`);
    const statWrap = /<div class="gt-stat-grid" id="stats">([\s\S]*?)<\/div>\s*(?=<p class="gt-note"|<button)/.exec(info[1]);
    assert.ok(statWrap, `${p.key} 应有 #stats 的 .gt-stat-grid`);
    const stats = statWrap[1].match(/<div class="gt-stat">/g) || [];
    assert.equal(stats.length, 4, `${p.key} 本机战绩应有 4 个 .gt-stat`);
    assert.equal((statWrap[1].match(/gt-stat__num/g) || []).length, 4, `${p.key} 4 个统计值`);
    assert.equal((statWrap[1].match(/gt-stat__label/g) || []).length, 4, `${p.key} 4 个统计标签`);
    assert.match(info[1], /id="stats"/);
    // 脚本仍向 #stats 输出 gt-stat 真实数据
    const js = html.slice(html.indexOf('function updateStatsDisplay'));
    assert.match(js.slice(0, 1400), /gt-stat__num/, `${p.key} updateStatsDisplay 应输出 .gt-stat 块`);
    assert.match(js.slice(0, 1400), /getElementById\(['"]stats['"]\)|statsEl\.innerHTML/, `${p.key} 应继续写入原 #stats`);
    assert.match(info[1], /resetStats|resetStatsBtn/, `${p.key} 应保留重置统计按钮`);
  }
});

test('4 页保留全部原 DOM id 与主要玩法/AI/联机/上报脚本函数', () => {
  for (const p of PAGES) {
    const html = read(p.file);
    const body = stripCode(html);
    for (const id of ORIGINAL_IDS[p.key]) {
      assert.ok(body.includes(`id="${id}"`), `${p.key} 丢失原 id="${id}"`);
    }
    assert.match(html, /reportScore\(/, `${p.key} 应保留上报调用`);
    assert.match(html, /MMOnline\.mount\(/, `${p.key} 应保留联机挂载`);
    assert.match(html, /data-game-sfx-toggle/, `${p.key} 应保留音效开关`);
    assert.match(html, /game-layout\.css\?v=\d+/, `${p.key} 应保留 game-layout.css`);
    assert.match(html, /game-ui\.js\?v=\d+/, `${p.key} 应保留 game-ui.js`);
  }
  assert.match(read('games/gomoku.html'), /function proAIMove|proAI\.js/, '五子棋应保留职业 AI 依赖');
  assert.match(read('games/tictactoe.html'), /function aiSide\(\)|TicTacToeRules/, '井字棋应保留规则模块与 AI');
  assert.match(read('games/chess.html'), /STOCKFISH_WATCHDOG_MS\s*=\s*15000/, '国象应保留 Stockfish 看门狗');
  assert.match(read('games/go/index.html'), /function resignGame\(\)/, '围棋应保留本地认输');
  assert.match(read('games/go/index.html'), /function endGame\(\)/, '围棋应保留停手结算');
});

/* ---------------- 真实浏览器回归（缺 playwright / 浏览器自动 skip） ---------------- */
function loadPlaywright() {
  const cands = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core', 'playwright-core'].filter(Boolean);
  for (const c of cands) {
    try { return require(c); } catch (e) {}
  }
  return null;
}
const PW = loadPlaywright();
const PW_SKIP = PW ? false : 'playwright-core 不可用（缺 /root/pwtest/node_modules/playwright-core），跳过真实浏览器回归';

test('真实浏览器：4 页 × 390/1440 × 亮/暗 模板骨架/联机入口/无溢出/0 报错', { skip: PW_SKIP }, async () => {
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(url.parse(req.url).pathname); } catch (e) { res.writeHead(400); return res.end(); }
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (e, buf) => {
      if (e) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  let port = 3182;
  await new Promise((resolve, reject) => {
    server.once('error', () => {
      const s2 = http.createServer(server.listeners('request')[0]);
      s2.listen(0, '127.0.0.1', () => { port = s2.address().port; server.close(); server.listen = s2.listen.bind(s2); s2.close(() => resolve()); });
    });
    server.listen(port, '127.0.0.1', resolve);
  });
  const BASE = 'http://127.0.0.1:' + port;
  let browser;
  const launch = PW.firefox || PW.chromium;
  try {
    browser = await launch.launch({ headless: true });
  } catch (e) {
    server.close();
    return; // 浏览器不可用：按 skip 处理（环境问题，不判失败）
  }
  const noise = (t) => /visit-log|Failed to load resource|net::ERR|identitytoolkit|firebase|gstatic|CORS|ERR_FAILED|favicon|maomaowang\.top|api\/|recaptcha/i.test(t || '');
  const PATH = { gomoku: '/games/gomoku.html', tictactoe: '/games/tictactoe.html', chess: '/games/chess.html', go: '/games/go/index.html' };
  try {
    for (const p of PAGES) {
      for (const [w, hg] of [[390, 844], [1440, 900]]) {
        for (const theme of ['light', 'dark']) {
          const ctx = await browser.newContext({ viewport: { width: w, height: hg } });
          await ctx.addInitScript(t => { try { localStorage.setItem('theme', t); } catch (e) {} }, theme);
          await ctx.route('**/*', r => r.request().url().startsWith(BASE) ? r.continue() : r.abort());
          const page = await ctx.newPage();
          const errs = [], perrs = [];
          page.on('pageerror', e => perrs.push(String(e.message || e)));
          page.on('console', m => { if (m.type() === 'error' && !noise(m.text())) errs.push(m.text()); });
          page.on('dialog', d => d.accept().catch(() => {}));
          await page.goto(BASE + PATH[p.key], { waitUntil: 'load', timeout: 45000 });
          await page.waitForTimeout(600);
          const s = await page.evaluate(() => {
            const qa = s => [...document.querySelectorAll(s)];
            const vis = e => { if (!e) return false; const r = e.getBoundingClientRect(), st = getComputedStyle(e); return r.width > 1 && r.height > 1 && st.display !== 'none' && st.visibility !== 'hidden' && !e.hidden; };
            return {
              h1: qa('h1').length, gtTitle: qa('.gt-title').length, gtBack: qa('.gt-back').filter(vis).length,
              oldBack: qa('.back-home').length, online: qa('.mm-online-entry').filter(vis).length,
              onlineInActions: qa('.gt-actions .mm-online-entry').length,
              overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              shell: !!document.querySelector('.gt-shell .gt-topline') && !!document.querySelector('.gt-shell .gt-hero') && !!document.querySelector('.gt-shell .gt-play') && !!document.querySelector('.gt-shell .gt-info') && !!document.querySelector('.gt-shell .gt-tagline'),
              cards: qa('.gt-info > .gt-info-card').length, stats: qa('.gt-info .gt-stat').length,
              noOldShell: qa('.back-home, .gk-hero, .gk-header, .gk-footer, .chess-hero-head, .go-header, .go-footer, .ttt-hero, .ttt-layout, .ttt-side, .ch-score-panel, .go-score-panel, .gk-scoreboard, .gk-status-card').length,
              dataGame: document.body.getAttribute('data-game-id'),
              visibleRules: qa('[data-open-rules]').filter(vis).length,
              board: (() => { const b = document.querySelector('#board, #go-board'); return !!b && b.getBoundingClientRect().width > 50; })(),
            };
          });
          const tag = `${p.key} ${w}x${hg} ${theme}`;
          assert.equal(s.h1, 1, `${tag} h1`);
          assert.equal(s.gtTitle, 1, `${tag} .gt-title`);
          assert.equal(s.gtBack, 1, `${tag} .gt-back`);
          assert.equal(s.oldBack, 0, `${tag} 旧 .back-home`);
          assert.equal(s.online, 1, `${tag} 联机入口应唯一可见`);
          assert.equal(s.onlineInActions, 1, `${tag} 联机入口应在 .gt-actions`);
          assert.ok(s.overflow <= 1, `${tag} 横向溢出 ${s.overflow}`);
          assert.ok(s.shell, `${tag} 模板骨架`);
          assert.equal(s.cards, 2, `${tag} info 两张卡`);
          assert.equal(s.stats, 4, `${tag} 4 个统计块`);
          assert.equal(s.noOldShell, 0, `${tag} 残留旧外层`);
          assert.equal(s.dataGame, p.id, `${tag} data-game-id`);
          assert.equal(s.visibleRules, 2, `${tag} 规则按钮 2 个可见`);
          assert.ok(s.board, `${tag} 棋盘可见`);
          assert.deepEqual(errs, [], `${tag} console error`);
          assert.deepEqual(perrs, [], `${tag} pageerror`);
          await ctx.close();
        }
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test('真实浏览器：4 页主要玩法、规则开合与联机弹窗（X/Esc）', { skip: PW_SKIP }, async () => {
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(url.parse(req.url).pathname);
    const f = path.join(ROOT, p === '/' ? 'index.html' : p);
    fs.readFile(f, (e, buf) => {
      if (e) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  await new Promise(r => server.listen(3182, '127.0.0.1', r)).catch(() => {});
  const BASE = 'http://127.0.0.1:' + (server.address() ? server.address().port : 3182);
  const launch = PW.firefox || PW.chromium;
  let browser;
  try { browser = await launch.launch({ headless: true }); } catch (e) { server.close(); return; }
  const noise = (t) => /visit-log|Failed to load resource|net::ERR|identitytoolkit|firebase|gstatic|CORS|ERR_FAILED|favicon|maomaowang\.top|api\/|recaptcha/i.test(t || '');
  async function open(key, pathname) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('theme', 'light'); } catch (e) {} });
    await ctx.route('**/*', r => r.request().url().startsWith(BASE) ? r.continue() : r.abort());
    const page = await ctx.newPage();
    const errs = [], perrs = [];
    page.on('pageerror', e => perrs.push(String(e.message || e)));
    page.on('console', m => { if (m.type() === 'error' && !noise(m.text())) errs.push(m.text()); });
    page.on('dialog', d => d.accept().catch(() => {}));
    await page.goto(BASE + pathname, { waitUntil: 'load', timeout: 45000 });
    await page.waitForTimeout(600);
    return { ctx, page, errs, perrs };
  }
  async function rulesAndOnline(page, key, rulesId) {
    const d = page.locator('#' + rulesId);
    assert.equal(await d.evaluate(el => el.open), false, `${key} 规则默认收起`);
    await page.locator('.gt-actions [data-open-rules]').click();
    await page.waitForTimeout(300);
    assert.equal(await d.evaluate(el => el.open), true, `${key} 规则按钮应打开完整规则`);
    assert.equal(await page.locator('.gt-actions [data-open-rules]').getAttribute('aria-expanded'), 'true', `${key} aria-expanded`);
    await page.locator('.gt-actions [data-open-rules]').click();
    await page.waitForTimeout(200);
    assert.equal(await d.evaluate(el => el.open), false, `${key} 规则按钮应可收起`);
    await page.locator('.mm-online-entry').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#mm-online-dialog').evaluate(el => !el.hidden && getComputedStyle(el).display !== 'none'), true, `${key} 联机选择弹窗应打开`);
    await page.locator('#mm-online-dialog [data-mm-action="close"]').click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#mm-online-dialog').evaluate(el => el.hidden), true, `${key} 联机弹窗 X 应关闭`);
    await page.locator('.mm-online-entry').click();
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#mm-online-dialog').evaluate(el => el.hidden), true, `${key} 联机弹窗 Esc 应关闭`);
  }
  try {
    // 五子棋：落子 + 普通 AI 应手 + 重开 + 规则/联机
    {
      const { ctx, page, errs, perrs } = await open('gomoku', '/games/gomoku.html');
      assert.equal(await page.locator('#board .cell').count(), 225);
      await page.locator('#board .cell').nth(112).click();
      await page.waitForTimeout(250);
      assert.equal(await page.locator('#board .piece').count(), 1, '五子棋落子');
      await page.getByRole('button', { name: '普通AI', exact: true }).click();
      await page.waitForTimeout(300);
      assert.match(await page.locator('#mode').innerText(), /普通AI/);
      await page.locator('#board .cell').nth(113).click();
      await page.waitForTimeout(2600);
      assert.ok(await page.locator('#board .piece').count() >= 2, '五子棋 AI 应手');
      await page.getByRole('button', { name: '双人模式', exact: true }).click();
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: '重新开始', exact: true }).click();
      await page.waitForTimeout(400);
      assert.equal(await page.locator('#board .piece').count(), 0, '五子棋重开');
      await rulesAndOnline(page, 'gomoku', 'gomoku-rules');
      assert.deepEqual(errs, [], 'gomoku console');
      assert.deepEqual(perrs, [], 'gomoku pageerror');
      await ctx.close();
    }
    // 井字棋：落子 X/O + 模式 aria-pressed + 重开 + 规则/联机
    {
      const { ctx, page, errs, perrs } = await open('tictactoe', '/games/tictactoe.html');
      await page.locator('.ttt-cell[data-i="4"]').click();
      await page.waitForTimeout(200);
      assert.match(await page.locator('.ttt-cell[data-i="4"]').getAttribute('class'), /is-x/, '井字棋 X 落子');
      await page.locator('.ttt-cell[data-i="0"]').click();
      await page.waitForTimeout(200);
      assert.match(await page.locator('.ttt-cell[data-i="0"]').getAttribute('class'), /is-o/, '井字棋 O 落子');
      await page.locator('.ttt-mode-btn[data-mode="normal"]').click();
      await page.waitForTimeout(250);
      assert.equal(await page.locator('.ttt-mode-btn[data-mode="normal"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('.ttt-mode-btn[data-mode="player"]').getAttribute('aria-pressed'), 'false');
      await page.locator('.ttt-mode-btn[data-mode="player"]').click();
      await page.waitForTimeout(200);
      await page.locator('#restartBtn').click();
      await page.waitForTimeout(250);
      assert.equal(await page.locator('.ttt-cell:not(:empty)').count(), 0, '井字棋重开');
      await rulesAndOnline(page, 'tictactoe', 'ttt-rules');
      assert.deepEqual(errs, [], 'tictactoe console');
      assert.deepEqual(perrs, [], 'tictactoe pageerror');
      await ctx.close();
    }
    // 国际象棋：e2-e4 走子 + 切模式保留棋盘 + 规则/联机
    {
      const { ctx, page, errs, perrs } = await open('chess', '/games/chess.html');
      assert.equal(await page.locator('#board .piece').count(), 32, '国象初始 32 子');
      await page.locator('.cell[data-x="6"][data-y="4"]').click();
      await page.waitForTimeout(200);
      await page.locator('.cell[data-x="4"][data-y="4"]').click();
      await page.waitForTimeout(900);
      assert.equal(await page.locator('.cell[data-x="4"][data-y="4"]').evaluate(el => el.dataset.p || ''), 'P', '国象白兵应到 e4');
      assert.equal(await page.locator('.cell[data-x="6"][data-y="4"]').evaluate(el => !el.dataset.p), true, '国象 e2 应清空');
      await page.getByRole('button', { name: '普通AI', exact: true }).click();
      await page.waitForTimeout(1200);
      assert.equal(await page.locator('#board .piece').count(), 32, '国象切模式保留棋盘（子数不变）');
      assert.equal(await page.locator('.cell[data-x="4"][data-y="4"]').evaluate(el => el.dataset.p || ''), 'P', '国象切模式保留 e4 白兵');
      await page.getByRole('button', { name: '双人模式', exact: true }).click();
      await page.waitForTimeout(400);
      await rulesAndOnline(page, 'chess', 'chess-rules');
      assert.deepEqual(errs, [], 'chess console');
      assert.deepEqual(perrs, [], 'chess pageerror');
      await ctx.close();
    }
    // 围棋：落子 + 停手两次结算 + 本地认输 + 规则/联机
    {
      const { ctx, page, errs, perrs } = await open('go', '/games/go/index.html');
      assert.equal(await page.locator('#go-board .cell').count(), 361);
      await page.locator('#go-board .cell[data-x="3"][data-y="3"]').click();
      await page.waitForTimeout(300);
      assert.equal(await page.locator('#go-board .stone').count(), 1, '围棋落子');
      await page.getByRole('button', { name: '结束棋局', exact: true }).click();
      await page.waitForTimeout(250);
      await page.getByRole('button', { name: '结束棋局', exact: true }).click();
      await page.waitForTimeout(600);
      assert.match(await page.locator('#status').innerText(), /胜|和|目|结束/, '围棋停手两次应结算');
      await page.getByRole('button', { name: '重新开始', exact: true }).click();
      await page.waitForTimeout(500);
      await page.locator('#goResignBtn').click();
      await page.waitForSelector('.mm-icon-alert-ok', { timeout: 3000 });
      assert.match(await page.locator('.mm-icon-alert-title').textContent(), /请确认/);
      await page.locator('.mm-icon-alert-ok').click();
      await page.waitForTimeout(500);
      assert.match(await page.locator('#status').innerText(), /认输|胜/, '围棋本地认输');
      await rulesAndOnline(page, 'go', 'go-rules');
      assert.deepEqual(errs, [], 'go console');
      assert.deepEqual(perrs, [], 'go pageerror');
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
