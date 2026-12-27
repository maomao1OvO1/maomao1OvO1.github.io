/* 🎙️ 声库实验室 · 网页版 —— Web Worker：引擎 + 合成（模型由主线程下载后 transfer 过来）
 * 【用途】Web Worker（浏览器提供的后台线程脚本）在这里负责加载 sherpa-onnx wasm 引擎并在本机做 MeloTTS 离线合成；
 *   模型加载与推理很耗时，放进 Worker 就不会卡住页面按钮/进度条。文本只在内存里交给引擎，不会上传到任何服务器。
 *   术语：wasm（WebAssembly）是浏览器里运行的一种接近原生速度的二进制指令格式，sherpa-onnx 的 C/C++ 引擎被编译成 .wasm；
 *   sherpa-onnx 是开源的离线语音推理引擎，MeloTTS 是开源的本地语音合成模型（本页使用其中的中文模型与配套词表/规则文件）。
 * 【加载/调用方】tts-web/app.js 的 startWorker() 里 new Worker('tts-worker.js?v=24')；
 *   本 Worker 再用 importScripts 依次加载同目录的 sherpa-onnx-wasm-main-tts.js?v=21（wasm 胶水脚本）和
 *   sherpa-onnx-tts.js?v=21（JS 绑定）。这些第三方文件，以及 .wasm/.data，都由原提供方生成，不要手改或加注释。
 * 【依赖的全局对象/接口】Worker 作用域里的 self、importScripts、fetch、TextEncoder；
 *   Emscripten（把 C/C++ 编译成 wasm 的工具链）提供的 Module（FS_unlink、FS_createDataFile、wasmBinary、
 *   onRuntimeInitialized）以及绑定脚本注入的 createOfflineTts；这里不接触 DOM。
 * 【消息协议】全部是普通对象；第二个参数 transfer 是「所有权转移」列表，列出的 buffer 零拷贝交给对方，
 *   发送方之后再碰它就无效，接收方则可立即使用（大块音频/模型用它可以少复制一次、省内存）。
 *   主线程 → Worker：
 *     {type:'model-data', name, buffer}                   一个模型文件的内容（buffer 已由主线程 transfer 过来）
 *     {type:'synth', text, speed, params}                 发起合成；params:{noiseScale, noiseScaleW, silenceScale}
 *     {type:'lex-update', text, count?}                   用新的 lexicon.txt 全文热重载读音纠正
 *   Worker → 主线程：
 *     {type:'stage', msg}                                 当前做到哪一步了（文字显示在进度区）
 *     {type:'need-models', files:[...]}                   引擎脚本已导入，请主线程开始下载并逐个发 model-data
 *     {type:'preload-done'}                               预留的「模型都收到」通知（当前只有 tryFinishPreload 会发）
 *     {type:'progress', got, total, file}                 已收到 got/total 个模型文件；file 是刚写入的那个
 *     {type:'ready'}                                      模型全部写入虚拟文件系统且引擎构建完成，可开始合成
 *     {type:'rebuilding'}                                 音效参数变了，正在用内存里的模型重建引擎（无需重新下载）
 *     {type:'synth-ok', samples, sampleRate, ms}          成功；samples 是 Float32 采样数组的 ArrayBuffer，已 transfer 回主线程
 *     {type:'synth-err', message}                         初始化、加载或合成失败时的中文原因
 *     {type:'lex-ok', count}                              词典文本已替换并重建引擎；count 取自主线程消息里的 count（缺省为 0）
 * 【主要流程】
 *   ① 脚本求值时立刻报 stage('worker started')，同时启动 fetchEngineBytes() 预取 wasm 字节与 .data；
 *   ② 预取完成 → importScripts 载入胶水与绑定 → 等 Module.onRuntimeInitialized 回调 → 向主线程发 need-models；
 *   ③ 主线程逐个发来 model-data → 先暂存在 modelData；等 wasmReady 且 7 个模型齐全，再由 maybeInit 写入虚拟 FS、
 *      build 出默认引擎并发 ready；
 *   ④ 收到 synth → 三项音效参数若与上次不同就先 free 旧引擎并重建 → generate() 得 Float32 音频 →
 *      把 samples.buffer transfer 回主线程；
 *   ⑤ 收到 lex-update → 用新文本重写虚拟 FS 里的 /lexicon.txt，再按上次音效参数重建引擎，让读音纠正生效。
 * 【修改注意点】
 *   - 改了本文件要同步递增 app.js 里 new Worker('tts-worker.js?v=24') 的 ?v=，并递增 tts-web/sw.js 的 VERSION；
 *     若动到 importScripts 的第三方版本（当前都 ?v=21），也要同步 ?v= 与 sw.js 的 CORE / VERSION。
 *   - 这里的 MODEL_FILES 名字必须与 app.js 里负责下载的 MODEL_FILES 对齐；写入的是 Emscripten 的虚拟文件系统
 *     （内存里的模拟目录，不是用户硬盘），所以每次打开页面都要由主线程喂一次模型字节。
 *   - 不要破坏「wasm 先就绪、模型先暂存」的竞态保护，也不要改变 transfer 的归属：转移后的 buffer 原线程已不可再用。
 *   - Worker 是单线程：合成调用同步阻塞，一次只处理一条 synth，没有排队/取消机制；主线程用 syncing 标志与禁用按钮防连点。
 * 通信（postMessage）：
 *   主线程 → worker：{type:'model-data', name, buffer(transfer)}
 *   主线程 → worker：{type:'synth', text, speed, params:{noiseScale,noiseScaleW,silenceScale}}
 *   worker → 主线程：{type:'need-models', files:[...]} / {type:'preload-done'} / {type:'ready'}
 *   worker → 主线程：{type:'rebuilding'} / {type:'synth-ok', samples(transfer), sampleRate, ms}
 *   worker → 主线程：{type:'synth-err', message}
 */
