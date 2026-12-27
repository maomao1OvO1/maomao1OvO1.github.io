/* ============================================================================
 * 文件：owner/owner-nav.js —— 站长后台统一主导航组件（2026-12-27 下午重做新增）
 * 用途：在 /owner/ 与五个旧管理页（排行榜管理、用户管理、玩家汇总、旧留言箱、蜜罐看板）里
 *       渲染同一组后台导航：总览 / 文章 / 公告 / 留言 / 用户与玩家 / 排行榜 / 蜜罐 / 访问记录。
 * 被谁加载：owner/index.html、owner/honeypot.html、games/admin.html、games/users.html、
 *       games/allplayers.html、games/contact-manager.html（均 defer，并在 site-config.js 之后）。
 * 依赖：window.MMOwner.onChange（site-config.js 提供的全站统一站长判定：真实 Firebase User + UID 匹配 + 邮箱已验证）。
 *       不直接读写 Firestore / 后台 API，不持有任何令牌，也不做任何业务操作。
 * 权限与显隐：
 *   · 未确认真实站长时，容器保持 hidden 且内容为空 —— 游客和普通登录用户的 DOM 里不会出现后台导航链接。
 *   · MMOwner.onChange 报告是真实站长时才渲染并显示；退出/降权立即清空并隐藏（与旧页面板显隐逻辑一致）。
 *   · 这只是体验层的入口整理：每个链接指向的页面与接口仍各自用 MMOwner.isOwner 与后端/规则独立鉴权。
 * 高亮规则：
 *   · 旧管理页在 <body data-admin-page="..."> 标注自己的导航键（leaderboard/users/allplayers/messages/honeypot）。
 *   · /owner/ 页由 owner.js 在切换标签时调用 OwnerAdminNav.setActive(key)；也可以从 URL ?tab= 推导初始值。
 * 使用方式：
 *   · /owner/：页面提供 <div id="admNavMount"></div>，导航渲染到其中（位于工作台内部，随 ownerWork 一起显隐）。
 *   · 旧管理页：没有 #admNavMount 时，把 <nav> 插到 body 最前面（公共顶栏/公告条由 site-shell.js 插到它前面）。
 * 修改注意：新增导航项只需改下面 NAV_ITEMS；改本文件后由 Lead 统一更新引用页 ?v= 与 sw.js 预缓存。
 * ========================================================================== */
