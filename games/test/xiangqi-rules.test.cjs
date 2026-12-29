// 运行：仓库根目录 node --test games/test/xiangqi-rules.test.cjs
// 或与其它小游戏一起：node --test --test-isolation=none games/test/*.test.cjs
/* ============================================================================
   文件：games/test/xiangqi-rules.test.cjs —— 中国象棋规则与页面接入约束回归
   ----------------------------------------------------------------------------
   【覆盖范围】
     · 初始 9×10 布局、红方先行、32 子与 44 种合法着法；
     · 车/马/相/象/仕/士/帅/将/炮/兵/卒的走法、蹩马腿、塞象眼、不过河、九宫、
       炮隔一子吃、兵过河前后、将帅照面（飞将）与不能送将/被将军必须应将；
     · 将军不终局、将死、困毙、三次重复和棋、认输、双方同意和棋；
     · 非法动作拒绝（含 err.code）、状态不可变/可 JSON 往返、publicView 公开视图；
     · 纯规则模块的 UMD/无 DOM/无计时器约束，以及 xiangqi.html 必须接入的共享资源
       与禁止接排行榜/report 的静态约束。
   【不覆盖（由 Playwright 证据脚本另行验证）】
     浏览器真实点击/键盘操作、布局与亮暗主题、无横向溢出、音效与静音开关、
     规则弹窗/认输/求和对话框的可视与焦点行为、axe 可访问性扫描。
   【运行依赖】node:test、node:assert/strict、node:fs、node:path，以及同目录 ../xiangqi-rules.js。
     本测试不联网、不启动服务器、不改仓库文件。
   【修改注意】
     · 坐标约定：index = row*9 + col；row 0 黑方底线、row 9 红方底线；红先。
       棋子字符串为 "rK".."bP"；初始每方 16 子、共 32 子。
     · 断言里的走法列表按目标下标升序；若改变排序约定，先确认页面/服务端适配器不使用顺序假设。
     · 三次重复测试使用真实的 8 手骑士往返序列；不要把它改成伪造的 positionCounts。
     · 将死/困毙测试局面是手工构造的合法局面，注释里写明了每个棋子的作用，改规则前先核对。
   ========================================================================== */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../xiangqi-rules.js");

const REPO = path.join(__dirname, "..", "..");
const RED = R.SIDE_RED;
const BLACK = R.SIDE_BLACK;
const idx = (row, col) => row * 9 + col;

function readRepo(rel) {
    return fs.readFileSync(path.join(REPO, rel), "utf8");
}

/** 构造自定义局面：pieces 为 [row, col, 棋子编码] 列表；重复落子会立即暴露为测试失败。 */
function makeState(pieces, turn, extra) {
    const board = new Array(90).fill("");
    for (const entry of pieces) {
        const at = idx(entry[0], entry[1]);
        assert.equal(board[at], "", "测试局面在 " + entry[0] + "," + entry[1] + " 重复放置棋子");
        board[at] = entry[2];
    }
    return R.createState(Object.assign({ board: board, turn: turn || RED }, extra || {}));
}

/** 从初始局面依次走若干合法着法（[from, to] 下标），返回最终状态。 */
function playSequence(state, sequence) {
    let current = state;
    for (const pair of sequence) {
        current = R.applyMove(current, pair[0], pair[1]);
    }
    return current;
}

/**
 * 从初始局面出发、红方用中炮配合中兵直进，第 7 手兵吃中卒后形成将军（不是将死）：
 *   1. 炮二平五（7,7→7,4）  2. 马8进7（0,1→2,2）
 *   3. 兵五进一（6,4→5,4）  4. 马7退8（2,2→0,1）
 *   5. 兵五进一（5,4→4,4）  6. 马8进7（0,1→2,2）
 *   7. 兵五进一（4,4→3,4，吃中卒）——红炮沿第 4 列隔红兵打黑将，黑方有 6 种应将。
 */
const CHECK_SEQUENCE = [
    [idx(7, 7), idx(7, 4)],
    [idx(0, 1), idx(2, 2)],
    [idx(6, 4), idx(5, 4)],
    [idx(2, 2), idx(0, 1)],
    [idx(5, 4), idx(4, 4)],
    [idx(0, 1), idx(2, 2)],
    [idx(4, 4), idx(3, 4)]
];

/* ========================================================================== */
test("初始布局：9×10、红下黑上、32 子、红方先行、44 种合法着法", () => {
    const state = R.createInitialState();
    const backRank = ["R", "N", "B", "A", "K", "A", "B", "N", "R"];

    assert.equal(state.board.length, 90);
    assert.equal(state.turn, RED);
    assert.equal(state.status, "playing");
    assert.equal(state.result, null);
    assert.equal(state.lastMove, null);
    assert.equal(state.moveCount, 0);
    assert.equal(state.board.filter(Boolean).length, 32);
    assert.deepEqual(R.result(state), { status: "playing", winner: null, reason: null });

    // 上方黑方底线（row 0）与黑炮/黑卒；下方红方底线（row 9）与红炮/红兵。
    for (let col = 0; col < 9; col++) {
        assert.equal(state.board[idx(0, col)], "b" + backRank[col]);
        assert.equal(state.board[idx(9, col)], "r" + backRank[col]);
    }
    assert.equal(state.board[idx(2, 1)], "bC");
    assert.equal(state.board[idx(2, 7)], "bC");
    assert.equal(state.board[idx(3, 0)], "bP");
    assert.equal(state.board[idx(3, 8)], "bP");
    assert.equal(state.board[idx(7, 1)], "rC");
    assert.equal(state.board[idx(7, 7)], "rC");
    assert.equal(state.board[idx(6, 0)], "rP");
    assert.equal(state.board[idx(6, 8)], "rP");
    for (const row of [1, 4, 5, 8]) {
        for (let col = 0; col < 9; col++) {
            assert.equal(state.board[idx(row, col)], "", "row " + row + " col " + col + " 应为空");
        }
    }

    const moves = R.allLegalMoves(state);
    assert.equal(moves.length, 44, "中国象棋初始局面的合法着法数为 44");
    assert.equal(new Set(moves.map(m => m.from + ">" + m.to)).size, 44);
    for (const move of moves) {
        assert.equal(R.sideOf(state.board[move.from]), RED);
        assert.equal(state.board[move.to] === "" || R.sideOf(state.board[move.to]) === BLACK, true);
        assert.equal(R.isLegalMove(state, move.from, move.to), true);
    }

    // 同一棋盘，轮到另一方的局面键不同（三次重复按“棋盘 + 行棋方”认定）。
    assert.notEqual(R.positionKeyFor(state.board, RED), R.positionKeyFor(state.board, BLACK));
    assert.equal(R.kingFace(state), false);
    assert.equal(R.isInCheck(state, RED), false);
    assert.equal(R.isInCheck(state, BLACK), false);
    assert.equal(R.isCheckmate(state), false);
    assert.equal(R.isStalemate(state), false);
});

