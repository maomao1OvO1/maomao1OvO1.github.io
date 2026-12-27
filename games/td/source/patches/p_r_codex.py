#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v7.7 图鉴扩充：怪物/炮塔/共鸣/强化卡/体系/资料 六页
# 目标为第一个参数或写死的旧安卓单文件路径；需要已打过 B 路图鉴及升级/卡牌补丁的旧 HTML，非当前构建工具。
# 先整读 s，通过 sub 硬校验及位置索引改内存文本，全部变更完成后末尾 UTF-8 写回；异常或唯一校验失败不落盘。
# 这里改的是运行后的阅读/展示数据与 DOM，不是游戏数值；读档统计只读，不写 localStorage。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v7.7 图鉴扩充——在 p_b_book 的两页图鉴（怪物 / 炮塔）基础上增加到六页：共鸣、强化卡、体系、资料；并把页签高亮与分发逻辑通用化。
# 改了什么（硬 sub() / 一次 s.replace(..., 1) / s.index + 花括号计数整段替换 / noop 占位）：
#   ① 页签按钮：整块把 2 个按钮替换为 6 个（#bookTabMob 👾 怪物、#bookTabTower 🗼 炮塔、#bookTabReso 🔗 共鸣、#bookTabBuff 🎴 强化卡、#bookTabSys 🏷 体系、#bookTabInfo 📜 资料），样式改为 flex:1; min-width:30%（两行三列）；
#      随后 s.replace(..., 1) 给页签容器加 flex-wrap:wrap 与 gap:6px，只有 s2 != s 才记 hits「页签容器换行」（没有唯一性断言）；
#   ② 在 function bookRenderTabs(){ 之前插入展示层：
#      · RESO_LIST：15 条 [图标组合, 名称, 说明] 静态展示表（热震、等离子、超导、燃爆、电磁炮、熔铁、碎冰、腐蚀、燃烧弹、毒气弹、冰爆、电磁狙击、破甲弹、共振、增幅场），只供阅读，不是结算数据源；
#      · bookResoCard(row, idx)：把一行 RESO_LIST 拼成卡片 HTML；bookBuffCard(c)：从 RARITY[c.rar] || RARITY.common 取档位色与名称徽章，kind = c.elKey ? '局部强化' : '通用'，显示卡名与 desc；
#      · bookSysCard(sys)：遍历 ELEMS 找 ELEMS[k].sys === sys 的成员图标/名字，列出 SYS_TIER[sys] 各档（总 Lv → +百分比），按 sys 显示加成对象文案 what（solo 伤害 / group 范围（溅射半径/链弹） / ctrl 控制（减速时长与强度） / 其它光环效果），并列出该体系各塔的 upName 专属成长；
#      · bookInfoCard()：拼四块——关卡列表（读 LEVELS 的 name/waves/gold）、主动技能（全屏冻结冷却 26 秒的说明文案）、核心机制说明（索敌 / 狙击塔例外 / 出生护盾 3 秒内仅 15% / 动态造价 4% 随波次升到 10% / 单波封顶 120 / 悔棋 5 秒）、我的战绩（try/catch 读 localStorage td_best、td_endless_best 与 prog.stars / prog.unlocked，只读不写，空值显示 '—'）。
#   ③ 页签高亮通用化：先有 `old_tabs_end = ... if False else None` 的死代码（条件恒假，不执行右侧 s.index）；真正的做法是用 s.index("function bookRenderTabs(){") 定位旧函数起点，从其后的第一个 '{' 起按花括号深度 ±1 找到配对的 '}'，把整段替换为新 bookRenderTabs()：
#      新函数遍历 ids = { mob:'bookTabMob', tower:'bookTabTower', reso:'bookTabReso', buff:'bookTabBuff', sys:'bookTabSys', info:'bookTabInfo' }，给对应按钮设置选中（边框 #ffd76a / 字色 #ffd76a / 背景 rgba(80,60,20,.9)）或未选中样式；这里没有次数断言，且花括号计数不跳过字符串/注释里的花括号，属于历史文本编辑手法。
#   ④ bookRender 分发器整段替换：bookTab === 'reso' → 逐条 RESO_LIST 调 bookResoCard；'buff' → BUFF_POOL.slice().sort 按 order = { epic:0, rare:1, common:2 }（未知档位当 9）排前面，并加一行「越到后期越容易抽到高级卡（稀有 +1.6/波、史诗 +3.2/波 权重）」说明，再逐张 bookBuffCard；'sys' → 按 ['solo','group','ctrl','support'] 逐项 bookSysCard；'info' → bookInfoCard()；其余（mob / tower）沿用旧列表渲染；
#      #bookSub 文案按当前页签分别显示统计或说明，最后调用 bookRenderTabs()；
#   ⑤ noop 占位：sub 相同文本「克制提示：」行并立即 hits.pop()，实际没有给炮塔页新增「专属成长」行（与本文件 ⑤ 注释一致，原有行为保留）；
#   ⑥ 事件绑定：在 on('bookTabTower', ...) 之后追加 4 个新页签的 on(...)：bookTabReso → bookTab='reso'、bookTabBuff → 'buff'、bookTabSys → 'sys'、bookTabInfo → 'info'，各自 bookRender(); SFX.bookTab();。
# 怎么使用（历史留档）：python3 p_r_codex.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys；目标需已包含 p_b_book（图鉴两页与 bookRenderTabs/bookRender/on('bookTab...') 旧文本）、p_n_upgrade（SYS_NAME / SYS_TIER / upName / ELEMS[k].sys）、p_o_cards（RARITY / BUFF_POOL / rar / elKey）、p_g_audio（SFX.bookTab）等前序补丁。
# 风险与副作用：硬 sub 命中≠1 则打印并 exit(1)（此前只改内存未写回）；s.index 找不到文本会抛 ValueError（也未写回）；页签容器换行失败的边界是「仍继续执行、布局可能仍挤在一行」；全部结束后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。
#   阅读提示（仅按代码可见行为）：RESO_LIST / bookInfoCard 文案是展示层手写内容，与战斗结算可能不同步——例如共振一行写「伤害 +35%、射程 +15%」，而 p_b_book 的旧派生文案与 p_a3 默认共振是不同数值；出生护盾「3 秒内仅 15%」对应 p_f_mobs2 那一版的 3.0/0.15；改平衡后记得同步这些展示表与 p_b_book 的图鉴文案。
# 改版注意：以后再加图鉴页签，需要同时改 ① 按钮、③ bookRenderTabs 的 ids 表、④ bookRender 的分支与 #bookSub 文案、⑥ on() 绑定四处（v8.25 的 p_v825 就是为漏绑的天气/成就页签补 click）；bookRenderTabs 的整段替换依赖旧函数内没有多余花括号，改代码时优先用编辑器而不是这种字符扫描。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
hits = []
def sub(old, new, tag):
    # 在全局 s 中替换恰好一次出现的 old 为 new，并记录 tag；无返回值。
    # 不唯一即打印并 exit(1)，防止旧两页签只改一半、函数重名或事件漏挂；先前的内存改动还没有写回。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); hits.append(tag)

