/* ============================================================================
 * 文件：js/owner-welcome.js —— 站长登录欢迎动画的共享触发模块（2026-12-24）
 * 功能：检测到「站长刚刚完成登录」时，调用一次金色「站长，欢迎回来」动画；
 *       刷新/重新打开时已经登录、普通账号、游客都不显示。
 * 被谁用：index.html、owner/index.html、tts-web/index.html（目前所有 Firebase 登录入口）
 * 依赖：window.SITE_OWNER_UID（site-config.js，缺省用同款常量）、Firebase Auth 已初始化
 *       OwnerWelcome.arm() 由各登录入口在“发起登录”前调用；不写后端、不读数据。
 * 主要流程：
 *   1. 登录按钮调用 OwnerWelcome.arm() 记下“用户正在主动登录”
 *   2. 本模块监听 Firebase Auth；变成站长（UID 对上 + 邮箱已验证）且刚 arm 过 → 播放一次
 *   3. 播放后立刻消费标记；同一登录动作的多次回调/令牌刷新不会再播
 * 刷新保护：同页登录用内存标记；未来若改用跳转登录，可在发起时 arm(true) 写一次性
 *           sessionStorage 标记，跳回后仍能衔接一次（标记有 2 分钟有效期并会被消费）。
 * 修改注意：改本文件后同步 js/owner-welcome.js?v=、页面引用和 sw.js 预缓存版本。
 * ========================================================================== */
(function () {
  "use strict";

  var OWNER_UID = window.SITE_OWNER_UID || "33IOWRVpxVVJ7G8j5YI3DWdUjUE2";
  var ARMED_KEY = "mm_owner_welcome_armed_at";
  var ARMED_TTL_MS = 2 * 60 * 1000;
  var memoryArmedAt = 0;        // 同页登录：只在内存里记一次
  var started = false;
  var retries = 0;

  // 供登录入口调用：在真正发起 signIn 之前调用，表示“这次是用户主动登录”
  function arm(useSessionStorage) {
    var now = Date.now();
    memoryArmedAt = now;
    if (useSessionStorage) {
      try { sessionStorage.setItem(ARMED_KEY, String(now)); } catch (e) {}
    }
  }

  // 读取并立刻消费“正在登录”标记（内存或 sessionStorage），过期/不存在返回 false
  function takeArmed() {
    var now = Date.now(), at = 0;
    if (memoryArmedAt) { at = memoryArmedAt; memoryArmedAt = 0; }
    try {
      var stored = Number(sessionStorage.getItem(ARMED_KEY) || 0);
      if (stored > at) at = stored;
      sessionStorage.removeItem(ARMED_KEY);
    } catch (e) {}
    return !!at && now - at <= ARMED_TTL_MS;
  }

  function isOwner(user) {
    // 必须只按 UID + 邮箱验证判断，不用昵称/邮箱前缀，避免普通账号误触发
    return !!(user && user.uid === OWNER_UID && user.emailVerified === true);
  }

  function showWelcome() {
    // 同一时间只保留一个欢迎层；重复回调直接返回
    if (document.getElementById("ownerWelcome")) return;

    var layer = document.createElement("div");
    layer.className = "ow-layer";
    layer.id = "ownerWelcome";
    layer.setAttribute("role", "status");
    layer.setAttribute("aria-live", "polite");
    layer.setAttribute("aria-atomic", "true");

    var badge = document.createElement("div");
    badge.className = "ow-badge";
    var text = document.createElement("span");
    text.className = "ow-text";
    text.textContent = "站长，欢迎回来";
    badge.appendChild(text);
    layer.appendChild(badge);

    var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var enterMs = reduce ? 0 : 650;     // 等入场动画完全结束再开始计时 3 秒
    var holdMs = 3000;                  // 完整显示约 3 秒
    var exitMs = reduce ? 350 : 400;    // 淡出时间

    document.body.appendChild(layer);

    // 开始淡出（加 class，由 CSS 做淡出/上浮；JS 只负责移除节点）
    window.setTimeout(function () {
      if (layer.parentNode) layer.classList.add("ow-leave");
    }, enterMs + holdMs);

    // 完全消失后清理 DOM 与引用，不在页面里留下节点
    window.setTimeout(function () {
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }, enterMs + holdMs + exitMs + 40);
  }

  function boot() {
    if (started) return;
    try {
      // 等登录层先初始化 Firebase；本模块绝不重复 initializeApp
      if (!window.firebase || !firebase.auth || !firebase.apps || !firebase.apps.length) {
        if (retries++ < 40) window.setTimeout(boot, 100);
        return;
      }
      started = true;
      firebase.auth().onAuthStateChanged(function (user) {
        if (isOwner(user) && takeArmed()) showWelcome();
      });
    } catch (e) {
      if (retries++ < 40) window.setTimeout(boot, 100);
    }
  }

  window.OwnerWelcome = { arm: arm };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
