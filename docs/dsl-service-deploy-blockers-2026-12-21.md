# dsl-service 生产部署（D-T6-04）阻塞项分析与解决方案（2026-12-21）

> 全部结论带产线/代码实证锚点。生产基线（12-20 wust-b 实测）：dsl-service pod 不存在；
> kb-platform 容器 env `DSL_BACKEND=local`、无 DSL_SERVICE_URL；agentui prod RULES 无
> agents/agentbots 前缀（r32 回滚 python 后未恢复）；镜像链=dsl 仓提版线 v0.42.16-arm64
> （bb2df8b 合流）+Jenkinsfile.release 已有「dsl-service 镜像」stage。

## 0. 部署它解决什么（价值锚点）

| 消费面 | 现状 | 部署后 |
|---|---|---|
| kb-platform agentflow **执行类端点**（execution/component-debug/dsl-meta/reset/test-db） | **死的**——`dslClient.configured()==false`（agentbot_routes.go:110 守卫，DSL_SERVICE_URL 未配） | DSL_BACKEND=remote 一翻即活 |
| agents/agentbots 独立前缀 | prod RULES 无条目（BFF 默认路径接） | RULES 补条目→kb-platform 9381（自持 agentflow 面） |
| dataflow 产品化（#9 方案 A） | 无执行面 | P1 execute 端点随本部署落地（设计已定稿 a8d404d9） |
| python 面替代 | dsl python 已退役 149→27 | Go 单执行面闭环 |

## 1. 阻塞项 × 解决方案

### B-1（P0）部署资产缺失——chart 无 workload
**事实**：kb-app helm/templates 无 dsl-service 任何模板；values-aiwust 仅有一行注释
（L55「本集群未部署 dsl-service」）；dsl 仓 deploy/k8s 只有 sandbox-executor-manager/sync-runner。
**解法**：kb-app chart 新增 `dsl-service.yaml` workload+Service+NP+probes（照 rag-go.yaml
双 workload 先例：Deployment replicas 1+Recreate、tcp/http 探针打 ：8099、
`checksum/rag-go-env-values` 族注记防 D-PCP-21 重演）；values 增 `dslService:` 块
（enabled/tag/envFromSecretRefs/env）。ArgoCD 纳管=入 chart 即自动渲染，无需新 Application。

### B-2（P0）boot env 全套 provision（实测 30+ 键）
**事实**：boot 层环境需求（grep 实证）：`DSL_RAG_DSN`（rag PG intellect_rag）、
`DSL_REDIS_URL`/`DSL_REAL_REDIS`、`DSL_RAG_ENGINE`+`DSL_RAG_INFINITY_URI/DB/PG_PORT`
或 `DSL_RAG_ES_*`（canvas 检索组件直连 doc engine）、`DSL_MINIO_*`/`DSL_REAL_MINIO`、
`DSL_RAG_EMBEDDING_ENDPOINT/MODEL/API_KEY`+`RERANK_*`、`DSL_AUTH_TOKEN`+
`DSL_JWT_HMAC_SECRET`（kb-platform dslClient 的 DslAuthToken 对端）、
`KB_IDENTITY_MODE=uid`（四服务同值硬约束）、`DSL_LLM_MODE`/`RAG_LIVE`/`KG_CHAT_LIVE*`/
`SANDBOX_PROVIDER_TYPE`/`MCP`/`DOCMETA_LIVE`/`DSL_METADATA_STRICT`/`DSL_CONF_DIR`/
`RAGFLOW_CONF_DIR`/`PROBE_ES_*`。
**解法**：三 Secret 先例照抄——`dsl-service-env`（chart 渲染非敏感键）+集群预置
`dsl-service-secrets`（token/hmac/minio/es 口令）+复用 `intellect-rag-rag-go-worker-db`
同源 DSN Secret；provision 脚本对齐 rag-go runbook §2.0 preflight 先例；**LLM/嵌入通道
键值与 kb-platform/rag-go 三端同源对齐**（GPUStack base_url/模型名口径，防 D-PYF-09 类漂移）。

