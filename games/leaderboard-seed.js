/* ============================================================================
 * 文件：games/leaderboard-seed.js —— 小游戏排行榜的“展示种子”数据
 *
 * 【这是什么】站长 2026-12-27 明确授权的**展示用种子成绩**：排行榜太空，用一批“像真实玩家”的
 *   合成昵称与分数把总览/单游戏榜填起来。**它们不是真实玩家成绩，也不在 Firestore 里**；
 *   只是 games/ranking.html 在浏览器里合并展示的本地静态数据，不写库、不上传、不创建账号、
 *   不覆盖任何真实成绩，也不参与 games/admin.html（排行榜管理页）与真实成绩上报。
 *
 * 【站长授权范围】只用于填充展示；可随时关闭；不能对外宣称是真实玩家数据。
 *
 * 【怎么工作】games/ranking.html 在排序前读取 window.MMLeaderboardSeed（本文件同时兼容 Node require，
 *   便于测试校验）；只接受 enabled === true 且通过校验的条目：游戏键合法、昵称 1–24 字符、分数为
 *   >0 的整数且不超过该游戏上限、ts 为 0<ts<9999999999999 的整数。合并规则：
 *   · 同一 game + name 已有云端真实成绩时只显示真实条目（真实数据优先，种子被忽略）；
 *   · 合并后沿用排行榜原有排序（2048/贪吃蛇/打字/五子棋/象棋/捕鱼/围棋越大越好、猜数字越小越好；
 *     同分时 ts 新的在前），再取总览前 3 / 单游戏前 20；
 *   · 种子条目带 isSeed:true，**不享受 VIP/皇冠高亮**，也**不参与「你的成绩」**（只用真实云端条目）。
 *
 * 【怎么停用 / 清理】
 *   1) 临时关闭：把下面的 enabled 改成 false（刷新后 8 个游戏的种子全部隐藏，云端真实榜照常）；
 *   2) 彻底移除：删除本文件，并删掉 games/ranking.html 里的 <script src="leaderboard-seed.js?v=1">
 *      引用、sw.js 的 CORE_ASSETS 对应条目（再按仓库惯例 bump 版本号）。
 *   3) 想换一批名字/分数：只改本文件的 entries 即可，别改排行榜合并逻辑；改完跑
 *      node --test games/test/leaderboard-seed.test.cjs（Android/Termux 需加 --test-isolation=none）。
 *
 * 【数据怎么来】昵称是按公开网名风格资料合成的原创名字（不照抄真实用户/主播/品牌），分数按本站
 *   各游戏计分代码与公开水平参考拟定，时间分布在 2026-11-01 ~ 2026-12-26（+08:00）之间；
 *   参考来源与分数口径见 docs/leaderboard-seed.md。
 *
 * 【结构】{ enabled, version, note, entries: [{ game, name, score, ts }] }；
 *   ts 是毫秒整数（与 Firestore scores 的 ts 字段同义，只用于同分排序），不是真实上传时间。
 *   本文件由 Node 测试只读加载，不访问网络、不依赖 DOM/第三方库。
 * ========================================================================== */
