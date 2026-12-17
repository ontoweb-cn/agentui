# aistack 模型消费链路分析与收敛决策

- 日期:2026-12-16(2026-12-15 三仓代码分析基础上的决策文档)
- 分析范围:intellect-aistack(GPUStack fork)/ intellect-team(gateway)/ intellect-kb-app + intellect-rag / agentui(BFF)
- 决策状态:**D1(按用户/租户计量审计)= 已拍板必做**;**D2(三套模型体系收敛)= 方案在案待拍板**
- 关联文档:`docs/model-provider-empty-models-fix-design.md`(模型页 401 诚实化)、`gateway-model-mechanism-analysis`(2026-12-12 三套体系初步分析)、aistack 仓 `docs/integrations/inference-apis.md`

---

## 1. 问题

1. 当 intellect-aistack 服务在线时,其提供的模型是否可以直接被 intellect-kb-app、intellect-gateway 使用?
2. 按用户/租户在 aistack 侧计量与审计(2026-12-16 拍板:必做需求)。
3. 三套模型体系(RAG 租户模型 / 网关模型 / llm-proxy)是否借这次收敛为「aistack 单一事实源 + 两消费面自动同步」?网关模型与 llm-proxy 的差别是什么?当 aistack enabled 时,llm-proxy 作用在哪里?

## 2. 总判定

**问题 1 的答案:可以——这不是"待建设能力",而是已经在生产模板与本地实测中运行的配置事实。** 真正需要决策的是治理层:模型目录联动(D2)、计量审计(D1)、端到端身份。三个消费面都没有代码级障碍:

| 消费方 | 判定 | 机制 | 改代码? |
|---|---|---|---|
| **intellect-gateway**(Rust,生产 9091) | ✅ 纯配置即用,**生产 values 已内置** | `deploy/helm/intellect/values-aiwust.yaml:341-355`:`config.model.default→Qwen3-30B-A3B-Instruct-2507, base_url→https://ai.wust.edu.cn/aistack/v1`;key 走 `intellect-secrets.OPENAI_API_KEY`。自定义 base_url 原样保留不被静态 registry 重写(`intellect-llm/src/provider/resolve.rs:269-274`) | 否 |
| **kb-app Python 引擎**(模型调用主体) | ✅ GPUStack 工厂全套原生支持 | `rag/llm/`:GPUStackEmbed(`embedding_model.py:1140`)、GPUStackRerank(`rerank_model.py:519`)、GPUStackCV、seq2txt、OCR;chat 走 LiteLLM `openai/` 前缀(`chat_model.py:2055`)。`conf/service_conf.yaml:29-32` **embedding/rerank 默认已指向生产 aistack**(qwen3-embedding-4b / Qwen3-Reranker-8B) | 否 |
| **kb-app Go(kb-platform)** | ✅ 零 involvement | 全仓无模型出站调用:补全委托 rag-server(`internal/searchapp/completion_rag.go`)、memory 委托 mem-server,`llm_id/rerank_id` 仅透传;Go 只写 tenant 默认模型列 + 只读 `llm` 字典 | 否 |
| **mem-server / qa_http** | ✅ 独立 env 通道 | `MEM_EMBEDDING_SERVICE_URL/MEM_LLM_SERVICE_URL`(+`GPUSTACK_API_KEY` 密钥别名,`scripts/start_mem.py:127-145`);`RAG_EMBEDDING_URL` 默认即 aistack(`api/services/qa_http.py:555-570`) | 否 |

注意两个前提纠偏(与常见认知不同):
- **生产 intellect-gateway 是 Rust 不是 Go**(crate 在 `intellect-team/intellect-gateway/Cargo.toml`);8642 是 Python dev 网关端口,生产 OpenAI 兼容面钉 9091。
- **kb-app 只是交付层**,Python 引擎(rag/deepdoc/工厂目录)在 intellect-rag 仓,以 editable 依赖并入同一 `api` 命名空间(`intellect-kb-app/pyproject.toml:14-15`)。

## 3. aistack 对外能力(消费方视角)

