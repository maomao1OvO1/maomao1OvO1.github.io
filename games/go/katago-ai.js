/* ============================================================================
 * 文件头｜games/go/katago-ai.js —— KataGo「AI 接口」占位桩（站长自研，不是第三方库）
 *
 * 【用途】给围棋页早期预留的异步接口：loadKataGo() 初始化、kataGoMove(board) 请求着法。
 *   当前没有任何真正的引擎或 WASM：loadKataGo 只把已加载标记置真；kataGoMove 只打印日志并返回 null。
 *   因此不要把 kataGoMove 的返回值当作合法坐标，这是尚未接入的占位实现。
 *   2026-12-26 修复后：本文件仍被页面引用，但页面内已不再调用这里的 loadKataGo / kataGoMove；
 *   真正的引擎加载与请求在 games/go/index.html 内联的 loadKataGoWorker() / askKataGo() 中完成（见下方“加载关系”）。
 *
 * 【加载关系】games/go/index.html 底部用 script 标签（src="katago-ai.js"）在页面内联主脚本之后加载（2026-12-27 核对：页面实际引用的是 katago-ai.js?v=2）。
 *   2026-12-26 修复：go/index.html 内联的真加载函数已改名为 loadKataGoWorker()（负责创建 KataGo Worker、注册消息回调、
 *   发送初始化并处理失败/超时兜底），页面内所有「最强AI」加载/请求都走 loadKataGoWorker / askKataGo。
 *   本文件的占位 loadKataGo 仍保留给旧接口引用，但页面不再调用它，因此不会覆盖真正的加载函数；请勿把它当作真引擎。
 *
 * 【依赖】DOM id="status"（占位函数写 innerHTML，页面当前不调用）；全局（本文件顶层）变量 kataGoLoaded；
 *   kataGoMove 的参数 board（19×19 数组，本实现完全不读取）。
 *
 * 【主要流程】① loadKataGo：已加载则直接返回；否则写“正在加载KataGo...”，置标记，
 *   再写“✅ KataGo接口加载完成”；② kataGoMove：未加载先 await loadKataGo()，然后 console.log 并 return null。
 *   【术语】WASM（WebAssembly）是能在浏览器里高效运行的二进制字节码格式；KataGo 是开源围棋 AI 引擎。
 *   本文件没有接入它们，真正在浏览器里跑引擎的是 games/go/index.html 的 loadKataGoWorker() 所创建的第三方 Web KaTrain 打包 Worker。
 *
 * 【修改注意】真的接入引擎时应加载 games/go/katago-test/** 的第三方产物（该目录不改），并处理其 Worker 协议与超时。
 *   改引用本文件的页面或资源版本参数时，按站点约定同步核对引用处 ?v= 与 sw.js 的 CACHE_NAME。
 * ============================================================================ */
// ===== KataGo AI接口 =====

// 已初始化标记：让 loadKataGo() 具备幂等性（重复调用不重复写加载提示）；初值 false，
// 只由本文件的 loadKataGo 读写，其它脚本读不到“是否加载”的真实引擎状态。
// 【2026-12-27 注】顶层 let 是全局词法绑定，其它同页经典脚本若直接写同名标识符其实也能访问它；
// 但它只表示这个占位桩自己被调用过，和 index.html 里真正决定引擎可用性的 kataWorker / kataGoReady 无关，不要拿它判断引擎是否就绪。
let kataGoLoaded = false;


// 初始化KataGo

/**
 * 异步初始化 KataGo 接口（占位实现：不创建 Worker、不加载 WASM 或模型文件；2026-12-26 后页面已不调用，真正加载见 index.html 的 loadKataGoWorker）。
 * @param 无；@returns {Promise<void>} 立即 resolve 的空 Promise（async 函数，内部没有 await）。
 * 副作用：首次调用时写 #status 的 innerHTML 两次；已加载（kataGoLoaded 为真）时直接返回、什么都不做。
 * 关键分支：kataGoLoaded 是防重复初始化的幂等标记；这里在写提示后立即置真，所以重复调用不会再显示“正在加载”。
 */
async function loadKataGo(){

    if(kataGoLoaded){

        return;

    }


    document.getElementById("status").innerHTML =
"正在加载KataGo...";


    // 等WASM接入后这里加载引擎


    kataGoLoaded=true;


    document.getElementById("status").innerHTML =
"✅ KataGo接口加载完成";

}   /* ← 这一行是 2026-09-15 补的：原来 loadKataGo() 少了闭合大括号，
       整个文件语法错（node --check 报 Unexpected end of input），
       浏览器加载即 SyntaxError、kataGoMove 永远未定义。 */

// AI请求落子

/**
 * 请求 KataGo AI 给棋盘选点（占位实现，实际不会计算）。
 * @param {Array<Array<number|null>>} board 当前 19×19 棋盘数据（本实现完全未读取该参数）。
 * @returns {Promise<null>} 永远 resolve 为 null（表示暂无着法，不是 {x,y} 对象）；调用方必须处理 null。
 * 副作用：若尚未加载，先 await loadKataGo()（会写 #status）；随后向控制台打印“AI分析棋盘”；没有网络请求。
 */
async function kataGoMove(board){

    if(!kataGoLoaded){

        await loadKataGo();

    }


    console.log("AI分析棋盘");


    // 等接入真正KataGo后返回坐标

    return null;

}
