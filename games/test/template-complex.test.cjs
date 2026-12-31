/*
 * games/test/template-complex.test.cjs
 * 2026-12-29 第十一轮-模板C：飞行棋 / 大富翁 / 军旗 / 中国象棋 4 款复杂/联机页统一到
 * games/game-template.css + game-template.js 的标准外壳（与其余 9 款同一骨架）。
 *
 * 锁定内容：
 *   1) 静态：模板 CSS/JS 引入、body.gt-page + data-game-id、gt-shell/topline/hero/actions/play/
 *      info(2 卡 + 4 统计块)/rules-list/controls/tagline 唯一；旧 hero / 旧侧栏 / 旧返回 /
 *      旧按钮栏类名已从正文移除；原 DOM id、规则/联机/玩法脚本、棋盘/棋子/卡牌/SVG 美术保留。
 *   2) 真实 Firefox（缺 playwright-core 或浏览器时自动 skip）：390/1440 × 亮/暗，
 *      0 console/pageerror、无横向溢出、1 个返回、1 个联机入口、标题/ h1 唯一、
 *      规则弹窗开/关、主要玩法（象棋炮走子、飞行棋掷骰、大富翁新局设置+掷骰、军旗认输弹窗）、
 *      外壳按钮 ≥44。
 * 运行：node --test games/test/template-complex.test.cjs
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PAGES = {
  xiangqi: { name: '中国象棋', icon: 'icon-game-xiangqi.png' },
  airplane: { name: '飞行棋', icon: 'icon-game-airplane.png' },
  monopoly: { name: '大富翁', icon: 'icon-game-monopoly.png' },
  junqi: { name: '军旗', icon: 'icon-game-junqi.png' }
};
const HTML = {};
for (const id of Object.keys(PAGES)) HTML[id] = read(`games/${id}.html`);

/* 正文（含弹窗，不含内联脚本与样式）：静态结构断言只看这里，CSS 里保留的旧类名不算结构残留 */
function bodyMarkup(html) {
  const start = html.indexOf('<body');
  const end = html.lastIndexOf('</body>');
  return html.slice(start, end).replace(/<script\b[\s\S]*?<\/script>/gi, '');
}

