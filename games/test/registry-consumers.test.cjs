// 运行：node --test games/test/registry-consumers.test.cjs
/* ============================================================================
   文件：games/test/registry-consumers.test.cjs —— 第十轮注册表消费方回归（静态 + 真实浏览器）
   【用途】锁定 games/game-registry.js 的四个消费方与两处旧断言：
     ① games/report.js：GAME_LIMITS/GAME_LABELS/GAME_UNITS 优先由注册表本地榜 9 款生成，fallback 与注册表完全一致；
     ② games.html：静态兜底 13 卡按 3 个主分类分组、筛选计数/模式徽章/图标链接来自注册表，JS 仅从注册表重建一次，
        无 JS 仍可见全部 13 款；旧名（飞机棋/捕鱼/旧象棋/旧打字/旧井字棋）清除；
     ③ games/admin.html、games/allplayers.html：GAMES 清单优先取注册表、无 registry 时用同源 fallback，
        数据键（FS_BASE/docId 约定）不变；
     ④ 浏览器：真实 Playwright 实测大厅 5 个筛选（全部 13/棋类 6/聚会 2/单机 5/可联机 8）、每款恰好一次、
        模式徽章严格按 registry.modes、无 JS 兜底、390×844 与 1440×900 亮暗无横向溢出、无错链、无 console/pageerror；
        admin/allplayers 加载（Firebase 用本地 stub，不访问线上）、清单与注册表一致、block registry 时 fallback 生效。
   【运行方式】仓库根目录执行：node --test games/test/registry-consumers.test.cjs
     （需要 Linux glibc Node；本机 playwright-core 在 /root/pwtest/node_modules/playwright-core，可用
      PLAYWRIGHT_CORE 覆盖，浏览器缺失时浏览器用例自动 skip，静态用例照常跑）。
     浏览器用例自起本地静态服务（默认 127.0.0.1:3161，被占用时退到随机端口），只允许访问本机静态服务：
     Firestore 请求返回空 JSON、Firebase 脚本用本地 stub 顶替、其它外链一律 abort，不写任何真实数据。
     设置 EVIDENCE_DIR=/path 时浏览器用例把截图与结果 JSON 写到该目录。
   【修改注意】新增/改名游戏先改 games/game-registry.js，再同步静态兜底与消费方；不要为了让测试通过而
     放宽旧名/徽章/计数断言；不要在此文件里访问真实 Firestore/Firebase/线上后端。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const REPO = path.resolve(__dirname, '..', '..');
const readRepo = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const registry = require('../game-registry.js');
const R = require('../report.js');

const LOCAL_BOARDS = registry.localLeaderboardGames();
const EXPECTED_BOARD_TABLE = {};
for (const g of LOCAL_BOARDS) {
  EXPECTED_BOARD_TABLE[g.id] = { label: g.name, best: g.leaderboard.local.best, unit: g.leaderboard.local.unit };
}
const normText = (s) => String(s).replace(/\s+/g, ' ').trim();
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 旧名清理断言：允许「井字棋（消失版）/国际象棋/中国象棋/打字测试」，去掉这些合法全名后不得再出现旧截断名。 */
function assertNoOldNames(label, text) {
  const stripped = String(text)
    .split('井字棋（消失版）').join('')
    .split('井字棋(消失版)').join('')
    .split('国际象棋').join('')
    .split('中国象棋').join('')
    .split('打字测试').join('');
  for (const bad of ['飞机棋', '捕鱼', '象棋', '打字', '井字棋']) {
    assert.ok(!stripped.includes(bad), label + ' 仍含旧名「' + bad + '」');
  }
}

/* ============================================================================
   一、静态测试（无 playwright / 无浏览器也可运行）
   ========================================================================== */

