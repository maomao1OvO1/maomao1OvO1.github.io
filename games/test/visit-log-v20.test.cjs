// 运行：node --test-isolation=none --test games/test/visit-log-v20.test.cjs
/* ============================================================================
   文件：games/test/visit-log-v20.test.cjs —— 2026-12-31 访问记录统计状态/超时/重试（浏览器）
   【钉住】
     1) 统计 pending 时卡片显示“读取中…”且不出现“—”，下方写“正在读取统计，后端可能正在唤醒…”；
     2) 网络错误/5xx 自动重试一次，重试期间仍是“读取中…”；第二次成功显示数字与安全概览；
     3) 两次失败/超时后才显示“读取失败”和“统计读取失败，可点刷新数据重试”；刷新按钮保留且可再试；
     4) 401/403 只显示现有登录/权限提示，不自动重试（stats 请求数保持 1）；
     5) list 成功而 stats 失败时，访问记录列表仍正常显示；
     6) 只替换浏览器内 fetch 桩，不联网、不写真实 Firestore/访问日志、不触碰真实账号。
   【运行】Playwright 缺失时自动 skip；测试用 404 页 + 真实 owner/visit-log.js?v=5。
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
const PORT = Number(process.env.G20_VISIT_PORT || 3296);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function startServer() {
  // 本机静态文件服务器：只读仓库文件供 404 页和 visit-log.js 加载；不写磁盘、不联网。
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
test.after(async () => { if (browser) { try { await browser.close(); } catch (e) {} } if (server && server.srv) await new Promise((r) => server.srv.close(r)); });
// 创建浏览器上下文与页面；参数 clock 为 true 时安装 Playwright 假时钟；返回 {context,page,errors}。
async function makeEnv(clock) {
  if (!browser) browser = await PW.firefox.launch({ headless: true });
  if (!server) server = await startServer();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN', serviceWorkers: 'block' });
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(server.base + '/') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (clock) await page.clock.install({ time: new Date('2026-12-31T12:00:00+08:00') });
  return { context, page, errors };
}
// 在 404 页里搭最小站长/身份桩并注入真实 visit-log.js：参数 page、statsBehavior 字符串。
// statsBehavior: ok（成功）/ hang（挂起）/ network-once（首次网络错误后成功）/ http500-twice（两次 500 后失败）/ auth-401 / auth-403。
// 返回 script onload 后的 Promise；所有网络请求只有 list/stats 被桩替换，其它外部请求已被 route 阻止。
async function setup(page, statsBehavior) {
  await page.goto(server.base + '/404.html', { waitUntil: 'load', timeout: 60000 });
  await page.evaluate((behavior) => {
    window.__statsCalls = 0;
    window.__listCalls = 0;
    window.__statsBehavior = behavior;
    window.__statsResolve = null;
    const user = { uid: 'u1', email: 'owner@example.com', emailVerified: true, getIdToken: function () { return Promise.resolve('tok'); } };
    window.MMOwner = { isOwner: function (u) { return !!(u && u.uid === 'u1' && u.emailVerified === true); }, onChange: function (cb) { setTimeout(function () { cb(true, user); }, 0); } };
    window.firebase = { auth: function () { return { currentUser: user }; } };
    const item = { id: 'v1', tsMs: Date.now(), time: new Date().toISOString(), ip: '1.2.3.4', riskLevel: 'normal', riskReasons: [], type: 'visit', client: { page: { pathname: '/', title: '首页', type: 'page' }, browser: { browser: 'Firefox', os: 'Linux', deviceType: 'desktop' } }, ua: { deviceType: 'desktop' } };
    const statsData = { today: 2, todayUniqueIps: 1, total: 5, retentionDays: 90, suspiciousToday: 0, highRiskToday: 0, mediumRiskToday: 0, lowRiskToday: 0, honeypotHitsToday: 0, securityEvents: [], topSuspiciousIps: [], topPages: [{ name: '/', count: 2 }], topReferrers: [], topDevices: [], topBrowsers: [], topOs: [], topCountries: [], sampled: 2 };
    window.fetch = function (url) {
      const u = String(url);
      if (u.includes('/api/visit-log/list')) {
        window.__listCalls++;
        return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ items: [item], nextCursor: null }); } });
      }
      if (u.includes('/api/visit-log/stats')) {
        window.__statsCalls++;
        const n = window.__statsCalls;
        if (window.__statsBehavior === 'hang') return new Promise(function (resolve) { window.__statsResolve = resolve; });
        if (window.__statsBehavior === 'network-once') return n === 1 ? Promise.reject(new TypeError('network down')) : Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(statsData); } });
        if (window.__statsBehavior === 'http500-twice') return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); } });
        if (window.__statsBehavior === 'auth-401') return Promise.resolve({ ok: false, status: 401, json: function () { return Promise.resolve({}); } });
        if (window.__statsBehavior === 'auth-403') return Promise.resolve({ ok: false, status: 403, json: function () { return Promise.resolve({}); } });
        return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(statsData); } });
      }
      return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({}); } });
    };
    const root = document.createElement('div'); root.setAttribute('data-visit-log', ''); root.id = 'testVisitLog'; document.body.prepend(root);
    window.__vlLoaded = false;
    const sc = document.createElement('script'); sc.src = '/owner/visit-log.js?v=5'; sc.onload = function () { window.__vlLoaded = true; }; document.body.appendChild(sc);
  }, statsBehavior);
  await page.waitForFunction(() => window.__vlLoaded === true && !!window.MMVisitLog, null, { timeout: 20000 });
  await page.waitForTimeout(30);
  await page.evaluate(() => window.MMVisitLog.activate());
}
// 读取统计区可见文案：卡片值数组、提示文本、是否出现横线、列表首个记录是否仍在。
async function snapshot(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('#vlStatsCards .vl-stat-num')].map((e) => e.textContent);
    const text = (document.getElementById('vlStatsCards')?.textContent || '') + '\n' + (document.getElementById('vlBreakdowns')?.textContent || '') + '\n' + (document.querySelector('.vl-hint')?.textContent || '');
    return { cards, text, dash: cards.some((v) => v.includes('—')), item: !!document.querySelector('.vl-item'), count: document.querySelectorAll('.vl-item').length, statsCalls: window.__statsCalls, listCalls: window.__listCalls, notice: document.getElementById('vlNotice')?.textContent || '' };
  });
}
test('浏览器：list 成功但 stats pending 时列表仍显示，统计卡片为“读取中…”而非横线', async (t) => {
  if (!PW) { t.skip('Playwright 不可用'); return; }
  const e = await makeEnv();
  try {
    await setup(e.page, 'hang');
    await e.page.waitForSelector('.vl-item', { timeout: 15000 });
    // stats 请求挂起：不能显示横线；等待统计区进入 loading 文案
    for (let i = 0; i < 30; i++) { if ((await snapshot(e.page)).cards.includes('读取中…')) break; await sleep(50); }
    const s = await snapshot(e.page);
    assert.equal(s.item, true, 'list 成功时列表必须显示');
    assert.equal(s.statsCalls, 1);
    assert.equal(s.dash, false, '加载中不能有横线 —');
    assert.ok(s.cards.length >= 7 && s.cards.every((v) => v === '读取中…'), '统计卡应全为读取中…: ' + JSON.stringify(s.cards));
    assert.match(s.text, /正在读取统计，后端可能正在唤醒/);
    assert.ok(!s.text.includes('—'), '统计区看不到横线');
    assert.deepEqual(e.errors, []);
  } finally { await e.context.close(); }
});

test('浏览器：stats 首次网络错误自动重试一次，重试期间仍读取中，成功后显示数据', async (t) => {
  if (!PW) { t.skip('Playwright 不可用'); return; }
  const e = await makeEnv();
  try {
    await setup(e.page, 'network-once');
    await e.page.waitForSelector('.vl-item', { timeout: 15000 });
    // 首次被拒后、800ms 重试前，应保持 loading 且出现自动重试提示；若已快速重试成功也可接受（只要求最终成功且请求两次）
    await e.page.waitForFunction(() => window.__statsCalls >= 1, null, { timeout: 10000 });
    let sawRetryLoading = false;
    for (let i = 0; i < 30; i++) {
      const s = await snapshot(e.page);
      if (s.cards.every((v) => v === '读取中…') && /正在自动重试/.test(s.text)) { sawRetryLoading = true; assert.equal(s.dash, false); break; }
      if (s.cards.includes('2')) break; // 重试已成功
      await sleep(40);
    }
    await e.page.waitForFunction(() => document.getElementById('vlToday')?.textContent === '2', null, { timeout: 15000 });
    const s = await snapshot(e.page);
    assert.equal(s.statsCalls, 2, '网络错误只自动重试一次（首次 + 1 次重试）');
    assert.equal(s.item, true, '统计重试不影响列表');
    assert.equal(await e.page.evaluate(() => document.getElementById('vlTotal')?.textContent), '5');
    assert.equal(s.dash, false);
    assert.ok(sawRetryLoading || s.cards.includes('2'), '重试期间保持读取中后成功');
    assert.deepEqual(e.errors, []);
  } finally { await e.context.close(); }
});

test('浏览器：stats 连续 5xx 重试一次后显示读取失败与可重试提示，刷新后成功', async (t) => {
  if (!PW) { t.skip('Playwright 不可用'); return; }
  const e = await makeEnv();
  try {
    await setup(e.page, 'http500-twice');
    await e.page.waitForSelector('.vl-item', { timeout: 15000 });
    await e.page.waitForFunction(() => document.querySelector('.vl-stat-num')?.textContent === '读取失败', null, { timeout: 15000 });
    const s = await snapshot(e.page);
    assert.equal(s.statsCalls, 2, '5xx 只重试一次');
    assert.ok(s.cards.every((v) => v === '读取失败'), '失败统计卡应全为读取失败: ' + JSON.stringify(s.cards));
    assert.match(s.text, /统计读取失败，可点刷新数据重试/);
    assert.equal(s.dash, false);
    assert.equal(s.item, true, 'stats 失败时 list 仍显示');
    // 等待超过重试间隔，确认没有无限重试
    await sleep(1000);
    assert.equal(await e.page.evaluate(() => window.__statsCalls), 2, '失败后不应继续自动重试');
    // 保留刷新入口：切换成功桩后点刷新数据
    await e.page.evaluate(() => { window.__statsBehavior = 'ok'; window.__statsCalls = 0; });
    assert.equal(await e.page.locator('#vlRefresh').isEnabled(), true, '刷新按钮应可用');
    await e.page.locator('#vlRefresh').click();
    await e.page.waitForFunction(() => document.getElementById('vlToday')?.textContent === '2', null, { timeout: 15000 });
    assert.equal(await e.page.evaluate(() => window.__statsCalls), 1, '手动刷新后成功请求');
    assert.match((await snapshot(e.page)).text, /概览由今日与最近样本统计/);
    assert.deepEqual(e.errors, []);
  } finally { await e.context.close(); }
});

test('浏览器：stats 401/403 不自动重试，走现有登录/权限提示', async (t) => {
  if (!PW) { t.skip('Playwright 不可用'); return; }
  for (const behavior of ['auth-401', 'auth-403']) {
    const e = await makeEnv();
    try {
      await setup(e.page, behavior);
      await e.page.waitForFunction(() => window.__statsCalls === 1 && /登录|权限/.test((document.getElementById('vlNotice')?.textContent || '') + (document.getElementById('vlEmpty')?.textContent || '')), null, { timeout: 15000 });
      await sleep(1400);
      const s = await snapshot(e.page);
      assert.equal(s.statsCalls, 1, behavior + ' 不应自动重试');
      assert.equal(s.statsCalls, await e.page.evaluate(() => window.__statsCalls));
      assert.equal(s.dash, false);
      assert.match(s.text, /统计读取失败，可点刷新数据重试/);
      assert.ok(/登录状态已过期|当前账号没有查看访问记录的权限/.test(s.notice), behavior + ' 应保留现有登录/权限提示');
      assert.deepEqual(e.errors, []);
    } finally { await e.context.close(); }
  }
});

test('浏览器（假时钟）：stats 两次 90 秒超时后才进入 error，且重试一次', async (t) => {
  if (!PW) { t.skip('Playwright 不可用'); return; }
  const e = await makeEnv(true);
  try {
    await setup(e.page, 'hang');
    await e.page.clock.runFor(2);
    await sleep(80);
    // 首次 stats 开始时挂起；推进 90000ms 触发第一次超时，再走 800ms 重试延迟
    assert.equal(await e.page.evaluate(() => window.__statsCalls), 1);
    await e.page.clock.runFor(90000);
    await sleep(80);
    await e.page.clock.runFor(800);
    await sleep(80);
    assert.equal(await e.page.evaluate(() => window.__statsCalls), 2, '首次超时后应自动重试一次');
    let s = await snapshot(e.page);
    assert.ok(s.cards.every((v) => v === '读取中…'), '重试期间仍是读取中: ' + JSON.stringify(s.cards));
    assert.match(s.text, /正在自动重试|正在读取统计，后端可能正在唤醒/);
    await e.page.clock.runFor(90000);
    await sleep(100);
    await e.page.waitForFunction(() => document.querySelector('.vl-stat-num')?.textContent === '读取失败', null, { timeout: 15000 });
    s = await snapshot(e.page);
    assert.equal(s.statsCalls, 2, '第二次超时后不再重试');
    assert.match(s.text, /统计读取失败，可点刷新数据重试/);
    assert.equal(s.dash, false);
    assert.deepEqual(e.errors, []);
  } finally { await e.context.close(); }
});
