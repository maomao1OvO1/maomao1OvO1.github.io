// 运行：node --test --test-isolation=none games/test/regression-single5b.test.cjs
/* ============================================================================
   文件：games/test/regression-single5b.test.cjs —— 第十轮单机 5 款回归（存档容错 + 猜数字输入收紧 + 误导文案）
   【用途】钉住 2026-12-29 第十轮修复：
     1) 2048：game2048_stats 只有“非数组对象 + highScore/winCount 均为非负安全整数”才采用；
        非对象（如 "5"/null/[]）、缺字段、类型不对、字符串数字、负数、小数、NaN/Infinity、坏 JSON 整份回退默认；
     2) 贪吃蛇 snake_high_score / 大鱼 fish_high_score：只认纯十进制数字串并限制上限（400 / 10000000），
        空串、非数字、负数、小数、科学计数、NaN/Infinity、超范围/超长一律回退 0，且不回写坏值；
     3) 猜数字：输入收紧为纯十进制整数字符串（1~3 位，1~100），真实键盘输入 5.0/100.0/1e2/+5/1.5/-5/
        空/101/0x10/超长/0/1e3 全部拒绝且不计数、不上报；1..100 正常整数及计次/锁定/上报口径不变；
     4) 文案核对：打字不宣称正确率/WPM、猜数字不宣称次数上限、大鱼不宣称关卡/生命/计时、贪吃蛇不宣称手动暂停；
        大鱼 1.2 倍规则与“暂停时静止”的描述与实现一致。
   【运行方式】仓库根目录执行：
     node --test --test-isolation=none games/test/regression-single5b.test.cjs
   静态用例不依赖第三方包；浏览器用例只在找不到 Playwright/Firefox 时跳过，不联网、不写线上排行榜。
   【修改注意】只锁定本轮修复与已验证的文案口径；改玩法/计分/上报前先复现再同步断言。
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

// ---------- 工具：截取指定缩进的函数体、抽取页面可见文本 ----------
function functionBody(source, signature, closeIndent) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, '未找到函数：' + signature);
  const end = source.indexOf('\n' + closeIndent + '}', start);
  assert.notEqual(end, -1, '未找到函数结尾：' + signature);
  return source.slice(start, end);
}
function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------- 静态回归（无需浏览器，始终执行） ----------
test('2048：loadStats 严格校验，坏存档整份回退默认（不再只补 number 类型）', () => {
  assert.match(page2048, /function isValidStatNumber\(value\)\s*\{[\s\S]*?typeof value === 'number' && Number\.isSafeInteger\(value\) && value >= 0/);
  const body = functionBody(page2048, 'function loadStats() {', '');
  assert.match(body, /parsed === null \|\| typeof parsed !== 'object' \|\| Array\.isArray\(parsed\)/, '必须拒绝 null/非对象/数组');
  assert.match(body, /isValidStatNumber\(parsed\.highScore\)/, 'highScore 必须严格校验');
  assert.match(body, /isValidStatNumber\(parsed\.winCount\)/, 'winCount 必须严格校验');
  assert.match(body, /return \{ highScore: parsed\.highScore, winCount: parsed\.winCount \}/, '合法存档只返回两个字段');
  assert.doesNotMatch(body, /typeof parsed\.highScore !== 'number'/, '旧弱校验不得回退');
  assert.match(page2048, /saveStats\(defaultStats\(\)\)/, '重置仍写默认对象');
  assert.match(page2048, /localStorage\.setItem\(STATS_KEY, JSON\.stringify\(stats\)\)/, '写入格式不变');
});

test('贪吃蛇/大鱼：最高分读取只认纯十进制整数并限制范围，不回写存储', () => {
  const snake = functionBody(pageSnake, 'function loadHighScore() {', '');
  assert.match(pageSnake, /const HIGH_SCORE_MAX = 400;/, '贪吃蛇上限与 report.js GAME_LIMITS.snake 一致');
  assert.match(snake, /\/\^\\d\{1,3\}\$\//, '贪吃蛇只认 1~3 位十进制数字串');
  assert.match(snake, /Number\.isSafeInteger\(num\)/);
  assert.match(snake, /num > HIGH_SCORE_MAX/);
  assert.doesNotMatch(snake, /parseInt/, '不得再用 parseInt 宽松解析');
  assert.doesNotMatch(snake, /localStorage\.setItem/, 'loadHighScore 不得写回坏值');

  const fish = functionBody(pageFish, 'function loadHighScore() {', '    ');
  assert.match(pageFish, /const HIGH_SCORE_MAX = 10000000;/, '大鱼上限与 report.js GAME_LIMITS.fish 一致');
  assert.match(fish, /\/\^\\d\{1,8\}\$\//, '大鱼只认 1~8 位十进制数字串');
  assert.match(fish, /Number\.isSafeInteger\(num\)/);
  assert.match(fish, /num > HIGH_SCORE_MAX/);
  assert.doesNotMatch(fish, /parseInt/, '不得再用 parseInt 宽松解析');
  assert.doesNotMatch(fish, /localStorage\.setItem/, 'loadHighScore 不得写回坏值');

  assert.match(pageSnake, /saveHighScore\(score\)/, '正常新纪录仍写入');
  assert.match(pageFish, /saveHighScore\(score\)/, '正常新纪录仍写入');
});

test('猜数字：输入只接受纯十进制整数字符串，计次/锁定/上报口径不变', () => {
  assert.match(pageGuess, /if\(!\/\^\\d\{1,3\}\$\/\.test\(raw\) \|\| !Number\.isInteger\(num\) \|\| num < 1 \|\| num > 100\)\{/, '校验条件必须是纯十进制整数 + 闭区间 [1,100]');
  assert.match(pageGuess, /let answer = Math\.floor\(Math\.random\(\) \* 100\) \+ 1;/, '出题范围不变');
  assert.match(pageGuess, /count\+\+;/, '有效猜测仍计次');
  assert.match(pageGuess, /reportScore\("guess", count\)/, '上报次数口径不变');
  assert.match(pageGuess, /setGuessLock\(true\)/, '猜中后仍锁定');
  assert.match(pageGuess, /input\.disabled = !!locked/, '锁定仍禁用输入');
  assert.match(pageGuess, /<input id="guess" type="number" inputmode="numeric"/, '输入框类型不变');
});

test('文案核对：五页规则/按钮/说明与实现一致（无误导宣称）', () => {
  const typing = visibleText(pageTyping);
  assert.doesNotMatch(typing, /WPM|wpm|正确率|准确率|每分钟单词|单词\/分/, '打字页不得宣称正确率/WPM');
  assert.match(typing, /字\/分钟/, '只宣称字/分钟');
  assert.match(typing, /完全一致/, '明确完全一致才完成');

  const guess = visibleText(pageGuess);
  assert.doesNotMatch(guess, /次数上限|最多[^。]{0,8}次|限[^。]{0,4}次/, '猜数字不得宣称次数上限');
  assert.match(guess, /1~100 的整数/, '范围文案保留');

  const fish = visibleText(pageFish);
  assert.doesNotMatch(fish, /关卡|生命|倒计时|计时也停住/, '大鱼不得宣称关卡/生命/计时');
  assert.match(fish, /空格暂停/, '空格暂停提示保留');
  // 2026-12-30 第十三轮：画布 aria/fallback 文案同步为新规则（1.2 倍统一食物链、大鱼追吃/小鱼逃、AI 互吃、保护期）
  assert.match(pageFish, /aria-label="[^"]*所有鱼按体型 1\.2 倍判断吃与被吃[^"]*保护期内的新鱼不参与吃\/被吃[^"]*"/, '画布 aria 规则需写明 1.2 倍阈值与新保护期规则');
  assert.match(pageFish, /所有鱼按体型 1\.2 倍判断吃与被吃[\s\S]{0,240}保护期内的新鱼不参与吃\/被吃。用方向键 \/ WASD 移动，空格暂停或继续/, 'canvas fallback 文案同步为 1.2 倍/保护期/暂停或继续');

  const snake = visibleText(pageSnake);
  assert.doesNotMatch(snake, /暂停/, '贪吃蛇不宣称手动暂停（仅切后台自动暂停）');
  assert.match(snake, /预备 · 按方向键或点方向按钮出发/, '等待态提示保留');

  const game2048 = visibleText(page2048);
  assert.match(game2048, /出现 2048 即获胜/, '2048 获胜说明保留');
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
async function openLocal(browser, base, rel) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route('**/*', (route) => {
    const u = route.request().url();
    return (u.startsWith(base + '/') || u.startsWith('data:') || u.startsWith('blob:')) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  // 本用例要连续 reload 五十多次；低配 Windows 全量后段单次本地导航可能超过 Playwright 默认 30 秒（实测 2048 首次 goto 超时）。
  // 放宽导航/操作超时到 90 秒（断言不变）。
  page.setDefaultTimeout(90000);
  page.setDefaultNavigationTimeout(90000);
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
const normalizeText = (s) => String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