- **推理面**:OpenAI 兼容 `/v1` 全量——`/chat/completions`、`/completions`、`/responses`、`/embeddings`、`/v1/rerank`(Jina 风格)、`/v1/messages`(Anthropic 兼容)、`/v1/models`;另有 `/model/proxy/...`(Generic Proxy 任意协议)。模型类型覆盖 llm/embedding/reranker/TTS/ASR/图像/视频/decision(`gpustack/schemas/models.py:84-99`)。路由注册总装 `gpustack/routes/routes.py:580-600`。
- **模型名 = ModelRoute 路由名**:跨 Org 模型带 `<owner>/<route>` 前缀(`gpustack/schemas/model_routes.py:60-80`)。`GET /v1/models` 只返回**有 RUNNING 实例且调用方有权看到的模型**(`routes/openai.py:107-156`);404=无权限或路由不存在,503=路由在但无运行实例。
- **鉴权双轨**:
  1. 原生 API key:`sk-…`(`gpustack/security.py:25-49`),可带 scope(ALL/INFERENCE/MANAGEMENT)与 `allowed_model_names` 白名单;
  2. **intellect 身份直通(已上线)**:IdP access token(RS256+JWKS,aud 白名单 + scope=`inference:invoke`,`gpustack/api/idp_jwt.py`)与 uid signer 断言(EdDSA,aud=`aistack`)均可直打 `/v1`;生产 overlay 参数见 `deploy/kubernetes/aistack/overlays/kustomization.yaml:54-73`。另有 SSO OIDC 会话(通道三)。
- **插件边界**:`intellect-gpustack-plugin` 只做**身份/组织同步**(hiedu→intellect-auth→aistack 建 User/Org principal),**没有模型目录同步**——"aistack 模型自动出现在 kb/gateway"不存在现成通道。
- **部署**:生产入口 `https://ai.wust.edu.cn/aistack`(GPUSTACK_BASE_PATH 原生前缀挂载,**前缀不可省**);集群内 `http://aistack-server.aistack-system.svc:80`;NodePort 31826;embedded Higress。

## 4. kb-app 侧五条接入通道(全部零代码)

| # | 通道 | 配置 | 出处 |
|---|---|---|---|
| 1 | **模型页面**(租户级,运行时) | 添加 GPUStack provider 实例(base_url+key)→ endpoint 型工厂**动态拉取** aistack 模型列表 → 写 `tenant_model_provider/instance/model` 三表;绑定形如 `{model}@{instance}@{provider}` | `internal/httpapi/providers.go`(R6-G3B3-2 远程列举已补齐);`api/db/joint_services/tenant_model_service.py:181-261` |
| 2 | **启动 provisioning** | env `INTELLECT_TENANT_EMBEDDING_MODEL/_BASE_URL/_API_KEY/_PROVIDER/_INSTANCE`;或共享 `/opt/data/config.yaml` 的 `model.default + custom_providers` → 启动建三表并回填 `tenant.embd_id/llm_id` | `api/adapters/embedding_provisioner.py:27-32`、`api/adapters/llm_provisioner.py:104-178` |
| 3 | **service_conf 默认模型** | `user_default_llm.default_models`(现状 embedding/rerank 已指生产 aistack;api_key 放 gitignored `conf/local.service_conf.yaml`,R6-16) | `conf/service_conf.yaml:25-32`;读取 `common/settings.py:239-306` |
| 4 | **摄取 worker env 覆盖** | `RAG_GO_EMBEDDING_BASE_URL/MODEL/API_KEY/FACTORY`;解析顺序 tenant_llm → provider 表(真相源)→ service_conf → env | `internal/embedding/config.go:204-259` |
| 5 | **mem/qa 独立 env** | `MEM_EMBEDDING_SERVICE_URL` 等;`RAG_EMBEDDING_URL/MODEL/API_KEY` | `helm/values-aiwust.yaml:277-280`、`qa_http.py:555-570` |

**base_url 陷阱(配错即 404,两种工厂规则相反)**:
- GPUStack 工厂:传**不含 `/v1` 的根地址**(客户端 `urljoin(base,"v1")` 自拼),且**尾斜杠敏感**——`https://host/aistack/` → 拼 v1 正确;漏斜杠的 `https://host/aistack` → urljoin 把 `aistack` 替换掉得 `https://host/v1`。Go 侧 `internal/embedding/config.go:104-134` 已立案复刻同一语义。
- OpenAI-API-Compatible:rerank 客户端要求 base_url **以 `/v1` 结尾**(`rerank_model.py:235-242`)。

**其他红线**:换 embedding 模型 = 向量空间不兼容 = **重建知识库重入库**(`deploy/README.rag.md:74`);工厂白名单可被 `ALLOWED_LLM_FACTORIES` 收紧(`api_utils.py:833-840`)。

## 5. 网关模型 vs llm-proxy 辨析(问题三后半)

这是三个**不同层次**的东西,此前分析中曾把 llm-proxy 误列为"第三套模型体系",代码核实后应更正:**llm-proxy 不是模型体系,是模型页面的管理面适配器**。

### 5.1 网关模型(执行面,runtime)

网关自身的模型执行平面,两层 + 一个运行时对象:

