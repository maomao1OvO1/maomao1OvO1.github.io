// ============================================================================
// report.js（引用版本 ?v=6）—— 小游戏排行榜成绩上报脚本（Firestore REST 直连）
// 用途：提供全局 reportScore(game, score)，各小游戏结束时上报一局成绩；排行榜页直读同一份 Firestore。
// 加载方（均为游戏脚本）：各游戏页通过 report.js?v=8 加载（2048、snake、typing、guess、gomoku、chess、fish、go/index、tictactoe）；
//   Node 回归由 games/test/report.test.cjs 通过 require 加载（只测纯函数与常量，不走上传流程）。
// 依赖：浏览器 localStorage（playerName、reportPending、guestMode、authUser）、fetch、TextEncoder、AbortController（可选）、
//   setTimeout/clearTimeout、document；提示资源为动态加载的 js/score-feedback.css/js；无第三方库或管理员凭据。
// 主要流程：
//   ① reportScore 校验分数、判断登录态（未登录/游客只提示、不入队、不发送）、清洗昵称；
//   ② 同游戏同名已有待传项则原位更新（在途条目不覆盖，追加到队尾，避免旧请求回调误删新成绩），队列最多 50 条；
//   ③ 先 saveQueue 落盘，再 flushQueue 取队首 POST 创建；遇到 409 用 PATCH 只改 score/ts；
//   ④ 网络异常/超时与 HTTP 429、5xx 可重试：fail+1，最多 3 次、隔 3 秒重试，用尽后条目保留在本地；
//      HTTP 4xx（规则拒绝等）不自动重试、出队并显示原因；成功或被拒后出队并继续下一条；
//   ⑤ 页面 load 时（已登录且队列非空）清零 fail 并延迟补传；MMOwner 登录回调在身份变为已登录时也清零历史队列 fail 并补传。
//   重试用尽的条目会留在队首阻塞后续条目；用户点提示里的“重试”可清零 fail 并把最近一局移回队首立即重发。
// 登录态：优先 MMOwner.onChange 广播的真实 Firebase User（isAnonymous===true 视为游客）；Firebase 未回调时回退读
//   login.js 的 localStorage.guestMode/authUser（仅行为层，可被篡改，不是权限边界）。
// 提示：统一通过 js/score-feedback.js 面板（动态加载、状态由本文件定义）；提示脚本加载失败时退回 showToast 纯文本。
// 权限与安全：scores 的公开 create/update 由 firestore.rules 的 goodScore 检查字段白名单与范围；本脚本不登录、不带
//   ID token；FS_KEY 是随前端公开的 Firebase Web API key，不是管理密钥。前端校验只挡误填与随手污染，不能证明
//   成绩真实（可直接调用 REST 伪造合法范围），不是防作弊；禁止用前端校验或隐藏入口当权限，不要放宽规则。
//   删除与 special 写入的站长权限由规则/后台 API 校验，不在本脚本内。
// 修改注意：字段名（game/name/score/ts）、分段十六进制 docId、与 firestore.rules goodScore 及排行榜对齐的分数界限、
//   队列键与重试常量都不能随意改；纯函数是 Node 测试入口，保持无 DOM 依赖与 module.exports。改本文件后按项目
//   流程更新引用页的 report.js?v=8 与 sw.js 的 CACHE_NAME；本地测试不得发真实 Firestore 请求，也不要把真实凭据
//   写进代码或注释。
// ============================================================================

const FS_BASE = "https://firestore.googleapis.com/v1/projects/maomao-3c9ef/databases/(default)/documents"; // Firestore REST API 基础地址（项目+数据库路径）
const FS_KEY = "AIzaSyCa7M7dFqDlilAtniesykU97PWb--S_EX8"; // 公开的 Firebase Web API Key（项目标识，不是管理员密钥）
// 说明：FS_KEY 是公开 Web API key，前端源码里可见；它不是管理员密钥，分数写入仍要过 rules 校验。
const PENDING_KEY = "reportPending";   // localStorage 里「待传队列」的键名：一个数组，每项 {game,score,name,ts,fail}
const MAX_RETRY = 3;    // 单条成绩最多自动重试的次数（超过就不再自动发，保留在本地待下次页面打开再补传）
const RETRY_DELAY = 3000; // 重试失败后，隔 3 秒再试下一次（单位 ms）
const REQ_TIMEOUT = 15000; // 单次 HTTP 请求超时上限 15 秒，超时用 AbortController 中断，避免卡死
// 失败计数按队首条目的 fail 记录（只在新会话 load 时归零）；REQ_TIMEOUT 是每次请求单次超时，
// 不是整条重试总时长。被规则拒绝等收到 HTTP 4xx 的失败不会进入自动重试，详见 flushQueue 注释。
const SCORE_FEEDBACK_VERSION = "1"; // js/score-feedback.js/.css 的缓存版本；改这两个文件时递增，Lead 收尾时同步 sw.js

// ============================================================================
// 上报入口 reportScore(game, score)——「待传队列」机制的入口
// 游戏结束时调用它提交一局成绩。它不直接发请求，而是先把成绩塞进 localStorage 队列，
// 再触发一次尝试发送。即使当前没网，成绩也已经安全落在本地，等网络恢复后会自动补传。
//   参数：game  —— 游戏 id（如 "snake"、"2048"）
//         score —— 本局分数（数字）
//   返回：Promise，解析为最终状态对象（invalid/guest/uploaded/rejected/saved/superseded）；
//         旧调用方忽略返回值不受影响。未登录/游客只显示提示，不入队、不发送。
// ============================================================================
// 安全加固：只接受白名单游戏 + 有限整数 + 合理范围，昵称清洗/限长
// GAME_LIMITS / GAME_LABELS / GAME_UNITS：优先由 games/game-registry.js（浏览器 window.MMGameRegistry，
// Node 下 require 同目录文件）的本地成绩榜能力生成——只收 leaderboard.local 非 null 的 9 款，limits 取
// local.min/max、单位取 local.unit、名称取游戏显示名；注册表缺失/损坏时退回下面与注册表完全一致的内置 fallback。
// 强调：这些上下限与 normalizeScore 的归一化只能减少明显异常数据，前端可被绕过、分数真实性无法由
// 公开上报证明；彻底反作弊需要服务端权威计分或 App Check（应用来源验证），不要把这里当安全防线。
// fallback 必须与注册表的本地榜 9 款完全一致（games/test/registry-consumers.test.cjs 断言），且仍须与
// firestore.rules 的 goodScore 对齐；新增游戏要 rules/registry/本文件一起评估，不要只改前端。
const FALLBACK_GAME_LIMITS = {
    "2048":   { min: 0, max: 10000000 },
    "snake":  { min: 0, max: 400 },
    "typing": { min: 0, max: 3000 },
    "guess":  { min: 0, max: 100000 },
    "gomoku": { min: 0, max: 1000000 },
    "chess":  { min: 0, max: 1000000 },
    "fish":   { min: 0, max: 10000000 },
    "go":     { min: 0, max: 1000000 },
    "tictactoe": { min: 0, max: 1000000 }
};
// 统一提示里展示用的游戏名与单位（与 registry / ranking.html 保持一致；只影响提示文案）。
const FALLBACK_GAME_LABELS = { "2048": "2048", snake: "贪吃蛇", typing: "打字测试", guess: "猜数字", gomoku: "五子棋", chess: "国际象棋", fish: "大鱼吃小鱼", go: "围棋", tictactoe: "井字棋（消失版）" };
const FALLBACK_GAME_UNITS = { "2048": "分", snake: "分", typing: "字/分", guess: "次", gomoku: "连胜", chess: "连胜", fish: "分", go: "目", tictactoe: "胜" };

/**
 * 取注册表：浏览器看 window.MMGameRegistry；Node 测试/脚本 require 同目录 game-registry.js（UMD 模块）。
 * @returns {object|null} 可用的注册表对象；都没有返回 null（调用方退回 fallback）。
 * 纯读取，不写 DOM/存储、不发请求。
 */
