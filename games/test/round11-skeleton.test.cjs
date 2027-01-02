// 运行（Linux/Debian 环境）：node --test --test-isolation=none games/test/round11-skeleton.test.cjs
/* ============================================================================
   文件：games/test/round11-skeleton.test.cjs —— 第十一轮骨架屏回归（共享骨架 + 各页数据区 + 内联 critical + 转场）
   【覆盖】静态：site-skeleton.css/js API、ranking/index/games/blog 内联 critical 与首屏骨架 DOM、online-client 联机骨架、
     admin/allplayers 列表骨架、mm-transitions 加载遮罩与进度条；浏览器：ranking 本地/联机慢网骨架→内容/空/错/重试、
     online-client 弹窗加载与房间等待骨架、blog 骨架→卡片/错误+重试、index/games 外链 CSS/脚本延迟时内联骨架先出、
     mm-transitions 慢速跳转加载遮罩与进度条、快速加载不闪、390/1440 无横向溢出、无 console/pageerror。
   【运行方式】仓库根：node --test --test-isolation=none games/test/round11-skeleton.test.cjs
     用 /root/pwtest/node_modules/playwright-core 的 Firefox，自起静态服务（ROUND11_PORT，默认 3193）；
     可选 ROUND11_EVIDENCE_DIR 输出截图。找不到 playwright-core 时浏览器用例自动 skip。
   【修改注意】fixture 只用于本地展示层验证，不读写线上数据；mock 只拦截 Firestore REST 与联机 API。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const RANK = read('games/ranking.html');
const INDEX = read('index.html');
const GAMES = read('games.html');
const BLOG = read('blog/index.html');
const ONLINE = read('js/online-client.js');
const SKEL_CSS = read('site-skeleton.css');
const SKEL_JS = read('js/site-skeleton.js');
const TRANS = read('js/mm-transitions.js');
const ADMIN = read('games/admin.html');
const ALLP = read('games/allplayers.html');

const PORT = Number(process.env.ROUND11_PORT || 3193);
const EVIDENCE_DIR = process.env.ROUND11_EVIDENCE_DIR || '';
const SHOT_DIR = EVIDENCE_DIR ? path.join(EVIDENCE_DIR, 'screens') : '';
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

// ---------- 静态断言（无浏览器始终执行） ----------
test('静态：共享骨架组件（CSS 形状/主题/减弱动效 + JS API/延迟/超时/不叠加/aria）', () => {
  // CSS：骨架块/卡片/列表行/头像/按钮/棋盘/文字行、扫光与减弱动效、明暗主题、待揭晓隐藏。
  for (const cls of ['.mm-skel-line', '.mm-skel-card', '.mm-skel-row', '.mm-skel-avatar', '.mm-skel-btn', '.mm-skel-board', '.mm-skel-title', '.mm-skel--chips', '.mm-skel-error', '.mm-skel-retry']) {
    assert.ok(SKEL_CSS.includes(cls), 'site-skeleton.css 缺少 ' + cls);
  }
  assert.match(SKEL_CSS, /@keyframes mmSkelShimmer/);
  assert.match(SKEL_CSS, /prefers-reduced-motion:\s*reduce[\s\S]*animation:\s*none/);
  assert.match(SKEL_CSS, /body\.dark-mode \.mm-skel/);
  assert.match(SKEL_CSS, /\[data-mm-skel-pending\][^{]*\{[^}]*display:\s*none/);
  assert.match(SKEL_CSS, /pointer-events:\s*none/);

  // JS：暴露 API、默认 120ms 延迟与 9000ms 超时、aria-hidden/aria-busy、不叠加、不引第三方库/图片。
  assert.match(SKEL_JS, /window\.MMSkeleton\s*=/);
  for (const fn of ['show', 'hide', 'error', 'isActive']) assert.match(SKEL_JS, new RegExp('\\b' + fn + '\\s*:\\s*' + fn));
  assert.match(SKEL_JS, /DEFAULT_DELAY = 120/);
  assert.match(SKEL_JS, /DEFAULT_TIMEOUT = 9000/);
  assert.match(SKEL_JS, /aria-hidden/);
  assert.match(SKEL_JS, /aria-busy/);
  assert.match(SKEL_JS, /removeSkeleton\(container, st\)/, 'show 前先清旧骨架，避免叠加');
  assert.doesNotMatch(SKEL_JS, /innerHTML\s*=\s*[^;]*(message|opts)/, '错误文案不得拼 innerHTML');
  assert.doesNotMatch(SKEL_JS, /<img|https?:\/\//, '骨架组件不引图片/外链');
  assert.doesNotMatch(SKEL_JS, /createElement\("script"\)|import\s*\(/, '不引第三方库');
});

test('静态：ranking 内联 critical + 首屏静态骨架 + 本地/联机骨架调用（保留 12s/15s 超时语义）', () => {
  assert.ok(RANK.indexOf('区块：内联 critical CSS') > 0, 'ranking 缺内联 critical 注释');
  const criticalPos = RANK.indexOf('区块：内联 critical CSS');
  const firstCss = RANK.indexOf('<link rel="stylesheet"');
  assert.ok(criticalPos > 0 && criticalPos < firstCss, '内联 critical 必须在外链 CSS 之前');
  assert.match(RANK.slice(criticalPos, firstCss), /html\s*\{\s*background:\s*#15121c/, 'critical 含深色底色');
  assert.match(RANK, /<link rel="stylesheet" href="\/site-skeleton\.css\?v=1">/);
  assert.match(RANK, /<span class="mm-skel-line mm-skel-line--title"><\/span>/, '首屏静态骨架卡片');
  assert.match(RANK, /data-mm-skel-static aria-hidden="true"/);
  assert.ok(RANK.indexOf('<script src="/js/site-skeleton.js?v=1"></script>') > 0 && RANK.indexOf('<script src="/js/site-skeleton.js?v=1"></script>') < RANK.indexOf('内联脚本：games/ranking.html 排行榜'), '骨架脚本须在排行榜内联脚本之前');
  assert.match(RANK, /MMSkeleton\.show\(localList, \{[^}]*kind: state\.game !== "all"[^}]*delay: 120, timeout: false/);
  assert.match(RANK, /MMSkeleton\.show\(onlineList, \{ kind: "online", rows: 8, delay: 120, timeout: false \}/);
  assert.match(RANK, /MMSkeleton\.hide\(localList\)/);
  assert.match(RANK, /MMSkeleton\.hide\(onlineList\)/);
  assert.match(RANK, /ONLINE_TIMEOUT_MS = 15000/);
  assert.match(RANK, /PAGE_TIMEOUT_MS = 12000/);
  // 保留现有 provider/状态机与重试逻辑
  assert.match(RANK, /localRetry/);
  assert.match(RANK, /onlineRankRetry/);
  assert.match(RANK, /data-mm-skel-static/);
  assert.match(RANK, /setTimeout\(function \(\) \{[\s\S]*?data-mm-skel-static[\s\S]*?9000\)/, '9s 静态骨架兜底 watchdog');
});

test('静态：index / games / blog 内联 critical 与首屏骨架（置于外链 CSS 之前、静态正文不藏）', () => {
  for (const [name, html] of [['index.html', INDEX], ['games.html', GAMES], ['blog/index.html', BLOG]]) {
    const criticalPos = html.indexOf('区块：内联 critical CSS');
    const firstCss = html.indexOf('<link rel="stylesheet"');
    assert.ok(criticalPos > 0, name + ' 缺内联 critical');
    assert.ok(criticalPos < firstCss, name + ' 内联 critical 必须在外链 CSS 之前');
    assert.match(html.slice(criticalPos, firstCss), /html\s*\{\s*background:\s*#15121c/);
    assert.match(html, /<link rel="stylesheet" href="\/site-skeleton\.css\?v=1">/);
  }
  // index：首屏动态值用行内骨架 + 9s watchdog 转失败+刷新重试；静态 h1/正文不动。
  for (const id of ['runtime', 'visitor', 'last-time', 'quote']) {
    assert.match(INDEX, new RegExp('id="' + id + '"[^>]*>\\s*<span class="mm-skel-line mm-skel-inline" data-mm-skel-inline aria-hidden="true">'), id + ' 应有行内骨架');
  }
  assert.match(INDEX, /<h1 class="mm-hero-title" id="hero-title">/, '静态 h1 标题原样保留（不藏）');
  assert.match(INDEX, /setTimeout\(replaceSkeletons, 9000\)/);
  assert.match(INDEX, /刷新重试/);

  // games：仅筛选按钮动态重建，静态 13 卡不藏；骨架 120ms 防闪 + 9s watchdog 移除。
  assert.match(GAMES, /id="lobbyFiltersSkeleton"/);
  assert.match(GAMES, /\.mm-skel--static \{ animation: mmSkelReveal 0s linear 120ms both; \}/);
  assert.match(GAMES, /lobbyFiltersSkeleton\.hidden = true/);
  assert.equal((GAMES.match(/class="mm-card mm-game mm-game--large mm-lobby-card"/g) || []).length, 13, '仍保留 13 张静态游戏卡（无 JS 兜底）');
  assert.doesNotMatch(GAMES, /<section class="mm-games-cat"[^>]*hidden|<a class="mm-card mm-game[^>]*hidden/, '静态卡片/分类不得默认隐藏');
  assert.match(GAMES, /sk\.hidden = true[\s\S]*?\}, 9000\)/);

  // blog：静态骨架样式内联 + #blogSkeleton 保留 + aria-busy + retry 注入 + 9s 超时收尾（不改 dynamic.js/blog.js）。
  assert.match(BLOG, /\.blog-skeleton-card \{/);
  assert.match(BLOG, /@keyframes blogSkeleton/);
  assert.match(BLOG, /id="blogList" aria-busy="true"/);
  assert.match(BLOG, /id="blogSkeleton" class="blog-skeleton" aria-hidden="true"/);
  assert.match(BLOG, /mm-skel-retry/);
  assert.match(BLOG, /setTimeout\(function \(\) \{[\s\S]*?sk\.parentNode[\s\S]*?9000\)/);
  assert.match(BLOG, /data-load-error", "1"/);
  assert.doesNotMatch(BLOG, /id="blogSkeleton"[^>]*\shidden(?=[\s>])/, '骨架初始可见（120ms 揭晓），不一开始藏起');
});

test('静态：online-client 联机骨架（加载视图/房间等待/重连行）+ 不破坏现有 API 与幂等', () => {
  assert.match(ONLINE, /mm-online-skel-row/);
  assert.match(ONLINE, /function loadingSkeletonHtml\(\)/);
  assert.match(ONLINE, /function roomSkeletonHtml\(capacity\)/);
  assert.match(ONLINE, /loadingSkeletonHtml\(\) \+/, 'renderLoading 插入骨架行');
  assert.match(ONLINE, /if \(!Array\.isArray\(room\.seats\)\) \{[\s\S]*?roomSkeletonHtml\(capacity\)[\s\S]*?return;/, '房间座位表未到时先骨架');
  assert.match(ONLINE, /setNetContent\(st\.barEls\.net, text, kind\)/);
  assert.match(ONLINE, /setNetContent\(st\.lobbyRefs\.lobbyNet, d\.text, d\.kind\)/);
  assert.match(ONLINE, /aria-busy", loading \? "true" : "false"/);
  assert.match(ONLINE, /@media \(prefers-reduced-motion: reduce\)\{\.mm-online-skel-line/);
  // 原有接口/约束不因骨架改动而消失
  assert.match(ONLINE, /window\.MMOnline = \{/);
  assert.match(ONLINE, /function request\(/);
  assert.match(ONLINE, /function enqueue\(/);
  assert.match(ONLINE, /function renderLoading\(kind, title, hint, showCancel\)/);
  assert.match(ONLINE, /function renderLobby\(\)/);
  assert.doesNotMatch(ONLINE, /id="mm-online-skel/, '骨架不新增 id');
  // 房间真实座位渲染仍有 aria-busy=false 收尾
  assert.match(ONLINE, /refs\.seats\.setAttribute\("aria-busy", "false"\)/);
});

test('静态：admin / allplayers 列表骨架 + mm-transitions 站内跳转加载遮罩与进度条（原生 VT / 基础淡出统一流程）', () => {
  assert.match(ADMIN, /<link rel="stylesheet" href="\/site-skeleton\.css\?v=1">/);
  assert.match(ADMIN, /<script src="\/js\/site-skeleton\.js\?v=1"><\/script>/);
  assert.match(ADMIN, /MMSkeleton\.show\(list, \{ kind: "rows", rows: 6, delay: 120, timeout: 9000/);
  assert.match(ADMIN, /MMSkeleton\.show\(box, \{ kind: "rows", rows: 3, delay: 120, timeout: 9000/);
  assert.match(ADMIN, /MMSkeleton\.hide\(list\)/);
  assert.match(ADMIN, /MMSkeleton\.hide\(box\)/);
  assert.match(ALLP, /<link rel="stylesheet" href="\/site-skeleton\.css\?v=1">/);
  assert.match(ALLP, /<script src="\/js\/site-skeleton\.js\?v=1"><\/script>/);
  assert.match(ALLP, /id="tblSkeleton"/);
  assert.match(ALLP, /MMSkeleton\.show\(skel, \{ kind: "rows", rows: 6, delay: 120, timeout: 9000/);
  assert.match(ALLP, /MMSkeleton\.hide\(skel\)/);

  // 转场：延迟 120ms 的顶部进度条、pending 跨页接力、6s 兜底、load/pageshow 收起；原生 VT 与基础淡出统一显示加载遮罩；
  // 无固定延迟：显示遮罩后只请求一次 requestAnimationFrame 让出一帧绘制，下一帧立即导航。
  assert.match(TRANS, /NAV_PROGRESS_DELAY = 120/);
  assert.match(TRANS, /mm_nav_pending/);
  assert.match(TRANS, /mm-nav-progress/);
  assert.match(TRANS, /function showNavProgress\(\)/);
  assert.match(TRANS, /function hideNavProgress\(\)/);
  assert.match(TRANS, /rememberNav\(\);\s*\n\s*showNavProgress\(\);\s*\n\s*showPageLoader\(\);/, '点击统一先记 pending、显示进度条与加载遮罩');
  assert.match(TRANS, /e\.preventDefault\(\);\s*\n\s*leaving = true;[\s\S]*?rememberNav\(\);\s*\n\s*showNavProgress\(\);\s*\n\s*showPageLoader\(\);/);
  assert.match(TRANS, /if \(nativeViewTransitions\(\)\) \{\s*\n\s*try \{ root\.classList\.add\("mm-vt-preleave"\);[\s\S]*?\} else \{\s*\n\s*try \{ root\.classList\.add\("mm-leaving"\);/, '原生 VT 与基础淡出都加对应离场类');
  assert.doesNotMatch(TRANS, /LEAVE_MS/, '不再保留 LEAVE_MS 固定等待');
  assert.doesNotMatch(TRANS, /leaveTimer/, '不再用离场定时器延迟导航');
  assert.doesNotMatch(TRANS, /setTimeout\(function \(\) \{\s*\n\s*[^}]*location\.href\s*=\s*targetHref/, '导航不在 setTimeout 中延迟执行');
  assert.equal((TRANS.match(/requestAnimationFrame\(/g) || []).length, 1, '站内跳转只请求一次 requestAnimationFrame');
  assert.match(TRANS, /leaveRaf = window\.requestAnimationFrame\(function \(\) \{\s*\n\s*leaveRaf = 0;\s*\n\s*if \(!leaving\) return;\s*\n\s*location\.href = targetHref;\s*\n\s*\}\);/, '显示遮罩后经一次 rAF 在下一帧立即导航');
  assert.doesNotMatch(TRANS, /if \(nativeViewTransitions\(\)\) \{[\s\S]{0,140}?return;/, '原生 VT 路径不能绕过统一遮罩与一次 rAF 导航');
  assert.match(TRANS, /if \(consumePendingNav\(\) && document\.readyState !== "complete"\)/);
  assert.match(TRANS, /hidePageLoader\(\);\s*\n\s*hideNavProgress\(\);\s*\n\s*clearPendingNav\(\);\s*\n\s*originHref = location\.href;/, 'pageshow/清理时收起遮罩与进度条并清 pending');
  assert.match(TRANS, /if \(leaveRaf\) \{\s*\n\s*if \(window\.cancelAnimationFrame\) window\.cancelAnimationFrame\(leaveRaf\);/, 'clearLeaving 取消尚未执行的离场帧');
  assert.match(TRANS, /if \(reduced\(\)\) return;[\s\S]*?if \(navBarTimer\) return;/, '减弱动效不出进度条');
  assert.match(TRANS, /if \(reduced\(\)\) return;\s*\/\/ 减弱动效：不创建遮罩、不延迟导航，直接放行[\s\S]*?showPageLoader\(\);/, '减弱动效直接放行、不显示遮罩');
  assert.match(TRANS, /window\.addEventListener\("pageshow", clearLeaving\)/);
  assert.match(TRANS, /window\.addEventListener\("popstate", clearLeaving\)/);
  assert.match(TRANS, /if \(e\.key === "Escape" && \(leaving \|\| \(pageLoaderEl && !pageLoaderEl\.hidden\)\)\) \{\s*\n\s*clearLeaving\(\);\s*\n\s*clearPendingNav\(\);/, 'Esc 取消跳转并收起遮罩');
  assert.match(TRANS, /if \(leaving && location\.href === originHref\) \{\s*\n\s*clearLeaving\(\);\s*\n\s*clearPendingNav\(\);/, '1.8 秒兜底收起遮罩');
  assert.match(TRANS, /prefetchPageLoader\(\);/);
  assert.match(TRANS, /durations: \{ out: OUT_MS, in: IN_MS, leave: 0 \}/, 'durations.leave 保留字段，值为 0（无固定延迟）');
  // 加载遮罩：专用 GIF 地址、样式只注入一次、节点懒创建复用、无障碍属性、层叠与桌面/窄屏尺寸。
  assert.match(TRANS, /PAGE_LOADER_SRC = "\/assets\/gif\/page-loader\.gif\?v=2"/);
  assert.match(TRANS, /function showPageLoader\(\)/);
  assert.match(TRANS, /function hidePageLoader\(\)/);
  assert.match(TRANS, /function prefetchPageLoader\(\)/);
  assert.match(TRANS, /el\.id = "mm-page-loader"/);
  assert.match(TRANS, /setAttribute\("role", "status"\)/);
  assert.match(TRANS, /setAttribute\("aria-live", "polite"\)/);
  assert.match(TRANS, /setAttribute\("aria-label", "页面加载中"\)/);
  assert.match(TRANS, /img\.alt = ""/);
  assert.match(TRANS, /text\.textContent = "页面加载中"/);
  assert.match(TRANS, /z-index:2147482990/);
  assert.match(TRANS, /background:rgba\(21,18,28,\.76\)/);
  assert.match(TRANS, /backdrop-filter:blur\(5px\)/);
  assert.match(TRANS, /width:96px;height:96px/);
  assert.match(TRANS, /@media \(max-width:520px\)\{\.mm-page-loader img\{width:80px;height:80px\}\}/);
  assert.match(TRANS, /\.mm-page-loader\[hidden\]\{display:none!important\}/);
  assert.match(TRANS, /if \(document\.getElementById\("mm-page-loader-style"\)\) return;/, '遮罩样式只注入一次');
  assert.match(TRANS, /navProgress: \{ show: showNavProgress, hide: hideNavProgress \}/);
});

// ---------- 浏览器回归（Playwright Firefox；缺失自动 skip） ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
let server = null;
let base = '';
function ensureServer() {
  if (base) return Promise.resolve(base);
  return new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
      let pathname;
      try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); res.end('bad'); return; }
      if (pathname.endsWith('/')) pathname += 'index.html';
      const file = path.normalize(path.join(ROOT, pathname));
      if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end('forbidden'); return; }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('not found'); return; }
        res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.on('error', reject);
    server.listen(PORT, '127.0.0.1', () => { base = 'http://127.0.0.1:' + PORT; resolve(base); });
  });
}

function hex(s) { return Buffer.from(String(s), 'utf8').toString('hex'); }
function scoreDoc(game, name, score) {
  return { name: 'projects/maomao-3c9ef/databases/(default)/documents/scores/' + hex(game) + '_' + hex(name), fields: { game: { stringValue: game }, name: { stringValue: name }, score: { integerValue: String(score) }, ts: { integerValue: '1767312000000' } } };
}
const SCORE_DOCS = [
  scoreDoc('chess', '棋手甲', 7), scoreDoc('chess', '棋手乙', 3),
  scoreDoc('gomoku', '五子甲', 5), scoreDoc('go', '围棋甲', 4), scoreDoc('tictactoe', '井字甲', 2),
  scoreDoc('2048', '数字甲', 2048), scoreDoc('snake', '蛇甲', 30), scoreDoc('fish', '鱼甲', 100),
  scoreDoc('typing', '打字甲', 80), scoreDoc('guess', '猜甲', 5)
];
const VIP = { fields: { names: { arrayValue: { values: [{ stringValue: '毛毛' }] } } } };
const ONLINE_ROWS = [
  { name: '联机甲', wins: 12, updatedAt: 1767312000000 }, { name: '联机乙', wins: 8, updatedAt: 1767312000001 },
  { name: '联机丙', wins: 4, updatedAt: 0 }, { name: '联机丁', wins: 2, updatedAt: 1767312000002 }
];

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
function makeRouter(opts) {
  opts = opts || {};
  const st = { scores: 0, vips: 0, online: {}, guest: 0, rooms: 0, roomGet: 0, blog: 0 };
  const handler = (route, request) => {
    const u = request.url();
    const url = new URL(u);
    if (u.startsWith(base + '/')) {
      const p = url.pathname;
      if (opts.slowCss && (p === '/site-system.css' || p === '/site-pages.css' || p === '/style.css' || p === '/blog/blog.css')) return delay(opts.slowCss).then(() => route.continue());
      if (opts.slowRegistry && p === '/games/game-registry.js') return delay(opts.slowRegistry).then(() => route.continue());
      if (opts.slowIndexJs && (p === '/main.js' || p === '/js/home/03-visitor-counter.js' || p === '/js/home/05-clock.js' || p === '/js/home/06-uptime-counter.js')) return delay(opts.slowIndexJs).then(() => route.continue());
      if (opts.slowTargetHtml && p === opts.slowTargetPath) return delay(opts.slowTargetHtml).then(() => route.continue());
      return route.continue();
    }
    if (url.hostname === 'firestore.googleapis.com') {
      if (url.pathname.endsWith('/special/vips')) {
        st.vips++;
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(VIP) });
      }
      if (url.pathname.endsWith(':runQuery') && url.pathname.includes('blog_posts') || url.pathname.endsWith(':runQuery')) {
        st.blog++;
        return delay(opts.blogDelay || 0).then(() => {
          if (opts.blogFail) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"fixture"}' });
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
            { document: { name: 'projects/maomao-3c9ef/databases/(default)/documents/blog_posts/p1', fields: { title: { stringValue: '骨架测试文章一' }, slug: { stringValue: 'p1' }, type: { stringValue: 'article' }, date: { stringValue: '2026-12-29' }, summary: { stringValue: '摘要一' }, tags: { arrayValue: { values: [{ stringValue: '测试' }] } }, content: { stringValue: '正文一' }, published: { booleanValue: true } } } },
            { document: { name: 'projects/maomao-3c9ef/databases/(default)/documents/blog_posts/p2', fields: { title: { stringValue: '骨架测试文章二' }, slug: { stringValue: 'p2' }, type: { stringValue: 'essay' }, date: { stringValue: '2026-12-28' }, summary: { stringValue: '摘要二' }, tags: { arrayValue: { values: [{ stringValue: '测试' }] } }, content: { stringValue: '正文二' }, published: { booleanValue: true } } } }
          ]) });
        });
      }
      if (url.pathname.endsWith('/documents/scores')) {
        st.scores++;
        if (opts.scoresDelay) return delay(opts.scoresDelay).then(() => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ documents: opts.scoresDocs || SCORE_DOCS }) }));
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ documents: opts.scoresDocs || SCORE_DOCS }) });
      }
      if (url.pathname.includes('/documents/scores/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    }
    if (url.hostname === 'maomao-admin-api.onrender.com') {
      if (url.pathname === '/api/online/leaderboard') {
        const game = url.searchParams.get('game') || '';
        st.online[game] = (st.online[game] || 0) + 1;
        const fail = game === 'go' && st.online[game] === 1;
        if (opts.onlineDelay) return delay(opts.onlineDelay).then(() => route.fulfill({ status: fail ? 500 : 200, contentType: 'application/json', body: JSON.stringify(fail ? { ok: false, error: 'fixture' } : { ok: true, entries: game === 'gomoku' ? [] : ONLINE_ROWS }) }));
        return route.fulfill({ status: fail ? 500 : 200, contentType: 'application/json', body: JSON.stringify(fail ? { ok: false, error: 'fixture' } : { ok: true, entries: game === 'gomoku' ? [] : ONLINE_ROWS }) });
      }
      if (url.pathname === '/api/online/guest') {
        st.guest++;
        return delay(opts.guestDelay || 0).then(() => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'guest-token-test', nickname: '测试游客' }) }));
      }
      if (url.pathname === '/api/online/rooms' && request.method() === 'POST') {
        st.rooms++;
        // 首次创建返回“座位表尚未同步”的房间（seats 缺失），随后轮询 GET 返回真实座位，用于验证房间等待骨架。
        return delay(opts.roomCreateDelay || 0).then(() => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ room: { code: 'ABC234', game: 'chess', capacity: 2, status: 'waiting', you: { seat: 0, isHost: true } } }) }));
      }
      if (url.pathname === '/api/online/rooms/ABC234' && request.method() === 'GET') {
        st.roomGet++;
        return delay(opts.roomGetDelay || 0).then(() => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ room: { code: 'ABC234', game: 'chess', capacity: 2, status: 'waiting', hostSeat: 0, seats: [{ seat: 0, nickname: '测试游客', you: true, isHost: true, online: true, authType: 'guest' }, null], you: { seat: 0, isHost: true } } }) }));
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    if (/\.js$/.test(url.pathname)) return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: '/* stub */' });
    return route.fulfill({ status: 200, contentType: 'text/plain', body: '' });
  };
  return { st, handler };
}

