/* ============================================================================
 * 文件：gate.js —— 站点门禁合集（2026-09-14 合并 · 2026-10-11 随 anti-bot v6.0 重新合并）
 * 内容 = device-check.js(v19，设备适配门禁 · **已关闸**) + anti-bot.js(v6.0，自动化访问检测 · 严模式)
 * v19（2026-10-15）：站点完成电脑端 + 手机端适配，设备门禁**不再拦截**任何设备
 *   （苹果 / 华为 / Mac 一律直接放行）。恢复拦截的方法写在 device-check.js 第 3 节。
 * 为什么合并：原本每页发两个独立请求，慢网下各要 2~6 秒；合并后只发一个，省一个网络往返。
 * 顺序与原页面完全一致（先设备门禁，后反爬），两个脚本各自是独立 IIFE，互不依赖。
 *
 * v6.0 收紧（2026-10-11 下午）：评分v6.0 门槛：v5.1 的 2 → 6，仅弱特征不再达阈值；新增「自称 Chrome 却无 window.chrome」信号；
 *   行为窗口 3 秒 → 默认关闭无交互拦截，且计时起点从「脚本执行」后移到「页面加载完成且可见之后」
 *   （起点太早会误杀所有人 —— 那时页面还没渲染出来）。
 * v5（2026-10-11 上午，按毛毛要求「能拦机器人爬虫，错杀也不放过」）：
 *   三层防御 = 硬特征层（webdriver / UA 暗号 / 框架注入变量 / 原生函数被篡改 / 蜜罐 / 合成事件）
 *            + 评分层（门槛下调，新增 userAgentData、WebGL 软渲染、deviceMemory 等特征）
 *            + 行为层（加载完成后零真实交互 → 拦）。
 *
 * ⚠️ 本文件是**生成物**，不要直接改这里 —— 改源文件 anti-bot.js / device-check.js 后重新合并：
 *     cat 本头部 device-check.js anti-bot.js > gate.js
 * ============================================================================ */

/*
 * 文件：device-check.js —— 移动端适配检测 v19（页面加载早期执行）
 * 功能：在页面渲染前检查访客设备，做「移动端适配提示」。
 *   ⚠️ v19（2026-10-15）：**闸门已关闭，所有设备一律放行**。
 *      原因：本站这一轮把电脑端 + 手机端适配做完了（响应式断点、首页悬浮层回流、
 *      棋盘类游戏不再溢出），"因未适配而劝退"的前提消失。
 *      整套判定与放行机制原样保留（含 device-blocked.html 等提示页），恢复方法见下面第 3 节。
 *   v18 及以前的行为：匹配以下设备会跳转到提示页 /device-blocked.html（独占窗口）：
 *     a) 系统标识包含 HarmonyOS / Harmony / OpenHarmony / Huawei；
 *     b) UA 为 Macintosh 且不含 iPhone/iPad 字样（即桌面 Mac）；
 *     c) UA 含 iPhone / iPad / iPod 字样（苹果手机/平板）。
 *   其余设备（安卓/Windows/Linux/BSD/Chrome OS 等）一直正常运行。
 * 定位：源文件（**不要直接改 gate.js**，那是生成物）；改完按 gate.js 头部那行命令重新合并。
 * 说明：纯 ES5 语法 + 零外部依赖。
 * v15：document.write 整页替换 → location.replace 跳独立页。
 * v17：华为/苹果统一「弹一次就放行」（sessionStorage 标记）。
 * v18 变更（2026-08-30，用户反馈「还是进不去」——怀疑旧缓存/sessionStorage 不稳定）：
 *   三重保险放行判定：
 *     1) localStorage 持久标记 mm_dc_pass（点「继续访问」时写入，跨刷新/跨重开浏览器都有效）；
 *     2) 兼容旧 sessionStorage 标记 mm_dc_seen / mm_dc_continue（v16/v17 遗留）；
 *     3) URL 带 dc_ok=1（「继续访问」按钮跳转时携带的一次性凭证）→ 立即放行并补齐持久标记。
 * v19 变更（2026-10-15，毛毛要求「适配电脑端和手机端」）：判定闸门关闭 → 不再跳转。
 */
