// 运行：node --test --test-isolation=none games/test/regression-board4.test.cjs
/* ============================================================================
   文件：games/test/regression-board4.test.cjs —— 2026-12-29 四款棋类审计回归
   【用途】不启动浏览器、不联网，用 Node vm 从页面抽取真实规则函数验证本轮修复：
     · 五子棋：满盘且最后一手不成五 → 和棋（gameEnd=true、提示和棋、不再切回合/AI、不记胜场）；
     · 围棋：简易打劫只认“提一子且提子方为单子”；提子方连成多子时对方可合法回提（倒扑/非劫形），
       同时真实单子劫仍被禁止立即回提；
     · 国际象棋：AI 升变不弹窗，普通 AI 自动升后、Stockfish 按 UCI 升变字母；真人升变用页内 MMDialog.choice（浏览器测试），
       无弹窗层的 Node vm 沙箱按默认升后；
       Stockfish Worker 加载失败会终止坏 Worker、标记失败并在 AI 回合改走普通 AI（不再停在“思考中”）；
       易位分支与普通走子一样含 50 步/重复/子力不足判和检查（源码门禁 + 浏览器审计另行覆盖）。
   【运行方式】仓库根目录：node --test --test-isolation=none games/test/regression-board4.test.cjs
   【修改注意】这些断言锁定本轮修复的规则；改规则前先确认不是回归。改动页面函数签名/依赖时同步本文件。
   ========================================================================== */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ROOT = path.join(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const GOMOKU_HTML = read("games/gomoku.html");
const GO_HTML = read("games/go/index.html");
const CHESS_HTML = read("games/chess.html");

/* 从 HTML 源码里按函数名截出一个完整 function 声明（处理注释/字符串/模板/正则）。 */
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
  return names.map((n) => extractFunction(src, n)).join("\n\n");
}

/* ============================== 五子棋 ============================== */
const GOMOKU_CODE = loadFunctions(GOMOKU_HTML, ["play", "checkWin", "countLine", "isGomokuBoardFull"]);

function fullishBoard(full = true) {
  // 15×15 的 (i+2j)%4<2 染色：横/竖/两条对角线都没有五连；留 (0,0) 空给最后一手。
  const b = [];
  for (let i = 0; i < 15; i++) {
    b[i] = [];
    for (let j = 0; j < 15; j++) b[i][j] = (i + 2 * j) % 4 < 2 ? 1 : 2;
  }
  if (full) b[0][0] = 0;
  return b;
}

function newGomokuContext(state = {}) {
  const calls = { alerts: [], infos: [], wins: [], scores: 0, ai: 0, sfx: [] };
  const sandbox = {
    online: { active: false },
    board: fullishBoard(),
    turn: 1,
    mode: "player",
    gameEnd: false,
    alert(msg) { calls.alerts.push(String(msg)); },
    setGomokuInfo(html) { calls.infos.push(String(html)); },
    recordWin(c) { calls.wins.push(c); },
    isGomokuReportableWin() { return false; },
    addScore() { calls.scores++; },
    playGomokuSfx(n) { calls.sfx.push(n); },
    scheduleAIMove() { calls.ai++; },
    update() {},
    ...state,
  };
  vm.createContext(sandbox);
  vm.runInContext(GOMOKU_CODE, sandbox);
  return { sandbox, calls };
}

test("五子棋：满盘且最后一手不成五时判和棋（不切回合、不记胜场、不再安排 AI）", () => {
  for (const mode of ["player", "ai", "pro"]) {
    const { sandbox, calls } = newGomokuContext({ mode });
    sandbox.play(0, 0, false);
    assert.equal(sandbox.board[0][0], 1, "最后一手应落在空点");
    assert.equal(sandbox.isGomokuBoardFull(), true);
    assert.equal(sandbox.gameEnd, true, mode + " 模式满盘应终局");
    assert.equal(sandbox.turn, 1, "和棋后不应切回合");
    assert.match(calls.infos.join("|"), /和棋/);
    assert.match(calls.alerts.join("|"), /和棋/);
    assert.equal(calls.wins.length, 0, "和棋不记胜场");
    assert.equal(calls.ai, 0, "和棋后不应再安排 AI");
  }
});

