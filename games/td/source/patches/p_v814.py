# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.14「简易/详细」文字模式历史补丁：给说明元素打 udesc 类，在 body.brief 下由 CSS 隐藏；
# 新增全局 UI_BRIEF、lastPanel、applyUiBrief/toggleUiBrief/rerenderLastPanel/appendBriefToggle，接入多个面板、设置按钮和存档。
# 目标 p 是启动目录下旧版 game.html；读写都是同一份文件的文本，rep 断言各片段恰好 cnt 次命中后改内存 s，末尾 UTF-8 写回。
# 注意文件内存在 noop/占位及注释更新，都是原历史行为，注释只说明而未改正。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.14「简易 / 详细」文字模式补丁——给所有说明性文字容器加 class="udesc"，在 body.brief 下用 CSS 隐藏；新增全局开关 UI_BRIEF、面板记录 lastPanel 与切换/重渲染函数，并接入图鉴、天赋、商店、技能说明、设置按钮与 td_settings 存档。
# 改了什么（共 31 次 rep() 调用，其中 3 次是 noop/占位、1 次 cnt=0；每次 assert s.count(old) == cnt 后替换内存 s）：
#   ① CSS：在 .stat 规则前插入 body.brief .udesc{display:none !important;}（!important 用来压过带行内 display 样式的说明元素；只隐藏说明，不隐藏按钮与数值）；
#   ② 两次占位/开关：第一次 rep('var UI_BRIEF = true;', 同文, cnt=0) 断言旧版还没有 UI_BRIEF 且不改内容；第二次在 `var skillHelpBrief = true;` 声明前插入整块全局详略实现：
#      UI_BRIEF = true（true=简易只显示要点，false=详细）、lastPanel = null；applyUiBrief()（经 global_doc_body() 给 body 加/去 'brief' 类，try/catch 吞异常）、global_doc_body()（无 document/document.body 时返回 null，供无 DOM 测试环境使用）、
#      toggleUiBrief()（翻转 UI_BRIEF → applyUiBrief → try saveSettings → showTip → rerenderLastPanel）、rerenderLastPanel()（按 lastPanel：'talent'→renderTalents、'shop'→renderShop、'pact'→showPactChoices、'skill'→showSkillHelp(UI_BRIEF)、'book'→bookRender、'buff'→updateBuffHead）、
#      appendBriefToggle(container)（往容器底部追加切换按钮，文案随 UI_BRIEF 为「📖 显示完整说明（切到详细模式）」或「📄 收起说明（切到简易模式）」，点击 stopPropagation + toggleUiBrief()，返回按钮或 null）；
#   ③ 存档：saveSettings 的 td_settings JSON 在 art 字段后增加 brief: UI_BRIEF；loadSettings 在 `if (o && typeof o.art === 'string'){` 前插入 `if (o && typeof o.brief === 'boolean'){ UI_BRIEF = o.brief; applyUiBrief(); }`；
#   ④ 图鉴八处（每处只在原有 div/span 的 style 前加 class="udesc"，不改文字/数据）：bookMobCard 的特性行与克制提示行、bookTowerCard 的特效行 / 升级收益行 / 共鸣组合行、bookResoCard 的 row[2] 效果 span、bookSysCard 的体系说明行与专属成长行；
#   ⑤ 面板说明：一次 noop 占位（天赋按钮 innerHTML 相同文本）；天赋 renderTalents 的 td.desc span 加 udesc；商店 renderShop 的 item.desc span 加 udesc；契约 showPactChoices 的 p.desc 新旧相同（有意保留——代价与收益是核心信息，不隐藏）；开幕提示的 e.tip span 加 udesc；
#   ⑥ 记录 lastPanel（各函数体开头插入赋值）：renderTalents → 'talent'；renderShop → 'shop'；showPactChoices → 'pact'；showSkillHelp(brief) → 'skill'；bookRender → 'book'；
#   ⑦ 各面板底部入口：天赋面板在「✅ 关闭」按钮前 appendBriefToggle(el) 并把关闭按钮 margin-top 由 8px 改为 6px；商店面板 appendBriefToggle(el) 后追加刷新/离开行；技能面板的切换注释改为「全局开关」，切换按钮点击由 showSkillHelp(!brief) 改为 toggleUiBrief()；
#      图鉴在 `if (list) list.innerHTML = h;` 之后，若 #bookList 存在且还没有 #bookBriefBtn，则创建 id=bookBriefBtn 的按钮（「📖 显示完整说明」/「📄 收起说明」，点击 toggleUiBrief()）并由 _bt2.parentNode.insertBefore(bb, _bt2) 插到 #bookList 之前（每次 bookRender 存在性检查，只插一次）；
#   ⑧ 设置面板：在 #setArtBtn 后新增 #setBriefBtn「📄 文字模式：简易」（背景 rgba(30,70,90,.85)）；在 `on('setArtBtn', function(){` 之前绑定 on('setBriefBtn')：调 toggleUiBrief() 并把按钮文案改为「📄 文字模式：简易/详细」；在设置同步处 `var _ab3 = document.getElementById('setArtBtn');` 之前同步 #setBriefBtn 文案。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v814.py（脚本读写相对路径 p='game.html'，不是脚本目录）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_b_book / p_r_codex（图鉴模板与 RESO_LIST）、p_v815? 不，本补丁早于 v8.15；需要 p_v80a / p_v81（renderShop / showPactChoices）、p_v812（skillHelpBrief、showSkillHelp 的 sw 按钮、updateBuffHead）、以及 p_v811 之后的中间补丁（#setArtBtn、saveSettings 含 art 的 JSON 行、loadSettings 的 `if (o && typeof o.art === 'string'){` 行）。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；全部 rep 通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查、文本模式写出）。
# 阅读提示（仅按代码可见行为）：rerenderLastPanel 支持 'buff' → updateBuffHead()，但本文件写入的 lastPanel 赋值只有 'talent'、'shop'、'pact'、'skill'、'book' 五处，未见 lastPanel='buff' 的赋值；切换详略只影响显示偏好（UI_BRIEF 存在 td_settings.brief），不改伤害/金币/卡池。
# 改版注意：body.brief .udesc 依赖 !important 才能压过行内 display:block；新增带说明文字的界面时给它加 class="udesc" 并在打开时设置 lastPanel，才能随全局开关显示/隐藏；技能说明底部按钮与设置里的按钮现在共用 UI_BRIEF，不再只改 v8.12 的局部 skillHelpBrief。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 把全局 s 的旧片段替换为 new，label 为日志说明，cnt 为断言的命中数，无返回值；失败时抛错且未落盘。
    # cnt=0 的“占位”会故意断言该锚点当前不存在，替换不产生实际差异；不能把它误读成插入功能。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① CSS：简易模式下隐藏所有被标记为「说明文字」的元素