# ① tab 按钮：2 个 → 6 个（两行三列）
# 整块把原两个页签换成六个，保留旧 #bookTabMob/#bookTabTower id；另用一次 replace(...,1) 给容器加 flex-wrap，
# 此步只比较 s2!=s 就记录，不检查原始数量。若容器未命中则仍往后执行，布局可能仍一行；这是原补丁的容错边界。
sub("""    <button class="btn" id="bookTabMob" style="flex:1;padding:10px 0;font-size:14px;letter-spacing:1px;">👾 怪物</button>
    <button class="btn" id="bookTabTower" style="flex:1;padding:10px 0;font-size:14px;letter-spacing:1px;background:rgba(40,60,100,.85)">🗼 炮塔</button>""",
"""    <button class="btn" id="bookTabMob" style="flex:1;min-width:30%;padding:9px 0;font-size:13px;letter-spacing:0;">👾 怪物</button>
    <button class="btn" id="bookTabTower" style="flex:1;min-width:30%;padding:9px 0;font-size:13px;letter-spacing:0;background:rgba(40,60,100,.85)">🗼 炮塔</button>
    <button class="btn" id="bookTabReso" style="flex:1;min-width:30%;padding:9px 0;font-size:13px;letter-spacing:0;background:rgba(40,60,100,.85)">🔗 共鸣</button>
    <button class="btn" id="bookTabBuff" style="flex:1;min-width:30%;padding:9px 0;font-size:13px;letter-spacing:0;background:rgba(40,60,100,.85)">🎴 强化卡</button>
    <button class="btn" id="bookTabSys" style="flex:1;min-width:30%;padding:9px 0;font-size:13px;letter-spacing:0;background:rgba(40,60,100,.85)">🏷 体系</button>
    <button class="btn" id="bookTabInfo" style="flex:1;min-width:30%;padding:9px 0;font-size:13px;letter-spacing:0;background:rgba(40,60,100,.85)">📜 资料</button>""", '六个页签')