test("五子棋：满盘最后一手成五仍判胜（胜优先于和）", () => {
  const board = fullishBoard();
  // 把 (0,0) 留空，并在其右侧造 4 颗黑子：j=1..4 原本按染色不全是黑，这里直接改盘。
  for (let j = 1; j <= 4; j++) {
    board[0][j] = 1;
    // 保持全局无五连：避免其它位置被这行改动影响判定不必要，只清掉 (0,5) 防 6 连。
    board[0][5] = 2;
  }
  const { sandbox, calls } = newGomokuContext({ board });
  sandbox.play(0, 0, false);
  assert.equal(sandbox.gameEnd, true);
  assert.match(calls.infos.join("|"), /黑棋胜利/);
  assert.match(calls.alerts.join("|"), /黑棋胜利/);
  assert.equal(calls.wins.length, 1, "成五仍记胜");
  assert.equal(calls.ai, 0);
});

/* ============================== 围棋 ============================== */
const GO_CODE = loadFunctions(GO_HTML, ["copyBoard", "sameBoard", "getGroup", "hasLiberty", "removeGroup", "playMove"]);

function emptyGoBoard() {
  return Array.from({ length: 19 }, () => Array(19).fill(0));
}
function newGoContext(state = {}) {
  const calls = { status: [], draw: 0, sfx: [] };
  const sandbox = {
    boardData: emptyGoBoard(),
    turn: "black",
    koPosition: null,
    passCount: 0,
    gameOver: false,
    boardHistory: [],
    moveHistory: [],
    drawBoard() { calls.draw++; },
    setGoStatus(html) { calls.status.push(String(html)); },
    ...state,
  };
  vm.createContext(sandbox);
  vm.runInContext(GO_CODE, sandbox);
  return { sandbox, calls };
}
function plain(v) { return v === null || v === undefined ? v : JSON.parse(JSON.stringify(v)); }

test("围棋：提子方连成多子时对方可合法回提（不能被简易劫点误禁）", () => {
  const b = emptyGoBoard();
  // 白单子 A=(9,9) 仅一气 B=(9,10)；黑 B 落子后与 C=(8,10)、(8,9) 连成三子，仅剩 A 一气。
  // 白回提 A 会提掉这 3 颗黑子，不是恢复原局面（不是劫），必须允许。
  b[9][9] = 2;
  b[8][9] = 1; b[10][9] = 1; b[9][8] = 1;
  b[8][10] = 1;
  for (const [x, y] of [[7, 9], [8, 8], [7, 10], [8, 11], [9, 11], [10, 10]]) b[x][y] = 2;
  const { sandbox, calls } = newGoContext({ boardData: b, turn: "black" });
  sandbox.playMove(9, 10); // 黑提白 A
  assert.equal(sandbox.boardData[9][9], 0, "A 应被提掉");
  assert.equal(sandbox.boardData[9][10], 1);
  assert.equal(sandbox.koPosition, null, "提子方为多子，不是劫，不应记劫点");
  assert.equal(sandbox.turn, "white");
  sandbox.playMove(9, 9); // 白回提 3 颗黑子
  assert.equal(sandbox.boardData[9][9], 2, "白应能合法回提");
  assert.equal(sandbox.boardData[9][10], 0);
  assert.equal(sandbox.boardData[8][10], 0);
  assert.equal(sandbox.boardData[8][9], 0);
  assert.equal(sandbox.turn, "black");
  assert.ok(!calls.status.some((s) => /打劫/.test(s)), "不应提示打劫");
});

test("围棋：真实单子劫仍禁止立即回提，中间落子后解除", () => {
  const b = emptyGoBoard();
  b[9][9] = 2;
  b[8][9] = 1; b[10][9] = 1; b[9][8] = 1;
  for (const [x, y] of [[8, 10], [10, 10], [9, 11]]) b[x][y] = 2;
  const { sandbox, calls } = newGoContext({ boardData: b, turn: "black" });
  sandbox.playMove(9, 10); // 黑提白 A，黑单子仅一气 A
  assert.deepEqual(plain(sandbox.koPosition), [9, 9], "提一子且提子方为单子应记劫点");
  assert.equal(sandbox.turn, "white");
  const before = plain(sandbox.boardData);
  sandbox.playMove(9, 9); // 白立即回提：必须被拒
  assert.deepEqual(plain(sandbox.boardData), before, "劫点回提应被拒绝");
  assert.equal(sandbox.turn, "white");
  assert.match(calls.status.join("|"), /打劫/);
  sandbox.playMove(0, 0); // 白找劫材
  assert.equal(sandbox.koPosition, null, "中间落子后劫点应失效");
  assert.equal(sandbox.turn, "black");
});

