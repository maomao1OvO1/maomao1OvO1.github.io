# 全站分享（meta / 分享卡 / 统一分享面板）

> 2026-12-27 收尾轮整理。手机上（Firefox 162 无头 + mock）验证过交互与版式；真实手机/微信/QQ 等外部抓取与真机扫码没有验证，见文末「验证边界」。

## 1. 文件清单

| 文件 | 作用 |
|---|---|
| `share.js`（`?v=1`） | 统一分享面板：`window.MMShare = { open(opts), close(), init(root), isOpen(), qrMatrix(text) }`；自动代理 `[data-mm-share]` 点击；系统分享 / 复制链接 / 复制标题+链接三层兜底；role=dialog、焦点陷阱、Esc/×/遮罩关闭、锁滚动+滚动条补偿、捕获阶段拦游戏按键；二维码编码器（见 §4）。 |
| `share.css`（`?v=1`） | 面板样式（`.mm-share-*`），只走 `--mm-*` token + 亮色回退；z-index 10040（低于公告弹窗 10050、登录提示 10060）；≤520px 底部抽屉；≤360px 紧凑；`prefers-reduced-motion` 过渡压到 0.001ms。 |
| `scripts/generate_share_cards.py` | Pillow 生成 1200×630 原创分享卡；20 个预设 key + `--article` 文章卡模式；`--only`/`--preview`/`--list`；字体候选加了 Android 自带 `/system/fonts/NotoSansCJK-Regular.ttc`（序号 2 = 简体 SC）。 |
| `assets/share/og-<key>.png`（20 张，`?v=1`） | 本次已写入仓库；清单见 §3。 |
| `site-shell.js`（`?v=25`） | 分享入口：顶栏图标 `#mmShareBtn`（≤620px 由 CSS 隐藏）与抽屉里“分享本页”按钮 `.mm-drawer-share`；第一次点击才注入 `/share.css?v=1` 与 `/share.js?v=1`，不增加首屏负担；加载失败退化为复制当前链接。 |
| 各页 `<head>` meta | §2 列出的页面已补 canonical / og / twitter。 |
| `scripts/build-blog.mjs` | 博客列表页/静态文章页模板补 `og:site_name`、`og:image`（og-blog.png / og-blog-post.png）、`twitter:card=summary_large_image` 等并已重建 `blog/index.html`、`blog/hello-blog/index.html`。 |

## 2. 页面 meta（绝对地址 `https://maomaowang.top/…`）

统一块位于各页 `</head>` 前：

```html
<link rel="canonical" href="https://maomaowang.top/games/snake.html">
<meta property="og:type" content="website">
<meta property="og:site_name" content="毛毛的网站">
<meta property="og:title" content="贪吃蛇小游戏">
<meta property="og:description" content="…">
<meta property="og:url" content="https://maomaowang.top/games/snake.html">
<meta property="og:image" content="https://maomaowang.top/assets/share/og-snake.png?v=1">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="贪吃蛇小游戏 分享图"><meta property="og:locale" content="zh_CN">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="…"><meta name="twitter:description" content="…">
<meta name="twitter:image" content="https://maomaowang.top/assets/share/og-snake.png?v=1">
```

| 页面 | key / 分享卡 | 说明 |
|---|---|---|
| `/` | home | 首页（头像 `fetchpriority="high"`） |
| `/blog/`（生成物） | blog | 模板在 `scripts/build-blog.mjs` |
| `/blog/post.html`（动态文章页） | blog-post | 保留 `noindex,follow`；固定 meta，见 §5 |
| `/games.html` | games | |
| `/games/ranking.html` | ranking | |
| `/hardware-lab/` | hardware | |
| `/tts-web/` | tts | 没有 site-shell，因此没有可见分享入口；meta 已补 |
| `/games/snake.html`、`/games/fish.html` | snake / fish | |
| `/games/2048.html`、`/games/gomoku.html`、`/games/go/`、`/games/chess.html`、`/games/guess.html`、`/games/typing.html`、`/games/orbit.html` | 同名 | |
| `games/td/source/src/index.html` → `game.html`（构建产物） | td | meta 加在源码并 `node build.js` 重建（产物只多了 meta 两行）；塔防自带独立界面，未加分享按钮 |
| `/solar-system/`、`/music.html`、`/photo.html` | solar / music / photo | 没有 site-shell 的页面没有可见分享入口（模块自带界面），meta 已补 |
| `/owner/`（及旧管理页） | — | 后台页面保持 `noindex`，不参与分享，未加 og |

说明：`/games/td/source/game.html` 由 `games/td/source/src/build.js` 生成，以后改 meta 要改 `src/index.html` 再重建；`blog/index.html`、静态文章页由 `scripts/build-blog.mjs` 生成，不手改。

## 3. 分享卡（20 张，1200×630）

`assets/share/og-home.png`、`og-blog.png`、`og-blog-post.png`、`og-games.png`、`og-ranking.png`、`og-hardware.png`、`og-tts.png`、`og-snake.png`、`og-fish.png`、`og-2048.png`、`og-gomoku.png`、`og-go.png`、`og-chess.png`、`og-guess.png`、`og-typing.png`、`og-td.png`、`og-orbit.png`、`og-solar.png`、`og-music.png`、`og-photo.png`。

