// 运行：node --test --test-isolation=none games/test/game-registry.test.cjs
// 锁定第十轮统一注册表契约：13 款、3 分类（6/2/5）、模式/人数真实、本地榜 9、联机榜 4、可联机 8、名称唯一且为现役统一名；
// 并校验消费方（大厅/排行榜/上报/管理/玩家页）确实读取注册表、没有写死旧名单/旧名，report.js 的 limits/labels/units 与注册表一致。
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.join(__dirname, "..", "..");
const R = require("../game-registry.js");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const EXPECT_NAMES = {
  chess: "国际象棋", gomoku: "五子棋", go: "围棋", tictactoe: "井字棋（消失版）",
  xiangqi: "中国象棋", junqi: "军旗", airplane: "飞行棋", monopoly: "大富翁",
  "2048": "2048", snake: "贪吃蛇", fish: "大鱼吃小鱼", typing: "打字测试", guess: "猜数字"
};

test("注册表：13 款、id 唯一、分类 6/2/5、名称统一且无旧名", () => {
  const all = R.list();
  assert.equal(all.length, 13);
  assert.deepEqual(all.map((g) => g.id).sort(), Object.keys(EXPECT_NAMES).sort());
  assert.equal(R.gamesByCategory("board").length, 6);
  assert.equal(R.gamesByCategory("party").length, 2);
  assert.equal(R.gamesByCategory("casual").length, 5);
  assert.equal(new Set(all.map((g) => g.id)).size, 13);
  for (const g of all) {
    assert.equal(g.name, EXPECT_NAMES[g.id], g.id + " 展示名");
    for (const old of ["飞机棋", "捕鱼"]) assert.ok(!g.name.includes(old), g.id + " 旧名 " + old);
    const href = path.join(ROOT, g.href);
    assert.ok(fs.existsSync(href), g.id + " 页面存在 " + g.href);
    assert.ok(fs.existsSync(path.join(ROOT, g.icon.replace(/^\//, ""))), g.id + " 图标存在 " + g.icon);
    assert.ok(g.summary && g.summary.length > 0, g.id + " 简介");
    assert.ok(g.players, g.id + " 人数");
    assert.ok(R.categoryById(g.category), g.id + " 分类存在");
    // 每款只归一个主分类
    assert.equal(R.categories().filter((c) => c.id === g.category).length, 1);
  }
  assert.equal(new Set(all.map((g) => g.name)).size, 13, "展示名不能重复");
  // 分类顺序与名称
  assert.deepEqual(R.categories().map((c) => c.id), ["board", "party", "casual"]);
  assert.deepEqual(R.categories().map((c) => c.name), ["棋类对弈", "桌面聚会", "休闲单机"]);
  assert.deepEqual(R.gamesByCategory("board").map((g) => g.id), ["chess", "gomoku", "go", "tictactoe", "xiangqi", "junqi"]);
  assert.deepEqual(R.gamesByCategory("party").map((g) => g.id), ["airplane", "monopoly"]);
  assert.deepEqual(R.gamesByCategory("casual").map((g) => g.id), ["2048", "snake", "fish", "typing", "guess"]);
});

test("注册表：真实模式与人数（单机/本地多人/AI/联机）", () => {
  const modes = Object.fromEntries(R.list().map((g) => [g.id, g.modes.slice().sort()]));
  assert.deepEqual(modes.chess, ["ai", "local", "online"]);
  assert.deepEqual(modes.gomoku, ["ai", "local", "online"]);
  assert.deepEqual(modes.go, ["ai", "local", "online"]);
  assert.deepEqual(modes.tictactoe, ["ai", "local", "online"]);
  assert.deepEqual(modes.xiangqi, ["local", "online"]);
  assert.deepEqual(modes.junqi, ["local", "online"]);
  assert.deepEqual(modes.airplane, ["local", "online"]);
  assert.deepEqual(modes.monopoly, ["local", "online"]);
  for (const id of ["2048", "snake", "fish", "typing", "guess"]) assert.deepEqual(modes[id], ["single"]);
  // 模式文案映射
  assert.deepEqual(R.modeNames(["local", "ai", "online"]), ["本地多人", "AI", "联机"]);
  assert.equal(R.get("airplane").players, "2–4 人");
  assert.equal(R.get("monopoly").players, "2–8 人");
  // 可联机 8 款
  assert.deepEqual(R.onlineGames().map((g) => g.id).sort(), ["airplane", "chess", "go", "gomoku", "junqi", "monopoly", "tictactoe", "xiangqi"]);
  for (const g of R.list()) assert.equal(R.isOnline(g.id), !!g.online);
  // 可联机人数能力与服务端一致（不要乱标）
  assert.deepEqual(R.get("airplane").online, { minPlayers: 2, maxPlayers: 4 });
  assert.deepEqual(R.get("monopoly").online, { minPlayers: 2, maxPlayers: 8 });
  for (const id of ["chess", "gomoku", "go", "tictactoe", "xiangqi", "junqi"]) assert.deepEqual(R.get(id).online, { minPlayers: 2, maxPlayers: 2 });
});

test("注册表：榜单能力 —— 本地榜 9 款、联机胜场榜 4 款、其余 null（不造假榜）", () => {
  assert.deepEqual(R.localLeaderboardGames().map((g) => g.id).sort(), ["2048", "chess", "fish", "go", "gomoku", "guess", "snake", "tictactoe", "typing"]);
  assert.deepEqual(R.onlineLeaderboardGames().map((g) => g.id).sort(), ["chess", "go", "gomoku", "tictactoe"]);
  for (const g of R.list()) {
    const lb = g.leaderboard;
    assert.ok(lb && typeof lb === "object", g.id + " leaderboard 对象");
    const hasLocal = !!lb.local, hasOnline = !!(lb.online && lb.online.supported);
    assert.equal(R.hasLocalLeaderboard(g.id), hasLocal, g.id + " 本地榜能力");
    assert.equal(R.hasOnlineLeaderboard(g.id), hasOnline, g.id + " 联机榜能力");
    if (hasLocal) {
      assert.ok(["max", "min"].includes(lb.local.best), g.id + " best");
      assert.equal(typeof lb.local.unit, "string");
      assert.ok(Number.isInteger(lb.local.min) && Number.isInteger(lb.local.max) && lb.local.max > lb.local.min, g.id + " limits");
    }
    if (hasOnline) {
      assert.equal(lb.online.unit, "胜");
      assert.equal(lb.online.limit, 50);
    }
    if (["airplane", "monopoly", "junqi", "xiangqi"].includes(g.id)) {
      assert.equal(hasLocal, false, g.id + " 不接本地榜");
      assert.equal(hasOnline, false, g.id + " 不接联机榜");
    }
  }
  assert.equal(R.get("guess").leaderboard.local.best, "min", "猜数字次数越少越好");
  assert.equal(R.get("tictactoe").leaderboard.local.unit, "胜");
});

test("注册表：toJSON 深拷贝、修改副本不影响单例", () => {
  const j = R.toJSON();
  assert.equal(j.games.length, 13);
  assert.equal(j.categories.length, 3);
  j.games[0].name = "X";
  j.categories[0].name = "Y";
  assert.notEqual(R.get(j.games[0].id).name, "X");
  assert.notEqual(R.categories()[0].name, "Y");
});

test("消费方：大厅/排行榜/管理/玩家页都加载注册表，report.js 与注册表能力一致", () => {
  for (const rel of ["games.html", "games/ranking.html", "games/admin.html", "games/allplayers.html"]) {
    const t = read(rel);
    assert.match(t, /game-registry\.js/, rel + " 必须引用注册表");
    assert.match(t, /MMGameRegistry/, rel + " 必须读取 MMGameRegistry");
    // 这些旧展示名/旧写死名单不能再出现在现役页面（允许注释历史说明？这里从严：可见内容不允许）
    assert.ok(!/飞机棋/.test(t), rel + " 残留 飞机棋");
    assert.ok(!/捕鱼/.test(t), rel + " 残留 捕鱼");
  }
  const report = require("../report.js");
  for (const g of R.list()) {
    if (g.leaderboard.local) {
      assert.deepEqual(report.GAME_LIMITS[g.id], { min: g.leaderboard.local.min, max: g.leaderboard.local.max }, g.id + " report GAME_LIMITS");
      assert.equal(report.GAME_LABELS[g.id], g.name, g.id + " report GAME_LABELS");
      assert.equal(report.GAME_UNITS[g.id], g.leaderboard.local.unit, g.id + " report GAME_UNITS");
    } else {
      assert.equal(report.GAME_LIMITS[g.id], undefined, g.id + " 不应有本地榜 limits");
    }
  }
  assert.equal(Object.keys(report.GAME_LIMITS).length, 9);
  // 安全边界文件未被放宽：仍白名单 9 款与 goodScore
  const rules = read("firestore.rules");
  assert.match(rules, /function goodScore/);
  for (const id of R.localLeaderboardGames().map((g) => g.id)) assert.ok(rules.includes('"' + id + '"'), "firestore 白名单缺 " + id);
  // 新 4 款不能出现在 firestore 分数白名单（不硬接榜）
  for (const id of ["airplane", "monopoly", "junqi", "xiangqi"]) {
    assert.ok(!new RegExp('g in \\[[^\\]]*"' + id + '"').test(rules), "firestore 不应接 " + id);
  }
});
