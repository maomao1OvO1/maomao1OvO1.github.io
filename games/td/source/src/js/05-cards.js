/* ══════════════════════════════════════════════════════════════════════════
 * 05-cards.js —— 强化卡：76 张卡池 BUFF_POOL（普通 / 稀有 / 史诗三档）
 *
 * 来源：game.html 第 2593-2974 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】强化卡系统与相关 UI：稀有度 RARITY、权重 rarityWeight、76 张卡池 BUFF_POOL、
 *         pickBuffs 抽卡、showPactChoices 无尽契约三选一、updateBuffHead/showBuffChoices 强化卡
 *         界面与换牌/禁卡/商店入口；末尾维护无尽专属的共鸣裂隙 rifts（生成、绘制、重置）并在
 *         recalcResonance() 中统一重算全塔共鸣（顺带刷新体系加成缓存）。
 * 【加载顺序 / 被谁调用】第 5 个加载，在 04-towers.js 之后、06-upgrades.js 之前。
 *         16-loop.js 的 stepSim() 波次结束调用 showBuffChoices()（每 5 波先 showPactChoices()）；
 *         04-towers.js 的离开商店按钮调 showBuffChoices(undefined,true) 保留原手牌；14-input.js 的
 *         禁卡/换牌/选卡点击、16-loop 每 15 波无尽 spawnRift()、20-book.js 开局/教学 resetRifts()；
 *         12-draw.js 调 drawRifts()，14-input/04/06/16-loop 在建拆塔/升级/技能/词条变化后调用 recalcResonance()。
 * 【依赖】04 的 BUFFS、twAdd、SET_COUNT、setOn、BUFF_POOL 消费者、PACT_POOL、archetypeNow、goldText、
 *         closeBuffPanel、setSkipBtnVisible、grantCard、rerollLeft/banLeft/bannedIds/curPicks/banMode、
 *         setOn；01/02 的 ctx、W/H、CELL、cx/cy、COLS/ROWS；06 的 elemCache、refreshSysCache、
 *         sysLevel/…（运行时已加载）；SFX、showTip、addFloat、burst、openShop、tutMark、gameT、
 *         ELEMS 等；DOM 主要操作 #buffList、#buffTitle、#buffSub、#banBtn、#buffOv（及 #rerollBtn 的 id）。
 * 【主要流程】稀有度定义 → BUFF_POOL → pickedIds/builtElemSet/pickBuffs → 面板渲染/点击回调 →
 *         rifts 生成与绘制 → recalcResonance() 逐塔设置裂隙孤立或 resonanceOf 结果 → 缓存体系。
 * 【修改注意点】卡牌 id 必须唯一（禁卡/已抽记录/换牌排除都按 id），专属卡 elKey 必须对应 ELEMS 键与
 *         套装表；卡牌效果应同步 games/td/docs/manual.md 与 test/。改数值/机制/卡池后重新构建 `node src/build.js`
 *         并跑 `test/` 测试（测试读 `game.html`）；只改源码，不要直接编辑 game.html，也不要碰外部音频。
 *         面板复用 buffOv：只有真正三选一才由 setSkipBtnVisible(true) 打开跳过换金币。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ===== v7.4 强化卡稀有度：普通 / 稀有 / 史诗 —— 越到后期越容易出高级卡 ===== */
/* RARITY 字段：key 与 BUFF_POOL.rar 对应；name 中文标签、color 卡框/光晕 CSS 颜色、w 基础权重（整数，
 * 相对值不是百分比：普通 100、稀有 34、史诗 7）。pickBuffs 用 rarityWeight() 按当前波次加权。
 */
var RARITY = { common:{ name:'普通', color:'#8fe4ff', w:100 }, rare:{ name:'稀有', color:'#b98cff', w:34 }, epic:{ name:'史诗', color:'#ffd76a', w:7 } };
/* 稀有度权重：后期给稀有/史诗卡加权，让高稀有卡越往后越容易刷出来（抽卡时用）*/
// @param {string} rar 稀有度 key（未知值按 common）；@param {number} w 当前波次（pickBuffs 传入全局 wave）；
// @returns {number} 用于加权随机抽取的权重。基础权重来自 RARITY.w；rare 额外 +w*1.6，epic 额外 +w*3.2，
// common 不随波次增长，所以后期高稀有卡的相对占比会上升；纯计算、无副作用。
function rarityWeight(rar, w){
  var base = (RARITY[rar] || RARITY.common).w;
  if (rar === 'rare') base += w * 1.6;      // 后期稀有卡概率上升
  if (rar === 'epic') base += w * 3.2;      // 史诗卡越后面越容易刷出来
  return base;
}
/* ===== 强化卡池 =====
   字段：id 唯一键 · rar 稀有度(common/rare/epic，权重见 RARITY) · name 卡名 · desc 面板说明 ·
        apply 抽到后立即执行的加成效应用 · elKey 有值时表示「某座塔专属」强化（无则通用）*/
/* BUFF_POOL 字段成组说明（数组顺序无关抽取权重，抽卡用加权随机）：
 * · id：字符串唯一键，禁卡表、已抽优先表、换牌排除都按它记，重复会导致相互影响；请勿轻易改名（存档/UI可能引用）。
 * · rar：common/rare/epic，决定 RARITY 颜色与 rarityWeight 权重；· name/desc：展示与提示。
 * · apply：无参数、无返回值的立即生效回调；由 grantCard() 在卡被选中（或商店“战术档案”随机给卡）时执行一次。
 *   直接改 BUFFS 的通用项、hp/护盾、goldAdd，或对专属项必须通过 twAdd(elem,field,v) 写入以保证缓存失效。
 * · elKey：可选，存在时表示某塔的专属强化（如 'fire'）；pickBuffs 保底时会优先当前已建对应塔的专属卡并
 *   忽略没有对应塔的卡，grantCard 会给 SET_COUNT[elKey] 累加并检查套装（集 3 张同元素专属卡激活）。
 *   gatling 的专属卡存在但 ELEM_SETS 没有 gatling 项，因此只加属性计数、不会点亮套装。
 * 每张卡下方的单行注释说明它自己的 apply 回调做什么；改效果时同步 desc 与 manual.md 并重跑构建/test/。
 */
