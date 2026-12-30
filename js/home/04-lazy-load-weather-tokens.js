/* ════════════════════════════════════════════════════════════════
   文件：js/home/04-lazy-load-weather-tokens.js
   来源：2026-09-18 从 index.html 内联脚本原样拆分（内容逐字节未改，只搬了位置）
   用途：按需加载：只在实际用到的页面/交互后才拉 weather.js 与 tokens.js
   注意：页面里用 <script defer src> 延迟引入（2026-12-27 晚起从同步改为 defer；脚本自身先注册 window load 回调，不依赖同步执行时机）
   【新手补充：实际加载规则】
   - 被谁加载：仅首页 index.html 底部以 defer 引入（当前本文件 ?v=8）。它自己先注册 window load 回调，
     等页面资源加载完成后再动态创建两个 script 标签；所以不是首屏立即下载天气/余额脚本，也不是点开天气卡片才下载。
   - 依赖：window、document.createElement、document.body；没有命名函数或导出，只有 load 回调与 forEach 回调。
     注入成功后 weather.js 自带顶层启动逻辑，tokens.js 负责读余额缓存；两者失败时本加载器没有 onerror 重试或提示。
   - 为什么延后：天气/余额是次级卡片，不应与首屏关键资源抢带宽；load 后追加脚本异步执行，降低首屏压力。
   - 修改注意：数组两项的 ?v=6（weather.js，第二阶段原创图标渲染）、?v=4（tokens.js，第二阶段状态徽章）以及本文件的 ?v=8 都是缓存失效版本，
     改对应脚本后要同步更新引用页版本号并检查 sw.js 预缓存/CACHE_NAME；不要改回同步加载或随意改顺序（defer 与 window load 回调已有依赖关系）。
     async=true 意味着浏览器下载完就执行，两者执行先后不保证；它们各自依赖自己的 DOM/全局，不要新增互相依赖的初始化。
   ═══════════════════════════════════════════════════════════════ */

// window load 的一次性回调。参数（event）、返回值：无。此时主资源已就绪，再开始请求两个附属脚本。
window.addEventListener("load", function(){
    // forEach 回调参数 src：要注入的脚本相对地址（已带版本查询串，防旧缓存）；返回值无。
    // 每项创建独立 <script>，el.async=true 表示下载完成就执行（不保证两者先后），追加到 body 后由浏览器发起加载。
    ["weather.js?v=7", "tokens.js?v=4"].forEach(function(src){
        var el = document.createElement("script");
        el.src = src;
        el.async = true;
        document.body.appendChild(el);
    });
});
