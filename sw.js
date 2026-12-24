// ===== sw.js —— Service Worker（网站离线缓存 + 更新策略） =====
// 作用：让「毛毛的个人主页」支持离线打开、加速静态资源加载，并控制更新节奏。
// 工作流程：浏览器先加载本文件注册 SW → install(预缓存核心文件) → activate(清理旧缓存) → fetch(拦截所有请求按策略分发)
// ⚠️ 重要：每次修改了 style.css / main.js 等核心文件，必须把 CACHE_NAME 版本号 +1（如 v25→v26），
//    否则用户浏览器里旧缓存的资源不会被替换（这就是本站「改文件必须 bump 版本号」的由来）。

const CACHE_NAME = "maomao-v107";   /* 2026-12-25 未授权音频/封面移出 + 音乐说明/播放器更新，旧缓存作废 */

const CORE_ASSETS = [                      // 预缓存清单：首页 + 新版共享外壳资源 + 关键兜底页
    "/",
    "/index.html",
    "/style.css?v=43",                    // 旧弹窗/登录门/账号菜单样式（仍被首页使用）
    "/responsive.css?v=3",
    "/site-system.css?v=17",              // 新版设计系统（框架 / 深色 token / 焦点态）
    "/site-pages.css?v=17",               // 改版页面布局
    "/site-config.js?v=3",                   // 施工开关 + 主题早期恢复 + 自动加载设计系统
    "/site-shell.js?v=14",                // 共享导航 / 抽屉 / 面包屑 / 页脚
    "/player.js?v=8",
    "/main.js?v=13",
    "/tokens.js",
    "/manifest.json",
    "/icon.png",
    "/gate.js?v=6",                      // 站点门禁合集（设备提示 + 反爬）
    "/owner/owner.css?v=2",              // 站长中心样式（2026-12-24 重做 + 时间输入）
    "/owner/owner.js?v=5",               // 站长中心交互（日期+时间 / 保存修改 / 自动打开）
    "/blog/blog.css?v=4",                // 博客样式（时间/排序/站长快捷按钮）
    "/blog/blog-time.js?v=2",            // 博客时间解析与阅读时长唯一实现
    "/blog/blog.js?v=3",                 // 博客筛选 + 排序 + 刷新钩子
    "/blog/dynamic.js?v=4",              // Firestore 动态文章读取
    "/blog/blog-admin.js?v=2",           // 站长博客快捷操作（按需加载 Auth）
    "/owner-welcome.css?v=1",            // 站长登录欢迎动画样式
    "/js/owner-welcome.js?v=1",          // 站长登录欢迎动画触发模块
    "/ab-blocked.html",
    "/device-blocked.html",
    "/why-blocked.html",
    "/why-blocked-apple.html",
    "/construction.html",                // 线上构造模式兜底页
    "/404.html",
    "/maomao.jpg",
    "/games.html",
    "/games/ranking.html",
    "/music.html",
    "/photo.html",
    "/video.html",
    "/hardware-lab/index.html"
];

// 安装事件：预缓存核心文件（首次安装或 SW 更新时执行）
self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME)            // 打开「当前版本」的缓存包
        .then(cache => cache.addAll(CORE_ASSETS))  // 把核心文件全部拉进缓存
        .then(() => self.skipWaiting())    // 跳过等待：新 SW 立即成为「活跃 SW」（不等旧页面关闭）
    );
});

// 激活事件：清理旧版本缓存（只保留当前 CACHE_NAME 的包，其余全删）
self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()                      // 列出所有缓存包名字（历史版本可能有好几个）
        .then(keys => Promise.all(
            keys.filter(key => key !== CACHE_NAME)  // 只留当前版本
            .map(key => caches.delete(key))        // 其余全部删除（释放空间）
        ))
        .then(() => self.clients.claim())  // 接管已打开页面（让页面立即受新 SW 控制）
    );
});

// fetch 事件：拦截所有同源 GET 请求，按类型分发缓存策略
self.addEventListener("fetch", event => {
    const req = event.request;
    if (req.method !== "GET") return;      // 只处理 GET（POST 等直接进网络）

    const url = new URL(req.url);
    // 只处理本站资源，第三方 API（天气/计数器）直接走网络
    if (url.origin !== location.origin) return;
    // 音频与分段请求(Range)不进缓存，避免播放/拖动进度出问题
    if (req.headers.has("Range") || /\/music\//.test(url.pathname)) return;

    // 页面（导航请求）：网络优先 + 1.2 秒超时兜底缓存（2026-09-14 改）
    // 为什么这么改：原来是纯 network-first，慢网下每次打开都要干等网络回来（白屏 2~6 秒）；
    //   纯 cache-first 又会让人「改完网站自己看不到新版」。折中方案 = 给网络 1.2 秒：
    //     · 网速正常 → 直接拿到最新页面（改完刷新即见）
    //     · 网络很慢/断了 → 1.2 秒后先给缓存把页面显示出来，后台继续拉最新并写回缓存
    if (req.mode === "navigate") {
        event.respondWith(
            caches.match(req).then(cached => {
                const fetched = fetch(req).then(res => {
                    if (res && res.status === 200) {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
                    }
                    return res;
                }).catch(() => cached || caches.match("/index.html")); // 离线兜底
                if (!cached) return fetched;                // 首次访问没缓存，只能等网络
                return Promise.race([
                    fetched,                                // 网速快 → 用最新
                    new Promise(resolve => setTimeout(() => resolve(cached), 1200)) // 慢 → 先给缓存
                ]);
            })
        );
        return;
    }

    // 静态资源：缓存优先，后台静默更新（stale-while-revalidate）
    // 结果：用户秒开后拿到缓存版 → 后台拉新 → 下次就是新版
    event.respondWith(
        caches.match(req).then(cached => {
            const fetched = fetch(req).then(res => {
                if (res && res.status === 200) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
                }
                return res;
            }).catch(() => cached);        // 离线时回退缓存
            return cached || fetched;      // 有缓存先给缓存，同时后台拉新
        })
    );
});
