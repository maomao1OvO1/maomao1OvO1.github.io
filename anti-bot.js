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
 *
 * 【新手补充：v6.0 现行行为速查（上面的 v4/v5 说明是历史，别按旧版本理解现行阈值）】
 *   - 文件用途：在页面渲染早期做客户端反自动化检测。由 anti-bot.js 与 device-check.js 合并成 gate.js 后被页面加载；
 *     改这里只改源文件，不要直接编辑生成物 gate.js，也不要改任何分数/阈值/开关来“顺手修”。
 *   - 依赖：navigator（UA、webdriver、插件、语言、CPU 核数、触点等）、window/screen、document/canvas WebGL、
 *     localStorage/sessionStorage，以及 site-config.js 给的 window.SITE_IS_LOCAL；不查本站后端、不上传、无网络请求。
 *   - 现在实际流程：可选预览/本地测试分流 → 人工放行标记检查 → 本地默认退出 → 官方搜索 UA 白名单 →
 *     硬特征（自动化标志、UA 暗号、注入全局、原生 getter 篡改、蜜罐标记）命中即拦截 → 未命中就累计弱特征分数，
 *     达到 SCORE_THRESHOLD 后在等待窗内看有没有真人交互，无交互才拦截 → 注入隐藏蜜罐并注册交互监听；
 *     原 v5 的“一定时间内无交互就直接拦”行为层在 v6 已停用（代码仍在但条件恒假）。
 *   - 重要概念：UA 是浏览器自报的 User-Agent 字符串，可被脚本任意伪造，所以 UA 白/黑名单只是启发式；
 *     硬特征与评分都只是提高自动化的成本，不能当真正的访问控制/身份认证。用户清本地存储或禁 JS 就可能绕过，
 *     纯 HTTP 采集器不执行 JS，本文件根本管不到它们。需要强校验请用服务端方案。
 *   - 存储都只存在访客浏览器本地：sessionStorage 标记仅当前标签页会话有效；localStorage 的信任标记有 24 小时有效期。
 *     这些是“误拦后的人工放行体验”，不是后台授权，不要用来保护后台接口。
 *   - 修改注意：任何阈值、判断顺序、观察时机、UA 正则和放行条件都属高风险雷区；本次仅补注释，行为原样保留。
 *     改源文件后须重新生成 gate.js 并核对引用页 `?v=`、sw.js 版本，先回归搜索白名单/本地预览/人工放行/自查入口。
 */
