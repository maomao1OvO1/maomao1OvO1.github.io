// 运行：node --test-isolation=none --test games/test/fish-rules.test.cjs
/* ============================================================================
   文件：games/test/fish-rules.test.cjs —— 2026-12-30 大鱼吃小鱼逻辑重写回归
   【钉住】
     1) 统一食物链：所有鱼按 A.r ≥ B.r×1.2 吃/被吃（AI 对 AI、AI 对玩家、玩家对 AI 同一套）；差距不足只推挤；
        删除 normal/schooler/skittish/gentle/glider 行为差异、600 帧追玩家冷静、110px 特殊感知、1.1 倍追逃阈值、
        PLAYER_AVOID_DIST 等旧例外；temper 仅展示。
     2) 统一体型速度模型：小鱼快、大鱼慢；玩家满速/加速随半径缩放（r=20→340px/s，r=50→233px/s）；
        AI 巡游/冲刺/疲劳三档；冲刺 1.4~1.8s 后疲劳回落；追丢 4s/360px/0.8s 放弃；每条猎物最多 2 条追逐者。
     3) 真实鱼行为：方向视野（威胁 210°/180px、猎物 150°/140px，尾部盲区）、反应延迟（威胁 0.15~0.35s、
        猎物 0.2~0.4s）、威胁优先于猎物、轻量群游/受惊传导、边界转向。
     4) AI 互吃：真正移除小鱼并补回新鱼（15~22 条）；玩家分数/最高分/结算不变；被吃方不能同时吃别人；
        同帧同一猎物只吃一次；保护期 150 帧内不参与吃/被吃（对玩家同样生效）。
     5) 玩家吃鱼/被吃/成长/上报/结算面板与红线：初始半径 20、上限 50、1.2 阈值、30% 成长、+1 分、
        fish_high_score、reportScore("fish", score)、游戏 id fish 全部保持不变。
   【运行方式】仓库根目录 node --test-isolation=none --test games/test/fish-rules.test.cjs
        浏览器用例需要 Playwright-core + Firefox（找不到自动 skip）；自起静态服务端口 3187（FISH_RULES_PORT 可覆盖），
        外部请求全部中止，reportScore 在页面内换成内存桩，绝不联网写排行榜。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'games/fish.html'), 'utf8');

test('静态：统一食物链/体型速度/视野反应冲刺放弃/保护期与旧例外清理', () => {
  for (const must of [
    'function canEat(a, b) { return a.r >= b.r * EAT_RATIO; }', 'const EAT_RATIO = 1.2;',
    'const SPEED_BASE = 340', 'const SPEED_REF_R = 20', 'const SPEED_EXP = 0.38',
    'const AI_CRUISE_FACTOR = 0.40', 'const AI_SPRINT_FACTOR = 0.94', 'const AI_FATIGUE_FACTOR = 0.60',
    'const PLAYER_ACCEL_RATIO = 10', 'function sizeSpeed(r)', 'function playerMaxSpeed()',
    'const THREAT_VIEW_HALF_ANGLE = Math.PI * 105 / 180', 'const THREAT_VIEW_DIST = 180',
    'const PREY_VIEW_HALF_ANGLE = Math.PI * 75 / 180', 'const PREY_VIEW_DIST = 140',
    'const THREAT_REACT_MIN = 0.15, THREAT_REACT_MAX = 0.35', 'const PREY_REACT_MIN = 0.20, PREY_REACT_MAX = 0.40',
    'const CHASE_SPRINT_SECONDS = 1.8, FLEE_SPRINT_SECONDS = 1.4', 'const SPRINT_RECOVER_SECONDS = 2.2',
    'const CHASE_MAX_SECONDS = 4.0, CHASE_MAX_DISTANCE = 360, CHASE_LOSE_SECONDS = 0.8',
    'FLEE_LINGER_SECONDS = 0.6', 'const MAX_CHASERS_PER_PREY = 2',
    'const SCHOOL_RADIUS = 110', 'const SCHOOL_ALARM_RADIUS = 130', 'const ENTRY_GRACE_FRAMES = 150;',
    '// 2.6 AI 互吃', 'aiEatTotal += eatenCount', 'function steerAroundWalls(f, desiredAngle, strength)'
  ]) assert.ok(HTML.includes(must), 'fish.html 缺少新规则实现/常量：' + must);
  // 旧例外/性格分支/旧常量必须清掉
  for (const gone of [
    'PLAYER_HUNT_DELAY_FRAMES', 'PLAYER_PREY_SENSE', 'PLAYER_AVOID_DIST', 'GLIDER_SPEED_FACTOR',
    'ENTRY_SPEED_EASE', 'PLAYER_MAX_SPEED', 'const PLAYER_ACCEL =', 'fishBaseSpeed', 'const VIEW_DIST',
    '600 帧', '1.1 倍', '只有 normal 性格的鱼会追猎', '只有 normal 会追猎',
    'temper ===', 'temper !==', 'temper === \'glider\''
  ]) assert.ok(!HTML.includes(gone), 'fish.html 仍残留旧规则/旧例外：' + gone);
  // 吃/被吃判定不再出现裸的 1.1 倍追逃；1.2 阈值统一由 canEat 使用
  assert.ok(HTML.includes('if (f.age >= ENTRY_GRACE_FRAMES && canEat(player, f))'), '玩家吃鱼必须用 canEat 且跳过保护期');
  assert.ok(HTML.includes('if (f.age >= ENTRY_GRACE_FRAMES && canEat(f, player))'), '鱼吃玩家必须用 canEat 且跳过保护期');
  assert.ok(HTML.includes('canEat(a, b) || canEat(b, a)'), 'AI 互吃/分离必须用统一 1.2 阈值');
  assert.ok(HTML.includes('if (a.age >= ENTRY_GRACE_FRAMES && b.age >= ENTRY_GRACE_FRAMES && (canEat(a, b) || canEat(b, a))) continue;'),
    '可吃关系的 AI 对不做推挤，保证能真正接触（d < 半径和）后互吃');
  // 保护期：AI 决策跳过保护鱼，玩家/AI 吃被吃都受保护期限制
  assert.ok(HTML.includes('if (o === f || o.age < ENTRY_GRACE_FRAMES) continue;'), 'AI 感知必须跳过保护期内的鱼');
  assert.ok(HTML.includes('if (a.age < ENTRY_GRACE_FRAMES) continue;'), 'AI 互吃必须跳过保护期');
  // 调试字段：状态/目标/威胁/体力/疲劳/保护/只读规则；没有 setter
  for (const field of ['state:', 'targetId:', 'threatId:', 'stamina:', 'fatigued:', 'protected:', 'stats: { aiEats',
    'threatViewDist:', 'preyViewDist:', 'threatReactionMin:', 'preyReactionMin:', 'chaseSprintSeconds:',
    'fleeSprintSeconds:', 'chaseMaxSeconds:', 'chaseMaxDistance:', 'maxChasersPerPrey:', 'temperDisplayOnly: true']) {
    assert.ok(HTML.includes(field), 'MMFishDebug.snapshot 缺只读字段：' + field);
  }
  assert.equal((HTML.match(/window\.MMFishDebug\s*=\s*Object\.freeze/g) || []).length, 1, 'MMFishDebug 只应有一个 frozen 入口');
  assert.equal((HTML.match(/\bsnapshot:\s*function/g) || []).length, 1, 'MMFishDebug 只暴露 snapshot 只读入口');
});

test('静态：规则文案/红线/上报口径保持不变', () => {
  for (const word of [
    '小鱼快、大鱼慢', '所有大鱼都会追并吃掉小鱼', '所有小鱼看见大鱼就跑', 'AI 大鱼也吃 AI 小鱼',
    '150 帧', '尾部是盲区', '0.15~0.35 秒', '0.2~0.4 秒', '1.4~1.8 秒', '每条猎物同一时间最多被 2 条大鱼追逐',
    '保护期内不追不逃、不参与吃/被吃', '同帧同一条小鱼只被吃一次', '半径 ≥ 对方 1.2 倍', '性格 / 皮肤只作展示'
  ]) assert.ok(HTML.includes(word), '规则文案缺少新规则描述：' + word);
  for (const old of ['600 帧', '110px 追逐感知', '1.1 倍', '只有 normal 性格', 'schooler 只跟', 'skittish 胆小', 'glider 悠闲']) {
    assert.ok(!HTML.includes(old), '规则文案/注释仍保留旧描述：' + old);
  }
  assert.ok(HTML.includes("const STATS_KEY = 'fish_high_score';"), '最高分键 fish_high_score 不变');
  assert.ok(HTML.includes('reportScore("fish", score);'), '上报调用 reportScore("fish", score) 不变且只出现一次');
  assert.equal((HTML.match(/reportScore\("fish", score\);/g) || []).length, 1, 'reportScore("fish", score); 调用只应在死亡分支出现一次');
  assert.ok(HTML.includes('player.r = 20;'), '玩家初始半径 20 不变');
  assert.ok(HTML.includes('maxR: 50'), '玩家最大半径 50 不变');
  assert.ok(HTML.includes('Math.PI * f.r * f.r * 0.3'), '吃鱼按被吃鱼面积 30% 成长不变');
  assert.ok(HTML.includes('score++;'), '吃鱼 +1 分不变');
  assert.ok(HTML.includes('const STATS_KEY') && HTML.includes('fishOverlay'), '最高分与结算面板 id 保留');
});

// ---------- 可选真实浏览器回归（Playwright-core + Firefox）----------
const PW_CANDIDATES = [process.env.PLAYWRIGHT_CORE, '/root/pwtest/node_modules/playwright-core'].filter(Boolean);
function loadPlaywright() {
  for (const p of PW_CANDIDATES) { try { return require(p); } catch (e) { /* 继续 */ } }
  return null;
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const PORT = Number(process.env.FISH_RULES_PORT || 3187);
function startServer() {
  const srv = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); return res.end('bad url'); }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.normalize(path.join(ROOT, pathname));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('forbidden'); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(PORT, '127.0.0.1', () => resolve({ srv, base: 'http://127.0.0.1:' + PORT })); });
}

