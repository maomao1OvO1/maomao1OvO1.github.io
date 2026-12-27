# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.2b 历史补丁：加入无尽转生天赋（到 50 波后每 10 波折 1 星核，按 TALENT_DEF 花费星核升级永久天赋）、
# 结束界面显示并记录获得星核，教学/普通关开局应用已拥有天赋，启动读 td_talents；并补结束页天赋按钮和监听。
# p 为启动 cwd 下旧单文件 game.html；UTF-8 整读 s，rep 用 assert 要求 old 恰好 cnt 次，改内存全部成功后才写回。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.2b 补丁——加入无尽「转生 / 传承天赋」系统：无尽撑到 50 波起结束时可获得星核（每 10 波 = 1 星核），星核在「传承天赋」面板里升级 4 项永久天赋（下一局开局生效）；结束界面显示本次获得的星核与「传承天赋」入口按钮；教学关与普通关卡开局都会应用已拥有的天赋；启动时读取天赋存档。
# 改了什么（共 7 次 rep()，每次 assert 旧片段恰好命中 1 次）：
#   ① 在 rollAffix 定义后插入转生天赋实现：TALENT_DEF 四项（gold「💰 启动资金」每级开局金币 +50、max 5、cost 1；hp「🛡 加固基座」每级基地血上限 +2、max 3、cost 2；dmg「🔥 战意传承」每级全塔伤害 +5%、max 5、cost 3；coin「🪙 猎金本能」每级击杀金币 +10%、max 5、cost 2）；
#      talents = { gold:0, hp:0, dmg:0, coin:0 }；loadTalents()（读 localStorage 键 td_talents 的 JSON，各字段 | 0 取整，异常则全归 0）；saveTalents()（写回 td_talents）；starcore()（读 localStorage 键 td_starcore，异常 0）；
#      addStarcore(n)（v = Math.max(0, starcore() + n)，写回并返回新值）；applyTalents()（gold：goldAdd(50 * talents.gold)；hp：MAXHP += 2 * talents.hp; hp = MAXHP；dmg：BUFFS.dmg += 0.05 * talents.dmg；coin：BUFFS.gold += 0.10 * talents.coin）；
#      renderTalents()（在 #buffList 渲染标题「🌟 传承天赋 · 星核 N」与说明「无尽撑到 50 波起可转生：每 10 波 = 1 星核（永久生效，每局开局自动应用）」；对 TALENT_DEF 每项建按钮：满级/星核不足置灰，显示「已满级 LvN」或「LvX/max　升级 N 星核」与 desc；点击时已满级提示、星核不足提示，否则 addStarcore(-cost)、talents[id] = lv + 1、saveTalents()、SFX.upgrade()、重绘并 showTip「名称 → LvN（下一局生效）」；末尾「✅ 关闭」按钮给 #buffOv 加 hidden）；openTalents()（renderTalents() 后显示 #buffOv）；
#   ② gameOver 里 #ovEndless 之前新增：var gained = 0; if (endless && wave >= 50){ gained = Math.floor(wave / 10); addStarcore(gained); }；#ovEndless 文本在评分后追加 `(gained > 0 ? '　🌟 转生 +' + gained + ' 星核（累计 ' + starcore() + '）' : '')`；并取 #talentBtn，存在时 display='inline-block'、textContent='🌟 传承天赋（星核 N）'；
#   ③ 结束页 HTML 在 #ovEndless div 后新增隐藏按钮 `<button class="btn" id="talentBtn" style="display:none;margin-top:6px;font-size:13px;">🌟 传承天赋（星核 0）</button>`；
#   ④ 在 on('againBtn', …) 之后绑定 on('talentBtn', function(){ openTalents(); });
#   ⑤ 教学关开局：在 `MAXHP = 20; hp = MAXHP; goldSet(TUTORIAL.gold); wave = 1; kills = 0; built = 0;` 后追加 applyTalents();；⑥ 普通关卡开局：在 `MAXHP = 20; hp = MAXHP; goldSet(LEVELS[i].gold); wave = 1; kills = 0; built = 0;` 后追加 applyTalents();；
#   ⑦ 启动时在 prog 读档那一行（try { var pj = JSON.parse(localStorage.getItem('td_prog') || '{}'); … } catch (e) {}）之后调用 loadTalents();。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v82b.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_v82a（rollAffix 行）、p_v80a + p_v81（#ovEndless 的评分行）、p_h_tutorial（TUTORIAL 开局行，且中间版本已把 gold= 改为 goldSet()）、p_a4（MAXHP 复位行）、p_v81（结束页按钮与 againBtn 绑定）等前序补丁；以及更早的 goldAdd、SFX.upgrade、showTip 等全局。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；7 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。游戏运行时只读写玩家浏览器 localStorage 的 td_talents 与 td_starcore 两个键。
# 改版注意：天赋只在开局初始化之后调用一次 applyTalents()，所以面板提示「下一局生效」；星核结算只在 endless 且 wave >= 50 时发生，每次结束都会加 floor(wave / 10)（没有单独的转生次数记录）；星核不足/已满级都会在面板里拦下，不会扣成负数（addStarcore 也有 Math.max(0, …) 兜底）。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 用 new 替换全局 s 中的 old，label 定位、cnt 是硬性次数，无返回值；断言失败尚未写回。
    # 永久天赋/星核/开局乘区/结算奖励相互关联，命中的旧锚点必须精确，不能把奖励或成长加错到其它函数。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① 转生天赋系统
