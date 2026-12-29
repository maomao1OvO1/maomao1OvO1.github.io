// 运行：node --test-isolation=none --test games/test/monopoly-rules.test.cjs
// 或与其它游戏测试一起：node --test-isolation=none --test games/test/*.test.cjs
/* ============================================================================
   文件：games/test/monopoly-rules.test.cjs —— 《大富翁》（星屑软陶）纯规则回归
   【用途】验证 2–8 人 / 40 格初始状态、可注入随机源与 JSON 序列化、掷骰与双数
   再掷 / 三次双数入狱、经过起点薪水、买地与拒绝购买后的完整拍卖、各类租金、
   均匀盖房/旅馆/32 房 12 旅馆库存、均匀拆除/旅馆半价、抵押/赎回与 10% 利息、
   交易（提议/接受/拒绝/取消、现金+地产、抵押过户利息、阶段锁定）、机会/命运
   牌（移动/收付/入狱/后退/通行证/修缮/重洗）、看守所规则、欠款筹款与破产淘汰、
   最后存活者胜利、边界校验、联机座位包装器与脱敏视图。
   【运行方式】仓库根目录（Debian / Node 24）：
       node --test-isolation=none --test games/test/monopoly-rules.test.cjs
       node --test-isolation=none --test games/test/*.test.cjs
   【依赖】仅 node:test、node:assert/strict 与 ../monopoly-rules.js；不联网、不写文件、
   不依赖 DOM/浏览器。所有骰子由 sequenceRng 注入，牌堆顺序通过设置 state.decks 的
   draw 数组固定，因此断言是确定性的。
   【修改注意】这些断言是规则基线；1500/200/50、32 房 12 旅馆、租金表、拍卖每次
   至少加 10、赎回/过户利息 10%（向上取整）都同时写在模块头注释与页面规则弹窗里。
   改预期前先确认是规则变更，不要只改数字不核对中间状态。
   ========================================================================== */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../monopoly-rules.js");

const NAMES = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛"];
const ALL_ACTION_NAMES = [
  "rollDice", "buyProperty", "declinePurchase", "auctionBid", "auctionPass",
  "buildHouse", "sellBuilding", "mortgageProperty", "unmortgageProperty",
  "proposeTrade", "acceptTrade", "rejectTrade", "cancelTrade",
  "payJailBail", "useJailCard", "payDebt", "declareBankruptcy", "resign", "endTurn"
];

/** 生成只用于掷骰的 rng 序列：每个 [d1,d2] 对应两次 0–1 随机数。 */
function diceRng() {
  const values = [];
  for (const pair of arguments) {
    const a = pair[0], b = pair[1];
    values.push((a - 1) / 6 + 0.0001, (b - 1) / 6 + 0.0001);
  }
  return R.sequenceRng(values);
}
function roll(state, a, b, opts) {
  return R.rollDice(state, Object.assign({ rng: diceRng([a, b]) }, opts || {}));
}
/** 新开一局并深拷贝一份可改的副本（测试设置局面用，不改模块常量）。 */
function fresh(n = 2, mutate, seed = 42) {
  let s = R.createGame({ players: NAMES.slice(0, n), rng: R.seededRng(seed) });
  s = JSON.parse(JSON.stringify(s));
  if (mutate) mutate(s);
  return s;
}
function own(state, player, idx, houses = 0, mortgaged = false) {
  state.titles[idx] = { owner: player, mortgaged, houses };
}
function errorCheck(code, pattern) {
  return function (err) {
    assert.equal(err && err.name, "RuleError", "应当抛出 RuleError，实际：" + (err && err.stack || err));
    assert.equal(err.code, code);
    if (pattern) assert.match(err.message, pattern);
    return true;
  };
}
function expectError(fn, code, pattern) {
  assert.throws(fn, errorCheck(code, pattern));
}
function copy(s) { return JSON.parse(JSON.stringify(s)); }
function hasFunction(value) {
  if (typeof value === "function") return true;
  if (value && typeof value === "object") return Object.keys(value).some(function (k) { return hasFunction(value[k]); });
  return false;
}
function withTop(deck, id) {
  deck.draw = [id].concat(deck.draw.filter(function (x) { return x !== id; }));
}
/** 把玩家 0 放在 4 号格，掷 1+2 会落到 7 号「机会」，牌堆顶换成指定机会签。 */
function chanceState(cardId, mutate) {
  return fresh(2, function (s) {
    s.players[0].position = 4;
    withTop(s.decks.chance, cardId);
    if (mutate) mutate(s);
  });
}
/** 把玩家 0 放在 14 号格，掷 1+2 会落到 17 号「命运」，牌堆顶换成指定命运签。 */
function fateState(cardId, mutate) {
  return fresh(2, function (s) {
    s.players[0].position = 14;
    withTop(s.decks.fate, cardId);
    if (mutate) mutate(s);
  });
}
/** 入狱并在 await_roll 的状态（玩家 0，位置 10）。 */
function jailed(mutate, n = 2) {
  return fresh(n, function (s) {
    s.players[0].inJail = true;
    s.players[0].position = 10;
    s.players[0].jailTurns = 0;
    if (mutate) mutate(s);
  });
}

// ---------------------------------------------------------------------------
test("初始状态：8 人、40 格经典结构、8 种棋子、自创地名与自创卡面", () => {
  const s = R.createGame({ players: NAMES.slice(0, 8), rng: R.seededRng(20261229) });
  assert.equal(s.players.length, 8);
  assert.equal(s.board.length, 40);
  assert.equal(s.schema, R.schemaVersion);
  assert.equal(s.phase, "await_roll");
  assert.equal(s.turn, 0);
  assert.equal(s.turnNumber, 1);
  assert.equal(s.extraRoll, false);
  assert.deepEqual(s.dice, { d1: 0, d2: 0, total: 0, isDouble: false, doublesCount: 0 });
  assert.equal(s.winnerId, null);
  assert.equal(s.titles.length, 40);
  assert.ok(s.titles.every(function (t) { return t === null; }));
  assert.equal(s.bank.houses, 32);
  assert.equal(s.bank.hotels, 12);
  assert.equal(R.BOARD_SIZE, 40);
  assert.equal(R.START_CASH, 1500);
  assert.equal(R.GO_SALARY, 200);
  assert.equal(R.JAIL_FINE, 50);

  // 40 格类型与数量
  const counts = {};
  s.board.forEach(function (sp) { counts[sp.type] = (counts[sp.type] || 0) + 1; });
  assert.deepEqual(counts, {
    go: 1, property: 22, fate: 3, tax: 2, railroad: 4, chance: 3,
    jail: 1, utility: 2, free_parking: 1, go_to_jail: 1
  });
  for (let i = 0; i < 40; i++) assert.equal(s.board[i].index, i);

  // 8 个通用色组与 22 块地产
  const groupCounts = {};
  s.board.forEach(function (sp) { if (sp.type === "property") groupCounts[sp.group] = (groupCounts[sp.group] || 0) + 1; });
  assert.deepEqual(groupCounts, { brown: 2, lightblue: 3, pink: 3, orange: 3, red: 3, yellow: 3, green: 3, darkblue: 2 });
  assert.equal(R.GROUP_KEYS.length, 8);
  R.GROUP_KEYS.forEach(function (g) {
    assert.ok(R.GROUPS[g].name);
    assert.equal(R.GROUPS[g].indices.length, groupCounts[g]);
    R.GROUPS[g].indices.forEach(function (idx) { assert.equal(s.board[idx].group, g); });
  });
  const props = s.board.filter(function (sp) { return sp.type === "property"; });
  props.forEach(function (sp) {
    assert.equal(sp.rent.length, 6, sp.name + " 应有 6 档租金");
    assert.equal(sp.houseCost, 50 * (sp.group === "brown" || sp.group === "lightblue" ? 1 : (["pink", "orange"].includes(sp.group) ? 2 : (["red", "yellow"].includes(sp.group) ? 3 : 4))), sp.name);
    assert.equal(sp.mortgage, sp.price / 2, sp.name);
    assert.ok(sp.price > 0 && sp.houseCost > 0);
    assert.ok(sp.rent[0] > 0 && sp.rent[5] > sp.rent[0]);
  });
  assert.equal(s.board[4].amount, 200);
  assert.equal(s.board[38].amount, 100);

  // 4 个车站、2 个公用事业、3+3 张抽牌格、2 个税格
  assert.deepEqual([5, 15, 25, 35].map(function (i) { return s.board[i].type; }), ["railroad", "railroad", "railroad", "railroad"]);
  assert.deepEqual([12, 28].map(function (i) { return s.board[i].type; }), ["utility", "utility"]);
  assert.deepEqual([7, 22, 36].map(function (i) { return s.board[i].type; }), ["chance", "chance", "chance"]);
  assert.deepEqual([2, 17, 33].map(function (i) { return s.board[i].type; }), ["fate", "fate", "fate"]);
  assert.equal(s.board[10].type, "jail");
  assert.equal(s.board[20].type, "free_parking");
  assert.equal(s.board[30].type, "go_to_jail");

  // 8 位玩家、8 种颜色 + 形状双重区分、同一起点与资金
  assert.equal(new Set(s.players.map(function (p) { return p.shape; })).size, 8);
  assert.equal(new Set(s.players.map(function (p) { return p.color; })).size, 8);
  assert.equal(new Set(s.players.map(function (p) { return p.token; })).size, 8);
  s.players.forEach(function (p, i) {
    assert.equal(p.id, i);
    assert.equal(p.name, NAMES[i]);
    assert.equal(p.cash, 1500);
    assert.equal(p.position, 0);
    assert.equal(p.bankrupt, false);
    assert.equal(p.inJail, false);
    assert.equal(p.jailTurns, 0);
    assert.deepEqual(p.jailCards, []);
    assert.ok(p.shape && p.color && p.token);
  });

  // 牌堆：16 张机会 + 16 张命运，初始全部在 draw、discard 为空，JSON 可序列化
  assert.equal(R.CHANCE_CARDS.length, 16);
  assert.equal(R.FATE_CARDS.length, 16);
  assert.equal(new Set(R.CHANCE_CARDS.map(function (c) { return c.id; })).size, 16);
  assert.equal(new Set(R.FATE_CARDS.map(function (c) { return c.id; })).size, 16);
  assert.equal(s.decks.chance.draw.length, 16);
  assert.equal(s.decks.fate.draw.length, 16);
  assert.deepEqual(s.decks.chance.discard, []);
  assert.deepEqual(s.decks.fate.discard, []);
  R.CHANCE_CARDS.concat(R.FATE_CARDS).forEach(function (c) {
    assert.ok(c.title && c.title.length >= 2, "卡牌需要自创标题");
    assert.ok(c.text && c.text.length >= 8, "卡牌需要自创卡面文案");
    assert.ok(c.effect && typeof c.effect.type === "string");
  });
  const parsed = JSON.parse(JSON.stringify(s));
  assert.deepEqual(parsed, s);
  assert.equal(hasFunction(s), false);

  // 自创地名/卡面/棋子：不得出现官方地名、logo、角色名、英文原版格名
  const forbidden = [
    /monopoly/i, /hasbro/i, /boardwalk/i, /park\s*place/i, /mediterranean/i,
    /\bbaltic\b/i, /\boriental\b/i, /\bvermont\b/i, /\bconnecticut\b/i,
    /st\.?\s*charles/i, /states\s+avenue/i, /\bvirginia\b/i, /st\.?\s*james/i,
    /\btennessee\b/i, /new\s+york/i, /\bkentucky\b/i, /\bindiana\b/i, /\billinois\b/i,
    /atlantic/i, /ventnor/i, /marvin\s+gardens/i, /\bpacific\b/i, /north\s+carolina/i,
    /pennsylvania/i, /reading\s+railroad/i, /water\s+works/i, /electric\s+company/i,
    /community\s+chest/i, /income\s+tax/i, /luxury\s+tax/i, /free\s+parking/i, /go\s+to\s+jail/i,
    /rich\s+uncle/i, /pennybags/i
  ];
  const selfMadeTexts = [].concat(
    s.board.map(function (sp) { return sp.name + " " + (sp.note || ""); }),
    R.CHANCE_CARDS.concat(R.FATE_CARDS).map(function (c) { return c.title + " " + c.text; }),
    R.TOKENS.map(function (t) { return t.name + " " + t.id; })
  );
  selfMadeTexts.forEach(function (text) {
    forbidden.forEach(function (re) { assert.doesNotMatch(text, re, "不应出现官方素材文本：" + text); });
  });
});

