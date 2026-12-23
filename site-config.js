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
// ===== 全站公告栏配置（只改这一处；enabled:false 或 text 为空则不显示）=====
// id 改变后，之前点过关闭的人会重新看到公告；link/linkText 可选；pages: "all" 或 "home"。
// 站长 Firebase Auth UID（用于前端入口显示判断；真正权限在 firestore.rules 的 isOwner() 强制）
window.SITE_OWNER_UID = "33IOWRVpxVVJ7G8j5YI3DWdUjUE2";

window.SITE_ANNOUNCEMENT = {
  id: "blog-launch-20261224",
  enabled: true,
  text: "📢 博客开张：文章和感言都会发在这里",
  link: "/blog/",
  linkText: "读博客 →",
  pages: "all"
};
(function () {
  "use strict";

  // ★★★ 全站唯一开关：'auto' | 'live' | 'construction' ★★★
  // 2026-12-24 正式上线：固定为 "live"（线上不再跳施工页）。
  // 以后要重新开启施工：把这里改回 "construction"（强制施工页）或 "auto"（本地 live、线上 construction）；
  // 所有施工相关文件（construction.html、site-pages.css 的 .mm-progress 进度条样式、施工开关）都保留，无需删除。
  var SITE_MODE = "live";

  var CONSTRUCTION_PAGE = "/construction.html";
  var host = location.hostname;

  // 本地预览环境判断：只认本机 / 私有局域网 / file:，其它（含 GitHub Pages）一律算线上
  var isLocal =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "[::1]" ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    location.protocol === "file:";

  var mode = SITE_MODE === "auto" ? (isLocal ? "live" : "construction") : SITE_MODE;

  // 仅本地允许用 ?mm_mode=construction / live 临时预览另一种模式（线上不接受参数覆盖）
  if (isLocal) {
    try {
      var qm = new URLSearchParams(location.search).get("mm_mode");
      if (qm === "live" || qm === "construction") mode = qm;
    } catch (e) { /* 旧浏览器没有 URLSearchParams 时忽略 */ }
  }

  window.SITE_MODE = mode;
  window.SITE_IS_LOCAL = isLocal;
  document.documentElement.setAttribute("data-site-mode", mode);

  // 尽早恢复主题（旧页面一直用 localStorage.theme + body.dark-mode；新组件两套都认）
  try {
    var savedTheme = localStorage.getItem("theme");
    document.documentElement.setAttribute(
      "data-theme",
      savedTheme === "dark" ? "dark" : "light"
    );
  } catch (e) {
    document.documentElement.setAttribute("data-theme", "light");
  }

  // 施工模式：除施工页自己以外全部跳走（唯一跳转点）
  if (mode === "construction" && !/\/construction\.html?$/.test(location.pathname)) {
    location.replace(CONSTRUCTION_PAGE);
    return;
  }

  // 共享设计系统 site-system.css 由每个页面的 <head> 静态引入（放在旧样式之后、页面布局之前）
})();
