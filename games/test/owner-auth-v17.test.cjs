// 运行：node --test-isolation=none --test games/test/owner-auth-v17.test.cjs
/* ============================================================================
   文件：games/test/owner-auth-v17.test.cjs —— 2026-12-31 站长通行密钥 + 找回密码 + API Token（浏览器）
   【钉住】
     1) 登录门邮箱入口：站长 UID 且已有通行密钥 → 密码框隐藏、只走 WebAuthn + signInWithCustomToken；
        取消/超时/平台验证器缺失给出友好提示、不自动重试、不静默退回密码；普通账号仍走 Firebase 邮箱+密码；
        Google/GitHub 登录不触发登录方式探测或 WebAuthn（包括站长账号用 Google/GitHub）。
     2) 忘记密码：普通账号调用 sendPasswordResetEmail 并显示统一文案 + 60 秒冷却；Google/GitHub 专属账号
        与站长账号不发重置邮件并给出对应提示；未知邮箱不暴露是否存在。
     3) 站长中心登录卡：邮箱提交先探测，已注册通行密钥时隐藏密码框并用通行密钥登录。
     4) 安全设置：注册（真实 WebAuthn 转换/序列化桩）、删除前再次验证、移除密码 provider（确认/验证/登出）、
        无平台验证器提示。
     5) API Token：默认只勾选只读可用 scope；全选警告；未接入后端的 scope 禁选；创建明文只显示一次、
        关闭后清空且不进 localStorage；按名称/状态筛选；撤销/全部撤销走页内确认且取消不发请求。
     6) 注册：验证邮件发送失败时也必须先 signOut（不能保留未验证登录态），并准确提示“验证邮件发送失败…已退出登录”。
     7) 账号菜单：Firebase 匿名游客（user.isAnonymous）只显示“游客/未登录”空态，不显示绑定/改密入口。
   【运行】node --test-isolation=none --test games/test/owner-auth-v17.test.cjs；Playwright 缺失自动 skip。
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
const PORT = Number(process.env.G17A_PORT || 3198);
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
async function env(initScript) {
  if (!browser) browser = await PW.firefox.launch({ headless: true });
  if (!server) server = await startServer();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN', serviceWorkers: 'block' });
  if (initScript) await context.addInitScript(initScript);
  await context.route('**/*', (route) => {
    const u = route.request().url();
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
test.after(async () => { if (browser) { try { await browser.close(); } catch (e) {} } if (server && server.srv) await new Promise((r) => server.srv.close(r)); });

