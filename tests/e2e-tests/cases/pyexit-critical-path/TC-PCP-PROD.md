# TC-PCP-PROD：列车与生产组（S2 / S3 / S4 / S5 / S6 / S7）

> 九步交付步骤 4 产物。**截图目录**=`results/pyexit-critical-path/prod/`（文件名=
> `TC-PCP-<编号>_<YYYYMMDD-HHMM>.{log,png}`）。**前置依赖**=Spec 批准；本地组全绿。
> **隔离声明**：只读取证不造数（R3）；S5 验活文档走真实 UI，知识库/文档用 `e2e-pcp-`
> 前缀，用例末尾经 UI 删除（R5）。
> **原生弹窗**：删除确认框点击前预配置 `handle_dialog(accept)`，点击后再补一次。
> **R6 现状口径**：①生产队列零自然流量——S5 以主动验证任务驱动；②Jenkins 节点内部状态
> 以列车日志为准；③ArgoCD 为 manual sync，生产变更只发生在显式 sync 之后。

## S2 发版列车（#2/#3，关联手册 §3）

| # | 编号 | 目的 | 前置 | 测试数据 | 优先级 |
|---|---|---|---|---|---|
| 1 | TC-PCP-S2-01 | 四仓 main 与 simon 同头且含本批提交 | 修复提交就绪 | `git ls-remote` | P0 |
| 2 | TC-PCP-S2-02 | 四仓 annotated tag `v0.42.16` 指向 main 头 | S2-01 | tag | P0 |
| 3 | TC-PCP-S2-03 | GWT 自动起跑，RELEASE_TAG=v0.42.16 | S2-02 | Jenkins API | P0 |
| 4 | TC-PCP-S2-04 | Tag Gate + 发版预检 绿 | S2-03 | wfapi | P0 |
| 5 | TC-PCP-S2-05 | combined 出图 绿 | — | wfapi | P0 |
| 6 | TC-PCP-S2-06 | **rag-go 段=新脚本节点首跑**：无 apt/dpkg、原料分支可见、双闸五 caps | D-PCP-02 落地 | consoleText | P0 |
| 7 | TC-PCP-S2-07 | dsl-service 镜像段 绿 | — | wfapi | P0 |
| 8 | TC-PCP-S2-08 | GitOps 提版 绿：四锚点=v0.42.16（D-PCP-03 回归点） | D-PCP-03 落地 | main 上 values/dsl overlay | P0 |
| 9 | TC-PCP-S2-09 | Harbor 四镜像存在 | — | manifest inspect | P1 |

### TC-PCP-S2 步骤

| # | 操作（UI/API） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 四仓 `git push origin simon:main`（dsl 先 rebase） | main 快进；`rev-list --count origin/main...simon`=0 0 | TC-PCP-S2-01.log |
| 2 | `git tag -a v0.42.16 -m "…"` 并推四仓 | `ls-remote --tags` 四仓可见且指向 main 头 | TC-PCP-S2-02.log |
| 3 | Jenkins `kb-app-release` 新构建出现，cause=推送 v0.42.16 | building=True | TC-PCP-S2-03.log |
| 4-7 | wfapi 轮询 | 前四段 SUCCESS；S2-06 日志无 `dpkg`/`apt-get install`，含「词典束」分支行与两处 caps 全 true | TC-PCP-S2-04..07.log |
| 8 | 段结束后读 main：`helm/values-aiwust.yaml` 三锚点 + dsl overlay | 均为 `0.42.16`/`v0.42.16-arm64`；作业 SUCCESS | TC-PCP-S2-08.log |
| 9 | Harbor API/本机 docker 凭据查四镜像 | 均存在 | TC-PCP-S2-09.log |

**失败处置**：任一段红→读 consoleText 定位→修复→重打 tag（未被消费可强推，否则顺延 v0.42.17）。S2-06 若红在原料→说明 D-PCP-02 未落地，回本地组。

