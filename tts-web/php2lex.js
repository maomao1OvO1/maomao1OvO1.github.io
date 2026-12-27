/* 多音字注音：拼音带调 → MeloTTS lexicon 词条（规则对齐 _diag/tts_phoneme.py，表=opencpop-strict（MIT））*/
/* ── 文件头：php2lex.js（本站原创代码，MIT；仅 PY_MAP 词表数据来自第三方）──
 * 【用途】把 TTS 页面「读音纠正」里用户写的一行「词=带调拼音」（如 还书=huan2 shu1）换算成 MeloTTS
 *   lexicon.txt 的一行格式（「词 音素… 声调…」），供 app.js 重建词典时替换旧行或追加新行。
 * 【加载/调用方】tts-web/index.html 在 app.js 之前用 script 标签同步加载本文件（php2lex.js?v=22）；
 *   app.js 的 parseLexLines() 逐行调用 pyToLexiconLine(word, pinyins)。脚本自身不执行任何逻辑，只声明表与函数。
 * 【依赖/暴露】无 DOM、无网络、无存储；顶层 var 在经典脚本里成为全局变量：PY_MAP、PY_INITIALS、PY_V_REP、
 *   PY_ZERO_REP、PY_ZERO_SINGLE、pySplitInit、pyToLexiconLine。
 * 【主要流程】
 *   ① 把拼音串按空格/逗号拆成每个汉字的音节，检查音节数与汉字数一致；
 *   ② 每音节必须带声调数字 1~5（0 先当轻声 5 处理），拆出声调数字与无声调拼音；
 *   ③ 拆声母/韵母（zh/ch/sh 优先于 z/c/s），把拼写变体归一成 PY_MAP 的键，查表得到音素序列；
 *   ④ 输出「词 + 所有音素 + 所有声调（与音素一一对应）」一行；任何一步不合法都抛中文 Error，由 app.js 收集展示。
 * 【修改注意点】
 *   - PY_MAP 是 MeloTTS 的 opencpop-strict 第三方词表数据（MIT）：不要改键值、重排或逐行加注释；
 *     原创部分只做「拼音拼写 → 表键」的归一化并查表。调整规则前先核对与 MeloTTS 音素定义一致。
 *   - 改完本文件要同步递增 index.html 里 php2lex.js?v=22 的版本号，并递增 sw.js 的 VERSION；
 *     本文件不在 sw.js 的 CORE 预缓存清单里，而是靠静态资源分支（缓存优先 + 后台更新）在首次请求时入缓存。
 *   - 本文件必须在 app.js 之前加载，否则页面保存读音纠正时找不到 pyToLexiconLine。
 */
/* ── PY_MAP：第三方词表数据（MeloTTS · opencpop-strict · MIT），整段原样保留 ──
 * 每个键是无声调拼音音节，值是该音节拆成的音素数组（1~3 个音素）。表里的特殊拼写是原表音素定义，不是笔误：
 * 例如「知/吃/诗/日」的舌尖元音写作 ir（zhi → ["zh","ir"]），「资/疵/思」写作 i0（zi → ["z","i0"]），
 * 韵母采用缩略拼写（shui、liu、lun），所以下面的 PY_V_REP 负责把完整写法归一过来。
 * 以下是第三方数据区：不要逐行插注释、不要重排，本站逻辑只读取它。 */