test('report 表：优先从 MMGameRegistry 生成；fallback 与注册表本地榜 9 款完全一致；旧名清除', () => {
  assert.equal(registry.list().length, 13, '注册表应为 13 款');
  assert.equal(LOCAL_BOARDS.length, 9, '本地成绩榜应为 9 款');
  // Node 下 report.js 应 require 同目录注册表并采用 registry 表；GAME_LIMITS/LABELS/UNITS 形状与原常量一致。
  assert.equal(R.GAME_TABLE_SOURCE, 'registry', 'Node 下应优先用注册表');
  const expectedLimits = {};
  const expectedLabels = {};
  const expectedUnits = {};
  for (const g of LOCAL_BOARDS) {
    const lb = g.leaderboard.local;
    expectedLimits[g.id] = { min: lb.min, max: lb.max };
    expectedLabels[g.id] = g.name;
    expectedUnits[g.id] = lb.unit;
  }
  assert.deepEqual(R.GAME_LIMITS, expectedLimits);
  assert.deepEqual(R.GAME_LABELS, expectedLabels);
  assert.deepEqual(R.GAME_UNITS, expectedUnits);
  assert.equal(Object.keys(R.GAME_LIMITS).length, 9);
  assert.equal(R.GAME_LABELS.chess, '国际象棋');
  assert.equal(R.GAME_LABELS.tictactoe, '井字棋（消失版）');
  assert.equal(R.GAME_LABELS.fish, '大鱼吃小鱼');
  assert.equal(R.GAME_LABELS.typing, '打字测试');
  assert.equal(R.GAME_UNITS.typing, '字/分');
  assert.equal(R.GAME_UNITS.guess, '次');
  // 分数界限行为不变（与 firestore.rules goodScore 对齐的闭区间；边界/超界/非数字）。
  assert.equal(R.normalizeScore('snake', 400), 400);
  assert.equal(R.normalizeScore('snake', 401), null);
  assert.equal(R.normalizeScore('typing', 3000), 3000);
  assert.equal(R.normalizeScore('typing', 3001), null);
  assert.equal(R.normalizeScore('guess', 100000), 100000);
  assert.equal(R.normalizeScore('guess', 100001), null);
  assert.equal(R.normalizeScore('2048', 10000000), 10000000);
  assert.equal(R.normalizeScore('chess', 1000000), 1000000);
  assert.equal(R.normalizeScore('tictactoe', 1000000), 1000000);
  assert.equal(R.normalizeScore('tictactoe', 1000001), null);
  assert.equal(R.normalizeScore('__proto__', 1), null);

  // fallback 常量必须与注册表生成的表逐项相同（键、min/max、label、unit）。
  const fb = R.buildGameTables(null);
  assert.equal(fb.source, 'fallback');
  assert.deepEqual(fb.limits, expectedLimits, 'fallback limits 应与 registry 本地榜一致');
  assert.deepEqual(fb.labels, expectedLabels, 'fallback labels 应与 registry name 一致');
  assert.deepEqual(fb.units, expectedUnits, 'fallback units 应与 registry local.unit 一致');
  assert.deepEqual(R.FALLBACK_GAME_LIMITS, expectedLimits);
  assert.deepEqual(R.FALLBACK_GAME_LABELS, expectedLabels);
  assert.deepEqual(R.FALLBACK_GAME_UNITS, expectedUnits);
  // 注册表对象损坏/抛错/条目非法时整体退回 fallback，不产生半张表。
  assert.equal(R.buildGameTables({ localLeaderboardGames() { throw new Error('boom'); } }).source, 'fallback');
  assert.equal(R.buildGameTables({ localLeaderboardGames: () => [] }).source, 'fallback');
  assert.equal(R.buildGameTables({ localLeaderboardGames: () => [{ id: 'x', name: 'X', leaderboard: { local: { best: 'max', unit: '分', min: 0, max: NaN } } }] }).source, 'fallback');
  // 正常自定义注册表时走 registry 路径且只取本地榜条目。
  const fake = R.buildGameTables({
    localLeaderboardGames: () => [
      { id: 'a', name: '游戏A', leaderboard: { local: { best: 'min', unit: '次', min: 0, max: 5 } } },
      { id: 'b', name: '', leaderboard: { local: { best: 'max', unit: '分', min: 1, max: 9 } } }
    ]
  });
  assert.equal(fake.source, 'registry');
  assert.deepEqual(fake.limits, { a: { min: 0, max: 5 }, b: { min: 1, max: 9 } });
  assert.deepEqual(fake.labels, { a: '游戏A', b: 'b' });
  assert.deepEqual(fake.units, { a: '次', b: '分' });
  // 返回新对象，改它不会污染 fallback 常量或 GAME_LIMITS。
  fake.limits.a.max = 999;
  assert.equal(R.FALLBACK_GAME_LIMITS.a, undefined);
  assert.equal(R.GAME_LIMITS.chess.max, 1000000);

  const reportSrc = readRepo('games/report.js');
  assert.match(reportSrc, /MMGameRegistry/);
  assert.match(reportSrc, /localLeaderboardGames/);
  assert.match(reportSrc, /FALLBACK_GAME_LIMITS/);
  assertNoOldNames('games/report.js', reportSrc);
});

