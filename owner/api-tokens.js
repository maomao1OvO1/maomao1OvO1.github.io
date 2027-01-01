/* ============================================================================
 * 文件：owner/api-tokens.js —— 站长中心「API Token」面板（2026-12-31 新增）
 * 功能：从后台 scope 注册表渲染权限勾选（中文名称/说明，未接入后端的 scope 禁选并标注）；创建 Token
 *       （名称、有效期 7/30/90/365 天、默认只勾选可用只读 scope 但标记 defaultSelected:false 的敏感权限不默认勾选、
 *       可用全选/清空、全选时警告）；
 *       明文只显示一次（复制/关闭，离开标签即清除）；列表按名称/状态筛选；撤销单个/全部。
 * 安全：管理接口只接受站长浏览器 ID Token（经 window.MMAdminApi.ownerToken）；Token 明文只存在于
 *       创建响应与当前 DOM 输入框，绝不放 localStorage/sessionStorage/console/隐藏字段；动态文本用 textContent；
 *       确认与提示走 MMDialog，不使用原生 alert/confirm/prompt；不新引入 emoji。
 * ========================================================================== */
(function () {
  "use strict";

  var root = null;
  var mounted = false;
  var busy = false;
  var scopes = [];
  var tokens = [];
  var scopesLoaded = false;
  var filterName = "";
  var filterStatus = "all";
  var els = {};
  var revealOpen = false;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function fmt(ms) {
    if (!ms) return "—";
    try { return new Date(Number(ms)).toLocaleString("zh-CN", { hour12: false }); } catch (e) { return new Date(Number(ms)).toString(); }
  }
  function errText(e) {
    if (window.MMPasskey && typeof window.MMPasskey.errorMessage === "function") return window.MMPasskey.errorMessage(e);
    return "操作失败，请稍后再试。";
  }
  function status(text, tone) {
    if (!els.status) return;
    els.status.textContent = text || "";
    els.status.className = "owner-token-status" + (tone === "error" ? " is-error" : tone === "ok" ? " is-ok" : "");
    els.status.hidden = !text;
  }
  function getDialog() { return window.MMDialog || null; }
  function scopeById(id) {
    for (var i = 0; i < scopes.length; i++) if (scopes[i].id === id) return scopes[i];
    return null;
  }
  function scopeLabel(id) {
    var s = scopeById(id);
    return s ? s.name : id;
  }
  function selectedScopes() {
    if (!els.scopeBox) return [];
    return Array.prototype.slice.call(els.scopeBox.querySelectorAll('input[type="checkbox"][data-scope-id]'))
      .filter(function (c) { return c.checked; })
      .map(function (c) { return c.getAttribute("data-scope-id"); });
  }
  function availableScopes() {
    return scopes.filter(function (s) { return s.available === true; });
  }
  function setBusy(v) {
    busy = !!v;
    if (els.createBtn) els.createBtn.disabled = busy || !scopesLoaded || scopes.length === 0;
    if (els.refreshBtn) els.refreshBtn.disabled = busy;
    if (els.revokeAllBtn) els.revokeAllBtn.disabled = busy || !tokens.some(function (t) { return !t.revoked; });
  }
  function updateScopeSummary() {
    if (!els.scopeSummary) return;
    var sel = selectedScopes();
    var avail = availableScopes();
    els.scopeSummary.textContent = "已选 " + sel.length + " 项，可用 " + avail.length + " 项；默认只勾选可用只读权限（敏感日志权限除外），写入权限需手动勾选。";
    if (els.allWarning) els.allWarning.hidden = !(avail.length > 0 && sel.length === avail.length);
  }
  function updatePwWarning() { updateScopeSummary(); }

  function build() {
    root = document.querySelector("[data-owner-tokens]");
    if (!root) return false;
    root.textContent = "";
    root.className = "owner-tokens";

    var head = el("div", "owner-panel-head");
    head.appendChild(el("h2", "", "API Token"));
    head.appendChild(el("p", "owner-note", "供脚本/工具按权限调用站长业务 API。Token 由站长本人在此创建，管理员本人操作、无需审批，创建后立即生效；它不能创建/查看/撤销 Token，也不能管理通行密钥或登录。"));
    root.appendChild(head);

    els.status = el("p", "owner-token-status");
    els.status.setAttribute("role", "status");
    els.status.setAttribute("aria-live", "polite");
    els.status.hidden = true;
    root.appendChild(els.status);

    // ---------- 创建卡片 ----------
    var createCard = el("section", "owner-card owner-token-card");
    createCard.appendChild(el("h3", "", "创建 Token"));
    var nameField = el("div", "owner-field");
    var nameLabel = el("label", "", "名称（用于辨认）");
    nameLabel.setAttribute("for", "apiTokenName");
    els.name = el("input");
    els.name.id = "apiTokenName";
    els.name.type = "text";
    els.name.maxLength = 60;
    els.name.autocomplete = "off";
    els.name.placeholder = "例如：部署脚本 / 本地备份";
    els.name.setAttribute("data-token-name", "");
    nameField.appendChild(nameLabel);
    nameField.appendChild(els.name);
    createCard.appendChild(nameField);

    var expiryField = el("div", "owner-field");
    var expiryLabel = el("label", "", "有效期");
    expiryLabel.setAttribute("for", "apiTokenExpiry");
    els.expiry = el("select");
    els.expiry.id = "apiTokenExpiry";
    els.expiry.setAttribute("data-token-expiry", "");
    [[7, "7 天"], [30, "30 天（默认）"], [90, "90 天"], [365, "365 天（最长）"]].forEach(function (item) {
      var o = el("option", "", item[1]);
      o.value = String(item[0]);
      if (item[0] === 30) o.selected = true;
      els.expiry.appendChild(o);
    });
    expiryField.appendChild(expiryLabel);
    expiryField.appendChild(els.expiry);
    createCard.appendChild(expiryField);

    var scopeLegend = el("h4", "owner-token-subhead", "权限范围（按需勾选，不能超过以下清单）");
    createCard.appendChild(scopeLegend);
    var scopeToolbar = el("div", "owner-token-scope-tools");
    els.selectAll = el("button", "owner-btn owner-btn--ghost", "全选可用");
    els.selectAll.type = "button";
    els.selectAll.setAttribute("data-scope-select-all", "");
    els.clearScopes = el("button", "owner-btn owner-btn--ghost", "清空");
    els.clearScopes.type = "button";
    els.clearScopes.setAttribute("data-scope-clear", "");
    scopeToolbar.appendChild(els.selectAll);
    scopeToolbar.appendChild(els.clearScopes);
    createCard.appendChild(scopeToolbar);
    els.scopeSummary = el("p", "owner-token-scope-summary", "正在读取权限清单…");
    createCard.appendChild(els.scopeSummary);
    els.allWarning = el("p", "owner-token-warning", "已勾选全部可用权限，等于站长全部业务功能，请谨慎保管。");
    els.allWarning.setAttribute("role", "note");
    els.allWarning.hidden = true;
    createCard.appendChild(els.allWarning);
    els.scopeBox = el("div", "owner-token-scopes");
    els.scopeBox.setAttribute("data-token-scopes", "");
    els.scopeBox.setAttribute("role", "group");
    els.scopeBox.setAttribute("aria-label", "Token 权限范围");
    createCard.appendChild(els.scopeBox);

    var createRow = el("div", "owner-token-create-row");
    els.createBtn = el("button", "mm-btn", "创建 Token");
    els.createBtn.type = "button";
    els.createBtn.disabled = true;
    els.createBtn.setAttribute("data-token-create", "");
    els.createBtn.title = "管理员本人操作，无需审批；创建后立即生效";
    createRow.appendChild(els.createBtn);
    createRow.appendChild(el("span", "owner-token-create-note", "管理员本人操作，无需审批；创建后立即生效。"));
    createCard.appendChild(createRow);
    createCard.appendChild(el("p", "owner-security-hint", "Token 明文只在创建成功时显示一次；离开本面板或关闭后无法再次查看，只能撤销后重新创建。"));
    root.appendChild(createCard);

    // ---------- 一次性明文面板 ----------
    els.reveal = el("section", "owner-card owner-token-reveal");
    els.reveal.setAttribute("data-token-reveal", "");
    els.reveal.hidden = true;
    var rHead = el("h3", "", "新 Token（只显示这一次）");
    els.reveal.appendChild(rHead);
    var warn = el("p", "owner-token-warning", "请立即复制并保存到安全位置。关闭后将无法再次查看明文；不要写入前端代码、公开仓库或聊天记录，也不要发到群里。若怀疑泄露，请立刻在本页撤销。");
    els.reveal.appendChild(warn);
    els.plain = el("input", "owner-token-plain");
    els.plain.type = "text";
    els.plain.readOnly = true;
    els.plain.spellcheck = false;
    els.plain.autocomplete = "off";
    els.plain.setAttribute("aria-label", "新 Token 明文");
    els.plain.setAttribute("data-token-plain", "");
    els.reveal.appendChild(els.plain);
    var rActions = el("div", "owner-token-reveal-actions");
    els.copyBtn = el("button", "mm-btn", "复制 Token");
    els.copyBtn.type = "button";
    els.copyBtn.setAttribute("data-token-copy", "");
    els.closeReveal = el("button", "mm-btn mm-btn--ghost", "我已保存，关闭");
    els.closeReveal.type = "button";
    els.closeReveal.setAttribute("data-token-reveal-close", "");
    rActions.appendChild(els.copyBtn);
    rActions.appendChild(els.closeReveal);
    els.reveal.appendChild(rActions);
    root.appendChild(els.reveal);

    // ---------- 列表卡片 ----------
    var listCard = el("section", "owner-card owner-token-card");
    listCard.appendChild(el("h3", "", "已创建的 Token"));
    var filterRow = el("div", "owner-token-filters");
    var fnWrap = el("div", "owner-field owner-token-filter-field");
    var fnLabel = el("label", "", "按名称筛选");
    fnLabel.setAttribute("for", "apiTokenFilterName");
    els.filterName = el("input");
    els.filterName.id = "apiTokenFilterName";
    els.filterName.type = "search";
    els.filterName.placeholder = "输入名称关键字";
    els.filterName.autocomplete = "off";
    els.filterName.setAttribute("data-token-filter-name", "");
    fnWrap.appendChild(fnLabel);
    fnWrap.appendChild(els.filterName);
    filterRow.appendChild(fnWrap);
    var fsWrap = el("div", "owner-field owner-token-filter-field");
    var fsLabel = el("label", "", "按状态筛选");
    fsLabel.setAttribute("for", "apiTokenFilterStatus");
    els.filterStatus = el("select");
    els.filterStatus.id = "apiTokenFilterStatus";
    els.filterStatus.setAttribute("data-token-filter-status", "");
    [["all", "全部"], ["active", "有效"], ["revoked", "已撤销"], ["expired", "已过期"]].forEach(function (item) {
      var o = el("option", "", item[1]);
      o.value = item[0];
      els.filterStatus.appendChild(o);
    });
    fsWrap.appendChild(fsLabel);
    fsWrap.appendChild(els.filterStatus);
    filterRow.appendChild(fsWrap);
    listCard.appendChild(filterRow);
    var listActions = el("div", "owner-token-list-actions");
    els.refreshBtn = el("button", "owner-btn owner-btn--ghost", "刷新列表");
    els.refreshBtn.type = "button";
    els.refreshBtn.setAttribute("data-token-refresh", "");
    els.revokeAllBtn = el("button", "owner-btn owner-btn--danger", "撤销全部 Token");
    els.revokeAllBtn.type = "button";
    els.revokeAllBtn.setAttribute("data-token-revoke-all", "");
    els.revokeAllBtn.disabled = true;
    listActions.appendChild(els.refreshBtn);
    listActions.appendChild(els.revokeAllBtn);
    listCard.appendChild(listActions);
    els.list = el("div", "owner-token-list");
    els.list.setAttribute("data-token-list", "");
    els.list.setAttribute("aria-live", "polite");
    listCard.appendChild(els.list);
    root.appendChild(listCard);

    // 事件
    els.selectAll.addEventListener("click", function () {
      Array.prototype.slice.call(els.scopeBox.querySelectorAll('input[type="checkbox"][data-scope-id]')).forEach(function (c) { if (!c.disabled) c.checked = true; });
      updateScopeSummary();
    });
    els.clearScopes.addEventListener("click", function () {
      Array.prototype.slice.call(els.scopeBox.querySelectorAll('input[type="checkbox"][data-scope-id]')).forEach(function (c) { if (!c.disabled) c.checked = false; });
      updateScopeSummary();
    });
    els.scopeBox.addEventListener("change", updateScopeSummary);
    els.createBtn.addEventListener("click", createToken);
    els.refreshBtn.addEventListener("click", function () { loadTokens(true); });
    els.revokeAllBtn.addEventListener("click", revokeAll);
    els.filterName.addEventListener("input", function () { filterName = String(els.filterName.value || "").trim().toLowerCase(); renderTokens(); });
    els.filterStatus.addEventListener("change", function () { filterStatus = els.filterStatus.value || "all"; renderTokens(); });
    els.copyBtn.addEventListener("click", copyPlain);
    els.closeReveal.addEventListener("click", hideReveal);
    mounted = true;
    return true;
  }

  function renderScopes() {
    if (!els.scopeBox) return;
    els.scopeBox.textContent = "";
    if (!scopes.length) {
      els.scopeBox.appendChild(el("p", "owner-security-empty", "没有可用的权限清单。"));
      updateScopeSummary();
      return;
    }
    // 先按只读/写入分组；未接入后端的 scope 禁选并明确标注，避免误以为能调用。
    var groups = [
      { key: "read", title: "只读权限" },
      { key: "write", title: "写入权限" }
    ];
    groups.forEach(function (g) {
      var list = scopes.filter(function (s) { return s.access === g.key; });
      if (!list.length) return;
      var fs = el("fieldset", "owner-token-scope-group");
      fs.appendChild(el("legend", "", g.title));
      list.forEach(function (s) {
        var row = el("label", "owner-token-scope-row" + (s.available === false ? " is-unavailable" : ""));
        var cb = el("input");
        cb.type = "checkbox";
        cb.value = s.id;
        cb.setAttribute("data-scope-id", s.id);
        cb.setAttribute("data-scope-access", s.access || "");
        if (s.available === false) {
          cb.disabled = true;
          cb.setAttribute("aria-disabled", "true");
        }else if (s.access === "read" && s.defaultSelected !== false){
          cb.checked = true; // 默认只勾选可用只读权限；敏感 scope（defaultSelected:false）与写权限不默认勾选
        }
        row.appendChild(cb);
        var txt = el("span", "owner-token-scope-text");
        txt.appendChild(el("strong", "", s.name));
        txt.appendChild(el("span", "owner-token-scope-desc", s.description || ""));
        if (s.available === false) txt.appendChild(el("span", "owner-token-badge is-muted", "暂未接入后端"));
        else {
          txt.appendChild(el("span", "owner-token-badge", s.access === "write" ? "写入" : "只读"));
          // 敏感业务权限（如全量请求日志含 IP/UA）默认不勾选，单独标注提醒使用者主动确认。
          if (s.defaultSelected === false) txt.appendChild(el("span", "owner-token-badge is-muted", "敏感 · 默认不勾选"));
        }
        row.appendChild(txt);
        fs.appendChild(row);
      });
      els.scopeBox.appendChild(fs);
    });
    updateScopeSummary();
  }

  function tokenStatusLabel(t) {
    if (t.revoked) return { text: "已撤销", cls: "is-revoked", key: "revoked" };
    if (t.expired) return { text: "已过期", cls: "is-expired", key: "expired" };
    return { text: "有效", cls: "is-active", key: "active" };
  }

  function renderTokens() {
    if (!els.list) return;
    els.list.textContent = "";
    var visible = tokens.filter(function (t) {
      var st = tokenStatusLabel(t);
      if (filterStatus !== "all" && st.key !== filterStatus) return false;
      if (filterName && String(t.name || "").toLowerCase().indexOf(filterName) < 0) return false;
      return true;
    });
    if (!tokens.length) {
      els.list.appendChild(el("p", "owner-security-empty", "还没有创建 API Token。"));
    } else if (!visible.length) {
      els.list.appendChild(el("p", "owner-security-empty", "没有符合筛选条件的 Token。"));
    }
    visible.forEach(function (t) {
      var st = tokenStatusLabel(t);
      var row = el("div", "owner-token-row");
      var top = el("div", "owner-token-row-top");
      top.appendChild(el("strong", "", t.name || "未命名 Token"));
      top.appendChild(el("span", "owner-token-badge " + st.cls, st.text));
      row.appendChild(top);
      var scopesText = (t.scopes || []).map(scopeLabel).join("、");
      row.appendChild(el("p", "owner-token-row-scopes", "权限：" + (scopesText || "（无）")));
      var meta = "创建：" + fmt(t.createdAt) + " · 有效期至：" + fmt(t.expiresAt) + " · 最近使用：" + (t.lastUsedAt ? fmt(t.lastUsedAt) : "尚未使用");
      if (t.revoked) meta += " · 撤销于：" + fmt(t.revokedAt);
      row.appendChild(el("p", "owner-security-meta", meta));
      var actions = el("div", "owner-token-row-actions");
      if (!t.revoked) {
        var rev = el("button", "acc-small danger", "撤销");
        rev.type = "button";
        rev.setAttribute("data-token-revoke", t.id);
        rev.setAttribute("aria-label", "撤销 Token " + (t.name || ""));
        rev.addEventListener("click", function () { revokeOne(t); });
        actions.appendChild(rev);
      }
      row.appendChild(actions);
      els.list.appendChild(row);
    });
    setBusy(busy);
  }

  function hideReveal() {
    revealOpen = false;
    if (els.plain) els.plain.value = "";
    if (els.reveal) els.reveal.hidden = true;
    status("");
  }
  function showReveal(secret) {
    if (!els.reveal || !els.plain) return;
    revealOpen = true;
    els.plain.value = secret;
    els.reveal.hidden = false;
    try { els.plain.focus(); els.plain.select(); } catch (e) {}
  }
  async function copyPlain() {
    if (!els.plain || !els.plain.value) return;
    var ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(els.plain.value);
        ok = true;
      }
    } catch (e) { ok = false; }
    if (!ok) {
      try {
        els.plain.focus();
        els.plain.select();
        ok = document.execCommand && document.execCommand("copy");
      } catch (e) { ok = false; }
    }
    status(ok ? "已复制到剪贴板。请尽快保存到安全位置，再关闭本面板。" : "复制失败，请手动全选并复制输入框里的 Token。", ok ? "ok" : "error");
  }

  async function loadScopes() {
    if (!window.MMAdminApi) throw new Error("api client missing");
    var token = await window.MMAdminApi.ownerToken();
    var data = await window.MMAdminApi.request("/api/owner/api-tokens/scopes", { method: "GET", token: token });
    scopes = Array.isArray(data.scopes) ? data.scopes.slice() : [];
    scopesLoaded = true;
    renderScopes();
  }
  async function loadTokens(showStatus) {
    if (!window.MMAdminApi) throw new Error("api client missing");
    if (showStatus) status("正在刷新 Token 列表…");
    var token = await window.MMAdminApi.ownerToken();
    var data = await window.MMAdminApi.request("/api/owner/api-tokens", { method: "GET", token: token });
    tokens = Array.isArray(data.tokens) ? data.tokens.slice() : [];
    renderTokens();
    if (showStatus) status("");
  }

  async function refreshAll() {
    if (busy || !root) return;
    setBusy(true);
    status("正在读取 API Token 信息…");
    try {
      if (!scopesLoaded) await loadScopes();
      await loadTokens(false);
      status("");
    } catch (e) {
      status(errText(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function createToken() {
    if (busy) return;
    var name = String(els.name.value || "").trim();
    var list = selectedScopes();
    if (!name || name.length > 60 || /[\u0000-\u001F\u007F]/.test(name)) { status("请填写 1–60 个字符的单行 Token 名称。", "error"); if (els.name) els.name.focus(); return; }
    if (!list.length) { status("请至少勾选一个权限范围。", "error"); return; }
    var days = Number(els.expiry.value || "30");
    if ([7, 30, 90, 365].indexOf(days) < 0) days = 30;
    setBusy(true);
    status("正在创建 Token…");
    try {
      var token = await window.MMAdminApi.ownerToken();
      var data = await window.MMAdminApi.request("/api/owner/api-tokens", {
        method: "POST",
        token: token,
        body: { name: name, scopes: list, expiresAt: Date.now() + days * 86400000 }
      });
      if (!data || typeof data.token !== "string") throw new Error("missing token");
      els.name.value = "";
      showReveal(data.token);
      status("Token 已创建。明文只显示这一次，请立即复制并保存。", "ok");
      await loadTokens(false);
    } catch (e) {
      status(errText(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function revokeOne(t) {
    if (busy) return;
    var d = getDialog();
    if (!d || typeof d.confirm !== "function") { status("页内弹窗组件尚未加载，请刷新页面后再试。", "error"); return; }
    var ok = await d.confirm("撤销后该 Token 立即失效，使用它的脚本会收到 401，且无法恢复。确定撤销「" + (t.name || "未命名 Token") + "」吗？", { title: "撤销 Token", tone: "danger" });
    if (!ok) return;
    setBusy(true);
    status("正在撤销 Token…");
    try {
      var token = await window.MMAdminApi.ownerToken();
      await window.MMAdminApi.request("/api/owner/api-tokens/" + encodeURIComponent(t.id), { method: "DELETE", token: token });
      status("Token 已撤销。", "ok");
      await loadTokens(false);
    } catch (e) { status(errText(e), "error"); }
    finally { setBusy(false); }
  }

  async function revokeAll() {
    if (busy) return;
    var d = getDialog();
    if (!d || typeof d.confirm !== "function") { status("页内弹窗组件尚未加载，请刷新页面后再试。", "error"); return; }
    var ok = await d.confirm("将撤销全部未撤销的 Token。撤销后所有这些 Token 立即失效，且无法恢复。确定继续吗？", { title: "撤销全部 Token", tone: "danger" });
    if (!ok) return;
    setBusy(true);
    status("正在撤销全部 Token…");
    try {
      var token = await window.MMAdminApi.ownerToken();
      var data = await window.MMAdminApi.request("/api/owner/api-tokens/revoke-all", { method: "POST", token: token, body: {} });
      status("已撤销 " + (Number(data.revoked) || 0) + " 个 Token。", "ok");
      await loadTokens(false);
    } catch (e) { status(errText(e), "error"); }
    finally { setBusy(false); }
  }

  function activate() {
    if (!mounted && !build()) return;
    // 离开后再回来不保留一次性明文（即使之前没点关闭）。
    if (revealOpen) hideReveal();
    refreshAll();
  }

  window.MMOwnerApiTokens = { activate: activate, refresh: refreshAll };
})();
