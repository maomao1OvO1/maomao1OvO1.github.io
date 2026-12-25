// ===== proAI.js —— 五子棋「职业AI」第一版 =====
// 用途：给 games/gomoku.html 的电脑执子用——简单评分式 AI（先只做一步搜索）。
// 逻辑总览：proAIMove() 是入口 → proSearch() 逐格打分 → evaluatePoint() 评估某点价值。
// 当前板子 board[i][j]：0=空，1=玩家(黑)，2=AI(白)。15×15 棋盘；数字角色与 gomoku.html 一致。
//
// 【加载关系】本文件由 games/gomoku.html 在主逻辑之前用 script 标签加载（页面里的职业 AI 模式）。
//   直接使用的全局对象/函数均由五子棋主程序提供，本文件自己不查询 DOM、不注册事件：
//   · board：主程序的 15×15 棋盘数组，0 为空位，1 是玩家黑棋、2 是 AI 白棋；旧注释曾把颜色叫反，但评分代码一直按数字角色走，实测没有下错颜色，本次只校准说明。
//   · play(x, y, byAI)：主程序落子入口（x 为行、y 为列），负责合法性检查、写棋盘、刷新画面和换手。职业 AI 必须显式传 byAI=true，声明这是白方(2)的 AI 回合；真人点棋盘不传该标记。
//   · evaluatePoint(x, y, player)：给“在指定点放某方棋子”的局部棋形打分；它内部临时改 board，返回前会还原。
//   · evaluateBoard()：给整个静止局面的净估值（AI 为正、玩家为负，越高越利于 AI），仅被预留搜索使用。
// 【流程】主程序轮到职业 AI → 延时调用 proAIMove() → proSearch() 扫描空位 → 调用两方 evaluatePoint() 估分并选最高点 → play() 真正落子。
// 【修改注意点】proAI.js 目前没有自己的 ?v= 查询串；页面 gomoku.html 还依赖 report.js 等共享脚本。
//   改完本文件后要按任务规范同步提升引用页的版本查询串与 sw.js 的 CACHE_NAME，并验证五子棋 AI 仍能落子。
//   不要改棋子代号、棋盘尺寸或 play() 的坐标顺序（先传行、再传列）；本文件无第三方版权头，是站长的原生评分逻辑。
//   注意：本次只加注释，不修改评分常量、搜索深度或实际执子颜色。

// 职业AI入口：算一步棋并下
/**
 * 职业 AI 的落子入口：让当前这一手由单步评分选点并交给主程序执行。
 * @returns {undefined} 无返回值；找到最佳点时有副作用——调用全局 play(..., true) 声明 AI 身份，由 play() 核对当前确为 AI 的白方回合后写棋盘、刷新界面并切换执子方；无空位或回合不对时不落子。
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
