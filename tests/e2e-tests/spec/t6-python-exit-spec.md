# T6 生产 Python 交付面退场——Spec(2026-12-17)

> 九步交付批准门产物。计划与参数①②③用户已拍板(nginx sidecar 占位/阶段1 纯配置先行/v0.42.13 随下窗口);本 spec 记录缺陷清单、修复方案与验收口径。

## 1. 执行结果(阶段 1)

- RULES 24→27(tenants/mcp/searches→kb-platform 9381):commit `68408270` 推 agentui main→ArgoCD Synced→pod 滚动→env 27 条生效✅;BFF 冒烟 401(会话门)✅。
- 切流依据史实链:84d64ead(首切)→c71782cd(端点漂移回退,D-T6-08)→83c54f12(D-T6-05b 收口)→本批复切(前置=combined v0.42.12 稳定+membership 16 行)。
- 对拍(TC-T6-P1-01):tenants/searches/mcp py401=go401 ✅;datasets 参照 401=401 ✅。

## 2. 缺陷/缺口清单

| 编号 | 级别 | 内容 | 处置 | 状态 |
|---|---|---|---|---|
| D-T6-A01 | P2 | `rag-token-provider.ts:109` 动态 admin 登录硬编码 getRagBaseUrl()=python,绕 RULES | 修:改 RULES 感知(resolveRagBaseUrl('/api/v1/auth/login')) | 本批修(步骤6) |
| D-T6-A02 | P3 | SPA 直连 3 前缀 version/method/components:python version=404 实测,低频噪声 | 门面默认路由→rag-go;python 实测归档 | 关闭(降级) |
| D-T6-B01 | P1 | 生产 rag-go `minio.bucket`=''→Files/DocumentRead/Upload 路由组未挂载;`RAG_GO_PARSE_STREAM_PREFIX` 未设→parse/stop 未挂载;blocking documents 文档级/files/thumbnails 切流 | 修复=chart 配置:parse prefix=`te`(main.go:759 注释明示生产命名空间)+柜桶值待拍板(P0 R6-P0C-03 遗留:"单桶模型或按 KB 桶解析"未决;生产实态=按 dataset_id 分桶,柜列表=DB 驱动不受影响,仅新上传写入柜桶) | 阶段 2 批,桶值拍板后 |
| D-T6-04(继承) | P2 | agents/agentbots 阻断=dsl-service 生产未部署(镜像已有 v0.42.12) | 部署 dsl-service(独立动作)后切 | 阶段 2 批 |
| D-T6-B02(新) | P3 | rag-go-worker 生产 args=灰度模式(w1e2e+test group,allowProductionQueue=false)——生产无职能,滚动窗口必现 consumer 名 TTL 冲突 CrashLoop(自愈 ~2-4min) | chart `ragGo.worker.replicas: 0`(噪声清理,摄取=python task_executor) | 阶段 2 批 |

## 3. 阶段 2 修复方案(本窗口实施)

kb-app 仓 helm chart(勿动 ArgoCD 语义):
1. `intellect.yaml` 增加 nginx sidecar(image=`swr.cn-north-4.myhuaweicloud.com/ddn-k8s/docker.io/nginx:1.31.6-linuxarm64`,已在集群节点在用):绑 9380,配置由 ConfigMap 渲染——kb-platform 7 前缀(agents|agentbots|memories|messages|searches|tenants|mcp+admin)→`localhost:9381` 保前缀;其余 `/intellect-kb/`→`intellect-rag-rag-go:9382` 剥前缀;healthz/ping 代理 rag-go 深检。
2. python webserver 移影子位:values `HOST_PORT=9385`(entrypoint `${HOST_PORT:-9380}` 已支持)。
3. `ragGo.worker.replicas: 0`(D-T6-B02)。
4. 回滚=sidecar 摘除+HOST_PORT 还原(单 commit revert)。

## 4. 验收口径

- 探针/Ready/svc/ingress diff=仅新增 sidecar 与 env,其余零改动(TC-T6-P2-03)。
- 门面下 27 前缀全矩阵回归(TC-T6-P2-04)+healthz 200×3。
- python 影子位 9385 存活(回滚保底)+翻回演练(TC-T6-P2-05)。
- SPA 走查(用户):数据集/对话/模型/检索/搜索页/分享问答/MCP 设置/租户页。

## 5. 阶段 3(v0.42.13,下窗口)

删码+entrypoint 收尾按 outline/t6-python-exit-research.md §6 边界;前置=阶段 2 验收+D-T6-B01/D-T6-04 解锁残留前缀(或明确弃切清单);runbook=TC-T6-P3-02。
