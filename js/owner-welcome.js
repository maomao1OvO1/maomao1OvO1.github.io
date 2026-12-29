/* ============================================================================
 * 文件：js/owner-welcome.js —— 站长登录欢迎动画的共享触发模块（2026-12-24，2026-12-29 视觉重做）
 * 功能：检测到「站长刚刚完成主动登录」时，调用一次「星屑软陶 + 毛玻璃卡片」版
 *       「站长，欢迎回来」动画；刷新/重新打开时已经登录、普通账号、游客都不显示。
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
 * 【视觉结构】（index.html / owner/index.html 只引入 owner-welcome.css，不需要静态容器）
 *   #ownerWelcome.ow-layer[role=status]            —— fixed 全屏透明层，pointer-events:none
 *     └ .ow-stage                                   —— 卡片与星屑的共同定位舞台
 *         ├ .ow-card                                —— 深紫毛玻璃卡片（可用鼠标穿透）
 *         │   ├ .ow-sheen（aria-hidden）            —— 卡片圆角内的暖白/柔金扫光
 *         │   ├ .ow-seal（aria-hidden）             —— 软陶圆角方章 + SVG 四角星
 *         │   └ .ow-copy
 *         │       ├ .ow-eyebrow（aria-hidden）      —— 「OWNER ACCESS · 星屑已就位」小标
 *         │       └ .ow-text                        —— 主标题「站长，欢迎回来」
 *         └ .ow-spark × 10（aria-hidden）           —— 金/奶油/青绿四角星屑，CSS clip-path 自绘
 *   所有装饰用 DOM API（含 createElementNS 建 SVG）创建，文字用 textContent，不用 innerHTML。
 *
 * 【新手补充】
 *   - 这里的“欢迎动画”是纯前端视觉反馈，不代表权限提升；真正能进入站长页面仍由各自页面的登录/权限校验决定。
 *   - 变量：OWNER_UID 是站长账号的 Firebase 用户唯一编号；UID 不是昵称或邮箱，不能只看邮箱前缀。
 *     sessionStorage 是当前标签页会话有效的浏览器存储；localStorage 则会跨会话保留。这里只用 sessionStorage，
 *     让“跳转登录”场景下的一次性标记过期即失效，也不给浏览器留下长期标记。
 *   - 整个脚本用立即执行函数（IIFE）包裹，变量私有，只对外暴露 window.OwnerWelcome.arm。
 *   - 想触发一次请务必在 signIn 前调用 arm；普通页面刷新时不会调用 arm，所以不会重播。
 *   - 欢迎层 class 为 ow-layer / ow-card / ow-seal / ow-text / ow-spark，淡出时加 ow-leave；样式由 owner-welcome.css 定义。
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
  // SVG 命名空间：createElementNS 建四角星时使用（纯静态装饰，无外链）。
  var SVG_NS = "http://www.w3.org/2000/svg";

  // 星屑预设（相对 .ow-stage 的百分比坐标；允许 <0 或 >100 让星屑飘到卡片边缘之外）。
  // x/y：位置；s：尺寸(px)；d：动画延迟(s)；c：颜色类（gold 柔金 / cream 奶油白 / teal 青绿）。
  // 共 10 颗：外圈 8 颗围着卡片闪烁，内圈 2 颗轻点在卡片角落；分散在四角避免挡主标题。
  var SPARKS = [
    { x: -6, y: 14, s: 12, d: 0.08, c: "gold" },
    { x: 106, y: 24, s: 9, d: 0.16, c: "teal" },
    { x: -4, y: 82, s: 8, d: 0.22, c: "cream" },
    { x: 104, y: 86, s: 13, d: 0.12, c: "gold" },
    { x: 40, y: -16, s: 7, d: 0.26, c: "cream" },
    { x: 76, y: -10, s: 10, d: 0.18, c: "gold" },
    { x: 14, y: 110, s: 9, d: 0.30, c: "teal" },
    { x: 64, y: 112, s: 6, d: 0.20, c: "gold" },
    { x: 12, y: 12, s: 6, d: 0.34, c: "gold" },
    { x: 90, y: 16, s: 6, d: 0.28, c: "cream" }
  ];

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

  // 建一颗四角星屑：span + 自定义属性（--x/--y/--s/--d）交给 owner-welcome.css 定位与上色。
  // 参数 stage：要挂到的 .ow-stage；spec：SPARKS 里的一项。返回值：无（副作用 appendChild）。
  function addSpark(stage, spec) {
    var spark = document.createElement("span");
    spark.className = "ow-spark ow-spark--" + spec.c;
    spark.setAttribute("aria-hidden", "true");
    spark.style.setProperty("--x", spec.x + "%");
    spark.style.setProperty("--y", spec.y + "%");
    spark.style.setProperty("--s", spec.s + "px");
    spark.style.setProperty("--d", spec.d + "s");
    stage.appendChild(spark);
  }

  // 建软陶星章：div.ow-seal 内放一枚 SVG 四角星（金色纵向渐变 + 圆润星角），全部用 DOM API 自绘。
  // 参数、返回值：无参数；返回新建的 .ow-seal 元素。装饰性，设置 aria-hidden=true。
  function buildSeal() {
    var seal = document.createElement("div");
    seal.className = "ow-seal";
    seal.setAttribute("aria-hidden", "true");

    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 48 48");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("aria-hidden", "true");

    var defs = document.createElementNS(SVG_NS, "defs");
    var grad = document.createElementNS(SVG_NS, "linearGradient");
    grad.setAttribute("id", "ow-star-grad");
    grad.setAttribute("x1", "0");
    grad.setAttribute("y1", "0");
    grad.setAttribute("x2", "1");
    grad.setAttribute("y2", "1");
    // [偏移, 颜色]：高光奶油白 → 柔金 → 深一点的古金，保证小尺寸下仍有立体感。
    var stops = [
      ["0", "#fff8e7"],
      [".52", "#f7d88f"],
      ["1", "#dfa955"]
    ];
    for (var i = 0; i < stops.length; i++) {
      var stop = document.createElementNS(SVG_NS, "stop");
      stop.setAttribute("offset", stops[i][0]);
      stop.setAttribute("stop-color", stops[i][1]);
      grad.appendChild(stop);
    }
    defs.appendChild(grad);

    // 四角星：四个长角用二次曲线收腰，比直线多边形更像软陶；坐标 48×48 居中。
    var star = document.createElementNS(SVG_NS, "path");
    star.setAttribute("d", "M24 3C26.2 14.8 33.2 21.8 45 24C33.2 26.2 26.2 33.2 24 45C21.8 33.2 14.8 26.2 3 24C14.8 21.8 21.8 14.8 24 3Z");
    star.setAttribute("fill", "url(#ow-star-grad)");

    svg.appendChild(defs);
    svg.appendChild(star);
    seal.appendChild(svg);
    return seal;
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

    // 舞台：卡片 + 星屑的共同定位参照（CSS 里 position:relative）。
    var stage = document.createElement("div");
    stage.className = "ow-stage";

    // 毛玻璃卡片：从左到右 = 软陶星章 + 文案。卡内扫光用独立 .ow-sheen 层，被卡片圆角裁切。
    var card = document.createElement("div");
    card.className = "ow-card";
    var sheen = document.createElement("span");
    sheen.className = "ow-sheen";
    sheen.setAttribute("aria-hidden", "true");
    card.appendChild(sheen);
    card.appendChild(buildSeal());

    var copy = document.createElement("div");
    copy.className = "ow-copy";
    // 小标只是氛围文案，aria-hidden 让屏幕阅读器只读主标题，避免重复播报。
    var eyebrow = document.createElement("span");
    eyebrow.className = "ow-eyebrow";
    eyebrow.setAttribute("aria-hidden", "true");
    eyebrow.textContent = "OWNER ACCESS · 星屑已就位";
    var text = document.createElement("span");
    text.className = "ow-text";
    text.textContent = "站长，欢迎回来";
    copy.appendChild(eyebrow);
    copy.appendChild(text);
    card.appendChild(copy);

    stage.appendChild(card);
    for (var i = 0; i < SPARKS.length; i++) addSpark(stage, SPARKS[i]);
    layer.appendChild(stage);

    // 时间轴（与 owner-welcome.css 的动画时长对应）：入场 560ms → 停留 1100ms → 淡出 400ms，
    // 合计约 2.06s 自动淡出（任务要求 1.8–2.4s）；减弱动效时跳过入场动画，停留 1550ms + 淡出 280ms ≈ 1.83s。
    var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var enterMs = reduce ? 0 : 560;      // 等卡片入场动画完全结束再开始计时停留
    var holdMs = reduce ? 1550 : 1100;   // 完整显示时长（减弱动效时静态卡片多留一会儿，方便看清文字）
    var exitMs = reduce ? 280 : 400;     // 淡出时间（与 CSS 的 opacity 过渡/离场动画时长一致）

    document.body.appendChild(layer);

    // 开始淡出（加 class，由 CSS 做淡出/上浮；JS 只负责移除节点）
    // 延迟 = 入场时间 + 停留时间；到点只加 class，真正的透明度/位移动画交给页面 CSS 的 .ow-leave。
    window.setTimeout(function () {
      if (layer.parentNode) layer.classList.add("ow-leave");
    }, enterMs + holdMs);

    // 完全消失后清理 DOM 与引用，不在页面里留下节点
    // 多留 50ms 余量等 CSS 过渡收尾；若节点已被其他代码移除，则跳过，不抛“找不到父节点”错误。
    window.setTimeout(function () {
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }, enterMs + holdMs + exitMs + 50);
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
