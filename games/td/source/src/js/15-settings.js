/* ══════════════════════════════════════════════════════════════════════════
 * 15-settings.js —— 设置面板：音效 / 画质 / 清档
 *
 * 来源：game.html 第 5670-5791 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 * ══════════════════════════════════════════════════════════════════════════ */

/* 【模块说明（补充）】
 * 用途：设置面板的开关状态、文案同步、显示/返回与「清档」两次确认；同时保存玩家偏好。
 * 加载顺序：按序号第 15 个，只定义变量和函数；事件接线在 22-boot.js，启动读档也在那里调用。
 * 依赖的全局量/函数：SFX_ON、MUSIC_ON、UI_BRIEF、applyUiBrief、ENEMY_ART_LIST、ENEMY_ART、
 * enemyTex、enemyArtName、SFX（Web Audio 合成音效对象）、bgmPlay/bgmPause、paused/prog；
 * 画质容错依赖可选的 setLowFX(v) 或 LOWFX（来自其它脚本，未提供时静默跳过）。
 * 依赖 DOM id：setMsg、setSfxBtn、setFxBtn、setMusBtn、setClearBtn、setBriefBtn、setArtBtn、
 * setOv、startOv、pauseOv；hideAll() 会间接收起其它弹层并刷新首页。本模块不直接操作画布。
 * 本地存储：`td_settings` 存 JSON { sfx, fx, mus, art, brief }；清档会删 `td_prog`、
 * `td_best`、`td_endless_best`（设置本身保留）。存档读取全部有 try/catch 兜底。
 * 主要流程：启动 loadSettings → applyLowFX/syncSetBtns；open(showSet) 记住来源并显示设置 →
 * 各 toggle 改全局开关并立即 saveSettings → hideSet 按来源回到首页或暂停面板。
 * 修改注意点：新增设置项要同时改读取、写入、按钮同步与 22-boot.js 的绑定；LOW_FX 是设置
 * 选择，真正低画质行为由 applyLowFX 转交，不可混淆。改数值/机制同步 games/td/docs/manual.md；
 * 在 games/td/source 下重跑 `node src/build.js`，测试读 game.html，不直接编辑生成物。不要
 * 随意改清档键名或扩大清档范围，注意旧存档兼容；音效/音乐均是内置 Web Audio，不加外部音频。
 */
/* ================= 设置面板（音效 / 画质 / 清档） ================= */
var LOW_FX = false;    // 低画质（关光效）玩家选择；真正的实现由另一路补丁的 setLowFX 负责
var setFrom = 'start'; // 设置面板来源：'start' 首页 / 'pause' 暂停面板
var clearArm = false;  // 清档二次确认开关
/* 从 localStorage 读取设置（音效/画质/音乐/敌人美术等），启动时调用 */
/* @returns {void} 无返回值；只把通过类型校验的字段应用到当前会话，不写回存储。
 * 读取 `td_settings` JSON：无存档直接返回；JSON 损坏、存储不可用或内容不是对象时异常由
 * catch 吞掉，保留代码里的默认值。每个字段分别检查类型，因此旧版本只保存部分字段也能用，
 * 不会把缺失字段误设为 undefined。fx 对应 LOW_FX=true 表示低画质（关闭发光）。
 * brief 通过 applyUiBrief 立刻刷新文字模式；art 只有命中 ENEMY_ART_LIST 的白名单 key 才
 * 采用，并把 enemyTex 置空以丢弃旧贴图缓存。 */
function loadSettings(){
  try {
    var raw = localStorage.getItem('td_settings');
    if (!raw) return;
    var o = JSON.parse(raw);
    if (o && typeof o.sfx === 'boolean') SFX_ON = o.sfx;
    if (o && typeof o.fx === 'boolean') LOW_FX = o.fx;
    if (o && typeof o.mus === 'boolean') MUSIC_ON = o.mus;
    if (o && typeof o.brief === 'boolean'){ UI_BRIEF = o.brief; applyUiBrief(); }                       /* v8.14 文字详略 */
    if (o && typeof o.art === 'string'){                                                /* v8.11 敌人美术 */
      for (var _ai = 0; _ai < ENEMY_ART_LIST.length; _ai++)
        if (ENEMY_ART_LIST[_ai].key === o.art){ ENEMY_ART = o.art; enemyTex = {}; }
    }
  } catch (e) {}
}
/* 把当前设置写回 localStorage（设置项改动后调用）*/
/* @returns {void} 无返回值；把内存中的 5 项设置序列化覆盖存储，存储失败静默忽略。
 * `fx` 写的是 LOW_FX，`art` 写的是内部 key 而非显示名；格式需与 loadSettings 对应，新增
 * 字段时两边一起改并考虑旧版本是否能忽略它。这里不负责应用画质/音乐，也不清缓存。 */
