# T6 生产 Python 交付面退场——测试大纲(2026-12-17)

> 九步交付步骤 4 产物。模块=t6-python-exit。报告归档:reports/REPORT-t6-python-exit-2026-12-17.md;截图/现场:results/t6-python-exit/。
> 隔离声明:写路径夹具一律 `e2et6` 前缀,用例末尾自删(R3/R5)。原生弹窗不涉及(纯 API+UI 只读)。
> 现状口径:身份对拍用服务身份头(X-Intellect-*)=T5 既定验证法(R6-N1);UI 级走查放步骤 8 回归。

## 组 P1:阶段 1——RULES 八前缀切流(纯配置)

| 用例 | 目的 | 优先级 | 手册章节 |
|---|---|---|---|
| TC-T6-P1-01 | 八前缀双面对拍矩阵:python(ingress)vs Go(svc),同身份头,断言 status+body 形状一致 | P0 | §3.阶段1 |
| TC-T6-P1-02 | 写路径活体:每前缀一例 e2et6 建删(documents/files/thumbnails→9382;agents/searches/mcp→9381;tenants 只读) | P0 | §3.阶段1 |
| TC-T6-P1-03 | deploy/k8s/agentui.yaml 更新 23 条→push main→ArgoCD sync→BFF pod env 断言→经 BFF 通道逐前缀复验 | P0 | §3.阶段1 |
| TC-T6-P1-04 | 回滚演练:git revert→sync→pod env 复原断言 | P1 | §3.阶段1.回滚 |
| TC-T6-P1-05 | rag-token-provider RULES 感知修复:单测+本地构建绿(发版随阶段1b/agentui tag) | P1 | §4.D-T6-A01 |

## 组 P2:阶段 2——nginx sidecar 门面(chart)

| 用例 | 目的 | 优先级 | 手册章节 |
|---|---|---|---|
| TC-T6-P2-01 | helm template 断言:sidecar 容器存在、9380 归 nginx、python HOST_PORT=9385、探针不变 | P0 | §3.阶段2 |
| TC-T6-P2-02 | 部署后实控:9385 python 存活(影子)、9380 由 nginx 应答,前缀形态矩阵(7 条保前缀→9381,其余剥前缀→9382) | P0 | §2.端口速查 |
| TC-T6-P2-03 | svc/探针/消费者 env 零改动断言(diff deployment/svc/ingress) | P0 | §3.阶段2 |
| TC-T6-P2-04 | 门面下全前缀回归:P1-01 矩阵全部改经 `/intellect-kb`(9380 门面)重跑 | P0 | §3.阶段2 |
| TC-T6-P2-05 | 回滚演练:nginx upstream 翻 9385→验证 python 仍服务→翻回 | P1 | §3.阶段2.回滚 |
| TC-T6-P2-06 | `/api/v1/admin` 经门面→kb-platform(行为增强注记) | P2 | §4.D-T6-A05 |

## 组 P3:阶段 3——删码+entrypoint(v0.42.13,挂下窗口)

| 用例 | 目的 | 优先级 |
|---|---|---|
| TC-T6-P3-01 | 删码分支就绪:运行时路由快照脚本+镜像产物反查脚本(hypercorn 不在/api.apps 不在/摄取引擎在) | P1 |
| TC-T6-P3-02 | 发版 runbook:四仓 tag→kb-app-release→bump→ArgoCD→验证(本文档 §3.阶段3 口径) | P1 |

## 夹具

- `fixtures/t6-python-exit/e2et6-parity-headers.env`(服务身份头模板,值实施时从 PG 只读取得,不入库)
- 写路径自建数据:`e2et6-ds-*`(dataset)、`e2et6-agent-*`、`e2et6-search-*`、`e2et6-mcp-*`

## 执行顺序

P1-01→02(对拍绿)→P1-03(切流)→P1-04(回滚演练)→P1-05(修复)→Spec 门→P2-01→…→P2-06→步骤 8 全量回归→步骤 9。