| 层 | 内容 | 生效路径 |
|---|---|---|
| **静态层** | `config.yaml` `model` 段(`default/base_url/api_key/api_mode`)+ env 级联(`AGENT_MODEL/AGENT_BASE_URL/OPENAI_BASE_URL/OPENAI_API_KEY`,`intellect-config/src/parts.rs:784-794`) | **所有路径**;`/v1/chat/completions` **只看这一层**(req.model 直接覆盖 cfg.model,`chat.rs:856-858`,不查 DB) |
| **动态层** | Postgres 表 `inference_providers / inference_models / provider_api_keys / inference_fallback_chain`(schema v24),经 Admin API `/v1/admin/providers*` CRUD(`admin_api.rs:76-320`);key AES-256-GCM 落库(主密钥 `INTELLECT_SECRET_KEY`) | `/v1/runs`、session、后台 runner;`provider_registry_mode=hybrid`(默认)时 DB 命中即整组覆盖 config/env,30s 缓存 |
| **credential_pool** | 运行时对象:api_key 按逗号拆多 key 建 least-used 池,401/429 自动轮换(`intellect-llm/src/provider/mod.rs:386-435`) | 作用于最终组装的 ProviderSet |

对客户端的 `GET /v1/models` 是**纯静态目录**(`catalog.rs:16-109`:config 的 model + fallbacks,外加 `text-embedding-3-small`/`rerank-english-v3.0` 两条写死假项),**不做上游动态发现**。唯一向上游拉模型列表的地方是 Admin API 的 `POST /v1/admin/providers/{id}/verify`(真去 `GET {base_url}/models` 探活)。

### 5.2 llm-proxy(管理面,BFF 路由组件)

`agentui/bff/src/routes/llm-proxy.ts`——模型页面通往网关动态层的**管理适配器**:

- 路径改写:`/proxy/v1/providers*` → 网关 `/v1/admin/providers*`;`/proxy/v1/health/keys` → 网关 key 健康摘要。
- 信封归一:网关扁平响应(`{providers:[…]}`)改写成 RAG 形态 `{code:0,data:[…]}` 供前端 hooks 消费;legacy instance 路径(网关无 instances 概念)直接返回空数组。
- 鉴权:**BFF 代持 `API_SERVER_KEY`**(`INTELLECT_LLM_API_KEY || HARNESS_INTELLECT_ENTERPRISE_API_SERVER_KEY`),前端 JWT/cookie 不透传(网关不认识 intellect-rag 签发的 JWT)。
- **挂载条件:`BFF_MODEL_PROVIDER_SOURCE=gateway` 才挂载**(`bff/src/index.ts:288-292`),**默认 `'rag'`= 不挂载**;前端配套的 GatewayProviderPanel(模型页左下网关面板)也只在 `gatewayModelProviders` 特性开启时渲染,避免默认模式下网关语义 CRUD 错打到 RAG 上游(`gateway-provider-panel.tsx:24-29`)。

### 5.3 差别一句话

**网关模型**是"聊天请求真正打到哪个上游"的**执行面事实**(静态 config + 动态 DB);**llm-proxy** 是"运维人员在模型页面上管理这个事实的动态层"的**管理面管道**。llm-proxy 不承载任何推理流量。

### 5.4 当 aistack enabled 时,llm-proxy 作用在哪里?

aistack enabled = 网关上游配置指向 aistack,可以走两条腿:
- **静态腿**:config.yaml `model.base_url→aistack`(生产现状,values 已内置)。这条腿 llm-proxy **完全管不到**——它只改 DB registry,不碰 config.yaml/PVC。
- **动态腿**:在 DB registry 里登记 aistack 为 provider(`POST /v1/admin/providers`,id 如 `aistack`,base_url=`https://ai.wust.edu.cn/aistack/v1`)→ `PUT /{id}/key`(加密入库)→ 登记模型 + `verify` 探活。**llm-proxy + GatewayProviderPanel 就是这条腿的 UI**:不开 llm-proxy 时,动态腿只能 curl Admin API;开了之后(且 hybrid 模式)`/v1/runs`/session 路径零重启生效。

所以:**aistack enabled 时 llm-proxy 的作用 = 给网关动态层(provider registry)提供页面化管理通道,主要价值是"加模型/换 key 免重启";静态腿(chat-completions 直连客户端走的)依旧只归 config.yaml 管。** 若 BFF_MODEL_PROVIDER_SOURCE 保持默认 'rag',llm-proxy 不挂载,模型页面管理的是 RAG 三表,网关侧 aistack 配置对页面完全不可见。

## 6. 缺口与风险(决策真正要面对的)

