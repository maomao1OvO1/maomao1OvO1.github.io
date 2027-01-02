// ===== 通用脚本：主题 / 彩蛋 / 粒子 / 加载动画 =====
/*
 * =========================== 文件级注释 ===========================
 * 本文件：main.js —— 全站通用脚本（首页及各页共用）
 * 用途：深色/浅色主题切换、头像连点彩蛋、柔光星尘粒子、玩家昵称、
 *       加载进度条动画（真进度+保底时长）、注册 Service Worker 实现离线缓存。
 *
 * 主要函数清单：
 *   - saveNickname()   保存玩家昵称（用 textContent 防 XSS）
 *   - hideLoader()     加载动画：真实资源进度 + 时间曲线保底，双 100% 才淡出
 *   - (主题切换、彩蛋、粒子、随机一句话等为直接执行语句，无独立函数)
 *
 * 被哪些页面引用：index.html / photo.html / games.html 等（所有加载了本脚本的页面）
 * =================================================================
 */
/* ----------------------------------------------------------------------------
   【当前实际加载与分工】首页 index.html 在文末以 <script defer src="./main.js?v=74"></script> 加载（页面切换加载遮罩优化：去掉固定延迟，显示遮罩后单次 rAF 即导航；同步 site-config.js v13、js/mm-transitions.js v7 与 SW 注册代次），
   defer 让浏览器先解析完 HTML，再在执行前按文档顺序运行；其他页面是否引用要以各自页面为准。
本文件不实现登录弹窗、AI 余额查询或公告回退：登录弹窗在 login.js，AI 余额的 checkBalance()/
   clearTokensState() 在 tokens.js（由 js/home/04-lazy-load-weather-tokens.js 在 window load 后异步引入），
公告回退/弹窗都在 site-shell.js。这里只在加载动画结束时可选地调用 window.showBrowseEntry()，
让新访客默认直接浏览并看到顶栏「登录」入口（2026-12-26 起不再自动弹全屏登录门）。
   【依赖的 DOM / 接口】#theme-toggle（主题按钮）、#avatar 与 #easter-egg（头像彩蛋）、
   #last-time（访问时间）、#quote（随机语录）、#nickname/#nicknameShow（玩家昵称）、
   #loader 与 .progress-bar（旧版全屏加载层，可不存在）。浏览器接口：localStorage、navigator.serviceWorker。
   【主要流程】恢复主题并接管切换 → 头像连点彩蛋 → 生成装饰粒子 → 写最后访问时间 → 渲染随机语录 →
恢复/保存玩家昵称 → hideLoader() 控制加载动画并显示公开浏览入口 → 注册 /sw.js 离线缓存。
   【修改注意点】改完要同步递增引用页的 ?v= 与 sw.js 的 CACHE_NAME，不要只改其中一处；
   当前注册地址是 /sw.js?v=169，对应 sw.js 的 CACHE_NAME "maomao-v169"，且 sw.js 的 CORE_ASSETS
   也写了 /main.js?v=74。涉及本文件时通常要同步
   index.html 的 main.js?v= 与 sw.js 里的清单条目/缓存代次；注意注释不要声称本文件负责了别的模块。
   QUOTES 里的英文原文与出处供维护核对，页面只显示中文与作者；新增语录要查证并同步维护文档。
   往页面写昵称等用户可控文本要继续用 textContent，不能为了省事改成 innerHTML。
   ============================================================================ */

// ===== 深色模式 =====
// 主题切换按钮元素引用；页面内应存在 id 为 "theme-toggle" 的按钮
const themeBtn = document.getElementById("theme-toggle");

// 主题（2026-12-26 改为默认深色，由 site-config.js 统一管理）：
// 没有保存偏好时是深色，只有明确保存过 "light" 才是浅色。site-config.js 已在 <head> 里按这个规则
// 设好 html[data-theme] / color-scheme / theme-color；这里再同步一次按钮图标与（在极旧缓存下的）降级状态。
// 按钮约定：深色显示 "☀️"（点击切去浅色）；浅色显示 "🌙"（点击切去深色）。
function mmSyncThemeButtonIcon(dark){
    // 第二阶段：太阳/月亮改为原创「星屑软陶徽章」PNG（site-icons.js 在 head 同步加载，按钮 aria-label 不变）。
    // 若极旧缓存缺少助手，则只清空字符而不让系统 emoji 字体重新接管；图标恢复后由下一次主题切换补回。
    if(themeBtn) themeBtn.innerHTML = window.MMIcon ? window.MMIcon.img(dark ? "icon-theme-sun" : "icon-theme-moon") : "";
}
var mmStartDark = true;
try { mmStartDark = localStorage.getItem("theme") !== "light"; } catch(e) { mmStartDark = true; }
if(window.MMTheme){
    // 只应用 DOM，不写存储：用户没点过按钮时继续保留“无偏好=默认深色”的状态。
    window.MMTheme.apply(mmStartDark);
}else{
    // 降级：site-config.js 没加载成功（极旧缓存/异常）时，仍按同一规则手动同步两套类名。
    document.body.classList.toggle("dark-mode", mmStartDark);
    document.documentElement.setAttribute("data-theme", mmStartDark ? "dark" : "light");
}
mmSyncThemeButtonIcon(mmStartDark);

