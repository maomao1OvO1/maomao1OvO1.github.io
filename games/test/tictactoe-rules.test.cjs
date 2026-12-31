// 运行：node --test games/test/tictactoe-rules.test.cjs
/* ============================================================================
   文件：games/test/tictactoe-rules.test.cjs —— 井字棋（消失版）规则与 AI 回归
   【用途】验证 3×3 三连、每人最多 3 颗/第 4 颗移除最早一颗、移除后再判三连、
   重复局面第 3 次和棋、历史清空、普通/困难 AI 的立即赢/堵与耗时，以及上报
   口径（只在人机模式玩家获胜时 true）。不联网、不写 Firestore、不改仓库文件。
   【运行方式】仓库根目录：node --test games/test/tictactoe-rules.test.cjs
   或与其它小游戏测试一起：node --test games/test/*.test.cjs
   【依赖】node:test、node:assert/strict、../tictactoe-rules.js（浏览器/Node 共用）。
   【修改注意】这些断言是规则基线；X=1、O=2、队列“最早→最晚”是模块约定。
   改预期前先确认是规则变更；有真实对局序列的用例（如 23 手和棋）不要只改数字
   不核对中间局面。
   ========================================================================== */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../tictactoe-rules.js");

const X = R.X, O = R.O;
const REPO = path.join(__dirname, "..", "..");
function readRepo(rel) { return fs.readFileSync(path.join(REPO, rel), "utf8"); }

/** 构造一个自定义局面：board 用 9 位字符串（0 空、1 X、2 O），queues/turn 显式给。 */
function makeState(boardStr, turn, q1, q2, history) {
  return R.createState({
    board: boardStr.split("").map(Number),
    turn: turn,
    queues: { 1: q1, 2: q2 },
    history: history
  });
}

test("三连：横、竖、两条对角线，X/O 都判胜", () => {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];
  for (const line of lines) {
    for (const player of [X, O]) {
      const board = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (const i of line) board[i] = player;
      assert.deepEqual(R.getWinLine(board, player), line, "line " + line.join(",") + " player " + player);
      assert.equal(R.getWinLine(board, R.other(player)), null);
    }
  }
  // 只有两颗或三颗不共线时不算三连
  assert.equal(R.getWinLine([1, 1, 0, 2, 2, 0, 0, 0, 0], X), null);
  assert.equal(R.getWinLine([1, 2, 1, 2, 1, 2, 0, 0, 0], X), null);
});

test("消失：第 4 颗落下后自己最早一颗消失，最近 3 颗顺序正确，第 4 颗保留", () => {
  // X: 0 → 3 → 8（不构成三连），O: 1 → 2 → 4（不构成三连）
  let s = R.createGame();
  for (const m of [0, 1, 3, 2, 8, 4]) s = R.applyMove(s, m);
  assert.deepEqual(s.queues[1], [0, 3, 8]);
  assert.deepEqual(s.queues[2], [1, 2, 4]);
  assert.equal(s.result, "playing");
  // X 第 4 颗落在 6：移除自己最早的 0，留下 [3,8,6]；第 4 颗 6 保留，O 的队列不受影响
  const next = R.applyMove(s, 6);
  assert.equal(next.result, "playing");
  assert.equal(next.board[0], 0);
  assert.equal(next.board[6], X);
  assert.deepEqual(next.queues[1], [3, 8, 6]);
  assert.deepEqual(next.queues[2], [1, 2, 4]);
  assert.deepEqual(next.lastMove, { player: X, index: 6, removed: 0 });
  // 入参不可变：原状态仍是旧棋盘/旧队列
  assert.equal(s.board[6], 0);
  assert.equal(s.board[0], X);
  assert.deepEqual(s.queues[1], [0, 3, 8]);
});