function saveSettings(){
  try { localStorage.setItem('td_settings', JSON.stringify({ sfx: SFX_ON, fx: LOW_FX, mus: MUSIC_ON, art: ENEMY_ART, brief: UI_BRIEF })); } catch (e) {}
}
/* 在设置面板底部显示一行状态文字（同步各种操作反馈）*/
/* 更新设置面板底部反馈行。
 * @param {string} txt 要显示的提示，空值时显示 '--'
 * @param {string} [color] 文字颜色，缺省用浅青色 '#8ff0ff'
 * @returns {void} 仅写 DOM；元素缺失则静默跳过，不改设置、不保存。
 * @description 这里用 textContent 而非 innerHTML，因此状态文案只按纯文本展示。 */
function setMsg(txt, color){
  var el = document.getElementById('setMsg');
  if (el){ el.textContent = txt || '--'; el.style.color = color || '#8ff0ff'; }
}
/* 同步设置面板各按钮的文案与状态（音效/画质/音乐/文字模式/敌人美术等）*/
/* 按当前全局开关刷新设置面板的按钮文案（纯展示，不切换状态）。
 * @returns {void} 无返回值；分别读取 SFX_ON/LOW_FX/MUSIC_ON/clearArm，写对应按钮文字。
 * @description 清档按钮由 clearArm 决定显示普通文案或二次确认警告；按钮缺失逐个跳过。
 *   文字模式与敌人美术按钮由 showSet 及 22-boot.js 的点击回调同步，不在本函数里。 */
function syncSetBtns(){
  var a = document.getElementById('setSfxBtn');
  if (a) a.textContent = SFX_ON ? '🔊 音效：开' : '🔇 音效：关（已静音）';
  var b = document.getElementById('setFxBtn');
  if (b) b.textContent = LOW_FX ? '🐢 画质：低（关光效）' : '✨ 画质：高（开光效）';
  var m = document.getElementById('setMusBtn');
  if (m) m.textContent = MUSIC_ON ? '🎵 音乐：开' : '🔕 音乐：关';
  var c = document.getElementById('setClearBtn');
  if (c) c.textContent = clearArm ? '⚠️ 再点一次确认清除' : '🗑 清除进度';
}
/* 应用低画质开关：容错调用 setLowFX，补丁未合入时静默跳过不抛错 */
/* 把高/低画质选择交给具体渲染实现。
 * @param {boolean} v true=低画质（关闭发光），false=高画质
 * @returns {void} 不返回是否成功；先调用 setLowFX(v)，没有该函数时尝试写 LOWFX 全局变量，
 *   都没有则什么也不做。两者调用异常都被吞掉，所以设置按钮不会因此卡住。
 * @description 这里只负责转交，不写存储也不同步文案；调用方 saveSettings/toggleFx 负责。 */
function applyLowFX(v){
  // 容错：LOWFX / setLowFX 由另一路补丁提供，未合入或未定义时静默跳过（不抛错、不假设存在）
  if (typeof setLowFX === 'function') { try { setLowFX(v); } catch (e) {} }
  else if (typeof LOWFX !== 'undefined') { try { LOWFX = v; } catch (e) {} }
}
/* 打开设置面板（from='pause' 表示从暂停菜单进来的，返回时要回到暂停面板）*/
/* 打开设置面板并显示最新文案。
 * @param {string} [from] 来源；只有精确等于 'pause' 才标记暂停来源，其它都归一为 'start'
 * @returns {void} 副作用：重置二次清档确认、收起所有弹层后仅显示 #setOv、刷新文字模式
 *   与敌人美术按钮、清空反馈；不改 running/paused，也不写存储。
 * @description hideAll() 之后单独放出设置层，避免设置与其它弹层叠在一起；clearArm=false
 *   保证每次重新打开都必须重新两次点击才能清档。 */
function showSet(from){
  var _bf = document.getElementById('setBriefBtn');                                    /* v8.14 同步文字模式文案 */
  if (_bf) _bf.textContent = '📄 文字模式：' + (UI_BRIEF ? '简易' : '详细');
  var _ab3 = document.getElementById('setArtBtn');                                      /* v8.11 同步美术按钮文案 */
  if (_ab3) _ab3.textContent = '🎨 敌人美术：' + enemyArtName(ENEMY_ART);
  setFrom = (from === 'pause') ? 'pause' : 'start';
  clearArm = false;
  syncSetBtns();
  setMsg('--');
  hideAll();   // 先收起全部面板（含 setOv），下面再单独放出设置面板
  var el = document.getElementById('setOv');
  if (el) tdOvShow(el);   /* 2026-12-26：设置层出现时淡入 */
}
/* 关闭设置面板；从暂停进来的则恢复暂停面板，否则回到首页 */
/* 收起设置面板并按打开来源返回。
 * @returns {void} 无参数无显式返回值；若 setFrom==='pause' 保持暂停并重新显示 #pauseOv，
 *   否则显示 #startOv。最后调用合成音效 SFX.click()。不写存储、不恢复战斗。
 * @description 从暂停进入时设置层盖在暂停层上，关闭只需把暂停层放回；从首页进入则不改变
 *   战场是否运行。若暂停期间用户已改了设置，原 paused 状态仍保持冻结。 */
