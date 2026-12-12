# 测试大纲：全 Go 摄取 + 新成员投影（go-ingest-cutover）

日期：2026-12-12 ｜ 手册：docs/go-ingest-cutover-manual.md ｜ 调研：outline/go-ingest-cutover-research.md

## 组头声明

- **截图目录**：results/go-ingest-cutover/（证据=命令输出存档+日志节选；D-4 登录走查补 UI 截图）
- **前置依赖**：九进程态（task_executor 将停）；测试成员 ragcutover-e2e 存量会话可用
- **隔离（R3/R5）**：新数据 e2e-ing- / e2e-ens- 前缀；夹具=小 txt 文档；新成员用后留存（网关无删除 API）
- **R1 口径**：上传/解析/检索走 BFF（浏览器等价通道）；注册 fixture 经 API（前端无注册页，R6 注记），
  登录与 users/me 走真实 UI/浏览器等价
- **R6 预声明**：混流边界（dataflow/memory 无消费方）、CGO=0 PDF 降级、专用 parser 回落 naive

## 用例矩阵

### 组 1：parse control 装配（F-G2）

| 编号 | 目的 | 操作 | 预期 | 优先级 |
|---|---|---|---|---|
| TC-ING1-01 | 装配生效 | rag-server 重启后查 rag-admin.log | `parse control assembled stream_prefix=te`（或等效行），不再有 unavailable WARN | P0 |
| TC-ING1-02 | parse 路由挂载 | POST /proxy/v1/datasets/{id}/documents/parse（存量 UNSTART 文档） | 非 404/非 "not configured"；入队成功 | P1 |

### 组 2：全 Go 解析链（F-G1/G3/G4 主验证）

| 编号 | 目的 | 操作 | 预期 | 优先级 |
|---|---|---|---|---|
| TC-ING2-01 | worker 上线 | 启动 rag-worker，读启动日志 | 能力位 parse/chunk/embed/index/index_tasks 全 true；object_storage=minio(rag-go-files) | P0 |
| TC-ING2-02 | 上传自动入队 | BFF 建库 e2e-ing- + 上传 txt（带 embedding_model） | 文档自动出 UNSTART→RUNNING（不再依赖手工 ingest） | P0 |
| TC-ING2-03 | Go 解析全链 | 轮询文档至 DONE | progress=1、chunk_num≥1；worker 日志 parse→chunk→embed→index 痕迹；**无 "Can not find file"** | P0 |
| TC-ING2-04 | 检索命中 | POST /proxy/v1/retrieval（新库+问句=夹具原文） | code:0 命中新 chunk 内容（Go 建索引可查询） | P0 |
| TC-ING2-05 | 手动 ingest/parse/stop | ingest 重跑一次 + stop 一次 | 各返回 code:0；stop 后进度消息含 [Canceled] 或状态收敛 | P2 |
| TC-ING2-06 | 停机边界取证（R6） | dataflow/run 探针（可选只读型） | 按边界声明记录（无消费方），不作为 FAIL | P2 |

### 组 3：documents 面切流（F-G3）

| 编号 | 目的 | 操作 | 预期 | 优先级 |
|---|---|---|---|---|
| TC-ING3-01 | documents 规则生效 | BFF POST /proxy/v1/documents/ingest | rag-admin.log 命中 /api/v1/documents/ingest 200（不再落 9380） | P0 |
| TC-ING3-02 | 落点回归 | 组 1/P1 批既有面五连打 | 全 200 落点不变 | P0 |

### 组 4：D-4 新成员 ensure-on-miss 真机

| 编号 | 目的 | 操作 | 预期 | 优先级 |
|---|---|---|---|---|
| TC-ENS1-01 | 注册 fixture | POST /api/bff/auth/register（e2e-ens-member，display_name 带真名） | code:0/201；网关 member 建成（R6：API fixture） | P0 |
| TC-ENS1-02 | UI 登录 | login-next 表单登录新成员 | 跳转主页，会话 cookie 签发 | P0 |
| TC-ENS1-03 | ensure 路径 | 首调 GET /proxy/v1/users/me | code:0（102 消失）；user 行建成（SQL 只读取证：auth_provider=intellect-team） | P0 |
| TC-ENS1-04 | 自愈 enrich | 等 syncer tick 后再调 users/me | nickname=注册 display_name、email 真实（identity 镜像回填） | P0 |
| TC-ENS1-05 | 可见性旁证 | 新成员 GET /proxy/v1/datasets | 200 空列表或可见集（membership 由 ensure 建，非 seed） | P1 |
| TC-ENS1-06 | 重复调用稳定 | 连调 users/me ×2 + datasets ×1 | 昵称不被打回（幂等） | P1 |

## 执行顺序

基线取证（P1 批已留 P0 证据）→ 组1（rag-server 重启后）→ 组2（worker 上线后）→ 组3（BFF 重启后）→
组4（独立工作流）→ 既有面回归收尾。证据落 results/go-ingest-cutover/。
