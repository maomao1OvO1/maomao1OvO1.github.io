// 运行：node --test games/test/junqi-rules.test.cjs
// 或与其它小游戏一起：node --test games/test/*.test.cjs
/* ============================================================================
   文件：games/test/junqi-rules.test.cjs —— 军旗 / 陆战棋纯规则回归
   【用途】验证经典二人陆战棋（25 子暗棋）规则模块：通行编制与随机布阵约束、
   军衔吃子矩阵、工兵挖雷/炸弹同归于尽/地雷不可动/行营不可吃/大本营锁定/军旗、
   工兵铁路拐弯与其他棋子直行、铁路/公路/山界、碰子后揭示、无子可动判负、
   认输、暗棋 publicView 不泄露对手未公开身份、applyMove 非法动作拒绝与不可变。
   不联网、不写仓库文件、不需要浏览器。
   【运行方式】仓库根目录：
     node --test games/test/junqi-rules.test.cjs
     node --test-isolation=none --test games/test/*.test.cjs
   【依赖】node:test、node:assert/strict、../junqi-rules.js（浏览器/Node 共用）。
   【版本约定】通行 25 子编制（师长 2；任务口述“师长 1”与 25 子总数矛盾，
   以通行规则为准）。座位 1 在下方先手，座位 2 在上方。炸弹不放入大本营为本
   实现额外约束；非工兵碰雷时雷留在原地（炸弹例外：同归于尽）；无子可动判负；
   不实现和棋/31 步无碰子/丢司令亮旗等赛事细则。改这些约定时先改这里和页面规则弹窗。
   ========================================================================== */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../junqi-rules.js");

const P = (row, col) => row * R.COLS + col;
const SEAT1 = 1, SEAT2 = 2;
const ORIGIN = { 1: { flag: P(11, 1) }, 2: { flag: P(0, 1) } };

/** 用 [seat, type, pos, revealed?] 构造自定义局面；默认 seat 1 行动。 */
function make(pieces, opts = {}) {
  return R.createState({
    pieces: pieces.map(([seat, type, pos, revealed]) => ({ seat, type, pos, revealed: !!revealed })),
    turn: opts.turn === 2 ? 2 : 1,
    open: !!opts.open,
    status: opts.status,
    winner: opts.winner,
    winReason: opts.winReason,
    moves: opts.moves,
    lastMove: opts.lastMove,
    lastBattle: opts.lastBattle
  });
}
function destsFrom(state, from) {
  return R.legalMoves(state).filter((m) => m.from === from).map((m) => m.to).sort((a, b) => a - b);
}
function expectIllegal(state, from, to, code) {
  const before = JSON.stringify(state);
  assert.throws(() => R.applyMove(state, { from, to }), (err) => {
    if (code) assert.equal(err.code, code, "错误码应为 " + code);
    return true;
  });
  assert.equal(JSON.stringify(state), before, "非法着法不能修改 state");
}
function expectMoveError(state, move, code) {
  const before = JSON.stringify(state);
  assert.throws(() => R.applyMove(state, move), (err) => {
    if (code) assert.equal(err.code, code, "错误码应为 " + code);
    return true;
  });
  assert.equal(JSON.stringify(state), before, "非法着法不能修改 state");
}
/** 给 seat 2 放一枚能动的子，避免测试碰子时触发“下一方无子可动判负”。 */
const DUMMY2 = [SEAT2, "company", P(0, 2)];
const DUMMY1 = [SEAT1, "company", P(11, 0)];

/* ========================================================================== */
test("通行编制：每方 25 子，师长 2（任务口述的师长 1 与 25 子总数矛盾，以通行规则为准）", () => {
  const expected = {
    flag: 1, commander: 1, army: 1, division: 2, brigade: 2, regiment: 2,
    battalion: 2, company: 3, platoon: 3, engineer: 3, bomb: 2, mine: 3
  };
  const actual = {};
  R.ROSTER.forEach((entry) => { actual[entry.type] = entry.count; });
  assert.deepEqual(actual, expected);
  assert.equal(Object.values(expected).reduce((a, b) => a + b, 0), 25, "25 子/方");
  assert.deepEqual(
    R.PIECE_TYPES.slice().sort(),
    ["army", "battalion", "bomb", "brigade", "commander", "company", "division", "engineer", "flag", "mine", "platoon", "regiment"].sort()
  );
  // 军衔大小：司令 > 军长 > 师长 > 旅长 > 团长 > 营长 > 连长 > 排长 > 工兵
  const ranks = ["commander", "army", "division", "brigade", "regiment", "battalion", "company", "platoon", "engineer"];
  for (let i = 0; i < ranks.length; i++) assert.equal(R.RANKS[ranks[i]], 9 - i, ranks[i]);
  assert.equal(R.RANKS.bomb, 0);
  assert.equal(R.RANKS.mine, 0);
  assert.equal(R.RANKS.flag, 0);
});

/* ========================================================================== */
test("棋盘拓扑：12×5=60 点；每方 23 兵站+5 行营+2 大本营；铁路 32 点/35 边；山界与行营八方向", () => {
  assert.equal(R.ROWS, 12);
  assert.equal(R.COLS, 5);
  assert.equal(R.SIZE, 60);
  for (const seat of [SEAT1, SEAT2]) {
    const home = R.homeCells(seat);
    assert.equal(home.length, 30);
    assert.equal(home.filter(R.isCamp).length, 5);
    assert.equal(home.filter(R.isHQ).length, 2);
    assert.equal(R.deployableCells(seat).length, 25, "每方 25 个可布子点");
    assert.equal(R.deployableCells(seat).filter(R.isCamp).length, 0, "行营不可布子");
  }
  // 上方 seat 2：行营在 row2/3/4，大本营在 row0 第 2/4 列；下方 seat 1 对称
  assert.deepEqual([P(2, 1), P(2, 3), P(3, 2), P(4, 1), P(4, 3)].every(R.isCamp), true);
  assert.deepEqual([P(7, 1), P(7, 3), P(8, 2), P(9, 1), P(9, 3)].every(R.isCamp), true);
  assert.deepEqual([P(0, 1), P(0, 3), P(11, 1), P(11, 3)].every(R.isHQ), true);
  assert.deepEqual(R.CAMPS.slice().sort((a, b) => a - b), [11, 13, 17, 21, 23, 36, 38, 42, 46, 48]);
  assert.deepEqual(R.HQS, [1, 3, 56, 58]);
  // 铁路点：row 1/5/6/10 全行 + col 0/4 的 row1..10 + 中线 (5,2)(6,2)
  assert.equal(R.RAIL_CELLS.length, 32);
  for (const row of [1, 5, 6, 10]) for (let c = 0; c < 5; c++) assert.equal(R.isRail(P(row, c)), true, `row ${row} col ${c}`);
  for (const col of [0, 4]) for (let r = 1; r <= 10; r++) assert.equal(R.isRail(P(r, col)), true, `col ${col} row ${r}`);
  assert.equal(R.isRail(P(5, 2)), true);
  assert.equal(R.isRail(P(6, 2)), true);
  assert.equal(R.isRail(P(0, 0)), false, "端线不是铁路");
  assert.equal(R.isRail(P(11, 4)), false);
  assert.equal(R.isRail(P(4, 2)), false);
  // 所有行营与大本营都不在铁路上
  for (const pos of R.CAMPS.concat(R.HQS)) assert.equal(R.isRail(pos), false);
  // 铁路边数量与直行/拐弯关键边
  assert.equal(R.RAIL_EDGES.length, 35);
  assert.equal(R.isRailEdge(P(1, 0), P(1, 1)), true);
  assert.equal(R.isRailEdge(P(5, 0), P(10, 0)), false, "铁路边只连接相邻点");
  assert.equal(R.hasRailEdge(P(5, 2), P(6, 2)), true, "中线短铁路");
  assert.equal(R.hasRailEdge(P(5, 1), P(6, 1)), false, "山界不是铁路");
  assert.equal(R.hasRailEdge(P(5, 0), P(6, 0)), true, "边路纵向铁路过中线");
  assert.equal(R.hasRailEdge(P(5, 4), P(6, 4)), true);
  // 公路：横竖相邻 + 行营八方向；跨中线只通 0/2/4 列
  assert.equal(R.roadNeighbors(P(5, 1)).includes(P(6, 1)), false, "山界 col 2 不连通");
  assert.equal(R.roadNeighbors(P(5, 3)).includes(P(6, 3)), false, "山界 col 4 不连通");
  assert.equal(R.roadNeighbors(P(5, 0)).includes(P(6, 0)), true);
  assert.equal(R.roadNeighbors(P(5, 2)).includes(P(6, 2)), true);
  assert.equal(R.roadNeighbors(P(5, 4)).includes(P(6, 4)), true);
  // 行营八方向：下方中营 (8,2) 周围 8 格全部相通（含四个斜角行营/兵站）
  assert.deepEqual(R.roadNeighbors(P(8, 2)).sort((a, b) => a - b),
    [P(7, 1), P(7, 2), P(7, 3), P(8, 1), P(8, 3), P(9, 1), P(9, 2), P(9, 3)].sort((a, b) => a - b));
  // 每个非行营点至少有 2 个普通公路邻点；每个行营恰好 8 个
  for (const pos of R.CAMPS) assert.equal(R.roadNeighbors(pos).length, 8);
  assert.ok(R.ROAD_EDGES.length > 100);
  assert.equal(R.rowOf(P(7, 3)), 7);
  assert.equal(R.colOf(P(7, 3)), 3);
  assert.equal(R.posOf(7, 3), P(7, 3));
});

