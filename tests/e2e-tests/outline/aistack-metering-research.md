# aistack-metering 调研笔记(九步交付·步骤1)

- 日期:2026-12-16;模块:D1b 计量审计落地(B2 发放+B3 旁路收口)与 D1a 校验准备
- 主文档:`docs/aistack-model-consumption-analysis.md`(本笔记只记**本次实测增补**,不重复分析)

## 1. 通道与凭据现状

- kubectl 隧道 26444 断,经 `ssh -f -N wust-b`(直连 10.99.24.15)恢复,wust-b-tunnel.conf 可用;wstunnel 2215/2225 链本就在跑
- 本地 `bff/.env` **无 AISTACK key 值**;已从生产 agentui pod 提取 `OV_AISTACK_ADMIN_API_KEY`/`OV_AISTACK_API_KEY` 追加进 `dev-loop/profiles/ov/secrets.env`(600,未回显)——B2 的 aistack 管理凭据就位
- 已有:OV_GATEWAY_TOKEN / OV_RAG_SERVICE_TOKEN(伴签)/ OV_RAG_GO_RULES / IdP·UID 三件

## 2. 网关实况(D1)——只读实测

- PVC `/opt/data/config.yaml` 与 values-aiwust 完全一致:`model.base_url=https://ai.wust.edu.cn/aistack/v1`、`default=Qwen3-30B-A3B-Instruct-2507`、无 api_key 字段(key 走 env OPENAI_API_KEY ✓)
- **`members.inference.identity_mode: "off"`**(拨档时直接改此文件;seed-init 只在缺失时播种,文件已存在,改后滚动生效)
- **DB registry 全空**:`inference_providers=0 / inference_models=0 / provider_api_keys=0`(intellect-postgres-0,user=intellect,db=intellect)——聊天执行面纯静态层
- `INTELLECT_SECRET_KEY` 在 env(provider_api_keys AES-GCM 可用,D2 时无需补)
- ⚠️ 网关 **2 副本**(6458c45796-92mzg/mr7c6)——2026-12-09 run split 已知隐患回归,登记不处理

## 3. RAG 侧实况(B1 输入)——只读实测

- 租户仅 3:`00000000000000000000000000000000`(Intellect Enterprise Default)/ admin's Kingdom / mem_3c53f7c5442ed83d
- `tenant.embd_id/llm_id/rerank_id` **全空**;`knowledgebase` 仅 4 个且全是 probe 探测残留(probe10699/10454/9650/8832),`embd_id` 全空,全部 tenant=0000
- `tenant_model_provider=3`(0000:Ollama/Builtin/OpenAI)但 `tenant_model_instance=0`、`tenant_model=0`
- **结论:生产无真实业务 KB 资产投运;全部 embedding 调用走 service_conf 共享 fallback**(D1b 旁路现实坐实,"先立规矩后放业务")
- RAG PG=intellect-rag-postgres-0,user=intellect,db=intellect_rag

## 4. aistack 实况——只读实测(admin key 验证可用)

- 26 条 model-routes;ready 面:embedding **qwen3-embedding-4b ✓ / Qwen3-Embedding-8B ✓**、reranker **Qwen3-Reranker-8B ✓**、llm ready 12+(Qwen3-30B-A3B-Instruct-2507/…/MinerU2.5-Pro/Qianfan-OCR 等);未 ready 10+(GLM-5.3-Flash/bt-generator/qwen3.5-122b 等)
- 全部 `access_policy=authed`、owner=平台 principal(1)
- users 20+(真名用户/ia-intellect-cli/admin),**无 svc-kb-* 命名冲突**
- 关键实现事实(`routes/api_keys.py:174-200` 实读):**admin "All" 模式铸 key → owner_principal_id=NULL(钉 admin reach)**;要 key 归属租户服务身份,**必须以 svc 用户本人登录后铸**——runbook 第 2 步按此修正(原"admin Org act-as"表述作废)

## 5. C1(webui 版本)——已核

- 生产 webui 镜像 `20261207-118-1c6f72d3-4bd634abf0d5`;pod 内 `api/members.py:3844`、`api/streaming.py:3615` **含 identity_mode 实现** ✓(行号与本地仓 3858 微差,构建略旧,实现在)
- C2-C4 需真实用户 access token(OIDC 登录),本机无现成——受限注记,灰度窗口前完成

## 6. B3 依赖链(关键路径)

- 摄取 worker=`deploy/intellect-rag-rag-go-worker`,镜像 **v0.42.9-arm64**(Helm chart intellect-rag-0.1.1,managed-by Helm),env 仅 `RAG_GO_SERVICE_CONF=/app/conf/service_conf.yaml`
- **门控代码(3a8e68d2d)不在 v0.42.9 内**→ B3 的 env 现在设了也无效(无害);真实生效需下一次 rag-go 发版滚动 worker。窗口策略:本窗口设 env(预置)+ 发放(B2,纯 API/DB 面,不依赖发版),门控生效随下次发版

## 7. 环境事件(R6 登记,与本研究无关)

- intellect-rag(python)两 pod 0/1、connector-sync 六 pod 0/1 堆积、rag-go 双 RS 一 pod 0/1、aihub 一 pod 0/1、postsync-verify 0/1——生产既有故障噪声,发版前需另行处理(非本模块)
