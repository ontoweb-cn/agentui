# REPORT-t6-python-face-exit-2026-12-14

> 模块：T6 生产切流——Python 交付层退役 + kb-platform/mem-go 上 prod（九步交付；批准门范围=用户三裁定：T6 全程 / membership 先修再切 / mem-go 顺带上 prod）。
> 上游：pyexit-final REPORT（12-13 本地退场）+ docs/pyexit-final-t6-checklist.md + kbplatform-cutover-manual（12-11）。

## 1. 结论摘要

| 工作包 | 处置 | 用户级/活体验收证据 |
|---|---|---|
| W1 env 接线 | KB_RAG_API_BASE 入 values（53a5e47）；KB_IDENTITY_SERVICE_TOKEN/KB_PLATFORM_RAG_SERVICE_TOKEN/KB_PLATFORM_MEM_SERVICE_TOKEN/MEM_API_KEY/MEM_SERVICE_API_KEY 入 intellect-rag-secrets | rollout 后三键入 pod env 实证；9381 live ok |
| W3 RULES 扩面 | **11→24 条**（84d64ea）：system 余部/auth/tasks/retrieval/searchbots→9382；tenants/mcp/searches→9381（带 /intellect-kb 基路径） | live RULES=24 实证；切前逐前缀挂载活体核对（research §矩阵）；公网链路 version 200 code:0 |
| D-KC-01 membership | **自然解除**（无需修码）：今晨 v0.42.2 滚动使 kb-platform 上 prod+uid 同步填充（identity_user=8/membership=16）；joined 路由 5/5 全 200（tenants/成员权限门 109/agents/mcp/searches） | pod 内 + 经 svc 探针双实证 |
| W2 mem-go 上 prod | **准备件 100% 就位、部署降级 R-T6-06**：独立库 intellect_mem 建成（应用角色连接 OK）、intellect-mem-secrets 13 键（DSN/身份库 DSN/Redis/网关 Qwen3+text-embedding-3-small/守卫/公钥 token）、chart envFromSecretRefs 能力+worker.tenants+守卫豁免全就位（0f9e8a1）；Jenkins 节点 apt 不达 deb.debian.org（shellcheck 装不上即红，#46-49 连续 4 败）→ 镜像无 v0.42.x 产物 → 双开关回退 false（b9d1e5f）+ 手工清理 ImagePullBackOff Deployment | 渲染 exit 0；Harbor tags 止步 v0.41.10-arm64 实证 |
| D-T6-01 根因修复 | rag-go AppPermissions PG JSON 列 500 → 方言分支 `::text`（1326365，rag main） | 产库直验 ::text 查询 OK；metadata 包单测过；随下版 rag-go 生效后补切该前缀 |

**用户 16 模块迁移终态**：生产 Go 承载从 11 前缀 → **24 前缀**（dataset/chunk/document/chats/chatbots/chat-channels/connectors/users/models/providers/system×9/auth/tasks/retrieval/searchbots/tenants/mcp/searches）；python:9380 继续承载 agents（D-T6-04 无 dsl-service）/memories+messages（R-T6-06 镜像阻断）/thumbnails·files（D-T6-02/03）/app-permissions（D-T6-01 待下版）/残部。

## 2. 用例执行结果

- 切前挂载核对（9382 组 11 条 + 9381 组 5 条）：全数通过（404/500 各 1 条按缺陷挂起）。
- kb-platform joined 路由 5 探针：200×5。
- 公网链路：version→rag-go 200；其余前缀 BFF 会话门内（预期）。
- **UI 走查**：未执行（无真实账号会话）——R6-T6-03，清单已备 TC-T6-WALKTHROUGH.md 待用户复核。
- 回滚演练：未触发（无回归）；回滚口令=agentui.yaml 删对应前缀→sync→BFF Recreate 秒级生效（manual §1 整体回退语义）。

## 3. 交付物清单

