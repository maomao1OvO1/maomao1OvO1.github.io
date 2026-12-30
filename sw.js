// ===== sw.js —— Service Worker（网站离线缓存 + 更新策略） =====
// 作用：让「毛毛的个人主页」支持离线打开、加速静态资源加载，并控制更新节奏。
// 工作流程：浏览器先加载本文件注册 SW → install(预缓存核心文件) → activate(清理旧缓存) → fetch(拦截所有请求按策略分发)
// ⚠️ 重要：每次修改了 style.css / main.js 等核心文件，必须把 CACHE_NAME 版本号 +1（如 v25→v26），
//    否则用户浏览器里旧缓存的资源不会被替换（这就是本站「改文件必须 bump 版本号」的由来）。

/* ----------------------------------------------------------------------------
   【这是什么】Service Worker（简称 SW）是浏览器在后台单独运行的一类脚本，
   不是页面脚本：这里没有 window、document，写的是 self；它通过 Cache Storage（caches）
   保存响应，并能在 fetch 事件里截获本站页面发出的请求、决定从缓存还是网络返回。
   它和 localStorage、普通浏览器 HTTP 缓存是三套不同的东西。
   【被谁加载】首页末尾 main.js 注册：navigator.serviceWorker.register("/sw.js?v=163",
   { updateViaCache: "none" })。作用域默认是 /sw.js 所在的站点根目录，即只管本站同源请求。
   注册只在安全上下文（HTTPS 或 localhost）生效；注册失败 main.js 只打印日志，不影响页面。
   【主要流程】
     1. install：打开名为 CACHE_NAME 的缓存仓库，把 CORE_ASSETS 里的核心文件全部预缓存，
        成功后 skipWaiting()，新 SW 不等旧标签页关闭就能进入激活阶段。
     2. activate：只删除本站主站前缀 "maomao-" 且不是当前 CACHE_NAME 的旧缓存仓库（保留当前仓库，
       以及 TTS 的 tts-web-* 等其它无关 Cache Storage），再 clients.claim() 接管已开页面。
     3. fetch：同源 GET 分两类——页面导航“缓存优先，后台静默更新（首次无缓存才等网络，断网回同页缓存→首页→404 兜底）”；
        静态资源“缓存优先，后台静默拉新（stale-while-revalidate）”。
        POST 等非 GET、跨域请求、带 Range 的请求和 /music/ 路径直接放行给网络。
   【?v= 与 CACHE_NAME 为什么必须一起递增】
     - Cache Storage 的键是完整请求 URL（含 ?v= 查询参数）。本文件对静态资源先按 URL 命中缓存；
       只改服务器文件而不改引用页的 ?v=，旧 URL 仍会先返回旧副本，用户要等后台更新或强刷才见新版。
       所以改了某个 JS/CSS 要递增“引用页”所写的 ?v=；改 site-shell.js、main.js 等也同理。
     - CACHE_NAME 是本 SW 的缓存仓库版本。递增它（例如 v114→v115）后，新 SW 的 install 会打开新仓库，
       activate 会删旧仓库，旧 URL/旧清单整体作废并重新预缓存 CORE_ASSETS。
     - 注册 URL 的 /sw.js?v=163 与 CACHE_NAME "maomao-v163" 配套维护；CORE_ASSETS 里各资源的 ?v=
       也要与该资源在页面里的引用版本一致。updateViaCache:"none" 只为绕过 Cloudflare 对 sw.js
       最长 4 小时的 HTTP 边缘缓存（站点曾踩坑）；它不能代替上述版本递增，也不自动刷新缓存仓库。
   【修改注意点】改注释不改缓存版本；改资源/策略时才递增 CACHE_NAME、?v= 与清单条目。
     以后修改核心资源/策略时：同步改引用页 ?v=、CORE_ASSETS 条目版本和 CACHE_NAME；发布后要实际
     回归首次访问、二次访问、断网/慢网与旧版本升级。不要往 CORE_ASSETS 塞大音频、第三方地址或
     可能 404 的路径——cache.addAll 只要有一项失败就会让安装失败。不要缓存 POST、跨域或分段响应。
   ============================================================================ */
