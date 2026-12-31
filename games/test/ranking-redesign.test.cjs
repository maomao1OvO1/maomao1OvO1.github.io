// 运行：node --test --test-isolation=none games/test/ranking-redesign.test.cjs
/* ============================================================================
   文件：games/test/ranking-redesign.test.cjs —— 第十轮排行榜重做回归（本地成绩 / 联机胜场双 tab）
   【用途】钉住 2026-12-29 重做后的 games/ranking.html：
     1) 默认「本地成绩」tab；游戏名单/分类/单位/上限全部来自 games/game-registry.js（不写死游戏名单、不改注册表）；
     2) 本地榜仍只读 Firestore scores，保留原过滤/去重/排序/上限规则；总览只给有成绩的游戏渲染卡片（每款前 3 条），
        无成绩的收进紧凑的“暂无成绩，去玩一局”区；单游戏前 20、空榜邀请、VIP 呼吸灯、站长管理入口与旧名清理；
     3) 联机胜场 tab 只展示 registry.onlineLeaderboardGames() 的 4 款，首次打开才请求 /api/online/leaderboard?game=，
        不读写/合并本地数据、不碰 Firestore；胜场降序前 50、空/错/重试/刷新、只展示公开字段；
     4) 旧异常（0 分、空名、超上限、非有限数、无效文档、非本地榜游戏）只在公开展示层隐藏并记入 MMRankDiagnostics，
        不写云端；XSS 昵称不执行；390/1440 亮暗无横向溢出、无 console error；键盘可切换 tab。
   【运行方式】仓库根目录：node --test --test-isolation=none games/test/ranking-redesign.test.cjs
     静态用例不依赖第三方包；浏览器用例找不到 Playwright/Firefox 时自动 skip，不联网、不写线上排行榜。
     自起静态服务端口 3162（可用 RANK_TEST_PORT 覆盖），用 route/mock 拦截 Firestore REST、联机 leaderboard API 与外部脚本；
     可选设置 RANK_EVIDENCE_DIR 把 390/1440 亮暗截图存到 $RANK_EVIDENCE_DIR/screens/。
   【修改注意】fixture 里的异常数据只用于验证展示层过滤；真实成绩/玩家/VIP 数据不在测试中读写。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PAGE = read('games/ranking.html');
const registry = require(path.join(ROOT, 'games', 'game-registry.js'));

const PORT = Number(process.env.RANK_TEST_PORT || 3162);
const EVIDENCE_DIR = process.env.RANK_EVIDENCE_DIR || '';
const SHOT_DIR = EVIDENCE_DIR ? path.join(EVIDENCE_DIR, 'screens') : '';
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

const LOCAL_GAMES = registry.localLeaderboardGames();
const ONLINE_GAMES = registry.onlineLeaderboardGames();
const NEW_NAMES = ['国际象棋', '大鱼吃小鱼', '打字测试', '飞行棋', '井字棋（消失版）'];

// ---------- 静态工具 ----------
function tagById(html, id) {
  const m = html.match(new RegExp('<[a-z]+[^>]*\\bid="' + id + '"[^>]*>'));
  return m ? m[0] : '';
}
function metaContent(html, attr, key) {
  const re = new RegExp('<meta[^>]*' + attr + '="' + key + '"[^>]*content="([^"]*)"[^>]*>');
  const m = html.match(re);
  return m ? m[1] : '';
}
function stripNewNames(s) {
  return s.replace(/国际象棋/g, '').replace(/中国象棋/g, '').replace(/打字测试/g, '').replace(/井字棋（消失版）/g, '');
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
test('静态：注册表能力与页面结构（双 tab、默认本地、registry 驱动、provider 分离、去硬编码）', () => {
  // 注册表能力：本地 9 款 / 联机 4 款，且分类分布与页面筛选预期一致。
  assert.equal(LOCAL_GAMES.length, 9, '本地成绩榜应为 9 款');
  assert.equal(ONLINE_GAMES.length, 4, '联机胜场榜应为 4 款');
  assert.deepEqual(LOCAL_GAMES.map((g) => g.id), ['chess', 'gomoku', 'go', 'tictactoe', '2048', 'snake', 'fish', 'typing', 'guess']);
  assert.deepEqual(ONLINE_GAMES.map((g) => g.name), ['国际象棋', '五子棋', '围棋', '井字棋（消失版）']);
  assert.deepEqual(registry.categories().map((c) => c.id), ['board', 'party', 'casual']);
  assert.equal(LOCAL_GAMES.filter((g) => g.category === 'board').length, 4);
  assert.equal(LOCAL_GAMES.filter((g) => g.category === 'party').length, 0, '桌面聚会目前无本地成绩榜游戏');
  assert.equal(LOCAL_GAMES.filter((g) => g.category === 'casual').length, 5);

  // 引入注册表且在主脚本之前；主脚本按能力取名单，不写死 GAMES 表。
  assert.match(PAGE, /<script src="game-registry\.js(?:\?v=\d+)?"><\/script>/);
  assert.ok(PAGE.indexOf('src="game-registry.js"') < PAGE.indexOf('var LocalScoresProvider'), '注册表须先于榜单脚本加载');
  assert.match(PAGE, /Registry\.localLeaderboardGames\(\)/);
  assert.match(PAGE, /Registry\.onlineLeaderboardGames\(\)/);
  assert.doesNotMatch(PAGE, /(?:const|let|var)\s+GAMES\s*=/, '不得再写死本地游戏名单');
  assert.doesNotMatch(PAGE, /(?:const|let|var)\s+ONLINE_GAMES\s*=/, '不得再写死联机游戏名单');
  assert.doesNotMatch(PAGE, /data-online-game="(?:chess|gomoku|go|tictactoe)"/, '联机 chips 须由注册表动态生成');
  assert.doesNotMatch(PAGE, /data-local-game="(?:chess|gomoku|go|tictactoe|2048|snake|fish|typing|guess)"/, '本地游戏列表须由注册表动态生成');
  assert.match(PAGE, /SCORE_LIMITS\[g\.id\]\s*=\s*g\.leaderboard\.local\.max/, '成绩上限须从注册表能力读取');
  assert.match(PAGE, /localGames\.forEach\(function \(g\) \{ entriesByGame\[g\.id\] = \[\]; \}\)/, '分组键必须来自本地榜游戏');
  assert.match(PAGE, /localGames\.filter\(function \(g\) \{ return state\.category === "all" \|\| g\.category === state\.category; \}\)/, '分类筛选按注册表 category 动态过滤');

  // 一级 tab 与默认状态。
  const tabLocal = tagById(PAGE, 'tab-local');
  const tabOnline = tagById(PAGE, 'tab-online');
  assert.match(tabLocal, /role="tab"/);
  assert.match(tabLocal, /aria-selected="true"/);
  assert.match(tabLocal, /aria-controls="panel-local"/);
  assert.match(tabOnline, /role="tab"/);
  assert.match(tabOnline, /aria-selected="false"/);
  assert.match(tabOnline, /aria-controls="panel-online"/);
  const panelLocal = tagById(PAGE, 'panel-local');
  const panelOnline = tagById(PAGE, 'panel-online');
  assert.match(panelLocal, /role="tabpanel"/);
  assert.match(panelOnline, /role="tabpanel"/);
  assert.match(panelOnline, /\bhidden\b/, '联机面板默认隐藏');
  assert.doesNotMatch(panelLocal, /\bhidden\b/, '本地面板默认显示');
  assert.match(PAGE, /role="tablist"/);
  assert.match(PAGE, /data-rank-tab="local">本地成绩</);
  assert.match(PAGE, /data-rank-tab="online">联机胜场</);

  // 数据 provider 分离：本地 Firestore REST；联机独立 API，不引用 Firestore/本地抓取。
  assert.match(PAGE, /var LocalScoresProvider = \{/);
  assert.match(PAGE, /var OnlineWinsProvider = \{/);
  const onlinePart = PAGE.slice(PAGE.indexOf('// ===== 联机胜场 provider'), PAGE.indexOf('// ===== 页面控制器'));
  assert.match(onlinePart, /\/api\/online\/leaderboard\?game=/);
  assert.match(onlinePart, /MM_ONLINE_API_BASE/);
  assert.match(PAGE, /ONLINE_TIMEOUT_MS = 15000/);
  assert.doesNotMatch(onlinePart, /FS_BASE|fetchAllScores|firestore\.googleapis/, '联机 provider 不得读写 Firestore 或加载本地榜');
  assert.match(onlinePart, /out\.slice\(0, meta\.limit\)/, '联机榜最多保留注册表 limit 条');
  assert.match(onlinePart, /b\.wins - a\.wins/, '联机胜场按胜场降序');
  assert.match(PAGE, /name\.textContent = e\.name/, '联机昵称必须用 textContent 写入');
  assert.match(PAGE, /function loadOnline\(gameId\)/);
  assert.match(PAGE, /if \(!localSelected && !state\.onlineLoaded\)/, '联机 tab 首次打开才加载');

  // 本地榜原有规则保留：只读、分页、上限、过滤、转义、VIP、管理入口。
  assert.match(PAGE, /https:\/\/firestore\.googleapis\.com\/v1\/projects\/maomao-3c9ef\/databases\/\(default\)\/documents/);
  assert.match(PAGE, /PAGE_SIZE = 300, MAX_PAGES = 60/, '分页上限保留 300/60');
  assert.match(PAGE, /function decodeDocId\(docId\)/);
  assert.match(PAGE, /function encodeHex\(s\)/);
  assert.match(PAGE, /function fetchAllScores\(\)/);
  assert.match(PAGE, /function fetchPlayerDocs\(name\)/);
  assert.match(PAGE, /function isPublicScore\(name, score\) \{[\s\S]*?score > 0/);
  assert.match(PAGE, /function isValidRankScore\(game, name, score\) \{[\s\S]*?score <= max/);
  assert.match(PAGE, /entriesByGame\[g\.id\]\.sort\(function \(a, b\) \{ return \(dir \* \(a\.score - b\.score\)\) \|\| \(b\.ts - a\.ts\); \}\)/, 'max 降序/min 升序 + ts 降序保留');
  assert.match(PAGE, /rows\.slice\(0, 3\)/, '总览每款前 3');
  assert.match(PAGE, /entries\.slice\(0, 20\)/, '单游戏前 20');
  assert.match(PAGE, /MMOwner\.onChange/);
  assert.match(PAGE, /adminBtn\.style\.display = mmIsOwner \? "" : "none"/);
  assert.match(PAGE, /VIP\.has\(p\.name\)/);
  assert.match(PAGE, /mm-rank-crown/);
  assert.match(PAGE, /function escHtml\(s\)/);
  assert.match(PAGE, /data-local-overview-game/);
  assert.match(PAGE, /暂无成绩，去玩一局/);
  assert.match(PAGE, /data-category-empty/);
  assert.match(PAGE, /data-rank-back/);
  assert.match(PAGE, /localStatus\.show\(active\.length \? "ready" : "empty", msg\)/);
  assert.match(PAGE, /localStatus\.show\("error", "成绩暂时没加载出来，稍后再试一次。"\)/);
  assert.match(PAGE, /onlineStatus\.show\("empty"/);
  assert.match(PAGE, /onlineStatus\.show\("error"/);
  assert.match(PAGE, /window\.MMRankDiagnostics/);
  assert.match(PAGE, /console\.info\("\[排行榜\]/);
  assert.doesNotMatch(PAGE, /console\.error\s*\(/, '页面不得调用 console.error');
  assert.match(PAGE, /id="panel-local"[^>]*data-state="loading"/);
  assert.match(PAGE, /id="panel-online"[^>]*data-state="idle"/);
  assert.match(PAGE, /id="adminBtn"[^>]*style="display:none"/);

  // 旧名清理 & 新名统一（标题/description/og/twitter + 页面自身静态内容）。
  const title = (PAGE.match(/<title>([^<]+)<\/title>/) || [])[1] || '';
  assert.match(title, /本地成绩/);
  assert.match(title, /联机胜场/);
  const desc = metaContent(PAGE, 'name', 'description');
  for (const name of NEW_NAMES) {
    assert.ok(desc.includes(name), 'description 应包含统一新名：' + name);
  }
  const ogTitle = metaContent(PAGE, 'property', 'og:title');
  const ogDesc = metaContent(PAGE, 'property', 'og:description');
  const twTitle = metaContent(PAGE, 'name', 'twitter:title');
  const twDesc = metaContent(PAGE, 'name', 'twitter:description');
  assert.equal(ogTitle, title, 'og:title 与 title 统一');
  assert.equal(twTitle, title, 'twitter:title 与 title 统一');
  assert.equal(ogDesc, desc, 'og:description 与 description 统一');
  assert.equal(twDesc, desc, 'twitter:description 与 description 统一');
  assert.doesNotMatch(PAGE, /飞机棋|捕鱼/, '旧名飞机棋/捕鱼不得残留');
  assert.doesNotMatch(PAGE, /9\s*款/, '不得再写死“9 款本地榜”');
  assert.doesNotMatch(PAGE, /4\s*款/, '不得写死联机榜游戏数量');
  const scrubbed = stripNewNames(PAGE);
  for (const old of ['象棋', '打字', '井字棋']) {
    assert.ok(!scrubbed.includes(old), '旧名（不含“国际/中国象棋”“打字测试”“井字棋（消失版）”）不得残留：' + old);
  }
  // 页面可见静态文案（去掉脚本/样式/注释）也不得出现旧名或“9 款”。
  const staticText = visibleText(PAGE);
  assert.doesNotMatch(staticText, /飞机棋|捕鱼|9\s*款/);
  const scrubbedText = stripNewNames(staticText);
  for (const old of ['象棋', '打字', '井字棋']) {
    assert.ok(!scrubbedText.includes(old), '可见文案旧名残留：' + old);
  }
});

test('静态：关键文案与无障碍标记（状态/空榜/联机说明/焦点环）', () => {
  assert.match(PAGE, /role="status"/);
  assert.match(PAGE, /aria-live="polite"/);
  assert.match(PAGE, /aria-pressed/);
  assert.match(PAGE, /aria-busy/);
  assert.match(PAGE, /真实账号/);
  assert.match(PAGE, /游客不上榜/);
  assert.match(PAGE, /不按目数计分/);
  assert.match(PAGE, /最多显示 50 名/);
  assert.match(PAGE, /role="group" aria-label="选择联机游戏"/);
  assert.match(PAGE, /role="group" aria-labelledby="localCatLabel"/);
  assert.match(PAGE, /role="group" aria-labelledby="localGameListLabel"/);
  assert.match(PAGE, /#gameSel:focus-visible/);
  assert.match(PAGE, /outline: 3px solid var\(--mm-focus/);
  assert.match(PAGE, /\.mm-rank-list:empty|\.rank-list/);
  assert.match(PAGE, /\.online-rank-list:empty/);
  assert.match(PAGE, /body\.mm-rank-page \[hidden\] \{ display: none !important; \}/);
  // 键盘 tab 导航。
  assert.match(PAGE, /ArrowRight/);
  assert.match(PAGE, /ArrowLeft/);
  assert.match(PAGE, /Home/);
  assert.match(PAGE, /End/);
  assert.match(PAGE, /moveFocus/);
});

// ---------- 测试数据（全部通过 route/mock 注入，不写真实 Firestore/后端） ----------
const FS_DOCS = 'projects/maomao-3c9ef/databases/(default)/documents';
const HEX = (s) => Buffer.from(String(s), 'utf8').toString('hex');

function fsDoc(game, name, score, opts) {
  opts = opts || {};
  const fields = {};
  if (opts.gameField !== false) fields.game = { stringValue: opts.gameField !== undefined ? opts.gameField : game };
  if (opts.nameField !== false) fields.name = { stringValue: opts.nameField !== undefined ? opts.nameField : name };
  if (!opts.noScore) {
    fields.score = opts.doubleScore ? { doubleValue: String(score) } : { integerValue: String(score) };
  }
  if (opts.ts !== undefined) fields.ts = { integerValue: String(opts.ts) };
  const docId = opts.docId || (HEX(game) + '_' + HEX(name));
  return { name: FS_DOCS + '/scores/' + docId, fields };
}

function buildLocalDocs() {
  const docs = [];
  let ts = 1700000000000;
  const add = (game, name, score, opts) => {
    opts = opts || {};
    docs.push(fsDoc(game, name, score, Object.assign({ ts: opts.ts !== undefined ? opts.ts : ts++ }, opts)));
  };
  // 有成绩的游戏：chess / snake / guess / typing（各自前 3 条 + 单游戏/上限场景）
  add('chess', '毛毛', 8);
  add('chess', '<img src=x onerror=window.__xss=1>', 7);
  add('chess', '棋手B', 3);
  for (let i = 1; i <= 25; i++) add('snake', '蛇玩家' + String(i).padStart(2, '0'), i);
  add('guess', '猜A', 5);
  add('guess', '猜B', 3);
  add('guess', '猜C', 4);
  add('typing', '打A', 60);
  add('typing', '打B', 90);
  add('typing', '无名氏', 55, { nameField: false }); // 缺 name 字段 → 回退 docId 解码出的名字

  // 旧异常（只应被隐藏并记录，不进入公开榜、不改云端）
  add('snake', '零分玩家', 0); // 0 分
  add('snake', '超限玩家', 401); // 超过 snake 上限 400
  add('2048', '超限2048', 10000001); // 超过 2048 上限 10000000
  add('snake', '空名占位', 10, { nameField: '' }); // 空名
  add('snake', '坏分数', NaN, { noScore: true }); // 缺 score → 非有限数
  add('xiangqi', '象棋玩家', 5); // 中国象棋没有本地成绩榜能力 → 非本地榜游戏
  add('snake', '坏文档', 5, { docId: 'bad-doc-id' }); // 无下划线 → 无效 docId
  docs.push(JSON.parse(JSON.stringify(docs[0]))); // 分页接缝重复文档 → 去重
  return docs;
}

const VIP_RESPONSE = {
  fields: { names: { arrayValue: { values: [{ stringValue: '毛毛' }, { stringValue: '蛇玩家25' }] } } }
};

function buildOnlineFixtures() {
  const chess = [];
  for (let i = 1; i <= 55; i++) {
    chess.push({ name: '联机玩家' + String(i).padStart(2, '0'), wins: i, updatedAt: 1700000000000 + i * 1000 });
  }
  chess.push({ name: '<img src=x onerror=alert(1)>', wins: 100, updatedAt: 1700000001000 }); // XSS 载荷（28 字符内）
  chess.push({ name: '一个很长很长很长很长很长很长的联机账号昵称', wins: 90, updatedAt: 1700000002000 });
  chess.push({ name: '', wins: 50 }); // 空名 → 丢弃
  chess.push({ name: '坏胜场', wins: 'abc' }); // 非数字 → 丢弃
  chess.push({ name: '零胜', wins: 0 }); // 非正胜场 → 丢弃
  return {
    chess: { ok: true, entries: chess },
    gomoku: { ok: true, entries: [] },
    tictactoe: {
      ok: true,
      entries: [
        { name: '井字账号', wins: 7, updatedAt: 1767312000000 },
        { name: '无时间账号', wins: 3, updatedAt: 0 }
      ]
    }
  };
}

// mock 后端：go 第一次 500（测错误+重试），之后成功；其余按 fixture 返回。
function defaultOnlineResponder(game, callIndex, fixtures) {
  if (game === 'go') {
    if (callIndex === 0) return { status: 500, body: { ok: false, error: 'fixture 500' } };
    return { status: 200, body: { ok: true, entries: [{ name: '围棋账号', wins: 4, updatedAt: 1767312000000 }, { name: '围棋账号二', wins: 2, updatedAt: 0 }] } };
  }
  if (fixtures[game]) return { status: 200, body: fixtures[game] };
  return { status: 404, body: { ok: false } };
}

const OWNER_STUB = `
;window.MMOwner = (function () {
  var subs = [], ok = false;
  window.__setOwner = function (v) {
    ok = !!v;
    subs.slice().forEach(function (cb) { try { cb(ok, null); } catch (e) {} });
  };
  return {
    isOwner: function () { return ok; },
    onChange: function (cb) {
      if (typeof cb !== 'function') return function () {};
      subs.push(cb);
      if (ok) { try { cb(ok, null); } catch (e) {} }
      return function () { var i = subs.indexOf(cb); if (i >= 0) subs.splice(i, 1); };
    }
  };
})();
`;

// ---------- 静态文件服务 + 测试 harness ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};
let server = null;
let base = '';

function ensureServer() {
  if (base) return Promise.resolve(base);
  return new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
      let pathname;
      try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); res.end('bad url'); return; }
      if (pathname.endsWith('/')) pathname += 'index.html';
      const file = path.normalize(path.join(ROOT, pathname));
      if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end('forbidden'); return; }
      fs.readFile(file, (err, data) => {
        if (err) {
          if (pathname === '/games/ranking.html' || pathname === '/site-config.js' || pathname === '/game-registry.js') {
            reject(new Error('测试服务缺少必要文件：' + pathname));
          }
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
          res.end('not found');
          return;
        }
        res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.on('error', reject);
    server.listen(PORT, '127.0.0.1', () => {
      base = 'http://127.0.0.1:' + PORT;
      resolve(base);
    });
  });
}

function makeRouter(baseUrl, opts) {
  opts = opts || {};
  const localDocs = opts.localDocs || buildLocalDocs();
  const onlineFixtures = buildOnlineFixtures();
  const counts = { vips: 0, scores: 0, scoreDoc: 0, online: [], onlineByGame: {} };
  const scoresResponder = opts.scores || function () { return { status: 200, body: { documents: localDocs } }; };
  const onlineResponder = opts.online || function (game, idx) { return defaultOnlineResponder(game, idx, onlineFixtures); };

  const handler = (route, request) => {
    const u = request.url();
    const url = new URL(u);
    // 本地静态资源：照常从测试服务取；只有站长身份测试才替换 site-config.js 追加可控 MMOwner 桩。
    if (u.startsWith(baseUrl + '/')) {
      if (opts.ownerStub && url.pathname === '/site-config.js') {
        return route.fulfill({
          status: 200,
          contentType: 'text/javascript; charset=utf-8',
          body: fs.readFileSync(path.join(ROOT, 'site-config.js'), 'utf8') + OWNER_STUB
        });
      }
      return route.continue();
    }
    if (url.hostname === 'firestore.googleapis.com') {
      if (url.pathname.endsWith('/special/vips')) {
        counts.vips++;
        if (opts.vipsFail) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"fixture"}' });
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(VIP_RESPONSE) });
      }
      if (url.pathname.includes('/documents/scores/')) {
        counts.scoreDoc++;
        return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      }
      if (url.pathname.endsWith('/documents/scores')) {
        const idx = counts.scores++;
        const r = scoresResponder(idx);
        return route.fulfill({ status: r.status, contentType: 'application/json', body: JSON.stringify(r.body) });
      }
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    }
    if (url.hostname === 'maomao-admin-api.onrender.com' && url.pathname === '/api/online/leaderboard') {
      const game = url.searchParams.get('game') || '';
      const idx = counts.onlineByGame[game] || 0;
      counts.onlineByGame[game] = idx + 1;
      counts.online.push({ game: game, url: u });
      const r = onlineResponder(game, idx);
      return route.fulfill({ status: r.status, contentType: 'application/json', body: JSON.stringify(r.body) });
    }
    if (url.hostname === 'maomao-admin-api.onrender.com' && url.pathname === '/api/visit-log') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    // 外部脚本（Firebase SDK 等）用空脚本/空响应替代，避免真实联网与无谓的 console 噪音。
    if (/\.js$/.test(url.pathname)) {
      return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: '/* stub */' });
    }
    return route.fulfill({ status: 200, contentType: 'text/plain', body: '' });
  };
  return { counts, handler };
}