let browser = null;
let browserSkipReason = '';
function loadPlaywright() {
  for (const p of [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean)) {
    try { return require(p); } catch (e) { /* next */ }
  }
  return null;
}
async function getBrowser(t) {
  if (browser) return browser;
  if (browserSkipReason) { t.skip(browserSkipReason); return null; }
  const pw = loadPlaywright();
  if (!pw) { browserSkipReason = '未找到 playwright-core（/root/pwtest/node_modules/playwright-core）'; t.skip(browserSkipReason); return null; }
  try { browser = await pw.firefox.launch({ headless: true }); return browser; } catch (e) { browserSkipReason = 'Firefox 不可用：' + (e && e.message); t.skip(browserSkipReason); return null; }
}
async function openPage(browser, opts) {
  opts = opts || {};
  const context = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, locale: 'zh-CN', serviceWorkers: 'block' });
  if (opts.theme) await context.addInitScript((theme) => { try { localStorage.setItem('theme', theme); } catch (e) {} }, opts.theme);
  const { st, handler } = makeRouter(opts);
  await context.route('**/*', handler);
  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push('console: ' + msg.text()); });
  page.on('pageerror', (err) => errors.push('pageerror: ' + String((err && err.message) || err)));
  page.on('dialog', async (d) => { try { await d.dismiss(); } catch (e) {} });
  return { context, page, st, errors };
}
async function shot(page, name) {
  if (!SHOT_DIR) return;
  try { await page.waitForTimeout(200); } catch (e) {}
  await page.screenshot({ path: path.join(SHOT_DIR, name), fullPage: true, animations: 'disabled' });
}
async function noOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.body.scrollWidth <= window.innerWidth + 1);
}
function assertNoErrors(errors, where) {
  const real = errors.filter((e) => !/favicon|net::ERR_BLOCKED_BY_CLIENT|Failed to load resource: net::ERR_FAILED/i.test(e));
  assert.deepEqual(real, [], where + ' 出现 console/pageerror：' + real.join(' | '));
}
test.after(async () => {
  if (browser) { try { await browser.close(); } catch (e) {} browser = null; }
  if (server) { await new Promise((resolve) => server.close(resolve)); server = null; base = ''; }
});

