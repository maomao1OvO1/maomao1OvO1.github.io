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
  // 反查表：用于拒绝“当前/上次已接受方向”的 180° 反向，防止蛇头直接撞到自己脖子。
  var OPPOSITE = { up: "down", down: "up", left: "right", right: "left" };
  /**
   * 计算按下新方向后的方向队列，不修改传入的 current/queue。
   * @param {string} current 蛇正在移动的方向。
   * @param {string[]} queue 尚待依次生效的转向队列。
   * @param {string} next 玩家刚按下的方向。
   * @returns {string[]} 原队列（输入非法、重复、反向或已满）或追加一步的新队列。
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
  return {
    mergeRow: mergeRow,
    canMove2048: canMove2048,
    enqueueDirection: enqueueDirection,
    stepSnake: stepSnake,
    spawnFood: spawnFood
  };
});
