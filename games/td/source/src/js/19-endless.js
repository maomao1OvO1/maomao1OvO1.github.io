/* ══════════════════════════════════════════════════════════════════════════
 * 19-endless.js —— 无尽模式：中途存档、续玩、最佳记录
 *
 * 来源：game.html 第 5990-6129 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 * ══════════════════════════════════════════════════════════════════════════ */

/* 【模块说明（补充）】
 * 用途：无尽模式开关与最佳波次、首页战绩/入口文案、离线「存档码」编码/校验/合并导入、
 * 剪贴板与原生分享封装，以及收起弹层的公共函数 hideAll。本文件不负责无尽开局/续玩的
 * 具体重建流程（在 20-book.js 中）；endless 标志、无尽最高记录由这里维护。
 * 加载顺序：第 19 个；只定义 endless 与函数。启动时由 22-boot.js 的按钮回调间接使用
 * hideAll/renderHome/save*；15-settings.js 关闭设置面板等操作会调用 hideAll；
 * 20-book.js 的开局/选关/续玩/清档/更新公告等大量调用这里的函数。
 * 全局依赖：prog（17-flow.js 的 td_prog 进度）、LEVELS、wave、running、menuPause、
 * loadEndlessSave、saveProg、loadTalents 等；效果音/提示依赖 showTip、SFX 等只出现在别的
 * 文件里。DOM：renderHome 读 #homeStats/#homeEndlessBtn/#homeDailyBtn/#homeHint，
 * hideAll 处理 #startOv/#overOv/#pauseOv/#clearOv/#levelsOv/#setOv/#bookOv/#helpOv/
 * #introOv/#updOv/#verOv、#rotHint、#tutDoneOv，并经 resize() 重排画布；本文件不直接绘 canvas。
 * 本地存储键：`td_endless_best`（无尽最高波次）、`td_best`（普通最高波次）、`td_prog`
 * （存档导入经 saveProg 写回）；首页/选关读取无尽的 `td_endless_save`（键定义在 20-book.js）。
 * 分享码前缀 MTD1，用 base64url 存精简 JSON 并附 4 位十六进制校验和；不联网、无服务器。
 * 主要流程：启动读记录 → renderHome 刷首页；分享 saveEncode→saveDecode→saveImport 只增
 * 不减合并；所有 localStorage/剪贴板访问均有兼容兜底（或明确返回失败）。
 * 修改注意点：存档码和导入合并涉及玩家进度，改字段/正则/校验须兼容已发出的 MTD1 码；
 * 分享内容不要加入账号/网络请求或外部资源。所有音效/BGM 使用已有 Web Audio 合成，不加
 * 外部音频。改规则/数值同步 games/td/docs/manual.md；在 games/td/source 下重跑
 * `node src/build.js`，测试读 game.html，不要编辑生成物。注意本地存储可能被禁用或写满。
 */
/* ================= 无尽模式（localStorage: td_endless_best） ================= */
var endless = false;                              // true = 当前处于无尽模式
/* 无尽模式是否已解锁（通关第 1 关或已打通第 1 关即解锁）*/
/* @returns {boolean} 已解锁返回 true：progress.unlocked 至少为 2（通关第 1 关会解锁第 2 关），
 *   或第 1 关（0 号索引）的最佳纪录 >0。读全局 prog，不写存储。旧档没有 best 时可能依赖
 *   unlocked；调用前 prog 已由 17-flow.js 兜底 best/stars。 */
function endlessUnlocked(){ return prog.unlocked >= 2 || (prog.best[0] || 0) > 0; }
/* 读取无尽模式历史最高波次（localStorage）*/
/* @returns {number} 存储里的最高无尽波次，解析为十进制整数；值为空、非数字或存储报错时 0。
 * 只读不写，不改变当前是否无尽模式；与当前局 wave 无关。 */
function endlessBest(){
  var v = 0;
  try { v = parseInt(localStorage.getItem('td_endless_best') || '0', 10) || 0; } catch (e) { v = 0; }
  return v;
}
/* 无尽模式下若本局波次破纪录则写回存档并返回新纪录（返回 0 表示非无尽或没破纪录）*/
/* @returns {number} 当前应展示的无尽最高波次。非无尽直接返回 0；无尽时取旧纪录与 wave 的
 * 较大值，只有 wave 更大才尝试写 `td_endless_best`（写入失败静默，但返回值仍是较大的 b）。
 * @description 注意：当前实现里「无尽但本局没破纪录」返回的是【已有最高 b】，不一定为 0；
 * 调用方若要看是否新破纪录，应另比旧值（上方旧注释的‘没破纪录返回 0’不准确，保留原文）。
 * 副作用仅可能写本地存储，不重置 wave 或 endless。 */
