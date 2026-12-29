/* ============================================================================
   文件：js/online-client.js —— maomaowang.top 联机小游戏共享客户端 SDK + UI
   ----------------------------------------------------------------------------
   2026-12-29 站长更正后的双入口（覆盖旧“必须 Firebase 登录”）：
     · 「免登录联机」：游客凭证（POST /api/online/guest），全程不调用/不加载/不等待 Firebase。
     · 「账号登录联机（Firebase）」：点按钮只跳 /index.html?onlineLogin=1&return=...，
       由 index 的 login.js + js/online-login.js 完成登录后带 onlineAccount=1 回跳；
       本文件只在「账号回跳页 / 账号按钮」路径通过 window.MMOwner.onChange 懒初始化 Firebase Auth。
     · 两种身份进同一批房间、同一套权限，只是 authType 不同。

   本文件只做：联机入口/双入口选择弹窗、共享大厅、共享对局条、游客凭证、房间 API、
   轮询会话。不渲染任何棋盘、不执行任何一条游戏规则动作 —— 游戏页通过 onRoom/sendAction 接入。

   对外接口（window.MMOnline）：
     GAMES, VERSION, getApiBase()
     getAuth(), loginAsGuest(nickname), loginWithAccount(opts), clearAuth()
     getGuestNickname(), setGuestNickname(nickname)
     request(method, path, body, opts)
     createRoom(game), joinRoom(code), getRoom(code), startRoom(code),
     submitAction(code, actionId, seq, action), leaveRoom(code), kickSeat(code, seat)
     createSession({ game, code?, autoResume?, onRoom, onStatus, onError, initialRoom? })
     mount({ game, buttonContainer?, barContainer?, useSharedBar?, onEnterRoom, onLeaveRoom,
             onRoom, onStatus, onError }) -> controller
     getSession(), joinFromCurrentUrl()

   集成示例见证据目录 REPORT.md。重要约束：
     · 脚本加载时不发任何请求、不加载/不初始化 Firebase、不预连接、不自动打开弹窗。
     · 游客函数路径绝不触碰 window.MMOwner / window.firebase（仅账号回跳/账号登录分支才用 MMOwner.onChange）。
     · 日志/错误文案不包含 token、email、IP、Authorization；UI 身份只显示「游客」/「账号」+昵称。
     · 不修改游戏页样式：所有 UI 类名以 .mm-online- 开头，样式只注入自己的 <style id="mm-online-style">。
   ========================================================================== */