/* ---------------- 静态断言 ---------------- */
for (const id of Object.keys(PAGES)) {
  const html = HTML[id];
  const body = bodyMarkup(html);
  const meta = PAGES[id];

  test(`${meta.name}：加载统一模板 CSS/JS + body.gt-page + data-game-id`, () => {
    assert.match(html, /<link rel="stylesheet" href="\/games\/game-template\.css\?v=3">/);
    assert.match(html, /<script src="\/games\/game-template\.js\?v=1"><\/script>/);
    assert.match(html, new RegExp(`<body class="[^"]*\\bgt-page\\b[^"]*" data-game-id="${id}">`));
    assert.match(html, /<link rel="stylesheet" href="game-layout\.css\?v=5">/);
  });

  test(`${meta.name}：外壳唯一且旧外层结构已清理`, () => {
    const count = (re) => (body.match(re) || []).length;
    assert.equal(count(/class="gt-shell"/g), 1, 'gt-shell 唯一');
    assert.equal(count(/class="gt-topline"/g), 1, 'gt-topline 唯一');
    assert.equal(count(/class="gt-kicker"/g), 1, 'gt-kicker 唯一');
    assert.equal(count(/class="gt-crumb"/g), 1, 'gt-crumb 唯一');
    assert.equal(count(/class="gt-back"/g), 1, 'gt-back 唯一');
    assert.equal(count(/class="gt-hero"/g), 1, 'gt-hero 唯一');
    assert.equal(count(/class="gt-title"/g), 1, 'gt-title 唯一');
    assert.equal(count(/class="gt-mode"/g), 1, 'gt-mode 唯一');
    assert.equal(count(/class="gt-lead"/g), 1, 'gt-lead 唯一');
    assert.equal(count(/class="gt-actions"/g), 1, 'gt-actions 唯一');
    assert.equal(count(/class="gt-play[ "]/g), 1, 'gt-play 唯一');
    assert.equal(count(/class="gt-info"/g), 1, 'gt-info 唯一');
    assert.equal(count(/class="gt-info-card"/g), 2, 'gt-info 两张卡');
    assert.equal((body.match(/class="(?:[^"]*\s)?gt-stat(?:\s[^"]*)?"/g) || []).length, 4, '4 个 .gt-stat 块');
    assert.equal((body.match(/class="(?:[^"]*\s)?gt-controls(?:\s[^"]*)?"/g) || []).length, 1, 'gt-controls 唯一');
    assert.equal(count(/class="gt-tagline"/g), 1, 'gt-tagline 唯一');
    assert.equal(count(/<h1\b/g), 1, 'h1 唯一');
    assert.match(body, id === 'xiangqi' ? /class="gt-mode">本地双人 · AI · 联机</ : /class="gt-mode">本地多人 · 联机</);
    assert.match(body, /<ul class="[^"]*\bgt-rules-list\b/);
    assert.match(body, new RegExp(meta.icon.replace('.', '\\.')), '保留站点图标');
    // 旧页首/旧返回/旧侧栏/旧按钮栏不再出现在正文（按完整 class token 判断，保留的 *-hero-art 等不算）
    assert.doesNotMatch(body, /mm-back-home/, '不再保留第二个返回入口');
    const hasToken = (cls) => new RegExp(`class="(?:[^"]*\\s)?${cls}(?:\\s[^"]*)?"`).test(body);
    const removed = {
      xiangqi: ['xq-hero', 'xq-hero__top', 'xq-hero-actions', 'xq-layout', 'xq-side', 'xq-wrap', 'xq-foot', 'xq-card', 'xq-quote', 'xq-title', 'xq-lead', 'xq-kicker', 'xq-back'],
      airplane: ['ap-hero', 'ap-hero-inner', 'ap-hero-actions', 'ap-layout', 'ap-side', 'ap-back-links', 'ap-topbar', 'ap-top-actions', 'ap-section', 'ap-brief', 'ap-brief-list', 'ap-tips', 'ap-kicker', 'ap-lead'],
      monopoly: ['mp-page-hero', 'mp-hero', 'mp-hero-in', 'mp-hero-copy', 'mp-top-actions', 'mp-wrap', 'mp-seal', 'mp-badge-top', 'mp-kicker', 'mp-lead'],
      junqi: ['jq-hero', 'jq-hero-copy', 'jq-hero-actions', 'jq-footnote', 'jq-controls', 'jq-kicker', 'jq-lead']
    }[id];
    for (const cls of removed) assert.equal(hasToken(cls), false, `${meta.name} 旧外层 class 已清理：${cls}`);
    const kept = {
      xiangqi: ['xq-play', 'xq-board-frame', 'xq-stats-grid', 'xq-guide-list'],
      airplane: ['ap-play', 'ap-stage', 'ap-board-wrap', 'ap-hero-art'],
      monopoly: ['mp-layout', 'mp-stage', 'mp-side', 'mp-board-shell', 'mp-panel'],
      junqi: ['jq-layout', 'jq-side', 'jq-board-card', 'jq-panel', 'jq-hero-art']
    }[id];
    for (const cls of kept) assert.equal(hasToken(cls), true, `${meta.name} 保留内部布局 class：${cls}`);
  });

  test(`${meta.name}：联机入口挂载到 .gt-actions（原共享客户端逻辑不变）`, () => {
    assert.match(html, /buttonContainer: document\.querySelector\("\.gt-actions"\)/);
    assert.match(html, /\/js\/online-client\.js\?v=7/);
    assert.match(html, /data-game-sfx-toggle/);
    assert.match(bodyMarkup(html), /class="gt-actions"/);
  });
}

test('中国象棋：原 DOM id、规则/认输/求和弹窗、棋盘美术与炮走子输入保留', () => {
  const h = HTML.xiangqi;
  for (const id of ['rulesBtn', 'restartBtn', 'undoBtn', 'resignBtn', 'drawBtn', 'hintBtn', 'statFinished', 'statRed', 'statBlack', 'statDraw', 'lastResult', 'rulesDialog', 'resignDialog', 'drawDialog', 'board', 'grid', 'statusTitle', 'statusDetail']) {
    assert.match(h, new RegExp(`id="${id}"`), 'id 保留：' + id);
  }
  assert.match(h, /class="xq-board-art"/, '棋盘自绘 SVG 保留');
  assert.match(h, /class="xq-constellation"/, '页首星屑装饰保留');
  assert.match(h, /class="xq-dialog__card"/, '软陶弹窗卡保留');
  assert.match(h, /xq-point/, '棋盘落点样式保留');
  assert.match(h, /data-open-rules/, '规则速览按钮触发原弹窗');
  assert.match(h, /xiangqi_stats_v1/, '本地战绩脚本保留');
  assert.match(h, /xiangqi-rules\.js\?v=1/, '规则模块保留');
});