# 让页签容器允许换行
s2 = s.replace('<div style="display:flex;gap:8px;width:100%;max-width:520px;margin:2px 0 2px;">',
               '<div style="display:flex;flex-wrap:wrap;gap:6px;width:100%;max-width:520px;margin:2px 0 2px;">', 1)
if s2 != s: s = s2; hits.append('页签容器换行')

# ② 新页渲染函数 + 通用页签高亮 + 分发
# 在旧 bookRenderTabs 之前插入 RESO_LIST 静态说明表、bookResoCard、bookBuffCard、bookSysCard、bookInfoCard。
# RESO_LIST 是供展示的固定条目，不直接驱动伤害；卡牌页从 BUFF_POOL/RARITY 读并排序，体系页读 ELEMS/SYS_TIER，
# 资料页拼 LEVELS、说明和本地战绩快照（只读）。新增说明必须与真实机制一致，不应把展示表当作结算数据源。
sub("""function bookRenderTabs(){""",
"""/* ===== v7.7 图鉴扩充：共鸣 / 强化卡 / 体系 / 资料 四页 ===== */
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
  ['攻击塔 + 📡', '增幅场', '相邻辅助塔提供：伤害 +20%、射程 +10%']
];
function bookResoCard(row, idx){
  return '<div style="display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:11px;'
    + 'background:rgba(22,32,56,.75);border:1px solid rgba(120,180,255,.22);">'
    + '<span style="font-size:17px;flex:0 0 auto;">' + row[0] + '</span>'
    + '<span style="flex:1;text-align:left;min-width:0;">'
    + '<span style="font-size:13.5px;font-weight:700;color:#8ff0ff;">' + row[1] + '</span>'
    + '<span style="display:block;font-size:11.5px;color:#9fc4f0;margin-top:1px;">' + row[2] + '</span>'
    + '</span></div>';
}
function bookBuffCard(c){
  var rar = RARITY[c.rar] || RARITY.common;
  var kind = c.elKey ? '局部强化' : '通用';
  return '<div style="display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:11px;'
    + 'background:rgba(22,32,56,.75);border:1px solid ' + rar.color + '55;">'
    + '<span style="flex:0 0 auto;font-size:10px;color:' + rar.color + ';border:1px solid ' + rar.color
    + ';border-radius:8px;padding:1px 6px;">' + rar.name + '</span>'
    + '<span style="flex:1;text-align:left;min-width:0;">'
    + '<span style="font-size:13.5px;font-weight:700;color:#eaf3ff;">' + c.name
    + '<span style="font-size:10.5px;font-weight:400;color:#7d8ba3;"> · ' + kind + '</span></span>'
    + '<span style="display:block;font-size:11.5px;color:#7cf5c0;margin-top:1px;">' + c.desc + '</span>'
    + '</span></div>';
}
function bookSysCard(sys){
  var tirs = SYS_TIER[sys] || [], mem = [], i, k;
  for (k in ELEMS){ if (ELEMS[k].sys === sys) mem.push(ELEMS[k].icon + ELEMS[k].name); }
  var lines = tirs.map(function(t){ return '总 Lv ' + t.lv + ' → +' + Math.round(t.bonus * 100) + '%'; }).join(' · ');
  var what = (sys === 'solo') ? '伤害' : (sys === 'group') ? '范围（溅射半径/链弹）' : (sys === 'ctrl') ? '控制（减速时长与强度）' : '光环效果';
  // 各塔专属成长
  var ups = [];
  for (k in ELEMS){ if (ELEMS[k].sys === sys && ELEMS[k].upName) ups.push(ELEMS[k].icon + ELEMS[k].name + '：' + ELEMS[k].upName); }
  return '<div style="padding:9px 11px;border-radius:12px;background:rgba(22,32,56,.8);border:1px solid rgba(120,180,255,.28);text-align:left;">'
    + '<div style="font-size:14px;font-weight:700;color:#bb9cff;">' + SYS_NAME[sys] + ' <span style="font-size:11px;color:#9fc4f0;">' + mem.join('、') + '</span></div>'
    + '<div style="font-size:11.5px;color:#9fc4f0;margin-top:3px;">体系内塔的<b style="color:#ffd76a;">等级总和</b>达标 → 全体同体系塔的 <b style="color:#7cf5c0;">' + what + '</b> 提升</div>'
    + '<div style="font-size:12px;color:#ffd76a;margin-top:2px;">' + lines + '</div>'
    + (ups.length ? ('<div style="font-size:11.5px;color:#ffb27a;margin-top:4px;">📈 专属成长（每级）：<br>' + ups.join('<br>') + '</div>') : '')
    + '</div>';
}
function bookInfoCard(){
  var out = [], i, k;
  out.push('<div style="padding:10px 12px;border-radius:12px;background:rgba(22,32,56,.8);border:1px solid rgba(120,180,255,.28);text-align:left;">'
    + '<div style="font-size:14px;font-weight:700;color:#bb9cff;">🗺 关卡列表</div>');
  for (i = 0; i < LEVELS.length; i++){
    var L = LEVELS[i];
    out.push('<div style="font-size:12px;color:#9fc4f0;margin-top:3px;">' + L.name
      + ' · <b style="color:#ffd76a;">' + L.waves + '</b> 波 · 初始金币 <b style="color:#ffd76a;">' + L.gold + '</b></div>');
  }
  out.push('</div>');
  out.push('<div style="padding:10px 12px;border-radius:12px;background:rgba(22,32,56,.8);border:1px solid rgba(120,180,255,.28);text-align:left;margin-top:8px;">'
    + '<div style="font-size:14px;font-weight:700;color:#bb9cff;">❄️ 主动技能</div>'
    + '<div style="font-size:12px;color:#9fc4f0;margin-top:3px;">全屏冻结：所有敌人短暂冻结，冷却 <b style="color:#ffd76a;">26 秒</b>。BOSS 波与漏怪救场用。</div></div>');
  out.push('<div style="padding:10px 12px;border-radius:12px;background:rgba(22,32,56,.8);border:1px solid rgba(120,180,255,.28);text-align:left;margin-top:8px;">'
    + '<div style="font-size:14px;font-weight:700;color:#bb9cff;">⚙️ 核心机制</div>'
    + '<div style="font-size:12px;color:#9fc4f0;line-height:1.7;margin-top:3px;">'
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
  out.push('<div style="padding:10px 12px;border-radius:12px;background:rgba(22,32,56,.8);border:1px solid rgba(120,180,255,.28);text-align:left;margin-top:8px;">'
    + '<div style="font-size:14px;font-weight:700;color:#bb9cff;">🏆 我的战绩</div>'
    + '<div style="font-size:12px;color:#9fc4f0;line-height:1.8;margin-top:3px;">'
    + '最高波次 <b style="color:#ffd76a;">' + (best || '—') + '</b> · 无尽最高 <b style="color:#ffd76a;">' + (eBest || '—') + '</b> 波<br>'
    + '已解锁 <b style="color:#ffd76a;">' + ((prog && prog.unlocked) || 1) + '/' + LEVELS.length + '</b> 关 · 星数 <b style="color:#ffd76a;">' + stars + '/' + (LEVELS.length * 3) + '</b>'
    + '</div></div>');
  return out.join('');
}
function bookRenderTabs(){""", '四个新页函数')