// 1) ranking 本地慢网：骨架先出现且同形 → 真实内容；aria-hidden/aria-busy；无永久骨架。
test('浏览器：ranking 本地榜慢网（Firestore 延迟 2.2s）先骨架后内容，390/1440 无溢出', async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  const { context, page, errors } = await openPage(b, { scoresDelay: 2200 });
  try {
    await page.goto(baseUrl + '/games/ranking.html', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#list .mm-skel--rank:not([data-mm-skel-pending])', { timeout: 8000 });
    const sk = await page.evaluate(() => {
      const root = document.querySelector('#list .mm-skel--rank');
      const cards = root.querySelectorAll('.mm-skel-card');
      const rows = root.querySelectorAll('.mm-skel-card-row');
      return { cards: cards.length, rows: rows.length, hidden: root.getAttribute('aria-hidden'), busy: document.getElementById('list').getAttribute('aria-busy'), visible: root.getClientRects().length > 0, state: document.getElementById('panel-local').getAttribute('data-state'), criticalBefore: !!document.querySelector('style') };
    });
    assert.equal(sk.hidden, 'true'); assert.equal(sk.busy, 'true'); assert.equal(sk.visible, true);
    assert.equal(sk.cards, 3, '总览 3 张游戏卡骨架'); assert.equal(sk.rows, 9, '每卡 3 行骨架');
    assert.equal(sk.state, 'loading');
    if (SHOT_DIR) await shot(page, 'ranking-local-slow-1440.png');
    await page.waitForFunction(() => document.getElementById('panel-local').getAttribute('data-state') === 'ready', null, { timeout: 15000 });
    const done = await page.evaluate(() => ({
      cards: document.querySelectorAll('.rank-overview-card').length,
      skel: document.querySelectorAll('#list .mm-skel').length,
      busy: document.getElementById('list').getAttribute('aria-busy'),
      msg: document.getElementById('msg').textContent
    }));
    assert.ok(done.cards >= 2, '应渲染真实成绩卡：' + done.cards);
    assert.equal(done.skel, 0, '真实内容后不得残留骨架');
    assert.equal(done.busy, 'false');
    assert.match(done.msg, /有 .* 个游戏有人上榜/);
    assert.equal(await noOverflow(page), true, '1440 无横向溢出');
    assertNoErrors(errors, 'ranking local');
  } finally { await context.close(); }
});

