/* ════════════════════════════════════════════════════════════════
   文件：js/home/05-clock.js
   来源：2026-09-18 从 index.html 内联脚本原样拆分（内容逐字节未改，只搬了位置）
   用途：页头实时时钟
   注意：页面里用 <script src> 同步引入（无 defer），保证与拆分前完全相同的执行时机
   【新手补充】
   - 被谁加载：index.html 底部同步引入（当前 ?v=1），执行时页头的时钟占位已解析，故能直接写入；没有导出函数，
     showTime 是顶层普通函数，onclick 等外部并不调用它，只由下面的定时器和首次立即调用触发。
   - 依赖：浏览器 Date 与本地时区（显示的是访客电脑/手机上的本地时间，不是服务器时间或北京时间）；
     写入 DOM id="time"。不联网、不读 storage、无第三方依赖。
   - 主要流程：showTime 取当前年月日时分秒并拼成中文格式写入 → setInterval 每 1000ms 再执行一次 → 脚本加载时主动执行一次。
   - 修改注意：1 秒是显示更新节奏，不是精准校时；没有补零（例如 9 分显示 9 而不是 09），也没有把 setInterval 的
     id 存起来清理（刷新/关闭页面后自动随页面消失）。改 DOM id/格式会影响页面样式与引用页，改后要同步版本号和 sw.js 缓存。
   ═══════════════════════════════════════════════════════════════ */

// 刷新时钟显示。参数、返回值：无；副作用：每次调用都取一次当前时间并用 innerHTML 覆盖 #time 内容。
// 没有做容错：若页面缺少 #time 元素，会抛 TypeError；本脚本只由有该占位的 index.html 引入。
function showTime(){
    let now = new Date();

    // 取当前日期各部分
    let year = now.getFullYear();
    let month = now.getMonth() + 1;      // getMonth() 从 0 开始，所以要 +1 才是真实月份
    let day = now.getDate();

    // 取当前时间各部分
    let hour = now.getHours();
    let minute = now.getMinutes();
    let second = now.getSeconds();

    // 拼成中文风格时间串，写进 id=time 的 div
    // 拼接的都是本地 Date 算出的数字，不含外部输入，所以这里 innerHTML 不会引入脚本注入；无补零是原始显示样式。
    // getHours 返回 0~23 的本地小时（不是 UTC），getDate 是当月第几天（1~31），与 getMonth 的 0 基不同。
    // innerHTML 每次整段替换（不是追加），所以页面始终只显示一行最新时间，不会越积越多。
    document.getElementById("time").innerHTML =
        year + "年" + month + "月" + day + "日 " +
        hour + ":" + minute + ":" + second;
}

// 每 1 秒刷新一次
// setInterval 的回调是 showTime（无参、无返回值），1000ms=1 秒只是刷新间隔；实际边界可能有毫秒偏差，不用于高精度计时。
setInterval(showTime, 1000);
// 页面刚加载时立刻显示一次，避免开头 1 秒空白
// 首次同步调用发生在 id=time 已解析后；若不先调用，要等第一个 1000ms 间隔到达才会出现时间。
showTime();