# 在既有 .stat 规则前插入 body.brief .udesc{display:none !important;}；必须保留 !important 才能压过卡片的行内样式，
# 隐藏的只是说明元素，不隐藏按钮/数值或结算信息。插在旧选择器唯一行前可避免覆盖原布局规则。
rep("  .stat{display:flex;align-items:center;gap:5px;padding:5px 10px;border-radius:9px;",
"""  /* v8.14 文字详略：所有文本面板共用的「简易模式」——被标记 .udesc 的说明文字在简易模式下隐藏 */
  body.brief .udesc{display:none !important;}
  .stat{display:flex;align-items:center;gap:5px;padding:5px 10px;border-radius:9px;""", 'CSS 简易模式规则')

# ② 全局开关 + 重渲染当前面板
# 插在旧 skillHelpBrief 声明前：UI_BRIEF 默认 true，applyUiBrief 切换 document.body 的 brief 类；全局 body getter 可避免无 DOM 时抛错。
# toggleUiBrief 取反、应用、保存、提示并按 lastPanel 重渲染当前界面；rerenderLastPanel 只分派已有面板 renderer，不重抽卡/不重开新局。
# appendBriefToggle 创建底部切换按钮并绑定全局开关，返回按钮。函数均为待写入旧页面的 JS 字符串，不能直接在此块内插注释。
rep("""var UI_BRIEF = true;""", """var UI_BRIEF = true;""", '占位', 0)
rep("""var skillHelpBrief = true;      /* v8.12：技能说明默认「简短版」，可一键切「完整版」 */""",
"""/* ===== v8.14 全局「文字详略」开关 =====
   毛毛要求：所有文本型界面都要有「简易模式」。
   做法：说明类文字统一打上 class="udesc"，简易模式下用 CSS 隐藏；面板底部与设置里都能一键切换，
   切换后当前面板立即重渲染，状态存进 td_settings。 */
var UI_BRIEF = true;            /* true = 简易（默认）：只显示要点；false = 详细：显示全部说明 */
var lastPanel = null;           /* 最近打开的面板类型，用于切换详略后就地重渲染 */
function applyUiBrief(){
  if (global_doc_body()) { try { global_doc_body().classList[UI_BRIEF ? 'add' : 'remove']('brief'); } catch (e) {} }
}
function global_doc_body(){ return (typeof document !== 'undefined' && document.body) ? document.body : null; }
function toggleUiBrief(){
  UI_BRIEF = !UI_BRIEF;
  applyUiBrief();
  try { saveSettings(); } catch (e) {}
  showTip(UI_BRIEF ? '📄 已切到简易模式（只显示要点）' : '📖 已切到详细模式（显示全部说明）');
  rerenderLastPanel();
}
function rerenderLastPanel(){
  if (lastPanel === 'talent') renderTalents();
  else if (lastPanel === 'shop') renderShop();
  else if (lastPanel === 'pact') showPactChoices();
  else if (lastPanel === 'skill') showSkillHelp(UI_BRIEF);
  else if (lastPanel === 'book') bookRender();
  else if (lastPanel === 'buff') updateBuffHead();
}
/* 每个文本面板底部都可以就地切换（长按无效、只切这一次） */
function appendBriefToggle(container){
  if (!container) return null;
  var b = document.createElement('button');
  b.className = 'btn';
  b.style.cssText = 'padding:9px 14px;font-size:12.5px;width:100%;margin-top:6px;'
    + 'border-color:rgba(140,200,255,.45);background:rgba(24,44,74,.9);color:#9fd0ff;';
  b.innerHTML = UI_BRIEF ? '📖 显示完整说明（切到详细模式）' : '📄 收起说明（切到简易模式）';
  b.addEventListener('click', function(ev){ ev.stopPropagation(); toggleUiBrief(); });
  container.appendChild(b);
  return b;
}
var skillHelpBrief = true;      /* v8.12：技能说明默认「简短版」，可一键切「完整版」 */""", '全局详略开关')