// 2) ranking 联机慢网：默认 tab 不请求；切到联机 tab 后骨架 → 列表/空/错+重试。
test('浏览器：ranking 联机胜场慢网骨架→列表/空/错误+重试，切 tab 不重复请求', async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  const { context, page, st, errors } = await openPage(b, { onlineDelay: 1800 });
  try {
    await page.goto(baseUrl + '/games/ranking.html', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('panel-local').getAttribute('data-state') === 'ready', null, { timeout: 12000 });
    assert.equal(st.online.chess || 0, 0, '默认本地 tab 不应请求联机接口');
    assert.equal(await page.locator('#panel-online').isHidden(), true);
    await page.click('#tab-online');
    await page.waitForSelector('#onlineRankList .mm-skel--online:not([data-mm-skel-pending])', { timeout: 8000 });
    const sk = await page.evaluate(() => {
      const root = document.querySelector('#onlineRankList .mm-skel--online');
      return { rows: root.querySelectorAll('.mm-skel-row').length, hidden: root.getAttribute('aria-hidden'), busy: document.getElementById('onlineRankList').getAttribute('aria-busy'), visible: root.getClientRects().length > 0 };
    });
    assert.equal(sk.rows, 8); assert.equal(sk.hidden, 'true'); assert.equal(sk.busy, 'true'); assert.equal(sk.visible, true);
    if (SHOT_DIR) await shot(page, 'ranking-online-slow-1440.png');
    await page.waitForFunction(() => document.getElementById('panel-online').getAttribute('data-state') === 'ready', null, { timeout: 12000 });
    let done = await page.evaluate(() => ({ rows: document.querySelectorAll('#onlineRankList .online-rank-row').length, skel: document.querySelectorAll('#onlineRankList .mm-skel').length, busy: document.getElementById('onlineRankList').getAttribute('aria-busy') }));
    assert.equal(done.rows, ONLINE_ROWS.length); assert.equal(done.skel, 0); assert.equal(done.busy, 'false');
    assert.equal(st.online.chess, 1, '联机 tab 首次打开只请求一次');
    await page.click('#tab-local'); await page.click('#tab-online');
    assert.equal(st.online.chess, 1, '切回联机 tab 不重复请求');
    // 空榜：五子棋 fixture 为空
    await page.click('.online-rank-tab[data-online-game="gomoku"]');
    await page.waitForFunction(() => document.getElementById('panel-online').getAttribute('data-state') === 'empty', null, { timeout: 12000 });
    assert.match(await page.locator('#onlineRankMsg').innerText(), /还没有账号联机胜场上榜/);
    assert.equal(await page.locator('#onlineRankList .mm-skel, #onlineRankList .online-rank-row').count(), 0);
    // 错误+重试：go 第一次 500，重试后成功
    await page.click('.online-rank-tab[data-online-game="go"]');
    await page.waitForFunction(() => document.getElementById('panel-online').getAttribute('data-state') === 'error', null, { timeout: 12000 });
    assert.equal(await page.locator('#onlineRankRetry').isVisible(), true);
    assert.equal(await page.locator('#onlineRankList .mm-skel').count(), 0, '错误态不得残留骨架');
    await page.click('#onlineRankRetry');
    await page.waitForFunction(() => document.getElementById('panel-online').getAttribute('data-state') === 'ready', null, { timeout: 12000 });
    assert.equal(await page.locator('#onlineRankList .online-rank-row').count(), ONLINE_ROWS.length);
    assert.equal(st.online.go, 2);
    assert.equal(await noOverflow(page), true);
    assertNoErrors(errors, 'ranking online');
  } finally { await context.close(); }
});

