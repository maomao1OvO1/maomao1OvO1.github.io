/* ════════════════════════════════════════════════════════════════
   文件：js/home/06-uptime-counter.js
   来源：2026-09-18 从 index.html 内联脚本原样拆分（内容逐字节未改，只搬了位置）
   用途：网站运行时长计时（以「网站生日」为基准）
   注意：页面里用 <script src> 同步引入（无 defer），保证与拆分前完全相同的执行时机
   ═══════════════════════════════════════════════════════════════ */

// 上线起始时间（网站「生日」），用它作为计时基准
let startTime = new Date("2026-07-30T15:00:00")
function updateTime() {
    let now = new Date();
    let diff = now - startTime;   // 距今的毫秒差

    let seconds = Math.floor(diff / 1000);
    let years = Math.floor(seconds / 31536000); // 一年按 365 天算
    let days = Math.floor((seconds % 31536000) / 86400); // 除掉整年后剩的天
    let hours = Math.floor((seconds % 86400) / 3600);   // 天数里剩的小时
    let minutes = Math.floor((seconds % 3600) / 60);    // 小时里剩的分钟
    let sec = seconds % 60;                            // 分钟里剩的秒

    // 2026-12-23：省略“本站已运行：”前缀（旁边的标签已写“网站运行”），
    // 每个“数字+单位”包一层不可拆的 span，窄屏换行时不会把“秒”单独挤出去。
    document.getElementById("runtime").innerHTML =
    '<span class="mm-runtime-part">' + years + '\u00a0年</span> ' +
    '<span class="mm-runtime-part">' + days + '\u00a0天</span> ' +
    '<span class="mm-runtime-part">' + hours + '\u00a0小时</span> ' +
    '<span class="mm-runtime-part">' + minutes + '\u00a0分钟</span> ' +
    '<span class="mm-runtime-part">' + sec + '\u00a0秒</span>';
}

// 每 1 秒刷新一次计时
setInterval(updateTime, 1000);
// 页面加载后立刻显示一次
updateTime();
