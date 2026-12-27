/* ══════════════════════════════════════════════════════════════════════════
 * 20-book.js —— 图鉴与选关：怪物/炮塔/共鸣/强化卡/体系/资料，以及关卡地图
 *
 * 来源：game.html 第 6130-7229 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 * ══════════════════════════════════════════════════════════════════════════ */

/* 【模块说明（补充）】
 * 用途：名字叫 book，实际是很大的「界面与流程合集」：① 八页图鉴（怪物、炮塔、共鸣、强化卡、
 * 体系、资料、天气、成就）及选关地图节点；② 版本检查、更新下载与支持作者入口；③ 教学关
 * 配置、开局、旧步骤代码与 v9.9 弱指引；④ resetRunState/startLevel/startTutorial 的通用
 * 开局重置；⑤ 无尽战局的本地存档、续玩、最佳纪录及星核；⑥ 暂停/恢复与普通关卡通关、
 * 失败、每日挑战奖励结算。事件绑在 22-boot.js，主循环在 16-loop.js，帧绘制在 12-draw.js。
 * 加载顺序：按序号第 20 个（在 19-endless.js 后、21-pixel.js 前）；加载时定义数据/函数并
 * 立即调用 resize()、注册 window resize 监听。启动后的实际按钮接线与循环入口由 22-boot.js
 * 负责。没有直接 fetch 之外的外部脚本依赖，联网只用于玩家主动检查更新/打开支持页。
 * 依赖的数据与函数：ENEMIES、ELEMS、BOOK_RESO/RESO_LIST、BUFF_POOL、RARITY、SYS_NAME/SYS_TIER、
 * ACHIEVEMENTS/achUnlocked/achCount/unlockAch、WEATHERS/WEATHER_KEYS/WX_ADVICE、LEVELS、
 * SKILLS、buildPath/towerAt、spawnWave/startWave、updateHud、resize/draw、hideSel、hintBar 等
 * 其它全局函数/对象；结局函数会改 prog、running、paused、tutorial、endless、hp、gold 等。
 * 【2026-12-27 注】上面的依赖清单里 `spawnWave` 在现行源码中并不存在（是早期版本/草稿名）；
 * 出兵调度实际由 10-waves.js 的 waveComp()（生成怪物组配置）与 startWave()（开始一波）负责。
 * DOM 影响（按功能）：图鉴 #bookList/#bookSub/#bookBriefBtn/#bookOv/#startOv；选关 #lvList/
 * #lvMapWrap/#levelsOv、按钮 #endlessBtn（地图圆形节点）/#endlessQuickBtn（地图下方宽按钮）/#dailyBtn；开局 #lvName、#tutBar、#tip、#startOv 等
 * 经 showTip/showBanner/addFloat/hintBar/hideAll；结算 #clearStars/#clearNewRec/#clearInfo/
 * #clearOv、#ovWave/#ovKills/#ovTowers/#ovBest/#ovEndless/#talentBtn/#overOv；教学
 * #tutBar/#tutDoneOv/#tutDoneInfo/#hintLine/#startBtn/#wrap；版本 #updTitle/#updSub/#updBody/
 * #updOv/#homeVer/#verBody 经辅助函数。画布不由本文件直接 getContext；resize/draw 被本文件
 * 的 resize 监听调用，开局也通过 buildPath/updateHud 间接影响画面。
 * 本地存储键：`td_prog`（经 prog/saveProg；教学字段 tutorialDone/tutReward/tutBonus、每日
 * daily/dailyBonus 也在其中）、`td_best`（普通最高波次，失败时写）、`td_endless_best`
 * （无尽最高波次）、`td_endless_score`（无尽评分王）、`td_endless_save`（ENDLESS_SAVE_KEY，
 * 无尽中途存档 v1）。还有读存档的 `td_endless_save` 字段 v/wave/gold/hp/maxhp/kills/built/
 * towers/buffs/cards/rifts/best/t。星核/天赋/成就的读写由其它模块函数负责，本文件只调用。
 * 主要流程：图鉴按数据表渲染 → 选关按 prog 与存档显示节点 → 开局先 resetRunState 清跨局状态
 * 再重置战场/塔/经济/强化，按模式进入开幕或续玩 → 帧循环推进后在结算函数里合并/保存
 * 星数、最高波次、奖励并显示面板；无尽每波可保存、退出后可恢复；失败面板固定清理每日标记。
 * 修改注意点：① 所有 localStorage 读写都要容忍损坏 JSON/配额或隐私模式异常；新增字段要给
 * 旧档缺省值，无尽存档结构改动要兼容旧 v1（缺 cards/rifts/paid 等按空/默认）；② 星数阈值、
 * 教学奖励、维护费、每日系数、无尽星核分段（<50 每 20 波 1 颗，>=50 每 10 波 1 颗）等改
 * 动必须同步 games/td/docs/manual.md 并核查主循环/存档恢复；③ 改完在 games/td/source 下
 * 重跑 `node src/build.js`，测试读 game.html，不要直接编辑生成物；④ 文案/数据表与其它
 * 模块有复制关系（如 RESO_LIST/RESO_NAMED/BOOK_RESO 与实际 resonanceOf 实现），改共鸣
 * 数值要核对实现与图鉴多处；⑤ 音效/BGM 全是已有 Web Audio 合成，不要加外部音频；存档
 * 分享/导入在 19-endless.js，别破坏已有玩家码；⑥ 保持纯 ES5 风格（var/function），教学
 * 代码尤其声明只用 ES5；不要顺手改旧任务的既有文案/行为，发现可疑仅记录。
 */
/* ==== BOOK_PATCH_V1 : 主界面图鉴（怪物 + 炮塔）—— 数据驱动，遍历 ENEMIES / ELEMS 生成 ==== */
/* 共鸣组合表：key 必须与 resonanceOf() 里的 [t.elem,o.elem].sort().join('+') 一致（字母序） */
var BOOK_RESO = [
  { pair:'fire+ice',     name:'热震',   note:'爆炸溅射' },
  { pair:'fire+thunder', name:'等离子', note:'伤害+80% / 攻速+25%' },
  { pair:'ice+thunder',  name:'超导',   note:'减速翻倍并冻结' },
  { pair:'fire+poison',  name:'燃爆',   note:'毒伤立刻结算' },
  { pair:'fire+phys',    name:'熔铁',   note:'打有甲怪伤害×1.4' },
  { pair:'ice+phys',     name:'碎冰',   note:'暴击 +15%' },
  { pair:'phys+thunder', name:'电磁炮', note:'完全无视护甲' },
  { pair:'phys+poison',  name:'腐蚀',   note:'毒伤 ×1.8' },
  /* TOWERS_V6_PATCH：新增塔的 5 组组合（key 与 resonanceOf 完全一致）*/
  { pair:'fire+mortar',    name:'燃烧弹', note:'溅射区附加 8/秒 × 3 秒 燃烧' },
  { pair:'mortar+poison',  name:'毒气弹', note:'溅射区内敌人中毒' },
  { pair:'ice+mortar',     name:'冰爆',   note:'溅射区内敌人减速' },
  { pair:'sniper+thunder', name:'电磁狙击', note:'伤害+60% 且无视护甲' },
  { pair:'phys+sniper',    name:'破甲弹', note:'无视护甲 · 对护甲目标再 +40%' },
  { pair:'support',      name:'增幅场', note:'相邻攻击塔 伤害+20% / 射程+10%' }
];
/* 怪物展示顺序：常见怪在前，BOSS 收尾；表里以后新增的怪会自动追加到末尾 */
/* 【2026-12-27 注】由于未列入 BOOK_MOB_ORDER 的怪物会被 bookMobKeys() 追加在末尾，BOSS 实际是第 5 条，
   并不是整个图鉴的最后一条（其余 10 种怪排在它后面）；「BOSS 收尾」只在预设的 5 条内部成立。 */
var BOOK_MOB_ORDER = ['normal', 'fast', 'armor', 'shield', 'boss'];
var bookTab = 'mob';          /* 当前分页：mob=怪物 / tower=炮塔 */
/* 【2026-12-27 注】上面是旧版的两页注释；现行图鉴有 8 个分页：mob 怪物 / tower 炮塔 / reso 共鸣 / buff 强化卡 /
   sys 体系 / info 资料 / wx 天气 / ach 成就（见 bookRender 与 bookRenderTabs 的 ids 表）。 */
var bookPausePrev = false;    /* 打开图鉴前的 menuPause（关闭时原样恢复，避免把状态搞乱） */

/* 生成怪物图鉴的展示键顺序：先按 BOOK_MOB_ORDER 排常见怪到 BOSS，只收 ENEMIES 里实际存在
 * 的键；再把数据表里未列入预设顺序的新怪追加在末尾，避免新增怪被漏掉。
 * @returns {string[]} 去重后的 ENEMIES 键列表；不修改数据表，无副作用。 */
function bookMobKeys(){
  var out = [], k, i;
  for (i = 0; i < BOOK_MOB_ORDER.length; i++){
    if (ENEMIES[BOOK_MOB_ORDER[i]]) out.push(BOOK_MOB_ORDER[i]);
  }
  for (k in ENEMIES){
    if (ENEMIES.hasOwnProperty(k) && out.indexOf(k) < 0) out.push(k);
  }
  return out;
}
/* 取图鉴里所有炮塔的 key 列表（按 ELEMS 的登记顺序）*/
/* for...in 遍历对象并用 hasOwnProperty 排除原型属性；返回新数组。只读 ELEMS，无副作用，
 * 新增塔数据后自动收录；顺序跟随数据表的登记顺序而非按造价排序。 */
function bookTowerKeys(){
  var out = [], k;
  for (k in ELEMS){
    if (ELEMS.hasOwnProperty(k)) out.push(k);
  }
  return out;
}
/* 从数据字段推导特性文案（以后加新怪只要写字段，图鉴自动跟上） */
/* 按怪物定义推导「特性」条目，供图鉴卡片展示。
 * @param {object} d ENEMIES 中一项怪物定义
 * @returns {string[]} 文案数组；d.fx 有自定义整句时直接当唯一一条；否则根据 armor（0～1
 *   小数按百分比取整）、immuneSlow、boss 合成，三项都没有则返回 ['无特殊能力']。
 * @description 纯函数、只读定义，不改数值也不参与战斗结算。 */
function bookMobTraits(d){
  if (d.fx) return [d.fx];                       // 数据里写了完整特性文案就优先用它
  var t = [];
  if (d.armor) t.push('护甲减伤 ' + Math.round(d.armor * 100) + '%');
  if (d.immuneSlow) t.push('免疫减速');
  if (d.boss) t.push('BOSS · 每 10 波登场');
  if (!t.length) t.push('无特殊能力');
  return t;
}
/* 生成图鉴中某一怪物的「应对建议」文案（按护甲/免疫减速/BOSS 等特性给出克制思路）*/
/* 按怪物定义推导克制提示。
 * @param {object} d ENEMIES 中一项定义
 * @returns {string[]} 文案数组：d.tip 提供自定义提示就只返回它；否则按有 armor/immuneSlow/
 *   boss 各追加一条建议；没有特殊能力时返回通用处理说明。只读数据、无副作用。 */
function bookMobCounter(d){
  if (d.tip) return [d.tip];
  var a = [];
  if (d.armor) a.push('护甲 → 🔨物理塔穿甲 / 熔铁 / 电磁炮');
  if (d.immuneSlow) a.push('免疫减速 → 别只堆冰霜，转火/雷输出');
  if (d.boss) a.push('BOSS → 集火 + 全屏冻结，不能让它走到终点');
  if (!a.length) a.push('无特殊能力 → 任意元素塔都能处理');
  return a;
}
/* 该元素塔参与的全部共鸣组合（含同元素共振 / 辅助塔增幅场） */
/* 汇总某座塔在图鉴里可展示的共鸣标签。
 * @param {string} elem 炮塔元素 key（ELEMS 的键，如 fire、support）
 * @returns {string[]} 文案数组。辅助塔 support 单独返回「增幅场」与「共振」两条；其它塔
 *   遍历 BOOK_RESO，遇到 support 条目会为每座攻击塔都加一条增幅场，遇到含自己的 pair
 *   就把第二个元素配对条目加上名称·效果；最后统一追加同元素共振说明。
 * @description 纯只读展示函数；图鉴 BOOK_RESO 与战斗 resonanceOf 是两份实现，新增组合
 *   要两边同步。这里不判定实际邻接，只说明理论组合。 */
function bookResoTags(elem){
  var out = [], i, r, p;
  if (elem === 'support'){
    /* 辅助塔自身不攻击，所以不列攻击共鸣；它给相邻攻击塔加的是固定增幅场，注释写共振
     * 标签仅作图鉴展示。 */
    out.push('增幅场（为相邻攻击塔提供 · 伤害+20% / 射程+10%）');
    out.push('共振（同类相邻 · 辅助塔自身不攻击）');
    return out;
  }
  for (i = 0; i < BOOK_RESO.length; i++){
    r = BOOK_RESO[i];
    /* 增幅场不是按元素字母序的组合，而是一条 pair='support' 记录；所有攻击塔都能吃辅助
     * 塔加成，因此遇到它不拆 pair，直接为当前非辅助塔加一行。 */
    if (r.pair === 'support'){ out.push(r.name + '（相邻 📡 辅助塔）'); continue; }
    /* 两两共鸣的 pair 用 + 连接两个字母序元素 key；当前塔是任一端都算参与该组合。 */
    p = r.pair.split('+');
    if (p[0] === elem || p[1] === elem) out.push(r.name + ' · ' + r.note);
  }
  out.push('共振（同元素相邻 · 伤害+35% / 射程+15%）');
  return out;
}
/* —— 卡片：怪物 —— */
/* 生成怪物图鉴卡片 HTML。
 * @param {string} k ENEMIES 的键（调用方应只传 bookMobKeys 返回的有效键）
 * @returns {string} 含内联样式的 HTML 片段：左侧特性色条、名称/内部 key、血量/速度/掉落
 *   与特性、克制提示。无 DOM 副作用；数据缺失时会抛错（未做兜底）。数据为内置静态文本，
 *   直接拼进 innerHTML；若未来允许玩家自定义名称应另行转义。 */
function bookMobCard(k){
  var d = ENEMIES[k];
  var color = d.color || '#bb9cff';
  return '<div style="display:flex;align-items:stretch;gap:10px;width:100%;box-sizing:border-box;'
    + 'padding:10px 12px;border:1px solid rgba(150,130,220,.28);border-radius:10px;background:rgba(18,26,44,.72);">'
    + '<div style="flex:0 0 16px;width:16px;border-radius:4px;background:' + color + ';box-shadow:0 0 8px ' + color + ';"></div>'
    + '<div style="flex:1;text-align:left;line-height:1.55;min-width:0;">'
    + '<div style="font-size:15px;font-weight:bold;color:' + color + ';">' + d.name
    + '<span style="font-size:11px;font-weight:normal;color:#bb9cff;opacity:.75;">  ' + k + '</span></div>'
    + '<div style="font-size:12.5px;color:#bb9cff;">血量 <b style="color:#ffd76a;">' + d.hp
    + '</b> · 速度 <b style="color:#ffd76a;">' + d.speed
    + '</b> · 掉落 <b style="color:#ffd76a;">' + d.gold + '</b> 金币</div>'
    + '<div class="udesc" style="font-size:12.5px;color:#7cf5c0;">特性：' + bookMobTraits(d).join(' · ') + '</div>'
    + '<div class="udesc" style="font-size:12px;color:#bb9cff;opacity:.9;">克制提示：' + bookMobCounter(d).join(' ； ') + '</div>'
    + '</div></div>';
}
/* —— 卡片：炮塔 —— */
/* 生成炮塔图鉴卡片 HTML。
 * @param {string} k ELEMS 的键
 * @returns {string} HTML 片段。辅助塔（d.aura）不显示攻击三项，而显示自身不攻击、相邻塔
 *   伤害/攻速加成百分比（auraDmg/auraRate×100）；攻击塔显示基础伤害、由 1/rate 换算的
 *   次/秒攻速（rate<=0 时避免除零显示 0.00）与射程。另外拼入 roleBookLineHTML(k)、特效、
 *   每级升级收益、bookResoTags(k) 共鸣。无 DOM 写操作；数据缺失会抛错。
 * @description 「每级 +30% 伤害 / +12% 攻速 / +8% 射程」是写死在图鉴的说明文案，改专属
 *   成长/系统数据时别忘了同步这句和 roleBookLineHTML 的来源。 */
function bookTowerCard(k){
  var d = ELEMS[k];
  var color = d.color || '#bb9cff';
  var line2;
  if (d.aura){
    line2 = '自身不攻击 · 相邻塔伤害 +' + Math.round((d.auraDmg || 0) * 100)
      + '% / 攻速 +' + Math.round((d.auraRate || 0) * 100) + '%';
  } else {
    line2 = '伤害 <b style="color:#ffd76a;">' + d.dmg
      + '</b> · 攻速 <b style="color:#ffd76a;">' + (d.rate > 0 ? (1 / d.rate).toFixed(2) : '0.00')
      + '</b> 次/秒 · 射程 <b style="color:#ffd76a;">' + d.range + '</b>';
  }
  return '<div style="display:flex;align-items:stretch;gap:10px;width:100%;box-sizing:border-box;'
    + 'padding:10px 12px;border:1px solid rgba(150,130,220,.28);border-radius:10px;background:rgba(18,26,44,.72);">'
    + '<div style="flex:0 0 30px;font-size:22px;line-height:1.3;text-align:center;">' + d.icon + '</div>'
    + '<div style="flex:1;text-align:left;line-height:1.55;min-width:0;">'
    + '<div style="font-size:15px;font-weight:bold;color:' + color + ';">' + d.name
    + '<span style="font-size:11.5px;font-weight:normal;color:#bb9cff;">  造价 <b style="color:#ffd76a;">'
    + d.cost + '</b></span></div>'
    + '<div style="font-size:12.5px;color:#bb9cff;">' + line2 + '</div>'
    + roleBookLineHTML(k)
    + '<div class="udesc" style="font-size:12.5px;color:#7cf5c0;">特效：' + d.fx + '</div>'
    + '<div class="udesc" style="font-size:12px;color:#bb9cff;opacity:.9;">升级收益：每级 +30% 伤害 / +12% 攻速 / +8% 射程</div>'
    + '<div class="udesc" style="font-size:12px;color:#bb9cff;">共鸣组合：<b style="color:#7cf5c0;">'
    + bookResoTags(k).join('</b> · <b style="color:#7cf5c0;">') + '</b></div>'
    + '</div></div>';
}
/* ===== v7.7 图鉴扩充：共鸣 / 强化卡 / 体系 / 资料 四页 ===== */
/* 早期手写共鸣说明行 [元素图标, 名称, 效果]。现在共鸣页的两两/三元素/四元素由
 * resoAllCombos 枚举并查 RESO_NAMED，本表只被 special 分组筛出「共振」「增幅场」两行；
 * 其余历史行仍保留供查阅，不代表图鉴再逐行使用它们。表中说明与战斗实现、BOOK_RESO
 * 可能措辞不完全一致；它纯展示、不参与伤害结算。改实际共鸣机制以战斗函数和
 * games/td/docs/manual.md 为准，并同步本表及 buildResoNamed。 */