# ③ 存读设置带上详略
# 在已有 td_settings 保存 JSON 增加 brief: UI_BRIEF，读取已有对象时优先检查 boolean，再同步 body 类；与美术/音乐字段共用一个存档键。
rep("  try { localStorage.setItem('td_settings', JSON.stringify({ sfx: SFX_ON, fx: LOW_FX, mus: MUSIC_ON, art: ENEMY_ART })); } catch (e) {}",
    "  try { localStorage.setItem('td_settings', JSON.stringify({ sfx: SFX_ON, fx: LOW_FX, mus: MUSIC_ON, art: ENEMY_ART, brief: UI_BRIEF })); } catch (e) {}", '保存详略设置')
rep("    if (o && typeof o.art === 'string'){",
"""    if (o && typeof o.brief === 'boolean'){ UI_BRIEF = o.brief; applyUiBrief(); }                       /* v8.14 文字详略 */
    if (o && typeof o.art === 'string'){""", '读档恢复详略')

# ④ 给各图鉴卡片的「说明文字」打标记
# 八处只给怪物特性/克制、塔特效/升级收益/共鸣组合、共鸣效果、体系说明/专属成长等说明容器补 class="udesc"，
# 不改其文字和数据来源；要求每行唯一，以免把始终该显示的名称或数值也误隐藏。锚点带原色/字号，适配旧图鉴模板。
rep("    + '<div style=\"font-size:12.5px;color:#7cf5c0;\">特性：' + bookMobTraits(d).join(' · ') + '</div>'",
    "    + '<div class=\"udesc\" style=\"font-size:12.5px;color:#7cf5c0;\">特性：' + bookMobTraits(d).join(' · ') + '</div>'", '图鉴怪物-特性')
rep("    + '<div style=\"font-size:12px;color:#9fc4f0;opacity:.9;\">克制提示：' + bookMobCounter(d).join(' ； ') + '</div>'",
    "    + '<div class=\"udesc\" style=\"font-size:12px;color:#9fc4f0;opacity:.9;\">克制提示：' + bookMobCounter(d).join(' ； ') + '</div>'", '图鉴怪物-克制')
rep("    + '<div style=\"font-size:12.5px;color:#7cf5c0;\">特效：' + d.fx + '</div>'",
    "    + '<div class=\"udesc\" style=\"font-size:12.5px;color:#7cf5c0;\">特效：' + d.fx + '</div>'", '图鉴炮塔-特效')
