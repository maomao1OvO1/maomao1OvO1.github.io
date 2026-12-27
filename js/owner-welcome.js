/* ============================================================================
 * 文件：js/owner-welcome.js —— 站长登录欢迎动画的共享触发模块（2026-12-24）
 * 功能：检测到「站长刚刚完成登录」时，调用一次金色「站长，欢迎回来」动画；
 *       刷新/重新打开时已经登录、普通账号、游客都不显示。
 * 被谁用：index.html、owner/index.html（TTS 页 2026-12-26 起对所有人公开、不再登录，因此不再加载本模块）
 * 依赖：window.SITE_OWNER_UID（site-config.js，缺省用同款常量）、Firebase Auth 已初始化
 *       OwnerWelcome.arm() 由各登录入口在“发起登录”前调用；不写后端、不读数据。
 * 主要流程：
 *   1. 登录按钮调用 OwnerWelcome.arm() 记下“用户正在主动登录”
 *   2. 本模块监听 Firebase Auth；变成站长（UID 对上 + 邮箱已验证）且刚 arm 过 → 播放一次
 *   3. 播放后立刻消费标记；同一登录动作的多次回调/令牌刷新不会再播
 * 刷新保护：同页登录用内存标记；未来若改用跳转登录，可在发起时 arm(true) 写一次性
 *           sessionStorage 标记，跳回后仍能衔接一次（标记有 2 分钟有效期并会被消费）。
 * 修改注意：改本文件后同步 js/owner-welcome.js?v=、页面引用和 sw.js 预缓存版本。
 *
 * 【新手补充】
 *   - 这里的“欢迎动画”是纯前端视觉反馈，不代表权限提升；真正能进入站长页面仍由各自页面的登录/权限校验决定。
 *   - 变量：OWNER_UID 是站长账号的 Firebase 用户唯一编号；UID 不是昵称或邮箱，不能只看邮箱前缀。
 *     sessionStorage 是当前标签页会话有效的浏览器存储；localStorage 则会跨会话保留。这里只用 sessionStorage，
 *     让“跳转登录”场景下的一次性标记过期即失效，也不给浏览器留下长期标记。
 *   - 整个脚本用立即执行函数（IIFE）包裹，变量私有，只对外暴露 window.OwnerWelcome.arm。
 *   - 想触发一次请务必在 signIn 前调用 arm；普通页面刷新时不会调用 arm，所以不会重播。
 *   - 欢迎层 class 为 ow-layer / ow-badge / ow-text，淡出时加 ow-leave；动画样式由引用页 CSS 定义。
 * ========================================================================== */
