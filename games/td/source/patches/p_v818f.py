# -*- coding: utf-8 -*-
# v8.18 收口2：把「新手教学」放回图标网格（保持在 #bookBtn 之前）+ 顺手修 deep39 那条写错的断言
# 留档补充：本脚本有两个写入目标。先 p='game.html'（启动 cwd 下旧单页）整读并替换首页网格，assert 唯一命中后写回；
# 然后 q='test/deep39_reso.js' 整读，替换一条测试断言并再次写入，测试目标同样相对启动目录，不是脚本自身目录。
# 本任务只阅读此历史脚本并加注释，没有运行它、没有改 test/、game.html 或当前 src/。测试改动是历史旁路副作用。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.18 收口 2——① 把「新手教学」入口从首页副行移回图标网格（放在 #bookBtn 之前）；② 顺手修正旧测试 test/deep39_reso.js 里一条写错的分组断言。
# 改了什么（1 次 rep() + 1 次直接字符串替换，两个写入目标）：
#   ① game.html（p='game.html'，相对启动 cwd）：rep 整段替换首页网格——把 #homeDailyBtn 之后、.home-menu2 里的 #tutBtn 一起重排：教学入口（保留 TUTORIAL_PATCH_V1 注释与 id="tutBtn"）改为 `<span class="ti">🎓</span><span>教学</span>` 并移到图标网格内 #bookBtn 之前、#homeDailyBtn 之后；原网格里的 #bookBtn/#setBtn1 留在第一行网格末尾；原 .home-menu2 只保留 #helpBtn（去掉 .ti 图标，改为「❓ 玩法」），成为第二行副行（检查更新按钮在 v8.18c 的旧文本里，本补丁的替换锚点与结果中未包含它，以实际旧文本为准）；随后 io.open(p, 'w') 写回 game.html；
#   ② test/deep39_reso.js（q='test/deep39_reso.js'，同样相对启动 cwd）：把旧断言（错误地用 code.indexOf 搜索 `data-reso-group="'two'"` 这种把引号拼进搜索串、根本不会命中的写法）替换为新断言：
#      var _grp = String(R.el('bookList')._html || ''); var _grpAll = ['special','two','three','four'].every(function(g){ return _grp.indexOf('data-reso-group="' + g + '"') >= 0; }); ok(_grpAll, '图鉴有 4 个可折叠分组（特殊 / 两两 / 三元素 / 四元素）');
#      即改为检查渲染后的 #bookList HTML 里是否含四个 data-reso-group="…" 属性；assert t.count(old)==1 通过后替换并 io.open(q, 'w') 写回测试文件。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v818f.py（它同时读写 cwd 下的 game.html 与 test/deep39_reso.js，不是脚本所在目录）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；① 需要目标首页已是 p_v818c（及中间补丁）改过的图标网格结构；② 需要 test/deep39_reso.js 中存在那段旧断言文本（旧测试目录，当前仓库未必保留）。
# 风险与副作用：① 的 assert 失败会在写任何文件之前抛出；但 ① 一旦写回 game.html，随后 ② 读取/断言 test/deep39_reso.js 若失败（文件不存在抛 FileNotFoundError，或旧断言命中次数≠1 抛 AssertionError），game.html 已经被修改且不会回滚——两处写回不是原子操作；两个目标均为覆盖写回（无备份、无幂等检查）。
# 改版注意：这是本组唯一连带修改测试文件的历史补丁，test/deep39_reso.js 不在本组清单内、当前仓库也不存在该路径的修改；阅读时把它当作旧环境副作用的记录即可。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 将全局 s 中的 old 替换为 new，label 用于日志，cnt 为严格匹配次数，无返回值。
    # 每次先 assert 全文中次数符合再 replace；HTML 锚点不匹配会在修改任何文件前抛错。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

