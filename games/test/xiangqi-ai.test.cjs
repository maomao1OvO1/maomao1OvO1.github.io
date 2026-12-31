// 运行：node --test-isolation=none --test games/test/xiangqi-ai.test.cjs
/* ============================================================================
   文件：games/test/xiangqi-ai.test.cjs —— 中国象棋本地 AI（games/xiangqi-ai.js）纯 Node 回归
   【钉住】
     1) 模块 UMD（Node require + 浏览器 window.XiangqiAI）、不访问 DOM/存储/网络/Math.random；
        合法着法与终局判定全部走 xiangqi-rules.js（不绕过规则）。
     2) 两档（normal 2 层 /≤450ms、hard 3 层 /≤1000ms）都能返回合法着法；同局面同选项可重复；
        时限到达时返回已算出的最佳着法，不抛错、不返回非法着法。
     3) 基本战术：吃白给的子、一步将死（checkmate）、一步困毙（stalemate）、被将军时解将；
        自对弈多步全部合法、不出现非法着法/异常。
     4) 纯评估不修改入参状态。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const R = require('../xiangqi-rules.js');
const AI = require('../xiangqi-ai.js');
const idx = (r, c) => r * 9 + c;
function boardOf(pieces) {
  const b = new Array(90).fill('');
  for (const [k, v] of Object.entries(pieces)) { const [r, c] = k.split(',').map(Number); b[idx(r, c)] = v; }
  return b;
}
function stateOf(pieces, turn) { return R.createState({ board: boardOf(pieces), turn: turn || 'r' }); }
function apply(state, mv) { return R.applyMove(state, mv.from, mv.to); }
function legalAll(state) { return R.allLegalMoves(state); }

test('模块为 UMD、纯前端无外部依赖；合法着法/终局全部来自 XiangqiRules', () => {
  const src = fs.readFileSync(path.join(ROOT, 'games/xiangqi-ai.js'), 'utf8');
  assert.match(src, /module\.exports\s*=\s*factory\(require\("\.\/xiangqi-rules\.js"\)\)/, '应有 CommonJS 导出并 require 规则模块');
  assert.match(src, /root\.XiangqiAI\s*=\s*factory\(root\.XiangqiRules\)/, '应挂到 window.XiangqiAI');
  for (const bad of ['document.', 'localStorage.', 'sessionStorage.', 'fetch(', 'XMLHttpRequest', 'import(', 'Math.random(']) {
    assert.ok(!src.includes(bad), 'xiangqi-ai.js 不应出现 ' + bad);
  }
  assert.ok(src.includes('R.allLegalMoves('), '合法着法必须取自 XiangqiRules.allLegalMoves');
  assert.ok(src.includes('R.applyMove('), '走子必须走 XiangqiRules.applyMove');
  assert.ok(src.includes('R.isInCheck('), '将军判断必须走 XiangqiRules.isInCheck');
  const d = AI.describe();
  assert.equal(d.levels.normal.maxDepth, 2);
  assert.equal(d.levels.hard.maxDepth, 3);
  assert.ok(d.levels.normal.timeLimitMs <= 500, '普通档预算应 ≤0.5 秒级');
  assert.ok(d.levels.hard.timeLimitMs <= 1100, '困难档预算约 1 秒级');
  assert.equal(typeof AI.chooseMove, 'function');
  assert.equal(typeof AI.evaluate, 'function');
});

test('初始局面：两档返回合法着法、可重复、时限内返回；不修改输入状态', () => {
  const initial = R.createInitialState();
  const before = JSON.stringify(initial);
  for (const level of ['normal', 'hard']) {
    const t0 = Date.now();
    const mv = AI.chooseMove(initial, { level });
    const wall = Date.now() - t0;
    assert.ok(mv && Number.isInteger(mv.from) && Number.isInteger(mv.to), level + ' 应返回整数 from/to');
    assert.ok(R.isLegalMove(initial, mv.from, mv.to), level + ' 着法必须合法：' + JSON.stringify(mv));
    assert.ok(mv.depth >= 1, level + ' 至少完成 1 层');
    // 困难档内部预算约 1.1 秒；低配 Windows 全量满载时同步搜索会被系统抢占，墙钟实测到约 2.2 秒。
    // 这里放宽的是墙钟防卡死上限（算法时限未改），避免把慢机误判为卡死。
    assert.ok(wall < 4000, level + ' 不应超时卡死（实际 ' + wall + 'ms）');
    assert.ok(mv.elapsedMs <= 5000, 'elapsedMs 合理');
  }
  // 同局面 + 固定深度与充足预算 → 结果可重复
  const a = AI.chooseMove(initial, { depth: 2, timeLimitMs: 5000 });
  const b = AI.chooseMove(initial, { depth: 2, timeLimitMs: 5000 });
  assert.equal(a.from, b.from); assert.equal(a.to, b.to);
  assert.equal(JSON.stringify(initial), before, 'chooseMove 不得修改入参状态');
  const d1 = AI.chooseMove(initial, { level: 'normal' });
  const d2 = AI.chooseMove(initial, { level: 'normal' });
  assert.equal(d1.from, d2.from); assert.equal(d1.to, d2.to);
});

test('战术：吃白给的子（黑炮无保护，红车直接吃）', () => {
  const s = stateOf({ '0,5': 'bK', '9,3': 'rK', '4,4': 'rR', '4,7': 'bC' });
  assert.equal(s.status, 'playing');
  assert.equal(R.isInCheck(s, 'r'), false);
  for (const level of ['normal', 'hard']) {
    const mv = AI.chooseMove(s, { level });
    assert.ok(R.isLegalMove(s, mv.from, mv.to), level + ' 合法');
    assert.equal(mv.from, idx(4, 4), level + ' 应从红车出发');
    assert.equal(mv.to, idx(4, 7), level + ' 应吃掉无保护黑炮');
    const after = apply(s, mv);
    assert.equal(after.board[idx(4, 7)], 'rR');
    assert.equal(after.status, 'playing');
  }
});

test('战术：一步将死（双车错，AI 执红找到 checkmate）', () => {
  const s = stateOf({ '0,4': 'bK', '5,0': 'bP', '1,3': 'rR', '2,1': 'rR', '9,3': 'rK' });
  assert.equal(s.status, 'playing');
  for (const level of ['normal', 'hard']) {
    const mv = AI.chooseMove(s, { level });
    assert.ok(R.isLegalMove(s, mv.from, mv.to), level + ' 合法');
    const after = apply(s, mv);
    assert.equal(after.status, 'finished', level + ' 应找到一步制胜');
    assert.equal(after.result.winner, 'r', level + ' 红方胜');
    assert.equal(after.result.reason, 'checkmate', level + ' 应为将死');
    assert.equal(R.isCheckmate(after, 'b'), true);
  }
});

test('战术：一步困毙（stalemate）也能识别为胜', () => {
  const s = stateOf({ '0,4': 'bK', '1,3': 'rR', '2,1': 'rR', '9,3': 'rK' });
  const mv = AI.chooseMove(s, { level: 'normal' });
  const after = apply(s, mv);
  assert.equal(after.status, 'finished');
  assert.equal(after.result.winner, 'r');
  assert.ok(after.result.reason === 'checkmate' || after.result.reason === 'stalemate', '应识别为将死或困毙：' + after.result.reason);
});

test('战术：被将军时必须合法应将，不能走出送将着法', () => {
  const s = stateOf({ '0,4': 'bK', '0,0': 'rR', '9,3': 'rK' }, 'b');
  assert.equal(R.isInCheck(s, 'b'), true);
  for (const level of ['normal', 'hard']) {
    const mv = AI.chooseMove(s, { level });
    assert.ok(mv && R.isLegalMove(s, mv.from, mv.to), level + ' 合法');
    const after = apply(s, mv);
    assert.equal(R.isInCheck(after, 'b'), false, level + ' 应将后不应仍被将军');
    assert.equal(after.status, 'playing', level + ' 简单应将后对局应继续');
  }
});

test('自对弈：normal 对 normal 40 步 / hard 对 normal 20 步全部合法且不崩', () => {
  const scenarios = [
    { red: 'normal', black: 'normal', plies: 40 },
    { red: 'hard', black: 'normal', plies: 20 }
  ];
  for (const sc of scenarios) {
    let s = R.createInitialState();
    let moves = 0;
    for (let i = 0; i < sc.plies && s.status === 'playing'; i++) {
      const level = s.turn === 'r' ? sc.red : sc.black;
      const mv = AI.chooseMove(s, { level: level, timeLimitMs: 1500 });
      assert.ok(mv, '对局中应有合法着法');
      assert.ok(R.isLegalMove(s, mv.from, mv.to), '自对弈着法必须合法：' + JSON.stringify(mv));
      s = apply(s, mv);
      moves++;
    }
    assert.ok(moves >= 5, '应至少走若干步');
    assert.ok(s.status === 'playing' || (s.result && (s.result.winner === 'r' || s.result.winner === 'b' || s.result.winner === null)), '终局结果结构合法');
  }
});

test('时限：给极小 timeLimitMs 也会返回合法着法（返回已算出的最佳），不抛异常', () => {
  const s = R.createInitialState();
  for (const ms of [1, 5, 20]) {
    const mv = AI.chooseMove(s, { level: 'hard', timeLimitMs: ms });
    assert.ok(mv && R.isLegalMove(s, mv.from, mv.to), 'timeLimitMs=' + ms + ' 仍应返回合法着法');
    assert.ok(mv.depth >= 0);
  }
  // 已终局/无合法着法时返回 null
  const finished = stateOf({ '0,4': 'bK', '5,0': 'bP', '1,3': 'rR', '2,1': 'rR', '9,3': 'rK' });
  const win = AI.chooseMove(finished, { level: 'normal' });
  assert.ok(win);
  const after = apply(finished, win);
  assert.equal(after.status, 'finished');
  assert.equal(AI.chooseMove(after, { level: 'normal' }), null, '终局后应返回 null');
});

test('评估函数：只读、红方多子占优、被将军扣分', () => {
  const s = stateOf({ '0,5': 'bK', '9,3': 'rK', '4,4': 'rR' });
  const before = JSON.stringify(s);
  const e1 = AI.evaluate(s, 'r');
  const e2 = AI.evaluate(s, 'b');
  assert.ok(e1 > 0, '红方多一车应占优');
  assert.ok(e2 < 0, '黑方视角应落后');
  const checkPos = stateOf({ '0,4': 'bK', '0,0': 'rR', '9,3': 'rK' }, 'b');
  const ck = AI.evaluate(checkPos, 'b');
  const noCheck = stateOf({ '0,4': 'bK', '4,0': 'rR', '9,3': 'rK' }, 'b');
  assert.ok(ck < AI.evaluate(noCheck, 'b'), '被将军应扣分');
  assert.equal(JSON.stringify(s), before, 'evaluate 不得修改状态');
});
