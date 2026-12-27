# music/ 目录说明

最后更新：2026-12-26（2026-12-27 文档瘦身轮仅压缩表述，事实未变）

2026-12-25 起，**本目录不托管任何音频文件**，只保留这份说明（历史细节见文末「历史」）。

## 音乐收藏在哪里？

音乐收藏已改为 **dizzylab 官方链接**：<https://www.dizzylab.net/u/120022/music/>

站点的 [music.html](../music.html) 只展示 5 张已购专辑的名称、作者、dizzylab 官方专辑链接与官方徽章；完整试听、购买和下载都在 dizzylab 官方页面完成。**本站不嵌入播放器、不托管音频、不绕过登录或版权保护。**

## 五张官方徽章（2026-12-26 核对）

五张卡片现在都使用 dizzylab 官方提供的 `embed.svg` 动态徽章，仅以 `<img>` 外链加载：没有把官方 SVG、专辑封面、音频或专辑数据复制进仓库，没有自造徽章，也没有使用 iframe、播放器、抓流或 Cookie。

2026-12-26 用真实 Chrome 逐张打开官方徽章地址核对，五张都返回各自的 `image/svg+xml`、渲染出正确标题：

| 专辑（徽章显示标题） | 页面作者（与官方页一致） | 官方专辑页 | 页面使用的官方徽章外链 |
|---|---|---|---|
| 漫漫长夜 | dizzylab | <https://www.dizzylab.net/d/manmanchangye/> | <https://www.dizzylab.net/embed.svg/?id=manmanchangye> |
| D.W.U | dizzylab | <https://www.dizzylab.net/d/dwu/> | <https://www.dizzylab.net/embed.svg/?id=dwu> |
| 无处安放 | dizzylab | <https://www.dizzylab.net/d/wuchuanfang/> | <https://www.dizzylab.net/embed.svg/?id=wuchuanfang> |
| Bon Bon Appétit!! | 砂糖协会 | <https://www.dizzylab.net/d/STXH1/> | <https://www.dizzylab.net/embed.svg/?id=STXH1> |
| Mutown Grooove | dizzylab | <https://www.dizzylab.net/d/DLCD06/> | <https://www.dizzylab.net/embed.svg/?id=DLCD06> |

- **尾斜杠不能省**：官方专辑页的嵌入代码写的是 `/embed.svg?id=…`，但该无斜杠地址对五个 ID（甚至不存在的 ID）都返回同一张《漫漫长夜》徽章；同一官方域名下带尾斜杠的 `/embed.svg/?id=…` 才会逐张返回各自正确的官方 SVG。这是官方资源地址的路径差异，不是自建或改写徽章。
- 徽章由 dizzylab 运行时提供，画面只显示「去dizzylab获取」、专辑标题与一个 dB 数值，**不显示作者名**；上表作者是页面卡片与官方专辑页标题/元数据交叉核对的结果（其余四张官方页均标注 dizzylab，Bon Bon Appétit!! 标注砂糖协会）。
- 每张徽章和按钮都指向对应官方专辑页，`target="_blank"` 且 `rel="noopener"`；加载失败保留 alt 兜底，不伪造本地徽章；没有复制任何封面进仓库；如需看封面请以 dizzylab 官方页面为准。
- 专辑、徽章、封面及音频版权归 dizzylab 及各专辑作者/权利人所有；**不适用本站 MIT 许可**，本站只做官方链接展示。

## 历史

- 2026-12-25 起本目录只保留这份说明：原《共鸣之塔》背景音乐文件已按站长要求移出公开仓库和站点（原件在私有备份中保留，已停止使用）；当前 `music/` 不含音频，公开历史提交里可能仍能查到旧文件版本，但当前树和线上已不再引用。《共鸣之塔》已于 2026-12-28 迁到独立仓库 `maomao-td`，同样不携带任何外部音频。
- 五张官方徽章 `embed.svg` 统一使用官方带尾斜杠地址（`/embed.svg/?id=…`）；无斜杠地址对五个 ID 返回同一张图，不要改回去。