var RESO_LIST = [
  ['🔥 + ❄️', '热震', '命中点爆炸溅射，范围内敌人也吃伤害'],
  ['🔥 + ⚡', '等离子', '伤害 +80%、攻速 +25%'],
  ['❄️ + ⚡', '超导', '减速翻 3 倍，并附加冻结'],
  ['☠️ + 🔥', '燃爆', '中毒伤害立刻结算，且 ×2'],
  ['🔨 + ⚡', '电磁炮', '无视目标全部护甲'],
  ['🔨 + 🔥', '熔铁', '对有护甲的目标伤害 ×1.4'],
  ['🔨 + ❄️', '碎冰', '暴击率 +15%'],
  ['🔨 + ☠️', '腐蚀', '中毒伤害 ×1.8'],
  ['💥 + 🔥', '燃烧弹', '溅射区域内附加持续燃烧'],
  ['💥 + ☠️', '毒气弹', '溅射区域内敌人中毒'],
  ['💥 + ❄️', '冰爆', '溅射区域内敌人减速'],
  ['🎯 + ⚡', '电磁狙击', '伤害 +60%，且无视护甲'],
  ['🎯 + 🔨', '破甲弹', '无视护甲，并对护甲目标额外 ×1.4'],
  ['同元素相邻', '共振', '伤害 +35%、射程 +15%'],
  ['攻击塔 + 📡', '增幅场', '相邻辅助塔提供：伤害 +20%、射程 +10%'],
  /* ===== v8.15 补全的两两组合 ===== */
  ['🔥 + 🎯', '燃烧狙击', '伤害 +55%，命中附加持续燃烧'],
  ['❄️ + 🎯', '冻结狙击', '暴击率 +20%，命中附加冻结'],
  ['❄️ + ☠️', '霜毒', '中毒伤害 ×1.6，并附带减速'],
  ['⚡ + ☠️', '电弧腐蚀', '伤害 +35%，中毒伤害 ×1.7'],
  ['⚡ + 💥', '电磁爆炸', '溅射范围 ×1.35，伤害 +30%'],
  ['☠️ + 🎯', '毒狙', '伤害 +45%，中毒伤害 ×2'],
  ['🔨 + 💥', '破片重锤', '溅射范围 ×1.3，对有甲目标 ×1.5'],
  ['🎯 + 💥', '抛射狙击', '射程 +30%，溅射范围 ×1.25'],
  /* ===== v8.15 三元素共鸣（L 形相邻的三座不同元素塔，比两两更强）===== */
  ['🔥+❄️+⚡', '⭐元素风暴', '伤害 +90%、攻速 +30%、减速强度 ×2.5'],
  ['🔥+☠️+💥', '⭐燃烧大地', '溅射范围 ×1.4，区域内持续燃烧 + 中毒'],
  ['🔨+⚡+💥', '⭐电磁风暴', '无视全部护甲，伤害 +50%，溅射范围 ×1.4'],
  ['🔥+❄️+💥', '⭐冰火爆裂', '溅射范围 ×1.6，区域内敌人减速'],
  ['❄️+🔨+🎯', '⭐破冰穿甲', '无视护甲 + 冻结 + 暴击率 +25%'],
  ['🔥+🔨+🎯', '⭐熔金狙击', '对有甲目标 ×1.6，暴击率 +20%'],
  ['☠️+⚡+🎯', '⭐腐蚀雷狙', '无视护甲，中毒伤害 ×2'],
  ['❄️+☠️+💥', '⭐霜毒轰炸', '溅射范围内中毒 + 减速'],
  ['🔥+❄️+🎯', '⭐冰火狙击', '伤害 +60%，冻结 + 暴击率 +15%'],
  ['🔥+☠️+🎯', '⭐毒火狙击', '伤害 +35%，命中燃烧 + 中毒 ×1.8'],
  ['❄️+☠️+⚡', '⭐雷霜毒', '伤害 +40%，减速 ×2 + 中毒 ×1.7'],
  ['🔨+☠️+🎯', '⭐腐蚀穿甲', '无视护甲，中毒伤害 ×1.9'],
  ['任意三元素', '⭐三元素共鸣', '伤害 +45%（未列出的三元素组合保底收益）']
];
/* ===== v8.17 一键检查更新 =====
   开始界面点「🔄 检查更新」→ 拉取网站上的 version.json → 与本地版本号比大小；
   有新版就弹窗问「要下载吗」，点确定用系统浏览器打开 APK 下载链接，点取消什么都不做。 */
var BUILD_CODE = 109;                    /* v9.19：接续 v9.17 的两项改动（画布 touch-action + 删死字段）；
                                           编号跳过 108 —— 毛毛手机上装的是 v9.18（玻璃质感那版），
                                           版本号必须更高才能覆盖安装；与 version.json 同步 */
/* v8.23：版本号只有「主界面那个占位符」一个来源（打包时 sed 注入），这里解析出来复用，
   避免以后发版忘了同步第二处（v8.18 就踩过 BUILD_CODE 漏改的坑）。 */
/* 取界面展示的版本版本号字符串（不含前缀 v）。
 * @returns {string} 从 #homeVer 文本匹配「小写 v 开头的版本数字串」得到的版本（例如 '9.19'，
 *   去掉 v 和后续文字）；元素缺失、无匹配或读取异常时退回 String(BUILD_CODE)。
 * @description 这是为了让发版号只有首页占位符一个来源；正则只取数字和点，后缀说明不会
 *   混入。只读 DOM，不改版本也不写存储。BUILD_CODE 仍是更新比较的整数基准。 */
function gameVerStr(){
  try {
    var el = document.getElementById('homeVer');
    var m = String((el && el.textContent) || '').match(/v[0-9][0-9.]*/);
    return m ? m[0].slice(1) : String(BUILD_CODE);
  } catch (e) { return String(BUILD_CODE); }
}                     /* 本包版本号：每次发版与 version.json 同步更新 */
var UPDATE_JSON_URL = 'https://maomao1ovo1.github.io/games/td/version.json';
/* 检查更新拿到的新版本信息（下载按钮据此跳转），未检查到新版时为 null */
var pendingUpdate = null;
/* 联网检查更新：拉取远端版本 JSON（带时间戳打穿缓存），有新版就弹更新提示层 */
/* 主动检查远端版本，把结果反馈到提示层或更新弹窗。
 * @returns {void} 不返回 Promise，也不向调用方抛错；网络/解析失败由链末 catch 转成提示。
 * @description 流程：先检查 fetch 是否存在；用带 Date.now() 查询参数的 URL + cache:'no-store'
 *   绕过旧缓存；r.ok 为假抛错后交 catch。JSON 必须带真值 versionCode，否则提示失败；
 *   数值大于 BUILD_CODE 才算新版，记录 pendingUpdate，更新 #updTitle/#updSub/#updBody 并
 *   显示 #updOv、播升级音。否则提示已是最新并飘字。三个 Promise 回调分别：校验 HTTP 响应
 *   并转 JSON、比较版本并渲染弹窗、统一捕获网络/格式异常并 showTip。远端 JSON 是外部
 *   不可信数据，只拿来做比较和显示；真下载在 doUpdateDownload 中打开 j.url，不在本函数
 *   自动安装。不写 localStorage，不改当前游戏版本。 */
function checkUpdate(){
  if (typeof fetch !== 'function'){ showTip('当前环境不支持联网检查'); return; }
  showTip('🔍 正在检查更新…');
  var url = UPDATE_JSON_URL + '?t=' + Date.now();          /* 加时间戳打穿缓存 */
  fetch(url, { cache: 'no-store' }).then(function(r){
    if (!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : '?'));
    return r.json();
  }).then(function(j){
    if (!j || !j.versionCode){ showTip('检查失败：版本信息格式不对'); return; }
    if (j.versionCode > BUILD_CODE){
      pendingUpdate = j;
      var tEl = document.getElementById('updTitle'), sEl = document.getElementById('updSub'), bEl = document.getElementById('updBody');
      if (tEl) tEl.textContent = '🆕 发现新版本 v' + j.version;
      if (sEl) sEl.textContent = '要现在下载吗？（当前 v' + (BUILD_CODE / 1) + '，最新 v' + j.version + '）';
      if (bEl) bEl.innerHTML = '📦 版本号：<b style="color:#ffd76a;">' + j.versionCode + '</b>（你的是 ' + BUILD_CODE + '）'
        + (j.date ? '<br>🗓 发布时间：' + j.date : '')
        + (j.size ? '<br>💾 安装包大小：' + j.size : '')
        + (j.note ? '<br>📝 更新内容：' + j.note : '');
      tdOvShow('updOv');   // 2026-12-26：发现新版本时淡入
      SFX.upgrade();
    } else {
      showTip('✅ 已是最新版 v' + j.version);
      addFloat(W / 2, H * 0.42, '已是最新版 v' + j.version, '#7cf5c0');
    }
  }).catch(function(e){
    showTip('检查更新失败（网络不可用或域名被拦）：' + (e && e.message ? e.message : ''));
  });
}
/* ===== v9.16 支持作者入口 =====
   三处低调小字：主界面页脚 / 通关结算 / 失败结算 → 打开线上「谢谢你玩到这里」页。
   ⚠️ 历史教训：这个入口在 v8.29 做过，**v9.0 像素风重构时整段丢了**（毛毛 2026-09-13 发现
   "喜欢这个游戏的按钮去哪里？没法打赏了"）→ 现在补回，并且加了专项测试 deep44_support.js 看住它。
   APK 内：走原生桥 Android.openUrl（http/https 交系统浏览器，游戏本体留在后台）；
   网页版：window.open 新标签页；都没有时退化成提示手动打开。 */
var SUPPORT_URL = 'https://maomao1ovo1.github.io/games/td/support.html';
/* 打开支持作者页面，优先安卓 WebView 的原生桥 Android.openUrl，其次新标签 window.open。
 * @returns {void} 不返回是否成功；成功会 showTip，原生桥抛错则继续尝试网页方式，网页
 *   window.open 抛错才提示手动复制地址。注意弹窗被拦截不一定抛错。不修改游戏状态/存储。 */
function openSupport(){
  if (window.Android && window.Android.openUrl){
    try { window.Android.openUrl(SUPPORT_URL); showTip('已交给浏览器打开 💛'); return; } catch (e) {}
  }
  try { window.open(SUPPORT_URL, '_blank'); showTip('已打开支持页 💛'); }
  catch (e2){ showTip('请手动打开：' + SUPPORT_URL); }
}
/* 执行更新下载：优先交给 Android 原生桥打开下载页，否则用 window.open 兜底 */
/* 处理更新弹窗的「确定下载」。无参无显式返回值。
 * @description 先把 #updOv 隐藏（无元素保护，自己抛错则调用方点击也会中断）；读取
 *   pendingUpdate，没有有效 url 就 showTip 后返回。Android.openUrl 存在时交系统浏览器；
 *   否则 window.open(url,'_blank')，抛错则提示手动地址。不校验 URL 协议、不直接发下载请求、
 *   不写存储；它不负责清 pendingUpdate（取消按钮会清）。 */
function doUpdateDownload(){
  var j = pendingUpdate;
  tdOvHide('updOv');   // 2026-12-26：更新层淡出；后续下载动作照旧同步执行
  if (!j || !j.url){ showTip('没有可用的下载地址'); return; }
  if (window.Android && Android.openUrl){ Android.openUrl(j.url); showTip('已交给浏览器下载…'); return; }
  try { window.open(j.url, '_blank'); showTip('已尝试在浏览器打开下载链接'); }
  catch (e2){ showTip('请手动打开：' + j.url); }
}
/* ===== v8.16 共鸣组合枚举 =====
   图鉴不再手写列表：两两 / 三元素 / 四元素 的组合**全部程序枚举**（8 座塔里 7 座攻击塔参与），
   具名组合显示名字与效果，未具名的显示保底效果 —— 保证「能组合出来的都在表里」。 */
var RESO_NAMED = {};      /* key = 元素字母序拼接，value = [名称, 效果] */
/* v8.16.1 修复：分组展开状态必须是**全局**变量。原来写在 bookRender 内部（var 局部），
   点击回调读它时是 undefined → 抛 ReferenceError → 图鉴分组点不动、点不开。 */
var resoOpenGroups = { special:false, two:true, three:false, four:false };
/* 把一组元素按字母序拼成唯一 key（共鸣查表用，顺序无关）*/
/* @param {string[]} list 元素 key 数组；@returns {string} 排序后以 '+' 拼接的键。
 * 先 slice() 复制再 sort，避免改调用方数组顺序（否则可能影响别的展示/组合枚举）。 */
function resoElemKey(list){ return list.slice().sort().join('+'); }
/* 递归枚举 n 个元素攻击塔的全部组合（元素图鉴的共鸣分页据此列出所有组合）*/
/* 从 7 座攻击塔里不重复地取 n 个，返回所有无序组合用于图鉴。
 * @param {number} n 组合长度（2/3/4 分别对应两两/三元素/四元素页）
 * @returns {string[][]} 每个组合是从 atk 顺序选出的元素 key 数组的拷贝；n 不在 0～7 时
 *   为空数组（或 n=0 时只有一个空组合）。纯计算，不改全局表。
 * @description 内部 walk(start, cur) 是回溯：用 start 保证后一个元素 index 严格更大，
 *   所以 [fire,ice] 只会出现一次，不生成排列。到长度 n 时 push(cur.slice()) 保存快照，
 *   否则从 start 继续逐个 push→递归→pop 回溯。35 个三元素、35 个四元素来自组合公式。 */
function resoAllCombos(n){
  var atk = ['fire', 'ice', 'thunder', 'poison', 'phys', 'sniper', 'mortar'];
  var out = [];
  /* 组合枚举的内部回溯函数：start 是下一个允许从 atk 哪个下标开始，cur 是当前已选元素；
   * 满 n 个就存副本返回，否则顺序尝试并弹出以复用数组。无返回值/副作用除 out.push。 */
  (function walk(start, cur){
    if (cur.length === n){ out.push(cur.slice()); return; }
    for (var i = start; i < atk.length; i++){ cur.push(atk[i]); walk(i + 1, cur); cur.pop(); }
  })(0, []);
  return out;
}
/* 元素 key → 图标字符（查 ELEMS，未知则原样返回 key）*/
/* @param {string} e 元素 key；@returns {string} ELEMS[e].icon，查不到就返回原 key 字符串。
 * 纯只读，无副作用，供图鉴把枚举出的元素映射成图标。 */
function resoIconOf(e){ var d = ELEMS[e]; return d ? d.icon : e; }
/* 查共鸣组合的名称与效果文本：有名表就取表，否则按元素个数给通用档位说明 */
/* 按一组元素查图鉴显示的名称与效果。
 * @param {string[]} list 元素 key 数组（不要求排序）
 * @returns {[string, string]} [名称, 效果文本]。优先用 RESO_NAMED[字母序 key]（需要已由
 *   buildResoNamed 初始化）；未具名时按个数给保底：2→普通共鸣伤害+25%；3→⭐三元素共鸣
 *   伤害+45%；其余（四元素）→🌌四元素共鸣伤害+75%、攻速+20%。只读无副作用。 */
function resoNameOf(list){
  var k = resoElemKey(list);
  if (RESO_NAMED[k]) return RESO_NAMED[k];
  return [(list.length === 2 ? '普通共鸣' : list.length === 3 ? '⭐三元素共鸣' : '🌌四元素共鸣'),
          list.length === 2 ? '伤害 +25%' : list.length === 3 ? '伤害 +45%' : '伤害 +75%、攻速 +20%'];
}
/* 把具名组合登记进表（与 resonanceOf 里的实现一一对应，改一处记得同步另一处） */
/* 重新构建具名共鸣查表 RESO_NAMED（不是增量追加，每次先重置为空）。无参数无返回值。
 * @description 副作用：替换全局 RESO_NAMED，生成两两 21 种、三元素 12 种具名、四元素 8 种
 *   具名的展示记录，其余枚举组合由 resoNameOf 走通用保底。图鉴文本与战斗实际倍率可能
 *   各自维护，改共鸣数值必须对照 09-fire.js 等战斗实现、BOOK_RESO、RESO_LIST 与
 *   games/td/docs/manual.md。末尾 RESO_NAMED['fire+ice'] 自赋值是占位无效操作，不改值。
 * 【2026-12-27 注】resoAllCombos() 的固定名单只有 fire/ice/thunder/poison/phys/sniper/mortar 这 7 个元素，
 *   不含机枪 gatling，所以图鉴枚举的 21 种两两 / 35 种三元素 / 35 种四元素组合（共 91 种）里没有含 gatling 的组合；
 *   战斗里 gatling 的两两组合会落入 resonanceOf() 的兜底 +25%「共鸣」，三/四元素命中具名组合则照常生效、
 *   否则走保底。改塔表、图鉴口径与战斗实现时要同步核对这几处。 */