## S3 翻转前体检（#4，关联手册 §4）

| # | 编号 | 目的 | 前置 | 测试数据 | 优先级 |
|---|---|---|---|---|---|
| 1 | TC-PCP-S3-01 | ArgoCD sync 后生产镜像=新版本 | S2 全绿 | `kubectl get deploy` | P0 |
| 2 | TC-PCP-S3-02 | preflight 可在 rag-go server pod 直跑，输出单行 JSON | S3-01 | `kubectl exec deploy/intellect-rag-rag-go -- /usr/local/bin/rag-worker -preflight -stream-prefix te -group intellect_svr_task_broker` | P0 |
| 3 | TC-PCP-S3-03 | preflight 零副作用 | S3-02 | 前后 `XINFO GROUPS/CONSUMERS`、`SMEMBERS TASKEXE` 对比 | P0 |
| 4 | TC-PCP-S3-04 | caps 五真；`dataflow_unfinished=0`、`memory_unfinished=0` | S3-02 | 报告 JSON | P0 |

### TC-PCP-S3 步骤

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | ArgoCD 手动 sync（先 hard refresh 再 sync，核对 revision） | Synced；combined `0.42.16`、rag-go `v0.42.16-arm64`、mem/dsl 同步换版 | TC-PCP-S3-01.log |
| 2 | 取队列基线：`XINFO GROUPS`×2、`SMEMBERS TASKEXE` | 记录 | TC-PCP-S3-03-before.log |
| 3 | 执行上表命令 | stdout=`preflight report: {…}`；无 `preflight blocker:` 行 | TC-PCP-S3-02.log |
| 4 | 再取队列基线对比 | 组数、消费者数、TASKEXE 完全一致 | TC-PCP-S3-03-after.log |

**blocker 处置**：按手册 §4 判定规则逐条处理；`caps incomplete` → 回 S2（镜像问题）。

## S4 四键翻转（#6，关联手册 §5；R6-DEP-04 用户拍板）

| # | 编号 | 目的 | 前置 | 测试数据 | 优先级 |
|---|---|---|---|---|---|
| 1 | TC-PCP-S4-02 | sync 后 worker Running 且启动断言通过 | S3 零 blocker；本地 S4-01B 绿 | values 提交 | P0 |
| 2 | TC-PCP-S4-03 | 名单出现 `task_executor_go_…`，python worker 仍在 | S4-02 | `SMEMBERS TASKEXE` | P0 |
| 3 | TC-PCP-S4-04 | 队列零副作用：消费者 +1、无第二消费组、pending 0 | S4-02 | `XINFO GROUPS` | P0 |
| 4 | TC-PCP-S4-05 | 回滚演练：缩回 0 后 worker 注销，python 不受影响 | S4-02 且 **Go 在途=0** | values revert | P1 |
| 5 | TC-PCP-S4-06 | combined 未重启（翻转只动 worker） | S4-02 | `kubectl get pod` 启动时间不变 | P1 |

### TC-PCP-S4 步骤

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 提交 values 四键（含 stale-claim 开关/内存 limit，按 Spec 拍板）→ push main → ArgoCD sync | worker pod 1/1 Running，restarts=0 | TC-PCP-S4-02.log |
| 2 | `kubectl logs deploy/intellect-rag-rag-go-worker` | `ingest pipeline assembled` parse/chunk/embed/index/index_tasks 全 true；`rag-worker starting … production_queue=true` | 同上 |
| 3 | `SMEMBERS TASKEXE` | 两个名字：python 的与 `task_executor_go_…` | TC-PCP-S4-03.log |
| 4 | `XINFO GROUPS te.0.common` | 组数仍 1；consumers +1；pending 0 | TC-PCP-S4-04.log |
| 5 | `kubectl get pod -l …component=intellect-rag` | combined pod 名与启动时间不变 | TC-PCP-S4-06.log |
| 6 | （演练时点由 Spec 定）revert 四键 → sync | worker pod 消失；TASKEXE 只剩 python | TC-PCP-S4-05.log |

