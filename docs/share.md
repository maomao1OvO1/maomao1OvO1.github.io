# 全站分享（meta / 分享卡 / 统一分享面板）

> 2026-12-27 晚收尾轮更新：二维码已整体移除；TTS / 太阳系 / 塔防补了懒加载分享入口；分享卡从约 5.0MB 压到约 1.4MB。
> 2026-12-28 井字棋轮补充：新增游戏页 `games/tictactoe.html`，其分享卡 `assets/share/og-tictactoe.png?v=2` 由现有脚本的 tictactoe 预设生成（复用 `icon-game-gomoku` 图标，不重画图标）；分享卡总数 20→21。
> 2026-12-28 塔防迁移轮补充：塔防页面/分享卡已迁到独立仓库 `maomao-td`，其 `og-td.png` 按新地址重新生成并复制到新仓库；主站旧 TD 路径为跳转页。下文 2026-12-27 的验证记录为当时结果，其中塔防部分现由新仓库承接。
> 验证均为电脑侧 Playwright Firefox 无头（Linux 环境）+ 本地预览 + mock；真实手机、微信/QQ/微博等外部抓取没有验证（见 §5）。

## 1. 文件清单

| 文件 | 作用 |
|---|---|
| `share.js`（`?v=2`） | 统一分享面板：`window.MMShare = { open(opts), close(), init(root), isOpen() }`；代理 `[data-mm-share]` 点击；系统分享 / 复制链接 / 复制标题+链接；role=dialog、焦点陷阱、Esc/×/遮罩关闭、锁滚动+滚动条补偿、打开时拦游戏按键。**二维码编码器、按钮、样式与 `qrMatrix()` 已全部删除**。 |
| `share.css`（`?v=2`） | 面板样式（`.mm-share-*`），只走 `--mm-*` token + 亮色回退；z-index 10040（低于公告 10050、登录提示 10060）；≤520px 底部抽屉；`prefers-reduced-motion` 过渡压到 0.001ms。 |
| `share-lazy.js`（`?v=1`） | 没有 site-shell 的页面用的懒加载器：点击 `[data-mm-share]`（或对 `role=button` 触发元素按 Enter/空格）时才注入 `/share.css` 与 `/share.js`，然后打开面板；加载失败退化为复制当前链接。不点不加载 share 资源。 |
| `scripts/generate_share_cards.py` | Pillow 生成 1200×630 原创分享卡；21 个预设 key + `--article` 文章卡模式；`--only`/`--preview`/`--list`。2026-12-27 起每张先试 RGB PNG，再试 128 色量化版（MEDIANCUT + Floyd–Steinberg）取更小者。 |
| `assets/share/og-<key>.png`（21 张，`?v=2`） | 同一批文件名，已重新生成压缩；清单见 §3。 |
| `site-shell.js`（`?v=27`） | 有全站外壳的页面：顶栏图标 `#mmShareBtn`（≤620px 由 CSS 隐藏）与抽屉里“分享本页”按钮 `.mm-drawer-share`；首次点击才注入 `/share.css?v=3` 与 `/share.js?v=3`，失败退化为复制链接。 |
| 各页 `<head>` meta | §2 列出的页面已补 canonical / og / twitter。 |
| `scripts/build-blog.mjs` | 博客列表页/静态文章页模板生成 `og:site_name`、`og:image`（og-blog.png / og-blog-post.png）、`twitter:card=summary_large_image` 等；`V` 表统一管理 site-config、site-icons、分享卡 ?v= 等版本。 |

## 2. 页面 meta（绝对地址 `https://maomaowang.top/…`）

统一块位于各页 `</head>` 前：

```html
<link rel="canonical" href="https://maomaowang.top/games/snake.html">
<meta property="og:type" content="website">
<meta property="og:site_name" content="毛毛的网站">
<meta property="og:title" content="贪吃蛇小游戏">
<meta property="og:description" content="…">
<meta property="og:url" content="https://maomaowang.top/games/snake.html">
<meta property="og:image" content="https://maomaowang.top/assets/share/og-snake.png?v=2">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="贪吃蛇小游戏 分享图"><meta property="og:locale" content="zh_CN">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="…"><meta name="twitter:description" content="…">
<meta name="twitter:image" content="https://maomaowang.top/assets/share/og-snake.png?v=2">
```