function getGameRegistry() {
    var reg = null;
    if (typeof globalThis !== "undefined" && globalThis.MMGameRegistry) reg = globalThis.MMGameRegistry;
    if (!reg && typeof window !== "undefined" && window.MMGameRegistry) reg = window.MMGameRegistry;
    if (!reg && typeof require === "function") {
        try { reg = require("./game-registry.js"); } catch (e) { reg = null; }
    }
    return reg || null;
}
/** 深拷贝 limits 表，避免调用方改到 fallback 常量。 */
function cloneGameTable(table) {
    var out = {};
    for (var key in table) {
        if (Object.prototype.hasOwnProperty.call(table, key)) out[key] = { min: table[key].min, max: table[key].max };
    }
    return out;
}
/**
 * 纯函数：从注册表的本地成绩榜能力生成 GAME_LIMITS/GAME_LABELS/GAME_UNITS；注册表不可用/条目非法时整体退回 fallback。
 * @param {object|null} registry 形如 MMGameRegistry 的只读元数据（需有 localLeaderboardGames()）。
 * @returns {{limits:object, labels:object, units:object, source:"registry"|"fallback"}} 新建对象，不改入参/常量。
 * 只接受本地榜（leaderboard.local 非 null）的游戏；id、min/max 类型不合法或任一条目损坏时视为整表不可用，
 * 避免半张表导致某个游戏被悄悄放行/拒绝。分数上下限语义不变（闭区间，与 firestore.rules goodScore 对齐）。
 */
function buildGameTables(registry) {
    var limits = {}, labels = {}, units = {}, usable = false;
    try {
        if (registry && typeof registry.localLeaderboardGames === "function") {
            var games = registry.localLeaderboardGames() || [];
            if (games.length > 0) {
                usable = true;
                for (var i = 0; i < games.length; i++) {
                    var g = games[i] || {};
                    var lb = g.leaderboard && g.leaderboard.local;
                    if (typeof g.id !== "string" || !g.id || !lb || typeof lb.min !== "number" || typeof lb.max !== "number" ||
                        !isFinite(lb.min) || !isFinite(lb.max)) { usable = false; break; }
                    limits[g.id] = { min: lb.min, max: lb.max };
                    labels[g.id] = (typeof g.name === "string" && g.name) ? g.name : g.id;
                    units[g.id] = typeof lb.unit === "string" ? lb.unit : "";
                }
            }
        }
    } catch (e) { usable = false; }
    if (!usable) {
        return {
            limits: cloneGameTable(FALLBACK_GAME_LIMITS),
            labels: Object.assign({}, FALLBACK_GAME_LABELS),
            units: Object.assign({}, FALLBACK_GAME_UNITS),
            source: "fallback"
        };
    }
    return { limits: limits, labels: labels, units: units, source: "registry" };
}
// 模块加载时取一次（上报流程不会热切换注册表）；GAME_LIMITS/GAME_LABELS/GAME_UNITS 保持原有常量名与形状。
var __gameTables = buildGameTables(getGameRegistry());
const GAME_LIMITS = __gameTables.limits;
const GAME_LABELS = __gameTables.labels;
const GAME_UNITS = __gameTables.units;
// 本次表来源（"registry" / "fallback"），只供测试/排查，不参与上报逻辑。
var GAME_TABLE_SOURCE = __gameTables.source;
const MAX_NAME_CHARS = 24;   // 玩家名最多 24 个字符（按码点，emoji 不会被截半）
const MAX_QUEUE_LEN = 50;    // 本地待传队列上限，防止被塞爆 localStorage
const DUP_WINDOW_MS = 1000;  // 同一局被重复调用的防抖窗口：相同 game/name/score 在 1 秒内只上报一次（见 reportScore）
// 发送锁与在途标识提前声明（而不是放在 flushQueue 附近）：顶层订阅 MMOwner 时如果 Auth 已就绪会同步回调并尝试补传，
// 提前初始化可以避免暂时性死区（TDZ）导致首次补传被 try/catch 静默跳过。
var flushing = false;        // 发送锁：true 表示正在发一条/等待重试，防止 flushQueue 被并发重复触发
var inflightKey = null;      // 正在在途（或等待重试）的那条队列条目的 itemKey；用于识别“在途不可覆盖”和精确出队
var tickets = [];            // 未结算的 ticket 列表（每次 reportScore 一个）
var activeTicket = null;     // 最近一次 reportScore 的 ticket（提示面板当前展示的目标）
var lastFailed = null;       // 最近一条失败（被拒绝或网络用尽）的条目，供“重试”按钮重新入队
var lastCall = null;         // { callKey, at, promise }：reportScore 的短时防抖记录，只在内存里

/**
 * 清洗玩家昵称：仅保留字符串，去掉控制字符、把连续空白合成一个空格并 trim，空则匿名，过长截断。
 * @param {*} raw 原始昵称（来自 localStorage.playerName 或本地队列条目中的 name）。
 * @returns {string} 清洗后的昵称；非字符串/空字符串/只剩控制字符时返回「匿名玩家」。
 * 纯函数，不改入参、不访问存储与 DOM。控制字符（U+0000–U+001F 与 U+007F）会干扰显示/存储，先剔除；
 * 用 Array.from 按 Unicode 码点计数/截断，避免把 emoji 等代理对截半产生乱码，最多 MAX_NAME_CHARS 个码点。
 */
function sanitizeName(raw) {
    var str = typeof raw === "string" ? raw : "";
    str = str.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
    if (!str) return "匿名玩家";
    var chars = Array.from(str);
    return chars.length > MAX_NAME_CHARS ? chars.slice(0, MAX_NAME_CHARS).join("") : str;
}

/**
 * 校验并归一化一局分数：游戏必须在白名单里，分数必须是有限数字，再四舍五入为整数并检查上下限。
 * @param {*} game 游戏 id（必须精确等于 GAME_LIMITS 的自有键）。
 * @param {*} score 原始分数（只接受 number 类型的有限值；字符串数字不算合法）。
 * @returns {number|null} 合法时返回 Math.round 后的整数分数，非法返回 null。
 * 纯函数；不写 DOM/存储。用 hasOwnProperty 而不是 game in GAME_LIMITS，防止 "__proto__" 等原型键绕过；
 * 拒绝 Infinity/NaN/非数字，避免 JSON 序列化后变 null 或写入非法 Firestore 值；区间由 GAME_LIMITS 决定。
 */
function normalizeScore(game, score) {
    if (typeof game !== "string" || !Object.prototype.hasOwnProperty.call(GAME_LIMITS, game)) return null;
    if (typeof score !== "number" || !Number.isFinite(score)) return null;
    var n = Math.round(score);
    var rule = GAME_LIMITS[game];
    if (n < rule.min || n > rule.max) return null;
    return n;
}

// 队列里的每一条都逐项重建：不信任 localStorage（可能被手动改过或注入额外字段）
/**
 * 把本地队列里的任意一项重建为干净的待传条目，非法条目丢弃。
 * @param {*} raw 从 localStorage 解析出的候选元素，可能是任意类型。
 * @returns {{game:string,score:number,name:string,ts:number,fail:number}|null} 仅含五个白名单字段的新对象；不合法返回 null。
 * 纯函数：不修改 raw。因为开发者工具或旧版本都能改 localStorage，必须逐字段验证重建，extra 字段不拷贝
 * （剥离 __proto__ 等注入，避免原型污染，也不会把恶意属性写回队列）；无效分数/对象直接丢弃。
 * ts 要求有限正数则向下取整为整数，否则补 Date.now()；fail 须为非负整数并夹到 MAX_RETRY，否则归零。
 * 只输出五个白名单字段是故意约束：队列条目不新增 id/身份字段，在途识别用 itemKey() 在内存里算。
 */
function normalizeEntry(raw) {
    if (!raw || typeof raw !== "object") return null;
    var game = typeof raw.game === "string" ? raw.game : "";
    var score = normalizeScore(game, raw.score);
    if (score === null) return null;
    var name = sanitizeName(raw.name);
    var ts = (typeof raw.ts === "number" && Number.isFinite(raw.ts) && raw.ts > 0) ? Math.floor(raw.ts) : Date.now();
    var fail = (Number.isInteger(raw.fail) && raw.fail >= 0) ? Math.min(raw.fail, MAX_RETRY) : 0;
    return { game: game, score: score, name: name, ts: ts, fail: fail };
}

