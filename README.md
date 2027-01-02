<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:7c5cbf,100:2b1b4d&height=210&section=header&text=%E6%98%9F%E5%B1%91%E5%B0%8F%E7%AB%99&fontSize=58&fontColor=ffffff&animation=fadeIn" width="100%" alt="星屑小站" />

<img src="assets/readme-tagline.svg" width="780" alt="一句话介绍" />

> **星屑小站**（原「毛毛的个人主页」/「毛毛的网站」，域名 `maomaowang.top`）—— 2026-12-29 起站点显示名统一为「星屑小站」。

🧰 **工具站**：[Baigong · 工具袋](https://tools.maomaowang.top/) —— 61 个在浏览器里跑完的在线小工具，文件不上传、不用注册，中 / 英 / 日三语。

📝 **现在去逛**　[🏠 主站](https://maomaowang.top/) ｜ [📝 博客](https://maomaowang.top/blog/) ｜ [🛠 站长中心](https://maomaowang.top/owner/) ｜ [🗼 玩《共鸣之塔》](https://maomaowang.top/maomao-td/source/game.html) ｜ [🎮 游戏大厅](https://maomaowang.top/games.html) ｜ [🏆 排行榜](https://maomaowang.top/games/ranking.html) ｜ [📱 硬件测试](https://maomaowang.top/hardware-lab/) ｜ [🔊 声库实验室](https://maomaowang.top/tts-web/)

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)
![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-222222?style=for-the-badge&logo=githubpages&logoColor=white)

![Website](https://img.shields.io/website?url=https%3A%2F%2Fmaomaowang.top&label=%E5%9C%A8%E7%BA%BF%E4%B8%BB%E7%AB%99&up_message=%E6%AD%A3%E5%B8%B8&down_message=%E6%8C%82%E4%BA%86&style=flat-square)
![小游戏](https://img.shields.io/badge/%E5%B0%8F%E6%B8%B8%E6%88%8F-13%20%E6%AC%BE-ff69b4?style=flat-square)
![原创塔防](https://img.shields.io/badge/%E5%8E%9F%E5%88%9B-%E5%85%B1%E9%B8%A3%E4%B9%8B%E5%A1%94-9b59b6?style=flat-square)
![Last commit](https://img.shields.io/github/last-commit/maomao1OvO1/maomao1OvO1.github.io?style=flat-square&color=success)
[![License: code MIT only](https://img.shields.io/badge/license-code%20MIT%20only-7C5CBF?style=flat-square)](./NOTICE.md)

🔗 **主站**：https://maomaowang.top ｜ **GitHub Pages 地址**：`maomao1ovo1.github.io`（301 跳转到主站）｜ **许可**：[代码 MIT](./LICENSE)（仅站长原创代码、文档与自有素材；`music/` 与 Dizzylab 链接/徽章、头像/favicon 同人图及第三方资源不适用，详见 [NOTICE.md](./NOTICE.md)）

</div>

---

## 🧭 这是什么站

**毛毛的个人网站**（站长毛毛，GitHub [@maomao1OvO1](https://github.com/maomao1OvO1)），在线地址 **https://maomaowang.top**。从界面、代码、测试到部署和文档都由一个人完成，是一个把想法做成真能用的东西的小站。

打开就能看到 / 玩到的主要东西（按当前代码实际）：

- **原创塔防《共鸣之塔》**（已迁到独立开源仓库 [`maomao-td`](https://github.com/maomao1OvO1/maomao-td)）：元素共鸣、9 座塔、91 种共鸣、强化卡、无尽模式、每日挑战、图鉴与教学；纯 Canvas 绘制、零外部图片/音频素材，网页直接玩，也可下载安卓 APK。
- **13 款小游戏（第十一轮：全部统一到中国象棋标准模板）**：原 9 款 2048、贪吃蛇、大鱼吃小鱼、打字测试、猜数字、五子棋、国际象棋、围棋、井字棋（消失版）仍全部接入在线排行榜（Firestore）；大厅按 **棋类对弈 6 / 桌面聚会 2 / 休闲单机 5** 分类与真实模式徽章展示，排行榜分「本地成绩 / 联机胜场」双 tab（飞行棋/大富翁/军旗/中国象棋不接榜）；统一注册表 `games/game-registry.js`；井字棋每人最多同时留 3 颗，下第 4 颗时自己最早的一颗立即消失，移除后再用最终盘面判三连，同一局面（棋盘 + 轮次 + 双方落子顺序）第 3 次出现判和棋。2026-12-28 起原 9 款全部接入「星屑软陶」原创合成音效（55 个原创 MP3，共享播放器/静音开关，默认开声但首次用户手势后才解锁；贪吃蛇旧 WebAudio 合成音已整套移除），并修正排行榜只统计真人获胜：国际象棋/五子棋/围棋只上报人机玩家胜与各自保留的双人口径，AI 胜/和棋不上报，详见 [`docs/游戏音效与真人口径.md`](./docs/游戏音效与真人口径.md)。2026-12-29 新增 4 款：**飞行棋**（2–4 人）、**大富翁**（2–8 人）、**军旗**（2 人暗棋）、**中国象棋**（2 人），均支持本地同屏 + 联机；规则是通行经典玩法（不是本站原创玩法）、美术自创，**不接排行榜、不加载 `games/report.js`、不调 `reportScore`/不写 `scores`**，本地键独立（`airplane_local_stats_v1`、`monopoly_settings_v1`/`monopoly_records_v1`（对局不持久，刷新重开）、`junqi_stats_v1`、`xiangqi_stats_v1`/`xiangqi_hints_v1`）；新 4 款也使用共享音效播放器；2026-12-29 第二阶段起拥有各自专属原创合成音效（`sfx/{airplane,monopoly,junqi,xiangqi}/` 共 **38 个**，旧 55 个未变，合计 **93 个** MP3，旧事件不再被新 4 款复用）。原 9 款游戏内美术在第二阶段统一按第一版「星屑软陶」重做（旧 107 徽章、Logo、头像与 25 张分享卡不改）；13 页共用 `games/game-layout.css` + `games/game-ui.js` 统一外壳、44px 按钮、弹窗关闭 X 与静音开关；大富翁购买待办/8 玩家棋子与贪吃蛇蛇头/果实修复见最近更新。**8 款联机**（新 4 款 + 国际象棋/五子棋/围棋/井字棋）：免登录游客 + Firebase 账号双入口（游客全程不加载 Firebase），房间、骰子/牌堆/暗棋身份等由 `maomao-admin-api` 服务端权威；联机对局不接本地排行榜、不写 `scores`、不写本地战绩；账号登录联机另有独立「联机胜场」榜（仅 4 款棋类的真实账号、游客永不上榜、新 4 款不接、围棋只记服务端确认胜场），详见 [`docs/联机游戏说明.md`](./docs/联机游戏说明.md)。另有不在大厅卡片里的独立小游戏《星轨 · 引力弹弓》（`games/orbit.html`，可直达）。
- **硬件 / 摄像头测试**：在浏览器里检测摄像头、麦克风、屏幕、电池、网络、传感器、手柄、触摸、手电筒等设备能力，数据只在本机计算，不上传、不保存。
- **网页 TTS**：`/tts-web/` 用 sherpa-onnx WASM + MeloTTS 在浏览器本地合成，文字不上传；模型外置，首次下载约 170MB。
- **博客与站长中心**：博客默认发布为 Firestore 在线文章（`/owner/` 可编辑、改时间、取消发布/删除）；静态 Markdown 仅在站长明确要求做 SEO 时使用。`/owner/` 是站长专属工作台。
- **自写自托管的小部件与内容**：AI 余额查询盒（Key 只在浏览器里）、天气、随机语录、留言箱、音乐收藏（dizzylab 外链）、相册、太阳系 3D、站长登录欢迎动画。
- **访问日志与安全看板（2026-12-28，v2）**：所有公开页面（含游戏、博客、硬件/摄像头、TTS、太阳系、音乐/相册/视频、状态页；不含 `/owner/` 与 `/old-admin/`）加载 `visit-log.js` 时静默上报一次访问记录：IP 由服务端取，客户端只采集浏览器静默可读的常规字段（UA/UA-CH、屏幕/视口、语言/时区、媒体查询能力、canvas/WebGL 指纹摘要、本地随机访客标识、导航性能等）。浏览器不弹权限、不读输入/密码/剪贴板/摄像头/麦克风/定位，不接第三方追踪；数据只写后端 `visit_logs` 集合，仅站长在 `/owner/` 的「访问记录」标签与 `/owner/honeypot.html` 的「访问记录」面板查看/删除/清空，接口全部由 `requireOwner` 独立验权。**v2 安全分析**：后端在读取时按同一规则给每条记录标 `riskLevel`（normal/low/medium/high）与中文原因（敏感路径、高频、多路径、24 小时蜜罐关联、脚本/扫描器 UA、字段缺失、反复试探未知路径）；**只提醒、不自动封禁/不自动删除**。站长后台新增安全概览卡、热门可疑 IP Top 5、最新安全事件（蜜罐命中高亮），按 IP 打开详情弹层，把该 IP 的访问日志 + 蜜罐命中 + 留言按时间线合并（支持筛选、删除访问/留言；蜜罐数据只读不删）。导航「访问记录」「蜜罐」旁显示今日告警角标（仅真站长，读取 `/api/visit-log/alerts`，不轮询、失败静默）。可选 `ALERT_WEBHOOK_URL` 仅在高风险访问/蜜罐命中时发送最小 JSON，默认不配置=不发送。
- **原创美术**：全站功能图标是站点自己用 Python 画出的 **114 枚「星屑软陶徽章」**（原版 107 枚 + 2026-12-29 增补的井字棋专属 1 枚与飞行棋/大富翁/军旗/中国象棋 4 枚 + 2026-12-30 第十六轮补画的蜂蜜罐/卡片索引 2 枚）；贪吃蛇 18 张（含关节圆盖）、大鱼吃小鱼 16 张（含 6 种新鱼）同风格游戏素材也都是自绘 PNG；另有 **25 张** 1200×630 分享卡（`assets/share/`；原 20 + 井字棋 1 + 新 4 张）。新 4 款游戏页面内棋盘、棋子、卡面与界面图形全部用第一版「星屑软陶」CSS / 内联 SVG / Canvas 自绘（无 Hasbro/Monopoly 官方素材、无真实军队徽记、无外链图片/emoji/AI 生图）。**2026-12-29 第二阶段**把原 9 款游戏内美术（2048、贪吃蛇、大鱼吃小鱼、猜数字、打字测试、五子棋、井字棋、国际象棋、围棋）也统一按第一版「星屑软陶」重做（以各页内联 CSS/少量装饰 SVG/装饰性 JS 与证据为准），**原 107 徽章、Logo、头像与 25 张分享卡不重画**（当前仍 114 枚图标/25 张分享卡）；贪吃蛇蛇头与果实另重画并删除 CSS 叠加层，详见 [`docs/游戏原创美术说明.md`](./docs/游戏原创美术说明.md)。

**想动手改代码或本地跑起来？** 看专门给新人的 [docs/开发入门.md](./docs/开发入门.md)：从目录怎么读、本地怎么预览，到每个功能该改哪个文件、版本号怎么升、提交前要检查什么，都在里面。

---

## 📖 目录

- [🧭 这是什么站](#-这是什么站)
- [✨ 功能亮点](#-功能亮点)
- [📝 博客与站长中心](#-博客与站长中心)
- [🗼 原创塔防《共鸣之塔》（独立仓库）](#-原创塔防共鸣之塔独立仓库)
- [🛠️ 技术栈与架构](#️-技术栈与架构)
- [🗂 项目结构与阅读地图](#-项目结构与阅读地图)
- [🚀 本地运行与预览](#-本地运行与预览)
- [🛠 想改代码从哪下手](#-想改代码从哪下手)
- [✍️ 写文章与发布内容](#️-写文章与发布内容)
- [🔐 登录、安全与隐私](#-登录安全与隐私)
- [🌐 部署与版本约定](#-部署与版本约定)
- [🔄 最近更新](#-最近更新)
- [📚 文档索引](#-文档索引)
- [📄 许可声明](#-许可声明)
- [🤝 贡献与开发约定](#-贡献与开发约定)

---

## ✨ 功能亮点

**📝 个人博客**　默认发 Firestore 在线文章（站长中心可直接写、预览、发布、保存修改、改时间、取消发布/删除）；静态 Markdown 作为明确要求 SEO 时的例外。在线/静态文章统一展示，支持发布时间精确到分钟（旧 date-only 兼容）、独立的「阅读约 X 分钟」、标签筛选、按时间新↔旧排序、TOC 当前章节高亮、表格、代码复制、feed.xml 与 sitemap。

**🛠 站长中心**　`/owner/` 是站长专属工作台：文章草稿/发布/取消发布/删除、公告实时编辑与预览、留言箱、用户管理、玩家汇总、访问记录、全量请求、声库实验室等工具入口（2027-01-02 起博客、公告、排行榜成绩、呼吸灯名单均经后端站长 API 读写，Token 覆盖全部有实际 UI 的站长业务）。前端 `MMOwner` 按站长 UID + `emailVerified` 判断（Passkey Custom Token 由后端显式写 `email_verified` 声明）；真实权限由 `firestore.rules` 的 `isOwner()`（仓库版支持 UID + `email_verified` 或 `ownerPasskey`，**待发布**）与后台接口 `requireOwner`/`requireOwnerOrToken` 强制。**访问记录**标签与蜜罐页的「访问记录」面板共用同一份组件，支持今日/独立 IP/分类概览、时间/IP/路径/设备筛选、分页、展开完整 JSON、单条删除、清空和本地 CSV 导出。**安全设置 / API Token（2026-12-31）**：站长可用邮箱入口通行密钥（WebAuthn）登录，在「安全设置」注册/删除通行密钥、按条件移除邮箱密码 provider；在「API Token」按 scope 勾选创建（明文只显示一次）、筛选与撤销。普通账号仍用邮箱+密码，并新增“忘记密码？”；详细说明与真实验收状态见 [`docs/owner-auth.md`](./docs/owner-auth.md)。**尚未移除站长邮箱密码 provider**，也不自动删除通行密钥。

**📢 全站公告栏**　在顶部导航下方、正文上方，不吸顶、轻量一行、不抢 Hero。优先读 Firestore `site_announcement/current`，失败回退 `site-config.js`；公告支持任意多条链接（`links` 数组，旧 `link/linkText` 兼容）和超长文字；长公告自动横向滚动（时长按实际宽度计算，无 28 秒上限），支持暂停/继续与关闭，仅桌面精确指针悬停暂停；`prefers-reduced-motion` 下不滚动，单行省略号展示，完整内容点「查看详情」阅读。公告分两级（2026-12-26 起）：**普通公告只显示公告条，绝不自动弹窗**，点「查看详情」看全文与全部链接；**只有紧急公告**（`id` 以 `urgent-` 开头，只读兼容 `level:"urgent"`）才自动弹窗——「重要公告」+ 最多 3 行摘要 +「查看详情 / 知道了」，全文区限高独立滚动；右上角 ×、Esc、点遮罩、「知道了」都能关。同一条公告同一访客只自动弹一次（`mm_ann_modal_ack_<id>` 记住，任何关闭方式都算已读），并设 **7 天冷却**（`mm_ann_urgent_last` 记最近一次实际自动弹出的时间），冷却期内新的紧急 ID 也只出公告条并记 ack、不补弹；「换新 ID」主要让公告条重新出现，不会让老朋友反复被弹。公告条关闭记忆 `mm_ann_closed_<id>` 独立于弹窗 ack，手动点「查看详情」不写 ack；`/owner/` 后台不自动弹；同一时刻最多一个打断层。

**💬 首页随机语录**　展示带作者的开源 / 自由软件 / 知识共享名言（当前 20 条，全部有可查证出处）；页面显示 `内容 ——作者`，每次刷新随机取一条。原文、作者与来源保存在 `main.js` 的 `QUOTES`，逐条核对表见 [`docs/quotes.md`](./docs/quotes.md)。

**👑 站长登录欢迎动画**　仅站长主动登录成功后出现一次金色「站长，欢迎回来」；刷新/重新打开、普通账号、游客不会触发，`prefers-reduced-motion` 下减弱效果。相关文件：`js/owner-welcome.js`、`owner-welcome.css`。

**🤖 AI 余额一键查询**　主页查询盒支持 DeepSeek / Kimi / OpenAI，粘贴自己的 Key 就能查 —— **Key 不入库、不上传**，浏览器直连官方接口，带一键刷新与清除。

**🎮 小游戏大厅**　**13 款**：原 9 款 2048 · 贪吃蛇 · 打字测试 · 猜数字 · 五子棋 · 国际象棋 · 大鱼吃小鱼 · 围棋 · 井字棋，**全部接入排行榜**（Firestore）；新增 4 款 飞行棋 · 大富翁 · 军旗 · 中国象棋不接排行榜（只做本地/联机对弈）。全 13 款接入原创音效（每页一个可见静音开关，13 款共享静音偏好 `mm_sfx_muted`；音效由 `/js/game-sfx.js?v=3` 共享播放器管理，旧 55 + 新 38 = 93 个 MP3，来源/许可证见 `/sfx/LICENSE.txt`，细节见 [`docs/游戏音效与真人口径.md`](./docs/游戏音效与真人口径.md)）；「大鱼吃小鱼」即大鱼吃小鱼，「国际象棋」即国际象棋；井字棋是「消失版」（每人最多 3 颗，下第 4 颗时自己最早一颗消失，移除后判三连；人机模式下玩家获胜的累计胜场才上报，双人同屏/AI 胜/和棋不上报）。2026-12-29 新增 **飞行棋 · 大富翁 · 军旗 · 中国象棋**（本地同屏 + 联机，规则为通行经典、美术自创，**不接排行榜**；新 4 款不加载 `report.js`；本地键见上文）。**联机 8 款**（新 4 款 + 国际象棋/五子棋/围棋/井字棋）共用 `/js/online-client.js` 的双入口、大厅、邀请链接与对局条：游客免登录、账号走首页登录回跳；房间状态、随机与裁决由 `maomao-admin-api` 服务端权威；不写 `scores`/不写本地战绩。13 页共用 `games/game-layout.css?v=5` + `games/game-ui.js?v=3` 统一外壳、按钮 ≥44px、弹窗关闭 X 与静音开关；联机对局条固定在站点导航下方（不再底部悬浮，不隐藏站点公告；2026-12-29 第三轮起 spacer 把公告条与正文一起推到条下方）。排行榜页下方另有独立「**联机胜场**」分区：只展示 4 款棋类真实账号的联机胜场（服务端记入独立集合 `online_scores_<game>`；游客永不上榜、新 4 款不接、围棋只记服务端确认的胜场而非目数、和棋不写），不并入本地 9 款榜；原本地榜含义不变。另有独立小游戏《星轨 · 引力弹弓》（`games/orbit.html`）：拖拽蓄力、行星引力弯曲航线、用最少发射次数命中目标，支持 `?lv=N` 选关；当前没有挂在大厅卡片里，可直接访问 `/games/orbit.html`。联机架构、接口与边界见 [`docs/联机游戏说明.md`](./docs/联机游戏说明.md)。

**🎨 游戏原创美术「星屑软陶」**　2026-12-27 为《贪吃蛇》《大鱼吃小鱼》用 Python/Pillow 重画整套原创美术并接进游戏：贪吃蛇 18 张 PNG（亮/暗棋盘、四向蛇头、直身、四向转弯、四向尾巴、莓果食物、关节圆盖 `joint.png`，`assets/games/snake/`，`scripts/generate_snake_assets.py`）；大鱼吃小鱼 16 张 PNG（玩家鱼、13 条 AI 鱼、亮/暗水下背景、气泡，`assets/games/fish/`，`scripts/generate_fish_assets.py`）。全部为本站原创几何绘制（无 emoji 当游戏美术、无 AI 生图、无外网/图标库素材），风格延续 `assets/icons/` 的圆润软陶、高光与浅渐变，亮暗主题各有一套配色。**2026-12-29 第二阶段**：贪吃蛇 4 张蛇头与 `food.png` 重画（圆润楔形蛇头、去圆环/星屑、保留眼睛/信子/腮红，4 向对称；果实为圆莓果 + 两片圆叶 + 小四角星，无三角），素材与 `.sn-head::after`/`.sn-food::after` 覆盖层一并去掉；这 5 张升 `?v=3`，其余 13 张仍 `?v=2`；原 9 款游戏内美术统一按第一版「星屑软陶」重做（详见各页与证据）；**旧 107 徽章、Logo、头像与 25 张分享卡不重画**（当前仍 114 枚图标/25 张分享卡）。维护与重画见 [`docs/游戏原创美术说明.md`](./docs/游戏原创美术说明.md)。

**🏆 排行榜（Firestore 云数据库）**　免费额度、永久保存、零冷启动；同名玩家自动覆盖；排行榜已分页读取；站长可增删改分数、删除某玩家全部记录、查看玩家汇总、维护「呼吸灯名单」、管理用户；真实权限走 Firestore 规则与站长后台 API。**真人口径（2026-12-28）**：国际象棋/五子棋/围棋的 AI 获胜与和棋不再计入本地胜场或上报（五子棋源码事实 AI 永远白、玩家永远黑，`aiFirst` 只让白棋先走，不换色）；双人同屏保留各页原有上报口径，井字棋双人继续不上报；旧线上历史成绩无法追溯清洗，修复后新的上报才干净（说明与测试矩阵见 [`docs/游戏音效与真人口径.md`](./docs/游戏音效与真人口径.md)）。 **独立「联机胜场」榜（2026-12-29 第二阶段）**：`games/ranking.html` 下方新增独立分区，只读后端 `GET /api/online/leaderboard?game=chess|gomoku|go|tictactoe`；由服务端在真实账号联机终局时写入独立集合 `online_scores_<game>`（Admin SDK，不写 `scores`、不写本地战绩），只给真实账号、游客永不上榜、新 4 款不接、和棋/无效结果不写；围棋只记服务端确认的胜场、不按目数（本地围棋榜仍按目）；公开响应只有 `name/wins/updatedAt`，按胜场降序最多 50 名；与上方本地 9 款榜的数据/样式/排序/含义互不影响。后端已部署 build `sec-20261229-2`，公开榜只读 API 已冒烟（返回空榜/非法游戏 400）；真实账号胜局写榜与线上端到端仍待人工验收，详见 [`docs/联机游戏说明.md`](./docs/联机游戏说明.md)。 每个游戏总览与单游戏视图都显示**本周目标/挑战提示/去玩链接**（`games/ranking.html` 的 `CHALLENGES` 常量，纯前端不写库；有真实成绩时按第一名显示“已有玩家达标/还没人达标”，空榜显示邀请语），不伪造玩家或分数；旧展示种子已回退。

**📱 硬件测试大厅**　浏览器里检测摄像头、麦克风、屏幕、电池、网络、传感器、手柄、触摸等设备能力，免装 App。

**🎵 音乐 · 相册 · 💬 留言箱**　音乐页是 **dizzylab 收藏**：5 张已购专辑各带 dizzylab 官方 `embed.svg` 外链徽章（2026-12-26 起五张补齐，统一用官方带尾斜杠地址，真实浏览器逐张核对标题），卡片等宽等高、按钮沉底、加载失败保留 alt；不复制官方 SVG/封面、不托管音频、不嵌播放器；首页 `#music` 只做收藏入口。相册是私藏角落；留言需登录后发送，经站长后台 API 写入，带**前后端端到端蜜罐**（页面隐藏诱饵 `company_url` 随请求上送，后端对非空诱饵返回与成功相同的响应但零落库、零通知、不重试）/ 本地 5 分钟限频 / 长度限制，**源码零邮箱**。

**🔊 声库实验室（TTS）**　`/tts-web/` 在浏览器本地合成（sherpa-onnx wasm + MeloTTS），**2026-12-26 起对所有人公开：未登录游客、普通登录用户、站长都直接进入使用，不要求登录、不判断站长身份、不加载 Firebase 或站长欢迎脚本**。wasm/胶水与 `.data` 从当前站点同源 `/tts-web/` 读取，模型首次下载约 170MB，之后走浏览器/Service Worker 缓存；模型外置在公开资源仓库 `maomao-site-assets`（raw + CORS），不向页面下发任何账号令牌、管理凭据或私钥，文字只在本机合成不上传。旧地址 `/games/tts.html` 已改为跳转到 `/tts-web/`。 2026-12-27 晚起下载模型时显示速度/剩余时间（最近几秒窗口估算）、可「取消下载」（AbortController 中止当前请求、保留已完成分卷、可继续/重试），并提供「清理模型缓存」（只清 `tts-web-models-*`，不动主站 `maomao-v*` 与 TTS 静态缓存，清完需重新下载）。2026-12-26 第六轮首屏只突出文本框、语速/音色与「合成并试听」，音量、情绪、韵律、句间停顿、读音纠正收进可展开的「更多设置」；准备、进度、失败与合成状态都改为日常中文（不直接展示 wasm、model.part1、HTTP 404 等内部细节），功能与模型地址不变。本地预览可从仓库外 `_offsite-assets/tts/models` 回退读取（TTS 缓存版本独立，当前 `tts-web/sw.js` 的 `VERSION` 为 `tts-web-v42`，页面 `app.js?v=33`；下载进度按真实字节单调推进，失败保留进度可从失败分卷重试；2026-12-27 晚新增下载速率/剩余时间、取消下载与清理模型缓存）。

**👤 登录系统（Firebase）**　Google / GitHub / 邮箱 / 游客可用；支持绑定解绑三方账号、邮箱验证、修改密码需当前密码验证；**2026-12-26 起首页默认直接公开浏览**，不再自动弹全屏登录门，顶栏右上角保留「登录」入口（按需打开登录方式选择，可 ×/Esc/点遮罩关闭）；只有发留言等确需身份的操作才给可取消的礼貌提示；登录方式弹窗带 Cloudflare Turnstile 真人验证。

**🛡️ 反爬守卫 v6.0 + 设备门禁状态**　反爬 v6 采用真人优先、多信号组合（不再无交互秒拦，弱特征降权、平台区分、合成事件不判死），保留蜜罐与验证页；本地预览默认不跑，`?ab=preview` 可自查。**设备适配门禁 v19 已关闭、所有设备放行**，`device-check.js` 仅保留代码；`gate.js` 是两者的合并生成物。

**🚧 施工页保留**　`site-config.js` 的 `SITE_MODE` 当前固定为 `"live"`（线上不再跳施工页）；仍保留 `construction.html`，改回 `"construction"` / `"auto"` 可重新开启。

**🌙 共享设计系统**　`site-system.css` 提供亮/暗两套设计 token（不再是整页纯黑/纯白或旧的 `#121212 / #1e1e1e / #333` 固定配色）；`site-pages.css`、`site-shell.js` 统一页面布局与导航/页脚/公告栏，页面内组件跟随主题 token。

**📡 页脚真实站点状态（2026-12-31）**　共享页脚只保留一个真实状态“站点：检测中/在线/离线/本地预览”，已移除原静态“当前：live”标签；`window.SITE_IS_LOCAL` 为真（本机/私有局域网）或 file:// 预览显示“本地预览”，线上走真实探针。探针只发 `HEAD /status.json?t=时间戳`（5 秒超时；连续 2 次失败才离线；在线 60 秒复查、离线/首次未成功 30 秒重试；页面隐藏暂停、回到前台立即查；同屏只允许一个请求，AbortController 超时中止）。它只表示静态站可达，不代表 Firebase、Render、TTS 或联机服务健康；`status.json` 是静态探针文件，不写实时后端状态，也不进 SW 预缓存（HEAD 在 `sw.js` 中直接走网络）。

**🎨 全站原创图标「星屑软陶徽章」**　2026-12-27 第二阶段落地：全站功能性界面 emoji 改为站点自己用 Python 画的 **114 枚原创 96×96 RGBA PNG**（原版 107 枚 + 2026-12-29 增补的井字棋专属 1 枚与飞行棋/大富翁/军旗/中国象棋 4 枚 + 2026-12-30 第十六轮补画的蜂蜜罐/卡片索引 2 枚），存放在 `assets/icons/`，同源离线可用、不依赖设备 emoji 字体/外链图标库/字体图标。`site-icons.css` 负责陶牌尺寸、旧浅底容器、按钮/奖牌与提示框亮暗；`site-icons.js` 提供 `MMIcon.img/html/set`、安全的动态文本 `data-auto-icons` 增强及含图标原生 `alert` 的 `alertdialog` 替代层。覆盖首页/导航/13 款游戏与大厅、15 张硬件入口及两套硬件子页内部状态、账号登录、动态天气整组、排行榜奖牌皇冠、游戏 AI/胜负/俏皮提示等。**保留**：Dizzylab 官方徽章、站标与已有内联 SVG、棋类棋子/方向/评分等规则符号、塔防内部上百个玩法美术、公告/语录/昵称/留言/剪贴板等用户内容与普通排版符号。生成脚本已纳入 `scripts/generate_icons.py`；维护方法、安全边界与逐项范围见 [`docs/原创图标说明.md`](./docs/原创图标说明.md)。

**🧪 JS 渲染演示页**　`render.html`，单文件、零依赖、零请求：HTML 里只留一个空的 `<div id="app"></div>`，标题 / 卡片 / 标签 / 页脚全部由 JS 现场创建（数据驱动 + 打字机 + 卡片 3D 倾斜）。

**📚 公开教程级中文注释**　全站原创源码（HTML / CSS / JS / MJS / CJS / Python / Shell / Firestore 规则，以及测试脚本）带面向新手的公开教程级中文注释：文件头写清用途、加载方、依赖与流程，函数说明参数/返回/副作用/调用方，魔法数字、阈值、状态机与缓存版本号解释原因。**过时注释就地改写为当前事实**，不再追加旧注+日期注的双层写法（历史看 git / 归档文档）；第三方目录（`games/stockfish`、`games/go/katago*`、`tts-web/sherpa-onnx-*`）、生成物（`gate.js`、塔防旧生成页、静态博客构建产物等）与许可文本不参与改写。覆盖范围、跳过清单、本轮审计与校验口径见 [`docs/代码注释说明.md`](./docs/代码注释说明.md)。

---

## 📝 博客与站长中心

- **博客入口**：[`/blog/`](https://maomaowang.top/blog/)。默认发布为 Firestore 在线文章 `blog_posts/{slug}`；静态 Markdown（`blog/posts/*.md` + `scripts/build-blog.mjs`）只在站长明确要求做 SEO 时使用；公开列表会把两类文章按发布时间统一排序合并。
- **文章 / 感言**：`type` 为 `article` 或 `essay`；支持标题、slug、发布时间（`datetime-local`，存 `YYYY-MM-DDTHH:mm`，北京时间）、标签、摘要、封面、Markdown 正文、草稿/发布状态。列表卡片和文章页都单独显示「阅读约 X 分钟」（中文 400 字/分钟、英文 200 词/分钟；最小 1 分钟）；列表页有类型 + 标签筛选与时间排序切换（新→旧 / 旧→新，`?sort=old`），文章页支持 TOC 高亮、表格、复制代码、阅读进度。
- **在线文章（默认）**：站长在 `/owner/` 保存并发布后，公开访问地址是 `/blog/post.html?slug=...`；动态文章客户端渲染，页面 `noindex,follow`，不会进 sitemap/feed。只有站长明确要求做 SEO 时才使用静态 Markdown。原静态文章《博客开张》（hello-blog）、《技术复盘》（site-review-2026-12-27）与《星屑软陶》（2026-12-29-site-art）已迁移到 Firestore，旧 URL 保留 `noindex` 重定向；站长可在列表/文章页的快捷按钮「编辑 / 改时间 / 删除」（仅站长可见），`/owner/?post=<slug>&focus=date` 会自动打开并聚焦时间字段。**2026-12-29 起新博客默认走在线文章，不再默认发静态稿；先写草稿审核，通过后在 `/owner/` 发布；拿不到站长登录态时不要伪造身份或改用静态，保留草稿并把粘贴步骤交给站长。**
- **静态文章（仅明确要求 SEO 时）**：每次正常构建会更新 `/blog/index.html`、文章页、`/blog/feed.xml` 与根 `sitemap.xml` 的博客条目；`draft: true` 与不带 `--drafts` 的草稿产物不会提交/上线。静态转在线时先建在线文章并确认可编辑，再删除静态源稿、把 slug 加进 `MIGRATED` 并重建重定向页；旧 URL 不再展示静态正文，列表只出现在线版一次。详见 [`blog/README.md`](./blog/README.md)。
- **发布/修改**：已发布文章也能直接点「保存修改」保持发布状态；取消发布、删除（二次确认）流程保持。静态文章与 Firestore 文章统一由 `blog/blog-time.js` 解析时间与阅读时长；构建模板/迁移规则见 [`blog/README.md`](./blog/README.md)。
- **公告**：站长中心「公告」标签可编辑不限字数的文字、任意多条链接（URL + 可选链接文字，可增删行）、显示范围、启用开关与**公告级别（普通 / 紧急）**，支持保存前分级预览、重置和「换新 ID（重新显示公告条）」。级别不改 Firestore 字段：紧急公告的 `id` 以 `urgent-` 开头（旧数据无前缀一律普通）；换新 ID 主要让公告条重新出现，紧急弹窗仍受同访客「同 ID 只自动弹一次 + 7 天冷却」限制，不会无脑反复弹。落库 `links: [{url,text}]`，同时镜像首条到旧 `link/linkText`，读取兼容旧数据；Firestore 文档：`site_announcement/current`。
- **权限**：公开只能读已发布文章与公告；读草稿、写/删文章、写公告都需要站长身份（Firestore 规则 `isOwner()`）。规则发布/备份记录见 [`docs/firestore-rules.md`](./docs/firestore-rules.md)，站长中心说明见 [`docs/owner-center.md`](./docs/owner-center.md)。

---

## 🗼 原创塔防《共鸣之塔》（独立仓库）

> 自己一个人写的像素塔防 —— 2026 年 9 月上线，是这个站里最“重”的作品。**2026-12-28 起已迁到独立公开仓库 [`maomao1OvO1/maomao-td`](https://github.com/maomao1OvO1/maomao-td)**：源码、测试、文档、APK/源码包 Release 都在新仓库；主站只保留入口、卡片和旧地址跳转。

| | |
|---|---|
| 🎯 **玩法** | **元素共鸣**（相邻不同元素的塔互相增幅，91 种组合：两两 21 + 三元素 35 + 四元素 35）· **9 座塔** · 76 张强化卡 · 15 关 · 无尽模式 · 每日挑战 · 图鉴 · 教学 |
| 🎨 **美术** | **v9.20 新美术**（38 图标 / 9 塔 / 敌人 / FX，内嵌 `TD_ART`）；纯 Canvas 像素风 + Web Audio 合成音效/BGM，零外部图片/音频素材 |
| 📦 **两种玩法** | 网页直接开玩（手机横屏；竖屏全屏引导旋转，进度不丢；**保留「← 返回主站」**）｜ 安卓 APK（**v9.22 强制横屏**；**APK 已去掉返回主站**；targetSdk 36；v9.22 与 v9.20/v9.21 同签名可覆盖；旧 v9.19 需先卸载） |
| 🔓 **源码完全开放** | **MIT**：新仓库含 `source/src/`（4 CSS + 22 JS）、61 个 Node 测试、完整说明与改造指南；v9.22 横屏规则 + v9.20 新美术、首局教学、390 竖屏面板兜底、开局 154 金与共鸣软上限；想改数值、加塔、加关卡照着改就行 |

- 🎮 **马上玩（新仓库 Pages）**：<https://maomaowang.top/maomao-td/source/game.html>
- 📦 **APK / 源码包**：新仓库 Release **<https://github.com/maomao1OvO1/maomao-td/releases/tag/td-v9.22>** —— [APK 直链](https://github.com/maomao1OvO1/maomao-td/releases/download/td-v9.22/maomao-td-latest.apk)（1,540,992 字节 ≈1.54 MB，SHA-256 `2c332403…`；**v9.22 APK 强制横屏 + 网页手机竖屏引导；保留 targetSdk 36 安装修复**）/ [源码包](https://github.com/maomao1OvO1/maomao-td/releases/download/td-v9.22/maomao-td-source.zip)；旧主站 Release `td-v9.19` 与 v9.20/v9.21 保留
- 📖 **源码与文档**：[新仓库 README](https://github.com/maomao1OvO1/maomao-td) · [源码说明](https://github.com/maomao1OvO1/maomao-td/blob/main/source/README.md) · [完整说明](https://github.com/maomao1OvO1/maomao-td/blob/main/docs/manual.md) · [改造指南](https://github.com/maomao1OvO1/maomao-td/blob/main/docs/modding.md)
- 🔁 **旧地址**：`https://maomaowang.top/games/td/source/game.html` 与 `.../support.html` 现在都是跳转页，会自动前往新仓库 Pages；旧 `version.json` 也保留兼容
- 🧩 **与主站的关系**：塔防页的公共外壳（`site-config.js`、`responsive.css`、`site-system.css`、原创图标层、分享面板及图标资源）仍从主站 `maomaowang.top` 加载；游戏本体、素材、测试、文档与 Release 都在新仓库。新仓库的构建/测试：`node source/src/build.js`、`cd source && for t in test/*.js; do node "$t" game.html | tail -1; done`

---

## 🛠️ 技术栈与架构

纯静态前端（**无框架**，原生 HTML / CSS / JS），数据/登录用 Firebase，部署在 GitHub Pages + Cloudflare 前：

| 组件 | 说明 |
|---|---|
| **托管** | GitHub Pages；Cloudflare 前置（自定义域 `maomaowang.top`）；`github.io` 301 到主站 |
| **Firebase Auth** | Google / GitHub / 邮箱密码 / 游客；邮箱需验证；首页登录方式弹窗使用 Cloudflare Turnstile 真人验证 |
| **Firestore** | `scores`（本地排行榜）、`special`（呼吸灯名单）、`blog_posts`（在线文章）、`site_announcement`（公告）；`contact_messages`、用户/TTS 词表/偏好由站长后台 API 用 Admin SDK 访问；联机房间 `online_rooms`/`online_guests`、账号联机胜场 `online_scores_<game>`（`chess`/`gomoku`/`go`/`tictactoe`）仅联机后端用 Admin SDK 读写（不放宽客户端规则；公开联机榜只走 `GET /api/online/leaderboard`）；集合与安全规则见 [`firestore.rules`](./firestore.rules) 与 [`docs/firestore-rules.md`](./docs/firestore-rules.md) |
| **Service Worker** | `sw.js` 管理主站预缓存（`CACHE_NAME`、`CORE_ASSETS` 与页面 `?v=` **以 `sw.js` 及各页引用为准**）。当前收口值（2027-01-03）：`CACHE_NAME="maomao-v169"`、`main.js?v=74`（注册 `/sw.js?v=169`）、`site-config.js?v=13`、`js/mm-transitions.js?v=7`、`site-shell.js?v=37`、`owner/owner.js?v=21`、`owner/owner-nav.js?v=7`、`CORE_ASSETS` 30 项（**不含 `/sfx/`、图标/游戏素材/分享卡、`status.json`**；93 个音效走运行时完整文件缓存、忽略 Range；`HEAD /status.json` 探针直接走网络）；13 页加载 `games/game-layout.css?v=5`、`games/game-ui.js?v=3`、`js/game-sfx.js?v=3`；`style.css?v=46`、`owner-welcome.css?v=2`、`js/owner-welcome.js?v=3`、`owner/owner-admin.css?v=6`、`site-shell.js?v=37`、`js/online-client.js?v=7`。若 root 最后调整，以 `sw.js`/`main.js` 当前值为准；改 CSS/JS 时统一 bump `?v=` 与 `CACHE_NAME`；TTS 另有独立的 `tts-web/sw.js`（`tts-web-v42`） |
| **站长后台 API** | `maomao-admin-api`（Render）：用户管理、留言列表/收发、部分站长操作；带限频与安全头（具体实现见其后端仓库，不在本仓库） |
| **联机小游戏后端** | `maomao-admin-api` 的 `/api/online/*`（Express + Firebase Admin，独立仓库）：游客凭证、8 款游戏房间、服务端权威规则、seq/actionId 幂等、TTL 与限频；**游客 token 不依赖 Firebase**（服务端不调用 Firebase，游戏/骰子/牌堆/暗棋身份不交给浏览器）；账号用 Firebase ID Token（匿名拒绝）；房间存 `online_rooms`/`online_guests`（仅 Admin SDK）。**账号联机胜场榜**（第二阶段）：服务端在 4 款棋类真实账号终局时把胜场写入独立集合 `online_scores_<game>`（`awards` 双层幂等、房间标记 `leaderboardSettled`），公开只读 `GET /api/online/leaderboard?game=...`（限频 120/分，只返回昵称/胜场/更新时间，最多 50）；游客不上榜、新 4 款不接、和棋不写、围棋只记胜场不数子；不写本地 `scores`、不放宽 `firestore.rules`。当前已部署 `/api/health` build `sec-20261229-2`，公开榜只读 API 已冒烟；真实账号胜局写榜、真实账号登录与真实多设备联机尚未验证。详见 [`docs/联机游戏说明.md`](./docs/联机游戏说明.md) |
| **TTS 资源** | 声库模型在公开仓库 `maomao-site-assets` 的 `tts/`（raw + CORS）；本地预览可从仓库外 `_offsite-assets/tts/models` 回退 |
| **本地预览** | `tokens-server.js`：只用 Node 内置模块的静态预览服务器，端口 `PORT`（默认 3000）；TTS 本地模型回退也在这里处理 |
| **博客构建** | `scripts/build-blog.mjs`（Node 内置能力，无第三方构建依赖）；Markdown → 静态文章页/列表/feed/sitemap |
| **图标与游戏素材生成** | `scripts/generate_icons.py`、`generate_snake_assets.py`、`generate_fish_assets.py`、`generate_share_cards.py`（Python + Pillow，只写 `assets/` 下的 PNG，可整批或单枚/单张重画）；`scripts/generate_game_sfx.py`（合成新 4 款专属音效 38 个，旧 55 个不重生成；证据包默认写到仓库外）；新 4 款与旧 9 款第二阶段页面内美术为 CSS/内联 SVG/少量装饰 SVG/装饰性 JS，不走 Pillow 生成 |
| **Firestore 规则** | 根目录 `firestore.rules`；规则用例在 `docs/firestore-rules-cases.md`；Emulator 单测 `scripts/test-firestore-rules.cjs`（2026-12-31 实跑 34/34）；**线上最近发布仍为 2026-12-25，仓库的 tictactoe / visit_logs / owner_* / ownerPasskey 改动待发布**，见 `docs/firestore-rules.md` |

> **安全边界说明**：排行榜公开上报无法仅靠 Firestore 规则证明成绩真实；规则只降低污染，彻底防作弊需要 App Check 或服务端权威计分。前端不保存任何 AI Key 或管理密钥；后台真实权限由 Firestore 规则 + 站长后台 API 校验。

---

## 🗂 项目结构与阅读地图

**新人建议的阅读顺序**：本 README → [docs/开发入门.md](./docs/开发入门.md) → [docs/代码注释说明.md](./docs/代码注释说明.md) → 从 `index.html` 和共享层（`site-config.js`、`site-shell.js`、`site-system.css`、`site-pages.css`、`main.js`）读起 → 再挑一个具体功能页。

| 顶层目录 / 文件 | 作用 |
|---|---|
| `index.html`、`games.html`、`music.html`、`photo.html`、`video.html`、`render.html`、`error.html`、`404.html`、`construction.html`、`ab-blocked.html`、`device-blocked.html`、`why-blocked*.html` | 站点根页面：首页、游戏大厅、音乐、相册、视频说明、JS 渲染演示、错误 / 施工 / 门禁说明页 |
| `main.js`、`login.js`、`site-config.js`、`site-shell.js`、`site-icons.js`、`contact.js`、`tokens.js`、`weather.js`、`visit-log.js`、`firebase-config.js`、`sw.js`、`tokens-server.js` | 全站共享脚本：主题 / 语录 / SW 注册、登录、配置与 `MMOwner`、导航 / 页脚 / 公告、原创图标、留言、AI 余额查询、天气、全站访问日志采集、Firebase 配置、Service Worker、本地预览服务器 |
| `anti-bot.js`、`device-check.js`、`gate.js` | 反爬 v6、设备门禁 v19（已放行）的源码与合并生成物 `gate.js`（只改源文件） |
| `style.css`、`bg.css`、`responsive.css`、`site-system.css`、`site-pages.css`、`site-icons.css`、`owner-welcome.css` | 全站样式：基础、背景、响应式、设计 token 与亮暗主题、页面布局、原创图标显示层、站长欢迎动画 |
| `js/` | `js/home/` 8 个首页分段脚本；`js/mm-transitions.js`（全站过渡，由 `site-config.js` 动态加载）；`js/owner-welcome.js`；`js/game-sfx.js`（**13 款小游戏共享音效播放器 v2**，旧 55 + 新 38 共 93 个音；首次手势解锁/共享静音/开关自动绑定；新 4 款专属 GAINS 与事件，旧 55 项不变）；`js/online-client.js`（8 款联机共享客户端：双入口/游客凭证/大厅/顶部固定对局条/约 900ms 轮询/重连，游客路径零 Firebase）；`js/online-login.js`（只由 index 加载的 `onlineLogin=1` 登录回跳处理）；`games/game-ui.js`（13 页共享外壳增强：统一按钮/弹窗 X/结算面板关闭） |
| `sfx/` | 原创合成音效 **93 个 MP3**：旧 9 款 55 个（`<game>/<event>.mp3`）+ 第二阶段新 4 款专属 38 个（`airplane/` 9、`monopoly/` 12、`junqi/` 9、`xiangqi/` 8）；旧 55 个未改；CC0/站点自有，许可见 `sfx/LICENSE.txt`；**仅生产所需 MP3 + 许可**，不含试听页/串烧/WAV 母版/QA 截图（试听证据包在仓库外 `/storage/emulated/0/dsh/site-phase2-20261229/sfx/`） |
| `blog/` | 博客页面脚本与样式、`posts/` 静态源稿、生成的文章页 / 列表 / feed；说明见 `blog/README.md` |
| `owner/` | 站长中心（文章 / 公告 / 留言 / 用户与玩家 / 访问记录）与站长专属蜜罐看板 `honeypot.*`；访问记录共用组件 `visit-log.js` + `visit-log.css` |
| `old-admin/` | 隐藏的假旧后台诱饵页（无真实认证与数据写入，只记录访问尝试到公开蜜罐接口） |
| `games/` | 13 款小游戏页（原 9 款 + 新增 `airplane.html`、`monopoly.html`、`junqi.html`、`xiangqi.html`）+ 独立页 `orbit.html`；公共外壳 `game-layout.css`、`game-ui.js`（13 页共用）；公共纯规则 `arcade-rules.js`，井字棋规则/AI `tictactoe-rules.js`，新 4 款规则模块 `airplane-rules.js`、`monopoly-rules.js`、`junqi-rules.js`、`xiangqi-rules.js`；上报队列 `report.js`（新 4 款不加载）、五子棋 AI `proAI.js`、排行榜与站长管理页；`games/test/` 下 **10 个** Node 规则/真人口径/联机兼容/音效测试文件，第二阶段全量 **145/145** 通过；13 页均加载共享音效播放器（新 4 款使用专属音效），8 个联机页加载 `online-client.js`（`chess`、`gomoku`、`go`、`tictactoe` 与 4 个新页）；`ranking.html` 下方新增独立「联机胜场」分区 |
| `games/go/`、`games/stockfish/` | 围棋页与 KataGo 桥接、国际象棋 Stockfish 引擎；`katago/`、`katago-test/`、`stockfish/` 为第三方目录，不改 |
| `games/td/` | **已迁移**：塔防正文在独立仓库 [`maomao-td`](https://github.com/maomao1OvO1/maomao-td)；主站只保留 `games/td/index.html`、`source/game.html`、`support.html` 跳转页与 `source/src/index.html` 跳转，以及旧版 `version.json` 兼容清单（供旧客户端检查更新）。新仓库 Pages：<https://maomaowang.top/maomao-td/> |
| `hardware-lab/`、`camera-test/` | 两套独立维护的硬件 / 摄像头 / 传感器测试页（各 1 个入口 + 15 个测试页 + 样式） |
| `tts-web/` | 网页 TTS：`index.html`、`app.js`、`tts-worker.js`、`sw.js`、`php2lex.js`（第三方词表 `PY_MAP` 数据区不动）、`sherpa-onnx-*` 第三方运行时（不改） |
| `solar-system/` | 太阳系 3D 交互页（Canvas 2D 手写 3D）与 `textures/` 贴图（来源署名见页面与 `NOTICE.md`） |
| `scripts/` | `build-blog.mjs`、`generate_icons.py` + `generate_icons_v16.py`（114 枚图标，含井字棋与 4 款新游戏；`--only` 单枚重画）、`generate_snake_assets.py`、`generate_fish_assets.py`、`generate_share_cards.py`（25 张分享卡；`--only` 单张重画）、`generate_game_sfx.py`（新 4 款专属原创合成音效 38 个，固定种子 20261229；旧 55 个不重生成；可 `verify` 并生成仓库外证据包） |
| `assets/` | 原创图标 `icons/`（**112 PNG**）、游戏原创素材 `games/snake/`（18）与 `games/fish/`（16）、分享卡 `share/`（**25 张** 1200×630；新增 `og-airplane/monopoly/junqi/xiangqi.png`）、`readme-tagline.svg`、`speedtest.bin` 等 |
| `docs/` | [开发入门](./docs/开发入门.md)、[代码注释说明](./docs/代码注释说明.md)、[原创图标说明](./docs/原创图标说明.md)、[游戏原创美术说明](./docs/游戏原创美术说明.md)、[游戏音效与真人口径](./docs/游戏音效与真人口径.md)、[联机游戏说明](./docs/联机游戏说明.md)、[站长中心说明](./docs/owner-center.md)、[Firestore 规则](./docs/firestore-rules.md) 与 [测试用例](./docs/firestore-rules-cases.md)、[语录核对表](./docs/quotes.md)、[Cloudflare 全量请求日志](./docs/cloudflare-access-log.md) |
| `music/`、`photoz/`、`app/`、`manifest.json`、`sitemap.xml`、`robots.txt`、`CNAME`、`LICENSE`、`NOTICE.md` | 音乐说明（不托管音频）、相册图片、旧版应用版本信息、PWA 清单、站点地图、爬虫规则、自定义域、许可与第三方声明 |

<details>
<summary><b>点开看更细的目录树 🗂️</b></summary>

```
├── index.html              # 首页 / 账号入口 / hero / 公告容器（导航·页脚·公告由 site-shell 动态注入）
├── blog/                   # blog.js · dynamic.js · blog-time.js · blog-admin.js · blog.css · post.html
│   ├── posts/              # 静态文章 Markdown 源稿（当前为两篇 draft 示例）
│   ├── index.html · hello-blog/ · feed.xml   # 由 scripts/build-blog.mjs 生成的产物
│   └── README.md           # 博客结构、写文章与构建说明
├── owner/                  # 站长中心：index.html · owner.js · owner.css；蜜罐看板 honeypot.html/js/css；访问记录 visit-log.js/css
├── old-admin/              # 隐藏假旧后台诱饵页：index.html · style.css · app.js（独立静态，无真实数据）
├── games/                  # 小游戏 + 排行榜 + 管理页 + 棋类引擎 + 塔防
│   ├── 2048.html · snake.html · typing.html · guess.html · gomoku.html · chess.html · fish.html · tictactoe.html · orbit.html
│   ├── airplane.html · monopoly.html · junqi.html · xiangqi.html   # 2026-12-29 新增 4 款（本地 + 联机）
│   ├── ranking.html · admin.html · allplayers.html · users.html · contact-manager.html · tts.html
│   ├── game-layout.css · game-ui.js   # 第二阶段 13 页共享外壳/弹窗增强（?v=1）
│   ├── arcade-rules.js · tictactoe-rules.js · airplane-rules.js · monopoly-rules.js · junqi-rules.js · xiangqi-rules.js · report.js · proAI.js · test/（10 个 node --test 规则/口径/音效测试文件）
│   ├── go/                 # index.html · katago-ai.js · katago-test.js（+ 第三方 katago/、katago-test/）
│   ├── stockfish/          # 第三方 Stockfish 引擎（GPLv3，见 SOURCE.md）
│   └── td/                 # 🗼《共鸣之塔》旧入口跳转（index.html / source/game.html / support.html / source/src/index.html）+ version.json 兼容清单；正文在新仓库 maomao-td
├── hardware-lab/           # 硬件测试大厅（index.html · hardware.css · tests/ 15 页）
├── camera-test/            # 摄像头 / 传感器测试页（独立一套：index.html · hardware.css · tests/ 15 页）
├── tts-web/                # 网页声库实验室（app.js · index.html · tts-worker.js · sw.js · php2lex.js；sherpa-onnx-* 第三方）
├── solar-system/           # 太阳系 3D 交互（index.html + textures/ 贴图）
├── music/ · photoz/        # music/ 仅保留说明（不托管音频）；photoz/ 站长相册
├── js/home/                # 首页分段脚本（加载回退、域名重定向、访客计数、懒加载天气/余额、时钟、运行时间、塔防更新、Turnstile 门）
├── js/mm-transitions.js · js/owner-welcome.js · owner-welcome.css · js/online-client.js · js/online-login.js · js/game-sfx.js（v2）
├── sfx/                    # 93 个原创合成 MP3：旧 55 个 + 新 4 款 38 个（airplane/monopoly/junqi/xiangqi）
├── docs/                   # 开发入门、代码注释说明、原创图标说明、游戏原创美术说明、游戏音效与真人口径、联机游戏说明、站长中心、Firestore 规则与用例、quotes
├── cloudflare/maomaowang-access-log/  # Cloudflare Worker：maomaowang.top/* 边缘全量请求日志（worker.js、schema.mjs、wrangler.toml、query.mjs、worker.test.mjs）
├── scripts/build-blog.mjs  # Markdown 静态博客生成器
├── scripts/generate_icons.py          # 114 枚「星屑软陶徽章」原创图标生成脚本（Pillow，可单枚重画）
├── scripts/generate_snake_assets.py   # 贪吃蛇 18 张原创 PNG 生成脚本（含 joint.png，Pillow，可输出仓库外预览）
├── scripts/generate_fish_assets.py    # 大鱼吃小鱼 16 张原创 PNG 生成脚本（6 种新鱼，--group/--check，Pillow）
├── scripts/generate_share_cards.py    # 25 张 1200×630 分享卡生成脚本（--article 文章卡，--only 单张，Pillow）
├── scripts/generate_game_sfx.py       # 新 4 款专属原创合成音效 38 个生成/质检脚本（固定种子 20261229；旧 55 不重生成）
├── main.js · login.js · weather.js · contact.js · tokens.js · visit-log.js · site-config.js · site-shell.js · site-icons.js
├── site-system.css · site-pages.css · site-icons.css · style.css · bg.css · responsive.css · owner-welcome.css
├── assets/icons/           # 114 枚 96×96 RGBA 原创图标 PNG（SW 预缓存；数量以 sw.js 为准）
├── assets/games/snake/ · assets/games/fish/   # 游戏原创美术 PNG（18 + 16 张，SW 预缓存）
├── assets/share/           # 25 张 1200×630 分享卡（og-<key>.png，SW 预缓存；数量以 sw.js 为准）
├── sw.js · firebase-config.js · tokens-server.js · firestore.rules · gate.js · anti-bot.js · device-check.js
├── manifest.json · robots.txt · sitemap.xml · 404.html · error.html · render.html · music.html · photo.html · video.html
├── app/version.json · assets/readme-tagline.svg · assets/speedtest.bin · icon.png
└── CNAME · LICENSE · NOTICE.md · README.md
```

</details>

> **不能直接手改的文件**：`gate.js`（由 `anti-bot.js` + `device-check.js` 合并）、`blog/index.html` 与静态文章页 / `blog/feed.xml` / `sitemap.xml` 博客条目（由 `scripts/build-blog.mjs` 生成）、`tts-web/sherpa-onnx-*` 与 `games/{stockfish,go/katago,go/katago-test}/**`（第三方）、`tts-web/php2lex.js` 的 `PY_MAP` 数据区（第三方词表）。完整说明见 [docs/开发入门.md](./docs/开发入门.md) 与 [docs/代码注释说明.md](./docs/代码注释说明.md)。

---

## 🚀 本地运行与预览

站点主体是纯静态页面，**不需要安装依赖、不需要构建**；有现代浏览器和编辑器就能开始。可选装 Node.js（本地预览服务器、博客构建、规则与塔防测试）或 Python 3（纯静态预览；重画图标 / 素材还需 `pip install pillow`）。仓库没有给站点主体用的 `package.json`，不需要 `npm install`；不需要任何密钥。

```powershell
# 方式一（推荐）：静态预览 + 本地 TTS 模型回退（Node 内置模块即可，默认端口 3000）
$env:PORT = 3001
node tokens-server.js
# → http://127.0.0.1:3001/

# 方式二：纯静态预览（不运行 Node 代码）
python -m http.server 3000 --bind 127.0.0.1
# → http://127.0.0.1:3000/
```

```bash
# bash / macOS / Linux 写法
PORT=3001 node tokens-server.js
# 或
python3 -m http.server 3000 --bind 127.0.0.1
```

- 两种方式都以**仓库根目录**为站点根，不要单独把 `games/` 或某个子目录当根，否则 `/site-config.js`、`/assets/...` 这些以 `/` 开头的路径会 404。
- 本地打开时 `site-config.js` 会把本地环境当作 `live`（可用 `?mm_mode=construction` 预览施工页）；线上固定为 `live`。
- **纯展示页和多数小游戏可以双击 HTML 打开**；但摄像头 / 麦克风 / 传感器等硬件测试、Service Worker、动态文章与站长功能建议走 `http://127.0.0.1:端口`（`localhost` 属于安全上下文，`file://` 会限制权限与存储）。
- 声库模型不在主站仓库；若本地要跑 TTS，可把模型放到仓库外上一级目录 `../_offsite-assets/tts/models/`（`tokens-server.js` 会回退），否则会从 `maomao-site-assets` 的 raw + CORS 地址加载。模型首次下载约 170MB。
- 登录、Firestore 与 TTS 模型都需要可访问 Google / GitHub / raw.githubusercontent.com 的网络环境；打不开时首页仍有静态内容，游戏与页面不会整体崩掉，留言 / 成绩会进本地队列稍后重发（按各自脚本的重试策略）。
- 改完刷新没变化时用硬刷新（Ctrl+F5）或在 DevTools → Application 里清理缓存 / 注销 Service Worker。

**哪些东西在仓库外 / 需要外部服务：**

| 依赖 | 用在哪 | 本地缺了会怎样 |
|---|---|---|
| Firebase Auth（Google / GitHub / 邮箱 / 游客）+ Cloudflare Turnstile | `login.js`、`firebase-config.js`、`site-config.js`、`js/home/08-turnstile-gate.js` | 未登录仍可公开浏览和玩；登录相关操作提示失败 |
| Firestore 云数据库 | 排行榜、在线文章、公告、站长中心；联机房间仅由联机后端 Admin SDK 访问 | 有静态回退 / 空状态 / 中文错误提示，本地看不到线上数据；游戏页不请求 Firestore 公告（游客联机路径零 Firebase） |
| 站长后台 API `maomao-admin-api`（独立后端，源码不在本仓库） | 留言箱、用户管理、留言管理、蜜罐统计；**联机小游戏 `/api/online/*`**（游客凭证/房间/服务端权威） | 请求失败并提示；前端不含任何后端密钥，权限由后端独立校验。联机：Render 免费实例冷启动 7–50 秒，前端显示「服务器唤醒中」；只缺 Firebase 凭据时服务仍起、游客走进程内内存（单实例、重启丢房间/凭证），账号接口 503；账号需服务端配置 `FIREBASE_SERVICE_ACCOUNT` |
| TTS 模型（`maomao-site-assets`）与可选本地回退 `../_offsite-assets/tts/models/` | `tts-web/` | 模型下载失败会给出失败提示；不影响主站其它页面 |
| KataGo / Web KaTrain 第三方 Worker | 围棋最强 AI | 页面有本地评分 / 回退，仍可下棋 |
| dizzylab 官方徽章、GitHub 统计徽章等外链图片 | `music.html`、README 等 | 加载失败时保留 alt / 文案，不影响其它内容 |

更细的依赖说明、直接双击的限制与逐功能入口见 **[docs/开发入门.md](./docs/开发入门.md)**。

---

## 🛠 想改代码从哪下手

| 想改什么 | 主要入口 | 注意 |
|---|---|---|
| 首页内容与布局 | `index.html`、`site-pages.css`、首页内联样式 / 脚本 | 导航 / 页脚 / 公告由 `site-shell.js` 注入，不要只改 HTML 里找不到的重复结构 |
| 全站配色、亮暗主题、响应式 | `site-system.css`（`--mm-*` token、`body.dark-mode` 等）、`site-pages.css`、`responsive.css` | 默认深色；只有显式保存 `light` 才不加 `dark-mode`；改 token 通常全站生效 |
| 导航 / 页脚 / 公告栏 / 账号入口 | `site-shell.js`、`site-pages.css`、`login.js` | 公告优先读 Firestore、失败回退 `site-config.js`；普通公告不弹窗，紧急公告才弹一次（详见上文的克制规则） |
| 登录 / 账号 / 权限 | `login.js`、`site-config.js`、`firebase-config.js`、`js/home/08-turnstile-gate.js`、`firestore.rules` | 前端隐藏不是安全边界；规则改动先在测试环境验证再发布（见 `docs/firestore-rules.md`） |
| 写文章 | **默认在线**：站长中心 `/owner/`（可编辑/改时间/删除）；仅站长明确要求 SEO 时才用静态：`blog/posts/*.md` → `node scripts/build-blog.mjs` | 先写草稿审核，通过后发在线；拿不到站长登录态不要伪造身份/不要改用静态；草稿与 `--drafts` 产物不要提交；静态文章不进站长中心 |
| 公告内容 | 站长中心「公告」标签，或 Firestore `site_announcement/current` | 链接字段 `links: [{url,text}]`，旧 `link/linkText` 兼容；紧急公告 `id` 以 `urgent-` 开头 |
| 小游戏 | `games/*.html`；共享外壳 `games/game-layout.css` + `games/game-ui.js`（13 页共用）；公共纯规则 `games/arcade-rules.js`；新 4 款规则 `games/{airplane,monopoly,junqi,xiangqi}-rules.js`；上报队列 `games/report.js`；五子棋 AI `games/proAI.js` | 改规则同步跑 `node --test-isolation=none --test games/test/*.test.cjs`（第二阶段 **145/145**，10 个文件）；**新 4 款不加载 `report.js`、不接本地排行榜**；本地存档键（如 `snake_high_score`、`fish_high_score`、`game2048_stats`、`orbit.best`、`airplane_local_stats_v1`、`junqi_stats_v1`、`xiangqi_stats_v1`）不要改名；成绩上报不能靠前端校验防作弊；共享外壳改动需 13 页同步 `?v=` 与 SW |
| 小游戏联机（8 款） | `js/online-client.js`、`js/online-login.js`、8 个游戏页的 `MMOnline.mount` 接入；后端在独立仓库 `maomao-admin-api` 的 `/api/online/*`（含联机胜场榜） | 双入口（游客/账号）、服务端权威、seq/actionId 幂等、TTL/限频与错误边界见 [`docs/联机游戏说明.md`](./docs/联机游戏说明.md)；游客路径不得加载 Firebase、`/games/` 页不自动订阅 MMOwner/不请求 Firestore 公告；联机不写本地 `scores`/本地战绩；账号联机胜场只写独立集合 `online_scores_<game>`（只真实账号、游客不写、新 4 不接）；改规则模块需同步后端 `online-rules/` |
| 排行榜 / 管理页 | `games/ranking.html`、`admin.html`、`allplayers.html`、`users.html`、`contact-manager.html`、`tts.html` | 依赖 Firestore / 后台 API 与权限规则，不要改接口字段；`ranking.html` 上方是原本地 9 款榜（Firestore `scores`），下方「联机胜场」是独立分区（后端 `GET /api/online/leaderboard`），两者数据/样式/含义不要混用 |
| 站长中心 / 蜜罐看板 | `owner/index.html`、`owner/owner.js`、`owner/owner.css`、`owner/honeypot.*` | 使用说明见 `docs/owner-center.md`；蜜罐注释只写公开行为，不写后端内部细节 |
| 访问日志 / 访问记录 / 安全分析 | `visit-log.js`（全站公开页采集）、`owner/visit-log.js`（两处后台共用组件：风险徽标/安全概览/IP 详情）、`owner/visit-log.css`、`owner/owner-nav.js`（告警角标）、`maomao-admin-api/index.js` 的 `/api/visit-log/*` | 采集字段前后端白名单必须同步；风险阈值/样本上限/webhook 环境变量见后端 README；风险只提醒不封禁；后台页面 `/owner/`、`/old-admin/` 不记录；规则/字段/风险规则见 `docs/owner-center.md` |
| Cloudflare 全量请求日志 | `cloudflare/maomaowang-access-log/worker.js`、`schema.mjs`、`wrangler.toml`、`query.mjs`、`worker.test.mjs` | 独立 Worker 只挂 `maomaowang.top/*`（`request_limit_fail_open=true`），原样回源 + 异步写 Analytics Engine；不改 `visit-log.js`/Firestore/`gate.js`/WAF/DNS/其它 Worker；字段、脱敏、免费额度、保留期与“Worker 之前被 Cloudflare 拦截的请求无日志”的缺口见 `docs/cloudflare-access-log.md`；站长通过 `/owner/?tab=requests`「全量请求」只读面板或后端 `/api/edge-log/*` 查询（敏感 scope `owner:edgelog.read`），本地 `query.mjs` 保留 |
| 留言箱与隐藏诱饵页 | `contact.js`、`old-admin/*` + 后台 API | 留言需登录；前端源码不含邮箱；不要写绕过限频 / 蜜罐的方法 |
| 硬件 / 摄像头测试 | `hardware-lab/`、`camera-test/`（各 `index.html`、`hardware.css`、`tests/` 15 页） | 两套目录独立维护；需要 HTTPS / `localhost` 与用户授权；保持“本机计算、不上传、不保存” |
| 网页 TTS | `tts-web/index.html`、`app.js`、`tts-worker.js`、`tts-web/sw.js`；`php2lex.js` 只改数据区之外的代码 | `tts-web/sw.js` 的 `VERSION`（当前 `tts-web-v42`）独立于主站 SW；`PY_MAP` 与 `sherpa-onnx-*` 不要手改 |
| 太阳系 3D | `solar-system/index.html`、`solar-system/textures/` | 纯 Canvas 2D；保留顶部 CC BY 4.0 署名 |
| 全站原创图标 | 显示层 `site-icons.css/js`；素材 `assets/icons/`（当前 114 枚）；生成脚本 `scripts/generate_icons.py`（原 112 枚）+ `scripts/generate_icons_v16.py`（2026-12-30 增补 2 枚） | 先改脚本再重画，只写 `assets/icons/`；本轮新增的蜂蜜罐/卡片索引 2 枚由 `generate_icons_v16.py` 生成；旧 112 枚仍由原脚本维护，第二阶段旧 9 美术重做**不改图标/Logo/头像/分享卡**（仍 112/25）；新增图标进 `sw.js` 预缓存并升级版本；见 `docs/原创图标说明.md` |
| 贪吃蛇 / 大鱼吃小鱼 / 新 4 款 / 旧 9 美术 | `scripts/generate_snake_assets.py`、`scripts/generate_fish_assets.py`、`assets/games/{snake,fish}/`；新 4 款与旧 9 款在各自 `games/*.html` 内用 CSS/内联 SVG/Canvas 自绘 | 贪吃蛇 18 张素材：4 张蛇头 + `food.png` 为 `?v=3`（第二阶段重画，`.sn-head::after`/`.sn-food::after` 覆盖层已删），其余 13 张仍 `?v=2`；素材改动只写 `assets/games/` 并对齐页面与 `sw.js` 预缓存；新 4 款/旧 9 重做不引入外链/emoji/AI 生图；见 `docs/游戏原创美术说明.md` |
| 游戏音效（93 个） | `js/game-sfx.js`（共享播放器，当前 `?v=2`）、`sfx/<game>/<event>.mp3`、`scripts/generate_game_sfx.py`（新 4 款 38 个） | 旧 55 个不重新生成/不改写；新 4 款固定种子 `20261229`，只写 `sfx/{airplane,monopoly,junqi,xiangqi}/`；旧事件不删；改 `GAINS` 同步 manifest 与测试；首次手势前静音、静音偏好 `mm_sfx_muted`；证据包在仓库外；见 `docs/游戏音效与真人口径.md` |
| 门禁 / 反爬 / 施工模式 | `anti-bot.js`、`device-check.js`、`site-config.js` 的 `SITE_MODE`；`gate.js` 只是生成物 | 设备门禁 v19 当前已关闭放行、`SITE_MODE="live"`；改门禁会影响所有访客，需单独确认与实测 |
| 《共鸣之塔》玩法 / 数值 / 美术 | **独立仓库 [`maomao-td`](https://github.com/maomao1OvO1/maomao-td)**：`source/src/js/*.js`、`src/css/*.css`、`src/index.html`、`src/build.js` | 改完运行 `node source/src/build.js` 重建 `source/game.html`；数据表位置见新仓库 `source/README.md`；主站只保留跳转/入口 |
| 版本号 / 缓存 / 预缓存 | `sw.js`（`CACHE_NAME`、`CORE_ASSETS`）、`main.js`（`/sw.js?v=` 注册）、各页面 `?v=`；`tts-web/sw.js`（`VERSION`） | **纯注释 / 纯文档改动不 bump**；改前端代码、样式或素材时才同步升级 |

**版本与缓存约定（一句话版）**：

- 改了什么文件的实质内容（代码 / 样式 / 文案 / 资源），就把**引用它的页面**上的 `?v=` 加一（例如 `site-system.css?v=29`、`site-pages.css?v=23`、`site-shell.js?v=37`、`site-icons.css?v=4` / `site-icons.js?v=2`、`main.js?v=71`、`js/game-sfx.js?v=3`、`blog/dynamic.js?v=9`、`report.js?v=6`、`share.js/css?v=3`、`share-lazy.js?v=2`、`visit-log.js?v=2`、`owner/visit-log.js?v=5`、`owner/visit-log.css?v=2`、`owner/owner-nav.js?v=4`、`games/game-layout.css?v=5`、`games/game-ui.js?v=3`）；多个页面共用的文件要各页同步。
- 同时更新 `sw.js` 的 `CACHE_NAME` 与 `main.js` 注册的 `/sw.js?v=`，并把新增 / 改名的预缓存资源（含图标/分享卡的新 `?v=`）写进 `CORE_ASSETS`。**当前收口值（2027-01-03）：`sw.js` `CACHE_NAME="maomao-v169"`、`main.js?v=74`（注册 `/sw.js?v=169`）、`site-config.js?v=13`、`js/mm-transitions.js?v=7`、`site-shell.js?v=37`、`owner/owner.js?v=21`、`owner/owner-nav.js?v=7`、`owner/owner.css?v=8`、`owner/owner-admin.css?v=6`、`CORE_ASSETS` 30 项；最终仍以 `sw.js` 与 `main.js` 当前值为准**。TTS 独立维护 `tts-web/sw.js` 的 `VERSION`。93 个 `/sfx/` 音效不进 CORE，走运行时完整文件缓存（忽略 Range，首次加载后离线可用）。
- 只改源文件，不手改生成物：塔防 `game.html` 在新仓库用 `node source/src/build.js` 重建；博客页面用 `scripts/build-blog.mjs` 重建；`gate.js` 由两个源合并。
- **纯注释 / 纯文档改动**（语义等价）按仓库约定不需要升版本号。

**提交前至少做这些**（完整清单见 [docs/开发入门.md](./docs/开发入门.md) 第 6 节）：

```bash
# 1) 改过的 JS 语法检查
node --check 某个文件.js

# 2) 小游戏/前端回归 + 浏览器测试（不联网、不写 Firestore）
#    Playwright 用例需要本机 playwright-core：设 PLAYWRIGHT_CORE 指向安装目录（缺失时自动 skip）；
#    飞行棋/军旗的前后端规则与浏览器回归另需 maomao-admin-api 副本：设 MAOMAO_ADMIN_API 指向它（缺失时这 5 项自动 skip）。
#    Android/Termux Node 24：node --test-isolation=none --test games/test/*.test.cjs
#    2026-12-31 晚 PC（Windows / Node 24.22.3 / Firefox 162 / playwright-core 1.66.1）复核：40 个测试文件逐文件单独起 node 进程串行运行，
#    合计 tests 363 / pass 363 / fail 0 / cancelled 0 / skipped 0（其中 owner-auth-v17、round11-skeleton 慢机首次各偶发 1 项时序失败，重跑通过）。
#    Windows/低配电脑请逐文件单独跑（每个文件跑完即退出、无头浏览器随之关闭；不要用 --test-isolation=none 把 40 个文件塞进同一进程，
#    进程内累积的浏览器/定时器会让后半程变慢、偶发时序超时）：
#      Get-ChildItem games/test/*.test.cjs | ForEach-Object { node --test-isolation=none --test $_.FullName; if ($LASTEXITCODE -ne 0) { break } }
#    build-blog 逐字节比对用例要求工作区为 LF 换行：Windows 若全局 core.autocrlf=true，请先在克隆里 git config core.autocrlf false &&
#    git config core.eol lf 并重新检出（否则仓库生成页变 CRLF、生成器写 LF 会误报“应与当前生成页逐字节一致”）。

# 3) Firestore 规则 Emulator 单测（只连 127.0.0.1:8089 + demo-maomao，不碰真实 Firestore）
#    需 Firebase CLI 与 Java 25（firebase-tools 16 要求）；2026-12-31 实跑 34/34 PASS
firebase emulators:exec --only firestore --project demo-maomao --config firebase.json "node scripts/test-firestore-rules.cjs"

# 4) 塔防在新仓库 maomao-td：重建单文件并跑测试（在主站仓库之外）
#    node source/src/build.js
#    cd source && for t in test/*.js; do node "$t" game.html | tail -1; done

# 5) 改了博客模板 / 文章后重建静态博客（不要提交 --drafts 产物）
node scripts/build-blog.mjs

# 6) 空白与行尾检查
git diff --check
```

再用真实浏览器在桌面（约 1440 宽）和手机（约 390 宽）、亮 / 暗主题下抽查：首页、`games.html`、至少一款游戏、博客、`tts-web/`、`hardware-lab/`、`ranking.html`、`owner/`（未登录应只看到登录卡或友好提示），要求控制台无报错、无同源 4xx / 5xx、无横向溢出。

---

## ✍️ 写文章与发布内容

> **默认规则（2026-12-29 起）**：站长博客默认发布为 **Firestore 在线文章**（`/owner/` 可编辑、保存修改、改时间、取消发布/删除），**不要默认发静态 Markdown**。先写草稿给站长审核，审核通过后在 `/owner/` 发布，或由有站长合法权限的操作写入 `blog_posts/{slug}`；拿不到站长登录态/Firestore 写权限时不要伪造站长身份、不要改用静态发布、不要先删现有静态稿，保留草稿并把可直接粘贴的正文和 `/owner/` 发布步骤交给站长。只有站长明确要求做 SEO 静态文章时，才走下面的方式二；给写作/上传 AI 的同一份规则见 [`blog/README.md`](./blog/README.md)。**发布时间必须精确到分钟 `YYYY-MM-DDTHH:mm`（北京时间）：新建文章默认当前北京时间，不要存/显示无依据的 `00:00`；写完先看公开列表和文章页不是 `00:00`，并核对 `<time datetime>` 带 `+08:00`。**

### 方式一：站长中心在线编辑（默认）

1. 登录站长账号，进入 `/owner/`（电脑端点顶部「站长」，手机点抽屉里的「站长入口」）。
2. 「文章」→ 新建：填标题、slug、类型、发布时间（日期+时间，默认当前北京时间，精确到分钟；不要停在 00:00）、标签、摘要、封面、正文；支持工具栏与实时预览。
3. 保存草稿 / 发布 / 取消发布 / 删除（有二次确认）。保存后 slug 锁定，离开未保存内容会提示。
4. 「公告」标签修改 `site_announcement/current`；支持预览、启用开关、换新 ID。
5. 公开博客列表会即时合并 Firestore 已发布文章；动态文章地址是 `/blog/post.html?slug=...`。

### 方式二：本地 Markdown 源稿（仅站长明确要求 SEO 时）

1. 在 `blog/posts/` 新建或修改 `.md`，按 `blog/README.md` 写 front matter 与 Markdown。
2. 运行 `node scripts/build-blog.mjs`（草稿预览加 `--drafts`，预览产物不要提交）。
3. 构建会更新 `/blog/index.html`、文章页、`/blog/feed.xml` 与 `sitemap.xml` 的博客条目；提交并推送到 `main`。
4. 静态稿之后如果要改回站长中心可编辑：先把同一篇发布为 Firestore `blog_posts/<slug>`，确认公开页与 `/owner/` 都能打开/编辑后，再删静态源稿、将 slug 加入 `scripts/build-blog.mjs` 的 `MIGRATED` 并重建 `noindex` 重定向，避免静态+在线双份。

> 站长中心需要站长 Firebase UID + 邮箱已验证；真正写入权限由 Firestore 规则决定。Firestore 规则修改后请先在控制台/CLI 发布并备份，参见 `docs/firestore-rules.md`。

---

## 🔐 登录、安全与隐私

- **新访客与游客**：默认直接公开浏览，不写任何身份标记；原「游客」（`guestMode`）能力照常保留。右上角「登录」按需打开登录弹窗；留言等需登录的操作会先给「去登录 / 先继续逛」提示，取消不阻断浏览。
- **邮箱验证**：注册后需在邮件里点确认链接（没收到记得看垃圾箱）；未验证账号不能进入站长权限判断。
- **Turnstile**：首页登录方式弹窗（第 2 步）里有 Cloudflare Turnstile「我是真人」验证，未通过前锁住登录按钮（`js/home/08-turnstile-gate.js`）；验证机制本身未改动。
- **站长身份与入口**：`site-config.js` 提供全站统一的 `MMOwner.isOwner(user)`（真实 Firebase User、`uid === SITE_OWNER_UID` 且 `emailVerified === true`；Passkey 登录由后端 Custom Token + 自定义声明写入 `email_verified:true`，所以前端仍成立）。顶栏「站长」、手机抽屉「站长入口」、账号菜单「进入站长中心」、博客编辑/改时间/删除、排行榜「管理」、用户/留言/玩家汇总等管理入口只对真实站长显示；未登录游客和普通登录用户页面上看不到任何站长/管理入口。直接打开 `/owner/` 或管理页：未登录只给登录卡或友好引导，普通用户只看到「这里是站长自留地，你不是站长哦」与「回首页」，不显示后台表单或数据；站长本人照常进入完整工作台。前端隐藏只是体验，真正权限仍由 Firestore 规则与后台 API 强制校验。
- **后台 API 安全（2026-12-26，2026-12-31 扩充）**：`maomao-admin-api` 的所有敏感接口独立验证 Firebase ID Token，站长判定统一为服务端 `OWNER_UID`，并满足 `email_verified === true`（若配 `OWNER_EMAIL` 还需邮箱匹配）或 Passkey 登录签发的 `ownerPasskey === true`；不信任客户端 uid/role。Passkey 管理/Token 管理接口只接受站长浏览器 ID Token；API Token 只能按 scope 调用业务接口（缺权限 403、撤销/过期 401；不能管理 Token/Passkey/登录；2027-01-02 起 13 个全量请求/内容管理接口同样走 requireOwnerOrToken，Token 管理/Passkey/登录/普通用户/公开蜜罐继续拒绝 Token）。请求体上限 512KB、字段白名单/类型/长度/格式校验并拒绝多余字段，固定官方 Admin SDK 查询，统一中文错误、安全响应头、单请求超时与内存限频（同 uid/IP 60 秒留言限流），日志不打印 token/邮箱/服务账号/内部异常原文。公开 `/tts-web/` 是浏览器本地合成，不调用后台 `/api/tts*`；后者是仅站长可用的遗留服务端声库工具。
- **Passkey / 忘记密码 / Token 的真实验收状态（2026-12-31）**：真实站长已确认 Passkey 登录成功；API Token 只读业务与撤销后 401 有真实记录，写接口尚未真实测试。**旧通行密钥删除结果、移除邮箱密码 provider 后的登录、Google/GitHub 备用、Passkey-only 的 Firestore 直写、普通账号重置邮件仍未真实验收**；Firestore 规则仍是仓库已改待发布。详见 [`docs/owner-auth.md`](./docs/owner-auth.md) §6。
- **假后台诱饵与站长蜜罐看板（2026-12-26）**：隐藏诱饵入口 `/old-admin/`（不在任何正常导航/页脚/首页/sitemap 中，`meta robots noindex,nofollow` 且 `robots.txt` 各 UA 组 `Disallow: /old-admin/`）是一个完全独立的假旧版“站长管理登录 / 数据维护入口”：有账号、密码与登录按钮，看起来像旧后台，但不加载真实站长/登录脚本、不调用 Firebase Auth、不签发令牌、不读写任何真实业务数据，提交只去公开蜜罐接口并永远显示失败。页面加载 beacon 记 `visit`，提交假登录记 `login_attempt`；后端 `maomao-admin-api`（构建 `sec-20261226-4`）只把 `{ts,type,source,path}` 写进仅 Admin SDK 可访问的 `honeypot_events`（来源含完整 IP + 浏览器/系统大类，路径固定 `/old-admin/`；按站长要求 IPv4 原样、IPv6 规范化，不再掩码/散列），**绝不保存账号、密码原文、完整请求体或令牌，日志也不含这些内容**；每 IP 限频、30 天自动清理、最多保留 200 条。站长在 `/owner/` →「其他工具」→「蜜罐看板」（直达 `/owner/honeypot.html`）可看累计命中、今日命中与最近记录（时间/类型/来源概览/路径），支持手动刷新、空状态与友好错误提示；非站长看不到入口、直达只显示「这里只有站长能看」且不请求数据，`GET /api/honeypot/stats` 永远由后端 `requireOwner` 独立拦截游客 401 / 普通用户 403。`honeypot_events` 无客户端规则、沿用默认拒绝；原有留言 `company_url` 表单蜜罐与真实站长登录/留言/公告/游戏均未改动。
- **联系方式 = 留言箱**：登录后发送，前端源码零邮箱；经 `maomao-admin-api` 写入 Firestore。2026-12-26 起蜜罐升级为端到端：弹窗里有一个伪装成普通“公司网址”的隐藏诱饵 `<input name="company_url">`（屏幕外、透明、不可点、`tabindex="-1"`、`aria-hidden="true"`、`autocomplete="off"` 并带常见密码管理器忽略标记），真人看不见/Tab 到不了/读屏不读；`contact.js` 无论诱饵是否被填都把 `company_url` 随 `{name,text,company_url}` 发给后台，不再只靠前端本地丢弃。后端仅站长/身份校验通过后：字段缺省或空串完全沿用原有格式校验、同 uid/IP 60 秒限流与写入；非空（含仅空白）判为机器人，只累计内存计数并返回完全相同的 `200 {"ok":true}`，**不写 Firestore、不进留言箱、不通知、不入队不重试**，日志只记 `[feedback-honeypot] hit count=N`（不含诱饵值/正文/昵称/IP/令牌）。前端对命中诱饵的提交不入本地队列、断网也不重试；旧客户端不传 `company_url` 与旧队列条目仍兼容。蜜罐只是降噪，**不是身份认证**，不放宽任何令牌校验、限频或 Firestore 规则（`firestore.rules` 未改动）。
- **AI Key**：只在你自己的浏览器里直连官方接口，**不写入仓库和 Firestore**。
- **站点门禁**：反爬 v6 会在自动化环境跳到独立验证页（`ab-blocked.html`）；被误拦可点「我是真人，放我进去」；本地 `?ab=preview` 可自测。设备适配门禁已关闭；`construction.html` 仅在 `SITE_MODE` 改为施工模式时启用。
- **访问日志与隐私（2026-12-28）**：公开页面加载 `visit-log.js` 时静默记录访问日志（IP、浏览器/设备等常规信息）用于安全与统计，**仅站长可见**；主站页脚、TTS 页脚与太阳系页脚均已写简短说明，不新增弹窗/同意条，不打断访问。采集不弹权限、不读取输入框/密码/剪贴板/摄像头/麦克风/精确位置/Cookie 值/登录 token，不接第三方追踪/广告 SDK；canvas/WebGL 只保存哈希或厂商型号。`/owner/`、`/old-admin/` 不上报；数据只写 `visit_logs`，客户端无读写规则（默认拒绝 + 显式 `match /visit_logs` 全部 false），查询/删除/清空接口全部由后端 `requireOwner` 校验，游客 401、普通用户 403。保留 90 天（Render 环境变量 `VISIT_LOG_RETENTION_DAYS` 可调，1–365），写入后节流自动清理；站长也可单条删除或二次确认清空。v2 风险统计只在站长后台读取时计算，不公开给普通用户；可选 webhook 仅发送最小 `{time,ip,type,reason,path}`，不包含 UA/请求头/账号密码/令牌，站长不配置就不发送。
- **隐私红线**：仓库不保存密钥、不写真实邮箱/令牌；测试数据不进排行榜与仓库；`maomao-site-assets` 只放公开静态 TTS 模型。

---

## 🌐 部署与版本约定

- 推送 `main` → GitHub Pages 自动构建；自定义域是 `maomaowang.top`（Cloudflare 前置）。改 CNAME / Pages / 域名设置会影响线上，本仓库默认不动它们。
- 改 CSS / JS 后按仓库惯例同步 bump 页面引用 `?v=`（例如 `site-system.css?v=N`、`site-pages.css?v=N`、`site-shell.js?v=N`、`main.js?v=N`、`login.js?v=N`、`site-icons.css/js?v=N`），并 bump `sw.js` 的 `CACHE_NAME` 与 `main.js` 里注册的 `/sw.js?v=N`；否则 Service Worker / Cloudflare 可能继续发旧文件。改 `assets/icons/` 或 `assets/games/` 内已发布图片也需 bump 引用它的页面 / 助手 / CSS 版本并让 SW 换缓存。
- **纯注释、纯文档改动（语义等价）不 bump 版本号**；提交前用对应校验确认“去注释等价”。
- 博客相关：默认在线文章不走静态构建；只有站长明确要求 SEO 的静态文章更新后才运行 `scripts/build-blog.mjs`，不要把 `--drafts` 产物提交；静态转在线先建在线并确认可编辑，再删静态源稿并保留旧 URL 的 `noindex` 重定向。
- 站点结构/门禁：改 `site-config.js` 的 `SITE_MODE` 会全局生效；`gate.js` 是 `device-check.js + anti-bot.js` 的生成物，改源文件后按头部说明合并，不直接手改生成物。
- 规则与后台：改 `firestore.rules` 或 `maomao-admin-api` 前先在测试环境/控制台确认，发布后回读并做未登录/普通用户/站长三类验证；规则发布记录和备份说明写在 `docs/firestore-rules.md`。
- 上线后等 GitHub Pages 构建完成，再用真实浏览器打开线上页面核对（Cloudflare 前置对无头浏览器 UA 有挑战，验证时用普通浏览器 UA）；需要回滚时用 `git revert <commit>`，不改写远端历史。

---

## 2027-01-02 · 全量请求面板 + 站长功能 API Token 全覆盖

- **后端**（`maomao-admin-api` 构建 `sec-20270102-1`）：新增 `POST /api/edge-log/list`、`POST /api/edge-log/stats`（代理 Cloudflare Analytics Engine SQL 只读查询，凭据仅来自 Render 环境变量 `CLOUDFLARE_AE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` / 可选 `CLOUDFLARE_AE_DATASET`；缺配置 503、上游失败 502、凭据绝不回显或记日志）；新增 11 个站长内容管理接口：博客 `GET` 对应的 `POST /api/owner/blog/list|save|delete`、公告 `POST /api/owner/announcement/get|save`、排行榜成绩 `POST /api/owner/scores/list|upsert|delete|delete-player`、呼吸灯 `POST /api/owner/special/get|save`。全部走 `requireOwnerOrToken(scope)`，Token 调用/拒绝写入 `owner_api_audit`；Token 管理/Passkey/登录/普通用户/公开蜜罐继续拒绝 API Token。
- **Scope**：共 22 个（20 个可用 + 2 个保持未接入：`owner:users.write`、`owner:honeypot.write`）；新增敏感只读 scope `owner:edgelog.read`，`defaultSelected:false`，Token 创建面板默认不勾选并显示「敏感 · 默认不勾选」。其余可用只读 scope 默认勾选、写入默认不勾选。见 [`docs/owner-auth.md`](./docs/owner-auth.md)。
- **前端**：`/owner/?tab=requests`「全量请求」只读面板（`owner/edge-log.js?v=1`、`owner/edge-log.css?v=1`）：懒加载、时间/IP/路径/UA/状态码/方法/国家/标签筛选、每页 20–200、上下页、加载/空/错/503 未配置/采样提示、保留约 3 个月说明，日志字段全部 `textContent` 渲染；普通用户/未登录不可用且不请求。旧「访问记录」面板保持不变。版本：`owner/owner.js?v=20`、`owner/owner-nav.js?v=6`、`owner/api-tokens.js?v=2`、`blog/blog-admin.js?v=5`（`scripts/build-blog.mjs` 重建 `blog/index.html`）、`games/admin.html` 迁移站长 API。
- **测试**：后端 `npm test` 全量 64 项通过（`owner-auth.test.js` 20 项覆盖 edge-log 筛选/分页/采样/503/注入/认证矩阵与博客/公告/排行榜/呼吸灯 CRUD、校验与 scope 边界）；前端 `owner-edge-log.test.cjs` 4 项、`owner-auth-v17.test.cjs` 10 项、`dialog-public-v16.test.cjs` 5 项、`registry-consumers.test.cjs` 5 项、`visit-log-v20.test.cjs` 5 项、`build-blog-v19.test.cjs` 3 项等通过。详见 [`docs/owner-center.md`](./docs/owner-center.md)、[`docs/cloudflare-access-log.md`](./docs/cloudflare-access-log.md) §8。
- **上线核对（2027-01-02）**：Render `GET /api/health` 返回 `{"ok":true,"build":"sec-20270102-1"}`；未授权调用 `POST /api/edge-log/list|stats`、`/api/owner/blog/list`、`/api/owner/announcement/get`、`/api/owner/scores/list`、`/api/owner/special/get` 均 401，无效 API Token 调 `/api/edge-log/list` 返回 401「API Token 无效」；`OPTIONS /api/edge-log/list` 预检 204，允许 `GET,POST,DELETE,OPTIONS` 与 `Authorization,Content-Type`；公开联机榜回归 200。线上 `/owner/?tab=requests` 已加载 `owner.js?v=20`、`owner-nav.js?v=6`、`api-tokens.js?v=2`、`edge-log.js?v=1`、`edge-log.css?v=1`，已移除 `firebase-firestore-compat.js`；`blog-admin.js?v=5`、`games/admin.html` 已切换到站长后台 API；`/blog/` 引用 `blog-admin.js?v=5`。
- **仍需站长本人做**：登录 `/owner/?tab=tokens` 创建带 `owner:edgelog.read`（及按需其它 scope）的 API Token 做真实验证；Token 明文只在本机保存，不发聊天/仓库。`firestore.rules` 未改动，仍为仓库已改待发布状态。

## 2027-01-02 · 界面改版（小游戏大厅 / 站长导航 / 站长总览）

- **小游戏大厅**：`games.html` 的 13 张卡从三个分类各自 auto-fill（桌面 4/2/2/4/1 零散排布、手机单列 1820px 高）改为限宽容器内统一弹性网格：桌面 5 列（5/5/3，最后一行居中）、平板 3 列、手机 2 列、≤350px 单列，间距 10px、等宽等高、图标统一、简介固定两行、模式徽章单行不换行/不裁切；分类保留语义（读屏与筛选计数）但视觉展平不占行，筛选/棋类 3×2 排满/`#mini-games` 锚点/塔防与排行榜入口/注册表唯一数据源/无 JS 13 卡兜底全部保留。首页 `index.html` 的 13 张静态小游戏入口也用同一套 5/3/2/1 列、最后一行居中的内联样式（只改布局，不改卡片内容/链接）。
- **站长后台导航**：`owner/owner-nav.js` 增加五组 `NAV_GROUPS`（总览 / 内容 / 互动与用户 / 数据与安全 / 系统），`owner/owner-admin.css` 用分组小标签 + 细分隔线 + 统一 40px 高/10px 内边距/10px 圆角按钮；桌面单行，≤980px 显示「左右滑动查看更多 →」提示且分组区横向滚动，页面不横向溢出；11 项 key/href、`OwnerAdminNav` 接口、角标与权限显隐不变；六个引用页统一 `owner-admin.css?v=6` / `owner-nav.js?v=7`。
- **站长总览**：`owner/index.html` + `owner/owner.css` + `owner/owner.js` 重排为紧凑标题栏（最后更新时间 + 刷新）、4 个等高 KPI 状态块（文章/当前公告/留言/蜜罐）、下方三张紧凑内容卡（公告正文默认 3 行可展开、最近留言 3 条单行摘要、蜜罐最近事件 3 条单行摘要）与 4 列「更多工具」；保留全部真实接口与 loading/空/失败/权限状态、旧快捷按钮 id（仅移除重复的 `ovNewPostBtn2`），新增 `#ovUpdatedAt`/`#ovAnnEnabled`/`#ovAnnToggle`/`#ovMsgNum`/`#ovHpList`；桌面总览高度约 971px → 562px，按钮统一 44px 高，空/错误态在测试中覆盖。
- **版本**：`sw.js` `CACHE_NAME="maomao-v167"`、`main.js?v=72`（注册 `/sw.js?v=167`）、`owner/owner.css?v=8`、`owner/owner-admin.css?v=6`、`owner/owner.js?v=21`、`owner/owner-nav.js?v=7`；`sw.js` CORE 的 `main.js` 条目同步 v72。
- **验证**：新增 `games/test/redesign-lobby-owner.test.cjs` 4/4（静态版本/结构；1366/768/390/320 网格、筛选、徽章、无溢出与亮暗；导航五组、总览 KPI/内容卡对齐、展开收起、快捷入口；空数据/接口失败状态）；相关回归 `owner-edge-log` 4/4、`owner-auth-v17` 10/10、`dialog-public-v16` 5/5、`registry-consumers` 5/5、`visit-log-v20` 5/5、`site-status-v18` 6/6、`round11-skeleton` 12/12、`round11-infra` 10/10、`round11-integration` 7/7、`dialog-component-v16` 7/7、`build-blog-v19` 3/3、`game-registry` 5/5、`tictactoe-rules` 10/10 全部通过。对比截图（改版前/后、桌面+手机、深色+浅色、三页及首页小游戏网格）随交付说明附上，存放于本地验证目录 `_tmp/ui-redesign/shots/`（不提交二进制）。

## ✅ 历史验收与发布状态（2026-12-31）

- **已上线且已核对**：前端 `main` 最新提交与此仓库一致；后端 `maomao-admin-api` 当前线上 build `sec-20261231-4`（`/api/health` 实测）。线上 `/owner/` 加载最新 owner 脚本与 `owner/visit-log.js?v=5`，`/sw.js` 为 `maomao-v166`；主页实测 `site-shell.js?v=37`、`main.js?v=71`、`login.js?v=33`，页脚只保留一个真实状态（`data-site-status` 数量 1，不显示“当前：live”），显示“站点：在线”，探针 `HEAD /status.json` 返回 200；`/owner/` 同样只有一个站点状态；`/blog/` 实测主题首帧同步、内联 critical CSS、favicon 与 `aria-busy`/骨架收尾，`/blog/2026-12-29-site-art/` 的 favicon/站名与 `sitemap.xml` 的 2026-12-31 更新均已上线；`/owner/` 脚本 owner.js v19 / owner-nav v5 / owner-security v1 / api-tokens v1 与两个新面板存在，无 pageerror、无横向溢出（2026-12-31 部署后 Playwright 核对）。本地新增页脚探针、build-blog 生成器、硬件/摄像头禁用存储主题读取测试与 Firestore Emulator 规则单测通过；**2026-12-31 晚 PC 全量复核**（Windows / Node 24.22.3 / Firefox 162 / playwright-core 1.66.1；40 个 `games/test/*.test.cjs` 逐文件单独进程串行运行）：合计 **tests 363 / pass 363 / fail 0 / cancelled 0 / skipped 0**（含 build-blog-v19 3 项、theme-storage-v19 2 项、owner-auth-v17 10 项、round11-skeleton 12 项等；其中 owner-auth-v17、round11-skeleton 慢机首次各偶发 1 项时序失败、重跑通过；单进程一次合跑 40 个文件仍偶发慢机时序超时，故以逐文件复核为准，运行方式见上方第 328 行附近注释），后端 `npm test` **59/59 通过**，Firestore Emulator 规则单测 **34/34 通过**。
- **已有真实记录但仍需区分范围**：站长已确认真实 Passkey 登录成功（修复 credential ID 编码与 Custom Token 声明后）；真实 API Token 只读业务接口 200、管理接口 403、撤销后 401；公开联机榜只读 GET 返回 4 个空榜；新建的 `scripts/test-firestore-rules.cjs` 在 Emulator 中 34/34 通过（**仅 Emulator，不是线上**）。
- **仓库已改但未发布**：`firestore.rules` 自 2026-12-25 后未发布；待发布 `tictactoe` 白名单、`visit_logs`/`owner_*` 显式拒绝、`isOwner()` 的 `ownerPasskey` 通道。**本机没有 Firebase 发布凭据**；Emulator/JDK 25/Firebase CLI 已安装并实跑，发布步骤见 [`docs/firestore-rules.md`](./docs/firestore-rules.md)。在发布前，tictactoe 本地成绩上报有被旧规则拒绝的风险（未写真实成绩验证）。
- **代码写了但未通过真实环境验收**：移除邮箱密码 provider 后的 Passkey-only 登录/刷新、Google/GitHub 备用、旧会话失效、Passkey-only Firestore 直写；旧通行密钥删除最终结果（需站长确认）；API Token 写 scope/过期/全部撤销/管理 UI 全流程；普通账号重新登录与忘记密码真实邮件；站长中心真实 Firestore 写入、访问记录删除/清空；真实账号联机胜局/Firestore 事务与索引/多设备；真机 TTS 170MB、微信/QQ 分享抓取、TalkBack/Safari/iOS/微信浏览器、真实 4G/桌面 Lighthouse、SW 线上旧缓存升级、新 4 款音效真实试听。
- **明确未做/待站长决定（不要当成已完成）**：站长邮箱站内修改（站长已明确暂缓）；隐私说明页口径、主站 CSP、Turnstile 服务端校验、App Check、配额；API Token 保持未接入的 2 个 scope（`owner:users.write`、`owner:honeypot.write`，无实际 UI 写操作、面板禁选；其余 20 个可用 scope 已覆盖，2027-01-02 起含敏感 `owner:edgelog.read`，未放宽 Firestore 规则）；塔防无障碍（独立仓库、未排期）；共享 CSS 裁剪与 JS/CSS 压缩（保留教程注释，未做）。这些是产品/范围决定，本轮不擅自大改。
- **2026-12-31 收尾修复（本轮）**：`updateAccountMenu` 将 Firebase 匿名游客按“游客/未登录”空态处理，不再显示绑定/改密入口（owner-auth-v17 新增第 7 项回归，10/10 通过）；hardware-lab 与 camera-test 共 31 个页面主题读取改为 `(window.MMTheme ? window.MMTheme.read() : null)`，禁用存储时不再抛 SecurityError 中断后续脚本（`theme-storage-v19.test.cjs` 静态 + 真实浏览器 2/2 通过）；匿名菜单、生成器、禁用存储三类新增用例已纳入本轮相关回归测试。`README`、`docs/代码注释说明.md`、`docs/开发入门.md` 已同步；Go 有气死子终局简化仍属有意规则限制，Turnstile/contact 前端边界与隐私页权限流程未改，列为产品/安全决定。
- **2026-12-31 第十九轮（访问统计真实状态 + 页脚单一状态）**：`owner/visit-log.js?v=5` 统计区改为 idle/loading/ready/error；pending/重试显示“读取中…”且不出现“—”，失败/超时显示“读取失败”和“统计读取失败，可点刷新数据重试”；90 秒超时（AbortController + Promise.race），网络/超时/5xx 自动重试一次，401/403 不重试并保留现有登录/权限提示；列表加载逻辑不变，统计失败时列表仍正常显示。`site-shell.js?v=37` 移除静态“当前：SITE_MODE/live”，只保留 `站点：<code data-site-status>` 一个真实状态；`window.SITE_IS_LOCAL`/file:// 显示“本地预览”且不发探针，HEAD 探针阈值/轮询/暂停逻辑保留。版本：`site-shell.js?v=37`、SW `maomao-v166`、`main.js?v=71`（注册 `/sw.js?v=166`）、`owner/visit-log.js?v=5`（owner/index、owner/honeypot 同步）；`status.json` 仍不进 CORE。新增 `games/test/visit-log-v20.test.cjs` 5 项；`site-status-v18.test.cjs` 扩为 6 项（单一状态、iPhone UA、本地预览）。后端 `/api/visit-log/stats` 未改。真实 Render 冷启动/真机读屏器仍需站长验证。
- **build-blog 生成器已同步（2026-12-31 修复）**：`scripts/build-blog.mjs` 的模板与 V 表已对齐当前线上 `blog/index.html`（主题首帧同步移到 head、favicon 全套、星屑小站标题/og:site_name、内联 critical CSS、site-skeleton.css、图标 css/js 分版本、博客骨架 watchdog、分享 meta）与已迁移跳转页；重新运行 `node scripts/build-blog.mjs` 的产物与线上页逐字节一致（仅 sitemap 的 /blog/ lastmod 按构建当天更新），连续两次构建哈希一致，草稿不发布、`blog/post.html` 不被改写。验证测试：`games/test/build-blog-v19.test.cjs`（3 项，含临时静态文章夹具）；验证方法见 [`docs/代码注释说明.md`](./docs/代码注释说明.md)。
- **仅站长可做**：发布 Firestore 规则并回读/三身份回归；确认旧通行密钥删除结果；注册第二把 Passkey/绑定 Google/GitHub 备用后手动移除密码 provider；真实普通账号邮件、真实账号联机胜局（不要写假成绩）、真机/读屏器/分享/4G/Lighthouse 验收；删除 2026-12-28 留在真实 Firestore 的测试访问记录 `/_visit_log_deploy_check_`。具体清单见 [`docs/owner-auth.md`](./docs/owner-auth.md) 与 [`docs/owner-center.md`](./docs/owner-center.md)。

---

## 🔄 最近更新

- **2027-01-03（全站页面切换加载遮罩接入 + 高清源图）**　站内跳转接入全站加载遮罩：点击普通站内链接后显示星屑站标呼吸 GIF，原生 View Transitions 与基础淡出分支统一显示遮罩并让出一帧绘制后立即导航，不设固定展示时长，新页接管、后退、Esc 取消与 1.8 秒兜底都会收起遮罩；加载 GIF 升级为 288×288 高清源图（页面 CSS 仍按 96px 显示，≤520px 时 80px，按 3× 屏准备），URL 升为 `page-loader.gif?v=2` 以绕开旧缓存；`round11-infra`、`round11-integration`、`round11-skeleton` 等相关回归通过。版本：`js/mm-transitions.js?v=7`、`site-config.js?v=13`（页面引用同步）、`sw.js` `CACHE_NAME="maomao-v169"`（CORE 30 项）、`main.js?v=74`（注册 `/sw.js?v=169`）。
- **2027-01-01（桌面 Chrome 159 的 Lighthouse 七页复测 + 全站注释标准统一）**　① 2027-01-01 凌晨在 Windows 10 桌面 Chrome 159（Lighthouse 13.9.1，`--preset=desktop`）对当前版本 7 页（`/`、`/blog/`、`/games.html`、`/games/snake.html`、`/games/fish.html`、`/tts-web/`、`/owner/` 未登录）做桌面复测，7 页均一次成功，分数与扣分项见 [docs/lighthouse.md](./docs/lighthouse.md) §8；只记录观察，不改性能代码；移动端分数仍为 2026-12-27 旧记录，当前版本移动端复测、真实 4G/真机/Safari/微信/QQ 未做。② 全站注释标准统一：新增根目录 [AGENTS.md](./AGENTS.md)；README 增加「维护约定 / 代码注释」小节；[docs/代码注释说明.md](./docs/代码注释说明.md) 的长期约定改为统一标准并补「2027-01-01 注释标准统一轮」结果；[docs/开发入门.md](./docs/开发入门.md) 的阅读顺序与改代码约定同步；[docs/原创图标说明.md](./docs/原创图标说明.md) 增加第七节收容从 `site-icons.js` 文件头移出的长导读。③ 本轮为纯注释/文档改动：全站原创源码过长文件头统一压到 2～15 行、清掉日期注记与装饰符号，去注释等价校验 111 个源码文件全部一致；**未改任何业务逻辑、未递增 `?v=` / `CACHE_NAME` / `VERSION`**，也没有改 `gate.js`（生成物）、`firestore.rules` 与第三方目录。
- **2026-12-31（站长通行密钥真实登录修复 + 旧 key 任意站长 Passkey 删除 + API Token 只读/撤销实测 + 页脚站点在线状态 + 规则 Emulator）**　① 后端 `maomao-admin-api` 连续修复：`sec-20261231-2/3/4` —— Passkey credential ID 以字节传入 SimpleWebAuthn（否则 allowCredentials/excludeCredentials 变空）、Custom Token/用户声明带 `ownerPasskey:true` 与 `email_verified:true`、删除遗失的通行密钥允许用任意一把已注册的站长 Passkey 授权（挑战仍绑定目标，验证实际使用的凭据并更新其 counter/lastUsedAt，再删除目标）；删除仍保留最后一个登录方式保护。② 前端共享页脚新增独立“站点：在线/离线”探针（`status.json` + HEAD，5s 超时/连续 2 次失败才离线/在线 60s、离线 30s/页面隐藏暂停），原“当前：live”保留；`site-shell.js?v=36`、`main.js?v=69`（注册 `/sw.js?v=164`）、SW `maomao-v164`，新增 `games/test/site-status-v18.test.cjs`（4 项通过）。③ Firestore 规则仓库版把 `isOwner()` 扩为 UID +（`email_verified` 或 `ownerPasskey`），保留旧通道；新增 `firebase.json`、`scripts/test-firestore-rules.cjs`，Linux 下 Firebase CLI 16 + JDK 25 + Emulator 实跑 **34/34 PASS**；**规则仍未发布**，Emulator 不等于线上。④ 修正注册验证邮件发送失败时未 `signOut` 的问题（`login.js` 失败也先登出再提示，未验证登录重发失败也保持登出并如实提示）。⑤ 后端 owner-auth 自动测试扩至 15 项、前端 owner-auth 8 项；`docs/owner-auth.md`/`owner-center.md`/`firestore-rules.md`/`firestore-rules-cases.md` 更新到当前真实状态。
- **2026-12-30（第十六轮：全站原生弹窗统一 MMDialog + 用户可见 emoji 清零）**　① **统一弹窗**：`site-icons.js` 内建唯一页内弹窗层 `MMDialog`（`alert`/`confirm`/`prompt`/`choice`/`isOpen`；`window.alert` 也一律页内排队并返回 undefined）；`site-icons.css` 增加输入/选择/危险按钮/滚动锁/亮暗样式。支持 FIFO 队列、`role=alertdialog`/`aria-modal`/`aria-labelledby`/`aria-describedby`、Tab 圈闭与焦点归还、Esc/遮罩/关闭按钮取消、`mm-dialog-open/close` 事件；确认默认危险红时焦点在取消，prompt 支持预填/placeholder/校验/Enter，choice 用于兵升变四选项。② **全站迁移**：11 个游戏页的重置统计/认输/重开/切换人数/破产/联机认输等全部改 `await MMDialog.confirm` 并做二次状态核对与防连点；兵升变（本地/联机）改带棋子字形的页内选择，AI 自动升变不弹窗；`games/admin.html` 改分改 `MMDialog.prompt`（预填 + 「分数无效」校验），删记录/删玩家改危险红确认；`login.js` 解绑、`contact.js`、`weather.js`、首页检查更新、`tts-web` 清理模型缓存（移除第二套 `#clearDialog`）、`blog/blog-admin.js` 删除文章、`owner/visit-log.js` 删除/清空/IP 详情删除、`owner/owner.js` 旧浏览器回退、`games/contact-manager.html` 删除留言均统一；页面 `window.alert` 同步返回 undefined，所有提示状态更新在弹窗前完成。③ **emoji 清零**：`owner/index.html` 显式使用 PNG（蜂蜜罐/索引卡等），公告 placeholder 去除扩音器；`owner/honeypot.html` 补 `site-icons` 并把锁图标换成 PNG；`site-icons.js` MAP 补 🍯/🗂️/🗂/📇；全站运行时页面 `<title>` / meta 清除 emoji，未启用自动图标增强的页面正文无裸露 emoji（棋盘棋子字形、评分星、箭头、对勾、引号等功能符号保留）。④ **新图标**：`assets/icons/icon-tool-honeypot.png`、`assets/icons/icon-ui-index.png`（96×96 RGBA 透明底，星屑软陶风格，生成脚本 `scripts/generate_icons_v16.py`），进 `sw.js` CORE（29 项）。⑤ **暂停与回归**：蛇/鱼循环与五子棋/井字棋/国际象棋/围棋/中国象棋 AI 在 `mm-dialog-open` 期间暂停、关闭恢复；新增 `games/test/dialog-component-v16.test.cjs`、`dialog-games-v16.test.cjs`、`dialog-public-v16.test.cjs` 覆盖组件、11 页重置、AI 暂停、围棋认输、飞行棋/大富翁确认、兵升变（本地/联机/AI）、admin/登录解绑/留言/天气/更新/TTS/博客后台/留言管理/访问日志；版本：`site-icons.js?v=2`、`site-icons.css?v=4`、`sw.js?v=162`（`maomao-v162`）、`main.js?v=67`、`tts-web` `tts-web-v42` + `app.js?v=33`。
- **2026-12-30（第十一轮：13 游戏统一「中国象棋」标准模板 + 页脚贴底 + 加载性能/SW/公告 + 弱网骨架屏）**　① **统一模板**：新增 `games/game-template.css`/`game-template.js`（gt-* 组件）；13 款游戏页整页骨架统一为：`gt-topline`（kicker + 面包屑 + 唯一 `.gt-back` 返回游戏大厅）→ `gt-hero`（居中图标+标题+模式标签+简介+`gt-actions` 规则/联机/页面专属按钮）→ `gt-play`（状态条/状态 + 圆角玻璃卡片包棋盘/主面板 + `gt-controls` 底部动作组）→ `gt-info` 两栏（「本机战绩」4 个真实 `.gt-stat` 块 + 说明；「规则速览」4–6 条真实要点 + 查看完整规则）→ `gt-tagline` → 全站页脚；各页旧 hero/旧返回/重复标题/旧按钮栏清理（保留原棋盘/棋子/卡牌/插画/图标/音效美术与全部 DOM id/事件/脚本/联机逻辑）；隐藏 site-shell 在游戏页的重复面包屑（模板自带），只留一个返回入口；`.gt-btn` 统一主/软/金/危险/青釉按钮与 hover/pressed/disabled/focus；各页规则入口保留（板类用 details/信息卡、联机用共享弹窗）。② **页脚贴底**：`site-system.css`/`game-layout.css` 给 `body.mm-page`/`body.mmg-page` 加纵向 flex、`main`/内容区 `flex:1 0 auto`、`.mm-footer{margin-top:auto;flex-shrink:0}`，保留页脚上方留白；404 @1440×2400 页脚下空白 844→0、@390×2000 132→0，2048/ranking/admin/owner/music 空白 751/783/1272/1355/728→0，长页 110px 留白不变；朋友链接仍仅首页页脚。③ **加载性能**：SW 导航改为**缓存优先 + 后台更新**（首次无缓存仍等网络，断网回同页→首页→404→503）；`CORE_ASSETS` 26 项/约 6.66MB → **25 项/约 0.95MB**（只首屏外壳+共享模板/骨架，图标/游戏素材/分享卡/页面按需运行时缓存；升级少下约 5.7MB）；慢网二次导航 DCL 1751→747ms；公告先立即显示静态/7 天缓存 + 2.5s 超时后台刷新（Firestore 慢 3s 时公告 4.2s 无→984ms 显示静态）；`visit-log` 改 load/idle 后 + 8s 超时/隐藏页延后；`site-config` 的 Firebase/过渡脚本 load+idle 按需 + `loadScriptOnce` 单例去重（未复现 games.html 重复 Firebase 请求，仍做防御去重）；移动端/后台/`prefers-reduced-motion` 去 backdrop blur/重阴影、下方内容 `content-visibility`、移动端背景 fixed→scroll；SW 安装字节 -86.2%。④ **弱网骨架屏**：新增 `site-skeleton.css` + `js/site-skeleton.js`（`MMSkeleton`，120ms 防闪/9s 超时/错误+重试/aria-hidden/aria-busy/明暗/reduced-motion）；排行榜本地总览/前 20 行/联机列表、联机选择弹窗/大厅/房间座位/重连条、博客列表、后台/玩家汇总列表、首页动态区、大厅筛选胶囊都有同形骨架；首页/大厅/排行榜/博客加内联 critical CSS + 初始骨架（外链 CSS 慢时先出框架）；`mm-transitions` 站内跳转 120ms 后顶部进度条 + 旧页保留到新页接管（不延迟跳转/不双页叠）；静态正文不藏；空/错/超时用真实状态不是骨架。13 游戏页补内联 critical CSS + 共享模板/骨架资源（`/site-skeleton.css`），联机区骨架由 online-client 自带。⑤ 版本：`site-system.css?v=29`、`site-config.js?v=11`、`site-shell.js?v=35`、`game-layout.css?v=5`、`online-client.js?v=7`、`mm-transitions.js?v=5`、`visit-log.js?v=2`、`main.js?v=67`、SW `maomao-v162`（CORE 26）、新增 `game-template.css?v=3` / `game-template.js?v=1`、`site-skeleton.css/js?v=1`。⑥ 测试：`round11-infra` 10/10、`round11-skeleton` 12/12、`round11-final-regressions` 等新增回归；13 游戏模板浏览器冒烟（5 休闲 6/6、4 棋类 16/16+玩法 4/4、4 复杂页 16/16）；核心布局/骨架慢网/页脚基线改后均已实测（详见 `audit18-20261229/*/REPORT.md`）。本轮另做全站点名审计与 13 游戏逐页截图看图（结果/截图见 `audit19-20261230/` 与最终汇报）。　⑦ **全站点名审计后的补修（2026-12-30）**：`blog/blog.css` 手机端 `.blog-layout` 改 `minmax(0,1fr)`（长代码块把文章撑到 658px 的横向裁切；`blog.css?v=7`）；独立于 site-shell 的 `/render.html`、`/old-admin/index.html`、`/tts-web/index.html` 各自补纵向 flex 页脚贴底（审计时 2400 高视口页脚下空白 1422/854/1302px → 0）；`.gt-tagline` 共享补 `box-sizing:border-box` 修 5 款休闲页 390 宽 22px 横向溢出（`game-template.css?v=3`，5 页另留页内补丁）；snake 窄屏星屑装饰右移 5px 溢出；fish/chess 两页旧 `#gameMain button`/`.dark-mode button` 背景规则限定 `:not(.gt-btn)`，恢复统一按钮渐变；`camera-test/index.html` 与 `hardware-lab/tests/vibration.html` 标题统一；`blog.css` 版本 v7。审计证据/逐页矩阵/截图在 `audit19-20261230/{core,labs,games,online}/REPORT.md` 与 `audit19-20261230/pages/`。
- **2026-12-29（第十轮：小游戏大厅分类 + 排行榜重做 + 统一注册表/接口 + 统一美术 + 全站体检；含第九轮遗留项处理）**　① **统一名字**：`airplane` 显示名改「飞行棋」（旧“飞机棋”清零）、`fish` 大鱼吃小鱼、`typing` 打字测试、`chess` 国际象棋、`tictactoe` 井字棋（消失版）、`xiangqi` 中国象棋、`junqi` 军旗；内部 id/文件名/协议键/数据键不动。② **前端唯一注册表** `games/game-registry.js`（UMD，无 DOM）：13 款登记 id/显示名/href/图标/简介/主分类/真实模式/人数/本地成绩榜 {best,unit,min,max}/联机胜场榜 {supported,unit,limit=50}/联机人数；本地榜 9 款、联机胜场榜 4 款（chess/gomoku/go/tictactoe）、可联机 8 款；飞行棋/大富翁/军旗/中国象棋榜单为 null（不造假榜）。③ **大厅** `games.html` 按三分类分区块、筛选按钮 全部 13/棋类对弈 6/桌面聚会 2/休闲单机 5/只看可联机 8、模式徽章、静态分组无 JS 兜底、每款只出现一次。④ **排行榜** `games/ranking.html` 重做：本地成绩（默认）/联机胜场双一级 tab（键盘方向键/Home/End）、本地榜分类筛选+游戏下拉+总览只显示有成绩游戏前 3+紧凑空榜区+单游戏前 20、VIP/站长管理入口/XSS 转义/只收 >0 与上限过滤保留；联机 tab 4 款只读后端、加载/空/错/重试/刷新状态、两数据源 provider 分离不合并。⑤ **上报/管理/玩家页** `report.js` 的 GAME_LIMITS/LABELS/UNITS、`admin.html`/`allplayers.html` 清单改由注册表生成（无 registry 时 fallback 与注册表逐项一致，测试保证）；`reportScore` 签名/docId/字段/firestore.rules 未改。⑥ **后端统一**：新增 `online-games.js` 的 `ONLINE_GAMES`（8 款 id/name/engine/capacity/minPlayers/leaderboard/单位/上限/口径），`online-engines.js` 的 engines/GAME_INFO 与 `online.js` 的 LEADERBOARD_GAMES 全部从它派生；协议/路由/响应/权限/幂等/容量/榜语义保持（未知 game 由此前可能 500 收紧为 409）；新 4 款不接榜。⑦ **统一美术/交互**：共享 game-ui.js 给鱼/蛇结算遮罩补 Tab 焦点圈定、蛇 `aria-modal=true`；围棋 h1 重复五子棋图标修复；军旗 390 简介截断修复；象棋规则按钮移到页首首屏；13 页 × 390/1440 × 亮暗矩阵 0 console error/0 溢出/0 可见按钮<44/弹窗 X/Esc/焦点合格（保留各游戏棋盘/棋子/卡牌特色，未重画美术）。⑧ **第九轮遗留项**：2048 `game2048_stats` 非对象/缺字段/负数/小数/Infinity 等坏存档整份回退 0（不再 undefined），蛇/鱼坏最高分回退 0（不再 NaN），正常存档不丢；猜数字输入只接受纯十进制整数字符串（拒绝 5.0/100.0/1e2/+5/0x10/小数/负数/空/超长，计次/上报/排行口径不变）；Stockfish 加 15 秒看门狗（超时提示+终止当次 Worker+普通 AI 补手；旧 bestmove 不落新局）、页面写清“切模式不自动重开（保留棋盘）”；围棋本地新增「认输」（双人按当前行棋方、人机判玩家负，终局禁用、只记一次）并补规则弹窗（有气死子不自动清、停手两次等）；国象 `isInsufficientMaterial()` 改为 K vs K、K+B vs K、K+N vs K、K+B vs K+B 同色格象才自动和棋；军旗本地认输改为任意时刻/可选认输方、终局禁悔棋、文案同步；飞行棋 3–4 人终局给出完整名次（第 1=胜者，其余按 已到终点架数→总进度→座位顺序；2 人局与战绩口径不变；本地与联机结果/日志一致，后端 `airOutcome` 带 `ranking`）；联机终局条注明不支持同房再来一局（返回大厅重开），终局离开 best-effort `/leave`（不阻塞、失败静默、幂等），轮询失败≥2 显示「网络不稳定，正在自动重试…」并在恢复后清除；文档写明 chess 服务端 relay/no 走法校验与 go 只校坐标/停手边界。⑨ 新增测试：`game-registry.test.cjs`、`registry-consumers.test.cjs`、`ranking-redesign.test.cjs`、`game-ui-audit10.test.cjs`、`regression-single5b.test.cjs`、`regression-board4b.test.cjs`、`regression-new3b.test.cjs`；后端 `npm test` 44 项全绿。
- **2026-12-29（第九轮：朋友站链接改为仅首页页脚）**　共享 `site-shell.js` 页脚模板不再无条件输出朋友站 `<li>`；按 `window.location.pathname` 去尾斜杠归一化，仅 `/`、`/index.html`、`/index.htm` 为首页时插入（query/hash 自动兼容），`/blog/`、`/games.html`、`/games/*`、`/owner/`、`/404.html` 等页面页脚 DOM 里没有该节点（非 CSS 隐藏）。首页保持同款普通文字 `<a href="https://naixudawang.top/" target="_blank" rel="noopener">朋友站：naixudawang.top</a>`，与相邻页脚链接同字号/同色/同 hover/44px，未进首屏、顶栏、公告、游戏入口/卡片/弹窗，也没有图标/加粗/动画/新分区。版本 `site-shell.js?v=35`、SW `maomao-v162`（CORE 仍 244）、`main.js?v=67`（注册 `/sw.js?v=162`）。同一轮还对 13 款小游戏做了专项实测与修复：① 2048 首次合出 2048 同时无路可走时不再跳过结束结算（此前停在死局、不存最高分/不上报/不重开），重置统计按钮恢复 44px；② 五子棋满盘且最后一手不成五判和棋（此前卡在“轮到白棋”）；③ 围棋简易劫点只在“提掉恰好一子且提子方为单子”时成立，提子方多子时对方可合法回提；④ 国际象棋 AI 升变不再弹人类 prompt（普通 AI 升后、Stockfish 按 UCI 字符）、Stockfish 加载失败/无走法/非法走法降级普通 AI 不再卡“思考中”、三次重复 FEN 改为换手后再记录（此前真实对局永不触发）、易位分支补三次重复/五十步/子力不足判和；⑤ 军旗明棋终局后禁止悔棋（按钮禁用 + undo 守卫，此前终局可被回退）；⑥ 大富翁拍卖未能复现站长描述的规则死锁（本地 2–8 人 27/27、联机 2 人全流程、规则状态机 n=2..6 穷举均通过）：把“最高出价者异常成为当前竞拍者仍可点放弃只报错”改为禁用+原因，并在拍卖成交/流拍结束时本地与联机都补可见 toast（此前待办栏立即消失、结果只进战报，易被误认为“谁都买不了”）；⑦ 新增回归测试 `games/test/regression-single5.test.cjs`、`regression-board4.test.cjs`、`regression-new3.test.cjs`、`monopoly-auction-ui.test.cjs` 及 `monopoly-rules.test.cjs` 拍卖矩阵；联机专项：API 权威/安全/生命周期矩阵 635/635、8 款游客双上下文 E2E 122/122、账号(站长)+游客混合房 19/19（冻结快照 221bd78，真实后端 online.js+内存 store+mock JWT），未发现新的功能/安全 bug，记录已知边界（chess 服务端 relay、go 服务端只校坐标/停一手、联机无再来一局、终局离开不调服务端 leave 的 P3、个别旧测试 `?v=1` 过时断言）。详见 `/storage/emulated/0/dsh/audit14-20261229/` 各 REPORT。
- **2026-12-29（第八轮：页脚低调朋友站链接；第九轮已修正为仅首页页脚）**　只在 `site-shell.js` 共享页脚的「做的东西」链接列表末尾追加一条普通 `<li>` 文字链接「朋友站：naixudawang.top」→ `https://naixudawang.top/`（`target="_blank" rel="noopener"`）；与相邻页脚链接同字号、同颜色、同 hover、同 44px 触控高度；未放进首屏、顶栏/导航、公告条、游戏入口/大厅卡片/推荐位、弹窗、图标或任何动效，未改布局/配色/SEO/统计。版本 `site-shell.js?v=35`、SW `maomao-v162`（CORE 仍 244）、`main.js?v=67`（注册 `/sw.js?v=162`）。
- **2026-12-29（第六轮：后台公告条修复 / 联机站长徽章 / 欢迎与彩蛋重做 / 站点图标头像与站名更新）**　① 修复 `owner/owner-admin.css` 的通用 `body.mm-admin-page button` 规则污染 site-shell 公告条 `.mm-announcement-btn` 与顶栏图标：按钮样式限定到 `main button`（覆盖 6 个后台页面含 `#ownerDialog`/honeypot 看板），公告条恢复轻文字「查看详情」+ 透明 44px 图标按钮，后台主/次/危险/表单按钮保持 44px 与配色；`owner/owner-admin.css?v=5→5`。② 联机站长标识：后端 `maomao-admin-api/online.js` 的房间脱敏视图 `seats[]`/`you` 增加服务端判定的 `isOwner`（仅真实 Auth token UID 等于 `OWNER_UID` 的账号为 true；游客/普通账号 false；不暴露 UID/email/token，客户端不能自报，不影响权限）；前端 `js/online-client.js` 大厅座位、共享对局条及飞行棋/大富翁玩家列表在站长昵称旁显示「站长」小徽章（毛玻璃/软陶风格）。③ 重做欢迎回来特效（`owner-welcome.css/js`）：星屑软陶+深紫毛玻璃小卡片、奶油白字、四角星/星屑流光、青绿/柔金点缀，约 2 秒自动淡出；保留仅站长主动登录成功播一次、`role=status`、`pointer-events:none`、`prefers-reduced-motion` 降级。④ 重做首页头像彩蛋（`style.css`/`main.js`/`index.html`）：删除旧金色流光/大小圆环重复定义，改为头像上方软陶彩蛋徽章 + 四角星/星屑粒子、轻扫光、约 2 秒淡出；保留连点 10 次触发、前 9 次无反应、触发归零、刷新清零、不写存储/不发请求、连续触发可重播不叠节点、`prefers-reduced-motion` 简化。⑤ 紫色星芒站点图标/头像与改名「星屑小站」：自绘 `icon-1024.png`（1024）、`icon.png`（192，替换旧绿发头像）、`icon-192.png`/`icon-512.png`、`icon-maskable-192/512.png`、`favicon-16/32/48`（`favicon.ico` 多尺寸）、`favicon-32/48/64.png`、`apple-touch-icon.png`（180）；`manifest.json` 改名/新 icons/maskable/theme_color `#6d4bd0`/background `#1b1036`/version 2；全站 80 个 HTML 统一新 favicon/apple-touch 引用（`?v=2`）；`index.html` 头像改用 `/icon.png?v=2`；旧 `maomao.jpg` 确认无站内引用后移除；`NOTICE.md`/README/docs 更新为自绘紫色星芒并保留已停用同人图历史署名；`site-shell.js` 顶栏/页脚品牌与标题/og:site_name/twitter 标题统一「星屑小站」（首页标题「星屑小站 · 毛毛」，游戏页保留游戏名）。版本：SW `maomao-v151`、`main.js?v=56`（注册 `/sw.js?v=151`）、`site-shell.js?v=35`、`owner-admin.css?v=5`、`online-client.js?v=7`；仅改主站与后端 online 视图，未改权限/房间协议/座位/排行榜口径。验证：后端 `npm test` 41/41（已推送部署，`/api/health` 实测 build `sec-20261229-3`）；站点 Node 145/145；`owner/`+5 后台页 × 390/1440 × 亮暗共 24/24 公告条/按钮回归（0 溢出/0 error、后台主按钮 44px 保留）；admin 公告条 4/4（查看详情开/关、暂停、关闭、互不重叠）；后台功能本地 mock 全过（门禁、加载、新增、覆盖、改分、删单条、按名批量删、呼吸灯增删；未用真实站长登录/真实 Firestore）；联机徽章 3/3（大厅座位/对局条/飞行棋/大富翁玩家列表；站长/普通/游客三态；390/1440 亮暗）；欢迎/彩蛋 138/138（触发/刷新不重播/普通账号不触发/reduced-motion/亮暗截图）；首页品牌/图标/manifest 27/27；旧 13 页 52/52 回归；线上抽验见最终报告。
- **2026-12-29（第五轮：13 款小游戏体检 / 界面统一 / 可点击性 / 大富翁本地 2–8 人）**　① **大富翁本地人数**：顶部入口由「重新开始」改为「新局设置」，旁边常驻「本地同屏 2–8 人，同一部手机轮流玩，无需联机/账号/AI」提示；设置弹窗人数按钮改为桌面 7 列/手机 4 列等宽网格（2–8，默认 4 不锁死），名字可改，行动顺序即列表顺序；操作区（先不开始/开始新局/错误提示）移出滚动正文固定在底部，8 人时 390×844 首屏即可见「开始新局」；联机中按钮禁用并显示可见原因，离开联机（关闭返回大厅弹层）后恢复本地可设置；刷新后保留上次人数/名字并可重新进设置。实测设置 2/3/4/8 人各 390/1440 亮暗、2 人真实回合（掷骰→买地/放弃→拍卖出价放弃→交易 10 币→结束回合→下一位）、8 人完整一轮（8 位依次掷骰/买地/结束回合后回到甲）、欠款支付/现金不足宣布破产→胜者→「再来一局」、联机禁用/离开恢复，共 15/15 通过。② **bug/反馈修复**：大鱼吃小鱼 `body` 内边距/通用 button 规则泄漏到站点顶栏（header 被缩进、按钮带 margin），已把留白移到 `#gameMain`、按钮规则限定游戏区，顶栏恢复全宽；打字测试开始前输入框禁用+可见提示、开始后启用、完成后只读并切「再来一局」，避免“先打完却清空/完成后继续打没反应”；猜数字加常驻「重新开始/再来一局」、猜中后锁定输入/提交并显示原因、重置重抽/清零/清空；表单 `novalidate` 让 1.5 等小数走页内整数校验而非被原生拦截静默；2048 无效方向把原因写到可见状态区并加可见玩法提示；蛇音效开关补可见「音效/已静音」文字；飞行棋 `#onlineBar` 补 `role=group`（axe serious 修复）。③ **界面/可点击性统一**：`game-ui.js` 操作组选择器补齐真实容器（`.gk-controls`/`.mode-buttons`/`.fish-actions`/`.typing-actions`/`.guess-actions`/`.xq-controls` 等），`.mmg-actions` 才真正覆盖 13 页；原生成 `dialog` 支持点遮罩关闭（复用页面关闭逻辑，Esc 原生），鱼/蛇结算遮罩点遮罩关闭、蛇 Esc 关闭；亮色主题下规则/联机弹窗头尾改浅色底（修军旗/中国象棋/飞行棋深底深字低对比）；大富翁窄弹窗恢复 580px；2048「重新开始/音效」从棋盘下移到顶部操作组首屏可见，重置统计降为次要；井字棋宽屏压缩 hero/间距，1440×900 首屏可看到棋盘（`.ttt-cell` top≈590）；飞行棋 ≥981px 收紧纵向留白，1440×900 首屏可见「掷骰」（top=849/bottom=893）；军旗初始「查看棋盘」主按钮首屏可见、认输确认弹窗补 X；国际象棋联机入口直挂 `.xq-hero-actions`、联机落子后清旧提示；新 3 页与五子棋/国际象棋/围棋/井字棋/2048 补可见禁用/等待原因（认输人数限制、悔棋、联机停用等）；4 页联机帮助文案由“右下角「联机」”改为“顶部操作组里的「联机」”。④ **验证**：本地 Playwright 13 页 × 390/1440 × 亮暗 52/52 组通过（0 console/pageerror、0 横向溢出、公告条在 header 下、8 页各 1 个 44px 内联联机入口、规则/在线弹窗 X/Esc/遮罩通过）；Node 145/145（含更新后的 game-sfx 版本断言）；现有联机套件：井字棋/五子棋/围棋/国际象棋 137/137 全流程通过（游客零 Firebase、建房/加入/落子/离开恢复），飞行棋/大富翁/军旗/国际象棋联机与本地流程通过（军旗/国际象棋旧套件 83/85，2 项仅因测试仍写 `online-client.js?v=1` 的过时版本断言，功能项通过）。⑤ **版本**：`sw.js` `CACHE_NAME="maomao-v150"`、`main.js?v=55`（注册 `/sw.js?v=150`）、`CORE_ASSETS` 235；`games/game-layout.css?v=5`、`games/game-ui.js?v=3`、`js/game-sfx.js?v=3`；`site-config.js?v=11`、`site-shell.js?v=31`、`js/online-client.js?v=2` 未变；仅改小游戏页/共享外壳/游戏音效与版本文件，后端未改（health `sec-20261229-2`）。⑥ **未修/未验证**：棋盘格触控尺寸（围棋/国际象棋/五子棋/军旗/大富翁格）受密度限制未扩大到 44px；旧 9 款规则/帮助入口仍在下方或内联、未全部上移；飞行棋/军旗部分操作仍用原生 `confirm` 而非站内统一弹窗；井字棋仍为 `role=group` + 9 个原生 button（未改 role=grid/roving）；真实账号联机/Firebase、真机/读屏器/真实音频、完整终局与全部 AI/Stockfish 流程未逐一覆盖；线上部署后抽验结果以最终报告为准。证据 `/storage/emulated/0/dsh/audit13-20261229/`。
- **2026-12-29（第三轮：国际象棋站点顶栏修复 / 新游戏上线公告 / 8 款联机入口统一）**　① **国际象棋顶栏**：`games/chess.html` 的游戏页首 `<header>` 改为专属 `.chess-hero-head`，原 `body.chess-page header`/`header::before/::after`/`html body.chess-page header h1` 泛选择器全部限定到该类；站点注入的 `.mm-header` 不再被套圆角/毛玻璃/星星，恢复全宽 sticky（390/1440、亮/暗与 2048 等页一致），游戏自己的页首软陶卡保留；其余 12 页/共享 CSS 排查无同类误伤。② **全站新公告**：Firestore `site_announcement/current` 与 `site-config.js` 静态回退同步为 **`games-online-launch-20261229`** 正式上线文案（飞行棋/大富翁/军旗/中国象棋 + 8 款联机 + 免登录 + 游戏大厅完整 URL），旧 `blog-launch-20261224` / 旧预告文档/旧回退全部替换（新 id 让关过旧公告的人重新看到）；`links` 保存 `https://maomaowang.top/games.html`，`site-shell.js` 把正文中的完整 URL 直接变成可点击链接且不重复追加；13 页 + 首页同一公告条，390 长文案滚动/暂停/详情/关闭 X/不横向溢出；联机时不再隐藏公告条（移除 `body.mm-online-bar-on .mm-announcement{display:none}`），固定对局条 spacer 把公告条与正文推到条下，实测 bar bottom 164 / 公告 top 165 不重叠。注：`/games/` 按免登录联机零 Firebase 红线仍不请求 Firestore，使用与 Firestore 同文案的静态回退（第三轮已同步）；首页等非游戏页优先读 Firestore。③ **8 款联机入口统一**：`js/online-client.js` 的 `.mm-online-entry` 改为内联顶部操作组按钮（static，44px 高/14px 圆角/14px 字/统一星形图标与紫陶配色/文案只叫「联机」/aria「联机：游戏名」），不再有右下角 fixed 悬浮；8 页都传 `buttonContainer`（chess `.chess-controls`、gomoku `.gk-controls`、go `.mode-buttons`、ttt `.ttt-controls`、airplane `.ap-top-actions`、monopoly `.mp-top-actions`、junqi `.jq-hero-actions`、xiangqi `.xq-hero-actions`），页面自己的 `.mp-top-actions/.ap-hero-actions .mm-online-entry` 覆盖已删；`GAMES` 名称改「飞行棋/军旗」；缺容器时 `console.error` + `onError` 并兜底到统一顶部条（不静默挂 body）；联机/本地均保持可见且只生成 1 个。④ **验证**：本地 13 页 × 390/1440 × 亮暗 52 组：0 console/pageerror、0 横向溢出、公告条均在下、无旧公告；8 页联机入口 390/1440 亮暗逐项断言（1 个/可见/static/44px/14px 圆角/顶部容器/文案与 aria/点击开双入口弹窗，close X 44）；首页读 Firestore 显示新公告；本地 mock 联机条：在房内公告条可见且与 bar 不重叠、入口可见，离开后恢复；国际象棋与 2048 的 `.mm-header` 计算样式一致（sticky/全宽/圆角 0/无阴影/无伪元素），`.chess-hero-head` 保留游戏页首。⑤ **版本**：`site-config.js?v=11`、`site-shell.js?v=35`、`js/online-client.js?v=7`、`main.js?v=53`（注册 `/sw.js?v=148`）、`sw.js` CACHE `maomao-v148`、CORE 235；未改游戏规则/棋盘/AI/联机协议/图标/分享卡。证据 `/storage/emulated/0/dsh/site-round3-20261229/`。
- **2026-12-29（第二阶段：统一 13 页外壳/大富翁与蛇修复/旧 9 美术统一重做/新 4 专属音效 38 个/账号联机榜）**　① **统一 13 页外壳**：新增共享 `games/game-layout.css` + `games/game-ui.js`，13 页统一 body 主题 token/字体/h1 图标标题/按钮 ≥44px/静音开关/操作组/弹窗；统一弹窗关闭 X（44×44 内联 SVG，固定右上、头尾 sticky、中间滚动；新 4 原生 dialog/自定义 `ap-modal`；鱼/蛇结算小面板注入 X；飞行棋规则文字「关闭」转 X；联机弹窗 X 可见/固定头+滚动 body）。联机对局条改为固定在站点导航下方的顶部条（8 页共享，`barContainer` 仅兼容保留；bar spacer 防遮内容；显示时隐藏站点公告（第三轮已改为不隐藏，见上一行）；不再底部悬浮）。② **大富翁修复**：掷骰卡死根因为 `renderDecision()` 在 `await_purchase` 对铁路/公用事业执行 `R.GROUPS[pSpace.group].name`（无 group）抛 TypeError，棋盘/回合栏已更新但待办栏没填、主按钮停在 disabled；改为 `typeLabelFor`（地产/车站/公用），加 try/catch 可见错误、本地/联机待办缺失兜底、联机非当前玩家显示「等待 玩家X 决定买地或拍卖/处理/出价」状态胶囊与主按钮按钮文字，不再灰按钮无出路；`monopoly-rules.js` 未改。8 玩家棋子改 8 种轮廓（星/圆/心/方/菱/叶/云/水滴）+颜色，棋盘中央棋子托盘 29px@390/38px@1440、玩家列表 40px 盒/32px 图标、回合栏 44/36。③ **蛇修复**：蛇头圆润楔形、去头顶圆环/星屑，保留眼睛/信子/腮红、4 向对称；果实圆莓果 + 两片圆叶 + 小四角星、无三角；素材与 `.sn-head::after`/`.sn-food::after` 覆盖层都删/改；5 张升 `?v=3`，其余 13 张蛇素材仍 `?v=2`。④ **旧 9 美术统一重做**：2048/贪吃蛇/大鱼吃小鱼、猜数字/打字测试/五子棋/井字棋、国际象棋/围棋按第一版「星屑软陶」统一重做（改页面内联 CSS/少量装饰 SVG/装饰性 JS，不改规则/联机/共享外壳；art-a 已落盘 2048/蛇/鱼：Node 145/145、0 console/0 横向溢出、axe serious/critical 0；art-b 已落盘 猜数/打字测试/五子棋/井字棋：4 页 × 2 视口 × 亮暗 0 console/0 溢出，axe 未跑；art-c 已落盘 国际象棋/围棋：36 张 after 截图 0 console/pageerror、axe serious/critical 0（仅共享外壳 moderate 地标类）、0 溢出，未跑真实联机全流程/整局 AI。证据 `/storage/emulated/0/dsh/site-phase2-20261229/art-a/REPORT.md`、`art-b/REPORT.md`、`art-c/REPORT.md`）；**不重画 107 徽章/Logo/头像/25 张分享卡**；图标仍 112、分享卡仍 25，`og-snake` 不重生成。⑤ **新 4 专属音效**：`scripts/generate_game_sfx.py` 生成 **38 个**原创合成 MP3（旧 55 个未变，合计 **93 个**；44.1kHz/128kbps/mono，固定种子 `20261229`；无采样/录音/AI/版权音）；飞行棋 9、大富翁 12（含和棋/失败）、军旗 9、中国象棋 8；`js/game-sfx.js?v=2` 增加 4 组 GAINS，新 4 页全部接入（大富翁后补 `draw`/`lose`）；静音门控、首次手势、联机重连不补播与“远程事件不重放”口径见 [`docs/游戏音效与真人口径.md`](./docs/游戏音效与真人口径.md)。试听证据包在仓库外 `/storage/emulated/0/dsh/site-phase2-20261229/sfx/`（`preview.html` / `manifest.json` / `audition-all.mp3` / `masters/` / `LICENSE.txt` / `README.md` / `qa/`）；生产只交付 MP3 与许可。⑥ **账号联机榜**：后端 `maomao-admin-api` 新增独立「联机胜场」榜，已部署 `/api/health` build `sec-20261229-2`；独立集合 `online_scores_<game>`（`chess`/`gomoku`/`go`/`tictactoe`，只由 Admin SDK 写，不写本地 `scores`）；只给真实非匿名账号的终局胜者（游客永不上榜、新 4 款不接、和棋/无效结果不写），两层幂等（房间 `leaderboardSettled` + 分数文档 `awards`）；公开只读 `GET /api/online/leaderboard?game=...`（`{name,wins,updatedAt}`，按胜场降序最多 50；不含 uid/email/IP/哈希/房间码）；围棋只记服务端确认的胜场（目前来自认输/离开等终局；两停和棋不写），不数子、不按目；`games/ranking.html` 新增「联机胜场」独立分区，原本地 9 款榜含义不变。⑦ **测试**：Node `games/test/*.test.cjs` **145/145**（10 个文件，新增 `sfx-new4` 覆盖 38 音存在/格式/旧 55 哈希/GAINS）；后端 `npm test` **38/38**（新增 `online-leaderboard` 9 项）；公开只读联机榜线上只读冒烟通过（空榜 `entries:[]`、非法 `game` 400、多余参数 400）；`games/ranking.html` 联机分区 Playwright Firefox 本地 mock **failures=0**（1440/390 × 亮暗、axe 0、键盘/空榜/失败重试/15s 超时，原 9 款本地榜不受影响），证据 `/storage/emulated/0/dsh/site-phase2-20261229/leaderboard/REPORT.md`。⑧ **未验证**：真实账号联机胜局写榜与线上端到端、真实 Firebase 账号/真实多设备联机、真实 Firestore 事务/索引/失败重试、旧 9 美术真机走查（art-b 未跑 axe、未重截联机对局中态；art-c 未跑真实联机全流程/整局 AI 与非 initial 状态 axe）、真实音频试听；最终以 root 提交与最终报告为准。⑨ **版本（root 收口，以 `sw.js`/`main.js` 为准）**：`sw.js` `CACHE_NAME="maomao-v148"`、`main.js?v=53`（注册 `/sw.js?v=148`）、`CORE_ASSETS` 235 项（不新增素材；`/sfx/` 不进 CORE，走运行时缓存）、`js/game-sfx.js?v=2`、`games/game-layout.css?v=1` / `game-ui.js?v=1`。证据：`/storage/emulated/0/dsh/site-phase2-20261229/`（`monopoly/`、`snake/`、`sfx/`、`leaderboard/`、`art-a/`、`art-b/`、`art-c/`）与后端仓库 `maomao-admin-api`。
- **2026-12-29（13 款小游戏 + 8 款联机 + 5 枚新图标/25 张分享卡 + 三项视觉修复）**　① **新增 4 款游戏**：[飞行棋](./games/airplane.html)（2–4 人）、[大富翁](./games/monopoly.html)（2–8 人）、[军旗](./games/junqi.html)（2 人暗棋）、[中国象棋](./games/xiangqi.html)（2 人）：本地同屏 + 联机；规则是通行经典（非原创玩法），页面第一版「星屑软陶」CSS/内联 SVG/Canvas 自绘，不加载 `report.js`、不接排行榜；本地键 `airplane_local_stats_v1`、`monopoly_settings_v1`/`monopoly_records_v1`（对局不持久，刷新重开）、`junqi_stats_v1`、`xiangqi_stats_v1`/`xiangqi_hints_v1`；规则见各页弹窗与 [docs/联机游戏说明.md](./docs/联机游戏说明.md)。② **联机 8 款**（新 4 款 + 国际象棋/五子棋/围棋/井字棋）：游客免登录 + Firebase 账号双入口；共享 `js/online-client.js` 与 `js/online-login.js`；房间、骰子/牌堆/暗棋身份由独立后端 `maomao-admin-api` 的 `/api/online/*` 服务端权威（Express + Firebase Admin；游客 token 不依赖 Firebase）；后端已部署，`/api/health` build `sec-20261229-1`，游客真实冒烟（领凭证→创建→加入→开始→落子→幂等→离开 404）通过；真实 Firebase 账号登录与真实线上多设备联机未验证；联机不接排行榜/不写 `scores`/不写本地战绩；`/games/` 页不自动订阅 MMOwner、不请求 Firestore 公告，游客路径零 Firebase。③ **图标/分享卡**：新增井字棋专属图标 + 新 4 款图标共 5 枚（原版 107 未动；当前 **114 枚**）；新增 4 张分享卡（当前 **25 张**）；`og-tictactoe.png?v=3`；生成均用 `--only`。④ **三项修复**：贪吃蛇改 Canvas 连续蛇身（蛇头去脖子、素材 `?v=2`、保留旧 DOM 钩子）；五子棋白子暖白 + 深描边 + 高光、无中心点，黑 76%/白 80%；井字棋换专属图标（大厅/首页/页头/分享卡）。⑤ **测试**：Node `games/test/*.test.cjs` 9 个文件 **135/135**；后端 `npm test` **28/28**；联机客户端 mock 8/8 场景 267 断言、零 Firebase/真实 API 请求；13 页 390 冒烟 200、0 console/pageerror。⑥ **未验证**：真实 Firebase 账号/真实线上多设备联机、真实 Firestore 事务与 TTL 清理、围棋服务端仅坐标/pass/两停和棋（提子劫争在客户端）、国际象棋服务端仅回合/格式 relay（走法客户端校验）、大富翁 8 人/飞行棋 4 人完整终局自动化、真机多设备/真实音频；最终联机 QA 见最终报告。⑦ **root 收口**：`sw.js` 的 `CACHE_NAME`/`CORE_ASSETS`、`main.js` 注册版本与最终 QA 尚未随文档定稿（以 `sw.js` 为准）。证据：`/storage/emulated/0/dsh/site-visual-online-20261229/`（backend、online-client、new-icons、snake、gomoku、ttt-icon 等报告）。
- **2026-12-28（历史：许可范围更正；该同人头像/旧 favicon 已于 2026-12-29 停用并移除，当前为自绘紫色星芒主题）**　① 更正：`maomao.jpg`（首页头像）与 `icon.png`（全站 favicon / PWA 图标）不是本站原创，而是画师 **JhooHana哈啾**（快看社区，签名 **Misa.**）绘制的《原神》**久岐忍**同人头像；原帖「原神同人|久岐忍头像」：<https://www.kuaikanmanhua.com/webs/world/123380524906905665813>。角色及官方设定版权归米哈游（miHoYo / HoYoverse）。② 许可：原帖未写明授权/商用许可，本站未取得独占或商业授权；两张图**不再列入 MIT 自有素材**，仅在非商业个人站署名展示，若画师或版权方要求会更正署名、替换或下架。③ 文档：`NOTICE.md` 第二节移除原“站点图标/头像”MIT 条目、第三节新增头像/favicon 第三方行与「站点头像与 favicon（同人作品署名）」小节，并更新英文摘要；`README.md` 顶部许可行与「许可声明」、`docs/原创图标说明.md` 范围提醒同步；**图片文件与任何页面代码均未改**，无需 bump CSS/JS/SW。`assets/icons/` 的 107 枚「星屑软陶徽章」与游戏原创美术仍是本站脚本绘制的自有素材，不受此更正影响。
- **2026-12-28（九款小游戏接入原创音效 + 共享静音/开关 + SW v144）**　① **来源/许可**：使用站长已试听认可的 `site-sfx-v2-20261228/` 试听包 55 个原创合成 MP3（固定种子 20261228，无采样/录音/现成音乐/系统音/AI 音乐/人声；逐文件 SHA-256 与认可包一致）；仓库只部署 `sfx/<game>/<event>.mp3` 55 个 + `sfx/LICENSE.txt`（原创合成 / CC0 / 站点自有），试听包 preview、串烧、WAV 母版、zip、QA 截图均未进仓库/未进 SW。② **共享播放器** `js/game-sfx.js?v=1`：`GameSFX.play(name,{gain,rate})` / `preload` / `setMuted` / `isMuted` / `attachToggle`；首次 `pointerdown`/`keydown`/`touchstart` 之前所有播放静默丢弃（预载只创建 `Audio`，绝不自动出声、不请求全部 55 个）；按 manifest 接入增益（主音量 0.9，同音最多 3 声部）；`typing/keypress` 40ms 节流 + ±2% 微调、`typing/mistake` 150ms 冷却；所有 API 失败/离线静默降级。9 页共享静音 `mm_sfx_muted`（'1' 静音/跨游戏/刷新保持，首次自动迁移 `snake_sound_muted` 且写回同步），`aria-pressed="true"` 表示已静音；每页恰好 1 个可见 44px 高开关（Snake 复用原 `#soundToggle`，其余 8 页为共享 `.game-sfx-toggle`）。③ **接入事件**：猜数字 invalid/too-high/too-low/correct；打字 keypress/mistake/finish（IME 组合静默）；2048 invalid/slide/merge-sm≤64/merge-lg≥128/win/gameover/new-record（`ArcadeRules.mergeRow` 仅追加纯元数据 `maxMerged`，不改合并/计分；终局音替换合并音）；贪吃蛇 start/eat（按分数 playbackRate 1.00–1.30）/每 3 颗延迟 90ms grow/die/死亡破纪录延迟 220ms new-record/填满立即 new-record/切后台 pause；大鱼 eat/每 3 条且实际长大延迟 90ms grow/blockers 250ms 冷却 hurt/die/死亡破纪录延迟 220ms new-record；五子棋 place/win/lose/invalid（AI 思考中静默、判胜替换 place、AI 内部不播 invalid）；井字棋 place-x/place-o/40ms 后 vanish/win/draw/invalid；国际象棋 move/capture/castle/promote、非将死将军延迟 70ms check、双人 checkmate / 人机按玩家颜色 win/lose、invalid；围棋 place/提子延迟 55ms capture/end/250ms 后 win/lose/invalid（`byAI` 候选试探静默、AI 成功落子照常 place）。通用 `common/ui-click` 仅显式 `data-game-sfx-click` 的开始/重开按钮，`common/toggle` 模式切换/解除静音，`common/new-record` 仅 2048；未使用 `common/error`。④ **贪吃蛇旧 WebAudio 整套移除**：`playTone`/`playEatSound`/`playDeathSound`/AudioContext 可执行代码全部删除，不再生成旧 880→1318.5Hz 叮铃 / 300→95Hz 下滑、不留保底/不叠新音；`#soundToggle` 与旧键 `snake_sound_muted` 兼容保留；`MMSnakeDebug.snapshot()` 的 `hasAudioCtx=false`、`audioState="none"`。⑤ **顺带修复旧 bug**：`games/guess.html` 提交按钮 `onclick="checkGuess()"` 与外层表单 `onsubmit="checkGuess()"` 双重触发，鼠标/Enter 一次错误猜测会 `count+2` 且音效叠两次；已去掉按钮 onclick，保留 form onsubmit 单入口（现在每次猜测 count +1、音效恰 1 次、`reportScore("guess", count)` 一次）。⑥ **SW/版本**：`sw.js` `CACHE_NAME="maomao-v144"`、`main.js?v=49`（注册 `/sw.js?v=144`）；`CORE_ASSETS` 213→214 项，仅新增 `/js/game-sfx.js?v=1`（55 个 MP3 不进 CORE）；新增 `/sfx/` 运行时完整文件缓存（忽略 `<audio>` 的 Range，按无 Range URL 缓存/返回 200 全文件，有缓存先用、后台静默刷新，首次离线无缓存静默失败）；`games/chess.html` 的 `report.js` 引用由 v5 统一为 v6（未改 report.js）；新增 [`docs/游戏音效与真人口径.md`](./docs/游戏音效与真人口径.md)，同步 `NOTICE.md`、`docs/开发入门.md`、`docs/游戏原创美术说明.md`。⑦ **验证**：Node `node --test-isolation=none --test games/test/*.test.cjs` **41/41**（含新增 `gomoku-ranking.test.cjs` 与 go-chess 真人口径扩展）；Playwright Firefox 音效 QA **9/9 页 PASS**（每页 3–5 个关键事件、无重复/叠音、无自动播放、手势前 `play()` 返回 false、静音刷新/跨游戏/旧键迁移、Snake 旧 WebAudio 可执行代码静态 0 命中、每页 0 console error/pageerror、390/1440 无横向溢出、每页恰 1 个开关、27 张截图）；SW 专项实测 `/sw.js?v=144` 激活、Range 请求 `/sfx/guess/correct.mp3` 返回完整 200 并写入 `maomao-v144` 缓存、断网刷新页面仍能读取该音频 metadata。**未验证**：无头 Firefox 无音频输出设备，音效 QA 用媒体桩验证触发/门控，真实手机出声需站长确认；2048 静音开关在 390×844 首屏下方（需下滚可见，已留滚动后截图）。证据：`/storage/emulated/0/dsh/site-sfx-ranking-20261228/sfx/`（`qa_report.json`、`console_summary.txt`、`screenshots/`）与 `sw_offline.cjs`。
- **2026-12-28（排行榜只统计真人获胜：国际象棋 / 五子棋 / 围棋修复，井字棋复核）**　① **审计结论**：`chess.html` 的 `recordWin(w)` 原对白/黑任意胜负都加胜场并累加所有模式 white+black 上报，AI 胜也会上榜；`go/index.html` 的 `endGame()` 原无论胜负/和棋都 `reportScore("go", score.black)`，`recordWin()` 原不看真人与否就记本地并 POST `/win`；`tictactoe.html` 的 `recordResult()` 已只对 `human-win` 上报（AI 胜 losses、和棋 draws、双人不上报），本轮未改；猜数字/打字测试/2048/贪吃蛇/大鱼无 AI 对手，未改上报。**关键源码事实（与站长最初描述不同，以代码为准）**：五子棋 AI **永远执白(2)**、玩家 **永远执黑(1)**，`aiFirst` 只是让 AI 白棋先走、**不换色**（`resetGomokuBoard` 仅 `turn=2`、`aiMove`/`proAIMove` 只替白方、`play` 的 `byAI` 仅允许 `mode!="player" && turn===2`、`proAI.js` 也仅白方）；因此原五子棋上报（仅黑胜）本来就不会报 AI 胜，本轮没有改 AI 颜色/规则，只把真人口径显式化并清干净历史混合字段。② **修复**：国际象棋 `recordWin` 仅“双人任一胜者或人机模式胜者===玩家颜色（`aiFirst?black:white`）”才加当前模式对应颜色旧字段 + `humanWins`，并 `reportScore("chess", 各模式 humanWins 之和)` 恰一次；AI 胜不加本地任何胜场/不上报。#stats 改为显示“真人胜场”。五子棋新增 `isGomokuHumanWin` / `isGomokuReportableWin`：AI 白胜不记本地任何胜场、不上报、不调用 `addScore`；只有真人黑胜计入 `humanWins` 并上报（双人黑胜保留旧上报，双人白胜只本地 `whiteWins+1` 不扩大双人口径），`addScore` 只汇总 humanWins，`play` 门禁 `isGomokuReportableWin(turn) && byAI !== true`。围棋新增 `goHumanColorNum` / `isGoHumanWin`：仅真人胜才 `recordWin` 记本地颜色 + humanWins + POST `/win`；`endGame` 仅真人胜才 `reportScore("go", 胜者自己的目数)`（AI 先手玩家白胜报白方目数，不再固定 score.black），AI 胜/和棋零上报零 POST；双人双方真人按胜者目数上报、和棋不报（明确口径）。③ **旧本地统计迁移**：`loadStats` 旧存档缺 `humanWins` 时，国际象棋 `player` 用旧 white+black 迁移（双人旧胜全真人），`normal`/`stockfish` 从 0（旧混合不可反推）；五子棋三桶从旧 blackWins 迁移（全是真人、沿用旧上榜口径），旧 AI/职业 whiteWins 仅历史展示、不进榜；围棋 `player` 从旧黑白和迁移、`ai`/`pro` 从 0；井字棋 wins 本就干净无需迁移。旧字段仍作历史展示/继续由真人胜更新，但不再作为 `reportScore` 输入；新 AI 胜不虚增胜场（无负/和字段的保持简单，不新增）。④ **历史数据边界**：未改 report.js/GAME_LIMITS/Firestore 规则/排行榜页，不删除或改写任何线上历史排行榜；旧线上成绩无法追溯哪些曾被 AI 胜写入，修复后新上报才干净；若站长要清榜/重算需另行处理。⑤ **验证**：Node 41/41（`go-chess-rules.test.cjs` 新增围棋 endGame/recordWin 与国际象棋 recordWin/loadStats 真人口径矩阵，`gomoku-ranking.test.cjs` 新增五子棋 AI 白/双人/迁移/源码门禁）；Playwright Firefox 成绩上报 mock QA **36/36 场景 PASS**（国际象棋 8/8：双人双色、normal/stockfish × aiFirst、AI 胜零上报零本地写、玩家胜累计 humanWins、旧存档迁移、真实点击将死/逼和；五子棋 8/8：AI 白胜零上报、玩家黑胜累计、双人黑报/白只本地、aiFirst 仍玩家黑、旧 AI 白历史不入榜、byAI 不播 invalid；围棋 16/16：普通/最强AI × aiFirst 玩家胜/AI 胜/和棋、白胜报白方目数、双人黑白胜/和棋、重复 endGame 不重报、recordWin 直接门禁、真实点击空盘 361 数子；井字棋 4/4：普通 AI 玩家两连胜累计 1→2、AI 胜 losses+1 零上报、重复和棋 draws+1 零上报、双人胜零上报零本地统计），本地 console error/pageerror 0；两处 ttt 慢场景首次全量因无头 Firefox 点击/导航超时，定向重跑 2/2 PASS 并合并入报告（记录于 `qa_report.json` 的 `meta.rerun`）。**未验证**：真实登录后的线上排行榜写入（不写线上测试成绩，mock 验证）；Stockfish/KataGo Worker 完整对局、复杂死子/劫争、hard 井字棋、resetStats 等次要路径（报告逐项列出）。证据：`/storage/emulated/0/dsh/site-sfx-ranking-20261228/ranking/`（`qa_report.json` 36 场景、脚本、36 张截图）。
- **2026-12-28（后台导航三栏真实未读角标 + API 余额卡片隐私提示条颜色修复）**　① 反馈：后台导航「蜜罐」「访问记录」长期假 99+、点开消失刷新又回，「留言」没有角标；首页 API 余额卡片隐私提示条下缘有异色带/突兀紫块。② 根因：`owner/owner-nav.js` v2 只拉 `/api/visit-log/alerts` 的 `alertsToday`（今日高风险访问 + 今日蜜罐命中），同一个数字同时画在蜜罐/访问记录两栏；后端 `classifyVisitRisk()` 又把“24 小时内与蜜罐同 IP”的普通访问一律标 high，站长自测蜜罐后普通逛站把数字撑大；前端没有已读状态，刷新即回。CSS 的 `.mm-key-note` 整块 `var(--mm-brand-soft)` 紫底，在深色卡片 `backdrop-filter` 上成为独立合成层/紫块，下缘形成与卡片空白不一致的异色带。③ 后端（`maomao-admin-api`，build `sec-20261228-4`）：新增仅站长 `POST /api/owner/nav` 与 `POST /api/owner/nav/read`；三栏各自按“该栏已读时间之后的新增记录”计数（访问 `visit_logs.tsMs`、蜜罐 `honeypot_events.ts`（Timestamp）、留言 `contact_messages.ts`（Timestamp）严格 `>`，`count()` 聚合 + 超时/限频；删除记录自然减少），0 不显示、1–99 真实数字、真实 >99 才 `capped:true` 显示 `99+`；`/read` 只接受 `{section:"messages"|"honeypot"|"visits"}`，把服务端 `Date.now()` 写到 Firestore `owner_state/nav` 的 `messagesReadAt/honeypotReadAt/visitsReadAt`（仅 Admin SDK，客户端规则默认拒绝，未改 `firestore.rules`）；**首次无标记三栏均初始化为当前服务端时刻，历史视为已读、只算之后新增**（留言初始同样 0，有新留言才显示真实数；已在后端 README 与本轮汇报写明）。风险规则修正：同 IP 蜜罐 24h 关联只作辅助——该访问此前已有 medium/high 可疑信号（可疑路径、扫描 UA、高频、多路径/探测等）才升 high，否则仅 low；真实敏感路径/高频/扫描+辅助等仍 high，`alertsToday` 不再虚高；旧 `/api/visit-log/alerts` 保留兼容但导航不再使用。④ 前端（`owner-nav.js` v4）：三栏独立真实计数，`aria-label` 以可见文本开头（满足 WCAG 2.5.3 Label in Name）：1–99 为「留言N（N 条未读）/蜜罐N（N 条未读）/访问记录N（N 条未读）」，>99 为「访问记录99+（超过 99 条未读）」；数字 span 仍 `aria-hidden`，角标亮/暗对比度均 ≥4.5:1；`markRead` 乐观清 0、失败恢复旧数、首次未读拉取完成前排队避免竞态；总览不标记，留言/蜜罐/访问记录在对应列表/看板**成功加载并显示**后分别记已读（`owner.js`、`visit-log.js`、`honeypot.js`、旧留言箱 `contact-manager.html`），蜜罐页切到访问记录子标签不误清蜜罐；接口失败静默隐藏、无假数字/无 99+ 占位；非站长/退出不渲染/立即清空。⑤ 颜色：`site-pages.css` 的 `.mm-key-note` 改为透明底（直接落在卡片同一表面，去掉独立背景/圆角层；保留左侧 3px 品牌线、锁图标、`--mm-ink-2` 正文），亮/暗均与卡片背景连续；未改 `#tokens-box` 的 `backdrop-filter` 或天气等其它卡片。⑥ 版本：`site-pages.css?v=23` 全部引用页同步，`owner/owner-nav.js?v=4`、`owner/owner.js?v=15`、`owner/visit-log.js?v=4`、`owner/honeypot.js?v=4`，`sw.js` `CACHE_NAME=maomao-v143`、`main.js?v=48`（注册 `/sw.js?v=143`）、CORE 仍 213 项；`owner/visit-log.css?v=2` 未改；`owner/owner-admin.css?v=3→4`（角标亮/暗对比度修复，旧管理页引用同步）。⑦ 验证：后端假 Firestore 6/6（未读=已读后新增、首次基线历史不撑大、三栏独立、markRead 持久化、删除/99/100 边界、401/403/400/429、日志无令牌、风险规则与 alertsToday 合理），推送 main 后 Render `/api/health` 已返回 `build:"sec-20261228-4"`；前端 Playwright Firefox mock 站长 **9/9**（总览 2/11/3 且不标记、留言标签清 0 刷新不回、新留言 +1、访问记录只清访问、旧留言箱、蜜罐页正常/切子标签可见性、99+ 边界（留言 99、访问 120）、失败路径、非站长/退出、390 无页面横向溢出且导航条可横滑到蜜罐/访问记录、键盘）；导航 axe（暗/亮 390 与亮 1440）0 违规；API 卡片隐私提示 `color-contrast` 与整卡 WCAG 0 违规；改前/改后亮/暗 390/768/1080/1440 截图与像素采样见仓库外 `/storage/emulated/0/dsh/owner-badge-token-fix-20261228/`（提示条底部与下方卡片色差：改前暗 39 / 亮 19，改后 0）。⑧ 未验证：真实站长账号登录后的角标加载/点击清 0/刷新保持与线上新接口 200（无真实凭据，仅 mock + 线上 401/health 核对）；真机 Android WebView 提示条颜色需站长刷新页面后确认。

- **2026-12-28（新增小游戏《井字棋（消失版）》+ 排行榜接入）**　① 新游戏 [`games/tictactoe.html`](./games/tictactoe.html)：3×3 井字棋，X 先手；**每人最多同时留 3 颗，自己已有 3 颗时下第 4 颗，自己最早下的那颗立即消失**；判定顺序为「落子 → 如已有 3 颗先移除自己最早一颗 → 用最终盘面判三连」，依赖被移除旧棋的三连不算赢、棋盘下满不算结束；同一局面（棋盘 + 轮到谁 + 双方各自 3 颗的落子先后顺序）第 3 次出现判和棋，重开/切模式清空历史；UI 用虚线环 +「将消失」标出下一手会消失的棋子，并播放消失残影。② 模式：双人同屏、人机·普通、人机·困难；人机默认玩家先手执 X，可切 AI 先手（玩家执 O）；普通 AI 能赢/能堵，否则中心 > 角 > 边；困难 AI 用带记忆化的 alpha-beta 迭代加深 minimax（直接基于规则模块的 applyMove，理解消失与重复和棋，默认 280ms 预算、最大深度 8）。规则与 AI 在 [`games/tictactoe-rules.js`](./games/tictactoe-rules.js)，页面以本地设计系统（毛玻璃/亮暗 token/第一版 gomoku 图标）呈现，X/O 用内联 SVG 交叉线与圆环（不只靠颜色）。③ 排行榜：游戏 id `tictactoe`、名称「井字棋」、单位「胜」、`best:max`、上限 1000000；`report.js`（v6）、`ranking.html`、`admin.html`、`allplayers.html`、`firestore.rules` 的 `gameOk`/`goodScore` 五处同步，`games/test/tictactoe-rules.test.cjs` 做跨文件一致性校验。**只上报人机模式玩家获胜的累计胜场**（双人同屏、AI 获胜、和棋不上报）；本地统计键 `tictactoe_stats_v1` 分 normal/hard 记录胜/负/和。④ 接入：`games.html` 与首页新增井字棋卡片并把 8→9 款文案同步，`sitemap.xml` 加新页，`README`/`docs/开发入门.md`/`docs/原创图标说明.md`/`docs/share.md` 同步；在塔防 v9.22 轮（SW v141 / main.js v46）基础上把 SW `CACHE_NAME` 升到 **v142**、`main.js?` 升到 **v47**（注册 `/sw.js?v=143`），`CORE_ASSETS` 210→213 项（新增 tictactoe 页/规则/og 分享卡，`report.js` 条目升 v6）；`og-tictactoe.png` 由现有 `scripts/generate_share_cards.py` 生成（复用 gomoku 图标）。⑤ 验证：`node --test games/test/*.test.cjs` **31/31**（含消失/判定顺序/重复和棋/AI 限时/上报口径/清单一致性）；Playwright Firefox 本地验收 core **59/59**、AI **45/45**、集成 **36/36**（双人/普通+困难 AI/玩家先手+AI 先手/键盘/消失动画/和棋/重新开始/上报模拟），1440/768/390/320 无横向溢出，新游戏页/大厅/首页/排行榜 axe **0 违规**；截图与日志见仓库外 `/storage/emulated/0/dsh/tictactoe-20261228/`。⑥ **Firestore 规则文件已改但本机没有可用的 Firebase Rules 发布凭据/CLI，尚未发布；排行榜中井字棋成绩需站长按 `docs/firestore-rules.md` 发布新 ruleset 后才生效**，未上传任何测试分数、未创建测试账号；真机/真实登录上报未测。⑦ 未动 `games/chess.html`、其他已有游戏逻辑、塔防、访问日志/后台、图标/Logo/头像、DNS。
- **2026-12-28（修复围棋棋盘右/下“边线点不了”+ 最外线错位）**　① 根因：`games/go/index.html` 把横竖线画在 `.board` 的 `background-image` 上并用 `background-repeat: repeat` 平铺，tile 会溢出到 padding 区，在右/下（390 宽时左右也出现）多画出伪外线；这些线不在任何 `.cell` 的点击热区内，点它只命中 `.board` 的 padding → 不落子；padding 也没有点击映射。② 修复：把线层改成内容区内的内联 SVG `.go-lines`（`viewBox="0 0 19 19"`、19 竖 + 19 横、`preserveAspectRatio="none"`、`pointer-events:none`、`vector-effect:non-scaling-stroke`），只覆盖 10px padding 以内的 `.cell` 内容区，线心对准格心、四条外边线到木板四边距离对称、不再有 padding 里的多余线；新增 `.board` 点击委托 `goBoardClick`：点在 padding 上时按最近交叉点夹取 0..18 后仍走 `goCellClick` 统一闸门（AI 思考/终局/打劫/自杀规则完全复用，不触发 `.cell` 的双重落子），`.cell` 内点击仍走原 `onclick`；键盘/坐标输入/无障碍属性未改。③ 验证（Playwright Firefox，本地 HTTP；仓库外 `/storage/emulated/0/dsh/go-fix-20261228/`）：1440 亮暗、390 亮暗、320 亮暗；SVG 线层 19+19 条，像素扫描改前横竖各 20~21 条、改后横竖各 19 条，线心与 `.cell` 中心偏差 ≤0.75px，四条边距差 ≤1px；四角/四边中点 8 点、四边 padding 5px 与四角 padding 8 点、旧右/下死线位置 2 点、四条外边线中段 4 点全部按最近交叉点落子且每次只落一子；提子、自杀禁着、打劫（立即回提被拒，白找劫材 T18、黑应 S19 后可回提 B2）、坐标 `A1`/`T19`、键盘 Tab/方向键/Enter/Space/焦点环、普通 AI 两轮（含 AI 思考中再点 padding 被忽略）与 AI 先手全部通过；axe serious/critical 0，与改前基线同为 5 个 moderate，无新增；无 console/pageerror、无横向溢出。④ `games/go/index.html` 不在 `sw.js` 的 `CORE_ASSETS`（导航走网络优先），本次没有改共享 CSS/JS，按“不需要就不动”不 bump `CACHE_NAME`/`main.js`（仍为 `maomao-v141` / `main.js?v=46`）；未改 19×19 规则/棋盘尺寸/棋力/第三方 `games/go/katago-test/**`，未改其他页面（含 `games/chess.html`、`games/tictactoe.html`、塔防）、网站图标/头像/访问日志；真机触屏/Android WebView 未测。
- **2026-12-28（《共鸣之塔》v9.22 / versionCode 112：APK 强制横屏 + 网页手机竖屏引导 + 入口同步）**　① 游戏仓库：Manifest 加 `screenOrientation=sensorLandscape`（aapt2 值 6），Activity `onCreate` 再调 `setRequestedOrientation(SENSOR_LANDSCAPE)` 双保险，保留 `configChanges` 不重建；网页版触摸/手机竖屏显示 `#rotateOv` 全屏引导（内联 SVG 图标 + 请横屏文案 + 自动旋转提示，盖住全部界面/底层 inert；转横屏自动恢复；旋转期间 `frame()` 冻结对局/AI/教学/选卡/特效/悔棋/技能/BGM 计时，不丢状态/存档）；桌面 1440×900/900×900/无触摸窄窗口不触发；旧 `#rotHint` 与旧提示文案彻底移除；保留 v9.21 targetSdk 36、APK 无返回主站/网页版保留。② 测试：新增 `deep44c_rotate_guard.js`，61/61 通过；APK 离线 Firefox 844×390 可玩、390×844 显示引导；网页 Playwright 通过；axe 引导层 serious/critical 0，横屏/桌面 serious 与 v9.21 基线相同（无新增）。③ Release **`td-v9.22`**：APK 1,540,992 B（sha256 `2c332403…`，versionCode 112/9.22，minSdk 21/targetSdk 36，签名证书与 v9.21 相同）、源码包 5,050,539 B（sha256 `8fd04aae…`）；旧 `td-v9.19`/`v9.20`/`v9.21` 保留。④ 主站 `index.html`/`games.html`/`404.html` 下载链接、`07-td-update-button.js` 回退与 `?v=7`、`games/td/version.json` 兼容清单、README/文档同步到 td-v9.22；版本 `sw.js` `CACHE_NAME="maomao-v141"`、`main.js?v=46`（注册 `/sw.js?v=141`）、`07-td-update-button.js?v=8`。⑤ 主站仓库当时有其它会话未提交的井字棋改动；本轮在独立 worktree 基于 origin/main 只提交塔防相关文件，未带入或覆盖那些未提交改动。⑥ 真机：ADB 在 Android 16 手机从 v9.21 覆盖安装 v9.22 成功；锁屏状态下未能把应用切前台，真机横屏画面/旋转待解锁确认；未改主站图标/头像/访问日志/后端/DNS。
- **2026-12-28（国际象棋棋子改回标准造型，保留无障碍）**　站长反馈 2026-12-27 无障碍修复把棋子换成 ♥♠◆●▲■ 且每格带 K白/r黑 角标，不像国际象棋。本次只改 [`games/chess.html`](./games/chess.html)：棋子图形从形状符号改回标准 Unicode 棋子字形（实心 ♚♛♜♝♞♟，由 `.piece::before` 按 `data-p` 输出），白子近白 `#FBF9FE` + 深色描边、黑子深色 `#1E1929` + 浅色描边；删除可见 `.tag` 角标；走子动画 `.anim-piece` 改为同一套字形/描边（不再把 ♙/♟ 写成 DOM 文本）；`aria-label` 清理为「坐标 + 白/黑 + 中文棋子名」（如 `e2 白兵`），保留 `role=grid/row/gridcell`、roving tabindex、焦点恢复、方向键/Enter 走子、点击、选中/合法落点/上一步/将军高亮；棋盘与规则、`CHESS_TAG/CHESS_NAME`、模式、统计键未改。验证（仓库外 `/storage/emulated/0/dsh/chess-fix-20261228/`）：Playwright Firefox 1440/390 × 亮/暗 + 选中 + 走子后 axe 的 `label-content-name-mismatch` 0、`color-contrast` 0，WCAG 2.1 A/AA 0 违规，best-practice 4 项与改前基线一致（站点外壳重复 landmark）；鼠标 e2→e4、键盘 Tab/方向键/Enter、普通 AI 与 Stockfish AI 实际应手、320/390/1440 无横向溢出、控制台 0 报错；改前/改后截图与日志见该目录。`games/chess.html` 不在 `sw.js` 的 CORE_ASSETS，导航走网络优先，本次未 bump `CACHE_NAME`/`main.js`（当时为 `maomao-v138` / `main.js?v=43`；随后塔防 v9.21 轮升至 `maomao-v139` / `main.js?v=44`）。未改其他页面、网站图标/头像、访问日志、塔防；真机 Android WebView 未测。
- **2026-12-28（《共鸣之塔》v9.21 / versionCode 111 安装修复 + 入口同步）**　① 站长反馈 Android 16 手机装不了 v9.20；排查：下载文件完整（sha256 一致）、本机无 `com.maomao.td` 旧包、无签名冲突，原因是 v9.20 APK 的 `targetSdk=33` 在 Android 15/16 被 Play Protect 按“为旧版 Android 构建”拦截。② v9.21 仅把 APK 重建为 **targetSdk 36 / compileSdk 36**（minSdk 21，`enableOnBackInvokedCallback=false`），游戏内容与网页版零改动；60/60 测试通过，APK 离线 Firefox 流程通过，返回主站校验 APK=0/网页版保留；新 APK 1,536,896 B、sha256 `d486626f…`，签名沿用 v9.20 新 keystore。③ Release **`td-v9.21`** 上传 APK 与源码包；`td-v9.20` Release 备注指向 v9.21；旧 `td-v9.19` 保留。④ 主站 `index.html`/`games.html`/`404.html`、`07-td-update-button.js` 回退、`games/td/version.json`、README/文档同步；版本：`sw.js` `maomao-v139`、`main.js?v=44`（注册 `/sw.js?v=139`）、`07-td-update-button.js?v=6`。⑤ 未改主站图标/访问日志/后端/DNS；真机安装仍待站长实测。
- **2026-12-28（《共鸣之塔》v9.20 / versionCode 110 发版 + 下载入口同步）**　① 塔防新仓库发布 **v9.20**：新美术（38 图标/9 塔/敌人/FX）、首局引导/教学与失败归因、390 竖屏面板、传承天赋入口、卡牌对比度/触控、卡池减法/流派/禁卡、开局 154 金 + 首波/金币回收/共鸣软上限；60/60 Node 测试通过。② Release **`td-v9.20`** 上传 `maomao-td-latest.apk`（1,536,896 B，sha256 `8bdd5ff1…`）与 `maomao-td-source.zip`（4,579,389 B，sha256 `dfb387ee…`）；旧 `td-v9.19` 保留。**APK 专用 `assets/index.html` 已去掉返回主站按钮（`mm-back-home`=0），网页版保留**；APK 签名换新（旧 v9.19 需卸载再装），keystore 在仓库外。③ 主站 `index.html`、`games.html`、`404.html` 的 APK/源码包链接、`js/home/07-td-update-button.js` 回退地址、`games/td/version.json` 兼容清单、README/文档全部同步 `td-v9.20`；版本：`sw.js` `CACHE_NAME="maomao-v138"`、`main.js?v=43`（注册 `/sw.js?v=138`）、`07-td-update-button.js?v=5`。④ 未改主站图标/访问日志/后端/DNS；真机安装与音频验证见塔防仓库 Release 说明。
- **2026-12-28（访问日志 v2：风险标记 + 按 IP 关联 + 安全概览/告警角标 + 收尾）**　① 后端读时风险分类：`riskLevel=normal/low/medium/high` + 中文 `reasons`（敏感路径 `/owner` `/.env` `/.git` `/wp-` 等、可疑路径 `/admin` `/api/` 等、同 IP 10 分钟≥30/1 小时≥100 次或 10 分钟≥60/1 小时≥200 次、10 分钟≥15 不同路径、24 小时蜜罐关联、脚本/扫描器 UA、字段缺失、反复试探未知路径；阈值全部环境变量可调）；旧记录读取时重算无需迁移，**只标记不封禁不自动删除**。② 新接口（全部仅站长）：`POST /api/visit-log/ip` 按 IP 串起访问 + 蜜罐命中 + 留言（各最多 200 条，摘要首末时间/次数/独立路径/蜜罐/留言/最高风险）；`POST /api/visit-log/alerts` 给导航角标用的今日告警摘要。`/list` 支持 `risk` / `onlySuspicious:1` 并返回每条 `riskLevel/reasons`；`/stats` 增加 `suspiciousToday/highRiskToday/mediumRiskToday/lowRiskToday/honeypotHitsToday/alertsToday/topSuspiciousIps/securityEvents/riskThresholds`。③ 可选 `ALERT_WEBHOOK_URL`（默认未设置=不发）：只在高风险访问/蜜罐命中时 POST 最小 `{time,ip,type,reason,path}`，失败不重试、不阻塞写入。④ 主站后台：`owner/visit-log.js` 增加风险徽标/原因、只看可疑与风险等级筛选、安全概览卡、热门可疑 IP Top 5、最新安全事件（蜜罐高亮）、IP 详情原生 `<dialog>` 时间线（全部/访问/蜜罐/留言筛选；可删除访问与留言，蜜罐只读）；`owner/honeypot.js` 的来源 IP 可点开同一弹层；`owner/owner-nav.js` 仅对真站长在「访问记录」「蜜罐」旁显示今日告警角标。⑤ 测试：后端假 Firestore **72/72**（含 v1 33 项回归、风险单元、IP 关联、告警、webhook）；前端 Playwright Firefox v2 **45/45** + v1 回归 **51/51**。⑥ 版本：`sw.js` `CACHE_NAME="maomao-v137"`、`main.js?v=42`（注册 `/sw.js?v=137`）、`owner/owner-admin.css?v=5`、`owner/owner-nav.js?v=4`、`owner/honeypot.js?v=4`、`owner/visit-log.js/css?v=2`；`visit-log.js?v=2` 采集脚本字段不变。⑦ 收尾：线上测试记录、Firestore 规则发布、真实站长登录验证仍受凭据限制，未完成项与操作步骤见 `docs/owner-center.md` 与交付汇报。
- **2026-12-28（全站访问日志 + 站长后台/蜜罐看板「访问记录」）**　① 公开页面通过 `site-config.js` 动态加载 `visit-log.js?v=2`（不阻塞首屏；`/owner/`、`/old-admin/` 不加载），每页每次加载只发 1 次 `POST /api/visit-log`（fetch keepalive；不可用时退回 sendBeacon text/plain），失败静默、不重试；未做页面停留/滚动二次 beacon。采集字段：页面 URL/标题/referrer/类型、UA/UA-CH 低熵/平台/语言/并发/内存/触摸点/Cookie 开关/在线/DNT/PDF/插件、屏幕/视口/DPR/方向、时区/locale、配色/动效/对比度/指针/悬停/网络信息、canvas 哈希 + WebGL 厂商/渲染器 + 访客指纹哈希、`mm_vid`/`mm_first_seen`/`mm_visits`/`mm_sid`、导航性能/可见性/history.length；不采集输入/密码/token/Cookie 值/剪贴板/摄像头/麦克风/精确位置。② 后端新增 `POST /api/visit-log`（公开，16KB、40 次/分钟/IP，字段白名单/类型/截断，记录真实 IP 优先 cf-connecting-ip > x-forwarded-for 首段 > req.ip、IP 链、全部非凭据请求头、Cloudflare 头、UA 解析、服务端 `ts`/`tsMs`）与仅站长的 `/api/visit-log/list`、`/stats`、`/delete`、`/clear`（Bearer ID Token + 站长校验；清空需 `confirm:true`）；新集合 `visit_logs`，默认保留 90 天，写入后每 10 分钟最多清理一批过期记录。③ `/owner/` 新增「访问记录」标签（统一导航 8 项），`/owner/honeypot.html` 新增「访问记录」标签页复用同一 `owner/visit-log.js` + `visit-log.css`；支持概览、时间/IP/路径/设备筛选、分页、展开完整字段、单条删除（二次确认）、清空（二次确认）、本地 CSV；所有不可信字段用 textContent 渲染，390/1440 亮暗无横向溢出。④ 版本：`sw.js` `CACHE_NAME="maomao-v136"`（CORE 210 项）、`main.js?v=41`（注册 `/sw.js?v=136`）、`site-config.js?v=11`、`site-shell.js?v=29`、`owner/owner.js?v=15`、`owner/owner-nav.js?v=2`、`owner/honeypot.js?v=2`、`visit-log.js?v=2`、`owner/visit-log.js/css?v=1`、`tts-web/sw.js` `VERSION="tts-web-v42"`；`firestore.rules` 追加 `visit_logs` 显式拒绝（**未发布线上**，线上默认拒绝已生效）。⑤ 验证：后端本地假 Firestore 33/33、前端 Playwright Firefox mock 后台 51/51 通过；真实线上站长登录/写入未测，见汇报与 `docs/owner-center.md`。
- **2026-12-28（塔防迁到独立公开仓库 `maomao-td`）**　按站长决定，《共鸣之塔》从主站仓库整体迁出到独立公开仓库 **<https://github.com/maomao1OvO1/maomao-td>**（MIT，GitHub Pages：<https://maomaowang.top/maomao-td/>，`maomao1OvO1.github.io/maomao-td/` 会自动 301 到这里）：用 `git subtree split -P games/td` 保留 25 个历史提交，迁出 161 个文件（`source/src/`、`source/game.html`、59 个测试、`docs/`、`patches/`、`support.html`、`version.json`、`donate/` 等）；新仓库补 `LICENSE`、`NOTICE.md`、`.nojekyll`、`.gitignore`、独立 `README.md` 与根 `index.html`；更新检查/支持页/分享 meta/canonical 改为新仓库 Pages；APK 与源码包重新上传到新仓库 `td-v9.19` Release（文件名与 sha256 与旧资产一致，旧主站 Release 暂时保留）。主站 `games/td/**` 只保留 `index.html`、`source/game.html`、`support.html`、`source/src/index.html` 跳转页与 `version.json` 兼容清单，删除其余正文；大厅/首页/404/render/sitemap/分享卡/更新按钮/文档引用全部更新。主站版本：`sw.js` `CACHE_NAME="maomao-v135"`（CORE 仍 207 项）、`main.js?v=40`（注册 `/sw.js?v=135`）、`share-lazy.js?v=2`、`og-td.png?v=3`（按新游戏 URL 重生成）、`js/home/07-td-update-button.js?v=4`；主站不再改 `games/td` 游戏代码。三份 README（主站、新塔防仓库、个人主页）已重写。真实读屏器/真机与旧 Release 清理待站长决定。
- **2026-12-27 深夜（全站无障碍修复，塔防除外）**　按 [docs/a11y.md](./docs/a11y.md) 的逐项清单修复审查报告里的 P0/P1/P2（P0 7/7、P1 27/27、P2 25/25；塔防 P0-8、P1-9/P1-27 的 td 部分、P2-26 跳过，`games/td/**` 未动）：公告条名称/共享弹层 `inert` 背景、登录错误与对比、owner/旧管理页、2048/贪吃蛇/排行榜、围棋/国际象棋/五子棋键盘棋盘与坐标落子、orbit/大鱼/猜数字/打字测试、太阳系天体列表与卡片、TTS 状态播报与禁用对比、博客/状态页/渲染页、硬件与摄像头测试页（弹窗改页内提示、取消/超时/进度、main/h1/隐私说明）。**axe 最终 90 个页面/状态 + owner 21 状态 + 硬件/相机 28 组 + TTS 14 状态全部 0 违规**；`node --test` 21/21、hw-general 92/92、TTS 48/48+78/78 等回归见文档。版本：`sw.js` `CACHE_NAME="maomao-v135"`（CORE 207 项）、`main.js?v=40`（注册 `/sw.js?v=135`）、`site-system.css?v=29`、`site-pages.css?v=23`、`site-shell.js?v=28`、`style.css?v=46`、`login.js?v=31`、`share.js/css?v=3`、`owner/owner.js?v=13`、`owner/owner.css?v=7`、`owner/owner-admin.css?v=2`、`blog/blog.js?v=6`、`blog/dynamic.js?v=9`、`tts-web/sw.js` `VERSION=tts-web-v40`、`tts-web/app.js?v=33`；重建 `blog/**` 两次 sha256 一致。真实读屏器/真机/真实 TTS 170MB/真实后台写入未测，详见文档 §5。
- **2026-12-27 晚（动态文章代码块修复）**　修复 `blog/dynamic.js` 的 Markdown 解析器：闭围栏前误调 `flush()` 会把代码行当成普通段落输出，`<pre>` 里只剩语言标签；现在只在开围栏时收尾段落。`blog/dynamic.js?v=9`、`main.js?v=40`、`sw.js` 的 `CACHE_NAME="maomao-v135"` 并注册 `/sw.js?v=135`（`CORE_ASSETS` 仍 207 项）。本地 Playwright Firefox 加真实 Firestore 验证动态文章 3 个代码块都渲染进 `pre > code`（111/94/55 字符），正文没有泄漏代码行，无 pageerror；线上 Pages 构建成功，`blog/dynamic.js?v=9` 已含修复。
- **2026-12-27 晚（手机端收尾轮）**　① **排行榜本周目标**：8 个游戏各配固定目标 + 一句挑战提示 +「去玩」按钮，总览 / 单游戏 / 空榜都显示；是否达标只看真实第一名成绩，**不写假数据**。② **Service Worker 新版本提示**：`main.js` 在已有旧 SW 控制的页面检测到新 SW 接管时，底部弹一条不打扰的提示（点「刷新更新」才 reload，可点「稍后」关闭）。③ **分享**：**移除二维码**（手写编码器对照未通过）；新增 `share-lazy.js` 给 TTS / 太阳系 / 塔防单文件页懒加载分享入口；动态文章加载后同步 og/twitter 标题摘要与 canonical/og:url；20 张分享卡重新生成并量化压缩（约 4.9MB→1.4MB，`?v=2`）。④ **TTS**：下载显示速度 / 剩余时间、取消下载（保留已完成分卷、可重试）、清理模型缓存（只清 `tts-web-models-*`）；`app.js?v=33`、`tts-web-v40`（SW 取消传播）。⑤ **博客**：无静态文章时输出 3 张骨架占位卡；首页 Firebase SDK 与 5 个辅助脚本改 `defer`。⑥ **历史遗留**：管理页成绩全量分页；围棋停一手清劫点、落子清零 `passCount`；塔防新局清旧无尽档、重复 `id="endlessBtn"` 改 `endlessQuickBtn`、机枪塔音色；`solar-system` 火星纹理修复 + 14 张贴图转 WebP（9.7→4.74MiB，署名保留）；`sitemap` 去过渡页补塔防页。⑦ **验证**：单测 21/21、TTS 48/48+39/39、分享 30/30+41/41、静态文章 5/5、太阳系 73/73、博客/首页 7/7、SW 7/7、排行榜 17/17、管理页 7/7+11/11、塔防 `deep54` 通过；Lighthouse 新测见 `docs/lighthouse.md`。⑧ **清理**：旧 bundle 与测试临时按站长授权清理（见 `docs/repo-size.md`）；未重写 main 历史。
- **2026-12-27（本轮文档/部署事实 · 版本以本文件与 `sw.js` 为准）**　① **塔防外置**：APK 与源码包已迁到 GitHub Releases 固定地址 —— `https://github.com/maomao1OvO1/maomao-td/releases/download/td-v9.19/maomao-td-latest.apk` 与 `.../maomao-td-source.zip`（2026-12-28 起迁移到新仓库 `maomao-td`），`games/td/` 不再保存二进制（源码包仍是旧 v9.19 快照，当前仓库 `games/td/source/src/` 为准）；`games/td/version.json` 的 `url`、`UPDATE_JSON_URL` 与支持页地址都已迁到 `https://maomaowang.top/...`。② **测速文件**：`assets/speedtest.bin` 改为 4MiB，测速按 3 轮累计 ≥10MiB（实际 12 MiB）计算。③ **KataGo**：`games/go/katago-test/assets/tfjs/` 第三方 wasm 已补齐（simd / threaded-simd / 基础版）。④ **TTS**：`tts-web/sw.js` 在模型分卷经 SW 中转时把页面取消传播到上游（`tts-web-v40`）。⑤ **塔防测试**：`games/td/source/test/` 59 个脚本。⑥ **注释、死代码与无障碍**：全站旧注释就地改写（HTML/JS/CSS/MJS/PY 中「【日期 注】」计数 0；`firestore.rules` 按红线未动）；删除确认无引用的 `toggleDevSub`、`plainText`、`backupBoard/previousBoard/confirmScore`、`OWNER_EMAIL(S)`、`SLX/SLY`、`render.html` 的 `text()` 与塔防旧 `TUT_STEPS`；共享 CSS 删除确认无引用的规则（`style.css` 65 条整规则 + 3 处部分选择器，四文件合计约 16KB，运行时 26 页 0 命中、320/390/1440 亮暗回归通过）；snake/fish/TTS 补 `<main>`/`h2`/`aria-label`，7 页移动端 A11y 全 100（LH 单次：home 89 / blog 72 / games 92 / snake 82 / fish 89 / tts 94 / owner 56，详见 `docs/lighthouse.md` §7）；文档瘦身并新增 `docs/归档-文档长文.md`。⑦ **当前版本**：`sw.js` `CACHE_NAME="maomao-v132"`（以 `sw.js` 为准）、`main.js?v=37`、`site-system.css?v=29`、`site-shell.js?v=28`、`share.js/css?v=3`、`share-lazy.js?v=2`、`tts-web/app.js?v=33`、`tts-web/sw.js` 的 `VERSION` 为 `tts-web-v40`。
- **2026-12-27 16:25~16:40（仓库瘦身，无功能改动）**　`.git` 约 1.1G → 备份 + 本地安全清理 + 经站长同意处理 10 个旧 tag/Release 后 → **66M**（GitHub 全新克隆实测 67M），整仓 139M；`main` 历史未重写。备份与回滚、限制与新 `.gitignore` 规则见 [docs/repo-size.md](./docs/repo-size.md)。
- **更早的更新条目**（2026-12-27 游戏体验修复与原创美术、第二阶段原创图标上线、2026-12-26 第三～六轮、2026-12-24、2026-12-23、2026-10 与 2026-09 等）已归档到 [`docs/归档-文档长文.md`](./docs/归档-文档长文.md) 第一节，原文保留。

---

## 📚 文档索引

| 文档 | 内容 |
|---|---|
| [docs/a11y.md](./docs/a11y.md) | 全站无障碍修复记录（2026-12-27）：逐项 P0/P1/P2 修复、axe/键盘/对比度/回归数字、未验证清单与复测命令；塔防全部跳过 |
| [docs/开发入门.md](./docs/开发入门.md) | **新人从这里开始**：目录地图、本地运行与外部依赖、每个功能改哪里、版本号 / 缓存约定、提交前检查清单、术语表 |
| [docs/联机游戏说明.md](./docs/联机游戏说明.md) | 8 款联机小游戏维护说明：游客/账号双入口与登录回跳、`/api/online/*` 接口、账号联机胜场榜（独立集合/只账号/游客不写/围棋只记胜场/公开只读 API/ranking 分区）、房间视图/幂等/TTL/限频、各游戏服务端权威边界、`MMOnline.mount` 接入、安全隐私、部署/健康检查、测试与未验证、故障排查 |
| [docs/游戏音效与真人口径.md](./docs/游戏音效与真人口径.md) | 小游戏原创音效：旧 9 款 55 个 + 2026-12-29 新 4 款专属 38 个（事件/生成脚本/试听证据路径/旧 55 未变/静音门控/联机重连不补播）；排行榜只统计真人获胜的口径与迁移 |
| [docs/代码注释说明.md](./docs/代码注释说明.md) | 注释的长期约定、当前状态、跳过清单与遗留；历轮逐文件长记录归档在 [docs/归档-注释轮记录.md](./docs/归档-注释轮记录.md) |
| [docs/原创图标说明.md](./docs/原创图标说明.md) | 114 枚「星屑软陶徽章」的设计、替换范围、安全边界与重新生成方法（原版 107 + 2026-12-29 增补 5 的历史与证据） |
| [docs/游戏原创美术说明.md](./docs/游戏原创美术说明.md) | 贪吃蛇 18 张、大鱼吃小鱼 16 张素材的清单、配色 / 坐标约定与接入方式；新 4 款页面内自绘美术、第二阶段旧 9 款美术统一重做、蛇头/果实修复与分享卡/图标计数 |
| [docs/share.md](./docs/share.md) | 全站 meta 规范、分享卡生成/统一分享面板/懒加载入口、动态文章 meta、验证边界（二维码已移除）；该文档为早期说明，分享卡当前 **25 张**，以 `assets/share/` 与 `scripts/generate_share_cards.py` 为准 |
| [docs/lighthouse.md](./docs/lighthouse.md) | 7 页 Lighthouse 改前（bdc0427）/改后真实分数、扣分项与手机端限制；2027-01-01 状态：§8 补记 2027-01-01 凌晨 Windows 桌面 Chrome 159（Lighthouse 13.9.1，`--preset=desktop`）七页桌面复测；移动端最新分数仍为 2026-12-27，当前版本移动端复测未做 |
| [docs/repo-size.md](./docs/repo-size.md) | 仓库瘦身记录：清理前/后体积、旧 tag/Release 处理与备份、剩余大头、防复发约定与回滚方式 |
| [docs/owner-center.md](./docs/owner-center.md) | 站长中心使用说明（现行用法、关键约定；历次改版记录在归档文档；含 2026-12-31 待站长清单） |
| [docs/owner-auth.md](./docs/owner-auth.md) | **站长认证专题**：Passkey 登录/安全设置/任意站长 Passkey 授权删除/忘记密码/API Token scope/当前真实验收状态与待站长步骤 |
| [docs/firestore-rules.md](./docs/firestore-rules.md) | Firestore 规则设计、集合权限、当前发布状态与 2026-12-31 待发布项（ownerPasskey/tictactoe/显式拒绝）；Emulator 实跑 34/34 与发布步骤 |
| [docs/firestore-rules-cases.md](./docs/firestore-rules-cases.md) | Firestore 规则人工用例（#1–#39）与 2026-12-31 ownerPasskey/Emulator 自动用例（#40–#51） |
| [docs/quotes.md](./docs/quotes.md) | 首页 20 条随机语录的作者与出处核对表 |
| [docs/归档-文档长文.md](./docs/归档-文档长文.md) | 各文档移出的旧历史 / 旧版本记录 / 教程级细节（按来源文档标注，原文保留） |
| [blog/README.md](./blog/README.md) | 博客两套文章来源、front matter、草稿与构建说明 |
| [maomao-td · README](https://github.com/maomao1OvO1/maomao-td) | **独立仓库**《共鸣之塔》：源码、构建/测试、文档、APK/源码包 Release、许可与Pages 地址 |
| [maomao-td/docs/manual.md](https://github.com/maomao1OvO1/maomao-td/blob/main/docs/manual.md) · [modding.md](https://github.com/maomao1OvO1/maomao-td/blob/main/docs/modding.md) | 塔防机制 / 数值说明与改造指南（新仓库） |
| [music/README.md](./music/README.md) | dizzylab 收藏来源与许可边界 |
| [games/stockfish/SOURCE.md](./games/stockfish/SOURCE.md) | Stockfish 引擎来源与 GPLv3 说明 |
| [NOTICE.md](./NOTICE.md) · [LICENSE](./LICENSE) | 第三方许可范围与代码 MIT 许可（法律文本以原文为准） |

---

## 📄 许可声明

- **原创代码、文档与站长自有素材**：采用 [MIT](./LICENSE)（Copyright 2026 maomao1OvO1），可自由使用、修改、分发，包括商业用途，但须保留版权与许可声明。
- **头像 / 站点图标**：自 2026-12-29 起，站点图标与首页头像为本站用 Python/Pillow 自绘的**紫色星芒主题**（奶油白四角星 + 星屑，`scripts/generate_site_icons.py` 生成 `icon.png`/`icon-1024.png`/`icon-192.png`/`icon-512.png`/`icon-maskable-*`/`favicon-*`/`favicon.ico`/`apple-touch-icon.png`），属于本站自有素材、按 MIT 覆盖，未使用 AI 生图/外链/emoji。旧绿发同人头像 `maomao.jpg` 已停用并从当前仓库移除；其历史署名与来源仅作为已停用记录保留在 [NOTICE.md](./NOTICE.md) 的「历史：站点头像与 favicon」。
- **《共鸣之塔》**：已于 2026-12-28 迁到独立仓库 [`maomao1OvO1/maomao-td`](https://github.com/maomao1OvO1/maomao-td)，其源码、文档、素材与赞赏码例外按新仓库的 [LICENSE](https://github.com/maomao1OvO1/maomao-td/blob/main/LICENSE) / [NOTICE.md](https://github.com/maomao1OvO1/maomao-td/blob/main/NOTICE.md) 处理；主站不再包含塔防正文，只保留跳转页与旧版更新清单。
- **`music/` / Dizzylab**：当前仓库不托管音频、封面或官方 SVG 文件；音乐页只展示 dizzylab 官方链接和五张官方徽章（运行时外链加载），版权归 dizzylab/原作者，不适用 MIT。五张来源与官方地址见 [music/README.md](./music/README.md)，许可范围见 [NOTICE.md](./NOTICE.md)。
- **第三方资源**：`games/stockfish/` 为 GPLv3（对应源码见 [SOURCE.md](./games/stockfish/SOURCE.md)）；Web KaTrain / KataGo、TTS 运行时与 MeloTTS 模型、Solar System Scope 贴图、dizzylab 链接/徽章按各自上游条款；许可清单与第三方通知见 [NOTICE.md](./NOTICE.md) 与各子目录通知文件。当前树不含音频，也未使用任何未确认许可的封面。
- **未明确授权的内容**：默认保留所有权利；如你是权利人希望更正署名或下架，请通过本站首页「联系我」留言箱或本仓库 Issue 联系。

---

## 🤝 贡献与开发约定

- 改动先在本地自测：手机端 Chrome / 桌面端、明暗主题、登录、缓存版本号、控制台无报错；关键页面在桌面与手机宽度各看一遍。
- **只改必要范围**：不顺手重构无关代码，不整文件格式化，不改无关文件的换行风格（仓库里部分文件是 CRLF，部分是 LF）。过时注释直接就地改写成符合现状的描述（不再保留旧注释 + 【日期 注】的双层写法），文件头不要堆变更日志；历史写在最近更新或归档文档。
### 维护约定 / 代码注释

修改本仓库代码前先读 [AGENTS.md](./AGENTS.md)。任何 AI 或人新增、修改函数 / 方法 / 样式 / HTML 区块 / 构建脚本时，必须同时写或更新中文新手向注释；只改代码不写注释视为未完成，不允许提交。

- 注释面向所有读者、用中立口吻：不写第一人称（我 / 我们 / 我的 / 咱们）与第二人称（你 / 你的 / 您），不写私人称呼、私人设备或路径、AI 套话、表情符号、工作汇报与日期流水账。
- 文件头保持 2～15 行，写清文件用途、加载方 / 调用方、依赖、主流程与修改注意点；历史放 Git 提交或 docs，不堆在文件头。HTML 大区块用 `<!-- 区块：… -->`，CSS 用 `/* 区块：… */`。
- 旧注释与现状不符时在原处改写或删除，只保留当前正确说明；不保留旧注释再追加【日期注记】。
- 完整口径、跳过清单与当前状态见 [docs/代码注释说明.md](./docs/代码注释说明.md)，上手顺序见 [docs/开发入门.md](./docs/开发入门.md)。
- **生成物只改源**：`gate.js`、博客生成物不要直接手改；塔防 `game.html` 在独立仓库由 `build.js` 重建；改后按构建说明验证。
- 改完 CSS / JS bump 版本号与 SW 缓存；纯注释 / 纯文档且语义等价时不 bump；改完博客静态源稿重新构建并确认草稿未混入。
- 所有改动验证通过后再一次性提交，确认远端 `main` 没有新提交后推送（不 force）；推送后等 Pages 构建并做线上核对。
- 不写入密钥、令牌、真实邮箱、私有服务器地址或后台绕过细节到仓库或前端；不删线上数据、不改无关仓库历史；涉及规则 / 域名 / Pages 的变更单独确认并留回滚说明。
- **Issue / 反馈**：欢迎在 [Issues](https://github.com/maomao1OvO1/maomao1OvO1.github.io/issues) 描述现象、复现步骤与期望结果（附浏览器 / 系统版本与脱敏后的控制台报错文字），或通过本站首页留言箱联系站长（需登录）。请不要粘贴任何密钥、令牌、Cookie 或邮箱。

---

<img src="https://opengraph.githubassets.com/1/maomao1OvO1/maomao1OvO1.github.io" width="100%" alt="仓库卡片" />

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:2b1b4d,100:7c5cbf&height=120&section=footer" width="100%" alt="页脚" />
