/* ============================================================================
   文件：site-config.js —— 全站唯一运行模式开关（2026-12-23 重构）
   ----------------------------------------------------------------------------
   之前：69 个 HTML 顶部各有一行 location.replace('/construction.html')，
         想开/关「施工」得改 69 个文件，本地预览也进不去。
   现在：只改下面 SITE_MODE 这一处。

     SITE_MODE = 'auto'          ← 历史默认（上线前）；本地 live / 线上 construction
        · 本地预览（localhost / 127.0.0.1 / 局域网 IP / file:）→ live（正常显示）
        · 线上（maomaowang.top、*.github.io 等）→ construction（继续施工页）
     SITE_MODE = 'live'          → 强制正常显示
     SITE_MODE = 'construction'  → 强制施工页（本地想预览施工页时用）

   本脚本必须放在每个页面 <head> 的最前面：先判模式、跳转，再加载页面资源，
   深色主题也在这里尽早恢复，避免深色用户闪白。
   它同时负责给所有页面挂上「共享设计系统基础层」site-system.css（不改动旧页面
   原有功能，只统一 token、焦点态、减弱动效等基础体验）。
   ========================================================================== */
/* ----------------------------------------------------------------------------
   【加载与调用】多数页面（首页、博客、游戏、站长中心等）在 <head> 最前面同步加载本文件
   （例如 <script src="/site-config.js?v=11"></script>），必须早于主题、外壳和页面脚本执行。
   【依赖与对外接口】依赖浏览器 location、localStorage、document；暴露全局
   window.SITE_MODE（解析后的 live / construction）、window.SITE_IS_LOCAL（是否本地预览）、
   window.SITE_OWNER_UID（站长 Firebase UID）、window.SITE_ANNOUNCEMENT（公告静态回退）。
   同时设置 html[data-site-mode] 和尽量早的 html[data-theme]。
   【主要流程】定义公告/站长 UID → 用 IIFE（立即执行的匿名函数，内部变量不外泄）
   判断本地或线上及施工模式 → 仅本地允许 mm_mode 临时覆盖 → 尽早恢复主题 →
   construction 模式时唯一的一次整页跳转。
   【修改注意点】本文件几乎被每个页面引用：改完必须同步递增引用页的 ?v= 参数，
   并递增 sw.js 的 CACHE_NAME，旧缓存才会整体换新；本轮只补注释，不改任何数值或开关。
   另请注意：文件旧头部说本脚本“挂上 site-system.css”，实际是由各页面静态 <link> 引入。
   ============================================================================ */
// ===== 全站公告栏配置（只改这一处；enabled:false 或 text 为空则不显示）=====
// id 改变后，之前点过关闭的人会重新看到公告；link/linkText 可选；pages: "all" 或 "home"。
// 字段原因：id 是公告版本号，也是浏览器记忆两件事的后缀——弹窗已读 mm_ann_modal_ack_<id>
// 与顶栏公告已关闭 mm_ann_closed_<id>，两把钥匙互不替代；改 id 等于当作新公告重新展示。
// pages:"home" 只允许 "/" 与 "/index.html" 展示，其它值（现用 "all"）视为全站。
// 这里只有 link/linkText 旧式单链接；site-shell.js 也支持新式 links:[{url,text}]，有 links 数组时优先。
// 这是 site-shell.js 读取 Firestore site_announcement/current 失败、被拒或非 2xx 时的静态回退。
// 如果线上文档能正常读到且 enabled 为 false 或 text 为空，就以线上文档为准不显示，不会退回来显示这份静态配置。
// 站长 Firebase Auth UID（用于前端入口显示判断；真正权限在 firestore.rules 的 isOwner() 强制）
// 注意：UID 只是公开标识，不是登录密码或令牌。前端据此决定“显示哪个入口”；
// 真正能否读写站长数据要由服务端安全规则检查已登录身份、邮箱验证状态与 UID。
// 改 UID 时要一起改 firestore.rules 的 isOwner()；login.js 与 js/owner-welcome.js 也会读取本全局。
window.SITE_OWNER_UID = "33IOWRVpxVVJ7G8j5YI3DWdUjUE2";