rep("    + '<div style=\"font-size:12px;color:#9fc4f0;opacity:.9;\">升级收益：每级 +30% 伤害 / +12% 攻速 / +8% 射程</div>'",
    "    + '<div class=\"udesc\" style=\"font-size:12px;color:#9fc4f0;opacity:.9;\">升级收益：每级 +30% 伤害 / +12% 攻速 / +8% 射程</div>'", '图鉴炮塔-升级收益')
rep("    + '<div style=\"font-size:12px;color:#9fc4f0;\">共鸣组合：<b style=\"color:#7cf5c0;\">'",
    "    + '<div class=\"udesc\" style=\"font-size:12px;color:#9fc4f0;\">共鸣组合：<b style=\"color:#7cf5c0;\">'", '图鉴炮塔-共鸣组合')
rep("    + '<span style=\"display:block;font-size:11.5px;color:#9fc4f0;margin-top:1px;\">' + row[2] + '</span>'",
    "    + '<span class=\"udesc\" style=\"display:block;font-size:11.5px;color:#9fc4f0;margin-top:1px;\">' + row[2] + '</span>'", '图鉴共鸣-效果')
rep("    + '<div style=\"font-size:11.5px;color:#9fc4f0;margin-top:3px;\">体系内塔的<b style=\"color:#ffd76a;\">等级总和</b>达标",
    "    + '<div class=\"udesc\" style=\"font-size:11.5px;color:#9fc4f0;margin-top:3px;\">体系内塔的<b style=\"color:#ffd76a;\">等级总和</b>达标", '图鉴体系-说明')
rep("    + (ups.length ? ('<div style=\"font-size:11.5px;color:#ffb27a;margin-top:4px;\">📈 专属成长（每级）：<br>' + ups.join('<br>') + '</div>') : '')",
    "    + (ups.length ? ('<div class=\"udesc\" style=\"font-size:11.5px;color:#ffb27a;margin-top:4px;\">📈 专属成长（每级）：<br>' + ups.join('<br>') + '</div>') : '')", '图鉴体系-专属成长')

# ⑤ 面板内说明文字打标记 + 记录面板类型 + 底部切换按钮
# 天赋/商店描述加 udesc；契约说明刻意保留（代价与收益是核心），开幕提示的建议部分才隐藏；另有 noop 占位不改实际内容。
# 后续给各种 renderer 首行写 lastPanel 标签，给天赋/商店/图鉴加切换入口，并将技能切换改成全局开关；
# 这些标签必须覆盖旧函数名且唯一，否则重渲染可能指错界面。图鉴按钮用 id=bookBriefBtn 防重复插入。
rep("""    btn.innerHTML = '<b>' + td.name + '</b><span style="float:right;color:#ffd76a;">'""",
    """    btn.innerHTML = '<b>' + td.name + '</b><span style="float:right;color:#ffd76a;">'""", '占位2', 1)
rep("""      + '<br><span style="font-size:12px;color:#9fc4f0">' + td.desc + '</span>';""",
    """      + '<br><span class="udesc" style="font-size:12px;color:#9fc4f0">' + td.desc + '</span>';""", '天赋-说明')
rep("""      + '<br><span style="font-size:12px;color:#9fc4f0">' + item.desc + '</span>';""",
    """      + '<br><span class="udesc" style="font-size:12px;color:#9fc4f0">' + item.desc + '</span>';""", '商店-说明')
rep("""    btn.innerHTML = '<b>' + p.name + '</b><br><span style="font-size:12px;color:#9fc4f0">' + p.desc + '</span>';""",
    """    btn.innerHTML = '<b>' + p.name + '</b><br><span style="font-size:12px;color:#9fc4f0">' + p.desc + '</span>';""", '契约说明（保留：代价与收益是核心信息）')
rep("""        + (e.tip ? '<span style="display:block;font-size:11px;color:#7cf5c0;line-height:1.4;">→ ' + e.tip + '</span>' : '')""",
    """        + (e.tip ? '<span class="udesc" style="display:block;font-size:11px;color:#7cf5c0;line-height:1.4;">→ ' + e.tip + '</span>' : '')""", '开幕提示-应对建议')

# ⑥ 记录 lastPanel
rep("function renderTalents(){", "function renderTalents(){\n  lastPanel = 'talent';", '记录天赋面板')
rep("function renderShop(){", "function renderShop(){\n  lastPanel = 'shop';", '记录商店面板')
rep("function showPactChoices(){", "function showPactChoices(){\n  lastPanel = 'pact';", '记录契约面板')
rep("function showSkillHelp(brief){", "function showSkillHelp(brief){\n  lastPanel = 'skill';", '记录技能面板')
rep("""function bookRender(){""", """function bookRender(){
  lastPanel = 'book';""", '记录图鉴面板')

