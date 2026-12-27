# 《共鸣之塔》源码 · 完全开放

> **许可证：MIT** —— 你可以自由使用、修改、分发、商用，甚至改成你自己的游戏，**不需要征求任何人同意**，只需保留版权声明。
> 这个项目的目的就是**开源、互利、帮助、学习**。欢迎拿去改成你自己的东西。
> 旧版本注（v9.16 / versionCode 106）等历史说明见 [`docs/归档-文档长文.md`](../../../docs/归档-文档长文.md) 第八节。

---

## 这是什么


一个安卓单机塔防游戏《共鸣之塔》的**完整源码**。玩法核心是原创的「元素共鸣」：
相邻摆放不同元素的塔会触发组合技（合计 91 种），同元素相邻则是「共振」。

- **纯 HTML5 + Canvas** 实现，无框架、无第三方库、无联网
- 源码**按模块拆分**在 `src/`：HTML 骨架 + 4 个 CSS + 22 个 JS（每个文件开头都写清了它负责什么）
- 附带构建脚本 `src/build.js`，能把 `src/` 拼回**单文件** `game.html`
- 安卓壳只是 WebView 容器，真正的游戏就是这套源码
- 无联网、无内购、无广告、无统计埋点
- **当前版本 v9.19 / versionCode 109**（以 [`../version.json`](../version.json) 为准）；游戏内 `UPDATE_JSON_URL`、支持页地址已迁到 `https://maomaowang.top/...`（`/games/td/version.json`、`/games/td/support.html`）
- **APK / 源码包不在本仓库**：2026-12-27 起外置到 GitHub Releases —— APK `https://github.com/maomao1OvO1/maomao1OvO1.github.io/releases/download/td-v9.19/maomao-td-latest.apk` · 源码包 `https://github.com/maomao1OvO1/maomao1OvO1.github.io/releases/download/td-v9.19/maomao-td-source.zip`（源码包是旧 v9.19 快照；当前仓库 `src/` 为准）

## 拿到源码怎么玩

### 方式一：直接用浏览器跑（推荐，零门槛）

两种都行，看你习惯：

| 用哪个 | 适合 | 说明 |
|---|---|---|
| `src/index.html` | **改代码** | 多文件版，改哪个文件刷新就见效，不用构建 |
| `game.html` | **只想玩/一键拿走** | 单文件版，双击就能跑，也是测试与 APK 用的那份 |

> 🎵 **背景音乐**：当前版本**不包含外部音频/背景音乐文件**；游戏使用内置的 Web Audio 合成 BGM，因此不会有音频 404。不要在公开仓库重新加入未确认授权的音频；如需自行试验，请只在本地/私有版本中处理。

> 建议用 Chrome，按 F12 打开控制台 —— 报错会直接显示，改起来快得多。

### 方式二：改完源码，拼回单文件

```bash
node src/build.js          # 把 src/ 拼回 ../game.html
```

**规矩只有一条：`src/` 是唯一源码，`game.html` 是构建产物。**
要改游戏就改 `src/`，改完跑一次 build；不要直接编辑 `game.html`（下次构建会被覆盖）。
拆分时做过无损校验：用 `src/` 拼回去的结果与拆分前的单文件**字节级完全一致**。

### 方式三：装成安卓 APK
见 `../docs/modding.md` 里「想打包成自己的 APK」一节（需要 aapt2 / javac / d8 / apksigner）。
打包出来的包用**你自己的签名**即可，不需要和任何人一致。

### 方式四：直接改网上那个 APK
**APK 现在在 GitHub Releases，不在仓库**（`https://github.com/maomao1OvO1/maomao1OvO1.github.io/releases/download/td-v9.19/maomao-td-latest.apk`）。把 APK 后缀改成 `.zip` 解开，`assets/` 里就是源码 —— **已按模块拆开**：`index.html` + `css/` + `js/`，结构与仓库里的 `src/` 一致（旧包是 3 个 CSS + 21 个 JS；仓库当前 `src/` 为 4 个 CSS + 22 个 JS，数量以实际解包内容与仓库为准。v8.20 起已移除全部加固，包内就是明文，可直接改）。

## 数据都在哪（改游戏从这里下手）

游戏是**数据驱动**的，几乎所有内容都集中在几个对象字面量里，搜关键字就能定位：

| 想改什么 | 搜索 | 在哪个文件 |
|---|---|---|
| 9 座塔（造价 / 伤害 / 攻速 / 射程 / 特性 / 专属成长） | `var ELEMS = {` | `js/04-towers.js` |
| 每座塔的专属成长 | `var TOWER_GROWTH` / 升级段 | `js/06-upgrades.js` |
| 76 张强化卡 | `var BUFF_POOL = [` | `js/05-cards.js` |
| 敌人（血量 / 速度 / 金币 / 特性） | `var ENEMIES = {` | `js/07-enemies.js` |
| 15 个关卡（波数 / 初始金币 / 难度 / 路径） | `var LEVELS = [` | `js/04-towers.js` |
| 6 种天气 | `var WEATHERS = {` | `js/10-waves.js` |
| 4 个主动技能 | `var SKILLS = [` | `js/04-towers.js` |
| 8 个元素套装 | `var ELEM_SETS = {` | `js/04-towers.js` |
| 14 个成就 | `var ACHIEVEMENTS = [` | `js/04-towers.js` |