(function () {
  "use strict";

  // 优先取 site-config.js 注入的站长 UID；例如脚本加载顺序变化时可退回内置的同一个公开 UID。
  // UID 本身不是密码，页面源码可见；安全边界仍是 Firebase 登录态与邮箱验证。
  var OWNER_UID = window.SITE_OWNER_UID || "33IOWRVpxVVJ7G8j5YI3DWdUjUE2";
  // 跨页登录时用的 sessionStorage 键：存的是调用 arm(true) 的时间戳（毫秒），而不是“已是站长”的长期凭证。
  var ARMED_KEY = "mm_owner_welcome_armed_at";
  // 一次性标记只认 2 分钟内的登录，防止隔很久的路由/刷新被误当成“刚刚主动登录”。
  // 两分钟是体验窗口，不是认证有效期；过期标记在 takeArmed 中会被顺手删除。
  var ARMED_TTL_MS = 2 * 60 * 1000;
  var memoryArmedAt = 0;        // 同页登录：只在内存里记一次
  // started 防止重复注册 Firebase 认证监听；retries 限制 Firebase 还没就绪时的等待次数（最多 40 次）。
  var started = false;
  var retries = 0;

  // 供登录入口调用：在真正发起 signIn 之前调用，表示“这次是用户主动登录”
  // 参数 useSessionStorage：false/省略 = 仅同一页面内有效；true = 另外写 sessionStorage，供整页跳转登录回来后续上。
  // 返回值：无。副作用是更新内存时间戳，必要时写 sessionStorage（被隐私模式禁用时吞掉写入异常）。
  function arm(useSessionStorage) {
    var now = Date.now();
    memoryArmedAt = now;
    if (useSessionStorage) {
      try { sessionStorage.setItem(ARMED_KEY, String(now)); } catch (e) {}
    }
  }

  // 读取并立刻消费“正在登录”标记（内存或 sessionStorage），过期/不存在返回 false
  // 返回值：Boolean，只有最近一次标记在 TTL 内才为 true。
  // 副作用：无论是否过期都会清零内存标记并移除 sessionStorage 键，保证一次主动登录最多播放一次。
  function takeArmed() {
    var now = Date.now(), at = 0;
    // 先取内存标记并立即归零；再与跨页存储中更大的时间戳比较，谁更新用谁。
    if (memoryArmedAt) { at = memoryArmedAt; memoryArmedAt = 0; }
    try {
      // Number 转换失败得到 NaN，后续比较为 false；无论合法与否都要 removeItem 清掉，避免残留。
      var stored = Number(sessionStorage.getItem(ARMED_KEY) || 0);
      if (stored > at) at = stored;
      sessionStorage.removeItem(ARMED_KEY);
    } catch (e) {}
    return !!at && now - at <= ARMED_TTL_MS;
  }

  // 优先复用 site-config.js 暴露的全站统一站长判定 window.MMOwner.isOwner（同为纯函数：UID 精确匹配 + 邮箱已验证，不认昵称/邮箱）；
  // 这样欢迎动画与登录、后台入口等脚本口径一致；只有该全局不存在时，才退回下面本文件内置的同一套判断。
  function isOwner(user) {
    // 参数 user：Firebase Auth 回调给的用户对象或 null；返回 true 仅当 uid 精确匹配且邮箱验证通过。
    // 不读昵称、不读邮箱前缀：它们可能重复或伪造，昵称碰撞/改邮箱不能拐走站长欢迎动画。
    // 必须只按 UID + 邮箱验证判断，不用昵称/邮箱前缀，避免普通账号误触发
    if (window.MMOwner && typeof window.MMOwner.isOwner === "function") return window.MMOwner.isOwner(user);
    return !!(user && user.uid === OWNER_UID && user.emailVerified === true);
  }

  function showWelcome() {
    // 参数、返回值：无。副作用：向 document.body 添加欢迎层，在定时器里加离开 class 并移除节点。
    // 依赖 body 已存在（boot 等 DOMContentLoaded 后才调用），也依赖页面 CSS 提供 ow-* 类样式。
    // 同一时间只保留一个欢迎层；重复回调直接返回
    if (document.getElementById("ownerWelcome")) return;

    // 用 DOM API 而非 innerHTML 拼静态文字，并加无障碍语义：屏幕阅读器会把这段状态文字礼貌播报一次。
    // role="status" 隐含 aria-live="polite"；aria-atomic 让整句一起读，不因节点更新只读半句。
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
    // prefers-reduced-motion 是用户系统/浏览器“减少动态效果”的偏好。命中时不等待进场动画（0ms），
    // 淡出也缩短，但保留短暂可见时间和文字提示，不是完全禁用欢迎信息。

    document.body.appendChild(layer);

    // 开始淡出（加 class，由 CSS 做淡出/上浮；JS 只负责移除节点）
    // 延迟 = 入场时间 + 停留时间；到点只加 class，真正的透明度/位移动画交给页面 CSS 的 .ow-leave。
    window.setTimeout(function () {
      if (layer.parentNode) layer.classList.add("ow-leave");
    }, enterMs + holdMs);

    // 完全消失后清理 DOM 与引用，不在页面里留下节点
    // 多留 40ms 余量等 CSS 过渡收尾；若节点已被其他代码移除，则跳过，不抛“找不到父节点”错误。
    window.setTimeout(function () {
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }, enterMs + holdMs + exitMs + 40);
  }

  function boot() {
    // 参数、返回值：无。作用：等 Firebase Auth 就绪后注册一次认证状态监听，不是页面权限入口。
    // 副作用：最多安排 40 个 100ms 的延时重试；成功注册后设置 started=true，并可能触发欢迎层。
    if (started) return;
    // Firebase 的脚本可能还在加载：没有 firebase、auth、app 就不抢先 initializeApp（那样会与登录页抢初始化）。
    // 每 100ms 再试，最多 40 次 ≈ 4 秒；超过后就安静放弃，欢迎动画缺席不影响页面其他功能。
    try {
      // 等登录层先初始化 Firebase；本模块绝不重复 initializeApp
      if (!window.firebase || !firebase.auth || !firebase.apps || !firebase.apps.length) {
        if (retries++ < 40) window.setTimeout(boot, 100);
        return;
      }
      started = true;
      // onAuthStateChanged 不只在点击登录时触发，刷新恢复会话、续期令牌等也可能回调，所以必须靠 takeArmed 只播一次。
      // 该回调参数 user 可能是 null；先确认是已验证的站长才消费标记，避免普通账号登录顺手用掉标记。
      firebase.auth().onAuthStateChanged(function (user) {
        if (isOwner(user) && takeArmed()) showWelcome();
      });
    } catch (e) {
      // catch 会尝试再安排重试并受最多 40 次限制，失败时不弹窗打扰。但 started 在注册监听的 try 内已先置 true；
      // 若异常发生在 firebase.auth()/onAuthStateChanged 调用阶段，下一次 boot 会被开头 if(started) 直接挡回，
      // 实际上不会继续重试（这是原逻辑的边界，只标注不修改）；未执行到 started=true 之前的失败才真正会重试。
      if (retries++ < 40) window.setTimeout(boot, 100);
    }
  }

  window.OwnerWelcome = { arm: arm };
  // 对外只暴露 arm，不暴露 showWelcome / isOwner，避免其他脚本随意播动画或绕过判定。
  // readyState 为 loading 时注册 DOMContentLoaded 回调 boot（事件对象不使用、无返回值）；defer 执行时通常已是
  // interactive（DOM 已解析完、DOMContentLoaded 还没触发），所以 readyState !== "loading" 走立即 boot，两条路都能初始化。

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