/* ========================================================================== */
test("车：直线无遮挡、吃第一枚敌子、不能越子/拐弯/吃己子", () => {
    // 红车 (5,4)：上方 5 格全空；下方 3 格后被己帅挡住；左 1 格被己兵挡住；右 1 格后吃黑卒。
    const state = makeState([
        [9, 4, "rK"], [0, 3, "bK"],
        [5, 4, "rR"], [5, 2, "rP"], [5, 6, "bP"]
    ], RED);
    const from = idx(5, 4);
    const expected = [
        idx(0, 4), idx(1, 4), idx(2, 4), idx(3, 4), idx(4, 4),
        idx(5, 3), idx(5, 5), idx(5, 6),
        idx(6, 4), idx(7, 4), idx(8, 4)
    ].sort((a, b) => a - b);
    assert.deepEqual(R.legalMoves(state, from), expected);

    assert.equal(R.isLegalMove(state, from, idx(5, 6)), true, "吃右方黑卒");
    assert.equal(R.isLegalMove(state, from, idx(5, 2)), false, "不能吃己方兵");
    assert.equal(R.isLegalMove(state, from, idx(5, 7)), false, "不能越过黑卒继续走");
    assert.equal(R.isLegalMove(state, from, idx(3, 5)), false, "车不能拐弯");
    assert.equal(R.isLegalMove(state, from, idx(9, 4)), false, "不能越过己帅吃自己人");

    const captured = R.applyMove(state, from, idx(5, 6));
    assert.equal(captured.status, "playing");
    assert.equal(captured.turn, BLACK);
    assert.equal(captured.board[from], "");
    assert.equal(captured.board[idx(5, 6)], "rR");
    assert.deepEqual(captured.lastMove, {
        from: from, to: idx(5, 6), piece: "rR", captured: "bP", check: false
    });
    assert.equal(state.board[idx(5, 6)], "bP", "入参 state 不可被修改");
    assert.equal(state.turn, RED);
    assert.deepEqual(R.legalMoves(state, from), expected, "原局面的合法着法不变");
});

/* ========================================================================== */
test("马：走“日”八面、蹩马腿（上下左右腿）", () => {
    const openKnight = makeState([
        [9, 4, "rK"], [0, 3, "bK"], [5, 4, "rN"]
    ], RED);
    const from = idx(5, 4);
    assert.deepEqual(R.legalMoves(openKnight, from), [
        idx(3, 3), idx(3, 5), idx(4, 2), idx(4, 6),
        idx(6, 2), idx(6, 6), idx(7, 3), idx(7, 5)
    ].sort((a, b) => a - b));

    // 红兵 (4,4) 蹩住向上马腿：不能去 (3,3)/(3,5)。
    // 黑卒 (5,3) 蹩住向左马腿：不能去 (4,2)/(6,2)。
    const blocked = makeState([
        [9, 4, "rK"], [0, 3, "bK"], [5, 4, "rN"], [4, 4, "rP"], [5, 3, "bP"]
    ], RED);
    const blockedMoves = R.legalMoves(blocked, from);
    assert.deepEqual(blockedMoves, [idx(4, 6), idx(6, 6), idx(7, 3), idx(7, 5)].sort((a, b) => a - b));
    assert.equal(R.isLegalMove(openKnight, from, idx(3, 3)), true);
    assert.equal(R.isLegalMove(blocked, from, idx(3, 3)), false, "向上马腿 (4,4) 被蹩");
    assert.equal(R.isLegalMove(blocked, from, idx(3, 5)), false);
    assert.equal(R.isLegalMove(blocked, from, idx(4, 2)), false, "向左马腿 (5,3) 被蹩");
    assert.equal(R.isLegalMove(blocked, from, idx(6, 2)), false);
    assert.equal(R.isLegalMove(blocked, from, idx(4, 6)), true, "向右马腿 (5,5) 空，仍可走");
    assert.equal(R.isLegalMove(blocked, from, idx(6, 6)), true);
});

