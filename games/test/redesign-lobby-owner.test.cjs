// 运行：node --test-isolation=none --test games/test/redesign-lobby-owner.test.cjs
/* ============================================================================
   文件：games/test/redesign-lobby-owner.test.cjs —— 小游戏大厅 / 站长导航 / 站长总览改版回归（静态 + 浏览器）
   【钉住】
     1) games.html：桌面 5 列（5/5/3 居中）、平板 3 列、手机 2 列、320px 单列；卡片等宽等高、间距 10px，
        没有分类标题占行；模式徽章单行不撑高；筛选计数/按钮可用、无横向溢出、亮暗主题正确。
     2) 首页小游戏入口网格同为 5 列居中尾行（附图 1），不破坏 13 张静态卡片与链接。
     3) 站长后台导航：五组（总览 / 内容 / 互动与用户 / 数据与安全 / 系统）标签与分隔线可见、11 项 key 与 href 不变、
        所有按钮等高；手机端有左右滑动提示且分组区可横向滚动；旧管理页引用同一版本资源。
     4) 站长总览：紧凑标题栏（更新时间 + 刷新按钮）、4 个等高 KPI、公告正文默认 3 行可展开/收起、
        最近留言与蜜罐最近事件单行紧凑列表、底部按钮对齐；空数据/接口失败状态保留；手机端 2 列 KPI 且无溢出。
   【运行】node --test-isolation=none --test games/test/redesign-lobby-owner.test.cjs；Playwright 缺失自动 skip。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.resolve(__dirname, '..', '..');
const PW = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean).map((p) => { try { return require(p); } catch (e) { return null; } }).find(Boolean) || null;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const PORT = Number(process.env.REDESIGN_PORT || 3211);
const OWNER_UID = '33IOWRVpxVVJ7G8j5YI3DWdUjUE2';
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function startServer() {
  const srv = http.createServer((req, res) => {
    let p; try { p = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); return res.end('bad'); }
    if (p.endsWith('/')) p += 'index.html';
    const f = path.normalize(path.join(ROOT, p));
    if (!f.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('forbidden'); }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(PORT, '127.0.0.1', () => resolve({ srv, base: 'http://127.0.0.1:' + PORT })); });
}
let browser = null, server = null;
test.after(async () => { if (browser) { try { await browser.close(); } catch (e) {} } if (server && server.srv) await new Promise((r) => server.srv.close(r)); });

/* 站长页初始化桩：mode=ok/empty/error 控制返回数据；所有 API 均为本地假数据，不访问真实后端/Firestore。 */
function ownerStub(opts) {
  opts = opts || {};
  const now = Date.now();
  const seed = {
    mode: opts.mode || 'ok',
    posts: [
      { id: 'a', slug: 'a', title: '文章甲', type: 'article', date: '2026-12-29T16:43', tags: ['站点'], summary: '', content: '正文', published: true, createdAt: now - 500000, updatedAt: now - 400000 },
      { id: 'b', slug: 'b', title: '文章乙', type: 'essay', date: '2026-12-27T20:10', tags: [], summary: '', content: '正文', published: true, createdAt: now - 600000, updatedAt: now - 500000 },
      { id: 'c', slug: 'c', title: '文章丙', type: 'article', date: '2026-12-26T11:20', tags: [], summary: '', content: '正文', published: true, createdAt: now - 700000, updatedAt: now - 600000 },
      { id: 'd', slug: 'd', title: '文章丁', type: 'article', date: '2026-12-24T09:00', tags: [], summary: '', content: '正文', published: true, createdAt: now - 800000, updatedAt: now - 700000 },
      { id: 'e', slug: 'e', title: '草稿戊', type: 'essay', date: '2026-12-20T18:00', tags: [], summary: '', content: '草稿', published: false, createdAt: now - 900000, updatedAt: now - 300000 }
    ],
    ann: { enabled: true, id: 'ann-1', text: '最近把星屑小站从头到尾收拾了一轮：换了新站名和紫色星芒图标，全站表情图标统一成自己画的「星屑软陶」；小游戏增加到 13 款，新增飞行棋、大富翁、军旗、中国象棋，8 款支持联机，13 款都接入排行榜；全站弹窗、按钮、手机排版和页脚做了统一，部分旧功能移到了「更多工具」。公告正文比较长，用来确认总览默认只显示三行，点击展开可以查看全文，不会把卡片撑爆。', pages: 'all', links: [], updatedAt: now - 3600000 },
    messages: [
      { id: 'm1', name: '测试用户01', ts: now - 86400000 * 4, ip: '127.0.0.1', text: '测试内容01：这是一条比较长的留言，用来确认紧凑摘要是否被截断。' },
      { id: 'm2', name: '测试用户02', ts: now - 86400000 * 6, ip: '127.0.0.1', text: '测试内容02' },
      { id: 'm3', name: 'Test测试01', ts: now - 86400000 * 7, ip: '127.0.0.1', text: 'Test测试01' },
      { id: 'm4', name: '老访客', ts: now - 86400000 * 9, ip: '127.0.0.1', text: '很久以前发来的一条留言。' }
    ],
    hp: { total: 11, today: 0, recent: [
      { type: 'visit', time: now - 3600000, source: 'Windows · Chrome / 160.191.41.107' },
      { type: 'login_attempt', time: now - 7200000, source: 'Linux · Firefox / 203.0.113.24' },
      { type: 'visit', time: now - 86400000 * 2, source: 'Android · Chrome / 198.51.100.8' }
    ] }
  };
  if (seed.mode === 'empty') {
    seed.posts = []; seed.messages = [];
    seed.ann = { enabled: false, id: 'ann-empty', text: '', pages: 'all', links: [], updatedAt: now };
    seed.hp = { total: 0, today: 0, recent: [] };
  }
  return `(function(){
    var data = ${JSON.stringify(seed)};
    window.__calls = [];
    var cbs = [];
    var user = { uid: '${OWNER_UID}', email: 'owner@example.test', emailVerified: true, displayName: '站长', providerData: [], getIdToken: function(){ return Promise.resolve('test-token'); } };
    var auth = { currentUser: user, onAuthStateChanged: function(cb){ cbs.push(cb); setTimeout(function(){ cb(user); }, 0); }, signOut: function(){ return Promise.resolve(); } };
    function respond(status, obj){ return Promise.resolve({ ok: status < 400, status: status, text: function(){ return Promise.resolve(JSON.stringify(obj)); }, json: function(){ return Promise.resolve(obj); } }); }
    window.fetch = function(url, options){
      var u = String(url); var method = (options && options.method) || 'GET';
      var body = null; try { body = options && options.body ? JSON.parse(options.body) : null; } catch(e) {}
      var p = u.replace(/^https?:\\/\\/[^/]+/, '');
      window.__calls.push({ path: p, method: method, body: body });
      if (data.mode === 'error' && ['/api/owner/blog/list','/api/owner/announcement/get','/api/feedback/list','/api/honeypot/stats'].indexOf(p) >= 0) return respond(500, { error: '模拟接口失败' });
      if (p === '/api/owner/blog/list') return respond(200, { ok: true, posts: data.posts.map(function(x){ return Object.assign({}, x); }) });
      if (p === '/api/owner/announcement/get') return respond(200, { ok: true, exists: true, announcement: Object.assign({}, data.ann) });
      if (p === '/api/feedback/list') return respond(200, { ok: true, messages: data.messages.map(function(x){ return Object.assign({}, x); }) });
      if (p === '/api/honeypot/stats') return respond(200, Object.assign({ ok: true }, data.hp));
      if (p === '/api/owner/nav') return respond(200, { ok: true, messages: { count: 0, capped: false }, honeypot: { count: 0, capped: false }, visits: { count: 0, capped: false } });
      return respond(200, { ok: true });
    };
    window.firebase = { apps: [], initializeApp: function(){}, auth: Object.assign(function(){ return auth; }, {}), firestore: function(){ throw new Error('Firestore must not be used'); } };
  })();`;
}