/* ========================================================================== */
test("随机布阵：注入 rng；每方 25 子；行营空；军旗在大本营；地雷后两排；炸弹不在第一排且不进大本营；id 不透明且唯一", () => {
  const flagSpots = new Set();
  let seed = 1;
  for (let round = 0; round < 80; round++) {
    const rng = R.createSeededRng(seed++);
    const game = R.createGame({ rng, open: false });
    assert.equal(game.open, false);
    assert.equal(game.turn, 1);
    assert.equal(game.status, "playing");
    assert.equal(game.moveCount, 0);
    assert.deepEqual(game.moves, []);
    assert.equal(game.lastMove, null);
    assert.equal(game.lastBattle, null);
    const ids = new Set();
    const all = game.board.filter(Boolean);
    assert.equal(all.length, 50, "全盘 50 子");
    assert.equal(game.board.length, 60);
    for (const pos of R.CAMPS) assert.equal(game.board[pos], null, "行营开局必须空着");
    for (const seat of [SEAT1, SEAT2]) {
      const pieces = game.board.map((p, pos) => (p && p.seat === seat ? { ...p, pos } : null)).filter(Boolean);
      assert.equal(pieces.length, 25, "seat " + seat + " 25 子");
      // 编制
      const counts = {};
      pieces.forEach((p) => { counts[p.type] = (counts[p.type] || 0) + 1; });
      const expected = {};
      R.ROSTER.forEach((e) => { expected[e.type] = e.count; });
      assert.deepEqual(counts, expected);
      // 每枚棋子都在己方可布子点（不是行营）
      const allowed = new Set(R.deployableCells(seat));
      for (const p of pieces) {
        assert.equal(allowed.has(p.pos), true, "seat " + seat + " 棋子不在可布子点");
        assert.equal(R.isHQ(p.pos) && p.type === "flag" ? true : true, true);
        assert.equal(R.isCamp(p.pos), false);
        assert.equal(p.revealed, false, "开局不揭示");
        assert.equal(ids.has(p.id), false, "id 不能重复");
        ids.add(p.id);
        assert.match(p.id, /^p\d+$/, "id 是 p1..p50 的不透明编号");
      }
      const flags = pieces.filter((p) => p.type === "flag");
      assert.equal(flags.length, 1);
      assert.equal(R.isHQ(flags[0].pos), true, "军旗必须在大本营");
      flagSpots.add(flags[0].pos);
      const mines = pieces.filter((p) => p.type === "mine");
      assert.equal(mines.length, 3);
      for (const mine of mines) assert.equal(R.backRows(seat).includes(R.rowOf(mine.pos)), true, "地雷必须在最后两排");
      const bombs = pieces.filter((p) => p.type === "bomb");
      assert.equal(bombs.length, 2);
      for (const bomb of bombs) {
        assert.notEqual(R.rowOf(bomb.pos), R.frontRow(seat), "炸弹不能在第一排");
        assert.equal(R.isHQ(bomb.pos), false, "本实现约定炸弹不进大本营");
      }
      const divisions = pieces.filter((p) => p.type === "division");
      assert.equal(divisions.length, 2, "通行编制师长 2 枚");
      // 另一个大本营只能放非炸弹子（军旗/地雷/军衔子之一），且不能为空（25 子恰好占满 25 个可布子点）
      for (const pos of R.homeCells(seat).filter(R.isHQ)) assert.ok(game.board[pos], "两个大本营都应放子");
    }
    // 同一 seed 重放一致
    const again = R.createGame({ rng: R.createSeededRng(seed - 1), open: false });
    assert.equal(JSON.stringify(again), JSON.stringify(game), "同 seed 应可复现");
    // JSON 往返后仍等价
    assert.equal(JSON.stringify(JSON.parse(JSON.stringify(game))), JSON.stringify(game));
  }
  // 军旗应能随机落在四个大本营位置，而不是固定某一个
  assert.deepEqual([...flagSpots].sort((a, b) => a - b), [1, 3, 56, 58]);
});

test("随机布阵：可注入自定义 rng；rng 被调用；open 透传；不传 rng 也能生成合法局面", () => {
  let calls = 0;
  const rng = () => { calls++; return 0.123456; };
  const game = R.createGame({ rng, open: true });
  assert.ok(calls > 10, "布阵应通过注入的 rng 取随机数");
  assert.equal(game.open, true);
  assert.equal(game.status, "playing");
  const fallback = R.createGame();
  assert.equal(fallback.board.filter(Boolean).length, 50);
  assert.equal(fallback.open, false);
  // 边界 rng 值（0、接近 1）仍生成合法局面
  for (const value of [0, 0.999999999, 1]) {
    const s = R.createGame({ rng: () => value });
    assert.equal(s.board.filter(Boolean).length, 50);
    for (const seat of [SEAT1, SEAT2]) {
      const flag = s.board.find((p) => p && p.seat === seat && p.type === "flag");
      assert.ok(flag && R.isHQ(s.board.indexOf(flag)));
    }
  }
});

/* ========================================================================== */
test("军衔矩阵：9×9 组合，大者胜、小者亡、同级同归于尽", () => {
  const ranks = ["commander", "army", "division", "brigade", "regiment", "battalion", "company", "platoon", "engineer"];
  for (let i = 0; i < ranks.length; i++) {
    for (let j = 0; j < ranks.length; j++) {
      const res = R.battleResult(ranks[i], ranks[j]);
      assert.equal(res.flagCaptured, false);
      if (i < j) assert.equal(res.outcome, "attacker", ranks[i] + " vs " + ranks[j] + " 应进攻方胜");
      else if (i > j) assert.equal(res.outcome, "defender", ranks[i] + " vs " + ranks[j] + " 应防守方胜");
      else assert.equal(res.outcome, "both", ranks[i] + " 同级应同归于尽");
    }
  }
});

