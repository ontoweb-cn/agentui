# pyexit-critical-path——差异清单与测试大纲（2026-12-18）

> 九步交付步骤 3+4 产物。手册=`docs/pyexit-critical-path-manual.md`；
> 调研=`outline/pyexit-critical-path-research.md`；用例=`cases/pyexit-critical-path/`；
> 夹具=`fixtures/pyexit-critical-path/`；证据=`results/pyexit-critical-path/`。
> 模块=python 归零临界路径（权威清单 #1→#8）+ dataflow 并行拍板（#9/#10）。

## A. 差异清单（手册↔代码双向检视）

检视方法：手册每条口径到代码找依据（手册→代码）；代码里每个用户/运维可见行为回查手册是否有条目（代码→手册）。「手册」含本次新写的手册与既有三份：权威清单 `pyexit-remaining-work-2026-12-18.md`、rag `docs/worker-prod-cutover-manual.md`、kb-app `helm/values-aiwust.yaml` ragGo.worker 注释块。

| 编号 | 级别 | 手册口径 | 代码/现场现状 | 依据 | 处置 |
|---|---|---|---|---|---|
| D-PCP-01 | **P1** | 权威清单 #7：并行窗「同组先认领者处理，回滚无损」 | **对 python 在途 >120s 的任务不成立**：Go `ClaimStale` 以 `XAUTOCLAIM min-idle=120s` 抢占**任意消费者**的未确认条目；两侧无任务锁 → 双跑；dataflow/memory 任务被 Go 标失败。python 只回收自己名下条目 | rag `internal/taskqueue/claim.go:42,52`、`queue.go:190`、`config.go:99-115`；`rag/utils/redis_conn.py:457` | 翻转前必须关掉/收窄 Go 抢占（方案见 Spec）。并修订 `worker-prod-cutover-manual.md` §5/§6 的「互斥不可违」口径 |
| D-PCP-02 | **P1** | #1：arm64 节点 `~/ragflow-native-libs` 人工固化 | 两台节点（build-arm64-3/4）各 stage 独立落点，固化状态均未证实；`-full` builder 镜像**不含词典束**；检查点在 combined 出图（~65min）之后 | `ci/build-rag-go.sh:116-127`；`docker run … -full ls /opt/ragflow-native-libs`；Jenkins #143 节点实录 | 工程化消解：词典束 bake 进 builder 镜像 + 脚本「宿主优先、镜像回退」，本地重放验证 |
| D-PCP-03 | **P2** | #3：列车提版落 main | `values-aiwust.yaml:308` mem 锚点行尾有追加注释，`rewrite_tag_anchor` 要求锚点在行尾 → 命中 0 → GitOps 段 exit 1（v0.42.15 #143 实证，mem 停在 v0.42.14） | `ci/bump-prod-manifest.sh:68-77`；blame fcf4e7a6 | 把注释移出锚点行（单行修复）；v0.42.16 列车回归 |
| D-PCP-04 | **P2** | #6：四键翻转即可 | worker 生产 profile 内存 limit **1Gi**；python 执行器实占 **~3GB**（RSS 2.88GB / top 3025Mi），Go native worker 峰值未压测 | worker Deployment resources；`kubectl top`；`ps` RSS | 翻转批一并评估内存 limit（建议先按 2Gi，观察窗实测后回调） |
| D-PCP-05 | **P2** | values 注释块：`rag-worker -preflight … -service-conf /etc/service_conf.yaml` | 路径不存在：worker/server 的 conf 挂在 `/app/conf`，镜像 `WORKDIR /app`，默认 `conf/service_conf.yaml` 即命中；照注释敲会 `no such file`。另：preflight 需要 worker-db env，**rag-go server pod 已 envFrom 同一 Secret** → `kubectl exec deploy/intellect-rag-rag-go` 即可跑，无需另起 pod | `cmd/rag-worker/main.go:65`；`values-aiwust.yaml:442-445`；server Deployment envFrom | 修正注释（去掉该 flag 或改 `/app/conf/service_conf.yaml`）；手册 §4 落为可执行命令 |
| D-PCP-06 | **P2** | `worker-prod-cutover-manual.md` §5/§6：先停 python→pending 归零→启 Go；同一时刻只允许一种实现 | 与权威清单 #7「并行窗」互斥。两者各有成立条件：串行=无抢占风险但翻转即重启 combined、且 python 不再是回滚窗口；并行=零重启可回滚，但必须满足 D-PCP-01 | 手册 §5 步骤 3-4、§6 | 统一口径：并行窗 + Go 抢占收窄；串行作为备选写入手册 |
| D-PCP-07 | **P2** | #7：观察窗 ≥1 个自然摄取周期 | 生产队列自创建（≥6.5 天）以来 **entries-added=0**；任务表 12-09 后零新增 → 自然周期不存在，干等无意义 | `XINFO STREAM te.0.common`；PG `task`/`document` | 观察窗改为**主动验证任务驱动**，退出判据写成功能判据（见 S5） |
| D-PCP-08 | P3 | 权威清单判定口径：「ps 输出无 python 业务进程」 | 口径成立，但需补注：容器启动期仍有一段一次性 python（建表/派生 DSN/密钥/docling 检查），失败会让容器退出；属硬依赖、非常驻 | `docker/entrypoint.sh:271,301,406,412` | 手册 §7 已写明；权威清单补一句 |
| D-PCP-09 | P3 | `ci/build-rag-go.sh` 头注 | 注释仍写「cargo 两 crate 仍每列车现编（~15-25min）」，与 -full 默认消费（重放 4:05）不符；运行镜像 bake 的 models 目录带 macOS `._*` 文件与 uid 501 属主 | 脚本 L91-94、L185-186 | 随 D-PCP-02 一并清理（脚本注释+镜像卫生） |
| D-PCP-10 | P3 | （代码→手册）现网 worker Deployment 有两个命令式 env | `TIKTOKEN_CACHE_DIR`、`RAG_GO_EMBEDDING_FALLBACK_TENANTS` 不在模板，但同值已在 `intellect-rag-rag-go-env` Secret（`ragGo.env`）→ 下次 sync 收敛**不丢能力** | Secret 键名清单；`values-aiwust.yaml:441` | 无需处置；记入手册 §5 注意项 |
| D-PCP-11 | P3 | #8 回滚「恢复 args 再 sync」 | 成立；补充：combined 为 RollingUpdate（surge 25%→1 个新 pod 先起），#8 与回滚均**不停服** | combined Deployment strategy | 手册 §7 补注 |
| D-PCP-12 | P3 | #5 blocker=dataflow_unfinished>0 | 生产实为 **0**（task 表 15 行全失败、task_type 全空） | PG 只读查询 | #5 直接判过；材料归档供 #10 || D-PCP-13 | **P1** | #7 验活隐含口径：产品里配好的租户模型，Go worker 就能用来嵌入 | Go `ResolveModelEndpoint`/`ListModelEndpoints` 要求实例 `i.status='active'`，而产品 `CreateInstance` 写入的是 `'1'`（生产实例行实测 `'1'`、模型行 `'active'`）→ **提供方链对产品自配的租户恒不命中**，静默落到共享兜底或直接失败 | `internal/metadata/model_config.go:84`；生产只读 SQL；`model_config_e2e_test.go` | ✅ 已修（rag `f34734ff1`）：`instanceEnabledSQL = "i.status IN ('1', 'active')"` + 真库回归测试；rag tag v0.42.16 重定位后随 #145 出图 |
| D-PCP-14 | P3 | 模型页「设置默认模型」返回 success 即视为已保存 | `SetTenantDefaultModel` 对 `tenant` 行做 `UPDATE … WHERE id=?`：租户无行时**改 0 行仍回 success**（静默丢失）；旧入口 `UpdateTenantModels` 另要求 owner 角色 | `internal/metadata/batch3.go` `SetTenantDefaultModel`；`user_write.go` `UpdateTenantModels`；`tenant` 表 3 行 vs `tenant_membership` 18 行 | 不在本批（不影响公共租户验活）；进另批台账：RowsAffected=0 应报错或建行 |
| D-PCP-15 | P3 | rag 仓门禁作业 `intellect-rag-go-platform` 应随 tag 转绿 | v0.42.15（#48）起即红：测试全过，红在全量 lint——`internal/connectorsync/runner.go` 2 处 import 分组 + 3 个未使用函数（`parserIDFor` 及其两个辅助：wave6 移植的模板分派**从未接线**，注释自述「wave4 接线时补」）；v0.42.16（#49）另增 `cmd/rag-worker/preflight_test.go` import 分组 1 处。不拦发版列车（列车只构建不跑 lint） | Jenkins #48/#49 console；`git log -S'parserIDFor('` | 不为 lint 重起列车；列车消费完 tag 后在 rag main 修（格式项直接修、未接线三函数按仓内「死代码删除」惯例处理并记另批：连接器同步是否需要模板分派待与 Python 同步路径对账） |
| D-PCP-16 | **P1** | W-D 出图脚本口径：BPE 表「COPY 自 rag 仓根」（`ci/build-rag-go.sh` §4 + 构建容器内 selfcheck 按 CWD 相对文件名找表） | 该文件（`9b5ad71b…`=cl100k_base.tiktoken，1.68MB）**从未入库**：只存在于开发机工作树，且被 `.gitignore`「哈希命名临时文件」规则忽略。本地三轮重放全绿恰因文件在盘上；Jenkins 全新 clone 则 rag-go 段必红（五 caps 不全真 / `cp` 退出）。Jenkinsfile 不提供该文件，列车无「镜像已存在则跳过」逻辑 | `.gitignore:46`；`git ls-files` 0 命中；v0.42.16 首趟列车 #145 在进入 rag-go 段前预判 | ✅ 已修（rag `aae2577dd`）：`.gitignore` 显式取反 + 文件入库（blob sha1=钉值 `6494e42d…`）；rag tag v0.42.16 `f34734ff1`→`aae2577dd`（#145 仍在 combined 段、未 clone rag、无 rag-go 制品，列车未中断）；全新 clone 同条件重放复核 |

