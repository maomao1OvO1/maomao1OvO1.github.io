# 许可证范围 / License Scope

最后更新：2026-12-24

本文件说明根目录 [LICENSE](./LICENSE) 里的 MIT 许可在本仓库中的适用范围。它不构成法律意见，也不是对音乐或第三方内容的授权。

## 一、总则

1. [LICENSE](./LICENSE) 中的 MIT 许可**只适用于 `maomao1OvO1` 原创的源代码与文档以及第二部分列明的站长自有素材**（除非具体文件内另有说明）。MIT 允许的使用、修改、分发和商业使用，也只针对这些原创部分。
2. **音乐（`music/`）、第三方代码/模型/字体/图片/音频及其他外部素材不适用本站的 MIT 许可**。它们归各自的作者/权利人所有，按各自的上游许可处理。
3. 本仓库中没有明确写出许可的文件，**默认保留所有权利**；未获授权的内容不得再分发或用于商业用途。
4. `music/` 仅作为站长的个人收藏展示页面内容；这不代表站长拥有词曲、录音或表演权，也不构成对任何音乐作品的公开传播授权。逐文件来源/授权状态见 [music/README.md](./music/README.md)。

## 二、按 MIT 覆盖的原创/自有内容

除非文件内另有说明，以下为站长原创并适用根目录 MIT 许可的内容：

- 站点原创代码：HTML、CSS、JavaScript、构建脚本、配置与工具脚本等。
- 站长原创的游戏代码与自制美术（如 `games/td/`；背景音乐另见下方音乐条目）。
- 站长原创文档（包括本 README、`docs/` 里未标注第三方来源的说明、博客文章等）。
- `photoz/` 中的个人摄影照片：站点页面声明为站长原创摄影集；如个别照片实际由他人拍摄或来自第三方，请权利人联系更正。
- 站点图标、界面图形、自绘插画及未标注第三方来源的其他自制素材。

## 三、不适用本站 MIT 的内容

