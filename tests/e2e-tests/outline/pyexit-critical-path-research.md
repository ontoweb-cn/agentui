# python 归零临界路径（#1→#8）——调研笔记（2026-12-18）

> 九步交付步骤 1 产物。模块=`pyexit-critical-path`。权威输入=agentui
> `docs/pyexit-remaining-work-2026-12-18.md`（21 项对账）+ REPORT-t6-python-exit §15-17
> + REPORT-wd-release-rewire + rag `docs/worker-prod-cutover-manual.md`
> + kb-app `helm/values-aiwust.yaml` ragGo.worker 注释块。本文只记**现场实测事实**，
> 推断均标注「推断」。凭据一律只记出处不记值。

## 1. 范围

- 主线：#1 节点词典束核验 → #2 Jenkins 列车首跑 → #3 v0.42.16 四仓 tag → #4 preflight
  生产勘验 → #6 四键翻转 → #7 并行观察窗 → #8 python task_executor 退役。
- 并行拍板：#9 dataflow Go 消费接线 / #10 确认零使用直接退役。
- #5（dataflow 未清任务处置）与 #10 同源，材料见 §6.3。

## 2. 五仓分支现状（`git fetch` 后实测）

| 仓 | simon | main 相对 simon | v0.42.15 tag | 备注 |
|---|---|---|---|---|
| intellect-rag | ed7ef14b6 | 落后 3（cd8092efb preflight / 700b23384 / ed7ef14b6）可快进 | 9dc84ba84，在 main | preflight 子命令只在 simon |
| intellect-kb-app | f3d4bd6 | 落后 3（dd3b6ee / 4324113 / f3d4bd6）可快进 | 6f14a28，在 main | main=ArgoCD 源（path=helm） |
| intellect-dsl | e9e9b7d | **分叉**：main 多 16048c0（提版 v0.42.15），simon 多 e9e9b7d（wave6） | 46272a4，在 main | 同步=rebase 后快进 |
| intellect-mem | bc0819f | 对齐 | 23dfd72，在 main | — |
| agentui | ada4c30b | 分叉（main 多 2 / simon 多 5） | 不参与列车 | 文档仓 |

Tag Gate 要求 tag 落在 main 祖先上 → #3 前置=四仓 main 快进到含本批提交。

## 3. Jenkins 现场（API 只读）

- 入口=`~/.config/agentui/jenkins.env`（JENKINS_URL 为空时用 https://cs4.wust.edu.cn）。
- **节点**：arm64 在线两台 `build-arm64-3`、`build-arm64-4`（`build-arm64-2` 离线）；
  `huawei-arm64-build` 被各 stage 的 `!huawei-arm64-build` 排除。每个 stage 独立
  `node(...)` 分配——#143 实录：combined 在 build-arm64-4，rag-go 镜像在
  build-arm64-3。**#1 的 `~/ragflow-native-libs` 必须两台节点都在位**（×2 依赖）。
  agent 为容器化（workspace=/home/jenkins/agent/workspace/…，构建脚本注释明示
  「容器化 agent 的 workspace 对节点 docker daemon 不可见」），`$HOME` 持久性未证实。
- **作业参数**：`TAG_NAME` / `RELEASE_TAG` / `PROD_BUMP_DISABLED`（默认 false）；
  Gitee tag push 经 GWT 自动触发；nextBuildNumber=144。
- **v0.42.15 列车史**：#131–#143 连续 13 次 FAILURE（02:28–12:05）。
  - #132/#140：`rag-go 镜像` 段红，签名=`dpkg-deb … libc6_2.41-12+deb13u6 … lzma
    error: Cannot allocate memory`（ustc 源同样命中；节点上 apt 装配的确定性失败）。
  - #143：三出图段全 SUCCESS（combined 64m38s / rag-go 2m59s / dsl 1m38s），
    combined+rag-go+dsl 提版均已推 main，**红在最后一步**：
    `bump-prod: helm/values-aiwust.yaml 的 # ci:image-tag-mem 锚点期望恰好 1 处，实际 0 处`
    → 根因=`ci/bump-prod-manifest.sh:68 rewrite_tag_anchor` 正则要求锚点在**行尾**
    （`…ci:image-tag-mem[[:space:]]*$`），而 `values-aiwust.yaml:308` 锚点后追加了注释
    （fcf4e7a6，2026-12-18）→ 命中 0 处 → exit 1。副作用=mem-go 锚点从未跟版
    （生产 mem 仍 `v0.42.14-arm64`）。**不修则 v0.42.16 列车同样红尾**。
