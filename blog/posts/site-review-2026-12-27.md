---
title: maomaowang.top 是怎么搭起来的，还有我在还的账
date: 2026-12-27 20:53
type: article
tags: [静态站, Service Worker, TTS, Firestore, 复盘]
summary: 没有前端框架和打包器的个人站，怎么手动对版本号、画游戏素材、外置 170MB 的 TTS 模型，以及我还在还的账。
---

今天是 2026 年 12 月 27 日。这个站是我一个人做的，界面、代码、测试、部署、文档都自己来。它现在是纯静态的 HTML/CSS/JS，放在 GitHub Pages 上，前面挡一层 Cloudflare，登录和在线文章靠 Firebase Auth 和 Firestore；没有前端框架，也没有打包器。写这篇不是列成绩单，是想把几个当时只能这么选的地方记下来，顺便认一认后来发现的欠账。

## 版本号靠手对

没有打包器，就没有内容哈希。每次改完 CSS 或 JS，我只能手改引用页上的 `?v=`，再改 `sw.js` 里的 `CACHE_NAME`，再改 `main.js` 里的注册地址，把新资源塞进 `CORE_ASSETS`。三处版本要对上，而且每个引用了这个文件的页面都得改到。现在是 `CACHE_NAME` 为 `maomao-v132`，注册地址是 `/sw.js?v=132`，`CORE_ASSETS` 207 项；TTS 那边还有一套独立的 `VERSION`（`tts-web-v39`）和模型缓存（`tts-web-models-v7`）。

```js
const CACHE_NAME = "maomao-v132";
navigator.serviceWorker.register("/sw.js?v=132", { updateViaCache: "none" });
```

好处很直接：没有依赖，不用 `npm install`，中文注释原样留着，改一行刷新就看得到。代价也直接：版本号会忘。几个小游戏页不在预缓存清单里，导航请求走网络优先，改完容易生效；它引用的共享 CSS、脚本和图片在清单里，漏 bump 就会持续拿旧副本。还有一个容易忽略的地方：缓存键就是带 `?v=` 的完整 URL，清单里的地址和页面请求的地址差一个查询串，就会被当成两个缓存键，所以预缓存里的 `?v=` 必须和页面完全一致。

后来踩到的债：`scripts/build-blog.mjs` 里有一张 V 表，管静态博客生成物引用的资源版本。有一次它落后于已经提交的 blog 页面（`site-system` 17 对 19、`site-pages` 17 对 18、`site-shell` 14 对 17），直接重建会把页面里的版本降级，等于刚改完又生成一份旧缓存引用。发现后把基线写回 V 表，之后再改模板先核对这张表。更吓人的一次是主站 `sw.js` 的 `activate` 把所有不属于当前 `CACHE_NAME` 的缓存都删了，连 TTS 的 `tts-web-*` 一起带走。改成只删 `maomao-` 前缀且不等于当前缓存的名字，补了 13 个测试：旧的 `maomao-*` 删掉，当前缓存、TTS 的两个缓存和无关缓存都留下。

新 SW 接管时（`controllerchange`，或 `updatefound` 后 `activated`），如果页面加载时就处在旧 SW 的控制下，`main.js` 会弹一条底部提示，点“刷新更新”才 reload，点“稍后”就关掉。

## 素材自己画，塔防拆开写再拼回去

小游戏用 Canvas，一是页面里本来全是原生 JS，不想为贪吃蛇和鱼拖一个引擎进来；二是素材。贪吃蛇、大鱼吃小鱼都是 Pillow 脚本画的透明 PNG，贪吃蛇 18 张，鱼 16 张，脚本里标好文件名和尺寸，重画时不用翻页面；只补某一张可以用 `python3 scripts/generate_fish_assets.py --only fish_player,fish_large_berry`。鱼最麻烦的是图中心要对上碰撞圆心：页面里 `ART_SPAN = 2.2` 表示图片半宽是碰撞半径的 2.2 倍，脚本和页面各写一份，改一处不改另一处，看起来只是素材大小变了，实际吃没吃到、碰没碰到会跟着偏。`--check` 现在按像素比，不按文件字节比，因为 Pillow 版本不同 PNG 字节会变；当时手机上实测那 16 张像素一致，字节不同就标一个 PIXEL。

贪吃蛇以前是真的会“没玩就死”：页面加载后直接 `setInterval` 自动跑，不操作约 2.5 秒撞右墙，死了又 `alert` 再重开，于是循环。现在拆成 `ready / running / over`，等第一次有效方向输入才启动，单定时器加令牌防旧回调，切后台停表，回前台不补步；速度从 160ms 起步、每吃一颗减 4ms、下限 90ms。碰撞和计分还是原来的 `ArcadeRules.stepSnake`，没有顺手把规则一起重写。