| 页面 | key / 分享卡 | 分享入口 |
|---|---|---|
| `/` | home | site-shell 顶栏/抽屉 |
| `/blog/`（生成物） | blog | site-shell |
| `/blog/post.html`（动态文章页） | blog-post | site-shell；加载成功后 `dynamic.js` 把 title/description、og/twitter title/description、og:url、canonical 更新为当前文章（见 §4） |
| `/games.html`、`/games/ranking.html` | games / ranking | site-shell |
| `/hardware-lab/` | hardware | site-shell |
| `/tts-web/` | tts | 页面内“分享本页”按钮 + `share-lazy.js` |
| `/games/snake.html`、`/games/fish.html` 等各游戏页 | 同名 | site-shell |
| `https://maomaowang.top/maomao-td/source/game.html`（独立仓库 `maomao-td` 的 `source/game.html` 构建产物；主站旧路径已是跳转页） | td | 首页“🔗 分享本页”按钮 + `share-lazy.js`（新仓库源码 `source/src/index.html` 与 `source/src/build.js` 均登记；主站只映射旧路径） |
| `/solar-system/` | solar | 顶部“分享”按钮 + `share-lazy.js`（`div[role=button]`，支持 Enter/空格） |
| `/music.html`、`/photo.html` | music / photo | site-shell |
| 静态博客文章 `blog/<slug>/index.html`（当前已发布 0 篇） | 模板默认 og-blog-post.png | site-shell；需要单独出卡时用 `--article` |
| `/owner/`（及旧管理页） | — | 后台页面保持 `noindex`，不参与分享，未加 og |

说明：塔防 `source/game.html` 已随 2026-12-28 迁移改由独立仓库 `maomao-td` 的 `source/src/build.js` 生成；其 canonical/og:url 指向 `https://maomaowang.top/maomao-td/source/game.html`，og:image 使用新仓库自己的 `assets/share/og-td.png?v=3`；改 meta 要改新仓库 `source/src/index.html` 再重建。主站旧 `/games/td/source/game.html` 只是跳转页，不再有完整 meta。`blog/index.html`、静态文章页由 `scripts/build-blog.mjs` 生成，不手改。新仓库页面引用的主站共享样式（`https://maomaowang.top/site-system.css?v=29` 等）由构建脚本原样带入。

## 3. 分享卡（21 张，1200×630）

`assets/share/og-home.png`、`og-blog.png`、`og-blog-post.png`、`og-games.png`、`og-ranking.png`、`og-hardware.png`、`og-tts.png`、`og-snake.png`、`og-fish.png`、`og-2048.png`、`og-gomoku.png`、`og-tictactoe.png`、`og-go.png`、`og-chess.png`、`og-guess.png`、`og-typing.png`、`og-td.png`、`og-orbit.png`、`og-solar.png`、`og-music.png`、`og-photo.png`。

- 生成命令：`python3 scripts/generate_share_cards.py`（全部，写 `assets/share/`）或 `--only home,snake --preview <仓库外目录>`（仓库外预览）。
- 2026-12-27 晚重新生成：20 张从 4.9MB 压到 **1.4MB**（单张约 50–100KB，128 色 PNG + 抖动；分辨率/文字/版式不变，抽查目视清晰）。页面 meta 与 `sw.js` 的分享卡引用统一升到 `?v=2`；旧图备份在仓库外 `_backup/share-cards-20261227/`。
- 文章卡：`python3 scripts/generate_share_cards.py --article <slug> --title "…" --summary "…" [--cover 路径] [--preview 目录]` → `blog-<slug>.png`（不自动接进构建，动态 Firestore 文章无法构建时生成）。2026-12-27 用 `--article demo-article` + `--preview` 在手机 Python 上重测通过（79px/2 行标题、2 行摘要、80.7KB，无越界）。
- 旧分享卡更新后，记得递增页面 meta 里 `og:image` 的 `?v=`、`scripts/build-blog.mjs` 的 `V.shareCard` 与 `sw.js` 预缓存条目。

## 4. 分享入口与面板行为