1. **模型目录不联动**:aistack 上新/下线路由,网关要改 config.yaml 或 Admin API 手工登记,kb 侧要逐租户在模型页手工添加;插件无模型同步。**已有实证**:qwen3.5-0.8b 已录入 aistack 模型目录但无运行实例,chat 返回 503(`values-aiwust.yaml` 2026-11-23 D4 注)——消费方对 aistack 侧状态变化无从感知,只能人工跟进。
2. **共享静态 sk- key**:网关全站聊天、kb 全部 embedding/rerank 共用一把 key → aistack 侧无按用户/按租户计量与审计(aistack 的身份直通通道已上线但无消费方使用)。
3. **网关双轨不一致**:`/v1/chat/completions` 不查 DB registry,页面配的 provider 对直连客户端不生效——排障易踩。
4. **换 embedding = 重入库**:目录可以自动同步,**绑定(租户 embd_id)绝不能自动切换**。
5. **网关 config.yaml 的 PVC 播种机制**:`/opt/data/config.yaml` 只在缺失时播种(`_helpers.tpl:383-413`),改 values 的 `config:` 块不会刷新已存在文件——要么删 PVC 文件重新播种,要么直接改文件再滚 Pod;checksum 注解只触发滚动。

## 7. 决策与方案

### 7.1 D1(已拍板 2026-12-16):按用户/租户在 aistack 侧计量与审计 = 必做

需求含义:aistack 侧能看到"哪个用户/哪个租户消耗了多少 token/调用次数",并能出审计报表;不再是一把共享 key 打天下。

实施要点。**先说一个利好**:aistack 侧计量基础设施已存在——`metered_usage` 表(小时级 rollup,(meter_key, resource_id, bucket_start, sku) 自然键)采用**三主体模型**(owner/tenant subjects + creator,`gpustack/schemas/metered_usage.py:148+`,镜像 model_usages)。即 aistack 侧"按主体记账"的能力是现成的,**D1 的真实缺口在消费方身份传播,不在 aistack 侧能力**。按腿拆分:

**D1a 聊天腿(WebUI→aistack,按用户)——有实现、待灰度**:
- 机制归因(**2026-12-16 评审勘误:是 WebUI 功能,不是网关功能**):`members.oauth.inference.identity_mode` 由 **intellect-webui** 消费(`intellect-webui/api/members.py:3858` 读配置、`api/streaming.py:3615` 注入、`tests/test_member_inference_identity.py` 测试在案)——设计见 `intellect-team/docs/plans/2026-11-25-webui-inference-identity-design.md`(方案 A:BFF/服务端持有 refresh_token,令牌不出服务端)。
- 三档语义:off=共用静态 OPENAI_API_KEY(生产现值);token=有用户令牌则注入否则回退共享 key+warning;require=强制用户令牌。注入落点:agent 子进程 `AGENT_API_KEY` env / 网关 session create params 的 `api_key` 覆盖(`agent_api.rs:541-578`,≥20 字符校验)→ 网关按会话级 override 调上游 → aistack 按用户 token `sub` 记账。
- 前置校验(设计文档 §4 C1-C4,未验证,失败即 401),**可执行校验规程**(拿一次真实 OIDC 登录的 access_token 后):
  - C1:`jq 'has("refresh_token")'` 看 token 响应——无则 1h 后断链,需 auth 管理端给 `ia-intellect-team` 开 refresh_token grant;
  - C2:`jq -R 'split(".")|.[1]|@base64d|fromjson|{aud,scope,sub}'` 解 payload——aud 须 ∈ 生产 overlay `GPUSTACK_IDP_INFERENCE_AUDIENCES`(现值 `ia-intellect-cli`/`f42c9d8c9edd28818e8a`),不在则加 aud;
  - C3:同一 sub 在 aistack principals 须存在且 `source='OIDC'`(SSO 登录过即有;查 aistack 管理面 principals);
  - C4:payload `scope` 须含 `inference:invoke`(authorize URL 已带,验签发侧)。
  四项全绿后才允许把 `identity_mode` 从 off 推到 token(灰度,回退=拨回 off)。
- 非目标澄清:uid 断言通道(aud=aistack)是 BFF/CLI 侧的等价通道,与 WebUI refresh-token 链路二选一或并存。