/* ========================================================================== */
test("相/象：走“田”、塞象眼、不能过河（红相与黑象）", () => {
    // 红相 (5,4) 处于河沿：向上 (3,2)/(3,6) 会过河，非法；向下 (7,2)/(7,6) 合法。
    const openEye = makeState([
        [9, 4, "rK"], [0, 3, "bK"], [5, 4, "rB"]
    ], RED);
    assert.deepEqual(R.legalMoves(openEye, idx(5, 4)), [idx(7, 2), idx(7, 6)].sort((a, b) => a - b));

    // 红兵 (6,3) 塞住 (7,2) 的象眼，只剩 (7,6)。
    const blockedEye = makeState([
        [9, 4, "rK"], [0, 3, "bK"], [5, 4, "rB"], [6, 3, "rP"]
    ], RED);
    assert.deepEqual(R.legalMoves(blockedEye, idx(5, 4)), [idx(7, 6)]);
    assert.equal(R.isLegalMove(openEye, idx(5, 4), idx(3, 2)), false, "相不能过河");
    assert.equal(R.isLegalMove(openEye, idx(5, 4), idx(3, 6)), false, "相不能过河");
    assert.equal(R.isLegalMove(blockedEye, idx(5, 4), idx(7, 2)), false, "塞象眼");
    assert.equal(R.isLegalMove(blockedEye, idx(5, 4), idx(7, 6)), true);

    // 黑象 (4,4) 处于黑方河沿：向上 (2,2)/(2,6) 合法，向下 (6,2)/(6,6) 过河非法。
    const blackElephant = makeState([
        [9, 4, "rK"], [0, 3, "bK"], [4, 4, "bB"]
    ], BLACK);
    assert.deepEqual(R.legalMoves(blackElephant, idx(4, 4)), [idx(2, 2), idx(2, 6)].sort((a, b) => a - b));
});

/* ========================================================================== */
test("仕/士：九宫内斜走一格，不能出九宫", () => {
    // 红仕 (8,4) 在红九宫中心：四个斜角都在九宫内。
    const centerAdvisor = makeState([
        [9, 4, "rK"], [0, 3, "bK"], [8, 4, "rA"]
    ], RED);
    assert.deepEqual(R.legalMoves(centerAdvisor, idx(8, 4)), [
        idx(7, 3), idx(7, 5), idx(9, 3), idx(9, 5)
    ].sort((a, b) => a - b));

    // 红仕 (7,3) 在红九宫左上角：只可回 (8,4)；(6,2)/(6,4)/(8,2) 都在九宫外。
    const cornerAdvisor = makeState([
        [9, 4, "rK"], [0, 3, "bK"], [7, 3, "rA"]
    ], RED);
    assert.deepEqual(R.legalMoves(cornerAdvisor, idx(7, 3)), [idx(8, 4)]);
    assert.equal(R.isLegalMove(cornerAdvisor, idx(7, 3), idx(6, 4)), false);
    assert.equal(R.isLegalMove(cornerAdvisor, idx(7, 3), idx(6, 2)), false);

    // 黑士 (1,4)：不能吃己将 (0,3)，可去 (0,5)/(2,3)/(2,5)。
    const blackAdvisor = makeState([
        [9, 4, "rK"], [0, 3, "bK"], [1, 4, "bA"]
    ], BLACK);
    assert.deepEqual(R.legalMoves(blackAdvisor, idx(1, 4)), [idx(0, 5), idx(2, 3), idx(2, 5)].sort((a, b) => a - b));
});

/* ========================================================================== */
test("帅/将：九宫一步、将帅照面（飞将）为被将军且不可走成照面", () => {
    // 红帅 (7,4)：可去 (7,5)/(8,4)；去 (6,4) 出九宫；去 (7,3) 会与黑将 (0,3) 同列无子照面，非法。
    const guarded = makeState([
        [7, 4, "rK"], [0, 3, "bK"]
    ], RED);
    assert.deepEqual(R.legalMoves(guarded, idx(7, 4)), [idx(7, 5), idx(8, 4)].sort((a, b) => a - b));
    assert.equal(R.isLegalMove(guarded, idx(7, 4), idx(6, 4)), false, "帅不能出九宫");
    assert.equal(R.isLegalMove(guarded, idx(7, 4), idx(7, 3)), false, "走成将帅照面非法");
    assert.equal(R.kingFace(guarded), false);

    // 空盘双帅同列：kingFace=true，双方都被“飞将”攻击；红帅只能横移 (9,3)/(9,5)，不能留在第 4 列。
    const facing = makeState([
        [9, 4, "rK"], [0, 4, "bK"]
    ], RED);
    assert.equal(R.kingFace(facing), true);
    assert.equal(R.isInCheck(facing, RED), true);
    assert.equal(R.isInCheck(facing, BLACK), true);
    assert.equal(facing.status, "playing", "红帅尚有两个横移解将着法，所以不是将死");
    assert.deepEqual(R.legalMoves(facing, idx(9, 4)), [idx(9, 3), idx(9, 5)].sort((a, b) => a - b));
    assert.equal(R.isCheckmate(facing, RED), false);

    // 红车 (5,4) 夹在两帅之间：目前挡住照面；一旦横向移开就会让己帅被飞将，所以只能沿第 4 列走。
    const pinnedByFace = makeState([
        [9, 4, "rK"], [0, 4, "bK"], [5, 4, "rR"]
    ], RED);
    assert.equal(R.kingFace(pinnedByFace), false);
    assert.deepEqual(R.legalMoves(pinnedByFace, idx(5, 4)), [
        idx(1, 4), idx(2, 4), idx(3, 4), idx(4, 4),
        idx(6, 4), idx(7, 4), idx(8, 4)
    ].sort((a, b) => a - b));
    assert.equal(R.isLegalMove(pinnedByFace, idx(5, 4), idx(5, 3)), false);
    assert.throws(() => R.applyMove(pinnedByFace, idx(5, 4), idx(5, 3)), { code: "ILLEGAL_MOVE" });
});

