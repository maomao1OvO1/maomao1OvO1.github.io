/*
 * games/test/regression-new3b.test.cjs
 * 2026-12-29 第十轮 task-14 回归：军旗本地认输交互/文案 + 飞行棋 3–4 人完整名次（前后端规则同步）。
 * 覆盖：静态契约、前后端规则副本一致、后端引擎结果/摘要带完整名次、名次排序规则、
 *       军旗遮屏态认输与终局禁用、飞行棋 2 人认输结果面板名次与本地战绩口径。
 * 运行：node --test-isolation=none --test games/test/regression-new3b.test.cjs
 * 浏览器用例在缺少本机 Playwright 时自动跳过（不联网、不写线上）。
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
// 后端仓库：优先环境变量 MAOMAO_ADMIN_API，其次手机 Termux 固定路径，再找仓库同级目录的 maomao-admin-api 克隆。
const BACKEND_CANDIDATES = [process.env.MAOMAO_ADMIN_API, '/storage/emulated/0/dsh/maomao-admin-api', path.resolve(ROOT, '..', 'maomao-admin-api')].filter(Boolean);
const BACKEND = BACKEND_CANDIDATES.find((dir) => fs.existsSync(dir)) || BACKEND_CANDIDATES[0];
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const JUNQI = read('games/junqi.html');
const AIRPLANE = read('games/airplane.html');
const AIR_RULES = read('games/airplane-rules.js');
// Playwright 位置：优先 PLAYWRIGHT_CORE（与其它浏览器测试一致），兜底手机固定路径。
const PW_CANDIDATES = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean);

function browserDeps() {
  const pw = PW_CANDIDATES.find((dir) => fs.existsSync(path.join(dir, 'index.js')));
  if (!pw) return null;
  return { PW: pw };
}

/* ------------------------------ 飞行棋：规则/页面/后端静态契约 ------------------------------ */
test('飞行棋前后端规则副本完全同步（必须逐字节一致）', (t) => {
  const backendRules = path.join(BACKEND, 'online-rules', 'airplane-rules.js');
  if (!fs.existsSync(backendRules)) { t.skip('本机无 maomao-admin-api 副本，跳过'); return; }
  const back = fs.readFileSync(backendRules, 'utf8');
  assert.equal(back, AIR_RULES, 'games/airplane-rules.js 与 online-rules/airplane-rules.js 必须完全一致');
});

test('飞行棋规则模块：state.ranking / getRanking / 总进度与排序口径（静态 + 行为）', () => {
  assert.match(AIR_RULES, /ranking: null \| \['red', \.\.\.\]/, '状态结构注释写明 ranking');
  assert.match(AIR_RULES, /第 1 名 = 胜者；其余玩家按「已到终点飞机数 desc → 总进度 desc → 座位顺序 asc」排定/);
  assert.match(AIR_RULES, /getRanking: getRanking/, '导出 getRanking');
  const R = require(path.join(ROOT, 'games', 'airplane-rules.js'));
  assert.equal(R.createInitialState({ players: 4 }).ranking, null, '未终局 ranking=null');
  // 4 人终局前一步：红 57 + 1 获胜；蓝 2 架到终点、黄 1 架到终点但总进度高 → 名次 蓝在黄前
  const s = R.createInitialState({ players: 4 });
  s.planes.red = [58, 58, 58, 57].map((pos) => ({ pos }));
  s.planes.yellow = [58, 50, 40, 30].map((pos) => ({ pos }));
  s.planes.blue = [58, 58, 0, -1].map((pos) => ({ pos }));
  s.planes.green = [0, -1, -1, -1].map((pos) => ({ pos }));
  s.phase = 'move'; s.dice = 1;
  const won = R.applyAction(s, { type: 'move', pieceId: 3 });
  assert.equal(won.winner, 'red');
  assert.deepEqual(won.ranking, ['red', 'blue', 'yellow', 'green'], '到达终点架数优先于总进度');
  assert.deepEqual(R.getRanking(won).map((r) => r.rank + ':' + r.color), ['1:red', '2:blue', '3:yellow', '4:green']);
  assert.deepEqual(R.getPublicState(won).ranking, ['red', 'blue', 'yellow', 'green']);
  // 旧状态无 ranking：校验通过，公开视图/名次查询按规则现算
  const legacy = JSON.parse(JSON.stringify(won));
  delete legacy.ranking;
  R.validateState(legacy);
  assert.deepEqual(R.getPublicState(legacy).ranking, ['red', 'blue', 'yellow', 'green']);
  // 2 人局行为不变：认输对方胜、2 席名次
  const resigned = R.resign(R.createInitialState({ players: 2 }));
  assert.equal(resigned.winner, 'yellow');
  assert.equal(resigned.endReason, 'resign');
  assert.deepEqual(resigned.ranking, ['yellow', 'red']);
  // 3–4 人局仍不设认输
  assert.throws(() => R.resign(R.createInitialState({ players: 4 })), (e) => e.code === 'E_RESIGN_ONLY_TWO');
});

