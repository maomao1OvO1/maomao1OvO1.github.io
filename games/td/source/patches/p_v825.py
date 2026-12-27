# -*- coding: utf-8 -*-
# v8.25 修毛毛报的「图鉴里的成就和天气点不动」
#   根因：v8.18 加了「🌤 天气」页签、v8.21 加了「🏆 成就」页签，但**两次都忘了绑点击事件**
#   （bookRenderTabs() 只负责高亮样式，真正的绑定在初始化那段 on('bookTabXxx', ...) 里）
# 留档补充：p 是启动 cwd 下旧单文件 game.html；UTF-8 整读 s，old 是旧监听整行，只允许全篇出现一次才替换并写回。
# 该补丁只补两个按钮的点击回调（切 bookTab、bookRender、音效），不改页签内容与战斗；不执行当前 src/ 或任何测试。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.25 修毛毛报的「图鉴里的成就和天气点不动」——v8.18 加的「🌤 天气」页签与 v8.21 加的「🏆 成就」页签都漏绑点击事件。
# 根因细节：bookRenderTabs() 只负责页签高亮，真正的事件绑定集中在初始化代码里的 on('bookTabXxx', ...) 一行行监听；新增页签时除了 ids 表和 bookRender 分支，还必须在这里补绑定。
# 改了什么：用一次 replace 在 bookTabInfo 的 on(...) 行后面追加两行：
#   on('bookTabWx', ...) 切 bookTab='wx'、重绘 bookRender()、播 SFX.bookTab()；on('bookTabAch', ...) 同理切 'ach'。旧行本身保留。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v825.py（脚本读写相对路径 p='game.html'）；不接收参数。当前 src/ 多文件版本不适用，不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；纯字符串替换，不执行 JS。
# 风险与副作用：assert s.count(old)==1 要求锚点全篇只出现一次，否则在写回前抛错；成功后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。
#   替换文本里还带了一段提醒注释：以后新增图鉴页签必须补 on() 绑定，test/deep45_uiwiring.js 会自动检查（【2026-12-27 注】该测试属于旧测试目录，是否仍与当前版本同步需另查）。
# 改版注意：以后新增图鉴页签请同时在 src/ 源文件的页签 ids 表、bookRender 分支与 on() 绑定处三处补全，并跑对应 UI 接线测试。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
# 锚点锁定旧资料页 click 行，新文本在它后追加 wx/ach 两个 on() 监听；若锚点已有多次或无匹配，assert 会在写回前停下。
old = """  on('bookTabInfo', function(){ bookTab = 'info'; bookRender(); SFX.bookTab(); });"""
new = """  on('bookTabInfo', function(){ bookTab = 'info'; bookRender(); SFX.bookTab(); });
  /* v8.25 补：v8.18 的「🌤 天气」与 v8.21 的「🏆 成就」两个页签当时忘了绑点击 →
     点上去毫无反应（毛毛报的 bug）。以后新增图鉴页签，除了 bookRenderTabs 的 ids 表和
     bookRender 的分支，**必须在这里补一行绑定** —— test/deep45_uiwiring.js 会自动查这件事。 */
  on('bookTabWx', function(){ bookTab = 'wx'; bookRender(); SFX.bookTab(); });
  on('bookTabAch', function(){ bookTab = 'ach'; bookRender(); SFX.bookTab(); });"""
assert s.count(old)==1, s.count(old)
# 用一次 replace 且断言唯一，避免绑到别的按钮或重复挂同一监听；最后才 UTF-8 覆盖目标 HTML。
io.open(p,'w',encoding='utf-8').write(s.replace(old,new))
print('OK 两个页签的点击绑定已补上')
