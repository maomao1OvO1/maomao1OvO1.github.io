/* ============================================================================
 * games/test/airplane-rules.test.cjs —— 飞机棋纯规则测试
 * 运行（仓库根目录）：
 *   node --test-isolation=none --test games/test/airplane-rules.test.cjs
 * 或全量：
 *   node --test-isolation=none --test games/test/*.test.cjs
 * 只依赖 Node 内置 node:test / node:assert；不启浏览器、不联网、不写文件。
 * 测试直接 require ../airplane-rules.js（与页面 window.AirplaneRules 同一份代码），
 * 通过固定点数（传给 rollDice 的整数）或注入随机函数驱动状态机。
 * ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const RULES_PATH = path.join(__dirname, "..", "airplane-rules.js");
const R = require(RULES_PATH);

/* ----------------------------------------------------------------------------
 * 测试辅助
 * -------------------------------------------------------------------------- */
function initial(players) { return R.createInitialState({ players: players == null ? 2 : players }); }

/** 在初始状态上摆好指定飞机的相对位置（未给出的保持 -1 机场），并校验合法性。 */
function withPlanes(positions, players) {
  const state = initial(players == null ? 2 : players);
  for (const color of Object.keys(positions)) {
    assert.ok(state.planes[color], "颜色 " + color + " 必须在当前人数局中启用");
    positions[color].forEach((pos, i) => {
      if (pos !== undefined) state.planes[color][i].pos = pos;
    });
  }
  R.validateState(state);
  return state;
}

/** 断言抛出指定 code 的 RuleError。 */
function expectRule(fn, code, label) {
  assert.throws(fn, (err) => {
    assert.equal(err.name, "RuleError", (label || "") + "：应抛 RuleError");
    assert.equal(err.code, code, (label || "") + "：错误码应为 " + code);
    return true;
  });
}

function actionsOf(state) {
  return R.getLegalActions(state).map((a) => a.type + ":" + a.pieceId);
}

function roll(state, value) { return R.rollDice(state, value); }

/** 浅层摘要快照，用来断言“原状态没有被修改”。 */
function snapshot(state) { return JSON.stringify(state); }

function deepFreeze(obj) {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const key of Object.keys(obj)) deepFreeze(obj[key]);
  }
  return obj;
}

/** 确定性伪随机（mulberry32），只用于整局模拟测试。 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ============================================================================
 * 一、模块形态与常量
 * ========================================================================== */
test("模块导出：UMD 双形态（CommonJS + 浏览器 window.AirplaneRules）", () => {
  const api = [
    "createInitialState", "rollDice", "getLegalActions", "getActionPreview", "applyAction", "resign",
    "getCurrentPlayer", "getCurrentColor", "getPlayerProgress", "getRanking", "getPieceStatus", "getPublicState",
    "restoreState", "validateState", "getBoardLayout", "ringIndexAt", "relativeRingPosition", "colorAtRingIndex"
  ];
  for (const name of api) assert.equal(typeof R[name], "function", "应导出函数 " + name);
  assert.equal(typeof R.RuleError, "function");
  assert.equal(R.VERSION, 1);
  assert.deepEqual(R.COLORS, ["red", "yellow", "blue", "green"]);
  assert.deepEqual(R.PLAYER_PRESETS[2], ["red", "yellow"]);
  assert.deepEqual(R.PLAYER_PRESETS[3], ["red", "yellow", "blue"]);
  assert.deepEqual(R.PLAYER_PRESETS[4], ["red", "yellow", "blue", "green"]);
  assert.equal(R.RING_SIZE, 52);
  assert.equal(R.HOME_LENGTH, 6);
  assert.equal(R.FINISH_POS, 58);
  assert.equal(R.TAKEOFF_VALUE, 6);
  assert.equal(R.SHORTCUT_OFFSET, 16);

  // 在无 DOM / 无 module 的 vm 沙箱里只给 window，文件应挂到 window.AirplaneRules（纯规则不依赖 DOM）
  const code = fs.readFileSync(RULES_PATH, "utf8");
  const sandbox = { window: {} };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: "airplane-rules.js" });
  assert.equal(typeof sandbox.window.AirplaneRules.createInitialState, "function");
  const browserState = sandbox.window.AirplaneRules.createInitialState({ players: 4 });
  assert.equal(browserState.planes.red.length, 4);
});

test("常量关系：参数自洽且只读导出不会被调用方改坏内部常量", () => {
  assert.equal(R.FINISH_POS, R.RING_SIZE + R.HOME_LENGTH);
  assert.equal(R.LAST_OWN_COLOR_OFFSET, 48);
  assert.equal(R.START_INDEX.red, 20);
  assert.equal(R.START_INDEX.yellow, 33);
  assert.equal(R.START_INDEX.blue, 46);
  assert.equal(R.START_INDEX.green, 7);
  assert.equal(R.TAKEOFF_VALUE, 6);
  assert.equal(R.MAX_CONSECUTIVE_SIXES, 3);
  // 导出给调用方的数组/对象是副本：改了它不应影响模块内部与后续 getBoardLayout()。
  // （改完恢复，避免同一进程里后续测试遍历 R.COLORS 时被污染。）
  const colors = R.COLORS.slice();
  R.COLORS.push("purple");
  R.START_INDEX.red = 999;
  assert.equal(R.getBoardLayout().starts.red, 20, "getBoardLayout 应返回内部几何的副本");
  assert.equal(R.createInitialState({ players: 4 }).players.length, 4, "常量被改不应影响开局");
  R.COLORS.length = 0;
  for (const c of colors) R.COLORS.push(c);
  R.START_INDEX.red = 20;
  assert.equal(R.COLORS.length, 4);
  const s = R.createInitialState({ players: 2 });
  assert.deepEqual(R.getCurrentPlayer(s), { color: "red", name: "红方", startIndex: 20 });
  assert.equal(R.getCurrentColor(s), "red");
});

/* ============================================================================
 * 二、棋盘几何
 * ========================================================================== */
test("棋盘几何：15×15、52 格环、四色各 13 格、起点/捷径/跳格标记一致", () => {
  const L = R.getBoardLayout();
  assert.equal(L.size, 15);
  assert.equal(L.ring.length, 52);
  assert.equal(L.ring[0].row, 0);
  assert.equal(L.ring[0].col, 1);
  assert.equal(L.ring[12].row, 0);
  assert.equal(L.ring[12].col, 13);
  assert.equal(L.ring[13].row, 1);
  assert.equal(L.ring[13].col, 14);
  assert.equal(L.ring[26].row, 14);
  assert.equal(L.ring[26].col, 13);
  assert.equal(L.ring[38].row, 14);
  assert.equal(L.ring[38].col, 1);
  assert.equal(L.ring[39].row, 13);
  assert.equal(L.ring[39].col, 0);
  assert.equal(L.ring[51].row, 1);
  assert.equal(L.ring[51].col, 0);

  const seen = new Set();
  const colorCount = { red: 0, yellow: 0, blue: 0, green: 0 };
  for (let i = 0; i < 52; i++) {
    const cell = L.ring[i];
    assert.equal(cell.index, i);
    assert.equal(cell.color, R.COLORS[i % 4]);
    assert.equal(R.colorAtRingIndex(i), cell.color);
    assert.ok(cell.row >= 0 && cell.row <= 14 && cell.col >= 0 && cell.col <= 14);
    assert.ok(!seen.has(cell.row + "," + cell.col), "跑道格不能重叠：" + i);
    seen.add(cell.row + "," + cell.col);
    colorCount[cell.color]++;
    // 四个角留给装饰：不是跑道格
    assert.ok(!((cell.row === 0 || cell.row === 14) && (cell.col === 0 || cell.col === 14)));
  }
  assert.deepEqual(colorCount, { red: 13, yellow: 13, blue: 13, green: 13 });
  assert.deepEqual(L.starts, R.START_INDEX);
  for (const color of R.COLORS) {
    const start = L.starts[color];
    assert.equal(L.ring[start].marker, "start");
    assert.equal(L.ring[start].color, color, "起点格颜色必须等于玩家颜色");
    assert.equal(R.relativeRingPosition(color, start), 0);
    // 相对位置 ↔ 绝对下标往返一致；每 4 格（相对位置为 4 的倍数）才落在自己的颜色上
    for (let rel = 0; rel < 52; rel++) {
      const abs = R.ringIndexAt(color, rel);
      if (rel % 4 === 0) {
        assert.equal(R.colorAtRingIndex(abs), color, color + " 相对 " + rel + " 应落在同色格");
      } else {
        assert.notEqual(R.colorAtRingIndex(abs), color, color + " 相对 " + rel + " 不应落在同色格");
      }
      assert.equal(R.relativeRingPosition(color, abs), rel);
    }
    // 虚线格：相对 16，落在自己的颜色上
    const shortcut = R.ringIndexAt(color, R.SHORTCUT_OFFSET);
    assert.equal(L.ring[shortcut].marker, "shortcut");
    assert.equal(L.ring[shortcut].color, color);
    // 跳格标记：自己的同色格（除起点/捷径/最后一个同色格）
    const jumps = L.ring.filter((c) => c.color === color && c.marker === "jump")
      .map((c) => R.relativeRingPosition(color, c.index)).sort((a, b) => a - b);
    assert.deepEqual(jumps, [4, 8, 12, 20, 24, 28, 32, 36, 40, 44]);
    const last = R.ringIndexAt(color, 48);
    assert.equal(L.ring[last].marker, "last");
    // 不跳的两种同色格：0 起点、16 捷径、48 最后同色格
    for (const tail of [0, 16, 48]) {
      const idx = R.ringIndexAt(color, tail);
      assert.notEqual(L.ring[idx].marker, "jump");
    }
  }
  // 每个同色格（marker != plain）恰好对应它自己的颜色，不会张冠李戴
  for (const cell of L.ring) {
    if (cell.marker === "plain") continue;
    assert.equal(cell.color, R.colorAtRingIndex(cell.index));
  }
});

