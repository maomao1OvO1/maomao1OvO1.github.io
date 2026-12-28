/* ============================================================================
   games/xiangqi-rules.js —— 中国象棋纯规则模块（经典 9×10 双人）
   ----------------------------------------------------------------------------
   【用途】
     给 games/xiangqi.html 通过 <script src="xiangqi-rules.js?v=1"> 加载，浏览器挂到
     window.XiangqiRules；Node 里 require() 得到同一套纯函数（未来联机后端可直接复用做
     服务端权威判定）。本文件**不碰 DOM、不设定时器、不用随机数、不读写存储、不发网络请求**。

   【棋盘与坐标（改接口前先看）】
     · 10 行 × 9 列，row 0 是黑方底线（画面上方），row 9 是红方底线（画面下方）；
       红方先行。列 0..8 从左到右。
     · 格子用扁平下标 index = row * 9 + col（0..89）；走子函数都收 from / to 两个下标。
     · 棋子编码是两字符字符串："rK"（红帅）、"rA"（仕）、"rB"（相）、"rN"（马）、
       "rR"（车）、"rC"（炮）、"rP"（兵）；黑方把前缀换成 "b"（将/士/象/马/车/炮/卒）。
       空位是空串 ""。棋色只由前缀决定，引擎不依赖“红=1 黑=2”的数值约定。

   【规则口径（通行经典规则，不是原创玩法，不做魔改）】
     · 车：横/竖任意格，不能越子。
     · 马：走“日”，蹩马腿时不能走（马腿是紧邻马的那一格，不是落点斜角）。
     · 相/象：走“田”，塞象眼时不能走；不能过河（红相只在 row 5..9，黑象只在 row 0..4）。
     · 仕/士：九宫内斜走一格（红九宫 row 7..9、col 3..5；黑九宫 row 0..2、col 3..5）。
     · 帅/将：九宫内横/竖走一格；将帅同列且中间无子为“照面（飞将）”，是被禁止的局面，
       因此任何让己方将帅照面、或让自己被将军的走法都不合法。
     · 炮：移动同车（不越子且只能落空位）；吃子必须沿直线、中间**恰好隔一个子**（炮架可以是
       任意一方棋子），越过炮架后的第一枚敌子才可吃，不能吃自己的子。
     · 兵/卒：过河前只向前一步；过河后可向前或左右横走一步，永远不能后退（红向前 row-1，
       黑向前 row+1；红过河 row<=4，黑过河 row>=5）。不吃子限制与走法相同。
     · 将军：走完一步后己方帅/将不能被对方任何棋子攻击。被将军时必须应将。
     · 将死：轮到走棋的一方被将军且没有任何合法着法 → 该方负。
     · 困毙：轮到走棋的一方未被将军但没有任何合法着法 → 同样判负（中国象棋通行规则）。
     · 帅/将不能被“吃掉”作为一步合法走法：引擎把对方将帅视为不可被吃；对将帅的攻击
       只用于判定将军/将死。
     · 和棋（页面与模块共用，已写进规则弹窗）：
         1) 同一局面（棋盘 + 轮到谁，位置键见 positionKey()）第 3 次出现，自动和棋；
         2) 双方同意和棋由页面调用 agreeDraw() 记录。
       这是“按通行简化：三次重复判和”：不区分长将/长捉，也不设 60 回合/120 回合自然限着。
     · 认输由调用方显式指定认输方（resign(state, side)），对方获胜。

   【状态结构（可 JSON 化，applyMove 返回新对象，不改入参）】
     {
       board: string[90],                   // 见上，空位 ""
       turn: "r" | "b",                     // 当前行棋方
       status: "playing" | "finished",
       result: null | { winner: "r"|"b"|null, reason:
                  "checkmate"|"stalemate"|"threefold"|"resign"|"agreement" },
       lastMove: null | { from:number, to:number, piece:string,
                          captured:string|null, check:boolean },
       moveCount: number,                   // 已走步数
       positionCounts: { [positionKey]: number } // 内部用于三次重复；publicView 不暴露
     }
     “最后一次导致终局”的原因写入 result.reason；对局中 result 为 null。positionCounts
     必须以快照整体回退/恢复才能正确支持悔棋和服务端回放（页面用整份 state 快照做悔棋）。
     当前局面出现次数少于 3 且无子可走时，将死/困毙优先于三次重复。

   【对外 API（浏览器 window.XiangqiRules / Node module.exports 同一对象）】
     createInitialState()                         初始状态（红先）
     createState({ board, turn?, moveCount?, positionCounts?, lastMove? })
                                                   测试/服务端构造局面；会立即评估终局
     createInitialBoard()                         初始棋盘数组副本（不含回合）
     isLegalMove(state, from, to)                 → boolean，不抛错（非法一律 false）
     legalMoves(state, from)                      → 该子合法目标下标数组；非行棋方/终局/空位 []
     allLegalMoves(state, side?)                  → [{from,to}]，默认当前行棋方；终局 []
     applyMove(state, from, to)                   → 新状态；非法抛 Error 且 err.code="ILLEGAL_MOVE"
     isInCheck(state, side?)                      → 是否被将军（含将帅照面攻击）
     kingFace(state)                              → 两将帅是否同列且中间无子
     isCheckmate(state, side?)                    → 被将军且无合法着法
     isStalemate(state, side?)                    → 未被将军但无合法着法（困毙）
     result(state)                                → {status,winner,reason}（纯判定；不依赖终局标志）
     resign(state, side)                          → 新状态，side 认输；对局已结束抛 code="GAME_OVER"
     agreeDraw(state)                             → 新状态，双方同意和棋；对局已结束抛 code="GAME_OVER"
     publicView(state)                            → 可下发给客户端的公开快照（见下）
     positionKey(state) / positionKeyFor(board, turn)
     otherSide(side) / indexToRC(index) / rcToIndex(row, col) / sideOf(piece) / typeOf(piece)
     常量 SIDE_RED="r"、SIDE_BLACK="b"、SIDES=["r","b"]、TYPES=["K","A","B","N","R","C","P"]

     publicView(state) 结构：
       { board:string[90], turn, status, result:null|{winner,reason}, lastMove,
         moveCount:number, inCheck:boolean, legalMoves:[{from,to}] }
     （深拷贝；终局 legalMoves 为 []；不包含 positionCounts。result 在对局中为 null。）

   【修改注意】
     · 走法、将军、困毙、三次重复的判定顺序在 legalTargetsFrom / outcomeFor / applyMove 三处，
       改动必须同步更新 games/test/xiangqi-rules.test.cjs 与页面规则弹窗，不能只改 UI 文案。
     · 不要在这里引入 DOM、setTimeout、Math.random、localStorage 或网络调用；联机房间要求
       服务端按同一份 applyMove 结果做权威状态，其他模块只能依赖本文件导出的纯函数。
     · 将帅照面通过“对方帅/将沿同列无子可飞到己方帅/将”参与 isInCheckBoard；若改写攻击
       检测，别把“帅/将本身”的普通一格攻击和飞将攻击漏掉。
   ============================================================================ */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.XiangqiRules = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    var SIDE_RED = "r", SIDE_BLACK = "b";
    var SIDES = [SIDE_RED, SIDE_BLACK];
    var TYPES = ["K", "A", "B", "N", "R", "C", "P"];
    var ROWS = 10, COLS = 9, SIZE = 90;
    var ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    var DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    // [目标行偏移, 目标列偏移, 马腿行偏移, 马腿列偏移]
    var KNIGHT = [
        [-2, -1, -1, 0], [-2, 1, -1, 0],
        [2, -1, 1, 0], [2, 1, 1, 0],
        [-1, -2, 0, -1], [-1, 2, 0, 1],
        [1, -2, 0, -1], [1, 2, 0, 1]
    ];

    /* ------------------------------ 小工具 ------------------------------ */
    function isSide(side) { return side === SIDE_RED || side === SIDE_BLACK; }
    function otherSide(side) { return side === SIDE_RED ? SIDE_BLACK : SIDE_RED; }
    function sideOf(piece) { return piece ? piece.charAt(0) : ""; }
    function typeOf(piece) { return piece ? piece.charAt(1) : ""; }
    function rcToIndex(row, col) { return row * COLS + col; }
    function indexToRC(index) { return { row: Math.floor(index / COLS), col: index % COLS }; }
    function inBoard(row, col) { return row >= 0 && row < ROWS && col >= 0 && col < COLS; }
    function inPalace(side, row, col) {
        if (col < 3 || col > 5) return false;
        return side === SIDE_RED ? (row >= 7 && row <= 9) : (row >= 0 && row <= 2);
    }
    function onOwnSide(side, row) {
        return side === SIDE_RED ? row >= 5 : row <= 4;
    }
    function crossedRiver(side, row) {
        return side === SIDE_RED ? row <= 4 : row >= 5;
    }
    function validIndex(index) {
        return typeof index === "number" && Math.floor(index) === index && index >= 0 && index < SIZE;
    }
    function isStateLike(state) {
        return !!state && Array.isArray(state.board) && state.board.length === SIZE && isSide(state.turn);
    }
    function moveError(message) {
        var error = new Error(message);
        error.code = "ILLEGAL_MOVE";
        return error;
    }
    function stateError(code, message) {
        var error = new Error(message);
        error.code = code;
        return error;
    }
    function validatePiece(piece) {
        if (piece === "" || piece === null || piece === undefined) return "";
        if (typeof piece !== "string" || piece.length !== 2) {
            throw new TypeError("无效棋子编码：" + String(piece));
        }
        if (!isSide(piece.charAt(0)) || TYPES.indexOf(piece.charAt(1)) === -1) {
            throw new TypeError("无效棋子编码：" + piece);
        }
        return piece;
    }

    /* --------------------------- 棋盘、位置键 --------------------------- */
    function createInitialBoard() {
        var board = [];
        for (var i = 0; i < SIZE; i++) board.push("");
        var backRank = ["R", "N", "B", "A", "K", "A", "B", "N", "R"];
        for (var c = 0; c < COLS; c++) {
            board[rcToIndex(0, c)] = "b" + backRank[c];
            board[rcToIndex(9, c)] = "r" + backRank[c];
        }
        board[rcToIndex(2, 1)] = "bC";
        board[rcToIndex(2, 7)] = "bC";
        board[rcToIndex(7, 1)] = "rC";
        board[rcToIndex(7, 7)] = "rC";
        for (var p = 0; p < COLS; p += 2) {
            board[rcToIndex(3, p)] = "bP";
            board[rcToIndex(6, p)] = "rP";
        }
        return board;
    }

    /**
     * 局面键 = 90 格固定宽度编码（空位 ".."，有子 "rK" 等）+ 行棋方。
     * 不含 moveCount / 上一步 / 走子历史里的其它信息：三次重复按“棋盘 + 轮到谁”认定。
     */
    function positionKeyFor(board, turn) {
        var out = "";
        for (var i = 0; i < SIZE; i++) {
            var piece = board[i];
            out += piece ? piece : "..";
        }
        return out + "|" + turn;
    }
    function positionKey(state) {
        if (!state || !Array.isArray(state.board)) throw new TypeError("positionKey 需要合法的 state");
        return positionKeyFor(state.board, state.turn);
    }

    /* --------------------------- 走子生成（伪合法） --------------------------- */
    function targetIsOpen(board, side, row, col) {
        if (!inBoard(row, col)) return false;
        var piece = board[rcToIndex(row, col)];
        return !piece || sideOf(piece) !== side;
    }

    /** 生成 from 位置棋子的伪合法着法（不含己方被将军过滤；用于攻击检测与合法着法前置）。 */
    function pseudoTargets(board, from) {
        var piece = board[from];
        if (!piece) return [];
        var side = sideOf(piece);
        var type = typeOf(piece);
        var rc = indexToRC(from);
        var row = rc.row, col = rc.col;
        var out = [];

        if (type === "R") {
            for (var rdir = 0; rdir < ORTHO.length; rdir++) {
                var dr = ORTHO[rdir][0], dc = ORTHO[rdir][1];
                var rr = row + dr, cc = col + dc;
                while (inBoard(rr, cc)) {
                    var rookAt = board[rcToIndex(rr, cc)];
                    if (!rookAt) {
                        out.push(rcToIndex(rr, cc));
                    } else {
                        if (sideOf(rookAt) !== side) out.push(rcToIndex(rr, cc));
                        break;
                    }
                    rr += dr;
                    cc += dc;
                }
            }
        } else if (type === "C") {
            for (var cdir = 0; cdir < ORTHO.length; cdir++) {
                var cdr = ORTHO[cdir][0], cdc = ORTHO[cdir][1];
                var cr = row + cdr, ccol = col + cdc;
                var screen = false;
                while (inBoard(cr, ccol)) {
                    var cannonAt = board[rcToIndex(cr, ccol)];
                    if (!screen) {
                        if (!cannonAt) {
                            out.push(rcToIndex(cr, ccol));
                        } else {
                            screen = true; // 第一枚子就是炮架（双方都可）
                        }
                    } else if (cannonAt) {
                        // 越过炮架后的第一枚子：敌子才可吃，己子/再远都停止
                        if (sideOf(cannonAt) !== side) out.push(rcToIndex(cr, ccol));
                        break;
                    }
                    cr += cdr;
                    ccol += cdc;
                }
            }
        } else if (type === "N") {
            for (var k = 0; k < KNIGHT.length; k++) {
                var tr = row + KNIGHT[k][0], tc = col + KNIGHT[k][1];
                if (!inBoard(tr, tc)) continue;
                var legR = row + KNIGHT[k][2], legC = col + KNIGHT[k][3];
                if (board[rcToIndex(legR, legC)]) continue; // 蹩马腿
                var knightAt = board[rcToIndex(tr, tc)];
                if (!knightAt || sideOf(knightAt) !== side) out.push(rcToIndex(tr, tc));
            }
        } else if (type === "B") {
            for (var b = 0; b < DIAG.length; b++) {
                var br = row + DIAG[b][0] * 2, bc = col + DIAG[b][1] * 2;
                if (!inBoard(br, bc)) continue;
                if (!onOwnSide(side, br)) continue; // 相/象不过河
                var eyeR = row + DIAG[b][0], eyeC = col + DIAG[b][1];
                if (board[rcToIndex(eyeR, eyeC)]) continue; // 塞象眼
                var bishopAt = board[rcToIndex(br, bc)];
                if (!bishopAt || sideOf(bishopAt) !== side) out.push(rcToIndex(br, bc));
            }
        } else if (type === "A") {
            for (var a = 0; a < DIAG.length; a++) {
                var ar = row + DIAG[a][0], ac = col + DIAG[a][1];
                if (!inPalace(side, ar, ac)) continue;
                var advisorAt = board[rcToIndex(ar, ac)];
                if (!advisorAt || sideOf(advisorAt) !== side) out.push(rcToIndex(ar, ac));
            }
        } else if (type === "K") {
            for (var kk = 0; kk < ORTHO.length; kk++) {
                var kr = row + ORTHO[kk][0], kc = col + ORTHO[kk][1];
                if (!inPalace(side, kr, kc)) continue;
                var kingAt = board[rcToIndex(kr, kc)];
                if (!kingAt || sideOf(kingAt) !== side) out.push(rcToIndex(kr, kc));
            }
            // 注：不把“隔空飞将吃对方将帅”生成为合法着法；照面属于被将军，只能解将，不能吃将。
        } else if (type === "P") {
            var forward = side === SIDE_RED ? -1 : 1;
            var pr = row + forward, pc = col;
            if (targetIsOpen(board, side, pr, pc)) out.push(rcToIndex(pr, pc));
            if (crossedRiver(side, row)) {
                for (var s = -1; s <= 1; s += 2) {
                    var sr = row, sc = col + s;
                    if (targetIsOpen(board, side, sr, sc)) out.push(rcToIndex(sr, sc));
                }
            }
        }
        // 去重并稳定排序（不同棋子的伪着法里不应重复，但排序让合法着法列表可预测）
        out.sort(function (x, y) { return x - y; });
        return out.filter(function (v, idx) { return idx === 0 || v !== out[idx - 1]; });
    }

    /* --------------------------- 将军 / 将帅照面 --------------------------- */
    function findKing(board, side) {
        var code = side + "K";
        for (var i = 0; i < SIZE; i++) if (board[i] === code) return i;
        return -1;
    }

    /** 两将帅是否同列且中间无子（true 即“照面 / 飞将”局面，不合法）。 */
    function kingFaceBoard(board) {
        var redKing = findKing(board, SIDE_RED), blackKing = findKing(board, SIDE_BLACK);
        if (redKing === -1 || blackKing === -1) return false;
        var rRed = indexToRC(redKing), rBlack = indexToRC(blackKing);
        if (rRed.col !== rBlack.col) return false;
        var top = Math.min(rRed.row, rBlack.row), bottom = Math.max(rRed.row, rBlack.row);
        for (var row = top + 1; row < bottom; row++) {
            if (board[rcToIndex(row, rRed.col)]) return false;
        }
        return true;
    }

    /**
     * 在某一棋盘上判断 side 是否被将军：
     *   · 对方任一棋子（含对方将/帅）的伪合法攻击覆盖己方帅/将所在格；
     *   · 将帅照面视为对方帅/将沿同列“飞将”攻击（中国象棋通行判定）。
     * 找不到 side 的帅/将时返回 false（残局/非法输入由调用方保证棋盘合法）。
     */
    function isInCheckBoard(board, side) {
        var kingIndex = findKing(board, side);
        if (kingIndex === -1) return false;
        if (kingFaceBoard(board)) return true;
        var enemy = otherSide(side);
        for (var i = 0; i < SIZE; i++) {
            var piece = board[i];
            if (!piece || sideOf(piece) !== enemy) continue;
            var moves = pseudoTargets(board, i);
            for (var m = 0; m < moves.length; m++) {
                if (moves[m] === kingIndex) return true;
            }
        }
        return false;
    }

    /* --------------------------- 合法着法（过滤送将） --------------------------- */
    /** 生成 side 在 from 棋子的全部合法目标；不检查回合与终局标志，只做棋盘级合法性过滤。 */
    function legalTargetsFrom(state, from, side) {
        var board = state.board;
        if (!validIndex(from)) return [];
        var piece = board[from];
        if (!piece || sideOf(piece) !== side) return [];
        var candidates = pseudoTargets(board, from);
        var legal = [];
        for (var i = 0; i < candidates.length; i++) {
            var to = candidates[i];
            var target = board[to];
            if (target && typeOf(target) === "K") continue; // 将帅不可作为被吃目标
            var nextBoard = board.slice();
            nextBoard[from] = "";
            nextBoard[to] = piece;
            if (!isInCheckBoard(nextBoard, side)) legal.push(to);
        }
        return legal;
    }

    function hasLegalMoveForSide(state, side) {
        if (!isStateLike(state) || !isSide(side)) return false;
        for (var i = 0; i < SIZE; i++) {
            var piece = state.board[i];
            if (piece && sideOf(piece) === side) {
                if (legalTargetsFrom(state, i, side).length > 0) return true;
            }
        }
        return false;
    }

    function collectLegalMovesForSide(state, side) {
        var moves = [];
        if (!isStateLike(state) || !isSide(side)) return moves;
        for (var from = 0; from < SIZE; from++) {
            var piece = state.board[from];
            if (!piece || sideOf(piece) !== side) continue;
            var targets = legalTargetsFrom(state, from, side);
            for (var t = 0; t < targets.length; t++) moves.push({ from: from, to: targets[t] });
        }
        return moves;
    }

    /* --------------------------- 局面判定 --------------------------- */
    /**
     * 当前局面的纯判定（不读取 status/result 缓存）：
     * 1) 无合法着法 → 被将军是将死，否则是困毙；二者均为该方负；
     * 2) 当前“棋盘 + 行棋方”已在 positionCounts 中累计达到 3 次 → 三次重复和棋；
     * 3) 否则对局继续。
     */
    function outcomeFor(state) {
        var side = state.turn;
        var check = isInCheckBoard(state.board, side);
        if (!hasLegalMoveForSide(state, side)) {
            return {
                status: "finished",
                winner: otherSide(side),
                reason: check ? "checkmate" : "stalemate"
            };
        }
        var key = positionKeyFor(state.board, side);
        var count = state.positionCounts ? Number(state.positionCounts[key]) : 0;
        if (isFinite(count) && count >= 3) {
            return { status: "finished", winner: null, reason: "threefold" };
        }
        return { status: "playing", winner: null, reason: null };
    }

    function result(state) {
        if (!isStateLike(state)) throw new TypeError("result 需要合法的 state");
        if (state.status === "finished" && state.result) {
            return {
                status: "finished",
                winner: state.result.winner === undefined ? null : state.result.winner,
                reason: state.result.reason || null
            };
        }
        return outcomeFor(state);
    }

    function isInCheck(state, side) {
        if (!isStateLike(state)) return false;
        var target = side === undefined ? state.turn : side;
        if (!isSide(target)) return false;
        return isInCheckBoard(state.board, target);
    }
    function kingFace(state) {
        if (!isStateLike(state)) return false;
        return kingFaceBoard(state.board);
    }
    function isCheckmate(state, side) {
        if (!isStateLike(state)) return false;
        var target = side === undefined ? state.turn : side;
        if (!isSide(target)) return false;
        return isInCheckBoard(state.board, target) && !hasLegalMoveForSide(state, target);
    }
    function isStalemate(state, side) {
        if (!isStateLike(state)) return false;
        var target = side === undefined ? state.turn : side;
        if (!isSide(target)) return false;
        return !isInCheckBoard(state.board, target) && !hasLegalMoveForSide(state, target);
    }

    /* --------------------------- 状态构造与走子 --------------------------- */
    function normalizePositionCounts(raw, board, turn) {
        var counts = {};
        if (raw && typeof raw === "object") {
            var keys = Object.keys(raw);
            for (var i = 0; i < keys.length; i++) {
                var n = Number(raw[keys[i]]);
                if (isFinite(n) && n >= 0) counts[keys[i]] = Math.floor(n);
            }
        }
        var currentKey = positionKeyFor(board, turn);
        if (!counts[currentKey] || counts[currentKey] < 1) counts[currentKey] = 1;
        return counts;
    }

    /**
     * 构造状态（测试、联机房间恢复/重放、残局题使用）。board 必须是 90 格字符串数组；
     * 构造后会立即按 outcomeFor 评估一次：若当前已无合法着法或已达三次重复，status 直接为
     * "finished" 并带 result。若需要“接近将死但尚未结束”的局面，请给能走棋一方 turn。
     */
    function createState(options) {
        options = options || {};
        if (!Array.isArray(options.board) || options.board.length !== SIZE) {
            throw new TypeError("createState 需要长度 90 的 board 数组");
        }
        var board = [];
        for (var i = 0; i < SIZE; i++) board.push(validatePiece(options.board[i]));
        var turn = options.turn === undefined ? SIDE_RED : options.turn;
        if (!isSide(turn)) throw new TypeError("turn 只能是 \"r\" 或 \"b\"");
        var moveCount = Number(options.moveCount);
        if (!isFinite(moveCount) || moveCount < 0) moveCount = 0;
        var state = {
            board: board,
            turn: turn,
            status: "playing",
            result: null,
            lastMove: options.lastMove ? {
                from: options.lastMove.from,
                to: options.lastMove.to,
                piece: options.lastMove.piece,
                captured: options.lastMove.captured === undefined ? null : options.lastMove.captured,
                check: !!options.lastMove.check
            } : null,
            moveCount: Math.floor(moveCount),
            positionCounts: normalizePositionCounts(options.positionCounts, board, turn)
        };
        var outcome = outcomeFor(state);
        state.status = outcome.status;
        state.result = outcome.status === "finished" ? { winner: outcome.winner, reason: outcome.reason } : null;
        return state;
    }

    function createInitialState() {
        var state = createState({ board: createInitialBoard(), turn: SIDE_RED });
        return state;
    }

    function isLegalMove(state, from, to) {
        if (!isStateLike(state) || state.status === "finished") return false;
        if (!validIndex(from) || !validIndex(to) || from === to) return false;
        var piece = state.board[from];
        if (!piece || sideOf(piece) !== state.turn) return false;
        var target = state.board[to];
        if (target && sideOf(target) === state.turn) return false;
        return legalTargetsFrom(state, from, state.turn).indexOf(to) !== -1;
    }

    function legalMoves(state, from) {
        if (!isStateLike(state) || state.status === "finished") return [];
        if (!validIndex(from)) return [];
        return legalTargetsFrom(state, from, state.turn);
    }

    function allLegalMoves(state, side) {
        if (!isStateLike(state) || state.status === "finished") return [];
        var target = side === undefined ? state.turn : side;
        if (!isSide(target)) return [];
        return collectLegalMovesForSide(state, target);
    }

    /**
     * 走一步棋：返回全新状态，不改入参。
     * 全部非法输入（含终局后走子、非行棋方走子、送将、送将帅照面、蹩马腿等）都抛
     * Error 且 err.code === "ILLEGAL_MOVE"。
     * 落子后依次：更新次数 → 判将死/困毙 → 判三次重复 → 写 lastMove.check。
     */
    function applyMove(state, from, to) {
        if (!isStateLike(state)) throw moveError("无效的棋局状态");
        if (state.status === "finished") throw moveError("对局已经结束，不能继续走子");
        if (!validIndex(from) || !validIndex(to) || from === to) throw moveError("起点或终点不合法");
        var piece = state.board[from];
        if (!piece) throw moveError("起点没有棋子");
        if (sideOf(piece) !== state.turn) throw moveError("现在不是该方的回合");
        var target = state.board[to];
        if (target && sideOf(target) === state.turn) throw moveError("不能吃自己的棋子");
        if (target && typeOf(target) === "K") throw moveError("不能直接吃掉将帅");
        if (legalTargetsFrom(state, from, state.turn).indexOf(to) === -1) {
            throw moveError("这步棋不合法：" + from + " → " + to);
        }

        var captured = target || null;
        var nextBoard = state.board.slice();
        nextBoard[from] = "";
        nextBoard[to] = piece;
        var nextTurn = otherSide(state.turn);
        var counts = {};
        var oldCounts = state.positionCounts || {};
        var oldKeys = Object.keys(oldCounts);
        for (var i = 0; i < oldKeys.length; i++) counts[oldKeys[i]] = oldCounts[oldKeys[i]];
        var next = {
            board: nextBoard,
            turn: nextTurn,
            status: "playing",
            result: null,
            lastMove: { from: from, to: to, piece: piece, captured: captured, check: false },
            moveCount: (Number(state.moveCount) || 0) + 1,
            positionCounts: counts
        };
        var key = positionKeyFor(nextBoard, nextTurn);
        counts[key] = (Number(counts[key]) || 0) + 1;

        // 落子后是否被将军（也将用于 lastMove.check；终局时仍可读取）
        next.lastMove.check = isInCheckBoard(nextBoard, nextTurn);
        var outcome = outcomeFor(next);
        if (outcome.status === "finished") {
            next.status = "finished";
            next.result = { winner: outcome.winner, reason: outcome.reason };
        } else {
            next.status = "playing";
            next.result = null;
        }
        return next;
    }

    /* --------------------------- 认输 / 和棋 --------------------------- */
    function resign(state, side) {
        if (!isStateLike(state)) throw stateError("INVALID_STATE", "resign 需要合法的 state");
        if (state.status === "finished") throw stateError("GAME_OVER", "对局已经结束");
        if (!isSide(side)) throw stateError("INVALID_SIDE", "认输方只能是 \"r\" 或 \"b\"");
        var next = {};
        var keys = Object.keys(state);
        for (var i = 0; i < keys.length; i++) next[keys[i]] = state[keys[i]];
        next.status = "finished";
        next.result = { winner: otherSide(side), reason: "resign" };
        return next;
    }

    function agreeDraw(state) {
        if (!isStateLike(state)) throw stateError("INVALID_STATE", "agreeDraw 需要合法的 state");
        if (state.status === "finished") throw stateError("GAME_OVER", "对局已经结束");
        var next = {};
        var keys = Object.keys(state);
        for (var i = 0; i < keys.length; i++) next[keys[i]] = state[keys[i]];
        next.status = "finished";
        next.result = { winner: null, reason: "agreement" };
        return next;
    }

    /* --------------------------- 公开视图 --------------------------- */
    /**
     * 可 JSON.stringify 后直接下发给客户端/写入房间的公开状态；隐藏 positionCounts。
     * inCheck 始终表示“当前行棋方是否被将军”；终局时 legalMoves 为 []。
     */
    function publicView(state) {
        if (!isStateLike(state)) throw stateError("INVALID_STATE", "publicView 需要合法的 state");
        var outcome = result(state);
        var playing = outcome.status === "playing";
        return {
            board: state.board.slice(),
            turn: state.turn,
            status: outcome.status,
            result: playing ? null : {
                winner: outcome.winner === undefined ? null : outcome.winner,
                reason: outcome.reason
            },
            lastMove: state.lastMove ? {
                from: state.lastMove.from,
                to: state.lastMove.to,
                piece: state.lastMove.piece,
                captured: state.lastMove.captured === undefined ? null : state.lastMove.captured,
                check: !!state.lastMove.check
            } : null,
            moveCount: Number(state.moveCount) || 0,
            inCheck: isInCheckBoard(state.board, state.turn),
            legalMoves: playing ? collectLegalMovesForSide(state, state.turn) : []
        };
    }

    /* --------------------------- 导出 --------------------------- */
    return {
        // 常量
        SIDE_RED: SIDE_RED,
        SIDE_BLACK: SIDE_BLACK,
        SIDES: SIDES,
        TYPES: TYPES,
        BOARD_ROWS: ROWS,
        BOARD_COLS: COLS,
        BOARD_SIZE: SIZE,
        // 构造与走子
        createInitialState: createInitialState,
        createInitialBoard: createInitialBoard,
        createState: createState,
        isLegalMove: isLegalMove,
        legalMoves: legalMoves,
        allLegalMoves: allLegalMoves,
        applyMove: applyMove,
        // 判定
        isInCheck: isInCheck,
        kingFace: kingFace,
        isCheckmate: isCheckmate,
        isStalemate: isStalemate,
        result: result,
        // 认输、和棋、公开视图
        resign: resign,
        agreeDraw: agreeDraw,
        publicView: publicView,
        // 小工具
        positionKey: positionKey,
        positionKeyFor: positionKeyFor,
        otherSide: otherSide,
        indexToRC: indexToRC,
        rcToIndex: rcToIndex,
        sideOf: sideOf,
        typeOf: typeOf
    };
});
