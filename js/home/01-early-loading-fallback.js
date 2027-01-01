/* =========================================================================
   文件：js/home/01-early-loading-fallback.js —— 首页最早期性能兜底：1.8 秒内无论如何都显示主内容。
   加载：index.html 的 <head> 中紧跟 site-config.js 后同步加载（?v=1，无 defer），保证计时从 HTML 很早解析时就开始。
   依赖：document.body 的 loading / page-show 类、可选的 #loader 元素、setTimeout；不读后端、不发请求。
   流程：脚本执行即计时 → 1800ms 后若 body 仍有 loading，就移除 loading、加 page-show，并把仍存在的 #loader 的 display 设为 none；
   页面已自行完成（没有 loading）则什么也不做，避免重复切状态。
   原因：加载动画自己的兜底要等 main.js 执行后才开始，慢网下脚本下载本身要数秒；本计时提前撤掉白屏，
   1800ms 早于 main.js 的 3 秒兜底，正常网速约 1 秒播完动画，太短会截断开场、太长则慢网仍白屏，不能随意改。
   副作用：只切视觉状态，不取消后台样式/图片/数据请求，也不把尚未执行完的模块判失败，各自就绪后照常补上。
   ========================================================================= */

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