// ============================================================================
// 登录态判定
// 需要区分：游客（未登录或匿名账号）→ 成绩不入队、不上传、不上榜；
//          已登录的非匿名账号 → 正常入队上传。
// 真实来源：site-config.js 的 MMOwner.onChange(callback) 在 Firebase Auth 就绪后回调 (isOwner, authUser)；
//   第二参 authUser 对所有身份都给出（站长/普通用户/匿名用户/未登录 null），本文件只取它判断是否登录。
// 回退来源：Firebase 尚未回调（离线、gstatic 慢）时读 login.js 写入的本地展示缓存：
//   localStorage.guestMode 存在 → 游客；否则 localStorage.authUser 是 JSON 对象 → 视为已登录；
//   两者都没有 → 未登录。缓存只用于界面/行为层，可被用户篡改，不是权限边界（真正的权限仍由 Firestore 规则与
//   站长后台校验）。为防止同一页面反复加载 SDK，本文件只是订阅已经由 site-shell.js 启动的 MMOwner。
// ============================================================================
var authSnapshot = { ready: false, user: null }; // ready=true 表示 Firebase Auth 已经给出过权威状态
var lastAuthGate = null; // 上一次广播的“是否已登录”布尔值，用来只在身份变化时触发历史队列补传

/**
 * 纯函数：综合 Firebase 权威状态与本地展示缓存，判定当前是否“已登录且非匿名”。
 * @param {{firebaseReady?:boolean, firebaseUser?:object|null, guestMode?:boolean, authUserRaw?:string|null}} input 身份输入。
 * @returns {{signedIn:boolean, source:string}} signedIn 为 true 才允许提交成绩；source 标明判定来源便于日志/测试。
 * 优先级：Firebase 已回调 → 以它为准（user 存在且 isAnonymous!==true 才算已登录；user 为 null 算未登录，
 * 匿名账号算游客——即使缓存里还留着旧 authUser）；Firebase 未回调 → guestMode 优先判游客，其次 authUser
 * 能解析成对象判已登录，否则未登录。纯函数，不改入参、不读存储，导出给 Node 测试。
 */
function resolveSignInState(input) {
    input = input || {};
    if (input.firebaseReady) {
        var u = input.firebaseUser;
        if (u && u.isAnonymous !== true) return { signedIn: true, source: "firebase" };
        if (u && u.isAnonymous === true) return { signedIn: false, source: "firebase-anonymous" };
        return { signedIn: false, source: "firebase-logged-out" };
    }
    if (input.guestMode) return { signedIn: false, source: "cache-guest" };
    if (input.authUserRaw) {
        try {
            var parsed = JSON.parse(input.authUserRaw);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return { signedIn: true, source: "cache-authUser" };
        } catch (e) { /* 缓存损坏按未登录处理，与 login.js 的恢复逻辑一致 */ }
    }
    return { signedIn: false, source: "cache-none" };
}

/** 读取当前登录态：从 localStorage 取缓存并交给 resolveSignInState；存储被禁时按未登录处理，不抛错。 */
function getSignInState() {
    var guestMode = false, authUserRaw = null;
    try {
        guestMode = !!localStorage.getItem("guestMode");
        authUserRaw = localStorage.getItem("authUser");
    } catch (e) { /* 隐私模式/禁用存储：按未登录，不提交 */ }
    return resolveSignInState({ firebaseReady: authSnapshot.ready, firebaseUser: authSnapshot.user, guestMode: guestMode, authUserRaw: authUserRaw });
}

/**
 * 纯函数：判断 HTTP 状态码是否属于“稍后重试可能成功”的类别。
 * @param {number} status HTTP 状态码。
 * @returns {boolean} 429（限流）或 5xx（服务端暂时故障）返回 true，其余（400/401/403/404 等规则拒绝/格式错误）返回 false。
 * 纯函数；网络层异常（fetch reject/超时）不走这里、由 catch 单独按可重试处理。导出给 Node 测试。
 */
function isRetryableStatus(status) {
    return status === 429 || (typeof status === "number" && status >= 500 && status <= 599);
}

// 2026-12-29：不再在脚本加载时订阅 MMOwner —— 游戏页/免登录联机路径要求页面加载到点「免登录联机」期间
// 不加载 Firebase SDK（site-shell 在 /games/ 也不再订阅）。只有真正调用 reportScore 时才懒订阅一次来刷新登录态/补传队列；
// reportScore 同时仍会用本地 authUser 缓存立即判断，不会因 SDK 晚到而丢成绩。
var authSubscriptionStarted = false;
function ensureAuthSubscription() {
    if (authSubscriptionStarted) return;
    authSubscriptionStarted = true;
    if (typeof window === "undefined" || !window.MMOwner || typeof window.MMOwner.onChange !== "function") return;
    try {
        window.MMOwner.onChange(function (owner, user) {
            authSnapshot.ready = true;
            authSnapshot.user = user || null;
            var signedIn = getSignInState().signedIn;
            if (signedIn !== lastAuthGate) {
                lastAuthGate = signedIn;
                if (signedIn) {
                    try {
                        var q0 = loadQueue();
                        if (q0.length) {
                            q0.forEach(function (it) { it.fail = 0; });
                            saveQueue(q0);
                            if (!flushing) flushQueue();
                        }
                    } catch (e) { /* 补传失败不影响页面 */ }
                }
            }
        });
    } catch (e) { /* MMOwner 异常时继续走缓存回退 */ }
}

// ============================================================================
// 统一成绩提示
// report.js 动态加载 /js/score-feedback.css 与 /js/score-feedback.js（按本脚本自身地址推导站点根，
// 所以 fish/snake/棋类等页面不用改 <head> 也能生效）。面板只有一个：每次 reportScore 生成一个 ticket，
// 状态变化只更新文字；ticket 不是最近一局时只更新内部状态、不覆盖当前提示。
// 所有文案集中在这里，各游戏页不再各写各的成功/失败提示。
// ============================================================================
var REPORT_SCRIPT_BASE = (function () {
    // 浏览器中本脚本同步加载时 document.currentScript 指向 report.js；../ 即站点根（如 /games/report.js → /）。
    try {
        if (typeof document !== "undefined" && document.currentScript && document.currentScript.src) {
            return new URL("../", document.currentScript.src).href;
        }
    } catch (e) { /* 老浏览器没有 URL/currentScript 时退回根路径 */ }
    return "/";
})();
var feedbackAssetsRequested = false; // 是否已尝试注入公共提示的 CSS/JS
var feedbackAssetsFailed = false;    // 提示脚本加载失败（404/离线）时退回旧 showToast 纯文本，保证不静默
var pendingFeedbackState = null;     // 提示脚本尚未加载完时暂存最新状态（只保留最新一条，不叠列表）

/** 拼出成绩描述，如 “2048 · 128 分”“猜数字 · 3 次”；game 已在白名单内，单位查不到时退回“分”。 */
function describeScore(game, score) {
    var label = GAME_LABELS[game] || game;
    var unit = GAME_UNITS[game] || "分";
    return label + " · " + score + " " + unit;
}

/** 把被服务器拒绝的 HTTP 状态码翻成统一中文原因（不直接暴露英文报错/响应体）。 */
function rejectedReason(status) {
    if (status === 400) return "服务器拒绝了这条成绩（HTTP 400，成绩格式不符合规则）";
    if (status === 401 || status === 403) return "服务器拒绝了这条成绩（HTTP " + status + "，可能是昵称或分数不符合规则）";
    if (status === 404) return "服务器找不到成绩写入位置（HTTP 404，可能服务暂时不可用）";
    if (status === 429) return "操作有点频繁（HTTP 429），请稍后再试";
    return "服务器没有接受这条成绩（HTTP " + (status || "未知") + "）";
}

/** 按当前提示面板是否就绪，把状态交给 js/score-feedback.js；未就绪时暂存并触发加载。 */
function presentFeedback(state) {
    if (typeof document === "undefined") return; // Node 测试环境不涉及 UI
    if (window.MMScoreFeedback && typeof window.MMScoreFeedback.show === "function") {
        pendingFeedbackState = null;
        try { window.MMScoreFeedback.show(state); } catch (e) { /* 面板异常不能影响游戏 */ }
        return;
    }
    pendingFeedbackState = state;
    ensureFeedbackUi();
    if (feedbackAssetsFailed) {
        // 兜底：公共提示脚本加载失败（极端离线/404）时用旧版纯文本轻提示，至少让用户知道结果。
        try { showToast(state.title + (state.text ? "：" + state.text : ""), 6000); } catch (e) {}
    }
}

/** 提示脚本加载完成后，显示等待期间最新的一条状态。 */
function drainPendingFeedback() {
    if (!pendingFeedbackState) return;
    if (window.MMScoreFeedback && typeof window.MMScoreFeedback.show === "function") {
        var s = pendingFeedbackState;
        pendingFeedbackState = null;
        try { window.MMScoreFeedback.show(s); } catch (e) {}
    }
}

