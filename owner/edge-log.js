/* ============================================================================
 * 文件：owner/edge-log.js —— 站长中心「全量请求」只读面板。
 * 加载方：owner/index.html（站长中心「全量请求」标签，组件挂载到 [data-edge-log]）。
 * 依赖：window.MMOwner（真实站长判定）、window.firebase.auth（取 ID Token）或 window.MMAdminApi（统一 API 客户端）。
 * 数据接口（全部 POST，Bearer ID Token 只放 Authorization 头，不写 URL、本地存储或控制台）：
 *   /api/edge-log/list（分页列表 + hasMore + sampledRows）、/api/edge-log/stats（命中总数与采样折算总数）。
 * 权限：只有真实站长切到该标签才加载并请求；未登录、普通用户或身份失效时不请求，401/403 清空已加载数据并显示中文原因。
 * 安全：日志里的 IP、UA、路径、Referer、标签等全部是不可信文本，只用 createElement + textContent 写入，从不使用 innerHTML。
 * 状态与重试：idle/loading/ok/error 四态；未配置（503）明确提示缺少云端日志查询配置；错误、空结果、采样提示分别显示。
 * 修改注意：改本文件后同步递增 owner/index.html 的 edge-log.js?v=，改样式同步 edge-log.css?v=；纯注释改动不递增版本。
 * ============================================================================ */