/* ============================== 国际象棋 ============================== */
const CHESS_FINISH_CODE = loadFunctions(CHESS_HTML, [
  "chessNotify", "finishMove", "boardToFEN", "color", "check", "findKing", "isAttacked", "clearPath",
  "getMoves", "addMove", "lineMove", "pawnMove", "simulateMove", "isLegalMove", "noLegalMove",
  "isInsufficientMaterial", "isCastlingMove",
]);

function emptyChessBoard() {
  return Array.from({ length: 8 }, () => Array(8).fill(""));
}
function newChessFinishContext(state = {}) {
  const calls = { prompt: [], alerts: [], wins: [], status: [] };
  const sandbox = {
    online: { active: false },
    board: emptyChessBoard(),
    turn: "white",
    moved: { whiteKing: false, blackKing: false, whiteLeftRook: false, whiteRightRook: false, blackLeftRook: false, blackRightRook: false },
    lastMove: null,
    positionHistory: [],
    halfMoveClock: 0,
    gameEnd: false,
    animating: true,
    animFrom: null,
    animTo: null,
    animPiece: null,
    animCaptured: null,
    animByAI: true,
    animPromotion: null,
    inCheckKingPos: null,
    mode: "player",
    aiFirst: false,
    prompt(msg) { calls.prompt.push(String(msg)); return "Q"; },
    alert(msg) { calls.alerts.push(String(msg)); },
    recordWin(w) { calls.wins.push(w); },
    updateStatsDisplay() {},
    document: { getElementById() { return { innerHTML: "" }; } },
    isAITurn() { return false; },
    scheduleAIMove() {},
    draw() {},
    ...state,
  };
  vm.createContext(sandbox);
  vm.runInContext(CHESS_FINISH_CODE, sandbox);
  return { sandbox, calls };
}

function promotionPosition() {
  const b = emptyChessBoard();
  b[0][0] = "♚"; // 黑王 a8
  b[7][7] = "♔"; // 白王 h1
  return b;
}

test("国际象棋：普通 AI 升变自动升后且不弹 prompt", () => {
  const { sandbox, calls } = newChessFinishContext({
    board: promotionPosition(),
    turn: "white", // 黑刚走完，finishMove 后轮到黑（AI）
    animFrom: [6, 0], animTo: [7, 0], animPiece: "♟", animCaptured: "",
    animByAI: true, animPromotion: null,
  });
  sandbox.finishMove();
  assert.equal(sandbox.board[7][0], "♛", "黑兵到 1 线应升后");
  assert.equal(calls.prompt.length, 0, "AI 升变不应向人类弹 prompt");
  assert.equal(sandbox.turn, "black");
});

test("国际象棋：三次重复局面按换手后的 FEN 记录并能判和（修复）", () => {
  const pre = emptyChessBoard();
  pre[7][4] = "♔"; pre[0][0] = "♚";
  const target = emptyChessBoard();
  target[6][4] = "♔"; target[0][0] = "♚";
  const { sandbox, calls } = newChessFinishContext({
    board: pre, turn: "white",
    animFrom: [7, 4], animTo: [6, 4], animPiece: "♔", animCaptured: "",
    animByAI: false, positionHistory: [],
  });
  // 目标局面：白王 e1→e2 后轮到黑方。先把该 FEN 预置两次，走完应第 3 次出现而判和。
  // 易位权对 FEN 有影响：统一置为“已失去易位权”，保证走王前后签名不变（本用例只测换手与重复）。
  sandbox.moved = { whiteKing: true, blackKing: true, whiteLeftRook: true, whiteRightRook: true, blackLeftRook: true, blackRightRook: true };
  sandbox.board = target; sandbox.turn = "black"; sandbox.lastMove = null;
  const f = sandbox.boardToFEN().replace(/ \d+ \d+$/, "");
  sandbox.board = pre; sandbox.turn = "white"; sandbox.positionHistory = [f, f];
  sandbox.finishMove();
  assert.equal(sandbox.board[6][4], "♔", "白王应走到 e2");
  assert.equal(sandbox.turn, "black");
  assert.equal(sandbox.positionHistory[sandbox.positionHistory.length - 1], f, "记录的位置签名必须与当前（换手后）FEN 一致");
  assert.equal(sandbox.gameEnd, true, "第 3 次出现应判和");
  assert.ok(calls.alerts.some((a) => /三次重复/.test(a)), "应弹出三次重复和棋提示");
});