/** 首次需要提示时注入公共样式与脚本（不阻塞游戏；通常第一局结束前已加载完成）。 */
function ensureFeedbackUi() {
    if (typeof document === "undefined" || feedbackAssetsRequested) return;
    feedbackAssetsRequested = true;
    try {
        if (!document.querySelector('link[data-mm-score-feedback]')) {
            var link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = REPORT_SCRIPT_BASE + "js/score-feedback.css?v=" + SCORE_FEEDBACK_VERSION;
            link.setAttribute("data-mm-score-feedback", "");
            (document.head || document.documentElement).appendChild(link);
        }
        if (!window.MMScoreFeedback && !document.querySelector('script[data-mm-score-feedback]')) {
            var sc = document.createElement("script");
            sc.src = REPORT_SCRIPT_BASE + "js/score-feedback.js?v=" + SCORE_FEEDBACK_VERSION;
            sc.async = true;
            sc.setAttribute("data-mm-score-feedback", "");
            sc.onload = function () { drainPendingFeedback(); };
            sc.onerror = function () {
                feedbackAssetsFailed = true;
                if (pendingFeedbackState) { var s = pendingFeedbackState; pendingFeedbackState = null; try { showToast(s.title + (s.text ? "：" + s.text : ""), 6000); } catch (e) {} }
            };
            (document.head || document.documentElement).appendChild(sc);
        }
    } catch (e) {
        feedbackAssetsFailed = true;
        if (pendingFeedbackState) { var s2 = pendingFeedbackState; pendingFeedbackState = null; try { showToast(s2.title + (s2.text ? "：" + s2.text : ""), 6000); } catch (e2) {} }
    }
}

// ============================================================================
// ticket：把一次 reportScore 调用和它在队列/网络里的最终结果对应起来
//   tickets 只保存还没结束的 ticket；activeTicket 指向最近一次 reportScore 的 ticket。
//   更新提示时只有 ticket === activeTicket 才改 UI：旧一局迟到的成功/失败回调不会覆盖刚弹出的新一局提示。
//   reportScore 返回的 Promise 在进入最终状态（uploaded/rejected/saved/superseded/guest/invalid）时 resolve。
// ============================================================================
// tickets / activeTicket / lastFailed 已在文件顶部常量区提前声明（方便 MMOwner 同步回调时安全访问）。

/** 条目唯一 key：game+name+ts+score 用不可见分隔符拼接（昵称可能含空格/标点，不能用简单拼接）。 */
function itemKey(it) {
    return String(it.game) + "\u0000" + String(it.name) + "\u0000" + String(it.ts) + "\u0000" + String(it.score);
}

/** 新建一个 ticket 并返回；Promise 永远 resolve（不会 reject），调用方可选地 await 最终状态。 */
function makeTicket(item) {
    var resolveFn = null;
    var promise = new Promise(function (res) { resolveFn = res; });
    var t = { key: itemKey(item), item: item, state: "queued", promise: promise, resolve: resolveFn };
    tickets.push(t);
    return t;
}

/** 按 key 查找尚未结算的 ticket；找不到返回 null（例如页面重载后补传的历史条目）。 */
function findTicket(key) {
    for (var i = 0; i < tickets.length; i++) if (tickets[i].key === key) return tickets[i];
    return null;
}

/** 从 tickets 中移除（不改变状态）。 */
function dropTicket(t) {
    var i = tickets.indexOf(t);
    if (i >= 0) tickets.splice(i, 1);
}

/** 把 ticket 结算为最终状态：更新内部状态、resolve Promise（只 resolve 一次）。 */
function settleTicket(t, status, extra) {
    if (!t) return;
    t.state = status;
    if (t.resolve) {
        var out = { status: status, game: t.item.game, score: t.item.score, name: t.item.name, ts: t.item.ts };
        if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = extra[k];
        try { t.resolve(out); } catch (e) {}
        t.resolve = null;
    }
}

/**
 * 按 ticket 状态更新统一提示（只有当前 activeTicket 才更新面板，避免旧局回调覆盖新局提示）。
 * @param {object|null} t ticket；@param {string} state queued/uploading/retrying/saved/uploaded/rejected/guest。
 * @param {object} [extra] retrying 时 {fail:次数}；rejected 时 {httpStatus:状态码}。
 */
function updateTicketUi(t, state, extra) {
    if (!t) return;
    t.state = state;
    if (t !== activeTicket) return;
    extra = extra || {};
    var desc = describeScore(t.item.game, t.item.score);
    var retryAction = { label: "重试", kind: "primary", onClick: function () { retryLastReport(); } };
    var rankingAction = { label: "看榜单", kind: "primary", href: REPORT_SCRIPT_BASE + "games/ranking.html" };
    if (state === "queued") {
        presentFeedback({ kind: "info", title: "成绩已保存在本机", text: desc + " · 正在排队等待上传，稍后自动发送。" });
    } else if (state === "uploading") {
        presentFeedback({ kind: "info", title: "正在上传成绩…", text: desc + " · 正在确认是否上榜。" });
    } else if (state === "retrying") {
        presentFeedback({ kind: "warn", title: "网络不稳定，正在重试（" + (extra.fail || 1) + "/" + MAX_RETRY + "）", text: desc + " · 成绩已保存在本机，恢复网络后会自动重试。" });
    } else if (state === "saved") {
        presentFeedback({ kind: "warn", title: "成绩还没上传成功", text: desc + " · 成绩已保存在本机，下次打开页面会自动重试；请检查网络后点「重试」。", actions: [retryAction] });
    } else if (state === "uploaded") {
        // 排行榜公开页只展示 >0 分的成绩；0 分仍算上传成功（规则允许），但提示要如实说明不会出现在公开榜。
        if (t.item.score > 0) {
            presentFeedback({ kind: "success", title: "成绩已上榜", text: desc + " · 已写入排行榜，可到「看榜单」里查看。", actions: [rankingAction], autoHideMs: 6000 });
        } else {
            presentFeedback({ kind: "success", title: "成绩已上传", text: desc + " · 0 分不会显示在公开榜单上。", actions: [rankingAction], autoHideMs: 6000 });
        }
    } else if (state === "rejected") {
        presentFeedback({ kind: "error", title: "成绩未上传", text: desc + " 未上榜：" + rejectedReason(extra.httpStatus) + "。请检查昵称后重新玩一局，或点「重试」。", actions: [retryAction] });
    }
}

/** 游客/未登录提示：成绩不入队也不发请求；带“去登录”（游戏页没有登录弹窗，跳首页登录入口）。 */
function presentGuestFeedback(game, score) {
    var desc = describeScore(game, score);
    presentFeedback({
        kind: "guest",
        title: "游客成绩不会上榜",
        text: desc + " 没有上传。想上榜请登录后重新玩一局。",
        actions: [{ label: "去登录", kind: "primary", href: REPORT_SCRIPT_BASE, newTab: false }]
    });
}

/** 没有对应 ticket 的历史队列补传失败时，显示通用提示（不冒充“本局上传”）。 */
function showGenericFailure(state, status) {
    if (state === "saved") {
        presentFeedback({ kind: "warn", title: "有一条成绩还没上传成功", text: "成绩保存在本机，下次打开页面会自动重试；请检查网络后点「重试」。", actions: [{ label: "重试", kind: "primary", onClick: function () { retryLastReport(); } }] });
    } else if (state === "rejected") {
        presentFeedback({ kind: "error", title: "有一条成绩未上传", text: rejectedReason(status) + "。请检查昵称后重新玩一局，或点「重试」。", actions: [{ label: "重试", kind: "primary", onClick: function () { retryLastReport(); } }] });
    }
}

// 浏览器顶层就把公共提示资源挂上（异步、不阻塞）；即使第一次 reportScore 来得很快，presentFeedback 也会等 onload。
if (typeof document !== "undefined") {
    try { ensureFeedbackUi(); } catch (e) { /* 提示资源加载失败不影响游戏与上报 */ }
}