// 3) 快速加载不闪 + 共享 API 行为（延迟阈值/不叠加/hide 清理/超时错误+重试）。
test('浏览器：MMSkeleton API（120ms 防闪、重复 show 不叠加、hide 清理、超时错误+重试）', async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  const { context, page, errors } = await openPage(b, {});
  try {
    await page.goto(baseUrl + '/games/ranking.html', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#list .rank-overview-card', { timeout: 10000 });
    const r = await page.evaluate(async () => {
      const host = document.createElement('div'); host.id = 'mm-skel-test-host'; document.body.appendChild(host);
      const out = {};
      // 快速 hide（<120ms）：骨架从不出现在可见状态，容器里也不留节点
      MMSkeleton.show(host, { kind: 'rows', rows: 2, delay: 120, timeout: false });
      const pendingBefore = !!host.querySelector('.mm-skel[data-mm-skel-pending]');
      await new Promise((res) => setTimeout(res, 40));
      MMSkeleton.hide(host);
      await new Promise((res) => setTimeout(res, 200));
      out.fast = { pendingBefore, children: host.children.length, busy: host.getAttribute('aria-busy'), visible: host.querySelectorAll('.mm-skel:not([data-mm-skel-pending])').length };
      // 延迟揭晓 + 重复 show 不叠加
      MMSkeleton.show(host, { kind: 'rank', rows: 3, inner: 3, delay: 100, timeout: false });
      MMSkeleton.show(host, { kind: 'rank', rows: 3, inner: 3, delay: 100, timeout: false });
      MMSkeleton.show(host, { kind: 'rank', rows: 3, inner: 3, delay: 100, timeout: false });
      out.dupImmediate = host.querySelectorAll('.mm-skel').length;
      await new Promise((res) => setTimeout(res, 160));
      out.dupShown = { count: host.querySelectorAll('.mm-skel').length, visible: host.querySelector('.mm-skel').getClientRects().length > 0, cards: host.querySelectorAll('.mm-skel-card').length, ariaHidden: host.querySelector('.mm-skel').getAttribute('aria-hidden'), busy: host.getAttribute('aria-busy') };
      MMSkeleton.hide(host);
      out.afterHide = { count: host.querySelectorAll('.mm-skel').length, busy: host.getAttribute('aria-busy') };
      // 超时（120ms 测试值）：骨架消失 → 错误 + 重试按钮；点击重试计数 +1
      let retried = 0;
      MMSkeleton.show(host, { kind: 'rows', rows: 2, delay: 20, timeout: 120, onRetry: function () { retried++; } });
      await new Promise((res) => setTimeout(res, 220));
      const btn = host.querySelector('.mm-skel-retry');
      out.timeout = { skel: host.querySelectorAll('.mm-skel').length, error: host.querySelectorAll('.mm-skel-error').length, busy: host.getAttribute('aria-busy'), btn: !!btn, msg: host.querySelector('.mm-skel-error-msg') && host.querySelector('.mm-skel-error-msg').textContent };
      if (btn) btn.click();
      out.timeout.retried = retried;
      host.remove();
      return out;
    });
    assert.equal(r.fast.pendingBefore, true, 'show 后先以待揭晓（隐藏）状态追加');
    assert.equal(r.fast.children, 0, '120ms 内 hide 不留骨架节点（不闪）');
    assert.equal(r.fast.visible, 0); assert.equal(r.fast.busy, 'false');
    assert.equal(r.dupImmediate, 1, '连续 show 不叠加');
    assert.equal(r.dupShown.count, 1); assert.equal(r.dupShown.visible, true); assert.equal(r.dupShown.cards, 3); assert.equal(r.dupShown.ariaHidden, 'true'); assert.equal(r.dupShown.busy, 'true');
    assert.equal(r.afterHide.count, 0); assert.equal(r.afterHide.busy, 'false');
    assert.equal(r.timeout.skel, 0); assert.equal(r.timeout.error, 1); assert.equal(r.timeout.busy, 'false'); assert.equal(r.timeout.btn, true); assert.match(r.timeout.msg, /超时/); assert.equal(r.timeout.retried, 1);
    assertNoErrors(errors, 'skeleton api');
  } finally { await context.close(); }
});

