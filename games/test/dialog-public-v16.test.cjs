// 运行：node --test-isolation=none --test games/test/dialog-public-v16.test.cjs
/* ============================================================================
   文件：games/test/dialog-public-v16.test.cjs —— 2026-12-30 第十六轮：非游戏页面弹窗迁移（浏览器）
   【钉住】全部用真实页面/真实脚本注入验证，不调用任何原生 confirm/prompt/alert：
1) games/admin.html：改分用页内 prompt 预填 + 「分数无效」校验/取消不发请求/成功只调一次 upsert；
        删单条/删玩家全部用危险红页内确认，取消不发写请求。
     2) login.js：解绑第三方登录用危险红 confirm；取消不调用 unlink，确认后只调用一次并先更新账号菜单。
     3) 首页留言空字段提示、天气空城市提示、塔防检查更新 confirm（取消不跳转/确认才跳）。
     4) tts-web「清理模型缓存」走 MMDialog.confirm（取消不改缓存并提示已取消），旧 #clearDialog 已删除。
5) blog-admin.js 删除文章危险红 confirm（取消不发请求 / 确认只调一次站长删除接口并移除卡片/提示）。
   【运行】node --test-isolation=none --test games/test/dialog-public-v16.test.cjs；Playwright 缺失自动 skip。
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
const PORT = Number(process.env.G16P_PORT || 3197);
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
  page.on('console', (m) => { if (m.type() === 'error' && !/net::ERR|Failed to load resource|Cross-Origin|firestore\.googleapis|gstatic\.com/i.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', (d) => { natives.push(d.type() + ': ' + d.message()); d.dismiss().catch(() => {}); });
  return { context, page, errors, natives };
}
const realErrors = (errors) => errors.filter((e) => !/Cross-Origin|firestore\.googleapis|gstatic\.com|net::ERR|Failed to load resource/i.test(e));
// 等待页内弹窗把焦点落到指定按钮：site-icons.js 的 MMDialog 在 setTimeout(30ms) 后才聚焦，
// 只等节点出现会在全量满载时偶发读到 body（admin 焦点断言失败）。这里改成条件等待，断言本身不放宽。
async function waitDialogFocus(p, text) {
  await p.waitForFunction((want) => document.activeElement && document.activeElement.textContent === want, text, { timeout: 4000 });
}
test.after(async () => { if (browser) { try { await browser.close(); } catch (e) {} } if (server && server.srv) await new Promise((r) => server.srv.close(r)); });

test('浏览器：admin 改分页内输入（预填/分数无效/取消不发请求）+ 删记录/删玩家危险红确认（站长后台接口）', { skip: !PW, timeout: 160000 }, async () => {
  const STUB = `window.firebase={apps:[],initializeApp(){},auth(){return {currentUser:null,onAuthStateChanged(){}};}};`;
  const e = await env(STUB); const p = e.page;
  await p.goto(server.base + '/games/admin.html', { waitUntil: 'load' }); await p.waitForTimeout(500);
  assert.equal(await p.evaluate(() => typeof window.modifyScore), 'function', 'admin 脚本应加载');
  await p.evaluate(() => {
    window.__calls = [];
    window.fetch = function (url, opts) {
      const u = String(url); const m = (opts && opts.method) || 'GET';
      window.__calls.push({ url: u, method: m, body: opts && opts.body, auth: opts && opts.headers && opts.headers.Authorization });
      if (m === 'POST' && u.includes('/api/owner/scores/list')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, rows: [], truncated: false }) });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
    };
    window.__owner = true; // 管理员测试：绕过登录门，仅测试弹窗/请求逻辑（真实权限仍由 Firestore 规则把关）
    // 顶层 let 变量无法直接写 window；用同作用域赋值
    try { __owner = true; __idToken = 'test-token'; } catch (e) {}
  });
  const own = await p.evaluate(() => { try { __owner = true; __idToken = 'test-token'; return { owner: __owner, tok: __idToken }; } catch (e) { return { err: String(e) }; } });
  if (own.err) assert.fail('无法设置 admin 测试状态：' + own.err);
  // 1) 改分：预填 → 非法输入留在弹窗显示「分数无效」→ 合法输入 Enter 只调一次 upsert
  await p.evaluate(() => { window.modifyScore('测试玩家', 123); });
  await p.waitForSelector('.mm-icon-alert-input', { timeout: 4000 });
  let d = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title').textContent, val: document.querySelector('.mm-icon-alert-input').value, mode: document.querySelector('.mm-icon-alert-input').getAttribute('inputmode'), btns: [...document.querySelectorAll('.mm-icon-alert-actions button')].map((b) => b.textContent) }));
  assert.equal(d.title, '修改分数'); assert.equal(d.val, '123'); assert.equal(d.mode, 'numeric'); assert.deepEqual(d.btns, ['取消', '确定']);
  await p.locator('.mm-icon-alert-input').fill('abc'); await p.keyboard.press('Enter'); await p.waitForTimeout(80);
  let err = await p.evaluate(() => ({ open: MMDialog.isOpen(), err: document.querySelector('.mm-icon-alert-error').textContent, calls: window.__calls.length }));
  assert.equal(err.open, true); assert.equal(err.err, '分数无效'); assert.equal(err.calls, 0, '无效输入不得发请求');
  await p.locator('.mm-icon-alert-input').fill('456'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  let calls = await p.evaluate(() => window.__calls.filter((c) => c.method === 'POST' && c.url.includes('/api/owner/scores/upsert')));
  assert.equal(calls.length, 1, '改分成功只发一次 upsert'); let modBody = JSON.parse(calls[0].body);
  assert.equal(modBody.score, 456); assert.equal(modBody.name, '测试玩家');
  assert.equal(calls[0].auth, 'Bearer test-token'); assert.notEqual(modBody.score, 123);
  // 取消改分：不发 upsert
  await p.evaluate(() => { window.modifyScore('测试玩家', 123); }); await p.waitForSelector('.mm-icon-alert-input');
  await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(120);
  assert.equal(await p.evaluate(() => window.__calls.filter((c) => c.method === 'POST' && c.url.includes('/api/owner/scores/upsert')).length), 1, '取消改分不得发请求');
  // 2) 删单条：取消不发请求；确认一次调用删除接口且带 Bearer token 与 id
  await p.evaluate(() => { window.deleteOne('测试玩家', 'doc-abc'); }); await p.waitForSelector('.mm-icon-alert-ok');
  await waitDialogFocus(p, '取消');
  d = await p.evaluate(() => ({ danger: document.querySelector('.mm-icon-alert-ok').classList.contains('mm-icon-alert-ok--danger'), text: document.querySelector('.mm-icon-alert-text').textContent, focus: document.activeElement.textContent }));
  assert.equal(d.danger, true); assert.match(d.text, /确定删除「测试玩家」的这条记录/); assert.equal(d.focus, '取消');
  await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(120);
  let dels = await p.evaluate(() => window.__calls.filter((c) => c.method === 'POST' && c.url.includes('/api/owner/scores/delete')));
  assert.equal(dels.length, 0, '取消删记录不得发请求');
  await p.evaluate(() => { window.deleteOne('测试玩家', 'doc-abc'); }); await p.waitForSelector('.mm-icon-alert-ok');
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(300);
  dels = await p.evaluate(() => window.__calls.filter((c) => c.method === 'POST' && c.url.includes('/api/owner/scores/delete')));
  assert.equal(dels.length, 1, '确认删记录只发一次删除请求'); assert.equal(dels[0].auth, 'Bearer test-token');
  assert.ok(dels[0].url.endsWith('/api/owner/scores/delete')); assert.deepEqual(JSON.parse(dels[0].body), { id: 'doc-abc' });
  // 3) 删玩家全部：取消不发请求；确认后调用一次批量删除接口（请求体为玩家名）
  await p.evaluate(() => { document.getElementById('delName').value = '测试玩家'; window.__callsBefore = window.__calls.length; window.deletePlayerAll(); });
  await p.waitForSelector('.mm-icon-alert-ok');
  d = await p.evaluate(() => ({ danger: document.querySelector('.mm-icon-alert-ok').classList.contains('mm-icon-alert-ok--danger'), text: document.querySelector('.mm-icon-alert-text').textContent }));
  assert.equal(d.danger, true); assert.match(d.text, /删除玩家「测试玩家」在所有游戏里的全部记录/);
  await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(120);
  assert.equal(await p.evaluate(() => window.__calls.length), await p.evaluate(() => window.__callsBefore), '取消删玩家不得发任何请求');
  await p.evaluate(() => { window.deletePlayerAll(); }); await p.waitForSelector('.mm-icon-alert-ok');
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(300);
  let allCalls = await p.evaluate(() => window.__calls.slice(window.__callsBefore).filter((c) => c.method === 'POST' && c.url.includes('/api/owner/scores/delete-player')));
  assert.equal(allCalls.length, 1, '删玩家确认后只调用一次批量删除接口');
  assert.deepEqual(JSON.parse(allCalls[0].body), { name: '测试玩家' });
  assert.equal(allCalls[0].auth, 'Bearer test-token');
  assert.deepEqual(e.natives, []); assert.deepEqual(realErrors(e.errors), [], 'admin 页面报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});

test('浏览器：login 解绑取消不 unlink、确认一次且先刷新账号菜单；首页留言/天气空输入提示与检查更新 confirm', { skip: !PW, timeout: 160000 }, async () => {
  const STUB = `window.FIREBASE_CONFIG={apiKey:'test-key',authDomain:'test',projectId:'test'};
  window.__unlinkCalls=[]; window.__tokenCalls=0;
  window.__fakeUser={uid:'u1',email:'u@example.com',emailVerified:true,displayName:'测试用户',photoURL:null,isAnonymous:false,providerData:[{providerId:'google.com',displayName:'Google'},{providerId:'password',displayName:'邮箱'}],getIdToken:function(){window.__tokenCalls++;return Promise.resolve('tok');},unlink:function(pid){window.__unlinkCalls.push(pid);return Promise.resolve();}};
  window.__authObj={currentUser:window.__fakeUser,onAuthStateChanged:function(cb){window.__authCb=cb;},signOut:function(){return Promise.resolve();}};
  window.firebase={apps:[],initializeApp:function(){},auth:function(){return window.__authObj;}};`;
  const e = await env(STUB); const p = e.page;
  await p.goto(server.base + '/index.html', { waitUntil: 'load' }); await p.waitForTimeout(600);
  const init = await p.evaluate(() => ({ f: typeof window.unlinkProvider, user: !!(window.__authObj && window.__authObj.currentUser), busy: typeof unlinkBusy !== 'undefined' ? unlinkBusy : null }));
  assert.equal(init.f, 'function', 'login.js 应加载并暴露解绑函数');
  // 解绑：取消
  await p.evaluate(() => { window.unlinkProvider('google.com'); });
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  await waitDialogFocus(p, '取消');
  let d = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title').textContent, danger: document.querySelector('.mm-icon-alert-ok').classList.contains('mm-icon-alert-ok--danger'), text: document.querySelector('.mm-icon-alert-text').textContent, focus: document.activeElement.textContent }));
  assert.equal(d.title, '请确认'); assert.equal(d.danger, true); assert.match(d.text, /确定解除绑定的 Google/); assert.equal(d.focus, '取消');
  await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(150);
  let st = await p.evaluate(() => ({ calls: window.__unlinkCalls.slice(), busy: unlinkBusy }));
  assert.deepEqual(st.calls, [], '取消解绑不得调用 unlink'); assert.equal(st.busy, false, '取消后应释放防连点锁');
  // 解绑：确认
  await p.evaluate(() => { window.unlinkProvider('google.com'); }); await p.waitForSelector('.mm-icon-alert-ok');
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(300);
  st = await p.evaluate(() => ({ calls: window.__unlinkCalls.slice(), cards: document.querySelectorAll('.mm-icon-alert').length, title: document.querySelector('.mm-icon-alert-title') && document.querySelector('.mm-icon-alert-title').textContent, text: document.querySelector('.mm-icon-alert-text') && document.querySelector('.mm-icon-alert-text').textContent }));
  assert.deepEqual(st.calls, ['google.com'], '确认解绑应只调用一次 unlink'); assert.equal(st.title, '提示'); assert.match(st.text, /已解绑 Google/);
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(120);
  // 留言空字段
  await p.evaluate(() => { const n = document.getElementById('contactName'); const t = document.getElementById('contactText'); if (n) n.value = ''; if (t) t.value = ''; window.subContact(); });
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  assert.match(await p.locator('.mm-icon-alert-text').textContent(), /请填写昵称和留言内容/);
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(120);
  // 天气空城市（等延迟加载器注入 weather.js 并绑定 #change-city）
  await p.waitForFunction(() => { const b = document.getElementById('change-city'); return !!(b && typeof b.onclick === 'function'); }, null, { timeout: 6000 }).catch(() => {});
  const weatherReady = await p.evaluate(() => { const b = document.getElementById('change-city'); return !!(b && typeof b.onclick === 'function'); });
  assert.equal(weatherReady, true, 'weather.js 延迟加载后应绑定 #change-city');
  await p.locator('#change-city').click(); await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  assert.match(await p.locator('.mm-icon-alert-text').textContent(), /先输入城市名/);
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(120);
  // 首页检查更新：取消不跳转；确认才跳转（用本地 /404.html 代替 APK 地址）
  const beforeHref = p.url();
  await p.evaluate(() => {
    window.fetch = function (url, opts) {
      if (String(url).includes('maomao-td/version.json')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '9.99', versionCode: 999, date: '2026-12-30', size: '1 MB', note: '弹窗测试', url: '/404.html' }) });
      return Promise.reject(new Error('blocked in test'));
    };
  });
  await p.evaluate(() => document.getElementById('tdUpdateBtn').click()); await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  d = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title').textContent, text: document.querySelector('.mm-icon-alert-text').textContent, btns: [...document.querySelectorAll('.mm-icon-alert-actions button')].map((b) => b.textContent) }));
  assert.equal(d.title, '检查更新'); assert.match(d.text, /最新版本：v9\.99/); assert.deepEqual(d.btns, ['取消', '现在下载']);
  await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(150);
  assert.equal(p.url(), beforeHref, '取消检查更新不应跳转');
  await p.evaluate(() => document.getElementById('tdUpdateBtn').click()); await p.waitForTimeout(300);
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  await Promise.all([p.waitForURL('**/404.html', { timeout: 5000 }), p.locator('.mm-icon-alert-ok').click()]);
  assert.match(p.url(), /\/404\.html$/, '确认检查更新后才跳转下载地址');
  assert.deepEqual(e.natives, []); assert.deepEqual(realErrors(e.errors), [], '首页/登录测试报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});

test('浏览器：TTS 清理缓存走 MMDialog（取消不清理并提示），旧 #clearDialog 不存在；blog-admin 删除危险红确认只发一次', { skip: !PW, timeout: 160000 }, async () => {
  // TTS
  { const e = await env(null, (route, u) => { if (u.includes('/tts-web/tts-worker.js')) { route.fulfill({ status: 200, contentType: 'text/javascript', body: 'self.onmessage=function(){};' }); return true; } return false; }); const p = e.page;
    await p.goto(server.base + '/tts-web/index.html', { waitUntil: 'load' }); await p.waitForTimeout(700);
    assert.equal(await p.evaluate(() => !!document.getElementById('clearDialog')), false, '旧 #clearDialog 应已移除');
    await p.locator('#clearCacheBtn').click(); await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
    await waitDialogFocus(p, '取消');
    let d = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title').textContent, text: document.querySelector('.mm-icon-alert-text').textContent, danger: document.querySelector('.mm-icon-alert-ok').classList.contains('mm-icon-alert-ok--danger'), btns: [...document.querySelectorAll('.mm-icon-alert-actions button')].map((b) => b.textContent), focus: document.activeElement.textContent }));
    assert.equal(d.title, '清理模型缓存'); assert.match(d.text, /清理后下次使用需要重新下载约 170MB/); assert.equal(d.danger, true); assert.deepEqual(d.btns, ['取消', '确定清理']); assert.equal(d.focus, '取消');
    await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(150);
    assert.match(await p.locator('#status').innerText(), /已取消清理，模型缓存没有改动/);
    assert.equal(await p.evaluate(() => document.getElementById('clearCacheBtn').disabled), false, '取消清理后按钮应恢复可用');
    assert.deepEqual(e.natives, []); assert.deepEqual(realErrors(e.errors), [], 'TTS 页面报错：' + realErrors(e.errors).join(' | ')); await e.context.close(); }
  // blog-admin：在 404 页上搭建最小 DOM/身份桩后注入真实 blog-admin.js
  { const e = await env(); const p = e.page;
    await p.goto(server.base + '/404.html', { waitUntil: 'load' }); await p.waitForTimeout(250);
    await p.evaluate(() => {
      window.FIREBASE_CONFIG = { apiKey: 'k', projectId: 'p' }; window.SITE_OWNER_UID = 'u1';
      window.__delCalls = []; window.__refresh = 0; window.MM_BlogRefresh = function () { window.__refresh++; };
      const user = { uid: 'u1', emailVerified: true, getIdToken: function () { return Promise.resolve('tok'); } };
      const auth = { currentUser: user, onAuthStateChanged: function (cb) { cb(user); } };
      window.firebase = { apps: [], initializeApp: function () {}, auth: function () { return auth; } };
      const list = document.createElement('div'); list.id = 'blogList';
      const card = document.createElement('article'); card.className = 'blog-card'; card.setAttribute('data-source', 'firestore'); card.setAttribute('data-slug', 'demo-post');
      const h2 = document.createElement('h2'); h2.textContent = '测试文章'; card.appendChild(h2); list.appendChild(card); document.body.appendChild(list);
      window.fetch = function (url, opts) {
        const m = (opts && opts.method) || 'GET';
        if (m === 'POST' && String(url).includes('/api/owner/blog/delete')) {
          window.__delCalls.push({ url: String(url), method: m, auth: opts.headers && opts.headers.Authorization, body: opts.body });
          return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
        }
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
      };
    });
    await p.evaluate(() => { const s = document.createElement('script'); s.src = '/blog/blog-admin.js?v=5'; s.onload = () => { window.__loaded = true; }; document.body.appendChild(s); });
    await p.waitForSelector('.blog-card .blog-admin-btn--danger', { timeout: 5000 });
    const btn = p.locator('.blog-card .blog-admin-btn--danger');
    await btn.click(); await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
    await waitDialogFocus(p, '取消');
    let d = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title').textContent, danger: document.querySelector('.mm-icon-alert-ok').classList.contains('mm-icon-alert-ok--danger'), text: document.querySelector('.mm-icon-alert-text').textContent, focus: document.activeElement.textContent }));
    assert.equal(d.title, '请确认'); assert.equal(d.danger, true); assert.match(d.text, /确定删除《测试文章》吗？删除后不能恢复/); assert.equal(d.focus, '取消');
    await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(150);
    let st = await p.evaluate(() => ({ calls: window.__delCalls.slice(), card: !!document.querySelector('.blog-card'), disabled: document.querySelector('.blog-card .blog-admin-btn--danger').disabled }));
    assert.equal(st.calls.length, 0, '取消删除不得发请求'); assert.equal(st.card, true, '取消后卡片仍在'); assert.equal(st.disabled, false, '取消后删除按钮应恢复');
    await btn.click(); await p.waitForSelector('.mm-icon-alert-ok'); await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(350);
    st = await p.evaluate(() => ({ calls: window.__delCalls.slice(), card: !!document.querySelector('.blog-card'), refresh: window.__refresh, toast: (document.getElementById('blogAdminToast') || {}).textContent || '' }));
    assert.equal(st.calls.length, 1, '确认删除只发一次删除请求'); assert.equal(st.calls[0].auth, 'Bearer tok');
    assert.ok(st.calls[0].url.endsWith('/api/owner/blog/delete')); assert.deepEqual(JSON.parse(st.calls[0].body), { slug: 'demo-post' });
    assert.equal(st.card, false, '删除成功后卡片应移除'); assert.ok(st.refresh >= 1, '应通知博客刷新'); assert.match(st.toast, /已删除《测试文章》/);
    assert.deepEqual(e.natives, []); assert.deepEqual(realErrors(e.errors), [], 'blog-admin 测试报错：' + realErrors(e.errors).join(' | ')); await e.context.close(); }
});

test('浏览器：visit-log 删除访问/清空日志危险红确认（取消不发 API / 确认各发一次）；源内 4 处确认齐全', { skip: !PW, timeout: 140000 }, async () => {
  // 静态：组件内 4 个写操作（删单条/清空/IP 详情删访问/IP 详情删留言）都用危险红 MMDialog.confirm，且不再有原生 confirm
  const src = fs.readFileSync(path.join(ROOT, 'owner/visit-log.js'), 'utf8');
  assert.equal((src.match(/window\.MMDialog\.confirm\(/g) || []).length, 4, 'visit-log 应有 4 处 MMDialog.confirm');
  assert.ok(!src.includes('window.confirm'));
  const e = await env(); const p = e.page;
  await p.goto(server.base + '/404.html', { waitUntil: 'load' }); await p.waitForTimeout(250);
  await p.evaluate(() => {
    window.__apiCalls = [];
    const user = { uid: 'u1', email: 'owner@example.com', emailVerified: true, getIdToken: function () { return Promise.resolve('tok'); } };
    window.MMOwner = { isOwner: function (u) { return !!(u && u.uid === 'u1' && u.emailVerified === true); }, onChange: function (cb) { setTimeout(function () { cb(true, user); }, 0); } };
    window.firebase = { auth: function () { return { currentUser: user }; } };
    window.fetch = function (url, opts) {
      const u = String(url); const m = (opts && opts.method) || 'GET'; const body = opts && opts.body;
      window.__apiCalls.push({ url: u, method: m, body: body });
      if (u.includes('/api/visit-log/list')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ items: [{ id: 'v1', tsMs: Date.now(), time: new Date().toISOString(), ip: '1.2.3.4', client: { page: { pathname: '/', title: '首页', type: 'page' }, browser: { browser: 'Firefox', os: 'Linux' }, locale: { language: 'zh-CN', timeZone: 'Asia/Shanghai' } }, ua: {}, cf: {} }], nextCursor: null }) });
      if (u.includes('/api/visit-log/stats')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ today: 1, todayUniqueIps: 1, total: 1, retentionDays: 90, suspiciousToday: 0, highRiskToday: 0, mediumRiskToday: 0, lowRiskToday: 0, honeypotHitsToday: 0, securityEvents: [] }) });
      if (u.includes('/api/visit-log/delete')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) });
      if (u.includes('/api/visit-log/clear')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ deleted: 1, hasMore: false }) });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
    };
    const root = document.createElement('div'); root.setAttribute('data-visit-log', ''); root.id = 'testVisitLog'; document.body.prepend(root);
    const sc = document.createElement('script'); sc.src = '/owner/visit-log.js?v=5'; sc.onload = function () { window.__vlLoaded = true; }; document.body.appendChild(sc);
  });
  await p.waitForFunction(() => window.__vlLoaded === true, null, { timeout: 5000 });
  await p.waitForTimeout(200);
  await p.evaluate(() => window.MMVisitLog.activate());
  await p.waitForSelector('.vl-item .vl-btn--danger', { timeout: 5000 });
  const delBtn = p.locator('.vl-item .vl-btn--danger').first();
  // 删除单条：取消不发 API
  await delBtn.click(); await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  await waitDialogFocus(p, '取消');
  let d = await p.evaluate(() => ({ danger: document.querySelector('.mm-icon-alert-ok').classList.contains('mm-icon-alert-ok--danger'), text: document.querySelector('.mm-icon-alert-text').textContent, focus: document.activeElement.textContent }));
  assert.equal(d.danger, true); assert.match(d.text, /确定删除这条访问记录吗？删除后不能恢复/); assert.equal(d.focus, '取消');
  await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(150);
  assert.equal(await p.evaluate(() => window.__apiCalls.filter((c) => c.url.includes('/api/visit-log/delete')).length), 0, '取消删除不得调用 delete API');
  // 删除单条：确认发一次
  await delBtn.click(); await p.waitForSelector('.mm-icon-alert-ok'); await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(400);
  let dels = await p.evaluate(() => window.__apiCalls.filter((c) => c.url.includes('/api/visit-log/delete')));
  assert.equal(dels.length, 1, '确认删除应只发一次'); assert.deepEqual(JSON.parse(dels[0].body), { id: 'v1' });
  await p.waitForSelector('.vl-item .vl-btn--danger', { timeout: 5000 });
  // 清空：取消不发 API；确认发 {confirm:true}
  const clearBtn = p.locator('#vlClear');
  await clearBtn.click(); await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  d = await p.evaluate(() => ({ danger: document.querySelector('.mm-icon-alert-ok').classList.contains('mm-icon-alert-ok--danger'), text: document.querySelector('.mm-icon-alert-text').textContent }));
  assert.equal(d.danger, true); assert.match(d.text, /确定清空全部访问日志吗？此操作不能恢复/);
  await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(150);
  assert.equal(await p.evaluate(() => window.__apiCalls.filter((c) => c.url.includes('/api/visit-log/clear')).length), 0, '取消清空不得调用 clear API');
  await clearBtn.click(); await p.waitForSelector('.mm-icon-alert-ok'); await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(500);
  const clears = await p.evaluate(() => window.__apiCalls.filter((c) => c.url.includes('/api/visit-log/clear')));
  assert.equal(clears.length, 1, '确认清空应只发一次'); assert.deepEqual(JSON.parse(clears[0].body), { confirm: true });
  assert.match(await p.locator('#vlNotice').innerText(), /已清空访问日志/);
  assert.deepEqual(e.natives, []); assert.deepEqual(realErrors(e.errors), [], 'visit-log 测试报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});

test('浏览器：contact-manager 删除留言危险红确认（取消不发 POST / 确认一次且带 Bearer），文案不执行 HTML', { skip: !PW, timeout: 120000 }, async () => {
  const STUB = `window.__cmAuth={currentUser:null,onAuthStateChanged(){}};window.firebase={apps:[],initializeApp(){},auth(){return window.__cmAuth;}};`;
  const e = await env(STUB); const p = e.page;
  await p.goto(server.base + '/games/contact-manager.html', { waitUntil: 'load' }); await p.waitForTimeout(400);
  await p.evaluate(() => {
    window.__calls = [];
    window.__cmAuth.currentUser = { uid: 'u1', emailVerified: true, getIdToken: function () { return Promise.resolve('tok'); } };
    window.fetch = function (url, opts) {
      const u = String(url); const m = (opts && opts.method) || 'GET';
      window.__calls.push({ url: u, method: m, body: opts && opts.body, auth: opts && opts.headers && opts.headers.Authorization });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ messages: [] }) });
    };
    window.deleteMessage('<img src=x onerror=alert(1)>', '<b>测试</b>');
  });
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  await waitDialogFocus(p, '取消');
  let d = await p.evaluate(() => ({ danger: document.querySelector('.mm-icon-alert-ok').classList.contains('mm-icon-alert-ok--danger'), text: document.querySelector('.mm-icon-alert-text').textContent, imgs: document.querySelectorAll('.mm-icon-alert img').length, focus: document.activeElement.textContent }));
  assert.equal(d.danger, true); assert.match(d.text, /确定删除「<b>测试<\/b>」的这条留言吗？/); assert.equal(d.imgs, 0, '昵称应按纯文本显示，不能注入 HTML/图标'); assert.equal(d.focus, '取消');
  await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(150);
  assert.equal(await p.evaluate(() => window.__calls.filter((c) => c.url.includes('/api/feedback/delete')).length), 0, '取消删除不得发 POST');
  await p.evaluate(() => { window.deleteMessage('msg-1', '测试用户'); }); await p.waitForSelector('.mm-icon-alert-ok');
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(350);
  const posts = await p.evaluate(() => window.__calls.filter((c) => c.url.includes('/api/feedback/delete')));
  assert.equal(posts.length, 1, '确认删除只发一次 POST'); assert.equal(posts[0].auth, 'Bearer tok'); assert.deepEqual(JSON.parse(posts[0].body), { id: 'msg-1' });
  assert.deepEqual(e.natives, []); assert.deepEqual(realErrors(e.errors), [], 'contact-manager 报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});
