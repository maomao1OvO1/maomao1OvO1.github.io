/* 🎙️ 声库网页版 Service Worker：静态资源 + 模型缓存（下载一次，之后离线可用）
 * 【用途】Service Worker（SW，跑在网页后台的代理脚本）替声库网页拦截网络请求：
 *   缓存页面运行所需的 wasm/脚本，并把约 170MB 的离线 TTS 模型留在本机，让第二次打开不再下载、断网也能本地合成。
 *   SW 只负责静态资源缓存与回退，不参与合成，也不会上传任何文本。
 * 【加载/调用方】tts-web/app.js 末尾用 navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }) 注册；
 *   作用域是 tts-web/ 目录（SW 脚本所在目录），只影响该页及其子路径。
 * 【依赖接口】self.addEventListener、caches（Cache Storage，浏览器本地缓存仓库）、clients.claim()、fetch、URL。
 * 【主要流程】
 *   ① install：把 CORE 预缓存清单逐个取回并写入名为 VERSION 的缓存，再 skipWaiting 立即激活新版；
 *   ② activate：删掉旧版本缓存（保留 MODELS_CACHE），再 clients.claim 接管已经打开的页面；
 *   ③ fetch：模型请求走「缓存优先→网络→写模型缓存」；页面导航走「网络优先→断网回退缓存」；
 *      其余同源 GET 静态资源走「缓存优先 + 后台刷新」。
 * 【策略术语】cache-first（缓存优先）＝先查本地缓存，命中就直接用、不再上网；network-first（网络优先）＝先上网，
 *   拿到就返回（失败再去缓存找）；stale-while-revalidate（后台刷新）＝先把旧缓存立刻交给页面，同时后台取新版本写入缓存、
 *   下次访问才拿到新版。三种策略的取舍都是“快 / 新 / 省流量”的平衡，下面各分支注释分别说明原因。
 * 【修改注意点】
 *   - 改了页面、app.js、tts-worker.js、wasm 胶水等任意预缓存/静态资源后，必须同步递增 VERSION（当前 tts-web-v38），
 *     并更新 index.html 里引用脚本的 ?v=（app.js?v=31、tts-worker.js?v=24、php2lex.js?v=22 等）以及 app.js 里 Worker 的 ?v=，
 *     否则老访客的浏览器会继续用旧缓存，出现「改了没生效」。
 *     【2026-12-27 下午注】app.js 当时升级过一版（下载进度按字节单调推进、失败保留进度并可重试、进度条亮暗配色）。
 *     【2026-12-27 晚注】app.js 升到 ?v=31（下载速率/mm:ss 剩余时间、AbortController 取消下载、清理模型缓存入口），
 *     VERSION 升到 tts-web-v38；CORE 里的 app.js 条目改为一并带上 ?v=31，与页面脚本请求的完整 URL 对齐（静态缓存按含查询串的 URL 匹配）。
 *     CORE 没有新增/改名文件（取消/清理按钮与样式写在内联 HTML/style，没有独立 CSS/JS）。
 *     MODELS_CACHE 保持 tts-web-models-v7 不变，老访客已下载的 170MB 模型不会因为这次页面更新被清掉；页面「清理模型缓存」
 *     也只按 tts-web-models-* 前缀删除模型缓存，不会动 VERSION（tts-web-v38）或主站 maomao-v*。
 *   - MODELS_CACHE 故意和 VERSION 分开管理：只有模型内容/存放布局变化时才递增它（当前 tts-web-models-v7），
 *     不要跟着每次发版一起改，否则会把用户已下载的 170MB 模型一起清掉，逼他们重新下载。
 *   - CORE 里的每一项都必须真实存在且可访问：addAll 是原子操作，只要有一项失败，本次安装就整体失败、新 SW 不生效。
 *   - 不要随手改动匹配规则或缓存键，否则旧缓存可能匹配不到、白占存储空间。
 */
const VERSION = 'tts-web-v38';   // 2026-12-27 晚：TTS 下载速率/剩余时间、取消下载、清理模型缓存入口（index.html 内联样式+结构、app.js?v=31）；模型缓存 MODELS_CACHE 不变
const MODELS_CACHE = 'tts-web-models-v7';
/* 预缓存清单 CORE：SW 安装时一次性取回的页面运行骨架。
 * './'、'./index.html' 是页面壳；'./app.js?v=31' 是主线程 UI（与页面引用保持一致）；'./tts-worker.js' 是合成 Worker；
 * './sherpa-onnx-wasm-main-tts.js/.wasm/.data' 依次是 wasm 胶水脚本、wasm 字节、打包的数据文件；
 * './sherpa-onnx-tts.js' 是 JS 绑定。2026-12-26 起页面不再加载登录/Firebase/站长欢迎动画，因此清单也移除它们。
 * 这里没有列 php2lex.js（它以 ?v=22 直接加载）：它不进预缓存，首次请求时由下面的静态资源分支纳入缓存。 */
const CORE = [
  './',
  './index.html',
  './app.js?v=31',  // 与 index.html 的 script src="app.js?v=31" 完全一致，安装后首访也能直接命中；改 app.js 时同步改这里
  './tts-worker.js',
  './sherpa-onnx-wasm-main-tts.js',
  './sherpa-onnx-wasm-main-tts.wasm',
  './sherpa-onnx-wasm-main-tts.data',
  './sherpa-onnx-tts.js',
  // 第二阶段：TTS 动态状态里的机器人/播放/警告图标来自站点根目录的原创徽章助手，离线也可用。
  // 【2026-12-27 注】这两个 URL 以 / 开头，位于站点根目录、不在 tts-web/ 作用域内；同一个 Service Worker 仍可预缓存并返回同源请求。
  // 站点根目录通用的图标/样式改了版本号时，记得同步这两行的 ?v=（本轮不改版本号）。
  '/site-icons.css?v=1',
  '/site-icons.js?v=1'
];

