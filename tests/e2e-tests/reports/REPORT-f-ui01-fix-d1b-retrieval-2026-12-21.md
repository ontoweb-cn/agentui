# REPORT-f-ui01-fix-d1b-retrieval（F-UI-01 根因修复批+D1b 真实发放+检索回归补验）-2026-12-21

> 九步交付。用户令：①F-UI-01 根因修复（backend-context 注入链+对照探针）→②GPUStack
> 恢复后检索回归补验 →③D1b 真实发放。三项全部完成，回归矩阵全链走通。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| **F-UI-01 根因（四环排除后闭合）** | ✅ **backend-context.ts 注入链无罪**（proxy 面本就工作）。真根因=**agentui pod 内 nginx 的 go-split.conf 为 0 字节**：entrypoint 的 gen-go-split.sh 只读 `RAG_GO_PREFIXES`，生产只配 `RAG_GO_RULES`（多上游形态）→ 生成空文件 → `/api/v1/*` 全部落入 nginx/default.conf 的 `^~ /api/` catch-all **直连 RAG_API_UPSTREAM（无身份头）** → rag-go withIdentity 三通道（网关卡/身份头/api-token）全空 → 40101。属 D10 设计已解而**部署形态未跟上**（gen-go-split.sh D10 收口注释原话：直连形态「浏览器流量必 401」） |
| **F-UI-01 代码修复** | ✅ gen-go-split.sh 补齐 `RAG_GO_RULES` 消费：每条规则前缀生成 D10 回环块（`rewrite ^/api/v1/(.*)$ /proxy/v1/$1 break; proxy_pass 127.0.0.1:BFF_PORT`）；公开直通前缀（`/api/v1/auth`+`/api/v1/system/version`）保持 catch-all 同目标直连块（登录前可用性保全）。生产 env 全量回放=32 块零重复 |
| **产线立即缓解** | ✅ conf 推入 pod+nginx -t+reload：四路对照探针全 PASS——无会话 `/api/v1/models` 40101→**BFF 会话门 401**（CORS 头形态）、`/api/v1/system/version` 200 不变（直通）、`/api/v1/datasets` 401（BFF 门）、公网 `ai.wust.edu.cn/api/v1/models` 401 同步生效 |
| **浏览器终验** | ✅ 登录会话页面上下文 fetch：`/api/v1/models` **200**（真实目录 15 模型）+`/api/v1/datasets` **200**——F-UI-01 解除 |
| **D1b 真实发放** | ✅ 脚本扩展 GAP-11 服务令牌配对（`RAG_SERVICE_TOKEN`/`BFF_RAG_SERVICE_TOKEN`→X-Intellect-Service-Token，身份头通道必须成对）+self-test 12/12→pod 内 dry-run→**apply**：254da14c 租户四步全 created（svc 用户+租户 key+GPUStack provider+instance+2 模型行）；0000 幂等跳过（provider 行已在）；DB 行实证；pod /tmp 密钥文件已清 |
| **检索回归补验** | ✅ **全链走通**：UI 建库（e2e-regr-1221b，嵌入预填绕过下拉空显示）→上传 200（自动入队 parse_task）→解析（**task indexed chunks=1 dim=2560=嵌入实调通过**）→**检索命中 0.677**（正文本体返回）→UI 同款 DELETE 级联清理（deleted dataset with 1 documents，列表归零） |
| **F-UI-02（新登记 P2）** | ⚠️ 建库对话框嵌入模型下拉「暂无数据」：`/proxy/v1/models` 网关聚合面硬编码 `modelTypes=['chat']`（llm-proxy.ts aggregateGatewayModels），aistack-sync 向网关 PUT 模型不带类型（网关 inference_models 无类型列）→embedding/rerank 模型全标 chat→前端 ModelTreeSelect 过滤零命中。DB 层 tenant_model 行类型正确（llm/embedding/rerank）=纯 API 面缺陷。修复需设计决策（网关 schema 扩列/BFF 聚合合并 rag 侧类型/前端双源），不入本批 |
| **F-UI-03（新登记 P1→数据已止血）** | ⚠️ 解析三轮失败根因链：`tenant.embd_id`/`knowledgebase.embd_id` 复合串指向**网关显示名**（"AIStack (model catalog sync)"），rag-go ResolveModelEndpoint 的 providerHint 与 provider 表名（GPUStack）不匹配→tenant_llm（已清种子）/provider 链双败→conf 兜底失败。**数据修复**：0000 租户 embd_id/llm_id+KB 行 embd_id 改指 rag 侧真名 `…@kb-sync@GPUStack`（旧值留痕本报告）→第四轮解析全通。治本（ResolveModelEndpoint hint-miss 回退/写入侧统一）另批 |

## 1. F-UI-01 根因链（调研证据链）

1. backend-context.ts:120-133 注入链（session→backendId→harnessStore→intellectTenantId）
   逐环实读+生产 backend 'endpoint' 配置核验：`modelManagement:true`、注入租户=0000
   （企业默认租户）——proxy 面 200 已证该链工作，**排除**。
2. 用户面路由实勘：公网 root/assets == NodePort 31390 同资产（data-default-skin+chunk/js
   布局=agentui web 实锤）；集群 ingress 无 agentui 根路由=前置为校外 nginx 分发。