test('games.html 静态兜底：13 卡三分类、筛选计数、模式徽章、图标/链接与注册表逐项一致；无 JS 可见全部', () => {
  const html = readRepo('games.html');
  assert.match(html, /<script src="games\/game-registry\.js\?v=1"><\/script>/, '应引入注册表脚本');
  assert.match(html, /window\.MMGameRegistry/);
  assert.match(html, /gamesByCategory/);
  assert.match(html, /reg\.modeNames/);

  const cardRe = /<a class="mm-card mm-game mm-game--large mm-lobby-card" href="([^"]+)" data-game-id="([^"]+)" data-modes="([^"]+)">([\s\S]*?)<\/a>/g;
  const cards = Array.from(html.matchAll(cardRe));
  assert.equal(cards.length, 13, '静态兜底应恰好 13 张卡');
  assert.deepEqual(cards.map((c) => c[2]), registry.list().map((g) => g.id), '静态卡片顺序应与注册表分类/排序一致');
  for (const g of registry.list()) {
    const card = cards.find((c) => c[2] === g.id);
    assert.ok(card, '缺少静态卡片 ' + g.id);
    assert.equal(card[1], g.href, g.id + ' href');
    assert.equal(card[3], g.modes.join(','), g.id + ' data-modes 应严格等于 registry.modes');
    const inner = card[4];
    assert.ok(inner.includes('<span class="mm-game-name">' + g.name + '</span>'), g.id + ' 名称');
    assert.ok(inner.includes('<span class="mm-game-meta">' + g.summary + '</span>'), g.id + ' 简介');
    assert.ok(inner.includes('src="' + g.icon + '"'), g.id + ' 图标');
    for (const mode of g.modes) {
      const label = registry.MODE_NAMES[mode];
      assert.ok(inner.includes('<span class="mm-mode mm-mode--' + mode + '">' + label + '</span>'), g.id + ' 缺少模式徽章 ' + label);
    }
    assert.equal((inner.match(/class="mm-mode /g) || []).length, g.modes.length, g.id + ' 徽章数量应等于 modes 长度');
    assert.ok(fs.existsSync(path.join(REPO, g.href)), '入口文件存在：' + g.href);
    assert.ok(fs.existsSync(path.join(REPO, g.icon.replace(/^\//, ''))), '图标文件存在：' + g.icon);
  }
  // 三个主分类区块与标题计数（静态兜底文案与注册表一致）。
  for (const cat of registry.categories()) {
    const n = registry.gamesByCategory(cat.id).length;
    assert.ok(html.includes('data-category="' + cat.id + '"'), '缺少分类区块 ' + cat.id);
    assert.ok(html.includes('data-cat-count="' + cat.id + '">' + n + ' 款</span>'), cat.id + ' 标题计数');
    assert.ok(html.includes('<p>' + cat.summary + '</p>'), cat.id + ' 分类说明');
  }
  assert.deepEqual(registry.categories().map((c) => c.id), ['board', 'party', 'casual']);
  // 筛选按钮（静态条在无 JS 时 hidden；JS 启用后按注册表重建）。
  const staticFilters = [
    ['all', '全部', 13],
    ['board', '棋类对弈', 6],
    ['party', '桌面聚会', 2],
    ['casual', '休闲单机', 5],
    ['online', '只看可联机', 8]
  ];
  for (const [id, label, count] of staticFilters) {
    const re = new RegExp('data-filter="' + id + '"[^>]*>' + escapeRe(label) + ' <span class="mm-lobby-count" data-count-for="' + id + '">' + count + '</span>');
    assert.match(html, re, '静态筛选按钮 ' + id);
  }
  assert.match(html, /id="lobby-filters"[^>]*hidden/, '无 JS 时筛选条应保持 hidden');
  assert.match(html, /data-filter="all" aria-pressed="true"/);
  assert.match(html, /<span data-mm-lobby-total>13<\/span>/);
  assertNoOldNames('games.html', html);
});

test('admin/allplayers：GAMES 清单优先取注册表、fallback 与注册表同源、旧名清除、数据契约不变', () => {
  for (const rel of ['games/admin.html', 'games/allplayers.html']) {
    const html = readRepo(rel);
    assert.match(html, /<script src="game-registry\.js\?v=1"><\/script>/, rel + ' 应引入注册表脚本');
    assert.match(html, /MMGameRegistry/, rel + ' 应读取 window.MMGameRegistry');
    assert.match(html, /localLeaderboardGames/, rel + ' 应按本地榜能力生成清单');
    assert.match(html, /GAME_FALLBACK/, rel + ' 应有内置 fallback');
    assert.match(html, /const GAMES = buildGames\(\);/, rel + ' 应统一由 buildGames() 生成 GAMES');
    for (const g of LOCAL_BOARDS) {
      const lb = g.leaderboard.local;
      const re = new RegExp(
        '"' + escapeRe(g.id) + '":\\s*\\{\\s*label:\\s*"' + escapeRe(g.name) + '",\\s*best:\\s*"' + lb.best + '",\\s*unit:\\s*"' + escapeRe(lb.unit) + '"\\s*\\}'
      );
      assert.match(html, re, rel + ' fallback 条目应与注册表一致：' + g.id);
    }
    assertNoOldNames(rel, html);
  }
  // 数据键/文档 ID 约定保持不变；成绩与名单读写已统一经站长后台 API（Bearer ID token），不再直连 Firestore REST。
  const admin = readRepo('games/admin.html');
  assert.match(admin, /function docIdFor\(game, name\)\{ return hexStr\(game\) \+ "_" \+ hexStr\(name\); \}/, 'admin docId 约定不变');
  assert.match(admin, /function decodeDocId\(docId\)/, 'admin docId 解码不变');
  assert.match(admin, /API_BASE = "https:\/\/maomao-admin-api\.onrender\.com"/, 'admin 应调用站长后台 API');
  for (const path of ['/api/owner/scores/list', '/api/owner/scores/upsert', '/api/owner/scores/delete', '/api/owner/scores/delete-player', '/api/owner/special/get', '/api/owner/special/save']) {
    assert.ok(admin.includes(path), 'admin 应覆盖接口 ' + path);
  }
  assert.ok(!/firestore\.googleapis\.com/.test(admin), 'admin 不应再直连 Firestore REST');
  assert.match(admin, /MMOwner\.isOwner\(user\)/, 'admin 站长判定不变');
  const allplayers = readRepo('games/allplayers.html');
  assert.match(allplayers, /function decodeDocId\(docId\)/, 'allplayers docId 解码不变');
  assert.match(allplayers, /fetch\(FS_BASE \+ "\/scores\?key=" \+ FS_KEY\)/, 'allplayers 仍只读公开 scores');
  assert.match(allplayers, /MMOwner\.isOwner\(user\)/, 'allplayers 站长判定不变');
});

/* ============================================================================
   二、真实浏览器测试（Playwright；找不到模块/浏览器自动 skip）
   ========================================================================== */
const PW_CANDIDATES = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core', 'playwright-core'];
let pw = null;
for (const cand of PW_CANDIDATES) {
  if (!cand) continue;
  try { pw = require(cand); break; } catch (e) { /* 继续找下一个 */ }
}
const PW_SKIP = pw ? false : '未找到 playwright-core，跳过浏览器测试';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};
function startStaticServer(port) {
  const root = path.resolve(REPO);
  const server = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); res.end('bad request'); return; }
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); res.end('forbidden'); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}
async function launchBrowser() {
  const reasons = [];
  try { return await pw.firefox.launch({ headless: true }); } catch (e) { reasons.push('firefox: ' + String(e.message || e).split('\n')[0]); }
  try { return await pw.chromium.launch({ headless: true, args: ['--no-sandbox'] }); } catch (e) { reasons.push('chromium: ' + String(e.message || e).split('\n')[0]); }
  throw new Error('无可用浏览器：' + reasons.join(' ; '));
}
const FIREBASE_STUB = [
  'window.firebase = {',
  '  apps: [],',
  '  initializeApp: function () { this.apps.push({ name: "[DEFAULT]" }); },',
  '  auth: function () {',
  '    return { currentUser: null, onAuthStateChanged: function (cb) { window.__mmAuthCb = cb; } };',
  '  }',
  '};'
].join('\n');

/** 只允许访问本机静态服务：Firebase 脚本→本地 stub，Firestore REST→空 JSON，其它外链一律 abort（不碰线上）。 */
async function installRoutes(ctx, base, opts) {
  opts = opts || {};
  await ctx.route('**/*', (route) => {
    const url = route.request().url();
    if (!url.startsWith(base)) {
      if (/firebase-(app|auth)-compat\.js/.test(url)) {
        return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: FIREBASE_STUB });
      }
      if (url.startsWith('https://firestore.googleapis.com/')) {
        return route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
      }
      return route.abort();
    }
    if (opts.blockRegistry && /\/games\/game-registry\.js(\?|$)/.test(url)) {
      return route.fulfill({ status: 404, contentType: 'text/plain; charset=utf-8', body: 'not found' });
    }
    return route.continue();
  });
}