# ⑦ 各面板底部加切换按钮
rep("""  var close = document.createElement('button');
  close.className = 'btn';
  close.style.cssText = 'padding:10px 14px;font-size:13px;width:100%;margin-top:8px;';
  close.innerHTML = '✅ 关闭';""",
"""  appendBriefToggle(el);                    /* v8.14：天赋面板底部也能切详略 */
  var close = document.createElement('button');
  close.className = 'btn';
  close.style.cssText = 'padding:10px 14px;font-size:13px;width:100%;margin-top:6px;';
  close.innerHTML = '✅ 关闭';""", '天赋面板加切换')
rep("""  row.appendChild(rf); row.appendChild(lv);
  el.appendChild(row);""",
"""  appendBriefToggle(el);                    /* v8.14：商店面板底部也能切详略 */
  row.appendChild(rf); row.appendChild(lv);
  el.appendChild(row);""", '商店面板加切换')
rep("""  /* 简短 / 完整 一键切换 */
  var sw = document.createElement('button');""",
"""  /* 简短 / 完整 一键切换（v8.14：改为全局「文字详略」开关，所有面板共用一套） */
  var sw = document.createElement('button');""", '技能面板注释更新')
rep("""  sw.addEventListener('click', function(ev){ ev.stopPropagation(); showSkillHelp(!brief); });""",
"""  sw.addEventListener('click', function(ev){ ev.stopPropagation(); toggleUiBrief(); });""", '技能面板切全局开关')
rep("""  if (list) list.innerHTML = h;""",
"""  if (list) list.innerHTML = h;
  var _bt2 = document.getElementById('bookList');        /* v8.14：图鉴顶部也能切详略（文字最多的界面） */
  if (_bt2 && !document.getElementById('bookBriefBtn')){
    var bb = document.createElement('button');
    bb.className = 'btn'; bb.id = 'bookBriefBtn';
    bb.style.cssText = 'padding:7px 12px;font-size:12px;margin-bottom:6px;border-color:rgba(140,200,255,.45);background:rgba(24,44,74,.9);color:#9fd0ff;';
    bb.innerHTML = UI_BRIEF ? '📖 显示完整说明' : '📄 收起说明';
    bb.addEventListener('click', function(ev){ ev.stopPropagation(); toggleUiBrief(); });
    if (_bt2.parentNode && _bt2.parentNode.insertBefore) _bt2.parentNode.insertBefore(bb, _bt2);
  }""", '图鉴加切换按钮')

# ⑧ 设置面板加全局开关
# 在 setArtBtn 后添加 setBriefBtn，点击切全局文字模式并把文案改成简易/详细；并同步设置面板打开时的按钮文字。
# 只切说明文字的展示偏好，不改游戏难度、塔数值、卡池，也未改按钮的 `?v=` 或缓存版本号。
rep("""  <button class="btn" id="setArtBtn" style="margin-top:6px;padding:13px 30px;font-size:15px;background:rgba(60,40,100,.85)">🎨 敌人美术：发光球</button>""",
"""  <button class="btn" id="setArtBtn" style="margin-top:6px;padding:13px 30px;font-size:15px;background:rgba(60,40,100,.85)">🎨 敌人美术：发光球</button>
  <button class="btn" id="setBriefBtn" style="margin-top:6px;padding:13px 30px;font-size:15px;background:rgba(30,70,90,.85)">📄 文字模式：简易</button>""", '设置加文字模式开关')
rep("""  on('setArtBtn', function(){""",
"""  on('setBriefBtn', function(){               /* v8.14 全局文字详略 */
    toggleUiBrief();
    var _b2 = document.getElementById('setBriefBtn');
    if (_b2) _b2.textContent = '📄 文字模式：' + (UI_BRIEF ? '简易' : '详细');
  });
  on('setArtBtn', function(){""", '文字模式绑定')
rep("""  var _ab3 = document.getElementById('setArtBtn');                                      /* v8.11 同步美术按钮文案 */""",
"""  var _bf = document.getElementById('setBriefBtn');                                    /* v8.14 同步文字模式文案 */
  if (_bf) _bf.textContent = '📄 文字模式：' + (UI_BRIEF ? '简易' : '详细');
  var _ab3 = document.getElementById('setArtBtn');                                      /* v8.11 同步美术按钮文案 */""", '设置面板同步文字模式')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.14 全部面板简易模式补丁完成 ---')