test("创建参数：2–8 人边界、默认 4 人、名字清洗、默认 8 枚棋子覆盖前 n 位", () => {
  expectError(function () { R.createGame({ players: ["孤身一人"] }); }, "INVALID_PLAYERS");
  expectError(function () { R.createGame({ players: NAMES.concat(["多余"]).slice(0, 9) }); }, "INVALID_PLAYERS");
  const def = R.createGame();
  assert.equal(def.players.length, 4);
  assert.deepEqual(def.players.map(function (p) { return p.name; }), ["玩家1", "玩家2", "玩家3", "玩家4"]);
  const cleaned = R.createGame({ names: ["  ", "  小  明  ", "", "阿陶", "小星", "云朵", "风铃", "栗子"].slice(0, 3) });
  assert.deepEqual(cleaned.players.map(function (p) { return p.name; }), ["玩家1", "小 明", "玩家3"]);
  for (let n = 2; n <= 8; n++) {
    const s = R.createGame({ count: n });
    assert.equal(s.players.length, n);
    assert.equal(s.players[0].shape, "star");
    assert.equal(s.players[n - 1].shape, R.TOKENS[n - 1].shape);
    assert.equal(s.decks.chance.draw.length, 16);
    assert.equal(s.decks.fate.draw.length, 16);
  }
  assert.equal(new Set(R.TOKENS.map(function (t) { return t.shape; })).size, 8);
  assert.equal(new Set(R.TOKENS.map(function (t) { return t.color; })).size, 8);
});

// ---------------------------------------------------------------------------
test("随机源注入：洗牌可复现、骰子按序注入、状态不保存函数、JSON 往返后可继续行动", () => {
  const input = [1, 2, 3, 4];
  const shuffled = R.shuffle(input, R.sequenceRng([0, 0, 0]));
  assert.deepEqual(shuffled, [2, 3, 4, 1]);
  assert.deepEqual(input, [1, 2, 3, 4]);
  expectError(function () { R.shuffle("bad"); }, "BAD_SHUFFLE");

  const a = R.createGame({ players: NAMES.slice(0, 4), rng: R.seededRng(123) });
  const b = R.createGame({ players: NAMES.slice(0, 4), rng: R.seededRng(123) });
  assert.deepEqual(a.decks, b.decks);
  const c = R.createGame({ players: NAMES.slice(0, 4), rng: R.seededRng(124) });
  assert.notDeepEqual(c.decks.chance.draw, a.decks.chance.draw);
  assert.equal(hasFunction(a), false);
  assert.equal(JSON.stringify(a).includes("function"), false);

  // 同一序列的骰子结果可精确复现
  const r1 = roll(fresh(2), 1, 2);
  assert.deepEqual({ d1: r1.dice.d1, d2: r1.dice.d2, total: r1.dice.total, isDouble: r1.dice.isDouble }, { d1: 1, d2: 2, total: 3, isDouble: false });
  assert.equal(r1.players[0].position, 3);
  assert.equal(r1.phase, "await_purchase");

  // JSON 往返后继续买地
  let s = fresh(2);
  s = roll(s, 1, 2);
  const parsed = JSON.parse(JSON.stringify(s));
  const bought = R.buyProperty(parsed, { player: 0 });
  assert.equal(bought.titles[3].owner, 0);
  assert.equal(parsed.titles[3], null, "动作函数不修改传入状态");
  assert.equal(s.titles[3], null);
  const freshParsed = JSON.parse(JSON.stringify(bought));
  assert.deepEqual(freshParsed, bought);
});

// ---------------------------------------------------------------------------
test("掷骰与双数：双数可再掷、必须再掷才能结束回合、连续三次双数直接入狱且不移动", () => {
  let s = fresh(2, function (x) {
    withTop(x.decks.fate, "f03");
    withTop(x.decks.chance, "c07");
  });
  // 第一掷：1+1=2 → 2 号命运（f03 付 50），双数，phase 回到 await_roll
  s = roll(s, 1, 1);
  assert.equal(s.dice.total, 2);
  assert.equal(s.dice.isDouble, true);
  assert.equal(s.dice.doublesCount, 1);
  assert.equal(s.players[0].position, 2);
  assert.equal(s.players[0].cash, 1450);
  assert.equal(s.players[0].inJail, false);
  assert.equal(s.phase, "await_roll");
  assert.equal(s.extraRoll, true);
  assert.equal(s.lastCard.id, "f03");
  assert.equal(s.trades, undefined);
  // await_roll 本身就不允许结束回合（UI 也不会给出结束回合按钮），因此这里报 BAD_PHASE
  expectError(function () { R.endTurn(s, { player: 0 }); }, "BAD_PHASE", /结束回合/);
  assert.equal(s.players[0].position, 2, "失败动作不改状态");

  // 第二掷：1+1=2 → 4 号所得税（付 200），仍为双数，可再掷
  s = roll(s, 1, 1);
  assert.equal(s.dice.doublesCount, 2);
  assert.equal(s.players[0].position, 4);
  assert.equal(s.players[0].cash, 1250);
  assert.equal(s.phase, "await_roll");
  assert.equal(s.extraRoll, true);

  // 第三掷：连续第三个双数 → 不入格、不移动、不领薪，直接入狱；不能再掷
  s = roll(s, 1, 1);
  assert.equal(s.dice.doublesCount, 3);
  assert.equal(s.players[0].position, R.JAIL_INDEX);
  assert.equal(s.players[0].inJail, true);
  assert.equal(s.players[0].jailTurns, 0);
  assert.equal(s.players[0].cash, 1250);
  assert.equal(s.extraRoll, false);
  assert.equal(s.phase, "await_end");
  assert.equal(s.pending, null);
  assert.match(s.log[s.log.length - 1].text, /连续三次掷出双数/);

  // 非双数会清零连续双数计数：第一掷双数后，第二掷 1+2 落 5 号车站
  let t = fresh(2, function (x) { withTop(x.decks.fate, "f03"); });
  t = roll(t, 1, 1);
  assert.equal(t.dice.doublesCount, 1);
  t = roll(t, 1, 2);
  assert.equal(t.dice.isDouble, false);
  assert.equal(t.dice.doublesCount, 0);
  assert.equal(t.extraRoll, false);
  assert.equal(t.players[0].position, 5);
  assert.equal(t.phase, "await_purchase");
  t = R.buyProperty(t, { player: 0 });
  assert.equal(t.players[0].cash, 1250);
  assert.equal(t.phase, "await_end");
  assert.equal(t.titles[5].owner, 0);

  // 校验：await_end 不能再掷骰（非当前玩家的校验在单独用例与边界用例中覆盖）
  expectError(function () { R.applyAction(t, { type: "rollDice", player: 1 }, { rng: diceRng([1, 2]) }); }, "BAD_PHASE");
  expectError(function () { roll(t, 1, 2); }, "BAD_PHASE");
});

test("经过起点与停在起点：领 200；前往看守所不领薪；探监/免费休息无效果", () => {
  // 37 + (1+2) = 40 → 停在起点
  let s = fresh(2, function (x) { x.players[0].position = 37; });
  s = roll(s, 1, 2);
  assert.equal(s.players[0].position, 0);
  assert.equal(s.players[0].cash, 1700);
  assert.equal(s.phase, "await_end");

  // 39 + (1+1) = 41 → 1 号可可巷，经过起点 +200；双数仍保留 extraRoll
  let p = fresh(2, function (x) { x.players[0].position = 39; });
  p = roll(p, 1, 1);
  assert.equal(p.players[0].position, 1);
  assert.equal(p.players[0].cash, 1700);
  assert.equal(p.phase, "await_purchase");
  assert.equal(p.pending.property, 1);
  assert.equal(p.extraRoll, true);

  // 27 + 3 = 30 → 前往看守所，直接入狱，不经过起点、不领薪
  let j = fresh(2, function (x) { x.players[0].position = 27; });
  j = roll(j, 1, 2);
  assert.equal(j.players[0].position, 10);
  assert.equal(j.players[0].inJail, true);
  assert.equal(j.players[0].cash, 1500);
  assert.equal(j.extraRoll, false);
  assert.equal(j.phase, "await_end");

  // 只是路过看守所（10 号）与免费休息（20 号）：无事件
  let passing = fresh(2, function (x) { x.players[0].position = 8; });
  passing = roll(passing, 1, 1); // 8+2=10（双数）→ 只是探监
  assert.equal(passing.players[0].position, 10);
  assert.equal(passing.players[0].inJail, false);
  assert.equal(passing.extraRoll, true);
  assert.equal(passing.phase, "await_roll");

  let rest = fresh(2, function (x) { x.players[0].position = 18; });
  rest = roll(rest, 1, 1); // 18+2=20
  assert.equal(rest.players[0].position, 20);
  assert.equal(rest.players[0].cash, 1500);
  assert.equal(rest.extraRoll, true);
  assert.equal(rest.phase, "await_roll");
});

// ---------------------------------------------------------------------------
test("买地：校验买主/现金/待购买状态，扣款与所有权正确，入参不可变", () => {
  let s = fresh(2);
  s = roll(s, 1, 2);
  assert.equal(s.players[0].position, 3);
  assert.equal(s.phase, "await_purchase");
  assert.deepEqual(s.pending, { type: "purchase", player: 0, property: 3 });
  const snapshot = copy(s);

  expectError(function () { R.buyProperty(s, { player: 1 }); }, "NOT_YOUR_TURN");
  expectError(function () { R.buyProperty(s, { player: 5 }); }, "BAD_ACTOR");
  assert.deepEqual(s, snapshot, "非法动作不修改状态");

  const bought = R.buyProperty(s, { player: 0 });
  assert.equal(bought.players[0].cash, 1440);
  assert.deepEqual(bought.titles[3], { owner: 0, mortgaged: false, houses: 0 });
  assert.equal(bought.pending, null);
  assert.equal(bought.phase, "await_end");
  assert.deepEqual(s, snapshot, "applyAction 不修改旧状态");
  assert.equal(bought.revision, s.revision + 1);
  expectError(function () { R.buyProperty(bought, { player: 0 }); }, "BAD_PHASE");

  // 现金不足不能买地，只能放弃并拍卖
  let poor = fresh(2, function (x) { x.players[0].cash = 10; });
  poor = roll(poor, 1, 2);
  expectError(function () { R.buyProperty(poor, { player: 0 }); }, "INSUFFICIENT_CASH", /现金不足/);
  assert.equal(poor.phase, "await_purchase");
  assert.equal(poor.players[0].cash, 10);
  const afterDecline = R.declinePurchase(poor, { player: 0 });
  assert.equal(afterDecline.phase, "auction");
  assert.equal(afterDecline.auction.property, 3);

  // 已经有人拥有的地产不能被买：直接构造 awaiting purchase 的异常状态验证防御
  const guard = fresh(2);
  guard.phase = "await_purchase";
  guard.pending = { type: "purchase", player: 0, property: 3 };
  own(guard, 1, 3);
  expectError(function () { R.buyProperty(guard, { player: 0 }); }, "ALREADY_OWNED");
  expectError(function () { R.buyProperty(guard, { player: 9 }); }, "BAD_ACTOR");
});