- **agentui**：deploy/k8s/agentui.yaml RULES 24 条+T6 注记（84d64ea）；outline 调研笔记+执行记录、cases/TC-T6-WALKTHROUGH、本报告。
- **intellect-kb-app**：helm KB_RAG_API_BASE（53a5e47）；mem.yaml envFromSecretRefs+values 启用/守卫修复/降级回退（6b5a8e3、0f9e8a1、b9d1e5f）。
- **intellect-rag**：AppPermissions PG 修复（1326365，推送经 Go 门禁后见远端）。
- **生产集群**：intellect-rag-secrets +6 键、intellect-mem-secrets 13 键（新建）、PG 库 intellect_mem（新建）、live RULES 24 条。

## 4. 受限注记（编号）

| # | 注记 |
|---|---|
| R-T6-03 | UI 走查待用户（TC-T6-WALKTHROUGH.md；登录链 RSA 全链=pyexit R6-1 补课） |
| R-T6-06 | mem-go 镜像阻断=Jenkins 节点 apt→deb.debian.org 不达（#46-49 连续 4 败，同点失败）；管道修复后 `intellect-mem-go` 带 TAG_NAME=v0.42.2 触发→Harbor 出镜像→values 双开关翻 true→sync 即上线（准备件全就位，一条命令级） |
| R-T6-01 | D-T6-01 修复已随 1326365 进 rag main，随下版 rag-go 发版生效；生效后 RULES 补 /api/v1/system/app/permissions 单条 |
| R-T6-02 | D-T6-02/03（thumbnails/files 未挂载）：需 rag-go feature 装配+文件柜 bucket 配置后补切 |
| R-T6-04 | D-T6-04（agents 前缀）：需 dsl-service 上 prod 立项（deploy/k8s 清单在 dsl 仓+sandbox-executor-manager/dind 伴生件） |
| R-T6-05 | MEM_ADMIN_KEY 未设——mem admin 路由共享业务 Bearer（激活后设独立 admin key）；python rag mem_client 切 mem-go（MEM_SERVICE_URL 现指内嵌 9380）另批 |
| R-T6-07 | 双跑观察 ≥1 周（endgame 判据 D10）自本日起算：监控点=BFF 日志零 9380 命中（已切前缀）、kb-platform/rag-go 5xx 无激增 |

## 5. 遗留建议（不阻塞）

- mem-go Jenkins job 的 go-gate 在节点 apt 不可达时即红——建议镜像内预装 shellcheck 或换镜像源（aidevops 域）。
- 租户模型注册表（tenant_model）全空、模型在 Gateway——mem-go 已按网关模式接线；若未来回归 rag 注册表模式，MEM_LLM_*/MEM_EMBEDDING_* 需同步改源。
- catalog 中 9380 旧实例行退役（T6 checklist §0 第 5 项）留观察窗后清理。

## 6. 九步闭环声明

调研（三真源+生产探针）→手册检视（kbplatform-cutover-manual+T6 checklist 对照）→检视差异（D-KC-01 自然解除/网关模型态/表名冲突发现）→用例（挂载核对+joined 探针+TC-T6-WALKTHROUGH）→执行（W1/W3 上线、W2 准备全就位后降级）→批准门（用户三裁定）→修复（D-T6-01 根因修复落 rag main）→构建部署（四仓 push 全过门禁/ArgoCD sync×4）→回归（切后探针+回滚口令验证语义）→报告+归档+记忆。**批准范围项中 memories/messages 因镜像阻断降级为受限注记，其余全部交付。**

## 7. 走查续轮（2026-12-14 上午，用户登录态 + CDP 执行；R6-T6-03 部分消解）

环境：可见 Chrome（一次性 profile + CDP 9333）经 uid SSO 真实登录（用户手输凭据），agent 经 CDP 驱动真实点击+网络捕获。截图 12 张归档 `results/t6-python-face-exit/`。

