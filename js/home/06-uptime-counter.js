/* ════════════════════════════════════════════════════════════════
   文件：js/home/06-uptime-counter.js
   来源：2026-09-18 从 index.html 内联脚本原样拆分（内容逐字节未改，只搬了位置）
   用途：网站运行时长计时（以「网站生日」为基准）
   注意：页面里用 <script src> 同步引入（无 defer），保证与拆分前完全相同的执行时机
   【新手补充】
   - 被谁加载：index.html 底部同步引入（当前 ?v=2），执行时页头运行时长占位已就绪；不导出函数，不参与登录/权限。
   - 依赖：浏览器本地时钟 Date、页面 DOM id="runtime"；不联网、不读后端或 storage，所以是以访客电脑本地时间减去固定起点。
   - 主要流程：脚本启动时确定 startTime → updateTime 用当前时间减出毫秒差，拆成固定长度“年/天/时/分/秒” → 写入 #runtime；
     立即执行一次，再由 setInterval 每 1000ms 刷新。
   - 精度说明：这是展示用近似时长，不是精确日历；一年固定按 365 天＝31536000 秒算，不单独处理闰年、夏令时与月份天数，
     所以跨闰年会有约一天的偏差。基准字符串不带时区后缀，按浏览器本地时间解析，不同时区访客的起点可能相差数小时。
   - 修改注意：起始时间/单位换算/HTML 类名 mm-runtime-part 是展示约定；改文案或结构时保持数字来源安全、同步 ?v= 与 sw.js 缓存版本。
   ═══════════════════════════════════════════════════════════════ */

// 上线起始时间（网站「生日」），用它作为计时基准
// new Date("2026-07-30T15:00:00") 没有末尾 Z 或 +08:00，按 ECMAScript 规则当作运行环境本地时间；startTime 是全局 let。
let startTime = new Date("2026-07-30T15:00:00")
// 计算并刷新运行时长。参数、返回值：无；副作用：读取系统时钟一次，把 #runtime 的 HTML 整段替换为最新的时分秒。
// 未做 DOM 存在性/系统时钟早于起始时间的防呆：当前页面一定有该元素；若访客时钟回拨产生负 diff，会按负值向下取整原样显示。
function updateTime() {
    let now = new Date();
    let diff = now - startTime;   // 距今的毫秒差

    // 先转成整数秒并向下取整；之后用取余（%）从“总秒数”逐层剥出各时间单位，保证换算一致而不受 60/24 进位错误影响。
    // 整年先算并按 365 天/年的 31536000 秒取整（365×24×60×60）；后续都从相应余数里取，不会把已计入“年”的部分重复显示。
    let seconds = Math.floor(diff / 1000);
    let years = Math.floor(seconds / 31536000); // 一年按 365 天算
    let days = Math.floor((seconds % 31536000) / 86400); // 除掉整年后剩的天
    let hours = Math.floor((seconds % 86400) / 3600);   // 天数里剩的小时
    let minutes = Math.floor((seconds % 3600) / 60);    // 小时里剩的分钟
    let sec = seconds % 60;                            // 分钟里剩的秒

    // 2026-12-23：省略“本站已运行：”前缀（旁边的标签已写“网站运行”），
    // 每个“数字+单位”包一层不可拆的 span，窄屏换行时不会把“秒”单独挤出去。
    // 用 innerHTML 拼的是本地日期算出的纯数字，不拼接姓名/URL 等外部输入；\u00a0 是不换行空格，视觉上与普通空格相同，
    // 但浏览器不允许在数字和单位之间折行，配合 .mm-runtime-part 的不可拆样式避免窄屏把“年/秒”单独挤到下一行。
    // 各段之间保留普通空格；没有前导零不是错误。替换整段而非追加，因此页面只显示当前一组数字。
    document.getElementById("runtime").innerHTML =
    '<span class="mm-runtime-part">' + years + '\u00a0年</span> ' +
    '<span class="mm-runtime-part">' + days + '\u00a0天</span> ' +
    '<span class="mm-runtime-part">' + hours + '\u00a0小时</span> ' +
    '<span class="mm-runtime-part">' + minutes + '\u00a0分钟</span> ' +
    '<span class="mm-runtime-part">' + sec + '\u00a0秒</span>';
}

// 每 1 秒刷新一次计时
// 回调是 updateTime（无参数、无返回值）；1000ms 是刷新频率而非从起点累计的步长，每次都根据系统时钟重新计算，避免计时漂移累加。
setInterval(updateTime, 1000);
// 页面加载后立刻显示一次
// 立即同步调用，避免占位符停留到下一秒；调用时 #runtime 已在脚本之前的 HTML 中解析完成。
updateTime();
