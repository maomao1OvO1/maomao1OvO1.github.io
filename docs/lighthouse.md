# Lighthouse 体检记录（2026-12-27 收尾轮）

> 本文件只写**真实跑出来的分数**；没测的、测不了的都写明。原始 JSON 在手机仓库外
> `/storage/emulated/0/dsh/tmp/redo-20261227/logs/lh-*.json`（未提交进仓库，可随时按下方命令重跑复现）。

## 1. 测量环境与口径

- **工具**：Lighthouse 13.9.1（Node CLI）、Chrome headless shell 161（`chromium_headless_shell-1260`，本机唯一能连 127.0.0.1 的 Chromium，必须加 `--single-process --no-zygote`，否则 `ERR_ABORTED`）。
- **被测版本**：
  - 改前 = `bdc0427a2f393d205ff85b8276d99778f2b77452`（`git archive bdc0427` 快照，`tokens-server.js` 跑在 3101 端口）。
  - 改后 = 当前工作树（含本轮 fish/snake/成绩/后台/TTS/性能/分享改动，`tokens-server.js` 跑在 3100 端口）。
- **档位**：移动端用 Lighthouse 默认 mobile 模拟（Slow 4G + 4× CPU，simulate 限速，屏幕按 Lighthouse 默认手机尺寸）；桌面端用 `--preset=desktop`。
- **页面与 URL**：`home=/`、`blog=/blog/`、`games=/games.html`、`snake=/games/snake.html`、`fish=/games/fish.html`、`tts=/tts-web/`、`owner=/owner/`（**未登录状态**，只到登录卡；SEO 63 是因为后台页故意 `noindex`）。
- **限制**：
  - 每页每档**只跑一次**（机器慢、Chrome 启动偶发失败，失败会重试最多 3 次，重试记录见 summary JSON 的 `attempt`）；单个分数有 ±几分的波动，趋势比个位数更可信。
  - 本机环境**外网不可达**：`gstatic`（Firebase SDK）、Firestore、`ipwho.is` 等外链请求失败，所以分数只反映**同源资源 + 本地脚本**；线上真实访客能连 Google 时会多出 SDK 下载/执行成本，尤其首页（登录/Firebase）与后台（Firebase Auth/Firestore）。
  - `/tts-web/` 首访在本机读到 `models/model.part1`（94MB），所以总传输量显示约 104MB，这是“首次下载模型”的真实路径；模型下载完成后 FCP/LCP 不受影响。
  - Chrome 是 headless shell（非真机手机），没有真机 GPU/网络差异；手机浏览器交互验收用 Playwright Firefox 162 做（见各文档）。
- **复现命令**（手机 Linux 环境）：
  ```bash
  CHROME_PATH=<chromium_headless_shell>/chrome-headless-shell \
  node <lighthouse>/cli/index.js http://127.0.0.1:3100/ \
    --only-categories=performance,accessibility,best-practices,seo \
    --chrome-flags="--headless=new --no-sandbox --single-process --no-zygote --disable-gpu --disable-dev-shm-usage --no-proxy-server" \
    --form-factor=mobile   # 桌面加 --preset=desktop
  ```

## 2. 移动端（mobile，main）

| 页面 | 改前 Perf | 改后 Perf | 改前 A11y/BP/SEO | 改后 A11y/BP/SEO | 改前 FCP/LCP/CLS | 改后 FCP/LCP/CLS |
|---|---:|---:|---|---|---|---|
| `/` | 65 | **86** | 100 / 100 / 100 | 100 / 100 / 100 | 3.2s / 3.2s / 0.596 | 2.9s / 2.9s / **0.118** |
| `/blog/` | 65 | 67 | 100 / 100 / 100 | 100 / 100 / 100 | 2.3s / 6.5s / 0.2 | 2.0s / 5.9s / 0.2 |
| `/games.html` | 91 | 92 | 100 / 100 / 100 | 100 / 100 / 100 | 2.1s / 2.1s / 0.151 | 2.0s / 2.0s / 0.142 |
| `/games/snake.html` | 83 | 79 | 96 / 100 / 100 | 96 / 100 / 100 | 2.4s / 3.3s / 0.157 | 2.9s / 3.7s / 0.142 |
| `/games/fish.html` | 85 | 87 | 96 / 100 / 100 | 96 / 100 / 100 | 2.6s / 2.6s / 0.177 | 2.9s / 2.9s / 0.114 |
| `/tts-web/` | 93 | **95** | 98 / 96 / 100 | 98 / **100** / 100 | 2.6s / 2.6s / 0.014 | 2.4s / 2.4s / 0.009 |
| `/owner/`（未登录） | 57 | **74** | 100 / 100 / 63 | 100 / 100 / 63 | 2.7s / 5.6s / 0.366 | 2.9s / 5.5s / **0.051** |

## 3. 桌面端（desktop，辅助）

| 页面 | 改前 Perf | 改后 Perf | 改前/改后 A11y | 改前/改后 SEO | 改前 CLS | 改后 CLS |
|---|---:|---:|---|---|---:|---:|
| `/` | 89 | **97** | 100/100 | 100/100 | 0.21 | **0.097** |
| `/blog/` | 85 | 84 | 100/100 | 100/100 | 0.127 | 0.127 |
| `/games.html` | 98 | 98 | 100/100 | 100/100 | 0.092 | 0.092 |
| `/games/snake.html` | 97 | 97 | 96/96 | 100/100 | 0.093 | 0.092 |
| `/games/fish.html` | 91 | **99** | 96/96 | 100/100 | 0.175 | **0.054** |
| `/tts-web/` | 99 | **100** | 98/98 | 100/100 | 0.062 | **0.002** |
| `/owner/` | 88 | 87 | 100/100 | 63/63 | 0.211 | 0.211 |