async function openPage(routePath, opts) {
  opts = opts || {};
  if (!browser) browser = await PW.firefox.launch({ headless: true });
  if (!server) server = await startServer();
  const base = server.base;
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1366, height: 900 }, locale: 'zh-CN', serviceWorkers: 'block' });
  // 主题：默认深色；浅色显式写 localStorage.theme = light（与站点主题脚本一致）。
  await ctx.addInitScript((theme) => { try { if (theme === 'light') localStorage.setItem('theme', 'light'); else localStorage.removeItem('theme'); } catch (e) {} }, opts.theme || 'dark');
  if (opts.stub) await ctx.addInitScript(opts.stub);
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(base + '/') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::ERR|Failed to load resource|Cross-Origin|gstatic\.com|firestore\.googleapis/i.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(base + routePath, { waitUntil: 'load', timeout: 30000 });
  return { ctx, page, errors };
}

const VP = { desktop: { width: 1366, height: 900 }, tablet: { width: 768, height: 1024 }, mobile: { width: 390, height: 844 }, narrow: { width: 320, height: 700 } };

async function lobbyMetrics(page, selector) {
  return page.evaluate((sel) => {
    const cards = Array.from(document.querySelectorAll(sel));
    const rects = cards.map((c) => { const r = c.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }; });
    const byTop = {};
    rects.forEach((r) => { byTop[Math.round(r.y)] = (byTop[Math.round(r.y)] || 0) + 1; });
    const tops = Object.keys(byTop).map(Number).sort((a, b) => a - b);
    return {
      count: cards.length,
      rows: tops.map((y) => byTop[y]),
      widths: Array.from(new Set(rects.map((r) => r.w))),
      heights: Array.from(new Set(rects.map((r) => r.h))),
      gapX: rects.length > 1 ? Math.round((rects[1].x - rects[0].x - rects[0].w) * 10) / 10 : null,
      gapY: tops.length > 1 ? Math.round((tops[1] - tops[0] - rects[0].h) * 10) / 10 : null,
      minX: Math.min(...rects.map((r) => r.x)), maxX: Math.max(...rects.map((r) => r.x + r.w)),
      viewportW: window.innerWidth,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bodyDark: document.body.classList.contains('dark-mode')
    };
  }, selector);
}