- 结论：生产现跑 0.42.15 是「列车红、提版已落地」状态；#2「节点环境未实证新脚本」
  的真实风险面=①节点词典束缺失（脚本 fail-fast 在 combined 段 64 分钟之后才触发）
  ②mem 锚点红尾。

## 4. 发布管道形态（kb-app `Jenkinsfile.release`）

tag push → GWT → `Tag Gate` → `发版预检`（探测 rag/dsl/mem 同名 tag，缺失即败）
→ `combined 出图`（20–65min）→ `rag-go 镜像`（`ci/build-rag-go.sh`，v0.42.16 起
= W-D native 轨）→ `dsl-service 镜像` → `GitOps 提版`（bump-prod 改锚点推 main）。
**ArgoCD `intellect-kb-app-prod` = manual sync**（automated=False，无 selfHeal）→
提版落 main 后生产不变更，需显式 sync（天然的 #6 前制动点）。

`ci/build-rag-go.sh` 对宿主的依赖（v0.42.16 形态）：
`RAGFLOW_NATIVE_LIBS_HOME`（缺省 `$HOME/ragflow-native-libs`）下须有词典束
（marker `resource/{v1,}/rag/huqie.trie`）与 `deepdoc-models/v1`，缺一即 fail-fast。

## 5. builder 镜像实测（本机 docker，-full=`2026-12-18-full`，3.96GB，ecde9799）

| 内容 | 在位 |
|---|---|
| 工具链（go1.27.5 / cmake4 / cargo / clang-19） | ✅ |
| `/opt/ragflow-native-libs/.build`（pdfium / ORT 预置） | ✅ |
| `/opt/ragflow-native-libs/deepdoc-models/v1`（det/layout/tsr/rec.ort 等） | ✅（106MB） |
| **`/opt/ragflow-native-libs/resource`（词典束）** | ❌ **不存在** |

→ 权威清单里「词典束 bake 进 -full」的工程化备选**当前不成立**，须重建镜像才有。
另：镜像内 models 目录带 macOS `._*` AppleDouble 文件、属主 uid 501（构建脚本
`docker cp` 后原样 bake 进运行镜像，无害但不洁）。词典束来源=上游
`https://gitee.com/infiniflow/resource`（198MB：mecab 121M / wordnet 35M / jieba 16M /
rag 15M / ik 8M / opencc 2.6M；manual §12.1）。

## 6. 生产现场（wust-b，只读；隧道=`ssh -f -N wust-b` + `~/.kube/wust-b-tunnel.conf`）

### 6.1 部署面

- combined `intellect-rag-7b78f6b5bf-lcbp6`：image `kb-combined:0.42.15`，
  args=`["--disable-datasync"]`，容器=`intellect-rag` + `facade`(nginx)，
  node 192.168.1.184，2026-12-18 13:21 启动。
- **进程清单（intellect-rag 容器）**：PID 1 `bash ./entrypoint.sh --disable-datasync`；
  PID 11/12/14 三个托管子 shell；**PID 19 `python3 -m rag.svr.task_executor -i
  intellect-rag-7b78f6b5bf-lcbp6_0 -t common`（RSS 2.88GB）**；PID 23
  `/intellect/bin/rag-server`（admin minimal）；PID 33 `/intellect/bin/kb-platform`。
  `kubectl top`：容器内存 3025Mi。