| D-PCP-17c | **P1** | 节点存储态 EPERM 是**间歇性**的：#148（build-arm64-4，换节点仍红）同容器内 make 曾 100% 建成静态库、另一 attempt 的 cmake TryCompile 又挂 `gmake: Operation not permitted`；外层 3 attempt 每次重取上游推倒重来，丢掉已建成状态，3/3 全撞黑 | 两节点同病、三症状（tar chmod/残 1 条/gmake exec）归一=存储态间歇 EPERM，与产物/属主无关 | rag `scripts/build-native.sh` stage_tokenizer | ✅ 已修（rag `a0b847125`，tag 第四移）：configure/make 改 5×10s 原目录退避重试（不 wipe/不重取上游）+ 既有 tok_a 产物缓存 + 外层 3 attempt=三层恢复面；零节点侧改动 |
| D-PCP-17b | **P1** | D-PCP-17 的 --no-same-* 修复不彻底：#147 仅剩 1 条 EPERM——`docker/uv-cache-spacy/.../3.8.0-py3-none-any` 叶目录（全树唯一归档 777 的目录；git 检出产不出 777，fuse-overlay 类存储对个别目录 chmod 病灶机理远程不可归因） | 两轮实证=模式恢复对个别目录必挂且与属主无关 | `ci/build-rag-go.sh` | ✅ 已修（kb-app `6b03810`）：提取报错降级 WARN（属主/权限位无消费方）+ test 标记核验关键输入（go.mod/worker 入口/build-native/BPE/fork .git/词典 trie；缺文件由 build-native/go 构建硬红兜底）+ 两侧注入排除 uv-cache-spacy（构建零消费，grep 实证）；真实 builder 镜像内验证新形态 exit=0/四标记过/毒树排除；tag 第三移 `3929ee1`→`6b03810` →重起 #148 |
| D-PCP-17 | **P1** | W-D 出图轨 tar 注入在任一节点安全态下可用 | #145 的 rag-go 段红：builder 容器（trixie GNU tar）收尾恢复目录权限 457 条 `Cannot change mode: Operation not permitted`→pipefail 判红。机理：出图节点 docker 为 userns 重映射态，GNU tar 以 `--same-owner`（root 默认）恢复宿主 uid 1000，该 uid 在容器 userns 内未映射→chmod EPERM；§1 alpine 容器同款注入侥幸过（busybox tar 无末段模式恢复） | `ci/build-rag-go.sh` §2 四处注入；#145 console 实测 | ✅ 已修（kb-app `3929ee1`）：四处注入统一 `--no-same-owner --no-same-permissions`；真实 builder 镜像内注入验证 exit=0/内容在位/零模式错误；kb-app tag v0.42.16 `810f2eb7`→`3929ee1`（rag-go 尚无制品；combined:0.42.16 已入库且 ci-only diff 重建同源）→重起列车 #146 |

