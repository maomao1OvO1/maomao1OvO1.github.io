/* ============================================================================
 * 文件：owner/visit-log.js —— 站长后台共用「访问记录」组件（2026-12-28 新增）
 * 被谁加载：/owner/（站长中心「访问记录」标签）与 /owner/honeypot.html（蜜罐看板「访问记录」面板）。
 * 依赖：window.MMOwner（site-config.js 提供的真实站长判定）、window.firebase.auth（仅取短期 ID Token）。
 * 数据接口（全部 POST，Bearer ID Token 只放 Authorization 头，不写 URL / 本地存储 / 控制台）：
 *   /api/visit-log/list   分页列表（limit/beforeTs/fromTs/toTs/path/ip/device/risk/onlySuspicious）
 *   /api/visit-log/stats  今日/安全概览/分类统计/最新安全事件
 *   /api/visit-log/ip     按 IP 串起访问 + 蜜罐命中 + 留言（站长专用）
 *   /api/visit-log/delete 删除单条访问 {id}
 *   /api/visit-log/clear  清空访问记录 {confirm:true}（页面里先做一次浏览器二次确认）
 *   /api/feedback/delete  在 IP 详情里删除单条留言（复用现有留言删除接口）
 * 权限：未登录/普通用户/邮箱未验证 → 不请求、不渲染数据；401/403 清空已加载数据并显示中文原因。
 * 安全：所有字段（IP、UA、URL、标题、路径、来源……）都是不可信输入，一律 createElement + textContent 写入，
 *       从不使用 innerHTML；JSON 详情放在 textContent 的 <pre> 里；CSV 只在本地生成并转义引号。
 * 修改注意：改本文件后同步 bump 引用页 owner/visit-log.js?v=（当前 v5）与 sw.js 预缓存（由统一收尾流程处理）。
 * 2026-12-31 v5：统计区改为明确状态 idle/loading/ready/error；pending 显示“读取中…”而不是“—”，
 *       失败/超时显示“读取失败”与可重试提示；stats 请求 90s 超时，网络/超时/5xx 自动重试一次，
 *       401/403 交由现有登录/权限提示且不重试；列表加载逻辑不变。
 * 2026-12-28 v2：新增风险徽标/原因、只看可疑/风险筛选、安全概览卡、最新安全事件、IP 详情弹层
 * （时间线合并访问/蜜罐/留言，支持删除访问或留言）；蜜罐命中不在本组件删除，避免改动蜜罐原数据。
 * ========================================================================== */