// 4) online-client：弹窗加载视图骨架 → 大厅；创建房间后座位表未到 → 房间骨架 → 真实座位/对局条。
test('浏览器：online-client 联机弹窗加载骨架与房间等待骨架（chess 页，真实点击）', async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  const { context, page, st, errors } = await openPage(b, { guestDelay: 1500, roomCreateDelay: 500, roomGetDelay: 1500 });
  try {
    await page.goto(baseUrl + '/games/chess.html', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-mm-online-entry]', { timeout: 15000 });
    await page.click('[data-mm-online-entry]');
    await page.waitForSelector('[data-mm-choice="guest"]', { timeout: 8000 });
    await page.click('[data-mm-choice="guest"]');
    await page.waitForSelector('[data-mm-view="choice"] .mm-online-skel--choice .mm-online-skel-row', { timeout: 8000 });
    const loadSk = await page.evaluate(() => {
      const body = document.querySelector('[data-mm-view="choice"]');
      const sk = body.querySelector('.mm-online-skel--choice');
      const alert = document.querySelector('[data-mm-alert]');
      return { rows: sk.querySelectorAll('.mm-online-skel-row').length, hidden: sk.getAttribute('aria-hidden'), visible: sk.getClientRects().length > 0, alert: alert ? alert.textContent : '', buttonsDisabled: Array.from(body.querySelectorAll('.mm-online-choice')).every((b) => b.disabled) };
    });
    assert.equal(loadSk.rows, 3); assert.equal(loadSk.hidden, 'true'); assert.equal(loadSk.visible, true);
    assert.match(loadSk.alert, /正在准备游客身份|正在/, '状态文字仍在（不只骨架）');
    assert.equal(loadSk.buttonsDisabled, true, '领取期间选择按钮禁用，防重复请求');
    if (SHOT_DIR) await shot(page, 'online-loading-skeleton-390.png');
    await page.waitForSelector('[data-mm-lobby]', { timeout: 10000 });
    assert.equal(await page.locator('[data-mm-lobby] .mm-online-skel, [data-mm-view] .mm-online-skel').count(), 0, '进入大厅后骨架清理');
    // 创建房间：POST 返回缺少 seats 的 waiting 房间 → 房间骨架 → GET 返回真实座位
    await page.click('[data-mm-action="create-room"]');
    await page.waitForSelector('[data-mm-seats] .mm-online-skel--room .mm-online-skel-row', { timeout: 8000 });
    const roomSk = await page.evaluate(() => {
      const host = document.querySelector('[data-mm-seats]');
      const sk = host.querySelector('.mm-online-skel--room');
      return { rows: sk.querySelectorAll('.mm-online-skel-row').length, hidden: sk.getAttribute('aria-hidden'), busy: host.getAttribute('aria-busy'), visible: sk.getClientRects().length > 0, hint: document.querySelector('[data-mm-starthint]').textContent };
    });
    assert.equal(roomSk.rows, 2, '按房间容量 2 渲染同形座位骨架');
    assert.equal(roomSk.hidden, 'true'); assert.equal(roomSk.busy, 'true'); assert.equal(roomSk.visible, true);
    assert.match(roomSk.hint, /正在同步房间状态/);
    if (SHOT_DIR) await shot(page, 'online-room-skeleton-390.png');
    await page.waitForFunction(() => {
      const host = document.querySelector('[data-mm-seats]');
      return host && !host.querySelector('.mm-online-skel') && host.querySelector('[data-mm-seat="0"]') && host.querySelector('.mm-online-seatname') && /测试游客/.test(host.textContent);
    }, null, { timeout: 12000 });
    const roomDone = await page.evaluate(() => ({ busy: document.querySelector('[data-mm-seats]').getAttribute('aria-busy'), skel: document.querySelectorAll('[data-mm-seats] .mm-online-skel').length, text: document.querySelector('[data-mm-seats]').textContent }));
    assert.equal(roomDone.busy, 'false'); assert.equal(roomDone.skel, 0); assert.match(roomDone.text, /测试游客/);
    assert.equal(await noOverflow(page), true);
    assertNoErrors(errors, 'online-client');
  } finally { await context.close(); }
});