/* ========================================================================== */
test("炮：平移同车、隔一子吃、无炮架/两炮架不能吃、不能吃己子", () => {
    // 红炮 (5,4)：
    //   左：c3 空位可移；c2 黑卒为炮架；c1/c0 为空但隔着炮架不能落。
    //   右：c5 空位可移；c6 红兵为炮架；c7 空位不能落；c8 黑卒是炮架后第一枚敌子，可吃。
    //   上：(4,4) 黑卒是炮架，之后无第二枚子，不能吃/不能移。
    //   下：(6,4)(7,4)(8,4) 空位可移；(9,4) 己帅是第一枚子，无炮架后敌子，不能吃。
    const state = makeState([
        [9, 4, "rK"], [0, 3, "bK"],
        [5, 4, "rC"], [5, 6, "rP"],
        [5, 8, "bP"], [5, 2, "bP"], [4, 4, "bP"]
    ], RED);
    const from = idx(5, 4);
    assert.deepEqual(R.legalMoves(state, from), [
        idx(5, 3), idx(5, 5), idx(5, 8), idx(6, 4), idx(7, 4), idx(8, 4)
    ].sort((a, b) => a - b));
    assert.equal(R.isLegalMove(state, from, idx(5, 8)), true, "隔红兵吃黑卒");
    assert.equal(R.isLegalMove(state, from, idx(5, 2)), false, "不能吃炮架（黑卒）本身");
    assert.equal(R.isLegalMove(state, from, idx(5, 7)), false, "不能落在炮架后的空位");
    assert.equal(R.isLegalMove(state, from, idx(4, 4)), false, "不能吃作为炮架的黑卒");
    assert.equal(R.isLegalMove(state, from, idx(9, 4)), false, "不能隔己帅吃己方棋子");
    const captured = R.applyMove(state, from, idx(5, 8));
    assert.equal(captured.lastMove.captured, "bP");
    assert.equal(captured.board[idx(5, 8)], "rC");
    assert.equal(captured.board[from], "");

    // 无炮架：不能吃黑卒 (5,8)，只能走到它前面的空位。
    const noScreen = makeState([
        [9, 4, "rK"], [0, 3, "bK"], [5, 4, "rC"], [5, 8, "bP"]
    ], RED);
    const noScreenMoves = R.legalMoves(noScreen, idx(5, 4));
    assert.equal(noScreenMoves.includes(idx(5, 8)), false, "无炮架不能吃子");
    assert.equal(noScreenMoves.length, 15);
    assert.equal(noScreenMoves.includes(idx(5, 7)), true, "可移到黑卒前一格");
    assert.equal(noScreenMoves.includes(idx(0, 4)), true, "沿第 4 列可移到黑方底线");

    // 两个炮架：c5/c6 两枚红兵都是炮架，c8 的黑卒吃不到。
    const twoScreens = makeState([
        [9, 4, "rK"], [0, 3, "bK"],
        [5, 4, "rC"], [5, 5, "rP"], [5, 6, "rP"], [5, 8, "bP"]
    ], RED);
    const twoScreenMoves = R.legalMoves(twoScreens, idx(5, 4));
    assert.equal(twoScreenMoves.includes(idx(5, 8)), false, "隔两个子不能吃");
    assert.equal(twoScreenMoves.length, 12);
});

/* ========================================================================== */
test("兵/卒：过河前只进、过河后可横走、永不后退（红黑都测）", () => {
    // 红兵 (6,4) 在己方：只可向前 (5,4)，不能横走，不能后退。
    const redBefore = makeState([[9, 4, "rK"], [0, 3, "bK"], [6, 4, "rP"]], RED);
    assert.deepEqual(R.legalMoves(redBefore, idx(6, 4)), [idx(5, 4)]);
    assert.equal(R.isLegalMove(redBefore, idx(6, 4), idx(6, 3)), false, "过河前不能横走");
    assert.equal(R.isLegalMove(redBefore, idx(6, 4), idx(7, 4)), false, "兵不能后退");

    // 红兵 (4,4) 已过河：向前 (3,4)、向左 (4,3)、向右 (4,5)，不能后退 (5,4)。
    const redAfter = makeState([[9, 4, "rK"], [0, 3, "bK"], [4, 4, "rP"]], RED);
    assert.deepEqual(R.legalMoves(redAfter, idx(4, 4)), [idx(3, 4), idx(4, 3), idx(4, 5)].sort((a, b) => a - b));
    assert.equal(R.isLegalMove(redAfter, idx(4, 4), idx(5, 4)), false, "过河后也不能后退");

    // 黑卒 (3,4) 未过河：只可向下 (4,4)。
    const blackBefore = makeState([[9, 4, "rK"], [0, 3, "bK"], [3, 4, "bP"]], BLACK);
    assert.deepEqual(R.legalMoves(blackBefore, idx(3, 4)), [idx(4, 4)]);
    assert.equal(R.isLegalMove(blackBefore, idx(3, 4), idx(3, 3)), false);
    assert.equal(R.isLegalMove(blackBefore, idx(3, 4), idx(2, 4)), false);

    // 黑卒 (5,4) 已过河：向下 (6,4)、左右 (5,3)/(5,5)，不能反向 (4,4)。
    const blackAfter = makeState([[9, 4, "rK"], [0, 3, "bK"], [5, 4, "bP"]], BLACK);
    assert.deepEqual(R.legalMoves(blackAfter, idx(5, 4)), [idx(5, 3), idx(5, 5), idx(6, 4)].sort((a, b) => a - b));
    assert.equal(R.isLegalMove(blackAfter, idx(5, 4), idx(4, 4)), false);
});