(function () {
  "use strict";

  var API_BASE = "https://maomao-admin-api.onrender.com";
  var LIMIT_DEFAULT = 50;
  // 统计接口在 Render 免费实例冷启动时可能接近 50 秒；单次超时至少 90 秒，避免把“正在唤醒”误判为失败。
  var STATS_TIMEOUT_MS = 90000;
  // 仅对网络错误/超时/5xx 自动重试一次；重试前短暂保持“读取中…”，不闪回横线。
  var STATS_MAX_ATTEMPTS = 2;
  var STATS_RETRY_DELAY_MS = 800;
  var DEVICE_LABELS = { mobile: "手机", tablet: "平板", desktop: "桌面", bot: "机器人/脚本", unknown: "未知" };

  var state = {
    root: null,
    ownerReady: false,
    loadedOnce: false,
    listOk: false,
    listLoading: false,
    statsLoading: false,
    statsState: "idle",
    statsReqId: 0,
    statsAbort: null,
    statsRetryTimer: null,
    seq: 0,
    items: [],
    nextCursor: null,
    stats: null,
    ip: "",
    ipData: null,
    ipFilter: "all",
    ipSeq: 0,
    ipLoading: false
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

  var RISK_LABELS = { normal: "普通", low: "低风险", medium: "中风险", high: "高风险" };

  /** 把后端返回的风险等级限制在四档枚举内；未知值按普通处理。 */
  function riskLevel(v) {
    return (v === "high" || v === "medium" || v === "low") ? v : "normal";
  }

  /** 风险徽标（普通/低风险/中风险/高风险）；只用 textContent 写入固定中文。 */
  function riskBadge(level, extraText) {
    var lv = riskLevel(level);
    return make("span", "vl-risk vl-risk--" + lv, extraText || RISK_LABELS[lv]);
  }

  /** 原因小标签；最多显示 5 个，超出时补“+N”。reasons 是不可信/半可信文本，仍只用 textContent。 */
  function appendReasons(container, reasons) {
    if (!Array.isArray(reasons) || !reasons.length) return container;
    var box = make("div", "vl-reasons");
    reasons.slice(0, 5).forEach(function (r) { box.appendChild(make("span", "vl-reason", String(r).slice(0, 80))); });
    if (reasons.length > 5) box.appendChild(make("span", "vl-reason vl-reason--more", "+" + (reasons.length - 5)));
    container.appendChild(box);
    return container;
  }

  /** 是否是表单里可点击的 IP（IPv4 0–255 或含冒号的 IPv6 粗校验；最终以后端 normalizeIpText 为准）。 */
  function isLikelyIp(raw) {
    var s = String(raw || "").trim();
    if (!s) return false;
    if (s === "unknown") return false;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s)) {
      return s.split(".").every(function (n) { var x = Number(n); return x >= 0 && x <= 255; });
    }
    return s.indexOf(":") > 0 && /^[0-9a-fA-F:]+$/.test(s);
  }

  /** 生成可点击的 IP 按钮；无效 IP 退回纯文本 span（绝不把任意字符串当查询参数发给后端）。 */
  function makeIpElement(ip, className) {
    var text = String(ip || "").trim() || "未知 IP";
    if (!isLikelyIp(text)) return make("span", "vl-ip " + (className || ""), text);
    var btn = make("button", "vl-ip-link " + (className || ""), text);
    btn.type = "button";
    btn.setAttribute("aria-label", "查看 IP " + text + " 的关联记录");
    btn.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); openIp(text); });
    return btn;
  }

  /** 统计展示用的数字格式化：非有限/负值显示“—”，其它取整。 */
  function statNum(v) {
    if (v === null || v === undefined) return "—";
    var n = Number(v);
    return Number.isFinite(n) && n >= 0 ? String(Math.floor(n)) : "—";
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
    cancelStatsRequest(); // 中止在途统计请求与重试计时器；日志/权限失效后旧统计响应必须丢弃
    state.items = [];
    state.nextCursor = null;
    state.stats = null;
    showStatsState("error"); // 统计区不画横线；具体登录/权限原因由下方 notice 说明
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

  /** 授权请求：只在当前用户仍是真实站长时取 ID Token，并放到 Authorization 头；options.signal 供统计请求超时中止。 */
  function apiFetch(path, body, options) {
    var user = currentUser();
    if (!isOwnerUser(user)) return Promise.reject({ code: "no-owner" });
    return user.getIdToken().then(function (token) {
      var init = {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(body || {}),
        mode: "cors",
        credentials: "omit",
        cache: "no-store"
      };
      if (options && options.signal) init.signal = options.signal;
      return fetch(API_BASE + path, init);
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

    var riskSel = make("select"); riskSel.id = "vlRisk";
    [["", "全部风险"], ["high", "高风险"], ["medium", "中风险"], ["low", "低风险"]].forEach(function (it) {
      var o = document.createElement("option"); o.value = it[0]; o.textContent = it[1]; riskSel.appendChild(o);
    });
    ui.risk = riskSel;

    ui.form.appendChild(buildField("开始时间（本地）", ui.from));
    ui.form.appendChild(buildField("结束时间（本地）", ui.to));
    ui.form.appendChild(buildField("IP / 访客标识", ui.ip));
    ui.form.appendChild(buildField("路径 / 标题", ui.path));
    ui.form.appendChild(buildField("设备 / 浏览器 / 系统", ui.device));
    ui.form.appendChild(buildField("风险等级", ui.risk));
    ui.form.appendChild(buildField("每页条数", ui.limit));

    var btns = make("div", "vl-filter-actions");
    ui.onlySuspicious = make("input"); ui.onlySuspicious.type = "checkbox"; ui.onlySuspicious.id = "vlOnlySuspicious";
    var checkLabel = make("label", "vl-check");
    checkLabel.appendChild(ui.onlySuspicious);
    checkLabel.appendChild(make("span", "", "只看可疑（含低/中/高风险）"));
    btns.appendChild(checkLabel);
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
    // 安全概览：热门可疑 IP Top 5 + 最新安全事件（蜜罐命中/高风险/中风险），都用纯文本/DOM API 渲染。
    ui.securityWrap = make("section", "vl-security");
    ui.securityWrap.setAttribute("aria-label", "安全概览");
    ui.securityWrap.appendChild(make("h3", "vl-section-title", "安全概览"));
    var suspBox = make("div", "vl-security-block");
    suspBox.appendChild(make("h4", "vl-security-subtitle", "热门可疑 IP（今日 Top 5）"));
    ui.suspiciousList = make("div", "vl-suspicious-list"); ui.suspiciousList.id = "vlSuspicious";
    suspBox.appendChild(ui.suspiciousList);
    ui.securityWrap.appendChild(suspBox);
    var eventBox = make("div", "vl-security-block");
    eventBox.appendChild(make("h4", "vl-security-subtitle", "最新安全事件"));
    ui.eventsList = make("div", "vl-events-list"); ui.eventsList.id = "vlEvents";
    eventBox.appendChild(ui.eventsList);
    ui.securityWrap.appendChild(eventBox);
    ui.statsWrap.appendChild(ui.statsCards);
    ui.statsWrap.appendChild(ui.securityWrap);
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
    showStatsState("idle");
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
    // 2026-12-28 v2：安全概览新增三张卡（按等级拆开显示可疑数）。
    var susp = statNum(s.suspiciousToday);
    var riskHint = "高 " + statNum(s.highRiskToday) + " · 中 " + statNum(s.mediumRiskToday) + " · 低 " + statNum(s.lowRiskToday);
    ui.statsCards.appendChild(statCard("今日可疑访问", susp, riskHint, "vlSuspiciousToday"));
    ui.statsCards.appendChild(statCard("今日蜜罐命中", statNum(s.honeypotHitsToday), "来自 honeypot_events", "vlHoneypotToday"));
    var eventCount = Array.isArray(s.securityEvents) ? s.securityEvents.length : null;
    ui.statsCards.appendChild(statCard("最新安全事件", statNum(eventCount), "最近高风险/中风险访问与蜜罐命中", "vlSecurityEvents"));

    ui.breakdowns.textContent = "";
    renderSuspiciousIps(stats.topSuspiciousIps);
    renderSecurityEvents(stats.securityEvents);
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

  /** 统计区的非成功状态：idle 尚未读取 / loading 请求中 / error 最终失败。 */
  function renderStatsState(kind, hint) {
    if (!ui.statsCards) return;
    var value = kind === "loading" ? "读取中…" : kind === "error" ? "读取失败" : "尚未读取";
    var cardHint = kind === "loading" ? "后端可能正在唤醒" : kind === "error" ? "可点刷新数据重试" : "点刷新数据读取";
    var text = hint || (kind === "loading" ? "正在读取统计，后端可能正在唤醒…" : kind === "error" ? "统计读取失败，可点刷新数据重试" : "统计尚未读取，点「刷新数据」读取访问概览；后端可能正在唤醒。");
    ui.statsCards.textContent = "";
    [
      ["今日访问", "按北京时间今日零点起算", "vlToday"],
      ["今日独立 IP", "基于今日样本", "vlTodayUnique"],
      ["保留记录总数", "管理员清空或过期清理后会减少", "vlTotal"],
      ["保留周期", "超期记录自动清理", "vlRetention"],
      ["今日可疑访问", "高 / 中 / 低风险分级", "vlSuspiciousToday"],
      ["今日蜜罐命中", "来自 honeypot_events", "vlHoneypotToday"],
      ["最新安全事件", "最近高风险/中风险访问与蜜罐命中", "vlSecurityEvents"]
    ].forEach(function (c) { ui.statsCards.appendChild(statCard(c[0], value, cardHint, c[2])); });
    renderSuspiciousIps(null, text);
    renderSecurityEvents(null, text);
    ui.breakdowns.textContent = "";
    ui.breakdowns.appendChild(make("p", "vl-breakdown-placeholder", text));
    ui.statsHint.textContent = text;
  }

  /** 统一切换统计状态；ready 时才渲染数字与安全概览，绝不以 null 静默画横线。 */
  function showStatsState(kind, hint) {
    state.statsState = kind;
    if (kind === "ready") { renderStats(state.stats || {}); return; }
    renderStatsState(kind, hint);
  }

  /** 渲染“热门可疑 IP Top 5”：可点击 IP 打开详情；为空/无数据显示“暂无”。 */
  function renderSuspiciousIps(list, placeholderText) {
    if (!ui.suspiciousList) return;
    ui.suspiciousList.textContent = "";
    if (!Array.isArray(list) || !list.length) {
      ui.suspiciousList.appendChild(make("p", "vl-breakdown-empty", list ? "今日暂无高风险/中风险/低风险访问。" : (placeholderText || "概览会在读取后显示。")));
      return;
    }
    list.slice(0, 5).forEach(function (it) {
      var row = make("div", "vl-suspicious-item");
      var main = make("div", "vl-suspicious-main");
      main.appendChild(makeIpElement(it && it.ip, "vl-ip--small"));
      main.appendChild(riskBadge(it && it.riskLevel));
      main.appendChild(make("span", "vl-suspicious-count", (Number(it && it.count) || 0) + " 次"));
      row.appendChild(main);
      if (it && Array.isArray(it.reasons) && it.reasons.length) appendReasons(row, it.reasons);
      ui.suspiciousList.appendChild(row);
    });
  }

  /** 渲染“最新安全事件”：蜜罐命中高亮，高风险/中风险访问列时间、IP、路径与原因；IP 可点开详情。 */
  function renderSecurityEvents(list, placeholderText) {
    if (!ui.eventsList) return;
    ui.eventsList.textContent = "";
    if (!Array.isArray(list) || !list.length) {
      ui.eventsList.appendChild(make("p", "vl-breakdown-empty", list ? "暂无安全事件。" : (placeholderText || "概览会在读取后显示。")));
      return;
    }
    var ul = make("div", "vl-event-list"); // 普通 div 列表，避免 ul/li 默认样式在蜜罐页被覆盖
    list.slice(0, 20).forEach(function (ev) {
      if (!ev || typeof ev !== "object") return;
      var row = make("div", "vl-event" + (ev.type === "honeypot" ? " vl-event--honeypot" : ""));
      var head = make("div", "vl-event-head");
      head.appendChild(make("time", "vl-event-time", formatTime(ev.tsMs)));
      var typeText = ev.type === "honeypot" ? "蜜罐命中" : (ev.type === "visit" ? "访问" : "事件");
      var typeTag = make("span", "vl-event-type", typeText);
      if (ev.type === "honeypot") typeTag.className += " vl-event-type--honeypot";
      head.appendChild(typeTag);
      if (ev.ip) head.appendChild(makeIpElement(ev.ip, "vl-ip--small"));
      head.appendChild(riskBadge(ev.riskLevel || (ev.type === "honeypot" ? "high" : "normal"), ev.type === "honeypot" ? "蜜罐命中" : null));
      row.appendChild(head);
      var detail = make("div", "vl-event-detail");
      var label = ev.label || (ev.type === "honeypot" ? "蜜罐命中" : "访问");
      var path = ev.path || "/";
      detail.appendChild(make("span", "vl-event-label", String(label)));
      detail.appendChild(make("span", "vl-event-path", String(path)));
      if (ev.title && ev.type === "visit") detail.appendChild(make("span", "vl-event-title", String(ev.title)));
      row.appendChild(detail);
      if (Array.isArray(ev.reasons) && ev.reasons.length) appendReasons(row, ev.reasons);
      ul.appendChild(row);
    });
    ui.eventsList.appendChild(ul);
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
    head.appendChild(makeIpElement(item.ip || "未知 IP"));
    head.appendChild(make("span", "vl-type-tag", page.type || "other"));
    head.appendChild(riskBadge(item.riskLevel));
    if (Array.isArray(item.reasons) && item.reasons.some(function (r) { return String(r).indexOf("蜜罐") >= 0; })) {
      head.appendChild(make("span", "vl-type-tag vl-type-tag--honeypot", "蜜罐命中"));
    }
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
    if (Array.isArray(item.reasons) && item.reasons.length) appendReasons(card, item.reasons);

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
    if (ui.risk && ui.risk.value) body.risk = ui.risk.value;
    if (ui.onlySuspicious && ui.onlySuspicious.checked) body.onlySuspicious = true;
    return body;
  }

  /** 当前共用组件是否真正可见（隐藏标签页里拉取/失败不标记已读）。 */
  function rootVisible() {
    try {
      var r = state.root;
      return !!(state.ownerReady && r && r.getClientRects().length > 0);
    } catch (e) { return false; }
  }

  /** 访问记录列表成功显示后记已读（owner-nav.js v4；只清「访问记录」角标，不影响留言/蜜罐）。 */
  function markVisitsRead() {
    if (!rootVisible()) return;
    try { if (window.OwnerAdminNav && typeof window.OwnerAdminNav.markRead === "function") window.OwnerAdminNav.markRead("visits"); } catch (e) {}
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
      state.listOk = false;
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
        state.listOk = true;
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
        markVisitsRead(); // 列表已成功显示（空列表也算成功）；失败/401/403 不会走到这里
      });
    }).catch(function (e) {
      if (epoch !== state.seq || !state.ownerReady) return;
      if (e && e.code === "no-owner") { state.ownerReady = false; showForbidden("登录状态已过期，请重新登录站长账号。"); return; }
      if (!append) state.listOk = false;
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

  /** 当前统计请求是否仍是有效请求：epoch / owner / 请求序号任一变化都丢弃旧响应。 */
  function statsRequestActive(epoch, reqId) {
    return epoch === state.seq && state.ownerReady && reqId === state.statsReqId;
  }

  /** 取消当前统计请求、重试计时器与在途 fetch；旧回调会因 statsReqId 变化被丢弃。 */
  function cancelStatsRequest() {
    if (state.statsRetryTimer) { clearTimeout(state.statsRetryTimer); state.statsRetryTimer = null; }
    if (state.statsAbort) { try { state.statsAbort.abort(); } catch (e) {} state.statsAbort = null; }
    state.statsReqId++;
    state.statsLoading = false;
  }

  /** 把 fetch/解析异常收敛为可分类的 code；不把原始异常文本或令牌写进 DOM。 */
  function normalizeStatsError(e) {
    if (e && e.code) return e;
    if (e && (e.name === "AbortError" || e.name === "TimeoutError")) return { code: "timeout" };
    return { code: "network" };
  }

  /** 尝试一次统计请求：attempt=1 为首次，2 为重试；超时 90s，网络/超时/5xx 才在外部自动重试一次。 */
  function attemptStats(epoch, reqId, attempt) {
    if (!statsRequestActive(epoch, reqId)) return;
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    if (ctrl) state.statsAbort = ctrl;
    var timedOut = false;
    var timeoutId = null;
    var timeoutPromise = new Promise(function (_, reject) {
      timeoutId = setTimeout(function () {
        timedOut = true;
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject({ code: "timeout" });
      }, STATS_TIMEOUT_MS);
    });
    var req;
    try {
      req = apiFetch("/api/visit-log/stats", {}, ctrl ? { signal: ctrl.signal } : null);
    } catch (e) {
      req = Promise.reject(e);
    }
    req = req.catch(function (e) {
      if (e && e.code === "no-owner") throw e;
      if (timedOut) throw { code: "timeout" };
      throw normalizeStatsError(e);
    });
    Promise.race([req, timeoutPromise]).then(function (res) {
      if (!statsRequestActive(epoch, reqId) || !res) return null;
      if (res.status === 401) { showForbidden("登录状态已过期，请重新登录站长账号。"); return null; }
      if (res.status === 403) { showForbidden("当前账号没有查看访问记录的权限（仅站长可用）。"); return null; }
      if (!res.ok) throw { code: "http-" + res.status };
      return res.json().catch(function () { throw { code: "bad-json" }; }).then(function (data) {
        if (!statsRequestActive(epoch, reqId)) return;
        state.stats = data || {};
        state.statsLoading = false;
        state.statsAbort = null;
        showStatsState("ready");
      });
    }).catch(function (e) {
      if (!statsRequestActive(epoch, reqId)) return;
      if (e && e.code === "no-owner") {
        state.ownerReady = false;
        showForbidden("登录状态已过期，请重新登录站长账号。");
        return;
      }
      var retryable = e && (e.code === "timeout" || e.code === "network" || /^http-5\d\d$/.test(e.code || ""));
      if (retryable && attempt < STATS_MAX_ATTEMPTS) {
        state.statsLoading = true;
        state.statsAbort = null;
        showStatsState("loading", "正在读取统计，后端可能正在唤醒…（正在自动重试）");
        state.statsRetryTimer = setTimeout(function () {
          state.statsRetryTimer = null;
          if (!statsRequestActive(epoch, reqId)) return;
          attemptStats(epoch, reqId, attempt + 1);
        }, STATS_RETRY_DELAY_MS);
        return;
      }
      state.statsLoading = false;
      state.statsAbort = null;
      showStatsState("error");
    }).then(function () {
      if (timeoutId) clearTimeout(timeoutId);
      if (state.statsAbort === ctrl) state.statsAbort = null;
    });
  }

  function loadStats(epoch) {
    if (!state.ownerReady) return;
    var user = currentUser();
    if (!isOwnerUser(user)) return;
    cancelStatsRequest();
    var reqId = state.statsReqId;
    state.statsLoading = true;
    state.statsAbort = null;
    showStatsState("loading");
    attemptStats(epoch, reqId, 1);
  }

  /** 全量刷新：序号自增让旧响应失效，同时清空旧数据后重新拉列表与概览。 */
  function refresh() {
    if (!state.ownerReady) return;
    var user = currentUser();
    if (!isOwnerUser(user)) { showForbidden("登录状态已过期，请重新登录站长账号。"); return; }
    state.seq++;
    var epoch = state.seq;
    state.stats = null;
    setNotice("", "");
    state.loadedOnce = true;
    loadList(false, epoch);
    loadStats(epoch);
  }

  /** 懒加载入口：只有确认站长且组件真正显示时才触发，打开站长中心总览不会多发请求。 */
  function activate() {
    if (!state.ownerReady) return;
    if (state.loadedOnce) {
      // 已经成功加载过（例如从留言标签切回访问记录 / 蜜罐页重复切回本标签）：直接记已读；加载失败过则不记。
      if (state.listOk) markVisitsRead();
      return;
    }
    if (state.listLoading) return;
    refresh();
  }

  /** 删除一条：先浏览器二次确认，成功后重读当前列表与概览。 */
  async function deleteItem(item, btn) {
    if (!item || !item.id) { setNotice("这条记录缺少编号，刷新后再试。", "error"); return; }
    if (btn && btn.disabled) return;
    if (!state.ownerReady) return;
    if (btn) btn.disabled = true;
    var ok = false;
    try {
      ok = await window.MMDialog.confirm("确定删除这条访问记录吗？删除后不能恢复。\nIP：" + (item.ip || "未知"), { tone: "danger" });
    } finally {
      if (!ok && btn && btn.isConnected) btn.disabled = false;
    }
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
      loadList(false, nextEpoch);
      loadStats(nextEpoch);
    }).catch(function (e) {
      if (epoch !== state.seq) return;
      if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = "删除"; }
      setNotice(e && /^http-/.test(e.code || "") ? statusMessage(Number(String(e.code).slice(5))) : "删除失败：暂时连不上后台服务，请稍后重试。", "error");
    });
  }

  /** 清空全部：必须浏览器二次确认，接口还要求 confirm:true；成功后重新读取（可能是空状态）。 */
  async function clearAll() {
    if (!state.ownerReady) return;
    if (ui.clear && ui.clear.disabled) return;
    if (ui.clear) ui.clear.disabled = true;
    var ok = false;
    try {
      ok = await window.MMDialog.confirm("确定清空全部访问日志吗？此操作不能恢复，蜜罐、留言、用户数据不会被删除。", { tone: "danger" });
    } finally {
      if (!ok && ui.clear) ui.clear.disabled = false;
    }
    if (!ok || !state.ownerReady) return;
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
    var header = ["时间(北京时间)", "IP", "IP链", "风险等级", "风险原因", "页面路径", "标题", "来源", "设备类型", "浏览器", "系统", "语言", "时区", "屏幕/视口", "国家/地区", "UA", "完整JSON"];
    var rows = [header];
    state.items.forEach(function (it) {
      var page = (it.client && it.client.page) || {};
      var browser = (it.client && it.client.browser) || {};
      var locale = (it.client && it.client.locale) || {};
      var cf = it.cf || {};
      var ua = it.ua || {};
      rows.push([
        formatTime(it.tsMs), it.ip || "", it.ipChain || "", RISK_LABELS[riskLevel(it.riskLevel)], (it.reasons || []).join("；"),
        page.pathname || "", page.title || "",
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

  /* ---------------- IP 详情弹层：按 IP 合并访问 / 蜜罐 / 留言时间线（2026-12-28 v2） ---------------- */
  /** 弹层内的提示条（与主列表提示条分开，互不覆盖）。 */
  function setIpNotice(text, kind) {
    if (!ui.ipNotice) return;
    if (!text) { ui.ipNotice.hidden = true; ui.ipNotice.textContent = ""; ui.ipNotice.className = "vl-notice"; return; }
    ui.ipNotice.textContent = String(text);
    ui.ipNotice.className = "vl-notice" + (kind ? " is-" + kind : "");
    ui.ipNotice.hidden = false;
  }

  /** 惰性创建原生 <dialog>；只建一次，追加到 body，避免页面主布局被它撑开。 */
  function ensureIpDialog() {
    if (ui.ipDialog) return ui.ipDialog;
    var dlg = document.createElement("dialog");
    dlg.className = "vl-ip-dialog"; dlg.id = "vlIpDialog";
    dlg.setAttribute("aria-labelledby", "vlIpTitle");
    var head = make("div", "vl-ip-head");
    var left = make("div", "vl-ip-head-main");
    left.appendChild(make("p", "vl-eyebrow", "IP 关联"));
    var h2 = make("h2", "vl-ip-title", "IP 详情"); h2.id = "vlIpTitle";
    left.appendChild(h2);
    ui.ipSub = make("p", "vl-updated", ""); ui.ipSub.id = "vlIpSub";
    left.appendChild(ui.ipSub);
    ui.ipClose = make("button", "vl-btn", "关闭");
    ui.ipClose.type = "button"; ui.ipClose.id = "vlIpClose";
    head.appendChild(left); head.appendChild(ui.ipClose);
    dlg.appendChild(head);
    ui.ipNotice = make("p", "vl-notice"); ui.ipNotice.id = "vlIpNotice";
    ui.ipNotice.setAttribute("role", "status"); ui.ipNotice.setAttribute("aria-live", "polite"); ui.ipNotice.hidden = true;
    dlg.appendChild(ui.ipNotice);
    ui.ipSummary = make("div", "vl-ip-summary"); ui.ipSummary.id = "vlIpSummary";
    dlg.appendChild(ui.ipSummary);
    ui.ipFilters = make("div", "vl-ip-filters"); ui.ipFilters.id = "vlIpFilters";
    dlg.appendChild(ui.ipFilters);
    ui.ipTimeline = make("div", "vl-timeline"); ui.ipTimeline.id = "vlIpTimeline";
    ui.ipTimeline.setAttribute("aria-live", "polite");
    dlg.appendChild(ui.ipTimeline);
    document.body.appendChild(dlg);
    ui.ipDialog = dlg;
    ui.ipClose.addEventListener("click", closeIp);
    dlg.addEventListener("click", function (e) { if (e.target === dlg) closeIp(); });
    dlg.addEventListener("close", clearIpContent);
    return dlg;
  }

  /** 清空弹层里的敏感 DOM（关闭/换 IP 时调用，不发请求）。 */
  function clearIpContent() {
    state.ipData = null;
    state.ipFilter = "all";
    state.ip = "";
    state.ipLoading = false;
    if (ui.ipSub) ui.ipSub.textContent = "";
    if (ui.ipSummary) ui.ipSummary.textContent = "";
    if (ui.ipFilters) ui.ipFilters.textContent = "";
    if (ui.ipTimeline) ui.ipTimeline.textContent = "";
    setIpNotice("", "");
  }

  /** 关闭 IP 详情弹层并作废在途响应；不清空主列表数据。 */
  function closeIp() {
    state.ipSeq++;
    if (!ui.ipDialog) return;
    try {
      if (ui.ipDialog.open && typeof ui.ipDialog.close === "function") ui.ipDialog.close();
      else { ui.ipDialog.removeAttribute("open"); clearIpContent(); }
    } catch (e) { clearIpContent(); }
  }

  /** 打开某个 IP 的详情：只对已确认真实站长开放；弹层内请求失败不影响下面的原页面。 */
  function openIp(ip) {
    if (!state.ownerReady || !isOwnerUser(currentUser())) return;
    if (!isLikelyIp(ip)) { setNotice("IP 格式不正确，无法查看详情。", "error"); return; }
    ensureIpDialog();
    clearIpContent();
    state.ip = String(ip).trim();
    state.ipLoading = true;
    var epoch = ++state.ipSeq;
    ui.ipSub.textContent = "正在读取该 IP 的访问 / 蜜罐 / 留言…";
    if (!ui.ipDialog.open) {
      try {
        if (typeof ui.ipDialog.showModal === "function") ui.ipDialog.showModal();
        else ui.ipDialog.setAttribute("open", "");
      } catch (e) {}
    }
    ui.ipSummary.appendChild(make("p", "vl-breakdown-empty", "正在读取 IP 关联记录…"));
    loadIp(state.ip, epoch);
  }

  /** 拉取 IP 详情；401/403 关闭弹层并清空整页数据，其他错误只在弹层里提示。 */
  function loadIp(ip, epoch) {
    if (!state.ownerReady) return;
    apiFetch("/api/visit-log/ip", { ip: ip, limit: 200 }).then(function (res) {
      if (epoch !== state.ipSeq) return null;
      if (res.status === 401 || res.status === 403) {
        closeIp();
        showForbidden(res.status === 401 ? "登录状态已过期，请重新登录站长账号。" : "当前账号没有查看访问记录的权限（仅站长可用）。");
        return null;
      }
      if (!res.ok) throw { code: "http-" + res.status };
      return res.json().catch(function () { throw { code: "bad-json" }; }).then(function (data) {
        if (epoch !== state.ipSeq) return;
        if (!data || typeof data !== "object") throw { code: "bad-json" };
        state.ipData = data;
        state.ipFilter = "all";
        state.ipLoading = false;
        renderIp();
      });
    }).catch(function (e) {
      if (epoch !== state.ipSeq) return;
      state.ipLoading = false;
      if (e && e.code === "no-owner") {
        closeIp(); state.ownerReady = false;
        showForbidden("登录状态已过期，请重新登录站长账号。");
        return;
      }
      var msg = e && /^http-/.test(e.code || "") ? statusMessage(Number(String(e.code).slice(5))) : "读取失败：暂时连不上后台服务，请检查网络后重试。";
      setIpNotice(msg, "error");
      if (ui.ipTimeline) {
        ui.ipTimeline.textContent = "";
        ui.ipTimeline.appendChild(make("p", "vl-breakdown-empty", "读取失败：" + msg));
      }
    });
  }

  /** 弹层顶部摘要卡：首次/最近出现、次数、独立路径、蜜罐、留言、最高风险。 */
  function renderIpSummary(data) {
    if (!ui.ipSummary) return;
    ui.ipSummary.textContent = "";
    var s = data.summary || {};
    function card(label, valueNode, hint, id) {
      var c = make("article", "vl-ip-stat");
      c.appendChild(make("span", "vl-ip-stat-label", label));
      var v = make("strong", "vl-ip-stat-val");
      if (valueNode && valueNode.nodeType === 1) v.appendChild(valueNode);
      else v.textContent = String(valueNode === undefined || valueNode === null ? "—" : valueNode);
      c.appendChild(v);
      if (id) c.id = id;
      if (hint) c.appendChild(make("span", "vl-ip-stat-hint", hint));
      ui.ipSummary.appendChild(c);
    }
    card("首次出现", s.firstSeenTs ? formatTime(s.firstSeenTs) : "—", "访问/蜜罐/留言中最早时间", "vlIpFirst");
    card("最近出现", s.lastSeenTs ? formatTime(s.lastSeenTs) : "—", "访问/蜜罐/留言中最新时间", "vlIpLast");
    var visitsHint = (s.visitsSampled !== undefined && s.visitsCount !== undefined && s.visitsSampled !== s.visitsCount) ? "返回样本 " + s.visitsSampled + " / 共 " + s.visitsCount : "访问日志条数";
    card("访问次数", statNum(s.visitsCount), visitsHint, "vlIpVisitsCount");
    card("独立路径", statNum(s.uniquePaths), "基于已拉取的访问样本", "vlIpUniquePaths");
    card("蜜罐命中", statNum(s.honeypotHits), "honeypot_events（不在此删除）", "vlIpHoneypot");
    card("留言", statNum(s.messages), "contact_messages", "vlIpMessages");
    card("最高风险", riskBadge(s.highestRisk || "normal"), "综合访问/蜜罐命中", "vlIpHighestRisk");
  }

  /** 弹层筛选按钮：全部 / 访问 / 蜜罐命中 / 留言；数字来自摘要总数。 */
  function renderIpFilters() {
    if (!ui.ipFilters) return;
    ui.ipFilters.textContent = "";
    var data = state.ipData || {};
    var s = data.summary || {};
    var defs = [
      ["all", "全部", (data.visits ? data.visits.length : 0) + (data.honeypotHits ? data.honeypotHits.length : 0) + (data.messages ? data.messages.length : 0)],
      ["visit", "访问", s.visitsCount !== undefined ? s.visitsCount : (data.visits ? data.visits.length : 0)],
      ["honeypot", "蜜罐命中", s.honeypotHits !== undefined ? s.honeypotHits : (data.honeypotHits ? data.honeypotHits.length : 0)],
      ["message", "留言", s.messages !== undefined ? s.messages : (data.messages ? data.messages.length : 0)]
    ];
    defs.forEach(function (d) {
      var active = state.ipFilter === d[0];
      var b = make("button", "vl-ip-filter" + (active ? " is-active" : ""), d[1] + "（" + d[2] + "）");
      b.type = "button";
      b.setAttribute("aria-pressed", active ? "true" : "false");
      b.addEventListener("click", function () {
        state.ipFilter = d[0];
        renderIpFilters();
        renderIpTimeline();
      });
      ui.ipFilters.appendChild(b);
    });
  }

  /** 合并三类事件并按时间倒序渲染；事件内容全部是 textContent。 */
  function renderIpTimeline() {
    if (!ui.ipTimeline) return;
    ui.ipTimeline.textContent = "";
    var data = state.ipData || {};
    var events = [];
    (data.visits || []).forEach(function (v) { events.push({ kind: "visit", tsMs: Number(v.tsMs) || 0, item: v }); });
    (data.honeypotHits || []).forEach(function (h) { events.push({ kind: "honeypot", tsMs: Number(h.tsMs) || 0, item: h }); });
    (data.messages || []).forEach(function (m) { events.push({ kind: "message", tsMs: Number(m.tsMs) || 0, item: m }); });
    if (state.ipFilter !== "all") events = events.filter(function (e) { return e.kind === state.ipFilter; });
    events.sort(function (a, b) { return b.tsMs - a.tsMs; });
    if (!events.length) {
      ui.ipTimeline.appendChild(make("p", "vl-breakdown-empty", "该 IP 暂无相关记录，或当前筛选下为空。"));
      return;
    }
    var frag = document.createDocumentFragment();
    events.forEach(function (ev) {
      var it = ev.item || {};
      var row = make("article", "vl-timeline-item vl-timeline--" + ev.kind);
      var head = make("div", "vl-timeline-head");
      head.appendChild(make("time", "vl-event-time", formatTime(ev.tsMs)));
      var kindLabel = ev.kind === "visit" ? "访问" : (ev.kind === "honeypot" ? "蜜罐命中" : "留言");
      head.appendChild(make("span", "vl-event-type" + (ev.kind === "honeypot" ? " vl-event-type--honeypot" : ""), kindLabel));
      if (ev.kind === "visit") head.appendChild(riskBadge(it.riskLevel));
      else if (ev.kind === "honeypot") head.appendChild(riskBadge("high", "高风险"));
      head.appendChild(make("span", "vl-spacer"));
      if (ev.kind === "visit" && it.id) {
        var delV = make("button", "vl-btn vl-btn--danger vl-btn--small", "删除");
        delV.type = "button"; delV.setAttribute("aria-label", "删除这条访问记录");
        delV.addEventListener("click", function () { deleteIpVisit(it, delV); });
        head.appendChild(delV);
      } else if (ev.kind === "message" && it.id) {
        var delM = make("button", "vl-btn vl-btn--danger vl-btn--small", "删除留言");
        delM.type = "button"; delM.setAttribute("aria-label", "删除这条留言");
        delM.addEventListener("click", function () { deleteIpMessage(it, delM); });
        head.appendChild(delM);
      }
      row.appendChild(head);
      if (ev.kind === "visit") {
        var page = (it.client && it.client.page) || {};
        row.appendChild(make("p", "vl-timeline-main", (page.pathname || "/") + (page.title ? " · " + page.title : "")));
        if (Array.isArray(it.reasons) && it.reasons.length) appendReasons(row, it.reasons);
      } else if (ev.kind === "honeypot") {
        var hpLabel = it.type === "login_attempt" ? "尝试假登录" : "打开假后台";
        row.appendChild(make("p", "vl-timeline-main", hpLabel + " · " + (it.path || "/old-admin/")));
        row.appendChild(make("p", "vl-timeline-sub", "来源：" + (it.source || "未知来源")));
      } else {
        row.appendChild(make("p", "vl-timeline-main", (it.name || "(匿名)") + "：" + (it.text || "（空留言）")));
        row.appendChild(make("p", "vl-timeline-sub", "IP：" + (it.ip || state.ip || "未记录")));
      }
      frag.appendChild(row);
    });
    ui.ipTimeline.appendChild(frag);
  }

  /** 渲染整个 IP 详情弹层（摘要 + 筛选 + 时间线）。 */
  function renderIp() {
    var data = state.ipData;
    if (!data) return;
    var visits = Array.isArray(data.visits) ? data.visits : [];
    var hp = Array.isArray(data.honeypotHits) ? data.honeypotHits : [];
    var msgs = Array.isArray(data.messages) ? data.messages : [];
    ui.ipSub.textContent = "IP：" + (data.ip || state.ip) + " · 已返回 " + visits.length + " 条访问 / " + hp.length + " 条蜜罐 / " + msgs.length + " 条留言（按时间倒序）";
    renderIpSummary(data);
    renderIpFilters();
    renderIpTimeline();
  }

  /** 在 IP 详情里删除一条访问记录（二次确认 + visit-log/delete）；成功后重载详情并刷新主列表。 */
  async function deleteIpVisit(item, btn) {
    if (!item || !item.id) return;
    if (btn && btn.disabled) return;
    if (btn) btn.disabled = true;
    var ok = false;
    try {
      ok = await window.MMDialog.confirm("确定删除这条访问记录吗？删除后不能恢复。\nIP：" + (item.ip || state.ip || "未知"), { tone: "danger" });
    } finally {
      if (!ok && btn && btn.isConnected) btn.disabled = false;
    }
    if (!ok) return;
    if (btn) { btn.disabled = true; btn.textContent = "删除中…"; }
    apiFetch("/api/visit-log/delete", { id: item.id }).then(function (res) {
      if (res.status === 401 || res.status === 403) {
        closeIp(); showForbidden(res.status === 401 ? "登录状态已过期，请重新登录站长账号。" : "当前账号没有查看访问记录的权限（仅站长可用）。");
        return null;
      }
      if (!res.ok) throw { code: "http-" + res.status };
      var ip = state.ip;
      openIp(ip);
      setIpNotice("已删除这条访问记录。", "ok");
      if (state.loadedOnce) refresh();
    }).catch(function (e) {
      if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = "删除"; }
      setIpNotice(e && /^http-/.test(e.code || "") ? statusMessage(Number(String(e.code).slice(5))) : "删除失败：暂时连不上后台服务，请稍后重试。", "error");
    });
  }

  /** 在 IP 详情里删除一条留言（二次确认 + 既有 feedback/delete）；不触碰蜜罐数据。 */
  async function deleteIpMessage(item, btn) {
    if (!item || !item.id) return;
    if (btn && btn.disabled) return;
    if (btn) btn.disabled = true;
    var ok = false;
    try {
      ok = await window.MMDialog.confirm("确定删除这条留言吗？删除后不能恢复。\nIP：" + (item.ip || state.ip || "未知"), { tone: "danger" });
    } finally {
      if (!ok && btn && btn.isConnected) btn.disabled = false;
    }
    if (!ok) return;
    if (btn) { btn.disabled = true; btn.textContent = "删除中…"; }
    apiFetch("/api/feedback/delete", { id: item.id }).then(function (res) {
      if (res.status === 401 || res.status === 403) {
        closeIp(); showForbidden(res.status === 401 ? "登录状态已过期，请重新登录站长账号。" : "当前账号没有查看访问记录的权限（仅站长可用）。");
        return null;
      }
      if (!res.ok) throw { code: "http-" + res.status };
      var ip = state.ip;
      openIp(ip);
      setIpNotice("已删除这条留言。", "ok");
    }).catch(function (e) {
      if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = "删除留言"; }
      setIpNotice(e && /^http-/.test(e.code || "") ? statusMessage(Number(String(e.code).slice(5))) : "删除失败：暂时连不上后台服务，请稍后重试。", "error");
    });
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
      if (ui.export) ui.export.disabled = true;
      loadList(false, epoch);
      loadStats(epoch);
    });
    ui.reset.addEventListener("click", function () {
      ui.from.value = ""; ui.to.value = ""; ui.ip.value = ""; ui.path.value = ""; ui.device.value = "";
      ui.limit.value = String(LIMIT_DEFAULT);
      if (ui.risk) ui.risk.value = "";
      if (ui.onlySuspicious) ui.onlySuspicious.checked = false;
      if (!state.ownerReady) return;
      state.seq++;
      var epoch = state.seq;
      state.items = [];
      state.nextCursor = null;
      state.stats = null;
      setNotice("", "");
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
        closeIp();
        if (changed || !gateShown) {
          gateShown = true;
          state.seq++;
          state.loadedOnce = false;
          state.listOk = false;
          state.listLoading = false;
          cancelStatsRequest();
          state.items = [];
          state.nextCursor = null;
          state.stats = null;
          showStatsState("idle");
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
        state.listOk = false;
        state.listLoading = false;
        cancelStatsRequest();
        state.items = [];
        state.nextCursor = null;
        state.stats = null;
        showStatsState("idle");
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
    refresh: function () { refresh(); },
    openIp: openIp,
    closeIp: closeIp
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