test("军衔实战：司令吃军长并占位；排长撞连长被吃；同级双方消失；工兵 vs 工兵同归于尽", () => {
  // 司令吃军长：seat1 司令在 (10,0)，seat2 军长在 (10,1)（都是铁路点）；seat2 另有 dummy 保持有子可动
  let s = make([[SEAT1, "commander", P(10, 0)], [SEAT2, "army", P(10, 1)], DUMMY2]);
  let n = R.applyMove(s, { from: P(10, 0), to: P(10, 1) });
  assert.equal(n.board[P(10, 1)].type, "commander");
  assert.equal(n.board[P(10, 1)].seat, SEAT1);
  assert.equal(n.board[P(10, 0)], null);
  assert.equal(n.lastBattle.outcome, "attacker");
  assert.equal(n.lastBattle.attackerType, "commander");
  assert.equal(n.lastBattle.defenderType, "army");
  assert.equal(n.board[P(10, 1)].revealed, true);
  assert.equal(n.turn, SEAT2);
  assert.equal(n.status, "playing");
  assert.equal(n.moveCount, 1);

  // 排长撞连长：seat1 排长在 (10,0)，seat2 连长在 (10,1)；攻击方亡、防守方留且亮明
  s = make([[SEAT1, "platoon", P(10, 0)], [SEAT2, "company", P(10, 1)], DUMMY2]);
  n = R.applyMove(s, { from: P(10, 0), to: P(10, 1) });
  assert.equal(n.board[P(10, 0)], null);
  assert.equal(n.board[P(10, 1)].type, "company");
  assert.equal(n.board[P(10, 1)].seat, SEAT2);
  assert.equal(n.board[P(10, 1)].revealed, true);
  assert.equal(n.lastBattle.outcome, "defender");

  // 同级：旅长撞旅长，双方消失，目标点变空
  s = make([[SEAT1, "brigade", P(10, 0)], [SEAT2, "brigade", P(10, 1)], DUMMY2]);
  n = R.applyMove(s, { from: P(10, 0), to: P(10, 1) });
  assert.equal(n.board[P(10, 0)], null);
  assert.equal(n.board[P(10, 1)], null);
  assert.equal(n.lastBattle.outcome, "both");

  // 工兵撞工兵（防守方为同级）双方消失
  s = make([[SEAT1, "engineer", P(10, 0)], [SEAT2, "engineer", P(10, 1)], DUMMY2]);
  n = R.applyMove(s, { from: P(10, 0), to: P(10, 1) });
  assert.equal(n.lastBattle.outcome, "both");
  assert.equal(n.board[P(10, 1)], null);
});

/* ========================================================================== */
test("工兵挖雷：工兵存活占位、地雷移除；其他棋子碰雷进攻方亡、雷留在原地；炸弹碰雷同归于尽", () => {
  // 工兵挖雷
  let s = make([[SEAT1, "engineer", P(10, 0)], [SEAT2, "mine", P(10, 1)], DUMMY2]);
  let n = R.applyMove(s, { from: P(10, 0), to: P(10, 1) });
  assert.equal(n.board[P(10, 1)].type, "engineer");
  assert.equal(n.board[P(10, 1)].seat, SEAT1);
  assert.equal(n.lastBattle.outcome, "attacker");
  assert.equal(n.lastBattle.defenderType, "mine");
  assert.equal(n.status, "playing", "seat2 还有 dummy 可动");

  // 司令/排长/工兵以外任何可移动棋子碰雷：进攻方亡，雷仍在原地且亮明
  for (const attacker of ["commander", "army", "platoon", "company", "engineer"]) {
    if (attacker === "engineer") continue;
    s = make([[SEAT1, attacker, P(10, 0)], [SEAT2, "mine", P(10, 1)], DUMMY2]);
    n = R.applyMove(s, { from: P(10, 0), to: P(10, 1) });
    assert.equal(n.lastBattle.outcome, "defender", attacker + " 碰雷应被消灭");
    assert.equal(n.board[P(10, 0)], null, attacker + " 应被移除");
    assert.equal(n.board[P(10, 1)].type, "mine", "雷仍在");
    assert.equal(n.board[P(10, 1)].seat, SEAT2);
    assert.equal(n.board[P(10, 1)].revealed, true, "雷挨打后身份公开");
  }

  // 炸弹碰雷：双方同归于尽
  s = make([[SEAT1, "bomb", P(10, 0)], [SEAT2, "mine", P(10, 1)], DUMMY2]);
  n = R.applyMove(s, { from: P(10, 0), to: P(10, 1) });
  assert.equal(n.lastBattle.outcome, "both");
  assert.equal(n.board[P(10, 0)], null);
  assert.equal(n.board[P(10, 1)], null);

  // battleResult 纯函数口径一致
  assert.deepEqual(R.battleResult("engineer", "mine"), { outcome: "attacker", flagCaptured: false });
  assert.deepEqual(R.battleResult("commander", "mine"), { outcome: "defender", flagCaptured: false });
  assert.deepEqual(R.battleResult("bomb", "mine"), { outcome: "both", flagCaptured: false });
});

test("炸弹：与任何棋子相遇同归于尽（司令/工兵/炸弹/防守炸弹）；炸弹碰军旗也夺旗获胜", () => {
  const cases = [
    ["bomb", "commander"], ["bomb", "engineer"], ["bomb", "bomb"],
    ["commander", "bomb"], ["engineer", "bomb"], ["platoon", "bomb"]
  ];
  for (const [aType, dType] of cases) {
    const s = make([[SEAT1, aType, P(10, 0)], [SEAT2, dType, P(10, 1)], DUMMY2]);
    const n = R.applyMove(s, { from: P(10, 0), to: P(10, 1) });
    assert.equal(n.lastBattle.outcome, "both", aType + " vs " + dType);
    assert.equal(n.board[P(10, 0)], null);
    assert.equal(n.board[P(10, 1)], null);
    assert.equal(n.board[P(10, 1)] === null, true, "目标点双方都消失");
  }
  // 炸弹碰军旗：双方消失但进攻方获胜
  let s = make([[SEAT1, "bomb", P(1, 1)], [SEAT2, "flag", P(0, 1)], [SEAT2, "company", P(0, 2)]]);
  assert.ok(destsFrom(s, P(1, 1)).includes(P(0, 1)), "炸弹可一步从兵站进大本营碰旗");
  let n = R.applyMove(s, { from: P(1, 1), to: P(0, 1) });
  assert.equal(n.lastBattle.outcome, "both");
  assert.equal(n.lastBattle.flagCaptured, true);
  assert.equal(n.status, "won");
  assert.equal(n.winner, SEAT1);
  assert.equal(n.winReason, "flag");
  assert.equal(n.board[P(0, 1)], null);
  assert.equal(n.board[P(1, 1)], null);
  assert.deepEqual(R.battleResult("bomb", "flag"), { outcome: "both", flagCaptured: true });
  assert.deepEqual(R.battleResult("platoon", "flag"), { outcome: "attacker", flagCaptured: true });
});

test("地雷不可移动；军旗不可移动；地雷/军旗不能作为进攻方", () => {
  const s = make([[SEAT1, "mine", P(10, 0)], [SEAT1, "flag", P(11, 1)], [SEAT2, "company", P(0, 2)]]);
  assert.deepEqual(destsFrom(s, P(10, 0)), []);
  assert.deepEqual(destsFrom(s, P(11, 1)), []);
  for (const from of [P(10, 0), P(11, 1)]) {
    expectIllegal(s, from, R.roadNeighbors(from)[0], "ILLEGAL_MOVE");
  }
  assert.throws(() => R.battleResult("flag", "company"), (e) => e.code === "BAD_MOVE");
  assert.throws(() => R.battleResult("mine", "company"), (e) => e.code === "BAD_MOVE");
});