# 在 rollAffix 定义后插入一整套待执行 JS：TALENT_DEF 四类、talents 当前等级与 td_talents 读档/存档、td_starcore 读写、
# addStarcore 夹底到 0 并返回新值，starcore 读累计；applyTalents 只在开局加金币/血上限与 HP/BUFFS 乘区，不改敌方曲线。
# renderTalents 动态列按钮并消费星核、升级本地缓存、保存后提示下局生效；openTalents 只显示 buffOv。均只存到目标页面的 localStorage。
rep("function rollAffix(){ return AFFIX_POOL[Math.floor(Math.random() * AFFIX_POOL.length)]; }",
"""function rollAffix(){ return AFFIX_POOL[Math.floor(Math.random() * AFFIX_POOL.length)]; }

/* ===== v8.2 转生 / 巅峰：给「撑不下去」之后一个长期目标 =====
   无尽撑到 50 波起可以转生，按波数拿到「星核」，星核换成永久天赋（每局开局自动生效）。
   注意：天赋是永久成长，只影响「你自己变强」，不改敌人曲线 —— 曲线仍然会赢你，只是把极限往后推。 */
var TALENT_DEF = [
  { id:'gold', name:'💰 启动资金', desc:'每级：开局额外 +50 金币', max:5, cost:1 },
  { id:'hp',   name:'🛡 加固基座', desc:'每级：基地血量上限 +2',   max:3, cost:2 },
  { id:'dmg',  name:'🔥 战意传承', desc:'每级：全塔伤害 +5%',      max:5, cost:3 },
  { id:'coin', name:'🪙 猎金本能', desc:'每级：击杀金币 +10%',     max:5, cost:2 }
];
var talents = { gold:0, hp:0, dmg:0, coin:0 };
function loadTalents(){
  try {
    var j = JSON.parse(localStorage.getItem('td_talents') || '{}') || {};
    talents = { gold:j.gold | 0, hp:j.hp | 0, dmg:j.dmg | 0, coin:j.coin | 0 };
  } catch (e) { talents = { gold:0, hp:0, dmg:0, coin:0 }; }
}
function saveTalents(){ try { localStorage.setItem('td_talents', JSON.stringify(talents)); } catch (e) {} }
function starcore(){ try { return parseInt(localStorage.getItem('td_starcore') || '0', 10) || 0; } catch (e) { return 0; } }
function addStarcore(n){
  var v = Math.max(0, starcore() + n);
  try { localStorage.setItem('td_starcore', String(v)); } catch (e) {}
  return v;
}
/* 开局应用永久天赋（在关卡初始化之后调用） */
function applyTalents(){
  if (talents.gold) goldAdd(50 * talents.gold);
  if (talents.hp){ MAXHP += 2 * talents.hp; hp = MAXHP; }
  if (talents.dmg) BUFFS.dmg += 0.05 * talents.dmg;
  if (talents.coin) BUFFS.gold += 0.10 * talents.coin;
}
function renderTalents(){
  var el = document.getElementById('buffList');
  var h = '<div style="font-size:13.5px;font-weight:700;color:#ffd76a;text-align:center;margin-bottom:4px;">🌟 传承天赋 · 星核 ' + starcore() + '</div>'
    + '<div style="font-size:11px;color:#8fb4dc;text-align:center;margin-bottom:7px;">无尽撑到 50 波起可转生：每 10 波 = 1 星核（永久生效，每局开局自动应用）</div>';
  el.innerHTML = h;
  TALENT_DEF.forEach(function(td){
    var lv = talents[td.id] | 0, maxed = lv >= td.max;
    var btn = document.createElement('button');
    btn.className = 'btn';
    btn.style.cssText = 'padding:11px 14px;font-size:14px;width:100%;line-height:1.45;text-align:left;'
      + ((maxed || starcore() < td.cost) ? 'opacity:.45;' : '');
    btn.innerHTML = '<b>' + td.name + '</b><span style="float:right;color:#ffd76a;">'
      + (maxed ? '已满级 Lv' + lv : ('Lv' + lv + '/' + td.max + '　升级 ' + td.cost + ' 星核')) + '</span>'
      + '<br><span style="font-size:12px;color:#9fc4f0">' + td.desc + '</span>';
    btn.addEventListener('click', function(ev){
      ev.stopPropagation();
      if (lv >= td.max){ showTip('已满级'); return; }
      if (starcore() < td.cost){ showTip('星核不足（打无尽转生可获得）'); return; }
      addStarcore(-td.cost); talents[td.id] = lv + 1; saveTalents();
      SFX.upgrade(); renderTalents();
      showTip(td.name + ' → Lv' + (lv + 1) + '（下一局生效）');
    });
    el.appendChild(btn);
  });
  var close = document.createElement('button');
  close.className = 'btn';
  close.style.cssText = 'padding:10px 14px;font-size:13px;width:100%;margin-top:8px;';
  close.innerHTML = '✅ 关闭';
  close.addEventListener('click', function(ev){
    ev.stopPropagation();
    document.getElementById('buffOv').classList.add('hidden');
  });
  el.appendChild(close);
}
function openTalents(){
  renderTalents();
  document.getElementById('buffOv').classList.remove('hidden');
}""", '转生天赋系统')

