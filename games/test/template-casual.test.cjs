// 运行：node --test --test-isolation=none games/test/template-casual.test.cjs
/* ============================================================================
   文件：games/test/template-casual.test.cjs —— 第十一轮模板 A：5 款休闲单机页统一中国象棋标准模板
   【范围】games/2048.html、games/snake.html、games/fish.html、games/typing.html、games/guess.html。
   【钉住】
     1) 静态：head 加载 /games/game-template.css?v=1 + /games/game-template.js?v=1；body.gt-page + data-game-id；
        统一页首（gt-topline/gt-kicker/gt-crumb/唯一 gt-back/gt-hero/gt-title/gt-mode/gt-lead/gt-actions）、
        gt-play（gt-status-bar / gt-card / gt-controls）、gt-info 两张卡（本机战绩 4 个 gt-stat + 规则速览 +
        查看完整规则 + 内联 #fullRules）、gt-tagline；旧 hero/旧返回/旧外层面板已清理；
        原有 DOM id、事件入口、脚本、存储键与上报口径全部保留；不出现两套标题/两个返回。
     2) 真实浏览器（Playwright-core + Firefox；找不到自动 skip）：390×844 / 1440×900 × 亮/暗 20 次加载：
        0 console/pageerror、无横向溢出、唯一 h1 与唯一 .gt-back、可见按钮/返回链接高度 ≥44、页脚存在、
        本机战绩 4 项与规则速览/完整规则可展开；主要玩法：2048 方向合并、贪吃蛇开始/重开、大鱼暂停/结算、
        打字开始与完成、猜数字输入与锁定。截图只在设置 TEMPLATE_CASUAL_EVIDENCE 时写入该目录。
   【运行方式】仓库根目录：node --test --test-isolation=none games/test/template-casual.test.cjs
        可设 TEMPLATE_CASUAL_EVIDENCE=/storage/emulated/0/dsh/audit18-20261229/template-casual/ 输出截图；
        自起静态服务端口 3181（TEMPLATE_CASUAL_PORT 可覆盖）；外部请求一律中止，reportScore 用本地桩，绝不写线上排行榜。
   【修改注意】不要为了通过测试去改玩法/存储/上报口径或删除原 DOM id；测试只读页面并只在内存里改测试状态。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PORT = Number(process.env.TEMPLATE_CASUAL_PORT || 3181);
const EVIDENCE_DIR = process.env.TEMPLATE_CASUAL_EVIDENCE || '';
if (EVIDENCE_DIR) fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const PAGES = {
  '2048': 'games/2048.html',
  snake: 'games/snake.html',
  fish: 'games/fish.html',
  typing: 'games/typing.html',
  guess: 'games/guess.html',
};
const HTML = Object.fromEntries(Object.entries(PAGES).map(([k, v]) => [k, read(v)]));

// 去掉 CSS/JS/注释后的真实 DOM 文本，避免把旧规则/旧注释误当成 DOM 结构。
function domOnly(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
}
const count = (s, re) => (s.match(re) || []).length;
// 只统计 class 属性 token 精确命中（避免 gt-stat 误匹配 gt-stat__num / gt-stat-grid）。
function countClass(dom, cls) {
  let n = 0;
  for (const m of dom.matchAll(/class="([^"]*)"/g)) if (m[1].split(/\s+/).includes(cls)) n++;
  return n;
}
const hasClass = (s, cls) => countClass(s, cls) > 0;

// 每页必须保留的原始 DOM id（真实玩法/统计/无障碍挂钩）与旧外层清理项。
const CONTRACT = {
  '2048': {
    ids: ['game', 'score', 'stats', 'gameTip', 'gameA11y', 'a11yBoardDesc'],
    oldHero: ['back-home', 'hud', 'game-box'],
    report: 'reportScore("2048", score)',
    storage: "STATS_KEY = 'game2048_stats'",
    keepClasses: ['game-actions'],
  },
  snake: {
    ids: ['game', 'score', 'stats', 'stateBar', 'boardFrame', 'resultPanel', 'resultTitle', 'resultScore', 'resultScoreValue', 'resultNote', 'resultBadge', 'soundToggle', 'snakeShapeDesc'],
    oldHero: ['back-home', 'hud', 'game-box'],
    report: 'reportScore("snake", score)',
    storage: "HIGH_SCORE_KEY = 'snake_high_score'",
    keepClasses: ['board-frame', 'pad'],
  },
  fish: {
    ids: ['gameCanvas', 'score', 'stats', 'info', 'fishStatus', 'pauseBtn', 'fishOverlay', 'fishOverlayTitle', 'fishOverlayDesc', 'fishAgainBtn', 'fishCloseBtn', 'fishKeysHelp'],
    oldHero: ['back-home', 'fish-hud', 'game-box'],
    report: 'reportScore("fish", score)',
    storage: "STATS_KEY = 'fish_high_score'",
    keepClasses: ['fish-stage'],
  },
  typing: {
    ids: ['text', 'input', 'typingStatus', 'typingStartBtn', 'typingProgressBar', 'typingProgressCount', 'result', 'typingHint', 'stage'],
    oldHero: ['back-home', 'typing-hero', 'typing-kicker', 'typing-badge', 'game-box'],
    report: 'reportScore("typing", speed)',
    storage: null,
    keepClasses: ['typing-actions'],
  },
  guess: {
    ids: ['guess', 'guessSubmit', 'guessReset', 'result', 'guessLockHint'],
    oldHero: ['back-home', 'guess-hero', 'guess-kicker', 'guess-badge', 'game-box'],
    report: 'reportScore("guess", count)',
    storage: null,
    keepClasses: ['guess-actions'],
  },
};

// ---------- 静态用例 ----------
test('模板接入：head 加载统一模板，body 带 gt-page 与 data-game-id，唯一 h1/.gt-title 与唯一 .gt-back', () => {
  for (const [key, html] of Object.entries(HTML)) {
    assert.match(html, /<link rel="stylesheet" href="\/games\/game-template\.css\?v=3">/, key + ' 应加载 game-template.css?v=1');
    assert.match(html, /<script src="\/games\/game-template\.js\?v=1" defer><\/script>/, key + ' 应在 head 以 defer 加载 game-template.js?v=1');
    const head = html.slice(0, html.indexOf('</head>'));
    assert.match(head, /game-template\.css\?v=3/, key + ' 模板 CSS 应在 head');
    assert.match(head, /game-template\.js\?v=1/, key + ' 模板 JS 应在 head');
    assert.match(head, /game-buttons\.css\?v=3/, key + ' 统一按钮样式表应在 head');
    assert.ok(head.indexOf('game-buttons.css') > head.indexOf('game-template.css'), key + ' 统一按钮样式表应在 game-template.css 之后');
    assert.ok(head.indexOf('game-template.css') > head.indexOf('game-layout.css'), key + ' 模板 CSS 应在 game-layout.css 之后以便覆盖');
    assert.match(html, new RegExp('<body class="[^"]*\\bgt-page\\b[^"]*" data-game-id="' + key + '">'), key + ' body 应有 gt-page 与 data-game-id="' + key + '"');

    const dom = domOnly(html);
    assert.equal(count(dom, /<h1\b/g), 1, key + ' 必须只有一个 h1');
    assert.match(dom, /<h1 class="gt-title">/, key + ' h1 应使用 .gt-title');
    assert.equal(countClass(dom, 'gt-title'), 1, key + ' .gt-title 应唯一');
    assert.equal(countClass(dom, 'gt-back'), 1, key + ' .gt-back 应唯一');
    assert.equal(countClass(dom, 'back-home'), 0, key + ' 旧 .back-home 应清理');
    assert.equal(countClass(dom, 'mm-back-home'), 0, key + ' 旧 .mm-back-home 应清理（只留模板 .gt-back）');
    assert.match(dom, /<a class="gt-back" href="\.\.\/games\.html">← 返回游戏大厅<\/a>/, key + ' .gt-back 应指向游戏大厅');
    assert.equal(countClass(dom, 'gt-mode'), 1, key + ' .gt-mode 应唯一');
    assert.equal(countClass(dom, 'gt-shell'), 1, key + ' .gt-shell 应唯一');
    assert.equal(countClass(dom, 'gt-play'), 1, key + ' .gt-play 应唯一');
    assert.equal(countClass(dom, 'gt-tagline'), 1, key + ' .gt-tagline 应唯一');
    for (const cls of ['gt-topline', 'gt-kicker', 'gt-crumb', 'gt-hero', 'gt-lead', 'gt-actions', 'gt-status-bar', 'gt-card', 'gt-controls', 'gt-info', 'gt-stat-grid', 'gt-rules-list', 'gt-info-card']) {
      assert.ok(hasClass(dom, cls), key + ' 应包含模板类 .' + cls);
    }
    assert.equal(countClass(dom, 'gt-info-card'), 2, key + ' 应有两张 gt-info-card');
    assert.equal(countClass(dom, 'gt-stat'), 4, key + ' 本机战绩应有 4 个 gt-stat 块');
    assert.equal(countClass(dom, 'gt-stat__num'), 4, key + ' 4 个 gt-stat 都应有数字位');
    assert.match(dom, /<h2[^>]*>本机战绩<\/h2>/, key + ' 应有「本机战绩」');
    assert.match(dom, /<h2[^>]*>规则速览<\/h2>/, key + ' 应有「规则速览」');
    assert.match(dom, /id="fullRules"/, key + ' 应有内联完整规则 #fullRules');
    assert.match(dom, /id="fullRules"[^>]*hidden/, key + ' #fullRules 初始应隐藏');
    assert.equal(count(dom, /data-gt-rules-toggle/g), 2, key + ' 页首「规则」与信息卡「查看完整规则」两个入口');
    assert.match(dom, /id="fullRulesBtn"[^>]*>(?:(?!<\/button>)[\s\S])*?规则(?:(?!<\/button>)[\s\S])*?<\/button>/, key + ' 信息卡规则按钮统一文案为「规则」');
    assert.ok(count(dom, /class="[^"]*\bgt-rules-list\b/g) >= 2, key + ' 规则速览与完整规则应复用 gt-rules-list');
  }
});

test('旧结构清理：无旧 hero/旧页首/旧外层面板/旧 HUD，旧返回入口文案清零', () => {
  for (const [key, html] of Object.entries(HTML)) {
    const dom = domOnly(html);
    for (const cls of CONTRACT[key].oldHero) {
      assert.equal(countClass(dom, cls), 0, key + ' 不应再有旧外层 class .' + cls);
    }
    for (const cls of CONTRACT[key].keepClasses) {
      assert.ok(hasClass(dom, cls), key + ' 应保留旧操作容器 class .' + cls + '（game-ui.js 会按它加 mmg-actions）');
    }
    assert.equal(count(dom, /返回小游戏/g), 0, key + ' 旧「返回小游戏」入口应清理');
    assert.equal(count(dom, /返回游戏大厅/g), 1, key + ' 「返回游戏大厅」只应留 .gt-back 一个');
    assert.equal(count(dom, /<header\b/g), 1, key + ' 只应有一个页首 header');
  }
});

test('原有契约保留：DOM id、事件入口、存储键、上报口径、脚本依赖不变', () => {
  for (const [key, html] of Object.entries(HTML)) {
    const dom = domOnly(html);
    const c = CONTRACT[key];
    for (const id of c.ids) {
      assert.equal(count(dom, new RegExp('\\bid="' + id + '"')), 1, key + ' 应保留且仅有一个 #' + id);
    }
    assert.ok(html.includes(c.report), key + ' 上报调用应保留：' + c.report);
    if (c.storage) assert.ok(html.includes(c.storage), key + ' 存储键应保留：' + c.storage);
    assert.match(dom, /data-game-sfx-toggle/, key + ' 音效开关应保留');
    assert.ok(html.includes('/games/game-registry.js?v=1'), key + ' 应保留 game-registry.js 依赖');
    assert.ok(html.includes('report.js?v=8'), key + ' 应保留 report.js?v=8 依赖');
    assert.ok(html.includes('/js/game-sfx.js?v=3'), key + ' 应保留 game-sfx.js 依赖');
    assert.ok(html.includes('/site-shell.js?v=37'), key + ' 应保留 site-shell.js 页脚外壳');
    assert.ok(html.includes('game-ui.js?v=3'), key + ' 应保留 game-ui.js');
  }
  // 2048：重置统计按钮 CSS 高度契约（既有回归）与方向按钮 onclick
  // 2048 重置统计按钮的触控高度统一由共享 game-buttons.css token 提供（页面不再留 40px 压缩规则）
  const sharedBtn = fs.readFileSync(path.join(ROOT, 'games/game-buttons.css'), 'utf8');
  assert.match(sharedBtn, /--mmg-btn-h:\s*44px/, '共享按钮 token 必须定义 44px 高度');
  assert.match(sharedBtn, /min-height:\s*var\(--mmg-btn-h\)/, '共享按钮基类必须使用 44px token');
  assert.doesNotMatch(HTML['2048'], /button\.btn-reset\s*\{[^}]*min-height:\s*(?:3\d|4[0-3])px/, '2048 重置统计按钮不得再被压到 <44px');
  for (const fn of ['moveUp()', 'moveLeft()', 'moveDown()', 'moveRight()', 'restart()', 'resetStats()']) {
    assert.ok(HTML['2048'].includes('onclick="' + fn + '"'), '2048 应保留 onclick ' + fn);
  }
  // 贪吃蛇：状态条/结算/方向/重开入口
  for (const fn of ["changeDir('up')", "changeDir('left')", "changeDir('down')", "changeDir('right')"]) {
    assert.ok(HTML.snake.includes('onclick="' + fn + '"'), 'snake 应保留 onclick ' + fn);
  }
  assert.ok(HTML.snake.includes('id="resultPanel"') && HTML.snake.includes('aria-modal="false"'), 'snake 结算面板语义保持');
  // 大鱼：暂停/重开/重置/结算按钮
  for (const fn of ['restart()', 'resetStats()']) assert.ok(HTML.fish.includes('onclick="' + fn + '"'), 'fish 应保留 onclick ' + fn);
  assert.ok(HTML.fish.includes('id="fishAgainBtn"') && HTML.fish.includes('id="fishCloseBtn"'), 'fish 结算面板按钮保留');
  // 打字：开始按钮 onclick 与精确匹配契约
  assert.ok(HTML.typing.includes('id="typingStartBtn"') && HTML.typing.includes('onclick="startTest()"'), 'typing 应保留开始按钮与 onclick');
  assert.ok(HTML.typing.includes('words.length') && HTML.typing.includes('完全一致'), 'typing 应保留题面长度与完全一致口径');
  // 猜数字：表单提交单一入口 + 重开 onclick + 范围校验
  assert.ok(HTML.guess.includes('onsubmit="checkGuess();return false;"'), 'guess 应保留表单提交入口');
  assert.ok(HTML.guess.includes('id="guessReset"') && HTML.guess.includes('onclick="resetGuess()"'), 'guess 应保留重新开始');
  assert.ok(/<input id="guess" type="number" inputmode="numeric"/.test(HTML.guess), 'guess 输入框类型不变');
  // 本机战绩的 #stats 仍是脚本写入目标（不能只剩新统计块）
  for (const key of ['2048', 'snake', 'fish']) {
    assert.match(domOnly(HTML[key]), /id="stats"/, key + ' 应保留 #stats 写入目标');
  }
});

test('新统计块为真实数据桥：只读展示脚本存在，不新增伪规则/不伪造存储', () => {
  for (const [key, html] of Object.entries(HTML)) {
    assert.ok(html.includes('第十一轮模板战绩桥'), key + ' 应有只读统计桥脚本');
    assert.equal(count(html, /setInterval\(syncStats/g), 1, key + ' 统计桥应只有一个同步定时器');
    assert.ok(html.includes('setupRules'), key + ' 应有规则展开脚本');
    assert.ok(!/统计桥[\s\S]{0,200}localStorage\.setItem/.test(html), key + ' 统计桥不得写 localStorage');
  }
  // 规则文本必须来自真实玩法（抽查关键真实数值）
  assert.match(HTML['2048'], /4×4/);
  assert.match(HTML.snake, /160 毫秒\/格[\s\S]*4 毫秒[\s\S]*90 毫秒\/格/);
  assert.match(HTML.fish, /半径 20、上限 50|初始半径 20、上限 50/);
  assert.match(HTML.typing, /字\/分钟/);
  assert.match(HTML.guess, /1~100 的整数/);
});

// ---------- 可选真实浏览器回归（需要本机 Playwright-core + Firefox） ----------
const PW_CANDIDATES = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean);
function loadPlaywright() {
  for (const p of PW_CANDIDATES) {
    try { return require(p); } catch (e) { /* 继续找下一个 */ }
  }
  return null;
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
function startStaticServer() {
  const srv = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); return res.end('bad url'); }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.normalize(path.join(ROOT, pathname));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('forbidden'); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(PORT, '127.0.0.1', () => resolve({ srv, base: 'http://127.0.0.1:' + PORT }));
  });
}
async function openLocal(browser, base, rel, theme, viewport) {
  const context = await browser.newContext({ viewport: viewport || { width: 1440, height: 900 } });
  await context.addInitScript((th) => { try { localStorage.setItem('theme', th); } catch (e) {} }, theme);
  await context.route('**/*', (route) => {
    const u = route.request().url();
    return (u.startsWith(base + '/') || u.startsWith('data:') || u.startsWith('blob:')) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(base + '/' + rel.replace(/^\/+/, ''), { waitUntil: 'load', timeout: 45000 });
  // 本地桩：绝不写线上排行榜；只记录上报参数。
  await page.evaluate(() => {
    window.__reports = [];
    window.reportScore = function (id, score) { window.__reports.push({ id: String(id), score: Number(score) }); };
  });
  await page.waitForFunction(() => !!document.querySelector('footer.mm-footer'), null, { timeout: 20000 }).catch(() => {});
  return { context, page, errors };
}

test('浏览器回归：5 页 × 390/1440 × 亮/暗 —— 模板结构、0 报错、无溢出、按钮 ≥44、页脚、规则展开', async (t) => {
  const pw = loadPlaywright();
  if (!pw) { t.skip('未找到 playwright-core（可设 PLAYWRIGHT_CORE 指向安装目录）'); return; }
  let browser;
  try { browser = await pw.firefox.launch({ headless: true }); } catch (e) { t.skip('Firefox 不可用，跳过浏览器回归：' + (e && e.message)); return; }
  let srv, base;
  try { ({ srv, base } = await startStaticServer()); } catch (e) { await browser.close(); t.skip('静态服务端口 ' + PORT + ' 不可用：' + e.message); return; }
  try {
    for (const [key, rel] of Object.entries(PAGES)) {
      for (const vp of [{ width: 390, height: 844, name: '390' }, { width: 1440, height: 900, name: '1440' }]) {
        for (const theme of ['light', 'dark']) {
          const { context, page, errors } = await openLocal(browser, base, rel, theme, { width: vp.width, height: vp.height });
          try {
            const info = await page.evaluate(() => {
              const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
              const short = [];
              document.querySelectorAll('button, a.gt-back, a.mm-btn, a.gt-btn').forEach((el) => {
                if (!vis(el)) return;
                const h = el.getBoundingClientRect().height;
                if (h < 43.5) short.push((el.id || el.className || el.tagName) + ':' + h.toFixed(1));
              });
              return {
                overflow: document.documentElement.scrollWidth - window.innerWidth,
                h1: document.querySelectorAll('h1').length,
                gtTitle: document.querySelectorAll('.gt-title').length,
                back: document.querySelectorAll('.gt-back').length,
                oldBack: document.querySelectorAll('.back-home, .mm-back-home').length,
                footer: !!document.querySelector('footer.mm-footer'),
                stat: document.querySelectorAll('.gt-stat').length,
                short,
                dark: document.body.classList.contains('dark-mode'),
                shell: !!document.querySelector('.gt-shell'),
              };
            });
            assert.ok(info.overflow <= 1, `${key} ${vp.name} ${theme}: 横向溢出 ${info.overflow}px`);
            assert.equal(info.h1, 1, `${key} ${vp.name} ${theme}: h1 应唯一`);
            assert.equal(info.gtTitle, 1, `${key} ${vp.name} ${theme}: .gt-title 应唯一`);
            assert.equal(info.back, 1, `${key} ${vp.name} ${theme}: .gt-back 应唯一`);
            assert.equal(info.oldBack, 0, `${key} ${vp.name} ${theme}: 不应再有旧返回入口`);
            assert.ok(info.footer, `${key} ${vp.name} ${theme}: 页脚应由 site-shell 注入`);
            assert.equal(info.stat, 4, `${key} ${vp.name} ${theme}: 本机战绩 4 块`);
            assert.deepEqual(info.short, [], `${key} ${vp.name} ${theme}: 可见按钮/返回链接高度应 ≥44：` + info.short.join(', '));
            assert.equal(info.dark, theme === 'dark', `${key} ${vp.name} ${theme}: 亮/暗主题类不符`);
            assert.ok(info.shell, `${key} ${vp.name} ${theme}: .gt-shell 存在`);

            // 截图（仅证据模式）
            if (EVIDENCE_DIR) await page.screenshot({ path: path.join(EVIDENCE_DIR, `${key}-${vp.name}-${theme}.png`), fullPage: true });

            // 规则：信息卡按钮打开内联完整规则，页首按钮可收起（只在 1440 暗色这一轮做交互，避免 20 次重复）
            if (vp.name === '1440' && theme === 'dark') {
              await page.locator('#fullRulesBtn').click();
              assert.ok(await page.locator('#fullRules').isVisible(), key + ': 查看完整规则应展开 #fullRules');
              assert.equal(await page.locator('#fullRulesBtn').textContent(), '规则');
              if (EVIDENCE_DIR) await page.screenshot({ path: path.join(EVIDENCE_DIR, `${key}-rules-1440-dark.png`), fullPage: true });
              await page.locator('#rulesBtn').click();
              assert.ok(!(await page.locator('#fullRules').isVisible()), key + ': 页首规则按钮应收起 #fullRules');
              assert.equal(await page.locator('#fullRulesBtn').getAttribute('aria-expanded'), 'false');
            }
            await page.waitForTimeout(150);
            assert.deepEqual(errors, [], `${key} ${vp.name} ${theme}: 不应有 console/pageerror：` + errors.join(' | '));
          } finally {
            await context.close();
          }
        }
      }
    }
  } finally {
    await new Promise((r) => srv.close(r));
    await browser.close();
  }
});

test('浏览器回归：主要玩法（2048 合并/贪吃蛇开始与重开/大鱼暂停与结算/打字开始与完成/猜数字输入与锁定）', async (t) => {
  const pw = loadPlaywright();
  if (!pw) { t.skip('未找到 playwright-core（可设 PLAYWRIGHT_CORE 指向安装目录）'); return; }
  let browser;
  try { browser = await pw.firefox.launch({ headless: true }); } catch (e) { t.skip('Firefox 不可用，跳过浏览器回归：' + (e && e.message)); return; }
  let srv, base;
  try { ({ srv, base } = await startStaticServer()); } catch (e) { await browser.close(); t.skip('静态服务端口 ' + PORT + ' 不可用：' + e.message); return; }
  try {
    // ---- 2048：方向/合并 + 重新开始 ----
    {
      const { context, page, errors } = await openLocal(browser, base, PAGES['2048'], 'dark');
      try {
        await page.evaluate(() => { board = [[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]; score = 0; update(); });
        await page.locator('.controls button[aria-label="向左"]').click();
        await page.waitForFunction(() => document.getElementById('score').textContent.trim() === '4', null, { timeout: 5000 });
        await page.waitForFunction(() => document.getElementById('statCurrent').textContent.trim() === '4', null, { timeout: 5000 });
        await page.locator('.gt-controls .restart').click();
        await page.waitForFunction(() => document.getElementById('score').textContent.trim() === '0', null, { timeout: 5000 });
        assert.deepEqual(errors, [], '2048 玩法过程不应报错');
      } finally { await context.close(); }
    }
    // ---- 贪吃蛇：出发 → 重新开始回等待态 ----
    {
      const { context, page, errors } = await openLocal(browser, base, PAGES.snake, 'dark');
      try {
        assert.equal(await page.evaluate(() => window.MMSnakeDebug.snapshot().phase), 'ready');
        await page.locator('.pad button[aria-label="向下"]').click();
        await page.waitForFunction(() => window.MMSnakeDebug.snapshot().phase === 'running', null, { timeout: 5000 });
        await page.waitForTimeout(250);
        await page.locator('.gt-controls .restart').click();
        await page.waitForFunction(() => window.MMSnakeDebug.snapshot().phase === 'ready', null, { timeout: 5000 });
        assert.equal(await page.evaluate(() => window.MMSnakeDebug.snapshot().score), 0);
        await page.waitForFunction(() => document.getElementById('statLength').textContent.trim() === '3', null, { timeout: 5000 });
        assert.equal(await page.evaluate(() => window.MMSnakeDebug.snapshot().phase), 'ready');
        assert.deepEqual(errors, [], '贪吃蛇玩法过程不应报错');
      } finally { await context.close(); }
    }
    // ---- 大鱼：暂停/继续 + 触发被吃结算 → 再来一局 ----
    {
      const { context, page, errors } = await openLocal(browser, base, PAGES.fish, 'dark');
      try {
        await page.locator('#pauseBtn').click();
        await page.waitForFunction(() => window.MMFishDebug.snapshot().paused === true, null, { timeout: 5000 });
        assert.equal(await page.locator('#pauseBtn').getAttribute('aria-pressed'), 'true');
        await page.locator('#pauseBtn').click();
        await page.waitForFunction(() => window.MMFishDebug.snapshot().paused === false, null, { timeout: 5000 });
        // 仅在内存里把一条鱼放到玩家身上、调大并跳过入场保护，触发真实的“被吃”结算分支；不改页面代码/存储。
        await page.evaluate(() => {
          player.r = 20; player.x = 400; player.y = 400;
          const f = fishes[0];
          f.r = 80; f.x = 400; f.y = 400; f.age = 500;
        });
        await page.waitForFunction(() => window.MMFishDebug.snapshot().gameOver === true && document.getElementById('fishOverlay').classList.contains('show'), null, { timeout: 8000 });
        const reports = await page.evaluate(() => window.__reports.slice());
        assert.deepEqual(reports, [{ id: 'fish', score: 0 }], '被吃时应上报一次 fish 分数（本地桩）');
        await page.locator('#fishAgainBtn').click();
        await page.waitForFunction(() => window.MMFishDebug.snapshot().gameOver === false && !document.getElementById('fishOverlay').classList.contains('show'), null, { timeout: 5000 });
        assert.deepEqual(errors, [], '大鱼玩法过程不应报错');
      } finally { await context.close(); }
    }
    // ---- 打字：开始 → 输入 → 完成出速度/上报一次 → 再来一次清空 ----
    {
      const { context, page, errors } = await openLocal(browser, base, PAGES.typing, 'dark');
      try {
        assert.ok(await page.locator('#input').isDisabled(), '开始前输入框应禁用');
        await page.locator('#typingStartBtn').click();
        await page.waitForFunction(() => !document.getElementById('input').disabled, null, { timeout: 5000 });
        await page.locator('#input').fill('abc');
        await page.waitForFunction(() => document.getElementById('statTyped').textContent.trim() === '3', null, { timeout: 5000 });
        const words = await page.evaluate(() => words);
        await page.waitForTimeout(900);
        await page.locator('#input').fill(words);
        await page.waitForFunction(() => /字\/分钟/.test(document.getElementById('result').textContent || ''), null, { timeout: 8000 });
        await page.waitForFunction(() => /^\d+$/.test(document.getElementById('statSpeed').textContent.trim()), null, { timeout: 5000 });
        const reports = await page.evaluate(() => window.__reports.slice());
        assert.equal(reports.length, 1, '打字应只上报一次');
        assert.equal(reports[0].id, 'typing');
        assert.ok(reports[0].score > 0, '速度应为正数');
        await page.locator('#typingStartBtn').click();
        await page.waitForFunction(() => document.getElementById('input').value === '' && !document.getElementById('input').disabled, null, { timeout: 5000 });
        assert.deepEqual(errors, [], '打字玩法过程不应报错');
      } finally { await context.close(); }
    }
    // ---- 猜数字：输入/提示/计次 → 猜中锁定与上报 → 再来一局 ----
    {
      const { context, page, errors } = await openLocal(browser, base, PAGES.guess, 'dark');
      try {
        await page.evaluate(() => { answer = 50; });
        await page.locator('#guess').fill('30');
        await page.locator('#guessSubmit').click();
        await page.waitForFunction(() => /太小|太大/.test(document.getElementById('result').textContent || ''), null, { timeout: 5000 });
        assert.equal(await page.evaluate(() => count), 1, '一次有效猜测计 1 次');
        await page.waitForFunction(() => document.getElementById('statCount').textContent.trim() === '1', null, { timeout: 5000 });
        await page.locator('#guess').fill('50');
        await page.locator('#guessSubmit').click();
        await page.waitForFunction(() => /猜中了/.test(document.getElementById('result').textContent || ''), null, { timeout: 5000 });
        assert.equal(await page.locator('#guessSubmit').isDisabled(), true, '猜中后应锁定提交键');
        assert.equal(await page.locator('#guessReset').textContent(), '重新开始');
        const reports = await page.evaluate(() => window.__reports.slice());
        assert.deepEqual(reports, [{ id: 'guess', score: 2 }], '猜中时应上报有效次数 2（本地桩）');
        await page.locator('#guessReset').click();
        await page.waitForFunction(() => document.getElementById('guessReset').textContent === '重新开始' && document.getElementById('guess').value === '', null, { timeout: 5000 });
        assert.equal(await page.evaluate(() => count), 0);
        assert.deepEqual(errors, [], '猜数字玩法过程不应报错');
      } finally { await context.close(); }
    }
  } finally {
    await new Promise((r) => srv.close(r));
    await browser.close();
  }
});
