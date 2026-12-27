/* ══════════════════════════════════════════════════════════════════════════
 * 14-input.js —— 触屏交互：点选建塔、升级面板、图鉴与角色标签
 *
 * 来源：game.html 第 5359-5669 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】把玩家在主画布上的指针操作翻译成游戏动作：点空格打开建塔面板，点已有塔
 *   打开升级/出售面板，点面板里的按钮完成建房、升级、选精通、普通出售或 5 秒内全额退款；
 *   还提供塔角色标签（徽标、对单/对群星级）给建塔卡和图鉴共用。
 * 【加载顺序 / 被谁调用】第 14 个加载（src/index.html 与 build.js 均为 01→22 顺序），位于
 *   12-draw.js 与 13-hud.js 之后、16-loop.js 等之前。加载时立即取 #sel、注册 cv 的
 *   pointerdown 与 sel 的 click/pointerover/pointermove 监听，并在末尾用 patchMenus() 把
 *   openBuild/openTower 换成带暂停与射程预览的包装版本。运行时由 20-book.js 的开局/退出
 *   流程调用 hideSel() 清场，20-book.js 的图鉴调用 roleBookLineHTML()。玩家点击战场时
 *   才打开面板；16-loop.js 的 syncRefundBtn() 会读取本文件放在 sel 上的状态刷新退款倒计时。
 * 【依赖的 DOM 与画布】#cv 是 01-core.js 取到的主画布（这里是同名全局 cv，2D 绘制由
 *   12-draw.js 做）；#sel 是建塔/升级面板（CSS 负责定位与外观）；按钮动态带 data-mk（塔
 *   元素键）、data-up、data-spec（dmg/rate）、data-refund、data-sell，退款按钮另有动态
 *   id=refundBtn。坐标原点、格宽与逻辑画布宽高来自 OX/OY/CELL/W/H，主画布绘制为逻辑像素。
 * 【依赖的全局变量 / 函数】cx/cy、COLS/ROWS；ELEMS（塔配置）、towerCost、gold、goldAdd、
 *   goldSub、towers（已建塔数组）、grid（'列,行'→塔）、towerAt、isPath、addTower、
 *   recalcResonance、updateHud、upgradeCost、sellValue、statAt、auraBonus、sysLevel、
 *   sysBonus、SYS_NAME、SYS_TIER、twOf、BUFFS、FRESH_TIME；射程预览 pvAt/pvClear/
 *   pvElem/pvLastElem 与 pvAt 写入的 pvOn/pvC/pvR/pvTower；menuPause；技能选目标
 *   skillMode、pickEnemyAt、releaseSkill；提示 showTip、hintOnce、addFloat 与
 *   SFX.panelOpen/panelClose/upgrade/coin；会话开关 running（本文件只读它来拦截点击）。
 * 【面板私有状态】sel.dataset.c / sel.dataset.r 记住候选格；sel._tower 记住当前查看/升级/
 *   出售的塔对象；sel._px / sel._py 记住打开面板时的指针位置（选精通后重开面板沿用）；
 *   sel._refundShown 表示退款按钮是否已渲染。menuPause=true 时 16-loop.js 的 frame() 不推进
 *   战斗（游戏暂停，面板可操作）；射程圈由 pvAt() 设置、hideSel() 调 pvClear() 清空。
 * 【主要流程】① pointerdown：未运行直接忽略；若在技能选目标模式（mark 点敌人、overload 点塔）
 *   优先交给 releaseSkill，随后返回；否则把画布逻辑像素换算成格号，出界或路径格则提示并关闭
 *   面板；已有塔 → openTower，否则 → openBuild。② 包装函数写候选格/塔、冻结战场、设预览。
 *   ③ 面板按钮点击由 sel 的 click 委托识别 btn.dataset，分支执行后统一 hideSel() 收起并解冻。
 *   ④ 悬停/滑动建塔卡时切换预览元素，玩家可直观比较射程圈与路径覆盖。
 * 【修改注意点】改数值/机制须同步 games/td/docs/manual.md，改完重跑 `node src/build.js` 并
 *   用生成的 game.html 跑 test/；不要直接编辑 game.html，也不要加入外部音频资源。改源码
 *   时要保持 OX/OY/CELL 坐标换算与画布逻辑像素一致，指针坐标来自 #cv.getBoundingClientRect()
 *   的 clientX/Y 相减，不乘 DPR（DPR 只影响后备像素，ctx 已缩放回逻辑坐标）。建塔面板用
 *   click 而不是 pointerdown，是为避免在卡牌列表滑动时误建塔；灰显（dis 类或 opacity）不阻止
 *   点击，真正校验仍在按钮分支。ELEMS 字段名、sel 上的私有字段与 data-* 名称被其他模块或
 *   事件委托直接读取，改名前要全仓搜索。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ================= 触屏交互 ================= */
var sel = document.getElementById('sel');
/* 关闭建塔/升级面板：同时解除战场冻结、清掉射程预览并播关闭音效 */
/* hideSel：收起面板并恢复战斗推进；任何状态下调用都会执行，不检查面板是否已隐藏。
 * 无参数、@returns {undefined}。副作用：把 #sel.style.display 设为 none、menuPause=false、
 * pvClear() 清预览、SFX.panelClose() 尝试发声（无音频上下文时静默）。不清 sel._tower/_px/_py。 */
function hideSel(){ sel.style.display = 'none'; menuPause = false; pvClear(); SFX.panelClose(); }
/* 摆放建塔/升级面板的位置：自动躲开候选格（候选在左半屏就贴右，反之贴左），竖屏则贴底限高 */
/* placeMenu：只调整 #sel 的定位/尺寸样式，不改面板内容。
 * @param {number} px 触发面板的指针逻辑像素 X；@param {number} py 指针逻辑像素 Y（本函数实际只用 px 判断左右）。
 * @returns {undefined}。副作用：改写 sel.style 的 transform/width/maxHeight/top/bottom/height/left/right。
 * 先清掉可能残留的 translate 变换；W>H 当作横屏：宽约 46% 画布（给左侧/右侧留出另一半战场与射程圈），
 * 上下各留 6px；px<W*0.5 点击左半边就把面板放右，否则放左。竖屏/正方形走底部抽屉：左右各 4px、
 * 距底 6px、限高 58vh，露出上半屏战场。只做显示选择，不改变任何战斗状态。 */
