# D1b 租户 key 发放 — 详细设计与操作手册

- 日期:2026-12-20(2026-12-19 会话分析落盘;含 v0.8.4 交互点勘正)
- 关联:`docs/aistack-model-consumption-analysis.md` §7.1(D1 原始设计)、`docs/gateway-chat-dual-track-s3a-assessment.md`(S3a)、REPORT-v083-gateway-sync-2026-12-20.md
- 工具:`scripts/d1b-provision-tenant-keys.mjs`(本批交付,用法见 §5)

## 1. D1b 是什么

D1(2026-12-16 拍板=必做)的目标:**按用户/租户在 aistack 侧计量与审计**。aistack 的记账基础设施(`metered_usage` 表,小时级聚合,按主体 owner/tenant+creator 三模型)是现成的,缺的是**消费方身份传播**——现状是网关全站聊天与 kb 全部 embedding/rerank 共用一把静态 key,aistack 看到的永远是同一个主体。

D1 两条腿:

| 腿 | 范围 | 机制 | 状态 |
|---|---|---|---|
| D1a 聊天腿 | WebUI→aistack,**按用户** | WebUI `identity_mode` 三档(off/token/require) | 有实现待灰度,前置校验 C1-C4 未执行(原 doc §7.1) |
| **D1b 知识库腿** | kb→aistack,**按租户** | **每租户一把 aistack API key** | 纯运维+发放脚本,**本批交付工具,可立即启动** |

## 2. 机制:为什么每租户一把 key 就能记账

1. aistack 铸 key 时 `owner_principal_id` 钉在铸 key 当时的 principal 上(Org act-as→Org,个人→USER;`gpustack/routes/api_keys.py` 实证)——**key 的属主=记账归属**。
2. kb 侧调用凭证按行存(`tenant_model_instance.api_key` 每租户一行)——每租户填自己的 key 后,embedding/rerank 调用天然带各自身份,metered_usage 自动按租户出账。
3. 静态共享 key 在 D1b 落地后**降级为应急逃生**;轮转走 aistack key 生命周期。

## 3. 五步发放 runbook(端点已逐条核验)

1. **建租户服务身份**:`POST {aistack}/v2/users` body `{"username":"svc-kb-<租户>","is_active":true,"password":…}`——Local 来源必须带 password,非 Local(OIDC)禁止(代码实证)。
2. **铸 key**:以该身份或平台 admin `POST {aistack}/v2/api-keys` `{"name":"kb-<租户>"}`——建议 `scope=INFERENCE` + `allowed_model_names` 只放行 embedding/rerank 模型(缩小泄漏半径)。
3. **kb 侧建实例行**(⚠️ v0.8.4 起改道,见 §4):`POST {rag}/api/v1/providers`(首次,GPUStack 工厂)→ `POST /api/v1/providers/{name}/instances`(base_url=`https://ai.wust.edu.cn/aistack/` **尾斜杠必须带**)→ `POST /api/v1/providers/{p}/instances/{i}/models`(qwen3-embedding-4b / Qwen3-Reranker-8B,api_key=该租户 key)。
4. **绑定不自动切**(红线):租户 `embd_id`/model-config 永远人工切——目录同步≠同步绑定,embedding 换模型=向量空间重建。
5. **验收**:以租户 key 调一次 embedding → aistack metered_usage 按 principal 查到该租户的行。

## 4. v0.8.4 交互点(本批勘正)

v0.8.4 起生产 BFF 是 gateway 模式,llm-proxy 把 `/proxy/v1/providers*` 整体接管到**网关 Admin API**——模型页面的"添加实例/登记模型"现在写的是**网关 registry,不再写 kb 三表**(评审设计要求 6 预告的 UI 降级)。因此 runbook 第 3 步**不能再走模型页 API**:脚本直连 rag-go(`RAG_BASE_URL` 缺省集群内 `http://intellect-rag-rag-go.intellect.svc.cluster.local:9382`,与 RAG_GO_RULES 一致),用 RAG 管理员登录(与 BFF rag-token-provider 同一套 RSA 登录链,公钥静态内嵌)。

## 4b. 首次真实发放实测记录(2026-12-20,生产已完成)

- 对象:全零企业默认租户(唯一有成员的业务租户,见上节)。通道:**`RAG_IDENTITY_HEADERS` 身份头**(legacy X-Intellect-*,与 BFF proxy.ts 注入同构)——生产 pod 无 email/password/API token,这是唯一现成通道。
- 过程抓出并修复四个契约缺陷(均回归 self-test):①aistack 密码策略(必须含 `!@#$%^&*_+.`);②key secret 字段名=`value`(仅创建时返回);③rag-go provider 创建是 **PUT** 非 POST(POST 404);④kb 模型列表字段=`name`/`model_types`(非 DB 列名 model_name)。
- 结果:aistack 建号 `svc-kb-0000…`(随机强密码)+铸 key `kb-0000…`(scope/白名单可配,secret 已入报告 JSON 存 `.tmp/d1b-report-0000.json`,gitignored)+kb 三表三行全建(provider=GPUStack 行租户归属 0000;instance `kb-0000…` api_key 52 字符;qwen3-embedding-4b(embedding)+Qwen3-Reranker-8B(rerank) 两模型)。幂等复跑=四级全 skip 退出码 0。
- 期间误铸一把孤儿 key(id=57)已 DELETE 清理。