var PY_MAP = {
  "a": ["AA", "a"],
  "ai": ["AA", "ai"],
  "an": ["AA", "an"],
  "ang": ["AA", "ang"],
  "ao": ["AA", "ao"],
  "ba": ["b", "a"],
  "bai": ["b", "ai"],
  "ban": ["b", "an"],
  "bang": ["b", "ang"],
  "bao": ["b", "ao"],
  "bei": ["b", "ei"],
  "ben": ["b", "en"],
  "beng": ["b", "eng"],
  "bi": ["b", "i"],
  "bian": ["b", "ian"],
  "biao": ["b", "iao"],
  "bie": ["b", "ie"],
  "bin": ["b", "in"],
  "bing": ["b", "ing"],
  "bo": ["b", "o"],
  "bu": ["b", "u"],
  "ca": ["c", "a"],
  "cai": ["c", "ai"],
  "can": ["c", "an"],
  "cang": ["c", "ang"],
  "cao": ["c", "ao"],
  "ce": ["c", "e"],
  "cei": ["c", "ei"],
  "cen": ["c", "en"],
  "ceng": ["c", "eng"],
  "cha": ["ch", "a"],
  "chai": ["ch", "ai"],
  "chan": ["ch", "an"],
  "chang": ["ch", "ang"],
  "chao": ["ch", "ao"],
  "che": ["ch", "e"],
  "chen": ["ch", "en"],
  "cheng": ["ch", "eng"],
  "chi": ["ch", "ir"],
  "chong": ["ch", "ong"],
  "chou": ["ch", "ou"],
  "chu": ["ch", "u"],
  "chua": ["ch", "ua"],
  "chuai": ["ch", "uai"],
  "chuan": ["ch", "uan"],
  "chuang": ["ch", "uang"],
  "chui": ["ch", "ui"],
  "chun": ["ch", "un"],
  "chuo": ["ch", "uo"],
  "ci": ["c", "i0"],
  "cong": ["c", "ong"],
  "cou": ["c", "ou"],
  "cu": ["c", "u"],
  "cuan": ["c", "uan"],
  "cui": ["c", "ui"],
  "cun": ["c", "un"],
  "cuo": ["c", "uo"],
  "da": ["d", "a"],
  "dai": ["d", "ai"],
  "dan": ["d", "an"],
  "dang": ["d", "ang"],
  "dao": ["d", "ao"],
  "de": ["d", "e"],
  "dei": ["d", "ei"],
  "den": ["d", "en"],
  "deng": ["d", "eng"],
  "di": ["d", "i"],
  "dia": ["d", "ia"],
  "dian": ["d", "ian"],
  "diao": ["d", "iao"],
  "die": ["d", "ie"],
  "ding": ["d", "ing"],
  "diu": ["d", "iu"],
  "dong": ["d", "ong"],
  "dou": ["d", "ou"],
  "du": ["d", "u"],
  "duan": ["d", "uan"],
  "dui": ["d", "ui"],
  "dun": ["d", "un"],
  "duo": ["d", "uo"],
  "e": ["EE", "e"],
  "ei": ["EE", "ei"],
  "en": ["EE", "en"],
  "eng": ["EE", "eng"],
  "er": ["EE", "er"],
  "fa": ["f", "a"],
  "fan": ["f", "an"],
  "fang": ["f", "ang"],
  "fei": ["f", "ei"],
  "fen": ["f", "en"],
  "feng": ["f", "eng"],
  "fo": ["f", "o"],
  "fou": ["f", "ou"],
  "fu": ["f", "u"],
  "ga": ["g", "a"],
  "gai": ["g", "ai"],
  "gan": ["g", "an"],
  "gang": ["g", "ang"],
  "gao": ["g", "ao"],
  "ge": ["g", "e"],
  "gei": ["g", "ei"],
  "gen": ["g", "en"],
  "geng": ["g", "eng"],
  "gong": ["g", "ong"],
  "gou": ["g", "ou"],
  "gu": ["g", "u"],
  "gua": ["g", "ua"],
  "guai": ["g", "uai"],
  "guan": ["g", "uan"],
  "guang": ["g", "uang"],
  "gui": ["g", "ui"],
  "gun": ["g", "un"],
  "guo": ["g", "uo"],
  "ha": ["h", "a"],
  "hai": ["h", "ai"],
  "han": ["h", "an"],
  "hang": ["h", "ang"],
  "hao": ["h", "ao"],
  "he": ["h", "e"],
  "hei": ["h", "ei"],
  "hen": ["h", "en"],
  "heng": ["h", "eng"],
  "hong": ["h", "ong"],
  "hou": ["h", "ou"],
  "hu": ["h", "u"],
  "hua": ["h", "ua"],
  "huai": ["h", "uai"],
  "huan": ["h", "uan"],
  "huang": ["h", "uang"],
  "hui": ["h", "ui"],
  "hun": ["h", "un"],
  "huo": ["h", "uo"],
  "ji": ["j", "i"],
  "jia": ["j", "ia"],
  "jian": ["j", "ian"],
  "jiang": ["j", "iang"],
  "jiao": ["j", "iao"],
  "jie": ["j", "ie"],
  "jin": ["j", "in"],
  "jing": ["j", "ing"],
  "jiong": ["j", "iong"],
  "jiu": ["j", "iu"],
  "ju": ["j", "v"],
  "jv": ["j", "v"],
  "juan": ["j", "van"],
  "jvan": ["j", "van"],
  "jue": ["j", "ve"],
  "jve": ["j", "ve"],
  "jun": ["j", "vn"],
  "jvn": ["j", "vn"],
  "ka": ["k", "a"],
  "kai": ["k", "ai"],
  "kan": ["k", "an"],
  "kang": ["k", "ang"],
  "kao": ["k", "ao"],
  "ke": ["k", "e"],
  "kei": ["k", "ei"],
  "ken": ["k", "en"],
  "keng": ["k", "eng"],
  "kong": ["k", "ong"],
  "kou": ["k", "ou"],
  "ku": ["k", "u"],
  "kua": ["k", "ua"],
  "kuai": ["k", "uai"],
  "kuan": ["k", "uan"],
  "kuang": ["k", "uang"],
  "kui": ["k", "ui"],
  "kun": ["k", "un"],
  "kuo": ["k", "uo"],
  "la": ["l", "a"],
  "lai": ["l", "ai"],
  "lan": ["l", "an"],
  "lang": ["l", "ang"],
  "lao": ["l", "ao"],
  "le": ["l", "e"],
  "lei": ["l", "ei"],
  "leng": ["l", "eng"],
  "li": ["l", "i"],
  "lia": ["l", "ia"],
  "lian": ["l", "ian"],
  "liang": ["l", "iang"],
  "liao": ["l", "iao"],
  "lie": ["l", "ie"],
  "lin": ["l", "in"],
  "ling": ["l", "ing"],
  "liu": ["l", "iu"],
  "lo": ["l", "o"],
  "long": ["l", "ong"],
  "lou": ["l", "ou"],
  "lu": ["l", "u"],
  "luan": ["l", "uan"],
  "lun": ["l", "un"],
  "luo": ["l", "uo"],
  "lv": ["l", "v"],
  "lve": ["l", "ve"],
  "ma": ["m", "a"],
  "mai": ["m", "ai"],
  "man": ["m", "an"],
  "mang": ["m", "ang"],
  "mao": ["m", "ao"],
  "me": ["m", "e"],
  "mei": ["m", "ei"],
  "men": ["m", "en"],
  "meng": ["m", "eng"],
  "mi": ["m", "i"],
  "mian": ["m", "ian"],
  "miao": ["m", "iao"],
  "mie": ["m", "ie"],
  "min": ["m", "in"],
  "ming": ["m", "ing"],
  "miu": ["m", "iu"],
  "mo": ["m", "o"],
  "mou": ["m", "ou"],
  "mu": ["m", "u"],
  "na": ["n", "a"],
  "nai": ["n", "ai"],
  "nan": ["n", "an"],
  "nang": ["n", "ang"],
  "nao": ["n", "ao"],
  "ne": ["n", "e"],
  "nei": ["n", "ei"],
  "nen": ["n", "en"],
  "neng": ["n", "eng"],
  "ni": ["n", "i"],
  "nian": ["n", "ian"],
  "niang": ["n", "iang"],
  "niao": ["n", "iao"],
  "nie": ["n", "ie"],
  "nin": ["n", "in"],
  "ning": ["n", "ing"],
  "niu": ["n", "iu"],
  "nong": ["n", "ong"],
  "nou": ["n", "ou"],
  "nu": ["n", "u"],
  "nuan": ["n", "uan"],
  "nun": ["n", "un"],
  "nuo": ["n", "uo"],
  "nv": ["n", "v"],
  "nve": ["n", "ve"],
  "o": ["OO", "o"],
  "ou": ["OO", "ou"],
  "pa": ["p", "a"],
  "pai": ["p", "ai"],
  "pan": ["p", "an"],
  "pang": ["p", "ang"],
  "pao": ["p", "ao"],
  "pei": ["p", "ei"],
  "pen": ["p", "en"],
  "peng": ["p", "eng"],
  "pi": ["p", "i"],
  "pian": ["p", "ian"],
  "piao": ["p", "iao"],
  "pie": ["p", "ie"],
  "pin": ["p", "in"],
  "ping": ["p", "ing"],
  "po": ["p", "o"],
  "pou": ["p", "ou"],
  "pu": ["p", "u"],
  "qi": ["q", "i"],
  "qia": ["q", "ia"],
  "qian": ["q", "ian"],
  "qiang": ["q", "iang"],
  "qiao": ["q", "iao"],
  "qie": ["q", "ie"],
  "qin": ["q", "in"],
  "qing": ["q", "ing"],
  "qiong": ["q", "iong"],
  "qiu": ["q", "iu"],
  "qu": ["q", "v"],
  "qv": ["q", "v"],
  "quan": ["q", "van"],
  "qvan": ["q", "van"],
  "que": ["q", "ve"],
  "qve": ["q", "ve"],
  "qun": ["q", "vn"],
  "qvn": ["q", "vn"],
  "ran": ["r", "an"],
  "rang": ["r", "ang"],
  "rao": ["r", "ao"],
  "re": ["r", "e"],
  "ren": ["r", "en"],
  "reng": ["r", "eng"],
  "ri": ["r", "ir"],
  "rong": ["r", "ong"],
  "rou": ["r", "ou"],
  "ru": ["r", "u"],
  "rua": ["r", "ua"],
  "ruan": ["r", "uan"],
  "rui": ["r", "ui"],
  "run": ["r", "un"],
  "ruo": ["r", "uo"],
  "sa": ["s", "a"],
  "sai": ["s", "ai"],
  "san": ["s", "an"],
  "sang": ["s", "ang"],
  "sao": ["s", "ao"],
  "se": ["s", "e"],
  "sen": ["s", "en"],
  "seng": ["s", "eng"],
  "sha": ["sh", "a"],
  "shai": ["sh", "ai"],
  "shan": ["sh", "an"],
  "shang": ["sh", "ang"],
  "shao": ["sh", "ao"],
  "she": ["sh", "e"],
  "shei": ["sh", "ei"],
  "shen": ["sh", "en"],
  "sheng": ["sh", "eng"],
  "shi": ["sh", "ir"],
  "shou": ["sh", "ou"],
  "shu": ["sh", "u"],
  "shua": ["sh", "ua"],
  "shuai": ["sh", "uai"],
  "shuan": ["sh", "uan"],
  "shuang": ["sh", "uang"],
  "shui": ["sh", "ui"],
  "shun": ["sh", "un"],
  "shuo": ["sh", "uo"],
  "si": ["s", "i0"],
  "song": ["s", "ong"],
  "sou": ["s", "ou"],
  "su": ["s", "u"],
  "suan": ["s", "uan"],
  "sui": ["s", "ui"],
  "sun": ["s", "un"],
  "suo": ["s", "uo"],
  "ta": ["t", "a"],
  "tai": ["t", "ai"],
  "tan": ["t", "an"],
  "tang": ["t", "ang"],
  "tao": ["t", "ao"],
  "te": ["t", "e"],
  "tei": ["t", "ei"],
  "teng": ["t", "eng"],
  "ti": ["t", "i"],
  "tian": ["t", "ian"],
  "tiao": ["t", "iao"],
  "tie": ["t", "ie"],
  "ting": ["t", "ing"],
  "tong": ["t", "ong"],
  "tou": ["t", "ou"],
  "tu": ["t", "u"],
  "tuan": ["t", "uan"],
  "tui": ["t", "ui"],
  "tun": ["t", "un"],
  "tuo": ["t", "uo"],
  "wa": ["w", "a"],
  "wai": ["w", "ai"],
  "wan": ["w", "an"],
  "wang": ["w", "ang"],
  "wei": ["w", "ei"],
  "wen": ["w", "en"],
  "weng": ["w", "eng"],
  "wo": ["w", "o"],
  "wu": ["w", "u"],
  "xi": ["x", "i"],
  "xia": ["x", "ia"],
  "xian": ["x", "ian"],
  "xiang": ["x", "iang"],
  "xiao": ["x", "iao"],
  "xie": ["x", "ie"],
  "xin": ["x", "in"],
  "xing": ["x", "ing"],
  "xiong": ["x", "iong"],
  "xiu": ["x", "iu"],
  "xu": ["x", "v"],
  "xv": ["x", "v"],
  "xuan": ["x", "van"],
  "xvan": ["x", "van"],
  "xue": ["x", "ve"],
  "xve": ["x", "ve"],
  "xun": ["x", "vn"],
  "xvn": ["x", "vn"],
  "ya": ["y", "a"],
  "yan": ["y", "En"],
  "yang": ["y", "ang"],
  "yao": ["y", "ao"],
  "ye": ["y", "E"],
  "yi": ["y", "i"],
  "yin": ["y", "in"],
  "ying": ["y", "ing"],
  "yo": ["y", "o"],
  "yong": ["y", "ong"],
  "you": ["y", "ou"],
  "yu": ["y", "v"],
  "yv": ["y", "v"],
  "yuan": ["y", "van"],
  "yvan": ["y", "van"],
  "yue": ["y", "ve"],
  "yve": ["y", "ve"],
  "yun": ["y", "vn"],
  "yvn": ["y", "vn"],
  "za": ["z", "a"],
  "zai": ["z", "ai"],
  "zan": ["z", "an"],
  "zang": ["z", "ang"],
  "zao": ["z", "ao"],
  "ze": ["z", "e"],
  "zei": ["z", "ei"],
  "zen": ["z", "en"],
  "zeng": ["z", "eng"],
  "zha": ["zh", "a"],
  "zhai": ["zh", "ai"],
  "zhan": ["zh", "an"],
  "zhang": ["zh", "ang"],
  "zhao": ["zh", "ao"],
  "zhe": ["zh", "e"],
  "zhei": ["zh", "ei"],
  "zhen": ["zh", "en"],
  "zheng": ["zh", "eng"],
  "zhi": ["zh", "ir"],
  "zhong": ["zh", "ong"],
  "zhou": ["zh", "ou"],
  "zhu": ["zh", "u"],
  "zhua": ["zh", "ua"],
  "zhuai": ["zh", "uai"],
  "zhuan": ["zh", "uan"],
  "zhuang": ["zh", "uang"],
  "zhui": ["zh", "ui"],
  "zhun": ["zh", "un"],
  "zhuo": ["zh", "uo"],
  "zi": ["z", "i0"],
  "zong": ["z", "ong"],
  "zou": ["z", "ou"],
  "zu": ["z", "u"],
  "zuan": ["z", "uan"],
  "zui": ["z", "ui"],
  "zun": ["z", "un"],
  "zuo": ["z", "uo"]
};