test('浏览器回归：2048/贪吃蛇/大鱼坏存档回退默认、正常存档不丢且不回写', async (t) => {
  const pw = loadPlaywright();
  if (!pw) { t.skip('未找到 playwright-core（可设 PLAYWRIGHT_CORE 环境变量指向 playwright-core 安装目录）'); return; }
  let browser;
  try { browser = await pw.firefox.launch({ headless: true }); } catch (e) { t.skip('Firefox 不可用，跳过浏览器回归：' + (e && e.message)); return; }
  const { srv, base } = await startStaticServer();
  try {
    // ---- 2048 ----
    const env = await openLocal(browser, base, '/games/2048.html');
    const page = env.page;
    const bad2048 = [
      '5', '"5"', 'null', '[]', '{}', 'true',
      '{"highScore":100}',
      '{"winCount":2}',
      '{"highScore":"100","winCount":2}',
      '{"highScore":-5,"winCount":2}',
      '{"highScore":1.5,"winCount":2}',
      '{"highScore":100,"winCount":-1}',
      '{"highScore":100,"winCount":2.5}',
      '{"highScore":1e999,"winCount":2}',
      '{"highScore":NaN,"winCount":2}',
      '{"highScore":true,"winCount":0}',
      'not-json',
    ];
    for (const raw of bad2048) {
      await page.evaluate((v) => localStorage.setItem('game2048_stats', v), raw);
      await page.reload({ waitUntil: 'load' });
      const r = await page.evaluate(() => ({
        stats: loadStats(),
        text: document.getElementById('stats').textContent,
        raw: localStorage.getItem('game2048_stats'),
        cells: document.querySelectorAll('#game .cell').length,
      }));
      assert.deepEqual(r.stats, { highScore: 0, winCount: 0 }, `坏存档应回退默认：${raw}`);
      assert.match(normalizeText(r.text), /最高分：0/, `显示应回退 0：${raw}`);
      assert.match(normalizeText(r.text), /达到2048次数：0/, `胜场应回退 0：${raw}`);
      assert.doesNotMatch(normalizeText(r.text), /undefined|NaN/, `不得显示 undefined/NaN：${raw}`);
      assert.equal(r.raw, raw, `读取坏存档不得回写：${raw}`);
      assert.equal(r.cells, 16, `坏存档不得卡死棋盘渲染：${raw}`);
    }
    const good2048 = [
      ['{"highScore":4321,"winCount":7}', { highScore: 4321, winCount: 7 }],
      ['{"highScore":0,"winCount":0}', { highScore: 0, winCount: 0 }],
    ];
    for (const [raw, expected] of good2048) {
      await page.evaluate((v) => localStorage.setItem('game2048_stats', v), raw);
      await page.reload({ waitUntil: 'load' });
      const r = await page.evaluate(() => ({ stats: loadStats(), text: document.getElementById('stats').textContent }));
      assert.deepEqual(r.stats, expected, `正常存档不得丢：${raw}`);
      assert.match(normalizeText(r.text), new RegExp('最高分：' + expected.highScore));
      assert.match(normalizeText(r.text), new RegExp('达到2048次数：' + expected.winCount));
    }
    // 写入不变
    await page.evaluate(() => saveStats({ highScore: 1234, winCount: 3 }));
    await page.reload({ waitUntil: 'load' });
    assert.deepEqual(await page.evaluate(() => loadStats()), { highScore: 1234, winCount: 3 }, '正常写入后可读回');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('game2048_stats')).highScore), 1234);
    // 坏存档下达成 2048 也不抛异常：胜场从默认 0 正常 +1
    await page.evaluate(() => localStorage.setItem('game2048_stats', '5'));
    await page.reload({ waitUntil: 'load' });
    await page.evaluate(() => { window.alert = () => {}; board[0][0] = 2048; winShown = false; checkWin(); });
    const winRes = await page.evaluate(() => { const s = loadStats(); return { stats: s, raw: localStorage.getItem('game2048_stats'), text: document.getElementById('stats').textContent }; });
    assert.deepEqual(winRes.stats, { highScore: 0, winCount: 1 }, '坏存档下胜利应安全从 0 记 1 次');
    assert.match(normalizeText(winRes.text), /达到2048次数：1/);
    assert.match(normalizeText(winRes.text), /最高分：0/);
    assert.equal(winRes.raw, '{"highScore":0,"winCount":1}', '修正后的统计应是合法 JSON');
    assert.deepEqual(env.errors, [], '2048 页面不应有 pageerror');
    await env.context.close();

    // ---- 贪吃蛇 / 大鱼 ----
    const cases = [
      {
        rel: '/games/snake.html', key: 'snake_high_score',
        bad: ['', 'abc', 'NaN', 'Infinity', '-5', '3.7', '1e2', '0x10', '+5', '401', '999999999999999999999999', '00000000000000000012', '  ', '12abc'],
        good: [['0', 0], ['37', 37], ['400', 400], [' 42 ', 42]],
      },
      {
        rel: '/games/fish.html', key: 'fish_high_score',
        bad: ['', 'abc', 'NaN', 'Infinity', '-5', '3.7', '1e2', '0x10', '+5', '10000001', '999999999999999999999999', '00000000000000000012', '  ', '12abc'],
        good: [['0', 0], ['1234', 1234], ['10000000', 10000000], [' 42 ', 42]],
      },
    ];
    for (const c of cases) {
      const e = await openLocal(browser, base, c.rel);
      for (const raw of c.bad) {
        await e.page.evaluate(([k, v]) => localStorage.setItem(k, v), [c.key, raw]);
        await e.page.reload({ waitUntil: 'load' });
        const r = await e.page.evaluate((k) => ({
          val: loadHighScore(),
          text: document.getElementById('stats').textContent,
          raw: localStorage.getItem(k),
        }), c.key);
        assert.equal(r.val, 0, `${c.rel} 坏值应回退 0：${JSON.stringify(raw)}`);
        assert.match(normalizeText(r.text), /最高分：0/, `${c.rel} 不得显示坏值`);
        assert.doesNotMatch(normalizeText(r.text), /NaN|undefined/, `${c.rel} 不得显示 NaN/undefined`);
        assert.equal(r.raw, raw, `${c.rel} 读取坏值不得回写：${JSON.stringify(raw)}`);
      }
      for (const [raw, expected] of c.good) {
        await e.page.evaluate(([k, v]) => localStorage.setItem(k, v), [c.key, raw]);
        await e.page.reload({ waitUntil: 'load' });
        const r = await e.page.evaluate((k) => ({ val: loadHighScore(), text: document.getElementById('stats').textContent, raw: localStorage.getItem(k) }), c.key);
        assert.equal(r.val, expected, `${c.rel} 正常最高分不得丢：${JSON.stringify(raw)}`);
        assert.match(normalizeText(r.text), new RegExp('最高分：' + expected));
        assert.equal(r.raw, raw, `${c.rel} 正常存档读取不得改写`);
      }
      assert.deepEqual(e.errors, [], c.rel + ' 不应有 pageerror');
      await e.context.close();
    }
  } finally {
    await browser.close();
    if (typeof srv.closeAllConnections === 'function') srv.closeAllConnections();
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('浏览器回归：猜数字真实键盘输入只接受纯十进制整数，非法不计数不上报，合法计次/上报不变', async (t) => {
  const pw = loadPlaywright();
  if (!pw) { t.skip('未找到 playwright-core（可设 PLAYWRIGHT_CORE 环境变量指向 playwright-core 安装目录）'); return; }
  let browser;
  try { browser = await pw.firefox.launch({ headless: true }); } catch (e) { t.skip('Firefox 不可用，跳过浏览器回归：' + (e && e.message)); return; }
  const { srv, base } = await startStaticServer();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.route('**/*', (route) => {
      const u = route.request().url();
      return (u.startsWith(base + '/') || u.startsWith('data:') || u.startsWith('blob:')) ? route.continue() : route.abort();
    });
    // 固定答案 = 50（Math.floor(0.49*100)+1），便于同时验证“太小/太大/猜中”；上报用本地桩。
    await context.addInitScript(() => { Math.random = () => 0.49; });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.goto(base + '/games/guess.html', { waitUntil: 'load' });
    await page.evaluate(() => {
      window.__reports = [];
      window.reportScore = function (id, score) { window.__reports.push({ id: String(id), score: Number(score) }); };
    });
    const reset = async () => {
      await page.click('#guessReset');
      await page.waitForTimeout(450); // 等旧结果淡出清空
    };
    const typeAndEnter = async (text) => {
      await page.locator('#guess').click();
      if (text) await page.keyboard.type(text, { delay: 8 });
      const value = await page.locator('#guess').inputValue();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500); // 等 MMTransition.swap 写入反馈
      return value;
    };

    const invalid = ['5.0', '100.0', '1e2', '+5', '1.5', '-5', '', '101', '0', '1e3', '0x10', '0005', '999999999999999999999999', '.5', '5e0', '1e'];
    for (const text of invalid) {
      await reset();
      const value = await typeAndEnter(text);
      const r = await page.evaluate(() => ({
        result: document.getElementById('result').textContent,
        count, finished,
        reports: window.__reports.slice(),
        inputDisabled: document.getElementById('guess').disabled,
      }));
      assert.equal(r.count, 0, `非法输入不得计数：${JSON.stringify(text)}（input.value=${JSON.stringify(value)}）`);
      assert.equal(r.finished, false, `非法输入不得结束：${JSON.stringify(text)}`);
      assert.deepEqual(r.reports, [], `非法输入不得上报：${JSON.stringify(text)}`);
      assert.equal(r.inputDisabled, false, `非法输入不得锁定输入：${JSON.stringify(text)}`);
      assert.match(r.result, /请在 1~100 之间输入一个整数/, `非法输入应给出提示：${JSON.stringify(text)}（input.value=${JSON.stringify(value)}）`);
    }

    // 正常整数：5 / 100 / 05 都按数值比较、各计 1 次且不上报
    for (const [text, expectedHint] of [['5', /太小了/], ['100', /太大了/], ['05', /太小了/]]) {
      await reset();
      const value = await typeAndEnter(text);
      const r = await page.evaluate(() => ({ result: document.getElementById('result').textContent, count, finished, reports: window.__reports.slice() }));
      assert.equal(r.count, 1, `合法输入应计 1 次：${text}（input.value=${value}）`);
      assert.equal(r.finished, false, `未猜中不得结束：${text}`);
      assert.deepEqual(r.reports, [], `未猜中不得上报：${text}`);
      assert.match(r.result, expectedHint, `合法输入应给方向提示：${text}（input.value=${value}）`);
    }

    // 猜中 50：计 1 次、上报一次、锁定输入/按钮并显示可见原因
    await reset();
    await typeAndEnter('50');
    const win = await page.evaluate(() => ({
      result: document.getElementById('result').textContent,
      count, finished,
      reports: window.__reports.slice(),
      inputDisabled: document.getElementById('guess').disabled,
      submitDisabled: document.getElementById('guessSubmit').disabled,
      hint: document.getElementById('guessLockHint').textContent,
      hintHidden: document.getElementById('guessLockHint').hidden,
    }));
    assert.equal(win.count, 1, '猜中 50 应计 1 次');
    assert.equal(win.finished, true);
    assert.deepEqual(win.reports, [{ id: 'guess', score: 1 }], '猜中应上报 1 次、成绩 1 次');
    assert.match(win.result, /猜中了！用了 1 次/);
    assert.equal(win.inputDisabled, true);
    assert.equal(win.submitDisabled, true);
    assert.equal(win.hintHidden, false);
    assert.match(win.hint, /本局已结束/);
    assert.deepEqual(errors, [], '猜数字页面不应有 pageerror');
    await context.close();
  } finally {
    await browser.close();
    if (typeof srv.closeAllConnections === 'function') srv.closeAllConnections();
    await new Promise((resolve) => srv.close(resolve));
  }
});