## 4c. 租户绑定与 D1 验收(2026-12-20,全链闭环)

- **红线核查在先**:切绑前实证当前生效 embedding 就是 `qwen3-embedding-4b`(旧实例 gpustack-aistack)——同模型换实例=纯计量归属切换,零向量空间风险,无需重建。
- **绑定执行**:`PATCH /api/v1/users/me/models`(五键必填 tenant_id/asr_id/embd_id/img2txt_id/llm_id,caller 须为 owner——admin 满足),embd_id → `qwen3-embedding-4b@kb-00000000000000000000000000000000@GPUStack`;PATCH 200 + DB 回读实证;asr/img2txt/llm 原本为空,无清空副作用。rerank 未绑定(留待需要时同通道切)。
- **D1 验收探针**:以租户 key(非共享 key)调 `/v1/embeddings` → **200**,qwen3-embedding-4b,usage 8 tokens,2560 维;metered_usage 为小时级 rollup,归属待下一整点核(观察项)。
- **排障教训**:验收中途连环 401 全是假象——secret 文件传输用了 `sh -c 'cat > f' "$ARG"`(cat 读 stdin 不读 $0),探针拿到空 key;正确姿势 `printf %s "$0" > f`。甄别手段=aistack 自有鉴权函数链端到端校验(get_key_pair → access 查行 → secret_key_digest+argon2 双 verify 均 True),证明 key 本体从未有问题。

## 5. 工具用法(scripts/d1b-provision-tenant-keys.mjs)

```bash
# 自检(桩测试,无网络,CI 可跑)
node scripts/d1b-provision-tenant-keys.mjs --self-test

# dry-run(默认):只读取证,逐租户产出 plan(建/跳过标记),零写
node scripts/d1b-provision-tenant-keys.mjs --tenants tenantA,tenantB

# 真实发放(改生产数据):双确认,缺一拒绝
D1B_APPLY=YES node scripts/d1b-provision-tenant-keys.mjs --tenants tenantA --apply

# 租户清单文件(每行一个租户名)
node scripts/d1b-provision-tenant-keys.mjs --tenants-file tenants.txt
```

- 凭据走 env,aistack 侧 pod 内全齐;RAG 侧三选一:`RAG_IDENTITY_HEADERS`(JSON 身份头,**生产实测可用**,与 BFF 注入同构)/`RAG_API_TOKEN`(预取 JWT)/`INTELLECT_RAG_ADMIN_EMAIL`+`INTELLECT_RAG_ADMIN_PASSWORD`(RSA 登录链)。缺失时脚本显式跳过步骤 3,仅做 aistack 侧。
- 幂等:号存在跳过建号、key 存在复用、实例行存在跳过;**永不删除**;单租户失败不中断其余。
- 输出:JSON report(`--json <path>` 可落盘)+逐租户 `[d1b]` 日志,含每租户的验收命令。

## 6. wave2(kb 三表目录同步)与本工具的关系

同步器 wave2 已实施(2026-12-20,`bff/src/services/aistack-sync.ts`,`AISTACK_SYNC_WAVE2_ENABLED` **默认关**):开启后把 aistack ready 目录以**共享消费 key**(AISTACK_API_KEY)写入 kb 三表(provider=`aistack`/instance=`kb-sync`),与网关 registry 同源对齐,新上架模型免手工补录;**只写目录、永不触碰租户绑定**,按租户 key 的实例行仍归本工具(D1b 发放脚本)——两租户行形态互补:wave2=目录可见性,D1b=按租户计量。激活条件:发版(代码已在仓,镜像待下一次发版)+ RAG 凭据(同 §5 警告)+ 拨 `AISTACK_SYNC_WAVE2_ENABLED=true`(走 git,同 DRY_RUN 拨档口径)+ rollout restart。

## 7. 已就位底座与启动清单

已就位:计量旁路收口门控 `RAG_GO_EMBEDDING_FALLBACK_TENANTS`(intellect-rag `internal/embedding/config.go`,设置后未列入白名单的租户无自有凭证时响亮失败;空租户豁免;不设置=零变化)、三表 API、aistack 双轨鉴权。

启动清单:①租户清单盘点→②脚本发放(本工具)→③部署侧设置 fallback 白名单→④metered_usage 报表核实(原 doc §8.7 待核)→⑤key 轮转流程。与 D1a 相互独立可并行;wave2(kb 三表目录同步)以本工具定的实例行/key 形态为前提。

## 8. 常见问题

| 现象 | 解释 |
|---|---|
| 建号报 password 相关错误 | Local 来源必须带 password;脚本自动生成随机强密码(不入库,打印一次) |
| 模型页添加实例没进 kb 三表 | v0.8.4 起页面写的是网关 registry(§4);三表用本工具 |
| 脚本拒绝执行 apply | 未设置 `D1B_APPLY=YES` 或未带 `--apply`,双确认缺一不可 |
| 租户名被改写 | 名字归一到 `[A-Za-z0-9._-]`,非法字符替换为 `-` 并在日志告警 |
