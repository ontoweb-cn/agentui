# Spec：P2 退役批（p2-retirement-batch）

日期：2026-12-12 晚 ｜ 状态：**用户预授权三项实施**，范围按调研裁决定稿
调研：outline/p2-retirement-research.md ｜ 三路探查（memory 灭绝判定/dataflow 全链/删码证明+切流就绪度）

## 缺陷清单与处置

| 编号 | 事项 | 处置 |
|---|---|---|
| F-D1 | rag-worker 不识别 dataflow 类型→**静默误执行**（DSL 忽略、错误 chunks 入库；比"无消费方"更严重） | ✅已实施：context.go 加 isDataflowTaskType 闸（dataflow/dataflow_rerun）→诚实失败（R6-B4-2 语义），编译+测试绿；worker 重启生效 |
| F-M0 | save-to-memory Go 消费 | 🔵结案（灭绝）：queue_save_to_memory_task 是纯 REST 替代（mem-server POST /api/v1/messages），te.* 无 memory 生产者；消费等价物=mem-worker。无需实现 |
| F-M1 | kb-platform memory 用户面出站缺伴签→守卫 401→500（切流阻塞） | ✅已实施：client.go Call 内身份头成对下发 X-Intellect-Service-Token（ServiceToken() 按请求解析 KB_PLATFORM_MEM_SERVICE_TOKEN→MEM_SERVICE_TOKEN），编译+测试绿 |
| F-M2 | memories 面未切流（Python 唯一活跃消费面） | ✅实施：BFF 规则 +`/api/v1/memories=9381`+`/api/v1/messages=9381`（**两条缺一不可**，段边界匹配；前端 9 调用点全有 Go 孪生），BFF+kb-platform 重启 |
| F-Del | 影子面删码批 | ✅实施（4 文件）：dataset_api.py/file_api.py/file2document_api.py/models_api.py（全切 9382 且 Go 全覆盖、agentui/webui 零消费）；9380 重启生效 |
| R-A | 其余 9 影子文件暂缓删（各阻塞在案） | 🔵结案注记：document_api（thumbnails 规则+webui 直连）/chat_api（/chat 单数规则）/system_api（tokens 页 vs W6 冲突+webui storage-config）/user_api（BFF auth 直连 9380×6）/mcp/searches/searchbots/tasks（Go 就绪只差规则）/bot_api（同前）；_generation_params 随 chat_api |
| R-B | dataflow 方案 B/C（dsl-service 转发/内联重建） | 🔵暂缓：跨仓 8-12 文件/1500-2500 行+parity 矩阵；生产零 DataFlow 画布；恢复触发=用量出现 |
| F-S1 | **新发现**：前端 API-Token 设置页消费 /system/tokens 三条（api.ts:301-305→setting-api 页）——与 W6 判退冲突，P1 system 前缀规则后该页 404 | 🔵结案注记（待产品决策：下线页面或 rag-go 复刻三条——store 方法在） |
| R-C | B5 出站 bearer 链"少 MEM_SERVICE_API_KEY" | 🔵considered divergence：Go 侧刻意两键链（MEM_SERVICE_API_KEY=管理守卫拼写，宿主键与守卫键可不同）——契约测试在案（env_test.go:60-67），对齐 Python 三键链反而弱化分离；回退本次试探改动 |

## 实施清单（步骤 6 残余）

1. ~~F-D1~~ ✅ ｜ ~~F-M1~~ ✅（含一次链对齐试探→回退，R-C）
2. bff/.env：RAG_GO_RULES += memories/messages 两条（17 条目）
3. kb-app：git rm 4 影子文件（scoped）+ 9380 重启
4. 重启：kb-platform（F-M1）→ rag-worker（F-D1）→ BFF（规则）
5. 回归大纲见 outline/p2-retirement.md

## 验收口径

- memories 面经 BFF 全 9 调用点走 9381（kbapp-py.log 不再出现 /api/v1/memories）
- kb-platform 直打 memories 列表 200（F-M1 消除 500）
- 9380 上 4 影子前缀 404（删码生效）；memories/searchbots/messages 存留面不受影响
- rag-worker 重启后 ingest 链回归（e2e-ing-go 夹具检索）
- dataflow guard 以单测+代码为证（活体入队会造孤儿任务，R6）

## 提交（scoped，未推送待令）

- rag：internal/ingest/context.go（F-D1）
- kb-app：internal/memory/client.go（F-M1）+ 4 文件删除（F-Del）
- agentui：批资产（手册/大纲/spec/REPORT/证据）