test("拍卖：逐个出价/放弃、至少加 10、轮流行动、流拍、仅剩一人、2–4 人轮转", () => {
  // 2 人成交
  let a = fresh(2);
  a = roll(a, 1, 2);
  a = R.declinePurchase(a, { player: 0 });
  assert.equal(a.phase, "auction");
  assert.equal(a.pending, null);
  assert.equal(a.auction.property, 3);
  assert.equal(a.auction.bid, 0);
  assert.equal(a.auction.highBidder, null);
  assert.equal(a.auction.currentBidder, 0);
  assert.deepEqual(a.auction.activeBidders, [0, 1]);
  assert.equal(a.auction.minIncrement, 10);
  assert.equal(a.players[0].cash, 1500);
  expectError(function () { R.endTurn(a, { player: 0 }); }, "BAD_PHASE");
  expectError(function () { R.buyProperty(a, { player: 0 }); }, "BAD_PHASE");
  expectError(function () { R.auctionBid(a, { player: 1, amount: 10 }); }, "NOT_CURRENT_BIDDER", /轮到 甲/);
  expectError(function () { R.auctionBid(a, { player: 0, amount: 5 }); }, "BID_TOO_LOW", /至少/);
  expectError(function () { R.auctionBid(a, { player: 0, amount: 9000 }); }, "INSUFFICIENT_CASH");
  expectError(function () { R.auctionBid(a, { player: 0, amount: 10.5 }); }, "BAD_BID");
  expectError(function () { R.auctionPass(a, { player: 1 }); }, "NOT_CURRENT_BIDDER");

  a = R.auctionBid(a, { player: 0, amount: 30 });
  assert.equal(a.auction.bid, 30);
  assert.equal(a.auction.highBidder, 0);
  assert.equal(a.auction.currentBidder, 1);
  assert.equal(a.players[0].cash, 1500, "成交前不扣款");
  expectError(function () { R.auctionBid(a, { player: 1, amount: 35 }); }, "BID_TOO_LOW", /至少为 40/);
  a = R.auctionBid(a, { player: 1, amount: 50 });
  assert.equal(a.auction.highBidder, 1);
  assert.equal(a.auction.bid, 50);
  assert.equal(a.auction.currentBidder, 0);
  expectError(function () { R.auctionBid(a, { player: 1, amount: 60 }); }, "NOT_CURRENT_BIDDER");
  a = R.auctionPass(a, { player: 0 });
  assert.equal(a.phase, "await_end");
  assert.equal(a.auction, null);
  assert.deepEqual(a.titles[3], { owner: 1, mortgaged: false, houses: 0 });
  assert.equal(a.players[1].cash, 1450);
  assert.equal(a.players[0].cash, 1500);

  // 全员放弃：流拍，地产留在银行
  let n = fresh(2);
  n = roll(n, 1, 2);
  n = R.declinePurchase(n, { player: 0 });
  assert.equal(n.auction.currentBidder, 0);
  n = R.auctionPass(n, { player: 0 });
  assert.equal(n.phase, "auction");
  assert.equal(n.auction.highBidder, null);
  assert.equal(n.auction.currentBidder, 1);
  assert.deepEqual(n.auction.activeBidders, [1]);
  n = R.auctionPass(n, { player: 1 });
  assert.equal(n.phase, "await_end");
  assert.equal(n.auction, null);
  assert.equal(n.titles[3], null);
  assert.match(n.log[n.log.length - 1].text, /流拍/);

  // 只剩一人且无人出价：可出价（≥10）或放弃
  let o = fresh(2);
  o = roll(o, 1, 2);
  o = R.declinePurchase(o, { player: 0 });
  o = R.auctionPass(o, { player: 0 });
  assert.equal(o.auction.currentBidder, 1);
  assert.equal(o.auction.highBidder, null);
  o = R.auctionBid(o, { player: 1, amount: 10 });
  assert.equal(o.phase, "await_end");
  assert.equal(o.titles[3].owner, 1);
  assert.equal(o.players[1].cash, 1490);

  // 4 人轮转：0 出 10 → 1，1 出 20 → 2，2 弃 → 3，3 弃 → 0，0 弃 → 1 成交
  let q = fresh(4);
  q = roll(q, 1, 2);
  q = R.declinePurchase(q, { player: 0 });
  assert.deepEqual(q.auction.activeBidders, [0, 1, 2, 3]);
  q = R.auctionBid(q, { player: 0, amount: 10 });
  assert.equal(q.auction.currentBidder, 1);
  q = R.auctionBid(q, { player: 1, amount: 20 });
  assert.equal(q.auction.currentBidder, 2);
  q = R.auctionPass(q, { player: 2 });
  assert.equal(q.auction.currentBidder, 3);
  q = R.auctionPass(q, { player: 3 });
  assert.equal(q.auction.currentBidder, 0);
  q = R.auctionPass(q, { player: 0 });
  assert.equal(q.phase, "await_end");
  assert.equal(q.titles[3].owner, 1);
  assert.equal(q.players[1].cash, 1480);

  // 拍卖中的行为校验：不能跳过当前竞拍者、不能重复淘汰
  let d = fresh(4);
  d = roll(d, 1, 2);
  d = R.declinePurchase(d, { player: 0 });
  expectError(function () { R.auctionBid(d, { player: 1, amount: 10 }); }, "NOT_CURRENT_BIDDER");
  d = R.auctionPass(d, { player: 0 });
  expectError(function () { R.auctionPass(d, { player: 0 }); }, "NOT_CURRENT_BIDDER");
  expectError(function () { R.auctionBid(d, { player: 0, amount: 10 }); }, "NOT_CURRENT_BIDDER");
});

test("拍卖矩阵回归：2–8 人轮转/成交扣款/现金上限/仅剩一人/全员放弃流拍/最高出价者拒绝放弃/跳过破产", () => {
  // 2–8 人：每人按座位顺序各出价一次（+10/+50/+100 轮转），其余依次放弃 → 最后出价者成交。
  // 逐状态断言：当前竞拍者始终在场、最高出价者不会轮到自己（否则会出现“最高者既不能放弃又没钱加价”的死锁）。
  for (let n = 2; n <= 8; n++) {
    let s = fresh(n);
    s = roll(s, 1, 2);
    s = R.declinePurchase(s, { player: 0 });
    assert.equal(s.phase, "auction", n + " 人进入拍卖");
    assert.deepEqual(s.auction.activeBidders, Array.from({ length: n }, function (_, i) { return i; }));
    assert.equal(s.auction.currentBidder, 0);
    const incs = [10, 50, 100];
    let lastBidder = null, lastBid = 0;
    for (let i = 0; i < n; i++) {
      const cur = s.auction.currentBidder;
      assert.equal(cur, i, n + " 人座位顺序轮转");
      assert.ok(s.auction.activeBidders.indexOf(cur) !== -1, "当前竞拍者在场");
      assert.notEqual(s.auction.highBidder, cur, "最高出价者不会成为当前竞拍者");
      const amount = s.auction.bid + incs[i % 3];
      assert.ok(amount <= s.players[cur].cash, "出价不超过现金");
      s = R.auctionBid(s, { player: cur, amount: amount });
      lastBidder = cur; lastBid = amount;
      assert.equal(s.players[cur].cash, 1500, "成交前不扣款");
    }
    assert.equal(s.phase, "auction");
    assert.deepEqual(s.auction.activeBidders, Array.from({ length: n }, function (_, i) { return i; }), "出价不淘汰别人");
    let passes = 0;
    while (s.phase === "auction") {
      const cur = s.auction.currentBidder;
      assert.ok(s.auction.activeBidders.indexOf(cur) !== -1, "当前竞拍者在场");
      assert.notEqual(s.auction.highBidder, cur, "最高出价者不会成为当前竞拍者（" + n + " 人）");
      s = R.auctionPass(s, { player: cur });
      passes++;
    }
    assert.equal(passes, n - 1, n + " 人：其余 n-1 人放弃后只剩最高出价者立即成交");
    assert.equal(s.phase, "await_end");
    assert.equal(s.auction, null);
    assert.deepEqual(s.titles[3], { owner: lastBidder, mortgaged: false, houses: 0 }, "成交过户、建筑/抵押为初始状态");
    assert.equal(s.players[lastBidder].cash, 1500 - lastBid, "仅赢家扣一次款，等于成交价");
    for (let i = 0; i < n; i++) if (i !== lastBidder) assert.equal(s.players[i].cash, 1500, "其余玩家不扣款");
    assert.equal(s.log.filter(function (e) { return /拍卖成交/.test(e.text); }).length, 1, "只成交一次");
    assert.equal(s.log.filter(function (e) { return /放弃竞拍/.test(e.text); }).length, n - 1, "放弃日志条数正确");
    assert.equal(s.pending, null);
    expectError(function () { R.auctionBid(s, { player: lastBidder, amount: lastBid + 10 }); }, "BAD_PHASE", /没有进行中的拍卖/);
    expectError(function () { R.auctionPass(s, { player: lastBidder }); }, "BAD_PHASE");
  }

  // 2–8 人：全员放弃 → 流拍（地产留银行、无人扣款、明确流拍日志）。
  for (let n = 2; n <= 8; n++) {
    let s = fresh(n);
    s = roll(s, 1, 2);
    s = R.declinePurchase(s, { player: 0 });
    const cashBefore = s.players.map(function (p) { return p.cash; });
    let passes = 0;
    while (s.phase === "auction") {
      s = R.auctionPass(s, { player: s.auction.currentBidder });
      passes++;
    }
    assert.equal(passes, n, n + " 人全员放弃");
    assert.equal(s.phase, "await_end");
    assert.equal(s.auction, null);
    assert.equal(s.titles[3], null, "流拍后地产仍归银行");
    assert.deepEqual(s.players.map(function (p) { return p.cash; }), cashBefore, "流拍不扣款");
    assert.match(s.log[s.log.length - 1].text, /流拍/, "流拍有明确日志");
    assert.equal(s.log.filter(function (e) { return /流拍/.test(e.text); }).length, 1);
  }

  // 仅剩一人且无人出价：可以出价（至少 10）成交，也可以放弃流拍。
  for (const n of [2, 4, 8]) {
    let s = fresh(n);
    s = roll(s, 1, 2);
    s = R.declinePurchase(s, { player: 0 });
    for (let i = 0; i < n - 1; i++) s = R.auctionPass(s, { player: s.auction.currentBidder });
    assert.equal(s.phase, "auction");
    assert.equal(s.auction.highBidder, null, "无人出价");
    assert.deepEqual(s.auction.activeBidders, [n - 1]);
    assert.equal(s.auction.currentBidder, n - 1);
    const sold = R.auctionBid(s, { player: n - 1, amount: 10 });
    assert.equal(sold.phase, "await_end");
    assert.equal(sold.titles[3].owner, n - 1);
    assert.equal(sold.players[n - 1].cash, 1490);
    const unsold = R.auctionPass(s, { player: n - 1 });
    assert.equal(unsold.phase, "await_end");
    assert.equal(unsold.titles[3], null);
    assert.match(unsold.log[unsold.log.length - 1].text, /流拍/);
  }

  // 现金恰好 = 最高价：双方 1500，交替加到 1490 后当前者只能 +10 到 1500；对方加价被拒只能放弃，赢家现金 0。
  let c = fresh(2);
  c = roll(c, 1, 2);
  c = R.declinePurchase(c, { player: 0 });
  c = R.auctionBid(c, { player: 0, amount: 10 });
  while (c.phase === "auction" && c.auction.bid < 1490) c = R.auctionBid(c, { player: c.auction.currentBidder, amount: c.auction.bid + 20 });
  assert.equal(c.auction.bid, 1490);
  assert.equal(c.auction.highBidder, 0);
  assert.equal(c.auction.currentBidder, 1);
  expectError(function () { R.auctionBid(c, { player: 0, amount: 1500 }); }, "NOT_CURRENT_BIDDER");
  expectError(function () { R.auctionBid(c, { player: 1, amount: 1510 }); }, "INSUFFICIENT_CASH");
  let c2 = R.auctionBid(c, { player: 1, amount: 1500 });
  assert.equal(c2.auction.highBidder, 1);
  assert.equal(c2.auction.bid, 1500);
  assert.equal(c2.phase, "auction", "1500 成交需等对方放弃");
  expectError(function () { R.auctionBid(c2, { player: 0, amount: 1510 }); }, "INSUFFICIENT_CASH");
  expectError(function () { R.auctionBid(c2, { player: 0, amount: 1500 }); }, "BID_TOO_LOW", /至少为 1510/);
  const c3 = R.auctionPass(c2, { player: 0 });
  assert.equal(c3.phase, "await_end");
  assert.equal(c3.titles[3].owner, 1);
  assert.equal(c3.players[1].cash, 0, "满价成交后赢家现金为 0");
  assert.equal(c3.players[0].cash, 1500);

  // 最高出价者不能放弃（正常轮转不可达；构造该状态验证规则硬拒绝且不改状态）。
  let h = fresh(2);
  h = roll(h, 1, 2);
  h = R.declinePurchase(h, { player: 0 });
  h = R.auctionBid(h, { player: 0, amount: 10 });
  h.auction.currentBidder = 0;
  h.auction.bid = 1500;
  h.players[0].cash = 1500;
  const hSnap = copy(h);
  expectError(function () { R.auctionPass(h, { player: 0 }); }, "HIGH_BIDDER_WAIT", /最高出价者/);
  expectError(function () { R.auctionBid(h, { player: 0, amount: 1510 }); }, "INSUFFICIENT_CASH");
  assert.deepEqual(h, hSnap, "非法放弃不修改状态");

  // 非当前竞拍者 / 已放弃者不能出价或放弃。
  let x = fresh(3);
  x = roll(x, 1, 2);
  x = R.declinePurchase(x, { player: 0 });
  expectError(function () { R.auctionBid(x, { player: 1, amount: 10 }); }, "NOT_CURRENT_BIDDER");
  expectError(function () { R.auctionPass(x, { player: 1 }); }, "NOT_CURRENT_BIDDER");
  x = R.auctionPass(x, { player: 0 });
  expectError(function () { R.auctionBid(x, { player: 0, amount: 10 }); }, "NOT_CURRENT_BIDDER");
  expectError(function () { R.auctionPass(x, { player: 0 }); }, "NOT_CURRENT_BIDDER");

  // 跳过破产者。
  let bk = fresh(4);
  bk.players[1].bankrupt = true;
  bk = roll(bk, 1, 2);
  bk = R.declinePurchase(bk, { player: 0 });
  assert.deepEqual(bk.auction.activeBidders, [0, 2, 3], "破产座位 1 不在拍卖中");
  bk = R.auctionBid(bk, { player: 0, amount: 10 });
  assert.equal(bk.auction.currentBidder, 2, "跳过破产座位 1");
  bk = R.auctionPass(bk, { player: 2 });
  assert.equal(bk.auction.currentBidder, 3);
  bk = R.auctionPass(bk, { player: 3 });
  assert.equal(bk.phase, "await_end");
  assert.equal(bk.titles[3].owner, 0);
  assert.equal(bk.players[0].cash, 1490);
  expectError(function () { R.auctionBid(bk, { player: 1, amount: 10 }); }, "BAD_PHASE");

  // 非 0 号位先手：activeBidders 从当前回合玩家开始按座位顺序轮转。
  let t = fresh(4);
  t.turn = 2;
  t = roll(t, 1, 2);
  t = R.declinePurchase(t, { player: 2 });
  assert.deepEqual(t.auction.activeBidders, [2, 3, 0, 1]);
  assert.equal(t.auction.currentBidder, 2);
  t = R.auctionBid(t, { player: 2, amount: 10 });
  assert.equal(t.auction.currentBidder, 3);
  t = R.auctionPass(t, { player: 3 });
  assert.equal(t.auction.currentBidder, 0);
  t = R.auctionPass(t, { player: 0 });
  assert.equal(t.auction.currentBidder, 1);
  t = R.auctionPass(t, { player: 1 });
  assert.equal(t.phase, "await_end");
  assert.equal(t.titles[3].owner, 2);
  assert.equal(t.players[2].cash, 1490);
});