function buildResoNamed(){
  RESO_NAMED = {};
    /* 内部工具：把一组元素登记成具名共鸣（key 为元素字母序拼接）*/
  /* @param {string[]} list 构成组合的元素 key（顺序任意，存表时自动按字母序）
   * @param {string} name 图鉴显示名；@param {string} fx 图鉴效果文案
   * @returns {void} 写入外层闭包变量 RESO_NAMED；重复 key 后登记会覆盖先前值。 */
  var add = function(list, name, fx){ RESO_NAMED[resoElemKey(list)] = [name, fx]; };
  /* 两两（21 种非辅助组合，全部有名字） */
  add(['fire','ice'], '热震', '伤害 +70%，命中点爆炸溅射');
  add(['fire','thunder'], '等离子', '伤害 +80%、攻速 +25%');
  add(['ice','thunder'], '超导', '减速强度 ×3，并附加冻结');
  add(['fire','poison'], '燃爆', '中毒伤害立刻结算，且 ×2');
  add(['phys','thunder'], '电磁炮', '无视目标全部护甲，伤害 +60%');
  add(['fire','phys'], '熔铁', '伤害 +50%，对有甲目标 ×1.4');
  add(['ice','phys'], '碎冰', '伤害 +55%，暴击率 +15%');
  add(['phys','poison'], '腐蚀', '伤害 +50%，中毒伤害 ×1.8');
  add(['fire','mortar'], '燃烧弹', '溅射区域内附加持续燃烧');
  add(['mortar','poison'], '毒气弹', '溅射区域内敌人中毒');
  add(['ice','mortar'], '冰爆', '溅射区域内敌人减速');
  add(['sniper','thunder'], '电磁狙击', '伤害 +60%，且无视护甲');
  add(['phys','sniper'], '破甲弹', '无视护甲，并对护甲目标 ×1.4');
  add(['fire','sniper'], '燃烧狙击', '伤害 +55%，命中附加持续燃烧');
  add(['ice','sniper'], '冻结狙击', '暴击率 +20%，命中附加冻结');
  add(['ice','poison'], '霜毒', '中毒伤害 ×1.6，并附带减速');
  add(['poison','thunder'], '电弧腐蚀', '伤害 +35%，中毒伤害 ×1.7');
  add(['mortar','thunder'], '电磁爆炸', '溅射范围 ×1.35，伤害 +30%');
  add(['poison','sniper'], '毒狙', '伤害 +45%，中毒伤害 ×2');
  add(['mortar','phys'], '破片重锤', '溅射范围 ×1.3，对有甲目标 ×1.5');
  add(['mortar','sniper'], '抛射狙击', '射程 +30%，溅射范围 ×1.25');
  /* 三元素（12 种具名 + 其余走保底） */
  add(['fire','ice','thunder'], '⭐元素风暴', '伤害 +90%、攻速 +30%、减速强度 ×2.5');
  add(['fire','mortar','poison'], '⭐燃烧大地', '溅射范围 ×1.4，区域内燃烧 + 中毒');
  add(['mortar','phys','thunder'], '⭐电磁风暴', '无视全部护甲，伤害 +50%，溅射 ×1.4');
  add(['fire','ice','mortar'], '⭐冰火爆裂', '溅射范围 ×1.6，区域内敌人减速');
  add(['ice','phys','sniper'], '⭐破冰穿甲', '无视护甲 + 冻结 + 暴击率 +25%');
  add(['fire','phys','sniper'], '⭐熔金狙击', '对有甲目标 ×1.6，暴击率 +20%');
  add(['poison','thunder','sniper'], '⭐腐蚀雷狙', '无视护甲，中毒伤害 ×2');
  add(['ice','mortar','poison'], '⭐霜毒轰炸', '溅射范围内中毒 + 减速');
  add(['fire','ice','sniper'], '⭐冰火狙击', '伤害 +60%，冻结 + 暴击率 +15%');
  add(['fire','poison','sniper'], '⭐毒火狙击', '伤害 +35%，燃烧 + 中毒 ×1.8');
  add(['ice','poison','thunder'], '⭐雷霜毒', '伤害 +40%，减速 ×2 + 中毒 ×1.7');
  add(['phys','poison','sniper'], '⭐腐蚀穿甲', '无视护甲，中毒伤害 ×1.9');
  /* 四元素（8 种具名 + 其余走保底） */
  add(['fire','ice','sniper','thunder'], '🌌元素洪流', '伤害 +110%、攻速 +35%、冻结 + 暴击 +20%');
  add(['fire','ice','mortar','poison'], '🌌灾厄领域', '溅射 ×1.7，燃烧 + 中毒 + 减速全附');
  add(['mortar','phys','sniper','thunder'], '🌌战争矩阵', '无视护甲，伤害 +80%，溅射 ×1.5');
  add(['fire','ice','poison','thunder'], '🌌四相漩涡', '伤害 +85%，中毒 ×1.8，减速 ×2');
  add(['fire','ice','phys','sniper'], '🌌绝对猎杀', '无视护甲，暴击 +30%，冻结，伤害 +70%');
  add(['fire','poison','thunder','sniper'], '🌌雷火毒狙', '伤害 +90%，中毒 ×2，攻速 +25%');
  add(['ice','mortar','poison','thunder'], '🌌霜雷毒爆', '溅射 ×1.5，中毒 + 减速，伤害 +50%');
  add(['fire','mortar','phys','sniper'], '🌌重炮矩阵', '溅射 ×1.5，破甲 ×1.7，暴击 +20%');
  RESO_NAMED['fire+ice'] = RESO_NAMED['fire+ice'];   /* 占位：保持结构清晰 */
}
/* v8.16.1：树状分组的点击绑定（抽成独立函数，图鉴打开时与每次渲染后都会确保已绑定） */
/* 给 #bookList 安装一次性的「事件委托」click 监听（事件委托 = 把许多按钮的点击统一交给
 * 父容器判断，省掉每按钮单独绑）。无参数无返回值；副作用是改容器私有标记 _resoBound
 * 并挂监听；元素不存在则跳过。bookRender 重写的是 innerHTML，容器本身还在，靠 _resoBound
 * 防止重复绑定；resize/重绘不会重复添加导致一次点击切换两次。
 * @description 点击处理：找最近的 button，不是按钮就不管；按钮 id=resoAllBtn 时判断四个
 *   分组是否全开，全开则全关，否则全开（直接换新对象并重绘）；其他按钮从 data-reso-group
 *   取分组 key 翻转 resoOpenGroups[key] 后重绘。resoOpenGroups 必须为全局变量，否则重绘
 *   后回调读不到状态（v8.16.1 的修复，见上方声明）。每次重绘后监听仍在，因为委托在父节点。 */
function bindResoTreeClicks(){
  var list2 = document.getElementById('bookList');
  if (!list2 || !list2.addEventListener || list2._resoBound) return;
  list2._resoBound = true;
  /* 树状分组的委托点击回调：ev 是浏览器点击事件；通过 closest('button') 找到被点按钮，
   * 操作全局展开状态后调用 bookRender 重建列表。无返回值；会 stopPropagation 防止穿透。 */
  list2.addEventListener('click', function(ev){
    var b = (ev.target && ev.target.closest) ? ev.target.closest('button') : null;
    if (!b) return;
    ev.stopPropagation();
    if (b.id === 'resoAllBtn'){
      var g = resoOpenGroups || { special:false, two:true, three:false, four:false };
      var all = g.special && g.two && g.three && g.four;
      resoOpenGroups = { special:!all, two:!all, three:!all, four:!all };
      bookRender(); return;
    }
    var key = (b.dataset && b.dataset.resoGroup) ? b.dataset.resoGroup : null;
    if (key){
      if (!resoOpenGroups) resoOpenGroups = { special:false, two:true, three:false, four:false };
      resoOpenGroups[key] = !resoOpenGroups[key];
      bookRender(); return;
    }
  });
}
/* 生成图鉴共鸣分页里一张共鸣卡片的 HTML */
/* @param {Array} row [图标字符串, 名称, 效果说明] 三元组；@param {number} idx 调用方循环下标，
 *   当前样式不使用（保留参数以便未来交替配色/序号）。@returns {string} 一张带内联样式的
 *   HTML 片段；只读 row 拼文本，不修改它、不写 DOM。图标/文案均为本地静态数据。 */
function bookResoCard(row, idx){
  return '<div style="display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:11px;'
    + 'background:rgba(28,20,52,.75);border:1px solid rgba(160,140,255,.22);">'
    + '<span style="font-size:17px;flex:0 0 auto;">' + row[0] + '</span>'
    + '<span style="flex:1;text-align:left;min-width:0;">'
    + '<span style="font-size:13.5px;font-weight:700;color:#8ff0ff;">' + row[1] + '</span>'
    + '<span class="udesc" style="display:block;font-size:11.5px;color:#bb9cff;margin-top:1px;">' + row[2] + '</span>'
    + '</span></div>';
}
/* 生成图鉴成就分页里一张成就卡的 HTML（已达成金色高亮、未达成置灰）*/
/* @param {object} a ACHIEVEMENTS 中的成就定义（含 key/icon/name/desc）
 * @returns {string} 卡片 HTML：调用 achUnlocked(a.key) 判断已达成则金底金边、图标正常，
 *   未达成用暗底紫边、图标变灰；右侧显示状态。只读展示、无副作用。 */
function bookAchCard(a){
  /* v8.21：已达成 → 金色高亮；未达成 → 置灰 */
  var got = achUnlocked(a.key);
  return '<div style="display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:11px;'
    + 'background:' + (got ? 'rgba(60,48,16,.85)' : 'rgba(28,20,52,.7)') + ';'
    + 'border:1px solid ' + (got ? 'rgba(255,200,110,.6)' : 'rgba(160,140,255,.18)') + ';">'
    + '<span style="font-size:19px;flex:0 0 auto;' + (got ? '' : 'opacity:.3;filter:grayscale(1);') + '">' + a.icon + '</span>'
    + '<span style="flex:1;text-align:left;min-width:0;">'
    + '<span style="font-size:13.5px;font-weight:700;color:' + (got ? '#ffd76a' : '#bb9cff') + ';">' + a.name + '</span>'
    + '<span class="udesc" style="display:block;font-size:11.5px;color:#bb9cff;">' + a.desc + '</span>'
    + '</span>'
    + '<span style="flex:0 0 auto;font-size:11px;color:' + (got ? '#7cf5c0' : '#8f83b5') + ';">' + (got ? '✅ 已达成' : '未达成') + '</span>'
    + '</div>';
}
/* 生成图鉴天气分页里一张天气卡的 HTML（当前天气高亮，效果与建议读数据表）*/
/* @param {string} k 天气 key（包括 none 等）；@param {string} cur 本局当前天气 key
 * @returns {string} HTML 卡片：WEATHERS[k] 缺项以空对象兜底，名称显示 w.name 或原始 key，
 *   描述缺省用破折号；k===cur 时金底并标「当前」；建议取 WX_ADVICE[k]（缺则空串）。
 *   纯只读，不修改当前天气/不写存储。 */
function bookWeatherCard(k, cur){
  /* v8.18：天气图鉴卡片 —— 效果读 WEATHERS、建议读 WX_ADVICE，全部数据驱动 */
  var w = WEATHERS[k] || {};
  var on = (k === cur);
  return '<div style="padding:9px 11px;border-radius:11px;text-align:left;'
    + 'background:' + (on ? 'rgba(60,48,16,.9)' : 'rgba(28,20,52,.75)') + ';'
    + 'border:1px solid ' + (on ? 'rgba(255,200,110,.7)' : 'rgba(160,140,255,.22)') + ';">'
    + '<div style="font-size:14px;font-weight:700;color:' + (on ? '#ffd76a' : '#eaf3ff') + ';">'
    + (w.icon || '') + ' ' + (w.name || k)
    + (on ? '<span style="float:right;font-size:10px;color:#20180a;background:#ffd76a;border-radius:8px;padding:1px 6px;font-weight:700;">当前</span>' : '')
    + '</div>'
    + '<div style="font-size:11.5px;color:#b4a6e0;line-height:1.5;margin-top:2px;">' + (w.desc || '—') + '</div>'
    + '<div class="udesc" style="font-size:11.5px;color:#7cf5c0;line-height:1.5;margin-top:2px;">🖐 ' + (WX_ADVICE[k] || '') + '</div>'
    + '</div>';
}
/* 生成图鉴强化卡分页里一张卡片的 HTML（标出稀有度与是通用还是某塔专属）*/
/* @param {object} c BUFF_POOL 的一张强化卡定义（rar、elKey、name、desc）
 * @returns {string} 含稀有度徽标、名称、归属（通用全塔 / 某塔专属 / 未知专属兜底）和描述
 *   的 HTML。RARITY 缺档次时回退 common；边框色在 rar.color 后直接拼 '55' 作透明度十六进制。
 *   只读数据、无副作用；不抽卡也不改变概率。 */
function bookBuffCard(c){
  var rar = RARITY[c.rar] || RARITY.common;
  /* v7.8：专属卡直接标出「哪座塔专属」，一眼看出这张卡是给谁的 */
  var kind = c.elKey ? ((ELEMS[c.elKey] ? ELEMS[c.elKey].name + '塔专属' : '专属强化')) : '通用（全塔）';
  return '<div style="display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:11px;'
    + 'background:rgba(28,20,52,.75);border:1px solid ' + rar.color + '55;">'
    + '<span style="flex:0 0 auto;font-size:10px;color:' + rar.color + ';border:1px solid ' + rar.color
    + ';border-radius:8px;padding:1px 6px;">' + rar.name + '</span>'
    + '<span style="flex:1;text-align:left;min-width:0;">'
    + '<span style="font-size:13.5px;font-weight:700;color:#eaf3ff;">' + c.name
    + '<span style="font-size:10.5px;font-weight:400;color:#8f83b5;"> · ' + kind + '</span></span>'
    + '<span style="display:block;font-size:11.5px;color:#7cf5c0;margin-top:1px;">' + c.desc + '</span>'
    + '</span></div>';
}
/* 生成图鉴体系分页里一张体系卡的 HTML（成员塔、等级档位加成、该体系影响什么）*/
/* @param {string} sys 体系 key（solo/group/ctrl/support）
 * @returns {string} 体系卡 HTML：遍历 ELEMS 收集成员图标+名、专属成长（同系的 upName），
 *   用 SYS_TIER 档位显示「等级总和 lv → +bonus%」，按体系说明提升的是伤害/范围/控制/光环。
 *   匿名 map 回调只负责把每个 {lv,bonus} 档位转成文字；纯只读展示，不计算玩家当前等级。 */
function bookSysCard(sys){
  var tirs = SYS_TIER[sys] || [], mem = [], i, k;
  for (k in ELEMS){ if (ELEMS[k].sys === sys) mem.push(ELEMS[k].icon + ELEMS[k].name); }
  /* 档位格式化回调：t 是 SYS_TIER 的一项 {lv, bonus}；返回「总 Lv N → +P%」文本；不改数据。 */
  var lines = tirs.map(function(t){ return '总 Lv ' + t.lv + ' → +' + Math.round(t.bonus * 100) + '%'; }).join(' · ');
  var what = (sys === 'solo') ? '伤害' : (sys === 'group') ? '范围（溅射半径/链弹）' : (sys === 'ctrl') ? '控制（减速时长与强度）' : '光环效果';
  // 各塔专属成长
  var ups = [];
  for (k in ELEMS){ if (ELEMS[k].sys === sys && ELEMS[k].upName) ups.push(ELEMS[k].icon + ELEMS[k].name + '：' + ELEMS[k].upName); }
  return '<div style="padding:9px 11px;border-radius:12px;background:rgba(28,20,52,.8);border:1px solid rgba(160,140,255,.28);text-align:left;">'
    + '<div style="font-size:14px;font-weight:700;color:#bb9cff;">' + SYS_NAME[sys] + ' <span style="font-size:11px;color:#bb9cff;">' + mem.join('、') + '</span></div>'
    + '<div class="udesc" style="font-size:11.5px;color:#bb9cff;margin-top:3px;">体系内塔的<b style="color:#ffd76a;">等级总和</b>达标 → 全体同体系塔的 <b style="color:#7cf5c0;">' + what + '</b> 提升</div>'
    + '<div style="font-size:12px;color:#ffd76a;margin-top:2px;">' + lines + '</div>'
    + (ups.length ? ('<div class="udesc" style="font-size:11.5px;color:#ffb27a;margin-top:4px;">📈 专属成长（每级）：<br>' + ups.join('<br>') + '</div>') : '')
    + '</div>';
}
/* 生成图鉴关卡分页：逐关列出波数、难度、地图与解锁状态 */
/* 资料页 HTML 生成器：无参数。
 * @returns {string} 依次拼出关卡列表（LEVELS 的 name/waves/gold）、主动技能说明（冻结冷却
 *   26 秒等静态文案）、核心机制说明、我的战绩（从 localStorage 读 td_best、td_endless_best，
 *   解析失败当 0；累加 prog.stars，显示解锁进度）。只读存储/DOM 无关，不写存储。
 * @description 技能、机制与奖励文案有写死数值，改 SKILLS/关卡/经济时需同时核对；
 *   这里不保证存档数据完整，读取抛错都由 try/catch 兜底。
 * 【2026-12-27 注】正文「主动技能」目前只硬编码了「全屏冻结（26 秒）」这一条，现行 SKILLS 共 4 个
 *   （冰冻/标记/过载/维修，解锁关卡见 SKILL_UNLOCK）；「动态造价每多建一座贵 4%」等也是静态文案。
 *   关卡列表读运行时 LEVELS 自动更新，但技能/机制描述不会自动跟随数据表，需人工同步。 */