function saveEndlessBest(){
  if (!endless) return 0;
  var b = endlessBest();
  if (wave > b){
    b = wave;
    try { localStorage.setItem('td_endless_best', String(b)); } catch (e) {}
  }
  return b;
}
/* ===== v5.8 首页战绩（读取本地存档，给主界面"游戏感"） ===== */
/* 刷新首页的战绩条、无尽/每日入口状态与提示，并撤掉启动遮罩标记。
 * @returns {void} 无返回值。DOM 缺失时跳过相应部分；读取存储失败时以 0 兜底。
 * @description ① 读 td_best/td_endless_best（parseInt 防旧数据是字符串/无效值），累加
 *   prog.stars 得总星数，解锁数夹在 LEVELS.length 内；② 用 innerHTML 拼四枚成绩胶囊
 *   （数值来自本地存档，空值显示 —）；③ 检查有没有无尽中途存档，改写首页入口为「继续 N 波」，
 *   并检查每日完成态；④ 根据存档/教学给出提示；⑤ 移除 body.boot，露出主界面。boot 不能加
 *   到 #startOv 上，否则冷启动会先闪一下战斗界面（旧版踩坑已写在下方）。不写存储。 */
function renderHome(){
  var el = document.getElementById('homeStats');
  if (!el) return;
  var best = 0, eBest = 0;
  try { best = parseInt(localStorage.getItem('td_best') || '0', 10) || 0; } catch (e) { best = 0; }
  try { eBest = parseInt(localStorage.getItem('td_endless_best') || '0', 10) || 0; } catch (e) { eBest = 0; }
  var stars = 0;
  if (prog && prog.stars){
    for (var k in prog.stars) if (prog.stars.hasOwnProperty(k)) stars += (prog.stars[k] || 0);
  }
  var unl = (prog && prog.unlocked) ? Math.min(prog.unlocked, LEVELS.length) : 1;
  el.innerHTML =
    '<span class="st">🏆 最高波次 <b>' + (best || '—') + '</b></span>' +
    '<span class="st">♾ 无尽 <b>' + (eBest || '—') + '</b></span>' +
    '<span class="st">🗺 已解锁 <b>' + unl + '/' + LEVELS.length + '</b></span>' +
    '<span class="st">⭐ 星数 <b>' + stars + '/' + (LEVELS.length * 3) + '</b></span>';
  /* v8.18：网格入口写上「当前是什么状态」——无尽有存档就写第几波、每日打过就打勾 */
  var sv = null;
  try { sv = loadEndlessSave(); } catch (e) { sv = null; }
  var eBtn = document.getElementById('homeEndlessBtn');
  if (eBtn) eBtn.innerHTML = '<span class="ti">♾</span><span>'
    + (sv ? ('继续 ' + sv.wave + ' 波') : '无尽') + '</span>';
  var dBtn = document.getElementById('homeDailyBtn');
  if (dBtn) dBtn.innerHTML = '<span class="ti">📅</span><span>'
    + (dailyDoneToday() ? '每日 ✓' : '每日挑战') + '</span>';
  var hint = document.getElementById('homeHint');
  if (hint){
    /* 首页提示优先级：有无尽存档时优先「继续」，其次教学已完成则清空，最后才招呼新手教学。
     * 这里的‘6 波、5 步引导’是历史文案，保留不改；当前教学参数与弱指引见 20-book.js
     * 的 TUTORIAL.waves 和 v9.9 说明，别把文案里的数字当成运行时配置。 */
    if (sv) hint.textContent = '💾 上次的无尽进度还在 · 点「继续 ' + sv.wave + ' 波」接着打';
    else if (prog && prog.tutorialDone) hint.textContent = '';
    else hint.textContent = '🎓 第一次玩？先过一遍新手教学（6 波、5 步引导）';
  }
  /* v9.4：冷启动防闪动的正确做法 —— 主界面 #startOv 照常显示（它本身就盖住底层），
     只把 body 上的 .boot 摘掉，让底下的战斗界面（HUD/战场）露出来。
     v9.3 曾把 .boot 加在 #startOv 上，结果启动那 1 秒主界面不可见 → 露出战斗界面，
     毛毛报「进入游戏会卡一秒这个，才进去主页」。 */
  if (document.body && document.body.classList) document.body.classList.remove('boot');
}
/* ===== v6.8 存档分享：导出成一段码，别人粘贴就能用（纯离线、无服务器） ===== */
/* 计算存档码的短校验和，用来发现复制缺失/手改笔误。
 * @param {string} b64 已编码的 base64url 文本（仅 ASCII）
 * @returns {string} 固定 4 位小写十六进制（16 bit）字符串，左补零
 * @description 逐字符滚动 sum = (sum*31 + 字符码) % 65536，再转十六进制。它是防误改的
 *   简单校验，不是加密，也不是防恶意伪造的签名；足够拦住残缺/改错的分享码。无副作用。 */
