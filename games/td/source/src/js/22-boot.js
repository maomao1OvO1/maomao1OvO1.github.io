/* ══════════════════════════════════════════════════════════════════════════
 * 21-boot.js —— 启动绑定：事件接线、设置加载、首页渲染、进入主循环
 *
 * 来源：game.html 第 7230-7399 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 * ══════════════════════════════════════════════════════════════════════════ */

/* 【模块说明（补充）】
 * 用途：页面最后的启动接线，把 HTML 按钮接到各模块函数；初始化学员/图鉴/天气侧栏、
 * 技能栏、设置并刷新首页，最后启动 16-loop.js 的帧循环。旧文件头写「21-boot.js」是
 * 拆分前的原名，实际加载文件名以 README 和 index.html 的 `js/22-boot.js` 为准。
 * 加载顺序：最后一个（第 22 个），位于 DOM 之后；它在外层 IIFE 内立即执行一个启动 IIFE，
 * 只执行一次。页面一加载就注册所有监听并启动动画，不等待玩家点击。
 * 依赖全局量/函数：running、paused、last、endless、lvIndex、tutorial、speedMul、
 * SPEED_LIST_NORMAL/ENDLESS、buffChoiceOpen、pendingUpdate、bookTab、sideOpen/sideSig、
 * UI_BRIEF、ENEMY_ART、LOW_FX；调用 showLevels/openTalents/startEndless/startLevel/
 * pauseGame/resumeGame/hideAll/showTip、showSet/hideSet/toggleSfx/toggleMus/toggleFx/
 * clearProgress/loadSettings/applyLowFX/syncSetBtns、bookShow/bookRender/bookHide、
 * saveEncode/saveImport/saveToClipboard/saveShareText/saveEndless/saveEndlessBest、
 * renderHome/renderSkillBar/resize/draw、SFX 与各面板/玩法函数。
 * 依赖 DOM id：按钮 startBtn、againBtn、talentBtn、retryBtn、introBtn、pauseBtn、supportBtn、
 * clearSupport、overSupport、wxBox、homeVer、verCloseBtn、verCopyBtn、homeEndlessBtn、
 * homeDailyBtn、speedBtn、skipBuffBtn、resumeBtn、endSaveBtn、restartBtn、toLevelsBtn、
 * toLevelsBtn2、nextBtn、lvBackBtn、helpBtn、helpBackBtn、levelsBtn、updCheckBtn/updOkBtn/
 * updCancelBtn、setBtn1/setBtn2/setSfxBtn/setMusBtn/setExpBtn/setCopyBtn/setShareBtn/
 * setImpBtn/setFxBtn/setClearBtn/setBackBtn/setBriefBtn/setArtBtn、bookBtn/bookTabMob/
 * bookTabTower/bookTabReso/bookTabBuff/bookTabSys/bookTabInfo/bookTabWx/bookTabAch/
 * bookBackBtn、tutBtn/tutAgainBtn/tutGoBtn/tutHomeBtn、swStrip/swWx、startOv/helpOv/
 * introOv/updOv/buffOv/saveCode/verBody、#speedBtn 等（部分经被调函数访问）。画布不由
 * 本文件直接绘制；resize/draw 由被调函数负责。存储：启动经 loadSettings 读 `td_settings`；
 * 侧栏偏好经 SIDE_KEY 读 `td_sideOpen`；按钮间接调用 saveEndless（td_endless_save）、
 * saveEndlessBest（td_endless_best）、saveImport（td_prog 等），本文件不自行拼存储键。
 * 主要流程：注册事件 → 恢复侧栏与设置 → 刷新技能栏和首页 → requestAnimationFrame(frame)。
 * 修改注意点：新增按钮/图鉴页签必须同时在 HTML 设 id、这里 on 绑定并在渲染处处理分支
 *（旧版漏绑天气/成就页签的 bug 见下方）；on 的回调必须无参、不能依赖事件对象，因为 on
 * 已拦截冒泡并仅调用 fn()。改数值/机制同步 games/td/docs/manual.md；在 games/td/source
 * 下重跑 `node src/build.js`，测试读 game.html，不要直接编辑生成物。注意旧存档兼容、
 * 勿把 hideAll 等公共函数改成破坏暂停/返回路径的逻辑；音频全是内置 Web Audio，不能加外部音频。
 */
