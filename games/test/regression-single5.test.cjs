// 运行：node --test --test-isolation=none games/test/regression-single5.test.cjs
/* ============================================================================
   文件：games/test/regression-single5.test.cjs —— 单机 5 款（2048/贪吃蛇/大鱼吃小鱼/打字测试/猜数字）回归测试
   【用途】把 2026-12-29 实测中确认并修复的问题钉住：
     1) 2048：达成 2048 的那一步若同时把棋盘走成无路可走，仍须走 checkGameOver() 结算
        （保存最高分 / reportScore / 自动重开），不得停在死局；
     2) 2048：可见按钮「重置统计」高度必须 ≥44px（曾被行内规则压到 40px）。
     另加五页关键规则/存储键/题面的静态护栏，以及（可选）真实 Firefox 浏览器回归。
   【运行方式】仓库根目录执行：
     node --test --test-isolation=none games/test/regression-single5.test.cjs
   本机 Node v24 直接 `node --test <文件>` 可能因 --test-concurrency=0 报错，故显式带 --test-isolation=none。
   静态用例不依赖任何第三方包；浏览器用例只在找不到 Playwright/Firefox 时跳过，不联网、不写线上排行榜
   （所有非 127.0.0.1 请求被拦截，reportScore 用本地桩记录）。
   【修改注意】这里只锁定已修复行为与页面注释里写明“不要改”的规则/数值/键名；修玩法时先复现再同步断言。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const page2048 = read('games/2048.html');
const pageSnake = read('games/snake.html');
const pageFish = read('games/fish.html');
const pageTyping = read('games/typing.html');
const pageGuess = read('games/guess.html');

// ---------- 静态回归（无需浏览器，始终执行） ----------
test('2048：达成 2048 与无路可走同时发生时仍会结算（afterMove 的 checkWin 分支保留 gameOver 收尾）', () => {
  // 只锁定“checkWin() 为真且 gameOver() 为真时仍调用 checkGameOver()”这一修复点；
  // 允许注释/空白变化，但若有人删掉该收尾，此断言会失败。
  const winBranch = page2048.match(/if\s*\(\s*checkWin\(\)\s*\)\s*\{[\s\S]*?\n\s*\}/);
  assert.ok(winBranch, '未找到 afterMove 中的 checkWin() 分支');
  assert.match(winBranch[0], /if\s*\(\s*gameOver\(\)\s*\)\s*checkGameOver\(\)\s*;/, 'checkWin 分支缺少 gameOver() → checkGameOver() 收尾');
  // 正常判负路径仍保留 checkGameOver() 调用（防止误删整段结束逻辑）
  assert.match(page2048, /function afterMove\(oldBoard\)[\s\S]*?checkGameOver\(\);\s*\n\}/);
});

test('2048：「重置统计」按钮触控高度由共享按钮 token 统一（≥44px，不再有 40px 压缩规则）', () => {
  const shared = read('games/game-buttons.css');
  assert.match(shared, /--mmg-btn-h:\s*44px/, '共享按钮 token 必须定义 44px 高度');
  assert.match(shared, /min-height:\s*var\(--mmg-btn-h\)/, '共享按钮基类必须使用 --mmg-btn-h');
  const rules = [...page2048.matchAll(/button\.btn-reset\{([^}]*)\}/g)].map((m) => m[1]);
  const joined = rules.join(';');
  assert.doesNotMatch(joined, /min-height\s*:\s*(?:3\d|4[0-3])px/, 'button.btn-reset 不得再被压到 <44px');
  assert.doesNotMatch(joined, /min-height\s*:\s*40px/, 'button.btn-reset 不得再被压到 40px');
});

test('2048：规则/存储/上报契约未漂移（4×4、只生成 2、game2048_stats、reportScore id）', () => {
  assert.match(page2048, /STATS_KEY\s*=\s*'game2048_stats'/);
  assert.match(page2048, /board\[place\[0\]\]\[place\[1\]\]=2/);
  assert.match(page2048, /reportScore\("2048",\s*score\)/);
  assert.match(page2048, /ArcadeRules\.mergeRow\(row\)/);
  assert.match(page2048, /ArcadeRules\.canMove2048\(board\)/);
});

test('贪吃蛇：规则/速度/存储/上报契约未漂移', () => {
  assert.match(pageSnake, /HIGH_SCORE_KEY\s*=\s*'snake_high_score'/);
  assert.match(pageSnake, /SPEED_START\s*=\s*160/);
  assert.match(pageSnake, /SPEED_STEP\s*=\s*4/);
  assert.match(pageSnake, /SPEED_MIN\s*=\s*90/);
  assert.match(pageSnake, /ArcadeRules\.stepSnake\(snake,\s*direction,\s*food,\s*20\)/);
  assert.match(pageSnake, /ArcadeRules\.enqueueDirection\(direction,\s*dirQueue,\s*dir\)/);
  assert.match(pageSnake, /reportScore\("snake",\s*score\)/);
});

test('大鱼吃小鱼：1.2 阈值/成长上限/鱼群数/存储/上报契约未漂移', () => {
  assert.match(pageFish, /STATS_KEY\s*=\s*'fish_high_score'/);
  // 2026-12-30 第十三轮：统一食物链 A.r ≥ B.r×1.2（玩家/AI 共用 canEat）；旧 > 1.2 的两条裸比较改为断言统一入口
  assert.match(pageFish, /function canEat\(a, b\) \{ return a\.r >= b\.r \* EAT_RATIO; \}/);
  assert.match(pageFish, /const EAT_RATIO = 1\.2;/);
  assert.match(pageFish, /canEat\(player, f\)/);
  assert.match(pageFish, /canEat\(f, player\)/);
  assert.match(pageFish, /maxR:\s*50/);
  assert.match(pageFish, /eatRatio:\s*1\.2/);
  assert.match(pageFish, /initialFishCount:\s*15/);
  assert.match(pageFish, /maxFishCount:\s*22/);
  assert.match(pageFish, /reportScore\("fish",\s*score\)/);
});

test('打字测试：题面原文、精确匹配、计速与上报契约未漂移', () => {
  assert.match(pageTyping, /let words = "我是毛毛，平时写代码，也写点小游戏。把这段话打一遍，看看手速怎么样。";/);
  assert.match(pageTyping, /if\(input\.value !== words\) return;/);
  assert.match(pageTyping, /Math\.max\(\(Date\.now\(\) - startTime\) \/ 1000, 0\.001\)/);
  assert.match(pageTyping, /Math\.floor\(words\.length \/ time \* 60\)/);
  assert.match(pageTyping, /reportScore\("typing", speed\)/);
  assert.match(pageTyping, /input\.disabled = true|disabled>/); // 初始 disabled 由标记/脚本保证
});

test('猜数字：1~100 整数校验/计次/锁定/上报契约未漂移', () => {
  assert.match(pageGuess, /let answer = Math\.floor\(Math\.random\(\) \* 100\) \+ 1;/);
  assert.match(pageGuess, /Number\.isInteger\(num\)/);
  assert.match(pageGuess, /num < 1 \|\| num > 100/);
  assert.match(pageGuess, /reportScore\("guess", count\)/);
  assert.match(pageGuess, /setGuessLock\(true\)/);
  assert.match(pageGuess, /input\.disabled = !!locked/);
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
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('forbidden'); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve({ srv, base: 'http://127.0.0.1:' + srv.address().port })));
}
async function openLocal(browser, base, rel, viewport) {
  const context = await browser.newContext({ viewport: viewport || { width: 1440, height: 900 } });
  await context.route('**/*', (route) => {
    const u = route.request().url();
    return (u.startsWith(base + '/') || u.startsWith('data:') || u.startsWith('blob:')) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(base + rel, { waitUntil: 'load' });
  // 本地桩：绝不写线上排行榜
  await page.evaluate(() => {
    window.__reports = [];
    window.reportScore = function (id, score) { window.__reports.push({ id: String(id), score: Number(score) }); };
  });
  return { context, page, errors };
}

