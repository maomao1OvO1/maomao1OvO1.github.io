/* ============================================================================
   文件：js/online-login.js —— 首页（index.html）的“账号登录联机”回跳处理
   ----------------------------------------------------------------------------
   由 index.html 在 login.js 之后加一行 <script src="/js/online-login.js?v=1" defer>。
   只有在 URL 带 onlineLogin=1 时才动作；没有该参数时本文件什么都不做。

   流程（2026-12-29 联机双入口）：
     1. 取 return 参数，严格校验：必须是同源站内路径（以 / 开头、非 //、无反斜杠、
        无控制字符），外站 / 协议相对 / 反斜杠路径一律拒绝并回退到 "/"。
     2. 若 Firebase 已初始化且 currentUser 是非匿名真实账号 → 直接 location.replace 回
        return（追加 onlineAccount=1）。
     3. 否则等待 window.openLoginDialog（login.js）可用（最多 30 秒，可用
        window.MM_ONLINE_LOGIN_WAIT_MS 覆盖），打开 openLoginDialog("choose", {onSuccess})。
        登录成功后再次确认 user 非匿名，才带 onlineAccount=1 跳回 return。
     4. 用户关闭/取消/失败/超时/匿名/等待 login.js 超时：在 index 顶部显示提示条
        “账号登录未完成，可返回联机选择页”+ 返回按钮（链接到 return，不带 onlineAccount），
        不自动跳转、不阻塞页面。
   不打印 token/email；不读取 localStorage 里的 authUser 当登录凭据；匿名账号绝不当作账号。
   ========================================================================== */
