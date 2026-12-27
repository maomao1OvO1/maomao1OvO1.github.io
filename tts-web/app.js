/* 🎙️ 声库实验室 · 网页版 —— 主线程 UI（模板：games/tts.html，云端部分剔除）
 * 【用途】声库实验室网页版的主线程脚本（Web Worker 在 tts-worker.js，主线程只通过 postMessage 与它通信）：
 *   管理输入、滑块、预计等待/剩余/完成时间、进度条（真实字节进度、速度与剩余时间、失败重试、取消下载）、
 *   试听与下载 WAV、读音纠正、清理模型缓存。音色（pitchShift）与音量（applyVolume）的采样处理与云端 tts.js 相同（照搬，保证听感一致）。
 * 【加载/调用方】tts-web/index.html 在 php2lex.js 之后用 script 标签加载本文件（app.js?v=32）。
 *   整段代码包在立即执行函数表达式（IIFE：定义后马上执行的匿名函数）里，避免局部变量泄漏到全局；
 *   本页对所有人公开，没有登录门禁、Firebase 依赖或 __ttsGate* 全局约定；脚本加载后末尾直接 startWorker() 启动本地 Worker。
 * 【依赖的 DOM id】hint、text、speed/speedV、volume/volumeV、pitch/pitchV、noise/noiseV、noiseW/noiseWV、
 *   silence/silenceV、pLow/pNor/pHigh、eta、lexText/lexSave/lexMsg、go、dl、progWrap/progBar/progPct/progTxt、
 *   status、playerWrap/player/fileinfo；进度区另有 progTrack（role="progressbar" 的轨道，同步 aria-valuenow）、
 *   retryBtn（失败时显示「重试下载」、取消后显示「继续下载」）、cancelBtn（仅下载中可点的「取消下载」）；
 *   模型缓存区有 clearCacheBtn（清理模型缓存）、reloadModelsBtn（清理后重新下载模型）。
 *   这些元素都由 index.html 提供；新增的进度/缓存元素代码里统一判空，旧缓存页面结构缺元素时不报错。
 *   基础元素在脚本开头就取到并调用 addEventListener，改名要两边同步，缺元素会在初始化时直接报错。
 * 【依赖的浏览器接口】localStorage（本机键值存储，键 ttsPrefs、ttsLex）、Worker、AbortController、Blob/URL.createObjectURL、
 *   navigator.serviceWorker、caches（Cache Storage）、audio 元素；可选全局 window.TTS_MODEL_BASE（自定义模型源）；
 *   依赖 php2lex.js 的 pyToLexiconLine；界面过渡用全站 window.MMTransition（缺失时直接显隐）。
 * 【主要流程】
 *   ① 取 DOM、绑定滑块/按钮/文本输入，读取上次音效偏好，注册 Worker 消息回调与 Service Worker；
 *   ② 直接 startWorker() 创建 Worker；Worker 要模型时 downloadModels() 串行下载
 *      （流式报告字节进度，再把模型 buffer 所有权转移给 Worker），收到 ready 才允许合成；
 *   ③ 点「合成」把文字、语速与三项音效参数发给 Worker；收到 synth-ok 的 Float32 采样后先变调再调音量、
 *      编码成 WAV Blob，生成试听 URL 并启用下载；失败在状态栏提示并恢复按钮；
 *   ④ 「读音纠正」把用户输入解析成 lexicon 行，替换/追加到原始 lexicon.txt 文本后发给 Worker 热重载引擎。
 * 【隐私】文字只经 postMessage 交给同源 Worker、在本机浏览器内合成，不会上传任何服务器；模型首次从公开仓库或
 *   本地 models/ 下载（约 170MB），之后靠浏览器/Service Worker 缓存；localStorage 只存音效偏好（ttsPrefs）与读音纠正文本（ttsLex）。
 * 【修改注意点】
 *   - 改本文件后同步递增 index.html 的 app.js?v=32 与 sw.js 的 VERSION（当前 tts-web-v40）及 CORE 里的 app.js?v=32 条目；
 *     改 worker/php2lex/wasm 同样要同步引用处 ?v= 与 VERSION。
 *   - 改模型文件名/大小/分卷要同时对齐 tts-worker.js 的 MODEL_FILES 与这里的 name/parts/size；模型 URL 的 ?v=3 与
 *     sw.js 的 MODELS_CACHE（tts-web-models-v7）配套；本文件的 TTS_MODELS_CACHE 也要与之一致，清缓存只按 tts-web-models-* 前缀删。
 *   - 采样处理（pitchShift/applyVolume/toWav）与云端 tts.js 保持一致；其中的阈值、缩放系数和 WAV 头不要随手改，会改变听感或文件格式。
 *   - 滑块默认值需与 tts-worker.js 的 ttsParamsDefault() 及 index.html 的 value 一致。
 *   - 读音纠正依赖下载 lexicon.txt 时留下的 baseLex 原文；调整 downloadModels 的流程时注意保留这个赋值。
 *   - 下载进度只认 dl 里的真实字节：进度以 MODEL_TOTAL（MODEL_FILES 名义字节之和）为分母，下载中上限 99%，
 *     全部文件下载/拼接/交给 Worker 后才写 100%；失败（failed）与用户取消（cancelled）都保留 dl 的位置与字节，
 *     由「重试下载 / 继续下载」（同一个 #retryBtn 入口）接着下；旧下载链用 dl.gen 代次与 dl.cancelled 隔离。
 *   - 「清理模型缓存」经原生 confirm 确认后只删 TTS 模型缓存（tts-web-models-*，当前 tts-web-models-v7），
 *     不动页面静态缓存 tts-web-v*，更不动主站 maomao-v*；随后终止 Worker、重置模型状态并显示「重新下载模型」。
 *     下载中/模型准备中提示先取消或等待，合成中提示等合成结束，避免清理与在途请求/内存合成互相打架。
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
  /* 进度区进度相关：progTrack 是带 role="progressbar" 的轨道（用来同步 aria-valuenow，读屏能读到进度）；
   * retryBtn 在下载失败时显示「重试下载」、用户取消后显示「继续下载」。两者在 index.html 里都有 id，这里仍判空，防止旧缓存页面结构不匹配时直接报错。 */
  var progTrack = $('progTrack'), retryBtn = $('retryBtn');
  /* 取消与缓存按钮：cancelBtn 是仅在下载中显示的「取消下载」；clearCacheBtn 是带确认的「清理模型缓存」入口；
   * reloadModelsBtn 是清理后出现的「重新下载模型」按钮。同样都判空，旧页面结构缺元素时不影响其它流程。 */
  var cancelBtn = $('cancelBtn'), clearCacheBtn = $('clearCacheBtn'), reloadModelsBtn = $('reloadModelsBtn');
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
   *   Blob 是浏览器里“一块只读的二进制数据”（这里是一段 WAV 文件内容）；blob URL 是 URL.createObjectURL
   *   为它在内存里生成的临时本地地址（形如 blob:…），只在当前页面有效，#player 的 src 就指向它，页面关闭或 revoke 后失效。
   * baseLex：下载 lexicon.txt 时保留的原始文本（单/多分卷都保存），作为读音纠正的替换底稿。 */
  var worker = null, ready = false;
  /* Worker 回传的「已收到几个模型文件」计数：只用于记录/排查，不写到 #progTxt 覆盖下载文案。 */
  var workerGotModels = 0;
  var lastWav = null, curObjUrl = null;
  var syncing = false;
  var baseLex = null;   // 原始 lexicon.txt 文本（下载时保留）
  // 模型下载失败（或引擎准备阶段出错）后后台可能还会迟来几条「准备中」阶段消息；用此标记忽略它们，
  // 避免进度区把失败文案与「重试下载」按钮覆盖成「正在准备…」，状态栏仍保持失败原因。
  // 下载失败后进度区由 dl.phase='failed' 保持失败文案与重试按钮；stage 分支只看 modelLoadFailed，与 dl.phase 无关。
  var modelLoadFailed = false;

  // ================= 进度条显示（直接显示真实值，不用 JS 平滑动画） =================
  /* 这里只负责把百分比直接写到 DOM，没有 JS 动画定时器：顺滑感交给 .tts-prog-bar 的 CSS width transition；
   * 下载阶段的单调性（只增不减、下载中上限 99%）由 dlRender / dl 的字节统计保证，这里不限制“只能增加”。 */
  var shownPct = 0;   // 当前已画到 DOM 的百分比（整数，0..100），只用于记录/调试，不驱动任何动画
  /* 把百分比 v 真正画到 DOM：非法/越界先纠正（非有限数当 0，夹到 0..100 并向下取整），写 #progBar 的 style.width、
   * #progPct 的文字与 #progTrack 的 aria-valuenow（读屏能读到进度）。try/catch 静默兜底，避免元素缺失或样式受限时打断流程。
   * 注意这里不限制“只能增加”——下载阶段的单调由 dl.pct 的 Math.max 负责；合成/准备等阶段可以合法地切到别的占位值。 */
  function setProgW(v) {
    try {
      v = isFinite(v) ? Math.max(0, Math.min(100, Math.floor(v))) : 0;
      shownPct = v;
      progBar.style.width = v + '%';
      progPct.textContent = v + '%';
      if (progTrack) {
        progTrack.setAttribute('aria-valuenow', String(v));
        // 无障碍 P1-16：同步 aria-valuetext（读屏聚焦进度条时读「已下载 42%」）；进度条本身不是 live，不会随每个数据块播报。
        progTrack.setAttribute('aria-valuetext', '已下载 ' + v + '%');
      }
    } catch (e) {}
  }
  /* 显示进度区并把百分比设为 pct、说明文字设为 txt（txt 省略时保留原文字；本文件的调用都传了文字）。
   * 先记下面板/文字是否已显示，再 showPanel、setProgW(pct)；文字有变化且原本已显示时给说明一句淡入（纯视觉层，不影响数值）。
   * 无返回值；不再启动任何定时器。 */
  function showProg(pct, txt) {
    // 记录是否已经可见，避免面板刚淡入时又给内部说明叠加一层淡入而显得过暗。
    var wasShown = progWrap.style.display !== 'none' && !progWrap.classList.contains('mm-fade-out');
    var oldTxt = progTxt.textContent;
    showPanel(progWrap);
    setProgW(pct);
    if (txt !== undefined) progTxt.textContent = txt;
    if (wasShown && oldTxt !== progTxt.textContent) fadeUpdate(progTxt);
  }
  /* 隐藏进度区（#progWrap）；不改已缓存的百分比与下载状态，下次 showProg 会按真实值重新写回。 */
  function hideProg() { hidePanel(progWrap); }
  /* ===== 无障碍 P1-16：视觉隐藏的阶段播报（#srProg，role=status aria-live=polite）=====
   * 目的：让读屏用户听到「开始下载模型」「模型准备中」「模型已下载…」「下载失败」「已取消下载」「开始合成」「合成完成」「已清理」这些阶段；
   * 进度百分比不进 live（会刷屏）：下载中最多每 5 秒或每 10% 播一次「已下载 42%」，其余时间只更新 aria-valuenow/valuetext。
   * 旧缓存页面没有 #srProg 时静默跳过（判空），不影响流程。 */
  var srProgEl = $('srProg');
  var annState = { lastPct: -1, lastT: 0, lastText: '' };
  /* 写入阶段播报文案；same=true 时即使文字相同也重写一遍（例如重试下载时「开始下载」要再次播报：
   * 先清空再写，读屏才会认为区域内容有新变化）。返回 undefined。 */
  function announce(text, same, targetEl) {
    var el = targetEl || srProgEl;
    if (!el || !text) return;
    if (!same && text === annState.lastText) return;
    if (!targetEl) annState.lastText = text;
    // 同步写入（不延迟），与页面其它文案更新同一时刻生效；若文字与当前区域内容完全相同，先清空，下一拍再写入，
    // 保证同文案的再次播报（如连续两次「开始下载模型」）也能被读屏识别为变化。
    if (el.textContent === text) {
      el.textContent = '';
      setTimeout(function () { el.textContent = text; }, 30);
    } else {
      el.textContent = text;
    }
  }
  /* 下载进度播报节流：距上次不足 5 秒且百分比增量不足 10 时不播；force=true 时立刻播（开始/结束/失败/取消等阶段切换）。 */
  function announceProgress(pct, force) {
    var now = Date.now();
    pct = Math.max(0, Math.min(100, Math.floor(isFinite(pct) ? pct : 0)));
    if (!force && pct < 100 && pct - annState.lastPct < 10 && now - annState.lastT < 5000) return;
    annState.lastPct = pct;
    annState.lastT = now;
    announce('已下载 ' + pct + '%', !!force);
  }
  /* 更新状态提示文字并切换样式：txt 为空显示空串；cls 可为 'ok' 或 'err'，拼在基础类名 'msg' 后面
   * （对应 index.html 里 .msg.ok 绿色、.msg.err 红色）。副作用只有写 #status 的 DOM。 */
  function setStatus(txt, cls) {
    var oldTxt = statusEl.textContent, oldCls = statusEl.className;
    statusEl.textContent = txt || '';
    statusEl.className = 'msg' + (cls ? ' ' + cls : '');
    // 显示/更新时淡入；清空状态仍同步执行，不能让旧提示在淡出期间盖住新的流程状态。
    if (statusEl.textContent && (oldTxt !== statusEl.textContent || oldCls !== statusEl.className)) fadeUpdate(statusEl);
  }

  /* ===== 显示层文案翻译（不改 Worker 协议、进度百分比和业务逻辑） =====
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
  /* 把下载速度（字节/秒）格式化成界面文案：≥1 MiB/s 用「X.X MB/s」，否则用「X KB/s」（不足 1KB 保留为整数 KB/s，
   * 再慢就显示「1 KB/s」避免出现 0.0 的怪文案）；非有限数或 ≤0 返回空串，调用方据此省略速度与剩余时间。
   * 这里按 1024 进制（与 MODEL_TOTAL 的 MB 口径一致）；无副作用。 */
  function fmtSpeed(bps) {
    bps = Number(bps);
    if (!isFinite(bps) || bps <= 0) return '';
    var mb = bps / 1048576;
    if (mb >= 1) return mb.toFixed(1) + ' MB/s';
    var kb = bps / 1024;
    if (kb >= 10) return Math.round(kb) + ' KB/s';
    return Math.max(1, kb).toFixed(1) + ' KB/s';
  }
  /* 把剩余秒数格式化成 mm:ss（向上取整，未完成时不出现 00:00；分钟可超过 99 时原样显示，不截断）；非有限数或负数返回空串，
   * 调用方据此省略。与 fmtSec 的「X 分 X 秒」不同，这里用补零分秒，方便在下载文案里快速一眼看出还要等多久。 */
  function fmtEta(sec) {
    sec = Number(sec);
    if (!isFinite(sec) || sec < 0) return '';
    // 向上取整：还没下载完时永远不显示 00:00（哪怕只剩半秒），避免让人误以为已经完成。
    sec = Math.ceil(sec);
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' + m : String(m)) + ':' + (s < 10 ? '0' + s : String(s));
  }
  /* 把「大约还有 sec 秒」换算成本地时钟的预计完成时刻 HH:MM（24 小时制、两位补零）。
   * 负数按 0 处理（Math.max）。注意 Math.max(0, sec) 只挡负数、挡不住 NaN：sec 若为 NaN 结果仍是 NaN，时钟会显示成「NaN:NaN」。
   * 当前唯一的调用方是「合成并试听」点击处理，传入的是按经验估算的秒数（由字数/语速算出，语速滑块下限 0.6，必为有限数），
   * 那是估算而非实测等待时间；以后新增调用时要先保证 sec 是有限数。 */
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
  /* 无障碍 P2-9：给六个滑块同步 aria-valuetext（读屏拖动时读「语速 1.2 倍」「音色 清脆1.2×」等）。
   * 单独用一个函数，input 事件与程序改值（applyPrefs、原声按钮）两处都调用；滑块没有 live，不会刷屏。 */
  function syncRangeValue(ranges) {
    ranges.forEach(function (r) {
      var el = document.getElementById(r.id);
      if (el) el.setAttribute('aria-valuetext', r.fmt(el.value));
    });
  }
  /* 六个滑块的 aria-valuetext 文案（与界面显示 #speedV/#pitchV/... 同一套格式，只是多了中文量词）。 */
  var RANGE_TEXT = [
    { id: 'speed', fmt: function (v) { return '语速 ' + parseFloat(v).toFixed(2) + ' 倍'; } },
    { id: 'volume', fmt: function (v) { return '音量 ' + parseFloat(v).toFixed(1) + ' 倍'; } },
    { id: 'pitch', fmt: function (v) { return '音色 ' + pitchLabel(v); } },
    { id: 'noise', fmt: function (v) { return '情绪 ' + Math.round(v * 100); } },
    { id: 'noiseW', fmt: function (v) { return '韵律 ' + Math.round(v * 100); } },
    { id: 'silence', fmt: function (v) { return '句间停顿 ' + Math.round(v * 100); } }
  ];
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
    el.addEventListener('input', function () {
      displayEl.textContent = fmt(el.value);
      // 无障碍 P2-9：同一个 input 事件里同步 aria-valuetext，读屏拖动/键盘微调时能读到当前值。
      var rt = null;
      for (var i = 0; i < RANGE_TEXT.length; i++) if (RANGE_TEXT[i].id === el.id) rt = RANGE_TEXT[i];
      if (rt) el.setAttribute('aria-valuetext', rt.fmt(el.value));
    });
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
    // 无障碍 P2-9：程序改 value 不会触发 input，这里补一次 aria-valuetext 同步。
    syncRangeValue(RANGE_TEXT);
  })();
  // 页面加载时按默认值先同步一次六个滑块的 aria-valuetext（没有保存偏好时也会执行）。
  syncRangeValue(RANGE_TEXT);

  // ================= Worker 通信 =================
  /* 向 Worker 发消息的快捷封装：m 是消息对象，transfer 是可选的 ArrayBuffer 所有权转移列表（不传就空数组）。
   * 页面没有登录门禁，脚本加载完就直接 startWorker() 创建 Worker；这里的 if (worker) 只是防御性判空
   * （Worker 已被终止/尚未创建时静默不发，避免访问 null）。副作用：异步投递给 Worker。 */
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
  /* 把清单里各文件的名义大小加起来，只用于算已下载百分比与剩余量；reduce 的 a 是累计值，f 是当前文件项。
   * 按当前清单逐项相加（170,429,550 + 6,838,024 + 655 + 59,154 + 64,482 + 88,630 + 21,974）为 177,502,469 字节，
   * 约 169.28 MiB；页面上的“约 170MB”是 Math.ceil 后的口语化取整。运行时以代码求和结果 MODEL_TOTAL 为准，
   * 这个数只影响百分比与剩余时间估算，不会用来截断下载数据。 */
  var MODEL_TOTAL = MODEL_FILES.reduce(function (a, f) { return a + f.size; }, 0);

  /* 页面清理模型缓存时要删除的 Cache Storage 名称，必须与 tts-web/sw.js 的 MODELS_CACHE 保持一致
   * （当前为 tts-web-models-v7）。清理只按这个 TTS 专属前缀删除，页面静态缓存 tts-web-v* 与主站 maomao-v* 都不能碰。 */
  var TTS_MODELS_CACHE = 'tts-web-models-v7';

  /* ================= 模型下载：按真实字节汇总的单调进度（含速度/剩余时间、失败重试、取消下载） =================
   * 【规则】
   *   1) 唯一事实来源是字节：dl.completedBytes 是已经整卷读完并收进 buffers 的字节数（含此前已发送给 Worker 的文件），
   *      dl.inflight 是当前这一卷已经收到的字节数；当前总字节 = completedBytes + inflight。
   *   2) 百分比 = floor(已显示字节 / MODEL_TOTAL * 100)，与 dl.pct 取较大值（只增不减）；下载过程中最多 99%，
   *      只有全部文件下载、拼接完成并交给 Worker（fileIndex 走到末尾）才由 finishDownload() 写成 100%。
   *   3) dl.shownBytes 是界面曾显示过的最大字节数：重试重新读同一卷时字节从头接收，但百分比与“已下载 X MB”都不回退。
   *   4) 重试复用 dl 的 fileIndex/partIndex/buffers/completedBytes/shownBytes/pct：已发给 Worker 的文件、当前文件已读完的
   *      分卷不重下，从失败的那一卷继续（按卷重新请求；不依赖服务器支持 Range）。界面文案会明确写“正在重试下载模型…”。
   *   5) 失败只把技术原因写 console.warn（文件名/HTTP 状态/字节数只用于排查），界面保留当前真实进度并标红说明，
   *      同时显示「重试下载」按钮；不暴露内部细节给访客。
   *   6) Worker 的 stage / progress 在下载、准备、失败、取消阶段不覆盖进度文案：进度文案由 dlRender() 在全过程维护；
   *      stage 只在没有 dl、dl.phase 为 idle/ready 且 modelLoadFailed 为 false 时才会写 #progTxt（见 onmessage 分支），
   *      progress 只记计数。模型下载完成后显示“模型已下载，正在准备语音模型（约 10~30 秒）…”，与下载百分比区分开。
   *   7) 速度/剩余时间：dl.recvTotal 统计本次页面里真实收到的字节（重试/取消后重收的也累计），dlRender() 每 ≥200ms
   *      记一个采样点，只用最近约 4 秒的窗口（且跨度至少 0.8 秒）算速度；剩余时间用“界面进度剩余字节 ÷ 速度”换算成
   *      mm:ss。文案节流 400ms 更新一次，进度条仍每个数据块都更新。
   *   8) 取消下载：每轮下载新建 AbortController 并把 signal 传给 fetch；点「取消下载」后 abort 当前请求、
   *      停止后续分卷，状态置为 'cancelled' 并保留 dl 的位置字段与 buffers。已读完的分卷不重下，点「继续下载」复用
   *      #retryBtn 从当前分卷接着下。dl.gen 是下载链代次，失败/取消后的旧链迟到回调不会污染新的一轮。
   * 【下载状态对象字段】
   *   fileIndex      下一个要下载/发送的文件在 MODEL_FILES 中的下标（0..7）
   *   partIndex      当前文件下一个要下载的分卷下标（单文件文件为 0）
   *   buffers        当前文件已读完的分卷字节（Uint8Array 数组，按下载顺序）
   *   completedBytes 已读完的卷的字节总和（含已发送给 Worker 的文件）
   *   inflight       当前正在读的那一卷已收到的字节
   *   shownBytes     界面曾显示过的最大字节数（只增不减）
   *   pct            界面当前百分比（0..99 下载中 / 100 完成）
   *   running        是否有一轮下载链正在跑（防止连点「重试/继续」造成两套下载并发）
   *   phase          'idle' 未开始 / 'downloading' 下载中 / 'preparing' 模型已交给 Worker 等待准备 / 'ready' 可合成 /
   *                  'failed' 失败待重试 / 'cancelled' 用户取消待继续
   *   cancelled      用户是否刚取消（downloadModels 开始新一轮时清回 false；旧链靠它和 gen 两个条件一起失效）
   *   gen            下载链代次（每次 downloadModels +1；finish/fail 只处理自己那一代）
   *   abortCtrl      当前这轮下载的 AbortController（结束/失败/取消后置 null）
   *   attempts       尝试次数（0=未开始，首次为 1，每次重试/继续 +1）
   *   retrying       本次尝试是否为重试（attempts>0 时开始的）
   *   recvTotal      本次页面生命周期里实际收到的模型字节总数（速度采样用；重试重复收到也计入）
   *   speedSamples   最近速度采样点数组，每项 {t:毫秒时间, b:当时的 recvTotal}
   *   spd            最近一次估算速度（字节/秒；无法估算时为 0）
   *   lastTextT      上次改写 #progTxt 的时间（文案节流用）
   * 首次请求模型时创建 dl；之后的重试/继续一直复用它，所以进度不会归零。 */
  var dl = null;

  /* 创建一份全新的下载状态（只在首次请求模型或清理缓存后重新下载时调用；重试/继续不调用它，避免进度归零）。
   * @returns {Object} 字段含义见上方【下载状态对象字段】。 */
  function newDownloadState() {
    return {
      fileIndex: 0, partIndex: 0, buffers: [], completedBytes: 0, inflight: 0, shownBytes: 0, pct: 0,
      running: false, phase: 'idle', cancelled: false, gen: 0, abortCtrl: null,
      attempts: 0, retrying: false, recvTotal: 0, speedSamples: [], spd: 0, lastTextT: 0
    };
  }
  /* 重置速度采样（每次开始/重试/继续下载时调用）：清空采样窗口、速度与文案节流时间，下一帧 dlRender 会立即写一次文案。
   * 不重置 recvTotal——它是页面生命周期内的累计接收量，只有新建 dl 才归零；这样窗口首尾相减就是这轮的真实流速。
   * 无返回值，只改 dl 的 spd/speedSamples/lastTextT。 */
  function dlResetSpeed() { dl.spd = 0; dl.speedSamples = []; dl.lastTextT = 0; }
  /* 判断某条下载链是否已过期：dl 被替换、代次变了或用户已取消，只要任一成立，该链就不该再碰界面/状态。
   * 返回布尔值；无副作用。 */
  function dlStale(gen) { return !dl || dl.gen !== gen || dl.cancelled; }
  /* 构造一个中止错误（给已过期/已取消的下载链 reject 用，名称沿用 AbortError 便于控制台排查）；
   * 老浏览器可能不支持 DOMException 构造器，此时退回普通 Error。无副作用。 */
  function dlAbortError() {
    try { return new DOMException('模型下载已取消', 'AbortError'); }
    catch (e) { var err = new Error('模型下载已取消'); err.name = 'AbortError'; return err; }
  }
  /* 显示/隐藏下载失败后的「重试下载」按钮；按钮在 #progWrap 内，隐藏进度区时会一起看不到。
   * label 可选：失败显示「重试下载」、取消后显示「继续下载」。无返回值，只改 #retryBtn（缺失时静默跳过）。 */
  function hideRetryBtn() { if (retryBtn) retryBtn.hidden = true; }
  function showRetryBtn(label) {
    if (!retryBtn) return;
    if (label) retryBtn.textContent = label;
    retryBtn.hidden = false;
  }
  /* 显示/隐藏「取消下载」按钮：仅 phase === 'downloading' 且下载链在跑时显示且可点，其它阶段隐藏并禁用，避免误触。 */
  function hideCancelBtn() { if (cancelBtn) { cancelBtn.hidden = true; cancelBtn.disabled = true; } }
  function showCancelBtn() { if (cancelBtn) { cancelBtn.hidden = false; cancelBtn.disabled = false; } }
  /* 把当前下载状态渲染到进度区（不显示/隐藏面板，也不切换阶段）：写宽度、右侧百分比、aria-valuenow 与下载文案。
   * 百分比只增不减：取 min(99, floor(shownBytes / MODEL_TOTAL * 100)) 与 dl.pct 的较大值；99% 的上限保证
   * “全部文件下载/拼接完成前不显示 100%”。速度按最近约 4 秒窗口（至少 0.8 秒跨度）估算，显示成
   * “约 X MB/s（或 X KB/s）”，剩余时间显示成 mm:ss；无法估算时省略速度与剩余时间。
   * 进度条/百分比每个数据块都更新；说明文字默认节流 400ms 更新一次（force=true 时立即更新，用于开始/重试提示）。
   * 无返回值；副作用是写进度区 DOM（setProgW、#progTxt）与 dl.pct/spd/speedSamples/lastTextT。 */
  function dlRender(force) {
    if (!dl) return;
    var pct = Math.min(99, Math.floor(dl.shownBytes / MODEL_TOTAL * 100));
    if (!isFinite(pct) || pct < 0) pct = 0;
    if (pct > dl.pct) dl.pct = pct;          // 单调不减：晚到的计算值更小也不会把界面数字拉回去
    // 进度条与百分比始终按最新值写（CSS 过渡负责顺滑），不受下面文案节流影响。
    setProgW(dl.pct);
    // 无障碍 P1-16：进度百分比不进 live；这里按 5 秒/10% 节流播报一次（announceProgress 内部判断）。
    announceProgress(dl.pct, false);
    var now = Date.now();
    // 速度采样：至少间隔 200ms 记一个点；只保留最近约 4 秒，避免长下载时数组无限增长。
    var samples = dl.speedSamples;
    var last = samples.length ? samples[samples.length - 1] : null;
    if (!last || now - last.t >= 200) {
      samples.push({ t: now, b: dl.recvTotal });
      while (samples.length > 1 && now - samples[0].t > 4000) samples.shift();
    }
    var speed = 0;
    if (samples.length) {
      var span = (now - samples[0].t) / 1000;
      // 至少观察 0.8 秒再算速度，避免刚开始/刚重试时一两个采样点把速度估得夸张。
      if (span >= 0.8) {
        var gain = dl.recvTotal - samples[0].b;
        if (gain > 0) speed = gain / span;
      }
    }
    dl.spd = speed;
    // 文案节流：距上次写入不足 400ms 且不是强制刷新时，只更新了上面的进度条就返回。
    if (!force && now - dl.lastTextT < 400) return;
    dl.lastTextT = now;
    var mb = (Math.min(dl.shownBytes, MODEL_TOTAL) / 1048576).toFixed(1);
    var left = Math.max(0, MODEL_TOTAL - dl.shownBytes);
    // 1048576 是 1 MiB；Math.ceil(MODEL_TOTAL / 1048576) 得到 170，与页面“约 170MB”的口径一致。
    var detail = mb + ' / 约 ' + Math.ceil(MODEL_TOTAL / 1048576) + ' MB';
    var speedTxt = fmtSpeed(dl.spd);
    if (speedTxt) {
      detail += '，约 ' + speedTxt;
      var etaTxt = fmtEta(left / dl.spd);
      if (etaTxt) detail += '，剩余 ' + etaTxt;
    }
    var txt = (dl.retrying ? '正在重试下载模型…' : '正在准备语音模型…') + '已下载 ' + dl.pct + '%（' + detail + '）';
    if (progTxt.textContent !== txt) progTxt.textContent = txt;
  }
  /* 开始（或重试/继续）下载全部模型并逐个把字节所有权交给 Worker；没有返回值，进度和失败都直接写界面。
   * 调用时机：① Worker 发来 need-models → 首次开始；② 用户点「重试下载」→ 从上次失败的位置继续；
   *            ③ 用户点「继续下载」→ 从取消的位置继续；④ 清理缓存后点「重新下载模型」→ 新建 Worker 再次 need-models。
   *  - 首次/重新下载：创建新的 dl；重试/继续：复用 dl（fileIndex/partIndex/buffers/completedBytes/shownBytes/pct 全保留），
   *    attempts+1、retrying=true。
   *  - running / preparing / ready 时直接返回，防止连点造成两条下载链并发，也防止重复发送同一批文件。
   *  - 每轮都新建 AbortController 并递增 dl.gen，再把长度固定（MODEL_FILES.length）的 Promise 链重新挂一遍；
   *    downloadOneFileStep(gen) 每次读取 dl.fileIndex 的当前值，所以重试/继续时链从上次没做完的文件继续；
   *    成功 finishDownload(gen)，任何失败 failDownload(e, gen)（保留进度与位置）。
   *  - 进度文案由 dlRender() 写；模型准备阶段的 Worker 消息不再覆盖它（见 onmessage 的 stage/progress 分支）。
   * 副作用：发起网络请求（经 mock/浏览器/SW 缓存）、写进度/状态 DOM、把模型 buffer transfer 给 Worker、更新 baseLex。 */
  function downloadModels() {
    if (!dl) dl = newDownloadState();
    if (dl.running || dl.phase === 'ready' || dl.phase === 'preparing') return;
    dl.cancelled = false;
    dl.phase = 'downloading';
    dl.gen += 1;
    var gen = dl.gen;
    // 现代浏览器都有 AbortController；缺失时仍能靠 dlStale 在下一块数据时停下，只是无法立刻中断网络。
    dl.abortCtrl = typeof AbortController === 'function' ? new AbortController() : null;
    dl.retrying = dl.attempts > 0;
    dl.attempts += 1;
    dl.inflight = 0;
    dl.running = true;
    modelLoadFailed = false;
    dlResetSpeed();
    hideRetryBtn();
    showCancelBtn();
    progTxt.className = 'msg';
    showProg(dl.pct, dl.retrying ? '正在重新连接，继续下载模型…' : '正在准备语音模型…');
    // 无障碍 P1-16：阶段变化立刻播报（开始/继续下载），进度百分比照旧只每秒/每 10% 节流播。
    announce(dl.retrying ? '继续下载模型' : '开始下载模型', true);
    announceProgress(dl.pct, true);
    dlRender(true);
    var chain = Promise.resolve();
    MODEL_FILES.forEach(function () {
      chain = chain.then(function () { return downloadOneFileStep(gen); });
    });
    // 用包装函数传入 gen；catch 里也不会把旧一代的 AbortError 当成新一次下载的失败。
    chain.then(function () { finishDownload(gen); }).catch(function (e) { failDownload(e, gen); });
  }
  /* 下载清单里的“下一个文件”（下标取 dl.fileIndex 的当前值）到结束：先从 dl.partIndex 开始把剩余分卷串行读完，
   * 再把各分卷按顺序拼成完整文件、交给 Worker。
   *  - gen 是本轮下载链的代次；开头、每卷结束后都检查 dlStale(gen)，取消/换轮后立即停手。
   *  - 分卷读取用 downloadOnePart(f, fileNames[partIdx], gen)；每读完一卷，finishPart() 把它放进 dl.buffers、
   *    累加 completedBytes、partIndex+1。
   *  - 全部卷读完：一块都没有 → 抛错（由 failDownload 转为界面失败）；单文件直接用唯一块；多分卷按顺序拼成新数组。
   *    无论单文件还是多分卷，只要是 lexicon.txt 就把 UTF-8 原文存进 baseLex（读音纠正的底稿）；
   *    这一步在单/多分卷分支之外，lexicon.txt（单卷）同样会保存，读音纠正不会卡在“还在准备”。
   *  - 发送前把 dl.fileIndex 推进到下一个文件、清空当前文件的分卷缓存（dl.buffers=[]、dl.partIndex=0），
   *    再把 buf.buffer 以 transfer 方式零拷贝交给 Worker（name 用目标文件名而不是分卷名）。
   *  - 任何一步 reject 都向上抛给 downloadModels 的 catch；此时 dl.fileIndex/partIndex/buffers/completedBytes 恰好停在
   *    “最后一个读完的位置”，重试/继续从这里继续。返回 Promise<void>。 */
  function downloadOneFileStep(gen) {
    if (dlStale(gen)) return Promise.reject(dlAbortError());
    var fi = dl.fileIndex;
    if (fi >= MODEL_FILES.length) return Promise.resolve();
    var f = MODEL_FILES[fi];
    var fileNames = f.parts || [f.name];
    var partChain = Promise.resolve();
    for (var pi = dl.partIndex; pi < fileNames.length; pi++) {
      (function (partIdx) {
        // 用 IIFE 捕获当前分卷下标，保证每个 .then 下载的是各自的那一卷（var 在循环里不捕获会拿到最后的值）。
        partChain = partChain.then(function () { return downloadOnePart(f, fileNames[partIdx], gen); });
      })(pi);
    }
    return partChain.then(function () {
      // 分卷读完到发送给 Worker 之间没有异步间隙；仍再检查一次，避免取消后还把数据发出去。
      if (dlStale(gen)) throw dlAbortError();
      if (dl.buffers.length === 0) throw new Error(f.name + ' 下载为空');
      var buf;
      if (fileNames.length === 1) {
        buf = dl.buffers[0];
      } else {
        // 多分卷合并：model.part1 在前、model.part2 在后，按 dl.buffers 的顺序拷进一块新的连续数组。
        var total = 0;
        dl.buffers.forEach(function (b) { total += b.length; });
        buf = new Uint8Array(total);
        var off = 0;
        dl.buffers.forEach(function (b) { buf.set(b, off); off += b.length; });
      }
      if (f.name === 'lexicon.txt') {
        try { baseLex = new TextDecoder('utf-8').decode(buf); } catch (e) {}
      }
      dl.buffers = [];
      dl.partIndex = 0;
      dl.fileIndex = fi + 1;
      workerSend({ type: 'model-data', name: f.name, buffer: buf.buffer }, [buf.buffer]);
    });
  }
  /* 一卷读完后的统一记账（流式读取与 arrayBuffer 回退都走这里）：completedBytes += 本卷字节、partIndex+1、
   * inflight 归零、buffers 收进这卷的连续 Uint8Array；shownBytes 只增不减（正常情况下 completedBytes 已追上，不需额外提升）。
   * 无返回值；只改 dl 字段并重绘进度。 */
  function finishPart(buf) {
    dl.completedBytes += buf.length;
    dl.buffers.push(buf);
    dl.partIndex += 1;
    dl.inflight = 0;
    if (dl.completedBytes > dl.shownBytes) dl.shownBytes = dl.completedBytes;
    dlRender();
  }
  /* 下载一个分卷/单文件（fn 是实际请求的文件名，f 是它所属的逻辑文件，gen 是本轮下载链代次）并流式累计进度：
   *  - 地址 MODEL_BASE + fn + '?v=3'：?v=3 是模型资源版本标识，也参与 Service Worker 模型缓存（MODELS_CACHE）的匹配键；
   *    换模型内容时要递增它并同步考虑 sw.js 的 MODELS_CACHE 版本；{cache:'no-cache'} 让浏览器 HTTP 缓存先向服务器校验新鲜度
   *    （是否命中 SW 的 MODELS_CACHE 仍由 sw.js 判断）。非 2xx 直接抛错（不能把错误页当模型数据）。
   *  - fetch 额外带 signal（本轮 AbortController 的 signal），点「取消下载」时浏览器会真正中止请求；
   *    每读一块前再检查 dlStale(gen)，即便浏览器/测试 mock 不理会 signal，也会停读并取消 stream，不会继续写进度。
   *  - Content-Length 只用于完整性校验（缺失/为 0 时不校验）；进度一律按真实收到的字节数，不依赖响应头。
   *  - 现代浏览器都有 res.body 可读流：getReader() 逐块读，chunks 暂存（最后按 received 预分配一块连续 Uint8Array），
   *    每收一块：received += 块长 → dl.inflight = received → dl.recvTotal += 块长（速度采样）→ 更新 dl.shownBytes（只取更大值）→ dlRender()。
   *  - res.body 不可用（旧环境/特殊响应）回退到 res.arrayBuffer()：同样把整卷字节交给 finishPart()（计入进度、缓冲区、
   *    完整性校验），与流式读取共用 finishPart 记账，不会出现“下载为空”。
   *  - 读完后校验：Content-Length 存在且与实收字节不符 → 抛“数据不完整”（例如连接被提前截断），交给 failDownload 显示失败；
   *    重试会从这一卷重新下载（已读完的前面分卷保留在 dl.buffers 里，不会重下）。
   * 副作用：发网络请求、写 dl 字段与进度 DOM（经 dlRender）。返回 Promise<void>，读完并记账后 resolve，异常时 reject。 */
  function downloadOnePart(f, fn, gen) {
    if (dlStale(gen)) return Promise.reject(dlAbortError());
    var ctrl = dl.abortCtrl;
    var fetchOpts = { cache: 'no-cache' };
    if (ctrl && ctrl.signal) fetchOpts.signal = ctrl.signal;
    return fetch(MODEL_BASE + fn + '?v=3', fetchOpts).then(function (res) {
      if (dlStale(gen)) throw dlAbortError();
      if (!res.ok) throw new Error(fn + ' 下载失败 HTTP ' + res.status);
      var clen = Number(res.headers.get('Content-Length')) || 0;
      /* 本卷读完后的校验+记账（流式与回退共用）。Content-Length 大于 0 时实收字节必须完全相等，否则视为截断失败。 */
      function complete(buf) {
        if (dlStale(gen)) throw dlAbortError();
        if (clen > 0 && buf.length !== clen) throw new Error(fn + ' 数据不完整（收到 ' + buf.length + ' 字节，响应声明 ' + clen + ' 字节）');
        finishPart(buf);
      }
      if (!res.body) {
        // 回退分支：一次读完整个响应；没有中间块进度，但整卷字节仍计入 shownBytes/completedBytes 并进入 buffers。
        return res.arrayBuffer().then(function (ab) {
          if (dlStale(gen)) throw dlAbortError();
          var whole = new Uint8Array(ab);
          dl.recvTotal += whole.length;
          dl.inflight = whole.length;
          dl.shownBytes = Math.max(dl.shownBytes, dl.completedBytes + dl.inflight);
          dlRender();
          complete(whole);
        });
      }
      var reader = res.body.getReader();
      var chunks = [], received = 0;
      /* 递归读取下一块：reader.read() 返回 {done, value}，value 是一小块 Uint8Array；done 为 true 表示本卷读完。
       * 每块先检查代次是否过期（取消后立即 reader.cancel 并 reject），再收进 chunks、累加 received、更新 dl 的
       * inflight/recvTotal/shownBytes 并刷新进度；返回的 Promise 在本卷读完后 resolve。 */
      function pump() {
        return reader.read().then(function (r) {
          if (dlStale(gen)) {
            try { reader.cancel(); } catch (e) {}
            throw dlAbortError();
          }
          if (r.done) return;
          var chunk = r.value;
          chunks.push(chunk);
          received += chunk.length;
          dl.recvTotal += chunk.length;
          dl.inflight = received;
          // shownBytes 取历史最大值：重试重新读同一卷时，界面百分比与“已下载 X MB”都不会往回跳。
          dl.shownBytes = Math.max(dl.shownBytes, dl.completedBytes + received);
          dlRender();
          return pump();
        });
      }
      return pump().then(function () {
        // 把零散 chunks 依次拷进一块连续的 Uint8Array（按 received 预分配），便于整块拼接或 transfer 给 Worker。
        var buf = new Uint8Array(received);
        var off = 0;
        chunks.forEach(function (c) { buf.set(c, off); off += c.length; });
        complete(buf);
      });
    });
  }
  /* 模型全部下载/校验/交给 Worker 后的收尾：这是唯一允许写 100% 的地方。
   * 确保百分比 100、文字切到“模型已下载，正在准备语音模型（约 10~30 秒）…”，阶段置 preparing，隐藏取消/重试按钮；
   * 之后 Worker 发 ready 才解锁「合成并试听」并隐藏进度区。gen 不是当前代次（已取消/被新一轮取代）时直接忽略。
   * 无返回值，副作用写 DOM 与 dl。 */
  function finishDownload(gen) {
    if (dlStale(gen)) return;
    dl.running = false;
    dl.phase = 'preparing';
    dl.retrying = false;
    dl.inflight = 0;
    dl.abortCtrl = null;
    dl.pct = 100;
    hideRetryBtn();
    hideCancelBtn();
    progTxt.className = 'msg';
    setProgW(100);
    progTxt.textContent = '模型已下载，正在准备语音模型（约 10~30 秒）…';
    // 无障碍 P1-16：模型下载完成（100%）立刻播报，之后等待 Worker ready 会由 #status 播报「语音准备好了」。
    announce('模型已下载，正在准备语音模型', true);
    announceProgress(100, true);
  }
  /* 下载链任一环节失败：技术原因只记 console.warn（含文件名/HTTP 状态/字节数，供维护排查），界面给普通中文；
   * 保留当前真实百分比与 dl 位置（不归零、不清 buffers），状态栏标红，进度说明下方出现「重试下载」按钮。
   * gen 是失败这条链的代次：如果用户已经取消或开始了新一轮下载（dlStale(gen)），这条迟到失败直接忽略，
   * 既不会把「已取消」改成「失败」，也不会覆盖新下载的进度。无返回值；副作用写控制台与 DOM。 */
  function failDownload(e, gen) {
    if (dlStale(gen)) return;
    var raw = (e && (e.message || e.toString())) || String(e);
    console.warn('语音模型下载失败（技术详情，仅用于排查）:', raw);
    modelLoadFailed = true;
    dl.running = false;
    dl.phase = 'failed';
    dl.retrying = false;
    dl.abortCtrl = null;
    hideCancelBtn();
    setStatus('模型没下载好，检查一下网络再试一次。', 'err');
    showPanel(progWrap);
    progTxt.className = 'msg err';
    progTxt.textContent = '模型没下载好，检查一下网络，点「重试下载」再试一次。';
    setProgW(dl.pct);
    // 无障碍 P1-16：失败阶段也播报一次（#status 已是 role=status，这一条是阶段播报区的补充，文案简短）。
    announce('下载失败，已下载 ' + dl.pct + '%', true);
    showRetryBtn('重试下载');
  }
  /* 取消下载（「取消下载」按钮的点击处理）：仅在 phase === 'downloading' 且下载链在跑时生效。
   * 依次做：标记 cancelled + 关闭 running 防止重入 → 状态置 'cancelled' → abort 当前 fetch → 隐藏取消按钮、
   * 显示「继续下载」与中文提示。故意保留 fileIndex/partIndex/buffers/completedBytes/shownBytes/pct：
   * 已读完的分卷仍在 buffers 里，重试/继续时不会重新请求；当前分卷收到的半截数据只留在局部变量，随后被丢弃重下。
   * 无返回值；副作用是 abort 网络请求、改 dl 字段与进度区/状态栏 DOM。 */
  function cancelDownload() {
    if (!dl || dl.phase !== 'downloading' || !dl.running) return;
    dl.cancelled = true;
    dl.running = false;
    dl.phase = 'cancelled';
    dl.retrying = false;
    dl.inflight = 0;
    var ctrl = dl.abortCtrl;
    dl.abortCtrl = null;
    if (ctrl) { try { ctrl.abort(); } catch (e) {} }
    hideCancelBtn();
    progTxt.className = 'msg';
    progTxt.textContent = '下载已取消，已下载的部分会保留；点「继续下载」接着下。';
    setProgW(dl.pct);
    setStatus('已取消下载。需要时点「继续下载」，不用从头开始。', '');
    announce('已取消下载，已下载 ' + dl.pct + '%', true);
    showRetryBtn('继续下载');
  }
  /* 「取消下载」点击：只调用 cancelDownload()，真正的状态判断都在里面（非下载中点击无效果）。 */
  if (cancelBtn) cancelBtn.addEventListener('click', cancelDownload);
  /* 「重试下载 / 继续下载」点击：失败（failed）或用户取消（cancelled）且没有下载链在跑时生效；
   * downloadModels() 会复用 dl 的位置与字节数，百分比不回退；失败与取消共用这一条重试路径。 */
  if (retryBtn) retryBtn.addEventListener('click', function () {
    if (!dl || (dl.phase !== 'failed' && dl.phase !== 'cancelled') || dl.running) return;
    downloadModels();
  });

  /* ================= 清理模型缓存 =================
   * 设计：只删除 Cache Storage 里 TTS 模型缓存（tts-web-models-*，当前 tts-web-models-v7）；页面静态缓存
   * tts-web-v40 和主站 maomao-v* 不动。模型请求带 cache:'no-cache'，就算没有 SW 缓存也会向服务器校验新鲜度，
   * 因此清掉 Cache Storage 后下一次下载会重新取回模型。清理成功还要终止当前 Worker（内存里的旧模型作废）、
   * 重置页面状态并把按钮换成「重新下载模型」；用户点它或刷新页面即可重新走完整下载流程。 */
  /* 清理成功后的页面状态重置：停止计时器/旧 Worker/旧下载链，清空模型相关内存状态（dl、baseLex、lastWav、播放器），
   * 恢复初始按钮状态，显示「重新下载模型」，并用中文提示“已清理，下次使用时需要重新下载模型”。
   * 无返回值；副作用较多（终止 Worker、revoke blob URL、改 DOM/按钮）。只在下载/准备/合成都未进行时被调用。 */
  function resetAfterCacheClear() {
    stopWaitTxt();
    // 1) 终止旧 Worker：先摘掉回调再 terminate，避免队列里尚未派发的事件在清理后改回 ready=true。
    var oldWorker = worker;
    worker = null;
    if (oldWorker) {
      oldWorker.onmessage = null;
      oldWorker.onerror = null;
      try { oldWorker.terminate(); } catch (e) {}
    }
    // 2) 防御性中止可能还在的下载链（入口已拦截下载/准备阶段；这里只处理 failed/cancelled 之外的极端情况）。
    if (dl) {
      var oldCtrl = dl.abortCtrl;
      dl.abortCtrl = null;
      if (oldCtrl) { try { oldCtrl.abort(); } catch (e) {} }
    }
    dl = null;
    ready = false;
    syncing = false;
    modelLoadFailed = false;
    workerGotModels = 0;
    baseLex = null;
    lastWav = null;
    // 3) 释放试听音频（暂停、移除 src、撤销 blob URL、隐藏试听区），避免清缓存后还留着旧结果可下载/播放。
    try { if (player) { player.pause(); player.removeAttribute('src'); player.load(); } } catch (e) {}
    if (curObjUrl) { try { URL.revokeObjectURL(curObjUrl); } catch (e) {} curObjUrl = null; }
    if (fileInfo) fileInfo.textContent = '';
    hidePanel(playerWrap);
    // 4) 重置进度区与按钮：进度归零并隐藏、重试/取消都收起、「合成」/「下载 WAV」回到禁用（新 Worker ready 后才启用）。
    hideProg();
    hideRetryBtn();
    hideCancelBtn();
    setProgW(0);
    progTxt.className = 'msg';
    progTxt.textContent = '';
    goBtn.disabled = true;
    dlBtn.disabled = true;
    if (reloadModelsBtn) { reloadModelsBtn.hidden = false; reloadModelsBtn.disabled = false; }
    if (clearCacheBtn) clearCacheBtn.disabled = false;
    setStatus('已清理，下次使用时需要重新下载模型。', 'ok');
    // 无障碍 P1-16：清理结果由 #status 播报；这里同步清掉阶段播报区的旧百分比，避免读屏残留旧进度。
    announce('模型缓存已清理', true);
    announce('模型缓存已清理，下次使用需要重新下载约 170MB 的模型；点「重新下载模型」可以马上开始。', true, hintEl);
  }
  /* 真正执行 Cache Storage 清理（已确认后调用）：只挑 TTS 模型缓存前缀，逐个 caches.delete，成功后重置页面状态。
   * 浏览器不支持 Cache Storage 或删除失败时给中文提示并恢复按钮，不误报“已清理”。 */
  function clearModelCache() {
    if (!window.caches || typeof window.caches.keys !== 'function') {
      if (clearCacheBtn) clearCacheBtn.disabled = false;
      setStatus('这个浏览器不支持清理模型缓存，可以在浏览器设置里清除本站数据。', 'err');
      return;
    }
    if (clearCacheBtn) clearCacheBtn.disabled = true;
    window.caches.keys().then(function (keys) {
      // 只删 TTS 模型缓存（当前 tts-web-models-v7，以及可能残留的旧 tts-web-models-*）；不碰页面壳 tts-web-v* 与 maomao-v*。
      var targets = keys.filter(function (k) {
        return k === TTS_MODELS_CACHE || k.indexOf('tts-web-models-') === 0;
      });
      return Promise.all(targets.map(function (k) { return window.caches.delete(k); }));
    }).then(function () {
      resetAfterCacheClear();
    }).catch(function (e) {
      console.warn('清理模型缓存失败（技术详情，仅用于排查）:', e && (e.message || e));
      if (clearCacheBtn) clearCacheBtn.disabled = false;
      setStatus('清理模型缓存没成功，刷新页面后再试一次。', 'err');
    });
  }
  /* 清理缓存确认对话框（无障碍 P2-9：原生 window.confirm 的按钮由系统绘制、页面不能命名，改成页内 <dialog>）：
   *   - #clearDialog 是原生 <dialog class="tts-dialog">，showModal() 自带背景遮罩、Esc 取消与焦点陷阱；
   *   - 「取消」按钮 value=cancel、「确定清理」按钮 value=ok，点后先记下 clearDialogResult，再由 <form method=dialog> 关闭对话框；
   *   - 关闭后（close 事件）按结果处理：ok → 原来的 clearModelCache()；cancel / Esc → 只把「已取消清理」写进 #status；
   *   - 关闭后焦点回到 #clearCacheBtn（读屏不会丢焦点）；
   *   - 没有 <dialog> 支持（很旧的浏览器）时退回原生 confirm，行为与原版相同。 */
  var clearDialog = $('clearDialog'), clearCancelBtn = $('clearCancelBtn'), clearOkBtn = $('clearOkBtn');
  var clearDialogResult = '';   // '' 未点按钮（Esc/点遮罩关闭）→ 按取消处理；'ok' → 确认清理；'cancel' → 取消
  function closeClearDialog(result) {
    clearDialogResult = result || 'cancel';
    try { clearDialog.close(); } catch (e) {}
  }
  if (clearDialog && typeof clearDialog.showModal === 'function') {
    if (clearOkBtn) clearOkBtn.addEventListener('click', function () { clearDialogResult = 'ok'; });
    if (clearCancelBtn) clearCancelBtn.addEventListener('click', function () { clearDialogResult = 'cancel'; });
    // close 事件在 dialog 真正关闭后触发：统一回焦 + 按结果清理或写「已取消」。
    clearDialog.addEventListener('close', function () {
      var result = clearDialogResult || 'cancel';
      clearDialogResult = '';
      // 回焦放到下一拍：用「确定清理」提交关闭时，浏览器可能在 close 事件之后才把焦点复位，同步 focus 会被冲掉；
      // 键盘回车确认时底层按钮可能已被卸载/状态变化，再补一次短延迟确保 focus 真正落到 #clearCacheBtn。
      setTimeout(function () { if (clearCacheBtn) { try { clearCacheBtn.focus(); } catch (e) {} } }, 0);
      setTimeout(function () {
        if (clearCacheBtn && document.activeElement !== clearCacheBtn) { try { clearCacheBtn.focus(); } catch (e) {} }
      }, 120);
      if (result === 'ok') clearModelCache();
      else setStatus('已取消清理，模型缓存没有改动。', '');
    });
  }
  /* 「清理模型缓存」点击：先拦截合成中/下载中/准备中（不让清理和在途请求或内存合成互相打架），
   * 再打开页内确认对话框（#clearDialog）；取消确认或失败都不改状态。 */
  if (clearCacheBtn) clearCacheBtn.addEventListener('click', function () {
    if (syncing) {
      setStatus('正在合成，等合成结束后再清理模型缓存。', 'err');
      return;
    }
    if (dl && (dl.phase === 'downloading' || dl.phase === 'preparing')) {
      setStatus(dl.phase === 'downloading' ? '模型正在下载，先点「取消下载」再清理缓存。' : '模型正在准备，稍等一会儿再清理缓存。', 'err');
      return;
    }
    if (clearDialog && typeof clearDialog.showModal === 'function') {
      clearDialogResult = '';
      try { clearDialog.showModal(); if (clearOkBtn) clearOkBtn.focus(); } catch (e) {}
      return;
    }
    // 旧浏览器没有 <dialog>：退回原来的原生 confirm（文案不变）。
    var ok = false;
    try {
      ok = window.confirm('确定清理模型缓存吗？清理后下次使用需要重新下载约 170MB 的模型。');
    } catch (e) { ok = false; }
    if (!ok) return;
    clearModelCache();
  });
  /* 「重新下载模型」点击（只在清理缓存后显示）：隐藏按钮并新建 Worker，Worker 随后会发 need-models，
   * 主线程从 dl=null 开始一轮全新下载。按钮在下载期间保持隐藏，失败后由「重试下载」接手，不会并发创建 Worker。 */
  if (reloadModelsBtn) reloadModelsBtn.addEventListener('click', function () {
    if (reloadModelsBtn.disabled) return;
    reloadModelsBtn.hidden = true;
    reloadModelsBtn.disabled = true;
    if (!worker) startWorker();
    else downloadModels();
  });

  /* 创建后台合成 Worker 并注册消息处理：
   *   - new Worker('tts-worker.js?v=24')：?v= 是防缓存的版本串，改 tts-worker.js 时同步递增它和 sw.js 的 VERSION；
   *   - worker.onmessage 接收 Worker 发来的阶段/进度/结果/错误消息，下面按 type 逐一处理并更新界面；
   *   - worker.onerror 捕获 Worker 加载失败或未捕获异常，恢复按钮并提示刷新。
   * 调用点只有两处：本文件末尾（页面加载后首次启动）和「重新下载模型」按钮（清理缓存后 Worker 已被终止）。
   * 函数开头用 if (worker) return 兜底，重复调用不会再开一个 Worker 线程，也就不会出现两套消息回调。 */
  function startWorker() {
    if (worker) return;
    worker = new Worker('tts-worker.js?v=24');
    /* Worker 消息入口：ev.data 是 Worker postMessage 过来的对象，空值用 {} 兜底；按 m.type 分发（字段协议见 tts-worker.js 文件头）。 */
    worker.onmessage = function (ev) {
      var m = ev.data || {};
      // 引擎已导入、缺模型：开始下载；之后 Worker 逐个收到 model-data 并回 progress，都齐了才回 ready。
      if (m.type === 'need-models') { downloadModels(); return; }
      // 阶段提示可能来自 Worker 或胶水（如 load wasm、engine ready）；显示前统一经过 plainStageMessage 翻成人话。
      // 只有尚未开始下载（idle）或已就绪（ready）时才把阶段提示写进 #progTxt；
      // 下载中（downloading）、模型已交给 Worker 等待准备（preparing）与失败/取消时，进度文案由 dlRender() 与各状态处理维护，
      // 否则 Worker 的“正在准备语音模型…”会把“已下载 160.0 / 约 170 MB”覆盖掉。
      if (m.type === 'stage') {
        // 已经报过模型下载失败时，忽略后台迟到的准备中提示，保留进度区的自然失败说明。
        if (modelLoadFailed) return;
        if (dl && dl.phase !== 'idle' && dl.phase !== 'ready') return;
        var stageTxt = plainStageMessage(m.msg);
        if (progTxt.textContent !== stageTxt) { progTxt.textContent = stageTxt; fadeUpdate(progTxt); }
        return;
      }
      // 模型文件逐个到达 Worker（got/total）：只记录计数，不改进度百分比与文案（不能让「已处理 n/7 项」覆盖下载字节文案）。
      // 下载进度只由 dl 的真实字节驱动；文件全部交给 Worker 后进度区显示固定的“模型已下载，正在准备语音模型…”文案，直到 Worker 回 ready 才隐藏。
      if (m.type === 'progress' && m.file && m.total) {
        workerGotModels = m.got;
        return;
      }
      /* 全部模型写入且引擎构建完成：解锁合成按钮、隐藏进度、把状态置为成功，并把顶部 hint 换成缓存/离线说明。 */
      if (m.type === 'ready') {
        ready = true;
        if (dl) { dl.phase = 'ready'; dl.running = false; dl.cancelled = false; dl.abortCtrl = null; }
        hideRetryBtn();
        hideCancelBtn();
        goBtn.disabled = false;
        hideProg();
        setStatus('语音准备好了，输入文字点「合成并试听」吧。', 'ok');
        // 无障碍 P1-16：模型就绪阶段也写入阶段播报区（#status 也会播「语音准备好了」，两条都是低频状态句）。
        announce('模型准备完成，可以合成', true);
        // 无障碍 P1-16：#hint 是 role=status，模型就绪时把新说明写入（announce 会把文字写进 #hint，读屏随之播报）。
        announce('语音模型已经准备好，下次打开不用重新下载。输入文字，点「合成并试听」，满意再下载。', true, hintEl);
        fadeUpdate(hintEl);
        return;
      }
      /* 音效参数变了触发引擎重建：Worker 用内存里的模型重建后会继续合成当前请求，
       * 这里把进度置满并启动“正在应用音效设置”的已等待计时，提示用户大约需要几十秒。 */
      if (m.type === 'rebuilding') {
        showProg(100, '正在应用音效设置，大约要等 10~60 秒…');
        announce('正在应用音效设置', true);
        startWaitTxt('正在应用音效设置', '完成后会自动开始合成');
        return;
      }
      /* 读音纠正重载完成：隐藏进度，显示保存条数（m.count 是 Worker 回显的值，取决于主线程发 lex-update 时有没有带 count）。 */
      if (m.type === 'lex-ok') {
        hideProg();
        setLexMessage('已保存 ' + m.count + ' 条读音纠正，后面的合成会按新读音来。', 'msg ok');
        announce('读音纠正已应用', true);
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
         * infoTxt 只写生成耗时、音频时长和下载提示，不显示采样率或文件格式；真实输出采样率以 m.sampleRate 为准：
         * 它写进 WAV 头，也参与上面的时长计算。
         * 同时隐藏进度并恢复「合成」「下载」两个按钮。 */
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
        if (!dur) { setStatus('这次没生成出声音，换一段文字再试试。', 'err'); announce('合成没生成出声音', true); }
        else {
          // 合成成功即给出完成提示：自动播放成功时不会进入下面的 catch，旧代码会停在“正在合成（已等待 N 秒）”造成误解。
          setStatus('合成好了，可以试听或下载 WAV。', 'ok');
          announce('合成完成，可以试听', true);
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
        // 模型已全部交给 Worker、但引擎准备阶段就出错（例如初始化失败）：下载已结束，重试下载没有意义；
        // 保留旧版“提示刷新”的行为，同时把下载阶段置为 failed，阻止迟到的 stage 文案覆盖错误提示（不显示重试按钮）。
        if (dl && dl.phase === 'preparing') { dl.phase = 'failed'; dl.running = false; modelLoadFailed = true; }
        hideProg();
        console.warn('语音处理失败（技术详情，仅用于排查）:', m.message);
        setStatus(plainWorkerError(m.message), 'err');
        announce('合成失败', true);
        return;
      }
    };
    /* Worker 脚本加载失败（404/语法错）或内部抛出未捕获异常时触发：尽量恢复界面可操作状态，并提示用户刷新。
     * 这里不会自动重建/重启 Worker。 */
    worker.onerror = function (e) {
      syncing = false;
      goBtn.disabled = false;
      stopWaitTxt();
      if (dl && dl.phase === 'preparing') { dl.phase = 'failed'; dl.running = false; modelLoadFailed = true; }
      hideProg();
      // 技术异常只记 console.warn，界面给自然中文与明确的下一步。
      console.warn('语音功能运行异常（技术详情，仅用于排查）:', e && (e.message || e));
      setStatus('语音功能刚才出了点问题，刷新页面再试一次。', 'err');
      announce('语音功能出了点问题', true);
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
    // 无障碍 P1-16：开始合成阶段播报一次；之后每秒的已等待秒数只更新 #status，不重复进阶段播报区。
    announce('开始合成', true);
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
   * 文件名由 'maomao_tts_' + 当前 UTC 时间生成：toISOString() 前 17 个字符是 "YYYY-MM-DDTHH:MM:"（到分钟为止，多带了分钟后的冒号），
   * 再用正则 /[-:T]/g 去掉连字符、冒号和 T，得到 12 位 YYYYMMDDHHMM 时间戳；例：maomao_tts_202612251430.wav（UTC，不是本地时区）。
   * 临时创建的 <a download> 只是一个不在页面上展示的链接触发器：点击触发下载后，3 秒由 setTimeout 移除并 revokeObjectURL 释放内存
   * （延迟释放是兼容某些浏览器异步启动下载，提前释放会失败）。
   * 副作用：创建/点击 DOM 元素、临时 blob URL 与定时器。 */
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
   *    baseLex 由 downloadModels() 在下载 lexicon.txt 时对单文件/多分卷统一保存（UTF-8 原文），读音纠正不会卡在“还在准备”。
   * 2) parsed = parseLexLines(文本框内容)；没有任何有效条目就报错返回（不保存空内容，避免误清空）。
   *    有无效行但至少 1 条有效时继续，稍后以警告形式提示第一条错误、其余无效行忽略。
   * 3) 把文本框原文写进 localStorage 'ttsLex'（try/catch 静默失败）；rebuildLex 把有效条目合并进原始词典得到 rebuilt.text。
   * 4) 禁用按钮（防连点），进度置 100% 并提示正在重载；向 Worker 发 {type:'lex-update', text: rebuilt.text, count: parsed.entries.length}，
   *    count 让 Worker 的 lex-ok 原样回显已保存条数（不再恒为 0）。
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
    // 无障碍 P1-16：#lexMsg 已是 role=status，这里把「正在应用」阶段写进它（下面的 setLexMessage 随后会覆盖成「已保存…正在应用」）。
    setLexMessage('正在应用读音纠正，大约要等 10~15 秒…', 'msg');
    // count 只用于 Worker 原样回显给界面“已保存 N 条读音纠正”；不传时 Worker 按缺省 0 处理，会出现“已保存 0 条”的误导。
    workerSend({ type: 'lex-update', text: rebuilt.text, count: parsed.entries.length });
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

  /* 启动时机：
   * /tts-web/ 是纯浏览器本地合成，对所有人公开，不要求登录，也不加载 Firebase 或等待任何门禁回调。
   * 脚本加载到这里就启动 Worker：Worker 先取同源 wasm 运行时，再向主线程要公开模型（约 170MB，首次较慢，之后走缓存）。
   * 代码全部在本机执行，合成文字只经 postMessage 交给同源 Worker，不上传任何服务器；也不需要任何站长令牌。 */
  startWorker();
})();
