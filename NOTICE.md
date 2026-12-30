# 许可证范围 / License Scope

最后更新：2026-12-29（第二阶段：13 页统一外壳、旧 9 款游戏内美术统一重做、新 4 款专属原创音效 38 个、账号联机胜场榜；原 107 徽章/Logo/头像/25 张分享卡不重画，图标仍 112、分享卡仍 25）

本文件说明根目录 [LICENSE](./LICENSE) 里的 MIT 许可在本仓库中的适用范围。它不构成法律意见，也不是对第三方内容的授权。

## 一、总则

1. [LICENSE](./LICENSE) 中的 MIT 许可**只适用于 `maomao1OvO1` 原创的源代码、文档与自有素材**（除非具体文件内另有说明）。
2. 第三方代码、模型、字体、图片、音频及其他外部素材不适用本站 MIT；它们归各自作者/权利人所有，按各自上游许可处理。
3. 本仓库中没有明确写出许可的文件，**默认保留所有权利**。
4. `music/` 目录当前不托管任何音频，只保留说明文档；音乐收藏改为 dizzylab 官方链接。Dizzylab 的专辑/徽章/封面/音频属于第三方内容，不适用本站 MIT，详见 [music/README.md](./music/README.md)。

## 二、按 MIT 覆盖的原创/自有内容