function saveChecksum(b64){
  var sum = 0;
  for (var i = 0; i < b64.length; i++) sum = (sum * 31 + b64.charCodeAt(i)) % 65536;
  return ('000' + sum.toString(16)).slice(-4);
}
/* 把关卡进度、星数、成就、天赋等打包编码成一段可分享的存档码（分享按钮用）*/
/* @returns {string} 形如 `MTD1-<base64url>-<4位校验>` 的存档码；编码环境异常（如无 btoa）时
 *   返回空串 ''
 * @description 精简载荷：p 是进度（u=unlocked，b=best，s=stars，t=tutorialDone 简化成
 *   0/1），e=无尽最高，m=普通最高。注意此码只导出这些通关于进度，并不包含当前无尽残局、
 *   星核、天赋、成就或每日奖励等全部存储；上方旧注释中泛称的「成就/天赋等」不代表它们
 *   实际被序列化。JSON 经 btoa 得 base64，去掉 '=' 填充并把 + / 换成 URL 安全的 - _。
 *   只读存储和内存状态，不写存储。 */
function saveEncode(){
  var d = {
    p: { u: (prog && prog.unlocked) || 1,
         b: (prog && prog.best) || {},
         s: (prog && prog.stars) || {},
         t: (prog && prog.tutorialDone) ? 1 : 0 },
    e: parseInt((function(){ try { return localStorage.getItem('td_endless_best') || '0'; } catch (e) { return '0'; } })(), 10) || 0,
    m: parseInt((function(){ try { return localStorage.getItem('td_best') || '0'; } catch (e) { return '0'; } })(), 10) || 0
  };
  var b64 = '';
  try { b64 = btoa(JSON.stringify(d)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); } catch (e) { return ''; }
  return 'MTD1-' + b64 + '-' + saveChecksum(b64);
}
/* 解析玩家粘贴的存档码：从整段文本里抠出码并校验，成功则写回本地进度，返回是否导入成功 */
/* 从一段可能带中文前后缀/换行的文本中解析存档码。
 * @param {string} code 用户粘贴的原文；null/undefined 当作空串
 * @returns {object|null} 校验通过则返回 JSON.parse 后的载荷对象，找不到码、校验不符、
 *   base64 解码或 JSON 解析失败都返回 null。这里只读不修改 prog 或 localStorage（旧注释
 *   的「成功则写回」由包裹它的 saveImport 负责）。
 * @description 先删所有空白，再用非锚定正则找 MTD1-码-4位小写十六进制校验和，以容忍分享原文
 *   的中文前后缀（旧版 ^...$ 导致整段复制被拒绝）。base64url 还原成标准 base64 后核对
 *   saveChecksum 与末尾校验；只取第一处匹配。正则与旧码格式是兼容性接口，别随意收紧。 */
function saveDecode(code){
  code = String(code || '').replace(/\s+/g, '');
  /* v8.27 修毛毛报的「直接粘贴分享原文会提示不可以」：
     分享出去的文本是「【共鸣之塔】我的存档码（…）：\nMTD1-xxx-xxxx」——
     带了中文前后缀。原来这里用 ^...$ 强制整串匹配 → 一带中文就判定格式错误。
     现在改成**从整段文本里把码抠出来**（去掉 ^ 和 $），玩家直接整段复制粘贴也能导入。
     注意仍要求校验和正确：粘贴残缺/被改过的码照样会被拒绝。 */
  var m = code.match(/MTD1-([A-Za-z0-9_-]+)-([0-9a-f]{4})/);
  if (!m) return null;
  var b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
  if (saveChecksum(b64) !== m[2]) return null;                 // 校验和不符 → 拒绝（防粘贴残缺）
  try { return JSON.parse(atob(b64)); } catch (e) { return null; }
}
/* 导入合并：只增不减 —— 别人的存档不会把你的进度拉低 */
/* 解析、合并并保存分享码，返回给玩家看的纯文本结果。
 * @param {string} code 存档码或带前后缀的分享原文
 * @returns {string} 失败时是中文错误说明；成功时是「导入成功！解锁 N 关 · 星数 S · 无尽最高 B 波」
 * @description 合并规则：unlocked 取较大值并封顶关卡数；best/stars 逐关取较大值，不覆盖成
 *   较低值；教学已完成则标记 true；td_best/td_endless_best 也只增不减。随后 saveProg、
 *   renderHome 刷首页。不会导入当前对局、星核、成就或天赋存档。before 对象只在本地算了
 *   旧值但没有被读取（历史遗留诊断量，不参与合并）。存储写入异常被吞，仍会返回成功文案。
 *   修改字段时要考虑缺字段的旧码，新增累积量需明确合并规则并同步文档。 */
