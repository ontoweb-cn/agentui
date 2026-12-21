# dsl-service 生产部署（D-T6-04 P0/P1）——调研笔记与实施决定（2026-12-21）

> 九步交付步骤 1 产物。阻塞项分析=docs/dsl-service-deploy-blockers-2026-12-21.md。

## 部署对象事实（逐项核实）

- **镜像**：`intellect/dsl-service:v0.42.16-arm64`（dsl 提版线 bb2df8b；Jenkinsfile.release
  dsl-service stage 在册）；构建=ci/build-dsl-service.sh（CGO=0，daemon 安全模式同 rag-go）
- **镜像布局**：bin=/usr/local/bin/dsl-service（ENTRYPOINT 已设）、WORKDIR=/app、
  **conf 整目录烘焙 /app/conf**（DSL_CONF_DIR=/app/conf 同源，含 service_conf/all_models/
  models/llm_factories）、uid 65532、readOnlyRootFilesystem 语义（conf 只读）
- **端点**：POST /run、POST /stream(SSE)、POST /cancel、**GET /healthz（匿名，boundary
  real/fake 表）**——探针与验收的天然仪表
- **boot env**（grep 实证 30+）：核心=DSL_RAG_DSN/DSL_REDIS_URL/DSL_RAG_ENGINE=infinity+
  INFINITY_URI/DB/PG_PORT/DSL_MINIO_ENDPOINT+ACCESS/SECRET+REAL_MINIO/EMBEDDING_*/RERANK_*/
  DSL_AUTH_TOKEN+DSL_JWT_HMAC_SECRET/KB_IDENTITY_MODE=uid/DSL_LLM_MODE/RAG_LIVE/KG_CHAT_LIVE*/
  SANDBOX_PROVIDER_TYPE/DOCMETA_LIVE/DSL_METADATA_STRICT/DSL_CONF_DIR/RAGFLOW_CONF_DIR
  （boot 自动从 conf 目录推 RAGFLOW_CONF_DIR=model_catalog 逻辑）
- **鉴权**：dsl-service 读 DSL_AUTH_TOKEN；kb-platform dslClient 发 `X-DSL-Token` 头
  （KB_PLATFORM_DSL_AUTH_TOKEN→回退 DSL_AUTH_TOKEN，config.go:233-239）
- **prod 网络坐标**（wust-b 实测）：intellect-rag-postgres:5432/intellect_rag（worker-db
  Secret 同 DSN 复用）、intellect-rag-redis-svc:6379（rag-go-secrets INTELLECT_REDIS_ADDR/
  DB/PASSWORD）、intellect-rag-infinity:23817（db=default）、intellect-rag-minio:9000
- **minio/模型目录源**：Secret `intellect-rag-rag-go-conf` 的 service_conf.yaml minio 块
  （user=intellect_rag/host=:9000/bucket=intellect-cabinet）+llm_factories.json+映射件
  ——provision 脚本从此提取，dsl-service 自带 conf 亦有目录
- **kb-platform 切流键**：KB_PLATFORM_DSL_SERVICE_URL+KB_PLATFORM_DSL_AUTH_TOKEN
  （加进 combined 容器 env=values intellect_rag.env 块+token 经 dsl-service-secrets
  envFrom 注入）；`DSL_BACKEND=local` 现值=**vestigial**（kb-app 代码零读取，
  canvas_backend 已随退役批删除）
- **DNS/安全先例**：ragGo.dnsNameservers（CNI ClusterIP:53 策略异常绕行，
  values=172.17.25.87/103.119/104.146）照抄；seccompUnconfined 仅 CGO=1 需要
  （dsl-service CGO=0→RuntimeDefault 即可）；NP 入向=combined(intellect-rag)+rag-go
  （未来 dataflow leg）→8099

## 实施决定

- chart=kb-app `helm/templates/dsl-service.yaml`（Secret+Deployment+Service+NP，
  enabled 门，checksum 注记，探针 GET /healthz）
- values.yaml=dslService 默认块（enabled false）；values-aiwust=enabled true 块
- Secrets=集群侧 provision 脚本 `ci/provision-dsl-service-secrets.sh`（幂等：token/hmac
  生成、DSN/redis/minio/embedding 从既有 Secret/conf 提取，零明文输出）
- P1 切流=combined env 三键（KB_PLATFORM_DSL_SERVICE_URL/KB_PLATFORM_DSL_AUTH_TOKEN[
  envFrom dsl-service-secrets]/DSL_BACKEND 移除 vestigial 值）→滚动→
  kb-platform→dsl-service /healthz 探活+执行端点不再 configured-guard 拒绝
- UI 级画布执行回归=R6 受限（用户 web 会话，同 R6-FU-01 口径）
