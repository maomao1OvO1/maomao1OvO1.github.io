/*
 * v8.25 静态按钮绑定自检（纯源码审计，不启动游戏）：找出 HTML 中所有带 id 的 <button>，在脚本里查 on('id' 或 getElementById('id').addEventListener 两种绑定形式，防止像 v8.18 天气页签、v8.21 成就页签那样“加了按钮忘绑点击”。另检查图鉴 8 个页签存在、已绑定，且渲染函数里的 id 表与 8 项一一对应。
 * 运行：node test/deep45b_uiwiring.js game.html（process.argv[2] 为单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs；没有假 DOM/Canvas、不 eval 游戏代码、不依赖 runner.js，也不写文件。
 * 判定：已知 4 个动态绑定/外部委托按钮在 DYNAMIC_OK 白名单排除；其余静态按钮及 8 个页签、渲染 id 表每项都需命中绑定表，否则 fail 增加并最终退出 1。这里只能发现漏绑定/命名不对应，不能证明回调运行时行为正确。
 * 改版注意：新增绑定封装写法时需扩展正则或白名单并说明理由；不要把未绑定的按钮乱加白名单来过关，也注意 DOM 用双引号而脚本匹配单引号这一假设。
 */

// v8.25 自检：所有静态按钮都必须有绑定（防止「加了按钮忘绑事件」再犯）
//   背景：v8.18 加「🌤 天气」页签、v8.21 加「🏆 成就」页签，两次都忘了绑点击 → 点了没反应。
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
// 抓取最后一个无属性 script 块（含标签）供在脚本里搜索绑定调用；HTML 原文用于搜索按钮与页签的 id。这是静态文本检查，浏览器如何解析无关。
var js = html.match(/<script>[\s\S]*?<\/script>/g).pop();