(function () {
  "use strict";

  // 导航项定义：key 同时用于高亮匹配与 /owner/ 内的标签切换；href 是真实地址（无 JS 拦截时照常整页跳转）。
  var NAV_ITEMS = [
    { key: "overview", label: "总览", href: "/owner/" },
    { key: "posts", label: "文章", href: "/owner/?tab=posts" },
    { key: "ann", label: "公告", href: "/owner/?tab=ann" },
    { key: "messages", label: "留言", href: "/owner/?tab=messages" },
    { key: "people", label: "用户与玩家", href: "/owner/?tab=people" },
    { key: "ranking", label: "排行榜", href: "/games/admin.html" },
    { key: "honeypot", label: "蜜罐", href: "/owner/honeypot.html" },
    { key: "visits", label: "访问记录", href: "/owner/?tab=visits" }
  ];

  // body[data-admin-page] 的值 → 导航键。旧页只需在 body 上写一个语义名，不需要知道导航内部键名。
  var PAGE_TO_KEY = {
    owner: "overview",
    leaderboard: "ranking",
    users: "people",
    allplayers: "people",
    messages: "messages",
    honeypot: "honeypot"
  };

  var activeKey = "";      // 当前高亮键；setActive() 与每次 render() 都会更新
  var navEl = null;        // 当前渲染出来的 <nav> 节点（非站长/退出时会被移除并置空）
  var allowed = false;     // MMOwner.onChange 最近一次报告的真实站长状态

  /**
   * 从当前页面推导默认高亮键。
   * @returns {string} 导航键；无法识别时返回空串（不强行高亮某一项）。
   * 旧管理页看 body[data-admin-page]；/owner/ 看地址栏 ?tab= 参数（总览是默认值）。
   */
  function keyFromLocation() {
    // /owner/ 优先看地址栏 ?tab=（body[data-admin-page="owner"] 只能代表“总览”，否则直达 ?tab=visits 时会把导航高亮成总览）。
    if (location.pathname === "/owner/" || location.pathname === "/owner/index.html") {
      var tab = "";
      try { tab = new URLSearchParams(location.search).get("tab") || ""; } catch (e) { tab = ""; }
      // 这些标签由 /owner/ 内部承载；其它值（或无参数）都按总览处理。
      if (tab === "posts" || tab === "ann" || tab === "messages" || tab === "people" || tab === "visits") return tab;
      return "overview";
    }
    var body = document.body;
    var page = body ? body.getAttribute("data-admin-page") : "";
    if (page && PAGE_TO_KEY[page]) return PAGE_TO_KEY[page];
    return "";
  }

  /**
   * 把导航链接的 aria-current 同步为当前高亮键（只改属性，不重建 DOM，避免点击时丢失焦点）。
   * @returns {void}；副作用：给匹配的 <a> 写 aria-current="page"，其它项移除该属性。
   */
  function paintActive() {
    if (!navEl) return;
    Array.prototype.forEach.call(navEl.querySelectorAll("a.adm-nav-item"), function (a) {
      if (a.getAttribute("data-nav") === activeKey) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  /**
   * 构建 <nav> 节点（全部用 createElement/textContent 写入固定文案，不使用 innerHTML）。
   * @returns {HTMLAnchorElement 的父节点 HTMLNavElement} 尚未插入页面的 <nav>。
   */
  function buildNav() {
    var nav = document.createElement("nav");
    nav.className = "adm-nav";
    nav.id = "admNav";
    nav.setAttribute("aria-label", "站长后台主导航");

    var inner = document.createElement("div");
    inner.className = "adm-nav-inner";

    var title = document.createElement("span");
    title.className = "adm-nav-title";
    title.textContent = "站长后台";
    inner.appendChild(title);

    var links = document.createElement("div");
    links.className = "adm-nav-links";
    NAV_ITEMS.forEach(function (item) {
      var a = document.createElement("a");
      a.className = "adm-nav-item";
      a.href = item.href;
      a.setAttribute("data-nav", item.key);
      a.textContent = item.label;
      links.appendChild(a);
    });
    inner.appendChild(links);
    nav.appendChild(inner);
    return nav;
  }

  /**
   * 渲染或更新导航：只在本页确认了真实站长（allowed === true）时把导航放进页面。
   * @returns {void}；副作用：删除旧导航节点、按需要重新构建并插入、同步高亮。
   * 每次调用都重新从页面推导高亮键，因此整页跳转到旧管理页后无需旧脚本配合即可正确高亮。
   */
  function render() {
    // 先移除旧节点（例如身份从站长切走后清空、或重复调用），保证 DOM 中最多一个导航。
    if (navEl && navEl.parentNode) navEl.parentNode.removeChild(navEl);
    navEl = null;
    if (!allowed || !document.body) return;

    activeKey = keyFromLocation() || activeKey;
    navEl = buildNav();
    var mount = document.getElementById("admNavMount");
    if (mount) {
      mount.appendChild(navEl);
    } else {
      // 旧管理页：插到 body 最前面；公共顶栏/公告条随后由 site-shell.js 插到更前面，形成「顶栏 → 公告条 → 后台导航 → 内容」。
      document.body.insertBefore(navEl, document.body.firstChild);
    }
    paintActive();
  }

  /**
   * 供 /owner/ 的 owner.js 调用：切换当前高亮的导航键（不触发页面跳转、不改 URL）。
   * @param {string} key 导航键（overview/posts/ann/messages/people/ranking/honeypot/visits）。
   * @returns {void}；若导航尚未渲染（例如身份回调稍后才到），只记录键，等 render() 时应用。
   */
  function setActive(key) {
    activeKey = String(key || "");
    paintActive();
  }

  // 对外暴露最小接口（供 owner.js 与测试读取；不暴露任何内部状态或凭据）。
  window.OwnerAdminNav = {
    items: NAV_ITEMS.map(function (x) { return { key: x.key, label: x.label, href: x.href }; }),
    setActive: setActive,
    render: render
  };

  /**
   * 初始化：订阅全站统一站长判定；只有 real owner 才允许导航出现在页面中。
   * 如果 site-config.js 没加载（MMOwner 缺失），保持不允许状态，绝不退回到“已登录就显示”。
   */
  function boot() {
    if (!window.MMOwner || typeof window.MMOwner.onChange !== "function") return;
    window.MMOwner.onChange(function (isOwner) {
      allowed = isOwner === true;
      // 任何身份变化都重新渲染：true → 在当前页面位置构建并高亮；false → 清空并移除，不残留链接。
      render();
    });
  }

  // owner-nav.js 带 defer，通常 DOM 已就绪；若在解析中加载则等 DOMContentLoaded。
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
