/* ============================================================================
 * 文件：08-turnstile-gate.js —— 登录门「我是真人」验证（Cloudflare Turnstile）
 *
 * 它干什么：
 *   在你登录门的第 2 步（选择登录方式）里，插一个小方框 —— 就是别人网站上那个
 *   「点一下，证明你是真人」的东西。**验证通过前，三个登录按钮点了没反应。**
 *
 * 为什么要有它：
 *   · 挡住"脚本 / 机器人"照着页面乱点登录、批量试密码；
 *   · 页面看上去更正规（跟大站一致）。
 *
 * ⚠️ 用法（两步）：
 *   ① 去 Cloudflare 建一个 Turnstile 组件，拿到 site key（形如 0x4AAAAAAAxxxxxxxx），
 *      填到下面 SITE_KEY；
 *   ② 在 index.html 的脚本区加一行：
 *      <script src="/js/home/08-turnstile-gate.js?v=1" defer></script>
 *   **没填 site key 之前，本文件会自动"隐身"** —— 不显示框、不锁按钮，登录一切照旧。
 *
 * 🛡️ 保险（fail-open，绝不影响真人登录）：
 *   · site key 没填 / 还是占位符 → 整段跳过；
 *   · Turnstile 官方脚本 4 秒内没加载出来（网络、广告拦截器都可能）→ 立刻解锁；
 *   · 验证失败或 token 过期 → 重新锁上，点一下还能再验。
 *   ⇒ 宁可少拦一次，也绝不让真人登不进来。
 *
 * 🧩 将来想"真管用"（防住绕过页面的脚本）：把下面拿到的 token
 *   （window.MM_TURNSTILE_TOKEN）交给一个 Cloudflare Worker 调官方接口校验
 *   （https://challenges.cloudflare.com/turnstile/v0/siteverify）—— 那一步才叫"保安"，
 *   现在这一步叫"门面上的框"。
 *
 * 作者：毛毛· 2026-10-07 · v1
 *
 * 【新手补充：现行实现、锁/解锁全表与安全边界（只读注释，不改下面的流程）】
 *   - 被谁加载：index.html 底部 `<script src="/js/home/08-turnstile-gate.js?v=7" defer></script>`（上面用法里的 ?v=1 是旧示例，
 *     当前引用页为 v6）；其他登录页目前没有接这个文件。它在 DOM 就绪后 boot，依赖 index.html 的 #gateStep2
 *     （登录方式页，默认 display:none；外层 #loginGate 可选，用来观察整扇门的显隐）和其中三个 .lg-btn（Google、GitHub、邮箱登录）；自身创建
 *     #mm-turnstile-style、#mm-turnstile-box、#mm-turnstile-widget，并读取全局 window.turnstile（Cloudflare 官方脚本加载后提供）。
 *     【2026-12-27 注】以上段为准：index.html 当前引用的是 ?v=7（本段开头的写法正确），“当前引用页为 v6”是上一版注释时的缓存值，保留作历史。
 *   - 术语：Turnstile 是 Cloudflare 提供的人机验证组件；site key 是可公开写在前端的站点标识（不是密码），
 *     真正校验 token 需要配套的 secret key，只能在服务端/Worker 使用，绝不能把 secret key 写进本文件或 HTML。
 *     token 是 Turnstile 验证通过后发出的短期、一次性凭证，只证明“这个组件刚完成过人机验证”，不等于 Firebase 登录。
 *     fail-open（失效开放）指验证组件缺席、超时或出错时按“放行”处理，优先保住真人能登录；它不是验证通过，后端若要防机器人必须独立校验凭证。
 *   - 正常流程：boot 等 #gateStep2 可见（MutationObserver 监听 style/class）→ begin 注入样式、放框、先锁三按钮 →
 *     加载官方脚本（现用显式 render 模式）→ render 到 #mm-turnstile-widget → 真人完成后 callback 保存 token 并解锁。
 *   - 何时会解锁（fail-open 可用性优先，不是安全放行）：
 *       ① SITE_KEY 为空/含 PLACEHOLDER，或找不到 #gateStep2 → 所有检测和锁定都不启动，登录按钮保持原样；
 *       ② begin 后 4 秒内官方脚本的 load 没回来 → 定时器解锁；之后即使脚本晚到，onload 回调仍会尝试 render；
 *       ③ 官方脚本 onerror、render 缺宿主/缺 window.turnstile、render 同步抛错 → 解锁；
 *       ④ 验证成功 callback(token) → 存 token 并解锁；
 *       ⑤ error-callback → 清空 token 并解锁（出错时宁可放行，不挡真人）；
 *       ⑥ 脚本加载完并调用 render 后，再过 3 秒若宿主不可见或渲染高度 <20px → 判定框没画出来并解锁。
 *     何时重新锁上：只有 expired-callback 会清空 token 并重新锁上三个按钮，让用户重新验证。
 *   - 安全边界（必须知情的现状）：这只是浏览器界面的“软门闩”，不是完整的安全校验。它没有设置按钮原生 disabled，
 *     而是用 data-mm-locked 样式 + document 捕获阶段拦截点击；因此控制台直接调用全局 loginProvider/emailLogin、
 *     篡改 DOM/事件、阻止本脚本执行，或伪造 token/回调，都可能绕过这一层。
 *     按当前仓库，window.MM_TURNSTILE_TOKEN 只由本文件写入/清空，登录流程与后端尚未读取校验它——所以现在只能
 *     降低普通脚本乱点，真正的机器人/爆破防护必须由后端接收 token、拿 secret 调 Cloudflare siteverify 校验，
 *     并独立检查 Firebase 账号状态、限流与权限。不要因为看到“已通过验证”就误以为服务端已经安全。
 *   - 修改注意：不要改 SITE_KEY、回调时序、超时/高度阈值、锁定选择器来“顺手修”；改后同步 index.html 引用版本和
 *     sw.js 缓存版本。本文件的 fail-open 是有意为真人登录可用性保留，收紧前要评审网络受限用户。
 * ========================================================================= */
