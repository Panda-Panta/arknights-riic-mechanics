# 发布与导入前检查来源

技能包是固定离线快照。发布或导入前执行联网检查，确认 GameData、明日方舟工具箱、相关 PRTS 页面及 Mower alpha 当前状态。日后仍可离线查询，但离线校验不会把快照标为最新。

## 2026-12-27 排班规则核对

[固定来源清单](mower-plan-source-manifest.json) 的 `scheduleReview20261227` 记录本次提交、各文件字节数、SHA-256 及 `sourceComparison`。Mower alpha `50e58583e6b5c23c02973de1f103d3747c330152` 对照实际读取的 `721c6c3`，列出的 36 份文件相同。回收站收取说明移至上游 archived 目录，旧来源清单保留历史位置。

- 公开 GameData `947d8064edd40d0b0174d6cb87525d5153944d84` 版本为 80.4.0。相对离线 80.0.0，干员表未变，基建表只增加 3 件家具和 1 条音乐记录，既有基建技能、配方和设施未变。常量表仅版本变化，物品表增加 9 项及 14 项掉落变化。
- 工具箱 2.5.0 的 map 更新至 `573c4c4c`，五份相关资源哈希相同。PRTS 15 页有 7 页修订号变化，六名干员的 15 个阶段复核通过，回收站新增满仓暂停说明。
- 本次只更新排班契约和查验路径，保留离线数据和历史版本。公开文件或页面已变时，整体报告仍应为 `stale`。没有重新读取本机客户端。

## 用同级 ArknightsUnpacker 查询最新干员

1. 从计算器所在的主工程目录向上一级，在同一个 `Arknights` 文件夹中找到 `ArknightsUnpacker`。如当前在临时检出或 worktree 中，从原始工程定位。使用该解包器的 `.venv/Scripts/python.exe` 和已安装的国服 PC 游戏。
2. 有 `arknights-riic-live-data` skill 时，使用其中的 `scripts/extract-unpacker-riic.py`，传入实际的 `--unpacker-root`、`--game-root` 和新的 `--output` 目录。检查 `extraction-receipt.json` 的成功状态、五表齐全、空诊断，以及 `normalization-receipt.json` 的空诊断和文件哈希。没有该辅助 skill 时，可在同级解包器重新解析当前游戏核心数据，通过干员资料的「后勤」章节查询各阶段。
3. 对已验证的新导出运行 `scripts/query-unpacker-riic.py <导出目录> <国服代号>`。按练度查询可追加 `--phase 2 --level 1 --room TRADING`。用稳定 ID 对照前一版完整目录，核查新增、移除、旧技能及递归术语的变化。
4. 记录 `data_version.txt` 的 `VersionControl`、本机资源版本和解包器版本。核对同版本固定公开镜像、工具箱和新增干员 PRTS 后勤资料。版本不同或缺表时分别说明本机和公开来源可证实的范围。本机 v080 的字段及 SHA-256 见[本机核对记录](unpacker-source-manifest.json)。

## 检查公开来源

从技能目录执行：

```text
node scripts/validate.mjs
node scripts/check-freshness.mjs --output freshness-check.json
```

两条命令均需要 Node.js 20 或更新版本；查询 `scripts/query.mjs` 只使用内置模块，无需安装依赖。系统使用企业证书且 Node 24.6+ 支持时，可使用 `node --use-system-ca scripts/check-freshness.mjs --output freshness-check.json`。保留 TLS 校验。

## 检查范围

|来源|当前检查|固定证据|
|---|---|---|
|GameData|查询 GitHub `master` 当前提交；提交变化时比较五份相关原文件哈希|`gamedata-source-manifest.json` 的 commit、sourceVersion 和 sources|
|工具箱|读取 `check.json` 和对应map；比较五份基建/干员/术语资源位置及SHA-256|`logistics-update-manifest.json.toolbox` 的版本、map和resources|
|PRTS|查询来源清单中干员与回收站的当前页面修订|`logistics-update-manifest.json.prts` 与 `prtsRecycle` 的固定修订及响应哈希|
|Mower回收/QR|查询 `alpha` 当前提交；提交变化时比较此次回收站/收取/QR相关文件SHA-256|`logistics-update-manifest.json.mowerRecycle` 的提交、范围与文件清单|
|Mower新版计划|独立核对组绑定与高级设置schema/执行片段，保留基础调度原有来源|`mower-plan-source-manifest.json` 的提交、范围与文件清单|
|PRTS联动边界|额外核对承曦格雷伊和歌蕾蒂娅页面revision|`mower-plan-source-manifest.json.prts` 的固定修订与响应哈希|

