/* ============================================================================
 * js/mm-transitions.js —— 全站界面过渡的核心脚本（2026-12-26 新增）
 *
 * 【用途】全站统一的“淡入淡出 + 轻微方向位移”过渡机制之一（2026-12-26 重做：
 *   旧版把整页/大容器淡到完全透明，会露出一整块纯色背景；新版只淡到半透明并轻移，不出现纯色幕布）：
 *   1) 整页进入：由 site-system.css 的 mmPageIn 动画负责（纯 CSS：opacity .86→1 + 下移 10px→原位，300ms）；
 *   2) 站内跳转离开：拦截普通左键站内链接，给 <html> 加 .mm-leaving 让当前页轻移到 .62 透明度、
 *      上移 8px（200ms 过渡）约 180ms 后就导航；新页面加载后再轻滑淡入。
 *      支持跨文档 View Transitions 的浏览器（Chrome 126+ 等，返回 true）由 site-config.js 注入
 *      @view-transition 并设置 MMTransitionMode.nativeViewTransitions = true：本文件直接放行链接，
 *      不延迟导航、不加 .mm-leaving，改由浏览器原生快照做更有层次的过渡（见 site-system.css 末尾）。
 *      不支持的浏览器/减弱动效时直接放行（前者走基础淡入淡出，后者直接切换）。
 *   3) 页面内内容切换：暴露 window.MMTransition.swap(el, mutate) 等小工具。swap 使用
 *      .mm-swap-out → .mm-swap-prep → .mm-swap-in：旧内容只淡到 .3 并上移 6px，新内容从下移 10px 滑回，
 *      全程保留内容轮廓、不会出现整块空白纯色；fadeIn/fadeOut 仍用 .mm-fade-in/.mm-fade-out 纯淡入淡出。
 *
 * 【被谁加载】site-config.js 在每页 <head> 里动态注入本文件（不是 <script> 标签写在每个页面里）；
 *   全站 HTML 都先加载 site-config.js，所以页面内联脚本/共享脚本都可以在用户交互时使用
 *   window.MMTransition（初始化阶段请先判断它是否存在）。
 *
 * 【依赖】site-system.css 里的 .mm-leaving / .mm-swap-out / .mm-swap-prep / .mm-swap-in /
 *   .mm-fade-out / .mm-fade-prep / .mm-fade-in 与 @keyframes mmPageIn / mmSwapIn / mmFadeIn。
 *   - 强制回退：页面加载前设 window.MM_FORCE_PAGE_FADE = true，site-config.js 就不注入 @view-transition，并把
 *     window.MMTransitionMode.nativeViewTransitions 置为 false；本文件随即走“淡出→导航→CSS 淡入”的基础方案（见 nativeViewTransitions）。
 *
 * 【修改注意点】
 *   - 离开过渡 CSS 用 --mm-t-fast（200ms），本文件 LEAVE_MS=180：在过渡接近完成时就发起导航，
 *     不拖沓；此时 body 仍保留 .62 透明度与内容轮廓（不会淡成纯色）。任何情况下都有 1.8 秒兜底复原，
 *     保证后退/前进、bfcache 恢复或导航被取消时页面不会停在半透明/不可点状态（pageshow/popstate 清类）。
 *   - 只有“普通左键、无修饰键、无 download、非新窗口、同源、非同页”的 <a> 才拦截；
 *     hash 锚点、javascript:/mailto:/tel:、外链、按钮等一律交回浏览器/页面自身处理。
 *   - 用户开启 prefers-reduced-motion 时不做整页淡出拦截，内容切换助手也直接执行 mutate，
 *     由 CSS 的全局减弱动效规则负责瞬时切换。
 *   - 修改本文件后要按仓库惯例递增 site-config.js 里 loader 的 ?v= 与本文件的 ?v=，并递增 sw.js
 *     的 CACHE_NAME（并同步 CORE_ASSETS 条目）。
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
   * 一、整页离开淡出（站内普通链接点击）
   * LEAVE_MS：点击后等待再导航的毫秒数；对应 CSS 离开过渡 200ms 的尾段（不拖慢跳转）。
   * ---------------------------------------------------------------------- */
  var LEAVE_MS = 180;
  var leaving = false;
  var leaveTimer = 0;
  var leaveWatchdog = 0;
  var originHref = location.href;

  /* ------------------------------------------------------------------------
   * 一·五、站内跳转顶部进度条（2026-12-29 第十一轮）
   * 目标：点击站内链接后立刻有反馈，上一页外壳继续保留到新页接管；不延迟真实导航、不双页叠着。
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
  /** 懒创建进度条节点（挂在 body，若 head 阶段 body 未就绪则挂 html；aria-hidden 纯装饰，不接收焦点）。 */
  function ensureNavBar() {
    if (navBar && navBar.parentNode) return navBar;
    ensureNavStyle();
    var bar = document.createElement("div");
    bar.className = "mm-nav-progress";
    bar.setAttribute("aria-hidden", "true");
    bar.setAttribute("data-mm-nav-progress", "1");
    bar.hidden = true;
    (document.body || document.documentElement).appendChild(bar);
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
  /** 清理离场状态：恢复可点可见，取消定时器；pageshow/popstate/兜底都会调用。 */
  function clearLeaving() {
    leaving = false;
    if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = 0; }
    if (leaveWatchdog) { clearTimeout(leaveWatchdog); leaveWatchdog = 0; }
    if (vtPreviewTimer) { clearTimeout(vtPreviewTimer); vtPreviewTimer = 0; }
    try { root.classList.remove("mm-vt-preleave"); } catch (e) { /* ignore */ }
    try { root.classList.remove("mm-leaving"); } catch (e) { /* ignore */ }
    hideNavProgress();
    originHref = location.href;
  }
  // 原生 View Transitions 的“点击即反馈”轻预览：浏览器要等新页面加载完才拍快照开始过渡；
  // 等待期间先让旧页轻微变淡上移 4px（180ms），点下去立刻有反馈；它不会阻止默认导航、不延迟任何请求。
  // 若导航被取消/被拦截，1.6 秒后自动移除（pageshow/popstate 也会调用 clearLeaving 清理）。
  var vtPreviewTimer = 0;
  // bfcache（浏览器后退/前进直接恢复内存里的旧页面）或普通加载完成时，必须清掉 mm-leaving，避免停在透明。
  window.addEventListener("pageshow", clearLeaving);
  window.addEventListener("popstate", clearLeaving);
  document.addEventListener("keydown", function (e) {
    // 键盘触发导航时用户可能按 Alt+←/→ 等浏览器快捷键：这不需要我们拦截；Esc 可取消未完成的离场。
    if (e.key === "Escape" && leaving) clearLeaving();
    else if (e.key === "Escape" && navBar && !navBar.hidden) { hideNavProgress(); clearPendingNav(); }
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
    if (url.pathname === location.pathname && url.search === location.search) return; // 同页锚点/查询变化
    if (url.href === location.href) return;
    if (reduced()) return;                                  // 减弱动效：直接导航
    // 原生 View Transitions 可用：不 preventDefault、不延迟导航，交回浏览器立即去加载新页面；
    // 只给旧页加一个极轻的“点击反馈”类（mm-vt-preleave：180ms 内淡到 .9 并上移 4px），
    // 让等待新页面的间隙也有即时反馈。新页面加载完由浏览器原生快照接管完整过渡。
    if (nativeViewTransitions()) {
      // 不 preventDefault、不延迟导航；只记 pending 并在 120ms 后给顶部进度条（新页加载期间继续显示，load 后收起）。
      rememberNav();
      showNavProgress();
      try { root.classList.add("mm-vt-preleave"); } catch (err) { /* ignore */ }
      if (vtPreviewTimer) clearTimeout(vtPreviewTimer);
      vtPreviewTimer = setTimeout(function () {
        vtPreviewTimer = 0;
        try { root.classList.remove("mm-vt-preleave"); } catch (err) { /* ignore */ }
      }, 1600);
      return;
    }

    e.preventDefault();
    leaving = true;
    originHref = location.href;
    rememberNav();
    showNavProgress();
    try { root.classList.add("mm-leaving"); } catch (err) { /* ignore */ }
    var targetHref = url.href;
    leaveTimer = setTimeout(function () {
      leaveTimer = 0;
      location.href = targetHref;
    }, LEAVE_MS);
    // 兜底：如果 1.8 秒后仍停在同一页面（导航被浏览器取消/拦截、下载失败等），恢复原样，不能卡在透明不可点。
    leaveWatchdog = setTimeout(function () {
      leaveWatchdog = 0;
      if (leaving && location.href === originHref) clearLeaving();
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
    durations: { out: OUT_MS, in: IN_MS, leave: LEAVE_MS }
  };
})();
