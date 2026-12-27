# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.12 历史修复补丁：修“跳过换金币”被商店/说明等复用弹层反复刷钱、禁卡切换反复重抽，
# 给技能说明增加简短/完整切换；以状态位和统一的顶部文案刷新把选卡与其他复用 buffOv 的面板隔开。
# p 指向启动工作目录下的旧 game.html，非当前目录结构；UTF-8 读 s，rep 每次 assert 整段计数后只改内存，末尾写回。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.12 修复与体验补丁——BUG1 修「跳过换金币」在商店/技能说明/天赋等复用 buffOv 弹层里也能点、导致无限刷金币；BUG2 修「禁卡」开关反复调用 showBuffChoices() 重抽三张卡（等于无限刷新）；需求 3 给技能说明加「简短 / 完整」一键切换。
# 改了什么（共 10 次 rep()，每次 assert 旧片段恰好命中 1 次）：
#   BUG1（状态位 buffChoiceOpen + 统一显隐函数）：① skipBuffBtn 回调在检查 #buffOv 可见之后再要求 if (!buffChoiceOpen){ showTip('只有每波结束选强化卡时才能跳过换金币'); return; }，通过后先 buffChoiceOpen = false 再走教学标记与 goldAdd(150) 等原有逻辑；
#   ② 在 rerollLeft/banLeft/bannedIds/curPicks/banMode 声明后新增 var buffChoiceOpen = false 与 setSkipBtnVisible(on, key){ 设置 #skipBuffBtn 的 display 为 '' 或 'none'；buffChoiceOpen = !!on; }（key 形参未使用）；
#   ③ showBuffChoices 开头把直接显示 #skipBuffBtn 的两行改成 setSkipBtnVisible(true)（只有强化卡三选一才允许跳过）；④ showPactChoices 隐藏按钮改为 setSkipBtnVisible(false)；⑤ openShop 开头设 setSkipBtnVisible(false)；⑥ openTalents 开头设 setSkipBtnVisible(false)；
#   BUG2（禁卡不重抽）：⑦ banBtn 点击回调里 banMode = !banMode 之后不再调用 showBuffChoices()，改为 updateBuffHead()，取消时提示文案为「已取消禁卡」；
#   ⑧ 把 showBuffChoices 里原来「v8.7 顶部文案」那段（读 #buffTitle/#buffSub、archetypeNow()、写标题与倾向/次数提示）替换为一行 updateBuffHead();；⑨ 在 function showBuffChoices(excludeIds){ 之前定义 updateBuffHead()：做与 ⑧ 被移走内容相同的事（标题在 banMode 时显示「🚫 选一张禁掉（本局不再出现）」否则「选择强化」；副标题显示当前倾向名与 hint、剩余换一批 rerollLeft 次与禁卡 banLeft 次），并设置 #banBtn.style.outline 为 '2px solid #ffd76a' 或 'none'；
#   需求 3（技能说明）：⑩ 整块替换 showSkillHelp：新增 var skillHelpBrief = true（默认简短版）；showSkillHelp(brief) 先 setSkipBtnVisible(false)，brief === undefined 时取 skillHelpBrief，然后写回 skillHelpBrief = brief；
#      简短版（brief 为真）每个技能只显示图标名、冷却 N 秒、skHowTo(key) 用法与解锁状态（字号/内边距更小）；完整版显示图标名、冷却、sk.desc 描述、用法与解锁状态；末尾追加 id 为 skillHelpSw 的切换按钮（简短时写「📖 切换到「完整说明」（带效果与数值）」，完整时写「📄 切换到「简短说明」（只留用法）」），点击调用 showSkillHelp(!brief) 重绘；只改显示偏好，不改 SKILLS 的解锁、冷却或技能效果。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v812.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_v80a/p_v81（showPactChoices、openShop、showBuffChoices 的 _sb2 行）、p_h_tutorial（skipBuffBtn 中的教学标记行）、以及更早版本已有的 openTalents、archetypeNow()、rerollLeft/banLeft/banBtn/rerollBtn、SKILLS、skHowTo、skillUnlocked、skillUnlockLv、goldAdd 等。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；10 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。「跳过」修改后必须同时有 setSkipBtnVisible(true) 才能生效（默认 false）。
# 改版注意：以后任何复用 #buffOv / #buffList 的新面板（如后续的天气、天赋、共鸣说明等）都应在打开时调用 setSkipBtnVisible(false)，否则会重现刷金币漏洞；禁卡、换一批等只改界面状态的按钮应调用 updateBuffHead() 而不是 showBuffChoices()（后者会重抽三张卡）；简短/完整的偏好只存在内存变量 skillHelpBrief，不写入 td_settings。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 将全局 s 的唯一（cnt=1）旧片段替换为 new，label 记录标签，无返回值；断言失败不写回。
    # 跳过状态、各面板调用点与抽卡循环由同一组状态机关联，漏一处可能再次刷金币或重置当前三张卡。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ===== BUG 1：无限刷金币 =====