（桌面端 Best Practices 都是 100；TTS 桌面 BP 96→100。）

## 4. 改动带来的变化（如实）

- **首页**：移动性能 65→86，最大功臣是 CLS 0.596→0.118、FCP 3.2→2.9s；桌面 89→97、CLS 0.21→0.097。来自：站点图标补宽高 + `loading=lazy/decoding=async`（首页 33 处图标属性）、`site-icons.js` defer、`owner-welcome.css` 改非阻塞、头像 `fetchpriority=high`、整页进/离场去位移。
- **站长后台 `/owner/`**：移动 57→74、CLS 0.366→0.051；来自新的总览骨架与样式/图标尺寸稳定（未登录态只渲染登录卡）。SEO 63 保持：后台页故意 `noindex,nofollow`，不是缺陷。
- **TTS `/tts-web/`**：移动 93→95（BP 96→100：补齐 og/twitter/canonical 后最佳实践分上升），桌面 99→100、CLS 0.062→0.002；本轮未改 TTS 页面性能结构，分数变化主要来自共享 CSS/图标尺寸与 meta。
- **大鱼吃小鱼**：移动 85→87、CLS 0.177→0.114；桌面 91→99、CLS 0.175→0.054（图标延迟加载与尺寸、共享样式去抖）。
- **贪吃蛇**：**移动 83→79（退步，需如实说明）**：FCP 2.4→2.9s、LCP 3.3→3.7s；桌面 97→97。退步主要来自本轮贪吃蛇页面本身变重（rAF 平滑层 + 粒子/音效 + 额外的 DOM/样式/脚本），FCP 受同源 CSS/JS 体积与解析影响；也含单次测量波动。下一步若要提分：把 `bg.css`/`responsive.css`/`site-system.css` 里未用规则裁剪、给贪吃蛇单独拆小样式，并把首屏必要 JS 内联/延后。
- **博客**：移动 65→67（FCP 2.3→2.0s），LCP 仍 5.9~6.5s（LCP 元素是动态列表/空态文字，等待 Firestore/JS 合并渲染），CLS 0.2 未变；待后续把动态文章列表改为骨架占位 + 延迟非关键脚本。
- **游戏大厅**：移动 91→92、CLS 0.151→0.142；桌面 98。

## 5. 主要扣分项（改后移动端，来自 Lighthouse 报告）

| 页面 | 主要内容 |
|---|---|
| 全部页面 | `unused-css-rules` / `unminified-css`：共享 CSS（`site-system.css` 82KB 未压缩）教程级注释多、全站共用，移动端只用到一部分；`unminified-javascript`（教程注释保留，未 minify）；`cache-insight`（Lighthouse 冷缓存口径，非缺陷）；`label-content-name-mismatch`（部分图标按钮的 aria-label 与可见文字不完全一致，A11y 仍 100）。 |
| home | FCP/LCP 2.9s（首屏关键 CSS/JS 仍阻塞；`main.js` 与 6 个 CSS 串行）；`layout-shifts` 3 次（CLS 0.118：主内容仍有一次约 0.05~0.1 的位移，来源是 `site-shell` 注入顶栏/公告与首屏模块样式）；`image-delivery-insight`（部分图标仍可合并/改用 sprite 或内联 SVG）；`mainthread-work-breakdown` 24.3s（模拟慢 CPU 下大量小图标与模块脚本）。 |
| blog | LCP 5.9s（等待动态内容）、`interactive` 5.9s、CLS 0.2：动态文章区没有骨架高度预留；`mainthread-work-breakdown` 16.7s。 |
| snake / fish | `heading-order`、`landmark-one-main`、`label-content-name-mismatch`（A11y 96 的原因，游戏页的 h1/h2 层级与 `<main>` 语义/按钮名称历史问题，本轮未修）；FCP 2.9s（游戏页 CSS+JS 体积）；`image-delivery-insight`（图标可优化）。 |
| tts | `landmark-one-main`（A11y 98，页面主体不是 `<main>`）；`total-byte-weight` 104MB 是首次下载模型的真实数据；`render-blocking-insight` 约 1.66s（`app.js`/`site-config.js` 等同步脚本）；FCP 2.4s。 |
| owner | LCP 5.5s（未登录态也要等 Firebase SDK/配置与登录卡脚本）；`is-crawlable` 与 SEO 63（故意 noindex）；`render-blocking-insight` 1.96s。 |

## 6. 没做到的事 / 后续建议

1. **没有把移动端全部页面做到 90+**：首页 86、博客 67、贪吃蛇 79、大鱼 87、后台 74。真实原因见 §4–§5，主要是共享 CSS/JS 体积（教程级注释保留，未混淆压缩）、首屏阻塞资源与动态内容等待；没有用隐藏内容/砍功能的方式换分。
2. 未做“改前/改后各 3 次取中位数”，单次运行有波动；未测真机 Chrome/4G 真实网络。
3. `site-system.css` 等共享样式的裁剪/拆分、首页 Firebase SDK 延后加载（要同时改 `login.js` 初始化时机）留待下一轮，风险较高未在本轮动。
4. A11y 96/98 的项（游戏页 heading/landmark、TTS `<main>`）只需小改 HTML 结构，下一轮可修到 100。
5. `/owner/` 的 SEO 63 是预期（noindex）；`/blog/` 动态内容 LCP 需要骨架屏，属于下一步优化。
