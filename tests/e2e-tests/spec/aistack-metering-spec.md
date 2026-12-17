# aistack-metering Spec(九步交付·批准门)

- 日期:2026-12-16;状态:**待批准**(生产写操作全部在此门后)
- 上位文档:`docs/aistack-model-consumption-analysis.md`;调研:`outline/aistack-metering-research.md`

## 1. 范围

**做**:D1b 一次维护窗口闭环——B2(0000 租户 aistack 服务身份+key+kb provider instance 发放)、B3(摄取 worker `RAG_GO_EMBEDDING_FALLBACK_TENANTS` 预置,真实生效随下次 rag-go 发版)、可选绑定(0000 的 embd_id,人工显式)。
**不做**:D1a 拨档(单独灰度窗口,C2-C4 全绿前不动);同步器(D2 待拍板);probe 残留 KB 清理;生产既有故障(python rag 0/1、connector-sync 堆积等)。

## 2. 调研结论(详情见 outline)

1. 网关 PVC config.yaml=values 实况(静态腿已 rollout);`members.inference.identity_mode:"off"`;DB registry 全空;`INTELLECT_SECRET_KEY` 在位
2. 生产无真实业务 KB 资产(4 KB 全 probe 残留、绑定全空)→ embedding 全走共享 fallback;**D1b 价值=业务投运前立规矩**
3. aistack ready 面:embedding×2(qwen3-embedding-4b/Qwen3-Embedding-8B)、reranker×1(Qwen3-Reranker-8B);users 无 `svc-kb-*` 冲突;admin key 已提取落盘(secrets.env)
4. **runbook↔现网检视差异(步骤3 产物)**:
   - 差异①:admin 直铸 key → `owner_principal_id=NULL`(钉 admin reach);**必须以 svc 用户本人登录铸 key**(`routes/api_keys.py:174-200` 实读,`user_name` 字段仅展示)
   - 差异②:kb 侧写入通道=rag-go API(`profiles/ov/raggo-relay.py` stdio 中继)+ 身份头/伴签(OV_RAG_SERVICE_TOKEN);DB 直插为兜底(R6 注记)
   - 差异③:instance base_url **必须尾斜杠** `https://ai.wust.edu.cn/aistack/`(GPUStack 工厂 v1-append 语义)
   - 差异④:D1a 拨档=改 PVC `/opt/data/config.yaml`(uid 1000 可写)+ `rollout restart deploy/intellect-gateway`(seed 只播种缺失,checksum 不刷文件);gateway=ArgoCD app `intellect-team`(chart intellect-0.7.5,replicas=2 ⚠️ run split 隐患在)

## 3. B1 策略表(草案,待批)

| 租户 | 资产实测 | 发放 | fallback 白名单 |
|---|---|---|---|
| `0000…0000` 企业默认 | 4 probe KB | ✅ `svc-kb-enterprise` + key(名 `kb-enterprise`)+ instance `gpustack-aistack` | ✅(probe/系统任务继续走共享 key) |
| admin's Kingdom | 0 | ❌ 暂不 | ❌(无资产,fail loud 无影响;投运前须先发放) |
| mem 租户 | 0 | ❌ 暂不 | ❌ 同上 |

绑定模型(0000):embedding=`qwen3-embedding-4b`(与现役 service_conf 同名,维度无迁移风险)、rerank=`Qwen3-Reranker-8B`(可选绑定,见 §5-O3)。

## 4. 生产变更清单(批准后执行)

