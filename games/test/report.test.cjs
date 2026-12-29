// 运行：node --test games/test/report.test.cjs
/* ============================================================================
   文件：games/test/report.test.cjs —— 成绩上报脚本的纯函数回归测试
   【用途】验证 games/report.js 导出的昵称清洗、分数白名单/范围校验、待传队列条目重建（防额外字段/原型污染），
   不测试真实网络上报或 Firestore；任何失败都不应联网重试。
   【2026-12-27 扩展】新增登录态判定（resolveSignInState：Firebase 权威优先、游客匿名不算登录、缓存回退）、
   可重试状态码（isRetryableStatus：429/5xx 可重试，4xx 规则拒绝不自动重试）、docId/buildDoc 契约与提示文案表覆盖。
   仍然只测纯函数：不启动浏览器、不读写 localStorage、不发任何请求、不需要凭据。
   【运行方式】仓库根目录执行 node --test games/test/report.test.cjs；也可以 node --test
   games/test/arcade-rules.test.cjs games/test/report.test.cjs 一起运行这两个本地测试。games/package.json 未定义
   test 脚本，Node v24 下直接把目录传给 node --test 会被当成模块路径而报错，请显式列出文件。只在本机执行，不访问线上 Firestore、
   不需要任何凭据、不改仓库文件。
   【依赖】node:test、node:assert/strict 与被测的 ../report.js（require 时仅读取导出的纯函数/常量）。
   【修改注意】这些断言锁定清洗/边界行为，也是 firestore.rules goodScore 与 report.js GAME_LIMITS 的对照；
   改预期前先确认是规则变更而非为了通过测试；不要在此处加入真实请求或使用真实站长凭据。
   ========================================================================== */
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../report.js');

test('昵称清洗：去控制字符、合并空白、空值匿名、限长且不截半 emoji', () => {
  // 连续空白折成一个空格并去掉首尾：'  毛  毛  ' → '毛 毛'。
  // 空字符串和 null 都回退匿名；内嵌的 NUL/换行控制字符被删除（'a\u0000b\nc' → 'abc'）。
  // 超长纯 ASCII 截到 24 字符；最后两行针对由代理对组成的鲸鱼 emoji，确认按码点截到 24 个且不出现
  // U+FFFD（替换字符，截半会产生的乱码），保证 emoji 昵称不被破坏。
  assert.equal(R.sanitizeName('  毛  毛  '), '毛 毛');
  assert.equal(R.sanitizeName(''), '匿名玩家');
  assert.equal(R.sanitizeName(null), '匿名玩家');
  assert.equal(R.sanitizeName('a\u0000b\nc'), 'abc');
  assert.equal(R.sanitizeName('x'.repeat(100)).length, 24);
  const emoji = '🐋'.repeat(30);
  assert.equal(Array.from(R.sanitizeName(emoji)).length, 24);
  assert.ok(!R.sanitizeName(emoji).includes('\uFFFD'));
});

test('分数校验：白名单游戏 + 有限整数 + 范围', () => {
  // 合法但带小数的 2048 分数 1234.6 四舍五入成 1235；贪吃蛇上限 400，401 越界、-1 负数均拒绝。
  // Infinity/NaN 不是有限数，字符串 '10' 不是 number，都返回 null；未知游戏 evil 拒绝；
  // '__proto__' 不是自有白名单键（用 hasOwnProperty 防御原型链），也返回 null，防止绕过。
  assert.equal(R.normalizeScore('2048', 1234.6), 1235);
  assert.equal(R.normalizeScore('snake', 401), null);
  assert.equal(R.normalizeScore('snake', -1), null);
  assert.equal(R.normalizeScore('snake', Infinity), null);
  assert.equal(R.normalizeScore('snake', NaN), null);
  assert.equal(R.normalizeScore('snake', '10'), null);
  assert.equal(R.normalizeScore('evil', 10), null);
  assert.equal(R.normalizeScore('__proto__', 10), null);
});