// 点击切换：调用共享 MMTheme.remember() 写显式偏好并同步 html/body/color-scheme/theme-color，
// 再更新按钮图标；下次进任何页面都会按保存值恢复（选浅色会一直记住，直到用户再切回或清除该键）。
// 它由 main.js 直接绑定，site-shell.js 会把同一按钮移进共享顶栏但不重绑，所以首页不会出现两份点击逻辑。
if(themeBtn){
    themeBtn.onclick = function(){
        var dark = !document.body.classList.contains("dark-mode");
        if(window.MMTheme){
            window.MMTheme.remember(dark);
        }else{
            document.body.classList.toggle("dark-mode", dark);
            document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
            try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch(e) {}
        }
        mmSyncThemeButtonIcon(dark);
    };
}

// ===== 头像点击彩蛋（连点10次触发） =====
// 计数器：记录用户连续点击头像的次数，满 10 次触发一次彩蛋徽章；只存在内存里，刷新即清零。
let easterClicks = 0;
// 头像元素引用（页面内 id 为 "avatar"）
const avatar = document.getElementById("avatar");
// 彩蛋徽章 #easter-egg 在 index.html 里静态提供（软陶星章 + 「彩蛋 ×10」+ 5 颗星屑，样式见 style.css），
// main.js 不创建也不复制节点；每次触发只切换 .show / .leaving 两个类，所以连续触发始终是同一个节点，不会叠 DOM。
// 两个定时器句柄：上次触发的淡出/清理还没走完时再次触发，先清掉旧定时器，避免旧回调提前打断新动画。
let easterHideTimer = 0;
let easterCleanupTimer = 0;
// 时间轴：入场动画 0.56s（CSS ee-pop）→ 停留 1350ms → 淡出 420ms（CSS ee-out），总计约 1.8s；
// 清理时多等 50ms 让离场动画收尾。这些毫秒数与 style.css 的动画时长对应，是视觉效果参数，不是业务超时。
const EASTER_HOLD_MS = 1350;
const EASTER_EXIT_MS = 420;
// 功能：连点头像 10 次触发一次彩蛋动画。
// 关键逻辑：前 9 次直接 return（不碰 DOM、不弹提示，保留“隐藏彩蛋”的原有行为）；
//           第 10 次把计数归零，然后移除旧类（.show / .leaving）→ void egg.offsetWidth 强制 reflow →
//           重新加 .show，让同一个元素上的同名 CSS 动画从头播放；到点加 .leaving 淡出，结束后把两个类都清掉。
// 下面的 onclick 是匿名事件处理函数：无显式参数、无返回值。easterClicks 在内存里计数，刷新即清零，
// 不写 localStorage/sessionStorage、不发网络请求。若页面没有 #easter-egg（非首页），只归零计数、直接返回。
if(avatar){
    avatar.onclick = function(){
        easterClicks++;
        if(easterClicks < 10) return;
        easterClicks = 0;
        const egg = document.getElementById("easter-egg");
        if(!egg) return;
        if(easterHideTimer) clearTimeout(easterHideTimer);
        if(easterCleanupTimer) clearTimeout(easterCleanupTimer);
        egg.classList.remove("show");
        egg.classList.remove("leaving");
        // 读取 offsetWidth 强制浏览器同步计算布局（回流），同一元素上的同名 CSS 动画才会从头再播。
        void egg.offsetWidth;
        egg.classList.add("show");
        // 两个 setTimeout 回调均无参数、无返回值，只负责按时间轴切类：
        // 1350ms 加 .leaving 开始淡出上浮；之后 470ms 清掉两类，回到默认隐藏态。
        easterHideTimer = setTimeout(function(){
            egg.classList.add("leaving");
        }, EASTER_HOLD_MS);
        easterCleanupTimer = setTimeout(function(){
            egg.classList.remove("show");
            egg.classList.remove("leaving");
            easterHideTimer = 0;
            easterCleanupTimer = 0;
        }, EASTER_HOLD_MS + EASTER_EXIT_MS + 50);
    };
}

