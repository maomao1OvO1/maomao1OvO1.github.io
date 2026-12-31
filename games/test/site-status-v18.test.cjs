// 运行：node --test-isolation=none --test games/test/site-status-v18.test.cjs
/* ============================================================================
   文件：games/test/site-status-v18.test.cjs —— 2026-12-31 页脚真实站点状态（浏览器+静态）
   【钉住】
     1) 共享页脚新增“站点：检测中/在线/离线”，原“当前：live”模式标签保留；status.json 是静态文件且不进 SW CORE；
     2) 探针只发 HEAD /status.json?t=…，cache:no-store、credentials:omit；首检在页面 load 后；
     3) 5 秒超时算一次失败；连续失败 2 次才离线；成功一次清零；在线 60s / 离线 30s 复查；
     4) 页面隐藏时暂停下一次计时，回到前台立即检查；同一时刻不并发第二个请求；
     5) 不请求 Firebase/后端 API，不写 localStorage，不读 Cookie（测试只看探针调用参数）。
   【运行】Playwright 缺失时浏览器用例自动 skip；静态用例始终运行。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const ROOT = path.resolve(__dirname, '..', '..');
const PW = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean).map((p) => { try { return require(p); } catch (e) { return null; } }).find(Boolean) || null;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const PORT = Number(process.env.G18A_PORT || 3299);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
// 启动只服务本仓库静态文件的本地 HTTP 服务器：无参数，返回 Promise<{srv, base}>；不写磁盘、不联网。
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
// 为每个用例创建独立浏览器上下文：参数 initialMode 为初始 /status.json 响应模式（ok/fail/500/hang）；
// 返回 {context,page,errors}；副作用是拦截外部请求并在页面内把 fetch 的 /status.json 请求替换为可控桩。
async function env(initialMode) {
  if (!browser) browser = await PW.firefox.launch({ headless: true });
  if (!server) server = await startServer();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN', serviceWorkers: 'block' });
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(server.base + '/') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  await context.addInitScript((mode) => { window.__statusMode = mode; }, initialMode || 'ok');
  await context.addInitScript(() => {
    window.__statusCalls = [];
    window.__lastStatusSignal = null;
    var realFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var u = typeof input === 'string' ? input : (input && input.url) || '';
      if (u.indexOf('/status.json') !== -1) {
        window.__statusCalls.push({ url: u, method: init && init.method, cache: init && init.cache, credentials: init && init.credentials });
        window.__lastStatusSignal = init && init.signal || null;
        var mode = window.__statusMode || 'ok';
        if (mode === 'fail') return Promise.reject(new TypeError('status fail'));
        if (mode === '500') return Promise.resolve(new Response('', { status: 500 }));
        if (mode === 'hang') return new Promise(function () {});
        return Promise.resolve(new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }));
      }
      return realFetch(input, init);
    };
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  return { context, page, errors };
}
// Node 侧真实等待：参数 ms 毫秒，返回 Promise；用于让页面内的微任务/Promise 回调完成（不受 page.clock 影响）。
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 轮询页脚状态文字直到等于 expected：参数 page 与期望文字，无返回值，失败时抛出断言错误；最多约 2 秒真实时间。
async function waitText(page, expected) {
  for (let i = 0; i < 40; i++) {
    const got = await page.evaluate(() => { const el = document.querySelector('[data-site-status]'); return el ? el.textContent : null; });
    if (got === expected) return;
    await sleep(50);
  }
  assert.fail('状态未变成 ' + expected + '，实际 ' + (await page.evaluate(() => { const el = document.querySelector('[data-site-status]'); return el ? el.textContent : null; })));
}
// 安装 Playwright 假时钟并打开使用共享外壳的 404 页：参数 page，无返回值；副作用是加载页面并推进 1ms 触发首检。
async function openPage(page) {
  await page.clock.install({ time: new Date('2026-12-31T12:00:00+08:00') });
  await page.goto(server.base + '/404.html', { waitUntil: 'load', timeout: 30000 });
  await page.clock.runFor(1);
  await sleep(150);
}
test.after(async () => { if (browser) { try { await browser.close(); } catch (e) {} } if (server && server.srv) await new Promise((r) => server.srv.close(r)); });

test('静态：status.json 可解析、页脚元素与 SW 缓存边界', () => {
  const status = JSON.parse(read('status.json'));
  assert.equal(status.ok, true);
  assert.equal(status.kind, 'static-availability');
  assert.match(read('site-shell.js'), /data-site-status/);
  assert.match(read('site-shell.js'), /method: "HEAD"/);
  assert.match(read('site-shell.js'), /cache: "no-store"/);
  assert.match(read('site-shell.js'), /ONLINE_INTERVAL_MS = 60000/);
  assert.match(read('site-shell.js'), /OFFLINE_INTERVAL_MS = 30000/);
  assert.match(read('site-shell.js'), /TIMEOUT_MS = 5000/);
  assert.match(read('site-shell.js'), /FAILS_TO_OFFLINE = 2/);
  assert.ok(!/CORE_ASSETS = \[[\s\S]*?status\.json[\s\S]*?\]/.test(read('sw.js')), 'status.json 不应进入 SW 预缓存');
  assert.match(read('sw.js'), /req.method !== "GET"/, 'HEAD 必须放行网络');
});

test('浏览器：首检 HEAD 参数正确；在线每 60 秒复查，页面隐藏暂停、回前台立即查', async (t) => {
  if (!PW) { t.skip('Playwright 不可用'); return; }
  const { context, page, errors } = await env();
  try {
    await openPage(page);
    await waitText(page, '在线');
    let calls = await page.evaluate(() => window.__statusCalls);
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /^\/status\.json\?t=/);
    assert.equal(calls[0].method, 'HEAD');
    assert.equal(calls[0].cache, 'no-store');
    assert.equal(calls[0].credentials, 'omit');
    assert.equal(await page.evaluate(() => document.querySelector('[data-site-status-wrap]').getAttribute('data-site-status-state')), 'online');

    await page.clock.runFor(60000); await sleep(150);
    calls = await page.evaluate(() => window.__statusCalls);
    assert.equal(calls.length, 2, '在线 60 秒后应复查');

    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.clock.runFor(120000); await sleep(100);
    calls = await page.evaluate(() => window.__statusCalls);
    assert.equal(calls.length, 2, '隐藏期间不应继续轮询');

    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.clock.runFor(1); await sleep(150);
    calls = await page.evaluate(() => window.__statusCalls);
    assert.equal(calls.length, 3, '回到前台应立即检查');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('浏览器：连续失败 2 次才离线；成功一次清零；离线 30 秒重试', async (t) => {
  if (!PW) { t.skip('Playwright 不可用'); return; }
  const { context, page, errors } = await env();
  try {
    await page.evaluate(() => {}).catch(() => {});
    await openPage(page);
    await waitText(page, '在线');
    await page.evaluate(() => { window.__statusMode = '500'; });
    await page.clock.runFor(60000); await sleep(150);
    await waitText(page, '在线');
    await page.clock.runFor(60000); await sleep(150);
    await waitText(page, '离线');
    let calls = await page.evaluate(() => window.__statusCalls);
    assert.equal(calls.length, 3);
    await page.evaluate(() => { window.__statusMode = 'ok'; });
    await page.clock.runFor(30000); await sleep(150);
    await waitText(page, '在线');
    await page.clock.runFor(60000); await sleep(150);
    calls = await page.evaluate(() => window.__statusCalls);
    assert.equal(calls.length, 5, '恢复在线后应回到 60 秒间隔');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('浏览器：5 秒超时计数并中止在途请求；不并发堆积', async (t) => {
  if (!PW) { t.skip('Playwright 不可用'); return; }
  const { context, page, errors } = await env('hang');
  try {
    await page.clock.install({ time: new Date('2026-12-31T12:00:00+08:00') });
    await page.goto(server.base + '/404.html', { waitUntil: 'load', timeout: 30000 });
    await page.clock.runFor(1); await sleep(100);
    assert.equal((await page.evaluate(() => window.__statusCalls)).length, 1);
    await page.clock.runFor(5000); await sleep(150);
    assert.equal(await page.evaluate(() => !!(window.__lastStatusSignal && window.__lastStatusSignal.aborted)), true, '5 秒后应 abort 在途请求');
    await page.clock.runFor(29000); await sleep(100);
    assert.equal((await page.evaluate(() => window.__statusCalls)).length, 1, '首次失败后未到 30 秒不应追加请求');
    await page.clock.runFor(1001); await sleep(100);
    assert.equal((await page.evaluate(() => window.__statusCalls)).length, 2, '30 秒后应重试一次');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