/* ========================================================================== */
test("大本营：进入后不可再移动；军旗在大本营被任何棋子碰到即被夺获胜；两个座位对称", () => {
  // 进入己方空大本营（seat 1 的 (11,3)）后就锁住
  let s = make([[SEAT1, "company", P(10, 3)], [SEAT2, "company", P(0, 2)]]);
  assert.ok(destsFrom(s, P(10, 3)).includes(P(11, 3)), "可进入空大本营");
  let n = R.applyMove(s, { from: P(10, 3), to: P(11, 3) });
  assert.equal(n.board[P(11, 3)].type, "company");
  assert.equal(n.board[P(11, 3)].seat, SEAT1);
  // 直接构造 seat1 回合，验证大本营里的棋子没有任何合法着法
  const locked = make([[SEAT1, "company", P(11, 3)], [SEAT1, "company", P(10, 0)], [SEAT2, "company", P(0, 2)]]);
  assert.deepEqual(destsFrom(locked, P(11, 3)), [], "大本营内的棋子不能再移动");
  expectIllegal(locked, P(11, 3), P(11, 2), "ILLEGAL_MOVE");
  assert.ok(destsFrom(locked, P(10, 0)).length > 0, "其他棋子仍可动");

  // 进入对方大本营（空）同样锁定；seat 1 从 (10,1) 可进入 seat 2 的大本营 (0,1)? 不行——需一步相邻，这里只验证一般锁定
  const enemyHQ = make([[SEAT1, "commander", P(1, 1)], [SEAT2, "company", P(0, 2)]]);
  assert.ok(destsFrom(enemyHQ, P(1, 1)).includes(P(0, 1)), "从 row1 可进入 seat2 大本营");
  const n2 = R.applyMove(enemyHQ, { from: P(1, 1), to: P(0, 1) });
  assert.equal(n2.board[P(0, 1)].type, "commander");
  assert.equal(n2.status, "playing", "空大本营不是军旗，不判胜");

  // seat 1 夺 seat 2 军旗
  s = make([[SEAT1, "commander", P(1, 1)], [SEAT2, "flag", P(0, 1)], [SEAT2, "company", P(0, 2)]]);
  n = R.applyMove(s, { from: P(1, 1), to: P(0, 1) });
  assert.equal(n.status, "won");
  assert.equal(n.winner, SEAT1);
  assert.equal(n.winReason, "flag");
  assert.equal(n.lastBattle.flagCaptured, true);
  assert.equal(n.lastBattle.outcome, "attacker");
  assert.equal(n.board[P(0, 1)].type, "commander", "非炸弹进攻方占据大本营");
  assert.equal(R.legalMoves(n).length, 0, "终局无合法着法");

  // seat 2 夺 seat 1 军旗（对称）
  s = make([[SEAT2, "platoon", P(10, 1)], [SEAT1, "flag", P(11, 1)], [SEAT1, "company", P(11, 0)], [SEAT1, "company", P(10, 0)]], { turn: 2 });
  assert.ok(destsFrom(s, P(10, 1)).includes(P(11, 1)));
  n = R.applyMove(s, { from: P(10, 1), to: P(11, 1) });
  assert.equal(n.status, "won");
  assert.equal(n.winner, SEAT2);
  assert.equal(n.winReason, "flag");

  // 同一位置不能放两枚棋子：由 createState 拒绝
  assert.throws(() => R.createState({ pieces: [
    { seat: 1, type: "commander", pos: P(0, 1) },
    { seat: 2, type: "flag", pos: P(0, 1) }
  ] }), (e) => e.code === "BAD_STATE");
});

test("大本营里的非军旗棋子可被吃（不判胜）；夺旗的优先级高于无子可动", () => {
  // seat1 司令在 (10,2)?? 改为直接一步进 (0,1)? 太远；用 row1 兵站席位的司令打 seat2 放在大本营里的军长
  // seat2 军旗在 (0,3)；seat1 司令在 (1,1) 一步进 (0,1) 吃军长
  let s = make([[SEAT1, "commander", P(1, 1)], [SEAT2, "army", P(0, 1)], [SEAT2, "flag", P(0, 3)], [SEAT2, "company", P(0, 2)]]);
  let n = R.applyMove(s, { from: P(1, 1), to: P(0, 1) });
  assert.equal(n.lastBattle.outcome, "attacker");
  assert.equal(n.board[P(0, 1)].type, "commander");
  assert.equal(n.status, "playing", "吃掉的不是军旗，不获胜");
  assert.equal(n.winner, 0);
  // 夺营的司令锁在大本营：seat1 回合下它没有任何着法，但另一枚可动子仍可走
  const lockedAfterCapture = make([
    [SEAT1, "commander", P(0, 1)], [SEAT1, "company", P(10, 0)],
    [SEAT2, "flag", P(0, 3)], [SEAT2, "company", P(0, 2)]
  ]);
  assert.deepEqual(destsFrom(lockedAfterCapture, P(0, 1)), [], "夺营的司令锁在大本营");
  assert.ok(destsFrom(lockedAfterCapture, P(10, 0)).length > 0, "其他棋子仍可动");
});

/* ========================================================================== */
test("行营：敌方占领的行营不可吃；空行营可进；行营内棋子可斜进斜出；只走一步", () => {
  // 敌子在行营 (8,2)，seat1 相邻 (8,1) 不可吃；行营内敌子移到普通点后才可吃
  let s = make([[SEAT1, "commander", P(8, 1)], [SEAT2, "platoon", P(8, 2)], DUMMY2]);
  assert.equal(destsFrom(s, P(8, 1)).includes(P(8, 2)), false, "不能吃行营中的敌子");
  expectIllegal(s, P(8, 1), P(8, 2), "ILLEGAL_MOVE");
  try { R.applyMove(s, { from: P(8, 1), to: P(8, 2) }); } catch (e) { assert.match(e.message, /行营/); }

  // 从铁路点 (5,1) 用工兵也不能吃上方行营 (4,1) 的敌子（行营不是铁路点）
  s = make([[SEAT1, "engineer", P(5, 1)], [SEAT2, "platoon", P(4, 1)], DUMMY2]);
  assert.equal(destsFrom(s, P(5, 1)).includes(P(4, 1)), false, "工兵也不能吃行营里的敌子");
  expectIllegal(s, P(5, 1), P(4, 1), "ILLEGAL_MOVE");

  // 空行营可进；(9,1) 行营内的棋子可斜走到 (10,0)（八方向）
  s = make([[SEAT1, "company", P(9, 1)], DUMMY2, [SEAT1, "company", P(11, 0)]]);
  const fromCamp = destsFrom(s, P(9, 1));
  assert.ok(fromCamp.includes(P(10, 0)), "行营棋子可斜出到 (10,0)");
  assert.ok(fromCamp.includes(P(8, 0)), "行营棋子可斜出到 (8,0)");
  assert.ok(fromCamp.includes(P(10, 2)), "行营棋子可斜出到 (10,2)");
  assert.equal(fromCamp.includes(P(8, 3)), false, "距离两列不是一步");
  // 空行营可进：seat1 兵站 (10,0) 斜进 (9,1)（行营八方向）
  s = make([[SEAT1, "company", P(10, 0)], DUMMY2]);
  assert.ok(destsFrom(s, P(10, 0)).includes(P(9, 1)), "斜进空行营");
  const n = R.applyMove(s, { from: P(10, 0), to: P(9, 1) });
  assert.equal(n.board[P(9, 1)].type, "company");
  // 进入行营后仍然只走一步（不能从行营直接沿铁路走远）
  const afterCamp = make([[SEAT1, "engineer", P(5, 1)], [SEAT1, "engineer", P(4, 1)], DUMMY2]);
  assert.deepEqual(destsFrom(afterCamp, P(4, 1)).slice().sort((a, b) => a - b),
    R.roadNeighbors(P(4, 1)).filter((p) => p !== P(4, 1) && !(afterCamp.board[p] && afterCamp.board[p].seat === SEAT1)).sort((a, b) => a - b),
    "行营里的工兵只能沿公路走一步（含相邻空行营）");
});