function bookInfoCard(){
  var out = [], i, k;
  out.push('<div style="padding:10px 12px;border-radius:12px;background:rgba(28,20,52,.8);border:1px solid rgba(160,140,255,.28);text-align:left;">'
    + '<div style="font-size:14px;font-weight:700;color:#bb9cff;">🗺 关卡列表</div>');
  for (i = 0; i < LEVELS.length; i++){
    var L = LEVELS[i];
    out.push('<div style="font-size:12px;color:#bb9cff;margin-top:3px;">' + L.name
      + ' · <b style="color:#ffd76a;">' + L.waves + '</b> 波 · 初始金币 <b style="color:#ffd76a;">' + L.gold + '</b></div>');
  }
  out.push('</div>');
  out.push('<div style="padding:10px 12px;border-radius:12px;background:rgba(28,20,52,.8);border:1px solid rgba(160,140,255,.28);text-align:left;margin-top:8px;">'
    + '<div style="font-size:14px;font-weight:700;color:#bb9cff;">❄️ 主动技能</div>'
    + '<div style="font-size:12px;color:#bb9cff;margin-top:3px;">全屏冻结：所有敌人短暂冻结，冷却 <b style="color:#ffd76a;">26 秒</b>。BOSS 波与漏怪救场用。</div></div>');
  out.push('<div style="padding:10px 12px;border-radius:12px;background:rgba(28,20,52,.8);border:1px solid rgba(160,140,255,.28);text-align:left;margin-top:8px;">'
    + '<div style="font-size:14px;font-weight:700;color:#bb9cff;">⚙️ 核心机制</div>'
    + '<div style="font-size:12px;color:#bb9cff;line-height:1.7;margin-top:3px;">'
    + '· <b style="color:#ffd76a;">索敌</b>：优先打离基地最近的，路程相同打血量最低<br>'
    + '· <b style="color:#ffd76a;">狙击塔例外</b>：优先锁医疗兵 / 精英队长 / BOSS<br>'
    + '· <b style="color:#ffd76a;">出生护盾</b>：敌人出生 3 秒内受伤仅 15%<br>'
    + '· <b style="color:#ffd76a;">动态造价</b>：每多建一座贵 4%（斜率随波次升到 10%）<br>'
    + '· <b style="color:#ffd76a;">单波封顶</b>：每波最多 120 只，超出的转成敌人强度<br>'
    + '· <b style="color:#ffd76a;">悔棋</b>：新建的塔 5 秒内可全额退款'
    + '</div></div>');
  // 战绩
  var best = 0, eBest = 0;
  try { best = parseInt(localStorage.getItem('td_best') || '0', 10) || 0; } catch (e) { best = 0; }
  try { eBest = parseInt(localStorage.getItem('td_endless_best') || '0', 10) || 0; } catch (e) { eBest = 0; }
  var stars = 0;
  if (prog && prog.stars) for (k in prog.stars) stars += (prog.stars[k] || 0);
  out.push('<div style="padding:10px 12px;border-radius:12px;background:rgba(28,20,52,.8);border:1px solid rgba(160,140,255,.28);text-align:left;margin-top:8px;">'
    + '<div style="font-size:14px;font-weight:700;color:#bb9cff;">🏆 我的战绩</div>'
    + '<div style="font-size:12px;color:#bb9cff;line-height:1.8;margin-top:3px;">'
    + '最高波次 <b style="color:#ffd76a;">' + (best || '—') + '</b> · 无尽最高 <b style="color:#ffd76a;">' + (eBest || '—') + '</b> 波<br>'
    + '已解锁 <b style="color:#ffd76a;">' + ((prog && prog.unlocked) || 1) + '/' + LEVELS.length + '</b> 关 · 星数 <b style="color:#ffd76a;">' + stars + '/' + (LEVELS.length * 3) + '</b>'
    + '</div></div>');
  /* 三段战绩先各自准备数值，最后 join('') 合为一个 HTML 字符串；只做展示，空纪录用 '—'。 */
  return out.join('');
}
/* 刷新图鉴的顶部分页按钮高亮状态（当前分页高亮）*/
/* 根据全局 bookTab 切换八个页签按钮的内联配色：当前页金边金字暗金底，其余蓝紫底。
 * @returns {void} 无参数无返回值；按钮缺失逐个跳过，只写 style，不改 bookTab 也不重绘内容。
 * ids 映射要与 HTML 页签 id、22-boot.js 的点击绑定以及 bookRender 的分支保持同步。 */
function bookRenderTabs(){
  var ids = { mob:'bookTabMob', tower:'bookTabTower', reso:'bookTabReso', buff:'bookTabBuff', sys:'bookTabSys', info:'bookTabInfo', wx:'bookTabWx', ach:'bookTabAch' };
  for (var key in ids){
    var el = document.getElementById(ids[key]);
    if (!el) continue;
    var on = (bookTab === key);
    el.style.borderColor = on ? '#ffd76a' : 'rgba(150,130,220,.3)';
    el.style.color = on ? '#ffd76a' : '#eaf3ff';
    el.style.background = on ? 'rgba(80,60,20,.9)' : 'rgba(40,60,100,.85)';
  }
}
/* 图鉴主渲染：按当前分页（怪物/炮塔/共鸣/强化卡/体系/关卡/成就/天气）拼出整块内容 */
/* 按当前 bookTab 生成整个图鉴内容并写入 DOM（唯一不重建的是它外部创建一次的详略按钮）。
 * @returns {void} 无返回值；副作用：改 lastPanel='book'，写 #bookList.innerHTML、更新
 *   #bookSub 副标题、首次必要时插入 #bookBriefBtn、安装共鸣树委托、刷新页签高亮。
 *   本函数不读写 localStorage、不改变战斗数值；各卡片数据均为本地常量表。
 * @description 流程：按 bookTab 走共鸣/强化卡/体系/天气/成就/资料分支，未知或 mob/tower
 *   走怪物或炮塔列表 → 一次性写入 innerHTML → 确保详略按钮存在并补副标题 → 绑树事件/
 *   刷高亮。大量 filter/map/forEach 回调只做分组、排序或渲染文案，见各分支说明。 */
function bookRender(){
  lastPanel = 'book';
  var list = document.getElementById('bookList');
  var h = '', i, keys;
  if (bookTab === 'reso'){
    /* ===== v8.16 树状分组：点哪个看哪个，也能一键全部展开 ===== */
    if (!RESO_NAMED['fire+ice']) buildResoNamed();
    if (!resoOpenGroups) resoOpenGroups = { special:false, two:true, three:false, four:false };
    /* 共鸣页四个可折叠分组：special 取旧手写 RESO_LIST 中的「共振/增幅场」两行；two/three/
     * four 用 resoAllCombos(n) 枚举 7 座攻击塔的所有组合。items 与 combos 二选一。 */
    var groups = [
      { key:'special', title:'✨ 特殊共鸣（共振 / 增幅场）', items: RESO_LIST.filter(function(r){ return r[1] === '共振' || r[1] === '增幅场'; }) },
      { key:'two',   title:'🔗 两两共鸣',  combos: resoAllCombos(2) },
      { key:'three', title:'⭐ 三元素共鸣', combos: resoAllCombos(3) },
      { key:'four',  title:'🌌 四元素共鸣', combos: resoAllCombos(4) }
    ];
    /* 默认只展开「两两共鸣」，其余收起 —— 不把 100+ 条堆在一屏（状态由全局变量持有） */
    var allOpen = resoOpenGroups.special && resoOpenGroups.two && resoOpenGroups.three && resoOpenGroups.four;
    h += '<button class="btn" id="resoAllBtn" style="padding:8px 12px;font-size:12.5px;width:100%;margin-bottom:6px;'
       + 'border-color:rgba(180,160,255,.5);background:rgba(32,22,60,.9);color:#cfc4ff;">'
       + (allOpen ? '📕 全部收起' : '📖 全部展开（把 100+ 种组合一次看完）') + '</button>';
    /* 分组渲染回调：g 是 groups 中一项。读全局 resoOpenGroups[g.key] 决定箭头和是否展开；
     * 标题右侧显示条目数；展开时 items 逐行转 bookResoCard，combos 则把每个元素组合经
     * resoIconOf 转成图标 + 连接、resoNameOf 查名和效果，再拼成同样三元组卡片。无返回值。 */
    groups.forEach(function(g){
      var open = !!resoOpenGroups[g.key];
      var cnt = g.items ? g.items.length : g.combos.length;
      h += '<button class="btn" data-reso-group="' + g.key + '" style="padding:9px 12px;font-size:13px;width:100%;'
        + 'text-align:left;margin-top:5px;border-color:rgba(160,140,255,.35);background:rgba(20,32,54,.85);color:#bb9cff;">'
        + (open ? '▼ ' : '▶ ') + g.title + '<span style="float:right;font-size:11px;color:#8f83b5;">' + cnt + ' 种</span></button>';
      if (!open) return;
      if (g.items){
        for (i = 0; i < g.items.length; i++) h += bookResoCard(g.items[i], i);
      } else {
        for (i = 0; i < g.combos.length; i++){
          var c = g.combos[i];
          var ic = c.map(resoIconOf).join(' + ');
          var nm = resoNameOf(c);
          h += bookResoCard([ic, nm[0], nm[1]], i);
        }
      }
    });
  } else if (bookTab === 'buff'){
    var order = { epic:0, rare:1, common:2 };
        /* 排序器：稀有度从高到低（史诗 → 稀有 → 普通）*/
    /* Array.sort 比较器：a、b 是强化卡；用 order 映射成 0/1/2，数字小排前面，未知稀有度按 9
     * 放末尾；相同档位返回 0 保持现代引擎的稳定排序。只用于图鉴展示顺序，不改变抽卡权重。 */
    var byRar = function(a, b){ return (order[a.rar] || 9) - (order[b.rar] || 9); };
        /* 生成强化卡图鉴里的分组标题行（组名 + 本组卡片数量）*/
    /* 内部标题构造器：@param {string} t 分组名；@param {number} n 卡片数；@returns {string} HTML。 */
    var bTitle = function(t, n){
      return '<div style="font-size:12px;font-weight:700;color:#ffd76a;text-align:left;margin:8px 0 5px;">'
        + t + '<span style="font-size:10.5px;font-weight:400;color:#a894d8;"> · ' + n + ' 张</span></div>';
    };
    h += '<div style="font-size:11.5px;color:#a894d8;text-align:left;margin-bottom:4px;">'
       + '每波三选一 · 越到后期越容易抽到高级卡（稀有 +1.6/波、史诗 +3.2/波 权重）<br>'
       + '🗼 <b>专属强化</b>只强化对应那一座塔，且只会从「你已经建了的塔」里刷出来</div>';
    /* —— v7.8 ① 通用卡 —— */
    /* filter 回调：无 elKey 的是通用卡（全塔可用）；再按稀有度排序展示。 */
    var genCards = BUFF_POOL.filter(function(b){ return !b.elKey; }).sort(byRar);
    h += bTitle('🌐 通用强化卡', genCards.length);
    for (i = 0; i < genCards.length; i++) h += bookBuffCard(genCards[i]);
    /* —— v7.8 ② 炮塔专属卡：按塔分组，每塔 4 张 —— */
    /* filter 回调：有 elKey 的卡是某座塔专属，按 ELEMS 登记顺序分组、组内按稀有度排。 */
    var expAll = BUFF_POOL.filter(function(b){ return b.elKey; });
    h += bTitle('🗼 炮塔专属强化卡', expAll.length);
    for (var ek in ELEMS){
      /* 每座塔只筛 elKey 等于自身 key 的专属卡；没有专属卡的塔不显示空分组。 */
      var myCards = expAll.filter(function(b){ return b.elKey === ek; }).sort(byRar);
      if (!myCards.length) continue;
      h += '<div style="font-size:11.5px;color:' + ELEMS[ek].color + ';text-align:left;margin:6px 0 3px;">'
         + ELEMS[ek].icon + ' ' + ELEMS[ek].name + '塔 <span style="color:#8f83b5;">（' + myCards.length + ' 张）</span></div>';
      for (i = 0; i < myCards.length; i++) h += bookBuffCard(myCards[i]);
    }
  } else if (bookTab === 'sys'){
    var sysKeys = ['solo', 'group', 'ctrl', 'support'];
    for (i = 0; i < sysKeys.length; i++) h += bookSysCard(sysKeys[i]);
  } else if (bookTab === 'wx'){
    /* v8.18 天气页：全部由 WEATHERS 生成，当前生效的那一条标出来 */
    var _wcur = (typeof weather === 'string') ? weather : 'none';
    /* 顶部说明把切换规则（前 3 波平稳、第 4 波起每 3 波换）写死为文案；下面的 map 回调
     * 把 WEATHER_KEYS 中每个 key 变成「图标+名称」，显示天气循环顺序。实际轮换由
     * 10-waves.js 负责，改规则要同步这里、WEATHERS/WEATHER_KEYS/WX_ADVICE。 */
    /* 下面 map 的匿名回调把 WEATHER_KEYS 每个天气 key 转成「图标+显示名」，用于展示固定轮换顺序。 */
    h += '<div style="font-size:11.5px;color:#a894d8;text-align:left;margin-bottom:5px;">'
       + '前 3 波固定「平稳」当新手缓冲，<b style="color:#ffd76a;">第 4 波起每 3 波换一次</b>，'
       + '切换前一波会在顶部预告栏提示<br>'
       + '顺序固定循环：' + WEATHER_KEYS.map(function(k){ return WEATHERS[k].icon + WEATHERS[k].name; }).join(' → ')
       + '<br>天气<b style="color:#7cf5c0;">同时影响你的塔与敌人</b> —— 有得有失，别一套阵容打到底</div>';
    var _wkeys = ['none'].concat(WEATHER_KEYS);
    for (i = 0; i < _wkeys.length; i++) h += bookWeatherCard(_wkeys[i], _wcur);
  } else if (bookTab === 'ach'){
    /* v8.21 成就页：已达成的高亮，未达成的置灰并给出条件 */
    h += '<div style="font-size:11.5px;color:#a894d8;text-align:left;margin-bottom:6px;">'
       + '已达成 <b style="color:#ffd76a;">' + achCount() + ' / ' + ACHIEVEMENTS.length + '</b>'
       + '　·　成就跟着存档走，删档会一起清掉</div>';
    var got = achCount();
    for (i = 0; i < ACHIEVEMENTS.length; i++) h += bookAchCard(ACHIEVEMENTS[i]);
    if (got >= ACHIEVEMENTS.length) h += '<div style="font-size:12px;color:#ffd76a;text-align:center;margin-top:6px;">🏆 全部达成，你就是共鸣之塔的主人</div>';
  } else if (bookTab === 'info'){
    h = bookInfoCard();
  } else {
    /* 最后兜底：mob 显示怪物列表，其余（含 tower 或未知分页值）显示炮塔列表；每项转对应
     * 卡片函数拼 HTML。正常页签都在上面分支处理，这里不需要另写数据。 */
    keys = (bookTab === 'mob') ? bookMobKeys() : bookTowerKeys();
    for (i = 0; i < keys.length; i++) h += (bookTab === 'mob') ? bookMobCard(keys[i]) : bookTowerCard(keys[i]);
  }
  if (list) list.innerHTML = h;
  var _bt2 = document.getElementById('bookList');        /* v8.14：图鉴顶部也能切详略（文字最多的界面） */
  if (_bt2 && !document.getElementById('bookBriefBtn')){
    /* 详情/简略切换按钮在 #bookList 外层只创建一次（判断 id 是否存在），所以重绘 innerHTML
     * 不会删掉它。点击回调阻止冒泡并 toggleUiBrief()，由该函数更新全局文字模式/各界面文案；
     * 按钮初始文案按 UI_BRIEF 选择「显示完整说明」或「收起说明」。 */
    var bb = document.createElement('button');
    bb.className = 'btn'; bb.id = 'bookBriefBtn';
    bb.style.cssText = 'padding:7px 12px;font-size:12px;margin-bottom:6px;border-color:rgba(180,160,255,.45);background:rgba(32,22,60,.9);color:#cfc4ff;';
    bb.innerHTML = UI_BRIEF ? '📖 显示完整说明' : '📄 收起说明';
    bb.addEventListener('click', function(ev){ ev.stopPropagation(); toggleUiBrief(); });
    if (_bt2.parentNode && _bt2.parentNode.insertBefore) _bt2.parentNode.insertBefore(bb, _bt2);
  }
  var sub = document.getElementById('bookSub');
  if (sub){
    /* 副标题按分页汇报数量/玩法摘要。共鸣那项 7*6/2 + 35 + 35 = 21+35+35 = 91 是 7 座攻击塔
     * 取 2/3/4 个的组合总数（C(7,2)+C(7,3)+C(7,4)），不含 special 分组的共振/增幅场；
     * 天气 +1 是把平稳 none 也算一种。新增塔或改计数口径须同步公式和文案。 */
    sub.textContent = (bookTab === 'mob') ? ('共 ' + bookMobKeys().length + ' 种敌人 · 特性决定该用什么塔打')
      : (bookTab === 'tower') ? ('共 ' + bookTowerKeys().length + ' 种塔 · 相邻不同元素触发共鸣')
      : (bookTab === 'reso') ? ('共 ' + (7 * 6 / 2 + 35 + 35) + ' 种组合（2/3/4 元素）· 点分组标题展开')
      : (bookTab === 'buff') ? ('共 ' + BUFF_POOL.length + ' 张强化卡 · 每波三选一')
      : (bookTab === 'wx') ? ('共 ' + (WEATHER_KEYS.length + 1) + ' 种天气 · 每 3 波切换 · 有得有失')
      : (bookTab === 'ach') ? ('共 ' + ACHIEVEMENTS.length + ' 个成就 · 已达成 ' + achCount() + ' 个')
      : (bookTab === 'sys') ? ('四大体系 · 体系内等级总和达标即全队加成')
      : '关卡 / 技能 / 核心机制 / 你的战绩';
  }
  bindResoTreeClicks();
  bookRenderTabs();
}
/* 打开图鉴：记住并冻结战场状态，隐藏首页，渲染当前分页 */
/* @param {string} [tab] 要切换到的分页 key；不传/假值保留当前 bookTab。
 * @returns {void} 副作用：先确保委托监听存在，记录 menuPause 原值到 bookPausePrev；仅当
 *   战场 running 时把 menuPause 设 true 冻结（不修改 running/paused）；藏 #startOv、标记
 *   教学看过图鉴、显示 #bookOv、调用 bookRender 并播点击音。不写存储。 */