// CACHE_NAME 是本 SW 所有预缓存与运行时缓存的唯一仓库名，当前 "maomao-v163"。
// 末尾 157 是缓存代次，不是网页或文件内容版本；与 main.js 注册地址里的 ?v=157 配套，改动时要成对递增。
const CACHE_NAME = "maomao-v163";   /* 本代缓存内容（2026-12-30 第十六轮）：全站原生 alert/confirm/prompt 迁到统一 MMDialog（alert/confirm/prompt/choice + 焦点/滚动锁/事件）；用户可见 emoji 清零并新画蜂蜜罐/卡片索引图标入 CORE；站点弹窗卡片与输入/选择样式扩展；site-icons.js v2 / site-icons.css v4；同步 main v67。2026-12-30 第十五轮：中国象棋本地 AI（xiangqi-ai.js?v=1 入 CORE）+ 五子棋/井字棋/国际象棋/围棋本地悔棋 + 大富翁/军棋/象棋本机战绩重置；同步 main v66。2026-12-30 第十四轮：大鱼吃小鱼玩法重写（统一食物链 1.2 倍、小鱼快大鱼慢、方向视野/反应延迟/冲刺疲劳/追丢放弃/每条猎物最多 2 追逐者、AI 互吃并补鱼、150 帧保护期、轻量群游），仅 games/fish.html 与相关测试/文档变更；同步 main v65。2026-12-30 第十三轮：小游戏按钮去掉自绘图标、只用网站原图标，颜色改功能语义彩色（同功能同色/不同功能不同色），版本 bump game-buttons v3 / site-icons v3 / online-client v7 / main v64。2026-12-30 第十二轮：全站按钮 token 统一、宽屏半屏修复、顶栏铺满；CORE 增加 game-buttons.css。2026-12-29 第十一轮：CORE_ASSETS 收敛为 21 项最小首屏外壳（约 0.2MB 级，不再预缓存 112 图标/34 游戏素材/25 分享卡/全站页面）；页面导航缓存优先 + 后台更新；公告立即静态+2.5s 超时刷新；Firebase/过渡/访问日志按需延迟加载；页脚贴底与重效果降级 */

