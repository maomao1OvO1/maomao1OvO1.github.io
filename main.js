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

// ===== 深色模式 =====
// 主题切换按钮元素引用；页面内应存在 id 为 "theme-toggle" 的按钮
const themeBtn = document.getElementById("theme-toggle");

// 读取保存主题
// 根据 localStorage 里上次保存的主题，一进页面就套用深色模式（避免闪烁）
if(localStorage.getItem("theme") === "dark"){
    document.body.classList.add("dark-mode");
    document.documentElement.setAttribute("data-theme", "dark");
    if(themeBtn){
        themeBtn.innerHTML = "☀️";
    }
}

// 点击切换
// 功能：点一下按钮切换深色/浅色，并把选择写回 localStorage 供下次读取
// 按钮文案：深色时显示 "☀️"(点击切回浅色)；浅色时显示 "🌙"
if(themeBtn){
    themeBtn.onclick = function(){
        document.body.classList.toggle("dark-mode");
        if(document.body.classList.contains("dark-mode")){
            localStorage.setItem("theme", "dark");
            document.documentElement.setAttribute("data-theme", "dark");
            themeBtn.innerHTML = "☀️";
        }else{
            localStorage.setItem("theme", "light");
            document.documentElement.setAttribute("data-theme", "light");
            themeBtn.innerHTML = "🌙";
        }
    };
}

// ===== 头像点击彩蛋（连点10次触发） =====
// 计数器：记录用户连续点击头像的次数，满 10 次触发彩蛋动画
let easterClicks = 0;
// 头像元素引用（页面内 id 为 "avatar"）
const avatar = document.getElementById("avatar");
// 功能：连点头像 10 次触发一次彩蛋动画（利用 CSS 动画重放）
// 关键逻辑：用 void egg.offsetWidth 强制 reflow，从而让同一个动画能从头再播；
//           按时间轴依次播放大/小圆环与“shine”闪烁效果。
if(avatar){
    avatar.onclick = function(){
        easterClicks++;
        if(easterClicks < 10) return;
        easterClicks = 0;
        const egg = document.getElementById("easter-egg");
        if(egg){
            egg.classList.remove("shine");
            egg.classList.remove("circle-show");
            egg.classList.remove("small-circle-show");
            egg.style.animation = "none";
            void egg.offsetWidth;
            egg.style.animation = "easterPop 0.8s ease-out forwards";
            setTimeout(function(){
                egg.classList.add("circle-show");
                egg.classList.add("small-circle-show");
            }, 800);
            setTimeout(function(){
                egg.classList.remove("shine");
                void egg.offsetWidth;
                egg.classList.add("shine");
            }, 1000);
            setTimeout(function(){
                egg.style.animation = "easterHide 0.8s ease-out forwards";
            }, 1800);
        }
    };
}

