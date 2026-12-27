// 运行：node --test games/test/leaderboard-seed.test.cjs
// （Android/Termux 的 Node 24 需要：node --test-isolation=none --test games/test/leaderboard-seed.test.cjs）
/* ============================================================================
   文件：games/test/leaderboard-seed.test.cjs —— 排行榜展示种子的数据校验
   【用途】防止以后手改 games/leaderboard-seed.js 时把数据改坏：锁定 8 个游戏的数量/范围/排序口径、
   昵称长度与风格、game+name 唯一、时间戳区间等。只读加载该数据文件；不联网、不写库、不启浏览器。
   【被测数据性质】站长 2026-12-27 授权的**展示用合成种子**，不是真实玩家成绩、也不在 Firestore 里；
   具体说明见 docs/leaderboard-seed.md。
   【口径来源】分数上限对照 games/report.js 的 GAME_LIMITS 与 firestore.rules goodScore；
   展示排序对照 games/ranking.html：2048/贪吃蛇/打字/鱼/五子棋/象棋/围棋越大越好，猜数字越小越好；
   同分时 ts 新的在前。改这些规则时要同步改本测试。
   【修改注意】这是数据质量护栏，不是“真实性证明”；不要把测试改成去访问真实 Firestore。
   ========================================================================== */
const test = require('node:test');
const assert = require('node:assert/strict');
const SEED = require('../leaderboard-seed.js');

// 与 games/ranking.html 的 GAMES、report.js GAME_LIMITS、firestore.rules goodScore 对齐的上限
const LIMITS = {
  '2048': 10000000, snake: 400, typing: 3000, guess: 100000,
  gomoku: 1000000, chess: 1000000, fish: 10000000, go: 1000000,
};
// 本站计分语义下的“像正常玩家”范围（见 docs/leaderboard-seed.md）
const REALISTIC = {
  '2048': [1000, 40000],
  snake: [1, 110],
  typing: [25, 160],
  guess: [2, 9],
  gomoku: [1, 30],
  chess: [1, 30],
  fish: [1, 60],
  go: [50, 200],
};
const GAME_KEYS = Object.keys(LIMITS);
// 时间戳范围：2026-11-01 00:00 +08:00 ~ 2026-12-27 15:45 +08:00（站长任务给的区间）
const TS_MIN_EXCL = 1793462400000;
const TS_MAX_EXCL = 1798357500000;
// 一眼假/会撞 VIP 与站长高亮/联系方式等不该出现的名字
const FORBIDDEN = ['毛毛', '匿名玩家', '站长', '管理员', '系统', '客服', '官方', '玩家1', '玩家001'];
const FORBIDDEN_ASCII = /test|admin|player/i;
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
const CTRL = /[\u0000-\u001f\u007f]/;
const URL_OR_CONTACT = /[@/\\]|https?:|\.com|qq|微信|vx/i;

const entries = SEED.entries;
const byGame = {};
GAME_KEYS.forEach((g) => { byGame[g] = entries.filter((e) => e.game === g); });

test('数据文件结构：enabled/version/note/entries 齐全，且是本地静态数据（不写库、不联网）', () => {
  assert.equal(SEED.enabled, true);
  assert.equal(SEED.version, 1);
  assert.match(SEED.note, /站长授权|展示|种子/);
  assert.ok(Array.isArray(entries));
  for (const e of entries) {
    assert.deepEqual(Object.keys(e).sort(), ['game', 'name', 'score', 'ts'], '条目只能是 game/name/score/ts 四个字段');
  }
});

test('数量：每款 12–20 条，总数 110–140，8 个游戏都有种子', () => {
  let total = 0;
  for (const g of GAME_KEYS) {
    const n = byGame[g].length;
    assert.ok(n >= 12 && n <= 20, g + ' 数量应为 12–20，实际 ' + n);
    total += n;
  }
  assert.ok(total >= 110 && total <= 140, '总数应为 110–140，实际 ' + total);
  assert.ok(byGame['2048'].length >= 15 && byGame.snake.length >= 15 && byGame.typing.length >= 15 && byGame.fish.length >= 15, '四个主要游戏各有 15+ 条');
});

test('昵称：1–24 字符、无首尾空格/控制字符/emoji/联系方式，不撞站长、VIP 默认名与一眼假的词', () => {
  for (const e of entries) {
    assert.equal(typeof e.name, 'string');
    assert.ok(e.name.length >= 1 && e.name.length <= 24, e.name + ' 长度需 1–24');
    assert.equal(e.name, e.name.trim(), e.name + ' 不能有首尾空格');
    assert.ok(!CTRL.test(e.name), e.name + ' 含控制字符');
    assert.ok(!EMOJI.test(e.name), e.name + ' 不能含 emoji');
    assert.ok(!URL_OR_CONTACT.test(e.name), e.name + ' 不能像网址/联系方式');
    for (const bad of FORBIDDEN) assert.ok(!e.name.includes(bad), e.name + ' 含禁用词 ' + bad);
    assert.ok(!FORBIDDEN_ASCII.test(e.name), e.name + ' 含 test/admin/player 之类字样');
  }
});

