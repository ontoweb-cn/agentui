# T6 生产 checklist：Python 交付层退役 + kb-platform 上 prod（pyexit-final 2026-12-13）

> 本批（pyexit-final）已完成本地全退场；生产切换按下表顺序执行。核心红线：**RULES 先于删码镜像**——
> 生产 RAG_GO_RULES 现为 11 条（agentui.yaml:113-114），未扩前缀前部署删码后的 kb-app 镜像会断前述未切域。

## 0. 前置核对

- [ ] 生产 helm values：`RAG_GO_RULES` 扩至本地终态 23 条（补 searches→9381、searchbots→9382、mcp→9381、tasks→9382、auth→9382、thumbnails→9382、files→9382、retrieval→9382、memories/messages/tenants/agents/agentbots→9381——以 agentui bff/.env:90 为准逐条抄）
- [ ] kb-platform（combined 镜像已含）部署使能：helm `intellect_config.yaml` 的 9381 出站接线（DB_DSN/DSL/MEM/RAG_API_KEY）
- [ ] env 清单：`KB_RAG_API_BASE`（**必配**——评审轮已摘 Python 兜底，缺失=completion 显式 503）、`KB_PLATFORM_RAG_API_KEY`、`KB_PLATFORM_DSL_*`、`KB_PLATFORM_MEM_*`、网关 `MEM_SERVICE_TOKEN`（继承 REPORT-e2erecheck-fixes R6-8）
- [ ] 模型目录核对：`tenant_model_instance`（Intellect-Team 实例）`extra.base_url` 必须指向**真实 OpenAI 兼容端点且带 `/v1`**——本地实证 base_url 指网关根（无 /v1）时 kcompiler 404、模型名与网关/上游注册表一致（本地教训：deepseek-v4-pro 不存在于网关与 aistack→改 Qwen3）；`tenant.llm_id` 同步
- [ ] catalog 中 9380 旧实例行退役（kb-platform catalog ping 会持续探活 `/api/v1/system/healthz`→404 标 stale）

## 1. 切流序（D10 协议）

1. helm 扩 `RAG_GO_RULES` → agentui 滚动重启（BFF 进程内分流生效；生产 nginx 无 go-split，无需动）。
2. 浏览器走查：搜索页/分享页问答/MCP 设置/任务取消/记忆页/文档缩略图（对应本地 TC-PYF-2 清单）。
3. combined 镜像 entrypoint 收尾（rag 仓 docker/entrypoint.sh）：停 `python api/intellect_server.py` 启动段（9380 空壳）——**在前缀观察 ≥1 周后**做。注：Python 反代兜底已在评审轮摘除（D-PYF-13），entrypoint 无需再保 KB_PYTHON_API_BASE。
4. D10 双跑观察 ≥1 周（endgame 判据）；监控点=agentui BFF 日志零 9380 命中、kb-platform/rag-go 5xx 无激增。

## 2. 删码镜像门

- [ ] 上一步观察通过后，构建不含 Python 路由面的 kb-app 镜像（simon 分支删码已就绪：46+3 文件）
- [ ] webui：`INTELLECT_RAG_SERVICE_URL/DIRECT_URL` 指向 9382（本地实证三腿 models/storage-config/upload+parse 全通，需带 X-Intellect-* 身份头——webui 代码已具备）
- [ ] 回滚预案：RULES 回滚=helm revert；9380 镜像保留至观察窗结束

## 3. endgame 判据核对（closeout plan §4-P2）

| 判据 | 状态 |
|---|---|
| E5 阻断清零 | ✅（llm 8 删、openapi 工件化、dev_only 4 删、tokens 3 删） |
| D10 全前缀切 Go 双跑 ≥1 周 | ⏳ 生产窗口（本 checklist §1.4） |
| rag.flow 组件注册迁 dsl/worker boot | ✅（rag/svr/task_executor.py main，D-PYF-06） |
| LiteLLM 调用侧零残留 | ✅ 本地（searches/searchbots/channels 三腿随切流消失；任务执行器属保留引擎另一进程） |
| 任务队列消费全 Go | ✅ 本地（rag-worker Go 常驻；Python executor 已退役） |