> **加一座塔只需要加一条数据** —— 建塔面板、图鉴、升级面板都是遍历 `ELEMS` 生成的，会自动收录。
> 第 9 座塔「🔫 机枪」就是这么加的，可以当模板看。

完整的改造教程（含 8 个照着抄的例子）见 **[../docs/modding.md](../docs/modding.md)**。

## 目录结构

```
source/
├── src/                     ★ 源码（唯一真实来源，改这里）
│   ├── index.html             HTML 骨架（按顺序引入下面的 css / js）
│   ├── build.js               构建：把 src/ 拼回单文件 game.html
│   ├── css/
│   │   ├── 01-base.css         布局骨架 / 主题色 / HUD / 战场 / 各类弹层
│   │   ├── 02-responsive.css   小屏与横屏自适应（@media 分档）
│   │   ├── 03-home.css         主界面美术（纯 CSS 动效，零图片资源）
│   │   └── 04-pixel.css        像素主题覆盖层（由 21-pixel.js 在启动时启用）
│   └── js/                  22 个逻辑文件，按序号顺序加载、共享同一作用域
│       ├── 01-core.js          严格模式 / 全局错误兜底 / 画布与尺寸
│       ├── 02-map-grid.js      16×10 网格布局与坐标换算
│       ├── 03-utils.js         通用开关与工具（低画质、射程预览、发光封装）
│       ├── 04-towers.js        9 座塔数据表 + 加成 / 连杀 / 技能 / 套装 / 成就
│       ├── 05-cards.js         76 张强化卡卡池
│       ├── 06-upgrades.js      每座塔的专属成长体系
│       ├── 07-enemies.js       敌人数据表与词缀
│       ├── 08-boss.js          BOSS 技能与阶段行为
│       ├── 09-fire.js          开火选目标、伤害结算、共鸣触发
│       ├── 10-waves.js         出兵调度与天气轮换
│       ├── 11-fx.js            特效池（飘字/爆炸/弹道复用）
│       ├── 12-draw.js          全部绘制（含静态层与贴图缓存）
│       ├── 13-hud.js           HUD / 提示 / 音效与 BGM（纯 Web Audio 合成）
│       ├── 14-input.js         触屏交互、建塔与升级面板
│       ├── 15-settings.js      设置面板（音效 / 画质 / 清档）
│       ├── 16-loop.js          主循环 frame()
│       ├── 17-flow.js          开局与结算流程
│       ├── 18-stars.js         三星评价
│       ├── 19-endless.js       无尽模式与中途存档
│       ├── 20-book.js          图鉴与选关地图
│       ├── 21-pixel.js         像素主题开关与外观覆盖（必须排在启动脚本之前）
│       └── 22-boot.js          启动绑定与进入主循环
├── game.html               ★ 构建产物（单文件；测试 / 一键下载用它，别直接改）
├── test/                   59 个自动化测试脚本（Node 跑，含 fuzz 审计与历史/探索性脚本）
├── patches/                开发过程存档（p_v*.py 按序可重放）
├── _split_game.sh          当初把单文件拆成 src/ 的一次性脚本（留档，一般不用跑）
└── README.md               本文件
```

> APK（`maomao-td-latest.apk`）与源码包（`maomao-td-source.zip`）**不在本目录**：已外置到 GitHub Releases（release 标签 `td-v9.19`；源码包是旧 v9.19 快照，当前仓库 `src/` 为准）。

> `patches/` 是**开发历史的活化石**：每一个版本改了什么、为什么改、踩了什么坑，都在里面。
> 想学「一个游戏是怎么从零长到 9 座塔、15 关、91 种共鸣的」，这条路比直接读成品源码清楚得多。

## 跑测试（改完建议跑一遍）

仓库自带 **59 个自动化测试脚本**，用 Node 跑，不需要浏览器 —— 它把游戏代码抽出来塞进一个假 DOM 里模拟运行：

```bash
node test/deep4.js game.html          # 单跑一套（deep4 = 完整通关）
for t in test/*.js; do node "$t" game.html | tail -1; done   # 跑全套
```

> 测试读的是**单文件** `game.html`，所以改完 `src/` 记得先 `node src/build.js`。

其中 `test/audit_fuzz.js` 值得单独说：它会做**静态体检**（僵尸字段、词缀与套装是否真接入、
HTML 重复 id、引用不存在的元素）＋ **4000 次随机操作 fuzz**（随机建塔/开面板/乱点按钮/放技能/切美术/结算/跑帧），
并持续校验状态一致性与数值越界。改完之后跑它很容易发现自己漏了什么。

## 相关文档

- **[../docs/manual.md](../docs/manual.md)** —— 完整游戏设计文档（所有数值与机制的权威说明）
- **[../docs/modding.md](../docs/modding.md)** —— 改造指南（怎么解包、数据在哪、怎么加东西）

## 许可与致谢

MIT License，版权归 maomao1OvO1。详见仓库根目录的 [LICENSE](../../../LICENSE)。

当前公开版本不包含外部背景音乐文件；游戏使用内置 Web Audio 合成音乐。历史文档中的第三方 BGM 来源/路径说法已过时并移除。

改出自己的版本、拿去学习、放进自己的项目 —— **都欢迎，不需要打招呼**。
如果愿意说一声你做了什么，那很好；不说也完全没问题。