test('队列条目重建：丢弃非法项并剥离额外字段（防原型污染）', () => {
  // bad 模拟被手动改过的 localStorage 条目：带 HTML 标签的昵称（作为纯文本数据保留，不改写为 HTML）、
  // 额外 evil 字段，以及 JSON.parse 产生的自有 __proto__ 属性。重建后应只剩五个白名单键（排序后比较），
  // evil 被丢弃，Object.prototype 没被污染；测试还验证非对象 null 与 NaN 分数条目都返回 null。
  const bad = JSON.parse('{"game":"snake","score":5,"name":"<img src=x onerror=1>","ts":1,"fail":0,"evil":"x","__proto__":{"polluted":true}}');
  const ok = R.normalizeEntry(bad);
  assert.deepEqual(Object.keys(ok).sort(), ['fail','game','name','score','ts']);
  assert.equal(ok.evil, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(R.normalizeEntry(null), null);
  assert.equal(R.normalizeEntry({game:'2048',score:NaN,name:'a'}), null);
});

test('登录态判定：Firebase 权威优先，游客匿名/未登录不提交，缓存回退只用于离线/慢网', () => {
  // 普通已登录用户（非匿名）→ 允许提交；来源 firebase。
  assert.deepEqual(R.resolveSignInState({ firebaseReady: true, firebaseUser: { uid: 'u1', isAnonymous: false } }), { signedIn: true, source: 'firebase' });
  // 匿名 Firebase 账号 = 游客：即使 localStorage 里还残留 authUser 缓存也不提交（匿名账号仍算游客）。
  assert.deepEqual(R.resolveSignInState({ firebaseReady: true, firebaseUser: { uid: 'anon', isAnonymous: true }, authUserRaw: '{"name":"游客"}' }), { signedIn: false, source: 'firebase-anonymous' });
  // Firebase 已回调但 user 为 null（已退出）→ 以真实权威为准，不信任残留缓存。
  assert.deepEqual(R.resolveSignInState({ firebaseReady: true, firebaseUser: null, authUserRaw: '{"name":"旧缓存"}' }), { signedIn: false, source: 'firebase-logged-out' });
  // Firebase 尚未回调（离线/gstatic 慢）：guestMode 优先判游客；否则 authUser 是 JSON 对象判已登录。
  assert.deepEqual(R.resolveSignInState({ firebaseReady: false, guestMode: true, authUserRaw: '{"name":"游客"}' }), { signedIn: false, source: 'cache-guest' });
  assert.deepEqual(R.resolveSignInState({ firebaseReady: false, authUserRaw: '{"name":"普通玩家"}' }), { signedIn: true, source: 'cache-authUser' });
  // 缓存损坏、数组 JSON、什么都没有 → 都按未登录（不提交）。
  assert.deepEqual(R.resolveSignInState({ firebaseReady: false, authUserRaw: '{bad json' }), { signedIn: false, source: 'cache-none' });
  assert.deepEqual(R.resolveSignInState({ firebaseReady: false, authUserRaw: '[1,2]' }), { signedIn: false, source: 'cache-none' });
  assert.deepEqual(R.resolveSignInState({}), { signedIn: false, source: 'cache-none' });
});

test('可重试状态码：429 与 5xx 可重试，规则拒绝/格式错误等 4xx 不自动重试', () => {
  // 429 限流、500/502/503/599 服务端暂时故障 → 重试计数（留在本地队列）。
  assert.equal(R.isRetryableStatus(429), true);
  assert.equal(R.isRetryableStatus(500), true);
  assert.equal(R.isRetryableStatus(502), true);
  assert.equal(R.isRetryableStatus(503), true);
  assert.equal(R.isRetryableStatus(599), true);
  // 400/401/403/404/409 与 200、非数字 → 不是“稍后重试可能成功”的类别（4xx 由统一提示给出原因与手动重试）。
  assert.equal(R.isRetryableStatus(400), false);
  assert.equal(R.isRetryableStatus(401), false);
  assert.equal(R.isRetryableStatus(403), false);
  assert.equal(R.isRetryableStatus(404), false);
  assert.equal(R.isRetryableStatus(409), false);
  assert.equal(R.isRetryableStatus(200), false);
  assert.equal(R.isRetryableStatus(600), false);
  assert.equal(R.isRetryableStatus(undefined), false);
});

test('docId/buildDoc 契约：与排行榜/Firestore 规则的 hex 路径和四字段白名单保持一致', () => {
  // 旧注释示例：snake + 毛毛 的文档 ID 为两段 UTF-8 十六进制以下划线连接。
  assert.equal(R.docId({ game: 'snake', name: '毛毛' }), '736e616b65_e6af9be6af9b');
  const item = { game: 'guess', score: 3, name: '甲', ts: 1766800000000 };
  const doc = R.buildDoc(item);
  assert.deepEqual(Object.keys(doc.fields).sort(), ['game', 'name', 'score', 'ts']);
  assert.equal(doc.fields.game.stringValue, 'guess');
  assert.equal(doc.fields.score.integerValue, '3');
  assert.equal(doc.fields.ts.integerValue, '1766800000000');
  // itemKey 用不可见分隔符拼接四个字段：任一项不同都应得到不同的 key（ts/score 变化不会误判为同一条）。
  assert.notEqual(R.itemKey({ game: 'snake', score: 5, name: 'a', ts: 1 }), R.itemKey({ game: 'snake', score: 5, name: 'a', ts: 2 }));
  assert.notEqual(R.itemKey({ game: 'snake', score: 5, name: 'a', ts: 1 }), R.itemKey({ game: 'snake', score: 6, name: 'a', ts: 1 }));
});

test('统一提示文案表覆盖全部九个游戏，且 GAME_LIMITS 键与之一致', () => {
  const ids = Object.keys(R.GAME_LIMITS).sort();
  assert.deepEqual(ids, ['2048', 'chess', 'fish', 'go', 'gomoku', 'guess', 'snake', 'tictactoe', 'typing']);
  for (const id of ids) {
    assert.equal(typeof R.GAME_LABELS[id], 'string');
    assert.ok(R.GAME_LABELS[id].length > 0);
    assert.equal(typeof R.GAME_UNITS[id], 'string');
    assert.ok(R.GAME_UNITS[id].length > 0);
  }
  assert.equal(R.GAME_LABELS.snake, '贪吃蛇');
  assert.equal(R.GAME_UNITS.typing, '字/分');
  assert.equal(R.GAME_UNITS.guess, '次');
  assert.equal(R.GAME_LABELS.tictactoe, '井字棋（消失版）');
  assert.equal(R.GAME_UNITS.tictactoe, '胜');
  // 井字棋累计胜场上限 1000000：0 与上限合法，超上限、负数、小数归一化后有界、非数字拒绝。
  assert.equal(R.normalizeScore('tictactoe', 0), 0);
  assert.equal(R.normalizeScore('tictactoe', 1000000), 1000000);
  assert.equal(R.normalizeScore('tictactoe', 1000001), null);
  assert.equal(R.normalizeScore('tictactoe', -1), null);
  assert.equal(R.normalizeScore('tictactoe', '3'), null);
});
