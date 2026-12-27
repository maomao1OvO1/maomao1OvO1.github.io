/* ============================================================================
   文件：games/arcade-rules.js —— 小游戏纯规则（浏览器 / Node 共用）
   2026-12-23：先从 2048 与贪吃蛇抽出「不碰 DOM」的纯函数，便于 node:test 回归。
   在页面里挂到 window.ArcadeRules；在 Node 里 module.exports。
   【用途】只做 2048 的行合并/胜负判断与贪吃蛇的方向缓冲/走一步/生成食物，
   不读写 DOM（网页结构），不弹提示、不发网络请求、不碰计时器或浏览器存储。
   【依赖与调用方】纯 JavaScript，无外部库；浏览器端由游戏页面加载后经
   window.ArcadeRules 调用，Node 端由 games/test/arcade-rules.test.cjs 加载。
   【主要流程】① 合并一行并累计得分 → ② 判断棋盘是否还能移动 → ③ 校验并缓冲方向 →
   ④ 推进一步并判断撞墙/撞自己/吃到食物 → ⑤ 在空格中随机选食物位置。
   【修改注意】这些函数只返回结果、不改传入的数组/对象（无副作用），改规则时
   必须保持这一点，分数与计分/防作弊边界分别还要与 games/report.js 和
   firestore.rules 核对；改完同步相关页面的 ?v= 与 sw.js 的 CACHE_NAME。
   贪吃蛇方向缓冲上限和 2048 棋盘尺寸都直接影响玩法与测试，不要顺手放宽。
   ========================================================================== */
