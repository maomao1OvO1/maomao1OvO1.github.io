/*
 * proAI.js：五子棋「职业AI」第一版，games/gomoku.html 的职业 AI 单步评分逻辑：proAIMove() 入口 → proSearch() 逐格打分 → evaluatePoint() 评估某点价值；另有预留的 proMinimax()（主程序未调用）。
 * 谁加载/调用：gomoku.html 以 proAI.js?v=2 在页面主逻辑之前加载，提供全局 proAIMove()；主程序在轮到白方 AI 且模式为 pro 时经 scheduleAIMove(500) 调用它。本文件不查 DOM、不注册事件；
 *   主程序自己的 minimax()/searchBestMove() 也调用 evaluatePoint()/evaluateBoard()；proAIMove() 落子统一调 play(x,y,true)。
 * 依赖（均由五子棋主程序提供）：board 为 15×15 数组（0=空、1=玩家黑、2=AI 白）；play(x, y, byAI) 负责合法性检查、写棋盘、刷新画面和换手（职业 AI 显式传 byAI=true）；
 *   evaluatePoint(x, y, player) 给「在指定点放某方棋子」的局部棋形打分（内部临时改 board，返回前还原）；evaluateBoard() 是整个静止局面的净估值（每个白子加 evaluatePoint(i,j,2)，每个黑子减 evaluatePoint(i,j,1)），白方视角、正数利于 AI，供主程序搜索及本文件的 proMinimax() 使用。
 * 流程：主程序轮到职业 AI → 延时 500ms 调 proAIMove() → proSearch() 扫描 15×15 所有空位 → 对每点分别试放白子/黑子求 evaluatePoint，进攻分 + 防守分×1.2 → 取最高分并 play() 落子。
 * 评分口径：evaluatePoint 由主程序定义，按四个方向累计“连子数 + 两端空位”：成五及以上 1,000,000；活四 500,000；冲四 100,000；活三 10,000；眠三 1,000；活二 500；其它 0；
 *   这些是相对权重而非胜率，四个方向可叠加；防守分乘 1.2（>1）是有意偏防守，改权重等于改棋力风格，需要另行评估和测试。
 * 修改：proSearch 目前是单层静态评分（只看这一步威胁，不含对手回应或递归），无随机数、同分保留先扫描到的（行、列均从小到大）格子，同样局面结果可复现；proMinimax 未接入主程序，无去重/剪枝，提高 depth 前要评估耗时；
 *   不要改棋子代号、棋盘尺寸或 play() 的行列顺序，不要改评分常量或搜索深度；改完同步提升引用页 ?v= 与 sw.js 的 CACHE_NAME，并验证五子棋 AI 仍能落子；本文件无第三方版权头，是原生评分逻辑。
 */
// 职业AI入口：算一步棋并下
/**
 * 职业 AI 的落子入口：让当前这一手由单步评分选点并交给主程序执行。
 * @returns {undefined} 无返回值；找到最佳点时有副作用——调用全局 play(..., true) 声明 AI 身份，由 play() 核对当前确为 AI 的白方回合后写棋盘、刷新界面并切换执子方；无空位或回合不对时不落子。
 * 调用链：gomoku.html 的 play() 落子后轮到白方（turn===2）且模式为 pro 时，调用 scheduleAIMove(500)；
 *   500ms 后定时器回调先检查“游戏未结束、仍是同一模式、仍轮到白方”，通过后才调用 proAIMove()。重开或切换模式时
 *   cancelAITimer() 会取消旧定时器，旧回调即使晚到也会因上述检查而返回。正常对局里职业 AI 永远执白(2)：
 *   玩家执黑(1)落子 → AI 思考；界面上的“AI 先手”设置也是把回合先交给白方 AI，并不是让 AI 改执黑。
 *   本函数是同步计算（没有 await），算完立刻 play()，不会出现两次计算互相覆盖。
 */
function proAIMove(){

    let move = proSearch();      // 让 AI 搜索最佳落点

    if(move){

        play(move[0],move[1],true);   // 显式声明由白方 AI 落子；主程序会拒绝过期的/抢点的非 AI 调用

    }

}


