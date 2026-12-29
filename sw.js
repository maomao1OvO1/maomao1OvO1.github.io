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
   【被谁加载】首页末尾 main.js 注册：navigator.serviceWorker.register("/sw.js?v=156",
   { updateViaCache: "none" })。作用域默认是 /sw.js 所在的站点根目录，即只管本站同源请求。
   注册只在安全上下文（HTTPS 或 localhost）生效；注册失败 main.js 只打印日志，不影响页面。
   【主要流程】
     1. install：打开名为 CACHE_NAME 的缓存仓库，把 CORE_ASSETS 里的核心文件全部预缓存，
        成功后 skipWaiting()，新 SW 不等旧标签页关闭就能进入激活阶段。
     2. activate：只删除本站主站前缀 "maomao-" 且不是当前 CACHE_NAME 的旧缓存仓库（保留当前仓库，
       以及 TTS 的 tts-web-* 等其它无关 Cache Storage），再 clients.claim() 接管已开页面。
     3. fetch：同源 GET 分两类——页面导航“网络优先，1.2 秒等不到就先给缓存”；
        静态资源“缓存优先，后台静默拉新（stale-while-revalidate）”。
        POST 等非 GET、跨域请求、带 Range 的请求和 /music/ 路径直接放行给网络。
   【?v= 与 CACHE_NAME 为什么必须一起递增】
     - Cache Storage 的键是完整请求 URL（含 ?v= 查询参数）。本文件对静态资源先按 URL 命中缓存；
       只改服务器文件而不改引用页的 ?v=，旧 URL 仍会先返回旧副本，用户要等后台更新或强刷才见新版。
       所以改了某个 JS/CSS 要递增“引用页”所写的 ?v=；改 site-shell.js、main.js 等也同理。
     - CACHE_NAME 是本 SW 的缓存仓库版本。递增它（例如 v114→v115）后，新 SW 的 install 会打开新仓库，
       activate 会删旧仓库，旧 URL/旧清单整体作废并重新预缓存 CORE_ASSETS。
     - 注册 URL 的 /sw.js?v=156 与 CACHE_NAME "maomao-v156" 配套维护；CORE_ASSETS 里各资源的 ?v=
       也要与该资源在页面里的引用版本一致。updateViaCache:"none" 只为绕过 Cloudflare 对 sw.js
       最长 4 小时的 HTTP 边缘缓存（站点曾踩坑）；它不能代替上述版本递增，也不自动刷新缓存仓库。
   【修改注意点】改注释不改缓存版本；改资源/策略时才递增 CACHE_NAME、?v= 与清单条目。
     以后修改核心资源/策略时：同步改引用页 ?v=、CORE_ASSETS 条目版本和 CACHE_NAME；发布后要实际
     回归首次访问、二次访问、断网/慢网与旧版本升级。不要往 CORE_ASSETS 塞大音频、第三方地址或
     可能 404 的路径——cache.addAll 只要有一项失败就会让安装失败。不要缓存 POST、跨域或分段响应。
   ============================================================================ */
// CACHE_NAME 是本 SW 所有预缓存与运行时缓存的唯一仓库名，当前 "maomao-v156"。
// 末尾 145 是缓存代次，不是网页或文件内容版本；与 main.js 注册地址里的 ?v=145 配套，改动时要成对递增。
const CACHE_NAME = "maomao-v156";   /* 本代缓存内容（2026-12-29 第十轮）：统一游戏注册表 games/game-registry.js（13 款/3 分类/模式/榜单能力；大厅分区块+筛选+徽章、排行榜双 tab 重做、report/admin/allplayers/联机共用）；统一展示名（飞行棋/国际象棋/大鱼吃小鱼/打字测试/中国象棋/军旗/井字棋（消失版））；13 游戏页统一外壳与弹窗/焦点修复；report.js v8、online-client.js v4、game-layout.css v3、game-ui.js v3、main.js v61（注册 /sw.js?v=156）；保留上轮朋友链接仅首页、13 游戏修复、星屑小站/图标/站长徽章/后台/博客/欢迎彩蛋 */