# ③ 页签高亮通用化
# 从 s 中定位旧 bookRenderTabs 的起点和首个 {，用花括号深度找到函数尾并整段换成新版本；不是正则，没有唯一次数断言。
# 新版本遍历 mob/tower/reso/buff/sys/info 对应按钮 id 统一改边框/字色/背景；若括号匹配异常可能替换错范围，
# 因此属于历史留档的文本编辑手法：对注释/字符串里花括号没有语言级跳过，不能改完就视作安全。
old_tabs_start = s.index("function bookRenderTabs(){")
old_tabs_end = s.index("}", s.index("var c = document.getElementById('setClearBtn')")) if False else None
# 直接整段替换 bookRenderTabs（括号计数）
i = s.index("function bookRenderTabs(){")
j = s.index('{', i); depth = 0; k2 = j
while k2 < len(s):
    if s[k2] == '{': depth += 1
    elif s[k2] == '}':
        depth -= 1
        if depth == 0: break
    k2 += 1
new_tabs = """function bookRenderTabs(){
  var ids = { mob:'bookTabMob', tower:'bookTabTower', reso:'bookTabReso', buff:'bookTabBuff', sys:'bookTabSys', info:'bookTabInfo' };
  for (var key in ids){
    var el = document.getElementById(ids[key]);
    if (!el) continue;
    var on = (bookTab === key);
    el.style.borderColor = on ? '#ffd76a' : 'rgba(120,160,220,.3)';
    el.style.color = on ? '#ffd76a' : '#eaf3ff';
    el.style.background = on ? 'rgba(80,60,20,.9)' : 'rgba(40,60,100,.85)';
  }
}"""
s = s[:i] + new_tabs + s[k2+1:]
hits.append('页签通用高亮')

