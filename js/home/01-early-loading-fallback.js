/* ════════════════════════════════════════════════════════════════
   文件：js/home/01-early-loading-fallback.js
   来源：2026-09-18 从 index.html 内联脚本原样拆分（内容逐字节未改，只搬了位置）
   用途：页面最早期性能兜底：1.8 秒内无论如何都显示主内容（慢网白屏救急）
   注意：页面里用 <script src> 同步引入（无 defer），保证与拆分前完全相同的执行时机
   【新手补充】
   - 被谁加载：index.html 的 head 中紧跟 site-config.js 后同步加载（当前 ?v=1）；不在这里改版本号。
   - 依赖的 DOM/API：document.body 的 loading / page-show 类、可选的 #loader 元素、浏览器 setTimeout；
     不读站点后端、不发请求。body 的这两个类是首页 CSS 用来切换“加载层/主内容”的开关。
   - 主要流程：脚本一执行就开始计时 → 1800ms 后若 body 仍有 loading，就移除 loading、加 page-show，
     隐藏仍存在的 #loader；若页面已经自己完成（没有 loading）则什么也不做，避免重复操作。
   - 为什么需要：加载动画自己的兜底要等 main.js 执行后才开始；慢网下脚本下载本身就要数秒。
     这个计时从 HTML 很早解析时就开始，所以能更早结束白屏。1800ms 是权衡：正常网速约 1 秒就自然播完，
     提前于 main.js 的 3 秒兜底；太短会截断正常开场动画，太长则慢网仍长时间白屏，不能随意改动。
   - 副作用范围：只切视觉状态，不取消后台样式/图片/数据请求，也不会把尚未执行完的模块判失败；各自就绪后照常补上。
   ═══════════════════════════════════════════════════════════════ */

/* 性能兜底（2026-09-14）：从 HTML 一开始解析就计时。
   本页原本要等「加载动画双 100%」才显示内容，而那个计时是从 main.js 执行后才开始的；
   在慢网（国内访问 GitHub 常年 2~6 秒/请求）下，等于先白等资源、再等动画兜底 —— 实测要 5 秒以上。
   这里提前挂一个硬计时：1.8 秒内无论如何都把内容显示出来（正常网速下动画 1 秒就播完了，不会被打断）（后台资源继续加载，各自就绪后自己补上）。
   注：main.js 里的 3 秒兜底保留，两者互为保险。 */
// 延迟 1800ms 后执行的一次性回调。参数、返回值：无；副作用：可能改 body 的 class 与 #loader 的 display。
// 用 if (b && ...) 防呆：极端慢的 HTML 解析可能在这时 body 还没创建，此时不抛错，之后由 main.js 兜底。
// l 即“loader”加载层的缩写，只在元素存在时隐藏，兼容已经移除旧加载层的新首页结构；不直接删除节点。
// 判断 classList.contains("loading") 是幂等的：若正常流程已移除 loading，这里不会重复切到 page-show。
setTimeout(function () {
    var b = document.body;
    if (b && b.classList.contains("loading")) {
        b.classList.remove("loading");
        b.classList.add("page-show");
        var l = document.getElementById("loader");
        if (l) l.style.display = "none";
    }
}, 1800);