function bookShow(tab){
  bindResoTreeClicks();
  if (tab) bookTab = tab;
  bookPausePrev = menuPause;                  /* 记录打开前的状态 */
  if (running) menuPause = true;              /* 战场在跑 → 冻结（首页打开时 running=false，不动状态） */
  /* 2026-12-26：首页淡出、图鉴淡入；menuPause 已在本函数开头同步冻结战场。 */
  var so = document.getElementById('startOv'); if (so) tdOvHide(so);
  tutMarkBook();                                   /* v9.9：教学第 9 步判定「打开过图鉴」*/
  var bv = document.getElementById('bookOv'); if (bv) tdOvShow(bv);
  bookRender();
  SFX.click();
}
/* 关闭图鉴并恢复打开前的战场状态，重新显示首页 */
/* 无参数无返回值；隐藏 #bookOv、显示 #startOv、把 menuPause 恢复为打开前的 bookPausePrev，
 * 播点击音。它不重置 running/paused，也不重新渲染图鉴；从首页打开时只是回首页，从游戏
 * 暂停菜单打开则恢复此前是否冻结。 */
function bookHide(){
  /* 2026-12-26：图鉴淡出、首页淡入；menuPause 照旧在这里同步恢复。 */
  var bv = document.getElementById('bookOv'); if (bv) tdOvHide(bv);
  var so = document.getElementById('startOv'); if (so) tdOvShow(so);
  menuPause = bookPausePrev;                  /* 恢复成打开之前的状态 */
  SFX.click();
}
/* 打开选关页：按已解锁进度渲染蜿蜒排列的关卡节点地图（PVZ 风格节点 + 连线）*/
/* 重建并显示关卡选择地图，同时结束教学（若在教学中）。
 * @returns {void} 无返回值；副作用：hideAll 收起旧弹层并刷首页、改 #lvList 内容、按存档
 *   创建关卡/无尽/每日节点、点击进入对应流程、异步滚动到当前进度，最后显示 #levelsOv。
 *   只读 prog、LEVELS 与无尽存档；不改进度/不写存储（点击节点后的开局函数才写）。
 * @description 普通关节点是横向可滚动的蜿蜒节点：编号按钮的 status 由解锁/星数决定，
 *   标题 tooltip 显示关名、波数、初始金币、最佳。后面追加无尽「终局节点」、每日挑战
 *   节点，最后用短横线连接相邻节点。节点与文字、按钮都靠 DOM API 创建；数字/文案直接拼。 */
function showLevels(){
  tutorialExit();      /* TUTORIAL_PATCH_V1：回到选关页 = 教学结束（不在教学中时为空操作）*/
  hideAll();
  var wrap = document.getElementById('lvList'); wrap.innerHTML = '';
  /* ===== v8.4 关卡地图（PVZ 风格）：可左右滑动的一串关卡节点，上下蜿蜒起伏，节点之间用连线串起来 ===== */
  var nodes = [];
  for (var i = 0; i < LEVELS.length; i++){
    /* 立即执行函数把循环变量 i 按值捕获成每轮独立的参数：按钮点击是异步的，若闭包直接
     * 引用 var i，所有节点都会拿到循环结束后的同一个索引。每个 IIFE 创建一个关卡节点并 push。 */
    (function(i){
      var L = LEVELS[i], locked = i >= prog.unlocked;
      /* prog.unlocked 从 1 计数（已解锁的关卡数），关卡索引从 0 开始，所以 i >= unlocked
       * 是锁定；best/stars 缺失都按 0（旧档字段已由 17-flow.js 初始化）。 */
      var best = prog.best[i] || 0, st = prog.stars[i] || 0;
      /* 用 sin 生成确定性的上下起伏：索引 0 为 0，后面每关约错开 32px 内，避免随机导致
       * 每次重绘地图变形。46 是基础上边距，给起伏留出空间。 */
      var yOff = Math.round(Math.sin(i * 0.85) * 32);
      var node = document.createElement('div');
      node.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:1px;width:84px;flex:0 0 auto;'
        + 'margin-top:' + (46 + yOff) + 'px;';
      var b = document.createElement('button');
      b.className = 'btn';
      b.style.cssText = 'width:56px;height:56px;border-radius:50%;padding:0;font-size:18px;font-weight:800;'
        + (locked ? 'opacity:.42;background:rgba(48,40,70,.85);border-color:rgba(140,125,175,.4);'
          : (st > 0 ? 'border-color:rgba(255,210,110,.9);background:linear-gradient(180deg,rgba(150,100,20,.96),rgba(88,54,10,.96));color:#ffe6a8;'
                    : 'border-color:rgba(140,240,180,.7);background:linear-gradient(180deg,rgba(22,86,64,.96),rgba(12,52,40,.96));color:#c8ffe4;'));
      b.textContent = locked ? '🔒' : String(i + 1);
      b.title = L.name + ' · ' + L.waves + ' 波 · 初始金币 ' + L.gold + (best ? ' · 最佳 ' + best + ' 波' : '');
      /* 只有未锁节点可点：同样用 IIFE 捕获的 i 启动对应关卡并阻止冒泡；锁定按钮无监听。 */
      if (!locked) b.addEventListener('click', function(e){ e.stopPropagation(); startLevel(i); });
      node.appendChild(b);
      var sn = document.createElement('div');
      sn.style.cssText = 'font-size:10px;height:13px;color:#ffd76a;letter-spacing:1px;';
      sn.textContent = st > 0 ? starStr(st) : (locked ? '' : '未通关');
      node.appendChild(sn);
      var nm = document.createElement('div');
      nm.style.cssText = 'font-size:10px;color:#bb9cff;white-space:nowrap;';
      /* 关卡名常是「前缀·短名」；节点窄，只显示分隔点后的短名，没有分隔点就用全名并 trim。 */
      nm.textContent = (L.name.split('·')[1] || L.name).trim();
      node.appendChild(nm);
      var wv = document.createElement('div');
      wv.style.cssText = 'font-size:9px;color:#8f83b5;';
      wv.textContent = L.waves + '波';
      node.appendChild(wv);
      nodes.push(node);
    })(i);
  }
  /* 无尽模式作为地图末尾的「终局节点」 */
  /* 无尽终局节点 IIFE：快照解锁状态 u、历史最高 eb、当前无尽存档 svNow 来定外观/事件。
   * 已解锁且有存档→点击 resumeEndless 续玩；只解锁无存档→startEndless；未解锁无事件。 */
  (function(){
    var u = endlessUnlocked(), eb = endlessBest(), svNow = loadEndlessSave();
    var node = document.createElement('div');
    node.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:1px;width:92px;flex:0 0 auto;margin-top:52px;';
    var b = document.createElement('button');
    b.className = 'btn'; b.id = 'endlessBtn';
    b.style.cssText = 'width:62px;height:62px;border-radius:50%;padding:0;font-size:22px;font-weight:800;'
      + (u ? 'border-color:rgba(255,200,90,.85);background:linear-gradient(180deg,rgba(160,96,18,.96),rgba(96,54,10,.96));color:#ffe6a8;'
           : 'opacity:.42;background:rgba(48,40,70,.85);border-color:rgba(140,125,175,.4);');
    b.textContent = u ? '♾' : '🔒';
    b.title = '无尽模式：波次无上限' + (eb > 0 ? ' · 最高 ' + eb + ' 波' : '');
    if (u && svNow) b.addEventListener('click', function(e){ e.stopPropagation(); resumeEndless(); });
    else if (u) b.addEventListener('click', function(e){ e.stopPropagation(); startEndless(); });
    node.appendChild(b);
    var sn = document.createElement('div');
    sn.style.cssText = 'font-size:10px;height:13px;color:#ffd76a;';
    sn.textContent = eb > 0 ? ('最高' + eb + '波') : (svNow ? ('存到' + svNow.wave + '波') : '');
    node.appendChild(sn);
    var nm = document.createElement('div');
    nm.style.cssText = 'font-size:10.5px;color:#ffd08a;white-space:nowrap;font-weight:700;';
    nm.textContent = svNow && u ? '继续无尽' : '无尽模式';
    node.appendChild(nm);
    var wv = document.createElement('div');
    wv.style.cssText = 'font-size:9px;color:#8f83b5;';
    wv.textContent = u ? '无上限' : '需先通关第 1 关';
    node.appendChild(wv);
    nodes.push(node);
  })();
  /* v8.9 每日挑战节点（放在无尽之后，金色描边 + 今日种子） */
  /* 每日节点 IIFE：todaySeed 生成今日确定性种子，buildDailyMods 取得今日规则（tooltip 用
   * dailyDesc 摘要），dailyDoneToday 判断是否已通关。点击始终 startDaily(true) 进入今日挑战；
   * 底部编号只取种子字符串后四位，是展示用短码，不参与每日判定。 */
  (function(){
    var ds = todaySeed(), dm = buildDailyMods(ds), done = dailyDoneToday();
    var node = document.createElement('div');
    node.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:1px;width:96px;flex:0 0 auto;margin-top:46px;';
    var b = document.createElement('button');
    b.className = 'btn'; b.id = 'dailyBtn';
    b.style.cssText = 'width:62px;height:62px;border-radius:50%;padding:0;font-size:20px;font-weight:800;'
      + 'border-color:rgba(255,140,200,.85);background:linear-gradient(180deg,rgba(120,24,86,.96),rgba(70,12,50,.96));color:#ffd0ee;';
    b.textContent = '📅';
    b.title = '每日挑战 #' + ds + '：' + dailyDesc(dm);
    b.addEventListener('click', function(e){ e.stopPropagation(); startDaily(true); });
    node.appendChild(b);
    var sn = document.createElement('div');
    sn.style.cssText = 'font-size:10px;height:13px;color:#ffd0ee;';
    sn.textContent = done ? '已通关' : '今日';
    node.appendChild(sn);
    var nm = document.createElement('div');
    nm.style.cssText = 'font-size:10.5px;color:#ffb0dd;white-space:nowrap;font-weight:700;';
    nm.textContent = '每日挑战';
    node.appendChild(nm);
    var wv = document.createElement('div');
    wv.style.cssText = 'font-size:9px;color:#8f83b5;';
    wv.textContent = '#' + String(ds).slice(4);
    node.appendChild(wv);
    nodes.push(node);
  })();
  /* 节点之间画连线（垂直位置取两侧节点中点，形成蜿蜒路径感） */
  /* 遍历节点构造连线：nodes[0] 前不画线；其余每轮先 computed 上一节点与当前节点的 marginTop
   * 的数值（parseFloat，缺省 0）作为纵向中心，取平均再加 26px 对齐 56px 圆形按钮中心附近，
   * 四舍五入成像素；22×3 的渐变小横条插在节点前。最后按 连线、节点 顺序 append 到 #lvList。 */
  for (var n = 0; n < nodes.length; n++){
    if (n > 0){
      var prevTop = parseFloat(nodes[n - 1].style.marginTop) || 0;
      var curTop = parseFloat(nodes[n].style.marginTop) || 0;
      var link = document.createElement('div');
      link.style.cssText = 'flex:0 0 auto;width:22px;height:3px;border-radius:2px;margin-top:'
        + Math.round((prevTop + curTop) / 2 + 26) + 'px;'
        + 'background:linear-gradient(90deg,rgba(180,160,255,.28),rgba(180,160,255,.62));';
      wrap.appendChild(link);
    }
    wrap.appendChild(nodes[n]);
  }
  /* 打开时自动滚到「当前进度」那一关（不用手动划半天） */
  /* 延迟 40ms 等浏览器完成节点布局后再滚动：定时器无参回调，取 #lvMapWrap 滚动容器，
   * target=unlocked-1 夹到有效关卡范围（不滚到无尽/每日），用 offsetLeft 把目标节点居中
   * （减可视宽度一半再 +40 调整窄按钮中心），scrollLeft 不能为负。容器/节点不存在就跳过。 */
  setTimeout(function(){
    var w = document.getElementById('lvMapWrap');
    if (!w) return;
    var target = Math.min(Math.max(0, prog.unlocked - 1), LEVELS.length - 1);
    if (nodes[target]) w.scrollLeft = Math.max(0, nodes[target].offsetLeft - w.clientWidth / 2 + 40);
  }, 40);
  /* ♾ 无尽模式：至少通关过第 1 关才解锁（prog.unlocked >= 2 或 prog.best[0] 存在） */
  /* 2026-12-27 修：上方地图里已经有一个圆形节点使用 #endlessBtn，这里原先也给全宽按钮写同一个 id，
   * 造成 DOM 里两个 #endlessBtn（getElementById 只会拿到第一个，CSS/无障碍关联也可能串）。
   * 现在全宽按钮改用唯一 id #endlessQuickBtn；两处仍是各管各的文案和点击监听（同为继续/开始无尽），
   * 只是 id 不再冲突。现有样式都按 .btn + 内联 style 写，没有 #endlessBtn 的 CSS 选择器；
   * 测试与外部脚本若按 id 找入口，请认地图圆形节点 #endlessBtn，宽按钮是 #endlessQuickBtn。 */
  (function(){
    var u = endlessUnlocked(), eb = endlessBest();
    var eb2 = document.createElement('button');
    eb2.className = 'btn';
    eb2.id = 'endlessQuickBtn';
    var svNow = loadEndlessSave();   // 有存档则显示「继续无尽」
    eb2.style.cssText = 'margin-top:8px;padding:13px 18px;font-size:15px;letter-spacing:2px;width:100%;'
      + (u ? 'border-color:rgba(255,200,90,.6);background:linear-gradient(180deg,rgba(150,90,20,.9),rgba(90,50,12,.9));color:#ffe6a8;'
           : 'opacity:.4;background:rgba(48,40,70,.7)');
    if (u && svNow){
      eb2.textContent = '💾 继续无尽 · 第 ' + svNow.wave + ' 波' + (eb > 0 ? '   （最高 ' + eb + ' 波）' : '');
      eb2.style.cssText = 'margin-top:8px;padding:13px 18px;font-size:15px;letter-spacing:2px;width:100%;'
        + 'border-color:rgba(120,255,190,.65);background:linear-gradient(180deg,rgba(20,110,80,.92),rgba(10,60,46,.92));color:#b6ffe0;';
      eb2.addEventListener('click', function(e){ e.stopPropagation(); resumeEndless(); });
    } else {
      eb2.textContent = '♾ 无尽模式' + (eb > 0 ? '   最高' + eb + '波' : (u ? '   波次无上限' : '')) + (u ? '' : '   🔒');
      if (u) eb2.addEventListener('click', function(e){ e.stopPropagation(); startEndless(); });
    }
    wrap.appendChild(eb2);
  })();
  tdOvShow('levelsOv');   // 2026-12-26：关卡地图构建完毕后再淡入（首帧就是完整节点）
}
/* ==== TUTORIAL_PATCH_V1 : 新手教学关（独立配置 + 5 步分步引导）====
   设计约束：
     · 教学配置独立于 LEVELS 数组（不新增关卡项 → 选关页仍是「5 关 + 无尽」= 6 项）；
     · 【2026-12-27 注】「5 关」是旧口径：现行选关页是 15 关 + 无尽 + 每日挑战三个入口（教学不进选关地图）；
       教学配置独立于 LEVELS 的约束保持不变。
     · 教学模式全部走本段新增代码：startLevel 只在「有待发放的教学奖励」时多结算一次金币；
     · startTutorial() 复制 startLevel 的重置骨架（startLevel 既有行为保持不变）；
     · 教学通关不写 prog.unlocked / prog.best / prog.stars（不污染正式进度与选关）；
     · 纯 ES5：只用 var / function，无 let / const / 箭头函数 / 模板字符串。 */
var TUTORIAL = {
  name: '🎓 新兵训练',
  waves: 8,                                /* v9.9 教学关波数：够走完 10 步完整引导（含技能/天气/图鉴） */
  gold: 720,                               /* v9.9 教学关初始金币：够「建塔+共鸣+升 Lv3 精通+卖塔+补塔」，不卡进度 */
  diff: 0.90,                              /* 与 LEVELS 结构对齐（波次公式与关卡无关，当前不读取）*/
  /* 三段直廊（右行 → 下行 → 左行，共 22 格）：路径够长、转折简单，两侧留出大块空地便于演示共鸣 */
  path: [[0,3],[12,3],[12,7],[0,7]]
};
var tutorial = false;      /* true = 当前处于教学关（教学关之外恒为 false）*/
var tutStep = 1;           /* 当前任务步骤 1..TUT_TOTAL */
var tutBuffCount = 0;      /* 玩家累计点过强化卡 / 跳过按钮的次数 */
var tutStep4Base = 0;      /* 进入「选卡」那一步时的计数快照：只认本步之后的点击 */
var tutSellBase = -1;      /* 进入「出售」那一步时的塔数快照 */
var tutWxOpen = false;     /* 天气面板是否打开过 */
var tutBookOpen = false;   /* 图鉴是否打开过 */
var TUT_TOTAL = 0;         /* v9.9：弱指引改造 —— 任务清单整个撤掉（毛毛：「要弱指引，不要强制，
                              让玩家一种是他自己发现的感觉」），教学关不再派任务 */
var TUT_HINT_TXT = '（建议先过教学）';   /* 仅用于清理可能残留的旧后缀，不再追加（毛毛要求：主按钮就叫「开始防御」）*/
/* ══════════════════════════════════════════════════════════════════════════
 * v9.9 弱指引（毛毛要求：「要弱指引，不要强制，让玩家一种是他自己发现的感觉」）
 *
 * 做法：**没有任务清单、不挡任何操作、不做任何判定**。
 *   只在玩家【第一次做出某个动作之后】，从屏幕顶部飘一行小字，4 秒自己淡掉。
 *   所以顺序永远是「玩家先做，系统后提一句」—— 提示是回响，不是要求。
 *   每类提示一辈子只出现一次（HINT_SEEN 记账），不刷屏、不啰嗦。
 * ══════════════════════════════════════════════════════════════════════════ */
