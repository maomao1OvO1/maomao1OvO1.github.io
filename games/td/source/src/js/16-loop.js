/* ══════════════════════════════════════════════════════════════════════════
 * 16-loop.js —— 主循环：frame() 每帧的推进与调度
 *
 * 来源：game.html 第 5792-5968 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 * ══════════════════════════════════════════════════════════════════════════ */

/* 【模块说明（补充）】
 * 用途：整个战场的时间引擎。frame(now) 由 requestAnimationFrame 每帧驱动：计算帧间隔，
 * 按倍速拆成若干子步推进战斗；同时推进独立于战场的特效、倒计时、技能、BGM、成就与 FPS。
 * 加载顺序：第 16 个；只定义状态变量、speedSteps、updateSpeedBtn、stepSim、syncRefundBtn、
 * frame，不立即启动。真正的启动/绑定在末尾 22-boot.js（先 requestAnimationFrame(frame)）；
 * 倍速按钮点击在 22-boot.js，选关/开局等修改 speedMul 后调用 updateSpeedBtn。
 * 依赖全局量/函数：running、paused、menuPause 是三个开关；last/gameT/frameDt、waves 相关
 * （waveActive、waveBreak、wave、spawnQueue、curGroup、spawnTimer、WAVES_TOTAL）、基地 hp/
 * MAXHP、gold、BUFFS、技能状态、特效数组 beams/floats/parts/rings/coinFly、教学与无尽状态、
 * tutorial 相关函数、UI_BRIEF、HINT_ON 等；调用 spawnEnemy、flushPendingSpawn、goldAdd/
 * goldSub、addFloat、spawnRift、saveEndless、tutorialClear、levelClear、addDraftTools、
 * showPactChoices、showBuffChoices、startWave、updateMobSkills、updateEnemies、
 * updateBossSkills、updateTowers、updateHud、draw、tutTick、skillTick、musicTick、checkAch。
 * 依赖 DOM id：speedBtn（倍速文案）、refundBtn（退款倒计时）、tip（操作提示）；画布本身由
 * draw() 统一绘制，本文件不直接取 context。存储：本文件不直接调用 localStorage；
 * 无尽每波结束经 saveEndless(true) 间接写 `td_endless_save`，由 20-book.js 负责该格式。
 * 主要流程：frame 算 raw/dt → 倍速拆子步跑 stepSim（出怪/塔/BOSS 更新、波次结算与选卡）→
 * 更新 HUD 与各种计时/特效 → draw；暂停或菜单冻结时只保留非战场计时与画面。
 * 修改注意点：改收益、波次奖励、维护费、回血或速度档位会改平衡，务必同步
 * games/td/docs/manual.md 并核查存档中的波次/金币是否能续接；在 games/td/source 下重跑
 * `node src/build.js`，测试读 game.html，不直接改生成物。stepSim 的「安全点」调用顺序、
 * 倍速子步与暂停条件是防漏怪/防瞬移的既有机制，不要随手挪动；本地存档兼容不能破坏。
 * 音效上限由 sfxBudget 控制，音频全部走内置 Web Audio，不要加入外部音频。
 */
/* ================= 主循环 ================= */
var last = 0, running = false, paused = false, gameT = 0;
var fpsTxt = '', fpsAcc = 0, fpsN = 0;   // FPS 自检（右下角小字）
var speedMul = 1;             // 倍速档位：#speedBtn 切换（普通关卡 1/2，无尽模式 1/2/5/10/100）
/* 倍速档位表：无尽模式后期怪海太磨人，给到 5/10/100 倍快进 */
var SPEED_LIST_NORMAL = [1, 2];
/* 无尽模式的倍速档位：1/2/5/10/100（普通关卡见 SPEED_LIST_NORMAL，只有 1/2）*/
var SPEED_LIST_ENDLESS = [1, 2, 5, 10, 100];
/* 倍速换算成每帧子步数：倍速越高拆得越细，保证炮塔照常开火、敌人不会瞬移穿过射程 */
/* 把当前 speedMul 映射成每帧要执行的 stepSim 次数。
 * @returns {number} 子步数：1/2 倍分别 1/2 步；5 倍 5 步；10 倍 10 步；更高（100 倍）20 步
 * @description 每步时长是 dt/子步数，总时间不变。100 倍时 20 个子步每个仍推进 5 倍真实时间，
 *   既减少单步位移（避免一帧从射程外走进基地），又把一帧内密集的碰撞/开火算力封在上限。
 *   无副作用；这里按「档位」而非通用公式是为了不把低倍速拆碎、也不让高倍速无限拆分。 */