3. pod 内 nginx 实证：`go-split.conf=0 字节`+`/api/ catch-all proxy_pass
   https://ai.wust.edu.cn/intellect-kb$request_uri`（静态主机启动期解析，无 resolver 需求）。
4. D10 设计对读：gen-go-split.sh 2026-12-02 收口注释明确「直连 Go+清空身份头→浏览器
   流量必 401」——生产缺的正是这套生成块。

## 2. D1b 发放记录

- 脚本扩展：`scripts/d1b-provision-tenant-keys.mjs` 身份头通道补 `X-Intellect-Service-Token`
  （rag-go 产线已配 RAG_SERVICE_TOKEN，GAP-11 成对强制——实测无令牌则 401
  identity_service_token_invalid）。
- 运行形态：pod 内 `kubectl exec deploy/agentui -- node /tmp/d1b.mjs`（pod env 自带
  AISTACK_ADMIN_API_KEY+BFF_RAG_SERVICE_TOKEN，零 secret 出域）；
  RAG_IDENTITY_HEADERS={"user":"mem_a4e3d7e16e2ad0cb","tenant":"254da14c…","role":"admin"}。
- apply 结果：254da14c=user/key/provider/instanceModels 全 created（服务身份密码打印一次
  于 pod 日志）；0000=user exists/key reuse/provider exists/instanceModels skip（无 key
  secret；kb-0000 实例行本就存在）。
- DB 实证：tenant_model_provider 254da14c×GPUStack ✅；tenant_model_instance
  kb-254da14c（status=1）✅；tenant_model 2 行（embedding+rerank，status='active'）✅。

## 3. 检索回归记录（F-UI-01 修复后的同窗补验）

| 步 | 端点/证据 | 结果 |
|---|---|---|
| 建库 | UI 对话框保存（嵌入预填 defaultModels 字典绕过下拉空显示） | ✅ kb=cd7e88ad… |
| 上传 | 页面 fetch POST /api/v1/datasets/{kb}/documents（IAB 不支持文件选择器,同端点复刻） | ✅ 200 uploaded 1 document+parse_task 自动入队 |
| 解析 | worker 日志 task c00fd61d | ✅ **task indexed chunks=1 tokens=70 dim=2560 → task done**（嵌入实调通过=GPUStack/aistack 已恢复,直探 /aistack/v1/embeddings 200） |
| 检索 | POST /api/v1/datasets/search | ✅ **命中 0.677**（正文本体+positions 返回） |
| 清理 | UI 同款 DELETE /api/v1/datasets/{kb} | ✅ deleted dataset with 1 documents,列表归零 |

解析三轮失败→修复链：轮 1/2=KB 行 embd_id 指网关显示名（providerHint 不匹配）→conf 兜底
失败；**数据修复** tenant.embd_id/llm_id+knowledgebase.embd_id → `…@kb-sync@GPUStack`
（kb-sync 实例自带 api_key+base_url extra；status='active' varchar 语义注意：tenant_model
.status=varchar 'active' 而 tenant_model_instance.status=int 1——双写入方语义并存）。

## 4. 新登记缺陷（另批）

- **F-UI-02（P2）**：gateway 聚合面模型类型丢失（llm-proxy.ts:150 `const modelTypes =
  ['chat']`）。修复选项：A 网关 inference_models 加类型列（Rust 仓+迁移,最正）；B BFF
  聚合按名合并 rag 侧 kb-sync 类型（自包含）；C 前端下拉双源（defaultModels 已有正确
  单数类型）。关联=三套模型体系边界（memory gateway-model-mechanism-analysis）。
- **F-UI-03（P1 治本面）**：tenant 绑定串写入侧用网关显示名（default-model PATCH 流经
  网关聚合数据）→rag 执行面解析断裂。已数据止血；建议 rag ResolveModelEndpoint 增加
  hint-miss 回退（providerHint 无匹配行时降级按 model_name+type 匹配）+写入侧统一复合串
  口径。关联=#20（tenant_membership 同族身份域欠账）。

## 5. 受限注记

- R6-FX-01：**产线缓解是 pod 内手写 conf**——agentui pod 重启时 entrypoint 会用镜像内
  旧版 gen-go-split.sh 重新生成空 conf，F-UI-01 复发。**必须随下一班 agentui 发版
  （v0.8.7 窗口）固化**（本批代码修复已备好，entrypoint 启动即按 RAG_GO_RULES 生成）。
- R6-FX-02：版本串 v0.8.5 显示错位依旧（0.8.6 镜像未 bump,判读铁律家族,v0.8.7 必 bump）。
- R6-FX-03：知识库卡片「0 个文件」计数显示滞后（文档 1 实存,列表页显示 0）——轻微,
  登记不修（doc_count 刷新语义,低优先级）。
- R6-FX-04：外部前置（校外 nginx）分发形态未变（root/api/bff→31390,/api/v1 直连 rag-go
  的 40101 形态已被 pod 内 nginx 回环修复覆盖——公网探针 401=BFF 门已证）。

## 6. 九步闭环声明

调研（注入链四环+公网路由实勘+pod nginx 实证）→根因闭合→代码修复（gen-go-split.sh
RULES 支持+D1b 脚本 GAP-11 配对）→产线缓解（conf 推入+reload+四路探针）→D1b 发放
（dry-run→apply→DB 实证）→回归补验（建库→上传→解析→检索→清理全链）→缺陷登记
（F-UI-02/03）→报告+台账+记忆+推送。
