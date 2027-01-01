/* =========================================================================
 * 文件：visit-log.js —— 全站公开页面访问日志采集（静默、不阻塞页面）。
 * 加载：site-config.js 在非后台页面于 load 之后空闲时动态插入 /visit-log.js?v=2（async）；少数没有 site-config.js 的
 *   公开跳转页/源码页用 defer 显式引用。后台 /owner/、/old-admin/ 不加载，脚本内也会再按路径排除。
 * 发送：每次公开页面加载只发一次 POST 到 maomao-admin-api 的 /api/visit-log（优先 fetch keepalive + JSON，
 *   不可用/异常时退回 navigator.sendBeacon），上报页面 URL/标题/referrer/类型、浏览器与 UA-CH 基础信息、
 *   屏幕/视口、语言/时区、媒体查询能力、Network Information、canvas/WebGL 指纹摘要、本地随机访客标识、
 *   导航性能、可见性与 history.length；站长在 /owner/ 与 /owner/honeypot.html 查看。
 * 隐私红线：不弹权限、不打断页面；不读取输入框、密码、token、剪贴板、Cookie 值、摄像头/麦克风、精确地理位置；
 *   不接第三方追踪/广告；canvas/WebGL 只上报哈希或厂商型号，不上报原始画布。失败静默，不重试、不写 console.error，不阻塞 load。
 * 修改：新增采集字段时必须同步更新 maomao-admin-api/index.js 的 VISIT_PAYLOAD_SCHEMA；
 *   改完递增引用页 ?v= 与 sw.js 预缓存/缓存代次（由统一收尾流程处理）。
 * ========================================================================= */
