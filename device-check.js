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
 *
 * 【新手补充：这个文件怎样生效】
 *   - 仓库里的 gate.js 是 device-check.js 和 anti-bot.js 合并出来的生成物，通常被页面提前加载；
 *     要改门禁逻辑，只改这里和 anti-bot.js 这两个源文件，再按 gate.js 头部命令重新生成，别直接改 gate.js。
 *   - 本文件只依赖浏览器自带的 localStorage / sessionStorage、navigator.userAgent、location，
 *     以及 site-config.js 设置的 window.SITE_IS_LOCAL；不创建可见 DOM，也不发网络请求。
 *   - 主要流程：① 本地预览直接退出 → ② 读取此前是否放行过 → ③ 识别设备类型（仅保留特征）
 *     → ④ 查闸门变量 notAdapted；只有它为真时才会检查放行凭证、写标记并跳转到提示页。
 *   - 【恢复拦截】把后面 `var notAdapted = false;` 改成
 *     `var notAdapted = isHmHw || isMacPure || isApple;`（其余判定保持原样）。
 *     同时要记得本地预览因 SITE_IS_LOCAL 仍会直接放行，线上才生效；改引用页 `?v=` 和 sw.js 的
 *     缓存版本号，并重新生成 gate.js。恢复前先确认提示页仍在，别误以为改一个变量就会立刻线上拦截。
 *   - 存储标记只是浏览器本地状态，不是权限凭证；不要借此放宽任何其他登录/后台校验。
 */
(function () {
    "use strict";

    // 2026-12-23 重构：本地预览不跑设备门禁；线上保持原逻辑
    // SITE_IS_LOCAL 由 site-config.js 按访问域名计算，未加载配置时为假值、不提前退出。
    if (window.SITE_IS_LOCAL) return;

    /* ── 0. 存储与凭证检查 ── */
    // localStorage：同源、跨刷新/重开浏览器仍保留的键值存储；sessionStorage：只在当前标签页会话保留。
    // 个别浏览器在隐私模式/禁用存储时会直接抛错，因此给出“永远读不到、写入忽略”的内存替身兜底。
    var LS = window.localStorage || { getItem: function () { return null; }, setItem: function () {} };
    var SS = window.sessionStorage || { getItem: function () { return null; }, setItem: function () {} };
    // 只把查询串中独立的 dc_ok=1 当凭证；前后限定 ?、& 或边界，避免 dc_ok=10、xdc_ok=1 误命中。
    // 这是提示页“继续访问”按钮跳回来时附带的一次性参数，不是带认证作用的安全令牌。
    var DC_OK = /(^|[?&])dc_ok=1($|&)/.test(location.search || ""); // 按钮跳转带来的一次性凭证

    /* ── 1. 读取 UA（User-Agent，浏览器上报的设备/系统特征字符串，只读不写） ── */
    // 部分环境可能没有该属性，取不到时用空字符串，让三个特征正则都安全地返回 false。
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
    // 常量 false 故意覆盖上面算出的一切特征：当前线上不会进入下面的拦截分支。
    // 只有明确要恢复旧门禁时才按文件头的替换式重新启用，别改成按新设备名随意放行/拦截。
    var notAdapted = false;

    /* ── 3. 未适配拦截（华为/苹果统一：弹一次提示后放行，可正常进站） ── */
    if (notAdapted) {
        // 三重保险放行判定：localStorage 持久标记 / 旧 sessionStorage 标记 / URL 一次性凭证
        try {
            // 四种任一命中即视为此前已放行：持久标记、v16/v17 的旧会话标记、URL 凭证。
            // 旧标记一并识别是为了兼容用户浏览器里仍存着的历史值，避免更新后重复弹提示页。
            var pass = LS.getItem("mm_dc_pass") === "1" ||
                       SS.getItem("mm_dc_seen") === "1" ||
                       SS.getItem("mm_dc_continue") === "1" ||
                       DC_OK;
            if (pass) {
                // 补齐持久标记（含 URL 凭证首次进入）：以后刷新/重开都不再拦
                try { LS.setItem("mm_dc_pass", "1"); } catch (e2) {}
                // 已放行就提前返回；写持久标记失败不影响本次进入页面。
                return;
            }
        } catch (e) {}
        // 读存储偶尔会抛错（隐私模式等）；读失败按“没有凭证”处理，继续走下面的提示页流程，
        // 不把存储异常误当成放行。写 mm_dc_seen 也单独捕获，写不进去也不打断页面跳转。
        // 首次访问：记「已提示过」并跳提示页（本次弹一次，下次起放行）
        try { SS.setItem("mm_dc_seen", "1"); } catch (e) {}
        // 提示页用 type 展示对应文案：华为系优先，其次纯桌面 Mac，最后才归到苹果移动设备。
        var type = isHmHw ? "hw" : (isMacPure ? "mac" : "apple");
        // location.replace 用提示页顶替当前历史记录，用户按返回不容易在拦截页里循环。
        try { window.location.replace("/device-blocked.html?type=" + type); } catch (e) {}
    }
    /* 适配设备：什么都不做，正常继续渲染页面 */
    // IIFE（立即执行函数）只为隔离变量；这里自然执行到末尾即代表门禁结束。
})();
