// 运行：node --test-isolation=none --test games/test/owner-edge-log.test.cjs
/* ============================================================================
   文件：games/test/owner-edge-log.test.cjs —— 站长中心「全量请求」面板与站长业务 API 迁移（浏览器）
   【钉住】
     1) 全量请求面板只在真实站长切到「全量请求」标签后懒加载（接口 /api/edge-log/list、/api/edge-log/stats）；
        筛选、分页、采样提示、空结果、403/503 错误状态正常；所有日志字段用 textContent 渲染，不执行 HTML/脚本。
     2) 普通用户、未登录用户不会看到工作台，也不会发出 edge-log 请求。
     3) 站长中心文章（读列表/保存/删除）与公告（读/保存）全部改走 /api/owner/blog/*、/api/owner/announcement/*，
        请求带 Bearer ID Token，请求体只含白名单字段；全程不直连 Firestore。
   【运行】node --test-isolation=none --test games/test/owner-edge-log.test.cjs；Playwright 缺失自动 skip。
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
const PORT = Number(process.env.OEL_PORT || 3199);

function startServer() {
  const srv = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); return res.end('bad'); }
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
let browser = null, server = null;

/* 页面初始化桩：Firebase Auth 身份可配置（owner/normal/anon）；fetch 只记录后台 API 调用并按路径返回可控 JSON。 */
function appStub(opts) {
  opts = opts || {};
  const seed = {
    mode: opts.mode || 'owner',
    posts: opts.posts || [],
    ann: opts.ann || null,
    scoreRows: opts.scoreRows || [],
    vipNames: opts.vipNames || []
  };
  return `(function(){
    var seed = ${JSON.stringify(seed)};
    window.__calls = [];
    window.__posts = seed.posts;
    window.__ann = seed.ann;
    window.__scoreRows = seed.scoreRows;
    window.__vipNames = seed.vipNames;
    window.__edgeQueue = [];
    window.__edgeStatsQueue = [];
    window.__edgeStats = { total: 0, representedTotal: 0, sampled: false };
    window.__xss = undefined;
    var ownerUid = '33IOWRVpxVVJ7G8j5YI3DWdUjUE2';
    window.__ownerUid = ownerUid;
    window.__ownerUser = { uid: ownerUid, email: 'owner@example.test', emailVerified: true, displayName: '站长', providerData: [], getIdToken: function(){ return Promise.resolve('browser-id-token'); } };
    window.__normalUser = { uid: 'normal-user-uid', email: 'normal@example.test', emailVerified: true, displayName: '普通用户', providerData: [], getIdToken: function(){ return Promise.resolve('normal-id-token'); } };
    var user = seed.mode === 'owner' ? window.__ownerUser : (seed.mode === 'normal' ? window.__normalUser : null);
    var cbs = [];
    var auth = {
      currentUser: user,
      onAuthStateChanged: function(cb){ cbs.push(cb); setTimeout(function(){ cb(user); }, 0); },
      signOut: function(){ auth.currentUser = null; user = null; cbs.forEach(function(cb){ cb(null); }); return Promise.resolve(); }
    };
    window.__emitAuth = function(u){ user = u; auth.currentUser = u; cbs.forEach(function(cb){ cb(u); }); };
    function respond(status, obj){ return Promise.resolve({ ok: status < 400, status: status, text: function(){ return Promise.resolve(JSON.stringify(obj)); }, json: function(){ return Promise.resolve(obj); } }); }
    window.fetch = function(url, options){
      var u = String(url); var method = (options && options.method) || 'GET';
      var body = null; try { body = options && options.body ? JSON.parse(options.body) : null; } catch(e) {}
      var p = u.replace(/^https?:\\/\\/[^/]+/, '');
      window.__calls.push({ path: p, method: method, body: body, auth: options && options.headers && options.headers.Authorization, url: u });
      if (p === '/api/owner/blog/list') return respond(200, { ok: true, posts: window.__posts.map(function(x){ return Object.assign({}, x); }) });
      if (p === '/api/owner/blog/save') {
        var now = Date.now();
        var old = window.__posts.filter(function(x){ return x.id === body.slug; })[0];
        var item = Object.assign({}, body, { id: body.slug, createdAt: old ? old.createdAt : now, updatedAt: now });
        window.__posts = window.__posts.filter(function(x){ return x.id !== body.slug; });
        window.__posts.push(item);
        return respond(200, { ok: true, slug: body.slug });
      }
      if (p === '/api/owner/blog/delete') {
        window.__posts = window.__posts.filter(function(x){ return x.id !== body.slug; });
        return respond(200, { ok: true, slug: body.slug });
      }
      if (p === '/api/owner/announcement/get') {
        return window.__ann ? respond(200, { ok: true, exists: true, announcement: window.__ann }) : respond(200, { ok: true, exists: false });
      }
      if (p === '/api/owner/announcement/save') {
        window.__ann = Object.assign({}, body, { updatedAt: Date.now() });
        return respond(200, { ok: true, announcement: window.__ann });
      }
      if (p === '/api/edge-log/list') {
        if (!window.__edgeQueue.length) return respond(200, { ok: true, rows: [], hasMore: false, sampledRows: 0 });
        var r = window.__edgeQueue.shift();
        return respond(r.status || 200, r.body || {});
      }
      if (p === '/api/edge-log/stats') {
        if (window.__edgeStatsQueue.length) { var sr = window.__edgeStatsQueue.shift(); return respond(sr.status || 200, sr.body || {}); }
        return respond(200, Object.assign({ ok: true }, window.__edgeStats));
      }
      if (p === '/api/feedback/list') return respond(200, { ok: true, messages: [] });
      if (p === '/api/honeypot/stats') return respond(200, { ok: true, total: 0, today: 0, recent: [] });
      if (p === '/api/owner/nav') return respond(200, { ok: true, messages: 0, honeypot: 0, visits: 0 });
      if (p === '/api/owner/scores/list') return respond(200, { ok: true, rows: window.__scoreRows.slice(), truncated: false });
      if (p === '/api/owner/scores/upsert') {
        var oldRow = window.__scoreRows.filter(function(x){ return x.game === body.game && x.name === body.name; })[0];
        var rowId = oldRow ? oldRow.id : String(body.game) + '_' + String(body.name);
        window.__scoreRows = window.__scoreRows.filter(function(x){ return x.id !== rowId; });
        window.__scoreRows.push({ id: rowId, game: body.game, name: body.name, score: body.score, ts: Date.now() });
        return respond(200, { ok: true, id: rowId, created: !oldRow, score: body.score, ts: Date.now() });
      }
      if (p === '/api/owner/special/get') return respond(200, { ok: true, names: window.__vipNames.slice() });
      if (p === '/api/owner/special/save') { window.__vipNames = body.names.slice(); return respond(200, { ok: true, names: window.__vipNames.slice() }); }
      return respond(200, { ok: true });
    };
    window.firebase = {
      apps: [], initializeApp: function(){},
      auth: Object.assign(function(){ return auth; }, {}),
      firestore: function(){ throw new Error('Firestore SDK must not be used by owner pages'); }
    };
  })();`;
}