### B-3（P1）消费面接线与切流顺序
**事实**：三路消费方就绪度不同——①kb-platform agentflow：代码全备（RegisterRoutes/
CanvasRoutes/ExecutionRoutes/AgentBotRoutes + dslClient configured 守卫），只差 env；
②BFF/RULES：prod 无 agents/agentbots 条目；③rag-worker dataflow leg：设计已定稿未实施。
**解法（切流三步，每步可独立回滚）**：
1. **零流量部署**（B-1/B-2 落地，探针绿，无人调用）；
2. **kb-platform 切 remote**：`DSL_BACKEND=remote`+`KB_PLATFORM_DSL_SERVICE_URL`——
   agentflow 执行类端点激活；切流前置回归=canvas CRUD（本地库不变）+执行五类端点矩阵
   （SSE 流式/非流式双路径）+一条真实模板画布全链；回滚=改回 local（无损）；
3. **RULES 补 agents/agentbots→9381**（BFF 侧 `/agents/*` 有自有 bff-agents 面，切前先
   盘点 BFF agents 后端目标—— applications 模块走网关的会话面与本切流正交，勿混淆）。

### B-4（P1）身份与安全面
**事实/解法**：服务间鉴权=共享 `DSL_AUTH_TOKEN`（kb-platform↔dsl-service，config 已有
DslAuthToken 通道）——先不引 uid 断言（rag-go 的 aud 收口先例可后置）；KB_IDENTITY_MODE=uid
仅作租户语义一致性；NP 白名单=入向（kb-platform/combined→dsl-service:8099）+出向
（dsl-service→rag PG/redis/infinity/minio/gpustack）；SANDBOX_PROVIDER_TYPE=P1 阶段
不开 sandbox（chat 代码执行组件非首用场景），executor_manager 部署件已备（dsl deploy/k8s）
后置；`DSL_METADATA_STRICT`/`DOCMETA_LIVE` 按生产语义开档（对齐 kb-platform 的 D-PYF-16
教训=禁占位数据）。

### B-5（P2）发版链与版本
**事实**：镜像生产链就绪（dsl 提版线 v0.42.16-arm64；Jenkinsfile.release dsl-service stage
在册；dsl bb2df8b 提版合流）。
**解法**：v0.42.17 列车窗口随车出图（F-DR-08 已修 build-native tar 权限，rag-go 段先验）；
ArgoCD sync 后**从部署产物反查**（pod image digest+`/healthz`+agentflow 端点探针）确认新代码
生效——勿只看构建日志。

### B-6（P2）验收与回滚口径
- 健康：startup/readiness 打 /healthz（boot 自检全绿=env 契约 fail-fast 的天然断言）
- 功能验收：①canvas CRUD 不回归（kb-platform 本地库）②执行五类端点 200 ③模板画布全链
  （含一个带检索组件的）④worker dataflow leg 不在本批（保持 URL 空=F-D1 语义）
- 回滚：values `dslService.enabled=false`+kb-platform 改回 local——两键，ArgoCD sync 即回

## 2. 里程碑排序（依赖即顺序）

```
P0 B-1 chart 资产 + B-2 env provision    → 零流量部署，探针绿
P1 B-4 身份/NP 最小集                    → 安全边界闭合
P1 B-3.2 kb-platform 切 remote          → agentflow 执行面激活（真实价值点）
P2 B-3.3 RULES 补条目                    → agents/agentbots 前缀贯通
P2 B-5/6 发版验收                        → v0.42.17 窗口
P3 dataflow leg（已定稿 a8d404d9）       → RAG_GO_DATAFLOW_RUNNER_URL 翻转
```

## 3. 明确不是阻塞的（易误判项）

- ~~镜像缺失~~：v0.42.16-arm64 提版线已产+发版 stage 在册
- ~~python 依赖~~：dsl python 面已退役 149→27（executor_manager 为独立部署件，非首用）
- ~~canvas 数据迁移~~：user_canvas 同库（intellect_rag）共享读取，无迁移
- ~~RULES 大改~~：仅补 agents/agentbots 两条（kb-platform 自持面）
- ~~分块/词典束~~：chat 画布不消费分块链（那是摄取面=rag-go 已闭环）