/* ===== 2026-12-26：全站统一的站长判定 + 按需加载 Firebase Auth =====
 * 背景：以前 site-shell 把「站长」入口无条件写给所有人、排行榜用可篡改的 localStorage 显示管理按钮；
 * 现在所有站长/管理入口默认隐藏，只有 Firebase 当前真实用户同时满足「UID 等于 SITE_OWNER_UID」且「emailVerified === true」
 * 才显示。这里只负责前端体验：真正权限仍由 Firestore 规则 isOwner() 与后台 maomao-admin-api 强制校验。
 * 为什么按需加载：绝大多数页面原来不引 Firebase；site-shell 等模块调用 onChange() 时，若页面已有 window.firebase 就复用，
 * 否则异步加载公开的 firebase-config.js 与官方 firebase-app/auth compat（仅公开 Web 配置，不含任何密钥）。
 * 加载失败/离线时所有订阅者保持“非站长”的隐藏状态，不抛未捕获异常，不影响页面公开内容。
 */
(function () {
  "use strict";
  var subscribers = [];
  var fb = null;
  var authUser = null;
  var ready = false;
  var scheduled = false;   // 自动排期只做一次
  var initTried = false;   // initSdk 单次尝试守卫，避免并发/重复 onAuthStateChanged
  var scriptLoads = {};    // src -> Promise<boolean>：同一 URL 只插入/等待一次（单例去重）
  var sdkPromise = null;   // 整条 SDK 引导链只跑一次

  var APP_SRC = "https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js";
  var AUTH_SRC = "https://www.gstatic.com/firebasejs/9.23.0/firebase-auth-compat.js";
  var CONFIG_SRC = "/firebase-config.js?v=2";

  /**
   * 全站唯一的站长用户判定：真实 Firebase User、UID 严格相等、邮箱已验证（true 布尔值），三者缺一不可。
   * Passkey 登录由后端签发同 UID 的 Custom Token 并显式写入 email_verified:true 自定义声明，
   * 因此这里继续用 user.emailVerified 判定；Firestore 规则另有 ownerPasskey 通道（仓库已改待发布）。
   * 修改判定口径时必须同时检查后端 isOwnerClaims、firestore.rules 的 isOwner() 与 owner/honeypot.js 兜底。
   */
  function isOwner(user) {
    return !!(user && window.SITE_OWNER_UID && user.uid === window.SITE_OWNER_UID && user.emailVerified === true);
  }

  /** 向所有订阅者广播当前状态；每个回调独立 try/catch，单个页面脚本出错不会影响其它入口或页面。 */
  function emit() {
    var owner = ready && isOwner(authUser);
    subscribers.slice().forEach(function (cb) {
      try { cb(owner, authUser); } catch (e) {}
    });
  }

  /** 某类脚本是否已加载：配置看 FIREBASE_CONFIG、app 看 firebase.apps 命名空间、auth 看 firebase.auth。 */
  function sdkReady(kind) {
    if (kind === "config") return !!window.FIREBASE_CONFIG;
    if (kind === "app") return !!(window.firebase && window.firebase.apps);
    if (kind === "auth") return !!(window.firebase && window.firebase.auth);
    return false;
  }

  /** 找页面里已有的静态 <script>（如首页/后台页面直接引入的 compat SDK 或 ../firebase-config.js），
      复用它的加载结果，避免 site-config 再插一遍造成重复请求。 */
  function findExistingScript(kind) {
    var scripts = document.querySelectorAll("script[src]");
    for (var i = 0; i < scripts.length; i++) {
      var src = scripts[i].getAttribute("src") || "";
      if (kind === "app" && /firebase-app-compat\.js(?:\?|$)/.test(src)) return scripts[i];
      if (kind === "auth" && /firebase-auth-compat\.js(?:\?|$)/.test(src)) return scripts[i];
      if (kind === "config" && /(?:^|\/)firebase-config\.js(?:\?|$)/.test(src)) return scripts[i];
    }
    return null;
  }

  /** 单例加载脚本：已有就绪直接 resolve(true)；已有未加载完的标签复用其 load/error；否则只插入一次。
      失败/超时 resolve(false)，绝不 reject，调用方保持隐藏状态，不影响页面公开内容。 */
  function loadScriptOnce(kind, src) {
    if (sdkReady(kind)) return Promise.resolve(true);
    var key = kind + "|" + src;
    if (scriptLoads[key]) return scriptLoads[key];
    scriptLoads[key] = new Promise(function (resolve) {
      var done = false;
      function finish(ok) { if (done) return; done = true; resolve(!!ok); }
      // 已有静态标签：只等它，不重复插；若它已加载完但全局还没出现，稍等一轮再由超时兜底。
      var existing = findExistingScript(kind);
      if (existing) {
        existing.addEventListener("load", function () { finish(sdkReady(kind) || true); }, { once: true });
        existing.addEventListener("error", function () { finish(false); }, { once: true });
        setTimeout(function () { finish(sdkReady(kind)); }, 8000);
        return;
      }
      var s;
      try {
        s = document.createElement("script");
        s.src = src;
        s.async = true;
        s.onload = function () { finish(sdkReady(kind) || true); };
        s.onerror = function () { finish(false); };
        (document.head || document.documentElement).appendChild(s);
      } catch (e) { finish(false); return; }
      setTimeout(function () { finish(sdkReady(kind)); }, 8000);
    });
    return scriptLoads[key];
  }

  /** 复用页面已有或刚加载的 SDK 并初始化一次 App；随后订阅认证状态，每次登录/退出/刷新令牌都重新广播。 */
  function initSdk() {
    if (fb || initTried) return;
    initTried = true;
    try {
      if (!window.firebase || !window.firebase.auth || !window.firebase.apps) { initTried = false; return; }
      if (!window.firebase.apps.length) {
        if (!window.FIREBASE_CONFIG) { initTried = false; return; }
        window.firebase.initializeApp(window.FIREBASE_CONFIG);
      }
      fb = window.firebase;
      var auth = fb.auth();
      authUser = auth.currentUser || null;
      auth.onAuthStateChanged(function (user) {
        authUser = user || null;
        ready = true;
        emit();
      });
    } catch (e) { fb = null; initTried = false; }
  }

  /** 按需引导 SDK（单例 Promise）：先公开配置，再 app，再 auth；页面已静态引入的直接复用，不重复请求。 */
  function loadSdk() {
    if (sdkPromise) return sdkPromise;
    sdkPromise = loadScriptOnce("config", CONFIG_SRC)
      .then(function (ok) { return ok ? (sdkReady("app") ? true : loadScriptOnce("app", APP_SRC)) : false; })
      .then(function (ok) { return ok ? (sdkReady("auth") ? true : loadScriptOnce("auth", AUTH_SRC)) : false; })
      .then(function (ok) {
        if (ok && sdkReady("auth")) { initSdk(); return true; }
        return false;
      })
      .catch(function () { return false; });
    return sdkPromise;
  }

  /** 省流量 / 极慢网络：不自动拉 Firebase SDK（约 100KB+），等用户明确交互或站长相关页面显式调用 ensure()。 */
  function isDataSaver() {
    try {
      var c = navigator.connection;
      if (c && (c.saveData === true || /(^|-)2g$/.test(String(c.effectiveType || "")))) return true;
      if (window.matchMedia && window.matchMedia("(prefers-reduced-data: reduce)").matches) return true;
    } catch (e) {}
    return false;
  }

  /** 首屏之后空闲再加载：load 事件 + 800ms 延迟 + requestIdleCallback（含 1500ms 兜底）。
      后台标签延后到可见；省流量/慢网等第一次交互。保证不抢首屏带宽、不阻塞加载。 */
  function scheduleSdkLoad() {
    if (scheduled) return;
    scheduled = true;
    function waitVisibleThen(fn) {
      if (document.visibilityState !== "hidden") { fn(); return; }
      function onVis() {
        if (document.visibilityState === "hidden") return;
        document.removeEventListener("visibilitychange", onVis);
        fn();
      }
      document.addEventListener("visibilitychange", onVis);
    }
    function waitInteraction() {
      var evs = ["pointerdown", "keydown", "touchstart"];
      function once() {
        evs.forEach(function (ev) { try { window.removeEventListener(ev, once, true); } catch (e) {} });
        loadSdk();
      }
      evs.forEach(function (ev) { try { window.addEventListener(ev, once, { capture: true, passive: true, once: false }); } catch (e) {} });
    }
    function go() {
      waitVisibleThen(function () {
        if (isDataSaver()) { waitInteraction(); return; }
        if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(function () { loadSdk(); }, { timeout: 1500 });
        else setTimeout(loadSdk, 300);
      });
    }
    if (document.readyState === "complete") setTimeout(go, 800);
    else window.addEventListener("load", function () { setTimeout(go, 800); }, { once: true });
  }

  window.MMOwner = {
    /** 纯函数判定：传入 Firebase User 或 null，返回是否真实站长；不读缓存、不认昵称/邮箱。 */
    isOwner: isOwner,
    /**
     * 订阅站长身份：回调参数 (isOwner:boolean, user:FirebaseUser|null)，认证状态每次变化都会调用。
     * 首次订阅时按需（load 后空闲）加载 SDK 并读取当前会话；返回取消订阅函数，方便测试或组件卸载。
     */
    onChange: function (cb) {
      if (typeof cb !== "function") return function () {};
      subscribers.push(cb);
      if (ready) { try { cb(isOwner(authUser), authUser); } catch (e) {} }
      else scheduleSdkLoad();
      return function () { var i = subscribers.indexOf(cb); if (i >= 0) subscribers.splice(i, 1); };
    },
    /** 显式需要登录态（如站长后台/登录入口）时立即加载 SDK；返回 Promise<boolean>，失败静默 false。 */
    ensure: function () { return loadSdk(); }
  };
})();

