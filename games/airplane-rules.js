/*
 * online-rules/airplane-rules.js —— 飞行棋（经典 2–4 人）纯规则状态机。
 * 从主站 games/airplane-rules.js 复制；本仓库由 online-engines.js require 作为服务端权威规则，
 * 浏览器页面加载时挂到 window.AirplaneRules（UMD）。不碰 DOM、不设时器、不写 localStorage，
 * 随机只通过参数注入（未传时才回退 Math.random）。
 * 全部状态可 JSON 序列化，所有函数都不修改传入的 state；非法输入抛 RuleError（带 code）。
 * 主流程：createInitialState → rollDice(state, rngOrValue) → getLegalActions → applyAction。
 * 落点用 simulateMove 推演：同色格跳 4 格、虚线格飞 12 格，只处理一次连锁后停下；
 * 只有最终落点撞子，公共跑道上对手飞机全部回机场；终点必须点数恰好到达。
 * 掷出 6 可再掷一次；同一回合连续第 3 个 6 动作后立即换人；3–4 人局不能认输。
 * 终局写入完整名次 ranking：胜者第 1，其余按已到终点架数、总进度、座位顺序排定。
 * 修改规则前先看文件内的「规则口径」说明，并同步 test/online.test.js 的飞行棋用例与主站规则弹窗。
 * 棋盘几何常量改了下标后要重新核对 START_INDEX 与 15×15 布局的一致性。
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module && module.exports) module.exports = api;
  if (typeof window !== "undefined" && window) window.AirplaneRules = api;
  else if (root && typeof root === "object") { try { root.AirplaneRules = api; } catch (e) {} }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* --------------------------------------------------------------------------
   * 规则口径与状态结构（改规则前先读）
   *   state = { version:1, players:[{color,name,startIndex}...], turn:玩家下标,
   *             phase:'roll'|'move'|'over', dice:null|1..6, consecutiveSixes:0..3,
   *             planes:{ red:[{pos},{pos},{pos},{pos}], ... }, winner:null|颜色,
   *             ranking: null | ['red', ...], endReason:null|'all-finished'|'resign',
   *             actionCount:转换计数, lastEvents:[...] }
   *   pos：-1 机场；0..51 公共跑道相对步数（0 是起飞格，绝对格 = (startIndex+pos)%52）；
 *   终局名次：第 1 名 = 胜者；其余玩家按「已到终点飞机数 desc → 总进度 desc → 座位顺序 asc」排定。
   *        52..57 自己的 6 格终点通道；58 终点。
   *   1) 2–4 人，红→黄→蓝→绿依次行动，每人 4 架飞机，先让 4 架全部到达终点者胜。
   *   2) 公共跑道 52 格，每 4 格按红、黄、蓝、绿循环着色；起飞格：红 20、黄 33、蓝 46、绿 7。
   *   3) 只有掷出 6 才能让停场飞机起飞，也可以改为让场上一架飞机前进 6 格；一次 6 只做一个动作。
   *   4) 同色跳格：骰子走完停在公共跑道上与自己同色的格子，再前进 4 格，只跳一次；
   *      起点格（相对 0）不跳；相对 48 是最末一个同色格，不跳（再进 4 格会离开跑道）。
   *   5) 虚线捷径：每色在相对 16 有虚线格。骰子直接走到该格：飞 12 格再跳 4 格（16→28→32）；
   *      通过同色跳格跳到该格：飞 12 格后停下（12→16→28），不再跳。一次行动最多一跳一飞；
   *      飞行/跳跃途中经过的飞机不受影响。
   *   6) 撞子只看最终落点（含起飞落点）：落在公共跑道上对手飞机所在格，该格所有对手飞机
   *      不论叠了几架都回机场；同色可叠子；起飞不触发跳/飞，但落点照样撞子。
   *   7) 终点必须点数恰好到达 58；点数超出时该机不能移动（不回弹）；终点通道内不能被撞。
   *   8) 同一回合连续掷出第 3 个 6：本次 6 照常执行一个动作或让过，之后本回合立即结束。
   *   9) 只有掷出 6 才奖励再掷；起飞、撞子、到达终点都不额外奖励。
   *  10) 认输仅 2 人局可用，由当前行动者发起；3–4 人局不设认输/淘汰，只能重开。
   *  11) 名次：胜者第 1；其余按「已到终点架数 → 总进度 → 座位顺序」排序。总进度把机场记 0，
   *      其余记 pos+1（起点 1 步、终点记 59 步），4 架相加。
   *  getLegalActions/applyAction 约定：phase==='move' 且有可动飞机时不能 pass；
   *  无子可动时由调用方发 {type:'pass'}，模块不自动跳过，保持「掷骰」与「移动/让过」两步可审计。
   *  复现/回放：把同一串点数喂给 rollDice(state, value) 并执行同一串 action 即确定。
   * ------------------------------------------------------------------------ */

  /* ==========================================================================
   * 一、常量
   * ======================================================================== */
  var VERSION = 1;
  var COLORS = ["red", "yellow", "blue", "green"];
  var COLOR_NAMES = { red: "红方", yellow: "黄方", blue: "蓝方", green: "绿方" };
  var COLOR_SHORT = { red: "红", yellow: "黄", blue: "蓝", green: "绿" };
  var PLAYER_PRESETS = {
    2: ["red", "yellow"],
    3: ["red", "yellow", "blue"],
    4: ["red", "yellow", "blue", "green"]
  };
  var PIECES_PER_PLAYER = 4;
  var RING_SIZE = 52;                 // 公共跑道格数
  var HOME_LENGTH = 6;                // 每色终点通道格数
  var FINISH_POS = RING_SIZE + HOME_LENGTH; // 58
  var BASE_POS = -1;                  // 机场
  var TAKEOFF_VALUE = 6;              // 只有 6 能起飞
  var MAX_CONSECUTIVE_SIXES = 3;      // 连续第 3 个 6 结束回合
  var JUMP_STEPS = 4;                 // 同色格跳 4
  var FLY_STEPS = 12;                 // 虚线飞 12
  var SHORTCUT_OFFSET = 16;           // 虚线格相对起飞格的偏移
  var LAST_OWN_COLOR_OFFSET = RING_SIZE - 4; // 48：本圈最末一个同色格，不跳
  // 物理布局：15×15 格，外圈 4 条边各 13 格组成 52 格（四个角是装饰，不是跑道格）
  // 起点下标使每种颜色的起点格正好是自己的颜色（色序 R→Y→B→G 每 4 格循环）。
  var START_INDEX = { red: 20, yellow: 33, blue: 46, green: 7 };
  var AIRPORTS = {
    blue: { row: 1, col: 1 },
    green: { row: 1, col: 8 },
    yellow: { row: 8, col: 1 },
    red: { row: 8, col: 8 }
  };
  var CENTER = { row: 7, col: 7 };

  /* ==========================================================================
   * 二、错误类型与基础校验
   * ======================================================================== */
  // 规则错误类型：code 用于联机层/调用方分支，message 是可直接展示的中文说明。
  // 继承自 Error，name 固定为 "RuleError"，便于上层区分规则错误与程序异常。
  function RuleError(code, message) {
    this.name = "RuleError";
    this.code = code || "E_RULE";
    this.message = message || this.code;
    if (Error.captureStackTrace) { try { Error.captureStackTrace(this, RuleError); } catch (e) {} }
  }
  RuleError.prototype = Object.create(Error.prototype);
  RuleError.prototype.constructor = RuleError;

  // 基础工具组：
  // fail(code, message) 直接抛出带 code 的 RuleError；
  // isInt 只接受有限的整数 number（排除字符串数字与 NaN）；
  // isPlainObject 排除 null 与数组；deepClone 用 JSON 往返深拷贝纯数据；
  // hasOwn 只查对象自有属性，避免把原型链上的键误判为玩家颜色或状态字段。
  function fail(code, message) { throw new RuleError(code, message); }
  // 判断 number 是否为有限整数（排除字符串数字、NaN、Infinity）。
  function isInt(n) { return typeof n === "number" && isFinite(n) && Math.floor(n) === n; }
  // 判断是否为非数组的普通对象（用于校验动作/状态形状）。
  function isPlainObject(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  // JSON 往返深拷贝，只用于可 JSON 序列化的纯数据。
  function deepClone(v) { return JSON.parse(JSON.stringify(v)); }
  // 只检查对象自有属性，避免把原型链上的键当成玩家颜色。
  function hasOwn(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }

  // 校验权威状态的结构与内部一致性，合法返回 true，非法抛 RuleError(E_INVALID_STATE)。
  // 检查：version、2–4 名玩家且颜色不重复、startIndex 与颜色匹配、每色恰好 4 架飞机且
  // pos 在 -1..58；turn/phase/dice/consecutiveSixes/actionCount/lastEvents 相互匹配；
  // phase==='move' 时 dice 必须是 1..6，其它阶段必须是 null 且连续 6 不能已达上限；
  // 终局必须有合法 winner/endReason，ranking 若存在必须与结算规则完全一致；
  // 未终局不允许 winner/endReason，ranking 只允许玩家颜色的全排列（房间层展示名次用）。
  function validateState(state) {
    if (!isPlainObject(state)) fail("E_INVALID_STATE", "状态必须是对象");
    if (state.version !== VERSION) fail("E_INVALID_STATE", "不支持的状态版本");
    if (!Array.isArray(state.players) || state.players.length < 2 || state.players.length > 4) {
      fail("E_INVALID_STATE", "玩家人数必须是 2–4");
    }
    var active = {};
    for (var i = 0; i < state.players.length; i++) {
      var p = state.players[i];
      if (!isPlainObject(p)) fail("E_INVALID_STATE", "玩家条目必须是对象");
      if (COLORS.indexOf(p.color) < 0) fail("E_INVALID_STATE", "未知颜色：" + p.color);
      if (hasOwn(active, p.color)) fail("E_INVALID_STATE", "颜色重复：" + p.color);
      if (p.startIndex !== START_INDEX[p.color]) fail("E_INVALID_STATE", "起点下标与颜色不一致");
      if (p.name != null && typeof p.name !== "string") fail("E_INVALID_STATE", "玩家名称必须是字符串");
      active[p.color] = true;
    }
    if (!isPlainObject(state.planes)) fail("E_INVALID_STATE", "planes 必须是对象");
    for (var c = 0; c < COLORS.length; c++) {
      var color = COLORS[c];
      if (!active[color]) continue;
      var arr = state.planes[color];
      if (!Array.isArray(arr) || arr.length !== PIECES_PER_PLAYER) {
        fail("E_INVALID_STATE", color + " 必须有 " + PIECES_PER_PLAYER + " 架飞机");
      }
      for (var k = 0; k < arr.length; k++) {
        var plane = arr[k];
        if (!isPlainObject(plane) || !isInt(plane.pos) || plane.pos < BASE_POS || plane.pos > FINISH_POS) {
          fail("E_INVALID_STATE", color + " 飞机位置非法");
        }
      }
    }
    if (!isInt(state.turn) || state.turn < 0 || state.turn >= state.players.length) {
      fail("E_INVALID_STATE", "turn 非法");
    }
    if (state.phase !== "roll" && state.phase !== "move" && state.phase !== "over") {
      fail("E_INVALID_STATE", "phase 非法");
    }
    if (!isInt(state.consecutiveSixes) || state.consecutiveSixes < 0 || state.consecutiveSixes > MAX_CONSECUTIVE_SIXES) {
      fail("E_INVALID_STATE", "consecutiveSixes 非法");
    }
    if (state.phase === "move") {
      if (!isInt(state.dice) || state.dice < 1 || state.dice > 6) fail("E_INVALID_STATE", "move 阶段必须有 1–6 的点数");
    } else {
      if (state.dice !== null) fail("E_INVALID_STATE", "非 move 阶段 dice 必须为 null");
      if (state.phase === "roll" && state.consecutiveSixes >= MAX_CONSECUTIVE_SIXES) {
        fail("E_INVALID_STATE", "连续 6 达上限时必须已经换人");
      }
    }
    if (!isInt(state.actionCount) || state.actionCount < 0) fail("E_INVALID_STATE", "actionCount 非法");
    if (!Array.isArray(state.lastEvents)) fail("E_INVALID_STATE", "lastEvents 必须是数组");
    if (state.phase === "over") {
      if (!active[state.winner]) fail("E_INVALID_STATE", "结束状态必须有合法胜者");
      if (state.endReason !== "all-finished" && state.endReason !== "resign") fail("E_INVALID_STATE", "endReason 非法");
      /* 名次：旧状态没有 ranking 字段时允许（由 getPublicState/getRanking 兼容现算）；
         一旦提供就必须与结算规则完全一致（玩家全排列、胜者第 1、其余按进度/座位排序）。 */
      if (state.ranking != null) {
        if (!Array.isArray(state.ranking)) fail("E_INVALID_STATE", "ranking 必须是颜色数组");
        var expectedRanking = computeRankingOrder(state);
        if (state.ranking.length !== expectedRanking.length) fail("E_INVALID_STATE", "ranking 长度必须等于玩家数");
        for (var ri = 0; ri < expectedRanking.length; ri++) {
          if (state.ranking[ri] !== expectedRanking[ri]) fail("E_INVALID_STATE", "ranking 与名次结算规则不一致");
        }
      }
    } else {
      if (state.winner !== null || state.endReason !== null) fail("E_INVALID_STATE", "未结束的对局不能有胜者");
      /* 未终局通常 ranking=null；联机 3–4 人认输/离开时房间层仍让规则 state 保持进行中，
         服务端视图会附带一份“展示用完整名次”（颜色全排列），因此允许非终局 ranking 为
         玩家颜色的合法全排列，但它不参与胜负判定，也不会由规则模块自行生成。 */
      if (state.ranking != null) {
        if (!Array.isArray(state.ranking)) fail("E_INVALID_STATE", "ranking 必须是颜色数组");
        if (state.ranking.length !== state.players.length) fail("E_INVALID_STATE", "ranking 长度必须等于玩家数");
        var seenRanking = {};
        for (var nri = 0; nri < state.ranking.length; nri++) {
          var rc = state.ranking[nri];
          if (!active[rc]) fail("E_INVALID_STATE", "ranking 含非本局玩家");
          if (seenRanking[rc]) fail("E_INVALID_STATE", "ranking 颜色重复");
          seenRanking[rc] = true;
        }
      }
    }
    return true;
  }

  /* ==========================================================================
   * 三、棋盘几何（纯数据；页面用 getBoardLayout() 自绘）
   * ======================================================================== */
  /**
   * 公共跑道 0..51 的物理格（15×15 网格，左上为 0,0）：
   *   上边 idx 0..12  = (row 0, col 1..13)
   *   右边 idx 13..25 = (row 1..13, col 14)
   *   下边 idx 26..38 = (row 14, col 13..1)
   *   左边 idx 39..51 = (row 13..1, col 0)
   * 四个角 (0,0)/(0,14)/(14,14)/(14,0) 留作装饰，不是跑道格。
   */
  function ringCell(index) {
    var row, col, side;
    if (index <= 12) { row = 0; col = index + 1; side = "top"; }
    else if (index <= 25) { row = index - 12; col = 14; side = "right"; }
    else if (index <= 38) { row = 14; col = 39 - index; side = "bottom"; }
    else { row = 52 - index; col = 0; side = "left"; }
    return { index: index, row: row, col: col, side: side, color: COLORS[index % 4] };
  }

  // 绝对跑道下标（0..51）→ 格子颜色（色序每 4 格循环 red/yellow/blue/green），越界抛 E_OUT_OF_RANGE。
  function colorAtRingIndex(index) {
    if (!isInt(index) || index < 0 || index >= RING_SIZE) fail("E_OUT_OF_RANGE", "跑道下标必须是 0–51");
    return COLORS[index % 4];
  }
  // 跑道几何与相对位置换算三件套：
  // colorAtRingIndex 把绝对跑道下标（0..51）换成格子颜色，色序每 4 格循环；
  // ringIndexAt 把某颜色的相对步数（0..51，0 为起飞格）换成绝对跑道下标；
  // relativeRingPosition 反向把绝对下标换成该颜色的相对步数（起点为 0）。
  // 下标/步数越界抛 E_OUT_OF_RANGE，未知颜色抛 E_INVALID_COLOR。
  function ringIndexAt(color, rel) {
    if (COLORS.indexOf(color) < 0) fail("E_INVALID_COLOR", "未知颜色：" + color);
    if (!isInt(rel) || rel < 0 || rel > RING_SIZE - 1) fail("E_OUT_OF_RANGE", "相对步数必须是 0–51");
    return (START_INDEX[color] + rel) % RING_SIZE;
  }
  // 绝对跑道下标 → 该颜色的相对步数（起点为 0）；颜色非法抛 E_INVALID_COLOR，下标越界抛 E_OUT_OF_RANGE。
  function relativeRingPosition(color, ringIndex) {
    if (COLORS.indexOf(color) < 0) fail("E_INVALID_COLOR", "未知颜色：" + color);
    if (!isInt(ringIndex) || ringIndex < 0 || ringIndex >= RING_SIZE) fail("E_OUT_OF_RANGE", "跑道下标必须是 0–51");
    return (ringIndex - START_INDEX[color] + RING_SIZE) % RING_SIZE;
  }

  /**
   * 格子的角色（只用于页面画标记和规则说明）：
   *   start=自己的起飞格；shortcut=自己的虚线捷径格（相对 16）；
   *   jump=自己的同色格（会 +4 跳）；last=本圈最末一个同色格（相对 48，不跳）；
   *   plain=普通格。
   * 只可能出现在「格子颜色 = 该颜色」的格子上，因为色序每 4 格重复。
   */
  function ringMarker(index) {
    var color = COLORS[index % 4];
    var rel = relativeRingPosition(color, index);
    if (rel === 0) return "start";
    if (rel === SHORTCUT_OFFSET) return "shortcut";
    if (rel % 4 === 0 && rel <= LAST_OWN_COLOR_OFFSET - 4) return "jump";
    if (rel === LAST_OWN_COLOR_OFFSET) return "last";
    return "plain";
  }

  var RING_LAYOUT = [];
  (function () {
    for (var i = 0; i < RING_SIZE; i++) {
      var cell = ringCell(i);
      cell.marker = ringMarker(i);
      RING_LAYOUT.push(cell);
    }
  })();

  // 终点通道：每色 6 格，从公共跑道内侧指向中心。h=0 是进入通道后的第 1 格。
  function homeLaneCells(color) {
    var cells = [];
    for (var h = 0; h < HOME_LENGTH; h++) {
      if (color === "red") cells.push({ row: 7, col: 13 - h });
      else if (color === "yellow") cells.push({ row: 13 - h, col: 7 });
      else if (color === "blue") cells.push({ row: 7, col: 1 + h });
      else cells.push({ row: 1 + h, col: 7 });
    }
    return cells;
  }

  // 机场里 4 架停场飞机的落位（2×2，格下标；页面显示时 +0.5 取格中心）
  function baseSlotCells(color) {
    var a = AIRPORTS[color];
    return [
      { row: a.row + 2, col: a.col + 2 },
      { row: a.row + 2, col: a.col + 4 },
      { row: a.row + 4, col: a.col + 2 },
      { row: a.row + 4, col: a.col + 4 }
    ];
  }

  var BOARD_LAYOUT = {
    size: 15,
    ring: RING_LAYOUT,
    starts: { red: START_INDEX.red, yellow: START_INDEX.yellow, blue: START_INDEX.blue, green: START_INDEX.green },
    center: { row: CENTER.row, col: CENTER.col },
    airports: AIRPORTS,
    baseSlots: { red: baseSlotCells("red"), yellow: baseSlotCells("yellow"), blue: baseSlotCells("blue"), green: baseSlotCells("green") },
    homeLanes: { red: homeLaneCells("red"), yellow: homeLaneCells("yellow"), blue: homeLaneCells("blue"), green: homeLaneCells("green") },
    rules: {
      piecesPerPlayer: PIECES_PER_PLAYER,
      ringSize: RING_SIZE,
      homeLength: HOME_LENGTH,
      finishPos: FINISH_POS,
      basePos: BASE_POS,
      takeoffValue: TAKEOFF_VALUE,
      maxConsecutiveSixes: MAX_CONSECUTIVE_SIXES,
      jumpSteps: JUMP_STEPS,
      flySteps: FLY_STEPS,
      shortcutOffset: SHORTCUT_OFFSET
    }
  };

  // 返回 15×15 棋盘几何的深拷贝（ring 每格坐标与 marker、起点、机场、机场落位、终点通道、规则常量）。
  // 页面与服务端各自读取同一份数据自绘/校验；每次返回新对象，调用方修改不会污染模块内常量。
  function getBoardLayout() { return deepClone(BOARD_LAYOUT); }

  /* ==========================================================================
   * 四、查询辅助
   * ======================================================================== */
  // 按颜色在 players 里找座位下标（0 起）；不在本局时返回 -1。
  function playerIndex(state, color) {
    for (var i = 0; i < state.players.length; i++) {
      if (state.players[i].color === color) return i;
    }
    return -1;
  }
  // 取当前行动玩家对象 / 颜色。这两个内部函数不校验 state，调用方需保证已通过 validateState。
  function currentPlayer(state) { return state.players[state.turn]; }
  // 取当前行动玩家的颜色；内部函数，调用方需保证 state 已通过 validateState。
  function currentColor(state) { return state.players[state.turn].color; }

  // 校验后返回当前玩家的公开副本 {color, name, startIndex}；每次返回新对象，不暴露内部引用。
  function getCurrentPlayer(state) {
    validateState(state);
    var p = currentPlayer(state);
    return { color: p.color, name: p.name, startIndex: p.startIndex };
  }
  // 校验后返回当前行动方的颜色字符串（red/yellow/blue/green）。
  function getCurrentColor(state) {
    validateState(state);
    return currentColor(state);
  }

  // 把飞机位置 pos 归类：-1 机场 "base"；0..51 公共跑道 "track"；52..57 终点通道 "home"；
  // 58 终点 "done"；其它非法值返回 null。只做归类，不校验状态。
  function getPieceStatus(pos) {
    if (pos === BASE_POS) return "base";
    if (isInt(pos) && pos >= 0 && pos <= RING_SIZE - 1) return "track";
    if (isInt(pos) && pos >= RING_SIZE && pos < FINISH_POS) return "home";
    if (pos === FINISH_POS) return "done";
    return null;
  }

  // 统计某颜色 4 架飞机分别在 base/track/home/done 各有几架（total 固定 4）。
  // 颜色不在本局时抛 E_NOT_A_PLAYER；会先校验 state。
  function getPlayerProgress(state, color) {
    validateState(state);
    if (playerIndex(state, color) < 0) fail("E_NOT_A_PLAYER", "颜色不在本局玩家中：" + color);
    var out = { base: 0, track: 0, home: 0, done: 0, total: PIECES_PER_PLAYER };
    for (var i = 0; i < PIECES_PER_PLAYER; i++) {
      var kind = getPieceStatus(state.planes[color][i].pos);
      if (kind) out[kind]++;
    }
    return out;
  }

  /* --------------------------------------------------------------------------
   * 名次辅助（内部不调用 validateState，避免校验时递归）：
   *   progressUnits(pos)：单架飞机进度 = 机场 0；其余 pos+1（起点 1 … 终点 58→59）。
   *   totalProgress(state,color)：4 架之和（用于第 2..N 名比较）。
   *   doneCount(state,color)：已到终点（pos===58）的架数。
   *   rankOrder(state, colors)：按「已到终点架数 desc → 总进度 desc → 座位顺序 asc」排序。
   *   computeRankingOrder(state)：终局时第 1 名=胜者，其余按 rankOrder；未终局时只按 rankOrder。
   * ------------------------------------------------------------------------ */
  // 单架飞机的进度单位：机场记 0，其余记 pos+1（起点 1 步，终点 58 记 59 步）。
  function progressUnits(pos) { return pos < 0 ? 0 : pos + 1; }
  // 某颜色 4 架飞机的进度之和，用于未到终点玩家的名次比较。
  function totalProgress(state, color) {
    var arr = state.planes[color] || [];
    var sum = 0;
    for (var i = 0; i < arr.length; i++) sum += progressUnits(arr[i].pos);
    return sum;
  }
  // 某颜色已经到达终点（pos===58）的飞机架数。
  function doneCount(state, color) {
    var arr = state.planes[color] || [];
    var n = 0;
    for (var i = 0; i < arr.length; i++) if (arr[i].pos === FINISH_POS) n++;
    return n;
  }
  // 把 colors 按「已到终点架数降序 → 总进度降序 → 座位顺序升序」排序，返回新颜色数组。
  function rankOrder(state, colors) {
    var list = [];
    for (var i = 0; i < colors.length; i++) {
      var color = colors[i];
      list.push({
        color: color, seat: playerIndex(state, color),
        done: doneCount(state, color), progress: totalProgress(state, color)
      });
    }
    list.sort(function (a, b) {
      if (b.done !== a.done) return b.done - a.done;
      if (b.progress !== a.progress) return b.progress - a.progress;
      return a.seat - b.seat;
    });
    return list.map(function (x) { return x.color; });
  }
  // 计算完整名次：终局且已有 winner 时胜者固定第 1，其余按 rankOrder；
  // 未终局（房间层附带展示名次）时对所有玩家按 rankOrder 排。内部不调用 validateState，避免校验递归。
  function computeRankingOrder(state) {
    var all = state.players.map(function (p) { return p.color; });
    if (state.phase === "over" && state.winner) {
      var rest = all.filter(function (c) { return c !== state.winner; });
      return [state.winner].concat(rankOrder(state, rest));
    }
    return rankOrder(state, all);
  }

  /**
   * 完整名次明细（页面/服务端展示用）：
   *   [{ rank:1, seat:0, color:'red', name:'红方', done:4, progress:236, winner:true }, ...]
   * 终局按 state.ranking（旧状态缺 ranking 时按结算规则现算）；未终局时返回按当前进度/座位顺序
   * 的临时排序（仅联机“认输/离开”等由房间层结束、规则模块 state 未终局时的展示用）。
   */
  function getRanking(state) {
    validateState(state);
    var order = (state.phase === "over" && Array.isArray(state.ranking))
      ? state.ranking.slice()
      : computeRankingOrder(state);
    var out = [];
    for (var i = 0; i < order.length; i++) {
      var color = order[i];
      var seat = playerIndex(state, color);
      var p = seat >= 0 ? state.players[seat] : null;
      out.push({
        rank: i + 1, seat: seat, color: color,
        name: p && p.name != null ? p.name : COLOR_NAMES[color],
        done: doneCount(state, color), progress: totalProgress(state, color),
        winner: state.phase === "over" && state.winner === color
      });
    }
    return out;
  }

  /* ==========================================================================
   * 五、初始状态 / 公共视图
   * ======================================================================== */
  // 创建初始状态：options.players 为 2、3、4（缺省 2），依次启用 红黄 / 红黄蓝 / 红黄蓝绿；
  // 所有飞机停在机场（pos=-1），红方先手，phase='roll'，dice=null，actionCount=0。
  // 人数不合法抛 E_INVALID_PLAYERS。返回值可直接 JSON 序列化。
  function createInitialState(options) {
    options = options || {};
    var count = options.players == null ? 2 : options.players;
    if (!isInt(count) || count < 2 || count > 4) fail("E_INVALID_PLAYERS", "玩家人数必须是 2、3 或 4");
    var colors = PLAYER_PRESETS[count].slice();
    var state = {
      version: VERSION,
      players: colors.map(function (color) {
        return { color: color, name: COLOR_NAMES[color], startIndex: START_INDEX[color] };
      }),
      turn: 0,
      phase: "roll",
      dice: null,
      consecutiveSixes: 0,
      planes: {},
      winner: null,
      ranking: null,
      endReason: null,
      actionCount: 0,
      lastEvents: []
    };
    for (var i = 0; i < colors.length; i++) {
      state.planes[colors[i]] = [
        { pos: BASE_POS }, { pos: BASE_POS }, { pos: BASE_POS }, { pos: BASE_POS }
      ];
    }
    return state;
  }

  /**
   * 对外广播用：只保留协议字段（丢掉服务端可能附着的私有字段），并做深拷贝。
   * 本游戏没有隐藏信息（无手牌/暗子），所以“公开视图”= 可安全广播的完整状态。
   */
  function getPublicState(state) {
    validateState(state);
    var out = {
      version: VERSION,
      players: state.players.map(function (p) {
        return { color: p.color, name: p.name == null ? COLOR_NAMES[p.color] : p.name, startIndex: START_INDEX[p.color] };
      }),
      turn: state.turn,
      phase: state.phase,
      dice: state.dice,
      consecutiveSixes: state.consecutiveSixes,
      planes: {},
      winner: state.winner,
      ranking: state.phase === "over"
        ? ((Array.isArray(state.ranking) && state.ranking.length)
          ? state.ranking.slice()
          : computeRankingOrder(state))
        : null,
      endReason: state.endReason,
      actionCount: state.actionCount,
      lastEvents: deepClone(state.lastEvents)
    };
    for (var i = 0; i < state.players.length; i++) {
      var color = state.players[i].color;
      out.planes[color] = state.planes[color].map(function (p) { return { pos: p.pos }; });
    }
    return out;
  }

  /** 校验并恢复（接受对象或 JSON 字符串）；返回脱敏后的新对象，原对象不被修改/引用。 */
  function restoreState(input) {
    var obj = input;
    if (typeof input === "string") {
      try { obj = JSON.parse(input); } catch (e) { fail("E_INVALID_STATE", "状态 JSON 解析失败"); }
    }
    return getPublicState(obj);
  }

  /* ==========================================================================
   * 六、掷骰
   * ======================================================================== */
  // 把随机源或固定点数解析成 1..6 的点数：
  // 数字必须是 1..6 的整数（否则 E_INVALID_DICE）；函数必须返回 [0,1) 的数（否则 E_INVALID_RNG）；
  // 省略时回退 Math.random()。测试与回放传固定点数或确定性函数，服务端应传自己的随机源。
  function resolveDiceValue(rngOrValue) {
    if (typeof rngOrValue === "number") {
      if (!isInt(rngOrValue) || rngOrValue < 1 || rngOrValue > 6) fail("E_INVALID_DICE", "固定点数必须是 1–6 的整数");
      return rngOrValue;
    }
    var r;
    if (typeof rngOrValue === "function") {
      r = rngOrValue();
      if (typeof r !== "number" || !isFinite(r) || r < 0 || r >= 1) fail("E_INVALID_RNG", "随机函数必须返回 [0,1) 内的数");
    } else if (rngOrValue == null) {
      r = Math.random();
    } else {
      fail("E_INVALID_RNG", "随机源必须是函数（返回 [0,1)）或 1–6 的固定点数");
    }
    return Math.floor(r * 6) + 1;
  }

  /**
   * 掷骰（只推进到 phase='move'，不自动选飞机/移动；方便服务端把“点数”与“落子”拆开审计）。
   * rngOrValue：() => [0,1) 的函数（如 crypto 随机源包装）、或直接 1..6 的固定点数用于测试/回放；
   * 省略时回退 Math.random()（页面始终显式传入，测试也显式注入）。
   */
  function rollDice(state, rngOrValue) {
    validateState(state);
    if (state.phase === "over") fail("E_GAME_OVER", "本局已结束");
    if (state.phase !== "roll") fail("E_PHASE", "上一轮点数还没行动完，不能再次掷骰");
    var value = resolveDiceValue(rngOrValue);
    var next = deepClone(state);
    next.dice = value;
    next.phase = "move";
    next.consecutiveSixes = value === TAKEOFF_VALUE ? state.consecutiveSixes + 1 : 0;
    next.actionCount += 1;
    var events = [{
      type: "roll", color: currentColor(state), value: value,
      consecutiveSixes: next.consecutiveSixes
    }];
    if (value === TAKEOFF_VALUE && next.consecutiveSixes >= MAX_CONSECUTIVE_SIXES) {
      events.push({ type: "third-six", color: currentColor(state), count: next.consecutiveSixes });
    }
    next.lastEvents = events;
    return next;
  }

  /* ==========================================================================
   * 七、落点推演（跳/飞/撞子）
   * ======================================================================== */
  // 计算最终落点 finalPos 会撞到的对手飞机列表 [{color, pieceId, from}]。
  // 只有落点在公共跑道（0..51）才可能撞子；终点通道和终点不发生撞子。
  // 把双方位置都换算成绝对跑道格再比较，因此不同颜色的相对步数可以直接比较。不修改状态。
  function findCaptures(state, color, finalPos) {
    var captures = [];
    if (finalPos < 0 || finalPos > RING_SIZE - 1) return captures;
    var abs = ringIndexAt(color, finalPos);
    for (var i = 0; i < state.players.length; i++) {
      var opp = state.players[i].color;
      if (opp === color) continue;
      for (var j = 0; j < PIECES_PER_PLAYER; j++) {
        var pos = state.planes[opp][j].pos;
        if (pos >= 0 && pos <= RING_SIZE - 1 && ringIndexAt(opp, pos) === abs) {
          captures.push({ color: opp, pieceId: j, from: pos });
        }
      }
    }
    return captures;
  }

  /**
   * 不用骰子点的“飞机从机场起飞到起点”：只在掷出 6 时合法；不触发跳/飞，但落点撞子。
   * 返回 { ok, from, dieLand, steps, finalPos, captures, finished }。
   */
  function simulateTakeoff(state, color, pieceId) {
    if (state.dice !== TAKEOFF_VALUE) {
      return { ok: false, code: "E_TAKEOFF_NEEDS_SIX", message: "只有掷出 6 才能起飞" };
    }
    if (state.planes[color][pieceId].pos !== BASE_POS) {
      return { ok: false, code: "E_PIECE_NOT_IN_BASE", message: "这架飞机不在机场，不能起飞" };
    }
    return {
      ok: true, from: BASE_POS, dieLand: TAKEOFF_VALUE,
      steps: [{ kind: "takeoff", from: BASE_POS, to: 0 }],
      finalPos: 0, captures: findCaptures(state, color, 0), finished: false
    };
  }

  /**
   * 按当前 state.dice 让一架在场飞机前进（含同色跳/虚线飞/撞子/精确到终点）。
   * 返回 { ok, from, dieLand, steps, finalPos, captures, finished } 或 { ok:false, code, message }。
   * steps[0] 是骰子移动（kind:'die'），其后按发生顺序是 'jump' / 'fly'（kind 只表示移动段）。
   */
  function simulateMove(state, color, pieceId) {
    var piece = state.planes[color][pieceId];
    var dice = state.dice;
    if (piece.pos === BASE_POS) {
      return { ok: false, code: "E_NEEDS_TAKEOFF", message: "停场飞机必须先掷出 6 起飞，不能直接按点数移动" };
    }
    if (piece.pos >= FINISH_POS) {
      return { ok: false, code: "E_PIECE_FINISHED", message: "这架飞机已经到达终点" };
    }
    var from = piece.pos;
    var dieLand = from + dice;
    if (dieLand > FINISH_POS) {
      return { ok: false, code: "E_OVERSHOOT", message: "必须恰好点数到达终点，点数超出时这架飞机不能移动" };
    }
    var steps = [{ kind: "die", from: from, to: dieLand }];
    var p = dieLand;
    if (dieLand <= RING_SIZE - 1) {
      if (dieLand === SHORTCUT_OFFSET) {
        // 直接走到虚线格：飞 12，再跳 4，然后停（16 → 28 → 32）
        steps.push({ kind: "fly", from: p, to: p + FLY_STEPS }); p += FLY_STEPS;
        steps.push({ kind: "jump", from: p, to: p + JUMP_STEPS }); p += JUMP_STEPS;
      } else if (dieLand > 0 && dieLand % 4 === 0 && dieLand + JUMP_STEPS <= RING_SIZE - 1) {
        // 正常同色格：跳 4；如果正好跳进虚线格，则再飞 12 后停下（12 → 16 → 28）
        steps.push({ kind: "jump", from: p, to: p + JUMP_STEPS }); p += JUMP_STEPS;
        if (p === SHORTCUT_OFFSET) {
          steps.push({ kind: "fly", from: p, to: p + FLY_STEPS }); p += FLY_STEPS;
        }
      }
      // 相对 48 的最末一个同色格：p+4 会离开公共跑道，按规则不跳（上面的条件已排除）
    }
    return {
      ok: true, from: from, dieLand: dieLand, steps: steps, finalPos: p,
      captures: findCaptures(state, color, p), finished: p === FINISH_POS
    };
  }

  /* ==========================================================================
   * 八、合法动作 / 动作预演
   * ======================================================================== */
  // 列出当前行动方此刻可选的飞机动作（不含 pass）：停场飞机仅在 dice===6 时给出 takeoff；
  // 已在跑道上且未到终点的飞机，只有 simulateMove 成功（不超终点）才给出 move。按飞机编号 0..3 顺序。
  function pieceActions(state) {
    var color = currentColor(state);
    var dice = state.dice;
    var out = [];
    for (var id = 0; id < PIECES_PER_PLAYER; id++) {
      var pos = state.planes[color][id].pos;
      if (pos === BASE_POS) {
        if (dice === TAKEOFF_VALUE) out.push({ type: "takeoff", color: color, pieceId: id });
      } else if (pos < FINISH_POS) {
        var sim = simulateMove(state, color, id);
        if (sim.ok) out.push({ type: "move", color: color, pieceId: id });
      }
    }
    return out;
  }

  /**
   * 当前可选的飞机动作（不含 pass）。phase!=='move' 或已结束时返回 []。
   * 掷出 6 且有停场飞机时同时给出起飞动作与场上飞机的移动动作；顺序按 1–4 号机。
   */
  function getLegalActions(state) {
    validateState(state);
    if (state.phase !== "move") return [];
    return pieceActions(state);
  }

  // 校验并预演一个动作，返回执行计划或抛 RuleError；不改 state。
  // action.type：'takeoff' 起飞、'move' 移动、'pass' 让过。pass 只在此刻没有任何飞机动作时允许
  // （否则 E_PASS_NOT_ALLOWED）。action.color 若提供必须等于当前行动方（E_NOT_YOUR_TURN）。
  // pieceId 必须是 0..3；simulateTakeoff/simulateMove 的失败码与文案原样上抛。
  // 返回 {type,color,pieceId,dice,from,dieLand,steps,finalPos,finalRingIndex,captures,finished,win}，
  // win 表示这步之后当前玩家 4 架飞机全部到达终点。
  function prepareAction(state, action) {
    validateState(state);
    if (state.phase === "over") fail("E_GAME_OVER", "本局已结束");
    if (state.phase !== "move") fail("E_PHASE", "请先掷骰");
    if (!isPlainObject(action)) fail("E_INVALID_ACTION", "动作必须是对象");
    var color = currentColor(state);
    if (action.color != null && action.color !== color) fail("E_NOT_YOUR_TURN", "现在不是 " + action.color + " 的回合");
    var type = action.type;
    if (type === "pass") {
      if (pieceActions(state).length > 0) fail("E_PASS_NOT_ALLOWED", "还有飞机可以移动，不能放弃本步");
      return { type: "pass", color: color };
    }
    if (type !== "takeoff" && type !== "move") fail("E_UNKNOWN_ACTION", "未知动作类型");
    if (!isInt(action.pieceId) || action.pieceId < 0 || action.pieceId >= PIECES_PER_PLAYER) {
      fail("E_NO_SUCH_PIECE", "飞机编号必须是 0–3");
    }
    var sim = type === "takeoff"
      ? simulateTakeoff(state, color, action.pieceId)
      : simulateMove(state, color, action.pieceId);
    if (!sim.ok) fail(sim.code, sim.message);
    var allDone = sim.finished && state.planes[color].every(function (p, idx) {
      return idx === action.pieceId ? true : p.pos === FINISH_POS;
    });
    return {
      type: type, color: color, pieceId: action.pieceId, dice: state.dice,
      from: sim.from, dieLand: sim.dieLand, steps: sim.steps, finalPos: sim.finalPos,
      finalRingIndex: sim.finalPos <= RING_SIZE - 1 ? ringIndexAt(color, sim.finalPos) : null,
      captures: sim.captures, finished: sim.finished, win: allDone
    };
  }

  /**
   * 预演一个合法动作（不改变状态）。返回：
   *   { type, color, pieceId, dice, from, dieLand, steps, finalPos, finalRingIndex,
   *     captures:[{color,pieceId,from}], finished, win }
   * 或者 pass：{ type:'pass', color }。非法动作抛 RuleError（与 applyAction 完全相同的校验）。
   * 页面用它生成「可执行动作」按钮的可读说明与提前标记落点。
   */
  function getActionPreview(state, action) {
    var pre = prepareAction(state, action);
    if (pre.type === "pass") return { type: "pass", color: pre.color };
    return deepClone(pre);
  }

  /* ==========================================================================
   * 九、执行动作（状态机核心）
   * ======================================================================== */
  /**
   * 执行 phase==='move' 时的一个动作：
   *   { type:'takeoff', pieceId } 起飞（必须 dice===6、飞机在机场）
   *   { type:'move', pieceId }    移动（必须合法；含同色跳/虚线飞/撞子/精确进终点）
   *   { type:'pass' }             仅在没有任何飞机动作合法时允许（让过本步）
   * 行动后：若本回合还有奖励骰（dice===6 且连续 6 未到 3 个）→ 同一玩家 phase='roll'；
   * 否则轮到下家并清零连续 6。完成 4 架→ phase='over', winner=当前玩家, endReason='all-finished'。
   * 不修改原 state，返回新状态（含 lastEvents）。
   */
  function applyAction(state, action) {
    var pre = prepareAction(state, action);
    var next = deepClone(state);
    var color = pre.color;
    var events = [];
    next.actionCount += 1;

    if (pre.type === "pass") {
      events.push({ type: "pass", color: color, dice: state.dice });
    } else {
      var piece = next.planes[color][pre.pieceId];
      var from = piece.pos;
      piece.pos = pre.finalPos;
      if (pre.type === "takeoff") {
        events.push({
          type: "takeoff", color: color, pieceId: pre.pieceId,
          from: from, to: pre.finalPos, dice: state.dice, atRingIndex: ringIndexAt(color, 0)
        });
      } else {
        events.push({
          type: "move", color: color, pieceId: pre.pieceId, from: from,
          to: pre.dieLand, finalPos: pre.finalPos, dice: state.dice
        });
        for (var s = 0; s < pre.steps.length; s++) {
          var step = pre.steps[s];
          if (step.kind === "jump" || step.kind === "fly") {
            events.push({
              type: step.kind, color: color, pieceId: pre.pieceId,
              from: step.from, to: step.to, finalPos: pre.finalPos
            });
          }
        }
      }
      for (var ci = 0; ci < pre.captures.length; ci++) {
        var cap = pre.captures[ci];
        next.planes[cap.color][cap.pieceId].pos = BASE_POS;
        events.push({
          type: "capture", color: color, pieceId: pre.pieceId,
          victimColor: cap.color, victimPieceId: cap.pieceId, victimFrom: cap.from,
          atRingIndex: pre.finalRingIndex
        });
      }
      if (pre.finished) {
        events.push({ type: "finish", color: color, pieceId: pre.pieceId, to: FINISH_POS });
      }
      if (pre.win) {
        next.phase = "over";
        next.winner = color;
        next.endReason = "all-finished";
        next.dice = null;
        next.consecutiveSixes = 0;
        next.ranking = computeRankingOrder(next);
        events.push({ type: "win", color: color, reason: "all-finished" });
        next.lastEvents = events;
        return next;
      }
    }

    // 还没结束：处理奖励再掷 / 连续三 6 / 换人
    if (next.dice === TAKEOFF_VALUE && next.consecutiveSixes < MAX_CONSECUTIVE_SIXES) {
      next.dice = null;
      next.phase = "roll"; // 同一玩家再掷
      events.push({ type: "extra-roll", color: color, reason: "six" });
    } else {
      if (next.dice === TAKEOFF_VALUE && next.consecutiveSixes >= MAX_CONSECUTIVE_SIXES) {
        events.push({ type: "third-six-end", color: color, count: next.consecutiveSixes });
      }
      next.turn = (next.turn + 1) % next.players.length;
      next.phase = "roll";
      next.dice = null;
      next.consecutiveSixes = 0;
      events.push({ type: "turn", color: currentColor(next), previousColor: color });
    }
    next.lastEvents = events;
    return next;
  }

  /* ==========================================================================
   * 十、认输（仅 2 人局）
   * ======================================================================== */
  /**
   * 认输：仅当本局恰好 2 人、且由当前行动者（或显式传当前行动者颜色）发起。
   * 对方获胜，endReason='resign'。3–4 人局抛 E_RESIGN_ONLY_TWO（规则不设认输/淘汰）。
   */
  function resign(state, color) {
    validateState(state);
    if (state.phase === "over") fail("E_GAME_OVER", "本局已结束");
    if (state.players.length !== 2) fail("E_RESIGN_ONLY_TWO", "认输只在 2 人局可用；3–4 人局请重新开始");
    var cur = currentColor(state);
    var who = color == null ? cur : color;
    if (playerIndex(state, who) < 0) fail("E_NOT_A_PLAYER", "颜色不在本局玩家中：" + who);
    if (who !== cur) fail("E_NOT_YOUR_TURN", "只能由当前回合的玩家认输");
    var opp = state.players[(state.turn + 1) % state.players.length];
    var next = deepClone(state);
    next.phase = "over";
    next.winner = opp.color;
    next.endReason = "resign";
    next.dice = null;
    next.consecutiveSixes = 0;
    next.actionCount += 1;
    next.ranking = computeRankingOrder(next);
    next.lastEvents = [
      { type: "resign", color: who, winner: opp.color },
      { type: "win", color: opp.color, reason: "resign" }
    ];
    return next;
  }

  /* ==========================================================================
   * 十一、导出
   * ======================================================================== */
  return {
    VERSION: VERSION,
    COLORS: COLORS.slice(),
    COLOR_NAMES: deepClone(COLOR_NAMES),
    COLOR_SHORT: deepClone(COLOR_SHORT),
    PLAYER_PRESETS: deepClone(PLAYER_PRESETS),
    START_INDEX: deepClone(START_INDEX),
    PIECES_PER_PLAYER: PIECES_PER_PLAYER,
    RING_SIZE: RING_SIZE,
    HOME_LENGTH: HOME_LENGTH,
    FINISH_POS: FINISH_POS,
    BASE_POS: BASE_POS,
    TAKEOFF_VALUE: TAKEOFF_VALUE,
    MAX_CONSECUTIVE_SIXES: MAX_CONSECUTIVE_SIXES,
    SHORTCUT_OFFSET: SHORTCUT_OFFSET,
    JUMP_STEPS: JUMP_STEPS,
    FLY_STEPS: FLY_STEPS,
    LAST_OWN_COLOR_OFFSET: LAST_OWN_COLOR_OFFSET,

    RuleError: RuleError,
    createInitialState: createInitialState,
    rollDice: rollDice,
    getLegalActions: getLegalActions,
    getActionPreview: getActionPreview,
    applyAction: applyAction,
    resign: resign,
    getCurrentPlayer: getCurrentPlayer,
    getCurrentColor: getCurrentColor,
    getPlayerProgress: getPlayerProgress,
    getRanking: getRanking,
    getPieceStatus: getPieceStatus,
    getPublicState: getPublicState,
    restoreState: restoreState,
    validateState: validateState,
    getBoardLayout: getBoardLayout,
    colorAtRingIndex: colorAtRingIndex,
    ringIndexAt: ringIndexAt,
    relativeRingPosition: relativeRingPosition
  };
});