- rag-go server：`intellect-rag-rag-go` 1/1，`intellect-rag-go:v0.42.15-arm64`。
- **rag-go worker**：`intellect-rag-rag-go-worker` replicas **0**，strategy Recreate，
  args=`-stream-prefix w1e2e -group intellect_svr_task_broker_test -i $(POD_NAME)`；
  env 名=`POD_NAME, RAG_GO_SERVICE_CONF, RAG_GO_EMBEDDING_FALLBACK_TENANTS,
  TIKTOKEN_CACHE_DIR`；envFrom 四个 Secret；resources limits cpu 1 / **mem 1Gi**；
  terminationGracePeriodSeconds=30。后两个 env 不在 chart 模板里（命令式漂移），
  下次 sync 按模板收敛。
- 其余：mem-go `v0.42.14-arm64`（standalone + worker 各 1），无 dsl-service。

### 6.2 队列面（valkey `intellect-rag-redis-0`，db 1）

- `XINFO STREAM te.0.common / te.1.common`：length 0，**entries-added 0**，
  last-generated-id 0-0。
- 组 `intellect_svr_task_broker`：consumers **62**（61 个历史 pod 残留，idle 最长
  ~6.5 天），pending 0，lag 0；`XPENDING`=0。`TASKEXE`={当前 python worker}。
- 当前 python worker 心跳：boot 13:23，**done=0 failed=0**，current={}。
- **结论：生产摄取队列自流创建（≥6.5 天）以来零任务；「自然摄取周期」当下不存在。**
- 认证：容器内 `REDIS_PASSWORD` 可用于 `redis-cli -a`（不外传）。

### 6.3 任务/文档/canvas 面（PG `intellect-rag-postgres-0`，库 `intellect_rag`；
`create_time` 为毫秒 bigint）

| 表 | 实测 |
|---|---|
| `task` | **15 行**，2026-12-06～12-09，全部 progress −1（失败），**task_type 全空** → dataflow* 历史=0；未完成（0≤p<1）=0 |
| `document` | **15 篇**（txt 11 / md 2 / pdf 2），`pipeline_id` 全空，parser 全 naive，run=4(FAIL) progress −1；原因全为 `Fail to bind embedding model: No default embedding model is set`；12-09 之后零更新 |
| `knowledgebase` | 4 个，全 naive |
| `pipeline_operation_log` | 22 行（Parse），dsl 含 dataflow=0，12-06～12-09 |
| `user_canvas` / `_version` / `canvas_template` | 73 / 219 / 25；含 `"componentType": "Dataflow"` 的=0；canvas_template 含 "Ingestion Pipeline" 模板 10 个（系统内置）；user_canvas 最近更新 12-14 |
| `tenant` | 3 个，embd_id/llm_id 均 3/3 已设（12-06～09 的失败早于该配置） |

→ **#5 blocker（dataflow_unfinished>0）实为 0**；**#10「零 dataflow 使用」有数据支撑**
（任务 0 / 文档挂管道 0 / 画布含 Dataflow 组件 0）。生产库**从未有过一次成功解析**，
12-09 后也无人尝试 → #7「真实任务 Go 侧完成」将是生产首次成功解析（若成）。

### 6.4 ArgoCD

`intellect-kb-app-prod`：rev=main，Synced/Healthy，automated=False。
其余 intellect 应用（team/auth/aihub）automated+selfHeal，不属本批。

## 7. 两侧消费语义（并行窗口口径仲裁的代码依据）

| 维度 | python `rag/svr/task_executor.py` | Go `cmd/rag-worker` |
|---|---|---|
| 新消息 | `XREADGROUP … ">"`（`rag/utils/redis_conn.py:410`） | 同（`internal/taskqueue/queue.go:251`） |
| 回收自己的未确认 | `get_unacked_iterator`=XREADGROUP id 0-… **仅自己消费者名下**（`redis_conn.py:457`） | `readPending` 同（`queue.go:237`） |
| 抢占他人未确认 | **无**（`get_pending_msg`/`requeue_msg` 为死代码） | **有**：`ClaimStale`=`XAUTOCLAIM min-idle`，默认 **120s**，**跨消费者**（`claim.go:42,52`、`queue.go:190`） |
| 退出口 | — | env `RAG_GO_TASK_STALE_CLAIM_IDLE`（`-1s` 整体关闭；`config.go:99-115`） |
| 任务级互斥锁 | 无（仅共用清扫锁 `clean_task_executor`） | 无 |
| 清扫 | 清 TASKEXE 里心跳过期的**任何**名字 | 同（对称，无害） |
| 消费者名 | `task_executor_common_<pod>_<n>` | `task_executor_go_<type>_<i>`（互不相撞） |
| ACK | finally 一律 ACK | `defer r.ack` 一律 ACK（`runner.go:125`） |
| 不支持任务 | — | dataflow→`FailWorkerTaskUnscoped` 标失败+ACK（`ingest/context.go:65`） |