# 「跳过 · 直接拿 150 金币」原来是「buffOv 可见就能点」→ 技能说明/天赋/商店面板复用了同一个弹层，
# 于是在这些面板里点跳过也能拿钱（随时刷）→ 改成必须处于「波次结束选卡」状态才生效，并且这些面板干脆隐藏它。
rep("""  on('skipBuffBtn', function(){
    if (document.getElementById('buffOv').classList.contains('hidden')) return;
    if (tutorial) tutMark('buff');      /* TUTORIAL_PATCH_V1：教学第 4 步 —— 跳过也算完成 */
    goldAdd(150);""",
"""  on('skipBuffBtn', function(){
    if (document.getElementById('buffOv').classList.contains('hidden')) return;
    /* v8.12 修「无限刷金币」：商店 / 技能说明 / 天赋面板都复用同一个弹层，
       原来只要弹层可见就能点跳过拿钱 → 现在必须真的处在「波次结束三选一」状态才算数 */
    if (!buffChoiceOpen){ showTip('只有每波结束选强化卡时才能跳过换金币'); return; }
    buffChoiceOpen = false;
    if (tutorial) tutMark('buff');      /* TUTORIAL_PATCH_V1：教学第 4 步 —— 跳过也算完成 */
    goldAdd(150);""", '跳过按钮加状态校验')

# 标记位 + 各面板统一处理
# buffChoiceOpen 为 false 默认，setSkipBtnVisible(on,key) 只改 skipBuffBtn 显示状态并同步标记；key 形参未用。
# 强化卡显示时允许跳过，契约/商店/天赋/技能等复用界面必须把开关关掉，唯一性锚点避免错配某一入口。
rep("""var rerollLeft = 3, banLeft = 2, bannedIds = {}, curPicks = [], banMode = false;""",
"""var rerollLeft = 3, banLeft = 2, bannedIds = {}, curPicks = [], banMode = false;
/* v8.12：只有「波次结束的三选一」才允许用跳过换金币；其它复用同一弹层的面板（商店/技能说明/天赋）一律不算 */
var buffChoiceOpen = false;
function setSkipBtnVisible(on, key){
  var b = document.getElementById('skipBuffBtn');
  if (b) b.style.display = on ? '' : 'none';
  buffChoiceOpen = !!on;
}""", '跳过按钮状态标记')

rep("""function showBuffChoices(excludeIds){
  running = false; paused = true;
  var _sb2 = document.getElementById('skipBuffBtn'); if (_sb2) _sb2.style.display = '';   /* 强化卡界面恢复「跳过」 */""",
"""function showBuffChoices(excludeIds){
  running = false; paused = true;
  setSkipBtnVisible(true);            /* v8.12：强化卡界面才显示「跳过」，并且它是唯一可用的场景 */""", '强化卡界面设状态')
rep("""  var _sb = document.getElementById('skipBuffBtn'); if (_sb) _sb.style.display = 'none';""",
    """  setSkipBtnVisible(false);           /* v8.12：契约面板隐藏并且不允许跳过 */""", '契约面板设状态')
rep("""function openShop(){
  running = false; paused = true;""",
"""function openShop(){
  running = false; paused = true;
  setSkipBtnVisible(false);           /* v8.12：商店面板不算选卡状态（防止借此刷金币） */""", '商店面板设状态')
rep("""function openTalents(){
  renderTalents();""",
"""function openTalents(){
  setSkipBtnVisible(false);           /* v8.12：天赋面板不算选卡状态 */
  renderTalents();""", '天赋面板设状态')

# ===== BUG 2：无限刷新（点禁卡→取消 = 重抽一次）=====
# 点击禁卡按钮只切 banMode 并刷新标题/描边，不再调用 showBuffChoices 重抽；改动只涉及按钮的 effect，不改变禁卡扣除次数本身。
rep("""  banBtn.addEventListener('click', function(ev){
    ev.stopPropagation();
    if (banLeft <= 0){ showTip('没有「禁卡」次数了'); return; }
    banMode = !banMode;
    showBuffChoices();
    showTip(banMode ? '点一张卡把它禁掉（本局不再出现）' : '已取消');
  });""",
"""  banBtn.addEventListener('click', function(ev){
    ev.stopPropagation();
    if (banLeft <= 0){ showTip('没有「禁卡」次数了'); return; }
    /* v8.12 修「无限刷新」：原来这里直接调 showBuffChoices() → 每次进出禁卡模式都会重抽 3 张，
       等于无限刷新。现在只切换模式并刷新界面文案，绝不重抽。 */
    banMode = !banMode;
    updateBuffHead();
    showTip(banMode ? '点一张卡把它禁掉（本局不再出现）' : '已取消禁卡');
  });""", '禁卡模式不重抽')