var HINT_SEEN = {};
var hintEl = null, hintTimer = 0;
/* 顶部弱提示：淡入 → 停留 4 秒 → 淡出；pointer-events:none，不挡点击 */
/* 在屏幕顶部显示一行弱引导提示（不是强制任务）。
 * @param {string} text 提示正文（调用方会自行加上 💡 等前缀）
 * @returns {void} 首次调用创建/追加 #hintLine 到 #wrap（缺省 body），后续复用同一元素；
 *   设 className='on' 触发淡入，清掉上一个定时器，再预约 4200ms 后把 className 清空淡出。
 *   CSS 负责 pointer-events:none 不挡点击；不写存档、不改教学步骤/战场状态。 */
function showHint(text){
  if (!hintEl){
    hintEl = document.createElement('div');
    hintEl.id = 'hintLine';
    (document.getElementById('wrap') || document.body).appendChild(hintEl);
  }
  hintEl.textContent = text;
  hintEl.className = 'on';
  if (hintTimer) clearTimeout(hintTimer);
  /* 4200ms 定时回调：若提示元素还在，清空 className 触发 CSS 淡出；元素复用不删除。
   * 再次 showHint 会先 clearTimeout 旧定时器，避免旧回调提前关闭新提示。 */
  hintTimer = setTimeout(function(){ if (hintEl) hintEl.className = ''; }, 4200);
}
/* 同一类弱提示只触发一次。
 * @param {string} key 内存去重键（调用方按提示类别命名）；@param {string} text 提示正文
 * @returns {void} 未见过则记 HINT_SEEN[key]=1 并 showHint('💡 '+text)；已见直接返回。
 * 只改内存，刷新即重置；不会把提示状态写进存档。 */
function hintOnce(key, text){
  if (HINT_SEEN[key]) return;      /* 一辈子只说一次 */
  HINT_SEEN[key] = 1;
  showHint('💡 ' + text);
}
var TUT_STEPS = [];                /* 保留空数组：老代码里的下标访问不会崩 */
/* 说明：从 v9.9 起教学改为上方「弱指引」；TUT_TOTAL=0、TUT_STEPS=[]，旧的任务推进/任务条
 * 代码保留只为不破坏调用点。tutAdvance 因 tutStep>=TUT_TOTAL 会立即返回；tutMark/
 * tutTick 等仍维护旧计数或空转，不驱动任何可见任务。下方 showHint/hintOnce 才是现行提示。
 * HINT_SEEN 只是内存对象、不写入 localStorage，因此原注释说的「一辈子」实际是本次页面
 * 生命周期内（刷新/重开后清零），别把它当持久已读存储。 */
/* 刷新教学任务条上的文字（任务 2/5：xxx）*/
/* 旧任务条文字刷新，已被 v10.0 退役：无参数无返回值，取 #tutBar 存在就置空文本，避免旧文案
 * 残留（例如「任务 1/0：undefined」）。不显示任务条、不推进教学。 */
function tutBarText(){
  /* v10.0：任务条退役，这里不再产出任何「任务 N/M」文案（保留空函数以免旧调用点报错）*/
  var el = document.getElementById('tutBar');
  if (!el) return;
  el.textContent = '';
}
/* 同步教学任务条的显示/隐藏与内容（非教学关隐藏）*/
/* 旧任务条同步函数：无参数无返回值；#tutBar 存在时一律 display:'none'（任务条已退役）。
 * 被 hideAll、开局、教学退出/通关等大量调用，保留空语义避免旧调用点报错；不要误以为它
 * 还在根据 tutorial 展示任务。 */
function tutBarSync(){
  var el = document.getElementById('tutBar');
  if (!el) return;
  /* v10.0 修 bug（毛毛截图：教学关里还挂着「任务 1/0：undefined」）：
     任务清单已撤（TUT_TOTAL=0、TUT_STEPS=[]），但这里还在按 tutorial 显示任务条，
     于是拼出 1/0 与 undefined。现改为**永远隐藏**，任务条正式退役。 */
  el.style.display = 'none';
}
/* 记录一次教学旧步骤事件：@param {string} kind 事件类别；当前只认 'buff'，会把 tutBuffCount+1，
 * 其它值忽略。@returns {void}；不显示提示、不写存储。新弱指引不依赖它。 */
function tutMark(kind){ if (kind === 'buff') tutBuffCount++; }      /* 第 4 步：点过强化卡 / 跳过 */
/* 旧步骤判定：是否有任一塔升到 2 级。@returns {boolean}；只读 towers，无副作用。 */
function tutAnyLv2(){                                              /* 第 3 步：任一塔升到 Lv2 */
  for (var i = 0; i < towers.length; i++){ if (towers[i].lv >= 2) return true; }
  return false;
}
/* 旧步骤判定：是否有任一塔已选择精通分支。@returns {boolean}；只读 towers，无副作用。 */
function tutAnySpec(){                                             /* 第 4 步：任一塔选了精通分支 */
  for (var i = 0; i < towers.length; i++){ if (towers[i].spec) return true; }
  return false;
}
/* 旧步骤判定：是否任一主动技能进入计时（t>0）。@returns {boolean}；SKILLS 未定义时安全返回
 * false，元素为空也跳过。只读技能表，不释放技能。 */
function tutSkillFired(){                                          /* 第 7 步：任一主动技能进入冷却 = 放过技能 */
  if (typeof SKILLS === 'undefined') return false;
  for (var i = 0; i < SKILLS.length; i++){ if (SKILLS[i] && SKILLS[i].t > 0) return true; }
  return false;
}
/* 旧步骤判定：场上是否已有两座四邻相邻且元素不同的塔。@returns {boolean}；遍历每座塔的
 * 上下左右四个方向，用 towerAt 取格子，存在不同元素邻居即 true。只读塔/网格，无副作用。 */
function tutHasAdjDiff(){                                          /* 第 2 步：存在相邻的不同元素塔（共鸣）*/
  var nb = [[1,0],[-1,0],[0,1],[0,-1]];
  for (var i = 0; i < towers.length; i++){
    var t = towers[i];
    for (var k = 0; k < 4; k++){
      var o = towerAt(t.c + nb[k][0], t.r + nb[k][1]);
      if (o && o.elem !== t.elem) return true;
    }
  }
  return false;
}
/* 教学推进到下一步：更新任务条；进入第 4 步时记录基准计数，只认本步之后的点击 */
/* 旧任务步骤的推进函数（现基本不生效）。无参数无返回值。
 * @description 当前 TUT_TOTAL=0，因此 tutorial 为真时 tutStep(1)>=0 会立即 return；即使
 * 强行改大 TUT_TOTAL，旧代码也仍按 TUT_STEPS 下标、addFloat 播报完成/下一任务，注意
 * TUT_STEPS 已空、步骤号与快照条件（5 步记塔数、6 步记强化点击基准）是历史版本残留。
 * 真正执行会更新 tutStep/tutSellBase/tutStep4Base、tutBarSync、飘字与 SFX.tutOk。 */
function tutAdvance(){
  if (!tutorial || tutStep >= TUT_TOTAL) return;
  var done = TUT_STEPS[tutStep - 1];
  tutStep++;
  if (tutStep === 5) tutSellBase = towers.length;      /* 第 5 步（出售）：记塔数快照 */
  if (tutStep === 6) tutStep4Base = tutBuffCount;      /* 第 6 步（选卡）：只认本步之后的点击 */
  tutBarSync();
  addFloat(W / 2, H * 0.42, '✅ 完成：' + done, '#7cf5c0');
  addFloat(W / 2, H * 0.52, '下一任务：' + TUT_STEPS[tutStep - 1], '#ffd76a');
  SFX.tutOk();
}
/* 教学任务检查（每帧调用）：按当前步骤判定是否达成（建塔→建不同系→升 2 级→抽强化卡…），达成则推进 */
/* 旧步骤检查（由 16-loop.js 每帧在 tutorial=true 时调用）。无参数无返回值。
 * @description 按 tutStep 1～9 分别检查已建塔、异元素相邻、升 Lv2、精通分支、塔数减少
 * （出售）、强化点击计数超过基准、技能冷却、打开天气、打开图鉴；第 10 步原由通关收尾。
 * 现在 TUT_TOTAL=0，tutAdvance 立即返回，故这些条件只读检查但不会推进；保留兼容旧调用。
 * 帧内调用不写存储，若有推进则经 tutAdvance 写飘字/播合成音效并改 tutStep。 */
function tutTick(){
  if (!tutorial) return;
  if (tutStep === 1){ if (towers.length >= 1) tutAdvance(); }                       /* 建塔 */
  else if (tutStep === 2){ if (tutHasAdjDiff()) tutAdvance(); }                     /* 共鸣 */
  else if (tutStep === 3){ if (tutAnyLv2()) tutAdvance(); }                         /* 升到 Lv2 */
  else if (tutStep === 4){ if (tutAnySpec()) tutAdvance(); }                        /* 选精通分支 */
  else if (tutStep === 5){ if (tutSellBase >= 0 && towers.length < tutSellBase) tutAdvance(); }  /* 出售 */
  else if (tutStep === 6){ if (tutBuffCount > tutStep4Base) tutAdvance(); }         /* 选强化卡/跳过 */
  else if (tutStep === 7){ if (tutSkillFired()) tutAdvance(); }                     /* 放主动技能 */
  else if (tutStep === 8){ if (tutWxOpen) tutAdvance(); }                           /* 看天气说明 */
  else if (tutStep === 9){ if (tutBookOpen) tutAdvance(); }                         /* 看图鉴 */
  /* 第 10 步「守家」：由 tutorialClear() 收尾 */
}
/* 退出教学关（离开教学场景时调用，非教学中为空操作）*/
/* 无参数无返回值；把 tutorial 置 false 并 tutBarSync（隐藏旧任务条）。不重置 tutStep、
 * HINT_SEEN 或战场；只负责退出模式语义，后续通常由 startLevel 重建开局。 */
function tutorialExit(){ tutorial = false; tutBarSync(); }
/* 标记玩家打开过天气说明（旧第 8 步）。无参数无返回值；tutWxOpen=true，不显示提示/不写存储。 */
function tutMarkWx(){ tutWxOpen = true; }        /* 天气面板打开过（第 8 步）*/
/* 标记玩家打开过图鉴（旧第 9 步）。无参数无返回值；tutBookOpen=true，不显示提示/不写存储。 */
function tutMarkBook(){ tutBookOpen = true; }    /* 图鉴打开过（第 9 步）*/
/* 清理首页主按钮历史上可能残留的教学后缀，不再追加新后缀（按钮文案保持「▶ 开始防御」）。
 * 无参数无返回值；取 #startBtn，把 TUT_HINT_TXT 在字符串中的所有出现都 replace 成空，
 * 写回 textContent。不改按钮监听或其他属性。 */
function syncTutLabel(){                       /* 首页主按钮保持「▶ 开始防御」原样，不再追加任何提示后缀 */
  var b = document.getElementById('startBtn');
  if (!b) return;
  var t = String(b.textContent || '');
  while (TUT_HINT_TXT && t.indexOf(TUT_HINT_TXT) >= 0) t = t.replace(TUT_HINT_TXT, '');   /* 清理历史残留 */
  b.textContent = t;
}
/* 教学通关结算：**不写 prog.unlocked / prog.best / prog.stars**，不弹「关卡完成」选关流程 */
/* 教学关专属结算。无参数，无返回值；副作用：
 *   ① 停战场（running=false、paused=false），tutorial=false、tutStep=TUT_TOTAL(0)；
 *   ② 标记 prog.tutorialDone=true；首次（!tutReward）且当前没有待发额度（!pending）才把
 *      tutBonus 设为 50，之后 saveProg 持久化。重玩或已有待发额度不叠加；tutReward 要等
 *      startLevel(0) 真正发放后才置 true；
 *   ③ 同步任务条/首页文案、写 #tutDoneInfo 的成绩与奖励文案、显示 #tutDoneOv，飘字/播合成音。
 * 它不改正式解锁/最佳波次/星数，也不在此发金币（金币推迟到进第 1 关）；不写 td_best。 */
function tutorialClear(){
  running = false; paused = false;
  tutorial = false;                                    /* 模式收尾：立刻回到普通流程语义 */
  tutStep = TUT_TOTAL;                                 /* 剩余步骤一并判完成 */
  var first = !prog.tutReward;                         /* 奖励从未发放过 */
  var pending = (prog.tutBonus | 0) > 0;               /* 已有待发放额度（重玩不叠加）*/
  prog.tutorialDone = true;
  if (first && !pending) prog.tutBonus = 50;           /* 首关金币 +50：进第 1 关时发放 */
  saveProg();
  tutBarSync();
  syncTutLabel();                                      /* 首页主按钮文案随之恢复为「▶ 开始防御」*/
  var info = document.getElementById('tutDoneInfo');
  if (info){
    info.textContent = '击杀 ' + kills + ' · 建塔 ' + built + ' · 剩余血量 ' + hp + '/' + MAXHP
      + ((first && !pending) ? ' ｜ 教学奖励：下一关（第 1 关）金币 +50' : ' ｜ 教学奖励此前已发放，不重复给');
  }
  var ov = document.getElementById('tutDoneOv');
  if (ov) tdOvShow(ov);   // 2026-12-26：教学完成结算层淡入
  showBanner('🎓 教学完成');
  SFX.clear();
  SFX.tutOk();
}
/* 教学关开局：复制 startLevel 的重置骨架，地图 / 波数 / 金币改取 TUTORIAL（不改动 startLevel 本身）*/
/* 开始独立的新兵教学局。无参数，无返回值；副作用极大：
 *   - 先 hintOnce 发入门弱提示（内存只报一次）；置 tutorial=true、endless=false、lvIndex=0；
 *   - 路径/波数/初始金币取 TUTORIAL（8 波、720 金币、三段直廊）；buildPath 后清空塔、网格、
 *     敌人队列、各特效与刷怪游标；MAXHP=20、hp 满、wave=1、kills/built=0；
 *   - BUFFS 重置为初始倍率对象（伤害/攻速/射程等），清契约、天气回稳、套装/裂隙/换批禁卡/
 *     换牌缓存与已见卡记录、连杀/震屏/金币飞行动画等；isDaily 与每日天气锁清零；
 *   - applyTalents 必须在 BUFFS 重建之后应用，否则永久天赋加成会被覆盖；最后置 running=true、
 *     paused=false、教学基准、1 倍速，hideAll/hideSel，更新关卡名，只对教学打开底部提示条，
 *     initAudio/bgmPlay/startWave/updateHud/updateWaveInfo，首发延迟 6 秒，显示横幅/提示。
 * 它复制而不是调用 startLevel，未调用 resetRunState，也不写正式进度或存档（tutorialClear 才写）。 */
function startTutorial(){
  hintOnce('tutOpen', '这张图随便玩、金币给得足 —— 想先搞懂什么就点什么，我不会催你');
  tutorial = true;                 /* 先置位：hideAll() 里的 tutBarSync() 依赖它 */
  endless = false;
  lvIndex = 0;                     /* 教学关不属于任何正式关卡：lvIndex 仅作兜底索引 */
  WAYPOINTS = TUTORIAL.path;
  WAYPOINTS2 = null;                                   /* 教学关单入口 */
  WAVES_TOTAL = TUTORIAL.waves;
  buildPath();
  towers = []; grid = {}; enemies = []; spawnQueue = [];
  beams = []; floats = []; parts = []; rings = [];
  curGroup = null; spawnTimer = 0;                     /* 清掉上一局残留的刷怪队列游标 */
  MAXHP = 20; hp = MAXHP; goldSet(TUTORIAL.gold); wave = 1; kills = 0; built = 0;
  BUFFS = { dmg:1, rate:1, range:1, gold:1, crit:0, combo:0, reso:1, splash:1, aura:1,
            costCut:0, interest:0, regen:0, bossDmg:0, pierceAdd:0, slowAdd:0, shieldHP:0,
            splashDmg:0, dotAdd:0, elBoost:0,
            el:{ fire:1, ice:1, thunder:1, poison:1, phys:1 },
            tw:{}, sets:{} };                         /* v7.8 清空专属强化 ｜ v8.6 清空套装 */
  twStamp++; elemCache = {}; pickedIds = {};          /* 强化缓存失效 + 本局「已见过卡」重置 */
  pactReset();                                        /* v8.0：新一局清空无尽契约 */
  wxReset();                                          /* v8.3：新一局天气回到平稳并重掷预告 */
  SET_COUNT = {};                                     /* v8.6：新一局重新累计套装进度 */
  resetDraftTools();                                  /* v8.7：重置「换一批 / 禁卡」次数与本局禁卡表 */
  resetRifts();                                       /* v8.21：新一局清空共鸣裂隙 */
  isDaily = false; dailyWeatherLock = null;            /* v8.9：普通开局清掉每日挑战残留 */
  applyTalents();                                     /* v8.2 永久天赋开局生效（必须在 BUFFS 重置之后，否则加成被覆盖） */
  comboCount = 0; comboT = 0; skillResetAll(); coinFly = []; shakeT = 0;
  waveActive = false; waveBreak = 1.0; bannerT = 0; hurtT = 0;
  running = true; paused = false;
  tutStep = 1; tutBuffCount = 0; tutStep4Base = 0;
  hideAll();
  hideSel();
  speedMul = 1; updateSpeedBtn();                      /* 教学关也回到 1x */
  document.getElementById('lvName').textContent = TUTORIAL.name;
  hintBar(true);                                       /* v9.15：底部「新手提示条」只在新手教程显示（任务栏已退役，原来的理由不成立了）—— 毛毛：新手提示只归新手教程 */
  initAudio(); bgmPlay(); startWave(); updateHud(); updateWaveInfo();
  spawnTimer = 6.0;                                    /* 教学关专属：第 1 只怪 6 秒后才出现，先让玩家把塔建起来 */
  tutBarSync();
  showBanner('🎓 新兵训练');
  showTip('先点战场上的空地，建一座火焰塔');
  /* v9.9 起任务清单已撤（TUT_TOTAL=0、TUT_STEPS=[]），旧的「任务 1/5」飘字却还在读 TUT_STEPS[0]，
   * 每次进教学都会在屏幕中央闪出「任务 1/5：undefined」。根因是退役的任务条遗留调用；
   * 改成一句不依赖旧任务数组的欢迎语，保留下方提示和全部教学机制，不再出现 undefined。 */
  addFloat(W / 2, H * 0.45, '🎓 新兵训练 · 先点亮你的第一座塔', '#ffd76a');
}
/* 开始指定关卡：重置战场与全部局内状态、套用关卡与每日修正、初始化天赋，然后弹开幕提示。无尽也走它开局 */
/* ══════════════════════════════════════════════════════════════════════════
 * v9.12 统一开局状态清理（毛毛：「不希望有 bug」→ 系统性 debug 的产物）
 *
 * 背景：原来只在 startLevel 里零散重置了十几个变量，而**跨局状态远不止这些** ——
 *   漏掉的那批会从上一局漏进来。实际会出这些症状：
 *     · skillMode 残留   → 新局一进去就在等「点一个目标放技能」
 *     · banMode / 手牌残留 → 新局自带上一局的禁卡表与换批次数
 *     · buffChoiceOpen   → 选卡面板状态错乱
 *     · menuPause        → 新局一进就被当成「菜单打开中」而暂停
 *     · sideOpen         → 左侧信息栏自动展开
 *     · pvOn / pvTower   → 战场上残留一圈射程预览
 *     · comboT / comboTxt → 第 0 波就飘出上一局的连杀提示
 * 做法：把「一局之内必须是干净初值」的状态集中到这里，startLevel 一进来先调它。
 *    以后新增任何局内状态，都加到这个函数里，别再零散地写（这就是上次漏的原因）。
 * ══════════════════════════════════════════════════════════════════════════ */
