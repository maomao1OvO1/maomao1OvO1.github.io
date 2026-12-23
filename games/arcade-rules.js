/* ============================================================================
   文件：games/arcade-rules.js —— 小游戏纯规则（浏览器 / Node 共用）
   2026-12-23：先从 2048 与贪吃蛇抽出「不碰 DOM」的纯函数，便于 node:test 回归。
   在页面里挂到 window.ArcadeRules；在 Node 里 module.exports。
   ========================================================================== */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ArcadeRules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---- 2048：一行向左合并（每块每步只合并一次），返回新行与本次得分 ----
  function mergeRow(row) {
    var a = [];
    for (var i = 0; i < row.length; i++) if (row[i] !== 0) a.push(row[i]);
    var out = [], gained = 0;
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
    while (out.length < 4) out.push(0);
    return { row: out, gained: gained };
  }

  // ---- 2048：是否还有合法移动（空格或相邻同值） ----
  function canMove2048(board) {
    for (var i = 0; i < 4; i++) {
      for (var j = 0; j < 4; j++) {
        if (board[i][j] === 0) return true;
        if (j < 3 && board[i][j] === board[i][j + 1]) return true;
        if (i < 3 && board[i][j] === board[i + 1][j]) return true;
      }
    }
    return false;
  }

  // ---- 贪吃蛇：方向缓冲。禁止反向；最多缓冲 2 步（同一 tick 内连按不丢、也不自撞） ----
  var OPPOSITE = { up: "down", down: "up", left: "right", right: "left" };
  function enqueueDirection(current, queue, next) {
    if (!OPPOSITE[next]) return queue;
    var last = queue.length ? queue[queue.length - 1] : current;
    if (next === last || OPPOSITE[last] === next) return queue;
    if (queue.length >= 2) return queue;
    return queue.concat([next]);
  }

  // ---- 贪吃蛇：走一步（纯函数，不碰 DOM）。返回 {status:'dead'} 或 {status:'ok', snake, ate} ----
  function stepSnake(snake, dir, food, size) {
    size = size || 20;
    var head = { x: snake[0].x, y: snake[0].y };
    if (dir === "up") head.y--;
    else if (dir === "down") head.y++;
    else if (dir === "left") head.x--;
    else if (dir === "right") head.x++;
    else return { status: "dead" };
    if (head.x < 0 || head.x >= size || head.y < 0 || head.y >= size) return { status: "dead" };
    var eating = !!(food && head.x === food.x && head.y === food.y);
    // 不吃食物时尾巴会让出位置；吃食物时尾巴不动
    var body = eating ? snake : snake.slice(0, -1);
    for (var i = 0; i < body.length; i++) {
      if (body[i].x === head.x && body[i].y === head.y) return { status: "dead" };
    }
    var next = [head].concat(snake);
    if (!eating) next.pop();
    return { status: "ok", snake: next, ate: eating };
  }

  // 食物只生成在空格子上（以空位列表抽取，避免随机落在蛇身上）
  function spawnFood(snake, size, rng) {
    size = size || 20;
    rng = rng || Math.random;
    var occupied = {};
    for (var i = 0; i < snake.length; i++) occupied[snake[i].x + "," + snake[i].y] = true;
    var free = [];
    for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) if (!occupied[x + "," + y]) free.push({ x: x, y: y });
    if (!free.length) return null;
    return free[Math.floor(rng() * free.length)];
  }

  return {
    mergeRow: mergeRow,
    canMove2048: canMove2048,
    enqueueDirection: enqueueDirection,
    stepSnake: stepSnake,
    spawnFood: spawnFood
  };
});
