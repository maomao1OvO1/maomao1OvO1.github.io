/* ============================================================================
 * js/mm-transitions.js —— 全站界面过渡的核心脚本（2026-12-26 新增）
 *
 * 【用途】全站统一的“淡入淡出”过渡机制之一：
 *   1) 整页进入：由 site-system.css 的 mmPageIn 动画负责（纯 CSS，不依赖本文件）；
 *   2) 站内跳转离开：拦截普通左键站内链接，给 <html> 加 .mm-leaving 让当前页 180ms 淡出后
 *      再导航；新页面加载后由 CSS 淡入。不支持的浏览器/减弱动效时直接放行，不影响导航。
 *   3) 页面内内容切换：暴露 window.MMTransition.swap(el, mutate) 等小工具（淡出→改 DOM→淡入）。
 *
 * 【被谁加载】site-config.js 在每页 <head> 里动态注入本文件（不是 <script> 标签写在每个页面里）；
 *   全站 HTML 都先加载 site-config.js，所以页面内联脚本/共享脚本都可以在用户交互时使用
 *   window.MMTransition（初始化阶段请先判断它是否存在）。
 *
 * 【依赖】site-system.css 里的 .mm-leaving / .mm-fade-out / .mm-fade-prep / .mm-fade-in 与
 *   @keyframes mmPageIn / mmFadeIn（以及 --mm-t / --mm-t-fast / --mm-t-ease-out 三个 token）。
 *
 * 【修改注意点】
 *   - 离开淡出时长必须与 CSS --mm-t-fast（180ms）接近；本文件的 LEAVE_MS=190 只是略大于过渡时长，
 *     避免导航拖沓；任何情况下都有 1.8 秒兜底复原，保证后退/前进、bfcache 恢复或导航被取消时页面
 *     不会停在透明或不可点的状态。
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

  /* ------------------------------------------------------------------------
   * 一、整页离开淡出（站内普通链接点击）
   * LEAVE_MS：等待淡出动画完成的毫秒数；与 CSS 的 --mm-t-fast 180ms 对应。
   * ---------------------------------------------------------------------- */
  var LEAVE_MS = 190;
  var leaving = false;
  var leaveTimer = 0;
  var leaveWatchdog = 0;
  var originHref = location.href;
  /** 清理离场状态：恢复可点可见，取消定时器；pageshow/popstate/兜底都会调用。 */
  function clearLeaving() {
    leaving = false;
    if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = 0; }
    if (leaveWatchdog) { clearTimeout(leaveWatchdog); leaveWatchdog = 0; }
    try { root.classList.remove("mm-leaving"); } catch (e) { /* ignore */ }
    originHref = location.href;
  }
  // bfcache（浏览器后退/前进直接恢复内存里的旧页面）或普通加载完成时，必须清掉 mm-leaving，避免停在透明。
  window.addEventListener("pageshow", clearLeaving);
  window.addEventListener("popstate", clearLeaving);
  document.addEventListener("keydown", function (e) {
    // 键盘触发导航时用户可能按 Alt+←/→ 等浏览器快捷键：这不需要我们拦截；Esc 可取消未完成的离场。
    if (e.key === "Escape" && leaving) clearLeaving();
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

    e.preventDefault();
    leaving = true;
    originHref = location.href;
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
   * 二、页面内内容切换助手 window.MMTransition
   * 典型用法（站点脚本/内联脚本）：在标签切换、筛选、换榜单等“只改 DOM 不换页”的操作里：
   *   window.MMTransition.swap(document.getElementById('list'), function () { ...重新渲染... });
   * 行为：先给容器加 .mm-fade-out（opacity→0，约 150ms，同时暂禁该容器上的点击）→ 回调里改 DOM →
   *   无动画回到 opacity:0 起点 → 加 .mm-fade-in（约 240ms 淡入）。快速连续调用时只保留最后一次：
   *   上一个定时器会被取消，较早的回调不会执行，不会把旧内容写回来或叠加多层动画。
   * 容器不可见（display:none / [hidden]）时直接执行回调，不强行淡出。
   * ---------------------------------------------------------------------- */
  var OUT_MS = 150;    // 淡出等待（CSS --mm-t-fast 约 180ms，这里略提前开始换内容，视觉上是连续淡出淡入）
  var IN_MS = 240;     // 淡入动画时长，与 CSS --mm-t 一致
  var hasWeakMap = typeof WeakMap === "function";
  var stateMap = hasWeakMap ? new WeakMap() : null;
  function stateOf(el) {
    if (!hasWeakMap) { return el.__mmTState || (el.__mmTState = { timer: 0, token: 0 }); }
    var st = stateMap.get(el);
    if (!st) { st = { timer: 0, token: 0 }; stateMap.set(el, st); }
    return st;
  }
  function isHidden(el) {
    try {
      if (!el || !el.isConnected) return true;
      if (el.hidden) return true;
      var cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return true;
      return el.getClientRects().length === 0 && cs.position !== "fixed";
    } catch (e) { return false; }
  }
  function clean(el) {
    try { el.classList.remove("mm-fade-out", "mm-fade-prep", "mm-fade-in"); } catch (e) { /* ignore */ }
  }
  /**
   * 淡出→执行 mutate→淡入。
   * @param {Element|string} el 要过渡的容器（元素或 CSS 选择器）。
   * @param {Function} mutate 在淡出到最暗时执行的 DOM 更新回调（同步执行）。
   * @param {{out?:number,in?:number}} [opts] 可选时长（毫秒）；默认 out=150、in=240。
   * @returns {undefined} 无返回值；副作用是修改 el 的 class、设置定时器；减弱动效/隐藏元素时同步执行 mutate。
   */
  function swap(el, mutate, opts) {
    if (typeof el === "string") { try { el = document.querySelector(el); } catch (e) { el = null; } }
    if (typeof mutate !== "function") mutate = function () {};
    if (!el) { mutate(); return; }
    var st = stateOf(el);
    st.token++;
    var myToken = st.token;
    if (st.timer) { clearTimeout(st.timer); st.timer = 0; }
    try { el.classList.remove("mm-fade-prep", "mm-fade-in"); } catch (e) { /* ignore */ }
    if (reduced() || isHidden(el)) {
      try { el.classList.remove("mm-fade-out"); } catch (e) { /* ignore */ }
      mutate();
      return;
    }
    var outMs = (opts && typeof opts.out === "number") ? opts.out : OUT_MS;
    var inMs = (opts && typeof opts.in === "number") ? opts.in : IN_MS;
    try { el.classList.add("mm-fade-out"); } catch (e) { /* ignore */ }
    st.timer = setTimeout(function () {
      st.timer = 0;
      if (st.token !== myToken) return;             // 已经有更新的一次切换，丢弃过期回调
      try { mutate(); }
      finally {
        try {
          el.classList.remove("mm-fade-out");
          el.classList.add("mm-fade-prep");          // opacity:0 且无过渡，作为淡入起点
          void el.offsetWidth;                       // 强制一次回流，确保浏览器从 0 开始播淡入
          el.classList.remove("mm-fade-prep");
          el.classList.add("mm-fade-in");
        } catch (e) { /* ignore */ }
        st.timer = setTimeout(function () {
          st.timer = 0;
          if (st.token === myToken) { try { el.classList.remove("mm-fade-in"); } catch (e) { /* ignore */ } }
        }, inMs + 80);
      }
    }, outMs);
  }
  /**
   * 让指定容器播一次淡入（用于刚插入 DOM / 刚取消隐藏的内容）。
   * @param {Element|string} el 容器；减弱动效或不可见时不添加动画类。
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
    swap: swap,
    fadeIn: fadeIn,
    fadeOut: fadeOut,
    durations: { out: OUT_MS, in: IN_MS, leave: LEAVE_MS }
  };
})();