- 生成命令：`python3 scripts/generate_share_cards.py`（全部，写 `assets/share/`）或 `--only home,snake --preview <仓库外目录>`（仓库外预览）。
- 本次在手机 Termux（Python 3.14 + Pillow 13）上用 Android 系统字体 Noto Sans CJK SC 生成，20 张共约 5.0 MB；与电脑端用微软雅黑的预览版字体/字节不同，版式由脚本里的文字越界自检通过。
- 文章卡：`python3 scripts/generate_share_cards.py --article <slug> --title "…" --summary "…" [--cover 路径]` → `assets/share/blog-<slug>.png`（本次未接进构建流程，需单独生成并在文章 meta 里引用；动态 Firestore 文章无法在构建时生成）。
- 旧分享卡文件更新后，记得递增页面 meta 里 `og:image` 的 `?v=` 与 `sw.js` 预缓存条目。

## 4. 分享入口与面板行为

- 入口：桌面顶栏“分享本页”图标；手机（≤620px）收进汉堡菜单的“分享本页”。**没有 site-shell 的页面**（`tts-web/`、`solar-system/`、塔防、OFFLINE 提示页等）没有统一入口；如需入口可按 share.css 注释加 `<button data-mm-share class="mm-share-trigger">` 并加载 share.js/css。
- 面板默认读取页面 `og:title / og:description / og:image / canonical`；~340ms 内出现，打开后焦点进面板、Tab 陷阱、Esc/×/点遮罩关闭并归还焦点；锁 `html/body` 滚动并补滚动条宽度；打开期间按键不传给游戏（贪吃蛇 ready 态按方向键不会启动）。
- 分享地址优先用 canonical/og:url（本地预览时复制出来的也是 `https://maomaowang.top/...`，线上即当前页规范地址）。
- 复制：`navigator.clipboard.writeText` → `execCommand('copy')` → 面板内可全选 textarea 手工复制；系统分享：`navigator.share` 可用才显示，`AbortError` 静默，其它错误给中文提示。
- 分享卡预览缩略图使用 `og:image`；图片不可用时显示星屑占位（不报错）。

## 5. 已知限制

1. **二维码按钮暂未暴露**：`share.js` 手写二维码矩阵与参考实现 segno（1.6.6，字节模式、纠错 L、版本 1–10）逐位对照 **34 个用例只有 5 个一致**（对照脚本与结果在仓库外 `_tmp/redo-20261227/scripts/qr-verify.cjs`）。按“验证前不暴露”的口径，二维码按钮加了 `hidden`（`data-mm-share-qr`），功能代码与 `MMShare.qrMatrix()` 保留，修好编码器并重新对照通过后再去掉 `hidden`。**目前不要在发布说明里声称支持二维码。**
2. **动态博客文章（Firestore）**：`blog/post.html` 是固定页面，题目/摘要由 `dynamic.js` 在浏览器里写入 `<title>`/description，但 og/twitter 等 meta 仍是静态的“博客文章 · 毛毛的网站 / og-blog-post.png”；社交平台抓取与搜索引擎只看到静态值（页面本身 `noindex,follow`）。静态文章页（`blog/<slug>/index.html`，当前仓库 0 篇已发布）由模板生成固定的 og:title/description 与 og-blog-post.png，不按文章单独出图（可用 `--article` 手动做）。
3. 分享入口只在有 `site-shell.js` 的页面出现；`tts-web/`、`solar-system/`、塔防没有可见按钮（meta 已补）。
4. 外部抓取（微信/QQ/微博/X 的卡片渲染）没有在真机验证；只验证了 meta 输出、卡片文件存在、面板交互。

## 6. 验证记录（2026-12-27 手机端）

- `node --check share.js` / `node --check site-shell.js` / `python3 -m py_compile scripts/generate_share_cards.py` 通过。
- Playwright Firefox 162（Linux 环境，本地 3100 预览，mock 了 clipboard 与 navigator.share）`share-verify.cjs`：**28/28 通过**——桌面顶栏入口+懒加载、role=dialog/aria-modal、预览标题/host、复制链接（canonical）、复制标题+链接、二维码按钮已隐藏、锁滚动+滚动条补偿、Tab 焦点陷阱、Esc/×/遮罩关闭与焦点归还、系统分享成功/取消/失败、390 亮色与 320 暗色底部抽屉不溢出、面板打开时游戏方向键无效、减弱动效（过渡 0.001ms）。
- 修复记录：验证发现 390 宽时“复制标题+链接”按钮文字被站点公共按钮的 `white-space:nowrap` 继承而截断，已在 `share.css` 给动作按钮与标签显式 `white-space: normal`（验证脚本因此补了布局检查）；`share.js` 面板动作按钮默认隐藏二维码，原因见 §5.1。
- 卡片：20 张全部生成到 `assets/share/`，`--list` 正常；`--article` 模式未在本次手机端重新跑（脚本逻辑未改，需真实文章数据时可再测）。
- 页面 meta：脚本校验 17 个页面 canonical/og/twitter 齐全（见 `_tmp/redo-20261227/logs`），博客模板重建后 `blog/index.html` 含 `og:image`；塔防产物由源码重建只新增 meta 两行。
- 缓存：`sw.js` `CACHE_NAME=maomao-v130` 包含 20 张分享卡、`share.js/css?v=1`；`site-shell.js?v=25`、`site-system.css?v=24` 已全站 bump。（注：之后排行榜种子轮已升到 `maomao-v131`、`main.js?v=36`；分享相关版本未变。）
