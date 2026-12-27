# 仓库瘦身记录

> **2026-12-28 补充**：《共鸣之塔》已迁到独立仓库 [`maomao-td`](https://github.com/maomao1OvO1/maomao-td)，主站工作树删除 `games/td/**` 正文（161 文件、约 4.1MB；原样备份在仓库外 `td-migration-backup-20261228/games-td-copy`），只保留 4 个跳转页 + `version.json` 兼容清单；历史提交与旧对象仍在 `.git` 中，公开历史未重写。下文体积数字（含 2026-12-27 二轮收尾）为迁移前记录。（2026-12-27）

> 本次只做“仓库瘦身”：本地安全清理 + 经站长同意删除不再需要的旧 tag/Release；**没有重写 main 历史、没有 force push**。

## 1. 清理前（2026-12-27 16:23 实测）

| 指标 | 数值 |
|---|---:|
| 仓库总大小 `du -sh .` | 1.2G |
| `.git` | 约 1.1G |
| 工作树（不含 `.git`） | 74M |
| `git count-objects -vH` | 3 个 pack 共 **728.38 MiB**；松散对象 1576 个 / 18.23 MiB；**garbage 1 个 pack 306.24 MiB**（`.git/objects/pack/tmp_pack_dq9u9N`，12-24 遗留的临时 pack） |
| `git fsck --full --no-reflogs --unreachable` | 4372 行（不可达对象） |
| reflog | 154 条 |
| 本地/远端 tag | 10 个（`tts-models-v1`、`racer-v1.2` … `racer-v2.0`），均不在 `origin/main` 历史里；每个 tag 都挂着 GitHub Release（10 个 Release，资产 208.0 MiB） |
| 可达 blob（`--all`） | 3521 个 / 327.6 MiB |
| main 可达 blob | 2941 个 / 150.8 MiB |
| 只被旧 tag 引用的 blob | 580 个 / 176.8 MiB（含 TTS 模型 part1 90.0M、part2 72.5M、lexicon 6.5M 等） |
| 当前 HEAD 树 blob | 601 个 / 71.8 MiB |
| main 历史里不在 HEAD 树的旧 blob | 2340 个 / 79.0 MiB（旧 `music/*.mp3` 18.5M、旧 hardware/camera 17.5M、旧塔防 `game.html`/APK 17.4M 等） |

结论：问题几乎都在 `.git` 历史/脏对象，不在页面文件（工作树 74M）。

## 2. 本次做了什么

### 2.1 备份（仓库外，未提交）

目录：`/storage/emulated/0/dsh/_backup/repo-size-20261227-1623/`（39G 可用空间下创建）：

- `git-dir-full.tar`（1.1G，清理前完整 `.git`）
- `repo-all.bundle`（219M，`git bundle create --all`，含全部 10 个 tag 与分支）
- `reflog.txt`（154 行）
- `before.txt` / `after.txt` / `after-tags.txt`（清理前/后数字）
- `tmp_pack_dq9u9N`（从 `.git/objects/pack/` 移出的 306.24MiB garbage 临时 pack）
- `release-assets/`（209M）：被删的 10 个 Release 的全部 18 个资产（9 个 TTS 模型文件 + 9 个 racer APK），`manifest.json` 记录名称/大小/sha256/下载数，**全部大小与 sha256 校验通过**

### 2.2 本地安全清理（不改历史、不改远端）

1. 把 `tmp_pack_dq9u9N` 移到备份目录（没有直接删）。
2. `git reflog expire --expire=now --all`。
3. `git gc --prune=now`（约 30 秒）。
4. 验证：`git fsck --full` 输出 0 行 / 退出码 0；`git status` 干净；`HEAD` 仍是 `18f2faa`。

结果：`.git` **1.1G → 219M**；1 个 pack 218.12 MiB；4220 个对象；松散对象 0；garbage 0；整仓 **1.2G → 292M**。

### 2.3 删除旧 tag 与旧 Release（已获站长明确同意）

- 站长 2026-12-27 16:3x 明确选择：“全删 tag + Release，先备份资产（推荐）”；并明确“不授权重写 main 历史”。
- 已下载备份 10 个 Release 的全部 18 个资产（共 208.0 MiB，校验通过）后：
  - 通过 GitHub API 删除 10 个 Release（均 204）；
  - 删除 10 个远端 tag（`git push origin --delete refs/tags/...`）并删除本地 tag；
  - `git gc --prune=now`。
- 验证：`git ls-remote --tags origin` 为空；GitHub API `releases` 为空；本地 tag 0 个；`git fsck --full` 0 行；`HEAD` 不变 `18f2faa`。
- 结果：`.git` **219M → 66M**（1 个 pack 64.80 MiB，3563 个对象）；整仓 **139M**（工作树 74M + `.git` 66M）；**从 GitHub 全新克隆实测**：`.git` 67M（`size-pack` 66.41 MiB）、0 个 tag、`HEAD=18f2faa`。
- 说明：删除后 GitHub API 的仓库 `size` 字段仍显示约 210.5 MiB（GitHub 服务端不会立刻 GC 不可达对象/缓存），但**新的克隆只有 67M**，以克隆实测为准。
- **影响（如实记录）**：
  - 10 个旧 tag 与 Release 及下载链接已不存在（`https://github.com/…/releases/download/tts-models-v1/...`、`.../racer-v*/racer-*.apk` 均失效）；全部资产已备份在本机 `release-assets/`，TTS 模型另在公开仓 `maomao-site-assets`（代码现用地址，未受影响）。
  - `app/version.json` 里的旧 `releases/download/racer-v2.0/racer-2.0.apk` 链接已在 2026-12-27 晚收尾轮按“停更”处理：删掉失效 url、加 `"deprecated": true` 与停更说明，不再恢复旧 Release（旧 APK 只在备份里）；全仓已 grep 确认没有其它 `racer-v*` / `tts-models-v1` / 旧 TTS 模型下载链接。
  - 线上站点、GitHub Pages 构建、`main` 历史与所有 commit SHA 均未变。

## 3. 现在的大小与剩余大头

| 项目 | 大小（2026-12-27 下午瘦身后） | 2026-12-27 晚收尾轮后 | 二轮收尾提交前实测 |
|---|---:|---:|---:|
| `.git`（本地，与全新克隆一致） | **66M**（克隆 67M） | **74M**（提交 `57e793d` 后实测：新增 WebP/分享卡/测试等对象约 +8M） | 约 75M（提交前；二轮新对象未计） |
| 工作树（不含 `.git`） | 74M | **65M**（提交前实测；贴图/分享卡压缩约 −8.8M） | **56M**（删除 APK/zip、speedtest 减 6M、CSS 裁剪） |
| 整仓 | **139M**（清理前 1.2G，约 −88%） | **139M**（74M `.git` + 65M 工作树，压缩素材省下的体积被新提交对象抵消） | 约 130M（提交前） |

- **main 历史旧对象（没有重写，约 79.0 MiB 原始未压缩）**：旧 `music/*.mp3` 18.5M、旧 hardware/camera 17.5M、旧塔防 `game.html`/APK 17.4M、其它旧资源 13.0M、旧游戏 10.2M、旧 solar-system 1.5M、旧 tts-web 1.0M。清理它们需要**重写公开历史 + force push**（所有 commit SHA 改变、其他克隆必须重新 clone、GitHub 可能暂时保留旧对象）；站长本次明确不授权，**未做**。若以后要做，需再次明确授权；预估 `.git` 可再降到约 30–40M。
- **晚收尾轮已做的安全压缩**（2026-12-27）：① `solar-system/textures/` 14 张 JPG → WebP q86（2048×1024 不变，9.67MiB→4.74MiB，逐张 PSNR 36–48dB，原始 JPG 备份在 `_backup/solar-textures-20261227/`，NOTICE 与页面署名注明格式转换）；② 20 张分享卡重新生成并用 128 色 PNG + 抖动压缩（4.9MB→1.4MB，旧图备份 `_backup/share-cards-20261227/`，meta 与 SW 引用升 `?v=2`）。两者都在本地浏览器完成亮暗/320–1440 回归。
- **二轮收尾已做的两项（2026-12-27 晚，站长授权）**：① `assets/speedtest.bin` 10 MiB → **4 MiB**（`/dev/urandom` 真随机、不可压缩；测速改为 3 轮独立 GET 累计 ≥10 MiB，每次实际流量 12 MiB；旧文件备份在 `_backup/speedtest-20261227/speedtest.bin.orig-10MiB`）；本地限速对比：50 Mbps/50 ms 旧 46.8–47.2 vs 新 43.9–45.0 Mbps（约 −5%），50 Mbps/200 ms 约 −16%（多 2 次 RTT 的代价）；测速请求在 `sw.js` 中加了旁路，不进 Cache Storage。② `games/td/maomao-td-latest.apk`（4,627,936 B, sha256 `afcca4cb…`）与 `maomao-td-source.zip`（353,754 B, sha256 `b64bcda3…`）迁到 GitHub Releases **`td-v9.19`**（固定下载 URL、大小/哈希已核对，旧文件备份在 `_backup/round2-20261227/td-assets/`），仓库不再保存两个二进制；`index.html` / `games.html` / `404.html` / `version.json` / 更新按钮回退 / 文档均已指向 Release；游戏内 `UPDATE_JSON_URL` 与支持页地址迁到 `https://maomaowang.top/...`、离线游戏页（`game.html` 单文件）本身不受影响。
- **工作树剩余大项（二轮后）**：`tts-web/sherpa-onnx-wasm-main-tts.wasm` 12M、`games/go/` 13M（KataGo/Web KaTrain + 补齐的 tfjs wasm）、`games/stockfish/stockfish.wasm` 7M（第三方运行时，按约定不改）、`solar-system/textures/` 4.8M、`assets/speedtest.bin` 4M、`assets/share/` 1.4M、`games/td/` 约 3.9M（不再含 APK/zip）、`photoz/` 2M、`assets/icons/` 1.1M 等；`tts-web`/`stockfish` 第三方 wasm 按约定不改，`speedtest` 前端生成会改变测速语义所以仍保留 4 MiB 真随机文件。

## 3.1 2026-12-27 晚收尾轮清理（按站长当轮明确授权）

- **保留（绝未动）**：`_backup/repo-size-20261227-1623/`（1.8G：git-dir-full.tar 1.1G、repo-all.bundle 219M、release-assets 209M 含 19 个文件与 manifest、tmp_pack 321M 等）；`handoff-20261227/`（8.2M）；本轮新建的 `_backup/share-cards-20261227/`（5M 旧卡）与 `_backup/solar-textures-20261227/`（9.8M 旧 JPG）；仓库外 `tmp/redo-20261227/` 的 scripts/logs/shots/VERIFY-SUMMARY（清理后 34M，用作测试证据与复跑脚本）。
- **已删旧备份**：`/storage/emulated/0/dsh/repo-backup-20261223.bundle`（661M）、`/storage/emulated/0/dsh/repo-pre-launch-20261224.bundle`（55M）——新完整备份核对存在后按授权删除。
- **已删测试临时**：`tmp/swtest-site`（131M，SW 发版测试副本）、`tmp/blogtest-site`（131M，静态文章测试副本）、`tmp/solar-conv-eval`（15M）、`tmp/td-fix-20261227`（2M）；`tmp/redo-20261227/` 下 `browsers`（595M Playwright 压缩包与浏览器）、`base-site`（68M）、`pre-perf-site`（69M）、`node_modules`（14M）。合计释放约 1.4G；清理后可用空间约 45G（91% 已用）。
- **未动**：`maomao1OvO1-profile-backup-20261224-1554.bundle`（DSH profile 备份，不在授权清单）、`tmp/` 下其它小文件与旧截图、仓库历史、`git gc` 结果。
- 这些删除只影响本机旧备份/测试副本，不影响线上、远端与当前仓库；需要旧 bundle 的完整内容仍可从新备份的 `git-dir-full.tar` / `repo-all.bundle` 恢复。
- 推送后 GitHub API 的仓库 `size` 字段已更新为约 **57.2 MiB（58620 KB）**（此前显示约 210.5MiB，服务端 GC 已跟上）；Pages 构建 `57e793d` 成功，线上与本地关键文件 sha256 核对 32/33 一致（唯一差异是 Cloudflare 在 `robots.txt` 开头注入的 Managed 内容，站点自身内容一致）。

## 3.2 二轮收尾其他体积相关

- 共享 CSS 死规则清理（`style.css` 65 条整规则 + 3 处选择器部分元、`site-pages.css` 25 条 + 4 部分、`site-system.css` 3 条 + 3 部分、`responsive.css` 1 条；按“类/ID 在全部 HTML/JS/MJS/CJS/PY 文本中找不到且动态前缀不存在”判定，逐条记录在仓库外 `tmp/check-comments/css-removed.txt`，运行时在 26 个页面 DOM 中复核 0 命中、320/390/1440 亮暗无溢出）：`style.css` 约 97KB→85KB、`site-pages.css` 约 67.6KB→64.4KB、`site-system.css` 约 84.2KB→83.8KB（均为含注释的字节数，收益不大但风险已回归）。
- 塔防旧测试/死代码清理（`TUT_STEPS` 等删除、`slowR` 修复、测试 59/59 通过）不影响工作树体积。
- **二轮提交 `af59d6f` 推送后实测**：`.git` **82M**、工作树 **56M**、整仓 **137M**（新增 wasm/HTML 变更与文档归档对象约 +7M `.git`）；GitHub API `size` 字段约 **63.7 MiB（65224 KB）**；Pages 对 `af59d6f` 构建成功；线上关键文件 26/26 与本地 sha256 一致；GitHub Release `td-v9.19` 两个资产下载 URL 实测 200（4,627,936 B / 353,754 B）。
- 测试/备份位置：本轮所有临时脚本、日志、截图都在仓库外 `tmp/redo-20261227/`、`tmp/td-debts-20261227/`、`tmp/hw-fix-20261227/`、`tmp/speedtest-20261227/`、`tmp/katago-sw-20261227/`、`tmp/check-comments/`；原始 10MiB 测速文件备份在 `_backup/speedtest-20261227/`，塔防 APK/zip 备份在 `_backup/round2-20261227/td-assets/`，二轮前整仓 bundle 备份在 `_backup/round2-20261227/pre-round2.bundle`（71M）。新备份 `_backup/repo-size-20261227-1623` 未动。

## 4. 以后怎么再安全瘦身 / 防复发

- 再遇到 `.git` 变大：
  1. 先 `git fetch origin`、`git status`、`git count-objects -vH`、`git fsck --full --no-reflogs --unreachable | wc -l` 看是垃圾包/悬空对象/旧 tag/还是提交历史里的新大文件；
  2. 先备份 `.git`（`tar -cf`）和 `git bundle create --all` 到仓库外 `_backup/`；
  3. 先做 `git reflog expire --expire=now --all && git gc --prune=now`（不改历史、不改远端）；
  4. 若是旧 tag 带到历史里的大文件，**先查它有没有 Release/下载/代码引用**，取得站长明确同意后再删 tag/Release（删前把 Release 资产下载备份并校验 sha256）；
  5. 只有站长明确授权才重写历史/force push；用 `--force-with-lease`、先在临时克隆上试、验证新 HEAD 树与旧 HEAD 一致。
- **不要再往 main 提交**：模型（`.onnx`/`.part*`/大 `lexicon.txt`）、音频（mp3/m4a/wav）、APK/压缩包、大 wasm、备份 bundle/tar、临时 pack/截图。模型放公开资源仓 `maomao-site-assets`；APK/大下载放 GitHub Releases；测试资产放仓库外 `/storage/emulated/0/dsh/tmp/`。
- **不要用 Git LFS**（Pages/额度/兼容性不划算）。
- `.gitignore` 已补 `_backup/`、`tmp_pack_*`（`*.bundle` 原本就有），仍不会忽略任何站点现有资产（`*.zip`、`*.wasm` 例外见 `.gitignore` 既有规则）。
- 历史里旧的 `music/*.mp3` 等未授权残留仍留在 main 历史对象中（不在 HEAD 工作树、不参与 Pages 输出）；只有重写历史才能从 Git 对象中彻底清除，GitHub 服务端缓存可能还需联系 GitHub Support。本次未授权重写，故未做。

## 5. 回滚方式

- **恢复 tag/Release**：备份目录里有 `repo-all.bundle`（含全部旧 tag 与对象）和 `release-assets/`（全部 18 个资产 + manifest）：
  - 在仓库里 `git fetch /storage/emulated/0/dsh/_backup/repo-size-20261227-1623/repo-all.bundle 'refs/tags/*:refs/tags/*'` 取回 tag，再 `git push origin refs/tags/*` 推回远端；
  - 用 GitHub API 按 manifest 的 tag/名称/资产重新创建 Release 并上传 `release-assets/<tag>/` 下的文件（Release 正文未备份，只有名称与资产）。
- **恢复整个旧 `.git`**：解包 `git-dir-full.tar` 到仓库（先停手、先备份当前 `.git`）即可回到清理前状态（含垃圾包）。
- 本次删 tag/Release 不影响 `main` 代码；若要撤销本轮文档/`.gitignore` 提交，`git revert <commit>`（见最终汇报的 SHA）。