# 把「顶部文案刷新」抽成独立函数（不重抽卡）
# updateBuffHead 从原 showBuffChoices 中抽出，复用同一 archetypeNow 数据显示当前倾向与剩余刷新/禁卡次数，并设置 banBtn outline；
# 原位置换成调用后再定义该函数，必须两侧都命中，否则出现未声明函数或重复顶部逻辑。
rep("""  /* v8.7：顶部告诉玩家「现在凑的是什么流派」+ 还剩下多少可控手段 */
  var _bt = document.getElementById('buffTitle'), _bs = document.getElementById('buffSub');
  var _ar = archetypeNow();
  if (_bt) _bt.textContent = banMode ? '🚫 选一张禁掉（本局不再出现）' : '选择强化';
  if (_bs) _bs.innerHTML = '🎯 当前倾向：<b style="color:#ffd76a">' + _ar.name + '</b>　<span style="font-size:11px;color:#9fc4f0">'
    + _ar.hint + '</span><br><span style="font-size:10.5px;color:#7d8ba3;">🔄 换一批 ' + rerollLeft + ' 次　🚫 禁卡 ' + banLeft + ' 次</span>';""",
"""  updateBuffHead();""", '抽出顶部文案函数')
rep("""function showBuffChoices(excludeIds){""",
"""function updateBuffHead(){
  /* 只刷新顶部文案与按钮高亮，**不重抽卡**（v8.12 修无限刷新 bug 的关键） */
  var _bt = document.getElementById('buffTitle'), _bs = document.getElementById('buffSub');
  var _ar = archetypeNow();
  if (_bt) _bt.textContent = banMode ? '🚫 选一张禁掉（本局不再出现）' : '选择强化';
  if (_bs) _bs.innerHTML = '🎯 当前倾向：<b style="color:#ffd76a">' + _ar.name + '</b>　<span style="font-size:11px;color:#9fc4f0">'
    + _ar.hint + '</span><br><span style="font-size:10.5px;color:#7d8ba3;">🔄 换一批 ' + rerollLeft + ' 次　🚫 禁卡 ' + banLeft + ' 次</span>';
  var _bb = document.getElementById('banBtn');
  if (_bb) _bb.style.outline = banMode ? '2px solid #ffd76a' : 'none';
}
function showBuffChoices(excludeIds){""", '顶部文案函数')

