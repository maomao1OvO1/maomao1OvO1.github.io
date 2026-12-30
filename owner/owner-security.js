/* ============================================================================
 * 文件：owner/owner-security.js —— 站长中心「安全设置」组件（2026-12-31 新增）
 * 功能：站长通行密钥注册/列表/删除（删除前重新系统验证）、移除站长邮箱密码 provider（需至少两个
 *       通行密钥，或一个通行密钥 + Google/GitHub 备用；移除前再验证，成功后旧会话被服务端撤销）。
 * 安全：只通过当前站长浏览器 Firebase ID Token 调 /api/owner/passkeys*；不保存任何令牌/挑战/公钥；
 *       所有动态文本用 textContent；确认/输入/提示全部走 MMDialog/页内状态，不使用原生 alert/confirm/prompt。
 * ========================================================================== */
(function () {
  "use strict";

  var root = null;
  var busy = false;
  var lastState = null;
  var els = {};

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
  function dialog() { return window.MMDialog || null; }
  function setStatus(text, tone) {
    if (!els.status) return;
    els.status.textContent = text || "";
    els.status.className = "owner-security-status" + (tone === "error" ? " is-error" : tone === "ok" ? " is-ok" : "");
    els.status.hidden = !text;
  }
  function setBusy(v) {
    busy = !!v;
    if (els.refresh) els.refresh.disabled = busy;
    if (els.register) els.register.disabled = busy;
    if (els.removePw) els.removePw.disabled = busy || !(lastState && lastState.canRemovePassword);
  }

  function build() {
    root = document.querySelector("[data-owner-security]");
    if (!root) return false;
    root.textContent = "";
    root.className = "owner-security";
    var head = el("div", "owner-panel-head");
    head.appendChild(el("h2", "", "安全设置"));
    head.appendChild(el("p", "owner-note", "站长邮箱入口使用通行密钥（WebAuthn）验证；Google/GitHub 登录不会触发通行密钥，普通账号仍使用邮箱密码登录。"));
    root.appendChild(head);

    els.status = el("p", "owner-security-status");
    els.status.setAttribute("role", "status");
    els.status.setAttribute("aria-live", "polite");
    els.status.hidden = true;
    root.appendChild(els.status);

    // 通行密钥卡片
    var pkCard = el("section", "owner-card owner-security-card");
    pkCard.appendChild(el("h3", "", "站长通行密钥"));
    var pkNote = el("p", "owner-note", "系统验证可能是指纹、面容或设备 PIN（Windows Hello、手机锁屏、Touch ID 等），取决于设备与浏览器，不承诺一定是指纹/面容。建议注册至少两个不同设备的通行密钥，或保留 Google/GitHub 作为备用。");
    pkCard.appendChild(pkNote);
    var pkActions = el("div", "owner-security-actions");
    els.register = el("button", "mm-btn", "注册新通行密钥");
    els.register.type = "button";
    els.register.addEventListener("click", registerPasskey);
    els.refresh = el("button", "mm-btn mm-btn--ghost", "刷新");
    els.refresh.type = "button";
    els.refresh.addEventListener("click", function () { refresh(); });
    pkActions.appendChild(els.register);
    pkActions.appendChild(els.refresh);
    pkCard.appendChild(pkActions);
    var pkHint = el("p", "owner-security-hint", "删除通行密钥前会再要求一次系统验证；当前账号的唯一登录方式会被保护，避免把站长锁在门外。");
    pkCard.appendChild(pkHint);
    els.passkeyList = el("div", "owner-security-list");
    els.passkeyList.setAttribute("aria-live", "polite");
    pkCard.appendChild(els.passkeyList);
    root.appendChild(pkCard);

    // 邮箱密码卡片
    var pwCard = el("section", "owner-card owner-security-card");
    pwCard.appendChild(el("h3", "", "站长邮箱密码登录"));
    els.pwSummary = el("p", "owner-note", "");
    pwCard.appendChild(els.pwSummary);
    els.pwBackup = el("p", "owner-note", "");
    pwCard.appendChild(els.pwBackup);
    els.pwHint = el("p", "owner-security-hint", "");
    pwCard.appendChild(els.pwHint);
    els.removePw = el("button", "mm-btn mm-btn--ghost owner-danger-btn", "移除站长邮箱密码登录");
    els.removePw.type = "button";
    els.removePw.addEventListener("click", removePassword);
    pwCard.appendChild(els.removePw);
    root.appendChild(pwCard);
    return true;
  }

  function transportLabel(t) {
    var map = { internal: "本机平台验证器", hybrid: "手机/跨设备", usb: "USB 安全密钥", nfc: "NFC", ble: "蓝牙", "smart-card": "智能卡", cable: "数据线" };
    return map[t] || t;
  }

  function renderPasskeys(list) {
    if (!els.passkeyList) return;
    els.passkeyList.textContent = "";
    if (!list.length) {
      els.passkeyList.appendChild(el("p", "owner-security-empty", "还没有注册通行密钥。注册后，站长邮箱入口会改为“邮箱 + 系统验证”，不再输入密码（过渡阶段旧密码仍可用，直到你在下方显式移除）。"));
      return;
    }
    list.forEach(function (p) {
      var row = el("div", "owner-security-row");
      var main = el("div", "owner-security-row-main");
      main.appendChild(el("strong", "", p.name || "通行密钥"));
      var meta = "注册于 " + fmt(p.createdAt) + " · 最近使用：" + (p.lastUsedAt ? fmt(p.lastUsedAt) : "尚未使用");
      main.appendChild(el("span", "owner-security-meta", meta));
      if (Array.isArray(p.transports) && p.transports.length) {
        main.appendChild(el("span", "owner-security-meta", "验证方式：" + p.transports.map(transportLabel).join("、")));
      }
      var del = el("button", "acc-small danger", "删除");
      del.type = "button";
      del.setAttribute("aria-label", "删除通行密钥 " + (p.name || ""));
      del.addEventListener("click", function () { deletePasskey(p); });
      row.appendChild(main);
      row.appendChild(del);
      els.passkeyList.appendChild(row);
    });
  }

  function renderState(st) {
    lastState = st || {};
    renderPasskeys(Array.isArray(lastState.passkeys) ? lastState.passkeys : []);
    var pwd = lastState.passwordEnabled === true;
    var backups = Array.isArray(lastState.backupProviders) ? lastState.backupProviders : [];
    var backupText = backups.length ? backups.map(function (p) { return p === "google.com" ? "Google" : p === "github.com" ? "GitHub" : p; }).join("、") : "无";
    els.pwSummary.textContent = pwd
      ? "当前状态：站长邮箱密码登录仍然开启（供过渡阶段使用）。"
      : "当前状态：站长邮箱密码登录已移除，只能通过通行密钥或已绑定的 Google/GitHub 登录。";
    els.pwBackup.textContent = "备用登录方式：" + backupText + "。已注册通行密钥：" + (lastState.passkeys || []).length + " 个。";
    els.pwHint.textContent = lastState.removalHint || "";
    els.removePw.hidden = !pwd;
    setBusy(false);
  }

  async function refresh() {
    if (busy || !root) return;
    if (!window.MMPasskey) { setStatus("通行密钥组件尚未加载，请刷新页面后再试。", "error"); return; }
    setBusy(true);
    setStatus("正在读取安全设置…");
    try {
      var st = await window.MMPasskey.getSecurityState();
      setStatus("");
      renderState(st);
    } catch (e) {
      setStatus(errText(e), "error");
      setBusy(false);
    }
  }

  async function registerPasskey() {
    if (busy) return;
    var d = dialog();
    if (!d || typeof d.prompt !== "function") { setStatus("页内弹窗组件尚未加载，请刷新页面后再试。", "error"); return; }
    var name = await d.prompt("给这台设备起个名字（最多 60 个字符），用于在通行密钥列表中辨认。", { title: "注册通行密钥", defaultValue: "我的设备", placeholder: "我的设备" });
    if (name === null) return;
    name = String(name).trim();
    if (!name || name.length > 60) { setStatus("设备名称需为 1–60 个字符。", "error"); return; }
    setBusy(true);
    setStatus("请按系统提示完成验证（指纹/面容或设备 PIN）…");
    try {
      await window.MMPasskey.register(name);
      setStatus("通行密钥已注册。下次在邮箱入口使用站长邮箱登录时，会改为系统验证。", "ok");
      var st = await window.MMPasskey.getSecurityState();
      renderState(st);
    } catch (e) {
      setStatus(errText(e), "error");
      setBusy(false);
    }
  }

  async function deletePasskey(p) {
    if (busy) return;
    var d = dialog();
    if (!d || typeof d.confirm !== "function") { setStatus("页内弹窗组件尚未加载，请刷新页面后再试。", "error"); return; }
    var ok = await d.confirm("确定删除通行密钥「" + (p.name || "通行密钥") + "」吗？删除前需要再完成一次系统验证，取消验证则不会删除。", { title: "删除通行密钥", tone: "danger" });
    if (!ok) return;
    setBusy(true);
    setStatus("请按系统提示再验证一次…");
    try {
      await window.MMPasskey.deletePasskey(p.id);
      setStatus("已删除通行密钥。", "ok");
      var st = await window.MMPasskey.getSecurityState();
      renderState(st);
    } catch (e) {
      setStatus(errText(e), "error");
      setBusy(false);
    }
  }

  async function removePassword() {
    if (busy || !lastState || !lastState.passwordEnabled) return;
    if (!lastState.canRemovePassword) {
      setStatus(lastState.removalHint || "当前还不满足移除条件。", "error");
      return;
    }
    var d = dialog();
    if (!d || typeof d.confirm !== "function" || typeof d.alert !== "function") { setStatus("页内弹窗组件尚未加载，请刷新页面后再试。", "error"); return; }
    var ok = await d.confirm("移除后，站长邮箱入口只接受通行密钥（或已绑定的 Google/GitHub）；旧邮箱密码登录不再可用，旧会话会被服务端强制失效，你需要重新用通行密钥登录。请确认已能通过通行密钥登录。", { title: "移除邮箱密码登录", tone: "danger" });
    if (!ok) return;
    setBusy(true);
    setStatus("请按系统提示完成验证…");
    try {
      await window.MMPasskey.removePassword();
      setStatus("邮箱密码登录已移除，旧会话已失效。", "ok");
      await d.alert("站长邮箱密码登录已移除。请使用通行密钥重新登录。", { title: "已移除" });
      if (window.firebase && firebase.auth) { try { await firebase.auth().signOut(); } catch (e) {} }
    } catch (e) {
      setStatus(errText(e), "error");
      setBusy(false);
    }
  }

  function activate() {
    if (!root && !build()) return;
    refresh();
  }

  window.MMOwnerSecurity = { activate: activate, refresh: refresh };
})();