// 预缓存（install 阶段就提前取回并存好）的核心资源清单。
// 每一项都是同源完整 URL，带 ?v= 的条目要跟对应页面引用版本、各资源自身版本管理保持一致；
// Cache 按完整 URL 区分条目，所以 /main.js?v=68 与旧引用 /main.js?v=24 是两个不同的键。
// cache.addAll 会逐个请求并存入当前缓存仓库；任一项失败（断网、404、跨域拒绝）整个安装会失败，
// 因此这里只列站点根目录下稳定存在的页面、样式、脚本与图标，不放大音频或外部链接。
// 清单规模核对（按本文件当前数组逐项数出）：共 30 项首屏外壳（含模板/骨架共享资源、象棋本地 AI 与 2 枚本轮补画站点图标）（首页/404/大厅 + 共享 CSS/JS + 站点图标/基础 favicon）。
// 图标、游戏美术、分享卡、其余页面不再预缓存，由运行时静态资源分支按需缓存。每一项仍必须是站点根目录真实存在的资源，
// 任一 404/版本号写错都会让整次 install 失败；发布收口 bump 某个共享资源 ?v= 时，要同步改这里的对应版本。
const CORE_ASSETS = [                      // 预缓存清单（第十一轮：收敛为最小首屏外壳 21 项，图标/游戏素材/分享卡/游戏页/博客页全部改为运行时按需缓存）
    "/",
    "/index.html",
    "/404.html",                          // 离线兜底页 & 404 实测入口
    "/games.html",                        // 游戏大厅（离线仍可打开；大厅图标/游戏素材走运行时缓存）
    "/style.css?v=46",                    // 旧弹窗/登录门/账号菜单样式（仍被首页使用）
    "/responsive.css?v=4",
    "/site-system.css?v=29",              // 共享设计系统（第十二轮：顶栏 align-items:stretch 修复 + 按钮兜底仅作用非 gt-page；第十一轮页脚贴底）
    "/site-pages.css?v=23",               // 改版页面布局
    "/site-icons.css?v=4",                // 原创图标显示层（第十三轮：页内 alert 确认键改用 --mmg-neutral-* token，悬停回退 #6446AA）
    "/site-config.js?v=11",               // 站点模式/主题 + 站长身份/过渡/访问日志的按需加载器
    "/site-shell.js?v=35",                // 共享导航 / 抽屉 / 面包屑 / 页脚 / 公告（立即静态+后台超时刷新）
    "/site-icons.js?v=2",                 // MMIcon 图标助手
    "/passkey-client.js?v=1",             // 站长通行密钥/登录方式探测/API Token 客户端（登录门与站长中心共用；不存令牌）
    "/main.js?v=68",                      // 首页交互脚本（SW 新版本提示；注册 /sw.js?v=163 由发布收口同步）
    "/gate.js?v=6",                       // 站点门禁合集（设备提示 + 反爬）
    "/games/game-template.css?v=3",      // 13 游戏页统一页面模板样式（外壳/信息卡；按钮外观已迁到 game-buttons.css）
    "/games/game-buttons.css?v=3",       // 13 游戏页统一按钮几何 + 功能语义色板（第十三轮：去自绘图标/功能分色；按需缓存）
    "/games/xiangqi-ai.js?v=1",          // 中国象棋本地 AI 引擎（第十五轮：纯前端规则 + alpha-beta，普通/困难两档；必须预缓存以便离线人机）
    "/games/game-template.js?v=1",       // 模板元数据小助手（模式标签/名称/图标回退）
    "/site-skeleton.css?v=1",             // 共享骨架屏（排行榜/联机/博客/后台/首页大厅）
    "/js/site-skeleton.js?v=1",           // 共享骨架 API（MMSkeleton）
    "/games/game-registry.js?v=1",        // 13 款游戏/分类/模式/榜单能力注册表（大厅与排行榜共用）
    "/manifest.json?v=2",                 // PWA manifest
    "/icon.png?v=2",                      // 192 站点图标（同时作首页头像）
    "/icon-192.png",
    "/icon-512.png",
    "/favicon.ico",
    "/favicon-32x32.png",
    "/assets/icons/icon-tool-honeypot.png",  // 第十六轮补画：站长工具「蜜罐看板」站点图标（被 MAP 的 🍯 命中）
    "/assets/icons/icon-ui-index.png"        // 第十六轮补画：站长工具「卡片索引 / 用户管理」站点图标（被 MAP 的 🗂️/🗂/📇 命中）
    // 不再预缓存：112 枚原创徽章（assets/icons/）、34 张游戏美术（assets/games/）、25 张分享卡（assets/share/）、
    // 其余 40+ 页面/站长后台/博客/分享/TTS 等——首次被访问时由下方静态资源分支 cache-first 写入同一缓存仓库。
];

// 安装事件：预缓存核心文件（首次安装或 SW 更新时执行）
// event 是 ExtendableEvent；waitUntil 让浏览器等待传入的 Promise 完成后再判定安装成功与否。
// 下面的箭头函数都是事件/Promise 回调：参数见各自注释，返回值交给上一步 Promise 链。
self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME)            // 打开「当前版本」的缓存包
        // ↑ 返回 Promise<Cache>：该名字的缓存仓库不存在就新建，存在就沿用。
        .then(cache => cache.addAll(CORE_ASSETS))  // 把核心文件全部拉进缓存
        // ↑ 成功时返回 undefined；缺任一资源或网络失败则 reject，导致这次安装失败。
        .then(() => self.skipWaiting())    // 跳过等待：新 SW 立即成为「活跃 SW」（不等旧页面关闭）
        // ↑ 立即跳过 waiting 阶段，不等旧页面全关；这样修复能更快生效，但也意味着新旧版本可能短暂共存，
        //   所以资源版本必须整体同步，不能只改 CACHE_NAME 却让页面继续请求旧 ?v= 的缓存副本。
    );
});

