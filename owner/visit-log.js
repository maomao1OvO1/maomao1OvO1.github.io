/* ============================================================================
 * 文件：owner/visit-log.js —— 站长后台共用「访问记录」组件（2026-12-28 新增）
 * 被谁加载：/owner/（站长中心「访问记录」标签）与 /owner/honeypot.html（蜜罐看板「访问记录」面板）。
 * 依赖：window.MMOwner（site-config.js 提供的真实站长判定）、window.firebase.auth（仅取短期 ID Token）。
 * 数据接口（全部 POST，Bearer ID Token 只放 Authorization 头，不写 URL / 本地存储 / 控制台）：
 *   /api/visit-log/list   分页列表（limit/beforeTs/fromTs/toTs/path/ip/device）
 *   /api/visit-log/stats  今日与最近样本概览
 *   /api/visit-log/delete 删除单条 {id}
 *   /api/visit-log/clear  清空 {confirm:true}（页面里先做一次浏览器二次确认）
 * 权限：未登录/普通用户/邮箱未验证 → 不请求、不渲染数据；401/403 清空已加载数据并显示中文原因。
 * 安全：所有字段（IP、UA、URL、标题、路径、来源……）都是不可信输入，一律 createElement + textContent 写入，
 *       从不使用 innerHTML；JSON 详情放在 textContent 的 <pre> 里；CSV 只在本地生成并转义引号。
 * 修改注意：改本文件后同步 bump 引用页 owner/visit-log.js?v= 与 sw.js 预缓存（由统一收尾流程处理）。
 * ========================================================================== */
