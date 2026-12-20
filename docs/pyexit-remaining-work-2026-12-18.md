# T6/摄取域未完成功能清单（2026-12-18 时点）

> 权威对账清单,随批次滚动更新。上游链路=REPORT-t6-python-exit-2026-12-17.md(§15-17)
> +REPORT-native-worker-arm64-2026-12-18.md+REPORT-wd-release-rewire-2026-12-18.md
> +docs/ingest-go-wave6-parse-chain-analysis.md(v2)。
> 生产现状基线:python 进程=仅 task_executor;rag-go=SourceDispatch 37 源唯一同步执行方;
> v0.42.13 生产在跑;v0.42.15 列车已完(提版 b126507);W-D 出图轨全链就绪(builder 双镜像
> 在 Harbor:工具链 d9fdbb24/full ecde9799;release 脚本双闸回补+本地重放四轮绿)。

## 临界路径主线(#1→#8=python 进程归零)

| # | 项 | 性质 | 状态 | 备注 |
|---|---|---|---|---|
| 1 | arm64 Jenkins 节点 `~/ragflow-native-libs` 固化核验 | 人工/运维 | ⬜ | 词典束(marker rag/huqie.trie)+模型;脚本 fail-fast 带指引(R6-WDR-01)。**工程化消解备选**=词典束 bake 进 -full+脚本宿主→镜像回退(消节点状态依赖,待拍板) |
| 2 | Jenkins 真实列车首跑 | 运行验证 | ⬜ | 本地重放 4 轮绿;节点环境(dpkg/网络/路径)未实证新脚本 |
| 3 | v0.42.16 四仓 tag+列车起跑 | 用户决策 | ⬜ | 四仓 simon 已就绪;**main vs simon 差异待同步**(本批提交均走 simon) |
| 4 | preflight 生产勘验 | 工程/运维 | ⬜ | 现产 pod(CGO=0)即可跑:流积压/任务分桶/dataflow 计数;caps 五真须 v0.42.16 pod |
| 5 | dataflow 未清任务处置 | 用户决策 | ⬜ | blocker=dataflow_unfinished>0 → python 排干或确认弃用(翻转=判死,F-D1) |
| 6 | **四键翻转**(R6-DEP-04) | **用户拍板** | ⬜ | replicas 1/te/生产组/allowProductionQueue;规程已归档 kb-app values ragGo.worker 注释块 |
| 7 | 并行观察窗 | 运行 | ⬜ | python task_executor 在线回滚窗口(同组先认领者处理);验活=真实任务 Go 侧完成 |
| 8 | python task_executor 退役 | 工程 | ⬜ | entrypoint `--disable-taskexecutor` flag 已在(2026-12-18 核实);翻转 combined args→**python 进程归零** |

## 并行拍板(#9/#10)

| # | 项 | 性质 | 状态 | 备注 |
|---|---|---|---|---|
| 9 | dataflow runner Go 消费接线 | 工程(另批) | ⬜ | dsl pipeline 编排底座已移植(20 测绿,含 Run 端到端);缺 rag 侧 te.* 消费+F-D1 guard 改造 |
| 10 | 或:确认生产零 dataflow 使用→直接退役该任务族 | 用户决策 | ⬜ | 拍板材料=生产 DB 查询(task 行 dataflow* 计数+canvas 面 dataflow 管道使用)——与 #5 同源 |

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
| dsl sync-runner run 模式真 sink | 悬置待定 | ⬜ | rag-go SourceDispatch 已是生产唯一同步执行方;Path B 独立 runner 必要性待重估 |

## 生产部署面遗留(T6 台账)

| 项 | 性质 | 状态 | 备注 |
|---|---|---|---|
| dsl-service 生产部署 | 运维+拍板 | ⬜ | agents/agentbots 切流前置(D-T6-04);镜像已有 |
| UI 走查+生产观察窗 | 用户操作 | ⬜ | v0.42.13 起挂 |
| F-S1(system tokens 页 vs W6 冲突) | 产品决策 | ⬜ | 长期挂起 |

## 加固批(2026-12-18 新登记)

| 项 | 性质 | 状态 | 备注 |
|---|---|---|---|
| combined/Dockerfile.rag-go tiktoken wget `;` 链加固 | 工程(小) | ⬜ | F-WDR-03 同形状(吞 wget 失败,v0.42.14 世代潜伏,生产靠运维表掩盖);rag-go 独立镜像轨已根治(COPY 仓根) |
| -full 镜像维护节奏 | 可选 | ⬜ | go.mod crate 升级后重建(自动回退已兜底,重建只为保列车时长) |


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

## 判定口径注记

- python 归零判定=combined pod 进程清单仅剩引擎侧零进程+task_executor 消失
  (实证口径同 v0.42.13 §15:`ps` 输出无 python 业务进程)。
- 翻转回滚=revert 四键再 ArgoCD sync(python 未撤前无损,#8 之后回滚=恢复 args 再 sync)。
- 观察窗时长沿用先例口径:RULES 切流 D10=双跑 ≥1 周;worker 翻转建议 ≥1 个自然摄取周期
  (连接器 CronJob 5min 节奏+真实文档 parse 全链)且零 5xx/零 honest-fail。
