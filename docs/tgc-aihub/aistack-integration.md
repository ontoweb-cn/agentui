# tgc-aihub × intellect-aistack 模型管理集成方案

> 需求背景：《3.9软件开发（AI中台）-自评.xlsx》模型管理域（我的模型 #80-105、模型中心 #213-229、微调 #106-114、评估 #115-123）。
> 仓库参考（只读快照，勿改动；2026-12-01 已移至项目同级）：`~/workspace/intellect-aistack`（后端，223M）、`~/workspace/intellect-aistack-ui`（前端，54M）。
> 状态：**BFF 代理管道已实施（缺省关闭）**；页面集成属 P2。

## 1. AIStack 是什么（探索结论，2026-12-01）

- **GPUStack 开源版内部 fork**（内部品牌 "AIStack"，基线 v2.3.0rc2+1 → 合并上游 v2.3.1rc1，自有版本线 v2.3.2-rcX 已发 rc50）。生产部署 `https://ai.wust.edu.cn/aistack`（子路径 BASE_PATH=/aistack/），镜像 `hub.wust.edu.cn/intellect/aistack`。
- 技术栈：Python 3.11 + FastAPI + SQLModel/Alembic + PostgreSQL（可选 openGauss/MySQL/OceanBase）；推理流量走 **Higress AI 网关**；server（API+调度）+ worker（GPU 推理，支持 nvidia/ascend/amd 等八厂商）。
- 自研增量走 open-core 插件：intellect-auth(HIEDU) 组织同步插件、Redis HA 协调器、org-governance（配额/预算/Key 策略）、Mooncake KV cache。**上游零改动原则**（docs/ha-coordinator-design.md §13 D8）。
- **API 面**：管理面统一 `/v2`（挂 base_path 下），推理面 `/v1`（OpenAI 兼容，别名 `/v1-openai`）；Swagger 在 `{base}/docs`（`GPUSTACK_EXTENDED_API_DOCS=1` 可看扩展 API schema）。
- **没有的能力**（重要）：模型微调/LoRA 训练流水线 ❌、模型质量评测（MMLU 类）❌、数据集管理 ❌、多人标注 ❌。`/v2/model-evaluations` 是**部署前兼容性/显存预检**；`/v2/benchmarks` 是**性能压测**（guidellm 吞吐/延迟/SLO）——都不是需求表的「模型评估」。训练/标注域仍归 tgc-aihub-backend（P2b/P3），训练算力可租 aistack `/v2/gpu-instances`（SSH GPU 实例）。

## 2. 能力映射（需求功能点 → AIStack 端点）