test("双方队列独立：O 的第 4 颗只移除 O 自己最早一颗", () => {
  let s = R.createGame();
  // X:0, O:1, X:3, O:4, X:8, O:5 → 双方各 3 颗：X [0,3,8]，O [1,4,5]
  for (const m of [0, 1, 3, 4, 8, 5]) s = R.applyMove(s, m);
  // X 第 4 颗下 6（移除 X 自己最早的 0 后 X 仍不三连），然后 O 第 4 颗下 2（移除 O 最早的 1）
  s = R.applyMove(s, 6);
  assert.equal(s.result, "playing");
  assert.equal(s.board[0], 0);
  assert.deepEqual(s.queues[1], [3, 8, 6]);
  assert.deepEqual(s.queues[2], [1, 4, 5]);
  const next = R.applyMove(s, 2);
  assert.equal(next.result, "playing");
  assert.equal(next.board[1], 0);
  assert.equal(next.board[2], O);
  assert.equal(next.board[3], X); // X 的棋子不被 O 的移除影响
  assert.deepEqual(next.queues[2], [4, 5, 2]);
  assert.deepEqual(next.queues[1], [3, 8, 6]);
  assert.deepEqual(next.lastMove, { player: O, index: 2, removed: 1 });
});

test("判定顺序：依赖被移除旧棋的三连不算赢；移除后形成三连才算赢", () => {
  // 假三连：X 队列 [0,1,8]，落 2 时先移除 0；落子前的 0-1-2 三连因 0 消失不算，最终 X 只有 1,2,8
  const phantomState = R.createState({
    board: [X, X, 0, O, O, 0, 0, O, X], turn: X, queues: { 1: [0, 1, 8], 2: [3, 4, 7] }
  });
  assert.equal(R.getWinLine(phantomState.board, X), null);
  const afterPhantom = R.applyMove(phantomState, 2);
  assert.notEqual(afterPhantom.result, "win");
  assert.equal(afterPhantom.result, "playing");
  assert.equal(afterPhantom.board[0], 0);
  assert.equal(afterPhantom.board[2], X);
  assert.deepEqual(afterPhantom.queues[1], [1, 8, 2]);
  assert.equal(R.getWinLine(afterPhantom.board, X), null);

  // 真三连：X 队列 [7,1,2]，落 0 时移除 7，最终 X 在 0,1,2 正好三连 → 胜
  const realState = R.createState({
    board: [0, X, X, O, 0, O, 0, X, O],
    turn: X,
    queues: { 1: [7, 1, 2], 2: [3, 5, 8] }
  });
  assert.equal(R.getWinLine(realState.board, X), null);
  const afterReal = R.applyMove(realState, 0);
  assert.equal(afterReal.result, "win");
  assert.equal(afterReal.winner, X);
  assert.equal(afterReal.reason, "line");
  assert.deepEqual(afterReal.winLine, [0, 1, 2]);
  assert.deepEqual(afterReal.queues[1], [1, 2, 0]);
  assert.equal(afterReal.board[7], 0);
  // 棋盘下满不是结束条件：本规则最多 6 颗，六颗无三连仍继续
  const six = R.createGame();
  let s6 = six;
  for (const m of [0, 1, 4, 2, 5, 8]) s6 = R.applyMove(s6, m);
  assert.equal(s6.board.filter(Boolean).length, 6);
  assert.equal(s6.result, "playing");
  // 第 7 手（第 4 颗）可以在移除后形成三连：X [0,4,5] 落 3 移除 0 → X 在 3,4,5
  const afterSeventh = R.applyMove(s6, 3);
  assert.equal(afterSeventh.result, "win");
  assert.equal(afterSeventh.winner, X);
  assert.deepEqual(afterSeventh.winLine, [3, 4, 5]);
});