'use strict';

/* 本 Worker 需要的 7 个模型文件（顺序即约定/进度统计顺序）：
 * model.onnx 是 MeloTTS 声学模型本体（主线程下载时拆成两卷、在内存合并后再发来），
 * lexicon.txt 是词到音素的对照表（读音纠正会改写它），tokens.txt 是音素/符号词表，
 * 四个 .fst 是日期、数字、电话、多音字的文本规整规则。这里只需要文件名。
 * 【2026-12-27 注】FST（Finite-State Transducer，有限状态转换器）可以理解成“按规则改写文字的小型状态机”：
 * 例如把“2026年”改写成能读出来的“二零二六年”、把一串数字按电话号码的读法展开；四个 .fst 在 ttsParams() 里通过 ruleFsts 一起交给引擎。 */
var MODEL_FILES = [
  { name: 'model.onnx' }, { name: 'lexicon.txt' }, { name: 'tokens.txt' },
  { name: 'date.fst' }, { name: 'number.fst' }, { name: 'phone.fst' }, { name: 'new_heteronym.fst' }
];
var got = {};       // name -> true
/* tts：当前的 sherpa-onnx 离线合成引擎实例（createOfflineTts 的返回值），未构建前为 null；
 * lastParams：最近一次 build() 用的三项音效参数，用来判断下次合成要不要重建引擎。 */
var tts = null;
var lastParams = null;
/* 向主线程发消息的快捷封装。m 是消息对象；t 是可选的所有权转移列表，不传时用空数组表示不转移任何东西。 */
var post = function (m, t) { self.postMessage(m, t || []); };
// Worker 脚本一开始求值就报个平安，主线程收到后把这条 msg 显示到进度说明里。
// 2026-12-26：发给页面的阶段提示改为日常中文；内部模块名、文件名、wasm/glue 细节不再直接显示给访客。
post({ type: 'stage', msg: '正在准备语音模型…' });

/* 检查是否还有模型没收到：遍历 MODEL_FILES，只要有一个名字在 got 里没被标记就到齐之前返回 true。
 * @returns {boolean} true 表示还缺模型文件。 */
function needMoreModels() {
  for (var i = 0; i < MODEL_FILES.length; i++) {
    if (!got[MODEL_FILES[i].name]) return true;
  }
  return false;
}
/* 预加载完成检查：如果模型都到齐，就向主线程发 preload-done。
 * 注意：脚本内目前没有任何地方调用它（实际就绪信号由 maybeInit 里的 ready 发送），属于预留函数。 */