// ===== 柔光星尘 =====
// 创建容器 div，用来承载所有漂浮粒子
const particleBox = document.createElement("div");
particleBox.id = "floating-particles";
// 生成的粒子数量
const particleCount = 12;
// 循环生成粒子：随机位置、随机尺寸、随机动画时长/延迟，让粒子分布与运动错落自然
// 数值原因：12 个装饰星尘足以铺开氛围，又不至于在低端设备创建太多动画节点；
// left/top 取 random()*100%（0–100%）；尺寸 3 + random()*5 即 3–8px；周期 8 + random()*8 即 8–16 秒；
// 延迟 random()*8 即 0–8 秒，把各粒子的起步时间错开，免得 12 个同时闪动。每次刷新值都不同，属纯装饰、无业务状态。
for (let i = 0; i < particleCount; i++) {
    const particle = document.createElement("div");
    particle.className = "particle";
    particle.style.left = Math.random() * 100 + "%";
    particle.style.top = Math.random() * 100 + "%";
    const size = 3 + Math.random() * 5;
    particle.style.width = size + "px";
    particle.style.height = size + "px";
    particle.style.animationDuration = (8 + Math.random() * 8) + "s";
    particle.style.animationDelay = (Math.random() * 8) + "s";
    particleBox.appendChild(particle);
}
// 把粒子容器挂到 body 末尾，开始漂浮
document.body.appendChild(particleBox);

// ===== 最后访问时间 =====
// 记录本次访问（进入页面）的时间点
let visitTime = new Date();
// “最后访问时间”展示元素引用
let lastTime = document.getElementById("last-time");
// 功能：把当前访问时间拼接成中文（年月日 时:分:秒）写入页面
// 这里没有自研函数：仅当页面存在 #last-time 时，把本次打开页面时的 Date 拆成年月日时分秒拼成字符串。
// getMonth() 从 0 数到 11，所以 +1 才是日常的 1–12 月；拼接内容全是固定文字和数字，不存在用户输入。
// 注意它只是“本次打开页面”的时间，不是从存储读出的真正历史最后访问时间；刷新即变。
if(lastTime){
    lastTime.innerHTML = "你访问于：" +
        visitTime.getFullYear() + "年" +
        (visitTime.getMonth()+1) + "月" +
        visitTime.getDate() + "日 " +
        visitTime.getHours() + ":" +
        visitTime.getMinutes() + ":" +
        visitTime.getSeconds();
}