**D1b 知识库腿(kb→aistack,按租户)——纯运维+发放脚本**:
- **每租户一把 aistack API key**(**评审修正:普通 aistack service user 即可承载,不依赖 Org principal**——key 属主 principal 决定记账归属;Org principal 只有在 `GPUSTACK_INTELLECT_ENABLED` 启用后才存在,生产 overlay 当前仍注释,它影响的是**组织级报表/组织级停用**的精细度,不是 key 可行性):kb 侧 `tenant_model_instance.api_key` 按行存储,为每个租户建 provider instance 行并写入该租户的 key。
- **发放 runbook(端点已核实,可脚本化)**:
  1. aistack 建租户服务身份:`POST /v2/users`(body `{"username": "svc-kb-<tenant>", "is_active": true}`,source 缺省 Local 时必须带 password;非 Local source 禁止 password——见 `gpustack/routes/users.py:149-175`);
  2. 以该身份(或 admin Org act-as)铸 key:`POST /v2/api-keys`(body `{"name": "kb-<tenant>"}`,可选 scope/`allowed_model_names` 限定 embedding/rerank 模型白名单)——**key 的 `owner_principal_id` 钉在铸 key 时的 principal 上**(Org act-as→Org,个人→USER,`routes/api_keys.py:174-200`),这就是记账归属;
  3. kb 侧建实例行:经模型页 API `POST /api/v1/providers`(首次)→ `POST /api/v1/providers/{name}/instances`(base_url=`https://ai.wust.edu.cn/aistack/` **含尾斜杠**)→ `POST /api/v1/providers/{p}/instances/{i}/models`(qwen3-embedding-4b / Qwen3-Reranker-8B,api_key=该租户 key);调用身份经 BFF 代理(会话)或直连 rag-go 按带身份头(与 `bff/src/routes/proxy.ts` 注入同构);
  4. 绑定(embd_id/model-config)**不在 runbook 内自动做**——D2 红线,由租户/管理员经既有绑定通道人工切换;
  5. 验收:以租户身份调一次 embedding,在 aistack metered_usage 按 principal 查到该租户的行。
- **计量旁路收口(已落码,2026-12-16 评审整改)**:`internal/embedding/config.go` 新增 `RAG_GO_EMBEDDING_FALLBACK_TENANTS` 门控——设置后,不在白名单的租户无自有凭证时**响亮失败**(不再静默骑共享 key);未设置保持现行为;空租户(系统级任务)豁免。默认零行为变化,D1b 上线时由部署侧设置。测试:`config_test.go` 四例(拒绝/放行/空租户豁免/不影响已供给行)。
- M2M 服务身份作为服务级补充(摄取 worker 整体身份),与每租户 key 正交。

**计量面**:aistack 用量已有导出物(`intellect-team/docs/2026-11-20-gpustack-export/usage_by_model.json`)与 metered_usage 模型;D1 落地后按 principal/org 维度出报表(agentui BFF aistack 代理已按角色分档 Key、`X-Aihub-User` 记审计头)。**轮转与泄漏半径**:D1 完成后静态共享 key 降级为应急逃生;轮转走 aistack API key 生命周期(过期/吊销)。

### 7.2 D2(待拍板):三套体系收敛为「aistack 单一事实源 + 两消费面自动同步」

**目标架构**:

```
                    aistack ModelRoute 目录(单一事实源)
                            │  /v2/model-routes(Admin,只读消费)
                            ▼
                   ┌─ model-catalog-syncer ─┐
                   │  reconcile(幂等,diff)  │
                   └───┬───────────────┬────┘
          写网关动态层  │               │  写 kb 租户目录
   POST/PUT /v1/admin/providers   tenant_model_provider/instance/model
   (inference_providers/models)   (按租户可见性策略)
                   │                    │
            /v1/runs·session      模型页面(可选模型/添加)
            (hybrid 即时生效)      Python 引擎运行时解析
```

**同步器设计要点**:
- 数据流单向:aistack → 两消费面;消费面手工新增的本地 provider(如公网 OpenAI)不回写、标记 `source=manual` 防误删。
- **同步目录 ≠ 同步绑定**:只同步"有哪些模型可用"(provider/model 行);**租户默认绑定(tenant.embd_id/llm_id、任务级 llm_id)永远由人/策略决定**——红线是 embedding 换模型须重入库,自动切绑等于数据损坏。
- 网关侧:reconcile `inference_providers/inference_models`,key 走 `PUT /{id}/key`(AES-GCM);hybrid 模式下 `/v1/runs` 零重启生效;**不动 config.yaml 静态层**(chat-completions 直连腿保持显式配置,避免"页面改了但聊天没变"的错位)。
- kb 侧:按租户可见性策略写三表;模型页面的 GPUStack 实例可保留为"手工补录"通道,与同步器以 `(provider_name, instance_name)` 幂等对齐。
- 宿主与凭据:建议常驻服务(复用 connector-sync 的部署形态)或 ArgoCD 周期任务;aistack Admin key 由 agentui vault/secrets 代持,最小 scope(MANAGEMENT 只读 + 目录读)。