window.SITE_ANNOUNCEMENT = {
  // 2026-12-29 第二阶段上线公告：与 Firestore site_announcement/current 保持同一份（同 id/text/pages/links）。
  // 新 id 让曾经关闭过旧公告的访客也重新看到；旧“博客开张”不再作为任何回退。
  // /games/ 页面按既定红线不请求 Firestore（保证免登录联机零 Firebase 请求），使用本静态回退；
  // 首页及其他非游戏页优先读 Firestore，读不到/离线时回退到这里。站长若更新 Firestore 公告，请同步更新此对象并 bump 本文件 ?v=。
  // 文案中的完整 URL 直接展示并由 site-shell 变成可点击链接（不重复追加）；links 里也保存完整 URL 供详情弹窗使用。
  id: "games-online-launch-20261229",
  enabled: true,
  text: "新游戏上了：飞行棋（4 人）、大富翁（8 人）、军旗、中国象棋。国际象棋、五子棋、围棋、井字棋（消失版）也都支持联机了，免登录，进游戏点“联机”，开房把联机码发给朋友，或者输码进房；想登账号也行。游戏大厅：https://maomaowang.top/games.html",
  pages: "all",
  links: [
    { url: "https://maomaowang.top/games.html", text: "游戏大厅" }
  ]
};
// 从这里到文件末尾是一个 IIFE：包住 SITE_MODE、isLocal、mode 等局部变量，
// 只把需要给页面/样式消费的结果写到 window 或 html 属性上，避免和别的脚本重名。
(function () {
  "use strict";

  // ★★★ 全站唯一开关：'auto' | 'live' | 'construction' ★★★
  // 2026-12-24 正式上线：固定为 "live"（线上不再跳施工页）。
  // 以后要重新开启施工：把这里改回 "construction"（强制施工页）或 "auto"（本地 live、线上 construction）；
  // 所有施工相关文件（construction.html、site-pages.css 的 .mm-progress 进度条样式、施工开关）都保留，无需删除。
  var SITE_MODE = "live";

  // 施工页的站点绝对路径；下面 location.replace 跳去的地方。
  var CONSTRUCTION_PAGE = "/construction.html";
  // location.hostname 只有主机名（不含端口、协议、路径），下面用它判断是不是本机/局域网。
  var host = location.hostname;

  // 本地预览环境判断：只认本机 / 私有局域网 / file:，其它（含 GitHub Pages）一律算线上
  // 逐项看：localhost、127.0.0.1、0.0.0.0、[::1] 是本机回环；
  // 10.*、192.168.*、172.16.*–172.31.* 是私有局域网 IPv4 段；file: 是直接打开本地文件。
  // 这些只是按地址字面做环境判断，便于 auto 模式预览，不是权限或安全边界。
  var isLocal =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "[::1]" ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    location.protocol === "file:";

  // auto 才按环境推断；写死 live 或 construction 时不再看 isLocal。
  var mode = SITE_MODE === "auto" ? (isLocal ? "live" : "construction") : SITE_MODE;

  // 仅本地允许用 ?mm_mode=construction / live 临时预览另一种模式（线上不接受参数覆盖）
  // 把覆盖限制在 isLocal 内，是为了线上访客不能改一个 URL 参数就绕过施工开关。
  if (isLocal) {
    try {
      var qm = new URLSearchParams(location.search).get("mm_mode");
      if (qm === "live" || qm === "construction") mode = qm;
    } catch (e) { /* 旧浏览器没有 URLSearchParams 时忽略 */ }
  }

  // 对外只公布解析后的 mode（一定是 live 或 construction，不会是 auto）和 isLocal。
  // data-site-mode 供样式/排查读取；window.SITE_MODE 供页脚等脚本显示当前模式。
  window.SITE_MODE = mode;
  window.SITE_IS_LOCAL = isLocal;
  document.documentElement.setAttribute("data-site-mode", mode);

  // ===== 主题：默认深色 + 尽早定好首帧（2026-12-26 改）=====
  // 新约定：只有用户明确保存过 "light" 才是浅色；没保存、读到其它值或 localStorage 不可用
  // 一律按默认深色。这里在 <head> 同步执行，所以 html[data-theme] / color-scheme 在首屏
  // 绘制前就生效；每个页面 <body> 开头还有一行极早的内联脚本，会把 dark-mode 同步给旧样式。
  // 旧页面大量使用 body.dark-mode 选择器，新组件认 html[data-theme] 与 body.dark-mode；
  // 两套都由本文件统一维护，页面自己的脚本只需调用 window.MMTheme，不要再各写一套默认色。
  var rootThemeEl = document.documentElement;
  /** 读取保存的主题；隐私模式/禁用存储时抛错，按“没有偏好（默认深色）”处理。 */
  function mmReadTheme() {
    try { return localStorage.getItem("theme"); } catch (e) { return null; }
  }
  /** 把主题同步到 html 属性、原生控件配色（color-scheme）与浏览器地址栏颜色（theme-color）。 */
  function mmSyncThemeColorAndScheme(dark) {
    rootThemeEl.setAttribute("data-theme", dark ? "dark" : "light");
    // 直接写内联 style：在样式表加载前就让滚动条、表单控件等原生 UI 与主题一致。
    rootThemeEl.style.colorScheme = dark ? "dark" : "light";
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    var color = dark ? "#15121C" : "#F4F1F9"; // 与 site-system.css 的 --mm-bg 两套底色一致
    if (metas.length) {
      for (var mi = 0; mi < metas.length; mi++) metas[mi].setAttribute("content", color);
    } else if (document.head && document.readyState !== "loading") {
      // 页面没写 theme-color 时由脚本补一个；解析中先不补，等 DOMContentLoaded 再补，避免与后面的静态标签重复。
      var m = document.createElement("meta");
      m.setAttribute("name", "theme-color");
      m.setAttribute("content", color);
      document.head.appendChild(m);
    }
  }
  /**
   * 应用主题到 DOM（不写 localStorage）。body 尚未解析时只设 html 属性，body 的 dark-mode
   * 由 <body> 开头那行同步脚本负责；用户点击切换时 body 已存在，会同时切换 body.dark-mode。
   */
  function mmApplyTheme(dark) {
    var isDark = !!dark;
    mmSyncThemeColorAndScheme(isDark);
    if (document.body) {
      try { document.body.classList.toggle("dark-mode", isDark); } catch (e) { /* 极端旧浏览器忽略 */ }
    }
  }
  var initialDarkTheme = mmReadTheme() !== "light";
  mmApplyTheme(initialDarkTheme);
  // 样式表还没到达前，<html> 默认是浏览器白底；先用与主题一致的内联底色兜住下载等待期，
  // 避免慢网/新访客看到白屏一闪。DOMContentLoaded 时移除，把背景交回各页面自己的 CSS
  //（太阳系/塔防等有自己的深色场景底色，不能被这个临时值长期覆盖）。
  try { rootThemeEl.style.backgroundColor = initialDarkTheme ? "#15121C" : "#F4F1F9"; } catch (e) {}
  // 首帧防白兜底：<body> 刚被解析出来、但 body 开头那行 dark-mode 同步脚本还没执行的极短间隙里，
  // 有些旧页面自身的浅色底（如 #f5f5f5）可能先画一帧。这里在 head 里提前放一条只在“深色但 body
  // 还没拿到 dark-mode”时命中的兜底底色；同步脚本一加类它就失效，页面自己的深色样式立即接管。
  try {
    var firstPaintGuard = document.createElement("style");
    firstPaintGuard.id = "mm-first-paint-guard";
    firstPaintGuard.textContent = 'html[data-theme="dark"] body:not(.dark-mode){background-color:#121212 !important;color:#eee !important;}';
    (document.head || document.documentElement).appendChild(firstPaintGuard);
  } catch (e) { /* 极旧浏览器忽略：body 同步脚本仍会加 dark-mode */ }
  // DOM 解析完后 head 里的静态 theme-color 才全部就位，再同步一次它们的颜色与 body.dark-mode。
  document.addEventListener("DOMContentLoaded", function () {
    mmApplyTheme(rootThemeEl.getAttribute("data-theme") !== "light");
    // 样式表已可用：撤掉首帧防白的临时内联底色，让各页面 CSS 的 html/body 背景接管。
    try { rootThemeEl.style.backgroundColor = ""; } catch (e) {}
  }, { once: true });
  // 全站共享主题助手：main.js（首页按钮）、site-shell.js（其它页面按钮）与各页面脚本都调用它。
  // remember(dark) 才会写入显式偏好（"dark"/"light"）；清除该键后刷新即回到默认深色。
  window.MMTheme = {
    /** 当前是否深色（以 html[data-theme] 为准）。 */
    isDark: function () { return rootThemeEl.getAttribute("data-theme") !== "light"; },
    /** 读取已保存的原始值；没有保存返回 null。 */
    read: function () { return mmReadTheme(); },
    /** 只改 DOM，不写存储（用于按已有偏好恢复界面）。 */
    apply: function (dark) { mmApplyTheme(!!dark); },
    /** 用户手动选择：写显式偏好并立即应用（记住浅色/深色）。 */
    remember: function (dark) {
      var isDark = !!dark;
      mmApplyTheme(isDark);
      try { localStorage.setItem("theme", isDark ? "dark" : "light"); } catch (e) { /* 存不了也允许本次切换 */ }
    },
    /** 在深/浅之间翻转并记住结果；返回切换后是否深色。 */
    toggle: function () {
      var next = rootThemeEl.getAttribute("data-theme") === "light";
      this.remember(next);
      return next;
    }
  };

  // 施工模式：除施工页自己以外全部跳走（唯一跳转点）
  // 正则 /\/construction\.html?$/ 匹配路径以 /construction.html 或 /construction.htm 结尾，
  // 防止施工页再次跳向自己形成死循环；只认根路径形式，不模糊匹配带 construction 的其它名字。
  // location.replace 替换当前历史条目而不是新增，访客点浏览器的“返回”不会又被弹回施工页。
  if (mode === "construction" && !/\/construction\.html?$/.test(location.pathname)) {
    location.replace(CONSTRUCTION_PAGE);
    return;
  }

  // 共享设计系统 site-system.css 由每个页面的 <head> 静态引入（放在旧样式之后、页面布局之前）
  // 澄清：本文件实际不创建 <link>、不加载样式；旧文件头里“自动挂上 site-system.css”是历史说法，
  // 现在以页面静态引入为准。不要把这段说明当作遗漏而擅自新增注入逻辑。

  // ===== 跨文档 View Transitions 渐进增强（2026-12-26 新增）=====
  // 支持的浏览器（Chrome 126+ 等有 PageRevealEvent 的）：由这里注入最小样式
  //   @view-transition { navigation: auto; }
  // 让同源整页跳转/后退前进由浏览器原生做快照过渡：旧画面淡出微移、新画面从下方淡入，
  // 共享顶栏/页脚用命名组保持稳定（动画定义在 site-system.css 末尾）。
  // 不支持的浏览器：这里不注入任何东西，js/mm-transitions.js 走原来的 JS 淡出→导航→CSS 淡入。
  // 减弱动效：不启用原生过渡，直接导航（避免快照动画）；个别浏览器若在加载后才切减弱动效，
  //   site-system.css 里的 reduced-motion 规则也会把快照动画关闭。
  // 调试/回退开关：页面加载前设 window.MM_FORCE_PAGE_FADE = true 可强制使用 JS 淡入淡出基础方案。
  var mmNativeVT = false;
  try {
    mmNativeVT = !window.MM_FORCE_PAGE_FADE &&
      ("onpagereveal" in window) &&
      !!(window.CSS && CSS.supports && CSS.supports("view-transition-name: none"));
    if (mmNativeVT && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      mmNativeVT = false; // 减弱动效：不启用原生快照过渡；mm-transitions.js 也会直接放行链接
    }
  } catch (e) { mmNativeVT = false; }
  window.MMTransitionMode = { nativeViewTransitions: mmNativeVT };
  if (mmNativeVT) {
    try {
      var vtOptIn = document.createElement("style");
      vtOptIn.id = "mm-view-transition-optin";
      vtOptIn.textContent = "@view-transition { navigation: auto; }";
      (document.head || document.documentElement).appendChild(vtOptIn);
      // 新页面是被原生 View Transition 带进来的（pagereveal 带 viewTransition）时，给 <html> 记一个类：
      // site-system.css 会因此取消新页本地的 mmPageIn 动画，避免“原生快照过渡播完又淡入一次”的双重动画；
      // 同时清掉可能残留的离场/点击预览类（极少数后退缓存恢复场景）。直接输入地址/刷新不触发这个分支，
      // 仍由 mmPageIn 做轻柔进入。
      window.addEventListener("pagereveal", function (ev) {
        if (ev && ev.viewTransition) {
          try {
            var vt = ev.viewTransition;
            rootThemeEl.classList.add("mm-vt-arrived");
            rootThemeEl.classList.remove("mm-vt-preleave", "mm-leaving");
            if (window.MMTransitionMode) window.MMTransitionMode.arrivedByViewTransition = true;
            // 浏览器可能因为视口尺寸变化（手机地址栏伸缩/旋转/调试模拟）或用户操作中止快照过渡。
            // ViewTransition.ready / finished 被中止时会以 InvalidStateError/AbortError reject；不接住就会在
            // 控制台留下未处理异常。这里静默接住，并移除 .mm-vt-arrived 让新页重新启用基础 mmPageIn 淡入，
            // 画面不会卡在半透明，也不会白白没有进入动画。
            var fallbackToPageIn = function () {
              try {
                rootThemeEl.classList.remove("mm-vt-arrived");
                if (window.MMTransitionMode) window.MMTransitionMode.arrivedByViewTransition = false;
              } catch (e) { /* ignore */ }
            };
            if (vt.ready && typeof vt.ready.catch === "function") vt.ready.catch(fallbackToPageIn);
            if (vt.finished && typeof vt.finished.catch === "function") vt.finished.catch(fallbackToPageIn);
            if (vt.updateCallbackDone && typeof vt.updateCallbackDone.catch === "function") vt.updateCallbackDone.catch(function () {});
          } catch (e) { /* ignore */ }
        }
      });
      // 旧页面一侧的 ViewTransition 也可能因同样的原因被中止；同样接住它的 Promise 拒绝，避免旧控制台报错。
      window.addEventListener("pageswap", function (ev) {
        if (!ev || !ev.viewTransition) return;
        try {
          var oldVt = ev.viewTransition;
          if (oldVt.ready && typeof oldVt.ready.catch === "function") oldVt.ready.catch(function () {});
          if (oldVt.finished && typeof oldVt.finished.catch === "function") oldVt.finished.catch(function () {});
          if (oldVt.updateCallbackDone && typeof oldVt.updateCallbackDone.catch === "function") oldVt.updateCallbackDone.catch(function () {});
        } catch (e) { /* ignore */ }
      });
    } catch (e) { window.MMTransitionMode.nativeViewTransitions = false; }
  }

  // 全站界面过渡（2026-12-26）：所有页面都在 <head> 先加载本文件，所以由这里统一下发共享过渡脚本，
  // 不必逐页加 <script>。它负责站内跳转的淡出拦截和 window.MMTransition 内容切换助手；
  // 整页淡入由 site-system.css 的 mmPageIn 动画独立完成，即使本脚本加载失败也不影响页面可见可用。
  // 2026-12-29 第十一轮：不再在 <head> 解析期立刻插入（会与首屏 CSS/字体/图片抢带宽）。
  // 改为 load 后第一个空闲帧再加载；后台标签延后到可见；省流量/慢网等第一次交互。
  // 这期间用户的站内点击直接走浏览器默认整页跳转；各页面在调用 window.MMTransition 前已判空/降级，不破坏功能。
  (function () {
    var loaded = false;
    function loadTransitions() {
      if (loaded) return;
      loaded = true;
      try {
        var s = document.createElement("script");
        s.src = "/js/mm-transitions.js?v=5";
        s.async = true;
        (document.head || document.documentElement).appendChild(s);
      } catch (e) { /* 过渡脚本不可用时页面仍可正常使用（无淡出/内容切换动画） */ }
    }
    function dataSaver() {
      try {
        var c = navigator.connection;
        if (c && (c.saveData === true || /(^|-)2g$/.test(String(c.effectiveType || "")))) return true;
        if (window.matchMedia && window.matchMedia("(prefers-reduced-data: reduce)").matches) return true;
      } catch (e) {}
      return false;
    }
    function waitInteraction() {
      var evs = ["pointerdown", "keydown", "touchstart"];
      function once() {
        evs.forEach(function (ev) { try { window.removeEventListener(ev, once, true); } catch (e) {} });
        loadTransitions();
      }
      evs.forEach(function (ev) { try { window.addEventListener(ev, once, { capture: true, passive: true }); } catch (e) {} });
    }
    function schedule() {
      if (document.visibilityState === "hidden") {
        function onVis() {
          if (document.visibilityState === "hidden") return;
          document.removeEventListener("visibilitychange", onVis);
          setTimeout(schedule, 0);
        }
        document.addEventListener("visibilitychange", onVis);
        return;
      }
      if (dataSaver()) { waitInteraction(); return; }
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(loadTransitions, { timeout: 1200 });
      else setTimeout(loadTransitions, 200);
    }
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
  })();
})();