// ---------------------------------------------------------------------------
test("租金：空地/成套双倍/房子/旅馆/车站数量/公用事业/抵押与拥有数量", () => {
  // 色组：单块、成套空地双倍、房子 1–4、旅馆
  let s = fresh(2, function (x) { own(x, 1, 1); });
  assert.equal(R.getRent(s, 1, 7), 2);
  own(s, 1, 3);
  assert.equal(R.getRent(s, 1, 7), 4, "成套空地双倍：可可巷 2 × 2");
  assert.equal(R.getRent(s, 3, 7), 8, "成套空地双倍：栗子弄 4 × 2");
  s.titles[1].houses = 1; assert.equal(R.getRent(s, 1, 7), 10);
  s.titles[1].houses = 2; assert.equal(R.getRent(s, 1, 7), 30);
  s.titles[1].houses = 3; assert.equal(R.getRent(s, 1, 7), 90);
  s.titles[1].houses = 4; assert.equal(R.getRent(s, 1, 7), 160);
  s.titles[1].houses = 5; assert.equal(R.getRent(s, 1, 7), 250);
  // 抵押中的地产本身不收租，但同组另一块未抵押地产仍按成套双倍
  s.titles[1].houses = 0;
  s.titles[1].mortgaged = true;
  assert.equal(R.getRent(s, 1, 7), 0);
  assert.equal(R.getRent(s, 3, 7), 8, "抵押中的同组地产仍计入成套数量（栗子弄 4 × 2）");
  // 其他色组单块空地
  let single = fresh(2, function (x) { own(x, 1, 9); });
  assert.equal(R.getRent(single, 9, 7), 8);

  // 车站：按拥有数量 25/50/100/200；本身抵押不收租；抵押的仍计入数量
  let rail = fresh(2, function (x) { own(x, 1, 5); });
  assert.equal(R.getRent(rail, 5, 7), 25);
  own(rail, 1, 15); assert.equal(R.getRent(rail, 5, 7), 50);
  own(rail, 1, 25); assert.equal(R.getRent(rail, 5, 7), 100);
  own(rail, 1, 35); assert.equal(R.getRent(rail, 5, 7), 200);
  rail.titles[15].mortgaged = true;
  assert.equal(R.getRent(rail, 5, 7), 200, "抵押中的同主车站仍计入拥有数量");
  assert.equal(R.getRent(rail, 15, 7), 0, "落在已抵押车站不收租");
  assert.equal(R.getRent(rail, 5, 7, { railroadDouble: true }), 400, "机会卡最近车站双倍租金");

  // 公用事业：一座 4 倍、两座 10 倍、机会卡按 10 倍、本身抵押不收租
  let util = fresh(2, function (x) { own(x, 1, 12); });
  assert.equal(R.getRent(util, 12, 7), 28);
  assert.equal(R.getRent(util, 12, 7, { utilityTenfold: true }), 70, "机会卡送往公用事业按 10 倍");
  own(util, 1, 28);
  assert.equal(R.getRent(util, 12, 7), 70);
  assert.equal(R.getRent(util, 28, 5), 50);
  util.titles[12].mortgaged = true;
  assert.equal(R.getRent(util, 12, 7), 0);
  assert.equal(R.getRent(util, 28, 7), 70, "抵押中的同主公用事业仍计入拥有数量");

  // 实际结算：成套棕色空地（8）；旅馆（450）；两座公用事业（30）；车站（铁路）落地
  let payGroup = fresh(2, function (x) { own(x, 1, 1); own(x, 1, 3); });
  payGroup = roll(payGroup, 1, 2); // 0 → 3 栗子弄
  assert.equal(payGroup.phase, "await_end");
  assert.equal(payGroup.pending, null);
  assert.equal(payGroup.players[0].cash, 1492);
  assert.equal(payGroup.players[1].cash, 1508);

  let payHotel = fresh(2, function (x) { own(x, 1, 1); own(x, 1, 3, 5); });
  payHotel = roll(payHotel, 1, 2);
  assert.equal(payHotel.players[0].cash, 1050);
  assert.equal(payHotel.players[1].cash, 1950);
  assert.match(payHotel.log[payHotel.log.length - 1].text, /支付 450/);

  let payUtil = fresh(2, function (x) { own(x, 1, 12); own(x, 1, 28); x.players[0].position = 9; });
  payUtil = roll(payUtil, 1, 2); // 9 + 3 = 12
  assert.equal(payUtil.players[0].position, 12);
  assert.equal(payUtil.phase, "await_end");
  assert.equal(payUtil.players[0].cash, 1470);
  assert.equal(payUtil.players[1].cash, 1530);

  let payRail = fresh(2, function (x) { own(x, 1, 5); x.players[0].position = 2; });
  payRail = roll(payRail, 1, 2); // 2 + 3 = 5
  assert.equal(payRail.players[0].position, 5);
  assert.equal(payRail.phase, "await_end");
  assert.equal(payRail.players[0].cash, 1475);
  assert.equal(payRail.players[1].cash, 1525);
});

// ---------------------------------------------------------------------------
test("盖房：必须成套、均匀建造、4 房升旅馆，32 房 12 旅馆库存与现金校验", () => {
  let s = fresh(2, function (x) {
    own(x, 0, 1); own(x, 0, 3);
  });
  assert.equal(R.canBuildHouse(s, 0, 1).ok, true);
  s = R.buildHouse(s, { player: 0, property: 1 });
  assert.equal(s.titles[1].houses, 1);
  assert.equal(s.titles[3].houses, 0);
  assert.equal(s.players[0].cash, 1450);
  assert.equal(s.bank.houses, 31);
  expectError(function () { R.buildHouse(s, { player: 0, property: 1 }); }, "UNEVEN_BUILD", /均匀建造/);
  s = R.buildHouse(s, { player: 0, property: 3 });
  assert.equal(s.titles[1].houses, 1);
  assert.equal(s.titles[3].houses, 1);
  assert.equal(s.bank.houses, 30);
  s = R.buildHouse(s, { player: 0, property: 1 });
  assert.equal(s.titles[1].houses, 2);
  assert.equal(s.titles[3].houses, 1);
  expectError(function () { R.buildHouse(s, { player: 0, property: 1 }); }, "UNEVEN_BUILD");
  s = R.buildHouse(s, { player: 0, property: 3 });
  assert.equal(s.titles[3].houses, 2);

  // 校验：非业主 / 不成套 / 已抵押 / 不可盖房 / 现金不足 / 阶段错误
  expectError(function () { R.buildHouse(s, { player: 1, property: 1 }); }, "NOT_YOUR_TURN");
  let partial = fresh(2, function (x) { own(x, 0, 1); });
  expectError(function () { R.buildHouse(partial, { player: 0, property: 1 }); }, "NOT_FULL_GROUP");
  let mortgaged = fresh(2, function (x) { own(x, 0, 1); own(x, 0, 3); x.titles[3].mortgaged = true; });
  expectError(function () { R.buildHouse(mortgaged, { player: 0, property: 1 }); }, "GROUP_MORTGAGED");
  let rail = fresh(2, function (x) { own(x, 0, 5); });
  expectError(function () { R.buildHouse(rail, { player: 0, property: 5 }); }, "NOT_BUILDABLE");
  let broke = fresh(2, function (x) { own(x, 0, 1); own(x, 0, 3); x.players[0].cash = 10; });
  expectError(function () { R.buildHouse(broke, { player: 0, property: 1 }); }, "INSUFFICIENT_CASH");
  let wrongPhase = fresh(2, function (x) { own(x, 0, 1); own(x, 0, 3); x.phase = "await_purchase"; });
  expectError(function () { R.buildHouse(wrongPhase, { player: 0, property: 1 }); }, "BAD_PHASE");
  expectError(function () { R.buildHouse(s, { player: 0, property: 99 }); }, "BAD_PROPERTY");

  // 4 栋升旅馆：支付 1 次房价；4 栋房回库、旅馆库存 -1；之后不能继续在同一块盖
  let hotel = fresh(2, function (x) {
    own(x, 0, 1, 4); own(x, 0, 3, 4);
    x.bank.houses = 24; x.bank.hotels = 12; x.players[0].cash = 1000;
  });
  hotel = R.buildHouse(hotel, { player: 0, property: 1 });
  assert.equal(hotel.titles[1].houses, 5);
  assert.equal(hotel.bank.hotels, 11);
  assert.equal(hotel.bank.houses, 28);
  assert.equal(hotel.players[0].cash, 950);
  expectError(function () { R.buildHouse(hotel, { player: 0, property: 1 }); }, "MAX_BUILDING");
  hotel = R.buildHouse(hotel, { player: 0, property: 3 });
  assert.equal(hotel.titles[3].houses, 5);
  assert.equal(hotel.bank.hotels, 10);
  assert.equal(hotel.bank.houses, 32);
  assert.equal(hotel.players[0].cash, 900);

  // 库存不足：银行无房 / 无旅馆
  let noHouse = fresh(2, function (x) {
    own(x, 0, 1); own(x, 0, 3); x.bank.houses = 0;
  });
  expectError(function () { R.buildHouse(noHouse, { player: 0, property: 1 }); }, "NO_HOUSES");
  let noHotel = fresh(2, function (x) {
    own(x, 0, 1, 4); own(x, 0, 3, 4); x.bank.houses = 24; x.bank.hotels = 0;
  });
  expectError(function () { R.buildHouse(noHotel, { player: 0, property: 1 }); }, "NO_HOTELS");
});