(function () {
  // IIFE（立即执行函数）隔离配置与内部函数；只向全局写 MM_TURNSTILE_TOKEN（验证回调时），并挂一个 document 点击监听。
  'use strict';

  /* ══════════ 配置：Cloudflare Turnstile site key（2026-10-07 毛毛在 CF 建的组件）══════════ */
  var SITE_KEY = '0x4AAAAAAFQVuWKOu15YEyui'; // 组件：「毛毛的网站 · 登录门」· Managed（点一下我是真人）
  // 上面是 Cloudflare Turnstile 的公开 site key（当前已填真实组件的 key）；Managed 模式由 Cloudflare 决定交互难度。
  // 它是公开标识，不是服务端 secret；修改组件时同时核对 Cloudflare 后台域名白名单，别在源码写 secret。
  var TIMEOUT_MS = 4000; // 官方脚本加载超时 → 自动解锁（fail-open）
  // 4000ms 是等待官方脚本 onload 的宽限：国内/移动网慢或被拦截时不能无限锁着登录按钮；到时只解锁，不取消已发请求。

  // TAG 是 console 日志前缀，方便排查人机验证流程；BOX_ID 是验证框根节点 id，同时用于样式选择器和防重复插入。
  var TAG = '[真人验证]';
  var BOX_ID = 'mm-turnstile-box';

  // 调试日志函数。参数：任意个要打印的值（arguments 类数组，不固定形参）；返回值：无。
  // 拼接 [TAG] 前缀后用 console.log.apply 调原生日志；日志只在浏览器控制台、不上传。console 被禁用或异常时静默。
  // 注意只记录“通过/过期”等状态，不打印 token 本身，避免把一次性凭证写进调试记录。
  function log() {
    try {
      console.log.apply(console, [TAG].concat(Array.prototype.slice.call(arguments)));
    } catch (e) {}
  }

  /* ────────── ① 插入样式（跟登录门风格保持一致，浅色圆角小卡片） ────────── */
  // 注入本模块私有 CSS。参数、返回值：无；副作用：往 document.head 追加 id=mm-turnstile-style 的 <style>，已存在则不重复。
  // 样式只负责外观：圆角半透明卡片、浅色虚线边框、居中排版、提示字号，以及锁定状态下透明度 .45/灰度 .35/禁用手势。
  // 这些视觉信号不能代替逻辑：真正阻止点击的是下面的捕获阶段监听。颜色为中性半透明色，在首页现有背景上保持可读。
  function injectStyle() {
    if (document.getElementById('mm-turnstile-style')) return;
    var st = document.createElement('style');
    st.id = 'mm-turnstile-style';
    // 用数组逐段拼 CSS，再 join('') 合成一条字符串赋给 textContent（不是 innerHTML）；这里不接收任何用户输入。
    // 选择器都限定在 BOX_ID 或 #gateStep2 内，不会误伤留言弹窗等别处同名 .lg-btn；调字号/色值属于视觉改动需单独评审。
    st.textContent = [
      '#' + BOX_ID + '{margin:2px 0 14px;padding:10px 12px;border-radius:12px;',
      'background:rgba(125,135,160,.10);border:1px dashed rgba(125,135,160,.35);',
      'display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}',
      '#' + BOX_ID + ' .mm-ts-tip{font-size:12px;line-height:1.5;opacity:.75;margin:0}',
      '#' + BOX_ID + ' .mm-ts-ok{font-size:12px;opacity:.85;margin:0}',
      '#gateStep2 .lg-btn[data-mm-locked="1"]{opacity:.45;cursor:not-allowed;filter:grayscale(.35)}',
    ].join('');
    document.head.appendChild(st);
  }

  /* ────────── ② 在「选择登录方式」标题下插入验证框 ────────── */
  // 确保验证框存在。参数 step2：#gateStep2 的 DOM 容器（登录方式页）；返回值：现有或新建的 #mm-turnstile-box 元素。
  // 副作用：若旧框不存在就创建并插入 step2。先查 id 防重复调用产生多个 Turnstile 宿主（重复渲染会出多个框/回调冲突）。
  function ensureBox(step2) {
    var old = document.getElementById(BOX_ID);
    if (old) return old;

    var box = document.createElement('div');
    box.id = BOX_ID;
    // innerHTML 只拼本文件写死的静态提示文案、受信任的原创机器人 PNG 与空宿主 div，不含接口、用户名或 token；
    // #mm-turnstile-widget 是稍后 window.turnstile.render(host, …) 的目标，Cloudflare 会把验证组件画到这个 div 内。
    // 第二阶段：🤖 改为 icon-ui-robot 徽章；句尾只作指向下方控件的 👇 装饰直接去掉，不改变提示文字含义与布局顺序。
    box.innerHTML =
      '<p class="mm-ts-tip">' + MMIcon.img('icon-ui-robot') + ' 先证明一下你是真人，再登录</p>' +
      '<div id="mm-turnstile-widget"></div>';

    var h3 = step2.querySelector('h3');
    // 优先插在直接属于 step2 的 h3 后面，让提示紧贴“选择登录方式”；如果 DOM 结构改变找不到，就退到 step2 最前面，保证控件仍在。
    // 判断 parentNode === step2 防止误选更深层无关 h3；insertAdjacentElement('afterend', box) 不破坏原按钮顺序。
    if (h3 && h3.parentNode === step2) h3.insertAdjacentElement('afterend', box);
    else step2.insertBefore(box, step2.firstChild);
    return box;
  }

  /* ────────── ③ 锁 / 解锁三个登录按钮（.lg-btn：谷歌 / GitHub / 邮箱） ────────── */
  // 收集需要随人机验证锁定的登录按钮。参数：无；返回值：新数组，包含 #gateStep2 下所有 .lg-btn（三个登录按钮）。
  // Array.prototype.slice.call 把类数组 NodeList 转成真正数组以使用 forEach；每次重新查询，避免缓存已替换的 DOM 节点。
  // 选择器限定 #gateStep2：留言弹窗的同名 .lg-btn、返回上一步和切换注册的按钮都不在锁定范围。
  function targets() {
    return Array.prototype.slice.call(document.querySelectorAll('#gateStep2 .lg-btn'));
  }

  // 锁定或解锁登录按钮并同步界面。参数 locked：true=未验证时锁上；false=已通过/fail-open 时放开。返回值：无。
  // 副作用：给 targets() 找到的按钮增删 data-mm-locked、aria-disabled、title，并显示/隐藏验证框里的提示行。
  function setLocked(locked) {
    // forEach 回调参数 btn：当前登录按钮元素；给每个按钮统一设置锁定标记。
    // 故意不设置 btn.disabled：原生 disabled 会影响原有绑定/表单提交并打乱样式，改用 data-mm-locked 供 CSS 与点击拦截使用。
    // aria-disabled 让读屏知道当前不可用；data-mm-title 第一次锁定时保存原 title（|| '' 兼容没有 title），解锁时原样还原。
    // locked=false 时只移除标记/恢复 title，不在这里清 token（成功时 token 已保存；过期/错误回调自行清空）。
    targets().forEach(function (btn) {
      if (locked) {
        btn.setAttribute('data-mm-locked', '1');
        btn.setAttribute('aria-disabled', 'true');
        if (!btn.dataset.mmTitle) btn.dataset.mmTitle = btn.title || '';
        btn.title = '请先完成上面的「我是真人」验证';
      } else {
        btn.removeAttribute('data-mm-locked');
        btn.removeAttribute('aria-disabled');
        btn.title = btn.dataset.mmTitle || '';
      }
    });
    // 提示文字是框里的 .mm-ts-tip：解锁后 display:none 隐藏，锁定时用空串恢复样式表默认显示。
    // 它只改提示显隐，不创建/移除整个框；若拦截点击时曾把提示改成红色，解锁不会重置颜色（后续再锁可能仍是上次文字，现状）。
    var tip = document.querySelector('#' + BOX_ID + ' .mm-ts-tip');
    if (tip) tip.style.display = locked ? '' : 'none';
  }

  /* 用捕获阶段的点击拦截：比 disabled 属性更稳（不影响原有 onclick 绑定） */
  // 在 document 上注册一个永久点击监听（第三个参数 true = capture 捕获阶段），不依赖按钮是否已渲染，登录门之后动态显示也能拦到。
  // 回调参数 ev：点击事件对象；无返回值。ev.target 是实际被点的元素，closest 向自身/祖先找是否属于 #gateStep2 内的 .lg-btn；
  // 防止 target 为文本等没有 closest 的对象，先判断存在再调。仅当该按钮 data-mm-locked === '1' 时，才阻止默认行为并停止传播。
  // stopPropagation 在这里会阻止事件继续流向按钮本身，因此按钮内联 onclick 的 loginProvider/emailLogin 不会在锁定时被调用；
  // preventDefault 另外取消可能存在的默认提交行为。解锁时属性被移除，正常点击完全放行，不重写/不清除原有 onclick。
  // 安全提醒：这是前端点击路径的拦截，不是权限校验。脚本可以直接调用全局登录函数或篡改 DOM 绕过，后端仍必须验证身份与限流。
  document.addEventListener(
    'click',
    function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('#gateStep2 .lg-btn') : null;
      if (btn && btn.getAttribute('data-mm-locked') === '1') {
        ev.preventDefault();
        ev.stopPropagation();
        // 找到提示行后把文案改为更明确的操作指导，并标红（#d9534f）让用户知道为什么点了没反应；找不到提示行时仍已拦下点击。
        var tip = document.querySelector('#' + BOX_ID + ' .mm-ts-tip');
        if (tip) {
          // 第二阶段：句首只作指向装饰的 👉 去掉，保留明确的操作指导文字；不需要为纯装饰再生成新图。
          tip.textContent = '请先完成上面的验证（点一下方框）';
          tip.style.color = '#d9534f';
        }
      }
    },
    true
  );

  /* ────────── ④ 加载官方脚本并渲染 ────────── */
  // 加载 Cloudflare 官方 Turnstile 脚本。参数 onload：脚本就绪后要执行的回调（begin 传入的包装回调）；返回值：无。
  // 若页面里已有 window.turnstile（例如之前加载成功或测试替身），直接同步调用 onload() 不重复插脚本；
  // 否则新建 script，async=true 异步下载，defer=true 延迟到解析完成（动态脚本主要按 async 调度），onload 绑定回调，onerror 走 fail-open。
  function loadScript(onload) {
    if (window.turnstile) return onload();
    var s = document.createElement('script');
    // render=explicit：禁止官方脚本自动扫描插入，改用下面 render() 明确指定容器/回调；域名是 Cloudflare 官方 challenges 主机，不加其他来源。
    // 当前没有 crossorigin/integrity，若以后要加 SRI 必须核对官方实际内容；普通非 HTTPS 故障应触发 onerror 或 4 秒超时。
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.defer = true;
    s.onload = onload;
    // 加载失败回调（参数事件对象未使用）：记录日志后立即解锁。可能是网络不可达、广告/脚本拦截器屏蔽 challenges.cloudflare.com；
    // 宁可放弃人机验证也不把真人永久锁在登录门外。失败后不会再自动重试或重新锁，用户仍能正常登录。
    s.onerror = function () {
      log('官方脚本加载失败（网络或拦截器？）→ 解锁，放人进');
      setLocked(false);
    };
    document.head.appendChild(s);
  }

  // 在已插入的宿主里真正渲染 Turnstile 验证组件。参数、返回值：无；失败时记录并解锁（fail-open），不向上抛异常。
  // 前提是 DOM 中已有 #mm-turnstile-widget 且官方脚本定义了 window.turnstile；缺任一都直接放行，避免卡住登录。
  function render() {
    var host = document.getElementById('mm-turnstile-widget');
    if (!host || !window.turnstile) {
      log('未就绪 → 解锁');
      setLocked(false);
      return;
    }
    try {
      // window.turnstile.render(host, options) 由 Cloudflare 在 host 内创建验证框并返回组件编号（这里没保存）。
      // sitekey 必须是上面公开的站点 key；theme:'auto' 让组件按用户/页面外观自动适配，属于显示选项，不改变校验强度。
      // 三个回调都是官方脚本在生命周期里异步调用的，参数、返回值见下；注意 render 调用成功只代表“开始绘制/等待用户”，
      // 绝不等于验证已完成；此刻按钮仍保持 begin 里设的锁定，直到成功 callback 或失败回退。
      window.turnstile.render(host, {
        sitekey: SITE_KEY,
        theme: 'auto',
        // 验证成功回调。参数 token：Cloudflare 签发的验证凭证字符串；无返回值。
        // 把 token 存到全局 window.MM_TURNSTILE_TOKEN，供将来登录/后台用 Worker 向官方 siteverify 校验（当前仓库尚未消费它）；
        // 然后解锁按钮，允许用户点击谷歌/GitHub/邮箱登录。仅写全局并不能让 token 自动生效，也绝不能在此文件放服务端 secret。
        callback: function (token) {
          window.MM_TURNSTILE_TOKEN = token; // 将来交给 Worker 校验用
          log('验证通过 ✅');
          setLocked(false);
        },
        // token 过期回调：无参数、无返回值。清空旧的 window.MM_TURNSTILE_TOKEN，再重新锁定三个按钮，让用户重新完成人机验证。
        // 与 error-callback 的 fail-open 不同，这里明确不放过。
        'expired-callback': function () {
          window.MM_TURNSTILE_TOKEN = '';
          log('验证过期，重新锁上');
          setLocked(true);
        },
        // 验证出错回调（如挑战加载失败/内部错误）：无参数、无返回值。先清掉不可信/旧的 token，再解锁放真人继续登录——
        // 可用性优先的 fail-open 策略，会弱化机器人拦截；这是有意设计，不是可顺手改成更严格的地方。
        'error-callback': function () {
          window.MM_TURNSTILE_TOKEN = '';
          log('验证出错 → 解锁，放人进（fail-open）');
          setLocked(false);
        },
      });
      log('已渲染，等待真人点击');
    } catch (e) {
      // render 同步抛错（SDK 不兼容、配置错误、宿主被扩展改写等）同样记录 message 并解锁，保证不影响登录；回调里的日志不打印 token。
      log('渲染异常 → 解锁', e && e.message);
      setLocked(false);
    }
  }

  /* ────────── ⑤ 入口 ────────── */
  /* 元素真的"看得见"吗？（隐藏容器里渲染 Turnstile 会得到 0 尺寸的框） */
  // 判断元素是否实际显示。参数 el：DOM 元素或 null；返回值：Boolean，可见为 true，否则 false。
  // 先查 offsetParent !== null：对 display:none（隐藏的 #gateStep2）通常为 null；但 position:fixed 元素也可能 offsetParent 为 null，
  // 所以补 getClientRects().length>0 兼容这类布局。不是为了测身份，而是避免在 display:none 容器里初始化验证框导致尺寸为 0/行为异常；
  // 纯页面视觉判断，元素滚出视口仍是可见的，不要求出现在当前屏幕内。
  function isVisible(el) {
    return !!(el && (el.offsetParent !== null || el.getClientRects().length > 0));
  }

  /* 真正开工：第 2 步显示出来之后才渲染 + 锁按钮 */
  // 启动整个模块。参数 step2：可见的 #gateStep2 容器；返回值：无。
  // 副作用：注入样式/框、锁登录按钮、加载外部脚本、设置两层兜底定时器，并为 render 的三个回调绑定全局 token/锁状态。
  function begin(step2) {
    injectStyle();
    ensureBox(step2);
    setLocked(true); // ⭐ 到这一步才锁：保证"看得见框"时按钮才是灰的

    // done 只表示“官方脚本的 load 回调已到（loadScript 的 onload 已执行）”，不是“验证成功”；成功后通过 callback/timer 各自解锁。
    // 4 秒定时器在 begin 调 loadScript 之前就已登记：到时若脚本仍未 onload，就记录并解锁，防止外网脚本被拦截导致按钮永久灰掉。
    // 注意超时只解锁，不把 done 置真也不删除 script 标签；若脚本晚到，其 onload 回调仍会执行并尝试 render（保持原流程）。
    var done = false;
    var timer = setTimeout(function () {
      if (!done) {
        log('超时未就绪 → 解锁（fail-open）');
        setLocked(false);
      }
    }, TIMEOUT_MS);

    // 传给 loadScript 的包装回调：官方脚本已加载（或 window.turnstile 已有）后触发；无显式参数、返回值。
    // 把 done 置真并清掉 4 秒加载超时；然后尝试 render。即使此处只“开始渲染”，按钮仍是锁的，需要等验证成功回调才解锁。
    loadScript(function () {
      done = true;
      clearTimeout(timer);
      render();
      // 兜底第二层：渲染完 3 秒后框若仍无尺寸，说明没画出来 → 解锁，绝不挡人
      // 回调无参数、无返回值：3 秒给组件足够时间画出 iframe（网络慢时可能更久，但可用性优先）。
      // 宿主不可见，或实际渲染高度小于 20px（Cloudflare 正常框远高于 20，空白/被扩展藏掉通常 0px），就判定未画出并解锁；
      // 这是第二层可用性兜底，不第二次 render，也不是对 token 的校验；已成功渲染时高度足够，不会误解除待验证状态。
      setTimeout(function () {
        var host = document.getElementById('mm-turnstile-widget');
        if (!isVisible(host) || host.getBoundingClientRect().height < 20) {
          log('框没画出来（拦截器 / 网络）→ 解锁（fail-open）');
          setLocked(false);
        }
      }, 3000);
    });
  }

  // 入口初始化。参数、返回值：无。副作用：检查配置/登录门结构，注册 MutationObserver，可能最终调用 begin。
  function boot() {
    // 防呆隐身：SITE_KEY 为空或仍含全大写字符串 PLACEHOLDER 就完全不启用，不插框、不锁按钮、不加载 Cloudflare 脚本。
    // 当前文件已配置真实 key；这段用于配置缺失的旧部署/占位符场景，失败方向是不影响正常登录。
    if (!SITE_KEY || SITE_KEY.indexOf('PLACEHOLDER') >= 0) {
      log('site key 还是占位符 → 本功能隐身，登录照旧');
      return;
    }
    var step2 = document.getElementById('gateStep2');
    if (!step2) {
      log('没找到 gateStep2（登录门结构变了？）→ 跳过');
      return;
    }

    var started = false;
    // 懒启动函数：等 #gateStep2 真正可见才只启动一次。参数（观察器回调传入的变更列表/实例）不使用；返回值：无。
    // started 防止多个 style/class 变化或观察器触发多次 begin（重复 render 会生成多个 Turnstile 实例与回调）；
    // 若还没可见就直接返回，等后续祖先/自身显隐变化再次触发；一旦 started=true 就不重置，模块生命周期只启动一次。
    function tryStart() {
      if (started || !isVisible(step2)) return;
      started = true;
      log('第 2 步已显示 → 开始渲染验证框');
      begin(step2);
    }

    // 盯住登录门的显隐变化：gateStep2 默认 display:none，点了「🔐 登录」才显示
    // MutationObserver 是浏览器的 DOM 变更观察器；回调是 tryStart，只观察属性变化中的 style/class，不监听子节点或输入。
    // 单独盯 step2：login.js 的 gateLogin() 直接把它切到 display:block，会触发自身属性变化。再盯外层 #loginGate（若存在）：
    // 整扇登录门由 display:none ↔ flex 切换时，step2 自身属性可能没变，但祖先可见性变了，所以也要重算 isVisible。
    // 这两个观察器在页面生命周期内不 disconnect；启动后 tryStart 有 started 保护，后续登录门开关不会重复初始化或重新上锁。
    try {
      var mo = new MutationObserver(tryStart);
      mo.observe(step2, { attributes: true, attributeFilter: ['style', 'class'] });
      var gate = document.getElementById('loginGate');
      if (gate) mo.observe(gate, { attributes: true, attributeFilter: ['style', 'class'] });
      log('已挂上监听，等第 2 步出现');
    } catch (e) {
      // 个别很老的浏览器没有 MutationObserver 或 observe 抛错：记录后退回只直接尝试一次 tryStart。
      // 此时没有监听兜底；启动那一刻若登录门还隐藏，就不会锁按钮（fail-open，不影响正常登录），不要误以为仍会自动观察。
      log('MutationObserver 不可用，退回直启', e && e.message);
    }

    tryStart(); // 万一第 2 步一开始就是显示的
  }

  // 兼容动态加载：readyState 为 loading 时注册 DOMContentLoaded 的一次性回调 boot（事件对象不使用、无返回值）。
  // index.html 用 defer 加载；defer 脚本执行时 readyState 通常已是 interactive，故实际走 else 立即 boot；若提前同步执行仍在 loading 则等事件。
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
