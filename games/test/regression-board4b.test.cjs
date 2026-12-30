// 运行：node --test --test-isolation=none games/test/regression-board4b.test.cjs
/* ============================================================================
   文件：games/test/regression-board4b.test.cjs —— 2026-12-29 第十轮棋类 4 款审计回归
   【用途】不启动浏览器、不联网，用 Node vm 从页面/规则模块抽取真实函数验证本轮修复：
     · 国际象棋：Stockfish 看门狗（go movetime 8000 后 15000ms 无 bestmove → 终止旧 Worker、
       标记失败、可见提示、普通 AI 补一手）；收到 bestmove / 降级 / 重开 / 切模式时清看门狗；
       旧 bestmove 与旧定时器不会落到新局；子力不足按标准简化清单判和（K vs K、K+B vs K、
       K+N vs K、同色格双象 K+B vs K+B；其它不自动判）；规则说明写明切模式不自动重开与看门狗。
     · 围棋：本地认输仅本地生效、confirm 确认、双人/人机判负口径、只结算/上报一次、终局禁用；
       规则说明写清死子清理/两次停手/简易劫与禁自杀/认输；联机按钮禁用清单包含认输。
     · 中国象棋：长将不单独判负——连续将军的循环在第 3 次重复时按和棋结束；将死/困毙优先于
       三次重复；页面规则文案与规则模块实现一致（既有口径核对）。
   【运行方式】仓库根目录：node --test --test-isolation=none games/test/regression-board4b.test.cjs
   【修改注意】这些断言锁定本轮修复的规则；改规则/文案前先确认不是回归，并同步页面规则说明。
   ========================================================================== */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ROOT = path.join(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const CHESS_HTML = read("games/chess.html");
const GO_HTML = read("games/go/index.html");
const XIANGQI_HTML = read("games/xiangqi.html");
const XIANGQI_RULES_SRC = read("games/xiangqi-rules.js");
const XiangqiRules = require("../xiangqi-rules.js");

/* 从源码里按函数名截出一个完整 function 声明（处理注释/字符串/模板/正则），与 regression-board4 同款。 */
function extractFunction(src, name) {
  const match = new RegExp("(?:async\\s+)?function\\s+" + name + "\\s*\\(").exec(src);
  if (!match) throw new Error("未找到内联函数：" + name);
  function regexCanStart(index) {
    let i = index - 1;
    while (i >= 0 && /\s/.test(src[i])) i--;
    if (i < 0) return true;
    const ch = src[i];
    if ("([{,;:=!&|?+-*%^~<>".includes(ch)) return true;
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j >= 0 && /[\w$]/.test(src[j])) j--;
      const word = src.slice(j + 1, i + 1);
      return ["return", "typeof", "case", "in", "of", "delete", "void", "throw", "new", "else", "do", "instanceof", "yield", "await"].includes(word);
    }
    return false;
  }
  let depth = 0, started = false, state = "code", inRegexClass = false;
  for (let i = match.index; i < src.length; i++) {
    const c = src[i], next = src[i + 1];
    if (state === "code") {
      if (c === "/" && next === "/") { state = "lineComment"; i++; continue; }
      if (c === "/" && next === "*") { state = "blockComment"; i++; continue; }
      if (c === "'") { state = "single"; continue; }
      if (c === '"') { state = "double"; continue; }
      if (c === "`") { state = "template"; continue; }
      if (c === "/" && regexCanStart(i)) { state = "regex"; inRegexClass = false; continue; }
      if (c === "{") { depth++; started = true; continue; }
      if (c === "}") { depth--; if (started && depth === 0) return src.slice(match.index, i + 1); }
      continue;
    }
    if (state === "lineComment") { if (c === "\n" || c === "\r") state = "code"; continue; }
    if (state === "blockComment") { if (c === "*" && next === "/") { state = "code"; i++; } continue; }
    if (state === "single" || state === "double" || state === "template") {
      if (c === "\\") { i++; continue; }
      if ((state === "single" && c === "'") || (state === "double" && c === '"') || (state === "template" && c === "`")) state = "code";
      continue;
    }
    if (state === "regex") {
      if (c === "\\") { i++; continue; }
      if (c === "[") { inRegexClass = true; continue; }
      if (c === "]") { inRegexClass = false; continue; }
      if (c === "/" && !inRegexClass) state = "code";
    }
  }
  throw new Error("函数未闭合：" + name);
}
function loadFunctions(src, names) {
  return names.map((name) => extractFunction(src, name)).join("\n\n");
}
function plain(value) {
  return value === null || value === undefined ? value : JSON.parse(JSON.stringify(value));
}