function saveImport(code){
  var d = saveDecode(code);
  if (!d || !d.p) return '没找到有效的存档码：整段复制（含前后文字也行）再试一次';
  if (!prog.best) prog.best = {};
  if (!prog.stars) prog.stars = {};
  var before = { u: prog.unlocked || 1, b: 0, s: 0 };
  for (var k in prog.best) if (prog.best[k] > before.b) before.b = prog.best[k];
  for (var k2 in prog.stars) before.s += (prog.stars[k2] || 0);
  if (d.p.u > (prog.unlocked || 1)) prog.unlocked = Math.min(LEVELS.length, d.p.u);
  var kb;
  for (kb in (d.p.b || {})) if ((d.p.b[kb] || 0) > (prog.best[kb] || 0)) prog.best[kb] = d.p.b[kb];
  for (kb in (d.p.s || {})) if ((d.p.s[kb] || 0) > (prog.stars[kb] || 0)) prog.stars[kb] = d.p.s[kb];
  if (d.p.t) prog.tutorialDone = true;
  saveProg();
  try {
    if (d.m > (parseInt(localStorage.getItem('td_best') || '0', 10) || 0)) localStorage.setItem('td_best', String(d.m));
    if (d.e > (parseInt(localStorage.getItem('td_endless_best') || '0', 10) || 0)) localStorage.setItem('td_endless_best', String(d.e));
  } catch (e) {}
  renderHome();
  return '导入成功！解锁 ' + (prog.unlocked || 1) + ' 关 · 星数 ' + (function(){
    var t = 0; for (var k3 in prog.stars) t += (prog.stars[k3] || 0); return t;
  })() + ' · 无尽最高 ' + (function(){ try { return localStorage.getItem('td_endless_best') || 0; } catch (e) { return 0; } })() + ' 波';
}
/* 复制文本到剪贴板：优先走 Android 原生桥，其次用 navigator.clipboard，都不可用返回 false */
/* 尝试把文本复制到系统剪贴板。
 * @param {string} txt 要复制的纯文本（如存档码、分享文案）
 * @returns {boolean} 只要原生桥调用未抛错或浏览器环境提供 clipboard.writeText 就立即返回
 *   true；两者都不可用或调用同步抛错则 false。注意 writeText 是异步 Promise，调用成功
 *   不代表写入最终成功，失败 rejection 也没有在此 catch 处理；返回 true/失败提示可能
 *   早于实际结果。副作用是写剪贴板或调用 Android.copySave。 */
function saveToClipboard(txt){
  try {
    if (window.Android && Android.copySave) { Android.copySave(txt); return true; }
  } catch (e) {}
  try { if (navigator.clipboard) { navigator.clipboard.writeText(txt); return true; } } catch (e) {}
  return false;
}
/* 调起系统分享（Android 原生桥），环境不支持返回 false */
/* @param {string} txt 要分享的整段文本（含存档码、宣传文案）
 * @returns {boolean} 有 window.Android.shareSave 且调用未抛错返回 true；网页无此桥返回
 *   false（不会自动改用 Web Share API）。失败由调用方回退到复制。副作用是打开系统分享。 */
function saveShareText(txt){
  try {
    if (window.Android && Android.shareSave) { Android.shareSave(txt); return true; }
  } catch (e) {}
  return false;
}
/* ============================================================================
 * 弹层显隐过渡助手（2026-12-26 新增）：tdOvShow / tdOvHide
 * 背景：本游戏的 .ov 全屏层（首页/选关/暂停/结算/强化卡/设置/图鉴等）原来只用
 *   classList.add/remove('hidden') 瞬时显示或消失。现在统一经这两个小助手：
 *   · 出现：先移除 hidden，再调用公共 window.MMTransition.fadeIn(el)（加 .mm-fade-in →
 *     播全站 mmFadeIn 0.24s，只动 opacity；减弱动效时不播）。
 *   · 关闭：业务状态照旧由调用方先同步改完，再调 tdOvHide；公共 fadeOut 给层加
 *     .mm-fade-out（opacity 180ms 淡出，同时 pointer-events:none 让旧层立刻不挡点击），
 *     150ms 后回调里才真正加 hidden 并清掉过渡类。
 * 快速重复点击：tdOvSeq 是全局流水号，每次显/隐都把它记在元素 _tdOvToken 上；淡出
 *   计时器到点时若发现元素已经被重新显示（token 变了）就不加 hidden，避免把新打开的面板藏掉。
 *   同时显隐都会调用公共 helper，让公共内部的 token 自增、旧定时器自动作废。
 * 降级：没有 MMTransition（离线单文件 / 脚本被拦）时直接切 hidden，功能与原来完全一样。
 * 注意：这里只改 .ov 的显隐时机，不改 running/paused/buffChoiceOpen 等任何业务状态；
 *   调用仍按原顺序同步执行。延迟只有最多 150ms，且淡出中的层已经不可点。
 * ========================================================================== */