(function () {
  "use strict";

  var API_BASE = "https://maomao-admin-api.onrender.com";
  var DEFAULT_LIMIT = 50;
  var RANGE_OPTIONS = [
    { value: "1h", label: "最近 1 小时", hours: 1 },
    { value: "6h", label: "最近 6 小时", hours: 6 },
    { value: "24h", label: "最近 24 小时", hours: 24 },
    { value: "7d", label: "最近 7 天", hours: 168 },
    { value: "30d", label: "最近 30 天", hours: 720 },
    { value: "custom", label: "自定义时间", hours: 0 }
  ];
  var METHOD_OPTIONS = [
    { value: "", label: "全部方法" },
    { value: "GET", label: "GET" },
    { value: "POST", label: "POST" },
    { value: "PUT", label: "PUT" },
    { value: "PATCH", label: "PATCH" },
    { value: "DELETE", label: "DELETE" },
    { value: "HEAD", label: "HEAD" },
    { value: "OPTIONS", label: "OPTIONS" }
  ];
  var LIMIT_OPTIONS = [20, 50, 100, 200];
  var TABLE_COLUMNS = ["时间", "状态", "耗时", "请求", "IP", "地区 / ASN / 节点", "UA", "来源 Referer", "缓存 / 标签", "CF-Ray"];

  var state = {
    root: null,
    els: {},
    mounted: false,
    loadedOnce: false,
    loading: false,
    seq: 0,
    status: "idle",
    error: "",
    rows: [],
    hasMore: false,
    sampledRows: 0,
    offset: 0,
    limit: DEFAULT_LIMIT,
    filters: null,
    stats: null,
    statsKey: ""
  };

  /** 创建元素并写入纯文本，所有日志字段都经这里进入页面。 */
  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }

  /** 当前 Firebase 登录用户；SDK 未加载或未登录时返回 null。 */
  function currentUser() {
    try { return (window.firebase && window.firebase.auth) ? (window.firebase.auth().currentUser || null) : null; } catch (e) { return null; }
  }

  /** 与全站一致的站长判定（UID 匹配 + 邮箱已验证）；避免只有界面状态而无真实身份时发出请求。 */
  function isOwnerUser(user) {
    if (!user) return false;
    try {
      if (window.MMOwner && typeof window.MMOwner.isOwner === "function") return window.MMOwner.isOwner(user) === true;
      return !!(window.SITE_OWNER_UID && user.uid === window.SITE_OWNER_UID && user.emailVerified === true);
    } catch (e) { return false; }
  }

  /** 北京时间 YYYY-MM-DD HH:mm:ss；无效时间返回「时间未知」。 */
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

  /** 格式化毫秒耗时；非数值返回「—」。 */
  function formatDuration(v) {
    var n = Number(v);
    if (!isFinite(n)) return "—";
    if (n >= 1000) return (n / 1000).toFixed(2) + " s";
    return (Math.round(n * 10) / 10) + " ms";
  }

  /** 把后台错误对象转成中文提示；503 缺配置与 401/403 单独说明，不显示服务端内部细节或凭据。 */
  function errText(e) {
    var code = String((e && e.code) || "");
    var msg = (e && typeof e.message === "string") ? e.message : "";
    if (code === "no_owner") return "请先以站长账号登录。";
    if (code === "token") return "登录状态已失效，请重新登录站长账号。";
    if (code === "http_503" || /全量请求日志查询未配置/.test(msg)) {
      return "全量请求日志查询未配置：请先在后端 Render 服务环境变量中配置 Cloudflare Analytics Engine 只读查询凭据，再重试（页面不会显示变量值）。";
    }
    if (code === "http_401") return "登录状态已过期，请重新登录站长账号后再试。";
    if (code === "http_403") return "当前账号没有权限查看全量请求日志（仅站长可用）。";
    if (code === "http_429") return "查询太频繁，请稍后再试。";
    if (code === "network" || /网络/.test(msg)) return "网络连接失败，请检查网络后再试。";
    if (msg) return msg;
    return "查询失败，请稍后再试。";
  }

  /** 获取当前站长的短期 ID Token；没有真实站长身份时抛出带 code 的错误对象。 */
  function getOwnerToken() {
    var user = currentUser();
    if (!isOwnerUser(user)) return Promise.reject({ code: "no_owner" });
    if (window.MMAdminApi && typeof window.MMAdminApi.ownerToken === "function") {
      return Promise.resolve().then(function () { return window.MMAdminApi.ownerToken(); }).catch(function (e) {
        throw (e && e.code ? e : { code: "token" });
      });
    }
    return user.getIdToken().catch(function () { throw { code: "token" }; });
  }

  /** 调用只读查询接口：优先复用 window.MMAdminApi.request，缺失时直接 fetch；返回解析后的 JSON 对象。 */
  function apiRequest(path, token, body) {
    if (window.MMAdminApi && typeof window.MMAdminApi.request === "function") {
      return window.MMAdminApi.request(path, { method: "POST", token: token, body: body });
    }
    return fetch(API_BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
      body: JSON.stringify(body),
      credentials: "omit",
      cache: "no-store"
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok) {
          var err = new Error((data && data.error) || "查询失败，请稍后再试。");
          err.code = "http_" + res.status;
          throw err;
        }
        return data || {};
      });
    }).catch(function (e) {
      if (e && e.code) throw e;
      throw new Error("网络连接失败，请检查网络后再试。");
    });
  }

  /** 构建筛选表单、结果区与分页控件；只在首次激活时调用一次。 */
  function build() {
    var root = document.querySelector("[data-edge-log]");
    if (!root) return false;
    root.textContent = "";
    root.className = "edge-log";
    var els = state.els = {};

    var head = make("div", "edge-log-head");
    head.appendChild(make("h2", "edge-log-title", "全量请求"));
    head.appendChild(make("p", "edge-log-desc", "Cloudflare 边缘节点记录的全量 HTTP 请求日志（与只记录前端访问的「访问记录」相互独立）。只读查询，不提供修改或删除。"));
    root.appendChild(head);

    // 筛选表单：范围、IP、路径、UA、状态码、方法、国家/地区、标签、每页条数与查询/清空按钮。
    var form = make("form", "edge-log-filters");
    form.setAttribute("role", "search");
    form.setAttribute("aria-label", "全量请求日志筛选");
    els.form = form;
    function addField(labelText, control, cls) {
      var wrap = make("label", "edge-log-field" + (cls ? " " + cls : ""));
      wrap.appendChild(make("span", "edge-log-field-label", labelText));
      wrap.appendChild(control);
      form.appendChild(wrap);
      return wrap;
    }
    function input(attrs) {
      var el = make("input");
      el.type = "text"; el.autocomplete = "off";
      Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] !== null && attrs[k] !== undefined) el.setAttribute(k, attrs[k]); });
      return el;
    }
    function select(options) {
      var el = make("select");
      options.forEach(function (o) {
        var op = make("option", "", o.label);
        op.value = o.value;
        el.appendChild(op);
      });
      return el;
    }
    els.range = select(RANGE_OPTIONS); els.range.value = "24h"; els.range.setAttribute("data-el-range", "");
    addField("时间范围", els.range);
    els.since = input({ "data-el-since": "", type: "datetime-local", "aria-label": "自定义开始时间" });
    els.until = input({ "data-el-until": "", type: "datetime-local", "aria-label": "自定义结束时间" });
    els.sinceWrap = addField("开始时间（北京时间）", els.since, "edge-log-field--custom");
    els.untilWrap = addField("结束时间（北京时间）", els.until, "edge-log-field--custom");
    els.sinceWrap.hidden = true; els.untilWrap.hidden = true;
    els.ip = input({ "data-el-ip": "", placeholder: "精确匹配，如 1.2.3.4", maxlength: "64", inputmode: "text" });
    addField("IP", els.ip);
    els.path = input({ "data-el-path": "", placeholder: "包含匹配，如 /blog/", maxlength: "200" });
    addField("路径包含", els.path);
    els.ua = input({ "data-el-ua": "", placeholder: "包含匹配，如 Mozilla", maxlength: "200" });
    addField("UA 包含", els.ua);
    els.status = input({ "data-el-status": "", placeholder: "如 404", maxlength: "3", inputmode: "numeric" });
    addField("状态码", els.status);
    els.method = select(METHOD_OPTIONS); els.method.setAttribute("data-el-method", "");
    addField("请求方法", els.method);
    els.country = input({ "data-el-country": "", placeholder: "两位代码，如 CN", maxlength: "2" });
    addField("国家/地区", els.country);
    els.tag = input({ "data-el-tag": "", placeholder: "如 bot", maxlength: "24" });
    addField("标签", els.tag);
    els.limitSel = make("select");
    LIMIT_OPTIONS.forEach(function (n) { var op = make("option", "", n + " 条/页"); op.value = String(n); els.limitSel.appendChild(op); });
    els.limitSel.value = String(DEFAULT_LIMIT); els.limitSel.setAttribute("data-el-limit", "");
    addField("每页条数", els.limitSel);
    var actions = make("div", "edge-log-filter-actions");
    els.submit = make("button", "edge-log-btn edge-log-btn--primary", "查询");
    els.submit.type = "submit"; els.submit.setAttribute("data-el-submit", "");
    els.reset = make("button", "edge-log-btn", "清空");
    els.reset.type = "button"; els.reset.setAttribute("data-el-reset", "");
    actions.appendChild(els.submit); actions.appendChild(els.reset);
    form.appendChild(actions);
    root.appendChild(form);

    // 状态区：统计摘要、错误/采样/未配置提示与空结果占位。
    els.summary = make("p", "edge-log-summary", "选择时间范围后点击「查询」读取全量请求日志。");
    els.summary.setAttribute("aria-live", "polite");
    root.appendChild(els.summary);
    els.notice = make("p", "edge-log-notice");
    els.notice.setAttribute("role", "status"); els.notice.hidden = true;
    root.appendChild(els.notice);
    els.empty = make("p", "edge-log-empty", "没有符合条件的请求日志。");
    els.empty.hidden = true;
    root.appendChild(els.empty);

    // 结果表格：外层可横向滚动，单元格全部用 textContent 写入，长 UA/URL 自动换行。
    var wrap = make("div", "edge-log-table-wrap");
    wrap.setAttribute("data-el-table-wrap", "");
    wrap.hidden = true;
    var table = make("table", "edge-log-table");
    table.setAttribute("aria-label", "全量请求日志列表");
    var thead = make("thead");
    var headRow = make("tr");
    TABLE_COLUMNS.forEach(function (name) { headRow.appendChild(make("th", "", name)); });
    thead.appendChild(headRow); table.appendChild(thead);
    els.tbody = make("tbody");
    els.tbody.setAttribute("data-el-tbody", "");
    table.appendChild(els.tbody);
    wrap.appendChild(table);
    root.appendChild(wrap);
    els.tableWrap = wrap;
    els.table = table;

    // 分页条：上一页/下一页与当前区间说明。
    var foot = make("div", "edge-log-pager");
    els.pageInfo = make("span", "edge-log-pageinfo", "");
    els.pageInfo.setAttribute("aria-live", "polite");
    els.prev = make("button", "edge-log-btn", "上一页");
    els.prev.type = "button"; els.prev.setAttribute("data-el-prev", ""); els.prev.disabled = true;
    els.next = make("button", "edge-log-btn", "下一页");
    els.next.type = "button"; els.next.setAttribute("data-el-next", ""); els.next.disabled = true;
    foot.appendChild(els.pageInfo);
    var pagerBtns = make("span", "edge-log-pager-btns");
    pagerBtns.appendChild(els.prev); pagerBtns.appendChild(els.next);
    foot.appendChild(pagerBtns);
    root.appendChild(foot);

    root.appendChild(make("p", "edge-log-hint", "日志由 Cloudflare Analytics Engine 保存约 3 个月；新请求可能延迟数十秒到 1 分钟才会出现在查询结果中。采样提示出现时，列表仅展示采样到的行，统计折算值用于估计实际量级。"));

    // 事件：筛选提交、范围切换、清空、翻页。清空只恢复默认筛选并重新查询，不修改任何云端数据。
    els.range.addEventListener("change", function () {
      var custom = els.range.value === "custom";
      els.sinceWrap.hidden = !custom; els.untilWrap.hidden = !custom;
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); applyFilters(); });
    els.reset.addEventListener("click", function () {
      els.range.value = "24h"; els.sinceWrap.hidden = true; els.untilWrap.hidden = true;
      els.since.value = ""; els.until.value = "";
      els.ip.value = ""; els.path.value = ""; els.ua.value = ""; els.status.value = "";
      els.method.value = ""; els.country.value = ""; els.tag.value = ""; els.limitSel.value = String(DEFAULT_LIMIT);
      applyFilters();
    });
    els.prev.addEventListener("click", function () {
      if (state.loading || state.offset <= 0 || !state.filters) return;
      state.offset = Math.max(0, state.offset - state.limit);
      load(false);
    });
    els.next.addEventListener("click", function () {
      if (state.loading || !state.hasMore || !state.filters) return;
      state.offset += state.limit;
      load(false);
    });
    state.mounted = true;
    return true;
  }

  /** 读取筛选控件并校验为接口白名单请求体；返回 {ok, body, error}，不发送请求。 */
  function collectFilters() {
    var els = state.els;
    var range = els.range.value;
    var opt = RANGE_OPTIONS.filter(function (o) { return o.value === range; })[0] || RANGE_OPTIONS[2];
    var body = {};
    if (opt.value === "custom") {
      var s = els.since.value ? new Date(els.since.value).getTime() : NaN;
      var u = els.until.value ? new Date(els.until.value).getTime() : NaN;
      if (!isFinite(s) || !isFinite(u)) return { ok: false, error: "请填写完整的开始和结束时间。" };
      if (s > u) return { ok: false, error: "开始时间不能晚于结束时间。" };
      if (u - s > 90 * 24 * 3600 * 1000) return { ok: false, error: "自定义时间范围不能超过 90 天（日志约保留 3 个月）。" };
      body.since = s; body.until = u;
    } else {
      body.hours = opt.hours;
    }
    var ip = (els.ip.value || "").trim(); if (ip) body.ip = ip;
    var path = (els.path.value || "").trim(); if (path) body.path = path;
    var ua = (els.ua.value || "").trim(); if (ua) body.ua = ua;
    var pathOrUaBad = [path, ua].some(function (v) { return /['\\\u0000-\u001F\u007F]/.test(v); });
    if (pathOrUaBad) return { ok: false, error: "路径或 UA 不能包含英文单引号、反斜杠或控制字符。" };
    var statusRaw = (els.status.value || "").trim();
    if (statusRaw) {
      if (!/^\d{1,3}$/.test(statusRaw) || Number(statusRaw) > 599) return { ok: false, error: "状态码必须是 0–599 的整数。" };
      body.status = Number(statusRaw);
    }
    var method = (els.method.value || "").trim().toUpperCase(); if (method) body.method = method;
    var country = (els.country.value || "").trim().toUpperCase();
    if (country) {
      if (!/^[A-Z]{2}$/.test(country)) return { ok: false, error: "国家/地区代码必须是两位英文字母，例如 CN。" };
      body.country = country;
    }
    var tag = (els.tag.value || "").trim().toLowerCase();
    if (tag) {
      if (!/^[a-z0-9-]{1,24}$/.test(tag)) return { ok: false, error: "标签只能包含小写字母、数字和连字符，最长 24 个字符。" };
      body.tag = tag;
    }
    var limit = Number(els.limitSel.value);
    if (LIMIT_OPTIONS.indexOf(limit) < 0) limit = DEFAULT_LIMIT;
    return { ok: true, body: body, limit: limit };
  }

  /** 校验并应用当前筛选条件：先在本地拦截明显非法输入，再重置到第一页并查询。 */
  function applyFilters() {
    if (!isOwnerUser(currentUser())) { reset(); showNotice("请先以站长账号登录后再查看全量请求日志。", true); return; }
    var collected = collectFilters();
    if (!collected.ok) { showNotice(collected.error, true); return; }
    state.filters = collected.body;
    state.limit = collected.limit;
    state.offset = 0;
    state.stats = null;
    state.statsKey = "";
    load(true);
  }

  /** 显示提示条；text 为空时隐藏。kind=true 表示错误提示。 */
  function showNotice(text, isError) {
    var n = state.els.notice;
    if (!n) return;
    if (!text) { n.hidden = true; n.textContent = ""; n.className = "edge-log-notice"; return; }
    n.hidden = false; n.textContent = text;
    n.className = "edge-log-notice" + (isError ? " is-error" : " is-info");
  }

  /** 查询列表与（首次/刷新时）统计接口；seq 保证过期响应被丢弃，身份失效时清空数据并提示。 */
  function load(withStats) {
    if (state.loading) return;
    if (!state.filters) return;
    var seq = ++state.seq;
    state.loading = true; state.status = "loading"; state.error = "";
    render();
    getOwnerToken().then(function (token) {
      if (seq !== state.seq) return null;
      var listBody = Object.assign({}, state.filters, { limit: state.limit, offset: state.offset });
      var key = JSON.stringify(state.filters);
      var listReq = apiRequest("/api/edge-log/list", token, listBody);
      var statsReq = (withStats || state.statsKey !== key) ? apiRequest("/api/edge-log/stats", token, state.filters).catch(function () { return null; }) : Promise.resolve(state.stats);
      return Promise.all([listReq, statsReq]);
    }).then(function (pair) {
      if (!pair || seq !== state.seq) return;
      var data = pair[0] || {};
      var stats = pair[1] || null;
      state.rows = Array.isArray(data.rows) ? data.rows : [];
      state.hasMore = data.hasMore === true;
      state.sampledRows = Number(data.sampledRows) || 0;
      state.stats = stats;
      state.statsKey = JSON.stringify(state.filters);
      state.status = "ok"; state.error = ""; state.loadedOnce = true; state.loading = false;
      render();
    }).catch(function (e) {
      if (seq !== state.seq) return;
      state.loading = false;
      state.status = "error"; state.error = errText(e);
      state.rows = []; state.hasMore = false; state.sampledRows = 0;
      if (e && (e.code === "http_401" || e.code === "http_403" || e.code === "no_owner" || e.code === "token")) {
        state.loadedOnce = false; state.filters = null; state.offset = 0; state.stats = null; state.statsKey = "";
      }
      render();
    });
  }

  /** 生成一行日志的单元格；request 列拆成方法徽标与完整 URL，所有值均为 textContent。 */
  function renderRow(row) {
    var r = row || {};
    var tr = make("tr");
    var statusNum = Number(r.status);
    var statusCls = "edge-log-status";
    if (statusNum >= 500) statusCls += " is-error";
    else if (statusNum >= 400) statusCls += " is-warn";
    else if (statusNum >= 200 && statusNum < 400) statusCls += " is-ok";

    tr.appendChild(make("td", "edge-log-cell-time", formatTime(r.ts_ms)));
    var statusTd = make("td", "");
    statusTd.appendChild(make("span", statusCls, isFinite(statusNum) && statusNum ? String(statusNum) : "—"));
    tr.appendChild(statusTd);
    tr.appendChild(make("td", "edge-log-cell-num", formatDuration(r.duration_ms)));

    var reqTd = make("td", "edge-log-cell-request");
    var methodSpan = make("span", "edge-log-method", r.method || "—");
    var urlText = (r.scheme ? r.scheme + "://" : "") + (r.host || "") + (r.path || "") + (r.query ? "?" + r.query : "");
    reqTd.appendChild(methodSpan);
    reqTd.appendChild(make("span", "edge-log-url", urlText || "—"));
    tr.appendChild(reqTd);

    tr.appendChild(make("td", "edge-log-cell-ip", r.ip || "—"));
    var geo = [r.country, r.region_city, r.as_organization, r.asn ? "AS" + r.asn : "", r.colo, r.http_protocol].filter(function (v) { return v !== "" && v !== null && v !== undefined; }).join(" · ");
    tr.appendChild(make("td", "edge-log-cell-muted", geo || "—"));
    tr.appendChild(make("td", "edge-log-cell-wrap", r.ua || "—"));
    tr.appendChild(make("td", "edge-log-cell-wrap", r.referer || "—"));
    var cache = [r.cache_status, r.tags].filter(function (v) { return v; }).join(" · ");
    tr.appendChild(make("td", "edge-log-cell-muted", cache || "—"));
    tr.appendChild(make("td", "edge-log-cell-ip", r.cf_ray || "—"));
    return tr;
  }

  /** 按当前状态重绘摘要、提示、空结果、表格与分页；不发请求。 */
  function render() {
    var els = state.els;
    if (!els || !els.summary) return;
    var loading = state.status === "loading";
    els.submit.disabled = loading;
    els.reset.disabled = loading;
    els.prev.disabled = loading || state.offset <= 0;
    els.next.disabled = loading || !state.hasMore;

    if (loading) {
      els.summary.textContent = "正在查询全量请求日志…";
      els.empty.hidden = true; els.tableWrap.hidden = true;
      showNotice("", false);
      els.pageInfo.textContent = "";
      return;
    }
    if (state.status === "error") {
      els.summary.textContent = "查询失败。";
      els.empty.hidden = true; els.tableWrap.hidden = true;
      els.pageInfo.textContent = "";
      showNotice(state.error || "查询失败，请稍后再试。", true);
      return;
    }
    if (state.status !== "ok") { els.pageInfo.textContent = ""; return; }

    var stats = state.stats;
    var summary = [];
    if (stats && isFinite(Number(stats.total))) {
      var total = Number(stats.total);
      var represented = Number(stats.representedTotal);
      summary.push("命中 " + total + " 行");
      if (isFinite(represented) && represented !== total) summary.push("折算约 " + represented + " 条");
    }
    if (state.rows.length) {
      summary.push("当前显示第 " + (state.offset + 1) + "–" + (state.offset + state.rows.length) + " 行");
      if (state.hasMore) summary.push("还有更多");
    } else summary.push("当前页没有数据");
    els.summary.textContent = summary.join(" · ");

    var sampling = (stats && stats.sampled) || state.sampledRows > 0;
    if (sampling) {
      showNotice("部分数据来自采样：本页有 " + state.sampledRows + " 行来自采样（_sample_interval > 1），统计中的折算条数用于估计实际量级。", false);
    } else showNotice("", false);

    els.tbody.textContent = "";
    if (!state.rows.length) {
      els.tableWrap.hidden = true; els.empty.hidden = false;
      els.pageInfo.textContent = "";
      els.prev.disabled = true; els.next.disabled = true;
      return;
    }
    els.empty.hidden = true; els.tableWrap.hidden = false;
    state.rows.forEach(function (row) { els.tbody.appendChild(renderRow(row)); });
    els.pageInfo.textContent = "第 " + (state.offset + 1) + "–" + (state.offset + state.rows.length) + " 行" + (state.hasMore ? "，还有下一页" : "，已到末页");
    els.prev.disabled = state.offset <= 0;
    els.next.disabled = !state.hasMore;
  }

  /** 清空已加载的日志与筛选状态（退出/降权/换号时调用），不发请求；下次激活重新从默认筛选查询。 */
  function reset() {
    state.seq++;
    state.loading = false; state.loadedOnce = false; state.status = "idle"; state.error = "";
    state.rows = []; state.hasMore = false; state.sampledRows = 0; state.offset = 0;
    state.filters = null; state.stats = null; state.statsKey = "";
    if (state.mounted && state.els.tbody) {
      state.els.tbody.textContent = "";
      state.els.tableWrap.hidden = true;
      state.els.empty.hidden = true;
      showNotice("", false);
      state.els.summary.textContent = "选择时间范围后点击「查询」读取全量请求日志。";
      state.els.pageInfo.textContent = "";
      state.els.prev.disabled = true; state.els.next.disabled = true;
      state.els.submit.disabled = false; state.els.reset.disabled = false;
    }
  }

  /** 面板被站长切到时调用：首次挂载后自动查询默认范围（最近 24 小时），之后复用已加载数据。 */
  function activate() {
    if (!isOwnerUser(currentUser())) return;
    if (!state.mounted && !build()) return;
    if (!state.loadedOnce && !state.loading && !state.filters) applyFilters();
  }

  window.MMEdgeLog = { activate: activate, reset: reset };
})();