function placeMenu(px, py){
  /* v7.0 面板改为「侧边栏 + 自动躲开候选格」：
     ①横屏：面板固定贴一侧、占满高度（8 座塔全部可见，不再被裁）；
     ②自动换边：候选格在左半屏 → 面板贴右；在右半屏 → 面板贴左 —— 射程圈永远不被挡住；
     ③竖屏：面板贴底、限高 58vh，上半屏战场照样看得见 */
  /* 【2026-12-27 注】现行 ELEMS 已是 9 座塔（新增机枪），面板遍历全部塔卡并由 CSS 网格自动换行；
     「8 座塔全部可见」是旧版口径，卡片增多时靠 #sel 自身的 max-height + overflow-y 滚动查看。 */
  sel.style.transform = 'none';
  var wide = W > H;
  if (wide){
    sel.style.width = Math.round(W * 0.46) + 'px';
    sel.style.maxHeight = 'none';
    sel.style.top = '6px';
    sel.style.bottom = '6px';
    sel.style.height = 'auto';
    if (px < W * 0.5){                 // 点在左半屏 → 面板靠右
      sel.style.left = 'auto'; sel.style.right = '6px';
    } else {                           // 点在右半屏 → 面板靠左
      sel.style.left = '6px'; sel.style.right = 'auto';
    }
  } else {
    sel.style.width = 'auto';
    sel.style.left = '4px'; sel.style.right = '4px';
    sel.style.top = 'auto'; sel.style.bottom = '6px';
    sel.style.maxHeight = '58vh';
  }
}
/* 生成塔属性的一行文字（伤害/攻速/射程/特殊机制），建塔卡与升级面板共用 */
/* statLine：用 ELEMS 的 1 级基础数据加上简化的每级线性成长，生成新手可读的数值摘要。
 * @param {string} k 塔元素键（须在 ELEMS 中）；@param {number} [lv=1] 要展示的等级。
 * @returns {string} 用 ' · ' 连接的文案：辅助塔写「自身不攻击」，攻击塔写伤害（保留 1 位小数）；
 *   有 rate 的塔把「每隔 rate 秒射一发」换算成「每秒几发」显示；所有塔都写射程（格）；有 chain
 *   的追加链弹目标总数。只读配置、无副作用；不计共鸣/光环/强化卡/天气，伤害用 Math.round(x*10)/10，
 *   射程用 toFixed(1)，所以与 statAt() 的实战属性不是同一口径。 */
function statLine(k, lv){
  lv = lv || 1;
  var d = ELEMS[k], parts = [];
  if (d.aura) parts.push('自身不攻击');
  else parts.push('伤害 ' + Math.round(d.dmg * (1 + (lv - 1) * 0.30) * 10) / 10);
  if (d.rate) parts.push('攻速 ' + (1 / (d.rate / (1 + (lv - 1) * 0.12))).toFixed(2) + '/秒');
  parts.push('射程 ' + (d.range * (1 + (lv - 1) * 0.08)).toFixed(1) + ' 格');
  if (d.chain) parts.push('链弹 ' + d.chain + ' 个');
  return parts.join(' · ');
}
/* ==== ROLES_PATCH_V1 : 炮塔角色标签（建塔面板 + 图鉴共用；字段缺失一律兜底为「—」，绝不出现 undefined）==== */
/* 本段只新增只读辅助函数，不触碰 ELEMS 任何条目与数值（role/soloStar/groupStar 由另一路写入） */
var ROLE_DASH = '\u2014';                       /* 字段缺失占位符 */
var ROLE_COLORS = {                             /* 角色 → 徽标取色（未知角色回落 #bb9cff） */
  '单体': '#ffd76a', '溅射': '#ff9a5a', '持续': '#7cf5c0', '链式': '#8fe4ff',
  '控场': '#b98cff', '光环': '#8ff0ff', '点杀': '#ff7a9a', '范围': '#ffc06a'
};
/* 取某座塔的定位标签（对单/对群/控场…），字段缺失时返回占位符 —— 面板与图鉴的徽标用它 */
/* roleTagOf：读取塔的角色标签并做展示清洗。
 * @param {string} k 塔元素键；@returns {string} 去掉首尾空白/全角空格后最多 4 个字符的标签，
 *   配置缺失、不是字符串或清洗后为空时返回占位符 ROLE_DASH（—）。无副作用；按 UTF-16 长度截断，
 *   4 字上限是为双列建塔卡留出徽标宽度，防止换行撑高卡片。 */
function roleTagOf(k){
  var d = ELEMS[k];
  var r = d ? d.role : null;
  if (typeof r !== 'string') return ROLE_DASH;
  r = r.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
  if (!r) return ROLE_DASH;
  return r.length > 4 ? r.substring(0, 4) : r;  /* 徽标最多 4 字：双列卡片窄，多了会换行 */
}
/* 定位标签对应的徽标颜色（未登记的角色回落成默认蓝）*/
/* roleColorOf：@param {string} k 塔元素键；@returns {string} ROLE_COLORS 中该标签的 #rrggbb 文字色，
 *   未登记角色回落 '#bb9cff'。纯查表、无副作用。 */
