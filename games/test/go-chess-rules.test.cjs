// 运行：node --test games/test/go-chess-rules.test.cjs
/* ============================================================================
   文件：games/test/go-chess-rules.test.cjs —— 围棋/国际象棋内联规则回归测试
   【用途】不启动浏览器，直接从两个单页 HTML 里抽取纯规则函数，放进 Node 的 vm 沙箱里验证：
     · 围棋：成功落子清零连续停手计数；停一手清空打劫禁着点；打劫禁着只在紧接着的下一手有效；
       endGame() 只结算一次、只上报一次。
     · 国际象棋：普通走子/吃子后 moved.* 易位权更新；即使车、王回到原位也不能再易位；
       吃过路兵仍会清掉侧翼兵；未受将但无合法着法时判逼和；将死仍正常记胜。
   【运行方式】仓库根目录执行 node --test games/test/go-chess-rules.test.cjs；不需要浏览器、不联网、
   不读写 localStorage、不改仓库文件，只用 Node 内置模块（node:test、node:assert、node:fs、node:vm）。
   【依赖】games/go/index.html、games/chess.html 中的函数名与内联源码；改了函数签名/名字时要同步更新
   本测试的抽取清单。DOM、alert、上报等全部用桩替代，只验证规则状态。
   【修改注意】这些断言锁定本次修复的规则（停手/打劫/易位权/逼和），改规则前先确认不是回归。
   ========================================================================== */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const GO_HTML = fs.readFileSync(path.join(ROOT, 'games', 'go', 'index.html'), 'utf8');
const CHESS_HTML = fs.readFileSync(path.join(ROOT, 'games', 'chess.html'), 'utf8');

/* 从 HTML 源码里按函数名截出一个完整的 function 声明。
 * 用状态机跳过注释、字符串、模板字符串和正则字面量，再按花括号配对；只支持本仓库这两个页面的写法，
 * 不支持把函数名写进字符串之类的动态情况。找不到函数会抛错，提醒同步测试清单。 */
function extractFunction(src, name) {
  const match = new RegExp('(?:async\\s+)?function\\s+' + name + '\\s*\\(').exec(src);
  if (!match) throw new Error('未找到内联函数：' + name);

  // 判断当前位置的 / 是否开始一个正则字面量（而不是除号）：看前一个有效字符/关键字。
  function regexCanStart(index) {
    let i = index - 1;
    while (i >= 0 && /\s/.test(src[i])) i--;
    if (i < 0) return true;
    const ch = src[i];
    if ('([{,;:=!&|?+-*%^~<>'.includes(ch)) return true;
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j >= 0 && /[\w$]/.test(src[j])) j--;
      const word = src.slice(j + 1, i + 1);
      return ['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'instanceof', 'yield', 'await'].includes(word);
    }
    return false;
  }

  let depth = 0;
  let started = false;
  let state = 'code';
  let inRegexClass = false;
  for (let i = match.index; i < src.length; i++) {
    const c = src[i];
    const next = src[i + 1];
    if (state === 'code') {
      if (c === '/' && next === '/') { state = 'lineComment'; i++; continue; }
      if (c === '/' && next === '*') { state = 'blockComment'; i++; continue; }
      if (c === "'") { state = 'single'; continue; }
      if (c === '"') { state = 'double'; continue; }
      if (c === '`') { state = 'template'; continue; }
      if (c === '/' && regexCanStart(i)) { state = 'regex'; inRegexClass = false; continue; }
      if (c === '{') { depth++; started = true; continue; }
      if (c === '}') {
        depth--;
        if (started && depth === 0) return src.slice(match.index, i + 1);
      }
      continue;
    }
    if (state === 'lineComment') {
      if (c === '\n' || c === '\r') state = 'code';
      continue;
    }
    if (state === 'blockComment') {
      if (c === '*' && next === '/') { state = 'code'; i++; }
      continue;
    }
    if (state === 'single' || state === 'double' || state === 'template') {
      if (c === '\\') { i++; continue; }
      if ((state === 'single' && c === "'") || (state === 'double' && c === '"') || (state === 'template' && c === '`')) state = 'code';
      continue;
    }
    if (state === 'regex') {
      if (c === '\\') { i++; continue; }
      if (c === '[') { inRegexClass = true; continue; }
      if (c === ']') { inRegexClass = false; continue; }
      if (c === '/' && !inRegexClass) state = 'code';
    }
  }
  throw new Error('函数未闭合：' + name);
}

