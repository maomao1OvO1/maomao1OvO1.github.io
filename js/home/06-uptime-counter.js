/* ════════════════════════════════════════════════════════════════
   文件：js/home/06-uptime-counter.js
   来源：2026-09-18 从 index.html 内联脚本拆分；2026-12-26 第六轮改为从第一个非零单位开始显示（不再出现「0 年」）
   用途：网站运行时长计时（以「网站生日」为基准）
   注意：页面里用 <script src> 同步引入（无 defer），在 #runtime 占位元素之后执行
   【新手补充】
   - 被谁加载：index.html 底部同步引入（当前 ?v=2），执行时页头运行时长占位已就绪；不导出函数，不参与登录/权限。
   - 【2026-12-27 注】index.html 现在实际引用的是 `06-uptime-counter.js?v=3`（上面“当前 ?v=2”是上一轮注释时的值）；
     版本号只是缓存键，本轮不动；以后改脚本仍按仓库惯例同步引用页 ?v= 与 sw.js 缓存版本。
   - 依赖：浏览器本地时钟 Date、页面 DOM id="runtime"；不联网、不读后端或 storage，所以是以访客电脑本地时间减去固定起点。
   - 主要流程：脚本启动时确定 startTime → updateTime 用当前时间减出毫秒差，拆成“年/天/时/分/秒” → 跳过开头连续的 0 年/0 天等前导零单位后写入 #runtime；
     立即执行一次，再由 setInterval 每 1000ms 刷新。不足 1 秒时显示「0 秒」，不会留空。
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
    // 网站刚上线或访客电脑时钟略慢时不显示负数，按 0 秒处理。
    if (diff < 0) diff = 0;

    // 先转成整数秒并向下取整；之后用取余（%）从“总秒数”逐层剥出各时间单位，保证换算一致而不受 60/24 进位错误影响。
    // 整年先算并按 365 天/年的 31536000 秒取整（365×24×60×60）；后续都从相应余数里取，不会把已计入“年”的部分重复显示。
    let seconds = Math.floor(diff / 1000);
    let years = Math.floor(seconds / 31536000); // 一年按 365 天算
    let days = Math.floor((seconds % 31536000) / 86400); // 除掉整年后剩的天
    let hours = Math.floor((seconds % 86400) / 3600);   // 天数里剩的小时
    let minutes = Math.floor((seconds % 3600) / 60);    // 小时里剩的分钟
    let sec = seconds % 60;                            // 分钟里剩的秒

    // 2026-12-26：按「年、天、小时、分钟、秒」排列，跳过开头连续的 0 单位（例如上线未满一年时不再显示「0 年」）；
    // 一旦遇到第一个非零单位，后面的零单位照常显示，保证「149 天 0 小时 3 分钟 5 秒」的时间结构完整。
    let parts = [
        { value: years, unit: '年' },
        { value: days, unit: '天' },
        { value: hours, unit: '小时' },
        { value: minutes, unit: '分钟' },
        { value: sec, unit: '秒' }
    ];
    let started = false;
    let html = '';
    parts.forEach(function (part) {
        if (!started && part.value === 0) return;
        started = true;
        // 每个「数字+单位」包一层不可拆的 span（NBSP 连接单位和数字），窄屏换行时不会把单位单独挤到下一行。
        html += '<span class="mm-runtime-part">' + part.value + '\u00a0' + part.unit + '</span> ';
    });
    // 所有单位都为 0（刚上线不足一秒）时保留一个自然的「0 秒」，避免 #runtime 空白。
    if (!html) html = '<span class="mm-runtime-part">0\u00a0秒</span> ';
    // 这里只拼本地时钟算出的数字和固定单位，不读取 URL、昵称等外部输入，因此可安全写 innerHTML；去掉末尾多余空格。
    document.getElementById("runtime").innerHTML = html.trim();
}

// 每 1 秒刷新一次计时
// 回调是 updateTime（无参数、无返回值）；1000ms 是刷新频率而非从起点累计的步长，每次都根据系统时钟重新计算，避免计时漂移累加。
setInterval(updateTime, 1000);
// 页面加载后立刻显示一次
// 立即同步调用，避免占位符停留到下一秒；调用时 #runtime 已在脚本之前的 HTML 中解析完成。
updateTime();