## S5 并行观察窗（#7，关联手册 §6）

| # | 编号 | 目的 | 前置 | 测试数据 | 优先级 |
|---|---|---|---|---|---|
| 1 | TC-PCP-S5-02 | 真实任务验活：txt/md/pdf 各 1 篇由 Go 完成 | S4 通过 | `e2e-pcp-` 知识库+三份文档 | P0 |
| 2 | TC-PCP-S5-03 | python 在途保护活体：无双处理迹象 | S4 通过 | 观察窗全程日志 | P0 |
| 3 | TC-PCP-S5-04 | dataflow 任务落 Go=诚实失败文案、文档不被普通方式误解析 | 选 #10 时 | 需自定义管道（生产无 → R6 注记） | P2 |
| 4 | TC-PCP-S5-05 | 零 5xx、零非预期诚实失败 | S4 通过 | facade/rag-go/worker 日志 | P0 |
| 5 | TC-PCP-S5-06 | 资源：无 OOMKill，记录内存峰值 | S4 通过 | `kubectl top` | P1 |

### TC-PCP-S5-02 步骤（R1 纯 UI）

| # | 操作（UI） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 登录 → 知识库 → 新建 `e2e-pcp-<日期>` | 列表出现 | TC-PCP-S5-02_1.png |
| 2 | 直传 txt/md/pdf（R2 直传）→ 点解析 | 进度条出现 | …_2.png |
| 3 | 轮询至完成 | 三篇进度 1、状态成功、片段数>0 | …_3.png |
| 4 | `kubectl logs deploy/…-rag-go-worker \| grep -E "task indexed\|task failed"` | 三条 `task indexed`；python 心跳 done 不增 | …_4.log |
| 5 | 检索该知识库能命中新片段 | 命中 | …_5.png |
| 6 | 用例末：UI 删除三篇文档与知识库 | 列表为空 | …_6.png |

**退出判据（建议，Spec 拍板）**：S5-02 三类全成 + S5-05 全程成立 + S5-03 无迹象 + 浸泡 ≥24h。

## S6 退役（#8，关联手册 §7）

| # | 编号 | 目的 | 前置 | 测试数据 | 优先级 |
|---|---|---|---|---|---|
| 1 | TC-PCP-S6-03 | sync 后 combined 进程清单无 python | 观察窗达标 | values extraArgs | P0 |
| 2 | TC-PCP-S6-04 | 退役后真实解析仍成功（Go 独占） | S6-03 | `e2e-pcp-` 再传 1 篇 | P0 |
| 3 | TC-PCP-S6-05 | 回滚演练：去参 → python worker 回归 | S6-03 后择时 | values revert | P2 |

### TC-PCP-S6 步骤

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | extraArgs 追加 `--disable-taskexecutor` → push main → sync | 新 pod 2/2；滚动期间旧 pod 在（零停服） | TC-PCP-S6-03_1.log |
| 2 | 新 pod 内 `ps -eo pid,args` | 无 `python3`；剩 entrypoint bash、kb-platform、rag-server | …_2.log |
| 3 | `SMEMBERS TASKEXE` | 仅 `task_executor_go_…` | …_3.log |
| 4 | UI 再传 1 篇并解析 | 成功；worker 日志 `task indexed` | TC-PCP-S6-04.log |

## S7 dataflow 处置（#9/#10）

| # | 编号 | 目的 | 前置 | 测试数据 | 优先级 |
|---|---|---|---|---|---|
| 1 | TC-PCP-S7-01 | 拍板材料归档：生产 dataflow 使用量 | — | PG 只读查询（已取，见调研 §6.3） | P0 |
| 2 | TC-PCP-S7-02 | Go 对 dataflow 任务的诚实失败路径 | — | rag 单测（`ingest` Loader dataflow 分支） | P1 |

> 回归修订记录：（留空，回归时追加）