test("卖房与旅馆：均匀拆除、半价回收、银行房源不足时整栋卖回、欠款阶段可筹款", () => {
  let s = fresh(2, function (x) {
    own(x, 0, 1, 2); own(x, 0, 3, 1);
    x.bank.houses = 29; x.players[0].cash = 1000;
  });
  expectError(function () { R.sellBuilding(s, { player: 0, property: 3 }); }, "UNEVEN_SELL", /均匀拆除/);
  let s2 = R.sellBuilding(s, { player: 0, property: 1 });
  assert.equal(s2.titles[1].houses, 1);
  assert.equal(s2.titles[3].houses, 1);
  assert.equal(s2.players[0].cash, 1025);
  assert.equal(s2.bank.houses, 30);
  assert.equal(s2.phase, "await_roll");
  let s3 = R.sellBuilding(s2, { player: 0, property: 1 });
  assert.equal(s3.titles[1].houses, 0);
  assert.equal(s3.titles[3].houses, 1);
  expectError(function () { R.sellBuilding(s3, { player: 0, property: 1 }); }, "NO_BUILDING");
  const s4 = R.sellBuilding(s3, { player: 0, property: 3 });
  assert.equal(s4.titles[3].houses, 0);
  assert.equal(s4.players[0].cash, 1075);
  expectError(function () { R.sellBuilding(s4, { player: 1, property: 1 }); }, "NOT_YOUR_TURN");
  expectError(function () { R.sellBuilding(s4, { player: 0, property: 5 }); }, "NO_BUILDING");

  // 银行有 ≥4 栋房：旅馆降回 4 栋房（回收半价房价；旅馆回库、银行房 -4）
  let conv = fresh(2, function (x) {
    own(x, 0, 1, 5); own(x, 0, 3, 4);
    x.bank.houses = 4; x.bank.hotels = 11; x.players[0].cash = 1000;
  });
  const conv2 = R.sellBuilding(conv, { player: 0, property: 1 });
  assert.equal(conv2.titles[1].houses, 4);
  assert.equal(conv2.titles[3].houses, 4);
  assert.equal(conv2.bank.houses, 0);
  assert.equal(conv2.bank.hotels, 12);
  assert.equal(conv2.players[0].cash, 1025);

  // 银行房源 <4：旅馆整栋卖回（回收 5 级半价；4 栋房与旅馆回库）
  let direct = fresh(2, function (x) {
    own(x, 0, 1, 5); own(x, 0, 3, 4);
    x.bank.houses = 3; x.bank.hotels = 11; x.players[0].cash = 1000;
  });
  const direct2 = R.sellBuilding(direct, { player: 0, property: 1 });
  assert.equal(direct2.titles[1].houses, 0);
  assert.equal(direct2.titles[3].houses, 4);
  assert.equal(direct2.bank.houses, 7);
  assert.equal(direct2.bank.hotels, 12);
  assert.equal(direct2.players[0].cash, 1125);
  assert.match(direct2.log[direct2.log.length - 1].text, /整栋卖回银行/);

  // 欠款阶段允许卖房筹款；盖房阶段不允许在欠款时继续盖房
  let debt = fresh(2, function (x) {
    own(x, 0, 1, 1); own(x, 0, 3, 0);
    x.phase = "await_debt";
    x.pending = { type: "debt", debtor: 0, creditor: null, amount: 100, reason: "测试欠款", context: null };
  });
  const debt2 = R.sellBuilding(debt, { player: 0, property: 1 });
  assert.equal(debt2.titles[1].houses, 0);
  assert.equal(debt2.players[0].cash, 1525);
  assert.equal(debt2.phase, "await_debt");
  expectError(function () { R.buildHouse(debt2, { player: 0, property: 1 }); }, "BAD_PHASE");
});

// ---------------------------------------------------------------------------
test("抵押与赎回：半价抵押、本组有建筑不可抵押、10% 利息（向上取整）、抵押不收租", () => {
  let s = fresh(2, function (x) {
    own(x, 0, 1); own(x, 0, 3);
  });
  s = R.mortgageProperty(s, { player: 0, property: 1 });
  assert.equal(s.titles[1].mortgaged, true);
  assert.equal(s.players[0].cash, 1530);
  assert.equal(s.bank.houses, 32);
  assert.equal(R.getRent(s, 1, 7), 0);
  assert.equal(R.getRent(s, 3, 7), 8, "同组成套空地的双倍租金仍成立（另一块已抵押）");
  expectError(function () { R.buildHouse(s, { player: 0, property: 3 }); }, "GROUP_MORTGAGED");
  expectError(function () { R.mortgageProperty(s, { player: 0, property: 1 }); }, "ALREADY_MORTGAGED");
  const redeemed = R.unmortgageProperty(s, { player: 0, property: 1 });
  assert.equal(redeemed.titles[1].mortgaged, false);
  assert.equal(redeemed.players[0].cash, 1497, "赎回支付 30 + 10% 向上取整 = 33");
  assert.equal(redeemed.bank.houses, 32);
  expectError(function () { R.unmortgageProperty(redeemed, { player: 0, property: 1 }); }, "NOT_MORTGAGED");

  // 带建筑的本组地产不可抵押
  let built = fresh(2, function (x) { own(x, 0, 1, 1); own(x, 0, 3, 0); });
  expectError(function () { R.mortgageProperty(built, { player: 0, property: 1 }); }, "HAS_BUILDINGS");
  expectError(function () { R.mortgageProperty(built, { player: 0, property: 3 }); }, "GROUP_HAS_BUILDINGS");

  // 利息向上取整：公用事业 75 → 83；车站 100 → 110；棕色 30 → 33
  assert.equal(R.getUnmortgageCost(fresh(2), 12), 83);
  assert.equal(R.getUnmortgageCost(fresh(2), 28), 83);
  assert.equal(R.getUnmortgageCost(fresh(2), 5), 110);
  assert.equal(R.getUnmortgageCost(fresh(2), 1), 33);
  assert.equal(R.getUnmortgageCost(fresh(2), 39), 220);

  // 赎回现金不足
  let poor = fresh(2, function (x) { own(x, 0, 1, 0, true); x.players[0].cash = 32; });
  expectError(function () { R.unmortgageProperty(poor, { player: 0, property: 1 }); }, "INSUFFICIENT_CASH", /33/);
  assert.equal(R.canUnmortgageProperty(poor, 0, 1).ok, false);
  poor.players[0].cash = 33;
  const zero = R.unmortgageProperty(poor, { player: 0, property: 1 });
  assert.equal(zero.players[0].cash, 0);
  assert.equal(zero.titles[1].mortgaged, false);

  // 校验：不是自己的、不是可抵押地产、错误阶段
  let other = fresh(2, function (x) { own(x, 1, 1); });
  expectError(function () { R.mortgageProperty(other, { player: 0, property: 1 }); }, "NOT_OWNER");
  expectError(function () { R.mortgageProperty(other, { player: 0, property: 0 }); }, "NOT_PROPERTY");
  let phase = fresh(2, function (x) { own(x, 0, 1); x.phase = "await_purchase"; });
  expectError(function () { R.mortgageProperty(phase, { player: 0, property: 1 }); }, "BAD_PHASE");
});

// ---------------------------------------------------------------------------
test("交易：现金+地产交换、接受/拒绝/取消、仅当前玩家发起、目标确认与阶段锁定", () => {
  let s = fresh(2, function (x) { own(x, 0, 1); own(x, 1, 3); });
  const proposed = R.proposeTrade(s, {
    from: 0, to: 1, offerCash: 50, offerProperties: [1], requestCash: 20, requestProperties: [3]
  });
  assert.equal(proposed.phase, "await_roll", "交易不改变阶段");
  assert.ok(proposed.trade);
  assert.equal(proposed.trade.from, 0);
  assert.equal(proposed.trade.to, 1);
  assert.deepEqual(proposed.trade.offerProperties, [1]);
  assert.deepEqual(proposed.trade.requestProperties, [3]);
  assert.equal(s.trade, null, "旧状态不变");

  // 密封交易期间除接受/拒绝/撤回外全部锁定
  expectError(function () { roll(proposed, 1, 2); }, "TRADE_PENDING");
  expectError(function () { R.endTurn(proposed, { player: 0 }); }, "TRADE_PENDING");
  expectError(function () { R.proposeTrade(proposed, { from: 0, to: 1, offerCash: 1 }); }, "TRADE_PENDING");
  expectError(function () { R.resign(proposed, { player: 0 }); }, "TRADE_PENDING");
  expectError(function () { R.acceptTrade(proposed, { player: 0 }); }, "NOT_TRADE_RECIPIENT");
  expectError(function () { R.rejectTrade(proposed, { player: 0 }); }, "NOT_TRADE_RECIPIENT");
  expectError(function () { R.cancelTrade(proposed, { player: 1 }); }, "NOT_TRADE_OWNER");

  const accepted = R.acceptTrade(proposed, { player: 1 });
  assert.equal(accepted.trade, null);
  assert.equal(accepted.phase, "await_roll");
  assert.equal(accepted.titles[1].owner, 1);
  assert.equal(accepted.titles[3].owner, 0);
  assert.equal(accepted.players[0].cash, 1470, "甲 -50 +20");
  assert.equal(accepted.players[1].cash, 1530, "乙 -20 +50");
  assert.equal(proposed.trade.from, 0, "接受交易不修改旧状态");
  assert.equal(proposed.titles[1].owner, 0);
  assert.equal(proposed.titles[3].owner, 1);

  // 拒绝：目标拒绝，双方资产不变
  const rejectBase = R.proposeTrade(s, { from: 0, to: 1, offerCash: 50, offerProperties: [1], requestCash: 20, requestProperties: [3] });
  const rejected = R.rejectTrade(rejectBase, { player: 1 });
  assert.equal(rejected.trade, null);
  assert.equal(rejected.titles[1].owner, 0);
  assert.equal(rejected.titles[3].owner, 1);
  assert.equal(rejected.players[0].cash, 1500);
  assert.equal(rejected.players[1].cash, 1500);
  assert.match(rejected.log[rejected.log.length - 1].text, /拒绝/);

  // 撤回：发起方可撤回
  const cancelBase = R.proposeTrade(s, { from: 0, to: 1, offerCash: 10 });
  expectError(function () { R.cancelTrade(cancelBase, { player: 1 }); }, "NOT_TRADE_OWNER");
  const cancelled = R.cancelTrade(cancelBase, { player: 0 });
  assert.equal(cancelled.trade, null);
  assert.equal(cancelled.phase, "await_roll");

  // 接受后可以继续正常掷骰：3 号栗子弄现在归甲，落到自己的地不用付租
  const afterBuy = R.acceptTrade(proposed, { player: 1 });
  const rolled = roll(afterBuy, 1, 2);
  assert.equal(rolled.phase, "await_end");
  assert.equal(rolled.pending, null);
  assert.match(rolled.log[rolled.log.length - 1].text, /回到自己的/);
});

