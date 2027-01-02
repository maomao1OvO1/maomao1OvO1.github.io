// 运行：node --test-isolation=none --test games/test/dialog-component-v16.test.cjs
/* ============================================================================
   文件：games/test/dialog-component-v16.test.cjs —— 2026-12-30 第十六轮：MMDialog 统一弹窗 + 用户可见 emoji 清零（组件/静态部分）
   【钉住】
     1) 全站唯一弹窗层 MMDialog：alert / confirm / prompt / choice / isOpen；所有 alert 一律页内队列
        （window.alert 同步返回 undefined，不再有“普通文字走原生”分支）；confirm/prompt 调用点全部迁移；
        运行时代码不含原生 confirm/prompt；页面加载 site-icons.js?v=2 / site-icons.css?v=4。
     2) 两枚新画图标 icon-tool-honeypot.png / icon-ui-index.png：96×96 RGBA 透明 PNG，MAP 命中（含变体写法），
        进 SW 预缓存（CORE 30 项），owner/index.html 显式显示；textarea placeholder 不再有扩音器 emoji。
     3) 浏览器：MMDialog 队列、标题/按钮/危险色、焦点默认与焦点圈闭、焦点归还、Esc/遮罩/关闭按钮取消、
        prompt 校验/Enter/取消 null、choice 返回值、滚动锁与 mm-dialog-open/close 事件、无原生 dialog。
     4) owner 页新图标引用/加载、MMIcon.html 把 🍯/🗂️/📇 换成新图标、可见文字没有裸露彩色 emoji。
   【运行】node --test-isolation=none --test games/test/dialog-component-v16.test.cjs；Playwright 缺失自动 skip。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const ICON_HONEY = 'assets/icons/icon-tool-honeypot.png';
const ICON_INDEX = 'assets/icons/icon-ui-index.png';
const PAGES_WITH_ICONS = ['index.html', '404.html', 'games.html', 'games/2048.html', 'games/snake.html', 'games/fish.html', 'games/gomoku.html', 'games/tictactoe.html', 'games/chess.html', 'games/go/index.html', 'games/xiangqi.html', 'games/junqi.html', 'games/airplane.html', 'games/monopoly.html', 'games/admin.html', 'games/contact-manager.html', 'owner/index.html', 'owner/honeypot.html', 'tts-web/index.html'];

// 粗略去掉 JS 注释（只用于静态扫描调用点；字符串里的 // 可能被误删，但不会误报调用）
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
}

test('静态：site-icons.js 只剩一套 MMDialog；alert 全部页内、无原生普通提示分支', () => {
  const src = read('site-icons.js');
  assert.match(src, /window\.MMDialog = MMDialog/);
  assert.match(src, /alert: mmAlert/);
  assert.match(src, /confirm: mmConfirm/);
  assert.match(src, /prompt: mmPrompt/);
  assert.match(src, /choice: mmChoice/);
  assert.match(src, /isOpen: function \(\) \{ return !!dialogState; \}/);
  assert.match(src, /window\.alert = function \(message\) \{/);
  assert.match(src, /enqueueDialog\('alert', message, \{\}, null\);\s*\n\s*return undefined;/);
  assert.ok(!src.includes('nativeAlert'), '不应保留原生 alert 引用/回退分支');
  assert.ok(!/hasMapped\(text\)\)\s*return\s+nativeAlert/.test(src), '不应再有“普通文字走原生 alert”的分支');
  assert.ok(!src.includes('普通提示仍原生'));
  // 队列/焦点/事件/滚动锁
  for (const token of ['dialogQueue', 'dialogState', 'mm-dialog-open', 'mm-dialog-close', 'mm-dialog-open', 'aria-modal', 'aria-labelledby', 'aria-describedby', 'role', 'mm-icon-alert-close', 'mm-icon-alert-actions', 'mm-icon-alert-cancel', 'mm-icon-alert-ok--danger', 'mm-icon-alert-input', 'mm-icon-alert-error', 'mm-icon-alert-choices', 'mm-icon-alert-choice']) {
    assert.ok(src.includes(token) || read('site-icons.css').includes(token), '缺少 ' + token);
  }
  // 滚动锁与按钮/输入/选择样式
  const css = read('site-icons.css');
  for (const token of ['html.mm-dialog-open', 'body.mm-dialog-open', 'overflow: hidden', '.mm-icon-alert-actions', '.mm-icon-alert-cancel', '.mm-icon-alert-ok--danger', '.mm-icon-alert-input', '.mm-icon-alert-choices', 'min-height: 44px', 'justify-content: flex-end']) {
    assert.ok(css.includes(token), 'site-icons.css 缺少 ' + token);
  }
});

test('静态：运行时代码不再直接调用原生 confirm/prompt；已迁移调用点齐全', () => {
  const exts = ['.html', '.js'];
  const skipDir = /(^|\/)(?:\.git|node_modules|games\/test|_demo|games\/stockfish|games\/go\/katago-test|tts-web\/sherpa[^/]*|old-admin)(\/|$)/;
  const bad = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = path.relative(ROOT, path.join(dir, ent.name)).replace(/\\/g, '/');
      if (skipDir.test(rel)) continue;
      if (ent.isDirectory()) { walk(path.join(dir, ent.name)); continue; }
      if (!exts.some((e) => ent.name.endsWith(e))) continue;
      if (rel === 'site-icons.js') continue; // 内部只实现 window.alert 包装，不调用原生 confirm/prompt
      let src = read(rel);
      if (rel.endsWith('.html')) {
        // 只检查内联脚本与内联事件属性；正文文案不参与
        src = (src.match(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/g) || []).join('\n') + '\n' + (src.match(/\son\w+="[^"]*"/g) || []).join('\n');
      }
      const code = stripComments(src);
      const re = /(^|[^A-Za-z0-9_$.])(?:window\.)?(confirm|prompt)\s*\(/g;
      let m;
      while ((m = re.exec(code))) bad.push(rel + ' -> ' + m[2] + '(');
    }
  };
  walk(ROOT);
  assert.deepEqual(bad, [], '仍存在原生 confirm/prompt 调用：' + bad.join(', '));
  // 典型迁移点静态核对
  for (const [file, token] of [
    ['login.js', 'window.MMDialog.confirm'],
    ['games/admin.html', 'window.MMDialog.prompt'], ['games/admin.html', 'window.MMDialog.confirm'],
    ['js/home/07-td-update-button.js', 'window.MMDialog.confirm'],
    ['blog/blog-admin.js', 'window.MMDialog.confirm'],
    ['tts-web/app.js', 'window.MMDialog.confirm'],
    ['owner/visit-log.js', 'window.MMDialog.confirm'],
    ['owner/owner.js', 'window.MMDialog.confirm'],
    ['games/admin.html', 'validate:'], ['games/chess.html', 'window.MMDialog.choice'],
    ['games/chess.html', 'chooseChessPromotion'], ['games/chess.html', 'onlinePromotionPending'],
    ['games/2048.html', 'window.MMDialog.confirm'], ['games/snake.html', 'window.MMDialog.confirm'],
    ['games/fish.html', 'window.MMDialog.confirm'], ['games/gomoku.html', 'window.MMDialog.confirm'],
    ['games/tictactoe.html', 'window.MMDialog.confirm'], ['games/go/index.html', 'window.MMDialog.confirm'],
    ['games/xiangqi.html', 'window.MMDialog.confirm'], ['games/junqi.html', 'window.MMDialog.confirm'],
    ['games/airplane.html', 'window.MMDialog.confirm'], ['games/monopoly.html', 'window.MMDialog.confirm'],
    ['games/contact-manager.html', 'window.MMDialog.confirm']
  ]) {
    assert.ok(read(file).includes(token), file + ' 缺少迁移标志 ' + token);
  }
  // TTS 旧的自定义 <dialog id="clearDialog"> 与原生 confirm fallback 已移除
  assert.ok(!read('tts-web/app.js').includes('window.confirm'));
  assert.ok(!read('tts-web/index.html').includes('id="clearDialog"'));
  // owner fallback 不再用 window.confirm
  assert.ok(!read('owner/owner.js').includes('window.confirm'));
});

test('静态：所有页面加载新版 site-icons.js/css；页面站点图标引用覆盖 owner 缺图标项', () => {
  const pagesWith = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = path.relative(ROOT, path.join(dir, ent.name)).replace(/\\/g, '/');
      if (/(^|\/)(?:\.git|node_modules|games\/test|_demo|games\/stockfish|games\/go\/katago-test|tts-web\/sherpa|old-admin)(\/|$)/.test(rel)) continue;
      if (ent.isDirectory()) { walk(path.join(dir, ent.name)); continue; }
      if (!ent.name.endsWith('.html')) continue;
      const s = read(rel);
      if (s.includes('site-icons.js?v=1') || s.includes('site-icons.css?v=3')) assert.fail(rel + ' 仍引用旧版 site-icons');
      if (s.includes('site-icons.js')) {
        pagesWith.push(rel);
        assert.ok(s.includes('site-icons.js?v=2'), rel + ' 应加载 site-icons.js?v=2');
        assert.ok(s.includes('site-icons.css?v=4'), rel + ' 应加载 site-icons.css?v=4');
      }
    }
  };
  walk(ROOT);
  assert.ok(pagesWith.length >= 70, '应检查到至少 70 个带站点图标的页面，实际 ' + pagesWith.length);
  for (const rel of ['owner/index.html', 'owner/honeypot.html', ...PAGES_WITH_ICONS]) {
    assert.ok(pagesWith.includes(rel), rel + ' 应加载 site-icons');
  }
  // owner 缺图标项：显式引用新 PNG / 其余 emoji 已换成现有 PNG；placeholder 删除扩音器
  const owner = read('owner/index.html');
  for (const [icon, old] of [['icon-tool-honeypot', '🍯'], ['icon-ui-index', '🗂️']]) {
    assert.ok(owner.includes('/assets/icons/' + icon + '.png'), 'owner 应显式引用 ' + icon);
    assert.ok(!owner.includes(old), 'owner 不应再有原始 emoji ' + old);
  }
  assert.ok(!owner.includes('📢'), '公告 placeholder 不应再有扩音器 emoji');
  assert.ok(owner.includes('placeholder="例如：博客开张：文章和感言都会发在这里"'));
  // 其余真实 emoji 也都已显式换成 PNG（引号符号 ❝ 不是彩色 emoji，保留）
  const emojiRe = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;
  for (const line of owner.split('\n')) {
    if (line.includes('<script') || line.includes('<style') || line.trim().startsWith('*') || line.trim().startsWith('//')) continue;
    const visible = line.replace(/❝/g, ''); // ❝ 是引用排版符号，不是彩色 emoji，按需求保留
    assert.ok(!emojiRe.test(visible), 'owner 正文仍残留 emoji：' + line.trim().slice(0, 100));
  }
});

test('静态：全站运行时页面 title/meta 无 emoji；未自动增强页面正文无裸露 emoji（honeypot 锁图标已换 PNG）', () => {
  const emojiRe = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/u;
  const allowed = new Set('♔♕♖♗♘♙♚♛♜♝♞♟★☆✓✔✕✖←→↑↓↔↕❝');
  const bad = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = path.relative(ROOT, path.join(dir, ent.name)).replace(/\\/g, '/');
      if (/(^|\/)(?:\.git|node_modules|_demo|audit|games\/test|games\/td|old-admin|hardware-lab)(\/|$)|games\/stockfish|games\/go\/katago-test/.test(rel)) continue;
      if (ent.isDirectory()) { walk(path.join(dir, ent.name)); continue; }
      if (!ent.name.endsWith('.html')) continue;
      const s = read(rel);
      for (const m of s.matchAll(/<title[^>]*>([\s\S]*?)<\/title>/gi)) if (emojiRe.test(m[1])) bad.push(rel + ' title: ' + m[1].slice(0, 40));
      for (const m of s.matchAll(/<meta\b[^>]*>/gi)) if (emojiRe.test(m[0])) bad.push(rel + ' meta: ' + m[0].slice(0, 70));
      const auto = s.includes('data-mm-auto-icons') || s.includes('data-auto-icons');
      if (!auto) {
        const body = s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, '').replace(/<[^>]+>/g, ' ');
        const rem = [...new Set([...body].filter((ch) => emojiRe.test(ch) && !allowed.has(ch)))];
        if (rem.length) bad.push(rel + ' body: ' + rem.join(''));
      }
    }
  };
  walk(ROOT);
  assert.deepEqual(bad, [], '仍有可见 emoji：' + bad.join(' | '));
  const hp = read('owner/honeypot.html');
  assert.ok(hp.includes('/assets/icons/icon-privacy-lock.png'), 'honeypot 锁图标应显式使用 PNG');
  assert.ok(!hp.includes('🔒'), 'honeypot 不应再有原始锁 emoji');
});

test('静态：新图标为 96×96 RGBA PNG、MAP 命中、SW CORE 30 项预缓存并含版本号', () => {
  for (const rel of [ICON_HONEY, ICON_INDEX]) {
    assert.ok(exists(rel), '缺少 ' + rel);
    const b = fs.readFileSync(path.join(ROOT, rel));
    assert.equal(b.readUInt32BE(16), 96, rel + ' 宽应为 96');
    assert.equal(b.readUInt32BE(20), 96, rel + ' 高应为 96');
    assert.equal(b[24], 8, rel + ' 位深应为 8');
    assert.equal(b[25], 6, rel + ' 颜色类型应为 RGBA(6)');
    assert.ok(b.length > 2000, rel + ' 文件不应为空');
  }
  const icons = read('site-icons.js');
  for (const key of ['"🍯": "icon-tool-honeypot"', '"🗂️": "icon-ui-index"', '"🗂": "icon-ui-index"', '"📇": "icon-ui-index"']) assert.ok(icons.includes(key), 'MAP 缺 ' + key);
  const sw = read('sw.js');
  assert.ok(sw.includes('/assets/icons/icon-tool-honeypot.png'), 'SW CORE 缺蜂蜜罐图标');
  assert.ok(sw.includes('/assets/icons/icon-ui-index.png'), 'SW CORE 缺卡片索引图标');
  assert.ok(sw.includes('/site-icons.js?v=2') && sw.includes('/site-icons.css?v=4'));
  assert.ok(sw.includes('const CACHE_NAME = "maomao-v168"'));
  assert.ok(sw.includes('/main.js?v=73'));
  const core = /CORE_ASSETS = \[([\s\S]*?)\n\];/.exec(sw)[1];
  const list = [...core.matchAll(/^\s*"([^"]+)"/gm)].map((m) => m[1]);
  assert.equal(list.length, 30, 'CORE 应为 30 项，实际 ' + list.length);
  for (const must of ['/assets/icons/icon-tool-honeypot.png', '/assets/icons/icon-ui-index.png', '/site-icons.js?v=2', '/site-icons.css?v=4', '/main.js?v=73']) assert.ok(list.includes(must), 'CORE 缺 ' + must);
});

// ---------------- 浏览器 ----------------
const PW = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean).map((p) => { try { return require(p); } catch (e) { return null; } }).find(Boolean) || null;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const PORT = Number(process.env.G16C_PORT || 3195);
function startServer() {
  const srv = http.createServer((req, res) => {
    let pathname; try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); return res.end('bad'); }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.normalize(path.join(ROOT, pathname));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('forbidden'); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(data);
    });
  });
  return new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(PORT, '127.0.0.1', () => resolve({ srv, base: 'http://127.0.0.1:' + PORT })); });
}
let browser = null, server = null;
async function newPage(routeExtra) {
  if (!browser) browser = await PW.firefox.launch({ headless: true });
  if (!server) server = await startServer();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN' });
  const page = await context.newPage();
  const errors = [], natives = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', (d) => { natives.push(d.type() + ': ' + d.message()); d.dismiss().catch(() => {}); });
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (routeExtra) { const handled = routeExtra(route, u); if (handled) return; }
    return (u.startsWith(server.base + '/') || u.startsWith('data:') || u.startsWith('blob:')) ? route.continue() : route.abort();
  });
  return { context, page, errors, natives };
}
test.after(async () => { if (browser) { try { await browser.close(); } catch (e) {} } if (server && server.srv) await new Promise((r) => server.srv.close(r)); });

// MMDialog 在 setTimeout(30ms) 后才聚焦（site-icons.js）；全量并发满载时固定 60/80ms 等待偶发不够。
// 下面在读取焦点前等条件成立，其余断言保持原样（不降低要求）。
async function waitDialogFocus(p, check, arg) {
  await p.waitForFunction(check, arg, { timeout: 4000 });
}
test('浏览器：MMDialog 队列、焦点、取消/确认、prompt 校验、choice、事件与滚动锁（0 原生 dialog）', { skip: !PW, timeout: 180000 }, async () => {
  const env = await newPage(); const p = env.page;
  await p.goto(server.base + '/404.html', { waitUntil: 'load' }); await p.waitForTimeout(300);
  const api = await p.evaluate(() => ({ alert: typeof MMDialog.alert, confirm: typeof MMDialog.confirm, prompt: typeof MMDialog.prompt, choice: typeof MMDialog.choice, isOpen: typeof MMDialog.isOpen, iconAlert: typeof MMIcon.alert, img: MMIcon.html('🍯 🗂️ 🗂 📇'), js: [...document.querySelectorAll('img.mm-emoji-icon')].length }));
  assert.equal(api.alert, 'function'); assert.equal(api.confirm, 'function'); assert.equal(api.prompt, 'function'); assert.equal(api.choice, 'function'); assert.equal(api.isOpen, 'function'); assert.equal(api.iconAlert, 'function');
  assert.ok(api.img.includes('icon-tool-honeypot.png') && (api.img.match(/icon-ui-index\.png/g) || []).length === 3, 'MMIcon.html 应把新 emoji 换成新图标：' + api.img);
  // 准备焦点按钮与事件监听
  await p.evaluate(() => {
    const b = document.createElement('button'); b.id = 'focusTest'; b.textContent = 'opener'; document.body.appendChild(b);
    window.__ev = []; ['mm-dialog-open', 'mm-dialog-close'].forEach((n) => { document.addEventListener(n, () => window.__ev.push('doc:' + n)); window.addEventListener(n, () => window.__ev.push('win:' + n)); });
  });
  await p.focus('#focusTest');
  // 队列：两条 alert + 一条危险 confirm + 同步 window.alert
  const queued = await p.evaluate(() => {
    window.__ans = {};
    MMDialog.alert('第一条 🍯').then((v) => { window.__ans.a1 = v; });
    MMDialog.alert('第二条').then((v) => { window.__ans.a2 = v; });
    MMDialog.confirm('确定执行危险操作吗？', { tone: 'danger' }).then((v) => { window.__ans.c = v; });
    window.__ret = window.alert('同步第三条');
    return { ret: window.__ret, open: MMDialog.isOpen() };
  });
  assert.equal(queued.ret, undefined, 'window.alert 必须同步返回 undefined');
  assert.equal(queued.open, true);
  await p.waitForTimeout(80);
  await waitDialogFocus(p, () => document.activeElement && document.activeElement.className === 'mm-icon-alert-ok');
  let st = await p.evaluate(() => ({
    cards: document.querySelectorAll('.mm-icon-alert').length, title: document.querySelector('.mm-icon-alert-title').textContent,
    text: document.querySelector('.mm-icon-alert-text').textContent, imgs: [...document.querySelectorAll('.mm-icon-alert-text img')].map((i) => i.getAttribute('src')),
    ok: document.querySelector('.mm-icon-alert-ok').textContent, btns: [...document.querySelectorAll('.mm-icon-alert-actions button')].map((b) => b.textContent),
    danger: document.querySelector('.mm-icon-alert-ok').classList.contains('mm-icon-alert-ok--danger'), focus: document.activeElement.className,
    htmlCls: document.documentElement.classList.contains('mm-dialog-open'), bodyCls: document.body.classList.contains('mm-dialog-open'),
    overflow: getComputedStyle(document.body).overflow, events: window.__ev.slice(), backdrop: getComputedStyle(document.querySelector('.mm-icon-alert-backdrop')).zIndex
  }));
  assert.equal(st.cards, 1); assert.equal(st.title, '提示'); assert.ok(st.text.includes('第一条')); assert.deepEqual(st.imgs, ['/assets/icons/icon-tool-honeypot.png']);
  assert.equal(st.ok, '知道了'); assert.deepEqual(st.btns, ['知道了']); assert.equal(st.focus, 'mm-icon-alert-ok'); assert.ok(st.htmlCls && st.bodyCls); assert.equal(st.overflow, 'hidden');
  assert.ok(st.events.includes('doc:mm-dialog-open') && st.events.includes('win:mm-dialog-open'), '应派发 mm-dialog-open 到 document/window');
  assert.ok(Number(st.backdrop) >= 10080);
  // 焦点圈闭：Shift+Tab -> 关闭按钮，Tab -> 知道了
  await p.keyboard.press('Shift+Tab'); assert.equal(await p.evaluate(() => document.activeElement.className), 'mm-icon-alert-close');
  await p.keyboard.press('Tab'); assert.equal(await p.evaluate(() => document.activeElement.className), 'mm-icon-alert-ok');
  // 点「知道了」→ 第二条 alert
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(80);
  st = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title').textContent, text: document.querySelector('.mm-icon-alert-text').textContent, open: MMDialog.isOpen() }));
  assert.equal(st.title, '提示'); assert.equal(st.text, '第二条'); assert.equal(st.open, true);
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(80);
  // 危险 confirm：取消在左、确定在右且危险红、焦点在取消
  await waitDialogFocus(p, () => document.activeElement && document.activeElement.textContent === '取消');
  st = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title').textContent, btns: [...document.querySelectorAll('.mm-icon-alert-actions button')].map((b) => [b.textContent, b.className]), focus: document.activeElement.textContent, danger: document.querySelector('.mm-icon-alert-ok').classList.contains('mm-icon-alert-ok--danger') }));
  assert.equal(st.title, '请确认'); assert.deepEqual(st.btns, [['取消', 'mm-icon-alert-cancel'], ['确定', 'mm-icon-alert-ok mm-icon-alert-ok--danger']]); assert.equal(st.focus, '取消'); assert.equal(st.danger, true);
  // Esc → false
  await p.keyboard.press('Escape'); await p.waitForTimeout(80);
  let ans = await p.evaluate(() => ({ ans: window.__ans, title: document.querySelector('.mm-icon-alert-title').textContent, text: document.querySelector('.mm-icon-alert-text').textContent, open: MMDialog.isOpen() }));
  assert.equal(ans.ans.c, false); assert.equal(ans.ans.a1, undefined); assert.equal(ans.ans.a2, undefined); assert.equal(ans.text, '同步第三条');
  // 关闭按钮 → 队列清空、焦点归还、class 移除、close 事件
  await p.locator('.mm-icon-alert-close').click(); await p.waitForTimeout(80);
  st = await p.evaluate(() => ({ open: MMDialog.isOpen(), cards: document.querySelectorAll('.mm-icon-alert').length, focus: document.activeElement.id, htmlCls: document.documentElement.classList.contains('mm-dialog-open'), bodyCls: document.body.classList.contains('mm-dialog-open'), events: window.__ev }));
  assert.equal(st.open, false); assert.equal(st.cards, 0); assert.equal(st.focus, 'focusTest'); assert.equal(st.htmlCls, false); assert.equal(st.bodyCls, false);
  assert.ok(st.events.includes('doc:mm-dialog-close') && st.events.includes('win:mm-dialog-close'));
  // 普通 confirm：默认焦点确定、点击确定 true
  await p.evaluate(() => { MMDialog.confirm('普通确认').then((v) => { window.__c2 = v; }); }); await p.waitForTimeout(60);
  await waitDialogFocus(p, () => document.activeElement && document.activeElement.textContent === '确定');
  st = await p.evaluate(() => ({ focus: document.activeElement.textContent, order: [...document.querySelectorAll('.mm-icon-alert-actions button')].map((b) => b.textContent) }));
  assert.equal(st.focus, '确定'); assert.deepEqual(st.order, ['取消', '确定']);
  await p.locator('.mm-icon-alert-ok').click(); await p.waitForTimeout(60);
  assert.equal(await p.evaluate(() => window.__c2), true);
  // 遮罩点击 = 取消
  await p.evaluate(() => { MMDialog.confirm('点遮罩取消').then((v) => { window.__c3 = v; }); }); await p.waitForTimeout(80);
  await p.locator('.mm-icon-alert-backdrop').click({ position: { x: 6, y: 6 } }); await p.waitForTimeout(60);
  assert.equal(await p.evaluate(() => window.__c3), false);
  // prompt：默认值、焦点、校验错误、Enter 提交、取消 null
  await p.evaluate(() => { MMDialog.prompt('请输入分数', { title: '修改分数', value: '123', placeholder: '数字', validate: (v) => /^-?\d+$/.test(String(v).trim()) ? true : '分数无效' }).then((v) => { window.__p1 = v; }); });
  await p.waitForTimeout(80);
  await waitDialogFocus(p, () => document.activeElement === document.querySelector('.mm-icon-alert-input'));
  st = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title').textContent, val: document.querySelector('.mm-icon-alert-input').value, ph: document.querySelector('.mm-icon-alert-input').placeholder, focus: document.activeElement === document.querySelector('.mm-icon-alert-input'), btns: [...document.querySelectorAll('.mm-icon-alert-actions button')].map((b) => b.textContent) }));
  assert.equal(st.title, '修改分数'); assert.equal(st.val, '123'); assert.equal(st.ph, '数字'); assert.equal(st.focus, true); assert.deepEqual(st.btns, ['取消', '确定']);
  await p.locator('.mm-icon-alert-input').fill('abc'); await p.keyboard.press('Enter'); await p.waitForTimeout(60);
  st = await p.evaluate(() => ({ open: MMDialog.isOpen(), err: document.querySelector('.mm-icon-alert-error').textContent, hidden: document.querySelector('.mm-icon-alert-error').hidden, invalid: document.querySelector('.mm-icon-alert-input').getAttribute('aria-invalid') }));
  assert.equal(st.open, true); assert.equal(st.err, '分数无效'); assert.equal(st.hidden, false); assert.equal(st.invalid, 'true');
  await p.locator('.mm-icon-alert-input').fill('456'); await p.keyboard.press('Enter'); await p.waitForTimeout(80);
  st = await p.evaluate(() => ({ open: MMDialog.isOpen(), v: window.__p1 }));
  assert.equal(st.open, false); assert.equal(st.v, '456');
  await p.evaluate(() => { MMDialog.prompt('取消我').then((v) => { window.__p2 = v; }); }); await p.waitForTimeout(60);
  await p.keyboard.press('Escape'); await p.waitForTimeout(60);
  assert.equal(await p.evaluate(() => window.__p2), null);
  // choice：值返回、Esc null、取消按钮
  await p.evaluate(() => {
    MMDialog.choice('兵升变：请选择', { title: '兵升变', choices: [{ value: 'Q', label: '后', glyph: '♕' }, { value: 'R', label: '车', glyph: '♖' }, { value: 'B', label: '象', glyph: '♗' }, { value: 'N', label: '马', glyph: '♘' }] }).then((v) => { window.__ch1 = v; });
  }); await p.waitForTimeout(80);
  st = await p.evaluate(() => ({ title: document.querySelector('.mm-icon-alert-title').textContent, choices: [...document.querySelectorAll('.mm-icon-alert-choice')].map((b) => b.textContent), btns: [...document.querySelectorAll('.mm-icon-alert-actions button')].map((b) => b.textContent) }));
  assert.equal(st.title, '兵升变'); assert.deepEqual(st.choices, ['♕后', '♖车', '♗象', '♘马']); assert.deepEqual(st.btns, ['取消']);
  await p.locator('.mm-icon-alert-choice').nth(1).click(); await p.waitForTimeout(60);
  assert.equal(await p.evaluate(() => window.__ch1), 'R');
  await p.evaluate(() => { MMDialog.choice('再选', { choices: [{ value: 'Q', label: '后' }] }).then((v) => { window.__ch2 = v; }); }); await p.waitForTimeout(60);
  await p.keyboard.press('Escape'); await p.waitForTimeout(60);
  assert.equal(await p.evaluate(() => window.__ch2), null);
  // 排队时只显示 1 个：第三条等确认关闭后才出现；此处由上面的队列验证覆盖
  assert.deepEqual(env.natives, [], '不应出现任何原生 dialog：' + env.natives.join(' | '));
  const realErrs = env.errors.filter((e) => !/Cross-Origin Request Blocked|firestore\.googleapis\.com|gstatic\.com|net::ERR|Failed to load resource/i.test(e));
  assert.deepEqual(realErrs, [], '组件测试不应有报错：' + realErrs.join(' | '));
  await env.context.close();
});

test('浏览器：owner 新图标可用、MMIcon 转换新 emoji 为 PNG、可见文字无裸露彩色 emoji（0 原生 dialog）', { skip: !PW, timeout: 150000 }, async () => {
  const env = await newPage(); const p = env.page;
  // owner 页：隐藏的工作台也检查 DOM 引用，图片文件单独请求验证
  await p.goto(server.base + '/owner/index.html', { waitUntil: 'load' }); await p.waitForTimeout(600);
  const own = await p.evaluate(() => ({
    tools: [...document.querySelectorAll('.owner-tool-card img.mm-emoji-icon')].map((i) => i.getAttribute('src')),
    placeholders: [...document.querySelectorAll('textarea')].map((t) => t.getAttribute('placeholder') || ''),
    text: document.body.textContent,
    imgs: [...document.querySelectorAll('.owner-tool-card img.mm-emoji-icon')].map((i) => i.getAttribute('src'))
  }));
  for (const src of ['/assets/icons/icon-tool-honeypot.png', '/assets/icons/icon-ui-index.png']) assert.ok(own.imgs.includes(src), 'owner 应引用 ' + src + '，实际 ' + JSON.stringify(own.imgs));
  assert.ok(!own.placeholders.some((t) => t.includes('📢')), 'placeholder 不应再有扩音器 emoji');
  for (const bad of ['🍯', '🗂️', '🗂', '📇', '📢']) assert.ok(!own.text.includes(bad), 'owner 文本不应残留 ' + bad);
  // 新图标真实可加载、96×96 且四角透明（在浏览器里画出 PNG 再读像素）
  const iconCheck = await p.evaluate(async () => {
    function check(src) {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas'); c.width = 96; c.height = 96; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
          resolve({ ok: true, w: img.naturalWidth, h: img.naturalHeight, corner: g.getImageData(0, 0, 1, 1).data[3], center: g.getImageData(48, 48, 1, 1).data[3] });
        };
        img.onerror = () => resolve({ ok: false });
        img.src = src;
      });
    }
    return Promise.all([check('/assets/icons/icon-tool-honeypot.png'), check('/assets/icons/icon-ui-index.png')]);
  });
  for (const r of iconCheck) { assert.equal(r.ok, true); assert.equal(r.w, 96); assert.equal(r.h, 96); assert.equal(r.corner, 0, '透明圆角外应为 alpha 0'); assert.ok(r.center > 0, '中心应有图案'); }
  // MMIcon.html / enhance 对 🍯 🗂️ 🗂 📇 都命中新图标
  const conv = await p.evaluate(() => {
    const box = document.createElement('div'); box.innerHTML = MMIcon.html('🍯🗂️🗂📇'); document.body.appendChild(box);
    const srcs = [...box.querySelectorAll('img')].map((i) => i.getAttribute('src'));
    const imgs = [...box.querySelectorAll('img')]; return new Promise((resolve) => setTimeout(() => resolve({ srcs, loaded: imgs.every((i) => i.naturalWidth === 96) }), 400));
  });
  assert.deepEqual(conv.srcs, ['/assets/icons/icon-tool-honeypot.png', '/assets/icons/icon-ui-index.png', '/assets/icons/icon-ui-index.png', '/assets/icons/icon-ui-index.png']);
  assert.equal(conv.loaded, true, '替换后的新图标应成功加载为 96px');
  assert.deepEqual(env.natives, []);
  // owner 页会请求站外 Firestore/Google 服务；测试环境主动中止外网，只过滤这类网络噪声，页面自身脚本错误仍会失败。
  const realErrors = env.errors.filter((e) => !/Cross-Origin Request Blocked|firestore\.googleapis\.com|gstatic\.com|net::ERR|Failed to load resource/i.test(e));
  assert.deepEqual(realErrors, [], 'owner 页不应有脚本错误：' + realErrors.join(' | '));
  await env.context.close();
});