| 需求域 | 功能点（序号） | AIStack 端点 | 备注 |
|---|---|---|---|
| 模型清单/详情/参数 | #80-89、#213-221 | `GET /v2/models`、`/v2/models/{id}`、`/v2/my-models`（个人视角） | Model=一次部署；类别 llm/embedding/reranker/image/stt/tts/decision |
| 模型目录（新建来源） | #97-98 | `GET /v2/model-sets`(+`/{id}/specs`)、`/v2/draft-models`、`/v2/inference-backends`、`/v2/pd-modes` | HF 自动切 ModelScope（内网探测） |
| 部署（含工程创建/上传/启动） | #99-101、#109-110 | `POST/PUT /v2/models`（SourceEnum: huggingface/model_scope/local_path；replicas、调度、PD 分离、定时扩缩容）；`POST /v2/models/spanning-roles`（跨机预检） | 「khan git 工程」语义不存在，以目录部署+YAML 导入（前端有 import-yaml-modal）替代 |
| 模型文件 | #94、#222 | `/v2/model-files` CRUD（状态机 DOWNLOADING/…） | |
| 上架/下架/可见性 | #84-85、#215 | `/v2/model-routes` CRUD + `/{id}/access`（AccessPolicy: public/authed/allowed_principals）+ `/v2/model-route-targets`（目标/权重） | 发布=建 Route+Target active；下架=Target unavailable |
| 发布记录/回滚 | #95-96、#223 | `GET /v2/models/{id}/revisions` + `rollback`/`rollback-preview` | 部署配置版本化 |
| 实例/日志/监控 | #90、#224 | `/v2/model-instances`(+`/{id}/logs`、`/dashboard`)、`/v2/models/{id}/metrics`、`/v2/usage`（网关计量） | 访问日志=usage+instance logs 组合 |
| 外部模型接入 | #102、#104 | `/v2/model-providers` CRUD + `/get-models`（30+ provider：openai/claude/qwen/doubao/deepseek…） | |
| 模型调试 | #105 | `POST /v2/model-providers/{id}/test-model`（+`test-decision-model`） | |
| 接口文档/调用示例 | #91-93、#220、#225 | 推理面 `/v1/*`（OpenAI 兼容）+ 前端 `api-access-info.tsx` 生成样例 | |
| 模型体验 Playground | #218、#226-229 | `/v1/chat/completions`（SSE 流式，stream_options.include_usage；reasoning_content=`<think>`） | UI 参考见 §4 |
| 部署前预检 | —（附加能力） | `POST /v2/model-evaluations` | GPU 显存/后端兼容性 |
| 性能压测 | —（附加能力，参考） | `/v2/benchmarks` + `/v2/benchmark-profiles/default-config`（guidellm） | 需求「模型评估」的质量评测部分 P3 自建时可并入此形态 |
| 微调 #106-114 / 质量评估 #115-123 | — | **AIStack 无此能力** → 训练执行底座已拍板=intellect-aidevops（Cube Studio fork）Pipeline/NNI/任务模板，tgc-aihub-backend 仅做门户侧任务聚合；备选算力=`POST /v2/gpu-instances` | G1 改判（2026-12-01 拍板） |
| 数据集 #46-63 / 多人标注 #64-79 | — | 数据集/标注不由 AIStack 承接（数据集=kb-app+aidevops data 域，多人标注=P2b 自建） | 不变 |

## 3. BFF 管道（已实施，缺省关闭）

```
浏览器 /api/bff/aistack/*   （nginx：^~ /api/bff/ → BFF，无新 location）
  → BFF gate（features.aistack=false → 404 fail-closed）
  → authMiddleware + authSession（宿主会话校验）
  → routes/aistack.ts：
      白名单（仅模型管理域）/v2/{models,model-instances,model-sets,model-routes,
        model-route-targets,my-models,model-files,model-providers,draft-models,
        inference-backends,pd-modes,model-evaluations,benchmarks,benchmark-profiles,usage}
      注入 Authorization: Bearer ${AISTACK_API_KEY}（服务账号 Key，BFF 代持）
      注入 X-Request-Id；访问审计行（含租户/用户归因）
      熔断（3 次/30s，按租户）+ 60s 读超时 + 10MB 体积上限
  → ${AISTACK_BASE_URL}/v2/*（baseUrl 可含 base_path，如 https://ai.wust.edu.cn/aistack）
```

env（`bff/.env.example`）：
- `AISTACK_ENABLED=false`（缺省关）
- `AISTACK_BASE_URL`（可含子路径；凭据不得内嵌 URL）
- `AISTACK_API_KEY`（服务账号 API Key；建议在 AIStack 上建专用服务账号、Org OWNER 角色、`allowed_model_names` 不设限）
- `AISTACK_MAX_BODY_BYTES`（缺省 10MB）

**白名单刻意排除**：`/v2/clusters|workers|gpu-devices|gpu-instances|cloud-credentials`（资源/凭证面）、`/v2/users|organizations|auth`（身份面）、`/v2/api-keys`（服务账号 Key 不暴露给前端；用户级 Key 代发属演进路径）。推理面 `/v1` 暂不代理（Playground SSE 通道演进时单独设计，见 §5）。

### 鉴权模型（P2 起点与演进）