/* 清理跨局残留状态，由 startLevel 每次开局最前面调用；无参数无返回值。
 * 副作用：主动技能选目标态 skillMode 归空、清空 skillBtns；关闭强化面板（存在才 try 调用）
 * 并清 buffChoiceOpen、重置换批/禁卡工具；menuPause=false、lastPanel=null；射程预览相关
 * 变量复位；连杀显示/提示时间、教学基准计数、侧栏内容签名和战场静态贴图缓存作废。
 * sideOpen、文字详略、音效等玩家偏好故意不在这里清；不修改玩家存档，也不重置
 * running/paused、关卡/波次/金币/塔这些由 startLevel 随后重新赋值的量。以后新增局内状态
 * 应集中加在这里，避免上一局漏进下一局。 */
function resetRunState(){
  /* —— 主动技能：取消「等待选目标」状态 —— */
  skillMode = null;
  if (typeof skillBtns !== 'undefined') skillBtns = [];
  /* —— 强化卡：关闭选卡面板 + 重置换批/禁卡工具与手牌 —— */
  buffChoiceOpen = false;
  if (typeof closeBuffPanel === 'function'){ try { closeBuffPanel(); } catch (e) {} }
  if (typeof resetDraftTools === 'function'){ try { resetDraftTools(); } catch (e) {} }
  /* —— 面板 / 暂停 —— */
  menuPause = false;
  lastPanel = null;
  /* 注意：sideOpen（左侧信息栏展开/折叠）**故意不重置** ——
     它属于「用户偏好」（和文字详略、音效开关同类），不是局内状态。
     v9.12 曾把它当跨局状态清掉，等于每局强行折叠用户的侧栏（deep40 测试因此挂掉）。
     约定：resetRunState 只清「一局之内必须是初值」的东西，用户偏好一律保留。 */
  /* —— 射程预览 —— */
  pvOn = false; pvC = -1; pvR = -1; pvElem = ''; pvTower = null; pvT = 0;
  /* —— 连杀提示（comboCount 已在 startLevel 里清，这里清提示态）—— */
  comboT = 0; comboTxt = '';
  comboShown = -99; comboShownN = -1; comboShownTier = -1;
  /* —— 节流计时 —— */
  if (typeof accentT !== 'undefined') accentT = 0;
  if (typeof tipT !== 'undefined') tipT = 0;
  /* —— 教学弱指引：清掉「本局基准」（提示本身一辈子只说一次，不受影响）—— */
  tutSellBase = -1;
  /* —— v9.13：两个「签名缓存」必须作废 ——
     ① sideSig：左侧信息栏的内容签名。它没变就不重绘 DOM，于是新一局会**留着上一局的侧栏内容**。
     ② bgKey / bgCv：战场静态层（网格+路径）缓存。key 含路径指纹，理论上换关会变，
        但同关重开 / 教学关与第 1 关共用 lvIndex 这类情况下会命中缓存 → 贴图与实况不符。
     强制清空最省事，代价只是本局第一帧多画一次静态层。 */
  if (typeof sideSig !== 'undefined') sideSig = '';
  if (typeof bgKey !== 'undefined') bgKey = '';
  if (typeof bgCv !== 'undefined') bgCv = null;
}

/* 开始一局普通关卡/每日挑战/无尽（无尽先借第 1 关地形），入口由按钮回调或续玩流程调用。
 * @param {number} i LEVELS 的关卡下标（0 起）；不校验越界，无效 i 会读属性抛错
 * @param {boolean} [asEndless] 真值则以无尽模式开局（endless=true）；否则普通关卡
 * @param {boolean} [noIntro] 真值表示不弹开场（无尽续玩），直接保持运行；否则按模式弹
 *   无尽开场或普通开幕提示
 * @returns {void} 无返回值；副作用很大：重置战场/塔/网格/敌人/队列/特效/MAXHP/hp/gold/wave/
 *   kills/built/BUFFS/天气/契约/套装/裂隙/选卡/技能/连杀/开场图层等，设置路径与总波数，
 *   应用永久天赋与画面，写 #lvName，可能写 localStorage（发放教学/每日金币奖励时 saveProg）；
 *   最后进入开幕流程。没有返回值可判断失败；本身不调用 build.js，也不直接写存档进度。
 * @description 顺序要点：先 resetRunState 清跨局残留；教学局进来先 tutorialExit；i===0 且
 *   有 tutBonus、未 tutReward 才一次性发教学金币并清待发、置已发、saveProg；任何关卡开局
 *   都发 prog.dailyBonus（每日奖励金）并清零保存。BUFFS 重置后才 applyTalents 是必须顺序。
 *   初始速度强制回 1x；普通关不显示新手提示条；initAudio/BGM 全走已有合成。 */
function startLevel(i, asEndless, noIntro){
  /* v8.19：asEndless = 以无尽模式开局（无尽借用地形时才不会弹「第 1 关」的开幕提示）；
     noIntro = 不弹开场（无尽续玩用 —— 玩家已经知道自己要接着打第 N 波了）。 */
  resetRunState();   /* v9.12：先把所有跨局状态清干净，避免上一局漏进来 */
  endless = !!asEndless;                // 普通关卡：关闭无尽模式标记
  lvIndex = i;
  WAYPOINTS = LEVELS[i].path;
  WAYPOINTS2 = LEVELS[i].path2 || null;                 /* v8.10 双入口关卡 */
  WAVES_TOTAL = LEVELS[i].waves;
  buildPath();
  towers = []; grid = {}; enemies = []; spawnQueue = [];
  beams = []; floats = []; parts = []; rings = [];
  MAXHP = 20; hp = MAXHP; goldSet(LEVELS[i].gold); wave = 1; kills = 0; built = 0;
  /* ==== TUTORIAL_PATCH_V1：普通关卡开局 = 教学模式收尾（不在教学中时这两段都是空操作，行为与原先一致）==== */
  if (tutorial) tutorialExit();
  if (i === 0 && prog.tutBonus > 0 && !prog.tutReward){   /* 教学奖励：只发一次 */
    var tb = prog.tutBonus | 0;
    goldAdd(tb); prog.tutBonus = 0; prog.tutReward = true; saveProg();
    addFloat(W / 2, H * 0.38, '🎓 教学奖励  +' + tb + ' 金币', '#ffd76a');
  }
  /* v9.16 每日挑战奖励：星核与无尽模式绑死后，挑战奖励改成「开局金币」——在这里发放（任何关卡开局都发） */
  if (prog.dailyBonus > 0){
    var db = prog.dailyBonus | 0;
    prog.dailyBonus = 0; saveProg();
    goldAdd(db);
    addFloat(W / 2, H * 0.46, '📅 每日挑战奖励  +' + db + ' 金币', '#ffd76a');
  }
  BUFFS = { dmg:1, rate:1, range:1, gold:1, crit:0, combo:0, reso:1, splash:1, aura:1,
            costCut:0, interest:0, regen:0, bossDmg:0, pierceAdd:0, slowAdd:0, shieldHP:0,
            splashDmg:0, dotAdd:0, elBoost:0,
            el:{ fire:1, ice:1, thunder:1, poison:1, phys:1 },
            tw:{}, sets:{} };                         /* v7.8 清空专属强化 ｜ v8.6 清空套装 */
  twStamp++; elemCache = {}; pickedIds = {};          /* 强化缓存失效 + 本局「已见过卡」重置 */
  pactReset();                                        /* v8.0：新一局清空无尽契约 */
  wxReset();                                          /* v8.3：新一局天气回到平稳并重掷预告 */
  SET_COUNT = {};                                     /* v8.6：新一局重新累计套装进度 */
  resetDraftTools();                                  /* v8.7：重置「换一批 / 禁卡」次数与本局禁卡表 */
  resetRifts();                                       /* v8.21：新一局清空共鸣裂隙 */
  isDaily = false; dailyWeatherLock = null;            /* v8.9：普通开局清掉每日挑战残留 */
  applyTalents();                                     /* v8.2 永久天赋开局生效（必须在 BUFFS 重置之后，否则加成被覆盖） */
  comboCount = 0; comboT = 0; skillResetAll(); coinFly = []; shakeT = 0;
  waveActive = false; waveBreak = 1.0; bannerT = 0; hurtT = 0;
  running = true; paused = false;
  hideAll();
  hideSel();
  speedMul = 1; updateSpeedBtn();      // 每次开新关卡回到 1x
  document.getElementById('lvName').textContent = LEVELS[i].name;
  bgmPlay();                     // 进入关卡开始放 BGM（首次点击已满足浏览器手势要求）
  hintBar(false);             /* v9.15：底部新手提示条普通关卡一律不显示（毛毛：新手提示只归新手教程）*/
  initAudio(); startWave(); updateHud(); updateWaveInfo();
  /* v8.19：按模式分流 —— 无尽弹自己的开场，别再借用第 1 关的模板（毛毛报的 bug） */
  if (noIntro){ running = true; paused = false; }
  else if (endless) showEndlessIntro();
  else showLevelIntro(i);                             /* v8.4：关卡开幕提示（点「开始战斗」才真正开打） */
}
/* 无尽模式：地图固定用第 1 关，波次无上限（WAVES_TOTAL=999），难度沿用原公式继续攀升 */
/* ===== v5.9 无尽模式中途存档：每波结束自动存一次，也可手动「保存并退出」 ===== */
var ENDLESS_SAVE_KEY = 'td_endless_save';
/* 把当前无尽战局（波次、塔、金币、强化卡）存进 localStorage，silent=true 时静默失败（切后台/退出时调用）*/
/* 保存无尽模式的当前战局（不是历史最佳）。
 * @param {boolean} [silent] 真值=成功后不弹提示（每波自动存档用）；失败在任何模式下都不提示
 * @returns {void} 无返回值；只读当前状态、写 localStorage `td_endless_save`，成功且非静默时 showTip。
 *   若已经不在无尽模式（!endless）或处于未运行/结算（!running），直接返回不写。
 * @description 存档结构 v:1：wave/gold(goldText() 的文本)/hp/maxhp/kills/built、towers 精简数组
 * {c,r,e=元素,lv,paid=已投入金币或0}、buffs（完整 BUFFS）、cards（runCards 抽卡记录）、
 * rifts、best:0（占位，恢复时不依赖它）、t=Date.now 时间戳。未保存塔的临时攻击计时/外观、
 * 刷怪队列或敌群等瞬态；恢复时由默认值重建。序列化/存储/配额异常被吞掉，不破坏进行中的
 * 战斗但玩家可能不知道没存上。旧档兼容由 load/resume 的逐字段兜底负责，改字段名/删字段要谨慎。 */
function saveEndless(silent){
  if (!endless || !running) return;
  try {
    var list = [];
    for (var i = 0; i < towers.length; i++){
      var t = towers[i];
      list.push({ c:t.c, r:t.r, e:t.elem, lv:t.lv, paid:t.paid || 0 });
    }
    localStorage.setItem(ENDLESS_SAVE_KEY, JSON.stringify({
      v: 1, wave: wave, gold: goldText(), hp: hp, maxhp: MAXHP, kills: kills, built: built,
      towers: list, buffs: BUFFS, cards: runCards, rifts: rifts, best: 0, t: Date.now()
    }));
    if (!silent) showTip('💾 进度已保存（第 ' + wave + ' 波）');
  } catch (e) {}
}
/* 读取无尽存档并返回对象，无存档或格式不对返回 null */
/* 从 localStorage 的 `td_endless_save` 读无尽存档；无参数、无写入与 DOM 副作用。
 * @returns {object|null} JSON 解析后且带真值 wave 的对象；没有存档、解析失败或 wave 为 0/缺失
 *   返回 null。只做最低限度校验（不验 v、塔/属性合法性）；非法字段由调用方 resumeEndless
 *   逐项回退。异常一律吞掉返回 null，坏档不应阻止游戏启动。 */
function loadEndlessSave(){
  try {
    var raw = localStorage.getItem(ENDLESS_SAVE_KEY);
    if (!raw) return null;
    var d = JSON.parse(raw);
    if (!d || !d.wave) return null;
    return d;
  } catch (e) { return null; }
}
/* 删除无尽存档（重开或结算后调用）*/
/* 清除 `td_endless_save`（无尽中途存档）。无参数无返回值；异常吞掉，不影响其它键。
 * @description 注意现有源码里没有调用点：重开/新局顶多在下一次存档时覆盖，失败 gameOver 也
 * 没有调它，所以无尽失败后旧的中途存档仍可能让首页/选关提供「继续」。上方旧注释写的
 * 「重开或结算后调用」与现状不符，本次只注明、不改变行为。
 * 【2026-12-27 注】上面「没有调用点 / gameOver 也没调它」已过时：现行源码里有两处调用——
 *   ① 20-book.js 的 gameOver() 在 `if (endless) clearEndlessSave();` 处调用本函数，无尽模式失败时
 *      删除 td_endless_save；普通关卡失败不会动这个键；
 *   ② startEndless(silent) 在非 silent（明确开新无尽局：首页/选关/失败重试/暂停重开）时先调用
 *      本函数清旧档；silent=true 的续玩路径不会删档（resumeEndless 先读旧档再建局，原档保留到
 *      下一波自动存档或失败清理为止）。旧说明保留作历史记录。 */
function clearEndlessSave(){ try { localStorage.removeItem(ENDLESS_SAVE_KEY); } catch (e) {} }
/* 从存档续玩：重建塔、金币、血量、强化 */
/* 用 `td_endless_save` 继续无尽战局。无参数。
 * @returns {boolean} 成功重建并恢复战斗返回 true；读不到/无有效存档（loadEndlessSave 为 null）
 *   返回 false，不修改任何游戏状态。
 * @description 流程：先 startEndless(true) 建立静默无尽新局（重置路径/UI/音频/永久天赋等），
 * 再用存档覆盖：wave（缺省 1）、goldSet(gold 未定义为 0)、MAXHP（缺省 20）、hp 夹到
 * [0,MAXHP]、kills/built（缺省 0）；BUFFS 仅当 sv.buffs&&sv.buffs.el 存在才整体替换，旧/坏
 * 档则保留新局默认并已应用的永久天赋。runCards 非空数组才接回，rifts 非空数组复制一份；
 * 再 recalcResonance。逐塔校验：ELEMS[d.e] 必须存在、位置不能是路径 isPath、grid 键不能
 * 重复，否则跳过该塔；重建对象字段 lv 缺省 1、paid 缺省 def.cost，其余 exp/cd/ang/res/
 * buildT/flash/fresh 用新塔初值（fresh=0 不提供退款窗口）。两次 recalcResonance 让旧塔
 * 组合/相邻加成生效。最后清掉敌群/队列/特效与游标、休整 1.2 秒，刷 #wave、HUD、横幅并
 * 调用 startWave 正式接着打。副作用是改写全局和 DOM；重建循环本身没有 try/catch。 */