function loadFunctions(src, names) {
  return names.map((name) => extractFunction(src, name)).join('\n\n');
}

// vm 沙箱里 new 出来的数组/对象原型与宿主不同，deepStrictEqual 会因原型不同而失败；比较前先转成普通 JSON 值。
function plain(value) {
  return value === null || value === undefined ? value : JSON.parse(JSON.stringify(value));
}

/* ============================== 围棋 ============================== */

// playMove 依赖的纯规则函数；drawBoard/setGoStatus 在沙箱里换成桩。
const GO_PLAY_CODE = loadFunctions(GO_HTML, ['copyBoard', 'sameBoard', 'getGroup', 'hasLiberty', 'removeGroup', 'playMove']);

function emptyGoBoard() {
  return Array.from({ length: 19 }, () => Array(19).fill(0));
}

function newGoContext(state = {}) {
  const sandbox = {
    boardData: emptyGoBoard(),
    turn: 'black',
    koPosition: null,
    passCount: 0,
    gameOver: false,
    boardHistory: [],
    moveHistory: [],
    lastStatus: '',
    drawBoard() {},
    setGoStatus(html) { sandbox.lastStatus = String(html); },
    ...state,
  };
  vm.createContext(sandbox);
  vm.runInContext(GO_PLAY_CODE, sandbox);
  return sandbox;
}

test('围棋：成功落子把连续停手计数归零', () => {
  // 旧实现 playMove() 不清零，停一手后正常落子，再点一次「结束棋局」就会被当成第二次停手提前终局。
  const go = newGoContext({ passCount: 1 });
  go.playMove(3, 3);
  assert.equal(go.boardData[3][3], 1, '黑棋应落在 [3,3]');
  assert.equal(go.turn, 'white');
  assert.equal(go.passCount, 0);
});

test('围棋：打劫禁着只在紧接着的下一手有效，中间落子即解除', () => {
  const go = newGoContext();
  // 白子 [9,9] 被黑 [8,9]/[10,9]/[9,8] 三面围住，黑下 [9,10] 提掉这一颗白子。
  go.boardData[9][9] = 2;
  go.boardData[8][9] = 1;
  go.boardData[10][9] = 1;
  go.boardData[9][8] = 1;
  go.playMove(9, 10);
  assert.deepEqual(plain(go.koPosition), [9, 9], '单颗提子后应记录劫点');
  assert.equal(go.turn, 'white');

  // 白棋立即回提同一劫点：必须被拒绝，棋盘和劫点都不变。
  const before = go.copyBoard();
  go.playMove(9, 9);
  assert.equal(go.sameBoard(before, go.boardData), true);
  assert.equal(go.turn, 'white');
  assert.deepEqual(plain(go.koPosition), [9, 9]);
  assert.match(go.lastStatus, /打劫/);

  // 白棋先在别处找劫材：劫点应清空，之后黑棋可以回提 [9,9]。
  go.playMove(0, 0);
  assert.equal(go.koPosition, null, '中间落子后旧劫点应失效');
  assert.equal(go.turn, 'black');
  go.playMove(9, 9);
  assert.equal(go.boardData[9][9], 1, '劫点失效后黑棋应能在原劫点落子');
});

const GO_END_CODE = loadFunctions(GO_HTML, ['goHumanColorNum', 'isGoHumanWin', 'endGame']);