var BUFF_POOL = [
  /* —— 普通：稳扎稳打 —— */
  // 火力强化 apply：抽到即 BUFFS.dmg += 0.25（所有塔伤害 +25%）；无参无返回，立即生效可叠加。
  { id:'dmg',   rar:'common', name:'火力强化', desc:'所有塔伤害 +25%',        apply:function(){ BUFFS.dmg += 0.25; } },
  // 超频 apply：BUFFS.rate += 0.20（攻速 +20%，statAt 中作分母倍率）；无参无返回。
  { id:'rate',  rar:'common', name:'超频',     desc:'所有塔攻速 +20%',        apply:function(){ BUFFS.rate += 0.20; } },
  // 雷达升级 apply：BUFFS.range += 0.18（全塔射程倍率 +18%）；无参无返回。
  { id:'range', rar:'common', name:'雷达升级', desc:'所有塔射程 +18%',        apply:function(){ BUFFS.range += 0.18; } },
  // 战时经济 apply：BUFFS.gold += 0.35（击杀金币倍率 +35%，在 killEnemy 结算时乘入）；无参无返回。
  { id:'gold',  rar:'common', name:'战时经济', desc:'击杀金币 +35%',          apply:function(){ BUFFS.gold += 0.35; } },
  // 装甲修复 apply：hp = min(MAXHP, hp+4)（立即回 4 血，不超上限）；无参无返回。
  { id:'hp',    rar:'common', name:'装甲修复', desc:'立即回 4 点基地血量',    apply:function(){ hp = Math.min(MAXHP, hp + 4); } },
  // 射程校准 apply：BUFFS.range += 0.10（可与其他射程卡叠加）；无参无返回。
  { id:'range2',rar:'common', name:'射程校准', desc:'所有塔射程 +10%（可叠加）', apply:function(){ BUFFS.range += 0.10; } },
  // 塔位折扣 apply：BUFFS.costCut = min(0.5, 原值+0.10)（全塔位建造成本折扣，封顶 50%）；无参无返回。
  { id:'cost',  rar:'common', name:'塔位折扣', desc:'建塔费用 -10%（可叠加）', apply:function(){ BUFFS.costCut = Math.min(0.5, BUFFS.costCut + 0.10); } },
  /* —— 稀有：战术级 —— */
  // 瞄准模块 apply：BUFFS.crit += 0.12（全塔暴击率加法 +12%，命中时按该概率掷暴击）；无参无返回。
  { id:'crit',  rar:'rare', name:'瞄准模块', desc:'暴击率 +12%（2.5 倍伤）', apply:function(){ BUFFS.crit += 0.12; } },
  // 连杀引擎 apply：BUFFS.combo += 1（把连杀伤害公式中的加成倍率加倍，每张叠加）；无参无返回。
  { id:'combo', rar:'rare', name:'连杀引擎', desc:'连杀伤害加成翻倍',       apply:function(){ BUFFS.combo += 1; } },
  // 共鸣增幅 apply：BUFFS.reso += 0.6（放大共鸣 dmgMul 超过 1 的加成部分）；无参无返回。
  { id:'reso',  rar:'rare', name:'共鸣增幅', desc:'元素共鸣效果 +60%',      apply:function(){ BUFFS.reso += 0.6; } },
  // 扩散弹头 apply：BUFFS.splash += 0.45（溅射半径倍率 +45%，在 hitEnemy 乘进 spR）；无参无返回。
  { id:'splash',rar:'rare', name:'扩散弹头', desc:'溅射半径 +45%',          apply:function(){ BUFFS.splash += 0.45; } },
  // 战争财 apply：goldAdd(180)（立即获得 180 金币，同时更新 Number 与 BigInt 双账本）；无参无返回。
  { id:'gold2', rar:'rare', name:'战争财',   desc:'立即获得 180 金币',      apply:function(){ goldAdd(180); } },
  // 金库利息 apply：BUFFS.interest += 0.08（每波结算按 gold*interest 四舍五入发利息）；无参无返回。
  { id:'bank',  rar:'rare', name:'金库利息', desc:'每波结束按当前金币 +8% 结算利息', apply:function(){ BUFFS.interest += 0.08; } },
  // 修复无人机 apply：BUFFS.regen += 2（每波开始回 2 血，满血则转等量护盾，在 startWave 处理）；无参无返回。
  { id:'regen', rar:'rare', name:'修复无人机', desc:'每波开始回 2 血（满血时转成等量护盾）', apply:function(){ BUFFS.regen += 2; } },
  // BOSS 猎手 apply：BUFFS.bossDmg += 0.40（对 BOSS 加伤乘区，仅 e.boss 目标生效）；无参无返回。
  { id:'bossh', rar:'rare', name:'BOSS 猎手', desc:'对 BOSS 伤害 +40%',     apply:function(){ BUFFS.bossDmg += 0.40; } },
  /* —— 史诗：改变打法 —— */
  // 穿甲弹芯 apply：BUFFS.pierceAdd += 0.50（无视 50% 护甲，与词条/其它穿透累加后在 hitEnemy 封顶 1）；无参无返回。
  { id:'pierce',rar:'epic', name:'穿甲弹芯', desc:'所有塔无视敌人 50% 护甲', apply:function(){ BUFFS.pierceAdd += 0.50; } },
  // 绝对零度 apply：BUFFS.slowAdd += 0.30（实际只加在 hitEnemy 的减速持续时间比例；卡面“减速效果×1.5”未在此回调另写强度字段）；无参无返回。
  { id:'zero',  rar:'epic', name:'绝对零度', desc:'减速效果 ×1.5、持续时间 +30%', apply:function(){ BUFFS.slowAdd += 0.30; } },
  // 连锁爆破 apply：BUFFS.splashDmg += 0.40（溅射伤害系数加 40%，在 spK 乘 1+该值）；无参无返回。
  { id:'blast', rar:'epic', name:'连锁爆破', desc:'溅射伤害 +40%',          apply:function(){ BUFFS.splashDmg += 0.40; } },
  // 毒液浓缩 apply：BUFFS.dotAdd += 0.60（毒伤乘区 1+该值）；无参无返回。
  { id:'venom', rar:'epic', name:'毒液浓缩', desc:'中毒伤害 +60%',          apply:function(){ BUFFS.dotAdd += 0.60; } },
  // 元素超载 apply：BUFFS.elBoost += 0.50（放大 el 元素专精超出 1 的部分，statAt 的 elK）；无参无返回。
  { id:'over',  rar:'epic', name:'元素超载', desc:'元素专精效果 +50%（可叠加）', apply:function(){ BUFFS.elBoost += 0.50; } },
  /* —— v7.8 新增通用强化卡：20 张（普通 8 / 稀有 7 / 史诗 5），双效与经济型为主 —— */
  /* —— 普通：小幅稳扎稳打（8 张） —— */
  // 望远校准 apply：BUFFS.range += 0.15（全塔射程 +15%）；无参无返回。
  { id:'g_scope',  rar:'common', name:'望远校准', desc:'所有塔射程 +15%',                     apply:function(){ BUFFS.range += 0.15; } },
  // 疾风齿轮 apply：BUFFS.rate += 0.12（全塔攻速 +12%）；无参无返回。
  { id:'g_gear',   rar:'common', name:'疾风齿轮', desc:'所有塔攻速 +12%',                     apply:function(){ BUFFS.rate += 0.12; } },
  // 战地拾荒 apply：BUFFS.gold += 0.18（击杀金币倍率 +18%）；无参无返回。
  { id:'g_tithe',  rar:'common', name:'战地拾荒', desc:'击杀金币 +18%',                       apply:function(){ BUFFS.gold += 0.18; } },
  // 应急护板 apply：BUFFS.shieldHP += 3（立即获得 3 点基地护盾，先于血量抵挡漏怪）；无参无返回。
  { id:'g_plate',  rar:'common', name:'应急护板', desc:'立即获得 3 点护盾',                   apply:function(){ BUFFS.shieldHP += 3; } },
  // 精准打磨 apply：BUFFS.crit += 0.08（全塔暴击率 +8%）；无参无返回。
  { id:'g_edge',   rar:'common', name:'精准打磨', desc:'暴击率 +8%（2.5 倍伤）',              apply:function(){ BUFFS.crit += 0.08; } },
  // 霜冻残留 apply：BUFFS.slowAdd += 0.15（减速持续时间 +15%）；无参无返回。
  { id:'g_frost',  rar:'common', name:'霜冻残留', desc:'减速持续时间 +15%',                   apply:function(){ BUFFS.slowAdd += 0.15; } },
  // 物资议价 apply：BUFFS.costCut = min(0.5, 原值+0.08)（建塔费用折扣 +8%，与塔位折扣共用 50% 上限）；无参无返回。
  { id:'g_trade',  rar:'common', name:'物资议价', desc:'建塔费用 -8%',                        apply:function(){ BUFFS.costCut = Math.min(0.5, BUFFS.costCut + 0.08); } },
  // 双管齐下 apply：BUFFS.dmg += 0.10 且 BUFFS.rate += 0.08（同时加伤害与攻速）；无参无返回。
  { id:'g_pair',   rar:'common', name:'双管齐下', desc:'所有塔伤害 +10%、攻速 +8%',           apply:function(){ BUFFS.dmg += 0.10; BUFFS.rate += 0.08; } },
  /* —— 稀有：战术级（7 张） —— */
  // 战利金库 apply：BUFFS.gold += 0.20 且 BUFFS.interest += 0.05（击杀收益与每波利息双加）；无参无返回。
  { id:'g_greed',  rar:'rare',   name:'战利金库', desc:'击杀金币 +20%、每波利息 +5%',         apply:function(){ BUFFS.gold += 0.20; BUFFS.interest += 0.05; } },
  // 全域校射 apply：BUFFS.range += 0.25 且 BUFFS.splash += 0.15（射程与溅射半径双加成）；无参无返回。
  { id:'g_reach',  rar:'rare',   name:'全域校射', desc:'所有塔射程 +25%、溅射半径 +15%',      apply:function(){ BUFFS.range += 0.25; BUFFS.splash += 0.15; } },
  // 血战成瘾 apply：BUFFS.combo += 1 且 BUFFS.crit += 0.06（连杀伤害强化并加暴击率）；无参无返回。
  { id:'g_slay',   rar:'rare',   name:'血战成瘾', desc:'连杀伤害加成翻倍、暴击率 +6%',        apply:function(){ BUFFS.combo += 1; BUFFS.crit += 0.06; } },
  // 破甲涂层 apply：BUFFS.pierceAdd += 0.30（全塔无视 30% 护甲，与其它穿透加法累计）；无参无返回。
  { id:'g_armor',  rar:'rare',   name:'破甲涂层', desc:'所有塔无视敌人 30% 护甲',             apply:function(){ BUFFS.pierceAdd += 0.30; } },
  // 战地军医 apply：BUFFS.regen += 2 且立即 hp = min(MAXHP, hp+3)（后续波次回复并当下回血）；无参无返回。
  { id:'g_mercy',  rar:'rare',   name:'战地军医', desc:'每波开始回 2 血（满血转护盾）、立即回 3 点基地血', apply:function(){ BUFFS.regen += 2; hp = Math.min(MAXHP, hp + 3); } },
  // 悬赏标记 apply：BUFFS.bossDmg += 0.30 且 BUFFS.gold += 0.15（对 BOSS 增伤并提高击杀收益）；无参无返回。
  { id:'g_bounty', rar:'rare',   name:'悬赏标记', desc:'对 BOSS 伤害 +30%、击杀金币 +15%',    apply:function(){ BUFFS.bossDmg += 0.30; BUFFS.gold += 0.15; } },
  // 腐蚀酸液 apply：BUFFS.dotAdd += 0.30 且 BUFFS.splashDmg += 0.15（毒伤与溅射伤害双加成）；无参无返回。
  { id:'g_acid',   rar:'rare',   name:'腐蚀酸液', desc:'中毒伤害 +30%、溅射伤害 +15%',        apply:function(){ BUFFS.dotAdd += 0.30; BUFFS.splashDmg += 0.15; } },
  /* —— 史诗：改变打法（5 张） —— */
  // 黄金律法 apply：BUFFS.interest += 0.25 且 BUFFS.costCut = min(0.5, 原值+0.25)（每波利息更高并给建塔折扣）；无参无返回。
  { id:'g_econ',   rar:'epic',   name:'黄金律法', desc:'每波利息 +25%、建塔费用 -25%',        apply:function(){ BUFFS.interest += 0.25; BUFFS.costCut = Math.min(0.5, BUFFS.costCut + 0.25); } },
  // 共鸣圣物 apply：BUFFS.reso += 1.0 且 BUFFS.elBoost += 0.50（共鸣增幅与元素专精倍率同时提高）；无参无返回。
  { id:'g_relic',  rar:'epic',   name:'共鸣圣物', desc:'元素共鸣效果 +100%、元素专精收益 +50%', apply:function(){ BUFFS.reso += 1.0; BUFFS.elBoost += 0.50; } },
  // 震地引信 apply：BUFFS.splash += 0.80 且 BUFFS.splashDmg += 0.30（大幅扩溅射半径并增溅射伤害）；无参无返回。
  { id:'g_quake',  rar:'epic',   name:'震地引信', desc:'溅射半径 +80%、溅射伤害 +30%',        apply:function(){ BUFFS.splash += 0.80; BUFFS.splashDmg += 0.30; } },
  // 增幅信标 apply：BUFFS.aura += 0.60（辅助塔光环效果倍率 +60%，auraBonus 的 k）；无参无返回。
  { id:'g_beacon', rar:'epic',   name:'增幅信标', desc:'辅助塔光环效果 +60%',                 apply:function(){ BUFFS.aura += 0.60; } },
  // 孤注一掷 apply：goldAdd(650)（一次性获得 650 金币，无持续强化）；无参无返回。
  { id:'g_hoard',  rar:'epic',   name:'孤注一掷', desc:'立即获得 650 金币（一次性暴富，无持续加成）', apply:function(){ goldAdd(650); } },
  /* —— v7.8 炮塔专属强化卡：每座塔 4 张（common×2 / rare×1 / epic×1）——
     只在「玩家已建了对应塔」时才会刷出来；效果由 twAdd 累加进 BUFFS.tw[elem]，可叠加 */
  /* ===== 🔥 火焰塔：小范围溅射 ===== */
  // 燃料增效 apply：twAdd('fire','splashR',0.25)，火塔溅射半径 +0.25 格；无参无返回，必须走 twAdd 刷新缓存。
  { id:'t_fire_1', elKey:'fire', rar:'common', name:'燃料增效',
    desc:'🔥 火焰塔溅射半径 +0.25 格', apply:function(){ twAdd('fire','splashR',0.25); } },
  // 助燃药剂 apply：twAdd('fire','splashK',0.15)，火塔溅射伤害系数 +15%；无参无返回。
  { id:'t_fire_2', elKey:'fire', rar:'common', name:'助燃药剂',
    desc:'🔥 火焰塔溅射伤害 +15%', apply:function(){ twAdd('fire','splashK',0.15); } },
  // 喷射增压 apply：twAdd('fire','rate',0.25)，火塔攻速乘区 +25%；无参无返回。
  { id:'t_fire_3', elKey:'fire', rar:'rare', name:'喷射增压',
    desc:'🔥 火焰塔攻速 +25%', apply:function(){ twAdd('fire','rate',0.25); } },
  // 烈焰风暴 apply：twAdd fire 的 splashR +0.9 与 splashK +0.55（火塔大量扩溅射并增伤）；无参无返回。
  { id:'t_fire_4', elKey:'fire', rar:'epic', name:'烈焰风暴',
    desc:'🔥 火焰塔溅射半径 +0.9 格、溅射伤害 +55%', apply:function(){ twAdd('fire','splashR',0.9); twAdd('fire','splashK',0.55); } },

  /* ===== ❄️ 冰霜塔：减速控场 ===== */
  // 寒潮延展 apply：twAdd('ice','slowT',0.2)，冰塔减速时长 +0.2 秒；无参无返回。
  { id:'t_ice_1', elKey:'ice', rar:'common', name:'寒潮延展',
    desc:'❄️ 冰霜塔减速时长 +0.2 秒', apply:function(){ twAdd('ice','slowT',0.2); } },
  // 霜环扩散 apply：twAdd('ice','slowR',0.2)，冰塔命中后的减速波及半径 +0.2 格；无参无返回。
  { id:'t_ice_2', elKey:'ice', rar:'common', name:'霜环扩散',
    desc:'❄️ 冰霜塔减速范围 +0.2 格', apply:function(){ twAdd('ice','slowR',0.2); } },
  // 深冻结界 apply：twAdd('ice','slowK',0.25)，冰塔减速强度 +25%（slowV 分母更大，速度压得更低）；无参无返回。
  { id:'t_ice_3', elKey:'ice', rar:'rare', name:'深冻结界',
    desc:'❄️ 冰霜塔减速强度 +25%', apply:function(){ twAdd('ice','slowK',0.25); } },
  // 绝对冰封 apply：twAdd ice 的 slowT +0.8 与 slowK +0.45（更久更强的减速）；无参无返回。
  { id:'t_ice_4', elKey:'ice', rar:'epic', name:'绝对冰封',
    desc:'❄️ 冰霜塔减速时长 +0.8 秒、减速强度 +45%', apply:function(){ twAdd('ice','slowT',0.8); twAdd('ice','slowK',0.45); } },

  /* ===== ⚡ 雷电塔：链式弹射 ===== */
  // 超导链接 apply：twAdd('thunder','chain',1)，雷塔链弹总目标数 +1（elemAt 中按四舍五入累加）；无参无返回。
  { id:'t_thunder_1', elKey:'thunder', rar:'common', name:'超导链接',
    desc:'⚡ 雷电塔链弹 +1 个目标', apply:function(){ twAdd('thunder','chain',1); } },
  // 低损导流 apply：twAdd('thunder','chainK',0.03)，提高链弹每跳衰减系数（elemAt 里加进 chainK）；无参无返回。
  { id:'t_thunder_2', elKey:'thunder', rar:'common', name:'低损导流',
    desc:'⚡ 雷电塔链弹每跳衰减改善 +0.03', apply:function(){ twAdd('thunder','chainK',0.03); } },
  // 雷暴蓄能 apply：twAdd('thunder','dmg',0.30)，雷塔单塔伤害乘区 +30%；无参无返回。
  { id:'t_thunder_3', elKey:'thunder', rar:'rare', name:'雷暴蓄能',
    desc:'⚡ 雷电塔伤害 +30%', apply:function(){ twAdd('thunder','dmg',0.30); } },
  // 万雷落顶 apply：twAdd thunder 的 chain +3 与 chainK +0.12（更多链弹目标并降低首跳衰减）；无参无返回。
  { id:'t_thunder_4', elKey:'thunder', rar:'epic', name:'万雷落顶',
    desc:'⚡ 雷电塔链弹 +3 个目标、每跳衰减改善 +0.12', apply:function(){ twAdd('thunder','chain',3); twAdd('thunder','chainK',0.12); } },

  /* ===== ☠️ 剧毒塔：大范围持续毒 ===== */
  // 毒液加浓 apply：twAdd('poison','dotFlat',3)，剧毒塔毒伤基础值 +3/秒（先加在毒伤括号内再乘其它乘区）；无参无返回。
  { id:'t_poison_1', elKey:'poison', rar:'common', name:'毒液加浓',
    desc:'☠️ 剧毒塔毒伤 +3/秒', apply:function(){ twAdd('poison','dotFlat',3); } },
  // 余毒难消 apply：twAdd('poison','dotT',0.5)，中毒持续时间 +0.5 秒；无参无返回。
  { id:'t_poison_2', elKey:'poison', rar:'common', name:'余毒难消',
    desc:'☠️ 剧毒塔中毒持续 +0.5 秒', apply:function(){ twAdd('poison','dotT',0.5); } },
  // 瘴气弥漫 apply：twAdd('poison','dotR',0.3)，上毒范围 +0.3 格（elemAt 读 dotR，但当前 09-fire 的语句顺序见该处说明）；无参无返回。
  { id:'t_poison_3', elKey:'poison', rar:'rare', name:'瘴气弥漫',
    desc:'☠️ 剧毒塔中毒范围 +0.3 格', apply:function(){ twAdd('poison','dotR',0.3); } },
  // 瘟疫之源 apply：twAdd poison 的 dotMul +0.7（毒伤乘区）与 dotFlat +12（毒伤加值）；无参无返回。
  { id:'t_poison_4', elKey:'poison', rar:'epic', name:'瘟疫之源',
    desc:'☠️ 剧毒塔毒伤乘区 +70%、毒伤 +12/秒', apply:function(){ twAdd('poison','dotMul',0.7); twAdd('poison','dotFlat',12); } },

  /* ===== 🔨 物理塔：单体破甲 ===== */
  // 破甲锤击 apply：twAdd('phys','antiArmor',0.15)，物理塔对带甲目标额外伤害比例 +15%；无参无返回。
  { id:'t_phys_1', elKey:'phys', rar:'common', name:'破甲锤击',
    desc:'🔨 物理塔对有护甲目标伤害 +15%', apply:function(){ twAdd('phys','antiArmor',0.15); } },
  // 淬火重锤 apply：twAdd('phys','dmg',0.15)，物理塔单塔伤害乘区 +15%；无参无返回。
  { id:'t_phys_2', elKey:'phys', rar:'common', name:'淬火重锤',
    desc:'🔨 物理塔伤害 +15%', apply:function(){ twAdd('phys','dmg',0.15); } },
  // 暴风连锤 apply：twAdd('phys','rate',0.25)，物理塔攻速乘区 +25%；无参无返回。
  { id:'t_phys_3', elKey:'phys', rar:'rare', name:'暴风连锤',
    desc:'🔨 物理塔攻速 +25%', apply:function(){ twAdd('phys','rate',0.25); } },
  // 碎甲屠戮 apply：twAdd phys 的 antiArmor +0.55 与 boss +0.9（对带甲与对 BOSS 增伤）；无参无返回。
  { id:'t_phys_4', elKey:'phys', rar:'epic', name:'碎甲屠戮',
    desc:'🔨 物理塔对有护甲目标伤害 +55%、对 BOSS 伤害 +90%', apply:function(){ twAdd('phys','antiArmor',0.55); twAdd('phys','boss',0.9); } },

  /* ===== 📡 辅助塔：光环增益 ===== */
  // 共鸣指挥 apply：twAdd('support','auraDmg',0.08)，辅助塔对相邻塔的伤害光环比例 +8%；无参无返回。
  { id:'t_support_1', elKey:'support', rar:'common', name:'共鸣指挥',
    desc:'📡 辅助塔光环伤害加成 +8%', apply:function(){ twAdd('support','auraDmg',0.08); } },
  // 节拍共鸣 apply：twAdd('support','auraRate',0.06)，辅助塔的攻速光环比例 +6%；无参无返回。
  { id:'t_support_2', elKey:'support', rar:'common', name:'节拍共鸣',
    desc:'📡 辅助塔光环攻速加成 +6%', apply:function(){ twAdd('support','auraRate',0.06); } },
  // 廉价信标 apply：twAdd('support','cost',0.15)，辅助塔的造价专属折扣 +15%（towerCost 中与全局折扣相加封顶 50%）；无参无返回。
  { id:'t_support_3', elKey:'support', rar:'rare', name:'廉价信标',
    desc:'📡 辅助塔建塔费 -15%', apply:function(){ twAdd('support','cost',0.15); } },
  // 全域共鸣 apply：twAdd support 的 auraDmg +0.28 与 auraRate +0.22（大幅提高辅助光环两种加成）；无参无返回。
  { id:'t_support_4', elKey:'support', rar:'epic', name:'全域共鸣',
    desc:'📡 辅助塔光环伤害加成 +28%、光环攻速加成 +22%', apply:function(){ twAdd('support','auraDmg',0.28); twAdd('support','auraRate',0.22); } },

  /* ===== 🎯 狙击塔：超远点杀高价值 ===== */
  // 远端校准 apply：twAdd('sniper','range',0.15)，狙击塔专属射程加成 +0.15（statAt 乘进 range）；无参无返回。
  { id:'t_sniper_1', elKey:'sniper', rar:'common', name:'远端校准',
    desc:'🎯 狙击塔射程 +0.15 格', apply:function(){ twAdd('sniper','range',0.15); } },
  // 猎杀标记 apply：twAdd('sniper','hv',0.2)，狙击对高价值目标（医疗/精英/BOSS）加伤比例 +20%；无参无返回。
  { id:'t_sniper_2', elKey:'sniper', rar:'common', name:'猎杀标记',
    desc:'🎯 狙击塔对高价值目标伤害 +20%', apply:function(){ twAdd('sniper','hv',0.2); } },
  // 一枪爆头 apply：twAdd('sniper','crit',0.15)，狙击塔暴击率 +15%；无参无返回。
  { id:'t_sniper_3', elKey:'sniper', rar:'rare', name:'一枪爆头',
    desc:'🎯 狙击塔暴击率 +15%', apply:function(){ twAdd('sniper','crit',0.15); } },
  // 斩首密令 apply：twAdd sniper 的 hv +0.7 与 boss +0.9（对高价值与 BOSS 双重增伤）；无参无返回。
  { id:'t_sniper_4', elKey:'sniper', rar:'epic', name:'斩首密令',
    desc:'🎯 狙击塔对高价值目标伤害 +70%、对 BOSS 伤害 +90%', apply:function(){ twAdd('sniper','hv',0.7); twAdd('sniper','boss',0.9); } },

  /* ===== 💥 榴弹塔：大范围爆破 ===== */
  // 弹药扩容 apply：twAdd('mortar','splashR',0.25)，榴弹塔溅射半径 +0.25 格；无参无返回。
  { id:'t_mortar_1', elKey:'mortar', rar:'common', name:'弹药扩容',
    desc:'💥 榴弹塔溅射半径 +0.25 格', apply:function(){ twAdd('mortar','splashR',0.25); } },
  // 重装药包 apply：twAdd('mortar','dmg',0.15)，榴弹塔单塔伤害乘区 +15%；无参无返回。
  { id:'t_mortar_2', elKey:'mortar', rar:'common', name:'重装药包',
    desc:'💥 榴弹塔伤害 +15%', apply:function(){ twAdd('mortar','dmg',0.15); } },
  // 破片强化 apply：twAdd('mortar','splashK',0.3)，榴弹塔溅射伤害系数 +30%；无参无返回。
  { id:'t_mortar_3', elKey:'mortar', rar:'rare', name:'破片强化',
    desc:'💥 榴弹塔溅射伤害 +30%', apply:function(){ twAdd('mortar','splashK',0.3); } },
  // 饱和轰炸 apply：twAdd mortar 的 splashR +1.2 与 splashK +0.35（大幅扩大爆破范围并增伤）；无参无返回。
  { id:'t_mortar_4', elKey:'mortar', rar:'epic', name:'饱和轰炸',
    desc:'💥 榴弹塔溅射半径 +1.2 格、溅射伤害 +35%', apply:function(){ twAdd('mortar','splashR',1.2); twAdd('mortar','splashK',0.35); } },
  /* ===== v8.21 机枪塔（第 9 座）专属卡 4 张：common×2 / rare×1 / epic×1 ===== */
  // 枪管散热 apply：twAdd('gatling','rate',0.12)，机枪塔攻速乘区 +12%；无参无返回。
  { id:'t_gatling_1', elKey:'gatling', rar:'common', name:'枪管散热',
    desc:'🔫 机枪塔攻速 +12%', apply:function(){ twAdd('gatling','rate',0.12); } },
  // 穿甲弹链 apply：twAdd('gatling','dmg',0.15)，机枪塔单塔伤害乘区 +15%；无参无返回。
  { id:'t_gatling_2', elKey:'gatling', rar:'common', name:'穿甲弹链',
    desc:'🔫 机枪塔伤害 +15%', apply:function(){ twAdd('gatling','dmg',0.15); } },
  // 精密校枪 apply：twAdd('gatling','range',0.18)，机枪塔射程倍率 +18%；无参无返回。
  { id:'t_gatling_3', elKey:'gatling', rar:'rare', name:'精密校枪',
    desc:'🔫 机枪塔射程 +18%', apply:function(){ twAdd('gatling','range',0.18); } },
  // 金属风暴 apply：twAdd('gatling','dmg',0.40)，机枪塔单塔伤害乘区 +40%；无参无返回。
  { id:'t_gatling_4', elKey:'gatling', rar:'epic', name:'金属风暴',
    desc:'🔫 机枪塔伤害 +40%（高频低伤，专治单次减伤）', apply:function(){ twAdd('gatling','dmg',0.40); } },
];
/* v7.8：本局已经出现过的卡 id —— 抽卡时优先给玩家「没见过的卡」，
   否则 70+ 张的卡池会反复只刷那几张，专属强化也永远看不见 */
