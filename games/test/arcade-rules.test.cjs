// 运行：node games/test/arcade-rules.test.cjs
/* ============================================================================
   文件：games/test/arcade-rules.test.cjs —— 街机纯规则回归测试
   【用途】验证 2048 合并/计分/胜负和贪吃蛇转向/移动/生长/食物的边界，防止改玩法时退化。
   【运行方式】在仓库根目录执行 node games/test/arcade-rules.test.cjs；也可用
   node --test games/test/arcade-rules.test.cjs games/test/report.test.cjs 与上报测试一起运行。
   games/package.json 未定义 test 脚本，Node v24 下直接把目录 games/test/ 传给 node --test 会被当成模块路径而
   报 MODULE_NOT_FOUND，请显式列出文件。只在本机执行，不联网、不读写 Firestore、不改仓库文件。
   【依赖】node:test（内置测试框架）、node:assert/strict（严格断言）、
   ../arcade-rules.js（被测的浏览器/Node 共用纯规则模块）。
   【修改注意】这里是规则的回归基线；只改注释不改预期值，修复规则时应先复现再同步断言。
   ========================================================================== */
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../arcade-rules.js');

test('2048 合并：每块一步只合并一次、正确计分', () => {
  // 基础用例：行首一组 [2,2] 合成 4，后面原本的 4 不顺带再合，计分仅加新块的 4。
  // 第二例覆盖 [2,2,2,2] → [4,4]：合并结果本轮不能再彼此合并，gained 为 4+4=8。
  // 第三、四例覆盖多组相邻对与空格夹开的配对；最后两例验证只剩单块与全空时不误合并、不误加分。
  assert.deepEqual(R.mergeRow([2,2,4,0]), { row: [4,4,0,0], gained: 4, maxMerged: 4 });
  assert.deepEqual(R.mergeRow([2,2,2,2]), { row: [4,4,0,0], gained: 8, maxMerged: 4 });
  assert.deepEqual(R.mergeRow([4,4,8,8]), { row: [8,16,0,0], gained: 24, maxMerged: 16 });
  assert.deepEqual(R.mergeRow([4,2,2,4]), { row: [4,4,4,0], gained: 4, maxMerged: 4 });
  assert.deepEqual(R.mergeRow([0,0,0,2]), { row: [2,0,0,0], gained: 0, maxMerged: 0 });
  assert.deepEqual(R.mergeRow([0,0,0,0]), { row: [0,0,0,0], gained: 0, maxMerged: 0 });
});

test('2048 胜负：满盘无相邻同值判负；有空格或相邻同值仍可走', () => {
  // 第一张棋盘每格都非 0 且上下左右无相邻同值，必须判死；后两张分别留一个相邻同值和一个空格，仍可继续。
  const dead = [[2,4,8,16],[4,8,16,32],[8,16,32,64],[16,32,64,128]];
  assert.equal(R.canMove2048(dead), false);
  assert.equal(R.canMove2048([[2,4,8,16],[4,8,16,32],[8,16,32,64],[16,32,64,64]]), true);
  assert.equal(R.canMove2048([[0,4,8,16],[4,8,16,32],[8,16,32,64],[16,32,64,128]]), true);
});

test('贪吃蛇方向：禁止 180° 反向，最多缓冲 2 步（快速连按不丢方向）', () => {
  // 用例依次验证：向右时直接按左被拒绝（反向）；向下是合法新方向。
  // 队列里先下后左（相对上一接受方向为转 90°）允许，队满两步后再按上被截断。
  // 最后一例验证和队尾比较：队尾是 down 时不能按 up，即使相对于当前方向 right 是左转。
  assert.deepEqual(R.enqueueDirection('right', [], 'left'), []);
  assert.deepEqual(R.enqueueDirection('right', [], 'down'), ['down']);
  assert.deepEqual(R.enqueueDirection('right', ['down'], 'left'), ['down','left']);
  assert.deepEqual(R.enqueueDirection('right', ['down','left'], 'up'), ['down','left']);
  assert.deepEqual(R.enqueueDirection('right', ['down'], 'up'), ['down']);
});

test('贪吃蛇移动：撞墙/撞自己死亡；吃食物增长；尾巴先让位', () => {
  // 蛇身 s 的蛇头在 (2,0)：左移撞到第二节 (1,0)，用于覆盖撞身；
  // 单节蛇左移出界覆盖撞墙；向右吃到 (3,0) 的苹果应保留尾巴，长度从 3 增到 4。
  // 下移没吃到食物，长度不变；最后的 U 形蛇验证“尾巴本步让位”：不吃时不算撞身。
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
  // 第一例 2×2 棋盘只占 (0,0)，注入 rng 恒 0 让选中的空位可预期；
  // 第二例四个格子全被蛇占满，必须返回 null，由游戏页面自行结束/提示。
  assert.deepEqual(R.spawnFood([{x:0,y:0}], 2, () => 0), {x:1,y:0});
  assert.equal(R.spawnFood([{x:0,y:0},{x:1,y:0},{x:0,y:1},{x:1,y:1}], 2), null);
});