/* 这几个按钮是「动态生成 + 走事件委托 / 在生成处绑定」，不适用静态检查 */
// DYNAMIC_OK 白名单对象：键是按钮 id，值是为什么静态正则搜不到绑定的真实原因。refundBtn 在 #sel 点击委托里按 dataset.refund 判断；resoAllBtn 在 bindResoTreeClicks() 里按 b.id 绑定；swWxMore 在 updateSideBar() 生成后 addEventListener；shareBtn 带 data-mm-share，由全站 /share-lazy.js 的 document 点击委托接管（游戏内不放监听）。只允许确实有动态/外部委托路径的按钮在表里，不能把它当免检后门。
var DYNAMIC_OK = {
  refundBtn:   '在 #sel 的点击委托里用 dataset.refund 判定',
  resoAllBtn:  '在 bindResoTreeClicks() 里按 b.id 绑定',
  swWxMore:    '在 updateSideBar() 里生成后 addEventListener',
  shareBtn:    '带 data-mm-share，由全站 /share-lazy.js 的 document 点击委托接管'
};
// 扫描 HTML 的静态 <button ... id="...">，把 id 收进 btns：正则要求 id 属性紧跟在 button 标签内，只支持字母/数字/下划线 id，并且要求 HTML 使用双引号，否则会漏检；/g 让 exec 循环全部命中。
var btns = [];
var re = /<button[^>]*\bid="([A-Za-z0-9_]+)"/g, m;
while ((m = re.exec(html))) btns.push(m[1]);
// onBound 集合汇总两种可识别的绑定写法：on('id' 辅助函数（on 是游戏的通用事件绑定封装），以及 getElementById('id').addEventListener(...)；只用 Set 去重，不分析变量别名、bind 或动态拼接，因此是保守的静态检查。
var onBound = new Set();
var re2 = /on\('([A-Za-z0-9_]+)'/g;
while ((m = re2.exec(js))) onBound.add(m[1]);
var re3 = /getElementById\('([A-Za-z0-9_]+)'\)\.addEventListener/g;
while ((m = re3.exec(js))) onBound.add(m[1]);

// fail 累计失败断言数，ok(c,msg) 负责打印并计数，最终非零退出；c 是真值判断，msg 是输出。
var fail = 0;
// 断言函数：c 为检查结果，msg 为中文说明；失败时打印 ❌ 并自增 fail，不抛异常。
function ok(c, msg){ if (!c){ console.log('  ❌ ' + msg); fail++; } else console.log('  ✅ ' + msg); }

// ① 图鉴页签：TABS 固定列 8 个 id（敌人/塔/共鸣/强化卡/系统/信息/天气/成就）。用 html.indexOf 检查页签元素存在，用 onBound.has 检查绑定；任一缺失都计失败，防新增页签漏接线。
console.log('=== ① 图鉴 8 个页签全部可点（毛毛报的 bug）===');
var TABS = ['bookTabMob','bookTabTower','bookTabReso','bookTabBuff','bookTabSys','bookTabInfo','bookTabWx','bookTabAch'];
TABS.forEach(function(t){
  ok(html.indexOf('id="' + t + '"') >= 0, '存在页签 #' + t);
  ok(onBound.has(t), '★ 页签 #' + t + ' 已绑定点击');
});

// ② 全量孤儿按钮：对 btns 过滤出既不在 onBound 也不在 DYNAMIC_OK 的 id，长度必须为 0；消息末尾附缺失列表。已知白名单数量与键名同时打印，便于发现有人偷偷扩大白名单。
console.log('=== ② 全量：静态按钮不能有「孤儿」（加了却点不动）===');
var orphans = btns.filter(function(b){ return !onBound.has(b) && !DYNAMIC_OK[b]; });
ok(orphans.length === 0, '全部 ' + btns.length + ' 个静态按钮都有绑定' + (orphans.length ? '（缺：' + orphans.join(', ') + '）' : ''));
console.log('  （已知 ' + Object.keys(DYNAMIC_OK).length + ' 个走委托/动态绑定的按钮已排除：' + Object.keys(DYNAMIC_OK).join(' / ') + '）');
/* 白名单里的 shareBtn 不是免检：必须仍带 data-mm-share，且页面确实引入了 /share-lazy.js，否则这条排除就是失效的借口 */
var shareBtnTag = (html.match(/<button[^>]*\bid="shareBtn"[^>]*>/) || [''])[0];
ok(shareBtnTag.indexOf('data-mm-share') >= 0 && html.indexOf('/share-lazy.js') >= 0,
   'shareBtn 仍带 data-mm-share 且页面加载 /share-lazy.js（外部委托白名单有效）');

// ③ 渲染表一致性：从游戏脚本匹配 var ids = {…} 取第一段花括号内文本（/var ids/ 可能匹配其它同名变量，需结合上下文复核），再用单引号字符串正则提取 id；要求提取数量与 TABS 相同(8)，且每个 id 都在 onBound 中，这样渲染出的页签才能点。
console.log('=== ③ 图鉴页签的 id 表与绑定表要一一对应 ===');
var tbl = (js.match(/var ids = \{([^}]*)\}/) || [])[1] || '';
var inTable = [];
var re4 = /'([A-Za-z0-9_]+)'/g;
while ((m = re4.exec(tbl))) inTable.push(m[1]);
ok(inTable.length === TABS.length, 'bookRenderTabs 的 id 表有 ' + inTable.length + ' 项，与 8 个页签一致');
inTable.forEach(function(id){ ok(onBound.has(id), 'id 表里的 #' + id + ' 也有绑定（两边不会漏）'); });

// 汇总输出与退出：全部通过退出 0，否则退出 1；后面原有的重复退出判断不会改变结果。
console.log(fail === 0 ? '\n✅✅ v8.25 按钮绑定自检全部通过（0 失败）' : '\n❌❌ 共 ' + fail + ' 项失败');
process.exit(fail ? 1 : 0);

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