test("交易校验：发起者/对象、空交易、非法现金、产权、带建筑色组、现金不足与阶段", () => {
  let s = fresh(2, function (x) { own(x, 0, 1); own(x, 1, 3); });
  expectError(function () { R.proposeTrade(s, { from: 1, to: 0, requestCash: 1 }); }, "NOT_YOUR_TURN");
  expectError(function () { R.proposeTrade(s, { from: 0, to: 9, offerCash: 1 }); }, "BAD_ACTOR");
  expectError(function () { R.proposeTrade(s, { from: 0, to: 0, offerCash: 1 }); }, "BAD_TRADE", /自己/);
  expectError(function () { R.proposeTrade(s, { from: 0, to: 1 }); }, "BAD_TRADE", /至少需要一项/);
  expectError(function () { R.proposeTrade(s, { from: 0, to: 1, offerCash: -5 }); }, "BAD_TRADE", /正整数/);
  expectError(function () { R.proposeTrade(s, { from: 0, to: 1, offerCash: 1.5 }); }, "BAD_TRADE");
  expectError(function () { R.proposeTrade(s, { from: 0, to: 1, offerProperties: [1, 1] }); }, "BAD_TRADE", /重复/);
  expectError(function () { R.proposeTrade(s, { from: 0, to: 1, offerProperties: [1], requestProperties: [1] }); }, "BAD_TRADE", /两侧|重复/);
  expectError(function () { R.proposeTrade(s, { from: 0, to: 1, offerProperties: [3], requestCash: 1 }); }, "TRADE_PROPERTY");
  expectError(function () { R.proposeTrade(s, { from: 0, to: 1, offerProperties: [1], requestProperties: [3], requestCash: 1600 }); }, "INSUFFICIENT_CASH");
  expectError(function () { R.proposeTrade(s, { from: 0, to: 1, offerCash: 1600, requestCash: 1 }); }, "INSUFFICIENT_CASH");

  // 带建筑色组不能交易（即使交易的是没盖房的那块）
  let built = fresh(2, function (x) { own(x, 0, 1, 1); own(x, 0, 3, 0); own(x, 1, 6); });
  expectError(function () { R.proposeTrade(built, { from: 0, to: 1, offerProperties: [3], requestCash: 10 }); }, "TRADE_PROPERTY", /色组有建筑/);
  expectError(function () { R.proposeTrade(built, { from: 0, to: 1, offerProperties: [1], requestCash: 10 }); }, "TRADE_PROPERTY", /色组有建筑/);

  // 待购买期不能发起交易
  let pending = fresh(2);
  pending = roll(pending, 1, 2);
  expectError(function () { R.proposeTrade(pending, { from: 0, to: 1, offerCash: 10 }); }, "BAD_PHASE");

  // 欠款期不能发起交易
  let debt = fresh(2, function (x) {
    own(x, 0, 1); x.phase = "await_debt";
    x.pending = { type: "debt", debtor: 0, creditor: null, amount: 50, reason: "测试", context: null };
  });
  expectError(function () { R.proposeTrade(debt, { from: 0, to: 1, offerCash: 10 }); }, "BAD_PHASE");

  // await_end 可以发起交易（当前玩家在掷骰前或行动后）
  let end = fresh(2, function (x) { own(x, 0, 1); x.phase = "await_end"; own(x, 1, 3); });
  const e = R.proposeTrade(end, { from: 0, to: 1, offerProperties: [1], requestProperties: [3] });
  assert.equal(e.phase, "await_end");
  const accepted = R.acceptTrade(e, { player: 1 });
  assert.equal(accepted.phase, "await_end");
  assert.equal(accepted.titles[1].owner, 1);
  assert.equal(accepted.titles[3].owner, 0);

  // 没有待确认交易时的拒绝/接受/撤回报错
  expectError(function () { R.acceptTrade(s, { player: 1 }); }, "NO_TRADE");
  expectError(function () { R.rejectTrade(s, { player: 1 }); }, "NO_TRADE");
  expectError(function () { R.cancelTrade(s, { player: 0 }); }, "NO_TRADE");
});

test("交易抵押地产：接收方成交时立刻支付 10% 过户利息；付不起则拒绝；可正常转移", () => {
  // 甲把抵押中的可可巷（抵押金 30，利息 3）给乙，换乙的栗子弄；乙现金足够
  let s = fresh(2, function (x) { own(x, 0, 1, 0, true); own(x, 1, 3); });
  const proposed = R.proposeTrade(s, { from: 0, to: 1, offerProperties: [1], requestProperties: [3] });
  assert.equal(proposed.trade.interestTo, 3);
  const accepted = R.acceptTrade(proposed, { player: 1 });
  assert.equal(accepted.titles[1].owner, 1);
  assert.equal(accepted.titles[1].mortgaged, true, "抵押状态保留");
  assert.equal(accepted.titles[3].owner, 0);
  assert.equal(accepted.players[1].cash, 1497, "乙支付 3 星屑币过户利息");
  assert.equal(accepted.players[0].cash, 1500);
  assert.match(accepted.log.map(function (l) { return l.text; }).join(" "), /过户利息 3/);

  // 乙现金不足以支付过户利息 → 提议阶段拒绝
  let poor = fresh(2, function (x) { own(x, 0, 1, 0, true); own(x, 1, 3); x.players[1].cash = 2; });
  expectError(function () { R.proposeTrade(poor, { from: 0, to: 1, offerProperties: [1], requestProperties: [3] }); }, "INSUFFICIENT_CASH", /过户利息 3/);

  // 两边的抵押地产都计算：甲收乙的抵押栗子弄 → 甲付 3；乙收甲抵押可可巷 → 乙付 3
  let both = fresh(2, function (x) { own(x, 0, 1, 0, true); own(x, 1, 3, 0, true); x.players[0].cash = 100; x.players[1].cash = 100; });
  const bp = R.proposeTrade(both, { from: 0, to: 1, offerProperties: [1], requestProperties: [3] });
  assert.equal(bp.trade.interestFrom, 3);
  assert.equal(bp.trade.interestTo, 3);
  const ba = R.acceptTrade(bp, { player: 1 });
  assert.equal(ba.players[0].cash, 97);
  assert.equal(ba.players[1].cash, 97);
});

// ---------------------------------------------------------------------------
test("机会签：移动/发钱/坐牢/后退/通行证/最近公用事业/最近车站/修缮/欠款/重洗", () => {
  // c07 星屑分红：+50，牌进弃牌堆
  let s = roll(chanceState("c07"), 1, 2);
  assert.equal(s.players[0].position, 7);
  assert.equal(s.phase, "await_end");
  assert.equal(s.players[0].cash, 1550);
  assert.equal(s.lastCard.kind, "chance");
  assert.equal(s.lastCard.id, "c07");
  assert.ok(s.decks.chance.discard.includes("c07"));
  assert.equal(s.decks.chance.draw.length, 15);
  assert.ok(!s.decks.chance.draw.includes("c07"));

  // c01 星轨直达：走到起点并领 200（跨过起点）
  s = roll(chanceState("c01"), 1, 2);
  assert.equal(s.players[0].position, 0);
  assert.equal(s.players[0].cash, 1700);
  assert.equal(s.phase, "await_end");
  assert.equal(s.lastCard.id, "c01");

  // c09 回头的星屑：从 7 后退 3 到 4（所得税 200），无起点薪水
  s = roll(chanceState("c09"), 1, 2);
  assert.equal(s.players[0].position, 4);
  assert.equal(s.players[0].cash, 1300);
  assert.equal(s.phase, "await_end");
  assert.equal(s.lastCard.id, "c09");

  // c10 违规折纸：直接进看守所，不经过起点、不领薪
  s = roll(chanceState("c10"), 1, 2);
  assert.equal(s.players[0].position, 10);
  assert.equal(s.players[0].inJail, true);
  assert.equal(s.players[0].cash, 1500);
  assert.equal(s.extraRoll, false);
  assert.equal(s.phase, "await_end");
  assert.equal(s.lastCard.id, "c10");

  // c08 软陶通行证：进手牌、不弃掉；可在入狱时使用并回到弃牌堆
  s = roll(chanceState("c08"), 1, 2);
  assert.equal(s.players[0].jailCards.length, 1);
  assert.deepEqual(s.players[0].jailCards[0], { deck: "chance", id: "c08" });
  assert.ok(!s.decks.chance.discard.includes("c08"));
  assert.equal(s.phase, "await_end");
  let use = copy(s);
  use.players[0].position = 10;
  use.players[0].inJail = true;
  use.players[0].jailTurns = 1;
  use.phase = "await_roll";
  use.turn = 0;
  use.extraRoll = false;
  const used = R.useJailCard(use, { player: 0 });
  assert.equal(used.players[0].inJail, false);
  assert.equal(used.players[0].jailTurns, 0);
  assert.deepEqual(used.players[0].jailCards, []);
  assert.ok(used.decks.chance.discard.includes("c08"));
  assert.equal(used.phase, "await_roll");
  expectError(function () { R.useJailCard(normalNoJail(), { player: 0 }); }, "NO_JAIL_CARD");

  // c04 星能补给：到最近公用事业 12；归乙且只有一座 → 10 倍（本次骰点 3）= 30
  s = roll(chanceState("c04", function (x) { own(x, 1, 12); }), 1, 2);
  assert.equal(s.players[0].position, 12);
  assert.equal(s.phase, "await_end");
  assert.equal(s.players[0].cash, 1470);
  assert.equal(s.players[1].cash, 1530);
  assert.equal(s.lastCard.id, "c04");
  // 最近公用事业无主 → 待购买
  let freeUtil = roll(chanceState("c04"), 1, 2);
  assert.equal(freeUtil.players[0].position, 12);
  assert.equal(freeUtil.phase, "await_purchase");
  assert.equal(freeUtil.pending.property, 12);
  assert.equal(freeUtil.players[0].cash, 1500);

  // c05 云上站的列车：最近车站 15；乙拥有 5、15 两站 → 50 双倍 = 100
  s = roll(chanceState("c05", function (x) { own(x, 1, 5); own(x, 1, 15); }), 1, 2);
  assert.equal(s.players[0].position, 15);
  assert.equal(s.phase, "await_end");
  assert.equal(s.players[0].cash, 1400);
  assert.equal(s.players[1].cash, 1600);
  assert.equal(s.lastCard.id, "c05");

  // c11 软陶工坊修缮：2 栋房 ×25 + 1 旅馆 ×100 = 150
  s = roll(chanceState("c11", function (x) {
    own(x, 0, 1, 2); own(x, 0, 3, 5);
    x.bank.houses = 26; x.bank.hotels = 11;
  }), 1, 2);
  assert.equal(s.players[0].position, 7);
  assert.equal(s.phase, "await_end");
  assert.equal(s.players[0].cash, 1350);
  assert.equal(s.lastCard.id, "c11");

  // c12 流星税：支付 15；现金不足 → 进入 await_debt 且不自动扣款
  s = roll(chanceState("c12", function (x) { x.players[0].cash = 10; }), 1, 2);
  assert.equal(s.phase, "await_debt");
  assert.deepEqual({ type: s.pending.type, debtor: s.pending.debtor, creditor: s.pending.creditor, amount: s.pending.amount }, { type: "debt", debtor: 0, creditor: null, amount: 15 });
  assert.equal(s.players[0].cash, 10);
  assert.equal(s.players[0].position, 7);
  assert.equal(s.lastCard.id, "c12");
  expectError(function () { R.payDebt(s, { player: 0 }); }, "INSUFFICIENT_CASH");

  // 牌堆抽空后把弃牌堆洗回 draw 再抽；c16 领取 25
  let reshuffle = chanceState("c16", function (x) {
    x.decks.chance.draw = [];
    x.decks.chance.discard = ["c16"];
  });
  const rs = roll(reshuffle, 1, 2);
  assert.equal(rs.lastCard.id, "c16");
  assert.equal(rs.players[0].cash, 1525);
  assert.equal(rs.phase, "await_end");
  assert.equal(rs.decks.chance.draw.length, 0);
  assert.deepEqual(rs.decks.chance.discard, ["c16"]);
  assert.match(rs.log.map(function (l) { return l.text; }).join(" "), /弃牌堆洗回牌堆/);
});
function normalNoJail() {
  return fresh(2, function (x) {
    x.players[0].inJail = true;
    x.players[0].jailCards = [];
  });
}

