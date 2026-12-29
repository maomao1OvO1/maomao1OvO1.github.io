/* ============================================================================
 * /js/game-sfx.js —— 9 款小游戏共享音效播放器（v1）
 * ----------------------------------------------------------------------------
 * 音效来源：仓库外试听包 site-sfx-v2-20261228/ 的 55 个原创合成 MP3（CC0 / 站点自有，
 * 详见 /sfx/LICENSE.txt），按 /sfx/<game>/<event>.mp3 部署。本文件**不自动播放**：
 * 页面加载阶段只会创建 audio 对象（preload），任何播放都必须先经过一次真实的用户手势
 * （pointerdown / keydown / touchstart）；手势前调用 play() 静默返回 false。
 *
 * 对外 API（window.GameSFX）：
 *   play(name, { gain, rate })   播放（gain 为相对 manifest 接入增益的乘数，默认 1）
 *   preload([names])             只预载本页会用到的音（懒加载，不是一次 55 个）
 *   setMuted(bool) / isMuted()   共享静音偏好（localStorage["mm_sfx_muted"]，兼容迁移 snake_sound_muted）
 *   attachToggle(button)         绑定可见的声音开关（同步 aria-pressed / aria-label / title）
 *   页面里只要给按钮加 data-game-sfx-toggle，会自动绑定；Snake 的 #soundToggle 复用现有按钮。
 * 所有 API 在音频不可用/存储不可用/加载失败时都静默降级，不抛错、不阻塞游戏逻辑。
 * 静音语义沿用贪吃蛇：aria-pressed="true" 表示已静音（点击可开启）；跨 9 款游戏共享。
 * ========================================================================== */
