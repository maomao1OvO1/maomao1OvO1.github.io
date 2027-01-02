/* ============================================================================
 * 文件：js/mm-transitions.js —— 全站界面过渡与站内跳转加载遮罩。
 * 加载方：site-config.js 在页面 load 后空闲时动态注入；页面内联脚本/共享脚本交互时使用 window.MMTransition（先判空）。
 * 功能：1) 进页 mmPageIn（opacity .86→1，300ms，见 site-system.css）；
 *   2) 站内跳转：拦截普通左键站内链接，立即显示全屏遮罩 #mm-page-loader（中央 /assets/gif/page-loader.gif?v=2，288×288 高清源图按 96px 显示），
 *      按 nativeViewTransitions() 给 <html> 加 .mm-vt-preleave 或 .mm-leaving，显示遮罩后经一次 requestAnimationFrame 让出一帧绘制，下一帧立即导航（无固定延迟）；旧页与遮罩保持到新页接管；
 *   3) 页面内内容切换：window.MMTransition.swap/fadeIn/fadeOut（.mm-swap-* 与 .mm-fade-*）；减弱动效时不拦截、不建遮罩。
 * 依赖：site-system.css 的 .mm-leaving、.mm-vt-preleave、.mm-swap-*、.mm-fade-* 与 @keyframes；页面加载 GIF；
 *       window.MM_FORCE_PAGE_FADE=true 可强制基础淡出方案；window.MMTransitionMode.nativeViewTransitions 由 site-config.js 探测。
 * 修改注意：不设固定延迟，显示遮罩后只等一次 rAF 让出一帧绘制即导航；clearLeaving() 在 pageshow/popstate/Esc/1.8 秒兜底隐藏遮罩、进度条、清 pending，并清 .mm-leaving/.mm-vt-preleave。
 *   只拦截普通左键、无修饰键、无 download、非新窗口、同源、非同页锚点/同页查询的 <a>；hash 锚点、javascript:/mailto:/tel:/sms:、
 *   外链与按钮交回浏览器/页面处理。改本文件后同步递增 site-config.js 的页面引用 ?v=、其内 mm-transitions.js 的 ?v= 与 sw.js 的 CACHE_NAME/CORE_ASSETS。
 * ========================================================================== */