// 5) blog：Firestore 延迟时骨架卡片先出 → 真实卡片；失败时错误+重试（重试后恢复）。
test('浏览器：blog 骨架→卡片、错误+重试、无永久骨架；390 无溢出', async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  const slow = await openPage(b, { blogDelay: 6500, viewport: { width: 390, height: 844 } });
  try {
    await slow.page.goto(baseUrl + '/blog/', { waitUntil: 'domcontentloaded' });
    await slow.page.waitForSelector('#blogSkeleton .blog-skeleton-card', { timeout: 8000 });
    await slow.page.waitForTimeout(80);
    const sk = await slow.page.evaluate(() => {
      const sk = document.getElementById('blogSkeleton');
      return { cards: sk.querySelectorAll('.blog-skeleton-card').length, hidden: sk.getAttribute('aria-hidden'), visible: sk.getClientRects().length > 0, busy: document.getElementById('blogList').getAttribute('aria-busy'), errorHidden: document.getElementById('blogLoadError').hidden, emptyHidden: document.getElementById('blogEmpty').hidden };
    });
    assert.equal(sk.cards, 3); assert.equal(sk.hidden, 'true'); assert.equal(sk.visible, true); assert.equal(sk.busy, 'true');
    assert.equal(sk.errorHidden, true); assert.equal(sk.emptyHidden, true, '加载中不得闪出空态');
    if (SHOT_DIR) await shot(slow.page, 'blog-skeleton-390.png');
    await slow.page.waitForFunction(() => document.querySelectorAll('#blogList .blog-card').length >= 2 && !document.getElementById('blogSkeleton'), null, { timeout: 18000 });
    const done = await slow.page.evaluate(() => ({ cards: document.querySelectorAll('#blogList .blog-card').length, busy: document.getElementById('blogList').getAttribute('aria-busy'), errorHidden: document.getElementById('blogLoadError').hidden, emptyHidden: document.getElementById('blogEmpty').hidden }));
    assert.equal(done.cards, 2); assert.equal(done.busy, 'false'); assert.equal(done.errorHidden, true); assert.equal(done.emptyHidden, true);
    assert.equal(await noOverflow(slow.page), true, '390 无横向溢出');
    assertNoErrors(slow.errors, 'blog slow');
  } finally { await slow.context.close(); }
  // 失败 + 重试：首次 runQuery 500；失败后出现错误与重试按钮（内联注入）；之后恢复正常返回成功数据。
  let fail = true;
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN', serviceWorkers: 'block' });
  await ctx.route('**/*', (route, request) => {
    const url = new URL(request.url());
    if (url.hostname === 'firestore.googleapis.com' && url.pathname.endsWith(':runQuery')) {
      if (fail) { fail = false; return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"fixture"}' }); }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ document: { name: 'projects/maomao-3c9ef/databases/(default)/documents/blog_posts/p3', fields: { title: { stringValue: '重试成功文章' }, slug: { stringValue: 'p3' }, type: { stringValue: 'article' }, date: { stringValue: '2026-12-29' }, summary: { stringValue: '摘要' }, tags: { arrayValue: { values: [] } }, content: { stringValue: '正文' }, published: { booleanValue: true } } } }]) });
    }
    if (request.url().startsWith(baseUrl + '/')) return route.continue();
    if (/\.js$/.test(url.pathname)) return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: '/* stub */' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  try {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(baseUrl + '/blog/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const err = document.getElementById('blogLoadError');
      return err && !err.hidden && !document.getElementById('blogSkeleton');
    }, null, { timeout: 10000 });
    await page.waitForSelector('#blogLoadError .mm-skel-retry', { timeout: 5000 });
    assert.equal(await page.locator('#blogList .mm-skel').count(), 0, '失败后不得残留骨架');
    if (SHOT_DIR) await shot(page, 'blog-error-retry-1440.png');
    await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 10000 }), page.click('#blogLoadError .mm-skel-retry')]);
    await page.waitForFunction(() => document.querySelectorAll('#blogList .blog-card').length >= 1 && !document.getElementById('blogSkeleton'), null, { timeout: 10000 });
    assert.equal(await page.evaluate(() => document.getElementById('blogLoadError').hidden), true);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// 6) index / games：外链 CSS 与脚本慢时，内联 critical 底色 + 首屏骨架先出，静态正文/卡片不藏；最终真实内容。
test('浏览器：index/games 外链资源延迟时内联骨架先出、静态正文可见、恢复后无永久骨架', async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  // index：延迟 style/site CSS 与 main.js + 首屏脚本；静态标题直接可见，4 个行内骨架先出
  const idx = await openPage(b, { slowCss: 2400, slowIndexJs: 2400 });
  try {
    await idx.page.goto(baseUrl + '/', { waitUntil: 'commit' });
    await idx.page.waitForSelector('.mm-hero-title', { state: 'attached', timeout: 10000 });
    // 慢机解析 HTML 可能超过固定的 300ms（2026-12-31 默认并发全量首跑只看到 1 个行内骨架而误报）；
    // 改成等 4 个行内骨架都可见再取“首屏早期”快照，断言不变，也不在骨架出现后再干等 300ms 错过窗口。
    await idx.page.waitForFunction(() => Array.from(document.querySelectorAll('[data-mm-skel-inline]')).filter((e) => e.getClientRects().length > 0).length >= 4, null, { timeout: 5000 });
    const early = await idx.page.evaluate(() => ({
      bg: getComputedStyle(document.documentElement).backgroundColor,
      skels: Array.from(document.querySelectorAll('[data-mm-skel-inline]')).filter((e) => e.getClientRects().length > 0).length,
      title: document.querySelector('.mm-hero-title').getBoundingClientRect().height > 0,
      bodyText: document.body.innerText.indexOf('做成') !== -1,
      sections: document.querySelectorAll('.mm-section, section').length
    }));
    assert.equal(early.bg, 'rgb(21, 18, 28)', '内联 critical 深色底先出');
    assert.ok(early.skels >= 4, '首屏行内骨架先出：' + early.skels);
    assert.equal(early.title, true, '静态标题直接显示、不藏');
    assert.equal(early.bodyText, true, '静态正文直接显示');
    assert.ok(early.sections >= 4, '静态区块不被隐藏');
    if (SHOT_DIR) await shot(idx.page, 'index-inline-critical-390.png');
    await idx.page.waitForFunction(() => document.getElementById('runtime') && !document.getElementById('runtime').querySelector('[data-mm-skel-inline]') && /年|天|时|秒/.test(document.getElementById('runtime').textContent), null, { timeout: 15000 });
    await idx.page.waitForFunction(() => document.getElementById('quote') && !document.getElementById('quote').querySelector('[data-mm-skel-inline]') && document.getElementById('quote').textContent.length > 2, null, { timeout: 15000 });
    // 访问计数走外链接口（测试里失败）：它的超时/兜底或页尾 9s watchdog 会清掉最后一个行内骨架，不允许永久骨架。
    await idx.page.waitForFunction(() => document.querySelectorAll('[data-mm-skel-inline]').length === 0, null, { timeout: 15000 });
    const late = await idx.page.evaluate(() => ({ skels: document.querySelectorAll('[data-mm-skel-inline]').length, runtime: document.getElementById('runtime').textContent, quote: document.getElementById('quote').textContent.length, visitor: document.getElementById('visitor').textContent, fallback: !!document.querySelector('.mm-home-skel-fallback') }));
    assert.equal(late.skels, 0, '真实内容/兜底写入后行内骨架全部消失');
    assert.equal(late.fallback, false, '正常加载不出现 9s 失败提示');
    assert.ok(late.runtime.length > 0 && late.quote > 2);
    assertNoErrors(idx.errors, 'index critical');
  } finally { await idx.context.close(); }

  // games：延迟 CSS 与注册表脚本；筛选骨架先出，静态 13 张卡仍可见；恢复后骨架隐藏、筛选可用
  const gm = await openPage(b, { slowCss: 2400, slowRegistry: 2000 });
  try {
    await gm.page.goto(baseUrl + '/games.html', { waitUntil: 'commit' });
    await gm.page.waitForSelector('#mini-games', { state: 'attached', timeout: 10000 });
    // 同理：筛选骨架由页面内 120ms 定时器显示，慢机下固定等 300ms 不可靠，改为等它真正可见（最迟注册表脚本 2000ms 延迟到达前）。
    await gm.page.waitForFunction(() => {
      const sk = document.getElementById('lobbyFiltersSkeleton');
      return !!(sk && !sk.hidden && sk.getClientRects().length > 0);
    }, null, { timeout: 4000 });
    const early = await gm.page.evaluate(() => {
      const sk = document.getElementById('lobbyFiltersSkeleton');
      return { bg: getComputedStyle(document.documentElement).backgroundColor, skVisible: !!(sk && !sk.hidden && sk.getClientRects().length > 0), cards: Array.from(document.querySelectorAll('.mm-lobby-card')).filter((c) => c.getClientRects().length > 0).length, h1: document.querySelector('h1') && document.querySelector('h1').getClientRects().length > 0 };
    });
    assert.equal(early.bg, 'rgb(21, 18, 28)');
    assert.equal(early.skVisible, true, '筛选骨架先出（120ms 后）');
    assert.equal(early.cards, 13, '静态 13 张游戏卡直接可见、不藏');
    assert.equal(early.h1, true);
    if (SHOT_DIR) await shot(gm.page, 'games-inline-critical-390.png');
    await gm.page.waitForFunction(() => {
      const sk = document.getElementById('lobbyFiltersSkeleton');
      return sk && sk.hidden && !document.getElementById('lobby-filters').hidden && document.querySelectorAll('#lobby-filters .mm-lobby-filter').length >= 5;
    }, null, { timeout: 12000 });
    const late = await gm.page.evaluate(() => ({ sk: document.getElementById('lobbyFiltersSkeleton').getClientRects().length, filters: document.querySelectorAll('#lobby-filters .mm-lobby-filter').length, cards: document.querySelectorAll('.mm-lobby-card').length }));
    assert.equal(late.sk, 0); assert.ok(late.filters >= 5); assert.equal(late.cards, 13);
    assertNoErrors(gm.errors, 'games critical');
  } finally { await gm.context.close(); }
});