function newGoEndContext(state = {}) {
  const sandbox = {
    gameOver: false,
    passCount: 0,
    koPosition: null,
    // 真人胜者判定依赖：默认双人模式（双方都是真人）；测试用例可覆盖 mode/playerColor。
    mode: '双人模式',
    playerColor: null,
    deadGroups: [],
    score: { black: 10, white: 5 },
    calls: { report: [], record: [], cancel: 0, draws: 0, removed: [], statuses: [] },
    cancelPendingAI() { sandbox.calls.cancel++; },
    findDeadGroups() { return sandbox.deadGroups; },
    removeGroup(group) { sandbox.calls.removed.push(group); },
    drawBoard() { sandbox.calls.draws++; },
    calculateScore() { return sandbox.score; },
    reportScore(game, score) { sandbox.calls.report.push([game, score]); },
    recordWin(winner) { sandbox.calls.record.push(winner); },
    setGoStatus(html) { sandbox.calls.statuses.push(String(html)); },
    ...state,
  };
  vm.createContext(sandbox);
  vm.runInContext(GO_END_CODE, sandbox);
  return sandbox;
}

test('围棋：停一手会清空打劫禁着点，但不会结算', () => {
  // 停一手也是一手；旧实现只清 koPosition 于 playMove，导致停一手后仍不能回提。
  const go = newGoEndContext({ koPosition: [9, 9] });
  go.endGame();
  assert.equal(go.koPosition, null);
  assert.equal(go.passCount, 1);
  assert.equal(go.gameOver, false);
  assert.equal(go.calls.report.length, 0);
});

test('围棋：连续两次停手只结算并上报一次，再点也不会重复', () => {
  const go = newGoEndContext({ passCount: 1, koPosition: [9, 9], deadGroups: [[[1, 1]]] });
  go.endGame();
  assert.equal(go.gameOver, true);
  assert.equal(go.koPosition, null);
  assert.equal(go.calls.cancel, 1, '终局应取消挂起的 AI');
  assert.equal(go.calls.removed.length, 1, '终局应清除死棋');
  assert.deepEqual(go.calls.report, [['go', 10]], '只上报一次黑棋得分');
  assert.deepEqual(go.calls.record, [1], '黑胜只记一次');
  assert.equal(go.calls.draws, 1, '清死子后应重绘');
  assert.match(go.calls.statuses[0], /黑胜/);

  // 再次调用：旧实现会重复计分、重复记胜场和重复上报；现在应被 gameOver 闸门直接拦住。
  go.endGame();
  assert.equal(go.calls.report.length, 1);
  assert.equal(go.calls.record.length, 1);
  assert.equal(go.calls.draws, 1);
  assert.equal(go.calls.removed.length, 1);
});

/* ============================== 国际象棋 ============================== */

// 逼和/将死判定需要真实的走法生成与将军判断；只把界面/上报换成桩。
const CHESS_CODE = loadFunctions(CHESS_HTML, [
  'chessNotify', 'finishMove', 'boardToFEN', 'color', 'check', 'findKing', 'isAttacked', 'clearPath',
  'getMoves', 'addMove', 'lineMove', 'pawnMove', 'simulateMove', 'isLegalMove', 'noLegalMove',
  'isInsufficientMaterial', 'isCastlingMove',
]);

function emptyChessBoard() {
  return Array.from({ length: 8 }, () => Array(8).fill(''));
}

function newChessContext(state = {}) {
  const sandbox = {
    online: { active: false }, // 2026-12-29 联机接入：本地测试桩（recordWin/finishMove 等会读 online.active）
    board: emptyChessBoard(),
    turn: 'white',
    moved: {
      whiteKing: false, blackKing: false,
      whiteLeftRook: false, whiteRightRook: false,
      blackLeftRook: false, blackRightRook: false,
    },
    lastMove: null,
    positionHistory: [],
    halfMoveClock: 0,
    gameEnd: false,
    animating: true,
    animFrom: null,
    animTo: null,
    animPiece: null,
    animCaptured: null,
    inCheckKingPos: null,
    mode: 'player',
    aiFirst: false,
    alerts: [],
    wins: [],
    statsRefresh: 0,
    draw() {},
    alert(msg) { sandbox.alerts.push(String(msg)); },
    prompt() { return 'Q'; },
    recordWin(w) { sandbox.wins.push(w); },
    updateStatsDisplay() { sandbox.statsRefresh++; },
    document: { getElementById() { return { innerHTML: '' }; } },
    isAITurn() { return false; },
    scheduleAIMove() {},
    ...state,
  };
  vm.createContext(sandbox);
  vm.runInContext(CHESS_CODE, sandbox);
  return sandbox;
}