/* ========================================================================== */
test("不能送将：帅不入被攻击格、被牵制子不能离线、被将军必须应将", () => {
    // 红帅 (9,4)；黑将 (0,5) 控制第 5 列（飞将），黑车 (8,5) 同时控制第 5 列与第 8 行。
    // 红帅：去 (8,4) 被黑车横吃；去 (9,5) 被黑车竖吃；去 (9,3) 安全——唯一合法着法。
    const constrainedKing = makeState([
        [9, 4, "rK"], [0, 5, "bK"], [8, 5, "bR"]
    ], RED);
    assert.equal(R.isInCheck(constrainedKing, RED), false);
    assert.deepEqual(R.legalMoves(constrainedKing, idx(9, 4)), [idx(9, 3)]);
    assert.equal(R.isLegalMove(constrainedKing, idx(9, 4), idx(8, 4)), false, "不能走到黑车横线上");
    assert.equal(R.isLegalMove(constrainedKing, idx(9, 4), idx(9, 5)), false, "不能走到黑车竖线上");
    assert.equal(R.isLegalMove(constrainedKing, idx(9, 4), idx(9, 3)), true);
    assert.throws(() => R.applyMove(constrainedKing, idx(9, 4), idx(8, 4)), { code: "ILLEGAL_MOVE" });

    // 被牵制的红车 (7,4)：只能沿第 4 列挡/吃/挪，横向移开会让黑车 (5,4) 直照红帅 (9,4)。
    const pinnedRook = makeState([
        [9, 4, "rK"], [0, 3, "bK"], [7, 4, "rR"], [5, 4, "bR"]
    ], RED);
    assert.equal(R.isInCheck(pinnedRook, RED), false);
    assert.deepEqual(R.legalMoves(pinnedRook, idx(7, 4)), [idx(5, 4), idx(6, 4), idx(8, 4)].sort((a, b) => a - b));
    assert.equal(R.isLegalMove(pinnedRook, idx(7, 4), idx(7, 3)), false);
    assert.equal(R.isLegalMove(pinnedRook, idx(7, 4), idx(7, 5)), false);
    assert.throws(() => R.applyMove(pinnedRook, idx(7, 4), idx(7, 3)), { code: "ILLEGAL_MOVE" });

    // 红帅正被黑车 (8,4) 将军；红车 (7,0) 无论怎么走都解不了将，故其合法着法为空。
    // 红帅只能吃车 (8,4) 或去 (9,5)；去 (9,3) 会与黑将 (0,3) 照面，非法。
    const inCheck = makeState([
        [9, 4, "rK"], [0, 3, "bK"], [8, 4, "bR"], [7, 0, "rR"]
    ], RED);
    assert.equal(R.isInCheck(inCheck, RED), true);
    assert.deepEqual(R.legalMoves(inCheck, idx(7, 0)), []);
    assert.deepEqual(R.legalMoves(inCheck, idx(9, 4)), [idx(8, 4), idx(9, 5)].sort((a, b) => a - b));
    assert.equal(R.isLegalMove(inCheck, idx(7, 0), idx(8, 0)), false, "被将军时不能走无关子");
    assert.throws(() => R.applyMove(inCheck, idx(7, 0), idx(8, 0)), { code: "ILLEGAL_MOVE" });
});

/* ========================================================================== */
test("实战序列：中炮中兵将军但未将死；随后双车错将死判负", () => {
    // 将军但不将死。
    let state = R.createInitialState();
    for (const pair of CHECK_SEQUENCE) {
        state = R.applyMove(state, pair[0], pair[1]);
    }
    assert.equal(state.status, "playing");
    assert.equal(state.turn, BLACK);
    assert.equal(state.lastMove.check, true);
    assert.equal(R.isInCheck(state, BLACK), true);
    assert.equal(R.isInCheck(state, RED), false);
    assert.equal(R.isCheckmate(state, BLACK), false, "黑方有士/炮等应将手段");
    assert.equal(R.isStalemate(state, BLACK), false);
    assert.ok(R.allLegalMoves(state).length > 0);
    assert.deepEqual(R.result(state), { status: "playing", winner: null, reason: null });

    // 将死局面（红先）：
    //   黑将 (0,4)、黑车 (0,3)/(0,5) 堵住九宫左右；
    //   红车 (1,8)、红兵 (2,4)、红帅 (9,4)（红兵挡在两帅之间避免照面）。
    // 红车 17→13（1,8→1,4）后：车竖将黑将；黑将三个去路中 (0,3)/(0,5) 被己车占，
    // (1,4) 被红兵 (2,4) 保护；黑车无法吃/挡；黑将不能吃被保护的红车 → 将死。
    const preMate = makeState([
        [0, 3, "bR"], [0, 4, "bK"], [0, 5, "bR"],
        [1, 8, "rR"], [2, 4, "rP"], [9, 4, "rK"]
    ], RED);
    assert.equal(preMate.status, "playing");
    assert.equal(R.isCheckmate(preMate, BLACK), false);
    const mate = R.applyMove(preMate, idx(1, 8), idx(1, 4));
    assert.equal(mate.status, "finished");
    assert.equal(mate.turn, BLACK);
    assert.deepEqual(mate.result, { winner: RED, reason: "checkmate" });
    assert.equal(mate.lastMove.check, true);
    assert.equal(mate.lastMove.piece, "rR");
    assert.equal(R.isInCheck(mate, BLACK), true);
    assert.equal(R.isCheckmate(mate, BLACK), true);
    assert.equal(R.isCheckmate(mate, RED), false);
    assert.equal(R.isStalemate(mate, BLACK), false);
    assert.deepEqual(R.result(mate), { status: "finished", winner: RED, reason: "checkmate" });
    assert.deepEqual(R.allLegalMoves(mate), [], "终局后 allLegalMoves 为空");
    assert.deepEqual(R.legalMoves(mate, idx(1, 4)), []);
    assert.throws(() => R.applyMove(mate, idx(0, 3), idx(1, 3)), { code: "ILLEGAL_MOVE" });

    const view = R.publicView(mate);
    assert.equal(view.status, "finished");
    assert.deepEqual(view.result, { winner: RED, reason: "checkmate" });
    assert.equal(view.inCheck, true, "将死时被将死方被将军");
    assert.deepEqual(view.legalMoves, []);
});