/* ===== 2026-12-28：全站公开页面访问日志加载器 =====
 * 站点所有公开页面都同步加载本文件；这里只在非后台路径动态插入 /visit-log.js?v=2（async，不阻塞首屏）。
 * /owner/ 与 /old-admin/ 是站长后台/诱饵后台，不加载采集脚本；采集脚本自身也会再次按路径兜底跳过。
 * 使用动态插入而不是改 70 多个 HTML，是为了让以后新生成的博客/动态页也能自动带上访问日志。
 * 2026-12-29 第十一轮：旧实现解析到文件末尾就立刻插入 <script>，会与首屏图片/样式抢连接；
 * 改为 load 之后空闲才加载；后台标签延后到可见；页面始终隐藏/未展示则不加载（不记录）。采集仍由 visit-log.js 发一次。
 */
(function () {
  "use strict";
  try {
    var p = location.pathname || "/";
    if (/^\/(?:owner|old-admin)(?:\/|$)/.test(p)) return; // 后台页面不记录
    var started = false;
    function loadVisitLog() {
      if (started) return;
      started = true;
      if (document.querySelector("script[data-mm-visit-log]")) return; // 防止重复插入
      var s = document.createElement("script");
      s.src = "/visit-log.js?v=2";
      s.async = true;
      s.setAttribute("data-mm-visit-log", "");
      (document.head || document.documentElement).appendChild(s);
    }
    function schedule() {
      if (document.visibilityState === "hidden") {
        function onVis() {
          if (document.visibilityState === "hidden") return;
          document.removeEventListener("visibilitychange", onVis);
          setTimeout(schedule, 0);
        }
        document.addEventListener("visibilitychange", onVis);
        return;
      }
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(loadVisitLog, { timeout: 1800 });
      else setTimeout(loadVisitLog, 900);
    }
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
  } catch (e) {}
})();