function placePieces(ctx, pieces) {
  for (const [piece, x, y] of pieces) ctx.board[x][y] = piece;
}

// 布置白方 e1 王、a1/h1 车和黑方 e8 王、a8/h8 车，用于验证易位权。
function placeRookEndgame(ctx) {
  placePieces(ctx, [
    ['♔', 7, 4], ['♖', 7, 0], ['♖', 7, 7],
    ['♚', 0, 4], ['♜', 0, 0], ['♜', 0, 7],
  ]);
}

test('象棋：普通走车后 moved 更新，车回到原位也不能再易位', () => {
  const chess = newChessContext();
  placeRookEndgame(chess);
  chess.animFrom = [7, 0]; chess.animTo = [6, 0]; chess.animPiece = '♖'; chess.animCaptured = '';
  chess.finishMove();

  assert.equal(chess.moved.whiteLeftRook, true, 'a1 车离开原位应永久失去后翼易位权');
  assert.equal(chess.moved.whiteKing, false);
  assert.equal(chess.moved.whiteRightRook, false);
  assert.equal(chess.board[6][0], '♖');
  assert.equal(chess.board[7][0], '');
  assert.equal(chess.boardToFEN().split(' ')[2], 'Kkq', 'FEN 不应再保留白方 Q 易位权');
  assert.equal(chess.isCastlingMove(7, 4, 7, 2, '♔'), false, '不能后翼易位');
  assert.equal(chess.isCastlingMove(7, 4, 7, 6, '♔'), true, '王翼易位权仍在');

  // 车从 a2 走回 a1：棋子回到原位，但 moved 标志不能回退。
  chess.turn = 'white';
  chess.animFrom = [6, 0]; chess.animTo = [7, 0]; chess.animPiece = '♖'; chess.animCaptured = '';
  chess.finishMove();
  assert.equal(chess.board[7][0], '♖');
  assert.equal(chess.moved.whiteLeftRook, true, '车回到原位后仍应视为已动过');
  assert.equal(chess.isCastlingMove(7, 4, 7, 2, '♔'), false);
  assert.equal(chess.boardToFEN().split(' ')[2], 'Kkq');
});

test('象棋：王走一步后双方易位权全部取消，原位车被吃也会取消对应易位权', () => {
  // 王走一步：白方两侧易位权都应消失。
  const kingMove = newChessContext();
  placeRookEndgame(kingMove);
  kingMove.animFrom = [7, 4]; kingMove.animTo = [6, 4]; kingMove.animPiece = '♔'; kingMove.animCaptured = '';
  kingMove.finishMove();
  assert.equal(kingMove.moved.whiteKing, true);
  assert.equal(kingMove.boardToFEN().split(' ')[2], 'kq');

  // 白车从 h1 吃掉 h8 的黑车：白方王翼权与自己动过的车都取消，黑方王翼权也因原位车被吃而取消。
  const rookCapture = newChessContext();
  placePieces(rookCapture, [['♔', 7, 4], ['♚', 0, 4], ['♖', 7, 7], ['♜', 0, 7]]);
  rookCapture.animFrom = [7, 7]; rookCapture.animTo = [0, 7]; rookCapture.animPiece = '♖'; rookCapture.animCaptured = '♜';
  rookCapture.finishMove();
  assert.equal(rookCapture.moved.whiteRightRook, true);
  assert.equal(rookCapture.moved.blackRightRook, true);
  assert.equal(rookCapture.moved.whiteKing, false);
  assert.equal(rookCapture.moved.blackKing, false);
});