test("棋盘几何：机场/终点通道/中心布局合法且不压到跑道格", () => {
  const L = R.getBoardLayout();
  const ringKeys = new Set(L.ring.map((c) => c.row + "," + c.col));
  const used = new Set();
  for (const color of R.COLORS) {
    assert.equal(L.homeLanes[color].length, 6, color + " 终点通道应为 6 格");
    assert.equal(L.baseSlots[color].length, 4, color + " 机场应有 4 个停机位");
    for (const cell of L.homeLanes[color]) {
      assert.ok(cell.row >= 0 && cell.row <= 14 && cell.col >= 0 && cell.col <= 14);
      const key = cell.row + "," + cell.col;
      assert.ok(!ringKeys.has(key), "通道格不能与跑道重合：" + color + " " + key);
      assert.ok(!used.has(key), "不同颜色的通道不能重合");
      used.add(key);
    }
    const airport = L.airports[color];
    for (const slot of L.baseSlots[color]) {
      assert.ok(slot.row > airport.row && slot.row < airport.row + 5, "停机位应在机场内");
      assert.ok(slot.col > airport.col && slot.col < airport.col + 5, "停机位应在机场内");
    }
  }
  // 通道从跑道内侧接向中心，且中心格不在通道内
  assert.deepEqual(L.center, { row: 7, col: 7 });
  assert.equal(used.has("7,7"), false);
  // 几何只读：调用方改返回值不应影响后续调用
  L.ring[0].color = "purple";
  assert.equal(R.getBoardLayout().ring[0].color, "red");
  // 越界
  expectRule(() => R.ringIndexAt("red", 52), "E_OUT_OF_RANGE");
  expectRule(() => R.relativeRingPosition("red", -1), "E_OUT_OF_RANGE");
  expectRule(() => R.colorAtRingIndex(52), "E_OUT_OF_RANGE");
  expectRule(() => R.ringIndexAt("purple", 0), "E_INVALID_COLOR");
});

/* ============================================================================
 * 三、初始状态
 * ========================================================================== */
test("初始状态：2/3/4 人预设、全部飞机在机场、phase=roll、可 JSON 往返", () => {
  assert.deepEqual(initial().players.map((p) => p.color), ["red", "yellow"]);
  assert.equal(R.createInitialState().players.length, 2, "不传参数默认 2 人");
  assert.deepEqual(initial(3).players.map((p) => p.color), ["red", "yellow", "blue"]);
  assert.deepEqual(initial(4).players.map((p) => p.color), ["red", "yellow", "blue", "green"]);
  for (const n of [2, 3, 4]) {
    const s = initial(n);
    assert.equal(s.version, 1);
    assert.equal(s.turn, 0);
    assert.equal(s.phase, "roll");
    assert.equal(s.dice, null);
    assert.equal(s.consecutiveSixes, 0);
    assert.equal(s.winner, null);
    assert.equal(s.endReason, null);
    assert.equal(s.actionCount, 0);
    assert.deepEqual(s.lastEvents, []);
    assert.equal(s.players.length, n);
    assert.equal(Object.keys(s.planes).length, n, "只包含启用的颜色");
    for (const p of s.players) {
      assert.equal(s.planes[p.color].length, 4);
      assert.deepEqual(s.planes[p.color], [{ pos: -1 }, { pos: -1 }, { pos: -1 }, { pos: -1 }]);
      assert.equal(R.getPieceStatus(-1), "base");
    }
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
    R.validateState(s);
  }
  expectRule(() => R.createInitialState({ players: 1 }), "E_INVALID_PLAYERS");
  expectRule(() => R.createInitialState({ players: 5 }), "E_INVALID_PLAYERS");
  expectRule(() => R.createInitialState({ players: 2.5 }), "E_INVALID_PLAYERS");
  expectRule(() => R.createInitialState({ players: "3" }), "E_INVALID_PLAYERS");
});

test("getPlayerProgress：按 机场/跑道/终点通道/到达 统计", () => {
  const s = withPlanes({ red: [58, 58, 55, -1], yellow: [0, 10, 51, 52] });
  assert.deepEqual(R.getPlayerProgress(s, "red"), { base: 1, track: 0, home: 1, done: 2, total: 4 });
  assert.deepEqual(R.getPlayerProgress(s, "yellow"), { base: 0, track: 3, home: 1, done: 0, total: 4 });
  assert.equal(R.getPieceStatus(0), "track");
  assert.equal(R.getPieceStatus(51), "track");
  assert.equal(R.getPieceStatus(52), "home");
  assert.equal(R.getPieceStatus(57), "home");
  assert.equal(R.getPieceStatus(58), "done");
  assert.equal(R.getPieceStatus(59), null);
  expectRule(() => R.getPlayerProgress(s, "blue"), "E_NOT_A_PLAYER");
});

/* ============================================================================
 * 四、随机注入与掷骰
 * ========================================================================== */
test("随机注入：函数返回 [0,1) 映射到 1–6，固定点数/非法输入逐项校验", () => {
  const s = initial();
  const before = snapshot(s);
  const values = [[0, 1], [0.1666666667, 2], [1 / 3, 3], [0.5, 4], [2 / 3, 5], [0.999999, 6]];
  for (const [rnd, expected] of values) {
    let calls = 0;
    const next = R.rollDice(s, () => { calls++; return rnd; });
    assert.equal(calls, 1, "注入的随机函数应被调用一次");
    assert.equal(next.dice, expected);
    assert.equal(next.phase, "move");
    assert.equal(next.lastEvents[0].type, "roll");
    assert.equal(next.lastEvents[0].value, expected);
    expectRule(() => R.rollDice(next, 1), "E_PHASE", "move 阶段不能再次掷骰");
  }
  for (let v = 1; v <= 6; v++) {
    assert.equal(R.rollDice(s, v).dice, v, "固定点数注入");
  }
  assert.equal(snapshot(s), before, "rollDice 不修改传入状态");
  // 非法随机源
  for (const bad of [1, -0.0001, NaN, Infinity, "0.5", null]) {
    expectRule(() => R.rollDice(s, () => bad), "E_INVALID_RNG", "随机函数返回 " + String(bad));
  }
  assert.throws(() => R.rollDice(s, () => { throw new Error("boom"); }), /boom/, "随机源自身抛错应原样传出");
  for (const bad of [0, 7, 1.5, -3, NaN]) {
    expectRule(() => R.rollDice(s, bad), "E_INVALID_DICE", "固定点数 " + bad);
  }
  expectRule(() => R.rollDice(s, "3"), "E_INVALID_RNG");
  expectRule(() => R.rollDice(s, {}), "E_INVALID_RNG");
  // 连续掷骰后的 consecutiveSixes 语义：非 6 清零，6 递增
  let a = R.rollDice(s, 6);
  assert.equal(a.consecutiveSixes, 1);
  const a2 = R.applyAction(a, { type: "takeoff", pieceId: 0 });
  let b = R.rollDice(a2, 3);
  assert.equal(b.consecutiveSixes, 0);
  // 函数注入与固定点数结果一致（去掉 actionCount 后完全相同）
  assert.deepEqual(R.rollDice(s, () => 0.5), R.rollDice(s, 4));
});

/* ============================================================================
 * 五、phase 守卫与非法动作拒绝
 * ========================================================================== */
test("守卫：roll 阶段只能掷骰；move 阶段才能行动；pass 只允许在无子可动时", () => {
  const s = initial();
  expectRule(() => R.applyAction(s, { type: "pass" }), "E_PHASE");
  expectRule(() => R.applyAction(s, { type: "move", pieceId: 0 }), "E_PHASE");
  assert.deepEqual(R.getLegalActions(s), []);
  assert.deepEqual(actionsOf(s), []);
  expectRule(() => R.getActionPreview(s, { type: "move", pieceId: 0 }), "E_PHASE");

  const moved = R.rollDice(s, 6);
  expectRule(() => R.applyAction(moved, { type: "pass" }), "E_PASS_NOT_ALLOWED", "有起飞动作时不能放弃");
  expectRule(() => R.getActionPreview(moved, { type: "pass" }), "E_PASS_NOT_ALLOWED");
  expectRule(() => R.applyAction(moved, null), "E_INVALID_ACTION");
  expectRule(() => R.applyAction(moved, "move"), "E_INVALID_ACTION");
  expectRule(() => R.applyAction(moved, { type: "fly", pieceId: 0 }), "E_UNKNOWN_ACTION");
  expectRule(() => R.applyAction(moved, { type: "takeoff", pieceId: 4 }), "E_NO_SUCH_PIECE");
  expectRule(() => R.applyAction(moved, { type: "takeoff", pieceId: -1 }), "E_NO_SUCH_PIECE");
  expectRule(() => R.applyAction(moved, { type: "takeoff", pieceId: 1.5 }), "E_NO_SUCH_PIECE");
  expectRule(() => R.applyAction(moved, { type: "takeoff", pieceId: "0" }), "E_NO_SUCH_PIECE");
  expectRule(() => R.applyAction(moved, { type: "takeoff", color: "yellow", pieceId: 0 }), "E_NOT_YOUR_TURN");
  // 明确传当前玩家颜色可以通过
  assert.equal(R.applyAction(moved, { type: "takeoff", color: "red", pieceId: 0 }).planes.red[0].pos, 0);

  // 初始没有飞机在场，掷 3 点后无子可动，此时才允许 pass
  const rolled3 = R.rollDice(s, 3);
  assert.deepEqual(R.getLegalActions(rolled3), []);
  const passed = R.applyAction(rolled3, { type: "pass" });
  assert.equal(R.getCurrentColor(passed), "yellow");
  assert.equal(passed.phase, "roll");
  assert.equal(passed.dice, null);
  assert.equal(passed.consecutiveSixes, 0);
  assert.deepEqual(passed.lastEvents.map((e) => e.type), ["pass", "turn"]);
  assert.deepEqual(rolled3.lastEvents.map((e) => e.type), ["roll"]);
  expectRule(() => R.applyAction(passed, { type: "pass" }), "E_PHASE");
});

/* ============================================================================
 * 六、起飞（掷 6）
 * ========================================================================== */
