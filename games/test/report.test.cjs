// 运行：node --test games/test/report.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../report.js');

test('昵称清洗：去控制字符、合并空白、空值匿名、限长且不截半 emoji', () => {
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
  const bad = JSON.parse('{"game":"snake","score":5,"name":"<img src=x onerror=1>","ts":1,"fail":0,"evil":"x","__proto__":{"polluted":true}}');
  const ok = R.normalizeEntry(bad);
  assert.deepEqual(Object.keys(ok).sort(), ['fail','game','name','score','ts']);
  assert.equal(ok.evil, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(R.normalizeEntry(null), null);
  assert.equal(R.normalizeEntry({game:'2048',score:NaN,name:'a'}), null);
});