// ---------- Playwright（无则自动 skip） ----------
const PW_CANDIDATES = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean);
function loadPlaywright() {
  for (const p of PW_CANDIDATES) {
    try { return require(p); } catch (e) { /* 继续找 */ }
  }
  return null;
}
let browser = null;
let browserSkipReason = '';
async function getBrowser(t) {
  if (browser) return browser;
  if (browserSkipReason) { t.skip(browserSkipReason); return null; }
  const pw = loadPlaywright();
  if (!pw) { browserSkipReason = '未找到 playwright-core（可设 PLAYWRIGHT_CORE 或使用 /root/pwtest/node_modules/playwright-core）'; t.skip(browserSkipReason); return null; }
  try {
    browser = await pw.firefox.launch({ headless: true });
    return browser;
  } catch (e) {
    browserSkipReason = 'Firefox 不可用，跳过浏览器回归：' + (e && e.message);
    t.skip(browserSkipReason);
    return null;
  }
}
test.after(async () => {
  if (browser) { try { await browser.close(); } catch (e) {} browser = null; }
  if (server) { await new Promise((resolve) => server.close(resolve)); server = null; base = ''; }
});

async function openPage(browser, baseUrl, opts) {
  opts = opts || {};
  const context = await browser.newContext({
    viewport: opts.viewport || { width: 1440, height: 900 },
    locale: 'zh-CN'
  });
  if (opts.theme) {
    await context.addInitScript((theme) => { try { localStorage.setItem('theme', theme); } catch (e) {} }, opts.theme);
  }
  if (opts.playerName) {
    await context.addInitScript((name) => { try { localStorage.setItem('playerName', name); } catch (e) {} }, opts.playerName);
  }
  const { counts, handler } = makeRouter(baseUrl, opts);
  await context.route('**/*', handler);
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const dialogs = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(String((err && err.message) || err)));
  page.on('dialog', async (d) => { dialogs.push(d.message()); try { await d.dismiss(); } catch (e) {} });
  await page.goto(baseUrl + '/games/ranking.html', { waitUntil: 'load' });
  return { context, page, counts, consoleErrors, pageErrors, dialogs };
}