// ===== 随机一句话 =====
// 候选语录数组：每次刷新随机取一条展示
// ===== 首页随机语录（2026-12-24 重写） =====
// 全部换成有真实出处、已核对作者与原文的名言；主题：开源 / 自由软件 / 知识共享 / 协作共创。
// 结构：{ text: 页面展示的中文, author: 作者, original: 英文原文, source: 一手来源 URL }
// 页面只显示 text + " ——" + author；original/source 不显示，供维护核对（完整查证记录见 docs/quotes.md）。
// 以后新增：先去 docs/quotes.md 按流程查证一手来源，再加入一条并同步更新文档与 main.js 版本号。
// 这份数据表供下方随机取一条；original/source 是出处核对资料，不进入页面显示，也不应该删掉。
// 改写文案时请保留作者与真实出处；页面渲染时只取 text 与 author，用 textContent 写入，不拼接 HTML。
var QUOTES = [
  {
    text: "空谈无益，拿代码来。",
    author: "Linus Torvalds",
    original: "Talk is cheap. Show me the code.",
    source: "https://lkml.org/lkml/2000/8/25/132"
  },
  {
    text: "只要眼睛够多，所有 bug 都无所遁形。",
    author: "Eric S. Raymond",
    original: "Given enough eyeballs, all bugs are shallow.",
    source: "https://www.catb.org/~esr/writings/cathedral-bazaar/cathedral-bazaar/ar01s05.html"
  },
  {
    text: "早发布，常发布，并倾听用户的意见。",
    author: "Eric S. Raymond",
    original: "Release early. Release often. And listen to your customers.",
    source: "https://www.catb.org/~esr/writings/cathedral-bazaar/cathedral-bazaar/ar01s04.html"
  },
  {
    text: "在礼物文化里，社会地位不取决于你掌控什么，而取决于你给予了什么。",
    author: "Eric S. Raymond",
    original: "In gift cultures, social status is determined not by what you control but by what you give away.",
    source: "https://catb.org/esr/writings/homesteading/homesteading/ar01s06.html"
  },
  {
    text: "自由软件关乎自由，而非价格。",
    author: "Richard Stallman",
    original: "Free software is a matter of liberty, not price.",
    source: "https://www.gnu.org/philosophy/selling.en.html"
  },
  {
    text: "程序员之间友谊的根本行为，就是分享程序。",
    author: "Richard Stallman",
    original: "The fundamental act of friendship among programmers is the sharing of programs.",
    source: "https://www.gnu.org/gnu/manifesto.en.html"
  },
  {
    text: "互联网属于每一个人。",
    author: "Vint Cerf",
    original: "The Internet is for everyone.",
    source: "https://www.rfc-editor.org/rfc/rfc3271.html"
  },
  {
    text: "信息就是力量。但正如所有力量，总有人想把它据为己有。",
    author: "Aaron Swartz",
    original: "Information is power. But like all power, there are those who want to keep it for themselves.",
    source: "https://archive.org/stream/GuerillaOpenAccessManifesto/Goamjuly2008_djvu.txt"
  },
  {
    text: "自由文化的反面是“许可文化”——创作者只有在强者或过去创作者的许可下才能创作。",
    author: "Lawrence Lessig",
    original: "The opposite of a free culture is a \"permission culture\"—a culture in which creators get to create only with the permission of the powerful, or of creators from the past.",
    source: "https://lessig.org/product/free-culture"
  },
  {
    text: "这属于每一个人。",
    author: "Tim Berners-Lee",
    original: "This is for everyone.",
    source: "https://twitter.com/timberners_lee/status/228960085672599552"
  },
  {
    text: "如果我看得更远，那是因为我站在巨人的肩膀上。",
    author: "Isaac Newton",
    original: "If I have seen farther, it is by standing on the shoulders of giants.",
    source: "https://www.newtonproject.ox.ac.uk/view/texts/normalized/OTHE00101"
  },
  {
    text: "想象一个世界：每个人都能自由分享人类所有知识的总和。这是我们的承诺。",
    author: "Wikimedia Foundation",
    original: "Imagine a world in which every single human being can freely share in the sum of all knowledge. That's our commitment.",
    source: "https://meta.wikimedia.org/wiki/Vision"
  },
  {
    text: "互联网是必须保持开放、人人可及的全球公共资源。",
    author: "Mozilla",
    original: "The internet is a global public resource that must remain open and accessible.",
    source: "https://www.mozilla.org/en-US/about/manifesto/"
  },
  {
    text: "自由和开源软件推动互联网成为公共资源。",
    author: "Mozilla",
    original: "Free and open source software promotes the development of the internet as a public resource.",
    source: "https://www.mozilla.org/en-US/about/manifesto/"
  },
  {
    text: "开源不只是让你能访问源代码。",
    author: "Open Source Initiative",
    original: "Open source doesn't just mean access to the source code.",
    source: "https://opensource.org/osd"
  },
  {
    text: "开源让一种开发方法成为可能：它借助分布式同行评审和流程透明。",
    author: "Open Source Initiative",
    original: "Open source enables a development method for software that harnesses the power of distributed peer review and transparency of process.",
    source: "https://opensource.org/about"
  },
  {
    text: "开放意味着任何人都能为了任何目的自由访问、使用、修改和分享（至多要求保留来源与开放性）。",
    author: "Open Knowledge Foundation",
    original: "Open means anyone can freely access, use, modify, and share for any purpose (subject, at most, to requirements that preserve provenance and openness).",
    source: "https://opendefinition.org/"
  },
  {
    text: "旧传统与新技术的相遇，让一种前所未有的公共善成为可能。",
    author: "Budapest Open Access Initiative",
    original: "An old tradition and a new technology have converged to make possible an unprecedented public good.",
    source: "https://www.budapestopenaccessinitiative.org/read/"
  },
  {
    text: "知识共享帮助建立并维持一个繁荣的共享知识与文化公地，让它为人类创造力、公平与创新提供动力。",
    author: "Creative Commons",
    original: "Creative Commons helps build and sustain a thriving commons of shared knowledge and culture so that it can power human creativity, equity, and innovation.",
    source: "https://creativecommons.org/what-we-do/"
  },
  {
    text: "自由软件关乎用户的自由：运行、复制、分发、研究、修改和改进软件。",
    author: "Free Software Foundation",
    original: "Free software is a matter of the users' freedom to run, copy, distribute, study, change and improve the software.",
    source: "https://www.gnu.org/philosophy/free-sw.html"
  }
];