function resumeEndless(){
  var sv = loadEndlessSave();
  if (!sv) return false;
  startEndless(true);                  /* v8.19：续玩不弹开场 —— 直接接着打第 N 波 */
  wave = sv.wave || 1;
  goldSet(sv.gold !== undefined ? sv.gold : 0);
  MAXHP = sv.maxhp || 20;
  /* 旧写法 sv.hp || MAXHP 会把 0 血存檔误当成满血（0 在 JS 里是假值）；改为只在缺少数值时用默认值，
   * 正常存档仍按波末血量恢复，不再凭空回满。配合 gameOver 的清理，不会靠失败遗留档回血续打。 */
  hp = Math.min((typeof sv.hp === 'number' && isFinite(sv.hp)) ? sv.hp : MAXHP, MAXHP);
  if (hp < 0) hp = 0;
  kills = sv.kills || 0; built = sv.built || 0;
  if (sv.buffs && sv.buffs.el){ BUFFS = sv.buffs; }
  runCards = (sv.cards && sv.cards.length) ? sv.cards : [];   /* v8.18：续玩时把抽卡记录也接上 */
  rifts = (sv.rifts && sv.rifts.length) ? sv.rifts.slice() : [];   /* v8.21：续玩时恢复共鸣裂隙 */
  recalcResonance();
  towers = []; grid = {};
  var list = sv.towers || [];
  for (var i = 0; i < list.length; i++){
    var d = list[i], def = ELEMS[d.e];
    if (!def || isPath(d.c, d.r) || grid[d.c + ',' + d.r]) continue;
    var t = { c:d.c, r:d.r, elem:d.e, lv:d.lv || 1, exp:0, cd:0, ang:-Math.PI/2, res:null,
              buildT:0, flash:0, fresh:0, paid:d.paid || def.cost };
    towers.push(t); grid[d.c + ',' + d.r] = t;
  }
  recalcResonance();
  enemies = []; spawnQueue = []; curGroup = null; beams = []; floats = []; parts = [];
  waveActive = false; waveBreak = 1.2;
  document.getElementById('wave').textContent = wave;
  updateHud(); updateWaveInfo();
  showBanner('继续无尽 · 第 ' + wave + ' 波');
  startWave();
  return true;
}
/* v8.18 主界面「无尽」入口：有存档就续玩、没有就从第 1 波开始（与选关页 ♾ 节点同一套判定） */
/* 首页「无尽」胶囊的统一入口。无参数。
 * @returns {boolean} 未解锁返回 false（showTip 提示并尝试点击音）；已解锁进入后有/无存档
 *   分别 resumeEndless/startEndless，然后返回 true。
 * @description 解锁条件由 endlessUnlocked 判定；先 loadEndlessSave 判断有无，不由调用的
 *   resumeEndless 失败再回退。会改变游戏局面/DOM/可能存储，无外部请求。 */
function enterEndless(){
  if (!endlessUnlocked()){
    showTip('♾ 无尽模式要先通关第 1 关');
    try { SFX.click(); } catch (e) {}
    return false;
  }
  if (loadEndlessSave()) resumeEndless(); else startEndless();
  return true;
}
/* 进入无尽模式：借第 1 关地形开局、把波次上限设为 999、倍速复位 */
/* 开一局新的无尽模式。@param {boolean} [silent] 真值表示不弹开场（续玩时用），透传给
 *   startLevel 的 noIntro；假/省略则弹无尽自己的开场层，并视为「明确开新一局」，先清旧中途档。
 * @returns {void} 副作用：调用 startLevel(0,true,silent) 重置整局（借用第 1 关地形），
 *   再强制 speedMul=1 并刷倍速按钮、WAVES_TOTAL=999（只是高上限，游戏无尽不靠该数结算，
 *   主循环 endless 分支永不调用 levelClear）、把 #lvName 写成「♾ 无尽」、隐藏提示条、
 *   显示无尽横幅。非 silent 时会先 clearEndlessSave()：否则从暂停面板点「重新开始」等
 *   明确的新局，若在下一波结束前退出，旧的 td_endless_save 仍会让首页/选关给出
 *   「继续 N 波」并回到被放弃的旧局。silent 路径绝不能删档：resumeEndless() 会先读旧档、
 *   再以 startEndless(true) 建空局并逐项覆盖；保留原档可避免恢复后、下一波自动存档前
 *   若崩溃/退出就彻底失去旧进度。星核/成就等只由后续结算处理；除上述清旧档外，
 *   本函数不主动写 localStorage。 */
function startEndless(silent){
  /* 非续玩（首页/选关/失败重试/暂停重开）是明确的新局：先清掉旧的中途档，避免旧进度残留。
     续玩传 silent=true：resumeEndless 已先把旧档读进局部变量，这里绝不提前删除存储里的原档。 */
  if (!silent) clearEndlessSave();
  startLevel(0, true, silent);         /* v8.19：以无尽模式开局 → 弹无尽自己的开场（原来弹「第 1 关」） */
  speedMul = 1; updateSpeedBtn();      // 无尽模式从 1x 起步，点按钮可切 2/5/10/100x
  WAVES_TOTAL = 999;
  document.getElementById('lvName').textContent = '♾ 无尽';
  hintBar(false);
  showBanner('♾ 无尽模式');
}
/* 从暂停/面板恢复游戏：收起弹层、解除冻结、恢复 BGM 音量并继续主循环 */
/* 恢复正在进行的战斗（暂停面板的继续按钮调用）。无参数、无返回值；副作用：hideAll
 * 收起弹层并刷首页，hintBar(false) 隐藏底部新手提示；paused/menuPause=false、running=true，
 * last=0 防止恢复第一帧拿到暂停前的旧时间戳而大跳；把合成 BGM 音量调到 0.42 并播放。
 * 不重建战场、不改倍速、不写存储。 */
function resumeGame(){
  hideAll(); hintBar(false); paused = false; menuPause = false; running = true; last = 0;   /* v9.15：同上，不再给第 1 关单独开提示条 */
  bgmSetVol(0.42); bgmPlay();
}
/* 暂停游戏：冻结战场、压低 BGM、刷新暂停面板上的进度信息 */
/* 暂停当前战斗并显示暂停面板。无参数、无返回值；副作用：paused=true（主循环不再跑
 * stepSim），BGM 音量降到 0.18 而不硬停；隐藏新手提示条；根据 endless/tutorial/普通关卡
 * 拼出模式名、当前波次（普通关卡附总波数）、击杀数写入 #pauseInfo；显示 #pauseOv；
 * 仅无尽显示「保存并退出」按钮（endSaveBtn 用 inline display:'block'/'none'）；hideSel 关
 * 建塔面板。不清 running/menuPause，也不写存档。调用端 22-boot.js 已限制只在
 * running && !paused 时触发，避免重复调用。 */
function pauseGame(){
  paused = true;
  bgmSetVol(0.18);               // 暂停时把 BGM 压低而不是硬停（回来更顺）
  hintBar(false);
  document.getElementById('pauseInfo').textContent = (endless ? '♾ 无尽模式' : (tutorial ? TUTORIAL.name : LEVELS[lvIndex].name))
    + ' · 第 ' + wave + (endless ? '' : ' / ' + WAVES_TOTAL) + ' 波 · 击杀 ' + kills;
  tdOvShow('pauseOv');   // 2026-12-26：暂停层淡入（paused 已在本函数开头同步置 true）
  var esb = document.getElementById('endSaveBtn');
  if (esb) esb.style.display = endless ? 'block' : 'none';
  hideSel();
}
/* 关卡通关结算：记录最高波次与星数、解锁下一关、给星核/成就，并弹出通关面板 */
/* 普通关卡/每日挑战通关结算（无尽不会走到这里；教学走 tutorialClear）。无参数、无返回值。
 * 副作用：
 *   ① running=false、paused=false，BGM 压到 0.30，战场停止；
 *   ② prog.best[lvIndex] 取历史与本局 wave 较大者；若 unlocked 小于 lvIndex+2 就解到下一关，
 *      并用 Math.min(LEVELS.length, …) 封顶（通关最后一关后仍停在最大关卡数，不越界）；
 *   ③ 满血 hp>=MAXHP 时 unlockAch('flawless')（毫发无伤成就）；本次星数 starsForHp(hp)，
 *      只有比 prog.stars[lvIndex] 高才覆盖成历史最好；saveProg() 持久化到 td_prog；
 *   ④ 写 #clearStars 当前星、#clearNewRec 新纪录/历史最好说明；
 *   ⑤ 每日挑战 isDaily 且 dailyDoneToday() 为假时，发下一局开局金币 gain=120+hp*20
 *      （满血 20 → 520，最低 120），累加 prog.dailyBonus、把 prog.daily 记为今日种子并保存，
 *      在 #clearNewRec 追加提示和飘字；若今天已领过只追加「已领过」说明，不重复加钱。随后
 *      无论本局是否每日都无条件清 isDaily/dailyWeatherLock，防跨局残留；
 *   ⑥ 写 #clearInfo、显示 #clearOv、播通关音 SFX.clear。
 * @description 本函数不解锁/不发星核（星核只由无尽 gameOver 发），只有满血通关成就与每日
 *   金币奖励；上方旧注释泛称「给星核」与现行代码不符。无尽/教学不会调用 levelClear。不清理
 *   无尽中途存档；写存储失败由 saveProg 等内部吞掉。 */
function levelClear(){
  running = false; paused = false;
  bgmSetVol(0.30);
  var b0 = prog.best[lvIndex] || 0;
  if (wave > b0) prog.best[lvIndex] = wave;
  if (prog.unlocked < lvIndex + 2) prog.unlocked = Math.min(LEVELS.length, lvIndex + 2);
  /* 三星评价：本次按剩余血量定星，只保留历史最好值 */
  if (hp >= MAXHP) unlockAch('flawless');     /* v8.21：满血通关「毫发无伤」 */
  var st = starsForHp(hp);
  if (!prog.stars) prog.stars = {};
  var s0 = prog.stars[lvIndex] || 0;
  var isNew = st > s0;
  if (isNew) prog.stars[lvIndex] = st;
  saveProg();
  var stEl = document.getElementById('clearStars');
  if (stEl) stEl.textContent = starStr(st);
  var nrEl = document.getElementById('clearNewRec');
  if (nrEl){
    nrEl.style.display = 'block';
    nrEl.textContent = isNew
      ? '🎉 新纪录！剩余血量 ' + hp + ' → ' + st + ' 星'
      : '本次 ' + st + ' 星 · 历史最好 ' + Math.max(st, s0) + ' 星';
  }
  /* v8.9 每日挑战奖励 → **v9.16 改版**（毛毛：「你把星核和无尽模式绑死不就好了」）：
     **星核只从无尽模式获取** —— 每日挑战（普通关卡）不再发星核，改成「下一局开局金币」（剩余血越多给得越多）。
     注意：这段必须在星级提示之后就位，并用「追加」而不是覆盖，否则挑战奖励提示会被星级文本盖掉 */
  if (isDaily){
    var dEl2 = document.getElementById('clearNewRec');
    if (!dailyDoneToday()){
      var gain = 120 + hp * 20;               /* 剩余血越多给得越多：满血 20 → +520 金币 */
      prog.dailyBonus = (prog.dailyBonus || 0) + gain;
      prog.daily = String(todaySeed());
      saveProg();
      if (dEl2) dEl2.textContent = String(dEl2.textContent || '') + '　📅 每日挑战奖励：下一局开局 +' + gain + ' 金币';
      addFloat(W / 2, H * 0.42, '📅 每日挑战奖励 +' + gain + ' 金币（下一局生效）', '#ffd76a');
    } else if (dEl2){
      dEl2.textContent = String(dEl2.textContent || '') + '　📅 今天的每日挑战已领过奖励（#' + todaySeed() + '）';
    }
  }
  /* v9.11 修 bug（毛毛：「有的关卡死了也有星核」）：
     原来 isDaily = false 写在 if(isDaily) 块**内部** —— 走「今天已领过」那条 else if 分支时不会重置，
     状态就残留到下一局。现已移到块外（见下方统一清理）。 */
  /* v9.11：每日挑战标记**无条件清理**（无论本局是不是每日、不管有没有领过奖励） */
  isDaily = false; dailyWeatherLock = null;
  document.getElementById('clearInfo').textContent = LEVELS[lvIndex].name + ' 通关！击杀 ' + kills + ' · 建塔 ' + built;
  tdOvShow('clearOv');   // 2026-12-26：通关结算层淡入（running=false、进度保存均已同步完成）
  SFX.clear();
}
/* 首页「开始防御」入口：收起弹层并直接开第 1 关 */
/* 直接开第 1 关的历史快捷入口：无参数无返回值，hideAll 后 startLevel(0)。当前 22-boot.js
 * 把首页 startBtn 绑定到 showLevels（选关地图），源码里没有直接调用本函数；保留供其它
 * 入口/测试调用，不改变行为。 */
function startGame(){ hideAll(); startLevel(0); }
/* 失败结算：记录最高波次、清无尽存档、弹失败面板并给出重试/回首页入口 */
/* 基地血量归零后的失败结算。无参数、无返回值。副作用：
 *   ① running=false、BGM 音量 0.22；无条件清 isDaily、dailyWeatherLock，避免每日标记
 *      残留到下一局（v9.11 修复的跨局发奖 bug）；
 *   ② 读 td_best，并仅在 wave 更大时写回；写 #ovWave/#ovKills/#ovTowers/#ovBest；
 *   ③ saveEndlessBest() 在无尽模式刷新/返回 td_endless_best；评分
 *      score=wave*1000+MAXHP*100+kills*10+Math.floor(gold/100)，读 td_endless_score，仅在
 *      endless 且分数更高时更新并写回；普通关卡只计算但不保存/展示；
 *   ④ 仅无尽发星核：wave>=50 时 Math.floor(wave/10)，否则 Math.floor(wave/20)；>0 才
 *      addStarcore(gained)（<20 波不给；50 波给 5 颗，不是从 0 逐次累计的增量，设计见上方注释）；
 *   ⑤ #ovEndless 仅无尽显示，文本包含最高波次/本局评分/评分王/所得星核与累计星核；
 *      #talentBtn 仅无尽显示（inline-block）并写星核数；最后显示 #overOv、hideSel、播失败音。
 * @description 失败结算没有调用 clearEndlessSave，也不清 endless；因此最后一次每波自动存档
 *   仍留在 td_endless_save，首页/选关之后可能仍给「继续」入口（上方旧注释说清无尽存档与
 *   现状不符，本次只注明不改逻辑）。失败不涨 prog.dailyBonus、不写 prog.unlocked，普通
 *   关卡失败也不会得星核。
 * 【2026-12-27 注】上面「没有调用 clearEndlessSave」已过时：现行函数体开头有
 *   `if (endless) clearEndlessSave();`，无尽失败会删掉 td_endless_save（普通关卡失败不动该键）；
 *   全局变量 endless 本身在这里不清，仍为 true，直到下一次 startLevel/startEndless 重新赋值或界面流程处理。
 *   其余结论（不涨 dailyBonus、不写 unlocked、普通关卡失败不得星核）仍与现行代码一致。 */
function gameOver(){
  running = false;
  bgmSetVol(0.22);
  /* 根因修复：无尽每波结束会自动写一份 td_endless_save 中途档，但旧版失败结算从不删除它，
   * 于是基地归零、弹出「防线失守」后，回首页/选关仍出现「继续无尽」，点了又能回到本局上一波末继续打。
   * 失败即结束这一局：只在无尽失败时清掉自动存档；普通关失败不动这个键，避免误删玩家主动保存的无尽进度。 */
  if (endless) clearEndlessSave();
  /* v9.11 修 bug（毛毛：「有的关卡死了也有星核」）：
     主因就在这一行缺失 —— 每日挑战开局会把 isDaily 置 true，而只有通关才会清。
     于是「每日挑战失败 → isDaily 残留 → 之后随便打一关普通关卡通关，就被当成每日挑战发星核」。
     失败结算在这里无条件清干净，状态不再跨局泄漏。 */
  isDaily = false; dailyWeatherLock = null;
  var best = 0;
  try { best = parseInt(localStorage.getItem('td_best') || '0', 10) || 0; } catch (e) { best = 0; }
  if (wave > best){ best = wave; try { localStorage.setItem('td_best', String(best)); } catch (e) {} }
  document.getElementById('ovWave').textContent = wave;
  document.getElementById('ovKills').textContent = kills;
  document.getElementById('ovTowers').textContent = built;
  document.getElementById('ovBest').textContent = best;
  var eb = saveEndlessBest();                  // 无尽模式：取最大值写入 td_endless_best
  /* ===== v8.0 无尽冲波评分：撑得越久越高，基地血量上限 / 击杀数 / 金币效率一并计入 ===== */
  var score = wave * 1000 + MAXHP * 100 + kills * 10 + Math.floor(gold / 100);
  var bestScore = 0;
  try { bestScore = parseInt(localStorage.getItem('td_endless_score') || '0', 10) || 0; } catch (e2) { bestScore = 0; }
  if (endless && score > bestScore){ bestScore = score; try { localStorage.setItem('td_endless_score', String(score)); } catch (e3) {} }
  /* ===== v8.2 转生：无尽撑到 50 波起，每 10 波换 1 星核 =====
     v8.7：不到 50 波也按每 20 波 1 颗给（失败不再白打 —— 肉鸽的长线钩子） */
  var gained = 0;
  if (endless){
    gained = (wave >= 50) ? Math.floor(wave / 10) : Math.floor(wave / 20);
    if (gained > 0) addStarcore(gained);
  }
  var ebEl = document.getElementById('ovEndless');
  if (ebEl){
    ebEl.style.display = endless ? 'block' : 'none';
    ebEl.textContent = '♾ 无尽最高波次 ' + eb
      + (endless ? ('　🏆 本局评分 ' + score + ' · 评分王 ' + bestScore) : '')
      + (gained > 0 ? ('　🌟 转生 +' + gained + ' 星核（累计 ' + starcore() + '）') : '');
  }
  /* v9.16（毛毛：「星核和无尽模式绑死」）：传承天赋只在**无尽模式**的失败面板出现 ——
     原来这里是无条件 `inline-block`，普通关卡失败也挂着一个「🌟 传承天赋（星核 N）」，
     看起来就像"每一关死都给星核"。现在普通关卡完全不显示（星核相关 UI 只在无尽出现）。 */
  var tbEl = document.getElementById('talentBtn');
  if (tbEl){
    tbEl.style.display = endless ? 'inline-block' : 'none';
    tbEl.textContent = '🌟 传承天赋（星核 ' + starcore() + '）';
  }
  tdOvShow('overOv');   // 2026-12-26：失败结算层淡入（running=false、星核/最高波次均已同步处理）
  hideSel();
  SFX.gameover();
}
/* 窗口尺寸变化回调（浏览器传入 Event，本回调不使用参数，无返回值）：先 resize() 按新窗口
 * 重新计算画布尺寸/布局，再 draw() 立刻重画一帧，避免缩放到下一帧之间出现拉伸/空白。
 * 监听不解除，页面生命周期内常驻。 */
window.addEventListener('resize', function(){ resize(); draw(); });
/* 模块加载时先按当前窗口算一次尺寸；此时 12-draw.js 等已按序加载，保证首帧前画布不是
 * 默认尺寸。不启动主循环（22-boot.js 末尾才 requestAnimationFrame(frame)）。 */
resize();