/* ============================== 国际象棋：子力不足 ============================== */
const CHESS_MATERIAL_CODE = loadFunctions(CHESS_HTML, ["color", "isInsufficientMaterial"]);
function emptyChessBoard() {
  return Array.from({ length: 8 }, () => Array(8).fill(""));
}
function insufficient(pieces) {
  const b = emptyChessBoard();
  b[0][4] = "♚"; // 黑王 e8
  b[7][4] = "♔"; // 白王 e1
  for (const [x, y, p] of pieces) {
    assert.equal(b[x][y], "", "测试局面在 " + x + "," + y + " 重复放置棋子");
    b[x][y] = p;
  }
  const sandbox = { board: b };
  vm.createContext(sandbox);
  vm.runInContext(CHESS_MATERIAL_CODE, sandbox);
  return sandbox.isInsufficientMaterial();
}

test("国际象棋：子力不足按标准简化清单判和（K vs K / K+B vs K / K+N vs K / 同色格双象）", () => {
  assert.equal(insufficient([]), true, "K vs K 应判和");
  assert.equal(insufficient([[7, 2, "♗"]]), true, "K+B vs K 应判和");
  assert.equal(insufficient([[0, 2, "♝"]]), true, "K+B vs K（黑方单象）应判和");
  assert.equal(insufficient([[7, 2, "♘"]]), true, "K+N vs K 应判和");
  assert.equal(insufficient([[0, 2, "♞"]]), true, "K+N vs K（黑方单马）应判和");
  // (x+y)%2 同为 1：白象 [7,2] 与黑象 [1,2] 位于同色格。
  assert.equal(insufficient([[7, 2, "♗"], [1, 2, "♝"]]), true, "K+B vs K+B 且双象同色格应判和");
});

test("国际象棋：其它子力组合不自动判和（K+N vs K+N、双象异色、K+2N vs K 等）", () => {
  assert.equal(insufficient([[7, 2, "♘"], [1, 2, "♞"]]), false, "K+N vs K+N 不自动判和");
  // 白象 [7,2] 奇偶 1，黑象 [1,1] 奇偶 0：异色格。
  assert.equal(insufficient([[7, 2, "♗"], [1, 1, "♝"]]), false, "K+B vs K+B 双象异色不自动判和");
  assert.equal(insufficient([[7, 2, "♘"], [7, 5, "♘"]]), false, "K+2N vs K 不自动判和");
  assert.equal(insufficient([[7, 2, "♗"], [7, 5, "♗"]]), false, "K+B+B vs K 不自动判和");
  assert.equal(insufficient([[7, 2, "♗"], [1, 2, "♞"]]), false, "K+B vs K+N 不自动判和");
  assert.equal(insufficient([[7, 2, "♗"], [1, 2, "♝"], [6, 0, "♙"]]), false, "有兵不自动判和");
  assert.equal(insufficient([[0, 0, "♜"], [7, 2, "♗"]]), false, "有车不自动判和");
  assert.equal(insufficient([[7, 2, "♗"], [0, 3, "♛"]]), false, "有后不自动判和");
});