/* ── 拼音拼写到 PY_MAP 表键的归一化规则（本站原创代码，不属于第三方词表）──
 * PY_INITIALS：声母列表，按「长声母优先」排：zh/ch/sh 必须在 z/c/s 前面，否则 pySplitInit 会把 zh 先切成
 *   z、把剩下的 h 当韵母，查表失败。此顺序不要动。
 * PY_V_REP：完整韵母写法 → 词表用的缩略拼写：uei→ui、iou→iu、uen→un（例：shuei→shui、niou→niu、luen→lun）。
 * PY_ZERO_REP：零声母的整体改写：ing→ying、i→yi、in→yin、u→wu（如只写 ing2，先归一成 ying2 再查表）。
 * PY_ZERO_SINGLE：零声母首字母改写：v→yu（ü 的键盘拼写）、i→y、u→w；e 保持 e。
 *   以 a/o/e 开头的零声母音节（an、ou、er 等）在词表里本来就是原样键，所以 pyToLexiconLine 里会显式排除 a/o/e。 */
var PY_INITIALS = ["zh","ch","sh","b","p","m","f","d","t","n","l","g","k","h","j","q","x","z","c","s","r"];
var PY_V_REP = { uei: "ui", iou: "iu", uen: "un" };
var PY_ZERO_REP = { ing: "ying", i: "yi", in: "yin", u: "wu" };
var PY_ZERO_SINGLE = { v: "yu", e: "e", i: "y", u: "w" };