function speedSteps(){
  if (speedMul <= 2) return Math.max(1, Math.round(speedMul));
  if (speedMul <= 5) return 5;
  if (speedMul <= 10) return 10;
  return 20;                    // 100x：20 个子步 × 5 倍，保证塔照常开火、怪不会瞬移穿过射程
}
/* 同步倍速按钮上的文案（如 ⏩ 5x）*/
/* 把当前 speedMul 写进 #speedBtn 文本；返回 void，按钮缺失则什么都不做。
 * 仅展示，不改档位、不重设计时器或存储；切换档位后的其它反馈由 22-boot.js 处理。 */
function updateSpeedBtn(){
  var sb = document.getElementById('speedBtn');
  if (sb) sb.textContent = '⏩ ' + speedMul + 'x';
}
/* 一「子步」的世界更新：波次生成 + 敌人 + BOSS 技能 + 塔开火 */
/* 推进一个模拟子步 d 秒。由 frame 按倍速循环调用，不直接调度渲染。
 * @param {number} d 本子步的模拟时长（秒）；高倍速下不等于真实帧间隔
 * @returns {void} 无返回值；会直接改战场全局（敌人、波次游标、金币、血量、技能等），可能
 *   调用结算/选卡函数并提前 return（此时本子步不再更新敌人/塔）。副作用含写 DOM/存储是
 *   通过 goldAdd/addFloat/saveEndless 等被调函数间接发生的；本函数自身不碰 DOM。
 * @description 顺序有讲究：先补放上一子步击杀分裂虫产生的幼体；出怪与波次结算优先；
 *   最后更新怪技能、移动、BOSS、待生成队列和塔开火。 */