test('飞行棋页面：结果面板完整名次（本地/联机）+ 规则弹窗写清名次规则 + 不改战绩口径', () => {
  assert.match(AIRPLANE, /<ol class="ap-ranking" id="resultRanking" aria-label="完整名次"><\/ol>/);
  assert.match(AIRPLANE, /RANKING_RULE_TEXT = "名次规则：先完成 4 架者第 1；其余按已到终点架数 → 总进度 → 座位顺序排定。"/);
  assert.match(AIRPLANE, /RANKING_RULE_TEXT_RESIGN = "名次规则：认输\/离开终局时/);
  assert.match(AIRPLANE, /function localRankingEntries\(\)[\s\S]*?R\.getRanking\(state\)/);
  assert.match(AIRPLANE, /function onlineRanking\(\)[\s\S]*?result\.ranking[\s\S]*?st\.ranking/);
  assert.match(AIRPLANE, /renderRankingList\(entries, false\);/);
  assert.match(AIRPLANE, /renderRankingList\(onlineRanking\(\), true\);/);
  assert.match(AIRPLANE, /<li><strong>终局完整名次：<\/strong>第 1 名 = 胜者；其余玩家按下述顺序排定第 2–4 名/);
  assert.match(AIRPLANE, /<li><strong>名次排序：<\/strong>先比<strong>已到终点飞机数<\/strong>（多者在前）→ 再比<strong>总进度<\/strong>（高者在前）→ 仍相同按<strong>座位顺序<\/strong>/);
  assert.match(AIRPLANE, /<li><strong>总进度：<\/strong>每架飞机在机场记 0；/);
  assert.match(AIRPLANE, /不改变胜负判定、本地战绩（只记胜者）或任何排行榜口径/);
  assert.match(AIRPLANE, /首个完成 4 架者获胜即结束/);
  assert.match(AIRPLANE, /2 人局认输时对方第 1 名、认输方第 2 名/);
  // 本地战绩仍只记胜者：recordResult 未改口径
  assert.match(AIRPLANE, /stats\.wins\[state\.winner\] = \(stats\.wins\[state\.winner\] \|\| 0\) \+ 1;/);
  assert.doesNotMatch(AIRPLANE, /stats\.wins\[[^\]]+\] \+= 1;\s*\/\/\s*名次/, '不得为第 2–4 名增加胜场');
});