塔防《共鸣之塔》走了另一条路：源码按文件拆在 `games/td/source/src/`（4 个 CSS、22 个 JS），发布和测试用 `build.js` 拼回单文件 `games/td/source/game.html`。这样手机里双击 HTML 就能玩，单文件也方便整份拿走；仓库里只维护 `src/`。

```bash
node games/td/source/src/build.js
node games/td/source/test/deep4.js games/td/source/game.html
```

测塔防没有浏览器，测试把 `game.html` 里的脚本抽出来塞进假 DOM 跑，一共 59 个脚本。改之前是 53/59，逐个数：`deep22_towercards` 是真正的 bug，冰塔卡牌的 `slowR` 没在 `elemAt()` 里复制，霜环扩散不生效，补上后 Lv1 范围从 1.0 格变成 1.2 格，这是玩法改动，不是修测试；`deep10_combo` 是测试里大小写比较写错，`deep42`、`deep43`、`deep44b` 是假 DOM 的 `classList` 测试桩过时，`deep45b` 的白名单漏了 `shareBtn`，`deep35` 是路径距离判定不准。修完 59/59。还发现 `build.js` 的 `strip()` 只认 LF，CRLF 工作树里重建时每个文件都会多一个空行，一份产物多出 51 行；改成兼容 `\r?\n` 后 LF 和 CRLF 构建结果一致，连续构建两次 cmp 相同。源码现在是 LF，所以这个修复没有改变当时 `game.html` 的字节。

假 DOM 毕竟不是真浏览器，但能把卡牌数值没被复制这类问题在本地揪出来。

## 170MB 的 TTS 放在别的仓库

浏览器本地 TTS 用 sherpa-onnx 的 WASM 加 MeloTTS，模型不放主站仓库，放在公开仓库 `maomao-site-assets` 的 `tts/` 下，走 raw 和 CORS。原因很现实：模型清单加起来 177,502,469 字节，约 169.3 MiB，页面里就口语化成“约 170MB”；主站跑的是 GitHub Pages，工作树和 Git 历史都怕这种大二进制。运行时 `sherpa-onnx-*` 留在仓库，模型才外置。`model.onnx` 其实是两个分卷 `model.part1` 和 `model.part2`，下载后还要拼起来。

之前进度百分数会从 89% 跳回 2%，后来改成按清单里的名义大小汇总总量，界面上的已下载值只取更大值，不再往回退。速度用最近约 4 秒的窗口算，显示 `MB/s` 或 `KB/s`，剩余时间按 `mm:ss` 向上取整，没下完不显示 `00:00`。取消下载用 `AbortController` 中止当前请求，已经下完的分卷保留，按钮变“继续下载”，走原来的重试路径。清理模型缓存只删 `tts-web-models-*`（当前是 `tts-web-models-v7`），`tts-web-v39` 和主站的 `maomao-v132` 都不动；下载中、准备模型或合成中不能清，清完会终止旧 Worker、重置状态，下次重新下载。

这里有个问题：页面点了取消，页面侧确实不读了，但 SW 那层缓存还在把上游读完、写进 `tts-web-models-v7`。本地用慢速上游复现，修复前取消后上游仍然传完 8MiB、写完整个缓存。改法是给 SW 里的上游 `fetch` 单独建 `AbortController`，并把交给页面的 body 包一层 ReadableStream，页面的 `cancel()` 里中止上游、取消 reader，同时接上 `request.signal`，`cache.put` 也补了 catch。同样的本地测试，取消后 285ms 上游收到 close，停在 2MiB，没写缓存；跨域上游是 165ms；正常下完仍走缓存。

这条链路还有没验证的地方：真实公网 170MB 下载、真机上的合成和试听我没跑，只看过 mock 流、本地模型和本地慢速上游；响应头到达之前就取消也没测；Firefox 控制台在取消时仍会打一条 SW intercepted 的错误，旧版同样有，没有未捕获异常。

## 是不是站长，前端说了不算

站长判断在前端统一走一个函数：`MMOwner.isOwner(user)`，条件是真实 Firebase User、uid 等于 `SITE_OWNER_UID`、`emailVerified` 为 true。它决定顶栏显不显示“站长”、文章列表有没有编辑和改时间、管理页给不给表单。这东西只能当体验层：源码是公开的，隐藏只是不渲染，不能把“页面上没有按钮”当成权限。

真正的边界在两处。Firestore 规则里，`scores` 允许公开 create，但有字段白名单、游戏白名单、分数范围和昵称长度，delete 只给站长；`special` 只给站长写；`blog_posts` 公开只读 `published == true` 的，草稿和写操作只有站长；`site_announcement/current` 公开读、站长写；`contact_messages`、用户、TTS 词表和偏好、`honeypot_events` 客户端一律拒绝，只能由 Admin SDK 访问。另一处是 `maomao-admin-api`：每个敏感接口自己验 Firebase ID Token，服务端用 `OWNER_UID` 加 `email_verified` 判断站长，不信前端传来的 uid/role；请求体上限 512KB，字段白名单、类型和长度校验，多余字段拒收，留言同 uid/IP 60 秒限流。

