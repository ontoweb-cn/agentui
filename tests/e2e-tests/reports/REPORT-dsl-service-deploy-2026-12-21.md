# REPORT-dsl-service-deploy（D-T6-04 P0+P1）-2026-12-21

> 九步交付（部署轨适配）。范围=阻塞项分析文档的 P0（chart 资产+env provision+零流量部署）
> +P1（kb-platform 切 remote）。P2（RULES 两条/UI 级回归）与 P3（dataflow leg）不在本批。

## 0. 结论摘要

**dsl-service 生产上线完成（P0+P1）**：pod `intellect-rag-dsl-service` 1/1 Running；
`/healthz` boundary=13 real/7 fake+`auth:"token"`（共享 token 姿态）；combined→dsl 跨 pod
NP 实探通过；kb-platform 两键（KB_PLATFORM_DSL_SERVICE_URL/KB_PLATFORM_DSL_AUTH_TOKEN）
在位=agentflow 执行类端点 configured() 激活。四缺陷（F-DSS-01~04）当场修复，五步部署链
（provision→commit→ArgoCD sync→验证）全部走通。

| 缺陷 | 级 | 内容 | 修复 |
|---|---|---|---|
| F-DSS-01 | P1 | image tag 的 quote 写在 tag 段内→`repo:"tag"` InvalidImageName | quote 包整个引用 |
| F-DSS-02 | P1 | DSL_LLM_MODE=production 非法（合法=fake\|real，boot fail-fast） | 改 real |
| F-DSS-03 | P1 | NP Egress 收窄致 DNS lookup i/o timeout（该 CNI Egress 语义异常，ragGo #53-#59 同款） | NP 改 Ingress-only（照 ragGo 先例） |
| F-DSS-04 | P2 | NP from 逐条 range 渲染重复键静默保留最后一条（仅 rag-go 条目存活） | 整列表 toYaml |
| F-DSS-05 | P2 | DSL_JWT_HMAC_SECRET 与共享 token 并存=JWT 态压掉 X-DSL-Token 通道 | 不 provision 该键+data null 补丁删历史键 |

## 1. 用例执行

| 编号 | 验证点 | 结果 |
|---|---|---|
| TC-DSS-R1 | helm 渲染契约（资产四件/checksum/镜像/双探针/DSL_ADDR/envFrom/NP 双调用方） | ✅ ASSERT-ALL-OK |
| TC-DSS-R2 | provision 幂等（首建 8 键→JWT 态修正后 7 键终态） | ✅ PROVISION-OK |
| TC-DSS-P0 | pod 1/1 Running（18m 内历经 4 缺陷修复收敛） | ✅ |
| TC-DSS-P0b | /healthz boundary：13 real（rag 检索/kg/嵌入 verified-dim/minio/redis/llm catalog/model_config/mcp/doc_metadata/settings_reader/agent_retrieval/knowledge_base）+auth:token | ✅ |
| TC-DSS-P1a | combined 容器 env 两键（URL+TOKEN） | ✅ env 实读 |
| TC-DSS-P1b | combined→dsl-service:8099 跨 pod GET /healthz（NP 白名单实测） | ✅ status ok |
| TC-DSS-RO | 回滚口径（enabled=false/删 URL 行再 sync，两键） | 文档化（未触发） |

## 2. 交付物清单

- kb-app `4559bb8`/`c129f05`/`a20ec08`/`09f172a`/`7f2786f`（5 提交，main+simon 双推）：
  helm/templates/dsl-service.yaml + values.yaml dslService 默认块 + values-aiwust 生产块
  + ci/provision-dsl-service-secrets.sh
- 集群：Secret dsl-service-secrets（7 键）；Deployment/Service/NP intellect-rag-dsl-service
- agentui：outline/dsl-service-deploy-research.md + 本 REPORT + 台账刷新

## 3. 受限注记

- R6-DSS-01：UI 级画布执行回归未跑（用户 web 会话过期，R6-FU-01 同款）——API/infra 层
  证据已齐（env 在位+NP 通+healthz real 面），UI 回归待用户会话恢复。
- R6-DSS-02：boundary 的 fake 项（document_store=sqlite+tenant-check/prompts/tokenizer
  word-fit/sandbox/system_settings/tts）=chat 画布内部件，非本批验收域；document_store
  fake 形态是否满足生产画布运行需求=P2 回归时按真实画布用例判定。
- R6-DSS-03：P2 RULES agents/agentbots 两条未加——先盘点 BFF `/agents/*` 后端目标再动
  （applications 模块走网关面与 kb-platform agentflow 面正交）。
- R6-DSS-04：healthz 探针经 dsl-service 自身 sh /dev/tcp 与 combined bash 双路径验证；
  kb-platform 容器内无 curl/wget，raw-socket POST 探针会挂（服务器等 body）——探针一律
  用 GET。

## 4. 遗留建议

- P2：RULES 两条+BFF agents 后端盘点
- P3：dataflow leg（方案 A 已定稿，RAG_GO_DATAFLOW_RUNNER_URL 翻转即通）
- 节点 CNI 升级后：dsl-service NP 可再收窄出向（F-DSS-04 注记在模板内）

## 5. 九步闭环声明

调研（outline 落档）→资产实施（模板/values/provision）→渲染契约断言→部署（4 缺陷
迭代收敛）→P0/P1 验收（boundary+env+NP 三证）→报告+台账+记忆。P2/P3 按里程碑另批。
