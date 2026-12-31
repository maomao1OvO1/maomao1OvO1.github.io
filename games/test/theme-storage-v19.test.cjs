// 运行：node --test-isolation=none --test games/test/theme-storage-v19.test.cjs
/* ============================================================================
   文件：games/test/theme-storage-v19.test.cjs —— 2026-12-31 硬件/摄像头页主题读取的禁用存储回归
   【钉住】
     1) hardware-lab/** 与 camera-test/** 的可执行代码不再直接调用 localStorage.getItem("theme")，
        统一走 site-config.js 暴露的 window.MMTheme.read()（内部 try/catch；禁用存储返回 null 并按默认深色）；
     2) 在 localStorage.getItem 抛 SecurityError 的浏览器环境里，硬件页仍能加 body.dark-mode，
        主题脚本不中断后续页面脚本；
     3) 仅检查本仓库原创硬件/摄像头页面，不联网、不写真实存储/Firestore；不修改任何业务权限。
   【运行】Playwright 缺失时浏览器用例自动 skip，静态用例始终运行。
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
// 仅改动本机测试服务器端口（固定且避开其它测试使用的 3299/3198 等）；无外部连接。
const PORT = Number(process.env.G19_THEME_PORT || 3298);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
function walk(dir) {
  // 递归收集目录下 HTML 文件：参数 dir 物理目录，返回相对 ROOT 的路径数组；纯读文件，不写。
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(p));
    else if (/\.html?$/i.test(ent.name)) out.push(path.relative(ROOT, p));
  }
  return out;
}
function isCommentLine(line) {
  // 判定“这一行是纯注释/说明而非可执行代码”：用于静态扫描，避免把文档中的示例误判成直接存储调用。
  return /^\s*(\/\/|\*|\/\*|<!--|[-*]\s)/.test(line) || /^\s*(读取|主站|本页|启用条件|若|\d+\.)/.test(line);
}
test('静态：硬件/摄像头页面的主题读取统一走 MMTheme.read，不直接 localStorage.getItem("theme")', () => {
  const files = [...walk(path.join(ROOT, 'hardware-lab')), ...walk(path.join(ROOT, 'camera-test'))];
  assert.ok(files.length > 20, '应覆盖硬件/摄像头测试页');
  let themeReaders = 0;
  for (const rel of files) {
    const src = read(rel);
    for (const line of src.split(/\r?\n/)) {
      if (isCommentLine(line)) continue;
      if (line.includes('localStorage.getItem("theme")')) assert.fail('仍直接读取 theme 存储：' + rel + ' -> ' + line.trim().slice(0, 120));
      if (line.includes('window.MMTheme')) {
        themeReaders++;
        assert.ok(/site-config\.js/.test(src), rel + ' 使用 MMTheme 前必须加载 site-config.js');
      }
    }
  }
  assert.ok(themeReaders >= 25, '应有多页通过 MMTheme 读取主题，实际 ' + themeReaders);
  const cfg = read('site-config.js');
  assert.match(cfg, /try \{ return localStorage\.getItem\("theme"\); \} catch \(e\) \{ return null; \}/);
  assert.match(cfg, /read: function \(\) \{ return mmReadTheme\(\); \}/);
});
// 单页在慢机上启动 Firefox + 加载可能超过 90 秒（2026-12-31 PC 全量实测超时）；超时放宽到 4 分钟，断言不变。
test('浏览器：localStorage.getItem("theme") 抛 SecurityError 时硬件页仍应用深色主题且不抛主题错误', { skip: !PW, timeout: 240000 }, async () => {
  if (!PW) return;
  const srv = http.createServer((req, res) => {
    // 本地静态服务器：只读仓库文件，用于加载硬件页；HEAD 也会返回 200，供页脚探针使用。
    let pathname; try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); return res.end('bad'); }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.normalize(path.join(ROOT, pathname));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('forbidden'); }
    fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); return res.end('not found'); } res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(req.method === 'HEAD' ? undefined : data); });
  });
  await new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(PORT, '127.0.0.1', resolve); });
  let browser = null;
  try {
    browser = await PW.firefox.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN', serviceWorkers: 'block' });
    await context.addInitScript(() => {
      // 模拟浏览器禁用站点存储：访问 theme 时抛 SecurityError；其它键仍走原实现，避免影响无关测试。
      const orig = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) {
        if (key === 'theme' || key === 'darkMode') throw new DOMException('storage blocked', 'SecurityError');
        return orig.call(this, key);
      };
    });
    await context.route('**/*', (route) => { const u = route.request().url(); return (u.startsWith('http://127.0.0.1:' + PORT + '/') || u.startsWith('data:') || u.startsWith('blob:')) ? route.continue() : route.abort(); });
    const page = await context.newPage(); const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + PORT + '/hardware-lab/tests/audio.html', { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(250);
    const state = await page.evaluate(() => ({
      dark: document.body.classList.contains('dark-mode'),
      attr: document.documentElement.getAttribute('data-theme'),
      title: document.title,
      hasTheme: !!(window.MMTheme && typeof window.MMTheme.read === 'function'),
      read: window.MMTheme ? window.MMTheme.read() : 'NO_MMTHEME'
    }));
    assert.equal(state.hasTheme, true);
    assert.equal(state.read, null, '禁用存储时 MMTheme.read 应返回 null');
    assert.equal(state.dark, true, '存储抛错时仍按默认深色加 body.dark-mode');
    assert.equal(state.attr, 'dark');
    assert.deepEqual(errors.filter((e) => /SecurityError|localStorage|theme/i.test(e)), [], '主题读取不应抛未捕获的存储错误');
    await context.close();
  } finally {
    if (browser) await browser.close();
    // http.Server.close 会等待空闲的 keep-alive 连接自然断开；测试清理时主动关掉，避免 finally 卡住导致整项超时。
    if (typeof srv.closeAllConnections === 'function') srv.closeAllConnections();
    await new Promise((resolve) => srv.close(resolve));
  }
});
