/* ============================================================================
   文件：site-shell.js —— 全站共享外壳（顶部导航 / 移动抽屉 / 面包屑 / 页脚）
   ----------------------------------------------------------------------------
   用法：在需要统一外壳的页面 </body> 前加一行
         <script src="/site-shell.js?v=1" defer></script>
   它只负责「外壳」：导航、抽屉菜单、主题按钮（页面没有 #theme-toggle 时自动补）、
   面包屑、页脚；不改页面原有业务逻辑。需要沉浸式全屏的页面（塔防画布、太阳系、
   网页 TTS、围棋 Workbench、硬件测试子页）不接入，保留自己的返回入口。
   依赖：site-config.js（已提供 window.SITE_MODE / SITE_IS_LOCAL 与 site-system.css）
   ========================================================================== */
(function () {
  "use strict";

  if (window.__MM_SHELL_LOADED) return;
  window.__MM_SHELL_LOADED = true;
  if (document.body.classList.contains("mm-no-shell")) return;

  // 站点标志（极简星芒）
  var logoSvg =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M12 2.2c.6 5 3.8 8.2 8.8 8.8-5 .6-8.2 3.8-8.8 8.8-.6-5-3.8-8.2-8.8-8.8 5-.6 8.2-3.8 8.8-8.8Z"/>' +
    '<circle cx="19.2" cy="4.8" r="1.4"/>' +
    '<circle cx="4.6" cy="19.2" r="1"/>' +
    "</svg>";

  // 主导航（桌面顶部 + 移动抽屉共用）
  var NAV = [
    { id: "home", label: "首页", href: "/" },
    { id: "blog", label: "博客", href: "/blog/" },
    { id: "games", label: "游戏", href: "/games.html" },
    { id: "ranking", label: "排行榜", href: "/games/ranking.html" },
    { id: "hardware", label: "硬件测试", href: "/hardware-lab/" },
    { id: "works", label: "作品", href: "/photo.html" },
    { id: "music", label: "音乐", href: "/music.html" }
  ];

  // 抽屉里的补充入口（外链 + 内容角落）
  var EXTRA = [
    { label: "站长入口", href: "/owner/" },
    { label: "视频作品", href: "/video.html" },
    { label: "太阳系 3D", href: "/solar-system/" },
    { label: "网页 TTS", href: "/tts-web/" },
    { label: "JS 渲染演示", href: "/render.html" },
    { label: "在线工具站 ↗", href: "https://tools.maomaowang.top/", external: true },
    { label: "GitHub 主页 ↗", href: "https://github.com/maomao1OvO1", external: true }
  ];

  function currentPath() {
    var p = location.pathname || "/";
    if (p === "/index.html") p = "/";
    return p;
  }

  function activeId(path) {
    if (path === "/blog" || path.indexOf("/blog/") === 0) return "blog";
    if (path === "/games/ranking.html") return "ranking";
    if (path === "/games.html" || path.indexOf("/games/") === 0) return "games";
    if (path.indexOf("/hardware-lab") === 0 || path.indexOf("/camera-test") === 0) return "hardware";
    if (path === "/photo.html" || path === "/video.html") return "works";
    if (path === "/music.html") return "music";
    if (path === "/" || path === "/index.html") return "home";
    return "";
  }

  function el(tag, attrs, html) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (attrs[k] === null || attrs[k] === undefined || attrs[k] === false) return;
        if (k === "class") node.className = attrs[k];
        else if (k === "text") node.textContent = attrs[k];
        else if (k === "html") node.innerHTML = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    if (html) node.innerHTML = html;
    return node;
  }

  function linkList(items, className) {
    var frag = document.createDocumentFragment();
    items.forEach(function (it) {
      var a = el("a", {
        href: it.href,
        "data-nav": it.id || "",
        "aria-current": it.id && it.id === active ? "page" : null
      }, it.label);
      if (it.external) {
        a.target = "_blank";
        a.rel = "noopener";
      }
      frag.appendChild(a);
    });
    return frag;
  }

  var active = activeId(currentPath());

  /* ------------------------ 顶部导航 ------------------------ */
  var header = el("header", { class: "mm-header", id: "mmHeader" });
  // 注：若页面已有 #theme-toggle，下面会把它收进新顶栏（保持 main.js 绑定不变）
  var inner = el("div", { class: "mm-header-inner" });

  var brand = el("a", { class: "mm-brand", href: "/", "aria-label": "毛毛的网站 · 首页" });
  brand.innerHTML =
    '<span class="mm-brand-mark">' + logoSvg + "</span>" +
    '<span>maomaowang<span class="mm-brand-dim">.top</span></span>';

  var nav = el("nav", { class: "mm-nav", "aria-label": "主导航" });
  NAV.forEach(function (it) {
    var a = el("a", {
      href: it.href,
      "data-nav": it.id,
      "aria-current": it.id === active ? "page" : null
    }, it.label);
    nav.appendChild(a);
  });

  var actions = el("div", { class: "mm-header-actions" });

  // 2026-12-23：把 HTML 里静态的「返回主站」移到顶栏左侧（无 JS 时它仍固定在左上角）
  var staticBack = document.querySelector("body > .mm-back-home");
  if (staticBack) {
    staticBack.classList.add("mm-back-home--in-header");
    actions.appendChild(staticBack);
  }

  // 站长入口（所有外壳页面可见；移动端收进抽屉）
  actions.appendChild(el("a", {
    class: "mm-icon-btn mm-owner-link", href: "/owner/", "aria-label": "站长入口", title: "站长入口", text: "站长"
  }));

  // GitHub 快捷入口（外链）
  actions.appendChild(el("a", {
    class: "mm-icon-btn",
    href: "https://github.com/maomao1OvO1",
    target: "_blank",
    rel: "noopener",
    "aria-label": "GitHub 主页（新窗口）",
    title: "GitHub",
    html: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>'
  }));

  // 2026-12-24：首页的账号按钮收进共享顶栏（和主题、菜单同一行），不再固定在左下角压页脚。
  // 只有首页有 #accountBtn；其他页面没有这个元素就跳过。
  var accountBtn = document.getElementById("accountBtn");
  if (accountBtn) {
    accountBtn.classList.add("mm-account-btn");
    actions.classList.add("mm-has-account");
    actions.appendChild(accountBtn);
  }

  // 主题按钮：页面已有 #theme-toggle（首页 / main.js）就复用它，没有才新建
  var hasBirth = !!document.getElementById("theme-toggle");
  var themeBtn;
  if (hasBirth) {
    themeBtn = document.getElementById("theme-toggle");
    // 首页旧按钮复用到新顶栏，保留 main.js 绑定的 onclick / 图标逻辑
    themeBtn.classList.add("mm-icon-btn");
    themeBtn.removeAttribute("hidden");
    themeBtn.setAttribute("type", "button");
    if (!themeBtn.getAttribute("aria-label")) themeBtn.setAttribute("aria-label", "切换深浅色主题");
    if (!themeBtn.getAttribute("title")) themeBtn.setAttribute("title", "切换深浅色主题");
  } else {
    themeBtn = el("button", {
      class: "mm-icon-btn",
      id: "mmThemeBtn",
      type: "button",
      "aria-label": "切换深浅色主题",
      title: "切换深浅色主题",
      text: "🌙"
    });
  }

  function applyThemeIcon() {
    var dark = document.body.classList.contains("dark-mode");
    if (hasBirth) return; // 首页的图标由 main.js 自己维护
    themeBtn.textContent = dark ? "☀️" : "🌙";
  }
  function restoreTheme() {
    var dark = false;
    try { dark = localStorage.getItem("theme") === "dark"; } catch (e) {}
    if (dark) document.body.classList.add("dark-mode");
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    applyThemeIcon();
  }
  restoreTheme();
  if (!hasBirth) {
    themeBtn.addEventListener("click", function () {
      var dark = !document.body.classList.contains("dark-mode");
      document.body.classList.toggle("dark-mode", dark);
      document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
      try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch (e) {}
      applyThemeIcon();
    });
  }

  var menuBtn = el("button", {
    class: "mm-icon-btn mm-menu-btn",
    id: "mmMenuBtn",
    type: "button",
    "aria-label": "打开菜单",
    "aria-expanded": "false",
    "aria-controls": "mmDrawer",
    html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
  });
  // 无论旧按钮原来在页面哪个位置，都收进顶栏（移动节点不影响已绑定的事件监听）
  actions.appendChild(themeBtn);
  actions.appendChild(menuBtn);

  inner.appendChild(brand);
  inner.appendChild(nav);
  inner.appendChild(actions);
  header.appendChild(inner);

  /* ------------------------ 移动抽屉 ------------------------ */
  var drawer = el("div", {
    class: "mm-drawer",
    id: "mmDrawer",
    "aria-hidden": "true"
  });
  var panel = el("div", { class: "mm-drawer-panel", role: "dialog", "aria-modal": "true", "aria-label": "站点菜单" });
  var drawerHead = el("div", { class: "mm-drawer-head" });
  drawerHead.appendChild(el("p", { class: "mm-drawer-title", text: "导航" }));
  var closeBtn = el("button", {
    class: "mm-icon-btn",
    type: "button",
    "aria-label": "关闭菜单",
    html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  });
  drawerHead.appendChild(closeBtn);
  panel.appendChild(drawerHead);

  var drawerLinks = el("nav", { class: "mm-drawer-links", "aria-label": "移动端主导航" });
  NAV.forEach(function (it) {
    drawerLinks.appendChild(el("a", {
      href: it.href,
      "aria-current": it.id === active ? "page" : null
    }, it.label));
  });
  panel.appendChild(drawerLinks);
  panel.appendChild(el("p", { class: "mm-drawer-label", text: "更多" }));
  var extraLinks = el("nav", { class: "mm-drawer-links", "aria-label": "更多入口" });
  EXTRA.forEach(function (it) {
    var a = el("a", { href: it.href }, it.label);
    if (it.external) { a.target = "_blank"; a.rel = "noopener"; }
    extraLinks.appendChild(a);
  });
  panel.appendChild(extraLinks);
  panel.appendChild(el("p", {
    class: "mm-drawer-foot",
    text: "毛毛的网站 · 一个学生自己写、自己托管的小站。本地写，出门用手机接着写。"
  }));
  drawer.appendChild(panel);

  function openDrawer() {
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    menuBtn.setAttribute("aria-expanded", "true");
    document.body.classList.add("mm-menu-open");
    restores = document.activeElement;
    setTimeout(function () { closeBtn.focus(); }, 30);
    document.addEventListener("keydown", onKey, true);
  }
  function closeDrawer() {
    if (!drawer.classList.contains("is-open")) return;
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    menuBtn.setAttribute("aria-expanded", "false");
    document.body.classList.remove("mm-menu-open");
    document.removeEventListener("keydown", onKey, true);
    if (restores && restores.focus) restores.focus();
  }
  var restores = null;
  function onKey(e) {
    if (e.key === "Escape") { closeDrawer(); return; }
    if (e.key !== "Tab") return;
    var focusable = panel.querySelectorAll('a[href], button:not([disabled])');
    if (!focusable.length) return;
    var first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  menuBtn.addEventListener("click", openDrawer);
  closeBtn.addEventListener("click", closeDrawer);
  drawer.addEventListener("click", function (e) { if (e.target === drawer) closeDrawer(); });
  drawer.addEventListener("click", function (e) {
    var a = e.target.closest ? e.target.closest("a") : null;
    if (a) closeDrawer();
  });

  /* ------------------------ 面包屑 ------------------------ */
  function buildCrumbs() {
    var path = currentPath();
    if (path === "/" || path === "/construction.html") return null;
    var nav = el("nav", { class: "mm-crumbs", "aria-label": "面包屑" });
    function add(text, href, isCurrent) {
      if (nav.childNodes.length) {
        nav.appendChild(el("span", { class: "mm-crumb-sep", "aria-hidden": "true", text: "/" }));
      }
      if (isCurrent || !href) {
        nav.appendChild(el("span", { "aria-current": "page", text: text }));
      } else {
        nav.appendChild(el("a", { href: href, text: text }));
      }
    }
    add("首页", "/", false);
    var pageTitle = (document.title || "页面").replace(/\s*[·|—]\s*毛毛.*$/, "").trim();
    if (path === "/blog" || path.indexOf("/blog/") === 0) {
      if (path === "/blog/" || path === "/blog") { add("博客", null, true); }
      else { add("博客", "/blog/", false); add(pageTitle.slice(0, 40), null, true); }
      return nav;
    }

    if (path === "/games.html") add("游戏", null, true);
    else if (path === "/games/ranking.html") { add("游戏", "/games.html", false); add("排行榜", null, true); }
    else if (path.indexOf("/games/") === 0) { add("游戏", "/games.html", false); add(pageTitle.slice(0, 30), null, true); }
    else if (path.indexOf("/hardware-lab") === 0) {
      if (path === "/hardware-lab/" || path === "/hardware-lab/index.html") add("硬件测试", null, true);
      else { add("硬件测试", "/hardware-lab/", false); add(pageTitle.slice(0, 30), null, true); }
    } else if (path.indexOf("/camera-test") === 0) {
      if (path === "/camera-test/" || path === "/camera-test/index.html") add("硬件测试", null, true);
      else { add("硬件测试", "/hardware-lab/", false); add(pageTitle.slice(0, 30), null, true); }
    } else if (path === "/photo.html") add("作品 · 摄影", null, true);
    else if (path === "/video.html") add("作品 · 视频", null, true);
    else if (path === "/music.html") add("音乐", null, true);
    else if (path === "/render.html") add("JS 渲染演示", null, true);
    else if (path === "/solar-system/") add("太阳系 3D", null, true);
    else if (path === "/tts-web/") add("网页 TTS", null, true);
    else add(pageTitle.slice(0, 30), null, true);
    return nav;
  }
  var crumbs = buildCrumbs();

  /* ------------------------ 页脚 ------------------------ */
  var footer = el("footer", { class: "mm-footer" });
  footer.innerHTML =
    '<div class="mm-footer-inner">' +
      '<div>' +
        '<a class="mm-footer-brand" href="/"><span class="mm-brand-mark">' + logoSvg + "</span><span>毛毛的网站</span></a>" +
        '<p class="mm-footer-tagline">一个学生自己写、自己自托管的小站。从界面、代码到上线，一个人折腾出来的东西。</p>' +
      "</div>" +
      "<div><h3>页面</h3><ul>" +
        '<li><a href="/">首页</a></li>' +
        '<li><a href="/blog/">博客</a></li>' +
        '<li><a href="/games.html">游戏大厅</a></li>' +
        '<li><a href="/games/ranking.html">排行榜</a></li>' +
        '<li><a href="/hardware-lab/">硬件测试</a></li>' +
        '<li><a href="/photo.html">摄影</a></li>' +
        '<li><a href="/video.html">视频</a></li>' +
        '<li><a href="/music.html">音乐</a></li>' +
      "</ul></div>" +
      "<div><h3>作品与工具</h3><ul>" +
        '<li><a href="https://tools.maomaowang.top/" target="_blank" rel="noopener">在线工具站 Baigong ↗</a></li>' +
        '<li><a href="https://maomaowang.top/nfc-tap-9f3a/" target="_blank" rel="noopener">音乐站 NFC ↗</a></li>' +
        '<li><a href="/solar-system/">太阳系 3D</a></li>' +
        '<li><a href="/tts-web/">网页 TTS</a></li>' +
        '<li><a href="/render.html">JS 渲染演示</a></li>' +
        '<li><a href="https://github.com/maomao1OvO1" target="_blank" rel="noopener">GitHub ↗</a></li>' +
      "</ul></div>" +
    "</div>" +
    '<div class="mm-footer-bottom">' +
      "<span>© " + new Date().getFullYear() + " 毛毛 · 自己写、自己托管</span>" +
      "<span>当前：<code>" + (window.SITE_MODE || "unknown") + "</code>" +
      (window.SITE_IS_LOCAL ? " · 本地预览" : "") + "</span>" +
    "</div>";

  /* ------------------------ 挂到页面 ------------------------ */
  document.body.insertBefore(header, document.body.firstChild);
  // 2026-12-24：全站公告栏。优先读 Firestore site_announcement/current（公开读），失败/未配置回退 site-config.js
  (function () {
    var annModalDone = false;
    var annModalAckMemory = {};
    // 公告链接兼容：优先 links 数组 [{url,text}]；旧数据/旧回退配置只有 link/linkText 时当作一条。
    function annLinks(a) {
      var out = [];
      a = a || {};
      if (Array.isArray(a.links)) {
        a.links.forEach(function (item) {
          if (!item || typeof item.url !== "string" || !item.url) return;
          out.push({ url: item.url, text: typeof item.text === "string" ? item.text : "" });
        });
        return out;
      }
      if (typeof a.link === "string" && a.link) {
        out.push({ url: a.link, text: typeof a.linkText === "string" ? a.linkText : "" });
      }
      return out;
    }
    function fieldLinks(f) {
      var out = [];
      if (f && f.links && f.links.arrayValue) {
        var vals = f.links.arrayValue.values;
        if (Array.isArray(vals)) {
          vals.forEach(function (v) {
            var m = (v && v.mapValue && v.mapValue.fields) || {};
            var url = m.url && m.url.stringValue;
            if (typeof url === "string" && url) out.push({ url: url, text: (m.text && m.text.stringValue) || "" });
          });
        }
        return out;
      }
      if (f && f.link && typeof f.link.stringValue === "string" && f.link.stringValue) {
        out.push({ url: f.link.stringValue, text: (f.linkText && f.linkText.stringValue) || "" });
      }
      return out;
    }
    function openAnnModal(a, links, id) {
      var previousFocus = document.activeElement;
      var savedY = window.scrollY || window.pageYOffset || 0;
      var previousOverflow = document.body.style.overflow;
      var backdrop = el("div", { class: "mm-ann-modal-backdrop" });
      var dialog = el("div", { class: "mm-ann-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "mmAnnModalTitle" });
      var head = el("div", { class: "mm-ann-modal-head" });
      head.appendChild(el("span", { class: "mm-announcement-pill", text: "公告" }));
      head.appendChild(el("h2", { class: "mm-ann-modal-title", id: "mmAnnModalTitle", text: "站点公告" }));
      var body = el("div", { class: "mm-ann-modal-body" });
      var text = el("p", { class: "mm-ann-modal-text", text: a.text });
      body.appendChild(text);
      if (links.length) {
        var linkBox = el("div", { class: "mm-ann-modal-links" });
        links.forEach(function (l, i) {
          if (i) linkBox.appendChild(el("span", { class: "mm-ann-modal-sep", "aria-hidden": "true", text: "·" }));
          var link = el("a", { href: l.url, text: l.text || "查看详情" });
          link.setAttribute("target", "_blank");
          link.setAttribute("rel", "noopener");
          linkBox.appendChild(link);
        });
        body.appendChild(linkBox);
      }
      var foot = el("div", { class: "mm-ann-modal-foot" });
      var ok = el("button", { type: "button", class: "mm-btn mm-ann-modal-ok", text: "确定" });
      foot.appendChild(ok);
      dialog.appendChild(head); dialog.appendChild(body); dialog.appendChild(foot); backdrop.appendChild(dialog);
      document.body.appendChild(backdrop);
      document.body.style.overflow = "hidden";

      function focusable() {
        return Array.prototype.slice.call(dialog.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(function (n) {
          return n && n.offsetParent !== null;
        });
      }
      function onKeydown(e) {
        if (e.key === "Escape") { e.preventDefault(); return; }
        if (e.key !== "Tab") return;
        var f = focusable();
        if (!f.length) { e.preventDefault(); ok.focus(); return; }
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
          e.preventDefault(); first.focus();
        }
      }
      function close() {
        document.removeEventListener("keydown", onKeydown, true);
        annModalAckMemory[id] = true;
        try { localStorage.setItem("mm_ann_modal_ack_" + id, "1"); } catch (e) {}
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        document.body.style.overflow = previousOverflow;
        window.scrollTo(0, savedY);
        if (previousFocus && previousFocus !== document.body && previousFocus.focus && document.documentElement.contains(previousFocus)) {
          try { previousFocus.focus(); } catch (e) {}
        } else if (document.activeElement && document.activeElement.blur) {
          try { document.activeElement.blur(); } catch (e) {}
        }
      }
      ok.addEventListener("click", close);
      backdrop.addEventListener("mousedown", function (e) { if (e.target === backdrop) e.preventDefault(); });
      dialog.addEventListener("mousedown", function (e) {
        if (e.target && e.target.closest && e.target.closest("a, button, input, select, textarea, [tabindex]")) return;
        e.preventDefault();
      });
      document.addEventListener("keydown", onKeydown, true);
      ok.focus();
      requestAnimationFrame(function () { if (dialog.isConnected) ok.focus(); });
    }
    function show(a) {
    if (!a || a.enabled === false || !a.text) return;
    if (a.pages === "home" && !(location.pathname === "/" || location.pathname === "/index.html")) return;
    var annId = String(a.id || "default");
    var links = annLinks(a);
    // 弹窗独立于公告条的 mm_ann_closed 判断；/owner/ 后台不弹。必须先点“确定”才写入 ack。
    if (!annModalDone && !/^\/owner(?:\/|$)/.test(location.pathname)) {
      annModalDone = true;
      var modalAcked = !!annModalAckMemory[annId];
      if (!modalAcked) { try { modalAcked = localStorage.getItem("mm_ann_modal_ack_" + annId) === "1"; } catch (e) {} }
      if (!modalAcked) openAnnModal(a, links, annId);
    }
    var key = "mm_ann_closed_" + annId;
    try { if (localStorage.getItem(key) === "1") return; } catch (e) {}
    var bar = el("div", { class: "mm-announcement", role: "region", "aria-label": "站点公告" });
    var txt = el("span", { class: "mm-announcement-text" });
    if (links.length) {
      txt.textContent = a.text;
      links.forEach(function (l, i) {
        txt.appendChild(document.createTextNode(i === 0 ? " " : " · "));
        var link = el("a", { href: l.url, text: l.text || "查看详情" });
        link.setAttribute("target", "_blank"); link.setAttribute("rel", "noopener"); txt.appendChild(link);
      });
    } else txt.textContent = a.text;
    var viewport = el("div", { class: "mm-announcement-viewport" });
    var track = el("div", { class: "mm-announcement-track" });
    track.appendChild(txt); viewport.appendChild(track);
    // 公告栏自己的控件：单色内联 SVG（不再用彩色 emoji），和文字同条、无独立底板。
    // 暂停/继续图标；aria-label / aria-pressed / title 在点击时同步切换。
    var ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2"></rect><rect x="13.5" y="5" width="4" height="14" rx="1.2"></rect></svg>';
    var ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6L19 12z"></path></svg>';
    var ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
    var pause = el("button", { type: "button", class: "mm-announcement-btn mm-announcement-pause", "aria-label": "暂停公告滚动", "aria-pressed": "false", title: "暂停公告滚动", html: ICON_PAUSE });
    pause.hidden = true;
    pause.addEventListener("click", function () {
      var paused = bar.classList.toggle("is-paused");
      pause.setAttribute("aria-pressed", paused ? "true" : "false");
      pause.setAttribute("aria-label", paused ? "继续公告滚动" : "暂停公告滚动");
      pause.setAttribute("title", paused ? "继续公告滚动" : "暂停公告滚动");
      pause.innerHTML = paused ? ICON_PLAY : ICON_PAUSE;
    });
    var close = el("button", { type: "button", class: "mm-announcement-btn mm-announcement-close", "aria-label": "关闭公告", title: "关闭公告", html: ICON_CLOSE });
    close.addEventListener("click", function () { bar.hidden = true; try { localStorage.setItem(key, "1"); } catch (e) {} });
    var actions = el("div", { class: "mm-announcement-actions" });
    actions.appendChild(pause); actions.appendChild(close);
    bar.appendChild(el("span", { class: "mm-announcement-pill", text: "公告" })); bar.appendChild(viewport); bar.appendChild(actions);
    // 放在 header 后面：无论静态配置还是 Firestore 异步返回，位置都在导航下方（不吸顶）
    document.body.insertBefore(bar, header.nextSibling);
    // 长公告自动横向滚动（短公告保持居中不滚）。减弱动效用户不滚动，保留可换行阅读。
    requestAnimationFrame(function () {
      if (!bar.isConnected) return;
      var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) return;
      if (txt.scrollWidth <= viewport.clientWidth + 2) return;
      var clone = txt.cloneNode(true);
      clone.classList.add("mm-announcement-clone");
      clone.setAttribute("aria-hidden", "true");
      Array.prototype.forEach.call(clone.querySelectorAll("a, button"), function (n) { n.tabIndex = -1; });
      track.appendChild(clone);
      bar.classList.add("is-scrolling");
      track.classList.add("is-scrolling");
      pause.hidden = false;
      var seconds = Math.max(10, txt.scrollWidth / 55);
      track.style.setProperty("--mm-ann-duration", seconds.toFixed(1) + "s");
    });
    }
    var fallback = window.SITE_ANNOUNCEMENT;
    // 公开的 Firebase Web API Key（与 firebase-config.js 相同，仅用于公开读 Firestore；不是密钥）
    var FS_KEY = "AIzaSyCa7M7dFqDlilAtniesykU97PWb--S_EX8";
    fetch("https://firestore.googleapis.com/v1/projects/maomao-3c9ef/databases/(default)/documents/site_announcement/current?key=" + FS_KEY, { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("no announcement"); return r.json(); })
      .then(function (doc) {
        var f = doc.fields || {};
        var a = {
          enabled: f.enabled && f.enabled.booleanValue === true,
          id: f.id && f.id.stringValue,
          text: f.text && f.text.stringValue,
          links: fieldLinks(f),
          pages: f.pages && f.pages.stringValue
        };
        show(a);
      })
      .catch(function () { show(fallback); });
  })();
  document.body.insertBefore(drawer, header.nextSibling);
  if (crumbs) document.body.insertBefore(crumbs, drawer.nextSibling);
  // 2026-12-24：公告栏放到顶部导航下方、面包屑/正文上方（普通文档流，不吸顶）；必须放在这里，避免被抽屉/面包屑顺序插到下方
  var annNode = document.querySelector(".mm-announcement");
  if (annNode) document.body.insertBefore(annNode, header.nextSibling);

  // 可访问性：正文主区域（新页面自带 <main id="main">；旧页面则尽量找 main）
  var skip = el("a", { class: "mm-skip-link", href: "#mmMain" }, "跳到正文");
  var main = document.querySelector("main, [role='main']");
  if (main) {
    if (!main.id) main.id = "mmMain";
    skip.setAttribute("href", "#" + main.id);
  } else {
    // 旧页面没有 <main>：把「第一个正文元素」作为跳转目标（跳过导航）
    var cand = null;
    for (var ci = 0; ci < document.body.children.length; ci++) {
      var ch = document.body.children[ci];
      if (ch === header || ch === drawer || ch === crumbs) continue;
      if (/^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE)$/.test(ch.tagName)) continue;
      cand = ch; break;
    }
    if (cand) {
      if (!cand.id) cand.id = "mmMain";
      cand.setAttribute("tabindex", "-1");
      skip.setAttribute("href", "#" + cand.id);
    } else {
      skip.setAttribute("href", "#mmHeader");
    }
  }
  document.body.insertBefore(skip, document.body.firstChild);

  // 旧页面接入：body 原有左右内边距会让顶栏/页脚缩进去，用负边距让外壳通栏
  var legacyShell = !document.body.classList.contains("mm-page");
  if (legacyShell) {
    var cs = window.getComputedStyle(document.body);
    var ml = parseFloat(cs.paddingLeft) || 0;
    var mr = parseFloat(cs.paddingRight) || 0;
    header.style.marginLeft = (-ml) + "px";
    header.style.marginRight = (-mr) + "px";
    footer.style.marginLeft = (-ml) + "px";
    footer.style.marginRight = (-mr) + "px";
  }

  // 旧页面的固定返回按钮与共享导航重复，接入外壳后统一隐藏
  document.body.classList.add("mm-has-shell");
  var style = document.createElement("style");
  style.textContent =
    "body.mm-has-shell .back-home,body.mm-has-shell .back-games,body.mm-has-shell .hardware-back{display:none!important}body.mm-has-shell #hardware-theme-toggle{display:none!important}" +
    "body.mm-has-shell.mm-page{position:relative}";
  document.head.appendChild(style);

  document.body.appendChild(footer);

  /* ------------------------ C：轻量加载/过渡（2026-12-23） ------------------------ */
  // 1) 懒加载图片淡入（图片本来就在加载时，不隐藏已加载/缓存命中的图）
  (function () {
    var imgs = document.querySelectorAll('img[loading="lazy"]');
    for (var i = 0; i < imgs.length; i++) {
      (function (img) {
        if (img.complete) return;
        img.classList.add('mm-img-pending');
        function ready() {
          img.classList.remove('mm-img-pending');
          img.classList.add('mm-img-ready');
        }
        img.addEventListener('load', ready, { once: true });
        img.addEventListener('error', ready, { once: true });
      })(imgs[i]);
    }
  })();

  // 2) 离线提示条（只提示，不阻塞操作；恢复网络自动收起）
  (function () {
    var banner = document.createElement('div');
    banner.className = 'mm-net-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.hidden = true;
    document.body.appendChild(banner);
    function update() {
      var offline = navigator.onLine === false;
      banner.hidden = !offline;
      banner.textContent = offline ? '当前离线 —— 部分内容可能加载失败' : '';
    }
    window.addEventListener('offline', update);
    window.addEventListener('online', update);
    update();
  })();


  /* ------------------------ 按钮按触反馈兜底（Pointer/Mouse/Touch） ------------------------ */
  (function () {
    var selector = "button, .btn, .mm-btn, .mm-icon-btn, .mm-back-home";
    var pressed = null;
    function clear() { if (pressed) { pressed.classList.remove("is-pressed"); pressed = null; } }
    function press(e) {
      if (e.type === "pointerdown" && e.button !== undefined && e.button !== 0) return;
      var t = e.target && e.target.closest ? e.target.closest(selector) : null;
      if (!t || t.disabled) return;
      clear();
      pressed = t;
      t.classList.add("is-pressed");
    }
    document.addEventListener("pointerdown", press, { passive: true, capture: true });
    document.addEventListener("mousedown", press, { passive: true, capture: true });
    document.addEventListener("touchstart", press, { passive: true, capture: true });
    ["pointerup", "pointercancel", "mouseup", "touchend", "touchcancel"].forEach(function (ev) {
      document.addEventListener(ev, clear, { passive: true, capture: true });
    });
    window.addEventListener("blur", clear);
  })();


  /* ------------------------ 多态按钮：模式/AI先手 选中态与 ARIA（2026-12-23） ------------------------ */
  (function () {
    function fnName(b) {
      var oc = b.getAttribute("onclick") || "";
      var m = oc.match(/^\s*(setMode|startGame|toggleAIFirst)\s*\(/);
      return m ? m[1] : "";
    }
    function syncGroup(btn) {
      var name = fnName(btn);
      if (name === "setMode" || name === "startGame") {
        var p = btn.parentElement;
        if (!p) return;
        var sib = p.querySelectorAll("button[onclick]");
        for (var i = 0; i < sib.length; i++) {
          var on = sib[i] === btn;
          sib[i].classList.toggle("is-selected", on);
          sib[i].setAttribute("aria-pressed", on ? "true" : "false");
        }
      } else if (name === "toggleAIFirst") {
        var onAI = /开启/.test(btn.textContent || "");
        btn.classList.toggle("is-selected", onAI);
        btn.setAttribute("aria-pressed", onAI ? "true" : "false");
      }
    }
    function initGroups() {
      var seen = {};
      var all = document.querySelectorAll("button[onclick]");
      for (var i = 0; i < all.length; i++) {
        var n = fnName(all[i]);
        if (!n) continue;
        if (n === "toggleAIFirst") { syncGroup(all[i]); continue; }
        if (seen[n]) continue;
        seen[n] = true;
        // 只在按钮所在容器里找第一枚未标记的，作为默认选中
        var p = all[i].parentElement;
        var sib = p ? p.querySelectorAll("button[onclick]") : [];
        var picked = null;
        for (var j = 0; j < sib.length; j++) { if (fnName(sib[j]) === n) { picked = sib[j]; break; } }
        if (picked) syncGroup(picked);
      }
    }
    document.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button[onclick]") : null;
      if (!b) return;
      var n = fnName(b);
      if (!n) return;
      // 等内联 onclick 执行完再同步（AI 先手文案在 onclick 里更新）
      window.setTimeout(function () { syncGroup(b); }, 0);
    });
    initGroups();
  })();

})();