/**
 * 上报一局成绩的公开入口：校验分数 → 身份判断 → 清洗昵称 → 入队并立即尝试发送 → 返回最终状态 Promise。
 * @param {*} game 游戏 id（应在 GAME_LIMITS 白名单内）。
 * @param {*} score 本局分数（应为有限数字）。
 * @returns {Promise<{status:string, game?:string, score?:number, name?:string, ts?:number, httpStatus?:number}>}
 *   status 取值：invalid（游戏/分数非法，直接忽略）、guest（未登录/游客，未上传）、uploaded（已写入）、
 *   rejected（服务器拒绝，附 httpStatus）、saved（网络重试用尽，已保存在本机）、superseded（同游戏同名的
 *   待传旧条目被本局覆盖）。Promise 永不 reject；旧调用方忽略返回值不受影响。
 * 副作用：读 localStorage.playerName；已登录时读并写 localStorage.reportPending（saveQueue），启动异步网络请求与
 * 统一提示面板。未登录/游客时只显示统一提示，不写队列、不发请求。
 * 同一游戏同名已在待传队列时原位更新为最新一局（不在末尾重复堆积），对应 Firestore 同文档覆盖语义；
 * 但若那一条正在发送在途，则不覆盖它，而是追加新条目，避免在途请求的完成回调把新成绩一起删掉。
 * 超过 MAX_QUEUE_LEN 时丢弃最旧的非在途条目，给存储留上限。前端校验可通过直接调用接口绕过，不能防作弊。
 */
function reportScore(game, score) {
    var cleanScore = normalizeScore(game, score);
    if (cleanScore === null) return Promise.resolve({ status: "invalid" }); // 非法游戏 / 非有限数字 / 越界分数直接丢弃

    ensureAuthSubscription(); // 只在此处懒订阅 MMOwner，避免页面加载/免登录联机前加载 Firebase
    var signIn = getSignInState();
    if (!signIn.signedIn) {
        // 未登录与匿名游客不提交（前端行为层；Firestore 规则仍是公开写，由服务端规则兜底权限）。
        presentGuestFeedback(game, cleanScore);
        return Promise.resolve({ status: "guest", source: signIn.source, game: game, score: cleanScore });
    }

    var name = sanitizeName(localStorage.getItem("playerName") || ""); // 取本地昵称并清洗，无则匿名
    var ts = Date.now();
    var item = { game: game, score: cleanScore, name: name, ts: ts, fail: 0 };
    var key = itemKey(item);

    // 同一局重复调用防抖（按钮连点/结束逻辑重入的第三道保险；各游戏自己的锁仍是第一道）：
    // 1 秒内 game+name+score 完全相同的调用直接复用上一次的 Promise，不重复入队、不重复弹提示。
    // 注意防抖键不含 ts（同一局第二次调用时 ts 已经不同，包含 ts 就永远匹配不上）。
    var callKey = game + "\u0001" + name + "\u0001" + cleanScore;
    if (lastCall && lastCall.callKey === callKey && ts - lastCall.at < DUP_WINDOW_MS && lastCall.promise) {
        return lastCall.promise;
    }

    var q = loadQueue();
    // 同名同游戏还在待传队列里：更新为最新一局，不重复堆积（与 Firestore 同文档覆盖语义一致）；
    // 例外：正在在途发送的那一条不能原位覆盖（改为追加新条目），否则旧请求的成功回调会误删新成绩。
    var idx = -1;
    for (var i = 0; i < q.length; i++) {
        if (q[i].game === game && q[i].name === name) { idx = i; break; }
    }
    if (idx >= 0 && flushing && inflightKey === itemKey(q[idx])) idx = -1; // 在途 → 追加
    if (idx >= 0) {
        var oldTicket = findTicket(itemKey(q[idx]));
        if (oldTicket) { settleTicket(oldTicket, "superseded"); dropTicket(oldTicket); }
        q[idx] = item;
    } else {
        if (q.length >= MAX_QUEUE_LEN) {
            // 丢弃最旧的非在途条目（队首若正好在途就丢第二条），避免把正在发送的那条删掉。
            var drop = (flushing && inflightKey && q.length > 1 && itemKey(q[0]) === inflightKey) ? 1 : 0;
            if (flushDropTicket(q[drop])) q.splice(drop, 1);
        }
        q.push(item);
    }
    saveQueue(q); // 先写回本地（关键：先落盘再发）

    var ticket = makeTicket(item);
    activeTicket = ticket;
    var isHead = q.length > 0 && itemKey(q[0]) === key;
    if (!flushing && isHead) updateTicketUi(ticket, "uploading");
    else updateTicketUi(ticket, "queued"); // 前面还有在途/待重试的成绩：先告知已保存、排队等待

    var resultPromise = ticket.promise;
    lastCall = { callKey: callKey, at: ts, promise: resultPromise };
    flushQueue(); // 尝试发送队首：有网立刻发，没网留在队列；不等待、不处理返回的 Promise
    return resultPromise;
}

/** 队列超限要丢弃某个条目时，把该条目对应的 ticket 结算为 superseded（若存在），避免 Promise 永远挂起。 */
function flushDropTicket(it) {
    if (!it) return false;
    var t = findTicket(itemKey(it));
    if (t) { settleTicket(t, "superseded"); dropTicket(t); }
    return true;
}

// ============================================================================
// 待传队列读写（localStorage 持久化）
// loadQueue / saveQueue 负责把「还没发出去的成绩」存在浏览器本地。localStorage 不是内存，
// 关页、断网、刷新都不丢——这正是「没网也能存成绩」的根基。
// ============================================================================
/**
 * 从 localStorage 读取待传队列，并用 normalizeEntry 逐项清洗重建，只保留前 MAX_QUEUE_LEN 个合法条目。
 * @returns {object[]} 干净的待传条目数组；键不存在、JSON 损坏、值不是数组或存储不可读时返回空数组。
 * 副作用仅读取 localStorage；try/catch 保证异常不冒泡，避免坏数据让游戏页面脚本崩溃。
 * 注意上限按“已接受的合法条目数”截断，不是只检查 raw 的前 50 项；多出的旧条目会被忽略。
 */
function loadQueue() {  // 读队列：逐项校验/重建，丢弃非法条目（防 localStorage 被改坏或塞入任意字段）。
    // localStorage.getItem 不存在该键时返回 null，JSON.parse(null) 为 null，随后 Array.isArray(null) 为假 → []。
    // 解析 JSON 语法错误或访问 localStorage 抛异常，都由最外层 catch 兜底返回空数组。
    try {
        var raw = JSON.parse(localStorage.getItem(PENDING_KEY));
        if (!Array.isArray(raw)) return [];
        var out = [];
        // 逐项重建：normalizeEntry 返回全新对象或 null；非法条目跳过，达到队列上限即停止扫描。
        for (var i = 0; i < raw.length && out.length < MAX_QUEUE_LEN; i++) {
            var it = normalizeEntry(raw[i]);
            if (it) out.push(it);
        }
        return out;
    }
    catch (e) { return []; }   // JSON 损坏或键不存在 → 返回空数组，避免脚本崩掉
}
/**
 * 把整个待传队列序列化为 JSON 后写回 localStorage[PENDING_KEY]。
 * @param {object[]} q 要保存的待传条目数组（通常来自 loadQueue 或 reportScore）。
 * @returns {void} 无返回值；写入失败（存储已满、被禁用、隐私模式限制等）静默忽略、不抛错。
 * 副作用为本地持久化写入；失败时队列不会持久保存，本页重启后可能丢失，但不会打断正在进行的小游戏。
 */
function saveQueue(q) {  // 写回队列。参数：q（数组）。返回：无。写失败静默忽略（localStorage 满/禁用），绝不抛错影响游戏。
    try { localStorage.setItem(PENDING_KEY, JSON.stringify(q)); } catch (e) {}
}

// ============================================================================
// 文档 ID 生成 docId(item)
// Firestore 文档 ID 只能含 ASCII 字符，中文名不能直接当 ID，所以把「游戏」和「名字」各自
// 转成 UTF-8 十六进制字符串（纯 ASCII），用下划线连接。同名玩家得到同一文档 ID → 自动覆盖为最新。
//   参数：item —— {game, name}。返回：文档 ID 字符串。
// 注意：Firestore REST「路径式 /scores/{id} 创建」不被识别，必须用 ?documentId= 查询参数。
// ============================================================================
/**
 * 由游戏 id 与玩家名生成 scores 文档 ID，两段各自 UTF-8 十六进制后由下划线连接。
 * @param {{game:string,name:string}} item 含游戏 id 和已清洗昵称的待传/成绩条目。
 * @returns {string} 全 ASCII 的文档 ID；同游戏同名总得到同一 ID，写入因此落到同一文档并覆盖。
 * 纯函数，无副作用。与 ranking.html/admin.html 的解码约定必须一致，改名或换编码会让旧成绩变孤儿。
 * 旧示例注释更正：两段都编码成十六进制，snake 这一段实际是 736e616b65（不是字面 snake），
 * 例如 snake + 毛毛 得到 736e616b65_e6af9be6af9b。
 */