test("命运签：领取/支付/入狱/通行证/卡牌进弃牌堆", () => {
  // f02 陶土银行算错账：+200
  let s = roll(fateState("f02"), 1, 2);
  assert.equal(s.players[0].position, 17);
  assert.equal(s.phase, "await_end");
  assert.equal(s.players[0].cash, 1700);
  assert.equal(s.lastCard.kind, "fate");
  assert.equal(s.lastCard.id, "f02");
  assert.ok(s.decks.fate.discard.includes("f02"));
  assert.equal(s.decks.fate.draw.length, 15);

  // f03 诊所挂号单：-50
  s = roll(fateState("f03"), 1, 2);
  assert.equal(s.players[0].cash, 1450);
  assert.equal(s.phase, "await_end");

  // f06 折纸越界：入狱
  s = roll(fateState("f06"), 1, 2);
  assert.equal(s.players[0].position, 10);
  assert.equal(s.players[0].inJail, true);
  assert.equal(s.players[0].cash, 1500);
  assert.equal(s.extraRoll, false);
  assert.equal(s.phase, "await_end");
  assert.equal(s.lastCard.id, "f06");

  // f05 软陶通行证：保留在手牌，不进入弃牌堆
  s = roll(fateState("f05"), 1, 2);
  assert.equal(s.players[0].jailCards.length, 1);
  assert.deepEqual(s.players[0].jailCards[0], { deck: "fate", id: "f05" });
  assert.ok(!s.decks.fate.discard.includes("f05"));
  assert.equal(s.decks.fate.draw.length, 15);

  // f13 街区修缮：每栋房 40、每家旅馆 115；1 栋房 + 1 旅馆 = 155
  s = roll(fateState("f13", function (x) {
    own(x, 0, 1, 1); own(x, 0, 3, 5);
    x.bank.houses = 27; x.bank.hotels = 11;
  }), 1, 2);
  assert.equal(s.players[0].cash, 1345);
  assert.equal(s.phase, "await_end");
});

// ---------------------------------------------------------------------------
test("看守所：掷双数出狱但不再额外掷、未出双数留所、第三次失败自动缴费移动、保释与通行证", () => {
  // 双数：10 + 1 + 1 = 12（公用事业，无主）；出狱、不额外掷、无三双计数
  let s = jailed();
  s = roll(s, 1, 1);
  assert.equal(s.players[0].position, 12);
  assert.equal(s.players[0].inJail, false);
  assert.equal(s.players[0].jailTurns, 0);
  assert.equal(s.extraRoll, false);
  assert.equal(s.dice.isDouble, true);
  assert.equal(s.dice.doublesCount, 0);
  assert.equal(s.phase, "await_purchase");
  assert.equal(s.pending.property, 12);
  s = R.buyProperty(s, { player: 0 });
  assert.equal(s.phase, "await_end", "看守所掷双数出狱后，买地也不获得额外掷骰");

  // 未出双数：留在原处、jailTurns +1、阶段 await_end
  let fail = jailed();
  fail = roll(fail, 1, 2);
  assert.equal(fail.players[0].position, 10);
  assert.equal(fail.players[0].inJail, true);
  assert.equal(fail.players[0].jailTurns, 1);
  assert.equal(fail.extraRoll, false);
  assert.equal(fail.phase, "await_end");
  assert.equal(fail.players[0].cash, 1500);

  // 第三次失败：交 50 后按本次点数 3 移动（10 → 13 软糖街），不再留所
  let third = jailed(function (x) { x.players[0].jailTurns = 2; });
  third = roll(third, 1, 2);
  assert.equal(third.players[0].position, 13);
  assert.equal(third.players[0].inJail, false);
  assert.equal(third.players[0].jailTurns, 0);
  assert.equal(third.players[0].cash, 1450);
  assert.equal(third.phase, "await_purchase");
  assert.equal(third.pending.property, 13);
  assert.equal(third.extraRoll, false);

  // 第三次失败但现金不足：进入 await_debt；抵押筹钱后 payDebt 继续移动
  let debt = jailed(function (x) {
    x.players[0].jailTurns = 2;
    x.players[0].cash = 10;
    own(x, 0, 39); // 银河广场，抵押可得 200
  });
  debt = roll(debt, 1, 2);
  assert.equal(debt.phase, "await_debt");
  assert.equal(debt.pending.amount, 50);
  assert.equal(debt.pending.creditor, null);
  assert.equal(debt.pending.context.kind, "jailThirdFail");
  assert.equal(debt.pending.context.moveTotal, 3);
  assert.equal(debt.players[0].inJail, true);
  assert.equal(debt.players[0].cash, 10);
  expectError(function () { R.payDebt(debt, { player: 0 }); }, "INSUFFICIENT_CASH", /还差 40/);
  debt = R.mortgageProperty(debt, { player: 0, property: 39 });
  assert.equal(debt.players[0].cash, 210);
  const paid = R.payDebt(debt, { player: 0 });
  assert.equal(paid.players[0].cash, 160);
  assert.equal(paid.players[0].inJail, false);
  assert.equal(paid.players[0].jailTurns, 0);
  assert.equal(paid.players[0].position, 13);
  assert.equal(paid.phase, "await_purchase");
  assert.equal(paid.pending.property, 13);
  assert.equal(paid.extraRoll, false);

  // 主动交保释金：现金 1500 → 1450；之后正常掷骰，双数可额外掷骰（不再受看守所双数限制）
  let bail = jailed();
  bail = R.payJailBail(bail, { player: 0 });
  assert.equal(bail.players[0].cash, 1450);
  assert.equal(bail.players[0].inJail, false);
  assert.equal(bail.phase, "await_roll");
  bail = roll(bail, 1, 1);
  assert.equal(bail.players[0].position, 12);
  assert.equal(bail.phase, "await_purchase");
  assert.equal(bail.extraRoll, true);
  assert.equal(bail.dice.doublesCount, 1);
  bail = R.buyProperty(bail, { player: 0 });
  assert.equal(bail.phase, "await_roll", "保释后掷出双数，买地后仍可再掷");

  // 保释金不足、已经出狱不能再交保、没有通行证
  let poor = jailed(function (x) { x.players[0].cash = 10; });
  expectError(function () { R.payJailBail(poor, { player: 0 }); }, "INSUFFICIENT_CASH");
  expectError(function () { R.payJailBail(fresh(2), { player: 0 }); }, "NOT_IN_JAIL");
  expectError(function () { R.useJailCard(jailed(), { player: 0 }); }, "NO_JAIL_CARD");
  expectError(function () { R.useJailCard(fresh(2), { player: 0 }); }, "NOT_IN_JAIL");
  let ended = jailed(function (x) { x.phase = "await_end"; });
  expectError(function () { R.payJailBail(ended, { player: 0 }); }, "BAD_PHASE");
});

// ---------------------------------------------------------------------------
test("欠款与筹款：现金不足进入 await_debt、可卖房/抵押、payDebt 后回到正常结算", () => {
  let s = fresh(2, function (x) {
    x.players[0].cash = 2;
    own(x, 0, 1); // 未成套，不产生双倍
    own(x, 1, 3);
  });
  s = roll(s, 1, 2); // 落 3 号栗子弄，租金 4，现金 2 不足
  assert.equal(s.phase, "await_debt");
  assert.equal(s.pending.type, "debt");
  assert.equal(s.pending.debtor, 0);
  assert.equal(s.pending.creditor, 1);
  assert.equal(s.pending.amount, 4);
  assert.match(s.pending.reason, /租金/);
  assert.equal(s.players[0].cash, 2, "欠款时不自动扣现金");
  assert.equal(s.players[1].cash, 1500);
  expectError(function () { R.payDebt(s, { player: 0 }); }, "INSUFFICIENT_CASH", /还差 2/);
  expectError(function () { roll(s, 1, 2); }, "BAD_PHASE");
  expectError(function () { R.endTurn(s, { player: 0 }); }, "BAD_PHASE");
  expectError(function () { R.buyProperty(s, { player: 0 }); }, "BAD_PHASE");
  expectError(function () { R.declinePurchase(s, { player: 0 }); }, "BAD_PHASE");

  const mortgaged = R.mortgageProperty(s, { player: 0, property: 1 });
  assert.equal(mortgaged.players[0].cash, 32);
  assert.equal(mortgaged.phase, "await_debt");
  assert.equal(mortgaged.titles[1].mortgaged, true);
  const paid = R.payDebt(mortgaged, { player: 0 });
  assert.equal(paid.players[0].cash, 28);
  assert.equal(paid.players[1].cash, 1504);
  assert.equal(paid.pending, null);
  assert.equal(paid.phase, "await_end");
  // 原始状态未被篡改
  assert.equal(s.players[0].cash, 2);
  assert.equal(s.titles[1].mortgaged, false);

  // 欠款时用卖房而不是抵押筹款也可以
  let sellCase = fresh(2, function (x) {
    x.players[0].cash = 2;
    own(x, 0, 1, 1); own(x, 0, 3, 0);
    own(x, 1, 6); own(x, 1, 8); own(x, 1, 9); // 浅蓝成套，落 6 租金 12
    x.players[0].position = 3;
  });
  sellCase = roll(sellCase, 1, 2); // 3 + 3 = 6
  assert.equal(sellCase.phase, "await_debt");
  assert.equal(sellCase.pending.amount, 12);
  const sold = R.sellBuilding(sellCase, { player: 0, property: 1 });
  assert.equal(sold.players[0].cash, 27);
  assert.equal(sold.titles[1].houses, 0);
  const paid2 = R.payDebt(sold, { player: 0 });
  assert.equal(paid2.players[0].cash, 15);
  assert.equal(paid2.phase, "await_end");
});

