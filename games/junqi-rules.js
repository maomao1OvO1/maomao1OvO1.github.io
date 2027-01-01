/*
 * games/junqi-rules.js：军旗/陆战棋（经典二人 25 子暗棋）纯规则模块。
 * 被 games/junqi.html 用 <script src="junqi-rules.js?v=1"> 加载，挂到 window.JunqiRules；Node 用 require() 取同一对象，供 games/test/junqi-rules.test.cjs 不联网回归，也可被联机服务端/房间适配器直接复用。
 * 无 DOM、无随机副作用（布阵随机由可注入的 rng 驱动）、state 可 JSON 序列化；只负责棋盘、棋子、规则与视野脱敏，不负责页面/音效/统计。
 * 棋盘 12 行 × 5 列（pos = row*5+col，row 0..5 属 seat 2，row 6..11 属 seat 1），每方 25 子、5 行营、2 大本营；铁路、行营八方向、山界等细则见函数注释与页面规则弹窗。
 * 接口：createGame({rng, open})、createState(...)、legalMoves、isLegalMove、applyMove、tryApplyMove、resign、battleResult、publicView，以及布局常量/坐标辅助（ROWS、COLS、SIZE、SEATS、VERSION、TYPES、PIECE_TYPES、RANKS、ROSTER、SEAT_NAMES、CAMPS、HQS、RAIL_CELLS、RAIL_EDGES、ROAD_EDGES 等）。
 * 暗棋脱敏：state 始终是全信息权威数据；发送给玩家前必须调 publicView(state, seat)（自己的子完整，对手未公开的子为 {id, seat, hidden:true}）；state.open 为明棋练习或终局时全亮，seat 为 0 按观战全部隐藏。
 * 普通走子不记录被移动棋子的 type，碰子后幸存的棋子 revealed=true；applyMove / legalMoves 的错误文案不得包含对方棋子身份。
 * 胜负：夺旗、对方无合法着法、认输；不判和棋，也不采用 31 步无碰子/亮旗/翻棋/四国等赛事细则（差异写在页面规则弹窗）。
 * 修改：改规则同步 games/test/junqi-rules.test.cjs 与页面规则弹窗；不要把权威 state 或未脱敏视图发给客户端；改变行为时按站点流程同步引用页 ?v= 与 sw.js 的 CACHE_NAME。
 */
