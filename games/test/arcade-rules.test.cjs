// 运行：node games/test/arcade-rules.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../arcade-rules.js');

test('2048 合并：每块一步只合并一次、正确计分', () => {
  assert.deepEqual(R.mergeRow([2,2,4,0]), { row: [4,4,0,0], gained: 4 });
  assert.deepEqual(R.mergeRow([2,2,2,2]), { row: [4,4,0,0], gained: 8 });
  assert.deepEqual(R.mergeRow([4,4,8,8]), { row: [8,16,0,0], gained: 24 });
  assert.deepEqual(R.mergeRow([4,2,2,4]), { row: [4,4,4,0], gained: 4 });
  assert.deepEqual(R.mergeRow([0,0,0,2]), { row: [2,0,0,0], gained: 0 });
  assert.deepEqual(R.mergeRow([0,0,0,0]), { row: [0,0,0,0], gained: 0 });
});

test('2048 胜负：满盘无相邻同值判负；有空格或相邻同值仍可走', () => {
  const dead = [[2,4,8,16],[4,8,16,32],[8,16,32,64],[16,32,64,128]];
  assert.equal(R.canMove2048(dead), false);
  assert.equal(R.canMove2048([[2,4,8,16],[4,8,16,32],[8,16,32,64],[16,32,64,64]]), true);
  assert.equal(R.canMove2048([[0,4,8,16],[4,8,16,32],[8,16,32,64],[16,32,64,128]]), true);
});

test('贪吃蛇方向：禁止 180° 反向，最多缓冲 2 步（快速连按不丢方向）', () => {
  assert.deepEqual(R.enqueueDirection('right', [], 'left'), []);
  assert.deepEqual(R.enqueueDirection('right', [], 'down'), ['down']);
  assert.deepEqual(R.enqueueDirection('right', ['down'], 'left'), ['down','left']);
  assert.deepEqual(R.enqueueDirection('right', ['down','left'], 'up'), ['down','left']);
  assert.deepEqual(R.enqueueDirection('right', ['down'], 'up'), ['down']);
});

test('贪吃蛇移动：撞墙/撞自己死亡；吃食物增长；尾巴先让位', () => {
  const s = [{x:2,y:0},{x:1,y:0},{x:0,y:0}];
  assert.equal(R.stepSnake(s, 'left', {x:9,y:9}, 20).status, 'dead'); // 撞到身体
  assert.equal(R.stepSnake([{x:0,y:0}], 'left', {x:9,y:9}, 20).status, 'dead'); // 撞墙
  const grow = R.stepSnake(s, 'right', {x:3,y:0}, 20);
  assert.equal(grow.status, 'ok'); assert.equal(grow.ate, true); assert.equal(grow.snake.length, 4);
  const move = R.stepSnake(s, 'down', {x:3,y:0}, 20);
  assert.equal(move.status, 'ok'); assert.equal(move.ate, false); assert.equal(move.snake.length, 3);
  // 尾巴位置同时是下一步目标：不吃食物时尾巴让位，不算撞身
  const tail = [{x:1,y:0},{x:1,y:1},{x:0,y:1},{x:0,y:0}];
  assert.equal(R.stepSnake(tail, 'left', {x:9,y:9}, 20).status, 'ok');
});

test('贪吃蛇食物：只在空格生成；满盘返回 null', () => {
  assert.deepEqual(R.spawnFood([{x:0,y:0}], 2, () => 0), {x:1,y:0});
  assert.equal(R.spawnFood([{x:0,y:0},{x:1,y:0},{x:0,y:1},{x:1,y:1}], 2), null);
});
