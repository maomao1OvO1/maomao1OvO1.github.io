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
  window.alert(...)             含批准图标的原生提示自动改用页面内 alertdialog；普通提示仍原生。
设计注意：
  1. 棋子 ♟、⚫、⚪ 是游戏规则符号，故意不放进运行时 MAP；只有明确入口 HTML 才换徽章。
  2. 不扫描公告、提示/留言里的用户文字；data-mm-keep 子树即使开了 auto 也会跳过。
  3. 新增图标时同时更新 MAP 与 assets/icons/，并递增引用页的 ?v= 与 sw.js 缓存版本。
============================================================================ */
(function () {
    'use strict';
    var ROOT_ICON = '/assets/icons/';
    // 精确匹配原始字符（含/不含变体选择符），长序列排在正则前面，避免把组合天气拆坏。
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
    };
    var KEYS = Object.keys(MAP).sort(function (a, b) { return b.length - a.length; });
    var EMOJI_RE = new RegExp(KEYS.map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|'), 'gu');
    // 这些标签或容器里的字符不是“站点图标”：代码/输入控件/外部公告与用户内容全部跳过。
    var SKIP = 'script,style,noscript,textarea,title,option,select,code,pre,.mm-announcement,.mm-ann-modal-backdrop,[data-mm-keep]';

    function escapeHtml(value) {
        return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function cleanSlug(slug) {
        if (!/^icon-[a-z0-9-]+$/.test(String(slug || ''))) throw new Error('MMIcon: 非法图标名');
        return slug;
    }

    /** 返回可直接嵌入 HTML 的原创图标；图标是装饰层，文字标签由原页面保留。 */
    function img(slug, extraClass) {
        var cls = 'mm-emoji-icon' + (extraClass ? ' ' + extraClass : '');
        return '<img class="' + cls + '" src="' + ROOT_ICON + cleanSlug(slug) + '.png" alt="" aria-hidden="true" draggable="false" decoding="async">';
    }

    /** 安全地把普通文字中的已批准 emoji 换成 img；其余字符全部 HTML 转义，动态邮箱/分数等不会被当标签。 */
    function html(value) {
        var text = value == null ? '' : String(value), out = '', last = 0, m;
        EMOJI_RE.lastIndex = 0;
        while ((m = EMOJI_RE.exec(text)) !== null) {
            out += escapeHtml(text.slice(last, m.index)) + img(MAP[m[0]]);
            last = m.index + m[0].length;
        }
        return out + escapeHtml(text.slice(last));
    }

    function hasMapped(text) {
        EMOJI_RE.lastIndex = 0;
        var hit = EMOJI_RE.test(String(text));
        EMOJI_RE.lastIndex = 0;
        return hit;
    }

    /** 安全的纯文字写入入口：不解析调用方文字里的 HTML，只插入白名单图标节点。
     *  第三参数 rawTail 给动态用户内容留出口：只转义不换图，昵称里即使写图标字符也原样保留。 */
    function set(el, value, rawTail) {
        if (!el) return el;
        el.innerHTML = html(value) + (rawTail == null ? '' : escapeHtml(rawTail));
        return el;
    }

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
    // 含图标的原生 alert → 同主题的页面内 alertdialog。原生弹窗不能加载 PNG；
    // 不含已批准图标的提示继续走原 window.alert，保留原行为（例如棋类纯文字提示）。
    // ------------------------------------------------------------------------
    var nativeAlert = typeof window.alert === 'function' ? window.alert.bind(window) : null;
    var alertQueue = [], alertState = null, alertSeq = 0;
    function closeAlert() {
        if (!alertState) return;
        var old = alertState; alertState = null;
        document.removeEventListener('keydown', old.onKey, true);
        if (old.backdrop.parentNode) old.backdrop.parentNode.removeChild(old.backdrop);
        if (old.opener && old.opener.focus) { try { old.opener.focus(); } catch (e) {} }
        if (alertQueue.length) showNextAlert();
    }
    function showNextAlert() {
        if (alertState || !alertQueue.length) return;
        var item = alertQueue.shift();
        var opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
        var backdrop = document.createElement('div');
        backdrop.className = 'mm-icon-alert-backdrop mm-fade-in';
        var card = document.createElement('div');
        card.className = 'mm-icon-alert'; card.setAttribute('role', 'alertdialog'); card.setAttribute('aria-modal', 'true');
        alertSeq += 1;
        card.setAttribute('aria-labelledby', 'mmIconAlertTitle' + alertSeq); card.setAttribute('aria-describedby', 'mmIconAlertText' + alertSeq);
        var title = document.createElement('h2'); title.className = 'mm-icon-alert-title'; title.id = 'mmIconAlertTitle' + alertSeq; title.textContent = '提示';
        var body = document.createElement('div'); body.className = 'mm-icon-alert-text'; body.id = 'mmIconAlertText' + alertSeq; body.innerHTML = html(item.text);
        var ok = document.createElement('button'); ok.type = 'button'; ok.className = 'mm-icon-alert-ok'; ok.textContent = '知道了';
        card.appendChild(title); card.appendChild(body); card.appendChild(ok); backdrop.appendChild(card); document.body.appendChild(backdrop);
        var onKey = function (e) {
            if (e.key === 'Escape') { e.preventDefault(); closeAlert(); }
            else if (e.key === 'Tab') { e.preventDefault(); ok.focus(); }
        };
        ok.addEventListener('click', closeAlert);
        backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeAlert(); });
        document.addEventListener('keydown', onKey, true);
        alertState = { backdrop: backdrop, ok: ok, opener: opener, onKey: onKey };
        setTimeout(function () { if (alertState && alertState.ok) { try { ok.focus(); } catch (e) {} } }, 30);
    }
    function iconAlert(message) {
        alertQueue.push({ text: message == null ? '' : String(message) });
        showNextAlert();
    }
    window.alert = function (message) {
        var text = message == null ? '' : String(message);
        if (!hasMapped(text)) return nativeAlert ? nativeAlert(message) : undefined;
        iconAlert(text);
        return undefined;
    };

    window.MMIcon = { img: img, html: html, set: set, enhance: enhance, auto: auto, alert: iconAlert, has: hasMapped };

    var me = document.currentScript;
    if (document.documentElement.hasAttribute('data-mm-auto-icons') || (me && me.hasAttribute('data-auto-icons'))) {
        if (document.body) auto();
        else document.addEventListener('DOMContentLoaded', auto);
    }
})();