function roleColorOf(k){
  var c = ROLE_COLORS[roleTagOf(k)];
  return c || '#bb9cff';
}
function roleBgOf(k){                           /* 由徽标色生成 16% 半透明底色 */
  /* roleBgOf：@param {string} k 塔元素键；@returns {string} 由徽标色换算的 rgba(...,0.16) 淡底色；
   * 只有标准 7 字符 '#rrggbb' 才拆分十六进制三通道，其它格式回退半透明紫。纯计算、无副作用。 */
  var c = roleColorOf(k);
  if (c.charAt(0) === '#' && c.length === 7){
    return 'rgba(' + parseInt(c.substr(1, 2), 16) + ',' + parseInt(c.substr(3, 2), 16)
      + ',' + parseInt(c.substr(5, 2), 16) + ',0.16)';
  }
  return 'rgba(150,130,220,.18)';
}
function starValOf(v){                          /* 仅 1..5 的有限数字有效，其余返回 -1（→ 显示「—」） */
  /* starValOf：@param {*} v 原始星级值；@returns {number} 四舍五入并限制在 1~5 的整数，或 -1。
   * 非 number、NaN/Infinity、以及取整后越界（含 0，代表暂不评星）都用 -1 表示无法显示；无副作用。 */
  if (typeof v !== 'number' || !isFinite(v)) return -1;
  v = Math.round(v);
  return (v < 1 || v > 5) ? -1 : v;
}
function starTxtOf(v, onColor){                 /* 5 格星级条：实心 ★ 用 onColor，空星 ☆ 用暗灰蓝 */
  /* starTxtOf：把星级画成 5 个内联着色的星字符。
   * @param {*} v 星级（按 starValOf 规则清洗）；@param {string} onColor 实心星的 CSS 颜色。
   * @returns {string} 无效星级返回单个灰色「—」的 span；有效则固定 5 个 span（前 n 个 ★、其余 ☆）。
   * 纯拼接 HTML 字符串，无 DOM 副作用；onColor 会原样写入 style，只应传可信颜色常量。 */
  var n = starValOf(v), i, h = '';
  if (n < 0) return '<span style="color:rgba(180,170,215,.35);">' + ROLE_DASH + '</span>';
  for (i = 0; i < 5; i++){
    h += '<span style="color:' + (i < n ? onColor : 'rgba(180,170,215,.35)') + ';">'
      + (i < n ? '\u2605' : '\u2606') + '</span>';
  }
  return h;
}
function roleRowHTML(k){                        /* 面板用：徽标 + 对单/对群星级，强制单行不撑高 */
  /* roleRowHTML：生成建塔卡/升级面板里的一行角色信息。
   * @param {string} k 塔元素键；@returns {string} HTML：浅底色、彩色描边的定位徽标，后接「对单」
   *   金色星级与「对群」蓝色星级。ELEMS 缺项时用空对象再由 starTxtOf 显示占位符。纯字符串拼接、
   *   无副作用；对单/对群字段是 soloStar/groupStar，0 或缺失都显示「—」。内联样式保证单行不撑高卡片。 */
  var d = ELEMS[k] || {};
  /* class="cr" 只是语义钩子；全部样式内联，不依赖 style 段（卡片网格/字号由主线调整） */
  return '<div class="cr" style="display:flex;align-items:center;gap:4px;margin-top:2px;font-size:10.5px;'
    + 'line-height:1.3;white-space:nowrap;overflow:hidden;">'
    + '<span style="flex:0 0 auto;font-size:10.5px;line-height:1.3;padding:0 5px;border-radius:6px;'
    + 'border:1px solid ' + roleColorOf(k) + ';background:' + roleBgOf(k) + ';color:' + roleColorOf(k) + ';">'
    + roleTagOf(k) + '</span>'
    + '<span style="font-size:10.5px;line-height:1.3;color:#bb9cff;white-space:nowrap;overflow:hidden;">'
    + '对单 ' + starTxtOf(d.soloStar, '#ffd76a') + '\u3000对群 ' + starTxtOf(d.groupStar, '#8fe4ff')
    + '</span></div>';
}
function roleBookLineHTML(k){                   /* 图鉴用：与既有行同字号同配色的「角色」行 */
  /* roleBookLineHTML：生成图鉴炮塔页的「角色：… · 对单 … · 对群 …」一行。
   * @param {string} k 塔元素键；@returns {string} 沿用图鉴既有 12.5px 字号与紫色主文案的 HTML 字符串。
   * 复用 roleTagOf/roleColorOf/starTxtOf，缺字段安全回退；纯字符串、无副作用。20-book.js 遍历炮塔时调用。 */
  var d = ELEMS[k] || {};
  return '<div style="font-size:12.5px;color:#bb9cff;">角色：'
    + '<b style="color:' + roleColorOf(k) + ';">' + roleTagOf(k) + '</b>'
    + ' · 对单 ' + starTxtOf(d.soloStar, '#ffd76a')
    + ' · 对群 ' + starTxtOf(d.groupStar, '#8fe4ff') + '</div>';
}

/* 生成建塔面板里一张塔卡的 HTML（图标、造价、定位、简介），金币不够时置灰 */
/* buildCard：为一座可选塔生成整个按钮的 HTML 片段。
 * @param {string} k 塔元素键（来自 Object.keys(ELEMS)）。
 * @returns {string} 带 data-mk=k 的 button：图标/名称/实时造价、角色行、Lv1 属性串、机制简介
 *   （d.fx，缺省空）及固定升级说明。副作用：读取当前 gold 与 towerCost(k) 动态造价，不修改状态；
 *   gold<cost 时仅附加 dis 类做灰显，不写 disabled —— 点击仍会进入 addTower，由它返回 false 后再提示
 *   「金币不足」。卡片内升级说明是面向玩家的固定文案，实际逐级数值仍由 statAt/elemAt 决定。 */