/* ========================================================================== */
test("困毙：未被将军但无合法着法，同样判负（困毙）", () => {
    // 走子前（红先）：红帅 (9,4)、红车 (1,3)/(1,5)、红兵 (3,4) 挡住两帅照面、黑将 (0,4)。
    // 红兵 31→22（3,4→2,4）后：黑将无子可走，但不被将军 → 困毙，红胜。
    const preStalemate = makeState([
        [9, 4, "rK"], [1, 3, "rR"], [1, 5, "rR"], [3, 4, "rP"], [0, 4, "bK"]
    ], RED);
    assert.equal(preStalemate.status, "playing");
    const stalemated = R.applyMove(preStalemate, idx(3, 4), idx(2, 4));
    assert.equal(stalemated.status, "finished");
    assert.equal(stalemated.turn, BLACK);
    assert.deepEqual(stalemated.result, { winner: RED, reason: "stalemate" });
    assert.equal(stalemated.lastMove.check, false);
    assert.equal(R.isInCheck(stalemated, BLACK), false);
    assert.equal(R.isStalemate(stalemated, BLACK), true);
    assert.equal(R.isCheckmate(stalemated, BLACK), false);
    assert.equal(R.isStalemate(stalemated, RED), false);
    assert.deepEqual(R.allLegalMoves(stalemated), []);
    assert.throws(() => R.applyMove(stalemated, idx(0, 4), idx(1, 4)), { code: "ILLEGAL_MOVE" });

    // 直接构造终局局面也应立即评估为困毙（createState 会评估终局）。
    const direct = makeState([
        [9, 4, "rK"], [1, 3, "rR"], [1, 5, "rR"], [2, 4, "rP"], [0, 4, "bK"]
    ], BLACK);
    assert.equal(direct.status, "finished");
    assert.deepEqual(direct.result, { winner: RED, reason: "stalemate" });
    assert.equal(R.isStalemate(direct, BLACK), true);
});

/* ========================================================================== */
test("三次重复判和：同一局面（棋盘 + 行棋方）第 3 次出现自动和棋", () => {
    // 双方马各出去再回来，4 手一个循环回到初始棋盘且仍轮到红方；走两轮 → 初始局面出现第 3 次。
    const cycle = [
        [idx(9, 1), idx(7, 2)], // 红马 八进七
        [idx(0, 1), idx(2, 2)], // 黑马 2 进 3（黑方视角）
        [idx(7, 2), idx(9, 1)], // 红马 七退八
        [idx(2, 2), idx(0, 1)]  // 黑马 3 退 2
    ];
    const initial = R.createInitialState();
    let state = playSequence(initial, cycle);
    assert.equal(state.status, "playing");
    assert.equal(state.turn, RED);
    assert.equal(state.moveCount, 4);
    assert.deepEqual(state.board, initial.board, "第一轮循环后棋盘回到初始");
    assert.equal(state.positionCounts[R.positionKey(initial)], 2);

    state = playSequence(state, cycle);
    assert.equal(state.moveCount, 8);
    assert.equal(state.turn, RED);
    assert.deepEqual(state.board, initial.board);
    assert.equal(state.positionCounts[R.positionKey(initial)], 3);
    assert.equal(state.status, "finished");
    assert.deepEqual(state.result, { winner: null, reason: "threefold" });
    assert.equal(R.isInCheck(state, RED), false, "和棋局面本身不是被将军");
    assert.equal(R.isCheckmate(state, RED), false);
    assert.equal(R.isStalemate(state, RED), false);
    assert.deepEqual(R.result(state), { status: "finished", winner: null, reason: "threefold" });
    assert.deepEqual(R.allLegalMoves(state), []);
    assert.throws(() => R.applyMove(state, idx(9, 1), idx(7, 2)), { code: "ILLEGAL_MOVE" });
    assert.throws(() => R.resign(state, RED), { code: "GAME_OVER" });

    const view = R.publicView(state);
    assert.equal(view.status, "finished");
    assert.deepEqual(view.result, { winner: null, reason: "threefold" });
    assert.deepEqual(view.legalMoves, []);
});

/* ========================================================================== */
test("认输与双方同意和棋：结果写入、原状态不变、终局后不可再操作", () => {
    const initial = R.createInitialState();

    const redResigns = R.resign(initial, RED);
    assert.equal(redResigns.status, "finished");
    assert.deepEqual(redResigns.result, { winner: BLACK, reason: "resign" });
    assert.equal(redResigns.turn, RED, "认输不改变当前行棋方字段");
    assert.deepEqual(redResigns.board, initial.board);
    assert.equal(initial.status, "playing", "原 state 不被修改");
    assert.equal(initial.result, null);

    const blackResigns = R.resign(initial, BLACK);
    assert.deepEqual(blackResigns.result, { winner: RED, reason: "resign" });
    assert.equal(blackResigns.status, "finished");
    assert.throws(() => R.resign(initial, "x"), { code: "INVALID_SIDE" });
    assert.throws(() => R.resign(redResigns, BLACK), { code: "GAME_OVER" });
    assert.throws(() => R.agreeDraw(redResigns), { code: "GAME_OVER" });
    assert.throws(() => R.applyMove(redResigns, idx(6, 4), idx(5, 4)), { code: "ILLEGAL_MOVE" });

    const agreed = R.agreeDraw(initial);
    assert.equal(agreed.status, "finished");
    assert.deepEqual(agreed.result, { winner: null, reason: "agreement" });
    assert.equal(initial.status, "playing");
    assert.equal(agreed.turn, RED);
    assert.equal(R.isCheckmate(agreed, RED), false);
    assert.equal(R.isStalemate(agreed, RED), false);

    const view = R.publicView(agreed);
    assert.equal(view.status, "finished");
    assert.deepEqual(view.result, { winner: null, reason: "agreement" });
    assert.deepEqual(view.legalMoves, []);
    assert.equal("positionCounts" in view, false);
    assert.notEqual(view.board, agreed.board, "publicView.board 是深拷贝");
    view.board[idx(0, 0)] = "";
    assert.equal(agreed.board[idx(0, 0)], "bR");
});