test("和棋：同一局面第 3 次出现立即判和；重开清空历史", () => {
  // 由游戏图搜索得到的真实序列：先到局面 S，再连走两遍 8 手循环回到同一 S。
  // S 第 1 次出现（第 7 手后）→ 第 2 次（第 15 手后）仍继续 → 第 3 次（第 23 手）和棋。
  const setup = [0, 2, 3, 4, 5, 7, 6];
  const cycle = [0, 1, 2, 3, 4, 5, 7, 6];
  let s = R.createGame();
  for (const m of setup) s = R.applyMove(s, m);
  assert.equal(s.result, "playing");
  const sKey = R.positionKey(s);
  assert.equal(s.history[sKey], 1);
  for (const m of cycle) s = R.applyMove(s, m);
  assert.equal(s.result, "playing");
  assert.equal(R.positionKey(s), sKey);
  assert.equal(s.history[sKey], 2);
  for (const m of cycle) s = R.applyMove(s, m);
  assert.equal(s.result, "draw");
  assert.equal(s.reason, "repetition");
  assert.equal(s.winner, R.DRAW);
  assert.equal(R.positionKey(s), sKey);
  assert.equal(s.history[sKey], 3);
  // 和棋后不能再落子
  const frozen = R.applyMove(s, 0);
  assert.equal(frozen, s);
  // 重开 = createGame：历史只剩初始局面，和棋计数不继承
  const fresh = R.createGame();
  assert.equal(fresh.result, "playing");
  assert.equal(Object.keys(fresh.history).length, 1);
  assert.equal(fresh.history[R.positionKey(fresh)], 1);
  assert.equal(fresh.history[sKey], undefined);
});

test("局面签名包含轮次与双方落子顺序；非法落子不改状态", () => {
  const base = { board: [X, O, 0, 0, 0, 0, 0, 0, 0], turn: X, queues: { 1: [0], 2: [1] } };
  const a = R.createState(base);
  const b = R.createState(Object.assign({}, base, { turn: O }));
  const c = R.createState(Object.assign({}, base, { queues: { 1: [0], 2: [1] } }));
  assert.notEqual(R.positionKey(a), R.positionKey(b));
  assert.equal(R.positionKey(a), R.positionKey(c));
  const d = R.createState({ board: [0, 0, 0, 0, 0, 0, 0, 0, 0], turn: X, queues: { 1: [0, 1], 2: [2, 3] } });
  const e = R.createState({ board: [0, 0, 0, 0, 0, 0, 0, 0, 0], turn: X, queues: { 1: [1, 0], 2: [2, 3] } });
  assert.notEqual(R.positionKey(d), R.positionKey(e));
  // 非法：已占格、越界、非整数、已结束
  assert.equal(R.applyMove(a, 0), a);
  assert.equal(R.applyMove(a, 9), a);
  assert.equal(R.applyMove(a, -1), a);
  assert.equal(R.applyMove(a, 1.5), a);
  const won = makeState("111200000", O, [0, 1], [3, 4], undefined);
  assert.equal(won.result, "win");
  assert.equal(R.applyMove(won, 5), won);
});

test("普通 AI：立即赢、立即堵（含消失规则），否则中心 > 角 > 边", () => {
  // 立即赢：X 在 0,1，O 在 3,4，X 落 2 三连
  let s = R.createState({ board: [X, X, 0, O, O, 0, 0, 0, 0], turn: X, queues: { 1: [0, 1], 2: [3, 4] } });
  assert.equal(R.chooseNormalMove(s, () => 0), 2);
  // 立即堵：X 在 5,6，O 在 1,2；O 下一手落 0 三连（第 1 行），X 自己无立即胜，必须落 0 堵
  s = R.createState({ board: [0, O, O, 0, 0, X, X, 0, 0], turn: X, queues: { 1: [5, 6], 2: [1, 2] } });
  assert.equal(R.chooseNormalMove(s, () => 0), 0);
  // 堵的是对手“第 4 颗先移除旧棋后”才成立的三连：O 队列 [7,1,2]，落 0 移除 7 后 0-1-2 三连
  s = R.createState({ board: [0, O, O, X, 0, 0, 0, O, X], turn: X, queues: { 1: [3, 8], 2: [7, 1, 2] } });
  assert.equal(R.chooseNormalMove(s, () => 0), 0);
  // 无立即威胁时：中心优先；中心被占则角；只有边时选边（rng=0 固定可预测）
  s = R.createGame();
  assert.equal(R.chooseNormalMove(s, () => 0), 4);
  s = R.createState({ board: [0, 0, 0, 0, X, 0, 0, 0, 0], turn: O, queues: { 1: [4], 2: [] } });
  assert.equal(R.chooseNormalMove(s, () => 0), 0);
  s = R.createState({ board: [X, X, X, X, X, X, X, O, X], turn: O, queues: { 1: [0, 1, 2], 2: [7] } });
  assert.equal(R.chooseNormalMove(s, () => 0), -1); // 无空格（防御性返回 -1）
});