test('象棋：吃过路兵仍会清掉侧翼被吃的兵（已修逻辑不回退）', () => {
  const chess = newChessContext();
  placePieces(chess, [
    ['♔', 7, 4], ['♚', 0, 4],
    ['♙', 3, 4], ['♟', 3, 5],
  ]);
  chess.lastMove = { piece: '♟', from: [1, 5], to: [3, 5], doublePawn: true };
  chess.animFrom = [3, 4]; chess.animTo = [2, 5]; chess.animPiece = '♙'; chess.animCaptured = '';
  chess.finishMove();

  assert.equal(chess.board[2][5], '♙', '白兵应落在 f6');
  assert.equal(chess.board[3][4], '', '白兵原格应清空');
  assert.equal(chess.board[3][5], '', 'f5 的黑兵应被过路吃掉');
  assert.equal(chess.lastMove.doublePawn, false);
  assert.equal(chess.gameEnd, false);
  assert.deepEqual(chess.wins, []);
});

test('象棋：未受将但无合法着法判逼和，不记胜场', () => {
  const chess = newChessContext();
  // 走后：黑王 a8、白王 c6、白后 b6。黑王未被将军，但 a7/b8/b7 三格都被控制。
  placePieces(chess, [['♚', 0, 0], ['♔', 2, 2], ['♕', 3, 1]]);
  chess.animFrom = [3, 1]; chess.animTo = [2, 1]; chess.animPiece = '♕'; chess.animCaptured = '';
  chess.finishMove();

  assert.equal(chess.turn, 'black');
  assert.equal(chess.gameEnd, true, '逼和应立即结束棋局');
  assert.match(chess.alerts.join('\n'), /逼和/);
  assert.deepEqual(chess.wins, [], '和棋不应记胜场');
  assert.equal(chess.statsRefresh, 0);
});

test('象棋：将死仍正常判胜并只记一次胜场（逼和分支不吞掉将死）', () => {
  const chess = newChessContext();
  // 走后：黑王 a8、白王 c6、白后 b7，黑王被将军且无路可走，白方将死获胜。
  placePieces(chess, [['♚', 0, 0], ['♔', 2, 2], ['♕', 2, 1]]);
  chess.animFrom = [2, 1]; chess.animTo = [1, 1]; chess.animPiece = '♕'; chess.animCaptured = '';
  chess.finishMove();

  assert.equal(chess.turn, 'black');
  assert.equal(chess.gameEnd, true);
  assert.deepEqual(chess.wins, ['white']);
  assert.equal(chess.statsRefresh, 1);
  assert.match(chess.alerts.join('\n'), /白棋胜利/);
});

/* ============================== 排行榜只统计真人获胜（真人口径） ============================== */

/* ---- 围棋：endGame 上报矩阵 / recordWin 本地与 /win 门禁 ---- */
test('围棋：人机普通AI后手（玩家黑）——AI白胜不上报不记胜，真人黑胜上报黑方目数并记胜/POST', () => {
  // AI 白胜：黑 2 目、白 8 目 → 胜者 2 是 AI；不 reportScore、不 recordWin、不 POST。
  const aiWin = newGoEndContext({ mode: '普通AI', playerColor: 'black', passCount: 1, score: { black: 2, white: 8 } });
  aiWin.endGame();
  assert.equal(aiWin.gameOver, true);
  assert.deepEqual(aiWin.calls.report, []);
  assert.deepEqual(aiWin.calls.record, []);

  // 真人黑胜：黑 9 目、白 3 目 → 上报黑方(胜者) 9 目，recordWin(1)。
  const humanWin = newGoEndContext({ mode: '普通AI', playerColor: 'black', passCount: 1, score: { black: 9, white: 3 } });
  humanWin.endGame();
  assert.deepEqual(humanWin.calls.report, [['go', 9]]);
  assert.deepEqual(humanWin.calls.record, [1]);
});

