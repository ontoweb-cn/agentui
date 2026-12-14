# Spec:D-T6-08 python 挂死根治波（九步,2026-12-14 晚;用户指令预授权四项实施）

## 根因定案（步1 调研,代码级）
python 面 = **Quart `app.run`（内置 dev server,单进程单事件循环）+ sync peewee DB 调用**。任一 DB 卡顿（死连接重试退避 1+2+4+8+16s 循环在事件循环内/池耗尽获取阻塞）阻塞**整个应用**（healthz/ping 全部无响应）→ 探针失败 → k8s 重启循环。7662a47 修的是池复位伪重连,不覆盖单事件循环架构缺陷。

## 工作包
- **WS-1（D-T6-08 核心,需设计拍板）**：生产服务器模型改造。三案:
  - **Design A（推荐）**:hypercorn 多 worker（`-w 2`）——worker 进程隔离（单 worker 挂死不再拖垮 healthz/liveness=ping 路由）;代价=模型内存 ×2（limits 8Gi 内可容,需核 models 惰性加载审计）+PG 连接预算（worker×pool_max ≤200）
  - Design B:单 worker+关键路径（healthz/auth 中间件）DB 调用 run_in_executor 卸载——保内存,但覆盖面靠审计、漏一处仍挂
  - Design C:维持现状+外部 watchdog（挂死自动重启）——治标
- **WS-2（D-T6-05b 收口,随 WS-1 上线）**:combined 多 worker 稳定后,memories 真身份 200×3 → RULES 补 memories/messages → 收口
- **WS-3（dsl-service 部署执行）**:按立项文档执行——ArgoCD intellect-prod 通道 apply（dsl-service+sandbox-executor-manager）、DSL_AUTH_TOKEN Secret、kb-platform KB_PLATFORM_DSL_* 接线、python DSL_BACKEND=remote 翻转、健康验证;**agents 前缀切 9381 收尾**
- **WS-4（venv 3.12 立项方案,A 轨文档）**:依赖现代化专项立项文档（方案 A/B/对比/排期,不实施）
## 验收
- combined 多 worker 上线后:挂死窗内 liveness(ping)与 readiness(healthz)由不同 worker 服务→readiness 关流量但**无处决循环**;恢复后全绿
- memories 真身份 200×3→RULES 补切→真身走查
- agents 前缀 9381→智能体 run/stream 走 dsl-service 全链验证