- 入口：桌面顶栏“分享本页”图标；手机（≤620px）收进汉堡菜单的“分享本页”。**没有 site-shell 的页面**（`tts-web/`、`solar-system/`、塔防单文件——现位于新仓库 `maomao-td`）用页面内按钮 + 主站的 `/share-lazy.js?v=2`；`OFFLINE` 提示页等无入口。
- 面板读取页面 `og:title / og:description / og:image / canonical`；打开后焦点进面板、Tab 陷阱、Esc/×/点遮罩关闭并归还焦点；锁 `html/body` 滚动并补滚动条宽度；打开期间按键不传给游戏（贪吃蛇 ready 态按方向键不会启动）。
- 分享地址优先用 canonical/og:url（本地预览时复制出来的也是 `https://maomaowang.top/...`）。
- **动态文章 meta 同步**：`blog/post.html` 初始 meta 是固定文章页信息（爬虫抓不到 Firestore 动态正文，页面 `noindex`）；`dynamic.js` 读取成功后把 `<title>`、description、`og:title/description`、`twitter:title/description`、`og:url` 与 canonical 设为当前文章标题/摘要/地址（`https://maomaowang.top/blog/post.html?slug=…`），分享面板与复制链接随之给出具体文章。
- 复制：`navigator.clipboard.writeText` → `execCommand('copy')` → 面板内可全选 textarea 手工复制；系统分享：`navigator.share` 可用才显示，`AbortError` 静默，其它错误给中文提示。
- 分享卡预览缩略图使用 `og:image`；图片不可用时显示星屑占位（不报错）。

## 5. 已知限制 / 未验证

> **2026-12-31 复核**：二维码已移除；微信/QQ/微博/X 外部抓取与真实手机分享仍未验证；`blog/` 下现有页面均为 noindex 的迁移/历史页，当前已发布静态文章仍为 0 篇（在线文章走 Firestore，分享 meta 由动态文章逻辑更新）。真实外站卡片与真机分享需站长按 §5 验收。

1. **二维码功能已移除**：手写编码器与 segno（1.6.6）对照 34 个用例只有 5 个一致；按站长“修好或移除、不留半成品”的要求，本次删除了按钮、面板画布、CSS、编码器与 `MMShare.qrMatrix()`，不再声称支持二维码。相关说明已从发布口径中删除。
2. **外部抓取未验证**：微信/QQ/微博/X 的卡片渲染、真实手机分享面板、真实手机浏览器复制/系统分享都没有验证；只验证了本地 meta 输出、卡片文件、面板交互与复制逻辑（mock clipboard）。
3. **静态文章页当前 0 篇已发布**：模板已用临时文章在仓库副本中构建验证（title/canonical/og:image/site-shell 正常）；真实文章需发布后再走一遍分享预览。
4. 动态文章仍 `noindex,follow`；爬虫看到的 og/twitter 是静态壳信息（浏览器内已更新），不做服务端渲染。

## 6. 验证记录（2026-12-27 晚，Linux Playwright Firefox 162 无头 + 本地预览）

- `node --check share.js` / `site-shell.js` / `share-lazy.js`，`python3 -m py_compile scripts/generate_share_cards.py` 通过。
- `share-verify.cjs`：**30/30 通过**——桌面/手机入口+懒加载、role=dialog、预览、复制链接/标题+链接、锁滚动、Tab 陷阱、Esc/×/遮罩、焦点归还、系统分享成功/取消/失败、390 亮/320 暗抽屉无溢出、打开时方向键不启动游戏、减弱动效；**二维码按钮/面板/画布/API 均不存在**。
- `share-lazy-verify.cjs`：通过项包括 TTS（390 亮 + 320 暗）、太阳系（390 暗，含键盘 Enter）、塔防（390 暗）的入口可见、打开前未加载 share.js、点击后打开且标题/域名正确、无二维码按钮、Esc 关闭、无 pageerror；另有动态文章分享（mock Firestore：标题/摘要/og:url/canonical 更新、面板标题、复制链接带 `?slug=demo-post`）与 17 个关键页 meta 审计（canonical/og:title/og:description/og:image/twitter 齐全、og:image 返回 200）。脚本对 `/blog/hello-blog/` 迁移页也已补分享 meta。
- 状态：`sw.js` `CACHE_NAME=maomao-v135` 包含 20 张分享卡（`?v=2`）、`share.js/css?v=3`、`share-lazy.js?v=2`；`site-system.css?v=29`、`site-shell.js?v=28`、`main.js?v=40` 已全站 bump。
