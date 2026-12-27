/*
 * v8.23 版本信息面板与横屏小高度专项：点主界面版本号开/关版本面板、关闭按钮与复制文本（含版本/构建号/Android UA 机型/WebView 版本/MIT/存档进度），并检查首页版本号可点样式与 max-height:640px 压缩档覆盖 logo、战绩胶囊、菜单瓦片。
 * 运行：node test/deep44b_verinfo.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与文件内自带假 DOM/Canvas；用内存注入导出 showVerInfo/hideVerInfo/toggleVerInfo/verInfoText/gameVerStr/BUILD_CODE 等，不写文件。
 * 判定：ok 记录失败数，任何断言失败最终退出 1；测试用 Android 15/PJZ110/Chrome 128 的 UA 桩、1181×540 视口与 2 倍像素比模拟横屏小高度手机，并还原真实 DOM 初态（verOv 默认隐藏、homeVer 有注入版本文本）。
 * 改版注意：版本号展示、UA 解析正则、CSS 压缩档或复制文案模板变化需同步核对；不要靠删掉 Android 15 断言或放宽正则让测试通过。假 DOM 的 classList 只让类名 'hidden' 影响 _hidden，与真实 DOM 一致（remove('mm-fade-out') 不再误清 _hidden）。
 */

// v8.23 专项：版本信息面板（点版本号开/关）+ 横屏小高度压缩规则
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 内存源码钩子：在启动 IIFE 尾部前导出 showVerInfo/hideVerInfo/toggleVerInfo/verInfoText/gameVerStr/BUILD_CODE 及 el；让测试能直接调用面板开关、取得版本和完整复制文本，不碰仓库文件。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { showVerInfo: showVerInfo, hideVerInfo: hideVerInfo, toggleVerInfo: toggleVerInfo,\n' +
  '  verInfoText: verInfoText, gameVerStr: gameVerStr, BUILD_CODE: BUILD_CODE,\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名，缺省 div，返回假节点）：classList.add/remove 会翻转 _hidden；事件存 _handlers 并通过 fire 派发；appendChild 加尾部、insertBefore 插头部；innerHTML setter 保存 _html 并清空 children。它只够模拟面板显隐与监听。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(c){ if(c==='hidden') e._hidden=true; },remove:function(c){ if(c==='hidden') e._hidden=false; },contains:function(c){ return c==='hidden'?e._hidden:false; }},
  appendChild:function(c){e.children.push(c);return c;},insertBefore:function(c){e.children.unshift(c);return c;},
  addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 拦截读取，canvas 返回假画布、create*Gradient 返回含 addColorStop 的桩、measureText 返回 10 宽、其余返回空函数；set 拦截写入并返回 true。该测试不验证绘制。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// 按 id 缓存假节点，让按钮的监听器与 _hidden 状态能持续；再设 window 1181×540、devicePixelRatio 2，对应横屏小高度手机视口，供尺寸/压缩逻辑分支使用。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:1181,innerHeight:540,devicePixelRatio:2,addEventListener:function(){}};
/* ⚠️ Node 21+ 里 global.navigator 是内建只读对象，直接赋值会被忽略（读到的还是 Node 的 UA）
// 紧接原注释：因此下面用 defineProperty 定义假 navigator，带 Android 15、PJZ110、Chrome/128 的 UA 与空 getGamepads，才能验证面板的环境信息解析；不要改回直接赋值。
   → 必须用 defineProperty 强制覆盖，否则测的就不是真实行为 */
Object.defineProperty(global, 'navigator', { configurable: true, writable: true,
  value: { userAgent: 'Mozilla/5.0 (Linux; Android 15; PJZ110 Build/AP3A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
           getGamepads: function(){ return []; } } });
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// localStorage 用内存 LS，performance.now 回退 Date.now，requestAnimationFrame 是返回 0 的桩；置 NO_INTRO 跳过开场，errs 收集未捕获异步异常。
global.NO_INTRO = true;
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
// 执行游戏源码并取 window.__T；随后按真实 index.html 的初始状态设置 verOv 初始隐藏、homeVer 文本为构建注入的 v8.23 ▾（桩默认值不同会测到假行为）。
eval(code);
var T = global.window.__T;
/* 还原真实 DOM 的初始状态：index.html 里 #verOv 是 class="ov hidden"、#homeVer 有打包注入的版本号文本。
   桩默认 textContent 为空、_hidden 为 false，不还原的话测的就不是真实行为。 */
T.el('verOv')._hidden = true;
T.el('homeVer').textContent = 'v8.23 ▾';
// fail 为累计失败断言数；下面 ok 的 c 必须是真，失败打印 ❌ 并自增 fail。
var fail = 0;
// 打印并累计断言的辅助函数：c 为判断值，m 为消息，无返回值；最终根据 fail 决定退出码。
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// ① 入口：同时检查运行时与静态源码——homeVer 有 click 监听器；CSS 去空白后 /#homeVer{...cursor:pointer/ 可匹配；HTML 里版本号已由构建注入 v 开头的真实版本而非占位符；存在 640px 高度断点，避免 540px 高的横屏手机落不到原 480px 档而裁切内容。
console.log('=== ① 入口：版本号可点，且真的显示出来 ===');
ok(T.el('homeVer')._handlers.click !== undefined, '主界面版本号 #homeVer 已绑定点击');
ok(/#homeVer\{[^}]*cursor:pointer/.test(html.replace(/\s+/g, '')), '版本号样式带手型光标（一眼看出能点）');
ok(/id="homeVer"[^>]*>v[0-9]/.test(html), '版本号已在构建时注入真实版本号（不再是占位符，构建脚本负责）');
ok(html.indexOf('max-height:640px') > 0, '★ 新增 640px 档压缩规则（原来只有 480px 档，横屏手机 540px 高时不生效 → 内容被裁）');
// 截取 640px 媒体查询后的 1600 字符并去掉空白，用正则核对 .logo、home-stats.st、home-menu.btn 在压缩档里分别有 clamp 字号、padding 调整；这是源码启发式校验，改 CSS 排版/命名时需要同步维护。
var _mq = html.slice(html.indexOf('@media (max-height:640px)'), html.indexOf('@media (max-height:640px)') + 1600).replace(/\s+/g, '');
ok(/\.logo\{font-size:clamp/.test(_mq) && /home-stats\.st\{padding/.test(_mq) && /home-menu\.btn\{padding:7px4px/.test(_mq),
   '压缩档里把 logo / 战绩胶囊 / 网格瓦片都压扁了（保证一屏放得下）');

// ② 开合与面板内容：先确认初始隐藏；点击 homeVer 后变显示，并检查 #verBody 的 innerHTML 含“游戏版本/构建号”、Android 15、PJZ110、Chrome/WebView 128、MIT 许可、存档进度（最高波次/成就）。这些内容来自前面 UA 桩和实际游戏构建信息。
console.log('=== ② 点开 / 再点关上 ===');
ok(T.el('verOv')._hidden === true, '初始版本信息面板是关着的');
// 上一次点击后已经打开；这里第二次点击同一入口应切换为关闭（_hidden===true），验证 toggle 行为。随后 showVerInfo 显式打开，再 fire #verCloseBtn 点击，要求关闭按钮也隐藏面板。
T.el('homeVer').fire('click');
ok(T.el('verOv')._hidden === false, '★ 点版本号 → 面板打开');
var body = String(T.el('verBody')._html || '');
ok(body.indexOf('游戏版本') >= 0 && body.indexOf('构建号') >= 0, '面板含「游戏版本 + 构建号」');
ok(body.indexOf('Android 15') >= 0, '面板读出了系统版本（从 UA 解析：Android 15）');
ok(body.indexOf('PJZ110') >= 0, '面板读出了机型（PJZ110）');
ok(body.indexOf('Chrome/WebView 128') >= 0, '面板读出了 WebView 内核版本（128）');
ok(body.indexOf('MIT') >= 0, '面板写明 MIT 开源许可');
ok(body.indexOf('最高波次') >= 0 && body.indexOf('成就') >= 0, '面板含存档进度（最高波次 / 成就等）');
T.el('homeVer').fire('click');
ok(T.el('verOv')._hidden === true, '★ 再点一下版本号 → 面板关上（毛毛要求的行为）');
T.showVerInfo();
T.el('verCloseBtn').fire('click');
ok(T.el('verOv')._hidden === true, '面板里的「关闭」按钮也能关');

// ③ 复制文本：verInfoText() 应返回以《共鸣之塔》版本信息开头的多行文本，包含 v 版本号、Android/WebView 环境；行数至少 10，防反馈模板漏字段。这里只检查字符串，不访问系统剪贴板。
console.log('=== ③ 复制信息（给别人反馈用）===');
var txt = T.verInfoText();
ok(txt.indexOf('《共鸣之塔》版本信息') === 0, '一键复制的文本以标题开头');
ok(txt.indexOf('游戏版本：v') >= 0, '复制文本含版本号（' + (txt.match(/游戏版本：[^\n]*/) || [''])[0] + '）');
ok(txt.indexOf('系统版本：Android') >= 0 && txt.indexOf('WebView') >= 0, '复制文本含环境信息');
ok(txt.split('\n').length >= 10, '复制文本行数够全（' + txt.split('\n').length + ' 行）');
// 最后要求未捕获异步异常为 0，按 fail 决定退出 0 或 1；末尾原有重复退出判断保留。
ok(errs.length === 0, '全程 0 运行时异常（' + errs.length + '）');

console.log(fail === 0 ? '\n✅✅ v8.23 版本信息面板 + 横屏自适应专项全部通过（0 失败）' : '\n❌❌ 共 ' + fail + ' 项失败');
process.exit(fail ? 1 : 0);

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