(function(){
  /* 事件绑定小工具：按 id 给元素挂 click 监听（不存在则跳过），页面底部统一绑定所有按钮 */
  /* @param {string} id 目标元素 id；元素不存在则什么也不做
   * @param {Function} fn 无参点击回调，本函数会代它阻止事件冒泡后调用；不向 fn 传事件对象
   * @returns {void} 只挂监听，不立即执行回调；监听为 click */
  function on(id, fn){ var el = document.getElementById(id); if (el) el.addEventListener('click', function(e){ e.stopPropagation(); fn(); }); }
  /* 首页「▶ 开始防御」：进入选关地图（不是直接开始某关）。showLevels 内部会 hideAll。 */
  on('startBtn', function(){ showLevels(); });
  /* 结算页的「再来/返回」类按钮：同样回到选关地图。 */
  on('againBtn', function(){ showLevels(); });
  /* 打开永久天赋面板（消耗星核的转生成长由 openTalents 负责）。 */
  on('talentBtn', function(){ openTalents(); });   /* v8.2 转生天赋面板 */
  /* 失败页「重试」：无尽就开新无尽局，否则以 lvIndex 指定关卡重开；|0 把索引规整为整数。
   * 最后 hideAll 收起失败层，start* 已负责重置战场与显示开幕层。 */
  on('retryBtn', function(){                          /* v8.7 失败后立刻重开（不用回首页重新点） */
    if (endless) startEndless(); else startLevel(lvIndex | 0);
    hideAll();
  });
  /* 关卡/无尽开幕层「开始战斗」：只藏开幕层并恢复运行；last=0 让下一帧不拿旧时间差计算。 */
  on('introBtn', function(){                          /* v8.4 关卡开幕提示 → 开始战斗 */
    document.getElementById('introOv').classList.add('hidden');
    running = true; paused = false; last = 0;
  });
  /* HUD 暂停按钮：只有战场正在运行且尚未暂停时才调用 pauseGame，防止重复暂停/覆盖 BGM 音量。 */
  on('pauseBtn', function(){ if (running && !paused) pauseGame(); });
  /* v9.16 支持作者入口（主界面页脚 / 通关结算 / 失败结算）—— 三处都开同一个页面 */
  /* 三处支持入口共用 openSupport：APK 原生打开浏览器或网页版新标签页，失败则提示手动地址。 */
  on('supportBtn', openSupport);
  on('clearSupport', openSupport);
  on('overSupport', openSupport);
  /* HUD 天气框：打开天气说明/图鉴，不直接改天气状态。 */
  on('wxBox', function(){ showWeatherHelp(); });      /* v8.18：点 HUD 天气框看完整说明 */
  /* 首页版本号：打开/收起版本信息面板。 */
  on('homeVer', function(){ toggleVerInfo(); });       /* v8.23：点版本号 → 开/关版本信息面板 */
  /* 版本面板关闭；只 UI 收起，不改已安装版本。 */
  on('verCloseBtn', function(){ hideVerInfo(); });
  /* 复制版本信息：优先走 saveToClipboard；成功给提示，失败把只读 textarea 插到版本正文顶部，
   * 让不能自动复制的 WebView/旧浏览器也能长按手动选择。 */
  on('verCopyBtn', function(){
    var t = verInfoText();
    var okc = false;
    try { okc = saveToClipboard(t); } catch (e) {}
    if (okc) showTip('📋 已复制版本信息，直接粘贴给对方就行');
    else {
      var ta = document.createElement('textarea');
      ta.value = t;
      var bd = document.getElementById('verBody');
      if (bd) bd.insertBefore(ta, bd.firstChild);
      showTip('自动复制失败：请长按上面的文本框手动复制');
    }
  });
  /* v8.18 左侧信息栏：点天气图标直接看天气说明，点其它图标展开/收起详情 */
  /* 左侧信息栏启动 IIFE：绑定点击，天气小图标(id=swWx)打开天气说明，其它区域切换展开；
   * 从 td_sideOpen 恢复上次偏好（只把字符串 '1' 视为展开，读取异常默认折叠）；sideSig=''
   * 清空内容签名，强制 updateSideBar 首轮重建 DOM。无返回值。 */
  (function(){
    var strip = document.getElementById('swStrip');
    if (strip) strip.addEventListener('click', function(e){
      e.stopPropagation();
      var t = e.target;
      if (t && t.id === 'swWx'){ showWeatherHelp(); return; }
      sideToggle();
    });
    try { sideOpen = (localStorage.getItem(SIDE_KEY) === '1'); } catch (er) { sideOpen = false; }
    sideSig = ''; updateSideBar();
  })();
  /* 首页无尽胶囊：有资格且有存档则续玩，否则开新局；入口判断在 enterEndless。 */
  on('homeEndlessBtn', function(){ enterEndless(); });        /* v8.18：首页直接进无尽 */
  /* 首页每日胶囊：true 表示从首页进入，开始今日种子挑战/或提示今日状态由 startDaily 决定。 */
  on('homeDailyBtn', function(){ startDaily(true); });        /* v8.18：首页直接进每日挑战 */
  renderSkillBar();          /* v8.5：技能栏（4 个主动技能，各自冷却） */
  /* 倍速切换：按当前模式取档位表，从当前 speedMul 找下一档（循环）；unknown 值时 idx=0
   * 后取 list[1]（即会跳到第 2 档）。切换后刷新按钮、清时间戳防止大 dt、提示并播点击音。 */
  on('speedBtn', function(){
    var list = endless ? SPEED_LIST_ENDLESS : SPEED_LIST_NORMAL;
    var idx = list.indexOf(speedMul);
    if (idx < 0) idx = 0;
    speedMul = list[(idx + 1) % list.length];
    updateSpeedBtn();
    last = 0;                                  // 清掉上一帧时间戳，避免切换瞬间 dt 跳变
    showTip(speedMul >= 5 ? ('⏩ ' + speedMul + ' 倍速（无尽快进）') : ('⏩ ' + speedMul + ' 倍速'));
    SFX.click();
  });
  /* 跳过强化卡换 150 金币：必须弹层可见且 buffChoiceOpen 为真（只认真正的波次三选一，
   * 防止复用 buffOv 的商店/技能/天赋界面里骗金币）。成功后标记教学、加钱、刷 HUD、关面板，
   * 恢复运行并重置计时；如果教学模式计数也会让旧步骤推进。 */
  on('skipBuffBtn', function(){
    if (document.getElementById('buffOv').classList.contains('hidden')) return;
    /* v8.12 修「无限刷金币」：商店 / 技能说明 / 天赋面板都复用同一个弹层，
       原来只要弹层可见就能点跳过拿钱 → 现在必须真的处在「波次结束三选一」状态才算数 */
    if (!buffChoiceOpen){ showTip('只有每波结束选强化卡时才能跳过换金币'); return; }
    buffChoiceOpen = false;
    if (tutorial) tutMark('buff');      /* TUTORIAL_PATCH_V1：教学第 4 步 —— 跳过也算完成 */
    goldAdd(150);
    updateHud();
    closeBuffPanel();
    running = true; paused = false; last = 0;
    SFX.coin();
    addFloat(W / 2, H * 0.4, '跳过强化  +150', '#ffd76a');
  });
  /* 暂停面板「继续」：resumeGame 收起弹层、解除暂停、恢复 BGM 音量。 */
  on('resumeBtn', resumeGame);
  /* 无尽暂停面板「保存并退出」：非无尽不处理；静默存当前战局，停局面并清理 endless
   * 标志后回选关地图，保留 td_endless_save 供之后「继续 N 波」。 */
  on('endSaveBtn', function(){
    if (!endless) return;
    saveEndless(false);
    running = false; paused = false; endless = false;
    showLevels();
  });
  /* 暂停面板「重新开始」：按当前模式分流到新无尽局/教学/当前正式关卡，三者各自重置战局。 */
  on('restartBtn', function(){ if (endless) startEndless(); else if (tutorial) startTutorial(); else startLevel(lvIndex); });
  /* 结算/暂停后的「返回关卡」：若仍处无尽先刷新无尽最高纪录（只在破纪录时才写入），再停
   * 运行、清暂停并回选关。注意这里不删除无尽中途存档，所以之后可能继续。 */
  on('toLevelsBtn', function(){ if (endless) saveEndlessBest(); running = false; paused = false; showLevels(); });
  /* 另一个返回选关的按钮：直接 showLevels（内部 hideAll 会收起弹层并刷首页）。 */
  on('toLevelsBtn2', function(){ showLevels(); });
  /* 通关面板「下一关」：存在下一关就直接开始它，否则回选关地图；不在这里额外解锁，解锁由 levelClear 做。 */
  on('nextBtn', function(){ if (lvIndex + 1 < LEVELS.length) startLevel(lvIndex + 1); else showLevels(); });
  /* 选关返回首页：先收起所有弹层，再单独显示 #startOv 并同步主按钮历史文案。 */
  on('lvBackBtn', function(){ hideAll(); document.getElementById('startOv').classList.remove('hidden'); syncTutLabel(); });
  /* 首页「玩法帮助」：收起其它层后显示 #helpOv，并播放面板打开音效。 */
  on('helpBtn', function(){ hideAll(); document.getElementById('helpOv').classList.remove('hidden'); SFX.panelOpen(); });
  /* 帮助返回首页：收起帮助并显示 #startOv，播放面板关闭音效。 */
  on('helpBackBtn', function(){ hideAll(); document.getElementById('startOv').classList.remove('hidden'); SFX.panelClose(); });
  /* 「选择关卡」按钮：重绘关卡地图并播放点击音；地图内容由 showLevels 按存档生成。 */
  on('levelsBtn', function(){ showLevels(); SFX.click(); });
  /* —— 设置面板 —— */
  /* 检查更新入口：checkUpdate 用 fetch 拉 version.json，有新版才显示更新层。 */
  on('updCheckBtn', function(){ checkUpdate(); });      /* v8.17 一键检查更新 */
  /* 更新层「下载」：doUpdateDownload 关层，有下载地址就交系统浏览器；否则只提示。 */
  on('updOkBtn', function(){ doUpdateDownload(); });
  /* 更新层「取消」：只收起弹层并清 pendingUpdate，不下载不安装。 */
  on('updCancelBtn', function(){ document.getElementById('updOv').classList.add('hidden'); pendingUpdate = null; showTip('已取消'); });
  /* 文字详略切换：toggleUiBrief 改 UI_BRIEF 并刷新显示，回调再把按钮文案同步为简易/详细。 */
  on('setBriefBtn', function(){               /* v8.14 全局文字详略 */
    toggleUiBrief();
    var _b2 = document.getElementById('setBriefBtn');
    if (_b2) _b2.textContent = '📄 文字模式：' + (UI_BRIEF ? '简易' : '详细');
  });
  /* 敌人美术切换：cycleEnemyArt 在允许的美术风格间循环，回调同步当前风格显示名。 */
  on('setArtBtn', function(){                 /* v8.11 敌人美术风格循环切换 */
    cycleEnemyArt();
    var _ab2 = document.getElementById('setArtBtn');
    if (_ab2) _ab2.textContent = '🎨 敌人美术：' + enemyArtName(ENEMY_ART);
  });
  /* 首页齿轮入口：以 'start' 来源打开设置，关闭后回首页。 */
  on('setBtn1', function(){ showSet('start'); });
  /* —— 图鉴：入口 / 分页 / 返回 —— */
  /* 首页图鉴入口：默认打开怪物页，bookShow 会记录并冻结战场、隐藏首页。 */
  on('bookBtn', function(){ bookShow('mob'); });
  /* 下面 8 个页签回调同一模式：把当前分页 bookTab 设为对应值，调用 bookRender 重绘内容，
   * 再播图鉴翻页音效。8 个值依次为 monster 对象页 'mob'、炮塔 'tower'、共鸣 'reso'、
   * 强化卡 'buff'、体系 'sys'、资料/关卡 'info'、天气 'wx'、成就 'ach'。 */
  on('bookTabMob', function(){ bookTab = 'mob'; bookRender(); SFX.bookTab(); });
  on('bookTabTower', function(){ bookTab = 'tower'; bookRender(); SFX.bookTab(); });
  on('bookTabReso', function(){ bookTab = 'reso'; bookRender(); SFX.bookTab(); });
  on('bookTabBuff', function(){ bookTab = 'buff'; bookRender(); SFX.bookTab(); });
  on('bookTabSys', function(){ bookTab = 'sys'; bookRender(); SFX.bookTab(); });
  on('bookTabInfo', function(){ bookTab = 'info'; bookRender(); SFX.bookTab(); });
  /* v8.25 补：v8.18 的「🌤 天气」与 v8.21 的「🏆 成就」两个页签当时忘了绑点击 →
     点上去毫无反应（毛毛报的 bug）。以后新增图鉴页签，除了 bookRenderTabs 的 ids 表和
     bookRender 的分支，**必须在这里补一行绑定** —— test/deep45b_uiwiring.js 会自动查这件事。 */
  on('bookTabWx', function(){ bookTab = 'wx'; bookRender(); SFX.bookTab(); });
  on('bookTabAch', function(){ bookTab = 'ach'; bookRender(); SFX.bookTab(); });
  /* 图鉴返回：bookHide 关闭 #bookOv、恢复打开前的 menuPause 并回首页。 */
  on('bookBackBtn', bookHide);
  /* 暂停面板的齿轮：以 'pause' 来源打开设置，关闭时回暂停层（paused 保持 true）。 */
  on('setBtn2', function(){ showSet('pause'); });
  /* 音效/音乐/画质开关：各自的 toggle* 负责改状态、应用、存档和刷新提示。 */
  on('setSfxBtn', toggleSfx);
  on('setMusBtn', toggleMus);
  /* 生成存档分享码：saveEncode 只读当前进度，结果填入 #saveCode 文本框并提示可复制/分享。 */
  on('setExpBtn', function(){
    var code = saveEncode();
    var el = document.getElementById('saveCode');
    if (el) el.value = code;
    setMsg('存档码已生成，点「复制」或「分享」发出去', '#7cf5c0');
    SFX.click();
  });
  /* 复制存档码：优先用输入框里玩家正在编辑/粘贴的内容，空时才新生成并回填；结果写入状态行。 */
  on('setCopyBtn', function(){
    var el = document.getElementById('saveCode');
    var code = (el && el.value) ? el.value : saveEncode();
    if (el && !el.value) el.value = code;
    setMsg(saveToClipboard(code) ? '已复制到剪贴板' : '复制失败：请长按输入框手动复制', '#7cf5c0');
  });
  /* 分享存档：取输入框内容或新生成码，拼上介绍、存档码、网站与 MIT 开源致谢文案；先试
   * Android 原生分享，其次复制整段，两者都失败才提示长按手动复制。 */
  on('setShareBtn', function(){
    var el = document.getElementById('saveCode');
    var code = (el && el.value) ? el.value : saveEncode();
    if (el && !el.value) el.value = code;
    /* v8.27 毛毛要求：分享文本里推广自己的网站 + 感谢游玩。
       这段文案就是分享出去的那段中文，改这里即可。 */
    var txt = '🎮 我在玩《共鸣之塔》—— 我做的原创塔防小游戏（元素共鸣机制，15 关 + 无尽 + 每日挑战）\n'
      + '这是存档码，在游戏里「设置 → 存档分享 → 粘贴导入」就能直接用：\n'
      + code + '\n\n'
      + '🕹 更多自制小游戏 / 我的网站：https://maomao1ovo1.github.io/\n'
      + '感谢游玩！游戏完全开源（MIT），随便改、随便玩 😄';
    setMsg(saveShareText(txt) ? '已调起分享' : (saveToClipboard(txt) ? '已复制（可直接粘贴发送）' : '请长按输入框手动复制'), '#7cf5c0');
  });
  /* 导入存档：把输入框整段文本交给 saveImport 解析、合并、保存并刷新首页；依据返回文案
   * 是否以「成功」开头选择颜色，之后固定播放升级音效（失败时也会响，现有行为保留）。 */
  on('setImpBtn', function(){
    var el = document.getElementById('saveCode');
    var msg = saveImport(el ? el.value : '');
    setMsg(msg, msg.indexOf('成功') === 0 ? '#7cf5c0' : '#ff9a9a');
    SFX.upgrade();
  });
  /* 画质切换与清档：toggleFx 应用/存档；clearProgress 两次点击才删除，详见 15-settings.js。 */
  on('setFxBtn', toggleFx);
  on('setClearBtn', clearProgress);
  /* 设置返回：hideSet 按来源回首页或暂停面板并播点击音。 */
  on('setBackBtn', hideSet);
  /* ==== TUTORIAL_PATCH_V1：新手教学入口与结算按钮（全部为新增 id，不覆盖任何既有监听器）==== */
  /* 首页/教学完成页的新手教学入口：startTutorial 重置为独立教学配置（不计入正式关卡进度）。 */
  on('tutBtn', function(){ startTutorial(); });                     /* 首页「🎓 新手教学」*/
  on('tutAgainBtn', function(){ startTutorial(); });                /* 教学完成页：再练一次 */
  /* 教学完成页「去第 1 关」：startLevel(0)，若有待发放教学金币会在这里一次性结算。 */
  on('tutGoBtn', function(){ startLevel(0); });                     /* 教学完成页：直接进第 1 关（在此结算 +50 奖励）*/
  /* 教学完成页回首页：hideAll 收起完成层，再显示 #startOv 并同步教学按钮文案清理。 */
  on('tutHomeBtn', function(){ hideAll(); document.getElementById('startOv').classList.remove('hidden'); syncTutLabel(); });
  /* 初始化首页教学文案/任务条（任务条已退役），随后立刻读设置并应用画质/同步按钮。 */
  syncTutLabel(); tutBarSync();                                     /* 启动即同步首页文案与任务条状态 */
  /* —— 启动时读取 td_settings 并应用（音效静音 / 画质）—— */
  loadSettings();
  applyLowFX(LOW_FX);
  syncSetBtns();
  /* v8.22 修 bug（毛毛报「直接进入游戏和选一关再进入游戏的主页面 UI 不一样」）：
     renderHome() 原来只在 hideAll() 里被调用 —— 也就是说**冷启动那一次首页从来没渲染过**，
     战绩胶囊（最高波次/无尽/已解锁/星数）和「继续 N 波」提示行都是空的；
     而只要进过一关再返回首页（走 hideAll）就会补上 → 两个场景看起来不一样。
     启动这里补一次即可。 */
  renderHome();
})();
/* 启动主循环：预约下一帧调用 frame(now)，frame 开头会继续预约自身；无需先设 running，
 * 首页期间主循环照常调度画面/特效但由 running=false 挡住战场推进。 */
requestAnimationFrame(frame);