/* 把无声调拼音拆成 [声母, 韵母]：按 PY_INITIALS 的顺序（长声母在前）匹配开头并取剩余部分；
 * 没有声母（a/o/e 开头，或 y/w 开头等）时返回 ["", body]，由调用方按零声母规则归一化。
 * @param {string} body 去掉声调数字后的无声调拼音（小写）。
 * @returns {[string,string]} 二元数组：[声母或空串, 韵母]（不校验韵母是否合法，查表阶段会报错）。 */
function pySplitInit(body) {
  for (var i = 0; i < PY_INITIALS.length; i++) {
    if (body.indexOf(PY_INITIALS[i]) === 0) return [PY_INITIALS[i], body.slice(PY_INITIALS[i].length)];
  }
  return ["", body];
}

/* word: 汉字词；pinyins: "huan2 shu1"（空格/逗号分隔）→ "还书 h uan sh u 2 2 1 1"；错误抛错 */
/**
 * 把「词 + 带调拼音串」转换成 MeloTTS lexicon 的一行文本（纯计算，无副作用、不改入参）。
 * 输出格式：词在最前，接着是每个字拆出的全部音素，最后是声调数字列表；声调按音素逐个重复，与音素一一对应。
 * @param {string} word 要纠正读音的汉字词；这里的长度按 JS 字符串的 UTF-16 码元数计算。
 *   常见汉字占 1 个码元；生僻字、表情符号等属于“代理对”、会占 2 个码元，所以不能写进这种逐字对齐的词条（会与拼音个数对不上）。
 * @param {string} pinyins 每个汉字一段带调拼音，用空格或逗号分隔，声调 1~4，轻声可写 0 或 5。
 * @returns {string} 可直接写进 lexicon.txt 的一行，例如「还书 h uan sh u 2 2 1 1」。
 * @throws {Error} 拼音个数与汉字数不一致、某段缺少合法声调数字、或音节不在 PY_MAP 时抛出中文错误。
 */