async function env(stub) {
  if (!browser) browser = await PW.firefox.launch({ headless: true });
  if (!server) server = await startServer();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN', serviceWorkers: 'block' });
  await context.addInitScript(stub);
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(server.base + '/') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [], natives = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::ERR|Failed to load resource|Cross-Origin|firestore\.googleapis|gstatic\.com/i.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', (d) => { natives.push(d.type() + ': ' + d.message()); d.dismiss().catch(() => {}); });
  return { context, page, errors, natives };
}
const realErrors = (errors) => errors.filter((e) => !/Cross-Origin|firestore\.googleapis|gstatic\.com|net::ERR|Failed to load resource/i.test(e));
test.after(async () => { if (browser) { try { await browser.close(); } catch (e) {} } if (server && server.srv) await new Promise((r) => server.srv.close(r)); });

const ROW_A = {
  ts_ms: 1735000000000, status: 200, duration_ms: 12.5, method: 'GET', scheme: 'https', host: 'maomaowang.top',
  path: '/<img src=x onerror="window.__xss=1">', query: 'a=1', ip: '1.2.3.4', country: 'CN', region_city: 'Beijing',
  as_organization: 'AS123 Example', asn: 123, colo: 'HKG', http_protocol: 'HTTP/2',
  ua: '<img src=x onerror="window.__xss=1">', referer: 'https://evil.test/?q=<b>x</b>', cache_status: 'HIT', tags: 'bot',
  cf_ray: 'abc-123-HKG', sample_interval: 2
};
const ROW_B = Object.assign({}, ROW_A, { ts_ms: 1735000001000, status: 404, method: 'POST', path: '/second-page', ip: '5.6.7.8', sample_interval: 1, tags: '' });

