/* ============================================================================
文件：site-icons.js ｜ 全站原创图标前端小助手（「星屑软陶徽章」）
用途：把站点程序自己写在界面里的 emoji 字符换成 assets/icons/ 下的原创 PNG，
      让 Windows / Android / iPhone 看到同一张图，不再依赖系统 emoji 字体。
谁加载：所有对外 HTML 在 </body> 前引入；带 data-auto-icons 的页面会自动增强
        硬件子页、游戏页等站点自有的动态文本；留言、公告等外部内容永不处理。
公开方法（都挂在 window.MMIcon，供 main.js / weather.js / tokens.js 等调用）：
  MMIcon.img(slug, extraClass)  返回受信任 slug 的 <img> HTML；装饰图默认 alt=""。
  MMIcon.html(text)             转义普通文字并只把已批准的 emoji 换成 img，返回安全 HTML。
  MMIcon.set(el, text[, rawTail]) 把纯文本安全写入元素（等价 textContent，但图标变 PNG）；
                                可选的第三参数 rawTail 只转义、不扫描图标，专门接昵称等用户内容。
  MMIcon.enhance(root)          把一棵 DOM 子树里残留的站点图标字符原地换成 img。
  MMIcon.auto()                  enhance + MutationObserver，适合没有用户输入的页面。
  window.alert(...)             全部改为页内 MMDialog 队列（同步返回 undefined，不阻塞）；
  MMDialog.alert/confirm/prompt/choice/isOpen  全站唯一页内弹窗层（alert 返回 Promise<void>，
                                 confirm Promise<boolean>，prompt Promise<string|null>；不用原生 confirm/prompt）。
设计注意：
  1. 棋子 ♟、⚫、⚪ 是游戏规则符号，故意不放进运行时 MAP；只有明确入口 HTML 才换徽章。
  2. 不扫描公告、提示/留言里的用户文字；data-mm-keep 子树即使开了 auto 也会跳过。
  3. 新增图标时同时更新 MAP 与 assets/icons/，并递增引用页的 ?v= 与 sw.js 缓存版本。
  4. 全站只有 MMDialog 这一套弹窗：alert/confirm/prompt 都进入同一 .mm-icon-alert 卡片、同一队列；
     打开时 html/body 加 mm-dialog-open 并派发 mm-dialog-open 事件，关闭时移除并派发 mm-dialog-close，
     游戏页据此暂停循环/定时器/AI；不再直接调用原生 confirm/prompt（各调用点改 await MMDialog.*）。
============================================================================ */
/* ----------------------------------------------------------------------------
   【2026-12-27 补充：MMIcon 的安全边界与运行机制（给新手的导读）】
   ── 它怎样被加载、什么时候生效 ──
   各页面用普通 script 标签同步加载本文件（当前地址都是 /site-icons.js?v=2，?v=1 与 sw.js 的
   CORE_ASSETS 条目一致），不是 ES Module，也不依赖第三方库。脚本执行到最后会看两个标记：
   根元素上的 data-mm-auto-icons，或引用本文件的 script 标签自身的 data-auto-icons。
   带标记的页面（多数硬件测试子页、部分游戏页、tts-web、solar-system 等）会自动调用 auto()：
   先扫描已有文字，再用 MutationObserver（浏览器提供的 DOM 变更监听器）把之后由页面脚本
   写入的站点 emoji 也换成 PNG；没带标记的页面只提供 MMIcon 与 alert 包装，由调用方自己用。
   ── 安全边界：只允许“固定白名单图标 + 已转义文本”，它不是通用 HTML 清洗器 ──
   1) 图标地址只来自常量 ROOT_ICON（同源 /assets/icons/）+ cleanSlug() 校验过的 slug + ".png"。
      cleanSlug 只接受以 icon- 开头、后面全是小写字母/数字/连字符的名字，其它输入直接抛错。
      所以 slug 里塞不进斜杠、点号、引号、尖括号、空格、查询串或外部域名；换图只能换同源的 PNG。
   2) 所有进入 HTML 字符串的普通文字都先经过 escapeHtml()：& < > " ' 五个字符逐个转成实体。
      html() 只把 EMOJI_RE 命中的“已批准 emoji”换成 img() 生成的固定 img 标签，其余片段全部转义；
      调用方文字里即使写着 img 标签、脚本字样或带事件的属性，也只会被当作普通字符显示。
   3) set(el, value, rawTail) 的 value 走 html()；可选第三参 rawTail 只走 escapeHtml()、不扫描图标，
      专门接昵称等用户内容，避免把用户输入里的 emoji 也换成站点图标；两条路径都不解析原始 HTML。
   4) enhance 系列不拼 innerHTML：只读取 DOM 文本节点（nodeType === 3），用 createTextNode 与
      createElement("img") 重建节点，再 replaceChild 换回文档，完全不重新解析任何 HTML 文本。
      同时 SKIP 选择器范围内的内容（脚本、样式、输入控件、代码块、公告、data-mm-keep 子树）一律跳过，
      所以外部内容、表单值、代码示例不会被换图。data-auto-icons 只处理文本节点也是为了这一点：
      它只改“看得见的文字节点”，不碰元素属性、事件处理函数、控件 value 或 HTML 字符串，
      不引入新的 HTML 解析入口，也就不会把用户内容变成标记。
   5) 含已批准图标的 alert 会改走页内提示层：标题/按钮用 textContent 写入，正文用 html(item.text) 写入，
      仍是“仅白名单图标可成为元素、其余文字被转义”的同一条规则，不执行调用方文字里的任何标签。
   6) 当前仓库没有给页面统一下发 Content-Security-Policy（CSP，告诉浏览器允许从哪些来源加载资源的
      安全策略）。本文件按兼容严格 CSP 的方式写：只请求同源图片、不生成 data: 或外域图片地址、
      不拼内联事件属性（如 onerror/onclick）、不调用 eval/new Function；如果以后加 CSP，
      img-src 里包含 'self' 即可继续显示图标。注意这些边界只覆盖“本文件负责把文字变成图标的入口”，
      并不替其它脚本直接写 innerHTML 的内容兜底；外部文字也不要经由本文件之外的手工字符串拼接进入 HTML。
   ── 术语 ──
   slug：图标的花名/短名，例如 icon-theme-sun 对应 /assets/icons/icon-theme-sun.png
         （112 枚原创图标全部列在 sw.js 的 CORE_ASSETS 里，离线也可显示）。
   RegExp 的 g 标志：全局查找，exec/test 会推进 lastIndex，需要重置才能从头再查；
   u 标志：Unicode 码点模式，代理对与组合 emoji 不会被拆成半个字符。
   MutationObserver：监听 DOM 变化的浏览器接口；本文件监听 childList（子节点增删）、
   subtree（所有后代）与 characterData（文字内容被改写）三类记录，记录由下面的自动回调逐条处理。
   ============================================================================ */