**仲裁结论**：权威清单 #7「同组先认领者处理」对**新消息**成立；对 **python 在途 >120s
的任务不成立**——Go 的 `ClaimStale` 会 XAUTOCLAIM 抢走（两侧无任务锁 → 双跑；若为
dataflow/memory 任务则被 Go 按 F-D1 标失败）。`worker-prod-cutover-manual.md` §5/§6
「先停 python」「同一时刻只允许一种实现消费（不可违）」的旧口径正是据此而设。
并行窗口可用的前提=翻转期间关闭或收窄 Go 侧抢占。
Go 关停语义：SIGTERM→`runner.Run` 返回→注销 TASKEXE；在途条目留在本消费者 PEL，
同 pod 重启由 `readPending` 重放，pod 更名后靠 `ClaimStale` 收回。

## 8. #8 入口分析（`docker/entrypoint.sh`）

- `--disable-taskexecutor`（L86-89）置 `ENABLE_TASKEXECUTOR=0` → L487 起的 `task_exe`
  循环不启动；与 `--disable-datasync` 并存即 **常驻 python 归零**（剩 bash 托管壳 +
  kb-platform + rag-server 两个 Go 进程 + nginx sidecar）。
- **启动期仍有一段一次性 python**（不常驻但为硬依赖，失败即 `set -e` 退出）：
  `ensure_docling`（USE_DOCLING=true 时）/ `ensure_db_init`（`api.db.db_models.init_database_tables`）/
  `derive_platform_dsn`（未设 `KB_PLATFORM_DB_DSN` 时）/ `derive_platform_secret`
  （未设 `KB_PLATFORM_SECRET_KEY`/`INTELLECT_SECRET_KEY` 时）。归零判定口径须写明
  「常驻进程」而非「零 python 调用」。
- 回滚=恢复 args 再 sync（pod 重启）。

## 9. 访问面（只记出处）

- 生产 k8s：`ssh -f -N wust-b`（10.99.24.15 跳板，LocalForward 26444）+
  `KUBECONFIG=~/.kube/wust-b-tunnel.conf`。只读取证用 `kubectl get/top`、pod 内
  `ps`、valkey `XINFO/XPENDING`、PG 只读 SELECT（凭据取自 pod 自身 env，不外传）。
- Jenkins：`~/.config/agentui/jenkins.env`。Harbor：本机 docker 凭据。
- builder 镜像与 infinity 镜像在本机 docker 已在位，可本地重放
  `.build-rag-go-from-release.sh`。

## 10. 风险/未决项汇总（进差异清单与 Spec）

1. #1 节点词典束：两台节点均未证实，且失败点在 combined 段之后（每次浪费 ~65min）。
2. mem 锚点红尾：v0.42.16 必复现。
3. 并行窗口 XAUTOCLAIM 抢占隐患（§7）。
4. Go worker 生产 profile 内存 limit 1Gi vs python 实占 ~3GB（未压测）。
5. worker Deployment 两个命令式 env 将在下次 sync 被收敛。
6. 生产零摄取流量 → 观察窗须用主动验证任务驱动；生产从未成功解析过。
7. dsl main/simon 分叉需 rebase 同步。
8. 回滚时 Go 在途条目成为孤儿（python 不回收他人在途）→ 回滚规程需先看 Go 消费者 pending。