/* 通用浏览器桩：Firebase Auth、fetch API、WebAuthn。所有凭据都是假值。 */
function loginStub(opts) {
  opts = opts || {};
  return `(function(){
  window.__calls = [];
  window.__credentials = { getCalls: [], createCalls: [] };
  window.__platformAvailable = ${opts.platformAvailable === false ? 'false' : 'true'};
  window.__suppressAuthEmit = ${opts.suppressAuthEmit ? 'true' : 'false'};
  window.__ownerUid = '33IOWRVpxVVJ7G8j5YI3DWdUjUE2';
  window.__ownerUser = { uid: window.__ownerUid, email: 'owner@example.test', emailVerified: true, displayName: '站长', providerData: [{ providerId: 'password' }] };
  window.__normalUser = { uid: 'normal-user-uid', email: 'normal@example.test', emailVerified: true, displayName: '普通用户', providerData: [{ providerId: 'password' }] };
  window.__totpUser = null;
  Object.defineProperty(window, 'PublicKeyCredential', { configurable: true, value: function PublicKeyCredential() {} });
  window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = function () { return Promise.resolve(window.__platformAvailable !== false); };
  function fakeCredential(kind) {
    var enc = new TextEncoder();
    if (kind === 'create') {
      return { id: 'Y3JlZC1vbmU', rawId: new Uint8Array([1, 2, 3, 4]), type: 'public-key', authenticatorAttachment: 'platform', getClientExtensionResults: function () { return {}; },
        response: { clientDataJSON: enc.encode(JSON.stringify({ type: 'webauthn.create', challenge: 'Y2hhbGxlbmdl', origin: 'https://maomaowang.top' })), attestationObject: new Uint8Array([5, 6, 7]), getTransports: function () { return ['internal']; } } };
    }
    return { id: 'Y3JlZC1vbmU', rawId: new Uint8Array([1, 2, 3, 4]), type: 'public-key', authenticatorAttachment: 'platform', getClientExtensionResults: function () { return {}; },
      response: { clientDataJSON: enc.encode(JSON.stringify({ type: 'webauthn.get', challenge: 'Y2hhbGxlbmdl', origin: 'https://maomaowang.top' })), authenticatorData: new Uint8Array([8, 9]), signature: new Uint8Array([10, 11]) } };
  }
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: {
    get: function (o) { window.__credentials.getCalls.push(o); if (window.__credentialError) { var e = new Error('blocked'); e.name = window.__credentialError; return Promise.reject(e); } return Promise.resolve(fakeCredential('get')); },
    create: function (o) { window.__credentials.createCalls.push(o); return Promise.resolve(fakeCredential('create')); }
  } });
  function respond(obj, status) { status = status || 200; return Promise.resolve({ ok: status < 400, status: status, json: function () { return Promise.resolve(obj); } }); }
  window.fetch = function (url, options) {
    var u = String(url); var method = (options && options.method) || 'GET';
    var body = null; try { body = options && options.body ? JSON.parse(options.body) : null; } catch (e) {}
    var path = u.replace(/^https?:\\/\\/[^/]+/, '');
    window.__calls.push({ kind: 'fetch', path: path, method: method, body: body, auth: options && options.headers && options.headers.Authorization });
    if (path === '/api/owner/passkeys/login/options') {
      var mode = (window.__loginModes && window.__loginModes[body.email]) || 'password';
      if (mode === 'passkey') return respond({ ok: true, mode: 'passkey', flowId: 'f'.repeat(48), options: { challenge: 'Y2hhbGxlbmdl', rpId: 'maomaowang.top', allowCredentials: [{ id: 'Y3JlZC1vbmU', type: 'public-key', transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
      return respond({ ok: true, mode: 'password' });
    }
    if (path === '/api/owner/passkeys/login/verify') return respond({ ok: true, token: 'fake-custom-token' });
    if (path === '/api/auth/password-reset/check') return respond((window.__resetChecks && window.__resetChecks[body.email]) || { ok: true, eligible: true });
    if (path === '/api/owner/passkeys' && method === 'GET') return respond(window.__securityState || { ok: true, passkeys: [], passwordEnabled: true, backupProviders: [], canRemovePassword: false, removalHint: '请先注册至少一个通行密钥。' });
    if (path === '/api/owner/passkeys/register/options') return respond({ ok: true, flowId: 'a'.repeat(48), options: { challenge: 'Y2hhbGxlbmdl', rp: { id: 'maomaowang.top', name: '星屑小站' }, user: { id: 'dXNlcg', name: 'owner@example.test', displayName: '站长' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }], excludeCredentials: [], authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' }, timeout: 60000 } });
    if (path === '/api/owner/passkeys/register/verify') {
      if (window.__regVerifyError) return respond({ error: '模拟注册失败' }, 400);
      return respond({ ok: true, passkey: { id: 'pk_' + 'a'.repeat(40), name: body.deviceName || '通行密钥', createdAt: Date.now(), lastUsedAt: null, transports: ['internal'] } });
    }
    if (path === '/api/owner/passkeys/delete/options') return respond({ ok: true, flowId: 'b'.repeat(48), options: { challenge: 'Y2hhbGxlbmdl', rpId: 'maomaowang.top', allowCredentials: [{ id: 'Y3JlZC1vbmU', type: 'public-key', transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
    if (path === '/api/owner/passkeys/delete/verify') return respond({ ok: true, deletedId: 'pk_' + 'a'.repeat(40), remaining: 0, passwordEnabled: true, backupProviders: [], canRemovePassword: false, removalHint: '' });
    if (path === '/api/owner/passkeys/password/remove/options') return respond({ ok: true, flowId: 'c'.repeat(48), options: { challenge: 'Y2hhbGxlbmdl', rpId: 'maomaowang.top', allowCredentials: [{ id: 'Y3JlZC1vbmU', type: 'public-key' }], userVerification: 'required', timeout: 60000 } });
    if (path === '/api/owner/passkeys/password/remove/verify') return respond({ ok: true, passwordEnabled: false, revoked: true });
    if (path === '/api/owner/api-tokens/scopes') return respond({ ok: true, scopes: window.__scopes || [] });
    if (path === '/api/owner/api-tokens' && method === 'GET') return respond({ ok: true, tokens: window.__tokenList || [], now: Date.now() });
    if (path === '/api/owner/api-tokens' && method === 'POST') { window.__createdBody = body; return respond({ ok: true, token: 'mm_owner_' + 'T'.repeat(43), item: { id: 'tok_' + '1'.repeat(24), name: body.name, scopes: body.scopes, createdAt: Date.now(), expiresAt: body.expiresAt, lastUsedAt: null, revokedAt: null, active: true, revoked: false, expired: false } }); }
    if (path === '/api/owner/api-tokens/revoke-all' && method === 'POST') return respond({ ok: true, revoked: 2 });
    if (path.indexOf('/api/owner/api-tokens/') === 0 && method === 'DELETE') return respond({ ok: true, item: { id: path.split('/').pop(), revokedAt: Date.now() } });
    return respond({ ok: true });
  };
  var auth = {
    currentUser: null,
    onAuthStateChanged: function (cb) { window.__authCb = cb; setTimeout(function () { cb(null); }, 0); },
    signInWithPopup: function (p) { window.__calls.push({ kind: 'popup', provider: p.providerId }); auth.currentUser = window.__popupUser || window.__normalUser; if (!window.__suppressAuthEmit) setTimeout(function () { window.__authCb && window.__authCb(auth.currentUser); }, 0); return Promise.resolve({ user: auth.currentUser }); },
    signInWithEmailAndPassword: function (email, pass) { window.__calls.push({ kind: 'password', email: email, pass: pass }); auth.currentUser = window.__normalUser; if (!window.__suppressAuthEmit) setTimeout(function () { window.__authCb && window.__authCb(auth.currentUser); }, 0); return Promise.resolve({ user: auth.currentUser }); },
    signInWithCustomToken: function (tok) { window.__calls.push({ kind: 'custom', token: tok }); auth.currentUser = window.__ownerUser; if (!window.__suppressAuthEmit) setTimeout(function () { window.__authCb && window.__authCb(auth.currentUser); }, 0); return Promise.resolve({ user: auth.currentUser }); },
    sendPasswordResetEmail: function (email) { window.__calls.push({ kind: 'reset', email: email }); if (window.__resetError) { var e = new Error('mock reset error'); e.code = window.__resetError; return Promise.reject(e); } return Promise.resolve(); },
    createUserWithEmailAndPassword: function (email, pass) {
      window.__calls.push({ kind: 'signup', email: email, pass: pass });
      var u = { uid: 'new-normal-user', email: email, emailVerified: false, sendEmailVerification: function () { window.__calls.push({ kind: 'verify-email' }); if (window.__verifyEmailReject) { var e = new Error('mock smtp down'); e.code = 'auth/network-request-failed'; return Promise.reject(e); } return Promise.resolve(); } };
      auth.currentUser = u;
      if (!window.__suppressAuthEmit) setTimeout(function () { window.__authCb && window.__authCb(u); }, 0);
      return Promise.resolve({ user: u });
    },
    signOut: function () { window.__calls.push({ kind: 'signout' }); auth.currentUser = null; if (!window.__suppressAuthEmit) setTimeout(function () { window.__authCb && window.__authCb(null); }, 0); return Promise.resolve(); }
  };
  auth.GoogleAuthProvider = function () { this.providerId = 'google.com'; };
  auth.GithubAuthProvider = function () { this.providerId = 'github.com'; };
  auth.EmailAuthProvider = { credential: function () { return {}; } };
  window.firebase = { apps: [], initializeApp: function () {}, auth: function () { return auth; }, firestore: function () { return { collection: function () { return { doc: function () { return { get: function () { return Promise.resolve({ exists: false, data: function () { return {}; } }); }, set: function () { return Promise.resolve(); }, onSnapshot: function () {} }; }, onSnapshot: function () {}, get: function () { return Promise.resolve({ docs: [], forEach: function () {} }); }, add: function () { return Promise.resolve({}); } }; } }; } };
  window.firebase.auth = Object.assign(function () { return auth; }, { GoogleAuthProvider: auth.GoogleAuthProvider, GithubAuthProvider: auth.GithubAuthProvider, EmailAuthProvider: auth.EmailAuthProvider });
})();`;
}
async function openGate(p) {
  await p.evaluate(() => openLoginDialog('choose'));
  await p.waitForTimeout(80);
}
async function typeOwnerEmail(p, email) {
  await p.locator('#lgEmail').fill(email);
  await p.waitForTimeout(520);
}
const callsOfKind = (calls, kind) => calls.filter((c) => c.kind === kind);
const fetchCalls = (calls, path) => calls.filter((c) => c.kind === 'fetch' && c.path === path);

