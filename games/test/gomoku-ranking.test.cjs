// 运行：node --test-isolation=none --test games/test/gomoku-ranking.test.cjs
/* ============================================================================
   文件：games/test/gomoku-ranking.test.cjs —— 五子棋“排行榜只统计真人获胜”回归测试
   【用途】不启动浏览器：从 games/gomoku.html 抽取统计/上报函数放进 Node vm 沙箱，验证：
     · AI 永远白（aiFirst 只让白棋先走，不换色）；AI 白胜不记本地胜场、不调用 addScore/reportScore、不进入 humanWins；
     · 双人同屏保留现有口径：黑胜本地与上报、白胜只记本地白胜不上报；黑胜才进 humanWins；
     · 旧的 whiteWins（含 AI 胜）只作历史展示，报告值只用干净 humanWins；旧 blackWins 可安全迁移；
     · addScore() 只汇总 humanWins，不读旧 blackWins/whiteWins。
   【修改注意】抽取函数名与统计结构；改上报口径前先读本测试与页面注释。
   ========================================================================== */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..', '..');
const GOMOKU_HTML = fs.readFileSync(path.join(ROOT, 'games', 'gomoku.html'), 'utf8');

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


const CODE = ['defaultStats','loadStats','saveStats','isGomokuHumanWin','isGomokuReportableWin','recordWin','addScore'].map(n=>extractFunction(GOMOKU_HTML,n)).join('\n\n');
function plain(v){ return v === null || v === undefined ? v : JSON.parse(JSON.stringify(v)); }
function newCtx({mode='player', saved=null}={}) {
  const store = new Map();
  if (saved) store.set('gomoku_stats_v2', JSON.stringify(saved));
  const calls = { reports: [] };
  const sandbox = {
    online: { active: false }, // 2026-12-29 联机接入测试桩（本地统计/上报函数会读 online.active）
    mode,
    STATS_KEY: 'gomoku_stats_v2',
    localStorage: { getItem:(k)=>store.has(k)?store.get(k):null, setItem:(k,v)=>store.set(k,String(v)) },
    reportScore(game, score) { calls.reports.push([game, score]); },
    updateStatsDisplay() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(CODE, sandbox);
  return { sandbox, store, calls };
}

test('五子棋：AI 永远白 / 玩家永远黑（aiFirst 不换色）；AI 白胜不上报、不计本地胜场', () => {
  // 纯函数矩阵：双人两色都是真人；人机/职业 AI 只有黑(1)是真人，白(2)是 AI
  const c = newCtx({ mode:'ai' });
  assert.equal(c.sandbox.isGomokuHumanWin(1), true);
  assert.equal(c.sandbox.isGomokuHumanWin(2), false, 'AI 模式白棋永远是 AI');
  assert.equal(c.sandbox.isGomokuReportableWin(2), false);
  c.sandbox.mode = 'pro';
  assert.equal(c.sandbox.isGomokuHumanWin(2), false);
  c.sandbox.mode = 'player';
  assert.equal(c.sandbox.isGomokuHumanWin(2), true, '双人白棋是真人');
  assert.equal(c.sandbox.isGomokuReportableWin(2), false, '现有双人上报口径只报黑胜');
  assert.equal(c.sandbox.isGomokuHumanWin(0), false);
  assert.equal(c.sandbox.isGomokuHumanWin(null), false);

  // 普通 AI 白胜 → recordWin(2) 什么都不做；addScore 也不应被调用（由 play 门禁保证；这里直接验证 addScore 只读 humanWins=0）
  const ai = newCtx({ mode:'ai' });
  ai.sandbox.recordWin(2);
  ai.sandbox.addScore();
  assert.deepEqual(ai.calls.reports, [['gomoku', 0]], 'AI 白胜后上报累计仍为 0（实际 play 不会调用 addScore）');
  assert.deepEqual(plain(ai.sandbox.loadStats().ai), { blackWins:0, whiteWins:0, humanWins:0 }, 'AI 白胜不计任何本地胜场');

  // 普通 AI 真人黑胜 → 本地 blackWins+humanWins 各 +1，addScore 上报 1
  ai.sandbox.recordWin(1);
  ai.sandbox.addScore();
  assert.deepEqual(ai.calls.reports[ai.calls.reports.length - 1], ['gomoku', 1]);
  assert.deepEqual(plain(ai.sandbox.loadStats().ai), { blackWins:1, whiteWins:0, humanWins:1 });

  // 职业 AI 同样：白胜不记，黑胜（真人）记并上报
  const pro = newCtx({ mode:'pro' });
  pro.sandbox.recordWin(2);
  pro.sandbox.addScore();
  assert.deepEqual(pro.calls.reports, [['gomoku', 0]]);
  pro.sandbox.recordWin(1);
  pro.sandbox.addScore();
  assert.deepEqual(pro.calls.reports[1], ['gomoku', 1]);
});

test('五子棋：双人保留现有口径——黑胜上报并计 humanWins；白胜本地记 whiteWins 但不进榜', () => {
  const c = newCtx({ mode:'player' });
  c.sandbox.recordWin(2); // 双人白胜（真人）
  c.sandbox.addScore();   // 若被调用（play 中白胜不会调用），也只看到 humanWins 0
  assert.deepEqual(c.calls.reports, [['gomoku', 0]]);
  let st = plain(c.sandbox.loadStats().player);
  assert.deepEqual(st, { blackWins:0, whiteWins:1, humanWins:0 }, '白胜只记本地白胜，不扩大双人上报口径');
  c.sandbox.recordWin(1);
  c.sandbox.addScore();
  assert.deepEqual(c.calls.reports[1], ['gomoku', 1]);
  st = plain(c.sandbox.loadStats().player);
  assert.deepEqual(st, { blackWins:1, whiteWins:1, humanWins:1 });
});

test('五子棋：旧存档 blackWins 安全迁移为 humanWins；旧 AI whiteWins 只作历史、不进入上报值', () => {
  const legacy = {
    player: { blackWins: 1, whiteWins: 2 }, // 双人白胜是真人但旧口径未上报
    ai: { blackWins: 3, whiteWins: 4 },     // 4 个 whiteWins 是 AI 胜历史
    pro: { blackWins: 5, whiteWins: 6 },
  };
  const c = newCtx({ mode:'ai', saved: legacy });
  const loaded = plain(c.sandbox.loadStats());
  assert.equal(loaded.player.humanWins, 1, '双人仅旧 blackWins 进榜，保持旧口径');
  assert.equal(loaded.ai.humanWins, 3);
  assert.equal(loaded.pro.humanWins, 5);
  assert.equal(loaded.ai.whiteWins, 4, '旧 whiteWins 保留作历史展示，不改写');
  c.sandbox.addScore();
  assert.deepEqual(c.calls.reports, [['gomoku', 9]], '只能累计 1+3+5，不能把旧 AI whiteWins(4+6) 带进榜');
  // 新 AI 白胜不累加、人类黑胜只 +1
  c.sandbox.recordWin(2);
  c.sandbox.recordWin(1);
  c.sandbox.addScore();
  assert.deepEqual(c.calls.reports[1], ['gomoku', 10]);
  const st = plain(c.sandbox.loadStats());
  assert.equal(st.ai.blackWins, 4);
  assert.equal(st.ai.whiteWins, 4, 'AI 白胜不再累加旧 whiteWins');
  assert.equal(st.ai.humanWins, 4);
});

test('五子棋：上报口径的 play 源代码门禁——place/win/lose 与 addScore 只在正确分支调用', () => {
  const play = extractFunction(GOMOKU_HTML, 'play');
  assert.match(play, /recordWin\(turn\)/, '每次判胜先走 recordWin（内部按真人口径过滤）');
  assert.match(play, /isGomokuReportableWin\(turn\) && byAI !== true/, 'addScore 只对可上榜真人黑胜（非 AI 回调）调用');
  assert.match(play, /playGomokuSfx\(\(mode !== "player" && turn === 2\) \? "gomoku\/lose" : "gomoku\/win"\)/, '判胜音替换落子音');
  assert.match(play, /if\(byAI !== true\) playGomokuSfx\("gomoku\/invalid"\)/, 'AI 内部调用不播 invalid');
  assert.match(play, /return; \/\/ AI 回合\/思考中：越权点击静默/, 'AI 回合点击静默');
  // AI 永远白：源码中玩家只能执黑，aiFirst 不换色（与用户最初假设相反，以代码为准；这里锁住事实防止误改）
  const reset = extractFunction(GOMOKU_HTML, 'resetGomokuBoard');
  assert.match(reset, /turn = 2;/, 'AI 先手只是把回合交给白方(2)');
  assert.match(GOMOKU_HTML, /AI 永远执白|AI 固定执白|AI 永远白/);
});