(function () {
  "use strict";
  if (window.GameSFX) return;

  var BASE = "/sfx/";
  var MASTER = 0.9;                 // 全局主音量（0.9–1.0）；单音实际 volume = manifest 增益 × 主音量 × 可选 gain 乘数
  var STORAGE_KEY = "mm_sfx_muted";
  var LEGACY_KEY = "snake_sound_muted";
  var POOL_SIZE = 3;                // 同一音效最多同时 3 个声部，避免连点叠成一团
  var THROTTLE = { "typing/keypress": 40, "typing/mistake": 150 }; // 毫秒；README 接入建议

  // manifest.json 的接入增益（旧 55 个音 + 第二阶段新 4 款 36 个专属音；不要在这里随意改数值，调音请改试听包/重新生成后同步）
  var GAINS = {
    "common": {
      "ui-click": 0.70,
      "toggle": 0.70,
      "error": 0.65,
      "new-record": 0.85,
    },
    "guess": {
      "guess-submit": 0.65,
      "too-high": 0.70,
      "too-low": 0.70,
      "correct": 0.85,
      "invalid": 0.60,
    },
    "typing": {
      "keypress": 0.38,
      "mistake": 0.50,
      "finish": 0.78,
      "new-record": 0.82,
    },
    "2048": {
      "slide": 0.50,
      "merge-sm": 0.68,
      "merge-lg": 0.82,
      "invalid": 0.55,
      "win": 0.88,
      "gameover": 0.75,
    },
    "snake": {
      "eat": 0.72,
      "grow": 0.50,
      "die": 0.80,
      "new-record": 0.86,
      "start": 0.65,
      "pause": 0.50,
    },
    "fish": {
      "eat": 0.68,
      "grow": 0.58,
      "hurt": 0.65,
      "die": 0.80,
      "new-record": 0.85,
    },
    "gomoku": {
      "place": 0.70,
      "win": 0.86,
      "lose": 0.75,
      "invalid": 0.55,
    },
    "tictactoe": {
      "place-x": 0.66,
      "place-o": 0.70,
      "vanish": 0.50,
      "win": 0.86,
      "draw": 0.72,
      "invalid": 0.55,
    },
    "chess": {
      "move": 0.66,
      "capture": 0.75,
      "check": 0.76,
      "checkmate": 0.86,
      "win": 0.86,
      "lose": 0.75,
      "invalid": 0.55,
      "castle": 0.70,
      "promote": 0.76,
    },
    "go": {
      "place": 0.70,
      "capture": 0.66,
      "end": 0.68,
      "win": 0.86,
      "lose": 0.75,
      "invalid": 0.55,
    },
    // ---- 第二阶段（2026-12-29）：新 4 款游戏专属原创音效（试听包 site-phase2-20261229/sfx）----
    "airplane": {
      "roll": 0.68,
      "move": 0.58,
      "takeoff": 0.72,
      "jump": 0.70,
      "crash": 0.78,
      "arrive": 0.76,
      "win": 0.86,
      "lose": 0.72,
      "draw": 0.70,
    },
    "monopoly": {
      "roll": 0.66,
      "buy": 0.72,
      "build": 0.70,
      "rent": 0.74,
      "card": 0.70,
      "auction": 0.72,
      "bankrupt": 0.78,
      "win": 0.86,
      "jail": 0.66,
      "trade": 0.68,
      "lose": 0.72,
      "draw": 0.70,
    },
    "junqi": {
      "flip": 0.58,
      "move": 0.64,
      "capture": 0.74,
      "engineer": 0.74,
      "bomb": 0.80,
      "flag": 0.80,
      "win": 0.86,
      "lose": 0.72,
      "draw": 0.70,
    },
    "xiangqi": {
      "move": 0.66,
      "capture": 0.76,
      "check": 0.78,
      "checkmate": 0.86,
      "win": 0.86,
      "lose": 0.72,
      "draw": 0.70,
      "invalid": 0.56,
    }
  };

  function clamp01(n) { n = Number(n); return isFinite(n) ? Math.max(0, Math.min(1, n)) : 0; }
  function readJSONFlag(key) {
    try {
      var v = localStorage.getItem(key);
      return v === "1" || v === "true";
    } catch (e) { return false; }
  }
  function readMuted() {
    try {
      var v = localStorage.getItem(STORAGE_KEY);
      if (v === "1" || v === "true") return true;
      if (v === "0" || v === "false") return false;
      // 首次使用：迁移旧贪吃蛇的 snake_sound_muted（'1' 静音 / '0' 开）
      var legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy !== null) {
        var m = legacy === "1" || legacy === "true";
        localStorage.setItem(STORAGE_KEY, m ? "1" : "0");
        return m;
      }
    } catch (e) {}
    return false;
  }
  function saveMuted(m) {
    try {
      localStorage.setItem(STORAGE_KEY, m ? "1" : "0");
      // 兼容旧键：旧代码/旧版本蛇页若仍读取 snake_sound_muted，也保持一致（本页不再用旧音）
      localStorage.setItem(LEGACY_KEY, m ? "1" : "0");
    } catch (e) {}
  }

  var muted = readMuted();
  var unlocked = false;
  var pools = Object.create(null);
  var lastAt = Object.create(null);
  var bound = []; // { btn }

  function unlock() { unlocked = true; }
  // 只在真实用户手势（捕获阶段，先于页面业务处理器）解锁；preload/脚本加载不触发 play
  try {
    window.addEventListener("pointerdown", unlock, { capture: true, passive: true });
    window.addEventListener("keydown", unlock, { capture: true });
    window.addEventListener("touchstart", unlock, { capture: true, passive: true });
    window.addEventListener("storage", function (e) {
      if (e && (e.key === STORAGE_KEY || e.key === LEGACY_KEY)) { muted = readMuted(); syncToggles(); }
    });
  } catch (e) {}

  function ensureStyles() {
    if (document.getElementById("game-sfx-style")) return;
    try {
      var st = document.createElement("style");
      st.id = "game-sfx-style";
      st.textContent =
        ".game-sfx-toggle{display:inline-flex;align-items:center;justify-content:center;gap:6px;" +
        "width:auto;height:44px;min-width:44px;min-height:44px;padding:0 11px;border-radius:999px;border:1px solid rgba(128,128,128,.38);" +
        "background:rgba(128,128,128,.13);color:inherit;font:inherit;font-size:13px;font-weight:650;line-height:1;" +
        "cursor:pointer;touch-action:manipulation;text-decoration:none;white-space:nowrap;vertical-align:middle;box-sizing:border-box}" +
        ".game-sfx-toggle:hover{background:rgba(128,128,128,.2)}" +
        ".game-sfx-toggle:active{transform:translateY(1px)}" +
        ".game-sfx-toggle:focus-visible{outline:2px solid currentColor;outline-offset:2px}" +
        ".game-sfx-toggle .game-sfx-ico{width:17px;height:17px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}" +
        ".game-sfx-toggle .game-sfx-slash{display:none}.game-sfx-toggle[aria-pressed=\"true\"] .game-sfx-slash{display:block}" +
        ".game-sfx-toggle[aria-pressed=\"true\"] .game-sfx-waves{display:none}" +
        ".game-sfx-toggle[aria-pressed=\"true\"]{opacity:.82}";
      (document.head || document.documentElement).appendChild(st);
    } catch (e) {}
  }

  function defaultIcon() {
    return '<svg class="game-sfx-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M4 9.5h3.2L12 5.8v12.4L7.2 14.5H4z"/>' +
      '<path class="game-sfx-waves" d="M15.2 9.1a4 4 0 0 1 0 5.8M17.8 6.6a7.5 7.5 0 0 1 0 10.8"/>' +
      '<path class="game-sfx-slash" d="M5 5l14 14"/>' +
      '</svg><span class="game-sfx-label">音效</span>';
  }

  function applyOne(btn) {
    if (!btn) return;
    if (!btn.hasAttribute("type")) btn.setAttribute("type", "button");
    ensureStyles();
    if (!btn.hasAttribute("data-game-sfx-toggle")) btn.setAttribute("data-game-sfx-toggle", "");
    // 非 Snake 页的共享按钮：如果按钮是空的，填充统一扬声器图标 + 可见文字；Snake 保留自己的内联 SVG
    if (!btn.firstElementChild && btn.textContent.trim() === "") {
      btn.classList.add("game-sfx-toggle");
      btn.innerHTML = defaultIcon();
    }
    btn.setAttribute("aria-pressed", muted ? "true" : "false");
    var label = btn.querySelector(".game-sfx-label");
    if (label) {
      // 2026-12-29 第五轮：蛇的 #soundToggle 也补了可见 .game-sfx-label，统一显示「音效 / 已静音」；
      // 图标仍保留蛇页内联 SVG（不覆盖），aria-pressed=true 仍表示静音。
      label.textContent = muted ? "已静音" : "音效";
      btn.setAttribute("aria-label", muted ? "已静音（点击开启音效）" : "音效：开启（点击静音）");
      btn.title = muted ? "已静音（点击开启音效）" : "音效：开启（点击静音）";
    } else {
      btn.setAttribute("aria-label", muted ? "音效：静音（点击开启）" : "音效：开启（点击静音）");
      btn.title = muted ? "音效：静音" : "音效：开启";
    }
  }

  function syncToggles() {
    for (var i = 0; i < bound.length; i++) applyOne(bound[i]);
    try {
      var all = document.querySelectorAll("[data-game-sfx-toggle]");
      for (var j = 0; j < all.length; j++) {
        if (bound.indexOf(all[j]) === -1) bindOne(all[j]);
      }
    } catch (e) {}
  }

  function onToggleClick(e) {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    var was = muted;
    setMuted(!muted);
    if (was && !muted) {
      // 从静音切回开启：用一声统一 toggle 作为确认（没有用户手势时 play 会静默丢弃）
      try { play("common/toggle"); } catch (err) {}
    }
  }

  function bindOne(btn) {
    if (!btn || btn.__gameSfxBound) return;
    btn.__gameSfxBound = true;
    if (btn.classList.contains("game-sfx-toggle") || !btn.firstElementChild) ensureStyles();
    try { btn.addEventListener("click", onToggleClick); } catch (e) {}
  }

  function attachToggle(btn) {
    if (!btn) return;
    if (bound.indexOf(btn) === -1) bound.push(btn);
    bindOne(btn);
    applyOne(btn);
    syncToggles();
    return btn;
  }

  function init() {
    syncToggles();
    // 自动绑定带 data-game-sfx-toggle 的按钮（含 Snake 现有 #soundToggle，只需加属性/或页面调用 attachToggle）
    try {
      var all = document.querySelectorAll("[data-game-sfx-toggle]");
      for (var i = 0; i < all.length; i++) {
        if (bound.indexOf(all[i]) === -1) bound.push(all[i]);
        bindOne(all[i]);
        applyOne(all[i]);
      }
    } catch (e) {}
  }

  function makeVoice(key) {
    try {
      if (typeof Audio === "undefined") return null;
      var a = new Audio();
      a.preload = "auto";
      a.src = BASE + key + ".mp3";
      try { a.setAttribute("data-sfx", key); } catch (e) {}
      return a;
    } catch (e) { return null; }
  }

  function getPool(key) {
    if (pools[key]) return pools[key];
    var arr = [];
    var first = makeVoice(key);
    if (!first) { pools[key] = { items: arr, idx: 0 }; return pools[key]; }
    arr.push(first);
    pools[key] = { items: arr, idx: 0 };
    return pools[key];
  }

  function preload(list) {
    if (!Array.isArray(list)) return;
    for (var i = 0; i < list.length; i++) {
      var key = list[i];
      if (typeof key !== "string" || !key) continue;
      try { getPool(key); } catch (e) {}
    }
  }

  function play(name, opts) {
    if (typeof name !== "string" || !name || muted || !unlocked) return false;
    var gain = 1, rate = 1;
    if (opts && typeof opts === "object") {
      if (opts.gain != null && isFinite(Number(opts.gain))) gain = Number(opts.gain);
      if (opts.rate != null && isFinite(Number(opts.rate))) rate = Number(opts.rate);
    }
    var now = Date.now();
    var th = THROTTLE[name];
    if (th && lastAt[name] && (now - lastAt[name]) < th) return false;
    lastAt[name] = now;
    try {
      var pool = getPool(name);
      if (!pool || !pool.items.length) return false;
      // 需要时把池扩到最多 3 个声部（只为本页实际触发的音效建 Audio，不一次加载 55 个）
      if (pool.items.length < POOL_SIZE) {
        var extra = makeVoice(name);
        if (extra) pool.items.push(extra);
      }
      var a = pool.items[pool.idx % pool.items.length];
      pool.idx = (pool.idx + 1) % POOL_SIZE;
      var base = Object.prototype.hasOwnProperty.call(GAINS, name.split("/")[0]) && GAINS[name.split("/")[0]][name.split("/")[1]];
      if (typeof base !== "number") base = 0.7;
      var volume = clamp01(base * MASTER * (gain == null ? 1 : gain));
      a.volume = volume;
      // typing/keypress：默认 0.38 增益 + ±2% 微扰（调用方可显式传 rate 覆盖测试）
      if (name === "typing/keypress" && !(opts && opts.rate != null)) rate = 0.98 + Math.random() * 0.04;
      var safeRate = Number(rate);
      if (!isFinite(safeRate) || safeRate <= 0) safeRate = 1;
      safeRate = Math.max(0.5, Math.min(3, safeRate));
      try { a.playbackRate = safeRate; } catch (e) { try { a.playbackRate = 1; } catch (e2) {} }
      try { a.currentTime = 0; } catch (e) {}
      var p = a.play();
      if (p && typeof p.catch === "function") p.catch(function () {});
      return true;
    } catch (e) { return false; }
  }

  function setMuted(v) {
    muted = !!v;
    saveMuted(muted);
    syncToggles();
  }
  function isMuted() { return muted; }

  window.GameSFX = {
    version: "1.0.0",
    play: play,
    preload: preload,
    setMuted: setMuted,
    isMuted: isMuted,
    attachToggle: attachToggle,
    _gains: GAINS
  };

  // 仅对显式标记 data-game-sfx-click="common/ui-click" 等按钮播放通用点击音（少量明确按钮，不劫持所有点击）
  try {
    document.addEventListener("click", function (e) {
      var t = e && e.target;
      var b = t && typeof t.closest === "function" ? t.closest("[data-game-sfx-click]") : null;
      if (!b || b.disabled) return;
      var nm = b.getAttribute("data-game-sfx-click") || "common/ui-click";
      try { play(nm); } catch (err) {}
    }, true);
  } catch (e) {}

  // 自动初始化（脚本在 head 同步加载时 DOM 还没就绪，等 DOMContentLoaded；如果已是 readyState 立即）
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