(function () {
    "use strict";

    // 2026-12-23 重构：本地预览不跑设备门禁；线上保持原逻辑
    if (window.SITE_IS_LOCAL) return;

    /* ── 0. 存储与凭证检查 ── */
    var LS = window.localStorage || { getItem: function () { return null; }, setItem: function () {} };
    var SS = window.sessionStorage || { getItem: function () { return null; }, setItem: function () {} };
    var DC_OK = /(^|[?&])dc_ok=1($|&)/.test(location.search || ""); // 按钮跳转带来的一次性凭证

    /* ── 1. 读取 UA（User-Agent，浏览器上报的设备/系统特征字符串，只读不写） ── */
    var ua = navigator.userAgent || "";

    /* ── 2. 未适配设备判定 ──
       2026-10-15 起本判定**恒为 false** —— 本站已经把电脑端和手机端适配做完了
       （响应式断点、首页悬浮层回流、棋盘类游戏不再横向溢出，见 responsive.css 第二轮补丁），
       原来「因未适配而劝退苹果 / 华为 / Mac 用户」的前提已经不存在了。

       ⚠️ 下面三个特征判定的变量**故意保留**（虽然不再参与判断）：
          ① 它们记录了这套门禁的完整逻辑，将来要重新开闸时有据可依；
          ② 删掉它们就得连注释一起删，恢复时反而容易漏。
       ⇒ 要恢复拦截：把下面那行 `var notAdapted = false;` 换成
          `var notAdapted = isHmHw || isMacPure || isApple;` 即可，其它一个字都不用动
          （device-blocked.html / why-blocked*.html 三个提示页也都还在仓库里）。 */
    // a) 系统标识含 HarmonyOS/Harmony/OpenHarmony/Huawei（不区分大小写）
    var isHmHw = /HarmonyOS|Harmony|OpenHarmony|Huawei/i.test(ua);
    // b) Macintosh 且不含 iPhone/iPad 字样 = 桌面 Mac（Mac 电脑 UA 特征）
    var isMacPure = /Macintosh/i.test(ua) && !/iPhone|iPad/i.test(ua);
    // c) iPhone / iPad / iPod 字样 = 苹果手机/平板（常规 UA）
    var isApple = /iPhone|iPad|iPod/i.test(ua);
    // 闸门（2026-10-15 关闸：适配完成，所有设备一律放行）
    var notAdapted = false;

    /* ── 3. 未适配拦截（华为/苹果统一：弹一次提示后放行，可正常进站） ── */
    if (notAdapted) {
        // 三重保险放行判定：localStorage 持久标记 / 旧 sessionStorage 标记 / URL 一次性凭证
        try {
            var pass = LS.getItem("mm_dc_pass") === "1" ||
                       SS.getItem("mm_dc_seen") === "1" ||
                       SS.getItem("mm_dc_continue") === "1" ||
                       DC_OK;
            if (pass) {
                // 补齐持久标记（含 URL 凭证首次进入）：以后刷新/重开都不再拦
                try { LS.setItem("mm_dc_pass", "1"); } catch (e2) {}
                return;
            }
        } catch (e) {}
        // 首次访问：记「已提示过」并跳提示页（本次弹一次，下次起放行）
        try { SS.setItem("mm_dc_seen", "1"); } catch (e) {}
        var type = isHmHw ? "hw" : (isMacPure ? "mac" : "apple");
        try { window.location.replace("/device-blocked.html?type=" + type); } catch (e) {}
    }
    /* 适配设备：什么都不做，正常继续渲染页面 */
})();
/*
 * 文件：anti-bot.js —— 反爬虫守卫 v6.0（真人优先 · 多信号组合，不再无交互秒拦）
 * 功能：在页面渲染前检测「自动化工具 / 爬虫 / 无头浏览器 / 采集脚本」，命中即跳到独立验证页。
 *
 * ⭐ v5.1 收紧（2026-10-11 下午，毛毛「你都搞一下吧」之后）：
 *   · 评分门槛 3 → **2**；新增「自称 Chrome 却没有 window.chrome」硬信号（假 UA 常见）。
 *   · 行为层观察窗口 3 秒 → **1.5 秒**，并把计时起点从「脚本执行」移到「**页面加载完成且可见之后**」
 *     —— 起点太早会把所有人误杀（那时页面还没渲染，真人来不及动手），后移之后才敢把窗口压短。
 *   · 新增加载兜底：外部资源挂住导致 load 迟迟不来时，最迟 2.5 秒照常开始计时。
 *
 * ⭐ v5 与 v4 的根本差别（2026-10-11 按毛毛要求改）：
 *   v4 = 「宁放过、勿误杀」—— 单一评分制，门槛 5 分，真人交互即放行，行为零干预。
 *   v5 = 「宁可错杀、不放过」—— 三层防御，任一层命中即拦：
 *     ① 硬特征层：命中即拦，不看行为（webdriver / UA 暗号 / 自动化框架注入的全局变量 /
 *        原生函数被篡改 / 蜜罐命中 / 伪造的合成事件）。
 *     ② 评分层：门槛从 5 分降到 3 分，并新增一批「真浏览器必然有、无头环境常常没有」的特征
 *        （userAgentData、WebGL 软渲染、deviceMemory、maxTouchPoints 矛盾等）。
 *     ③ 行为层（新）：页面打开后 BEHAVIOR_WINDOW_MS 内如果**一次真实交互都没有**（不动鼠标、
 *        不滑动、不按键、不滚动）→ 判定为「渲染完就走」的采集器，直接拦。
 *        ⇒ 这是最狠的一条，也是最能拦「真实浏览器内核的自动化」的一条。
 *
 * ⚠️ 代价（必须知情）：行为层会误杀「打开页面就静静看、3 秒内不动手」的真人。
 *   这是「错杀也不放过」的必然代价，不是 bug。误杀自愈有两条路：
 *     1) 被拦后点「我是真人，放我进去」→ 本次会话内放行（/ab-blocked.html）；
 *     2) 想放宽：调下面配置区的常量即可（BEHAVIOR_ENFORCE=false 关掉行为层；
 *        或把 BEHAVIOR_WINDOW_MS 调大、SCORE_THRESHOLD 调高）。
 *
 * 🧩 能拦谁 / 拦不住谁（静态站的物理上限，写清避免自欺）：
 *   拦得住：curl/wget 之外的「无头 Chrome、Puppeteer/Playwright/Selenium 默认配置、Selenium 伪装、
 *           stealth 部分伪装、渲染截图型采集、DOM 遍历型采集、伪造合成事件的脚本」。
 *   拦不住：① 纯 HTTP 抓取（curl/requests/Scrapy，**不执行 JS**，本脚本根本没机会运行）
 *            —— 这类只剩「蜜罐链接 + robots.txt」两道被动手段；
 *          ② 反检测做得干净、又主动模拟真人交互的定向爬虫（静态站无服务器，做不到 IP 级封锁）。
 *   要真正硬核：上 Cloudflare 侧（Bot Fight Mode / Turnstile 服务端校验）或自建后端。
 *
 * 定位：见 gate.js（本文件与 device-check.js 合并上线，每页只发一个请求）。
 * 说明：纯 ES5 语法 + 零外部依赖 + 无网络请求；不收集、不上传任何数据。
 * 自查：URL 加 ?ab=preview 可强制体验拦截流程（站长自测用，正常访问不受影响）。
 * 作者：毛毛· 2026-10-11 · v5
 */