function tryFinishPreload() {
  if (needMoreModels()) return;
  post({ type: 'preload-done' });
}

/* 引擎文件全部预取为字节（绕开 wasm fetch / data XHR 依赖挂起），就绪前不依赖任何网络 */
/* ENGINE_URL 是引擎文件的所在目录：胶水、wasm 与 .data 都从这里取。
 * 2026-12-26：改为与 Worker 同源的 ./tts-web/（由 Worker 自身 URL 推导）。线上即 https://maomaowang.top/tts-web/，
 * 本地预览即 http://127.0.0.1:PORT/tts-web/：都直接用同仓库部署的引擎文件，不再请求旧 github.io 域再经 301 跳转，
 * 也避免跨域 CORS/重定向失败；公开 TTS 仍不需要任何账号或令牌。 */
var ENGINE_URL = new URL('./', self.location.href).href;
var engineReady2 = null;
/* 把引擎运行时需要的两个大文件预取成 ArrayBuffer，避免交给第三方胶水自己去猜地址/发起 XHR。
 * 逐个串行 fetch（前一个完成再下一个），好让进度提示有序、也不与后面的胶水加载抢带宽。
 * @returns {Promise<Object>} 成功时 resolve 一个对象：{ 文件名: ArrayBuffer }；
 *   任一文件返回非 2xx 或网络失败则 reject（Error.message 形如「文件名 HTTP 状态码」）。 */
function fetchEngineBytes() {
  var names = ['sherpa-onnx-wasm-main-tts.wasm', 'sherpa-onnx-wasm-main-tts.data'];
  var out = {};
  var seq = Promise.resolve();
  /* 串行链：每个文件名挂到上一步的 .then 上，前一步 reject 时后续自动跳过。 */
  names.forEach(function (n) {
    seq = seq.then(function () {
      return fetch(ENGINE_URL + n, { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error(n + ' HTTP ' + r.status);
        return r.arrayBuffer();
      }).then(function (buf) {
        // 每取完一个就播报阶段与大小（1048576 = 1 MiB），并放进结果表供下面取用。
        post({ type: 'stage', msg: '正在准备语音模型…' });
        out[n] = buf;
      });
    });
  });
  return seq.then(function () { return out; });
}

/* 交给 Emscripten 胶水的 Module 配置对象（必须在 importScripts 胶水之前就位，胶水会读取并补充它）：
 * print/printErr 把引擎的标准输出/错误转发到控制台；setStatus 把 C/C++ 端的非空状态文字发到页面；
 * locateFile 告诉胶水从上面的固定地址取 .wasm/.data 等同目录文件。
 * 每个方法都只是日志/状态转发：print/printErr 无返回值；setStatus 在 t 为空时不发消息。 */
var Module = {
  print: function (t) { console.log('[wasm]', t); },
  printErr: function (t) { console.error('[wasm]', t); },
  setStatus: function (t) { if (t) post({ type: 'stage', msg: t }); },
  locateFile: function (path) { return ENGINE_URL + path; }
};
/* 启动时先把 wasm 字节预取好，成功后塞进 Module.wasmBinary，胶水就能直接使用、不再自行 fetch wasm；
 * 预取失败只上报阶段错误（catch 后这条链仍算完成，后续 importScripts 还会尝试启动，由胶水/回调再处理缺字节的情况）。 */
engineReady2 = fetchEngineBytes().then(function (files) {
  Module.wasmBinary = files['sherpa-onnx-wasm-main-tts.wasm'];
}).catch(function (e) {
  console.warn('语音运行文件下载失败（技术详情）:', e && (e.message || e));
  post({ type: 'stage', msg: '语音运行文件没准备好，刷新页面再试一次。' });
});

/* ★ 根治「模型先到、wasm 后到」竞态：模型先暂存内存，等 wasm 就绪（HEAP8 已定义）再写 FS */
/* wasmReady：模块运行时回调是否已触发（此时 Emscripten 虚拟文件系统 FS 可用）；
 * modelData：name → 主线程送来的模型字节；built：是否已完成第一次模型写入+引擎构建（防止重复初始化）。 */
var wasmReady = false;
var modelData = {};   // name -> Uint8Array
var built = false;