# ② 结束界面：转生结算 + 天赋入口
# 仅 endless 且 wave>=50 时 gained=floor(wave/10)，调用一次 addStarcore；结算文案追加星核，并显示/同步 talentBtn。
# 这里没有清空已有星核，也没有写独立转生次数；改错条件会令普通关/低波也发永久奖励。
rep("""  var ebEl = document.getElementById('ovEndless');
  if (ebEl){
    ebEl.style.display = endless ? 'block' : 'none';
    ebEl.textContent = '♾ 无尽最高波次 ' + eb
      + (endless ? ('　🏆 本局评分 ' + score + ' · 评分王 ' + bestScore) : '');
  }""",
"""  /* ===== v8.2 转生：无尽撑到 50 波起，每 10 波换 1 星核 ===== */
  var gained = 0;
  if (endless && wave >= 50){ gained = Math.floor(wave / 10); addStarcore(gained); }
  var ebEl = document.getElementById('ovEndless');
  if (ebEl){
    ebEl.style.display = endless ? 'block' : 'none';
    ebEl.textContent = '♾ 无尽最高波次 ' + eb
      + (endless ? ('　🏆 本局评分 ' + score + ' · 评分王 ' + bestScore) : '')
      + (gained > 0 ? ('　🌟 转生 +' + gained + ' 星核（累计 ' + starcore() + '）') : '');
  }
  var tbEl = document.getElementById('talentBtn');
  if (tbEl){
    tbEl.style.display = 'inline-block';
    tbEl.textContent = '🌟 传承天赋（星核 ' + starcore() + '）';
  }""", '结束界面转生结算')

# ③ 结束界面加按钮
# 在原 ovEndless 后插隐藏 talentBtn；再在 againBtn 监听后绑 openTalents，为新面板提供入口。缺一按钮或绑定会看不见/点不开。
rep("""  <div class="sub" id="ovEndless" style="display:none;font-size:13px;color:#ffd76a;">♾ 无尽最高波次 0</div>""",
"""  <div class="sub" id="ovEndless" style="display:none;font-size:13px;color:#ffd76a;">♾ 无尽最高波次 0</div>
  <button class="btn" id="talentBtn" style="display:none;margin-top:6px;font-size:13px;">🌟 传承天赋（星核 0）</button>""", '结束界面按钮')

rep("  on('againBtn', function(){ showLevels(); });",
    "  on('againBtn', function(){ showLevels(); });\n  on('talentBtn', function(){ openTalents(); });   /* v8.2 转生天赋面板 */", '天赋按钮绑定')

# ④ 开局应用天赋（教学关 + 普通关卡）
# 两条路径各自在初始化金币/血量/BUFFS 后紧接 applyTalents；cnt 保持默认 1，要求两段旧初始化各出现一次。
# 只影响开局基础值，不再次 save 天赋；若漏一条路径则教学或普通关有一边不享受永久成长。
rep("  MAXHP = 20; hp = MAXHP; goldSet(TUTORIAL.gold); wave = 1; kills = 0; built = 0;",
    "  MAXHP = 20; hp = MAXHP; goldSet(TUTORIAL.gold); wave = 1; kills = 0; built = 0;\n  applyTalents();                                     /* v8.2 永久天赋开局生效 */", '教学关应用天赋')
rep("  MAXHP = 20; hp = MAXHP; goldSet(LEVELS[i].gold); wave = 1; kills = 0; built = 0;",
    "  MAXHP = 20; hp = MAXHP; goldSet(LEVELS[i].gold); wave = 1; kills = 0; built = 0;\n  applyTalents();                                     /* v8.2 永久天赋开局生效 */", '关卡应用天赋')

# ⑤ 启动时读取天赋存档
# 在 prog 读档后调用 loadTalents，让首次渲染/开局前已有等级；只读 td_talents，不在这里改星核。
rep("try { var pj = JSON.parse(localStorage.getItem('td_prog') || '{}'); if (pj && pj.unlocked) prog = pj; } catch (e) {}",
    "try { var pj = JSON.parse(localStorage.getItem('td_prog') || '{}'); if (pj && pj.unlocked) prog = pj; } catch (e) {}\nloadTalents();   /* v8.2 读取永久天赋 */", '启动读取天赋')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.2b 转生天赋补丁完成 ---')