function docId(item) {
    /**
     * 内部箭头函数：把一段字符串按 UTF-8 编成小写十六进制 ASCII 串。
     * @param {string} s 游戏 id 或玩家名。
     * @returns {string} 每字节固定两位的十六进制串；空串得到空串。
     * 纯函数；中文名由 TextEncoder 编为多字节 UTF-8，padStart(2,"0") 确保每字节两位，防止前导零丢失。
     */
    const hex = (s) => {
        const bytes = new TextEncoder().encode(s);                 // 字符串 → UTF-8 字节
        let h = "";
        // 匿名回调：b 是当前字节（0–255），转十六进制并补足两位后追加到 h；forEach 只借助它累积字符串。
        bytes.forEach(b => h += b.toString(16).padStart(2, "0")); // 每字节转成 2 位十六进制
        return h;
    };
    return hex(item.game) + "_" + hex(item.name);                 // 例：snake_e6af9be6af9b（毛毛 的 UTF-8 hex）
}

// ============================================================================
// 构造 Firestore 文档 buildDoc(item)
// 把一条成绩组装成 Firestore REST 期望的 JSON 结构（fields 包裹 + 类型标签）。
// Firestore 数字必须写成字符串形式的 integerValue。
//   参数：item —— {game,score,name,ts}。返回：可作为请求 body 的对象。
// ============================================================================
/**
 * 把一条成绩转换成 Firestore REST 的文档 JSON 结构（fields 包裹 + 类型标签）。
 * @param {{game:string,score:number,name:string,ts:number}} item 已归一化的条目。
 * @returns {{fields:{game:{stringValue:string},name:{stringValue:string},score:{integerValue:string},ts:{integerValue:string}}}}
 * 可作为 POST/PATCH 请求体；纯函数，不修改 item。score/ts 是数值但 REST 的 integerValue 规定写十进制字符串；
 * 这四字段正好匹配 firestore.rules goodScore 的 hasOnly 白名单，缺少或多写字段会被拒绝。
 */
function buildDoc(item) {
    return {
        fields: {
            game:  { stringValue: item.game },            // 游戏 id（字符串）
            name:  { stringValue: item.name },            // 玩家名（字符串）
            score: { integerValue: String(item.score) },  // 分数（数字，Firestore 需转字符串）
            ts:    { integerValue: String(item.ts) }      // 时间戳（数字）
        }
    };
}

// ============================================================================
// ★★ 发送队列 flushQueue() —— 本文件最核心的「断网补传」机制 ★★
// 设计思路：所有成绩先落地到 localStorage 队列，然后「一次只发队首一条」；
// 成功出队；失败累加次数，可重试的隔 3 秒重试；重试 3 次仍不行就保留在本地，等下次页面加载
// 或用户点“重试”再补传。因此哪怕完全没网，成绩也不会丢失。
// 流程：①入口检查登录态（未登录/游客直接返回）与发送锁 → ②读队列、队空或失败次数用尽则停（用尽时
// 提示“已保存在本机”，条目留在队首阻塞后续）→ ③AbortController 15s 超时 → ④POST 创建，
// 遇 409（同名已存在）改 PATCH 覆盖 score/ts → ⑤成功按条目 key 出队并继续下一条。
// 失败分类：网络异常/超时与 HTTP 429、5xx 记 fail+1 并重试；HTTP 4xx（规则拒绝、格式错误等）不自动重试，
// 出队并给最近一局显示统一中文原因与“重试”按钮。retryLastReport() 会清零 fail 并把该条移回队首立即重发。
// flushing / inflightKey 已在文件顶部常量区提前声明（var，避免顶层 MMOwner 同步回调时的暂时性死区）。

/**
 * 发送队列队首一条并驱动统一提示。入口处理登录态与阻塞，网络/HTTP 结果交给 onUploaded/onRetryableFailure/onRejected。
 * @returns {void} 不返回 Promise；副作用为读写 localStorage[PENDING_KEY]、发公开写请求、更新提示面板。
 * 全局锁 flushing 保证同一时间只有一条在途；队首 fail 达到 MAX_RETRY 时本轮直接不发送。
 */
function flushQueue() {
    if (flushing) return;                      // 已在发送则直接返回，避免并发
    if (!getSignInState().signedIn) return;    // 未登录/游客不发送、不补传
    const q = loadQueue();                     // 每次调用重新读存储里的最新队列，避免覆盖其他调用刚入队的成绩
    if (q.length === 0) return;                // 没有待传，结束
    const head = q[0];                         // 只看队首（一次只发一条）
    const headKey = itemKey(head);
    if ((head.fail || 0) >= MAX_RETRY) {
        // 这条已重试到头：不发送，保留在本地；提示最近一局（若它也在等上传）改为“已保存在本机，可重试”。
        notifyBlocked(head);
        return;
    }
    // 上锁：此后直到 releaseLockAndContinue 的定时器释放前，其他 flushQueue 调用都会在上面的 if 返回。
    flushing = true;
    inflightKey = headKey;
    const item = head;
    const ticket = findTicket(headKey);
    if (ticket) updateTicketUi(ticket, "uploading"); // 轮到它真正发送时把“排队中”更新为“正在上传”

    // 超时控制：能用 AbortController 就建一个，超时后 abort() 中断；老浏览器退化为无超时
    // 不支持 AbortController 时 ctrl/timer 都为 null，请求不带 signal，也就没有 15 秒自动中止（旧环境退化）。
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), REQ_TIMEOUT) : null;

    // Firestore REST: 创建用 ?documentId= ; 存在(409)则 PATCH /scores/{id} 覆盖字段
    const id = docId(item);                    // 同名同游戏 → 同文档 ID，天然去重覆盖
    const url = FS_BASE + "/scores?documentId=" + id + "&key=" + FS_KEY; // POST 创建地址
    const body = buildDoc(item);               // 组装 fields 结构

    /**
     * 内部箭头函数（闭包）：执行本次写入——POST 创建；只有收到 HTTP 409 才改用 PATCH 覆盖 score/ts。
     * @returns {Promise<{ok:boolean,status:number,retryable?:boolean}>} 收到 HTTP 响应后返回：POST 200/201 或 PATCH 200
     * 为 ok:true；其他 HTTP 状态为 ok:false 并带 status 与是否可重试（429/5xx 可重试，其余 4xx 不可重试）。
     * 网络错误或超时中止时 Promise 拒绝（由外层 catch 统一按可重试处理）。
     * 副作用：发公开写网络请求；不改队列/本地存储（由外层根据返回结果决定出队或重试）。
     */
    const doWrite = () => fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        keepalive: true,                       // 允许页面关闭的一瞬也把请求发完
        signal: ctrl ? ctrl.signal : undefined // 挂上超时信号
    }).then(r => {
        // POST 创建只把 200/201 当成功（Firestore REST 新建文档）；其他状态下面另处理，不解析响应体。
        if (r.status === 200 || r.status === 201) return { ok: true, status: r.status }; // 创建成功
        // 已存在(409) → 用 PATCH 覆盖(score/ts)，只更新分数和时间
        // 这个分支的请求仍带同一个超时 signal；先 POST 失败(409) 再 PATCH 是正常覆盖流程，不增加 fail 计数。
        if (r.status === 409) {
            const patchUrl = FS_BASE + "/scores/" + id + "?key=" + FS_KEY +
                "&updateMask.fieldPaths=score&updateMask.fieldPaths=ts";
            const patchBody = { fields: { score: { integerValue: String(item.score) }, ts: { integerValue: String(item.ts) } } };
            return fetch(patchUrl, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(patchBody),
                keepalive: true,
                signal: ctrl ? ctrl.signal : undefined
            }).then(p => ({ ok: p.status === 200, status: p.status, retryable: isRetryableStatus(p.status) })); // PATCH 成功才算 ok
            // 注：PATCH 分支仅认 HTTP 200 为成功（与 POST 的 200/201 略有不同）；非 200 也带 status/retryable 返回。
        }
        // 其它 HTTP 状态（规则拒绝 403、请求格式 400、限流 429、服务端 5xx）：返回 ok:false 与是否可重试。
        return { ok: false, status: r.status, retryable: isRetryableStatus(r.status) };
    });

    // 启动写入；then 处理已收到的 HTTP 结果，catch 处理网络/超时异常，finally 负责清理超时定时器。
    doWrite()
    .then(d => {
        if (d.ok) {
            console.log("[排行榜] 成绩已上传 Firestore:", d.status);
            onUploaded(item, headKey);
        } else if (d.retryable) {
            console.log("[排行榜] 上传暂时失败（HTTP " + d.status + "），稍后重试");
            onRetryableFailure(item, headKey, "HTTP " + d.status);
        } else {
            console.log("[排行榜] 服务器未接受该成绩（HTTP " + d.status + "），不再自动重试");
            onRejected(item, headKey, d.status);
        }
    })
    .catch(e => {
        // 走到这里 = 网络错误 / 超时 abort / DNS 失败等真正没收到响应的异常；按可重试处理。
        var msg = e && e.message ? e.message : String(e);
        console.log("[排行榜] 上传异常（将重试）:", msg);
        onRetryableFailure(item, headKey, msg);
    })
    // 匿名回调：无论成功、被拒还是网络失败，都清掉本次请求的超时定时器，避免旧定时器之后误中止别的事；
    // 没有 AbortController 的旧环境 timer 为 null，于是不调用 clearTimeout。重试用的延时定时器不在这里清。
    .finally(() => { if (timer) clearTimeout(timer); }); // 无论成败都清掉超时定时器
}