/* 模型是否全部到齐：modelData 里 7 个文件名都有值才返回 true。
 * @returns {boolean} true 表示 7 个模型都已暂存到内存，可以写入虚拟文件系统了。 */
function allModelsArrived() {
  for (var i = 0; i < MODEL_FILES.length; i++) {
    if (!modelData[MODEL_FILES[i].name]) return false;
  }
  return true;
}
/* 首次初始化（幂等）：只有 wasm 已就绪、模型齐全、且还没构建过时才继续；否则直接返回。
 * 做三件事：把 7 个模型逐个写进 Emscripten 虚拟文件系统的根目录（先 unlink 删旧文件，避免重名报错），
 * 用默认参数 build 出引擎，标记 built 后通知主线程 ready。写入/构建抛出的异常由调用处捕获并转成 synth-err。 */
function maybeInit() {
  if (!wasmReady || !allModelsArrived() || built) return;
  for (var i = 0; i < MODEL_FILES.length; i++) {
    var f = MODEL_FILES[i];
    // FS_unlink 用来删除同名旧文件；首次不存在会抛错，属正常情况，吞掉即可。
    try { Module.FS_unlink('/' + f.name); } catch (e) {}
    // FS_createDataFile(父目录, 文件名, 内容, 可读, 可写)：在内存虚拟磁盘根目录建文件，模型只读不写。
    Module.FS_createDataFile('/', f.name, modelData[f.name], true, false);
  }
  build(ttsParamsDefault());
  built = true;
  post({ type: 'ready' });
}

/* Emscripten 运行时初始化完成后的回调：此时 wasm 已实例化、虚拟 FS 可用。
 * 先广播阶段、置 wasmReady，再调 maybeInit 处理「模型早到/wasm 晚到」两种情况；若初始化抛错则报 synth-err。 */
Module.onRuntimeInitialized = function () {
  // 运行环境初始化完成只是内部阶段；访客只会看到统一的「正在准备语音模型…」。
  post({ type: 'stage', msg: '正在准备语音模型…' });
  wasmReady = true;
  try {
    maybeInit();
  } catch (e) {
    console.warn('语音模型初始化失败（技术详情）:', e && (e.message || e.toString()) || e);
    post({ type: 'synth-err', message: '语音模型没准备好，刷新页面再试一次。' });
  }
};

/* 默认音效参数：情绪 noiseScale=0.8、韵律 noiseScaleW=0.95、句间停顿 silenceScale=0.2（与页面默认滑块一致）。
 * @returns {{noiseScale:number, noiseScaleW:number, silenceScale:number}} 每次返回新对象，避免调用方互相改到。 */
function ttsParamsDefault() {
  return { noiseScale: 0.8, noiseScaleW: 0.95, silenceScale: 0.2 };
}
/* 把页面传来的三项音效参数组装成 sherpa-onnx OfflineTts 需要的配置对象：
 * - offlineTtsVitsModelConfig：MeloTTS 是 VITS 结构，指定虚拟 FS 中的模型/词典/词表路径；
 *   noiseScale 控制情绪起伏，noiseScaleW 控制韵律变化，lengthScale=1.0 固定基础时长（语速由 generate 的 speed 传）；
 * - numThreads: 1 固定单线程，少占手机内存、不依赖 wasm 多线程环境；debug:false 关详细日志；provider:'cpu' 走 CPU/wasm；
 * - ruleFsts：四个 FST 规则文件，把日期/数字/电话/多音字规整成可读形式；ruleFars 为空表示不用；
 * - maxNumSentences: 1 每次最多一句，控制单次内存峰值与等待时间；silenceScale 缩放句间停顿。
 * @param {{noiseScale:number, noiseScaleW:number, silenceScale:number}} p 已校验过的三项参数。
 * @returns {Object} 供 createOfflineTts 使用的配置（不修改入参）。 */