function pyToLexiconLine(word, pinyins) {
  /* 第①步：把逗号统一换成空格（两种分隔符都接受），再按一个或多个空白切分，并过滤掉空串
   * （首尾多余空格或连续空格会产生空段）；pys 是 pinyin 的缩写，每个元素对应一个汉字的拼音。 */
  var pys = String(pinyins).replace(/,/g, " ").split(/\s+/).filter(function (p) { return p; });
  /* 第②步：逐字对齐校验。每个汉字必须正好分到一段拼音，少了或多了都无法确定声调属于谁，直接抛错。 */
  if (pys.length !== word.length) throw new Error("拼音数量(" + pys.length + ")与字数(" + word.length + ")不一致：" + word);
  /* phones 收集所有音素（如 h、uan、sh、u），tones 收集与音素一一对应的声调数字；顺序都必须保留。 */
  var phones = [], tones = [];
  for (var i = 0; i < pys.length; i++) {
    var py = pys[i].trim();
    // 轻声兼容两种写法：词表约定用 5 表示轻声，因此把末尾的 0 先改写成 5，其它 1~4 保持不动。
    if (py.slice(-1) === "0") py = py.slice(0, -1) + "5";
    /* 必须带 1~5 的声调数字（此时末尾的 0 已被改成 5）：没有声调或结尾不是数字都无效，
     * 因为输出里每个音素都要配一个声调；错误提示告诉用户正确格式。
     * 【2026-12-27 注】空拼音要先靠前面的 !py 拦下：JS 里 "12345".indexOf("") 返回 0（看起来像“找到了”），
     * 不先判空的话空串会误过这一关。 */
    if (!py || "12345".indexOf(py.slice(-1)) < 0) throw new Error("拼音必须带声调数字(2/3/4/5/1)：" + py);
    // 拆出最后一位数字作为该字的声调；body 是去掉末位数字后的无声调拼音，接着拆声母/韵母并查表。
    var tone = parseInt(py.slice(-1), 10);
    var body = py.slice(0, -1);
    var sp = pySplitInit(body);
    var key;
    /* 第③步：拼写归一化 + 查表。
     * 有声母：sp[0] 是声母，sp[1] 是韵母；韵母若写成完整的 uei/iou/uen，先用 PY_V_REP 换成表里用的 ui/iu/un，
     *   再拼成「声母+韵母」的音节键（如 sh + ui → shui）。
     * 没有声母：先试 PY_ZERO_REP 的整音节改写（ing→ying、i→yi、in→yin、u→wu）；
     *   不命中再看是不是 i/u/ü(v) 开头，把首字母换成 y/w/yu（如 ia→ya、ua→wa、ve→yue）；
     *   以 a/o/e 开头保持原样（an、ou、er 等键本身就是零声母拼写），y/w 开头的也原样去查表。
     * 【2026-12-27 注】声母表里没有 y、w：像 yi、ying、wu、ya 这类以 y/w 开头的写法会走“没有声母”分支，
     *   既不属于 PY_ZERO_REP 的四个整音节改写，首字母 y/w 也不在 PY_ZERO_SINGLE 里，所以原样当键去查表（PY_MAP 本身就有 yi/ying/wu/ya 等键）。
     *   零声母的 ü（键盘常打 v，如 v2、ve4）则靠 PY_ZERO_SINGLE 的 v→yu 变成 yu、yue 再查表。 */
    if (sp[0]) {
      var fin = PY_V_REP[sp[1]] || sp[1];
      key = sp[0] + fin;
    } else {
      if (PY_ZERO_REP[body]) key = PY_ZERO_REP[body];
      else if (body.length && PY_ZERO_SINGLE[body[0]] && body[0] !== "e" && body[0] !== "a" && body[0] !== "o") key = PY_ZERO_SINGLE[body[0]] + body.slice(1);
      else key = body;
    }
    /* 表里没有这个键说明拼音写错或超出词表覆盖范围；抛出带键名的中文错误，绝不让 undefined 混进词典。 */
    if (!PY_MAP[key]) throw new Error("未知音节：" + key + "（模型映射表无此音）");
    var ph = PY_MAP[key];
    // 按原顺序加入该音节的每个音素；并给每个音素都记一次同一个声调（如 huan 拆成 h、uan 两个音素 → 两个「2」）。
    for (var j = 0; j < ph.length; j++) phones.push(ph[j]);
    for (var k = 0; k < ph.length; k++) tones.push(tone);
  }
  /* 第④步：拼成 lexicon 的一行：先放词，再依次放所有音素、再放所有声调数字，用单个空格连接。
   * 例：("还书", "huan2 shu1") → "还书 h uan sh u 2 2 1 1"。 */
  return [word].concat(phones, tones.map(String)).join(" ");
}
