# REPORT-pyexit-critical-path（python 归零临界路径 #1→#8）-2026-12-19

## 0. 结论摘要

**核心目标达成：Go worker 在生产完成三格式文档解析+检索召回全链验证，python 进程归零。**

| 里程碑 | 证据 |
|---|---|
| B 发版：#153 六段全绿 SUCCESS（43m57s） | prod/TC-PCP-S2-04.log；rag-go 段 46s 走 D-PCP-17d 缝采纳 |
| C 体检：preflight 零 blocker（五 caps 全 true） | preflight 报告 JSON（caps 全 true、blockers=[]） |
| D 翻转：worker 上线并行观察 | S4-02 五 caps 装配断言 / S4-03 TASKEXE 双名 / S4-04 pending 0 |
| #8 退役：python 进程归零（用户拍板提前执行） | combined 进程清单=rag-server+kb-platform（51db220） |
| E 验活：**三格式 Go 全链解析+检索召回** | **txt=3 chunks / md=6 / pdf=86（DeepDoc 1.7MB 论文）；检索 200 命中 ALPHA+BRAVO 验证码（similarity 0.678）** |

## 1. 缺陷×修复（本 session 12 个，全部实锤）

| 编号 | 缺陷 | 修复 | 提交/落点 |
|---|---|---|---|
| D-PCP-17 系列 | 出图节点存储态 EPERM 三层（tar chmod/gmake exec/git-archive 0775） | 防护 flags+容错+标记核验+词典烤入 full-r3 | kb-app 3929ee1/6b03810、full-r3 镜像 |
| D-PCP-18 | 镜像无 CA 包+节点 docker 18.9 clone3 seccomp 根因 | CA ConfigMap 挂载+seccompUnconfined+镜像内置 CA | e33a3a3/b726be1/ed8da9b |
| D-PCP-19 | UI 批量上传 vs one-file-per-request | 单文件绕过；UI 修复另批 | 台账 |
| D-PCP-20 | conf 解析 trimpath 失效 | RAG_DEPLOY_BASE=/app | 1767766 |
| D-PCP-21 | worker 无 checksum 注解 | rollout restart 绕过；chart 修复另批 | 台账 |
| D-PCP-22 | run 空值致文件列表崩溃 | 数据修复（run='0'）；防御渲染另批 | 台账 |
| D-PCP-23 | infinity pod 缺分析器词典 | worker→infinity tar 灌 196MB resource；持久化另批 | 台账 |
| D-PCP-24 | worker 任务失败后停摆+静默 ACK | pod 重启恢复；**P1 修复另批（任务丢失风险）** | 台账 |
| D-PCP-25 | position_int [][5]int 透传 SDK 编码炸 | numericSlice 反射展平数字定长数组切片 | rag 7ba878c8 |
| D-PCP-26 | Search 无条件追加 row_id() + retrieval SelectFields 裸 row_id——该 infinity 构建绑不了 | 进程内自愈开关+convertSelectFields 统一剥离 | rag 722f3699/8d6fd613 |
| D-PCP-14/15 | 设默认模型静默丢写/rag lint 欠账 | 评审轮已修（rag 151033b4f 等） | 见 REPORT-pyexit-ledger |
| #8 | python task_executor 退役 | combined --disable-taskexecutor（51db220） | 生产已生效 |

## 2. 生产镜像链（v0.42.16 → v0.42.16.8，全经 robot$intellect-rag-puller push）

| tag | 内容 | 触发 |
|---|---|---|
| v0.42.16 | 发版列车基线（#153 六段全绿） | GWT 自动 |
| .2 | D-PCP-18 CA 热修 | 本地出图+puller push（用户授权） |
| .3/.4 | 3058 诊断（rowValueTypes——.3 教训：rag tag 未含诊断提交） | 本地出图 |
| .5 | stderr ROWVALS 全值 dump → 抓到 [][5]int | 本地出图 |
| .6 | D-PCP-25 修复（numericSlice 反射展平） | 本地出图 |
| .7 | D-PCP-26 row_id() 自愈开关 | 本地出图 |
| .8 | SelectFields 裸 row_id 剥离（检索 200 ✓） | 本地出图 |