function ttsParams(p) {
  return {
    offlineTtsModelConfig: {
      offlineTtsVitsModelConfig: {
        model: './model.onnx',
        lexicon: './lexicon.txt',
        tokens: './tokens.txt',
        dataDir: '',
        noiseScale: p.noiseScale,
        noiseScaleW: p.noiseScaleW,
        lengthScale: 1.0
      },
      numThreads: 1,
      debug: false,
      provider: 'cpu'
    },
    ruleFsts: './date.fst,./number.fst,./phone.fst,./new_heteronym.fst',
    ruleFars: '',
    maxNumSentences: 1,
    silenceScale: p.silenceScale
  };
}
/* 构建（或重建）引擎：先释放上一个实例占用的 wasm 堆内存，再用参数 p 新建 OfflineTts，并记下 lastParams。
 * 模型文件已在虚拟 FS 中，所以重建只需毫秒级到十几秒、不用重新下载；旧实例不存在时跳过释放。
 * @param {Object} p 三项音效参数。
 * @throws {Error} createOfflineTts 构建失败时向上抛出（调用方负责转成 synth-err）。 */
function build(p) {
  if (tts) { try { tts.free(); } catch (e) {} }
  tts = createOfflineTts(Module, ttsParams(p));
  lastParams = p;
}
/* 比较两份音效参数是否完全一致（只比较影响引擎的 noiseScale / noiseScaleW / silenceScale 三项）。
 * 一致就不必重建引擎；任何一方为空都返回 falsy（要求重建）。
 * @returns {boolean} 三项全等时 true。 */
function sameParams(a, b) {
  return a && b && a.noiseScale === b.noiseScale && a.noiseScaleW === b.noiseScaleW && a.silenceScale === b.silenceScale;
}

/* Worker 的主消息入口：所有主线程消息都在这里按 type 分发（Worker 单线程，消息串行处理）。
 * 处理 model-data（暂存一个模型文件）、lex-update（替换词典并重建）、synth（按需重建并合成）。
 * 其它未知类型直接忽略；各分支自己用 try/catch 把失败转成 synth-err，避免 Worker 静默挂掉。 */
self.onmessage = function (ev) {
  var msg = ev.data || {};
  if (msg.type === 'model-data') {
    var name = msg.name;
    // 没有文件名或已经收过同名文件就忽略，防止重复写入覆盖或进度重复计数。
    if (!name || modelData[name]) return;
    try {
      // buffer 的所有权已由主线程转移过来，这里直接用视图包装即可（不复制字节）；只写 modelData，尚未触碰 FS。
      modelData[name] = new Uint8Array(msg.buffer);
      // 每收到一个就数一遍已有的文件名，回传 got/total/file 供主线程显示模型接收进度。
      var n = 0;
      MODEL_FILES.forEach(function (x) { if (modelData[x.name]) n++; });
      post({ type: 'progress', got: n, total: MODEL_FILES.length, file: name });
      maybeInit();
    } catch (e) {
      // 异常对象直接 JSON.stringify 常常得到 {}（属性不可枚举），所以补上自身属性名一起序列化，便于排查。
      var det = '';
      try { det = JSON.stringify(e, Object.getOwnPropertyNames(e)); } catch (x) { det = String(e); }
      console.warn('语音数据接收失败（技术详情）:', det);
      post({ type: 'synth-err', message: '语音模型没准备好，刷新页面再试一次。' });
    }
    return;
  }
  if (msg.type === 'lex-update') {
    // 读音纠正：重写 lexicon.txt → 重建引擎
    /* 主线程传来的 text 是重建后的完整词典文本（UTF-8）。先 unlink 删旧 /lexicon.txt 再写新文件；
     * 然后用 lastParams（没有就用默认值）重建引擎，让新词典生效；失败回 synth-err。
     * count 是本函数直接原样回显主线程消息里的 msg.count，本分支并不自己数词条。 */
    try {
      var enc = new TextEncoder().encode(msg.text);
      try { Module.FS_unlink('/lexicon.txt'); } catch (e) {}
      Module.FS_createDataFile('/', 'lexicon.txt', enc, true, false);
      build(lastParams || ttsParamsDefault());
      post({ type: 'lex-ok', count: (msg.count || 0) });
    } catch (e) {
      console.warn('应用读音纠正失败（技术详情）:', e && (e.message || e.toString()) || e);
      post({ type: 'synth-err', message: '读音纠正这次没保存成功，稍后再试一次。' });
    }
    return;
  }
  if (msg.type !== 'synth') return;
  // 引擎实例还没建好就拒绝，避免访问 null。
  if (!tts) { post({ type: 'synth-err', message: '语音模型还在准备，稍等一会儿再试。' }); return; }
  /* 三项音效参数（情绪/韵律/停顿）在构造引擎时就固定了，只能在引擎配置里生效：
   * 与上次不同则先通知主线程 rebuilding（界面显示「正在应用音效设置」），立即重建引擎；构建失败就报错返回，不尝试旧引擎。 */
  var p = msg.params || {};
  if (!sameParams(p, lastParams)) {
    post({ type: 'rebuilding' });
    try {
      build(p);
    } catch (e) {
      console.warn('应用音效设置失败（技术详情）:', e && (e.message || e.toString()) || e);
      post({ type: 'synth-err', message: '音效设置这次没应用成功，刷新页面再试一次。' });
      return;
    }
  }
  /* 【2026-12-27 注】t0 放在参数重建之后：ms 只统计 tts.generate() 这次同步合成本身的耗时，
   * 不含前面的重建引擎，也不含主线程后续的变调、音量与 WAV 编码。 */
  var t0 = Date.now();
  try {
    /* 真正合成：sid:0 是音色编号（当前模型只有默认音色），speed 为页面语速倍率；
     * generate 同步返回 { samples: Float32Array, sampleRate }，这里的调用会阻塞 Worker 直到完成。
     * 成功后把 samples.buffer 通过 transfer 零拷贝交给主线程，并带上耗时 ms 供界面显示。 */
    var audio = tts.generate({ text: msg.text, sid: 0, speed: msg.speed });
    var ms = Date.now() - t0;
    post({ type: 'synth-ok', samples: audio.samples.buffer, sampleRate: audio.sampleRate, ms: ms }, [audio.samples.buffer]);
  } catch (e) {
    console.warn('文字合成失败（技术详情）:', e && (e.message || e.toString()) || e);
    post({ type: 'synth-err', message: '这段文字没合成成功，再试一次看看。' });
  }
};