test('浏览器：全量请求面板懒加载、筛选/分页/采样/空/错误/未配置、XSS 文本化', { skip: !PW, timeout: 160000 }, async () => {
  const e = await env(appStub({ mode: 'owner' }));
  const p = e.page;
  await p.goto(server.base + '/owner/', { waitUntil: 'load' });
  await p.waitForSelector('#ownerWork:not([hidden])', { timeout: 10000 });
  await p.waitForSelector('a.adm-nav-item[data-nav="requests"]', { timeout: 8000 });

  // 未切到「全量请求」前不发 edge-log 请求，组件也不挂载。
  let edgeCalls = await p.evaluate(() => window.__calls.filter((c) => c.path.indexOf('/api/edge-log') === 0));
  assert.equal(edgeCalls.length, 0, '未切到全量请求标签前不得请求日志');
  assert.equal(await p.locator('[data-edge-log] .edge-log').count(), 0);

  // 准备三页响应：第一页 hasMore + 采样 + XSS 文本；第二页；返回第一页（用于上一页）。
  await p.evaluate(({ a, b }) => {
    window.__edgeStats = { total: 7, representedTotal: 9, sampled: true };
    window.__edgeQueue = [
      { status: 200, body: { ok: true, rows: [a], hasMore: true, sampledRows: 1 } },
      { status: 200, body: { ok: true, rows: [b], hasMore: false, sampledRows: 0 } },
      { status: 200, body: { ok: true, rows: [a], hasMore: true, sampledRows: 1 } }
    ];
  }, { a: ROW_A, b: ROW_B });
  await p.locator('a.adm-nav-item[data-nav="requests"]').click();
  await p.waitForFunction(() => {
    const s = document.querySelector('[data-edge-log] .edge-log-summary');
    return s && /命中 7 行/.test(s.textContent) && document.querySelectorAll('[data-edge-log] .edge-log-table tbody tr').length === 1;
  }, null, { timeout: 8000 });

  assert.equal(await p.locator('#tabRequests').isVisible(), true, '全量请求标签应显示');
  await p.waitForFunction(() => /采样/.test((document.querySelector('[data-edge-log] .edge-log-notice') || {}).textContent || ''));
  const firstState = await p.evaluate(() => {
    const root = document.querySelector('[data-edge-log]');
    return {
      calls: window.__calls.filter((c) => c.path.indexOf('/api/edge-log') === 0),
      xss: window.__xss,
      imgCount: root.querySelectorAll('img').length,
      text: root.textContent,
      notice: (root.querySelector('.edge-log-notice') || {}).textContent || '',
      summary: (root.querySelector('.edge-log-summary') || {}).textContent || ''
    };
  });
  const listCalls = firstState.calls.filter((c) => c.path === '/api/edge-log/list');
  const statsCalls = firstState.calls.filter((c) => c.path === '/api/edge-log/stats');
  assert.equal(listCalls.length, 1); assert.equal(statsCalls.length, 1);
  assert.equal(listCalls[0].auth, 'Bearer browser-id-token');
  assert.deepEqual(listCalls[0].body, { hours: 24, limit: 50, offset: 0 });
  assert.deepEqual(statsCalls[0].body, { hours: 24 }, '统计请求不得带 limit/offset');
  assert.equal(firstState.xss, undefined, '日志字段里的 HTML/脚本绝不能执行');
  assert.equal(firstState.imgCount, 0, '日志字段不得被解析成 HTML 元素');
  assert.ok(firstState.text.includes('<img src=x onerror="window.__xss=1">'), 'XSS 载荷应原样显示为纯文本');
  assert.match(firstState.summary, /命中 7 行/); assert.match(firstState.summary, /折算约 9 条/);
  assert.match(firstState.notice, /采样/);
  assert.match(firstState.text, /GET/); assert.match(firstState.text, /1\.2\.3\.4/); assert.match(firstState.text, /abc-123-HKG/);

  // 下一页 → offset 50；上一页 → offset 0。
  await p.locator('[data-edge-log] [data-el-next]').click();
  await p.waitForFunction(() => {
    const row = document.querySelector('[data-edge-log] .edge-log-table tbody tr');
    return row && /second-page/.test(row.textContent);
  }, null, { timeout: 5000 });
  let pageCalls = await p.evaluate(() => window.__calls.filter((c) => c.path === '/api/edge-log/list').map((c) => c.body));
  assert.deepEqual(pageCalls[pageCalls.length - 1], { hours: 24, limit: 50, offset: 50 });
  await p.locator('[data-edge-log] [data-el-prev]').click();
  await p.waitForFunction(() => {
    const row = document.querySelector('[data-edge-log] .edge-log-table tbody tr');
    return row && /1\.2\.3\.4/.test(row.textContent);
  }, null, { timeout: 5000 });
  pageCalls = await p.evaluate(() => window.__calls.filter((c) => c.path === '/api/edge-log/list').map((c) => c.body));
  assert.deepEqual(pageCalls[pageCalls.length - 1], { hours: 24, limit: 50, offset: 0 });

  // 填写全部筛选条件（每页 20）→ 请求体精确匹配；空结果状态与统计总数。
  await p.evaluate(() => {
    window.__edgeQueue.push({ status: 200, body: { ok: true, rows: [], hasMore: false, sampledRows: 0 } });
    window.__edgeStatsQueue.push({ status: 200, body: { ok: true, total: 0, representedTotal: 0, sampled: false } });
  });
  await p.fill('[data-edge-log] [data-el-ip]', '1.2.3.4');
  await p.fill('[data-edge-log] [data-el-path]', '/about');
  await p.fill('[data-edge-log] [data-el-ua]', 'Mozilla');
  await p.fill('[data-edge-log] [data-el-status]', '404');
  await p.selectOption('[data-edge-log] [data-el-method]', 'GET');
  await p.fill('[data-edge-log] [data-el-country]', 'cn');
  await p.fill('[data-edge-log] [data-el-tag]', 'bot');
  await p.selectOption('[data-edge-log] [data-el-limit]', '20');
  const beforeFilter = await p.evaluate(() => window.__calls.filter((c) => c.path === '/api/edge-log/list').length);
  await p.locator('[data-edge-log] [data-el-submit]').click();
  await p.waitForFunction(() => {
    const el = document.querySelector('[data-edge-log] .edge-log-empty');
    return el && !el.hidden;
  }, null, { timeout: 5000 });
  const filterState = await p.evaluate(() => ({
    lists: window.__calls.filter((c) => c.path === '/api/edge-log/list'),
    stats: window.__calls.filter((c) => c.path === '/api/edge-log/stats'),
    emptyText: document.querySelector('[data-edge-log] .edge-log-empty').textContent,
    tableHidden: document.querySelector('[data-edge-log] .edge-log-table-wrap').hidden,
    summary: document.querySelector('[data-edge-log] .edge-log-summary').textContent
  }));
  assert.equal(filterState.lists.length, beforeFilter + 1, '筛选只发一次列表请求');
  assert.deepEqual(filterState.lists[filterState.lists.length - 1].body, {
    hours: 24, ip: '1.2.3.4', path: '/about', ua: 'Mozilla', status: 404, method: 'GET', country: 'CN', tag: 'bot', limit: 20, offset: 0
  });
  assert.deepEqual(filterState.stats[filterState.stats.length - 1].body, {
    hours: 24, ip: '1.2.3.4', path: '/about', ua: 'Mozilla', status: 404, method: 'GET', country: 'CN', tag: 'bot'
  }, '统计请求只含筛选条件');
  assert.match(filterState.emptyText, /没有符合条件/);
  assert.equal(filterState.tableHidden, true);
  assert.match(filterState.summary, /命中 0 行/);

  // 本地非法参数：状态码非数字不发请求，直接显示中文提示。
  await p.fill('[data-edge-log] [data-el-status]', 'abc');
  const beforeBad = await p.evaluate(() => window.__calls.filter((c) => c.path === '/api/edge-log/list').length);
  await p.locator('[data-edge-log] [data-el-submit]').click();
  await p.waitForFunction(() => /状态码必须/.test((document.querySelector('[data-edge-log] .edge-log-notice') || {}).textContent || ''));
  assert.equal(await p.evaluate(() => window.__calls.filter((c) => c.path === '/api/edge-log/list').length), beforeBad, '非法状态码不得发请求');
  await p.fill('[data-edge-log] [data-el-status]', '');

  // 403 权限错误：清空表格并显示中文原因。
  await p.evaluate(() => { window.__edgeQueue.push({ status: 403, body: { error: '需要站长权限' } }); });
  await p.locator('[data-edge-log] [data-el-submit]').click();
  await p.waitForFunction(() => /没有权限/.test((document.querySelector('[data-edge-log] .edge-log-notice') || {}).textContent || ''));
  assert.equal(await p.locator('[data-edge-log] .edge-log-table-wrap').isHidden(), true);
  assert.equal(await p.locator('[data-edge-log] .edge-log-empty').isHidden(), true);

  // 503 未配置：给出明确配置提示，不显示任何凭据值。
  await p.evaluate(() => { window.__edgeQueue.push({ status: 503, body: { error: '全量请求日志查询未配置' } }); });
  await p.locator('[data-edge-log] [data-el-submit]').click();
  await p.waitForFunction(() => /未配置/.test((document.querySelector('[data-edge-log] .edge-log-notice') || {}).textContent || ''));
  const unconf = await p.locator('[data-edge-log] .edge-log-notice').innerText();
  assert.match(unconf, /未配置/); assert.match(unconf, /Render/);
  assert.ok(!/Bearer /.test(unconf) && !/CLOUDFLARE_AE_API_TOKEN=/.test(unconf));

  assert.deepEqual(e.natives, []);
  assert.deepEqual(realErrors(e.errors), [], '全量请求面板页面报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});

test('浏览器：普通用户/未登录用户不可用全量请求面板且不请求日志', { skip: !PW, timeout: 100000 }, async () => {
  for (const mode of ['normal', 'anon']) {
    const e = await env(appStub({ mode }));
    const p = e.page;
    await p.goto(server.base + '/owner/', { waitUntil: 'load' });
    await p.waitForTimeout(600);
    assert.equal(await p.locator('#ownerWork').isHidden(), true, mode + ' 不应显示站长工作台');
    assert.equal(await p.locator('[data-edge-log] .edge-log').count(), 0, mode + ' 不应挂载全量请求面板');
    const calls = await p.evaluate(() => window.__calls.filter((c) => c.path.indexOf('/api/edge-log') === 0));
    assert.equal(calls.length, 0, mode + ' 不得请求全量请求日志');
    assert.equal(await p.evaluate(() => { try { window.MMEdgeLog.activate(); return window.__calls.filter((c) => c.path.indexOf('/api/edge-log') === 0).length; } catch (err) { return -1; } }), 0, mode + ' 直接调用 activate 也不得请求日志');
    assert.deepEqual(e.natives, []);
    assert.deepEqual(realErrors(e.errors), [], mode + ' 页面报错：' + realErrors(e.errors).join(' | '));
    await e.context.close();
  }
});

test('浏览器：站长中心文章与公告改走后端 API（保存/删除/公告保存字段白名单，不直连 Firestore）', { skip: !PW, timeout: 160000 }, async () => {
  const posts = [
    { id: 'old-post', slug: 'old-post', title: '旧文章', type: 'article', date: '2026-12-01T10:00', tags: ['旧'], summary: '摘要', content: '正文内容', published: true, createdAt: 1700000000000, updatedAt: 1700000100000 },
    { id: 'draft-post', slug: 'draft-post', title: '草稿文章', type: 'essay', date: '2026-12-02T11:00', tags: [], summary: '', content: '草稿正文', published: false, createdAt: 1700000200000, updatedAt: 1700000300000 }
  ];
  const ann = { enabled: true, id: 'ann-1', text: '原公告', pages: 'all', links: [{ url: 'https://example.test/x', text: '详情' }], updatedAt: 1700000400000 };
  const e = await env(appStub({ mode: 'owner', posts, ann }));
  const p = e.page;
  await p.goto(server.base + '/owner/', { waitUntil: 'load' });
  await p.waitForSelector('#ownerWork:not([hidden])', { timeout: 10000 });
  await p.waitForFunction(() => document.querySelectorAll('#postsList .owner-post').length === 2, null, { timeout: 8000 });
  await p.waitForFunction(() => window.__calls.some((c) => c.path === '/api/owner/announcement/get'), null, { timeout: 5000 });

  let state = await p.evaluate(() => ({
    titles: Array.from(document.querySelectorAll('#postsList .owner-post-title')).map((n) => n.textContent),
    calls: window.__calls.slice()
  }));
  assert.ok(state.titles.includes('旧文章') && state.titles.includes('草稿文章'), '列表应包含已发布与草稿');
  const listCall = state.calls.find((c) => c.path === '/api/owner/blog/list');
  const annGetCall = state.calls.find((c) => c.path === '/api/owner/announcement/get');
  assert.equal(listCall.method, 'POST'); assert.equal(listCall.auth, 'Bearer browser-id-token'); assert.deepEqual(listCall.body, {});
  assert.equal(annGetCall.method, 'POST'); assert.equal(annGetCall.auth, 'Bearer browser-id-token'); assert.deepEqual(annGetCall.body, {});
  // site-shell.js 的公开公告读取（GET site_announcement/current）保持不变；文章与管理公告不得直连 Firestore。
  const firestoreWrites = (calls) => calls.filter((c) => /firestore\.googleapis/.test(c.url) && !(c.method === 'GET' && /site_announcement\/current/.test(c.url)));
  assert.equal(firestoreWrites(state.calls).length, 0, '文章/公告读取不得直连 Firestore');
  assert.ok(!state.calls.some((c) => /\/blog_posts/.test(c.url)), '文章列表不得来自 Firestore 直连');

  // 新建文章并发布：请求体只含白名单字段（无 createdAt/updatedAt），带 Bearer token。
  await p.locator('a.adm-nav-item[data-nav="posts"]').click();
  await p.waitForSelector('#tabPosts:not([hidden])', { timeout: 5000 });
  await p.locator('#newPostBtn').click();
  await p.waitForSelector('#postEditor:not([hidden])', { timeout: 5000 });
  await p.fill('#pTitle', '新文章标题');
  await p.fill('#pSlug', 'new-post-test');
  await p.fill('#pContent', '新文章正文');
  await p.fill('#pDate', '2027-01-02T10:30');
  await p.fill('#pSummary', '新摘要');
  await p.fill('#pTags', '测试, 标签');
  await p.selectOption('#pType', 'article');
  await p.fill('#pCover', 'https://example.test/cover.png');
  await p.locator('#publishBtn').click();
  await p.waitForFunction(() => window.__calls.some((c) => c.path === '/api/owner/blog/save'), null, { timeout: 5000 });
  await p.waitForSelector('#deleteBtn:not([hidden])', { timeout: 5000 });
  state = await p.evaluate(() => ({
    saves: window.__calls.filter((c) => c.path === '/api/owner/blog/save'),
    msg: document.getElementById('editorMsg').textContent,
    posts: window.__posts
  }));
  assert.equal(state.saves.length, 1);
  assert.equal(state.saves[0].auth, 'Bearer browser-id-token');
  assert.deepEqual(Object.keys(state.saves[0].body).sort(), ['content', 'cover', 'date', 'published', 'slug', 'summary', 'tags', 'title', 'type']);
  assert.deepEqual(state.saves[0].body.tags, ['测试', '标签']);
  assert.equal(state.saves[0].body.published, true); assert.equal(state.saves[0].body.slug, 'new-post-test');
  assert.equal(state.saves[0].body.date, '2027-01-02T10:30'); assert.equal(state.saves[0].body.cover, 'https://example.test/cover.png');
  assert.match(state.msg, /发布成功/);

  // 在编辑器内删除刚保存的文章：确认后只调一次 /api/owner/blog/delete，body 为 {slug}。
  await p.locator('#deleteBtn').click();
  await p.waitForSelector('#ownerDialog[open]', { timeout: 4000 });
  await p.locator('#dialogOk').click();
  await p.waitForFunction(() => window.__calls.some((c) => c.path === '/api/owner/blog/delete'), null, { timeout: 5000 });
  await p.waitForFunction(() => !window.__posts.some((x) => x.id === 'new-post-test'), null, { timeout: 5000 });
  await p.waitForFunction(() => document.getElementById('postEditor').hidden === true, null, { timeout: 5000 });
  state = await p.evaluate(() => ({
    dels: window.__calls.filter((c) => c.path === '/api/owner/blog/delete'),
    listCalls: window.__calls.filter((c) => c.path === '/api/owner/blog/list').length,
    emptyHidden: document.getElementById('postEditor').hidden
  }));
  assert.equal(state.dels.length, 1); assert.equal(state.dels[0].auth, 'Bearer browser-id-token'); assert.deepEqual(state.dels[0].body, { slug: 'new-post-test' });
  assert.ok(state.listCalls >= 2, '保存/删除后应重新读取列表');
  assert.equal(state.emptyHidden, true, '删除后应离开编辑器');

  // 公告：读取已回填；修改文字保存时只提交 enabled/id/text/pages/links，镜像字段与 updatedAt 由后端生成。
  await p.waitForSelector('a.adm-nav-item[data-nav="ann"]', { timeout: 5000 });
  await p.locator('a.adm-nav-item[data-nav="ann"]').click();
  await p.waitForSelector('#tabAnn:not([hidden])', { timeout: 5000 });
  assert.equal(await p.inputValue('#aText'), '原公告');
  assert.equal(await p.inputValue('#aId'), 'ann-1');
  await p.fill('#aText', '更新后的公告');
  await p.locator('#saveAnnBtn').click();
  await p.waitForFunction(() => window.__calls.some((c) => c.path === '/api/owner/announcement/save'), null, { timeout: 5000 });
  await p.waitForFunction(() => /公告已保存为/.test(document.getElementById('annMsg').textContent), null, { timeout: 5000 });
  state = await p.evaluate(() => ({
    saves: window.__calls.filter((c) => c.path === '/api/owner/announcement/save'),
    msg: document.getElementById('annMsg').textContent,
    calls: window.__calls
  }));
  assert.equal(state.saves.length, 1); assert.equal(state.saves[0].auth, 'Bearer browser-id-token');
  assert.deepEqual(state.saves[0].body, { enabled: true, id: 'ann-1', text: '更新后的公告', pages: 'all', links: [{ url: 'https://example.test/x', text: '详情' }] });
  assert.ok(!('level' in state.saves[0].body) && !('link' in state.saves[0].body) && !('linkText' in state.saves[0].body) && !('updatedAt' in state.saves[0].body), '不得越过白名单提交镜像/时间/等级字段');
  assert.match(state.msg, /公告已保存为普通公告/);
  assert.equal(firestoreWrites(state.calls).length, 0, '全流程不得直连 Firestore（公开公告 GET 除外）');
  assert.ok(!state.calls.some((c) => /\/blog_posts/.test(c.url)), '保存/删除不得直连 Firestore');

  assert.deepEqual(e.natives, []);
  assert.deepEqual(realErrors(e.errors), [], '站长中心页面报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});

test('浏览器：排行榜管理页改走后端 API（读成绩/呼吸灯、添加成绩、保存名单均带 Bearer ID Token）', { skip: !PW, timeout: 120000 }, async () => {
  const scoreRows = [
    { id: '2048_old', game: '2048', name: '老玩家', score: 128, ts: 1700000000000 },
    { id: '2048_old2', game: '2048', name: '另一玩家', score: 256, ts: 1700000100000 },
    { id: 'snake_other', game: 'snake', name: '蛇王', score: 88, ts: 1700000200000 }
  ];
  const e = await env(appStub({ mode: 'owner', scoreRows, vipNames: ['已有贵宾'] }));
  const p = e.page;
  await p.goto(server.base + '/games/admin.html', { waitUntil: 'load' });
  await p.waitForSelector('#panel', { state: 'visible', timeout: 10000 });
  await p.waitForFunction(() => document.querySelectorAll('#list .rowsc').length === 2 && document.querySelectorAll('#vipList .rowsc').length === 1, null, { timeout: 8000 });

  let state = await p.evaluate(() => ({
    calls: window.__calls,
    listText: document.getElementById('msg').textContent,
    vipText: document.getElementById('vipMsg').textContent
  }));
  const listCall = state.calls.find((c) => c.path === '/api/owner/scores/list');
  const vipGet = state.calls.find((c) => c.path === '/api/owner/special/get');
  assert.ok(listCall && vipGet, '应调用成绩列表与呼吸灯读取接口');
  assert.equal(listCall.method, 'POST'); assert.equal(listCall.auth, 'Bearer browser-id-token'); assert.deepEqual(listCall.body, {});
  assert.equal(vipGet.method, 'POST'); assert.equal(vipGet.auth, 'Bearer browser-id-token'); assert.deepEqual(vipGet.body, {});
  assert.match(state.listText, /共 2 条/, '只显示当前所选游戏（2048）的成绩');
  assert.match(state.vipText, /当前名单：1 人/);
  assert.ok(!state.calls.some((c) => /firestore\.googleapis/.test(c.url)), '排行榜管理页不得直连 Firestore REST');

  // 添加成绩：POST /api/owner/scores/upsert，带 Bearer token 与 {game,name,score}。
  await p.fill('#addName', '新玩家');
  await p.fill('#addScore', '88');
  await p.locator('button[onclick="addScore()"]').click();
  await p.waitForFunction(() => window.__calls.some((c) => c.path === '/api/owner/scores/upsert'), null, { timeout: 5000 });
  await p.waitForFunction(() => document.querySelectorAll('#list .rowsc').length === 3 && /共 3 条/.test(document.getElementById('msg').textContent), null, { timeout: 5000 });
  state = await p.evaluate(() => ({ calls: window.__calls, msg: document.getElementById('msg').textContent, rows: window.__scoreRows }));
  const upsert = state.calls.filter((c) => c.path === '/api/owner/scores/upsert');
  assert.equal(upsert.length, 1);
  assert.equal(upsert[0].auth, 'Bearer browser-id-token');
  assert.deepEqual(upsert[0].body, { game: '2048', name: '新玩家', score: 88 });
  assert.match(state.msg, /共 3 条/);
  assert.ok(state.rows.some((r) => r.name === '新玩家' && r.score === 88));

  // 呼吸灯名单：读取最新名单后整体保存，POST /api/owner/special/save 只带 {names} 与 Bearer token。
  await p.fill('#vipName', '新贵宾');
  await p.locator('button[onclick="addVip()"]').click();
  await p.waitForFunction(() => window.__calls.some((c) => c.path === '/api/owner/special/save'), null, { timeout: 5000 });
  await p.waitForFunction(() => document.querySelectorAll('#vipList .rowsc').length === 2, null, { timeout: 5000 });
  state = await p.evaluate(() => ({ calls: window.__calls, vip: window.__vipNames, vipText: document.getElementById('vipMsg').textContent }));
  const vipSave = state.calls.filter((c) => c.path === '/api/owner/special/save');
  assert.equal(vipSave.length, 1);
  assert.equal(vipSave[0].auth, 'Bearer browser-id-token');
  assert.deepEqual(vipSave[0].body, { names: ['已有贵宾', '新贵宾'] });
  assert.deepEqual(state.vip, ['已有贵宾', '新贵宾']);
  assert.match(state.vipText, /当前名单：2 人/);
  assert.ok(!state.calls.some((c) => /firestore\.googleapis/.test(c.url)), '管理页全流程不得直连 Firestore REST');

  assert.deepEqual(e.natives, []);
  assert.deepEqual(realErrors(e.errors), [], '排行榜管理页报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});