## 11. 补录（执行期只读勘验，2026-12-18 20:50）

- **租户/嵌入面（决定验活可行性）**：`tenant` 表 3 行里只有全零「公共租户」配了默认嵌入模型
  （`qwen3-embedding-4b@gpustack-aistack@GPUStack`），另两行 `embd_id` 为空串（§6.3 的「3/3 已设」
  把空串算作非空，以此处为准）。模型提供方 4 个、实例 `gpustack-aistack`、`tenant_model` 两行
  （qwen3-embedding-4b / Qwen3-Reranker-8B）全部登记在公共租户名下；`llm` 表 0 行。
- 4 个知识库与 15 篇文档全部属于公共租户（`created_by` 为全零）。公共租户成员仅 2 个 owner。
- 浏览器会话账号（`mem_a4e3d7e16e2ad0cb`）只在其个人租户下，该租户在 `tenant` 表无行。
- Go 侧嵌入解析（`internal/embedding/config.go Resolve`）：tenant_llm → 提供方链（**严格按租户**，
  `ResolveModelEndpoint … WHERE p.tenant_id = ?`，且要求实例 `status='active'`，而生产实例行为 `'1'`、
  模型行为 `'active'`——两套状态词混用，提供方链在生产恒不命中）→ 兜底共享凭据（`RAG_GO_EMBEDDING_FALLBACK_TENANTS`
  白名单=全零租户）。结论：**现行计量边界下只有公共租户能完成带嵌入的解析**；个人租户在 python 侧同样
  失败（`No default embedding model`）。验活账号必须是公共租户成员，否则只能验证「队列通路+诚实失败」。
- `intellect-dsl-go` #67/#68（v0.42.15/v0.42.16）同一处红：包覆盖断言——wave1–4 连接器域 7 个包
  （`cmd/sync-runner`、`internal/dao`、`internal/syncer/**`、`internal/testutil`）未登记
  `ci/go_pkg_patterns.sh`。既有欠账，不在本批范围；kb-app 列车的 dsl-service 段不经此门禁。
- CoreDNS：worker/server 模板写死 `172.17.25.87`，当前仍是活着的 CoreDNS pod（节点 192.168.1.182）。
- **勘误（21:10 复核，以上两条「租户/嵌入面」结论有误，以本条为准）**：
  - `mem_a4e3d7e16e2ad0cb` 是浏览器会话账号在团队服务里的 **member id**（`/api/bff/auth/me` →
    `member_id`），不是租户 id；`tenant_membership` 里它是 1 行 `normal` 成员关系。该账号会话在 RAG
    数据面上的**有效租户是公共租户**：`/api/bff/proxy/v1/users/me/models` →
    `tenant_id=00000000000000000000000000000000`（rag-go `TenantByID` 企业读回退），
    `/api/bff/proxy/v1/models/default` → embedding `qwen3-embedding-4b@gpustack-aistack@GPUStack`。
  - 因此「验活账号必须是公共租户成员」不成立——用户本人会话即可在公共租户下建库验活，**无需任何模型配置**
    （Spec Q4/方案 B 的「用户先配模型」前提作废）。知识库页的「尚未创建知识库」是空状态卡片，不是拦截。
  - 「提供方链在生产恒不命中」已由 D-PCP-13 修复（rag `f34734ff1`，`i.status IN ('1','active')`）。
  - 模型页「设置默认模型」= `UPDATE tenant … WHERE id=?`：租户无行时改 0 行仍回 success（D-PCP-14，另批）。
- rag 仓门禁作业 `intellect-rag-go-platform`：v0.42.15 #48 / v0.42.16 #49 均「测试全过、lint 红」
  （#49 共 6 条：connectorsync import 分组 2 + 未使用函数 3 + `cmd/rag-worker/preflight_test.go` import 分组 1），
  详见差异清单 D-PCP-15。本地 `run_go_tests.sh --no-cover`（含 D-PCP-13）54 包 ok / EXIT=0
  （`results/pyexit-critical-path/local/D-PCP-13-rag-gate.log`）。