/* ========================================================================== */
test("非法动作拒绝：isLegalMove 一律 false、applyMove 抛 ILLEGAL_MOVE", () => {
    const state = R.createInitialState();
    const illegal = [
        [idx(5, 4), idx(4, 4), "空位出发"],
        [idx(0, 0), idx(1, 0), "不是红方回合"],
        [idx(6, 4), idx(6, 3), "兵过河前横走"],
        [idx(6, 4), idx(7, 4), "兵后退"],
        [idx(6, 4), idx(4, 4), "兵一次走两格"],
        [idx(9, 0), idx(8, 2), "车斜走"],
        [idx(9, 0), idx(9, 1), "吃己方马"],
        [idx(9, 0), idx(8, 0), "未轮到黑方却走红车？此步本身合法，下面单独验证"],
        [idx(6, 4), idx(6, 4), "原地不动"],
        [-1, 0, "from 越界"],
        [0, 90, "to 越界"],
        ["58", 49, "字符串坐标"]
    ];
    // 第 8 项其实是红车 (9,0)→(8,0) 的合法着法，不能放进非法列表；这里显式剔除，
    // 并验证对应合法走法可走且不改变原状态。
    const realIllegal = illegal.filter(entry => entry[2] !== "未轮到黑方却走红车？此步本身合法，下面单独验证");
    assert.equal(realIllegal.length, 11);
    for (const [from, to, label] of realIllegal) {
        assert.equal(R.isLegalMove(state, from, to), false, "isLegalMove 应拒绝：" + label);
        assert.throws(() => R.applyMove(state, from, to), { code: "ILLEGAL_MOVE" }, "applyMove 应拒绝：" + label);
    }
    assert.equal(R.isLegalMove(state, idx(9, 0), idx(8, 0)), true, "红车直线一步是合法着法");
    const rookStep = R.applyMove(state, idx(9, 0), idx(8, 0));
    assert.equal(rookStep.moveCount, 1);
    assert.equal(state.board[idx(9, 0)], "rR", "合法走法也不修改入参");

    // 非法的棋子选择 / 越界 / 非行棋方查询都返回空数组，而不是抛错。
    assert.deepEqual(R.legalMoves(state, idx(5, 4)), []);
    assert.deepEqual(R.legalMoves(state, idx(0, 0)), []);
    assert.deepEqual(R.legalMoves(state, 90), []);
    assert.deepEqual(R.legalMoves(state, -1), []);
    assert.deepEqual(R.legalMoves(state, "58"), []);
    assert.deepEqual(R.allLegalMoves(state, "x"), []);
    // side 参数是给搜索/联机分析用的：不轮到黑方时，按当前棋盘列出黑方的位置合法着法。
    const blackMoves = R.allLegalMoves(state, BLACK);
    assert.equal(blackMoves.length, 44);
    assert.equal(blackMoves.every(m => R.sideOf(state.board[m.from]) === BLACK), true);
    // 终局后 allLegalMoves 不再返回着法（无论传哪一方）。
    const finished = R.agreeDraw(state);
    assert.deepEqual(R.allLegalMoves(finished), []);
    assert.deepEqual(R.allLegalMoves(finished, BLACK), []);
});

/* ========================================================================== */
test("状态可 JSON 往返、不可变与 publicView 公开视图", () => {
    const initial = R.createInitialState();
    const snapshot = JSON.stringify(initial);
    const next = R.applyMove(initial, idx(6, 4), idx(5, 4));

    assert.equal(JSON.stringify(initial), snapshot, "applyMove 不修改入参");
    assert.notEqual(next, initial);
    assert.notEqual(next.board, initial.board);
    assert.notEqual(next.positionCounts, initial.positionCounts);
    assert.equal(initial.board[idx(6, 4)], "rP");
    assert.equal(initial.board[idx(5, 4)], "");
    assert.equal(initial.turn, RED);
    assert.equal(initial.moveCount, 0);
    assert.equal(next.board[idx(6, 4)], "");
    assert.equal(next.board[idx(5, 4)], "rP");
    assert.equal(next.turn, BLACK);
    assert.equal(next.moveCount, 1);
    assert.deepEqual(next.lastMove, {
        from: idx(6, 4), to: idx(5, 4), piece: "rP", captured: null, check: false
    });

    // JSON.parse(JSON.stringify(state)) 后可继续对局，结果与原对象走同一步一致。
    const revived = JSON.parse(JSON.stringify(initial));
    const nextFromRevived = R.applyMove(revived, idx(6, 4), idx(5, 4));
    assert.deepEqual(nextFromRevived, next);

    // publicView 字段固定、隐藏 positionCounts、board 为拷贝、初始合法着法完整。
    const view = R.publicView(initial);
    assert.deepEqual(Object.keys(view).sort(), [
        "board", "inCheck", "lastMove", "legalMoves", "moveCount", "result", "status", "turn"
    ]);
    assert.equal("positionCounts" in view, false);
    assert.equal(view.board.length, 90);
    assert.notEqual(view.board, initial.board);
    view.board[idx(6, 4)] = "";
    assert.equal(initial.board[idx(6, 4)], "rP");
    assert.equal(view.status, "playing");
    assert.equal(view.turn, RED);
    assert.equal(view.result, null);
    assert.equal(view.inCheck, false);
    assert.equal(view.moveCount, 0);
    assert.equal(view.legalMoves.length, 44);
    assert.deepEqual(view.legalMoves[0], { from: idx(6, 0), to: idx(5, 0) }, "合法着法按起点下标升序，第一条是红兵 (6,0)→(5,0)");
    assert.equal(view.legalMoves.every(m => R.sideOf(initial.board[m.from]) === RED), true);

    const viewNext = R.publicView(next);
    assert.equal(viewNext.turn, BLACK);
    assert.equal(viewNext.moveCount, 1);
    assert.deepEqual(viewNext.lastMove, next.lastMove);
    assert.notEqual(viewNext.board, next.board);
    assert.equal(viewNext.legalMoves.every(m => R.sideOf(next.board[m.from]) === BLACK), true);

    // 将军局面的 publicView.inCheck / lastMove.check 必须为 true，合法着法仍完整。
    const checked = playSequence(initial, CHECK_SEQUENCE);
    const checkView = R.publicView(checked);
    assert.equal(checkView.status, "playing");
    assert.equal(checkView.inCheck, true);
    assert.equal(checkView.lastMove.check, true);
    assert.ok(checkView.legalMoves.length > 0);
    assert.equal(checkView.legalMoves.every(m => R.sideOf(checked.board[m.from]) === BLACK), true);
});