// ===== 柔光星尘 =====
// 创建容器 div，用来承载所有漂浮粒子
const particleBox = document.createElement("div");
particleBox.id = "floating-particles";
// 生成的粒子数量
const particleCount = 12;
// 循环生成粒子：随机位置、随机尺寸、随机动画时长/延迟，让粒子分布与运动错落自然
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
var QUOTES = [
  {
    text: "空谈无益，拿代码来。",
    author: "Linus Torvalds",
    original: "Talk is cheap. Show me the code.",
    source: "https://lkml.org/lkml/2000/8/25/132"
  },
  {
    text: "我在做一个（免费的）操作系统（只是爱好，不会像 GNU 那样庞大而专业），面向 386/486 AT 兼容机。",
    author: "Linus Torvalds",
    original: "I'm doing a (free) operating system (just a hobby, won't be big and professional like gnu) for 386(486) AT clones.",
    source: "https://groups.google.com/g/comp.os.minix/c/dlNtH7RRrGA"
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
var randomIndex = Math.floor(Math.random() * QUOTES.length);
// 用 DOM 节点安全写入：textContent 分别写正文和作者，不用 innerHTML，避免将来新增数据时引入注入风险。
// 作者整体不拆行（white-space: nowrap），放不下时整个 " ——作者" 换到下一行，避免 —— 被单独挤成一行。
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
function saveNickname(){
    let name = document.getElementById("nickname").value.replace(/\s+/g, " ").trim();
    name = Array.from(name).slice(0, 24).join("");   // 与 report.js 的昵称限长保持一致
    if(name){
        localStorage.setItem("playerName", name);
        // 用 textContent 防 XSS(昵称含 <img onerror> 等不会执行)
        document.getElementById("nicknameShow").textContent = "当前玩家：" + name;
    }
}

// 自动读取昵称
// 页面加载时读取之前保存的昵称并直接显示（无需点击保存）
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
function hideLoader(){
    let loader = document.getElementById("loader");
    // 2026-12-23 重构：新版首页不再放全屏 loader，直接显示内容并进入登录门
    if(!loader){
        document.body.classList.remove("loading");
        document.body.classList.add("page-show");
        if(window.showLoginGate) window.showLoginGate();
        return;
    }
    let bar = document.querySelector(".progress-bar");
    if(!bar){ return; }

    const MIN_SHOW_MS = 1000;      // 保底展示时长(1秒)
    const startTime = Date.now();  // 记录开始时刻，用于计算时间进度
    let done = 0, total = 0, finished = false;   // 已完成资源数 / 资源总数 / 是否已结束

    // 真实资源进度：已完成的资源占全部资源的百分比；无资源时视为 100%
    function realPct(){           // 真实资源进度
        return total > 0 ? (done / total * 100) : 100;
    }
    // 时间进度：按保底时长线性推进（0 → 100%）
    function timePct(){           // 时间进度(2秒内线性)
        return Math.min(100, (Date.now() - startTime) / MIN_SHOW_MS * 100);
    }
    // 展示进度：取「真实进度」与「时间进度」二者较小，避免超前于真实加载，也不快于保底曲线
    function displayPct(){        // 二者取小: 不超前于真实, 也不快于保底曲线
        return Math.min(realPct(), timePct());
    }
    // 把当前展示进度写到进度条宽度（限制在 0~100%，且结束后不再更新）
    function render(){
        if(bar && !finished) bar.style.width = Math.max(0, Math.min(100, displayPct())) + "%";
    }
    // 检查是否满足结束条件：真实资源全部完成 且 保底时间已到
    function maybeFinish(){
        if(finished) return;
        render();
        // 真实全部完成 且 保底时间已到 → 结束
        if(total > 0 && done >= total && (Date.now() - startTime) >= MIN_SHOW_MS){
            finish();
        }
    }
    // 播放完成：进度条拉满、淡出加载层、进入主界面，并触发登录门逻辑
    function finish(){
        if(finished) return;
        finished = true;
        bar.style.width = "100%";
        loader.style.opacity = "0";
        setTimeout(function(){
            loader.style.display = "none";
            document.body.classList.remove("loading");
            document.body.classList.add("page-show");
            if(window.showLoginGate) window.showLoginGate();
        }, 300);
    }

    // 每 50ms 刷新一次(时间曲线推进, 让进度平滑)
    const tick = setInterval(function(){
        render();
        maybeFinish();
        if(finished) clearInterval(tick);
    }, 50);

    // ---- 实测: 页面加载了多少真实资源 ----
    // 统计页面内影响观感的资源：图片、样式表、外部脚本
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
            return;
        }
        const onOne = function(){ done += 1; maybeFinish(); };  // 任一资源完成回调
        const all = [...docs, ...links, ...scripts];
        all.forEach(function(el){
            if(el.complete || el.readyState === "complete"){ onOne(); return; }    // 已加载完直接计数
            el.addEventListener("load", onOne, { once:true });                     // 加载完成
            el.addEventListener("error", onOne, { once:true });                    // 加载失败也计数
        });
        // 兜底: 3 秒后仍未完成 → 强制完成(防资源卡死)
        // 2026-09-14 性能优化：原为 6 秒。慢网（国内访问 GitHub 每个资源 2~6 秒）下，
        // 等满 6 秒才显示内容，访客体感就是"网站卡住了"；缩短到 3 秒，页面先用起来，
        // 没下完的资源继续在后台加载（图片/脚本各自就绪后自己补上）。
        setTimeout(function(){ if(!finished){ done = total; maybeFinish(); } }, 3000);
    }

    track();
    // 兜底：页面 load 事件（全部资源就绪）到达时，强制把真实进度视为完成
    window.addEventListener("load", function(){
        if(!finished){ done = total; maybeFinish(); }
    }, { once:true });
}

if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", hideLoader);
}else{
    hideLoader();
}

// ===== 注册 Service Worker（离线缓存，加速二次访问） =====
// 功能：若浏览器支持，注册 /sw.js 作为 Service Worker，实现离线缓存与二次访问加速
if("serviceWorker" in navigator){
    navigator.serviceWorker.register("/sw.js")
    .catch(function(error){
        console.log("Service Worker 注册失败:", error);
    });
}