test('浏览器回归：2048 胜利+死局仍结算、可见按钮 ≥44、五页可加载无 pageerror', async (t) => {
  const pw = loadPlaywright();
  if (!pw) { t.skip('未找到 playwright-core（可设 PLAYWRIGHT_CORE 环境变量指向 playwright-core 安装目录）'); return; }
  let browser;
  try { browser = await pw.firefox.launch({ headless: true }); } catch (e) { t.skip('Firefox 不可用，跳过浏览器回归：' + (e && e.message)); return; }
  const { srv, base } = await startStaticServer();
  try {
    // ---- 2048 修复点 ----
    const env = await openLocal(browser, base, '/games/2048.html');
    const page = env.page;
    // 构造“合并出 2048 后满盘死局”的棋盘：左移后 1024+1024→2048，新 2 落在 [0][3]，其余满盘且无相邻同值。
    await page.evaluate(() => {
      Math.random = () => 0;
      board = [[1024, 1024, 2, 4], [2, 4, 8, 16], [4, 8, 16, 32], [8, 16, 32, 64]];
      score = 100; gameEnd = false; winShown = false; update();
    });
    await page.locator('button[aria-label="向左"]').click();
    await page.waitForFunction(() => window.__reports && window.__reports.length === 1, null, { timeout: 10000 });
    const res = await page.evaluate(() => ({
      reports: window.__reports.slice(),
      stats: JSON.parse(localStorage.getItem('game2048_stats')),
      score, tiles: board.flat().filter((v) => v !== 0), winShown, gameEnd,
      smallButtons: [...document.querySelectorAll('main button, main [role="button"]')].filter((b) => {
        const r = b.getBoundingClientRect(); const cs = getComputedStyle(b);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 && r.height < 43.5;
      }).map((b) => ({ text: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 20), h: +b.getBoundingClientRect().height.toFixed(1) })),
    }));
    assert.deepEqual(res.reports, [{ id: '2048', score: 2148 }], '胜利+死局应上报一次 2148');
    assert.equal(res.stats.highScore, 2148, '最高分应保存 2148');
    assert.equal(res.stats.winCount, 1, '胜场应 +1 且只 +1');
    assert.equal(res.score, 0, '结算后应自动重开（分数清零）');
    assert.equal(res.tiles.length, 2, '重开后棋盘应只有 2 个初始方块');
    assert.ok(res.tiles.every((v) => v === 2), '初始方块应全是 2');
    assert.equal(res.winShown, false);
    assert.equal(res.gameEnd, false);
    assert.deepEqual(res.smallButtons, [], '可见按钮高度应 ≥44px（含“重置统计”）');
    assert.deepEqual(env.errors, [], '2048 页面不应有 pageerror');
    await env.context.close();

    // ---- 五页冒烟：关键元素存在、0 pageerror ----
    const smoke = [
      ['/games/2048.html', async (p) => ({ cells: await p.locator('#game .cell').count(), score: await p.locator('#score').textContent() })],
      ['/games/snake.html', async (p) => ({ cells: await p.locator('#game .cell').count(), phase: await p.evaluate(() => window.MMSnakeDebug.snapshot().phase) })],
      ['/games/fish.html', async (p) => ({ canvas: await p.locator('#gameCanvas').count(), fish: await p.evaluate(() => window.MMFishDebug.snapshot().fishes.length) })],
      ['/games/typing.html', async (p) => ({ wordsLen: await p.evaluate(() => words.length), disabled: await p.locator('#input').isDisabled(), text: (await p.locator('#text').textContent()).trim().slice(0, 6) })],
      ['/games/guess.html', async (p) => ({ type: await p.locator('#guess').getAttribute('type'), answer: await p.evaluate(() => answer) })],
    ];
    for (const [rel, probe] of smoke) {
      const e2 = await openLocal(browser, base, rel);
      await e2.page.waitForTimeout(500);
      const info = await probe(e2.page);
      if (rel.includes('2048')) { assert.equal(info.cells, 16); assert.equal(info.score.trim(), '0'); }
      if (rel.includes('snake')) { assert.equal(info.cells, 400); assert.equal(info.phase, 'ready'); }
      if (rel.includes('fish')) { assert.equal(info.canvas, 1); assert.equal(info.fish, 15); }
      if (rel.includes('typing')) { assert.ok(info.wordsLen > 10); assert.equal(info.disabled, true); assert.ok(info.text.length > 0 && !/正在加载/.test(info.text)); }
      if (rel.includes('guess')) { assert.equal(info.type, 'number'); assert.ok(info.answer >= 1 && info.answer <= 100); }
      assert.deepEqual(e2.errors, [], rel + ' 不应有 pageerror');
      await e2.context.close();
    }
  } finally {
    await browser.close();
    if (typeof srv.closeAllConnections === 'function') srv.closeAllConnections();
    await new Promise((resolve) => srv.close(resolve));
  }
});