function stepSim(d){
  /* v5.5 安全点前置：上一子步 updateTowers（塔击杀分裂虫）入队的怪在这里补进战场。
     必须放在波次判定之前，否则「最后一只怪是分裂虫」时波次会提前结束、幼体被吞掉 */
  flushPendingSpawn();
  if (waveActive){
    if (curGroup){
      /* 当前正在出一组怪：spawnTimer 倒数到 0 才出生一只，使同一组怪有节奏地入场，而不是
       * 一次全挤在入口。gap 是基准间隔；乘 0.88～1.16 的随机抖动，避免机械感（Math.random
       * 区间 [0,1)）。n 是这组剩余数量，出完清空 curGroup：还有后续组就隔 1.8 秒再开始，
       * 没有就等当前场上敌人清空，下一子步走结算。 */
      spawnTimer -= d;
      if (spawnTimer <= 0){
        spawnEnemy(curGroup.type);
        curGroup.n--;
        spawnTimer = curGroup.gap * (0.88 + Math.random() * 0.28);
        if (curGroup.n <= 0){ curGroup = null; spawnTimer = spawnQueue.length ? 1.8 : 0; }
      }
    } else if (spawnQueue.length){
      /* 队列按顺序 shift 取下一组（先进先出）；给 0.5 秒缓冲，让新一组的第一只怪不会无缝贴脸。 */
      curGroup = spawnQueue.shift();
      spawnTimer = 0.5;
    } else if (enemies.length === 0){
      /* 所有队列和场上敌人都空了 → 本波结束。先关 waveActive，再设 2.2 秒休整，然后发奖励。
       * 普通通关判定在下方继续走；无尽模式不会在此结算，而是自动存档、成长并进入选卡。 */
      waveActive = false; waveBreak = 2.2;
      var bonus = 22 + Math.min(70, wave * 5); goldAdd(bonus);
      /* 区间：基础 22，加随波次增长的奖励但封顶 70，即单次最多 92 金币。
       * 封顶是为后期经济设上限，避免塔海叠加利息后金币无限膨胀。 */
      if (BUFFS.interest > 0){                                   // v7.4 金库利息
        var it = Math.round(gold * BUFFS.interest);
        if (it > 0){ goldAdd(it); addFloat(W / 2, H * 0.55, '利息 +' + it, '#ffd76a'); }
      }   // 后期收入封顶，避免钱多到无脑堆塔
      addFloat(W / 2, H * 0.45, '+' + bonus + ' 波次奖励', '#ffd76a');
      /* ==== TUTORIAL_PATCH_V1：教学关容错 —— 每波结束基地修复 +5（仅教学关；正式关卡 / 无尽模式不走这里）==== */
      if (tutorial && hp > 0 && hp < MAXHP){
        hp = Math.min(MAXHP, hp + 5);
        addFloat(W / 2, H * 0.60, '教学补给：基地修复 +5', '#7cf5c0');
      }
      /* ===== v8.1 维护费（无尽专属，温和版）=====
         塔数 × 等级总和 × 3：逼玩家在「铺塔海」与「升级精品」之间取舍。
         正式关卡不启用（避免影响已校准的 5 关平衡）。 */
      /* 【2026-12-27 注】「5 关」是旧口径：现行 LEVELS 为 15 关。维护费仍只在 endless 为真时按 lvSum×3 扣，
         正式关卡与教学关都不扣：普通关卡平衡结论不变。 */
      if (endless && towers.length){
        /* 这里只累计「每座塔当前等级之和」，不含初始造价；减费前先确保有塔。3 是每级维护费，
         * 与塔的等级/数量线性相关，是「铺大量低级塔」和「升级少数高级塔」之间的取舍。
         * goldSub 负责金币下限；不扣除血或塔。改变费用斜率须同步游戏设计文档。 */
        var lvSum = 0;
        for (var ti3 = 0; ti3 < towers.length; ti3++) lvSum += towers[ti3].lv;
        var upkeep = lvSum * 3;
        if (upkeep > 0){
          goldSub(upkeep);
          addFloat(W / 2, H * 0.58, '维护费 -' + upkeep + '（' + towers.length + ' 塔 · 共 ' + lvSum + ' 级）', '#ff9a6a');
        }
      }
      /* v8.21 共鸣裂隙：无尽模式每 15 波长出一个（最多 3 个） */
      if (endless && wave > 0 && wave % 15 === 0) spawnRift();
      if (endless) saveEndless(true);   // 无尽模式：每波结束自动存档（静默）
      /* 无尽模式：血上限每 10 波 +5（上限 50），且**每 5 波才回 2 血**
         —— 原来是每波回 2 血，导致后期血量长期满格、完全没有压力 */
      if (endless){
        /* 血量上限成长：每满 10 波上限 +5，封顶 50（20→25→…→50）；MAXHP 只增不减。
         * 每 5 波才回 2 血（不高于上限），避免旧版每波回血导致后期常年满血。这里只调基地
         * 血量，不直接给金币；满血时无回复提示。 */
        var capHP = 20 + Math.floor(wave / 10) * 5;
        if (capHP > 50) capHP = 50;
        if (capHP > MAXHP) MAXHP = capHP;
        if (wave % 5 === 0 && hp < MAXHP){
          hp = Math.min(MAXHP, hp + 2);
          addFloat(W / 2, H * 0.52, '基地修复 +2（上限 ' + MAXHP + '）', '#7cf5c0');
        }
      }
      if (!endless && wave >= WAVES_TOTAL){
        /* 到达普通关卡的末尾波数：先判教学（教学有专属完成面板，不写正式关卡进度），
         * 否则走正式 levelClear 记录星数/解锁。两者都会停 running，所以必须立刻 return，
         * 不能让本子步继续更新或弹强化卡。无尽不进入此分支。 */
        /* TUTORIAL_PATCH_V1：教学关走专属结算（不写 prog.unlocked / best / stars、不弹选关流程）*/
        if (tutorial){ tutorialClear(); return; }
        levelClear(); return;
      }   // 无尽模式永不结算
      addDraftTools();          /* v8.7：每过 5 波补 1 次「换一批」 */
      /* v8.0 无尽：每 5 波先弹「无尽契约」（三选一，代价与收益并存），选完接着选强化卡 */
      /* 选卡/契约会打开覆盖层并阻断继续模拟；在 stepSim 内立刻 return 防止一次推进两件
       * 事，frame 的循环每步后还会检查 running/paused/menuPause，发现状态变了就 break。 */
      if (endless && wave % 5 === 0){ showPactChoices(); return; }
      showBuffChoices(); return;
    }
  } else {
    /* 非出兵阶段：waveBreak 从 2.2 秒（开局是 1.0/1.2）倒数，到点才把波数 +1 并开始下一波。
     * 这个倒计时在暂停/菜单冻结时会走非倍速 dt，所以打开建塔面板并不会消耗休整时间。 */
    waveBreak -= d;
    if (waveBreak <= 0){ wave++; startWave(); }
  }
  updateMobSkills(d);             // v5.5 新怪：医疗兵治疗 / 精英光环 / 重装冲锋（按 dt 增量，倍速子步安全）
  updateEnemies(d);
  updateBossSkills(d);            // BOSS 三技能（普通波自动空转）
  /* 第二次补放：医疗兵等技能/其它路径可能在本次更新期间新入队敌人（例如分裂幼体），
   * 在下一次塔开火/下一子步前让其真正进入 enemies；不调整上面已决定的波次是否结束。 */
  flushPendingSpawn();            // 安全点：把召唤的步兵真正放进战场
  /* running 可能被 updateEnemies/updateBossSkills 内的失败结算改成 false；此时不再让塔
   * 开火，避免基地归零后还刷新击杀/音效。 */
  if (running) updateTowers(d);
}
var menuPause = false;        // 打开建塔/升级面板时冻结战场（怪不动）
/* 刷新塔面板上「全额退款」按钮的剩余秒数与金额（建塔 5 秒悔棋窗口内显示）*/
/* 刷新已选中新建塔的全额退款倒计时。
 * @returns {void} 只有 sel._tower 存在且当前确实显示退款按钮时才操作 #refundBtn；
 *   塔的 fresh<=0 时隐藏按钮并清掉 sel._refundShown 标记；否则写入向上取整的剩余秒数
 *   和 ELEMS[t.elem].cost（塔的基建造价）。不退款、不改计时本身（frame 扣 fresh）。
 * @description 金额不含升级投入，是对「新建塔全额悔棋」的提示，不是通用出售价格。
 *   Math.ceil 让最后不足 1 秒时仍显示 1 秒，不会提前出现 0 秒却还能点。 */
