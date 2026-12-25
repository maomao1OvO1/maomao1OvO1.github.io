/* ════════════════════════════════════════════════════════════════
   文件：js/home/03-visitor-counter.js
   来源：2026-09-18 从 index.html 内联脚本原样拆分（内容逐字节未改，只搬了位置）
   用途：访问人数计数：拉 Cloudflare Worker 接口，带本地缓存 + 三次重试
   注意：页面里用 <script src> 同步引入（无 defer），保证与拆分前完全相同的执行时机
   【新手补充】
   - 被谁加载：index.html 首页底部同步引入（当前 ?v=1）；真正发起计数是在 window 的 load 事件（图片等资源加载完）之后。
   - 依赖的 DOM：#visitor 显示计数；浏览器 fetch、AbortController（可选）、localStorage、setTimeout。
     数据来自 https://maomao-counter.maomao1ovo1.workers.dev 这个 Cloudflare Workers 云端函数（无服务器接口）：
     前端只向它发 GET 并读取 JSON 的 data.visitors；计数如何累计/持久化由 Worker 服务端负责，本仓库前端不参与，
     本文件只把上次成功显示的数字缓存在访客浏览器 mm_visitors 里，方便下次先占位。
   - 主要流程：读缓存先占位 → 立即在加载后请求接口，带 4.5 秒单次超时 → 成功显示 data.visitors 并回写缓存；
     失败按递增间隔重试 → 4 秒仍显示“加载中...”则先改“—”，不让人干等；全失败且没缓存则留“—”。
   - 【次数口径】头部“三次重试”是概括叫法：attempt(1) 开始，n<3 时才调度 n+1，所以实际是最多 3 次请求
     （先 1 次 + 最多 2 次重试：1→2 等 1200ms、2→3 等 2400ms），不是 1 次加 3 次。此现状不修改。
   - 隐私提醒：计数由第三方 Worker 接收请求（能看到访问者公网 IP 等常规请求信息），本地只缓存一个数字，不保存个人资料。
   - 修改注意：改接口/重试策略要同步版本号；不要用缓存值伪造线上计数或把接口不可用当“0 人访问”。
   ═══════════════════════════════════════════════════════════════ */

// window load 回调：此时文档与资源已加载，再把请求排到后面，避免与首屏抢带宽；无参数、返回值，失败在内部消化。
window.addEventListener("load", function () {
    var el = document.getElementById("visitor");
    // 找到页面的访问计数占位元素才继续；没有该元素的页面不会发计数请求，也不会报错。
    if (!el) return;
    // 本地缓存键：存的是上次成功拿到的 visitors 字符串，仅用于先展示占位，不参与服务端计数。
    var KEY = "mm_visitors";
    var cached = null;
    // 隐私模式/存储被禁用时 getItem 可能抛错；缓存只是优化，读失败按 null 处理，后面仍会正常请求。
    try { cached = localStorage.getItem(KEY); } catch (e) {}
    if (cached) el.innerText = cached;          // ① 先用上次的值占位

    var URL_COUNTER = "https://maomao-counter.maomao1ovo1.workers.dev";

    // 别让人干等：4 秒还没结果就先把「加载中...」换成「—」，
    // 后台继续重试，一旦成功会覆盖成真实数字（体验上不再出现长时间转圈）。
    // 4 秒定时器不取消重试，也不改缓存；只有文字仍然恰好是“加载中...”才改成“—”，避免覆盖缓存值或已成功的新值。
    // 用 innerText 而不是 innerHTML，接口数字按纯文本显示；这个延时是体验兜底，不是请求超时（单次请求有 4500ms 的 Abort 上限）。
    setTimeout(function () {
        if (el.innerText === "加载中...") el.innerText = "—";
    }, 4000);

    // 第 n 次请求（n 从 1 开始，最大到 3）。参数 n：当前尝试序号；返回值：无（异步链）。
    // 副作用：发 GET、可能改 #visitor、写 localStorage；成功无痕，失败可能安排下一次 setTimeout 或显示“—”。
    function attempt(n) {
        // AbortController 是浏览器取消进行中 fetch 的标准接口；老浏览器没有它就不设超时，仅依赖网络自身失败。
        // 每次尝试都新建自己的 controller 与 4500ms 定时器，不共享上一次的计时状态；超时回调只 abort 自身请求。
        var ctl = ("AbortController" in window) ? new AbortController() : null;
        var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 4500) : null;
        // 不传 method 即 GET，signal 用于超时取消；不支持 AbortController 时传 undefined 使用默认选项。
        fetch(URL_COUNTER, ctl ? { signal: ctl.signal } : undefined)
            // 第一段回调参数 r 是 Response：非 2xx 抛错去 catch，否则解析 JSON 传给下一段；防止把错误页当正常数据。
            .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
            // 第二段回调参数 data 是已解析 JSON。先清掉超时定时器，再用 data && data.visitors != null 同时防 null 且允许数字 0。
            // 成功才把值写入 DOM 并缓存为字符串；localStorage 写入失败（配额/隐私模式）被吞掉，不影响显示。
            // 若响应 JSON 没有 visitors 字段，这里既不更新也不抛错、不重试（保持原逻辑）；4 秒后占位可能变“—”。
            .then(function (data) {
                if (timer) clearTimeout(timer);
                if (data && data.visitors != null) {
                    el.innerText = data.visitors;
                    try { localStorage.setItem(KEY, String(data.visitors)); } catch (e) {}
                }
            })
            // 失败回调参数未使用：超时 abort、网络/CORS 失败、HTTP 错误或 JSON 解析失败都会走到这里。
            // 无论哪次失败都先清本轮的定时器；n<3 时延迟 1200*n 毫秒递归下一轮，即 1200ms、2400ms 递增退避。
            // 总请求上限 3 次（初始 1 次 + 2 次重试）；最后一次仍失败且没有缓存占位，才把文字改成“—”，有缓存则保留旧值不吓人。
            .catch(function () {
                if (timer) clearTimeout(timer);
                if (n < 3) {
                    setTimeout(function () { attempt(n + 1); }, 1200 * n);   // ② 退避重试
                } else if (!cached) {
                    el.innerText = "—";                                       // ③ 兜底不吓人
                }
            });
    }
    // 从第 1 次开始；调用不等待 Promise 完成，window load 回调随即结束。
    attempt(1);
});