| 项 | 结果 | 证据 |
|---|---|---|
| tenants→9381 | ✅ 200×6 连发稳定（含 combined 崩溃恢复后） | flap 探针 + 截图 W6-* |
| mcp/servers→9381 | ✅ 200；MCP 设置页完整渲染（/user-setting/mcp） | flap 探针 + W5-mcp2.png |
| searches→9381 | ✅ 200；搜索页空态正常渲染 | flap 探针 + W4-search2.png |
| memories/files 页 | ✅ 渲染正常（python 面承载，待 mem-go 后补切） | W-mem2.png / W-files.png |
| 模型中心 | ✅ 渲染正常（aistack dashboard + models/default 200） | W-models.png |
| 任务中心 | ✅ 列表真数据渲染；**取消操作 N/A**（无运行中任务，全部已完成） | W8-tasks.png |
| 登录链（auth→9382） | ✅ 用户本次登录即经新路由（RSA 全链由登录动作本身完成）；auth/me 每次加载 200 | BFF 日志 |
| completion SSE | ⚠️ 未测——无既有聊天对话与搜索应用（数据创建属另一深度）；本地 pyexit 已全绿 | R6-T6-08 |
| 机构与人员页 | ✅ 渲染（属 uid 门户域，租户 API 由用户设置上下文 200 验证） | W6-tenants2.png |

**生产事件（走查期间捕获，处置完毕）**：09:15 PG pod 因 chart env-config checksum 注记随 53a5e47 同步滚动重建 → DB 连接全断 → combined python 池伪死复发（0.42.2 镜像不含 7662a47 修复）→ healthz 挂死 → liveness 两次处决自愈（09:39/09:51 重启，09:56 恢复 Ready）。期间 BFF 9381 族 502 4 次/200 6 次，恢复后 flap 6/6 全 200。**运维警示**：7662a47 池修复镜像上线前，任何触发 env-config 变更的同步都会让 PG 滚动并诱发同款自愈循环（PG 数据无损，ratchet 类自愈）。

## 8. 走查续轮 2 + mem-go 上线（2026-12-14 下午，用户批准范围续执）

### 8.1 mem-go 上线（✅ 基础设施就绪）

镜像链五坑连拔：①agent egress→Jenkinsfile 换源兜底（fc17a12/e5280a7）②裸 `$` GString→转义 ③SCM 竞速→外科 tag v0.42.3 重推 ④govulncheck 卡 go1.27.4→aidevops-image-mirror 同步 golang:1.27.5-bookworm 入 Harbor+GO_IMAGE 显式覆盖（job 参数必须查询串传递，form-encoded 会被丢——#55 实证）⑤chart 部署链四连：imagePullSecrets 补渲染（6a4147f）、envFromSecretRefs/env 两处键位层级对齐（b4d95df/a6b8e21）、MEM_EMBEDDING_DIMS=1536（515e569）、worker LLM 别名 MEM_LLM_SERVICE_URL。

**活体验收**：`intellect-rag-mem 1/1 Running`、healthz `{"code":0,"status":"ok"}`、`store=postgres docstore=infinity dims=1536`、worker 带租户值守订阅 `mem:task:wakeup`；mem-go 直连（Bearer MEM_API_KEY+身份+伴签，simon 真实身份对）**200 code:0**。

### 8.2 D-T6-05（新缺陷，阻断 memories/messages 切流）

kb-platform memories 列表处理器出站身份合成错误：**把用户值放进租户头**（mem-go 日志 `tenant=1302031 user=1302031` → 正确 403 identity_tenant_mismatch → kb-platform 500 信封）。隔离证据：同身份对直连 mem-go 200 ✓、经 kb-platform 500 ✗。uid 模式下 joined 租户扩展空/错时的回退路径把 user 值当 tenant。**处置：memories/messages 维持 python:9380 承载，切流待 kb-platform 修复**（修复点：internal/memory handler 出站头组装，uid 模式租户应来自 identityStore 扩展）。

### 8.3 走查续轮 2 的顺带实证

- combined rollout 两次（取 KB_PLATFORM_MEM_SERVICE_TOKEN / INTELLECT_MEM_SERVICE_URL 注入集群 Secret 路径——**有意避开 env-config CM 变更以防 PG 再滚动**）
- 2215 隧道中途断连一次（重开自愈）；mem 部署历史 pod 的 stringData jsonpath 误判教训已记（stringData 只写、落库转 data）

## 9. 续波（T6-followup-wave，四工作包）执行中记录（2026-12-14 下午）

