# D1b 租户 key 发放脚本 — 调研笔记(9步-1)

- 日期:2026-12-20 | 模块:`d1b-provision`
- 交付:①分析文档 docs/d1b-tenant-key-provisioning.md(D1b 详细介绍=分析+手册一体)②scripts/d1b-provision-tenant-keys.mjs(五步编排,dry-run 默认)
- **范围红线:真实写生产数据(建号/铸 key/写三表)不在本批**——本批=文档+脚本+self-test+生产 dry-run(只读);真实执行=用户给租户清单并发话(spec 记录)

## 1. 端点与凭据(全部本地仓/生产 pod 实证)

| 环节 | 端点 | 凭据 | 幂等读 |
|---|---|---|---|
| 1 建号 | POST {aistack}/v2/users | AISTACK_ADMIN_API_KEY(pod env 有) | GET /v2/users(users.py:76) |
| 2 铸 key | POST {aistack}/v2/api-keys | 同上 | GET /v2/api-keys(api_keys.py:118) |
| 3 写三表 | POST {rag}/api/v1/providers → /providers/{name}/instances → /providers/{p}/instances/{i}/models | RAG 管理员登录:POST /api/v1/auth/login,email+RSA 加密密码(公钥静态内嵌 rag-token-provider.ts:25,PKCS#1 v1.5,双层 base64),JWT 在响应 Authorization 头 | GET 同形 |
| 5 验收 | POST {aistack}/v1/embeddings(可选 --probe) | 租户 key | metered_usage 人工查 |

规则实证:Local 来源建号必须带 password、非 Local 禁止(users.py:172-175);key owner 钉当前 principal(api_keys.py:174-200);GET /v2/users、GET /v2/api-keys 均存在。

## 2. 关键坑(写入脚本)

- **GPUStack 工厂 base_url 必须含尾斜杠**:`https://ai.wust.edu.cn/aistack/`(urljoin 自拼 /v1,漏斜杠→404;doc §4 base_url 陷阱)。脚本强制归一化并打印。
- 工厂名=`GPUStack`;实例模型=qwen3-embedding-4b / Qwen3-Reranker-8B(doc §7.1 现状指向)。
- key 白名单:scope=INFERENCE + allowed_model_names 限定上述两模型(缩小泄漏半径)。
- 租户名→`svc-kb-<租户>`/key 名 `kb-<租户>`:租户名做字符白名单归一(`[A-Za-z0-9._-]`,非法字符替换并告警),防注入与歧义。
- **v0.8.4 交互**:模型页 provider 写路径已被 llm-proxy 接管到网关 registry——kb 三表写**不能**再走 BFF 页面 API,脚本直连 rag-go(RAG_BASE_URL,缺省 `http://intellect-rag-rag-go.intellect.svc.cluster.local:9382`,与 RAG_GO_RULES 一致)。真实 runbook 的第 3 步因本版改道,文档需明确记录。

## 3. 脚本设计

- 零依赖 node ESM,风格对齐 scripts/check-color-tokens.mjs(头注释+usage)。
- 模式:`--self-test`(内建 stub fetch 桩测试,无网络)/dry-run(默认,只读)/`--apply`(真实写,**必须** env D1B_APPLY=YES 双确认,否则拒绝)。
- 幂等:每步先读后写(号存在→跳过建号;key 存在(按名)→复用不重铸;instance/model 行存在→跳过);永不删除。
- 失败不中断:单租户失败记录 errors 继续,退出码=有失败即 1。
- 输出:逐租户 plan/report(JSON,含 username/keyName/skip|create 标记/验收命令);日志前缀 `[d1b]`。
- 凭据:AISTACK_BASE_URL/AISTACK_ADMIN_API_KEY/RAG_BASE_URL/INTELLECT_RAG_ADMIN_EMAIL/INTELLECT_RAG_ADMIN_PASSWORD(env,与 pod 内 BFF 同源);生产 dry-run 经 `kubectl exec deploy/agentui -- node` 直接复用 pod env。
- 租户输入:`--tenants a,b,c` 或 `--tenants-file <path>`;`--from-tenants-api` 可选(登录后 GET /api/v1/tenants 盘点,本批仅实现 dry-run 读)。

## 4. 测试口径(9步-4/5)

- self-test 桩测试矩阵(见用例 TC-D1B-S*):全新租户全流程顺序/已有号跳过/已有 key 复用/已有行跳过/单步失败不中断/dry-run 零写/无 D1B_APPLY=YES 拒绝 apply/尾斜杠归一/租户名白名单。
- 生产 dry-run(pod 内):读现状→产出 plan(只读,零写)。
- apply 真实执行不在本批(R6 注记)。