/* install 事件：预缓存 CORE 里的全部资源。
 * addAll 会并发抓取并写入 VERSION 缓存；waitUntil 让浏览器等缓存完成再结束安装；
 * skipWaiting 让新版本无需等旧页面全部关闭就进入待接管状态，配合 activate 里的 claim 尽快生效。 */
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

/* activate 事件：清理旧缓存并接管现有页面。
 * keys.filter 只留下当前 VERSION（页面/运行时静态资源）和 MODELS_CACHE（大模型）两类缓存，其余旧版本缓存全部删除；
 * clients.claim 让尚未刷新的已打开页面也立刻归这个 SW 控制，避免旧页面继续被旧缓存/旧逻辑牵着走。 */
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== VERSION && k !== MODELS_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

/* fetch 事件：经过本 SW 作用域的请求都会先到这里，按下面的优先级分流。
 * 是否属于「模型」只看请求 URL：模型既可能放在同源 models/，也可能来自公开模型托管仓（raw/githubusercontent 等）。 */
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  /* 模型判定（四类任一命中即算）：
   * ① 路径含 /assets/ 或 /models/：同源静态目录里的模型/运行时大文件；
   * ② 后缀为 .onnx 或 .fst（忽略大小写）：MeloTTS 模型本体及日期/数字/电话/多音字规则 FST；
   * ③ GitHub Releases 资源、LFS 对象、release 下载链接；
   * ④ 本项目公开模型仓 maomao-site-assets 的 raw 地址（tts-web/app.js 的默认线上模型源）。
   * 跨域模型靠这一组规则也能进入专门的 MODELS_CACHE，和页面壳缓存分开，发版时不必重下。
   * 【2026-12-27 注】正则末尾的 i 表示忽略大小写（.ONNX、.FST 也命中）；第③条的 .+ 匹配 releases 下的任意仓库路径，
   * 只用来判断“这是不是大模型/发布附件”，不校验文件内容。 */
  const isModel =
    url.pathname.includes('/assets/') ||
    url.pathname.includes('/models/') ||
    url.pathname.match(/\.(onnx|fst)$/i) ||
    /releases\.githubusercontent|objects\.githubusercontent|github\.com\/.+releases\/download|raw\.githubusercontent\.com\/maomao1OvO1\/maomao-site-assets/i.test(url.href);

  if (isModel) {
    // 模型：缓存优先，没缓存走网络并写入模型缓存
    /* cache-first（缓存优先）：命中直接返回，不再走网络 → 模型只在第一次下载，之后离线可用；
     * 未命中才 fetch，并在落缓存前 clone 一份（响应体只能消费一次，不 clone 页面就拿不到内容）。
     * 只缓存 200（正常同源响应）或 opaque（status=0 的跨域不透明响应）；其余状态（404/500 等）原样返回不缓存，
     * 免得把失败响应永久钉进缓存。注意 opaque 响应页面脚本读不到内容，所以模型源仍需返回 CORS 头（见 app.js）。 */
    e.respondWith(
      caches.open(MODELS_CACHE).then((cache) =>
        cache.match(e.request).then((hit) => {
          if (hit) return hit;
          return fetch(e.request).then((res) => {
            if (res && (res.status === 200 || res.type === 'opaque')) {
              cache.put(e.request, res.clone());
            }
            return res;
          });
        })
      )
    );
    return;
  }

  /* 非模型的动态请求不碰：只接管同源 GET 静态资源。
   * 跨域请求（公开模型源、外部统计等）和 POST/PUT 等写请求直接放行，避免把非本站资源或动态数据错误缓存。 */
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;

  /* 页面导航：网络优先（2026-09-15 加）—— 原来导航也走 cache-first，改完页面老用户要二次访问才看到新版。 */
  if (e.request.mode === 'navigate') {
    /* 网络优先：先向站点要最新 HTML，只有 200 且 basic（同源正常响应）才顺手更新缓存；
     * 断网或请求失败时 .catch 回退到 caches.match 里任意缓存命中的旧页面，保证离线仍能打开。
     * 【2026-12-27 注】CORE 里同时预缓存了 './' 与 './index.html'：访客分别用 /tts-web/ 和 /tts-web/index.html 打开时，
     * 离线回退的 caches.match(e.request) 按完整 URL 精确匹配，两条都要有货才能都命中。
     * 另外这里写缓存的 caches.open(VERSION) 没有 await，属于“顺手更新”；即使写入失败也不影响本次返回的页面。 */
    e.respondWith(
      fetch(e.request).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          caches.open(VERSION).then((c) => c.put(e.request, res.clone()));
        }
        return res;
      }).catch(() => caches.match(e.request))
    );
    return;
  }

  // 静态资源：缓存优先 + 后台更新（页面资源改动靠 bump VERSION 失效）
  /* stale-while-revalidate（先给缓存、同时后台刷新）：命中就先返回旧版，保证首屏快；
   * 同时总会发一次 fetch，成功且为同源 200 就更新 VERSION 缓存，下次访问拿到新版；失败则吞掉错误、回退到旧的 hit。
   * 注意这里的缓存键是完整请求 URL（含 ?v= 查询串）：所以改脚本内容后必须同时改引用处 ?v= 并递增 VERSION，
   * 否则旧文件名+旧缓存仍会继续命中；没有命中时 hit 为 undefined，会直接用 refresh 的网络结果。 */
  e.respondWith(
    caches.match(e.request).then((hit) => {
      const refresh = fetch(e.request).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          caches.open(VERSION).then((c) => c.put(e.request, res.clone()));
        }
        return res;
      }).catch(() => hit);
      return hit || refresh;
    })
  );
});
