# Lighthouse 体检记录（2026-12-27 晚收尾轮）

> **2027-01-01 状态**：§2/§3 的 2026-12-27 旧记录原样保留；**2027-01-01 凌晨**已在 Windows 10 的桌面 Chrome 159（Lighthouse 13.9.1，`--preset=desktop`，本地 `tokens-server.js` 3110）对当前版本 7 页完成一次桌面复测，结果见 **§8**。共享 CSS 裁剪/拆分、JS/CSS 压缩、真实 4G/真机、Safari/微信/QQ 与移动端 Lighthouse 复测仍未做；桌面模拟分不能当真实 4G/真机验收。当前 SW/资源版本以 `sw.js`（`maomao-v166`、CORE 30）与各页 `?v=` 为准。

> 本文件只写**真实跑出来的分数**；没测的、测不了的都写明。原始 JSON 在手机仓库外
> `/storage/emulated/0/dsh/tmp/redo-20261227/logs/lh-final-*.json`（未提交进仓库，可按 §1 命令重跑）。
> 2026-12-27 晚这轮重点改了三处：**首页 Firebase SDK 与 5 个辅助脚本改 defer**、**博客列表骨架屏**（消除空状态闪现）、
> **动态文章 meta/分享 + 全站版本号 bump**。下面是与上一轮（`0812c45` 之后记录，见 §2 的“上一轮”列）的对照。

## 1. 测量环境与口径

- **工具**：Lighthouse 13.9.1（Node CLI）、Chrome headless shell 161（`chromium_headless_shell-1260`，本机 Chromium 需加 `--single-process --no-zygote` 才能连 127.0.0.1，否则 `ERR_ABORTED`）。
- **被测版本**：本轮最终工作树（2026-12-27 晚提交前，本地 3196 端口 `tokens-server.js` 预览；提交后 SHA 见 README 更新记录）。改前基线仍为 `bdc0427`，中间轮为 `0812c45`。
- **档位**：移动端 Lighthouse 默认 mobile 模拟（Slow 4G + 4× CPU，simulate）；桌面端 `--preset=desktop`。
- **页面**：`home=/`、`blog=/blog/`、`games=/games.html`、`snake=/games/snake.html`、`fish=/games/fish.html`、`tts=/tts-web/`、`owner=/owner/`（未登录）。
- **重要口径变化（务必看）**：
  - 上一轮记录写“外网不可达”；**这一轮 Linux 环境外网可达**（npm registry 可访问），Chrome 发出的 gstatic/Firebase/Firestore 等外链会真实成功或超时。因此首页/后台等依赖外链的页面**与上一轮不是完全同口径**，分数只能看趋势与波动，不能把个位数变化都归因于代码。
  - 为核对波动，额外做了一轮“Chrome 解析器屏蔽外网”的对照（`lh-run-noext.cjs`，只跑移动端）：home 88、games 89、snake 75、fish 83、tts 95、owner 70（BP 均为 96，因外链被阻断产生控制台问题；blog 三次启动失败未取到）。同一页面两轮相差数分（如 snake 75 vs 79），说明**单次测量噪声有 ±4~8 分**。
  - 每页每档仍**只跑一次**（失败最多重试 3 次，见 summary JSON 的 attempt/retries）；`/owner/` 移动端 56 分连跑两次一致（LCP 6.8s、CLS 0.314；位移来自页脚与主内容），屏蔽外网的对照为 70 分（上一轮 74），**不确定是否本轮代码引起**（本轮 owner 只改了共享样式/脚本版本号，无 owner 逻辑改动），列入周五电脑清单用桌面真实网络复测。
  - `/tts-web/` 首访仍会读到约 94MB 模型分卷（首次下载的真实路径），但不影响 FCP/LCP；无头 Chrome 非真机，没有真实手机 GPU/网络差异。
- **复现命令**（手机 Linux 环境）：
  ```bash
  CHROME_PATH=<chromium_headless_shell>/chrome-headless-shell \
  node <lighthouse>/cli/index.js http://127.0.0.1:3196/ \
    --only-categories=performance,accessibility,best-practices,seo \
    --chrome-flags="--headless=new --no-sandbox --single-process --no-zygote --disable-gpu --disable-dev-shm-usage --no-proxy-server" \
    --form-factor=mobile   # 桌面加 --preset=desktop
  ```