test('飞行棋后端在线引擎：airOutcome 结果/摘要带完整名次；3–4 人认输视图补名次；2 人认输口径不变', (t) => {
  const enginesPath = path.join(BACKEND, 'online-engines.js');
  if (!fs.existsSync(enginesPath)) { t.skip('本机无 maomao-admin-api，跳过'); return; }
  const src = fs.readFileSync(enginesPath, 'utf8');
  assert.match(src, /function airRankingResult\(state\)/);
  assert.match(src, /summary \+= "；名次：" \+ airRankingText\(ranking\)/);
  assert.match(src, /winnerSeats: seat >= 0 \? \[seat\] : \[\], reason: reason, summary: summary, ranking: ranking/);
  assert.match(src, /ctx\.roomResult\.reason === "resign" \|\| ctx\.roomResult\.reason === "leave"/);
  const { engines } = require(path.join(BACKEND, 'online-engines.js'));
  const R = require(path.join(ROOT, 'games', 'airplane-rules.js'));
  const s = R.createInitialState({ players: 4 });
  s.planes.red = [58, 58, 58, 57].map((pos) => ({ pos }));
  s.planes.yellow = [58, 58, 51, 20].map((pos) => ({ pos }));
  s.planes.blue = [58, 58, 40, 10].map((pos) => ({ pos }));
  s.planes.green = [58, 30, 20, 10].map((pos) => ({ pos }));
  s.phase = 'move'; s.dice = 1;
  const out = engines.airplane.apply(s, 0, { type: 'move', plane: 3 }, { rng: () => 0, count: 4 });
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.deepEqual(out.result.winnerSeats, [0]);
  assert.deepEqual(out.state.ranking, ['red', 'yellow', 'blue', 'green']);
  assert.deepEqual(out.result.ranking.map((r) => r.rank + ':' + r.color + ':' + r.name + ':' + r.done + ':' + r.progress),
    ['1:red:红方:4:236', '2:yellow:黄方:2:191', '3:blue:蓝方:2:170', '4:green:绿方:1:122']);
  assert.equal(out.result.summary, '四架飞机全部到达终点，赢得对局；名次：1. 红方、2. 黄方、3. 蓝方、4. 绿方');
  // 3 人认输视图：在场者在前（红/蓝），认输者黄最后
  const mid = R.createInitialState({ players: 3 });
  mid.planes.red = [58, 58, 0, -1].map((pos) => ({ pos }));
  mid.planes.yellow = [58, 50, 40, 30].map((pos) => ({ pos }));
  mid.planes.blue = [0, -1, -1, -1].map((pos) => ({ pos }));
  const view = engines.airplane.view(mid, 0, { roomResult: { reason: 'resign', winnerSeats: [0, 2] } });
  assert.deepEqual(view.ranking, ['red', 'blue', 'yellow']);
  assert.equal(engines.airplane.view(mid, 0, {}).ranking, null, '进行中视图不提前展示名次');
});

/* ------------------------------ 军旗：本地认输静态契约 ------------------------------ */
test('军旗本地认输：按钮不被遮屏/待交接禁用，弹窗可选认输方并写明后果，终局禁用', () => {
  assert.match(JUNQI, /els\.resignBtn\.disabled = over;\s*\n\s*els\.resignBtn\.title = over/);
  assert.doesNotMatch(JUNQI, /els\.resignBtn\.disabled = over \|\| shield \|\| handoffPending;/);
  assert.doesNotMatch(JUNQI, /state\.status !== "playing" \|\| shieldSeat !== null \|\| handoffPending\) return;/, '打开认输弹窗不得依赖遮屏/handoff 状态');
  assert.match(JUNQI, /function openResignDialog\(\)[\s\S]*?if \(!state \|\| state\.status !== "playing"\) return;/);
  assert.match(JUNQI, /function resignSideValue\(\)/);
  assert.match(JUNQI, /function updateResignChoice\(\)[\s\S]*?确认由 " \+ seatName\(seat\) \+ " 认输：/);
  assert.match(JUNQI, /confirmResign\(\)[\s\S]*?var seat = resignSideValue\(\) \|\| pendingResignSeat;/);
  assert.match(JUNQI, /<input type="radio" name="jq-resign-side" id="jq-resign-side-1" value="1"/);
  assert.match(JUNQI, /<input type="radio" name="jq-resign-side" id="jq-resign-side-2" value="2"/);
  assert.match(JUNQI, /由哪一方认输？/);
  assert.match(JUNQI, /默认选中当前行动方；可在上方改选另一方/);
  // 终局后不可悔棋（既有守卫保持）+ 规则弹窗文案
  assert.match(JUNQI, /if \(!state \|\| state\.status !== "playing"\) return; \/\/ 终局后不可悔棋/);
  assert.match(JUNQI, /<strong>本地认输（仅本地模式）：<\/strong>对局进行中<strong>任何一方、任何时刻<\/strong>都可以认输/);
  assert.match(JUNQI, /终局后认输按钮禁用/);
  assert.match(JUNQI, /终局后不可悔棋/);
  assert.match(JUNQI, /<strong>联机认输：<\/strong>不走本页弹窗和本地按钮/);
  assert.match(JUNQI, /本地认输不依赖棋盘是否可见：遮屏、待交接、明棋或暗棋都能点「认输」/);
});