**评审补充设计要求(2026-12-16 评审轮,缺即为缺陷)**:
1. **Delete 语义分级**:aistack 路由下线 ≠ 删消费面行。网关侧删 registry 行安全(hybrid 回落静态层);kb 侧删 model 行**必须先查引用**(dataset/kb/task 的复合 ID 仍指向该行即拒绝删除,标 `deprecated` 只下架可见性)。目录同步永远不触发引用级删除。
2. **Ready 状态过滤**:`/v2/model-routes` 含未就绪路由;同步器按 `ready_targets>0` 区分 `available/standby`,避免页面出现必然 503 的模型(qwen3.5-0.8b 即现成反例)。
3. **手工覆盖冲突规则**:kb 行的 `status`(Active/Inactive 开关)与网关侧人工编辑字段属 operator 意图,同步器 reconcile **不得回写覆盖**;冲突以 `source=sync` 字段圈定可覆盖面。
4. **Key 轮转传播**:aistack key 轮转后,同步器需向网关 `PUT /{id}/key` 与 kb instance 行传播新 key——key 属敏感写,须审计且失败可重试;或明确 key 不入同步范围、走 D1b 发放链。
5. **名称映射**:跨 Org 路由名 `owner/route` 前缀与 kb 复合 ID `{model}@{instance}@{provider}` 并存,需白名单字符集校验(名字含 `@`/空白即拒同步),防解析歧义。
6. **UI 降级显式化**:若走"页面切 gateway 源"(`BFF_MODEL_PROVIDER_SOURCE=gateway`),网关无实例概念(llm-proxy 已把 instance 路径桩成空数组)——模型页的实例级 UI(设置齿轮/按实例模型列表/状态开关)无处安放,属已知 UX 降级,需产品确认而非默默上线。

**迁移步骤**:
1. 盘点:生产网关实况(PVC config.yaml + DB registry)+ kb 三表现状与 aistack 目录做 diff(只读);
2. syncer dry-run 模式上线,输出差异报告,人工确认;
3. 切网关动态层(聊天先切,回退 = 删 DB 行即回落静态层);
4. 切 kb 目录(只新增模型行,**不动任何租户绑定**);
5. 模型页面语义切换(可选):`BFF_MODEL_PROVIDER_SOURCE=gateway` + llm-proxy 挂载,页面从"录入源"转为"网关目录视图 + 可见性管理";
6. D1 完成后,静态共享 key 退役为应急通道。

**风险**:syncer 成为新故障点(降级 = 停 syncer,两消费面按最后快照运行,无损);对两面 schema 的耦合(加 contract test);aistack Admin key 托管面扩大;页面语义变化需要用户沟通。

### 7.3 方案对比

| | A. 配置运维(现状固化) | B. 目录同步器(D2 核心) | C. 身份直通计量审计(D1 核心,已拍板) |
|---|---|---|---|
| 做法 | 双轨手工:网关 Admin API/改 values;k 租户模型页添加 | aistack → 网关 DB + kb 三表的幂等 reconcile | D1b 租户级 key 发放(先行)+ D1a WebUI identity_mode 灰度(后行) |
| 开发量 | 0 | 中(单同步器 + contract test) | D1b 低(key 发放脚本);D1a 中(前置校验 C1-C4 + 灰度) |
| 收益 | 立即可用 | 上架即两端可见,消除人工漂移 | 按用户/租户计量审计、泄漏半径缩小 |
| 风险 | 模型变更人工 2-3 处,长期漂移 | 新故障点、schema 耦合 | token/密钥生命周期管理复杂度;计量旁路须收口 |

**推荐节奏**(评审微调):D1b 立即启动(纯运维+发放脚本);D1a 随后(前置校验 C1-C4 通过后灰度 token→require);A 作为过渡与应急形态保留;B(D2)按本节设计立项评估,先 dry-run 后切流。

**同步器实现计划(供 D2 立项直接引用,拍板前不动工)**:
- 宿主:首版建议 **agentui BFF 内置定时任务**(connector-sync 形态)——BFF 已代持全部三把凭证(aistack `AISTACK_ADMIN_API_KEY`、网关 `LLM_API_KEY`、RAG 服务令牌与身份注入),零新增部署单元与密钥分发;量大或需解耦时再抽独立服务。
- 契约:reconcile 以 `(provider_id='aistack', model_id)` 为幂等键;diff 报告(新增/变更/下线候选)先行,`AISTACK_SYNC_DRY_RUN=true` 只报告不写;写面顺序=网关 registry → kb 三表;`source='sync'` 行才允许被更新/标记下线,operator 手工行永不触碰(评审设计要求 3)。
- 波次:wave1 网关 registry(风险最低,hybrid 回退=删行);wave2 kb 目录(只增不改绑定);wave3 下线联动(deprecated 标记,评审设计要求 1)。
- 观测:每轮 diff 落日志 + 失败计数暴露 /healthz;连续失败熔断(参照 BFF aistack 代理的 3 次/30s 形态)。