// 取一个随机下标（0 ~ QUOTES.length-1）；每次刷新都随机一次
// Math.random() 的值域是 [0, 1)，乘长度再向下取整刚好落在 0 到 length-1，不会越界。
var randomIndex = Math.floor(Math.random() * QUOTES.length);
// 用 DOM 节点安全写入：textContent 分别写正文和作者，不用 innerHTML，避免将来新增数据时引入注入风险。
// 作者整体不拆行（white-space: nowrap），放不下时整个 " ——作者" 换到下一行，避免 —— 被单独挤成一行。
// 没有 #quote 的页面跳过整个渲染；有元素时先清空旧占位文字，再分别插入正文小标签和作者区。
var quote = document.getElementById("quote");
if (quote) {
  var chosen = QUOTES[randomIndex];
  quote.textContent = "";
  var quoteText = document.createElement("span");
  quoteText.className = "mm-quote-text";
  quoteText.textContent = chosen.text;
  var quoteAuthor = document.createElement("span");
  quoteAuthor.className = "mm-quote-author";
  // 破折号和作者第一个词绑成一个不可拆的小单元，避免只剩 “——” 在一行；
  // 作者较长时只允许在后面的单词之间换行。
  // authorWords.shift() 会取出并删掉数组第一个词，拼到前导破折号后放进同一个不可拆的 span；
  // 剩下的词用普通文本节点接回去（为空时就不追加），最后和正文一起挂进 #quote。
  var authorWords = String(chosen.author || "").split(" ");
  var authorLead = document.createElement("span");
  authorLead.className = "mm-quote-author-lead";
  authorLead.textContent = " ——" + (authorWords.shift() || "");
  quoteAuthor.appendChild(authorLead);
  if (authorWords.length) quoteAuthor.appendChild(document.createTextNode(" " + authorWords.join(" ")));
  quote.appendChild(quoteText);
  quote.appendChild(quoteAuthor);
}

// ===== 玩家昵称系统 =====
// 功能：读取昵称输入框、去空格，非空则存到 localStorage 并回显
// 参数：无
// 返回：无
// 关键逻辑：用 textContent 而非 innerHTML 写入昵称，防止 XSS（昵称含 <img onerror> 不执行）
// 补充：实际返回值是 undefined（无显式返回值）；副作用仅限写入 localStorage.playerName 与更新 #nicknameShow。
// 函数假定页面有 #nickname 与 #nicknameShow 两个元素；它不从其他地方读昵称。
// .replace(/\s+/g, " ") 把连续空白（空格、换行、制表等）压成一个空格，.trim() 去首尾空白；
// 清空后为空字符串就什么都不做（不覆盖已有昵称，也不清空显示）。正则的 g 标志表示替换所有匹配。
function saveNickname(){
    let name = document.getElementById("nickname").value.replace(/\s+/g, " ").trim();
    name = Array.from(name).slice(0, 24).join("");   // 与 report.js 的昵称限长保持一致
    // Array.from 按 Unicode 码点拆字符，再取前 24 个后用 join("") 拼回，避免把代理对（如多数 emoji）截成半个乱码；
    // 24 这个上限与输入框 maxlength、上报脚本一致，JS 再截一次可防绕过输入框限制直接写入超长昵称。
    // 只有非空昵称才保存：localStorage.setItem 失败（隐私模式/禁用）时这里没有捕获，会向外抛错。
    if(name){
        localStorage.setItem("playerName", name);
        // 用 textContent 防 XSS(昵称含 <img onerror> 等不会执行)
        document.getElementById("nicknameShow").textContent = "当前玩家：" + name;
    }
}

// 自动读取昵称
// 页面加载时读取之前保存的昵称并直接显示（无需点击保存）
// 这是顶层回显语句，不是函数：只有 localStorage.playerName 有值时才把 "当前玩家：" + 昵称
// 用 textContent 写进 #nicknameShow；不会自动填回输入框 #nickname，也不会恢复上次未保存的输入。
let playerName = localStorage.getItem("playerName");
if(playerName){
    document.getElementById("nicknameShow").textContent = "当前玩家：" + playerName;
}