function syncRefundBtn(){
  // 悔棋按钮上的倒计时刷新（只在塔面板打开且按钮仍显示时执行）
  var t = sel._tower, b = (t && sel._refundShown) ? document.getElementById('refundBtn') : null;
  if (!b) return;
  if (!(t.fresh > 0)){ b.style.display = 'none'; sel._refundShown = false; return; }
  b.textContent = '↩ 全额退款（' + Math.ceil(t.fresh) + ' 秒） +' + ELEMS[t.elem].cost;
}
/* 主循环（每帧由 requestAnimationFrame 调用）：算帧间隔、按倍速跑若干子步的 stepSim，再绘制与刷新 HUD */
/* 浏览器每帧回调入口（末尾 22-boot.js 首帧调度，本函数开头立即预约下一帧）。
 * @param {number} now 浏览器给的单调时间戳（毫秒），与 requestAnimationFrame 规范一致
 * @returns {void} 不返回值、不抛业务异常；持续调度自身并直接修改全局模拟/特效状态，
 *   写 HUD、合成音频并调用 draw() 绘制画布。副作用极多，异常不应在此被静默吞掉。
 * @description 帧循环分四段：① 计算上限 50ms 的原始帧间隔，按倍速算 dt，暂停/冻结时不缩放；
 *   ② 可推进时拆子步模拟并更新 HUD；③ 推进悔棋窗口、特效、提示/技能/BGM/成就/FPS 等；
 *   ④ draw() 把最新状态画出来。 */