## 2. 移动端（mobile）

| 页面 | 上一轮 Perf | 本轮 Perf | 本轮 A11y/BP/SEO | 本轮 FCP/LCP/CLS | 本轮 TBT |
|---|---:|---:|---|---|---:|
| `/` | 86 | **88** | 100 / 100 / 100 | 3.0s / 3.0s / 0.072 | 0 ms |
| `/blog/` | 67 | **76** | 100 / 100 / 100 | 2.1s / 4.5s / 0.142 | 0 ms |
| `/games.html` | 92 | 92 | 100 / 100 / 100 | 2.0s / 2.0s / 0.142 | 0 ms |
| `/games/snake.html` | 79 | 79 | 96 / 100 / 100 | 2.9s / 3.7s / 0.142 | 0 ms |
| `/games/fish.html` | 87 | 87 | 96 / 100 / 100 | 2.9s / 2.9s / 0.114 | 0 ms |
| `/tts-web/` | 95 | 94 | 98 / 100 / 100 | 2.5s / 2.5s / 0.002 | 0 ms |
| `/owner/`（未登录） | 74 | **56**（存疑，见 §1） | 100 / 100 / 63 | 2.9s / 6.8s / 0.314 | 0 ms |

（上一轮各页 A11y/BP/SEO 与 FCP/LCP/CLS：home 100/100/100、3.2/3.2/0.596，perf 65→86 属再上一轮；blog 100/100/100、2.3/6.5/0.2；games 100/100/100、2.1/2.1/0.151；snake 96/100/100、2.4/3.3/0.157；fish 96/100/100、2.6/2.6/0.177；tts 98/100/100、2.6/2.6/0.014；owner 100/100/63、2.7/5.6/0.366。）

## 3. 桌面端（desktop）

| 页面 | 上一轮 Perf | 本轮 Perf | 本轮 A11y/BP/SEO | 本轮 FCP/LCP/CLS |
|---|---:|---:|---|---|
| `/` | 97 | 94 | 100 / 100 / 100 | 0.7s / 0.7s / 0.144 |
| `/blog/` | 84 | **86** | 100 / 100 / 100 | 0.5s / 2.3s / 0.092 |
| `/games.html` | 98 | 98 | 100 / 100 / 100 | 0.4s / 0.4s / 0.092 |
| `/games/snake.html` | 97 | 97 | 96 / 100 / 100 | 0.6s / 0.7s / 0.092 |
| `/games/fish.html` | 99 | 99 | 96 / 100 / 100 | 0.6s / 0.6s / 0.071 |
| `/tts-web/` | 100 | 100 | 98 / 100 / 100 | 0.5s / 0.5s / 0.007 |
| `/owner/` | 88 | 88 | 100 / 100 / 63 | 0.6s / 1.1s / 0.211 |

## 4. 本轮改了什么、测到了什么（如实）

- **首页**：`index.html` 里 Firebase 两个 compat SDK 与 5 个首页辅助脚本（访问计数、时钟、运行时长、懒加载天气/余额、塔防更新按钮）从同步改成 `defer`，保持原有执行顺序（官网脚本仍先于 `login.js`）。移动端 Perf 86→88、CLS 0.118→0.072、FCP 3.0s；桌面 94（CLS 0.144，较上一轮 0.097 变差，属单次波动或外链时序，未能确证）。
- **博客列表**：`build-blog.mjs` 在无静态文章时输出 3 张骨架占位卡片（`#blogSkeleton`，blog.css 新增样式），`#blogEmpty` 默认隐藏；`dynamic.js` 拉取成功/失败都移除骨架并调用 `MM_BlogRefresh`，`blog.js` 在骨架存在时不显示空状态。移动端 Perf 67→76、LCP 5.9→4.5s、CLS 0.2→0.142；桌面 84→86、LCP 2.3s。骨架屏有 375/320 亮暗无溢出与加载/空/失败三态浏览器验证（7/7）。
- **贪吃蛇**：仍是移动 79（与本轮前持平），FCP 2.9s/LCP 3.7s 的主要体积来源（游戏内联脚本、`bg.css`/`site-system.css` 等）本轮**未改**；没有拿隐藏功能换分。
- **TTS**：新增加速/剩余时间、取消下载、清理模型缓存 UI（app.js v31），移动端 95→94、桌面 100、CLS 0.002/0.007；完全属于噪声与单次波动，未声称性能提升。
- **首页/后台外链时序**：本轮环境外网可达是 owner 移动端从 74 掉到 56 的最大嫌疑（LCP 6.8s、CLS 0.314 集中在页脚与主内容；屏蔽外网对照是 70 分/CLS 0.096，LCP 5.9s）。需要在周五电脑/真实网络复测后再判断。
- **无障碍**：本轮未改 HTML 语义；snake/fish 仍是 96（缺少 `<main>`、标题层级、`.mm-brand` 的 aria-label 与可见文字不完全一致），TTS 仍是 98（无 `<main>`）。A11y 100 的页面（home/blog/games/owner）同样受外链/单次波动影响。

