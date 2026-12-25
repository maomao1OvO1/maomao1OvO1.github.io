// 运行：node --test games/test/report.test.cjs
/* ============================================================================
   文件：games/test/report.test.cjs —— 成绩上报脚本的纯函数回归测试
   【用途】验证 games/report.js 导出的昵称清洗、分数白名单/范围校验、待传队列条目重建（防额外字段/原型污染），
   不测试真实网络上报或 Firestore；任何失败都不应联网重试。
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
