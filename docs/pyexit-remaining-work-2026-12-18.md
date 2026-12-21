# T6/摄取域未完成功能清单（2026-12-18 立,12-20 刷新临界路径达成,12-21 终态盘点:未完成项 19 条五域分组）

> 权威对账清单,随批次滚动更新。上游链路=REPORT-t6-python-exit-2026-12-17.md(§15-17)
> +REPORT-native-worker-arm64-2026-12-18.md+REPORT-wd-release-rewire-2026-12-18.md
> +docs/ingest-go-wave6-parse-chain-analysis.md(v2)
> +**REPORT-pyexit-critical-path-2026-12-19.md(#1→#8 主执行批+12-20 跟进批四项)**
> +REPORT-pyexit-ragtree-2026-12-20.md(rag py 563→70/kb-app py 归零/B 组判定)。
>
> **2026-12-20 产线独立核验(本机 wust-b 隧道实测,非转录)**:
> - worker pod=`intellect-rag-go:v0.42.16.9-arm64`,args=`-stream-prefix te -group
>   intellect_svr_task_broker -i $(POD_NAME) -allow-production-queue`(四键活体)
> - combined pod=`kb-combined:0.42.16`,args=`--disable-datasync --disable-taskexecutor`
> - combined /proc 全扫进程=entrypoint+rag-server+kb-platform,**零 python 进程**
> - worker 日志=`ingest pipeline assembled` 五 caps 全 true+`production_queue=true`
> - preflight(v0.42.16.9 pod 内复跑存档):caps 五真;te.0.common xlen=15/Pending=0/Lag=0;
>   dataflow_unfinished=0;memory_unfinished=0;failed_by_type={"":16}(历史默认型,非阻塞);
>   **零 blocker**
> - RAG PG 实测:total_tasks=19(全默认型);**dataflow 任务全历史=0 行**;
>   user_canvas=73 行,唯一 dataflow canvas=`测试智能体创建1`(3c8fa130f7,零执行)

## 临界路径主线(#1→#8=python 进程归零)——**全部达成 ✅**

| # | 项 | 状态 | 达成证据 |
|---|---|---|---|
| 1 | 节点词典/模型固化 | ✅ | 工程化消解:词典烤入镜像(full-r3+infinity r3,D-PCP-17d/23),节点宿主状态依赖消除 |
| 2 | Jenkins 真实列车首跑 | ✅ | kb-app-release **#153 六段全绿 SUCCESS(43m57s)** |
| 3 | v0.42.16 四仓 tag+列车 | ✅ | tag 已切(rag=bb215a4f 等,含 12-18 管道重写,ancestry 实证 YES);v0.42.16→.9 镜像链 |
| 4 | preflight 勘验 | ✅ | 零 blocker+五 caps 全 true(12-19 首跑+12-20 本机复跑存档) |
| 5 | dataflow 未清处置 | ✅ | dataflow_unfinished=**0**(无任务可排干) |
| 6 | 四键翻转(R6-DEP-04) | ✅ | 12-19 用户拍板;values 四键+产线 args 实证(见顶部) |
| 7 | 并行观察窗 | ✅ | TASKEXE 双名/S4-04 pending 0;三格式验活成立后退役 |
| 8 | python task_executor 退役 | ✅ | combined `--disable-taskexecutor`+**12-20 /proc 实扫零 python** |
| — | E 验活 | ✅ | 三格式 Go 全链:txt=3/md=6/**pdf=86 chunks(DeepDoc Native)**+检索 200 命中(similarity 0.678) |

**python 归零(最终目标)达成。** 生产摄取=Go worker(0.42.16.9)单执行方;交付面 0.42.13 已退;
连接器同步=rag-go SourceDispatch;跟进批 D-PCP-24(Consume 超时)/23(词典烤入)/21(checksum
注解)/19(UI 串行上传)四项全部上线。

## 并行拍板(#9/#10)——材料齐备,建议已成型

| # | 项 | 状态 | 判定 |
|---|---|---|---|
| 9 | dataflow runner Go 消费接线 | ✅ **代码落地(2026-12-21)** | 方案 A 双侧实现:rag(metadata 三缝/Load 穿透开关/handler 调度+leg/配置缝 RAG_GO_DATAFLOW_RUNNER_URL 空=零行为变化/caps.Dataflow)+dsl(POST /ingestion/pipeline/run 执行端点+三测绿含 R-DSS-15 判定)。**生产生效=v0.42.18+ 列车**(本轮代码晚于 v0.42.17 提版线)+worker env 两键;dsl 仓 dsl=83b15f0/rag 仓 rag=0b1e6ceee 已推 |
| 10 | 或:确认零使用→退役该任务族 | **判定=保持 F-D1 诚实失败守卫** | 不删 guard(保护任何潜在 rerun 不被静默损坏);**数据卫生已执行(2026-12-20 建议批)**=测试 canvas 3c8fa130f7 及其版本行归档删除(全量 JSON 备份=/tmp/canvas-backup-full.json,user_canvas 73→72,dataflow canvas 归零) |
| — | 决策固化 | ✅ | rag `internal/ingest/context.go` F-D1 注释落拍板(#9 暂缓/守卫保留/产品化三步同窗),ab8fb8504;回归测试=ingest_test.go F-D1 用例(已在库) |
| — | 前置联动 | ✅ 前两步已走 | 三步同窗=①dsl-service 部署(P0+P1+P2 ✅)→②#9 接线(代码双侧 ✅)→③F-D1 改造(=leg 内置形态:URL 翻转即激活)。**生产生效=v0.42.18+ 列车+worker env 两键** |

## 未完成任务清单终态盘点（2026-12-21，20 条六域分组=当前权威口径；12-21 晚增第六域）

> 对上方各批次表的终态收敛口径：开放项全部收敛到下表，上方批次表保留为达成/判定史档。

### 一、dataflow 产品化收尾（三步同窗第三步）

| # | 项 | 触发/前置 | 责任 |
|---|---|---|---|
| 1 | ~~v0.42.18 翻转~~ → **v0.42.19 翻转完成**（2026-12-21：列车 #160 SUCCESS 24.6min+四镜像 v0.42.19 上产[rag-go server+worker/dsl-service v0.42.19/combined 0.42.19/mem]+worker env 两键在位+日志 "dataflow runner wired"+caps 五真） | ✅ | **dataflow leg 生产激活**；RAG_GO_DATAFLOW_RUNNER_URL 落 ragGo.env 块（首版误入 combined 块已修）；F-DSS-06=Node 192.168.1.184 CNI 挡 ClusterIP:5432→重排到 .40 收敛 |
| 2 | dataflow 首解析生产者面：canvas 保存→入队（python queue_dataflow 已删；rerun API=当前唯一入队点） | 产品面出现（与 dsl-service UI 面齐） | 工程（另批） |
| 3 | LLM 组件画布专项验证（Extractor/Compiler 经 dsl-service 执行） | #1 翻转后 | 工程 |
| 4 | 带图 pdf 画布用例（媒体缓存跨进程验证） | 同上 | 工程 |

### 二、dsl-service P2 残项（12-21 批：#6/#7/#8 已收口,仅 #5 待会话；详见 REPORT-ledger-cleanup-p2p3-2026-12-21.md）

| # | 项 | 触发/前置 | 责任 |
|---|---|---|---|
| 5 | UI 级回归三合一：画布执行回归+R6-FU-01（.9 滚动后 UI 检索回归）+agentflow 执行五类端点矩阵 | **用户 web 会话** | ✅ **12-21 检索回归全链走通+F-UI-01 根因修复完成(详见 REPORT-f-ui01-fix-d1b-retrieval-2026-12-21.md;发现批=REPORT-ui-regression-f-ui01-2026-12-21.md)**:①**F-UI-01 根因闭合**=backend-context 注入链无罪,真根因=agentui pod 内 nginx go-split.conf 0 字节(gen-go-split.sh 只读 RAG_GO_PREFIXES,生产只配 RAG_GO_RULES)→`/api/v1/*` 落 `^~ /api/` catch-all 直连 RAG_API_UPSTREAM 无身份头→rag-go 40101;**代码修复**=gen-go-split.sh 补 RAG_GO_RULES 消费(32 块 D10 回环+auth/version 公开直通),**产线缓解**=pod 内 conf 推入+reload 四路探针全 PASS,**浏览器终验**=登录态 models/datasets 双 200;⚠ R6-FX-01=缓解是 pod 内手写 conf,**pod 重启即复发,必须随 v0.8.7 发版固化**。②**检索回归补验 ✅**=UI 建库(e2e-regr-1221b,嵌入预填绕过下拉空显示)→上传 200(自动入队)→解析 task indexed chunks=1 dim=2560(**嵌入实调通过=GPUStack/aistack 已恢复**)→**检索命中 0.677**(正文本体)→UI 同款 DELETE 级联清理归零。③**D1b 真实发放 ✅**=脚本 GAP-11 服务令牌配对扩展+self-test 12/12→pod 内 dry-run→apply:254da14c 四步全 created(DB 行实证),0000 幂等跳过。④**F-UI-02(P2 新登记)**=网关聚合面模型类型全 chat(llm-proxy.ts 硬编码,aistack-sync PUT 不带类型,网关无类型列)→建库嵌入下拉空显示,修复需设计决策(网关加列/BFF 合并/前端双源)。⑤**F-UI-03(P1 数据已止血)**=tenant/KB 绑定串指向网关显示名→rag ResolveModelEndpoint providerHint 不匹配→解析断链;数据修复=`…@kb-sync@GPUStack`(旧值留痕),治本=hint-miss 回退+写入侧统一(另批,关联 #20)。⑥画布执行回归+agentflow 五类端点矩阵=仍待会话(本次=R6-FU-01 检索面) |
| 6 | boundary fake 件 chat 语义判定（prompts/tokenizer word-fit/document_store——chat 画布经 remote 路径的产出质量） | #5 同窗 | 工程 |
| 7 | RULES 活体路径探针（R6-DW-03：pod bash 非 bash 态探针受限；机制级证据已足） | 探针工具面恢复 | 工程（小） |
| 8 | BFF `/agents/*` 后端与 agentflow 面的前端消费面盘点（哪些前端页面吃哪路） | #5 同窗 | 工程 |

### 三、摄取/连接器域另批（12-21 批：#10/#13 结案、#11 代码落地 rag fbc7d77c0、#9 设计定稿；详见同 REPORT）

| # | 项 | 量级 | 备注 |
|---|---|---|---|
| 9 | knowledge_compile Go 化 | 大（~8700 行/16 文件） | **详细设计方案定稿=docs/knowledge-compile-go-design-2026-12-21.md**（P1 调度机械 mindmap 等价迁移/P2 structure+tree/P3 wiki+LLMMergeDecider/P4 事件；落点=rag internal/kcompile 新包；实施=需求触发） |
| ~~10~~ | ~~连接器缺口迁移~~ | ✅ **结案=映射文档化**（12-21 核验） | rag `internal/upstream/syncer/connector` 49 件**已含全部映射目标**（s3/s3_compatible/r2/oci_storage/azure_blob/mysql/postgresql/rdbms_query）——python blob/rdbms 用况=配置映射非代码缺口；dingtalk_ai_table=保留（B8）。无代码工作 |
| 11 | kb.parser_id 回落 | 小 | `connectorsync/runner.go:580` 注记在案 |
| 12 | B 组生产生效核验 | ✅ | **v0.42.19 上产**（worker/server/dsl-service 三镜像 12-21 实证）——chunker_dispatch 腿+词典束随镜像生产生效；B1/B5/B8/B9=保留项 |
| ~~13~~ | ~~dsl sync-runner run 模式真 sink~~ | ✅ **判定=不建**（12-21 收口） | rag-go SourceDispatch=生产唯一同步执行方（37 源+CronJob 活体）已实证；sync-runner 保持 report 模式作勘验工具；run 模式真 sink=永久搁置（双执行方风险>收益） |

### 四、运维/基础设施

| # | 项 | 触发 | 备注 |
|---|---|---|---|
| 14 | 节点 docker 18.9 升级 | 运维窗口 | 升级后关 ragGo.seccompUnconfined+移除 D-PCP-17d 缝+dsl NP 可再收窄出向（R-DSS-13） |
| 15 | worker checksum chart 设计改进 | 另批 | D-PCP-21 绕过已生效 |
| 16 | -full 镜像维护节奏 | 可选 | crate 升级重建（自动回退已兜底） |
| 17 | keychain hub 登录态恢复 | 用户手动 | puller robot 覆盖个人条目 |

### 五、产品决策挂起

| # | 项 | 备注 |
|---|---|---|
| 18 | F-S1（system tokens 页 vs W6 冲突） | 长期挂起 |
| 19 | 评测框架 evaluation_service.py（B1 保留） | 有需求时再议形态 |

### 六、身份/租户域（12-21 晚新登记，源起模型页三缺陷批+REPORT-ui-regression-f-ui01）

| # | 项 | 性质 | 备注 |
|---|---|---|---|
| 20 | uid 同步成员在 rag tenant_membership 无行（同步链欠账） | 工程（中）+设计 | **根因**：uid/SSO 同步链（kb-app ensure-shell 语义）只建 per-user 租户行，从不给企业租户 0000 建成员行→rag-go 各 owner 门（如 SetTenantDefaultModel，pyexit 评审 S-1 加的门）对同步成员全数拒绝。**已止血**（2026-12-21 数据修复：0000 补 3 条 owner 行[4 个 gateway admin，1 个已有]，SQL 存档 /tmp/rag-owner-fix-2026-12-21.sql；UI 选模型 40401 即时解除）。**欠账**=同步链 admin→owner 映射（kb-app issuance/ensure-shell 给 enterprise tenant 的 admin 建行）+裸/mem_ 双形态 id 约定固化；**触发条件**=新增 admin、新租户面扩 owner 门时必踩；关联=REPORT-ui-regression-f-ui01-2026-12-21.md（F-UI-01 同族：那边=GET 40101 身份链，这边=PATCH 40401 owner 门） |
| 21 | memories 页全员 500（mem-go 身份闸断裂，v0.42.19 上产后触发） | 运维拍板+伴签链工程 | **根因双断裂**（2026-12-21 晚诊断）：①`MEM_IDENTITY_SOURCE=db` 身份闸开启，但投影（intellect_rag.identity_*）只有 uid 租户 254da14c（8 用户/16 行）——BFF 注入租户 **0000 零行**+本地成员（simon/Admin）零行→`identity_unknown_user`（mem-go 日志实锤）；②伴签不对称老欠账实锤：`MEM_UID_ASSERTION_PUBLIC_KEY` 未下发（mem-go 启动 WARN：uid requests will be rejected）且 aud 不对齐（BFF 签 kb-app vs mem-go 期望 mem）→断言通道全线不可用。**形态**=HTTP 200 信封 code:500（BFF 日志全 200 的观测盲区）。**✅ 已止血（2026-12-21 晚，用户拍板 A）**：secret 删 MEM_IDENTITY_SOURCE（身份闸回 header-trust，备份=/tmp/mem-secrets-backup-2026-12-21.yaml 远端节点）+ 下发 uid-signer 公钥三键（MEM_UID_ASSERTION_PUBLIC_KEY 推导自 signer 私钥/MEM_UID_EXPECTED_AUD=kb-app/MEM_UID_EXPECTED_ISSUER=https://ai.wust.edu.cn/uid-assertion）+ rollout——启动 WARN 消失，全链重放 code:0。残余=B 立项（见 #22）。 |
| 22 | 伴签链闭环（#21 止血后的真修工程，e2e-recheck"伴签不对称"正主） | 工程（中） | **九步交付批已执行（2026-12-21 晚，REPORT-uid-assertion-chain-2026-12-21.md，用户批准 Spec 后连续执行）**：①rag-go 三键=运维已预置（rag-go-secrets 公钥与 signer JWKS 逐字一致+iss/aud 已配）真实验证通过；②kb-platform 三键已下发（intellect-rag-env-config：KB_UID_ASSERTION_PUBLIC_KEY+KB_UID_JWKS_URL[KeyRing 支持轮换]+KB_UID_ASSERT_ISS）+rollout（新 pod 曾落病变节点 .184 按 F-DSS-07 解法重排至 .22）；③投影补齐 17 行（identity_tenant 0000+identity_user 4 本地成员 stripped+identity_membership 12[4 owner+8 normal]，source=local 不受 uid sync 触碰）+**MEM_IDENTITY_SOURCE=db 已回开**（重放 code:0+负路径 bogus 身份被拦=闸真守门）；④MEM_ADMIN_KEY 代码已落 kb-app e98042f（KB_MEM_ADMIN_KEY 专用键，缺省回落业务键=线上字节级不变，键切换随列车）；⑤契约文档=docs/uid-assertion-chain-manual.md（四面矩阵+三铁律+故障对照）。**签名级正向验证**：signer 私钥铸 Ed25519 JWS→mem-go 验签通过（200 code:0）；负路径=坏签名 401 uid_assertion_invalid（验签器真拒）。**残余（唯一，另批小改）**：BFF wust-sso 标准登录流不产 idp session（IDP_SESSION_COOKIE 仅 /auth/idp/callback 流设置）→生产断言尚未流动（legacy 头通道承运中，零拒绝）——BFF 登录流接入 idp token store 后链路全通。 |

**结构判断**：临界路径（python 归零）已终结；当前主干=dataflow 产品化（#1-#4 依赖 #5 用户会话）与 dsl-service P2 收口；#9-#13 均为需求驱动的另批，无临期风险；#20/#21/#22（身份/租户域）——#20 已止血待同步链治本，#21 已止血闭环，#22 服务侧已闭环待 BFF 登录流小改（残余单条）。

## schema 审计迁移批（2026-12-21 v0.42.19 窗口，REPORT-schema-audit-v04219-2026-12-21.md）

- **审计**：黄金 DDL（internal/bootenv/baseline_postgres.sql,44 表）vs 生产 62 表全量三面
  对拍——分歧=**task 缺 name/tenant_id 两列+task_tenant_id 索引**（其余零分歧；prod 多出
  18 张 Go-era 表=登记不处置）；根因=cutover 快照后 python-era peewee 迁移未在 PG 重放。
- **增量迁移**：internal/bootenv/migrations/2026-12-21-task-name-tenant-id.sql（四句，全
  可空列+IF NOT EXISTS=幂等零锁；空库快照语义未动）——**已实施**（ALTER×2+CREATE INDEX
  产线实测）+全量复核**零分歧**+迁移后服务活体（kb ping/rag healthz/dsl healthz）。
- **列车**：v0.42.19 四仓 tag 已切→kb-app-release **#160**（TAG=v0.42.19）触发监控中。

## 摄取域另批(不阻塞 python 归零)

| 项 | 性质 | 状态 | 备注 |
|---|---|---|---|
| knowledge_compile Go 化 | 工程(大,~8000 行/16 生产文件) | ⬜ | canvas 编译面(wiki/structure/tree) |
| ~~CV 布局识别~~ | **已被 W-D 解决** | ✅ | DeepDoc native analyzer+模型 bake 进 v0.42.16 运行镜像(det/layout/tsr/rec+W2_MODEL_DIR) |
| docling/mineru/paddleocr 专业解析外部服务化 | 另批 | ⬜ | 服务化形态需拍板 |

## 连接器域残项

| 项 | 性质 | 状态 | 备注 |
|---|---|---|---|
| kb.parser_id 回落 | 工程(小) | ⬜ | rag `connectorsync/runner.go:580` 注释明示"wave4 接线时补"(KB 行读取 fallback) |
| 三缺口连接器适配 | 工程(中) | ⬜ | blob→s3 系/rdbms→postgresql 系/dingtalk_ai_table→上游 dingtalk 通道形态 |
| dsl sync-runner run 模式真 sink | 悬置待定 | ⬜ | rag-go SourceDispatch 已是生产唯一同步执行方;Path B 独立 runner 必要性待重估(dsl python 面已退役 149→27,runner=Go 二进制不受影响) |

## 生产部署面遗留(T6 台账)

| 项 | 性质 | 状态 | 备注 |
|---|---|---|---|
| dsl-service 生产部署 | 运维+拍板 | ✅ **P0+P1+P2 已上产**(2026-12-21) | P0+P1= pod 1/1+healthz 13 real+auth:token+NP 实通;**P2=RULES agents/agentbots 两条已生效(agentui pod env 32 条实证)+boundary fake 件判定完结**(R-DSS-15:摄取画布不消费 DocumentStore,真实画布链测试为证)。UI 级回归=R6-FU-01 同款受限待用户会话。分析/实施/评审=docs 三文档(REVIEW §5 整改二轮) |
| UI 走查+R6-FU-01(.9 滚动后 UI 级检索回归) | 用户操作 | ⬜ | 用户 web 会话过期未重跑;.8→.9 仅 worker 侧差异,.8 已验结果继续有效 |
| keychain hub 登录态恢复 | 用户手动 | ⬜ | puller robot 覆盖了个人 docker login 条目 |
| F-S1(system tokens 页 vs W6 冲突) | 产品决策 | ⬜ | 长期挂起 |
| 节点 docker 18.9 升级 | 运维 | ⬜ | 升级后关 ragGo.seccompUnconfined+移除 D-PCP-17d 缝 |

## 加固批(2026-12-18 新登记)

| 项 | 性质 | 状态 | 备注 |
|---|---|---|---|
| ~~tiktoken wget `;` 链加固~~ | 工程(小) | ✅ | rag-go 轨=根治(COPY 仓根);combined Dockerfile.combined 实测 `&&` 链(12-20 核查)无同形状风险 |
| worker checksum 注解 chart 设计改进 | 工程(小) | ⬜ | D-PCP-21 绕过(rollout restart)已生效;chart 侧改进另批 |
| -full 镜像维护节奏 | 可选 | ⬜ | go.mod crate 升级后重建(自动回退已兜底,重建只为保列车时长) |
| mem 镜像构建 --load(F-DR-09,f916a4c) | 工程(小) | ✅ | agent 默认 builder 漂移 container 驱动后自检 docker run 找不到本地镜像;#74 实证已修 |


## pyexit-ragtree 批（2026-12-20，本文登记项的对账增量）

> 用户令「参考 RAGFlow 迁移 intellect-rag 561 py；不能迁移出清单」→ 九步交付 +
> 同夜 C 组删码批。rag=`815705725` / kb-app=`e4d6fbb` 双推 gitee；现行口径
> rag `docs/pyexit-ragtree-manual.md`，REPORT=rag `tests/e2e-tests/reports/REPORT-pyexit-ragtree-2026-12-20.md`。

| 本文关联项 | 本批进展 |
|---|---|
| python 归零（进程面 #8 已完成） | **镜像面归零**：combined 出图链去 python（Dockerfile.combined 删 builder/venv/wheel；kb-app build.sh 删 uv 组装段），boot 链 Go 化（bin/bootenv：dsn/secret/黄金 DDL ensure-db，schema 494↔494 零差异）；R6=runtime-base 基座解释器另批 |
| 门禁静默失守风险 | **清零**：四闸 check-*.py→cmd/gatecheck（对拍零差异）、werkzeug 改冻结向量、迁移锁契约快照化（python 缺失不再静默 SKIP） |
| python 源树保留问题 | **定案并执行**：563→70 口袋（B 组 spec/协议锚/oracle/golden 工具），kb-app python 面 24 文件归零（删除顺序契约履行）；不可迁移 9 类清单=manual §4 |
| 连接器域残项 | 不变（dingtalk_ai_table 入 B 组 backlog B8） |
| B 组 backlog（新登记 9 项） | B1 评测框架/B2 13 分块模板/B3 音频悬空接线/B4 title_chunker/B5 resume/B6 figure/B7 chunk_feedback 向量层/B8 dingtalk/B9 SM4——排期另批 |

## B 组迁移判定批（2026-12-20，承上表「B 组 backlog」行的对账增量）

> 用户规则：对照上游 RAGFlow Go 实现——有 Go 解决方案的项参考迁移并删 python，没有的保留。
> 上游真源=fork tag `upstream-lock-b05535a8c`。判定依据=agentui
> `tests/e2e-tests/outline/bgroup-migration-research.md`；Spec=`spec/bgroup-migration-spec.md`。

| 项 | 判定 | 本批处置 |
|---|---|---|
| B2 13 分块模板 / B3 音频 / B4 title_chunker / B6 figure | 上游**有** Go（15 模板注册表+10 chunker 组件+Image2Text 图注链） | **迁移**（A2 窄缝同步）：上游 `ingestion/component/{schema,globals,chunker}`+父包闭包+`chunkcache`+`service/billing`+`rag/prompts`+`modelcontext`+storage(裁剪) 同步入 rag `internal/upstream`；窄 `runtime` shim（不引 eino）；`ingestpipeline` 新分块腿 `chunker_dispatch.go`（分派表=模板 JSON 实证：qa→QA/table→Table/manual→Manual/one·picture·audio→One/paper·book·laws→Title/presentation→Page/email→Token/tag→General）；storage 缝=worker 装配注入 objstore 适配器 |
| B1 评测框架 | 上游**无**（ONTOWEB 自研，上游 harness evals≠KB 评测） | **保留** `evaluation_service.py`（注记：python API 面已删、零消费方） |
| B5 resume | 上游**无**（python 树已删、Go 零对应；extractor "resume"=断点续跑误命中） | **保留** resume 树 9 文件+`rag/nlp/{__init__,surname}.py` 依赖闭包 |
| B7 chunk_feedback | python 已于 C 批删净、Go httpapi 已有面 | **已闭环**注记，无动作 |
| B8 dingtalk_ai_table | 上游**无**连接器（仅 channels/dingtalk 聊天通道） | **保留** `dingtalk_ai_table_connector.py` |
| B9 SM4 | 上游零 SM4 | **保留** `crypto_utils.py` |
| rag/nlp/query.py | `internal/lexical` 生产已等效替代 | **删**（零消费方） |
| rag/flow 主体 | 上游 Go pipeline 全量+我方 ingestpipeline 在产 | **删** |
| 协议锚 task_executor.py | B2/B3 迁移后锚死 | **删**（行号注释转历史指针，C 批先例） |

**删码=43 py，口袋 70→27**。坑与纪律：①上游组件父包=互联整体，闭包收敛按 build 误差全顶层同步（29 文件）；②glebarez(go-sqlite)+modernc 双注册 "sqlite" 驱动=同时链接即 panic（kgraph 先例注释在案）——**生产二进制仅链 glebarez 无险**，测试二进制统一改 glebarez 空导入（ingestpipeline handler_test 先改）；③full-r3 builder=commit 镜像 ENTRYPOINT=/bin/sh，docker run 须 `--entrypoint /bin/bash`（F-NWD-12 再+1）；④golden 再生成器三件 import 被删模块——黄金件已入库，再生成前置=`git checkout <本批删码前提交> -- rag/app rag/flow rag/svr`（冻结程序先例）。B 组残余=resume（B5）与评测（B1）保留、tag 模板的 LLM 词条抽取不随本批（chunk 形状已走 General）、媒体 ASR/图注模型分派腿随闭包在库（media_dispatch/dispatch_model），生产生效随 v0.42.17+ 列车(12-21 列车在备:rag F-DR-08=e9d13a5a1 build-native tar 注入
补 --no-same-owner/--no-same-permissions,fork 供料目录 chmod EPERM 已修)。

## dsl python 退役判定批（2026-12-20，REPORT-dsl-python-retirement-2026-12-20.md 对账增量）

> 用户令(承 B 组批规则):dsl python 面对照上游删码。净变化 **149→27 py**,根 pyproject.toml+uv.lock 删除。

| 项 | 处置 |
|---|---|
| 删 122 py | 引擎本体 47+工具 24+沙箱客户端族 10+引擎测试 21+parity harness 15+providers 测试 7(+comparator 邻件恢复 1) |
| 保留 27 py | executor_manager 沙箱服务 18(上游无、独立部署件,Go SelfManaged provider 契约对端)+安全测试 3+compare_runs.py 归一化器 1+守护/邻件 5 |
| 闸⑧→**闸⑫** | Go-only 语料回归建成:`ci/run_corpus_regress.sh`(36 语料×cmd_runparity 进程内 harness→入库黄金件 diff;四轮归一化收敛)——双引擎对拍保护以 Go 语料闸续命 |
| 评审轮 | P1 死脚本簇 5 个已删+P2×2 落地(SANDBOX_API_KEY 占位 fail-fast+闸⑫ 接线三连绿) |
| 台账联动 | 连接器域/保留清单注记已随本段刷新;**dsl python 面退役=摄取/agent 双域 python 面全部收口**(rag 27 口袋+kb-app 0+dsl 27+mem 3) |

## 邻域完成（非本清单域,一句带过）

agentui 0.8.4 网关同步激活批(REPORT-v083-gateway-sync-2026-12-20)+D1b 租户 key 发放工具批
(REPORT-d1b-provision-2026-12-20,真实发放未执行)——aistack/网关域,详见各自 REPORT。

## 判定口径注记

- python 归零判定=combined pod 进程清单仅剩引擎侧零进程+task_executor 消失——
  **2026-12-20 /proc 全扫实测通过(entrypoint+rag-server+kb-platform,零 python)**。
- 翻转回滚=revert 四键再 ArgoCD sync;#8 之后回滚=删 extraArgs 的 --disable-taskexecutor
  行再 sync(values 注释块已载,含 conf 路径 D-PCP-05 口径)。
- 观察窗先例口径:RULES 切流 D10=双跑 ≥1 周;worker 翻转实际=12-19 翻转+三格式验活同日
  完成,12-20 复核零 pending/零 blocker——稳定。

**身份域增量（2026-12-21 uid-sync-guard 批，kb-app 随本批提交）**：①同步器 detectForeignRows——每轮扫非本源 identity_user 行（人工 SQL 行 source='local'）WARN+identity_conflict(foreign_source_row/cross_source_identity) 记账（#20 人工行与 uid 行双身份并立从"静默"转"台账可见"）；②ensureTenant fail-closed——新 env KB_IDENTITY_EXPECTED_TENANT_ID（values-aiwust seed=254da14c…），租户缺失拒随机建行/不一致报错（A1 R-04 落码）；③dsl 断言三键（DSL_UID_EXPECTED_ISS/AUD gitops 面+DSL_UID_ASSERTION_PUBLIC_KEY provision 从 rag-go-secrets 复制）——产线实跑留发版窗（先 provision 后 helm upgrade，F-DSS 纪律）。分析底档=docs/uid-team-sync-mechanism-and-conflict-analysis-2026-12-21.md；REPORT=tests/e2e-tests/reports/REPORT-uid-sync-guard-2026-12-21.md。

**身份域增量二（2026-12-22 发版窗执行批，REPORT=REPORT-uid-release-window-2026-12-22.md）**：①provision 实跑=9 键齐（dsl 断言公钥武装）+脚本 F-UDS-05 实锤修正（缺键→重建轮换的死代码分支，双会话合流 b8e43f1：缺键→增量 patch/重建仅限首建+token 丢失；增量路径活体验证 token 不变）；②tenant_role 重投双轮（backfill-sync 0 drift→0.42.21 消费 users=11→owner 落 identity_user）；③Phase 3c 执行即回滚——停用段早于 owner 物化=F2 权限回归实证（两用户暂跌 normal）→立即恢复（effective owner ×2 实证）；④**owner 物化 blocked=F-UOU-01 实锤修正**：uid 模式 !fullSnapshot 短路使 full-mode sweep 死代码+0.42.21 refresh 无 sweep→显式 holder 增量/全量轮均不物化；修复=b8e43f1（refresh sweep+并集）含于 v0.42.22——**四镜像未出图（Jenkins tag webhook 失效，pull-test 实锤）**→触发通道三选一（Jenkins SSO 直点/gitee re-invoke/re-tag）→出图后执行序=bump-prod manifest→argocd sync 双 app→启动全量物化→重跑 3c 停用段→全链回归；⑤Phase 2 部署清单已被并行会话实建（agentui-secrets 三键+交换链 env 全通）——仅剩灰度键翻转（0.8.7 班车依赖）；⑥detectForeignRows 产线活体首证（每轮 4 foreign rows WARN+cross_source ×2 记账）。**当日终态收口（全部完成）**：⑦v0.42.22 三 job 已构建 SUCCESS（#166/#73/#79——早前"webhook 失效"判断为误判，pull-test 跑在构建完成前）；⑧提版三锚点管道自动落+dslService 补提版 ddd65d1（v0.42.19→v0.42.22-arm64）+argocd sync（admin 密码通道）→**三 rollout 全落**（combined 0.42.22/dsl v0.42.22-arm64/mem v0.42.22-arm64）；⑨**owner 物化产线首证**（0.42.22 refresh sweep：Simon Gu/刘俊 uid 行 owner enabled=1+刘俊旧 normal 行正确停用）；⑩**Phase 3c 完成**（人工行 ext enabled_local=0+membership 软删+销账维持→effective 终态=owner 全由 uid 行承载；Admin/intellect 系统行保留 R6-R11）；⑪provision 第三缺陷链 F-UOU-03 修复（patch payload 引号撕碎+PEM base64 换行→tempfile 纪律+base64 -w0，产线活体验证 9 键+PEM 在位+dsl pod 三键）；⑫0.42.22 上全链回归（建库删库归零+三端点 200）。**#20 双身份冲突结构性终结：owner=uid 主数据行，人工直插通道退役。**

**身份域增量三（2026-12-22 R6-PR-02/03 核验+忘记密码评估批，REPORT=REPORT-uid-smtp-forgot-closure-2026-12-22.md）**：①R6-PR-02=已实现且产线活体验证（门户 系统设置→邮件通知 TAB：SMTP 表单+测试发送+模板预览+统计已发送 9 封=uid SMTP 运营中；nav 门控 role:admin+orgScope）；②R6-PR-03=已实现（RoleEditor 权限网格 grantable=操作者权限集+POST /api/roles {permissions} upsert；platform_admin 已含 person:password:reset scope_all）；③**忘记密码闭环评估**：管理员重置通道闭环✓（门户重置+uid SMTP 已发 9 封）；**自助忘记密码断链**——auth（Casdoor）provider 表 0 条 SMTP provider+账号 email 数据质量（simon 同名双账号其一空 email/1302031 错挂 simon@wust.edu.cn）→自助打通清单=auth SMTP provider 配置+email 治理+登录项可见性核验（运维/数据面动作）；过渡口径=忘记密码走管理员重置通道。门户密码重置动作已提交（e3b8cfdd，随 0.8.7 班车）。

**身份域增量四（2026-12-22 SMTP 同步批，uid 006648a+87a856d/agentui 9a8733b7，REPORT=REPORT-uid-smtp-auth-sync-2026-12-22.md）**：①uid IdP HTTPClient 增 UpsertSmtpProvider+EnsureApplicationSmtpBinding（get-providers 按 Name 幂等定位/get-application 解码 map 只改 providers 键避免重复 JSON 键不确定语义）；②UpdateSmtpSettings 尾部 best-effort 钩子+SmtpSettingsView.AuthSync+开关 UID_SMTP_SYNC_AUTH（缺省 true）+UID_SMTP_SYNC_APPS（缺省 uid-portal）+UID_SMTP_SYNC_PROVIDER_OWNER（缺省 admin）；③agentui SMTP 页 auth_sync 状态行+契约字段；④单测 7 例+双仓回归全绿；⑤产线验证随 v0.6.14/0.8.8 班车（口径=SMTP 保存→auth provider 行+application.Providers 绑定实查→真实忘记密码流端到端）。