// 启动 glue：等引擎字节预取完成再 importScripts（wasmBinary 已内置 → 跳过 wasm fetch 依赖）
/* 第三方胶水/绑定脚本是普通脚本（非 ES 模块），importScripts 会同步求值并读取上面准备好的 Module。
 * 两步分别 try/catch：谁抛错就报出带步骤名的阶段提示并 return，不再往下发 need-models（避免在坏引擎上空转）。
 * 全部导入成功后，立刻向主线程要模型清单；随后两个 setTimeout 只做「等待太久」的安抚提示（10 秒编译中、40 秒仍没好），
 * 不取消任何操作，wasm 就绪后由 onRuntimeInitialized 正常推进。 */
engineReady2.then(function () {
  post({ type: 'stage', msg: '正在准备语音模型…' });
  try {
    importScripts('sherpa-onnx-wasm-main-tts.js?v=21');
  } catch (e) {
    console.warn('语音运行环境加载失败（技术详情）:', e && (e.message || e.toString()) || e);
    post({ type: 'stage', msg: '语音运行环境没启动成功，刷新页面再试一次。' });
    return;
  }
  try {
    importScripts('sherpa-onnx-tts.js?v=21');
  } catch (e) {
    console.warn('语音绑定加载失败（技术详情）:', e && (e.message || e.toString()) || e);
    post({ type: 'stage', msg: '语音运行环境没启动成功，刷新页面再试一次。' });
    return;
  }
  post({ type: 'stage', msg: '正在准备语音模型…' });
  setTimeout(function () {
    if (!wasmReady) post({ type: 'stage', msg: '正在准备语音模型，大约还要 10~40 秒…' });
  }, 10000);
  setTimeout(function () {
    if (!wasmReady) post({ type: 'stage', msg: '语音模型准备得有点久，可以刷新页面再试一次。' });
  }, 40000);
  post({ type: 'need-models', files: MODEL_FILES.map(function (f) { return f.name; }) });
}).catch(function (e) {
  console.warn('语音运行文件预取失败（技术详情）:', e && (e.message || e.toString()) || e);
  post({ type: 'stage', msg: '语音运行文件没准备好，刷新页面再试一次。' });
});