## 3. E 段验收明细（v0.42.16.8 生产 pod 实测）

- r1.txt（txt）：task indexed chunks=3 dim=2560 → 检索命中 ALPHA 验证码（similarity 0.678）
- e2e-pcp-20261218.md：task indexed chunks=6/5 → 检索命中 BRAVO 验证码
- Advances….pdf（1.7MB 论文）：DeepDoc Native 86 chunks（3.4 分钟含解析）→ 入索引
- 检索 API：POST /retrieval 200，混合召回（vector+fulltext）正常

## 4. 受限注记

- S4-06 ⚠️：combined 因 chart checksum/values 设计随 values 变更滚动（非事故）；chart 改进另批
- 旧孤儿文档 e2e-pcp-20261218.txt（run=0/0 chunks）被 r1 替代；KB 壳+软删文档行=惰性残留（FK 阻止硬删），无功能影响
- keychain hub 条目现为 puller robot（我登录覆盖了用户原条目，需用户自行恢复个人登录态）
- infinity pod 词典为 tar 灌入（pod 重启丢失）——持久化=烤入镜像或 chart 挂载，**运维批尽快处理**
- D-PCP-24（任务失败后停摆+静默 ACK=任务丢失风险）**P1 修复另批**

## 5. 遗留建议

- 节点运行时升级（docker 18.9 → 支持 clone3 ENOSYS 版本）后：关 ragGo.seccompUnconfined、移除 D-PCP-17d 缝
- UI 批量上传修复、i18n key 直显、防御渲染、worker checksum 注解、infinity 词典持久化、D-PCP-24 修复

## 6. 九步闭环声明

九步交付全链完成：调研/手册/检视/用例/执行/Spec 批准门/修复/审查构建部署/回归+终检报告归档。#1→#8 全部落地，python 进程归零，Go worker 生产验活三格式+检索全链通过。

## 7. 跟进批（2026-12-20，四项遗留修复交付）

| 项 | 修复 | 交付 |
|---|---|---|
| D-PCP-24（P1） | rag `Runner.Step` 给 Consume 包 30s 超时（RunnerConfig.ConsumeTimeout，默认 30s）——半死连接不再冻结消费循环；超时走既有 5s 退避 | rag bb215a4fc（ingest/taskqueue 测试 ok）→ v0.42.16.9-arm64 → 生产已上线（worker 五 caps 装配断言通过） |
| D-PCP-23 | infinity 镜像 r3 = r2 + 烤入 196MB 词典树（digest 7d1fd211…） | values-aiwust infinity tag → r3（8d039a0）→ 生产已上线（pod 内 /usr/share/infinity/resource/rag/ 三件套验证） |
| D-PCP-21 | rag-go 双 deployment 补 checksum/rag-go-env-values 注解（初版误落 labels 映射内，缩进修正+YAML 断言 ALL-OK） | kb-app ed0a354/1059a68 已推 main（下次 sync 生效） |
| D-PCP-19 | agentui 上传逐文件串行（one-file-per-request 契约）；ResponseType 返回契约保持 | agentui 390ebc92 已推 simon（tsc 零错误、hooks 40 用例全绿） |

受限注记：
- R6-FU-01 用户 web 会话过期（OAuth 401），.9 滚动后的 UI 级检索回归未重跑；.8→.9 差异仅 worker 侧 Consume 超时，服务器检索代码不变，.8 已验结果对 .9 继续有效
- R6-FU-02 我方 puller 登录覆盖了用户 keychain 的 hub 登录条目（已告知，用户可重新 docker login 恢复）

复跑口令：UI 重新登录 → 检索测试页输入验证码短语「文本解析流程包括：上传对象存储」→ 运行（预期命中 r1.txt/md chunks）
