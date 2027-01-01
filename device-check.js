/*
 * 文件：device-check.js —— 移动端适配检测（v19，页面加载早期执行；与 anti-bot.js 合并成 gate.js 上线）。
 * 现状：设备闸门已关闭，所有设备一律放行（notAdapted = false）；设备类型识别与放行凭证判定仍保留。
 * 依赖：浏览器 localStorage/sessionStorage、navigator.userAgent、location，以及 site-config.js 设置的 window.SITE_IS_LOCAL；
 *   不创建可见 DOM、不发网络请求；纯 ES5、零外部依赖。
 * 主流程：本地预览直接退出 → 读取此前是否放行过（localStorage 的 mm_dc_pass、兼容旧 sessionStorage 标记、
 *   以及提示页「继续访问」带回的一次性 dc_ok=1 参数）→ 识别设备类型 → 只有 notAdapted 为真时才检查凭证、写标记并跳 /device-blocked.html。
 * 恢复拦截：把 `var notAdapted = false;` 改为 `var notAdapted = isHmHw || isMacPure || isApple;`（其余判定保持原样）。
 *   本地预览因 SITE_IS_LOCAL 仍会直接放行，线上才生效；同时递增引用页 ?v= 与 sw.js 的 CACHE_NAME，并重新生成 gate.js；
 *   恢复前确认提示页仍在。存储标记只是浏览器本地状态，不是权限凭证，不要借此放宽登录或后台校验。
 * 修改注意：gate.js 是 device-check.js 与 anti-bot.js 的合并生成物，只改两个源文件再按 docs/开发入门.md 重新合并，不直接改 gate.js。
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

       下面三个特征判定的变量**故意保留**（虽然不再参与判断）：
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