/** 释放发送锁并在 delay 毫秒后继续发送下一条（队列空/队首被阻塞时 flushQueue 自己会停下）。 */
function releaseLockAndContinue(delay) {
    setTimeout(function () {
        flushing = false;
        inflightKey = null;
        flushQueue();
    }, delay || 100);
}

/** 从本地队列里精确移除指定 key 的一条（而不是盲 shift 队首），保存后返回是否删到。 */
function removeQueueItem(key) {
    var q = loadQueue();
    for (var i = 0; i < q.length; i++) {
        if (itemKey(q[i]) === key) { q.splice(i, 1); break; }
    }
    saveQueue(q);
}

/** 发送成功：按 key 出队；最近一局显示“已上榜/已上传”，旧局静默；随后继续下一条。 */
function onUploaded(item, key) {
    removeQueueItem(key);
    var t = findTicket(key);
    if (t) {
        updateTicketUi(t, "uploaded");
        settleTicket(t, "uploaded");
        dropTicket(t);
    } // 没有 ticket 说明是页面重载后的历史队列补传：成功静默，不打扰正在玩的这一局
    releaseLockAndContinue(100);
}

/** 发送遇到可重试失败（网络异常/超时/429/5xx）：fail+1 并保存；未到上限隔 3 秒重试，用尽后保留在本地。 */
function onRetryableFailure(item, key, errMsg) {
    var q = loadQueue();
    var idx = -1;
    for (var i = 0; i < q.length; i++) if (itemKey(q[i]) === key) { idx = i; break; }
    if (idx < 0) {
        // 条目在等待/响应期间已被别的页面或防抖逻辑替换：不再重试，直接继续下一条，避免把新条目错发。
        releaseLockAndContinue(100);
        return;
    }
    q[idx].fail = (q[idx].fail || 0) + 1;
    var fail = q[idx].fail;
    saveQueue(q);
    var t = findTicket(key);
    if (fail < MAX_RETRY) {
        console.log("[排行榜] 上传失败(" + fail + "/" + MAX_RETRY + ")，" + Math.round(RETRY_DELAY / 1000) + " 秒后重试:", errMsg);
        if (t) updateTicketUi(t, "retrying", { fail: fail });
        // 没有 ticket（页面重载后的历史队列补传）时，重试过程中保持安静，只有用尽 3 次才提示，避免反复打扰。
        // 未达 3 次上限：延时 RETRY_DELAY（3 秒）释放全局锁后再调 flushQueue 重试同一条；
        // 等待期间 flushing 仍为 true，其他触发不会并发发这条。
        setTimeout(function () { flushing = false; inflightKey = null; flushQueue(); }, RETRY_DELAY);
    } else {
        console.log("[排行榜] 网络重试已尽, 成绩保留本地, 下次打开页面再试");
        lastFailed = { game: q[idx].game, score: q[idx].score, name: q[idx].name, ts: q[idx].ts, fail: 0 };
        blockedNotifiedKey = key; // 已经提示过“已保存在本机”，500ms 后 flushQueue 入口被 fail>=MAX 拦住时不要再用通用提示覆盖
        if (t) { updateTicketUi(t, "saved"); settleTicket(t, "saved", { fail: fail, message: errMsg || "" }); dropTicket(t); }
        else showGenericFailure("saved");
        // 达到 3 次后：500ms 后释放锁并再调用 flushQueue，但队首 fail 仍 >= MAX_RETRY，会被入口直接拦住，
        // 不会立刻再发；条目保留在本地，等下一次整页 load 清零 fail（见下方 load 监听）或用户点“重试”。
        setTimeout(function () { flushing = false; inflightKey = null; flushQueue(); }, 500);
    }
}

/** 收到不可重试的 4xx：出队避免堵住后续成绩；最近一局显示统一中文原因与“重试”按钮；随后继续下一条。 */
function onRejected(item, key, status) {
    removeQueueItem(key);
    lastFailed = { game: item.game, score: item.score, name: item.name, ts: item.ts, fail: 0 };
    var t = findTicket(key);
    if (t) {
        updateTicketUi(t, "rejected", { httpStatus: status });
        settleTicket(t, "rejected", { httpStatus: status });
        dropTicket(t);
    } else {
        showGenericFailure("rejected", status);
    }
    releaseLockAndContinue(100);
}

/** 队首已重试用尽时被拦住：把当前提示（最近一局 ticket）切成“已保存在本机，可重试”，不重复弹多条。 */
function notifyBlocked(head) {
    var t = activeTicket;
    if (t && (t.state === "queued" || t.state === "uploading" || t.state === "retrying")) {
        lastFailed = { game: t.item.game, score: t.item.score, name: t.item.name, ts: t.item.ts, fail: 0 };
        updateTicketUi(t, "saved");
        settleTicket(t, "saved", { fail: (head.fail || MAX_RETRY) });
        dropTicket(t);
        return;
    }
    // 没有进行中的 ticket（例如页面加载时的历史队列被阻塞）：只有首次尝试发送失败才提示一次，避免重复触发刷屏。
    if (blockedNotifiedKey === itemKey(head)) return;
    blockedNotifiedKey = itemKey(head);
    lastFailed = { game: head.game, score: head.score, name: head.name, ts: head.ts, fail: 0 };
    showGenericFailure("saved");
}
var blockedNotifiedKey = null;

/**
 * “重试”按钮的入口（window.MMScoreReport.retry）：把队列里所有条目的 fail 清零；
 * 若没有在途请求，把最近失败/当前提示那一局移回队首并立即发送；有在途请求时只清零 fail，等它自己的定时器继续。
 * @returns {boolean} 是否有可重试的条目（队列非空或存在 lastFailed）。
 * 副作用：写 localStorage[PENDING_KEY]、更新提示面板、触发 flushQueue。不改变登录判定；未登录时 flushQueue 不会发送。
 */
function retryLastReport() {
    var signedIn = getSignInState().signedIn;
    if (!signedIn) {
        // 未登录/游客不会提交：只显示统一游客提示（不显示任何虚假分数）。
        presentFeedback({
            kind: "guest",
            title: "游客成绩不会上榜",
            text: "当前未登录，成绩没有上传。想上榜请登录后重新玩一局。",
            actions: [{ label: "去登录", kind: "primary", href: REPORT_SCRIPT_BASE }]
        });
        return false;
    }
    var q = loadQueue();
    q.forEach(function (it) { it.fail = 0; });
    var target = null;
    if (activeTicket && activeTicket.item && activeTicket.state !== "uploaded" && activeTicket.state !== "superseded" && activeTicket.state !== "guest") target = activeTicket.item;
    else if (lastFailed) target = lastFailed;
    if (target) {
        var clean = normalizeEntry(target);
        if (clean) {
            clean.fail = 0;
            var tk = itemKey(clean);
            // 重试当前这一局：把它放回队首；同时移除队列里与它同游戏同名的旧局（最新一局覆盖语义，避免旧局晚到
            // 把新成绩覆盖掉）。若旧局正在在途，它的响应回来时按 key 找不到条目会被忽略，随后立即发送本局。
            // 其它游戏的成绩保持原相对顺序排在后面，重试成功后继续发送。
            var rest = [];
            for (var i = 0; i < q.length; i++) {
                if (itemKey(q[i]) === tk) continue;
                if (q[i].game === clean.game && q[i].name === clean.name) {
                    var oldT = findTicket(itemKey(q[i]));
                    if (oldT) { settleTicket(oldT, "superseded"); dropTicket(oldT); }
                    continue;
                }
                rest.push(q[i]);
            }
            q = [clean].concat(rest).slice(0, MAX_QUEUE_LEN);
            if (!activeTicket) {
                // 历史队列补传失败时的通用提示没有 target ticket：补建一个跟踪提示（Promise 不会被外部 await）。
                activeTicket = makeTicket(clean);
            }
            if (activeTicket.key !== tk) activeTicket.key = tk;
            if (tickets.indexOf(activeTicket) < 0) tickets.push(activeTicket);
            activeTicket.state = "uploading";
        }
    }
    saveQueue(q);
    lastFailed = null;
    blockedNotifiedKey = null;
    if (activeTicket) updateTicketUi(activeTicket, "uploading");
    if (q.length && !flushing) flushQueue();
    return q.length > 0;
}