- 站点原创代码：HTML、CSS、JavaScript、构建脚本、配置与工具脚本等。
- 主站原创的游戏代码与自制美术（小游戏大厅、2048、贪吃蛇、大鱼吃小鱼、五子棋、围棋、国际象棋、猜数字、打字测试、井字棋（消失版）、飞行棋、大富翁、军旗、中国象棋、星轨等）。**《共鸣之塔》已于 2026-12-28 迁到独立仓库 [`maomao1OvO1/maomao-td`](https://github.com/maomao1OvO1/maomao-td)，其游戏代码/美术/文档的许可见新仓库 `LICENSE` 与 `NOTICE.md`，不在本仓库正文范围内。**
- **联机小游戏代码（2026-12-29）**：本仓库的共享客户端 `js/online-client.js`、`js/online-login.js` 及各游戏页的联机适配/房间 UI 为站长原创代码，按本站 MIT 许可覆盖；联机后端在独立仓库 `maomao-admin-api`（站长自写、自有代码），本仓库不包含其后端源码；本轮未新增任何第三方图片/音频/字体/模型素材。账号登录仍走 Firebase，其 SDK/服务按第三节与「第三方服务与外部资源」声明。**账号联机胜场榜（第二阶段）**：`games/ranking.html` 的「联机胜场」前端分区与 `games/test/sfx-new4.test.cjs` 等测试为站长原创；写榜/幂等/公开只读 API 在独立仓库 `maomao-admin-api`（站长自有代码），集合 `online_scores_<game>` 只由该后端 Admin SDK 写入，不含第三方数据或素材。
- 站长原创文档（README、`docs/` 中未标注第三方来源的说明、博客文章等）。
- `photoz/` 中的个人摄影照片：站点页面声明为站长原创摄影集；如个别照片实际由他人拍摄或来自第三方，请权利人联系更正。
- 未标注第三方来源的自绘界面图形与其他自制素材。**2026-12-29 起：站点图标/头像为本站用 Python/Pillow 自绘的紫色星芒主题（`scripts/generate_site_icons.py` 生成 `icon.png`、`icon-1024.png`、`icon-192.png`、`icon-512.png`、`icon-maskable-*.png`、`favicon*.png/ico`、`apple-touch-icon.png`），属于本站自有素材，按本站 MIT 覆盖；旧绿发同人头像 `maomao.jpg` 已停用并从当前树移除，历史署名见第三节与「历史：站点头像与 favicon」。**
- **全站原创界面图标「星屑软陶徽章」**：`assets/icons/` 下 **114 枚** 96×96 PNG（原版 107 枚于 2026-12-27 第二阶段上线；2026-12-29 增补井字棋专属 1 枚与飞行棋/大富翁/军旗/中国象棋 4 枚 + 2026-12-30 第十六轮补画 2 枚）与 `scripts/generate_icons.py` 均由站长项目用 Python/Pillow 的几何绘制原创生成，未复制 Apple/Twemoji/Noto、图标库、字体或 AI 图片，按本站 MIT 许可覆盖；它们只替换站点自己生成的界面图标，不包含或改写 Dizzylab 官方外链徽章、站标、既有内联 SVG、棋类/游戏规则符号、第三方引擎资源及访客/公告内容。**2026-12-29 第二阶段旧 9 款美术统一重做不改动这 114 枚图标、Logo、头像或 25 张分享卡。**
- **小游戏原创合成音效（2026-12-28 接入旧 55 个；2026-12-29 第二阶段新增 38 个，共 93 个）**：`sfx/<game>/<event>.mp3` 共 93 个（旧 9 款 55 个 + 新 4 款 `airplane/` 9、`monopoly/` 12、`junqi/` 9、`xiangqi/` 8）与 `js/game-sfx.js` 播放器；全部由本站项目用 Python 数学合成从零生成（旧 55 固定种子 20261228、未改动；新 38 固定种子 20261229、无采样/录音/现成音乐/游戏/影视/系统音/版权音/AI 音乐/AI 音频模型/人声/TTS；来源试听包 `site-sfx-v2-20261228` 与第二阶段 `site-phase2-20261229/sfx/`）。许可为 CC0 / 站点自有自由使用；生产 [`sfx/LICENSE.txt`](./sfx/LICENSE.txt) 已覆盖 93 个，证据包 `LICENSE.txt` 见仓库外证据目录；不包含或复制任何第三方音频素材。新 4 款此前“只复用既有音效、未新增音频”的旧述已过时。
- **游戏原创美术「星屑软陶」系列**：`assets/games/snake/` 下 18 张 PNG（棋盘背景亮/暗、四向蛇头、直身、四向转弯、四向尾巴、食物、关节圆盖 joint.png）与 `scripts/generate_snake_assets.py`，以及 `assets/games/fish/` 下 16 张 PNG（玩家鱼、12 种 AI 鱼、亮/暗水下背景、气泡）与 `scripts/generate_fish_assets.py`，另有 `assets/share/` 下 **25 张** 1200×630 分享卡（原 20 + 井字棋 1 + 新 4）与 `scripts/generate_share_cards.py`，均由本站项目用 Python/Pillow 的几何形状原创绘制生成（2026-12-27 上线）；未使用 AI 生图、外网素材、emoji、字体或现成图标库，不含或复制第三方图片，按本站 MIT 许可覆盖。**2026-12-29 第二阶段**：贪吃蛇 4 张蛇头与 `food.png` 重画（素材与 `.sn-head::after`/`.sn-food::after` 覆盖层；升 `?v=3`，其余 13 张仍 `?v=2`），原 9 款游戏内美术统一重做（页面内联 CSS/少量装饰 SVG/装饰性 JS；不新增/替换 PNG，不重画图标/Logo/头像/分享卡）；维护与重画说明见 [`docs/游戏原创美术说明.md`](./docs/游戏原创美术说明.md)。
- **新四款游戏页面内美术（2026-12-29）**：飞行棋、大富翁、军旗、中国象棋的棋盘、棋子、卡面与按钮由本站在各自 `games/*.html` 内用 CSS / 内联 SVG / Canvas 第一版「星屑软陶」自绘，未使用 AI 生图、外链图片、emoji 或官方素材，也未新增图片/字体文件；中国象棋的棋盘文字与棋子汉字使用系统 CJK 字体（仓库不打包字体）。规则为通行经典玩法、**不声称为本站原创玩法**；大富翁地名/卡面/角色与军旗旗面均为自创，**不含 Hasbro / Monopoly 官方素材、真实军队徽记或官方桌游素材**。美术由站长原创，按本站 MIT 许可覆盖。

## 三、不适用本站 MIT / 第三方内容

| 路径 / 文件 | 内容 | 作者 / 来源 | 许可 / 授权状态 | 适用本站 MIT？ |
|---|---|---|---|---|
| Dizzylab 账号/专辑链接与官方 `embed.svg` 徽章 | `music.html`、`index.html` 中的 dizzylab 官方链接；五张专辑的官方徽章（均为 dizzylab 官方 `embed.svg` 外链加载：漫漫长夜、D.W.U、无处安放、Bon Bon Appétit!!、Mutown Grooove） | Dizzylab 及对应专辑作者/权利人；五张官方专辑页与徽章地址见 [music/README.md](./music/README.md) 与 [music.html](./music.html) | 第三方内容；只链接官方页面/使用官方徽章，**不复制官方 SVG、音频或封面进仓库，不嵌入播放器**，不适用本站 MIT；版权归 dizzylab/原作者 | 否 |
| **历史（已停用/已移除）**：旧 `maomao.jpg`、旧 `icon.png` | 旧站点头像、旧 favicon / PWA 图标；2026-12-29 已被本站自绘紫色星芒图标替换，`maomao.jpg` 从当前树删除 | 画师：**JhooHana哈啾**（快看社区，签名 **Misa.**）；角色：**久岐忍（Kuki Shinobu）**，出自《原神》；原帖：<https://www.kuaikanmanhua.com/webs/world/123380524906905665813> | 第三方同人作品，原帖未写明授权；**已停用、不再随本站分发**；历史署名保留在下方「历史：站点头像与 favicon」 | 否（历史）；当前同头像不再使用 |
| `games/stockfish/` | Stockfish.js 18.0.8 的 JS / WASM 引擎及包装元数据 | Stockfish.js：Nathan Rugg / Chess.com, LLC；基于 Stockfish（T. Romstad、M. Costalba、J. Kiiski、G. Linscott 等） | **GPLv3**（[许可证全文](./games/stockfish/LICENSE)）；对应源码、版本链接与构建方式见 [games/stockfish/SOURCE.md](./games/stockfish/SOURCE.md) | 否（按 GPLv3） |
| `games/go/katago-test/` | Web KaTrain 离线 PWA 构建、棋盘主题、图标、模型、脚本与资源 | Web KaTrain 0.0.0（gitHash `7a0a487`，commitDate 2026-07-02；构建 2026-08-04），Copyright (c) 2026 Web KatRain Contributors；<https://github.com/Sir-Teo/web-katrain> | 应用 **MIT**（[全文](./games/go/katago-test/LICENSE)）；KataGo 小型测试网络、KaTrain/主题图像、PWA 资产与打包 JS 依赖的归属/许可见 [THIRD_PARTY_NOTICES.md](./games/go/katago-test/THIRD_PARTY_NOTICES.md) | 否 |
| `games/go/katago-test/models/katago-small.bin.gz` | KataGo 小型测试网络 | 上游构建脚本从 `lightvector/KataGo` 获取；Copyright David J. Wu（"lightvector"）及贡献者 | KataGo 仓库整体 **MIT**（<https://github.com/lightvector/KataGo/blob/master/LICENSE>）；该测试网络按仓库 MIT 收录，详见 Web KaTrain [THIRD_PARTY_NOTICES.md](./games/go/katago-test/THIRD_PARTY_NOTICES.md) | 否 |
| `games/go/katago-test/assets/tfjs/*.wasm` | TensorFlow.js WASM 后端二进制（`tfjs-backend-wasm.wasm`、`-simd.wasm`、`-threaded-simd.wasm`）；2026-12-27 本站补齐到 Worker 实际请求的 `assets/tfjs/` 路径 | 取自官方 npm 包 `@tensorflow/tfjs-backend-wasm@4.22.0`（与上游 `package.json` 声明版本一致）；来源、tarball 哈希与三个文件的 SHA-256 见 [THIRD_PARTY_NOTICES.md](./games/go/katago-test/THIRD_PARTY_NOTICES.md) | **Apache-2.0**（TensorFlow.js Authors / Google）；许可全文在 `games/go/katago-test/LICENSES/Apache-2.0.txt`；文件未改动上游内容 | 否 |
| `tts-web/sherpa-onnx-tts.js`、`sherpa-onnx-wasm-main-tts.*` | TTS 浏览器端 WASM/JS 运行时 | sherpa-onnx（k2-fsa），<https://github.com/k2-fsa/sherpa-onnx> | **Apache-2.0**（[上游 LICENSE](https://github.com/k2-fsa/sherpa-onnx/blob/master/LICENSE)） | 否 |
| `tts-web/` 中的 MeloTTS 相关部分 | MeloTTS 语音合成模型/代码接入 | MyShell.ai，<https://github.com/myshell-ai/MeloTTS> | **MIT**（[上游 LICENSE](https://github.com/myshell-ai/MeloTTS/blob/main/LICENSE)）；页面中的“MeloTTS（MIT）”指该组件本身 | 否（按其上游 MIT） |
| 外置资源仓库 `maomao1OvO1/maomao-site-assets` 的 `tts/` | MeloTTS `vits-melo-tts-zh_en` 模型数据（`model.part1/2` 为拆分后的 `model.onnx`、`lexicon.txt`、`tokens.txt`、规则 FST） | MyShell.ai MeloTTS；由 k2-fsa sherpa-onnx `tts-models` release 转换/打包；仓库说明与校验见 <https://github.com/maomao1OvO1/maomao-site-assets> | MeloTTS **MIT**；sherpa-onnx 转换工具 **Apache-2.0**；完整来源/许可见该仓库的 `README.md`、`NOTICE.md`、`LICENSE` | 否（按上游许可） |
| `tts-web/php2lex.js` 中的 opencpop-strict 词表 | 多音字注音规则数据 | 取自 MeloTTS 仓库的 `melo/text/opencpop-strict.txt` | 随 MeloTTS 仓库 **MIT** 许可；脚本代码本身为本站原创（MIT） | 词表部分否（MIT）；代码部分适用本站 MIT |
| `games/go/katago-test/assets/` 内打包 JS 依赖 | TensorFlow.js、React、JSZip、pako、react-icons、zustand 等 | 各依赖作者（版本/版权/链接见 Web KaTrain [THIRD_PARTY_NOTICES.md](./games/go/katago-test/THIRD_PARTY_NOTICES.md)） | Apache-2.0 / MIT 等各自上游许可；完整许可文本在 `games/go/katago-test/LICENSES/` | 否 |
| `solar-system/textures/*.webp` | 太阳系页面 2K 行星/卫星贴图（WebP） | [Solar System Scope Textures](https://www.solarsystemscope.com/textures/)，署名 Solar System Scope；上游说明基于 NASA 影像/数据 | **CC BY 4.0**（[许可页](https://creativecommons.org/licenses/by/4.0/)）；页面顶部已提供可见署名和许可链接；贴图由 Solar System Scope 上游 JPG 经 WebP 格式转换/压缩（quality 86，2048×1024 分辨率不变，原始 JPG 已备份到仓库外），来源与授权范围不变，仅做格式压缩，运行时再缩放渲染 | 否 |
| `main.js` 的 `QUOTES`、相关显示与 [`docs/quotes.md`](./docs/quotes.md) | 随机展示的名言引文与出处记录 | 各引文作者（逐条出处见 `docs/quotes.md`） | 各引文属原作者/来源方；本站只做署名引用，不纳入 MIT | 否 |

### 历史：站点头像与 favicon（同人作品，2026-12-29 已停用）

- **当前状态（2026-12-29）**：旧绿发同人头像 `maomao.jpg` 已从当前仓库移除；`icon.png` 及新增 `icon-1024.png`/`icon-192.png`/`icon-512.png`/`icon-maskable-*`/`favicon-*`/`favicon.ico`/`apple-touch-icon.png` 已全部替换为本站自绘的紫色星芒主题（奶油白四角星 + 星屑），源文件与生成器为 `scripts/generate_site_icons.py`，属本站自有素材、按 MIT 覆盖，未使用 AI 生图/外链/emoji。以下为**已停用同人图的历史署名**，当前站点不再包含或展示该图。
- **历史涉及文件**：`maomao.jpg`（旧首页状态卡头像，300×300）与旧 `icon.png`（旧全站 favicon / PWA 图标，192×192）；两者曾是同一张第三方同人图片的本地版本，**不是本站原创，也不在本站 MIT 覆盖范围内**。
- **画师**：**JhooHana哈啾**（快看社区 / 微博同名；画作角落有签名 **Misa.**）。
- **角色**：**久岐忍（Kuki Shinobu）**，《原神》角色；角色及官方设定的版权归米哈游（miHoYo / HoYoverse）所有。本图是同人创作，非米哈游官方素材。
- **一手来源**：快看社区帖子「原神同人|久岐忍头像」，<https://www.kuaikanmanhua.com/webs/world/123380524906905665813>（描述“Q版久岐忍 堇瓜配色”）。
- **授权与署名状态**：该帖未写明授权或商用许可；本站未声称为原创，也未取得独占或商业授权。当前仅作站长个人头像、站点 favicon / 站点标识的**非商业展示**，并在本文件与 README 许可声明中署名。若画师本人或版权方要求更正、补充署名、替换或下架，会立即处理；联系渠道见第五节。
- **不包含**：`assets/icons/` 的 114 枚「星屑软陶徽章」（原版 107 + 2026-12-29 增补 5）与游戏原创美术仍是本站脚本/页面自绘的自有素材（见第二节、[docs/原创图标说明.md](./docs/原创图标说明.md)）；本条只更正头像与 favicon 的归属。

### Stockfish GPLv3 源码说明

`games/stockfish/` 中的 JS/WASM 引擎文件保留上游版权与许可头；对应源码、版本和构建方法见 [games/stockfish/SOURCE.md](./games/stockfish/SOURCE.md)（stockfish.js v18.0.8 与官方 Stockfish 18 源码归档链接均已核对可访问）。本仓库只改动了该目录 npm 包装元数据的 license 字段并补充 GPLv3 全文，没有改动引擎内容或删除版权头。

### 第三方服务与外部资源

以下内容不在本仓库中再分发，也不因本仓库的 MIT 许可而被授权；使用时受各自服务条款/许可约束：

- **Firebase JS SDK 9.23.0**：从 `gstatic.com/firebasejs/` 加载；Apache-2.0（含其仓库内其他第三方许可说明），并受 Firebase 服务条款约束。
- **Cloudflare Turnstile**：首页登录门真人验证，由 Cloudflare 提供。
- **DeepSeek / Kimi / OpenAI API**：首页 AI 余额查询在浏览器直连官方接口；受各自服务条款约束。
- **GitHub Pages / Cloudflare / Firestore / GitHub raw**：托管、CDN、数据库与静态资源服务。
- README 中引用的 shields.io、capsule-render、GitHub OpenGraph 等徽章/图片是外部链接图片，不属于本仓库文件。

### 字体

本仓库当前没有随附的第三方字体文件（没有 `*.woff*`、`*.ttf` 等本地字体）；页面使用系统字体。Web KaTrain 快照中不含 Inter 字体；上游较新版本后来加入的 Inter 字体不在本仓库，也未在本仓库声称为已有。

### 已移出公开仓库的内容

2026-12-25 夜间清理时，以下**未确认授权**的第三方素材已从当前仓库和公开站点移出，原件保留在私有备份中，不再随本仓库或站点分发：

- 音乐：`music/Halzion.mp3`、`music/dw.mp3`、`music/所有③分熟的地球煎蛋.m4a`、`music/暧昧游戏.mp3`；
- 封面：`images/xiongzi.jpg`、`images/kg_1785435965413.webp`、`images/halzion.jpg`、`images/FLXE-001.jpg`（`images/` 目录已移除）。

2026-12-25 按站长要求，原《共鸣之塔》背景音乐文件也已从当前公开仓库/站点移出，原件保留在私有备份；当前 `music/` 不托管音频，首页音乐区和塔防外部音频均不再使用。站点历史提交中可能仍能检索到已移出文件的旧版本；为避免破坏公开历史，未对公开 `main` 做 force-push，当前树与线上站点不再引用这些文件。

2026-12-28 起，《共鸣之塔》全部正文（源码、测试、文档、赞赏码、Release 资产）迁到独立仓库 `maomao1OvO1/maomao-td`；主站只保留旧地址跳转页、游戏入口与旧版 `version.json` 兼容清单。赞赏码不纳入 MIT 的约定随迁至新仓库 `NOTICE.md`；主站当前树不再包含塔防游戏源码与赞赏码。

### 当前许可状态

截至 2026-12-29，本仓库当前树的文件仍不含音乐音频（`music/` 仅说明文档；`sfx/` 为原创合成音效，旧 55 + 第二阶段新 38 = 93 个）；音乐收藏为 dizzylab 官方链接，TTS 模型、Web KaTrain 打包资源/依赖、Stockfish 源码提供、Solar System Scope 署名均已逐项处理或记录；站点头像/favicon 自 2026-12-29 起为本站自绘紫色星芒主题（`scripts/generate_site_icons.py`，MIT 自有素材），旧绿发同人头像 `maomao.jpg` 已停用并移除，历史署名仍保留在第三节；2026-12-29 新增 4 款小游戏、5 枚图标、4 张分享卡与联机客户端均未新增第三方素材；第二阶段的新 38 个原创合成音效、旧 9 款游戏内美术重做、账号联机胜场榜同样未新增第三方素材；联机后端在独立仓库 `maomao-admin-api`（站长自有代码）。未确认授权的内容不再公开分发。若上游许可发生变化，以对应上游为准。

## 四、已迁移到独立仓库的内容

- 《共鸣之塔》全部内容（`source/`、`docs/`、`donate/`、`support.html`、`version.json`、`patches/`、APK/源码包）现位于 **[`maomao1OvO1/maomao-td`](https://github.com/maomao1OvO1/maomao-td)**，许可范围以该仓库 [LICENSE](https://github.com/maomao1OvO1/maomao-td/blob/main/LICENSE) / [NOTICE.md](https://github.com/maomao1OvO1/maomao-td/blob/main/NOTICE.md) 为准（原创代码/文档/自制素材 MIT；赞赏码 `donate/reward_qrcode.png` 不纳入 MIT）。
- 主站该仓库的 `games/td/` 仅保留 4 个跳转页（`index.html`、`source/game.html`、`support.html`、`source/src/index.html`）和旧版 `version.json` 兼容清单；旧主站 Release `td-v9.19` 暂时保留，供旧外部链接使用（可后续单独清理）。
- 主站 `assets/share/og-td.png` 仍随主站分享卡保留（已按新游戏 URL 重生成，也复制到新仓库）；`scripts/generate_share_cards.py` 里的 TD 卡片保留，指向新仓库游戏页。

## 五、联系方式 / Contact

如果你是本仓库或站点中任何音乐、图片、代码、模型等内容的权利人或其授权代表，认为展示/使用不当，或希望更正署名、补充许可信息或下架，请联系：

- 本站首页的「联系我」留言箱（页面内现有入口）；
- 或在本 GitHub 仓库提交 Issue：<https://github.com/maomao1OvO1/maomao1OvO1.github.io/issues>。

本站不在此处公开个人邮箱。收到权利人的合理请求后，会核对并处理相关的署名更正、补充信息或下架。

## English summary

The MIT license in [LICENSE](./LICENSE) applies **only** to original source code, documentation and owned assets by `maomao1OvO1`, unless a file states otherwise. It does **not** cover third-party components, the Dizzylab links/embed badges, or any third-party music/audio; the current site avatar/favicon is original site artwork covered by MIT (the former `maomao.jpg` fan-art is retired and removed); the music page only links to Dizzylab official pages and hosts no audio; the original synthesized sound effects are site-owned/CC0 as described in section 2). The former avatar/favicon (retired and removed from the current tree on 2026-12-29) was a fan-art chibi of Kuki Shinobu (*Genshin Impact*, character rights miHoYo/HoYoverse) by **JhooHana哈啾** (signature “Misa.”), sourced from <https://www.kuaikanmanhua.com/webs/world/123380524906905665813>; it is no longer distributed with the site and is retained here as historical attribution only. Third-party components remain under their respective licenses: Stockfish.js is GPLv3 (with source information in `games/stockfish/SOURCE.md`); Web KaTrain, KataGo and its test network are MIT under their upstream licenses, with bundled dependency notices in `games/go/katago-test/THIRD_PARTY_NOTICES.md`; TTS model data is MeloTTS MIT / sherpa-onnx Apache-2.0 with notices in the `maomao-site-assets` repository; Solar System Scope textures are CC BY 4.0 and credited visibly on the page. Four unlicensed music tracks, four cover images, and the previously retained original game BGM were removed from the current public tree and site; originals are retained in a private backup. The music page now shows Dizzylab official links and official external badges for all five albums without hosting audio, SVG copies, covers or a player. The current tree has no unresolved “to be confirmed” license item. The 2026-12-29 update adds four mini-games (airplane, monopoly, junqi, xiangqi) whose rules are common classic rules (not claimed as original) and whose in-page art is self-drawn, five new original icons (112 total), four new share cards (25 total), and the online client code in this repository; the online backend lives in the separate `maomao-admin-api` repository (owner-written). The 2026-12-29 second-stage update adds 38 new original synthesized sound effects for those four games (93 total with the original 55; all CC0/site-owned; no samples, AI audio, voices or third-party audio), a server-authoritative account-only online win leaderboard for the four chess-like games (guests are never listed, the four new games are not included, and online Go records confirmed wins only, not territory), and a unified art pass for the original nine games' in-page art (no icons, logo, avatar or 25 share cards were redrawn; still 112 icons / 25 cards). All new sound effects, art and leaderboard code are owner-original; no new third-party assets were added. Third-party services and components (Firebase, Stockfish GPLv3, KataGo/Web KaTrain, TTS models/runtimes, Solar System Scope textures, Dizzylab links/badges) remain under their respective licenses as described above. This notice is a scope clarification, not legal advice.
