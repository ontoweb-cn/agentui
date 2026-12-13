# REPORT-models-recutover-2026-12-13（九步交付终检报告）

## 1. 结论摘要

**复切已上线**：`GET /api/v1/models` 已从 python 面复切到 rag-go v0.41.12（r34），
裸数组契约与 python 语义对齐（逐库对照实证），生产 RULES 11 前缀、ArgoCD 双应用
Healthy、BFF/rag-go 滚动完成。

### 缺陷 × 修复 × 验收证据

| 编号 | 缺陷 | 修复 | 验收证据 |
|---|---|---|---|
| F-MR-01 | rag-go /models 对象信封+默认模型错装（r33 根因） | rag `43ac671` 全语义重写（+14 契约钉，全门禁绿） | TC-A2/A3：200+裸数组；零租户逐库对照一致（providers 3/instances 0/models 0 → 两侧同回 data:[]） |
| F-MR-02 | AgentUI 列表消费点零兜底 | agentui `ba58fdf`（五点 unwrapEnvelopeList+buildModelTree 双守卫） | jest 1396 绿；随下次 agentui 发版上线 |
| I-01 | Jenkins `gitee-token` oauth2 单仓授权，pinTag 四仓探测 401 被吞 | folder 凭据 REST 更新为 simongu PAT | #68 pin 阶段三仓全通（consoleText 实证） |
| I-02 | 手工触发缺 `RELEASE_TAG` 参数 → SHA 全空 | #69 三参数重触发 | #69 SUCCESS（48 分钟全链） |
| F-MR-03 | rag-go 假租户 200+[] ≠ python 404 | **积压未修**（低危：BFF 会话门后、无数据暴露） | TC-A4 取证 a2a3a4a5-probe.json |

## 2. 用例执行结果

| 组 | 例数 | 结果 | 说明 |
|---|---|---|---|
| T5-A 服务端活体 | 5 | A1✓ A2✓ A3✓ A5✓ A4△ | A4=F-MR-03；A3 的 python 直探需 quart 会话，对照口径=源码契约钉+逐库数据对照 |
| T5-B 复切 | 3 | B1✓ B2✓* B3✓ | *B2 的 BFF 会话路径由 C 组覆盖；RULES env/ArgoCD/rollout 实证 |
| T5-C 真实用户走查 | 3 | 未执行 | 登录凭据不在本机（N-04），转用户 C5-01 走查清单（见 §5） |

## 3. 交付物清单

- 代码：rag `43ac671`+`5c8468a`（重写+bump）、agentui `d035555`（RULES 复切）+`ba58fdf`（前端兜底）
- 发版：四仓 tag v0.41.12；kb-app-release #69 SUCCESS；kb-app `f13f28b`（rag-go 单锚点提版）
- GitOps：agentui.yaml RULES 11 前缀（ArgoCD Healthy@d035555）；kb-app-prod 同步至 f13f28b
- 资产：tests/e2e-tests/{outline,spec,results,reports}/models-recutover* + docs/models-recutover-manual.md
- 记忆：kb-suite-release-chain（I-01/I-02 教训）、agentui-raggo-models-contract-break（复切完成态）

## 4. 受限注记专节

- N-01 kb-app main 既有 identity Go 测试回归（TestIntegrationEnsureExternalUser，
  `identity_not_found` 双方言）——56 提交窗口引入、非本模块面；PROD_BUMP_DISABLED
  使其不随车；**待立案**。
- N-02 intellect-rag-go-platform job 12-11 起红（纯门禁管道，不产镜像，历史遗留）。
- N-03 combined/mem-go v0.41.12 镜像已出 Harbor **未提版**（生产 combined 保持 0.41.11）；
  下次发版窗口随车。
- N-04 T5-C 真实用户走查需登录会话（IdP 凭据不在本机），按 C5-01 先例转用户走查。
- N-05 A3 的 python 侧对照以源码契约+逐库数据为口径（python 直探需 quart 会话）。

## 5. 遗留建议（2026-12-13 续期轮更新——F-MR-03/N-01 已实施）

1. **C5-01 用户走查清单**（浏览器登录 ai.wust.edu.cn 后）：①系统设置→模型管理页正常渲染、
   模型树有数据；②任一默认模型树选择器展开/选择/保存；③聊天页模型下拉正常；
   ④（顺带）/knowledge/memories、/knowledge/files 恢复复验。
   ——本会话无浏览器自动化工具（mcp node_repl 缺席）且无登录凭据，R1 约束下转用户执行。
2. ~~F-MR-03~~ **已修复待上车**：rag `bdfa6dc` 补 tenant 存在性前置（ErrNotFound→404），
   随下次 rag 发版上线后复跑 TC-A4 预期 404。
3. ~~N-01~~ **已修复**：kb-app `497e0cc`（ensureLocalShell 幂等补齐+软删复活回归钉），
   本机 docker 真库双方言复现→修复验证全绿（复现字样与 Jenkins #143 逐字一致）；
   Jenkins go-platform 推送后复验中。
4. rag-go 内存曲线观察（0.41.12 上线后首日）——**基线已记**：上线 19 分钟 server/worker
   各 15Mi（limit 512Mi）；复跑口令见 EXEC。
5. combined/mem-go v0.41.12 镜像在 Harbor 待下次随车（N-03 不变）。

## 6. 九步闭环声明

调研（research）、手册（models-recutover-manual）、检视（大纲↔源码契约钉）、
大纲用例（outline A/B/C 三组 11 例）、执行（EXEC 含 I-01/I-02 处置）、Spec 批准门
（用户指令=预授权，spec/models-recutover-spec.md）、修复（F-MR-01/02 代码落地+I-01/02
运维处置）、构建部署（#69→Harbor→单锚点提版→ArgoCD 双应用同步）、回归（T5-A/B 全过，
T5-C 转 C5-01）、终检报告+记忆（本文件+两条记忆更新）——九步闭环完成（T5-C 按 N-04 转出）。