test("困难 AI：立即赢、立即堵，返回合法落子，思考 < 1.5s（慢机容差）", () => {
  // 立即赢
  let s = R.createState({ board: [X, X, 0, O, O, 0, 0, 0, 0], turn: X, queues: { 1: [0, 1], 2: [3, 4] } });
  assert.equal(R.chooseHardMove(s), 2);
  // 立即堵（X 自己无立即胜，必须堵 O 在 0 的三连）
  s = R.createState({ board: [0, O, O, 0, 0, X, X, 0, 0], turn: X, queues: { 1: [5, 6], 2: [1, 2] } });
  assert.equal(R.chooseHardMove(s), 0);
  // 堵“第 4 颗移除后”才成立的三连（O 落 0 移除 7 后 0-1-2）
  s = R.createState({ board: [0, O, O, X, 0, 0, 0, O, X], turn: X, queues: { 1: [3, 8], 2: [7, 1, 2] } });
  assert.equal(R.chooseHardMove(s), 0);
  // 初始局面（AI 执 X 先手）必须返回合法空格。困难档是同步搜索；低配 Windows / 全量测试时进程会被系统抢占，
  // 墙钟实测 422–605ms（process.cpuUsage 还可能把 V8 后台线程算进去、超过墙钟，不可靠）。
  // 因此把原 500ms 预算放宽为 1500ms 的慢机容差（仍能挡住真正卡死；算法与产品代码未改）。
  const start = R.createGame();
  const t0 = Date.now();
  const m0 = R.chooseHardMove(start);
  const elapsed = Date.now() - t0;
  assert.ok(Number.isInteger(m0) && m0 >= 0 && m0 <= 8 && start.board[m0] === 0, "legal move, got " + m0);
  assert.ok(elapsed < 1500, "hard AI took " + elapsed + "ms");
  // 一条真实对局中取多个局面抽查，全部合法且都 < 1500ms；最长耗时打印便于观察
  let g = R.createGame(), maxMs = elapsed;
  for (let i = 0; i < 12 && g.result === "playing"; i++) {
    const t = Date.now();
    const m = R.chooseHardMove(g);
    const ms = Date.now() - t;
    maxMs = Math.max(maxMs, ms);
    assert.equal(g.board[m], 0);
    assert.ok(ms < 1500, "move " + i + " took " + ms + "ms");
    g = R.applyMove(g, m);
  }
  console.log("# hard AI max single move ms:", maxMs);
});

test("上报口径：只有人机模式玩家获胜才算 human-win；双人/和棋/AI 胜都不上报", () => {
  const winFor = (winner) => R.createState({ board: [0, 0, 0, 0, 0, 0, 0, 0, 0], turn: X, queues: { 1: [], 2: [] }, winner: winner, result: "win", reason: "line" });
  const draw = R.createState({ board: [0, 0, 0, 0, 0, 0, 0, 0, 0], turn: X, queues: { 1: [], 2: [] }, winner: R.DRAW, result: "draw", reason: "repetition" });
  // 玩家执 X（aiFirst=false）
  assert.equal(R.getHumanOutcome(winFor(X), "normal", false), "human-win");
  assert.equal(R.getHumanOutcome(winFor(O), "normal", false), "ai-win");
  assert.equal(R.getHumanOutcome(draw, "normal", false), "draw");
  assert.equal(R.shouldReportHumanWin(winFor(X), "normal", false), true);
  assert.equal(R.shouldReportHumanWin(winFor(X), "hard", false), true);
  assert.equal(R.shouldReportHumanWin(winFor(O), "normal", false), false);
  assert.equal(R.shouldReportHumanWin(draw, "hard", false), false);
  // 玩家执 O（aiFirst=true）：O 胜才算玩家胜
  assert.equal(R.getHumanOutcome(winFor(O), "hard", true), "human-win");
  assert.equal(R.shouldReportHumanWin(winFor(O), "hard", true), true);
  assert.equal(R.shouldReportHumanWin(winFor(X), "hard", true), false);
  // 双人同屏永不触发上报（即使 X/O 三连）
  assert.equal(R.shouldReportHumanWin(winFor(X), "player", false), false);
  assert.equal(R.shouldReportHumanWin(winFor(O), "player", true), false);
  // 进行中不结算
  assert.equal(R.getHumanOutcome(R.createGame(), "normal", false), "playing");
  assert.equal(R.shouldReportHumanWin(R.createGame(), "normal", false), false);
});

