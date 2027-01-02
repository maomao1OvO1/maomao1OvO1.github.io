/* ============================================================================
 * 文件：owner/owner-nav.js —— 站长后台统一主导航组件。
 * 用途：在 /owner/ 与五个旧管理页（排行榜管理、用户管理、玩家汇总、旧留言箱、蜜罐看板）渲染同一组后台导航；
 *   按功能逻辑分为五组：总览（总览）/ 内容（文章、公告）/ 互动与用户（留言、用户与玩家、排行榜）/
 *   数据与安全（蜜罐、访问记录、全量请求）/ 系统（安全设置、API Token）。
 * 加载方：owner/index.html、owner/honeypot.html、games/admin.html、games/users.html、games/allplayers.html、
 *   games/contact-manager.html（均 defer，并在 site-config.js 之后）。
 * 依赖：window.MMOwner.onChange（site-config.js 的真实站长判定：真实 Firebase User + UID 匹配 + 邮箱已验证）。
 *   不直接读写 Firestore，不保存令牌；真站长会调用只读的 POST /api/owner/nav 获取留言/蜜罐/访问记录三栏真实未读数，
 *   并在对应列表/看板加载成功后调用 POST /api/owner/nav/read 记为已读（服务端时间戳，刷新不回）；短期 ID Token 只放 Authorization 头，用完即丢弃。
 * 权限与显隐：未确认真实站长时容器保持 hidden 且内容为空，游客与普通登录用户的 DOM 里不会出现后台导航链接；
 *   MMOwner.onChange 报告为真实站长时才渲染并显示，退出/降权立即清空并隐藏。这只是体验层的入口整理，每个页面与接口仍各自鉴权。
 * 高亮与挂载：旧管理页在 <body data-admin-page="..."> 标注导航键；/owner/ 由 owner.js 在切换标签时调用 OwnerAdminNav.setActive(key)；
 *   /owner/ 提供 <div id="admNavMount"></div>，没有 #admNavMount 的旧管理页把 <nav> 插到 body 最前面（公共顶栏/公告条由 site-shell.js 插到它前面）。
 * 修改注意：新增导航项只需改下面 NAV_ITEMS；改本文件后按惯例递增引用页的 ?v= 与 sw.js 预缓存版本（纯注释改动不递增）。
 * ============================================================================ */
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
    { key: "visits", label: "访问记录", href: "/owner/?tab=visits" },
    // 全量请求：Cloudflare Analytics Engine 边缘日志只读面板，与记录前端访问的「访问记录」独立。
    { key: "requests", label: "全量请求", href: "/owner/?tab=requests" },
    // 2026-12-31：站长通行密钥/密码 provider 与 API Token 管理（仅 /owner/ 内承载，不另行暴露旧页链接）。
    { key: "security", label: "安全设置", href: "/owner/?tab=security" },
    { key: "tokens", label: "API Token", href: "/owner/?tab=tokens" }
  ];
  // 导航分组定义：只影响视觉分组顺序与空间节奏，不改变 NAV_ITEMS 的 key / href 或对外接口。
  // 每组包含的 key 必须覆盖全部导航项且不重复；新增项时同时放进合适分组。
  var NAV_GROUPS = [
    { id: "home", label: "总览", keys: ["overview"] },
    { id: "content", label: "内容", keys: ["posts", "ann"] },
    { id: "people", label: "互动与用户", keys: ["messages", "people", "ranking"] },
    { id: "data", label: "数据与安全", keys: ["honeypot", "visits", "requests"] },
    { id: "system", label: "系统", keys: ["security", "tokens"] }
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
  // 2026-12-28 v4：三栏真实未读角标（留言/蜜罐/访问记录各自独立）。不轮询、不落盘、不存令牌；
  // 旧 v2 的“今日安全告警数”（alertsToday）不再用于导航，避免同一数字画在两栏且刷新又变 99+。
  var API_BASE = "https://maomao-admin-api.onrender.com";
  var NAV_URL = API_BASE + "/api/owner/nav";
  var READ_URL = API_BASE + "/api/owner/nav/read";
  var BADGE_KEYS = ["messages", "honeypot", "visits"];
  var badgeCounts = { messages: 0, honeypot: 0, visits: 0 }; // 0 = 不显示角标
  var badgeFetched = false;
  var badgeEpoch = 0;
  var badgeUser = null;
  var navReady = false;   // 首次未读数拉取完成前，markRead 先排队，避免旧未读数与失败回滚互相覆盖
  var readSeq = { messages: 0, honeypot: 0, visits: 0 };
  var pendingReads = {};   // 页面数据先加载完、导航尚未拿到站长身份时的待记已读栏目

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
      if (tab === "posts" || tab === "ann" || tab === "messages" || tab === "people" || tab === "visits" || tab === "requests" || tab === "security" || tab === "tokens") return tab;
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

  /** 取得导航项固定中文名（只读内部常量，绝不使用接口返回值）。 */
  function navLabel(key) {
    for (var i = 0; i < NAV_ITEMS.length; i++) if (NAV_ITEMS[i].key === key) return NAV_ITEMS[i].label;
    return "";
  }

  /** 把接口返回的单栏对象规整为安全非负整数（API 返回 {count,capped}；缺失/异常按 0）。 */
  function countFromSection(sec) {
    var n = (sec && typeof sec === "object") ? Number(sec.count) : 0;
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  /** 解析 /api/owner/nav(/read) 的三栏未读数；只认固定白名单栏目，不信任其它字段。 */
  function parseNavPayload(data) {
    var out = {};
    BADGE_KEYS.forEach(function (key) { out[key] = countFromSection(data && data[key]); });
    return out;
  }

  /** 给「留言」「蜜罐」「访问记录」三栏各自同步真实未读角标；0 不显示；只有 >99 才显示 99+。 */
  function updateBadges() {
    if (!navEl) return;
    Array.prototype.forEach.call(navEl.querySelectorAll("a.adm-nav-item"), function (a) {
      var key = a.getAttribute("data-nav");
      if (BADGE_KEYS.indexOf(key) < 0) return;
      var old = a.querySelector(".adm-nav-badge");
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var label = navLabel(key) || a.textContent || "";
      var n = badgeCounts[key] || 0;
      if (n > 0) {
        var visibleText = n > 99 ? "99+" : String(n);
        var b = document.createElement("span");
        b.className = "adm-nav-badge";
        b.setAttribute("aria-hidden", "true");
        b.textContent = visibleText;
        a.appendChild(b);
        // 数字本身对读屏隐藏，由链接的 aria-label 一次播报；aria-label 必须包含可见文本（链接文字 + 角标数字），
        // 以满足 WCAG 2.5.3 Label in Name（否则 axe label-content-name-mismatch）；99+ 时不虚报精确数字。
        a.setAttribute("aria-label", label + visibleText + (n > 99 ? "（超过 99 条未读）" : "（" + n + " 条未读）"));
      } else {
        a.removeAttribute("aria-label");
      }
    });
  }

  /** 拉取三栏真实未读数：只对真站长；失败静默清空角标并允许下次重试，不打印错误、不影响导航。 */
  function fetchNav(user) {
    if (!user || typeof user.getIdToken !== "function") return Promise.resolve();
    var epoch = ++badgeEpoch;
    return user.getIdToken().then(function (token) {
      return fetch(NAV_URL, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: "{}",
        mode: "cors",
        credentials: "omit",
        cache: "no-store"
      });
    }).then(function (res) {
      if (epoch !== badgeEpoch) return null;
      if (!res.ok) throw { code: "http-" + res.status };
      return res.json();
    }).then(function (data) {
      if (epoch !== badgeEpoch || data === null) return;
      var counts = parseNavPayload(data);
      BADGE_KEYS.forEach(function (key) { badgeCounts[key] = counts[key]; });
      updateBadges();
    }).catch(function () {
      if (epoch !== badgeEpoch) return;
      BADGE_KEYS.forEach(function (key) { badgeCounts[key] = 0; });
      badgeFetched = false; // 下次身份回调/刷新重试；不在当前页反复轮询
      updateBadges();
    });
  }

  /** 立即执行导航就绪前排队的 markRead（在首次未读拉取完成后调用，避免旧未读数覆盖刚清 0 的角标）。 */
  function flushPendingReads() {
    if (!navReady) return;
    Object.keys(pendingReads).forEach(function (key) {
      if (BADGE_KEYS.indexOf(key) < 0) return;
      delete pendingReads[key];
      markRead(key);
    });
  }

  /**
   * 把某栏记为已读：乐观先把该栏角标清 0（失败恢复原数），POST /api/owner/nav/read 让服务端记录已读时间。
   * 只能由真正展示该栏数据并成功加载的页面调用（owner.js 留言/访问、visit-log.js 访问、honeypot.js 蜜罐、旧留言页留言）。
   * @param {"messages"|"honeypot"|"visits"} section 栏目白名单；@returns {Promise<boolean>} 是否成功记已读。
   */
  function markRead(section) {
    if (BADGE_KEYS.indexOf(section) < 0) return Promise.resolve(false);
    if (!allowed || !badgeUser || !navReady || typeof badgeUser.getIdToken !== "function") {
      pendingReads[section] = true; // 页面数据先到、导航身份/首次未读数稍后到：等就绪后补记，避免与首次拉取竞态
      return Promise.resolve(false);
    }
    var user = badgeUser;
    var prev = badgeCounts[section] || 0;
    var seq = ++readSeq[section];
    badgeCounts[section] = 0;
    updateBadges();
    return user.getIdToken().then(function (token) {
      return fetch(READ_URL, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ section: section }),
        mode: "cors",
        credentials: "omit",
        cache: "no-store"
      });
    }).then(function (res) {
      if (seq !== readSeq[section]) return null;
      if (!res.ok) throw { code: "http-" + res.status };
      return res.json();
    }).then(function (data) {
      if (data === null) return false;
      if (!allowed || user !== badgeUser || seq !== readSeq[section]) return false;
      // 只采用本栏返回的新未读数（正常为 0）；不覆盖其它栏，避免并发 markRead 互相回写。
      var counts = parseNavPayload(data);
      badgeCounts[section] = counts[section] || 0;
      updateBadges();
      return true;
    }).catch(function () {
      if (allowed && user === badgeUser && seq === readSeq[section]) {
        badgeCounts[section] = prev; // 失败保持旧数，下次加载/刷新再试
        updateBadges();
      }
      return false;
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

    // 小屏滑动提示：桌面隐藏，窄屏显示在标题右侧，提示导航可横向滑动；仅装饰文本，不参与可访问名称。
    var hint = document.createElement("span");
    hint.className = "adm-nav-hint";
    hint.setAttribute("aria-hidden", "true");
    hint.textContent = "左右滑动查看更多 →";
    inner.appendChild(hint);

    // 分组容器：每组上方是小号分组标签、下方是紧凑等距的导航按钮；按钮仍保持 a.adm-nav-item[data-nav]。
    var groups = document.createElement("div");
    groups.className = "adm-nav-groups";
    NAV_GROUPS.forEach(function (group) {
      var g = document.createElement("div");
      g.className = "adm-nav-group";
      g.setAttribute("data-nav-group", group.id);
      var label = document.createElement("span");
      label.className = "adm-nav-group-label";
      label.textContent = group.label;
      g.appendChild(label);
      var row = document.createElement("div");
      row.className = "adm-nav-group-items";
      group.keys.forEach(function (key) {
        var item = null;
        for (var i = 0; i < NAV_ITEMS.length; i++) if (NAV_ITEMS[i].key === key) { item = NAV_ITEMS[i]; break; }
        if (!item) return;
        var a = document.createElement("a");
        a.className = "adm-nav-item";
        a.href = item.href;
        a.setAttribute("data-nav", item.key);
        a.textContent = item.label;
        row.appendChild(a);
      });
      g.appendChild(row);
      groups.appendChild(g);
    });
    inner.appendChild(groups);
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
    updateBadges();
  }

  /**
   * 供 /owner/ 的 owner.js 调用：切换当前高亮的导航键（不触发页面跳转、不改 URL）。
   * @param {string} key 导航键（overview/posts/ann/messages/people/ranking/honeypot/visits/requests/security/tokens）。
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
    render: render,
    markRead: markRead
  };

  /**
   * 初始化：订阅全站统一站长判定；只有 real owner 才允许导航出现在页面中。
   * 如果 site-config.js 没加载（MMOwner 缺失），保持不允许状态，绝不退回到“已登录就显示”。
   */
  function boot() {
    if (!window.MMOwner || typeof window.MMOwner.onChange !== "function") return;
    window.MMOwner.onChange(function (isOwner, user) {
      allowed = isOwner === true;
      if (!allowed) {
        // 非站长/退出：清空三栏角标、作废在途请求、丢弃待记已读，再移除导航（DOM 里不会残留数字）。
        BADGE_KEYS.forEach(function (key) { badgeCounts[key] = 0; readSeq[key]++; });
        pendingReads = {};
        badgeUser = null; badgeFetched = false; navReady = false; badgeEpoch++;
        render();
        return;
      }
      // 任何身份变化都重新渲染：true → 在当前页面位置构建并高亮；false → 清空并移除，不残留链接。
      badgeUser = user || null;
      render();
      if (!badgeFetched && user) {
        badgeFetched = true;
        navReady = false;
        fetchNav(user).then(function () {
          navReady = true;
          flushPendingReads();
        });
      } else {
        flushPendingReads();
      }
    });
  }

  // owner-nav.js 带 defer，通常 DOM 已就绪；若在解析中加载则等 DOMContentLoaded。
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