## 8. 验证项与遗留问题

1. **生产实况核对**:values-aiwust 的 aistack 配置是否已 rollout 到生产网关(PVC 上 config.yaml 的实际内容、DB registry 是否已有行)——需隧道访问集群核对,本轮未验证。
2. 本地 `conf/service_conf.yaml` chat base_url 指 9091(网关实为 8642/生产 9091),tracked 文件待拍板(SERVICES.md 已登记)。
3. llm-proxy 信封改写只覆盖 providers 系列;若 D2 选"页面切 gateway 源",`/proxy/v1/models`(已添加模型全量列表)的网关语义需补(当前该路径仍走 RAG 通用代理)。
4. aistack 侧 rerank 是 Jina 风格 `/v1/rerank`(非 OpenAI 协议),网关静态目录里 `rerank-english-v3.0` 是假项——网关 rerank 语义未落地,排期时注意。
5. D1a 前置校验 C1-C4 未执行(设计文档 §4):refresh_token grant / aud / sub→principal source=OIDC / scope 签发;**且需确认生产 webui 部署版本已含 identity_mode 实现**(webui 仓代码与测试在案,但设计文档标"未实施",两者矛盾,以实测定)。aistack 侧 `GPUSTACK_IDP_INFERENCE_*` overlay 已含。
6. 组织级报表粒度依赖 intellect-gpustack-plugin 生产启用(`GPUSTACK_INTELLECT_ENABLED` 生产 overlay 当前仍注释)——只影响"按 Org 出报表/组织级停用"的精细度,不阻断 D1a/D1b。
7. aistack metered_usage 报表成熟度(按 principal 聚合的查询面/导出面)待核实——表结构与三主体模型已在(`metered_usage.py:148+`)。

---

## 附:评审记录(2026-12-16)

本评审轮对全文做了事实抽查(子代理结论逐项复核)与方案对抗评审,结论:

- **P0 勘误(已修正 §7.1)**:`members.oauth.inference` 归因错误——它是 **WebUI** 功能(`intellect-webui/api/members.py:3858`、`streaming.py:3615`,测试在案),不是网关功能;原文"启用网关…透传"与"大半是配置"均不准。已改为 D1a(有实现待灰度+前置校验)/D1b(纯运维)拆分。
- **P1 设计缺口(已补进 §7.2/§7.1)**:同步器 delete 语义/ready 过滤/手工覆盖冲突/key 轮转传播/名称映射/UI 降级六项设计要求;D1b 计量旁路(service_conf+env fallback 共享 key)必须收口。
- **P1 表述修正(已改)**:per-tenant key 不依赖 Org principal(普通 service user 即可),plugin 启用只影响组织级报表粒度(§8.6)。
- **P2 利好(已写入 §7.1)**:aistack 侧 metered_usage 三主体计量模型已存在,D1 缺口在消费方身份传播而非 aistack 能力。
- **复核通过项**:values config.model→aistack(:347-351,2026-11-18 owner 拍板注)、Service port 钉 9091(:212-214)、INTELLECT_SECRET_KEY 已注入(:129-133)、网关 Admin API 面(GET/POST/DELETE providers、PUT/DELETE key、verify、models CRUD,admin_api.rs:76-320/1090-1116)、/v1/models 静态目录、hybrid 模式与 30s 缓存、PVC 播种机制、kb 三表与 Go 透传、service_conf aistack 指向、GPUSTACK_INTELLECT_ENABLED 注释状态。
- **维持不变**:总判定(可直连,已是运行事实)、D2 红线(同步目录≠同步绑定)、方案 A/B/C 框架与推荐节奏(D1b 先行、D1a 随后、B 按需立项)。

### 评审整改落地(2026-12-16,同日完成)