test('浏览器：大厅筛选（5 个）、每款一次、徽章严格按 registry.modes、无 JS 兜底、390/1440 亮暗无溢出无错链', { skip: PW_SKIP }, async (t) => {
  let server;
  try {
    server = await startStaticServer(Number(process.env.PORT) || 3161);
  } catch (e) {
    if (e.code === 'EADDRINUSE') server = await startStaticServer(0);
    else throw e;
  }
  let browser;
  try { browser = await launchBrowser(); }
  catch (e) { await new Promise((r) => server.close(r)); t.skip('浏览器不可用，跳过：' + e.message); return; }
  const base = 'http://127.0.0.1:' + server.address().port;
  const evidenceDir = process.env.EVIDENCE_DIR || '';
  if (evidenceDir) fs.mkdirSync(evidenceDir, { recursive: true });
  const results = { base, checks: [], screenshots: [] };
  const shot = async (page, name) => {
    if (!evidenceDir) return;
    await page.screenshot({ path: path.join(evidenceDir, name), fullPage: true });
    results.screenshots.push(name);
  };
  const allGames = registry.list();
  const filterSpecs = [
    { id: 'all', label: '全部', count: 13, ids: allGames.map((g) => g.id), cats: ['board', 'party', 'casual'] },
    { id: 'board', label: '棋类对弈', count: 6, ids: registry.gamesByCategory('board').map((g) => g.id), cats: ['board'] },
    { id: 'party', label: '桌面聚会', count: 2, ids: registry.gamesByCategory('party').map((g) => g.id), cats: ['party'] },
    { id: 'casual', label: '休闲单机', count: 5, ids: registry.gamesByCategory('casual').map((g) => g.id), cats: ['casual'] },
    { id: 'online', label: '只看可联机', count: 8, ids: registry.onlineGames().map((g) => g.id), cats: ['board', 'party'] }
  ];
  try {
    // ---- 390/1440 × 亮/暗：布局、内容、徽章、溢出、console ----
    for (const theme of ['dark', 'light']) {
      for (const vp of [{ width: 390, height: 844, tag: '390' }, { width: 1440, height: 900, tag: '1440' }]) {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: 'zh-CN' });
        if (theme === 'light') await ctx.addInitScript(() => { try { localStorage.setItem('theme', 'light'); } catch (e) {} });
        await installRoutes(ctx, base);
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
        page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
        await page.goto(base + '/games.html', { waitUntil: 'load', timeout: 30000 });
        await page.waitForFunction(() => document.querySelectorAll('.mm-lobby-card').length === 13 && !document.getElementById('lobby-filters').hidden, null, { timeout: 15000 });
        const info = await page.evaluate(() => {
          const cards = Array.from(document.querySelectorAll('.mm-lobby-card')).map((a) => ({
            id: a.getAttribute('data-game-id'), href: a.getAttribute('href'), modes: a.getAttribute('data-modes'),
            name: (a.querySelector('.mm-game-name') || {}).textContent,
            meta: (a.querySelector('.mm-game-meta') || {}).textContent,
            icon: a.querySelector('img') ? a.querySelector('img').getAttribute('src') : '',
            badges: Array.from(a.querySelectorAll('.mm-game-modes .mm-mode')).map((s) => s.textContent.trim()),
            visible: !a.hidden && a.offsetParent !== null
          }));
          return {
            cards,
            sections: Array.from(document.querySelectorAll('.mm-games-cat')).map((s) => ({
              cat: s.getAttribute('data-category'), hidden: s.hidden,
              heading: ((s.querySelector('h3') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
              count: s.querySelectorAll('.mm-lobby-card').length
            })),
            filters: Array.from(document.querySelectorAll('.mm-lobby-filter')).map((b) => ({
              id: b.getAttribute('data-filter'), text: b.textContent.replace(/\s+/g, ' ').trim(),
              pressed: b.getAttribute('aria-pressed'), visible: b.offsetParent !== null,
              height: Math.round(b.getBoundingClientRect().height)
            })),
            totals: Array.from(document.querySelectorAll('[data-mm-lobby-total]')).map((n) => n.textContent),
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
            bodyScrollWidth: document.body.scrollWidth,
            theme: document.documentElement.getAttribute('data-theme'),
            bodyDark: document.body.classList.contains('dark-mode'),
            bodyText: document.body.innerText
          };
        });
        // 主题/布局
        assert.equal(info.theme, theme, `${vp.tag} ${theme} 主题`);
        assert.equal(info.bodyDark, theme === 'dark', `${vp.tag} ${theme} body.dark-mode`);
        assert.ok(info.scrollWidth <= info.clientWidth, `${vp.tag} ${theme} 横向溢出 scrollWidth=${info.scrollWidth} clientWidth=${info.clientWidth}`);
        // 13 款每款恰好一次，内容与注册表逐项一致
        assert.equal(info.cards.length, 13);
        assert.equal(new Set(info.cards.map((c) => c.id)).size, 13, '每款只出现一次');
        assert.deepEqual(info.cards.map((c) => c.id), allGames.map((g) => g.id), '卡片顺序来自注册表');
        for (const g of allGames) {
          const card = info.cards.find((c) => c.id === g.id);
          assert.ok(card, '缺少卡片 ' + g.id);
          assert.equal(card.href, g.href);
          assert.equal(card.name, g.name);
          assert.equal(card.meta, g.summary);
          assert.equal(card.icon, g.icon);
          assert.equal(card.modes, g.modes.join(','));
          assert.deepEqual(card.badges, registry.modeNames(g.modes), g.id + ' 徽章应严格按 registry.modes');
          assert.equal(card.visible, true, g.id + ' 应可见');
        }
        // 三个分类区块 + 标题数量
        assert.deepEqual(info.sections.map((s) => s.cat), ['board', 'party', 'casual']);
        for (const s of info.sections) {
          const n = registry.gamesByCategory(s.cat).length;
          assert.equal(s.count, n, s.cat + ' 卡片数');
          assert.equal(s.hidden, false, s.cat + ' 区块应可见');
          const cat = registry.categoryById(s.cat);
          assert.equal(s.heading, cat.name + ' ' + n + ' 款', s.cat + ' 标题计数');
        }
        // 顶部筛选 5 个按钮与计数
        assert.deepEqual(info.filters.map((f) => f.id), ['all', 'board', 'party', 'casual', 'online']);
        for (const spec of filterSpecs) {
          const btn = info.filters.find((f) => f.id === spec.id);
          assert.equal(btn.text, spec.label + ' ' + spec.count, spec.id + ' 筛选按钮文案/计数');
          assert.equal(btn.visible, true, spec.id + ' 筛选按钮可见');
          assert.ok(btn.height >= 44, spec.id + ' 筛选按钮触控高度≥44');
          assert.equal(btn.pressed, spec.id === 'all' ? 'true' : 'false', spec.id + ' aria-pressed');
        }
        assert.deepEqual(info.totals, ['13'], '页首总数由注册表驱动');
        assertNoOldNames(`${vp.tag} ${theme} 大厅可见文本`, info.bodyText);
        assert.deepEqual(errors, [], `${vp.tag} ${theme} 不应有 console/pageerror`);
        await shot(page, `lobby-${vp.tag}-${theme}.png`);
        results.checks.push({ kind: 'layout', viewport: vp.tag, theme, cards: info.cards.length, sections: info.sections.map((s) => s.heading), filters: info.filters.map((f) => f.text), scrollWidth: info.scrollWidth, clientWidth: info.clientWidth, errors });
        await ctx.close();
      }
    }

    // ---- 筛选交互：5 个筛选逐一点击，核对可见卡片/分类/aria-pressed/无溢出 ----
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
      await installRoutes(ctx, base);
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
      await page.goto(base + '/games.html', { waitUntil: 'load', timeout: 30000 });
      await page.waitForFunction(() => document.querySelectorAll('.mm-lobby-card').length === 13 && !document.getElementById('lobby-filters').hidden, null, { timeout: 15000 });
      const filterResults = [];
      for (const spec of filterSpecs) {
        await page.locator('.mm-lobby-filter[data-filter="' + spec.id + '"]').click();
        await page.waitForFunction((n) => Array.from(document.querySelectorAll('.mm-lobby-card')).filter((a) => !a.hidden && a.offsetParent !== null).length === n, spec.count, { timeout: 8000 });
        const st = await page.evaluate(() => ({
          visibleIds: Array.from(document.querySelectorAll('.mm-lobby-card')).filter((a) => !a.hidden && a.offsetParent !== null).map((a) => a.getAttribute('data-game-id')),
          // 改版后分类区块用 CSS display:contents 展平进统一网格（区块本身没有盒模型，offsetParent 为 null），
          // 以“区块未 hidden 且至少有一张可见卡片”判定分类可见，语义与筛选结果不变。
          visibleCats: Array.from(document.querySelectorAll('.mm-games-cat')).filter((s) => !s.hidden && Array.from(s.querySelectorAll('.mm-lobby-card')).some((a) => !a.hidden && a.offsetParent !== null)).map((s) => s.getAttribute('data-category')),
          pressed: Array.from(document.querySelectorAll('.mm-lobby-filter')).filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute('data-filter')),
          domCards: document.querySelectorAll('.mm-lobby-card').length,
          uniqueIds: new Set(Array.from(document.querySelectorAll('.mm-lobby-card')).map((a) => a.getAttribute('data-game-id'))).size,
          emptyHidden: document.getElementById('lobby-empty').hidden,
          scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth
        }));
        assert.deepEqual(st.visibleIds, spec.ids, spec.id + ' 可见游戏集合');
        assert.deepEqual(st.visibleCats, spec.cats, spec.id + ' 可见分类区块');
        assert.deepEqual(st.pressed, [spec.id], spec.id + ' 唯一 aria-pressed');
        assert.equal(st.domCards, 13, spec.id + ' DOM 始终 13 张卡（不重复渲染）');
        assert.equal(st.uniqueIds, 13, spec.id + ' 每款唯一');
        assert.equal(st.emptyHidden, true);
        assert.ok(st.scrollWidth <= st.clientWidth, spec.id + ' 无横向溢出');
        filterResults.push({ filter: spec.id, visible: st.visibleIds, cats: st.visibleCats });
        if (spec.id === 'board') { await page.waitForTimeout(250); await shot(page, 'lobby-filter-board-1440.png'); }
        if (spec.id === 'online') { await page.waitForTimeout(250); await shot(page, 'lobby-filter-online-1440.png'); }
      }
      await page.locator('.mm-lobby-filter[data-filter="all"]').click();
      await page.waitForFunction(() => Array.from(document.querySelectorAll('.mm-lobby-card')).filter((a) => !a.hidden && a.offsetParent !== null).length === 13, null, { timeout: 8000 });
      assert.deepEqual(errors, [], '筛选过程不应有 console/pageerror');
      results.checks.push({ kind: 'filters', results: filterResults, errors });
      await ctx.close();
    }

    // ---- 无 JS 兜底：13 张静态卡全部可见、无筛选条、三组分类语义齐全、无旧名 ----
    {
      const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
      await installRoutes(ctx, base);
      const page = await ctx.newPage();
      await page.goto(base + '/games.html', { waitUntil: 'load', timeout: 30000 });
      const total = await page.locator('.mm-lobby-card').count();
      const visible = await page.locator('.mm-lobby-card:visible').count();
      // 分类区块在统一网格中 display:contents 不产生盒模型，按“至少包含 1 张可见卡片”统计。
      const sections = await page.evaluate(() => Array.from(document.querySelectorAll('.mm-games-cat')).filter((s) => !s.hidden && Array.from(s.querySelectorAll('.mm-lobby-card')).some((a) => !a.hidden && a.offsetParent !== null)).length);
      const filterVisible = await page.locator('#lobby-filters').isVisible();
      const names = await page.locator('.mm-lobby-card .mm-game-name').allTextContents();
      const nojs = await page.evaluate(() => ({
        old: document.body.innerText,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        cards: document.querySelectorAll('.mm-lobby-card').length,
        filterHidden: document.getElementById('lobby-filters').hidden
      }));
      assert.equal(total, 13, '无 JS 静态兜底应有 13 张卡');
      assert.equal(visible, 13, '无 JS 时 13 张卡全部可见');
      assert.equal(sections, 3, '无 JS 时三个分类分组均保留且卡片可见');
      assert.equal(filterVisible, false, '无 JS 时不显示筛选条');
      assert.equal(nojs.filterHidden, true);
      assert.deepEqual(names, allGames.map((g) => g.name), '无 JS 卡片名称来自静态兜底且与注册表一致');
      assert.ok(nojs.scrollWidth <= nojs.clientWidth, '无 JS 390 无横向溢出');
      assertNoOldNames('无 JS 大厅可见文本', nojs.old);
      assert.equal(nojs.old.includes('飞机棋'), false);
      assert.ok(nojs.old.includes('飞行棋'), '新名飞行棋应可见');
      assert.ok(nojs.old.includes('井字棋（消失版）'), '新名井字棋（消失版）应可见');
      await shot(page, 'lobby-nojs-390.png');
      results.checks.push({ kind: 'nojs', total, visible, sections, filterVisible, names });
      await ctx.close();
    }
    if (evidenceDir) fs.writeFileSync(path.join(evidenceDir, 'browser-lobby.json'), JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});