/* ------------------------------ 真实浏览器回归（缺 Playwright 自动跳过） ------------------------------ */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg'
};
async function withPage(t, urlPath, run) {
  const deps = browserDeps();
  if (!deps) { t.skip('缺少本机 Playwright，跳过浏览器回归'); return; }
  const { firefox } = require(deps.PW);
  const server = http.createServer((req, res) => {
    let fp = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (fp.endsWith('/')) fp += 'index.html';
    const abs = path.join(ROOT, fp);
    if (!abs.startsWith(ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(abs).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await firefox.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('theme', 'light'); } catch (e) {} });
    await ctx.route('https://maomao-admin-api.onrender.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
    await ctx.route(/firebase|gstatic|identitytoolkit|firestore|googleapis\.com/i, (r) => r.abort());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|favicon|visit-log/i.test(m.text())) errors.push('console: ' + m.text()); });
    await page.goto(base + urlPath, { waitUntil: 'load', timeout: 60000 });
    await run(page, ctx);
    assert.deepEqual(errors, [], '页面不应有 pageerror / 未过滤 console error');
    await ctx.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

test('军旗真实浏览器回归：遮屏态认输可用、改选非当前行动方认输、终局后认输/悔棋禁用', { timeout: 120000 }, async (t) => {
  await withPage(t, '/games/junqi.html?debug=1', async (page) => {
    await page.waitForFunction(() => !!(window.JunqiDebug && window.JunqiRules), null, { timeout: 30000 });
    await page.evaluate(() => {
      const st = window.JunqiRules.createState({
        pieces: [
          { seat: 1, type: 'commander', pos: 6 }, { seat: 1, type: 'flag', pos: 56 }, { seat: 1, type: 'platoon', pos: 7 },
          { seat: 2, type: 'platoon', pos: 24 }, { seat: 2, type: 'flag', pos: 1 }, { seat: 2, type: 'company', pos: 30 }
        ],
        turn: 1, open: false
      });
      window.JunqiDebug.loadState(st, { shield: true });
    });
    const before = await page.evaluate(() => ({
      shieldSeat: window.JunqiDebug.getUi().shieldSeat,
      resignDisabled: document.getElementById('jq-resign').disabled,
      undoDisabled: document.getElementById('jq-undo').disabled
    }));
    assert.equal(before.shieldSeat, 1, '应处于暗棋遮屏态');
    assert.equal(before.resignDisabled, false, '遮屏态认输必须可用');
    assert.equal(before.undoDisabled, true, '暗棋悔棋禁用');
    await page.locator('#jq-resign').click();
    await page.waitForFunction(() => document.getElementById('jq-resign-dialog').open);
    const dlg = await page.evaluate(() => ({
      checked: (document.querySelector('input[name="jq-resign-side"]:checked') || {}).value,
      text: document.getElementById('jq-resign-text').textContent,
      confirm: document.getElementById('jq-resign-confirm').textContent
    }));
    assert.equal(dlg.checked, '1', '默认选中当前行动方');
    assert.match(dlg.text, /确认由 莓红方 认输：青绿方 获胜/);
    assert.match(dlg.confirm, /确认由莓红方认输/);
    // 改选非当前行动方（青绿方）认输：规则允许任一方、任意时刻
    await page.locator('#jq-resign-option-2').click();
    const dlg2 = await page.evaluate(() => ({
      text: document.getElementById('jq-resign-text').textContent,
      confirm: document.getElementById('jq-resign-confirm').textContent
    }));
    assert.match(dlg2.text, /确认由 青绿方 认输：莓红方 获胜/);
    assert.match(dlg2.confirm, /确认由青绿方认输/);
    await page.locator('#jq-resign-confirm').click();
    await page.waitForFunction(() => window.JunqiDebug.getState().status === 'won');
    const over = await page.evaluate(() => ({
      winner: window.JunqiDebug.getState().winner,
      winReason: window.JunqiDebug.getState().winReason,
      resignDisabled: document.getElementById('jq-resign').disabled,
      undoDisabled: document.getElementById('jq-undo').disabled,
      title: document.getElementById('jq-result-title').textContent,
      sub: document.getElementById('jq-result-sub').textContent,
      shieldHidden: document.getElementById('jq-shield').hidden,
      note: document.getElementById('jq-controls-note').innerText
    }));
    assert.equal(over.winner, 1);
    assert.equal(over.winReason, 'resign');
    assert.equal(over.resignDisabled, true, '终局后认输禁用');
    assert.equal(over.undoDisabled, true, '终局后悔棋禁用');
    assert.equal(over.shieldHidden, true, '认输后遮屏解除、全盘揭晓');
    assert.match(over.title, /莓红方 获胜/);
    assert.match(over.sub, /青绿方认输/);
    assert.match(over.note, /终局后不可悔棋、不可认输/);
    // 绕过按钮 disabled 也不得回退终局
    await page.evaluate(() => { var b = document.getElementById('jq-undo'); b.disabled = false; b.click(); });
    assert.equal(await page.evaluate(() => window.JunqiDebug.getState().status), 'won');
    // 规则弹窗文案
    await page.locator('#jq-rules-btn').click();
    await page.waitForFunction(() => document.getElementById('jq-rules-dialog').open);
    const rulesText = await page.evaluate(() => document.getElementById('jq-rules-dialog').innerText);
    assert.match(rulesText, /本地认输（仅本地模式）/);
    assert.match(rulesText, /任何一方、任何时刻/);
    assert.match(rulesText, /遮屏（等待查看棋盘）或“本步完成 · 待交接”时同样可以认输/);
    assert.match(rulesText, /终局后不可悔棋/);
  });
});