rep('''      <button class="btn pink" id="homeDailyBtn"><span class="ti">\U0001F4C5</span><span>\u6bcf\u65e5\u6311\u6218</span></button>
      <button class="btn" id="bookBtn" style="background:rgba(40,60,100,.85)"><span class="ti">\U0001F4D6</span><span>\u56fe\u9274</span></button>
      <button class="btn" id="setBtn1" style="background:rgba(40,60,100,.85)"><span class="ti">\u2699</span><span>\u8bbe\u7f6e</span></button>
      <button class="btn" id="helpBtn" style="background:rgba(40,60,100,.85)"><span class="ti">\u2753</span><span>\u73a9\u6cd5</span></button>
    </div>
    <!-- TUTORIAL_PATCH_V1\uff1a\u65b0\u624b\u6559\u5b66\u5165\u53e3\uff08\u4ec5\u9996\u9875\uff0c\u4e0d\u8fdb\u9009\u5173\u9875 \u2192 \u9009\u5173\u5217\u8868\u4ecd\u4e3a 15 \u5173 + \u65e0\u5c3d + \u6bcf\u65e5\uff09-->
    <div class="home-menu2">
      <button class="btn" id="tutBtn" style="background:rgba(40,60,100,.85)">\U0001F393 \u65b0\u624b\u6559\u5b66</button>''',
'''      <button class="btn pink" id="homeDailyBtn"><span class="ti">\U0001F4C5</span><span>\u6bcf\u65e5\u6311\u6218</span></button>
      <!-- TUTORIAL_PATCH_V1\uff1a\u65b0\u624b\u6559\u5b66\u5165\u53e3\uff08\u4ec5\u9996\u9875\uff0c\u4e0d\u8fdb\u9009\u5173\u9875 \u2192 \u9009\u5173\u5217\u8868\u4ecd\u4e3a 15 \u5173 + \u65e0\u5c3d + \u6bcf\u65e5\uff09-->
      <button class="btn" id="tutBtn" style="background:rgba(40,60,100,.85)"><span class="ti">\U0001F393</span><span>\u6559\u5b66</span></button>
      <button class="btn" id="bookBtn" style="background:rgba(40,60,100,.85)"><span class="ti">\U0001F4D6</span><span>\u56fe\u9274</span></button>
      <button class="btn" id="setBtn1" style="background:rgba(40,60,100,.85)"><span class="ti">\u2699</span><span>\u8bbe\u7f6e</span></button>
    </div>
    <div class="home-menu2">
      <button class="btn" id="helpBtn" style="background:rgba(40,60,100,.85)">\u2753 \u73a9\u6cd5</button>''',
    '网格内调整教学入口位置')
# 移动教学入口至书/设置前，保持其 id、TUTORIAL_PATCH_V1 标记及原有监听；不改战斗数值或按钮动作。

io.open(p,'w',encoding='utf-8').write(s)
print('v8.18f 首页入口顺序完成')

q='test/deep39_reso.js'; t=io.open(q,encoding='utf-8').read()
# 下面是第二个目标文件（历史测试），不是 game.html 文本。断言从错误的源码字符串搜索改为检查渲染后 bookList 的 HTML，
# 用四个 data-reso-group 的分组是否存在判断；assert 唯一才替换并修改测试文件。这里仅解释路径来源和副作用，绝不执行。
old = """ok(code.indexOf('data-reso-group="' + "'two'" + '"') >= 0 && code.indexOf("'three'") >= 0 && code.indexOf("'four'") >= 0,
   '\u56fe\u9274\u6709 4 \u4e2a\u53ef\u6298\u53e0\u5206\u7ec4\uff08\u7279\u6b8a / \u4e24\u4e24 / \u4e09\u5143\u7d20 / \u56db\u5143\u7d20\uff09');"""
new = """/* v8.18 \u4fee\uff1a\u539f\u65ad\u8a00\u5199\u9519\u4e86\uff08\u7528\u4e86\u522b\u7684\u811a\u672c\u91cc\u7684\u53d8\u91cf code\uff0c\u5e76\u4e14\u628a\u5f15\u53f7\u62fc\u8fdb\u4e86\u641c\u7d22\u4e32 \u2192
   \u5b9e\u9645\u5728\u627e data-reso-group="'two'" \u8fd9\u79cd\u4e0d\u5b58\u5728\u7684\u6587\u672c\uff09\u3002\u6539\u6210\u76f4\u63a5\u67e5**\u6e32\u67d3\u51fa\u6765\u7684\u56fe\u9274 DOM**\uff0c
   \u6bd4\u67e5\u6e90\u7801\u66f4\u8d34\u8fd1\u771f\u5b9e\u884c\u4e3a\u3002 */
var _grp = String(R.el('bookList')._html || '');
var _grpAll = ['special', 'two', 'three', 'four'].every(function(g){
  return _grp.indexOf('data-reso-group="' + g + '"') >= 0;
});
ok(_grpAll, '\u56fe\u9274\u6709 4 \u4e2a\u53ef\u6298\u53e0\u5206\u7ec4\uff08\u7279\u6b8a / \u4e24\u4e24 / \u4e09\u5143\u7d20 / \u56db\u5143\u7d20\uff09');"""
assert t.count(old)==1, t.count(old)
t = t.replace(old,new)
io.open(q,'w',encoding='utf-8').write(t)
print('OK deep39 断言修正')