test('浏览器：admin/allplayers 加载、清单取自注册表、无 registry 时 fallback 生效、无旧名残留', { skip: PW_SKIP }, async (t) => {
  let server;
  try {
    server = await startStaticServer(Number(process.env.PORT) || 3161);
  } catch (e) {
    if (e.code === 'EADDRINUSE') server = await startStaticServer(0);
    else throw e;
  }
  let browser;
  try { browser = await launchBrowser(); }
  catch (e) { await new Promise((r) => server.close(r)); t.skip('浏览器不可用，跳过：' + e.message); return; }
  const base = 'http://127.0.0.1:' + server.address().port;
  const evidenceDir = process.env.EVIDENCE_DIR || '';
  if (evidenceDir) fs.mkdirSync(evidenceDir, { recursive: true });
  const results = { base, pages: [], screenshots: [] };
  const pages = [
    { name: 'admin', url: base + '/games/admin.html' },
    { name: 'allplayers', url: base + '/games/allplayers.html' }
  ];
  try {
    for (const blockRegistry of [false, true]) {
      for (const spec of pages) {
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
        await installRoutes(ctx, base, { blockRegistry });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
        page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
        await page.goto(spec.url, { waitUntil: 'load', timeout: 30000 });
        await page.waitForFunction(() => typeof GAMES !== 'undefined' && GAMES && typeof GAMES === 'object', null, { timeout: 10000 });
        const data = await page.evaluate(() => ({
          hasRegistry: typeof window.MMGameRegistry === 'object' && !!window.MMGameRegistry,
          games: GAMES,
          registryScript: Array.from(document.scripts).some((s) => /game-registry\.js/.test(s.getAttribute('src') || '')),
          inlineScripts: Array.from(document.scripts).filter((s) => !s.getAttribute('src')).map((s) => s.textContent).join('\n'),
          bodyText: document.body.innerText
        }));
        const label = `${spec.name} ${blockRegistry ? 'block-registry' : 'registry'}`;
        assert.equal(data.registryScript, true, label + ' 应加载 game-registry.js 脚本标签');
        assert.equal(data.hasRegistry, !blockRegistry, label + ' 注册表可用性');
        assert.deepEqual(data.games, EXPECTED_BOARD_TABLE, label + ' GAMES 应与注册表本地榜 9 款一致（fallback 同源）');
        assertNoOldNames(label + ' 内联脚本', data.inlineScripts);
        assertNoOldNames(label + ' 可见文本', data.bodyText);
        assert.deepEqual(errors, [], label + ' 不应有 console/pageerror');
        if (spec.name === 'admin') {
          // 用本地 fetch stub 调 init()，验证 #gameSel 选项按 GAMES 顺序/显示名生成（不访问 Firestore）。
          await page.evaluate(() => {
            window.fetch = function () { return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ documents: [] }); } }); };
            init();
          });
          await page.waitForFunction(() => document.querySelectorAll('#gameSel option').length === 9, null, { timeout: 8000 });
          const options = await page.$$eval('#gameSel option', (els) => els.map((o) => ({ value: o.value, text: o.textContent })));
          // 注意 JS 对象键序：整数字符串键 "2048" 永远排最前，其余按插入顺序（registry 顺序；fallback 为其字面量顺序）。
          // 真实站点两种来源的 GAMES 内容相同、仅键序可能不同，所以下拉顺序以页面实际 GAMES 键序为准（顺序稳定即可）。
          const optIds = Object.keys(data.games);
          assert.deepEqual(options.map((o) => o.value), optIds, label + ' 下拉 value 顺序应与页面 GAMES 一致');
          assert.deepEqual(options.map((o) => o.text), optIds.map((id) => data.games[id].label), label + ' 下拉显示名');
        }
        if (!blockRegistry && evidenceDir) {
          const name = spec.name + '-loaded-1440.png';
          await page.screenshot({ path: path.join(evidenceDir, name), fullPage: true });
          results.screenshots.push(name);
        }
        results.pages.push({ page: spec.name, blockRegistry, hasRegistry: data.hasRegistry, games: data.games, errors });
        await ctx.close();
      }
    }
    if (evidenceDir) fs.writeFileSync(path.join(evidenceDir, 'browser-admin.json'), JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