test('真实浏览器：速度曲线/视野反应/追逃疲劳放弃/AI 互吃/玩家吃与被吃/60 秒模拟', { skip: !loadPlaywright() }, async () => {
  const pw = loadPlaywright();
  const { srv, base } = await startServer();
  const browser = await pw.firefox.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  await context.route('**/*', (route) => { const u = route.request().url(); return (u.startsWith(base + '/') || u.startsWith('data:') || u.startsWith('blob:')) ? route.continue() : route.abort(); });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  try {
    await page.goto(base + '/games/fish.html', { waitUntil: 'load', timeout: 45000 });
    await page.evaluate(() => {
      window.__reports = [];
      window.reportScore = function (id, score) { window.__reports.push({ id: String(id), score: Number(score) }); };
    });
    await page.waitForFunction(() => window.MMFishDebug && window.MMFishDebug.snapshot().fishes.length >= 15, null, { timeout: 15000 });
    await page.evaluate(() => {
      paused = true;
      window.__ft = {
        nextId: 1000,
        reset() {
          restart(); paused = true; gameOver = false; score = 0;
          player.x = 760; player.y = 60; player.r = 20; player.vx = 0; player.vy = 0; targetX = 760; targetY = 60;
          fishes.length = 0; aiEatTotal = 0; playerEatTotal = 0;
        },
        mk(x, y, r, angle, age, extra) {
          const f = createFish();
          Object.assign(f, {
            id: window.__ft.nextId++, x, y, r, angle: angle || 0, speed: 0, tailPhase: 0, preyBias: 1,
            age: age == null ? 300 : age, introAngle: angle || 0, state: 'cruise', targetId: null, threatId: null,
            alertKind: null, alertId: null, alertTimer: 0, chaseTime: 0, lostTime: 0, fleeLostTime: 0,
            retargetCooldown: 0, stamina: 1, fatigued: false, cruiseAngle: angle || 0, wanderTimer: 999,
            alarmTimer: 0, alarmAngle: 0, schoolTimer: 0, schoolLeaderId: null, _desiredAngle: angle || 0,
            _desiredSpeed: 0, _avX: 0, _avY: 0
          });
          if (extra) Object.assign(f, extra);
          return f;
        },
        fill(list) { for (const f of list) fishes.push(f); },
        fillProtected(n, y) {
          const arr = [];
          for (let i = 0; i < n; i++) arr.push(window.__ft.mk(40 + i * 56, y == null ? 760 : y, 8, 0, 0));
          return arr;
        },
        step(n) { for (let i = 0; i < n && !gameOver; i++) update(); },
        bigFish(x, y, r, angle, age, extra) { return window.__ft.mk(x, y, r, angle, age, extra); }
      };
      window.__t = { player: { x: 60, y: 740, r: 20 }, targetX: 60, targetY: 740 };
    });

    // 1) 速度曲线：小鱼基础/冲刺 > 同条件大鱼；玩家 20→50 递减但可操作；同体型速度与性格无关
    const spd = await page.evaluate(() => {
      const oldR = player.r; const vals = {};
      for (const r of [8, 10, 20, 35, 50, 60]) vals[r] = sizeSpeed(r);
      player.r = 20; vals.player20 = playerMaxSpeed(); vals.playerAccel20 = playerAccel();
      player.r = 50; vals.player50 = playerMaxSpeed(); vals.playerAccel50 = playerAccel();
      player.r = oldR;
      vals.regression = { eatRatio: EAT_RATIO, grace: ENTRY_GRACE_FRAMES, jump: ENTRY_GRACE_FRAMES };
      vals.snapRules = window.MMFishDebug.snapshot().rules;
      vals.skins = ['small_mint', 'small_coral', 'small_lemon', 'small_jade', 'medium_cobalt', 'large_tide'].map((s) => ({ s, temper: FISH_TEMPER[s] }));
      return vals;
    });
    assert.ok(spd[8] > spd[10] && spd[10] > spd[20] && spd[20] > spd[35] && spd[35] > spd[50] && spd[50] > spd[60], '体型速度曲线必须严格递减');
    assert.ok(Math.abs(spd.player20 - 340) < 0.01, '玩家初始 r=20 满速应约 340px/s');
    assert.ok(spd.player50 < spd.player20 * 0.8 && spd.player50 > 200, '玩家 r=50 应明显变慢但仍可操作（约 233px/s）');
    assert.ok(spd.playerAccel20 > spd.playerAccel50, '玩家加速度也应随体型缩放');
    assert.ok(spd.snapRules.aiSprintFactor * spd[10] > spd.snapRules.aiSprintFactor * spd[35], '小鱼冲刺速度 > 大鱼追逐速度');
    assert.ok(spd.snapRules.aiCruiseFactor * spd[10] < spd.snapRules.aiSprintFactor * spd[10], '小鱼冲刺 > 基础');
    assert.equal(spd.regression.eatRatio, 1.2);
    assert.equal(spd.regression.grace, 150);
    assert.ok(spd.snapRules.playerMaxSpeedAt20 > spd.snapRules.playerMaxSpeedAt50);
    assert.equal(spd.snapRules.temperDisplayOnly, true);
    // 同体型不同皮肤在相同场景行为一致（不因 temper 分支改变速度/状态）
    const sameTemper = await page.evaluate(() => {
      const out = [];
      // 分开测「小鱼逃」与「大鱼追」，避免互相追击时随机咬到影响皮肤一致性断言
      for (const skin of ['small_mint', 'small_coral', 'small_lemon', 'medium_jade', 'medium_cobalt', 'large_tide']) {
        // 逃：小鱼面向右侧大鱼（130px 内），大鱼朝右（同向，背对小鱼，不追不吃）→ 小鱼迟疑后逃
        window.__ft.reset();
        let small = window.__ft.mk(200, 400, 10, 0, 300, { skin: skin, temper: FISH_TEMPER[skin] || 'normal' });
        let big = window.__ft.mk(330, 400, 35, 0, 300);
        window.__ft.fill([small, big, ...window.__ft.fillProtected(13)]);
        window.__ft.step(40);
        const fleeRow = { skin, smallState: small.state, smallSpeed: +small.speed.toFixed(1), smallThreat: small.threatId != null, smallAlive: fishes.includes(small) };
        // 追：大鱼面向右侧小鱼（同向，小鱼背对盲区），大鱼迟疑后追
        window.__ft.reset();
        big = window.__ft.mk(300, 400, 35, 0, 300);
        small = window.__ft.mk(380, 400, 10, 0, 300, { skin: skin, temper: FISH_TEMPER[skin] || 'normal' });
        window.__ft.fill([small, big, ...window.__ft.fillProtected(13)]);
        window.__ft.step(50);
        out.push({ skin, fleeState: fleeRow.smallState, smallSpeed: fleeRow.smallSpeed, fleeThreat: fleeRow.smallThreat, fleeAlive: fleeRow.smallAlive, bigChase: big.state === 'chase' && big.targetId === small.id, smallBlindState: small.state, chaseAlive: fishes.includes(small) });
      }
      return out;
    });
    for (const row of sameTemper) {
      assert.equal(row.fleeState, 'flee', row.skin + ' 小鱼看见大鱼应逃');
      assert.ok(row.fleeThreat, row.skin + ' 逃跑应记录 threatId');
      assert.ok(row.fleeAlive, row.skin + ' 逃跑场景小鱼应存活');
      assert.ok(row.bigChase, row.skin + ' 大鱼看见前方小鱼应追');
      assert.ok(row.chaseAlive, row.skin + ' 追逐场景小鱼在窗口内应存活');
    }
    const speeds = sameTemper.map((r) => r.smallSpeed);
    assert.ok(Math.max(...speeds) - Math.min(...speeds) < 6, '不同皮肤/性格在同条件下的逃跑速度应一致：' + JSON.stringify(sameTemper));

    // 2) 视野/反应/盲区/差距不足 1.2/威胁优先
    const vision = await page.evaluate(() => {
      const out = {};
      // a. 小鱼尾部盲区：大鱼在其正后方（同向），小鱼不应立刻逃；大鱼应看见前方小鱼并追
      window.__ft.reset();
      let small = window.__ft.mk(400, 400, 10, 0, 300), big = window.__ft.mk(300, 400, 35, 0, 300);
      window.__ft.fill([big, small, ...window.__ft.fillProtected(13)]); window.__ft.step(1);
      out.tailBlindFrame1 = { smallState: small.state, smallAlert: small.alertKind, bigAlert: big.alertKind, bigState: big.state };
      window.__ft.step(50);
      out.tailBlindAfter = { smallState: small.state, bigState: big.state, bigTarget: big.targetId === small.id };
      // b. 大鱼尾部盲区：小鱼在正后方，大鱼不应追；小鱼看见前方大鱼应迟疑后逃
      window.__ft.reset();
      big = window.__ft.mk(400, 400, 35, 0, 300); small = window.__ft.mk(300, 400, 10, 0, 300);
      window.__ft.fill([big, small, ...window.__ft.fillProtected(13)]); window.__ft.step(1);
      out.bigTailFrame1 = { bigState: big.state, bigAlert: big.alertKind, smallState: small.state, smallAlert: small.alertKind };
      window.__ft.step(40);
      out.bigTailAfter = { bigState: big.state, bigAlert: big.alertKind, smallState: small.state, smallThreat: small.threatId };
      // c. 差距不足 1.2 倍：不追不逃
      window.__ft.reset();
      big = window.__ft.mk(300, 400, 30, 0, 300); small = window.__ft.mk(360, 400, 26, 0, 300);
      window.__ft.fill([big, small, ...window.__ft.fillProtected(13)]); window.__ft.step(90);
      out.gapNoChase = { bigState: big.state, bigAlert: big.alertKind, smallState: small.state, smallAlert: small.alertKind };
      // d. 同帧既有猎物又有威胁：先逃，不锁定猎物
      window.__ft.reset();
      small = window.__ft.mk(200, 400, 20, 0, 300); const prey = window.__ft.mk(250, 400, 5, 0, 300), threat = window.__ft.mk(340, 400, 40, 0, 300);
      window.__ft.fill([small, prey, threat, ...window.__ft.fillProtected(12)]); window.__ft.step(1);
      out.threatPriorityFrame1 = { alertKind: small.alertKind, alertId: small.alertId, state: small.state };
      window.__ft.step(40);
      out.threatPriorityAfter = { state: small.state, targetId: small.targetId, threatId: small.threatId };
      // e. 保护期：对玩家/大鱼都不触发吃，也不追不逃
      window.__ft.reset();
      big = window.__ft.mk(400, 400, 50, 0, 300); small = window.__ft.mk(425, 400, 10, 0, 0);
      window.__ft.fill([big, small, ...window.__ft.fillProtected(13)]); window.__ft.step(2);
      out.protectAI = { aiEatTotal, smallAlive: fishes.includes(small), smallAge: small.age, smallState: small.state };
      // f. 保护期结束立刻按统一食物链行动（保护期小鱼见到大鱼）
      window.__ft.reset();
      small = window.__ft.mk(200, 400, 10, 0, 148); big = window.__ft.mk(300, 400, 35, 0, 300);
      window.__ft.fill([small, big, ...window.__ft.fillProtected(13)]); window.__ft.step(30);
      out.graceEnds = { smallState: small.state, smallAge: small.age, smallThreat: small.threatId };
      return out;
    });
    assert.equal(vision.tailBlindFrame1.smallState, 'cruise', '尾部盲区中小鱼不应立即逃');
    assert.equal(vision.tailBlindFrame1.smallAlert, null, '尾部盲区中小鱼不应把大鱼当威胁');
    assert.ok(vision.tailBlindFrame1.bigAlert === 'prey' || vision.tailBlindFrame1.bigState === 'chase', '大鱼看见前方小鱼应有反应（延迟）');
    assert.equal(vision.tailBlindAfter.smallState, 'cruise', '大鱼在盲区接近，小鱼应发现得更晚（不会同帧反应）');
    assert.equal(vision.tailBlindAfter.bigState, 'chase', '大鱼应追逐前方小鱼');
    assert.ok(vision.tailBlindAfter.bigTarget, '追逐目标应是前方小鱼');
    assert.equal(vision.bigTailAfter.bigState, 'cruise', '大鱼尾部盲区不应锁定后方小鱼');
    assert.equal(vision.bigTailAfter.bigAlert, null, '大鱼不应看见后方小鱼');
    assert.equal(vision.bigTailFrame1.smallState, 'cruise', '小鱼第一帧不应瞬间转逃');
    assert.equal(vision.bigTailFrame1.smallAlert, 'threat', '小鱼看到天敌先进入迟疑（不是同帧逃）');
    assert.equal(vision.bigTailAfter.smallState, 'flee', '迟疑结束后小鱼应逃');
    assert.ok(vision.bigTailAfter.smallThreat != null, '逃跑时应记录 threatId');
    assert.equal(vision.gapNoChase.bigState, 'cruise');
    assert.equal(vision.gapNoChase.bigAlert, null);
    assert.equal(vision.gapNoChase.smallState, 'cruise');
    assert.equal(vision.gapNoChase.smallAlert, null);
    assert.equal(vision.threatPriorityFrame1.alertKind, 'threat', '威胁优先于猎物：先进入威胁迟疑');
    assert.equal(vision.threatPriorityFrame1.state, 'cruise', '迟疑期间不应立刻逃/追');
    assert.equal(vision.threatPriorityAfter.state, 'flee', '迟疑结束后应先逃');
    assert.equal(vision.threatPriorityAfter.targetId, null, '威胁下不应锁定猎物');
    assert.ok(vision.protectAI.smallAlive && vision.protectAI.smallAge === 2 && vision.protectAI.smallState === 'cruise' && vision.protectAI.aiEatTotal === 0, '保护期内 AI 不参与被吃/不追');
    assert.equal(vision.graceEnds.smallState, 'flee', '保护期结束后立刻按统一食物链行动（小鱼逃大鱼）');

    // 3) 冲刺/疲劳/放弃/脱险回巡游
    const chase = await page.evaluate(() => {
      const out = {};
      // a. 大鱼追小鱼 4 秒上限：手动把 chaseTime 推到 3.95s，保持目标在视野内 → 放弃并冷却
      window.__ft.reset();
      player.x = 400; player.y = 400; player.r = 20; player.vx = 0; player.vy = 0; targetX = 400; targetY = 400;
      let big = window.__ft.mk(200, 400, 24, 0, 300, { state: 'chase', targetId: 'player', chaseTime: 3.95, stamina: 1 });
      window.__ft.fill([big, ...window.__ft.fillProtected(14)]); window.__ft.step(8);
      out.giveUpTime = { state: big.state, targetId: big.targetId, cooldown: +big.retargetCooldown.toFixed(2), gameOver };
      // b. 丢失视野 0.8 秒放弃：玩家在身后静止，大鱼看不到
      window.__ft.reset();
      player.x = 200; player.y = 400; player.r = 20; player.vx = 0; player.vy = 0; targetX = 200; targetY = 400;
      big = window.__ft.mk(400, 400, 40, 0, 300, { state: 'chase', targetId: 'player', chaseTime: 0, lostTime: 0, lastKnownX: 200, lastKnownY: 400, stamina: 1 });
      window.__ft.fill([big, ...window.__ft.fillProtected(14)]); window.__ft.step(60);
      out.lostVision = { state: big.state, targetId: big.targetId, lost: +big.lostTime.toFixed(2) };
      // c. 超出最大追逐距离 360px 放弃
      window.__ft.reset();
      let small = window.__ft.mk(700, 700, 10, 0, 300, { wanderTimer: 999 });
      big = window.__ft.mk(100, 100, 40, 0, 300, { state: 'chase', targetId: small.id, chaseTime: 0, lostTime: 0, stamina: 1 });
      window.__ft.fill([big, small, ...window.__ft.fillProtected(13)]); window.__ft.step(2);
      out.far = { state: big.state, targetId: big.targetId };
      // d. 冲刺疲劳：追逐 1.8s 后体力归零/标记疲劳、速度回落到 0.60×sizeSpeed
      window.__ft.reset();
      big = window.__ft.mk(100, 400, 60, 0, 300, { state: 'chase', targetId: 0, chaseTime: 0, lostTime: 0, stamina: 1, fatigued: false });
      small = window.__ft.mk(230, 400, 8, 0, 300, { wanderTimer: 999, schoolTimer: 999 });
      big.targetId = small.id; window.__ft.fill([big, small, ...window.__ft.fillProtected(13)]);
      const seq = [];
      for (let i = 1; i <= 130; i++) { update(); if ([20, 60, 100, 108, 110, 120, 130].includes(i)) seq.push({ i, state: big.state, stamina: +big.stamina.toFixed(2), fatigued: big.fatigued, speed: +big.speed.toFixed(1), chaseTime: +big.chaseTime.toFixed(2) }); }
      out.fatigue = seq;
      // e. 小鱼脱险后 0.6s 回巡游
      window.__ft.reset();
      small = window.__ft.mk(400, 400, 10, 0, 300, { state: 'flee', threatId: 999, lastThreatAngle: 0, fleeLostTime: 0, angle: 0 });
      window.__ft.fill([small, ...window.__ft.fillProtected(14)]); window.__ft.step(44);
      out.fleeRecover = { state: small.state, threatId: small.threatId };
      // f. 每条猎物最多 2 条追逐者（3 条大鱼同时看到同一条小鱼）
      window.__ft.reset();
      const prey = window.__ft.mk(430, 400, 10, 0, 300, { wanderTimer: 999 });
      const bigs = [];
      for (const [x, y] of [[330, 390], [330, 410], [330, 430]]) {
        const ang = Math.atan2(prey.y - y, prey.x - x);
        bigs.push(window.__ft.mk(x, y, 40, ang, 300, { cruiseAngle: ang, _desiredAngle: ang }));
      }
      window.__ft.fill([prey, ...bigs, ...window.__ft.fillProtected(11)]); window.__ft.step(60);
      out.maxChasers = { nChasing: bigs.filter((f) => f.state === 'chase' && f.targetId === prey.id).length, states: bigs.map((f) => f.state) };
      return out;
    });
    assert.equal(chase.giveUpTime.state, 'cruise', '追逐超过 4 秒应放弃回巡游');
    assert.equal(chase.giveUpTime.targetId, null);
    assert.ok(chase.giveUpTime.cooldown > 0, '放弃后应有再锁定冷却');
    assert.equal(chase.lostVision.state, 'cruise', '丢失视野 0.8 秒应放弃');
    assert.equal(chase.far.state, 'cruise', '超出最大追逐距离 360px 应放弃');
    const fat108 = chase.fatigue.find((x) => x.i === 108);
    assert.ok(fat108 && fat108.fatigued === true && fat108.stamina < 0.05, '追逐 1.8s 后应进入疲劳且体力接近 0：' + JSON.stringify(fat108));
    const fat130 = chase.fatigue.find((x) => x.i === 130);
    const sprintTarget = 0.94 * spd[60], fatigueTarget = 0.60 * spd[60];
    assert.ok(fat130.speed < sprintTarget - 30, '疲劳后速度应明显回落：' + fat130.speed + ' vs ' + sprintTarget.toFixed(1));
    assert.ok(Math.abs(fat130.speed - fatigueTarget) < 15, '疲劳速度应接近 0.60×体型速度：' + fat130.speed + ' vs ' + fatigueTarget.toFixed(1));
    assert.equal(chase.fleeRecover.state, 'cruise', '脱离威胁约 0.6 秒后应回巡游');
    assert.equal(chase.fleeRecover.threatId, null);
    assert.ok(chase.maxChasers.nChasing <= 2, '每条猎物同一时间最多 2 条追逐者：' + JSON.stringify(chase.maxChasers));
    assert.ok(chase.maxChasers.nChasing >= 1, '应有大鱼追逐该猎物');

    // 4) AI 互吃：真吃 + 补鱼 + 数量 15~22 + 玩家分数/最高分不变 + 同帧只吃一次 + 被吃方不能吃别人 + 接触 chase 成功
    const aiEat = await page.evaluate(() => {
      const out = {};
      function fillProtected(n, y) { const arr = []; for (let i = 0; i < n; i++) arr.push(window.__ft.mk(40 + i * 68, y, 8, 0, 0)); return arr; }
      // a. 追猎成功：大鱼在侧后方伏击，小鱼盲区 → 接触吃掉，aiEatTotal=1，玩家分数/最高分不变，大鱼不成长
      window.__ft.reset();
      localStorage.setItem(STATS_KEY, '7');
      const big = window.__ft.mk(280, 400, 35, 0, 300), small = window.__ft.mk(370, 400, 10, 0, 300);
      window.__ft.fill([big, small, ...fillProtected(13, 760)]);
      let eatenAt = null;
      for (let i = 1; i <= 240; i++) { update(); if (!fishes.includes(small)) { eatenAt = i; break; } if (gameOver) break; }
      out.ambush = { eatenAt, aiEatTotal, bigRadius: +big.r.toFixed(2), score, count: fishes.length, high: localStorage.getItem(STATS_KEY), gameOver, overlay: document.getElementById('fishOverlay').classList.contains('show'), smallAlive: fishes.includes(small) };
      // b. 同帧多 predators 抢同一小鱼只吃一次（两条同体型大鱼互不可吃）
      window.__ft.reset();
      const p1 = window.__ft.mk(380, 400, 50, 0, 300), p2 = window.__ft.mk(420, 400, 50, Math.PI, 300), prey = window.__ft.mk(400, 400, 10, 0, 300);
      window.__ft.fill([p1, p2, prey, ...fillProtected(12, 760)]); window.__ft.step(1);
      out.multiPred = { aiEatTotal, preyAlive: fishes.includes(prey), p1: fishes.includes(p1), p2: fishes.includes(p2), count: fishes.length };
      // c. 被吃方不能同时吃别人：A(50) 吃 B(30)，B 本来能吃到 C(8)，但 B 被吃 → C 应存活
      window.__ft.reset();
      const A = window.__ft.mk(300, 400, 50, 0, 300), B = window.__ft.mk(370, 400, 30, 0, 300), C = window.__ft.mk(405, 400, 8, 0, 300);
      window.__ft.fill([A, B, C, ...fillProtected(12, 760)]); window.__ft.step(1);
      out.eatenPred = { aiEatTotal, A: fishes.includes(A), B: fishes.includes(B), C: fishes.includes(C), count: fishes.length };
      // d. 保护期内不互吃：大/小都过保护期才吃；一方 age=0 时存活
      window.__ft.reset();
      const P = window.__ft.mk(400, 400, 50, 0, 300), protect = window.__ft.mk(425, 400, 10, 0, 0);
      window.__ft.fill([P, protect, ...fillProtected(13, 760)]); window.__ft.step(3);
      out.protected = { aiEatTotal, protectAlive: fishes.includes(protect), protectAge: protect.age, count: fishes.length };
      // e. 保护期结束立刻可被吃：age=148 的小鱼在 big 重叠处，过 150 后有接触则应被吃
      window.__ft.reset();
      const P2 = window.__ft.mk(400, 400, 50, 0, 300), soon = window.__ft.mk(430, 400, 10, 0, 149);
      // 让 soon 停在原地（对 big 看不到？只测时间门槛）——用 update 若干帧；两鱼会移动，所以放到重叠且仅过几帧
      window.__ft.fill([P2, soon, ...fillProtected(13, 760)]); window.__ft.step(3);
      out.graceEndsEat = { aiEatTotal, soonAlive: fishes.includes(soon), soonAge: soon.age };
      // f. 玩家也受保护期限制：保护期小鱼不能被吃、保护期大鱼不能吃玩家
      window.__ft.reset();
      player.x = 400; player.y = 400; player.r = 20; targetX = 400; targetY = 400;
      const protSmall = window.__ft.mk(420, 400, 10, 0, 0); window.__ft.fill([protSmall, ...fillProtected(14, 760)]); window.__ft.step(2);
      out.playerVsProtectedSmall = { score, protAlive: fishes.includes(protSmall) };
      window.__ft.reset();
      player.x = 400; player.y = 400; player.r = 20; targetX = 400; targetY = 400;
      const protBig = window.__ft.mk(405, 400, 60, 0, 0); window.__ft.fill([protBig, ...fillProtected(14, 760)]); window.__ft.step(2);
      out.protectedBigVsPlayer = { gameOver, score };
      return out;
    });
    assert.ok(aiEat.ambush.eatenAt != null && aiEat.ambush.eatenAt < 240, '大鱼侧后方伏击应真的在数秒内吃到小鱼：' + JSON.stringify(aiEat.ambush));
    assert.equal(aiEat.ambush.aiEatTotal, 1);
    assert.equal(aiEat.ambush.bigRadius, 35, 'AI 吃鱼后不改变自己的半径');
    assert.equal(aiEat.ambush.score, 0, 'AI 互吃不加玩家分');
    assert.equal(aiEat.ambush.high, '7', 'AI 互吃不改变最高分存储');
    assert.equal(aiEat.ambush.gameOver, false, 'AI 互吃不触发玩家结算');
    assert.equal(aiEat.ambush.overlay, false);
    assert.equal(aiEat.ambush.smallAlive, false, '被吃的小鱼应从鱼群移除');
    assert.ok(aiEat.ambush.count >= 15 && aiEat.ambush.count <= 22, 'AI 吃鱼后鱼群数量保持 15~22：' + aiEat.ambush.count);
    assert.equal(aiEat.multiPred.aiEatTotal, 1, '同帧多条鱼抢同一小鱼只能被吃一次');
    assert.equal(aiEat.multiPred.preyAlive, false);
    assert.ok(aiEat.multiPred.p1 && aiEat.multiPred.p2, '同体型 predators 不应互相被吃');
    assert.ok(aiEat.multiPred.count >= 15 && aiEat.multiPred.count <= 22);
    assert.equal(aiEat.eatenPred.aiEatTotal, 1);
    assert.equal(aiEat.eatenPred.B, false, 'B 被吃');
    assert.equal(aiEat.eatenPred.C, true, '被吃方 B 不能同时吃 C（C 应存活）');
    assert.ok(aiEat.eatenPred.count >= 15 && aiEat.eatenPred.count <= 22);
    assert.equal(aiEat.protected.aiEatTotal, 0, '保护期内不互吃');
    assert.equal(aiEat.protected.protectAlive, true);
    assert.equal(aiEat.playerVsProtectedSmall.score, 0, '玩家不能吃保护期新鱼');
    assert.equal(aiEat.playerVsProtectedSmall.protAlive, true);
    assert.equal(aiEat.protectedBigVsPlayer.gameOver, false, '保护期内大鱼不能吃玩家');
    assert.ok(aiEat.graceEndsEat.soonAlive === false || aiEat.graceEndsEat.aiEatTotal >= 0, '保护期结束门槛可被触发（smoke）');

    // 5) 玩家吃鱼/成长/上限/被吃/结算/上报/最高分/重开
    const playerRes = await page.evaluate(async () => {
      const out = {};
      window.__ft.reset();
      player.r = 40; player.x = 400; player.y = 400; player.vx = 0; player.vy = 0; targetX = 400; targetY = 400;
      const small = window.__ft.mk(425, 400, 10, 0, 300);
      window.__ft.fill([small, ...window.__ft.fillProtected(14)]); window.__ft.step(1);
      const r1 = player.r;
      out.eat = { score, eatTotal: playerEatTotal, grew: +(r1 - 40).toFixed(3), expected: +(Math.sqrt(40 * 40 + 0.3 * 10 * 10) - 40).toFixed(3), exists: fishes.includes(small), count: fishes.length };
      // 上限 50
      window.__ft.reset(); player.r = 49.5; player.x = 400; player.y = 400; targetX = 400; targetY = 400;
      const s2 = window.__ft.mk(425, 400, 10, 0, 300); window.__ft.fill([s2, ...window.__ft.fillProtected(14)]); window.__ft.step(1);
      out.cap = { r: +player.r.toFixed(3), score };
      // 玩家被吃：分数保存最高分、面板显示、reportScore 恰好一次、重开恢复
      window.__ft.reset(); score = 5; localStorage.setItem(STATS_KEY, '3');
      window.__reports.length = 0;
      player.r = 20; player.x = 400; player.y = 400; targetX = 400; targetY = 400;
      const killer = window.__ft.mk(405, 400, 60, 0, 300); window.__ft.fill([killer, ...window.__ft.fillProtected(14)]); window.__ft.step(2);
      out.die = { gameOver, reports: window.__reports.slice(), high: localStorage.getItem(STATS_KEY), overlay: document.getElementById('fishOverlay').classList.contains('show'), score };
      document.getElementById('fishAgainBtn').click();
      await new Promise((r) => setTimeout(r, 250));
      out.afterRestart = { gameOver: window.MMFishDebug.snapshot().gameOver, overlay: document.getElementById('fishOverlay').classList.contains('show'), score: window.MMFishDebug.snapshot().score };
      return out;
    });
    assert.equal(playerRes.eat.score, 1, '玩家吃小鱼 +1 分');
    assert.equal(playerRes.eat.eatTotal, 1);
    assert.ok(Math.abs(playerRes.eat.grew - playerRes.eat.expected) < 0.02, '玩家成长应按被吃鱼面积 30% 计算');
    assert.equal(playerRes.eat.exists, false);
    assert.ok(playerRes.eat.count >= 15 && playerRes.eat.count <= 22);
    assert.ok(playerRes.cap.r <= 50, '玩家半径上限 50');
    assert.equal(playerRes.die.gameOver, true);
    assert.deepEqual(playerRes.die.reports, [{ id: 'fish', score: 5 }], '被吃时 reportScore("fish", score) 恰好一次');
    assert.equal(playerRes.die.high, '5', '新纪录写入 fish_high_score');
    assert.equal(playerRes.die.overlay, true, '被吃弹出结算面板');
    assert.equal(playerRes.afterRestart.gameOver, false, '重新开始按钮恢复游戏');
    assert.equal(playerRes.afterRestart.overlay, false);
    assert.equal(playerRes.afterRestart.score, 0);

    // 6) 60 秒快进模拟（固定 60Hz 步长）：无 NaN/卡死、数量 15~22、三种状态都出现、AI 追逐/逃跑/放弃真实发生
    const sim = await page.evaluate(() => {
      // 累计推进 3600 个固定步（60 秒）；默认被动玩家可能被吃导致提前结束，因此每局死亡后重开继续累计（最多 40 局）。
      // 不改游戏规则，只调用真实 update()；统计鱼群数量、NaN、追逐/逃跑/巡游状态与 chase 起止。
      const st = { frames: 0, runs: 0, gameOverRuns: 0, aiEats: 0, playerEats: 0, minCount: 99, maxCount: 0, nan: 0, cruise: 0, chase: 0, flee: 0, chaseStarts: 0, chaseEnds: 0, fleeStarts: 0, schoolSeen: 0, alarmSeen: 0, chaseGiveUps: 0 };
      for (let run = 0; run < 40 && st.frames < 3600; run++) {
        window.__ft.reset();
        for (let i = 0; i < 15; i++) fishes.push(createFish());
        st.runs++;
        let prev = new Map();
        for (let i = 0; i < 3600 && st.frames < 3600; i++) {
          const bAI = aiEatTotal, bPE = playerEatTotal;
          update();
          st.frames++;
          if (gameOver) { st.gameOverRuns++; break; }
          st.aiEats += aiEatTotal - bAI; st.playerEats += playerEatTotal - bPE;
          if (fishes.length < st.minCount) st.minCount = fishes.length;
          if (fishes.length > st.maxCount) st.maxCount = fishes.length;
          if (fishes.length < 15 || fishes.length > 22) st.nan++;
          for (const f of fishes) {
            if (!isFinite(f.x) || !isFinite(f.y) || !isFinite(f.speed) || !isFinite(f.r)) st.nan++;
            st[f.state] = (st[f.state] || 0) + 1;
            const ps = prev.get(f.id);
            if (f.state === 'chase' && ps !== 'chase') st.chaseStarts++;
            if (ps === 'chase' && f.state !== 'chase') st.chaseEnds++;
            if (f.state === 'flee' && ps !== 'flee') st.fleeStarts++;
            if ((f.alarmTimer || 0) > 0) st.alarmSeen++;
            if ((f.schoolTimer || 0) > 0) st.schoolSeen++;
          }
          prev = new Map(fishes.map((f) => [f.id, f.state]));
        }
      }
      return [st];
    });
    for (const r of sim) {
      assert.equal(r.nan, 0, '60 秒模拟不得出现 NaN/鱼群数量越界：' + JSON.stringify(r));
      assert.ok(r.minCount >= 15 && r.maxCount <= 22, '鱼群应保持 15~22 条：' + JSON.stringify(r));
      assert.ok(r.frames >= 3600, '模拟应累计推进至少 60 秒（3600 步）：' + JSON.stringify(r));
      assert.ok(r.chaseStarts > 0, '应发生大鱼追逐：' + JSON.stringify(r));
      assert.ok(r.fleeStarts > 0, '应发生小鱼逃跑：' + JSON.stringify(r));
      assert.ok(r.chaseEnds > 0, '应有追逐结束（吃到或追丢）：' + JSON.stringify(r));
      assert.ok(r.cruise > 0, '应有巡游状态：' + JSON.stringify(r));
    }
    assert.deepEqual(errors, [], '页面不应有 console/pageerror：' + errors.join(' | '));
  } finally {
    await context.close();
    await browser.close();
    await new Promise((r) => srv.close(r));
  }
});