async function waitLocalState(page, expected) {
  const allowed = expected || ['ready', 'empty', 'error'];
  await page.waitForFunction(
    (states) => {
      const p = document.getElementById('panel-local');
      return !!(p && states.includes(p.getAttribute('data-state')));
    },
    allowed,
    { timeout: 15000 }
  );
}
async function waitOnlineState(page, expected) {
  await page.waitForFunction(
    (states) => {
      const p = document.getElementById('panel-online');
      return !!(p && states.includes(p.getAttribute('data-state')));
    },
    expected,
    { timeout: 15000 }
  );
}
async function shot(page, name) {
  if (!SHOT_DIR) return;
  try { await page.waitForTimeout(450); } catch (e) {}
  await page.screenshot({ path: path.join(SHOT_DIR, name), fullPage: true, animations: 'disabled' });
}
function compact(s) { return String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); }
async function rankingOwnText(page) {
  return page.evaluate(() => {
    const parts = [document.querySelector('.mm-page-hero'), document.querySelector('.mm-rank-panel')]
      .filter(Boolean).map((el) => el.innerText || '');
    return parts.join('\n');
  });
}
function assertOwnTextClean(text) {
  assert.doesNotMatch(text, /飞机棋|捕鱼/, '页面自身 UI 不得出现旧名飞机棋/捕鱼');
  assert.doesNotMatch(text, /9\s*款/, '页面自身 UI 不得写死“9 款”');
  const scrubbed = stripNewNames(text);
  for (const old of ['象棋', '打字', '井字棋']) {
    assert.ok(!scrubbed.includes(old), '页面自身 UI 旧名残留：' + old);
  }
}

