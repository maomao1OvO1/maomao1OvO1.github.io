/* ══════════════════════════════════════════════════════════════════════════
 * 17-flow.js —— 开局与结束流程：startLevel / 结算
 *
 * 来源：game.html 第 5969-5980 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 * ══════════════════════════════════════════════════════════════════════════ */

/* 【模块说明（补充）】
 * 用途：虽然旧标题写着「开局与结束流程」，本文件实际只负责【进度档案 prog 的加载、旧字段
 * 兼容和保存】；真正的开局/结算函数在各功能模块里（例如 startLevel、levelClear、gameOver
 * 定义于后面的 20-book.js，主循环在 16-loop.js）。别把本文件误当成整套流程入口。
 * 加载顺序：按序号第 17 个。加载时会立即读取 localStorage 的 `td_prog`，随后调用
 * 04-towers.js 提供的 loadTalents()（永久天赋也从本地档案恢复）。当前只定义 prog/saveProg
 * 和几项进度字段补齐，没有绑定按钮，也没有立即重绘首页（首页由 22-boot.js 调用 renderHome）。
 * 依赖：window.localStorage、JSON；loadTalents() 必须已加载（按序在 04-towers.js）；
 * 其它模块读取 prog.unlocked / prog.best / prog.stars，结算与分享导入后会调用 saveProg()。
 * 主要流程：① 解析 td_prog，缺失/损坏/没有 unlocked 时维持默认值；② 读永久天赋；
 * ③ 给旧存档补 stars、best;④ 给教学版本之前的档案补 tutorialDone、tutReward、tutBonus。
 * 修改注意点：td_prog 是线上玩家已有数据，新增字段必须像下面那样做缺省兜底，不能假设新字段
 * 一定存在；读取与写入都可能在隐私模式/配额满时抛错，当前故意吞异常保持游戏能离线玩。
 * 这属于兼容逻辑，不要随便改键名或结构。改数值/机制同步 games/td/docs/manual.md；在
 * games/td/source 下重跑 `node src/build.js`；测试读 game.html，不要直接编辑生成物。存档
 * 分享/清档还涉及 19-endless.js 和 15-settings.js，改格式要考虑旧版兼容；不加外部音频。
 */
/* ================= 开局 / 结束 ================= */
/* 玩家总进度档案（跨局保存）：unlocked = 已解锁到第几关（从 1 计数），best = 各关最高到达
 * 波次，stars = 各关历史最高星数；教学相关字段在下面按旧档兼容补上。默认无存档时只有
 * unlocked=1 和两个空表，因此新玩家不能直接选后续关卡。 */
var prog = { unlocked: 1, best: {}, stars: {} };
/* 启动时同步读进度：td_prog 是 JSON 文本；没有时用 '{}'。解析失败或结构不是带 unlocked 的
 * 有效档案时保留上方默认值，避免一次坏存档让整局无法启动。存储异常也在这里被静默吞掉。 */
try { var pj = JSON.parse(localStorage.getItem('td_prog') || '{}'); if (pj && pj.unlocked) prog = pj; } catch (e) {}
loadTalents();   /* v8.2 读取永久天赋 */
/* 旧存档兼容：td_prog 里可能没有 stars / best 字段，读档后兜底初始化 */
if (!prog.stars) prog.stars = {};
if (!prog.best) prog.best = {};
/* ==== TUTORIAL_PATCH_V1：教学相关存档字段兜底（旧存档没有这几个字段，读取处一律按 undefined 判）==== */
if (!('tutorialDone' in prog)) prog.tutorialDone = false;   /* 教学是否已通关（首页「开始防守」文案用）*/
if (!('tutReward' in prog)) prog.tutReward = false;         /* 教学奖励是否已发放（防重复发放）*/
if (!('tutBonus' in prog)) prog.tutBonus = 0;               /* 待发放的教学奖励金币（进第 1 关时结算）*/
/* 把当前总进度归档写回 localStorage（覆盖原 td_prog）。
 * @returns {void} 不返回内容，也不抛出存储/序列化错误
 * @description 只在 prog 被修改的流程中调用（通关、解锁、教学奖励、存档导入等）；本次保存
 *   是就地整份覆盖而非合并，所以调用前要确认内存里的 prog 已是合并后的最新状态。隐私模式、
 *   配额满或禁用存储时异常被吞掉：本局仍能玩，只是退出后进度可能丢失。 */
function saveProg(){ try { localStorage.setItem('td_prog', JSON.stringify(prog)); } catch (e) {} }