| 路径 / 文件 | 内容 | 作者 / 来源 | 许可 / 授权状态 | 适用本站 MIT？ |
|---|---|---|---|---|
| `music/` 全部 5 个文件 | 个人收藏的音乐与游戏背景音乐 | 逐文件标签/现有说明见 [music/README.md](./music/README.md)；多数作者的来源与授权尚未确认 | 版权归原作者/权利人；站长未取得可再授权的证明；仅作个人页面收藏展示 | 否 |
| `music/bgm.wav` | 《共鸣之塔》使用的背景音乐 | 仓库现有文档标注为 `Gods Forbid`，作者 Centurion_of_war，来源为 OpenGameArt；[源页](https://opengameart.org/content/gods-forbid)标注 CC0 | 上游页面为 CC0；本仓库仍按目录规则将它排除在 MIT 之外；本地 `bgm.wav` 与上游文件的对应关系/是否经过剪辑未能从标签独立确认 | 否 |
| `games/stockfish/` | Stockfish.js 18.0.8 的 JS / WASM 引擎（`stockfish-18-lite-single.js`、`stockfish-18-single.js`、`stockfish-18.js`、`stockfish.js`、`stockfish.wasm`）及安装元数据 | Stockfish.js：Nathan Rugg / Chess.com, LLC；基于 Stockfish 项目（T. Romstad、M. Costalba、J. Kiiski、G. Linscott 等作者）；网络作者 Linmiao Xu 等；npm 包版本 `18.0.8` | **GPLv3**（npm 元数据 GPL-3.0）；GPLv3 全文见 [games/stockfish/LICENSE](./games/stockfish/LICENSE)；上游：[stockfish.js v18.0.8](https://github.com/nmrugg/stockfish.js/tree/v18.0.8)、[Stockfish](https://github.com/official-stockfish/Stockfish) | 否（按 GPLv3） |
| `games/go/katago-test/` | Web KaTrain 的离线 PWA 构建、围棋棋盘主题、图标、模型与资源 | Web KaTrain 0.0.0（`version.json` 的 gitHash `7a0a487`，commitDate 2026-07-02），Copyright (c) 2026 Web KatRain Contributors；仓库：<https://github.com/Sir-Teo/web-katrain> | 应用本身为 **MIT**；MIT 全文见 [games/go/katago-test/LICENSE](./games/go/katago-test/LICENSE)。其中第三方组件与模型的完整通知见 [games/go/katago-test/THIRD_PARTY_NOTICES.md](./games/go/katago-test/THIRD_PARTY_NOTICES.md) | 否（按其上游 MIT；不是本站 MIT） |
| `games/go/katago-test/models/katago-small.bin.gz` | KataGo 小型测试网络 | 上游构建脚本 `scripts/fetch-katago-small-model.mjs` 从 `lightvector/KataGo` 的 `cpp/tests/models/g170-b6c96-s175395328-d26788732.bin.gz` 下载；KataGo 作者 David J. Wu 及贡献者 | KataGo 仓库整体为 **MIT**（另含其第三方依赖说明，见 [KataGo LICENSE](https://github.com/lightvector/KataGo/blob/master/LICENSE)）；该模型文件未找到单独的许可声明，模型层面的附加条款**待上游确认** | 否 |
| `games/go/katago-test/katrain/`、`themes/`、`pwa/` 等资源 | Web KaTrain 打包的棋盘/棋子图片、主题、截图与 PWA 图标 | Web KaTrain 上游；其中部分资源来自/仿照 KaTrain（<https://github.com/sanderland/katrain>） | Web KaTrain 应用为 MIT；原 KaTrain 项目为 MIT，但其 LICENSE 另列了 Flaticon 图标与字体的第三方说明；本快照中各个图片文件的具体来源/通知**待上游核实** | 否 |
| `games/go/katago-test/assets/` | Web KaTrain 构建出的 JS/CSS，内含其打包的第三方库（上游 `package.json` 列有 TensorFlow.js、React、JSZip、pako、react-icons、zustand 等） | Web KaTrain 及其各依赖作者 | 上游快照没有附带完整的第三方通知文件；各依赖按各自上游许可，完整通知**待与 Web KaTrain 上游对齐**；上游现行通知：<https://github.com/Sir-Teo/web-katrain/blob/main/THIRD_PARTY_NOTICES.md> | 否 |
| `tts-web/sherpa-onnx-tts.js`、`sherpa-onnx-wasm-main-tts.js`、`sherpa-onnx-wasm-main-tts.wasm`、`sherpa-onnx-wasm-main-tts.data` | TTS 浏览器端 WASM/JS 运行时 | sherpa-onnx（k2-fsa），<https://github.com/k2-fsa/sherpa-onnx> | **Apache-2.0**（[上游 LICENSE](https://github.com/k2-fsa/sherpa-onnx/blob/master/LICENSE)） | 否 |
| `tts-web/` 中的 MeloTTS 相关部分 | MeloTTS 语音合成模型/代码 | MyShell.ai，<https://github.com/myshell-ai/MeloTTS> | **MIT**（[上游 LICENSE](https://github.com/myshell-ai/MeloTTS/blob/main/LICENSE)）；页面中的“MeloTTS（MIT）”指此组件本身 | 否（按其上游 MIT） |
| `maomao-site-assets` 仓库的 `tts/` 模型文件（外置） | TTS 模型、词表与 FST 资源，由本站运行时从 raw.githubusercontent 加载 | 公开资源仓库 `maomao1OvO1/maomao-site-assets`；截至 2026-12-24 该仓库没有 LICENSE/README/模型来源说明 | **待确认**：TTS 模型/词表/FST 资源的许可、来源与可再分发范围尚无书面依据（MeloTTS 仓库含 opencpop-strict 词表，但外置模型仓库本身未附许可/来源说明） | 否 |
| `tts-web/php2lex.js` | 多音字注音规则脚本 | 代码为本站原创；文件注释提到 opencpop-strict 词表 | 代码按本站 MIT；MeloTTS 仓库的 `melo/text/opencpop-strict.txt` 随其仓库 MIT 许可；该词表更上游是否另有单独条款未进一步核实 | 代码部分适用；词表按 MeloTTS 上游许可 |
| `solar-system/textures/*.jpg` | 太阳系页面的 2K 行星/卫星贴图（太阳、水星、金星、地球、火星、木星、土星、天王星、海王星、月球、谷神星、妊神星、鸟神星、阋神星） | [Solar System Scope Textures](https://www.solarsystemscope.com/textures/)，署名 Solar System Scope；上游说明基于 NASA 影像/数据 | **CC BY 4.0**（[许可页](https://creativecommons.org/licenses/by/4.0/)）；[上游纹理页](https://www.solarsystemscope.com/textures/)明确标注 `Attribution 4.0 International`。本站未对这些贴图声称 MIT；使用时应保留 Solar System Scope 署名与许可链接。`solar-system/index.html` 源码注释已注明来源 | 否 |
| `games/td/donate/reward_qrcode.png` | 《共鸣之塔》赞赏页二维码图片 | 由站长提供的赞赏码；生成平台/图片作者未标注 | 来源/使用条款**待确认**；不纳入本站 MIT；如平台/权利人要求会更换或移除 | 否 |
| `images/xiongzi.jpg`、`images/kg_1785435965413.webp`、`images/halzion.jpg`、`images/FLXE-001.jpg` | 首页播放器的歌曲封面/配图 | 来源与作者未在仓库中标注；可能是音乐平台/专辑封面或第三方图片 | **待确认**；在确认权利人前不纳入本站 MIT | 否 |
| `main.js` 的 `QUOTES`、相关显示与 [`docs/quotes.md`](./docs/quotes.md) | 随机展示的名言引文与出处记录 | 各引文作者（逐条出处见 `docs/quotes.md`） | 各引文仍属原作者/来源方；本站只做署名引用，不将其纳入 MIT | 否 |

### Stockfish GPLv3 源码说明

`games/stockfish/` 中的 JS/WASM 引擎文件保留了上游版权与许可头；对应源码和构建脚本见 [stockfish.js v18.0.8](https://github.com/nmrugg/stockfish.js/tree/v18.0.8) 与 [official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish)。本仓库只改动了该目录的 npm 包装元数据 `package.json` / `package-lock.json` 的 license 字段（改为 GPL-3.0-only）并补充 GPLv3 全文，没有改动引擎 JS/WASM 内容或删除其版权头。

### 第三方服务与外部资源

以下内容不在本仓库中再分发，也不因本仓库的 MIT 许可而被授权；使用时受各自服务条款/许可约束：

- **Firebase JS SDK 9.23.0**：从 `gstatic.com/firebasejs/` 加载；Firebase JS SDK 为 Apache-2.0（其仓库 LICENSE 另含 protobuf 的 BSD-3-Clause 等说明），并受 Firebase 服务条款约束。
- **Cloudflare Turnstile**：首页登录门的真人验证；由 Cloudflare 提供的第三方服务。
- **DeepSeek / Kimi / OpenAI API**：首页 AI 余额查询在用户浏览器中直连对应的官方接口；服务条款归各自提供方。
- **GitHub Pages / Cloudflare / Firestore / GitHub raw**：托管、CDN、数据库与静态资源服务，按其各自条款。
- README 中引用的 shields.io、capsule-render、GitHub OpenGraph 等徽章/图片是外部链接图片，不属于本仓库文件。

### 字体

本仓库未发现随附的第三方字体文件（没有 `*.woff*`、`*.ttf` 等本地字体）；站点页面使用系统字体。`games/go/katago-test` 上游较新版本的第三方通知提到 Inter 字体（SIL OFL 1.1），但本快照中未见对应字体文件或通知文件，相关状态**待上游确认**，不将其声称为本仓库已包含的字体。

### 目前明确的许可缺口 / 待确认项

- `music/` 5 个文件的作者与授权来源：除文件标签能显示的部分外，**未确认授权**（详见 `music/README.md`）。
- TTS 外置模型仓库 `maomao-site-assets/tts/`：缺少许可证、来源说明和模型再分发条款。
- `images/` 中的四张播放器封面：来源/作者/许可未确认。
- Web KaTrain 快照的第三方依赖通知、`katrain/`/主题资源的逐项来源、以及 KataGo 测试网络是否存在单独条款：待与上游或其提交记录核对（当前快照没有完整的 `THIRD_PARTY_NOTICES`）。
- `tts-web/php2lex.js` 提到的 opencpop-strict 词表：在 MeloTTS 仓库中可见，随 MeloTTS 的 MIT 许可；其更上游是否有单独条款未进一步核实。

## 四、联系方式 / Contact

如果你是本仓库或站点中任何音乐、图片、代码、模型等内容的权利人或其授权代表，认为展示/使用不当，或希望更正署名、补充许可信息或下架，请联系：

- 本站首页的「联系我」留言箱（页面内现有入口）；
- 或在本 GitHub 仓库提交 Issue：<https://github.com/maomao1OvO1/maomao1OvO1.github.io/issues>。

本站不在此处公开个人邮箱。收到权利人的合理请求后，会核对并处理相关的署名更正、补充信息或下架。

## English summary

The MIT license in [LICENSE](./LICENSE) applies **only** to original source code and documentation by `maomao1OvO1`, unless a file states otherwise. It does **not** cover the music in `music/`, third-party components, third-party images/models, or external services. Third-party components remain under their respective licenses (for example, Stockfish is GPLv3; Web KaTrain and KataGo are MIT under their own upstream notices; bundled dependencies and external TTS models have open notice questions listed above). Files without an explicit license remain all rights reserved. The music files are kept only as a personal collection display; no copyright in them is claimed by the site owner. Rights holders may contact us through the contact form on the homepage or by opening an issue in this repository. This notice is a scope clarification, not legal advice.