// 激活事件：只清理本站主站前缀 "maomao-" 的旧版本缓存（保留当前 CACHE_NAME；tts-web-* 等其它缓存不动）
// event 同样是 ExtendableEvent；waitUntil 让浏览器等清理旧仓库和接管页面都完成后再结束激活。
self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()                      // 列出所有缓存包名字（历史版本可能有好几个）
        // ↑ 返回 Promise<string[]>：当前 SW 可访问的全部 Cache Storage 仓库名。
        // 上面的 then 回调：参数 keys 是全部缓存仓库名的数组，返回 Promise.all(...) 的 Promise；整理列表本身无直接副作用。
        .then(keys => Promise.all(
            keys.filter(key =>
                key.startsWith("maomao-") &&  // 只清本站主站自己的缓存仓库
                key !== CACHE_NAME            // 当前版本保留
            )
            // ↑ 上面的 filter 回调：key 是仓库名。TTS 独立缓存（tts-web-v38 / tts-web-models-v7 等）
            // 和其他无关 Cache Storage 名字不以 "maomao-" 开头，全部保留，避免误删离线模型/读音数据。
            .map(key => caches.delete(key))    // 删除其余旧的主站缓存（释放空间）
            // ↑ 上面的 map 回调：对每个旧仓库调用 caches.delete，得到一组 Promise，Promise.all 一起等待。
        ))
        .then(() => self.clients.claim())  // 接管已打开页面（让页面立即受新 SW 控制）
        // ↑ clients.claim() 让当前已打开、原本仍归旧 SW 或无 SW 控制的页面也改用这个新 SW；
        //   它返回 Promise，成功后不必刷新就能受新策略控制，但页面已拿到的资源不会凭空重载。
    );
});