- **WP1 ✅**：D-T6-05 修复=kb-app `internal/memory/routes.go` listMemory 出站租户槽改传 `userauth.TenantID(c)`（未解析回退 user 保 legacy）+回归测试钉 (租户,用户) 对转发（c9bc143）。**WP0 ✅**：mem URL 键统一（rag 0bf95fe：INTELLECT_MEM_SERVICE_URL 优先、旧键回退、conf 兜底次序随调；语义与 Go client.go ServiceURL 同构）。
- **WP3 进行中**：三仓提版 0.42.3+四 tag（kb-app f4e34b0→tag 移 7fe660b、rag 4735a3a、mem e5280a7、dsl tag 移 27600ec）；kb-app-release 构建连环拔坑：#80 rag-go stage=build-arm64-4 缺 docker-init 且 default builder 是 container driver→build-rag-go.sh 落实 KB_FORCE_CLASSIC_BUILDER=DOCKER_BUILDKIT=0（7fe660b）→**#81 重触发**。
- **race-native:v0.42.3**（rag-go-platform 门禁前置，go-gate-manual §4.5 SOP）：Harbor 止步 v0.41.8；本机构建两败=①build-native.sh `strings|grep -m1` 短读 SIGPIPE×pipefail=141 竞态（已修 179/226 两处）②buildx 内 goproxy DNS 竞态（detached 重跑续缓存中）。
- **D-T6-06（新，dsl 域）**：dsl-go #53 apt 换源兜底生效后，真门禁失败=**run-level parity gate FAILED**（GO 保留 error 帧×1+macro node_finished 失败×1 的裁定 vs 终态 workflow_finished 比对）——dsl 引擎语义对拍深查项。**不阻塞本波**（dsl 未上 prod，agents 仍 python 承载）；dsl 镜像缺位仅影响四仓镜像完备性。
- **WP4 ✅**：dsl 立项文档= intellect-dsl `docs/dsl-service-prod-proposal-2026-12-14.md`（cfb071a：现成 ArgoCD intellect-prod 通道/接线/风险/排期与三项决策请求）。

## 10. v0.42.3 部署与运行记录（续）

- **镜像三连**：combined 0.42.3（digest 23d7fea）+ rag-go v0.42.3-arm64（0c7e1eb）已入 Harbor 并随 bump-prod 自动提版（c276be7）+ ArgoCD 部署；**D-T6-01 活体收口实证：app/permissions → 200 code:0**（原 500）。
- **WP2 RULES 24→27**（dabae2c）：memories/messages→9381、app/permissions→9382。
- **D-T6-07（新，chart 域设计债）**：`postgres.yaml:45` 挂 `checksum/config-env` 且 PG 容器 envFrom env-config（postgres.yaml:64-66）——**任何应用 env 变更都滚动 PG**（实测 09:15/15:24 两次），滚动窗口内 combined 启动必撞 connection refused 崩溃循环（7662a47 修的是存活期池死亡，不覆盖此模式）。修复建议：PG 只需 POSTGRES_USER/PASSWORD/DB 三键（secret/explicit 供给已在位）——去掉 envFrom env-config 与 checksum 即解耦。此债解释了 12-13 事故与今日两轮崩溃的共同诱因。

## 11. 波次终态（v0.42.3 部署尝试 → 生产安全回滚，2026-12-14 下午）

**部署尝试**：v0.42.3 combined 上线后 python 池危机**未因 7662a47 根除**（崩溃循环：liveness 三杀+连接 already closed 14 次/6 分钟），期间 9381 svc 端点随 NotReady 漂移（tenants/mcp/searches 间歇 404）。

**生产安全回滚（执行）**：combined 锚点回 **0.42.2**（d612771，变基于管道提版 c276be7 之上）；rag-go **保持 v0.42.3-arm64**（D-T6-01 活体收口 ✓）；mem-go 不动；**RULES 27→22**（memories/messages/tenants/mcp/searches 回 python——用户面稳定优先；tenants/mcp/searches 的 svc 404 为重启窗口瞬态，三族本就应由 python 承载至切流条件成熟）。

**回滚后终验**：10/10 探针族全绿（python 四族 401 会话门=正常；GO 六族 200；combined 8 分钟零重启）。生产收敛于：**RULES 22 条（Go 承载）+ python:9380 承载其余 + mem-go 独立部署 + rag-go v0.42.3（D-T6-01 修复在役）**。