function buildCard(k){
  var d = ELEMS[k], cost = towerCost(k), dis = gold < cost;
  return '<button class="card' + (dis ? ' dis' : '') + '" data-mk="' + k + '">'
    + '<div class="ch"><span class="ci">' + d.icon + '</span><span>' + d.name + '塔</span>'
    + '<span class="cp">' + cost + ' 金</span></div>'
    + roleRowHTML(k)
    + '<div class="cs">' + statLine(k, 1) + '</div>'
    + '<div class="ce">' + (d.fx || '') + '</div>'
    + '<div class="cu">升级 +30% 伤害 / +12% 攻速 / +8% 射程</div>'
    + '</button>';
}
/* 打开建塔面板：列出现有全部塔卡并暂停战场（点空格子时调用）*/
/* openBuild（原始实现；加载尾部被 patchMenus 包装成全局 openBuild）。
 * @param {number} c 候选格列号；@param {number} r 候选格行号；@param {number} px 指针逻辑像素 X；
 * @param {number} py 指针逻辑像素 Y。@returns {undefined}。
 * 副作用：遍历 ELEMS 的全部键（含后续新增的塔）拼卡并整体重写 sel.innerHTML；把 sel._refundShown
 * 复位为 false（建塔面板没有退款按钮）；显示 #sel 并 placeMenu(px,py)，SFX.panelOpen() 发声。
 * 原始函数自己既不设置 menuPause、也不写 dataset.c/r / 射程预览——这些由末尾 patchMenus 的包装层完成；
 * 本函数也不校验金币、路径、占用或裂隙；调用前的 pointerdown 只检查边界、非路径与是否已有塔，
 * 并未在点击分支里检查裂隙。 */
function openBuild(c, r, px, py){
  var keys = Object.keys(ELEMS), html = '<div class="t">⏸ 已暂停 · 选择塔 · 可上下滑动查看全部</div><div class="cards">';
  for (var i = 0; i < keys.length; i++) html += buildCard(keys[i]);
  html += '</div>';
  sel.innerHTML = html;
  sel._refundShown = false;
  sel.style.display = 'block'; placeMenu(px, py);
  SFX.panelOpen();
}
/* 打开已有塔的面板：显示当前属性与升级后的属性对比、共鸣标签、升级/出售/全额退款按钮 */
/* openTower（原始实现；加载尾部被 patchMenus 包装成全局 openTower）。
 * @param {object} t 已建塔对象（ELEMS 键 elem、等级 lv、坐标 c/r、res、fresh、paid 等字段）；
 * @param {number} px 触发面板的指针逻辑像素 X；@param {number} py 指针逻辑像素 Y。
 * @returns {undefined}。副作用：可能 hintOnce('tower',…) 首次显示操作引导；重写 sel.innerHTML 并保存
 * sel._px/_py、sel._refundShown，显示 #sel 并 placeMenu(px,py)。不直接改塔或金币（升级/出售都在
 * click 回调里）；不播 panelOpen 音。包装层还负责记 sel._tower、置 menuPause=true 与设置射程预览。 */