(function () {
  "use strict";
  if (window.__MMVisitLogLoaded) return;
  window.__MMVisitLogLoaded = true;

  var ENDPOINT = "https://maomao-admin-api.onrender.com/api/visit-log";

  // 后台页面不记录：避免站长操作污染公开访问统计，也避免把后台路径发给采集接口。
  var pathname = "/";
  try { pathname = location.pathname || "/"; } catch (e) {}
  if (/^\/(?:owner|old-admin)(?:\/|$)/.test(pathname)) return;

  var sent = false;

  /** 安全取值：任何浏览器 API 抛异常都只返回 fallback，绝不影响页面。 */
  function safe(fn, fallback) {
    try { var v = fn(); return v === undefined ? fallback : v; } catch (e) { return fallback; }
  }

  /** 十六进制随机串（优先 crypto.getRandomValues；不可用时退回 Math.random）。 */
  function randomHex(bytes) {
    var out = "";
    try {
      if (window.crypto && typeof window.crypto.getRandomValues === "function") {
        var arr = new Uint8Array(bytes);
        window.crypto.getRandomValues(arr);
        for (var i = 0; i < arr.length; i++) out += ("0" + arr[i].toString(16)).slice(-2);
        return out;
      }
    } catch (e) {}
    while (out.length < bytes * 2) out += Math.floor(Math.random() * 16).toString(16);
    return out.slice(0, bytes * 2);
  }

  /**
   * 稳定的短哈希（两路 FNV-1a 32-bit 拼接成 64-bit 十六进制）。
   * 只用于 canvas 指纹摘要与访客指纹摘要，不保存原图、不做加密承诺。
   */
  function hashText(str) {
    var s = String(str || "");
    var h1 = 0x811c9dc5, h2 = 0x9e3779b9;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h1 ^= c; h1 = (h1 + ((h1 << 1) + (h1 << 4) + (h1 << 7) + (h1 << 8) + (h1 << 24))) >>> 0;
      h2 ^= c + i; h2 = (h2 + ((h2 << 1) + (h2 << 4) + (h2 << 7) + (h2 << 8) + (h2 << 24))) >>> 0;
    }
    return ("00000000" + h1.toString(16)).slice(-8) + ("00000000" + h2.toString(16)).slice(-8);
  }

  /** 按路径判断页面类型，站长看板按此筛选/展示。 */
  function pageType(path) {
    var p = String(path || "/").replace(/\/+$/, "") || "/";
    if (p === "/" || p === "/index.html") return "home";
    if (p === "/games.html") return "games";
    if (p === "/games/tts.html") return "tts-redirect";
    if (/^\/games\/td(?:\/|$)/.test(p)) return "td-redirect";
    if (p === "/games/ranking.html") return "ranking";
    if (/^\/games\/go(?:\/|$)/.test(p)) return "game-go";
    if (/^\/games\/[^/]+$/.test(p)) return "game";
    if (p === "/blog") return "blog";
    if (p === "/blog/post.html" || /^\/blog\/[^/]+$/.test(p)) return "blog-post";
    if (p === "/tts-web" || /^\/tts-web\//.test(p)) return "tts";
    if (p === "/hardware-lab" || /^\/hardware-lab\//.test(p)) return "hardware";
    if (p === "/camera-test" || /^\/camera-test\//.test(p)) return "camera-test";
    if (p === "/solar-system" || /^\/solar-system\//.test(p)) return "solar-system";
    if (p === "/music.html" || p === "/photo.html" || p === "/video.html") return "media";
    if (/^\/maomao-td(?:\/|$)/.test(p)) return "td-game";
    if (p === "/ab-blocked.html" || p === "/device-blocked.html" || p === "/why-blocked.html" || p === "/why-blocked-apple.html" || p === "/error.html" || p === "/construction.html") return "blocked";
    if (p === "/render.html" || p === "/404.html") return "other";
    return "other";
  }

  /** 读取 localStorage 的随机访客标识/首次访问/次数，以及 sessionStorage 的会话标识；不读任何业务/登录数据。 */
  function getLocalIdentity() {
    var out = {};
    try {
      var vid = localStorage.getItem("mm_vid") || "";
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(vid)) {
        vid = "v_" + randomHex(16);
        try { localStorage.setItem("mm_vid", vid); } catch (e) {}
      }
      var firstSeen = localStorage.getItem("mm_first_seen") || "";
      if (!firstSeen || isNaN(new Date(firstSeen).getTime())) {
        firstSeen = new Date().toISOString();
        try { localStorage.setItem("mm_first_seen", firstSeen); } catch (e) {}
      }
      var visits = parseInt(localStorage.getItem("mm_visits") || "0", 10);
      if (!isFinite(visits) || visits < 0 || visits > 1000000000) visits = 0;
      visits += 1;
      try { localStorage.setItem("mm_visits", String(visits)); } catch (e) {}
      out.vid = vid;
      out.firstSeen = firstSeen;
      out.visits = visits;
    } catch (e) {}
    try {
      var sid = sessionStorage.getItem("mm_sid") || "";
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(sid)) {
        sid = "s_" + randomHex(12);
        try { sessionStorage.setItem("mm_sid", sid); } catch (e) {}
      }
      out.sid = sid;
    } catch (e) {}
    return out;
  }

  /** 读取 UA-CH 低熵字段（brands/mobile/platform）；不调用 getHighEntropyValues，避免额外权限/指纹细节。 */
  function getUaData() {
    var uad = navigator.userAgentData;
    if (!uad) return undefined;
    var brands = [];
    try {
      if (Array.isArray(uad.brands)) {
        uad.brands.slice(0, 12).forEach(function (b) {
          if (b && typeof b.brand === "string") brands.push({ brand: b.brand.slice(0, 64), version: String(b.version || "").slice(0, 64) });
        });
      }
    } catch (e) {}
    var out = {};
    if (brands.length) out.brands = brands;
    if (typeof uad.mobile === "boolean") out.mobile = uad.mobile;
    if (typeof uad.platform === "string") out.platform = uad.platform.slice(0, 64);
    return Object.keys(out).length ? out : undefined;
  }

  /** 插件数量与名称（只取可静默读取的名称，最多 20 个、每个 80 字）。 */
  function getPlugins() {
    var list = navigator.plugins;
    if (!list) return undefined;
    var names = [];
    try {
      var n = Math.min(Number(list.length) || 0, 20);
      for (var i = 0; i < n; i++) {
        var p = list[i];
        if (p && typeof p.name === "string") names.push(p.name.slice(0, 80));
      }
      return { count: Number(list.length) || 0, names: names };
    } catch (e) { return undefined; }
  }

  function mediaBool(q) {
    try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return undefined; }
  }

  /** 环境能力：配色/减弱动效/对比度/指针/悬停/网络信息（有则记）。 */
  function getEnv() {
    var out = {};
    var cs = safe(function () { return mediaBool("(prefers-color-scheme: dark)") ? "dark" : "light"; });
    if (cs) out.colorScheme = cs;
    if (typeof mediaBool("(prefers-reduced-motion: reduce)") === "boolean") out.reducedMotion = mediaBool("(prefers-reduced-motion: reduce)") ? "reduce" : "no-preference";
    if (typeof mediaBool("(prefers-contrast: more)") === "boolean") out.contrast = mediaBool("(prefers-contrast: more)") ? "more" : "no-preference";
    if (typeof mediaBool("(pointer: fine)") === "boolean") out.pointer = mediaBool("(pointer: fine)") ? "fine" : (mediaBool("(pointer: coarse)") ? "coarse" : "none");
    if (typeof mediaBool("(hover: hover)") === "boolean") out.hover = mediaBool("(hover: hover)") ? "hover" : "none";
    if (typeof mediaBool("(any-pointer: fine)") === "boolean") out.anyPointer = mediaBool("(any-pointer: fine)") ? "fine" : (mediaBool("(any-pointer: coarse)") ? "coarse" : "none");
    try {
      var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      if (c) {
        var conn = {};
        if (typeof c.effectiveType === "string") conn.effectiveType = c.effectiveType.slice(0, 32);
        if (typeof c.downlink === "number" && isFinite(c.downlink)) conn.downlink = c.downlink;
        if (typeof c.rtt === "number" && isFinite(c.rtt)) conn.rtt = c.rtt;
        if (typeof c.saveData === "boolean") conn.saveData = c.saveData;
        if (Object.keys(conn).length) out.connection = conn;
      }
    } catch (e) {}
    return out;
  }

  /** canvas 小样本渲染 → 只取 toDataURL 结果的哈希，不上传原图。 */
  function getCanvasHash() {
    try {
      var c = document.createElement("canvas");
      c.width = 220; c.height = 48;
      var ctx = c.getContext("2d");
      if (!ctx) return "";
      ctx.textBaseline = "top";
      ctx.font = "14px Arial";
      ctx.fillStyle = "#f60"; ctx.fillRect(0, 0, 110, 26);
      ctx.fillStyle = "#069"; ctx.fillText("maomaowang \u8bbf\u95ee\u6307\u7eb9 2026", 4, 6);
      ctx.strokeStyle = "#7c5cbf"; ctx.beginPath(); ctx.arc(160, 22, 14, 0, Math.PI * 2); ctx.stroke();
      var url = c.toDataURL();
      return url ? hashText(url) : "";
    } catch (e) { return ""; }
  }

  /** WebGL 厂商/渲染器（浏览器允许的公开字段；不读取像素）。 */
  function getWebglInfo() {
    var out = {};
    try {
      var c = document.createElement("canvas");
      var gl = c.getContext("webgl") || c.getContext("experimental-webgl");
      if (!gl) return out;
      var ext = gl.getExtension("WEBGL_debug_renderer_info");
      var vendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
      var renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      if (typeof vendor === "string" && vendor) out.webglVendor = vendor.slice(0, 256);
      if (typeof renderer === "string" && renderer) out.webglRenderer = renderer.slice(0, 256);
    } catch (e) {}
    return out;
  }

  /** 导航性能（毫秒/字节，取不到就省略该字段）。 */
  function getPerf() {
    var out = {};
    try {
      var nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
      if (!nav) return out;
      function ms(a, b) { var v = Number(a) - Number(b); return isFinite(v) && v >= 0 ? Math.round(v) : undefined; }
      var start = Number(nav.startTime) || 0;
      var redirect = ms(nav.redirectEnd, nav.redirectStart); if (redirect !== undefined) out.redirect = redirect;
      var dns = ms(nav.domainLookupEnd, nav.domainLookupStart); if (dns !== undefined) out.dns = dns;
      var tcp = ms(nav.connectEnd, nav.connectStart); if (tcp !== undefined) out.tcp = tcp;
      var tls = nav.secureConnectionStart > 0 ? ms(nav.connectEnd, nav.secureConnectionStart) : undefined; if (tls !== undefined) out.tls = tls;
      var ttfb = ms(nav.responseStart, start); if (ttfb !== undefined) out.ttfb = ttfb;
      var dcl = ms(nav.domContentLoadedEventEnd, start); if (dcl !== undefined) out.domContentLoaded = dcl;
      var load = ms(nav.loadEventEnd, start); if (load !== undefined) out.load = load;
      if (typeof nav.transferSize === "number" && isFinite(nav.transferSize)) out.transferSize = Math.max(0, Math.round(nav.transferSize));
    } catch (e) {}
    try { if (document.visibilityState) out.visibilityState = String(document.visibilityState).slice(0, 32); } catch (e) {}
    try { out.historyLength = window.history && typeof window.history.length === "number" ? window.history.length : undefined; } catch (e) {}
    return out;
  }

  /** 组装最终 payload；每个字段都有兜底，任何 API 不存在都直接省略。 */
  function buildPayload() {
    var loc = location, doc = document, nav = navigator;
    var page = {
      href: String(loc.href || "").slice(0, 2048),
      origin: String(loc.origin || "").slice(0, 512),
      pathname: String(loc.pathname || "/").slice(0, 2048),
      search: String(loc.search || "").slice(0, 1024),
      hash: String(loc.hash || "").slice(0, 512),
      title: String(doc.title || "").slice(0, 512),
      referrer: String(doc.referrer || "").slice(0, 2048),
      type: pageType(loc.pathname || "/")
    };

    var browser = {
      userAgent: String(nav.userAgent || "").slice(0, 1024),
      platform: String(nav.platform || "").slice(0, 128),
      languages: safe(function () { return Array.isArray(nav.languages) ? nav.languages.slice(0, 12).map(function (x) { return String(x).slice(0, 64); }) : []; }, []),
      hardwareConcurrency: safe(function () { return typeof nav.hardwareConcurrency === "number" ? nav.hardwareConcurrency : undefined; }),
      deviceMemory: safe(function () { return typeof nav.deviceMemory === "number" ? nav.deviceMemory : undefined; }),
      maxTouchPoints: safe(function () { return typeof nav.maxTouchPoints === "number" ? nav.maxTouchPoints : undefined; }),
      cookieEnabled: safe(function () { return typeof nav.cookieEnabled === "boolean" ? nav.cookieEnabled : undefined; }),
      onLine: safe(function () { return typeof nav.onLine === "boolean" ? nav.onLine : undefined; }),
      doNotTrack: safe(function () { var v = nav.doNotTrack || window.doNotTrack || nav.msDoNotTrack; return v ? String(v).slice(0, 64) : undefined; }),
      pdfViewerEnabled: safe(function () { return typeof nav.pdfViewerEnabled === "boolean" ? nav.pdfViewerEnabled : undefined; })
    };
    if (nav.language) browser.language = String(nav.language).slice(0, 64);
    var uad = getUaData(); if (uad) browser.uaData = uad;
    var plugins = getPlugins(); if (plugins) browser.plugins = plugins;

    var scr = safe(function () { return window.screen || {}; }, {});
    var ori = safe(function () { return scr.orientation || {}; }, {});
    var screenObj = {};
    function numField(target, key, value, round) {
      if (typeof value === "number" && isFinite(value)) target[key] = round ? Math.round(value) : value;
    }
    numField(screenObj, "width", scr.width, true);
    numField(screenObj, "height", scr.height, true);
    numField(screenObj, "availWidth", scr.availWidth, true);
    numField(screenObj, "availHeight", scr.availHeight, true);
    numField(screenObj, "colorDepth", scr.colorDepth, true);
    numField(screenObj, "pixelDepth", scr.pixelDepth, true);
    numField(screenObj, "innerWidth", window.innerWidth, true);
    numField(screenObj, "innerHeight", window.innerHeight, true);
    numField(screenObj, "outerWidth", window.outerWidth, true);
    numField(screenObj, "outerHeight", window.outerHeight, true);
    numField(screenObj, "dpr", window.devicePixelRatio, false);
    if (typeof ori.type === "string") screenObj.orientationType = ori.type.slice(0, 32);
    numField(screenObj, "orientationAngle", ori.angle, true);

    var locale = {};
    try {
      var fmt = new Intl.DateTimeFormat();
      var ro = fmt.resolvedOptions();
      if (ro.timeZone) locale.timeZone = String(ro.timeZone).slice(0, 64);
      if (ro.locale) locale.locale = String(ro.locale).slice(0, 64);
      numField(locale, "timezoneOffset", new Date().getTimezoneOffset(), true);
    } catch (e) {}

    var fp = {};
    var canvasHash = getCanvasHash();
    if (canvasHash) fp.canvasHash = canvasHash;
    var gl = getWebglInfo();
    if (gl.webglVendor) fp.webglVendor = gl.webglVendor;
    if (gl.webglRenderer) fp.webglRenderer = gl.webglRenderer;
    var local = getLocalIdentity();
    try {
      fp.visitorHash = hashText(JSON.stringify([
        browser.userAgent || "", browser.platform || "", browser.languages || [], screenObj.width, screenObj.height,
        locale.timeZone || "", locale.locale || "", canvasHash, fp.webglVendor || "", fp.webglRenderer || "", local.vid || ""
      ]));
    } catch (e) {}

    var env = getEnv();
    var perf = getPerf();
    var payload = { v: 1, page: page, browser: browser, screen: screenObj, locale: locale, env: env, fingerprint: fp, local: local, perf: perf };
    return payload;
  }

  /** 发送一次；失败静默且不重试。优先 fetch(keepalive) + JSON；不可用/异常时退回 sendBeacon 的 text/plain。 */
  function send() {
    if (sent) return;
    sent = true;
    var body = "";
    try { body = JSON.stringify(buildPayload()); } catch (e) { return; }
    if (!body || body.length > 15000) {
      // 极端情况（字段异常膨胀）只发最关键的摘要，保证不超过后端 16KB 上限。
      try {
        body = JSON.stringify({ v: 1, page: (buildPayload() || {}).page || {}, browser: { userAgent: String(navigator.userAgent || "").slice(0, 512) }, local: (buildPayload() || {}).local || {} });
      } catch (e2) { return; }
      if (!body || body.length > 15000) return;
    }
    var viaFetch = false;
    try {
      if (typeof fetch === "function") {
        viaFetch = true;
        var opts = {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: body,
          keepalive: true,
          credentials: "omit",
          mode: "cors",
          cache: "no-store"
        };
        // 2026-12-29 第十一轮：给日志请求加 8 秒超时（AbortController）；超时/失败都静默，不重试、不提示。
        var timer = null;
        try {
          if (typeof AbortController === "function") {
            var ctrl = new AbortController();
            opts.signal = ctrl.signal;
            timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 8000);
          }
        } catch (e) { /* 旧浏览器没有 AbortController：照常发，失败静默 */ }
        fetch(ENDPOINT, opts).then(function () { if (timer) clearTimeout(timer); }, function () { if (timer) clearTimeout(timer); });
      }
    } catch (e) { viaFetch = false; }
    if (!viaFetch) {
      try {
        if (navigator.sendBeacon) {
          navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "text/plain;charset=UTF-8" }));
        }
      } catch (e) {}
    }
  }

  // pageshow(persisted) 表示从往返缓存恢复：脚本不会重新执行，标记已发送，绝不重复。
  window.addEventListener("pageshow", function (e) { if (e && e.persisted) sent = true; });

  /** 等 DOM/load 就绪后发一次；有 4 秒兜底，避免慢资源拖住日志。load 后稍等 250ms 让 loadEventEnd 落值。
      2026-12-29 第十一轮：后台标签/隐藏页不发送；等页面真正可见后再发（仍只一次）。始终不可见则不记录。 */
  function schedule() {
    function dispatch() {
      if (document.visibilityState === "hidden") {
        function onVis() {
          if (document.visibilityState === "hidden") return;
          document.removeEventListener("visibilitychange", onVis);
          setTimeout(send, 60);
        }
        document.addEventListener("visibilitychange", onVis);
        return;
      }
      setTimeout(send, 60);
    }
    if (document.readyState === "complete") { dispatch(); return; }
    window.addEventListener("load", function () { setTimeout(dispatch, 250); }, { once: true });
    setTimeout(dispatch, 4000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", schedule, { once: true });
  else schedule();
})();