var tdOvSeq = 0;
/* 显示一个 .ov 弹层并播公共淡入；不存在就忽略。 */
function tdOvShow(el){
  if (typeof el === 'string') el = document.getElementById(el);
  if (!el) return;
  tdOvSeq++;
  el._tdOvToken = tdOvSeq;            // 让还没到点的关闭回调作废
  el.classList.remove('hidden');
  var T = window.MMTransition;
  if (T && typeof T.fadeIn === 'function'){
    try { T.fadeIn(el); } catch (e) { /* 过渡失败不影响显示 */ }
  }
}
/* 淡出后再真正隐藏 .ov；after 可选，只在这次隐藏确实生效时调用。 */
function tdOvHide(el, after){
  if (typeof el === 'string') el = document.getElementById(el);
  if (!el){ if (typeof after === 'function') after(); return; }
  var myToken = ++tdOvSeq;
  el._tdOvToken = myToken;
  var finish = function(){
    if (el._tdOvToken !== myToken) return;   // 已被重新打开/又发起新的过渡：过期回调丢弃
    el.classList.add('hidden');
    el.classList.remove('mm-fade-out');      // 下次显示要从干净状态开始淡入
    if (typeof after === 'function') after();
  };
  var T = window.MMTransition;
  if (!T || typeof T.fadeOut !== 'function' || el.classList.contains('hidden')){ finish(); return; }
  try { T.fadeOut(el, finish); } catch (e) { finish(); }
}
/* 收起所有全屏弹层（含结算/暂停/设置/图鉴/开幕提示），并刷新首页战绩、清掉选卡状态 */
/* 关闭下面清单里的弹层、复位菜单冻结与选卡状态，并刷新首页战绩。
 * @returns {void} 无返回值；改动全局 menuPause/banMode，更新多个 DOM class、首页内容、
 *   教学条、竖屏提示，并调用 resize() 重新计算画布/布局。
 * @description 它只处理明确列出的 11 个弹层 id；不直接改 running/paused（由调用方负责），
 *   也不清除 buffOv 等未列入的所有图层。先 refill 首页再隐藏，使设置/图鉴/选关返回时
 *   内容同步。最后隐藏 tutDoneOv，避免教学完成面板残留。 */
function hideAll(){
  hintBar(false); menuPause = false;
  renderHome();   // 每次收起弹窗（含返回首页）时刷新战绩
  setSkipBtnVisible(false); banMode = false;   /* v8.13：隐藏弹层时顺手清掉「选卡/禁卡」状态，避免残留 */
  /* 遍历要收起的弹层 id：匿名回调按 id 查元素，存在就加 hidden 类；缺失的 id 跳过，
   * 不修改页面里未列入此表的其它层（如 buffOv）。 */
  /* 2026-12-26：改用 tdOvHide —— 先淡出（旧层立即 pointer-events:none），150ms 后才 hidden；
   * 调用方的业务状态（running/paused/menuPause 等）仍在这里同步处理，随后若打开新层，
   * tdOvShow 会作废旧层的淡出回调，不会把新层误藏。 */
  ['startOv','overOv','pauseOv','clearOv','levelsOv','setOv','bookOv','helpOv','introOv','updOv','verOv'].forEach(function(id){
    var el = document.getElementById(id); if (el) tdOvHide(el);
  });
  tutBarSync();          /* TUTORIAL_PATCH_V1：教学任务条随模式一起收起 / 放出 */
  var _rhh = document.getElementById('rotHint'); if (_rhh) _rhh.style.display = 'none';   /* v8.23：收起弹层时也收掉竖屏提示 */
  resize();              /* 重新按当前尺寸判定横竖屏（弹层开合会改变可用高度）*/
  var tdo = document.getElementById('tutDoneOv'); if (tdo) tdOvHide(tdo);
}