// 【2026-12-27 注】教程补充：
//  · 术语：UMD = Universal Module Definition（通用模块定义），一种让同一份 JS 既能被浏览器 script 标签直接加载、
//    又能被 Node 的 require 读取的写法；IIFE = Immediately Invoked Function Expression（立即调用的函数表达式），
//    即「(function(){...})()」这种定义完马上执行一次、把内部变量藏在函数作用域里不外泄的写法。
//  · 当前调用方：浏览器端是 games/2048.html 与 games/snake.html（两页都以 arcade-rules.js?v=1 加载，取全局 ArcadeRules）。
//    2048.html 只用 mergeRow（单行合并）与 canMove2048（还能不能走）；snake.html 只用 enqueueDirection（方向缓冲）、
//    stepSnake（走一步）与 spawnFood（生成食物），另外两个导出它不调用。Node 端由 games/test/arcade-rules.test.cjs 用 require 加载。
//  · 版本号约定：本文件内部没有 ver 之类的版本常量；版本只体现在引用页的查询串 arcade-rules.js?v=1 与 sw.js 的
//    CACHE_NAME 里（查询串只是浏览器缓存键的一部分，不改变文件内容）。改到会改变行为的代码时，要按仓库约定同步递增
//    引用页的 ?v= 与 sw.js 的 CACHE_NAME；本轮只补注释、语义等价，因此不动它们。
// UMD 风格的最小包装（立即执行函数表达式 IIFE）：定义完工厂后立刻执行。
// 浏览器没有 module，走 else 分支把返回值挂到全局；Node 有 module.exports，走 CommonJS。
// root 只用于浏览器挂载，工厂本身不依赖 root，因此同一份纯规则可用于两边测试。
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ArcadeRules = factory();
// self 在浏览器与 Web Worker 中指向全局对象；普通脚本里没有 self 时退回 this。
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---- 2048：一行向左合并（每块每步只合并一次），返回新行与本次得分 ----
  /**
   * 把 2048 的一行向左侧合并成新的一行（棋盘其他方向迁移由页面负责转向）。
   * @param {number[]} row 原始一行格子，0 表示空格，非 0 为方块数值。
   * @returns {{row: number[], gained: number}} 新行（固定 4 格）与本次合并得分。
   * 纯函数：不改 row；一次合并产生的新块本次不能再与后面的同值块合并。
   * 【2026-12-27 注】例子（与 games/test/arcade-rules.test.cjs 的断言一一对应）：
   *   [2,2,4,0] → 去零得 [2,2,4] → 2+2 合成 4（gained=4）→ 靠左补零 [4,4,0,0]；新生成的 4 本轮不再与后面的 4 合并。
   *   [4,4,8,8] → [8,16,0,0]，gained = 8 + 16 = 24；[4,2,2,4] → [4,4,4,0]，gained = 4；全零或只剩单块时 gained=0。
   * 计分口径：gained 累加的是「合并后的新块数值」（2+2 得 4 分、4+4 得 8 分），不是原始两子之和的额外倍数。
   * 为什么跳过后一块：若 2,2,2 不跳过第二块，就会把新生成的 4 继续和第三个 2 比较/合并，出现一步多次合并的错误。
   * 边界：补零循环是 while（长度不足 4 才补），只保证结果「至少 4 格」；若传入超过 4 格且没被合并掉，结果会多于 4 格，
   *   不会截断。当前调用方 games/2048.html 的 move() 只传入长度 4 的行/列，所以这里的 4 是 2048 棋盘宽度的隐含约定。
   */
  function mergeRow(row) {
    // 第一步：仅保留非零块，保持原有相对顺序，相当于向左消除空格。
    var a = [];
    for (var i = 0; i < row.length; i++) if (row[i] !== 0) a.push(row[i]);
    var out = [], gained = 0;
    // 第二步：相邻且相同才合并为两倍值并计分，跳过后一块避免连锁合并。
    for (var j = 0; j < a.length; j++) {
      if (j + 1 < a.length && a[j] === a[j + 1]) {
        var v = a[j] * 2;
        out.push(v);
        gained += v;
        j++;
      } else {
        out.push(a[j]);
      }
    }
    // 第三步：靠左对齐后补 0 到固定 4 格，空位必须留在右侧。
    while (out.length < 4) out.push(0);
    return { row: out, gained: gained };
  }

  // ---- 2048：是否还有合法移动（空格或相邻同值） ----
  /**
   * 判断 2048 的 4×4 棋盘是否还存在合法移动。
   * @param {number[][]} board 4 行 4 列的方块数值。
   * @returns {boolean} 有空格或上下/左右有相邻同值返回 true；满盘无相邻同值返回 false。
   * 只读棋盘，不生成新方块，也不修改任何格子的数值。
   * 【2026-12-27 注】调用方：games/2048.html 的 gameOver() 直接返回 !ArcadeRules.canMove2048(board)，即本函数返回 false
   *   时页面就判定“无路可走”。判据只有两条：存在 0（空格），或水平/垂直相邻两格同值；满足任一返回 true。
   *   满盘时斜对角相同不算可走——只有上下左右相邻才能通过滑动合并。
   * 边界：固定按 4 行 4 列读取；调用方必须传 4×4 数字矩阵（缺格会读到 undefined，不会误报可走，但结果不可靠）。
   * 测试里三张固定棋盘分别覆盖：满盘交错无相邻同值 → false；右下角相邻两个 64 → true；左上角一个空格 → true。
   */
  function canMove2048(board) {
    for (var i = 0; i < 4; i++) {
      for (var j = 0; j < 4; j++) {
        if (board[i][j] === 0) return true;
        // 向右、向下比较即可覆盖每一对相邻格子；边界先判断，避免访问不存在的第 4 列/行。
        if (j < 3 && board[i][j] === board[i][j + 1]) return true;
        if (i < 3 && board[i][j] === board[i + 1][j]) return true;
      }
    }
    return false;
  }

  // ---- 贪吃蛇：方向缓冲。禁止反向；最多缓冲 2 步（同一 tick 内连按不丢、也不自撞） ----
  // 【2026-12-27 注】术语：tick = 游戏逻辑的一次固定节拍（games/snake.html 约每 250ms 调一次 move() 推进一步）。
  //   这里说的“方向队列”是玩家已经按下、但还没轮到生效的方向，按先后顺序每个 tick 取一个执行。
  // 反查表：用于拒绝“当前/上次已接受方向”的 180° 反向，防止蛇头直接撞到自己脖子。
  var OPPOSITE = { up: "down", down: "up", left: "right", right: "left" };
  /**
   * 计算按下新方向后的方向队列，不修改传入的 current/queue。
   * @param {string} current 蛇正在移动的方向。
   * @param {string[]} queue 尚待依次生效的转向队列。
   * @param {string} next 玩家刚按下的方向。
   * @returns {string[]} 原队列（输入非法、重复、反向或已满）或追加一步的新队列。
   * 【2026-12-27 注】边界与调用约定：
   *  · next 必须是 up/down/left/right 之一；其它值（含 undefined）一律忽略并返回原 queue。
   *  · 反向比较的对象是「队尾方向」：队列非空看 queue 最后一项，队列为空才看 current。例如 current='right'、queue=[]
   *    时按 'down' 合法入队；再按 'left' 时队尾是 'down'，'left' 与 'down' 并不相反，所以也能入队，得到 ['down','left']；
   *    此时长度已到 2，再按任何合法方向都会被上限挡住（也就是测试第 4 例：队列已满，按 'up' 被拒绝，仍返回原队列）。
   *    测试第 5 例：queue=['down'] 时按 'up'，虽然相对 current='right' 是左转，但相对队尾 'down' 是 180° 反向，被拒绝。
   *  · 被拒绝时返回的就是传入的 queue（同一个数组引用）；接受时返回 queue.concat([next]) 生成的新数组。
   *    两种情况都不修改传入的 current/queue；调用方 games/snake.html 用返回值覆盖全局 dirQueue。
   *  · 上限 2 是玩法手感与测试共同锁定的常量，不要为了“更跟手”顺手放宽。
   */
  function enqueueDirection(current, queue, next) {
    // 不是四个合法方向之一就丢弃，避免页面传入杂值让蛇撞死或出现非法状态。
    if (!OPPOSITE[next]) return queue;
    // 与队尾（队列为空时看当前方向）比较才有物理意义：例如正在向右时先按“下”再按“左”是允许的。
    var last = queue.length ? queue[queue.length - 1] : current;
    if (next === last || OPPOSITE[last] === next) return queue;
    // 上限 2：一个逻辑步（tick）内连续快速按键都记下会来不及转向；两格足够跟手也不会自撞。
    if (queue.length >= 2) return queue;
    return queue.concat([next]);
  }

  // ---- 贪吃蛇：走一步（纯函数，不碰 DOM）。返回 {status:'dead'} 或 {status:'ok', snake, ate} ----
  /**
   * 让贪吃蛇朝 dir 走一步，并判断是否吃到食物。
   * @param {{x:number,y:number}[]} snake 蛇身坐标数组，下标 0 是蛇头，坐标从 0 起。
   * @param {string} dir 移动方向：up/down/left/right。
   * @param {{x:number,y:number}|null} food 当前食物坐标；无食物时可为 null。
   * @param {number} [size=20] 棋盘边长（同时用于 x、y 的越界判断）。
   * @returns {{status:'dead'}|{status:'ok', snake:{x:number,y:number}[], ate:boolean}}
   * dead 表示出界、撞到身体或方向非法；ok 返回全新的蛇身数组和本次是否吃到。
   * 纯函数：不改 snake/food；是否吃掉食物反映在 ate，调用方据此决定是否生成新食物。
   * 【2026-12-27 注】坐标系约定：x 向右增大、y 向下增大（与 2048 的 i 行、j 列是两套约定，不要混用），合法坐标 0..size-1；
   *   snake[0] 是蛇头、最后一项是蛇尾。调用方是 games/snake.html 的 move()（固定传 size=20），由它根据 status 决定是否
   *   gameOver()、根据 ate 决定加分并 createFood()。测试逐项验证：撞身、撞墙、吃到食物保留尾巴（长度 3→4）、
   *   没吃到保持长度 3、蛇头追上本步即将让位的尾巴不算撞身。
   * 边界：size 省略、为 0 或其它假值时会退回默认 20（所以不能用 0 表示 0 行的棋盘）；snake 至少要有蛇头；
   *   food 传 null 表示当前没有食物，此时不会判定吃到，按普通前进一步处理。
   * 为什么先算 body 再判撞：不吃食物时尾巴本步会离开，如果把尾巴也算进碰撞体，紧贴尾巴转弯会被误判死亡。
   */
  function stepSnake(snake, dir, food, size) {
    // 未传棋盘尺寸时默认 20×20，保持和原页面默认值一致。
    size = size || 20;
    var head = { x: snake[0].x, y: snake[0].y };
    if (dir === "up") head.y--;
    else if (dir === "down") head.y++;
    else if (dir === "left") head.x--;
    else if (dir === "right") head.x++;
    else return { status: "dead" };
    // 棋盘可见坐标是 0..size-1，越界按撞墙处理。
    if (head.x < 0 || head.x >= size || head.y < 0 || head.y >= size) return { status: "dead" };
    var eating = !!(food && head.x === food.x && head.y === food.y);
    // 不吃食物时尾巴会让出位置；吃食物时尾巴不动
    // 先确定本步结束后哪些格仍被身体占据，再判碰撞，这样“追着尾巴走”不会误判撞身。
    var body = eating ? snake : snake.slice(0, -1);
    for (var i = 0; i < body.length; i++) {
      if (body[i].x === head.x && body[i].y === head.y) return { status: "dead" };
    }
    // 新蛇头插到最前；不吃食物就删掉最后一节，吃到了就保留尾巴实现增长。
    var next = [head].concat(snake);
    if (!eating) next.pop();
    return { status: "ok", snake: next, ate: eating };
  }

  // 食物只生成在空格子上（以空位列表抽取，避免随机落在蛇身上）
  /**
   * 在棋盘内随机选一个未被蛇身占据的格子作为食物。
   * @param {{x:number,y:number}[]} snake 蛇身坐标数组。
   * @param {number} [size=20] 棋盘边长。
   * @param {() => number} [rng=Math.random] 返回 [0,1) 随机数的函数，测试时注入固定值。
   * @returns {{x:number,y:number}|null} 食物坐标；棋盘没有空位（蛇已满盘）返回 null。
   * 纯函数：不改 snake，不直接调用定时器或写入游戏状态。
   * 【2026-12-27 注】随机口径：先把蛇身占用的格子记进 occupied 表，再按 y 从小到大、同一行内 x 从小到大枚举全部空位到 free，
   *   最后取 free[Math.floor(rng() * free.length)]，所以每个空格被选中的概率相同（等概率），不会偏向蛇身附近。
   *   调用方是 games/snake.html 的 createFood()（传 size=20、不传 rng 即用 Math.random）；返回 null 表示棋盘已满，
   *   页面据此结束本局并上报。测试用 2×2 棋盘、蛇占 (0,0)、rng 恒返回 0，锁定选中 free 的第一个空位 (1,0)。
   * 边界：约定 rng 返回 [0,1) 的数（若注入的 rng 返回 1 会取到 undefined）；size 省略或为 0 时同样退回默认 20。
   * 为什么不用“随机抽格、碰到蛇身就重抽”：蛇很长时命中率很低会空转卡顿，先建空位表再一次抽取最稳。
   */
  function spawnFood(snake, size, rng) {
    size = size || 20;
    rng = rng || Math.random;
    // 用 "x,y" 当作集合键标记被占据的格子，建空位表后均匀随机抽取。
    // 不用随机试错重抽，避免蛇很长时反复命中蛇身而卡顿。
    var occupied = {};
    for (var i = 0; i < snake.length; i++) occupied[snake[i].x + "," + snake[i].y] = true;
    var free = [];
    for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) if (!occupied[x + "," + y]) free.push({ x: x, y: y });
    if (!free.length) return null;
    // 向下取整避免 rng() 返回 0 时索引越界；Math.random 永远小于 1，不会超过 free.length-1。
    return free[Math.floor(rng() * free.length)];
  }

  // 只导出这五个公开入口；页面不能借此直接改动内部表或游戏状态。
  // 【2026-12-27 注】导出的就是这 5 个函数：mergeRow、canMove2048（2048 用）与 enqueueDirection、stepSnake、spawnFood（贪吃蛇用）。
  //   OPPOSITE 反查表、函数内部的临时数组都在闭包里，浏览器端只暴露 window.ArcadeRules 这一个全局对象，Node 测试也只拿到这 5 个入口。
  //   新增导出等于扩大公开 API，要同步在 games/test/arcade-rules.test.cjs 补回归用例并核对两端的 ?v= 与 CACHE_NAME。
  return {
    mergeRow: mergeRow,
    canMove2048: canMove2048,
    enqueueDirection: enqueueDirection,
    stepSnake: stepSnake,
    spawnFood: spawnFood
  };
});