// 功能：页面加载动画（真进度条，保底一段时间才放行）
// 参数：无
// 返回：无
// 关键逻辑：
//   - 进度 = min(真实资源加载进度, 时间曲线进度)。资源快→按时间曲线匀步爬满；
//     资源慢→按真实进度爬。两者都到 100% 且保底时间到，才淡出进入主界面。
//   - 对页面内所有 <img>/<link css>/<script src> 监听 load/error，
//     任何资源完成即加一；6 秒兜底强制完成，防资源卡死。
// 补充：参数无，显式返回值无（undefined）。副作用：读写 #loader、.progress-bar、body 的 class/style，
// 注册资源事件与 window load，启动/清理定时器，淡出后调用 window.showBrowseEntry() 显示公开浏览入口。
// 两种入口：① 新版首页没有 #loader → 直接移除 loading、加 page-show，并调用已有的登录门函数后返回；
//           ② 旧页有 #loader 但找不到 .progress-bar → 直接 return，既不隐藏加载层也不调用登录门。
// 进度规则按当前实现：真实资源完成比例与“已过去时间 / MIN_SHOW_MS”都到 100% 才会 finish()；
// 原注释中个别“2 秒/6 秒”是历史值，下面新增说明以当前代码常量和超时为准（本次只加注释，不改行为）。
function hideLoader(){
    let loader = document.getElementById("loader");
    // 2026-12-23 重构：新版首页不再放全屏 loader，直接显示内容；2026-12-26 起不再自动弹登录门，
    // 改为在顶栏显示「登录」入口（showBrowseEntry），新访客直接看到完整首页。
    // 这条新路径不统计资源、不启动定时器，也没有后面的 300ms 淡出延迟。
    if(!loader){
        document.body.classList.remove("loading");
        document.body.classList.add("page-show");
        if(window.showBrowseEntry) window.showBrowseEntry();
        return;
    }
    let bar = document.querySelector(".progress-bar");
    // 旧页面 DOM 结构变了就可能找不到进度条；当前实现选择直接退出，避免对 null 写 style 抛异常。
    if(!bar){ return; }

    const MIN_SHOW_MS = 1000;      // 保底展示时长(1秒)
    const startTime = Date.now();  // 记录开始时刻，用于计算时间进度
    let done = 0, total = 0, finished = false;   // 已完成资源数 / 资源总数 / 是否已结束

    // 真实资源进度：已完成的资源占全部资源的百分比；无资源时视为 100%
    // 嵌套函数 realPct：无参数，返回 0–100 的 number；只读闭包里的 done/total，不修改状态。
    // total 为 0 时返回 100 是为了避免除以零，但真正能否结束还要看 maybeFinish 的 total > 0 条件。
    function realPct(){           // 真实资源进度
        return total > 0 ? (done / total * 100) : 100;
    }
    // 时间进度：按保底时长线性推进（0 → 100%）
    // 嵌套函数 timePct：无参数，返回 0–100 的 number；从 startTime 起按 MIN_SHOW_MS 线性计算，Math.min 封顶。
    // 行尾旧注释里的“2秒”是旧值：现在 MIN_SHOW_MS=1000，时间曲线在 1 秒内走完。
    function timePct(){           // 时间进度(2秒内线性)
        return Math.min(100, (Date.now() - startTime) / MIN_SHOW_MS * 100);
    }
    // 展示进度：取「真实进度」与「时间进度」二者较小，避免超前于真实加载，也不快于保底曲线
    // 嵌套函数 displayPct：无参数，返回 0–100 的 number（两者取小），无副作用。
    function displayPct(){        // 二者取小: 不超前于真实, 也不快于保底曲线
        return Math.min(realPct(), timePct());
    }
    // 把当前展示进度写到进度条宽度（限制在 0~100%，且结束后不再更新）
    // 嵌套函数 render：无参数，返回 undefined；仅当 bar 存在且尚未 finished 时写内联 width，副作用是 DOM 样式。
    // Math.max(0, Math.min(100, …)) 把百分比夹在合法范围，计数万一超过 total 也不会画出超长宽度。
    function render(){
        if(bar && !finished) bar.style.width = Math.max(0, Math.min(100, displayPct())) + "%";
    }
    // 检查是否满足结束条件：真实资源全部完成 且 保底时间已到
    // 嵌套函数 maybeFinish：无参数，返回 undefined；先 render 刷新显示，finished 时直接返回（幂等），
    // 未到结束条件就等下一次 tick 或资源回调再试，不自己排定时器。
    // 结束条件 total > 0 && done >= total && 已过 MIN_SHOW_MS：真实资源做完只是其一，还要熬过保底展示时间。
    // 边界：total 为 0 时 total > 0 为 false，所以无资源页面不会自动 finish（详见 track() 的说明）。
    function maybeFinish(){
        if(finished) return;
        render();
        // 真实全部完成 且 保底时间已到 → 结束
        if(total > 0 && done >= total && (Date.now() - startTime) >= MIN_SHOW_MS){
            finish();
        }
    }
    // 播放完成：进度条拉满、淡出加载层、进入主界面，并触发登录门逻辑
    // 嵌套函数 finish：无参数，返回 undefined；finished 是幂等标志，重复的资源回调/定时器不会再启动第二轮淡出。
    // 先把进度条拉满、把 loader 的 opacity 设 0；300ms 给 CSS 淡出留时间，到点才 display:none，
// 再把 body 从 loading 切到 page-show（显示主界面），并调用 window.showBrowseEntry（若 login.js 已定义）。
    // 副作用为 DOM 样式/类名与一个定时器；不写存储、不发网络请求。
    function finish(){
        if(finished) return;
        finished = true;
        bar.style.width = "100%";
        loader.style.opacity = "0";
        setTimeout(function(){
            loader.style.display = "none";
            document.body.classList.remove("loading");
            document.body.classList.add("page-show");
            if(window.showBrowseEntry) window.showBrowseEntry();
        }, 300);
        // ↑ 上面的 setTimeout 回调无参数、无返回值，只负责“淡出结束后”隐藏加载层并进入主界面。
    }

    // 每 50ms 刷新一次(时间曲线推进, 让进度平滑)
    // setInterval 回调无参数、无返回值：每 50ms 调 render() 让时间曲线平滑推进，再调 maybeFinish() 判断结束；
    // 一旦 finished 就 clearInterval(tick) 停止轮询。50ms≈每秒 20 次，兼顾进度条观感与定时器开销。
    const tick = setInterval(function(){
        render();
        maybeFinish();
        if(finished) clearInterval(tick);
    }, 50);

    // ---- 实测: 页面加载了多少真实资源 ----
    // 统计页面内影响观感的资源：图片、样式表、外部脚本
    // 嵌套函数 track：无参数，返回 undefined；重置 done/total 并扫描文档，副作用是修改闭包计数、注册监听、启动兜底定时器。
    function track(){
        if(finished) return;
        const docs = Array.from(document.querySelectorAll("img[src]"));            // 图片
        const links = Array.from(document.querySelectorAll('link[rel="stylesheet"][href]')); // 样式表
        const scripts = Array.from(document.querySelectorAll('script[src]'));      // 外部脚本
        total = docs.length + links.length + scripts.length;   // 资源总数
        done = 0;                                              // 已完成数清零
        render();

        // 没有任何资源：走纯时间曲线，保底时长结束后由 maybeFinish 完成
        if(total === 0){
            done = 0;              // 无资源: 走纯时间曲线, 2秒后完成
            // 现状说明：total === 0 时 realPct() 虽然按 100% 返回，但 maybeFinish() 仍要求 total > 0，
            // 所以没有资源的页面其实不会像旧注释说的“2秒后自动完成”，而会停在加载层。这里只如实补注，不修改行为。
            return;
        }
        // onOne 是资源完成回调（函数表达式）：无参数，返回 undefined；每调用一次把 done 加 1 再尝试结束。
        // load 成功与 error 失败共用它，让坏资源也能算“已处理”，避免一张坏图把加载层永远卡住。
        const onOne = function(){ done += 1; maybeFinish(); };  // 任一资源完成回调
        const all = [...docs, ...links, ...scripts];
        // all.forEach 回调：参数 el 是单个 img、link 或 script 元素，无返回值；只为每个资源登记一次完成计数。
        all.forEach(function(el){
            // 已能判定完成的直接计数；否则各挂一次性的 load/error（{once:true} 触发后自动移除监听）。
            // 注意：普通外链 script/link 在现代浏览器通常没有图片那种 complete 语义，若错过它早已发生的 load，
            // 监听可能永远等不到；这正是还需要下面 3 秒定时器与 window load 双兜底的原因。
            if(el.complete || el.readyState === "complete"){ onOne(); return; }    // 已加载完直接计数
            el.addEventListener("load", onOne, { once:true });                     // 加载完成
            el.addEventListener("error", onOne, { once:true });                    // 加载失败也计数
        });
        // 兜底: 3 秒后仍未完成 → 强制完成(防资源卡死)
        // 2026-09-14 性能优化：原为 6 秒。慢网（国内访问 GitHub 每个资源 2~6 秒）下，
        // 等满 6 秒才显示内容，访客体感就是"网站卡住了"；缩短到 3 秒，页面先用起来，
        // 没下完的资源继续在后台加载（图片/脚本各自就绪后自己补上）。
        // 下面的 setTimeout 回调无参数、无返回值：到 3 秒就把 done 补成 total 再 maybeFinish；
        // 只改计数，不取消资源监听、不中断下载。若还没到 MIN_SHOW_MS，则等 tick 时间曲线走完再结束；
        // finished 的守卫使后续真实 load/error 或 window load 不会重复收尾。
        setTimeout(function(){ if(!finished){ done = total; maybeFinish(); } }, 3000);
    }

    track();
    // 兜底：页面 load 事件（全部资源就绪）到达时，强制把真实进度视为完成
    // 这里的匿名事件回调无参数（不使用传入的 Event）、无返回值；{once:true} 只执行一次。
    // 当某个资源在监听登记前就已加载完（可能不再触发 load），由整页 load 把计数补满；已完成或被 3 秒兜底收尾过，
    // finished 守卫会让它不再重复动作。
    window.addEventListener("load", function(){
        if(!finished){ done = total; maybeFinish(); }
    }, { once:true });
}