| 评审项 | 落地物 | 状态 |
|---|---|---|
| §7.1 聊天腿归因错误(P0) | 文档改写为 WebUI 归因 + D1a/D1b 拆分 + C1-C4 可执行校验规程(jq 解码四步) | ✅ 文档 |
| §8.3 `/proxy/v1/models` 网关语义缺口 | `agentui/bff/src/routes/llm-proxy.ts`:新增 `/proxy/v1/models`(精确路径)Gateway 聚合分支——拉 `/v1/admin/providers` 再逐 provider 拉 models,改写为 `IAddedModel` 契约(instance_* 以 provider 行占位);单 provider 失败降级跳过;`models/default` 等子路径保持走 RAG 通用代理(注释已立案)。`aggregateGatewayModels` 纯函数 + `llm-proxy.test.ts` 三例;vitest 6/6 绿、tsc --noEmit 绿。默认 `source='rag'` 模式零行为变化(路由仅 gateway 源挂载) | ✅ 代码(未提交) |
| D1b 计量旁路(评审新增) | `intellect-rag/internal/embedding/config.go`:新增 `RAG_GO_EMBEDDING_FALLBACK_TENANTS` 门控——设置后未列入白名单的租户无自有凭证时响亮失败,空租户豁免,未设置零变化;`config_test.go` 四例,`go test ./internal/embedding/` 绿 | ✅ 代码(未提交) |
| D1b 发放流程 | §7.1 runbook 五步(端点已核实:`POST /v2/users`、`POST /v2/api-keys` key 钉 owner_principal、kb 模型页三 API、绑定不自动、验收看 metered_usage) | ✅ 文档 |
| D2 同步器设计要求 1-6 | §7.2「评审补充设计要求」六条 + 实现计划(宿主=BFF 定时任务/契约/三波次/观测) | ✅ 文档 |

未落码说明:同步器本体(D2)属待拍板项,不预实施;D1a 行为开关在生产 webui 侧,前置校验未执行前不拨档。

### 代码质量/安全评审轮(2026-12-16,同日闭环)

对上述两处代码改动做对抗评审,发现并处理(第三轮按评审意见补齐两处登记项修复,全量回归 1725 用例绿):

| 级别 | 发现 | 处置 |
|---|---|---|
| P1 | 聚合分支 fetch 无超时且 N+1 串行——慢上游会拖死页面请求 | 已修:`AbortSignal.timeout(10s)`(与网关 verify 超时对齐)+ `Promise.allSettled` 并行化 |
| P2 | `modelsByProviderId` 用裸对象、键为上游可控字符串——`__proto__` 赋值脚枪(仅对象级,非全局污染) | 已修:改 `Map<string, GatewayModelRecord[]>` |
| P2 | console.warn 直拼上游可控 providerId——日志注入面 | 已修:`sanitizeLogToken` 清控制字符(URL 侧另有 encodeURIComponent) |
| P2 | llm-proxy 全路径无角色门控(POST providers CRUD 任何 imt 会话可调;对照 proxy.ts 模型管理写路径有 ADMIN_ROLES 门控)——**先前已存在,非本轮引入** | **已修(2026-12-16 第三轮)**:llm-proxy 全部写方法(POST/PUT/DELETE,providers/keys/models CRUD+verify)要求 admin/owner(`ADMIN_ROLES`,与 proxy.ts `MODEL_MANAGEMENT_PATH_RE` 写门控同口径),fail-closed——角色解析失败 403;GET/HEAD 保持会话可用(模型选择器依赖)。与 proxy.ts 逐字共用文案 `Model management write requires admin role` |
| P2 | Gateway 模式下 `/proxy/v1/models` 返回**全 registry** 模型(provider 名/模型名),而 RAG 语义下该数据是租户作用域——页面可见用户均可读 | **已修(2026-12-16 第三轮,最小收敛)**:该接口同时供模型选择器消费,读不能整体关门——收敛为**非 admin 只见 enabled 模型**(草稿/停用模型不再暴露给普通成员),admin/owner 全量可见(页面管理需要);角色解析失败按非 admin(fail-closed)。若部署把模型页开放给普通成员,provider 名/模型名仍可见——这是选择器契约的固有暴露,进一步收敛需改契约 |

安全核对通过项:分支仅 GET;不透传 cookie/前端 JWT(gatewayAuthHeaders 只带 BFF 代持 key);错误信封不含上游响应体与内部 URL;URL 拼接经 encodeURIComponent;超时兜底;上游数据经 `String()`/`Array.isArray` 防御性归一。rag-go 门控核对:四处 `Resolve` 调用方(retrieval/chunks/ingestassembly/kg_wiring)全部经身份门控、caller 带租户——空租户豁免不构成用户侧旁路;错误文案不含密钥;env 每调用读取与包内 applyEnv 惯例一致;已知交互:显式 `RAG_GO_EMBEDDING_*` 演练覆盖仍可越过门控(演练场景 by design,生产勿与门控并用)。
