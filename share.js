/* ============================================================================
文件：share.js ｜ 全站统一「分享」面板（原生 JavaScript，无第三方库，与 share.css 配套）
谁加载：各页面在 </body> 前引入 <script src="/share.js?v=1" defer></script>（根相对路径，子目录页面也能取到）。
        脚本会自动初始化：扫描页面里的 [data-mm-share] 触发按钮，并监听其点击/键盘触发；不需要手写 onclick。
一、怎么用（给页面作者）
  1. 触发按钮（HTML）：<button type="button" class="mm-share-trigger" data-mm-share>分享</button>
     - 默认分享当前页：标题/摘要/图片/地址从页面 <meta property="og:title|og:description|og:image|og:url">、
       <meta name="description">、<link rel="canonical">、document.title 读取（见下方 collect() 的优先级）。
     - 给按钮加 data 属性可传自定义文案（覆盖默认值；动态文章按钮在打开时由脚本更新这些属性即可）：
       data-share-title / data-share-text / data-share-description / data-share-url / data-share-image
       （也兼容 data-mm-share-title 等带 mm 前缀的写法）。
     - 数据属性为空或没写时回退到 meta。data-share-text 与 data-share-description 都会作为摘要显示与系统分享 text。
     - 非 <button>/<a href> 的元素（如 span、div）也能当触发按钮：init() 会补 role="button" 与 tabindex="0"，
       并处理 Enter/空格；原生 button/a 的 Enter/空格/点击保持浏览器默认行为。
  2. 运行时 API：window.MMShare
       MMShare.open(opts?)   打开面板；opts 可省略（读页面 meta），也可覆盖 { title, text, description, url, image }。
                             例：动态文章 / 游戏结算页调用 MMShare.open({ title: 当前标题, description: 摘要, url: 文章地址 })。
                             已打开时再次调用：带 opts 则更新内容，不带则保持原样（不会重复创建/重复锁滚动）。
       MMShare.close()       关闭面板（焦点还给打开前的触发按钮；不会抛错，未打开时是空操作）。
       MMShare.init(root?)   重新扫描 root（默认 document）里的 [data-mm-share]，给非原生触发元素补键盘/ARIA 属性；
                             之后动态插入的按钮可调用一次；click 事件本身是 document 级委托，新按钮不调用 init 也能点。
       MMShare.isOpen()      当前是否打开（boolean）。
       MMShare.version       脚本版本号（字符串）。
       MMShare.qrMatrix(text) 可选辅助：把文本编码成二维码矩阵 { size, modules }（超长返回 null），供调试/二次开发；
                             面板里的二维码按钮直接用同一实现画到 canvas，不请求任何外部服务。
  3. 面板内容：预览（分享图缩略图 + 标题 + 摘要 + 域名）、操作按钮（系统分享——仅 navigator.share 可用时显示；
     复制链接；复制标题+链接；二维码——纯前端自绘）、状态行（aria-live 播报结果）。
二、交互与可访问性约定
  - role="dialog" aria-modal="true" aria-labelledby / aria-describedby；打开时焦点进面板容器，Tab 在面板内循环，
    关闭（Esc / × 按钮 / 点遮罩）后焦点回到打开前的触发按钮；关闭后不自动弹任何东西。
  - 打开时锁背景滚动：html/body overflow:hidden，并按“窗口宽度 - 文档可视宽度”给 body 补右内边距（桌面滚动条宽度），
    关闭时原样恢复打开前保存的行内样式，不会覆盖别人之后写上的样式。
  - 所有用户/页面来源文字（标题/摘要/URL）一律用 textContent 写入，不拼 innerHTML；图片与链接只接受 http(s)
    （相对路径按当前页面转绝对地址），拒绝 javascript:/data: 等协议；内联 SVG 是脚本里的固定静态字符串。
  - 复制：优先 navigator.clipboard.writeText；不可用或被拒绝 → 临时 textarea + document.execCommand("copy")；
    仍失败 → 在面板里显示可选中的文本框并自动全选，提示手动复制（Ctrl+C / 手机长按）。任何一步失败都不会抛未捕获异常。
  - 系统分享：navigator.share 不存在或不是函数时隐藏按钮；用户取消（AbortError）静默，不报错也不提示；
    其它失败用中文提示改用复制链接；正在分享时忽略重复点击。
  - 二维码：UTF-8 字节模式、纠错等级 L、版本 1–10 自动选择、8 种掩码按标准罚分自动挑选，Reed–Solomon 纠错后按规范交织；
    白底黑码 + 4 模块静区画在 canvas，不依赖外部库、不联网、不带追踪参数；地址超过版本 10 容量（271 字节）时
    给中文提示并建议复制链接（不显示半个坏码）。
三、层叠与主题（见 share.css 文件头）
  - overlay 的 z-index 为 10040：低于站内公告弹窗 10050、需要登录提示 10060、图标提示框 10080、站长欢迎层 100000，
    所以不会挡住这些浮层；高于顶栏 1200、抽屉 1400 与普通页面内容。
  - 颜色全部来自站点 --mm-* token（缺失时用回退值），跟随 body.dark-mode / html[data-theme="dark"] 自动亮暗切换；
    prefers-reduced-motion: reduce 时关闭过渡（由 share.css 负责）。
四、安全与缓存注意
  - 不写内联事件属性、不用 eval/new Function、不读取 Cookie/存储、不发送网络请求（复制/系统分享由浏览器自己完成）。
  - 改本文件后按仓库惯例递增引用页的 share.js?v=，同步 sw.js 的 CORE_ASSETS 条目与 CACHE_NAME。
============================================================================ */
(function () {
    'use strict';

    var VERSION = '1.0.0';
    var OVERLAY_ID = 'mm-share-overlay';
    var QR_QUIET = 4;                 // 二维码静区（模块数）：标准要求至少 4 个模块的浅色留白
    var QR_MAX_BYTES = 271;           // 版本 10 / 纠错 L / 字节模式的数据容量上限（含模式与计数字段后的常见表值）

    // 运行期状态：面板单例；overlay/panel 等引用在首次 open 时由 ensureDom() 创建。
    var state = {
        overlay: null, panel: null, backdrop: null, titleEl: null, descEl: null, hostEl: null,
        thumb: null, thumbImg: null, thumbFallback: null,
        btnNative: null, btnCopyUrl: null, btnCopyText: null, btnQr: null, qrPanel: null, qrCanvas: null,
        qrUrlEl: null, qrErrorEl: null, manual: null, status: null,
        isOpen: false, lastActive: null, content: null, imgSeq: 0, statusTimer: 0, closeTimer: 0,
        scrollLock: null, bound: false, qrFor: '', qrShown: false, pendingShare: false, downOnOverlay: false
    };

    // ------------------------------------------------------------------------
    // 1. 小工具：文本/URL 清洗、元信息读取
    // ------------------------------------------------------------------------
    /**
     * 取第一个非空字符串（去掉首尾空白）。用于“opts 覆盖 → og/meta → 默认值”的候选链。
     * @param {...*} vals 任意个候选值
     * @returns {string} 第一个非空字符串；没有则空串
     */
    function firstNonEmpty() {
        for (var i = 0; i < arguments.length; i++) {
            var v = arguments[i];
            if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
        }
        return '';
    }

    /**
     * 清洗供界面显示/复制的纯文本：压缩连续空白（含换行）为单个空格、去掉控制字符、截到 max 字符。
     * 只做字符串处理，不解析 HTML；结果一律通过 textContent 使用。
     * @param {*} raw 原始文本
     * @param {number} max 最大长度（按 JS 字符串长度）
     * @returns {string}
     */
    function cleanText(raw, max) {
        var s = String(raw === undefined || raw === null ? '' : raw).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
        if (max && s.length > max) s = s.slice(0, max - 1).replace(/\s+$/, '') + '…';
        return s;
    }

    /**
     * 把任意地址转成可分享的绝对 http(s) URL；相对路径按当前页面地址解析。
     * 明确拒绝 javascript:、data:、blob: 等协议（避免分享/缩略图引入不安全地址）。
     * @param {*} raw 原始地址
     * @returns {string} 合法则返回规范化绝对地址，否则返回空串
     */
    function toHttpUrl(raw) {
        if (raw === undefined || raw === null) return '';
        var s = String(raw).trim();
        if (!s) return '';
        try {
            var u = new URL(s, window.location.href);
            if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
        } catch (e) { /* 非法 URL 走下方返回空串 */ }
        return '';
    }

    /**
     * 读取 <meta property="..."> 或 <meta name="..."> 的 content（去掉首尾空白）。
     * @param {string} key 例如 "og:title"、"description"、"twitter:card"
     * @returns {string}
     */
    function readMeta(key) {
        var escaped = String(key).replace(/"/g, '\\"');
        var el = document.querySelector('meta[property="' + escaped + '"]') || document.querySelector('meta[name="' + escaped + '"]');
        return el ? String(el.getAttribute('content') || '').trim() : '';
    }

    /**
     * 汇总当前要分享的内容：opts 覆盖 > og/twitter meta > 页面默认。
     * URL 规则（重要）：显式 opts.url 最优先；否则看 canonical / og:url 与当前地址：
     *   - 两者 origin + pathname 相同（例如动态文章 /blog/post.html?slug=xxx，canonical 固定为 /blog/post.html）→ 用当前地址去掉 #hash，
     *     保留 ?slug= 这类必要查询串，这样动态文章分享出去仍是文章地址；
     *   - 不同（例如访问了 /index.html 而 canonical 是 /，或规范地址在别处）→ 用 canonical（优先 og:url）；没有则用当前地址去 hash。
     * 图片只接受 http(s)；无效/为空时面板显示原创占位图（不裂图）。
     * @param {object} [opts] 覆盖项 { title, text, description, url, image }
     * @returns {{title:string, description:string, url:string, image:string, host:string}}
     */
    function collect(opts) {
        opts = opts && typeof opts === 'object' ? opts : {};
        var canonicalEl = document.querySelector('link[rel="canonical"]');
        var canonical = canonicalEl ? toHttpUrl(canonicalEl.getAttribute('href')) : '';
        var ogUrl = toHttpUrl(readMeta('og:url'));
        var current = toHttpUrl(window.location.href);
        var hashless = current ? current.split('#')[0] : '';
        var url = toHttpUrl(opts.url);
        if (!url) {
            var declared = ogUrl || canonical;
            if (declared) {
                try {
                    var a = new URL(declared);
                    var b = new URL(hashless || current || declared);
                    url = (a.origin === b.origin && a.pathname === b.pathname) ? b.href : a.href;
                } catch (e) { url = declared; }
            } else {
                url = hashless || current;
            }
        }
        if (!url) url = hashless || current || '';
        var title = cleanText(firstNonEmpty(opts.title, readMeta('og:title'), document.title, '分享'), 140);
        var description = cleanText(firstNonEmpty(opts.description, opts.text, readMeta('og:description'), readMeta('description'), ''), 400);
        var image = toHttpUrl(firstNonEmpty(opts.image, readMeta('og:image'), readMeta('twitter:image'), ''));
        var host = '';
        try { host = new URL(url).host; } catch (e2) { host = window.location.host || ''; }
        return { title: title, description: description, url: url, image: image, host: host };
    }

    /**
     * 判断系统是否偏好减弱动效（用于 close() 跳过等待关闭过渡）。
     * @returns {boolean}
     */
    function reduceMotion() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    /**
     * 派发一个不冒泡的自定义事件（供页面/测试监听打开与关闭；不支持 CustomEvent 的环境静默跳过）。
     * @param {string} name 事件名，如 "mm-share:open"
     * @param {object} detail 事件附带数据
     */
    function emit(name, detail) {
        try {
            if (typeof window.CustomEvent === 'function') {
                window.dispatchEvent(new window.CustomEvent(name, { detail: detail }));
            }
        } catch (e) { /* 事件派发失败不影响面板 */ }
    }

    // ------------------------------------------------------------------------
    // 2. 纯前端二维码编码器（QR Code Model 2，字节模式，纠错等级 L，版本 1–10）
    //    规范要点：数据位流 = 模式 0100 + 字符计数 + UTF-8 字节 + 终止符 + 补位；
    //    分块做 Reed–Solomon 纠错（GF(256)，本原多项式 0x11D），按列交织数据码字与纠错码字；
    //    在“功能图案之外”的模块里从右下角两列一组蛇形填入，再按 8 种掩码逐一套用并计算标准罚分，取最低分者；
    //    最后写入格式信息（纠错等级 + 掩码，BCH(15,5) 并异或 0x5412）与版本信息（版本 ≥ 7，BCH(18,6)）。
    //    版本 1–10 的 L 级分块表与对齐图案坐标见下方常量（来自 ISO/IEC 18004 标准表）。
    // ------------------------------------------------------------------------
    // 各版本 L 级：每个纠错块里的纠错码字数 / 纠错块数 / 数据码字总容量（字节模式，含模式与计数占位后的可用字节）。
    var QR_ECC_L = {
        1: { ecc: 7, blocks: 1 }, 2: { ecc: 10, blocks: 1 }, 3: { ecc: 15, blocks: 1 },
        4: { ecc: 20, blocks: 1 }, 5: { ecc: 26, blocks: 1 }, 6: { ecc: 18, blocks: 2 },
        7: { ecc: 20, blocks: 2 }, 8: { ecc: 24, blocks: 2 }, 9: { ecc: 30, blocks: 2 },
        10: { ecc: 18, blocks: 4 }
    };
    var QR_CAPACITY_L = { 1: 17, 2: 32, 3: 53, 4: 78, 5: 106, 6: 134, 7: 154, 8: 192, 9: 230, 10: 271 };
    // 对齐图案中心坐标（版本 1 没有）；坐标轴上的每个组合（除与三个定位图案重叠的三处）都放一个 5×5 对齐图案。
    var QR_ALIGN = {
        1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
        7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50]
    };
    // 版本 1–10 的总码字数（数据 + 纠错，来自标准表）；数据码字数 = 总码字数 - 每块纠错数 × 块数。
    var QR_TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];

    /**
     * 把字符串编码成 UTF-8 字节数组（不依赖 TextEncoder，老浏览器也有 unescape 回退）。
     * @param {string} text
     * @returns {number[]} 每个元素 0–255
     */
    function utf8Bytes(text) {
        var out = [];
        for (var i = 0; i < text.length; i++) {
            var c = text.charCodeAt(i);
            if (c >= 0xD800 && c <= 0xDBFF && i + 1 < text.length) {
                var d = text.charCodeAt(i + 1);
                if (d >= 0xDC00 && d <= 0xDFFF) { c = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00); i++; }
            }
            if (c < 0x80) out.push(c);
            else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
            else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
            else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 0x3F), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
        }
        return out;
    }

    /**
     * GF(256) 乘法（本原多项式 x^8+x^4+x^3+x^2+1 = 0x11D，按位循环移位实现）。
     * @param {number} x 0–255
     * @param {number} y 0–255
     * @returns {number} 乘积（0–255）
     */
    function gfMul(x, y) {
        var z = 0;
        for (var i = 7; i >= 0; i--) {
            z = (z << 1) ^ ((z >>> 7) * 0x11D);
            z ^= ((y >>> i) & 1) * x;
        }
        return z & 0xFF;
    }

    /**
     * 计算给定数据字节的 Reed–Solomon 纠错码字（余数）。
     * @param {number[]} data 这一块的完整数据码字（0–255）
     * @param {number} degree 纠错码字数（生成多项式次数）
     * @returns {number[]} 长度为 degree 的纠错码字
     */
    function rsRemainder(data, degree) {
        // 先构造生成多项式 (x-α^0)(x-α^1)…(x-α^(degree-1)) 的系数（不含最高次项 1），存于 divisor[0..degree-1]。
        var divisor = [];
        for (var k = 0; k < degree; k++) divisor.push(0);
        divisor[degree - 1] = 1;
        for (var i = 0, root = 1; i < degree; i++) {
            for (var j = 0; j < degree; j++) {
                divisor[j] = gfMul(divisor[j], root);
                if (j + 1 < degree) divisor[j] ^= divisor[j + 1];
            }
            root = gfMul(root, 0x02);
        }
        // 多项式长除：逐字节把当前最高项消掉，最后剩下的就是余数（即纠错码字）。
        var result = [];
        for (var r = 0; r < degree; r++) result.push(0);
        for (var d = 0; d < data.length; d++) {
            var factor = data[d] ^ result[0];
            result.shift();
            result.push(0);
            for (var m = 0; m < degree; m++) result[m] ^= gfMul(divisor[m], factor);
        }
        return result;
    }

    /**
     * 15 位格式信息：纠错等级 L(01) + 3 位掩码号，经 BCH(15,5) 加 10 位校验，再异或掩码 0x5412。
     * @param {number} mask 掩码号 0–7
     * @returns {number} 15 位整数（bit0 是最低有效位）
     */
    function qrFormatBits(mask) {
        var data = (1 << 3) | (mask & 7);           // 纠错等级 L 的格式位是 01
        var rem = data;
        for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
        return ((data << 10) | (rem & 0x3FF)) ^ 0x5412;
    }

    /**
     * 18 位版本信息（版本 7–10 需要）：6 位版本号 + 12 位 BCH 校验。
     * @param {number} ver 版本号 7–10
     * @returns {number} 18 位整数
     */
    function qrVersionBits(ver) {
        var rem = ver;
        for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
        return (ver << 12) | (rem & 0xFFF);
    }

    /**
     * 在二维布尔矩阵里取某位（i=0 是最高位，符合二维码数据位流的填充顺序）。
     * @param {number[]} bytes 字节数组
     * @param {number} i 位序号
     * @returns {number} 0 或 1
     */
    function bitAt(bytes, i) {
        return (bytes[i >>> 3] >>> (7 - (i & 7))) & 1;
    }

    /**
     * 掩码函数：8 种固定图案，对非功能模块异或（返回 true 表示该位置取反）。
     * @param {number} mask 掩码号 0–7
     * @param {number} x 列
     * @param {number} y 行
     * @returns {boolean}
     */
    function qrMask(mask, x, y) {
        switch (mask) {
            case 0: return (x + y) % 2 === 0;
            case 1: return y % 2 === 0;
            case 2: return x % 3 === 0;
            case 3: return (x + y) % 3 === 0;
            case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
            case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
            case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
            default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
        }
    }

    /**
     * 二维码标准罚分（4 条规则）：连续同色、2×2 同色块、类定位图案、深浅比例失衡；分数越低越“好扫”。
     * 规则 3 在行/列两端各补 4 个浅色模块再查找，等价于把符号外的静区算进去。
     * @param {number[][]} m 已套用某个掩码的矩阵（m[y][x] 为 0/1）
     * @returns {number} 罚分
     */
    function qrPenalty(m) {
        var n = m.length, score = 0, x, y, i, j;
        // 规则 1：行/列中连续同色 ≥5 个，每段先 +3，之后每多一个 +1。
        for (y = 0; y < n; y++) {
            var runColor = -1, runLen = 0;
            for (x = 0; x < n; x++) {
                if (m[y][x] === runColor) { runLen++; if (runLen === 5) score += 3; else if (runLen > 5) score += 1; }
                else { runColor = m[y][x]; runLen = 1; }
            }
        }
        for (x = 0; x < n; x++) {
            var runColorC = -1, runLenC = 0;
            for (y = 0; y < n; y++) {
                if (m[y][x] === runColorC) { runLenC++; if (runLenC === 5) score += 3; else if (runLenC > 5) score += 1; }
                else { runColorC = m[y][x]; runLenC = 1; }
            }
        }
        // 规则 2：任意 2×2 同色块 +3。
        for (y = 0; y < n - 1; y++) {
            for (x = 0; x < n - 1; x++) {
                var c = m[y][x];
                if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
            }
        }
        // 规则 3：行/列中出现 1011101 且一侧紧邻 4 个浅色模块的类定位图案，每次 +40（两端补 4 个 0 处理边界）。
        var patA = '00001011101', patB = '10111010000';
        for (y = 0; y < n; y++) {
            var row = '0000';
            for (x = 0; x < n; x++) row += m[y][x] ? '1' : '0';
            row += '0000';
            score += (row.split(patA).length - 1) * 40;
            score += (row.split(patB).length - 1) * 40;
        }
        for (x = 0; x < n; x++) {
            var col = '0000';
            for (y = 0; y < n; y++) col += m[y][x] ? '1' : '0';
            col += '0000';
            score += (col.split(patA).length - 1) * 40;
            score += (col.split(patB).length - 1) * 40;
        }
        // 规则 4：深色模块占比每偏离 50% 满 5% 就 +10。
        var dark = 0;
        for (y = 0; y < n; y++) for (x = 0; x < n; x++) dark += m[y][x] ? 1 : 0;
        score += Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5) * 10;
        return score;
    }

    /**
     * 把文本编码成二维码矩阵（版本 1–10 自动，纠错 L）；超长或为空返回 null。
     * @param {string} text 要编码的文本（这里传分享 URL；非 ASCII 按 UTF-8 字节）
     * @returns {{size:number, version:number, mask:number, modules:number[][]}|null}
     *          size 为边长（模块数，不含静区）；modules[y][x] 为 1（深）或 0（浅）。
     */
    function encodeQr(text) {
        var bytes = utf8Bytes(String(text === undefined || text === null ? '' : text));
        if (!bytes.length || bytes.length > QR_MAX_BYTES) return null;
        var version = 0, v;
        for (v = 1; v <= 10; v++) { if (bytes.length <= QR_CAPACITY_L[v]) { version = v; break; } }
        if (!version) return null;
        var eccInfo = QR_ECC_L[version];
        var blocks = eccInfo.blocks, eccLen = eccInfo.ecc;
        // 数据码字总数 = 总码字数 - 纠错码字数。
        var totalData = QR_TOTAL_CODEWORDS[version] - eccLen * blocks;

        // ---- 2.1 位流：模式 0100 + 字符计数（v1–9 为 8 位，v10 为 16 位）+ 数据字节 + 终止符 + 补齐 ----
        var bits = [];
        function pushBits(val, len) { for (var b = len - 1; b >= 0; b--) bits.push((val >>> b) & 1); }
        pushBits(4, 4);
        pushBits(bytes.length, version <= 9 ? 8 : 16);
        for (var bi = 0; bi < bytes.length; bi++) pushBits(bytes[bi], 8);
        var capBits = totalData * 8;
        var term = Math.min(4, capBits - bits.length);
        pushBits(0, term);
        while (bits.length % 8 !== 0) bits.push(0);
        var padBytes = [0xEC, 0x11], padIdx = 0;
        while (bits.length < capBits) { pushBits(padBytes[padIdx++ % 2], 8); }
        var dataCodewords = [];
        for (var ci = 0; ci < bits.length; ci += 8) {
            var val = 0;
            for (var cb = 0; cb < 8; cb++) val = (val << 1) | bits[ci + cb];
            dataCodewords.push(val);
        }

        // ---- 2.2 分块 + Reed–Solomon 纠错 + 按列交织 ----
        var shortLen = Math.floor(totalData / blocks);
        var numLong = totalData % blocks;                         // 有 numLong 个块多 1 个数据码字（长块排在最后）
        var dataBlocks = [], eccBlocks = [], offset = 0, b;
        for (b = 0; b < blocks; b++) {
            var len = shortLen + (b >= blocks - numLong ? 1 : 0);
            var block = dataCodewords.slice(offset, offset + len);
            offset += len;
            dataBlocks.push(block);
            eccBlocks.push(rsRemainder(block, eccLen));
        }
        var interleaved = [];
        var maxLen = shortLen + (numLong ? 1 : 0);
        for (var pos = 0; pos < maxLen; pos++) {
            for (b = 0; b < blocks; b++) if (pos < dataBlocks[b].length) interleaved.push(dataBlocks[b][pos]);
        }
        for (pos = 0; pos < eccLen; pos++) {
            for (b = 0; b < blocks; b++) interleaved.push(eccBlocks[b][pos]);
        }

        // ---- 2.3 建立矩阵：功能图案（定位/分隔/时序/对齐/格式信息区/版本信息区/暗模块）----
        var size = 17 + 4 * version;
        var modules = [], isFunc = [];
        for (var yy = 0; yy < size; yy++) {
            modules.push([]); isFunc.push([]);
            for (var xx = 0; xx < size; xx++) { modules[yy].push(0); isFunc[yy].push(false); }
        }
        function setFunc(x, y, dark) {
            if (x < 0 || y < 0 || x >= size || y >= size) return;
            modules[y][x] = dark ? 1 : 0;
            isFunc[y][x] = true;
        }
        // 时序图案：第 6 行 / 第 6 列交替深色（先画，后面定位/对齐图案会覆盖重叠处）。
        for (var t = 0; t < size; t++) { setFunc(6, t, t % 2 === 0); setFunc(t, 6, t % 2 === 0); }
        // 三个 7×7 定位图案 + 1 模块宽分隔区（外圈深、内圈浅、中心 3×3 深；dist=4 是分隔区浅色）。
        function drawFinder(cx, cy) {
            for (var dy = -4; dy <= 4; dy++) {
                for (var dx = -4; dx <= 4; dx++) {
                    var dist = Math.max(Math.abs(dx), Math.abs(dy));
                    setFunc(cx + dx, cy + dy, dist !== 2 && dist !== 4);
                }
            }
        }
        drawFinder(3, 3); drawFinder(size - 4, 3); drawFinder(3, size - 4);
        // 对齐图案：5×5（dist=2 外圈深、dist=1 浅、dist=0 中心深）；跳过与定位图案重叠的三个角。
        var align = QR_ALIGN[version], firstA = align[0], lastA = align[align.length - 1];
        for (var ay = 0; ay < align.length; ay++) {
            for (var ax = 0; ax < align.length; ax++) {
                var acx = align[ax], acy = align[ay];
                if ((acx === firstA && acy === firstA) || (acx === firstA && acy === lastA) || (acx === lastA && acy === firstA)) continue;
                for (var ddy = -2; ddy <= 2; ddy++) {
                    for (var ddx = -2; ddx <= 2; ddx++) {
                        setFunc(acx + ddx, acy + ddy, Math.max(Math.abs(ddx), Math.abs(ddy)) !== 1);
                    }
                }
            }
        }
        // 版本信息区（v7–10）：两个 6×3 区域先占位，稍后写真实位；占位先保证这些模块不参与数据填充。
        if (version >= 7) {
            for (var vi = 0; vi < 18; vi++) {
                var vb = (qrVersionBits(version) >>> vi) & 1;
                var va = size - 11 + (vi % 3), vc = Math.floor(vi / 3);
                setFunc(va, vc, vb); setFunc(vc, va, vb);
            }
        }
        // 格式信息区：先按 mask 0 占位（标记为功能模块），选定掩码后在 2.5 重写。
        function writeFormat(mask) {
            var fb = qrFormatBits(mask);
            function bit(i) { return (fb >>> i) & 1; }
            var i2;
            for (i2 = 0; i2 <= 5; i2++) setFunc(8, i2, bit(i2));
            setFunc(8, 7, bit(6)); setFunc(8, 8, bit(7)); setFunc(7, 8, bit(8));
            for (i2 = 9; i2 < 15; i2++) setFunc(14 - i2, 8, bit(i2));
            for (i2 = 0; i2 < 8; i2++) setFunc(size - 1 - i2, 8, bit(i2));
            for (i2 = 8; i2 < 15; i2++) setFunc(8, size - 15 + i2, bit(i2));
            setFunc(8, size - 8, true);                           // 固定的暗模块
        }
        writeFormat(0);

        // ---- 2.4 蛇形填入数据位（从右下开始，两列一组，跳过第 6 列；只写非功能模块，剩余位保持 0）----
        var bitIdx = 0, totalBits = interleaved.length * 8;
        for (var right = size - 1; right >= 1; right -= 2) {
            if (right === 6) right = 5;
            for (var vert = 0; vert < size; vert++) {
                for (var j = 0; j < 2; j++) {
                    var xx2 = right - j;
                    var upward = ((right + 1) & 2) === 0;
                    var yy2 = upward ? size - 1 - vert : vert;
                    if (!isFunc[yy2][xx2]) {
                        modules[yy2][xx2] = (bitIdx < totalBits) ? bitAt(interleaved, bitIdx) : 0;
                        bitIdx++;
                    }
                }
            }
        }

        // ---- 2.5 试 8 种掩码，取罚分最低者；应用掩码后重写对应格式信息 ----
        var bestMask = 0, bestScore = Infinity, bestMatrix = null;
        for (var mk = 0; mk < 8; mk++) {
            var cand = [];
            for (var cy = 0; cy < size; cy++) {
                cand.push([]);
                for (var cx = 0; cx < size; cx++) {
                    var valM = modules[cy][cx];
                    if (!isFunc[cy][cx] && qrMask(mk, cx, cy)) valM ^= 1;
                    cand[cy].push(valM);
                }
            }
            var score = qrPenalty(cand);
            if (score < bestScore) { bestScore = score; bestMask = mk; bestMatrix = cand; }
        }
        modules = bestMatrix;
        // 注意：writeFormat 内部用 setFunc 操作当前变量 modules，所以这里直接写入的就是选中候选 bestMatrix 的格式位。
        writeFormat(bestMask);
        return { size: size, version: version, mask: bestMask, modules: modules };
    }

    // ------------------------------------------------------------------------
    // 3. DOM：图标（内联静态 SVG，无外部请求）与面板结构
    // ------------------------------------------------------------------------
    var SVG_OPEN = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">';
    var ICON = {
        spark: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.4c.9 5.3 4.3 8.7 9.6 9.6-5.3.9-8.7 4.3-9.6 9.6-.9-5.3-4.3-8.7-9.6-9.6 5.3-.9 8.7-4.3 9.6-9.6Z" fill="currentColor"/></svg>',
        close: SVG_OPEN + '<path d="M6 6l12 12M18 6 6 18"/></svg>',
        link: SVG_OPEN + '<path d="M10.6 13.4a4 4 0 0 0 5.6 0l2.9-2.9a4 4 0 0 0-5.6-5.6l-1.2 1.2"/><path d="M13.4 10.6a4 4 0 0 0-5.6 0l-2.9 2.9a4 4 0 0 0 5.6 5.6l1.2-1.2"/></svg>',
        copy: SVG_OPEN + '<rect x="8.5" y="8.5" width="11" height="11.5" rx="2.6"/><path d="M15.5 8.5V6.6A2.1 2.1 0 0 0 13.4 4.5H6.6A2.1 2.1 0 0 0 4.5 6.6v7a2.1 2.1 0 0 0 2.1 2.1h1.9"/></svg>',
        copyText: SVG_OPEN + '<path d="M7 3.6h6.6L18 8v12.4H7z"/><path d="M13.6 3.6V8H18"/><path d="M9.8 12.2h5.4M9.8 15.6h5.4"/></svg>',
        share: SVG_OPEN + '<path d="M12 15.2V3.8"/><path d="M8 7.6 12 3.6l4 4"/><path d="M5 12.2v6.2A1.6 1.6 0 0 0 6.6 20h10.8a1.6 1.6 0 0 0 1.6-1.6v-6.2"/></svg>',
        qr: SVG_OPEN + '<rect x="4" y="4" width="6.2" height="6.2" rx="1.1"/><rect x="13.8" y="4" width="6.2" height="6.2" rx="1.1"/><rect x="4" y="13.8" width="6.2" height="6.2" rx="1.1"/><path d="M13.8 13.8h3v3h-3zM19.2 19h.6M17.2 19.8h1.2M19.6 16v1.2"/></svg>'
    };

    /**
     * 首次打开时创建面板 DOM（单例）。模板是脚本内固定的静态字符串，不含任何页面/用户数据；
     * 之后所有动态内容都用 textContent / 受校验的 img.src 写入。已存在则直接复用。
     * 副作用：向 body 末尾追加 #mm-share-overlay，并缓存节点引用到 state。
     */
    function ensureDom() {
        if (state.overlay) return;
        var wrap = document.createElement('div');
        wrap.innerHTML = [
                '<div class="mm-share-overlay" id="' + OVERLAY_ID + '" data-mm-share-owned="1" hidden>',
                '  <div class="mm-share-backdrop" data-mm-share-backdrop></div>',
                '  <div class="mm-share-panel" role="dialog" aria-modal="true" aria-labelledby="mm-share-heading" tabindex="-1">',
                '    <div class="mm-share-head">',
                '      <h2 class="mm-share-heading" id="mm-share-heading">' + ICON.spark + '<span>分享这页</span></h2>',
                '      <button type="button" class="mm-share-close" data-mm-share-close aria-label="关闭分享面板" title="关闭">' + ICON.close + '</button>',
                '    </div>',
                '    <div class="mm-share-preview">',
                '      <div class="mm-share-thumb" data-mm-share-thumb>',
                '        <img class="mm-share-thumb-img" data-mm-share-thumb-img alt="" decoding="async" referrerpolicy="no-referrer" hidden>',
                '        <span class="mm-share-thumb-fallback" data-mm-share-thumb-fallback aria-hidden="true">' + ICON.spark + '</span>',
                '      </div>',
                '      <div class="mm-share-meta">',
                '        <p class="mm-share-title" id="mm-share-title" data-mm-share-title></p>',
                '        <p class="mm-share-desc" id="mm-share-desc" data-mm-share-desc></p>',
                '        <p class="mm-share-host">' + ICON.link + '<span data-mm-share-host></span></p>',
                '      </div>',
                '    </div>',
                '    <div class="mm-share-actions" role="group" aria-label="分享方式">',
                '      <button type="button" class="mm-share-action mm-share-action--primary mm-share-action--wide" data-mm-share-native hidden>' + ICON.share + '<span class="mm-share-label">系统分享</span></button>',
                '      <button type="button" class="mm-share-action mm-share-action--primary" data-mm-share-copy="url">' + ICON.link + '<span class="mm-share-label">复制链接</span></button>',
                '      <button type="button" class="mm-share-action mm-share-action--soft" data-mm-share-copy="text">' + ICON.copyText + '<span class="mm-share-label">复制标题+链接</span></button>',
                // 【2026-12-27 手机端验收】手写二维码矩阵与 segno 参考实现逐位对照未通过（34 个字节模式用例仅 5 个一致），
                // 按“验证前不暴露”的口径先给按钮加 hidden（保留功能代码与 qrMatrix 调试接口，修好编码器并重新对照通过后再去掉 hidden）。
                '      <button type="button" class="mm-share-action mm-share-action--wide" data-mm-share-qr aria-expanded="false" aria-controls="mm-share-qr" hidden>' + ICON.qr + '<span class="mm-share-label" data-mm-share-qr-label>二维码</span></button>',
                '    </div>',
                '    <div class="mm-share-qr" id="mm-share-qr" data-mm-share-qr-panel hidden>',
                '      <canvas class="mm-share-qr-canvas" data-mm-share-qr-canvas role="img" aria-label="当前页面的二维码"></canvas>',
                '      <div class="mm-share-qr-text">',
                '        <p>扫一扫，在手机上打开这页</p>',
                '        <p class="mm-share-qr-url" data-mm-share-qr-url></p>',
                '      </div>',
                '      <p class="mm-share-qr-error" data-mm-share-qr-error hidden>当前链接较长，暂时画不出二维码，请用「复制链接」分享。</p>',
                '    </div>',
                '    <textarea class="mm-share-manual" data-mm-share-manual readonly rows="2" aria-label="手动复制内容（已全选）" hidden></textarea>',
                '    <p class="mm-share-status" role="status" aria-live="polite" aria-atomic="true" data-mm-share-status></p>',
                '  </div>',
                '</div>'
        ].join('\n');
        state.overlay = wrap.firstElementChild;
        (document.body || document.documentElement).appendChild(state.overlay);
        // 遮罩点击判断：pointerdown 记下是否按在遮罩上，click 时两者都在遮罩才关闭（避免面板内拖选误关）
        state.overlay.addEventListener('click', onOverlayClick);
        state.overlay.addEventListener('pointerdown', onOverlayPointerDown);
        var root = state.overlay;
        state.panel = root.querySelector('.mm-share-panel');
        state.backdrop = root.querySelector('[data-mm-share-backdrop]');
        state.titleEl = root.querySelector('[data-mm-share-title]');
        state.descEl = root.querySelector('[data-mm-share-desc]');
        state.hostEl = root.querySelector('[data-mm-share-host]');
        state.thumb = root.querySelector('[data-mm-share-thumb]');
        state.thumbImg = root.querySelector('[data-mm-share-thumb-img]');
        state.thumbFallback = root.querySelector('[data-mm-share-thumb-fallback]');
        state.btnNative = root.querySelector('[data-mm-share-native]');
        state.btnCopyUrl = root.querySelector('[data-mm-share-copy="url"]');
        state.btnCopyText = root.querySelector('[data-mm-share-copy="text"]');
        state.btnQr = root.querySelector('[data-mm-share-qr]');
        state.qrPanel = root.querySelector('[data-mm-share-qr-panel]');
        state.qrCanvas = root.querySelector('[data-mm-share-qr-canvas]');
        state.qrUrlEl = root.querySelector('[data-mm-share-qr-url]');
        state.qrErrorEl = root.querySelector('[data-mm-share-qr-error]');
        state.manual = root.querySelector('[data-mm-share-manual]');
        state.status = root.querySelector('[data-mm-share-status]');
        state.panel.addEventListener('click', onPanelClick);
    }

    /**
     * 把 collect() 的结果画到面板上：标题/摘要/域名用 textContent；缩略图只在 http(s) 时加载，
     * 加载失败或没有图就显示原创占位；系统分享按钮按 navigator.share 是否可用显示/隐藏。
     * @param {{title:string, description:string, url:string, image:string, host:string}} c
     */
    function renderContent(c) {
        state.titleEl.textContent = c.title;
        state.titleEl.setAttribute('title', c.title);
        state.descEl.textContent = c.description;
        state.descEl.hidden = !c.description;
        state.hostEl.textContent = c.host;
        state.hostEl.setAttribute('title', c.url);
        if (c.description) state.panel.setAttribute('aria-describedby', 'mm-share-desc');
        else state.panel.removeAttribute('aria-describedby');
        // 缩略图：seq 防止上一次图片的 onload/onerror 回调晚到，覆盖了这一次的内容
        var seq = ++state.imgSeq;
        var img = state.thumbImg;
        img.onload = img.onerror = null;
        img.hidden = true;
        state.thumbFallback.hidden = false;
        if (c.image) {
            img.onload = function () { if (seq !== state.imgSeq) return; img.hidden = false; state.thumbFallback.hidden = true; };
            img.onerror = function () { if (seq !== state.imgSeq) return; img.hidden = true; state.thumbFallback.hidden = false; };
            img.setAttribute('src', c.image);
            if (img.complete && img.naturalWidth > 0) { img.hidden = false; state.thumbFallback.hidden = true; }
        } else {
            img.removeAttribute('src');
        }
        // 系统分享：只有 navigator.share 是函数时才显示按钮
        var canNative = typeof navigator.share === 'function';
        state.btnNative.hidden = !canNative;
        state.qrUrlEl.textContent = c.url;
    }

    /**
     * 设置状态行（aria-live 播报）。先清空再延迟写入，保证连续两次同样的提示也会被读屏重新播报。
     * @param {string} msg 中文提示
     * @param {string} [kind] "ok" | "err" | 空
     */
    function setStatus(msg, kind) {
        if (!state.status) return;
        if (state.statusTimer) { clearTimeout(state.statusTimer); state.statusTimer = 0; }
        state.status.textContent = '';
        state.status.className = 'mm-share-status' + (kind ? ' is-' + kind : '');
        if (!msg) return;
        state.statusTimer = setTimeout(function () {
            state.statusTimer = 0;
            if (state.status) state.status.textContent = msg;
        }, 30);
    }

    /**
     * 清除状态行、手动复制框并收起二维码（每次打开/关闭时调用，保持下一次打开干净）。
     */
    function resetAux() {
        if (state.statusTimer) { clearTimeout(state.statusTimer); state.statusTimer = 0; }
        if (state.status) { state.status.textContent = ''; state.status.className = 'mm-share-status'; }
        if (state.manual) { state.manual.hidden = true; state.manual.value = ''; }
        state.qrShown = false; state.qrFor = '';
        if (state.qrPanel) state.qrPanel.hidden = true;
        if (state.qrErrorEl) state.qrErrorEl.hidden = true;
        if (state.btnQr) state.btnQr.setAttribute('aria-expanded', 'false');
        var label = state.overlay ? state.overlay.querySelector('[data-mm-share-qr-label]') : null;
        if (label) label.textContent = '二维码';
    }

    // ------------------------------------------------------------------------
    // 4. 背景滚动锁定：overflow hidden + 滚动条宽度补偿，关闭时恢复原行内样式
    // ------------------------------------------------------------------------
    /**
     * 打开面板时锁住背景滚动：保存 html/body 原来的 overflow 与 body 的 padding-right，再设 hidden；
     * 桌面浏览器有占位滚动条（window.innerWidth - documentElement.clientWidth > 0）时给 body 补同样宽度的右内边距，
     * 避免页面内容因为滚动条消失而横向跳动。已锁定时重复调用是空操作。
     */
    function lockScroll() {
        if (state.scrollLock) return;
        var de = document.documentElement, body = document.body;
        var gap = Math.max(0, window.innerWidth - de.clientWidth);
        state.scrollLock = {
            htmlOverflow: de.style.overflow, bodyOverflow: body.style.overflow,
            bodyPaddingRight: body.style.paddingRight, gap: gap
        };
        de.style.overflow = 'hidden';
        body.style.overflow = 'hidden';
        if (gap > 0) {
            var current = parseFloat(window.getComputedStyle(body).paddingRight) || 0;
            body.style.paddingRight = (current + gap) + 'px';
        }
    }

    /**
     * 恢复 lockScroll() 保存的行内样式（只恢复自己保存过的值，不碰 CSS 文件里的规则）。
     */
    function unlockScroll() {
        var lock = state.scrollLock;
        if (!lock) return;
        state.scrollLock = null;
        var de = document.documentElement, body = document.body;
        de.style.overflow = lock.htmlOverflow;
        body.style.overflow = lock.bodyOverflow;
        body.style.paddingRight = lock.bodyPaddingRight;
    }

    // ------------------------------------------------------------------------
    // 5. 复制（clipboard API → execCommand 兜底 → 显示可选文本框手动复制）
    // ------------------------------------------------------------------------
    /**
     * 老式复制兜底：临时创建一个只读、不可见、tabindex=-1 的 textarea 选中并 execCommand("copy")。
     * 临时节点挂在面板内部（不触发焦点守卫），同步复制后立刻移除并把焦点还给原来的元素。
     * @param {string} text 要复制的文本
     * @returns {boolean} 浏览器报告复制成功为 true
     */
    function legacyCopy(text) {
        var panel = state.panel || document.body;
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.setAttribute('aria-hidden', 'true');
        ta.setAttribute('tabindex', '-1');
        ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;pointer-events:none;';
        var prev = document.activeElement;
        panel.appendChild(ta);
        var ok = false;
        try {
            ta.focus({ preventScroll: true });
            ta.select();
            ta.setSelectionRange(0, text.length);
            ok = document.execCommand('copy') === true;
        } catch (e) { ok = false; }
        if (ta.parentNode) ta.parentNode.removeChild(ta);
        if (prev && prev !== document.body && typeof prev.focus === 'function' && document.contains(prev)) {
            try { prev.focus({ preventScroll: true }); } catch (e2) { /* 忽略焦点恢复失败 */ }
        }
        return ok;
    }

    /**
     * 最后一道兜底：把文本放进面板里的只读文本框并全选，提示用户按 Ctrl+C（手机长按）手动复制。
     * @param {string} text 要复制的文本
     */
    function manualCopy(text) {
        ensureDom();
        state.manual.value = text;
        state.manual.hidden = false;
        try {
            state.manual.focus({ preventScroll: true });
            state.manual.select();
            state.manual.setSelectionRange(0, text.length);
        } catch (e) { /* 选中失败也仍显示文本供手动选择 */ }
        setStatus('没能自动复制：已选中文本，请按 Ctrl+C（手机长按）复制', 'err');
    }

    /**
     * 复制文本并给出中文反馈：navigator.clipboard.writeText 可用就用；被拒绝/不可用/抛错 → legacyCopy → manualCopy。
     * 不会抛出未捕获异常；结果通过 aria-live 状态行播报。
     * @param {string} text 要复制的文本
     * @param {string} okMsg 成功提示（如 "已复制链接"）
     */
    function copyText(text, okMsg) {
        if (!text) { setStatus('没有可复制的内容', 'err'); return; }
        if (state.manual) { state.manual.hidden = true; state.manual.value = ''; }
        var fallback = function () {
            if (legacyCopy(text)) setStatus(okMsg, 'ok');
            else manualCopy(text);
        };
        var clip = navigator.clipboard;
        if (clip && typeof clip.writeText === 'function') {
            var p;
            try { p = clip.writeText(text); } catch (e) { fallback(); return; }
            if (p && typeof p.then === 'function') {
                p.then(function () { setStatus(okMsg, 'ok'); }, fallback);
            } else { fallback(); }
        } else {
            fallback();
        }
    }

    /**
     * 唤起系统分享（navigator.share）：用户取消 AbortError 静默；其它失败提示改用复制链接；进行中忽略重复点击。
     */
    function nativeShare() {
        if (!state.content || state.pendingShare || typeof navigator.share !== 'function') return;
        var c = state.content;
        var data = { title: c.title, text: c.description || c.title, url: c.url };
        state.pendingShare = true;
        var done = function () { state.pendingShare = false; };
        try {
            var p = navigator.share(data);
            if (!p || typeof p.then !== 'function') { done(); setStatus('已打开系统分享', 'ok'); return; }
            p.then(function () { done(); setStatus('已分享', 'ok'); }, function (err) {
                done();
                if (err && err.name === 'AbortError') return;      // 用户在系统面板里取消：不算错误，不提示
                setStatus('系统分享没有完成，可以改用「复制链接」', 'err');
            });
        } catch (err) {
            done();
            if (err && err.name === 'AbortError') return;
            setStatus('系统分享没有完成，可以改用「复制链接」', 'err');
        }
    }

    // ------------------------------------------------------------------------
    // 6. 二维码：按需生成并画到 canvas；展开/收起；超长给出中文提示
    // ------------------------------------------------------------------------
    /**
     * 把矩阵画到面板里的 canvas（白底 + 纯黑模块 + 4 模块静区；内部像素按整数模块尺寸放大，CSS 再缩到约 152px）。
     * @param {{size:number, modules:number[][]}} qr encodeQr 的返回值
     */
    function paintQr(qr) {
        var canvas = state.qrCanvas;
        if (!canvas || !canvas.getContext) return;
        var total = qr.size + QR_QUIET * 2;
        var cell = Math.max(2, Math.floor(336 / total));
        var dim = cell * total;
        canvas.width = dim;
        canvas.height = dim;
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, dim, dim);
        ctx.fillStyle = '#0B0716';
        for (var y = 0; y < qr.size; y++) {
            for (var x = 0; x < qr.size; x++) {
                if (qr.modules[y][x]) ctx.fillRect((QR_QUIET + x) * cell, (QR_QUIET + y) * cell, cell, cell);
            }
        }
    }

    /**
     * 展开/收起二维码区：第一次展开或链接变了才重新编码绘制；超长时在区内显示中文提示并返回 false。
     * 按钮的 aria-expanded 与文字（二维码 / 收起二维码）同步更新。
     */
    function toggleQr() {
        if (!state.content) return;
        if (state.qrShown) {
            state.qrShown = false;
            state.qrPanel.hidden = true;
            state.btnQr.setAttribute('aria-expanded', 'false');
            var labelHide = state.overlay.querySelector('[data-mm-share-qr-label]');
            if (labelHide) labelHide.textContent = '二维码';
            setStatus('已收起二维码', '');
            return;
        }
        var url = state.content.url;
        var qr = (state.qrFor === url && state.qrData) ? state.qrData : encodeQr(url);
        state.qrFor = url;
        state.qrData = qr;
        state.qrShown = true;
        state.qrPanel.hidden = false;
        state.btnQr.setAttribute('aria-expanded', 'true');
        var labelShow = state.overlay.querySelector('[data-mm-share-qr-label]');
        if (labelShow) labelShow.textContent = '收起二维码';
        if (qr) {
            state.qrErrorEl.hidden = true;
            state.qrCanvas.hidden = false;
            paintQr(qr);
            setStatus('已显示二维码，可用手机扫码打开', '');
        } else {
            state.qrCanvas.hidden = true;
            state.qrErrorEl.hidden = false;
            setStatus('当前链接较长，暂时画不出二维码，请用「复制链接」分享', 'err');
        }
    }

    // ------------------------------------------------------------------------
    // 7. 焦点管理：可聚焦列表、Tab 陷阱、Escape、焦点守卫
    // ------------------------------------------------------------------------
    /**
     * 面板内当前可见、可聚焦的控件（按 DOM 顺序）；用于 Tab 循环的首尾判断。
     * @returns {HTMLElement[]}
     */
    function focusables() {
        if (!state.panel) return [];
        var sel = 'a[href], area[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
        var nodes = state.panel.querySelectorAll(sel), out = [];
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (el.hidden || el.getAttribute('aria-hidden') === 'true') continue;
            if (!el.getClientRects().length) continue;
            out.push(el);
        }
        return out;
    }

    // ---- 遮罩点击：只有 pointerdown 与 click 都发生在遮罩/overlay 上才关闭，避免在面板里拖选文字松手到遮罩时误关 ----
    function onOverlayPointerDown(e) {
        state.downOnOverlay = (e.target === state.overlay || e.target === state.backdrop);
    }
    function onOverlayClick(e) {
        if (e.target === state.overlay || e.target === state.backdrop) {
            if (state.downOnOverlay) closePanel('backdrop');
        }
        state.downOnOverlay = false;
    }

    /**
     * 面板内按钮的点击委托：关闭 / 系统分享 / 复制链接 / 复制标题+链接 / 二维码。
     * @param {MouseEvent} e
     */
    function onPanelClick(e) {
        var t = e.target;
        while (t && t !== state.panel) {
            if (t.nodeType === 1) {
                if (t.hasAttribute('data-mm-share-close')) { e.preventDefault(); closePanel('button'); return; }
                if (t.hasAttribute('data-mm-share-native')) { e.preventDefault(); nativeShare(); return; }
                if (t.hasAttribute('data-mm-share-copy')) {
                    e.preventDefault();
                    if (!state.content) return;
                    var mode = t.getAttribute('data-mm-share-copy');
                    if (mode === 'url') copyText(state.content.url, '已复制链接');
                    else copyText(state.content.title + '\n' + state.content.url, '已复制标题和链接');
                    return;
                }
                if (t.hasAttribute('data-mm-share-qr')) { e.preventDefault(); toggleQr(); return; }
            }
            t = t.parentNode;
        }
    }

    // ------------------------------------------------------------------------
    // 8. 打开 / 关闭
    // ------------------------------------------------------------------------
    /**
     * 打开分享面板（或更新已打开面板的内容）。
     * @param {object} [opts] 覆盖项 { title, text, description, url, image }
     * @param {Element} [trigger] 触发元素（点击委托传入）；不传则用当前 document.activeElement
     * 副作用：创建面板 DOM、锁背景滚动、聚焦面板、派发 mm-share:open 事件。
     */
    function openPanel(opts, trigger) {
        ensureDom();
        if (state.isOpen) {
            // 已经打开：不带参数再次 open 保持原样；带参数则更新内容（不重复锁滚动、不覆盖最初的触发按钮）
            if (opts === undefined) return;
            state.content = collect(opts);
            resetAux();
            renderContent(state.content);
            emit('mm-share:open', state.content);
            return;
        }
        if (state.closeTimer) { clearTimeout(state.closeTimer); state.closeTimer = 0; }
        var active = (trigger && trigger.nodeType === 1) ? trigger : document.activeElement;
        state.lastActive = (active && active !== document.body && typeof active.focus === 'function') ? active : null;
        state.content = collect(opts);
        state.isOpen = true;
        resetAux();
        renderContent(state.content);
        state.overlay.hidden = false;
        lockScroll();
        // 强制一次样式计算，让 opacity/transform 从初始值过渡到 .is-open（减少动效时 CSS 已把时长压到 0.001ms）
        void state.overlay.offsetWidth;
        state.overlay.classList.add('is-open');
        try { state.panel.focus({ preventScroll: true }); } catch (e) { try { state.panel.focus(); } catch (e2) {} }
        emit('mm-share:open', state.content);
    }

    /**
     * 关闭分享面板：移出 .is-open，等过渡结束（减弱动效时立即）后隐藏、解锁滚动、清理状态并把焦点还给触发按钮。
     * @param {string} [reason] 关闭来源（"escape" / "button" / "backdrop" / "api"），仅用于事件 detail
     */
    function closePanel(reason) {
        if (!state.isOpen) return;
        state.isOpen = false;
        state.pendingShare = false;
        state.overlay.classList.remove('is-open');
        resetAux();
        var finish = function () {
            state.closeTimer = 0;
            if (state.isOpen) return;                          // 等待期间又被打开：不要隐藏
            state.overlay.hidden = true;
            unlockScroll();
            var back = state.lastActive;
            state.lastActive = null;
            if (back && document.contains(back) && typeof back.focus === 'function') {
                try { back.focus({ preventScroll: true }); } catch (e) { try { back.focus(); } catch (e2) {} }
            }
            emit('mm-share:close', { reason: reason || 'api' });
        };
        if (reduceMotion()) finish();
        else state.closeTimer = setTimeout(finish, 240);       // 与 share.css 的 200ms 过渡 + 少量余量对应
    }

    // ---- 键盘：捕获阶段处理，确保面板打开时页面/游戏收不到按键；Tab 陷阱；Esc 关闭 ----
    /**
     * document 捕获阶段的 keydown 处理器。
     * - 面板打开时：Esc 关闭；Tab 在面板内循环；其它按键只阻止继续传播（不 preventDefault，保留 Ctrl+C 等浏览器默认行为）。
     * - 面板关闭时：只处理非原生触发元素上的 Enter / 空格（原生 button/a 走浏览器自己的 click，不重复处理）。
     * @param {KeyboardEvent} e
     */
    function onKeydown(e) {
        if (state.isOpen) {
            var key = e.key || '';
            if (key === 'Escape' || key === 'Esc' || e.keyCode === 27) {
                e.preventDefault();
                e.stopPropagation();
                closePanel('escape');
                return;
            }
            if (key === 'Tab' || e.keyCode === 9) {
                var f = focusables();
                if (!f.length) { e.preventDefault(); e.stopPropagation(); state.panel.focus(); return; }
                var first = f[0], last = f[f.length - 1], active = document.activeElement;
                var inPanel = state.panel.contains(active);
                if (e.shiftKey) {
                    if (!inPanel || active === first || active === state.panel) { e.preventDefault(); last.focus(); }
                } else {
                    if (!inPanel || active === last || active === state.panel) { e.preventDefault(); first.focus(); }
                }
                e.stopPropagation();
                return;
            }
            // 其它按键不传给下方页面（游戏操作、站点快捷键等），但保留浏览器默认行为
            e.stopPropagation();
            return;
        }
        // 面板关闭时：非原生可点击元素上的 Enter/空格 = 打开分享
        var el = triggerFrom(e.target);
        if (!el) return;
        if (isNativeActivatable(el)) return;
        var k = e.key || '';
        if (k === 'Enter' || k === ' ' || k === 'Spacebar' || e.keyCode === 13 || e.keyCode === 32) {
            e.preventDefault();
            openPanel(readDataAttrs(el), el);
        }
    }

    // ---- 焦点守卫：面板打开期间如果焦点跑到面板外（例如脚本调用 focus），拉回面板 ----
    function onFocusIn(e) {
        if (!state.isOpen || !state.panel) return;
        if (e.target && state.panel.contains(e.target)) return;
        try { state.panel.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
    }

    // ---- 触发按钮：识别、原生可激活判断、data 属性读取、click 委托 ----
    /**
     * 从事件目标向上找最近的 [data-mm-share] 触发元素；找不到返回 null。
     * @param {EventTarget} node
     * @returns {Element|null}
     */
    function triggerFrom(node) {
        var t = node;
        while (t && t !== document && t.nodeType === 1) {
            if (t.hasAttribute && t.hasAttribute('data-mm-share')) return t;
            t = t.parentNode;
        }
        return null;
    }

    /**
     * 该元素是否浏览器原生就会把 Enter/空格转成 click（原生 button / 带 href 的 a / 表单控件 / summary）。
     * 原生元素不需要脚本再处理键盘，否则一次按键会打开两次（open 幂等，但会重复派发事件）。
     * @param {Element} el
     * @returns {boolean}
     */
    function isNativeActivatable(el) {
        var tag = el.tagName;
        if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SUMMARY' || tag === 'SELECT' || tag === 'TEXTAREA') return true;
        if (tag === 'A' && el.hasAttribute('href')) return true;
        return false;
    }

    /**
     * 读取触发按钮上的自定义分享数据：data-share-title/text/description/url/image（也兼容 data-mm-share-xxx）。
     * 没写任何一项时返回 undefined，让 collect() 回退到页面 meta。
     * @param {Element} el
     * @returns {object|undefined}
     */
    function readDataAttrs(el) {
        var keys = ['title', 'text', 'description', 'url', 'image'], out = {}, any = false;
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            var v = el.getAttribute('data-share-' + k);
            if (v === null) v = el.getAttribute('data-mm-share-' + k);
            if (v !== null && String(v).trim() !== '') { out[k] = String(v).trim(); any = true; }
        }
        return any ? out : undefined;
    }

    // ---- document 级 click 委托（冒泡阶段）：点击 [data-mm-share] 打开面板 ----
    function onDocumentClick(e) {
        if (e.defaultPrevented) return;
        var el = triggerFrom(e.target);
        if (!el) return;
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;
        if (state.overlay && state.overlay.contains(el)) return; // 面板内部不算触发
        if (el.tagName === 'A' && el.hasAttribute('href')) e.preventDefault();
        openPanel(readDataAttrs(el), el);
    }

    /**
     * 初始化：给 document 绑定一次委托（click / keydown 捕获 / focusin），并扫描 root 内所有 [data-mm-share]：
     * 非原生触发元素补 role="button"、tabindex="0"（若缺失），所有触发元素补 aria-haspopup="dialog"。
     * 可重复调用（幂等）；动态插入的新按钮可直接再调用 init() 或 MMShare.init(container)。
     * @param {Document|Element} [root] 扫描范围，默认 document
     */
    function bind() {
        if (state.bound) return;
        state.bound = true;
        document.addEventListener('click', onDocumentClick, false);
        document.addEventListener('keydown', onKeydown, true);
        document.addEventListener('focusin', onFocusIn, true);
    }

    function init(root) {
        bind();
        if (document.body) ensureDom();                        // 提前建好隐藏面板：触发按钮上的 aria-controls 立即有效
        var scope = root && root.querySelectorAll ? root : document;
        var nodes = scope.querySelectorAll('[data-mm-share]');
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            var nativeTag = isNativeActivatable(el);
            if (!nativeTag) {
                if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
                if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
            }
            if (!el.hasAttribute('aria-haspopup')) el.setAttribute('aria-haspopup', 'dialog');
            if (state.overlay && !el.hasAttribute('aria-controls')) el.setAttribute('aria-controls', OVERLAY_ID);
        }
    }

    // ------------------------------------------------------------------------
    // 9. 对外 API 与自动初始化
    // ------------------------------------------------------------------------
    window.MMShare = {
        version: VERSION,
        open: function (opts) { openPanel(opts, null); },
        close: function () { closePanel('api'); },
        init: function (root) { init(root); },
        isOpen: function () { return state.isOpen; },
        qrMatrix: function (text) { return encodeQr(text); }
    };

    // 自动初始化：先绑定 document 级委托（document 此刻一定存在），body 就绪后扫描按钮并建好隐藏面板；
    // 脚本无论放在 head（defer）还是 body 末尾都能工作。
    bind();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { init(document); });
    } else {
        init(document);
    }
})();