// pickedIds 是普通对象 {卡id:1}：由 pickBuffs 每抽到一张就写入（包括三选一、禁卡重抽等），只用于
// 优先展示未出现过的卡，不是玩家已拥有的计数（拥有/套装计数在 runCards/SET_COUNT）；新一局需清空。
var pickedIds = {};
/* 返回当前场上已建炮塔的元素集合（抽卡时用来判断哪些塔的专属强化值得给）*/
// 无参数；@returns {object} {元素key:1} 集合。遍历全局 towers，纯查询无副作用；空场返回 {}。
function builtElemSet(){
  var s = {};
  for (var i = 0; i < towers.length; i++) s[towers[i].elem] = 1;
  return s;
}
/* 强化卡抽取核心：先保底一张「已建炮塔」的专属强化，其余按稀有度权重抽，且优先未抽过的卡；返回 n 张卡 */
// @param {number} n 期望返回张数（正常 3）；@param {object} [excludeIds] 本次刷新额外排除的卡 id 集合（如换一批时的当前手牌）。
// @returns {Array<object>} 抽出的卡对象数组（引用 BUFF_POOL 元素），数量可能少于 n（可选池耗尽）；无卡时返回 []。
// 副作用：向 pickedIds 写入本次抽中的 id（跨次偏好未抽过的卡）；不执行 apply，不直接改 BUFFS/手牌。
// 流程：① 过滤掉本局禁卡 bannedIds 与 excludeIds；② 专属卡优先从“已建对应元素塔”的卡里抽，若没有则放宽到
// 全部允许的专属卡、最后即使全部被禁/排除也退到池中任意专属卡（防止专属保底为空）；在有资格的专属卡里优先
// 未选过的（eFresh），随机取一张；③ 其余名额只从通用卡（!elKey）允许池里抽，未抽过的通用卡够填满时只看未抽过的；
// ④ 加权不放回抽样：每轮按 rarityWeight(rar, wave) 计算权重总和后用随机数落桶，选中即从 pool splice 掉。
// 注意专属卡只保底 1 张，通用池不够时结果会少于 n；bannedIds/excludeIds 不会过滤第三次专属兜底。
function pickBuffs(n, excludeIds){
  var out = [], i;
  var ex = excludeIds || {};
  // 局部函数表达式 okCard：@param {object} b 卡对象；@returns {boolean} 未被禁且不在本次排除表中为 true。
  var okCard = function(b){ return !bannedIds[b.id] && !ex[b.id]; };   /* v8.7：本局禁掉的卡 + 本次刷新要排除的卡 */
  /* —— ① 保底一张炮塔专属强化：只从「玩家已经建了的塔」里抽（没建的塔抽到也白搭）—— */
  var have = builtElemSet();
  // filter 匿名回调：只保留 elKey 且对应塔已建、通过 okCard 的专属卡。
  var experts = BUFF_POOL.filter(function(b){ return b.elKey && have[b.elKey] && okCard(b); });
  // 放宽一档：没建对应塔也允许抽，但仍排除禁卡/本次排除。
  if (!experts.length) experts = BUFF_POOL.filter(function(b){ return b.elKey && okCard(b); });
  // 最后兜底：只要池里还有专属卡就返回（不再看禁用/排除，避免没有保底可给）。
  if (!experts.length) experts = BUFF_POOL.filter(function(b){ return b.elKey; });
  if (experts.length){
    // filter 匿名回调：筛出本局还未抽到过的专属卡，尽量给新鲜感。
    var eFresh = experts.filter(function(b){ return !pickedIds[b.id]; });
    var ep = eFresh.length ? eFresh : experts;
    var e1 = ep[Math.floor(Math.random() * ep.length)];
    out.push(e1); pickedIds[e1.id] = 1;
  }
  /* —— ② 其余位置：通用卡按稀有度加权；若「没见过的通用卡」还有余量就优先给新的 —— */
  // filter 匿名回调：通用卡（无 elKey）且允许抽的进入候选池。
  var pool = BUFF_POOL.filter(function(b){ return !b.elKey && okCard(b); });
  // filter 匿名回调：通用候选池中尚未抽到过的卡；够补满剩余名额时整体替换候选池。
  var freshPool = pool.filter(function(b){ return !pickedIds[b.id]; });
  if (freshPool.length >= (n - out.length)) pool = freshPool;
  while (out.length < n && pool.length){
    var total = 0, w = [];
    for (i = 0; i < pool.length; i++){ w[i] = rarityWeight(pool[i].rar, wave); total += w[i]; }
    var r = Math.random() * total, pick = 0;
    for (i = 0; i < pool.length; i++){ r -= w[i]; if (r <= 0){ pick = i; break; } }
    var chosen = pool.splice(pick, 1)[0];
    out.push(chosen); pickedIds[chosen.id] = 1;
  }
  return out;
}
/* v8.0：无尽契约三选一（复用强化卡面板；契约界面隐藏「跳过」——这是必须做的抉择） */
// 无参数、无返回值。副作用：lastPanel='pact'、running=false、paused=true、setSkipBtnVisible(false)；
// 从 PACT_POOL 副本无放回随机抽最多 3 个（splice 保证不重复），重写 #buffList 标题与选择按钮，最后显示 #buffOv。
// 点击某契约按钮：p.apply() 应用代价/收益并 PACT.taken.push(p.name)；recalcResonance()、updateHud()；
// closeBuffPanel() 清理选卡状态；恢复 running=true/paused=false/last=0；升级音效与飘字；最后 showBuffChoices()
// 继续本波的普通强化卡三选一（契约本身必选，跳过按钮全程隐藏）。
function showPactChoices(){
  lastPanel = 'pact';
  running = false; paused = true;
  setSkipBtnVisible(false);           /* v8.12：契约面板隐藏并且不允许跳过 */
  var pool = PACT_POOL.slice(), picks = [];
  while (picks.length < 3 && pool.length) picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  var el = document.getElementById('buffList');
  el.innerHTML = '<div style="font-size:13px;font-weight:700;color:#ffd76a;text-align:center;margin-bottom:6px;">'
    + '⚔ 无尽契约 · 第 ' + wave + ' 波已过 · 必选其一</div>'
    + '<div style="font-size:11px;color:#a894d8;text-align:center;margin-bottom:6px;">代价与收益并存，每份契约都会累积影响到后面所有波</div>';
  // 匿名遍历回调：为三个随机契约分别建按钮并设置样式/文案；内部点击回调按 p 闭包应用该契约。
  picks.forEach(function(p){
    var btn = document.createElement('button');
    btn.className = 'btn';
    btn.style.cssText = 'padding:13px 15px;font-size:14.5px;width:100%;line-height:1.5;text-align:left;'
      + 'border-color:#ff9a6a;box-shadow:0 0 12px #ff9a6a55;';
    btn.innerHTML = '<b>' + p.name + '</b><br><span style="font-size:12px;color:#bb9cff">' + p.desc + '</span>';
    // 契约选择点击回调：阻止冒泡→p.apply() 累加契约效果并记入 PACT.taken→重算共鸣/刷新 HUD→
    // 关闭弹层恢复对局→音效/飘字→showBuffChoices() 接着弹本波强化卡三选一。
    btn.addEventListener('click', function(ev){
      ev.stopPropagation();
      p.apply(); PACT.taken.push(p.name);
      recalcResonance(); updateHud();
      closeBuffPanel();
      running = true; paused = false; last = 0;
      SFX.upgrade();
      addFloat(W / 2, H * 0.42, '契约生效：' + p.name, '#ff9a6a');
      showBuffChoices();                     /* 契约选完，继续本波的强化卡三选一 */
    });
    el.appendChild(btn);
  });
  tdOvShow('buffOv');   // 2026-12-26：无尽契约（复用 #buffOv）出现淡入
}
/* 只刷新强化卡面板的顶部文案与按钮高亮，不重抽卡（切详略/进出禁卡模式时调用）*/
// 无参数、无返回值。副作用：lastPanel='buff'；读 #buffTitle/#buffSub/#banBtn，改标题（禁卡模式 vs 选择强化）、
// 副标题（archetypeNow() 的倾向文案、换牌/禁卡剩余次数），以及 #banBtn 的 outline。不读写 curPicks，
// 不调用 pickBuffs()，是避免“每次刷新界面都重抽”的关键。
function updateBuffHead(){
  lastPanel = 'buff';                    /* v8.14：登记当前面板，切换文字详略时能就地重渲染 */
  /* 只刷新顶部文案与按钮高亮，**不重抽卡**（v8.12 修无限刷新 bug 的关键） */
  var _bt = document.getElementById('buffTitle'), _bs = document.getElementById('buffSub');
  var _ar = archetypeNow();
  if (_bt) _bt.textContent = banMode ? '🚫 选一张禁掉（本局不再出现）' : '选择强化';
  if (_bs) _bs.innerHTML = '🎯 当前倾向：<b style="color:#ffd76a">' + _ar.name + '</b>　<span style="font-size:11px;color:#bb9cff">'
    + _ar.hint + '</span><br><span style="font-size:10.5px;color:#8f83b5;">🔄 换一批 ' + rerollLeft + ' 次　🚫 禁卡 ' + banLeft + ' 次</span>';
  var _bb = document.getElementById('banBtn');
  if (_bb) _bb.style.outline = banMode ? '2px solid #ffd76a' : 'none';
}
/* 打开强化卡选择面板：reuse=true 且手上已有卡时原样沿用，否则重新抽卡；同时生成换一批/禁卡/商店按钮 */
// @param {object} [excludeIds] 传给 pickBuffs 的本次排除卡 id 集合（换一批时排除当前手牌）；
// @param {boolean} [reuse] 为真且 curPicks 非空时沿用当前 3 张，不重抽（从商店返回时使用；否则重抽）。
// 无返回值。副作用：running=false、paused=true、setSkipBtnVisible(true)（只有这里开放跳过换金币）；
// 必要时 curPicks=pickBuffs(3,excludeIds).slice()；清空并重写 #buffList：每张卡按钮按稀有度着色/光晕，
// 点击回调：若处于 banMode 且还有 banLeft，则把该卡 id 写入 bannedIds、扣 banLeft、退出禁卡模式、提示并
// 重抽界面；否则 grantCard(b) 应用到账本（可能激活套装/成就）、教学 tutMark('buff')、recalcResonance()、
// updateHud()、closeBuffPanel()、恢复 running=true/paused=false/last=0、升级音效与飘字。底部工具行：
// 换一批（耗一次 rerollLeft，排除当前 3 张后 showBuffChoices(ex)）、禁一张（仅切换 banMode 并 updateBuffHead，
// 绝不重抽——曾修过无限刷新 bug）、商店（closeBuffPanel→openShop）；最后显示 #buffOv。
function showBuffChoices(excludeIds, reuse){
  running = false; paused = true;
  setSkipBtnVisible(true);            /* v8.12：强化卡界面才显示「跳过」，并且它是唯一可用的场景 */
  /* v8.26 修毛毛报的「退出商店也会刷新」：从商店回来时必须**沿用原来的 3 张**，
     不能重抽（v8.12 修的「禁一张进出会重抽」是同一个坑，当时只改了禁卡那条路径）。
     reuse=true 且手上已有卡 → 原样渲染；其余情况才真的抽新卡。 */
  if (!reuse || !curPicks || !curPicks.length) curPicks = pickBuffs(3, excludeIds).slice();
  var picks = curPicks;
  var el = document.getElementById('buffList');
  el.innerHTML = '';
  updateBuffHead();
  // 匿名遍历回调：按当前 picks 建卡牌按钮（idx 未使用；rar 是稀有度配色，缺省按普通）；点击处理见下方闭包注释。
  picks.forEach(function(b, idx){
    var btn = document.createElement('button');
    btn.className = 'btn';
    btn.style.cssText = 'padding:14px 16px;font-size:15px;width:100%;line-height:1.5;letter-spacing:1px;';
    var rar = RARITY[b.rar] || RARITY.common;
    btn.style.borderColor = rar.color;
    btn.style.boxShadow = '0 0 12px ' + rar.color + '55';
    btn.innerHTML = '<b>' + b.name + '</b><span style="font-size:10px;color:' + rar.color +
      ';border:1px solid ' + rar.color + ';border-radius:8px;padding:0 5px;margin-left:6px;">' + rar.name + '</span>' +
      '<br><span style="font-size:12px;color:#bb9cff">' + b.desc + '</span>';
    // 卡牌点击回调：禁卡模式下消耗一次禁卡名额把该卡本局拉黑并重抽（return 不进 grantCard）；
    // 正常模式走统一 grantCard(b) 生效，并负责教学标记、重算共鸣、刷新 HUD、关闭弹层、恢复对局、音效/飘字。
    btn.addEventListener('click', function(ev){
      ev.stopPropagation();
      if (banMode && banLeft > 0){             /* v8.7 禁卡模式：点哪张就禁掉哪张，然后重抽 */
        bannedIds[b.id] = 1; banLeft--; banMode = false;
        showTip('已禁掉「' + b.name + '」，本局不再出现（还剩 ' + banLeft + ' 次）');
        SFX.upgrade(); showBuffChoices(); return;
      }
      grantCard(b);                            /* v8.6：走统一入口（含套装计数） */
      if (tutorial) tutMark('buff');      /* TUTORIAL_PATCH_V1：教学第 4 步 —— 点过强化卡 */
      recalcResonance(); updateHud();
      closeBuffPanel();
      running = true; paused = false; last = 0;
      SFX.upgrade();
      addFloat(W/2, H*0.4, b.name + ' 已生效', '#8ff0ff');
    });
    el.appendChild(btn);
  });
  /* v8.1 商店入口 ｜ v8.7 追加「换一批」「禁一张」（合并成一行，避免撑高面板） */
  var toolRow = document.createElement('div');
  toolRow.style.cssText = 'display:flex;gap:6px;width:100%;margin-top:7px;';
  var rerollBtn = document.createElement('button');
  rerollBtn.className = 'btn';
  rerollBtn.id = 'rerollBtn';
  rerollBtn.style.cssText = 'flex:1;padding:9px 6px;font-size:12.5px;'
    + (rerollLeft > 0 ? '' : 'opacity:.45;');
  rerollBtn.innerHTML = '🔄 换一批<br><span style="font-size:10.5px;color:#bb9cff">剩 ' + rerollLeft + ' 次</span>';
  // 换一批点击回调：次数为 0 只提示（每 5 波补 1 次由 addDraftTools 负责）；否则扣 1 次，构造 ex 表排除
  // 当前三张，播放音效后 showBuffChoices(ex) 重抽，并提示剩余次数。
  rerollBtn.addEventListener('click', function(ev){
    ev.stopPropagation();
    if (rerollLeft <= 0){ showTip('没有「换一批」次数了（每 5 波会补充 1 次）'); return; }
    rerollLeft--;
    var ex = {};
    // 匿名遍历回调：把当前每张卡的 id 标进 ex，作为下一次抽卡必须排除的集合，避免原样换回同一批。
    curPicks.forEach(function(c){ ex[c.id] = 1; });     /* 本次刷新排除当前这 3 张，避免换了个寂寞 */
    SFX.upgrade(); showBuffChoices(ex);
    showTip('已换一批（还剩 ' + rerollLeft + ' 次）');
  });
  var banBtn = document.createElement('button');
  banBtn.className = 'btn';
  banBtn.id = 'banBtn';
  banBtn.style.cssText = 'flex:1;padding:9px 6px;font-size:12.5px;'
    + (banLeft > 0 ? '' : 'opacity:.45;');
  banBtn.innerHTML = '🚫 禁一张<br><span style="font-size:10.5px;color:#bb9cff">剩 ' + banLeft + ' 次</span>';
  // 禁一张点击回调：没次数只提示；否则仅翻转 banMode 并 updateBuffHead() 改标题/高亮和提示，
  // 不重抽也不扣次数（真正禁掉在点击一张卡时扣 banLeft）；避免曾经点开/取消禁卡模式就白刷新。
  banBtn.addEventListener('click', function(ev){
    ev.stopPropagation();
    if (banLeft <= 0){ showTip('没有「禁卡」次数了'); return; }
    /* v8.12 修「无限刷新」：原来这里直接调 showBuffChoices() → 每次进出禁卡模式都会重抽 3 张，
       等于无限刷新。现在只切换模式并刷新界面文案，绝不重抽。 */
    banMode = !banMode;
    updateBuffHead();
    showTip(banMode ? '点一张卡把它禁掉（本局不再出现）' : '已取消禁卡');
  });
  var shopBtn = document.createElement('button');
  shopBtn.className = 'btn';
  shopBtn.style.cssText = 'flex:1;padding:9px 6px;font-size:12.5px;';
  shopBtn.innerHTML = '🛒 商店<br><span style="font-size:10.5px;color:#ffd76a">' + goldText() + ' 金</span>';
  // 商店按钮点击回调：关闭三选一弹层与选卡状态（不许再借跳过拿钱），再打开波间商店；离开商店时会 reuse 原手牌。
  shopBtn.addEventListener('click', function(ev){
    ev.stopPropagation();
    closeBuffPanel();
    openShop();
  });
  toolRow.appendChild(rerollBtn); toolRow.appendChild(banBtn); toolRow.appendChild(shopBtn);
  el.appendChild(toolRow);
  tdOvShow('buffOv');   // 2026-12-26：强化卡三选一出现/换一批重播公共淡入
}
/* ===== v8.21 共鸣裂隙（无尽专属）=====
   原方案是「裂隙格无法触发共鸣」，但那等于惩罚玩家精心布局，太硬。
   改成**取舍**：站在裂隙格上的塔 **伤害 +50%，但完全不参与任何共鸣**（孤立）。
   → 高伤 vs 失去共鸣/共振/增幅场，玩家要自己权衡把哪座塔放上去。
   每 15 波生成 1 个（最多同时 3 个），只在无尽模式出现，不影响已校准的 15 个正式关卡。 */