function openTower(t, px, py){
  hintOnce('tower', '这里能升级、也能出售 —— 升到 Lv3 还会出现【精通分支】');
  var d = ELEMS[t.elem], uc = upgradeCost(t), sv = sellValue(t);
  var res = (t.res && t.res.tags.length) ? ('<div class="t" style="color:#8ff0ff">共鸣 ' + t.res.tags.join('·') + '</div>') : '';
  var cur = statAt(t, t.lv), nxt = statAt(t, t.lv + 1);
  var au = auraBonus(t);
  /* 当前属性行：statAt 已把等级、共鸣、光环、体系与强化卡算全，所以伤害/射程直接读；
   * cur.rate 是「两发之间的间隔秒数」（含所有攻速倍率），取倒数才是玩家习惯的每秒发射次数。
   * 辅助塔不攻击，改显示它自己当前等级给相邻塔的伤害/攻速光环百分比（按每级 +40% 等级成长和
   * BUFFS.aura 的总倍率）；这部分是「它给别人多少」，不同于下面 au 的「它吃到别人多少」。 */
  var curTxt = d.aura
    ? ('光环：相邻塔伤害 +' + Math.round(d.auraDmg * (1 + (t.lv - 1) * 0.4) * (BUFFS.aura || 1) * 100) + '% · 攻速 +' + Math.round(d.auraRate * (1 + (t.lv - 1) * 0.4) * (BUFFS.aura || 1) * 100) + '%')
    : ('伤害 ' + cur.dmg.toFixed(1) + ' · 攻速 ' + (1 / cur.rate).toFixed(2) + '/秒 · 射程 ' + cur.range.toFixed(1) + ' 格');
  var nxtTxt = (t.lv >= 6)
    ? '已达最高等级 Lv6'
    : (d.aura
        ? ('下一级光环：伤害 +' + Math.round(d.auraDmg * (1 + t.lv * 0.4) * (BUFFS.aura || 1) * 100) + '% · 攻速 +' + Math.round(d.auraRate * (1 + t.lv * 0.4) * (BUFFS.aura || 1) * 100) + '%')
        : ('下一级：伤害 ' + nxt.dmg.toFixed(1) + '（+' + Math.round((nxt.dmg / (cur.dmg || 1) - 1) * 100) + '%）· 攻速 ' + (1 / nxt.rate).toFixed(2) + '/秒（+' + Math.round((cur.rate / nxt.rate - 1) * 100) + '%）· 射程 ' + nxt.range.toFixed(1)));
  /* 等级上限定为 Lv6：已满级明确写「已达最高等级 Lv6」，没满级才展示下一级 statAt 对比。
   * 伤害提升率用 (下一级/当前 - 1)；攻速是间隔的倒数，所以用 当前间隔/下一级间隔 - 1 才是正的增长比例；
   * cur.dmg 为 0 时用 1 兜底防除零（攻击塔正常不为 0）。 nxtTxt 只是显示文案，不写回塔。 */
  var buffTxt = (au.dmg || au.rate) ? ('<div class="ce">辅助光环生效中：伤害 +' + Math.round(au.dmg * 100) + '% · 攻速 +' + Math.round(au.rate * 100) + '%</div>') : '';
  /* buffTxt：来自 auraBonus(t) 的「相邻辅助塔给本塔」的相加结果；数量为 0 时整行不显示，
   * 非 0 用 Math.round(×100) 转成整数百分比提示（静默天气下 auraBonus 直接返回 0/0）。 */
  var upLine = d.upName ? ('<div class="ce" style="margin:2px 0 0">📈 专属成长（每级）：' + d.upName + '</div>') : '';
  var sysTxt = '';
  if (d.sys){
    /* 体系信息：d.sys 是塔所属的 solo/group/ctrl/support 之一。sysLevel 统计全场同体系塔的等级总和，
     * sysBonus 是当前已达档位的加成系数；SYS_TIER 的档位按 lv 从小到大排，找第一个「当前总等级还没到」
     * 的档位作为下一档（sl < tirs[ti2].lv），显示还差几级及届时百分比；全部达到则写「已满档」。 */
    var sl = sysLevel(d.sys), sb = sysBonus(d.sys), nextT = null, tirs = SYS_TIER[d.sys] || [];
    for (var ti2 = 0; ti2 < tirs.length; ti2++) if (sl < tirs[ti2].lv){ nextT = tirs[ti2]; break; }
    sysTxt = '<div class="cs" style="margin:2px 0 0">🏷 ' + SYS_NAME[d.sys] + ' 总 Lv ' + sl +
             '（当前 +' + Math.round(sb * 100) + '%' + (nextT ? ' · 还需 ' + (nextT.lv - sl) + ' 级 → +' + Math.round(nextT.bonus * 100) + '%' : ' · 已满档') + '）</div>';
  }
  /* ===== v7.10（毛毛需求）：点开已放置的塔就能看到「一下打多少」——每发伤害 / 暴击伤害 / 单体 DPS =====
     cur.dmg 取自 statAt（已含等级 / 共鸣 / 光环 / 体系 / 强化卡的全部加成），
     暴击倍率 2.5 与 hitEnemy 里的 (crit ? 2.5 : 1) 保持同源，暴击率也按 hitEnemy 的口径合计 */
  var twB = twOf(t.elem);
  /* 面板口径补充说明（只讲现状，不改算法）：下方 critRate 只把 BUFFS.crit、共鸣的 critAdd、
   * 专属强化的 crit 三项相加后夹到 1，用于「大概暴击率」提示；实战 hitEnemy 还会计入随机词条、
   * 物理天气、目标被减速时的冰套装等来源，且狙击套装的暴击倍率是 3.2 而面板固定按 CRIT_X=2.5 展示。
   * dps=cur.dmg/cur.rate 是「不算暴击期望、只打一个目标且不考虑溅射/链弹」的理论每秒伤害，
   * 不是面板保证的实际输出；critHit 也只是 perHit×2.5 的普通暴击示例。 */
  var critRate = (BUFFS.crit || 0) + ((t.res && t.res.critAdd) || 0) + ((twB && twB.crit) || 0);
  if (critRate > 1) critRate = 1;
  var CRIT_X = 2.5;
  var dmgBox = '';
  if (!d.aura){                                   /* 辅助塔不攻击，伤害行换成光环行（已有） */
    var perHit = cur.dmg, critHit = perHit * CRIT_X, dps = perHit / (cur.rate || 1);
    dmgBox = '<div class="ce" style="margin:3px 0 0;padding:4px 7px;border-radius:9px;'
      + 'background:rgba(255,196,94,.10);border:1px solid rgba(255,200,110,.32);line-height:1.6;">'
      + '💥 每发 <b style="color:#ffd76a;font-size:13px">' + perHit.toFixed(1) + '</b>'
      + '\u3000⚡ 暴击 <b style="color:#ff9a6a;font-size:13px">' + critHit.toFixed(1) + '</b>'
      + (critRate > 0 ? '<span style="color:#a894d8">（' + Math.round(critRate * 100) + '% ×' + CRIT_X + '）</span>'
                      : '<span style="color:#8f83b5">（暂无暴击率）</span>')
      + '<br>📊 <span style="color:#a894d8">单体 DPS</span> <b style="color:#8ff0ff">' + dps.toFixed(1) + '</b>/秒'
      + '</div>';
  }
  /* ===== v8.2 面板新增：随机词条 + 精通分支（互斥，Lv3 解锁）===== */
  /* 随机词条简介：塔建成时由 rollAffix 写入 t.affix（name/desc 等）；没词条就不显示这段。 */
  var affixHtml = t.affix
    ? ('<div class="ce" style="margin:3px 0 0;padding:3px 7px;border-radius:8px;background:rgba(185,140,255,.12);'
       + 'border:1px solid rgba(185,140,255,.35)">✨ 词条：<b style="color:#c9a4ff">' + t.affix.name + '</b>（' + t.affix.desc + '）</div>')
    : '';
  var specHtml = '';
  /* 精通分支只给攻击塔（!d.aura）：Lv3 前显示解锁提示；到达 Lv3 且尚未选择时给 data-spec="dmg"/"rate"
   * 两个按钮；已选后只读显示所选条目。具体伤害 +40% / 攻速 +35% 的乘区由 06-upgrades.js 的 statAt 读取
   * t.spec 实现，按钮本身只负责把选择传回。一旦 t.spec 有值，点击回调的 !t.spec 判断就不再通过，
   * 所以是互斥且不可改的。辅助塔不攻击，不显示这条分支。 */
  if (!d.aura){
    if (t.lv < 3){
      specHtml = '<div class="ce" style="margin:3px 0 0;color:#8f83b5">🔀 精通分支：升到 Lv3 解锁（伤害 / 攻速 二选一，互斥）</div>';
    } else if (!t.spec){
      specHtml = '<div class="ce" style="margin:3px 0 0;color:#ffd76a">🔀 选择精通分支（<b>互斥</b>，选定不可改）</div>'
        + '<div class="row" style="margin-top:4px">'
        + '<button data-spec="dmg" style="padding:8px">🔥 强化弹头<br><span style="font-size:11px;color:#bb9cff">伤害 +40%</span></button>'
        + '<button data-spec="rate" style="padding:8px">⚡ 超载循环<br><span style="font-size:11px;color:#bb9cff">攻速 +35%</span></button>'
        + '</div>';
    } else {
      specHtml = '<div class="ce" style="margin:3px 0 0;color:#8ff0ff">🔀 精通：' +
        (t.spec === 'dmg' ? '🔥 强化弹头（伤害 +40%）' : '⚡ 超载循环（攻速 +35%）') + '</div>';
    }
  }
  sel._px = px; sel._py = py;
  /* 下面把上面准备好的各段拼成一整张面板并写入 #sel：共鸣标签 → 每级专属成长 → 体系档位 →
   * 当前属性/伤害估算 → 随机词条 → 精通 → 辅助光环 → 下一级预览 → 升级/出售按钮 → 悔棋全退按钮。
   * 升级按钮在金币不足或 Lv6 时只把 opacity 调到 .38（视觉提示，按钮仍可点，click 分支会再校验）；
   * 出售金额取 sellValue(t)（累计投入的 60%）。全额退款按钮只在 t.fresh>0 的 5 秒窗口内出现，
   * 倒计时显示 Math.ceil(t.fresh) 秒；注意这里加号后的金额显示的是 ELEMS[t.elem].cost，
   * 而点击退款分支实际退的是 t.paid（建塔实付，动态造价时两者可能不同），本任务只记录不改口径。 */
  sel.innerHTML = '<div class="t">⏸ ' + d.icon + ' ' + d.name + ' Lv' + t.lv + '</div>' + res + upLine + sysTxt
    + '<div class="cs" style="margin:2px 0 3px">' + curTxt + '</div>'
    + dmgBox
    + affixHtml
    + specHtml
    + buffTxt
    + '<div class="cu" style="margin-bottom:6px">' + nxtTxt + '</div>'
    + '<div class="row">'
    + '<button data-up="1"' + (gold < uc || t.lv >= 6 ? ' style="opacity:.38"' : '') + '>升级<br><span style="color:#ffd76a">' + uc + '</span></button>'
    + '<button class="sell" data-sell="1">出售<br><span style="color:#ffb0b0">+' + sv + '</span></button>'
    + '</div>'
    + (t.fresh > 0
        ? ('<div class="row" style="margin-top:6px"><button class="refund" id="refundBtn" data-refund="1">↩ 全额退款（' + Math.ceil(t.fresh) + ' 秒）<br><span style="color:#ffe6a6">+' + d.cost + '</span></button></div>')
        : '');
  sel._refundShown = (t.fresh > 0);
  sel.style.display = 'block'; placeMenu(px, py);
}
/* #cv 的 pointerdown 处理器：触屏/鼠标/触控笔统一用 Pointer Events，收到按下即处理。
 * @param {PointerEvent} ev 浏览器指针事件，读取 clientX/clientY；@returns {undefined}。
 * 副作用：可能调 releaseSkill 释放技能（扣技能冷却）、showTip、hideSel、openTower/openBuild，
 * 后者会重写面板并冻结战场或设置预览；本回调自身不移动敌人也不改金币。
 * 步骤：① 非运行态（主界面、结算等）直接返回；② 用 #cv 的包围盒把视口坐标换算成 #cv 内逻辑像素
 * px/py；③ 若 skillMode 是 'mark' 或 'overload'，这是技能等待选目标，优先于建塔/查看：
 * mark 用 pickEnemyAt 在 52 像素容差内找最近的存活敌人，overload 按格号找已有塔，点到则 releaseSkill
 * 并返回，没点到只提示不关技能；④ 普通点击把 px/py 按 (px-OX)/CELL 向下取整成格号（与 cx/cy 的
 * 格子中心互为逆运算）；出界即藏面板，路径格提示不能建塔；⑤ 有塔读/升级面板，否则建塔面板。
 * 注意坐标未乘 DPR：resize() 已把 ctx 逻辑坐标缩放，canvas 的 CSS 尺寸也等于 W×H。 */