(function () {
  "use strict";

  var API_BASE = "https://maomao-admin-api.onrender.com";
  var LIMIT_DEFAULT = 50;
  var DEVICE_LABELS = { mobile: "手机", tablet: "平板", desktop: "桌面", bot: "机器人/脚本", unknown: "未知" };

  var state = {
    root: null,
    ownerReady: false,
    loadedOnce: false,
    listLoading: false,
    statsLoading: false,
    seq: 0,
    items: [],
    nextCursor: null,
    stats: null
  };
  var ui = {};

  /** 创建元素并写入纯文本：所有不可信字段都经这里进入页面。 */
  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }

  function $(id) { return document.getElementById(id); }

  /** 当前 Firebase 用户；SDK 没加载时返回 null（绝不用本地缓存冒充登录）。 */
  function currentUser() {
    try { return (window.firebase && window.firebase.auth) ? (firebase.auth().currentUser || null) : null; } catch (e) { return null; }
  }

  /** 真实站长判定：优先用全站统一 MMOwner.isOwner（UID 匹配 + 邮箱已验证）；缺失时只做同规则兜底。 */
  function isOwnerUser(user) {
    if (!user) return false;
    try {
      if (window.MMOwner && typeof window.MMOwner.isOwner === "function") return window.MMOwner.isOwner(user) === true;
      return !!(window.SITE_OWNER_UID && user.uid === window.SITE_OWNER_UID && user.emailVerified === true);
    } catch (e) { return false; }
  }

  /** 北京时间展示（Asia/Shanghai）；无效时间给「时间未知」。 */
  function formatTime(ms) {
    var d = new Date(Number(ms));
    if (isNaN(d.getTime())) return "时间未知";
    try {
      return new Intl.DateTimeFormat("zh-CN", {
        timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
      }).format(d);
    } catch (e) { return d.toLocaleString("zh-CN"); }
  }

  /** 显示/隐藏提示条；kind 为 error / ok / 空。 */
  function setNotice(text, kind) {
    if (!ui.notice) return;
    if (!text) { ui.notice.hidden = true; ui.notice.textContent = ""; ui.notice.className = "vl-notice"; return; }
    ui.notice.textContent = String(text);
    ui.notice.className = "vl-notice" + (kind ? " is-" + kind : "");
    ui.notice.hidden = false;
  }

  /** 把状态码翻成中文，只用于提示条，不输出原始异常/令牌。 */
  function statusMessage(status) {
    if (status === 429) return "操作太频繁，请稍后再试。";
    if (status === 413) return "请求内容过大，已拒绝。";
    if (status === 500) return "后台服务暂时不可用，请稍后再试。";
    if (status === 503) return "请求超时，请稍后再试。";
    return "操作失败，请稍后再试。";
  }

  /** 提示区状态：登录过期 / 没有权限时清空全部已显示数据，防止旧数据残留在页面里。 */
  function showForbidden(message) {
    state.seq++;
    state.loadedOnce = true; // 防止切标签/可见性检查立刻自动重试同一失败；站长可手动点「刷新数据」再试
    state.listLoading = false;
    state.statsLoading = false;
    state.items = [];
    state.nextCursor = null;
    state.stats = null;
    renderStats(null);
    if (ui.list) ui.list.textContent = "";
    if (ui.more) ui.more.hidden = true;
    if (ui.count) ui.count.textContent = "";
    if (ui.export) ui.export.disabled = true;
    showEmpty("现在看不了访问记录", message || "登录状态已过期或当前账号没有权限。");
    setNotice(message || "登录状态已过期，请重新登录站长账号。", "error");
    setBusy(false);
  }

  /** 列表区的空/错误/加载状态。 */
  function showEmpty(title, text) {
    if (!ui.empty) return;
    ui.empty.hidden = false;
    if (ui.emptyTitle) ui.emptyTitle.textContent = String(title || "");
    if (ui.emptyText) ui.emptyText.textContent = String(text || "");
  }
  function hideEmpty() { if (ui.empty) ui.empty.hidden = true; }

  /** 按钮忙碌态；刷新中禁用重复点击。 */
  function setBusy(busy) {
    if (!ui.refresh) return;
    ui.refresh.disabled = !!busy;
    ui.refresh.textContent = busy ? "刷新中…" : "刷新数据";
    if (ui.clear) ui.clear.disabled = !!busy;
    if (ui.more) ui.more.disabled = !!busy;
    if (ui.apply) ui.apply.disabled = !!busy;
  }

  /** 授权请求：只在当前用户仍是真实站长时取 ID Token，并放到 Authorization 头。 */
  function apiFetch(path, body) {
    var user = currentUser();
    if (!isOwnerUser(user)) return Promise.reject({ code: "no-owner" });
    return user.getIdToken().then(function (token) {
      return fetch(API_BASE + path, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(body || {}),
        mode: "cors",
        credentials: "omit",
        cache: "no-store"
      });
    });
  }

  /* ---------------- 组装界面（所有节点用 DOM API，不拼 innerHTML） ---------------- */
  function buildHeader() {
    var head = make("div", "vl-toolbar");
    var left = make("div", "vl-toolbar-main");
    left.appendChild(make("h2", "vl-title", "访问记录"));
    ui.updated = make("p", "vl-updated", "还没加载；点「刷新数据」读取最新访问。");
    left.appendChild(ui.updated);
    head.appendChild(left);

    var actions = make("div", "vl-actions");
    ui.refresh = make("button", "vl-btn vl-btn--primary", "刷新数据");
    ui.refresh.type = "button"; ui.refresh.id = "vlRefresh";
    ui.export = make("button", "vl-btn", "导出 CSV");
    ui.export.type = "button"; ui.export.id = "vlExport"; ui.export.disabled = true;
    ui.clear = make("button", "vl-btn vl-btn--danger", "清空记录");
    ui.clear.type = "button"; ui.clear.id = "vlClear"; ui.clear.disabled = true;
    actions.appendChild(ui.refresh); actions.appendChild(ui.export); actions.appendChild(ui.clear);
    head.appendChild(actions);
    return head;
  }

  function buildField(labelText, input) {
    var label = make("label", "vl-field");
    label.appendChild(make("span", "vl-field-label", labelText));
    label.appendChild(input);
    return label;
  }

  function buildFilters() {
    ui.form = make("form", "vl-filters");
    ui.form.id = "vlFilters";
    ui.form.setAttribute("aria-label", "访问记录筛选");

    ui.from = make("input"); ui.from.type = "datetime-local"; ui.from.id = "vlFrom";
    ui.to = make("input"); ui.to.type = "datetime-local"; ui.to.id = "vlTo";
    ui.ip = make("input"); ui.ip.type = "text"; ui.ip.id = "vlIp"; ui.ip.maxLength = 64; ui.ip.placeholder = "例如 1.2.3.4";
    ui.path = make("input"); ui.path.type = "text"; ui.path.id = "vlPath"; ui.path.maxLength = 256; ui.path.placeholder = "例如 /games.html";
    ui.device = make("input"); ui.device.type = "text"; ui.device.id = "vlDevice"; ui.device.maxLength = 128; ui.device.placeholder = "例如 Chrome / Windows";
    var sel = make("select"); sel.id = "vlLimit";
    [20, 50, 100, 200].forEach(function (n) {
      var o = document.createElement("option"); o.value = String(n); o.textContent = String(n) + " 条/页";
      if (n === LIMIT_DEFAULT) o.selected = true;
      sel.appendChild(o);
    });
    ui.limit = sel;

    ui.form.appendChild(buildField("开始时间（本地）", ui.from));
    ui.form.appendChild(buildField("结束时间（本地）", ui.to));
    ui.form.appendChild(buildField("IP / 访客标识", ui.ip));
    ui.form.appendChild(buildField("路径 / 标题", ui.path));
    ui.form.appendChild(buildField("设备 / 浏览器 / 系统", ui.device));
    ui.form.appendChild(buildField("每页条数", ui.limit));

    var btns = make("div", "vl-filter-actions");
    ui.apply = make("button", "vl-btn vl-btn--primary", "应用筛选");
    ui.apply.type = "submit"; ui.apply.id = "vlApply";
    ui.reset = make("button", "vl-btn", "重置");
    ui.reset.type = "button"; ui.reset.id = "vlReset";
    btns.appendChild(ui.apply); btns.appendChild(ui.reset);
    ui.form.appendChild(btns);
    return ui.form;
  }

  function buildStats() {
    ui.statsWrap = make("section", "vl-stats-wrap");
    ui.statsWrap.setAttribute("aria-label", "访问概览");
    ui.statsCards = make("div", "vl-stats");
    ui.statsCards.id = "vlStatsCards";
    ui.breakdowns = make("div", "vl-breakdowns");
    ui.breakdowns.id = "vlBreakdowns";
    ui.statsHint = make("p", "vl-hint", "概览由今日与最近样本统计；只展示数量，不展示访客输入或凭据。");
    ui.statsWrap.appendChild(ui.statsCards);
    ui.statsWrap.appendChild(ui.breakdowns);
    ui.statsWrap.appendChild(ui.statsHint);
    return ui.statsWrap;
  }

  function buildList() {
    var wrap = make("section", "vl-list-wrap");
    wrap.setAttribute("aria-label", "访问记录列表");
    ui.empty = make("div", "vl-empty"); ui.empty.id = "vlEmpty"; ui.empty.hidden = true;
    ui.empty.appendChild(make("div", "vl-empty-mark", "◇"));
    ui.emptyTitle = make("p", "vl-empty-title", ""); ui.emptyTitle.id = "vlEmptyTitle";
    ui.emptyText = make("p", "vl-empty-text", ""); ui.emptyText.id = "vlEmptyText";
    ui.empty.appendChild(ui.emptyTitle); ui.empty.appendChild(ui.emptyText);
    wrap.appendChild(ui.empty);
    ui.list = make("div", "vl-list"); ui.list.id = "vlList"; ui.list.setAttribute("aria-live", "polite");
    wrap.appendChild(ui.list);

    var foot = make("div", "vl-list-foot");
    ui.count = make("span", "vl-count", ""); ui.count.id = "vlCount";
    ui.more = make("button", "vl-btn", "加载更早记录");
    ui.more.type = "button"; ui.more.id = "vlMore"; ui.more.hidden = true;
    foot.appendChild(ui.count); foot.appendChild(ui.more);
    wrap.appendChild(foot);
    return wrap;
  }

  function buildUi(root) {
    root.textContent = "";
    root.classList.add("vl-root");
    var panel = make("div", "vl-panel");
    panel.appendChild(buildHeader());
    ui.notice = make("p", "vl-notice"); ui.notice.id = "vlNotice";
    ui.notice.setAttribute("role", "status"); ui.notice.setAttribute("aria-live", "polite"); ui.notice.hidden = true;
    panel.appendChild(ui.notice);
    panel.appendChild(buildFilters());
    panel.appendChild(buildStats());
    panel.appendChild(buildList());
    root.appendChild(panel);
    renderStats(null);
  }

  /* ---------------- 统计渲染 ---------------- */
  function statCard(label, value, hint, id) {
    var card = make("article", "vl-stat");
    card.appendChild(make("span", "vl-stat-label", label));
    var strong = make("strong", "vl-stat-num", value);
    if (id) strong.id = id;
    card.appendChild(strong);
    if (hint) card.appendChild(make("span", "vl-stat-hint", hint));
    return card;
  }

  function renderStats(stats) {
    if (!ui.statsCards) return;
    ui.statsCards.textContent = "";
    var s = stats || {};
    var days = Number.isFinite(Number(s.retentionDays)) ? Number(s.retentionDays) : 90;
    var today = Number.isFinite(Number(s.today)) ? String(Math.max(0, Math.floor(Number(s.today)))) : "—";
    var uip = Number.isFinite(Number(s.todayUniqueIps)) ? String(Math.max(0, Math.floor(Number(s.todayUniqueIps)))) : "—";
    var total = (s.total === null || s.total === undefined || !Number.isFinite(Number(s.total))) ? "—" : String(Math.max(0, Math.floor(Number(s.total))));
    ui.statsCards.appendChild(statCard("今日访问", today, "按北京时间今日零点起算", "vlToday"));
    ui.statsCards.appendChild(statCard("今日独立 IP", uip, (s.todaySampled !== undefined ? "基于今日样本 " + s.todaySampled + " 条" : "基于今日样本"), "vlTodayUnique"));
    ui.statsCards.appendChild(statCard("保留记录总数", total, "管理员清空或过期清理后会减少", "vlTotal"));
    ui.statsCards.appendChild(statCard("保留周期", String(days) + " 天", "超期记录自动清理", "vlRetention"));

    ui.breakdowns.textContent = "";
    if (!stats) { ui.breakdowns.appendChild(make("p", "vl-breakdown-placeholder", "概览会在读取后显示。")); return; }
    var defs = [
      ["热门页面", "topPages", function (v) { return v; }],
      ["来源主机", "topReferrers", function (v) { return v; }],
      ["设备类型", "topDevices", function (v) { return DEVICE_LABELS[v] || v; }],
      ["浏览器", "topBrowsers", function (v) { return v; }],
      ["系统", "topOs", function (v) { return v; }],
      ["国家/地区", "topCountries", function (v) { return v; }]
    ];
    defs.forEach(function (def) {
      var title = def[0], key = def[1], mapFn = def[2];
      var list = Array.isArray(stats[key]) ? stats[key] : [];
      var box = make("section", "vl-breakdown");
      box.appendChild(make("h3", "vl-breakdown-title", title));
      var ul = make("ul", "vl-bars");
      if (!list.length) {
        ul.appendChild(make("li", "vl-breakdown-empty", "暂无样本"));
      } else {
        var max = 1;
        list.forEach(function (it) { var c = Number(it && it.count) || 0; if (c > max) max = c; });
        list.slice(0, 8).forEach(function (it) {
          var count = Number(it && it.count) || 0;
          var li = make("li", "vl-bar-row");
          var line = make("div", "vl-bar-line");
          var name = make("span", "vl-bar-name", mapFn(String((it && it.name) || "未知")));
          var num = make("span", "vl-bar-num", String(count));
          line.appendChild(name); line.appendChild(num);
          li.appendChild(line);
          var track = make("div", "vl-bar-track");
          var fill = make("div", "vl-bar-fill");
          fill.style.width = Math.max(2, Math.round(count / max * 100)) + "%";
          fill.setAttribute("aria-hidden", "true");
          track.appendChild(fill);
          li.appendChild(track);
          ul.appendChild(li);
        });
      }
      box.appendChild(ul);
      ui.breakdowns.appendChild(box);
      if (key === "topCountries") ui.statsHint.textContent = "概览由今日与最近样本统计（样本 " + (stats.sampled || 0) + " 条）；只展示数量与公开分类，不展示访客输入或凭据。";
    });
  }

  /* ---------------- 列表渲染 ---------------- */
  function mappedDeviceType(it) {
    var ua = (it && it.ua) || {};
    var c = (it && it.client && it.client.browser) || {};
    var raw = ua.deviceType;
    if (!raw && c.userAgent) {
      if (/bot|crawl|spider|curl|python|wget/i.test(c.userAgent)) raw = "bot";
      else if (/iPad|Tablet/i.test(c.userAgent)) raw = "tablet";
      else if (/Mobile|iPhone|Android/i.test(c.userAgent)) raw = "mobile";
      else raw = "desktop";
    }
    return DEVICE_LABELS[raw] || raw || "未知";
  }

  function referrerText(item) {
    var page = (item && item.client && item.client.page) || {};
    var raw = String(page.referrer || "").trim();
    if (!raw) return "直接访问";
    try { var u = new URL(raw); return (u.hostname || "其他来源") + (u.pathname && u.pathname !== "/" ? u.pathname : ""); }
    catch (e) { return raw.slice(0, 160); }
  }

  function screenText(item) {
    var sc = (item && item.client && item.client.screen) || {};
    var parts = [];
    if (sc.width !== undefined && sc.height !== undefined) parts.push(sc.width + "×" + sc.height);
    if (sc.innerWidth !== undefined && sc.innerHeight !== undefined) parts.push("视口 " + sc.innerWidth + "×" + sc.innerHeight);
    if (sc.dpr !== undefined) parts.push("DPR " + sc.dpr);
    return parts.length ? parts.join(" · ") : "未记录";
  }

  function summaryField(label, value) {
    var div = make("div", "vl-summary-field");
    div.appendChild(make("span", "vl-field-k", label));
    div.appendChild(make("span", "vl-field-v", value));
    return div;
  }

  function buildItem(item) {
    var card = make("article", "vl-item");
    card.setAttribute("data-id", item.id || "");
    var page = (item.client && item.client.page) || {};
    var browser = (item.client && item.client.browser) || {};
    var locale = (item.client && item.client.locale) || {};
    var cf = item.cf || {};
    var ua = item.ua || {};

    var head = make("div", "vl-item-head");
    var time = make("time", "vl-time", formatTime(item.tsMs));
    time.setAttribute("datetime", item.time || "");
    head.appendChild(time);
    head.appendChild(make("span", "vl-ip", item.ip || "未知 IP"));
    head.appendChild(make("span", "vl-type-tag", page.type || "other"));
    head.appendChild(make("span", "vl-spacer"));
    var del = make("button", "vl-btn vl-btn--danger vl-btn--small", "删除");
    del.type = "button";
    del.setAttribute("aria-label", "删除这条访问记录");
    del.addEventListener("click", function () { deleteItem(item, del); });
    head.appendChild(del);
    card.appendChild(head);

    var summary = make("div", "vl-summary");
    summary.appendChild(summaryField("页面", (page.pathname || "/") + (page.title ? " · " + page.title : "")));
    summary.appendChild(summaryField("来源", referrerText(item)));
    summary.appendChild(summaryField("设备", (ua.browser || "未知") + " / " + (ua.os || "未知") + " / " + mappedDeviceType(item)));
    summary.appendChild(summaryField("语言/时区", (browser.language || "未记录") + (locale.timeZone ? " · " + locale.timeZone : "")));
    summary.appendChild(summaryField("屏幕/视口", screenText(item)));
    summary.appendChild(summaryField("国家/地区", cf["cf-ipcountry"] || "未知"));
    card.appendChild(summary);

    var uaLine = make("p", "vl-ua", "UA：" + (item.userAgent || browser.userAgent || "未记录"));
    card.appendChild(uaLine);

    var actions = make("div", "vl-item-actions");
    var detailBtn = make("button", "vl-btn vl-btn--small", "展开完整字段");
    detailBtn.type = "button"; detailBtn.setAttribute("aria-expanded", "false");
    actions.appendChild(detailBtn);
    card.appendChild(actions);

    var detail = make("div", "vl-detail"); detail.hidden = true;
    var pre = make("pre", "vl-json");
    pre.textContent = JSON.stringify(item, null, 2);
    detail.appendChild(pre);
    card.appendChild(detail);
    detailBtn.addEventListener("click", function () {
      detail.hidden = !detail.hidden;
      detailBtn.setAttribute("aria-expanded", detail.hidden ? "false" : "true");
      detailBtn.textContent = detail.hidden ? "展开完整字段" : "收起完整字段";
    });
    return card;
  }

  function renderList() {
    if (!ui.list) return;
    ui.list.textContent = "";
    if (!state.items.length) {
      ui.more.hidden = true;
      ui.count.textContent = "";
      return;
    }
    hideEmpty();
    var frag = document.createDocumentFragment();
    state.items.forEach(function (it) { frag.appendChild(buildItem(it)); });
    ui.list.appendChild(frag);
    ui.count.textContent = "已加载 " + state.items.length + " 条" + (state.nextCursor ? "，可继续加载更早记录" : "（没有更多了）");
    ui.more.hidden = !state.nextCursor;
    if (ui.export) ui.export.disabled = false;
    if (ui.clear) ui.clear.disabled = false;
  }

  /** 把筛选控件转换为接口请求体；时间控件为空就不传，格式异常返回 null 并提示。 */
  function readFilters() {
    var body = { limit: Number(ui.limit.value) || LIMIT_DEFAULT };
    function readTime(v) { if (!v) return 0; var t = new Date(v).getTime(); return isFinite(t) ? t : NaN; }
    var from = readTime(ui.from.value), to = readTime(ui.to.value);
    if (isNaN(from) || isNaN(to)) { setNotice("时间格式不正确，请重新选择。", "error"); return null; }
    if (from && to && from > to) { setNotice("开始时间不能晚于结束时间。", "error"); return null; }
    if (from) body.fromTs = Math.round(from);
    if (to) body.toTs = Math.round(to);
    if (ui.ip.value.trim()) body.ip = ui.ip.value.trim();
    if (ui.path.value.trim()) body.path = ui.path.value.trim();
    if (ui.device.value.trim()) body.device = ui.device.value.trim();
    return body;
  }

  function loadList(append, epoch) {
    if (!state.ownerReady || state.listLoading) return;
    var user = currentUser();
    if (!isOwnerUser(user)) { state.ownerReady = false; showForbidden("登录状态已过期，请重新登录站长账号。"); return; }
    var body = readFilters();
    if (!body) { if (!append) setBusy(false); return; }
    if (append && state.nextCursor) body.beforeTs = state.nextCursor;
    state.listLoading = true;
    setBusy(true);
    if (!append) {
      state.items = [];
      state.nextCursor = null;
      renderList();
      showEmpty("正在读取访问记录…", "稍等一下，正在从站长后台取最新数据。");
      if (ui.updated) ui.updated.textContent = "正在读取最新记录…";
    }
    apiFetch("/api/visit-log/list", body).then(function (res) {
      if (epoch !== state.seq || !state.ownerReady) return null;
      if (res.status === 401) { showForbidden("登录状态已过期，请重新登录站长账号。"); return null; }
      if (res.status === 403) { showForbidden("当前账号没有查看访问记录的权限（仅站长可用）。"); return null; }
      if (!res.ok) throw { code: "http-" + res.status };
      return res.json().catch(function () { throw { code: "bad-json" }; }).then(function (data) {
        if (epoch !== state.seq || !state.ownerReady) return;
        var list = (data && Array.isArray(data.items)) ? data.items : [];
        state.items = append ? state.items.concat(list) : list;
        state.nextCursor = (data && data.nextCursor) ? data.nextCursor : null;
        state.loadedOnce = true;
        ui.updated.textContent = "更新于 " + formatTime(Date.now()) + "（北京时间）";
        if (ui.export) ui.export.disabled = !state.items.length;
        if (ui.clear) ui.clear.disabled = false;
        if (!state.items.length) {
          showEmpty("还没有访问记录", "公开页面加载时会静默记录访问；有访客访问后点「刷新数据」就能看到。");
          state.nextCursor = null;
        } else hideEmpty();
        renderList();
        if (ui.more) ui.more.hidden = !state.nextCursor;
        if (ui.count) ui.count.textContent = state.items.length ? ("已加载 " + state.items.length + " 条" + (state.nextCursor ? "，可继续加载更早记录" : "（没有更多了）")) : "";
        if (append) setNotice("已加载更早的 " + list.length + " 条记录。", "ok");
      });
    }).catch(function (e) {
      if (epoch !== state.seq || !state.ownerReady) return;
      if (e && e.code === "no-owner") { state.ownerReady = false; showForbidden("登录状态已过期，请重新登录站长账号。"); return; }
      var msg = e && /^http-/.test(e.code || "") ? statusMessage(Number(String(e.code).slice(5))) : "读取失败：暂时连不上后台服务，请检查网络后重试。";
      setNotice(msg, "error");
      if (!append && !state.items.length) showEmpty("访问记录加载失败", msg + " 可以点右上角「刷新数据」重试。");
      if (ui.updated) ui.updated.textContent = "读取失败";
    }).then(function () {
      if (epoch !== state.seq) return;
      state.listLoading = false;
      setBusy(false);
    });
  }

  function loadStats(epoch) {
    if (!state.ownerReady || state.statsLoading) return;
    var user = currentUser();
    if (!isOwnerUser(user)) return;
    state.statsLoading = true;
    apiFetch("/api/visit-log/stats", {}).then(function (res) {
      if (epoch !== state.seq || !state.ownerReady) return null;
      if (res.status === 401) { showForbidden("登录状态已过期，请重新登录站长账号。"); return null; }
      if (res.status === 403) { showForbidden("当前账号没有查看访问记录的权限（仅站长可用）。"); return null; }
      if (!res.ok) throw { code: "http-" + res.status };
      return res.json().catch(function () { throw { code: "bad-json" }; }).then(function (data) {
        if (epoch !== state.seq || !state.ownerReady) return;
        state.stats = data || {};
        renderStats(state.stats);
      });
    }).catch(function () {
      if (epoch !== state.seq || !state.ownerReady) return;
      renderStats(null);
    }).then(function () {
      if (epoch === state.seq) state.statsLoading = false;
    });
  }

  /** 全量刷新：序号自增让旧响应失效，同时清空旧数据后重新拉列表与概览。 */
  function refresh() {
    if (!state.ownerReady) return;
    var user = currentUser();
    if (!isOwnerUser(user)) { showForbidden("登录状态已过期，请重新登录站长账号。"); return; }
    state.seq++;
    var epoch = state.seq;
    state.stats = null;
    renderStats(null);
    setNotice("", "");
    state.loadedOnce = true;
    loadList(false, epoch);
    loadStats(epoch);
  }

  /** 懒加载入口：只有确认站长且组件真正显示时才触发，打开站长中心总览不会多发请求。 */
  function activate() {
    if (!state.ownerReady || state.loadedOnce || state.listLoading) return;
    refresh();
  }

  /** 删除一条：先浏览器二次确认，成功后重读当前列表与概览。 */
  function deleteItem(item, btn) {
    if (!item || !item.id) { setNotice("这条记录缺少编号，刷新后再试。", "error"); return; }
    var ok = false;
    try { ok = window.confirm("确定删除这条访问记录吗？删除后不能恢复。\nIP：" + (item.ip || "未知")); } catch (e) { ok = false; }
    if (!ok) return;
    if (!state.ownerReady) return;
    if (btn) { btn.disabled = true; btn.textContent = "删除中…"; }
    setNotice("正在删除这条访问记录…", "");
    var epoch = state.seq;
    apiFetch("/api/visit-log/delete", { id: item.id }).then(function (res) {
      if (epoch !== state.seq || !state.ownerReady) return null;
      if (res.status === 401) { showForbidden("登录状态已过期，请重新登录站长账号。"); return null; }
      if (res.status === 403) { showForbidden("当前账号没有查看访问记录的权限（仅站长可用）。"); return null; }
      if (!res.ok) throw { code: "http-" + res.status };
      setNotice("已删除这条访问记录。", "ok");
      state.seq++;
      var nextEpoch = state.seq;
      state.stats = null;
      renderStats(null);
      loadList(false, nextEpoch);
      loadStats(nextEpoch);
    }).catch(function (e) {
      if (epoch !== state.seq) return;
      if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = "删除"; }
      setNotice(e && /^http-/.test(e.code || "") ? statusMessage(Number(String(e.code).slice(5))) : "删除失败：暂时连不上后台服务，请稍后重试。", "error");
    });
  }

  /** 清空全部：必须浏览器二次确认，接口还要求 confirm:true；成功后重新读取（可能是空状态）。 */
  function clearAll() {
    if (!state.ownerReady) return;
    var ok = false;
    try { ok = window.confirm("确定清空全部访问日志吗？此操作不能恢复，蜜罐、留言、用户数据不会被删除。"); } catch (e) { ok = false; }
    if (!ok) return;
    setNotice("正在清空访问日志…", "");
    var epoch = state.seq;
    if (ui.clear) ui.clear.disabled = true;
    apiFetch("/api/visit-log/clear", { confirm: true }).then(function (res) {
      if (epoch !== state.seq || !state.ownerReady) return null;
      if (res.status === 401) { showForbidden("登录状态已过期，请重新登录站长账号。"); return null; }
      if (res.status === 403) { showForbidden("当前账号没有查看访问记录的权限（仅站长可用）。"); return null; }
      if (!res.ok) throw { code: "http-" + res.status };
      return res.json().catch(function () { throw { code: "bad-json" }; }).then(function (data) {
        if (epoch !== state.seq || !state.ownerReady) return;
        var deleted = Number(data && data.deleted) || 0;
        if (data && data.hasMore) setNotice("已删除 " + deleted + " 条，仍有更多旧记录；再点一次「清空记录」可继续。", "ok");
        else setNotice("已清空访问日志（共删除 " + deleted + " 条）。", "ok");
        state.seq++;
        var nextEpoch = state.seq;
        state.stats = null;
        renderStats(null);
        loadList(false, nextEpoch);
        loadStats(nextEpoch);
      });
    }).catch(function (e) {
      if (epoch !== state.seq) return;
      if (ui.clear) ui.clear.disabled = false;
      setNotice(e && /^http-/.test(e.code || "") ? statusMessage(Number(String(e.code).slice(5))) : "清空失败：暂时连不上后台服务，请稍后重试。", "error");
    });
  }

  /** CSV 单元格：双引号转义 + 包裹；防 CSV 公式注入（以 = + - @ 开头的文本前加单引号）。 */
  function csvCell(v) {
    var s = String(v === undefined || v === null ? "" : v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  /** 本地生成 CSV；数据来自当前已加载列表，包含关键列与完整 JSON，不额外请求服务器。 */
  function exportCsv() {
    if (!state.items.length) return;
    var header = ["时间(北京时间)", "IP", "IP链", "页面路径", "标题", "来源", "设备类型", "浏览器", "系统", "语言", "时区", "屏幕/视口", "国家/地区", "UA", "完整JSON"];
    var rows = [header];
    state.items.forEach(function (it) {
      var page = (it.client && it.client.page) || {};
      var browser = (it.client && it.client.browser) || {};
      var locale = (it.client && it.client.locale) || {};
      var cf = it.cf || {};
      var ua = it.ua || {};
      rows.push([
        formatTime(it.tsMs), it.ip || "", it.ipChain || "", page.pathname || "", page.title || "",
        referrerText(it), mappedDeviceType(it), ua.browser || "", ua.os || "", browser.language || "",
        locale.timeZone || "", screenText(it), cf["cf-ipcountry"] || "", it.userAgent || "", JSON.stringify(it)
      ]);
    });
    var text = "\uFEFF" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n");
    try {
      var blob = new Blob([text], { type: "text/csv;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      var now = new Date();
      function pad(n) { return ("0" + n).slice(-2); }
      a.download = "visit-logs-" + now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + "-" + pad(now.getHours()) + pad(now.getMinutes()) + ".csv";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1500);
      setNotice("已生成 CSV（" + state.items.length + " 条，本地导出）。", "ok");
    } catch (e) { setNotice("导出失败：当前浏览器不支持本地下载。", "error"); }
  }

  function bindEvents() {
    ui.refresh.addEventListener("click", function () { refresh(); });
    ui.more.addEventListener("click", function () {
      if (!state.ownerReady || state.listLoading || !state.nextCursor) return;
      loadList(true, state.seq);
    });
    ui.form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!state.ownerReady) return;
      state.seq++;
      var epoch = state.seq;
      state.items = [];
      state.nextCursor = null;
      state.stats = null;
      setNotice("", "");
      renderStats(null);
      if (ui.export) ui.export.disabled = true;
      loadList(false, epoch);
      loadStats(epoch);
    });
    ui.reset.addEventListener("click", function () {
      ui.from.value = ""; ui.to.value = ""; ui.ip.value = ""; ui.path.value = ""; ui.device.value = "";
      ui.limit.value = String(LIMIT_DEFAULT);
      if (!state.ownerReady) return;
      state.seq++;
      var epoch = state.seq;
      state.items = [];
      state.nextCursor = null;
      state.stats = null;
      setNotice("", "");
      renderStats(null);
      if (ui.export) ui.export.disabled = true;
      loadList(false, epoch);
      loadStats(epoch);
    });
    ui.export.addEventListener("click", exportCsv);
    ui.clear.addEventListener("click", clearAll);
  }

  /** 订阅全站站长状态：只有真实站长才允许加载；退出/降权立即清空已渲染数据。 */
  function subscribeOwner() {
    if (!window.MMOwner || typeof window.MMOwner.onChange !== "function") {
      showEmpty("登录状态确认失败", "请刷新页面后重试；确认 Firebase 登录组件没有加载失败。");
      showForbidden("登录状态确认失败，请刷新页面后重试。");
      return;
    }
    var gateShown = false;
    window.MMOwner.onChange(function (isOwner, user) {
      var ok = isOwner === true && isOwnerUser(user);
      var changed = state.ownerReady !== ok;
      state.ownerReady = ok;
      if (!ok) {
        if (changed || !gateShown) {
          gateShown = true;
          state.seq++;
          state.loadedOnce = false;
          state.listLoading = false;
          state.statsLoading = false;
          state.items = [];
          state.nextCursor = null;
          state.stats = null;
          renderStats(null);
          if (ui.list) ui.list.textContent = "";
          if (ui.more) ui.more.hidden = true;
          if (ui.count) ui.count.textContent = "";
          if (ui.export) ui.export.disabled = true;
          if (ui.clear) ui.clear.disabled = true;
          setNotice("", "");
          setBusy(false);
          if (user) {
            if (window.MMOwner.isOwner(user)) {
              // 例如 token 刚过期/被后端拒绝：保留“仅站长可用”的提示，但允许重新登录后再试。
              showEmpty("仅站长可用", "当前账号没有查看访问记录的权限，普通访客请回首页。");
            } else showEmpty("这里只有站长能看", "请使用站长账号登录；普通访客请回首页继续逛。");
          } else showEmpty("请先登录站长账号", "这里只有站长能看，登录后回到本页即可查看访问记录。");
        }
        return;
      }
      gateShown = false;
      if (changed) {
        // 从非站长切回站长：清掉旧身份可能残留的内容，之后按可见性懒加载。
        state.seq++;
        state.loadedOnce = false;
        state.items = [];
        state.nextCursor = null;
        state.stats = null;
        renderStats(null);
        if (ui.list) ui.list.textContent = "";
        if (ui.more) ui.more.hidden = true;
        if (ui.count) ui.count.textContent = "";
        if (ui.export) ui.export.disabled = true;
        if (ui.clear) ui.clear.disabled = true;
        setNotice("", "");
        hideEmpty();
      }
      // 站长身份确认：如果组件此时恰好可见（例如 /owner/?tab=visits 或蜜罐页直接切到访问记录），就懒加载；
      // 默认打开总览/蜜罐页时不请求访问日志，避免无谓的后台流量。
      setTimeout(function () {
        try {
          var r = state.root;
          if (state.ownerReady && r && r.getClientRects().length > 0) activate();
        } catch (e) {}
      }, 0);
    });
  }

  function boot() {
    var root = document.querySelector("[data-visit-log]");
    if (!root) return;
    state.root = root;
    buildUi(root);
    bindEvents();
    subscribeOwner();
  }

  // 对外暴露最小接口：owner.js 在切到「访问记录」标签、honeypot 页在切到访问记录面板时调用 activate()。
  window.MMVisitLog = {
    activate: activate,
    refresh: function () { refresh(); }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
