# T6 生产 KB API 交付面——运维口径手册(2026-12-17)

> 九步交付步骤 2 产物。口径:运维/值班视角,每条含入口/操作/预期。依据=outline/t6-python-exit-research.md。

## 1. 交付面拓扑(退场前)

- `/intellect-kb`(公网 ingress)→ Service `intellect-rag:80` → combined pod 容器 9380 = **python hypercorn**(唯一门面,自身剥 `/intellect-kb` 前缀)。
- 同 pod 辅助:kb-platform(Go,9381,身份/记忆/agents/admin 面)、rag-server 最小 admin(Go,**9384**)、摄取 worker×2(python,不监听端口)。
- 数据面全量:独立部署 `intellect-rag-rag-go`(Go,svc 9382)。
- 流量分派:agentui BFF 按 `RAG_GO_RULES`(24 条)把命中前缀直送 9382/9381,未命中前缀与 SPA 直连(`/api/*` 经 agentui nginx `RAG_API_UPSTREAM`)落 python。

## 2. 端口与身份语义速查

| 目标 | 路径形态 | 身份 |
|---|---|---|
| python 9380 | `/intellect-kb/api/v1/*`(带前缀) | python 会话(redis session+itsdangerous) |
| kb-platform 9381 | **必须带** `/intellect-kb` 前缀(裸=404) | X-Intellect-* 头;无 trust token 时裸头告警放行(S-1);另含 /api/v1/admin 面 |
| rag-go 9382 | **必须裸** `/api/v1/*`(带前缀=404) | X-Intellect-* 头→itsdangerous 同钥会话令牌→共享 api_token 行绑定 |

## 3. 三阶段操作口径

### 阶段 1:RULES 补 8 前缀(纯配置)
- 入口:agentui 仓 `deploy/k8s/agentui.yaml` 的 `RAG_GO_RULES`;改完 push main→ArgoCD(agentui app)自动滚动。
- 目标终态=本地 bff/.env 23 条(生产 URL 形态):16 条→`http://intellect-rag-rag-go...:9382`(新增 documents/files/thumbnails,system 用裸前缀),7 条→`http://intellect-rag-api...:9381/intellect-kb`(新增 agents/agentbots/tenants/searches/mcp,memories/messages 已在)。
- 预期:每前缀双面对拍(python vs Go)一致后切;BFF pod env 与 yaml 一致;错误路径=对拍不一致→该前缀不切(保留 python)。
- 回滚:git revert 该 commit(删回规则行);任一规则非法 BFF 自动全量回 python。

### 阶段 2:nginx sidecar 占位门面
- 入口:kb-app 仓 helm chart(`helm/templates/intellect.yaml`+values-aiwust)。
- 操作:python hypercorn 移至 `HOST_PORT=9385`(影子位,env 已支持 `${HOST_PORT:-9380}`);新增 nginx sidecar 绑 9380:7 条 kb-platform 前缀→`localhost:9381`(**保前缀**),其余 `/intellect-kb/`→`intellect-rag-rag-go:9382`(**剥前缀**),healthz/ping→rag-go 深检。
- 预期:svc/探针/全部消费者 env 零改动;门户数据集/对话/模型/检索页全功能;探针持续 Ready。
- 错误路径:rag-go/kb-platform 任一面失联→对应前缀 502(探针仍绿,risk 注记);回滚=nginx upstream 翻回 `localhost:9385`(python 影子)reload。

### 阶段 3:删码+entrypoint 收尾(v0.42.13,随下个维护窗口)
- 前提:阶段 1/2 验收全绿+v0.42.12 稳定。
- 操作:四仓 tag v0.42.13→kb-app-release;镜像内 hypercorn/交付面代码消失,摄取引擎保留。
- 验收:pod 内进程表无 hypercorn;运行时路由快照=Go 面;镜像产物反查(python 交付面文件不在镜像)。
- 回滚:镜像 tag 回 0.42.12(rollout undo)+阶段 2 nginx upstream 翻 9385(9385 在 0.42.13 已不存在,回滚序列=先回镜像再翻)。

## 4. 已登记缺陷/缺口(切流前必须闭合或注记)

| 编号 | 内容 | 处置 |
|---|---|---|
| D-T6-A01 | `rag-token-provider.ts:109` 动态登录硬编码 python(base),绕 RULES | 本批修:RULES 感知 |
| D-T6-A02 | SPA 直连 3 前缀 `version/method/components` 无 Go 等价,python 独有 | 执行步核实调用方与 Go 等价性;无等价→门面临时指 9385 python 影子位(阶段 3 前必须 Go 化或裁删) |
| D-T6-A03 | MCP `MCP_BASE_URL` 默认 127.0.0.1:9380 | 阶段 3 配置重指 rag-go(当前未启用) |
| D-T6-A04 | kb-platform catalog 9380 旧实例行 | 阶段 3 清理 |
| D-T6-A05 | `/api/v1/admin` ingress 路径=python 404 残留 | 门面改指 kb-platform(行为增强,注记) |

## 5. 健康与值班口径

- 门面健康(阶段 2 起):`/intellect-kb/api/v1/system/healthz` 期望 `200 {"all_ok":true}`(rag-go 深检);1.2s+ 延迟=DB 重试信号,连续出现按 D-AM-04 家族排查(0.42.12 起应无)。
- python 影子位(9385)仅供回滚,不接探针不接消费者。
- 观察指标:nginx(RAG_API_UPSTREAM)502 计数、BFF 未命中前缀日志、rag-go/kb-platform 5xx 率。