## B. 测试大纲

- **隔离声明**：生产侧只读取证不造数（R3/R5）；需要造数的只有 S5 的验活文档，走真实 UI、E2E 命名空间（`e2e-pcp-` 前缀知识库/文档），用例末尾删除。本地段（S1/S4-01/S5-01/S6-01）全部在本机 docker / 临时目录内完成。
- **原生弹窗**：无文件选择弹窗（上传走 R2 直传）；删除确认弹窗点击前预配置 accept。
- **R6 现状口径**：Jenkins 节点内部状态无法从本机直接观测——以列车日志为准；生产改动作（tag/sync/翻转/退役）一律在 Spec 批准之后执行。

| 组 | 主题 | 覆盖 | 执行位置 | 批准门 |
|---|---|---|---|---|
| S1 | 构建原料与出图脚本（#1） | fail-fast / 镜像回退 / 宿主优先 / 镜像卫生 | 本机重放台 | 门后推送镜像与提交 |
| S2 | 发版列车（#2/#3） | main 同步 / tag / 五段 / 提版四锚点 / Harbor | Jenkins+Gitee | 门后 |
| S3 | 翻转前体检（#4） | 镜像就位 / preflight / 零副作用 / caps | 生产只读 | sync 在门后 |
| S4 | 四键翻转（#6） | 渲染 / 启动断言 / 名单 / 队列 / 回滚演练 | 本地渲染+生产 | 门后（R6-DEP-04） |
| S5 | 并行观察窗（#7） | 抢占隔离 / 真实验活 / 在途保护 / dataflow 诚实失败 / 5xx / 资源 | 本地测试+生产 | 门后 |
| S6 | 退役（#8） | entrypoint 演练 / 渲染 / 进程清单 / 退役后验活 / 回滚 | 本地+生产 | 门后 |
| S7 | dataflow 处置（#9/#10） | 拍板材料 / 诚实失败路径 | 生产只读+单测 | 拍板项 |

五轴覆盖说明：正常（S2/S3/S4 主路径）×边界（空队列、零流量、单副本）×错误（S1 fail-fast、S4 启动拒绝文案、S5 诚实失败、S2 红尾）×跨模块联动（列车→提版→sync→preflight→翻转→退役）×直达入口（preflight 直跑 server pod、entrypoint 本地直跑）。

## C. 夹具

| 文件 | 用途 |
|---|---|
| `values-flip.yaml` | helm 渲染覆写：四键生产 profile + stale-claim 开关 + 退役 extraArgs |
| `stub-python3.sh` | entrypoint 归零演练用的一次性 python 替身（建表/派生调用即返回） |
| `taskqueue_parallel_window_test.go` | 并行窗抢占隔离测试（落在 rag `internal/taskqueue/`） |