test("国际象棋：Stockfish 升变按 UCI 字母（q/r/b/n）且不弹 prompt", () => {
  for (const [code, expected] of [["q", "♛"], ["r", "♜"], ["b", "♝"], ["n", "♞"]]) {
    const { sandbox, calls } = newChessFinishContext({
      board: promotionPosition(),
      turn: "white",
      animFrom: [6, 0], animTo: [7, 0], animPiece: "♟", animCaptured: "",
      animByAI: true, animPromotion: code,
    });
    sandbox.finishMove();
    assert.equal(sandbox.board[7][0], expected, "UCI " + code + " 应升为对应棋子");
    assert.equal(calls.prompt.length, 0);
  }
});

test("国际象棋：真人升变在无弹窗层的 vm 沙箱按默认升后（浏览器仍由 MMDialog.choice 四选一）", () => {
  const { sandbox, calls } = newChessFinishContext({
    board: promotionPosition(),
    turn: "white",
    animFrom: [6, 0], animTo: [7, 0], animPiece: "♟", animCaptured: "",
    animByAI: false,
  });
  sandbox.finishMove();
  assert.equal(sandbox.board[7][0], "♛", "无 window.MMDialog 的规则沙箱默认升后，不再调用原生 prompt");
  assert.equal(calls.prompt.length, 0, "不得再调用原生 prompt");
});

const STOCKFISH_FALLBACK_CODE = loadFunctions(CHESS_HTML, ["stockfishFallback"]);

function newStockfishFallbackContext(state = {}) {
  const calls = { terminate: 0, aiMove: 0, timers: [] };
  const sandbox = {
    online: { active: false },
    stockfish: { onmessage: function () {}, onerror: function () {}, terminate() { calls.terminate++; } },
    stockfishFailed: false,
    mode: "stockfish",
    gameEnd: false,
    animating: false,
    aiTurnId: 7,
    aiTimer: null,
    isAITurn() { return true; },
    document: { getElementById() { return { innerHTML: "" }; } },
    setTimeout(fn) { calls.timers.push(fn); return calls.timers.length; },
    clearTimeout() {},
    aiMove() { calls.aiMove++; },
    ...state,
  };
  vm.createContext(sandbox);
  vm.runInContext(STOCKFISH_FALLBACK_CODE, sandbox);
  return { sandbox, calls };
}

test("国际象棋：Stockfish 失败降级——终止坏 Worker、标记不可用、轮到 AI 时补普通 AI", () => {
  const { sandbox, calls } = newStockfishFallbackContext();
  sandbox.stockfishFallback("Stockfish加载失败");
  assert.equal(sandbox.stockfish, null);
  assert.equal(sandbox.stockfishFailed, true);
  assert.equal(calls.terminate, 1);
  assert.equal(calls.timers.length, 1);
  calls.timers[0](); // 模拟 200ms 后回调
  assert.equal(calls.aiMove, 1, "AI 回合应补一手普通 AI，不能停在思考中");
});

test("国际象棋：Stockfish 失败时若不在 AI 回合只记录失败，不抢走人类回合", () => {
  const { sandbox, calls } = newStockfishFallbackContext({ isAITurn() { return false; } });
  sandbox.stockfishFallback("Stockfish加载失败");
  assert.equal(sandbox.stockfishFailed, true);
  assert.equal(calls.timers.length, 0);
  assert.equal(calls.aiMove, 0);
});

test("国际象棋：易位分支同样包含 50 步/重复/子力不足判和检查（源码门禁）", () => {
  const tryMove = extractFunction(CHESS_HTML, "tryMove");
  const castlePart = tryMove.slice(0, tryMove.indexOf("// 普通移动"));
  assert.match(castlePart, /rep>=3/, "易位分支应检查三次重复");
  assert.match(castlePart, /halfMoveClock>=100/, "易位分支应检查五十步");
  assert.match(castlePart, /isInsufficientMaterial\(\)/, "易位分支应检查子力不足");
  // 普通走子与易位都不能在 AI 走子时弹升变 prompt。
  assert.match(extractFunction(CHESS_HTML, "finishMove"), /animByAI/);
  assert.match(extractFunction(CHESS_HTML, "aiMove"), /tryMove\([^)]*true\)/, "普通 AI 走子应标记 byAI");
  assert.match(extractFunction(CHESS_HTML, "stockfishMove"), /tryMove\([^)]*true/, "Stockfish 走子应标记 byAI");
});