test('飞行棋真实浏览器回归：2 人局认输行为不变、结果面板完整 2 席名次、只记胜者', { timeout: 120000 }, async (t) => {
  await withPage(t, '/games/airplane.html', async (page) => {
    await page.waitForFunction(() => !!(window.AirplanePage && window.AirplaneRules), null, { timeout: 30000 });
    // 规则弹窗写明名次规则与总进度定义
    await page.locator('#rulesBtn').click();
    await page.waitForFunction(() => !document.getElementById('rulesModal').hidden);
    const rulesText = await page.evaluate(() => document.getElementById('rulesBody').innerText);
    assert.match(rulesText, /终局完整名次/);
    assert.match(rulesText, /名次排序：先比已到终点飞机数（多者在前）→ 再比总进度（高者在前）→ 仍相同按座位顺序/);
    assert.match(rulesText, /每架飞机在机场记 0；在起点\/公共跑道\/终点通道\/终点时记“位置 \+ 1”（起点 1 步、终点 58 记 59 步）/);
    assert.match(rulesText, /首个完成 4 架者获胜即结束/);
    assert.match(rulesText, /不改变胜负判定、本地战绩（只记胜者）或任何排行榜口径/);
    await page.locator('#rulesDoneBtn').click();
    // 2 人局当前行动者（红方）认输 → 黄方胜，仍立即结束
    await page.locator('#resignBtn').click();
    await page.waitForSelector('.mm-icon-alert-ok', { timeout: 3000 });
    await page.locator('.mm-icon-alert-ok').click();
    await page.waitForFunction(() => window.AirplanePage.getState().phase === 'over');
    const res = await page.evaluate(() => {
      const st = window.AirplanePage.getState();
      return {
        state: st,
        stats: window.AirplanePage.getStats(),
        items: Array.from(document.querySelectorAll('#resultRanking .ap-rank-item')).map((li) => ({
          no: (li.querySelector('.ap-rank-no') || {}).textContent || '',
          name: (li.querySelector('.ap-rank-name') || {}).textContent || '',
          meta: (li.querySelector('.ap-rank-meta') || {}).textContent || ''
        })),
        title: document.getElementById('resultTitle').textContent,
        desc: document.getElementById('resultDesc').textContent,
        hint: document.getElementById('hint').textContent,
        panelHidden: document.getElementById('resultPanel').hidden
      };
    });
    assert.equal(res.state.phase, 'over');
    assert.equal(res.state.endReason, 'resign');
    assert.equal(res.state.winner, 'yellow');
    assert.deepEqual(res.state.ranking, ['yellow', 'red']);
    assert.equal(res.panelHidden, false);
    assert.deepEqual(res.items.map((it) => it.no + ':' + it.name), ['第 1 名:黄方', '第 2 名:红方']);
    assert.ok(res.items.every((it) => /已到终点 \d+ 架/.test(it.meta) && /总进度 \d+/.test(it.meta)));
    assert.match(res.title, /黄方获胜/);
    assert.match(res.desc, /完整名次：第1名 黄方、第2名 红方/);
    assert.match(res.desc, /名次规则：认输\/离开终局时/);
    assert.match(res.hint, /名次：第1名 黄方、第2名 红方/);
    assert.match(res.hint, /名次规则：认输\/离开终局时/);
    assert.equal(res.stats.games, 1);
    assert.equal(res.stats.wins.yellow, 1);
    assert.equal(res.stats.wins.red, 0);
    assert.equal(res.stats.wins.yellow + res.stats.wins.red + res.stats.wins.blue + res.stats.wins.green, 1, '只记胜者一场');
  });
});