test('飞行棋：原 DOM id、规则弹窗、棋盘/骰子/飞机美术、固定点数注入保留', () => {
  const h = HTML.airplane;
  for (const id of ['rulesBtn', 'briefRulesBtn', 'rulesModal', 'rulesCloseBtn', 'rulesDoneBtn', 'rollBtn', 'dice', 'board', 'players', 'restartBtn', 'resignBtn', 'resultPanel', 'playAgainBtn', 'resetStatsBtn', 'statsText', 'apStatGames']) {
    assert.match(h, new RegExp(`id="${id}"`), 'id 保留：' + id);
  }
  assert.match(h, /class="ap-hero-art"/, '页首徽章 SVG 保留');
  assert.match(h, /class="ap-board-wrap"/, '棋盘区保留');
  assert.match(h, /__AIRPLANE_TEST_ROLL__/, '测试掷骰注入保留');
  assert.match(h, /airplane-rules\.js\?v=1/, '规则模块保留');
  assert.match(h, /airplane_local_stats_v1/, '本地战绩键保留');
  assert.match(h, /apStatReason/, '真实统计块由同一份本地战绩填充');
});

test('大富翁：原 DOM id、玩家/地产/交易/设置弹窗与棋盘美术保留', () => {
  const h = HTML.monopoly;
  for (const id of ['rulesBtn', 'newGameBtn', 'setupDialog', 'tradeDialog', 'rulesDialog', 'primaryBtn', 'tradeBtn', 'tradeBtnSide', 'resignBtn', 'boardShell', 'mpBoard', 'playersList', 'propertyBody', 'decisionBar', 'winnerBanner', 'sfxToggle', 'localRecordLine', 'infoRulesBtn']) {
    assert.match(h, new RegExp(`id="${id}"`), 'id 保留：' + id);
  }
  assert.match(h, /class="mp-board-shell gt-card"/, '棋盘卡保留并接入 gt-card');
  assert.match(h, /class="mp-layout"/, '原双栏对局区保留');
  assert.match(h, /class="mp-die/, '骰子美术保留');
  assert.match(h, /monopoly-rules\.js\?v=1/, '规则模块保留');
  assert.match(h, /monopoly_records_v1/, '本地记录键保留');
  assert.match(h, /id="infoRulesBtn"[^>]*>(?:(?!<\/button>)[\s\S])*?规则(?:(?!<\/button>)[\s\S])*?<\/button>/, '信息卡按钮统一为「规则」');
});

test('军旗：原 DOM id、棋盘 SVG/遮罩/战报、规则与认输弹窗保留', () => {
  const h = HTML.junqi;
  for (const id of ['jq-board', 'jq-art', 'jq-shield', 'jq-reveal-btn', 'jq-turn', 'jq-progress', 'jq-hint', 'jq-result', 'jq-new', 'jq-undo', 'jq-resign', 'jq-rules-btn', 'jq-stats', 'jq-log', 'jq-controls-note', 'jq-rules-dialog', 'jq-resign-dialog', 'jqStatGames']) {
    assert.match(h, new RegExp(`id="${id}"`), 'id 保留：' + id);
  }
  assert.match(h, /class="jq-hero-art"/, '页首软陶装饰保留');
  assert.match(h, /class="jq-board-card gt-card"/, '棋盘卡保留并接入 gt-card');
  assert.match(h, /class="jq-layout"/, '原棋盘+侧栏布局保留');
  assert.match(h, /data-mode="dark"/, '暗棋/明棋模式切换保留');
  assert.match(h, /junqi-rules\.js\?v=1/, '规则模块保留');
  assert.match(h, /\.gt-actions/, '联机入口挂载到页首操作区');
});

/* ---------------- 真实浏览器（缺 playwright 自动 skip） ---------------- */
const PW_CANDIDATES = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean);
function loadPlaywright() {
  for (const p of PW_CANDIDATES) { try { return require(p); } catch (e) { /* 继续 */ } }
  return null;
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.webp': 'image/webp' };
let browser = null;
let skipReason = '';
let server = null;
let base = '';

test.before(async () => {
  const pw = loadPlaywright();
  if (!pw) { skipReason = '未找到 playwright-core（可设 PLAYWRIGHT_CORE 或使用 /root/pwtest/node_modules/playwright-core）'; return; }
  try { browser = await pw.firefox.launch({ headless: true }); } catch (e) { skipReason = 'Firefox 不可用，跳过浏览器回归：' + (e && e.message); return; }
  await new Promise((resolve) => {
    server = http.createServer((req, res) => {
      let p;
      try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end('bad'); }
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end('no'); }
      fs.readFile(f, (e, buf) => {
        if (e) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(buf);
      });
    });
    server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; resolve(); });
  });
});
test.after(async () => {
  if (browser) { try { await browser.close(); } catch (e) {} browser = null; }
  if (server) { await new Promise((r) => server.close(r)); server = null; }
});