cv.addEventListener('pointerdown', function(ev){
  if (!running) return;
  var rect = cv.getBoundingClientRect();
  var px = ev.clientX - rect.left, py = ev.clientY - rect.top;
  /* v8.5：技能目标选择模式（点敌人 / 点塔），优先于建塔与查看 */
  if (skillMode === 'mark'){
    /* 标记技能目标模式：52px 命中窗口比手指落点宽松，便于在手机上点到移动中的小怪；
     * 点空只给提示并保持 skillMode（由技能按钮取消），避免误触建塔。 */
    var tgt = pickEnemyAt(px, py, 52);
    if (tgt) releaseSkill('mark', tgt);
    else showTip('没点到敌人 —— 再点一次它，或点技能按钮取消');
    return;
  }
  if (skillMode === 'overload'){
    /* 过载技能目标模式：塔不移动，直接把点击像素换算为格号再 towerAt；越界时 towerAt 查不到返回 null，
     * 会落到提示分支。成功/失败都由 releaseSkill 自己清 skillMode 或由玩家点技能按钮取消。 */
    var c0 = Math.floor((px - OX) / CELL), r0 = Math.floor((py - OY) / CELL);
    var t0 = towerAt(c0, r0);
    if (t0) releaseSkill('overload', t0);
    else showTip('没点到塔 —— 点一座已建好的塔，或点技能按钮取消');
    return;
  }
  var c = Math.floor((px - OX) / CELL), r = Math.floor((py - OY) / CELL);
  /* 普通模式下只允许落在地图网格内且非敌人路径的格子：点顶部/留白会关闭面板；路径格提示后关闭。 */
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS){ hideSel(); return; }
  if (isPath(c, r)){ showTip('路径上不能建塔'); hideSel(); return; }
  var t = towerAt(c, r);
  if (t) openTower(t, px, py); else openBuild(c, r, px, py);
});
sel.addEventListener('click', function(ev){      /* v7.1：由 pointerdown 改 click —— 手指按下即触发会导致「想滑动列表却直接建塔」，改 click 后滑动不误触 */
  /* #sel 的点击事件委托处理器（事件代理：监听父容器，再按 data-* 判断被点中的按钮）。
   * @param {MouseEvent} ev 点击事件；@returns {undefined}。
   * 副作用：可能扣金币、给塔升级/写 spec、从 towers 与 grid 删除塔、退款/出售加金币、刷新共鸣与 HUD，
   * 播 SFX，飘字/提示，重写面板；只要识别到 button（无论分支是否实际成功）最后都会 hideSel()
   * 隐藏面板、解除 menuPause、清射程预览。ev.stopPropagation() 阻止冒泡到其他容器监听器。
   * 识别不到 button 时直接 return，不关面板。 */
  ev.stopPropagation();
  var b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
  if (!b) return;
  if (b.dataset.mk){
    /* 建塔卡：dataset 的值都是字符串，用位或 0 截成整数格号（'12'|0 → 12）。addTower 自己检查金币，
     * 返回 false 只按金币不足提示；成功则记住本次塔型供下一张建塔预览沿用，并提示相邻不同元素可共鸣。 */
    var cm = sel.dataset.c | 0, rm = sel.dataset.r | 0;
    if (!addTower(cm, rm, b.dataset.mk)) showTip('金币不足');
    else { pvLastElem = b.dataset.mk; showTip('已建造 · 相邻不同元素会共鸣'); }
  } else if (b.dataset.up){
    /* 升级：再次校验塔存在、金币足够且未满 Lv6（灰显可能让玩家仍点到）。成功后 goldSub 扣费、
     * lv 加 1、重算整盘共鸣与体系缓存（recalcResonance 内部负责）、刷 HUD，刷新塔属性由 statAt 读取 lv。 */
    var t2 = sel._tower;
    if (t2){
      var uc = upgradeCost(t2);
      if (gold >= uc && t2.lv < 6){
        goldSub(uc); t2.lv++; SFX.upgrade();
        recalcResonance(); updateHud(); showTip('升级到 Lv' + t2.lv);
      } else showTip('金币不足或已满级');
    }
  } else if (b.dataset.spec){
    /* v8.2：Lv3 起选精通分支（互斥） */
    /* 精通只能选择一次：必须 t.lv>=3 且 t.spec 为空。赋值 'dmg' 或 'rate' 后，statAt 会把
     * 伤害×1.40 或攻速×1.35 计入该塔；这里调用 recalcResonance 刷新缓存/共鸣，并飘字告诉玩家选了哪条。 */
    var t5 = sel._tower;
    if (t5 && t5.lv >= 3 && !t5.spec){
      t5.spec = b.dataset.spec;
      hintOnce('spec', '精通分支是互斥的选完不能改 —— 所以它给的加成比普通升级狠'  );
      recalcResonance(); updateHud(); SFX.upgrade();
      addFloat(cx(t5.c), cy(t5.r) - CELL * 0.4,
        (t5.spec === 'dmg' ? '精通：伤害 +40%' : '精通：攻速 +35%'), '#ffd76a');
      showTip('精通分支已选定（互斥，不可更改）');
      /* 选择精通后重开面板，是要让玩家看到刷新后的只读精通结果。旧代码没有在这里 return，
       * 于是继续落到事件处理器末尾的 hideSel()，面板刚重开就被关掉，玩家看不到精通是否生效。
       * 根因是「刷新面板」与「点击后统一收面板」的顺序冲突；return 直接结束本次点击处理，
       * 保留 menuPause=true 与已刷新的只读面板，由玩家自己点空白/路径关掉（hideSel 仍会解除冻结）。 */
      openTower(t5, sel._px || 30, sel._py || 30);
      return;
    }
  } else if (b.dataset.refund){
    // 建塔悔棋：5 秒内全额退款（普通出售只有 60%）
    /* 悔棋全额退款分支：先从 towers 找到并删掉当前塔、清 grid 键，再按 t4.fresh 判断是否仍在窗口内。
     * fresh 由 16-loop.js 每帧递减（面板冻结战斗时仍走秒，只有全局 paused 才冻结），因此即使点到了
     * 旧的退款按钮，窗口已过也会退化到残值出售并如实提示。窗口内 fBack 优先用建塔实付 t4.paid，
     * 缺失时回退基础造价；这退的是建塔款（升级花费不在此列）。残余价值用 sellValue(t4) 计算。 */
    var t4 = sel._tower;
    if (t4){
      var fIdx = towers.indexOf(t4);
      if (fIdx >= 0) towers.splice(fIdx, 1);
      delete grid[t4.c + ',' + t4.r];
      if (t4.fresh > 0){
        /* 全额退款：加回建塔实付、金币音效、塔位上方飘退款金额与底部提示；否则按 60% 残值退。 */
        var fBack = t4.paid || ELEMS[t4.elem].cost;
        goldAdd(fBack); SFX.coin();
        addFloat(cx(t4.c), cy(t4.r) - CELL * 0.4, '↩ 全额退款 +' + fBack, '#ffd76a');
        showTip('悔棋成功 · 全额退回 ' + fBack + ' 金币');
      } else {
        var fSv = sellValue(t4);
        goldAdd(fSv); SFX.coin();
        showTip('悔棋时间已过 · 按残值 ' + fSv + ' 金币出售');
      }
      sel._refundShown = false;
      recalcResonance(); updateHud();
    }
  } else if (b.dataset.sell){
    /* 普通出售：不受 5 秒窗口限制都能卖；sellValue 返回累计建塔与升级投入的 60%（四舍五入），
     * 加钱后从数组和格子索引删塔。首次使用会 hintOnce 提醒悔棋规则；删除后重算共鸣、刷 HUD。 */
    hintOnce('sell', '刚建的塔 5 秒内卖是全额退款，过了 5 秒只退六成');
    var t3 = sel._tower;
    if (t3){
      goldAdd(sellValue(t3)); SFX.coin();
      towers.splice(towers.indexOf(t3), 1);
      delete grid[t3.c + ',' + t3.r];
      recalcResonance(); updateHud(); showTip('已出售');
    }
  }
  /* 所有识别出的按钮分支到此统一收面板：隐藏 #sel、menuPause=false、清预览、播关闭音；即使升级因
   * 金币不足失败或精通校验未通过也会关闭（建塔成功则玩家可继续打，想再加塔再点空地）。 */
  hideSel();
});
/* patchMenus：立即调用的函数表达式（IIFE：定义后马上执行一次）——加载本文件时就运行。
 * 无参数、无返回值；先用闭包（闭包＝内部函数记住外层局部变量的能力）保存原始 openBuild/openTower
 * 到 ob/ot，再把全局 openBuild/openTower 重新赋值为带冻结与预览的包装函数。这样 16-loop 等已经
 * 按名字调用全局函数的模块会自动用到新版本，不用改它们的调用处；闭包里的 ob/ot 保证原实现仍可见。 */