// ===== 浏览器回归 1：本地成绩默认 tab =====
test('浏览器：本地成绩默认 tab、9 款/分类筛选、有成绩卡片 + 空榜紧凑区、单游戏前 20/空榜邀请、VIP/XSS/异常记录', { timeout: 60000 }, async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  const env = await openPage(b, baseUrl, { playerName: '蛇玩家01' });
  const { page, counts, consoleErrors, pageErrors, dialogs, context } = env;
  try {
    await waitLocalState(page);

    // 默认 tab：本地选中、联机隐藏；本地请求只发 Firestore，未发联机接口。
    assert.equal(await page.getAttribute('#tab-local', 'aria-selected'), 'true');
    assert.equal(await page.getAttribute('#tab-online', 'aria-selected'), 'false');
    assert.equal(await page.locator('#panel-local').isVisible(), true);
    assert.equal(await page.locator('#panel-online').isHidden(), true);
    assert.equal(counts.online.length, 0, '默认本地 tab 不得请求联机 leaderboard');
    assert.equal(counts.scores, 1);
    assert.equal(await page.locator('#adminBtn').isHidden(), true, '普通访客不显示管理入口');
    assert.deepEqual(await page.locator('#localRetry').isHidden(), true);

    // 9 款：下拉 1 个总览 + 9 个本地榜游戏；默认全部时游戏列表 9 个 chips；分类 = 全部 + 注册表 3 分类。
    assert.equal(await page.locator('#gameSel option').count(), 10);
    assert.equal(await page.locator('#gameSel option:not([value="all"])').count(), 9);
    const selectLabels = await page.$$eval('#gameSel option', (els) => els.map((e) => e.textContent));
    assert.deepEqual(selectLabels, ['全部游戏 · 总览', ...LOCAL_GAMES.map((g) => g.name)]);
    assert.equal(await page.locator('#localGameList [data-local-game]').count(), 9);
    const cats = await page.$$eval('#localCatFilters [data-cat-filter]', (els) => els.map((e) => ({ id: e.dataset.catFilter, text: e.textContent, pressed: e.getAttribute('aria-pressed') })));
    assert.deepEqual(cats.map((c) => c.id), ['all', 'board', 'party', 'casual']);
    assert.ok(cats[0].text.includes('全部') && cats[0].text.includes('9'));
    assert.ok(cats[1].text.includes('棋类对弈') && cats[1].text.includes('4'));
    assert.ok(cats[2].text.includes('桌面聚会') && cats[2].text.includes('0'));
    assert.ok(cats[3].text.includes('休闲单机') && cats[3].text.includes('5'));
    assert.equal(cats[0].pressed, 'true');

    // 默认总览：只有有成绩的 4 款渲染卡片，每款前 3 条；其余 5 款在紧凑空榜区。
    const cardIds = await page.$$eval('#list [data-local-overview-game]', (els) => els.map((e) => e.dataset.localOverviewGame));
    assert.deepEqual(cardIds, ['chess', 'snake', 'typing', 'guess'], '有成绩的游戏才渲染总览卡片');
    for (const id of cardIds) {
      assert.equal(await page.locator('[data-local-overview-game="' + id + '"] .rank-mini').count(), 3, id + ' 总览应只展示前 3 条');
    }
    assert.equal(await page.locator('[data-empty-game]').count(), 5);
    assert.deepEqual((await page.$$eval('[data-empty-game]', (els) => els.map((e) => e.dataset.emptyGame))).sort(), ['2048', 'fish', 'go', 'gomoku', 'tictactoe']);
    assert.equal(await page.locator('[data-local-overview-game="2048"]').count(), 0, '空榜游戏不得铺大卡片');
    const emptyBox = await page.locator('.rank-empty-compact').innerText();
    assert.ok(emptyBox.includes('暂无成绩，去玩一局'));
    for (const name of ['围棋', '五子棋', '井字棋（消失版）', '2048', '大鱼吃小鱼']) assert.ok(emptyBox.includes(name), '紧凑区应列空榜游戏：' + name);
    const overviewMsg = compact(await page.locator('#msg').textContent());
    assert.ok(overviewMsg.includes('目前有 4 个游戏有人上榜'), '总览状态：' + overviewMsg);
    assert.equal(await page.getAttribute('#panel-local', 'data-state'), 'ready');

    // VIP 呼吸灯：蛇玩家25 在 vips 名单 → 总览标 is-vip + 皇冠；站点默认名毛毛也在名单。
    const snakeTop = await page.locator('[data-local-overview-game="snake"] .rank-mini').first().innerText();
    assert.ok(snakeTop.includes('蛇玩家25'), 'snake 第一名应为 蛇玩家25');
    assert.equal(await page.locator('[data-local-overview-game="snake"] .rank-mini.is-vip').count(), 1);
    assert.ok(await page.locator('[data-local-overview-game="snake"] .rank-mini.is-vip img').count() >= 1, 'VIP 行应有皇冠图标');

    // XSS：昵称已转义为文本，不生成 img/不执行 onerror。
    assert.equal(await page.evaluate(() => window.__xss), undefined, 'XSS 不得执行');
    assert.equal(await page.locator('#list img[src="x"]').count(), 0, '昵称不得被当作 HTML 解析');
    const chessMiniNames = await page.$$eval('[data-local-overview-game="chess"] .rank-mini .name', (els) => els.map((e) => e.textContent));
    assert.ok(chessMiniNames.includes('<img src=x onerror=window.__xss=1>'), 'XSS 昵称应以原文显示');

    // 旧异常只隐藏并记录（不动云端/不混入榜单）：fixture 预期计数。
    const diag = await page.evaluate(() => window.MMRankDiagnostics.local);
    assert.equal(diag.docs, 42);
    assert.equal(diag.accepted, 34);
    assert.equal(diag.duplicates, 1);
    assert.equal(diag.invalidDocId, 1);
    assert.equal(diag.unknownGame, 1);
    assert.equal(diag.emptyName, 1);
    assert.equal(diag.nonFiniteScore, 1);
    assert.equal(diag.zeroOrNegative, 1);
    assert.equal(diag.outOfRange, 2);
    assert.equal(diag.rejected, 0);
    const allVisibleText = await page.locator('#list').innerText();
    for (const hiddenName of ['零分玩家', '超限玩家', '超限2048', '坏分数', '象棋玩家', '坏文档']) {
      assert.ok(!allVisibleText.includes(hiddenName), '异常记录不得显示：' + hiddenName);
    }
    // 缺 name 字段的 55 分记录回退 docId 名字，参与 typing 排序（90,60,55）。
    const typingNames = await page.$$eval('[data-local-overview-game="typing"] .rank-mini .name', (els) => els.map((e) => e.textContent));
    assert.deepEqual(typingNames, ['打B', '打A', '无名氏']);

    // 页面自身文案旧名清理。
    assertOwnTextClean(await rankingOwnText(page));

    // 分类筛选：棋类对弈（1 卡 + 3 空 + 4 个游戏 chips）
    await page.click('[data-cat-filter="board"]');
    assert.deepEqual(await page.$$eval('#list [data-local-overview-game]', (els) => els.map((e) => e.dataset.localOverviewGame)), ['chess']);
    assert.deepEqual((await page.$$eval('[data-empty-game]', (els) => els.map((e) => e.dataset.emptyGame))).sort(), ['go', 'gomoku', 'tictactoe']);
    assert.equal(await page.locator('#localGameList [data-local-game]').count(), 4);
    assert.ok(compact(await page.locator('#msg').textContent()).includes('棋类对弈：有 1 个游戏有人上榜'));
    assert.equal(await page.inputValue('#gameSel'), 'all');

    // 分类筛选：桌面聚会（无本地榜游戏 → 紧凑说明 + 该分类可玩游戏入口来自注册表；不出现旧名飞机棋）
    await page.click('[data-cat-filter="party"]');
    assert.equal(await page.locator('#list [data-local-overview-game]').count(), 0);
    assert.equal(await page.locator('#localGameList [data-local-game]').count(), 0);
    const partyText = await page.locator('#list').innerText();
    assert.ok(partyText.includes('这个分类暂无本地成绩榜'));
    assert.ok(partyText.includes('飞行棋') && partyText.includes('大富翁'), '桌面聚会应给注册表里的可玩游戏入口');
    assert.ok(!partyText.includes('飞机棋'), '不得出现旧名飞机棋');
    assert.ok(compact(await page.locator('#msg').textContent()).includes('暂无本地成绩榜游戏'));
    assert.equal(await page.locator('[data-category-empty="party"]').count(), 1);

    // 分类筛选：休闲单机（3 卡 + 1 空 + 5 chips）
    await page.click('[data-cat-filter="casual"]');
    assert.deepEqual((await page.$$eval('#list [data-local-overview-game]', (els) => els.map((e) => e.dataset.localOverviewGame))).sort(), ['guess', 'snake', 'typing']);
    assert.deepEqual((await page.$$eval('[data-empty-game]', (els) => els.map((e) => e.dataset.emptyGame))).sort(), ['2048', 'fish']);
    assert.equal(await page.locator('#localGameList [data-local-game]').count(), 5);

    // 回到全部
    await page.click('[data-cat-filter="all"]');
    assert.equal(await page.locator('#list [data-local-overview-game]').count(), 4);
    assert.equal(await page.locator('[data-empty-game]').count(), 5);

    // 单游戏：国际象棋（3 条；VIP 毛毛 owner 行 + 呼吸灯扫光；XSS 仍是文本）
    await page.selectOption('#gameSel', 'chess');
    assert.equal(await page.locator('#list .rank-card').count(), 3);
    assert.equal(await page.locator('#list .rank-card.owner').count(), 1);
    assert.equal(compact(await page.locator('#list .rank-card.owner .name').textContent()), '毛毛');
    assert.ok(await page.locator('#list .rank-card.owner img').count() >= 1, 'owner 行应有皇冠图标');
    const ownerAnim = await page.evaluate(() => getComputedStyle(document.querySelector('#list .rank-card.owner'), '::after').animationName);
    assert.match(ownerAnim, /mmShine/, 'VIP 呼吸灯动画应保留');
    assert.deepEqual(await page.$$eval('#list .rank-card .name', (els) => els.map((e) => e.textContent)), ['毛毛', '<img src=x onerror=window.__xss=1>', '棋手B']);
    assert.equal(await page.locator('#list img[src="x"]').count(), 0);
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.ok((await page.locator('.rank-single-title').textContent()).includes('棋类对弈 · 国际象棋'));
    assert.equal(await page.locator('[data-rank-back]').isVisible(), true);
    const chessMsg = compact(await page.locator('#msg').textContent());
    assert.ok(chessMsg.includes('国际象棋 · 共 3 条有效成绩，展示前 3 名'), '单游戏状态：' + chessMsg);
    await shot(page, 'single-chess-1440.png');

    // 单游戏前 20：贪吃蛇 25 条 → 20 行；21-25 名不展示；自己的成绩（第 25 名）提示保留。
    await page.selectOption('#gameSel', 'snake');
    assert.equal(await page.locator('#list .rank-card').count(), 20);
    const snakeNames = await page.$$eval('#list .rank-card .name', (els) => els.map((e) => e.textContent));
    assert.equal(snakeNames[0], '蛇玩家25');
    assert.equal(snakeNames[19], '蛇玩家06');
    assert.ok(!snakeNames.includes('蛇玩家05'), '第 21 名及以后不展示在榜单');
    const snakeMsg = compact(await page.locator('#msg').textContent());
    assert.ok(snakeMsg.includes('共 25 条有效成绩，展示前 20 名'), '单游戏前 20 状态：' + snakeMsg);
    assert.ok(snakeMsg.includes('你的成绩：蛇玩家01 · 第 25 名 · 1 分（前 20 名才展示在榜单上）'), '自己的成绩提示：' + snakeMsg);

    // min 规则：猜数字 3,4,5 升序。
    await page.selectOption('#gameSel', 'guess');
    assert.deepEqual(await page.$$eval('#list .rank-card .name', (els) => els.map((e) => e.textContent)), ['猜B', '猜C', '猜A']);
    assert.deepEqual(await page.$$eval('#list .rank-card .score', (els) => els.map((e) => e.textContent)), ['3 次', '4 次', '5 次']);

    // 空榜单游戏：邀请语 + 去玩链接。
    await page.selectOption('#gameSel', '2048');
    assert.equal(await page.locator('#list .rank-card').count(), 0);
    assert.ok(compact(await page.locator('#msg').textContent()).includes('还没人上榜，来玩一局，把名字挂这儿'));
    const play2048 = page.locator('#list a.rank-play-btn');
    assert.equal(await play2048.getAttribute('href'), '2048.html');
    assert.equal(compact(await play2048.textContent()), '去玩 2048 →');
    assert.equal(await page.inputValue('#gameSel'), '2048');
    assert.equal(await page.locator('#localGameList [data-local-game="2048"]').getAttribute('aria-pressed'), 'true');

    // 返回总览（保持当前分类 = 休闲单机），再点分类“全部”，点游戏列表 chip 进入单游戏（围棋，空榜 + go/index.html 链接）。
    await page.click('[data-rank-back]');
    assert.equal(await page.locator('#localGameList [data-local-game]').count(), 5, '返回后回到当前分类总览');
    assert.deepEqual((await page.$$eval('#list [data-local-overview-game]', (els) => els.map((e) => e.dataset.localOverviewGame))).sort(), ['guess', 'snake', 'typing']);
    await page.click('[data-cat-filter="all"]');
    await page.click('#localGameList [data-local-game="go"]');
    assert.equal(await page.locator('#list .rank-card').count(), 0);
    assert.ok(compact(await page.locator('#msg').textContent()).includes('还没人上榜'));
    assert.equal(await page.locator('#list a.rank-play-btn').getAttribute('href'), 'go/index.html');
    assert.equal(compact(await page.locator('#list a.rank-play-btn').textContent()), '去玩 围棋 →');
    assert.equal(await page.locator('#localGameList [data-local-game="go"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.inputValue('#gameSel'), 'go');
    assert.ok(compact((await page.locator('.rank-single-title').textContent())).includes('棋类对弈 · 围棋'));

    // 浏览器控制台/页面错误/弹窗。
    assert.deepEqual(consoleErrors, [], '不应有 console error');
    assert.deepEqual(pageErrors, [], '不应有 pageerror');
    assert.deepEqual(dialogs, []);
  } finally {
    await context.close();
  }
});

// ===== 浏览器回归 2：本地错误态 + 重试 =====
test('浏览器：本地成绩加载失败显示统一错误态，可重试成功', { timeout: 45000 }, async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  const env = await openPage(b, baseUrl, {
    scores: (idx) => idx === 0 ? { status: 500, body: { error: 'fixture failure' } } : { status: 200, body: { documents: buildLocalDocs() } }
  });
  const { page, counts, consoleErrors, pageErrors, context } = env;
  try {
    await waitLocalState(page, ['error']);
    assert.equal(await page.getAttribute('#panel-local', 'data-state'), 'error');
    assert.equal(await page.locator('#localRetry').isVisible(), true, '错误态应显示重试按钮');
    assert.ok(compact(await page.locator('#msg').textContent()).includes('成绩暂时没加载出来，稍后再试一次。'));
    assert.equal(await page.locator('#list .rank-overview-card').count(), 0);
    assert.equal(counts.scores, 1);
    await page.click('#localRetry');
    await waitLocalState(page, ['ready']);
    assert.equal(await page.getAttribute('#panel-local', 'data-state'), 'ready');
    assert.equal(await page.locator('#localRetry').isHidden(), true);
    assert.equal(await page.locator('#list [data-local-overview-game]').count(), 4);
    assert.equal(counts.scores, 2);
    assert.deepEqual(consoleErrors, []);
    assert.deepEqual(pageErrors, []);
  } finally {
    await context.close();
  }
});