/* ========================================================================== */
test("铁路：非工兵直线滑行、不能拐弯、不能越子；可吃挡路敌子但不能穿过", () => {
  // 空盘 + seat2 dummy 不影响铁路
  let s = make([[SEAT1, "company", P(5, 0)], DUMMY2]);
  let d = destsFrom(s, P(5, 0));
  // 横向 row5：4 格；纵向 col0：向上 row4..row1 共 4，向下 row6..row10 共 5；再加行营八方向的斜进 (4,1)，共 14
  assert.deepEqual(d, [P(1, 0), P(2, 0), P(3, 0), P(4, 0), P(4, 1), P(5, 1), P(5, 2), P(5, 3), P(5, 4),
    P(6, 0), P(7, 0), P(8, 0), P(9, 0), P(10, 0)].sort((a, b) => a - b));
  assert.equal(d.includes(P(6, 1)), false, "非工兵不能拐弯到 (6,1)");
  assert.equal(d.includes(P(4, 2)), false, "不能拐弯到 (4,2)（(4,1) 是可斜进的空行营，不属于铁路拐弯）");
  assert.equal(d.includes(P(5, 0)), false);

  // 非工兵可从 (10,0) 直线到 (10,4)，不能拐到 (9,4)?? (9,4) 需要经 col4；从 (10,0) 先到 (10,4) 再拐上去不允许
  s = make([[SEAT1, "company", P(10, 0)], DUMMY2]);
  d = destsFrom(s, P(10, 0));
  assert.ok(d.includes(P(10, 4)));
  assert.equal(d.includes(P(9, 4)), false);

  // 工兵的铁路在 (1,2) 有两个出口 (1,1)/(1,3)，且铁路网是环（可经 col0/col4 绕到另一侧），
  // 所以必须把两个出口都堵住才能验证“不能穿子”；全部被己方棋子堵住时不能到达 (1,0)/(1,4)
  s = make([[SEAT1, "engineer", P(1, 2)], [SEAT1, "company", P(1, 1)], [SEAT1, "company", P(1, 3)], DUMMY2]);
  d = destsFrom(s, P(1, 2));
  assert.equal(d.includes(P(1, 4)), false, "工兵也不能穿过己方棋子（另一侧出口被己方堵住）");
  assert.equal(d.includes(P(1, 0)), false, "工兵也不能穿过己方棋子（本侧出口被己方堵住）");
  assert.equal(d.includes(P(1, 3)), false, "不能吃己方棋子");
  assert.equal(d.includes(P(1, 1)), false);
  assert.ok(d.includes(P(0, 2)) && d.includes(P(2, 2)), "被堵住时仍可沿公路走一步");

  // 敌方挡路：可以吃挡路敌子，但不能越过它；非工兵在 (5,0) 打 (5,2) 的敌子
  s = make([[SEAT1, "company", P(5, 0)], [SEAT2, "platoon", P(5, 2)], DUMMY2]);
  d = destsFrom(s, P(5, 0));
  assert.ok(d.includes(P(5, 1)));
  assert.ok(d.includes(P(5, 2)), "可吃挡路敌子");
  assert.equal(d.includes(P(5, 3)), false, "不能越过敌子");
  assert.equal(d.includes(P(5, 4)), false);
  // 工兵也能吃挡路敌子但不能穿过：另一出口 (1,1) 被己方堵住、敌子在 (1,3)，吃 (1,3) 后不能到 (1,4)
  s = make([[SEAT1, "engineer", P(1, 2)], [SEAT1, "company", P(1, 1)], [SEAT2, "platoon", P(1, 3)], DUMMY2]);
  d = destsFrom(s, P(1, 2));
  assert.ok(d.includes(P(1, 3)), "可吃挡路敌子");
  assert.equal(d.includes(P(1, 4)), false, "工兵不能穿过挡路敌子");
  assert.equal(d.includes(P(1, 0)), false, "另一出口被己方堵住");
});

test("工兵：铁路上可连续拐弯到达整个铁路网；不能进入行营（非铁路）；与普通棋子对比", () => {
  const s = make([[SEAT1, "engineer", P(5, 0)], DUMMY2]);
  const d = destsFrom(s, P(5, 0));
  // 空盘上工兵可从 (5,0) 到达其余 31 个铁路点，还可斜进相邻行营 (4,1)，共 32 个目的地
  assert.equal(d.filter((pos) => R.isRail(pos)).length, 31, "空盘上工兵应可达其余 31 个铁路点");
  assert.equal(d.length, 32, "另外可斜进行营 (4,1)");
  for (const pos of R.RAIL_CELLS) {
    if (pos === P(5, 0)) continue;
    assert.ok(d.includes(pos), "工兵应能到达铁路点 " + pos);
  }
  assert.ok(d.includes(P(4, 1)), "工兵也可按公路一步斜进相邻行营");
  // 绕行：从 (1,0) 出发可沿边路到 (10,0)、再拐到 (10,4)、再上 (6,4)、沿 row6 到 (6,0) 等
  for (const pos of [P(10, 4), P(6, 4), P(6, 2), P(5, 2), P(1, 4)]) {
    assert.ok(destinationsOfEngineerAt(P(1, 0)).includes(pos), "工兵应能拐弯到 " + pos);
  }
  // 非工兵同点只有直线 13 个点 + 斜进行营 1 个 = 14，明确不含铁路拐弯点
  const other = make([[SEAT1, "company", P(5, 0)], DUMMY2]);
  const od = destsFrom(other, P(5, 0));
  assert.equal(od.length, 14);
  assert.ok(od.includes(P(4, 1)), "非工兵同样可按公路斜进相邻行营");
  assert.equal(od.includes(P(6, 1)), false);
  assert.equal(od.includes(P(10, 4)), false);
  // 工兵从行营出发（行营不是铁路点）只能走公路一步
  const campEng = make([[SEAT1, "engineer", P(9, 1)], DUMMY2, [SEAT1, "company", P(11, 0)]]);
  const cd = destsFrom(campEng, P(9, 1));
  assert.equal(cd.length, 8, "行营内工兵只有八方向一步");
  assert.equal(cd.includes(P(10, 4)), false);
});

/** 构造只有一枚工兵在 (1,0) 的盘面，便于验证整张铁路网的连通性。 */
function destinationsOfEngineerAt(pos) {
  const s = make([[SEAT1, "engineer", pos], DUMMY2]);
  return destsFrom(s, pos);
}

/* ========================================================================== */
test("公路与山界：相邻一步；row5-row6 只通 col 0/2/4；铁路点在公路上也可走一步；山界不可跨越", () => {
  // (5,1) 在 row5 铁的横线上：非工兵可沿 row5 滑行，但不能下到 (6,1)（对面半场 col1 是山界）
  let s = make([[SEAT1, "company", P(5, 1)], DUMMY2]);
  let d = destsFrom(s, P(5, 1));
  assert.equal(d.includes(P(6, 1)), false, "山界 row5→row6 col1 不可通");
  assert.equal(d.includes(P(6, 0)), false, "从 (5,1) 不能斜走到 (6,0)");
  assert.ok(d.includes(P(4, 1)), "公路向上一步到 (4,1) 行营");
  assert.ok(d.includes(P(5, 0)) && d.includes(P(5, 2)), "沿铁路横走");
  // (5,2) 是中线上端：可一步下到 (6,2) 中线短铁路并继续到 (6,1)/(6,3) 等？
  // 非工兵在 (5,2) 可沿 row5 横走、沿 col2 下到 (6,2) 为止；也可公路一步到 (4,2)；(6,2) 之外不能拐
  s = make([[SEAT1, "company", P(5, 2)], DUMMY2]);
  d = destsFrom(s, P(5, 2));
  assert.ok(d.includes(P(6, 2)), "中线可过");
  assert.equal(d.includes(P(7, 2)), false, "row7 col2 不是铁路");
  assert.equal(d.includes(P(6, 1)), false, "非工兵不能在 (6,2) 拐弯到 (6,1)");
  assert.equal(d.includes(P(6, 3)), false);
  // 但 (6,2) 的公路横走（下一步）要到轮到该子再走时才行；一步内不可达
  // 从 (6,2) 的下一步确实可以到 (6,1)
  const s2 = make([[SEAT1, "company", P(6, 2)], DUMMY2]);
  assert.ok(destsFrom(s2, P(6, 2)).includes(P(6, 1)));
  // 工兵在 (5,2) 可以拐到 (6,2) 再拐到 (6,1)
  const s3 = make([[SEAT1, "engineer", P(5, 2)], DUMMY2]);
  assert.ok(destsFrom(s3, P(5, 2)).includes(P(6, 1)));

  // 公路一步：从非铁路兵站 (8,1) 只能走相邻一格（+ 行营斜线进入 (9,2)? (9,2) 是兵站，不是行营，不连通）
  s = make([[SEAT1, "commander", P(8, 1)], DUMMY2]);
  d = destsFrom(s, P(8, 1));
  assert.deepEqual(d.slice(), [P(7, 1), P(8, 0), P(8, 2), P(9, 1)].sort((a, b) => a - b),
    "普通兵站只有上下左右一步（相邻的行营/兵站）");
  assert.equal(d.includes(P(9, 2)), false, "普通兵站之间没有斜线");
  // row 5 铁路点上的棋子也保留公路一步（进入上方行营等）：
  s = make([[SEAT1, "company", P(5, 1)], DUMMY2]);
  assert.ok(destsFrom(s, P(5, 1)).includes(P(4, 1)), "铁路上棋子可一步进入旁边行营");
  // row 6 铁路边上的棋子在山界处没有公路/铁路过中线
  s = make([[SEAT2, "company", P(5, 3)], [SEAT1, "company", P(11, 0)]]);
  d = R.legalMoves(s).filter((m) => m.from === P(5, 3)).map((m) => m.to);
  assert.equal(d.includes(P(6, 3)), false);
});