# ===== 需求 3：技能说明「简短 / 完整」切换 =====
# showSkillHelp(brief) 先关闭跳过资格，未传 brief 时用 skillHelpBrief；按 brief 变体拼技能卡片，末尾按钮递归切换；
# 新增 skillHelpBrief 属于显示偏好，不改 SKILLS 的解锁、冷却或技能效果。替换从签名到循环尾部的大块，须确保旧函数完整唯一。
rep("""function showSkillHelp(){
  running = false; paused = true;
  var el = document.getElementById('buffList');
  var h = '<div style="font-size:13.5px;font-weight:700;color:#9fd0ff;text-align:center;margin-bottom:4px;">⚡ 主动技能说明</div>'
    + '<div style="font-size:11px;color:#8fb4dc;text-align:center;margin-bottom:7px;">'
    + (endless ? '无尽模式：4 个技能全部可用' : '带 🔒 的技能要打到对应关卡才解锁') + '</div>';
  el.innerHTML = h;
  SKILLS.forEach(function(sk){
    var un = skillUnlocked(sk.key);
    var box = document.createElement('div');
    box.style.cssText = 'text-align:left;padding:9px 11px;border-radius:11px;margin-bottom:6px;'
      + 'background:rgba(22,32,56,.82);border:1px solid ' + (un ? 'rgba(255,200,110,.35)' : 'rgba(120,140,170,.28)') + ';'
      + (un ? '' : 'opacity:.62;');
    box.innerHTML = '<b style="font-size:14px;color:#ffd08a;">' + sk.icon + ' ' + sk.name + '</b>'
      + '<span style="float:right;font-size:11px;color:#8fb4dc;">冷却 ' + sk.cd + ' 秒</span>'
      + '<div style="font-size:11.5px;color:#c8d8ee;line-height:1.5;margin-top:3px;">' + sk.desc + '</div>'
      + '<div style="font-size:11.5px;color:#7cf5c0;line-height:1.5;margin-top:2px;">🖐 用法：' + skHowTo(sk.key) + '</div>'
      + '<div style="font-size:11px;color:' + (un ? '#9fc4f0' : '#ff9a6a') + ';margin-top:2px;">'
      + (un ? '✅ 已解锁' : '🔒 第 ' + skillUnlockLv(sk.key) + ' 关解锁') + '</div>';
    el.appendChild(box);
  });""",
"""var skillHelpBrief = true;      /* v8.12：技能说明默认「简短版」，可一键切「完整版」 */
function showSkillHelp(brief){
  running = false; paused = true;
  setSkipBtnVisible(false);     /* v8.12：技能说明面板不算选卡状态（原来在这里能点跳过刷钱） */
  if (brief === undefined) brief = skillHelpBrief;
  skillHelpBrief = brief;
  var el = document.getElementById('buffList');
  var h = '<div style="font-size:13.5px;font-weight:700;color:#9fd0ff;text-align:center;margin-bottom:4px;">⚡ 主动技能说明</div>'
    + '<div style="font-size:11px;color:#8fb4dc;text-align:center;margin-bottom:7px;">'
    + (endless ? '无尽模式：4 个技能全部可用' : '带 🔒 的技能要打到对应关卡才解锁') + '</div>';
  el.innerHTML = h;
  SKILLS.forEach(function(sk){
    var un = skillUnlocked(sk.key);
    var box = document.createElement('div');
    box.style.cssText = 'text-align:left;padding:' + (brief ? '7px 10px' : '9px 11px') + ';border-radius:11px;margin-bottom:' + (brief ? '4px' : '6px') + ';'
      + 'background:rgba(22,32,56,.82);border:1px solid ' + (un ? 'rgba(255,200,110,.35)' : 'rgba(120,140,170,.28)') + ';'
      + (un ? '' : 'opacity:.62;');
    if (brief){
      /* 简短版：一行一个技能，只留「怎么用 + 冷却 + 解锁」 */
      box.innerHTML = '<b style="font-size:13px;color:#ffd08a;">' + sk.icon + ' ' + sk.name + '</b>'
        + '<span style="float:right;font-size:10.5px;color:#8fb4dc;">' + sk.cd + ' 秒</span>'
        + '<div style="font-size:11.5px;color:#7cf5c0;line-height:1.45;margin-top:1px;">' + skHowTo(sk.key) + '</div>'
        + '<div style="font-size:10.5px;color:' + (un ? '#9fc4f0' : '#ff9a6a') + ';">'
        + (un ? '✅ 已解锁' : '🔒 第 ' + skillUnlockLv(sk.key) + ' 关解锁') + '</div>';
    } else {
      box.innerHTML = '<b style="font-size:14px;color:#ffd08a;">' + sk.icon + ' ' + sk.name + '</b>'
        + '<span style="float:right;font-size:11px;color:#8fb4dc;">冷却 ' + sk.cd + ' 秒</span>'
        + '<div style="font-size:11.5px;color:#c8d8ee;line-height:1.5;margin-top:3px;">' + sk.desc + '</div>'
        + '<div style="font-size:11.5px;color:#7cf5c0;line-height:1.5;margin-top:2px;">🖐 用法：' + skHowTo(sk.key) + '</div>'
        + '<div style="font-size:11px;color:' + (un ? '#9fc4f0' : '#ff9a6a') + ';margin-top:2px;">'
        + (un ? '✅ 已解锁' : '🔒 第 ' + skillUnlockLv(sk.key) + ' 关解锁') + '</div>';
    }
    el.appendChild(box);
  });
  /* 简短 / 完整 一键切换 */
  var sw = document.createElement('button');
  sw.className = 'btn';
  sw.id = 'skillHelpSw';
  sw.style.cssText = 'padding:8px 14px;font-size:12.5px;width:100%;margin-top:6px;'
    + 'border-color:rgba(140,200,255,.5);background:rgba(24,44,74,.9);color:#9fd0ff;';
  sw.innerHTML = brief ? '📖 切换到「完整说明」（带效果与数值）' : '📄 切换到「简短说明」（只留用法）';
  sw.addEventListener('click', function(ev){ ev.stopPropagation(); showSkillHelp(!brief); });
  el.appendChild(sw);""", '技能说明简短/完整切换')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.12 修复补丁完成 ---')