**B2-1 aistack 建服务身份**:`POST /v2/users` `{username:"svc-kb-enterprise", password:<openssl rand 生成,落 secrets.env>}`(Local source 必带密码;仅 USER principal,不建 Org——不依赖 GPUSTACK_INTELLECT_ENABLED)
**B2-2 以 svc 身份铸 key**:Local 登录端点(执行时以 /docs 实测,候选 `POST /v1/auth/login`)→ token → `POST /v2/api-keys` `{name:"kb-enterprise", scope:"INFERENCE", allowed_model_names:["qwen3-embedding-4b","Qwen3-Reranker-8B"]}`;key 值落 secrets.env,不回显
**B2-3 kb 侧 instance 行**(raggo-relay → rag-go API,0000 身份头+伴签):`POST /api/v1/providers`(GPUStack,已有则幂等跳过)→ `POST /api/v1/providers/GPUStack/instances` `{instance_name:"gpustack-aistack", base_url:"https://ai.wust.edu.cn/aistack/", api_key:<svc key>}` → `POST .../instances/gpustack-aistack/models` 两个模型(embedding/rerank 各一,带 max_tokens=8192)。API 通道失败兜底=DB 三表直插(R6 注记,需对齐 rag-go 写路径的附加字段)
**B3 env 预置**:`deploy/intellect-rag-rag-go-worker` 增 env `RAG_GO_EMBEDDING_FALLBACK_TENANTS=00000000000000000000000000000000`(v0.42.9 不读此 env=无害;真实生效随含 3a8e68d2d 的下次 rag-go 发版)
**O3 可选绑定**:`UPDATE tenant SET embd_id='qwen3-embedding-4b@gpustack-aistack@GPUStack' WHERE id='0000…'`(显式人工动作,非自动;Python 引擎与 Go worker 两链同格式;回滚=恢复空值)

**回滚**:DELETE instance/models 行(aistack key/user 保留待清理或同删)、env 移除并滚动 worker、embd_id 恢复空。全程无不可逆操作;key 泄漏面=新 key 仅 INference scope+模型白名单。

## 5. 用例矩阵(执行=步骤6-8)

| 编号 | 用例 | 级别 | 时点 |
|---|---|---|---|
| TC-AM-1-01 | B2-1/2:svc user 创建+登录+铸 key,key owner=svc principal | P0 | 窗口 |
| TC-AM-1-02 | B2-3:instance 行创建+models 行;失败重试≤2 次后降级 DB 直插(R6) | P0 | 窗口 |
| TC-AM-2-01 | 绑定后(若 O3 批准):以 0000 身份触发一次 embedding(rag-go retrieval 探针)→ aistack metered_usage 按 svc principal 出行 | P0 | 窗口 |
| TC-AM-2-02 | B3:env 在 worker pod 可读;旧镜像下无行为变化(健康/摄取无错) | P1 | 窗口 |
| TC-AM-3-01 | 回归:现有 4 probe KB 检索/摄取链路不受影响(0000 白名单放行) | P0 | 窗口尾 |
| TC-AM-3-02 | 回归:网关聊天健康(config 静态腿未触碰) | P0 | 窗口尾 |
| TC-AM-3-03 | rag-go 发版后补验:非白名单租户 fallback 响亮失败(构造仅限测试租户,或以 admin's Kingdom 只读探针) | P1 | 发版日(受限注记:跨窗口) |

## 6. 窗口计划

- **D1b 窗口**(本次,B2+B3+可选 O3):变更面=aistack 1 user+1 key、kb 3 表行、worker env×1、可选 SQL×1;回滚全绿;预计 30 分钟
- **D1a 灰度窗口**(另开):C2-C4 四项校验全绿 → 改 PVC `identity_mode:"off"→"token"` → rollout restart gateway → 观察回退 warning → require;**C2 需真实用户 access token(请求用户提供或授权临时登录)**
- rag-go 发版(含门控)随家族下一次发版,不在本窗口

## 7. 批准请求(4 项)

1. **B1 策略表**按 §3 批准/修改
2. **B2-1/2/3 生产写**执行授权(aistack 建号/铸 key、kb 三表行;凭据用已提取的 admin key 落盘件)
3. **O3 绑定**是否本窗口执行(推荐执行:计量验收 TC-AM-2-01 依赖它;不执行则该项转受限注记)
4. **B3 env 预置**批准(v0.42.9 下无行为变化)

## 8. 受限注记(R6)

- R6-1 C2-C4 未执行:无真实用户 access token(§6 D1a 窗口前置)
- R6-2 TC-AM-3-03 跨窗口:依赖 rag-go 发版
- R6-3 登录端点形态待实测:/v1/auth/login vs /v2/login(以 aistack /docs 现场为准)
- R6-4 B2-3 若 API 通道(伴签/身份头)不通,降级 DB 直插——需先读 rag-go AddModel 写路径补齐附加字段(create_time 等),R6 登记
- R6-5 生产既有故障噪声(python rag 0/1、connector-sync×6 堆积、gateway replicas=2、aihub 0/1)——不在本模块处理,建议另开任务