// ===== 浏览器回归 3：VIP / 站长管理入口显隐（mock MMOwner） =====
test('浏览器：VIP 呼吸灯、站长“管理”入口显隐与站长昵称高亮（mock MMOwner）', { timeout: 45000 }, async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  const ownerDocs = buildLocalDocs().concat([fsDoc('chess', '站长小号', 9, { ts: 1700000099999 })]);
  const env = await openPage(b, baseUrl, { ownerStub: true, playerName: '站长小号', localDocs: ownerDocs });
  const { page, consoleErrors, pageErrors, context } = env;
  try {
    await waitLocalState(page);
    // 普通访客（owner=false）看不到管理入口。
    assert.equal(await page.locator('#adminBtn').isHidden(), true);
    // 真实站长身份确认 → 显示管理入口。
    await page.evaluate(() => window.__setOwner(true));
    assert.equal(await page.locator('#adminBtn').isVisible(), true);
    // 站长当前昵称“站长小号”加入本机呼吸灯（刷新名单后重新写入）→ 国际象棋里 毛毛 + 站长小号 都是 owner 高亮。
    await page.click('#localRefresh');
    await page.selectOption('#gameSel', 'chess');
    // 刷新会同步清空 state.local、异步拉取并在过渡结束后才置 ready；慢机下旧的 ready 会立刻让原断言读到 0 张卡。
    // 改为等新数据真正渲染出国际象棋的 4 张卡（刷新后应新增“站长小号”），断言内容不变。
    await page.waitForFunction(() => document.querySelectorAll('#list .rank-card').length === 4, null, { timeout: 15000 });
    await waitLocalState(page, ['ready']);
    assert.equal(await page.locator('#list .rank-card').count(), 4);
    assert.equal(await page.locator('#list .rank-card.owner').count(), 2);
    const ownerNames = await page.$$eval('#list .rank-card.owner .name', (els) => els.map((e) => e.textContent));
    assert.ok(ownerNames.includes('毛毛') && ownerNames.includes('站长小号'), 'VIP 与站长昵称都应高亮：' + ownerNames.join(','));
    const nonOwner = await page.$$eval('#list .rank-card:not(.owner) .name', (els) => els.map((e) => e.textContent));
    assert.ok(!nonOwner.includes('毛毛') && !nonOwner.includes('站长小号'));
    // 切到联机 tab，管理入口仍可见（管理按钮在两个 tab 之外，不受面板显隐影响）。
    await page.click('#tab-online');
    await waitOnlineState(page, ['ready']);
    assert.equal(await page.locator('#adminBtn').isVisible(), true);
    await page.click('#tab-local');
    assert.equal(await page.locator('#panel-local').isVisible(), true);
    // 站长身份失效 → 管理入口重新隐藏。
    await page.evaluate(() => window.__setOwner(false));
    assert.equal(await page.locator('#adminBtn').isHidden(), true);
    // 普通访客没有管理入口；仍保留 VIP 名单高亮。
    assert.deepEqual(consoleErrors, []);
    assert.deepEqual(pageErrors, []);
  } finally {
    await context.close();
  }
});