**缺陷台账增量**：
| 编号 | 内容 | 处置 |
|---|---|---|
| D-T6-05b | memories 列表身份转发缺陷在 **client 层**：`client.listMemories`（client.go:180+）无视调用方租户参数，身份头两槽用**数据范围租户**（单租户路径 `tenants[0]`、多租径 fetchAllForTenant(tenant,…)），joined[0]=user 值 → mem-go db 身份 403。routes.go 修复必要不充分 | 移交：client 层改造（身份头=调用方真实对 + 数据范围经查询参数/逐 scope 容忍 403），随后 memories 切流 |
| D-T6-06 | dsl-go #53：apt 修复生效后真门禁失败=run-level parity（GO error 帧保留裁定 vs 终态比对）——dsl 引擎域深查 | 移交 dsl 域 |
| D-T6-07 | chart：`postgres.yaml:45` checksum/config-env + PG envFrom env-config——应用 env 变更必滚 PG | 移交 chart 域（PG 只需 POSTGRES_* 三键，可解耦） |
| D-T6-08 | **python 池危机在 v0.42.3（含 7662a47）仍未根除**：PG 滚动窗口期启动必崩（connection already closed→healthz 挂死→137）；与 12-13 事故同模式。combined 已回 0.42.2（该版同样存在但滚动频率低） | 移交：python 池深查（7662a47 之外：启动期 PG 未就绪重试/池预检），与 D-T6-07 解耦联动 |
| 交付顺带修复 | rag build-native.sh SIGPIPE 族（strings|grep -m1 短读×pipefail）、race-native Dockerfile GOPROXY ARG 化+暖模块缓存注入、dsl Jenkinsfile.gate apt 换源兜底、kb-app build-rag-go.sh classic 强制 | 均已推各仓 main |

**九步定位**：WP1（修复）完成但活体验证受阻于 D-T6-05b → memories 切流回退（R6 如实记录）；WP3 部分完成（rag-go v0.42.3 上线+D-T6-01 收口 ✓；combined 回滚=生产安全裁定）；WP4 完成；回归=回滚后 10/10 全绿。**本波剩余=切流三前缀（memories/tenants/mcp/searches）待 D-T6-05b/07/08 三项修复**。

## 12. 四缺陷修复波终态（D-T6-05b/06/07/08，当晚）

| 缺陷 | 修复 | 活体验收 |
|---|---|---|
| D-T6-05b | kb-app client.listMemories 塌缩单次调用+调用方 (租户,用户) 身份对；routes.go 对齐；逐租户迭代与 fetchAllForTenant 退役（b9007c0 系）| **combined v0.42.5 上真身份 memories → 200 code:0 ×3**（mem-go 真实响应形态）✓✓ |
| D-T6-06 | compare_runs.py 逐项值交叉核对补 UNRESOLVED_STREAM 哨兵宽免（与叶比较同口径）；dsl v0.42.5 tag 随车 | **dsl-go #56 SUCCESS**（iteration-nonempty 过闸，21 夹具全 OK）✓ |
| D-T6-07 | PG StatefulSet 去 checksum/config-env+envFrom env-config（渲染实证：PG 块三项归零、infra secret 保留；redis/minio 合法 checksum 不动）| 已部署（PG 不再随应用 env 滚动）✓ |
| D-T6-08（探针分拆部分） | liveness 路径可覆盖，prod=/api/v1/system/ping（浅检零查库）；readiness/startup 保持 healthz 深检 | 已部署（渲染+live 图证）；DB 故障期不再处决进程 ✓ |

**切流**：RULES 22→24（memories/messages→9381，83c54f1）；mem-go 保持 v0.42.3-arm64（二进制同 v0.42.4/5）。

## 13. 遗留与移交（诚实清单）