(function () {
  "use strict";

  if (typeof window === "undefined" || typeof document === "undefined") return;

  var params = null;
  try { params = new URLSearchParams(window.location.search); } catch (e) { params = null; }
  if (!params || params.get("onlineLogin") !== "1") return;
  if (window.__MMOnlineLoginHandled) return;
  window.__MMOnlineLoginHandled = true;

  var WAIT_MS = 30000;
  var OVERALL_MS = 300000;
  var n;
  n = Number(window.MM_ONLINE_LOGIN_WAIT_MS);
  if (n > 0) WAIT_MS = n;
  n = Number(window.MM_ONLINE_LOGIN_TIMEOUT_MS);
  if (n > 0) OVERALL_MS = n;

  /* ---------- return 参数校验：只允许同源站内路径 ---------- */
  function sanitizeReturn(raw) {
    if (raw == null || raw === "") return "/";
    var s = String(raw);
    if (s.length > 2000) return "/";
    if (s.charAt(0) !== "/") return "/";
    if (s.charAt(1) === "/") return "/";
    if (s.indexOf("\\") !== -1) return "/";
    if (/[\u0000-\u001F\u007F]/.test(s)) return "/";
    if (s !== s.trim()) return "/";
    try {
      var u = new URL(s, window.location.origin);
      if (u.origin !== window.location.origin) return "/";
      if (u.pathname.charAt(0) !== "/" || u.pathname.charAt(1) === "/") return "/";
      if (u.pathname.indexOf("\\") !== -1) return "/";
      return u.pathname + u.search + u.hash;
    } catch (e) {
      return "/";
    }
  }
  // 去掉与账号联机回跳相关的参数（保留其余查询与 hash）
  function stripParams(path) {
    var hash = "";
    var hi = path.indexOf("#");
    var base = path;
    if (hi >= 0) { hash = path.slice(hi); base = path.slice(0, hi); }
    var qi = base.indexOf("?");
    var p = qi >= 0 ? base.slice(0, qi) : base;
    var query = qi >= 0 ? base.slice(qi + 1) : "";
    var parts = query ? query.split("&") : [];
    var kept = [];
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (!part) continue;
      var key = part.split("=")[0];
      if (key === "onlineAccount" || key === "onlineLogin") continue;
      kept.push(part);
    }
    return p + (kept.length ? "?" + kept.join("&") : "") + hash;
  }
  function withAccountFlag(path) {
    var clean = stripParams(path);
    var hash = "";
    var hi = clean.indexOf("#");
    var base = clean;
    if (hi >= 0) { hash = clean.slice(hi); base = clean.slice(0, hi); }
    return base + (base.indexOf("?") >= 0 ? "&" : "?") + "onlineAccount=1" + hash;
  }

  var returnPath = sanitizeReturn(params.get("return"));   // 已校验的站内路径
  var returnNoAccount = stripParams(returnPath);
  var returnWithAccount = withAccountFlag(returnPath);

  var finished = false;
  var bannerShown = false;
  var dialogPosted = false;
  var dialogSeen = false;
  var monitorTimer = null;
  var waitTimer = null;
  var overallTimer = null;
  var settleDeadline = 0;
  var startedAt = Date.now();

  function cleanup() {
    if (waitTimer) { clearInterval(waitTimer); waitTimer = null; }
    if (monitorTimer) { clearInterval(monitorTimer); monitorTimer = null; }
    if (overallTimer) { clearTimeout(overallTimer); overallTimer = null; }
  }

  /* ---------- 读取 Firebase 真实账号（只读；不初始化、不发请求、不打印） ---------- */
  function getAuthSafe() {
    try {
      var fb = window.firebase;
      if (!fb || typeof fb.auth !== "function") return null;
      if (fb.apps && fb.apps.length === 0) return null;   // 尚未 initializeApp
      return fb.auth();
    } catch (e) { return null; }
  }
  function getCurrentUser() {
    var a = getAuthSafe();
    return a && a.currentUser ? a.currentUser : null;
  }
  function isRealUser(u) {
    return !!(u && !u.isAnonymous);
  }
  // 登录成功回调用：短轮询等 Firebase currentUser 落定
  function verifyRealUser(ms, cb) {
    var deadline = Date.now() + (ms > 0 ? ms : 0);
    (function check() {
      if (finished) return;
      var u = getCurrentUser();
      if (isRealUser(u)) { cb(u, false); return; }
      if (Date.now() >= deadline) {
        var now = getCurrentUser();
        cb(now && now.isAnonymous ? now : null, !!(now && now.isAnonymous));
        return;
      }
      setTimeout(check, 100);
    })();
  }

  var ANON_MSG = "当前是匿名/游客登录，不能用于账号联机；请使用站内真实账号登录";

  function redirectToGame() {
    if (finished) return;
    finished = true;
    cleanup();
    try {
      window.location.replace(returnWithAccount);
    } catch (e) {
      window.location.href = returnWithAccount;
    }
  }

  /* ---------- 提示条 ---------- */
  var BANNER_STYLE_ID = "mm-online-login-banner-style";
  function ensureBannerStyle() {
    if (document.getElementById(BANNER_STYLE_ID)) return;
    var css =
      ".mm-ol-banner{position:fixed;left:0;right:0;top:0;z-index:10090;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;" +
      "padding:calc(10px + env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) 10px max(12px,env(safe-area-inset-left));" +
      "background:radial-gradient(circle at 12% 0%,rgba(224,127,184,.32),transparent 40%)," +
      "linear-gradient(165deg,#3a2a63,#241a3c);color:#fdf9ff;border-bottom:1px solid rgba(255,255,255,.16);" +
      "box-shadow:0 12px 30px rgba(20,10,40,.32);font-family:-apple-system,BlinkMacSystemFont,\"Segoe UI\",\"PingFang SC\",\"Hiragino Sans GB\",\"Microsoft YaHei\",\"Noto Sans SC\",sans-serif;" +
      "font-size:14px;line-height:1.5;-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);box-sizing:border-box}" +
      ".mm-ol-banner *{box-sizing:border-box}" +
      ".mm-ol-banner-text{flex:1 1 220px;min-width:0;font-weight:800;overflow-wrap:anywhere}" +
      ".mm-ol-banner-detail{display:block;margin-top:2px;font-size:12px;font-weight:500;line-height:1.5;opacity:.86;overflow-wrap:anywhere}" +
      ".mm-ol-banner-btn{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 14px;border-radius:13px;" +
      "border:1px solid rgba(255,255,255,.28);background:linear-gradient(170deg,#9d7ceb,#6c49bf);color:#fff;text-decoration:none;" +
      "font-family:inherit;font-size:13px;font-weight:800;line-height:1.2;box-shadow:inset 0 2px 0 rgba(255,255,255,.28),inset 0 -2px 0 rgba(0,0,0,.16);white-space:nowrap}" +
      ".mm-ol-banner-btn:active{transform:translateY(1px)}" +
      ".mm-ol-banner-close{flex:0 0 auto;width:38px;height:38px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;font-family:inherit;font-size:18px;line-height:1;cursor:pointer}" +
      ".mm-ol-banner-btn:focus-visible,.mm-ol-banner-close:focus-visible{outline:3px solid #ffd479;outline-offset:2px}";
    var style = document.createElement("style");
    style.id = BANNER_STYLE_ID;
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }
  function showBanner(detail) {
    ensureBannerStyle();
    var bar = document.getElementById("mm-online-login-banner");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "mm-online-login-banner";
      bar.className = "mm-ol-banner";
      bar.setAttribute("role", "alert");
      bar.setAttribute("aria-live", "assertive");
      var txt = document.createElement("div");
      txt.className = "mm-ol-banner-text";
      txt.appendChild(document.createTextNode("账号登录未完成，可返回联机选择页"));
      var det = document.createElement("span");
      det.className = "mm-ol-banner-detail";
      det.setAttribute("data-mm-banner-detail", "1");
      det.textContent = detail || "";
      txt.appendChild(det);
      bar.appendChild(txt);
      var link = document.createElement("a");
      link.className = "mm-ol-banner-btn";
      link.setAttribute("data-mm-banner-return", "1");
      link.href = returnNoAccount;
      link.textContent = "返回联机选择页";
      bar.appendChild(link);
      var close = document.createElement("button");
      close.type = "button";
      close.className = "mm-ol-banner-close";
      close.setAttribute("aria-label", "关闭提示");
      close.textContent = "×";
      close.addEventListener("click", function () {
        if (bar.parentNode) bar.parentNode.removeChild(bar);
        bannerShown = false;
      });
      bar.appendChild(close);
      var host = document.body || document.documentElement;
      host.appendChild(bar);
    } else {
      var d = bar.querySelector("[data-mm-banner-detail]");
      if (d) d.textContent = detail || "";
      var l = bar.querySelector("[data-mm-banner-return]");
      if (l) l.href = returnNoAccount;
    }
    bannerShown = true;
  }
  function fail(detail, terminal) {
    if (finished) return;
    if (terminal !== false) finished = true;
    if (terminal !== false) cleanup();
    showBanner(detail || "");
  }

  /* ---------- 打开登录弹窗并监测关闭/成功 ---------- */
  function openDialog() {
    try {
      window.openLoginDialog("choose", { onSuccess: onLoginSuccess });
      dialogPosted = true;
      dialogSeen = false;
      // 等 DOM 状态刷新后确认弹窗确实显示过
      setTimeout(function () { pollDialog(); }, 30);
      monitorTimer = setInterval(pollDialog, 200);
    } catch (e) {
      fail("无法打开登录弹框，请刷新页面后重试");
    }
  }
  function pollDialog() {
    if (finished) return;
    var gate = document.getElementById("loginGate");
    if (gate) {
      var visible = gate.style.display === "flex" || gate.style.display === "block" ||
        (gate.offsetWidth > 0 && gate.offsetHeight > 0 && getComputedStyle(gate).display !== "none");
      if (visible) {
        dialogSeen = true;
        return;
      }
      if (dialogSeen) {
        // 弹窗从可见变隐藏：可能登录成功，也可能取消/关闭
        if (monitorTimer) { clearInterval(monitorTimer); monitorTimer = null; }
        verifyRealUser(700, function (u, anon) {
          if (finished) return;
          if (isRealUser(u)) { redirectToGame(); return; }
          if (anon) { fail(ANON_MSG); return; }
          fail("已关闭登录弹框或登录未完成");
        });
      }
    } else if (getCurrentUser()) {
      // 没有 loginGate 的页面（理论上是 index 以外）不猜关闭；由超时/回调兜底
    }
  }
  function onLoginSuccess() {
    if (finished) return;
    verifyRealUser(1500, function (u, anon) {
      if (finished) return;
      if (isRealUser(u)) { redirectToGame(); return; }
      if (anon) { fail(ANON_MSG); return; }
      fail("没有检测到已登录的站内账号，请重新登录");
    });
  }

  /* ---------- 启动 ---------- */
  function boot() {
    // 1) 已经初始化且是真实账号：直接回跳
    if (isRealUser(getCurrentUser())) { redirectToGame(); return; }

    // 2) 等待 openLoginDialog 可用；若 Firebase 已加载但还没 initializeApp，给它短暂恢复窗口
    waitTimer = setInterval(function () {
      if (finished) return;
      if (isRealUser(getCurrentUser())) { redirectToGame(); return; }
      var now = Date.now();
      var dialogReady = typeof window.openLoginDialog === "function";
      if (!dialogReady) {
        if (now - startedAt >= WAIT_MS) {
          fail("登录组件加载超时（超过 " + Math.max(1, Math.round(WAIT_MS / 1000)) + " 秒），请返回后重试或改用免登录联机");
        }
        return;
      }
      if (dialogPosted) return;
      // login.js 若是稍后才 initFirebase，先等它初始化，避免已登录用户看到登录框闪一下
      var fb = window.firebase;
      if (fb && typeof fb.auth === "function" && fb.apps && fb.apps.length === 0) {
        if (!settleDeadline) settleDeadline = now + Math.min(1600, WAIT_MS);
        if (now < settleDeadline) return;
      }
      clearInterval(waitTimer);
      waitTimer = null;
      if (isRealUser(getCurrentUser())) { redirectToGame(); return; }
      openDialog();
      if (OVERALL_MS > 0) {
        overallTimer = setTimeout(function () {
          if (finished) return;
          if (isRealUser(getCurrentUser())) { redirectToGame(); return; }
          // 超时只提示，不停止监听：用户之后仍可完成登录并回跳
          fail("登录等待超时，可返回联机选择页后重试", false);
        }, OVERALL_MS);
      }
    }, 150);

    // 3) 启动时如果已经超过等待时间（极端情况）也检查一次
    if (Date.now() - startedAt >= WAIT_MS) {
      // 由上面的 interval 很快判超时
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