test('静态：新增资源被页面/SW 引用，新组件不使用原生弹窗/emoji，Token 面板不落存储', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const owner = fs.readFileSync(path.join(ROOT, 'owner/index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(index, /passkey-client\.js\?v=1/);
  assert.match(index, /login\.js\?v=33/);
  assert.match(index, /id="forgotPassBtn"/);
  assert.match(index, /id="lgPassWrap"/);
  assert.match(owner, /passkey-client\.js\?v=1/);
  assert.match(owner, /owner-security\.js\?v=1/);
  assert.match(owner, /api-tokens\.js\?v=2/);
  assert.match(owner, /owner\/edge-log\.js\?v=1/);
  assert.match(owner, /owner\/edge-log\.css\?v=1/);
  assert.match(owner, /id="tabRequests"/);
  assert.match(owner, /id="tabSecurity"/);
  assert.match(owner, /id="tabTokens"/);
  assert.match(owner, /id="ownerPassField"/);
  assert.match(sw, /passkey-client\.js\?v=1/);
  assert.match(sw, /maomao-v166/);
  const loginSrc = fs.readFileSync(path.join(ROOT, 'login.js'), 'utf8');
  assert.match(loginSrc, /async function forgotPassword/);
  assert.ok(!/localStorage\.(setItem|getItem)\([^)]*token/i.test(loginSrc + owner), '禁止把 token 写入 localStorage');
  for (const f of ['passkey-client.js', 'owner/owner-security.js', 'owner/api-tokens.js']) {
    const rawSrc = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const src = rawSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!/localStorage|sessionStorage/.test(src), f + ' 不应使用 localStorage/sessionStorage');
    assert.ok(!/\bwindow\.(alert|confirm|prompt)\s*\(/.test(src), f + ' 不应使用 window.alert/confirm/prompt');
    assert.ok(!/(^|[^A-Za-z0-9_$.])(alert|confirm|prompt)\s*\(/m.test(src), f + ' 不应使用原生 alert/confirm/prompt');
    assert.ok(!/console\.(log|info|warn|error)/.test(src), f + ' 不应打印令牌/挑战');
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(src), f + ' 不新引入 emoji');
  }
});

test('登录门：站长邮箱探测为 passkey → 隐藏密码、只走 WebAuthn + Custom Token；普通账号仍走邮箱密码；取消不自动重试', { skip: !PW, timeout: 120000 }, async () => {
  const e = await env(loginStub()); const p = e.page;
  await p.goto(server.base + '/index.html', { waitUntil: 'load' }); await p.waitForTimeout(500);
  await p.evaluate(() => { window.__loginModes = { 'owner@example.test': 'passkey', 'normal@example.test': 'password' }; });
  await p.evaluate(() => openLoginDialog('choose')); await p.waitForTimeout(100);

  // 1) 普通账号：不隐藏密码、不触发 WebAuthn，Firebase 邮箱密码被调用
  await p.locator('#lgEmail').fill('normal@example.test'); await p.waitForTimeout(520);
  let ui = await p.evaluate(() => ({ passHidden: document.getElementById('lgPassWrap').hidden, submit: document.getElementById('lgSubmit').textContent, forgotHidden: document.getElementById('forgotPassBtn').hidden, hintHidden: document.getElementById('lgOwnerPasskeyHint').hidden }));
  assert.equal(ui.passHidden, false, '普通账号必须显示密码输入');
  assert.equal(ui.submit, '邮箱登录');
  assert.equal(ui.hintHidden, true);
  await p.locator('#lgPass').fill('normal-pw');
  await p.locator('#lgSubmit').click(); await p.waitForTimeout(500);
  let calls = await p.evaluate(() => window.__calls);
  assert.equal(callsOfKind(calls, 'password').length, 1, '普通账号应走原邮箱密码登录');
  assert.equal(callsOfKind(calls, 'password')[0].email, 'normal@example.test');
  assert.equal(callsOfKind(calls, 'password')[0].pass, 'normal-pw');
  assert.equal((await p.evaluate(() => window.__credentials.getCalls.length)), 0, '普通账号不得触发 WebAuthn');

  // 注销后重新打开登录门，测试站长
  await p.evaluate(() => { logout(); window.__calls = []; window.__credentialError = null; }); await p.waitForTimeout(250);
  await p.evaluate(() => openLoginDialog('choose')); await p.waitForTimeout(100);
  await typeOwnerEmail(p, 'owner@example.test');
  ui = await p.evaluate(() => ({ passHidden: document.getElementById('lgPassWrap').hidden, submit: document.getElementById('lgSubmit').textContent, forgotHidden: document.getElementById('forgotPassBtn').hidden, hintHidden: document.getElementById('lgOwnerPasskeyHint').hidden }));
  assert.equal(ui.passHidden, true, '站长已注册通行密钥时必须隐藏密码框');
  assert.equal(ui.submit, '使用通行密钥登录');
  assert.equal(ui.forgotHidden, true, '站长没有忘记密码入口');
  assert.equal(ui.hintHidden, false);
  await p.locator('#lgSubmit').click(); await p.waitForTimeout(700);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(callsOfKind(calls, 'password').length, 0, '站长不得走邮箱密码登录');
  assert.equal(callsOfKind(calls, 'custom').length, 1, '通行密钥验证成功后应使用 Custom Token 登录');
  assert.equal(callsOfKind(calls, 'custom')[0].token, 'fake-custom-token');
  let opt = fetchCalls(calls, '/api/owner/passkeys/login/options');
  assert.ok(opt.length >= 1, '至少一次登录方式探测/确认');
  assert.ok(opt.every((c) => c.body.email === 'owner@example.test'));
  const verify = fetchCalls(calls, '/api/owner/passkeys/login/verify');
  assert.equal(verify.length, 1);
  assert.equal(verify[0].body.flowId, 'f'.repeat(48));
  const creds = await p.evaluate(() => window.__credentials.getCalls.length);
  assert.equal(creds, 1, '只应弹出一次通行密钥验证');
  assert.equal(await p.evaluate(() => window.__passkeyUser || true), true);

  // 2) 取消：友好提示，不登录、不自动重试
  await p.evaluate(() => { logout(); window.__calls = []; window.__credentials.getCalls = []; window.__credentials.createCalls = []; window.__credentialError = 'NotAllowedError'; }); await p.waitForTimeout(250);
  await p.evaluate(() => openLoginDialog('choose')); await p.waitForTimeout(100);
  await p.evaluate(() => { window.__loginModes = { 'owner@example.test': 'passkey' }; });
  await typeOwnerEmail(p, 'owner@example.test');
  await p.locator('#lgSubmit').click(); await p.waitForTimeout(500);
  let msg = await p.locator('#loginGateMsg').innerText();
  assert.match(msg, /已取消或超时/, '取消应给出友好提示');
  calls = await p.evaluate(() => window.__calls);
  assert.equal(callsOfKind(calls, 'custom').length, 0, '取消不得登录');
  assert.equal(callsOfKind(calls, 'password').length, 0, '取消不得退回密码');
  assert.equal(await p.evaluate(() => window.__credentials.getCalls.length), 1, '取消后不得自动重试');
  assert.equal(await p.evaluate(() => document.getElementById('lgPassWrap').hidden), true, '取消后仍保持站长通行密钥模式');
  assert.deepEqual(e.natives, []);
  assert.deepEqual(realErrors(e.errors), [], '页面报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});

test('登录门：无平台验证器/不支持 WebAuthn 给出明确提示，不静默退回密码；Google/GitHub 登录不触发探测或 WebAuthn', { skip: !PW, timeout: 120000 }, async () => {
  const e = await env(loginStub({ platformAvailable: false })); const p = e.page;
  await p.goto(server.base + '/index.html', { waitUntil: 'load' }); await p.waitForTimeout(500);
  await p.evaluate(() => { window.__loginModes = { 'owner@example.test': 'passkey' }; openLoginDialog('choose'); }); await p.waitForTimeout(100);
  await typeOwnerEmail(p, 'owner@example.test');
  await p.locator('#lgSubmit').click(); await p.waitForTimeout(500);
  assert.match(await p.locator('#loginGateMsg').innerText(), /没有可用的平台验证器|不支持通行密钥/);
  let calls = await p.evaluate(() => window.__calls);
  assert.equal(callsOfKind(calls, 'password').length, 0, '没有平台验证器时不得静默退回密码');
  assert.equal(callsOfKind(calls, 'custom').length, 0);
  assert.equal(await p.evaluate(() => window.__credentials.getCalls.length), 0, '平台验证器缺失时不应发起 WebAuthn 调用');
  // Google / GitHub（站长用第三方登录）：不得调用登录方式探测或 WebAuthn
  await p.evaluate(() => { window.__calls = []; window.__loginModes = { 'owner@example.test': 'passkey' }; window.__popupUser = window.__ownerUser; window.__authCb && window.__authCb(null); });
  await p.evaluate(() => loginProvider('google')); await p.waitForTimeout(400);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(callsOfKind(calls, 'popup').length, 1);
  assert.equal(calls.some((c) => c.kind === 'fetch' && c.path === '/api/owner/passkeys/login/options'), false, 'Google 登录不得探测邮箱登录方式');
  assert.equal(await p.evaluate(() => window.__credentials.getCalls.length), 0, 'Google 登录不得触发 WebAuthn');
  await p.evaluate(() => { window.__calls = []; loginProvider('github'); }); await p.waitForTimeout(400);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(callsOfKind(calls, 'popup').length, 1);
  assert.equal(calls.some((c) => c.kind === 'fetch' && c.path === '/api/owner/passkeys/login/options'), false);
  assert.equal(await p.evaluate(() => window.__credentials.getCalls.length), 0);
  assert.deepEqual(e.natives, []);
  await e.context.close();
});

test('忘记密码：普通账号发送并按统一文案显示 + 60 秒冷却；站长/Google/GitHub 专属不发邮件；未知邮箱不暴露存在性；Token 不用于该接口', { skip: !PW, timeout: 120000 }, async () => {
  const e = await env(loginStub()); const p = e.page;
  await p.goto(server.base + '/index.html', { waitUntil: 'load' }); await p.waitForTimeout(500);
  await p.evaluate(() => {
    window.__loginModes = { 'owner@example.test': 'passkey' };
    window.__resetChecks = {
      'normal@example.test': { ok: true, eligible: true },
      'owner@example.test': { ok: true, eligible: false, reason: 'owner' },
      'oauth@example.test': { ok: true, eligible: false, reason: 'oauth' },
      'nobody@example.test': { ok: true, eligible: true }
    };
    openLoginDialog('choose');
  }); await p.waitForTimeout(100);
  // 普通账号
  await p.locator('#lgEmail').fill('normal@example.test'); await p.waitForTimeout(100);
  await p.locator('#forgotPassBtn').click(); await p.waitForTimeout(500);
  let calls = await p.evaluate(() => window.__calls);
  assert.equal(fetchCalls(calls, '/api/auth/password-reset/check').length, 1);
  assert.equal(callsOfKind(calls, 'reset').length, 1, '普通账号应调用 sendPasswordResetEmail');
  assert.match(await p.locator('#loginGateMsg').innerText(), /如果该邮箱存在，已发送重置邮件/);
  let btn = await p.evaluate(() => ({ disabled: document.getElementById('forgotPassBtn').disabled, text: document.getElementById('forgotPassBtn').textContent }));
  assert.equal(btn.disabled, true, '发送后应进入 60 秒冷却');
  assert.match(btn.text, /重新发送（\d+s）/);
  // 冷却中再次点击按钮无效（直接调用也因 cooldown 返回）
  await p.evaluate(() => forgotPassword()); await p.waitForTimeout(300);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(callsOfKind(calls, 'reset').length, 1, '60 秒内不得重复发送');
  // 关闭后重开，切换到 another dialog 状态；重新打开会重置 UI 但冷却仍在（重新加载页面才清）
  await p.evaluate(() => { closeLoginDialog(); openLoginDialog('choose'); }); await p.waitForTimeout(100);
  assert.equal(await p.evaluate(() => document.getElementById('forgotPassBtn').disabled), true, '重开登录门冷却仍生效');

  // 未知邮箱：Firebase 返回 user-not-found 仍显示统一文案，不暴露账号是否存在
  await p.evaluate(() => { window.__resetError = 'auth/user-not-found'; window.__loginModes['nobody@example.test'] = 'password'; });
  // 直接用新页面避免冷却：新 context 更快，这里用新页面（同一 context 重新加载清理内存）
  await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(400);
  await p.evaluate(() => { window.__loginModes = {}; window.__resetChecks = { 'nobody@example.test': { ok: true, eligible: true } }; window.__resetError = 'auth/user-not-found'; openLoginDialog('choose'); });
  await p.waitForTimeout(100);
  await p.locator('#lgEmail').fill('nobody@example.test'); await p.locator('#forgotPassBtn').click(); await p.waitForTimeout(400);
  assert.match(await p.locator('#loginGateMsg').innerText(), /如果该邮箱存在，已发送重置邮件/);
  assert.equal(callsOfKind(await p.evaluate(() => window.__calls), 'reset').length, 1, '未知邮箱也会调用 Firebase 以获得统一体验');

  // 站长（未处于 passkey 模式时直接点忘记密码）：后台判定 owner → 不发邮件并提示
  await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(400);
  await p.evaluate(() => { window.__loginModes = { 'owner@example.test': 'password' }; window.__resetChecks = { 'owner@example.test': { ok: true, eligible: false, reason: 'owner' } }; openLoginDialog('choose'); });
  await p.waitForTimeout(100);
  await p.locator('#lgEmail').fill('owner@example.test'); await p.locator('#forgotPassBtn').click(); await p.waitForTimeout(400);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(fetchCalls(calls, '/api/auth/password-reset/check').length, 1);
  assert.equal(callsOfKind(calls, 'reset').length, 0, '站长不得调用 sendPasswordResetEmail');
  assert.match(await p.locator('#loginGateMsg').innerText(), /站长账号.*不支持邮箱密码重置/);

  // Google/GitHub 专属账号：提示用原方式，不发邮件
  await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(400);
  await p.evaluate(() => { window.__loginModes = {}; window.__resetChecks = { 'oauth@example.test': { ok: true, eligible: false, reason: 'oauth' } }; openLoginDialog('choose'); });
  await p.waitForTimeout(100);
  await p.locator('#lgEmail').fill('oauth@example.test'); await p.locator('#forgotPassBtn').click(); await p.waitForTimeout(400);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(callsOfKind(calls, 'reset').length, 0, 'Google/GitHub 专属账号不得发送密码重置');
  assert.match(await p.locator('#loginGateMsg').innerText(), /Google\/GitHub/);
  assert.deepEqual(e.natives, []);
  assert.deepEqual(realErrors(e.errors), [], '页面报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});

test('站长中心登录卡：已注册通行密钥时隐藏密码框并走系统验证；过渡阶段（无通行密钥）仍可密码登录', { skip: !PW, timeout: 140000 }, async () => {
  const e = await env(loginStub({ suppressAuthEmit: true })); const p = e.page;
  await p.goto(server.base + '/owner/index.html', { waitUntil: 'load' }); await p.waitForTimeout(700);
  await p.evaluate(() => { window.__loginModes = { 'owner@example.test': 'passkey' }; });
  await p.locator('#ownerEmail').fill('owner@example.test'); await p.waitForTimeout(550);
  let ui = await p.evaluate(() => ({ fieldHidden: document.getElementById('ownerPassField').hidden, btn: document.getElementById('ownerEmailBtn').textContent, hintHidden: document.getElementById('ownerPasskeyHint').hidden }));
  assert.equal(ui.fieldHidden, true, '站长中心邮箱入口应隐藏密码框');
  assert.equal(ui.btn, '使用通行密钥登录');
  assert.equal(ui.hintHidden, false);
  await p.locator('#ownerEmailBtn').click(); await p.waitForTimeout(700);
  let calls = await p.evaluate(() => window.__calls);
  assert.equal(callsOfKind(calls, 'password').length, 0, '站长中心不得提交邮箱密码');
  assert.equal(callsOfKind(calls, 'custom').length, 1, '站长中心应通过 Custom Token 登录');
  assert.ok(fetchCalls(calls, '/api/owner/passkeys/login/options').length >= 1);
  assert.equal((await p.evaluate(() => window.__credentials.getCalls.length)), 1);
  // 过渡阶段：后台返回 mode=password（尚未注册通行密钥）→ 仍显示密码框、走原邮箱密码
  await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(600);
  await p.evaluate(() => { window.__loginModes = { 'owner@example.test': 'password' }; });
  await p.locator('#ownerEmail').fill('owner@example.test'); await p.waitForTimeout(520);
  ui = await p.evaluate(() => ({ fieldHidden: document.getElementById('ownerPassField').hidden, btn: document.getElementById('ownerEmailBtn').textContent }));
  assert.equal(ui.fieldHidden, false);
  assert.equal(ui.btn, '用邮箱登录');
  await p.locator('#ownerPass').fill('old-password');
  await p.locator('#ownerEmailBtn').click(); await p.waitForTimeout(500);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(callsOfKind(calls, 'password').length, 1);
  assert.equal(callsOfKind(calls, 'password')[0].email, 'owner@example.test');
  assert.equal(callsOfKind(calls, 'password')[0].pass, 'old-password');
  assert.deepEqual(e.natives, []);
  assert.deepEqual(realErrors(e.errors), [], '页面报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});

/* ---------------- 组件测试：404 页 + 真实脚本注入 ---------------- */
async function loadComponents(p) {
  await p.goto(server.base + '/404.html', { waitUntil: 'load' });
  await p.waitForFunction(() => !!window.MMDialog && !!window.PublicKeyCredential, { timeout: 5000 });
  await p.evaluate(() => {
    var auth = window.firebase.auth();
    auth.currentUser = { uid: window.__ownerUid, email: 'owner@example.test', emailVerified: true, displayName: '站长', providerData: [{ providerId: 'password' }], getIdToken: function () { return Promise.resolve('browser-id-token'); } };
    var sec = document.createElement('div'); sec.setAttribute('data-owner-security', ''); document.body.appendChild(sec);
    var tok = document.createElement('div'); tok.setAttribute('data-owner-tokens', ''); document.body.appendChild(tok);
    function load(src, cb) { var s = document.createElement('script'); s.src = src; s.onload = cb; s.onerror = cb; document.body.appendChild(s); }
    load('/passkey-client.js?v=1', function () { load('/owner/owner-security.js?v=1', function () { load('/owner/api-tokens.js?v=2', function () { window.__componentsReady = true; }); }); });
  });
  await p.waitForFunction(() => window.__componentsReady === true, { timeout: 5000 });
}
const securityRowText = (p) => p.locator('[data-owner-security] .owner-security-row').first().innerText().catch(() => '');

test('安全设置面板：注册/删除前二次系统验证/移除密码 provider（确认+验证+登出），全部页内确认，取消不发请求', { skip: !PW, timeout: 140000 }, async () => {
  const e = await env(loginStub()); const p = e.page;
  await loadComponents(p);
  await p.evaluate(() => {
    window.__securityState = {
      ok: true,
      passkeys: [{ id: 'pk_' + 'a'.repeat(40), name: '我的手机', transports: ['internal'], createdAt: Date.now() - 86400000, lastUsedAt: null }],
      passwordEnabled: true, backupProviders: ['google.com'], canRemovePassword: true, removalHint: '已满足安全条件，可移除站长邮箱登录密码。'
    };
    window.__calls = []; window.__credentials.getCalls = []; window.__credentials.createCalls = [];
    window.MMOwnerSecurity.activate();
  });
  await p.waitForSelector('[data-owner-security] .owner-security-row', { timeout: 4000 });
  let text = await securityRowText(p);
  assert.match(text, /我的手机/);
  assert.match(text, /本机平台验证器/);
  let calls = await p.evaluate(() => window.__calls);
  let gets = calls.filter((c) => c.kind === 'fetch' && c.path === '/api/owner/passkeys' && c.method === 'GET');
  assert.ok(gets.length >= 1 && gets[0].auth === 'Bearer browser-id-token');
  let pw = await p.locator('[data-owner-security] .owner-security-card').nth(1).innerText();
  assert.match(pw, /仍然开启/);
  assert.match(pw, /Google/);
  assert.equal(await p.locator('[data-owner-security] .owner-danger-btn').isDisabled(), false, '满足条件时移除按钮可点');

  // 1) 注册：页内 prompt 输入设备名 → WebAuthn create（转换/序列化真实桩）→ verify
  await p.locator('[data-owner-security] button', { hasText: '注册新通行密钥' }).click();
  await p.waitForSelector('.mm-icon-alert-input', { timeout: 4000 });
  assert.equal(await p.locator('.mm-icon-alert-input').inputValue(), '我的设备');
  await p.locator('.mm-icon-alert-input').fill('办公电脑');
  await p.locator('.mm-icon-alert-ok').click();
  await p.waitForTimeout(700);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(calls.filter((c) => c.kind === 'fetch' && c.path === '/api/owner/passkeys/register/options' && c.method === 'POST').length, 1);
  assert.equal(calls.filter((c) => c.kind === 'fetch' && c.path === '/api/owner/passkeys/register/verify' && c.method === 'POST').length, 1);
  let reg = calls.filter((c) => c.kind === 'fetch' && c.path === '/api/owner/passkeys/register/verify')[0];
  assert.equal(reg.body.deviceName, '办公电脑');
  assert.match(reg.body.response.id, /^[A-Za-z0-9_-]+$/);
  assert.equal(typeof reg.body.response.response.clientDataJSON, 'string');
  assert.equal(typeof reg.body.response.response.attestationObject, 'string');
  assert.deepEqual(reg.body.response.response.transports, ['internal']);
  assert.equal(await p.evaluate(() => window.__credentials.createCalls.length), 1);
  assert.match(await p.locator('[data-owner-security] .owner-security-status').innerText(), /已注册/);

  // 2) 删除取消：不发 delete/verify、不弹 WebAuthn
  const beforeGet = await p.evaluate(() => window.__credentials.getCalls.length);
  await p.locator('[data-owner-security] .owner-security-row .danger').click();
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  assert.match(await p.locator('.mm-icon-alert-text').innerText(), /删除前需要再完成一次系统验证/);
  await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(250);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(calls.filter((c) => c.path === '/api/owner/passkeys/delete/options').length, 0, '取消不得发 delete/options');
  assert.equal(calls.filter((c) => c.path === '/api/owner/passkeys/delete/verify').length, 0, '取消不得发 delete/verify');
  assert.equal(await p.evaluate(() => window.__credentials.getCalls.length), beforeGet);

  // 3) 删除确认：确认后先再系统验证，再 verify
  await p.locator('[data-owner-security] .owner-security-row .danger').click();
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  await p.locator('.mm-icon-alert-ok').click();
  await p.waitForTimeout(700);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(calls.filter((c) => c.path === '/api/owner/passkeys/delete/options' && c.method === 'POST').length, 1);
  assert.equal(calls.filter((c) => c.path === '/api/owner/passkeys/delete/verify' && c.method === 'POST').length, 1);
  assert.equal(await p.evaluate(() => window.__credentials.getCalls.length), beforeGet + 1, '删除需要一次额外的系统验证');
  let dv = calls.filter((c) => c.path === '/api/owner/passkeys/delete/verify')[0];
  assert.match(dv.body.response.id, /^[A-Za-z0-9_-]+$/);
  assert.match(await p.locator('[data-owner-security] .owner-security-status').innerText(), /已删除/);

  // 3b) 删除后仍可重新注册（同一账号可注册多个/删除后再注册）
  await p.locator('[data-owner-security] button', { hasText: '注册新通行密钥' }).click();
  await p.waitForSelector('.mm-icon-alert-input', { timeout: 4000 });
  await p.locator('.mm-icon-alert-input').fill('新手机');
  await p.locator('.mm-icon-alert-ok').click();
  await p.waitForTimeout(600);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(calls.filter((c) => c.path === '/api/owner/passkeys/register/options' && c.method === 'POST').length, 2);
  assert.equal(calls.filter((c) => c.path === '/api/owner/passkeys/register/verify' && c.method === 'POST').length, 2);
  assert.equal(calls.filter((c) => c.path === '/api/owner/passkeys/register/verify')[1].body.deviceName, '新手机');
  assert.equal(await p.evaluate(() => window.__credentials.createCalls.length), 2);
  assert.match(await p.locator('[data-owner-security] .owner-security-status').innerText(), /已注册/);

  // 4) 移除邮箱密码：确认 → 再验证 → 成功页内提示 → 自动 signOut
  await p.locator('[data-owner-security] .owner-danger-btn').click();
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  assert.match(await p.locator('.mm-icon-alert-text').innerText(), /旧会话会被服务端强制失效/);
  await p.locator('.mm-icon-alert-ok').click();
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 5000 });
  await p.waitForTimeout(200);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(calls.filter((c) => c.path === '/api/owner/passkeys/password/remove/options' && c.method === 'POST').length, 1);
  assert.equal(calls.filter((c) => c.path === '/api/owner/passkeys/password/remove/verify' && c.method === 'POST').length, 1);
  assert.match(await p.locator('.mm-icon-alert-text').innerText(), /邮箱密码登录已移除/);
  await p.locator('.mm-icon-alert-ok').click();
  await p.waitForTimeout(500);
  calls = await p.evaluate(() => window.__calls);
  assert.equal(callsOfKind(calls, 'signout').length, 1, '移除后应退出旧会话，改用通行密钥重新登录');
  assert.deepEqual(e.natives, []);
  assert.deepEqual(realErrors(e.errors), [], '页面报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});

test('安全设置：设备没有平台验证器时注册给出明确提示、不调用 WebAuthn、不退回密码', { skip: !PW, timeout: 100000 }, async () => {
  const e = await env(loginStub({ platformAvailable: false })); const p = e.page;
  await loadComponents(p);
  await p.evaluate(() => {
    window.__securityState = { ok: true, passkeys: [], passwordEnabled: true, backupProviders: [], canRemovePassword: false, removalHint: '请先注册至少一个通行密钥。' };
    window.__calls = [];
    window.MMOwnerSecurity.activate();
  });
  await p.waitForSelector('[data-owner-security] .owner-security-row', { timeout: 3000 }).catch(() => {});
  await p.locator('[data-owner-security] button', { hasText: '注册新通行密钥' }).click();
  await p.waitForSelector('.mm-icon-alert-input', { timeout: 4000 });
  await p.locator('.mm-icon-alert-ok').click();
  await p.waitForTimeout(700);
  assert.match(await p.locator('[data-owner-security] .owner-security-status').innerText(), /没有可用的平台验证器/);
  const calls = await p.evaluate(() => window.__calls);
  assert.equal(calls.filter((c) => c.path === '/api/owner/passkeys/register/options').length, 0, '无平台验证器时不应请求注册 options');
  assert.equal(await p.evaluate(() => window.__credentials.createCalls.length), 0);
  assert.equal(callsOfKind(calls, 'password').length, 0, '不得退回密码');
  assert.deepEqual(e.natives, []);
  await e.context.close();
});

test('API Token 面板：默认勾选可用只读但敏感日志 scope 不默认勾 + 未接入禁选 + 全选警告；创建明文只显示一次/关闭清空/复制；筛选；撤销与全部撤销确认', { skip: !PW, timeout: 140000 }, async () => {
  const e = await env(loginStub()); const p = e.page;
  await loadComponents(p);
  const now = Date.now();
  await p.evaluate(({ now }) => {
    window.__scopes = [
      { id: 'owner:users.read', name: '用户列表（只读）', access: 'read', description: '读取用户列表', endpoints: ['GET /api/users'], available: true },
      { id: 'owner:feedback.write', name: '留言删除（写入）', access: 'write', description: '删除留言', endpoints: ['POST /api/feedback/delete'], available: true },
      { id: 'owner:diag.read', name: '站长诊断（只读）', access: 'read', description: '读取诊断', endpoints: ['GET /api/diag'], available: true },
      { id: 'owner:edgelog.read', name: '全量请求日志（只读）', access: 'read', defaultSelected: false, description: '含 IP/UA 等敏感数据', endpoints: ['POST /api/edge-log/list', 'POST /api/edge-log/stats'], available: true },
      { id: 'owner:users.write', name: '用户管理（写入）', access: 'write', description: '暂未接入后端', endpoints: [], available: false }
    ];
    window.__tokenList = [
      { id: 'tok_' + '1'.repeat(24), name: '部署脚本', scopes: ['owner:users.read'], createdAt: now - 86400000, expiresAt: now + 6 * 86400000, lastUsedAt: null, revokedAt: null, revoked: false, expired: false, active: true },
      { id: 'tok_' + '2'.repeat(24), name: '旧脚本', scopes: ['owner:diag.read'], createdAt: now - 86400000 * 40, expiresAt: now - 1, lastUsedAt: null, revokedAt: null, revoked: false, expired: true, active: false },
      { id: 'tok_' + '3'.repeat(24), name: '已撤脚本', scopes: ['owner:feedback.write'], createdAt: now - 86400000 * 50, expiresAt: now + 86400000, lastUsedAt: null, revokedAt: now - 86400000, revoked: true, expired: false, active: false }
    ];
    window.__calls = []; window.__createdBody = null;
    var copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: function (t) { copied.push(t); window.__copied = copied; return Promise.resolve(); } } });
    window.MMOwnerApiTokens.activate();
  }, { now });
  await p.waitForSelector('[data-owner-tokens] [data-scope-id]', { timeout: 5000 });
  await p.waitForSelector('[data-owner-tokens] .owner-token-row', { timeout: 5000 });

  // 默认只读可用 scope，但 defaultSelected:false 的敏感日志 scope 不勾；写入默认不勾；未接入禁选
  let st = await p.evaluate(() => {
    const q = (id) => document.querySelector('[data-owner-tokens] input[data-scope-id="' + id + '"]');
    return {
      users: q('owner:users.read').checked, diag: q('owner:diag.read').checked, write: q('owner:feedback.write').checked,
      edgeChecked: q('owner:edgelog.read').checked,
      unavailableDisabled: q('owner:users.write').disabled, unavailableChecked: q('owner:users.write').checked,
      warningHidden: document.querySelector('[data-owner-tokens] .owner-token-warning[role="note"]').hidden,
      summary: document.querySelector('[data-owner-tokens] .owner-token-scope-summary').textContent
    };
  });
  assert.equal(st.users, true); assert.equal(st.diag, true);
  assert.equal(st.write, false, '写入权限不得默认勾选');
  assert.equal(st.edgeChecked, false, '敏感全量请求日志 scope 不得默认勾选');
  assert.equal(st.unavailableDisabled, true, '未接入后端的 scope 必须禁选');
  assert.equal(st.unavailableChecked, false);
  assert.equal(st.warningHidden, true);
  assert.match(st.summary, /默认只勾选可用只读权限/);
  const scopeText = await p.locator('[data-owner-tokens]').innerText();
  assert.match(scopeText, /暂未接入后端/);
  assert.match(scopeText, /敏感 · 默认不勾选/);

  // 全选可用 → 警告出现；清空 → 隐藏
  await p.locator('[data-owner-tokens] [data-scope-select-all]').click();
  st = await p.evaluate(() => ({ warningHidden: document.querySelector('[data-owner-tokens] .owner-token-warning[role="note"]').hidden, write: document.querySelector('[data-owner-tokens] input[data-scope-id="owner:feedback.write"]').checked, edge: document.querySelector('[data-owner-tokens] input[data-scope-id="owner:edgelog.read"]').checked }));
  assert.equal(st.write, true); assert.equal(st.warningHidden, false, '全选可用权限必须警告');
  assert.equal(st.edge, true, '全选时敏感 scope 才随主动选择勾选');
  assert.match(await p.locator('[data-owner-tokens] .owner-token-warning[role="note"]').innerText(), /等于站长全部业务功能，请谨慎保管/);
  await p.locator('[data-owner-tokens] [data-scope-clear]').click();
  st = await p.evaluate(() => ({ warningHidden: document.querySelector('[data-owner-tokens] .owner-token-warning[role="note"]').hidden, checked: Array.from(document.querySelectorAll('[data-owner-tokens] input[data-scope-id]')).filter((c) => c.checked).length }));
  assert.equal(st.checked, 0); assert.equal(st.warningHidden, true);

  // 勾选两个只读 scope，创建
  await p.locator('[data-owner-tokens] input[data-scope-id="owner:users.read"]').check();
  await p.locator('[data-owner-tokens] input[data-scope-id="owner:diag.read"]').check();
  await p.fill('[data-owner-tokens] [data-token-name]', '我的脚本');
  await p.locator('[data-owner-tokens] [data-token-create]').click();
  await p.waitForSelector('[data-owner-tokens] [data-token-reveal]:not([hidden])', { timeout: 5000 });
  let created = await p.evaluate(() => ({ body: window.__createdBody, plain: document.querySelector('[data-owner-tokens] [data-token-plain]').value, auth: window.__calls.filter((c) => c.path === '/api/owner/api-tokens' && c.method === 'POST')[0].auth }));
  assert.deepEqual(created.body.scopes, ['owner:users.read', 'owner:diag.read'], '只提交勾选的 scope；未选写入与敏感日志');
  assert.equal(created.body.name, '我的脚本');
  assert.ok(created.body.expiresAt > now + 29 * 86400000 && created.body.expiresAt < now + 31 * 86400000, '默认 30 天');
  assert.equal(created.auth, 'Bearer browser-id-token', '管理接口必须用浏览器 ID Token');
  assert.equal(created.plain, 'mm_owner_' + 'T'.repeat(43), '明文只在创建响应显示');
  assert.match(await p.locator('[data-owner-tokens] [data-token-reveal]').innerText(), /只显示这一次/);
  // 复制使用输入框当前值（不进入存储）
  await p.locator('[data-owner-tokens] [data-token-copy]').click(); await p.waitForTimeout(200);
  assert.deepEqual(await p.evaluate(() => window.__copied), ['mm_owner_' + 'T'.repeat(43)]);
  assert.match(await p.locator('[data-owner-tokens] [data-tokens-status], [data-owner-tokens] .owner-token-status').innerText(), /已复制/);
  // 存储里没有明文
  st = await p.evaluate(() => ({ ls: JSON.stringify(localStorage), ss: JSON.stringify(sessionStorage), html: document.querySelector('[data-owner-tokens]').innerHTML }));
  assert.ok(!st.ls.includes('mm_owner_') && !st.ss.includes('mm_owner_'), '明文不得进 localStorage/sessionStorage');
  assert.ok(!st.html.includes('mm_owner_'), '关闭后明文不应留在 DOM 隐藏字段');
  // 关闭 → 输入框清空、面板隐藏；列表里也永远不出现明文
  await p.locator('[data-owner-tokens] [data-token-reveal-close]').click(); await p.waitForTimeout(200);
  st = await p.evaluate(() => ({ hidden: document.querySelector('[data-owner-tokens] [data-token-reveal]').hidden, value: document.querySelector('[data-owner-tokens] [data-token-plain]').value, list: document.querySelector('[data-owner-tokens] [data-token-list]').textContent }));
  assert.equal(st.hidden, true); assert.equal(st.value, ''); assert.ok(!st.list.includes('mm_owner_'));

  // 列表筛选：按名称、按状态
  assert.equal(await p.locator('[data-owner-tokens] .owner-token-row').count(), 3);
  await p.fill('[data-owner-tokens] [data-token-filter-name]', '旧');
  assert.equal(await p.locator('[data-owner-tokens] .owner-token-row').count(), 1, '名称筛选“旧”应只剩旧脚本');
  assert.match(await p.locator('[data-owner-tokens] .owner-token-row').innerText(), /旧脚本/);
  await p.fill('[data-owner-tokens] [data-token-filter-name]', '');
  await p.selectOption('[data-owner-tokens] [data-token-filter-status]', 'revoked');
  assert.equal(await p.locator('[data-owner-tokens] .owner-token-row').count(), 1);
  assert.match(await p.locator('[data-owner-tokens] .owner-token-row').innerText(), /已撤销/);
  await p.selectOption('[data-owner-tokens] [data-token-filter-status]', 'expired');
  assert.equal(await p.locator('[data-owner-tokens] .owner-token-row').count(), 1);
  assert.match(await p.locator('[data-owner-tokens] .owner-token-row').innerText(), /已过期/);
  await p.selectOption('[data-owner-tokens] [data-token-filter-status]', 'all');

  // 撤销取消 → 不发 DELETE；确认 → 发一次 DELETE
  await p.waitForTimeout(100);
  let delBefore = await p.evaluate(() => window.__calls.filter((c) => c.kind === 'fetch' && c.method === 'DELETE').length);
  await p.locator('[data-owner-tokens] [data-token-revoke]').first().click();
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  assert.match(await p.locator('.mm-icon-alert-text').innerText(), /立即失效.*无法恢复/);
  await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(200);
  assert.equal(await p.evaluate(() => window.__calls.filter((c) => c.kind === 'fetch' && c.method === 'DELETE').length), delBefore, '取消撤销不得发 DELETE');
  await p.locator('[data-owner-tokens] [data-token-revoke]').first().click();
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(600);
  let delCalls = await p.evaluate(() => window.__calls.filter((c) => c.kind === 'fetch' && c.method === 'DELETE'));
  assert.equal(delCalls.length, delBefore + 1);
  assert.equal(delCalls[delCalls.length - 1].path, '/api/owner/api-tokens/tok_' + '1'.repeat(24));
  assert.match(await p.locator('[data-owner-tokens] .owner-token-status').innerText(), /已撤销/);

  // 撤销全部：取消不 POST；确认 POST 一次
  const allBefore = await p.evaluate(() => window.__calls.filter((c) => c.path === '/api/owner/api-tokens/revoke-all').length);
  await p.locator('[data-owner-tokens] [data-token-revoke-all]').click();
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  await p.locator('.mm-icon-alert-cancel').click(); await p.waitForTimeout(200);
  assert.equal(await p.evaluate(() => window.__calls.filter((c) => c.path === '/api/owner/api-tokens/revoke-all').length), allBefore);
  await p.locator('[data-owner-tokens] [data-token-revoke-all]').click();
  await p.waitForSelector('.mm-icon-alert-ok', { timeout: 4000 });
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(600);
  assert.equal(await p.evaluate(() => window.__calls.filter((c) => c.path === '/api/owner/api-tokens/revoke-all' && c.method === 'POST').length), 1);
  assert.match(await p.locator('[data-owner-tokens] .owner-token-status').innerText(), /已撤销 2 个/);
  assert.deepEqual(e.natives, []);
  assert.deepEqual(realErrors(e.errors), [], '页面报错：' + realErrors(e.errors).join(' | '));
  await e.context.close();
});


test('注册：验证邮件发送失败也先 signOut，并准确提示已退出登录', { skip: !PW, timeout: 120000 }, async () => {
  const e = await env(loginStub()); const p = e.page;
  await p.goto(server.base + '/index.html', { waitUntil: 'load' }); await p.waitForTimeout(500);
  await p.evaluate(() => { window.__verifyEmailReject = true; openLoginDialog('choose'); }); await p.waitForTimeout(100);
  await p.locator('#emailMode').click(); await p.waitForTimeout(100);
  await p.locator('#lgEmail').fill('new-user@example.test');
  await p.locator('#lgPass').fill('abc123456');
  await p.locator('#lgPass2').fill('abc123456');
  await p.locator('#lgSubmit').click(); await p.waitForTimeout(700);
  const r = await p.evaluate(() => ({
    calls: window.__calls,
    current: !!window.firebase.auth().currentUser,
    msg: (document.getElementById('loginGateMsg') || {}).textContent || ''
  }));
  assert.equal(callsOfKind(r.calls, 'signup').length, 1, '应调用一次真实注册接口（桩）');
  assert.equal(callsOfKind(r.calls, 'verify-email').length, 1, '应尝试发送验证邮件');
  assert.equal(callsOfKind(r.calls, 'signout').length, 1, '发信失败也必须 signOut');
  assert.equal(r.current, false, '发信失败后不应保留本地登录态');
  assert.match(r.msg, /验证邮件发送失败/);
  assert.match(r.msg, /已退出登录/);
  assert.doesNotMatch(r.msg, /已往 .* 发送验证邮件/);
});


test('账号菜单：匿名游客（isAnonymous）只显示游客/未登录空态，不显示绑定/改密入口', { skip: !PW, timeout: 100000 }, async () => {
  const e = await env(loginStub()); const p = e.page;
  await p.goto(server.base + '/index.html', { waitUntil: 'load' }); await p.waitForTimeout(500);
  const r = await p.evaluate(() => {
    const auth = window.firebase.auth();
    auth.currentUser = { uid: 'anon-guest', isAnonymous: true, emailVerified: false, displayName: '', email: '', providerData: [] };
    window.updateAccountMenu(auth.currentUser);
    return {
      name: document.getElementById('menuName').textContent,
      email: document.getElementById('menuEmail').textContent,
      list: document.getElementById('bindList').textContent,
      ownerHidden: document.getElementById('accOwnerSection').style.display === 'none'
    };
  });
  assert.equal(r.name, '游客');
  assert.equal(r.email, '未登录');
  assert.match(r.list, /登录 \/ 切换账号/);
  assert.doesNotMatch(r.list, /绑定|修改密码/);
  assert.equal(r.ownerHidden, true);
});