(function () {
  "use strict";

  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.MMOnline && window.MMOnline.__loaded) return;

  var VERSION = "1.0.0";
  var DEFAULT_API_BASE = "https://maomao-admin-api.onrender.com";
  var POLL_MS = 900;
  var DEFAULT_TIMEOUT_MS = 25000;
  var DEFAULT_ACCOUNT_TIMEOUT_MS = 15000;

  var GAMES = {
    airplane: { name: "飞行棋", capacity: 4 },
    monopoly: { name: "大富翁", capacity: 8 },
    junqi: { name: "军旗", capacity: 2 },
    xiangqi: { name: "中国象棋", capacity: 2 },
    chess: { name: "国际象棋", capacity: 2 },
    gomoku: { name: "五子棋", capacity: 2 },
    go: { name: "围棋", capacity: 2 },
    tictactoe: { name: "井字棋（消失版）", capacity: 2 }
  };

  var K_NICK = "mm_online_guest_nick";
  var K_TOKEN = "mm_online_guest_token";
  var K_SESSION = "mm_online_session";        // sessionStorage：本标签页正在参与的房间
  var memLocal = {};
  var memSession = {};

  /* ======================================================================
     1. 基础工具
     ====================================================================== */
  function storeGet(kind, key) {
    try {
      var s = kind === "session" ? window.sessionStorage : window.localStorage;
      return s.getItem(key);
    } catch (e) {
      return (kind === "session" ? memSession : memLocal)[key] || null;
    }
  }
  function storeSet(kind, key, val) {
    try {
      var s = kind === "session" ? window.sessionStorage : window.localStorage;
      s.setItem(key, String(val));
    } catch (e) {
      (kind === "session" ? memSession : memLocal)[key] = String(val);
    }
  }
  function storeRemove(kind, key) {
    try {
      var s = kind === "session" ? window.sessionStorage : window.localStorage;
      s.removeItem(key);
    } catch (e) {
      delete (kind === "session" ? memSession : memLocal)[key];
    }
  }
  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }
  function escHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function closestEl(el, selector) {
    while (el && el !== document) {
      if (el.nodeType === 1 && typeof el.matches === "function" && el.matches(selector)) return el;
      el = el.parentNode;
    }
    return null;
  }
  function gameMeta(game) {
    var key = String(game == null ? "" : game).trim().toLowerCase();
    if (!key || !Object.prototype.hasOwnProperty.call(GAMES, key)) return null;
    return { key: key, name: GAMES[key].name, capacity: GAMES[key].capacity };
  }
  function detectGameFromPath() {
    try {
      var m = /\/games\/([a-z0-9]+)(?:\/|\.html)/i.exec(window.location.pathname || "");
      if (m && gameMeta(m[1])) return m[1].toLowerCase();
    } catch (e) {}
    return null;
  }
  function cleanNickname(v) {
    var s = String(v == null ? "" : v)
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!s) return "";
    var chars = Array.from(s);
    if (chars.length > 16) chars = chars.slice(0, 16);
    return chars.join("").trim();
  }
  function randomGuestNickname() {
    return "游客" + String(1000 + Math.floor(Math.random() * 9000));
  }
  function getStoredOrCreateNickname() {
    var n = cleanNickname(storeGet("local", K_NICK));
    if (!n) {
      n = randomGuestNickname();
      storeSet("local", K_NICK, n);
    }
    return n;
  }
  function cleanCode(v) {
    return String(v == null ? "" : v).replace(/\s+/g, "").trim().toUpperCase();
  }
  function isValidCode(code) {
    return /^[A-Z0-9]{6}$/.test(code);
  }
  function assertCode(code) {
    var c = cleanCode(code);
    if (!isValidCode(c)) {
      throw omError("联机码是 6 位字母/数字，请检查后再试", "INVALID_CODE");
    }
    return c;
  }
  function getUrlParam(name) {
    try {
      return new URLSearchParams(window.location.search).get(name);
    } catch (e) {
      var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(window.location.search || "");
      return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : null;
    }
  }
  function setUrlParams(updates) {
    try {
      var url = new URL(window.location.href);
      Object.keys(updates).forEach(function (k) {
        if (updates[k] === null || updates[k] === undefined || updates[k] === "") url.searchParams.delete(k);
        else url.searchParams.set(k, String(updates[k]));
      });
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    } catch (e) {}
  }
  function buildInviteLink(code) {
    return window.location.origin + window.location.pathname + "?room=" + encodeURIComponent(code);
  }
  function readMarker() {
    var raw = storeGet("session", K_SESSION);
    if (!raw) return null;
    try {
      var m = JSON.parse(raw);
      return (m && typeof m === "object") ? m : null;
    } catch (e) { return null; }
  }
  function writeMarker(code, game, authType) {
    storeSet("session", K_SESSION, JSON.stringify({ code: code, game: game, authType: authType, at: Date.now() }));
  }
  function clearMarker() { storeRemove("session", K_SESSION); }

  /* ======================================================================
     2. 错误对象与 HTTP 错误映射
     ====================================================================== */
  function omError(message, code, status, extra) {
    var err = new Error(message || "联机服务暂时不可用");
    err.name = "MMOnlineError";
    err.code = code || "ERROR";
    if (status != null) err.status = status;
    if (extra) {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) err[k] = extra[k];
      }
    }
    return err;
  }
  function isTransientCode(code) {
    return code === "NETWORK" || code === "TIMEOUT" || code === "SERVER_ERROR" || code === "RATE_LIMITED";
  }
  function isFatalPollError(err) {
    var c = err && err.code;
    return c === "NOT_MEMBER" || c === "REMOVED" || c === "ROOM_FINISHED" || c === "ROOM_NOT_FOUND" ||
      c === "AUTH_INVALID" || c === "ROOM_FULL" || c === "FORBIDDEN" || c === "ROOM_STATE" ||
      c === "BAD_RESPONSE" || c === "INVALID_CODE" || c === "NO_AUTH";
  }
  function normalizeHttpError(status, data, text) {
    data = data && typeof data === "object" ? data : {};
    var code = String(data.code || data.errorCode || "").toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    var rawMsg = "";
    if (typeof data.error === "string") rawMsg = data.error;
    else if (data.error && typeof data.error === "object") rawMsg = data.error.message || data.error.code || "";
    if (!rawMsg && typeof data.message === "string") rawMsg = data.message;
    if (!rawMsg && typeof text === "string") rawMsg = text.slice(0, 200);
    var msg = String(rawMsg || "").trim();
    var low = msg.toLowerCase();

    var authLike = /^(AUTH|UNAUTH|TOKEN|INVALID_TOKEN|INVALID_CREDENTIALS|GUEST_|SESSION_|CREDENTIALS|UNAUTHORIZED)/.test(code) ||
      /token|凭证|登录|认证|鉴权|未授权|身份无效|身份已失效|credentials/.test(low);
    var fullLike = /FULL/.test(code) ||
      /已满|满员|没有空位|无空位|没座|没有座位|无座|no seat|room is full|\bfull\b/.test(low);
    var finishedLike = /(FINISHED|ENDED|GAME_OVER|ALREADY_ENDED|COMPLETED)/.test(code) ||
      /已结束|已经结束|对局结束|房间结束|finished|ended/.test(low);
    var notFoundLike = /(ROOM_NOT_FOUND|NOT_FOUND|NO_ROOM)/.test(code) ||
      /不存在|找不到|not found/.test(low);
    var removedLike = /(KICKED|REMOVED|BANNED)/.test(code) || /被移出|被踢|踢出/.test(low);
    var offlineLike = /(OFFLINE|DISCONNECT|DISCONNECTED)/.test(code) || /掉线|离线|连接已断开/.test(low);
    var notHostLike = /(NOT_HOST|NOT_OWNER)/.test(code) || /房主/.test(msg);
    var notMemberLike = /(NOT_MEMBER|FORBIDDEN|NOT_IN_ROOM)/.test(code) ||
      /不在.*房间|不是.*成员|未加入|无权|没有权限/.test(low);
    var result;

    if (status === 429 || code === "RATE_LIMITED" || /频繁|too many|rate limit/.test(low)) {
      result = ["操作太频繁，请稍后再试", "RATE_LIMITED"];
    } else if (status === 401) {
      result = ["身份凭证已失效，请重试", "AUTH_INVALID"];
    } else if (fullLike) {
      result = ["房间已满，暂时没有空位", "ROOM_FULL"];
    } else if (finishedLike) {
      result = ["这局已经结束了", "ROOM_FINISHED"];
    } else if (status === 404 || /(ROOM_NOT_FOUND|NOT_FOUND|NO_ROOM)/.test(code)) {
      result = ["房号不存在，请检查 6 位联机码", "ROOM_NOT_FOUND"];
    } else if (removedLike) {
      result = ["你已被移出房间", "REMOVED"];
    } else if (offlineLike) {
      result = ["连接已断开，请重新加入房间", "OFFLINE"];
    } else if (authLike) {
      result = ["身份凭证已失效，请重试", "AUTH_INVALID"];
    } else if (notFoundLike) {
      result = ["房号不存在，请检查 6 位联机码", "ROOM_NOT_FOUND"];
    } else if (status === 403) {
      if (notHostLike) result = ["只有房主可以执行这个操作", "NOT_HOST"];
      else if (notMemberLike) result = ["你已不在这个房间中（可能已离开或被移出）", "NOT_MEMBER"];
      else if (/TURN/.test(code) || /轮到你|回合|\bturn\b/.test(low)) result = ["还没轮到你行动", "NOT_YOUR_TURN"];
      else if (/(ILLEGAL|INVALID_ACTION|BAD_ACTION)/.test(code) || /非法|无效|不允许|不能/.test(low)) {
        result = [msg || "这个操作现在不能执行", "ILLEGAL_ACTION"];
      } else if (/SEQ|STALE|CONFLICT/.test(code)) {
        result = ["房间状态已更新，正在重试", "SEQ_CONFLICT"];
      } else if (/(PLAYING|IN_PROGRESS|STARTED)/.test(code) || /已开始|进行中/.test(low)) {
        result = [msg || "对局已经开始，只有原玩家可以重连", "ROOM_IN_PROGRESS"];
      } else {
        result = [msg || "没有权限执行这个操作", "FORBIDDEN"];
      }
    } else if (status === 409) {
      if (/SEQ|STALE|VERSION|CONFLICT/.test(code) ||
        /seq|序号|版本|冲突|状态已更新|stale|conflict/.test(low)) {
        result = ["房间状态已更新，正在重试", "SEQ_CONFLICT"];
      } else if (/(PLAYING|IN_PROGRESS|STARTED)/.test(code) || /已开始|进行中|未开始|waiting/.test(low)) {
        result = [msg || "当前状态不能执行这个操作", "ROOM_STATE"];
      } else {
        result = [msg || "当前状态不能执行这个操作", "CONFLICT"];
      }
    } else if (status === 400) {
      if (/(ILLEGAL|INVALID_ACTION|BAD_ACTION)/.test(code) || /非法|无效|不允许|错误|invalid|illegal/.test(low)) {
        result = [msg || "这个操作无效", "ILLEGAL_ACTION"];
      } else {
        result = [msg || "请求无效", "BAD_REQUEST"];
      }
    } else if (status >= 500) {
      result = ["服务器开小差了，请稍后重试", "SERVER_ERROR"];
    } else {
      result = [msg || ("联机服务返回错误（HTTP " + status + "）"), code || ("HTTP_" + status)];
    }
    var e = omError(result[0], result[1], status, { serverCode: code || null, rawMessage: msg });
    if (result[1] === "SEQ_CONFLICT") e.seqConflict = true;
    if (/(NOT_YOUR_TURN|YOUR_TURN)/.test(code)) {
      e.code = "NOT_YOUR_TURN";
      e.message = "还没轮到你行动";
    }
    return e;
  }

  /* ======================================================================
     3. 身份状态（游客 / 账号）
     ====================================================================== */
  var authState = null;         // 当前激活身份：{type,token,nickname,user?}
  var authEpoch = 0;
  var guestClaimPromise = null;
  var accountRefreshPromise = null;
  var accountFlowHandle = null; // 共享的账号流程句柄：{promise,cancel}

  function setAuth(next) {
    authState = next || null;
    authEpoch += 1;
    return authState;
  }
  function getAuth() {
    if (!authState) return null;
    var out = { type: authState.type, token: authState.token, nickname: authState.nickname };
    if (authState.type === "account" && authState.user) out.user = authState.user;
    return out;
  }
  function clearAuth() { setAuth(null); }
  function getGuestNickname() {
    return cleanNickname(storeGet("local", K_NICK)) || "";
  }
  function setGuestNickname(nickname) {
    var n = cleanNickname(nickname);
    if (!n) throw omError("游客昵称需要 1–16 个字", "INVALID_NICKNAME");
    storeSet("local", K_NICK, n);
    return n;
  }
  function accountNickname(user) {
    var n = cleanNickname(user && user.displayName);
    if (n) return n;
    var uid = String((user && user.uid) || "");
    var suffix = uid ? uid.slice(-4) : "";
    return cleanNickname("用户" + suffix) || "用户";
  }

  /* ---- 游客凭证：只在免登录路径调用，绝不触碰 Firebase/MMOwner ---- */
  async function acquireGuest(nickname) {
    var res = await request("POST", "/api/online/guest", { nickname: nickname }, { auth: false, noGetRetry: true });
    var token = res && (res.token || res.guestToken || (res.guest && res.guest.token));
    if (!token || typeof token !== "string") {
      throw omError("领取游客凭证失败，请稍后重试", "BAD_RESPONSE", 200);
    }
    var finalNick = cleanNickname(res.nickname) || nickname;
    storeSet("local", K_TOKEN, token);
    storeSet("local", K_NICK, finalNick);
    return setAuth({ type: "guest", token: token, nickname: finalNick });
  }
  async function doStartGuest(rawNickname) {
    var storedNick = cleanNickname(storeGet("local", K_NICK));
    var nick = cleanNickname(rawNickname);
    var rawProvided = !!nick;
    if (!nick) nick = storedNick || randomGuestNickname();
    storeSet("local", K_NICK, nick);
    var storedToken = storeGet("local", K_TOKEN);
    // 已有凭证且昵称未变 -> 直接复用（不再 POST /guest）；改昵称则需要重新领取，房间显示名才会一致。
    var needClaim = !storedToken || (storedNick && storedNick !== nick) || (!storedNick && rawProvided);
    if (storedToken && !needClaim) {
      if (authState && authState.type === "guest" && authState.token === storedToken) return authState;
      return setAuth({ type: "guest", token: storedToken, nickname: nick });
    }
    return acquireGuest(nick);
  }
  function startGuest(rawNickname) {
    if (guestClaimPromise) return guestClaimPromise;
    var p = doStartGuest(rawNickname);
    guestClaimPromise = p;
    var clear = function () { if (guestClaimPromise === p) guestClaimPromise = null; };
    p.then(clear, clear);
    return p;
  }
  function loginAsGuest(nickname) { return startGuest(nickname); }

  async function refreshGuestAfterInvalid(usedToken) {
    if (!authState || authState.type !== "guest") return authState;
    if (guestClaimPromise) return guestClaimPromise;
    if (authState.token !== usedToken) return authState;
    var nick = authState.nickname || getStoredOrCreateNickname();
    storeRemove("local", K_TOKEN);   // 旧凭证已失效：先清除，再重新领取
    return startGuest(nick);
  }

  async function refreshAccountToken(user) {
    if (!authState || authState.type !== "account" || !user) {
      throw omError("账号登录已失效，请重新登录", "AUTH_INVALID");
    }
    if (authState.user !== user) return authState;
    if (accountRefreshPromise) return accountRefreshPromise;
    var p = Promise.resolve().then(function () {
      if (typeof user.getIdToken !== "function") throw omError("账号凭证无法刷新", "AUTH_INVALID");
      return user.getIdToken(true);
    }).then(function (token) {
      if (!token || typeof token !== "string") throw omError("账号凭证刷新失败", "AUTH_INVALID");
      if (authState && authState.type === "account" && authState.user === user) {
        setAuth({ type: "account", token: token, nickname: authState.nickname, user: user });
      }
      return authState;
    });
    accountRefreshPromise = p;
    var clear = function () { if (accountRefreshPromise === p) accountRefreshPromise = null; };
    p.then(clear, clear);
    return p;
  }

  /* ---- 账号：仅账号回跳/账号按钮流程调用 MMOwner.onChange 懒加载 Firebase Auth ---- */
  function acquireAccountAuth(opts) {
    opts = opts || {};
    var configured = Number(window.MM_ONLINE_ACCOUNT_TIMEOUT_MS);
    var timeoutMs = (opts.timeout != null ? Number(opts.timeout) : (configured > 0 ? configured : DEFAULT_ACCOUNT_TIMEOUT_MS));
    if (!(timeoutMs > 0)) timeoutMs = DEFAULT_ACCOUNT_TIMEOUT_MS;
    var startEpoch = authEpoch;
    var cancelFn = null;

    var promise = new Promise(function (resolve, reject) {
      var owner = window.MMOwner;
      if (!owner || typeof owner.onChange !== "function") {
        reject(omError("登录组件未加载，暂时无法使用账号联机；请改用免登录联机", "ACCOUNT_UNAVAILABLE"));
        return;
      }
      var done = false;
      var unsub = null;
      var timer = null;
      var anonTimer = null;
      var sawCallback = false;
      var sawAnonymous = false;
      var gotUser = false;

      function cleanup() {
        if (timer) { clearTimeout(timer); timer = null; }
        if (anonTimer) { clearTimeout(anonTimer); anonTimer = null; }
        if (typeof unsub === "function") {
          var u = unsub; unsub = null;
          try { u(); } catch (e) {}
        }
      }
      function finishReject(message, code) {
        if (done) return;
        done = true;
        cleanup();
        reject(omError(message, code || "ACCOUNT_FAILED"));
      }
      cancelFn = function () { finishReject("已取消账号登录", "ACCOUNT_CANCELLED"); };

      function finishUser(user) {
        if (done || gotUser) return;
        gotUser = true;
        var p;
        try {
          p = user.getIdToken();
        } catch (e) { p = Promise.reject(e); }
        Promise.resolve(p).catch(function () {
          try { return user.getIdToken(true); } catch (e) { return Promise.reject(e); }
        }).then(function (token) {
          if (done) return;
          if (!token || typeof token !== "string") {
            finishReject("获取账号凭证失败，请重新登录后再试", "ACCOUNT_TOKEN_FAILED");
            return;
          }
          if (authEpoch !== startEpoch) {
            finishReject("账号登录流程已被新的身份选择取消", "ACCOUNT_CANCELLED");
            return;
          }
          var auth = { type: "account", token: token, nickname: accountNickname(user), user: user };
          done = true;
          cleanup();
          setAuth(auth);
          resolve(auth);
        }, function () {
          finishReject("获取账号凭证失败，请重新登录后再试", "ACCOUNT_TOKEN_FAILED");
        });
      }

      function onAuth(isOwner, user) {
        if (done) return;
        sawCallback = true;
        if (user && !user.isAnonymous) {
          if (anonTimer) { clearTimeout(anonTimer); anonTimer = null; }
          finishUser(user);
        } else if (user && user.isAnonymous) {
          sawAnonymous = true;
          // 匿名账号不是站内真实账号：给极短宽限（万一紧接着切到真实账号），否则快速回选择页
          if (!anonTimer) {
            anonTimer = setTimeout(function () {
              if (done) return;
              if (sawAnonymous) {
                finishReject("当前是匿名/游客账号，不能用于账号联机；请使用站内真实账号登录", "ACCOUNT_ANONYMOUS");
              }
            }, Math.min(1200, timeoutMs));
          }
        }
        // 回调为 null：可能 Firebase 正在恢复会话，继续等到超时（若之后有非匿名 user 会立刻成功）
      }

      timer = setTimeout(function () {
        if (done) return;
        if (sawAnonymous) {
          finishReject("当前是匿名/游客账号，不能用于账号联机；请使用站内真实账号登录", "ACCOUNT_ANONYMOUS");
        } else if (sawCallback) {
          finishReject("没有检测到已登录的站内账号，请重新登录后再试", "ACCOUNT_NOT_LOGGED_IN");
        } else {
          finishReject("账号登录组件加载超时，请检查网络后重试", "ACCOUNT_TIMEOUT");
        }
      }, timeoutMs);

      try {
        unsub = owner.onChange(onAuth);
      } catch (e) {
        finishReject("账号登录组件初始化失败，请稍后重试", "ACCOUNT_INIT_FAILED");
        return;
      }
      if (done && typeof unsub === "function") {
        var u2 = unsub; unsub = null;
        try { u2(); } catch (e) {}
      }
    });
    promise.cancel = function () { if (cancelFn) cancelFn(); };
    return promise;
  }
  function beginAccountFlow(opts) {
    if (accountFlowHandle) return accountFlowHandle;
    var p = acquireAccountAuth(opts || {});
    var handle = {
      promise: p,
      cancel: function () { if (typeof p.cancel === "function") p.cancel(); }
    };
    accountFlowHandle = handle;
    var clear = function () { if (accountFlowHandle === handle) accountFlowHandle = null; };
    p.then(clear, clear);
    return handle;
  }
  function loginWithAccount(opts) {
    if (authState && authState.type === "account" && authState.token) return Promise.resolve(getAuth());
    return beginAccountFlow(opts || {}).promise.then(function () { return getAuth(); });
  }

  /* ======================================================================
     4. 网络请求（超时 25s；GET 可重试一次；过期凭证刷新一次；不打印敏感信息）
     ====================================================================== */
  function getApiBase() {
    var b = (typeof window.MM_ONLINE_API_BASE === "string" && window.MM_ONLINE_API_BASE)
      ? window.MM_ONLINE_API_BASE : DEFAULT_API_BASE;
    return String(b).replace(/\/+$/, "");
  }
  function rawFetch(method, path, body, opts, headers) {
    return new Promise(function (resolve, reject) {
      var url = getApiBase() + (path.charAt(0) === "/" ? path : "/" + path);
      var timeoutMs = Number(opts && opts.timeout);
      if (!(timeoutMs > 0)) timeoutMs = Number(window.MM_ONLINE_TIMEOUT_MS);
      if (!(timeoutMs > 0)) timeoutMs = DEFAULT_TIMEOUT_MS;
      var controller = null;
      var timer = null;
      try { if (typeof AbortController === "function") controller = new AbortController(); } catch (e) {}
      var fin = false;
      function done() {
        if (fin) return;
        fin = true;
        if (timer) { clearTimeout(timer); timer = null; }
      }
      if (controller) {
        timer = setTimeout(function () {
          if (fin) return;
          try { controller.abort(); } catch (e) {}
          done();
          reject(omError("服务器唤醒中，请稍等", "TIMEOUT", 0, { retryable: true }));
        }, timeoutMs);
      }
      var init = {
        method: method,
        headers: headers,
        cache: "no-store",
        credentials: "omit",
        mode: "cors"
      };
      if (body !== undefined && body !== null && method !== "GET" && method !== "HEAD") {
        init.body = JSON.stringify(body);
      }
      if (controller) init.signal = controller.signal;
      var p;
      try { p = fetch(url, init); } catch (e) {
        done();
        reject(omError("服务器唤醒中，请稍等", "NETWORK", 0, { retryable: true }));
        return;
      }
      Promise.resolve(p).then(function (res) {
        return res.text().then(function (text) { return { res: res, text: text }; });
      }).then(function (r) {
        done();
        var data = null;
        if (r.text) {
          try { data = JSON.parse(r.text); } catch (e) { data = null; }
        }
        resolve({ ok: r.res.ok, status: r.res.status, data: data, text: r.text });
      }, function (err) {
        done();
        if (err && err.name === "AbortError") {
          reject(omError("服务器唤醒中，请稍等", "TIMEOUT", 0, { retryable: true }));
        } else {
          reject(omError("服务器唤醒中，请稍等", "NETWORK", 0, { retryable: true }));
        }
      });
    });
  }

  async function request(method, path, body, opts) {
    opts = opts || {};
    var m = String(method || "GET").toUpperCase();
    var needAuth = opts.auth !== false;
    var authRetried = false;
    var getRetried = false;
    var authRefreshed = false;
    var p = String(path || "");
    if (p.charAt(0) !== "/") throw omError("请求路径无效", "BAD_REQUEST");

    while (true) {
      var headers = { "Accept": "application/json" };
      if (body !== undefined && body !== null && m !== "GET" && m !== "HEAD") {
        headers["Content-Type"] = "application/json";
      }
      var usedAuth = null;
      if (needAuth) {
        usedAuth = authState;
        if (!usedAuth || !usedAuth.token) {
          throw omError("请先选择免登录联机或账号登录", "NO_AUTH");
        }
        headers["Authorization"] = "Bearer " + usedAuth.token;
      }
      var res;
      try {
        res = await rawFetch(m, p, body, opts, headers);
      } catch (netErr) {
        if (m === "GET" && opts.noGetRetry !== true && !getRetried) {
          getRetried = true;
          await sleep(350);
          continue;
        }
        netErr.retryable = true;
        throw netErr;
      }
      if (res.ok) {
        var data = res.data || {};
        if (data && data.ok === false) {
          throw normalizeHttpError(res.status, data, res.text);
        }
        return data;
      }
      var err = normalizeHttpError(res.status, res.data, res.text);
      if (m === "GET" && opts.noGetRetry !== true && !getRetried && (res.status >= 500 || res.status === 429)) {
        getRetried = true;
        await sleep(350);
        continue;
      }
      if (needAuth && !authRetried && opts.noAuthRetry !== true && err.code === "AUTH_INVALID" &&
          usedAuth && authState === usedAuth) {
        authRetried = true;
        try {
          if (usedAuth.type === "guest") {
            await refreshGuestAfterInvalid(usedAuth.token);
          } else if (usedAuth.type === "account") {
            await refreshAccountToken(usedAuth.user);
          } else {
            throw omError("身份无效", "AUTH_INVALID");
          }
        } catch (refreshErr) {
          if (refreshErr && isTransientCode(refreshErr.code)) {
            refreshErr.retryable = true;
            throw refreshErr;
          }
          throw omError(
            usedAuth.type === "account"
              ? "账号登录已过期，请重新登录后再试"
              : "游客凭证已失效，重新领取失败，请重试",
            "AUTH_INVALID", res.status, { cause: refreshErr }
          );
        }
        authRefreshed = true;
        continue;
      }
      if (authRefreshed) err.authRefreshed = true;
      throw err;
    }
  }

  function extractRoom(res) {
    if (res && res.room && typeof res.room === "object") return res.room;
    if (res && typeof res.code === "string" && typeof res.status === "string") return res;
    return null;
  }
  async function apiCreateRoom(game) {
    var meta = gameMeta(game);
    if (!meta) throw omError("不支持的游戏类型", "UNKNOWN_GAME");
    var res = await request("POST", "/api/online/rooms", { game: meta.key });
    var room = extractRoom(res);
    if (!room) throw omError("服务器返回的房间数据异常", "BAD_RESPONSE", 200);
    return room;
  }
  async function apiJoinRoom(code) {
    var c = assertCode(code);
    var res = await request("POST", "/api/online/rooms/join", { code: c });
    var room = extractRoom(res);
    if (!room) throw omError("服务器返回的房间数据异常", "BAD_RESPONSE", 200);
    return room;
  }
  async function apiGetRoom(code) {
    var c = assertCode(code);
    var res = await request("GET", "/api/online/rooms/" + encodeURIComponent(c));
    var room = extractRoom(res);
    if (!room) throw omError("服务器返回的房间数据异常", "BAD_RESPONSE", 200);
    return room;
  }
  async function apiStartRoom(code) {
    var c = assertCode(code);
    var res = await request("POST", "/api/online/rooms/" + encodeURIComponent(c) + "/start", {}, { noGetRetry: true });
    var room = extractRoom(res);
    if (room) return room;
    return apiGetRoom(c);
  }
  async function apiSubmitAction(code, actionId, seq, action) {
    var c = assertCode(code);
    var res = await request("POST", "/api/online/rooms/" + encodeURIComponent(c) + "/action",
      { actionId: actionId, seq: seq, action: action }, { noGetRetry: true });
    return res;
  }
  async function apiLeaveRoom(code) {
    var c = assertCode(code);
    return request("POST", "/api/online/rooms/" + encodeURIComponent(c) + "/leave", {}, { noGetRetry: true });
  }
  async function apiKickSeat(code, seat) {
    var c = assertCode(code);
    var s = Number(seat);
    if (!isFinite(s) || Math.floor(s) !== s || s < 0) {
      throw omError("座位号无效", "INVALID_SEAT");
    }
    var res = await request("POST", "/api/online/rooms/" + encodeURIComponent(c) + "/kick", { seat: s }, { noGetRetry: true });
    var room = extractRoom(res);
    if (room) return room;
    return apiGetRoom(c);
  }

  /* ======================================================================
     5. 会话：轮询 / 重连 / 动作幂等 / seq 冲突重试
     ====================================================================== */
  var currentSession = null;
  var activeMount = null;   // 由 UI 部分赋值
  var urlAccountHandled = false;

  function roomJson(room) {
    try { return JSON.stringify(room); } catch (e) { return ""; }
  }
  function currentSeq(room) {
    if (!room) return 0;
    if (typeof room.seq === "number") return room.seq;
    if (typeof room.version === "number") return room.version;
    return 0;
  }
  function genActionId() {
    var rand = "";
    try {
      var arr = new Uint8Array(9);
      window.crypto.getRandomValues(arr);
      for (var i = 0; i < arr.length; i++) rand += ("0" + arr[i].toString(16)).slice(-2);
    } catch (e) {
      rand = Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 10);
    }
    var id = "a" + Date.now().toString(36) + rand;
    id = id.replace(/[^A-Za-z0-9_-]/g, "");
    if (id.length < 8) id += Math.random().toString(36).slice(2, 10);
    return id.slice(0, 64);
  }
  function jsonKey(v) {
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  }
  function canAutoGuestResume(code, game) {
    var marker = readMarker();
    return !!(marker && marker.code === code && marker.game === game &&
      marker.authType === "guest" && storeGet("local", K_TOKEN));
  }

  function createSession(options) {
    options = options || {};
    var meta = gameMeta(options.game);
    if (!meta) throw omError("不支持的游戏类型", "UNKNOWN_GAME");
    var initialCode = cleanCode(options.code);
    if (!initialCode) initialCode = cleanCode(getUrlParam("room"));
    if (initialCode && !isValidCode(initialCode)) initialCode = "";

    var s = {
      game: meta.key,
      code: initialCode || null,
      room: null,
      state: "idle",
      net: { state: "idle", message: "" },
      subscribers: [],
      _started: false,
      _startPromise: null,
      _stopped: false,
      _finished: false,
      _leaving: false,
      _paused: false,
      _timer: null,
      _queue: Promise.resolve(),
      _pollQueued: false,
      _netFails: 0,
      _pending: null,
      _lastNotifiedKey: "",
      _listenersInstalled: false,
      _rejoinTried: false,
      _leavePromise: null,
      _onlineShown: false
    };

    function emitError(err) {
      if (typeof options.onError === "function") {
        try { options.onError(err); } catch (e) {}
      }
    }
    function statusSnapshot() {
      return { state: s.net.state, message: s.net.message, roomStatus: s.room ? s.room.status : null };
    }
    function emitSubscribers() {
      var subs = s.subscribers.slice();
      var st = statusSnapshot();
      for (var i = 0; i < subs.length; i++) {
        try { subs[i](s.room, st); } catch (e) {}
      }
    }
    function emitStatus(state, message) {
      message = message || "";
      if (s.net.state === state && s.net.message === message) return;
      s.net = { state: state, message: message };
      var snap = statusSnapshot();
      if (typeof options.onStatus === "function") {
        try { options.onStatus(snap); } catch (e) {}
      }
      emitSubscribers();
    }
    function enqueue(fn) {
      var run = s._queue.then(fn);
      s._queue = run.then(function () {}, function () {});
      return run;
    }
    function clearTimer() {
      if (s._timer) { clearTimeout(s._timer); s._timer = null; }
    }
    function schedule(delay) {
      clearTimer();
      if (s._stopped || s._finished || s._leaving) return;
      if (typeof document !== "undefined" && document.hidden) { s._paused = true; return; }
      s._timer = setTimeout(function () {
        s._timer = null;
        poll();
      }, delay);
    }
    function installListeners() {
      if (s._listenersInstalled) return;
      s._listenersInstalled = true;
      if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
      if (typeof window !== "undefined") {
        window.addEventListener("offline", onOffline);
        window.addEventListener("online", onOnline);
      }
    }
    function removeListeners() {
      if (!s._listenersInstalled) return;
      s._listenersInstalled = false;
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
      if (typeof window !== "undefined") {
        window.removeEventListener("offline", onOffline);
        window.removeEventListener("online", onOnline);
      }
    }
    function onVisibility() {
      if (s._stopped || s._finished || s._leaving) return;
      if (document.hidden) {
        s._paused = true;
        clearTimer();
        emitStatus("paused", "页面在后台，已暂停刷新");
      } else if (s._paused) {
        s._paused = false;
        if (s._netFails >= 2) emitStatus("reconnecting", "网络不稳定，正在自动重试…");
        else if (s._netFails > 0) emitStatus("reconnecting", "正在恢复连接…");
        else if (s.net.state === "paused") emitStatus("online", "");
        poll();
      }
    }
    function onOffline() {
      if (s._stopped || s._finished || s._leaving) return;
      emitStatus("offline", "网络已断开，正在重连…");
    }
    function onOnline() {
      if (s._stopped || s._finished || s._leaving || document.hidden) return;
      if (s.net.state === "offline" || s.net.state === "waking" || s.net.state === "reconnecting" || s._netFails > 0) {
        clearTimer();
        if (s._netFails >= 2) emitStatus("reconnecting", "网络不稳定，正在自动重试…");
        else emitStatus("reconnecting", "正在重新连接…");
        poll();
      }
    }

    function applyRoom(room, force) {
      if (!room || typeof room !== "object") return s.room;
      if (room.code) room.code = cleanCode(room.code);
      if (!s.code && room.code) s.code = room.code;
      var key = roomJson(room);
      var changed = force === true || key !== s._lastNotifiedKey;
      s.room = room;
      if (room.status === "finished") {
        s._finished = true;
        clearTimer();
        removeListeners();
      }
      if (changed) {
        s._lastNotifiedKey = key;
        if (typeof options.onRoom === "function") {
          try { options.onRoom(room); } catch (e) {}
        }
        emitSubscribers();
      }
      if (room.status === "finished") {
        emitStatus("stopped", "对局已结束");
      }
      return room;
    }
    async function fetchRoomApply() {
      if (!s.code) throw omError("还没有联机码，请先创建或加入房间", "NO_ROOM");
      var room = await apiGetRoom(s.code);
      applyRoom(room);
      if (!s._lastNotifiedKey) s._lastNotifiedKey = roomJson(room);
      return room;
    }
    function failFatal(err) {
      if (s._stopped) {
        if (err) { err.fatal = true; emitError(err); }
        return;
      }
      s._stopped = true;
      s._finished = true;
      s._leaving = false;
      clearTimer();
      removeListeners();
      s.state = "error";
      var e = err || omError("联机已中断", "ERROR");
      e.fatal = true;
      emitStatus("error", e.message || "联机已中断");
      emitError(e);
    }
    function handlePollError(err) {
      if (s._stopped || s._finished || s._leaving) return;
      // 游客凭证失效 → 请求层已重新领取；若因此丢失成员身份，自动尝试重新加入一次
      if (err && err.code === "NOT_MEMBER" && err.authRefreshed && !s._rejoinTried &&
          authState && authState.type === "guest" && s.code) {
        s._rejoinTried = true;
        enqueue(function () { return apiJoinRoom(s.code); }).then(function (room) {
          s._rejoinTried = false;
          if (s._stopped || s._leaving) return;
          s._netFails = 0;
          applyRoom(room, true);
          emitStatus("online", "已重新连接");
          if (!s._finished) schedule(POLL_MS);
        }, function (joinErr) {
          s._rejoinTried = false;
          failFatal(joinErr);
        });
        return;
      }
      if (isFatalPollError(err)) { failFatal(err); return; }
      s._netFails += 1;
      var state, message;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        state = "offline"; message = "网络已断开，正在重连…";
      } else if (s._netFails === 1) {
        state = "waking"; message = "服务器唤醒中，请稍等…";
      } else {
        // 连续失败 >= 2：对局条/大厅网络行给出明确可见提示（恢复后由 poll 成功分支清除）。
        state = "reconnecting"; message = "网络不稳定，正在自动重试…";
      }
      emitStatus(state, message);
      if (s._netFails === 1) emitError(err);
      var delays = [1200, 2500, 4000, 6000];
      schedule(delays[Math.min(s._netFails - 1, delays.length - 1)]);
    }
    function poll() {
      if (s._stopped || s._finished || s._leaving) return;
      if (typeof document !== "undefined" && document.hidden) { s._paused = true; return; }
      clearTimer();
      if (s._pollQueued) return;
      s._pollQueued = true;
      enqueue(function () {
        s._pollQueued = false;
        if (s._stopped || s._finished || s._leaving) return null;
        return fetchRoomApply();
      }).then(function (room) {
        if (room === null || s._stopped || s._finished || s._leaving) return;
        var recovered = s._netFails > 0;
        s._netFails = 0;
        if (recovered) emitStatus("online", "已重新连接");
        else if (s.net.state !== "online") emitStatus("online", "");
        else if (s.net.message) emitStatus("online", "");
        s._onlineShown = true;
        s.state = "active";
        schedule(POLL_MS);
      }, function (err) {
        s._pollQueued = false;
        handlePollError(err);
      });
    }

    async function joinWithRetry() {
      var attempt = 0;
      while (true) {
        try {
          return await apiJoinRoom(s.code);
        } catch (err) {
          if (s._stopped || !isTransientCode(err.code) || attempt >= 3) throw err;
          attempt += 1;
          if (s._leaving) throw err;
          emitStatus(attempt === 1 ? "waking" : "reconnecting",
            attempt === 1 ? "服务器唤醒中，请稍等…" : "重连中…");
          await sleep([1200, 2500, 4000][attempt - 1]);
          if (s._stopped || s._leaving) throw omError("会话已停止", "CANCELLED");
        }
      }
    }

    s.start = function () {
      if (s._started) return s._startPromise || Promise.resolve(s.room);
      s._started = true;
      s.state = "starting";
      installListeners();
      s._startPromise = (async function () {
        try {
          if (s._stopped) return s.room;
          if (options.initialRoom) {
            s._initialApplied = true;
            applyRoom(options.initialRoom, true);
            if (!s._stopped && !s._finished) {
              s._netFails = 0;
              s._onlineShown = true;
              emitStatus("online", "");
              s.state = "active";
              schedule(POLL_MS);
            }
            return s.room;
          }
          if (!s.code) throw omError("还没有联机码，请先创建或加入房间", "NO_ROOM");
          if (!authState) {
            if (options.autoResume !== false && getUrlParam("onlineAccount") === "1") {
              emitStatus("connecting", "正在验证账号登录…");
              await beginAccountFlow({}).promise;
            } else if (options.autoResume !== false && canAutoGuestResume(s.code, s.game)) {
              await startGuest();
            } else {
              throw omError("请先选择免登录联机或账号登录", "NO_AUTH");
            }
          }
          if (s._stopped) throw omError("会话已停止", "CANCELLED");
          emitStatus("connecting", "正在连接联机服务器…");
          var room = await joinWithRetry();
          if (s._stopped) throw omError("会话已停止", "CANCELLED");
          s._netFails = 0;
          applyRoom(room, true);
          if (!s._stopped && !s._finished) {
            s._onlineShown = true;
            emitStatus("online", "");
            s.state = "active";
            schedule(POLL_MS);
          }
          return s.room;
        } catch (err) {
          if (!s._stopped) {
            s.state = (err && err.code === "NO_AUTH") ? "need-auth" : ((err && err.code === "CANCELLED") ? "stopped" : "error");
            if (err && err.code !== "NO_AUTH" && err.code !== "CANCELLED") {
              if (isTransientCode(err.code)) emitStatus("waking", "服务器唤醒中，请稍等…");
            }
            emitError(err);
          }
          throw err;
        }
      })();
      s._startPromise.catch(function () {});
      return s._startPromise;
    };

    s.refresh = function () {
      return enqueue(function () {
        if (!s.code) return Promise.reject(omError("还没有联机码，请先创建或加入房间", "NO_ROOM"));
        return fetchRoomApply().then(function (room) {
          var recovered = s._netFails > 0;
          s._netFails = 0;
          if (recovered) emitStatus("online", "已重新连接");
          else if (s.net.state !== "online") emitStatus("online", "");
          return room;
        });
      });
    };

    s.applyRoom = function (room) { return applyRoom(room, true); };

    s.startRoom = function () {
      var code = s.code;
      return enqueue(function () {
        if (!code) return Promise.reject(omError("还没有联机码，请先创建或加入房间", "NO_ROOM"));
        return request("POST", "/api/online/rooms/" + encodeURIComponent(code) + "/start", {}, { noGetRetry: true })
          .then(function (res) {
            var room = extractRoom(res);
            if (room) { applyRoom(room, true); return room; }
            return apiGetRoom(code).then(function (r) { applyRoom(r, true); return r; });
          });
      });
    };

    s.kickSeat = function (seat) {
      var code = s.code;
      return enqueue(function () {
        if (!code) return Promise.reject(omError("还没有联机码，请先创建或加入房间", "NO_ROOM"));
        var n = Number(seat);
        if (!isFinite(n) || Math.floor(n) !== n || n < 0) return Promise.reject(omError("座位号无效", "INVALID_SEAT"));
        return request("POST", "/api/online/rooms/" + encodeURIComponent(code) + "/kick", { seat: n }, { noGetRetry: true })
          .then(function (res) {
            var room = extractRoom(res);
            if (room) { applyRoom(room, true); return room; }
            return apiGetRoom(code).then(function (r) { applyRoom(r, true); return r; });
          });
      });
    };

    s.sendAction = function (action) {
      if (!action || typeof action !== "object" || Array.isArray(action)) {
        return Promise.reject(omError("动作必须是一个普通对象", "BAD_ACTION"));
      }
      var snapshot;
      try { snapshot = JSON.parse(JSON.stringify(action)); } catch (e) { snapshot = action; }
      return enqueue(function () { return sendActionInner(snapshot); });
    };

    async function sendActionInner(action) {
      var actionKey = jsonKey(action);
      var pending = s._pending;
      if (!pending || pending.actionKey !== actionKey) {
        pending = { actionId: genActionId(), actionKey: actionKey, action: action, createdAt: Date.now() };
        s._pending = pending;
      }
      var actionId = pending.actionId;
      var code = s.code;

      async function attempt(allowSeqRetry) {
        if (!code) throw omError("还没有联机码，请先创建或加入房间", "NO_ROOM");
        if (!s.room) {
          await fetchRoomApply();
        } else if (s.room.status !== "playing") {
          if (s.room.status === "finished") throw omError("这局已经结束了", "ROOM_FINISHED");
          throw omError("对局还未开始", "NOT_PLAYING");
        }
        var seq = currentSeq(s.room);
        try {
          var res = await request("POST", "/api/online/rooms/" + encodeURIComponent(code) + "/action",
            { actionId: actionId, seq: seq, action: action }, { noGetRetry: true, noAuthRetry: false });
          s._pending = null;
          var room = extractRoom(res) || s.room;
          applyRoom(room, true);
          return res;
        } catch (err) {
          if (err && (err.code === "SEQ_CONFLICT" || err.seqConflict) && allowSeqRetry) {
            await fetchRoomApply();
            if (s.room && s.room.status === "finished") {
              s._pending = null;
              throw omError("这局已经结束了", "ROOM_FINISHED");
            }
            if (s.room && s.room.status !== "playing") {
              s._pending = null;
              throw omError("对局还未开始", "NOT_PLAYING");
            }
            return attempt(false);
          }
          if (err && isTransientCode(err.code)) {
            // 网络失败：保留同一个 actionId 和 action，下次相同动作重试时复用，服务器按 actionId 幂等去重
            err.retryable = true;
            err.actionId = actionId;
            err.pending = true;
            throw err;
          }
          s._pending = null;
          throw err;
        }
      }
      return attempt(true);
    }

    s.retryPendingAction = function () {
      if (!s._pending) return Promise.reject(omError("没有待重试的动作", "NO_PENDING_ACTION"));
      return s.sendAction(s._pending.action);
    };
    s.getPendingAction = function () {
      return s._pending ? { actionId: s._pending.actionId, action: s._pending.action } : null;
    };

    s.offerDraw = function () { return s.sendAction({ type: "offerDraw" }); };
    s.acceptDraw = function () { return s.sendAction({ type: "acceptDraw" }); };
    s.declineDraw = function () { return s.sendAction({ type: "declineDraw" }); };
    s.resign = function () { return s.sendAction({ type: "resign" }); };

    s.leave = function () {
      if (s._leavePromise) return s._leavePromise;
      s._leaving = true;
      clearTimer();
      var finishLocal = function () {
        s._stopped = true;
        s._finished = true;
        s._leaving = false;
        clearTimer();
        removeListeners();
        s.state = "left";
        s._pollQueued = false;
        emitStatus("stopped", "已离开房间");
      };
      s._leavePromise = enqueue(function () {
        if (!s.code) {
          finishLocal();
          return Promise.resolve({ ok: true });
        }
        return apiLeaveRoom(s.code);
      }).then(function (res) {
        finishLocal();
        return res;
      }, function (err) {
        finishLocal();
        throw err;
      });
      return s._leavePromise;
    };

    s.stop = function (reason) {
      if (s._stopped && !s._leaving) {
        if (s.state === "left" || s.state === "stopped" || s.state === "error") return s;
      }
      s._stopped = true;
      s._finished = true;
      s._leaving = false;
      clearTimer();
      removeListeners();
      if (reason !== "left" && reason !== "error" && reason !== "finished") s.state = "stopped";
      else s.state = reason;
      emitStatus("stopped", "已停止刷新");
      return s;
    };

    s.subscribe = function (cb) {
      if (typeof cb !== "function") return function () {};
      s.subscribers.push(cb);
      try { cb(s.room, statusSnapshot()); } catch (e) {}
      return function () {
        var i = s.subscribers.indexOf(cb);
        if (i >= 0) s.subscribers.splice(i, 1);
      };
    };

    s.getRoom = function () { return s.room; };
    s.getCode = function () { return s.code; };
    s.getStatus = function () { return statusSnapshot(); };
    s.getState = function () {
      return {
        code: s.code, game: s.game, state: s.state,
        stopped: s._stopped, finished: s._finished, net: statusSnapshot(),
        pendingActionId: s._pending ? s._pending.actionId : null
      };
    };
    s._isFinished = function () { return s._finished; };

    currentSession = s;
    // 页面关闭/刷新时无需额外请求；sessionStorage 标记用于下次自动重连
    return s;
  }

  /* ======================================================================
     6. UI：样式、图标、入口按钮、双入口弹窗、共享大厅、共享对局条
     ====================================================================== */
  var STYLE_ID = "mm-online-style";

  var ICON_STAR = '<svg class="mm-online-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 1.8c.5 5.2 2.4 8.1 8.2 9.2-5.8 1.1-7.7 4-8.2 9.2-.5-5.2-2.4-8.1-8.2-9.2 5.8-1.1 7.7-4 8.2-9.2z"/><circle cx="19.4" cy="4.4" r="1.1" fill="currentColor" opacity=".75"/><circle cx="4.9" cy="17.8" r=".85" fill="currentColor" opacity=".65"/></svg>';
  var ICON_GUEST = ICON_STAR;
  var ICON_ACCOUNT = '<svg class="mm-online-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2.2l7.6 2.8v5.6c0 4.8-3.2 8.7-7.6 10.5-4.4-1.8-7.6-5.7-7.6-10.5V5L12 2.2zm0 4.1a2.6 2.6 0 100 5.2 2.6 2.6 0 000-5.2zm-4.3 9.1c.7 1.7 2.4 3 4.3 3.4 1.9-.4 3.6-1.7 4.3-3.4-1.3-.8-2.8-1.2-4.3-1.2s-3 .4-4.3 1.2z"/></svg>';
  var ICON_ARROW = '<svg class="mm-online-svg mm-online-svg--arrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12h13M13 6l6 6-6 6"/></svg>';
  var ICON_CLOSE = '<svg class="mm-online-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>';

  var THEME_DARK_SCOPE =
    'html[data-theme="dark"] .mm-online-overlay,body.dark-mode .mm-online-overlay,' +
    'html[data-theme="dark"] .mm-online-entry,body.dark-mode .mm-online-entry,' +
    'html[data-theme="dark"] .mm-online-bar,body.dark-mode .mm-online-bar,' +
    'html[data-theme="dark"] .mm-online-toast-wrap,body.dark-mode .mm-online-toast-wrap';

  var UI_CSS = `
.mm-online-overlay,.mm-online-entry,.mm-online-bar,.mm-online-toast-wrap{
  --mmo-ink:#251a3a;--mmo-ink-2:#453a5c;--mmo-muted:#6c6385;--mmo-solid:#fbf9fe;
  --mmo-line:rgba(82,55,150,.15);
  --mmo-brand-1:#9270e3;--mmo-brand-2:#6542b5;--mmo-brand-soft:rgba(124,92,191,.12);--mmo-brand-line:rgba(124,92,191,.22);--mmo-brand-ink2:#563a9f;
  --mmo-guest-1:#37b9a1;--mmo-guest-2:#1a8775;--mmo-guest-soft:rgba(42,165,140,.14);--mmo-guest-line:rgba(42,165,140,.28);--mmo-guest-ink:#11695c;
  --mmo-ok:#188674;--mmo-ok-soft:rgba(42,165,140,.14);--mmo-ok-line:rgba(42,165,140,.26);
  --mmo-warn:#8a5b10;--mmo-warn-soft:rgba(224,160,60,.16);
  --mmo-danger:#b4322f;--mmo-danger-soft:rgba(194,59,54,.1);--mmo-danger-line:rgba(194,59,54,.22);
  --mmo-gold:#8a5a00;
  --mmo-glass:rgba(255,252,255,.88);--mmo-glass-2:rgba(255,252,255,.62);--mmo-card-border:rgba(255,255,255,.75);
  --mmo-overlay:rgba(22,15,38,.46);
  --mmo-field:rgba(255,255,255,.82);--mmo-field-border:rgba(82,55,150,.22);
  --mmo-focus:#1f5fd6;
  --mmo-shadow:0 26px 70px rgba(45,24,90,.25),inset 0 1px 0 rgba(255,255,255,.75);
  --mmo-clay-hi:rgba(255,255,255,.55);--mmo-clay-lo:rgba(18,8,40,.24);
  --mmo-star:rgba(255,255,255,.95);--mmo-star-2:rgba(110,80,180,.3);
  --mmo-glow-1:rgba(224,127,184,.2);--mmo-glow-2:rgba(124,92,191,.2);--mmo-glow-3:rgba(42,165,140,.14);
  --mmo-toast-bg:rgba(33,23,53,.96);--mmo-toast-ink:#fdf9ff;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif;
  color:var(--mmo-ink);
  line-height:1.5;
  -webkit-text-size-adjust:100%;
}
${THEME_DARK_SCOPE}{
  --mmo-ink:#f6f0ff;--mmo-ink-2:#dbd0f0;--mmo-muted:#ada1c7;--mmo-solid:#1d1927;
  --mmo-line:rgba(214,196,255,.15);
  --mmo-brand-1:#9d7ceb;--mmo-brand-2:#6c49bf;--mmo-brand-soft:rgba(160,130,240,.18);--mmo-brand-line:rgba(180,150,255,.26);--mmo-brand-ink2:#d4c2ff;
  --mmo-guest-1:#3fc7b0;--mmo-guest-2:#1e9384;--mmo-guest-soft:rgba(63,199,176,.16);--mmo-guest-line:rgba(80,210,190,.28);--mmo-guest-ink:#8fe7d8;
  --mmo-ok:#7fe3d2;--mmo-ok-soft:rgba(63,199,176,.14);--mmo-ok-line:rgba(80,210,190,.26);
  --mmo-warn:#ffd27a;--mmo-warn-soft:rgba(255,200,100,.12);
  --mmo-danger:#ff9c95;--mmo-danger-soft:rgba(255,120,110,.13);--mmo-danger-line:rgba(255,130,120,.3);
  --mmo-gold:#ffd479;
  --mmo-glass:rgba(29,25,39,.88);--mmo-glass-2:rgba(40,33,56,.66);--mmo-card-border:rgba(255,255,255,.13);
  --mmo-overlay:rgba(7,4,14,.64);
  --mmo-field:rgba(18,14,28,.74);--mmo-field-border:rgba(214,196,255,.22);
  --mmo-focus:#ffd479;
  --mmo-shadow:0 28px 80px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08);
  --mmo-clay-hi:rgba(255,255,255,.22);--mmo-clay-lo:rgba(0,0,0,.38);
  --mmo-star:rgba(255,255,255,.95);--mmo-star-2:rgba(190,160,255,.42);
  --mmo-glow-1:rgba(224,127,184,.16);--mmo-glow-2:rgba(143,107,224,.26);--mmo-glow-3:rgba(42,165,140,.14);
  --mmo-toast-bg:rgba(245,240,255,.97);--mmo-toast-ink:#241a38;
}
.mm-online-overlay *,.mm-online-entry *,.mm-online-bar *,.mm-online-toast-wrap *{box-sizing:border-box}
.mm-online-svg{width:22px;height:22px;display:block;flex:0 0 auto}
.mm-online-svg--arrow{width:20px;height:20px}
.mm-online-overlay[hidden],.mm-online-entry[hidden],.mm-online-bar[hidden],.mm-online-alert[hidden],.mm-online-lobby-net[hidden],.mm-online-bar-net[hidden],.mm-online-bar-confirm[hidden]{display:none!important}

/* 入口按钮 */
/* 2026-12-29：8 款联机入口统一内联在顶部操作组：同高 44px、同圆角、同字号/图标/配色，不再 fixed 右下悬浮。 */
.mm-online-entry{position:static!important;z-index:auto;right:auto!important;bottom:auto!important;flex:0 0 auto;display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:7px!important;min-height:44px!important;height:44px!important;margin:0!important;padding:0 14px 0 12px!important;border:1px solid rgba(255,255,255,.32)!important;border-radius:14px!important;background:radial-gradient(circle at 18% 8%,rgba(255,255,255,.36),transparent 42%),linear-gradient(170deg,var(--mmo-brand-1),var(--mmo-brand-2))!important;color:#fff!important;font-family:inherit!important;font-size:14px!important;font-weight:800!important;line-height:1!important;letter-spacing:.01em!important;white-space:nowrap!important;cursor:pointer;box-shadow:inset 0 2px 0 rgba(255,255,255,.34),inset 0 -3px 0 rgba(0,0,0,.18),0 6px 14px rgba(61,34,120,.26)!important;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:transform .14s ease,filter .14s ease;box-sizing:border-box!important;overflow:visible;appearance:none;-webkit-appearance:none}
.mm-online-entry .mm-online-svg{width:18px!important;height:18px!important;min-width:18px!important;flex:0 0 auto;display:block!important}
.mm-online-entry--inline{position:static;right:auto;bottom:auto;margin:0}
.mm-online-entry-fallback{display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:8px;width:min(1120px,calc(100% - 24px));margin:8px auto 0;padding:0}
.mm-online-entry:active{transform:translateY(1px) scale(.985)}
@media (hover:hover){.mm-online-entry:hover{filter:brightness(1.07);transform:translateY(-1px)}}

/* 弹窗 */
.mm-online-overlay{position:fixed;inset:0;z-index:10070;display:flex;align-items:center;justify-content:center;padding:max(10px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));background:var(--mmo-overlay);-webkit-backdrop-filter:blur(8px) saturate(120%);backdrop-filter:blur(8px) saturate(120%)}
.mm-online-card{position:relative;width:100%;max-width:470px;max-height:calc(100vh - 20px);max-height:calc(100dvh - 20px);display:flex;flex-direction:column;overflow:hidden;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:0;border-radius:26px;border:1px solid var(--mmo-card-border);background:radial-gradient(circle at 10% -5%,var(--mmo-glow-1),transparent 38%),radial-gradient(circle at 95% 0%,var(--mmo-glow-2),transparent 42%),radial-gradient(circle at 80% 100%,var(--mmo-glow-3),transparent 46%),var(--mmo-glass);-webkit-backdrop-filter:blur(24px) saturate(150%);backdrop-filter:blur(24px) saturate(150%);box-shadow:var(--mmo-shadow);color:var(--mmo-ink);outline:none;animation:mm-online-pop .22s ease-out}
.mm-online-card::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:.85;background-image:radial-gradient(circle,var(--mmo-star) 0 1px,transparent 1.5px),radial-gradient(circle,var(--mmo-star-2) 0 1px,transparent 1.6px),radial-gradient(circle,var(--mmo-star-2) 0 .8px,transparent 1.3px);background-size:64px 64px,97px 97px,131px 131px;background-position:12px 10px,44px 52px,80px 24px;-webkit-mask-image:linear-gradient(180deg,#000 0%,transparent 68%);mask-image:linear-gradient(180deg,#000 0%,transparent 68%)}
.mm-online-card>*{position:relative;z-index:1}
.mm-online-head{flex:0 0 auto;padding:16px 18px 10px;margin:0}
.mm-online-body{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:0 18px 16px}
.mm-online-alert{flex:0 0 auto;margin:0 18px 8px}
.mm-online-iconbtn{width:44px!important;height:44px!important;min-width:44px;min-height:44px;color:var(--mmo-ink)!important;background:var(--mmo-glass-2)!important;border:1px solid var(--mmo-line)!important;position:relative;z-index:2}
.mm-online-iconbtn .mm-online-svg,.mm-online-iconbtn svg{width:24px!important;height:24px!important;min-width:24px;min-height:24px;display:block!important;color:var(--mmo-ink)!important;opacity:1!important;visibility:visible!important}
.mm-online-iconbtn svg path{stroke:var(--mmo-ink)!important;stroke-width:2.6;fill:none!important}
.mm-online-iconbtn:hover{filter:brightness(1.08)}
.mm-online-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.mm-online-brand{display:flex;align-items:center;gap:10px;min-width:0}
.mm-online-star{flex:0 0 40px;width:40px;height:40px;display:grid;place-items:center;border-radius:15px;background:radial-gradient(circle at 28% 18%,rgba(255,255,255,.4),transparent 46%),linear-gradient(160deg,var(--mmo-brand-1),var(--mmo-brand-2));color:#fff;box-shadow:inset 0 2px 0 var(--mmo-clay-hi),inset 0 -3px 0 var(--mmo-clay-lo),0 8px 16px rgba(60,30,110,.25)}
.mm-online-titles{min-width:0}
.mm-online-title{margin:0;font-size:18px;font-weight:800;letter-spacing:.01em;line-height:1.3}
.mm-online-gamename{margin:2px 0 0;font-size:12.5px;color:var(--mmo-muted)}
.mm-online-iconbtn{flex:0 0 auto;width:42px;height:42px;display:grid;place-items:center;border-radius:15px;border:1px solid var(--mmo-line);background:var(--mmo-glass-2);color:var(--mmo-ink-2);font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.mm-online-iconbtn:active{transform:scale(.96)}
.mm-online-alert{margin:0 0 12px;padding:10px 12px;border-radius:14px;font-size:13px;font-weight:600;line-height:1.55;border:1px solid transparent;overflow-wrap:anywhere}
.mm-online-alert--error{background:var(--mmo-danger-soft);color:var(--mmo-danger);border-color:var(--mmo-danger-line)}
.mm-online-alert--info{background:var(--mmo-brand-soft);color:var(--mmo-ink-2);border-color:var(--mmo-line)}
.mm-online-alert--success{background:var(--mmo-ok-soft);color:var(--mmo-ok);border-color:var(--mmo-ok-line)}

/* 双入口选择 */
.mm-online-lead{margin:2px 2px 13px;font-size:13.5px;line-height:1.65;color:var(--mmo-ink-2)}
.mm-online-lead b{color:var(--mmo-ink);font-weight:800}
.mm-online-choices{display:flex;flex-direction:column;gap:12px}
.mm-online-choice{position:relative;overflow:hidden;width:100%;min-height:92px;display:flex;align-items:center;gap:12px;padding:13px 13px 13px 14px;border-radius:22px;border:1px solid rgba(255,255,255,.28);color:#fff;text-align:left;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;box-shadow:inset 0 2px 0 rgba(255,255,255,.36),inset 0 -4px 0 rgba(0,0,0,.16),0 13px 26px rgba(40,20,80,.2);transition:transform .15s ease,filter .15s ease,box-shadow .15s ease}
.mm-online-choice::after{content:"";position:absolute;inset:0;pointer-events:none;background-image:radial-gradient(circle,rgba(255,255,255,.75) 0 1px,transparent 1.6px),radial-gradient(circle,rgba(255,255,255,.5) 0 .9px,transparent 1.4px);background-size:58px 58px,83px 83px;background-position:12px 16px,36px 40px;opacity:.55;-webkit-mask-image:linear-gradient(110deg,#000,transparent 62%);mask-image:linear-gradient(110deg,#000,transparent 62%)}
.mm-online-choice--guest{background:radial-gradient(circle at 16% 10%,rgba(255,255,255,.34),transparent 40%),linear-gradient(162deg,var(--mmo-guest-1),var(--mmo-guest-2));box-shadow:inset 0 2px 0 rgba(255,255,255,.36),inset 0 -4px 0 rgba(0,0,0,.16),0 13px 26px rgba(18,105,92,.26)}
.mm-online-choice--account{background:radial-gradient(circle at 16% 10%,rgba(255,255,255,.32),transparent 40%),linear-gradient(162deg,var(--mmo-brand-1),var(--mmo-brand-2));box-shadow:inset 0 2px 0 rgba(255,255,255,.36),inset 0 -4px 0 rgba(0,0,0,.16),0 13px 26px rgba(64,36,126,.28)}
.mm-online-choice:disabled{opacity:.6;cursor:not-allowed;transform:none;filter:grayscale(.15)}
.mm-online-choice:active{transform:translateY(1px) scale(.995)}
@media (hover:hover){.mm-online-choice:hover{filter:brightness(1.06);transform:translateY(-1px)}}
.mm-online-choice-ico{position:relative;z-index:1;flex:0 0 44px;width:44px;height:44px;display:grid;place-items:center;border-radius:16px;background:rgba(255,255,255,.19);box-shadow:inset 0 2px 0 rgba(255,255,255,.35),inset 0 -2px 0 rgba(0,0,0,.12)}
.mm-online-choice-ico .mm-online-svg{width:24px;height:24px}
.mm-online-choice-text{position:relative;z-index:1;flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:3px}
.mm-online-choice-title{display:block;font-size:17px;font-weight:800;line-height:1.25;letter-spacing:.01em}
.mm-online-choice-sub{display:block;font-size:12.5px;line-height:1.35;font-weight:500;opacity:.93}
.mm-online-choice-go{position:relative;z-index:1;flex:0 0 auto;display:grid;place-items:center;opacity:.9}
.mm-online-nick{margin-top:14px;padding:12px;border-radius:18px;border:1px solid var(--mmo-line);background:var(--mmo-glass-2)}
.mm-online-label{display:block;margin-bottom:6px;font-size:12.5px;font-weight:700;color:var(--mmo-ink-2)}
.mm-online-input{width:100%;min-height:44px;padding:9px 12px;border-radius:13px;border:1px solid var(--mmo-field-border);background:var(--mmo-field);color:var(--mmo-ink);font-family:inherit;font-size:16px;line-height:1.4;outline:none;-webkit-appearance:none;appearance:none}
.mm-online-input::placeholder{color:var(--mmo-muted);opacity:.78}
.mm-online-input:focus{border-color:var(--mmo-brand-1);box-shadow:0 0 0 3px var(--mmo-brand-soft)}
.mm-online-hint{margin:7px 0 0;font-size:12px;line-height:1.55;color:var(--mmo-muted)}
.mm-online-fine{margin:12px 2px 0;font-size:11.5px;line-height:1.55;color:var(--mmo-muted)}
.mm-online-sr{position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;white-space:nowrap!important}

/* 按钮 */
.mm-online-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 15px;border-radius:14px;border:1px solid var(--mmo-line);background:var(--mmo-field);color:var(--mmo-ink);font-family:inherit;font-size:14px;font-weight:700;line-height:1.2;text-align:center;text-decoration:none;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:transform .12s ease,box-shadow .12s ease,filter .12s ease}
.mm-online-btn--block{width:100%}
.mm-online-btn--grow{flex:1 1 auto;min-width:0}
.mm-online-btn--lg{min-height:52px;border-radius:18px;font-size:16px}
.mm-online-btn--small{min-height:40px;padding:0 11px;border-radius:12px;font-size:12.5px}
.mm-online-btn--tiny{min-height:36px;padding:0 10px;border-radius:11px;font-size:12px}
.mm-online-btn--primary{color:#fff;border-color:rgba(255,255,255,.26);background:radial-gradient(circle at 20% 0%,rgba(255,255,255,.3),transparent 45%),linear-gradient(170deg,var(--mmo-brand-1),var(--mmo-brand-2));box-shadow:inset 0 2px 0 rgba(255,255,255,.32),inset 0 -3px 0 rgba(0,0,0,.16),0 8px 16px rgba(74,44,140,.24)}
.mm-online-btn--brand{color:#fff;border-color:rgba(255,255,255,.26);background:linear-gradient(170deg,var(--mmo-brand-1),var(--mmo-brand-2));box-shadow:inset 0 2px 0 rgba(255,255,255,.3),inset 0 -3px 0 rgba(0,0,0,.15)}
.mm-online-btn--secondary{color:var(--mmo-brand-ink2);border-color:var(--mmo-brand-line);background:var(--mmo-brand-soft)}
.mm-online-btn--ghost{background:var(--mmo-glass-2);color:var(--mmo-ink-2)}
.mm-online-btn--danger{color:#fff;border-color:rgba(255,255,255,.22);background:linear-gradient(170deg,#e26a63,#b83833);box-shadow:inset 0 2px 0 rgba(255,255,255,.28),inset 0 -3px 0 rgba(0,0,0,.14),0 8px 16px rgba(150,40,35,.24)}
.mm-online-btn--dangerclay{color:var(--mmo-danger);border-color:var(--mmo-danger-line);background:var(--mmo-danger-soft);box-shadow:inset 0 1px 0 rgba(255,255,255,.25)}
.mm-online-btn:disabled{opacity:.48;cursor:not-allowed;transform:none;filter:grayscale(.2)}
.mm-online-btn:active{transform:translateY(1px) scale(.995)}
@media (hover:hover){.mm-online-btn:hover:not(:disabled){filter:brightness(1.04)}}

/* 加载态 */
.mm-online-loading{display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;padding:22px 8px 18px}
.mm-online-spinner{width:38px;height:38px;border-radius:50%;border:3px solid var(--mmo-line);border-top-color:var(--mmo-brand-1);border-right-color:var(--mmo-guest-1);animation:mm-online-spin .9s linear infinite}
.mm-online-loading-title{margin:0;font-size:16px;font-weight:800}
.mm-online-loading-hint{margin:0;font-size:12.5px;line-height:1.55;color:var(--mmo-muted)}
/* 第十一轮：联机异步等待/重连骨架（自足样式，不依赖 /site-skeleton.css，13 个游戏页加载 online-client 即生效） */
.mm-online-skel{display:grid;gap:8px;width:100%;max-width:100%;min-width:0;margin-top:12px;text-align:left;pointer-events:none}
.mm-online-skel--room{padding:10px;border-radius:16px;border:1px solid var(--mmo-line);background:var(--mmo-glass-2)}
.mm-online-skel-line{display:block;border-radius:999px;background:var(--mmo-line);background-image:linear-gradient(90deg,var(--mmo-line) 0%,var(--mmo-glass) 50%,var(--mmo-line) 100%);background-size:200% 100%;animation:mm-online-skel 1.4s linear infinite}
.mm-online-skel-line--title{width:42%;height:13px}
.mm-online-skel-line--sub{width:26%;height:9px}
.mm-online-skel-inline{display:inline-block;width:1.6em;height:.72em;margin-right:6px;vertical-align:baseline;border-radius:999px;background:var(--mmo-line);background-image:linear-gradient(90deg,var(--mmo-line) 0%,var(--mmo-glass) 50%,var(--mmo-line) 100%);background-size:200% 100%;animation:mm-online-skel 1.4s linear infinite}
.mm-online-skel-row{display:flex;align-items:center;gap:9px;min-height:52px;padding:7px 9px;border-radius:15px;border:1px solid var(--mmo-line);background:var(--mmo-glass-2)}
.mm-online-skel-avatar{flex:0 0 36px;width:36px;height:36px;border-radius:13px;background:var(--mmo-line);background-image:linear-gradient(90deg,var(--mmo-line) 0%,var(--mmo-glass) 50%,var(--mmo-line) 100%);background-size:200% 100%;animation:mm-online-skel 1.4s linear infinite}
.mm-online-skel-main{flex:1 1 auto;min-width:0;display:grid;gap:6px}
.mm-online-skel-btns{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:2px}
.mm-online-skel-btn{display:inline-block;width:132px;height:44px;border-radius:14px;background:var(--mmo-line);background-image:linear-gradient(90deg,var(--mmo-line) 0%,var(--mmo-glass) 50%,var(--mmo-line) 100%);background-size:200% 100%;animation:mm-online-skel 1.4s linear infinite}
@keyframes mm-online-skel{from{background-position:200% 0}to{background-position:-200% 0}}
@media (prefers-reduced-motion: reduce){.mm-online-skel-line,.mm-online-skel-inline,.mm-online-skel-avatar,.mm-online-skel-btn{animation:none!important;background-image:none!important}}

/* 大厅 */
.mm-online-idbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-bottom:10px}
.mm-online-badge{display:inline-flex;align-items:center;min-height:22px;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:800;line-height:1.2;white-space:nowrap;border:1px solid transparent}
.mm-online-badge--guest{background:var(--mmo-guest-soft);color:var(--mmo-guest-ink);border-color:var(--mmo-guest-line)}
.mm-online-badge--account{background:var(--mmo-brand-soft);color:var(--mmo-brand-ink2);border-color:var(--mmo-brand-line)}
.mm-online-badge--host{background:rgba(224,170,60,.16);color:var(--mmo-gold);border-color:rgba(224,170,60,.32)}
.mm-online-badge--you{background:var(--mmo-ink);color:var(--mmo-solid);border-color:transparent}
.mm-online-badge--owner{background:linear-gradient(180deg,var(--mmo-ok-soft),rgba(224,170,60,.15));color:var(--mmo-ink);border-color:var(--mmo-ok-line);box-shadow:inset 0 1px 0 rgba(255,255,255,.25)}
.mm-online-idname{font-size:15px;font-weight:800;min-width:0;overflow-wrap:anywhere}
.mm-online-idnote{font-size:11.5px;color:var(--mmo-muted)}
.mm-online-lobby-net{margin:0 0 10px;padding:8px 10px;border-radius:12px;background:var(--mmo-warn-soft);color:var(--mmo-warn);font-size:12.5px;font-weight:600;line-height:1.5;overflow-wrap:anywhere}
.mm-online-or{display:flex;align-items:center;gap:10px;margin:13px 0 2px;color:var(--mmo-muted);font-size:12px}
.mm-online-or::before,.mm-online-or::after{content:"";height:1px;flex:1 1 auto;background:var(--mmo-line)}
.mm-online-join{display:flex;align-items:stretch;gap:8px;margin-top:10px}
.mm-online-codeinput{flex:1 1 auto;min-width:0;text-transform:uppercase;letter-spacing:.14em;font-weight:800}
.mm-online-join .mm-online-btn{flex:0 0 auto;min-height:44px}
.mm-online-roomhead{display:flex;align-items:center;justify-content:space-between;gap:8px}
.mm-online-codewrap{display:flex;flex-direction:column;min-width:0}
.mm-online-code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:27px;font-weight:800;letter-spacing:.16em;line-height:1.15;color:var(--mmo-ink)}
.mm-online-invite{display:flex;gap:8px;margin:10px 0 12px}
.mm-online-inviteinput{flex:1 1 auto;min-width:0;min-height:40px;padding:7px 10px;font-size:12.5px;color:var(--mmo-ink-2);text-overflow:ellipsis}
.mm-online-invite .mm-online-btn{flex:0 0 auto}
.mm-online-seathead{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}
.mm-online-seathead .mm-online-label{margin:0}
.mm-online-seatcount{font-size:12px;color:var(--mmo-muted)}
.mm-online-seats{display:flex;flex-direction:column;gap:6px}
.mm-online-seat{display:flex;align-items:center;gap:9px;min-height:52px;padding:7px 9px;border-radius:15px;border:1px solid var(--mmo-line);background:var(--mmo-glass-2)}
.mm-online-seat--empty{opacity:.66;border-style:dashed;background:transparent}
.mm-online-avatar{flex:0 0 36px;width:36px;height:36px;display:grid;place-items:center;border-radius:13px;font-size:15px;font-weight:800;color:#fff;background:radial-gradient(circle at 30% 20%,rgba(255,255,255,.35),transparent 45%),linear-gradient(160deg,var(--mmo-brand-1),var(--mmo-brand-2));box-shadow:inset 0 2px 0 var(--mmo-clay-hi),inset 0 -2px 0 var(--mmo-clay-lo)}
.mm-online-avatar--empty{background:var(--mmo-brand-soft);color:var(--mmo-muted);box-shadow:none}
.mm-online-seatinfo{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:3px}
.mm-online-seatname{display:flex;flex-wrap:wrap;align-items:center;gap:4px;min-width:0;font-size:14px;font-weight:700;overflow-wrap:anywhere}
.mm-online-seatname--empty{font-size:13px;font-weight:600;color:var(--mmo-muted)}
.mm-online-seatsub{font-size:11.5px;color:var(--mmo-muted)}
.mm-online-seatsub--off{color:var(--mmo-warn)}
.mm-online-actions{display:flex;align-items:center;gap:8px;margin-top:12px}
.mm-online-starthint{min-height:18px}

/* 共享对局条 */
.mm-online-bar{position:fixed;z-index:9000;left:50%;top:calc(var(--mm-header-h,64px) + env(safe-area-inset-top) + 8px);bottom:auto;transform:translateX(-50%);width:min(760px,calc(100vw - 16px));max-width:calc(100vw - 16px);display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:9px 10px;border-radius:20px;border:1px solid var(--mmo-card-border);background:radial-gradient(circle at 12% 0%,var(--mmo-glow-2),transparent 42%),var(--mmo-glass);-webkit-backdrop-filter:blur(20px) saturate(150%);backdrop-filter:blur(20px) saturate(150%);box-shadow:var(--mmo-shadow);color:var(--mmo-ink)}
.mm-online-bar-spacer{display:block;width:100%;height:0;flex:0 0 auto;pointer-events:none}

.mm-online-bar--inline{position:static;left:auto;top:auto;bottom:auto;transform:none;width:100%;max-width:100%;margin:8px 0}
.mm-online-bar-info{flex:1 1 100%;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;min-width:0;padding:0 2px}
.mm-online-bar-dot{flex:0 0 9px;width:9px;height:9px;border-radius:50%;background:var(--mmo-ok);box-shadow:0 0 0 3px var(--mmo-ok-soft)}
.mm-online-bar-name{font-size:13.5px;font-weight:800;max-width:42vw;overflow-wrap:anywhere}
.mm-online-bar-room{font-size:12px;color:var(--mmo-muted);white-space:nowrap}
.mm-online-bar-room code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;font-weight:800;letter-spacing:.08em;color:var(--mmo-ink-2)}
.mm-online-bar-status{margin-left:auto;padding:2px 9px;border-radius:999px;border:1px solid var(--mmo-line);background:var(--mmo-glass-2);font-size:12.5px;font-weight:800;white-space:nowrap}
.mm-online-bar-status--you{background:var(--mmo-ok-soft);color:var(--mmo-ok);border-color:var(--mmo-ok-line)}
.mm-online-bar-status--result{margin-left:0;white-space:normal;background:var(--mmo-brand-soft);color:var(--mmo-ink);border-color:var(--mmo-brand-line);overflow-wrap:anywhere}
.mm-online-bar-net{flex:1 1 100%;padding:0 2px;font-size:12px;font-weight:600;line-height:1.45;color:var(--mmo-warn);overflow-wrap:anywhere}
.mm-online-bar-actions{flex:1 1 100%;display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
.mm-online-bar-actions .mm-online-btn{flex:0 1 auto}
.mm-online-bar-confirm{font-size:12px;font-weight:700;color:var(--mmo-danger)}
.mm-online-bar-hint{font-size:12px;font-weight:600;color:var(--mmo-muted)}

/* Toast */
.mm-online-toast-wrap{position:fixed;z-index:10100;left:50%;top:max(12px,env(safe-area-inset-top));transform:translateX(-50%);width:min(92vw,420px);display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none}
.mm-online-toast{max-width:100%;padding:9px 14px;border-radius:14px;border:1px solid var(--mmo-card-border);background:var(--mmo-toast-bg);color:var(--mmo-toast-ink);font-size:13px;font-weight:600;line-height:1.45;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.28);overflow-wrap:anywhere;animation:mm-online-toast-in .18s ease-out}
.mm-online-toast--error{border-color:var(--mmo-danger)}
.mm-online-toast--success{border-color:var(--mmo-ok-line)}

/* 焦点与动效 */
.mm-online-overlay :focus-visible,.mm-online-entry:focus-visible,.mm-online-bar :focus-visible{outline:3px solid var(--mmo-focus);outline-offset:2px}
.mm-online-card:focus-visible{outline:none}
@keyframes mm-online-pop{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:none}}
@keyframes mm-online-spin{to{transform:rotate(360deg)}}
@keyframes mm-online-toast-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@media (max-width:420px){
  .mm-online-card{padding:16px 14px 14px;border-radius:24px}
  .mm-online-title{font-size:17px}
  .mm-online-choice{min-height:92px;padding:12px;gap:10px}
  .mm-online-choice-ico{flex-basis:42px;width:42px;height:42px}
  .mm-online-choice-title{font-size:16px}
  .mm-online-choice-sub{font-size:12px}
  .mm-online-bar{padding:8px 8px;border-radius:18px;gap:5px 6px}
  .mm-online-bar-actions .mm-online-btn--small{min-height:40px;padding:0 10px}
  .mm-online-invite{flex-wrap:wrap}
  .mm-online-invite .mm-online-btn{flex:1 1 100%}
}
@media (max-width:340px){
  .mm-online-choice-title{font-size:15px}
  .mm-online-choice-sub{font-size:11.5px}
}
@media (prefers-reduced-motion:reduce){
  .mm-online-card,.mm-online-toast{animation:none}
  .mm-online-spinner{animation-duration:1.8s}
  .mm-online-entry,.mm-online-choice,.mm-online-btn{transition:none}
}
`;
  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = UI_CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function resolveTarget(selOrEl, fallback) {
    var el = null;
    if (selOrEl) {
      if (typeof selOrEl === "string") {
        try { el = document.querySelector(selOrEl); } catch (e) { el = null; }
      } else if (selOrEl && selOrEl.nodeType === 1) {
        el = selOrEl;
      }
    }
    return (el && el.appendChild) ? el : fallback;
  }
  function setHidden(el, hidden) {
    if (!el) return;
    if (hidden) el.setAttribute("hidden", "");
    else el.removeAttribute("hidden");
  }
  function copyText(text) {
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-1000px";
        ta.style.left = "-1000px";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        try { ta.setSelectionRange(0, ta.value.length); } catch (e) {}
        var ok = false;
        try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
        document.body.removeChild(ta);
        return !!ok;
      } catch (e) { return false; }
    }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
      }
    } catch (e) {}
    return Promise.resolve(fallback());
  }
  function fireDom(name, detail) {
    try {
      if (typeof window.CustomEvent === "function") {
        document.dispatchEvent(new window.CustomEvent(name, { detail: detail }));
      }
    } catch (e) {}
  }
  function firstFocusables(root) {
    if (!root) return [];
    var nodes = root.querySelectorAll('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])');
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.hidden) continue;
      if (el.closest && el.closest("[hidden]")) continue;
      if (el.getClientRects && el.getClientRects().length === 0) continue;
      out.push(el);
    }
    return out;
  }
  function safeFocus(el) {
    if (!el || typeof el.focus !== "function") return;
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }
  }

  function mount(opts) {
    opts = opts || {};
    if (activeMount) {
      activeMount.configure(opts);
      return activeMount;
    }
    var meta = gameMeta(opts.game) || gameMeta(detectGameFromPath());
    if (!meta) throw new Error("MMOnline.mount：请传入 game（airplane/monopoly/junqi/xiangqi/chess/gomoku/go/tictactoe）");

    ensureStyles();

    var st = {
      opts: opts || {},
      game: meta.key,
      meta: meta,
      open: false,
      view: "",
      loadingKind: "",
      overlay: null,
      card: null,
      body: null,
      alert: null,
      titleGame: null,
      closeBtn: null,
      entry: null,
      toastWrap: null,
      bar: null,
      barEls: null,
      barKey: "",
      barConfirm: null,
      barBusy: false,
      barNetTimer: null,
      lastStatus: null,
      lobbyRefs: null,
      session: null,
      sessionUnsubs: [],
      subEntries: [],
      busy: false,
      accountFlow: null,
      accountToken: 0,
      resumeToken: 0,
      autoResumeTried: false,
      entered: false,
      enteredCode: null,
      lastFocus: null,
      prevOverflow: "",
      prefillCode: "",
      destroyed: false,
      navigating: false
    };

    function currentRoom() {
      return st.session && typeof st.session.getRoom === "function" ? st.session.getRoom() : null;
    }
    function useSharedBar() { return st.opts.useSharedBar !== false; }
    function setAlert(text, kind) {
      if (!st.alert) return;
      if (!text) {
        st.alert.hidden = true;
        st.alert.textContent = "";
        st.alert.removeAttribute("role");
        return;
      }
      st.alert.hidden = false;
      st.alert.textContent = String(text);
      st.alert.className = "mm-online-alert mm-online-alert--" + (kind || "error");
      st.alert.setAttribute("role", kind === "info" || kind === "success" ? "status" : "alert");
    }
    function toast(text, kind) {
      if (!st.toastWrap) return;
      var el = document.createElement("div");
      el.className = "mm-online-toast" + (kind ? " mm-online-toast--" + kind : "");
      el.setAttribute("role", "status");
      el.textContent = String(text);
      st.toastWrap.appendChild(el);
      while (st.toastWrap.children.length > 3) st.toastWrap.removeChild(st.toastWrap.firstChild);
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 3200);
    }
    function cb(name, a, b) {
      var fn = st.opts && st.opts[name];
      if (typeof fn !== "function") return;
      try { fn(a, b); } catch (e) {}
    }
    function emitError(err) {
      cb("onError", err);
      fireDom("mmonline:error", err);
    }

    /* ---------- DOM：入口按钮 / 弹窗 / toast ---------- */
    function buildEntry() {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mm-online-entry";
      btn.setAttribute("data-mm-online-entry", "1");
      btn.setAttribute("aria-haspopup", "dialog");
      btn.setAttribute("aria-controls", "mm-online-dialog");
      btn.setAttribute("aria-label", "联机：" + meta.name);
      btn.innerHTML = ICON_STAR + '<span>联机</span>';
      btn.addEventListener("click", function () { openChoice(); });
      // 2026-12-29：必须内联到顶部操作组；缺容器/容器不存在时明确报错并兜底到统一顶部条，
      // 绝不静默挂到 body 变成右下角 fixed 悬浮按钮。
      var target = resolveTarget(st.opts.buttonContainer, null);
      if (!target) {
        var err = new Error("MMOnline.mount：buttonContainer 缺失或未找到，已兜底到顶部联机入口条");
        try { console.error("[MMOnline]", err.message, { game: meta.key, buttonContainer: st.opts.buttonContainer }); } catch (e) {}
        emitError(err);
        var fb = document.querySelector("[data-mm-entry-fallback]");
        if (!fb) {
          fb = document.createElement("div");
          fb.className = "mm-online-entry-fallback";
          fb.setAttribute("data-mm-entry-fallback", "1");
          var mainEl = document.querySelector("main");
          if (mainEl && mainEl.parentNode) mainEl.parentNode.insertBefore(fb, mainEl);
          else document.body.insertBefore(fb, document.body.firstChild);
        }
        target = fb;
      }
      btn.classList.add("mm-online-entry--inline");
      target.appendChild(btn);
      st.entry = btn;
    }
    function buildOverlay() {
      var overlay = document.createElement("div");
      overlay.className = "mm-online-overlay";
      overlay.id = "mm-online-dialog";
      overlay.setAttribute("hidden", "");
      overlay.setAttribute("data-mm-view", "");
      overlay.innerHTML =
        '<div class="mm-online-card" role="dialog" aria-modal="true" aria-labelledby="mm-online-title" tabindex="-1" data-mm-online-card>' +
          '<div class="mm-online-head">' +
            '<div class="mm-online-brand">' +
              '<span class="mm-online-star" aria-hidden="true">' + ICON_STAR + '</span>' +
              '<div class="mm-online-titles">' +
                '<h2 class="mm-online-title" id="mm-online-title">联机房间</h2>' +
                '<p class="mm-online-gamename" data-mm-game-name></p>' +
              '</div>' +
            '</div>' +
            '<button type="button" class="mm-online-iconbtn" data-mm-action="close" aria-label="关闭联机弹窗">' + ICON_CLOSE + '</button>' +
          '</div>' +
          '<div class="mm-online-alert" role="alert" data-mm-alert hidden></div>' +
          '<div class="mm-online-body" data-mm-body></div>' +
        '</div>';
      document.body.appendChild(overlay);
      st.overlay = overlay;
      st.card = overlay.querySelector(".mm-online-card");
      st.body = overlay.querySelector("[data-mm-body]");
      st.alert = overlay.querySelector("[data-mm-alert]");
      st.titleGame = overlay.querySelector("[data-mm-game-name]");
      st.closeBtn = overlay.querySelector('[data-mm-action="close"]');
      st.titleGame.textContent = meta.name + " · 最多 " + meta.capacity + " 人";
      overlay.addEventListener("click", onOverlayClick);
      overlay.addEventListener("submit", onOverlaySubmit);
      overlay.addEventListener("input", onOverlayInput);
    }
    function buildToast() {
      var wrap = document.createElement("div");
      wrap.className = "mm-online-toast-wrap";
      wrap.setAttribute("data-mm-online-toasts", "1");
      document.body.appendChild(wrap);
      st.toastWrap = wrap;
    }
    function openModal() {
      if (st.open) return;
      st.open = true;
      st.lastFocus = document.activeElement;
      setHidden(st.overlay, false);
      st.prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      document.addEventListener("keydown", onDocKeydown, true);
    }
    function closeModalDom(options) {
      options = options || {};
      if (!st.open) return;
      st.open = false;
      setHidden(st.overlay, true);
      document.removeEventListener("keydown", onDocKeydown, true);
      document.body.style.overflow = st.prevOverflow || "";
      if (st.closeBtn) st.closeBtn.disabled = false;
      if (options.restoreFocus !== false) {
        var f = st.lastFocus;
        st.lastFocus = null;
        if (f && typeof f.focus === "function" && document.documentElement.contains(f)) safeFocus(f);
      }
    }
    function onDocKeydown(e) {
      if (!st.open) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        handleCloseRequest();
        return;
      }
      if (e.key !== "Tab") return;
      var list = firstFocusables(st.card);
      if (!list.length) return;
      var first = list[0];
      var last = list[list.length - 1];
      if (e.shiftKey && (document.activeElement === first || !st.card.contains(document.activeElement))) {
        e.preventDefault();
        safeFocus(last);
      } else if (!e.shiftKey && (document.activeElement === last || !st.card.contains(document.activeElement))) {
        e.preventDefault();
        safeFocus(first);
      }
    }
    function focusAfterRender(preferred) {
      setTimeout(function () {
        if (!st.open) return;
        if (preferred && preferred.getClientRects && preferred.getClientRects().length && !preferred.disabled) {
          safeFocus(preferred);
          return;
        }
        var list = firstFocusables(st.body);
        if (list.length) safeFocus(list[0]);
        else safeFocus(st.closeBtn);
      }, 30);
    }

    /* ---------- 视图：选择 / 加载 / 大厅 ---------- */
    function renderChoice(alertText, kind) {
      st.view = "choice";
      st.loadingKind = "";
      st.overlay.setAttribute("data-mm-view", "choice");
      st.body.setAttribute("data-mm-view", "choice");
      var nick = getStoredOrCreateNickname();
      st.body.innerHTML =
        '<p class="mm-online-lead">选一种方式进入联机房间。<br>两种方式进入的是<b>同一批房间</b>，权限相同。</p>' +
        '<div class="mm-online-choices">' +
          '<button type="button" class="mm-online-choice mm-online-choice--guest" data-mm-action="guest" data-mm-choice="guest">' +
            '<span class="mm-online-choice-ico" aria-hidden="true">' + ICON_GUEST + '</span>' +
            '<span class="mm-online-choice-text">' +
              '<strong class="mm-online-choice-title">免登录联机</strong>' +
              '<small class="mm-online-choice-sub">不用登录，输入联机码直接玩</small>' +
            '</span>' +
            '<span class="mm-online-choice-go" aria-hidden="true">' + ICON_ARROW + '</span>' +
          '</button>' +
          '<button type="button" class="mm-online-choice mm-online-choice--account" data-mm-action="account" data-mm-choice="account">' +
            '<span class="mm-online-choice-ico" aria-hidden="true">' + ICON_ACCOUNT + '</span>' +
            '<span class="mm-online-choice-text">' +
              '<strong class="mm-online-choice-title">账号登录联机（Firebase）</strong>' +
              '<small class="mm-online-choice-sub">用站内账号登录</small>' +
            '</span>' +
            '<span class="mm-online-choice-go" aria-hidden="true">' + ICON_ARROW + '</span>' +
          '</button>' +
        '</div>' +
        '<div class="mm-online-nick">' +
          '<label class="mm-online-label" for="mm-online-nick-input">游客昵称（1–16 字）</label>' +
          '<input class="mm-online-input" id="mm-online-nick-input" data-mm-nick type="text" maxlength="16" autocomplete="off" enterkeyhint="done" spellcheck="false" value="' + escHtml(nick) + '">' +
          '<p class="mm-online-hint">只用于免登录联机的显示名；点「免登录联机」即开始，不会加载登录组件。</p>' +
        '</div>' +
        '<p class="mm-online-fine">只有点「账号登录联机」才会前往首页登录；本页不会加载 Firebase。</p>';
      setAlert(alertText || "", kind);
      focusAfterRender(st.body.querySelector('[data-mm-choice="guest"]'));
    }
    /** 联机等待骨架：与最终座位行/按钮同形，纯装饰（aria-hidden），由 loading 视图的 role=status 文案播报加载。 */
    function loadingSkeletonHtml() {
      var rows = "";
      for (var i = 0; i < 3; i++) {
        rows += '<div class="mm-online-skel-row"><span class="mm-online-skel-avatar"></span><span class="mm-online-skel-main"><span class="mm-online-skel-line mm-online-skel-line--title"></span><span class="mm-online-skel-line mm-online-skel-line--sub"></span></span></div>';
      }
      return '<div class="mm-online-skel" aria-hidden="true">' + rows + '<div class="mm-online-skel-btns"><span class="mm-online-skel-btn"></span></div></div>';
    }
    /** 房间状态骨架：座位列表尚未由服务端确认（room.seats 缺失）时给同形占位，确认后由 updateLobby 替换成真实座位。 */
    function roomSkeletonHtml(capacity) {
      var n = Math.max(2, Math.min(Number(capacity) || meta.capacity || 2, 8));
      var rows = "";
      for (var i = 0; i < n; i++) {
        rows += '<div class="mm-online-skel-row"><span class="mm-online-skel-avatar"></span><span class="mm-online-skel-main"><span class="mm-online-skel-line mm-online-skel-line--title"></span><span class="mm-online-skel-line mm-online-skel-line--sub"></span></span></div>';
      }
      return '<div class="mm-online-skel mm-online-skel--room" aria-hidden="true">' + rows + '</div>';
    }
    function renderLoading(kind, title, hint, showCancel) {
      st.view = "loading";
      st.loadingKind = kind || "loading";
      st.overlay.setAttribute("data-mm-view", "loading");
      st.body.setAttribute("data-mm-view", "loading");
      st.body.innerHTML =
        '<div class="mm-online-loading" role="status" aria-live="polite">' +
          '<span class="mm-online-spinner" aria-hidden="true"></span>' +
          '<p class="mm-online-loading-title">' + escHtml(title || "请稍候…") + '</p>' +
          (hint ? '<p class="mm-online-loading-hint">' + escHtml(hint) + '</p>' : '') +
          loadingSkeletonHtml() +
        '</div>' +
        (showCancel ? '<button type="button" class="mm-online-btn mm-online-btn--ghost mm-online-btn--block" data-mm-action="cancel-account">返回选择</button>' : '');
      setAlert("", "");
      focusAfterRender(st.body.querySelector('[data-mm-action="cancel-account"]'));
    }
    /** 选择视图在领取游客凭证期间：在按钮下方追加与大厅同形的骨架块（无新 id）；失败/成功都清掉，不留残留。 */
    function showChoiceLoading() {
      if (!st.body || st.body.querySelector(".mm-online-skel--choice")) return;
      var wrap = document.createElement("div");
      wrap.innerHTML = loadingSkeletonHtml();
      var sk = wrap.firstChild;
      if (sk) { sk.classList.add("mm-online-skel--choice"); st.body.appendChild(sk); }
    }
    function hideChoiceLoading() {
      if (!st.body) return;
      var sk = st.body.querySelector(".mm-online-skel--choice");
      if (sk && sk.parentNode) sk.parentNode.removeChild(sk);
    }
    function lobbyTemplate() {
      return '<div class="mm-online-lobby" data-mm-lobby>' +
        '<div class="mm-online-idbar">' +
          '<span class="mm-online-badge" data-mm-idtype></span>' +
          '<span class="mm-online-idname" data-mm-idname></span>' +
          '<span class="mm-online-idnote" data-mm-idnote></span>' +
        '</div>' +
        '<p class="mm-online-lobby-net" data-mm-lobby-net role="status" aria-live="polite" hidden></p>' +
        '<div class="mm-online-noroom" data-mm-noroom>' +
          '<button type="button" class="mm-online-btn mm-online-btn--primary mm-online-btn--lg mm-online-btn--block" data-mm-action="create-room">创建房间</button>' +
          '<div class="mm-online-or" aria-hidden="true"><span>或输入联机码</span></div>' +
          '<form class="mm-online-join" data-mm-join-form novalidate>' +
            '<label class="mm-online-label mm-online-sr" for="mm-online-code-input">6 位联机码</label>' +
            '<input class="mm-online-input mm-online-codeinput" id="mm-online-code-input" data-mm-code-input type="text" maxlength="6" inputmode="latin" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="6 位联机码">' +
            '<button type="submit" class="mm-online-btn mm-online-btn--secondary" data-mm-join-btn>加入</button>' +
          '</form>' +
          '<p class="mm-online-hint">联机码 6 位字母/数字（不含 0、O、1、I、l）。邀请链接里会带 <code>?room=</code> 房号。</p>' +
        '</div>' +
        '<div class="mm-online-room" data-mm-room hidden>' +
          '<div class="mm-online-roomhead">' +
            '<div class="mm-online-codewrap"><span class="mm-online-label">联机码</span><strong class="mm-online-code" data-mm-roomcode>------</strong></div>' +
            '<button type="button" class="mm-online-btn mm-online-btn--ghost mm-online-btn--small" data-mm-action="copy-code" aria-label="复制联机码">复制联机码</button>' +
          '</div>' +
          '<div class="mm-online-invite">' +
            '<input class="mm-online-input mm-online-inviteinput" data-mm-invite readonly aria-label="邀请链接" tabindex="0">' +
            '<button type="button" class="mm-online-btn mm-online-btn--brand mm-online-btn--small" data-mm-action="copy-invite" aria-label="复制邀请链接">复制邀请链接</button>' +
          '</div>' +
          '<div class="mm-online-seathead"><span class="mm-online-label">玩家</span><span class="mm-online-seatcount" data-mm-seatcount></span></div>' +
          '<div class="mm-online-seats" data-mm-seats role="list" aria-label="房间玩家"></div>' +
          '<div class="mm-online-actions">' +
            '<button type="button" class="mm-online-btn mm-online-btn--primary mm-online-btn--grow" data-mm-action="start" data-mm-start hidden>开始对局</button>' +
            '<button type="button" class="mm-online-btn mm-online-btn--ghost" data-mm-action="leave-waiting" data-mm-leave>离开房间</button>' +
          '</div>' +
          '<p class="mm-online-hint mm-online-starthint" data-mm-starthint></p>' +
        '</div>' +
      '</div>';
    }
    function renderLobby() {
      st.view = "lobby";
      st.loadingKind = "";
      st.overlay.setAttribute("data-mm-view", "lobby");
      st.body.setAttribute("data-mm-view", "lobby");
      st.body.innerHTML = lobbyTemplate();
      var b = st.body;
      st.lobbyRefs = {
        root: b.querySelector("[data-mm-lobby]"),
        noroom: b.querySelector("[data-mm-noroom]"),
        room: b.querySelector("[data-mm-room]"),
        code: b.querySelector("[data-mm-roomcode]"),
        invite: b.querySelector("[data-mm-invite]"),
        seats: b.querySelector("[data-mm-seats]"),
        seatCount: b.querySelector("[data-mm-seatcount]"),
        codeInput: b.querySelector("[data-mm-code-input]"),
        joinForm: b.querySelector("[data-mm-join-form]"),
        joinBtn: b.querySelector("[data-mm-join-btn]"),
        createBtn: b.querySelector('[data-mm-action="create-room"]'),
        start: b.querySelector("[data-mm-start]"),
        leave: b.querySelector("[data-mm-leave]"),
        startHint: b.querySelector("[data-mm-starthint]"),
        lobbyNet: b.querySelector("[data-mm-lobby-net]"),
        idType: b.querySelector("[data-mm-idtype]"),
        idName: b.querySelector("[data-mm-idname]"),
        idNote: b.querySelector("[data-mm-idnote]")
      };
      if (st.lobbyRefs.codeInput) st.lobbyRefs.codeInput.value = st.prefillCode || "";
      setAlert("", "");
      updateIdentity();
      updateLobby(currentRoom());
      refreshNetLines();
      focusAfterRender(st.lobbyRefs.createBtn);
    }
    function updateIdentity() {
      var refs = st.lobbyRefs;
      if (!refs) return;
      var type = authState && authState.type === "account" ? "account" : "guest";
      refs.idType.textContent = type === "account" ? "账号" : "游客";
      refs.idType.className = "mm-online-badge mm-online-badge--" + type;
      refs.idName.textContent = (authState && authState.nickname) || "";
      refs.idNote.textContent = type === "account" ? "站内账号登录" : "本机游客凭证";
      if (refs.root) refs.root.setAttribute("data-mm-auth-type", type);
    }
    function seatIsYou(seat, index, youSeat) {
      return seat.you === true || (typeof seat.seat === "number" ? seat.seat : index) === youSeat;
    }
    function updateLobby(room) {
      var refs = st.lobbyRefs;
      if (!refs || st.view !== "lobby") return;
      updateIdentity();
      if (!room || !room.code) {
        setHidden(refs.noroom, false);
        setHidden(refs.room, true);
        if (st.barEls) setBarNet("", "online");
        if (refs.lobbyNet) setHidden(refs.lobbyNet, true);
        if (refs.createBtn) refs.createBtn.disabled = !!st.busy;
        if (refs.joinBtn) refs.joinBtn.disabled = !!st.busy;
        if (refs.codeInput && st.prefillCode && refs.codeInput.value !== st.prefillCode) {
          refs.codeInput.value = st.prefillCode;
        }
        return;
      }
      setHidden(refs.noroom, true);
      setHidden(refs.room, false);
      var code = cleanCode(room.code);
      refs.code.textContent = code || "------";
      var invite = code ? buildInviteLink(code) : "";
      if (refs.invite.value !== invite) refs.invite.value = invite;
      refs.invite.title = invite;
      var capacity = Number(room.capacity) || meta.capacity;
      // 房间已创建但权威座位表还没回来（等待/重连中）：先显示与最终座位同形的骨架行，不空白、不只有“加载中”。
      if (!Array.isArray(room.seats)) {
        refs.seatCount.textContent = "…";
        refs.seats.setAttribute("aria-busy", "true");
        refs.seats.innerHTML = roomSkeletonHtml(capacity);
        if (refs.start) setHidden(refs.start, true);
        if (refs.startHint) refs.startHint.textContent = "正在同步房间状态…";
        if (refs.leave) refs.leave.disabled = !!st.busy;
        refs.room.setAttribute("data-mm-room-code", code);
        return;
      }
      refs.seats.setAttribute("aria-busy", "false");
      var seats = room.seats;
      var youSeat = room.you && typeof room.you.seat === "number" ? room.you.seat : -1;
      var hostSeat = typeof room.hostSeat === "number" ? room.hostSeat : -1;
      var hostIsYou = !!(room.you && room.you.isHost === true) || (youSeat >= 0 && youSeat === hostSeat);
      var count = 0;
      var i;
      for (i = 0; i < seats.length; i++) if (seats[i]) count += 1;
      refs.seatCount.textContent = count + " / " + capacity + " 人";
      var active = document.activeElement;
      var activeKick = active && active.getAttribute ? active.getAttribute("data-mm-kick") : null;
      var html = "";
      for (i = 0; i < capacity; i++) {
        var seat = seats[i] || null;
        if (!seat) {
          html += '<div class="mm-online-seat mm-online-seat--empty" role="listitem" data-mm-seat="' + i + '">' +
            '<span class="mm-online-avatar mm-online-avatar--empty" aria-hidden="true">+</span>' +
            '<span class="mm-online-seatinfo"><span class="mm-online-seatname mm-online-seatname--empty">空位 ' + (i + 1) + '</span></span>' +
          '</div>';
          continue;
        }
        var seatIndex = typeof seat.seat === "number" ? seat.seat : i;
        var isYou = seatIsYou(seat, i, youSeat);
        var isHost = seat.isHost === true || seatIndex === hostSeat;
        var isOwner = seat.isOwner === true;
        var authType = seat.authType === "account" ? "account" : (seat.authType === "guest" ? "guest" : "");
        var nick = cleanNickname(seat.nickname) || "玩家";
        var avatar = Array.from(nick)[0] || "玩";
        var badges = "";
        if (authType) badges += '<span class="mm-online-badge mm-online-badge--' + authType + '">' + (authType === "guest" ? "游客" : "账号") + '</span>';
        if (isOwner) badges += '<span class="mm-online-badge mm-online-badge--owner">站长</span>';
        if (isHost) badges += '<span class="mm-online-badge mm-online-badge--host">房主</span>';
        if (isYou) badges += '<span class="mm-online-badge mm-online-badge--you">你</span>';
        var sub = "";
        if (seat.online === false) sub = '<span class="mm-online-seatsub mm-online-seatsub--off">离线</span>';
        else if (seat.online === true) sub = '<span class="mm-online-seatsub">在线</span>';
        var kick = "";
        if (room.status === "waiting" && hostIsYou && !isYou) {
          kick = '<button type="button" class="mm-online-btn mm-online-btn--tiny mm-online-btn--dangerclay" data-mm-kick="' + seatIndex + '"' + (st.busy ? " disabled" : "") + ' aria-label="请出 ' + escHtml(nick) + '">踢出</button>';
        }
        html += '<div class="mm-online-seat" role="listitem" data-mm-seat="' + seatIndex + '">' +
          '<span class="mm-online-avatar" aria-hidden="true">' + escHtml(avatar) + '</span>' +
          '<span class="mm-online-seatinfo"><span class="mm-online-seatname">' + escHtml(nick) + badges + '</span>' + sub + '</span>' +
          kick +
        '</div>';
      }
      refs.seats.innerHTML = html;
      if (activeKick) {
        var kb = refs.seats.querySelector('[data-mm-kick="' + activeKick + '"]');
        if (kb && !kb.disabled) safeFocus(kb);
      }
      var canStart = room.status === "waiting" && hostIsYou && count >= 2 && (capacity > 2 || count === capacity);
      if (refs.start) {
        setHidden(refs.start, !(hostIsYou && room.status === "waiting"));
        refs.start.disabled = !canStart || !!st.busy;
        var label = "开始对局";
        if (count > 1) label += "（" + count + " 人）";
        refs.start.textContent = label;
        refs.start.setAttribute("data-mm-can-start", canStart ? "1" : "0");
      }
      if (refs.startHint) {
        var hint = "";
        if (room.status !== "waiting") {
          hint = "";
        } else if (!hostIsYou) {
          hint = count < 2 ? "等待房主开始对局（至少 2 人）" : "等待房主开始对局";
        } else if (count < 2) {
          hint = (capacity === 2 ? "双人游戏需要 2 位玩家" : "至少需要 2 位玩家") + "，还差 " + (2 - count) + " 人";
        } else if (capacity === 2 && count < capacity) {
          hint = "双人游戏需要 2 位玩家，还差 " + (capacity - count) + " 人";
        } else if (count < capacity) {
          hint = "至少 2 人即可开始；当前 " + count + " 人，点击「开始对局」";
        } else {
          hint = "人齐了，点击「开始对局」";
        }
        refs.startHint.textContent = hint;
        refs.startHint.setAttribute("data-mm-can-start", canStart ? "1" : "0");
      }
      if (refs.leave) refs.leave.disabled = !!st.busy;
      refs.room.setAttribute("data-mm-room-code", code);
    }

    /* ---------- 共享对局条（固定在站点导航下方；不再底部悬浮） ---------- */
    function ensureBarSpacer() {
      if (st.barSpacer) return st.barSpacer;
      var sp = document.createElement("div");
      sp.className = "mm-online-bar-spacer";
      sp.setAttribute("data-mm-online-bar-spacer", "1");
      st.barSpacer = sp;
      return sp;
    }
    function syncBarSpacer() {
      if (!st.bar) return;
      var show = !st.bar.hidden;
      try { document.body.classList.toggle("mm-online-bar-on", show); } catch (e) {}
      var sp = ensureBarSpacer();
      if (!show) { sp.style.height = "0px"; return; }
      // 顶部对局条固定在站点导航下方；spacer 紧跟 header 插入，把“公告条”和正文一起推到条下方，
      // 因此公告条不再需要隐藏，也不会被 fixed 对局条盖住。
      var header = document.querySelector(".mm-header");
      if (header && header.parentNode === document.body) {
        if (sp.parentNode !== document.body || sp.previousElementSibling !== header) header.parentNode.insertBefore(sp, header.nextSibling);
      } else if (sp.parentNode !== document.body) {
        document.body.insertBefore(sp, document.body.firstChild);
      }
      sp.style.height = (st.bar.getBoundingClientRect().height + 14) + "px";
    }
    function ensureBar() {
      if (st.bar) return st.bar;
      var bar = document.createElement("div");
      bar.className = "mm-online-bar";
      bar.setAttribute("data-mm-online-bar", "1");
      bar.setAttribute("hidden", "");
      bar.innerHTML =
        '<div class="mm-online-bar-info">' +
          '<span class="mm-online-bar-dot" aria-hidden="true"></span>' +
          '<span class="mm-online-badge" data-mm-bar-idtype></span>' +
          '<span class="mm-online-badge mm-online-badge--owner" data-mm-bar-owner hidden>站长</span>' +
          '<span class="mm-online-bar-name" data-mm-bar-name></span>' +
          '<span class="mm-online-bar-room">房间 <code data-mm-bar-code></code></span>' +
          '<span class="mm-online-bar-status" data-mm-bar-status role="status" aria-live="polite"></span>' +
          '<span class="mm-online-bar-hint" data-mm-bar-rematch hidden>联机终局不支持同房再来一局；请返回大厅再开新房（游客/账号均可）</span>' +
        '</div>' +
        '<div class="mm-online-bar-net" data-mm-bar-net role="status" aria-live="polite" hidden></div>' +
        '<div class="mm-online-bar-actions" data-mm-bar-actions></div>';
      // 2026-12-29：所有 8 款联机页统一使用固定在站点导航下方的顶部对局条，
      // 不再采用页面内联/底部悬浮条；barContainer 仅保留兼容参数。
      document.body.appendChild(bar);
      bar.addEventListener("click", onBarClick);
      bar.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && st.barConfirm) {
          st.barConfirm = null;
          updateBar();
        }
      });
      st.bar = bar;
      if (typeof window !== "undefined" && window.addEventListener && !st.barResizeBound) {
        st.barResizeBound = true;
        window.addEventListener("resize", function () { try { syncBarSpacer(); } catch (e) {} });
      }
      st.barEls = {
        type: bar.querySelector("[data-mm-bar-idtype]"),
        owner: bar.querySelector("[data-mm-bar-owner]"),
        name: bar.querySelector("[data-mm-bar-name]"),
        code: bar.querySelector("[data-mm-bar-code]"),
        status: bar.querySelector("[data-mm-bar-status]"),
        rematch: bar.querySelector("[data-mm-bar-rematch]"),
        net: bar.querySelector("[data-mm-bar-net]"),
        actions: bar.querySelector("[data-mm-bar-actions]")
      };
      return bar;
    }
    function turnInfo(room) {
      var youSeat = room.you && typeof room.you.seat === "number" ? room.you.seat : -1;
      if (room.status === "finished") return { key: "finished", text: resultSummary(room), kind: "result" };
      if (room.status !== "playing") return { key: "none", text: "等待开始", kind: "wait" };
      if (typeof room.turnSeat === "number" && room.turnSeat === youSeat) return { key: "you", text: "轮到你", kind: "you" };
      var seats = Array.isArray(room.seats) ? room.seats : [];
      var names = [];
      for (var i = 0; i < seats.length; i++) {
        var seat = seats[i];
        if (!seat) continue;
        var idx = typeof seat.seat === "number" ? seat.seat : i;
        if (idx === youSeat || seat.you === true) continue;
        names.push(cleanNickname(seat.nickname) || "对手");
      }
      var text;
      if (room.turnSeat === null || room.turnSeat === undefined) text = "等待对方";
      else if (names.length === 1) text = "等待 " + names[0];
      else if (names.length > 1) text = "等待其他玩家";
      else text = "等待对方";
      return { key: "other", text: text, kind: "wait" };
    }
    function resultSummary(room) {
      var result = room && room.result && typeof room.result === "object" ? room.result : {};
      var winners = Array.isArray(result.winnerSeats) ? result.winnerSeats : [];
      var youSeat = room.you && typeof room.you.seat === "number" ? room.you.seat : -1;
      var verdict;
      if (!winners.length) verdict = "平局";
      else if (youSeat >= 0 && winners.indexOf(youSeat) >= 0) verdict = "你赢了";
      else verdict = "对手获胜";
      var base = result.summary ? String(result.summary) : "";
      return "对局结束：" + verdict + (base ? "（" + base + "）" : "");
    }
    function barActionsHtml(room) {
      var youSeat = room.you && typeof room.you.seat === "number" ? room.you.seat : -1;
      var dis = st.barBusy ? " disabled" : "";
      if (room.status === "finished") {
        return '<button type="button" class="mm-online-btn mm-online-btn--primary mm-online-btn--small" data-mm-bar-action="lobby"' + dis + '>返回大厅</button>' +
          '<button type="button" class="mm-online-btn mm-online-btn--ghost mm-online-btn--small" data-mm-bar-action="leave-finished"' + dis + '>离开</button>';
      }
      if (room.status !== "playing") {
        return '<button type="button" class="mm-online-btn mm-online-btn--ghost mm-online-btn--small" data-mm-bar-action="leave-finished"' + dis + '>离开</button>';
      }
      if (st.barConfirm === "resign") {
        return '<span class="mm-online-bar-confirm" role="status">确定认输吗？</span>' +
          '<button type="button" class="mm-online-btn mm-online-btn--danger mm-online-btn--small" data-mm-bar-action="confirm-resign"' + dis + '>确认认输</button>' +
          '<button type="button" class="mm-online-btn mm-online-btn--ghost mm-online-btn--small" data-mm-bar-action="cancel-confirm"' + dis + '>取消</button>';
      }
      if (st.barConfirm === "leave") {
        return '<span class="mm-online-bar-confirm" role="status">确定离开？本局可能判负</span>' +
          '<button type="button" class="mm-online-btn mm-online-btn--danger mm-online-btn--small" data-mm-bar-action="confirm-leave"' + dis + '>确认离开</button>' +
          '<button type="button" class="mm-online-btn mm-online-btn--ghost mm-online-btn--small" data-mm-bar-action="cancel-confirm"' + dis + '>取消</button>';
      }
      var html = "";
      if (typeof room.drawOfferSeat === "number" && room.drawOfferSeat === youSeat) {
        html += '<span class="mm-online-bar-hint">已求和，等待对方回应</span>';
      } else if (typeof room.drawOfferSeat === "number") {
        html += '<button type="button" class="mm-online-btn mm-online-btn--primary mm-online-btn--small" data-mm-bar-action="draw-accept"' + dis + '>接受和棋</button>' +
          '<button type="button" class="mm-online-btn mm-online-btn--ghost mm-online-btn--small" data-mm-bar-action="draw-decline"' + dis + '>拒绝</button>';
      } else {
        html += '<button type="button" class="mm-online-btn mm-online-btn--ghost mm-online-btn--small" data-mm-bar-action="draw-offer"' + dis + '>求和</button>';
      }
      html += '<button type="button" class="mm-online-btn mm-online-btn--ghost mm-online-btn--small" data-mm-bar-action="resign"' + dis + '>认输</button>' +
        '<button type="button" class="mm-online-btn mm-online-btn--ghost mm-online-btn--small" data-mm-bar-action="copy-invite"' + dis + '>复制邀请</button>' +
        '<button type="button" class="mm-online-btn mm-online-btn--ghost mm-online-btn--small" data-mm-bar-action="leave"' + dis + '>离开</button>';
      if (st.session && st.session.getPendingAction && st.session.getPendingAction()) {
        html += '<button type="button" class="mm-online-btn mm-online-btn--secondary mm-online-btn--small" data-mm-bar-action="retry"' + dis + '>重试发送</button>';
      }
      return html;
    }
    function updateBar(room) {
      if (!st.bar || !st.barEls) return;
      room = room || currentRoom();
      if (!room) return;
      var type = authState && authState.type === "account" ? "account" : "guest";
      st.barEls.type.textContent = type === "account" ? "账号" : "游客";
      st.barEls.type.className = "mm-online-badge mm-online-badge--" + type;
      var youSeat = room.you && typeof room.you.seat === "number" ? room.you.seat : -1;
      var barOwner = !!(room.you && room.you.isOwner === true);
      if (!barOwner && room.seats && youSeat >= 0 && room.seats[youSeat]) barOwner = room.seats[youSeat].isOwner === true;
      if (st.barEls.owner) setHidden(st.barEls.owner, !barOwner);
      st.barEls.name.textContent = (authState && authState.nickname) || "";
      st.barEls.code.textContent = cleanCode(room.code) || "";
      var info = turnInfo(room);
      st.barEls.status.textContent = info.text;
      st.barEls.status.className = "mm-online-bar-status mm-online-bar-status--" + info.kind;
      // 联机终局不支持同房重开：仅在 finished 时显示提示，返回大厅/离开按钮保持不变。
      setHidden(st.barEls.rematch, room.status !== "finished");
      st.bar.setAttribute("data-mm-room-code", cleanCode(room.code) || "");
      st.bar.setAttribute("data-mm-status", room.status || "");
      st.bar.setAttribute("data-mm-turn", info.key);
      st.bar.setAttribute("data-mm-seat", String(youSeat));
      st.bar.setAttribute("data-mm-auth-type", type);
      var key = [room.code, room.status, room.turnSeat === undefined ? "u" : room.turnSeat,
        room.drawOfferSeat === undefined ? "u" : room.drawOfferSeat,
        room.result ? jsonKey(room.result) : "", st.barConfirm || "", st.barBusy ? "1" : "0",
        youSeat].join("|");
      var actionsHtml = barActionsHtml(room);
      key += "|" + actionsHtml;
      if (key !== st.barKey) {
        var active = document.activeElement;
        var activeAction = active && active.getAttribute ? active.getAttribute("data-mm-bar-action") : null;
        st.barKey = key;
        st.barEls.actions.innerHTML = actionsHtml;
        if (activeAction) {
          var el = st.barEls.actions.querySelector('[data-mm-bar-action="' + activeAction + '"]');
          if (el && !el.disabled) safeFocus(el);
        }
      }
      refreshNetLines();
    }
    function showBar(room) {
      ensureBar();
      setHidden(st.bar, false);
      st.barKey = "";
      st.barConfirm = null;
      st.barBusy = false;
      updateBar(room);
      syncBarSpacer();
      updateEntryVisibility();
    }
    function hideBar() {
      if (!st.bar) return;
      if (!st.bar.hidden) {
        setHidden(st.bar, true);
        syncBarSpacer();
        st.barKey = "";
        st.barConfirm = null;
        st.barBusy = false;
      }
      syncBarSpacer();
      updateEntryVisibility();
    }
    function netDisplay(status) {
      if (!status) return { text: "", kind: "" };
      var s = status.state;
      if (s === "waking" || s === "reconnecting" || s === "offline" || s === "error" || s === "connecting") {
        return { text: status.message || "", kind: s };
      }
      if (s === "online" && status.message) return { text: status.message, kind: "online" };
      return { text: "", kind: "" };
    }
    /** 重连/唤醒中的网络行：文字前加一小段骨架条（纯装饰），恢复 online 后由 refreshNetLines 清掉文字与骨架。 */
    function isNetLoading(kind) { return kind === "waking" || kind === "reconnecting" || kind === "offline" || kind === "connecting"; }
    function setNetContent(el, text, kind) {
      el.textContent = "";
      var loading = isNetLoading(kind);
      if (loading) {
        var sk = document.createElement("span");
        sk.className = "mm-online-skel-inline";
        sk.setAttribute("aria-hidden", "true");
        el.appendChild(sk);
      }
      el.appendChild(document.createTextNode(text));
      el.setAttribute("data-mm-net-state", kind || "");
      el.setAttribute("aria-busy", loading ? "true" : "false");
    }
    function setBarNet(text, kind) {
      if (!st.barEls) return;
      if (!text) {
        setHidden(st.barEls.net, true);
        st.barEls.net.textContent = "";
        st.barEls.net.setAttribute("aria-busy", "false");
        return;
      }
      setHidden(st.barEls.net, false);
      setNetContent(st.barEls.net, text, kind);
    }
    function refreshNetLines() {
      var d = netDisplay(st.lastStatus);
      if (st.bar && !st.bar.hidden) setBarNet(d.text, d.kind);
      if (st.lobbyRefs && st.lobbyRefs.lobbyNet && st.view === "lobby") {
        if (d.text) {
          setHidden(st.lobbyRefs.lobbyNet, false);
          setNetContent(st.lobbyRefs.lobbyNet, d.text, d.kind);
        } else {
          setHidden(st.lobbyRefs.lobbyNet, true);
          st.lobbyRefs.lobbyNet.textContent = "";
          st.lobbyRefs.lobbyNet.setAttribute("aria-busy", "false");
        }
      }
      if (st.lastStatus && st.lastStatus.state === "online" && st.lastStatus.message) {
        if (st.barNetTimer) clearTimeout(st.barNetTimer);
        st.barNetTimer = setTimeout(function () {
          if (st.lastStatus && st.lastStatus.state === "online" && st.lastStatus.message) {
            st.lastStatus = { state: "online", message: "", roomStatus: st.lastStatus.roomStatus };
            refreshNetLines();
          }
        }, 2600);
      }
    }
    function updateEntryVisibility() {
      if (!st.entry) return;
      // 2026-12-29：8 款联机入口在本地/联机状态都保持可见（退出联机后也无需恢复隐藏逻辑）；
      // 房间内的操作由固定顶部对局条承担，入口点击在房间中会按 openChoice() 现有规则回到/提示对局。
      setHidden(st.entry, false);
    }
    function barActionFailed(err) {
      st.barBusy = false;
      emitError(err);
      if (err && (err.fatal || err.code === "NOT_MEMBER" || err.code === "REMOVED" || err.code === "AUTH_INVALID" ||
          err.code === "ROOM_FINISHED" || err.code === "ROOM_NOT_FOUND")) {
        handleFatalSession(err);
        return;
      }
      updateBar();
      if (err && (err.code === "NETWORK" || err.code === "TIMEOUT" || err.retryable)) {
        toast("服务器唤醒中，请稍等；动作尚未确认，可再点一次、或用「重试发送」（不会重复执行）", "error");
      } else {
        toast((err && err.message) || "操作失败", "error");
        if (err && ["NOT_YOUR_TURN", "ILLEGAL_ACTION", "SEQ_CONFLICT", "ROOM_STATE", "NOT_PLAYING"].indexOf(err.code) >= 0 && st.session) {
          st.session.refresh().catch(function () {});
        }
      }
    }
    async function runBarAction(action, payload) {
      if (st.barBusy || !st.session) return;
      st.barBusy = true;
      updateBar();
      try {
        await st.session.sendAction(payload);
        st.barBusy = false;
        st.barConfirm = null;
        updateBar();
      } catch (err) {
        barActionFailed(err);
      }
    }
    async function retryPendingFromBar() {
      if (st.barBusy || !st.session) return;
      st.barBusy = true;
      updateBar();
      try {
        await st.session.retryPendingAction();
        st.barBusy = false;
        updateBar();
      } catch (err) {
        barActionFailed(err);
      }
    }
    function onBarClick(e) {
      var btn = closestEl(e.target, "[data-mm-bar-action]");
      if (!btn || btn.disabled) return;
      var action = btn.getAttribute("data-mm-bar-action");
      if (action === "resign") { st.barConfirm = "resign"; updateBar(); return; }
      if (action === "leave") { st.barConfirm = "leave"; updateBar(); return; }
      if (action === "cancel-confirm") { st.barConfirm = null; updateBar(); return; }
      if (action === "confirm-resign") { st.barConfirm = null; runBarAction("resign", { type: "resign" }); return; }
      if (action === "confirm-leave") { st.barConfirm = null; leaveFromBar(); return; }
      if (action === "draw-offer") { runBarAction("draw-offer", { type: "offerDraw" }); return; }
      if (action === "draw-accept") { runBarAction("draw-accept", { type: "acceptDraw" }); return; }
      if (action === "draw-decline") { runBarAction("draw-decline", { type: "declineDraw" }); return; }
      if (action === "retry") { retryPendingFromBar(); return; }
      if (action === "copy-invite") {
        var r = currentRoom();
        if (r) copyAndToast(buildInviteLink(r.code), "邀请链接");
        return;
      }
      if (action === "lobby") { returnToLobby(); return; }
      if (action === "leave-finished") { exitFinished(); return; }
    }
    function copyAndToast(text, label) {
      copyText(text).then(function (ok) {
        toast(ok ? ("已复制" + label) : "复制失败，请长按链接手动复制", ok ? "success" : "error");
      });
    }

    /* ---------- 会话回调 ---------- */
    function onSessionRoom(room) {
      if (!st.session || st.destroyed) return;
      if (!st.entered || st.enteredCode !== room.code) {
        st.entered = true;
        st.enteredCode = room.code;
        cb("onEnterRoom", room);
        fireDom("mmonline:enter", room);
      }
      if (room.status === "waiting") {
        hideBar();
        if (!st.open) openModal();
        if (st.view !== "lobby") renderLobby();
        else updateLobby(room);
        updateEntryVisibility();
      } else if (room.status === "playing") {
        if (st.open) closeModalDom({ restoreFocus: false });
        updateEntryVisibility();
        if (useSharedBar()) { showBar(room); }
        else hideBar();
      } else if (room.status === "finished") {
        if (st.open) closeModalDom({ restoreFocus: false });
        clearMarker();
        setUrlParams({ room: null, onlineAccount: (authState && authState.type === "account") ? "1" : null });
        updateEntryVisibility();
        if (useSharedBar()) { showBar(room); }
        else hideBar();
      }
      cb("onRoom", room);
      fireDom("mmonline:room", room);
    }
    function onSessionStatus(status) {
      st.lastStatus = status;
      refreshNetLines();
      cb("onStatus", status);
      fireDom("mmonline:status", status);
    }
    function onSessionError(err) {
      emitError(err);
      if (err && err.fatal) handleFatalSession(err);
    }
    function attachSubs(session) {
      for (var i = 0; i < st.subEntries.length; i++) {
        var entry = st.subEntries[i];
        if (!entry.un) {
          try { entry.un = session.subscribe(entry.cb); } catch (e) {}
        }
      }
    }
    function detachSubs() {
      for (var i = 0; i < st.subEntries.length; i++) {
        var entry = st.subEntries[i];
        if (entry.un) {
          try { entry.un(); } catch (e) {}
          entry.un = null;
        }
      }
    }
    function forgetSession() {
      detachSubs();
      if (st.session) {
        var old = st.session;
        st.session = null;
        if (currentSession === old) currentSession = null;
      }
      st.entered = false;
      st.enteredCode = null;
      st.barBusy = false;
      st.barKey = "";
    }
    function notifyLeave(reason) {
      cb("onLeaveRoom", reason);
      fireDom("mmonline:leave", { reason: reason });
    }
    function cleanupAfterLeave() {
      forgetSession();
      clearMarker();
      var isAccount = authState && authState.type === "account";
      setUrlParams({ room: null, onlineAccount: isAccount ? "1" : null });
      hideBar();
      updateEntryVisibility();
    }
    function enterRoom(room) {
      if (!room || !room.code) {
        setAlert("服务器返回的房间数据异常，请稍后重试", "error");
        return;
      }
      room.code = cleanCode(room.code);
      var isAccount = authState && authState.type === "account";
      writeMarker(room.code, st.game, isAccount ? "account" : "guest");
      setUrlParams({ room: room.code, onlineAccount: isAccount ? "1" : null });
      if (st.session) {
        try { st.session.stop("replaced"); } catch (e) {}
      }
      detachSubs();
      hideBar();
      st.entered = false;
      st.enteredCode = null;
      st.lastStatus = { state: "online", message: "", roomStatus: room.status };
      var s = createSession({
        game: st.game,
        code: room.code,
        initialRoom: room,
        onRoom: onSessionRoom,
        onStatus: onSessionStatus,
        onError: onSessionError
      });
      st.session = s;
      currentSession = s;
      attachSubs(s);
      if (typeof s.start === "function") s.start().catch(function () {});
    }
    function openChoice(alertText, kind) {
      if (st.session) {
        var r = currentRoom();
        if (r && r.status === "waiting") {
          if (!st.open) openModal();
          if (st.view !== "lobby") renderLobby(); else updateLobby(r);
          return;
        }
        if (r && r.status === "playing") {
          if (useSharedBar()) { ensureBar(); showBar(r); }
          return;
        }
        if (r && (r.status === "finished" || (sStopped()))) {
          try { st.session.stop("choice"); } catch (e) {}
          forgetSession();
          clearMarker();
          var isAcc = authState && authState.type === "account";
          setUrlParams({ room: null, onlineAccount: isAcc ? "1" : null });
          hideBar();
        }
      }
      openModal();
      renderChoice(alertText, kind);
      updateEntryVisibility();
    }
    function sStopped() {
      try { return !!(st.session && st.session.getState && st.session.getState().stopped); } catch (e) { return false; }
    }

    /* ---------- 关闭弹窗 / 离开流程 ---------- */
    function handleCloseRequest() {
      if (!st.open) return;
      if (st.view === "loading" && st.loadingKind === "account") {
        cancelAccountFlow(false);
        closeModalDom();
        updateEntryVisibility();
        return;
      }
      if (st.view === "loading") {
        st.resumeToken += 1;
        closeModalDom();
        updateEntryVisibility();
        return;
      }
      var room = currentRoom();
      if (st.session && room && room.status === "waiting") {
        leaveWaiting({ fromClose: true });
        closeModalDom();
        return;
      }
      closeModalDom();
    }
    function cancelAccountFlow(showChoice) {
      if (st.accountFlow) {
        var h = st.accountFlow;
        st.accountFlow = null;
        try { h.cancel(); } catch (e) {}
      }
      st.accountToken += 1;
      setUrlParams({ onlineAccount: null });
      if (showChoice) {
        if (!st.open) openModal();
        renderChoice("已取消账号登录，可改用免登录联机", "info");
      }
    }
    function leaveWaiting(options) {
      options = options || {};
      var s = st.session;
      if (!s) {
        if (options.fromClose) closeModalDom();
        return Promise.resolve();
      }
      if (st.busy) return Promise.resolve();
      var code = s.code || (s.getRoom() && s.getRoom().code) || "";
      st.busy = true;
      if (st.view === "lobby") updateLobby(s.getRoom());
      return s.leave().then(function () { return null; }, function (err) { return err || omError("离开失败", "LEAVE_FAILED"); }).then(function (err) {
        st.busy = false;
        cleanupAfterLeave();
        notifyLeave("left");
        if (options.fromClose) {
          closeModalDom();
          if (err) toast("已退出本地房间；服务器未确认（" + (err.message || "网络异常") + "）", "error");
          return;
        }
        st.prefillCode = code;
        if (!st.open) openModal();
        renderLobby();
        setAlert(err ? ("已退出本地房间；服务器未确认（" + (err.message || "网络异常") + "）") : "已离开房间", err ? "error" : "info");
      });
    }
    function leaveFromBar() {
      var s = st.session;
      if (!s || st.barBusy) return Promise.resolve();
      var code = s.code || (s.getRoom() && s.getRoom().code) || "";
      st.barBusy = true;
      updateBar();
      return s.leave().then(function () { return null; }, function (err) { return err || omError("离开失败", "LEAVE_FAILED"); }).then(function (err) {
        st.barBusy = false;
        cleanupAfterLeave();
        notifyLeave("left");
        st.prefillCode = code;
        if (!st.open) openModal();
        renderLobby();
        setAlert(err ? ("已退出本地房间；服务器未确认（" + (err.message || "网络异常") + "）") : "已离开房间", err ? "error" : "info");
      });
    }
    function returnToLobby() {
      var s = st.session;
      if (!s) return;
      try { s.stop("finished"); } catch (e) {}
      cleanupAfterLeave();
      notifyLeave("finished");
      st.prefillCode = "";
      if (!st.open) openModal();
      renderLobby();
      setAlert("对局已结束", "info");
    }
    function leaveFinishedBestEffort(session) {
      // 终局离开：先取房号再清理本地会话；best-effort 释放自己的已结束座位，不阻塞 UI、失败静默（TTL 兜底）。
      if (!session || session._leaveBestEffortSent) return;
      session._leaveBestEffortSent = true;
      var code = "";
      try { code = (typeof session.getCode === "function" && session.getCode()) || session.code || ""; } catch (e) { code = ""; }
      if (!code) {
        try { var room = typeof session.getRoom === "function" && session.getRoom(); code = (room && room.code) || ""; } catch (e2) {}
      }
      code = cleanCode(code);
      if (!isValidCode(code)) return;
      try {
        Promise.resolve(apiLeaveRoom(code)).catch(function () {});
      } catch (e3) {}
    }
    function exitFinished() {
      var s = st.session;
      if (s) leaveFinishedBestEffort(s);
      if (s) { try { s.stop("finished"); } catch (e) {} }
      cleanupAfterLeave();
      notifyLeave("finished");
      if (st.open) closeModalDom({ restoreFocus: false });
      setAlert("", "");
    }
    function handleFatalSession(err) {
      if (!st.session) return;
      var s = st.session;
      var code = s.code || (s.getRoom() && s.getRoom().code) || "";
      try { s.stop("error"); } catch (e) {}
      var isAccount = authState && authState.type === "account";
      cleanupAfterLeave();
      notifyLeave("error");
      if (err && err.code === "AUTH_INVALID") {
        clearAuth();
        setUrlParams({ room: null, onlineAccount: null });
        st.busy = false;
        openChoice(err.message || "身份凭证已失效，请重新登录或使用免登录联机", "error");
        return;
      }
      st.busy = false;
      st.prefillCode = code;
      if (!st.open) openModal();
      renderLobby();
      setAlert((err && err.message) || "联机已中断，请重新加入房间", "error");
    }

    /* ---------- 联机码加入 / 创建 / 开局 / 踢人 ---------- */
    async function joinCodeCore(code) {
      code = cleanCode(code);
      if (!isValidCode(code)) throw omError("联机码是 6 位字母/数字，请检查后再试", "INVALID_CODE");
      if (st.busy) throw omError("请稍候，正在处理上一个操作", "BUSY");
      st.busy = true;
      setAlert("正在加入房间 " + code + "…", "info");
      if (st.view === "lobby") updateLobby(currentRoom());
      try {
        var room = await apiJoinRoom(code);
        st.busy = false;
        if (st.destroyed) return room;
        st.prefillCode = "";
        enterRoom(room);
        return room;
      } catch (err) {
        st.busy = false;
        if (st.destroyed) throw err;
        st.prefillCode = code;
        if (st.view !== "lobby") { if (!st.open) openModal(); renderLobby(); }
        else updateLobby(currentRoom());
        setAlert((err && err.message) || "加入房间失败", "error");
        if (st.lobbyRefs && st.lobbyRefs.codeInput) {
          st.lobbyRefs.codeInput.value = code;
        }
        emitError(err);
        throw err;
      }
    }
    async function createRoomCore() {
      if (st.busy) throw omError("请稍候，正在处理上一个操作", "BUSY");
      st.busy = true;
      setAlert("", "");
      if (st.view === "lobby") updateLobby(currentRoom());
      try {
        var room = await apiCreateRoom(st.game);
        st.busy = false;
        if (st.destroyed) return room;
        st.prefillCode = "";
        enterRoom(room);
        return room;
      } catch (err) {
        st.busy = false;
        if (st.destroyed) throw err;
        if (st.view === "lobby") updateLobby(currentRoom());
        setAlert((err && err.message) || "创建房间失败", "error");
        emitError(err);
        throw err;
      }
    }
    async function startRoomCore() {
      var s = st.session;
      if (!s || st.busy) return Promise.reject(omError("还没有进入房间", "NO_ROOM"));
      st.busy = true;
      if (st.view === "lobby") updateLobby(currentRoom());
      try {
        var room = await s.startRoom();
        st.busy = false;
        return room;
      } catch (err) {
        st.busy = false;
        if (st.destroyed) throw err;
        if (st.view === "lobby") updateLobby(currentRoom());
        setAlert((err && err.message) || "开始对局失败", "error");
        emitError(err);
        throw err;
      }
    }
    async function kickCore(seat) {
      var s = st.session;
      if (!s || st.busy) return Promise.reject(omError("还没有进入房间", "NO_ROOM"));
      st.busy = true;
      if (st.view === "lobby") updateLobby(currentRoom());
      try {
        var room = await s.kickSeat(seat);
        st.busy = false;
        if (st.view === "lobby") updateLobby(currentRoom() || room);
        return room;
      } catch (err) {
        st.busy = false;
        if (st.destroyed) throw err;
        if (st.view === "lobby") updateLobby(currentRoom());
        setAlert((err && err.message) || "踢出失败", "error");
        emitError(err);
        throw err;
      }
    }

    /* ---------- 身份入口 ---------- */
    async function guestEntryFlow() {
      if (st.busy) return;
      var input = st.body ? st.body.querySelector("[data-mm-nick]") : null;
      var raw = input ? input.value : "";
      var nick = cleanNickname(raw);
      if (!nick) {
        nick = getStoredOrCreateNickname();
        if (input) input.value = nick;
      }
      if (!nick) {
        setAlert("游客昵称需要 1–16 个字", "error");
        if (input) safeFocus(input);
        return;
      }
      setAlert("正在准备游客身份…", "info");
      st.busy = true;
      disableChoice(true);
      showChoiceLoading();
      try {
        await startGuest(nick);
      } catch (err) {
        hideChoiceLoading();
        st.busy = false;
        if (st.destroyed) return;
        disableChoice(false);
        emitError(err);
        if (st.view === "choice") setAlert((err && err.message) || "领取游客凭证失败，请稍后重试", "error");
        else { renderChoice((err && err.message) || "领取游客凭证失败，请稍后重试", "error"); disableChoice(false); }
        return;
      }
      hideChoiceLoading();
      st.busy = false;
      if (st.destroyed) return;
      var joinCode = cleanCode(getUrlParam("room") || "");
      if (joinCode && isValidCode(joinCode)) {
        st.prefillCode = joinCode;
        renderLobby();
        try { await joinCodeCore(joinCode); } catch (err) { /* joinCodeCore 已提示 */ }
      } else {
        st.prefillCode = joinCode ? joinCode.slice(0, 6) : "";
        renderLobby();
        setAlert("", "");
      }
    }
    function disableChoice(disabled) {
      if (!st.body) return;
      var btns = st.body.querySelectorAll(".mm-online-choice");
      for (var i = 0; i < btns.length; i++) btns[i].disabled = !!disabled;
    }
    function accountButtonClick() {
      if (st.busy || st.navigating) return;
      st.navigating = true;
      try {
        var url = new URL(window.location.href);
        url.searchParams.delete("onlineAccount");
        url.searchParams.delete("onlineLogin");
        var ret = url.pathname + url.search + url.hash;
        var target = "/index.html?onlineLogin=1&return=" + encodeURIComponent(ret);
        setAlert("正在前往登录页…", "info");
        window.location.href = target;
      } catch (e) {
        st.navigating = false;
        setAlert("无法打开登录页，请手动前往首页登录后再回来", "error");
      }
    }
    function accountReturnFlow() {
      urlAccountHandled = true;
      st.accountToken += 1;
      var token = st.accountToken;
      if (!st.open) openModal();
      if (!cleanCode(getUrlParam("room"))) { /* 无房号：登录成功后进大厅 */ }
      st.prefillCode = cleanCode(getUrlParam("room")) || "";
      renderLoading("account", "正在验证账号登录…", "正在等待登录组件（仅账号入口会加载 Firebase）", true);
      if (authState && authState.type === "account" && authState.token) {
        onAccountReady(token, authState);
        return;
      }
      st.accountFlow = beginAccountFlow({});
      st.accountFlow.promise.then(function (auth) {
        if (token !== st.accountToken || st.destroyed) return;
        st.accountFlow = null;
        onAccountReady(token, auth);
      }, function (err) {
        if (token !== st.accountToken || st.destroyed) return;
        st.accountFlow = null;
        onAccountFailed(err);
      });
    }
    async function onAccountReady(token, auth) {
      if (token !== st.accountToken || st.destroyed) return;
      var code = cleanCode(getUrlParam("room"));
      if (code && isValidCode(code)) {
        st.prefillCode = code;
        renderLoading("account", "正在进入房间…", "联机码 " + code, false);
        try {
          var room = await apiJoinRoom(code);
          if (token !== st.accountToken || st.destroyed) {
            // 弹窗已关闭：把刚占的座位释放掉，避免卡座
            if (!st.destroyed) apiLeaveRoom(code).catch(function () {});
            return;
          }
          enterRoom(room);
          return room;
        } catch (err) {
          if (token !== st.accountToken || st.destroyed) return;
          emitError(err);
          st.busy = false;
          st.prefillCode = code;
          clearMarker();
          setUrlParams({ room: null });
          renderLobby();
          setAlert((err && err.message) || "加入房间失败，请稍后重试", "error");
          return;
        }
      }
      renderLobby();
      setAlert("", "");
    }
    function onAccountFailed(err) {
      if (st.destroyed) return;
      setUrlParams({ onlineAccount: null });
      if (!st.open) {
        updateEntryVisibility();
        return;
      }
      renderChoice((err && err.message) || "账号登录未完成，请改用免登录联机或重试账号登录", "error");
      updateEntryVisibility();
    }
    function beginGuestAutoResume(code) {
      st.autoResumeTried = true;
      st.resumeToken += 1;
      var token = st.resumeToken;
      st.prefillCode = code;
      if (!st.open) openModal();
      renderLoading("resume", "正在重新连接房间…", "联机码 " + code, false);
      (async function () {
        try {
          await startGuest();
          if (token !== st.resumeToken || st.destroyed) return;
          renderLoading("resume", "正在进入房间…", "联机码 " + code, false);
          var room = await apiJoinRoom(code);
          if (token !== st.resumeToken || st.destroyed) return;
          enterRoom(room);
        } catch (err) {
          if (token !== st.resumeToken || st.destroyed) return;
          emitError(err);
          st.prefillCode = code;
          clearMarker();
          setUrlParams({ room: null });
          renderLobby();
          setAlert((err && err.message) || "重新连接房间失败，请重新加入", "error");
        }
      })();
    }

    /* ---------- 弹窗委托事件 ---------- */
    function onOverlayClick(e) {
      if (e.target === st.overlay) {
        // 点遮罩关闭
        handleCloseRequest();
        return;
      }
      var kickBtn = closestEl(e.target, "[data-mm-kick]");
      if (kickBtn) {
        if (kickBtn.disabled) return;
        var seat = Number(kickBtn.getAttribute("data-mm-kick"));
        kickCore(seat).catch(function () {});
        return;
      }
      var btn = closestEl(e.target, "[data-mm-action]");
      if (!btn || btn.disabled) return;
      var action = btn.getAttribute("data-mm-action");
      if (action === "close") { handleCloseRequest(); return; }
      if (action === "guest") { guestEntryFlow(); return; }
      if (action === "account") { accountButtonClick(); return; }
      if (action === "cancel-account") { cancelAccountFlow(true); return; }
      if (action === "create-room") { createRoomCore().catch(function () {}); return; }
      if (action === "start") { startRoomCore().catch(function () {}); return; }
      if (action === "leave-waiting") { leaveWaiting({ fromClose: false }); return; }
      if (action === "copy-code") {
        var r = currentRoom();
        if (r) copyAndToast(cleanCode(r.code), "联机码");
        return;
      }
      if (action === "copy-invite") {
        var r2 = currentRoom();
        if (r2) copyAndToast(buildInviteLink(r2.code), "邀请链接");
        return;
      }
    }
    function onOverlayInput(e) {
      var t = e.target;
      if (!t || t.nodeType !== 1) return;
      if (t.getAttribute && t.getAttribute("data-mm-code-input") != null) {
        var v = String(t.value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
        if (v !== t.value) t.value = v;
      }
    }
    function onOverlaySubmit(e) {
      var form = closestEl(e.target, "[data-mm-join-form]");
      if (!form) return;
      e.preventDefault();
      var input = form.querySelector("[data-mm-code-input]");
      var code = cleanCode(input ? input.value : "");
      if (!isValidCode(code)) {
        setAlert("联机码是 6 位字母/数字（不含 0O1Il），请检查后再试", "error");
        if (input) safeFocus(input);
        return;
      }
      joinCodeCore(code).catch(function () {});
    }

    /* ---------- 控制器接口 ---------- */
    function joinFromCurrentUrl() {
      var code = cleanCode(getUrlParam("room"));
      if (!code || !isValidCode(code)) return Promise.reject(omError("当前页面没有有效的联机码", "NO_ROOM"));
      var active = currentRoom();
      if (active && active.code === code && st.session && !sStopped()) return Promise.resolve(active);
      if (!authState) {
        openChoice();
        return Promise.reject(omError("请先选择免登录联机或账号登录", "NO_AUTH"));
      }
      if (!st.open) openModal();
      if (st.view !== "lobby") { st.prefillCode = code; renderLobby(); }
      return joinCodeCore(code);
    }
    function controllerSubscribe(cbFn) {
      if (typeof cbFn !== "function") return function () {};
      var entry = { cb: cbFn, un: null };
      st.subEntries.push(entry);
      if (st.session) {
        try { entry.un = st.session.subscribe(cbFn); } catch (e) {}
      }
      return function () {
        var i = st.subEntries.indexOf(entry);
        if (i >= 0) st.subEntries.splice(i, 1);
        if (entry.un) { try { entry.un(); } catch (e) {} entry.un = null; }
      };
    }
    function configure(next) {
      if (!next) return;
      var prevShared = useSharedBar();
      for (var k in next) {
        if (Object.prototype.hasOwnProperty.call(next, k) && k !== "game") st.opts[k] = next[k];
      }
      if (prevShared !== useSharedBar()) {
        var room = currentRoom();
        if (room && room.status === "playing") {
          if (useSharedBar()) { showBar(room); } else hideBar();
        } else if (room && room.status === "finished" && st.bar && !st.bar.hidden) {
          if (useSharedBar()) updateBar(room); else hideBar();
        }
      }
    }
    function destroy() {
      st.destroyed = true;
      st.accountToken += 1;
      st.resumeToken += 1;
      if (st.accountFlow) {
        try { st.accountFlow.cancel(); } catch (e) {}
        st.accountFlow = null;
      }
      if (st.session) {
        try { st.session.stop("destroyed"); } catch (e) {}
      }
      detachSubs();
      st.subEntries = [];
      st.session = null;
      if (currentSession) currentSession = null;
      document.removeEventListener("keydown", onDocKeydown, true);
      document.body.style.overflow = st.prevOverflow || "";
      if (st.barNetTimer) clearTimeout(st.barNetTimer);
      if (st.overlay && st.overlay.parentNode) st.overlay.parentNode.removeChild(st.overlay);
      if (st.entry && st.entry.parentNode) st.entry.parentNode.removeChild(st.entry);
      if (st.bar && st.bar.parentNode) st.bar.parentNode.removeChild(st.bar);
      if (st.toastWrap && st.toastWrap.parentNode) st.toastWrap.parentNode.removeChild(st.toastWrap);
      if (activeMount === ctl) activeMount = null;
    }

    var ctl = {
      game: st.game,
      mode: meta,
      open: function () { openChoice(); return ctl; },
      openChoice: function (text, kind) { openChoice(text, kind); return ctl; },
      close: function () { handleCloseRequest(); },
      destroy: destroy,
      configure: configure,
      getSession: function () { return st.session; },
      getRoom: function () { return currentRoom(); },
      joinFromCurrentUrl: joinFromCurrentUrl,
      createRoom: function () { return createRoomCore(); },
      joinRoom: function (code) { return joinCodeCore(code); },
      startRoom: function () { return startRoomCore(); },
      kickSeat: function (seat) { return kickCore(seat); },
      sendAction: function (action) {
        if (!st.session) return Promise.reject(omError("还没有进入房间", "NO_ROOM"));
        return st.session.sendAction(action);
      },
      retryPendingAction: function () {
        if (!st.session) return Promise.reject(omError("还没有进入房间", "NO_ROOM"));
        return st.session.retryPendingAction();
      },
      refresh: function () {
        if (!st.session) return Promise.reject(omError("还没有进入房间", "NO_ROOM"));
        return st.session.refresh();
      },
      subscribe: controllerSubscribe,
      leave: function () {
        var room = currentRoom();
        if (!st.session) return Promise.resolve();
        if (room && room.status === "waiting") return leaveWaiting({ fromClose: false });
        if (room && room.status === "playing") return leaveFromBar();
        if (room && room.status === "finished") { exitFinished(); return Promise.resolve(); }
        try { st.session.stop("stopped"); } catch (e) {}
        cleanupAfterLeave();
        notifyLeave("stopped");
        return Promise.resolve();
      },
      stop: function () {
        if (st.session) { try { st.session.stop("stopped"); } catch (e) {} }
        hideBar();
        updateEntryVisibility();
      },
      showLobby: function () {
        if (!authState) { openChoice(); return; }
        if (!st.open) openModal();
        if (st.session && st.session.getRoom() && st.session.getRoom().status === "waiting") {
          if (st.view !== "lobby") renderLobby(); else updateLobby(st.session.getRoom());
        } else {
          renderLobby();
        }
      },
      getEntryButton: function () { return st.entry; },
      getBar: function () { return st.bar; }
    };
    try {
      Object.defineProperty(ctl, "session", { get: function () { return st.session; }, enumerable: true });
    } catch (e) {}

    activeMount = ctl;
    buildEntry();
    buildOverlay();
    buildToast();

    // 初始化：只读 URL、不做任何自动请求，除非是账号回跳页或本标签页的游客重连
    var paramsOk = true;
    try {
      if (getUrlParam("onlineAccount") === "1" && !urlAccountHandled) {
        accountReturnFlow();
      } else if (!urlAccountHandled && !st.autoResumeTried) {
        var code0 = cleanCode(getUrlParam("room"));
        if (code0 && isValidCode(code0) && canAutoGuestResume(code0, st.game)) {
          beginGuestAutoResume(code0);
        }
      }
    } catch (e) { paramsOk = false; }
    if (!paramsOk) { /* 忽略 URL 解析异常，不影响入口按钮 */ }

    return ctl;
  }

  /* ======================================================================
     7. 对外导出
     ====================================================================== */
  function joinFromCurrentUrl() {
    if (activeMount) return activeMount.joinFromCurrentUrl();
    var code = cleanCode(getUrlParam("room"));
    if (!code || !isValidCode(code)) return Promise.reject(omError("当前页面没有有效的联机码", "NO_ROOM"));
    if (!authState) return Promise.reject(omError("请先选择免登录联机或账号登录", "NO_AUTH"));
    return apiJoinRoom(code);
  }
  function submitAction(code, actionId, seq, action) {
    if (typeof actionId !== "string" || actionId.length < 8 || actionId.length > 64 || !/^[A-Za-z0-9_-]+$/.test(actionId)) {
      return Promise.reject(omError("actionId 需为 8–64 位字母/数字/_/-", "BAD_ACTION_ID"));
    }
    if (!action || typeof action !== "object" || Array.isArray(action)) {
      return Promise.reject(omError("动作必须是一个普通对象", "BAD_ACTION"));
    }
    return apiSubmitAction(code, actionId, seq, action);
  }

  window.MMOnline = {
    __loaded: true,
    VERSION: VERSION,
    GAMES: GAMES,
    getApiBase: getApiBase,
    getAuth: getAuth,
    loginAsGuest: loginAsGuest,
    loginWithAccount: loginWithAccount,
    clearAuth: clearAuth,
    getGuestNickname: getGuestNickname,
    setGuestNickname: setGuestNickname,
    request: request,
    createRoom: apiCreateRoom,
    joinRoom: apiJoinRoom,
    getRoom: apiGetRoom,
    startRoom: apiStartRoom,
    submitAction: submitAction,
    leaveRoom: apiLeaveRoom,
    kickSeat: apiKickSeat,
    createSession: createSession,
    mount: mount,
    getSession: function () { return currentSession; },
    joinFromCurrentUrl: joinFromCurrentUrl
  };
})();