test("国际象棋：规则说明写明子力不足清单与切模式不自动重开，看门狗参数与文案齐全", () => {
  assert.ok(CHESS_HTML.includes('id="chess-rules"'), "页面应有可见规则说明 #chess-rules");
  assert.ok(CHESS_HTML.includes("切换模式不会自动重开"), "规则说明应写清切模式不自动重开");
  assert.ok(CHESS_HTML.includes("K+B vs K+B 且双方各一只象、双象位于同色格"), "规则说明应写清同色格双象判和条件");
  assert.ok(CHESS_HTML.includes("K+N vs K+N"), "规则说明应列出不自动判和的例外");
  assert.ok(CHESS_HTML.includes("15 秒内没有返回 bestmove"), "规则说明应写清 Stockfish 15 秒看门狗");
  assert.match(CHESS_HTML, /const STOCKFISH_WATCHDOG_MS\s*=\s*15000/);
  assert.ok(CHESS_HTML.includes('stockfishFallback("Stockfish思考超时'), "超时应走 stockfishFallback 且带可见原因");
  const setModeSrc = extractFunction(CHESS_HTML, "setMode");
  assert.equal(/restart\s*\(/.test(setModeSrc), false, "setMode 不应自动调用 restart()/resetChessBoard() 重开");
  assert.equal(/resetChessBoard\s*\(/.test(setModeSrc), false, "setMode 不应自动清盘");
});

/* ============================== 国际象棋：Stockfish 看门狗 ============================== */
const SF_CODE = loadFunctions(CHESS_HTML, ["stockfishMove", "stockfishFallback", "cancelAITimer"]);
function newSfContext(state = {}) {
  const calls = { posted: [], timers: [], cleared: [], terminated: 0, aiMove: 0, info: "", tryMove: [] };
  const worker = {
    onmessage: null,
    onerror: null,
    postMessage(msg) { calls.posted.push(String(msg)); },
    terminate() { calls.terminated++; },
  };
  const sandbox = {
    online: { active: false },
    mode: "stockfish",
    gameEnd: false,
    animating: false,
    aiTurnId: 1,
    aiTimer: null,
    stockfishFailed: false,
    stockfishWatchdog: null,
    STOCKFISH_WATCHDOG_MS: 15000,
    stockfish: worker,
    turn: "black",
    board: emptyChessBoard(),
    isAITurn() { return sandbox.turn === "black" && !sandbox.gameEnd; },
    boardToFEN() { return "8/8/8/8/8/8/8/8 b - - 0 1"; },
    tryMove(x1, y1, x2, y2, byAI, promo) {
      calls.tryMove.push({ x1, y1, x2, y2, byAI, promo });
      sandbox.turn = "white"; // 走完换手，模拟真实 AI 走子后不再轮到 AI
    },
    aiMove() { calls.aiMove++; },
    document: {
      getElementById() {
        return { set innerHTML(v) { calls.info = String(v); }, get innerHTML() { return calls.info; } };
      },
    },
    setTimeout(fn, ms) {
      const timer = { fn, ms, id: calls.timers.length + 1 };
      calls.timers.push(timer);
      return timer.id;
    },
    clearTimeout(id) { calls.cleared.push(id); },
    ...state,
  };
  vm.createContext(sandbox);
  vm.runInContext(SF_CODE, sandbox);
  return { sandbox, calls, worker };
}

test("国际象棋：Stockfish 15 秒无 bestmove → 看门狗终止旧 Worker、可见提示、普通 AI 补一手", () => {
  const { sandbox, calls } = newSfContext();
  sandbox.stockfishMove();
  assert.equal(calls.timers.length, 1, "发出 go 后应只挂一个看门狗");
  assert.equal(calls.timers[0].ms, 15000, "看门狗阈值应为 15000ms");
  assert.deepEqual(calls.posted, ["position fen 8/8/8/8/8/8/8/8 b - - 0 1", "go movetime 8000"]);
  assert.match(calls.info, /Stockfish AI思考中/);

  calls.timers[0].fn(); // 模拟 15 秒超时
  assert.equal(sandbox.stockfishWatchdog, null);
  assert.equal(calls.terminated, 1, "超时应终止旧 Worker");
  assert.equal(sandbox.stockfish, null);
  assert.equal(sandbox.stockfishFailed, true, "应标记本局后续 AI 改用普通 AI");
  assert.match(calls.info, /Stockfish思考超时/, "状态栏应有可见超时原因");
  assert.match(calls.info, /已改用普通AI/);
  assert.equal(calls.timers.length, 2, "降级后应安排一次普通 AI 补手");
  assert.equal(calls.timers[1].ms, 200);
  calls.timers[1].fn();
  assert.equal(calls.aiMove, 1, "应补一手普通 AI，不能停在思考中");
});

test("国际象棋：Stockfish 在 15 秒内返回 bestmove → 清除看门狗并按 UCI 走子", () => {
  const { sandbox, calls, worker } = newSfContext();
  sandbox.stockfishMove();
  const watchdog = calls.timers[0];
  const onMessage = worker.onmessage;
  onMessage({ data: "bestmove e7e5" });
  assert.ok(calls.cleared.includes(watchdog.id), "收到 bestmove 应清看门狗");
  assert.equal(sandbox.stockfishWatchdog, null);
  assert.equal(calls.tryMove.length, 1);
  assert.deepEqual(plain(calls.tryMove[0]), { x1: 1, y1: 4, x2: 3, y2: 4, byAI: true, promo: "" });
  assert.equal(calls.terminated, 0, "正常应答不应终止 Worker");
  // 已清除的看门狗即使被迟到触发，也因回合/代次不符不再降级。
  watchdog.fn();
  assert.equal(calls.aiMove, 0);
  assert.equal(calls.timers.length, 1, "不应再安排补手");
});

test("国际象棋：重开/切模式（cancelAITimer）清除看门狗，旧 bestmove 与旧定时器不落到新局", () => {
  const { sandbox, calls, worker } = newSfContext();
  sandbox.stockfishMove();
  const watchdog = calls.timers[0];
  const oldOnMessage = worker.onmessage;
  sandbox.cancelAITimer(); // 等价于重开/切模式/重新安排 AI
  assert.ok(calls.cleared.includes(watchdog.id), "cancelAITimer 应清除看门狗");
  assert.equal(sandbox.stockfish, null);
  assert.equal(calls.terminated, 1);
  assert.equal(sandbox.aiTurnId, 2, "代次应递增");
  oldOnMessage({ data: "bestmove e2e4" }); // 旧 Worker 的迟到 bestmove
  assert.equal(calls.tryMove.length, 0, "旧 bestmove 不应落到新局");
  watchdog.fn(); // 旧看门狗迟到触发
  assert.equal(calls.aiMove, 0, "旧看门狗不应触发补手");
  assert.equal(calls.timers.length, 1, "旧看门狗不应再安排补手");
});

test("国际象棋：降级后旧看门狗迟到触发不会重复降级/重复补手", () => {
  const { sandbox, calls } = newSfContext();
  sandbox.stockfishMove();
  const watchdog = calls.timers[0];
  sandbox.stockfishFallback("Stockfish加载失败");
  assert.ok(calls.cleared.includes(watchdog.id), "stockfishFallback 应清除看门狗");
  watchdog.fn(); // 模拟已排队的超时回调仍被执行
  assert.equal(calls.aiMove, 0);
  assert.equal(calls.timers.length, 2, "只应保留 fallback 的 200ms 补手定时器，不应重复安排");
  calls.timers[1].fn();
  assert.equal(calls.aiMove, 1, "普通 AI 只补一手");
});

/* ============================== 围棋：本地认输 ============================== */
const GO_RESIGN_CODE = loadFunctions(GO_HTML, ["goHumanColorNum", "isGoHumanWin", "updateGoResignButton", "resignGame"]);
function newGoResignContext(state = {}) {
  const calls = { confirm: [], report: [], record: [], cancel: 0, statuses: [], sfx: [], timers: [] };
  const btn = { disabled: false };
  const sandbox = {
    online: { active: false },
    mode: "双人模式",
    turn: "black",
    playerColor: null,
    gameOver: false,
    passCount: 1,
    koPosition: [9, 9],
    score: { black: 7.5, white: 2 },
    confirmResult: true,
    confirm(msg) { calls.confirm.push(String(msg)); return sandbox.confirmResult; },
    cancelPendingAI() { calls.cancel++; },
    calculateScore() { return sandbox.score; },
    reportScore(game, score) { calls.report.push([game, score]); },
    recordWin(w) { calls.record.push(w); },
    setGoStatus(html) { calls.statuses.push(String(html)); },
    document: { getElementById(id) { return id === "goResignBtn" ? btn : null; } },
    window: {
      GameSFX: { play(name) { calls.sfx.push(String(name)); } },
      setTimeout(fn, ms) { calls.timers.push({ fn, ms }); return calls.timers.length; },
      // 2026-12-30 第十六轮：认输确认改为页内 MMDialog.confirm（异步 Promise<boolean>）；旧 confirm 同步桩仅保留记录用途。
      MMDialog: { confirm(msg) { calls.confirm.push(String(msg)); return Promise.resolve(sandbox.confirmResult); } },
    },
    ...state,
  };
  vm.createContext(sandbox);
  vm.runInContext(GO_RESIGN_CODE, sandbox);
  return { sandbox, calls, btn };
}

test("围棋：双人模式本地认输——当前行棋方黑方认输，白方胜，只结算/上报一次，终局后禁用", async () => {
  const { sandbox, calls, btn } = newGoResignContext({ turn: "black", score: { black: 7.5, white: 2 } });
  await sandbox.resignGame();
  assert.equal(calls.confirm.length, 1);
  assert.match(calls.confirm[0], /当前行棋方（黑方）认输/);
  assert.equal(sandbox.gameOver, true);
  assert.equal(sandbox.passCount, 0);
  assert.equal(sandbox.koPosition, null);
  assert.equal(calls.cancel, 1, "认输应取消挂起的 AI");
  assert.deepEqual(calls.report, [["go", 2]], "双人模式真人获胜，按胜者白方当前分数上报一次");
  assert.deepEqual(calls.record, [2], "只记一次白胜");
  assert.match(calls.statuses[0], /黑方认输，白方获胜/);
  assert.match(calls.statuses[0], /不数子、不清死子/);
  assert.equal(btn.disabled, true, "终局后认输按钮应禁用");
  assert.ok(calls.sfx.includes("go/end"));
  assert.equal(calls.timers.length, 1);
  calls.timers[0].fn();
  assert.ok(calls.sfx.includes("go/win"), "双人模式认输局终局音为 win");

  await sandbox.resignGame(); // 再点一次（或双击的第二下）
  assert.equal(calls.confirm.length, 1, "终局后不再弹确认框");
  assert.equal(calls.report.length, 1, "不得重复上报");
  assert.equal(calls.record.length, 1, "不得重复记胜");
  assert.equal(calls.cancel, 1, "不得再取消/结算");
});

test("围棋：双人模式轮到白方时由白方认输，黑方胜，按黑方分数上报", async () => {
  const { sandbox, calls } = newGoResignContext({ turn: "white", score: { black: 10, white: 3.5 } });
  await sandbox.resignGame();
  assert.match(calls.confirm[0], /当前行棋方（白方）认输/);
  assert.match(calls.statuses[0], /白方认输，黑方获胜/);
  assert.deepEqual(calls.report, [["go", 10]]);
  assert.deepEqual(calls.record, [1]);
});

test("围棋：认输确认框点取消不改变棋局，也不上报", async () => {
  const { sandbox, calls, btn } = newGoResignContext({ confirmResult: false });
  await sandbox.resignGame();
  assert.equal(calls.confirm.length, 1);
  assert.equal(sandbox.gameOver, false);
  assert.equal(sandbox.passCount, 1);
  assert.deepEqual(plain(sandbox.koPosition), [9, 9]);
  assert.equal(calls.report.length, 0);
  assert.equal(calls.record.length, 0);
  assert.equal(calls.cancel, 0);
  assert.equal(btn.disabled, false, "取消后按钮保持可用");
});

test("围棋：人机模式玩家认输判 AI 获胜，不记本地胜场/不上报，终局音 lose", async () => {
  for (const [mode, playerColor, resignerName, winnerName] of [
    ["普通AI", "white", "白方", "黑方"],
    ["最强AI", "black", "黑方", "白方"],
  ]) {
    const { sandbox, calls, btn } = newGoResignContext({ mode, playerColor });
    await sandbox.resignGame();
    assert.match(calls.confirm[0], /AI 获胜/);
    assert.match(calls.statuses[0], new RegExp(resignerName + "认输，" + winnerName + "获胜"));
    assert.equal(sandbox.gameOver, true);
    assert.equal(calls.report.length, 0, "AI 获胜不上报");
    assert.equal(calls.record.length, 0, "AI 获胜不记本地胜场");
    assert.equal(btn.disabled, true);
    assert.ok(calls.sfx.includes("go/end"));
    calls.timers[0].fn();
    assert.ok(calls.sfx.includes("go/lose"), "玩家认输终局音为 lose");
  }
});

test("围棋：联机中 resignGame 直接返回（认输走共享对局条），本地不改状态", async () => {
  const { sandbox, calls } = newGoResignContext({ online: { active: true } });
  await sandbox.resignGame();
  assert.equal(calls.confirm.length, 0);
  assert.equal(sandbox.gameOver, false);
  assert.equal(calls.report.length + calls.record.length + calls.cancel, 0);
});

test("围棋：规则说明写清死子/停手/简易劫/认输，联机禁用清单包含认输按钮", () => {
  assert.ok(GO_HTML.includes('id="go-rules"'), "页面应有可见规则说明 #go-rules");
  assert.ok(GO_HTML.includes("有气但不足两眼的死子不会自动清除"), "应写清有气死子不自动清除");
  assert.ok(GO_HTML.includes("只清“完全无气”的棋串"), "应写清只清完全无气棋串");
  assert.ok(GO_HTML.includes("不区分是哪一方点击"), "应写清结束棋局不区分点击方");
  assert.ok(GO_HTML.includes("连续累计两次才清死子并数子结算"), "应写清需累计两次停手");
  assert.ok(GO_HTML.includes("简易打劫"), "应写清本地简易打劫口径");
  assert.ok(GO_HTML.includes("不记全局同形、多劫等复杂规则"), "应写清本地不记复杂劫/无气规则");
  assert.ok(GO_HTML.includes('id="goResignBtn"') && GO_HTML.includes('onclick="resignGame()"'), "应有本地认输按钮");
  const localButtonsSrc = extractFunction(GO_HTML, "onlineLocalButtons");
  assert.ok(localButtonsSrc.includes('button[onclick="resignGame()"]'), "联机进入时应禁用本地认输按钮");
  assert.ok(GO_HTML.includes("联机时禁用，请用共享对局条"), "规则说明应写清联机请用共享对局条");
});

/* ============================== 中国象棋：长将/三次重复口径核对 ============================== */
const XIANGQI_IDX = (row, col) => row * 9 + col;
function xiangqiState(pieces, turn) {
  const board = Array(90).fill("");
  for (const [row, col, piece] of pieces) {
    assert.equal(board[XIANGQI_IDX(row, col)], "", "象棋测试局面在 " + row + "," + col + " 重复放置棋子");
    board[XIANGQI_IDX(row, col)] = piece;
  }
  return XiangqiRules.createState({ board, turn });
}

test("中国象棋：连续将军的循环在第 3 次重复时按三次重复和棋结束（长将不单独判负）", () => {
  // 黑将 (0,4)/(0,3) 往返，红车 (1,3)/(1,4) 每步都将军；红兵 (5,4) 挡住两帅照面。
  // 红方每步都是将军（长将），但本页口径不区分长将：同一局面（棋盘+行棋方）第 3 次出现即和棋。
  let state = xiangqiState([[0, 4, "bK"], [1, 0, "rR"], [9, 4, "rK"], [5, 4, "rP"]], XiangqiRules.SIDE_RED);
  const sequence = [
    [[1, 0], [1, 4]], // 红车将军
    [[0, 4], [0, 3]], // 黑将避
    [[1, 4], [1, 3]], // 红车将军
    [[0, 3], [0, 4]], // 黑将回
    [[1, 3], [1, 4]], // 红车将军
    [[0, 4], [0, 3]],
    [[1, 4], [1, 3]],
    [[0, 3], [0, 4]],
    [[1, 3], [1, 4]], // 这一步后同一局面第 3 次出现
  ];
  for (let i = 0; i < sequence.length; i++) {
    assert.equal(state.status, "playing", "第 " + (i + 1) + " 步前不应已终局");
    const [from, to] = sequence[i];
    state = XiangqiRules.applyMove(state, XIANGQI_IDX(from[0], from[1]), XIANGQI_IDX(to[0], to[1]));
  }
  assert.equal(state.status, "finished");
  assert.deepEqual(state.result, { winner: null, reason: "threefold" }, "长将循环应按三次重复和棋，而不是长将判负");
  assert.equal(state.lastMove.check, true, "终局这一手仍是将军");
  assert.equal(XiangqiRules.isInCheck(state, XiangqiRules.SIDE_BLACK), true);
  assert.equal(XiangqiRules.isCheckmate(state, XiangqiRules.SIDE_BLACK), false);
  assert.equal(state.positionCounts[XiangqiRules.positionKey(state)], 3);
});

test("中国象棋：将死/困毙优先于三次重复（既定判定顺序）", () => {
  // 构造将死局面（与 xiangqi-rules.test.cjs 的“双车错将死”同型）：
  // 黑将 (0,4)、黑车 (0,3)/(0,5)，红车 (1,8)、红兵 (2,4)、红帅 (9,4)；红车 17→13 将死。
  const preMate = xiangqiState([
    [0, 3, "bR"], [0, 4, "bK"], [0, 5, "bR"],
    [1, 8, "rR"], [2, 4, "rP"], [9, 4, "rK"],
  ], XiangqiRules.SIDE_RED);
  const mate = XiangqiRules.applyMove(preMate, XIANGQI_IDX(1, 8), XIANGQI_IDX(1, 4));
  assert.deepEqual(mate.result, { winner: XiangqiRules.SIDE_RED, reason: "checkmate" });
  const key = XiangqiRules.positionKey(mate);
  const forced = XiangqiRules.createState({
    board: mate.board.slice(),
    turn: XiangqiRules.SIDE_BLACK,
    positionCounts: { [key]: 3 },
  });
  assert.deepEqual(forced.result, { winner: XiangqiRules.SIDE_RED, reason: "checkmate" }, "将死应优先于三次重复");
});

test("中国象棋：规则模块只按“棋盘+行棋方”计数，页面规则文案与实现口径一致", () => {
  const keyFn = extractFunction(XIANGQI_RULES_SRC, "positionKeyFor");
  assert.equal(/inCheck|isInCheck|check|moveCount/.test(keyFn), false, "三次重复键不应掺入将军状态/步数");
  assert.equal(/longCheck|perpetual|长将判负/i.test(XIANGQI_RULES_SRC), false, "规则模块不应有长将判负特判");
  assert.ok(XIANGQI_HTML.includes("不区分“长将”“长捉”"), "规则弹窗应写明不区分长将/长捉");
  assert.ok(XIANGQI_HTML.includes("没有 60 回合/120 回合自然限着"), "规则弹窗应写明没有自然限着");
  assert.ok(XIANGQI_HTML.includes("将死/困毙优先于三次重复"), "规则弹窗应写明判定顺序");
  const outcomeFn = extractFunction(XIANGQI_RULES_SRC, "outcomeFor");
  assert.ok(outcomeFn.indexOf("hasLegalMoveForSide") < outcomeFn.indexOf("positionCounts"), "实现应先判将死/困毙，再判三次重复");
});