// 暴露给提示面板/测试/外部脚本：retry 对应“重试”按钮；getSignInState/getQueue 只读辅助。
if (typeof window !== "undefined") {
    window.MMScoreReport = {
        retry: retryLastReport,
        getSignInState: function () { return getSignInState(); },
        getQueue: function () { try { return loadQueue(); } catch (e) { return []; } },
        version: "2026-12-27"
    };
}

// ============================================================================
// ★ 断网补传核心：页面加载时自动重发历史遗留成绩 ★
// 每次页面重开都会执行：读本地待传队列，把每条的重试计数 fail 清零（上次失败可能只是当时没网，
// 现在重新给机会），再延迟 800ms 触发一次 flushQueue 把遗留成绩补传上去。
// 这就是「没网络时成绩存本地待传队列、开梯子/恢复网络后自动补传」的完整闭环。
// ============================================================================
if (typeof window !== "undefined" && window.addEventListener) {
    // 匿名 load 回调（在浏览器整页 load 后调用一次，并延迟 800ms 启动队列）：
    // ① 读本地队列；② 把所有条目的 fail 重置为 0，给上次重试用尽的历史成绩新一轮机会；
    // ③ 保存回本地；④ 等 800ms 让首屏资源先加载，再触发 flushQueue 逐条补传。
    // 补传前先看登录态：未登录/游客不补传（也不清零 fail）；登录态确认后由 MMOwner 回调触发补传。
    // @returns {void} 不返回数据；副作用是写 localStorage 并安排发送。Node 下 window 未定义，不注册此监听。
    window.addEventListener("load", () => {
        setTimeout(function () {
            if (!getSignInState().signedIn) return; // 未登录/游客：历史队列原样保留，等真正登录后再补传
            const q = loadQueue();
            if (q.length === 0) return;
            // 匿名回调：it 是队列条目（normalizeEntry 重建的对象），把它的失败次数归零。重置后再 saveQueue 持久化，
            // 这样即使上次已用尽 3 次重试，页面重开后也能再次尝试；注意这会让超出本次会话的持久条目每次重开都重试。
            q.forEach(it => { it.fail = 0; });     // 清零重试计数，给历史成绩新一轮重试机会
            saveQueue(q);
            // 传函数引用 flushQueue，延时 800ms 调度；不在 load 当刻立即抢占首屏带宽。若队列为空会自行返回。
            setTimeout(flushQueue, 800);           // 等页面稳定后再补发，避免一进来抢带宽
        }, 800);
    });
}

// ============================================================================
// 右上角轻提示 showToast(msg, ms)——不阻塞游戏的非模态提示，用于「上传失败稍后重试」等提醒
//   参数：msg —— 文案；ms —— 显示时长毫秒（默认 2600ms）。返回：无。
//   逻辑：复用已有浮层，首次调用时动态创建右上角浮层，文本 / 淡入淡出用 CSS transition。
// ============================================================================
/**
 * 在视口右上角展示非模态、不拦截点击的轻提示，到时长后淡出；用于上传重试用尽等不会打断游戏的提醒。
 * @param {string} msg 要显示的文本，写入 textContent，按纯文本显示而不是 HTML。
 * @param {number} [ms=2600] 保持可见多少毫秒后开始淡出（0 或省略时用默认 2600）。
 * @returns {void} 无返回值；副作用是在首次调用时向 body 追加 #rToast 浮层，之后复用并改文字/透明度与定时器。
 * 浮层只是界面提示，不改变上传状态；是否真的保留/重试由 flushQueue 的队列逻辑决定。
 * 正常流程使用统一的 js/score-feedback.js 面板；本函数仅在提示脚本加载失败时作纯文本兜底保留。
 */
function showToast(msg, ms) {
    ms = ms || 2600;                           // 默认显示 2.6 秒
    let box = document.getElementById("rToast"); // 复用已存在浮层
    if (!box) {
        // 首次调用：创建固定右上角、半透明黑底白字、圆角的浮层
        // cssText 一次写入内联样式：position:fixed 固定在视口；top/right 12px 不遮挡中央游戏区；
        // z-index:99999 高于页面内容；max-width:70vw 防窄屏溢出，padding/圆角/浅色字与全站紫黑主题一致；
        // transition:opacity .25s 让显示/淡出平滑；pointer-events:none 让提示不拦鼠标/触摸，游戏可继续操作。
        box = document.createElement("div");
        box.id = "rToast";
        box.style.cssText =
            "position:fixed;top:12px;right:12px;z-index:99999;max-width:70vw;" +
            "background:rgba(30, 25, 41,0.82);color:#FBF9FE;padding:10px 14px;border-radius:10px;" +
            "font-size:15px;line-height:1.4;box-shadow:0 4px 14px rgba(30, 25, 41,0.3);" +
            "transition:opacity .25s;pointer-events:none;font-family:Arial,sans-serif;";
        document.body.appendChild(box);
    }
    // 复用同一个浮层：更新文字（纯文本防注入）、把透明度设回 1（从 0 淡入）并清除上一次的隐藏定时器，
    // 避免连续提示时上一条的旧定时器提前把新提示隐藏。box._t 是挂在 DOM 节点上的自定义定时器编号。
    box.textContent = msg;                     // 写入文案
    box.style.opacity = "1";                   // 立即显示
    clearTimeout(box._t);                      // 清掉上一次隐藏定时器（连续提示不互相干扰）
    // 匿名回调：ms 毫秒后把 opacity 改为 0，由 transition 淡出；不删除浮层，下一次 showToast 可再次复用。
    box._t = setTimeout(() => { box.style.opacity = "0"; }, ms); // 到时淡出
}

// Node 单元测试入口（浏览器里 module 未定义，不会执行）
// 仅导出测试所需的纯函数/常量（sanitizeName、normalizeScore、normalizeEntry、GAME_LIMITS、MAX_NAME_CHARS、
// MAX_QUEUE_LEN）；docId、buildDoc、itemKey、resolveSignInState、isRetryableStatus 也导出供扩展测试使用。
// flushQueue、showToast 等未导出，require 时 window 未定义也不注册 load 监听、不订阅 MMOwner、不注入提示资源，
// 所以测试不会发上传请求、读写本地队列或操作 DOM。
if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        sanitizeName: sanitizeName,
        normalizeScore: normalizeScore,
        normalizeEntry: normalizeEntry,
        GAME_LIMITS: GAME_LIMITS,
        MAX_NAME_CHARS: MAX_NAME_CHARS,
        MAX_QUEUE_LEN: MAX_QUEUE_LEN,
        docId: docId,
        buildDoc: buildDoc,
        itemKey: itemKey,
        resolveSignInState: resolveSignInState,
        isRetryableStatus: isRetryableStatus,
        GAME_LABELS: GAME_LABELS,
        GAME_UNITS: GAME_UNITS,
        GAME_TABLE_SOURCE: GAME_TABLE_SOURCE,
        FALLBACK_GAME_LIMITS: FALLBACK_GAME_LIMITS,
        FALLBACK_GAME_LABELS: FALLBACK_GAME_LABELS,
        FALLBACK_GAME_UNITS: FALLBACK_GAME_UNITS,
        buildGameTables: buildGameTables,
        SCORE_FEEDBACK_VERSION: SCORE_FEEDBACK_VERSION
    };
}
