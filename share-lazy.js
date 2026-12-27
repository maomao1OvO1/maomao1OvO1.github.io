/* ============================================================================
 * 文件：share-lazy.js —— 没有加载 site-shell 的页面用的分享入口小脚本（2026-12-27 新增）
 *
 * 【谁用】/tts-web/、/solar-system/、塔防单文件（现为独立仓库 maomao-td 的 /maomao-td/source/game.html）等不带全站外壳的页面；
 *   页面里放一个带 data-mm-share 属性的按钮（如 <button class="mm-btn mm-btn--soft mm-btn--sm"
 *   data-mm-share>分享本页</button>），再在页面底部 defer 引入本文件（/share-lazy.js?v=2）。
 *   有 site-shell 的页面（首页、游戏大厅、各游戏页、博客等）不需要本文件——site-shell.js 自带同功能入口。
 *
 * 【做什么】第一次点（或对 role=button 的触发元素按 Enter/空格）[data-mm-share] 时才按需注入 /share.css 与 /share.js，然后调用 window.MMShare.open()；
 *   不点不会给页面增加 60KB 的分享脚本。若 /share.js 加载失败，退化为把当前页链接写入剪贴板（失败也不弹错）。
 *   share.js 加载完成后它自己的 document 委托会接管 [data-mm-share] 点击，本脚本检测到 window.MMShare 已存在就直接返回，
 *   避免同一次点击打开两次。只读/只写自己创建的 link/script 元素，不改页面已有 DOM、不发业务请求、不写存储。
 *
 * 【停用】删除本文件、页面里的按钮与 <script src="/share-lazy.js?v=2" defer> 引用，并同步 sw.js 预缓存/版本。
 * ========================================================================== */
(function () {
  "use strict";
  var loading = false;

  /** 确保 share.css 已注入（幂等）；面板样式只在前两次点击时加载，不进首屏阻塞。 */
  function ensureCss() {
    if (document.querySelector("link[data-mm-share-css]")) return;
    var l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = "/share.css?v=3";
    l.setAttribute("data-mm-share-css", "");
    (document.head || document.documentElement).appendChild(l);
  }

  /** 加载失败时的兜底：尽量复制当前链接到剪贴板；任何异常静默，不打断页面。 */
  function fallbackCopy() {
    try {
      var url = location.href.split("#")[0];
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).catch(function () {});
      }
    } catch (e) {}
  }

  /** 懒加载 share.js 并打开面板；已在加载中时忽略重复点击（share.js 自己的 open 也会防重）。 */
  function loadAndOpen() {
    if (window.MMShare && typeof window.MMShare.open === "function") { window.MMShare.open(); return; }
    ensureCss();
    if (loading) return;
    loading = true;
    function onReady() {
      loading = false;
      if (window.MMShare && typeof window.MMShare.open === "function") window.MMShare.open();
      else fallbackCopy();
    }
    function onFail() { loading = false; fallbackCopy(); }
    var s = document.querySelector("script[data-mm-share-js]");
    if (s) { s.addEventListener("load", onReady); s.addEventListener("error", onFail); return; }
    s = document.createElement("script");
    s.src = "/share.js?v=3";
    s.async = true;
    s.setAttribute("data-mm-share-js", "");
    s.onload = onReady;
    s.onerror = onFail;
    (document.head || document.documentElement).appendChild(s);
  }

  // 只在 share.js 尚未加载时接管点击；加载完成后交给 share.js 自己的委托。
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target.closest("[data-mm-share]") : null;
    if (!t) return;
    if (window.MMShare && typeof window.MMShare.open === "function") return;
    e.preventDefault();
    loadAndOpen();
  });

  // 键盘可达性：非原生按钮的触发元素（如太阳系页的 div.btn[role=button]）按 Enter/空格时模拟一次点击；
  // 原生 <button>/<a> 自己会触发 click，这里跳过以免重复。无论 share.js 是否已加载都生效（click 事件会再走上面的委托链）。
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var t = e.target && e.target.closest ? e.target.closest("[data-mm-share]") : null;
    if (!t) return;
    var tag = (t.tagName || "").toUpperCase();
    if (tag === "BUTTON" || tag === "A" || tag === "INPUT") return;
    e.preventDefault();
    if (typeof t.click === "function") t.click();
  });
})();
