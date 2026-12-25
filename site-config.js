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
   （例如 <script src="/site-config.js?v=4"></script>），必须早于主题、外壳和页面脚本执行。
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

window.SITE_ANNOUNCEMENT = {
  id: "blog-launch-20261224",
  enabled: true,
  text: "📢 博客开张：文章和感言都会发在这里",
  link: "/blog/",
  linkText: "读博客 →",
  pages: "all"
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

  // 尽早恢复主题（旧页面一直用 localStorage.theme + body.dark-mode；新组件两套都认）
  // 只有存过 "dark" 才算深色，其它值/没存过都按浅色；先把 html[data-theme] 设好，
  // 让 CSS 在首屏绘制前就选对配色，减少深色用户看到白屏一闪。
  // 这里暂不改 body.dark-mode 与按钮图标：main.js / site-shell.js 随后会补上。
  // try/catch 是因为某些隐私设置或 file: 场景下 localStorage 读取会抛异常，主题恢复不能中断模式判断。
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

  // 全站界面过渡（2026-12-26）：所有页面都在 <head> 先加载本文件，所以由这里统一下发共享过渡脚本，
  // 不必逐页加 <script>。它负责站内跳转的淡出拦截和 window.MMTransition 内容切换助手；
  // 整页淡入由 site-system.css 的 mmPageIn 动画独立完成，即使本脚本加载失败也不影响页面可见可用。
  // async=false 表示按插入顺序尽快执行、不阻塞 HTML 解析；动态注入失败（极旧浏览器/异常）静默忽略。
  try {
    var mmTransitionsScript = document.createElement("script");
    mmTransitionsScript.src = "/js/mm-transitions.js?v=1";
    mmTransitionsScript.async = false;
    (document.head || document.documentElement).appendChild(mmTransitionsScript);
  } catch (e) { /* 过渡脚本不可用时页面仍可正常使用（无淡出/内容切换动画） */ }
})();