## 5. 仍未做的性能项与原因

1. **共享 CSS 裁剪/拆分**：`site-system.css`、`bg.css`、`responsive.css` 生命周期长、全站共用；本轮要改的功能多，裁剪需要逐页核对选择器与亮暗回归，风险高、收益不确定（Lighthouse `unused-css-rules` 在模拟页面上只能粗略估计），本轮**未做**，如实保留为待办。
2. **JS/CSS 压缩混淆**：仓库约定要保留教程级中文注释（利于新人读代码），没有引入构建压缩；`unminified-*` 扣分保留。
3. **贪吃蛇移动端 79**：没有拆小样式/首屏脚本，避免影响已稳定的游戏逻辑；留待后续单独做并回归。
4. **后台 `/owner/` 移动端**：外链时序敏感（Firebase SDK/公告）；登录后界面未在 Lighthouse 测（需真实站长登录 → 手机/电脑清单）。
5. **真机/真实 4G/桌面 Chrome**：本机只有 headless shell + Firefox 无头，全部未测 → **周五电脑清单**（或手机 4G 真机复测）。
6. 没有改 `firebase` 登录初始化时机（只在首页把 SDK 改 defer，登录脚本本来就 defer 且在 SDK 之后）——线上登录需真实账号验证（手机清单）。

## 6. 复跑/回看

- 结果文件：`logs/lh-final-m-summary.{json,md}`（移动，外网可达，本轮主表）、`logs/lh-final-d-summary.{json,md}`（桌面）、`logs/lh-final2-m-summary.{json,md}`（移动，外网屏蔽对照）。
- 任何后续性能改动请用同一命令、同一档位，并在本文件追加新表；不要把模拟分当真实用户体感，也不要删掉“未验证/未做”的说明。

## 7. 2026-12-27 二轮收尾 · 移动端复测（真实单次，Linux headless Chrome）

> 环境与 §1 相同（localhost 3185，`tokens-server.js`；外网可达）。本轮只补跑了移动端 7 页；桌面端、真实 4G、真机未再跑（周五清单）。每页单次，失败启动最多重试 3 次；单次波动可见下方对比。

| 页面 | Perf | A11y | BP | SEO | FCP | LCP | CLS | 与上一轮 Perf 对比 |
|---|---:|---:|---:|---:|---|---|---|---|
| `/` | 89 | **100** | 100 | 100 | 2.9s | 2.9s | 0.072 | 88→89 |
| `/blog/` | 72 | **100** | 100 | 100 | 2.1s | 5.6s | 0.142 | 76→72（单次波动；骨架/静态空态未变） |
| `/games.html` | 92 | 100 | 100 | 100 | 2.0s | 2.0s | 0.142 | 92→92 |
| `/games/snake.html` | 82 | **100** | 100 | 100 | 2.6s | 3.4s | 0.142 | 79→82（本轮首测 90，单次波动大；`preload` 棋盘图 + `report.js defer` + a11y 结构后稳定提升；游戏逻辑 83/83 回归通过） |
| `/games/fish.html` | 89 | **100** | 100 | 100 | 2.5s | 2.5s | 0.131 | 87→89 |
| `/tts-web/` | 94 | **100** | 100 | 100 | 2.5s | 2.5s | 0.012 | 94→94 |
| `/owner/`（未登录） | 56 | **100** | 100 | 63 | 2.9s | 6.8s | 0.314 | 56→56（同上一轮，外网时序存疑，仍待周五电脑复测） |