function hideSet(){
  var el = document.getElementById('setOv');
  if (el) tdOvHide(el);   /* 2026-12-26：设置层淡出；下面同步把要返回的层显示出来并淡入 */
  if (setFrom === 'pause'){
    // 从暂停进来的：保持暂停不动，只把暂停面板放回来
    paused = true;
    var p = document.getElementById('pauseOv');
    if (p) tdOvShow(p);
  } else {
    var s = document.getElementById('startOv');
    if (s) tdOvShow(s);
  }
  SFX.click();
}
/* 切换音效开关并立即存档（设置面板按钮）*/
/* 反转 SFX_ON、保存、刷新按钮与反馈，再播一次点击音效（关闭时是否出声由音效实现处理）。
 * @returns {void} 无可视返回值；写 td_settings 并改全局开关。存储异常在 saveSettings 内吞掉，
 *   因此不会阻止开关生效；本函数不触碰音乐和画质。 */
function toggleSfx(){
  SFX_ON = !SFX_ON;
  saveSettings();
  syncSetBtns();
  setMsg(SFX_ON ? '音效已开启' : '音效已静音', '#7cf5c0');
  SFX.click();
}
/* 切换背景音乐开关：开启就立刻播放、关闭就暂停，并存档 */
/* 反转 MUSIC_ON；为 true 时 bgmPlay()，为 false 时 bgmPause()，随后保存并更新按钮/提示。
 * @returns {void} 不返回值；改全局开关、操作合成 BGM、写 td_settings、播点击音效。
 *   BGM 启停函数自身异常不由本函数捕获；背景音乐不随倍速加快（主循环用真实时间驱动）。 */
function toggleMus(){
  MUSIC_ON = !MUSIC_ON;
  if (MUSIC_ON) bgmPlay(); else bgmPause();
  saveSettings();
  syncSetBtns();
  setMsg(MUSIC_ON ? '背景音乐已开启' : '背景音乐已关闭', '#7cf5c0');
  SFX.click();
}
/* 切换画质（高/低光效）并立即应用与存档 */
/* 反转 LOW_FX（true=低画质，关光效），保存后再经 applyLowFX 应用，并刷新文案反馈。
 * @returns {void} 仅改设置并尽量转交到渲染层；setLowFX 不存在/抛错时静默跳过，
 *   但 LOW_FX 本身仍已改变并存档。不涉及画布尺寸或贴图重画（由实际实现负责）。 */
function toggleFx(){
  LOW_FX = !LOW_FX;
  saveSettings();
  applyLowFX(LOW_FX);
  syncSetBtns();
  setMsg(LOW_FX ? '低画质：已关闭发光特效，帧率更稳' : '高画质：发光特效已开启', '#7cf5c0');
  SFX.click();
}
/* 清空存档：第一次点击只进入二次确认状态，再点一次才真正清除（防误触）*/
/* 「清除进度」按钮的两段式处理。
 * @returns {void} 第一段只把 clearArm 置 true 并提示；第二段把 clearArm 复位，尝试删除
 *   localStorage 的 td_prog、td_best、td_endless_best，并把内存中的 prog 改成只解锁第 1 关
 *   的空档，最后刷新按钮/提示并播金币音效。删除失败被吞掉，没有二次错误提示。
 * @description 防误触：打开设置时 showSet 会把 clearArm 复位；确认后提示「重进游戏生效」，
 *   是因为内存里的成就/天赋/无尽续玩存档等其它状态并非全都在这里重置。这里只清这三个
 *   键，不删 td_settings 或其它存储键，改范围前须核对存档键与清档产品规则。 */
function clearProgress(){
  if (!clearArm){
    clearArm = true;
    syncSetBtns();
    setMsg('再点一次「确认清除」，会清空关卡进度与最高纪录', '#ffb27a');
    SFX.click();
    return;
  }
  clearArm = false;
  try {
    localStorage.removeItem('td_prog');
    localStorage.removeItem('td_best');
    localStorage.removeItem('td_endless_best');
  } catch (e) {}
  prog = { unlocked: 1, best: {} };
  syncSetBtns();
  setMsg('进度已清除（重进游戏生效）', '#ffd76a');
  SFX.coin();
}