/* ========================================================================== */
test("模块为 UMD（Node require + 浏览器全局）且不依赖 DOM/计时器/存储/随机", () => {
    assert.equal(typeof R.createInitialState, "function");
    assert.equal(typeof R.applyMove, "function");
    assert.equal(typeof R.publicView, "function");
    assert.equal(R.SIDE_RED, "r");
    assert.equal(R.SIDE_BLACK, "b");
    assert.deepEqual(R.SIDES, ["r", "b"]);

    const source = readRepo("games/xiangqi-rules.js");
    assert.match(source, /module\.exports\s*=\s*factory\(\)/, "应有 CommonJS 导出");
    assert.match(source, /root\.XiangqiRules\s*=\s*factory\(\)/, "应挂到 window.XiangqiRules");
    for (const needle of ["document.", "localStorage.", "sessionStorage.", "setTimeout(", "setInterval(", "Math.random(", "fetch(", "XMLHttpRequest"]) {
        assert.equal(source.includes(needle), false, "纯规则模块不应出现 " + needle);
    }
});

/* ========================================================================== */
test("页面静态约束：共享资源版本、图标/OG、纯本地音效与无上报接入", () => {
    const html = readRepo("games/xiangqi.html");
    const required = [
        '<script src="/site-config.js?v=10"></script>',
        '<script defer src="/gate.js?v=6"></script>',
        '<script src="/site-shell.js?v=31" defer></script>',
        '<link rel="stylesheet" href="../bg.css?v=8">',
        '<link rel="stylesheet" href="/responsive.css?v=4">',
        '<link rel="stylesheet" href="/site-system.css?v=27">',
        '<link rel="stylesheet" href="/site-icons.css?v=1">',
        '<script defer src="/site-icons.js?v=1"',
        '<script src="/js/game-sfx.js?v=3"></script>',
        '<link rel="canonical" href="https://maomaowang.top/games/xiangqi.html">',
        "https://maomaowang.top/assets/share/og-xiangqi.png?v=1",
        "/assets/icons/icon-game-xiangqi.png",
        "xiangqi-rules.js",
        'class="mm-btn xq-btn game-sfx-toggle"',
        "data-game-sfx-toggle"
    ];
    for (const needle of required) {
        assert.ok(html.includes(needle), "xiangqi.html 缺少共享/约定片段：" + needle);
    }
    assert.ok(/<title>中国象棋/.test(html), "标题应包含「中国象棋」");
    assert.ok(html.includes('lang="zh-CN"'));
    assert.ok(html.includes('name="viewport"'));
    // 本页不接成绩上报、不接榜、不写 scores；游戏记录只走独立 localStorage 键。
    assert.equal(/report\.js|reportScore|排行榜|leaderboard|firestore|\/scores/i.test(html), false,
        "xiangqi.html 不应接入上报/排行榜/Firestore");
    assert.equal(html.includes("score"), false, "页面不应含成绩/分数相关接入");
    assert.equal(html.includes("scores"), false);
    // 不允许外链图片/外链字体/图标库；棋盘与棋子必须自绘。
    assert.equal(/<img[^>]+src=["']https?:/i.test(html), false);
    assert.equal(/url\(\s*["']?https?:/i.test(html), false);
    assert.equal(/<link[^>]+href=["']https?:\/\/[^"']+\.(?:css|woff2?|ttf)/i.test(html), false);
    assert.equal(/@import\s+url/i.test(html), false);
    // 不出现外部 https 脚本（canonical / OG / twitter 的绝对 URL 是元信息，不是资源加载）。
    assert.equal(/<script[^>]+src=["']https?:/i.test(html), false);
    // 棋盘容器与 90 个动态点位、规则弹窗、认输/求和/悔棋/重开控件由页面脚本提供；
    // 这些静态约束只守共享接入口径，不替代 Playwright 的真实交互测试。
    assert.ok(html.includes('id="board"'));
    assert.ok(html.includes('id="rulesDialog"'));
    assert.ok(html.includes('id="resignDialog"'));
    assert.ok(html.includes('id="drawDialog"'));
    assert.ok(html.includes('id="restartBtn"'));
    assert.ok(html.includes('id="undoBtn"'));
});