PRTS页面修订改变可能只涉及战斗资料，Mower新提交也可能不涉及回收站。脚本保留观察到的差异；相关文件未变可以报告这一范围仍一致，页面修订变化仍需人工复核。它不下载任意页面指令，不改资料，不更新技能或执行安装。

## 结果和完成标准

- `current`、退出码0：五组来源全部完成，相关内容或固定修订一致。报告带实际检查时间、观察到的版本/提交和当前包SHA-256。
- `stale`、退出码2：相关资料或页面修订已变。先审阅差异、重新同步数据和规则，再做阶段/联动回归及打包验证；完整验证前保留原快照和明确版本。
- `unknown`、退出码3：某来源无法连接、API限制或响应不可解释。保留失败来源及错误；可离线核对当前包，不宣称最新来源已经确认。
- 退出码1：本地包格式、引用或哈希损坏，先修复打包问题。

导入动作应在这次 `current` 检查后进行；不要长期复用旧检查作为未来导入的凭据。脚本输出会列明PRTS核对范围，仅覆盖来源清单列出的页面，不意味着全站全部后勤页面都重新校验。源数据收录、可执行算法和真实游戏/agent运行依然是三个独立证据层。

2026-10-14本轮固定规则更新保留了已有离线快照：工具箱map及character资源推进，其他四份列出资源哈希相同；原Mower回收固定来源的两个整体文件也已推进，故整体状态为stale。GameData、六个PRTS页面和新版计划固定来源仍匹配。保留这些差异，不以本次规则/PR核验宣称整个快照最新，也不自动替换未经机制审查的数据。

2026-12-06 的检查确认国服 PC 与公开 GameData 版本均为 80.0.0，工具箱五份资源及来源清单中的十二名干员页面匹配。旧的三个 PRTS 页面已更新。回收站修订 `448621` 的容量、耗时和提效数值一致，承曦格雷伊 `446420` 与歌蕾蒂娅 `446468` 的五条后勤阶段均与 v080 表一致。Mower alpha 已推进至 `8cc6270821a8709836bf06a45cd258ed53ce03da`。回收说明由 `implemented` 迁至 `archived` 且内容变化，旧 URL 返回 404，部分排班源码已变化。计算器继续标注各自验证过的 Mower 版本，三名新干员的技能按本机国服数据计算。

## 离线使用

2026-11-05 v079 录入时，脚本重新确认工具箱五份资源与九名干员页面均匹配；GameData 和 Mower 的 Node fetch 连接失败，整体报告保留 `unknown`。补充 HTTPS/远端 HEAD 核对确认 GameData master 仍为 `63c7cec73c3858d0ae913f85cc89af3cef4d744f`，Mower alpha 仍为 `a891b8110ec57d26b67287c492aad85ab7e964fc`。回收站、承曦格雷伊、歌蕾蒂娅页面修订已推进；后两人的五条后勤阶段与 v079 原始数据重新核对通过，回收页新增组成表仍给出基础 100%／三级 120%、每名进驻 1%、提效 50% 和容量 5／10／10。保留这次限定范围的固定快照，不据此声明所有历史 Mower 固定源码及全站页面均为最新。

`scripts/validate.mjs` 验证 frontmatter、相对引用、内部版本一致性、术语依赖及包文件哈希。`scripts/query.mjs`、两个catalog与HTML检索均可离线使用；HTML的数据、样式和逻辑全部内嵌，无外部脚本、图片或网络请求依赖。

本技能遵循 [Agent Skills 规范](https://agentskills.io/specification)，目录结构与UTF-8文档可移植。各agent是否发现技能、允许脚本、支持图片或刷新索引，按其产品版本与权限分别验收；格式检查不等于所有平台都已实际导入。

交付前再查：Mower alpha已推进至d52ab17c022b4fcc05fc613cd71bb4bdce9d0b7e，计划/配置/操作表/QR六项仍与固定哈希相同，base_schedule.py发生变化，故新版计划检查也为stale。完整观察见mower-plan-source-manifest.json的deliveryObservation；本轮保留验证过的PR/规则范围，不自动移植新源码。