test('围棋：人机普通AI先手（AI黑/玩家白）——AI黑胜不上报；真人白胜上报白方目数（不是黑方/AI目数）', () => {
  const aiWin = newGoEndContext({ mode: '普通AI', playerColor: 'white', passCount: 1, score: { black: 12, white: 4 } });
  aiWin.endGame();
  assert.equal(aiWin.gameOver, true);
  assert.deepEqual(aiWin.calls.report, []);
  assert.deepEqual(aiWin.calls.record, []);

  const humanWin = newGoEndContext({ mode: '普通AI', playerColor: 'white', passCount: 1, score: { black: 6, white: 10.5 } });
  humanWin.endGame();
  assert.deepEqual(humanWin.calls.report, [['go', 10.5]], '玩家白胜必须报白方自己的目数，不是固定 score.black');
  assert.deepEqual(humanWin.calls.record, [2]);
});

test('围棋：最强AI 同样只真人胜上报；和棋任何模式都不上报/不记胜；双人按胜者目数且和棋不报', () => {
  // 最强AI（玩家白，AI黑先手）AI黑胜 → 不上报
  const proAI = newGoEndContext({ mode: '最强AI', playerColor: 'white', passCount: 1, score: { black: 20, white: 1 } });
  proAI.endGame();
  assert.deepEqual(proAI.calls.report, []);
  // 最强AI（玩家白）白胜 → 报白方目数
  const proHuman = newGoEndContext({ mode: '最强AI', playerColor: 'white', passCount: 1, score: { black: 4, white: 14 } });
  proHuman.endGame();
  assert.deepEqual(proHuman.calls.report, [['go', 14]]);
  assert.deepEqual(proHuman.calls.record, [2]);

  // 和棋（黑=白）三人机/双人都不得上报或记胜
  for (const [mode, playerColor] of [['双人模式', null], ['普通AI', 'black'], ['普通AI', 'white'], ['最强AI', 'black']]) {
    const draw = newGoEndContext({ mode, playerColor, passCount: 1, score: { black: 7.5, white: 7.5 } });
    draw.endGame();
    assert.equal(draw.gameOver, true);
    assert.deepEqual(draw.calls.report, [], mode + ' 和棋不应上报');
    assert.deepEqual(draw.calls.record, [], mode + ' 和棋不应记胜');
  }

  // 双人白胜 → 报白方(胜者)目数；双人黑胜 → 报黑方目数
  const pvpWhite = newGoEndContext({ mode: '双人模式', playerColor: null, passCount: 1, score: { black: 3, white: 11 } });
  pvpWhite.endGame();
  assert.deepEqual(pvpWhite.calls.report, [['go', 11]]);
  assert.deepEqual(pvpWhite.calls.record, [2]);
  const pvpBlack = newGoEndContext({ mode: '双人模式', playerColor: null, passCount: 1, score: { black: 8, white: 2 } });
  pvpBlack.endGame();
  assert.deepEqual(pvpBlack.calls.report, [['go', 8]]);
  assert.deepEqual(pvpBlack.calls.record, [1]);
});