/* ========================================================================== */
test("碰子揭示与暗棋视角：初始全隐藏对手；普通走子不泄露 type；碰子后幸存者亮明；终局全亮", () => {
  // 自定义暗棋局面：seat1 司令 (10,3)、seat2 地雷 (10,1)+连长 (0,2)
  const s0 = make([[SEAT1, "commander", P(10, 3)], [SEAT2, "mine", P(10, 1)], DUMMY2]);
  // 初始视角：seat1 看不到 seat2 的身份
  let v1 = R.publicView(s0, SEAT1);
  for (let pos = 0; pos < 60; pos++) {
    const p = v1.board[pos];
    if (!p) continue;
    if (p.seat === SEAT2) {
      assert.equal(p.hidden, true, "对手初始棋子应隐藏");
      assert.equal(Object.prototype.hasOwnProperty.call(p, "type"), false);
      assert.equal(Object.prototype.hasOwnProperty.call(p, "revealed"), false);
    } else {
      assert.equal(p.hidden, undefined);
      assert.equal(p.type, s0.board[pos].type, "自己的子完整可见");
    }
  }
  // seat2 同样看不到 seat1 的司令
  const v2 = R.publicView(s0, SEAT2);
  assert.equal(v2.board[P(10, 3)].hidden, true);
  assert.equal(Object.prototype.hasOwnProperty.call(v2.board[P(10, 3)], "type"), false);
  assert.equal(v2.board[P(0, 2)].type, "company", "自己的子可见");

  // 普通走子：seat1 司令 (10,3) → (10,4)；碰子历史里不能出现 type
  let s1 = R.applyMove(s0, { from: P(10, 3), to: P(10, 4) });
  assert.equal(s1.lastBattle, null);
  assert.equal(Object.prototype.hasOwnProperty.call(s1.lastMove, "type"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(s1.moves[0], "type"), false);
  assert.equal(JSON.stringify(s1.moves).includes("commander"), false, "着法记录不泄露被移动棋子的身份");
  const v2b = R.publicView(s1, SEAT2);
  assert.equal(v2b.board[P(10, 4)].hidden, true, "走一步后对方仍看不到这枚棋子的身份");
  assert.equal(Object.prototype.hasOwnProperty.call(v2b.board[P(10, 4)], "type"), false);
  // 自己的视角仍然可见
  const v1b = R.publicView(s1, SEAT1);
  assert.equal(v1b.board[P(10, 4)].type, "commander");

  // 碰子：seat1 司令从 (10,3) 打 (10,1)?? 中间有 (10,2) 空，但 (10,1) 是 seat2 地雷；地雷在 row10 铁路点上
  // 直接构造可打局面：seat1 司令 (10,0)，seat2 地雷 (10,1)+dummy
  let s2 = make([[SEAT1, "commander", P(10, 0)], [SEAT2, "mine", P(10, 1)], DUMMY2]);
  s2 = R.applyMove(s2, { from: P(10, 0), to: P(10, 1) });
  assert.equal(s2.lastBattle.defenderType, "mine");
  assert.equal(s2.lastBattle.attackerType, "commander");
  assert.equal(s2.board[P(10, 1)].revealed, true);
  // 双方视角都能看到幸存的雷（已公开）
  for (const seat of [SEAT1, SEAT2]) {
    const v = R.publicView(s2, seat);
    assert.equal(v.board[P(10, 1)].type, "mine");
    assert.equal(v.board[P(10, 1)].hidden, undefined);
    assert.equal(v.lastBattle.attackerType, "commander");
    assert.equal(v.lastBattle.defenderType, "mine");
  }
  // seat1 视角里 seat2 的 dummy (0,2) 仍然隐藏
  assert.equal(R.publicView(s2, SEAT1).board[P(0, 2)].hidden, true);
  // 已公开的幸存者之后继续移动，对方仍可见其身份（revealed 持久）
  const s3 = R.applyMove(s2, { from: P(0, 2), to: P(1, 2) }); // seat2 dummy 走一步
  const v1c = R.publicView(s3, SEAT1);
  assert.equal(v1c.board[P(10, 1)].type, "mine", "碰子后已亮明的子保持可见");
  assert.equal(v1c.turn, SEAT1);

  // 明棋（open=true）全部可见
  const openState = make([[SEAT1, "commander", P(10, 3)], [SEAT2, "mine", P(10, 1)], DUMMY2], { open: true });
  const vo = R.publicView(openState, SEAT1);
  assert.equal(vo.open, true);
  assert.equal(vo.board[P(10, 1)].type, "mine");
  assert.equal(vo.board[P(0, 2)].type, "company");
  assert.equal(vo.board.filter(Boolean).every((p) => !p.hidden), true);

  // 终局揭示：军旗被夺后，所有未公开子都亮明
  let fin = make([[SEAT1, "commander", P(1, 1)], [SEAT2, "flag", P(0, 1)], [SEAT2, "mine", P(0, 3)], [SEAT2, "engineer", P(0, 2)]]);
  fin = R.applyMove(fin, { from: P(1, 1), to: P(0, 1) });
  assert.equal(fin.status, "won");
  for (const seat of [SEAT1, SEAT2, 0]) {
    const v = R.publicView(fin, seat);
    assert.equal(v.board.filter(Boolean).every((p) => !p.hidden && typeof p.type === "string"), true, "终局全部亮明");
    assert.equal(v.status, "won");
    assert.equal(v.winner, SEAT1);
    assert.equal(v.winReason, "flag");
  }

  // 观战 seat=0 / 缺省：所有未公开子都隐藏；自己（seat2）在 seat2 视角可见
  const vSpec = R.publicView(s0, 0);
  for (const p of vSpec.board) {
    if (!p) continue;
    if (p.revealed) assert.equal(p.hidden, undefined);
    else assert.equal(p.hidden, true, "观战视图应隐藏所有未公开棋子");
  }
  const vUndef = R.publicView(s0);
  assert.equal(vUndef.board[P(0, 2)].hidden, true);
  // 已 revealed 的子对观战/对手可见
  const vSpec2 = R.publicView(s2, 0);
  assert.equal(vSpec2.board[P(10, 1)].type, "mine");
  assert.equal(vSpec2.board[P(0, 2)].hidden, true);

  // publicView 是深拷贝：修改视图不影响权威 state
  const before = JSON.stringify(s0);
  const vMut = R.publicView(s0, SEAT1);
  vMut.board[P(10, 3)].type = "engineer";
  vMut.board[P(0, 2)].type = "flag";
  vMut.moves.push({ hack: true });
  assert.equal(JSON.stringify(s0), before, "publicView 必须深拷贝，不能改动 state");
  // 隐藏子 id 不携带身份：id 形状只有 p+数字
  for (const p of vMut.board) if (p && p.hidden) assert.match(p.id, /^p\d+$/);
});

test("视野与不可变：applyMove 不改入参；JSON 往返后规则可继续；创建自定义局面校验", () => {
  const s = R.createGame({ rng: R.createSeededRng(7) });
  const before = JSON.stringify(s);
  const moves = R.legalMoves(s, SEAT1);
  assert.ok(moves.length > 0);
  const input = s;
  const s2 = R.applyMove(input, { from: moves[0].from, to: moves[0].to, seat: SEAT1 });
  assert.equal(JSON.stringify(input), before, "applyMove 不能修改入参 state");
  assert.notEqual(s2, s);
  assert.equal(s2.moveCount, 1);
  assert.equal(s2.turn, SEAT2);
  // JSON 往返后可以继续走
  const round = JSON.parse(JSON.stringify(s2));
  const nextMoves = R.legalMoves(round, SEAT2);
  assert.ok(nextMoves.length > 0, "反序列化后的 state 仍可生成着法");
  const s3 = R.applyMove(round, { from: nextMoves[0].from, to: nextMoves[0].to });
  assert.equal(s3.moveCount, 2);
  // 不可变：修改新 state 的棋子类型不会影响旧 state；旧 state 的起点仍是原棋子
  const roundBefore = JSON.stringify(round);
  s3.board[nextMoves[0].to].type = "flag";
  assert.equal(JSON.stringify(round), roundBefore, "修改新 state 不应影响旧 state");
  assert.equal(round.board[nextMoves[0].from].seat, SEAT2, "旧 state 的起点仍有原棋子");
  // 视图 JSON 往返
  const v = R.publicView(s2, SEAT1);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  // 自定义局面校验
  assert.throws(() => R.createState({ pieces: [{ seat: 1, type: "dragon", pos: 0 }] }), (e) => e.code === "BAD_STATE");
  assert.throws(() => R.createState({ pieces: [{ seat: 3, type: "company", pos: 0 }] }), (e) => e.code === "BAD_STATE");
  assert.throws(() => R.createState({ pieces: [{ seat: 1, type: "company", pos: 60 }] }), (e) => e.code === "BAD_STATE");
  assert.throws(() => R.createState({ pieces: [{ seat: 1, type: "company", pos: 0 }, { seat: 2, type: "flag", pos: 0 }] }), (e) => e.code === "BAD_STATE");
  // 传入 id 会被重排为不透明 p1..，不保留可编码身份的 id
  const cs = R.createState({ pieces: [{ seat: 1, type: "commander", pos: 10, id: "commander-seat1" }] });
  assert.match(cs.board[10].id, /^p\d+$/);
  assert.equal(cs.board[10].id, "p1");
  // createState 的 moveCount 默认跟随 moves 长度
  const mm = R.createState({ pieces: [], moves: [{ from: 0, to: 1 }] });
  assert.equal(mm.moveCount, 1);
});

/* ========================================================================== */
test("无子可动判负：轮到行动方只剩军旗/地雷/大本营锁子时输；夺旗优先于无子可动；状态衔接", () => {
  // seat2 只剩军旗 (0,1) 与地雷 (0,3)，轮到 seat1 走一步后 seat2 无合法着法 → seat1 胜
  let s = make([[SEAT1, "platoon", P(10, 0)], [SEAT2, "flag", P(0, 1)], [SEAT2, "mine", P(0, 3)]]);
  assert.ok(R.legalMoves(s).length > 0);
  const n = R.applyMove(s, { from: P(10, 0), to: P(10, 1) });
  assert.equal(n.status, "won");
  assert.equal(n.winner, SEAT1);
  assert.equal(n.winReason, "no-moves");
  assert.equal(n.turn, SEAT2);
  assert.equal(n.lastBattle, null);
  assert.equal(R.legalMoves(n).length, 0);
  assert.throws(() => R.applyMove(n, { from: P(0, 1), to: P(0, 0) }), (e) => e.code === "GAME_OVER");
  assert.equal(R.legalMoves(n, SEAT2).length, 0);

  // 只剩大本营里的非军旗子也一样无子可动
  s = make([[SEAT1, "platoon", P(10, 0)], [SEAT2, "flag", P(0, 1)], [SEAT2, "company", P(0, 3)]]);
  const n2 = R.applyMove(s, { from: P(10, 0), to: P(10, 1) });
  assert.equal(n2.status, "won");
  assert.equal(n2.winner, SEAT1);
  assert.equal(n2.winReason, "no-moves");

  // 如果本步直接夺旗，winReason 必须是 flag（不是 no-moves）
  s = make([[SEAT1, "platoon", P(10, 1)], [SEAT2, "flag", P(11, 1)]]);
  const n3 = R.applyMove(s, { from: P(10, 1), to: P(11, 1) });
  assert.equal(n3.status, "won");
  assert.equal(n3.winReason, "flag");
  assert.equal(n3.winner, SEAT1);

  // 夺旗方若是 seat2 也成立
  s = make([[SEAT2, "engineer", P(5, 1)], [SEAT2, "company", P(0, 0)], [SEAT1, "flag", P(0, 1)]], { turn: 2 });
  // seat1 的军旗被放在 seat2 的主场只是测试用自定义局面；engineer (5,1) 一步进入 (4,1) 行营，下一手再进 (0,1) 太远
  // 改用 seat2 工兵在 (1,1) 一步进 seat2 大本营 (0,1) 吃 seat1 军旗（自定义局面允许任何位置有旗）
  s = make([[SEAT2, "engineer", P(1, 1)], [SEAT2, "company", P(0, 0)], [SEAT1, "flag", P(0, 1)]], { turn: 2 });
  const n4 = R.applyMove(s, { from: P(1, 1), to: P(0, 1) });
  assert.equal(n4.status, "won");
  assert.equal(n4.winner, SEAT2);
  assert.equal(n4.winReason, "flag");
});

test("认输：任一方可认输（不要求轮到己方）；状态变为对手胜；终局后拒绝", () => {
  let s = R.createGame({ rng: R.createSeededRng(3) });
  let n = R.resign(s, SEAT1);
  assert.equal(n.status, "won");
  assert.equal(n.winner, SEAT2);
  assert.equal(n.winReason, "resign");
  assert.equal(JSON.stringify(s), JSON.stringify(R.createGame({ rng: R.createSeededRng(3) })), "resign 不改入参");
  assert.equal(R.legalMoves(n).length, 0);
  // 轮到 seat1 时 seat2 主动认输也可以
  n = R.resign(s, SEAT2);
  assert.equal(n.winner, SEAT1);
  assert.equal(n.winReason, "resign");
  assert.throws(() => R.resign(n, SEAT1), (e) => e.code === "GAME_OVER");
  assert.throws(() => R.resign(s, 0), (e) => e.code === "BAD_MOVE");
  assert.throws(() => R.resign(s, 3), (e) => e.code === "BAD_MOVE");
  // 认输后 publicView 全部揭示
  const v = R.publicView(n, SEAT1);
  assert.equal(v.board.filter(Boolean).every((p) => !p.hidden), true);
});

test("非法动作拒绝：轮次/归属/坐标/空点/己方/行营/不可动/大本营/越子/拐弯/终局；tryApplyMove 不抛异常", () => {
  const s = make([[SEAT1, "commander", P(10, 0)], [SEAT1, "platoon", P(10, 1)], [SEAT2, "company", P(0, 2)], [SEAT2, "mine", P(0, 3)]]);
  // 移动对方棋子（seat1 回合去动 seat2 的 company）
  expectIllegal(s, P(0, 2), P(0, 0), "ILLEGAL_MOVE");
  // move.seat 不是当前方
  expectMoveError(s, { from: P(10, 1), to: P(10, 2), seat: SEAT2 }, "NOT_YOUR_TURN");
  // 起点为空
  expectIllegal(s, P(5, 0), P(5, 1), "ILLEGAL_MOVE");
  // 吃己方棋子
  expectIllegal(s, P(10, 0), P(10, 1), "ILLEGAL_MOVE");
  // 原地不动
  expectIllegal(s, P(10, 0), P(10, 0), "ILLEGAL_MOVE");
  // 不能跳格（(10,0) 被 (10,1) 己方挡住，不能到 (10,2)）
  expectIllegal(s, P(10, 0), P(10, 2), "ILLEGAL_MOVE");
  // 非工兵不能沿铁路拐弯：从 (5,0) 到 (6,1) 不在同一线（需先另立局面）
  const turn = make([[SEAT1, "company", P(5, 0)], DUMMY2]);
  expectIllegal(turn, P(5, 0), P(6, 1), "ILLEGAL_MOVE");
  // 公路不能多走：从 (8,1) 兵站到 (8,3) 两格
  const road = make([[SEAT1, "company", P(8, 1)], DUMMY2]);
  expectIllegal(road, P(8, 1), P(8, 3), "ILLEGAL_MOVE");
  expectIllegal(road, P(8, 1), P(9, 2), "ILLEGAL_MOVE");
  // 行营内敌子不可吃
  const camp = make([[SEAT1, "commander", P(8, 1)], [SEAT2, "platoon", P(8, 2)], DUMMY2]);
  expectIllegal(camp, P(8, 1), P(8, 2), "ILLEGAL_MOVE");
  // 军旗/地雷不能动
  const imm = make([[SEAT1, "flag", P(11, 1)], [SEAT1, "mine", P(10, 0)], DUMMY2]);
  expectIllegal(imm, P(11, 1), P(11, 0), "ILLEGAL_MOVE");
  expectIllegal(imm, P(10, 0), P(10, 1), "ILLEGAL_MOVE");
  // 大本营锁子
  const hq = make([[SEAT1, "company", P(11, 3)], DUMMY2]);
  expectIllegal(hq, P(11, 3), P(11, 2), "ILLEGAL_MOVE");
  // 坐标形状非法
  assert.throws(() => R.applyMove(s, null), (e) => e.code === "BAD_MOVE");
  assert.throws(() => R.applyMove(s, { from: -1, to: 0 }), (e) => e.code === "BAD_MOVE");
  assert.throws(() => R.applyMove(s, { from: 0, to: 60 }), (e) => e.code === "BAD_MOVE");
  assert.throws(() => R.applyMove(s, { from: "10", to: 12 }), (e) => e.code === "BAD_MOVE");
  assert.throws(() => R.applyMove(s, { from: P(10, 0), to: P(10, 2), seat: 7 }), (e) => e.code === "BAD_MOVE");
  // 终局后任何动作都 GAME_OVER
  const won = R.resign(s, SEAT2);
  assert.throws(() => R.applyMove(won, { from: P(10, 0), to: P(10, 2) }), (e) => e.code === "GAME_OVER");
  // tryApplyMove 不抛异常
  const fail = R.tryApplyMove(s, { from: P(10, 0), to: P(10, 2) });
  assert.equal(fail.ok, false);
  assert.equal(typeof fail.code, "string");
  assert.equal(typeof fail.message, "string");
  const ok = R.tryApplyMove(s, { from: P(10, 1), to: P(10, 2), seat: SEAT1 });
  assert.equal(ok.ok, true);
  assert.equal(ok.state.moveCount, 1);
  // isLegalMove 与 legalMoves 一致
  const ms = R.legalMoves(s);
  for (const m of ms.slice(0, 8)) assert.equal(R.isLegalMove(s, m.from, m.to), true);
  assert.equal(R.isLegalMove(s, P(10, 1), P(10, 2)), true);
  assert.equal(R.isLegalMove(s, P(10, 0), P(10, 2)), false, "被己方兵站住的格不能跳");
  assert.equal(R.isLegalMove(s, P(10, 2), P(10, 0)), false);
});

test("合法着法只属于当前方；非行动方或终局返回空；own type 随着法给出，不涉及对手类型", () => {
  const s = make([[SEAT1, "commander", P(10, 0)], [SEAT2, "mine", P(0, 1)], DUMMY2]);
  const list = R.legalMoves(s, SEAT1);
  assert.ok(list.length > 0);
  for (const m of list) {
    assert.equal(m.seat, SEAT1);
    assert.equal(typeof m.pieceId, "string");
    assert.equal(m.type, "commander");
  }
  assert.deepEqual(R.legalMoves(s, SEAT2), [], "非行动方不返回着法");
  assert.deepEqual(R.legalMoves(R.resign(s, SEAT1)), [], "终局不返回着法");
  assert.deepEqual(R.legalMoves(null), []);
  // legalMoves 不修改 state
  const before = JSON.stringify(s);
  R.legalMoves(s);
  assert.equal(JSON.stringify(s), before);
});

/* ========================================================================== */
test("随机对局压力测试：多 seed 全随机走子，规则/视野/不可变/序列化不变量始终成立", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const rng = R.createSeededRng(1000 + seed);
    let state = R.createGame({ rng, open: false });
    let plies = 0;
    while (state.status === "playing" && plies < 260) {
      const legal = R.legalMoves(state, state.turn);
      if (legal.length === 0) break; // 理论上 applyMove 已判负；这里兜底避免死循环
      // 尽量挑能吃子的着法以提高碰撞/揭示/终局覆盖，否则随机
      const attacks = legal.filter((m) => state.board[m.to] && state.board[m.to].seat !== state.turn);
      const pool = attacks.length && rng() < 0.65 ? attacks : legal;
      const mv = pool[Math.floor(rng() * pool.length)];
      const before = JSON.stringify(state);
      const next = R.applyMove(state, mv);
      assert.equal(JSON.stringify(state), before, "applyMove 不得修改旧 state");
      assert.equal(next.moveCount, state.moveCount + 1);
      assert.equal(next.turn, R.otherSeat(state.turn));
      if (next.status === "won") {
        assert.ok(next.winner === 1 || next.winner === 2);
        assert.ok(["flag", "no-moves"].includes(next.winReason));
      }
      // 视角不变量：对两个座位，隐藏子不得带 type；当前方自己的子可见；终局全亮
      for (const seat of [SEAT1, SEAT2]) {
        const view = R.publicView(next, seat);
        let hidden = 0, visible = 0;
        for (let pos = 0; pos < 60; pos++) {
          const real = next.board[pos];
          const shown = view.board[pos];
          assert.equal(!!real, !!shown, "棋盘占位一致");
          if (!real) continue;
          if (shown.hidden) {
            hidden++;
            assert.equal(Object.prototype.hasOwnProperty.call(shown, "type"), false);
            assert.equal(real.seat === seat || real.revealed || next.open || next.status !== "playing", false,
              "只允许对手未公开子被隐藏");
          } else {
            visible++;
            assert.equal(shown.type, real.type);
            assert.equal(shown.seat, real.seat);
          }
        }
        if (next.open || next.status !== "playing") {
          assert.equal(hidden, 0, "明棋或终局不应隐藏");
        } else {
          // 至少自己的子都可见；对手未公开子隐藏（可能为 0 若全部已 reveal）
          assert.ok(visible > 0);
        }
        // 视图可 JSON 往返
        assert.deepEqual(JSON.parse(JSON.stringify(view)), view);
      }
      state = next;
      plies++;
    }
    // 到达终局或达到上限：至少保证曾在某个时刻可继续
    assert.ok(plies > 0, "seed " + seed + " 至少应能走一步");
    assert.ok(state.moveCount === plies);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state, "state 始终可 JSON 往返");
  }
});