- **无障碍从 96/98 提到全站 100**：snake/fish 补 `<main id="gameMain">` 与视觉隐藏 `h2.game-sr-only`（修复 heading-order/landmark-one-main）；`report.js` 改 `defer`（游戏主脚本执行期间不阻塞）；TTS 用 `<main>` 包住主内容；`site-shell.js` 品牌链接 `aria-label` 改为包含可见文字（修复 label-content-name-mismatch）。7 页 A11y 全部 100。
- 上述是单次测量，snake 同一改动下两次分别为 90 与 82，blog 为 76 与 72，说明噪声仍大；没有把单次提升当成结论。桌面端分数沿用 §3（未复测），周五电脑请用真实网络重跑。
- 其余未改项（共享 CSS 仅删确认无引用的死规则，收益有限；未做 JS 压缩；owner 56 分存疑）保持 §5/§6 的说明。

## 8. 2027-01-01 凌晨 · Windows 桌面 Chrome 复测（真实单次，Lighthouse 13.9.1）

> 测于 2027-01-01 03:34–03:39（Asia/Shanghai，UTC 2026-12-31T19:34–19:39Z）；被测工作树提交 `15c86ab`（站点运行时与 `0e975fa` 相同，仅测试与 README 改动；`sw.js` 仍 `maomao-v166`）。
> 环境：Windows 10 Pro 19045、Node 24.22.3、桌面 Chrome 159.0.8154.113（Lighthouse 启动参数 `--headless=new --disable-gpu --no-proxy-server --disable-extensions --no-first-run --no-default-browser-check`，UA 为 `HeadlessChrome/159.0.0.0`）、Lighthouse 13.9.1 Node CLI、`--preset=desktop`（formFactor=desktop、视口 1350×940、mobile=false、throttlingMethod=simulate）、本地预览 `http://127.0.0.1:3110`（`tokens-server.js`）。未手动屏蔽外网；外链（Firebase 等）按当时网络实际访问。
> 7 页均首次运行成功（无重试、无失败）；每页单次，按 home→blog→games→snake→fish→tts→owner 顺序串行。原始 JSON（7 份）与每页 `final-screenshot` 已保存到电脑桌面 `C:\Users\maomao\Desktop\lighthouse-20261231\`（另有 `summary-all.json`、`environment.txt`；未提交进仓库）。

| 页面 | Perf | A11y | BP | SEO | FCP | LCP | CLS | TBT |
|---|---:|---:|---:|---:|---|---|---|---|
| `/` | 93 | 100 | 96 | 92 | 0.94s | 0.94s | 0.021 | 69ms |
| `/blog/` | 77 | 100 | 96 | 100 | 0.77s | 2.14s | 0.126 | 196ms |
| `/games.html` | 92 | 96 | 96 | 92 | 0.56s | 1.09s | 0.126 | 115ms |
| `/games/snake.html` | 93 | 100 | 96 | 92 | 0.77s | 0.85s | 0 | 112ms |
| `/games/fish.html` | 87 | 100 | 96 | 92 | 0.78s | 0.78s | 0 | 215ms |
| `/tts-web/` | 98 | 100 | 96 | 100 | 0.61s | 0.61s | 0.007 | 98ms |
| `/owner/`（未登录） | 72 | 100 | 100 | 63 | 0.72s | 2.54s | 0.213 | 124ms |

- **与 §3（2026-12-27 Linux headless shell 桌面）不是同一机器/浏览器/时间**：仅作参考，不改写旧表。此次是真实桌面 Chrome 可执行文件的 `headless=new` + 桌面档位，但仍属 Lighthouse 模拟节流；**不是真实 4G、不是手机真机、不是 Safari/微信/QQ 实测**。
- 当前单次观察（未在本轮改性能代码，只记录）：`/blog/` LCP 2.14s、CLS 0.126；`/games.html` CLS 0.126、A11y 96；`/owner/`（未登录）LCP 2.54s、CLS 0.213、SEO 63（`/owner/` 主动 noindex,nofollow 的预期结果）；首页/游戏/TTS 分数较高。单次 Lighthouse 噪声存在（旧记录 snake 76~93、blog 67~86 等），不要把单次差异归因于某次代码改动。
- 仍未做：移动端 Lighthouse 当前版本复测、真实 4G/手机真机性能、Safari/微信/QQ 兼容、共享 CSS 裁剪/JS 压缩（§5 不变）。