// ===== 浏览器回归 4：联机胜场 tab =====
test('浏览器：联机胜场 tab（registry 4 款、懒加载不碰本地/不合并、空/错/重试/刷新、前 50 降序、XSS、键盘）', { timeout: 60000 }, async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  const env = await openPage(b, baseUrl, {});
  const { page, counts, consoleErrors, pageErrors, dialogs, context } = env;
  try {
    await waitLocalState(page);
    assert.equal(counts.online.length, 0, '未切到联机 tab 前不得请求联机接口');
    const firestoreScoresBefore = counts.scores;
    const firestoreVipsBefore = counts.vips;

    // 键盘：聚焦“本地成绩”，ArrowRight 切到“联机胜场”并触发首次加载；焦点跟随。
    await page.focus('#tab-local');
    await page.keyboard.press('ArrowRight');
    await waitOnlineState(page, ['ready']);
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'tab-online');
    assert.equal(await page.getAttribute('#tab-online', 'aria-selected'), 'true');
    assert.equal(await page.getAttribute('#tab-local', 'aria-selected'), 'false');
    assert.equal(await page.locator('#panel-online').isVisible(), true);
    assert.equal(await page.locator('#panel-local').isHidden(), true);

    // 4 款 chips，名称/顺序来自注册表。
    const tabs = await page.$$eval('#onlineGameTabs [data-online-game]', (els) => els.map((e) => ({ id: e.dataset.onlineGame, label: e.textContent, pressed: e.getAttribute('aria-pressed') })));
    assert.deepEqual(tabs.map((x) => x.id), ['chess', 'gomoku', 'go', 'tictactoe']);
    assert.deepEqual(tabs.map((x) => x.label), ['国际象棋', '五子棋', '围棋', '井字棋（消失版）']);
    assert.equal(tabs[0].pressed, 'true');
    assert.ok(compact(await page.locator('#onlineRankNote').textContent()).includes('游客不上榜'));
    assert.ok(compact(await page.locator('#onlineRankNote').textContent()).includes('最多显示 50 名'));

    // 国际象棋：55+2 条有效进 50；XSS/长名/异常条目都在 fixture 里。
    assert.equal(await page.locator('#onlineRankList .online-rank-row').count(), 50);
    const wins = await page.$$eval('#onlineRankList .online-rank-wins', (els) => els.map((e) => parseInt(e.textContent, 10)));
    assert.equal(wins.length, 50);
    for (let i = 1; i < wins.length; i++) assert.ok(wins[i - 1] >= wins[i], '胜场必须降序：' + wins[i - 1] + ' < ' + wins[i]);
    assert.equal(wins[0], 100);
    assert.equal(wins[1], 90);
    assert.equal(wins[49], 8, '第 50 名应为 联机玩家08（8 胜）');
    assert.equal(await page.locator('#onlineRankList .online-rank-wins').first().textContent(), '100 胜');
    const onlineMsg = compact(await page.locator('#onlineRankMsg').textContent());
    assert.ok(onlineMsg.includes('共 50 位账号上榜（国际象棋，按胜场从高到低，最多 50 名）。'), '联机状态：' + onlineMsg);
    assert.equal(await page.getAttribute('#panel-online', 'data-state'), 'ready');
    assert.equal(await page.getAttribute('#onlineRankList', 'aria-busy'), 'false');
    // 游客/空名/非正胜场/非数字不出现在榜单。
    const allOnlineNames = await page.$$eval('#onlineRankList .online-rank-name', (els) => els.map((e) => e.textContent));
    assert.ok(!allOnlineNames.includes(''), '空名不得上榜');
    assert.ok(!allOnlineNames.includes('零胜'));
    assert.ok(!allOnlineNames.includes('坏胜场'));
    // XSS：纯文本写入，不生成 img 元素、不弹 alert。
    assert.equal(await page.locator('#onlineRankList img').count(), 0, '联机昵称不得被当作 HTML 解析');
    assert.ok(allOnlineNames.includes('<img src=x onerror=alert(1)>'), 'XSS 昵称应以原文显示');
    assert.deepEqual(dialogs, [], 'XSS 不得执行 alert');
    // 只公开字段：列表里不出现 uid/邮箱/房间码等字段文本。
    const onlineDiag = await page.evaluate(() => window.MMRankDiagnostics.online);
    assert.equal(onlineDiag.game, 'chess');
    assert.equal(onlineDiag.rawEntries, 60);
    assert.equal(onlineDiag.validEntries, 57);
    assert.equal(onlineDiag.rendered, 50);
    assert.equal(onlineDiag.droppedEmptyName, 1);
    assert.equal(onlineDiag.droppedInvalidWins, 1);
    assert.equal(onlineDiag.droppedNonPositiveWins, 1);

    // 联机不加载/合并本地数据：Firestore 请求数不变；本地榜未混入联机列表。
    assert.equal(counts.scores, firestoreScoresBefore, '切联机 tab 不得再读 Firestore scores');
    assert.equal(counts.vips, firestoreVipsBefore, '切联机 tab 不得再读 Firestore vips');
    assert.deepEqual(counts.online.map((x) => x.game), ['chess'], '只请求当前联机游戏');
    assert.ok(!allOnlineNames.some((n) => n.startsWith('蛇玩家') || n === '毛毛'), '联机榜不得混入本地榜昵称');

    // 五子棋：空榜 → 邀请语 + 去玩链接；榜单为空。
    await page.click('[data-online-game="gomoku"]');
    await waitOnlineState(page, ['empty']);
    assert.equal(await page.getAttribute('#panel-online', 'data-state'), 'empty');
    assert.ok(compact(await page.locator('#onlineRankMsg').textContent()).includes('五子棋还没有账号联机胜场上榜，赢下一场就会出现在这里。'));
    assert.equal(await page.locator('#onlineRankList .online-rank-row').count(), 0);
    assert.equal(await page.locator('#onlinePlayLink').isVisible(), true);
    assert.equal(await page.getAttribute('#onlinePlayLink', 'href'), 'gomoku.html');
    assert.equal(compact(await page.locator('#onlinePlayLink').textContent()), '去玩 五子棋 →');
    assert.equal(await page.locator('#onlineRankRetry').isHidden(), true);
    assert.equal(await page.getAttribute('#onlineGameTabs [data-online-game="gomoku"]', 'aria-pressed'), 'true');
    assert.equal(await page.getAttribute('#onlineGameTabs [data-online-game="chess"]', 'aria-pressed'), 'false');

    // 围棋：第一次 500 → 错误态 + 重试按钮；重试成功 2 条；刷新再请求一次。
    await page.click('[data-online-game="go"]');
    await waitOnlineState(page, ['error']);
    assert.equal(await page.getAttribute('#panel-online', 'data-state'), 'error');
    assert.equal(await page.locator('#onlineRankRetry').isVisible(), true);
    assert.ok(compact(await page.locator('#onlineRankMsg').textContent()).includes('联机榜暂时没加载出来，服务器可能正在唤醒或网络不稳，请稍后点“重试”。'));
    assert.equal(await page.locator('#onlineRankList .online-rank-row').count(), 0);
    assert.equal(await page.locator('#onlinePlayLink').isHidden(), true);
    assert.equal(counts.onlineByGame.go, 1);
    await page.click('#onlineRankRetry');
    await waitOnlineState(page, ['ready']);
    assert.equal(await page.getAttribute('#panel-online', 'data-state'), 'ready');
    assert.equal(await page.locator('#onlineRankRetry').isHidden(), true);
    assert.equal(counts.onlineByGame.go, 2);
    assert.equal(await page.locator('#onlineRankList .online-rank-row').count(), 2);
    assert.deepEqual(await page.$$eval('#onlineRankList .online-rank-wins', (els) => els.map((e) => e.textContent)), ['4 胜', '2 胜']);
    assert.deepEqual(await page.$$eval('#onlineRankList .online-rank-name', (els) => els.map((e) => e.textContent)), ['围棋账号', '围棋账号二']);
    const beforeRefresh = counts.onlineByGame.go;
    await page.click('#onlineRankRefresh');
    await waitOnlineState(page, ['ready']);
    assert.equal(counts.onlineByGame.go, beforeRefresh + 1, '刷新按钮应重新请求当前联机游戏');
    assert.equal(await page.locator('#onlineRankList .online-rank-row').count(), 2);

    // 井字棋（消失版）：更新时间格式化 + 缺失时间文案 + 单位“胜”。
    await page.click('[data-online-game="tictactoe"]');
    await waitOnlineState(page, ['ready']);
    const tttRows = await page.$$eval('#onlineRankList .online-rank-row', (els) => els.map((e) => ({
      name: e.querySelector('.online-rank-name').textContent,
      time: e.querySelector('.online-rank-time').textContent,
      wins: e.querySelector('.online-rank-wins').textContent
    })));
    assert.deepEqual(tttRows.map((r) => r.name), ['井字账号', '无时间账号']);
    assert.deepEqual(tttRows.map((r) => r.wins), ['7 胜', '3 胜']);
    assert.match(tttRows[0].time, /^更新 2026-01-02 \d{2}:\d{2}$/);
    assert.equal(tttRows[1].time, '更新时间未记录');
    assert.ok(compact(await page.locator('#onlineRankMsg').textContent()).includes('井字棋（消失版）'));
    // 联机昵称（含中文/长名）与“井字棋（消失版）”展示无旧名。
    assertOwnTextClean(await rankingOwnText(page));

    // 键盘 ArrowLeft 从联机切回本地（面板显隐/aria 同步）。
    await page.focus('#tab-online');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'tab-local');
    assert.equal(await page.getAttribute('#tab-local', 'aria-selected'), 'true');
    assert.equal(await page.locator('#panel-local').isVisible(), true);
    assert.equal(await page.locator('#panel-online').isHidden(), true);

    assert.deepEqual(consoleErrors, [], '不应有 console error');
    assert.deepEqual(pageErrors, [], '不应有 pageerror');
    assert.deepEqual(dialogs, []);
  } finally {
    await context.close();
  }
});