(function () {
    "use strict";

    // 2026-12-24 v6.0：本地预览默认不跑检测（避免开发/演示误拦）；但 ?ab=preview 站长自查入口仍可用。
    var LOCAL = !!window.SITE_IS_LOCAL;
    var QUERY = location.search || "";
    var PREVIEW = /(^|[?&])ab=preview($|&)/.test(QUERY);
    var LOCAL_TEST = LOCAL && /(^|[?&])ab=test($|&)/.test(QUERY);

    /* ══════════════════ 0. 人工放行标记：被误拦的真人点「放我进去」后写入 ══════════════════ */
    var SS = window.sessionStorage || { getItem: function () { return null; }, setItem: function () {} };
    var LS = window.localStorage || { getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} };
    try {
        if (!PREVIEW && SS.getItem("mm_ab_bypass") === "1") return; // 有标记 → 直接放行，本次会话不再检测
        var 信任时间 = Number(LS.getItem("mm_ab_trust") || 0);
        if (!PREVIEW && 信任时间 && Date.now() - 信任时间 < 24 * 60 * 60 * 1000) return; // 误判真人：24 小时内免检
    } catch (e) {}

    /* ══════════════════ 0.5 预览模式（站长自查）：?ab=preview 直接体验拦截流程 ══════════════════ */
    if (PREVIEW) { 预览拦截(); return; }

    /* ══════════════════ 0.6 配置区（想调强弱就改这里，改完同步到 gate.js） ══════════════════ */
    var SCORE_THRESHOLD = 6;         // v6.0：弱信号不再单独/少量达阈值；只有多个独立可疑特征叠加才拦
    var BEHAVIOR_ENFORCE = false;    // v6.0：取消“无真实交互 1.5 秒就拦”——静置阅读的真人、键盘/读屏用户不应被误杀
    var BEHAVIOR_WINDOW_MS = 15000;  // 仅保留配置说明（行为层默认关闭）
    var BEHAVIOR_FALLBACK_MS = 2500;
    var SCORE_WAIT_MS = 1200;        // 评分达标后的观察延时，给真人一次交互/加载缓冲的机会
    var AI_CRAWLER_ALLOW = false;    // 是否放行 AI 训练爬虫（GPTBot/ClaudeBot 等）：false = 不放过
    var HONEYPOT_INJECT = true;      // 是否注入隐藏蜜罐链接（真人看不见，遍历链接的爬虫会踩）

    /* ══════════════════ 1. 拦截动作：记住来源页 → 跳独立验证页 ══════════════════ */
    function 预览拦截() {
        try { SS.setItem("mm_ab_reason", "preview"); SS.setItem("mm_ab_from", location.href); } catch (e) {}
        try { window.location.replace("/ab-blocked.html"); } catch (e) {}
    }
    function blockPage(原因) {
        // 本地 ?ab=test 只记录结果、不跳转，方便自动化验证；线上无此后门
        if (LOCAL_TEST) { try { SS.setItem("mm_ab_test_result", String(原因 || "blocked")); } catch (e) {} return; }
        // 记下拦截原因（只存本地、不显示、不上传，站长自查用）
        try { SS.setItem("mm_ab_reason", String(原因 || "unknown")); } catch (e) {}
        // 记住来源页：真人点「放我进去」后可原路返回（replace 不留历史，爬虫无法用「返回」绕开）
        try { SS.setItem("mm_ab_from", location.href); } catch (e) {}
        try { window.location.replace("/ab-blocked.html"); } catch (e) {}
    }

    // 本地预览默认跳过检测（?ab=preview 已在上方处理，?ab=test 强制跑检测并只记结果）
    if (LOCAL && !LOCAL_TEST) return;

    /* ══════════════════ 2. UA 白名单 ══════════════════ */
    var ua = navigator.userAgent || "";

    // ① 正经搜索引擎：**永远放行**（拦了等于自我除名，搜索里从此查不到本站）
    var 搜索引擎UA = /googlebot|google-inspectiontool|storebot-google|baiduspider|bingbot|bingpreview|yandexbot|duckduckbot|slurp|applebot|sogou web spider|360spider|haosouspider|shenmaspider/i;
    if (搜索引擎UA.test(ua)) return;

    // ② AI 训练/抓取爬虫：默认**不放过**（它们只为喂模型，对本站没有收录价值）
    //    想把 AI 收录放回来的话，把配置区的 AI_CRAWLER_ALLOW 改成 true 即可
    var AI爬虫UA = /gptbot|chatgpt-user|oai-searchbot|claudebot|claude-web|anthropic-ai|bytespider|ccbot|perplexitybot|amazonbot|meta-externalagent|petalbot/i;
    if (AI_CRAWLER_ALLOW && AI爬虫UA.test(ua)) return;

    /* ══════════════════ 3. 硬特征层：命中即拦，不看行为 ══════════════════ */
    var 硬拦原因 = "";

    // a) 自动化驾驶舱标志：Selenium / Playwright / Puppeteer / ChromeDriver 下必为 true
    if (navigator.webdriver === true) 硬拦原因 = "webdriver";

    // b) UA 暗号：无头 / 命令行 / 自动化框架字样（真机浏览器不会带）
    if (!硬拦原因 && /headless|phantomjs|selenium|webdriver|puppeteer|playwright|lighthouse|electron|jsdom|scrapy|python-requests|python-urllib|aiohttp|httpx|curl\/|wget|libwww|httpclient|okhttp|go-http-client|java\/|node-fetch|axios\/|node\.js/i.test(ua)) {
        硬拦原因 = "ua-signature";
    }

    // c) 自动化框架往 window 注入的招牌变量（真实浏览器里这些名字根本不存在）
    if (!硬拦原因) {
        var 招牌变量 = ["__nightmare", "_phantom", "callPhantom", "__phantomas", "callSelenium",
            "_selenium", "__selenium_unwrapped", "__webdriver_evaluate", "__driver_evaluate",
            "__webdriver_script_fn", "__fxdriver_evaluate", "__selenium_evaluate",
            "domAutomation", "domAutomationController", "__playwright", "__puppeteer_evaluation_script__",
            "_WEBDRIVER_ELEM_CACHE", "__lastWatirAlert", "__lastWatirConfirm", "__lastWatirPrompt"];
        try {
            for (var i = 0; i < 招牌变量.length; i++) {
                if (招牌变量[i] in window) { 硬拦原因 = "global:" + 招牌变量[i]; break; }
            }
            // ChromeDriver 会给元素挂 cdc_ / $cdc_ 前缀的私有变量（它的老毛病）
            if (!硬拦原因) {
                for (var k in window) {
                    if (/^\$?cdc_/.test(k)) { 硬拦原因 = "chromedriver-cdc"; break; }
                }
            }
        } catch (e) {}
    }

    // d) 原生函数被篡改：stealth 系框架会把 navigator.webdriver 改写成普通属性
    //    小心误伤：老浏览器（根本不支持 webdriver 属性）不该被判为篡改 ⇒ 先确认「这个属性确实存在」再判
    if (!硬拦原因) {
        try {
            var 原型描述 = Object.getOwnPropertyDescriptor(Navigator.prototype, "webdriver");
            var 原型上是原生getter = !!(原型描述 && typeof 原型描述.get === "function");
            var 属性存在 = ("webdriver" in navigator);
            // ① getter 存在、但不是原生代码（被套了一层假函数）
            if (原型上是原生getter && !/\[native code\]/.test(Function.prototype.toString.call(原型描述.get))) {
                硬拦原因 = "webdriver-getter-faked";
            }
            // ② 更常见的 stealth 手法：把 webdriver 变成「实例自有属性」（原生绝不会这样）
            if (!硬拦原因 && Object.getOwnPropertyDescriptor(navigator, "webdriver")) {
                硬拦原因 = "webdriver-instance-prop";
            }
            // ③ 浏览器明明支持 webdriver，却在原型上找不到原生 getter（被删/被换）
            if (!硬拦原因 && 属性存在 && !原型上是原生getter) 硬拦原因 = "webdriver-tampered";
        } catch (e) {}
    }

    // e) 蜜罐命中：URL 带 ?honeypot=1 = 顺着隐藏诱饵链接爬进来的
    var 蜜罐命中 = /(^|[?&])honeypot=1($|&)/.test(location.search || "");
    try {
        var hp = LS.getItem("mm_ab_hp");
        if (蜜罐命中) LS.setItem("mm_ab_hp", String(Date.now()));
        else if (hp && (!/^\d+$/.test(hp) || Date.now() - Number(hp) >= 24 * 60 * 60 * 1000)) { LS.removeItem("mm_ab_hp"); hp = null; }
        if (hp) 硬拦原因 = 硬拦原因 || "honeypot";
    } catch (e) {}

    // 硬特征命中 → 立即拦（不等行为、不给反悔机会）
    if (硬拦原因) { blockPage(硬拦原因); return; }

    /* ══════════════════ 4. 评分层：真浏览器必然有、无头环境常常没有 ══════════════════ */
    var 分 = 0, 扣分明细 = [];

    function 加分(值, 名称) { if (值) { 分 += 值; 扣分明细.push(名称 + "+" + 值); } }

    // a) 插件 / MIME 列表：桌面端真浏览器一定非空；无头 Chrome 恒为 0
    var 插件数 = (navigator.plugins && navigator.plugins.length) || 0;
    var MIME数 = (navigator.mimeTypes && navigator.mimeTypes.length) || 0;
    var 是桌面UA = /windows|macintosh|linux|x11|cros/i.test(ua) && !/android|iphone|ipad|mobile/i.test(ua);
    if (插件数 === 0 && MIME数 === 0) 加分(是桌面UA ? 1 : 0, "noPlugins"); // v6：很多手机浏览器/隐私浏览器插件为 0，降为弱辅证

    // b) 窗口尺寸为 0：无头渲染常见
    加分((window.outerWidth === 0 || window.innerWidth === 0) ? 2 : 0, "zeroWindow");

    // c) 语言列表缺失：真浏览器必有 navigator.languages
    加分((!navigator.languages || navigator.languages.length === 0) ? 1 : 0, "noLanguages");

    // d) CPU 核心数极少（无头容器默认 1~2 核）
    加分(((navigator.hardwareConcurrency || 8) <= 1) ? 1 : 0, "fewCores"); // v6：低端手机 2 核不算可疑

    // e) 仅桌面 Chromium 才要求 userAgentData / window.chrome；iOS 的 CriOS、Firefox、Safari 本来就没有
    var isIOS = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    var isDesktopChromium = 是桌面UA && /chrome\/|chromium|edg\//i.test(ua) && !isIOS;
    if (isDesktopChromium && !navigator.userAgentData) 加分(1, "noUAData");
    if (isDesktopChromium && !window.chrome) 加分(1, "noWindowChrome");
    // f) deviceMemory / connection 不是所有浏览器都有（Safari/Firefox 没有），v6 不再作为扣分项

    // h) 自称移动端，却一个触点都没有（UA 伪装 + 桌面内核的典型矛盾）
    加分((/android|iphone|ipad|mobile/i.test(ua) && navigator.maxTouchPoints === 0) ? 1 : 0, "touchMismatch");

    // i) WebGL：缺失或"软件渲染"（SwiftShader / llvmpipe 是无头 Chrome 的老底）
    var WebGL渲染器 = "";
    try {
        var 画布 = document.createElement("canvas");
        var gl = 画布.getContext("webgl") || 画布.getContext("experimental-webgl");
        if (!gl) { 加分(1, "noWebGL"); }
        else {
            var 调试扩展 = gl.getExtension("WEBGL_debug_renderer_info");
            WebGL渲染器 = String((调试扩展 && gl.getParameter(调试扩展.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || "");
            if (/swiftshader|llvmpipe|softpipe|software|mesa offscreen|virtualbox|vmware/i.test(WebGL渲染器)) 加分(1, "softwareGL:" + WebGL渲染器.slice(0, 40)); // 软件渲染也可能是虚拟机/隐私环境
        }
    } catch (e) { 加分(1, "webglError"); }

    // j) 桌面端浏览器却开成「满屏且坐标 0,0」（无头默认视口的常见样子）
    try {
        if (是桌面UA && window.screenX === 0 && window.screenY === 0 &&
            window.outerWidth === window.screen.width && window.outerHeight === window.screen.height) {
            加分(1, "headlessViewport");
        }
    } catch (e) {}

    /* ══════════════════ 5. 蜜罐诱饵：注入真人看不见的链接（爬虫会顺着抓） ══════════════════ */
    // 原理：真人在页面上看不见、也点不到这个链接；而「遍历页面所有 <a> 去抓取」的爬虫会踩进来，
    //      带着 ?honeypot=1 访问 → 下一次加载就被上面第 3.e 条逮住（跨页生效）。
    // 注意：搜索引擎白名单在第 2 节就 return 了，所以 Googlebot 之类根本执行不到这里（不会被钓）。
    function 注入蜜罐() {
        try {
            if (!document.body) return;
            var 诱饵 = [
                { href: "/sitemap.xml?honeypot=1", 文字: "sitemap" },
                { href: "/admin?honeypot=1", 文字: "后台入口" }
            ];
            for (var i = 0; i < 诱饵.length; i++) {
                var a = document.createElement("a");
                a.href = 诱饵[i].href;
                a.textContent = 诱饵[i].文字;
                a.setAttribute("rel", "nofollow noindex");
                a.setAttribute("aria-hidden", "true");
                a.tabIndex = -1;
                // 藏在屏幕外（不用 display:none —— 那太像"明显的蜜罐"，正经采集器会跳过）
                a.style.cssText = "position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
                document.body.appendChild(a);
            }
        } catch (e) { /* 静默：注入失败不影响页面 */ }
    }
    if (HONEYPOT_INJECT) {
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", 注入蜜罐, { once: true });
        else 注入蜜罐();
    }

    /* ══════════════════ 6. 行为层：真人交互监听 ══════════════════ */
    var 有真人交互 = false;
    function 记录交互(e) {
        // v6：合成事件不算真人交互，但也不再因一次合成事件直接判死（辅助工具/扩展会触发）
        try { if (e && e.isTrusted === false) return; } catch (err) {}
        有真人交互 = true;
        // 自愈：真人出现 + 历史蜜罐标记并存 → 清掉标记，别让真人在自己站里背锅
        try { if (LS.getItem("mm_ab_hp")) LS.removeItem("mm_ab_hp"); } catch (err) {}
    }
    // 事件类型越多越好：真人不点也会动/滑/滚 —— 这正是行为层要抓的「人味」
    var 事件列表 = ["mousemove", "pointermove", "touchmove", "touchstart", "pointerdown", "mousedown", "keydown", "wheel", "scroll"];
    for (var j = 0; j < 事件列表.length; j++) {
        document.addEventListener(事件列表[j], 记录交互, { passive: true, capture: true });
    }
    window.addEventListener("scroll", 记录交互, { passive: true, capture: true });

    /* ══════════════════ 7. 判定 ══════════════════ */
    // 7.1 评分达标 → 观察 SCORE_WAIT_MS 后仍无真人交互则拦
    if (分 >= SCORE_THRESHOLD) {
        setTimeout(function () {
            if (有真人交互) return;
            var 随机延时 = 100 + Math.floor(Math.random() * 200); // 随机化，避免被脚本按固定节奏绕过
            setTimeout(function () { if (!有真人交互) blockPage("score:" + 分 + "[" + 扣分明细.join(",") + "]"); }, 随机延时);
        }, SCORE_WAIT_MS);
    }

    // 7.2 行为层：**页面加载完成并且可见之后**，观察 BEHAVIOR_WINDOW_MS 内有没有真实交互 → 没有就拦
    //     为什么把起点放在「加载完成」而不是「脚本执行」：脚本在 <head> 里就跑，那时页面还没渲染出来，
    //     真人根本来不及动手 —— 起点太早会把所有人都误杀（v5 初版实测到的坑）。
    //     为什么隐藏时停表：后台标签页一直跑定时器会白耗电（手机端尤其明显）。
    if (false && BEHAVIOR_ENFORCE) { // v6.0：行为层不再作为拦截依据（保留代码供以后调参参考）
        var 已用毫秒 = 0, 步进 = 250, 计时器 = null, 加载完成 = false;
        function 到点判定() {
            try {
                已用毫秒 += 步进;
                if (有真人交互) { 停表(); return; }
                if (已用毫秒 >= BEHAVIOR_WINDOW_MS) { 停表(); blockPage("no-interaction"); }
            } catch (e) { /* 静默 */ }
        }
        function 启动计时() {
            try {
                if (计时器) return;
                if (!加载完成 || document.visibilityState === "hidden") return; // 两个条件都满足才开始计时
                计时器 = setInterval(到点判定, 步进);
            } catch (e) {}
        }
        function 停表() { if (计时器) { clearInterval(计时器); 计时器 = null; } }
        function 标记加载完成() { 加载完成 = true; 启动计时(); }
        try {
            if (document.readyState === "complete") 加载完成 = true;
            else {
                window.addEventListener("load", 标记加载完成, { once: true });
                // 兜底：外部资源挂住导致 load 迟迟不来（本站外部请求不少）⇒ 最迟 BEHAVIOR_FALLBACK_MS 后照常计时
                setTimeout(标记加载完成, BEHAVIOR_FALLBACK_MS);
            }
            document.addEventListener("visibilitychange", function () {
                try { if (document.visibilityState === "hidden") 停表(); else 启动计时(); } catch (e) {}
            }, { passive: true });
            启动计时();
        } catch (e) {}
    }
})();

/* ==== 2026-09-14 新增：清理 body 开头的孤立「>」文本节点（保留自 v4，勿删） ====
   现象：毛毛反馈「每个页面都有一个 >，点也点不动」。实测（Chrome DevTools Protocol 读 DOM）确认
        document.body.firstChild 是一个内容为 ">\n\n" 的文本节点，出现在 body 标签之后、第一个注释之前；
        但该字符在 HTML 源码、CSS（content 全为空）、以及本页所有脚本里都搜不到，源头未能定位。
   处理：这里做一次防御性清理 —— 只有当 body 的第一个子节点是「纯 > 与空白」的文本节点时才移除它，
        不影响任何真实内容；多个连续的同类节点也一并清掉。
   安全性：条件极其严格（nodeType 必须是文本、内容必须只含 > 和空白），命中即删、不命中不动。 */
(function () {
    function cleanStrayGt() {
        try {
            var body = document.body;
            if (!body) return;
            var n = body.firstChild;
            while (n && n.nodeType === 3 && /^[\s>]+$/.test(n.nodeValue) && n.nodeValue.indexOf('>') >= 0) {
                var next = n.nextSibling;
                body.removeChild(n);
                n = next;
            }
        } catch (e) { /* 静默：清理失败不影响页面 */ }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', cleanStrayGt, { once: true });
    } else {
        cleanStrayGt();
    }
})();