// 启动 hideLoader：document.readyState 还是 "loading" 说明 HTML 尚未解析完，就等 DOMContentLoaded（把 hideLoader
// 本身作为回调注册，它没有参数、不使用 Event，且靠内部状态防重入）；否则（defer 脚本通常已是 interactive）
// 立即调用，让加载层尽早开始推进。
if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", hideLoader);
}else{
    hideLoader();
}

// ===== 注册 Service Worker（离线缓存，加速二次访问） =====
// 功能：若浏览器支持，注册 /sw.js 作为 Service Worker，实现离线缓存与二次访问加速
// 注意：Cloudflare 对 /sw.js 有 4 小时边缘缓存；注册 URL 带版本号并设置 updateViaCache:none，
//       保证发布新 SW 后能绕过旧 CDN 缓存。每次 bump SW 的 CACHE_NAME 时同步更新这里的 v=。
// 补充：register 第一项是 SW 脚本 URL（当前 /sw.js?v=169，需与 sw.js 的 CACHE_NAME 代次配套）；
// 第二项 updateViaCache:"none" 表示检查/导入 SW 脚本时不走浏览器 HTTP 缓存，配合带版本号的地址，减少旧 sw.js 被缓存卡住更新。
// register 返回 Promise，这里不保存它；先探测 navigator 是否有 serviceWorker，旧浏览器或非安全上下文就跳过。
// 注意它只负责注册与触发浏览器更新检查；预缓存、清旧缓存和接管请求都在 sw.js 的 install/activate/fetch 里。
if("serviceWorker" in navigator){
// 2026-12-27：页面开着时如果发了新版，sw.js 里 skipWaiting + clients.claim 会让新 SW 立即接管；此时旧页面
// 内容仍是旧的。main.js 只在「页面加载时已有旧 SW 控制」的情况下监听 controllerchange（或 updatefound 后
// 新 SW 已 activated），在页面底部弹一条提示「网站有新版本啦」，用户点「刷新更新」才 location.reload()。
// 不自动刷新、不抢焦点、不锁滚动、不盖住公告/登录提示（z-index 10030 < 公告 10050 / 登录 10060）。
var mmSwHadController = !!navigator.serviceWorker.controller;
var mmSwToastShown = false;
function showSwUpdateToast() {
    if (mmSwToastShown || !document.body || document.getElementById("mmUpdateToast")) return;
    mmSwToastShown = true;
    var toast = document.createElement("div");
    toast.className = "mm-update-toast";
    toast.id = "mmUpdateToast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    var text = document.createElement("span");
    text.className = "mm-update-toast-text";
    text.textContent = "网站有新版本啦";
    var reloadBtn = document.createElement("button");
    reloadBtn.type = "button";
    reloadBtn.className = "mm-update-toast-btn";
    reloadBtn.textContent = "刷新更新";
    reloadBtn.addEventListener("click", function () { location.reload(); });
    var laterBtn = document.createElement("button");
    laterBtn.type = "button";
    laterBtn.className = "mm-update-toast-later";
    laterBtn.textContent = "稍后";
    laterBtn.setAttribute("aria-label", "稍后再说，关闭更新提示");
    laterBtn.addEventListener("click", function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
    });
    toast.appendChild(text);
    toast.appendChild(reloadBtn);
    toast.appendChild(laterBtn);
    document.body.appendChild(toast);
}
navigator.serviceWorker.register("/sw.js?v=169", {updateViaCache:"none"})
    .then(function(reg){
        // 只有本来就受旧 SW 控制的页面才提示更新；首次访问注册新 SW 不提示。
        if (mmSwHadController && typeof navigator.serviceWorker.addEventListener === "function") {
            navigator.serviceWorker.addEventListener("controllerchange", showSwUpdateToast);
        }
        // 兜底：某些浏览器在 updatefound 后不一定触发 controllerchange，这里在新 SW activated 时也提示。
        if (mmSwHadController && reg && typeof reg.addEventListener === "function") {
            reg.addEventListener("updatefound", function(){
                var nw = reg.installing;
                if (!nw) return;
                nw.addEventListener("statechange", function(){
                    if (nw.state === "activated") showSwUpdateToast();
                });
            });
        }
    })
    // 失败回调：参数 error 是注册失败原因，无返回值；只打印到控制台，不弹窗、不阻塞页面其它功能。
    // 常见失败：HTTP 非 localhost 不是安全上下文、浏览器禁用 Service Worker 或脚本地址错误。
    .catch(function(error){
        console.log("Service Worker 注册失败:", error);
    });
}