// ===== 浏览器回归 5：390/1440 亮暗、无横向溢出、无 console error + 截图 =====
test('浏览器：390/1440 亮暗主题无横向溢出、无 console error，并输出证据截图', { timeout: 120000 }, async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  const combos = [
    { width: 390, height: 844, theme: 'light' },
    { width: 390, height: 844, theme: 'dark' },
    { width: 1440, height: 900, theme: 'light' },
    { width: 1440, height: 900, theme: 'dark' }
  ];
  for (const c of combos) {
    const env = await openPage(b, baseUrl, { viewport: { width: c.width, height: c.height }, theme: c.theme, playerName: '蛇玩家01' });
    const { page, consoleErrors, pageErrors, context } = env;
    try {
      await waitLocalState(page);
      await page.waitForTimeout(350);
      assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), c.theme, c.theme + ' 主题应生效');
      assert.equal(await page.evaluate(() => document.body.classList.contains('dark-mode')), c.theme === 'dark', c.theme + ' body.dark-mode 应同步');
      const over1 = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, win: window.innerWidth
      }));
      assert.ok(over1.doc <= over1.win + 1, c.width + '/' + c.theme + ' 本地总览横向溢出：' + JSON.stringify(over1));
      assert.ok(over1.body <= over1.win + 1, c.width + '/' + c.theme + ' body 横向溢出：' + JSON.stringify(over1));
      await shot(page, 'local-' + c.width + '-' + c.theme + '.png');

      // 联机 tab 同样检查（含长昵称/长游戏名）。
      await page.click('#tab-online');
      await waitOnlineState(page, ['ready']);
      await page.waitForTimeout(350);
      const over2 = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, win: window.innerWidth
      }));
      assert.ok(over2.doc <= over2.win + 1, c.width + '/' + c.theme + ' 联机 tab 横向溢出：' + JSON.stringify(over2));
      assert.ok(over2.body <= over2.win + 1, c.width + '/' + c.theme + ' 联机 body 横向溢出：' + JSON.stringify(over2));
      assert.equal(await page.locator('#onlineRankList .online-rank-row').count(), 50);
      await shot(page, 'online-' + c.width + '-' + c.theme + '.png');

      // 键盘焦点可见（:focus-visible 命中且 outline 不是 none）：
      // 先聚焦联机 chip，再用 Tab 走一格（键盘操作才会触发 :focus-visible）。
      await page.focus('#onlineGameTabs [data-online-game="chess"]');
      await page.keyboard.press('Tab');
      const focus = await page.evaluate(() => {
        const el = document.activeElement;
        const cs = getComputedStyle(el);
        return { id: el && el.getAttribute('data-online-game'), outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth };
      });
      assert.equal(focus.id, 'gomoku');
      assert.notEqual(focus.outlineStyle, 'none', '键盘聚焦的联机 chip 应有可见焦点环');
      await page.keyboard.press('Tab');
      const focus2 = await page.evaluate(() => {
        const el = document.activeElement;
        const cs = getComputedStyle(el);
        return { tag: el && el.tagName, outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth };
      });
      assert.notEqual(focus2.outlineStyle, 'none', 'Tab 到下一控件应有可见焦点环');

      assert.deepEqual(consoleErrors, [], c.width + '/' + c.theme + ' 不应有 console error');
      assert.deepEqual(pageErrors, [], c.width + '/' + c.theme + ' 不应有 pageerror');
    } finally {
      await context.close();
    }
  }
});