// fetch 事件：拦截所有同源 GET 请求，按类型分发缓存策略
// event 是 FetchEvent：event.request 是本次 Request；只有调用 event.respondWith(...) 才会由本 SW
// 提供响应，否则浏览器照常走网络。两个分支只能走一个，respondWith 后要 return，避免重复响应报错。
self.addEventListener("fetch", event => {
    const req = event.request;
    if (req.method !== "GET") return;      // 只处理 GET（POST 等直接进网络）
    // 不接管 POST 等写操作：既避免缓存/重放造成副作用，也让登录、留言、分数上报直接走网络。

    // 把原始 URL 字符串解析成 URL 对象，方便读取 origin / pathname。
    const url = new URL(req.url);
    // 只处理本站资源，第三方 API（天气/计数器）直接走网络
    // 站点来源是 SW 自身运行环境的 location.origin；跨域请求不读也不写缓存，原样交给浏览器。
    if (url.origin !== location.origin) return;
    // /sfx/ 小游戏音效（2026-12-28 接入）：<audio> 预载/播放可能带 Range；短音效不需要分段，
    // 这里忽略 Range，用“完整 URL（无 Range）”缓存整文件，并用不带 Range 的网络请求取 200 全文件。
    // 这样首次点播/预载后，9 款游戏的音效可离线播放；返回 200 全文件对浏览器播放短音效是允许的。
    // 缓存目录仍是 CACHE_NAME（maomao-*）；不把 55 个 MP3 全塞进 CORE_ASSETS，避免每次安装都预取全部。
    if (url.pathname.startsWith("/sfx/")) {
        const sfxKey = new Request(url.origin + url.pathname, { method: "GET" });
        event.respondWith(
            caches.open(CACHE_NAME).then(cache => {
                return cache.match(sfxKey).then(cached => {
                    const fetched = fetch(sfxKey).then(res => {
                        if (res && res.status === 200) {
                            const copy = res.clone();
                            return cache.put(sfxKey, copy).then(() => res);
                        }
                        return res;
                    });
                    if (cached) {
                        // 有缓存先返回完整文件，后台静默拉新写回；离线时网络失败被吞掉。
                        fetched.catch(() => {});
                        return cached;
                    }
                    return fetched.catch(() => Response.error()); // 首次且离线：静默失败，不影响游戏逻辑
                });
            })
        );
        return;
    }

    // 音频与分段请求(Range)不进缓存，避免播放/拖动进度出问题
    // Range 请求只要文件的一部分（HTTP 206），缓存半截响应会导致后续播放/拖动错乱；
    // /music/ 路径下的媒体体积大、拖动频繁，整条路径直接绕过 SW，不读不写缓存。
    if (req.headers.has("Range") || /\/music\//.test(url.pathname)) return;
    // 测速文件不进缓存：network.html 每次测速会发 3 轮独立 GET（约 12 MiB），缓存它既占 Cache Storage
    // 又不能反映真实网络（后续轮次会命中缓存），所以像 /music/ 一样直接绕过 SW，交给浏览器走网络。
    if (url.pathname === "/assets/speedtest.bin") return;

    // 页面（导航请求）：缓存优先 + 后台静默更新（2026-12-29 第十一轮，替换旧版“网络优先 + 1.2 秒竞速”）
    // 为什么改：旧版即使有缓存也要和网络赛跑 1.2 秒才回缓存，慢网/弱网下每次导航都白等 1.2 秒；
    //   现在有同页缓存就立即返回（秒开），同时后台 fetch 最新 HTML 写回缓存，下一次导航 / 版本更新提示即可见新版。
    // 首次访问没有缓存：仍然等网络（保证不会拿首页兜底冒充任意页面）；断网时才回退同页缓存 → 首页 → 404 缓存。
    if (req.mode === "navigate") {
        event.respondWith(
            caches.match(req).then(cached => {
                // fetched 是“向网络取这一页并按需写回缓存”的 Promise；无论是否先返回缓存都在后台继续跑。
                const fetched = fetch(req).then(res => {
                    if (res && res.status === 200) {
                        // 只缓存成功 200；原响应给页面，副本写入缓存；写入失败（配额/重定向等）静默忽略，不影响返回结果。
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then(cache => cache.put(req, copy)).catch(() => {});
                    }
                    return res;
                }).catch(() => null);
                if (cached) {
                    // 缓存优先：先秒回缓存；用 waitUntil 让 SW 在页面关闭前尽量把后台更新跑完。
                    // 网络失败被 catch 吞掉，缓存永远可离线使用；后台更新只写 200，不会用错误页覆盖。
                    event.waitUntil(fetched.catch(() => {}));
                    return cached;
                }
                // 首次访问没有任何同页缓存：等网络。网络失败（断网）→ 回退同页缓存（理论为空）→ 首页兜底 → 404 → 503。
                // 服务器正常返回的 404/500 不算 fetch 抛错，会原样返回，不会触发兜底。
                return fetched.then(res => {
                    if (res) return res;
                    return caches.match(req).then(hit => hit || caches.match("/index.html"))
                        .then(hit => hit || caches.match("/"))
                        .then(hit => hit || caches.match("/404.html"))
                        .then(hit => hit || new Response("<h1>离线且没有缓存</h1>", { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }));
                });
            })
        );
        // 导航分支已经调用过 respondWith，必须 return，不能继续落入下面的静态资源分支再响应一次。
        return;
    }

    // 静态资源：缓存优先，后台静默更新（stale-while-revalidate）
    // 结果：用户秒开后拿到缓存版 → 后台拉新 → 下次就是新版
    // 这里处理导航以外的全部同源 GET（脚本、样式、图片、普通数据请求等，已排除 Range 与 /music/）。
    event.respondWith(
        caches.match(req).then(cached => {
            // cached 是命中的旧响应或 undefined；fetched 是后台向网络取新版的 Promise。
            const fetched = fetch(req).then(res => {
                if (res && res.status === 200) {
                    // 同样只有 200 才覆盖写入；先 clone 再存缓存，原响应返回给本次请求。
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(req, copy)).catch(() => {});
                }
                return res;
            }).catch(() => cached);        // 离线时回退缓存
            // ↑ 网络失败（断网等）时用旧缓存兜底；如果连旧缓存都没有，就是 undefined，本次加载只能失败。
            return cached || fetched;      // 有缓存先给缓存，同时后台拉新
            // ↑ 有缓存就立刻返回它，同时上面的 fetched 没有被取消，仍会在后台执行“拉新→写回缓存”→
            //   所以用户第一次看到可能是旧副本，下一次请求同一 URL 才拿新版。这也是为什么只改文件不够：
            //   引用页的 ?v= 递增会换一个新的缓存 URL，避免先命中旧键；CACHE_NAME 递增则清空整套旧仓库。
            //   cached 为空时返回 fetched，必须等网络返回；没有缓存且离线时请求会 reject。
        })
    );
});
