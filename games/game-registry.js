/*
 * 文件：games/game-registry.js —— 小游戏唯一注册表（2026-12-29 第十轮）
 * 用途：13 款小游戏的显示名、入口、图标、简介、主分类、真实模式、人数与榜单能力（本地成绩榜/联机胜场榜）
 *       的唯一数据源。大厅（games.html）、排行榜（games/ranking.html）、上报（games/report.js）、
 *       管理/玩家页（games/admin.html、games/allplayers.html）与联机客户端（js/online-client.js）
 *       统一读取；以后加游戏 = 加页面/图标/在本文件登记（有榜则填能力并同步上报/管理/规则）。
 * 形式：UMD，无 DOM 依赖；浏览器暴露 window.MMGameRegistry，Node 可 require 供测试/构建脚本使用。
 * 约束：id、href、内部 game 键、接口字段、数据键、docId 一律保持不变；本文件只提供元数据，不写数据、
 *       不发请求、不做权限判断（firestore.rules 仍是安全边界）。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MMGameRegistry = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var VERSION = "1.0.0";

  /* 主分类：每款游戏只归一个主分类。order 决定大厅与排行榜的展示顺序。 */
  var CATEGORIES = [
    { id: "board", name: "棋类对弈", order: 1, summary: "轮流对弈的经典棋类，六款" },
    { id: "party", name: "桌面聚会", order: 2, summary: "多人轮流、掷骰与经营的桌面玩法，两款" },
    { id: "casual", name: "休闲单机", order: 3, summary: "随开随玩的单机小游戏，五款" }
  ];

  /* 模式：single=单机；local=本地同屏多人；ai=人机/AI；online=联机（游客/账号同一批房间）。 */
  var MODE_NAMES = { single: "单机", local: "本地多人", ai: "AI", online: "联机" };

  /*
   * 13 款游戏登记表。
   * leaderboard.local：本地成绩榜（Firestore scores）能力 {best, unit, min, max}；没有榜单写 null。
   *   best: "max" 越大越好 / "min" 越小越好；min/max 是 report.js 的 GAME_LIMITS 闭区间（与 firestore.rules 对齐）。
   * leaderboard.online：联机胜场榜（后端 /api/online/leaderboard）能力 {supported, unit, limit}；没有写 null。
   *   limit 是榜单最多返回条数；只记录真实账号服务端确认的胜场（单位固定“胜”），游客不上榜。
   * online：{minPlayers, maxPlayers} 表示支持联机；null 表示不支持。
   * 说明：飞行棋/大富翁/军旗/中国象棋目前没有任何榜单（本地/联机都 null），不造假榜。
   */
  var GAMES = [
    /* ---------- 棋类对弈 6 ---------- */
    {
      id: "chess", name: "国际象棋", href: "games/chess.html",
      icon: "/assets/icons/icon-game-chess.png", summary: "走子、将军，把对方的王将死",
      category: "board", order: 1, modes: ["local", "ai", "online"], players: "2 人",
      leaderboard: {
        local: { best: "max", unit: "连胜", min: 0, max: 1000000 },
        online: { supported: true, unit: "胜", limit: 50 }
      },
      online: { minPlayers: 2, maxPlayers: 2 }
    },
    {
      id: "gomoku", name: "五子棋", href: "games/gomoku.html",
      icon: "/assets/icons/icon-game-gomoku.png", summary: "轮流落子，先连成五颗的赢",
      category: "board", order: 2, modes: ["local", "ai", "online"], players: "2 人",
      leaderboard: {
        local: { best: "max", unit: "连胜", min: 0, max: 1000000 },
        online: { supported: true, unit: "胜", limit: 50 }
      },
      online: { minPlayers: 2, maxPlayers: 2 }
    },
    {
      id: "go", name: "围棋", href: "games/go/index.html",
      icon: "/assets/icons/icon-game-go.png", summary: "19×19 棋盘，和 AI 下一盘",
      category: "board", order: 3, modes: ["local", "ai", "online"], players: "2 人",
      leaderboard: {
        local: { best: "max", unit: "目", min: 0, max: 1000000 },
        online: { supported: true, unit: "胜", limit: 50 }
      },
      online: { minPlayers: 2, maxPlayers: 2 }
    },
    {
      id: "tictactoe", name: "井字棋（消失版）", href: "games/tictactoe.html",
      icon: "/assets/icons/icon-game-tictactoe.png", summary: "每人最多 3 颗，下第 4 颗时最早的消失",
      category: "board", order: 4, modes: ["local", "ai", "online"], players: "2 人",
      leaderboard: {
        local: { best: "max", unit: "胜", min: 0, max: 1000000 },
        online: { supported: true, unit: "胜", limit: 50 }
      },
      online: { minPlayers: 2, maxPlayers: 2 }
    },
    {
      id: "xiangqi", name: "中国象棋", href: "games/xiangqi.html",
      icon: "/assets/icons/icon-game-xiangqi.png", summary: "马腿象眼、炮翻山，将死对方帅/将",
      category: "board", order: 5, modes: ["local", "online"], players: "2 人",
      leaderboard: { local: null, online: null },
      online: { minPlayers: 2, maxPlayers: 2 }
    },
    {
      id: "junqi", name: "军旗", href: "games/junqi.html",
      icon: "/assets/icons/icon-game-junqi.png", summary: "经典二人陆战棋 · 暗棋",
      category: "board", order: 6, modes: ["local", "online"], players: "2 人",
      leaderboard: { local: null, online: null },
      online: { minPlayers: 2, maxPlayers: 2 }
    },

    /* ---------- 桌面聚会 2 ---------- */
    {
      id: "airplane", name: "飞行棋", href: "games/airplane.html",
      icon: "/assets/icons/icon-game-airplane.png", summary: "经典飞行棋 · 2–4 人",
      category: "party", order: 1, modes: ["local", "online"], players: "2–4 人",
      leaderboard: { local: null, online: null },
      online: { minPlayers: 2, maxPlayers: 4 }
    },
    {
      id: "monopoly", name: "大富翁", href: "games/monopoly.html",
      icon: "/assets/icons/icon-game-monopoly.png", summary: "经典地产经营 · 2–8 人",
      category: "party", order: 2, modes: ["local", "online"], players: "2–8 人",
      leaderboard: { local: null, online: null },
      online: { minPlayers: 2, maxPlayers: 8 }
    },

    /* ---------- 休闲单机 5 ---------- */
    {
      id: "2048", name: "2048", href: "games/2048.html",
      icon: "/assets/icons/icon-game-merge.png", summary: "相同数字撞在一起，凑到 2048",
      category: "casual", order: 1, modes: ["single"], players: "1 人",
      leaderboard: {
        local: { best: "max", unit: "分", min: 0, max: 10000000 },
        online: null
      },
      online: null
    },
    {
      id: "snake", name: "贪吃蛇", href: "games/snake.html",
      icon: "/assets/icons/icon-game-snake.png", summary: "吃果子变长，别撞墙，也别咬到自己",
      category: "casual", order: 2, modes: ["single"], players: "1 人",
      leaderboard: {
        local: { best: "max", unit: "分", min: 0, max: 400 },
        online: null
      },
      online: null
    },
    {
      id: "fish", name: "大鱼吃小鱼", href: "games/fish.html",
      icon: "/assets/icons/icon-game-fish.png", summary: "吃掉小鱼长大，躲避大鱼",
      category: "casual", order: 3, modes: ["single"], players: "1 人",
      leaderboard: {
        local: { best: "max", unit: "分", min: 0, max: 10000000 },
        online: null
      },
      online: null
    },
    {
      id: "typing", name: "打字测试", href: "games/typing.html",
      icon: "/assets/icons/icon-game-typing.png", summary: "一段话，看看一分钟能打多少",
      category: "casual", order: 4, modes: ["single"], players: "1 人",
      leaderboard: {
        local: { best: "max", unit: "字/分", min: 0, max: 3000 },
        online: null
      },
      online: null
    },
    {
      id: "guess", name: "猜数字", href: "games/guess.html",
      icon: "/assets/icons/icon-game-guess.png", summary: "猜一个 1~100 之间的数字",
      category: "casual", order: 5, modes: ["single"], players: "1 人",
      leaderboard: {
        local: { best: "min", unit: "次", min: 0, max: 100000 },
        online: null
      },
      online: null
    }
  ];

  function clone(v) {
    return v == null ? v : JSON.parse(JSON.stringify(v));
  }
  function categoryById(id) {
    for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].id === id) return CATEGORIES[i];
    return null;
  }
  function get(id) {
    for (var i = 0; i < GAMES.length; i++) if (GAMES[i].id === id) return GAMES[i];
    return null;
  }
  function list() {
    return GAMES.slice().sort(function (a, b) {
      var ca = categoryById(a.category), cb = categoryById(b.category);
      var oa = ca ? ca.order : 99, ob = cb ? cb.order : 99;
      if (oa !== ob) return oa - ob;
      return a.order - b.order;
    });
  }
  function categories() { return CATEGORIES.slice().sort(function (a, b) { return a.order - b.order; }); }
  function gamesByCategory(catId) {
    return list().filter(function (g) { return g.category === catId; });
  }
  function modeNames(modes) {
    return (modes || []).map(function (m) { return MODE_NAMES[m] || m; });
  }
  function modesText(g) { return modeNames(g && g.modes).join(" · "); }
  function localLeaderboardGames() {
    return list().filter(function (g) { return !!(g.leaderboard && g.leaderboard.local); });
  }
  function onlineLeaderboardGames() {
    return list().filter(function (g) { return !!(g.leaderboard && g.leaderboard.online && g.leaderboard.online.supported); });
  }
  function onlineGames() {
    return list().filter(function (g) { return !!g.online; });
  }
  function isOnline(id) { var g = get(id); return !!(g && g.online); }
  function hasLocalLeaderboard(id) {
    var g = get(id); return !!(g && g.leaderboard && g.leaderboard.local);
  }
  function hasOnlineLeaderboard(id) {
    var g = get(id); return !!(g && g.leaderboard && g.leaderboard.online && g.leaderboard.online.supported);
  }

  return {
    VERSION: VERSION,
    CATEGORIES: CATEGORIES,
    MODE_NAMES: MODE_NAMES,
    list: list,
    get: get,
    categories: categories,
    categoryById: categoryById,
    gamesByCategory: gamesByCategory,
    modeNames: modeNames,
    modesText: modesText,
    localLeaderboardGames: localLeaderboardGames,
    onlineLeaderboardGames: onlineLeaderboardGames,
    onlineGames: onlineGames,
    isOnline: isOnline,
    hasLocalLeaderboard: hasLocalLeaderboard,
    hasOnlineLeaderboard: hasOnlineLeaderboard,
    /* 返回深拷贝副本，供测试/调用方安全修改；正常消费方请用上面只读函数。 */
    toJSON: function () { return { version: VERSION, categories: clone(CATEGORIES), games: clone(GAMES) }; }
  };
});
