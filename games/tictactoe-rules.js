/* ============================================================================
   games/tictactoe-rules.js —— 井字棋（消失版）纯规则与 AI 模块
   ----------------------------------------------------------------------------
   【用途】被 games/tictactoe.html 通过 <script src="tictactoe-rules.js?v=1"> 加载，
   浏览器里挂到 window.TicTacToeRules；Node 里通过 require() 导出同一套纯函数，供
   games/test/tictactoe-rules.test.cjs 做不联网的规则/AI 回归。

   【核心规则（严格按站长要求，改规则前先改测试）】
     · 3×3 棋盘，X 先手；每次只允许落在空格。
     · 每人最多同时留 3 颗：自己已有 3 颗时再落第 4 颗，自己最早落的那颗立即从棋盘移除，
       队列变为最近 3 手（新落的那颗一定保留）。
     · 判定顺序：落子 → 如已有 3 颗先移除自己最早那颗 → 用最终盘面判三连
       （横/竖/两条对角线）。依赖被移除旧棋才成立的三连不算赢。
     · 只有“同一局面第 3 次出现”判和棋：局面 = 当前棋盘 + 轮到谁 + 双方各自 3 颗的落子
       先后顺序（队列顺序）。历史包含初始局面；重开/切模式由页面调用 createGame() 清空。
       棋盘下满不算结束（本规则每人最多 3 颗，棋盘最多只会有 6 颗）。
     · 状态对象不可变：applyMove() 返回新对象，不改入参；队列/棋盘/历史都复制。

   【状态结构】
     { board:number[9]（0 空、1 X、2 O）, turn:1|2, queues:{1:number[],2:number[]}
       各按“最早→最晚”排列, history:{[positionKey]:出现次数}, winner:0|1|2|3,
       result:"playing"|"win"|"draw", reason:""|"line"|"repetition",
       moveCount:number, lastMove:{player,index,removed}|null, winLine:number[]|null }

   【AI】
     · chooseNormalMove(state, rng)：能立即赢就赢；否则堵对手下一手的三连；再否则按
       中心 > 角 > 边选择（同档内用 rng 轻随机）。纯函数，rng 可注入用于测试。
     · chooseHardMove(state, opts)：立即赢/必堵预判 + 带记忆化的 alpha-beta 迭代加深
       minimax；搜索基于 applyMove()，因此天然理解消失规则与重复和棋；默认时间预算
       280ms、最大深度 8，超时会用上一层结果，绝不卡死。它仍是有限深度搜索，不宣称“无敌”。
     · 两个 AI 都只返回落子下标（0–8），不直接改状态/页面。
   ============================================================================ */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.TicTacToeRules = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    var EMPTY = 0, X = 1, O = 2, DRAW = 3;
    var PLAYING = "playing", WIN = "win", DRAW_RESULT = "draw";
    var LINES = [
        [0, 1, 2], [3, 4, 5], [6, 7, 8],
        [0, 3, 6], [1, 4, 7], [2, 5, 8],
        [0, 4, 8], [2, 4, 6]
    ];
    var WIN_SCORE = 100000;
    var HARD_TIME_MS = 280;
    var HARD_MAX_DEPTH = 8;
    var POS_WEIGHT = [3, 1, 3, 1, 4, 1, 3, 1, 3]; // 中心 4、角 3、边 1
    var TIMEOUT = { tictactoeTimeout: true };

    function other(player) { return player === X ? O : X; }
    function emptyBoard() { return [0, 0, 0, 0, 0, 0, 0, 0, 0]; }

    /** 局面签名：棋盘 + 轮到谁 + 双方各自 3 颗的落子先后顺序（顺序影响下一次谁先消失）。 */
    function positionKey(state) {
        return state.board.join("") + "|" + state.turn + "|" +
            (state.queues[1] || []).join(",") + "|" + (state.queues[2] || []).join(",");
    }

    /** 历史签名的稳定串（AI 记忆化键的一部分；排序保证同一历史不同遍历顺序键相同）。 */
    function historyKey(state) {
        var h = state.history || {};
        return Object.keys(h).sort().map(function (k) { return k + ":" + h[k]; }).join(";");
    }

    /** 从一组棋盘/队列/历史构造状态（测试与 AI 探查用；页面主流程从 createGame 开始）。 */
    function createState(opts) {
        opts = opts || {};
        var board = opts.board ? opts.board.slice() : emptyBoard();
        var turn = opts.turn === O ? O : X;
        var queues = {
            1: opts.queues && opts.queues[1] ? opts.queues[1].slice() : [],
            2: opts.queues && opts.queues[2] ? opts.queues[2].slice() : []
        };
        var history = opts.history ? Object.assign({}, opts.history) : {};
        var state = {
            board: board, turn: turn, queues: queues, history: history,
            winner: opts.winner || 0,
            result: opts.result || PLAYING,
            reason: opts.reason || "",
            moveCount: opts.moveCount || 0,
            lastMove: opts.lastMove || null,
            winLine: opts.winLine ? opts.winLine.slice() : null
        };
        if (!opts.history) {
            state.history[positionKey(state)] = 1;
        }
        if (!opts.result) {
            // 允许测试直接构造已经三连/和棋的场面；正常对局由 applyMove 写入结果。
            var line = getWinLine(board, X) || getWinLine(board, O);
            if (line) {
                state.result = WIN;
                state.winner = board[line[0]];
                state.reason = "line";
                state.winLine = line;
            }
        }
        return state;
    }

    /** 初始棋局：空棋盘、X 先手、历史只含当前初始局面 1 次。 */
    function createGame() {
        return createState({});
    }

    /** 返回某方在给定盘面上的三连线（3 个格子），没有则返回 null。 */
    function getWinLine(board, player) {
        for (var i = 0; i < LINES.length; i++) {
            var line = LINES[i];
            if (board[line[0]] === player && board[line[1]] === player && board[line[2]] === player) {
                return line.slice();
            }
        }
        return null;
    }

    /** 当前所有空格下标。 */
    function getLegalMoves(state) {
        var out = [];
        if (!state || state.result !== PLAYING) return out;
        for (var i = 0; i < 9; i++) if (state.board[i] === EMPTY) out.push(i);
        return out;
    }

    /**
     * 当前轮到的一方若已有 3 颗，下一手落第 4 颗时最早那颗会消失，返回它的下标；
     * 否则返回 -1。页面用它给“将消失”的棋子加虚线圈和角标。
     */
    function getPendingRemoval(state) {
        if (!state || state.result !== PLAYING) return -1;
        var q = state.queues[state.turn] || [];
        return q.length >= 3 ? q[0] : -1;
    }

    /**
     * 对当前状态执行一手（落子、必要时移除自己最早一颗、换手、判三连/重复和棋）。
     * @returns 新状态；非法落子（非空格/越界/已结束）原样返回入参，不抛错、不改入参。
     */
    function applyMove(state, index) {
        if (!state || state.result !== PLAYING) return state;
        if (!Number.isInteger(index) || index < 0 || index > 8) return state;
        if (state.board[index] !== EMPTY) return state;

        var player = state.turn;
        var board = state.board.slice();
        var queues = { 1: (state.queues[1] || []).slice(), 2: (state.queues[2] || []).slice() };
        var q = queues[player];
        var removed = -1;
        q.push(index);
        if (q.length > 3) removed = q.shift();
        if (removed >= 0) board[removed] = EMPTY;
        board[index] = player;

        var nextTurn = other(player);
        var history = Object.assign({}, state.history || {});
        var line = getWinLine(board, player);
        var winner = 0, result = PLAYING, reason = "", winLine = null;
        if (line) {
            winner = player; result = WIN; reason = "line"; winLine = line;
            // 结果已经是胜，不再判重复；仍记录位置，保持状态字段完整。
            history[positionKey({ board: board, turn: nextTurn, queues: queues })] =
                (history[positionKey({ board: board, turn: nextTurn, queues: queues })] || 0) + 1;
        } else {
            var sig = positionKey({ board: board, turn: nextTurn, queues: queues });
            var count = (history[sig] || 0) + 1;
            history[sig] = count;
            if (count >= 3) { result = DRAW_RESULT; winner = DRAW; reason = "repetition"; }
        }
        return {
            board: board,
            turn: nextTurn,
            queues: queues,
            history: history,
            winner: winner,
            result: result,
            reason: reason,
            moveCount: (state.moveCount || 0) + 1,
            lastMove: { player: player, index: index, removed: removed },
            winLine: winLine
        };
    }

    /**
     * 找出 player 现在立即落子就能三连的空格（用 applyMove 完整模拟，所以包含“第 4 颗先移除
     * 最早一颗”的规则；不会把依赖被移除旧棋的假三连算进来）。只在 state 仍在进行且
     * 轮到 player 时有意义；state.turn 不是 player 时用于“对手下一手是否会赢”的探查。
     */
    function findWinningMoves(state, player) {
        var out = [];
        if (!state || state.result !== PLAYING) return out;
        var probe = Object.assign({}, state, { turn: player });
        for (var i = 0; i < 9; i++) {
            if (state.board[i] !== EMPTY) continue;
            var next = applyMove(probe, i);
            if (next.result === WIN && next.winner === player) out.push(i);
        }
        return out;
    }

    /** 稳定排序落子（中心 > 角 > 边），用于 AI 迭代加深的根节点顺序。 */
    function orderedMoves(state) {
        return getLegalMoves(state).sort(function (a, b) {
            return POS_WEIGHT[b] - POS_WEIGHT[a] || a - b;
        });
    }

    function pickFrom(list, rng) {
        if (!list.length) return -1;
        var i = Math.floor(rng() * list.length);
        if (i < 0 || i >= list.length) i = 0;
        return list[i];
    }

    /**
     * 普通 AI：能赢就赢、能堵就堵，否则中心 > 角 > 边（同档内随机）。
     * @param {object} state 当前状态；@param {function} [rng] 0–1 随机函数（测试注入固定值）。
     */
    function chooseNormalMove(state, rng) {
        if (!state || state.result !== PLAYING) return -1;
        var rand = typeof rng === "function" ? rng : Math.random;
        var me = state.turn, opp = other(me);
        var legal = getLegalMoves(state);
        if (!legal.length) return -1;
        var wins = findWinningMoves(state, me);
        if (wins.length) return pickFrom(wins, rand);
        var oppWins = findWinningMoves(Object.assign({}, state, { turn: opp }), opp);
        if (oppWins.length) return pickFrom(oppWins, rand);
        if (legal.indexOf(4) !== -1) return 4;
        var corners = legal.filter(function (i) { return i === 0 || i === 2 || i === 6 || i === 8; });
        if (corners.length) return pickFrom(corners, rand);
        return pickFrom(legal.filter(function (i) { return i === 1 || i === 3 || i === 5 || i === 7; }), rand);
    }

    /** 静态评估（只在搜索深度用尽时调用）：子力位置 + 潜在两连；从轮到的一方视角。 */
    function evaluate(state) {
        var me = state.turn, opp = other(me), board = state.board, score = 0, i, j;
        for (i = 0; i < 9; i++) {
            if (board[i] === me) score += POS_WEIGHT[i];
            else if (board[i] === opp) score -= POS_WEIGHT[i];
        }
        for (i = 0; i < LINES.length; i++) {
            var mine = 0, theirs = 0;
            for (j = 0; j < 3; j++) {
                var v = board[LINES[i][j]];
                if (v === me) mine++; else if (v === opp) theirs++;
            }
            if (mine > 0 && theirs === 0) score += mine === 2 ? 28 : 8;
            else if (theirs > 0 && mine === 0) score -= theirs === 2 ? 28 : 8;
        }
        return score;
    }

    /**
     * negamax + alpha-beta：返回值从 state.turn（轮到走棋的一方）视角。
     * 状态包含 history，遇到“同一局面第 3 次出现”会由 applyMove 返回 draw → 0 分，
     * 因此搜索理解重复和棋；记忆化键 = 局面签名 + 历史计数 + 剩余深度。
     */
    function negamax(state, depth, alpha, beta, deadline, ply, tt, counter) {
        if (state.result === WIN) return state.winner === state.turn ? (WIN_SCORE - ply) : -(WIN_SCORE - ply);
        if (state.result === DRAW_RESULT) return 0;
        if (depth <= 0) return evaluate(state);
        counter.nodes++;
        if ((counter.nodes & 1023) === 0 && Date.now() > deadline) throw TIMEOUT;

        var key = positionKey(state) + "#" + historyKey(state) + "#" + depth;
        var cached = tt.get(key);
        if (cached) {
            if (cached.flag === "exact") return cached.value;
            if (cached.flag === "lower" && cached.value >= beta) return cached.value;
            if (cached.flag === "upper" && cached.value <= alpha) return cached.value;
        }
        var alphaOrig = alpha;
        var moves = orderedMoves(state);
        var best = -Infinity;
        for (var i = 0; i < moves.length; i++) {
            var child = applyMove(state, moves[i]);
            var val = -negamax(child, depth - 1, -beta, -alpha, deadline, ply + 1, tt, counter);
            if (val > best) best = val;
            if (best > alpha) alpha = best;
            if (alpha >= beta) break;
        }
        if (best === -Infinity) best = evaluate(state);
        var flag = best <= alphaOrig ? "upper" : (best >= beta ? "lower" : "exact");
        tt.set(key, { value: best, flag: flag });
        return best;
    }

    /** 根节点搜索：返回最佳落子、分数与是否因超时中断。 */
    function searchRoot(state, depth, deadline, tt, counter) {
        var moves = orderedMoves(state);
        var bestMove = moves[0], bestScore = -Infinity, alpha = -Infinity;
        for (var i = 0; i < moves.length; i++) {
            if (Date.now() > deadline) return { timeout: true, move: bestMove, score: bestScore };
            var child = applyMove(state, moves[i]);
            var score;
            try {
                score = -negamax(child, depth - 1, -Infinity, -alpha, deadline, 1, tt, counter);
            } catch (e) {
                if (e === TIMEOUT) return { timeout: true, move: bestMove, score: bestScore };
                throw e;
            }
            if (score > bestScore) { bestScore = score; bestMove = moves[i]; }
            if (score > alpha) alpha = score;
        }
        return { timeout: false, move: bestMove, score: bestScore };
    }

    /**
     * 困难 AI：立即赢 → 立即堵（含消失规则）→ 迭代加深 negamax（记忆化、alpha-beta、时间预算）。
     * @param {object} state 当前状态。
     * @param {{timeLimitMs?:number,maxDepth?:number}} [opts] 可调预算（测试/性能调优）；默认 280ms、深度 8。
     * @returns {number} 落子下标；无合法着法返回 -1。时间用尽会用上一层已完成深度的结果。
     */
    function chooseHardMove(state, opts) {
        opts = opts || {};
        if (!state || state.result !== PLAYING) return -1;
        var me = state.turn, opp = other(me);
        var moves = orderedMoves(state);
        if (!moves.length) return -1;
        var wins = findWinningMoves(state, me);
        if (wins.length) return wins[0];
        var oppWins = findWinningMoves(Object.assign({}, state, { turn: opp }), opp);
        if (oppWins.length) return oppWins[0];

        var budget = typeof opts.timeLimitMs === "number" ? opts.timeLimitMs : HARD_TIME_MS;
        var maxDepth = typeof opts.maxDepth === "number" ? opts.maxDepth : HARD_MAX_DEPTH;
        var deadline = Date.now() + budget;
        var bestMove = moves[0];
        for (var depth = 2; depth <= maxDepth; depth += 2) {
            var tt = new Map();
            var counter = { nodes: 0 };
            var res;
            try {
                res = searchRoot(state, depth, deadline, tt, counter);
            } catch (e) {
                if (e === TIMEOUT) break;
                throw e;
            }
            if (res.timeout) break;
            bestMove = res.move;
            if (Math.abs(res.score) >= WIN_SCORE - 20) break; // 已看到确定胜负，不必再深挖
            if (Date.now() >= deadline) break;
        }
        return bestMove;
    }

    /**
     * 结果归类（页面只据此决定是否上报）：双人同屏、和棋、AI 获胜都不上报，
     * 只有人机模式下玩家获胜才算 human-win。aiFirst 为真时玩家执 O（后手）。
     */
    function getHumanOutcome(state, mode, aiFirst) {
        if (!state || state.result === PLAYING) return "playing";
        if (mode === "player") return state.result === WIN ? "player-mode-win" : "player-mode-draw";
        if (state.result === DRAW_RESULT) return "draw";
        var human = aiFirst ? O : X;
        return state.winner === human ? "human-win" : "ai-win";
    }

    function shouldReportHumanWin(state, mode, aiFirst) {
        return mode !== "player" && getHumanOutcome(state, mode, aiFirst) === "human-win";
    }

    return {
        EMPTY: EMPTY, X: X, O: O, DRAW: DRAW,
        PLAYING: PLAYING, WIN: WIN, DRAW_RESULT: DRAW_RESULT,
        LINES: LINES,
        other: other,
        emptyBoard: emptyBoard,
        positionKey: positionKey,
        historyKey: historyKey,
        createGame: createGame,
        createState: createState,
        getWinLine: getWinLine,
        getLegalMoves: getLegalMoves,
        getPendingRemoval: getPendingRemoval,
        applyMove: applyMove,
        findWinningMoves: findWinningMoves,
        chooseNormalMove: chooseNormalMove,
        chooseHardMove: chooseHardMove,
        getHumanOutcome: getHumanOutcome,
        shouldReportHumanWin: shouldReportHumanWin
    };
});