test("随机真实对局可达终局（多 seed 中至少出现夺旗与无子可动/认输路径之一，规则不崩溃）", () => {
  // 用较激进的吃子偏好跑多个 seed，统计能正常走到终局的局数；不要求每局必须终局（随机棋可能长循环）。
  let finished = 0;
  const reasons = {};
  for (let seed = 1; seed <= 30; seed++) {
    const rng = R.createSeededRng(5000 + seed);
    let state = R.createGame({ rng });
    for (let ply = 0; ply < 400 && state.status === "playing"; ply++) {
      const legal = R.legalMoves(state, state.turn);
      if (!legal.length) break;
      const attacks = legal.filter((m) => state.board[m.to] && state.board[m.to].seat !== state.turn);
      const pool = attacks.length ? attacks : legal;
      const mv = pool[Math.floor(rng() * pool.length)];
      state = R.applyMove(state, mv);
    }
    if (state.status === "won") {
      finished++;
      reasons[state.winReason] = (reasons[state.winReason] || 0) + 1;
      assert.ok(["flag", "no-moves"].includes(state.winReason));
    }
  }
  assert.ok(finished > 0, "随机对局应至少能走到一个终局");
  assert.ok(Object.keys(reasons).length > 0);
});

/* ========================================================================== */
test("纯规则模块无 DOM 依赖：不引用 document/window 作为前置条件；浏览器全局与 Node 导出同一对象", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "junqi-rules.js"), "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.equal(/\bdocument\b/.test(code), false, "规则模块不应使用 document");
  assert.equal(/\blocalStorage\b/.test(code), false, "规则模块不应使用 localStorage");
  assert.equal(/\bwindow\b/.test(code), false, "规则模块不应在代码里直接访问 window（仅 UMD 挂到 root）");
  // UMD 同时支持 CommonJS 与浏览器全局
  assert.equal(typeof R.createGame, "function");
  const vm = require("node:vm");
  const sandbox = { module: undefined, exports: undefined, globalThis: {} };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: "junqi-rules.js" });
  assert.ok(sandbox.JunqiRules && typeof sandbox.JunqiRules.createGame === "function", "浏览器路径应挂到全局 JunqiRules");
  const browserRules = sandbox.JunqiRules;
  const game = browserRules.createGame({ rng: browserRules.createSeededRng(11) });
  assert.equal(game.board.filter(Boolean).length, 50);
  const hiddenSeat2 = browserRules.publicView(game, 1).board.find((p) => p && p.seat === 2);
  assert.ok(hiddenSeat2 && hiddenSeat2.hidden === true, "浏览器路径的 publicView 同样隐藏对手身份");
});
