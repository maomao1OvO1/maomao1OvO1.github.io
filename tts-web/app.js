/* 🎙️ 声库实验室 · 网页版 —— 主线程 UI（模板：games/tts.html，云端部分剔除）
 * 引擎/合成在 tts-worker.js（Web Worker），主线程专注：进度条、预计等待、预计剩余、预计完成时间
 * 音色（pitch）与音量（applyVolume）：与云端 tts.js 相同的采样处理（照搬，保证听感一致）
 * 【用途】声库实验室网页版的主线程脚本：管理输入、滑块、进度、试听、下载、读音纠正等界面；
 *   真正加载模型与合成都在 tts-worker.js 里做，主线程只通过 postMessage 与它通信。
 * 【加载/调用方】tts-web/index.html 在 php2lex.js 之后用 script 标签加载本文件（app.js?v=29）。
 *   整段代码包在一个立即执行函数表达式（IIFE：定义后马上执行的匿名函数）里，避免局部变量泄漏到全局；
 *   2026-12-26 起本页对所有人公开，不再有登录门禁、Firebase 依赖或 __ttsGate* 全局约定；脚本加载后直接启动本地 Worker。
 * 【依赖的 DOM id】hint、text、speed/speedV、volume/volumeV、pitch/pitchV、noise/noiseV、noiseW/noiseWV、
 *   silence/silenceV、pLow/pNor/pHigh、eta、lexText/lexSave/lexMsg、go、dl、progWrap/progBar/progPct/progTxt、
 *   status、playerWrap/player/fileinfo。这些 id 都由 index.html 提供，脚本开头就取到并调用 addEventListener，
 *   所以改名要两边同步，缺元素会在初始化时直接报错。
 * 【依赖的浏览器接口】localStorage（本机键值存储，键 ttsPrefs、ttsLex）、Worker、Blob/URL.createObjectURL、
 *   navigator.serviceWorker、audio 元素；可选全局 window.TTS_MODEL_BASE（自定义模型源）；依赖 php2lex.js 的 pyToLexiconLine。
 * 【主要流程】
 *   ① 取 DOM、绑定滑块/按钮/文本输入，读取上次音效偏好，注册 Worker 消息回调与 Service Worker；
 *   ② 直接 startWorker() 创建 Worker；Worker 要模型时 downloadModels() 串行下载
 *      （流式报告字节进度，再把模型 buffer 所有权转移给 Worker），收到 ready 才允许合成；
 *   ③ 点「合成」把文字、语速与三项音效参数发给 Worker；收到 synth-ok 的 Float32 采样后先变调再调音量、
 *      编码成 WAV Blob，生成试听 URL 并启用下载；失败在状态栏提示并恢复按钮；
 *   ④ 「读音纠正」把用户输入解析成 lexicon 行，替换/追加到原始 lexicon.txt 文本后发给 Worker 热重载引擎。
 * 【隐私】文字只经 postMessage 交给同源 Worker、在本机浏览器内合成，不会上传任何服务器；模型首次从公开仓库或
 *   本地 models/ 下载（约 170MB），之后靠浏览器/Service Worker 缓存；localStorage 只存音效偏好与读音纠正文本。
 * 【修改注意点】
 *   - 改本文件后同步递增 index.html 的 app.js?v=29 与 sw.js 的 VERSION；改 worker/php2lex/wasm 同样要同步引用处 ?v= 与 VERSION。
 *   - 改模型文件名/大小/分卷要同时对齐 tts-worker.js 的 MODEL_FILES 与这里的 name/parts/size；模型 URL 的 ?v=3 与 sw.js 的模型缓存配套。
 *   - 采样处理（pitchShift/applyVolume/toWav）与云端 tts.js 保持一致；其中的阈值、缩放系数和 WAV 头不要随手改，会改变听感或文件格式。
 *   - 滑块默认值需与 tts-worker.js 的 ttsParamsDefault() 及 index.html 的 value 一致。
 *   - 读音纠正依赖下载 lexicon.txt 时留下的 baseLex 原文；调整 downloadModels 的流程时注意保留这个赋值。
 */