/* 外链（Firebase 等）在本地测试里主动中止；只把这些噪声排除，真实 console/pageerror 必须为 0 */
const NOISE = /Failed to load resource|net::ERR|ERR_FAILED|firebase|gstatic|googleapis|maomaowang|api\/online|analytics/i;

const PLAY = {
  xiangqi: async (p) => {
    await p.click('.xq-point[data-pos="64"]');
    await p.click('.xq-point[data-pos="55"]');
    await p.waitForFunction(() => /黑方/.test(document.getElementById('statusTitle').textContent), null, { timeout: 15000 });
    assert.match(await p.textContent('#statusTitle'), /黑方/);
  },
  airplane: async (p) => {
    await p.evaluate(() => { window.__AIRPLANE_TEST_ROLL__ = function () { return 6; }; });
    await p.click('#rollBtn');
    await p.waitForFunction(() => document.getElementById('dice').getAttribute('data-value') === '6', null, { timeout: 15000 });
    assert.match(await p.textContent('#status'), /掷出 6 点/);
  },
  monopoly: async (p) => {
    await p.click('.gt-actions #newGameBtn');
    await p.waitForSelector('#setupDialog[open]', { timeout: 15000 });
    await p.click('#setupDialog .mp-dialog-close');
    await p.waitForFunction(() => !document.getElementById('setupDialog').hasAttribute('open'), null, { timeout: 15000 });
    const before = await p.getAttribute('#die1', 'aria-label');
    await p.click('#primaryBtn');
    await p.waitForFunction((b) => document.getElementById('die1').getAttribute('aria-label') !== b, before, { timeout: 15000 });
  },
  junqi: async (p) => {
    await p.click('#jq-resign');
    await p.waitForSelector('#jq-resign-dialog[open]', { timeout: 15000 });
    assert.ok((await p.textContent('#jq-resign-dialog')).length > 0);
    await p.click('#jq-resign-cancel');
    await p.waitForFunction(() => !document.getElementById('jq-resign-dialog').hasAttribute('open'), null, { timeout: 15000 });
  }
};
const RULES = {
  xiangqi: {
    open: async (p) => { await p.click('.gt-actions #rulesBtn'); await p.waitForSelector('#rulesDialog[open]', { timeout: 15000 }); await p.click('#rulesDialog .xq-dialog__close'); await p.waitForFunction(() => !document.getElementById('rulesDialog').hasAttribute('open'), null, { timeout: 15000 }); },
    info: async (p) => { await p.click('.gt-info-card [data-open-rules]'); await p.waitForSelector('#rulesDialog[open]', { timeout: 15000 }); await p.click('#rulesDialog .xq-dialog__close'); await p.waitForFunction(() => !document.getElementById('rulesDialog').hasAttribute('open'), null, { timeout: 15000 }); }
  },
  airplane: {
    open: async (p) => { await p.click('.gt-actions #rulesBtn'); await p.waitForFunction(() => !document.getElementById('rulesModal').hidden, null, { timeout: 15000 }); await p.click('#rulesCloseBtn'); await p.waitForFunction(() => document.getElementById('rulesModal').hidden, null, { timeout: 15000 }); },
    info: async (p) => { await p.click('#briefRulesBtn'); await p.waitForFunction(() => !document.getElementById('rulesModal').hidden, null, { timeout: 15000 }); await p.click('#rulesCloseBtn'); await p.waitForFunction(() => document.getElementById('rulesModal').hidden, null, { timeout: 15000 }); }
  },
  monopoly: {
    open: async (p) => { await p.click('.gt-actions #rulesBtn'); await p.waitForSelector('#rulesDialog[open]', { timeout: 15000 }); await p.click('#rulesDialog .mp-dialog-close'); await p.waitForFunction(() => !document.getElementById('rulesDialog').hasAttribute('open'), null, { timeout: 15000 }); },
    info: async (p) => { await p.click('#infoRulesBtn'); await p.waitForSelector('#rulesDialog[open]', { timeout: 15000 }); await p.click('#rulesDialog .mp-dialog-close'); await p.waitForFunction(() => !document.getElementById('rulesDialog').hasAttribute('open'), null, { timeout: 15000 }); }
  },
  junqi: {
    open: async (p) => { await p.click('.gt-actions #jq-rules-btn'); await p.waitForSelector('#jq-rules-dialog[open]', { timeout: 15000 }); await p.click('#jq-rules-dialog .jq-dialog-close'); await p.waitForFunction(() => !document.getElementById('jq-rules-dialog').hasAttribute('open'), null, { timeout: 15000 }); },
    info: async (p) => { await p.click('.gt-info-card [data-open-rules]'); await p.waitForSelector('#jq-rules-dialog[open]', { timeout: 15000 }); await p.click('#jq-rules-dialog .jq-dialog-close'); await p.waitForFunction(() => !document.getElementById('jq-rules-dialog').hasAttribute('open'), null, { timeout: 15000 }); }
  }
};
const BODY_CHECK = () => {
  const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const visible = (sel) => Array.from(document.querySelectorAll(sel)).filter(vis);
  const shellBtns = visible('.gt-actions button, .gt-actions a, .gt-controls button, .gt-info-card button, .gt-back');
  return {
    title: document.querySelectorAll('.gt-title').length,
    h1: document.querySelectorAll('h1').length,
    gtPage: document.body.classList.contains('gt-page'),
    back: visible('.gt-back').length,
    mmBackHome: document.querySelectorAll('.mm-back-home').length,
    onlineEntry: visible('.mm-online-entry').length,
    mode: (document.querySelector('.gt-mode') || {}).textContent,
    infoCards: visible('.gt-info-card').length,
    stats: visible('.gt-stat').length,
    rulesItems: visible('.gt-rules-list li').length,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    footer: document.querySelectorAll('.mm-footer').length,
    small: shellBtns.filter((b) => b.getBoundingClientRect().height < 43.5).map((b) => (b.textContent || '').trim().slice(0, 12) || b.className)
  };
};