// 7) mm-transitions：慢速站内跳转先显示加载遮罩与顶部进度条、旧页外壳保留，新页接管后收起、真实内容出现；显示遮罩后一帧立即导航（无固定延迟）。
test('浏览器：mm-transitions 慢速跳转（加载遮罩与进度条→新页接管收起，显示遮罩后一帧立即导航）', async (t) => {
  const b = await getBrowser(t); if (!b) return;
  const baseUrl = await ensureServer();
  const { context, page, errors } = await openPage(b, { slowTargetHtml: 1600, slowTargetPath: '/games/ranking.html' });
  try {
    await page.goto(baseUrl + '/games.html', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('.mm-lobby-card').length === 13);
    const start = Date.now();
    await page.click('a[href="games/ranking.html"]', { noWaitAfter: true });
    // 进度条 120ms 后出现；此时旧页仍保留（导航尚未完成），body 内容可见。不用 waitForSelector（它会等导航完成）。
    await page.waitForTimeout(260);
    const mid = await page.evaluate(() => {
      const loader = document.getElementById('mm-page-loader');
      const bar = document.querySelector('.mm-nav-progress');
      const img = loader ? loader.querySelector('img') : null;
      return {
        path: location.pathname,
        bar: !!bar && !bar.hidden,
        barVisible: bar ? bar.getClientRects().length > 0 : false,
        loader: !!loader,
        loaderVisible: !!loader && !loader.hidden && loader.getClientRects().length > 0,
        loaderImgSrc: img ? img.getAttribute('src') : '',
        loaderRole: loader ? loader.getAttribute('role') : '',
        loaderZ: loader ? getComputedStyle(loader).zIndex : '',
        barZ: bar ? getComputedStyle(bar).zIndex : '',
        oldShell: !!document.querySelector('.mm-lobby-card') && document.body.innerText.indexOf('小游戏大厅') !== -1,
        bodyOpacity: getComputedStyle(document.body).opacity,
        payload: sessionStorage.getItem('mm_nav_pending')
      };
    });
    assert.equal(mid.path, '/games.html', '进度条出现时旧页仍保留');
    assert.equal(mid.bar, true); assert.equal(mid.barVisible, true);
    assert.equal(mid.loader, true); assert.equal(mid.loaderVisible, true, '旧页保留时显示全屏加载遮罩');
    assert.equal(mid.loaderImgSrc, '/assets/gif/page-loader.gif?v=2', '遮罩使用站内 288×288 高清加载 GIF');
    assert.equal(mid.loaderRole, 'status');
    assert.ok(Number(mid.loaderZ) < Number(mid.barZ), '顶部进度条位于加载遮罩上方');
    assert.equal(mid.oldShell, true, '上一页外壳（大厅卡片）继续保留到新页接管');
    assert.ok(parseFloat(mid.bodyOpacity) > 0.6, '旧页只轻淡/轻移，不淡成空白（opacity=' + mid.bodyOpacity + '）');
    if (SHOT_DIR) await shot(page, 'nav-progress-old-page.png');
    await page.waitForURL('**/games/ranking.html', { timeout: 20000 });
    await page.waitForSelector('#list .rank-overview-card', { timeout: 15000 });
    // 新页的 mm-transitions.js 在 load 后空闲加载并消费 pending；导航已改为单次 rAF 立即发起，先等它就绪再检查收起状态。
    await page.waitForFunction(() => window.MMTransition && window.MMTransition.__mmTransitionsLoaded === true, null, { timeout: 10000 });
    const end = await page.evaluate(() => ({ path: location.pathname, bar: document.querySelector('.mm-nav-progress'), barHidden: !document.querySelector('.mm-nav-progress') || document.querySelector('.mm-nav-progress').hidden, loader: !!document.getElementById('mm-page-loader'), pending: sessionStorage.getItem('mm_nav_pending'), cards: document.querySelectorAll('#list .rank-overview-card').length, skel: document.querySelectorAll('#list .mm-skel').length }));
    assert.equal(end.path, '/games/ranking.html');
    assert.equal(end.barHidden, true, '新页接管后进度条收起');
    assert.equal(end.loader, false, '新页不重复叠加载遮罩');
    assert.equal(end.pending, null, 'pending 已消费');
    assert.ok(end.cards >= 2); assert.equal(end.skel, 0);
    assert.ok(Date.now() - start < 12000, '跳转不被额外延迟');
    assertNoErrors(errors, 'mm-transitions');
    // 后退恢复：不残留遮罩/离场类，页面不透明。
    await page.goBack({ waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForTimeout(600);
    const back = await page.evaluate(() => {
      const el = document.getElementById('mm-page-loader');
      const bar = document.querySelector('.mm-nav-progress');
      return { path: location.pathname, loaderVisible: !!el && !el.hidden && el.getClientRects().length > 0, htmlClass: document.documentElement.className, bodyOpacity: parseFloat(getComputedStyle(document.body).opacity), barHidden: !bar || bar.hidden };
    });
    assert.equal(back.path, '/games.html', '后退回到旧页');
    assert.equal(back.loaderVisible, false, '后退后遮罩隐藏');
    assert.ok(!/mm-leaving|mm-vt-preleave/.test(back.htmlClass), '后退后无残留离场类');
    assert.ok(back.bodyOpacity > 0.99, '后退后页面不透明');
    assert.equal(back.barHidden, true, '后退后进度条隐藏');
    // 390 亮色：无溢出 + 主题可切（只验证本轮样式不破坏）
    await context.close();
  } catch (e) { await context.close(); throw e; }
});