test('昵称风格：2–5 字中文为主，混有短英文/拼音与数字后缀，且同一游戏内不重名、game+name 全局唯一', () => {
  const names = [...new Set(entries.map((e) => e.name))];
  assert.ok(names.length >= 35 && names.length <= 55, '独立玩家名应 35–55 个，实际 ' + names.length);
  const cjk = names.filter((n) => /^[\u4e00-\u9fff]{2,5}$/.test(n));
  const ascii = names.filter((n) => /^[A-Za-z]{3,}$/.test(n));
  const digits = names.filter((n) => /\d/.test(n)); // 带数字的（阿澈77、小行星07、鱼丸9号）
  assert.ok(cjk.length >= 20, '纯中文 2–5 字昵称至少 20 个，实际 ' + cjk.length);
  assert.ok(ascii.length >= 4, '纯英文昵称至少 4 个，实际 ' + ascii.length);
  assert.ok(digits.length >= 3, '带数字的昵称至少 3 个，实际 ' + digits.length);
  assert.ok(ascii.length + digits.length < cjk.length, '不能全是英文/数字，中文应为主');
  const multi = names.filter((n) => entries.filter((e) => e.name === n).length >= 2);
  assert.ok(multi.length >= 8, '至少 8 个玩家名出现在多个游戏里，实际 ' + multi.length);
  assert.equal(new Set(entries.map((e) => e.game + '\u0000' + e.name)).size, entries.length, 'game+name 必须全局唯一');
});

test('分数：>0 的整数、不超各游戏上限、在合理玩家范围内；猜数字越小越好', () => {
  for (const g of GAME_KEYS) {
    for (const e of byGame[g]) {
      assert.equal(typeof e.score, 'number');
      assert.ok(Number.isInteger(e.score), g + '/' + e.name + ' 分数应为整数');
      assert.ok(e.score > 0, g + '/' + e.name + ' 分数应 >0（0 分不上榜）');
      assert.ok(e.score <= LIMITS[g], g + '/' + e.name + ' 超过上限 ' + LIMITS[g]);
      const [lo, hi] = REALISTIC[g];
      assert.ok(e.score >= lo && e.score <= hi, g + '/' + e.name + ' 分数 ' + e.score + ' 超出合理范围 ' + lo + '–' + hi);
    }
  }
  // 梯度：不是所有分数都一样，至少 8 个不同分数（条数少于 8 时至少要有多数不同）
  for (const g of GAME_KEYS) {
    const distinct = new Set(byGame[g].map((e) => e.score)).size;
    assert.ok(distinct >= Math.min(8, byGame[g].length - 1), g + ' 分数梯度太单一（只有 ' + distinct + ' 个不同值）');
    assert.notEqual(byGame[g][0].score, byGame[g][byGame[g].length - 1].score, g + ' 头尾分数不能相同');
  }
});

test('排序：数据文件已按展示规则排好（猜数字升序，其余降序；同分 ts 新的在前）', () => {
  for (const g of GAME_KEYS) {
    const rows = byGame[g];
    const dir = g === 'guess' ? 1 : -1;
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i], b = rows[i + 1];
      assert.ok(dir * (a.score - b.score) <= 0, g + ' 分数顺序不对：' + a.name + ' ' + a.score + ' 在 ' + b.name + ' ' + b.score + ' 前面');
      if (a.score === b.score) assert.ok(a.ts > b.ts, g + ' 同分应按 ts 新的在前：' + a.name + ' ' + a.ts + ' vs ' + b.name + ' ' + b.ts);
    }
  }
});

test('时间戳：毫秒整数，分布在 2026-11-01 至 2026-12-27（+08:00）之间，不用未来时间', () => {
  for (const e of entries) {
    assert.ok(Number.isInteger(e.ts), e.game + '/' + e.name + ' ts 应为整数');
    assert.ok(e.ts > TS_MIN_EXCL && e.ts < TS_MAX_EXCL, e.game + '/' + e.name + ' ts 超出区间：' + e.ts);
  }
  const distinct = new Set(entries.map((e) => e.ts)).size;
  assert.ok(distinct >= 60, '时间应比较分散（不能全是同一分钟），当前只有 ' + distinct + ' 个不同 ts');
  const days = new Set(entries.map((e) => new Date(e.ts + 8 * 3600 * 1000).toISOString().slice(0, 10)));
  assert.ok(days.size >= 20, '应分散在至少 20 天，当前 ' + days.size + ' 天');
});

test('同一个人玩多个游戏：跨游戏分布合理（最多 6 个游戏，避免一两个名字刷满全站）', () => {
  const counts = {};
  for (const e of entries) counts[e.name] = (counts[e.name] || 0) + 1;
  const max = Math.max(...Object.values(counts));
  assert.ok(max <= 6, '单个名字最多出现在 6 个游戏，实际 ' + max);
  const multi = Object.values(counts).filter((n) => n >= 2).length;
  assert.ok(multi >= 8 && multi <= 25, '跨多个游戏的名字应在 8–25 个，实际 ' + multi);
});