(function () {
  'use strict';

  /* 取 DOM（文档对象模型，即页面元素树）的快捷方式：按 id 返回元素。下面在脚本一开始就解析并缓存这些引用；
   * 对应的 id 必须与 index.html 里的标签一致。 */
  var $ = function (id) { return document.getElementById(id); };
  /* 输入/参数/按钮：hint 顶部提示、text 要合成的文字、speed/volume/pitch/noise/noiseW/silence 六个滑块（语速/音量/音色/情绪/韵律/停顿）、
   * go 合成按钮、dl 下载按钮。 */
  var hintEl = $('hint'), textEl = $('text');
  var speedEl = $('speed'), volumeEl = $('volume'), pitchEl = $('pitch');
  var noiseEl = $('noise'), noiseWEl = $('noiseW'), silenceEl = $('silence');
  var goBtn = $('go'), dlBtn = $('dl');
  /* 进度与状态：progWrap 进度区容器、progBar 填充条、progPct 百分比文字、progTxt 阶段说明、eta 预计生成时间、status 状态栏。 */
  var progWrap = $('progWrap'), progBar = $('progBar'), progPct = $('progPct'), progTxt = $('progTxt');
  var etaEl = $('eta'), statusEl = $('status'), player = $('player'), fileInfo = $('fileinfo');
  /* playerWrap 是音频播放器所在区块（生成成功才显示）；lexTextEl/lexSaveBtn/lexMsgEl 是「读音纠正」的输入框、保存按钮、提示文字。 */
  var playerWrap = $('playerWrap');
  var lexTextEl = $('lexText'), lexSaveBtn = $('lexSave'), lexMsgEl = $('lexMsg');

  /* 页面内界面过渡统一交给全站 window.MMTransition（只淡入淡出 opacity，节奏用公共默认值）。
   * 这些助手只改视觉层：原来的显隐、禁用和业务状态都先同步设置；没有公共助手或用户开启减弱动效时，
   * MMTransition 自己不播放动画（无助手则直接显隐），流程不变。 */
  function fadeUpdate(el) {
    if (!el || !window.MMTransition) return;
    // 同一行文字连续更新时让本轮淡入播完，不反复把透明度打回 0；已经播完后下一次更新再柔和出现。
    if (!el.classList.contains('mm-fade-in')) window.MMTransition.fadeIn(el);
  }
  function showPanel(el) {
    if (!el) return;
    // 正在淡出的面板也算“尚未显示”：重新显示时先取消旧隐藏定时器，再完整淡入，避免闪一下就消失。
    var wasHidden = el.style.display === 'none' || el.classList.contains('mm-fade-out');
    el.style.display = 'block';
    if (wasHidden && window.MMTransition) window.MMTransition.fadeIn(el);
  }
  function hidePanel(el) {
    if (!el || el.style.display === 'none' || el.classList.contains('mm-fade-out')) return;
    // 淡出期间不重复重启；真正把 display 置 none 等淡出结束。没有助手时立即隐藏，保持原显隐语义。
    if (window.MMTransition) {
      window.MMTransition.fadeOut(el, function () { el.style.display = 'none'; });
    } else {
      el.style.display = 'none';
    }
  }
  /* 读音纠正提示只有文字/颜色状态，没有可折叠区域；更新时和状态栏用同一套淡入，不延迟 Worker 的处理。 */
  function setLexMessage(txt, cls) {
    var changed = lexMsgEl.textContent !== txt || lexMsgEl.className !== cls;
    lexMsgEl.textContent = txt;
    lexMsgEl.className = cls;
    if (changed && txt) fadeUpdate(lexMsgEl);
  }

  /* worker：后台合成线程；ready：是否已收到 Worker 的 ready（模型与引擎就绪，才允许点合成）；
   * lastWav：最后一次合成成功的 WAV Blob（下载按钮直接用它）；curObjUrl：当前试听用的 blob URL，
   *   每次换新音频前要 revokeObjectURL 释放，否则旧音频的内存一直被占着；syncing：是否正在合成（防连点/重入）；
   *   【2026-12-27 注】Blob 是浏览器里“一块只读的二进制数据”（这里是一段 WAV 文件内容）；blob URL 是 URL.createObjectURL
   *   为它在内存里生成的临时本地地址（形如 blob:…），只在当前页面有效，#player 的 src 就指向它，页面关闭或 revoke 后失效。
   * baseLex：下载时想保留的原始 lexicon.txt 文本，作为读音纠正的替换底稿（赋值处的实际执行情况见 downloadModels 注释）。 */
  var worker = null, ready = false;
  var lastWav = null, curObjUrl = null;
  var syncing = false;
  var baseLex = null;   // 原始 lexicon.txt 文本（下载时保留）
  // 2026-12-26：模型下载失败后后台可能还会迟来几条「准备中」阶段消息；用此标记忽略它们，
  // 避免底部进度区把刚显示的自然失败提示又覆盖成「正在准备…」，状态栏仍保持失败原因。
  var modelLoadFailed = false;

  // ================= 模板同款：进度条平滑动画 + 状态显示 =================
  /* dispW 是进度条当前画出来的百分比，progTarget 是阶段实际目标，ANIM 是 setInterval 返回的定时器编号。 */
  var dispW = 0, progTarget = 0, ANIM = null;
  /* 让进度条平滑追近目标值（每 300ms 刷新一次）：
   * 每次走剩余差距的 15%，但至少 0.5，避免快接近目标时肉眼几乎不动；非有限或负数一律纠回安全值
   * （防 NaN 把宽度写成 NaN%）；progTarget 到 100 就直接显示 100。副作用：重置唯一的 setInterval 定时器，
   * 先 clearInterval 旧的，防止多次调用叠加出多个定时器。 */
  function startAnim() {
    if (ANIM) clearInterval(ANIM);
    dispW = 0;
    ANIM = setInterval(function () {
      if (!isFinite(progTarget) || progTarget < 0) progTarget = 5;
      if (!isFinite(dispW) || dispW < 0) dispW = 0;
      if (progTarget >= 100) dispW = 100;
      else {
        var step = Math.max((progTarget - dispW) * 0.15, 0.5);
        dispW = Math.min(progTarget, dispW + step);
      }
      setProgW(dispW);
    }, 300);
  }
  /* 把当前显示百分比真正画到进度条上：v 先做有限数检查并夹到 0~100，非法值当 0；
   * 写 #progBar 的 style.width 与 #progPct 的取整文字。try/catch 静默兜底，避免元素缺失或样式受限时打断流程。 */
  function setProgW(v) {
    try {
      v = isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
      progBar.style.width = v + '%';
      progPct.textContent = Math.round(v) + '%';
    } catch (e) {}
  }
  /* 显示进度区域并设置目标百分比 pct 与说明文字 txt：先显示 #progWrap，再启动平滑动画、更新 #progTxt。
   * 只改 progTarget 目标值，真实宽度由 startAnim 每 300ms 逐步追赶。 */
  function showProg(pct, txt) {
    // 记录是否已经可见，避免面板刚淡入时又给内部说明叠加一层淡入而显得过暗。
    var wasShown = progWrap.style.display !== 'none' && !progWrap.classList.contains('mm-fade-out');
    var oldTxt = progTxt.textContent;
    showPanel(progWrap);
    progTarget = pct;
    startAnim();
    progTxt.textContent = txt;
    if (wasShown && oldTxt !== txt) fadeUpdate(progTxt);
  }
  /* 隐藏进度区（#progWrap）；不改缓存的显示宽度/progTarget，下次 showProg 会重新设置。 */
  function hideProg() { hidePanel(progWrap); }
  /* 更新状态提示文字并切换样式：txt 为空显示空串；cls 可为 'ok' 或 'err'，拼在基础类名 'msg' 后面
   * （对应 index.html 里 .msg.ok 绿色、.msg.err 红色）。副作用只有写 #status 的 DOM。 */
  function setStatus(txt, cls) {
    var oldTxt = statusEl.textContent, oldCls = statusEl.className;
    statusEl.textContent = txt || '';
    statusEl.className = 'msg' + (cls ? ' ' + cls : '');
    // 显示/更新时淡入；清空状态仍同步执行，不能让旧提示在淡出期间盖住新的流程状态。
    if (statusEl.textContent && (oldTxt !== statusEl.textContent || oldCls !== statusEl.className)) fadeUpdate(statusEl);
  }

  /* ===== 2026-12-26 第六轮：显示层文案翻译（不改 Worker 协议、进度百分比和业务逻辑） =====
   * 目的：访客只看到「正在准备语音模型…」「模型没下载好，检查一下网络再试」这类人话，
   * 不把 wasm、glue、engine ready、HTTP 404、model.part1 等内部细节直接写进页面。
   * 技术细节只放 console.warn 供维护排查，不拼进 DOM。 */
  function plainStageMessage(msg) {
    var raw = String(msg == null ? '' : msg).replace(/\s+/g, ' ').trim();
    if (!raw) return '正在准备语音模型…';
    // 纯 ASCII 或带内部关键词（wasm/glue/engine/runtime 等）的阶段输出一律翻译成同一句 visitor 文案。
    if (/^[\x00-\x7F]+$/.test(raw) || /wasm|glue|engine|loading|ready|runtime|sherpa|Module/i.test(raw)) return '正在准备语音模型…';
    // Worker 新发的慢速安抚/故障提示本身已是中文人话，直接展示；含旧式英文细节时兜底为准备中。
    return raw;
  }
  // 把 Worker 抛出的异常归类成简短中文；不把堆栈、HTTP 状态、模块名或英文异常暴露给访客。
  function plainWorkerError(msg) {
    var raw = String(msg == null ? '' : msg).replace(/\s+/g, ' ').trim();
    if (/读音纠正|词典/.test(raw)) return '读音纠正这次没保存成功，稍后再试一次。';
    if (/音效设置/.test(raw)) return '音效设置这次没应用成功，刷新页面再试一次。';
    if (/还在准备|还没就绪|还没准备好/.test(raw)) return '语音模型还在准备，稍等一会儿再试。';
    if (/合成出错|合成失败|没合成成功/.test(raw)) return '这段文字没合成成功，再试一次看看。';
    if (/初始化|接收模型|语音模型|引擎|wasm|HTTP|TypeError|ReferenceError|fetch/i.test(raw)) return '语音模型没准备好，刷新页面再试一次。';
    if (/[\u4e00-\u9fff]/.test(raw)) return raw;
    return '刚才出了点小问题，刷新页面再试一次。';
  }

  /* WAIT_TMR 是「已等待 N 秒」计时器的编号；为空表示当前没有在计时。 */
  var WAIT_TMR = null;
  /* 启动「已等待 N 秒」的计时提示：label 是正在做什么（如“正在合成”），note 是附加说明（可空）；
   * 先停掉旧计时器，记下起点 t0，此后每秒用 Date.now() 减 t0 算出已等待整秒并写到状态栏。
   * 副作用：setInterval 定时器，直到 stopWaitTxt 才停。 */
  function startWaitTxt(label, note) {
    stopWaitTxt();
    var t0 = Date.now();
    WAIT_TMR = setInterval(function () {
      var s = Math.floor((Date.now() - t0) / 1000);
      setStatus(label + '（已等待 ' + s + ' 秒' + (note ? '，' + note : '') + '）');
    }, 1000);
  }
  /* 停止 startWaitTxt 启动的计时器；没有计时器时什么都不做。清掉后把 WAIT_TMR 置回 null，防止重复清理。 */
  function stopWaitTxt() { if (WAIT_TMR) { clearInterval(WAIT_TMR); WAIT_TMR = null; } }

  /* 把秒数格式化成用户能读的中文：s 先转成 Number，非有限数或负数返回 '--'（表示暂不可估算）；
   * 四舍五入到整秒，满 60 秒显示「X 分 Y 秒」，否则「X 秒」。无副作用。 */
  function fmtSec(s) {
    s = Number(s);
    if (!isFinite(s) || s < 0) return '--';
    s = Math.round(s);
    return s >= 60 ? Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒' : s + ' 秒';
  }
  /* 把「大约还有 sec 秒」换算成本地时钟的预计完成时刻 HH:MM（24 小时制、两位补零）。
   * 负数按 0 处理（Math.max）；调用方只在知道下载/合成速度时才调用，免得 NaN 变成 Invalid Date。
   * 【2026-12-27 注】Math.max(0, sec) 只挡负数，挡不住 NaN：sec 若为 NaN 结果仍是 NaN，时钟会显示成「NaN:NaN」。
   * 当前调用方传入的都是有限数（由字数/语速或已下载字节/速度算出的估算秒数，语速滑块下限 0.6）；以后新增调用时要先保证 sec 是有限数。
   * 另外“只在知道速度时才调用”已不准确：点合成后一开始就按经验估算秒数显示预计完成时刻，那同样是估算而非实测。 */
  function fmtClock(sec) {
    var t = new Date(Date.now() + Math.max(0, sec) * 1000);
    return ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
  }

  /* 根据输入字数与语速刷新「预计生成时间」：空文本显示破折号；否则按经验公式「字数 × 0.08 ÷ 语速」估算并取整为秒。
   * 0.08 是平均语速下每字耗时的粗略系数，只用于事前提示、不代表引擎实测；读 #text 与 #speed，写 #eta。
   * 副作用：只读输入值并更新提示文字，不触发合成。 */
  function updateEta() {
    var oldTxt = etaEl.textContent;
    var n = textEl.value.trim().length;
    if (!n) {
      etaEl.textContent = '预计生成时间：—';
      if (oldTxt !== etaEl.textContent) fadeUpdate(etaEl);
      return;
    }
    var sec = Math.round(n * 0.08 / parseFloat(speedEl.value));
    etaEl.textContent = '预计生成时间：' + fmtSec(sec) + '（' + n + ' 字）';
    if (oldTxt !== etaEl.textContent) fadeUpdate(etaEl);
  }
  /* 输入文字或拖动语速时实时重算预计时间；页面加载时先算一次，让初始显示与默认值一致。 */
  textEl.addEventListener('input', updateEta);
  speedEl.addEventListener('input', updateEta);
  updateEta();

  // ================= 滑块显示（模板同款）=================
  /* 把音色倍率变成中文标签：约等于 1.0（误差小于 0.03）叫「原声」；否则小于 1 为「低沉」、大于 1 为「清脆」，
   * 并带上两位小数的倍率。0.03 的容差用来吸收滑块浮点值/微小偏差，避免 1.0 被误标成低沉或清脆。
   * @param {string|number} v 滑块值；@returns {string} 中文显示文字；无副作用。 */
  function pitchLabel(v) {
    v = parseFloat(v);
    if (Math.abs(v - 1.0) < 0.03) return '原声';
    return v < 1 ? '低沉' + v.toFixed(2) + '×' : '清脆' + v.toFixed(2) + '×';
  }
  /* 把滑块 el 的 input 事件绑定到显示元素 displayEl：每次拖动都调用 fmt(el.value) 写 textContent。
   * @param {HTMLInputElement} el 滑块；@param {HTMLElement} displayEl 显示数值的元素；
   * @param {function(string):string} fmt 调用方提供的格式化函数。返回 undefined，无其它副作用。 */
  function bindRange(el, displayEl, fmt) {
    el.addEventListener('input', function () { displayEl.textContent = fmt(el.value); });
  }
  /* 给六个滑块分别绑定显示格式：语速保留两位小数、音量保留一位小数、音色用 pitchLabel，
   * 情绪/韵律/停顿三个 0~1 左右的小数乘 100 取整，显示成 0~100 的相对强度。 */
  bindRange(speedEl, $('speedV'), function (v) { return parseFloat(v).toFixed(2) + '×'; });
  bindRange(volumeEl, $('volumeV'), function (v) { return parseFloat(v).toFixed(1) + '×'; });
  bindRange(pitchEl, $('pitchV'), pitchLabel);
  bindRange(noiseEl, $('noiseV'), function (v) { return String(Math.round(v * 100)); });
  bindRange(noiseWEl, $('noiseWV'), function (v) { return String(Math.round(v * 100)); });
  bindRange(silenceEl, $('silenceV'), function (v) { return String(Math.round(v * 100)); });
  /* 音色快捷按钮：只改 pitch 的值并派发 input 事件，让滑块标签立刻刷新（并触发后面的保存监听等逻辑）。
   * 「低沉」把音色设为 0.85 倍（pLow），「清脆」设为 1.2 倍（pHigh）。 */
  $('pLow').addEventListener('click', function () { pitchEl.value = 0.85; pitchEl.dispatchEvent(new Event('input')); });
  /* 「原声」按钮不只把音色设回 1：它把六项参数全部恢复默认（音色 1.0、语速 1.0、音量 4、情绪 0.8、韵律 0.95、停顿 0.2），
   * 每项都派发 input 同步显示；注意这不是「应用」按钮，改完仍要点「合成」才生效。 */
  $('pNor').addEventListener('click', function () {
    pitchEl.value = 1.0; pitchEl.dispatchEvent(new Event('input'));
    speedEl.value = 1.0; speedEl.dispatchEvent(new Event('input'));
    volumeEl.value = 4; volumeEl.dispatchEvent(new Event('input'));
    noiseEl.value = 0.8; noiseEl.dispatchEvent(new Event('input'));
    noiseWEl.value = 0.95; noiseWEl.dispatchEvent(new Event('input'));
    silenceEl.value = 0.2; silenceEl.dispatchEvent(new Event('input'));
  });
  $('pHigh').addEventListener('click', function () { pitchEl.value = 1.2; pitchEl.dispatchEvent(new Event('input')); });

  // ================= 音效设置自动保存（网页版：localStorage）=================
  /* 自动保存的音效项：这些既是 range 滑块的 id，也是 ttsPrefs JSON 对象的键。
   * localStorage 是浏览器给本页面留的本机键值存储（只能存字符串）；这里只存音效数值，不存输入文字或登录信息。 */
  var PREFS_KEYS = ['speed', 'volume', 'pitch', 'noise', 'noiseW', 'silence'];
  var prefTimer = null;
  /* 防抖保存音效偏好：连续拖动会反复触发，这里先清掉上一个定时器，800ms 内没有新触发才真正写入，
   * 避免每动一点就写一次 localStorage。到时把六个滑块的 parseFloat(value) 收进对象，用 JSON 字符串写入键 'ttsPrefs'。
   * localStorage 可能被禁用或写满：try/catch 吞掉异常，保存失败不影响合成主流程。 */
  function savePrefs() {
    if (prefTimer) { clearTimeout(prefTimer); }
    /* 800ms 防抖：等待用户停手后一次性读取六个值再写入。 */
    prefTimer = setTimeout(function () {
      var p = {};
      PREFS_KEYS.forEach(function (k) { p[k] = parseFloat(document.getElementById(k).value); });
      try { localStorage.setItem('ttsPrefs', JSON.stringify(p)); } catch (e) {}
    }, 800);
  }
  /* 监听六个滑块的 change（拖动结束/失焦才触发）来安排保存；拖动过程中的 input 事件只负责实时更新标签与预计时间。 */
  ['speed', 'volume', 'pitch', 'noise', 'noiseW', 'silence'].forEach(function (k) {
    document.getElementById(k).addEventListener('change', savePrefs);
  });
  /* 读取上次保存的音效偏好（这是一个 IIFE：定义后立即执行的函数）：JSON.parse(localStorage 的 'ttsPrefs')，
   * 解析异常或没有数据就保持页面默认值。逐项用 isFinite 校验：旧版本/损坏的 JSON 里若有缺失、null 或字符串，
   * 不能直接赋给滑块 value（会变空或成非法值）。应用后手动把六个显示标签按当前值重算一遍——程序改 value 不会自动触发 input。 */
  (function applyPrefs() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem('ttsPrefs') || 'null'); } catch (e) {}
    if (!p) return;
    if (isFinite(p.speed)) speedEl.value = p.speed;
    if (isFinite(p.volume)) volumeEl.value = p.volume;
    if (isFinite(p.pitch)) pitchEl.value = p.pitch;
    if (isFinite(p.noise)) noiseEl.value = p.noise;
    if (isFinite(p.noiseW)) noiseWEl.value = p.noiseW;
    if (isFinite(p.silence)) silenceEl.value = p.silence;
    // 程序设置 value 不会派发 input，这里按与 bindRange 相同的格式手动刷新六个显示值。
    $('speedV').textContent = parseFloat(speedEl.value).toFixed(2) + '×';
    $('volumeV').textContent = parseFloat(volumeEl.value).toFixed(1) + '×';
    $('pitchV').textContent = pitchLabel(pitchEl.value);
    $('noiseV').textContent = String(Math.round(noiseEl.value * 100));
    $('noiseWV').textContent = String(Math.round(noiseWEl.value * 100));
    $('silenceV').textContent = String(Math.round(silenceEl.value * 100));
  })();

  // ================= Worker 通信 =================
  /* 向 Worker 发消息的快捷封装：m 是消息对象，transfer 是可选的 ArrayBuffer 所有权转移列表（不传就空数组）。
   * Worker 还没创建（门禁尚未放行/尚未启动）时静默不发，避免访问 null。副作用：异步投递给 Worker。
   * 【2026-12-27 注】“门禁尚未放行”是旧流程的说法：2026-12-26 起页面已没有登录门禁，脚本加载完就直接 startWorker() 创建 Worker；
   * 这里的 if (worker) 只是防御性判空（避免某些初始化顺序下访问 null）。 */
  function workerSend(m, transfer) { if (worker) worker.postMessage(m, transfer || []); }

  // ===== 模型托管地址（唯一配置点；改这里即可，改完同步 bump sw.js VERSION 和 index.html 的 app.js?v=） =====
  // 线上：必须使用允许跨域（Access-Control-Allow-Origin）的静态地址。GitHub Release 下载链接不带 CORS 头，
  // 浏览器 fetch 会被拦，不能直接用作 fetch 源。推荐：新建公开仓库 maomao-site-assets，把模型放 tts/ 目录，
  // 或使用 Cloudflare R2/S3 并配置 CORS。地址末尾必须保留斜杠。
  var TTS_MODEL_BASE_REMOTE = 'https://raw.githubusercontent.com/maomao1OvO1/maomao-site-assets/main/tts/';
  var TTS_MODEL_BASE_LOCAL = './models/';   // 本地预览：tokens-server 会回退到仓库外 _offsite-assets/tts/models
  /* 模型源的选择规则（三行配置读完后据此拼接下载地址）：
   * - 线上默认用 TTS_MODEL_BASE_REMOTE：公开仓库 maomao-site-assets 的 raw 地址。选公开静态仓是因为它允许任何访客读取，
   *   且 raw 端点返回跨域响应头（Access-Control-Allow-Origin）；GitHub Release 的下载链接没有这个头，fetch 会被拦（见上一段注释）。
   *   这里只存放公开模型文件，不含账号 Cookie/密钥；合成文字不会发往这个地址，它只用来下载模型字节。
   * - 在本机预览（localhost/127.0.0.1）时改用相对地址 ./models/，同源不需要 CORS；本地预览服务回退到仓库外的模型目录。
   * - 判断用 location.hostname 与正则 /^(127\.0\.0\.1|localhost)$/ 精确匹配本机主机名（hostname 不带端口）；
   *   其它主机默认走线上，但若页面在此之前定义了 window.TTS_MODEL_BASE（自建 CDN/镜像）就优先用它。
   * - 这些地址都以斜杠结尾，下面直接拼接 'model.part1' 等文件名；少了斜杠会拼出错误 URL。 */
  var MODEL_BASE = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? TTS_MODEL_BASE_LOCAL : (window.TTS_MODEL_BASE || TTS_MODEL_BASE_REMOTE);
  /* 需要下载并交给 Worker 的模型文件清单（字段说明）：
   *   name：Worker 虚拟文件系统里的文件名，必须与 tts-worker.js 的 MODEL_FILES 同名；
   *   parts：可选，表示这个文件拆成了多个分卷、依次下载后在内存里按顺序拼回 name。目前只有 model.onnx 分成 part1/part2 两卷；
   *   size：文件（合并后）的名义字节数，用来估算总进度和剩余时间，不是分卷大小，也不拿它截断数据。
   * 这些是 MeloTTS 的公开模型与词表/规则文件：model.onnx 是声学模型本体；lexicon.txt 是词→音素对照表；
   * tokens.txt 是符号表；date/number/phone/new_heteronym 四个 .fst 是日期、数字、电话、多音字的文本规整规则。
   * 清单顺序就是下载顺序。 */
  var MODEL_FILES = [
    { name: 'model.onnx', parts: ['model.part1', 'model.part2'], size: 170429550 },
    { name: 'lexicon.txt', size: 6838024 },
    { name: 'tokens.txt', size: 655 },
    { name: 'date.fst', size: 59154 },
    { name: 'number.fst', size: 64482 },
    { name: 'phone.fst', size: 88630 },
    { name: 'new_heteronym.fst', size: 21974 }
  ];
  /* 把清单里各文件的名义大小加起来（合计约 169.3 MiB，页面文案口语化写作“约 170MB”），只用于算已下载百分比与剩余量；
   * reduce 的 a 是累计值，f 是当前文件项。
   * 【2026-12-27 注】按当前清单逐项相加为 177,422,469 字节，约 169.2 MiB（原注释的 169.3 MiB 略有出入）；页面上的“约 170MB”是口语化取整。
   * 这个数只影响百分比与剩余时间估算，不会用来截断下载数据。 */
  var MODEL_TOTAL = MODEL_FILES.reduce(function (a, f) { return a + f.size; }, 0);

  /* 下载全部模型并逐个把字节所有权交给 Worker；本函数没有返回值，进度和错误都直接写界面。
   * 串行方式：seq 是文件级 Promise 链，保证同一时刻只下一个文件、按清单顺序推进，避免同时开多个大文件请求；
   *   每个文件内部再用 fileSeq 串行下载各分卷，最后在内存合并。
   * 进度：done 是此前已完整下载的字节数；每收到一块用 (done + received) / MODEL_TOTAL 算百分比，
   *   并按每 1.5 秒的采样窗口估算速度、剩余时间与预计完成时钟。
   * 地址：MODEL_BASE + 分卷/文件名 + '?v=3'——?v=3 是模型资源版本标识，也参与 Service Worker 模型缓存（MODELS_CACHE）的匹配键；
   *   换模型内容时要递增它并同步考虑 sw.js 的 MODELS_CACHE 版本，否则缓存优先策略可能继续返回旧模型。
   *   {cache:'no-cache'} 让浏览器 HTTP 缓存先向服务器校验新鲜度（是否命中 SW 的 MODELS_CACHE 仍由 sw.js 判断）。
   * 收尾：成功后显示 100%「模型下载好了，正在准备语音模型」并等 Worker 的 ready；任何失败都走 catch，
   *   2026-12-26 起把内部技术原因只记 console.warn，界面显示自然的网络/模型提示，进度归零并标红；不会自动重试。
   * 副作用：发起网络请求、写进度/状态 DOM、把模型 buffer transfer 给 Worker、可能更新 baseLex。 */
  function downloadModels() {
    var done = 0;
    var seq = Promise.resolve();
    modelLoadFailed = false;
    /* 每个文件挂到 seq 链尾：上一个文件处理完（含把数据发送给 Worker）才开始下一个。 */
    MODEL_FILES.forEach(function (f) {
      seq = seq.then(function () {
        var fileNames = f.parts || [f.name];
        // 分卷/单文件：逐个下载（进度串联），最后拼接成完整模型
        /* buffers 收集该文件各分卷的 Uint8Array（按下载顺序），最后拼成一个完整文件；
         * fileSeq 让分卷也串联下载（上一卷读完再下一卷），进度数字按单条下载流推进。 */
        var buffers = [];
        var fileSeq = Promise.resolve();
        fileNames.forEach(function (fn) {
          fileSeq = fileSeq.then(function () {
            /* 下载一个分卷：先看 HTTP 状态，非 2xx 直接抛错（不能把错误页当模型数据）；
             * 再读 Content-Length 与响应体，用 getReader() 流式读取。 */
            return fetch(MODEL_BASE + fn + '?v=3', { cache: 'no-cache' }).then(function (res) {
              if (!res.ok) throw new Error(fn + ' 下载失败 HTTP ' + res.status);
              var totalSize = Number(res.headers.get('Content-Length')) || 0;
              /* 兼容不支持 res.body 流式读取的环境：退回一次性 arrayBuffer()。
               * 注意这条回退分支没有把结果 push 进 buffers，按当前代码往下会触发「下载为空」错误；
               * 现代浏览器的 fetch 都带可读流，这里按原样保留，不在注释任务中改动行为。 */
              if (!res.body) return res.arrayBuffer();
              /* 流式读取所需的局部状态：reader 是读流器；chunks 暂存每次收到的零散块；
               * received 是本卷已收字节；v0/tPrev 是上一次速度采样的基准；spd 是算出的平均速度（字节/秒，0 表示还未知）。 */
              var reader = res.body.getReader();
              var chunks = [], received = 0, v0 = 0, tPrev = Date.now(), spd = 0;
              /* 递归读取下一块并更新进度：reader.read() 每次返回 {done, value}，value 是一小块 Uint8Array；done 为 true 表示本卷读完。
               * 把 value 收进 chunks、累加 received；每到 1500ms 的采样窗口，用 (received - v0) / 经过秒数 算出区间平均速度，
               * 并把基准更新为当前 received/时间。left 是总剩余字节 = 名义总量 - 已完整下载 - 本卷已收（不小于 0），
               * 尚未算出速度时 estSec 为 NaN，fmtSec 会显示 '--'。进度文字里 1048576 是 1 MiB 的字节数，
               * 显示本卷已收/总长（MB）、速度（MB/s）、预计剩余秒数与预计完成时钟。返回的 Promise 在本卷读完后 resolve。 */
              function pump() {
                return reader.read().then(function (r) {
                  if (r.done) return;
                  chunks.push(r.value);
                  received += r.value.length;
                  var now = Date.now();
                  if (now - tPrev >= 1500) {
                    spd = (received - v0) / ((now - tPrev) / 1000);
                    v0 = received; tPrev = now;
                  }
                  var left = Math.max(0, MODEL_TOTAL - (done + received));
                  var estSec = spd > 0 ? left / spd : NaN;
                  // 2026-12-26：进度文案不暴露 model.part1 等内部文件名，只显示已下载多少 MB 与预计还要多久；进度条百分比仍按真实字节计算。
                  var txt = '正在准备语音模型…已下载 ' + ((done + received) / 1048576).toFixed(1) + ' / 约 ' + Math.ceil(MODEL_TOTAL / 1048576) + ' MB'
                    + (spd > 0 ? '，预计还要 ' + fmtSec(estSec) : '');
                  showProg((done + received) / MODEL_TOTAL * 100, txt);
                  return pump();
                });
              }
              /* 本卷读完：把零散 chunks 依次拷进一块连续的 Uint8Array（按 received 预分配），
               * 把本卷字节累加到总进度 done、收进 buffers，并返回该块供上层拼接或发送（连续数组便于整块 transfer）。 */
              return pump().then(function () {
                var buf = new Uint8Array(received);
                var off = 0;
                chunks.forEach(function (c) { buf.set(c, off); off += c.length; });
                done += received;
                buffers.push(buf);
                return buf;
              });
            });
          });
        });
        /* 该文件全部分卷下载完后的校验/合并：
         * - 一块都没拿到（例如走了上面没有 push 的 res.body 回退分支）直接抛「下载为空」；
         * - 单文件：直接用唯一那块；
         * - 多分卷：按下载顺序把所有块拷进一块新的 Uint8Array（model.part1 在前、model.part2 在后）。
         * 原意是把 lexicon.txt 原文解码存进 baseLex，供读音纠正做替换底稿；但请留意：这段赋值只在多分卷合并分支里，
         * lexicon.txt 只有一卷，已在上面的「单文件」提前 return，按当前控制流不会执行到这里（已记录为疑点，未改代码）。 */
        return fileSeq.then(function () {
          if (buffers.length === 0) throw new Error(f.name + ' 下载为空');
          if (fileNames.length === 1) return buffers[0];
          var total = 0;
          buffers.forEach(function (b) { total += b.length; });
          var merged = new Uint8Array(total);
          var off = 0;
          buffers.forEach(function (b) { merged.set(b, off); off += b.length; });
          if (f.name === 'lexicon.txt') {
            try { baseLex = new TextDecoder('utf-8').decode(merged); } catch (e) {}
          }
          return merged;
        });
      }).then(function (buf) {
        /* 把合并好的文件发送给 Worker：把 buffer.buffer 放进 transfer 列表，所有权移交 Worker，主线程之后不再碰这个视图（零拷贝省内存）。
         * name 用目标文件名 f.name（例如 model.onnx），不是分卷名。 */
        workerSend({ type: 'model-data', name: f.name, buffer: buf.buffer }, [buf.buffer]);
      });
    });
    /* 所有文件都发送成功后的收尾：进度指到 100 并显示自然的「正在准备语音模型」提示（接下来等 Worker 的 ready 消息）。
     * catch 捕获下载/校验/合并链中的任何错误，转换成界面提示（模型未加载，进度归零）。 */
    seq.then(function () {
      showProg(100, '模型下载好了，正在准备语音模型（约 10~30 秒）…');
    }).catch(function (e) {
      // 从异常里取原始文字：优先 e.message，再退到 e.toString()，最后 String(e)。
      var raw = (e && (e.message || e.toString())) || String(e);
      // 2026-12-26：原始错误只留在 console.warn 供排查；页面统一显示游客能看懂的失败提示，不再显示 HTTP 404 / 文件名 / CORS。
      console.warn('语音模型下载失败（技术详情，仅用于排查）:', raw);
      modelLoadFailed = true;
      setStatus('模型没下载好，检查一下网络再试。', 'err');
      showProg(0, '语音模型还没准备好，检查网络后再试一次。');
    });
  }

  /* 创建后台合成 Worker 并注册消息处理：
   *   - new Worker('tts-worker.js?v=24')：?v= 是防缓存的版本串，改 tts-worker.js 时同步递增它和 sw.js 的 VERSION；
   *   - worker.onmessage 接收 Worker 发来的阶段/进度/结果/错误消息，下面按 type 逐一处理并更新界面；
   *   - worker.onerror 捕获 Worker 加载失败或未捕获异常，恢复按钮并提示刷新。
   * 只应由 startAfterGate 的 go() 调用一次（started 守卫），重复调用会多开后台线程。
   * 【2026-12-27 注】现在没有 startAfterGate、go() 或 started 守卫：唯一调用点是本文件末尾直接执行的 startWorker()。
   * 维护时不要在其他地方再调用它，否则会多开 Worker 线程、出现两套消息回调。 */
  function startWorker() {
  worker = new Worker('tts-worker.js?v=24');
    /* Worker 消息入口：ev.data 是 Worker postMessage 过来的对象，空值用 {} 兜底；按 m.type 分发（字段协议见 tts-worker.js 文件头）。 */
    worker.onmessage = function (ev) {
      var m = ev.data || {};
      // 引擎已导入、缺模型：开始下载；之后 Worker 逐个收到 model-data 并回 progress，都齐了才回 ready。
      if (m.type === 'need-models') { downloadModels(); return; }
      // 阶段提示可能来自 Worker 或胶水（如 load wasm、engine ready）；显示前统一经过 plainStageMessage 翻成人话。
      if (m.type === 'stage') {
        // 已经报过模型下载失败时，忽略后台迟到的准备中提示，保留进度区的自然失败说明。
        if (modelLoadFailed) return;
        var stageTxt = plainStageMessage(m.msg);
        if (progTxt.textContent !== stageTxt) { progTxt.textContent = stageTxt; fadeUpdate(progTxt); }
        return;
      }
      // 模型文件逐个到达 Worker（got/total）：用「已处理几项」表达进度，不向访客暴露虚拟文件系统/引擎等内部词。
      if (m.type === 'progress' && m.file && m.total) {
        var saveTxt = '正在准备语音模型…（已处理 ' + m.got + ' / ' + m.total + ' 项）';
        if (progTxt.textContent !== saveTxt) { progTxt.textContent = saveTxt; fadeUpdate(progTxt); }
        return;
      }
      /* 全部模型写入且引擎构建完成：解锁合成按钮、隐藏进度、把状态置为成功，并把顶部 hint 换成缓存/离线说明。 */
      if (m.type === 'ready') {
        ready = true;
        goBtn.disabled = false;
        hideProg();
        setStatus('语音准备好了，输入文字点「合成并试听」吧。', 'ok');
        hintEl.textContent = '语音模型已经准备好，下次打开不用重新下载。输入文字，点「合成并试听」，满意再下载。';
        fadeUpdate(hintEl);
        return;
      }
      /* 音效参数变了触发引擎重建：Worker 用内存里的模型重建后会继续合成当前请求，
       * 这里把进度置满并启动“正在应用音效设置”的已等待计时，提示用户大约需要几十秒。 */
      if (m.type === 'rebuilding') {
        showProg(100, '正在应用音效设置，大约要等 10~60 秒…');
        startWaitTxt('正在应用音效设置', '完成后会自动开始合成');
        return;
      }
      /* 读音纠正重载完成：隐藏进度，显示保存条数（m.count 是 Worker 回显的值，取决于主线程发 lex-update 时有没有带 count）。 */
      if (m.type === 'lex-ok') {
        hideProg();
        setLexMessage('已保存 ' + m.count + ' 条读音纠正，后面的合成会按新读音来。', 'msg ok');
        return;
      }
      /* 合成成功：Worker 已完成计算，m.samples 是 Float32Array 的 ArrayBuffer（所有权已转移过来），m.sampleRate 是采样率（Hz），m.ms 是引擎耗时。
       * 后处理顺序与云端 tts.js 一致：先 pitchShift 变调，再 applyVolume 调音量（两者在阈值内会原样返回输入），
       * 再 toWav 打包成 WAV Blob。下面会更新试听/下载界面，全部在本机内存里完成。 */
      if (m.type === 'synth-ok') {
        syncing = false;
        stopWaitTxt();
        var samples = new Float32Array(m.samples);
        // 与云端一致：先变调（pitchShift 采样重采样）再音量（applyVolume）——阈值内不做
        samples = applyVolume(pitchShift(samples, parseFloat(pitchEl.value)), parseFloat(volumeEl.value));
        lastWav = toWav(samples, m.sampleRate);
        // 释放上一次试听的 blob URL，防止重复合成时旧音频一直占内存；再为本次 WAV 建新的临时 URL 交给播放器。
        if (curObjUrl) URL.revokeObjectURL(curObjUrl);
        curObjUrl = URL.createObjectURL(lastWav);
        player.src = curObjUrl;
        var playerWasVisible = playerWrap.style.display !== 'none' && !playerWrap.classList.contains('mm-fade-out');
        showPanel(playerWrap);
        player.load();
        var dur = samples.length / m.sampleRate;
        /* 文件信息：合成耗时用 Worker 实测的 m.ms，音频时长用采样数 ÷ 实际采样率算；
         * “44100Hz WAV”是界面上固定写出的格式说明，真实输出采样率仍以 m.sampleRate 为准。
         * 同时隐藏进度并恢复「合成」「下载」两个按钮。
         * 【2026-12-27 注】“界面上固定写出的格式说明”已不再成立：现在 infoTxt 只写生成耗时、音频时长和下载提示，不显示采样率。
         * 真实输出采样率仍以 Worker 传来的 m.sampleRate 为准：它写进 WAV 头，也参与上面的时长计算。 */
        // 合成结果只说用了多久、音频多长、下一步能做什么；采样率/文件头等实现细节不放到访客界面上。
        var infoTxt = '这次生成用了 ' + fmtSec(m.ms / 1000) + ' · 音频 ' + dur.toFixed(1) + ' 秒。满意的话可以下载 WAV。';
        if (fileInfo.textContent !== infoTxt) {
          fileInfo.textContent = infoTxt;
          // 首次显示由试听区整体淡入；之后同一区域再生成新结果时只让文件信息柔和更新。
          if (playerWasVisible) fadeUpdate(fileInfo);
        }
        hideProg();
        dlBtn.disabled = false;
        goBtn.disabled = false;
        // 采样为空（0 秒）时没有可播内容，提示换一段文字；否则尝试自动播放。
        if (!dur) setStatus('这次没生成出声音，换一段文字再试试。', 'err');
        else {
          // 合成成功即给出完成提示：自动播放成功时不会进入下面的 catch，旧代码会停在“正在合成（已等待 N 秒）”造成误解。
          setStatus('合成好了，可以试听或下载 WAV。', 'ok');
          /* player.play() 返回 Promise：浏览器自动播放策略可能拒绝（例如非用户手势触发），拦截时只提示点播放条 ▶，不算合成失败。 */
          player.play().catch(function () {
            setStatus('合成好了，点下面的播放条 ▶ 就能听。', 'ok');
          });
        }
        return;
      }
      /* 合成失败：恢复按钮、停掉等待计时、隐藏进度，把 Worker 传来的原因先翻成自然中文再标红显示（引擎仍可用，可重试）。 */
      if (m.type === 'synth-err') {
        syncing = false;
        goBtn.disabled = false;
        stopWaitTxt();
        hideProg();
        console.warn('语音处理失败（技术详情，仅用于排查）:', m.message);
        setStatus(plainWorkerError(m.message), 'err');
        return;
      }
    };
    /* Worker 脚本加载失败（404/语法错）或内部抛出未捕获异常时触发：尽量恢复界面可操作状态，并提示用户刷新。
     * 这里不会自动重建/重启 Worker。 */
    worker.onerror = function (e) {
      syncing = false;
      goBtn.disabled = false;
      stopWaitTxt();
      hideProg();
      // 技术异常只记 console.warn，界面给自然中文与明确的下一步。
      console.warn('语音功能运行异常（技术详情，仅用于排查）:', e && (e.message || e));
      setStatus('语音功能刚才出了点问题，刷新页面再试一次。', 'err');
    };
  }

  // ================= 采样处理（照搬 maomao-admin-api/tts.js：pitchShift + applyVolume）=================
  /* 下面 pitchShift → applyVolume → toWav 是纯本地内存后处理链：输入是约 [-1,1] 的单声道 Float32 PCM 采样，不访问网络/DOM。 */
  /* 变调（与云端相同，用线性插值重采样）：按 1/pitch 的步长重新取样，pitch 越大音高越高、输出通常越长。
   * @param {Float32Array} samples 原始单声道采样（约 [-1,1]）；
   * @param {number} pitch 音色倍率（页面滑块 0.75~1.35，1.0 为原声）。
   * @returns {Float32Array} 变调后的新数组；pitch 与 1.0 相差小于 0.001 时直接返回输入数组（不复制、不改写）。
   * 无副作用，只读输入。 */
  function pitchShift(samples, pitch) {
    if (Math.abs(pitch - 1.0) < 0.001) return samples;
    var out = new Float32Array(samples.length);
    var step = 1.0 / pitch;
    for (var i = 0; i < samples.length; i++) {
      /* 对输出的每个采样 i：在输入里定位 pos = i × step，取相邻采样 a=samples[j]、b=samples[j+1]，
       * 按小数部分 f 在两者之间线性插值，得到平滑过渡的新采样。 */
      var pos = i * step;
      var j = Math.floor(pos), f = pos - j;
      // 越界兜底：读到 undefined 时 a 用 0（静音）、b 沿用 a，避免 NaN 进入音频；f 为 0 时也正好取 a。
      var a = samples[j] || 0, b = samples[j + 1] || a;
      out[i] = a + (b - a) * f;
    }
    return out;
  }
  /* 调音量（与云端一致）：把页面音量值除以 4 映射成增益（页面 1~8 → 0.25~2.0），并夹在这个范围内；
   * 默认音量 4 对应增益 1.0，与 1 相差小于 0.01 时原样返回输入数组（不复制）。
   * 其余情况新建数组逐采样乘增益，并把结果硬钳到 [-1,1]（超过 16 位 PCM 表示范围会爆音/溢出，因此宁可削波）。
   * @param {Float32Array} samples 单声道采样；@param {number} volume 页面音量值（1~8）。
   * @returns {Float32Array} 调音量后的数组或原输入；不改入参、无其它副作用。 */
  function applyVolume(samples, volume) {
    var v = Math.max(0.25, Math.min(2.0, volume / 4));
    if (Math.abs(v - 1) < 0.01) return samples;
    var out = new Float32Array(samples.length);
    // 逐采样乘增益后用 Math.max(-1, Math.min(1, x)) 限幅，保证结果仍在浮点 PCM 的合法范围内。
    for (var i = 0; i < samples.length; i++) out[i] = Math.max(-1, Math.min(1, samples[i] * v));
    return out;
  }

  /* 把处理好的 Float32 单声道采样编码成标准 16 位 PCM 的 WAV 文件（Blob，MIME 为 audio/wav），供试听与下载。
   * 步骤：① 每个采样先夹到 [-1,1]（保险），乘 32767 转成 Int16 存入临时数组（赋给 Int16Array 时会自动截掉小数）；
   *   ② 分配 44 字节文件头 + 每采样 2 字节的缓冲，用 DataView 写头部；③ 逐个写入小端 Int16 采样；④ 包成 Blob 返回。
   * WAV 头：'RIFF'、后面文件长度-8、'WAVE'、'fmt ' 子块（长度 16、格式 1=PCM、声道 1、采样率、字节率=采样率×2、
   *   块对齐=2 字节、位深 16）、'data' 子块（长度=采样数×2）。四个 ASCII 魔数写作十六进制小端：
   *   0x46464952='RIFF'、0x45564157='WAVE'、0x20746d66='fmt '、0x61746164='data'，不是随便的数字；DataView 最后一个参数 true 表示小端。
   * @param {Float32Array} floatSamples 变调/调音量后的单声道采样；@param {number} sampleRate 采样率 Hz（写进头部，也决定播放速度）。
   * @returns {Blob} audio/wav 文件对象；不修改入参，无网络/存储副作用。 */
  function toWav(floatSamples, sampleRate) {
    var samples = new Int16Array(floatSamples.length);
    for (var i = 0; i < samples.length; ++i) {
      var s = floatSamples[i];
      if (s >= 1) s = 1; else if (s <= -1) s = -1;
      samples[i] = s * 32767;
    }
    // 44 字节是标准 WAV 头的长度；16 位单声道每个采样占 2 字节。
    var buf = new ArrayBuffer(44 + samples.length * 2);
    var view = new DataView(buf);
    // 依次写 RIFF 块头、fmt 格式块（PCM/单声道/16 位）与 data 块头；所有多字节整数都用 true 指定小端字节序。
    view.setUint32(0, 0x46464952, true);
    view.setUint32(4, 36 + samples.length * 2, true);
    view.setUint32(8, 0x45564157, true);
    view.setUint32(12, 0x20746d66, true);
    view.setUint32(16, 16, true);
    view.setUint32(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    view.setUint32(36, 0x61746164, true);
    view.setUint32(40, samples.length * 2, true);
    // 从第 44 字节起把 16 位 PCM 采样按小端依次写入数据区（offset 每次加 2），最后包成浏览器可播放/下载的 Blob。
    var offset = 44;
    for (var j = 0; j < samples.length; ++j) {
      view.setInt16(offset, samples[j], true);
      offset += 2;
    }
    return new Blob([view], { type: 'audio/wav' });
  }

  /* “合成并试听”按钮点击处理（整条合成流程的起点）：
   * 1) 取 #text 去掉首尾空白；空文本、模型未就绪（!ready）、已有合成在进行（syncing）都只提示并 return，防止无效或并发的请求；
   * 2) 置 syncing=true 并禁用「合成」「下载」，清空状态栏，显示初始 30% 的等待进度与每秒刷新的已等待计时；
   *    估算 est = max(5, round(字数 × 0.3 ÷ 语速)) 秒：0.3 是每字合成耗时的经验系数，下限 5 秒避免对短句过于乐观；
   * 3) 用 workerSend 发 {type:'synth', text, speed, params:{noiseScale, noiseScaleW, silenceScale}}，
   *    speed 与三项音效参数都从对应滑块即时读取。text 只经 postMessage 交给同源本地 Worker，不做任何网络上传。
   * 副作用：改按钮禁用状态/状态栏/进度区并投递消息；结果由 startWorker 里注册的 synth-ok / synth-err 分支接手。 */
  goBtn.addEventListener('click', function () {
    var text = textEl.value.trim();
    if (!text) { setStatus('先输入想让它念的文字吧。', 'err'); return; }
    if (!ready) { setStatus('语音模型还在准备，稍等一会儿再试。', 'err'); return; }
    if (syncing) { setStatus('上一句还在合成，稍等一下。', 'err'); return; }
    syncing = true;
    goBtn.disabled = true;
    dlBtn.disabled = true;
    setStatus('');
    var est = Math.max(5, Math.round(text.length * 0.3 / parseFloat(speedEl.value)));
    /* 初始 30% 只是“已开始等待”的占位目标（没有真实进度事件），等 Worker 回 synth-ok/synth-err 才结束；
     * startWaitTxt 每秒更新已等待秒数，避免长时间像卡死。 */
    showProg(30, '正在合成，预计还要 ' + fmtSec(est) + '，预计完成 ~' + fmtClock(est));
    startWaitTxt('正在合成', '预计总共 ' + fmtSec(est));
    workerSend({
      type: 'synth',
      text: text,
      speed: parseFloat(speedEl.value),
      params: {
        noiseScale: parseFloat(noiseEl.value),
        noiseScaleW: parseFloat(noiseWEl.value),
        silenceScale: parseFloat(silenceEl.value)
      }
    });
  });

  /* “下载 WAV”按钮点击处理：把最近一次合成好的 lastWav（Blob）另存为本地 .wav 文件，不需要服务器参与。
   * 没有结果直接返回。用临时 <a download> 元素触发浏览器下载：
   * 文件名由 'maomao_tts_' + 当前 UTC 时间（toISOString）截前 17 个字符（到分钟为止，形如 YYYY-MM-DDTHH:MM），
   * 再用正则 /[-:T]/g 去掉连字符、冒号和 T，得到纯数字时间戳；例：maomao_tts_202612251430.wav。
   * 3 秒后由 setTimeout 移除临时链接并 revokeObjectURL 释放内存（延迟释放是兼容某些浏览器异步启动下载，提前释放会失败）。
   * 副作用：创建/点击 DOM 元素、临时 blob URL 与定时器。
   * 【2026-12-27 注】toISOString() 的前 17 个字符实际是 "YYYY-MM-DDTHH:MM:"（多带了分钟后的冒号），
   * 这个冒号正好被 /[-:T]/g 一起去掉，最后得到 12 位 YYYYMMDDHHMM，与上面的示例一致；文件名用的是 UTC 时间，不是本地时区。
   * 那个 <a download> 只是临时创建、不在页面上展示的链接触发器，点完 3 秒后移除。 */
  dlBtn.addEventListener('click', function () {
    if (!lastWav) return;
    var a = document.createElement('a');
    a.href = URL.createObjectURL(lastWav);
    a.download = 'maomao_tts_' + new Date().toISOString().slice(0, 17).replace(/[-:T]/g, '') + '.wav';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
  });

  // ================= 读音纠正（多音字）：词=带调拼音 → lexicon 热重载 =================
  /* 解析「读音纠正」文本框：把用户输入的多行「词=带调拼音」逐行转换成 lexicon 条目。
   * @param {string} text textarea 的原始文本；
   * @returns {{entries:Array<{word:string,line:string}>, errors:string[]}} entries 每项是词与 pyToLexiconLine 生成的词典行；
   *   errors 是中文错误说明（给界面提示用）。
   * 规则：按 /\r?\n/ 分行（同时兼容 Windows 的 CRLF 与 Unix 的 LF）；每行去首尾空白、空行跳过；用第一个 '=' 切成词和拼音，
   *   '=' 缺失或在行首（eq<=0，词为空）都算无效行；有效行里拼音格式错误由 pyToLexiconLine 抛 Error，
   *   catch 后收进 errors，不会中断其它行。错误里的原始行只截前 30 个字符，防止超长输入撑爆提示区。纯解析、不写 DOM/存储。 */
  function parseLexLines(text) {
    var entries = [], errors = [];
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      // 每行：去首尾空白 → 忽略空行 → 按第一个等号拆成词和拼音 → 交给 pyToLexiconLine 校验并生成词典行。
      var line = raw.trim();
      if (!line) return;
      var eq = line.indexOf('=');
      if (eq <= 0) { errors.push('无效行（需要 词=拼音）：' + line.substring(0, 30)); return; }
      var word = line.substring(0, eq).trim();
      var pys = line.substring(eq + 1).trim();
      try {
        var lexLine = pyToLexiconLine(word, pys);
        entries.push({ word: word, line: lexLine });
      } catch (e) {
        errors.push(e.message);
      }
    });
    return { entries: entries, errors: errors };
  }
  /* 以原始 lexicon.txt 全文（baseLex）为底，合入用户的读音纠正条目，生成新的词典全文。
   * 思路：只替换用户指定词的读音，其它词条内容与先后顺序完全原样保留，避免重排原始词典或掺入无关词条。
   * @param {Array<{word:string,line:string}>} entries parseLexLines 解析出的有效条目；
   * @returns {{text:string, count:number}} text 是合并后的完整词典文本；count 是有效条目数（含重复词，实际唯一词可能更少）。
   * 步骤：① map 把词映射到新词典行，同名词后出现的覆盖先出现的（对象键唯一）；
   *   ② baseLex.split('\n') 原样遍历：空行保留；每行取第一个空格前的词（没有空格就整行当词），
   *      命中 map 就整行替换并从 map 删掉（标记已用到），否则保留原行；
   *   ③ 遍历后 map 里剩下的就是原词典没有的新词，在文本末尾另起一行逐个追加（不排序）。
   * 只读取 baseLex，不改它；无 DOM/存储副作用。若 baseLex 为 null 会在 split 处抛 TypeError，调用处用 !baseLex 守护。 */
  function rebuildLex(entries) {
    var map = {};
    entries.forEach(function (e) { map[e.word] = e.line; });
    // 按 LF 切分原始词典（保留空行与原有次序）；注意这里只读，不改 baseLex 本身。
    var lines = baseLex.split('\n');
    var out = new Array(lines.length);
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (!ln) { out[i] = ln; continue; }
      var sp = ln.indexOf(' ');
      var w = sp > 0 ? ln.substring(0, sp) : ln;
      /* 命中用户纠正的词就整行换成新词条（并 delete 防止重复追加）；没命中的词保持原行。 */
      if (map[w]) { out[i] = map[w]; delete map[w]; }
      else out[i] = ln;
    }
    // 剩下的 map 项是原词典里不存在的新词：收集起来追加到末尾（for...in 枚举 map 的自有字符串键）。
    var extra = [];
    for (var k in map) extra.push(map[k]);
    var text = out.join('\n') + (extra.length ? '\n' + extra.join('\n') : '');
    // 只有确有新增词条时才在末尾补一个换行再拼 extra，避免多出空行；count 只回传有效条目数。
    return { text: text, count: entries.length };
  }
  /* 页面打开时恢复上次保存的读音纠正文本（IIFE：定义后立即执行）：从 localStorage 的 'ttsLex' 取值，
   * 有内容就填进 #lexText。只恢复用户草稿，不会自动应用；localStorage 被禁用或读取异常时静默忽略，保持空输入框。 */
  (function loadLex() {
    var saved = null;
    try { saved = localStorage.getItem('ttsLex'); } catch (e) {}
    if (saved) lexTextEl.value = saved;
  })();
  /* “保存读音纠正”按钮点击处理：解析文本 → 保存草稿 → 重建词典文本 → 通知 Worker 热重载引擎。
   * 1) 必须同时满足 ready（引擎已就绪）且 baseLex 存在（有原始词典可改写），否则只提示并 return；
   *    注意 baseLex 依赖 downloadModels 里那个未执行的赋值，按当前控制流它可能始终为 null（详见该处注释与汇报疑点）。
   * 2) parsed = parseLexLines(文本框内容)；没有任何有效条目就报错返回（不保存空内容，避免误清空）。
   *    有无效行但至少 1 条有效时继续，稍后以警告形式提示第一条错误、其余无效行忽略。
   * 3) 把文本框原文写进 localStorage 'ttsLex'（try/catch 静默失败）；rebuildLex 把有效条目合并进原始词典得到 rebuilt.text。
   * 4) 禁用按钮（防连点），进度置 100% 并提示正在重载；向 Worker 发 {type:'lex-update', text: rebuilt.text}。
   *    这里只发 text、没带 count，因此 Worker 回的 lex-ok.count 会按缺省 0 处理（已记录为疑点，未改）。
   * 5) 立即更新 #lexMsg 的提示/样式，并设 30 秒后无条件恢复按钮（兜底，不管成功失败）；
   *    真正的重载成功提示由 Worker 的 lex-ok 消息更新。副作用：写 localStorage、发 Worker 消息、改 DOM、设定时器。 */
  lexSaveBtn.addEventListener('click', function () {
    if (!ready || !baseLex) {
      setLexMessage('语音模型还在准备，稍等一会儿再保存。', 'msg err');
      return;
    }
    // 解析：有效行变成 lexicon 行，格式错误逐行收进 parsed.errors，不抛异常。
    var parsed = parseLexLines(lexTextEl.value);
    if (!parsed.entries.length) {
      setLexMessage('⚠️ 没有可保存的有效词条' + (parsed.errors.length ? '：' + parsed.errors[0] : ''), 'msg err');
      return;
    }
    // 先把文本框原文存成 localStorage 草稿（下次打开回填）；即使含无效行也保存，方便继续修改；存储不可用则静默忽略。
    try { localStorage.setItem('ttsLex', lexTextEl.value); } catch (e) {}
    // 用原始词典文本 + 有效条目生成完整的新 lexicon；随后只把文本发给 Worker，由它写入虚拟文件系统并重建引擎。
    var rebuilt = rebuildLex(parsed.entries);
    lexSaveBtn.disabled = true;
    showProg(100, '正在应用读音纠正，大约要等 10~15 秒…');
    workerSend({ type: 'lex-update', text: rebuilt.text });
    // 有无效行时用警告样式提示「有效 N 条、忽略 M 行、第一条错误」；全部有效则提示已保存并等待重载。
    if (parsed.errors.length) {
      setLexMessage('⚠️ 有效 ' + parsed.entries.length + ' 条，忽略无效 ' + parsed.errors.length + ' 行：' + parsed.errors[0], 'msg err');
    } else {
      setLexMessage('已保存 ' + parsed.entries.length + ' 条，正在应用读音纠正…', 'msg');
    }
    // 兜底：30 秒后恢复按钮，即使 Worker 没有回复也不会永久禁用（lex-ok/synth-err 都不会提前恢复它）。
    setTimeout(function () { lexSaveBtn.disabled = false; }, 30000);
  });

  // ================= Service Worker =================
  /* 注册 TTS 专用 Service Worker（sw.js，负责缓存页面壳/运行时与模型）：仅当浏览器支持 navigator.serviceWorker 时尝试。
   * updateViaCache:'none' 表示检查 SW 更新时连它脚本的 HTTP 缓存都跳过，确保及时拿到新版；注册是异步的，
   * 失败（如非安全上下文、浏览器限制）只 console.warn，不影响页面主功能，只是少了 SW 缓存/离线加速。
   * 作用域是当前 tts-web/ 目录；缓存名与版本号都在 sw.js 里维护。 */
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(function (e) {
      console.warn('SW register failed', e);
    });
  }

  /* 启动时机（2026-12-26：对所有人公开后简化）：
   * /tts-web/ 是纯浏览器本地合成，不要求登录，也不再加载 Firebase 或等待任何门禁回调。
   * 脚本加载到这里就启动 Worker：Worker 先取同源 wasm 运行时，再向主线程要公开模型（约 170MB，首次较慢，之后走缓存）。
   * 代码仍全部在本机执行，合成文字只经 postMessage 交给同源 Worker，不上传任何服务器；也不需要任何站长令牌。 */
  startWorker();
})();