test("起飞：掷 6 才可起飞到起点；一次 6 只做一个动作；起飞后仍由同一玩家再掷", () => {
  const s = initial();
  const rolled6 = R.rollDice(s, 6);
  assert.equal(R.getCurrentColor(rolled6), "red");
  assert.deepEqual(actionsOf(rolled6), ["takeoff:0", "takeoff:1", "takeoff:2", "takeoff:3"]);
  const before = snapshot(rolled6);
  const next = R.applyAction(rolled6, { type: "takeoff", pieceId: 2 });
  assert.equal(snapshot(rolled6), before, "applyAction 不修改原状态");
  assert.equal(next.planes.red[2].pos, 0, "起飞后停在起点（相对 0），不额外前进也不触发跳格");
  assert.equal(next.planes.red[0].pos, -1);
  assert.equal(next.phase, "roll");
  assert.equal(next.turn, 0);
  assert.equal(next.dice, null);
  assert.equal(next.consecutiveSixes, 1);
  assert.equal(R.getCurrentColor(next), "red", "掷出 6 后同一玩家再掷");
  assert.deepEqual(next.lastEvents.map((e) => e.type), ["takeoff", "extra-roll"]);
  assert.equal(next.actionCount, 2);
  assert.equal(R.getLegalActions(next).length, 0, "roll 阶段没有可执行动作");

  // 没掷 6 不能起飞
  const rolled5 = R.rollDice(s, 5);
  expectRule(() => R.applyAction(rolled5, { type: "takeoff", pieceId: 0 }), "E_TAKEOFF_NEEDS_SIX");
  expectRule(() => R.getActionPreview(rolled5, { type: "takeoff", pieceId: 0 }), "E_TAKEOFF_NEEDS_SIX");
  assert.deepEqual(R.getLegalActions(rolled5), [], "全在机场且不是 6：无合法动作");

  // 掷 6 时不能直接“移动”机场里的飞机
  expectRule(() => R.applyAction(rolled6, { type: "move", pieceId: 0 }), "E_NEEDS_TAKEOFF");
  // 已经在场上的飞机不能再次“起飞”
  const rolled6again = R.rollDice(next, 6);
  expectRule(() => R.applyAction(rolled6again, { type: "takeoff", pieceId: 2 }), "E_PIECE_NOT_IN_BASE");
  // 掷 6 可以改为移动场上飞机 6 格（而非起飞）
  const moveInstead = R.applyAction(rolled6again, { type: "move", pieceId: 2 });
  assert.equal(moveInstead.planes.red[2].pos, 6);
  assert.equal(moveInstead.turn, 0);
  assert.equal(moveInstead.phase, "roll");
  assert.equal(moveInstead.consecutiveSixes, 2);
  assert.deepEqual(moveInstead.lastEvents.map((e) => e.type), ["move", "extra-roll"]);
});

/* ============================================================================
 * 七、基本移动与回合切换（2/3/4 人）
 * ========================================================================== */
test("移动：掷非 6 必须选一架可动飞机；行动后轮到下家", () => {
  let s = initial();
  s = R.applyAction(R.rollDice(s, 6), { type: "takeoff", pieceId: 0 });
  s = R.rollDice(s, 3);
  assert.deepEqual(actionsOf(s), ["move:0"], "只有场上的 0 号机可动；3 点不能起飞");
  const pre = R.getActionPreview(s, { type: "move", pieceId: 0 });
  assert.deepEqual(pre, {
    type: "move", color: "red", pieceId: 0, dice: 3, from: 0, dieLand: 3,
    steps: [{ kind: "die", from: 0, to: 3 }], finalPos: 3, finalRingIndex: 23,
    captures: [], finished: false, win: false
  });
  const before = snapshot(s);
  const next = R.applyAction(s, { type: "move", pieceId: 0 });
  assert.equal(snapshot(s), before);
  assert.equal(next.planes.red[0].pos, 3);
  assert.equal(R.getCurrentColor(next), "yellow", "非 6 行动后换人");
  assert.equal(next.phase, "roll");
  assert.equal(next.dice, null);
  assert.equal(next.consecutiveSixes, 0);
  assert.deepEqual(next.lastEvents.map((e) => e.type), ["move", "turn"]);
  assert.equal(next.lastEvents[next.lastEvents.length - 1].previousColor, "red");
  assert.equal(next.turn, 1);
  // 下家黄方：全在机场，掷 2 无子可动 → pass → 回到红方，红方仍保留 0 号机在相对 3
  let y = R.rollDice(next, 2);
  assert.deepEqual(R.getLegalActions(y), []);
  y = R.applyAction(y, { type: "pass" });
  assert.equal(y.turn, 0);
  assert.equal(y.planes.red[0].pos, 3);
});

test("回合顺序：2 人红黄循环；3 人红黄蓝；4 人红黄蓝绿循环，四人局各自回合都能掷骰", () => {
  const expected = { 2: ["red", "yellow"], 3: ["red", "yellow", "blue"], 4: ["red", "yellow", "blue", "green"] };
  for (const n of [2, 3, 4]) {
    let s = initial(n);
    const seen = [];
    for (let i = 0; i < n * 2; i++) {
      seen.push(R.getCurrentColor(s));
      const rolled = R.rollDice(s, 1); // 全在机场，无子可动
      assert.deepEqual(R.getLegalActions(rolled), []);
      s = R.applyAction(rolled, { type: "pass" });
    }
    const order = expected[n];
    const want = [];
    for (let i = 0; i < n * 2; i++) want.push(order[i % n]);
    assert.deepEqual(seen, want, n + " 人行动顺序");
    assert.deepEqual(s.players.map((p) => p.color), order);
  }
});

/* ============================================================================
 * 八、同色格跳 4
 * ========================================================================== */