(function (root, factory) {
    "use strict";
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.JunqiRules = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    var VERSION = 1;
    var ROWS = 12;
    var COLS = 5;
    var SIZE = ROWS * COLS;
    var SEATS = [1, 2];
    var PLAYING = "playing";
    var WON = "won";

    // 座位 1 在下方（先手、莓红方）；座位 2 在上方（青绿方）。仅作展示用名称，规则不依赖颜色。
    var SEAT_NAMES = { 1: "莓红方", 2: "青绿方" };

    // 棋子类型 → 中文名 / 军衔序 / 种类。rank 只对 9 个可比较军衔有意义（炸弹/地雷/军旗特殊）。
    var TYPES = {
        commander: { name: "司令", rank: 9, kind: "rank" },
        army: { name: "军长", rank: 8, kind: "rank" },
        division: { name: "师长", rank: 7, kind: "rank" },
        brigade: { name: "旅长", rank: 6, kind: "rank" },
        regiment: { name: "团长", rank: 5, kind: "rank" },
        battalion: { name: "营长", rank: 4, kind: "rank" },
        company: { name: "连长", rank: 3, kind: "rank" },
        platoon: { name: "排长", rank: 2, kind: "rank" },
        engineer: { name: "工兵", rank: 1, kind: "rank" },
        bomb: { name: "炸弹", rank: 0, kind: "special" },
        mine: { name: "地雷", rank: 0, kind: "special" },
        flag: { name: "军旗", rank: 0, kind: "special" }
    };
    var PIECE_TYPES = Object.keys(TYPES);
    var RANKS = {};
    PIECE_TYPES.forEach(function (t) { RANKS[t] = TYPES[t].rank; });

    // 通行 25 子编制：合计 1+1+2+2+2+2+3+3+3+3+2+1 = 25。
    var ROSTER = [
        { type: "flag", count: 1 },
        { type: "commander", count: 1 },
        { type: "army", count: 1 },
        { type: "division", count: 2 },
        { type: "brigade", count: 2 },
        { type: "regiment", count: 2 },
        { type: "battalion", count: 2 },
        { type: "company", count: 3 },
        { type: "platoon", count: 3 },
        { type: "engineer", count: 3 },
        { type: "bomb", count: 2 },
        { type: "mine", count: 3 }
    ];

    /* ------------------------------------------------------------------ */
    /* 基础工具                                                            */
    /* ------------------------------------------------------------------ */
    function isSeat(seat) { return seat === 1 || seat === 2; }
    function otherSeat(seat) { return seat === 1 ? 2 : 1; }
    function rowOf(pos) { return Math.floor(pos / COLS); }
    function colOf(pos) { return pos % COLS; }
    function posOf(row, col) { return row * COLS + col; }
    function inBoard(row, col) { return row >= 0 && row < ROWS && col >= 0 && col < COLS; }
    function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
    function ruleError(code, message) {
        var err = new Error(message || code);
        err.code = code;
        return err;
    }
    function isPlainObject(v) { return !!v && typeof v === "object" && !Array.isArray(v); }

    /** 可注入的确定性随机源（测试/复现用，不用于线上真实对局）。 */
    function createSeededRng(seed) {
        var a = (Number(seed) || 0) >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) | 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    /** 从 rng 取 [0, n) 的整数；对 rng 返回 1、非数字等异常值也保持有界。 */
    function randomInt(rng, n) {
        var v = Number(rng());
        if (!isFinite(v)) v = 0;
        v = v - Math.floor(v); // 只使用小数部分，Math.random 在 [0,1) 时等价
        var i = Math.floor(v * n);
        if (i >= n) i = n - 1;
        if (i < 0) i = 0;
        return i;
    }
    function shuffled(rng, list) {
        var out = list.slice();
        for (var i = out.length - 1; i > 0; i--) {
            var j = randomInt(rng, i + 1);
            var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
        }
        return out;
    }
    function pickOne(rng, list) { return list[randomInt(rng, list.length)]; }

    /* ------------------------------------------------------------------ */
    /* 棋盘拓扑（规则、测试、页面自绘棋盘共用同一份）                       */
    /* ------------------------------------------------------------------ */
    // 靠边第 3/4/5 行的行营位置（seat 1 在下方 row 7/8/9；seat 2 在上方 row 2/3/4）。
    var CAMPS = [11, 13, 17, 21, 23, 36, 38, 42, 46, 48];
    // 端线第 2、4 列：seat 2 的 (0,1)(0,3)，seat 1 的 (11,1)(11,3)。
    var HQS = [1, 3, 56, 58];

    function isCamp(pos) { return CAMPS.indexOf(pos) >= 0; }
    function isHQ(pos) { return HQS.indexOf(pos) >= 0; }
    function buildRailCells() {
        var set = {};
        [1, 5, 6, 10].forEach(function (row) {
            for (var c = 0; c < COLS; c++) set[posOf(row, c)] = true;
        });
        [0, COLS - 1].forEach(function (col) {
            for (var r = 1; r <= 10; r++) set[posOf(r, col)] = true;
        });
        set[posOf(5, 2)] = true; // 中线两条前线之间的小段铁路（两端与前线横向铁路相连）
        set[posOf(6, 2)] = true;
        return set;
    }
    var RAIL_SET = buildRailCells();
    var RAIL_CELLS = Object.keys(RAIL_SET).map(Number).sort(function (a, b) { return a - b; });
    function isRail(pos) { return !!RAIL_SET[pos]; }

    /** 铁路边：两格相邻且属于同一条铁路（用于直行/画铁路线）。 */
    function isRailEdge(a, b) {
        if (!isRail(a) || !isRail(b)) return false;
        var ar = rowOf(a), ac = colOf(a), br = rowOf(b), bc = colOf(b);
        if (ar === br) {
            // 横向铁路只在 row 1/5/6/10 上连续
            return (ar === 1 || ar === 5 || ar === 6 || ar === 10) && Math.abs(ac - bc) === 1;
        }
        if (ac === bc) {
            var lo = Math.min(ar, br), hi = Math.max(ar, br);
            if (hi - lo !== 1) return false;
            if ((ac === 0 || ac === COLS - 1) && lo >= 1 && hi <= 10) return true;
            if (ac === 2 && lo === 5 && hi === 6) return true;
        }
        return false;
    }

    var _railEdgesCache = null;
    var _roadEdgesCache = null;
    var _railNeighborsCache = null;
    var _roadNeighborsCache = null;

    function railEdges() {
        if (!_railEdgesCache) {
            var list = [];
            for (var a = 0; a < SIZE; a++) {
                if (!isRail(a)) continue;
                for (var b = a + 1; b < SIZE; b++) {
                    if (isRailEdge(a, b)) list.push([a, b]);
                }
            }
            _railEdgesCache = list;
        }
        return clone(_railEdgesCache);
    }

    /** 公路边：横竖相邻（山界 row5-row6 的 col1/3 除外）+ 行营与周围八格（含斜线）。 */
    function buildRoadEdges() {
        var seen = {};
        var list = [];
        function add(a, b) {
            if (a > b) { var t = a; a = b; b = t; }
            var key = a + "-" + b;
            if (!seen[key]) { seen[key] = true; list.push([a, b]); }
        }
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) {
                var pos = posOf(r, c);
                // 横向相邻总是公路相通（包括铁路并行的点）
                if (c + 1 < COLS) add(pos, posOf(r, c + 1));
                // 纵向相邻：跨两半场（row5-row6）只有第 1/3/5 列（col 0/2/4）可通；其余是山界
                if (r + 1 < ROWS) {
                    var crossing = (r === 5);
                    if (!crossing || c === 0 || c === 2 || c === 4) add(pos, posOf(r + 1, c));
                }
            }
        }
        // 行营的斜线（八方向）：上面已包含横竖，这里只补斜向。
        CAMPS.forEach(function (pos) {
            var r = rowOf(pos), c = colOf(pos);
            for (var dr = -1; dr <= 1; dr++) {
                for (var dc = -1; dc <= 1; dc++) {
                    if (!dr && !dc) continue;
                    if (Math.abs(dr) !== Math.abs(dc)) continue; // 只补斜线
                    if (!inBoard(r + dr, c + dc)) continue;
                    add(pos, posOf(r + dr, c + dc));
                }
            }
        });
        list.sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; });
        return list;
    }

    function railNeighbors(pos) {
        if (!_railNeighborsCache) {
            _railNeighborsCache = {};
            railEdges().forEach(function (edge) {
                ( _railNeighborsCache[edge[0]] = _railNeighborsCache[edge[0]] || [] ).push(edge[1]);
                ( _railNeighborsCache[edge[1]] = _railNeighborsCache[edge[1]] || [] ).push(edge[0]);
            });
            Object.keys(_railNeighborsCache).forEach(function (k) { _railNeighborsCache[k].sort(function (a, b) { return a - b; }); });
        }
        return (_railNeighborsCache[pos] || []).slice();
    }
    function railEdgesForCheck() {
        if (!_railEdgesCache) return railEdges();
        return _railEdgesCache;
    }
    function hasRailEdge(a, b) {
        var list = railEdgesForCheck();
        for (var i = 0; i < list.length; i++) {
            if ((list[i][0] === a && list[i][1] === b) || (list[i][0] === b && list[i][1] === a)) return true;
        }
        return false;
    }
    function roadNeighbors(pos) {
        if (!_roadNeighborsCache) {
            if (!_roadEdgesCache) _roadEdgesCache = buildRoadEdges();
            _roadNeighborsCache = {};
            _roadEdgesCache.forEach(function (edge) {
                ( _roadNeighborsCache[edge[0]] = _roadNeighborsCache[edge[0]] || [] ).push(edge[1]);
                ( _roadNeighborsCache[edge[1]] = _roadNeighborsCache[edge[1]] || [] ).push(edge[0]);
            });
            Object.keys(_roadNeighborsCache).forEach(function (k) { _roadNeighborsCache[k].sort(function (a, b) { return a - b; }); });
        }
        return (_roadNeighborsCache[pos] || []).slice();
    }
    function roadEdges() {
        if (!_roadEdgesCache) _roadEdgesCache = buildRoadEdges();
        return clone(_roadEdgesCache);
    }

    function frontRow(seat) { return seat === 1 ? 6 : 5; }
    /** 己方最后两排（地雷只能放在这里）：seat 1 是 row 10/11，seat 2 是 row 0/1。 */
    function backRows(seat) { return seat === 1 ? [10, 11] : [0, 1]; }
    function homeCells(seat) {
        var list = [];
        var rows = seat === 1 ? [6, 7, 8, 9, 10, 11] : [0, 1, 2, 3, 4, 5];
        rows.forEach(function (r) {
            for (var c = 0; c < COLS; c++) list.push(posOf(r, c));
        });
        return list;
    }
    /** 可布子点：己方 6×5 半场去掉 5 个行营后余 25 点（23 兵站 + 2 大本营）。 */
    function deployableCells(seat) {
        return homeCells(seat).filter(function (pos) { return !isCamp(pos); });
    }

    /* ------------------------------------------------------------------ */
    /* 布阵                                                                */
    /* ------------------------------------------------------------------ */
    /** 生成每方 25 子编制（flag/bomb/mine 也各按数量放入池子）。 */
    function fullRoster() {
        var list = [];
        ROSTER.forEach(function (entry) {
            for (var i = 0; i < entry.count; i++) list.push(entry.type);
        });
        return list;
    }

    /**
     * 为一方随机布置 25 子：
     *   1) 军旗随机放到两个大本营之一；
     *   2) 地雷从“最后两排”的剩余可布子点里随机取 3 个（另一个大本营可以放雷）；
     *   3) 炸弹从“不是第一排、不是大本营、没被占用”的点里随机取 2 个；
     *   4) 余下 19 枚军衔子（司令…工兵，含 2 个师长）洗匀放入余下 19 个可布子点。
     */
    function placeSeat(rng, board, seat) {
        var spots = deployableCells(seat);
        var hqs = spots.filter(isHQ);
        var flagPos = pickOne(rng, hqs);
        var minePool = spots.filter(function (pos) {
            return backRows(seat).indexOf(rowOf(pos)) >= 0 && pos !== flagPos;
        });
        var mines = shuffled(rng, minePool).slice(0, 3);
        var used = {};
        used[flagPos] = true;
        mines.forEach(function (pos) { used[pos] = true; });

        var bombPool = spots.filter(function (pos) {
            return !used[pos] && rowOf(pos) !== frontRow(seat) && !isHQ(pos);
        });
        var bombs = shuffled(rng, bombPool).slice(0, 2);
        bombs.forEach(function (pos) { used[pos] = true; });

        var restSlots = shuffled(rng, spots.filter(function (pos) { return !used[pos]; }));
        var restTypes = fullRoster().filter(function (type) {
            return type !== "flag" && type !== "mine" && type !== "bomb";
        });
        var restPieces = shuffled(rng, restTypes);
        if (restSlots.length !== restPieces.length) {
            // 内部一致性保护：若有人改坏了 ROSTER/布阵约束，这里立即暴露而不是悄悄少子。
            throw ruleError("SETUP_ERROR", "布阵槽位与棋子数量不一致：" + restSlots.length + " vs " + restPieces.length);
        }

        board[flagPos] = { id: null, seat: seat, type: "flag", revealed: false };
        mines.forEach(function (pos) { board[pos] = { id: null, seat: seat, type: "mine", revealed: false }; });
        bombs.forEach(function (pos) { board[pos] = { id: null, seat: seat, type: "bomb", revealed: false }; });
        for (var i = 0; i < restSlots.length; i++) {
            board[restSlots[i]] = { id: null, seat: seat, type: restPieces[i], revealed: false };
        }
    }

    /** 按棋盘顺序赋予不透明 id（p1..p50），id 不编码类型/座位/军衔。 */
    function assignIds(board) {
        var n = 0;
        for (var pos = 0; pos < SIZE; pos++) {
            if (board[pos]) board[pos].id = "p" + (++n);
        }
        return board;
    }

    function makeState(board, opts) {
        opts = opts || {};
        var state = {
            version: VERSION,
            board: board,
            turn: opts.turn === 2 ? 2 : 1,
            status: opts.status === WON ? WON : PLAYING,
            winner: opts.winner === 1 || opts.winner === 2 ? opts.winner : 0,
            winReason: typeof opts.winReason === "string" ? opts.winReason : "",
            open: !!opts.open,
            moveCount: typeof opts.moveCount === "number" && opts.moveCount >= 0
                ? opts.moveCount
                : (Array.isArray(opts.moves) ? opts.moves.length : 0),
            moves: Array.isArray(opts.moves) ? clone(opts.moves) : [],
            lastMove: opts.lastMove ? clone(opts.lastMove) : null,
            lastBattle: opts.lastBattle ? clone(opts.lastBattle) : null
        };
        return state;
    }

    /**
     * 随机开始一局（两方各 25 子）。
     * @param {{rng?:Function, open?:boolean}} [opts] rng 返回 [0,1)；open=true 为明棋练习。
     */
    function createGame(opts) {
        opts = opts || {};
        var rng = typeof opts.rng === "function" ? opts.rng : Math.random;
        var board = new Array(SIZE).fill(null);
        placeSeat(rng, board, 1);
        placeSeat(rng, board, 2);
        assignIds(board);
        return makeState(board, { turn: 1, open: !!opts.open });
    }

    /**
     * 构造自定义局面（测试/页面调试/服务端恢复辅助）。
     * 不要求 25 子齐全，也不自动判“无子可动”；applyMove 之后才按规则继续判负。
     * 传入的棋子 id 会被忽略，统一按棋盘顺序重排为 p1..，保证 id 不携带身份信息。
     * @param {{pieces:Array<{seat:1|2,type:string,pos:number,revealed?:boolean}>, turn?:number,
     *          open?:boolean, status?:string, winner?:number, winReason?:string,
     *          moves?:Array, lastMove?:object, lastBattle?:object}} opts
     */
    function createState(opts) {
        if (!isPlainObject(opts)) throw ruleError("BAD_STATE", "createState 需要配置对象");
        var board = new Array(SIZE).fill(null);
        (opts.pieces || []).forEach(function (item) {
            if (!isPlainObject(item) || !TYPES[item.type]) throw ruleError("BAD_STATE", "未知棋子类型：" + (item && item.type));
            if (!isSeat(item.seat)) throw ruleError("BAD_STATE", "seat 只能是 1 或 2");
            if (!Number.isInteger(item.pos) || item.pos < 0 || item.pos >= SIZE) throw ruleError("BAD_STATE", "pos 超出棋盘：" + item.pos);
            if (board[item.pos]) throw ruleError("BAD_STATE", "同一位置不能放两枚棋子：" + item.pos);
            board[item.pos] = { id: null, seat: item.seat, type: item.type, revealed: !!item.revealed };
        });
        assignIds(board);
        return makeState(board, opts);
    }

    /* ------------------------------------------------------------------ */
    /* 合法着法                                                            */
    /* ------------------------------------------------------------------ */
    /** 单枚棋子的目的地集合（升序去重）。board 是权威 board；此函数不读取对手类型。 */
    function pieceDestinations(board, from) {
        var piece = board[from];
        if (!piece) return [];
        // 军旗/地雷不可动；大本营（无论己方还是进入的）里的棋子不可再动
        if (piece.type === "flag" || piece.type === "mine") return [];
        if (isHQ(from)) return [];

        var dests = [];
        var seen = {};
        function addDest(pos) {
            if (pos === from || seen[pos]) return;
            seen[pos] = true;
            dests.push(pos);
        }

        // 1) 铁路移动（只有起点在铁路上才可沿铁路滑行）
        if (isRail(from)) {
            if (piece.type === "engineer") {
                // 工兵：沿铁路网 BFS，可连续拐弯；不能穿子；敌子可吃但不可穿过
                var queue = [from];
                var visited = {};
                visited[from] = true;
                while (queue.length) {
                    var cur = queue.shift();
                    var neighbors = railNeighbors(cur);
                    for (var i = 0; i < neighbors.length; i++) {
                        var np = neighbors[i];
                        var cell = board[np];
                        if (!cell) {
                            if (!visited[np]) {
                                visited[np] = true;
                                addDest(np);
                                queue.push(np);
                            }
                        } else if (cell.seat !== piece.seat) {
                            addDest(np); // 敌子占住的铁路点可以吃，但不能继续穿过
                        }
                        // 己方棋子挡住去路：不加目的地，也不入队
                    }
                }
            } else {
                // 其他棋子：只沿同一行/同一列在铁路上直行任意格，不可拐弯、不可越子
                var directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
                for (var d = 0; d < directions.length; d++) {
                    var dr = directions[d][0], dc = directions[d][1];
                    var prev = from;
                    while (true) {
                        var r = rowOf(prev) + dr, c = colOf(prev) + dc;
                        if (!inBoard(r, c)) break;
                        var next = posOf(r, c);
                        if (!isRail(next) || !hasRailEdge(prev, next)) break;
                        var target = board[next];
                        if (!target) {
                            addDest(next);
                            prev = next;
                            continue;
                        }
                        if (target.seat !== piece.seat) addDest(next);
                        break;
                    }
                }
            }
        }

        // 2) 公路一步（行营有八方向斜线；铁路点也保留与普通公路相邻的一步）
        var road = roadNeighbors(from);
        for (var k = 0; k < road.length; k++) {
            var to = road[k];
            var cell2 = board[to];
            if (!cell2) addDest(to);
            else if (cell2.seat !== piece.seat && !isCamp(to)) addDest(to); // 行营内棋子不可被吃
        }

        dests.sort(function (a, b) { return a - b; });
        return dests;
    }

    function generateMoves(board, turn) {
        var out = [];
        for (var pos = 0; pos < SIZE; pos++) {
            var piece = board[pos];
            if (!piece || piece.seat !== turn) continue;
            var dests = pieceDestinations(board, pos);
            for (var i = 0; i < dests.length; i++) {
                out.push({ from: pos, to: dests[i], seat: turn, pieceId: piece.id, type: piece.type });
            }
        }
        return out;
    }

    /** 合法着法列表；seat 缺省为当前行动方。终局/非行动方返回 []。 */
    function legalMoves(state, seat) {
        if (!state || !Array.isArray(state.board) || state.status !== PLAYING) return [];
        if (seat == null) seat = state.turn;
        if (!isSeat(seat) || seat !== state.turn) return [];
        return generateMoves(state.board, state.turn);
    }

    function isLegalMove(state, from, to) {
        if (!Number.isInteger(from) || !Number.isInteger(to)) return false;
        var moves = legalMoves(state, state && state.turn);
        for (var i = 0; i < moves.length; i++) {
            if (moves[i].from === from && moves[i].to === to) return true;
        }
        return false;
    }

    /* ------------------------------------------------------------------ */
    /* 碰子判定                                                            */
    /* ------------------------------------------------------------------ */
    /**
     * 纯碰子判定（不移动、不改变 state）。
     * @returns {{outcome:"attacker"|"defender"|"both", flagCaptured:boolean}}
     *   attacker = 防守方消失、进攻方存活；defender = 进攻方消失、防守方存活；
     *   both = 双方都消失（炸弹 / 同级 / 炸弹碰军旗）。
     */
    function battleResult(attackerType, defenderType) {
        if (!TYPES[attackerType] || !TYPES[defenderType]) {
            throw ruleError("BAD_MOVE", "未知棋子类型");
        }
        // 军旗：被任何棋子碰到即被夺；炸弹碰旗双方消失但夺旗依然成立
        if (defenderType === "flag") {
            return { outcome: attackerType === "bomb" ? "both" : "attacker", flagCaptured: true };
        }
        // 炸弹：与任何棋子相遇双方同归于尽（包括地雷；军旗在前一条已处理）
        if (attackerType === "bomb" || defenderType === "bomb") {
            return { outcome: "both", flagCaptured: false };
        }
        // 地雷：工兵可挖（雷亡工兵活）；其他棋子碰雷，进攻方亡、雷留在原地
        if (defenderType === "mine") {
            if (attackerType === "engineer") return { outcome: "attacker", flagCaptured: false };
            return { outcome: "defender", flagCaptured: false };
        }
        // 军旗/地雷不可能作为进攻方（合法着法已排除）；这里防御性拒绝
        if (attackerType === "flag" || attackerType === "mine") {
            throw ruleError("BAD_MOVE", "军旗和地雷不能移动");
        }
        var ra = TYPES[attackerType].rank;
        var rd = TYPES[defenderType].rank;
        if (ra > rd) return { outcome: "attacker", flagCaptured: false };
        if (ra < rd) return { outcome: "defender", flagCaptured: false };
        return { outcome: "both", flagCaptured: false };
    }

    /* ------------------------------------------------------------------ */
    /* 走子                                                                */
    /* ------------------------------------------------------------------ */
    /**
     * 执行一步并返回新 state（不修改入参）。非法动作抛出带 code 的 Error：
     *   BAD_MOVE（参数形状/坐标不对）、GAME_OVER、NOT_YOUR_TURN、ILLEGAL_MOVE。
     * move 形状：{from, to}，可选 seat（若给出必须等于 state.turn）。
     */
    function applyMove(state, move) {
        if (!state || !Array.isArray(state.board) || state.status !== PLAYING) {
            throw ruleError("GAME_OVER", "对局已结束");
        }
        if (!isPlainObject(move)) throw ruleError("BAD_MOVE", "着法必须是对象");
        if (move.seat != null && !isSeat(move.seat)) throw ruleError("BAD_MOVE", "seat 只能是 1 或 2");
        if (move.seat != null && move.seat !== state.turn) throw ruleError("NOT_YOUR_TURN", "还没轮到这一方");
        if (!Number.isInteger(move.from) || !Number.isInteger(move.to) ||
            move.from < 0 || move.from >= SIZE || move.to < 0 || move.to >= SIZE) {
            throw ruleError("BAD_MOVE", "from/to 必须是棋盘坐标 0.." + (SIZE - 1));
        }
        var from = move.from, to = move.to;
        var board0 = state.board;
        var attacker0 = board0[from];
        if (!attacker0) throw ruleError("ILLEGAL_MOVE", "起点没有棋子");
        if (attacker0.seat !== state.turn) throw ruleError("ILLEGAL_MOVE", "只能移动当前行动方的棋子");
        if (attacker0.type === "flag" || attacker0.type === "mine") throw ruleError("ILLEGAL_MOVE", "军旗和地雷不能移动");
        if (isHQ(from)) throw ruleError("ILLEGAL_MOVE", "大本营内的棋子不能再移动");
        if (from === to) throw ruleError("ILLEGAL_MOVE", "原地不动不是合法着法");

        var dests = pieceDestinations(board0, from);
        if (dests.indexOf(to) < 0) {
            var target0 = board0[to];
            if (target0 && target0.seat === attacker0.seat) throw ruleError("ILLEGAL_MOVE", "不能吃自己的棋子");
            if (target0 && target0.seat !== attacker0.seat && isCamp(to)) throw ruleError("ILLEGAL_MOVE", "行营中的棋子不可被吃");
            throw ruleError("ILLEGAL_MOVE", "棋子不能这样走：公路一步；铁路按直线（工兵可拐弯）；不能越子");
        }

        // 复制棋盘与全部棋子，保证不可变
        var board = board0.map(function (piece) { return piece ? {
            id: piece.id, seat: piece.seat, type: piece.type, revealed: !!piece.revealed
        } : null; });
        var attacker = board[from];
        var defender = board[to];
        board[from] = null;

        var battle = null;
        var last = {
            from: from, to: to, seat: state.turn, pieceId: attacker.id,
            targetId: defender ? defender.id : null, outcome: "move", flagCaptured: false
        };
        var winByFlag = false;

        if (!defender) {
            board[to] = attacker;
        } else {
            var res = battleResult(attacker.type, defender.type);
            battle = {
                attackerId: attacker.id, attackerSeat: attacker.seat, attackerType: attacker.type,
                defenderId: defender.id, defenderSeat: defender.seat, defenderType: defender.type,
                outcome: res.outcome, flagCaptured: !!res.flagCaptured
            };
            last.outcome = res.outcome;
            last.flagCaptured = !!res.flagCaptured;
            if (res.flagCaptured) winByFlag = true;
            if (res.outcome === "attacker") {
                attacker.revealed = true; // 幸存者身份公开
                board[to] = attacker;
            } else if (res.outcome === "defender") {
                defender.revealed = true; // 例如地雷挨打后幸存：身份公开，雷留在原地
                board[to] = defender;
            } else {
                board[to] = null; // 双方消失
            }
        }

        var nextSeat = otherSeat(state.turn);
        var next = makeState(board, {
            turn: nextSeat,
            open: state.open,
            status: PLAYING,
            winner: 0,
            winReason: "",
            moves: state.moves.concat([last]),
            lastMove: last,
            lastBattle: battle
        });
        next.moveCount = (typeof state.moveCount === "number" ? state.moveCount : state.moves.length) + 1;

        if (winByFlag) {
            next.status = WON;
            next.winner = state.turn;
            next.winReason = "flag";
            return next;
        }
        // 下一方若没有任何合法着法（只剩地雷/军旗/大本营内棋子等），则当前行动方胜。
        if (generateMoves(board, nextSeat).length === 0) {
            next.status = WON;
            next.winner = state.turn;
            next.winReason = "no-moves";
        }
        return next;
    }

    /** 不抛异常版本：{ok:true, state} 或 {ok:false, code, message}。 */
    function tryApplyMove(state, move) {
        try {
            return { ok: true, state: applyMove(state, move) };
        } catch (err) {
            return {
                ok: false,
                code: err && err.code ? err.code : "ILLEGAL_MOVE",
                message: err && err.message ? err.message : "非法着法"
            };
        }
    }

    /** 认输：任意一方、任意时刻（只要还在对局中）都可认输；对手获胜。 */
    function resign(state, seat) {
        if (!state || !Array.isArray(state.board) || state.status !== PLAYING) {
            throw ruleError("GAME_OVER", "对局已结束");
        }
        if (!isSeat(seat)) throw ruleError("BAD_MOVE", "seat 只能是 1 或 2");
        var next = makeState(state.board.map(function (piece) {
            return piece ? { id: piece.id, seat: piece.seat, type: piece.type, revealed: !!piece.revealed } : null;
        }), {
            turn: state.turn,
            open: state.open,
            status: WON,
            winner: otherSeat(seat),
            winReason: "resign",
            moves: state.moves,
            lastMove: state.lastMove,
            lastBattle: state.lastBattle
        });
        next.moveCount = typeof state.moveCount === "number" ? state.moveCount : state.moves.length;
        return next;
    }

    /* ------------------------------------------------------------------ */
    /* 视野脱敏（暗棋联机/本地共用）                                       */
    /* ------------------------------------------------------------------ */
    /**
     * 按座位生成可公开的视图（深拷贝，不改 state）。
     *   seat=1|2：自己的棋子完整；对手未公开的棋子 → {id, seat, hidden:true}；
     *   seat=0/缺省：观战，所有未公开棋子都隐藏。
     * state.open === true 或对局已结束（status !== 'playing'）→ 全部显示。
     * 不泄露字段：hidden 子没有 type / rank / name；普通着法历史没有 type。
     */
    function publicView(state, seat) {
        if (!state || !Array.isArray(state.board)) throw ruleError("BAD_STATE", "局面数据无效");
        var viewer = isSeat(seat) ? seat : 0;
        var revealAll = !!state.open || state.status !== PLAYING;
        var board = state.board.map(function (piece) {
            if (!piece) return null;
            if (revealAll || viewer === piece.seat || piece.revealed) {
                return { id: piece.id, seat: piece.seat, type: piece.type, revealed: !!piece.revealed };
            }
            return { id: piece.id, seat: piece.seat, hidden: true };
        });
        return {
            version: state.version || VERSION,
            board: board,
            turn: state.turn,
            status: state.status,
            winner: state.winner || 0,
            winReason: state.winReason || "",
            open: !!state.open,
            moveCount: typeof state.moveCount === "number" ? state.moveCount : (state.moves ? state.moves.length : 0),
            moves: clone(state.moves || []),
            lastMove: clone(state.lastMove || null),
            lastBattle: clone(state.lastBattle || null)
        };
    }

    /* ------------------------------------------------------------------ */
    /* 导出                                                                */
    /* ------------------------------------------------------------------ */
    return {
        VERSION: VERSION,
        ROWS: ROWS,
        COLS: COLS,
        SIZE: SIZE,
        SEATS: SEATS.slice(),
        SEAT_NAMES: { 1: SEAT_NAMES[1], 2: SEAT_NAMES[2] },
        TYPES: clone(TYPES),
        PIECE_TYPES: PIECE_TYPES.slice(),
        RANKS: clone(RANKS),
        ROSTER: clone(ROSTER),
        CAMPS: CAMPS.slice(),
        HQS: HQS.slice(),
        RAIL_CELLS: RAIL_CELLS.slice(),
        RAIL_EDGES: railEdges(),
        ROAD_EDGES: roadEdges(),

        // 拓扑/坐标
        otherSeat: otherSeat,
        isCamp: isCamp,
        isHQ: isHQ,
        isRail: isRail,
        isRailEdge: isRailEdge,
        hasRailEdge: hasRailEdge,
        railNeighbors: railNeighbors,
        roadNeighbors: roadNeighbors,
        railEdges: railEdges,
        roadEdges: roadEdges,
        frontRow: frontRow,
        backRows: backRows,
        homeCells: homeCells,
        deployableCells: deployableCells,
        rowOf: rowOf,
        colOf: colOf,
        posOf: posOf,

        // 随机/构造
        createSeededRng: createSeededRng,
        createGame: createGame,
        createState: createState,

        // 规则
        legalMoves: legalMoves,
        isLegalMove: isLegalMove,
        battleResult: battleResult,
        applyMove: applyMove,
        tryApplyMove: tryApplyMove,
        resign: resign,
        publicView: publicView
    };
});