(function () {
  "use strict";
  if (window.MMTransition && window.MMTransition.__mmTransitionsLoaded) return;

  var root = document.documentElement;
  var reduceQuery = null;
  try { reduceQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null; } catch (e) { reduceQuery = null; }
  /** 当前是否开启了系统/浏览器的“减弱动效”；没有 matchMedia 的旧浏览器当作未开启。 */
  function reduced() { return !!(reduceQuery && reduceQuery.matches); }
  /**
   * 当前是否由浏览器原生跨文档 View Transitions 接管整页过渡。
   * 优先读 site-config.js 在 <head> 里的探测结果（它还决定了是否注入 @view-transition）；
   * 若本文件被单独加载/旧缓存没有该结果，则按同样的能力检测兜底。强制回退开关见文件头。
   */
  function nativeViewTransitions() {
    try {
      if (window.MMTransitionMode) return !!window.MMTransitionMode.nativeViewTransitions;
      return !window.MM_FORCE_PAGE_FADE && ("onpagereveal" in window) &&
        !!(window.CSS && CSS.supports && CSS.supports("view-transition-name: none")) && !reduced();
    } catch (e) { return false; }
  }

  /* ------------------------------------------------------------------------
   * 一、整页离场反馈（站内普通链接点击）
   * 无固定延迟：阻止默认导航并显示遮罩/进度条、加对应离场类后，只请求一次 requestAnimationFrame
   * 让浏览器画出遮罩，下一帧立即导航；不等待 CSS 淡出结束，也不设置最小展示时长。
   * ---------------------------------------------------------------------- */
  var leaving = false;
  var leaveRaf = 0;
  var leaveWatchdog = 0;
  var originHref = location.href;

  /* ------------------------------------------------------------------------
   * 一·五、站内跳转顶部进度条（2026-12-29 第十一轮）
   * 目标：点击站内链接后立刻有反馈，上一页外壳继续保留到新页接管；进度条自身不额外延迟导航、不双页叠着。
   * 做法：点击时记 sessionStorage 的 mm_nav_pending，并在 120ms 后（快速加载不闪）在页面顶部显示 3px 渐变进度条；
   *   新文档的 mm-transitions 启动时读到 pending 就在加载期间继续显示同一条，load/pageshow 后收起。
   *   进度条由本文件注入最小样式（不依赖 site-skeleton.css，全站每页可用）；减弱动效时不显示动画进度条。
   * 兜底：6 秒后仍在本页（导航被取消/下载失败）自动收起并清掉 pending，不会卡住或挡住点击（pointer-events:none）。
   * ---------------------------------------------------------------------- */
  var NAV_PENDING_KEY = "mm_nav_pending";
  var NAV_PROGRESS_DELAY = 120;
  var navBar = null;
  var navBarTimer = 0;
  var navBarWatchdog = 0;
  var navBarHideTimer = 0;
  /** 注入进度条最小样式（只插一次；class 名与 site-skeleton.css 的同款规则一致）。 */
  function ensureNavStyle() {
    try {
      if (document.getElementById("mm-nav-progress-style")) return;
      var st = document.createElement("style");
      st.id = "mm-nav-progress-style";
      st.textContent = ".mm-nav-progress{position:fixed;z-index:2147483000;top:0;left:0;right:0;height:3px;background:transparent;pointer-events:none}" +
        ".mm-nav-progress[hidden]{display:none!important}" +
        ".mm-nav-progress::after{content:\"\";position:absolute;inset:0;transform-origin:left center;transform:scaleX(.08);background:linear-gradient(90deg,#b79cff,#8a63e8,#d9c8ff);animation:mmNavProgress 1.6s cubic-bezier(.2,.7,.3,1) forwards;box-shadow:0 0 10px rgba(150,110,240,.55)}" +
        "@keyframes mmNavProgress{0%{transform:scaleX(.08)}55%{transform:scaleX(.72)}100%{transform:scaleX(.92)}}" +
        "@media (prefers-reduced-motion: reduce){.mm-nav-progress::after{animation:none;transform:scaleX(.7)}}";
      (document.head || document.documentElement).appendChild(st);
    } catch (e) { /* 样式注入失败不影响导航 */ }
  }
  /**
   * 懒创建进度条节点（挂在 <html> 下，与加载遮罩同级）：避免 .mm-leaving 给 body 的 transform/opacity
   * 把顶部进度条带出视口或变淡，同时 z-index 2147483000 保持在遮罩 2147482990 上方；aria-hidden 纯装饰，不接收焦点。
   */
  function ensureNavBar() {
    if (navBar && navBar.parentNode) return navBar;
    ensureNavStyle();
    var bar = document.createElement("div");
    bar.className = "mm-nav-progress";
    bar.setAttribute("aria-hidden", "true");
    bar.setAttribute("data-mm-nav-progress", "1");
    bar.hidden = true;
    (document.documentElement || document.body).appendChild(bar);
    navBar = bar;
    return bar;
  }
  /** 记下“本次站内跳转尚未完成”，新页面启动时据此在加载期间显示进度条。 */
  function rememberNav() {
    try { sessionStorage.setItem(NAV_PENDING_KEY, String(Date.now())); } catch (e) { /* 隐私模式等不可写：仅影响跨页进度条 */ }
  }
  function clearPendingNav() {
    try { sessionStorage.removeItem(NAV_PENDING_KEY); } catch (e) { /* ignore */ }
  }
  /** 读取并清除 pending；只在 6 秒内有效，避免旧标记让之后的普通加载无故显示进度条。 */
  function consumePendingNav() {
    try {
      var raw = sessionStorage.getItem(NAV_PENDING_KEY);
      if (!raw) return false;
      sessionStorage.removeItem(NAV_PENDING_KEY);
      var t = Number(raw);
      return isFinite(t) && Date.now() - t >= 0 && Date.now() - t < 6000;
    } catch (e) { return false; }
  }
  /** 立即显示进度条（不创建定时器）。 */
  function showNavBarNow() {
    var bar = ensureNavBar();
    if (navBarHideTimer) { clearTimeout(navBarHideTimer); navBarHideTimer = 0; }
    bar.hidden = false;
  }
  /** 延迟 120ms 显示进度条：快速加载/秒开在延迟内完成就直接隐藏，不会闪。 */
  function showNavProgress() {
    if (reduced()) return;
    if (navBarTimer) return;
    if (navBar && !navBar.hidden) return;
    navBarTimer = setTimeout(function () {
      navBarTimer = 0;
      showNavBarNow();
    }, NAV_PROGRESS_DELAY);
    if (navBarWatchdog) clearTimeout(navBarWatchdog);
    navBarWatchdog = setTimeout(function () {
      navBarWatchdog = 0;
      hideNavProgress();
      clearPendingNav();
    }, 6000);
  }
  /** 收起进度条（加载完成/pageshow/导航取消）；不删除节点，避免重复创建。 */
  function hideNavProgress() {
    if (navBarTimer) { clearTimeout(navBarTimer); navBarTimer = 0; }
    if (navBarWatchdog) { clearTimeout(navBarWatchdog); navBarWatchdog = 0; }
    if (navBarHideTimer) { clearTimeout(navBarHideTimer); navBarHideTimer = 0; }
    if (navBar) navBar.hidden = true;
  }

  /* ------------------------------------------------------------------------
   * 一·五·二、全屏页面加载遮罩（#mm-page-loader）
   * 站内普通链接点击后立即显示：夜紫半透明遮罩 + 中央 288×288 高清 GIF 按 96px 显示（≤520px 时 80×80）。
   * 样式只注入一次，节点懒创建并复用；挂在 <html> 下，避免受 .mm-leaving 对 body 的 opacity/transform 影响。
   * 顶部 3px 进度条 z-index 2147483000 高于遮罩 2147482990，保持显示在其上方。
   * 减弱动效（prefers-reduced-motion）下不创建节点、不延迟导航；脚本加载后预取 GIF，首次跳转可立即显示。
   * ---------------------------------------------------------------------- */
  var PAGE_LOADER_SRC = "/assets/gif/page-loader.gif?v=2";
  var pageLoaderEl = null;
  var pageLoaderPrefetch = null;
  /** 注入加载遮罩最小样式（只插一次；[hidden] 强制 display:none，避免被 display:flex 覆盖）。 */
  function ensurePageLoaderStyle() {
    try {
      if (document.getElementById("mm-page-loader-style")) return;
      var st = document.createElement("style");
      st.id = "mm-page-loader-style";
      st.textContent = ".mm-page-loader{position:fixed;inset:0;z-index:2147482990;display:flex;align-items:center;justify-content:center;" +
        "background:rgba(21,18,28,.76);-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px)}" +
        ".mm-page-loader[hidden]{display:none!important}" +
        ".mm-page-loader img{display:block;width:96px;height:96px;max-width:none;filter:drop-shadow(0 6px 16px rgba(10,7,20,.32))}" +
        ".mm-page-loader-text{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0}" +
        "@media (max-width:520px){.mm-page-loader img{width:80px;height:80px}}";
      (document.head || document.documentElement).appendChild(st);
    } catch (e) { /* 样式注入失败时仍可由浏览器默认显示图片与文字 */ }
  }
  /**
   * 懒创建并复用全屏加载遮罩节点：role=status + aria-live=polite + aria-label，GIF 为装饰（alt 空），
   * 隐藏文字「页面加载中」供读屏读取。返回遮罩元素；节点挂在 <html> 下，固定定位覆盖顶栏/抽屉/页面内容。
   */
  function ensurePageLoader() {
    if (pageLoaderEl && pageLoaderEl.parentNode) return pageLoaderEl;
    ensurePageLoaderStyle();
    var el = document.createElement("div");
    el.id = "mm-page-loader";
    el.className = "mm-page-loader";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.setAttribute("aria-label", "页面加载中");
    el.setAttribute("data-mm-page-loader", "1");
    el.hidden = true;
    var img = document.createElement("img");
    img.src = PAGE_LOADER_SRC;
    img.alt = "";
    img.width = 96;
    img.height = 96;
    img.setAttribute("aria-hidden", "true");
    img.setAttribute("draggable", "false");
    img.setAttribute("decoding", "sync");
    el.appendChild(img);
    var text = document.createElement("span");
    text.className = "mm-page-loader-text";
    text.textContent = "页面加载中";
    el.appendChild(text);
    // 挂在 <html> 下：.mm-leaving / .mm-vt-preleave 会让 body 变淡或上移，挂 body 内会把遮罩一起变淡并露出边缘。
    (document.documentElement || document.body).appendChild(el);
    pageLoaderEl = el;
    return el;
  }
  /** 立即显示全屏加载遮罩（懒创建、复用节点，并触发一次布局）；不负责导航调度，点击流程在显示后只等一次 rAF 即导航。 */
  function showPageLoader() {
    try {
      var el = ensurePageLoader();
      el.hidden = false;
      void el.offsetWidth;
    } catch (e) { /* 遮罩失败不阻断导航 */ }
  }
  /** 隐藏加载遮罩但不删除节点，保留给下一次站内跳转复用；clearLeaving 与 Esc 都会调用。 */
  function hidePageLoader() {
    if (pageLoaderEl) pageLoaderEl.hidden = true;
  }
  /** 预取加载 GIF（脚本加载后调用一次，保持 Image 引用避免被回收）；减弱动效下不下载，首次显示时按需加载。 */
  function prefetchPageLoader() {
    if (reduced()) return;
    try {
      var img = new Image();
      img.src = PAGE_LOADER_SRC;
      pageLoaderPrefetch = img;
    } catch (e) { /* 预取失败时首次跳转仍会正常请求图片 */ }
  }
  /** 清理离场状态：隐藏加载遮罩与进度条、清除 pending、恢复页面可点可见、取消待执行的离场帧/兜底定时器；pageshow/popstate/Esc/1.8 秒兜底都会调用。 */
  function clearLeaving() {
    leaving = false;
    if (leaveRaf) {
      if (window.cancelAnimationFrame) window.cancelAnimationFrame(leaveRaf);
      leaveRaf = 0;
    }
    if (leaveWatchdog) { clearTimeout(leaveWatchdog); leaveWatchdog = 0; }
    try { root.classList.remove("mm-vt-preleave"); } catch (e) { /* ignore */ }
    try { root.classList.remove("mm-leaving"); } catch (e) { /* ignore */ }
    hidePageLoader();
    hideNavProgress();
    clearPendingNav();
    originHref = location.href;
  }
  // bfcache（浏览器后退/前进直接恢复内存里的旧页面）或普通加载完成时，必须清掉 mm-leaving，避免停在透明。
  window.addEventListener("pageshow", clearLeaving);
  window.addEventListener("popstate", clearLeaving);
  document.addEventListener("keydown", function (e) {
    // 键盘触发导航时用户可能按 Alt+←/→ 等浏览器快捷键：本文件不拦截这些组合；Esc 可取消未完成的离场。
    if (e.key === "Escape" && (leaving || (pageLoaderEl && !pageLoaderEl.hidden))) {
      clearLeaving();
      clearPendingNav();
    } else if (e.key === "Escape" && navBar && !navBar.hidden) {
      hidePageLoader();
      hideNavProgress();
      clearPendingNav();
    }
  });

  document.addEventListener("click", function (e) {
    if (leaving || e.defaultPrevented) return;
    // 只处理普通左键（含触屏轻触）；带 Ctrl/Cmd/Shift/Alt 的点击通常是新标签/新窗口/下载，交给浏览器。
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var target = e.target;
    var a = target && target.closest ? target.closest("a[href]") : null;
    if (!a) return;
    if (a.hasAttribute("download")) return;
    var tgt = a.getAttribute("target");
    if (tgt && tgt !== "_self") return;
    var href = a.getAttribute("href");
    if (!href || /^\s*(#|javascript:|mailto:|tel:|sms:)/i.test(href)) return;
    var url;
    try { url = new URL(a.href, location.href); } catch (err) { return; }
    if (url.origin !== location.origin) return;             // 外链、其它站点不拦截
    if (url.pathname === location.pathname) return;         // 同页锚点、同页查询或同页链接：直接放行
    if ((url.pathname === "/index.html" && location.pathname === "/") ||
        (url.pathname === "/" && location.pathname === "/index.html")) return; // 根路径与 /index.html 视为同一首页
    if (reduced()) return;                                  // 减弱动效：不创建遮罩、不延迟导航，直接放行
    // 站内跨页跳转：原生 View Transitions 可用与不可用两条路径统一处理——
    // 先阻止默认导航并立即显示全屏遮罩（旧页保留在遮罩下方）；原生路径沿用 .mm-vt-preleave 轻预览，
    // 基础路径沿用 .mm-leaving 淡出；不设固定延迟，只用一次 requestAnimationFrame 让浏览器画出遮罩，
    // 下一帧立即导航，新页面首次绘制后自然接管。
    e.preventDefault();
    leaving = true;
    originHref = location.href;
    rememberNav();
    showNavProgress();
    showPageLoader();
    if (nativeViewTransitions()) {
      try { root.classList.add("mm-vt-preleave"); } catch (err) { /* ignore */ }
    } else {
      try { root.classList.add("mm-leaving"); } catch (err) { /* ignore */ }
    }
    var targetHref = url.href;
    if (typeof window.requestAnimationFrame === "function") {
      leaveRaf = window.requestAnimationFrame(function () {
        leaveRaf = 0;
        if (!leaving) return;
        location.href = targetHref;
      });
    } else {
      location.href = targetHref;
    }
    // 兜底：如果 1.8 秒后仍停在同一页面（导航被浏览器取消/拦截、下载失败等），恢复原样并清 pending，不卡在遮罩或半透明。
    leaveWatchdog = setTimeout(function () {
      leaveWatchdog = 0;
      if (leaving && location.href === originHref) {
        clearLeaving();
        clearPendingNav();
      }
    }, 1800);
  }, false);

  /* ------------------------------------------------------------------------
   * 一·六、新页面接管：上一页记下的 pending 在本页加载期间继续显示进度条，load/pageshow 后收起。
   * 若脚本执行时页面已经加载完（complete），不再显示，避免“加载完了才闪一下”。
   * ---------------------------------------------------------------------- */
  if (consumePendingNav() && document.readyState !== "complete") {
    showNavProgress();
    window.addEventListener("load", function () { hideNavProgress(); }, { once: true });
  }

  // 脚本加载后预取加载 GIF；选中后首次站内跳转即可直接使用缓存中的图片。
  prefetchPageLoader();

  /* ------------------------------------------------------------------------
   * 二、页面内内容切换助手 window.MMTransition
   * 典型用法（站点脚本/内联脚本）：在标签切换、筛选、换榜单等“只改 DOM 不换页”的操作里：
   *   window.MMTransition.swap(document.getElementById('list'), function () { ...重新渲染... });
   * 行为（2026-12-26 重做，去掉“淡到透明留白”的纯色问题）：
   *   给容器加 .mm-swap-out：140ms 内 opacity→.3 并上移 6px（同时暂禁该容器点击，内容仍可见）→
   *   回调里改 DOM → 用 .mm-swap-prep（无过渡地放到 opacity .3、下移 10px）作为起点 →
   *   换 .mm-swap-in 播 mmSwapIn（240ms：opacity .3→1、下移 10px→原位，轻滑入）。
   *   全程不会出现 opacity 0 或整块纯色空白。快速连续调用时只保留最后一次：上一个定时器被取消、
   *   旧回调因 token 过期被丢弃，不会把旧内容写回来或叠加多层动画。
   * 容器不可见（display:none / [hidden]）时直接执行回调，不强行淡出。
   * ---------------------------------------------------------------------- */
  var OUT_MS = 140;    // 淡出等待（对应 .mm-swap-out 的 140ms 过渡；到最暗时就换内容）
  var IN_MS = 240;     // 淡入动画时长，与 CSS --mm-t（240ms）一致
  var hasWeakMap = typeof WeakMap === "function";
  var stateMap = hasWeakMap ? new WeakMap() : null;
  /**
   * 取某个容器专属的过渡状态（定时器 id + 递增 token）。同一容器连续调用 swap / fadeIn / fadeOut 时，
   * 每次 token++，旧的 setTimeout 回调醒来发现 token 对不上就自动作废，避免旧内容写回或动画叠加。
   * @param {Element} el 容器元素。
   * @returns {{timer:number, token:number}} 该元素共享的可变状态；优先存 WeakMap（元素移除后可被回收，不污染 DOM），
   *   不支持 WeakMap 的旧浏览器退回元素上的 __mmTState 私有属性。
   */
  function stateOf(el) {
    if (!hasWeakMap) { return el.__mmTState || (el.__mmTState = { timer: 0, token: 0 }); }
    var st = stateMap.get(el);
    if (!st) { st = { timer: 0, token: 0 }; stateMap.set(el, st); }
    return st;
  }
  /**
   * 判断容器当前是否“看不见”：未挂到文档、带 hidden 属性、display:none、visibility:hidden，或没有任何布局盒且不是 fixed。
   * 隐藏元素没有可观察的过渡，调用方会跳过动画直接执行回调/返回。
   * @param {Element|null} el 待检查元素；@returns {boolean} true = 隐藏。
   * 读取计算样式/尺寸可能触发一次布局计算；检测过程若抛错则返回 false（按“可见”处理，走正常动画）。
   */
  function isHidden(el) {
    try {
      if (!el || !el.isConnected) return true;
      if (el.hidden) return true;
      var cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return true;
      return el.getClientRects().length === 0 && cs.position !== "fixed";
    } catch (e) { return false; }
  }
  /**
   * 清掉本脚本在容器上加过的全部过渡类（fade 系列 + swap 系列）。每次新过渡开始前先调用，
   * 防止上一轮残留的 .mm-fade-out（opacity:0 !important）把新内容一直压成透明（见下方 swap 的 2026-12-26 修复说明）。
   * @param {Element} el 容器；内部捕获异常，不向上抛。
   */
  function clean(el) {
    try { el.classList.remove("mm-fade-out", "mm-fade-prep", "mm-fade-in", "mm-swap-out", "mm-swap-prep", "mm-swap-in"); } catch (e) { /* ignore */ }
  }
  /**
   * 淡出→执行 mutate→淡入。
   * @param {Element|string} el 要过渡的容器（元素或 CSS 选择器）。
   * @param {Function} mutate 在淡出到最暗时执行的 DOM 更新回调（同步执行）。
   * @param {{out?:number,in?:number}} [opts] 可选时长（毫秒）；默认 out=140、in=240。
   * @returns {undefined} 无返回值；副作用是修改 el 的 class、设置定时器；减弱动效/隐藏元素时同步执行 mutate。
   */
  // 时长对不上会被看出来：opts.out / opts.in 只决定 JS 何时执行 mutate、何时移除动画类，并不会改 CSS 的动画时长——
  // 真正的视觉节奏由 site-system.css 的 .mm-swap-out(140ms) 与 .mm-swap-in(240ms，--mm-t) 决定；改 CSS 时长要同步这里的 OUT_MS / IN_MS。
  function swap(el, mutate, opts) {
    if (typeof el === "string") { try { el = document.querySelector(el); } catch (e) { el = null; } }
    if (typeof mutate !== "function") mutate = function () {};
    if (!el) { mutate(); return; }
    var st = stateOf(el);
    st.token++;
    var myToken = st.token;
    if (st.timer) { clearTimeout(st.timer); st.timer = 0; }
    /* 2026-12-26 修复：先 clean(el) 清掉 fade 与 swap 两套旧类。否则当上一操作是 fadeOut（元素已带 .mm-fade-out，
       opacity:0 !important）时，新操作 swap 只加 .mm-swap-out/.mm-swap-in，残留的 .mm-fade-out 会把新内容一直压成透明
       （真实现象：太阳系先点空白 35ms 内再点太阳，最终卡片 show 却 opacity:0）。clean 后由本次操作重新接管显隐。 */
    clean(el);
    if (reduced() || isHidden(el)) {
      mutate();
      return;
    }
    var outMs = (opts && typeof opts.out === "number") ? opts.out : OUT_MS;
    var inMs = (opts && typeof opts.in === "number") ? opts.in : IN_MS;
    try { el.classList.add("mm-swap-out"); } catch (e) { /* ignore */ }
    st.timer = setTimeout(function () {
      st.timer = 0;
      if (st.token !== myToken) return;             // 已经有更新的一次切换，丢弃过期回调
      try { mutate(); }
      finally {
        try {
          el.classList.remove("mm-swap-out");
          el.classList.add("mm-swap-prep");          // 无过渡地放到 .3 透明度 + 下移 10px，作为滑入起点
          void el.offsetWidth;                       // 强制一次回流，确保新内容从起点开始播 mmSwapIn
          el.classList.remove("mm-swap-prep");
          el.classList.add("mm-swap-in");
        } catch (e) { /* ignore */ }
        st.timer = setTimeout(function () {
          st.timer = 0;
          if (st.token === myToken) { try { el.classList.remove("mm-swap-in"); } catch (e) { /* ignore */ } }
        }, inMs + 80);
      }
    }, outMs);
  }
  /**
   * 让指定容器播一次淡入（用于刚插入 DOM / 刚取消隐藏的内容）。
   * @param {Element|string} el 容器；减弱动效或不可见时不添加动画类。
   * @param {{in?:number}} [opts] 可选清理时长（毫秒），默认 240；只决定何时移除 .mm-fade-in，动画时长由该类的 CSS（var(--mm-t) 240ms）固定。
   */
  function fadeIn(el, opts) {
    if (typeof el === "string") { try { el = document.querySelector(el); } catch (e) { el = null; } }
    if (!el || reduced() || isHidden(el)) return;
    var inMs = (opts && typeof opts.in === "number") ? opts.in : IN_MS;
    var st = stateOf(el);
    st.token++;
    if (st.timer) { clearTimeout(st.timer); st.timer = 0; }
    clean(el);
    void el.offsetWidth;
    try { el.classList.add("mm-fade-in"); } catch (e) { /* ignore */ }
    var myToken = st.token;
    st.timer = setTimeout(function () { st.timer = 0; if (st.token === myToken) clean(el); }, inMs + 80);
  }
  /**
   * 淡出并在结束后调用 done（用于要关闭/移除/隐藏的面板）；不会自动恢复可见，
   * 调用方可在需要时用 swap/fadeIn 重新显示。减弱动效或隐藏元素时立即调用 done。
   * @param {Element|string} el 容器；@param {Function} [done] 等待结束后的回调（默认空函数）；
   * @param {{out?:number}} [opts] 等待时长（毫秒），默认 140。注意默认 out=140 与 .mm-fade-out 的 CSS 过渡（--mm-t-fast=200ms）不同，
   *   到 140ms 就调用 done，调用方若要等视觉完全消失需自行再延迟（或只改内容不立刻移除节点）。
   */
  function fadeOut(el, done, opts) {
    if (typeof el === "string") { try { el = document.querySelector(el); } catch (e) { el = null; } }
    if (typeof done !== "function") done = function () {};
    if (!el || reduced() || isHidden(el)) { done(); return; }
    var outMs = (opts && typeof opts.out === "number") ? opts.out : OUT_MS;
    var st = stateOf(el);
    st.token++;
    var myToken = st.token;
    if (st.timer) { clearTimeout(st.timer); st.timer = 0; }
    clean(el);
    try { el.classList.add("mm-fade-out"); } catch (e) { /* ignore */ }
    st.timer = setTimeout(function () {
      st.timer = 0;
      if (st.token === myToken) done();
    }, outMs);
  }

  window.MMTransition = {
    __mmTransitionsLoaded: true,
    reduced: reduced,
    nativeViewTransitions: nativeViewTransitions,
    swap: swap,
    fadeIn: fadeIn,
    fadeOut: fadeOut,
    navProgress: { show: showNavProgress, hide: hideNavProgress },
    // 页面内过渡时长；leave 固定为 0（无固定延迟，站内跳转只在显示遮罩后让出一帧绘制即导航）。
    durations: { out: OUT_MS, in: IN_MS, leave: 0 }
  };
})();