站长中心页面上的分级其实就三层：未登录只看到登录卡；普通登录用户只有“这里是站长自留地”和回首页，没有表单和数据；uid 对且邮箱已验证才进工作台。工作台里的文章、公告直连 Firestore，留言、用户、玩家汇总和蜜罐走后台 API。旧的五个管理页保留原 URL，只统一了皮肤和导航，脚本、接口和权限判断没动；蜜罐看板非站长连数据都不请求，接口对游客 401、普通用户 403。退出或降权时会用 `clearSensitiveData()` 清掉内存里的文章、公告、留言、蜜罐和表单 DOM。

规则有个很实际的限制：Firestore Rules 不能遍历 list。公告的 `links` 只能要求是 list，里面元素的格式得前端校验；`String.matches()` 还是整串匹配，不是 JS 里的前缀匹配。公告想加“紧急”级别，但规则白名单里没有 `level` 字段，那几天也没有可用的规则发布凭据，我没有放宽白名单，而是把紧急编码进 id 前缀 `urgent-`，旧数据没前缀就按普通处理。到现在，线上规则还是 2026-12-25 01:46 发布的那份，12 月 26 日和 27 日的几轮都没改它；35 条规则用例记在 `docs/firestore-rules-cases.md`，但 emulator 一直没装、也没跑过，这个欠账还在。更根本的是，排行榜公开上报没法靠规则证明成绩是真的，规则只能降低污染，彻底防作弊得靠 App Check 或服务端权威计分。

## 验收的数字要看口径

测试也不只是把通过的跑出来。分享面板里的二维码，是我自己写了个编码器，拿 segno 1.6.6 对 34 个用例，只有 5 个一致；修到能用没把握，就干脆把编码器、`qrMatrix()`、按钮、面板画布和样式一起删了，文档里“支持二维码”的说法也删了。留一个隐藏按钮更糟，用户扫不出来会以为是自己手机的问题。动态文章加载后改 title、og 和 canonical 那段，也只在本地验证过；爬虫拿到的是静态壳，微信、QQ 的真实抓取没测，静态文章到现在还是 0 篇发布。

小游戏的纯规则测试用 Node 跑：

```bash
node --test-isolation=none --test games/test/*.test.cjs
```

现在是 21/21；塔防另行 59/59。浏览器回归用的是 Linux 上的 Playwright Firefox 162 无头浏览器，加本地预览和 mock 的 Firebase、Firestore、后台 API，真站长登录后的线上写入没有真账号，170MB 的 TTS 也没有真公网下载。也就是说，很多“通过”只证明了前端在假数据下的行为，不等于线上真账号、真手机走通了。

Lighthouse 也容易被数字骗。我用 Lighthouse 13.9.1 的 Node CLI 加 Chrome headless shell 161，移动端是 Slow 4G 加 4× CPU 的模拟，每页每档只跑一次。最近一次移动端七页分数是 89、72、92、82、89、94、56（首页、博客、游戏大厅、贪吃蛇、鱼、TTS、未登录的站长中心），无障碍都到了 100；但同一处改动的贪吃蛇两次分别跑出 90 和 82，博客也出现过 76 和 72，单次波动大概 ±4~8 分。更影响判断的是外网：这一轮外网可达（gstatic、Firebase 的请求会真的成功或超时），上一轮记录写的是不可达，口径不一致；用解析器屏蔽外网后，未登录站长中心是 70 分，正常外网下连跑两次是 56 分，再上一轮记录是 74 分，我没法确定 56 是不是代码造成的，只能留到真实网络复测。所以这些分数我只记单次和波动，不把个位数变化说成优化成果。

还有几件我刻意不做的：不压缩 JS 和 CSS，因为要保留教程级中文注释，Lighthouse 的 unminified-* 扣分就留着；不重写 Git 历史。仓库最胖的时候 `.git` 约 1.1G，备份后删掉 10 个旧 tag 和 Release 再 gc，降到 66M（全新克隆 67M），后面几轮提交又到 82M。当前树里已经没有那些旧音频和未授权封面，但它们仍在 main 的历史对象里；重写会改掉所有提交 SHA，别的克隆得重新拉，我没做。

接下来我还想修的是几件小的：把共享样式按页面真正用到的规则再收一收，贪吃蛇首屏拆脚本的事单独做一轮；TTS 的真机 170MB 下载、取消、合成，找一天在 WiFi 下走一遍。没验证的还有真实站长登录写入和桌面 Chrome 真实网络的 Lighthouse，尤其想把 `/owner/` 那 56 分和有外网时的 70 分对上。Git 历史里留下的旧对象我只记着，不打算为了它去改 main 的历史。