test("接入清单一致：report.js / ranking.html / admin.html / allplayers.html / firestore.rules 都含 tictactoe", () => {
  const report = require("../report.js");
  const registry = require("../game-registry.js");
  assert.deepEqual(report.GAME_LIMITS.tictactoe, { min: 0, max: 1000000 });
  assert.equal(report.GAME_LABELS.tictactoe, "井字棋（消失版）");
  assert.equal(report.GAME_UNITS.tictactoe, "胜");
  // 第十轮起三处消费方统一消费 games/game-registry.js（显示名/最优方向/单位/榜单能力以注册表为准），
  // 不再各自维护一份写死的 GAMES 字面量；这里只断言 registry 消费证据、新显示名与旧名清除，不依赖各页内部结构。
  const tictactoe = registry.get("tictactoe");
  assert.equal(tictactoe.name, "井字棋（消失版）");
  assert.deepEqual(tictactoe.leaderboard.local, { best: "max", unit: "胜", min: 0, max: 1000000 });
  assert.equal(tictactoe.leaderboard.online.supported, true);
  const oldLabelLiteral = /"tictactoe":\s*\{\s*label:\s*"井字棋"/;
  for (const rel of ["games/ranking.html", "games/admin.html", "games/allplayers.html"]) {
    const text = readRepo(rel);
    assert.ok(/game-registry\.js/.test(text), rel + " 应引用注册表");
    assert.ok(!oldLabelLiteral.test(text), rel + " 不应再写旧的井字棋 GAMES 字面量");
  }
  for (const rel of ["games/admin.html", "games/allplayers.html"]) {
    assert.ok(readRepo(rel).includes("井字棋（消失版）"), rel + " 应含新显示名（fallback）");
  }
  assert.ok(readRepo("games/ranking.html").includes("tictactoe"), "ranking 仍包含 tictactoe 入口");
  const rules = readRepo("firestore.rules");
  assert.match(rules, /g in \[[^\]]*"tictactoe"[^\]]*\]/, "firestore gameOk whitelist");
  assert.match(rules, /function goodScore/, "firestore goodScore");
  assert.ok(rules.includes("gomoku、chess、go、tictactoe"), "firestore range comment includes tictactoe");
  // 页面引用的 report.js 版本必须与共享文件版本同步（第十一轮起 SW CORE 只预缓存首屏外壳，report.js 走运行时按需缓存）
  assert.match(readRepo("games/tictactoe.html"), /report\.js\?v=8/);
  assert.ok(!/\/games\/report\.js\?v=/.test(readRepo("sw.js")), "SW CORE 不再全量预缓存 report.js");
  // 通用榜单/管理页历史缓存版本改动不影响数据契约；确认没有遗留旧版 ?v=5 引用（塔防/归档/旧注释除外）
  for (const rel of ["games/2048.html", "games/snake.html", "games/fish.html", "games/gomoku.html", "games/guess.html", "games/typing.html", "games/go/index.html"]) {
    assert.match(readRepo(rel), /report\.js\?v=8/, rel + " report.js version");
  }
});
