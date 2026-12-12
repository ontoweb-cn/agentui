# REPORT：P2 退役批（p2-retirement-batch）

日期：2026-12-12 晚 ｜ 九步交付 ｜ spec：spec/p2-retirement-spec.md ｜ 调研：outline/p2-retirement-research.md
范围：dataflow/save-to-memory Go 消费评估 · 影子面删码 · memories 切流

## 1. 结论摘要

**三路调研定案 + 两处改码修复 + memories 切流落地 + 4 文件删码；回归全绿。** 一项诚实暂缓（dataflow 消费方案 B/C）与一项新发现待决（F-S1）。

| 编号 | 事项 | 处置 | 验收证据 |
|---|---|---|---|
| F-M0 | save-to-memory Go 消费 | 🔵结案（灭绝）：纯 REST 替代已在（mem-server POST /api/v1/messages + mem-worker），te.* 零生产者 | 三仓 grep + mem_rest_service.py:919-979 |
| F-D1 | rag-worker 静默误执行 dataflow（比"无消费方"严重） | ✅修复：isDataflowTaskType 闸→诚实失败（rag 仓 context.go） | ingest 包测试绿；worker 新二进制上线 |
| R-B | dataflow 方案 B（dsl-service 转发）/C（内联重建） | 🔵暂缓：8-12 文件跨仓/1500-2500 行+parity 矩阵；生产零 DataFlow 画布 | 调研 §2 |
| F-M1 | kb-platform memory 用户面缺伴签→500 | ✅修复：client.go Call 身份头成对下发伴签（kb-app 仓） | A/B 对照 401/200；直打 500→200 |
| F-M2 | memories 切流 | ✅落地：BFF 规则两条（memories/messages→9381），9 前端调用点全走 Go | 经 BFF 全链 200；kbapp-py.log 无 memories 访问 |
| F-M3 | **切流回归（现场发现）**：getMemory 硬编码 tenant=userID→团队租户记忆 detail 族全 404 | ✅修复：按 joined 租户逐个尝试+userID 兜底（kb-app 仓） | 直打 404→200；经 BFF create→detail→config→update→delete 全 200 |
| F-Del | 影子面删码批 | ✅实施（4 文件）：dataset/file/file2document/models_api.py | 9380 直打四前缀 404；存留面 200 |
| R-A | 其余 9 影子文件暂缓 | 🔵结案注记（阻塞逐条在案：thumbnails 规则/单数 chat 规则/tokens 页/BFF auth 直连/mcp·searches·searchbots·tasks 只差规则） | 调研主题 A 表 |
| F-S1 | 前端 API-Token 页消费 /system/tokens（与 W6 判退冲突，P1 前缀规则后 404） | 🔵待产品决策（下线页面或 rag-go 复刻，store 方法在） | 路 3 调研 |
| R-C | 出站键链对齐试探 | 🔵considered divergence：Go 两键链=刻意契约（管理守卫键不入出站链），既有契约测试拦下，回退 | env_test.go:60-67 |

## 2. 用例执行结果

| 工作流 | 例数 | 结果 |
|---|---|---|
| memory 消费评估 | — | 判定 (a) 灭绝（路 2 定案） |
| dataflow 评估+闸 | — | 方案 A 落地；B/C 暂缓注记 |
| memories 切流 | 9+回归 | 全绿（F-M3 现场修复后） |
| 删码批 | 4 文件+2 存留面 | 全绿 |

## 3. 交付物

- **rag**：internal/ingest/context.go（F-D1）
- **kb-app**：internal/memory/client.go（F-M1）+ handler.go/routes.go（F-M3）+ 4 文件删除（F-Del）
- **dev-loop**（非 git）：start-rag-worker.sh build+exec 改造+WORKER_INDEX 参数化；bff/.env 17 条目
- **agentui**：outline/p2-retirement-research.md、outline/p2-retirement.md、spec/p2-retirement-spec.md、REPORT/证据（本批提交）

## 4. 受限注记（R6）

- **R-D1** dataflow 活体入队探针未做（会造孤儿任务违 R3）；闸以单测+代码为证
- **R-D2** getMemory 逐租户尝试在最坏情况（N 租户全 miss）多 N-1 次 mem-server 往返；本地 2 租户量级无感
- **R-D3** 运维事故三连（go run 挂起/双实例并存/worker 名冲突）全程收口，教训入记忆：**进程判活必须 `ps -ax -o pid,command` 全量枚举，`head -1` 杀进程会漏杀并存实例**
- **R-D4** start-rag-worker.sh 改 build+exec（go run 挂起一次实例）；二进制落 dev-loop/.rag-worker-bin

## 5. 遗留建议

1. F-S1 产品决策；2. 9 影子文件按各自阻塞逐批收口（mcp/searches/searchbots/tasks 四个只差规则一条）；3. dataflow 方案 B 待用量触发；4. webui 9380 直连重指向（本批未动）

## 6. 九步闭环声明

三路调研→手册大纲（并入 spec/调研笔记）→基线（F-M1 对照实验）→spec 预授权门→实施（F-D1/F-M1/F-M2/F-Del + F-M3 现场修复 + R-C 诚实回退）→部署（四服务）→回归全绿→本报告。