// 搜索最佳位置：遍历 15x15 每个空位，打「进攻分+防守分」，取最高分那格
/**
 * 对当前 board 的每个空位做一次启发式扫描，选出对 AI 最有利的一步。
 * @returns {number[]|null} 最佳落点的 [行, 列]；棋盘无空位时返回 null。
 * 评分：先假设 AI(2) 下在此处，取 evaluatePoint(..., 2)；再假设玩家(1) 下在此处，取其潜力乘 1.2 作为防守分，两者相加。
 * 副作用：每次试放与移除都直接改共享的 board，但每个候选格测试结束都会还原为 0，因此返回时不会真的多出棋子。
 * 说明：这是只看当前一层的静态评分，不是完整博弈搜索；同分时保留先扫描到的格子（行、列均从小到大），没有随机性。
 * 扫描顺序与同分规则：外层 i 从 0 到 14（行）、内层 j 从 0 到 14（列），只有严格大于（score > bestScore）
 *   才刷新最高分，所以分数相同时保留最先扫到的格子（行号小者优先，同一行里列号小者优先，即屏幕上更靠上、更靠左）。
 *   这会让均势局面固定落在左上侧，不会随机换点，方便玩家预期与调试复现。
 * 边界：bestScore 初值 -999999 只是小于任何合法总分的哨兵值（evaluatePoint 只会返回非负数，两方相加必 ≥ 0），
 *   所以遇到第一个空位一定会刷新。若棋盘全空，每个候选的进攻分与防守分都是 0（没有相邻棋子可连），此时会选中
 *   第一个扫描到的空位 (0,0)；实际对局由玩家黑棋先手，不会出现空盘调用，但单独写测试调用时要清楚这个结果。
 * 系数 1.2 直接以浮点数乘在防守分上，不要再改成整数除法或取整，否则会改变棋力与同分顺序。
 */
function proSearch(){

    let bestMove=null;
    let bestScore=-999999;       // 最高分初始给个极小值（保证任何有效分数都能替换）


    for(let i=0;i<15;i++){       // 行遍历

        for(let j=0;j<15;j++){   // 列遍历

            if(board[i][j]==0){  // 只算空位


                let score=0;


                // 模拟AI落子（临时放上去，打分完再撤）
                board[i][j]=2;


                // 进攻评分：这个点对 AI 自己（白子=2）值多少
                score += evaluatePoint(i,j,2);


                // 恢复（还原成空位）
                board[i][j]=0;



                // 模拟玩家落子
                board[i][j]=1;


                // 防守评分：这个点对玩家（黑子=1）潜力多大 → 乘 1.2 让防守略优先
// 系数 1.2 故意大于 1：同等威胁下更倾向先堵住玩家，避免“只顾自己进攻却被对方先成五”。
                score += evaluatePoint(i,j,1)*1.2;


                board[i][j]=0;   // 还原



                if(score>bestScore){   // 刷新最高分

                    bestScore=score;

                    bestMove=[i,j];    // 记录最佳落点

                }

            }

        }

    }


    return bestMove;             // 返回 [行,列]，没空位时返回 null

}

// ===== 职业AI第二阶段：未来搜索（Minimax 雏形） =====
// 用途：递归模拟未来 depth 步棋；当前尚未被主程序接入使用（预留扩展）。

/**
 * 预留的递归 Minimax（极小化极大：AI 层取最大分、玩家层取最小分）静态搜索。
 * @param {number} depth 还要向下模拟的层数；为 0 时不再落子，直接返回 evaluateBoard() 的当前盘面净估值。
 * @param {boolean} ai 当前模拟层是否由 AI 执子：true 往 board 试放 2 并取最大分；false 试放 1 并取最小分。
 * @returns {number} 该层能保证的最优静态分值；若无空位可选，返回初始边界值（AI 层 -999999，玩家层 999999）。
 * 副作用：递归期间会临时试放棋子，每条分支返回后恢复为空；正常结束时不改变真实棋盘。
 * 注意：主程序没有调用本函数；它没有去重、剪枝或候选点收窄，会枚举大量分支，提高 depth 前必须先评估耗时。
 * 调用点复核：gomoku.html 里没有任何地方调用 proMinimax；主程序普通 AI 用的是同页自己的
 *   minimax()/searchBestMove()（另一套带超时与剪枝的实现），与本文件预留的函数无关，改它们不会影响这里。
 *   若将来真要接入：每层都会遍历所有空位，分支数约为 225×224×…，没有候选点收窄；depth=2 就会产生数万次整盘
 *   evaluateBoard() 调用（每次又遍历 225 格求 evaluatePoint），手机上很可能明显卡顿。先做候选点筛选与剪枝再谈更深搜索。
 */
function proMinimax(depth,ai){

    if(depth==0){                // 搜到底了：直接返回整个盘面的静态估值

        return evaluateBoard();

    }


// 这里是“极大/极小”的初始边界，不是实际估值；没有空位时循环不执行，函数会原样返回这个边界值。
    let best = ai ? -999999 : 999999;   // AI 想最大化、玩家想最小化


    for(let i=0;i<15;i++){

        for(let j=0;j<15;j++){


            if(board[i][j]==0){


                board[i][j]=ai?2:1;     // 当前轮到谁就放谁的子


                let score=proMinimax(depth-1,!ai);   // 递归下一层（换手）


                board[i][j]=0;          // 还原（回溯）



                if(ai){

                    if(score>best){     // AI 层取最大

                        best=score;

                    }

                }
                else{

                    if(score<best){     // 玩家层取最小（Minimax 的 Min 部分）

                        best=score;

                    }

                }

            }


        }

    }


    return best;

}
