/* ============================================================================
 * 文件头｜games/go/katago-test.js —— KataGo Worker 联通性测试胶水（站长自研；非第三方打包产物）
 *
 * 【用途】手动加载本脚本时：创建一个模块 Worker → 发送初始化 → 3 秒后让第三方引擎分析空棋盘 →
 *   用 alert 弹出推荐落点与访问次数。它是原型/冒烟测试，不参与正式对局；仓库内目前没有 HTML 引用它。
 *
 * 【依赖与来源】
 *   · 第三方 Worker：./katago-test/assets/worker-DzsLrmAN.js（Worker URL 相对“加载本脚本的页面”解析；脚本在 games/go/，同目录页面加载时落在 games/go/katago-test/assets/），
 *     以及模型 ./katago-test/models/katago-small.bin.gz。整个 games/go/katago-test/** 是第三方 Web KaTrain 打包产物，
 *     不在本次注释范围、不要手改；其具体许可与版本以该目录自带的说明为准。
 *   · 浏览器 API：Worker（type:"module"）、MessageEvent、ErrorEvent、alert、setTimeout。
 *   · 消息协议（第三方定义）：发 katago:init / katago:analyze；收 katago:init_result / katago:analyze_result。
 *
 * 【主要流程】① 建 Worker 并注册 onmessage/onerror 两个回调；② postMessage 初始化模型；③ 固定等待 3000ms 后
 *   构造 19×19 全空棋盘发分析请求（visits=50、maxTimeMs=3000）；④ 结果或错误都用 alert 显示，脚本结束。
 *
 * 【修改注意】固定 3000ms 延时并不等待 init_result 回执，模型大或设备慢时可能尚未就绪；没有超时、重试、terminate，
 *   只适合测试。棋盘用 null 表示空点，currentPlayer:"black" 写死；改模型/规则参数须与第三方 Worker 协议一致。
 * ============================================================================ */
/* 区块：创建 Worker —— 加载第三方 Web KaTrain 打包的 ES module Worker（不改第三方目录） */
const worker = new Worker(
  "./katago-test/assets/worker-DzsLrmAN.js",
  { type: "module" }
);

/**
 * Worker 消息回调：e.data 是第三方 Worker 发回的消息对象。
 * @param {MessageEvent} e 消息事件；@returns 无。
 * 分支：type === "katago:analyze_result" 时取 analysis.moves[0]（第一候选，含坐标等字段；?. 可选链在 analysis/moves 缺失时
 *   给 undefined，不抛错），弹窗显示它的 JSON 与 rootVisits（根节点访问次数，越大搜索越充分）；
 *   其它类型（例如 init_result）把 e.data 原样 JSON 弹窗。副作用：alert 阻塞式弹窗。
 */
worker.onmessage = e => {
  if (e.data.type === "katago:analyze_result") {
    const best = e.data.analysis?.moves?.[0];
    alert(
      "AI推荐落子:\n" +
      JSON.stringify(best) +
      "\n访问次数:" +
      e.data.analysis.rootVisits
    );
  } else {
    alert(JSON.stringify(e.data));
  }
};

/**
 * Worker 加载或运行失败回调。
 * @param {ErrorEvent} e 错误事件，含 message（错误说明）、filename（出错文件）、lineno（行号）；@returns 无。
 * 副作用：用 alert 把三项拼出来便于定位 Worker/模型加载问题；不调用 preventDefault，浏览器控制台仍会显示错误。
 */
worker.onerror = e => {
  alert(
    "Worker错误\n" +
    "message: " + e.message + "\n" +
    "filename: " + e.filename + "\n" +
    "lineno: " + e.lineno
  );
};

/* 区块：初始化请求 —— 发送 katago:init 并指定模型 URL。
 * modelUrl 是站点绝对路径 /games/go/katago-test/models/katago-small.bin.gz（Worker 的 "./..." 是相对加载页面的 URL；这里的模型是站点根路径）。
 * 初始化是异步的，本测试不监听 init_result 确认，而是靠后面的固定延时等它。 */
worker.postMessage({
  type: "katago:init",
  modelUrl: "/games/go/katago-test/models/katago-small.bin.gz"
});

/* 区块：延时分析 —— 回调固定等 3000ms 后执行，给 Worker 启动、加载模型留时间（没有等待 init_result 回执）。 */
setTimeout(() => {
// 空棋盘：Array.from({length:19}) 造 19 行，每行 19 个 null；第三方协议用 null 表示空点（不是 0）。
  const board = Array.from({length:19},()=>Array(19).fill(null));

/* 分析请求字段含义：id=1 是本次请求编号（第三方回包应原样带回，可用于匹配）；
 * board 为上面的空棋盘；currentPlayer:"black" 黑先；komi:7.5 白方贴目 7.5 目；moveHistory:[] 空盘无历史；
 * rules：koRule "simple" 简易打劫、scoringRule "area" 数子法、taxRule "none" 无税、multiStoneSuicideLegal:false 禁止多子自杀；
 * modelUrl 与初始化时相同；visits:50 搜索访问次数上限；maxTimeMs:3000 思考时间上限（毫秒），先到者为准（由 Worker 实现）。
 * 50 次访问 / 3 秒是冒烟测试用的小预算，只为尽快确认 Worker 能返回结果，不代表正式棋力；正式对局用的是 go/index.html 的 1000 次 / 5 秒。
 * 回包由 worker.onmessage 用 alert 显示。 */
  worker.postMessage({
    type:"katago:analyze",
    id:1,
    board:board,
    currentPlayer:"black",
    moveHistory:[],
    komi:7.5,
    rules:{
      koRule:"simple",
      scoringRule:"area",
      taxRule:"none",
      multiStoneSuicideLegal:false
    },
    modelUrl:"/games/go/katago-test/models/katago-small.bin.gz",
    visits:50,
    maxTimeMs:3000
  });
},3000);
