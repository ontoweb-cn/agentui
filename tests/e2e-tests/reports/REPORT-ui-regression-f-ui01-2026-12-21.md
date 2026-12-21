# REPORT-ui-regression-f-ui01（#5 UI 级回归：F-UI-01 发现批）-2026-12-21

> 九步交付（浏览器实测轨）。范围=#5 UI 级回归三合一第一步：登录→知识库建库→上传→
> 检索。**回归矩阵在第一步被真实缺陷 F-UI-01 阻断**，本批=发现+诊断+登记。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| 登录 | ✅ 用户自助登录成功（顾进广账号/uid 同步租户 254da14ce71edb78cee67d5ee394649c） |
| R6-FU-01 检索回归 | ⛔ 阻断于 F-UI-01（无法建库→无文档→无检索） |
| **F-UI-01（P1）** | **登录用户经 UI 访问 rag-go 数据面全量 40101 identity required**：/api/v1/datasets 与 /api/v1/models 页面 fetch 实锤（401+40101 JSON=rag-go 身份闸响应形态）；知识库列表空态+创建对话框嵌入模型下拉暂无数据=下游症状 |
| 甄别 | kb-platform 面 /api/v1/memories=401 会话门（预期行为对照正常）；UI 前端渲染正常（v0.8.5 显示=版本串错位另案） |

## 1. 诊断状态（证据链）

- BFF 会话 auth/me 200（member_id=mem_a4e3d7e16e2ad0cb/display_name=simon/role=admin）
- 登录租户=uid 同步租户 254da14ce71edb78cee67d5ee394649c（identity_membership 实测 16 成员）
- RAG 侧身份面在位：identity_tenant 254da14c 存在/KB=0（该租户从未建库）
- tenant_llm 表**全空**（迁移审计外发现：模型目录迁移缺口）——已补种子 2 行
  （0000+254da14c × embedding qwen3-embedding-4b @GPUStack，系统配置级）
- BFF proxy 链路实测：`/api/bff/proxy/v1/models/default` 200 返回
  qwen3-embedding-4b(enable=true)——**kb-platform models/default 面=读到了种子**；
  但 `users/me/models` 返回的 embd_id 绑定 model_instance=kb-0000…（实例绑定 0000 租户）
- 40101 从 BFF 直出（rag-go 错误形态）——**疑似 BFF→rag-go X-Intellect-* 身份头注入
  或 uid 租户绑定链断裂**（backend-context.ts:120-133 的 harnessBackend.intellectTenantId
  注入链=下批根因位点）

## 2. 受限注记

- R6-UI-01：wust-b 隧道中途失效（10.99.24.15 jump 不可达），X-Intellect-Tenant 直连对照
  探针未完成——隧道恢复后第一批补跑。
- R6-UI-02：浏览器=IAB（无用户浏览器配置/登录态共享）——登录由用户在 IAB 窗口自助完成。

## 3. 下批根因修复入口

1. BFF `backend-context.ts` 注入链：session→backendId→harnessStore→intellectTenantId
   逐环实查（生产 backend 'endpoint' 的 intellectTenantId 是否配置）
2. kb-app wizard.ts:723-740 有 intellectTenantId 32-hex 校验与自动探测逻辑——对比生产
   backend 配置是否走过该向导步骤
3. 修复后回归矩阵续跑（建库→上传→解析→检索→画布→五类端点）


## 4. 回归收尾清理（同日，R3 隔离义务履行）

| 清理项 | 方式 | 结果 |
|---|---|---|
| 测试 KB e2e-ui-regr-1221 + 2 文档 | UI 同款 DELETE /api/bff/proxy/v1/datasets/{id}（级联删 2 文档） | ✅ kb=0/docs=0，0000 原 4 KB 完好 |
| tenant_llm 种子 2 行（0000+254da14c embedding） | psql DELETE by 批次时间戳 | ✅ 恢复 pre-batch 态（表归零；真实模型配置走 D1b 发放流程另批） |
| 浏览器 IAB | handoff 保留（登录态） | — |

## 5. 遗留（下批）

- F-UI-01 根因修复：BFF backend-context 注入链（backend 'endpoint' 的 intellectTenantId 配置核验+缺失修复）+UI 直连面身份方案（fork UI /api/v1/* 直连 vs BFF proxy 面统一切换）
- R6-UI-01：wust-b 隧道恢复后补跑 X-Intellect-Tenant 对照探针
- GPUStack 端点恢复后：检索回归补验（建库→上传→解析→检索全链）
- D1b 真实发放：租户模型配置的正规发放流程（替代本批临时种子）