(function (root, factory) {
    /* UMD 小包装：浏览器挂到 window.MMLeaderboardSeed，Node 里 module.exports 供测试 require。
       只做数据导出，不读写 DOM、不发请求、不修改任何全局状态。 */
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.MMLeaderboardSeed = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";
    return {
        enabled: true,
        version: 1,
        note: "站长授权用于填充空榜的演示种子数据；不是真实玩家成绩；停用/清理方法见 docs/leaderboard-seed.md",
        entries: [
        { game: "2048", name: "橘子汽水", score: 38640, ts: 1797599640000 }, // 2026-12-18 21:14 CST
        { game: "2048", name: "夜航船", score: 31280, ts: 1796827200000 }, // 2026-12-09 22:40 CST
        { game: "2048", name: "Nori", score: 27450, ts: 1795953900000 }, // 2026-11-29 20:05 CST
        { game: "2048", name: "烤红薯", score: 22640, ts: 1797852720000 }, // 2026-12-21 19:32 CST
        { game: "2048", name: "取名字好难", score: 19870, ts: 1794750480000 }, // 2026-11-15 21:48 CST
        { game: "2048", name: "半山听雨", score: 17630, ts: 1797261000000 }, // 2026-12-14 23:10 CST
        { game: "2048", name: "可乐没气", score: 15240, ts: 1795350360000 }, // 2026-11-22 20:26 CST
        { game: "2048", name: "奶盖不加糖", score: 12860, ts: 1796468100000 }, // 2026-12-05 18:55 CST
        { game: "2048", name: "发呆冠军", score: 10420, ts: 1798121880000 }, // 2026-12-24 22:18 CST
        { game: "2048", name: "慢半拍", score: 8930, ts: 1794483600000 }, // 2026-11-12 19:40 CST
        { game: "2048", name: "冬青", score: 7460, ts: 1796130300000 }, // 2026-12-01 21:05 CST
        { game: "2048", name: "南风", score: 6280, ts: 1795688400000 }, // 2026-11-26 18:20 CST
        { game: "2048", name: "小行星07", score: 5420, ts: 1797001320000 }, // 2026-12-11 23:02 CST
        { game: "2048", name: "糖渍柠檬", score: 4470, ts: 1794123300000 }, // 2026-11-08 15:35 CST
        { game: "2048", name: "布丁不甜", score: 3560, ts: 1798029840000 }, // 2026-12-23 20:44 CST
        { game: "2048", name: "今天吃面", score: 2710, ts: 1794993120000 }, // 2026-11-18 17:12 CST
        { game: "2048", name: "阿澈77", score: 2040, ts: 1797427800000 }, // 2026-12-16 21:30 CST
        { game: "2048", name: "秋分之后", score: 1380, ts: 1793769960000 }, // 2026-11-04 13:26 CST
        { game: "snake", name: "猫不加班", score: 108, ts: 1797689100000 }, // 2026-12-19 22:05 CST
        { game: "snake", name: "摸鱼被抓", score: 87, ts: 1796650380000 }, // 2026-12-07 21:33 CST
        { game: "snake", name: "十一点睡", score: 74, ts: 1795619880000 }, // 2026-11-25 23:18 CST
        { game: "snake", name: "山雾未散", score: 66, ts: 1797077400000 }, // 2026-12-12 20:10 CST
        { game: "snake", name: "Mint", score: 58, ts: 1795096020000 }, // 2026-11-19 21:47 CST
        { game: "snake", name: "鱼丸9号", score: 49, ts: 1796210760000 }, // 2026-12-02 19:26 CST
        { game: "snake", name: "风铃", score: 43, ts: 1794321300000 }, // 2026-11-10 22:35 CST
        { game: "snake", name: "Nori", score: 37, ts: 1797763440000 }, // 2026-12-20 18:44 CST
        { game: "snake", name: "可乐没气", score: 31, ts: 1797339120000 }, // 2026-12-15 20:52 CST
        { game: "snake", name: "橘子汽水", score: 26, ts: 1795871340000 }, // 2026-11-28 21:09 CST
        { game: "snake", name: "夜航船", score: 22, ts: 1798025820000 }, // 2026-12-23 19:37 CST
        { game: "snake", name: "冬青", score: 18, ts: 1794842460000 }, // 2026-11-16 23:21 CST
        { game: "snake", name: "南风", score: 15, ts: 1796906880000 }, // 2026-12-10 20:48 CST
        { game: "snake", name: "困成小狗", score: 12, ts: 1798288260000 }, // 2026-12-26 20:31 CST
        { game: "snake", name: "晚八点", score: 12, ts: 1798122360000 }, // 2026-12-24 22:26 CST
        { game: "snake", name: "糖炒栗子", score: 12, ts: 1796562720000 }, // 2026-12-06 21:12 CST
        { game: "snake", name: "烤红薯", score: 9, ts: 1794052440000 }, // 2026-11-07 19:54 CST
        { game: "snake", name: "云层之上", score: 6, ts: 1797514800000 }, // 2026-12-17 21:40 CST
        { game: "snake", name: "海盐", score: 4, ts: 1793701380000 }, // 2026-11-03 18:23 CST
        { game: "typing", name: "Nori", score: 158, ts: 1797770400000 }, // 2026-12-20 20:40 CST
        { game: "typing", name: "取名字好难", score: 136, ts: 1796735700000 }, // 2026-12-08 21:15 CST
        { game: "typing", name: "猫不加班", score: 121, ts: 1795782720000 }, // 2026-11-27 20:32 CST
        { game: "typing", name: "发呆冠军", score: 111, ts: 1797162480000 }, // 2026-12-13 19:48 CST
        { game: "typing", name: "Mochi", score: 104, ts: 1795269960000 }, // 2026-11-21 22:06 CST
        { game: "typing", name: "小行星07", score: 98, ts: 1796390640000 }, // 2026-12-04 21:24 CST
        { game: "typing", name: "冬青", score: 92, ts: 1794658380000 }, // 2026-11-14 20:13 CST
        { game: "typing", name: "Yuki", score: 86, ts: 1797940500000 }, // 2026-12-22 19:55 CST
        { game: "typing", name: "云层之上", score: 80, ts: 1796135820000 }, // 2026-12-01 22:37 CST
        { game: "typing", name: "海盐", score: 75, ts: 1796043720000 }, // 2026-11-30 21:02 CST
        { game: "typing", name: "海边落日", score: 70, ts: 1797596280000 }, // 2026-12-18 20:18 CST
        { game: "typing", name: "南风", score: 64, ts: 1794232260000 }, // 2026-11-09 21:51 CST
        { game: "typing", name: "奶盖不加糖", score: 58, ts: 1796992020000 }, // 2026-12-11 20:27 CST
        { game: "typing", name: "慢半拍", score: 52, ts: 1794915540000 }, // 2026-11-17 19:39 CST
        { game: "typing", name: "YiMing", score: 46, ts: 1798204080000 }, // 2026-12-25 21:08 CST
        { game: "typing", name: "糖渍柠檬", score: 39, ts: 1796561040000 }, // 2026-12-06 20:44 CST
        { game: "typing", name: "摸鱼被抓", score: 33, ts: 1793885340000 }, // 2026-11-05 21:29 CST
        { game: "guess", name: "困成小狗", score: 2, ts: 1798207920000 }, // 2026-12-25 22:12 CST
        { game: "guess", name: "青柠", score: 3, ts: 1796819820000 }, // 2026-12-09 20:37 CST
        { game: "guess", name: "小满", score: 3, ts: 1795439760000 }, // 2026-11-23 21:16 CST
        { game: "guess", name: "晚八点", score: 4, ts: 1797507720000 }, // 2026-12-17 19:42 CST
        { game: "guess", name: "海盐", score: 4, ts: 1796306700000 }, // 2026-12-03 22:05 CST
        { game: "guess", name: "发呆冠军", score: 5, ts: 1797856080000 }, // 2026-12-21 20:28 CST
        { game: "guess", name: "糖渍柠檬", score: 5, ts: 1797083400000 }, // 2026-12-12 21:50 CST
        { game: "guess", name: "南风", score: 5, ts: 1794399240000 }, // 2026-11-11 20:14 CST
        { game: "guess", name: "烤红薯", score: 6, ts: 1798111980000 }, // 2026-12-24 19:33 CST
        { game: "guess", name: "阿橘", score: 6, ts: 1795874520000 }, // 2026-11-28 22:02 CST
        { game: "guess", name: "冬青", score: 7, ts: 1797255540000 }, // 2026-12-14 21:39 CST
        { game: "guess", name: "Kite", score: 7, ts: 1796473260000 }, // 2026-12-05 20:21 CST
        { game: "guess", name: "橘子汽水", score: 8, ts: 1796212560000 }, // 2026-12-02 19:56 CST
        { game: "guess", name: "饭团边角", score: 8, ts: 1795182420000 }, // 2026-11-20 21:47 CST
        { game: "guess", name: "阿柴", score: 9, ts: 1793968380000 }, // 2026-11-06 20:33 CST
        { game: "gomoku", name: "半山听雨", score: 27, ts: 1797858600000 }, // 2026-12-21 21:10 CST
        { game: "gomoku", name: "夜航船", score: 21, ts: 1796912640000 }, // 2026-12-10 22:24 CST
        { game: "gomoku", name: "取名字好难", score: 17, ts: 1797595680000 }, // 2026-12-18 20:08 CST
        { game: "gomoku", name: "山雾未散", score: 14, ts: 1795527300000 }, // 2026-11-24 21:35 CST
        { game: "gomoku", name: "阿橘", score: 11, ts: 1797248760000 }, // 2026-12-14 19:46 CST
        { game: "gomoku", name: "可乐没气", score: 9, ts: 1796131140000 }, // 2026-12-01 21:19 CST
        { game: "gomoku", name: "豆沙包", score: 7, ts: 1794573720000 }, // 2026-11-13 20:42 CST
        { game: "gomoku", name: "云层之上", score: 6, ts: 1798034580000 }, // 2026-12-23 22:03 CST
        { game: "gomoku", name: "鱼丸9号", score: 5, ts: 1795951680000 }, // 2026-11-29 19:28 CST
        { game: "gomoku", name: "橘子汽水", score: 4, ts: 1797427500000 }, // 2026-12-16 21:25 CST
        { game: "gomoku", name: "奶油小方", score: 3, ts: 1796559060000 }, // 2026-12-06 20:11 CST
        { game: "gomoku", name: "小行星07", score: 2, ts: 1798199520000 }, // 2026-12-25 19:52 CST
        { game: "gomoku", name: "北纬三十度", score: 2, ts: 1794922620000 }, // 2026-11-17 21:37 CST
        { game: "gomoku", name: "烤红薯", score: 1, ts: 1794134640000 }, // 2026-11-08 18:44 CST
        { game: "chess", name: "夜航船", score: 22, ts: 1797343680000 }, // 2026-12-15 22:08 CST
        { game: "chess", name: "小镇黄昏", score: 16, ts: 1796390220000 }, // 2026-12-04 21:17 CST
        { game: "chess", name: "半山听雨", score: 12, ts: 1795703760000 }, // 2026-11-26 22:36 CST
        { game: "chess", name: "Kite", score: 10, ts: 1797684300000 }, // 2026-12-19 20:45 CST
        { game: "chess", name: "云层之上", score: 8, ts: 1796731080000 }, // 2026-12-08 19:58 CST
        { game: "chess", name: "可乐没气", score: 7, ts: 1794489780000 }, // 2026-11-12 21:23 CST
        { game: "chess", name: "猫不加班", score: 5, ts: 1797946920000 }, // 2026-12-22 21:42 CST
        { game: "chess", name: "摸鱼被抓", score: 4, ts: 1796992440000 }, // 2026-12-11 20:34 CST
        { game: "chess", name: "发呆冠军", score: 3, ts: 1795010640000 }, // 2026-11-18 22:04 CST
        { game: "chess", name: "海盐", score: 2, ts: 1798114740000 }, // 2026-12-24 20:19 CST
        { game: "chess", name: "晚风几许", score: 2, ts: 1796218260000 }, // 2026-12-02 21:31 CST
        { game: "chess", name: "冬青", score: 1, ts: 1796556300000 }, // 2026-12-06 19:25 CST
        { game: "chess", name: "半糖去冰", score: 1, ts: 1794232080000 }, // 2026-11-09 21:48 CST
        { game: "fish", name: "鱼丸9号", score: 58, ts: 1798035300000 }, // 2026-12-23 22:15 CST
        { game: "fish", name: "栗子蛋糕", score: 46, ts: 1796650800000 }, // 2026-12-07 21:40 CST
        { game: "fish", name: "可乐没气", score: 39, ts: 1795270680000 }, // 2026-11-21 22:18 CST
        { game: "fish", name: "小满", score: 32, ts: 1797164760000 }, // 2026-12-13 20:26 CST
        { game: "fish", name: "阿橘", score: 28, ts: 1795787580000 }, // 2026-11-27 21:53 CST
        { game: "fish", name: "奶盖不加糖", score: 24, ts: 1797682320000 }, // 2026-12-19 20:12 CST
        { game: "fish", name: "烤红薯", score: 21, ts: 1794742500000 }, // 2026-11-15 19:35 CST
        { game: "fish", name: "海盐", score: 18, ts: 1797431340000 }, // 2026-12-16 22:29 CST
        { game: "fish", name: "困成小狗", score: 16, ts: 1796043960000 }, // 2026-11-30 21:06 CST
        { game: "fish", name: "深海鱼", score: 14, ts: 1796906820000 }, // 2026-12-10 20:47 CST
        { game: "fish", name: "猫不加班", score: 12, ts: 1796212440000 }, // 2026-12-02 19:54 CST
        { game: "fish", name: "冬青", score: 10, ts: 1794403680000 }, // 2026-11-11 21:28 CST
        { game: "fish", name: "晴天的猫", score: 8, ts: 1798201980000 }, // 2026-12-25 20:33 CST
        { game: "fish", name: "慢半拍", score: 7, ts: 1796476440000 }, // 2026-12-05 21:14 CST
        { game: "fish", name: "夜跑小队", score: 5, ts: 1795089720000 }, // 2026-11-19 20:02 CST
        { game: "fish", name: "南风", score: 4, ts: 1797775020000 }, // 2026-12-20 21:57 CST
        { game: "fish", name: "橘子汽水", score: 2, ts: 1793965560000 }, // 2026-11-06 19:46 CST
        { game: "go", name: "半山听雨", score: 188, ts: 1797516600000 }, // 2026-12-17 22:10 CST
        { game: "go", name: "夜航船", score: 174, ts: 1796305440000 }, // 2026-12-03 21:44 CST
        { game: "go", name: "云层之上", score: 163, ts: 1795353960000 }, // 2026-11-22 21:26 CST
        { game: "go", name: "取名字好难", score: 151, ts: 1797079140000 }, // 2026-12-12 20:39 CST
        { game: "go", name: "山雾未散", score: 139, ts: 1795875420000 }, // 2026-11-28 22:17 CST
        { game: "go", name: "Nori", score: 128, ts: 1797857760000 }, // 2026-12-21 20:56 CST
        { game: "go", name: "小行星07", score: 117, ts: 1796563980000 }, // 2026-12-06 21:33 CST
        { game: "go", name: "鱼丸9号", score: 108, ts: 1794659040000 }, // 2026-11-14 20:24 CST
        { game: "go", name: "隔壁班同学", score: 99, ts: 1798117620000 }, // 2026-12-24 21:07 CST
        { game: "go", name: "发呆冠军", score: 92, ts: 1796129280000 }, // 2026-12-01 20:48 CST
        { game: "go", name: "小满", score: 86, ts: 1794925920000 }, // 2026-11-17 22:32 CST
        { game: "go", name: "慢半拍", score: 78, ts: 1796822280000 }, // 2026-12-09 21:18 CST
        { game: "go", name: "阿橘", score: 71, ts: 1793882580000 }, // 2026-11-05 20:43 CST
        ]
    };
});