test('静态：改版资源与注释落位、旧版本引用全部同步', () => {
  const games = read('games.html');
  const index = read('index.html');
  const nav = read('owner/owner-nav.js');
  const adminCss = read('owner/owner-admin.css');
  const ownerCss = read('owner/owner.css');
  const ownerHtml = read('owner/index.html');
  const ownerJs = read('owner/owner.js');
  const sw = read('sw.js');

  // 大厅：统一弹性网格 + 5/3/2/1 列断点 + 分类语义展平 + 卡片统一规格。
  for (const needle of ['#lobby-cats { --lobby-gap: 10px; display: flex; flex-wrap: wrap; justify-content: center;', '.mm-games-page .mm-games-cat { display: contents;', 'flex: 0 0 calc((100% - (var(--lobby-gap) * 4)) / 5);', 'min-height: 106px;', '@media (max-width: 900px)', '@media (max-width: 600px)', '@media (max-width: 350px)', 'flex-wrap: nowrap', 'data-filter="board"']) {
    assert.ok(games.includes(needle), 'games.html 缺少布局规则：' + needle);
  }
  assert.match(games, /catsBox\.setAttribute\("data-filter", filter\)/);
  // 首页小游戏入口网格只改样式，不改静态卡片/顺序。
  assert.match(index, /\.mm-home #games \.mm-games-grid \{ display: flex; flex-wrap: wrap; justify-content: center;/);
  assert.equal((index.match(/<a class="mm-card mm-game" href="games\//g) || []).length, 13, '首页 13 张静态小游戏卡片应保持不变');

  // 导航：五组标签、分组 DOM、公开接口与全部引用页版本。
  assert.match(nav, /var NAV_GROUPS = \[/);
  for (const [id, label] of [['home', '总览'], ['content', '内容'], ['people', '互动与用户'], ['data', '数据与安全'], ['system', '系统']]) {
    assert.match(nav, new RegExp('id: "' + id + '", label: "' + label + '"'));
  }
  assert.match(nav, /g\.setAttribute\("data-nav-group", group\.id\)/);
  assert.match(nav, /hint\.className = "adm-nav-hint"/);
  assert.match(nav, /window\.OwnerAdminNav = \{/);
  for (const f of ['owner/owner-admin.css', 'owner/owner.css', 'owner/owner-nav.js']) assert.ok(fs.existsSync(path.join(ROOT, f)));
  assert.match(adminCss, /\.adm-nav-group-label \{/);
  assert.match(adminCss, /\.adm-nav-group \+ \.adm-nav-group \{[^}]*border-left: 1px solid/);
  assert.match(adminCss, /@media \(max-width: 980px\)[\s\S]*\.adm-nav-hint \{ display: inline-flex;/);
  for (const page of ['owner/index.html', 'owner/honeypot.html', 'games/admin.html', 'games/users.html', 'games/allplayers.html', 'games/contact-manager.html']) {
    const t = read(page);
    assert.ok(t.includes('/owner/owner-admin.css?v=6'), page + ' 应引用 owner-admin.css?v=6');
    assert.ok(t.includes('/owner/owner-nav.js?v=7'), page + ' 应引用 owner-nav.js?v=7');
  }
  assert.ok(ownerHtml.includes('/owner/owner.css?v=8')); assert.ok(ownerHtml.includes('/owner/owner.js?v=21'));
  assert.match(ownerCss, /\.owner-ov-kpis \{ display: grid; grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/);
  assert.match(ownerCss, /\.owner-ov-panels \{ display: grid; grid-template-columns: minmax\(0, 1\.12fr\)/);
  assert.match(ownerCss, /-webkit-line-clamp: 3;/);
  for (const id of ['ovUpdatedAt', 'ovAnnEnabled', 'ovAnnToggle', 'ovMsgList', 'ovHpList', 'ovMsgNum', 'ovNewPostBtn', 'ovGoPosts', 'ovEditAnnBtn', 'ovGoAnn', 'ovMessagesBtn', 'ovGoMessages', 'ownerToolHoneypot']) {
    assert.ok(ownerHtml.includes('id="' + id + '"'), '总览缺少 #' + id);
  }
  assert.ok(!ownerHtml.includes('ovNewPostBtn2'), '重复的 ovNewPostBtn2 已合并移除');
  assert.ok(!ownerJs.includes('ovNewPostBtn2'), 'owner.js 不应再绑定 ovNewPostBtn2');
  assert.match(ownerJs, /ovAnnToggle\.addEventListener\("click"/);
  assert.match(ownerJs, /function updateOvUpdatedAt\(\)/);
  // 版本收口：SW 代次 169 / main.js 74。
  assert.match(sw, /const CACHE_NAME = "maomao-v169";/);
  assert.ok(sw.includes('/main.js?v=74'));
  assert.ok(index.includes('main.js?v=74'));
  assert.ok(read('main.js').includes('navigator.serviceWorker.register("/sw.js?v=169"'));
});

test('浏览器：小游戏大厅 1366/768/390/320 网格、筛选、徽章单行与亮暗主题', { skip: !PW, timeout: 180000 }, async () => {
  // 桌面/平板/手机/超窄四档：列数、等宽等高、间距、居中尾行、无溢出。
  const expectRows = {
    desktop: [5, 5, 3], tablet: [3, 3, 3, 3, 1], mobile: [2, 2, 2, 2, 2, 2, 1], narrow: Array(13).fill(1)
  };
  for (const tag of ['desktop', 'tablet', 'mobile', 'narrow']) {
    const { ctx, page, errors } = await openPage('/games.html', { viewport: VP[tag], theme: tag === 'tablet' ? 'light' : 'dark' });
    try {
      await page.waitForFunction(() => document.querySelectorAll('.mm-lobby-card').length === 13 && !document.getElementById('lobby-filters').hidden, null, { timeout: 15000 });
      const m = await lobbyMetrics(page, '.mm-lobby-card');
      assert.equal(m.count, 13);
      assert.deepEqual(m.rows, expectRows[tag], tag + ' 每行列数');
      assert.equal(m.widths.length, 1, tag + ' 卡片应等宽：' + m.widths.join(','));
      assert.equal(m.heights.length, 1, tag + ' 卡片应等高：' + m.heights.join(','));
      if (tag !== 'narrow') {
        assert.ok(Math.abs(m.gapX - 10) <= 0.6, tag + ' 列间距应约 10px：' + m.gapX);
        assert.ok(Math.abs(m.gapY - 10) <= 0.6, tag + ' 行间距应约 10px：' + m.gapY);
      }
      assert.ok(m.maxX - m.minX <= 1101, tag + ' 网格总宽应在限宽容器内：' + (m.maxX - m.minX));
      // 网格整体水平居中（左右留白差 <= 2px）。
      assert.ok(Math.abs((m.minX) - (m.viewportW - m.maxX)) <= 2, tag + ' 网格应水平居中');
      assert.equal(m.overflowX, 0, tag + ' 不得横向溢出');
      assert.equal(m.bodyDark, tag !== 'tablet', tag + ' 主题 class');
      const extras = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('.mm-lobby-card'));
        const modeOverflow = cards.map((c) => { const box = c.querySelector('.mm-game-modes'); return box ? Math.max(0, box.scrollWidth - box.clientWidth) : 0; });
        const modeRows = cards.map((c) => new Set(Array.from(c.querySelectorAll('.mm-mode')).map((x) => Math.round(x.getBoundingClientRect().top))).size);
        const visibleHeads = Array.from(document.querySelectorAll('.mm-games-cat-head')).filter((h) => h.getBoundingClientRect().width > 2 || h.getBoundingClientRect().height > 2).length;
        return {
          modeOverflow, modeRows, visibleHeads,
          filters: Array.from(document.querySelectorAll('.mm-lobby-filter')).map((b) => ({ text: b.textContent.replace(/\s+/g, ' ').trim(), h: Math.round(b.getBoundingClientRect().height) })),
          hasAnchor: !!document.getElementById('mini-games'),
          tower: !!document.querySelector('.mm-td-card')
        };
      });
      assert.ok(extras.modeOverflow.every((n) => n === 0), tag + ' 模式标签不得溢出/被裁切：' + extras.modeOverflow.join(','));
      assert.ok(extras.modeRows.every((n) => n === 1), tag + ' 模式标签应单行不换行撑高');
      assert.equal(extras.visibleHeads, 0, tag + ' 分类标题不应占用视觉行');
      assert.equal(extras.filters.length, 5);
      assert.deepEqual(extras.filters.map((f) => f.text), ['全部 13', '棋类对弈 6', '桌面聚会 2', '休闲单机 5', '只看可联机 8']);
      assert.ok(extras.filters.every((f) => f.h >= 44), tag + ' 筛选按钮触控高度 ≥44');
      assert.equal(extras.hasAnchor, true); assert.equal(extras.tower, true, '塔防入口保留');
      assert.deepEqual(errors, [], tag + ' 页面报错：' + errors.join(' | '));
    } finally { await ctx.close(); }
  }
  // 桌面筛选行为：棋类 3 列 × 2 行排满；其他筛选列数/可见集合保持正确。
  {
    const { ctx, page, errors } = await openPage('/games.html', { viewport: VP.desktop, theme: 'dark' });
    try {
      await page.waitForFunction(() => document.querySelectorAll('.mm-lobby-card').length === 13 && !document.getElementById('lobby-filters').hidden, null, { timeout: 15000 });
      const cases = [
        { id: 'board', count: 6, rows: [3, 3] }, { id: 'party', count: 2, rows: [2] }, { id: 'casual', count: 5, rows: [5] },
        { id: 'online', count: 8, rows: [5, 3] }, { id: 'all', count: 13, rows: [5, 5, 3] }
      ];
      for (const c of cases) {
        await page.locator('.mm-lobby-filter[data-filter="' + c.id + '"]').click();
        await page.waitForFunction((n) => Array.from(document.querySelectorAll('.mm-lobby-card')).filter((a) => !a.hidden && a.offsetParent !== null).length === n, c.count, { timeout: 5000 });
        const info = await page.evaluate(() => {
          const cards = Array.from(document.querySelectorAll('.mm-lobby-card')).filter((a) => !a.hidden && a.offsetParent !== null);
          const byTop = {};
          cards.forEach((a) => { const t = Math.round(a.getBoundingClientRect().top); byTop[t] = (byTop[t] || 0) + 1; });
          return { rows: Object.keys(byTop).map(Number).sort((a, b) => a - b).map((t) => byTop[t]), dataFilter: document.getElementById('lobby-cats').getAttribute('data-filter') };
        });
        assert.deepEqual(info.rows, c.rows, c.id + ' 筛选后的排布');
        assert.equal(info.dataFilter, c.id);
      }
      assert.deepEqual(errors, [], '筛选过程报错：' + errors.join(' | '));
    } finally { await ctx.close(); }
  }
  // 首页小游戏入口（附图 1）：5/5/3 居中等宽，手机 2 列，无溢出。
  for (const [tag, rows] of [['desktop', [5, 5, 3]], ['mobile', [2, 2, 2, 2, 2, 2, 1]]]) {
    const { ctx, page, errors } = await openPage('/', { viewport: VP[tag], theme: 'dark' });
    try {
      await page.waitForFunction(() => document.querySelectorAll('#games .mm-game').length === 13, null, { timeout: 15000 });
      await page.locator('#games .mm-games-grid').scrollIntoViewIfNeeded();
      const m = await lobbyMetrics(page, '#games .mm-game');
      assert.equal(m.count, 13);
      assert.deepEqual(m.rows, rows, '首页 ' + tag + ' 排布');
      assert.equal(m.widths.length, 1, '首页 ' + tag + ' 等宽');
      assert.ok(m.heights.length <= 2, '首页卡片应基本等高');
      assert.equal(m.overflowX, 0);
      assert.ok(Math.abs(m.gapX - 10) <= 0.6, '首页列间距 10px');
      assert.ok(Math.abs(m.minX - (m.viewportW - m.maxX)) <= 2, '首页卡片网格水平居中');
      assert.equal(await page.locator('#games .mm-games-foot a[href="games.html"]').count(), 1, '看全部 13 款游戏入口保留');
      assert.deepEqual(errors, [], '首页报错：' + errors.join(' | '));
    } finally { await ctx.close(); }
  }
});

test('浏览器：站长导航五组与站长总览紧凑布局、展开收起与快捷入口（桌面/手机/亮暗）', { skip: !PW, timeout: 180000 }, async () => {
  const expectedKeys = ['overview', 'posts', 'ann', 'messages', 'people', 'ranking', 'honeypot', 'visits', 'requests', 'security', 'tokens'];
  const expectedGroups = [
    { label: '总览', keys: ['overview'] }, { label: '内容', keys: ['posts', 'ann'] },
    { label: '互动与用户', keys: ['messages', 'people', 'ranking'] }, { label: '数据与安全', keys: ['honeypot', 'visits', 'requests'] },
    { label: '系统', keys: ['security', 'tokens'] }
  ];
  for (const theme of ['dark', 'light']) {
    for (const tag of ['desktop', 'mobile']) {
      const { ctx, page, errors } = await openPage('/owner/', { viewport: VP[tag], theme, stub: ownerStub({ mode: 'ok' }) });
      try {
        await page.waitForSelector('#ownerWork:not([hidden])', { timeout: 10000 });
        await page.waitForFunction(() => ['ovPostsState', 'ovAnnState', 'ovMessagesState', 'ovHpState'].every((id) => document.getElementById(id).getAttribute('data-state') === 'ok'), null, { timeout: 10000 });
        await page.waitForSelector('#admNav', { timeout: 8000 });
        await page.waitForTimeout(150);
        const info = await page.evaluate(() => {
          const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
          const navItems = Array.from(document.querySelectorAll('#admNav .adm-nav-item')).map((a) => ({ key: a.getAttribute('data-nav'), href: a.getAttribute('href'), text: a.textContent.trim(), h: Math.round(a.getBoundingClientRect().height), current: a.getAttribute('aria-current') === 'page' }));
          const groups = Array.from(document.querySelectorAll('#admNav .adm-nav-group')).map((g) => ({ label: (g.querySelector('.adm-nav-group-label') || {}).textContent || '', keys: Array.from(g.querySelectorAll('.adm-nav-item')).map((a) => a.getAttribute('data-nav')), borderLeft: getComputedStyle(g).borderLeftWidth }));
          const hint = document.querySelector('#admNav .adm-nav-hint');
          const groupsBox = document.querySelector('#admNav .adm-nav-groups');
          const kpis = Array.from(document.querySelectorAll('#tabOverview .owner-ov-kpi')).map((el) => ({ id: el.id, ...r(el), num: (el.querySelector('.owner-ov-num, .owner-ov-ann-status') || {}).textContent || '' }));
          const panels = Array.from(document.querySelectorAll('#tabOverview .owner-ov-panel')).map((el) => { const f = el.querySelector('.owner-ov-foot'); const fr = f.getBoundingClientRect(); return { id: el.id, ...r(el), footY: Math.round(fr.y), footH: Math.round(fr.height), footBottom: Math.round(fr.bottom), kids: Array.from(f.children).map((c) => ({ tag: c.tagName, h: Math.round(c.getBoundingClientRect().height), y: Math.round(c.getBoundingClientRect().y) })) }; });
          const ann = document.getElementById('ovAnnText');
          const annToggle = document.getElementById('ovAnnToggle');
          return {
            nav: r(document.getElementById('admNav')),
            navItems, groups,
            hintDisplay: hint ? getComputedStyle(hint).display : null, hintText: hint ? hint.textContent : '',
            navGroupsScrollW: groupsBox ? groupsBox.scrollWidth : 0, navGroupsClientW: groupsBox ? groupsBox.clientWidth : 0,
            header: { h: Math.round(document.querySelector('.owner-ov-head').getBoundingClientRect().height), buttons: Array.from(document.querySelectorAll('.owner-ov-head button')).map((b) => b.id), actionsRow: !!document.querySelector('.owner-ov-actions') },
            overviewH: Math.round(document.getElementById('tabOverview').getBoundingClientRect().height),
            kpis, panels,
            postsTotal: document.getElementById('ovPostsTotal').textContent, postsSplit: document.getElementById('ovPostsSplit').textContent,
            annEnabled: document.getElementById('ovAnnEnabled').textContent, annLevel: document.getElementById('ovAnnLevel').textContent, annMeta: document.getElementById('ovAnnMeta').textContent,
            msgNum: document.getElementById('ovMsgNum').textContent, msgCount: document.getElementById('ovMsgCount').textContent, msgItems: document.querySelectorAll('#ovMsgList li').length,
            hpTotal: document.getElementById('ovHpTotal').textContent, hpToday: document.getElementById('ovHpToday').textContent, hpItems: document.querySelectorAll('#ovHpList li').length,
            updated: document.getElementById('ovUpdatedAt').textContent,
            annText: { text: ann.textContent, h: Math.round(ann.getBoundingClientRect().height), scrollH: ann.scrollHeight, clientH: ann.clientHeight, expanded: ann.classList.contains('is-expanded') },
            annToggle: { hidden: annToggle.hidden, expanded: annToggle.getAttribute('aria-expanded'), text: annToggle.textContent },
            idsPresent: ['ovNewPostBtn', 'ovGoPosts', 'ovEditAnnBtn', 'ovGoAnn', 'ovMessagesBtn', 'ovGoMessages', 'ownerToolHoneypot', 'ovRefreshBtn'].every((id) => !!document.getElementById(id)),
            overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            bodyDark: document.body.classList.contains('dark-mode'),
            theme: document.documentElement.getAttribute('data-theme')
          };
        });
        assert.equal(info.bodyDark, theme === 'dark'); assert.equal(info.theme, theme);
        // 导航：顺序/分组/标签/样式/触摸高度/当前页高亮。
        assert.deepEqual(info.navItems.map((i) => i.key), expectedKeys, '导航 11 项 key 顺序不变');
        assert.deepEqual(info.navItems.map((i) => i.href), ['/owner/', '/owner/?tab=posts', '/owner/?tab=ann', '/owner/?tab=messages', '/owner/?tab=people', '/games/admin.html', '/owner/honeypot.html', '/owner/?tab=visits', '/owner/?tab=requests', '/owner/?tab=security', '/owner/?tab=tokens'], 'href 不变');
        assert.deepEqual(info.groups.map((g) => ({ label: g.label, keys: g.keys })), expectedGroups, '五组标签与成员');
        assert.equal(new Set(info.navItems.map((i) => i.h)).size, 1, '导航按钮应统一高度：' + info.navItems.map((i) => i.h).join(','));
        assert.ok(info.navItems.every((i) => i.h >= 40), '导航触控高度 ≥40');
        assert.equal(info.navItems.find((i) => i.current).key, 'overview');
        for (let i = 1; i < info.groups.length; i++) assert.equal(info.groups[i].borderLeft, '1px', '组间应有细分隔线：' + info.groups[i].label);
        if (tag === 'desktop') {
          assert.equal(info.hintDisplay, 'none', '桌面隐藏滑动提示');
          assert.ok(info.navGroupsScrollW <= info.navGroupsClientW + 1, '桌面分组一行完整显示，不滚动');
          assert.ok(info.nav.h <= 82, '桌面导航高度紧凑');
        } else {
          // 作为弹性子项时 inline-flex 会被计算为 flex；两种都表示可见。
          assert.ok(info.hintDisplay === 'inline-flex' || info.hintDisplay === 'flex', '手机应显示滑动提示：' + info.hintDisplay); assert.match(info.hintText, /左右滑动查看更多/);
          assert.ok(info.navGroupsScrollW > info.navGroupsClientW, '手机分组区可横向滚动');
          assert.ok(info.nav.h <= 130, '手机导航高度受控');
        }
        // 总览：紧凑标题栏、KPI 等高、下方三卡等高与底部对齐。
        assert.deepEqual(info.header.buttons, ['ovRefreshBtn'], '标题栏只保留刷新按钮');
        assert.equal(info.header.actionsRow, false, '不再有旧的动作按钮行');
        assert.ok(info.header.h <= (tag === 'desktop' ? 70 : 112), '标题栏紧凑：' + info.header.h);
        assert.match(info.updated, /最后更新：\d{2}:\d{2}:\d{2}/);
        assert.equal(info.kpis.length, 4);
        assert.deepEqual(info.kpis.map((k) => k.id), ['ovCardPosts', 'ovCardAnn', 'ovCardMessages', 'ovCardHoneypot']);
        if (tag === 'desktop') {
          assert.equal(new Set(info.kpis.map((k) => k.y)).size, 1, '桌面 KPI 同一行');
          assert.equal(new Set(info.kpis.map((k) => k.h)).size, 1, '桌面 KPI 等高');
          assert.ok(info.kpis[0].h <= 180, 'KPI 高度紧凑：' + info.kpis[0].h);
          assert.equal(new Set(info.panels.map((p) => p.y)).size, 1, '桌面下方三卡同一行');
          assert.equal(new Set(info.panels.map((p) => p.h)).size, 1, '桌面下方三卡等高');
          assert.ok(info.panels[0].h <= 230, '下方内容卡高度受控：' + info.panels[0].h);
          assert.equal(new Set(info.panels.map((p) => p.footY)).size, 1, '三张内容卡底部按钮对齐：' + JSON.stringify(info.panels));
          assert.ok(info.overviewH <= 700, '总览整体高度明显压缩：' + info.overviewH);
        } else {
          assert.equal(info.kpis.length, 4);
          assert.equal(info.kpis[0].y, info.kpis[1].y, '手机首行两个 KPI 同行');
          assert.equal(info.kpis[2].y, info.kpis[3].y, '手机第二行两个 KPI 同行');
          assert.equal(info.kpis[0].h, info.kpis[1].h); assert.equal(info.kpis[2].h, info.kpis[3].h);
          assert.ok(info.panels[0].y < info.panels[1].y && info.panels[1].y < info.panels[2].y, '手机下方内容单列');
        }
        assert.equal(info.overflowX, 0, '页面不得横向溢出');
        // 真实数据状态与摘要。
        assert.equal(info.postsTotal, '5'); assert.match(info.postsSplit, /已发布 4/); assert.match(info.postsSplit, /草稿 1/);
        assert.equal(info.annEnabled, '已启用'); assert.equal(info.annLevel, '公告'); assert.match(info.annMeta, /全站 · 链接 0 条 · 更新于 /);
        assert.equal(info.msgNum, '4'); assert.match(info.msgCount, /最近一条 \d{4}\/\d{2}\/\d{2}/); assert.equal(info.msgItems, 3);
        assert.equal(info.hpTotal, '11'); assert.equal(info.hpToday, '0'); assert.equal(info.hpItems, 3);
        assert.equal(info.idsPresent, true, '旧快捷按钮 id 全部保留可用');
        // 公告正文：DOM 保存完整文本，默认 CSS 限制 3 行，可展开/收起。
        assert.ok(info.annText.text.length > 120, '公告完整文本写入 DOM（不再截成 120 字）');
        assert.equal(info.annText.expanded, false);
        assert.ok(info.annText.clientH < info.annText.scrollH, '默认应被 3 行裁切');
        assert.equal(info.annToggle.hidden, false, '长公告显示展开按钮');
        assert.equal(info.annToggle.expanded, 'false'); assert.equal(info.annToggle.text, '展开全文');
        await page.locator('#ovAnnToggle').click();
        let after = await page.evaluate(() => ({ expanded: document.getElementById('ovAnnText').classList.contains('is-expanded'), h: Math.round(document.getElementById('ovAnnText').getBoundingClientRect().height), aria: document.getElementById('ovAnnToggle').getAttribute('aria-expanded'), text: document.getElementById('ovAnnToggle').textContent }));
        assert.equal(after.expanded, true); assert.equal(after.aria, 'true'); assert.equal(after.text, '收起');
        assert.ok(after.h > info.annText.clientH, '展开后正文高度增加');
        await page.locator('#ovAnnToggle').click();
        after = await page.evaluate(() => ({ expanded: document.getElementById('ovAnnText').classList.contains('is-expanded'), aria: document.getElementById('ovAnnToggle').getAttribute('aria-expanded'), text: document.getElementById('ovAnnToggle').textContent }));
        assert.equal(after.expanded, false); assert.equal(after.aria, 'false'); assert.equal(after.text, '展开全文');
        // 快捷入口：点击「管理文章」切到文章标签；再点导航「总览」返回；setActive 公开接口仍可用。
        await page.locator('#ovGoPosts').click();
        await page.waitForSelector('#tabPosts:not([hidden])', { timeout: 4000 });
        await page.locator('a.adm-nav-item[data-nav="overview"]').click();
        await page.waitForSelector('#tabOverview:not([hidden])', { timeout: 4000 });
        const active = await page.evaluate(() => { window.OwnerAdminNav.setActive('tokens'); return document.querySelector('a.adm-nav-item[data-nav="tokens"]').getAttribute('aria-current'); });
        assert.equal(active, 'page', 'OwnerAdminNav.setActive 仍可高亮');
        assert.equal(await page.evaluate(() => window.OwnerAdminNav.items.length), 11, 'OwnerAdminNav.items 仍返回 11 项');
        assert.deepEqual(errors, [], `${tag} ${theme} 页面报错：` + errors.join(' | '));
      } finally { await ctx.close(); }
    }
  }
});

test('浏览器：总览空数据与接口失败状态保留、内容不撑爆', { skip: !PW, timeout: 120000 }, async () => {
  // 空数据。
  {
    const { ctx, page, errors } = await openPage('/owner/', { viewport: VP.desktop, theme: 'dark', stub: ownerStub({ mode: 'empty' }) });
    try {
      await page.waitForSelector('#ownerWork:not([hidden])', { timeout: 10000 });
      await page.waitForFunction(() => ['ovPostsState', 'ovAnnState', 'ovMessagesState', 'ovHpState'].every((id) => document.getElementById(id).getAttribute('data-state') === 'ok'), null, { timeout: 10000 });
      const st = await page.evaluate(() => ({
        posts: document.getElementById('ovPostsTotal').textContent,
        annEnabled: document.getElementById('ovAnnEnabled').textContent,
        toggleHidden: document.getElementById('ovAnnToggle').hidden,
        msgNum: document.getElementById('ovMsgNum').textContent,
        msgEmpty: (document.querySelector('#ovMsgList .owner-ov-empty') || {}).textContent || '',
        hpTotal: document.getElementById('ovHpTotal').textContent,
        hpEmpty: (document.querySelector('#ovHpList .owner-ov-empty') || {}).textContent || '',
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
      }));
      assert.equal(st.posts, '0'); assert.equal(st.annEnabled, '未启用'); assert.equal(st.toggleHidden, true);
      assert.equal(st.msgNum, '0'); assert.match(st.msgEmpty, /还没有留言/); assert.equal(st.hpTotal, '0'); assert.match(st.hpEmpty, /还没有捕获记录/);
      assert.equal(st.overflowX, 0);
      assert.deepEqual(errors, [], '空数据页面报错：' + errors.join(' | '));
    } finally { await ctx.close(); }
  }
  // 四个数据接口 500：各状态块显示「读取失败」，列表显示占位说明，不出现假数据。
  {
    const { ctx, page, errors } = await openPage('/owner/', { viewport: VP.mobile, theme: 'light', stub: ownerStub({ mode: 'error' }) });
    try {
      await page.waitForSelector('#ownerWork:not([hidden])', { timeout: 10000 });
      await page.waitForFunction(() => ['ovPostsState', 'ovAnnState', 'ovMessagesState', 'ovHpState'].every((id) => document.getElementById(id).getAttribute('data-state') === 'error'), null, { timeout: 10000 });
      const st = await page.evaluate(() => ({
        states: ['ovPostsState', 'ovAnnState', 'ovMessagesState', 'ovHpState'].map((id) => document.getElementById(id).textContent),
        postsMeta: document.getElementById('ovPostsMeta').textContent,
        msgNum: document.getElementById('ovMsgNum').textContent,
        msgPlaceholder: (document.querySelector('#ovMsgList .owner-ov-empty') || {}).textContent || '',
        hpPlaceholder: (document.querySelector('#ovHpList .owner-ov-empty') || {}).textContent || '',
        annToggleHidden: document.getElementById('ovAnnToggle').hidden,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
      }));
      assert.deepEqual(st.states, ['读取失败', '读取失败', '读取失败', '读取失败']);
      assert.match(st.postsMeta, /模拟接口失败/);
      assert.equal(st.msgNum, '—'); assert.match(st.msgPlaceholder, /没有加载出来/); assert.match(st.hpPlaceholder, /没有加载出来/);
      assert.equal(st.annToggleHidden, true);
      assert.equal(st.overflowX, 0);
      assert.deepEqual(errors, [], '错误态页面报错：' + errors.join(' | '));
    } finally { await ctx.close(); }
  }
});
