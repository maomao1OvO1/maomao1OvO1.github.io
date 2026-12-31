// 运行：node --test --test-isolation=none games/test/round11-infra.test.cjs
/* ============================================================================
   文件：games/test/round11-infra.test.cjs —— 第十一轮共享基础设施静态回归
   【用途】纯 Node 静态断言（不需要 Playwright，不会自动 skip）：
     1) sw.js：CACHE_NAME=maomao-v165；CORE_ASSETS 收敛为 20–40 项最小首屏外壳，不含图标/游戏素材/分享卡；
        页面导航缓存优先（先回缓存 + 后台更新 waitUntil），首次无缓存才等网络，断网回同页/首页/404 兜底；
        静态资源仍 cache-first + 后台更新、只缓存 200、跨域放行；安装/激活策略保留。
     2) site-system.css / games/game-layout.css：页脚贴底 flex 规则（body flex 列 / main flex:1 0 auto /
        .mm-footer margin-top:auto + flex-shrink:0 / 保留页脚上方 clamp 留白 / 离线条不挡页脚文字）与重效果降级
        （移动端/减弱动效/省流量去 backdrop-filter、后台标签暂停动画、屏外 content-visibility）。
     3) site-shell.js 公告：立即显示静态或 7 天缓存公告；Firestore 后台刷新带 AbortController 2500ms 超时；
        失败/超时保留当前公告；线上关闭/空正文移除静态条；同指纹不重复渲染、不叠两条；每页只发一次请求；
        /games/ 游戏页仍不请求 Firestore；缓存链接只接受 http(s)。
     4) visit-log：site-config 在 load 后空闲才注入；visit-log 后台标签延后到可见、8s 超时、失败静默、只发一次。
     5) site-config：Firebase SDK/过渡脚本不再首屏加载；load+空闲后才加载 SDK；静态已有 <script> 与单例 Promise
        去重；MMOwner.ensure 可显式加载；省流量/慢网等交互。
     6) 版本一致性守卫：CORE 里带 ?v= 的共享资源版本必须仍被页面引用（防止发布 bump 后漏改 CORE 导致离线失效）。
   【修改注意】本测试只读仓库文件，不起服务、不联网、不写任何数据。
     若发布收口统一 bump ?v=（main.js/site-config/site-shell/site-system 等），需同步 sw.js CORE 对应条目；
     本测试的「版本一致性」会直接指出漏改项；SW 注册地址 ?v=165 与 CACHE_NAME 需成对（main.js 由 root 收口）。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SW = read('sw.js');
const SYSTEM_CSS = read('site-system.css');
const GAME_CSS = read('games/game-layout.css');
const SHELL = read('site-shell.js');
const CONFIG = read('site-config.js');
const VISIT = read('visit-log.js');

function coreAssets() {
  const m = SW.match(/const CORE_ASSETS = \[([\s\S]*?)\n\];/);
  assert.ok(m, 'CORE_ASSETS 数组存在');
  const items = [];
  const re = /^\s*"([^"]+)"/gm;
  let x;
  while ((x = re.exec(m[1]))) items.push(x[1]);
  return items;
}
function allHtml() {
  const out = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (/^(\.git|node_modules|assets|scripts|tests|audit)/.test(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html')) out.push(p);
    }
  })(ROOT);
  return out;
}

test('SW：CACHE_NAME=maomao-v165，注册注释与缓存代次一致', () => {
  assert.match(SW, /const CACHE_NAME = "maomao-v165";/);
  assert.match(SW, /\/sw\.js\?v=165/);
  assert.doesNotMatch(SW, /CACHE_NAME = "maomao-v156"/);
  assert.doesNotMatch(SW, /\/sw\.js\?v=156/);
});

test('SW：CORE_ASSETS 收敛为 20–40 项首屏外壳，只含本轮补画的 2 枚站点图标（不含其它图标/游戏素材/分享卡）', () => {
  const list = coreAssets();
  assert.ok(list.length >= 20 && list.length <= 40, `CORE 项数=${list.length}，应在 20–40`);
  const allowedIcons = new Set(['/assets/icons/icon-tool-honeypot.png', '/assets/icons/icon-ui-index.png']);
  for (const item of list) {
    if (item.startsWith('/assets/icons/')) assert.ok(allowedIcons.has(item), '只允许本轮补画的 2 枚站点图标进 CORE：' + item);
    else assert.doesNotMatch(item, /^\/assets\/icons\//, '不应预缓存其它原创图标');
    assert.doesNotMatch(item, /^\/assets\/games\//, '不应预缓存游戏美术');
    assert.doesNotMatch(item, /^\/assets\/share\//, '不应预缓存分享卡');
    assert.doesNotMatch(item, /gstatic\.com|firebasejs/, '不应预缓存第三方 SDK');
    assert.doesNotMatch(item, /^\/owner\//, '不应预缓存站长后台');
  }
  for (const need of ['/', '/index.html', '/404.html', '/games.html',
    '/assets/icons/icon-tool-honeypot.png', '/assets/icons/icon-ui-index.png',
    '/site-system.css?v=29', '/site-pages.css?v=23', '/site-config.js?v=11', '/site-shell.js?v=36',
    '/main.js?v=70', '/passkey-client.js?v=1', '/gate.js?v=6', '/site-icons.css?v=4', '/site-icons.js?v=2', '/manifest.json?v=2']) {
    assert.ok(list.includes(need), `CORE 缺少首屏必需项 ${need}`);
  }
  // 离线首页/外壳：首页+404+共享 css/js 都在，游戏页与博客页不预缓存（运行时缓存）
  assert.ok(!list.some(x => /^\/blog\//.test(x)));
  assert.ok(!list.some(x => /^\/games\/2048\.html/.test(x)));
});

test('SW：页面导航缓存优先 + 后台更新；首次无缓存等网络；断网回同页→首页→404', () => {
  const navStart = SW.indexOf('if (req.mode === "navigate")');
  const staticStart = SW.indexOf('// 静态资源：缓存优先，后台静默更新（stale-while-revalidate）');
  assert.ok(navStart > 0 && staticStart > navStart, '导航分支位于静态资源分支之前');
  const nav = SW.slice(navStart, staticStart);
  assert.match(nav, /caches\.match\(req\)/);
  assert.match(nav, /if \(cached\) \{[\s\S]*event\.waitUntil\(fetched/, '有缓存先返回缓存，后台更新用 waitUntil 延寿');
  assert.match(nav, /return cached;/, '有缓存直接 return cached');
  assert.doesNotMatch(nav, /Promise\.race|1200/, '不再与网络 1.2s 竞速');
  assert.match(nav, /res\.status === 200/, '仅缓存 200');
  assert.match(nav, /caches\.match\("\/index\.html"\)/, '断网回首页兜底');
  assert.match(nav, /caches\.match\("\/404\.html"\)/, '再退 404 缓存');
  assert.match(nav, /status: 503/, '全部没有时返回 503 而不是 undefined');
  // 首次无缓存：有 cached 分支才 waitUntil，没缓存等网络
  assert.match(nav, /return fetched\.then\(/, '首次无缓存等网络');
});

test('SW：静态资源仍 cache-first+后台更新、只缓存 200、跨域放行、安装/激活策略保留', () => {
  assert.match(SW, /if \(url\.origin !== location\.origin\) return;/, '跨域直接放行');
  assert.match(SW, /if \(req\.method !== "GET"\) return;/, '非 GET 不缓存');
  assert.match(SW, /if \(req\.headers\.has\("Range"\) \|\| \/\\\/music\\\/\/\.test\(url\.pathname\)\) return;/, 'Range/music 不缓存');
  assert.match(SW, /return cached \|\| fetched;/, '静态资源有缓存先给缓存，后台拉新');
  assert.match(SW, /if \(res && res\.status === 200\)[\s\S]*cache\.put\(req, copy\)/, '只有 200 写缓存');
  assert.match(SW, /cache\.addAll\(CORE_ASSETS\)/, 'install 预缓存 CORE_ASSETS');
  assert.match(SW, /self\.skipWaiting\(\)/, 'install 后 skipWaiting');
  assert.match(SW, /key\.startsWith\("maomao-"\)[\s\S]*key !== CACHE_NAME/, 'activate 只清本站旧缓存');
  assert.match(SW, /self\.clients\.claim\(\)/, 'activate 接管页面');
  assert.match(SW, /url\.pathname\.startsWith\("\/sfx\/"\)/, '短音效运行时缓存保留');
});

test('CSS：页脚贴底 flex 规则（site-system.css 与 game-layout.css）', () => {
  assert.match(SYSTEM_CSS, /body\.mm-has-shell,\s*body:has\(> \.mm-footer\)\s*\{[^}]*display: flex;[^}]*flex-direction: column;[^}]*min-height: 100vh;[^}]*min-height: 100svh;/, 'body 纵向 flex 列至少一屏高');
  assert.match(SYSTEM_CSS, /body\.mm-has-shell > main,\s*body:has\(> \.mm-footer\) > main\s*\{[^}]*flex: 1 0 auto;[^}]*margin-bottom: clamp\(56px, 9vw, 110px\);/, 'main 吃剩余高度并保留页脚上方留白');
  assert.match(SYSTEM_CSS, /body\.mm-has-shell > \.mm-footer,\s*body:has\(> \.mm-footer\) > \.mm-footer\s*\{[^}]*margin-top: auto;[^}]*flex-shrink: 0;/, '页脚贴底且不压缩');
  assert.match(SYSTEM_CSS, /\.mm-footer \{[^}]*margin-top: clamp\(56px, 9vw, 110px\);/, '基础页脚留白设计保留（非 flex 兜底）');
  assert.match(SYSTEM_CSS, /body\.mm-net-offline \.mm-footer-bottom \{[^}]*padding-bottom: calc\(76px \+ env\(safe-area-inset-bottom\)\);/, '离线条显示时页脚底部多留空间');
  assert.match(GAME_CSS, /body\.mmg-page \{[^}]*min-height: 100vh;[^}]*min-height: 100svh;[^}]*display: flex;[^}]*flex-direction: column;/, '游戏页 body 同样纵向 flex');
  assert.match(GAME_CSS, /body\.mmg-page > main \{[^}]*flex: 1 0 auto;[^}]*margin-bottom: clamp\(56px, 9vw, 110px\);/, '游戏页 main 吃剩余高度');
  assert.match(GAME_CSS, /body\.mmg-page > \.mm-footer \{[^}]*margin-top: auto;[^}]*flex-shrink: 0;/, '游戏页页脚贴底');
});

test('CSS：重效果降级（移动端/减弱动效/后台标签/屏外渲染）', () => {
  assert.match(SYSTEM_CSS, /@supports \(content-visibility: auto\)[\s\S]*content-visibility: auto;[\s\S]*contain-intrinsic-size: auto 420px;/, '屏外分区/游戏分类延迟渲染并保留可访问内容');
  assert.match(SYSTEM_CSS, /html\.mm-tab-hidden body::before[\s\S]*animation-play-state: paused !important;/, '后台标签暂停星屑漂移');
  assert.match(SYSTEM_CSS, /html\.mm-tab-hidden \.mm-announcement-track\.is-scrolling[\s\S]*animation-play-state: paused !important;/, '后台标签暂停公告跑马灯');
  assert.match(SYSTEM_CSS, /@media \(max-width: 720px\)[\s\S]*\.mm-header \{[^}]*backdrop-filter: none;[^}]*background: var\(--mm-bg\);/, '移动端顶栏去 blur 用不透明主题底色');
  assert.match(SYSTEM_CSS, /@media \(max-width: 720px\)[\s\S]*\.mm-card \{[^}]*backdrop-filter: none;/, '移动端卡片去 blur');
  assert.match(SYSTEM_CSS, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.mm-header \{[^}]*backdrop-filter: none;/, '减弱动效去 blur');
  assert.match(GAME_CSS, /@media \(max-width: 720px\)[\s\S]*body\.mmg-page \{ background-attachment: scroll !important; \}/, '移动端游戏页 fixed 背景改 scroll');
  assert.match(GAME_CSS, /@media \(prefers-reduced-motion: reduce\)[\s\S]*background-attachment: scroll !important;/, '减弱动效游戏页背景不 fixed');
});

test('site-shell 公告：立即静态/缓存 + 2500ms 超时后台刷新 + 单条去重', () => {
  assert.match(SHELL, /AbortController/);
  assert.match(SHELL, /ANN_FETCH_TIMEOUT_MS = 2500/);
  assert.match(SHELL, /ANN_CACHE_KEY = "mm_ann_cache_v1"/);
  assert.match(SHELL, /ANN_CACHE_TTL_MS = 7 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(SHELL, /var annFetchOpts = \{ cache: "no-store" \};[\s\S]*annFetchOpts\.signal = annCtrl\.signal;/, '保留 no-store 并挂 abort signal');
  assert.match(SHELL, /syncAnnouncement\(readAnnCache\(\) \|\| fallback\);\s*\n\s*\/\/ 2026-12-29：\/games\/ 游戏页不请求 Firestore/, '同步立即显示静态或缓存公告');
  assert.match(SHELL, /\/\^\\\/games\\\/\(\?!ranking\\\.html\$\)\/\.test\([\s\S]{0,120}return;/, '/games/ 游戏页仍不请求 Firestore');
  assert.match(SHELL, /\.catch\(function \(\) \{ \/\* keep immediate announcement \*\/ \}\)/, '超时/失败保留已显示公告');
  assert.match(SHELL, /applyRemoteAnnouncement\(a\);/, '线上成功走统一替换');
  assert.match(SHELL, /currentAnn && currentAnn\.key === key/, '同指纹不重复渲染');
  assert.match(SHELL, /old && old\.parentNode\) old\.parentNode\.removeChild\(old\)/, '替换前先移除旧条');
  assert.match(SHELL, /a\.enabled === false \|\| typeof a\.text !== "string" \|\| !a\.text\) \{ removeAnnBar\(\); return; \}/, '线上关闭/空正文清掉静态条');
  assert.match(SHELL, /\/\^https\?:\\\/\\\/\/i\.test\(l\.url\)/, '缓存链接只接受 http(s)');
  assert.equal((SHELL.match(/firestore\.googleapis\.com\/v1\/projects\/maomao-3c9ef\/databases\/\(default\)\/documents\/site_announcement\/current/g) || []).length, 1, '每页只有一处公告请求');
});

test('visit-log：load 后空闲注入 + 后台标签延后 + 8s 超时 + 只发一次', () => {
  assert.match(CONFIG, /requestIdleCallback\(loadVisitLog, \{ timeout: 1800 \}\)/, 'site-config 在 load 后空闲注入 visit-log');
  const visitLoader = CONFIG.slice(CONFIG.lastIndexOf('访问日志加载器'));
  assert.match(visitLoader, /window\.addEventListener\("load", schedule, \{ once: true \}\)/, '访问日志加载器以 load 事件排期');
  assert.match(visitLoader, /if \(document\.visibilityState === "hidden"\) \{[\s\S]*?document\.addEventListener\("visibilitychange", onVis\);[\s\S]*?requestIdleCallback\(loadVisitLog/, '隐藏页延后到可见');
  assert.ok(!/createElement\("script"\)[\s\S]{0,80}appendChild\(s\);[\s\S]{0,80}\}\)\(\);\s*$/.test(visitLoader.replace(/function loadVisitLog[\s\S]*?appendChild\(s\);\s*\}/, '')), '不在解析期立即插入 visit-log 脚本');
  assert.match(VISIT, /if \(document\.visibilityState === "hidden"\) \{[\s\S]*?document\.addEventListener\("visibilitychange", onVis\);[\s\S]*?setTimeout\(send, 60\)/, 'visit-log 自身在隐藏页延后发送');
  assert.match(VISIT, /AbortController/);
  assert.match(VISIT, /setTimeout\(function \(\) \{ try \{ ctrl\.abort\(\); \} catch \(e\) \{\} \}, 8000\)/, '日志请求 8s 超时');
  assert.match(VISIT, /\.then\(function \(\) \{ if \(timer\) clearTimeout\(timer\); \}, function \(\) \{ if \(timer\) clearTimeout\(timer\); \}\)/, '成功/失败都清理超时且失败静默');
  assert.match(VISIT, /if \(sent\) return;/, '只发送一次');
  assert.match(VISIT, /maomao-admin-api\.onrender\.com\/api\/visit-log/, '仍上报到原接口');
});

test('site-config：Firebase SDK 延迟 + 单例去重 + 静态标签复用 + 显式 ensure', () => {
  assert.match(CONFIG, /function loadScriptOnce\(kind, src\)/);
  assert.match(CONFIG, /if \(scriptLoads\[key\]\) return scriptLoads\[key\];/, '同 URL 单例 Promise');
  assert.match(CONFIG, /findExistingScript\(kind\)/, '复用页面已有静态脚本标签');
  assert.match(CONFIG, /if \(sdkPromise\) return sdkPromise;/, 'SDK 引导链单例');
  assert.match(CONFIG, /window\.addEventListener\("load", function \(\) \{ setTimeout\(go, 800\); \}, \{ once: true \}\)/, 'load 后延迟 800ms 再排期');
  assert.match(CONFIG, /requestIdleCallback\(function \(\) \{ loadSdk\(\); \}, \{ timeout: 1500 \}\)/, 'idle 才加载 SDK');
  assert.match(CONFIG, /navigator\.connection[\s\S]*saveData/, '省流量/慢网不自动加载');
  assert.match(CONFIG, /ensure: function \(\) \{ return loadSdk\(\); \}/, 'MMOwner.ensure 可显式加载');
  assert.match(CONFIG, /function loadTransitions\(\)[\s\S]*requestIdleCallback\(loadTransitions, \{ timeout: 1200 \}\)/, '过渡脚本 load 后空闲才加载');
  assert.doesNotMatch(CONFIG, /mmTransitionsScript\.src = "\/js\/mm-transitions\.js\?v=4";\s*\n\s*mmTransitionsScript\.async = false;/, '不再在 head 解析期立刻插过渡脚本');
  assert.doesNotMatch(CONFIG, /setTimeout\(function \(\) \{\s*\n\s*if \(window\.firebase && window\.firebase\.auth\) \{ initSdk\(\); return; \}/, '旧 setTimeout(0) 立即加载逻辑已移除');
  assert.equal((CONFIG.match(/firebase-app-compat\.js/g) || []).length, 1, 'app SDK 地址只出现一次');
  assert.equal((CONFIG.match(/firebase-auth-compat\.js/g) || []).length, 1, 'auth SDK 地址只出现一次');
  assert.match(CONFIG, /function initSdk\(\) \{\s*\n\s*if \(fb \|\| initTried\) return;/, 'initSdk 幂等');
});

test('版本一致性：CORE 中带 ?v= 的共享资源仍被页面按同版本引用（发布 bump 的回归守卫）', () => {
  const list = coreAssets();
  const html = allHtml().map(p => fs.readFileSync(p, 'utf8')).join('\n');
  const versioned = list.filter(x => /\?v=/.test(x) && !/^\/assets\//.test(x));
  assert.ok(versioned.length >= 10, '至少有 10 个带版本的首屏脚本/样式');
  for (const item of versioned) {
    const spec = item.replace(/^\//, '');
    assert.ok(html.includes(spec), `CORE 里的 ${item} 没被任何页面按同版本引用——发布 bump 后请同步 sw.js CORE_ASSETS 或页面引用`);
  }
  // 每个 CORE 条目（去 query）都真实存在
  for (const item of list) {
    const rel = item.split('?')[0].replace(/^\//, '') || 'index.html';
    const p = rel === '' ? path.join(ROOT, 'index.html') : path.join(ROOT, rel);
    assert.ok(fs.existsSync(p), `CORE 条目 ${item} 在仓库中不存在`);
  }
});
