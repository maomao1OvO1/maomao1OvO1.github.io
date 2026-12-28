/* ============================================================================
 * games/monopoly-rules.js —— 《大富翁》（星屑软陶）纯规则状态机
 * ----------------------------------------------------------------------------
 * 【定位】浏览器 / Node 共用的纯规则模块，不读写 DOM、不弹窗、不联网、不使用
 *   计时器或 localStorage。所有状态都是可 JSON 序列化的普通对象；所有动作都是
 *   「旧状态 → 新状态」的纯函数，不修改入参。页面 games/monopoly.html 只负责渲染
 *   和把玩家操作翻译成动作；将来服务端联机可直接 require 本文件作为权威规则。
 *
 * 【加载方式】UMD 包装：
 *   浏览器：<script src="monopoly-rules.js?v=1"></script> → window.MonopolyRules
 *   Node：const R = require("./monopoly-rules.js") → 同一组函数
 *
 * 【快速接口】
 *   R.createGame({ players?: ["甲","乙"], count?: 4, rng?: () => 0..1 })
 *       → state（2–8 人，玩家 id = 座位号 0..n-1，默认 4 人、1500 星屑币）
 *   R.applyAction(state, action, { rng }) → 新 state；非法动作抛 RuleError(.code,.message)
 *   R.tryApplyAction(state, action, { rng }) → {ok:true,state} | {ok:false,error:{code,message}}
 *   R.applySeatAction(state, seat, action, { rng }) / R.tryApplySeatAction(...)
 *       → 联机适配：自动把 seat 填成 action.player（proposeTrade 填 from），
 *         若调用方显式传入的 player/from 与 seat 不一致则报 SEAT_MISMATCH。
 *   所有动作的 opts 只使用 { rng }，默认 Math.random。状态内不保存函数、不保存
 *   rng 种子；骰子、创建时洗牌、空牌堆重洗都使用调用时传入的 rng，便于测试注入。
 *   测试辅助导出：R.sequenceRng([...值])、R.seededRng(seed)、R.shuffle(list, rng)。
 *
 * 【动作白名单 R.ACTIONS（19 个，全部校验阶段/行动者/所有权/现金）】
 *   rollDice                { player? }            当前行动者掷骰（双数再掷、三双入狱、看守所）
 *   buyProperty             { player? }            买下待购买地产
 *   declinePurchase         { player? }            放弃购买 → 发起拍卖
 *   auctionBid              { player, amount }     当前竞拍者出价（≥ 当前价 + 10，且 ≤ 现金）
 *   auctionPass             { player }             当前竞拍者放弃
 *   buildHouse              { player?, property }  成套空地盖房/升级旅馆（均匀、受 32 房 12 旅馆限制）
 *   sellBuilding            { player?, property }  均匀拆除/卖旅馆（半价回收；可在欠款筹款时用）
 *   mortgageProperty        { player?, property }  抵押（本组无建筑；得票面价一半）
 *   unmortgageProperty      { player?, property }  赎回（抵押金 + 10% 利息，向上取整）
 *   proposeTrade            { from?, to, offerCash?, offerProperties?, requestCash?, requestProperties? }
 *   acceptTrade             { player }            受让方确认（player 必须 = trade.to）
 *   rejectTrade             { player }            受让方拒绝
 *   cancelTrade             { player }            发起方撤回（player 必须 = trade.from）
 *   payJailBail             { player? }            掷骰前主动交 50 保释金出看守所
 *   useJailCard             { player? }            掷骰前使用「软陶通行证」
 *   payDebt                 { player? }            欠款筹够后支付，继续结算
 *   declareBankruptcy       { player? }            欠款无法支付时宣布破产
 *   resign                  { player? }            当前行动玩家认输退出（资产直接归银行）
 *   endTurn                 { player? }            结束回合（await_end 且没有双数待掷时）
 *   player/from 省略时默认当前行动者（仅限行动者本来就是当前回合玩家的动作）；
 *   auctionBid/auctionPass/acceptTrade/rejectTrade/cancelTrade 必须显式带 player。
 *
 * 【阶段 phase】
 *   await_roll      等待当前玩家掷骰（或看守所选择保释/通行证）；双数结算后可再掷
 *   await_purchase  落在无主地产，等待买下或放弃拍卖
 *   auction         正在逐个竞拍（state.auction 保存报价与当前竞拍者）
 *   await_debt      当前行动者现金不足，等待卖房/抵押筹款后 payDebt 或 declareBankruptcy
 *   await_end       等待当前玩家结束回合
 *   game_over       只剩一名未破产玩家（state.winnerId）
 *   密封交易存在时 state.trade 非空，除 accept/reject/cancel 外所有动作都会被
 *   TRADE_PENDING 拒绝；交易不改变 phase。
 *
 * 【经典规则实现范围】（自创货币「星屑币」、自创 40 格棋盘/地名/卡面文案）
 *   40 格经典结构（四角 + 四个边各 9 格）：起点、22 块地产（8 个通用色组）、
 *   4 个车站、2 个公用事业、3 张机会、3 张命运、2 个税格、看守所、免费休息、
 *   前往看守所。起点薪水 200，初始资金 1500；两颗 6 面骰；双数再掷，连续三次
 *   双数直接入狱；经过或停在起点领 200（后退/入狱不领）。买地/放弃拍卖：
 *   逐个竞拍、每次至少加 10、放弃者退出，最后只剩最高出价者成交；无人出价则
 *   银行收回。租金：成套空地双倍、房子/旅馆按表、车站按拥有数量
 *   （25/50/100/200）、公用事业按骰点 4 倍（一座）或 10 倍（两座）；机会卡
 *   「最近的公用事业」按 10 倍、「最近的车站」双倍租金，沿用本次骰点。
 *   盖房需整套、无抵押、均匀建造（本处房屋数必须等于本组最少房屋数），最多
 *   4 房 + 1 旅馆；银行共 32 栋房、12 家旅馆，先到先得；可均匀拆除（从本组
 *   最多处拆）。卖房/旅馆按半价回收；旅馆降回 4 房需银行有 4 栋房，否则整栋
 *   卖回银行（按 5 级半价）。抵押得票面一半，赎回加 10% 利息；本组有建筑
 *   不可抵押；抵押地产不收租，但抵押中的地产仍计入色组/车站/公用事业的
 *   「拥有数量」。交易仅允许当前行动玩家在 await_roll / await_end 发起；目标
 *   玩家确认；可交换现金与地产；含建筑的色组需先卖清该组建筑才能交易；抵押
 *   地产可交易，接收方在成交时立刻支付该地产抵押金 10% 的过户利息（向上取整），
 *   抵押状态保留到之后赎回。看守所：每回合可先交 50、使用通行证或尝试掷双数；
 *   双数出狱并移动（不再因该次双数额外掷骰）；非双数留在所内；第 3 次仍未
 *   双数则必须交 50 后按本次点数移动。税格：所得税 200、奢侈税 100。免费休息
 *   没有奖池。欠款：先进入 await_debt，可卖房/抵押（含赎回）筹款；payDebt 后
 *   继续原结算；如仍无法支付，declareBankruptcy：欠银行时资产直接由银行回收
 *   （不逐项拍卖，建筑回库），欠玩家时建筑先按半价卖回银行并把现金连同玩家
 *   现金交给债主，无抵押地产与押品转给债主；债主现金不足支付押品 10% 过户
 *   利息时，该押品由银行直接收回并解除抵押。破产玩家淘汰，最后存活者获胜。
 *   注：本版没有实现「向每位其他玩家逐一收付」的经典卡牌效果（改用其他经典
 *   通用效果，欠款只发生在当前行动玩家）；卡牌送往公用事业沿用本次骰点而非
 *   重掷。这些限制同时写在页面的规则弹窗里，不假装完整复刻官方规则。
 *
 * 【状态结构（均 JSON 可序列化）】
 *   schema, board[40], players[n], turn, turnNumber, phase,
 *   dice{d1,d2,total,isDouble,doublesCount}, extraRoll,
 *   titles[40]（null 或 {owner, mortgaged, houses}，houses 0–4、5=旅馆）,
 *   bank{houses,hotels}, decks{chance:{draw,discard},fate:{draw,discard}},
 *   pending（购买/欠款）, auction（拍卖）, trade（待确认交易）, lastCard,
 *   winnerId, bankruptOrder[], log[], logSeq, revision, redacted/viewerSeat（仅脱敏视图）
 *
 * 【联机脱敏视图】getPublicView(state) / getPlayerView(state, seat)：深拷贝后只
 *   隐藏未抽牌堆顺序：decks[kind] = { drawCount, discard[] }，并标记 redacted:true、
 *   viewerSeat。脱敏视图不能传回动作函数。其余信息（现金、地产、牌堆弃牌、
 *   拍卖、交易）在本版本均为公开信息。
 *
 * 【修改注意】改规则先改 games/test/monopoly-rules.test.cjs；数字（1500/200/50、
 *   32 房 12 旅馆、租金表、拍卖加价 10、利息 10%）是页面与测试共同基线。
 *   所有 handler 只修改 applyAction 克隆出的副本；不要在这里引入 DOM/全局可变状态。
 * ========================================================================== */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MonopolyRules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var SCHEMA_VERSION = 1;
  var BOARD_SIZE = 40;
  var MIN_PLAYERS = 2;
  var MAX_PLAYERS = 8;
  var START_CASH = 1500;
  var GO_SALARY = 200;
  var JAIL_INDEX = 10;
  var JAIL_FINE = 50;
  var JAIL_MAX_TURNS = 3;
  var HOUSE_SUPPLY = 32;
  var HOTEL_SUPPLY = 12;
  var AUCTION_INCREMENT = 10;
  var MORTGAGE_INTEREST_RATE = 0.1;
  var TRADE_ACTIONS = ["acceptTrade", "rejectTrade", "cancelTrade"];
  var MAX_CARD_DEPTH = 8;
  var CURRENCY = "星屑币";
  var VERSION = "1.0.0";

  // --------------------------------------------------------------------------
  // 错误类型与基础工具
  // --------------------------------------------------------------------------
  function RuleError(code, message) {
    this.name = "RuleError";
    this.code = code;
    this.message = message;
    if (Error.captureStackTrace) Error.captureStackTrace(this, RuleError);
    else this.stack = new Error(message).stack;
  }
  RuleError.prototype = Object.create(Error.prototype);
  RuleError.prototype.constructor = RuleError;

  function fail(code, message) { throw new RuleError(code, message); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function isPlainObject(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function isIndex(v) { return Number.isInteger(v) && v >= 0 && v < BOARD_SIZE; }
  function err(code, message) { return { ok: false, code: code, error: message }; }
  function ok(extra) {
    var out = { ok: true, code: null, error: null };
    if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = extra[k];
    return out;
  }
  function playerLabel(state, id) {
    var p = state.players && state.players[id];
    return p ? p.name : ("座位 " + id);
  }
  function money(n) { return n + " " + CURRENCY; }

  // --------------------------------------------------------------------------
  // 随机源（全部可注入）
  // --------------------------------------------------------------------------
  function getRng(rng) {
    if (rng == null) return Math.random;
    if (typeof rng === "function") return rng;
    if (typeof rng.next === "function") return function () { return rng.next(); };
    fail("BAD_RNG", "随机源必须是返回 0–1 的函数。");
  }
  function randomInt(rng, n) {
    var v = Number(rng());
    if (!isFinite(v)) v = 0;
    v = Math.max(0, Math.min(0.999999999, v));
    return Math.floor(v * n);
  }
  /** Fisher–Yates 洗牌，返回新数组，不修改入参。rng 可注入。 */
  function shuffle(list, rng) {
    if (!Array.isArray(list)) fail("BAD_SHUFFLE", "洗牌入参必须是数组。");
    var r = getRng(rng);
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = randomInt(r, i + 1);
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  /** 测试用：按给定序列返回随机数，耗尽后返回 0.5。 */
  function sequenceRng(values) {
    var arr = Array.isArray(values) ? values.slice() : [];
    var i = 0;
    return function () { return i < arr.length ? arr[i++] : 0.5; };
  }
  /** 测试/可复现演示用：mulberry32 种子随机源。 */
  function seededRng(seed) {
    var a = (Number(seed) >>> 0) || 0x9e3779b9;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rollDie(rng) { return randomInt(rng, 6) + 1; }

  // --------------------------------------------------------------------------
  // 自创棋盘：40 格经典结构、自创中文地名与通用色组视觉名
  //   注意：结构与通用经营数值沿用经典公共规则；地名、卡面文案、配色名称均自创，
  //   没有使用 Hasbro / Monopoly 的地名、logo、角色、插画或版式素材。
  // --------------------------------------------------------------------------
  var GROUPS = {
    brown:     { id: "brown",     name: "焦糖棕", color: "#B27A58", indices: [1, 3] },
    lightblue: { id: "lightblue", name: "云水蓝", color: "#7FBEE8", indices: [6, 8, 9] },
    pink:      { id: "pink",      name: "莓果粉", color: "#E58BB0", indices: [11, 13, 14] },
    orange:    { id: "orange",    name: "蜜橘橙", color: "#F0A04E", indices: [16, 18, 19] },
    red:       { id: "red",       name: "珊瑚红", color: "#E56B6F", indices: [21, 23, 24] },
    yellow:    { id: "yellow",    name: "暖阳黄", color: "#E6C354", indices: [26, 27, 29] },
    green:     { id: "green",     name: "薄荷绿", color: "#6DBE9A", indices: [31, 32, 34] },
    darkblue:  { id: "darkblue",  name: "星夜蓝", color: "#596FC9", indices: [37, 39] }
  };
  var GROUP_KEYS = ["brown", "lightblue", "pink", "orange", "red", "yellow", "green", "darkblue"];

  var TOKENS = [
    { id: "amber-star",  name: "琥珀星", shape: "star",    color: "#FFB454", accent: "#FFE3AE" },
    { id: "jade-moon",   name: "青釉月", shape: "moon",    color: "#48CDBD", accent: "#B8F5EC" },
    { id: "berry-heart", name: "莓果心", shape: "heart",   color: "#F47FA5", accent: "#FFD2E0" },
    { id: "gold-sun",    name: "金桂日", shape: "sun",     color: "#F3C84B", accent: "#FFF0B8" },
    { id: "violet-gem",  name: "紫晶菱", shape: "diamond", color: "#A78BF2", accent: "#E2D7FF" },
    { id: "mint-leaf",   name: "薄荷叶", shape: "leaf",    color: "#63C99A", accent: "#C9F2DF" },
    { id: "sky-cloud",   name: "云朵",   shape: "cloud",   color: "#6EC1F2", accent: "#D2EEFF" },
    { id: "coral-flame", name: "陶土焰", shape: "flame",   color: "#F2836B", accent: "#FFD5C8" }
  ];

  function makeProperty(index, group, name, price, houseCost, rent) {
    return { index: index, type: "property", group: group, name: name, price: price, houseCost: houseCost, rent: rent, mortgage: Math.floor(price / 2) };
  }
  function makeRailroad(index, name) {
    return { index: index, type: "railroad", name: name, price: 200, rentByCount: [0, 25, 50, 100, 200], mortgage: 100 };
  }
  function makeUtility(index, name) {
    return { index: index, type: "utility", name: name, price: 150, mortgage: 75 };
  }

  var BOARD = [
    { index: 0,  type: "go",           name: "起点",         note: "经过或停留领取 200 星屑币" },
    makeProperty(1, "brown", "可可巷", 60, 50, [2, 10, 30, 90, 160, 250]),
    { index: 2,  type: "fate",         name: "命运",         deck: "fate", note: "抽一张命运签" },
    makeProperty(3, "brown", "栗子弄", 60, 50, [4, 20, 60, 180, 320, 450]),
    { index: 4,  type: "tax",          name: "星屑所得税",   amount: 200, note: "缴纳 200 星屑币" },
    makeRailroad(5, "星轨站"),
    makeProperty(6, "lightblue", "云朵巷", 100, 50, [6, 30, 90, 270, 400, 550]),
    { index: 7,  type: "chance",       name: "机会",         deck: "chance", note: "抽一张机会签" },
    makeProperty(8, "lightblue", "风铃街", 100, 50, [6, 30, 90, 270, 400, 550]),
    makeProperty(9, "lightblue", "薄荷小径", 120, 50, [8, 40, 100, 300, 450, 600]),
    { index: 10, type: "jail",         name: "软陶看守所",   note: "探监 / 路过，不停留" },
    makeProperty(11, "pink", "樱花町", 140, 100, [10, 50, 150, 450, 625, 750]),
    makeUtility(12, "星能电站"),
    makeProperty(13, "pink", "软糖街", 140, 100, [10, 50, 150, 450, 625, 750]),
    makeProperty(14, "pink", "星屑集市", 160, 100, [12, 60, 180, 500, 700, 900]),
    makeRailroad(15, "云上站"),
    makeProperty(16, "orange", "蜜橘巷", 180, 100, [14, 70, 200, 550, 750, 950]),
    { index: 17, type: "fate",         name: "命运",         deck: "fate", note: "抽一张命运签" },
    makeProperty(18, "orange", "晚霞路", 180, 100, [14, 70, 200, 550, 750, 950]),
    makeProperty(19, "orange", "陶土广场", 200, 100, [16, 80, 220, 600, 800, 1000]),
    { index: 20, type: "free_parking", name: "星屑广场",     note: "免费休息，没有奖池" },
    makeProperty(21, "red", "莓果大道", 220, 150, [18, 90, 250, 700, 875, 1050]),
    { index: 22, type: "chance",       name: "机会",         deck: "chance", note: "抽一张机会签" },
    makeProperty(23, "red", "珊瑚湾", 220, 150, [18, 90, 250, 700, 875, 1050]),
    makeProperty(24, "red", "灯笼街", 240, 150, [20, 100, 300, 750, 925, 1100]),
    makeRailroad(25, "月牙站"),
    makeProperty(26, "yellow", "暖阳街", 260, 150, [22, 110, 330, 800, 975, 1150]),
    makeProperty(27, "yellow", "金桂里", 260, 150, [22, 110, 330, 800, 975, 1150]),
    makeUtility(28, "云泉水厂"),
    makeProperty(29, "yellow", "琥珀大道", 280, 150, [24, 120, 360, 850, 1025, 1200]),
    { index: 30, type: "go_to_jail",   name: "前往看守所",   note: "直接入狱，不经过起点" },
    makeProperty(31, "green", "青芽巷", 300, 200, [26, 130, 390, 900, 1100, 1275]),
    makeProperty(32, "green", "翡翠林", 300, 200, [26, 130, 390, 900, 1100, 1275]),
    { index: 33, type: "fate",         name: "命运",         deck: "fate", note: "抽一张命运签" },
    makeProperty(34, "green", "极光街", 320, 200, [28, 150, 450, 1000, 1200, 1400]),
    makeRailroad(35, "灯塔站"),
    { index: 36, type: "chance",       name: "机会",         deck: "chance", note: "抽一张机会签" },
    makeProperty(37, "darkblue", "星夜大道", 350, 200, [35, 175, 500, 1100, 1300, 1500]),
    { index: 38, type: "tax",          name: "星尘奢侈税",   amount: 100, note: "缴纳 100 星屑币" },
    makeProperty(39, "darkblue", "银河广场", 400, 200, [50, 200, 600, 1400, 1700, 2000])
  ];

  // 机会签（16 张；自创文案，采用经典通用效果类型：移动/收钱/付钱/入狱/后退/通行证/修缮）
  var CHANCE_CARDS = [
    { id: "c01", title: "星轨直达",       text: "沿着发光的星轨一路向前，走到「起点」，领取 200 星屑币。", effect: { type: "advance_to", space: 0 } },
    { id: "c02", title: "灯笼街的晚风",   text: "晚风把星屑吹向灯笼街——前进到「灯笼街」。若经过起点，照常领取 200 星屑币。", effect: { type: "advance_to", space: 24 } },
    { id: "c03", title: "樱花町的邀约",   text: "软陶邮差送来一张樱花町的明信片——前进到「樱花町」。若经过起点，领取 200 星屑币。", effect: { type: "advance_to", space: 11 } },
    { id: "c04", title: "星能补给",       text: "前进到最近的一座公用事业。若归他人所有，按本次骰点支付 10 倍租金；若无主，可以购买。", effect: { type: "nearest", target: "utility", multiplier: 10 } },
    { id: "c05", title: "云上站的列车",   text: "前进到最近的车站。若归他人所有，需支付双倍租金；若无主，可以购买。", effect: { type: "nearest", target: "railroad", multiplier: 2 } },
    { id: "c06", title: "月牙站的列车",   text: "另一班列车进站了——前进到最近的车站。若归他人所有，需支付双倍租金；若无主，可以购买。", effect: { type: "nearest", target: "railroad", multiplier: 2 } },
    { id: "c07", title: "星屑分红",       text: "你寄存在星屑合作社的陶罐生出了利息，领取 50 星屑币。", effect: { type: "collect", amount: 50 } },
    { id: "c08", title: "软陶通行证",     text: "拾到一张闪闪发光的软陶通行证。保留它，可在入狱时免费使用一次。", effect: { type: "get_out" } },
    { id: "c09", title: "回头的星屑",     text: "有几颗星屑滚落在身后——向后退 3 格。", effect: { type: "back", steps: 3 } },
    { id: "c10", title: "违规折纸",       text: "在路边折纸飞机被巡逻队发现了——直接进入「软陶看守所」，不经过起点。", effect: { type: "goto_jail" } },
    { id: "c11", title: "软陶工坊修缮",   text: "请把住处重新捏一遍：每栋房支付 25 星屑币，每家旅馆支付 100 星屑币。", effect: { type: "repairs", house: 25, hotel: 100 } },
    { id: "c12", title: "流星税",         text: "一颗流星划过屋顶，要缴纳 15 星屑币的观星税。", effect: { type: "pay", amount: 15 } },
    { id: "c13", title: "星轨站的远行",   text: "背上小陶包去远行——前进到「星轨站」。若经过起点，领取 200 星屑币。", effect: { type: "advance_to", space: 5 } },
    { id: "c14", title: "银河广场的烟火", text: "银河广场今晚放烟火——前进到「银河广场」。若经过起点，领取 200 星屑币。", effect: { type: "advance_to", space: 39 } },
    { id: "c15", title: "极光街的集章",   text: "集章册还差最后一枚——前进到「极光街」。若经过起点，领取 200 星屑币。", effect: { type: "advance_to", space: 34 } },
    { id: "c16", title: "灵感贴纸",       text: "你设计的星屑贴纸被路人买走，领取 25 星屑币。", effect: { type: "collect", amount: 25 } }
  ];

  // 命运签（16 张；自创文案，采用经典通用效果类型；本版不含「向每位玩家收付」）
  var FATE_CARDS = [
    { id: "f01", title: "起点重逢",         text: "绕了一圈又回到熟悉的地方——走到「起点」，领取 200 星屑币。", effect: { type: "advance_to", space: 0 } },
    { id: "f02", title: "陶土银行算错账",   text: "陶土银行发现少给了你一笔钱，补发 200 星屑币。", effect: { type: "collect", amount: 200 } },
    { id: "f03", title: "星尘诊所的挂号单", text: "在星尘诊所看了一次诊，支付 50 星屑币。", effect: { type: "pay", amount: 50 } },
    { id: "f04", title: "手作市集的订单",   text: "你的软陶小摆件在市集上卖出去了，领取 50 星屑币。", effect: { type: "collect", amount: 50 } },
    { id: "f05", title: "软陶通行证",       text: "收到一张自制的软陶通行证。保留它，可在入狱时免费使用一次。", effect: { type: "get_out" } },
    { id: "f06", title: "折纸越界",         text: "折纸飞机飞进了看守所的院子——直接进入「软陶看守所」，不经过起点。", effect: { type: "goto_jail" } },
    { id: "f07", title: "星愿储蓄到期",     text: "存了很久的星愿储蓄到期了，领取 100 星屑币。", effect: { type: "collect", amount: 100 } },
    { id: "f08", title: "多缴的星屑税",     text: "税务所退回多收的星屑税 20 星屑币。", effect: { type: "collect", amount: 20 } },
    { id: "f09", title: "云朵保险理赔",     text: "云朵保险为漏雨的陶罐工坊理赔 100 星屑币。", effect: { type: "collect", amount: 100 } },
    { id: "f10", title: "星屑医院护理费",   text: "在医院做了一次细致的检查，支付 100 星屑币。", effect: { type: "pay", amount: 100 } },
    { id: "f11", title: "软陶学院学费",     text: "报名了一期软陶造型课，支付 50 星屑币。", effect: { type: "pay", amount: 50 } },
    { id: "f12", title: "设计顾问费",       text: "为邻居的星屑花园画了设计图，领取 25 星屑币。", effect: { type: "collect", amount: 25 } },
    { id: "f13", title: "街区软陶修缮",     text: "街区要翻新陶土墙：每栋房支付 40 星屑币，每家旅馆支付 115 星屑币。", effect: { type: "repairs", house: 40, hotel: 115 } },
    { id: "f14", title: "星屑选美二等奖",   text: "在星屑造型比赛里拿了二等奖，领取 10 星屑币。", effect: { type: "collect", amount: 10 } },
    { id: "f15", title: "远房亲戚的陶罐",   text: "远房亲戚寄来一只旧陶罐，里面藏着 100 星屑币。", effect: { type: "collect", amount: 100 } },
    { id: "f16", title: "生日星屑礼盒",     text: "朋友们合送了一盒星屑礼券，领取 30 星屑币。", effect: { type: "collect", amount: 30 } }
  ];

  var CHANCE_BY_ID = {};
  var FATE_BY_ID = {};
  CHANCE_CARDS.forEach(function (c) { CHANCE_BY_ID[c.id] = c; });
  FATE_CARDS.forEach(function (c) { FATE_BY_ID[c.id] = c; });

  BOARD.forEach(function (s, i) {
    if (s.index !== i) throw new Error("棋盘索引错误：" + i);
  });
  if (BOARD.length !== BOARD_SIZE) throw new Error("棋盘必须正好 40 格");
  var ACTIONS = Object.freeze([
    "rollDice", "buyProperty", "declinePurchase", "auctionBid", "auctionPass",
    "buildHouse", "sellBuilding", "mortgageProperty", "unmortgageProperty",
    "proposeTrade", "acceptTrade", "rejectTrade", "cancelTrade",
    "payJailBail", "useJailCard", "payDebt", "declareBankruptcy", "resign", "endTurn"
  ]);
  var ACTION_SET = {};
  ACTIONS.forEach(function (a) { ACTION_SET[a] = true; });

  // --------------------------------------------------------------------------
  // 查询辅助
  // --------------------------------------------------------------------------
  function getCard(kind, id) {
    if (kind === "chance") return CHANCE_BY_ID[id] || null;
    if (kind === "fate") return FATE_BY_ID[id] || null;
    return null;
  }
  function requireState(state) {
    if (!isPlainObject(state)) fail("BAD_STATE", "状态必须是可序列化的对局对象。");
    if (!Array.isArray(state.players) || state.players.length < MIN_PLAYERS || state.players.length > MAX_PLAYERS) fail("BAD_STATE", "玩家数量必须是 2–8 人。");
    if (!Array.isArray(state.titles) || state.titles.length !== BOARD_SIZE) fail("BAD_STATE", "地产状态必须覆盖 40 格。");
    if (!isPlainObject(state.decks) || !state.decks.chance || !state.decks.fate) fail("BAD_STATE", "牌堆状态缺失。");
    if (!isPlainObject(state.bank)) fail("BAD_STATE", "银行房源状态缺失。");
  }
  function getPlayer(state, id) {
    if (!Number.isInteger(id) || !state.players[id]) fail("BAD_PLAYER", "玩家编号无效：" + id + "。");
    return state.players[id];
  }
  function getSpace(state, index) {
    if (!isIndex(index)) fail("BAD_PROPERTY", "地产编号无效：" + index + "。");
    return state.board[index];
  }
  function getActivePlayers(state) {
    return state.players.filter(function (p) { return !p.bankrupt; });
  }
  function getPlayerProperties(state, playerId) {
    var out = [];
    for (var i = 0; i < BOARD_SIZE; i++) {
      var t = state.titles[i];
      if (t && t.owner === playerId) out.push(i);
    }
    return out;
  }
  function groupIndices(group) {
    return GROUPS[group] ? GROUPS[group].indices.slice() : [];
  }
  function ownsGroup(state, playerId, group) {
    var idxs = GROUPS[group] ? GROUPS[group].indices : [];
    if (!idxs.length) return false;
    for (var i = 0; i < idxs.length; i++) {
      var t = state.titles[idxs[i]];
      if (!t || t.owner !== playerId) return false;
    }
    return true;
  }
  function groupHasBuildings(state, group) {
    var idxs = GROUPS[group] ? GROUPS[group].indices : [];
    for (var i = 0; i < idxs.length; i++) {
      var t = state.titles[idxs[i]];
      if (t && t.houses > 0) return true;
    }
    return false;
  }
  function groupHasMortgage(state, group) {
    var idxs = GROUPS[group] ? GROUPS[group].indices : [];
    for (var i = 0; i < idxs.length; i++) {
      var t = state.titles[idxs[i]];
      if (t && t.mortgaged) return true;
    }
    return false;
  }
  function getMortgageValue(space) {
    if (!space || space.mortgage == null) return 0;
    return space.mortgage;
  }
  function getUnmortgageCost(state, propertyIndex) {
    var space = getSpace(state, propertyIndex);
    if (["property", "railroad", "utility"].indexOf(space.type) === -1) fail("NOT_PROPERTY", "「" + space.name + "」不是可抵押地产。");
    var m = getMortgageValue(space);
    return m + Math.ceil(m * MORTGAGE_INTEREST_RATE);
  }
  function nextActivePlayer(state, afterId) {
    var n = state.players.length;
    for (var step = 1; step <= n; step++) {
      var id = (afterId + step) % n;
      if (!state.players[id].bankrupt) return state.players[id];
    }
    return null;
  }
  function payContentsText(space) {
    if (space.type === "property") {
      return "空地 " + space.rent[0] + "；成套空地 " + (space.rent[0] * 2) + "；1–4 房 " + space.rent.slice(1, 5).join("/") + "；旅馆 " + space.rent[5];
    }
    if (space.type === "railroad") return "1/2/3/4 座车站租金 " + space.rentByCount.slice(1).join("/");
    if (space.type === "utility") return "按骰点 4 倍（一座）或 10 倍（两座）";
    return "";
  }

  /**
   * 计算落在某格应支付的租金（0 表示不收租）。
   * opts.utilityTenfold=true 表示机会卡送往公用事业时按 10 倍（沿用本次骰点）；
   * opts.railroadDouble=true 表示机会卡送往最近车站时的双倍租金。
   * 抵押中的地产本身不收租，但同一 owner 名下的地产仍计入成套/车站/公用事业数量。
   */
  function getRent(state, propertyIndex, diceTotal, opts) {
    var idx = Number(propertyIndex);
    if (!isIndex(idx)) fail("BAD_PROPERTY", "地产编号无效：" + propertyIndex + "。");
    var space = state.board[idx];
    var t = state.titles[idx];
    if (!t || t.owner == null || t.mortgaged) return 0;
    if (t.owner < 0 || t.owner >= state.players.length || state.players[t.owner].bankrupt) return 0;
    var o = opts || {};
    var total = Number.isFinite(Number(diceTotal)) ? Number(diceTotal) : 0;
    if (space.type === "property") {
      if (t.houses > 0) return space.rent[Math.min(5, t.houses)];
      var base = space.rent[0];
      return ownsGroup(state, t.owner, space.group) ? base * 2 : base;
    }
    if (space.type === "railroad") {
      var railCount = 0;
      for (var i = 0; i < BOARD_SIZE; i++) {
        var st = state.board[i];
        var tt = state.titles[i];
        if (st.type === "railroad" && tt && tt.owner === t.owner) railCount++;
      }
      var r = space.rentByCount[Math.max(1, Math.min(4, railCount))] || 0;
      return o.railroadDouble ? r * 2 : r;
    }
    if (space.type === "utility") {
      var utilCount = 0;
      for (var j = 0; j < BOARD_SIZE; j++) {
        var su = state.board[j];
        var tu = state.titles[j];
        if (su.type === "utility" && tu && tu.owner === t.owner) utilCount++;
      }
      if (o.utilityTenfold) return total * 10;
      return total * (utilCount >= 2 ? 10 : 4);
    }
    return 0;
  }

  /** 资产估值：现金 + 未抵押地产票面价 + 建筑成本（不含抵押地产的票面价）。 */
  function getNetWorth(state, playerId) {
    var p = getPlayer(state, playerId);
    if (p.bankrupt) return 0;
    var total = p.cash;
    for (var i = 0; i < BOARD_SIZE; i++) {
      var t = state.titles[i];
      if (!t || t.owner !== playerId) continue;
      var space = state.board[i];
      if (!t.mortgaged) total += space.price || 0;
      if (space.type === "property" && t.houses > 0) total += t.houses * space.houseCost;
    }
    return total;
  }

  // --------------------------------------------------------------------------
  // 建造 / 抵押 / 交易合法性检查（供页面启用按钮与动作复用）
  // --------------------------------------------------------------------------
  function managementPhaseError(state, allowedPhases) {
    if (allowedPhases.indexOf(state.phase) === -1) {
      if (state.phase === "trade") return err("BAD_PHASE", "请先完成或取消当前交易。");
      return err("BAD_PHASE", "当前阶段不能处理地产（" + state.phase + "）。");
    }
    return null;
  }
  function checkOwnerTurn(state, playerId) {
    var p = state.players[playerId];
    if (!p) return err("BAD_PLAYER", "玩家编号无效。");
    if (p.bankrupt) return err("BANKRUPT", p.name + " 已破产，不能操作资产。");
    if (state.turn !== playerId) return err("NOT_YOUR_TURN", "现在不是 " + p.name + " 的回合。");
    return null;
  }

  function canBuildHouse(state, playerId, propertyIndex) {
    requireState(state);
    if (state.phase !== "await_roll" && state.phase !== "await_end") return err("BAD_PHASE", "只能在当前回合的掷骰前或行动后盖房。");
    if (state.trade) return err("TRADE_PENDING", "请先完成或取消当前交易。");
    var te = checkOwnerTurn(state, playerId);
    if (te) return te;
    if (!isIndex(propertyIndex)) return err("BAD_PROPERTY", "地产编号无效。");
    var space = state.board[propertyIndex];
    var title = state.titles[propertyIndex];
    if (space.type !== "property") return err("NOT_BUILDABLE", "「" + space.name + "」不能盖房。");
    if (!title || title.owner !== playerId) return err("NOT_OWNER", "你还没有拥有「" + space.name + "」。");
    if (!ownsGroup(state, playerId, space.group)) return err("NOT_FULL_GROUP", "必须先拥有「" + GROUPS[space.group].name + "」整组地产才能盖房。");
    if (groupHasMortgage(state, space.group)) return err("GROUP_MORTGAGED", "本组还有抵押中的地产，需先全部赎回才能盖房。");
    if (title.houses >= 5) return err("MAX_BUILDING", "「" + space.name + "」已经是旅馆，不能继续加盖。");
    var idxs = GROUPS[space.group].indices;
    var min = 6, max = 0;
    for (var i = 0; i < idxs.length; i++) {
      var h = state.titles[idxs[i]].houses;
      if (h < min) min = h;
      if (h > max) max = h;
    }
    if (title.houses !== min) return err("UNEVEN_BUILD", "均匀建造：只能先给本组房屋最少的一处加盖（当前最少 " + min + " 栋）。");
    var player = state.players[playerId];
    if (player.cash < space.houseCost) return err("INSUFFICIENT_CASH", "现金不足：" + space.name + " 加盖需要 " + space.houseCost + " " + CURRENCY + "。");
    if (title.houses === 4) {
      if (state.bank.hotels <= 0) return err("NO_HOTELS", "银行已经没有旅馆库存了。");
    } else if (state.bank.houses <= 0) {
      return err("NO_HOUSES", "银行已经没有房屋库存了。");
    }
    return ok({ cost: space.houseCost, isHotelUpgrade: title.houses === 4 });
  }

  function canSellBuilding(state, playerId, propertyIndex) {
    requireState(state);
    if (["await_roll", "await_end", "await_debt"].indexOf(state.phase) === -1) return err("BAD_PHASE", "当前阶段不能拆除建筑。");
    if (state.trade) return err("TRADE_PENDING", "请先完成或取消当前交易。");
    var te = checkOwnerTurn(state, playerId);
    if (te) return te;
    if (!isIndex(propertyIndex)) return err("BAD_PROPERTY", "地产编号无效。");
    var space = state.board[propertyIndex];
    var title = state.titles[propertyIndex];
    if (space.type !== "property") return err("NO_BUILDING", "「" + space.name + "」没有建筑可拆。");
    if (!title || title.owner !== playerId) return err("NOT_OWNER", "你还没有拥有「" + space.name + "」。");
    if (!ownsGroup(state, playerId, space.group)) return err("NOT_FULL_GROUP", "本组地产已不完整，无法拆除建筑。");
    if (title.houses <= 0) return err("NO_BUILDING", "「" + space.name + "」没有建筑可拆。");
    var idxs = GROUPS[space.group].indices;
    var max = 0;
    for (var i = 0; i < idxs.length; i++) {
      var h = state.titles[idxs[i]].houses;
      if (h > max) max = h;
    }
    if (title.houses !== max) return err("UNEVEN_SELL", "均匀拆除：只能从本组建筑最多的一处开始拆（当前最多 " + max + " 级）。");
    var isHotel = title.houses === 5;
    var direct = isHotel && state.bank.houses < 4;
    var refund = isHotel ? Math.floor(space.houseCost * 5 / 2) : Math.floor(space.houseCost / 2);
    return ok({ refund: refund, isHotel: isHotel, directHotelSale: direct });
  }

  function canMortgageProperty(state, playerId, propertyIndex) {
    requireState(state);
    if (["await_roll", "await_end", "await_debt"].indexOf(state.phase) === -1) return err("BAD_PHASE", "当前阶段不能抵押地产。");
    if (state.trade) return err("TRADE_PENDING", "请先完成或取消当前交易。");
    var te = checkOwnerTurn(state, playerId);
    if (te) return te;
    if (!isIndex(propertyIndex)) return err("BAD_PROPERTY", "地产编号无效。");
    var space = state.board[propertyIndex];
    var title = state.titles[propertyIndex];
    if (["property", "railroad", "utility"].indexOf(space.type) === -1) return err("NOT_PROPERTY", "「" + space.name + "」不是可抵押地产。");
    if (!title || title.owner !== playerId) return err("NOT_OWNER", "你还没有拥有「" + space.name + "」。");
    if (title.mortgaged) return err("ALREADY_MORTGAGED", "「" + space.name + "」已经抵押。");
    if (title.houses > 0) return err("HAS_BUILDINGS", "「" + space.name + "」上还有建筑，需先拆除。");
    if (space.group && groupHasBuildings(state, space.group)) return err("GROUP_HAS_BUILDINGS", "「" + space.name + "」所在色组还有建筑，需先卖清整组建筑才能抵押。");
    return ok({ value: getMortgageValue(space) });
  }

  function canUnmortgageProperty(state, playerId, propertyIndex) {
    requireState(state);
    if (["await_roll", "await_end", "await_debt"].indexOf(state.phase) === -1) return err("BAD_PHASE", "当前阶段不能赎回地产。");
    if (state.trade) return err("TRADE_PENDING", "请先完成或取消当前交易。");
    var te = checkOwnerTurn(state, playerId);
    if (te) return te;
    if (!isIndex(propertyIndex)) return err("BAD_PROPERTY", "地产编号无效。");
    var space = state.board[propertyIndex];
    var title = state.titles[propertyIndex];
    if (["property", "railroad", "utility"].indexOf(space.type) === -1) return err("NOT_PROPERTY", "「" + space.name + "」不是可赎回地产。");
    if (!title || title.owner !== playerId) return err("NOT_OWNER", "你还没有拥有「" + space.name + "」。");
    if (!title.mortgaged) return err("NOT_MORTGAGED", "「" + space.name + "」没有抵押。");
    var cost = getUnmortgageCost(state, propertyIndex);
    var player = state.players[playerId];
    if (player.cash < cost) return err("INSUFFICIENT_CASH", "现金不足：赎回「" + space.name + "」需要 " + cost + " " + CURRENCY + "（含 10% 利息）。");
    return ok({ cost: cost });
  }

  function tradePropertyError(state, playerId, propertyIndex) {
    if (!isIndex(propertyIndex)) return "地产编号无效：" + propertyIndex + "。";
    var space = state.board[propertyIndex];
    if (["property", "railroad", "utility"].indexOf(space.type) === -1) return "「" + space.name + "」不能交易。";
    var title = state.titles[propertyIndex];
    if (!title || title.owner !== playerId) return "「" + space.name + "」不属于 " + playerLabel(state, playerId) + "。";
    if (space.group) {
      var idxs = GROUPS[space.group].indices;
      for (var i = 0; i < idxs.length; i++) {
        var t = state.titles[idxs[i]];
        if (t && t.houses > 0) return "「" + space.name + "」所在色组有建筑，需先卖清整组建筑才能交易。";
      }
    } else if (title.houses > 0) {
      return "「" + space.name + "」上还有建筑，不能交易。";
    }
    return null;
  }
  /** 某地产是否可作为交易标的（不含阶段/现金/对方校验，供 UI 与交易校验复用）。 */
  function canTradeProperty(state, playerId, propertyIndex) {
    requireState(state);
    var pe = checkOwnerTurn(state, playerId);
    if (pe) return pe;
    var msg = tradePropertyError(state, playerId, propertyIndex);
    if (msg) return err("TRADE_PROPERTY", msg);
    return ok();
  }

  // --------------------------------------------------------------------------
  // 日志
  // --------------------------------------------------------------------------
  function pushLog(state, text, kind) {
    if (!Array.isArray(state.log)) state.log = [];
    state.logSeq = (state.logSeq || 0) + 1;
    state.log.push({ seq: state.logSeq, turn: state.turnNumber, actor: state.turn, kind: kind || "info", text: text });
    if (state.log.length > 120) state.log.splice(0, state.log.length - 120);
  }

  // --------------------------------------------------------------------------
  // 创建对局
  // --------------------------------------------------------------------------
  function normalizePlayers(options) {
    var raw;
    if (Array.isArray(options.players)) raw = options.players;
    else if (Array.isArray(options.names)) raw = options.names;
    else if (typeof options.players === "number" || typeof options.count === "number") {
      var count = typeof options.players === "number" ? options.players : options.count;
      raw = [];
      for (var i = 0; i < count; i++) raw.push("玩家" + (i + 1));
    } else raw = ["玩家1", "玩家2", "玩家3", "玩家4"];
    if (!Number.isInteger(raw.length) || raw.length < MIN_PLAYERS || raw.length > MAX_PLAYERS) fail("INVALID_PLAYERS", "大富翁需要 2–8 位玩家（当前 " + raw.length + " 位）。");
    return raw.map(function (name, i) {
      var clean = String(name == null ? "" : name).replace(/\s+/g, " ").trim().slice(0, 24);
      if (!clean) clean = "玩家" + (i + 1);
      var token = TOKENS[i % TOKENS.length];
      return {
        id: i, name: clean, token: token.id, color: token.color, shape: token.shape, tokenName: token.name,
        cash: START_CASH, position: 0, inJail: false, jailTurns: 0, bankrupt: false, jailCards: []
      };
    });
  }

  /**
   * 创建一局新游戏。
   * @param {{players?: (string|number), names?: string[], count?: number, rng?: Function|{next:Function}}} options
   */
  function createGame(options) {
    var opts;
    if (options == null) opts = {};
    else if (typeof options === "number") opts = { count: options };
    else if (Array.isArray(options)) opts = { names: options };
    else opts = options;
    if (!isPlainObject(opts)) fail("BAD_OPTIONS", "创建对局参数无效。");
    var rng = getRng(opts.rng);
    var players = normalizePlayers(opts);
    var chanceIds = shuffle(CHANCE_CARDS.map(function (c) { return c.id; }), rng);
    var fateIds = shuffle(FATE_CARDS.map(function (c) { return c.id; }), rng);
    var titles = [];
    for (var i = 0; i < BOARD_SIZE; i++) titles.push(null);
    var state = {
      schema: SCHEMA_VERSION,
      board: clone(BOARD),
      players: players,
      turn: 0,
      turnNumber: 1,
      phase: "await_roll",
      dice: { d1: 0, d2: 0, total: 0, isDouble: false, doublesCount: 0 },
      extraRoll: false,
      titles: titles,
      bank: { houses: HOUSE_SUPPLY, hotels: HOTEL_SUPPLY },
      decks: { chance: { draw: chanceIds, discard: [] }, fate: { draw: fateIds, discard: [] } },
      pending: null,
      auction: null,
      trade: null,
      lastCard: null,
      winnerId: null,
      bankruptOrder: [],
      log: [],
      logSeq: 0,
      revision: 0
    };
    pushLog(state, "对局开始：共 " + players.length + " 位玩家，每人初始 " + START_CASH + " " + CURRENCY + "；经过起点领取 " + GO_SALARY + "。", "start");
    return state;
  }

  // --------------------------------------------------------------------------
  // 行动者 / 阶段校验
  // --------------------------------------------------------------------------
  function requirePhase(state, phases, message) {
    if (phases.indexOf(state.phase) === -1) fail("BAD_PHASE", message || ("当前阶段不能执行该操作（" + state.phase + "）。"));
  }
  function readActorId(state, action, key, allowDefault) {
    var v = action[key];
    if (v == null) {
      if (allowDefault) v = state.turn;
      else fail("BAD_ACTOR", "缺少行动者 player。");
    }
    if (!Number.isInteger(v) || !state.players[v]) fail("BAD_ACTOR", "行动者编号无效：" + v + "。");
    return v;
  }
  /** 仅当前回合行动者可执行的动作；省略 player 时默认当前玩家。 */
  function requireTurnActor(state, action, key) {
    var k = key || "player";
    var id = readActorId(state, action, k, true);
    var p = state.players[id];
    if (p.bankrupt) fail("BANKRUPT", p.name + " 已破产，不能行动。");
    var active = state.players[state.turn];
    if (!active || active.bankrupt) fail("NO_ACTIVE_TURN", "当前回合没有可行动的玩家。");
    if (id !== state.turn) fail("NOT_YOUR_TURN", "现在是 " + active.name + " 的回合，还没轮到 " + p.name + "。");
    return p;
  }
  /** 必须显式给出行动者（如竞拍者、交易确认人），不能默认当前玩家。 */
  function requireExplicitActor(state, action, key) {
    var k = key || "player";
    if (action[k] == null) fail("BAD_ACTOR", "缺少行动者 " + k + "。");
    var id = readActorId(state, action, k, false);
    var p = state.players[id];
    if (p.bankrupt) fail("BANKRUPT", p.name + " 已破产，不能行动。");
    return p;
  }
  function requireClearPending(state) {
    if (state.pending) fail("PENDING_ACTION", "请先处理当前待办（购买/欠款）。");
    if (state.auction) fail("AUCTION_ACTIVE", "拍卖进行中，请先完成拍卖。");
    if (state.trade) fail("TRADE_PENDING", "请先完成或取消当前交易。");
  }

  // --------------------------------------------------------------------------
  // 移动 / 付款 / 入狱
  // --------------------------------------------------------------------------
  function moveForward(state, player, steps, options) {
    var opts = options || {};
    var from = player.position;
    var raw = from + steps;
    var laps = Math.floor(raw / BOARD_SIZE);
    player.position = ((raw % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
    if (opts.collectSalary !== false && laps > 0) {
      var bonus = GO_SALARY * laps;
      player.cash += bonus;
      pushLog(state, player.name + " 经过起点，领取 " + bonus + " " + CURRENCY + "。", "salary");
    }
    return laps;
  }
  function moveBackward(state, player, steps) {
    player.position = (((player.position - steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
  }
  function sendToJail(state, player, reason) {
    player.position = JAIL_INDEX;
    player.inJail = true;
    player.jailTurns = 0;
    state.extraRoll = false;
    state.pending = null;
    state.phase = "await_end";
    pushLog(state, player.name + " 被送进软陶看守所：" + reason + "。", "jail");
  }
  function finishRollResolution(state) {
    var active = state.players[state.turn];
    state.phase = (state.extraRoll && active && !active.bankrupt && !active.inJail) ? "await_roll" : "await_end";
  }
  /**
   * 向玩家收款；现金足够时立刻扣除并返回 true（由调用方决定后续阶段）；
   * 现金不足时进入 await_debt 并返回 false。
   */
  function charge(state, debtorId, amount, creditorId, reason, context) {
    var debtor = getPlayer(state, debtorId);
    if (!(amount > 0)) return true;
    if (debtor.cash >= amount) {
      debtor.cash -= amount;
      if (creditorId != null) {
        var creditor = getPlayer(state, creditorId);
        creditor.cash += amount;
        pushLog(state, debtor.name + " 为「" + reason + "」支付 " + amount + " " + CURRENCY + " 给 " + creditor.name + "。", "pay");
      } else {
        pushLog(state, debtor.name + " 为「" + reason + "」支付 " + amount + " " + CURRENCY + " 给银行。", "pay");
      }
      return true;
    }
    state.pending = {
      type: "debt", debtor: debtorId, creditor: creditorId == null ? null : creditorId,
      amount: amount, reason: reason, context: context || null
    };
    state.phase = "await_debt";
    pushLog(state, debtor.name + " 现金不足：需为「" + reason + "」支付 " + amount + " " + CURRENCY + "（还差 " + (amount - debtor.cash) + "）。可卖房/抵押筹款，或宣布破产。", "debt");
    return false;
  }

  // --------------------------------------------------------------------------
  // 卡牌
  // --------------------------------------------------------------------------
  function ensureDrawPile(state, kind, rng) {
    var deck = state.decks[kind];
    if (deck.draw.length === 0 && deck.discard.length > 0) {
      deck.draw = shuffle(deck.discard, rng);
      deck.discard = [];
      pushLog(state, (kind === "chance" ? "机会" : "命运") + "牌堆抽完，弃牌堆洗回牌堆。", "deck");
    }
  }
  function countBuildings(state, playerId) {
    var houses = 0, hotels = 0;
    for (var i = 0; i < BOARD_SIZE; i++) {
      var t = state.titles[i];
      if (!t || t.owner !== playerId) continue;
      if (t.houses === 5) hotels++;
      else if (t.houses > 0) houses += t.houses;
    }
    return { houses: houses, hotels: hotels };
  }
  function findNearest(state, from, type) {
    var best = null, bestDist = BOARD_SIZE + 1;
    for (var i = 0; i < BOARD_SIZE; i++) {
      var s = state.board[i];
      if (s.type !== type) continue;
      var d = (i - from + BOARD_SIZE) % BOARD_SIZE;
      if (d === 0) d = BOARD_SIZE;
      if (d < bestDist) { best = i; bestDist = d; }
    }
    return { index: best, distance: bestDist };
  }

  function applyCardEffect(state, player, card, env) {
    var e = card.effect;
    if (!e) { finishRollResolution(state); return; }
    var landingEnv = { rng: env.rng, depth: env.depth };
    if (e.type === "advance_to") {
      var steps = (e.space - player.position + BOARD_SIZE) % BOARD_SIZE;
      if (steps === 0 && e.space === 0) {
        player.cash += GO_SALARY;
        pushLog(state, player.name + " 直接抵达起点，领取 " + GO_SALARY + " " + CURRENCY + "。", "salary");
      } else if (steps > 0) {
        moveForward(state, player, steps);
      }
      resolveLanding(state, player, landingEnv);
      return;
    }
    if (e.type === "nearest") {
      var nearest = findNearest(state, player.position, e.target);
      if (nearest.index == null) { finishRollResolution(state); return; }
      moveForward(state, player, nearest.distance);
      landingEnv.utilityTenfold = e.target === "utility";
      landingEnv.railroadDouble = e.target === "railroad";
      resolveLanding(state, player, landingEnv);
      return;
    }
    if (e.type === "back") {
      moveBackward(state, player, e.steps);
      pushLog(state, player.name + " 向后退 " + e.steps + " 格，来到「" + state.board[player.position].name + "」。", "move");
      resolveLanding(state, player, landingEnv);
      return;
    }
    if (e.type === "goto_jail") {
      sendToJail(state, player, "「" + card.title + "」");
      return;
    }
    if (e.type === "collect") {
      player.cash += e.amount;
      pushLog(state, player.name + " 从银行领取 " + e.amount + " " + CURRENCY + "。", "gain");
      finishRollResolution(state);
      return;
    }
    if (e.type === "pay") {
      if (charge(state, player.id, e.amount, null, card.title)) finishRollResolution(state);
      return;
    }
    if (e.type === "repairs") {
      var c = countBuildings(state, player.id);
      var amount = c.houses * e.house + c.hotels * e.hotel;
      if (amount <= 0) {
        pushLog(state, player.name + " 没有房屋或旅馆，本次无需支付修缮费。", "card");
        finishRollResolution(state);
        return;
      }
      if (charge(state, player.id, amount, null, card.title)) finishRollResolution(state);
      return;
    }
    if (e.type === "get_out") {
      // 正常在 drawAndApplyCard 中已处理；这里兜底
      player.jailCards.push({ deck: "chance", id: card.id });
      finishRollResolution(state);
      return;
    }
    finishRollResolution(state);
  }

  function drawAndApplyCard(state, player, kind, env) {
    if (env.depth >= MAX_CARD_DEPTH) {
      pushLog(state, "卡牌连锁过深，本次抽牌效果不再继续结算。", "card");
      finishRollResolution(state);
      return;
    }
    ensureDrawPile(state, kind, env.rng);
    var deck = state.decks[kind];
    if (!deck.draw.length) {
      pushLog(state, (kind === "chance" ? "机会" : "命运") + "牌堆暂时没有可抽的牌，本次无事发生。", "card");
      finishRollResolution(state);
      return;
    }
    var id = deck.draw.shift();
    var card = getCard(kind, id);
    if (!card) {
      pushLog(state, "抽到一张无法识别的卡牌（" + id + "），本次无事发生。", "card");
      finishRollResolution(state);
      return;
    }
    state.lastCard = { kind: kind, id: id, title: card.title, text: card.text, playerId: player.id, turn: state.turnNumber };
    pushLog(state, player.name + " 抽到" + (kind === "chance" ? "机会" : "命运") + "「" + card.title + "」：" + card.text, "card");
    var nextEnv = { rng: env.rng, depth: env.depth + 1 };
    if (card.effect && card.effect.type === "get_out") {
      player.jailCards.push({ deck: kind, id: id });
      finishRollResolution(state);
      return;
    }
    applyCardEffect(state, player, card, nextEnv);
    deck.discard.push(id);
  }

  // --------------------------------------------------------------------------
  // 落地结算
  // --------------------------------------------------------------------------
  function resolveLanding(state, player, env) {
    var pos = player.position;
    var space = state.board[pos];
    if (!space) { finishRollResolution(state); return; }
    if (space.type === "property" || space.type === "railroad" || space.type === "utility") {
      var title = state.titles[pos];
      if (!title || title.owner == null) {
        state.pending = { type: "purchase", player: player.id, property: pos };
        state.phase = "await_purchase";
        pushLog(state, player.name + " 来到无主的「" + space.name + "」（" + space.price + " " + CURRENCY + "），可以买下或放弃拍卖。", "land");
        return;
      }
      if (title.owner === player.id) {
        pushLog(state, player.name + " 回到自己的「" + space.name + "」，不用付租。", "land");
        finishRollResolution(state);
        return;
      }
      if (title.mortgaged) {
        pushLog(state, "「" + space.name + "」处于抵押状态，本次不收租。", "land");
        finishRollResolution(state);
        return;
      }
      var owner = state.players[title.owner];
      if (!owner || owner.bankrupt) { finishRollResolution(state); return; }
      var rentOpts = {};
      if (env.utilityTenfold) rentOpts.utilityTenfold = true;
      if (env.railroadDouble) rentOpts.railroadDouble = true;
      var rent = getRent(state, pos, state.dice.total, rentOpts);
      if (rent <= 0) { finishRollResolution(state); return; }
      pushLog(state, player.name + " 停在 " + owner.name + " 的「" + space.name + "」，需支付租金 " + rent + " " + CURRENCY + "。", "land");
      if (charge(state, player.id, rent, owner.id, "租金 · " + space.name)) finishRollResolution(state);
      return;
    }
    if (space.type === "tax") {
      pushLog(state, player.name + " 停在「" + space.name + "」，需缴税 " + space.amount + " " + CURRENCY + "。", "land");
      if (charge(state, player.id, space.amount, null, space.name)) finishRollResolution(state);
      return;
    }
    if (space.type === "chance" || space.type === "fate") {
      drawAndApplyCard(state, player, space.type, env);
      return;
    }
    if (space.type === "go_to_jail") {
      sendToJail(state, player, "停在「前往看守所」");
      return;
    }
    if (space.type === "go") {
      pushLog(state, player.name + " 停在起点。", "land");
      finishRollResolution(state);
      return;
    }
    if (space.type === "jail") {
      pushLog(state, player.name + " 只是路过看守所（探监），不受影响。", "land");
      finishRollResolution(state);
      return;
    }
    if (space.type === "free_parking") {
      pushLog(state, player.name + " 在星屑广场免费休息，什么也不会发生。", "land");
      finishRollResolution(state);
      return;
    }
    finishRollResolution(state);
  }

  // --------------------------------------------------------------------------
  // 拍卖
  // --------------------------------------------------------------------------
  function nextAuctionBidder(state, afterId) {
    var n = state.players.length;
    var a = state.auction;
    for (var step = 1; step <= n; step++) {
      var id = (afterId + step) % n;
      if (!state.players[id].bankrupt && a.activeBidders.indexOf(id) !== -1) return id;
    }
    return null;
  }
  function startAuction(state, propertyIndex) {
    var space = state.board[propertyIndex];
    var n = state.players.length;
    var eligible = [];
    for (var step = 0; step < n; step++) {
      var id = (state.turn + step) % n;
      if (!state.players[id].bankrupt) eligible.push(id);
    }
    if (!eligible.length) fail("NO_BIDDERS", "没有可以参与拍卖的玩家。");
    state.pending = null;
    state.phase = "auction";
    state.auction = {
      property: propertyIndex,
      bid: 0,
      highBidder: null,
      highBidderSeat: null,
      activeBidders: eligible,
      currentBidder: eligible[0],
      minIncrement: AUCTION_INCREMENT,
      startedBy: state.turn,
      passed: []
    };
    pushLog(state, "「" + space.name + "」进入拍卖：起拍价 " + AUCTION_INCREMENT + " " + CURRENCY + "，每次加价至少 " + AUCTION_INCREMENT + "；依次出价或放弃。", "auction");
  }
  function finishAuction(state, winnerId, price) {
    var a = state.auction;
    var prop = a.property;
    var space = state.board[prop];
    var winner = state.players[winnerId];
    winner.cash -= price;
    state.titles[prop] = { owner: winnerId, mortgaged: false, houses: 0 };
    state.auction = null;
    state.pending = null;
    pushLog(state, "拍卖成交：" + winner.name + " 以 " + price + " " + CURRENCY + " 拍下「" + space.name + "」。", "auction");
    finishRollResolution(state);
  }
  function noSaleAuction(state) {
    var a = state.auction;
    var space = state.board[a.property];
    state.auction = null;
    state.pending = null;
    pushLog(state, "无人出价，「" + space.name + "」流拍并留在银行。", "auction");
    finishRollResolution(state);
  }

  // --------------------------------------------------------------------------
  // 交易
  // --------------------------------------------------------------------------
  function normalizeCash(v, label) {
    if (v == null) return 0;
    if (!Number.isInteger(v) || v < 0 || v > 1000000000) fail("BAD_TRADE", label + "必须是 0 或正整数。");
    return v;
  }
  function normalizePropertyList(v, label) {
    if (v == null) return [];
    if (!Array.isArray(v)) fail("BAD_TRADE", label + "必须是地产编号数组。");
    var out = [];
    for (var i = 0; i < v.length; i++) {
      var p = v[i];
      if (!isIndex(p)) fail("BAD_TRADE", label + "包含无效地产编号：" + p + "。");
      if (out.indexOf(p) !== -1) fail("BAD_TRADE", label + "不能重复包含同一地产（" + p + "）。");
      out.push(p);
    }
    out.sort(function (a, b) { return a - b; });
    return out;
  }
  function proposeShape(state, action) {
    var from = action.from == null ? state.turn : action.from;
    if (!Number.isInteger(from) || !state.players[from]) fail("BAD_ACTOR", "交易发起者无效。");
    var to = action.to;
    if (!Number.isInteger(to) || !state.players[to]) fail("BAD_ACTOR", "请选择有效的交易对象。");
    return {
      from: from, to: to,
      offerCash: normalizeCash(action.offerCash, "你付出的现金"),
      offerProperties: normalizePropertyList(action.offerProperties, "你付出的地产"),
      requestCash: normalizeCash(action.requestCash, "你索取的现金"),
      requestProperties: normalizePropertyList(action.requestProperties, "你索取的地产")
    };
  }
  function validateTradeProposal(state, t) {
    if (!t || !Number.isInteger(t.from) || !Number.isInteger(t.to)) return err("BAD_TRADE", "交易内容不完整。");
    var from = state.players[t.from];
    var to = state.players[t.to];
    if (!from || !to) return err("BAD_PLAYER", "交易双方必须是有效玩家。");
    if (from.id === to.id) return err("BAD_TRADE", "不能和自己交易。");
    if (from.bankrupt || to.bankrupt) return err("BANKRUPT", "破产玩家不能参与交易。");
    if (state.turn !== t.from) return err("NOT_YOUR_TURN", "只有当前行动玩家可以发起交易。");
    if (["await_roll", "await_end"].indexOf(state.phase) === -1) return err("BAD_PHASE", "交易只能由当前行动玩家在掷骰前或行动后发起；拍卖、购买和欠款结算期间不能交易。");
    if (state.pending || state.auction) return err("PENDING_ACTION", "请先处理当前待办，再发起交易。");
    if (t.offerCash < 0 || t.requestCash < 0) return err("BAD_TRADE", "现金数额不能为负。");
    var allProps = t.offerProperties.concat(t.requestProperties);
    if (allProps.some(function (p, i) { return allProps.indexOf(p) !== i; })) return err("BAD_TRADE", "同一地产不能同时出现在交易的两侧或重复出现。");
    if (t.offerCash === 0 && t.requestCash === 0 && !t.offerProperties.length && !t.requestProperties.length) return err("BAD_TRADE", "交易至少需要一项现金或地产。");
    var i;
    for (i = 0; i < t.offerProperties.length; i++) {
      var e1 = tradePropertyError(state, t.from, t.offerProperties[i]);
      if (e1) return err("TRADE_PROPERTY", e1);
    }
    for (i = 0; i < t.requestProperties.length; i++) {
      var e2 = tradePropertyError(state, t.to, t.requestProperties[i]);
      if (e2) return err("TRADE_PROPERTY", e2);
    }
    var interestFrom = 0, interestTo = 0;
    for (i = 0; i < t.requestProperties.length; i++) {
      var tr = state.titles[t.requestProperties[i]];
      if (tr && tr.mortgaged) interestFrom += Math.ceil(getMortgageValue(state.board[t.requestProperties[i]]) * MORTGAGE_INTEREST_RATE);
    }
    for (i = 0; i < t.offerProperties.length; i++) {
      var toT = state.titles[t.offerProperties[i]];
      if (toT && toT.mortgaged) interestTo += Math.ceil(getMortgageValue(state.board[t.offerProperties[i]]) * MORTGAGE_INTEREST_RATE);
    }
    var fromAfter = from.cash - t.offerCash + t.requestCash - interestFrom;
    var toAfter = to.cash - t.requestCash + t.offerCash - interestTo;
    if (fromAfter < 0) {
      return err("INSUFFICIENT_CASH", from.name + " 现金不足以完成交易（报价 " + t.offerCash + "，收 " + t.requestCash + "，抵押过户利息 " + interestFrom + "）。");
    }
    if (toAfter < 0) {
      return err("INSUFFICIENT_CASH", to.name + " 现金不足以完成交易（报价 " + t.requestCash + "，收 " + t.offerCash + "，抵押过户利息 " + interestTo + "）。");
    }
    return ok({ interestFrom: interestFrom, interestTo: interestTo });
  }
  function namesList(state, indices) {
    return indices.map(function (i) { return "「" + state.board[i].name + "」"; }).join("、");
  }
  function describeTrade(state, trade) {
    if (!trade) return "没有待确认的交易。";
    var fromName = playerLabel(state, trade.from), toName = playerLabel(state, trade.to);
    var give = [];
    if (trade.offerCash > 0) give.push(trade.offerCash + " " + CURRENCY);
    if (trade.offerProperties && trade.offerProperties.length) give.push(namesList(state, trade.offerProperties));
    var want = [];
    if (trade.requestCash > 0) want.push(trade.requestCash + " " + CURRENCY);
    if (trade.requestProperties && trade.requestProperties.length) want.push(namesList(state, trade.requestProperties));
    return fromName + " 付出 " + (give.length ? give.join(" + ") : "无") + "，换取 " + (want.length ? want.join(" + ") : "无") + "（" + toName + " 需确认）。";
  }

  // --------------------------------------------------------------------------
  // 破产
  // --------------------------------------------------------------------------
  function sellAllBuildingsForced(state, playerId) {
    var proceeds = 0;
    for (var i = 0; i < BOARD_SIZE; i++) {
      var space = state.board[i];
      var t = state.titles[i];
      if (!t || t.owner !== playerId || !t.houses) continue;
      if (space.type !== "property") { t.houses = 0; continue; }
      var h = t.houses;
      if (h === 5) {
        state.bank.hotels += 1;
        state.bank.houses += 4;
        proceeds += Math.floor(space.houseCost * 5 / 2);
      } else {
        state.bank.houses += h;
        proceeds += h * Math.floor(space.houseCost / 2);
      }
      t.houses = 0;
    }
    return proceeds;
  }
  function returnJailCardsToDecks(state, player, toCreditor) {
    if (!player.jailCards || !player.jailCards.length) return;
    if (toCreditor) {
      player.jailCards.forEach(function (c) { state.players[toCreditor].jailCards.push(c); });
    } else {
      player.jailCards.forEach(function (c) {
        var deck = state.decks[c.deck];
        if (deck) deck.discard.push(c.id);
      });
    }
    player.jailCards = [];
  }
  function eliminatePlayer(state, debtorId, creditorId) {
    var debtor = state.players[debtorId];
    var creditor = creditorId == null ? null : state.players[creditorId];
    if (creditor) creditorId = creditor.id;
    var propIndices = getPlayerProperties(state, debtorId);
    if (creditor) {
      var proceeds = sellAllBuildingsForced(state, debtorId);
      debtor.cash += proceeds;
      var cashToCreditor = debtor.cash;
      debtor.cash = 0;
      creditor.cash += cashToCreditor;
      // 先把现金交给债主，再处理抵押地产的 10% 过户利息
      for (var i = 0; i < propIndices.length; i++) {
        var idx = propIndices[i];
        var space = state.board[idx];
        var title = state.titles[idx];
        if (!title || title.owner !== debtorId) continue;
        if (title.mortgaged) {
          var interest = Math.ceil(getMortgageValue(space) * MORTGAGE_INTEREST_RATE);
          if (creditor.cash >= interest) {
            creditor.cash -= interest;
            title.owner = creditorId;
            pushLog(state, "「" + space.name + "」转给 " + creditor.name + "，其支付抵押过户利息 " + interest + " " + CURRENCY + " 给银行。", "bankrupt");
          } else {
            title.owner = null;
            title.mortgaged = false;
            title.houses = 0;
            pushLog(state, creditor.name + " 现金不足以支付「" + space.name + "」的抵押过户利息，该地产由银行收回并解除抵押。", "bankrupt");
          }
        } else {
          title.owner = creditorId;
          title.houses = 0;
        }
      }
      returnJailCardsToDecks(state, debtor, creditorId);
      pushLog(state, debtor.name + " 宣布破产，现金与地产由 " + creditor.name + " 接收。", "bankrupt");
    } else {
      // 欠银行 / 认输：资产直接由银行回收，不逐项拍卖；建筑回库、押品解除抵押。
      for (var j = 0; j < propIndices.length; j++) {
        var pidx = propIndices[j];
        var sp = state.board[pidx];
        var tt = state.titles[pidx];
        if (!tt || tt.owner !== debtorId) continue;
        if (tt.houses === 5) { state.bank.hotels += 1; state.bank.houses += 4; }
        else if (tt.houses > 0) { state.bank.houses += tt.houses; }
        tt.owner = null;
        tt.mortgaged = false;
        tt.houses = 0;
      }
      debtor.cash = 0;
      returnJailCardsToDecks(state, debtor, null);
      pushLog(state, debtor.name + " 宣布破产，资产由银行直接回收（不逐项拍卖）。", "bankrupt");
    }
    debtor.bankrupt = true;
    debtor.inJail = false;
    debtor.jailTurns = 0;
    debtor.cash = 0;
    debtor.jailCards = [];
    if (!Array.isArray(state.bankruptOrder)) state.bankruptOrder = [];
    state.bankruptOrder.push(debtorId);
  }

  function advanceTurn(state, afterId) {
    var next = nextActivePlayer(state, afterId);
    if (!next) {
      state.phase = "game_over";
      state.pending = null;
      state.auction = null;
      state.trade = null;
      return;
    }
    state.turn = next.id;
    state.turnNumber += 1;
    state.dice = { d1: 0, d2: 0, total: 0, isDouble: false, doublesCount: 0 };
    state.extraRoll = false;
    state.pending = null;
    state.auction = null;
    state.trade = null;
    state.phase = "await_roll";
    pushLog(state, "轮到 " + next.name + " 行动（第 " + state.turnNumber + " 回合）。", "turn");
  }

  /** 破产/认输后的公共收尾：判断胜利，否则跳到下一位存活玩家。 */
  function finishElimination(state, afterId) {
    var active = getActivePlayers(state);
    if (active.length <= 1) {
      state.phase = "game_over";
      state.pending = null;
      state.auction = null;
      state.trade = null;
      state.extraRoll = false;
      state.winnerId = active.length === 1 ? active[0].id : null;
      state.dice = { d1: 0, d2: 0, total: 0, isDouble: false, doublesCount: 0 };
      pushLog(state, active.length === 1
        ? "本局结束：" + active[0].name + " 是最后一位未破产的玩家，获得胜利！"
        : "本局结束：所有玩家都已破产。", "win");
      return;
    }
    advanceTurn(state, afterId);
  }

  // --------------------------------------------------------------------------
  // 动作 handlers（修改 applyAction 传入的 state 副本）
  // --------------------------------------------------------------------------
  function handleRollDice(state, action, opts) {
    requirePhase(state, ["await_roll"], "现在不是掷骰阶段（" + state.phase + "）。");
    requireClearPending(state);
    var actor = requireTurnActor(state, action, "player");
    var rng = getRng(opts && opts.rng);
    var d1, d2, total, isDouble;

    if (actor.inJail) {
      state.extraRoll = false;
      d1 = rollDie(rng); d2 = rollDie(rng); total = d1 + d2; isDouble = d1 === d2;
      state.dice = { d1: d1, d2: d2, total: total, isDouble: isDouble, doublesCount: 0 };
      pushLog(state, actor.name + " 在看守所掷出 " + d1 + " + " + d2 + " = " + total + (isDouble ? "（双数）" : "") + "。", "roll");
      if (isDouble) {
        actor.inJail = false;
        actor.jailTurns = 0;
        state.extraRoll = false;
        pushLog(state, actor.name + " 掷出双数，走出看守所；本次不再额外掷骰。", "jail");
        moveForward(state, actor, total);
        resolveLanding(state, actor, { rng: rng, depth: 0 });
        return;
      }
      actor.jailTurns += 1;
      if (actor.jailTurns >= JAIL_MAX_TURNS) {
        pushLog(state, actor.name + " 第三次未掷出双数，必须缴纳 " + JAIL_FINE + " " + CURRENCY + " 保释金后才能移动。", "jail");
        if (charge(state, actor.id, JAIL_FINE, null, "看守所保释金", { kind: "jailThirdFail", moveTotal: total })) {
          actor.inJail = false;
          actor.jailTurns = 0;
          pushLog(state, actor.name + " 缴清保释金，走出看守所。", "jail");
          moveForward(state, actor, total);
          resolveLanding(state, actor, { rng: rng, depth: 0 });
        }
        return;
      }
      pushLog(state, actor.name + " 未掷出双数，继续留在看守所（第 " + actor.jailTurns + " 次尝试）。", "jail");
      state.extraRoll = false;
      state.phase = "await_end";
      return;
    }

    d1 = rollDie(rng); d2 = rollDie(rng); total = d1 + d2; isDouble = d1 === d2;
    var prevDoubles = state.dice && Number.isFinite(state.dice.doublesCount) ? state.dice.doublesCount : 0;
    var doublesCount = isDouble ? prevDoubles + 1 : 0;
    state.dice = { d1: d1, d2: d2, total: total, isDouble: isDouble, doublesCount: doublesCount };
    pushLog(state, actor.name + " 掷出 " + d1 + " + " + d2 + " = " + total + (isDouble ? "（双数）" : "") + "。", "roll");
    if (isDouble && doublesCount >= 3) {
      sendToJail(state, actor, "连续三次掷出双数");
      return;
    }
    state.extraRoll = isDouble;
    moveForward(state, actor, total);
    resolveLanding(state, actor, { rng: rng, depth: 0 });
  }

  function handleBuyProperty(state, action) {
    requirePhase(state, ["await_purchase"], "现在没有等待购买的地产。");
    var actor = requireTurnActor(state, action, "player");
    var pending = state.pending;
    if (!pending || pending.type !== "purchase") fail("NO_PENDING_PURCHASE", "没有待购买的地产。");
    if (pending.player !== actor.id) fail("NOT_PURCHASE_OWNER", "这块地不是由 " + actor.name + " 决定是否购买。");
    var idx = pending.property;
    if (!isIndex(idx)) fail("BAD_PROPERTY", "待购买地产编号无效。");
    var space = state.board[idx];
    var title = state.titles[idx];
    if (title && title.owner != null) fail("ALREADY_OWNED", "「" + space.name + "」已经有主人了。");
    if (actor.cash < space.price) fail("INSUFFICIENT_CASH", "现金不足 " + space.price + " " + CURRENCY + "，无法买下「" + space.name + "」；请放弃并拍卖。");
    actor.cash -= space.price;
    state.titles[idx] = { owner: actor.id, mortgaged: false, houses: 0 };
    state.pending = null;
    pushLog(state, actor.name + " 以 " + space.price + " " + CURRENCY + " 买下「" + space.name + "」。", "buy");
    finishRollResolution(state);
  }

  function handleDeclinePurchase(state, action) {
    requirePhase(state, ["await_purchase"], "现在没有等待购买的地产。");
    var actor = requireTurnActor(state, action, "player");
    var pending = state.pending;
    if (!pending || pending.type !== "purchase") fail("NO_PENDING_PURCHASE", "没有待购买的地产。");
    if (pending.player !== actor.id) fail("NOT_PURCHASE_OWNER", "这块地不是由 " + actor.name + " 决定是否购买。");
    var idx = pending.property;
    var title = state.titles[idx];
    if (title && title.owner != null) fail("ALREADY_OWNED", "「" + state.board[idx].name + "」已经有主人了。");
    startAuction(state, idx);
  }

  function handleAuctionBid(state, action) {
    requirePhase(state, ["auction"], "当前没有进行中的拍卖。");
    var a = state.auction;
    if (!a) fail("NO_AUCTION", "当前没有进行中的拍卖。");
    var actor = requireExplicitActor(state, action, "player");
    if (a.currentBidder !== actor.id) fail("NOT_CURRENT_BIDDER", "现在轮到 " + playerLabel(state, a.currentBidder) + " 出价或放弃。");
    var amount = action.amount;
    var min = a.bid + a.minIncrement;
    if (!Number.isInteger(amount)) fail("BAD_BID", "出价必须是整数。");
    if (amount < min) fail("BID_TOO_LOW", "出价至少为 " + min + " " + CURRENCY + "。");
    if (amount > actor.cash) fail("INSUFFICIENT_CASH", actor.name + " 的现金不足 " + amount + " " + CURRENCY + "，只能出更低价格或放弃。");
    a.bid = amount;
    a.highBidder = actor.id;
    a.highBidderSeat = actor.id;
    pushLog(state, actor.name + " 出价 " + amount + " " + CURRENCY + "。", "auction");
    if (a.activeBidders.length === 1) {
      finishAuction(state, actor.id, amount);
      return;
    }
    var nextId = nextAuctionBidder(state, actor.id);
    if (nextId == null) {
      finishAuction(state, actor.id, amount);
      return;
    }
    a.currentBidder = nextId;
  }

  function handleAuctionPass(state, action) {
    requirePhase(state, ["auction"], "当前没有进行中的拍卖。");
    var a = state.auction;
    if (!a) fail("NO_AUCTION", "当前没有进行中的拍卖。");
    var actor = requireExplicitActor(state, action, "player");
    if (a.currentBidder !== actor.id) fail("NOT_CURRENT_BIDDER", "现在轮到 " + playerLabel(state, a.currentBidder) + " 出价或放弃。");
    if (a.highBidder === actor.id) fail("HIGH_BIDDER_WAIT", "你是当前最高出价者，不能放弃；请等待其他玩家出价或放弃。");
    var pos = a.activeBidders.indexOf(actor.id);
    if (pos === -1) fail("NOT_BIDDER", actor.name + " 已经不在本次拍卖中。");
    a.activeBidders.splice(pos, 1);
    a.passed.push(actor.id);
    pushLog(state, actor.name + " 放弃竞拍。", "auction");
    if (a.activeBidders.length === 0) {
      noSaleAuction(state);
      return;
    }
    if (a.activeBidders.length === 1) {
      var remainingId = a.activeBidders[0];
      a.currentBidder = remainingId;
      if (a.highBidder != null) {
        // 只剩最高出价者，成交
        finishAuction(state, a.highBidder, a.bid);
        return;
      }
      pushLog(state, "只剩 " + playerLabel(state, remainingId) + " 还在场：可以出价至少 " + (a.bid + a.minIncrement) + " " + CURRENCY + "，或放弃。", "auction");
      return;
    }
    var nextId = nextAuctionBidder(state, actor.id);
    if (nextId == null) {
      // 理论上只会在只剩最高出价者时出现，交给上面分支；这里防御性流拍
      noSaleAuction(state);
      return;
    }
    a.currentBidder = nextId;
  }

  function handleBuildHouse(state, action) {
    var actor = requireTurnActor(state, action, "player");
    var prop = action.property;
    var res = canBuildHouse(state, actor.id, prop);
    if (!res.ok) fail(res.code, res.error);
    var space = state.board[prop];
    var title = state.titles[prop];
    actor.cash -= space.houseCost;
    if (title.houses === 4) {
      title.houses = 5;
      state.bank.hotels -= 1;
      state.bank.houses += 4;
      pushLog(state, actor.name + " 在「" + space.name + "」把 4 栋房升级为旅馆，支付 " + space.houseCost + " " + CURRENCY + "（4 栋房回库，银行旅馆 -1）。", "build");
    } else {
      title.houses += 1;
      state.bank.houses -= 1;
      pushLog(state, actor.name + " 在「" + space.name + "」盖起第 " + title.houses + " 栋房，支付 " + space.houseCost + " " + CURRENCY + "。", "build");
    }
  }

  function handleSellBuilding(state, action) {
    var actor = requireTurnActor(state, action, "player");
    var prop = action.property;
    var res = canSellBuilding(state, actor.id, prop);
    if (!res.ok) fail(res.code, res.error);
    var space = state.board[prop];
    var title = state.titles[prop];
    var refund;
    if (title.houses === 5) {
      if (state.bank.houses >= 4) {
        state.bank.houses -= 4;
        state.bank.hotels += 1;
        title.houses = 4;
        refund = Math.floor(space.houseCost / 2);
        pushLog(state, actor.name + " 把「" + space.name + "」的旅馆降回 4 栋房，回收 " + refund + " " + CURRENCY + "（旅馆回库，银行房 -4）。", "sell");
      } else {
        state.bank.houses += 4;
        state.bank.hotels += 1;
        title.houses = 0;
        refund = Math.floor(space.houseCost * 5 / 2);
        pushLog(state, actor.name + " 因银行房源不足，把「" + space.name + "」的旅馆整栋卖回银行，回收 " + refund + " " + CURRENCY + "（4 栋房与旅馆回库）。", "sell");
      }
    } else {
      title.houses -= 1;
      state.bank.houses += 1;
      refund = Math.floor(space.houseCost / 2);
      pushLog(state, actor.name + " 拆除「" + space.name + "」1 栋房，回收 " + refund + " " + CURRENCY + "。", "sell");
    }
    actor.cash += refund;
  }

  function handleMortgageProperty(state, action) {
    var actor = requireTurnActor(state, action, "player");
    var prop = action.property;
    var res = canMortgageProperty(state, actor.id, prop);
    if (!res.ok) fail(res.code, res.error);
    var space = state.board[prop];
    var title = state.titles[prop];
    title.mortgaged = true;
    actor.cash += res.value;
    pushLog(state, actor.name + " 抵押「" + space.name + "」，获得 " + res.value + " " + CURRENCY + "（赎回需加 10% 利息）。", "mortgage");
  }

  function handleUnmortgageProperty(state, action) {
    var actor = requireTurnActor(state, action, "player");
    var prop = action.property;
    var res = canUnmortgageProperty(state, actor.id, prop);
    if (!res.ok) fail(res.code, res.error);
    var space = state.board[prop];
    var title = state.titles[prop];
    actor.cash -= res.cost;
    title.mortgaged = false;
    pushLog(state, actor.name + " 支付 " + res.cost + " " + CURRENCY + "（含 10% 利息）赎回「" + space.name + "」。", "unmortgage");
  }

  function handleProposeTrade(state, action) {
    var shape = proposeShape(state, action);
    if (shape.from !== state.turn) fail("NOT_YOUR_TURN", "只有当前行动玩家可以发起交易。");
    if (state.trade) fail("TRADE_PENDING", "已有一笔交易等待确认，请先接受、拒绝或撤回。");
    if (state.phase !== "await_roll" && state.phase !== "await_end") fail("BAD_PHASE", "交易只能由当前行动玩家在掷骰前或行动后发起；拍卖、购买和欠款结算期间不能交易。");
    if (state.pending || state.auction) fail("PENDING_ACTION", "请先处理当前待办，再发起交易。");
    var res = validateTradeProposal(state, shape);
    if (!res.ok) fail(res.code, res.error);
    shape.id = "trade-" + state.turnNumber + "-" + (state.revision + 1);
    shape.interestFrom = res.interestFrom;
    shape.interestTo = res.interestTo;
    state.trade = shape;
    pushLog(state, playerLabel(state, shape.from) + " 向 " + playerLabel(state, shape.to) + " 发起交易：" + describeTrade(state, shape), "trade");
  }

  function executeTrade(state) {
    var t = state.trade;
    var res = validateTradeProposal(state, t);
    if (!res.ok) fail(res.code, res.error);
    var from = state.players[t.from];
    var to = state.players[t.to];
    var i;
    for (i = 0; i < t.offerProperties.length; i++) state.titles[t.offerProperties[i]].owner = t.to;
    for (i = 0; i < t.requestProperties.length; i++) state.titles[t.requestProperties[i]].owner = t.from;
    from.cash = from.cash - t.offerCash + t.requestCash - res.interestFrom;
    to.cash = to.cash - t.requestCash + t.offerCash - res.interestTo;
    pushLog(state, "交易成交：" + describeTrade(state, t), "trade");
    if (res.interestFrom > 0) pushLog(state, from.name + " 为收到的抵押地产支付过户利息 " + res.interestFrom + " " + CURRENCY + " 给银行。", "trade");
    if (res.interestTo > 0) pushLog(state, to.name + " 为收到的抵押地产支付过户利息 " + res.interestTo + " " + CURRENCY + " 给银行。", "trade");
    state.trade = null;
  }

  function handleAcceptTrade(state, action) {
    if (!state.trade) fail("NO_TRADE", "当前没有待确认的交易。");
    var actor = requireExplicitActor(state, action, "player");
    if (actor.id !== state.trade.to) fail("NOT_TRADE_RECIPIENT", "只有交易对象 " + playerLabel(state, state.trade.to) + " 可以接受这笔交易。");
    executeTrade(state);
  }
  function handleRejectTrade(state, action) {
    if (!state.trade) fail("NO_TRADE", "当前没有待确认的交易。");
    var actor = requireExplicitActor(state, action, "player");
    if (actor.id !== state.trade.to) fail("NOT_TRADE_RECIPIENT", "只有交易对象 " + playerLabel(state, state.trade.to) + " 可以拒绝这笔交易。");
    pushLog(state, actor.name + " 拒绝了交易。", "trade");
    state.trade = null;
  }
  function handleCancelTrade(state, action) {
    if (!state.trade) fail("NO_TRADE", "当前没有待确认的交易。");
    var actor = requireExplicitActor(state, action, "player");
    if (actor.id !== state.trade.from) fail("NOT_TRADE_OWNER", "只有发起者 " + playerLabel(state, state.trade.from) + " 可以撤回交易。");
    pushLog(state, actor.name + " 撤回了交易。", "trade");
    state.trade = null;
  }

  function handlePayJailBail(state, action) {
    requirePhase(state, ["await_roll"], "只有掷骰前（await_roll）才能主动交保释金。");
    requireClearPending(state);
    var actor = requireTurnActor(state, action, "player");
    if (!actor.inJail) fail("NOT_IN_JAIL", actor.name + " 现在不在看守所里。");
    if (actor.cash < JAIL_FINE) fail("INSUFFICIENT_CASH", "现金不足 " + JAIL_FINE + " " + CURRENCY + "，无法主动保释；可以尝试掷双数或使用软陶通行证。");
    actor.cash -= JAIL_FINE;
    actor.inJail = false;
    actor.jailTurns = 0;
    pushLog(state, actor.name + " 支付 " + JAIL_FINE + " " + CURRENCY + " 保释金，走出看守所，准备掷骰。", "jail");
  }

  function handleUseJailCard(state, action) {
    requirePhase(state, ["await_roll"], "只有掷骰前（await_roll）才能使用软陶通行证。");
    requireClearPending(state);
    var actor = requireTurnActor(state, action, "player");
    if (!actor.inJail) fail("NOT_IN_JAIL", actor.name + " 现在不在看守所里。");
    if (!actor.jailCards || !actor.jailCards.length) fail("NO_JAIL_CARD", actor.name + " 没有软陶通行证。");
    var card = actor.jailCards.pop();
    var deck = state.decks[card.deck];
    if (deck) deck.discard.push(card.id);
    actor.inJail = false;
    actor.jailTurns = 0;
    pushLog(state, actor.name + " 使用软陶通行证走出看守所，准备掷骰。", "jail");
  }

  // handlePayDebt 需要 opts.rng（看守所第三次失败后付款并移动可能触发抽牌/重洗）。
  function handlePayDebtWithOpts(state, action, opts) {
    requirePhase(state, ["await_debt"], "现在没有需要支付的欠款。");
    var actor = requireTurnActor(state, action, "player");
    var pending = state.pending;
    if (!pending || pending.type !== "debt") fail("NO_DEBT", "当前没有待支付的欠款。");
    if (pending.debtor !== actor.id) fail("NOT_DEBTOR", "这笔欠款不是 " + actor.name + " 的。");
    if (actor.cash < pending.amount) fail("INSUFFICIENT_CASH", "现金还差 " + (pending.amount - actor.cash) + " " + CURRENCY + "，请继续卖房/抵押筹款，或宣布破产。");
    var amount = pending.amount, creditorId = pending.creditor, reason = pending.reason, context = pending.context;
    actor.cash -= amount;
    if (creditorId != null) {
      var creditor = state.players[creditorId];
      if (creditor) creditor.cash += amount;
      pushLog(state, actor.name + " 为「" + reason + "」支付 " + amount + " " + CURRENCY + " 给 " + (creditor ? creditor.name : "债主") + "。", "pay");
    } else {
      pushLog(state, actor.name + " 为「" + reason + "」支付 " + amount + " " + CURRENCY + " 给银行。", "pay");
    }
    state.pending = null;
    if (context && context.kind === "jailThirdFail") {
      state.extraRoll = false;
      actor.inJail = false;
      actor.jailTurns = 0;
      pushLog(state, actor.name + " 缴清保释金，走出看守所。", "jail");
      moveForward(state, actor, context.moveTotal);
      resolveLanding(state, actor, { rng: getRng(opts && opts.rng), depth: 0 });
      return;
    }
    finishRollResolution(state);
  }

  function handleDeclareBankruptcy(state, action) {
    requirePhase(state, ["await_debt"], "只有在欠款无法支付时才能宣布破产；主动退出请用认输。");
    var actor = requireTurnActor(state, action, "player");
    var pending = state.pending;
    if (!pending || pending.type !== "debt") fail("NO_DEBT", "当前没有待支付的欠款。");
    if (pending.debtor !== actor.id) fail("NOT_DEBTOR", "这笔欠款不是 " + actor.name + " 的。");
    var oldTurn = state.turn;
    state.pending = null;
    eliminatePlayer(state, actor.id, pending.creditor);
    finishElimination(state, oldTurn);
  }

  function handleResign(state, action) {
    requirePhase(state, ["await_roll", "await_end"], "只能在当前回合的掷骰前或行动后认输；欠款时请宣布破产。");
    requireClearPending(state);
    var actor = requireTurnActor(state, action, "player");
    var oldTurn = state.turn;
    eliminatePlayer(state, actor.id, null);
    pushLog(state, actor.name + " 认输退出本局。", "resign");
    finishElimination(state, oldTurn);
  }

  function handleEndTurn(state, action) {
    requirePhase(state, ["await_end"], "现在不能结束回合（" + state.phase + "）。");
    var actor = requireTurnActor(state, action, "player");
    if (state.pending || state.auction || state.trade) fail("ACTION_BLOCKED", "还有待处理事项，不能结束回合。");
    if (state.extraRoll && !actor.inJail) fail("MUST_ROLL_AGAIN", "掷出双数，必须再掷一次骰子后才能结束回合。");
    advanceTurn(state, actor.id);
  }

  var HANDLERS = {
    rollDice: handleRollDice,
    buyProperty: handleBuyProperty,
    declinePurchase: handleDeclinePurchase,
    auctionBid: handleAuctionBid,
    auctionPass: handleAuctionPass,
    buildHouse: handleBuildHouse,
    sellBuilding: handleSellBuilding,
    mortgageProperty: handleMortgageProperty,
    unmortgageProperty: handleUnmortgageProperty,
    proposeTrade: handleProposeTrade,
    acceptTrade: handleAcceptTrade,
    rejectTrade: handleRejectTrade,
    cancelTrade: handleCancelTrade,
    payJailBail: handlePayJailBail,
    useJailCard: handleUseJailCard,
    payDebt: handlePayDebtWithOpts,
    declareBankruptcy: handleDeclareBankruptcy,
    resign: handleResign,
    endTurn: handleEndTurn
  };

  // --------------------------------------------------------------------------
  // 公共动作入口
  // --------------------------------------------------------------------------
  /**
   * 应用一个动作，返回全新状态；非法动作抛出 RuleError(code, message)。
   * @param {object} state
   * @param {{type: string}} action
   * @param {{rng?: Function|{next:Function}}} [opts]
   */
  function applyAction(state, action, opts) {
    requireState(state);
    if (!isPlainObject(action)) fail("BAD_ACTION", "动作必须是对象。");
    if (state.phase === "game_over") fail("GAME_OVER", "本局已经结束，请重新开始。");
    var type = action.type;
    if (typeof type !== "string" || !ACTION_SET[type]) fail("UNKNOWN_ACTION", "未知动作：" + String(type) + "。允许的动作：" + ACTIONS.join("、"));
    if (state.trade && TRADE_ACTIONS.indexOf(type) === -1) fail("TRADE_PENDING", "有一笔交易等待确认，请先接受、拒绝或撤回。");
    var next = clone(state);
    var handler = HANDLERS[type];
    handler(next, action, opts || {});
    next.revision = (next.revision || 0) + 1;
    return next;
  }

  /** 不抛异常的动作入口：{ok:true,state} 或 {ok:false,error:{code,message}}。 */
  function tryApplyAction(state, action, opts) {
    try {
      return { ok: true, state: applyAction(state, action, opts) };
    } catch (e) {
      return { ok: false, error: { code: e && e.code ? e.code : "INTERNAL", message: e && e.message ? e.message : "操作失败。" } };
    }
  }

  /** 联机适配：以 seat 作为行动者执行动作（seat 自动写入 player / proposeTrade.from）。 */
  function applySeatAction(state, seat, action, opts) {
    requireState(state);
    if (!isPlainObject(action)) fail("BAD_ACTION", "动作必须是对象。");
    if (!Number.isInteger(seat) || !state.players[seat]) fail("BAD_SEAT", "座位编号无效：" + seat + "。");
    var nextAction = {};
    for (var k in action) if (Object.prototype.hasOwnProperty.call(action, k)) nextAction[k] = action[k];
    if (nextAction.type === "proposeTrade") {
      if (nextAction.from != null && nextAction.from !== seat) fail("SEAT_MISMATCH", "交易发起者必须是当前座位 " + seat + "。");
      nextAction.from = seat;
    } else {
      if (nextAction.player != null && nextAction.player !== seat) fail("SEAT_MISMATCH", "动作 player 必须是当前座位 " + seat + "。");
      nextAction.player = seat;
    }
    return applyAction(state, nextAction, opts);
  }
  function tryApplySeatAction(state, seat, action, opts) {
    try {
      return { ok: true, state: applySeatAction(state, seat, action, opts) };
    } catch (e) {
      return { ok: false, error: { code: e && e.code ? e.code : "INTERNAL", message: e && e.message ? e.message : "操作失败。" } };
    }
  }

  // 便捷动作包装（state, args, opts）。rollDice 无 args：rollDice(state, opts)。
  function wrapAction(type) {
    return function (state, args, opts) {
      var a = {};
      if (isPlainObject(args)) for (var k in args) if (Object.prototype.hasOwnProperty.call(args, k)) a[k] = args[k];
      a.type = type;
      return applyAction(state, a, opts);
    };
  }
  function rollDice(state, opts) { return applyAction(state, { type: "rollDice" }, opts); }

  // --------------------------------------------------------------------------
  // 脱敏视图
  // --------------------------------------------------------------------------
  function redact(state, viewerSeat) {
    var view = clone(state);
    ["chance", "fate"].forEach(function (kind) {
      var deck = view.decks && view.decks[kind];
      if (deck) view.decks[kind] = { drawCount: deck.draw.length, discard: (deck.discard || []).slice() };
    });
    view.redacted = true;
    view.viewerSeat = viewerSeat == null ? null : viewerSeat;
    return view;
  }
  /** 公开视图：隐藏未抽牌堆顺序；不可再传回动作函数。 */
  function getPublicView(state) {
    requireState(state);
    return redact(state, null);
  }
  /** 按座位视图：当前版本没有其他座位私有信息；校验座位并加上 viewerSeat。 */
  function getPlayerView(state, seat) {
    requireState(state);
    if (!Number.isInteger(seat) || !state.players[seat]) fail("BAD_SEAT", "座位编号无效：" + seat + "。");
    return redact(state, seat);
  }

  // --------------------------------------------------------------------------
  // 导出
  // --------------------------------------------------------------------------
  return {
    version: VERSION,
    schemaVersion: SCHEMA_VERSION,
    CURRENCY: CURRENCY,
    BOARD_SIZE: BOARD_SIZE,
    MIN_PLAYERS: MIN_PLAYERS,
    MAX_PLAYERS: MAX_PLAYERS,
    START_CASH: START_CASH,
    GO_SALARY: GO_SALARY,
    JAIL_INDEX: JAIL_INDEX,
    JAIL_FINE: JAIL_FINE,
    JAIL_MAX_TURNS: JAIL_MAX_TURNS,
    HOUSE_SUPPLY: HOUSE_SUPPLY,
    HOTEL_SUPPLY: HOTEL_SUPPLY,
    AUCTION_INCREMENT: AUCTION_INCREMENT,
    MORTGAGE_INTEREST_RATE: MORTGAGE_INTEREST_RATE,
    ACTIONS: ACTIONS,
    PHASES: Object.freeze(["await_roll", "await_purchase", "auction", "await_debt", "await_end", "game_over"]),
    GROUPS: GROUPS,
    GROUP_KEYS: GROUP_KEYS,
    TOKENS: TOKENS,
    BOARD: BOARD,
    CHANCE_CARDS: CHANCE_CARDS,
    FATE_CARDS: FATE_CARDS,
    RuleError: RuleError,

    createGame: createGame,
    applyAction: applyAction,
    tryApplyAction: tryApplyAction,
    applySeatAction: applySeatAction,
    tryApplySeatAction: tryApplySeatAction,
    rollDice: rollDice,
    buyProperty: wrapAction("buyProperty"),
    declinePurchase: wrapAction("declinePurchase"),
    auctionBid: wrapAction("auctionBid"),
    auctionPass: wrapAction("auctionPass"),
    buildHouse: wrapAction("buildHouse"),
    sellBuilding: wrapAction("sellBuilding"),
    mortgageProperty: wrapAction("mortgageProperty"),
    unmortgageProperty: wrapAction("unmortgageProperty"),
    proposeTrade: wrapAction("proposeTrade"),
    acceptTrade: wrapAction("acceptTrade"),
    rejectTrade: wrapAction("rejectTrade"),
    cancelTrade: wrapAction("cancelTrade"),
    payJailBail: wrapAction("payJailBail"),
    useJailCard: wrapAction("useJailCard"),
    payDebt: wrapAction("payDebt"),
    declareBankruptcy: wrapAction("declareBankruptcy"),
    resign: wrapAction("resign"),
    endTurn: wrapAction("endTurn"),

    getCard: getCard,
    getPlayer: getPlayer,
    getActivePlayers: getActivePlayers,
    getPlayerProperties: getPlayerProperties,
    getGroupIndices: groupIndices,
    getRent: getRent,
    getNetWorth: getNetWorth,
    getMortgageValue: getMortgageValue,
    getUnmortgageCost: getUnmortgageCost,
    canBuildHouse: canBuildHouse,
    canSellBuilding: canSellBuilding,
    canMortgageProperty: canMortgageProperty,
    canUnmortgageProperty: canUnmortgageProperty,
    canTradeProperty: canTradeProperty,
    describeTrade: describeTrade,
    getPublicView: getPublicView,
    getPlayerView: getPlayerView,
    shuffle: shuffle,
    sequenceRng: sequenceRng,
    seededRng: seededRng
  };
});