/* 触屏误触保护：修「手机竖屏点空地，刚点一下就自动扣钱建了塔 / 点塔被自动升级或出售」。
 * 根因：地图在 pointerdown 时立刻打开 #sel；竖屏的底部抽屉正好出现在手指下方，同一次触摸
 * 抬手后浏览器补发的兼容 click 会命中刚出现的塔卡或升级/出售按钮。桌面面板在另一侧通常不中招。
 * 做法：本次手势还没 pointerup 前让面板暂不接收指针事件；pointerup 后下一个宏任务才恢复，
 * 所以同一个手势的 click 一定被挡掉，玩家下一次真实点击又能正常选塔/升级（不是靠固定延时，
 * 长按也不会漏；另设 5 秒兜底，避免极端情况下丢 pointerup 使面板一直不可点）。 */
function shieldPanelFromTap(){
  sel.style.pointerEvents = 'none';
  var released = false, fallback = 0;
  function release(){
    if (released) return; released = true;
    window.removeEventListener('pointerup', release, true);
    window.removeEventListener('pointercancel', release, true);
    clearTimeout(fallback);
    setTimeout(function(){ sel.style.pointerEvents = ''; }, 0);
  }
  window.addEventListener('pointerup', release, true);
  window.addEventListener('pointercancel', release, true);
  fallback = setTimeout(release, 5000);
}
(function patchMenus(){
  var ob = openBuild, ot = openTower;
  /* 包装后的 openBuild：在原始建房面板外补齐共享状态。
   * @param {number} c 候选列；@param {number} r 候选行；@param {number} px/py 指针逻辑像素坐标。
   * @returns {undefined}。副作用：写 sel.dataset.c/r；置 menuPause=true 冻结战场；pvAt(c,r,pvLastElem,null)
   * 预览上次选择/默认 fire 的塔射程（pvLastElem 由建房成功或悬停卡牌更新）；再调原始 ob 填卡与显示，
   * 最后再 placeMenu 一次确保位置正确。 */
  openBuild = function(c, r, px, py){
    sel.dataset.c = c; sel.dataset.r = r; menuPause = true;
    pvAt(c, r, pvLastElem, null);            // 建塔面板：候选格中心亮射程圈（默认沿用上次建的塔型）
    ob(c, r, px, py); placeMenu(px, py);
    shieldPanelFromTap();                    // 挡住开面板这一下手指抬起补发的 click（否则会直接点到塔卡）
  };
  /* 包装后的 openTower：为已有塔面板补状态。
   * @param {object} t 被点中的塔对象；@param {number} px/py 指针逻辑像素坐标（重开面板时可能沿用旧值）。
   * @returns {undefined}。副作用：sel._tower=t 供 click 分支读；menuPause=true 冻结；pvAt(t.c,t.r,t.elem,t)
   * 用这座塔当前等级/共鸣计算真实射程圈；调用原始 ot 生成面板 HTML，再 placeMenu 定位。 */
  openTower = function(t, px, py){
    sel._tower = t; menuPause = true;
    pvAt(t.c, t.r, t.elem, t);               // 升级面板：该塔位置亮射程圈（按当前等级/共鸣算）
    ot(t, px, py); placeMenu(px, py);
    shieldPanelFromTap();                    // 同理挡住同一次点击的兼容 click，避免刚点开塔就被自动升级/出售
  };
})();
// 面板里划动/悬停卡牌 → 切换预览元素，直观比较 6 种塔的射程差异
/* pvFocusFrom：pointerover / pointermove 共用的预览更新回调。
 * @param {Event} ev 指针事件；ev.target 是真正被划到的元素。
 * @returns {undefined}。用 closest('button[data-mk]') 从事件目标向上找建塔卡，只有确认落在塔卡上
 * 才把 pvElem 与 pvLastElem 同步为该卡 data-mk；指到标题、滚动条或空白不改预览。无 DOM 写入，
 * 下一帧 draw() 会读取 pvElem 画对应射程圈；不触发建房、不扣金币。 */
function pvFocusFrom(ev){
  var el = ev && ev.target;
  var b = (el && el.closest) ? el.closest('button[data-mk]') : null;
  if (b && b.dataset && b.dataset.mk){ pvElem = b.dataset.mk; pvLastElem = pvElem; }
}
/* pointerover 在指针每次进入某元素（含其子元素）时触发，用来发现「开始悬停/换卡」；
 * pointermove 在悬停滑动过程中持续触发，保证手指沿多张卡划过时预览跟着变。两者都冒泡到 sel，
 * 由 pvFocusFrom 内的事件委托统一判断，不必给每张卡单独绑监听。 */
sel.addEventListener('pointerover', pvFocusFrom);
sel.addEventListener('pointermove', pvFocusFrom);

/* 文件尾提示：上述 cv/sel 监听器在脚本加载时注册一次，hideSel() 只隐藏面板不会注销监听；
 * 不要重复加载本文件，否则同一个指针事件会触发多次建房/出售逻辑。 */