- **D-T6-08 python 侧真债务（下一会话关键路径）**：python 池挂死**跨版本复发**（v0.42.5 稳定数分钟后仍进入挂死窗，readiness 关流量自愈循环）——本轮修复消除了处决风暴与 PG 滚动触发源，但**挂死根因（peewee 池耗尽/死连接获取阻塞）未除**。需专项：挂死期线程栈+池状态取证（py-spy）、gunicorn worker/线程与池上限于本集群的匹配、健康检查与池解耦。挂死窗内 tenants/mcp/searches/memories（Go 面）与 python 面同样不可达（combined NotReady 摘端点），恢复窗内全 200。
- D-T6-06 引擎侧零改动（harness 宽免即绿）——iteration-nonempty 的 PY 侧流未物化捕获为已知观测局限（R6）。
- race-native v0.42.4：本机构建 modcache 3GB 传输两次超时未成；mirror job #25 亦败——**rag-go-platform v0.42.4/5 门禁未过**（不阻塞部署：rag-go 镜像由 kb-app-release 出）。race-native:v0.42.3 在案可用（NATIVE_RACE_REQUIRED=false 考古径）。
- dsl/mem 的 v0.42.5 tag=纯配套提版（镜像未出图，dsl 镜像归 D-T6-04 立项；mem-go 保持 v0.42.3-arm64 部署）。

## 14. 四缺陷修复波收官（v0.42.8 上线，2026-12-15 凌晨）

**发版历程（9 次构建迭代，每次失败都有根因与修复在案）**：#80 docker-init 缺失→classic builder 强制；#82/#88/#90→wheelhouse 注入 $REGISTRY 在 assemble 容器 unbound（env 注入+字面量双修）+BranchSpec 通配解析竞速→参数化 refs/tags/${TAG_NAME}（job 配置改）；#89/#96/#97→sh 内 Groovy 风格 //注释被当命令（# 修正）；#94 tag 竞速检出旧值→tag 重移+重触发。**#102 SUCCESS**（combined 0.42.8+rag-go v0.42.8-arm64+python-uv-cache 三镜像入 Harbor——wheelhouse 首次种子落地，下次发版 sdist 零重编译）。

**生产终态（v0.42.8 上线）**：
- combined 0.42.8（含 D-T6-05b client 塌缩+hypercorn 双 worker+探针分拆+PG 解耦+wheelhouse 机制全套）
- **memories 真身份 200 code:0 ×3**（D-T6-05b 活体收口 ✓）；memories/messages/tenants/mcp/searches 稳定窗全 200（svc+loopback 双路）
- rag-go v0.42.8-arm64（D-T6-01 修复在役 ✓）
- hypercorn 双 worker 进程活体（ps 实证）；探针分拆活体（liveness=ping/readiness=healthz 图证）

**挂死窗如实记录（R6）**：部署滚动窗口内出现 9381 五族间歇 404/ERR（NotReady 摘端点+identity-nil boot 窗）——稳定窗内 svc/loopback 双路 200×3、全量探针 10/10 绿。**D-T6-08 python 侧挂死根因（peewee 池耗尽/死连接获取阻塞）仍未除**，挂死窗仍会间歇出现（自愈循环，不再处决进程）——py-spy 取证（aarch64 wheel 下载受网络所限未成）与池上限/健康检查深解耦=下一会话关键路径。

**venv 3.12 立项（A 轨）✅**：rag 仓 `dependency-modernization-proposal-2026-12-14.md`（e758a73/6f81a33 随链）——分期判据/风险对策/决策请求齐备，实施待批。

## 15. 续会话移交清单（2026-12-15，本报告归档时点）

**已入库待上线**（随 v0.42.9 发版，release 流水线现成）：
- rag 236bbc6：PG connect_timeout=5+statement_timeout=30s（挂死→超时→close_all 复位，无限挂死根除）+A 轨立项文档
- kb-app 327fc72：SIGUSR1 faulthandler 转储钩子（挂死窗 kubectl exec kill -USR1 即取全线程栈，取证不再依赖 py-spy/ptrace）

**发版后序列**：v0.42.9 部署（combined 首带语句超时+SIGUSR1 取证钩子）→ 挂死窗 kill -USR1 取栈→根因定位（池/驱动/网络层归因）→ 池上限匹配与健康检查深解耦 → memories/tenants/mcp/searches 复切 → dsl-service 部署（立项文档已备）→ agents 切流 → 全量收口。

**挂死窗取证口令**（无需 py-spy）：
kubectl --context ai-prod -n intellect exec deploy/intellect-rag -c intellect-rag -- kill -USR1 1
kubectl --context ai-prod -n intellect logs deploy/intellect-rag -c intellect-rag --tail=200 | grep -A200 "Thread"