(function () {
    // 立即执行函数（IIFE）把私有状态关在函数作用域里，避免污染页面全局；变量名有中文是为了让维护者直接读懂。
    "use strict";

    // 2026-12-24 v6.0：本地预览默认不跑检测（避免开发/演示误拦）；但 ?ab=preview 站长自查入口仍可用。
    var LOCAL = !!window.SITE_IS_LOCAL;
    var QUERY = location.search || "";
    // 精确匹配独立查询参数 ab=preview / ab=test：前后必须是 ?、& 或字符串边界，避免 xab=preview、ab=preview2 误触发。
    // ab=preview 是跨本地/线上都可用的站长自查入口；ab=test 仅本地有效，线上即使带参也不进入测试模式。
    var PREVIEW = /(^|[?&])ab=preview($|&)/.test(QUERY);
    var LOCAL_TEST = LOCAL && /(^|[?&])ab=test($|&)/.test(QUERY);

    /* ══════════════════ 0. 人工放行标记：被误拦的真人点「放我进去」后写入 ══════════════════ */
    // 个别环境禁用存储/隐私模式会抛错，因此给“读不到、写入无效”的内存替代对象，避免检测逻辑直接崩溃。
    // 另注意：这里只做本地标记检查，访客能自行伪造，不能把它当权限或安全凭证；它的目的只是被误拦后的自愈体验。
    var SS = window.sessionStorage || { getItem: function () { return null; }, setItem: function () {} };
    var LS = window.localStorage || { getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} };
    try {
        // 会话内人工放行：验证页点“我是真人/放我进去”后写入 mm_ab_bypass=1，本标签页会话内后续加载直接 return。
        // 预览强制忽略这些放行（!PREVIEW），这样站长带 ?ab=preview 每次都能看到验证流程。
        if (!PREVIEW && SS.getItem("mm_ab_bypass") === "1") return; // 有标记 → 直接放行，本次会话不再检测
        // 24 小时信任：mm_ab_trust 是毫秒时间戳；无效值/未设置按 0，仅当现在距该时间少于一天才免检，过期自动失效。
        // 数字 24*60*60*1000 是一天的毫秒数，不写魔法数 86400000 是为了让人一眼看出单位与来历。
        var 信任时间 = Number(LS.getItem("mm_ab_trust") || 0);
        if (!PREVIEW && 信任时间 && Date.now() - 信任时间 < 24 * 60 * 60 * 1000) return; // 误判真人：24 小时内免检
    } catch (e) {}
    // 存储读取异常（例如 Safari 隐私模式）被故意吞掉：当作没有放行标记继续检测，绝不把异常本身当作放行。

    /* ══════════════════ 0.5 预览模式（站长自查）：?ab=preview 直接体验拦截流程 ══════════════════ */
    // PREVIEW 优先于所有放行标记和本地短路：一进来就跳验证页，不执行后面的评分、蜜罐注入或监听。
    if (PREVIEW) { 预览拦截(); return; }

    /* ══════════════════ 0.6 配置区（想调强弱就改这里，改完同步到 gate.js） ══════════════════ */
    // 这些数字是 v6 的防误杀策略参数，只有多个独立弱特征叠加才可能达到阈值；当前任务只解释，不调整。
    // BEHAVIOR_ENFORCE 与下方 if 里的字面量 false 是两层关闭；未来若要让行为层生效，两处都要经评审确认，
    // 不能只改这里一个布尔值就以为恢复了旧行为。改任何参数都要重新生成 gate.js、更新静态资源版本并回归测试。
    var SCORE_THRESHOLD = 6;         // v6.0：弱信号不再单独/少量达阈值；只有多个独立可疑特征叠加才拦
    var BEHAVIOR_ENFORCE = false;    // v6.0：取消“无真实交互 1.5 秒就拦”——静置阅读的真人、键盘/读屏用户不应被误杀
    var BEHAVIOR_WINDOW_MS = 15000;  // 仅保留配置说明（行为层默认关闭）
    var BEHAVIOR_FALLBACK_MS = 2500;
    var SCORE_WAIT_MS = 1200;        // 评分达标后的观察延时，给真人一次交互/加载缓冲的机会
    var AI_CRAWLER_ALLOW = false;    // 是否放行 AI 训练爬虫（GPTBot/ClaudeBot 等）：false = 不放过
    var HONEYPOT_INJECT = true;      // 是否注入隐藏蜜罐链接（真人看不见，遍历链接的爬虫会踩）

    /* ══════════════════ 1. 拦截动作：记住来源页 → 跳独立验证页 ══════════════════ */
    // 预览用跳转：参数、返回值均无。副作用：尽力把原因 "preview" 与当前完整地址写进 sessionStorage，
    // 然后用 location.replace 去验证页（替换当前历史记录，避免用户按返回又回到正在展示的页面）；存储/跳转异常静默。
    function 预览拦截() {
        try { SS.setItem("mm_ab_reason", "preview"); SS.setItem("mm_ab_from", location.href); } catch (e) {}
        try { window.location.replace("/ab-blocked.html"); } catch (e) {}
    }
    // 通用拦截：参数 原因 是内部判定标签字符串（如 "webdriver" 或 "score:6[...]"）。
    // 返回值：无；在本地测试模式下只写结果不跳转，方便自动化读结果；正常情况写原因和来源后整页 replace 到验证页。
    // 写入都只在当前浏览器本地，不上传任何诊断数据。window.location.replace 会离开当前页；若跳转被环境阻止，本次检测到此结束。
    function blockPage(原因) {
        // 本地 ?ab=test 只记录结果、不跳转，方便自动化验证；线上无此后门
        // LOCAL_TEST 同时要求 SITE_IS_LOCAL 与 ?ab=test，线上单靠 URL 参数不会命中；这里只把原因写入会话存储，
        // 不做 alert/DOM 改动，也不清理来源标记，供测试读取结果；随后 return 让调用方结束后续流程。
        if (LOCAL_TEST) { try { SS.setItem("mm_ab_test_result", String(原因 || "blocked")); } catch (e) {} return; }
        // 记下拦截原因（只存本地、不显示、不上传，站长自查用）
        try { SS.setItem("mm_ab_reason", String(原因 || "unknown")); } catch (e) {}
        // 记住来源页：真人点「放我进去」后可原路返回（replace 不留历史，爬虫无法用「返回」绕开）
        try { SS.setItem("mm_ab_from", location.href); } catch (e) {}
        try { window.location.replace("/ab-blocked.html"); } catch (e) {}
    }

    // 本地预览默认跳过检测（?ab=preview 已在上方处理，?ab=test 强制跑检测并只记结果）
    // 普通本地访问（无 test 参数）到此退出；不是把检测结果当通过，而是开发/演示时不跑。线上 SITE_IS_LOCAL 为假时继续。
    if (LOCAL && !LOCAL_TEST) return;

    /* ══════════════════ 2. UA 白名单 ══════════════════ */
    // 取不到 UA 时用空串，让后面的 test 得到 false，不会因 undefined.test 抛错。
    var ua = navigator.userAgent || "";

    // ① 正经搜索引擎：**永远放行**（拦了等于自我除名，搜索里从此查不到本站）
    // 正则末尾 i = ignoreCase，不区分大小写；中间 | 表示任一别名匹配即算白名单。
    // 这是“看 UA 字符串决定是否跳过检测”，伪装成 Googlebot 的脚本也能享受放行；它服务于 SEO 可用性，不是鉴权。
    // 白名单命中直接 return，连下面的蜜罐链接注入、弱特征评分都不做，避免误伤正常搜索引擎抓取。
    var 搜索引擎UA = /googlebot|google-inspectiontool|storebot-google|baiduspider|bingbot|bingpreview|yandexbot|duckduckbot|slurp|applebot|sogou web spider|360spider|haosouspider|shenmaspider/i;
    if (搜索引擎UA.test(ua)) return;

    // ② AI 训练/抓取爬虫：默认**不放过**（它们只为喂模型，对本站没有收录价值）
    //    想把 AI 收录放回来的话，把配置区的 AI_CRAWLER_ALLOW 改成 true 即可
    // 实际精确行为：这里只决定“是否像搜索白名单一样直接返回”。默认配置为 false 时不会仅因命中这份 UA 列表就硬拦，
    // 它们仍要经过下面同一套检测；不要误读成一行 UA 命中就立刻拦截。是否满足拦截条件由硬特征/评分共同决定。
    // 这份表也包含部分通用 AI 搜索/抓取别名，具体取舍属站长策略；本次不增删正则、不改默认开关。
    var AI爬虫UA = /gptbot|chatgpt-user|oai-searchbot|claudebot|claude-web|anthropic-ai|bytespider|ccbot|perplexitybot|amazonbot|meta-externalagent|petalbot/i;
    if (AI_CRAWLER_ALLOW && AI爬虫UA.test(ua)) return;

    /* ══════════════════ 3. 硬特征层：命中即拦，不看行为 ══════════════════ */
    // 这个字符串既充当“是否命中”的布尔标记，也保存具体原因；空串 = 暂无硬特征；多个特征按后面的先后顺序取首个。
    var 硬拦原因 = "";

    // a) 自动化驾驶舱标志：Selenium / Playwright / Puppeteer / ChromeDriver 下必为 true
    // navigator.webdriver 是浏览器标准化暴露的自动控制提示，规范值应为布尔；这里只认严格等于 true，避免把奇怪真值都误杀。
    if (navigator.webdriver === true) 硬拦原因 = "webdriver";

    // b) UA 暗号：无头 / 命令行 / 自动化框架字样（真机浏览器不会带）
    // 一组大小写不敏感的别名：headless（无界面）、phantomjs/selenium/webdriver 等自动化框架、lighthouse/electron、
    // jsdom（模拟 DOM）、各类命令行 HTTP 客户端/爬虫库以及常见脚本运行时。curl\/ 等反斜杠只是正则转义分隔符。
    // 只在尚无更早硬拦原因时写入；UA 可以伪造，所以这是提高门槛不是绝对识别，也可能误伤以这些词自称的少见浏览器。
    if (!硬拦原因 && /headless|phantomjs|selenium|webdriver|puppeteer|playwright|lighthouse|electron|jsdom|scrapy|python-requests|python-urllib|aiohttp|httpx|curl\/|wget|libwww|httpclient|okhttp|go-http-client|java\/|node-fetch|axios\/|node\.js/i.test(ua)) {
        硬拦原因 = "ua-signature";
    }

    // c) 自动化框架往 window 注入的招牌变量（真实浏览器里这些名字根本不存在）
    // 列表覆盖 Nightmare、PhantomJS、Selenium/WebDriver、Playwright、Puppeteer、Watir 等历史控制标记；
    // 只有“全局对象上确实存在该属性”才算命中。用 in 会连同原型链一起查。页面扩展可能造成误报，所以只作为多信号的一环。
    if (!硬拦原因) {
        var 招牌变量 = ["__nightmare", "_phantom", "callPhantom", "__phantomas", "callSelenium",
            "_selenium", "__selenium_unwrapped", "__webdriver_evaluate", "__driver_evaluate",
            "__webdriver_script_fn", "__fxdriver_evaluate", "__selenium_evaluate",
            "domAutomation", "domAutomationController", "__playwright", "__puppeteer_evaluation_script__",
            "_WEBDRIVER_ELEM_CACHE", "__lastWatirAlert", "__lastWatirConfirm", "__lastWatirPrompt"];
        try {
            // 逐项查找第一个存在的招牌属性；找到就拼成 "global:变量名" 方便站长自查，并 break 不再继续循环。
            for (var i = 0; i < 招牌变量.length; i++) {
                if (招牌变量[i] in window) { 硬拦原因 = "global:" + 招牌变量[i]; break; }
            }
            // ChromeDriver 会给元素挂 cdc_ / $cdc_ 前缀的私有变量（它的老毛病）
            // 正则 ^\$?cdc_：^\$? 允许零个或一个开头的美元符号，cdc_ 是 ChromeDriver 的注入特征前缀；只测属性名开头。
            // for...in 枚举 window 可枚举属性；在浏览器扩展/代理环境里可能出现同名键，因此仍需评分与其他信号配合降低误杀。
            if (!硬拦原因) {
                for (var k in window) {
                    if (/^\$?cdc_/.test(k)) { 硬拦原因 = "chromedriver-cdc"; break; }
                }
            }
        } catch (e) {}
        // 某些浏览器扩展会把 window 做成抛错代理；异常吞掉，按未命中全局特征处理，不因此崩溃或放行其他硬检查。
    }

    // d) 原生函数被篡改：stealth 系框架会把 navigator.webdriver 改写成普通属性
    //    小心误伤：老浏览器（根本不支持 webdriver 属性）不该被判为篡改 ⇒ 先确认「这个属性确实存在」再判
    // stealth 指刻意隐藏自动化痕迹的补丁。Object.getOwnPropertyDescriptor 只读取属性描述符，不调用可能被改写的 getter。
    // 三种证据都针对“属性存在/描述符位置不合原生预期”，因此原生不支持该属性的老浏览器可安全跳过。
    if (!硬拦原因) {
        try {
            var 原型描述 = Object.getOwnPropertyDescriptor(Navigator.prototype, "webdriver");
            var 原型上是原生getter = !!(原型描述 && typeof 原型描述.get === "function");
            var 属性存在 = ("webdriver" in navigator);
            // ① getter 存在、但不是原生代码（被套了一层假函数）
            // Function.prototype.toString 读取 getter 的源码文本；浏览器内置 getter 通常包含 "[native code]"。
            // 若描述符在原型且 get 存在但缺少原生标记，说明可能被脚本套壳替换。由于能改写 toString 的高级手段仍可绕过，
            // 也因不同引擎文本差异可能误伤，此判断只是启发式硬特征的一部分；不要把它当权威身份校验。
            if (原型上是原生getter && !/\[native code\]/.test(Function.prototype.toString.call(原型描述.get))) {
                硬拦原因 = "webdriver-getter-faked";
            }
            // ② 更常见的 stealth 手法：把 webdriver 变成「实例自有属性」（原生绝不会这样）
            // 第二个参数省略时 getOwnPropertyDescriptor 只看对象自身属性：实例上竟有 webdriver 描述符，意味着可能被 defineProperty 覆盖。
            if (!硬拦原因 && Object.getOwnPropertyDescriptor(navigator, "webdriver")) {
                硬拦原因 = "webdriver-instance-prop";
            }
            // ③ 浏览器明明支持 webdriver，却在原型上找不到原生 getter（被删/被换）
            // 属性 in 得到存在，但原型描述不是带 get 的原生形态（比如被删后靠别的途径暴露、或改成数据属性），视作篡改。
            if (!硬拦原因 && 属性存在 && !原型上是原生getter) 硬拦原因 = "webdriver-tampered";
        } catch (e) {}
        // 取描述符/读源码时若因环境限制抛错，直接跳过本组检查，不误判为命中；仍继续后面未执行的硬检查。
    }

    // e) 蜜罐命中：URL 带 ?honeypot=1 = 顺着隐藏诱饵链接爬进来的
    // 与预览参数同样的独立参数正则：honeypot=1 必须作为完整查询参数出现，honeypot=10、xhoneypot=1 不会误命中。
    // mm_ab_hp 是本地“踩过蜜罐”的时间戳，只存浏览器 storage，用来跨页识别跟随隐藏链接的遍历爬虫。
    var 蜜罐命中 = /(^|[?&])honeypot=1($|&)/.test(location.search || "");
    try {
        // 先读旧标记 hp；命中带参链接时记录当前毫秒时间戳，但不把 hp 内存变量改成新值，所以首次带参加载只写标记，
        // 真正由下面 hp 真值触发硬拦通常发生在后续加载（跨页生效）；原注释和流程都没改，新手别误以为这里会立即跳转。
        // 未带参数时清理“不是纯数字”的损坏值，或已经超过一天（24*60*60*1000 毫秒）的旧标记，避免永久误拦。
        var hp = LS.getItem("mm_ab_hp");
        if (蜜罐命中) LS.setItem("mm_ab_hp", String(Date.now()));
        else if (hp && (!/^\d+$/.test(hp) || Date.now() - Number(hp) >= 24 * 60 * 60 * 1000)) { LS.removeItem("mm_ab_hp"); hp = null; }
        // hp 非空（之前踩过且未过期）就标为蜜罐；|| 保证已经存在的更早硬拦原因不被覆盖，便于定位第一原因。
        // 写入/读取 storage 抛错时整块 catch 静默，缺存储能力不会阻断页面。
        if (hp) 硬拦原因 = 硬拦原因 || "honeypot";
    } catch (e) {}

    // 硬特征命中 → 立即拦（不等行为、不给反悔机会）
    // 拦截后立刻 return：不会注册交互自愈监听、不会注入蜜罐，也不会安排评分定时器；blockPage 在本地 test 模式只记结果。
    if (硬拦原因) { blockPage(硬拦原因); return; }

    /* ══════════════════ 4. 评分层：真浏览器必然有、无头环境常常没有 ══════════════════ */
    // 评分思路：单个弱特征可能是手机/隐私浏览器/虚拟机的正常差异，所以每项只加小分，累计到 SCORE_THRESHOLD 才进入观察。
    // 扣分明细实际是“加分明细/证据清单”，只用于阻止原因字符串方便自查；不是从分里扣，也没有上传诊断。
    var 分 = 0, 扣分明细 = [];

    // 给证据清单记分。参数 值：整数分值（调用方用条件表达式传 0 或正分）；名称：证据标签（可能带渲染器详情）。
    // 返回值：无。副作用：仅当 值 为真时把分数累加到外层 分，并 push 一条“名称+分值”到 扣分明细（闭包私有状态）。
    // 传入 0 表示不添证据；名称里的 WebGL 渲染器文本会先截断，避免原因字符串过长。
    function 加分(值, 名称) { if (值) { 分 += 值; 扣分明细.push(名称 + "+" + 值); } }

    // a) 插件 / MIME 列表：桌面端真浏览器一定非空；无头 Chrome 恒为 0
    // navigator.plugins / mimeTypes 是旧式集合，只取 length，并用 || 0 兼容没有该字段的环境。
    // MIME（Multipurpose Internet Mail Extensions）类型这里指浏览器登记的内容类型数量，两者都 0 才加证据。
    // 是桌面UA：先有 Windows/Mac/Linux/X11/ChromeOS 桌面系统特征，且不能同时出现 Android/iPhone/iPad/mobile 移动特征；
    // 移动 UA 常含 Linux/Android 两段，所以必须排除移动，否则会把手机误算桌面。桌面才 +1，移动/隐私场景一律 0 分。
    // v6 降权原因：手机浏览器、隐私浏览器可能本来就不暴露插件，不能像早期版本一样当作强证据。
    var 插件数 = (navigator.plugins && navigator.plugins.length) || 0;
    var MIME数 = (navigator.mimeTypes && navigator.mimeTypes.length) || 0;
    var 是桌面UA = /windows|macintosh|linux|x11|cros/i.test(ua) && !/android|iphone|ipad|mobile/i.test(ua);
    if (插件数 === 0 && MIME数 === 0) 加分(是桌面UA ? 1 : 0, "noPlugins"); // v6：很多手机浏览器/隐私浏览器插件为 0，降为弱辅证

    // b) 窗口尺寸为 0：无头渲染常见
    // outerWidth 是整个浏览器窗口外宽，innerWidth 是页面可视区域宽；任一为 0 加 2 分（单次最大的弱证据）。
    // 不直接判死是因为页面还没布局完成、特殊 WebView/隐私环境也可能暂时报告 0；需要和其他独立证据叠加。
    加分((window.outerWidth === 0 || window.innerWidth === 0) ? 2 : 0, "zeroWindow");

    // c) 语言列表缺失：真浏览器必有 navigator.languages
    // languages 是用户偏好语言数组（如 ["zh-CN","zh"]）；没有该属性或长度为 0 才加 1 分，非中英文同样不算可疑。
    加分((!navigator.languages || navigator.languages.length === 0) ? 1 : 0, "noLanguages");

    // d) CPU 核心数极少（无头容器默认 1~2 核）
    // hardwareConcurrency 是浏览器报告的可用逻辑核心数；未提供/为 0 时用 || 8 兜底成“正常”，只有值 <=1 时加 1 分。
    // v6 把“很少”收窄到仅 1 核：低端手机 2 核是真实存在的，不再因 2 核就加分；该字段也可被自动化伪造，只是弱证据。
    加分(((navigator.hardwareConcurrency || 8) <= 1) ? 1 : 0, "fewCores"); // v6：低端手机 2 核不算可疑

    // e) 仅桌面 Chromium 才要求 userAgentData / window.chrome；iOS 的 CriOS、Firefox、Safari 本来就没有
    // isIOS 的第二个分支处理 iPadOS 桌面模式：UA 写成 Macintosh，但触点数 >1；普通 Mac 没有多触点。
    // isDesktopChromium 要求桌面 UA + UA 里出现 chrome/、chromium 或 edg/，再排除 iOS 假桌面；
    // 这样不会把 Firefox/Safari、手机浏览器或 iOS 上的 Chrome 缺少 Chromium 专属对象当成异常。
    // userAgentData 是 Chromium 的 Client Hints（客户端提示）入口；window.chrome 是 Chromium 页面常见对象。
    // 这两项各只 +1，且只在桌面 Chromium 条件成立时判定；个别衍生浏览器/隐私补丁可能缺失，所以仍只当弱信号。
    var isIOS = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    var isDesktopChromium = 是桌面UA && /chrome\/|chromium|edg\//i.test(ua) && !isIOS;
    if (isDesktopChromium && !navigator.userAgentData) 加分(1, "noUAData");
    if (isDesktopChromium && !window.chrome) 加分(1, "noWindowChrome");
    // f) deviceMemory / connection 不是所有浏览器都有（Safari/Firefox 没有），v6 不再作为扣分项
    // 这里只是历史说明，没有对应加分代码；设备内存/网络类型可用性和隐私策略差异太大，v6 不再据此判可疑。

    // h) 自称移动端，却一个触点都没有（UA 伪装 + 桌面内核的典型矛盾）
    // UA 含 android/iphone/ipad/mobile 就视作自称移动端；maxTouchPoints 是最大同时触点数。
    // 严格等于 0 才 +1；缺失(undefined)不触发。真实手机一般 >0，桌面伪装手机 UA 常为 0，但某些特殊设备也可能误报，故不单独判死。
    加分((/android|iphone|ipad|mobile/i.test(ua) && navigator.maxTouchPoints === 0) ? 1 : 0, "touchMismatch");

    // i) WebGL：缺失或"软件渲染"（SwiftShader / llvmpipe 是无头 Chrome 的老底）
    // WebGL（网页图形接口）在这里用于读取显卡/渲染器字符串，不向页面画任何东西；离屏 canvas 不插入 DOM，视觉上无变化。
    // 没有 webgl 再试带厂商前缀的 experimental-webgl；两种上下文都拿不到就记 +1（部分隐私/无图形环境也如此，只是弱证据）。
    // 有上下文时优先通过 WEBGL_debug_renderer_info 扩展取 UNMASKED_RENDERER_WEBGL（真实渲染器名），取不到退回标准 RENDERER。
    var WebGL渲染器 = "";
    try {
        var 画布 = document.createElement("canvas");
        var gl = 画布.getContext("webgl") || 画布.getContext("experimental-webgl");
        if (!gl) { 加分(1, "noWebGL"); }
        else {
            var 调试扩展 = gl.getExtension("WEBGL_debug_renderer_info");
            WebGL渲染器 = String((调试扩展 && gl.getParameter(调试扩展.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || "");
            // 正则大小写不敏感：SwiftShader/llvmpipe 等是软件渲染，VirtualBox/VMware 是虚拟机显卡；隐私浏览器或远程桌面也可能命中。
            // slice(0,40) 只留前 40 个字符做证据标签，避免原因过长/夹带异常信息；故只 +1 而不是直接硬拦。
            if (/swiftshader|llvmpipe|softpipe|software|mesa offscreen|virtualbox|vmware/i.test(WebGL渲染器)) 加分(1, "softwareGL:" + WebGL渲染器.slice(0, 40)); // 软件渲染也可能是虚拟机/隐私环境
        }
    } catch (e) { 加分(1, "webglError"); }
    // 浏览器禁用 WebGL、canvas 被扩展拦截或读取参数抛错时，记一条弱证据；不向控制台泄漏异常，也不中断后续评分。

    // j) 桌面端浏览器却开成「满屏且坐标 0,0」（无头默认视口的常见样子）
    // screenX/screenY 是浏览器窗口相对屏幕的左上坐标；outerWidth/Height 等于 screen.width/height 表示铺满整屏。
    // 无头默认窗口常正好是 (0,0)+全屏大小；但真实用户最大化也会如此，所以只 +1，桌面 UA 才计，异常静默不达阈值。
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
    // 参数、返回值：无。副作用：在 document.body 末尾追加两个屏幕外链接；缺 body 或 DOM 报错时静默不注入，页面照常工作。
    // 这两个 href 是专门带 honeypot=1 的诱饵地址（不是正常导航入口），真人不该点/也点不到；爬虫顺着链接访问会被记录。
    function 注入蜜罐() {
        try {
            if (!document.body) return;
            var 诱饵 = [
                { href: "/sitemap.xml?honeypot=1", 文字: "sitemap" },
                { href: "/admin?honeypot=1", 文字: "后台入口" }
            ];
            for (var i = 0; i < 诱饵.length; i++) {
                var a = document.createElement("a");
                // 用 textContent 而非 innerHTML 设置诱饵文字，空链接目标只来自本地固定表，不接收任何外部输入。
                a.href = 诱饵[i].href;
                a.textContent = 诱饵[i].文字;
                // rel="nofollow noindex" 让搜索引擎不要跟踪/索引；aria-hidden 对读屏隐藏；tabIndex=-1 排除在 Tab 键盘顺序外。
                // 目的都是让真人/辅助技术不会误触诱饵，且不影响正常内容的可访问性；隐藏手段仍有被高级爬虫识破的可能。
                a.setAttribute("rel", "nofollow noindex");
                a.setAttribute("aria-hidden", "true");
                a.tabIndex = -1;
                // 藏在屏幕外（不用 display:none —— 那太像"明显的蜜罐"，正经采集器会跳过）
                // 绝对定位移到左上 -9999px、尺寸缩成 1px、完全透明、关闭指针事件，视觉与点击命中都不可见；不改页面布局尺寸。
                a.style.cssText = "position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
                document.body.appendChild(a);
            }
        } catch (e) { /* 静默：注入失败不影响页面 */ }
    }
    // 仅当 HONEYPOT_INJECT 为 true 时注入；DOM 还在解析就等 DOMContentLoaded（once:true 只跑一次，回调是 注入蜜罐），
    // 否则立即注入。被硬拦/白名单拦截提前 return 的访问不会走到这段注册。
    if (HONEYPOT_INJECT) {
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", 注入蜜罐, { once: true });
        else 注入蜜罐();
    }

    /* ══════════════════ 6. 行为层：真人交互监听 ══════════════════ */
    // 有真人交互 是本次页面生命周期的布尔标记：事件监听器置 true，评分等待定时器据此取消拦截；
    // 它不会上传，也不写存储。行为层 v6 默认停用，但评分观察窗仍读取它，所以这组监听现在依然有实际作用。
    var 有真人交互 = false;
    // 交互事件回调。参数 e：浏览器事件对象（可能是合成事件）；无返回值。
    // 若 e.isTrusted === false（脚本 dispatchEvent 等制造），不算真人并直接返回；v6 不因一次合成事件立即判死，
    // 因为辅助工具/扩展也会产生这种事件，直接封杀误伤真人。isTrusted 为 true 才是浏览器可信来源。
    // 副作用：把标记置为 true；若本地还留有 mm_ab_hp 蜜罐时间戳，尝试移除，避免被误判的真实用户持续遭殃（异常静默）。
    // 注意执行顺序：监听要等硬拦检查通过后才注册；若启动时已有 hp 标记，会先被上面的蜜罐硬拦直接带走，轮不到这里自愈。
    // 安全注意：这是客户端启发式信号，知道实现的自动化可以尝试伪造，只用于减少误伤/提高门槛，不是认证。
    function 记录交互(e) {
        // v6：合成事件不算真人交互，但也不再因一次合成事件直接判死（辅助工具/扩展会触发）
        try { if (e && e.isTrusted === false) return; } catch (err) {}
        有真人交互 = true;
        // 自愈：真人出现 + 历史蜜罐标记并存 → 清掉标记，别让真人在自己站里背锅
        try { if (LS.getItem("mm_ab_hp")) LS.removeItem("mm_ab_hp"); } catch (err) {}
    }
    // 事件类型越多越好：真人不点也会动/滑/滚 —— 这正是行为层要抓的「人味」
    // 覆盖鼠标移动、指针移动/按下、触摸滑动/开始、鼠标按下、键盘、滚轮、滚动；触屏设备不一定触发 mousemove。
    var 事件列表 = ["mousemove", "pointermove", "touchmove", "touchstart", "pointerdown", "mousedown", "keydown", "wheel", "scroll"];
    // 在 document 的捕获阶段监听：事件一进入 document 就计数，不必等冒泡到具体目标；passive:true 表示监听器不会 preventDefault，
    // 浏览器可不等回调完成就继续滚动，避免拖慢触摸滚动流畅度。window 上的 scroll 再补一份：有些滚动事件不冒泡到 document，
    // 所以在 window 捕获阶段再监听同类型。循环只是注册回调，不主动触发任何交互，也不改默认行为。
    for (var j = 0; j < 事件列表.length; j++) {
        document.addEventListener(事件列表[j], 记录交互, { passive: true, capture: true });
    }
    window.addEventListener("scroll", 记录交互, { passive: true, capture: true });

    /* ══════════════════ 7. 判定 ══════════════════ */
    // 7.1 评分达标 → 观察 SCORE_WAIT_MS 后仍无真人交互则拦
    // 只有 分 >= 6 才安排观察；不立刻跳转，是给真人一点时间动一下鼠标/滚动来取消本次弱证据拦截。
    // 1.2 秒后第一次检查：有真人交互直接放过；否则再等随机 100~299ms 才最终复查，避免脚本按固定节奏动作。
    // 随机延时公式 Math.floor(Math.random()*200) 得到 0~199 的整数，再加 100 得 [100,299] 毫秒。
    // 最终回调再次检查 !有真人交互，期间有可信交互仍会取消；blockPage 的原因只用于本地诊断。
    if (分 >= SCORE_THRESHOLD) {
        // 外层 setTimeout 回调（无参数、无返回值）：等 SCORE_WAIT_MS 后首次复查；有可信交互就直接结束，否则安排随机延时的末次复查。
        setTimeout(function () {
            if (有真人交互) return;
            var 随机延时 = 100 + Math.floor(Math.random() * 200); // 随机化，避免被脚本按固定节奏绕过
            // 内层 setTimeout 回调（无参数、无返回值）：随机等待后最后确认仍无交互，才带着分数与明细去 blockPage。
            setTimeout(function () { if (!有真人交互) blockPage("score:" + 分 + "[" + 扣分明细.join(",") + "]"); }, 随机延时);
        }, SCORE_WAIT_MS);
    }

    // 7.2 行为层：**页面加载完成并且可见之后**，观察 BEHAVIOR_WINDOW_MS 内有没有真实交互 → 没有就拦
    //     为什么把起点放在「加载完成」而不是「脚本执行」：脚本在 <head> 里就跑，那时页面还没渲染出来，
    //     真人根本来不及动手 —— 起点太早会把所有人都误杀（v5 初版实测到的坑）。
    //     为什么隐藏时停表：后台标签页一直跑定时器会白耗电（手机端尤其明显）。
    // 【v6 现状】下面整个分支被前置字面量 false 短路，再叠加 BEHAVIOR_ENFORCE=false，永远不会执行；保留代码作为旧策略参考，
    // 不是新式读屏/静置误杀仍在生效。若未来要重新启用，必须先评审行为误伤与无障碍影响，而不是在本次补注释里改动。
    // 计时思想（仅解释休眠代码）：每 250ms 累计一次，累计满 15000ms（15 秒）且无真人交互才拦；
    // 页面加载完成且可见才启动 interval，标签页隐藏就停表；load 迟迟不来时 2500ms 的兜底定时器也可以把“加载完成”置真。
    if (false && BEHAVIOR_ENFORCE) { // v6.0：行为层不再作为拦截依据（保留代码供以后调参参考）
        var 已用毫秒 = 0, 步进 = 250, 计时器 = null, 加载完成 = false;
        // 每 250ms 一次的 interval 回调。无参数、无返回值；副作用：累加已用毫秒，达标时停表并拦截 "no-interaction"。
        // 交互一出现立即停表并跳过拦截；所有操作包 try/catch，扩展或环境导致异常也不会把错误抛到全局。
        function 到点判定() {
            try {
                已用毫秒 += 步进;
                if (有真人交互) { 停表(); return; }
                if (已用毫秒 >= BEHAVIOR_WINDOW_MS) { 停表(); blockPage("no-interaction"); }
            } catch (e) { /* 静默 */ }
        }
        // 尝试启动轮询计时器。无参数、无返回值；必须同时满足“加载完成”和“页面可见”，否则不启动，等下一次事件再叫它。
        // 已有计时器时直接返回，保证不会重复建多个 interval；即使标记加载完成被 load 与兜底定时器各调用一次也安全。
        function 启动计时() {
            try {
                if (计时器) return;
                if (!加载完成 || document.visibilityState === "hidden") return; // 两个条件都满足才开始计时
                计时器 = setInterval(到点判定, 步进);
            } catch (e) {}
        }
        // 停表：有计时器就 clearInterval 并置空，下次 visible 时可重新启动；已累计的毫秒不清零，相当于暂停后继续。
        function 停表() { if (计时器) { clearInterval(计时器); 计时器 = null; } }
        // window load 或超时兜底的回调：参数忽略，无返回值；把加载完成置真并尝试启动计时。
        function 标记加载完成() { 加载完成 = true; 启动计时(); }
        try {
            // 脚本执行时文档已完全加载就直接记下；否则监听一次性 load（等图片等外部资源全部完成），
            // 再用 BEHAVIOR_FALLBACK_MS=2500ms 的定时器防止外部资源长期挂住导致永远不开始（手机出站请求慢/被墙时常见）。
            if (document.readyState === "complete") 加载完成 = true;
            else {
                window.addEventListener("load", 标记加载完成, { once: true });
                // 兜底：外部资源挂住导致 load 迟迟不来（本站外部请求不少）⇒ 最迟 BEHAVIOR_FALLBACK_MS 后照常计时
                setTimeout(标记加载完成, BEHAVIOR_FALLBACK_MS);
            }
            // visibilitychange 回调：监听 document.visibilityState 从 visible/hidden 的切换；隐藏时停表省电，重新可见时启动。
            // 这一个内联匿名函数不需要另外命名；异常被内部 try/catch 吞掉，passive 说明不会阻止默认行为，无返回值。
            document.addEventListener("visibilitychange", function () {
                try { if (document.visibilityState === "hidden") 停表(); else 启动计时(); } catch (e) {}
            }, { passive: true });
            // 覆盖“文档已 complete 且当前可见”的立即开始场景；不满足时启动计时自己返回，等 load/visibilitychange 再来启动。
            启动计时();
        } catch (e) {}
        // 行为层初始化涉及的浏览器对象偶发异常全部静默；且 v6 的 if(false && ...) 下整块本来就不会执行。
    }
})();

/* ==== 2026-09-14 新增：清理 body 开头的孤立「>」文本节点（保留自 v4，勿删） ====
   现象：毛毛反馈「每个页面都有一个 >，点也点不动」。实测（Chrome DevTools Protocol 读 DOM）确认
        document.body.firstChild 是一个内容为 ">\n\n" 的文本节点，出现在 body 标签之后、第一个注释之前；
        但该字符在 HTML 源码、CSS（content 全为空）、以及本页所有脚本里都搜不到，源头未能定位。
   处理：这里做一次防御性清理 —— 只有当 body 的第一个子节点是「纯 > 与空白」的文本节点时才移除它，
        不影响任何真实内容；多个连续的同类节点也一并清掉。
   安全性：条件极其严格（nodeType 必须是文本、内容必须只含 > 和空白），命中即删、不命中不动。 */
// 【新手补充】下面另起一个 IIFE，与上面的检测器状态互不共享；随 anti-bot.js 加载（并进入 gate.js）执行，
// 只清理页面开头那个异常的 “>” 文本节点，不参与反爬评分，也不发请求。DOM 的 nodeType===3 表示文本节点（不是元素/注释）。
(function () {
    // 清理紧跟 body 开头的孤立 “>” 文本节点。参数、返回值：无；命中时 removeChild 若干文本节点，失败时静默不改页面。
    // 只有第一子节点同时满足：文本节点 + nodeValue 整串只含空白或 >（正则 /^[\s>]+$/）+ 至少包含一个 >（indexOf('>')>=0，
    // 排除纯空白节点）才会移除；任何真实元素、真实文字、注释都会让循环立即停止，不会误删正文。
    // 先保存 nextSibling 再 removeChild：n 被移出 DOM 后靠 next 继续检查下一个兄弟；多个连续的同类节点会被依次清掉。
    // 该现象源头未定位，这是保守的兼容补丁，不应随意扩大到其他节点。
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
    // 与常见 DOM 初始化一致：还在加载就等 DOMContentLoaded（once 只清理一次，回调为 cleanStrayGt），
    // 否则立即执行；只处理 body.firstChild 起连续符合条件的文本节点，不等待也不影响其他脚本。
    if (document.readyState === 'loading') {
        // DOMContentLoaded 的一次性回调是命名函数 cleanStrayGt：事件对象忽略、无返回值；once:true 避免重复触发清理。
        document.addEventListener('DOMContentLoaded', cleanStrayGt, { once: true });
    } else {
        cleanStrayGt();
    }
})();
