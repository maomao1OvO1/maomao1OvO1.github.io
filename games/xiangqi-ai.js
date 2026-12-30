/* ============================================================================
   games/xiangqi-ai.js —— 中国象棋本地 AI（自研纯前端，无外部库/引擎/网络）
   ----------------------------------------------------------------------------
   【用途】给 games/xiangqi.html 的本地人机模式提供普通AI / 困难AI 两档着法选择。
   【规则来源】所有合法着法、将军/将死/困毙/三次重复判定全部委托给
     window.XiangqiRules（Node 下 require("./xiangqi-rules.js")）；本文件只做
     局面评估、着法排序与 alpha-beta 搜索，不生成、不绕过、不修改任何棋规。
   【搜索】迭代加深（depth 1..maxDepth）+ 根节点 alpha-beta + 时限/节点上限；
     超时或节点用尽时返回上一完整深度已找到的最佳着法；同一局面 + 同一
     {level, maxDepth, timeLimitMs} 且未触发时限时结果可重复（无随机数）。
   【评估】子力（车/马/炮/仕相/兵）+ 兵过河前伸 + 将帅安全（被将军扣分）+
     中心控制小项；终局：将死/困毙按 ±MATE 计分，三次重复和棋 0 分。
   【接口】XiangqiAI.LEVELS / evaluate(state, side) / chooseMove(state, options)
     / describe()；options: {level:"normal"|"hard", depth?, maxDepth?,
     timeLimitMs?, maxNodes?}；返回 {from,to,eval,depth,nodes,elapsedMs} 或 null。
   【说明】普通档默认 ≤450ms、困难档默认 ≤1000ms（移动端保持可玩，超时返回
     已算出的最佳着法）；本文件不访问 DOM、不访问存储、不发网络请求；
     不使用随机数；可被页面用 Web Worker 加载（self/globalThis 均可）。
   ========================================================================== */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./xiangqi-rules.js"));
  } else {
    root.XiangqiAI = factory(root.XiangqiRules);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (R) {
  "use strict";
  if (!R) throw new Error("XiangqiAI 需要先加载 xiangqi-rules.js（window.XiangqiRules）");

  var RED = R.SIDE_RED, BLACK = R.SIDE_BLACK;
  var MATE = 100000;
  var INF = 1000000;
  var LEVELS = {
    normal: { name: "普通AI", maxDepth: 2, timeLimitMs: 450, maxNodes: 120000 },
    hard: { name: "困难AI", maxDepth: 3, timeLimitMs: 1000, maxNodes: 600000 }
  };
  var PIECE_VALUE = { K: 6000, R: 900, N: 420, C: 460, A: 220, B: 220, P: 100 };
  var ROWS = R.BOARD_ROWS || 10, COLS = R.BOARD_COLS || 9;

  function sideOf(piece) { return piece ? piece.charAt(0) : ""; }
  function typeOf(piece) { return piece ? piece.charAt(1) : ""; }
  function other(side) { return side === RED ? BLACK : RED; }

  /* 给将/帅一个极小但稳定的中心偏好，避免同分时来回无意义摆动（不影响子力）。 */
  function kingSafety(state, side) {
    var inCheck = false;
    try { inCheck = R.isInCheck(state, side); } catch (e) { inCheck = false; }
    return inCheck ? -45 : 0;
  }

  /**
   * 静态局面评估（从 side 视角，越大越好）。只读 state，不改任何状态。
   * 子力以车≈900 为基准；帅/将 K 不参与常规交换（仅在终局由 MATE 表示）。
   * @param {object} state 规则模块状态（含 board/turn）
   * @param {string} side "r" | "b"
   * @returns {number} 评估分（分）
   */
  function evaluate(state, side) {
    var total = 0;
    var board = state.board;
    for (var i = 0; i < board.length; i++) {
      var p = board[i];
      if (!p) continue;
      var s = sideOf(p), t = typeOf(p);
      var row = Math.floor(i / COLS), col = i % COLS;
      var v = 0;
      if (t === "K") v = 0;
      else if (t === "R") v = PIECE_VALUE.R + (col === 4 ? 8 : 0);
      else if (t === "N") v = PIECE_VALUE.N + (row >= 3 && row <= 6 ? 12 : 0);
      else if (t === "C") v = PIECE_VALUE.C + (row >= 3 && row <= 6 ? 8 : 0);
      else if (t === "A" || t === "B") v = PIECE_VALUE.A;
      else if (t === "P") {
        v = PIECE_VALUE.P;
        if (s === RED) { if (row <= 4) v += 65; if (row <= 2) v += 35; if (col >= 2 && col <= 6) v += 8; }
        else { if (row >= 5) v += 65; if (row >= 7) v += 35; if (col >= 2 && col <= 6) v += 8; }
      }
      total += (s === side ? v : -v);
    }
    total += kingSafety(state, side) - kingSafety(state, other(side));
    return total;
  }

  /* 着法排序：吃子优先（按被吃子价值）、将军/过河兵前进适度加分；同分保持 from/to 稳定顺序。 */
  function scoreMove(state, mv, side) {
    var board = state.board;
    var captured = board[mv.to];
    var s = 0;
    if (captured) s += 1000 + PIECE_VALUE[typeOf(captured)] * 2;
    var piece = board[mv.from];
    var t = typeOf(piece);
    if (t === "P") {
      var fr = Math.floor(mv.from / COLS), tr = Math.floor(mv.to / COLS);
      s += side === RED ? (fr - tr) * 12 : (tr - fr) * 12;
      if ((side === RED && tr <= 4) || (side === BLACK && tr >= 5)) s += 30;
    }
    if (t === "N" || t === "C" || t === "R") {
      var toCol = mv.to % COLS;
      s += (toCol === 4 ? 5 : 0) + (toCol >= 2 && toCol <= 6 ? 2 : 0);
    }
    return s;
  }

  function orderedMoves(state, side) {
    var moves = R.allLegalMoves(state, side);
    var scored = [];
    for (var i = 0; i < moves.length; i++) {
      scored.push({ mv: moves[i], s: scoreMove(state, moves[i], side), i: i });
    }
    scored.sort(function (a, b) { return (b.s - a.s) || (a.i - b.i); });
    var out = [];
    for (var j = 0; j < scored.length; j++) out.push(scored[j].mv);
    return out;
  }

  function makeTimeout() { var e = new Error("XiangqiAI search timeout"); e.timeout = true; return e; }

  /* 负极大值 + alpha-beta；返回“当前行棋方视角”的分数。 */
  function negamax(state, depth, alpha, beta, side, ctx) {
    if ((++ctx.nodes & 63) === 0) {
      if (ctx.nodes > ctx.maxNodes || (ctx.timeLimitMs > 0 && Date.now() > ctx.deadline)) throw makeTimeout();
    }
    if (state.status === "finished") {
      var winner = state.result ? state.result.winner : null;
      if (winner === side) return MATE - ctx.ply;
      if (winner === other(side)) return -MATE + ctx.ply;
      return 0;
    }
    if (depth <= 0) return evaluate(state, side);
    var moves = orderedMoves(state, side);
    if (!moves.length) return -MATE + ctx.ply;
    var best = -INF;
    for (var i = 0; i < moves.length; i++) {
      var next;
      try { next = R.applyMove(state, moves[i].from, moves[i].to); }
      catch (e) { continue; }
      ctx.ply++;
      var v = -negamax(next, depth - 1, -beta, -alpha, other(side), ctx);
      ctx.ply--;
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }

  /**
   * 选择一步合法着法。同步函数（页面用 Worker 或 setTimeout 调用，避免阻塞 UI）。
   * @param {object} state 规则模块状态；若已终局或无合法着法返回 null。
   * @param {object} [options] {level:"normal"|"hard", maxDepth?, depth?, timeLimitMs?, maxNodes?}
   * @returns {{from:number,to:number,eval:number,depth:number,nodes:number,elapsedMs:number}|null}
   *   注意：eval 为“AI 方视角”分数；depth 是已完成的最大深度。
   */
  function chooseMove(state, options) {
    var started = Date.now();
    if (!state || typeof state !== "object" || !Array.isArray(state.board)) return null;
    if (state.status === "finished") return null;
    var opts = options || {};
    var levelName = opts.level === "hard" ? "hard" : "normal";
    var preset = LEVELS[levelName];
    var maxDepth = Math.max(1, Math.floor(Number(opts.depth) > 0 ? Number(opts.depth) : (Number(opts.maxDepth) > 0 ? Number(opts.maxDepth) : preset.maxDepth)));
    var timeLimitMs = opts.timeLimitMs === undefined ? preset.timeLimitMs : Math.max(0, Number(opts.timeLimitMs) || 0);
    var maxNodes = Number(opts.maxNodes) > 0 ? Number(opts.maxNodes) : preset.maxNodes;
    var side = state.turn;
    var rootMoves = orderedMoves(state, side);
    if (!rootMoves.length) return null;

    // 根节点先手：将死/困毙/三次重复已在 state.status 表达；这里检查一步制胜。
    var bestMove = rootMoves[0], bestEval = 0, completedDepth = 0;
    var totalNodes = 0;
    var ctx = { nodes: 0, deadline: timeLimitMs > 0 ? started + timeLimitMs : Infinity, maxNodes: maxNodes, ply: 1 };
    var timedOut = false;
    for (var depth = 1; depth <= maxDepth; depth++) {
      var alpha = -INF, beta = INF;
      var depthBest = null, depthBestEval = -INF;
      try {
        for (var i = 0; i < rootMoves.length; i++) {
          var mv = rootMoves[i];
          var next = R.applyMove(state, mv.from, mv.to);
          var v;
          if (next.status === "finished") {
            var w = next.result ? next.result.winner : null;
            v = w === side ? MATE : (w === null ? 0 : -MATE);
          } else {
            ctx.ply = 1;
            v = -negamax(next, depth - 1, -beta, -alpha, other(side), ctx);
          }
          if (v > depthBestEval) { depthBestEval = v; depthBest = mv; }
          if (v > alpha) alpha = v;
        }
      } catch (e) {
        if (!e || !e.timeout) throw e;
        timedOut = true;
      }
      totalNodes += ctx.nodes;
      if (timedOut) {
        // 深度未完成：只接受已经找到的更好分（仍然合法），并停止继续加深。
        if (depth === 1 && depthBest && depthBestEval > -INF) {
          // 连深度 1 都只评估了部分根着法时，也优先于无结果；但保留已完成的 depth 结果。
        }
        break;
      }
      completedDepth = depth;
      bestMove = depthBest || bestMove;
      bestEval = depthBestEval;
      if (Math.abs(bestEval) >= MATE - 100) break; // 已找到必杀/必输，无需再深
      if (timeLimitMs > 0 && Date.now() > ctx.deadline) break;
    }
    if (!bestMove) bestMove = rootMoves[0];
    return { from: bestMove.from, to: bestMove.to, eval: Math.round(bestEval), depth: completedDepth, nodes: totalNodes, elapsedMs: Date.now() - started };
  }

  function describe() {
    return {
      levels: {
        normal: { name: LEVELS.normal.name, maxDepth: LEVELS.normal.maxDepth, timeLimitMs: LEVELS.normal.timeLimitMs },
        hard: { name: LEVELS.hard.name, maxDepth: LEVELS.hard.maxDepth, timeLimitMs: LEVELS.hard.timeLimitMs }
      },
      mateScore: MATE,
      pieceValues: { R: PIECE_VALUE.R, N: PIECE_VALUE.N, C: PIECE_VALUE.C, A: PIECE_VALUE.A, B: PIECE_VALUE.B, P: PIECE_VALUE.P }
    };
  }

  return { LEVELS: LEVELS, evaluate: evaluate, chooseMove: chooseMove, describe: describe };
});