(function () {
    'use strict';
    var ROOT_ICON = '/assets/icons/';
    // 精确匹配原始字符（含/不含变体选择符），长序列排在正则前面，避免把组合天气拆坏。
    // MAP：已批准 emoji 字符 → 图标 slug 的白名单映射表（只有这里的键会被换成 PNG）。
    // 左边是界面源码里写的 emoji 原始字符，右边是 assets/icons/ 下的 PNG 文件名（不含扩展名）。
    // 同一个图标常列出多种写法：例如 "🎙️"（带 U+FE0F 变体选择符）与 "🎙"（不带）各占一行，
    // 保证不同系统、不同文本来源写出的 emoji 都能命中；棋子 ♟、⚫、⚪ 等游戏规则符号故意不在表内。
    // 新增图标时：这里加映射、assets/icons/ 放同名 PNG、同步 sw.js 预缓存清单与引用页的 ?v=。
    var MAP = {
        "🗼": "icon-feature-tower",
        "🧰": "icon-feature-toolbox",
        "🪐": "icon-feature-planet",
        "🎙️": "icon-feature-voice",
        "🎙": "icon-feature-voice",
        "🎤": "icon-feature-voice",
        "🧪": "icon-feature-lab",
        "🏠": "icon-feature-home",
        "🔢": "icon-game-guess",
        "⌨️": "icon-game-typing",
        "⌨": "icon-game-typing",
        "🎹": "icon-game-typing",
        "🧩": "icon-game-merge",
        "🐍": "icon-game-snake",
        "🐟": "icon-game-fish",
        "♟️": "icon-game-chess",
        "🎮": "icon-game-gamepad",
        "📷": "icon-media-camera",
        "🎬": "icon-media-clapper",
        "🎵": "icon-media-music",
        "🔊": "icon-hw-audio",
        "🔦": "icon-hw-flashlight",
        "🧭": "icon-hw-sensors",
        "👆": "icon-hw-touch",
        "📳": "icon-hw-vibration",
        "📱": "icon-hw-vibration",
        "🖥️": "icon-hw-screen",
        "🖥": "icon-hw-screen",
        "📺": "icon-hw-screen",
        "🌐": "icon-hw-network",
        "🌍": "icon-hw-network",
        "⚡": "icon-hw-speed",
        "🔋": "icon-hw-battery",
        "🔒": "icon-privacy-lock",
        "🔐": "icon-privacy-lock",
        "🌤": "icon-tool-weather",
        "⛅": "icon-tool-weather",
        "🔑": "icon-tool-api-key",
        "👥": "icon-stat-visitors",
        "🔄": "icon-ui-refresh",
        "☀️": "icon-theme-sun",
        "☀": "icon-theme-sun",
        "🔆": "icon-theme-sun",
        "🌙": "icon-theme-moon",
        "💬": "icon-ui-message",
        "🏆": "icon-rank-trophy",
        "🥇": "icon-rank-medal-gold",
        "🥈": "icon-rank-medal-silver",
        "🥉": "icon-rank-medal-bronze",
        "🏅": "icon-rank-medal-generic",
        "👑": "icon-rank-crown",
        "👤": "icon-account-user",
        "📩": "icon-mail-envelope",
        "📨": "icon-mail-envelope",
        "🎛️": "icon-ui-sliders",
        "🎛": "icon-ui-sliders",
        "🎚️": "icon-ui-sliders",
        "🎚": "icon-ui-sliders",
        "♻️": "icon-ui-recycle",
        "♻": "icon-ui-recycle",
        "📥": "icon-ui-download",
        "⬇️": "icon-ui-download",
        "⬇": "icon-ui-download",
        "⚙️": "icon-ui-settings",
        "⚙": "icon-ui-settings",
        "🔧": "icon-ui-wrench",
        "🛠️": "icon-ui-wrench",
        "🛠": "icon-ui-wrench",
        "🚧": "icon-ui-wrench",
        "🔎": "icon-ui-search",
        "🔍": "icon-ui-search",
        "🧐": "icon-ui-search",
        "📋": "icon-ui-clipboard",
        "➕": "icon-ui-clipboard",
        "🧹": "icon-ui-broom",
        "🗑️": "icon-ui-broom",
        "🗑": "icon-ui-broom",
        "🚀": "icon-ui-rocket",
        "🔔": "icon-ui-bell",
        "🔌": "icon-ui-plug",
        "📁": "icon-ui-folder",
        "🔗": "icon-ui-link",
        "⏱️": "icon-ui-stopwatch",
        "⏱": "icon-ui-stopwatch",
        "⛶": "icon-ui-fullscreen",
        "▶️": "icon-ui-play",
        "▶": "icon-ui-play",
        "⏸️": "icon-ui-pause",
        "⏸": "icon-ui-pause",
        "🔓": "icon-privacy-unlock",
        "❓": "icon-ui-help",
        "🖱️": "icon-ui-mouse",
        "🖱": "icon-ui-mouse",
        "📈": "icon-hw-waveform",
        "📊": "icon-hw-stats",
        "💾": "icon-hw-storage",
        "💽": "icon-hw-storage",
        "🧠": "icon-hw-cpu",
        "🧵": "icon-hw-thread",
        "🎨": "icon-hw-palette",
        "🎞️": "icon-hw-film",
        "🎞": "icon-hw-film",
        "📐": "icon-hw-measure",
        "🧬": "icon-privacy-dna",
        "📡": "icon-hw-latency",
        "📶": "icon-hw-wireless",
        "☁️": "icon-weather-cloud",
        "☁": "icon-weather-cloud",
        "🌫️": "icon-weather-fog",
        "🌫": "icon-weather-fog",
        "🌧️": "icon-weather-rain",
        "🌧": "icon-weather-rain",
        "🌦️": "icon-weather-drizzle",
        "🌦": "icon-weather-drizzle",
        "❄️": "icon-weather-snow",
        "❄": "icon-weather-snow",
        "🌨️": "icon-weather-snow",
        "🌨": "icon-weather-snow",
        "⛈️": "icon-weather-storm",
        "⛈": "icon-weather-storm",
        "⛈⚡": "icon-weather-storm",
        "🧊": "icon-weather-ice",
        "🌡️": "icon-weather-temperature",
        "🌡": "icon-weather-temperature",
        "💧": "icon-weather-humidity",
        "📍": "icon-ui-location",
        "🤖": "icon-ui-robot",
        "🔥": "icon-ui-flame",
        "🎯": "icon-ui-target",
        "🏳️": "icon-ui-flag",
        "🏳": "icon-ui-flag",
        "❤️": "icon-ui-heart",
        "❤": "icon-ui-heart",
        "🙏": "icon-ui-heart",
        "😊": "icon-mood-smile",
        "😢": "icon-mood-sad",
        "😵": "icon-mood-dizzy",
        "😋": "icon-mood-yummy",
        "☕": "icon-drink-coffee",
        "🍵": "icon-drink-tea",
        "🎉": "icon-status-celebrate",
        "🤝": "icon-status-handshake",
        "⚠️": "icon-status-warning",
        "⚠": "icon-status-warning",
        "🚨": "icon-status-warning",
        "✅": "icon-status-success",
        "❌": "icon-status-error",
        "ℹ️": "icon-status-info",
        "ℹ": "icon-status-info",
        "⏳": "icon-status-loading",
        "⏹️": "icon-status-stop",
        "⏹": "icon-status-stop",
        "🛑": "icon-status-stop",
        "🟢": "icon-status-dot-green",
        "🔴": "icon-status-dot-red",
        "🟡": "icon-status-dot-yellow",
        "🟠": "icon-status-dot-orange",
        "🍯": "icon-tool-honeypot",
        "🗂️": "icon-ui-index",
        "🗂": "icon-ui-index",
        "📇": "icon-ui-index",
    };
    // KEYS 把 MAP 的键按字符串长度从长到短排序（按 UTF-16 码元数，不是显示宽度），
    // 让组合序列优先匹配：例如 "⛈⚡" 必须排在 "⛈" 前面，否则永远只换掉前半段。
    // 长度相同时保持对象原有键顺序；第 1) 条边界所说的“白名单”指 MAP 的键与受校验的 slug 值。
    var KEYS = Object.keys(MAP).sort(function (a, b) { return b.length - a.length; });
    // EMOJI_RE 由 KEYS 拼成一个大正则：g = 全局查找，u = Unicode 码点模式（代理对不会被拆开）。
    // 构造前每个键先用 replace(/[.*+?^${}()|[\]\\]/g, '\\$&') 把正则元字符转义（反斜杠加 $& 回填原字符），
    // 再按长度顺序用 | 连接；这样将来即使有普通标点做键，也不会破坏正则结构。
    // 注意 EMOJI_RE 是带 g 的共享正则对象：所有使用者（html/hasMapped/enhanceTextNode）都要先
    // 把 lastIndex 归零，用完（尤其 test 之后）也归零，避免上一次扫描停在半路导致下一次漏换图标。
    var EMOJI_RE = new RegExp(KEYS.map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|'), 'gu');
    // 这些标签或容器里的字符不是“站点图标”：代码/输入控件/外部公告与用户内容全部跳过。
    // 逐段看：script/style/noscript 是代码与不可见文本；textarea/select/option 是表单控件，不能改动其文字；
    // title 是文档标题；code/pre 是代码示例；.mm-announcement 与 .mm-ann-modal-backdrop 是公告栏/公告弹窗（外部数据）；
    // [data-mm-keep] 是页面自己标注“这块保持原样”的子树。hit 按 closest() 判断，命中任一祖先也算跳过。
    var SKIP = 'script,style,noscript,textarea,title,option,select,code,pre,.mm-announcement,.mm-ann-modal-backdrop,[data-mm-keep]';

    // 把任意值转成字符串并把 HTML 敏感字符换成实体（先换 &，避免后面生成的 &lt; 再被二次转义）。
    // 参数 value：任意值（数字、字符串、接口文本等）；返回：可安全放进 innerHTML 的纯文字片段。
    // 单独调用时 null/undefined 会变成字符串 "null"/"undefined"；html() 已在入口处把空值处理成空串。
    function escapeHtml(value) {
        return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // 校验图标 slug（白名单）：必须匹配 /^icon-[a-z0-9-]+$/，即 icon- 开头、后面只允许小写字母、数字、连字符。
    // 参数 slug：调用方想加载的图标名；返回：原样返回合法的 slug（不做大小写或拼写修正）；
    // 非法输入（空、大写、下划线、斜杠、点号、空格、其它语言字符等）抛 Error("MMIcon: 非法图标名")。
    // img() 与 iconNode() 在拼 src 前都会先调用它；一旦抛错就不会产生图片地址或发出请求。
    // 它是“命名规则白名单”，不是从 MAP 的 value 动态反查；新增图标时要保证 slug 符合此规则并同步放 PNG。
    function cleanSlug(slug) {
        if (!/^icon-[a-z0-9-]+$/.test(String(slug || ''))) throw new Error('MMIcon: 非法图标名');
        return slug;
    }

    /** 返回可直接嵌入 HTML 的原创图标；图标是装饰层，文字标签由原页面保留。 */
    // 参数：slug 经 cleanSlug 校验的图标名；extraClass 可选，追加到 class 属性的额外类名（调用方保证是内部常量，
    // 不要传外部输入——它会被原样拼进 HTML 属性）。返回：一段只含同源 img 的 HTML 字符串。
    // 属性含义：class="mm-emoji-icon"（尺寸/对齐样式）；src=ROOT_ICON+slug+".png"；alt="" 与 aria-hidden="true"
    // 表示装饰图不读给读屏器（语义由旁边保留的文字承担）；draggable="false" 防误拖；decoding="async" 不阻塞解码。
    // 无副作用、不发请求；被 main.js、site-shell.js（主题按钮）等直接调用，也供 html() 使用时拼接。
    function img(slug, extraClass) {
        var cls = 'mm-emoji-icon' + (extraClass ? ' ' + extraClass : '');
        return '<img class="' + cls + '" src="' + ROOT_ICON + cleanSlug(slug) + '.png" alt="" aria-hidden="true" draggable="false" decoding="async">';
    }

    /** 安全地把普通文字中的已批准 emoji 换成 img；其余字符全部 HTML 转义，动态邮箱/分数等不会被当标签。 */
    // 参数 value：要显示的文字（任意值；null/undefined 当作空串）；返回：可赋给 innerHTML 的安全 HTML 字符串。
    // 流程：把文字按 EMOJI_RE 的命中位置切片——命中前的普通片段用 escapeHtml() 转义，命中项换成 img(MAP[命中])，
    // 最后把剩余尾巴也转义；因此除白名单 img 外不会有任何标签或属性来自 value。
    // 副作用：临时使用共享正则 EMOJI_RE（入口先 lastIndex=0）；不修改 value、不读 DOM、不发请求。
    // 调用方：set()、alert 提示层的正文、login.js 的提示图标等；需要写元素时优先用 set()。
    function html(value) {
        var text = value == null ? '' : String(value), out = '', last = 0, m;
        EMOJI_RE.lastIndex = 0;
        while ((m = EMOJI_RE.exec(text)) !== null) {
            out += escapeHtml(text.slice(last, m.index)) + img(MAP[m[0]]);
            last = m.index + m[0].length;
        }
        return out + escapeHtml(text.slice(last));
    }

    // 判断一段文字里是否至少有一个已批准图标（用于决定 alert 走原生还是页内提示层、enhance 是否要处理该文本节点）。
    // 参数 text：任意值会先 String()；返回布尔值。副作用：共享正则 EMOJI_RE 的 test() 带 g 会推进 lastIndex，
    // 所以调用前后都设为 0，保证下一次 exec/test 从头开始、不会漏掉开头的图标。也被导出为 MMIcon.has。
    function hasMapped(text) {
        EMOJI_RE.lastIndex = 0;
        var hit = EMOJI_RE.test(String(text));
        EMOJI_RE.lastIndex = 0;
        return hit;
    }

    /** 安全的纯文字写入入口：不解析调用方文字里的 HTML，只插入白名单图标节点。
     *  第三参数 rawTail 给动态用户内容留出口：只转义不换图，昵称里即使写图标字符也原样保留。 */
    // 参数：el 目标元素（可为空，空则原样返回而不报错）；value 主体文字（走 html()：转义 + 换已批准图标）；
    // rawTail 可选尾部文字（只 escapeHtml()、不换图标，专门接昵称等用户可控内容）。
    // 返回：el 本身，方便链式使用；el 为空时返回该空值。
    // 副作用：给 el.innerHTML 赋“由本文件生成的安全字符串”（value 已转义、rawTail 已转义、只有固定 img 标签）；
    // 不触碰外层属性与事件。调用方：weather.js（地点/天气）、tokens.js（查询状态/余额/错误）、
    // js/home/07-td-update-button.js 等；想保留纯 textContent 行为又想让图标变 PNG 时用它。
    function set(el, value, rawTail) {
        if (!el) return el;
        el.innerHTML = html(value) + (rawTail == null ? '' : escapeHtml(rawTail));
        return el;
    }

    // 创建一个未挂载的图标 img 元素（DOM 版 img()）：参数 slug 同 img() 经 cleanSlug 校验；
    // 返回新建的 HTMLImageElement，属性与 img() 的字符串版本一致（mm-emoji-icon、alt 空、aria-hidden、async、不可拖）。
    // 副作用：只创建节点，插入文档后浏览器才会按同源 src 加载图片（可能命中 Service Worker 缓存）。
    // 被 enhanceTextNode() 使用；enhance 系列全程用 DOM 节点而非 innerHTML，避免重新解析 HTML。
    function iconNode(slug) {
        var node = document.createElement('img');
        node.className = 'mm-emoji-icon';
        node.src = ROOT_ICON + cleanSlug(slug) + '.png';
        node.alt = '';
        node.setAttribute('aria-hidden', 'true');
        node.setAttribute('decoding', 'async');
        node.setAttribute('draggable', 'false');
        return node;
    }

    // 处理单个 DOM 文本节点：把它里面的已批准 emoji 原地替换成图标 img，其余文字原样保留。
    // 参数 node：应当是文本节点（nodeType === 3），其它类型直接返回；无返回值。
    // 早退条件：不是文本节点 / 文字为空 / 不含已批准图标 / 没有父元素 / 父元素命中 SKIP（含祖先）。
    // 重建方式：用 DocumentFragment 按命中位置切分——普通片段 createTextNode、命中项 iconNode(MAP[命中])，
    // 最后用 node.parentNode.replaceChild(frag, node) 一次性替换（原文本节点被拆成若干文本与 img 兄弟节点）。
    // 为什么这样安全：这里从不对 node.nodeValue 做 HTML 解析，只创建文本节点与固定属性的 img；
    // 被替换后的文本节点不再包含可匹配 emoji，因此不会反复命中；SKIP 子树里的内容保持原字符不动。
    function enhanceTextNode(node) {
        if (!node || node.nodeType !== 3) return;
        var text = node.nodeValue;
        if (!text || !hasMapped(text)) return;
        var parent = node.parentElement;
        if (!parent || (parent.closest && parent.closest(SKIP))) return;
        var frag = document.createDocumentFragment(), last = 0, m;
        EMOJI_RE.lastIndex = 0;
        while ((m = EMOJI_RE.exec(text)) !== null) {
            if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
            frag.appendChild(iconNode(MAP[m[0]]));
            last = m.index + m[0].length;
        }
        if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
        node.parentNode.replaceChild(frag, node);
    }

    /** 只增强传入子树；TreeWalker 先收集旧文本节点再替换，避免边遍历边改丢失节点。 */
    // 参数 root：可为文本节点、元素、Document 或 DocumentFragment；返回原 root（无法处理时也原样返回）。
    // 早退：空值、其它节点类型（注释/属性等）、或元素本身位于 SKIP 子树（含祖先）时不做任何改动。
    // TreeWalker(root, NodeFilter.SHOW_TEXT, null) 只遍历文本节点；第一遍先按文档顺序收集“不在 SKIP 内”的文本节点到 list，
    // 第二遍再逐个 enhanceTextNode()。为什么先收集：替换文本节点会拆散/移走原节点，边走边改容易跳过紧邻的下一段文字。
    function enhance(root) {
        if (!root) return root;
        if (root.nodeType === 3) { enhanceTextNode(root); return root; }
        if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return root;
        if (root.nodeType === 1 && root.closest && root.closest(SKIP)) return root;
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), list = [], i;
        while (walker.nextNode()) {
            var n = walker.currentNode, p = n.parentElement;
            if (p && !(p.closest && p.closest(SKIP))) list.push(n);
        }
        for (i = 0; i < list.length; i++) enhanceTextNode(list[i]);
        return root;
    }

    /** 仅给站点自有页面开启：新写入的状态/按钮文字也会自动换图，外部容器由 SKIP 排除。 */
    // 无参数；返回创建的 MutationObserver；document.body 尚不存在时返回 null；浏览器不支持 MutationObserver 时
    // 只完成一次 enhance 后返回 null（旧浏览器文字照常显示，只是不自动换图，属渐进增强）。
    // 流程：① 先 enhance(document.body) 处理加载时已有的文字；② 开始观察 body 的子树：childList（新增/移除子节点，
    // 这里只处理 addedNodes）、subtree（深层后代）、characterData（脚本改了文字，如按钮文案/分数）。
    // 回调逐条记录处理：characterData → 直接 enhanceTextNode(改动的文本节点)；新增的文本节点 → enhanceTextNode；
    // 新增的元素节点若自身已是 mm-emoji-icon（图标 img）就跳过，否则 enhance(该元素) 递归处理其文字（内部仍按 SKIP 过滤）。
    // 只处理新增/改写的文字：不监听属性、不碰被移除的节点、不主动断开（生命周期随页面）。
    // 为什么不会死循环：图标是空 img（没有文字），替换后的文本节点也不再有可匹配 emoji，observer 不会因自身替换而重复工作。
    // 被脚本末尾的 data 标记条件调用；也导出为 MMIcon.auto 供站点自有页面手动开启（不要对含大量用户输入的容器随意开启）。
    function auto() {
        var target = document.body;
        if (!target) return null;
        enhance(target);
        if (typeof MutationObserver === 'undefined') return null;
        var observer = new MutationObserver(function (records) {
            for (var i = 0; i < records.length; i++) {
                var r = records[i];
                if (r.type === 'characterData') { enhanceTextNode(r.target); continue; }
                for (var j = 0; j < r.addedNodes.length; j++) {
                    var added = r.addedNodes[j];
                    if (!added || added.nodeType === 3) enhanceTextNode(added);
                    else if (added.nodeType === 1 && !(added.classList && added.classList.contains('mm-emoji-icon'))) enhance(added);
                }
            }
        });
        observer.observe(target, { childList: true, subtree: true, characterData: true });
        return observer;
    }

    // ------------------------------------------------------------------------
    // 全站统一页内弹窗层 MMDialog（唯一一套）：alert / confirm / prompt / choice 都复用
    // 现有 .mm-icon-alert 卡片与遮罩。window.alert 全部进页内队列（同步返回 undefined）；
    // 原生 confirm / prompt 不再提供/覆盖，调用点必须迁移为 await MMDialog.confirm/prompt。
    // 同一时刻只显示一个弹窗，其余按 FIFO 排队；关闭后恢复打开前的焦点。
    // 打开时在 html 与 body 上加 mm-dialog-open（锁定滚动/指针背景），并派发 mm-dialog-open；
    // 关闭时移除并派发 mm-dialog-close；游戏页监听这两个事件暂停/恢复循环、计时器与 AI。
    // ------------------------------------------------------------------------
    var dialogQueue = [], dialogState = null, dialogSeq = 0;
    var DIALOG_TITLES = { alert: '提示', confirm: '请确认', prompt: '请输入', choice: '请选择' };

    function dialogEvent(name, detail) {
        var ev = null;
        try { ev = new CustomEvent(name, { detail: detail }); }
        catch (e) { try { ev = document.createEvent('CustomEvent'); ev.initCustomEvent(name, false, false, detail); } catch (e2) { ev = null; } }
        if (!ev) return;
        try { document.dispatchEvent(ev); } catch (e) {}
        try { window.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {}
    }
    function dialogClass(open) {
        if (open) {
            document.documentElement.classList.add('mm-dialog-open');
            if (document.body) document.body.classList.add('mm-dialog-open');
        } else {
            document.documentElement.classList.remove('mm-dialog-open');
            if (document.body) document.body.classList.remove('mm-dialog-open');
        }
    }
    function dialogFocusable(card) {
        var list = card.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])');
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var el = list[i];
            if (el.getClientRects && el.getClientRects().length) out.push(el);
        }
        return out;
    }
    // 关闭当前弹窗：先清理状态/DOM/监听，再结算 Promise、归还焦点、按队列显示下一条。
    // cancelled=true 表示 Esc/遮罩/关闭按钮/取消；confirm→false，prompt/choice→null，alert→undefined。
    function closeDialog(result, cancelled) {
        if (!dialogState) return;
        var st = dialogState;
        dialogState = null;
        document.removeEventListener('keydown', st.onDocKey, true);
        if (st.backdrop.parentNode) st.backdrop.parentNode.removeChild(st.backdrop);
        var item = st.item;
        var resolved = undefined;
        if (item.type === 'confirm') resolved = !cancelled && result !== false;
        else if (item.type === 'prompt' || item.type === 'choice') resolved = cancelled ? null : result;
        else resolved = undefined;
        try { if (item.resolve) item.resolve(resolved); } catch (e) { setTimeout(function () { throw e; }, 0); }
        if (st.opener && st.opener.focus && st.opener.isConnected !== false) {
            try { st.opener.focus(); } catch (e) {}
        }
        dialogClass(dialogQueue.length > 0);
        dialogEvent('mm-dialog-close', { type: item.type });
        if (dialogQueue.length) showNextDialog();
    }
    function showNextDialog() {
        if (dialogState || !dialogQueue.length) return;
        var item = dialogQueue.shift();
        var opts = item.options || {};
        var type = item.type;
        var opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
        dialogClass(true);
        var backdrop = document.createElement('div');
        backdrop.className = 'mm-icon-alert-backdrop mm-fade-in';
        var card = document.createElement('div');
        card.className = 'mm-icon-alert mm-icon-alert--' + type;
        card.setAttribute('role', 'alertdialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('tabindex', '-1');
        dialogSeq += 1;
        var titleId = 'mmDialogTitle' + dialogSeq, textId = 'mmDialogText' + dialogSeq;
        card.setAttribute('aria-labelledby', titleId); card.setAttribute('aria-describedby', textId);
        var closeBtn = document.createElement('button');
        closeBtn.type = 'button'; closeBtn.className = 'mm-icon-alert-close'; closeBtn.setAttribute('aria-label', '关闭');
        closeBtn.textContent = '×';
        closeBtn.addEventListener('click', function () { closeDialog(null, true); });
        var title = document.createElement('h2'); title.className = 'mm-icon-alert-title'; title.id = titleId;
        title.textContent = opts.title != null ? String(opts.title) : DIALOG_TITLES[type];
        var body = document.createElement('div'); body.className = 'mm-icon-alert-text'; body.id = textId;
        body.innerHTML = html(item.text);
        card.appendChild(closeBtn); card.appendChild(title); card.appendChild(body);

        var actions = document.createElement('div');
        actions.className = 'mm-icon-alert-actions';
        var ok = null, cancel = null, input = null, error = null;
        function cancelDialog() { closeDialog(null, true); }

        if (type === 'prompt') {
            var field = document.createElement('div'); field.className = 'mm-icon-alert-field';
            var inputId = 'mmDialogInput' + dialogSeq;
            if (opts.label != null) {
                var lab = document.createElement('label'); lab.className = 'mm-icon-alert-label'; lab.htmlFor = inputId; lab.textContent = String(opts.label);
                field.appendChild(lab);
            }
            input = document.createElement('input');
            input.type = 'text'; input.className = 'mm-icon-alert-input'; input.id = inputId; input.autocomplete = 'off';
            if (opts.placeholder != null) input.placeholder = String(opts.placeholder);
            if (opts.value != null) input.value = String(opts.value);
            else if (opts.defaultValue != null) input.value = String(opts.defaultValue);
            if (opts.inputMode) input.setAttribute('inputmode', String(opts.inputMode));
            if (opts.maxLength != null) input.maxLength = Number(opts.maxLength) || 0;
            error = document.createElement('p'); error.className = 'mm-icon-alert-error'; error.setAttribute('role', 'alert'); error.hidden = true;
            field.appendChild(input); field.appendChild(error); card.appendChild(field);
            input.addEventListener('input', function () { if (error) { error.hidden = true; error.textContent = ''; } input.removeAttribute('aria-invalid'); });
        } else if (type === 'choice') {
            var choices = Array.isArray(opts.choices) ? opts.choices : [];
            var choiceWrap = document.createElement('div'); choiceWrap.className = 'mm-icon-alert-choices';
            choices.forEach(function (c) {
                var b = document.createElement('button'); b.type = 'button'; b.className = 'mm-icon-alert-choice';
                if (c && c.icon) { try { b.innerHTML = img(String(c.icon)) + ' '; } catch (e) {} }
                if (c && c.glyph != null) {
                    var g = document.createElement('span'); g.className = 'mm-icon-alert-choice-glyph' + (c.glyphClass ? ' ' + String(c.glyphClass) : ''); g.setAttribute('aria-hidden', 'true'); g.textContent = String(c.glyph); b.appendChild(g);
                }
                var l = document.createElement('span'); l.className = 'mm-icon-alert-choice-label'; l.textContent = c && c.label != null ? String(c.label) : String(c && c.value != null ? c.value : ''); b.appendChild(l);
                b.addEventListener('click', function () { closeDialog(c && c.value != null ? String(c.value) : '', false); });
                choiceWrap.appendChild(b);
            });
            card.appendChild(choiceWrap);
        }

        if (type === 'alert') {
            actions.classList.add('mm-icon-alert-actions--single');
            ok = document.createElement('button'); ok.type = 'button'; ok.className = 'mm-icon-alert-ok'; ok.textContent = opts.okText != null ? String(opts.okText) : '知道了';
            ok.addEventListener('click', function () { closeDialog(undefined, false); });
            actions.appendChild(ok);
        } else {
            cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'mm-icon-alert-cancel';
            cancel.textContent = opts.cancelText != null ? String(opts.cancelText) : '取消';
            cancel.addEventListener('click', cancelDialog);
            actions.appendChild(cancel);
            if (type === 'confirm' || type === 'prompt') {
                ok = document.createElement('button'); ok.type = 'button'; ok.className = 'mm-icon-alert-ok';
                if (type === 'confirm' && opts.tone === 'danger') ok.classList.add('mm-icon-alert-ok--danger');
                ok.textContent = opts.okText != null ? String(opts.okText) : '确定';
                if (type === 'confirm') ok.addEventListener('click', function () { closeDialog(true, false); });
                else ok.addEventListener('click', submitPrompt);
                actions.appendChild(ok);
            }
        }
        card.appendChild(actions);
        backdrop.appendChild(card); document.body.appendChild(backdrop);

        function submitPrompt() {
            if (!dialogState || dialogState.card !== card) return;
            var value = input.value;
            var check = true;
            if (opts.validate != null) {
                try { check = typeof opts.validate === 'function' ? opts.validate(value) : opts.validate; }
                catch (e) { check = (e && e.message) ? e.message : '输入无效'; }
            }
            if (check && typeof check.then === 'function') {
                check.then(function (r) {
                    if (!dialogState || dialogState.card !== card) return;
                    if (r === true || r === undefined || r === null) closeDialog(value, false);
                    else showPromptError(r === false ? '输入无效' : String(r));
                }, function (e) { if (dialogState && dialogState.card === card) showPromptError((e && e.message) ? e.message : '输入无效'); });
                return;
            }
            if (check === true || check === undefined || check === null) closeDialog(value, false);
            else showPromptError(check === false ? '输入无效' : String(check));
        }
        function showPromptError(msg) {
            if (!error) return;
            error.textContent = msg;
            error.hidden = false;
            if (input) { input.setAttribute('aria-invalid', 'true'); try { input.focus(); } catch (e) {} }
        }

        var onDocKey = function (e) {
            if (!dialogState || dialogState.card !== card) return;
            if (!card.contains(e.target)) {
                // 焦点还没落到弹窗内（例如刚打开）或跑到背景：拦截按键，防止背景快捷键触发。
                e.preventDefault(); e.stopPropagation();
                if (e.key === 'Escape') closeDialog(null, true);
            }
        };
        var onCardKey = function (e) {
            if (!dialogState || dialogState.card !== card) return;
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDialog(null, true); return; }
            if (e.key === 'Tab') {
                var list = dialogFocusable(card);
                if (!list.length) { e.preventDefault(); e.stopPropagation(); try { card.focus(); } catch (x) {} return; }
                var idx = list.indexOf(document.activeElement);
                var next = e.shiftKey ? (idx <= 0 ? list.length - 1 : idx - 1) : (idx < 0 || idx === list.length - 1 ? 0 : idx + 1);
                e.preventDefault(); e.stopPropagation();
                try { list[next].focus(); } catch (x) {}
                return;
            }
            if (type === 'prompt' && e.key === 'Enter' && e.target === input) {
                e.preventDefault(); e.stopPropagation(); submitPrompt(); return;
            }
            // 弹窗内的按键不再冒泡到页面的 document/window 快捷键（输入框已先收到字符）。
            e.stopPropagation();
        };
        backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeDialog(null, true); });
        card.addEventListener('keydown', onCardKey);
        document.addEventListener('keydown', onDocKey, true);
        dialogState = { item: item, backdrop: backdrop, card: card, opener: opener, onDocKey: onDocKey };

        var focusTarget = ok || cancel || card;
        if (type === 'confirm' && opts.tone === 'danger') focusTarget = cancel || card;
        if (type === 'prompt') focusTarget = input || card;
        if (type === 'choice') focusTarget = card.querySelector('.mm-icon-alert-choice') || cancel || card;
        setTimeout(function () {
            if (!dialogState || dialogState.card !== card) return;
            try { focusTarget.focus(); if (type === 'prompt' && input && opts.select !== false) input.select(); } catch (e) {}
        }, 30);
        dialogEvent('mm-dialog-open', { type: type });
    }
    // 入队并尝试显示：resolve 为空时用于 window.alert（不返回 Promise）。
    function enqueueDialog(type, message, options, resolve) {
        dialogQueue.push({ type: type, text: message == null ? '' : String(message), options: options || {}, resolve: resolve || null });
        showNextDialog();
    }
    function mmAlert(message, options) {
        return new Promise(function (resolve) { enqueueDialog('alert', message, options, resolve); });
    }
    function mmConfirm(message, options) {
        return new Promise(function (resolve) { enqueueDialog('confirm', message, options, resolve); });
    }
    function mmPrompt(message, options) {
        return new Promise(function (resolve) { enqueueDialog('prompt', message, options, resolve); });
    }
    // 选择式弹窗（供国际象棋兵升变等需要多个文字选项的场景复用同一张卡片）。
    function mmChoice(message, options) {
        return new Promise(function (resolve) { enqueueDialog('choice', message, options, resolve); });
    }
    // 覆盖 window.alert：所有提示一律进页内队列；同步返回 undefined（保持调用点同步语义）。
    window.alert = function (message) {
        enqueueDialog('alert', message, {}, null);
        return undefined;
    };
    var MMDialog = {
        alert: mmAlert,
        confirm: mmConfirm,
        prompt: mmPrompt,
        choice: mmChoice,
        isOpen: function () { return !!dialogState; }
    };
    window.MMDialog = MMDialog;

    // 对外公开 window.MMIcon：img / html / set / enhance / auto / alert / has 七个方法。
    // MMIcon.alert 保留兼容旧调用（等价 MMDialog.alert，返回 Promise，可直接忽略或 await）。
    // 内部状态（MAP、EMOJI_RE、SKIP、dialogQueue 等）都关在 IIFE 里。
    window.MMIcon = { img: img, html: html, set: set, enhance: enhance, auto: auto, alert: mmAlert, has: hasMapped };

    // 自动增强开关：只看两种页面声明，不额外发请求——
    //   ① <html data-mm-auto-icons>（根元素上的属性）；② 引用本文件的 script 标签自身的 data-auto-icons 属性。
    // document.currentScript 指向“正在执行中的这个 script 元素”（同步脚本执行期间才有效，所以在这里读取是对的）。
    // 满足条件时：body 已经存在就立即 auto()；否则（例如脚本放在 head、文档尚未解析到 body）等 DOMContentLoaded 再 auto()。
    // 条件不满足则什么都不做：不创建 observer、不改 DOM，只提供 MMIcon 与 alert 包装供其它脚本调用。
    var me = document.currentScript;
    if (document.documentElement.hasAttribute('data-mm-auto-icons') || (me && me.hasAttribute('data-auto-icons'))) {
        if (document.body) auto();
        else document.addEventListener('DOMContentLoaded', auto);
    }
})();