// rifts 是字符串坐标数组（每项 key 为 'c,r'；由 riftKey 生成）；每 15 波由 16-loop 调 spawnRift() 尝试生成，
// 无尽开局/教学重置时 resetRifts() 清空。上限 3 个；效果由 recalcResonance()/statAt 实现，与旧式占位不同。
var rifts = [];
/* 裂隙坐标的字符串键（供 rifts 数组存取）*/
// @param {number} c 列号；@param {number} r 行号；@returns {string} "c,r" 坐标键；纯计算无副作用。
function riftKey(c, r){ return c + ',' + r; }
/* 判断 (c,r) 上是否有裂隙（建塔时拦截：裂隙格不能建）*/
// @param {number} c 列号；@param {number} r 行号；@returns {boolean} rifts 是否包含该坐标键；纯查询。
// 注：旧注释说“建塔时拦截”，但当前代码里 onRift() 只在 recalcResonance() 中被调用判断孤立塔；
// 建塔交互没有检查它，因此裂隙格实际可以建塔，建成的塔会被孤立并获得 +50% 伤害（见 recalcResonance/statAt）。
function onRift(c, r){ return rifts.indexOf(riftKey(c, r)) >= 0; }
/* 清空所有裂隙（开新关/重开一局时调用）*/
// 无参数、无返回值；副作用：把全局 rifts 换成新的空数组；不主动重算已有塔（新局本来就会重置棋盘）。
function resetRifts(){ rifts = []; }
/* 随机生成一个元素裂隙（占用非路径空格，最多 3 个）：塔建在裂隙上可获得双元素。返回是否生成成功 */
// @returns {boolean} 成功找到合法空格并追加裂隙返回 true；已有 3 个或随机尝试耗尽返回 false。
// 无参数。副作用：在内部网格随机试最多 80 个候选（c=1..COLS-2，r=1..ROWS-2，外圈不出现裂隙），跳过路径格、
// 已有塔格、已有裂隙；成功后 push riftKey、飘字“⚡ 共鸣裂隙”+紫色 burst+showTip，并 recalcResonance() 重算全塔。
// 现行实际效果：伤害 +50%，但不参与任何共鸣（不是旧注释/旧文案所说的“双元素/不可建塔”）；本函数也不检查
// 格子是否可建塔，只避开路径/占用；80 次循环上限防止满盘时死循环，失败静默返回 false。
function spawnRift(){
  if (rifts.length >= 3) return false;
  for (var n = 0; n < 80; n++){
    var c = 1 + Math.floor(Math.random() * (COLS - 2));
    var r = 1 + Math.floor(Math.random() * (ROWS - 2));
    if (isPath(c, r) || grid[c + ',' + r]) continue;
    var k = riftKey(c, r);
    if (rifts.indexOf(k) >= 0) continue;
    rifts.push(k);
    addFloat(cx(c), cy(r), '⚡ 共鸣裂隙', '#c9a6ff');
    burst(cx(c), cy(r), '#c9a6ff', 18);
    showTip('⚡ 共鸣裂隙出现：建在上面的塔伤害 +50%，但不参与任何共鸣');
    recalcResonance();
    return true;
  }
  return false;
}
/* 绘制所有裂隙的旋涡标记（战场底层，画在格子之上、塔之下）*/
// 无参数、无返回值。只读 rifts 与 gameT：逐个把 'c,r' 拆成行列像素中心，用 ctx.save/restore 包住临时样式，
// 画半透明紫色描边方框（向内缩 2px）和四段折线旋涡；globalAlpha 用 sin(gameT*3+i*1.7) 做呼吸，
// 不同 i 相位错开。副作用仅画布绘制，不改 rifts/塔/战斗数值；由 12-draw.js 在静态层之后调用。
function drawRifts(){
  for (var i = 0; i < rifts.length; i++){
    var q = rifts[i].split(',');
    var c = parseInt(q[0], 10), r = parseInt(q[1], 10);
    var x = cx(c), y = cy(r), h = CELL * 0.5;
    ctx.save();
    ctx.globalAlpha = 0.55 + 0.25 * Math.sin(gameT * 3 + i * 1.7);
    ctx.strokeStyle = 'rgba(200,150,255,.55)'; ctx.lineWidth = 1.6;
    ctx.strokeRect(x - h + 2, y - h + 2, CELL - 4, CELL - 4);
    ctx.strokeStyle = '#c9a6ff'; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - h * 0.7, y - h * 0.75);
    ctx.lineTo(x + h * 0.15, y - h * 0.15);
    ctx.lineTo(x - h * 0.35, y + h * 0.15);
    ctx.lineTo(x + h * 0.75, y + h * 0.8);
    ctx.stroke();
    ctx.restore();
  }
}
/* v8.21：裂隙格上的塔「孤立」—— 不参与任何共鸣（换来伤害 +50%，见 statAt） */
// 无参数、无返回值；副作用：遍历 towers 逐座重写 t.rift 与 t.res，然后 refreshSysCache() 更新四体系等级加成缓存。
// 若塔位于裂隙格：t.rift=true，t.res 直接给中性结果 {dmgMul:1,rateMul:1,rangeMul:1,tags:['裂隙+50%'],combo:0}
// （不调用 resonanceOf，故不吃任何两两/三/四元素共鸣，也不给邻塔提供共鸣/辅助光环）；否则 t.rift=false 并
// 重新调用 resonanceOf(t) 缓存到 t.res。statAt 看到 t.rift 后在单塔乘区加 +50% 伤害。
// 【2026-12-27 注】核对现行 resonanceOf() 可知它只按四邻的 elem 计算，并不检查对方是不是裂隙塔。
// 所以括号里「也不给邻塔提供共鸣/辅助光环」的说法不成立：孤立只作用于裂隙塔自己（自身 t.res 被置为中性、
// 改吃 +50% 伤害）；邻座普通塔结算共鸣时仍会把这座裂隙塔当作普通邻居，照常获得共振/共鸣/增幅场加成。
// 本注只澄清现状、未改代码；若要让裂隙真正双向孤立，需要修改 resonanceOf 并回归测试。
// 建塔/拆塔/升级/词条或裂隙变化后要调它；不负责清 elemCache（那是 twAdd/天气流程的事）。
function recalcResonance(){
  for (var i = 0; i < towers.length; i++){
    var t = towers[i];
    if (onRift(t.c, t.r)){
      t.rift = true;
      t.res = { dmgMul:1, rateMul:1, rangeMul:1, tags:['裂隙+50%'], combo:0 };
    } else {
      t.rift = false;
      t.res = resonanceOf(t);
    }
  }
  refreshSysCache();
}