for (const id of Object.keys(PAGES)) {
  // 每个游戏串行开 8 个浏览器上下文（2 视口 × 2 主题）；低配机全量后段加载会明显变慢，
  // 2026-12-31 PC 全量实测军旗单次 goto 超过 20 秒；超时放宽到 5 分钟、单次 goto 45 秒（断言不变）。
  test(`${PAGES[id].name}：真实浏览器 390/1440 × 亮/暗（规则开/关、主要玩法、0 error、无溢出）`, { timeout: 300000 }, async (t) => {
    if (skipReason || !browser) { t.skip(skipReason || '浏览器未就绪'); return; }
    for (const vp of [{ w: 390, h: 844 }, { w: 1440, h: 900 }]) {
      for (const theme of ['dark', 'light']) {
        const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, locale: 'zh-CN' });
        const page = await ctx.newPage();
        const errors = [];
        page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
        page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
        if (theme === 'light') await page.addInitScript(() => { try { localStorage.setItem('theme', 'light'); } catch (e) {} });
        await ctx.route('**/*', (route) => {
          const u = route.request().url();
          return (u.startsWith(base) || u.startsWith('data:') || u.startsWith('blob:')) ? route.continue() : route.abort();
        });
        const tag = `${id} ${vp.w}x${vp.h} ${theme}`;
        try {
          await page.goto(`${base}/games/${id}.html`, { waitUntil: 'load', timeout: 45000 });
          await page.waitForTimeout(600);
          const c = await page.evaluate(BODY_CHECK);
          assert.equal(c.gtPage, true, tag + ' gt-page');
          assert.equal(c.title, 1, tag + ' .gt-title 唯一');
          assert.equal(c.h1, 1, tag + ' h1 唯一');
          assert.equal(c.back, 1, tag + ' 一个 .gt-back');
          assert.equal(c.mmBackHome, 0, tag + ' 没有旧 mm-back-home');
          assert.equal(c.onlineEntry, 1, tag + ' 联机入口唯一可见');
          assert.equal(c.mode, id === 'xiangqi' ? '本地双人 · AI · 联机' : '本地多人 · 联机', tag + ' 模式标签');
          assert.equal(c.infoCards, 2, tag + ' 两张信息卡');
          assert.equal(c.stats, 4, tag + ' 4 个统计块');
          assert.ok(c.rulesItems >= 4 && c.rulesItems <= 6, tag + ' 规则速览 4–6 条：' + c.rulesItems);
          assert.equal(c.overflow, 0, tag + ' 无横向溢出');
          assert.ok(c.footer >= 1, tag + ' 共享页脚存在');
          assert.deepEqual(c.small, [], tag + ' 外壳按钮 ≥44：' + JSON.stringify(c.small));
          await RULES[id].open(page);
          await RULES[id].info(page);
          await PLAY[id](page);
          assert.equal(errors.filter((x) => !NOISE.test(x)).length, 0, tag + ' 真实 console/pageerror：' + JSON.stringify(errors.slice(0, 3)));
        } finally {
          await ctx.close();
        }
      }
    }
  });
}