function frame(now){
  requestAnimationFrame(frame);
  if (!last) last = now;
  /* 后台标签页回来时时间差可能极大；封顶 50ms 防止「补帧」让怪瞬移、计时一次跳完。
   * raw 是真实秒数（已封顶），dt 才是乘以倍速后的模拟秒数，两者用途不同。 */
  var raw = Math.min((now - last) / 1000, 0.05);
  var dt = raw * speedMul;                        // 2 倍速：整体时间缩放
  /* 暂停、未开局或菜单冻结（建塔/升级时 menuPause）都不给战场加速；dt 退回 raw，让画面
   * 特效和面板倒计时保持真实节奏。注意 dt 的「冻结」只由下面是否执行模拟段决定。 */
  if (!running || paused || menuPause) dt = raw;  // 暂停/面板冻结：战场不推进，特效也不加速
  last = now;
  frameDt = dt;   // 真实帧间隔交给 draw()：120Hz 屏上建造弹出/开炮闪光/出生弹出不再快一倍
  /* 倍速越高，每帧允许的音效越少：100x 时一帧跑 20 子步，不限流会有几十个音效同时爆响 */
  sfxBudget = speedMul >= 20 ? 2 : (speedMul >= 5 ? 4 : 10);
  if (running && !paused && !menuPause){
    /* 倍速推进：总模拟时长 dt 均分成 simSteps 步，每步推进 gameT 后调用 stepSim。
     * 拆分的意义见 speedSteps；每步后检查中断条件，因为结算/选卡可能已把 running 等改掉。
     * HUD 一帧只刷新一次，避免子步中重复拼 DOM。 */
    var simSteps = speedSteps();          // 高倍速拆成多个子步，避免「一帧跨过塔的射程」
    var simSub = dt / simSteps;
    for (var si = 0; si < simSteps; si++){
      gameT += simSub;
      stepSim(simSub);
      if (!running || paused || menuPause) break;   // 波次结算 / 防线失守等中断
    }
    updateHud();
  }
  // 建塔悔棋窗口倒计时（面板打开时也照常走秒；暂停时才冻结，保证不会永远不减）
  /* 此处特意不检查 menuPause：打开建塔面板时 dt 已是 raw（见上），fresh 仍会按真实秒数
   * 走完；否则玩家一开面板看退款倒计时，时间就永远冻在 5 秒。暂停时整段不执行所以冻结。
   * fresh 到 0 夹紧；若有退款按钮则同步剩余秒数。 */
  if (running && !paused){
    for (var fq = 0; fq < towers.length; fq++){
      if (towers[fq].fresh > 0){
        towers[fq].fresh -= dt;
        if (towers[fq].fresh < 0) towers[fq].fresh = 0;
      }
    }
    if (sel._refundShown) syncRefundBtn();
  }
  // 特效
  /* 光束、飘字、粒子与命中圈都是「剩余寿命 life」倒计时；逆序遍历是为了 splice 删除当前
   * 元素后不会漏掉下一个。粒子还按速度移动，速度每帧乘 0.94 模拟阻力，让爆炸散开后逐渐
   * 停下。它们随倍速 dt 加速/随暂停冻结，与战斗时间一致。 */
  for (var i = beams.length - 1; i >= 0; i--){ beams[i].life -= dt; if (beams[i].life <= 0) beams.splice(i, 1); }
  for (var f = floats.length - 1; f >= 0; f--){ floats[f].life -= dt; if (floats[f].life <= 0) floats.splice(f, 1); }
  for (var p = parts.length - 1; p >= 0; p--){
    var pt = parts[p];
    pt.life -= dt;
    if (pt.life <= 0){ parts.splice(p, 1); continue; }
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vx *= 0.94; pt.vy *= 0.94;
  }
  /* TOWERS_V6_PATCH：命中圈按 dt 递减（与 beams/floats/parts 同一套）*/
  for (var rg = rings.length - 1; rg >= 0; rg--){
    rings[rg].life -= dt;
    if (rings[rg].life <= 0) rings.splice(rg, 1);
  }
  if (tutorial) tutTick();       /* TUTORIAL_PATCH_V1：教学分步引导判定（每帧一次；暂停 / 面板冻结时也照常判定）*/
  /* 战斗提示类计时：bannerT 顶部横幅、hurtT 受伤闪烁、comboT 连杀显示（归零清连杀数）、
   * shakeT 震屏剩余时间；都用 dt，因此暂停时也会消耗真实时间、倍速时衰减更快。 */
  if (bannerT > 0) bannerT -= dt;
  if (hurtT > 0) hurtT -= dt;
  if (comboT > 0){ comboT -= dt; if (comboT <= 0) comboCount = 0; }
  if (shakeT > 0) shakeT -= dt;
  pvT += dt;   // 射程圈预览计时：面板打开时 gameT 冻结，脉冲/虚线流动仍要继续
  skillTick(dt);          /* v8.5：技能冷却 / 过载 / 眩晕 / 标记计时 */
  musicTick(raw);   // v6.4 背景音乐（真实时间驱动，不随倍速加速）
  /* 成就检查用真实时间累计，每 2 秒一次而不是每帧扫描；100 倍速不会变成每帧查成就。
   * achTick 是距上次检查的累计真实秒数。 */
  achTick += raw; if (achTick >= 2){ achTick = 0; checkAch(); }   /* v8.21 成就判定（每 2 秒一次，成本可忽略） */
  /* 金币飞向计数器的小动画：t 是 0→1 的进度参数，每帧按 dt*2.6 推进；到 1 移除。
   * 只负责动画寿命，不增加金币（真正入账在 goldAdd 等函数里）。 */
  for (var cf = coinFly.length - 1; cf >= 0; cf--){
    var c = coinFly[cf];
    c.t += dt * 2.6;
    if (c.t >= 1){ coinFly.splice(cf, 1); continue; }
  }
  fpsAcc += raw; fpsN++;
  /* 用真实时间每 0.5 秒计算一次平均帧率，避免单帧抖动导致数字乱跳；倍速不影响显示。 */
  if (fpsAcc >= 0.5){ fpsTxt = Math.round(fpsN / fpsAcc) + ' FPS'; fpsAcc = 0; fpsN = 0; }
  if (tipT > 0){
    /* 底部操作提示停留时间耗尽后，只有在 HINT_ON（新手提示开关）下才恢复成常驻玩法提示；
     * 非新手界面保持当前文字/隐藏。tipT 用 dt，倍速时提示更快恢复。 */
    tipT -= dt;
    if (tipT <= 0 && HINT_ON){
      var te = document.getElementById('tip');
      te.style.color = '#a894d8';
      te.textContent = '点空地建塔 · 点塔升级/出售 · 相邻不同元素会共鸣';
    }
  }
  draw();
}

