<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:7c5cbf,100:2b1b4d&height=210&section=header&text=%E6%AF%9B%E6%AF%9B%E7%9A%84%E7%BD%91%E7%AB%99&fontSize=58&fontColor=ffffff&animation=fadeIn" width="100%" alt="毛毛的网站" />

<img src="assets/readme-tagline.svg" width="780" alt="一句话介绍" />

🧰 **工具站**：[Baigong · 工具袋](https://tools.maomaowang.top/) —— 61 个在浏览器里跑完的在线小工具，文件不上传、不用注册，中 / 英 / 日三语。

📝 **现在去逛**　[🏠 主站](https://maomaowang.top/) ｜ [📝 博客](https://maomaowang.top/blog/) ｜ [🛠 站长中心](https://maomaowang.top/owner/) ｜ [🗼 玩《共鸣之塔》](https://maomaowang.top/games/td/source/game.html) ｜ [🎮 游戏大厅](https://maomaowang.top/games.html) ｜ [🏆 排行榜](https://maomaowang.top/games/ranking.html) ｜ [📱 硬件测试](https://maomaowang.top/hardware-lab/) ｜ [🔊 声库实验室](https://maomaowang.top/tts-web/)

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)
![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-222222?style=for-the-badge&logo=githubpages&logoColor=white)

![Website](https://img.shields.io/website?url=https%3A%2F%2Fmaomaowang.top&label=%E5%9C%A8%E7%BA%BF%E4%B8%BB%E7%AB%99&up_message=%E6%AD%A3%E5%B8%B8&down_message=%E6%8C%82%E4%BA%86&style=flat-square)
![小游戏](https://img.shields.io/badge/%E5%B0%8F%E6%B8%B8%E6%88%8F-8%20%E6%AC%BE-ff69b4?style=flat-square)
![原创塔防](https://img.shields.io/badge/%E5%8E%9F%E5%88%9B-%E5%85%B1%E9%B8%A3%E4%B9%8B%E5%A1%94-9b59b6?style=flat-square)
![Last commit](https://img.shields.io/github/last-commit/maomao1OvO1/maomao1OvO1.github.io?style=flat-square&color=success)
[![License: code MIT only](https://img.shields.io/badge/license-code%20MIT%20only-7C5CBF?style=flat-square)](./NOTICE.md)

🔗 **主站**：https://maomaowang.top ｜ **GitHub Pages 地址**：`maomao1ovo1.github.io`（301 跳转到主站）｜ **许可**：[代码 MIT](./LICENSE)（仅站长原创代码、文档与自有素材；`music/` 与 Dizzylab 链接/徽章及第三方资源不适用，详见 [NOTICE.md](./NOTICE.md)）

</div>

---

## 📖 目录

- [✨ 功能亮点](#-功能亮点)
- [📝 博客与站长中心](#-博客与站长中心)
- [🗼 原创塔防《共鸣之塔》](#-原创塔防共鸣之塔)
- [🛠️ 技术栈与架构](#️-技术栈与架构)
- [📁 目录结构](#-目录结构)
- [🚀 本地运行](#-本地运行)
- [✍️ 写文章与发布内容](#️-写文章与发布内容)
- [🔐 登录、安全与隐私](#-登录安全与隐私)
- [🌐 部署与版本约定](#-部署与版本约定)
- [🔄 最近更新](#-最近更新)
- [📄 许可声明](#-许可声明)
- [📜 开发约定](#-开发约定)

---

## ✨ 功能亮点

**📝 个人博客**　静态 Markdown 文章 + Firestore 在线文章/感言统一展示，支持发布时间精确到分钟（旧 date-only 兼容）、独立的「阅读约 X 分钟」、标签筛选、按时间新↔旧排序、TOC 当前章节高亮、表格、代码复制、feed.xml 与 sitemap；文章/感言可在站长中心直接写、预览、发布。

**🛠 站长中心**　`/owner/` 是站长专属工作台：文章草稿/发布/取消发布/删除、公告实时编辑与预览、用户管理、留言箱、玩家汇总、声库实验室等工具入口。前端按站长 UID + 邮箱已验证判断，真实权限由 `firestore.rules` 的 `isOwner()` 强制。

**📢 全站公告栏**　在顶部导航下方、正文上方，不吸顶、轻量一行、不抢 Hero。优先读 Firestore `site_announcement/current`，失败回退 `site-config.js`；公告支持任意多条链接（`links` 数组，旧 `link/linkText` 兼容）和超长文字；长公告自动横向滚动（时长按实际宽度计算，无 28 秒上限），支持暂停/继续与关闭，仅桌面精确指针悬停暂停；`prefers-reduced-motion` 下不滚动，单行省略号展示，完整内容点「查看详情」阅读。公告分两级（2026-12-26 起）：**普通公告只显示公告条，绝不自动弹窗**，点「查看详情」看全文与全部链接；**只有紧急公告**（`id` 以 `urgent-` 开头，只读兼容 `level:"urgent"`）才自动弹窗——「重要公告」+ 最多 3 行摘要 +「查看详情 / 知道了」，全文区限高独立滚动；右上角 ×、Esc、点遮罩、「知道了」都能关。同一条公告同一访客只自动弹一次（`mm_ann_modal_ack_<id>` 记住，任何关闭方式都算已读），并设 **7 天冷却**（`mm_ann_urgent_last` 记最近一次实际自动弹出的时间），冷却期内新的紧急 ID 也只出公告条并记 ack、不补弹；「换新 ID」主要让公告条重新出现，不会让老朋友反复被弹。公告条关闭记忆 `mm_ann_closed_<id>` 独立于弹窗 ack，手动点「查看详情」不写 ack；`/owner/` 后台不自动弹；同一时刻最多一个打断层。

**💬 首页随机语录**　展示带作者的开源 / 自由软件 / 知识共享名言（当前 20 条，全部有可查证出处）；页面显示 `内容 ——作者`，每次刷新随机取一条。原文、作者与来源保存在 `main.js` 的 `QUOTES`，逐条核对表见 [`docs/quotes.md`](./docs/quotes.md)。

**👑 站长登录欢迎动画**　仅站长主动登录成功后出现一次金色「站长，欢迎回来」；刷新/重新打开、普通账号、游客不会触发，`prefers-reduced-motion` 下减弱效果。相关文件：`js/owner-welcome.js`、`owner-welcome.css`。

**🤖 AI 余额一键查询**　主页查询盒支持 DeepSeek / Kimi / OpenAI，粘贴自己的 Key 就能查 —— **Key 不入库、不上传**，浏览器直连官方接口，带一键刷新与清除。

**🎮 小游戏大厅**　2048 · 贪吃蛇 · 打字 · 猜数字 · 五子棋 · 象棋 · 捕鱼 · 围棋，**全部接入排行榜**（Firestore）。

**🎨 游戏原创美术「星屑软陶」**　2026-12-27 为《贪吃蛇》《大鱼吃小鱼》用 Python/Pillow 重画整套原创美术并接进游戏：贪吃蛇 17 张 PNG（亮/暗棋盘、四向蛇头、直身、四向转弯、四向尾巴、莓果食物，`assets/games/snake/`，`scripts/generate_snake_assets.py`）；大鱼吃小鱼 10 张 PNG（玩家鱼、2 小鱼、2 中鱼、2 大鱼、亮/暗水下背景、气泡，`assets/games/fish/`，`scripts/generate_fish_assets.py`）。全部为本站原创几何绘制（无 emoji 当游戏美术、无 AI 生图、无外网/图标库素材），风格延续 `assets/icons/` 的圆润软陶、高光与浅渐变，亮暗主题各有一套配色；维护与重画见 [`docs/游戏原创美术说明.md`](./docs/游戏原创美术说明.md)。

**🏆 排行榜（Firestore 云数据库）**　免费额度、永久保存、零冷启动；同名玩家自动覆盖；排行榜已分页读取；站长可增删改分数、删除某玩家全部记录、查看玩家汇总、维护「呼吸灯名单」、管理用户；真实权限走 Firestore 规则与站长后台 API。

**📱 硬件测试大厅**　浏览器里检测摄像头、麦克风、屏幕、电池、网络、传感器、手柄、触摸等设备能力，免装 App。

**🎵 音乐 · 相册 · 💬 留言箱**　音乐页是 **dizzylab 收藏**：5 张已购专辑各带 dizzylab 官方 `embed.svg` 外链徽章（2026-12-26 起五张补齐，统一用官方带尾斜杠地址，真实浏览器逐张核对标题），卡片等宽等高、按钮沉底、加载失败保留 alt；不复制官方 SVG/封面、不托管音频、不嵌播放器；首页 `#music` 只做收藏入口。相册是私藏角落；留言需登录后发送，经站长后台 API 写入，带**前后端端到端蜜罐**（页面隐藏诱饵 `company_url` 随请求上送，后端对非空诱饵返回与成功相同的响应但零落库、零通知、不重试）/ 本地 5 分钟限频 / 长度限制，**源码零邮箱**。

**🔊 声库实验室（TTS）**　`/tts-web/` 在浏览器本地合成（sherpa-onnx wasm + MeloTTS），**2026-12-26 起对所有人公开：未登录游客、普通登录用户、站长都直接进入使用，不要求登录、不判断站长身份、不加载 Firebase 或站长欢迎脚本**。wasm/胶水与 `.data` 从当前站点同源 `/tts-web/` 读取，模型首次下载约 170MB，之后走浏览器/Service Worker 缓存；模型外置在公开资源仓库 `maomao-site-assets`（raw + CORS），不向页面下发任何账号令牌、管理凭据或私钥，文字只在本机合成不上传。旧地址 `/games/tts.html` 已改为跳转到 `/tts-web/`。2026-12-26 第六轮首屏只突出文本框、语速/音色与「合成并试听」，音量、情绪、韵律、句间停顿、读音纠正收进可展开的「更多设置」；准备、进度、失败与合成状态都改为日常中文（不直接展示 wasm、model.part1、HTTP 404 等内部细节），功能与模型地址不变。本地预览可从仓库外 `_offsite-assets/tts/models` 回退读取。

**👤 登录系统（Firebase）**　Google / GitHub / 邮箱 / 游客可用；支持绑定解绑三方账号、邮箱验证、修改密码需当前密码验证；**2026-12-26 起首页默认直接公开浏览**，不再自动弹全屏登录门，顶栏右上角保留「登录」入口（按需打开登录方式选择，可 ×/Esc/点遮罩关闭）；只有发留言等确需身份的操作才给可取消的礼貌提示；登录方式弹窗带 Cloudflare Turnstile 真人验证。

**🛡️ 反爬守卫 v6.0 + 设备门禁状态**　反爬 v6 采用真人优先、多信号组合（不再无交互秒拦，弱特征降权、平台区分、合成事件不判死），保留蜜罐与验证页；本地预览默认不跑，`?ab=preview` 可自查。**设备适配门禁 v19 已关闭、所有设备放行**，`device-check.js` 仅保留代码；`gate.js` 是两者的合并生成物。

**🚧 施工页保留**　`site-config.js` 的 `SITE_MODE` 当前固定为 `"live"`（线上不再跳施工页）；仍保留 `construction.html`，改回 `"construction"` / `"auto"` 可重新开启。

**🌙 共享设计系统**　`site-system.css` 提供亮/暗两套设计 token（不再是整页纯黑/纯白或旧的 `#121212 / #1e1e1e / #333` 固定配色）；`site-pages.css`、`site-shell.js` 统一页面布局与导航/页脚/公告栏，页面内组件跟随主题 token。

**🎨 全站原创图标「星屑软陶徽章」**　2026-12-27 第二阶段落地：全站功能性界面 emoji 改为站点自己用 Python 画的 **107 枚原创 96×96 RGBA PNG**，存放在 `assets/icons/`，同源离线可用、不依赖设备 emoji 字体/外链图标库/字体图标。`site-icons.css` 负责陶牌尺寸、旧浅底容器、按钮/奖牌与提示框亮暗；`site-icons.js` 提供 `MMIcon.img/html/set`、安全的动态文本 `data-auto-icons` 增强及含图标原生 `alert` 的 `alertdialog` 替代层。覆盖首页/导航/八款游戏与大厅、15 张硬件入口及两套硬件子页内部状态、账号登录、动态天气整组、排行榜奖牌皇冠、游戏 AI/胜负/俏皮提示等。**保留**：Dizzylab 官方徽章、站标与已有内联 SVG、棋类棋子/方向/评分等规则符号、塔防内部上百个玩法美术、公告/语录/昵称/留言/剪贴板等用户内容与普通排版符号。生成脚本已纳入 `scripts/generate_icons.py`；维护方法、安全边界与逐项范围见 [`docs/原创图标说明.md`](./docs/原创图标说明.md)。

**🧪 JS 渲染演示页**　`render.html`，单文件、零依赖、零请求：HTML 里只留一个空的 `<div id="app"></div>`，标题 / 卡片 / 标签 / 页脚全部由 JS 现场创建（数据驱动 + 打字机 + 卡片 3D 倾斜）。

---

## 📝 博客与站长中心

- **博客入口**：[`/blog/`](https://maomaowang.top/blog/)。静态文章由 `blog/posts/*.md` + `scripts/build-blog.mjs` 生成；在线文章存 Firestore `blog_posts/{slug}`，公开列表会把两类文章按发布时间统一排序合并。
- **文章 / 感言**：`type` 为 `article` 或 `essay`；支持标题、slug、发布时间（`datetime-local`，存 `YYYY-MM-DDTHH:mm`，北京时间）、标签、摘要、封面、Markdown 正文、草稿/发布状态。列表卡片和文章页都单独显示「阅读约 X 分钟」（中文 400 字/分钟、英文 200 词/分钟；最小 1 分钟）；列表页有类型 + 标签筛选与时间排序切换（新→旧 / 旧→新，`?sort=old`），文章页支持 TOC 高亮、表格、复制代码、阅读进度。
- **在线文章**：站长在 `/owner/` 保存并发布后，公开访问地址是 `/blog/post.html?slug=...`；动态文章客户端渲染，页面 `noindex,follow`，不会进 sitemap/feed。需要 SEO 的旧文章继续走静态 Markdown 构建。原静态文章《博客开张》（hello-blog）已迁移到 Firestore，旧 URL `/blog/hello-blog/` 保留 `noindex` 重定向；站长可在列表/文章页的快捷按钮「编辑 / 改时间 / 删除」（仅站长可见），`/owner/?post=<slug>&focus=date` 会自动打开并聚焦时间字段。
- **静态文章**：每次正常构建会更新 `/blog/index.html`、文章页、`/blog/feed.xml` 与根 `sitemap.xml` 的博客条目；`draft: true` 与不带 `--drafts` 的草稿产物不会提交/上线。详见 [`blog/README.md`](./blog/README.md)。
- **发布/修改**：已发布文章也能直接点「保存修改」保持发布状态；取消发布、删除（二次确认）流程保持。静态文章与 Firestore 文章统一由 `blog/blog-time.js` 解析时间与阅读时长；构建模板/迁移规则见 [`blog/README.md`](./blog/README.md)。
- **公告**：站长中心「公告」标签可编辑不限字数的文字、任意多条链接（URL + 可选链接文字，可增删行）、显示范围、启用开关与**公告级别（普通 / 紧急）**，支持保存前分级预览、重置和「换新 ID（重新显示公告条）」。级别不改 Firestore 字段：紧急公告的 `id` 以 `urgent-` 开头（旧数据无前缀一律普通）；换新 ID 主要让公告条重新出现，紧急弹窗仍受同访客「同 ID 只自动弹一次 + 7 天冷却」限制，不会无脑反复弹。落库 `links: [{url,text}]`，同时镜像首条到旧 `link/linkText`，读取兼容旧数据；Firestore 文档：`site_announcement/current`。
- **权限**：公开只能读已发布文章与公告；读草稿、写/删文章、写公告都需要站长身份（Firestore 规则 `isOwner()`）。规则发布/备份记录见 [`docs/firestore-rules.md`](./docs/firestore-rules.md)，站长中心说明见 [`docs/owner-center.md`](./docs/owner-center.md)。

---

## 🗼 原创塔防《共鸣之塔》

> 自己一个人写的塔防 —— 2026 年 9 月上线，是这个站里最“重”的作品。

| | |
|---|---|
| 🎯 **玩法** | **元素共鸣**（相邻不同元素的塔互相增幅，91 种组合）· 8 座塔 · 强化卡 · 无尽模式 · 图鉴 · 每日挑战 |
| 🎨 **美术** | **像素风**、**零图片素材** —— 40 款图标全部**用代码绘制**（20×20 像素网格放大成真方块边） |
| 📦 **两种玩法** | 网页直接开玩 ｜ 打包成 **安卓 APK**（覆盖安装友好，存档保留） |
| 🔓 **源码完全开放** | 配套《完整说明》与《改造指南》：**想改数值、加塔、加关卡，照着改就行**（打包流程也写在里面） |

👉 **马上玩**：https://maomaowang.top/games/td/source/game.html

---

## 🛠️ 技术栈与架构

纯静态前端（**无框架**，原生 HTML / CSS / JS），数据/登录用 Firebase，部署在 GitHub Pages + Cloudflare 前：

| 组件 | 说明 |
|---|---|
| **托管** | GitHub Pages；Cloudflare 前置（自定义域 `maomaowang.top`）；`github.io` 301 到主站 |
| **Firebase Auth** | Google / GitHub / 邮箱密码 / 游客；邮箱需验证；首页登录门使用 Cloudflare Turnstile 真人验证 |
| **Firestore** | `scores`（排行榜）、`special`（呼吸灯名单）、`blog_posts`（在线文章）、`site_announcement`（公告）；`contact_messages`、用户/TTS 词表/偏好由站长后台 API 用 Admin SDK 访问；集合与安全规则见 [`firestore.rules`](./firestore.rules) 与 [`docs/firestore-rules.md`](./docs/firestore-rules.md) |
| **Service Worker** | `sw.js` 管理主站预缓存；改 CSS/JS 时统一 bump `?v=` 与 `CACHE_NAME` 破缓存 |
| **站长后台 API** | `maomao-admin-api`（Render）：用户管理、留言列表/收发、部分站长操作；带限频与安全头（具体实现见其后端仓库） |
| **TTS 资源** | 声库模型在公开仓库 `maomao-site-assets` 的 `tts/`（raw + CORS）；本地预览可从仓库外 `_offsite-assets/tts/models` 回退 |
| **本地预览** | `tokens-server.js`：Node 静态预览服务器，端口 `PORT`（默认 3000）；TTS 本地模型回退也在这里处理 |
| **博客构建** | `scripts/build-blog.mjs`（Node 内置能力，无第三方构建依赖）；Markdown → 静态文章页/列表/feed/sitemap |
| **Firestore 规则** | 根目录 `firestore.rules`；规则测试用例在 `docs/firestore-rules-cases.md`；规则已发布记录见 `docs/firestore-rules.md` |

> **安全边界说明**：排行榜公开上报无法仅靠 Firestore 规则证明成绩真实；规则只降低污染，彻底防作弊需要 App Check 或服务端权威计分。前端不保存任何 AI Key 或管理密钥；后台真实权限由 Firestore 规则 + 站长后台 API 校验。

---

## 📁 目录结构

<details>
<summary><b>点开看主要文件 🗂️</b></summary>

```
├── index.html              # 首页 / 登录门 / 账号入口 / hero / 公告栏容器（公告由 site-shell 动态插入）
├── blog/                   # 博客：index.html / post.html / blog-time.js / blog.js / dynamic.js / blog-admin.js / feed.xml / posts/ / assets/ / hello-blog 重定向
├── owner/                  # 站长中心：index.html / owner.js / owner.css（文章 / 公告 / 其他工具）
├── games/                  # 小游戏 + 排行榜 + 管理页 + 棋类引擎 + 塔防
│   ├── 2048.html · snake.html · typing.html · guess.html · gomoku.html · chess.html · fish.html
│   ├── ranking.html · admin.html · allplayers.html · users.html · contact-manager.html · tts.html
│   └── td/                 # 🗼 《共鸣之塔》（可玩入口 source/ + 文档 docs/ + 版本 version.json）
├── hardware-lab/           # 硬件测试大厅 + 子测试页
├── camera-test/            # 摄像头 / 传感器测试用例
├── tts-web/                # 网页版声库实验室（sherpa-onnx wasm + MeloTTS；模型外置）
├── solar-system/           # 太阳系 3D 交互（textures/ 贴图）
├── music/ · photoz/        # music/ 仅保留说明（不托管音频；见 music/README.md）/ 站长个人摄影
├── js/home/                # 首页分段脚本（访客计数、天气/余额懒加载、时钟、运行时间、Turnstile 门等）
├── js/owner-welcome.js · owner-welcome.css   # 站长登录欢迎动画
├── docs/                   # 站长中心、Firestore 规则、随机语录核对表、原创图标说明、代码注释说明
├── scripts/build-blog.mjs  # Markdown 静态博客生成器
├── scripts/generate_icons.py   # 107 枚「星屑软陶徽章」原创几何绘制脚本（Pillow，可单枚重画）
├── scripts/generate_snake_assets.py   # 贪吃蛇 17 张「星屑软陶」PNG 生成脚本（Pillow，可输出仓库外预览）
├── scripts/generate_fish_assets.py    # 大鱼吃小鱼 10 张「星屑软陶」PNG 生成脚本（Pillow，可单张重画）
├── main.js · login.js · weather.js · contact.js · tokens.js
├── site-config.js          # 全站 SITE_MODE / 站长 UID / 静态公告配置
├── site-system.css · site-pages.css · site-shell.js   # 设计 token / 页面布局 / 共享导航·页脚·公告栏
├── site-icons.css · site-icons.js   # 第二阶段：原创图标显示/无障碍尺寸 + MMIcon 动态换图/提示层
├── assets/icons/           # 107 枚 96×96 RGBA 原创软陶徽章 PNG（约 837 KB，Service Worker 离线预缓存）
├── assets/games/snake/ · assets/games/fish/   # 2026-12-27 游戏原创美术 PNG（17 + 10 张，SW 预缓存）
├── sw.js                   # 主站 Service Worker（预缓存 + CACHE_NAME）
├── firestore.rules         # Firestore 安全规则
├── gate.js · anti-bot.js · device-check.js   # 门禁合集（生成物）/ 反爬 v6 / 设备门禁 v19（已关闸）
├── construction.html · ab-blocked.html · device-blocked.html · why-blocked*.html
├── firebase-config.js · tokens-server.js · manifest.json · sitemap.xml · robots.txt
├── 404.html · error.html · render.html · music.html · photo.html · video.html · games.html
├── app/version.json · assets/readme-tagline.svg · assets/speedtest.bin · icon.png
└── CNAME · LICENSE · NOTICE.md · README.md
```

</details>

---

## 🚀 本地运行

```bash
# 推荐：静态预览 + 本地 TTS 模型回退（默认端口 3000；下面显式用 3001）
PORT=3001 node tokens-server.js        # → http://localhost:3001

# 纯静态预览（不需要 Node）
python3 -m http.server 3000 --bind 127.0.0.1
```

- 本地打开时 `site-config.js` 会把本地环境当作 `live`（可用 `?mm_mode=construction` 预览施工页）；线上固定为 `live`。
- 声库模型不在主站仓库；若本地要跑 TTS，可把模型放到仓库外 `../_offsite-assets/tts/models/`（`tokens-server.js` 会回退），否则会从 `maomao-site-assets` 的 raw + CORS 地址加载。
- 登录、Firestore 与 TTS 模型都需要可访问 Google / GitHub / raw.githubusercontent.com 的网络环境；打不开时首页仍有静态内容，留言会进本地队列稍后重发。

---

## ✍️ 写文章与发布内容

### 方式一：站长中心在线编辑（推荐）

1. 登录站长账号，进入 `/owner/`（电脑端点顶部「站长」，手机点抽屉里的「站长入口」）。
2. 「文章」→ 新建：填标题、slug、类型、发布时间（日期+时间）、标签、摘要、封面、正文；支持工具栏与实时预览。
3. 保存草稿 / 发布 / 取消发布 / 删除（有二次确认）。保存后 slug 锁定，离开未保存内容会提示。
4. 「公告」标签修改 `site_announcement/current`；支持预览、启用开关、换新 ID。
5. 公开博客列表会即时合并 Firestore 已发布文章；动态文章地址是 `/blog/post.html?slug=...`。

### 方式二：本地 Markdown 源稿

1. 在 `blog/posts/` 新建或修改 `.md`，按 `blog/README.md` 写 front matter 与 Markdown。
2. 运行 `node scripts/build-blog.mjs`（草稿预览加 `--drafts`，预览产物不要提交）。
3. 构建会更新 `/blog/index.html`、文章页、`/blog/feed.xml` 与 `sitemap.xml` 的博客条目；提交并推送到 `main`。

> 站长中心需要站长 Firebase UID + 邮箱已验证；真正写入权限由 Firestore 规则决定。Firestore 规则修改后请先在控制台/CLI 发布并备份，参见 `docs/firestore-rules.md`。

---

## 🔐 登录、安全与隐私

- **新访客与游客**：默认直接公开浏览，不写任何身份标记；原「游客」（`guestMode`）能力照常保留。右上角「登录」按需打开登录弹窗；留言等需登录的操作会先给「去登录 / 先继续逛」提示，取消不阻断浏览。
- **邮箱验证**：注册后需在邮件里点确认链接（没收到记得看垃圾箱）；未验证账号不能进入站长权限判断。
- **Turnstile**：首页登录方式弹窗（第 2 步）里有 Cloudflare Turnstile「我是真人」验证，未通过前锁住登录按钮（`js/home/08-turnstile-gate.js`）；验证机制本身未改动。
- **站长身份与入口**：`site-config.js` 提供全站统一的 `MMOwner.isOwner(user)`（真实 Firebase User、`uid === SITE_OWNER_UID` 且 `emailVerified === true`）。顶栏「站长」、手机抽屉「站长入口」、账号菜单「进入站长中心」、博客编辑/改时间/删除、排行榜「管理」、用户/留言/玩家汇总等管理入口只对真实站长显示；未登录游客和普通登录用户页面上看不到任何站长/管理入口。直接打开 `/owner/` 或管理页：未登录只给登录卡或友好引导，普通用户只看到「这里是站长自留地，你不是站长哦」与「回首页」，不显示后台表单或数据；站长本人照常进入完整工作台。前端隐藏只是体验，真正权限仍由 Firestore 规则与后台 API 强制校验。
- **后台 API 安全（2026-12-26）**：`maomao-admin-api` 的所有敏感接口独立验证 Firebase ID Token，站长判定统一为服务端 `OWNER_UID` + `email_verified === true`（兼容可选已验 `OWNER_EMAIL`），不信任客户端 uid/role；请求体上限 512KB、字段白名单/类型/长度/格式校验并拒绝多余字段，固定官方 Admin SDK 查询，统一中文错误、安全响应头、单请求超时与内存限频（同 uid/IP 60 秒留言限流），日志不打印 token/邮箱/服务账号/内部异常原文。公开 `/tts-web/` 是浏览器本地合成，不调用后台 `/api/tts*`；后者是仅站长可用的遗留服务端声库工具。
- **假后台诱饵与站长蜜罐看板（2026-12-26）**：隐藏诱饵入口 `/old-admin/`（不在任何正常导航/页脚/首页/sitemap 中，`meta robots noindex,nofollow` 且 `robots.txt` 各 UA 组 `Disallow: /old-admin/`）是一个完全独立的假旧版“站长管理登录 / 数据维护入口”：有账号、密码与登录按钮，看起来像旧后台，但不加载真实站长/登录脚本、不调用 Firebase Auth、不签发令牌、不读写任何真实业务数据，提交只去公开蜜罐接口并永远显示失败。页面加载 beacon 记 `visit`，提交假登录记 `login_attempt`；后端 `maomao-admin-api`（构建 `sec-20261226-4`）只把 `{ts,type,source,path}` 写进仅 Admin SDK 可访问的 `honeypot_events`（来源含完整 IP + 浏览器/系统大类，路径固定 `/old-admin/`；按站长要求 IPv4 原样、IPv6 规范化，不再掩码/散列），**绝不保存账号、密码原文、完整请求体或令牌，日志也不含这些内容**；每 IP 限频、30 天自动清理、最多保留 200 条。站长在 `/owner/` →「其他工具」→「蜜罐看板」（直达 `/owner/honeypot.html`）可看累计命中、今日命中与最近记录（时间/类型/来源概览/路径），支持手动刷新、空状态与友好错误提示；非站长看不到入口、直达只显示「这里只有站长能看」且不请求数据，`GET /api/honeypot/stats` 永远由后端 `requireOwner` 独立拦截游客 401 / 普通用户 403。`honeypot_events` 无客户端规则、沿用默认拒绝；原有留言 `company_url` 表单蜜罐与真实站长登录/留言/公告/游戏均未改动。
- **联系方式 = 留言箱**：登录后发送，前端源码零邮箱；经 `maomao-admin-api` 写入 Firestore。2026-12-26 起蜜罐升级为端到端：弹窗里有一个伪装成普通“公司网址”的隐藏诱饵 `<input name="company_url">`（屏幕外、透明、不可点、`tabindex="-1"`、`aria-hidden="true"`、`autocomplete="off"` 并带常见密码管理器忽略标记），真人看不见/Tab 到不了/读屏不读；`contact.js` 无论诱饵是否被填都把 `company_url` 随 `{name,text,company_url}` 发给后台，不再只靠前端本地丢弃。后端仅站长/身份校验通过后：字段缺省或空串完全沿用原有格式校验、同 uid/IP 60 秒限流与写入；非空（含仅空白）判为机器人，只累计内存计数并返回完全相同的 `200 {"ok":true}`，**不写 Firestore、不进留言箱、不通知、不入队不重试**，日志只记 `[feedback-honeypot] hit count=N`（不含诱饵值/正文/昵称/IP/令牌）。前端对命中诱饵的提交不入本地队列、断网也不重试；旧客户端不传 `company_url` 与旧队列条目仍兼容。蜜罐只是降噪，**不是身份认证**，不放宽任何令牌校验、限频或 Firestore 规则（`firestore.rules` 未改动）。
- **AI Key**：只在你自己的浏览器里直连官方接口，**不写入仓库和 Firestore**。
- **站点门禁**：反爬 v6 会在自动化环境跳到独立验证页（`ab-blocked.html`）；被误拦可点「我是真人，放我进去」；本地 `?ab=preview` 可自测。设备适配门禁已关闭；`construction.html` 仅在 `SITE_MODE` 改为施工模式时启用。
- **隐私红线**：仓库不保存密钥、不写真实邮箱/令牌；测试数据不进排行榜与仓库；`maomao-site-assets` 只放公开静态 TTS 模型。

---

## 🌐 部署与版本约定

- 推送 `main` → GitHub Pages 自动构建；自定义域是 `maomaowang.top`（Cloudflare 前置）。改 CNAME / Pages / 域名设置会影响线上，本仓库默认不动它们。
- 改 CSS / JS 后按仓库惯例同步 bump 页面引用 `?v=`（例如 `site-system.css?v=N`、`site-pages.css?v=N`、`site-shell.js?v=N`、`main.js?v=N`、`login.js?v=N`、`site-icons.css/js?v=N`），并 bump `sw.js` 的 `CACHE_NAME`；否则 Service Worker/Cloudflare 可能继续发旧文件。改 `assets/icons/` 内已发布图片也需 bump 引用它的助手/CSS 版本并让 SW 换缓存。
- 博客相关：静态文章更新后运行 `scripts/build-blog.mjs`；不要把 `--drafts` 产物提交；动态博客文章不走静态构建。
- 站点结构/门禁：改 `site-config.js` 的 `SITE_MODE` 会全局生效；`gate.js` 是 `device-check.js + anti-bot.js` 的生成物，改源文件后按头部说明合并，不直接手改生成物。
- 规则与后台：改 `firestore.rules` 或 `maomao-admin-api` 前先在测试环境/控制台确认，发布后回读并做未登录/普通用户/站长三类验证；规则发布记录和备份说明写在 `docs/firestore-rules.md`。

---

## 🔄 最近更新

- **2026-12-27（游戏体验修复与原创美术）**　① **贪吃蛇**修复“一进去还没玩就自动撞墙死亡、结束后又自动重开再撞死”的根因：页面加载/新开一局先停在安全等待态（初始三节蛇居中朝右），首次**有效**方向输入（方向键或触屏方向按钮；初始按左是反向、不启动只轻抖提示）才启动唯一的 250ms 定时器；单定时器 + 令牌防旧回调、反复重开不叠加、切后台暂停且回前台不补步、真实撞墙/撞身仍由 `ArcadeRules.stepSnake` 判定；结束改为页内结算卡片（游戏结束/新纪录/填满棋盘 + 本局分数 + 历史最高 + 再来一局），不再原生 `alert`、不再自动重开；`snake_high_score` 与 `reportScore("snake", …)` 不变。视觉换成 17 张 Pillow 原创「星屑软陶」PNG（亮/暗棋盘、四向蛇头、直身、四向转弯、四向尾巴、莓果食物），DOM 格子按方向/邻居关系切精灵类，方向按钮改内联 SVG 箭头不再用 emoji。② **大鱼吃小鱼**修复鱼群互相重叠与贴脸瞬死：新鱼出生用边缘候选安全采样（距玩家至少 `玩家半径+新鱼半径+200px`、与现有鱼至少 `半径和+32px`、底线也 ≥ `半径和+4px`），开局 15 条与每次补充同口径；新鱼有入场引导与 150 帧保护（保护期内不追猎、大鱼不判玩家死只推开；保护结束立即恢复），600 帧（约 10 秒）内不主动把玩家当猎物、与玩家间隙 <120px 还会紧急避让；满 600 帧后追玩家也要进入 110px 且比玩家大 1.1 倍（完全不动 60 秒仍会被抓，不是永久无敌）；新增 2.5 步鱼鱼分离（按体型反比推开，最小缝隙 `8+0.12×半径和`，4 次迭代）+ 0.09 弧度避让转向 + 每条鱼 0.85~1.15 preyBias 打散围追；出界改为安全重入场不再对侧瞬移贴脸；公平规则（玩家>鱼×1.2 才吃、鱼>玩家×1.2 才被吃、相近体型只推挤、+1 分/面积吸收 30%/上限 50）、`fish_high_score`、`reportScore("fish", …)`、800×800 逻辑坐标与输入换算不变。视觉换成 10 张 Pillow 原创 PNG（玩家鱼、2 小鱼、2 中鱼、2 大鱼、亮/暗水下背景、气泡），`draw()` 用 `drawImage` 旋转缩放绘制并按主题选背景，图例由 Canvas 自绘不再用 emoji。③ **棋类**：五子棋（15×15）与围棋（19×19）棋盘线从格子边框改为“每格中心十字”的背景 tile（`calc(100% / 格数)`），棋子圆心、星位点（五子棋 5 星位、围棋 9 星位）与点击热区全部对齐到线的交叉点；围棋棋子改 92% 格距等比缩放、黑白同径；国际象棋为格子棋盘（棋子在格心是正确设计）核查后未改。版本：`sw.js` `CACHE_NAME="maomao-v129"`（注册 `/sw.js?v=129`）、`main.js v34`（`index.html` 同步），SW 预缓存新增两套共 27 张原创 PNG；新增脚本 `scripts/generate_snake_assets.py`、`scripts/generate_fish_assets.py` 与说明 [`docs/游戏原创美术说明.md`](./docs/游戏原创美术说明.md)。未改权限、Firestore 规则、后台、公告/留言、塔防与其它小游戏。
- **2026-12-27（第二阶段 · 原创图标上线）**　按站长批准的第二稿，把第一阶段仓库外预览的 **107 枚「星屑软陶徽章」**正式落入 `assets/icons/`，并把生成脚本纳入 `scripts/generate_icons.py`。新增 `site-icons.css` / `site-icons.js`：静态 HTML 的站点自有图标直接换 `<img>`；42 个动态页面用 `data-auto-icons` 跟随 JS 状态更新；`weather.js` / `tokens.js` / `login.js` / `main.js` / `site-shell.js` 等用安全转义助手输出原创图；游戏/留言/注册等含图标原生 `alert` 改用亮暗自适应、焦点可返回的页面内 `alertdialog`。覆盖首页、游戏大厅与各游戏状态/统计、15 张硬件入口与两套硬件子页内部（含旧公开路径 `camera-test/`）、账号登录第二层、完整动态天气、奖牌皇冠、管理员固定入口/状态等；用户公告/留言/昵称/剪贴板、棋类规则符号、塔防内部玩法美术、官方外链徽章及已有内联 SVG 均保留不动。版本：`site-icons.css/js v1`、`site-shell.js v24`、`main.js v33`、`weather.js v6`（懒加载器 v8）、`tokens.js v4`、`login.js v28`、`07-td-update-button.js v2`、`08-turnstile-gate.js v7`；主站 `SW maomao-v128`（注册 `?v=128`，预缓存助手、样式和全部 107 PNG），`tts-web/sw.js VERSION tts-web-v36`；`scripts/build-blog.mjs` 模板与版本表同步重建。未改后端、Firestore 规则、权限、公告/留言内容、游戏玩法或塔防生成物。维护细节见 [`docs/原创图标说明.md`](./docs/原创图标说明.md)。
- **2026-12-26（第六轮）**　在现有默认深色、导航精简与首页主次上补细节：① 音乐页五张专辑全部改为 dizzylab 官方外链徽章；官方专辑页嵌入代码里的无斜杠 `/embed.svg?id=…` 当天对五张都返回同一张《漫漫长夜》，改用同一官方域名带尾斜杠的 `/embed.svg/?id=…` 后分别返回各自 SVG（真实 Chrome 逐张核对标题：漫漫长夜、D.W.U、无处安放、Bon Bon Appétit!!、Mutown Grooove；徽章不显示作者，卡片作者另按官方页元数据核对）；只做外链加载，不复制官方 SVG/封面/音频，无 iframe/播放器；卡片改为明确列数 + `grid-auto-rows:1fr`，五张等宽等高、按钮沉底、失败保留 alt；底部改为一句游客说明并同步 `music/README.md`、`NOTICE.md`。② 首页副标题改「这几样」，小实验卡改名「硬件测试和 JS 小实验」；《共鸣之塔》开发者链接与检查更新收进默认折叠的「开发者入口」，默认只见试玩/下载 APK；昵称改「想上榜？先起个名」并说明不填也能玩；API Key 旁明确「只存在你自己的浏览器，不会上传给站长」；视频卡标「还在剪 · 暂未上线」，视频页改实话实说。③ 排行榜改「大家的成绩」，默认全部游戏总览（每个游戏前 3，仍可看单游戏前 20），紧凑标题/榜单间距；公开页只展示正数普通昵称成绩，不把站长早期试玩（毛毛 666/2 分）和 0 分记录当门面，未删除/修改任何云端数据。④ 天气继续 IP 定位优先，去掉缺城市时硬塞默认城市；常见英文城市名中文化、全部失败引导自己输入且不卡在等待文案；运行时间从第一个非零单位显示，不再出现「0 年」。版本：`site-pages.css v20`、`weather.js v5`、加载器 `04-lazy-load-weather-tokens.js v7`、`06-uptime-counter.js v3`、`main.js v32`（仅 SW 注册同步）、主站 `SW maomao-v127`；TTS `app.js v29`、`tts-worker.js v24`、`tts-web/sw.js VERSION tts-web-v35`；`scripts/build-blog.mjs` V 表同步 sitePages 20。真实浏览器验收：直连真实外网/公开只读成绩的巡检 56/56 通过（五张官方徽章真实加载、1440/390 亮暗及默认深色、首页/音乐/真实排行榜）；可控网络夹具回归 45/45 通过（天气成功/失败/缺城市回退、首页真实交互、徽章加载失败 alt 不破版、TTS 折叠与展开/状态翻译/模拟合成结果、排行榜多游戏/空榜/失败）；另核对 TTS 主按钮在亮暗两套均为品牌实底、次要下载按钮描边。业务权限、公告、留言蜜罐、站长后台、游戏玩法、Firestore 规则与后端均未改。
- **2026-12-26（第五轮）**　访客文案去模板腔与主次梳理：首页首屏保留原句「把脑子里的点子，做成真能用的东西。」与「也拍照、听歌、折腾硬件。」；主按钮改为「先看代表作」，次要入口改为「玩小游戏」「读博客」。精选作品从 6 张同权重卡收成 4 个代表（共鸣之塔、Baigong 工具袋、太阳系 3D、网页 TTS）+ 一张更轻的「还在折腾」小实验链接卡；删掉首页重复的 Baigong 大卡、单独的音乐大节、重复的太阳系/音乐角落卡和联系卡里的重复外链，把摄影、视频、dizzylab 收藏合成后面的「随便逛逛」三张个人角落卡（保留 #music/#works 锚点、music.html 与 dizzylab 外链）；常用工具只留天气与 API 余额两个小部件。顶部导航只留首页/博客/游戏/作品，排行榜、硬件测试、网页 TTS、太阳系、摄影、视频、音乐、JS 渲染演示、工具站和 GitHub 收进桌面「更多」下拉与手机抽屉；移动端仍能找到全部页面。博客、游戏大厅/小游戏、硬件测试、网页 TTS、电池测试、音乐收藏同步改为更具体的日常说法，并弱化博客筛选工具条。新增 `site-pages.css v19`（More 下拉与首页精选/工具/个人角落布局）、`site-shell.js v23`、`blog.css v5`、`blog/dynamic.js v5`、`main.js v31`、`SW maomao-v126`（注册 `sw.js?v=126`）、`tts-web/sw.js VERSION tts-web-v34`；所有链接、锚点、DOM hook、业务逻辑、登录/权限/公告/留言蜜罐/游戏玩法均保持不变，Firestore 规则未改。
- **2026-12-26（第四轮修订）**　按站长要求，假后台蜜罐事件来源改为**完整 IP**（IPv4 点分十进制原样、IPv6 小写规范化），不再做掩码或短散列；看板同步显示完整来源 IP，后端构建 `sec-20261226-4`、`main.js v30`、`SW maomao-v125`。旧版本已写入的掩码/散列记录无法还原完整 IP；从新版本开始的新记录完整显示。
- **2026-12-26（第四轮）**　新增隐藏假旧后台诱饵 `/old-admin/`（独立假登录页，无真实认证、无真实数据；不打开隐藏地址的正常访客不会误入，页面无“蜜罐/诱饵”可见文案）；后端新增公开 `POST /api/honeypot/visit`、`POST /api/honeypot/login` 与仅站长 `GET /api/honeypot/stats`（构建 `sec-20261226-4`），只保存 `{ts,type,source,path}` 到 `honeypot_events`（来源显示完整 IP，不再掩码/散列），账号密码绝不落库/入日志，自动清理超 30 天且最多 200 条；站长中心新增仅真实站长可见的「蜜罐看板」`/owner/honeypot.html`（累计/今日、最近记录、刷新、空状态、加载失败友好中文提示，1440/390 亮暗自适应）。版本：`main.js v30`、`SW maomao-v125`（注册 `sw.js?v=125`）；新增 `old-admin/style.css v1`、`old-admin/app.js v1`、`owner/honeypot.css v1`、`owner/honeypot.js v1`；留言 `contact.js v6` / `company_url` 蜜罐保留不变，Firestore 规则未改。
- **2026-12-26（第三轮）**　留言箱蜜罐升级为端到端：新增伪装成普通栏目的隐藏诱饵 `company_url`（不可见/不可 Tab/读屏忽略/防自动填充），`contact.js` 实时提交与队列补发都携带该字段，命中诱饵不入队不重试；后端 `maomao-admin-api`（构建 `sec-20261226-2`）对非空诱饵返回与正常成功完全相同的响应但零写入、零通知、日志仅计数，保留原有鉴权/校验/限频/旧客户端兼容。版本：`contact.js v6`、`main.js v28`、`SW maomao-v123`（注册 `sw.js?v=123`）；未改 Firestore 规则，未新增可选假后台诱饵入口。
- **2026-12-26**　改善第一印象：首页新访客直接看到完整内容（取消自动全屏登录门，右上角保留「登录」按需打开；留言未登录改为可取消的礼貌提示）；公告分普通/紧急：普通只出轻量公告条、可查看详情/暂停/关闭，紧急才克制弹窗（摘要 3 行 + 查看详情/知道了，×/Esc/点遮罩/知道了均可关），同 ID 只自动弹一次 + 7 天冷却、换 ID 不无脑重弹，公告条与弹窗记忆独立；站长中心公告编辑新增普通/紧急切换、分级预览与说明；全站文档与缓存版本同步。
- **2026-12-24**　博客发布时间精确到分钟（旧 date-only 兼容）、阅读时长单列、列表按时间新↔旧切换、站长列表/文章页快捷编辑/改时间/删除；《博客开张》从静态迁移到 Firestore 并保留旧 URL 重定向；公告栏暂停/关闭按钮改为公告条内 44px 单色 SVG 图标（flex 流内嵌、无独立方块/多余留白）；随机语录改为 20 条有出处名言（删除 Linus 1991 Linux 公告那条），核对表 `docs/quotes.md`；站长登录欢迎动画上线；站长中心 UX 重做（文章/公告/其他工具三标签）；博客与公告在线编辑、Firestore 规则发布；反爬 v6.0；公告长文本自动滚动；TTS 模型外置；`SITE_MODE=live` 正式上线并保留施工页/设备门禁代码。
- **2026-12-23**　站点瘦身与资源外置；共享设计系统（`site-system.css` / `site-pages.css` / `site-shell.js`）上线，亮暗 token 替换旧深色配色；首页与子页统一外壳。
- **2026-10-19**　新增 JS 渲染演示页（`render.html`）与首页 hero 图。
- **2026-10-18**　作品区补在线工具站入口（tools.maomaowang.top）。
- **2026-09-15**　《共鸣之塔》更新至 v9.19；**2026-09-14** 全站体检、文档版本对齐、修死链与清理旧源码；**2026-09-13** 塔防像素美术重做、源码拆分多文件。

---

## 📄 许可声明

- **原创代码、文档与站长自有素材**：采用 [MIT](./LICENSE)（Copyright 2026 maomao1OvO1），可自由使用、修改、分发，包括商业用途，但须保留版权与许可声明。
- **`music/` / Dizzylab**：当前仓库不托管音频、封面或官方 SVG 文件；音乐页只展示 dizzylab 官方链接和五张官方徽章（运行时外链加载），版权归 dizzylab/原作者，不适用 MIT。五张来源与官方地址见 [music/README.md](./music/README.md)，许可范围见 [NOTICE.md](./NOTICE.md)。
- **第三方资源**：`games/stockfish/` 为 GPLv3（对应源码见 [SOURCE.md](./games/stockfish/SOURCE.md)）；Web KaTrain / KataGo、TTS 运行时与 MeloTTS 模型、Solar System Scope 贴图、dizzylab 链接/徽章按各自上游条款；许可清单与第三方通知见 [NOTICE.md](./NOTICE.md) 与各子目录通知文件。当前树不含音频，也未使用任何未确认许可的封面。
- **未明确授权的内容**：默认保留所有权利；如你是权利人希望更正署名或下架，请通过本站首页「联系我」留言箱或本仓库 Issue 联系。

---

## 📜 开发约定

- 改动先在本地（或校验分支）自测：手机端 Chrome / 桌面端、明暗主题、登录、缓存版本号、控制台无报错。
- 改完 CSS/JS bump 版本号与 SW 缓存；改完博客静态源稿重新构建并确认草稿未混入。
- 所有改动验证通过后再一次性提交，确认远端 `main` 没有新提交后推送（不 force）；推送后等 Pages 构建并做线上核对。
- 不写入密钥、令牌、真实邮箱到仓库或前端；不删线上数据、不改无关仓库历史；涉及规则/域名/Pages 的变更单独确认并留回滚说明。

---

<img src="https://opengraph.githubassets.com/1/maomao1OvO1/maomao1OvO1.github.io" width="100%" alt="仓库卡片" />

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:2b1b4d,100:7c5cbf&height=120&section=footer" width="100%" alt="页脚" />