test("破产淘汰：欠债时宣布破产；资产归债主（含拍卖式半价卖房）/直接回收给银行；最后存活者获胜", () => {
  // 3 人局：甲欠乙 4，宣布破产 → 建筑半价卖回银行、现金归乙、地产归乙；甲淘汰，轮到乙
  let s = fresh(3, function (x) {
    x.players[0].cash = 2;
    own(x, 0, 1, 1); // 1 栋房，强制半价 = 25
    own(x, 1, 3, 0);
    x.bank.houses = 31;
  });
  s = roll(s, 1, 2);
  assert.equal(s.phase, "await_debt");
  assert.equal(s.pending.creditor, 1);
  const bk = R.declareBankruptcy(s, { player: 0 });
  assert.equal(bk.players[0].bankrupt, true);
  assert.equal(bk.players[0].cash, 0);
  assert.equal(bk.players[0].inJail, false);
  assert.deepEqual(bk.bankruptOrder, [0]);
  assert.equal(bk.titles[1].owner, 1);
  assert.equal(bk.titles[1].houses, 0);
  assert.equal(bk.titles[3].owner, 1);
  assert.equal(bk.players[1].cash, 1527, "乙收到甲剩余 2 现金 + 房屋半价 25");
  assert.equal(bk.bank.houses, 32, "1 栋房回库");
  assert.equal(bk.phase, "await_roll");
  assert.equal(bk.turn, 1);
  assert.equal(bk.turnNumber, 2);
  assert.equal(bk.pending, null);
  assert.equal(s.players[0].bankrupt, false, "旧状态未修改");
  assert.equal(s.players[1].cash, 1500);

  // 2 人局：甲欠银行 200 税，宣布破产 → 建筑/地产直接回银行（不拍卖），乙自动获胜
  let bank = fresh(2, function (x) {
    x.players[0].cash = 10;
    x.players[0].position = 1;
    own(x, 0, 1, 2);
    x.bank.houses = 30;
  });
  bank = roll(bank, 1, 2); // 1 + 3 = 4 所得税 200
  assert.equal(bank.phase, "await_debt");
  assert.equal(bank.pending.creditor, null);
  assert.equal(bank.pending.amount, 200);
  const bankBk = R.declareBankruptcy(bank, { player: 0 });
  assert.equal(bankBk.phase, "game_over");
  assert.equal(bankBk.winnerId, 1);
  assert.equal(bankBk.players[0].bankrupt, true);
  assert.equal(bankBk.players[0].cash, 0);
  assert.equal(bankBk.titles[1].owner, null);
  assert.equal(bankBk.titles[1].houses, 0);
  assert.equal(bankBk.titles[1].mortgaged, false);
  assert.equal(bankBk.bank.houses, 32, "2 栋房回库");
  assert.equal(bankBk.players[1].cash, 1500, "欠银行时债主不获额外现金");
  expectError(function () { R.endTurn(bankBk, { player: 0 }); }, "GAME_OVER");
  const safe = R.tryApplyAction(bankBk, { type: "endTurn", player: 0 });
  assert.equal(safe.ok, false);
  assert.equal(safe.error.code, "GAME_OVER");

  // 欠银行但 3 人局：淘汰后继续，下一位行动
  let bank3 = fresh(3, function (x) {
    x.players[0].cash = 10; x.players[0].position = 1;
    own(x, 0, 1, 2); x.bank.houses = 30;
  });
  bank3 = roll(bank3, 1, 2);
  const bank3Bk = R.declareBankruptcy(bank3, { player: 0 });
  assert.equal(bank3Bk.phase, "await_roll");
  assert.equal(bank3Bk.winnerId, null);
  assert.equal(bank3Bk.turn, 1);
  assert.deepEqual(bank3Bk.bankruptOrder, [0]);

  // 抵押地产归债主：债主现金足够 → 支付 10% 过户利息并接收押品
  let mort = fresh(2, function (x) {
    x.players[0].cash = 2;
    own(x, 0, 1, 0, true); // 可可巷已抵押，利息 3
    own(x, 1, 3, 0); // 栗子弄，基础租金 4
  });
  mort = roll(mort, 1, 2);
  assert.equal(mort.phase, "await_debt");
  const mortBk = R.declareBankruptcy(mort, { player: 0 });
  assert.equal(mortBk.phase, "game_over");
  assert.equal(mortBk.winnerId, 1);
  assert.equal(mortBk.titles[1].owner, 1);
  assert.equal(mortBk.titles[1].mortgaged, true);
  assert.equal(mortBk.players[1].cash, 1499, "乙收甲 2 现金后付 3 利息");
  assert.equal(mortBk.players[1].cash, 1499);

  // 抵押地产归债主但债主付不起过户利息 → 押品由银行直接收回并解除抵押
  let brokeCreditor = fresh(2, function (x) {
    x.players[0].cash = 2;
    x.players[1].cash = 0;
    own(x, 0, 1, 0, true);
    own(x, 1, 3, 0);
  });
  brokeCreditor = roll(brokeCreditor, 1, 2);
  const bcBk = R.declareBankruptcy(brokeCreditor, { player: 0 });
  assert.equal(bcBk.titles[1].owner, null);
  assert.equal(bcBk.titles[1].mortgaged, false);
  assert.equal(bcBk.players[1].cash, 2);
  assert.equal(bcBk.phase, "game_over");
  assert.equal(bcBk.winnerId, 1);

  // 认输退出：2 人直接结束；3 人继续并由下一位行动
  let resign2 = fresh(2, function (x) { own(x, 0, 1); });
  const r2 = R.resign(resign2, { player: 0 });
  assert.equal(r2.phase, "game_over");
  assert.equal(r2.winnerId, 1);
  assert.equal(r2.players[0].bankrupt, true);
  assert.equal(r2.titles[1].owner, null);
  assert.equal(r2.players[0].cash, 0);
  let resign3 = fresh(3, function (x) { own(x, 0, 1); });
  const r3 = R.resign(resign3, { player: 0 });
  assert.equal(r3.phase, "await_roll");
  assert.equal(r3.turn, 1);
  assert.equal(r3.players[0].bankrupt, true);
  assert.equal(r3.titles[1].owner, null);
  const r3b = R.resign(r3, { player: 1 });
  assert.equal(r3b.phase, "game_over");
  assert.equal(r3b.winnerId, 2);
  assert.deepEqual(r3b.bankruptOrder, [0, 1]);
  expectError(function () { R.declareBankruptcy(fresh(2), { player: 0 }); }, "BAD_PHASE");
  expectError(function () { R.resign(fresh(2), { player: 1 }); }, "NOT_YOUR_TURN");
});

// ---------------------------------------------------------------------------
test("边界校验与可读错误：动作类型、阶段、行动者、无效入参、tryApplyAction", () => {
  let s = fresh(2);
  expectError(function () { R.applyAction(s, { type: "madeUpAction" }); }, "UNKNOWN_ACTION", /未知动作/);
  expectError(function () { R.applyAction(s, null); }, "BAD_ACTION");
  expectError(function () { R.applyAction(null, { type: "rollDice" }); }, "BAD_STATE");
  expectError(function () { R.applyAction({}, { type: "rollDice" }); }, "BAD_STATE");
  expectError(function () { R.applyAction(s, { type: "rollDice", player: 1 }, { rng: diceRng([1, 2]) }); }, "NOT_YOUR_TURN", /还没轮到/);
  expectError(function () { R.applyAction(s, { type: "rollDice", player: 99 }, { rng: diceRng([1, 2]) }); }, "BAD_ACTOR");
  expectError(function () { R.endTurn(s, { player: 0 }); }, "BAD_PHASE", /结束回合/);
  expectError(function () { R.buyProperty(s, { player: 0 }); }, "BAD_PHASE");
  expectError(function () { R.declinePurchase(s, { player: 0 }); }, "BAD_PHASE");
  expectError(function () { R.buildHouse(s, { player: 0, property: 1 }); }, "NOT_OWNER");
  expectError(function () { R.payDebt(s, { player: 0 }); }, "BAD_PHASE");
  expectError(function () { R.payJailBail(s, { player: 0 }); }, "NOT_IN_JAIL");
  expectError(function () { R.useJailCard(s, { player: 0 }); }, "NOT_IN_JAIL");
  expectError(function () { R.acceptTrade(s, { player: 1 }); }, "NO_TRADE");
  expectError(function () { R.auctionBid(s, { player: 0, amount: 10 }); }, "BAD_PHASE");
  expectError(function () { R.auctionPass(s, { player: 0 }); }, "BAD_PHASE");
  expectError(function () { R.rollDice(s, { rng: "not a function" }); }, "BAD_RNG");
  expectError(function () { R.unmortgageProperty(s, { player: 0, property: 1 }); }, "NOT_OWNER");
  const badPropCheck = R.canBuildHouse(s, 0, "x");
  assert.equal(badPropCheck.ok, false);
  assert.equal(badPropCheck.code, "BAD_PROPERTY");

  // tryApplyAction 不抛错，返回可读错误对象
  const failed = R.tryApplyAction(s, { type: "endTurn", player: 0 });
  assert.deepEqual(failed.ok, false);
  assert.equal(failed.error.code, "BAD_PHASE");
  assert.match(failed.error.message, /结束回合/);
  assert.equal(failed.state, undefined);
  const okResult = R.tryApplyAction(s, { type: "rollDice" }, { rng: diceRng([1, 2]) });
  assert.equal(okResult.ok, true);
  assert.equal(okResult.state.phase, "await_purchase");
  assert.equal(okResult.state.players[0].position, 3);
  assert.equal(okResult.error, undefined);

  // 非法输入不修改状态、不产生新字段
  const before = copy(s);
  const failed2 = R.tryApplyAction(s, { type: "auctionBid", player: 0, amount: 10 });
  assert.equal(failed2.ok, false);
  assert.deepEqual(s, before);
  // 空动作 / 非法行动者类型
  expectError(function () { R.applyAction(s, {}); }, "UNKNOWN_ACTION");
  expectError(function () { R.applyAction(s, { type: "rollDice", player: "0" }, { rng: diceRng([1, 2]) }); }, "BAD_ACTOR");
});

test("联机接口：applySeatAction 自动填行动者、座位不匹配报错、脱敏视图隐藏未抽牌堆顺序", () => {
  let s = fresh(2, function (x) { own(x, 0, 1); });
  const rolled = R.applySeatAction(s, 0, { type: "rollDice" }, { rng: diceRng([1, 2]) });
  assert.equal(rolled.players[0].position, 3);
  assert.equal(rolled.phase, "await_purchase");
  expectError(function () { R.applySeatAction(s, 1, { type: "rollDice" }, { rng: diceRng([1, 2]) }); }, "NOT_YOUR_TURN");
  expectError(function () { R.applySeatAction(s, 1, { type: "rollDice", player: 0 }, { rng: diceRng([1, 2]) }); }, "SEAT_MISMATCH");
  expectError(function () { R.applySeatAction(s, 9, { type: "rollDice" }); }, "BAD_SEAT");
  expectError(function () { R.applySeatAction(s, 0, null); }, "BAD_ACTION");
  const seatFail = R.tryApplySeatAction(s, 0, { type: "endTurn" });
  assert.equal(seatFail.ok, false);
  assert.equal(seatFail.error.code, "BAD_PHASE");
  assert.match(seatFail.error.message, /结束回合/);
  const seatOk = R.tryApplySeatAction(s, 0, { type: "rollDice" }, { rng: diceRng([1, 2]) });
  assert.equal(seatOk.ok, true);
  assert.equal(seatOk.state.phase, "await_purchase");

  // 交易：座位包装器填 from / player，目标接受也走同一入口
  let t = fresh(2, function (x) { own(x, 0, 1); own(x, 1, 3); });
  t = R.applySeatAction(t, 0, { type: "proposeTrade", to: 1, offerProperties: [1], requestProperties: [3] });
  assert.equal(t.trade.from, 0);
  assert.equal(t.trade.to, 1);
  expectError(function () { R.applySeatAction(t, 0, { type: "acceptTrade" }); }, "NOT_TRADE_RECIPIENT");
  expectError(function () { R.applySeatAction(t, 1, { type: "proposeTrade", from: 0, to: 1, offerCash: 1 }); }, "SEAT_MISMATCH");
  t = R.applySeatAction(t, 1, { type: "acceptTrade" });
  assert.equal(t.trade, null);
  assert.equal(t.titles[1].owner, 1);
  assert.equal(t.titles[3].owner, 0);

  // 脱敏视图：隐藏未抽牌堆顺序（draw → drawCount），保留弃牌公开，不修改原状态
  const originalDraw = s.decks.chance.draw.slice();
  const pub = R.getPublicView(s);
  assert.equal(pub.redacted, true);
  assert.equal(pub.viewerSeat, null);
  assert.equal(pub.decks.chance.draw, undefined);
  assert.equal(pub.decks.chance.drawCount, 16);
  assert.deepEqual(pub.decks.chance.discard, []);
  assert.equal(pub.decks.fate.draw, undefined);
  assert.equal(pub.decks.fate.drawCount, 16);
  assert.ok(!("draw" in pub.decks.chance));
  assert.deepEqual(s.decks.chance.draw, originalDraw, "脱敏不修改原状态");
  const seatView = R.getPlayerView(s, 1);
  assert.equal(seatView.redacted, true);
  assert.equal(seatView.viewerSeat, 1);
  assert.equal(seatView.decks.chance.drawCount, 16);
  assert.equal(hasFunction(pub), false);
  expectError(function () { R.getPlayerView(s, 9); }, "BAD_SEAT");
  expectError(function () { R.getPublicView(null); }, "BAD_STATE");

  // 公开动作白名单与常量
  assert.deepEqual(R.ACTIONS, ALL_ACTION_NAMES);
  assert.equal(R.ACTIONS.length, 19);
  assert.deepEqual(R.PHASES, ["await_roll", "await_purchase", "auction", "await_debt", "await_end", "game_over"]);
  assert.equal(R.AUCTION_INCREMENT, 10);
  assert.equal(R.MORTGAGE_INTEREST_RATE, 0.1);
  for (const name of ALL_ACTION_NAMES) assert.equal(typeof R[name], "function", "缺少动作包装器 " + name);
});