// 预缓存（install 阶段就提前取回并存好）的核心资源清单。
// 每一项都是同源完整 URL，带 ?v= 的条目要跟对应页面引用版本、各资源自身版本管理保持一致；
// Cache 按完整 URL 区分条目，所以 /main.js?v=61 与旧引用 /main.js?v=24 是两个不同的键。
// cache.addAll 会逐个请求并存入当前缓存仓库；任一项失败（断网、404、跨域拒绝）整个安装会失败，
// 因此这里只列站点根目录下稳定存在的页面、样式、脚本与图标，不放大音频或外部链接。
// 清单规模核对（按本文件当前数组逐项数出）：共 244 项 = 112 枚原创界面图标（assets/icons/）
// + 34 张游戏原创素材（贪吃蛇 18 张 + 大鱼吃小鱼 16 张）+ 98 个页面/样式/脚本/分享卡/站点图标等其他资源。
// 这个总数只是帮助读者理解清单大小，不是代码常量；以后增删条目或图标后请重新核对这里的数字，
// 并保持每一项在站点根目录真实存在（路径或 ?v= 写错就会让整次 install 失败）。
const CORE_ASSETS = [                      // 预缓存清单：首页 + 新版共享外壳资源 + 关键兜底页
    "/",
    "/index.html",
    "/style.css?v=46",                    // 旧弹窗/登录门/账号菜单样式（仍被首页使用）
    "/responsive.css?v=4",
    "/site-system.css?v=27",              // 新版设计系统（框架 / 深色 token / 焦点态）
    "/site-pages.css?v=23",               // 改版页面布局（第六轮新增开发者入口、排行榜总览、Key 提示等）
    "/site-config.js?v=10",
    "/js/mm-transitions.js?v=4",          // 全站过渡核心脚本（由 site-config.js 下发；含原生 VT 检测与回退）
    "/site-shell.js?v=34",                // 共享导航 / 抽屉 / 面包屑 / 页脚（第九轮：朋友站链接仅首页页脚）
    "/visit-log.js?v=1",                  // 全站公开页面静默访问日志（site-config 动态加载；后台页面不加载）
    "/main.js?v=61",                    // 首页交互脚本（含 SW 新版本提示；注册版本同步到 156）
    "/site-icons.css?v=1",              // 第二阶段：全站原创图标显示层（陶牌尺寸/旧容器适配/提示框亮暗）
    "/site-icons.js?v=1",               // 第二阶段：MMIcon 图标助手、动态状态换图、原生 alert 的图标提示层
    "/tokens.js?v=4",                   // API 余额提示（第二阶段：加载/成功/失败换原创徽章）
    "/manifest.json?v=2",                 // PWA manifest（第六轮：星屑小站 + 新紫色星芒图标）
    "/icon.png?v=2",                      // 192 站点图标（同时作首页头像）
    "/icon-1024.png",                     // 1024 自绘源图（紫色星芒）
    "/icon-192.png",
    "/icon-512.png",
    "/icon-maskable-192.png",
    "/icon-maskable-512.png",
    "/favicon.ico",
    "/favicon-32x32.png",
    "/favicon-48x48.png",
    "/favicon-64x64.png",
    "/apple-touch-icon.png",
    "/gate.js?v=6",                      // 站点门禁合集（设备提示 + 反爬）
    "/owner/owner.css?v=7",              // 站长中心样式（总览/导航/编辑器/移动端重做）
    "/owner/owner.js?v=17",               // 站长中心交互（总览四卡/统一导航/编辑器徽章/留言内嵌/访问记录标签）
    "/owner/owner-admin.css?v=5",        // 站长中心与旧 5 个管理页的统一后台皮肤（第六轮：按钮规则限定 main，不污染公告条/顶栏）
    "/owner/owner-nav.js?v=4",           // 站长后台统一主导航（仅真实站长渲染；留言/蜜罐/访问记录三栏真实未读角标）
    "/owner/visit-log.js?v=3",           // 访问记录共用组件（v3 成功加载记访问已读；v2 风险/安全概览/IP 详情；仅真站长请求）
    "/owner/visit-log.css?v=2",          // 访问记录共用样式（v2 风险/安全概览/IP 弹层）
    "/js/score-feedback.css?v=1",        // 全站统一成绩提示面板样式（report.js 动态注入）
    "/js/score-feedback.js?v=1",         // 全站统一成绩提示面板脚本
    "/games/report.js?v=8",              // 成绩上报（登录门槛/队列修复/统一提示/失败重试；v7 懒订阅 MMOwner，页面加载不自动加载 Firebase）
    "/js/game-sfx.js?v=3",               // 9 款小游戏共享音效播放器（首次手势解锁/共享静音/静音开关自动绑定；2026-12-28 接入）
    "/js/online-client.js?v=4",          // 8 款联机共享客户端（第五轮双入口/游客零Firebase/大厅/对局条/轮询；第六轮站长徽章）
    "/js/online-login.js?v=1",           // 首页账号登录回跳（onlineLogin=1 → onlineAccount=1；2026-12-29）
    "/games/game-layout.css?v=3",        // 13 款小游戏统一外壳/弹窗/关闭 X 样式（2026-12-29 第二阶段）
    "/games/game-ui.js?v=3",             // 13 款小游戏共享外壳增强（关闭 X/操作组/弹窗，非业务逻辑）
    "/games/game-registry.js?v=1",        // 第十轮：13 款游戏/分类/模式/榜单能力唯一注册表（大厅/排行榜/上报/管理/联机共用；UMD）
    "/games/tictactoe.html",             // 井字棋（消失版）游戏页
    "/games/tictactoe-rules.js?v=1",     // 井字棋纯规则与 AI 模块（页面/Node 测试共用）
    "/games/airplane.html",              // 飞行棋（2–4 人经典飞行棋；本地+联机；2026-12-29）
    "/games/airplane-rules.js?v=1",          // 飞行棋纯规则模块（页面/Node/联机后端共用）
    "/games/monopoly.html",              // 大富翁（2–8 人经典地产经营；本地+联机；2026-12-29）
    "/games/monopoly-rules.js?v=1",          // 大富翁纯规则模块
    "/games/junqi.html",                 // 军旗（2 人陆战棋；本地明棋/暗棋+联机；2026-12-29）
    "/games/junqi-rules.js?v=1",             // 军旗纯规则模块
    "/games/xiangqi.html",               // 中国象棋（2 人；本地+联机；2026-12-29）
    "/games/xiangqi-rules.js?v=1",           // 中国象棋纯规则模块
    "/share.css?v=3",                    // 统一分享面板样式（site-shell 按需加载）
    "/share.js?v=3",                     // 统一分享面板脚本（按需加载）
    "/share-lazy.js?v=2",               // 分享面板懒加载器（TTS/太阳系/塔防等无 site-shell 页面用）
    "/blog/blog.css?v=6",                // 博客样式（时间/排序/站长快捷按钮）
    "/blog/blog-time.js?v=2",            // 博客时间解析与阅读时长唯一实现
    "/blog/blog.js?v=6",                 // 博客筛选 + 排序 + 刷新钩子
    "/blog/dynamic.js?v=9",              // Firestore 动态文章读取
    "/blog/blog-admin.js?v=3",           // 站长博客快捷操作（按需加载 Auth）
    "/owner-welcome.css?v=2",            // 站长登录欢迎动画样式（第六轮：星屑软陶+毛玻璃小卡片）
    "/js/owner-welcome.js?v=3",          // 站长登录欢迎动画触发模块（第六轮样式重做）
    "/ab-blocked.html",
    "/device-blocked.html",
    "/why-blocked.html",
    "/why-blocked-apple.html",
    "/construction.html",                // 线上构造模式兜底页
    "/404.html",
    "/games.html",
    "/games/ranking.html",
    "/music.html",
    "/photo.html",
    "/video.html",
    "/hardware-lab/index.html",
    // 当前全部 112 枚原创「星屑软陶徽章」（原版 107 + 2026-12-29 新增 5：井字棋/飞行棋/大富翁/军旗/中国象棋）；首页/硬件/游戏离线也能显示同一套 PNG，不回落系统 emoji。
    "/assets/icons/icon-account-user.png",
    "/assets/icons/icon-drink-coffee.png",
    "/assets/icons/icon-drink-tea.png",
    "/assets/icons/icon-feature-home.png",
    "/assets/icons/icon-feature-lab.png",
    "/assets/icons/icon-feature-planet.png",
    "/assets/icons/icon-feature-toolbox.png",
    "/assets/icons/icon-feature-tower.png",
    "/assets/icons/icon-feature-voice.png",
    "/assets/icons/icon-game-chess.png",
    "/assets/icons/icon-game-fish.png",
    "/assets/icons/icon-game-gamepad.png",
    "/assets/icons/icon-game-go.png",
    "/assets/icons/icon-game-tictactoe.png",  // 井字棋专属图标（2026-12-29 从五子棋图标拆出）
    "/assets/icons/icon-game-airplane.png",   // 飞行棋（2026-12-29）
    "/assets/icons/icon-game-monopoly.png",   // 大富翁（2026-12-29）
    "/assets/icons/icon-game-junqi.png",      // 军旗（2026-12-29）
    "/assets/icons/icon-game-xiangqi.png",    // 中国象棋（2026-12-29）
    "/assets/icons/icon-game-gomoku.png",
    "/assets/icons/icon-game-guess.png",
    "/assets/icons/icon-game-merge.png",
    "/assets/icons/icon-game-snake.png",
    "/assets/icons/icon-game-typing.png",
    "/assets/icons/icon-hw-audio.png",
    "/assets/icons/icon-hw-battery.png",
    "/assets/icons/icon-hw-cpu.png",
    "/assets/icons/icon-hw-film.png",
    "/assets/icons/icon-hw-flashlight.png",
    "/assets/icons/icon-hw-latency.png",
    "/assets/icons/icon-hw-measure.png",
    "/assets/icons/icon-hw-network.png",
    "/assets/icons/icon-hw-palette.png",
    "/assets/icons/icon-hw-screen.png",
    "/assets/icons/icon-hw-sensors.png",
    "/assets/icons/icon-hw-speed.png",
    "/assets/icons/icon-hw-stats.png",
    "/assets/icons/icon-hw-storage.png",
    "/assets/icons/icon-hw-thread.png",
    "/assets/icons/icon-hw-touch.png",
    "/assets/icons/icon-hw-vibration.png",
    "/assets/icons/icon-hw-waveform.png",
    "/assets/icons/icon-hw-wireless.png",
    "/assets/icons/icon-mail-envelope.png",
    "/assets/icons/icon-media-camera.png",
    "/assets/icons/icon-media-clapper.png",
    "/assets/icons/icon-media-music.png",
    "/assets/icons/icon-mood-dizzy.png",
    "/assets/icons/icon-mood-sad.png",
    "/assets/icons/icon-mood-smile.png",
    "/assets/icons/icon-mood-yummy.png",
    "/assets/icons/icon-privacy-dna.png",
    "/assets/icons/icon-privacy-lock.png",
    "/assets/icons/icon-privacy-unlock.png",
    "/assets/icons/icon-rank-crown.png",
    "/assets/icons/icon-rank-medal-bronze.png",
    "/assets/icons/icon-rank-medal-generic.png",
    "/assets/icons/icon-rank-medal-gold.png",
    "/assets/icons/icon-rank-medal-silver.png",
    "/assets/icons/icon-rank-trophy.png",
    "/assets/icons/icon-stat-visitors.png",
    "/assets/icons/icon-status-celebrate.png",
    "/assets/icons/icon-status-dot-green.png",
    "/assets/icons/icon-status-dot-orange.png",
    "/assets/icons/icon-status-dot-red.png",
    "/assets/icons/icon-status-dot-yellow.png",
    "/assets/icons/icon-status-error.png",
    "/assets/icons/icon-status-handshake.png",
    "/assets/icons/icon-status-info.png",
    "/assets/icons/icon-status-loading.png",
    "/assets/icons/icon-status-stop.png",
    "/assets/icons/icon-status-success.png",
    "/assets/icons/icon-status-warning.png",
    "/assets/icons/icon-theme-moon.png",
    "/assets/icons/icon-theme-sun.png",
    "/assets/icons/icon-tool-api-key.png",
    "/assets/icons/icon-tool-weather.png",
    "/assets/icons/icon-ui-bell.png",
    "/assets/icons/icon-ui-broom.png",
    "/assets/icons/icon-ui-clipboard.png",
    "/assets/icons/icon-ui-download.png",
    "/assets/icons/icon-ui-flag.png",
    "/assets/icons/icon-ui-flame.png",
    "/assets/icons/icon-ui-folder.png",
    "/assets/icons/icon-ui-fullscreen.png",
    "/assets/icons/icon-ui-heart.png",
    "/assets/icons/icon-ui-help.png",
    "/assets/icons/icon-ui-link.png",
    "/assets/icons/icon-ui-location.png",
    "/assets/icons/icon-ui-message.png",
    "/assets/icons/icon-ui-mouse.png",
    "/assets/icons/icon-ui-pause.png",
    "/assets/icons/icon-ui-play.png",
    "/assets/icons/icon-ui-plug.png",
    "/assets/icons/icon-ui-recycle.png",
    "/assets/icons/icon-ui-refresh.png",
    "/assets/icons/icon-ui-robot.png",
    "/assets/icons/icon-ui-rocket.png",
    "/assets/icons/icon-ui-search.png",
    "/assets/icons/icon-ui-settings.png",
    "/assets/icons/icon-ui-sliders.png",
    "/assets/icons/icon-ui-stopwatch.png",
    "/assets/icons/icon-ui-target.png",
    "/assets/icons/icon-ui-wrench.png",
    "/assets/icons/icon-weather-cloud.png",
    "/assets/icons/icon-weather-drizzle.png",
    "/assets/icons/icon-weather-fog.png",
    "/assets/icons/icon-weather-humidity.png",
    "/assets/icons/icon-weather-ice.png",
    "/assets/icons/icon-weather-rain.png",
    "/assets/icons/icon-weather-snow.png",
    "/assets/icons/icon-weather-storm.png",
    "/assets/icons/icon-weather-temperature.png",
    // 游戏原创美术：贪吃蛇 18 张（棋盘亮/暗 + 四向蛇头 + 直身 + 四向转弯 + 四向尾巴 + 食物 + 关节圆盖 joint.png），
    // 全部来自 scripts/generate_snake_assets.py 的 Pillow 原创几何绘制；2026-12-29 起蛇身改为 Canvas 连续软陶管、头素材去脖子，
    // 2026-12-29 第二阶段：蛇头 4 张 + 果实去圆环/三角改为 ?v=3，其余 13 张保持 ?v=2；joint/body/bend/tail 仍作兼容占位。
    "/assets/games/snake/board_light.png?v=2",
    "/assets/games/snake/board_dark.png?v=2",
    "/assets/games/snake/head_up.png?v=3",
    "/assets/games/snake/head_down.png?v=3",
    "/assets/games/snake/head_left.png?v=3",
    "/assets/games/snake/head_right.png?v=3",
    "/assets/games/snake/body_h.png?v=2",
    "/assets/games/snake/body_v.png?v=2",
    "/assets/games/snake/bend_ur.png?v=2",
    "/assets/games/snake/bend_rd.png?v=2",
    "/assets/games/snake/bend_dl.png?v=2",
    "/assets/games/snake/bend_lu.png?v=2",
    "/assets/games/snake/tail_up.png?v=2",
    "/assets/games/snake/tail_down.png?v=2",
    "/assets/games/snake/tail_left.png?v=2",
    "/assets/games/snake/tail_right.png?v=2",
    "/assets/games/snake/food.png?v=3",
    // 游戏原创美术：大鱼吃小鱼 16 张（玩家鱼 + 13 条 AI 鱼 + 亮/暗背景 + 气泡），
    // 全部来自 scripts/generate_fish_assets.py；?v=2 与 games/fish.html 的 ASSET_VERSION 一致。
    "/assets/games/fish/fish_player.png?v=2",
    "/assets/games/fish/fish_small_mint.png?v=2",
    "/assets/games/fish/fish_small_sky.png?v=2",
    "/assets/games/fish/fish_medium_apricot.png?v=2",
    "/assets/games/fish/fish_medium_orchid.png?v=2",
    "/assets/games/fish/fish_large_berry.png?v=2",
    "/assets/games/fish/fish_large_grape.png?v=2",
    "/assets/games/fish/fish_small_lemon.png?v=2",
    "/assets/games/fish/fish_small_coral.png?v=2",
    "/assets/games/fish/fish_medium_jade.png?v=2",
    "/assets/games/fish/fish_medium_cobalt.png?v=2",
    "/assets/games/fish/fish_large_ember.png?v=2",
    "/assets/games/fish/fish_large_tide.png?v=2",
    "/assets/games/fish/bg_light.png?v=2",
    "/assets/games/fish/bg_dark.png?v=2",
    "/assets/games/fish/bubble.png?v=2",
    // 贪吃蛇第 18 张素材（关节圆盖 joint.png，?v=2；2026-12-29 起仅兼容占位，不再上屏）
    "/assets/games/snake/joint.png?v=2",
    // 分享卡：25 张 1200×630 原创 PNG（scripts/generate_share_cards.py 生成；og:<key> 与页面 meta 引用一致）
    "/assets/share/og-home.png?v=2",
    "/assets/share/og-blog.png?v=2",
    "/assets/share/og-blog-post.png?v=2",
    "/assets/share/og-games.png?v=2",
    "/assets/share/og-ranking.png?v=2",
    "/assets/share/og-hardware.png?v=2",
    "/assets/share/og-tts.png?v=2",
    "/assets/share/og-snake.png?v=2",
    "/assets/share/og-fish.png?v=2",
    "/assets/share/og-2048.png?v=2",
    "/assets/share/og-gomoku.png?v=2",
    "/assets/share/og-tictactoe.png?v=3",
    "/assets/share/og-go.png?v=2",
    "/assets/share/og-chess.png?v=2",
    "/assets/share/og-guess.png?v=2",
    "/assets/share/og-typing.png?v=2",
    "/assets/share/og-td.png?v=3",
    "/assets/share/og-orbit.png?v=2",
    "/assets/share/og-solar.png?v=2",
    "/assets/share/og-music.png?v=2",
    "/assets/share/og-photo.png?v=2",
    "/assets/share/og-airplane.png?v=1",
    "/assets/share/og-monopoly.png?v=1",
    "/assets/share/og-junqi.png?v=1",
    "/assets/share/og-xiangqi.png?v=1"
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

    // 页面（导航请求）：网络优先 + 1.2 秒超时兜底缓存（2026-09-14 改）
    // 为什么这么改：原来是纯 network-first，慢网下每次打开都要干等网络回来（白屏 2~6 秒）；
    //   纯 cache-first 又会让人「改完网站自己看不到新版」。折中方案 = 给网络 1.2 秒：
    //     · 网速正常 → 直接拿到最新页面（改完刷新即见）
    //     · 网络很慢/断了 → 1.2 秒后先给缓存把页面显示出来，后台继续拉最新并写回缓存
    if (req.mode === "navigate") {
        // 只有浏览器加载 HTML 文档（地址栏跳转、刷新、点链接）时 mode 才是 navigate；
        // 普通 fetch/XHR、图片、脚本属于下面的静态资源分支。caches.match 返回命中的 Response 或 undefined。
        event.respondWith(
            caches.match(req).then(cached => {
                // fetched 是“向网络取这一页并按需写回缓存”的 Promise，后面无论快慢都会继续执行。
                const fetched = fetch(req).then(res => {
                    if (res && res.status === 200) {
                        // 只缓存成功的 200；res.clone() 复制一份，因为响应体只能被消费一次：
                        // 原响应给页面，副本放进缓存；404/500 不写入，避免把错误页当正常页固化。
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
                    }
                    return res;
                }).catch(() => cached || caches.match("/index.html")); // 离线兜底
                // ↑ catch 只在网络请求抛错（如断网、DNS 失败）时运行：优先回退同页旧缓存，再退首页缓存。
                //   注意服务器正常返回的 404/500 不算抛错，会原样返回，不会触发这里的回退。
                if (!cached) return fetched;                // 首次访问没缓存，只能等网络
                // ↑ 没有任何同页缓存时直接等网络，不参与下面的 1.2 秒竞速；fetch 的 catch 里还可能兜底首页。
                return Promise.race([
                    fetched,                                // 网速快 → 用最新
                    new Promise(resolve => setTimeout(() => resolve(cached), 1200)) // 慢 → 先给缓存
                ]);
                // ↑ Promise.race 取最先落定的结果：网络 1.2 秒内成功就用最新的（并会触发写回缓存）；
                //   超过 1.2 秒或网络挂起，就先返回旧缓存让用户看到内容。1200ms 是折中阈值，不是取消网络：
                //   fetched 仍在后台继续，拿回 200 后照常更新 CACHE_NAME，下次导航即可看到新版。
                //   计时 Promise 的两个箭头回调（executor 的 resolve 与 setTimeout 回调）到点用旧缓存落定结果；
                //   计时器无需手动清除，即使网络先赢，到点时 resolve 的值也会被 race 忽略。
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
                    caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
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