| 阶段 | 管理面 /v2 | 推理面 /v1 |
|---|---|---|
| P2 起点（已铺） | 服务账号 Key，BFF 审计归因（X-User-Id 记日志） | 不代理 |
| 演进 A | BFF 代发**每用户 API Key**（`POST /v2/api-keys` + `allowed_model_names` 白名单 + `expires_at`），按 imt 用户映射缓存 | 前端持用户 Key 直连 `/v1`（OpenAI SDK 兼容） |
| 演进 B | — | aihub 的 audience 加入 aistack `idp_inference_audiences`，**intellect-auth IdP token 直通推理面**（aistack 已内置 `gpustack/api/idp_jwt.py` 校验） |

## 4. 前端参考资产（aistack-ui，UmiJS+antd，逻辑可抄 UI 需 shadcn 重写）

**可直接拷贝（纯 TS 零 antd）**：
- `src/utils/fetch-chunk-data.ts` — SSE 流式解析器（BufferManager+throttle+Abort）
- `src/pages/llmodels/apis/index.ts`、`src/pages/playground/apis/index.ts` — **/v2、/v1 端点契约清单**（745 行，建模首选）
- `src/pages/llmodels/constants/backend-parameters/{vllm,sglang,llama,mindie,router}.ts` — 推理参数 schema（可直接转表单 schema）

**逻辑可抄、UI 重写（shadcn/Tailwind）**：
- Playground 对话全链路（P2 模型体验 #226-229 蓝本，约 1500 行核心逻辑）：
  `src/pages/playground/hooks/use-chat-completion.ts`（流式状态机：abort/usage/reasoning）
  + `chat/params-config.ts` + `components/params-fields.tsx`（参数面板字段）
  + `components/multiple-chat/`（多模型对比 + `think-parser.ts`）
  + `view-code/llm.ts`（curl/Python 样例生成）
- 接口文档弹层：`src/pages/llmodels/components/api-access-info.tsx`（endpoint+按类别 API+样例）
- 部署表单字段与联动：`src/pages/llmodels/forms/`（ScrollSpyTabs 五段式；`hooks/use-form-initial-values.ts` 取数逻辑）
- 发布记录：`src/pages/llmodels/components/deployment/revisions/`（历史/对比/回滚预览）
- 实例日志：`src/pages/llmodels/components/view-logs-modal.tsx` + `hooks/use-download-instance-logs.tsx`

**不搬**：core-ui 表格体系（TableProvider/useWatchList 深度绑定）、gpu-service/resources、organizations/sso（学校身份体系，agentui 走 intellect-auth）。

## 5. 与需求分期对照

- **P2（更新后）**：模型中心/我的模型页面对接 `/api/bff/aistack/*`（清单/详情/发布记录/上下架/文件/外部模型/调试/接口文档），Playground 复刻（§4 蓝本）；aistack-ui 生产地址可在门户内先以「AIStack 控制台」外链过渡（`ai.wust.edu.cn/aistack`）。
- **P2b（不变）**：tgc-aihub-backend(Go) 承接多人标注/数据集版本/敏感词/成长记录/组件访问日志；模型域访问日志 #90/#224 改由 aistack `/v2/usage`+instance logs 承载（P2）。
- **P3（更新，2026-12-01 拍板）**：微调/质量评估 AIStack **不提供**——执行底座=intellect-aidevops Pipeline/NNI/任务模板，tgc-aihub-backend 仅做门户侧任务聚合；备选算力=`/v2/gpu-instances`；智能问数（图谱问数口径）/高代码应用照旧。

## 6. 工程注意

1. **base_path**：生产 `/aistack` 子路径部署；BFF `AISTACK_BASE_URL` 带子路径即可，代理拼接 `baseUrl + /v2/...`。
2. **权限分层**：aistack 管理面写操作需 Org OWNER；服务账号必须落在正确租户（一租户一 key 演进）。
3. **OpenAPI**：联调期对 aistack 环境开 `GPUSTACK_EXTENDED_API_DOCS=1`，`{base}/openapi.json` 可生成 client。
4. **fork 升级纪律**：aistack 侧「上游零改动、可同步」——aihub 不要提需求改 aistack 核心；增量走插件（receiver 模式参考 `intellect-gpustack-plugin`）。
5. **计量**：用量真源在 aistack（Higress wasm → `/v2/usage/gateway-metrics`）；BFF 只补门户侧操作审计，勿重复落账。
