/**
 * 文件：games/test/sfx-new4.test.cjs —— 新 4 款游戏（飞机棋 / 大富翁 / 军旗 / 中国象棋）专属音效的静态与接线测试。
 * 覆盖：38 个专属 MP3 存在、非空、为 MPEG1 Layer III / 128kbps / 44.1kHz / mono；旧 55 个 MP3 的 SHA-256 与生成前一致（未改旧音）；
 *   js/game-sfx.js 的 GAINS 旧 55 项原值不变、新 4 款 38 项与 manifest gain 一致；共享静音/首次手势/池/限流/预载代码仍在；
 *   4 个页面的 preload 与游戏事件调用只使用各自专属事件（通用按钮允许 common/ui-click|toggle|error）；
 *   联机/终局映射的关键接线（服务端 room 变化触发、重连基线不补播）在源码中确有对应。
 * 运行：仓库根目录 node --test games/test/sfx-new4.test.cjs（也可与其他测试一起运行）。
 * 纯 Node 静态测试：不启动浏览器、不联网、不读仓库外文件。
 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..", "..");
const SFX_DIR = path.join(ROOT, "sfx");

const NEW_TRACKS = {
  airplane: ["roll", "move", "takeoff", "jump", "crash", "arrive", "win", "lose", "draw"],
  monopoly: ["roll", "buy", "build", "rent", "card", "auction", "bankrupt", "win", "jail", "trade", "lose", "draw"],
  junqi: ["flip", "move", "capture", "engineer", "bomb", "flag", "win", "lose", "draw"],
  xiangqi: ["move", "capture", "check", "checkmate", "win", "lose", "draw", "invalid"],
};
const NEW_GAME_IDS = Object.keys(NEW_TRACKS);
const PAGES = {
  airplane: "games/airplane.html",
  monopoly: "games/monopoly.html",
  junqi: "games/junqi.html",
  xiangqi: "games/xiangqi.html",
};
// 页面里不再允许出现的旧“游戏专属”音（共享通用按钮 common/ui-click|toggle|error 仍可用）
const FORBIDDEN_GAME_SFX = ["go/", "chess/", "2048/", "tictactoe/", "gomoku/", "fish/", "guess/", "typing/", "snake/", "common/new-record"];

// 旧 55 项 GAINS（第二阶段不得改动）
const OLD_GAINS = {
  common: { "ui-click": 0.70, toggle: 0.70, error: 0.65, "new-record": 0.85 },
  guess: { "guess-submit": 0.65, "too-high": 0.70, "too-low": 0.70, correct: 0.85, invalid: 0.60 },
  typing: { keypress: 0.38, mistake: 0.50, finish: 0.78, "new-record": 0.82 },
  "2048": { slide: 0.50, "merge-sm": 0.68, "merge-lg": 0.82, invalid: 0.55, win: 0.88, gameover: 0.75 },
  snake: { eat: 0.72, grow: 0.50, die: 0.80, "new-record": 0.86, start: 0.65, pause: 0.50 },
  fish: { eat: 0.68, grow: 0.58, hurt: 0.65, die: 0.80, "new-record": 0.85 },
  gomoku: { place: 0.70, win: 0.86, lose: 0.75, invalid: 0.55 },
  tictactoe: { "place-x": 0.66, "place-o": 0.70, vanish: 0.50, win: 0.86, draw: 0.72, invalid: 0.55 },
  chess: { move: 0.66, capture: 0.75, check: 0.76, checkmate: 0.86, win: 0.86, lose: 0.75, invalid: 0.55, castle: 0.70, promote: 0.76 },
  go: { place: 0.70, capture: 0.66, end: 0.68, win: 0.86, lose: 0.75, invalid: 0.55 },
};
// 新 38 项 GAINS（按第二阶段 manifest gain）
const NEW_GAINS = {
  airplane: { roll: 0.68, move: 0.58, takeoff: 0.72, jump: 0.70, crash: 0.78, arrive: 0.76, win: 0.86, lose: 0.72, draw: 0.70 },
  monopoly: { roll: 0.66, buy: 0.72, build: 0.70, rent: 0.74, card: 0.70, auction: 0.72, bankrupt: 0.78, win: 0.86, jail: 0.66, trade: 0.68, lose: 0.72, draw: 0.70 },
  junqi: { flip: 0.58, move: 0.64, capture: 0.74, engineer: 0.74, bomb: 0.80, flag: 0.80, win: 0.86, lose: 0.72, draw: 0.70 },
  xiangqi: { move: 0.66, capture: 0.76, check: 0.78, checkmate: 0.86, win: 0.86, lose: 0.72, draw: 0.70, invalid: 0.56 },
};
// 旧 55 个 MP3 的 SHA-256（生成前记录，见证据目录 qa/old55-before.sha256）
const OLD55_SHA256 = {
  "sfx/2048/gameover.mp3": "009bededb23a324e75c6f2253e22260e6033c5af226309e9c2930390dc63ed45",
  "sfx/2048/invalid.mp3": "4ba2e55c2e28e098971017ba948e6c22354080d0c11c8fb077d9c26a25bbfea1",
  "sfx/2048/merge-lg.mp3": "7cbdb042468306880ae20b5d3a2f0c9e84dfeb64e2ebe3ea4252c811c98ab741",
  "sfx/2048/merge-sm.mp3": "4410a9700809f96a53f6b918fea06a3ec80e2a907c3d67cb242e7a2cf2ac3781",
  "sfx/2048/slide.mp3": "88989a1b22741b89966d24f887e620102e8685af5e54d3a37c42004ca9d60008",
  "sfx/2048/win.mp3": "08a4ccabacb06f8bf3f8976d2f94bfdaab3fcb57945f3d2c54cc0f403cb71ab4",
  "sfx/chess/capture.mp3": "3de10f174b5f3d1cf5b1a9edc713bc1c5857169f5a3506d99a483e9a24839057",
  "sfx/chess/castle.mp3": "10a31b32f6b1a14f4ed596796b877f492492610d9e4c28e54f37a853d3cbc8c6",
  "sfx/chess/check.mp3": "8ba3d2c13e38aa371d330a8afdd29eab527bffd0bbd00ef621394cc4dc65c774",
  "sfx/chess/checkmate.mp3": "8e2a7be80fc68c83b3800898dad8b39430409e8ee3e0b9297a8ebfa8089def6e",
  "sfx/chess/invalid.mp3": "da7ec6cb78dfa069b1c211fb1b35326884a7a318fa716d5cbdef4a4f48672aa6",
  "sfx/chess/lose.mp3": "5628658cd88d1c34452b86bbf0d3ae6b59a3bd8eea6ff690e7ebae30b5bc82ad",
  "sfx/chess/move.mp3": "6afaaf933e864042612dda68b616b03ff49f45563502b03a3ee60a503ccb7226",
  "sfx/chess/promote.mp3": "e663c5357cfe7b000d031350e34ab4c0e230763f50bdab27da27385f07d105a5",
  "sfx/chess/win.mp3": "af788712cc6f30576f29dbbfaed22e426c19fcbbe24d47db7e257ae0f566ccb2",
  "sfx/common/error.mp3": "47c63d3671ca540af7d1ab82211086a68ac23a49788145b9eea0e3574d7fdc75",
  "sfx/common/new-record.mp3": "9e72dba44a0782674c12d60ce83d99791e15cb9dbe117a591626da4f558b8d13",
  "sfx/common/toggle.mp3": "23fd2e7dbb51707ad88fcd75d7b4d9db726a5775e599e0de2e84cfaee593641e",
  "sfx/common/ui-click.mp3": "b96f618d81aae3c81be33a1a6d7b6a4dc907c036739a518e93d32b1188e18264",
  "sfx/fish/die.mp3": "b526e877e86f3bc553dd1312bea25d821c4a4193e453ff488068fafe9f15fd8d",
  "sfx/fish/eat.mp3": "f2ceb412b67615154990aa9d6c57e260593feed365b20354c8587b9bdb0cfadc",
  "sfx/fish/grow.mp3": "bcec5fe30c42456a15fed4f235840da2b50eb4a6ad39d43c9e73b75bb4e36e84",
  "sfx/fish/hurt.mp3": "64327d1eb839e4be6de00e5f2761b7ca8fa79036796f4c8f1c541c7ea35a605e",
  "sfx/fish/new-record.mp3": "00eb2fdbeb3157f7370dcee52234bb1b88804af71ec87243d5439aeff1561fa3",
  "sfx/go/capture.mp3": "b837e71f34816848b66874fd1acd41c5742f08d96dda8eea56d76a77acbad3a3",
  "sfx/go/end.mp3": "f2f7f7776dd298b981659eedbf59bed9ae6fb3e90112bc501f02cb433719777a",
  "sfx/go/invalid.mp3": "0079603c001c3ad83005fea1935300bc776907278c3826a197d6a22905775a89",
  "sfx/go/lose.mp3": "ef7526ec522f7805f2d861d9c5cc799a52f3d783262eeac804db49d663f1ae21",
  "sfx/go/place.mp3": "dbafd1d470279252b941ae339af9478ac1c804d74b51b5ff7e2e8021c5864069",
  "sfx/go/win.mp3": "2be2b96c32340328e46ad5d606cac5f7da3247cdb1a48aab976d047c1c78b13a",
  "sfx/gomoku/invalid.mp3": "91f956dd729880eee3b563499a2c4111ba7e3fa0ddd975e6c98af8c62390b2d7",
  "sfx/gomoku/lose.mp3": "8dc15f07e129c32befdc9475247b77972889f91cb566be48fdcce8b19d4470c5",
  "sfx/gomoku/place.mp3": "c3279b4e10e4ff99673802f918608c7c3a0ca60443a4e7572659fa3bcd5e4281",
  "sfx/gomoku/win.mp3": "1808649dadaac0c4463f29eb202d11c3adc195e3851475613a1db229eedd3498",
  "sfx/guess/correct.mp3": "65889649a64927550119f228cfe0dfe98694d87ad574ce5e0f1fddc5caffaa3d",
  "sfx/guess/guess-submit.mp3": "c4de61410dbbd06dd1878bbfe4d91096bd9090df07d6de659a2c74255b361863",
  "sfx/guess/invalid.mp3": "c42974c5eaa10ca5fefae50fdc9ee617a1605c294162a66e92b46e605ab86d89",
  "sfx/guess/too-high.mp3": "2f3b72a9996bfe54c5bbe74e83965d74f56d9984988e83b5f499e230aeba3fe6",
  "sfx/guess/too-low.mp3": "bf0c4341b5f922691357cb158670e3626d21672bb6118986ae1247c69a687048",
  "sfx/snake/die.mp3": "63645b809cb8c4e4abc3886f44000f547a812d5689c206abc97e73f5c0c8fbfe",
  "sfx/snake/eat.mp3": "e28bfbd4a872bbbb086d9b16f7856423f49b40881adfb0403a07a3aa725126c4",
  "sfx/snake/grow.mp3": "24b3712546ccd2e29f91e7e21c50c6fa8dabc427bf736fd3546f2ffa628339f3",
  "sfx/snake/new-record.mp3": "2369994421788bf0cee4e88d9cc7f1dd3afea074defc0cc1c39a28a6086c02a2",
  "sfx/snake/pause.mp3": "013dc10e4cf6f1ecb183d6ebd3fb20c47c178309831bedf822f3462feb1381c4",
  "sfx/snake/start.mp3": "0221b041f289fcefe2cbaae692cd9a1df73f41b4a9aa5609f66d1f1b74c15e09",
  "sfx/tictactoe/draw.mp3": "542e697808e09a2a58b3b4235e0c3f408b321317d846f79e4613c5c82722536c",
  "sfx/tictactoe/invalid.mp3": "7bbb7d26b9a36496397a8321b025f3d8388b0490055e96fa2fb1df6a85d981ae",
  "sfx/tictactoe/place-o.mp3": "9b5c63c18b5573032718113ca304aeff2918e7ef4f7199501e5bd270f9c838c8",
  "sfx/tictactoe/place-x.mp3": "0d9b04758821b6d135536ba1be61b3ead54dace42ab95a0b81d1b9084c6d88c9",
  "sfx/tictactoe/vanish.mp3": "0af9c842aae58b941a863eee160c765aec92ca88a21fce1ec9c0203776bfdd87",
  "sfx/tictactoe/win.mp3": "35c369c1985201b1ad6cad00fbea432a0065ac2de413a03c69f633b334c0c85b",
  "sfx/typing/finish.mp3": "2a6ebed411c8a31088123b66a13d4e48eb95b933c1be0322fb087a3786f684e1",
  "sfx/typing/keypress.mp3": "9724484c3d9050edf24c90bba3f30d6f38aed91962642e90774c7d0f829d1ab0",
  "sfx/typing/mistake.mp3": "d3ab3159229f35865c6529db85d86f5872dbd8bf63188daf52c73efff7c7b6f5",
  "sfx/typing/new-record.mp3": "1b65149a317ef29d2161bb376af2a16838e95b933f52889f04a9b2ce60058916",
};

const readPage = (game) => fs.readFileSync(path.join(ROOT, PAGES[game]), "utf8");
const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const readGains = () => {
  const src = fs.readFileSync(path.join(ROOT, "js", "game-sfx.js"), "utf8");
  const m = src.match(/var GAINS = (\{[\s\S]*?\n  \});/);
  assert.ok(m, "GAINS block not found in js/game-sfx.js");
  // GAINS 是 JS 对象字面量（键未加引号、可含行注释、尾逗号合法）；用 Function 直接求值，不依赖 JSON。
  return new Function("return (" + m[1] + ");")();
};
const preloadList = (src, pageName) => {
  const m = src.match(/(?:preload\(\s*|var (?:SFX_)?PRELOAD\s*=\s*)\[([\s\S]*?)\]/);
  assert.ok(m, pageName + ": preload/PRELOAD list not found");
  return Array.from(m[1].matchAll(/"([^"]+)"/g)).map((x) => x[1]);
};
const literalSfxCalls = (src) => Array.from(src.matchAll(/(?:window\.GameSFX\.play|sfx|playSfx)\(\s*"([^"]+)"/g)).map((m) => m[1]);
const isForbidden = (name) => FORBIDDEN_GAME_SFX.some((p) => name.startsWith(p));

test("sfx-new4: 38 个专属 MP3 存在、非空，且为 MPEG1 Layer III / 128kbps / 44.1kHz / mono", () => {
  let total = 0;
  for (const game of NEW_GAME_IDS) {
    for (const ev of NEW_TRACKS[game]) {
      const file = path.join(SFX_DIR, game, ev + ".mp3");
      assert.ok(fs.existsSync(file), "missing " + game + "/" + ev + ".mp3");
      const buf = fs.readFileSync(file);
      assert.ok(buf.length >= 1024, game + "/" + ev + " too small: " + buf.length);
      total += 1;
      // 无 ID3v2 标签，直接是 MPEG 帧同步
      assert.equal(buf[0], 0xff, game + "/" + ev + " not an MPEG sync frame");
      assert.equal(buf[1] & 0xe0, 0xe0, game + "/" + ev + " bad sync bits");
      assert.equal((buf[1] >> 3) & 0x03, 3, game + "/" + ev + " not MPEG1");
      assert.equal((buf[1] >> 1) & 0x03, 1, game + "/" + ev + " not Layer III");
      assert.equal((buf[2] >> 4) & 0x0f, 9, game + "/" + ev + " not 128 kbps");
      assert.equal((buf[2] >> 2) & 0x03, 0, game + "/" + ev + " not 44.1 kHz");
      assert.equal((buf[3] >> 6) & 0x03, 3, game + "/" + ev + " not mono");
    }
  }
  assert.equal(total, 38);
});

test("sfx-new4: 旧 55 个 MP3 的 SHA-256 与生成前完全一致，旧目录数量不变", () => {
  assert.equal(Object.keys(OLD55_SHA256).length, 55);
  for (const [rel, want] of Object.entries(OLD55_SHA256)) {
    const file = path.join(ROOT, rel);
    assert.ok(fs.existsSync(file), "old track missing: " + rel);
    assert.equal(sha256(file), want, "old track changed: " + rel);
  }
  const all = [];
  const walk = (dir, prefix) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix + "/" + ent.name;
      if (ent.isDirectory()) walk(path.join(dir, ent.name), rel);
      else if (ent.name.endsWith(".mp3")) all.push(rel.replace(/^\//, ""));
    }
  };
  walk(SFX_DIR, "sfx");
  const oldLike = all.filter((rel) => !NEW_GAME_IDS.some((g) => rel.startsWith("sfx/" + g + "/")));
  assert.equal(oldLike.length, 55, "old mp3 count changed");
  assert.equal(all.length, 93, "expected 55 old + 38 new mp3");
});

test("sfx-new4: GAINS 旧 55 项原值不动、新 4 款 38 项与 manifest gain 一致", () => {
  const gains = readGains();
  assert.equal(Object.keys(gains).length, 14);
  for (const [group, events] of Object.entries(OLD_GAINS)) {
    assert.deepEqual(gains[group], events, "old GAINS changed: " + group);
  }
  for (const [group, events] of Object.entries(NEW_GAINS)) {
    assert.deepEqual(gains[group], events, "new GAINS mismatch: " + group);
  }
  let leaves = 0;
  for (const group of Object.values(gains)) leaves += Object.keys(group).length;
  assert.equal(leaves, 93, "GAINS total leaves should be 55 old + 38 new");
});

test("sfx-new4: 四页 preload 只列本页专属新音 + 通用按钮音，不含旧游戏专属音", () => {
  for (const game of NEW_GAME_IDS) {
    const src = readPage(game);
    const list = preloadList(src, PAGES[game]);
    assert.ok(list.length > 0, game + " preload empty");
    for (const ev of NEW_TRACKS[game]) assert.ok(list.includes(game + "/" + ev), game + " preload missing " + ev);
    for (const name of list) {
      assert.ok(!isForbidden(name), game + " preload still lists old exclusive sfx: " + name);
      // 预载的事件都必须是本页专属或通用 ui 音
      assert.ok(name.startsWith(game + "/") || ["common/ui-click", "common/toggle", "common/error"].includes(name),
        game + " preload lists foreign event: " + name);
    }
  }
});

test("sfx-new4: 页面游戏事件调用映射到专属新音，且无旧游戏专属音残留", () => {
  for (const game of NEW_GAME_IDS) {
    const src = readPage(game);
    const calls = literalSfxCalls(src);
    assert.ok(calls.length > 0, game + " has no literal sfx calls");
    for (const name of calls) assert.ok(!isForbidden(name), game + " still calls old exclusive sfx: " + name);
    // 每个专属事件至少在页面源码中出现一次（含联机/终局/辅助函数里的字符串）
    for (const ev of NEW_TRACKS[game]) {
      assert.ok(src.includes('"' + game + "/" + ev + '"'), game + " page does not reference " + game + "/" + ev);
    }
    // 页面源码里不再出现旧试听包的专属音效标识（common/new-record 等也不再被游戏事件引用）
    for (const pat of FORBIDDEN_GAME_SFX) {
      assert.ok(!src.includes(pat), game + " source still mentions old exclusive sfx: " + pat);
    }
    for (const name of calls) {
      assert.ok(name.startsWith(game + "/") || ["common/ui-click", "common/toggle", "common/error"].includes(name),
        game + " unexpected event in sfx call: " + name);
    }
  }
});

test("sfx-new4: 飞机棋接线——掷骰/起飞/跳飞/撞子/到达/胜负和；联机 roll 不重复", () => {
  const src = readPage("airplane");
  assert.match(src, /if \(hasRoll\) \{ animateDie\(\); sfx\("airplane\/roll"\); \}/);
  assert.match(src, /if \(has\("capture"\)\) sfx\("airplane\/crash"\);/);
  assert.match(src, /if \(has\("win"\)\) sfx\("airplane\/win"\);/);
  assert.match(src, /else if \(has\("finish"\)\) sfx\("airplane\/arrive"\);/);
  assert.match(src, /else if \(has\("jump"\) \|\| has\("fly"\)\) sfx\("airplane\/jump"\);/);
  assert.match(src, /else if \(has\("takeoff"\)\) sfx\("airplane\/takeoff"\);/);
  assert.match(src, /else if \(has\("move"\)\) sfx\("airplane\/move"\);/);
  assert.match(src, /if \(reason === "draw"\) sfx\("airplane\/draw"\);/);
  assert.match(src, /else if \(onlineWinners\(\)\.indexOf\(online\.mySeat\) >= 0\) sfx\("airplane\/win"\);/);
  assert.match(src, /else sfx\("airplane\/lose"\);/);
  assert.match(src, /if \(!firstSync && prev && count !== online\.lastActionCount\)/);
  // 本地掷骰也只播 airplane/roll（不会叠旧音）
  assert.equal((src.match(/sfx\("airplane\/roll"\)/g) || []).length, 2);
});

test("sfx-new4: 军旗接线——翻牌/走子/工兵挖雷/炸弹/吃子/夺旗/胜负和；联机按 battle 映射", () => {
  const src = readPage("junqi");
  assert.match(src, /function junqiBattleSfx\(battle\) \{/);
  assert.match(src, /if \(battle\.flagCaptured\) return "junqi\/flag";/);
  assert.match(src, /if \(a === "bomb" \|\| d === "bomb"\) return "junqi\/bomb";/);
  assert.match(src, /if \(\(a === "engineer" && d === "mine"\) \|\| \(a === "mine" && d === "engineer"\)\) return "junqi\/engineer";/);
  assert.match(src, /return "junqi\/capture";/);
  assert.match(src, /function confirmReveal\(\) \{[\s\S]{0,120}?sfx\("junqi\/flip"\);/);
  assert.match(src, /sfx\(next\.lastBattle \? junqiBattleSfx\(next\.lastBattle\) : "junqi\/move"\);/);
  assert.match(src, /sfx\(battle \? junqiBattleSfx\(battle\) : "junqi\/move"\);/);
  assert.match(src, /if \(!winners\.length\) \{ sfx\("junqi\/draw"\); return; \}/);
  assert.match(src, /if \(winners\.indexOf\(online\.seat\) >= 0\) sfx\("junqi\/win"\); else sfx\("junqi\/lose"\);/);
  assert.match(src, /id="jq-reveal-btn"[^>]*>[\s\S]{0,900}?我是莓红方，查看棋盘[\s\S]{0,120}?<\/button>/);
});

test("sfx-new4: 中国象棋接线——走吃/将军/将死/胜负和/非法；联机结果用 win/lose/draw", () => {
  const src = readPage("xiangqi");
  assert.match(src, /playSfx\(state\.result && state\.result\.reason === "threefold" \? "xiangqi\/draw" : "xiangqi\/checkmate"\);/);
  assert.match(src, /if \(state\.inCheck \|\| \(lm && lm\.check\)\) playSfx\("xiangqi\/check"\);/);
  assert.match(src, /else if \(lm && lm\.captured\) playSfx\("xiangqi\/capture"\);/);
  assert.match(src, /else playSfx\("xiangqi\/move"\);/);
  assert.match(src, /if \(!winners\.length\) \{ playSfx\("xiangqi\/draw"\); return; \}/);
  assert.match(src, /if \(winners\.indexOf\(online\.seat\) >= 0\) playSfx\("xiangqi\/win"\); else playSfx\("xiangqi\/lose"\);/);
  assert.ok((src.match(/playSfx\("xiangqi\/invalid"\)/g) || []).length >= 8, "xiangqi/invalid should cover all illegal paths");
  assert.match(src, /var baseline = online\.seenActions === null;/);
  assert.match(src, /if \(!baseline\) \{[\s\S]*?playSfx\("xiangqi\/check"\)/);
});

test("sfx-new4: 大富翁接线——掷骰/买地/盖房/收租/机会/拍卖/破产/胜利/监狱/交易/胜负和", () => {
  const src = readPage("monopoly");
  assert.match(src, /var SFX_PRELOAD = \[[\s\S]*?"monopoly\/roll"[\s\S]*?\];/);
  assert.match(src, /function freshLogs\(before, after\) \{/);
  assert.match(src, /function playActionFeedback\(action, before, after\) \{/);
  assert.match(src, /sfx\("monopoly\/roll"\);\s*\n\s*var pAfter = after\.players\[before\.turn\];/);
  assert.match(src, /if \(pAfter && pAfter\.inJail\) \{ sfx\("monopoly\/jail"\); return; \}/);
  assert.match(src, /if \(after\.lastCard !== before\.lastCard\) \{ sfx\("monopoly\/card"\); return; \}/);
  assert.match(src, /hasLogKindText\(logs, "land", "需支付租金"\)/);
  assert.match(src, /case "buyProperty": sfx\("monopoly\/buy"\); break;/);
  assert.match(src, /case "declinePurchase": sfx\(after\.auction \? "monopoly\/auction" : "common\/ui-click"\); break;/);
  assert.match(src, /case "auctionBid": sfx\("monopoly\/auction"\); break;/);
  assert.match(src, /case "buildHouse": sfx\("monopoly\/build"\); break;/);
  assert.match(src, /case "payJailBail": sfx\("monopoly\/jail"\); break;/);
  assert.match(src, /case "payDebt": sfx\("monopoly\/rent"\); break;/);
  assert.match(src, /case "declareBankruptcy": sfx\("monopoly\/bankrupt"\); break;/);
  assert.match(src, /case "resign": sfx\("monopoly\/lose"\); break;/);
  assert.match(src, /case "proposeTrade": case "acceptTrade": sfx\("monopoly\/trade"\); break;/);
  assert.match(src, /if \(type === "declareBankruptcy"\) \{\s*\n\s*sfx\("monopoly\/bankrupt"\);\s*\n\s*window\.setTimeout\(function \(\) \{ sfx\("monopoly\/win"\); \}, 320\);/);
  assert.match(src, /var winners = onlineWinners\(\);\s*\n\s*if \(!winners\.length\) sfx\("monopoly\/draw"\);\s*\n\s*else if \(online\.mySeat >= 0 && winners\.indexOf\(online\.mySeat\) < 0\) sfx\("monopoly\/lose"\);\s*\n\s*else sfx\("monopoly\/win"\);/);
  assert.match(src, /if \(!online\.mode\) recordGameIfNeeded\(\);/); // 原有修复/渲染路径保留
});

test("sfx-new4: 共享 game-sfx.js 的静音/首次手势/池/限流/预载 API 未被改动", () => {
  const src = fs.readFileSync(path.join(ROOT, "js", "game-sfx.js"), "utf8");
  assert.match(src, /var STORAGE_KEY = "mm_sfx_muted";/);
  assert.match(src, /var LEGACY_KEY = "snake_sound_muted";/);
  assert.match(src, /var BASE = "\/sfx\/";/);
  assert.match(src, /var MASTER = 0\.9;/);
  assert.match(src, /var POOL_SIZE = 3;/);
  assert.match(src, /var THROTTLE = \{ "typing\/keypress": 40, "typing\/mistake": 150 \};/);
  assert.match(src, /if \(typeof name !== "string" \|\| !name \|\| muted \|\| !unlocked\) return false;/);
  assert.match(src, /window\.addEventListener\("pointerdown", unlock, \{ capture: true, passive: true \}\);/);
  assert.match(src, /window\.addEventListener\("keydown", unlock, \{ capture: true \}\);/);
  assert.match(src, /window\.addEventListener\("touchstart", unlock, \{ capture: true, passive: true \}\);/);
  assert.match(src, /var base = Object\.prototype\.hasOwnProperty\.call\(GAINS, name\.split\("\/"\)\[0\]\) && GAINS\[name\.split\("\/"\)\[0\]\]\[name\.split\("\/"\)\[1\]\];/);
  assert.match(src, /window\.GameSFX = \{\s*\n\s*version: "1\.0\.0",\s*\n\s*play: play,\s*\n\s*preload: preload,/);
  assert.match(src, /a\.src = BASE \+ key \+ "\.mp3";/);
});