test('围棋：recordWin 只在真人胜时加本地胜场并 POST /win；AI 胜/和棋不 POST；humanWins 干净迁移', () => {
  const code = loadFunctions(GO_HTML, ['defaultStats', 'loadStats', 'saveStats', 'modeMap', 'goHumanColorNum', 'isGoHumanWin', 'recordWin']);
  function ctx({ mode, playerColor, saved = null, fetchImpl } = {}) {
    const store = new Map();
    if (saved) store.set('go_stats_v2', JSON.stringify(saved));
    const calls = { posts: [] };
    const sandbox = {
      mode, playerColor,
      STATS_KEY: 'go_stats_v2',
      localStorage: { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)) },
      updateStatsDisplay() {},
      fetch(url, opts) { calls.posts.push([url, opts && opts.method]); return Promise.resolve({ ok: true }); },
      console,
    };
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox);
    return { sandbox, store, calls };
  }
  const WIN_URL = 'https://maomao-server.onrender.com/win';
  // 人机普通AI先手：AI 黑胜(1) 不记/不 POST
  let c = ctx({ mode: '普通AI', playerColor: 'white' });
  c.sandbox.recordWin(1);
  assert.equal(c.calls.posts.length, 0);
  assert.deepEqual(plain(c.sandbox.loadStats().ai), { blackWins: 0, whiteWins: 0, humanWins: 0 });
  // 真人白胜(2)：记本地 + humanWins + POST 一次
  c.sandbox.recordWin(2);
  assert.equal(c.calls.posts.length, 1);
  assert.equal(c.calls.posts[0][0], WIN_URL);
  assert.equal(c.calls.posts[0][1], 'POST');
  assert.deepEqual(plain(c.sandbox.loadStats().ai), { blackWins: 0, whiteWins: 1, humanWins: 1 });
  // AI 白胜(2)（玩家黑/AI后手）：不记/不 POST
  c = ctx({ mode: '普通AI', playerColor: 'black' });
  c.sandbox.recordWin(2);
  assert.equal(c.calls.posts.length, 0);
  assert.deepEqual(plain(c.sandbox.loadStats().ai), { blackWins: 0, whiteWins: 0, humanWins: 0 });
  // 和棋：不记/不 POST
  c.sandbox.recordWin(null);
  assert.equal(c.calls.posts.length, 0);
  // 双人白胜(2)：双方真人 → 记本地 + POST，但这是双人模式，不进入 AI 桶
  c = ctx({ mode: '双人模式', playerColor: null });
  c.sandbox.recordWin(2);
  assert.equal(c.calls.posts.length, 1);
  assert.deepEqual(plain(c.sandbox.loadStats().player), { blackWins: 0, whiteWins: 1, humanWins: 1 });
  // 旧存档迁移：双人旧胜场全是真人可迁移；AI 桶旧混合胜场 humanWins 从 0 开始
  const legacy = { player: { blackWins: 2, whiteWins: 1 }, ai: { blackWins: 5, whiteWins: 7 }, pro: { blackWins: 3, whiteWins: 4 } };
  c = ctx({ mode: '普通AI', playerColor: 'black', saved: legacy });
  const migrated = plain(c.sandbox.loadStats());
  assert.equal(migrated.player.humanWins, 3);
  assert.equal(migrated.ai.humanWins, 0, 'AI 桶旧数据无法区分 AI 胜，不可迁移');
  assert.equal(migrated.pro.humanWins, 0);
  assert.equal(migrated.ai.blackWins, 5, '旧字段只作历史展示，不篡改');
});

/* ---- 国际象棋：recordWin 只对真人胜计 clean humanWins 并上报；AI 胜不加本地/不上报 ---- */
const CHESS_STATS_CODE = loadFunctions(CHESS_HTML, [
  'defaultStats', 'loadStats', 'saveStats', 'chessHumanColor', 'isChessHumanWin', 'recordWin',
]);
function newChessStatsContext(opts = {}) {
  const { mode = 'player', aiFirst = false, saved = null } = opts;
  const store = new Map();
  if (saved) store.set('chess_stats', JSON.stringify(saved));
  const calls = { reports: [] };
  const sandbox = {
    online: { active: false }, // 2026-12-29 联机接入测试桩（recordWin 会读 online.active）
    mode, aiFirst,
    STATS_KEY: 'chess_stats',
    localStorage: { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)) },
    reportScore(game, score) { calls.reports.push([game, score]); },
  };
  vm.createContext(sandbox);
  vm.runInContext(CHESS_STATS_CODE, sandbox);
  return { sandbox, store, calls };
}