# ④ 分发器支持新页
# 用新的 bookRender 同时支持六个分支：共鸣行、强化卡按稀有度排序、体系卡、资料页，其余沿用怪/塔的旧列表渲染；
# 下方 bookSub 计数/提示按当前页切换。整段旧渲染被唯一匹配才替换，不能只换页签不换分发。
sub("""function bookRender(){
  var list = document.getElementById('bookList');
  var keys = (bookTab === 'mob') ? bookMobKeys() : bookTowerKeys();
  var h = '', i;
  for (i = 0; i < keys.length; i++){
    h += (bookTab === 'mob') ? bookMobCard(keys[i]) : bookTowerCard(keys[i]);
  }
  if (list) list.innerHTML = h;
  var sub = document.getElementById('bookSub');
  if (sub){
    sub.textContent = (bookTab === 'mob')
      ? ('共 ' + keys.length + ' 种敌人 · 特性决定该用什么塔打')
      : ('共 ' + keys.length + ' 种塔 · 相邻不同元素触发共鸣');
  }
  bookRenderTabs();
}""",
"""function bookRender(){
  var list = document.getElementById('bookList');
  var h = '', i, keys;
  if (bookTab === 'reso'){
    for (i = 0; i < RESO_LIST.length; i++) h += bookResoCard(RESO_LIST[i], i);
  } else if (bookTab === 'buff'){
    var order = { epic:0, rare:1, common:2 };
    var cards = BUFF_POOL.slice().sort(function(a, b){ return (order[a.rar] || 9) - (order[b.rar] || 9); });
    h += '<div style="font-size:11.5px;color:#8fb4dc;text-align:left;margin-bottom:4px;">越到后期越容易抽到高级卡（稀有 +1.6/波、史诗 +3.2/波 权重）</div>';
    for (i = 0; i < cards.length; i++) h += bookBuffCard(cards[i]);
  } else if (bookTab === 'sys'){
    var sysKeys = ['solo', 'group', 'ctrl', 'support'];
    for (i = 0; i < sysKeys.length; i++) h += bookSysCard(sysKeys[i]);
  } else if (bookTab === 'info'){
    h = bookInfoCard();
  } else {
    keys = (bookTab === 'mob') ? bookMobKeys() : bookTowerKeys();
    for (i = 0; i < keys.length; i++) h += (bookTab === 'mob') ? bookMobCard(keys[i]) : bookTowerCard(keys[i]);
  }
  if (list) list.innerHTML = h;
  var sub = document.getElementById('bookSub');
  if (sub){
    sub.textContent = (bookTab === 'mob') ? ('共 ' + bookMobKeys().length + ' 种敌人 · 特性决定该用什么塔打')
      : (bookTab === 'tower') ? ('共 ' + bookTowerKeys().length + ' 种塔 · 相邻不同元素触发共鸣')
      : (bookTab === 'reso') ? ('共 ' + RESO_LIST.length + ' 种共鸣组合 · 相邻摆放即触发')
      : (bookTab === 'buff') ? ('共 ' + BUFF_POOL.length + ' 张强化卡 · 每波三选一')
      : (bookTab === 'sys') ? ('四大体系 · 体系内等级总和达标即全队加成')
      : '关卡 / 技能 / 核心机制 / 你的战绩';
  }
  bookRenderTabs();
}""", '分发器')

# ⑤ 炮塔页补一行「专属成长」
# 这里和 p_o_cards 一样是“相同文本替换的 noop 占位 + hits.pop()”，没有实际新增炮塔专属成长行；保留原文与历史行为。
sub("""    + '<div style="font-size:12px;color:#9fc4f0;opacity:.9;">克制提示：'""",
    """    + '<div style="font-size:12px;color:#9fc4f0;opacity:.9;">克制提示：'""", 'noop')  # 占位
hits.pop()

# ⑥ 事件绑定 4 个新页签
sub("""  on('bookTabTower', function(){ bookTab = 'tower'; bookRender(); SFX.bookTab(); });""",
"""  on('bookTabTower', function(){ bookTab = 'tower'; bookRender(); SFX.bookTab(); });
  on('bookTabReso', function(){ bookTab = 'reso'; bookRender(); SFX.bookTab(); });
  on('bookTabBuff', function(){ bookTab = 'buff'; bookRender(); SFX.bookTab(); });
  on('bookTabSys', function(){ bookTab = 'sys'; bookRender(); SFX.bookTab(); });
  on('bookTabInfo', function(){ bookTab = 'info'; bookRender(); SFX.bookTab(); });""", '新页签事件')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_r_codex 完成，共 %d 项：' % len(hits))
for h in hits: print('   -', h)