test("同色跳格：停在同色格再前进 4 格，只跳一次；起点/最后同色格/终点通道不跳", () => {
  // 相对 3 掷 1 → 落在相对 4（自己颜色）→ 跳到 8
  let s = R.rollDice(withPlanes({ red: [3, -1, -1, -1] }), 1);
  let pre = R.getActionPreview(s, { type: "move", pieceId: 0 });
  assert.deepEqual(pre.steps, [
    { kind: "die", from: 3, to: 4 },
    { kind: "jump", from: 4, to: 8 }
  ]);
  assert.equal(pre.finalPos, 8);
  assert.equal(pre.finalRingIndex, 28);
  let next = R.applyAction(s, { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 8);
  assert.deepEqual(next.lastEvents.map((e) => e.type), ["move", "jump", "turn"]);

  // 相对 43 掷 1 → 44（同色）→ 跳 48 后停下，不再连跳
  s = R.applyAction(R.rollDice(withPlanes({ red: [43, -1, -1, -1] }), 1), { type: "move", pieceId: 0 });
  assert.equal(s.planes.red[0].pos, 48);

  // 相对 44 掷 4 → 48 是本圈最后一个同色格，不跳（48+4 会离开跑道）
  s = R.applyAction(R.rollDice(withPlanes({ red: [44, -1, -1, -1] }), 4), { type: "move", pieceId: 0 });
  assert.equal(s.planes.red[0].pos, 48);

  // 相对 40 掷 4 → 44（同色）→ 跳 48
  s = R.applyAction(R.rollDice(withPlanes({ red: [40, -1, -1, -1] }), 4), { type: "move", pieceId: 0 });
  assert.equal(s.planes.red[0].pos, 48);

  // 非自己的颜色格不跳：相对 3 掷 2 → 5（红色起点的同色序列每 4 格：5 不是 4 的倍数）
  s = R.applyAction(R.rollDice(withPlanes({ red: [3, -1, -1, -1] }), 2), { type: "move", pieceId: 0 });
  assert.equal(s.planes.red[0].pos, 5);

  // 进入终点通道后不跳：相对 48 掷 4 → 52（通道第 1 格），无 jump 事件
  const enter = R.rollDice(withPlanes({ red: [48, -1, -1, -1] }), 4);
  pre = R.getActionPreview(enter, { type: "move", pieceId: 0 });
  assert.equal(pre.finalPos, 52);
  assert.deepEqual(pre.steps, [{ kind: "die", from: 48, to: 52 }]);
  next = R.applyAction(enter, { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 52);
  assert.ok(!next.lastEvents.some((e) => e.type === "jump"));
  // 通道内前进同样没有跳：52 掷 2 → 54
  next = R.applyAction(R.rollDice(withPlanes({ red: [52, -1, -1, -1] }), 2), { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 54);

  // 起点格本身不触发跳格：起飞只到 0（见起飞测试），且后续无法因骰子落回 0
  // （0 掷 6 → 6；不存在 dieLand=0 的合法移动）。
});

test("同色跳格对四种颜色都按“相对自己的距离”生效", () => {
  for (const color of R.COLORS) {
    let s = R.createInitialState({ players: 4 });
    s.turn = s.players.findIndex((p) => p.color === color);
    s.planes[color][0].pos = 8;
    let rolled = R.rollDice(s, 4); // 8 + 4 = 12（同色）→ 跳到 16（虚线）→ 飞 12 → 28
    // 这条路径同时覆盖“跳进捷径格后飞 12 并停下”
    const pre = R.getActionPreview(rolled, { type: "move", pieceId: 0 });
    assert.deepEqual(pre.steps.map((x) => x.kind), ["die", "jump", "fly"], color);
    assert.equal(pre.finalPos, 28, color);
    const next = R.applyAction(rolled, { type: "move", pieceId: 0 });
    assert.equal(next.planes[color][0].pos, 28, color);
    // 相对 28 的格子颜色必须仍是该颜色（色序保证）
    assert.equal(R.colorAtRingIndex(R.ringIndexAt(color, 28)), color);
  }
});

/* ============================================================================
 * 九、虚线捷径（直接走到 vs 跳入）
 * ========================================================================== */
test("虚线捷径：骰子直接走到相对 16 → 飞 12（28）再跳 4（32）后停下", () => {
  for (const color of R.COLORS) {
    const s = R.createInitialState({ players: 4 });
    s.turn = s.players.findIndex((p) => p.color === color);
    s.planes[color][0].pos = 10;
    let rolled = R.rollDice(s, 6);
    const pre = R.getActionPreview(rolled, { type: "move", pieceId: 0 });
    assert.deepEqual(pre.steps, [
      { kind: "die", from: 10, to: 16 },
      { kind: "fly", from: 16, to: 28 },
      { kind: "jump", from: 28, to: 32 }
    ], color);
    assert.equal(pre.finalPos, 32, color);
    assert.equal(pre.finalRingIndex, R.ringIndexAt(color, 32), color);
    assert.equal(pre.finalRingIndex, (R.START_INDEX[color] + 32) % 52);
    const next = R.applyAction(rolled, { type: "move", pieceId: 0 });
    assert.equal(next.planes[color][0].pos, 32, color);
    assert.deepEqual(next.lastEvents.map((e) => e.type), ["move", "fly", "jump", "extra-roll"], color);
    assert.equal(R.getCurrentColor(next), color, "掷出 6 后仍是同一玩家");
  }
});

test("虚线捷径：通过跳格抵达相对 16 → 飞 12 到 28 后停下，不再跳 4", () => {
  for (const color of R.COLORS) {
    const s = R.createInitialState({ players: 4 });
    s.turn = s.players.findIndex((p) => p.color === color);
    s.planes[color][0].pos = 11;
    const rolled = R.rollDice(s, 1);
    const pre = R.getActionPreview(rolled, { type: "move", pieceId: 0 });
    assert.deepEqual(pre.steps, [
      { kind: "die", from: 11, to: 12 },
      { kind: "jump", from: 12, to: 16 },
      { kind: "fly", from: 16, to: 28 }
    ], color);
    assert.equal(pre.finalPos, 28, color);
    const next = R.applyAction(rolled, { type: "move", pieceId: 0 });
    assert.equal(next.planes[color][0].pos, 28, color);
    assert.deepEqual(next.lastEvents.map((e) => e.type), ["move", "jump", "fly", "turn"], color);
  }
  // “骰子直接落在 12 附近”的边界：相对 9 掷 3 落在 12 → 跳 16 → 飞 28（仍是跳入捷径）
  let s = R.applyAction(R.rollDice(withPlanes({ red: [9, -1, -1, -1] }), 3), { type: "move", pieceId: 0 });
  assert.equal(s.planes.red[0].pos, 28);
  // 相对 10 掷 5 落在 15（非捷径、非同色）→ 15；相对 11 掷 5 落在 16（直接落捷径）→ 32
  s = R.applyAction(R.rollDice(withPlanes({ red: [10, -1, -1, -1] }), 5), { type: "move", pieceId: 0 });
  assert.equal(s.planes.red[0].pos, 15);
  s = R.applyAction(R.rollDice(withPlanes({ red: [11, -1, -1, -1] }), 5), { type: "move", pieceId: 0 });
  assert.equal(s.planes.red[0].pos, 32);
  // 普通同色格（非捷径）照常只跳 4：相对 26 掷 6 → 32（同色）→ 跳 36
  s = R.applyAction(R.rollDice(withPlanes({ red: [26, -1, -1, -1] }), 6), { type: "move", pieceId: 0 });
  assert.equal(s.planes.red[0].pos, 36);
  // 相对 22 掷 6 → 28（同色）→ 跳 32（骰子直接落在 28 时不是飞行后的暂停，仍会跳）
  s = R.applyAction(R.rollDice(withPlanes({ red: [22, -1, -1, -1] }), 6), { type: "move", pieceId: 0 });
  assert.equal(s.planes.red[0].pos, 32);
  // 只在下车/落点结算：经过虚线格不触发。相对 15 掷 2 → 17（经过 16 但不停）→ 17
  s = R.applyAction(R.rollDice(withPlanes({ red: [15, -1, -1, -1] }), 2), { type: "move", pieceId: 0 });
  assert.equal(s.planes.red[0].pos, 17);
});

/* ============================================================================
 * 十、撞子与叠子
 * ========================================================================== */
test("撞子：落在对手飞机所在的跑道格，把该格所有对手飞机撞回机场", () => {
  // 红 0 号机在起点（相对 0），黄 0 号机在绝对格 21（黄相对 40）；红掷 1 → 绝对格 21
  let s = withPlanes({ red: [0, -1, -1, -1], yellow: [40, -1, -1, -1] });
  assert.equal((R.START_INDEX.yellow + 40) % 52, (R.START_INDEX.red + 1) % 52);
  let rolled = R.rollDice(s, 1);
  let pre = R.getActionPreview(rolled, { type: "move", pieceId: 0 });
  assert.deepEqual(pre.captures, [{ color: "yellow", pieceId: 0, from: 40 }]);
  assert.equal(pre.finalPos, 1);
  let next = R.applyAction(rolled, { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 1);
  assert.equal(next.planes.yellow[0].pos, -1, "被撞回机场");
  const cap = next.lastEvents.find((e) => e.type === "capture");
  assert.ok(cap);
  assert.equal(cap.victimColor, "yellow");
  assert.equal(cap.victimPieceId, 0);
  assert.equal(cap.atRingIndex, 21);
  assert.deepEqual(next.lastEvents.map((e) => e.type), ["move", "capture", "turn"]);

  // 同格叠了两架敌机：全部回机场；相邻格的敌机不受影响
  s = withPlanes({ red: [0, -1, -1, -1], yellow: [40, 40, 41, -1] });
  rolled = R.rollDice(s, 1);
  pre = R.getActionPreview(rolled, { type: "move", pieceId: 0 });
  assert.deepEqual(pre.captures.map((c) => c.pieceId), [0, 1]);
  next = R.applyAction(rolled, { type: "move", pieceId: 0 });
  assert.deepEqual(next.planes.yellow.map((p) => p.pos), [-1, -1, 41, -1]);
  assert.equal(next.lastEvents.filter((e) => e.type === "capture").length, 2);

  // 路过不撞：红在相对 0，黄在绝对 22（红相对 2）；红掷 3 到相对 3（绝对 23）→ 只路过，不撞
  s = withPlanes({ red: [0, -1, -1, -1], yellow: [41, -1, -1, -1] });
  next = R.applyAction(R.rollDice(s, 3), { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 3);
  assert.equal(next.planes.yellow[0].pos, 41, "经过不撞子");
  // 失败示例不是“全撞”：黄在绝对 24（黄相对 43），红掷 3 落在绝对 23（不是同色，不跳）→ 不撞
  s = withPlanes({ red: [0, -1, -1, -1], yellow: [43, -1, -1, -1] });
  next = R.applyAction(R.rollDice(s, 3), { type: "move", pieceId: 0 });
  assert.equal((R.START_INDEX.yellow + 43) % 52, 24);
  assert.equal((R.START_INDEX.red + 3) % 52, 23);
  assert.equal(next.planes.red[0].pos, 3);
  assert.equal(next.planes.yellow[0].pos, 43);
});

test("撞子只在最终落点：跳格/飞行途中经过的敌机不撞，落点上的才撞", () => {
  // 红 0 号机相对 11，掷 1：骰子落 12（绝对 32），跳 16（绝对 36），飞 28（绝对 48）后停。
  const s = withPlanes({
    red: [11, -1, -1, -1],
    yellow: [51, 3, 13, 15] // 绝对 32 / 36 / 46 / 48
  });
  for (const [i, abs] of [[0, 32], [1, 36], [2, 46], [3, 48]]) {
    assert.equal((R.START_INDEX.yellow + s.planes.yellow[i].pos) % 52, abs);
  }
  const rolled = R.rollDice(s, 1);
  const pre = R.getActionPreview(rolled, { type: "move", pieceId: 0 });
  assert.equal(pre.finalPos, 28);
  assert.deepEqual(pre.captures.map((c) => c.pieceId), [3], "只有最终落点（黄 3 号机，绝对 48）被撞");
  const next = R.applyAction(rolled, { type: "move", pieceId: 0 });
  assert.deepEqual(next.planes.yellow.map((p) => p.pos), [51, 3, 13, -1]);
  assert.equal(next.planes.red[0].pos, 28);
});

test("叠子：同色可叠在同一格，无保护；落点上的敌方叠子全部回机场", () => {
  // 同色叠子：红 0 在相对 5，红 1 在相对 2，掷 3 → 红 1 落在相对 5，与红 0 同格
  let s = withPlanes({ red: [5, 2, -1, -1] });
  let next = R.applyAction(R.rollDice(s, 3), { type: "move", pieceId: 1 });
  assert.equal(next.planes.red[0].pos, 5);
  assert.equal(next.planes.red[1].pos, 5);
  assert.ok(!next.lastEvents.some((e) => e.type === "capture"), "落到自己飞机上不撞子");
  // 之后己方飞机可再叠进来（3 架同格）
  s = withPlanes({ red: [5, 5, 2, -1] });
  next = R.applyAction(R.rollDice(s, 3), { type: "move", pieceId: 2 });
  assert.deepEqual(next.planes.red.map((p) => p.pos), [5, 5, 5, -1]);
  // 敌方落在 3 架叠子上：3 架全部回机场。
  // 红三架叠在相对 6（绝对 26，格色为蓝，这样黄落在上面不会触发黄的同色跳）；
  // 黄 0 号机摆在绝对 25（黄相对 44），掷 1 → 落在绝对 26。
  const stacked = withPlanes({ red: [6, 6, 6, -1], yellow: [44, -1, -1, -1] }, 2);
  stacked.turn = 1; // 轮到黄方
  assert.equal(R.ringIndexAt("red", 6), 26);
  assert.equal(R.ringIndexAt("yellow", 44), 25);
  assert.equal(R.colorAtRingIndex(26), "blue");
  assert.equal(R.getCurrentColor(stacked), "yellow");
  const rolled = R.rollDice(stacked, 1);
  expectRule(() => R.applyAction(rolled, { type: "takeoff", pieceId: 1 }), "E_TAKEOFF_NEEDS_SIX");
  const capture = R.applyAction(rolled, { type: "move", pieceId: 0 });
  assert.deepEqual(capture.planes.red.map((p) => p.pos), [-1, -1, -1, -1], "三架叠子全部被撞回机场");
  assert.equal(capture.planes.yellow[0].pos, 45, "黄 0 号机自己落在绝对 26（相对 45）");
  assert.equal(capture.lastEvents.filter((e) => e.type === "capture").length, 3);
});

test("起飞落点也撞子，但起飞不触发同色跳 / 虚线飞", () => {
  // 红起点绝对 20；黄 0 号机放在绝对 20（黄相对 39）
  const s = withPlanes({ yellow: [39, -1, -1, -1] });
  assert.equal((R.START_INDEX.yellow + 39) % 52, R.START_INDEX.red);
  const rolled = R.rollDice(s, 6);
  const pre = R.getActionPreview(rolled, { type: "takeoff", pieceId: 1 });
  assert.equal(pre.type, "takeoff");
  assert.equal(pre.finalPos, 0, "起飞只到起点，不因为起点是本色格就跳到 4");
  assert.deepEqual(pre.steps, [{ kind: "takeoff", from: -1, to: 0 }]);
  assert.deepEqual(pre.captures, [{ color: "yellow", pieceId: 0, from: 39 }], "起飞落点上的敌机被撞回");
  const next = R.applyAction(rolled, { type: "takeoff", pieceId: 1 });
  assert.equal(next.planes.red[1].pos, 0);
  assert.equal(next.planes.yellow[0].pos, -1);
  const events = next.lastEvents.map((e) => e.type);
  assert.deepEqual(events, ["takeoff", "capture", "extra-roll"]);
});

/* ============================================================================
 * 十一、终点通道、精确到达与胜负
 * ========================================================================== */
test("进入终点通道：52..57 为 6 格通道；通道内不跳、不被撞", () => {
  let s = withPlanes({ red: [50, -1, -1, -1] });
  let next = R.applyAction(R.rollDice(s, 2), { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 52, "50+2 进入通道第 1 格");
  s = withPlanes({ red: [51, -1, -1, -1] });
  next = R.applyAction(R.rollDice(s, 6), { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 57, "51+6 到通道最后一格");
  const rolled = R.rollDice(withPlanes({ red: [54, -1, -1, -1] }), 3);
  const pre = R.getActionPreview(rolled, { type: "move", pieceId: 0 });
  assert.deepEqual(pre.steps, [{ kind: "die", from: 54, to: 57 }]);
  assert.equal(pre.finalPos, 57);
  // 对手飞机在另一颜色的通道里不可能被红撞到：黄 55 与红 50→52 无交集
  s = withPlanes({ red: [50, -1, -1, -1], yellow: [55, -1, -1, -1] });
  next = R.applyAction(R.rollDice(s, 2), { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 52);
  assert.equal(next.planes.yellow[0].pos, 55);
  assert.ok(!next.lastEvents.some((e) => e.type === "capture"));
});

test("精确到达：55+3=58 到达终点；点数超出该机不能移动（不回弹、不自动选别的飞机）", () => {
  // 恰好到达
  let s = R.rollDice(withPlanes({ red: [55, -1, -1, -1] }), 3);
  let pre = R.getActionPreview(s, { type: "move", pieceId: 0 });
  assert.equal(pre.finalPos, 58);
  assert.equal(pre.finished, true);
  assert.equal(pre.win, false, "其他 3 架还在机场，不能获胜");
  let next = R.applyAction(s, { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 58);
  assert.deepEqual(next.lastEvents.map((e) => e.type), ["move", "finish", "turn"]);
  assert.equal(next.phase, "roll");
  assert.equal(R.getCurrentColor(next), "yellow");

  // 超出：getActionPreview 抛 E_OVERSHOOT；有其他可动飞机时 getLegalActions 不含超出的那架
  s = withPlanes({ red: [56, 0, -1, -1] });
  let rolled = R.rollDice(s, 3);
  assert.deepEqual(actionsOf(rolled), ["move:1"], "0 号机 56+3 超出不能走；1 号机可走");
  expectRule(() => R.getActionPreview(rolled, { type: "move", pieceId: 0 }), "E_OVERSHOOT");
  expectRule(() => R.applyAction(rolled, { type: "move", pieceId: 0 }), "E_OVERSHOOT");
  next = R.applyAction(rolled, { type: "move", pieceId: 1 });
  assert.equal(next.planes.red[0].pos, 56, "超出的飞机原地不动");
  assert.equal(next.planes.red[1].pos, 3);

  // 只有超出的一架：无合法动作 → 只能 pass
  rolled = R.rollDice(withPlanes({ red: [56, -1, -1, -1] }), 3);
  assert.deepEqual(R.getLegalActions(rolled), []);
  const passed = R.applyAction(rolled, { type: "pass" });
  assert.equal(passed.planes.red[0].pos, 56);
  assert.equal(R.getCurrentColor(passed), "yellow");

  // 已经到终点的飞机不能再动
  rolled = R.rollDice(withPlanes({ red: [58, 0, -1, -1] }), 1);
  assert.deepEqual(actionsOf(rolled), ["move:1"]);
  expectRule(() => R.getActionPreview(rolled, { type: "move", pieceId: 0 }), "E_PIECE_FINISHED");

  // 精确进终点后不额外奖励掷骰：用 6 点恰好到达（52+6=58）→ 掷出 6 的奖励仍在，但不因为“到终点”额外多给
  rolled = R.rollDice(withPlanes({ red: [52, -1, -1, -1] }), 6);
  next = R.applyAction(rolled, { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 58);
  assert.equal(next.consecutiveSixes, 1);
  assert.deepEqual(next.lastEvents.map((e) => e.type), ["move", "finish", "extra-roll"]);
  // 用非 6 点到达终点：正常换人，没有奖励
  next = R.applyAction(R.rollDice(withPlanes({ red: [55, -1, -1, -1] }), 3), { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 58);
  assert.equal(R.getCurrentColor(next), "yellow");
});

test("胜负：4 架全部到终点立即获胜（先完成者胜），之后任何动作都被拒绝", () => {
  // 3 架已到终点不算赢
  let rolled = R.rollDice(withPlanes({ red: [58, 58, 58, 0] }), 1);
  let next = R.applyAction(rolled, { type: "move", pieceId: 3 });
  assert.equal(next.phase, "roll");
  assert.equal(next.winner, null);
  assert.equal(R.getCurrentColor(next), "yellow");
  // 第 4 架到达 → 立即获胜
  rolled = R.rollDice(withPlanes({ red: [58, 58, 58, 57] }), 1);
  const pre = R.getActionPreview(rolled, { type: "move", pieceId: 3 });
  assert.equal(pre.win, true);
  const win = R.applyAction(rolled, { type: "move", pieceId: 3 });
  assert.equal(win.planes.red[3].pos, 58);
  assert.equal(win.phase, "over");
  assert.equal(win.winner, "red");
  assert.equal(win.endReason, "all-finished");
  assert.equal(win.dice, null);
  assert.equal(win.consecutiveSixes, 0);
  assert.equal(R.getCurrentColor(win), "red");
  assert.deepEqual(win.lastEvents.map((e) => e.type), ["move", "finish", "win"]);
  assert.deepEqual(R.getLegalActions(win), []);
  expectRule(() => R.rollDice(win, 6), "E_GAME_OVER");
  expectRule(() => R.applyAction(win, { type: "pass" }), "E_GAME_OVER");
  expectRule(() => R.applyAction(win, { type: "move", pieceId: 0 }), "E_GAME_OVER");
  expectRule(() => R.resign(win), "E_GAME_OVER");
  expectRule(() => R.getActionPreview(win, { type: "move", pieceId: 3 }), "E_GAME_OVER");

  // 掷出 6 恰好让第 4 架到达：立即获胜，不进入“再掷一次”
  rolled = R.rollDice(withPlanes({ red: [58, 58, 58, 52] }), 6);
  const win6 = R.applyAction(rolled, { type: "move", pieceId: 3 });
  assert.equal(win6.phase, "over");
  assert.equal(win6.winner, "red");
  assert.deepEqual(win6.lastEvents.map((e) => e.type), ["move", "finish", "win"]);
  assert.ok(!win6.lastEvents.some((e) => e.type === "extra-roll"));
  R.validateState(win6);

  // 黄方先完成：红方掷 1 让黄方获胜？不——轮流行动，黄方自己回合完成即胜
  let s = withPlanes({ red: [0, -1, -1, -1], yellow: [58, 58, 58, 57] });
  s = R.rollDice(s, 6);
  s = R.applyAction(s, { type: "takeoff", pieceId: 1 }); // 红方多一架在场，随后轮到黄方
  // 红掷 6 后、再掷：这里直接构造轮到黄方且黄 57 的场面
  let yellowWinState = R.createInitialState({ players: 2 });
  yellowWinState.turn = 1;
  yellowWinState.planes.yellow = [{ pos: 58 }, { pos: 58 }, { pos: 58 }, { pos: 57 }];
  R.validateState(yellowWinState);
  const yw = R.applyAction(R.rollDice(yellowWinState, 1), { type: "move", pieceId: 3 });
  assert.equal(yw.phase, "over");
  assert.equal(yw.winner, "yellow");
  assert.equal(yw.endReason, "all-finished");
});

/* ============================================================================
 * 十二、连续 6 与奖励再掷
 * ========================================================================== */
test("连续 6：第 3 个 6 的动作照常执行，之后立即换人（不罚回、不再奖励掷骰）", () => {
  let s = initial(4);
  // 第 1 个 6：起飞 0 号机
  s = R.rollDice(s, 6);
  assert.equal(s.consecutiveSixes, 1);
  s = R.applyAction(s, { type: "takeoff", pieceId: 0 });
  assert.equal(s.phase, "roll");
  assert.equal(s.turn, 0);
  assert.equal(s.consecutiveSixes, 1);
  // 第 2 个 6：移动 0 号机 6 格（相对 6）
  s = R.rollDice(s, 6);
  assert.equal(s.consecutiveSixes, 2);
  s = R.applyAction(s, { type: "move", pieceId: 0 });
  assert.equal(s.planes.red[0].pos, 6);
  assert.equal(s.turn, 0);
  assert.equal(s.phase, "roll");
  assert.equal(s.consecutiveSixes, 2);
  // 第 3 个 6：0 号机 6 → 12（同色）→ 跳 16（捷径）→ 飞 28 后停；动作执行完就换人
  s = R.rollDice(s, 6);
  assert.equal(s.consecutiveSixes, 3);
  assert.ok(s.lastEvents.some((e) => e.type === "third-six"), "掷出第 3 个 6 时有事件提示");
  const pre = R.getActionPreview(s, { type: "move", pieceId: 0 });
  assert.equal(pre.finalPos, 28);
  assert.equal(pre.steps.map((x) => x.kind).join(","), "die,jump,fly");
  const before = snapshot(s);
  const third = R.applyAction(s, { type: "move", pieceId: 0 });
  assert.equal(snapshot(s), before);
  assert.equal(third.planes.red[0].pos, 28);
  assert.equal(third.phase, "roll");
  assert.equal(R.getCurrentColor(third), "yellow", "第 3 个 6 行动后轮到下家");
  assert.equal(third.turn, 1);
  assert.equal(third.dice, null);
  assert.equal(third.consecutiveSixes, 0);
  assert.deepEqual(third.lastEvents.map((e) => e.type), ["move", "jump", "fly", "third-six-end", "turn"]);
  assert.ok(!third.lastEvents.some((e) => e.type === "extra-roll"));
  R.validateState(third);
});

test("连续 6：第 3 个 6 后无子可动 → pass 立即换人；前两个 6 无子可动仍可再掷", () => {
  // 红 4 架全在终点通道 54..57：掷 6 时每一架都超出终点（且无停场飞机）→ 无合法动作
  let s = withPlanes({ red: [54, 55, 56, 57] });
  for (let i = 0; i < 3; i++) {
    s = R.rollDice(s, 6);
    assert.deepEqual(R.getLegalActions(s), [], "第 " + (i + 1) + " 个 6 都没有合法动作");
    assert.equal(s.consecutiveSixes, i + 1);
    s = R.applyAction(s, { type: "pass" });
    if (i < 2) {
      assert.equal(s.phase, "roll");
      assert.equal(s.turn, 0, "前两个 6 让过后仍由红方再掷");
      assert.equal(s.consecutiveSixes, i + 1);
      assert.equal(s.lastEvents[s.lastEvents.length - 1].type, "extra-roll");
    } else {
      assert.equal(s.phase, "roll");
      assert.equal(s.turn, 1, "第 3 个 6 让过后轮到黄方");
      assert.equal(R.getCurrentColor(s), "yellow");
      assert.equal(s.consecutiveSixes, 0);
      assert.deepEqual(s.lastEvents.map((e) => e.type), ["pass", "third-six-end", "turn"]);
    }
  }
});

test("奖励再掷只来自 6：撞子/到达终点不额外奖励；非 6 即使撞子也换人", () => {
  // 红掷 1 撞黄 → 没有 extra-roll，轮到黄
  let s = withPlanes({ red: [0, -1, -1, -1], yellow: [40, -1, -1, -1] });
  let next = R.applyAction(R.rollDice(s, 1), { type: "move", pieceId: 0 });
  assert.equal(next.turn, 1);
  assert.ok(!next.lastEvents.some((e) => e.type === "extra-roll"));
  assert.deepEqual(next.lastEvents.map((e) => e.type), ["move", "capture", "turn"]);
  // 红掷 6 撞黄（撞子发生在 6 的移动上）→ 有 extra-roll 是因为 6，不是因为撞子
  s = withPlanes({ red: [4, -1, -1, -1, ], yellow: [44, -1, -1, -1] });
  // 红相对 4 + 6 = 10；黄相对 44 的绝对格 = 33+44=77%52=25；红相对 10 的绝对格=20+10=30，不相等
  // 重新摆：目标绝对格 30 → 黄相对 (30-33+52)%52=49
  s.planes.yellow[0].pos = 49;
  R.validateState(s);
  const rolled6 = R.rollDice(s, 6);
  assert.deepEqual(actionsOf(rolled6), ["move:0", "takeoff:1", "takeoff:2", "takeoff:3"]);
  next = R.applyAction(rolled6, { type: "move", pieceId: 0 });
  assert.equal(next.planes.red[0].pos, 10);
  assert.equal(next.planes.yellow[0].pos, -1);
  assert.deepEqual(next.lastEvents.map((e) => e.type), ["move", "capture", "extra-roll"]);
  assert.equal(next.consecutiveSixes, 1);
  assert.equal(next.turn, 0);
});

/* ============================================================================
 * 十三、认输
 * ========================================================================== */
test("认输：仅 2 人局、仅当前行动者；对方获胜并记 endReason=resign", () => {
  let s = initial(2);
  let next = R.resign(s);
  assert.equal(next.phase, "over");
  assert.equal(next.winner, "yellow");
  assert.equal(next.endReason, "resign");
  assert.equal(next.dice, null);
  assert.equal(next.consecutiveSixes, 0);
  assert.equal(next.actionCount, s.actionCount + 1);
  assert.deepEqual(next.lastEvents.map((e) => e.type), ["resign", "win"]);
  assert.equal(next.lastEvents[0].color, "red");
  assert.equal(next.lastEvents[0].winner, "yellow");
  assert.equal(s.phase, "roll", "不修改原状态");
  R.validateState(next);
  expectRule(() => R.rollDice(next, 1), "E_GAME_OVER");

  // 行动中也随时可以认输
  const mid = R.rollDice(initial(2), 6);
  assert.equal(mid.phase, "move");
  const midResign = R.resign(mid);
  assert.equal(midResign.winner, "yellow");
  assert.equal(midResign.dice, null);
  // 轮到黄方时由红方认输 → 不是当前行动者
  let yellowTurn = R.applyAction(R.rollDice(initial(2), 1), { type: "pass" });
  assert.equal(R.getCurrentColor(yellowTurn), "yellow");
  expectRule(() => R.resign(yellowTurn, "red"), "E_NOT_YOUR_TURN");
  expectRule(() => R.resign(yellowTurn, "blue"), "E_NOT_A_PLAYER");
  assert.equal(R.resign(yellowTurn).winner, "red", "黄方认输则红方获胜");

  // 3 人 / 4 人局不设认输（不淘汰玩家）
  expectRule(() => R.resign(initial(3)), "E_RESIGN_ONLY_TWO");
  expectRule(() => R.resign(initial(4)), "E_RESIGN_ONLY_TWO");
  expectRule(() => R.resign(initial(3), "red"), "E_RESIGN_ONLY_TWO");
});

/* ============================================================================
 * 十四、状态序列化、校验、公共视图
 * ========================================================================== */
test("JSON 序列化：任意游戏中状态可 JSON 往返并继续游戏；函数输入不会被污染", () => {
  let s = initial(3);
  s = R.rollDice(s, 6);
  s = R.applyAction(s, { type: "takeoff", pieceId: 0 });
  s = R.rollDice(s, 2);
  s = R.applyAction(s, { type: "move", pieceId: 0 });
  const json = JSON.stringify(s);
  const parsed = JSON.parse(json);
  assert.deepEqual(parsed, s);
  R.validateState(parsed);
  // 在反序列化后的状态上继续走，结果与在原始状态上继续走完全一致
  const fromParsed = R.applyAction(R.rollDice(parsed, 6), { type: "takeoff", pieceId: 1 });
  const fromOrig = R.applyAction(R.rollDice(s, 6), { type: "takeoff", pieceId: 1 });
  assert.deepEqual(fromParsed, fromOrig);
  // getPublicState/restoreState 往返
  assert.deepEqual(R.restoreState(json), R.getPublicState(s));
  assert.deepEqual(R.restoreState(R.getPublicState(s)), R.getPublicState(s));
  expectRule(() => R.restoreState("{not json"), "E_INVALID_STATE");
  expectRule(() => R.restoreState("[]"), "E_INVALID_STATE");
});

test("getPublicState：白名单脱敏（去掉未知字段），restoreState 可重新载入", () => {
  const s = initial(2);
  s.secret = "do-not-broadcast";
  s.players[0].secret = 42;
  s.planes.red[0].secret = { hidden: true };
  s.planes.purple = [{ pos: 0 }];
  s.lastEvents = [{ type: "note", secret: "x" }];
  R.validateState(s, "含额外字段的状态仍应通过校验（校验只检查必需字段）");
  const pub = R.getPublicState(s);
  assert.equal(pub.secret, undefined);
  assert.equal(pub.players[0].secret, undefined);
  assert.equal(pub.planes.red[0].secret, undefined);
  assert.equal(pub.planes.purple, undefined);
  assert.equal("secret" in pub.planes.red[0], false);
  assert.deepEqual(pub.lastEvents, [{ type: "note", secret: "x" }]);
  assert.notEqual(pub, s);
  assert.notEqual(pub.planes.red, s.planes.red);
  // 修改公开视图不影响原状态
  pub.planes.red[0].pos = 30;
  assert.equal(s.planes.red[0].pos, -1);
  // 没有 name 的玩家由 getPublicState 补默认名
  delete s.players[1].name;
  R.validateState(s);
  assert.equal(R.getPublicState(s).players[1].name, "黄方");
  // 恢复后的状态可正常继续游戏
  const restored = R.restoreState(R.getPublicState(s));
  const next = R.rollDice(restored, 6);
  assert.equal(next.dice, 6);
});

test("validateState：版本/玩家/颜色/起点/飞机数量/位置/回合/阶段/骰子/连续6/胜者/计数/事件逐项拒绝", () => {
  const base = () => initial(2);
  const cases = [
    ["非对象", null, "E_INVALID_STATE"],
    ["数组", [], "E_INVALID_STATE"],
    ["版本", (() => { const s = base(); s.version = 2; return s; })(), "E_INVALID_STATE"],
    ["玩家太少", (() => { const s = base(); s.players = s.players.slice(0, 1); s.planes = { red: s.planes.red }; return s; })(), "E_INVALID_STATE"],
    ["颜色重复", (() => { const s = base(); s.players[1].color = "red"; s.players[1].startIndex = 20; return s; })(), "E_INVALID_STATE"],
    ["未知颜色", (() => { const s = base(); s.players[0].color = "purple"; return s; })(), "E_INVALID_STATE"],
    ["起点不一致", (() => { const s = base(); s.players[0].startIndex = 0; return s; })(), "E_INVALID_STATE"],
    ["名字类型", (() => { const s = base(); s.players[0].name = 7; return s; })(), "E_INVALID_STATE"],
    ["planes 缺失", (() => { const s = base(); s.planes = null; return s; })(), "E_INVALID_STATE"],
    ["飞机数量", (() => { const s = base(); s.planes.red = s.planes.red.slice(0, 3); return s; })(), "E_INVALID_STATE"],
    ["飞机位置越界", (() => { const s = base(); s.planes.red[0].pos = 59; return s; })(), "E_INVALID_STATE"],
    ["飞机位置过小", (() => { const s = base(); s.planes.red[0].pos = -2; return s; })(), "E_INVALID_STATE"],
    ["飞机位置非整数", (() => { const s = base(); s.planes.red[0].pos = 1.5; return s; })(), "E_INVALID_STATE"],
    ["turn 越界", (() => { const s = base(); s.turn = 2; return s; })(), "E_INVALID_STATE"],
    ["turn 负数", (() => { const s = base(); s.turn = -1; return s; })(), "E_INVALID_STATE"],
    ["phase 非法", (() => { const s = base(); s.phase = "moving"; return s; })(), "E_INVALID_STATE"],
    ["roll 阶段带骰子", (() => { const s = base(); s.dice = 3; return s; })(), "E_INVALID_STATE"],
    ["move 阶段缺骰子", (() => { const s = base(); s.phase = "move"; return s; })(), "E_INVALID_STATE"],
    ["move 阶段骰子越界", (() => { const s = R.rollDice(base(), 3); s.dice = 7; return s; })(), "E_INVALID_STATE"],
    ["连续6超上限", (() => { const s = R.rollDice(base(), 6); s.consecutiveSixes = 4; return s; })(), "E_INVALID_STATE"],
    ["roll 阶段连续6=3", (() => { const s = base(); s.consecutiveSixes = 3; return s; })(), "E_INVALID_STATE"],
    ["actionCount 负数", (() => { const s = base(); s.actionCount = -1; return s; })(), "E_INVALID_STATE"],
    ["actionCount 非整数", (() => { const s = base(); s.actionCount = 0.5; return s; })(), "E_INVALID_STATE"],
    ["lastEvents 非数组", (() => { const s = base(); s.lastEvents = {}; return s; })(), "E_INVALID_STATE"],
    ["未结束却有胜者", (() => { const s = base(); s.winner = "red"; return s; })(), "E_INVALID_STATE"],
    ["未结束却有原因", (() => { const s = base(); s.endReason = "resign"; return s; })(), "E_INVALID_STATE"],
    ["结束但无胜者", (() => { const s = base(); s.phase = "over"; return s; })(), "E_INVALID_STATE"],
    ["结束但胜者不是本局玩家", (() => { const s = base(); s.phase = "over"; s.winner = "green"; s.endReason = "resign"; return s; })(), "E_INVALID_STATE"],
    ["结束但原因非法", (() => { const s = base(); s.phase = "over"; s.winner = "red"; s.endReason = "timeout"; return s; })(), "E_INVALID_STATE"],
    ["结束却带骰子", (() => { const s = base(); s.phase = "over"; s.winner = "red"; s.endReason = "resign"; s.dice = 3; return s; })(), "E_INVALID_STATE"]
  ];
  for (const [label, state, code] of cases) {
    expectRule(() => R.validateState(state), code, label);
  }
  // 合法结束状态
  const won = R.applyAction(R.rollDice(withPlanes({ red: [58, 58, 58, 57] }), 1), { type: "move", pieceId: 3 });
  R.validateState(won);
  const resigned = R.resign(base());
  R.validateState(resigned);
  // 额外的 planes 颜色不影响合法性（公共视图会丢弃）
  const extra = base();
  extra.planes.green = [{ pos: -1 }, { pos: -1 }, { pos: -1 }, { pos: -1 }];
  R.validateState(extra);
});

test("不可变：applyAction/rollDice/预演/认输都不修改输入；冻结状态也能调用", () => {
  const s = R.rollDice(withPlanes({ red: [11, -1, -1, -1], yellow: [15, -1, -1, -1] }), 1);
  deepFreeze(s);
  const before = snapshot(s);
  const legal = R.getLegalActions(s);
  assert.deepEqual(legal.map((a) => a.type + ":" + a.pieceId), ["move:0"]);
  const pre = R.getActionPreview(s, { type: "move", pieceId: 0 });
  assert.equal(pre.finalPos, 28);
  const next = R.applyAction(s, { type: "move", pieceId: 0 });
  assert.notEqual(next, s);
  assert.equal(snapshot(s), before, "冻结输入未被修改");
  assert.equal(next.planes.red[0].pos, 28);
  // 冻结的 roll 状态也能掷骰
  const frozenRoll = deepFreeze(initial(2));
  const rolled = R.rollDice(frozenRoll, 6);
  assert.equal(rolled.dice, 6);
  assert.equal(frozenRoll.phase, "roll");
  // 冻结的结束状态可以校验与读取
  deepFreeze(next);
  R.validateState(next);
  assert.equal(R.getCurrentColor(next), "yellow");
});

/* ============================================================================
 * 十五、整局模拟（确定性随机 + 不变量 + 预演与执行一致）
 * ========================================================================== */
test("整局模拟：固定种子随机对局能走完，全程状态合法，预演与实际执行一致", () => {
  const plan = [
    { players: 2, games: 6 },
    { players: 3, games: 4 },
    { players: 4, games: 4 }
  ];
  let completed = 0;
  let unfinished = 0;
  let totalSteps = 0;
  for (const { players, games } of plan) {
    for (let g = 0; g < games; g++) {
      const rng = mulberry32(0xA1B2C3 + players * 1000 + g);
      let state = R.createInitialState({ players });
      const seenColors = state.players.map((p) => p.color);
      let steps = 0;
      while (state.phase !== "over" && steps < 30000) {
        R.validateState(state);
        assert.ok(R.COLORS.indexOf(R.getCurrentColor(state)) >= 0);
        const before = snapshot(state);
        if (state.phase === "roll") {
          const prevActionCount = state.actionCount;
          state = R.rollDice(state, rng);
          assert.equal(state.phase, "move");
          assert.equal(state.actionCount, prevActionCount + 1);
          assert.ok(state.dice >= 1 && state.dice <= 6);
        } else {
          const legal = R.getLegalActions(state);
          let action;
          if (legal.length === 0) {
            action = { type: "pass" };
          } else {
            const moves = legal.filter((a) => a.type === "move");
            const takeoffs = legal.filter((a) => a.type === "takeoff");
            const useMove = moves.length > 0 && (takeoffs.length === 0 || rng() < 0.82);
            const pool = useMove ? moves : takeoffs;
            action = pool[Math.floor(rng() * pool.length)];
          }
          const pre = R.getActionPreview(state, action);
          const prevTurn = state.turn;
          const next = R.applyAction(state, action);
          R.validateState(next);
          assert.equal(next.actionCount, state.actionCount + 1);
          if (action.type === "pass") {
            assert.deepEqual(next.planes, state.planes, "pass 不改变飞机位置（结构化相等）");
          } else {
            assert.equal(next.planes[action.color][action.pieceId].pos, pre.finalPos, "预演落点=实际落点");
            // 每个被预演撞回的对手飞机，执行后都在机场；没被预演的对手飞机位置不变
            for (const color of seenColors) {
              if (color === action.color) continue;
              for (let i = 0; i < 4; i++) {
                const wasCaptured = pre.captures.some((c) => c.color === color && c.pieceId === i);
                if (wasCaptured) assert.equal(next.planes[color][i].pos, -1, "预演撞回的敌机应回机场");
                else assert.equal(next.planes[color][i].pos, state.planes[color][i].pos, "未撞的敌机不应移动");
              }
            }
            if (pre.win) {
              assert.equal(next.phase, "over");
              assert.equal(next.winner, action.color);
            }
          }
          if (next.phase === "over") {
            assert.notEqual(action.type, "pass", "pass 不应直接结束对局");
            assert.equal(next.winner, action.color);
          } else {
            // 行动后的回合/奖励规则
            const wasSix = state.dice === 6;
            if (wasSix && state.consecutiveSixes < 3) {
              assert.equal(next.turn, prevTurn, "6 奖励再掷：同一玩家");
              assert.equal(next.phase, "roll");
              assert.equal(next.consecutiveSixes, state.consecutiveSixes);
            } else {
              assert.equal(next.turn, (prevTurn + 1) % players, "无奖励时轮到下家");
              assert.equal(next.phase, "roll");
              assert.equal(next.consecutiveSixes, 0);
            }
          }
          state = next;
        }
        assert.equal(snapshot(state) !== before, true, "每次转换都产生新状态");
        steps++;
      }
      totalSteps += steps;
      R.validateState(state);
      if (state.phase === "over") {
        assert.equal(state.endReason, "all-finished", "随机对局只应因完成而结束");
        assert.ok(seenColors.includes(state.winner));
        assert.ok(state.planes[state.winner].every((p) => p.pos === 58), "胜者 4 架都应到终点");
        completed++;
      } else {
        unfinished++;
      }
    }
  }
  assert.ok(totalSteps > 0);
  assert.equal(completed + unfinished, plan.reduce((n, p) => n + p.games, 0));
  assert.equal(unfinished, 0, "所有固定种子对局都应在 30000 步内完成；未完成 " + unfinished);
  assert.equal(completed, 14);
});

/* ============================================================================
 * 十六、API 一图流（导出清单存在性 + 返回结构形状）
 * ========================================================================== */
test("动作/预演返回结构稳定（供页面与联机适配器依赖）", () => {
  let s = initial(4);
  s = R.rollDice(s, 6);
  const legal = R.getLegalActions(s);
  assert.equal(legal.length, 4);
  for (const a of legal) {
    assert.deepEqual(Object.keys(a).sort(), ["color", "pieceId", "type"]);
    assert.equal(a.type, "takeoff");
    const p = R.getActionPreview(s, a);
    assert.equal(p.type, "takeoff");
    assert.equal(p.color, "red");
    assert.equal(typeof p.pieceId, "number");
    assert.equal(p.finalPos, 0);
    assert.ok(Array.isArray(p.steps));
    assert.ok(Array.isArray(p.captures));
    assert.equal(typeof p.finished, "boolean");
    assert.equal(typeof p.win, "boolean");
  }
  // 拿到 action 后直接 applyAction 必须成功（适配器可以直接把 getLegalActions 的条目回传）
  const next = R.applyAction(s, legal[1]);
  assert.equal(next.planes.red[1].pos, 0);
  // 预演返回副本，不影响状态
  const p = R.getActionPreview(s, legal[0]);
  p.finalPos = 99;
  p.steps[0].to = 99;
  assert.equal(R.applyAction(s, legal[0]).planes.red[0].pos, 0);
});


/* ============================================================================
 * 十七、终局完整名次（第十轮）：第 1 名=胜者；其余按 到达终点架数 → 总进度 → 座位顺序
 * ========================================================================== */
test("名次：4 人局自然终局写入 state.ranking，胜者第 1，其余按到达架数→总进度→座位排序", () => {
  // 红方 3 架已到终点、1 架在 57，掷 1 恰好到 58 获胜；黄/蓝同为 2 架到终点，黄总进度更高；绿 1 架。
  const s = withPlanes({
    red: [58, 58, 58, 57],
    yellow: [58, 58, 51, 20],
    blue: [58, 58, 40, 10],
    green: [58, 30, 20, 10]
  }, 4);
  s.phase = "move"; s.dice = 1;
  const won = R.applyAction(s, { type: "move", pieceId: 3 });
  assert.equal(won.phase, "over");
  assert.equal(won.winner, "red");
  assert.deepEqual(won.ranking, ["red", "yellow", "blue", "green"]);
  R.validateState(won);
  const rank = R.getRanking(won);
  assert.deepEqual(rank.map((r) => r.color), ["red", "yellow", "blue", "green"]);
  assert.deepEqual(rank.map((r) => r.rank), [1, 2, 3, 4]);
  assert.equal(rank[0].winner, true);
  assert.equal(rank[0].done, 4);
  assert.equal(rank[0].progress, 59 * 4);
  assert.equal(rank[1].done, 2);
  assert.equal(rank[1].progress, 59 + 59 + 52 + 21);
  assert.equal(rank[1].winner, false);
  // 公开视图与 JSON 往返都带 ranking；restoreState 后一致
  const pub = R.getPublicState(won);
  assert.deepEqual(pub.ranking, ["red", "yellow", "blue", "green"]);
  assert.deepEqual(R.restoreState(JSON.stringify(pub)).ranking, ["red", "yellow", "blue", "green"]);
  // 公开视图返回副本，改它不影响 state
  pub.ranking[1] = "green";
  assert.equal(won.ranking[1], "yellow");

  // 到达终点架数优先于总进度：黄 1 架到终点但进度高，蓝 2 架到终点但进度低 → 蓝在前
  const s2 = withPlanes({
    red: [58, 58, 58, 57],
    yellow: [58, 50, 40, 30],
    blue: [58, 58, 0, -1],
    green: [0, -1, -1, -1]
  }, 4);
  s2.phase = "move"; s2.dice = 1;
  const won2 = R.applyAction(s2, { type: "move", pieceId: 3 });
  assert.deepEqual(won2.ranking, ["red", "blue", "yellow", "green"]);
  assert.equal(R.getRanking(won2)[1].done, 2);
  assert.equal(R.getRanking(won2)[2].done, 1);

  // 到达架数与总进度都相同 → 按座位顺序（红=0 < 黄=1 < 蓝=2 < 绿=3）
  const s3 = withPlanes({
    red: [58, 58, 58, 57],
    yellow: [58, 10, 10, 10],
    blue: [58, 10, 10, 10],
    green: [58, 10, 10, 10]
  }, 4);
  s3.phase = "move"; s3.dice = 1;
  const won3 = R.applyAction(s3, { type: "move", pieceId: 3 });
  assert.deepEqual(won3.ranking, ["red", "yellow", "blue", "green"]);
});

test("名次：3 人局同样产生 3 个名次；2 人局保留‘胜者即结束’并产生 2 个名次", () => {
  // 3 人：蓝 2 架到终点，黄 0 架但总进度高；蓝第 2，黄第 3，绿第 4？—— 3 人只有红黄蓝。
  const s = withPlanes({
    red: [58, 58, 58, 57],
    yellow: [40, 40, 40, 40],
    blue: [58, 58, 0, -1]
  }, 3);
  s.phase = "move"; s.dice = 1;
  const won = R.applyAction(s, { type: "move", pieceId: 3 });
  assert.deepEqual(won.ranking, ["red", "blue", "yellow"]);
  assert.equal(R.getRanking(won).length, 3);

  // 2 人：行为不变——先到 4 架者立即胜，ranking 两席（胜者第 1、另一家第 2）
  const s2 = withPlanes({
    red: [58, 58, 58, 57],
    yellow: [58, 58, 58, 50]
  }, 2);
  s2.phase = "move"; s2.dice = 1;
  const won2 = R.applyAction(s2, { type: "move", pieceId: 3 });
  assert.equal(won2.phase, "over");
  assert.equal(won2.winner, "red");
  assert.equal(won2.endReason, "all-finished");
  assert.deepEqual(won2.ranking, ["red", "yellow"]);
  assert.equal(won2.lastEvents[won2.lastEvents.length - 1].type, "win");

  // 2 人认输：对方胜，ranking = [对方, 认输方]，不改变认输规则
  const resigned = R.resign(initial(2));
  assert.equal(resigned.winner, "yellow");
  assert.deepEqual(resigned.ranking, ["yellow", "red"]);
  assert.deepEqual(R.getRanking(resigned).map((r) => r.color), ["yellow", "red"]);
  R.validateState(resigned);
  // 3–4 人局仍不设认输
  expectRule(() => R.resign(initial(3)), "E_RESIGN_ONLY_TWO");
  expectRule(() => R.resign(initial(4)), "E_RESIGN_ONLY_TWO");
});

test("名次兼容旧状态：缺 ranking 的终局状态可通过校验，公开视图/恢复/查询按规则现算", () => {
  const s = withPlanes({
    red: [58, 58, 58, 57],
    yellow: [58, 58, 51, 20],
    blue: [58, 58, 40, 10],
    green: [58, 30, 20, 10]
  }, 4);
  s.phase = "move"; s.dice = 1;
  const won = R.applyAction(s, { type: "move", pieceId: 3 });
  const legacy = JSON.parse(JSON.stringify(won));
  delete legacy.ranking;
  R.validateState(legacy);
  assert.equal(Object.prototype.hasOwnProperty.call(legacy, "ranking"), false);
  assert.deepEqual(R.getRanking(legacy).map((r) => r.color), ["red", "yellow", "blue", "green"]);
  assert.deepEqual(R.getPublicState(legacy).ranking, ["red", "yellow", "blue", "green"]);
  assert.deepEqual(R.restoreState(legacy).ranking, ["red", "yellow", "blue", "green"]);
  // 旧 2 人认输状态（只有 winner/endReason）也能现算
  const legacy2 = JSON.parse(JSON.stringify(R.resign(initial(2))));
  delete legacy2.ranking;
  R.validateState(legacy2);
  assert.deepEqual(R.getPublicState(legacy2).ranking, ["yellow", "red"]);
  // 未终局状态名次字段为 null；公开视图为 null
  assert.equal(initial(3).ranking, null);
  assert.equal(R.getPublicState(initial(3)).ranking, null);
});

test("名次校验：ranking 必须是完整合法顺序；未终局不得带名次", () => {
  const s = withPlanes({
    red: [58, 58, 58, 57],
    yellow: [58, 58, 51, 20],
    blue: [58, 58, 40, 10],
    green: [58, 30, 20, 10]
  }, 4);
  s.phase = "move"; s.dice = 1;
  const won = R.applyAction(s, { type: "move", pieceId: 3 });
  const cases = [
    ["非数组", (() => { const x = JSON.parse(JSON.stringify(won)); x.ranking = "red"; return x; })()],
    ["长度不足", (() => { const x = JSON.parse(JSON.stringify(won)); x.ranking = ["red", "yellow"]; return x; })()],
    ["胜者不在第 1", (() => { const x = JSON.parse(JSON.stringify(won)); x.ranking = ["yellow", "red", "blue", "green"]; return x; })()],
    ["顺序不符合进度规则", (() => { const x = JSON.parse(JSON.stringify(won)); x.ranking = ["red", "blue", "yellow", "green"]; return x; })()],
    ["含非本局玩家", (() => { const x = JSON.parse(JSON.stringify(won)); x.ranking = ["red", "yellow", "blue", "purple"]; return x; })()],
    ["重复颜色", (() => { const x = JSON.parse(JSON.stringify(won)); x.ranking = ["red", "yellow", "yellow", "green"]; return x; })()]
  ];
  for (const [label, bad] of cases) {
    expectRule(() => R.validateState(bad), "E_INVALID_STATE", label);
  }
  // 未终局：联机 3–4 人认输/离开的房间视图可附带展示用名次（玩家颜色合法全排列），规则接受但不参与胜负；
  // 非法（非数组/长度不符/非本局玩家/重复）仍拒绝。
  const notOver = initial(3);
  notOver.ranking = ["red", "yellow", "blue"];
  R.validateState(notOver, "未终局的展示用名次为合法全排列时应通过");
  const badNotOver = [
    ["展示名次非数组", (() => { const x = initial(3); x.ranking = "red"; return x; })()],
    ["展示名次长度", (() => { const x = initial(3); x.ranking = ["red", "yellow"]; return x; })()],
    ["展示名次含非本局玩家", (() => { const x = initial(3); x.ranking = ["red", "yellow", "purple"]; return x; })()],
    ["展示名次重复", (() => { const x = initial(3); x.ranking = ["red", "red", "blue"]; return x; })()]
  ];
  for (const [label, bad] of badNotOver) {
    expectRule(() => R.validateState(bad), "E_INVALID_STATE", label);
  }
  // 未终局时 getRanking 返回按当前进度/座位顺序的临时排序（联机 3–4 人认输时展示用）
  const mid = withPlanes({
    red: [10, -1, -1, -1],
    yellow: [20, -1, -1, -1],
    blue: [-1, -1, -1, -1]
  }, 3);
  assert.deepEqual(R.getRanking(mid).map((r) => r.color), ["yellow", "red", "blue"]);
  assert.ok(R.getRanking(mid).every((r) => r.winner === false));
  R.validateState(mid);
});

test("名次不可变：applyAction/认输/getRanking/getPublicState 不修改输入与内部名次", () => {
  const s = withPlanes({
    red: [58, 58, 58, 57],
    yellow: [58, 58, 51, 20],
    blue: [58, 58, 40, 10],
    green: [58, 30, 20, 10]
  }, 4);
  s.phase = "move"; s.dice = 1;
  deepFreeze(s);
  const before = snapshot(s);
  const won = R.applyAction(s, { type: "move", pieceId: 3 });
  assert.equal(snapshot(s), before, "冻结输入未被修改");
  assert.deepEqual(won.ranking, ["red", "yellow", "blue", "green"]);
  deepFreeze(won);
  const rank = R.getRanking(won);
  rank[0].rank = 99; rank[0].color = "green";
  const pub = R.getPublicState(won);
  pub.ranking.length = 0;
  assert.deepEqual(won.ranking, ["red", "yellow", "blue", "green"]);
  assert.deepEqual(R.getRanking(won).map((r) => r.rank), [1, 2, 3, 4]);
});