test('象棋：双人模式黑白胜都计并上报；人机AI胜不记本地胜场不上报；人机玩家胜只加真人胜场', () => {
  // 双人：白胜、黑胜都算真人（保留原双人口径）
  let c = newChessStatsContext({ mode: 'player' });
  c.sandbox.recordWin('white');
  c.sandbox.recordWin('black');
  assert.deepEqual(c.calls.reports, [['chess', 1], ['chess', 2]]);
  let st = JSON.parse(c.store.get('chess_stats'));
  assert.equal(st.player.whiteWins, 1);
  assert.equal(st.player.blackWins, 1);
  assert.equal(st.player.humanWins, 2);

  // 普通AI，aiFirst=false：AI 执黑；黑胜(AI) → 不记任何本地胜场、不上报
  c = newChessStatsContext({ mode: 'normal', aiFirst: false });
  c.sandbox.recordWin('black');
  assert.deepEqual(c.calls.reports, []);
  assert.equal(c.store.has('chess_stats'), false, 'AI 胜不应写本地统计（白/黑胜场与 humanWins 都不加）');
  st = plain(c.sandbox.loadStats());
  assert.equal(st.normal.blackWins, 0);
  assert.equal(st.normal.humanWins, 0);
  // 白胜(真人) → 记本地 + humanWins + 上报 1
  c.sandbox.recordWin('white');
  assert.deepEqual(c.calls.reports, [['chess', 1]]);
  st = JSON.parse(c.store.get('chess_stats'));
  assert.equal(st.normal.whiteWins, 1);
  assert.equal(st.normal.humanWins, 1);

  // 普通AI，aiFirst=true：AI 执白；白胜(AI) 不上报/不记；黑胜(真人) 上报
  c = newChessStatsContext({ mode: 'normal', aiFirst: true });
  c.sandbox.recordWin('white');
  assert.deepEqual(c.calls.reports, []);
  c.sandbox.recordWin('black');
  assert.deepEqual(c.calls.reports, [['chess', 1]]);
  st = JSON.parse(c.store.get('chess_stats'));
  assert.equal(st.normal.whiteWins, 0);
  assert.equal(st.normal.blackWins, 1);
  assert.equal(st.normal.humanWins, 1);
});

test('象棋：Stockfish 先手开/关都必须按真人颜色判断；旧存档仅双人桶可迁移 humanWins', () => {
  // Stockfish 默认 aiFirst=false（AI 黑/真人白）
  let c = newChessStatsContext({ mode: 'stockfish', aiFirst: false });
  c.sandbox.recordWin('black'); // AI 黑胜
  assert.deepEqual(c.calls.reports, []);
  c.sandbox.recordWin('white'); // 真人白胜
  assert.deepEqual(c.calls.reports, [['chess', 1]]);
  // 用户可在 stockfish 模式再点“AI先手”让 AI 执白（aiFirst=true）：此时黑胜是真人
  c = newChessStatsContext({ mode: 'stockfish', aiFirst: true });
  c.sandbox.recordWin('white'); // AI 白胜
  assert.deepEqual(c.calls.reports, []);
  c.sandbox.recordWin('black'); // 真人黑胜
  assert.deepEqual(c.calls.reports, [['chess', 1]]);
  assert.equal(JSON.parse(c.store.get('chess_stats')).stockfish.humanWins, 1);

  // 旧存档：player 白+黑=5 全是真人可迁移；normal/stockfish 混入 AI 不可反推，必须从 0 开始（不能用 white+black 回填）
  const legacy = {
    player: { whiteWins: 2, blackWins: 3 },
    normal: { whiteWins: 4, blackWins: 5 },
    stockfish: { whiteWins: 6, blackWins: 7 },
  };
  c = newChessStatsContext({ mode: 'player', saved: legacy });
  const loaded = plain(c.sandbox.loadStats());
  assert.equal(loaded.player.humanWins, 5);
  assert.equal(loaded.normal.humanWins, 0);
  assert.equal(loaded.stockfish.humanWins, 0);
  // 此后真人胜上报累计只含干净 humanWins（旧 AI 混合桶 4+5 / 6+7 不得进入）
  c.sandbox.recordWin('white');
  assert.deepEqual(c.calls.reports, [['chess', 6]]);
  const existing = { player: { whiteWins: 2, blackWins: 3, humanWins: 1 }, normal: { whiteWins: 1, blackWins: 1, humanWins: 9 }, stockfish: { whiteWins: 0, blackWins: 0, humanWins: 0 } };
  c = newChessStatsContext({ mode: 'normal', aiFirst: false, saved: existing });
  c.sandbox.recordWin('white'); // 真人胜：humanWins 9+1，上报 player 1 + normal 10 = 11
  assert.deepEqual(c.calls.reports, [['chess', 11]]);
});
