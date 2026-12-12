# 测试大纲：切流 P1 缺陷批（cutover-p1-batch）

日期：2026-12-12 ｜ 手册：docs/cutover-p1-batch-manual.md（agentui）｜ 调研：outline/cutover-p1-batch-research.md

## 组头声明

- **截图目录**：results/cutover-p1-batch/（本批为服务/契约级验证，证据以 命令输出存档 + 日志节选 为主，
  UI 用例（TC-CUT5）补截图）
- **前置依赖**：九进程全绿（SERVICES.md 台账）；测试成员 ragcutover-e2e/E2eLocal-20261212；
  pgsql 客户端只读取证（R1 允许诊断性只读）
- **隔离（R3/R5）**：所有新建数据带 `e2e-p1-` 前缀，用例末尾删除；共享夹具（parity 数据集）只读
- **原生弹窗**：本批无文件上传，不涉及
- **R6 现状口径**：见各用例标注；报告专节汇总

## 用例矩阵

### 组 1：BFF 16 前缀规则落地

| 编号 | 目的 | 操作 | 预期 | 优先级 |
|---|---|---|---|---|
| TC-CUT1-01 | files 面走 9382 | BFF 会话 GET /api/bff/proxy/v1/files（分页 1） | code:0；rag-admin.log 出现 `GET /api/v1/files` | P0 |
| TC-CUT1-02 | 原规则面回归 | datasets/agents/tenants/memories/models 五连打 | 全 200，落点不变（log 核对） | P0 |
| TC-CUT1-03 | 旧对象可见性（R6） | files 列表找 e2e-test.md（Python 时代多桶对象） | 不可见 → R6 注记（夹具级损失，重传口径） | P2 |

### 组 2：身份投影（users/me + nickname）

| 编号 | 目的 | 操作 | 预期 | 优先级 |
|---|---|---|---|---|
| TC-CUT2-01 | users/me 投影 | BFF 会话 GET /proxy/v1/users/me | code:0；nickname=RAG Cutover E2E（或非 mem_ 合成值）；email 真实 | P0 |
| TC-CUT2-02 | tenants nickname | GET /proxy/v1/tenants | 列表行 nickname 真实 displayName，非 mem_ 前缀 | P0 |
| TC-CUT2-03 | ensure 幂等不打回 | 二次调 users/me + memories 各一次后复查 user 行 | nickname 保持真实值（ON CONFLICT 不再打回） | P1 |
| TC-CUT2-04 | 身份头安全回归 | 直打 9382 users/me 无凭证 / 伪 X-Intellect-User | 401（不因 ensure 放宽鉴权） | P0 |

### 组 3：覆盖缺口结案（调研修正：两项伪缺口 + system 规则扩平）

| 编号 | 目的 | 操作 | 预期 | 优先级 |
|---|---|---|---|---|
| TC-CUT3-01 | chatbots 列表结案（R6） | GET /proxy/v1/chatbots 复测 | rag-go 40401 信封（上游从未有 list 路由，双侧一致 404）→ R6 注记归档 | P2 |
| TC-CUT3-02 | retrieval 真语义验收 | ①POST /proxy/v1/retrieval（parity 数据集+真实问句）②POST /proxy/v1/datasets/{id}/search | ①code:0 chunks 命中正确内容（chunk_test 移植验收）②UI 检索测试链 200 | P0 |
| TC-CUT3-03 | system 前缀规则 | 规则扩 /api/v1/system→9382 后：version/ping/config/healthz/stats | version 返回 dev 串（铁证）；全部 200；tokens 判退 R6 | P1 |

### 组 4：低危观察项整改

| 编号 | 目的 | 操作 | 预期 | 优先级 |
|---|---|---|---|---|
| TC-CUT4-01 | created_by 结案（R6） | 只读 SQL 取证既有数据集 created_by + Python 源码对照 | 双侧同为 tenant_id 语义（非缺陷）→ R6 注记 | P2 |
| TC-CUT4-02 | imt_ 静默 | memories 调用一次 → tail kbapp-py.log | 无 "load_user from jwt got exception"+"No APIToken found" 两连 warn | P2 |
| TC-CUT4-03 | status 键名 | GET 9381 /api/v1/platform/status（admin Bearer） | dependencies 含 `postgres: ok`，无 `mysql` | P2 |

### 组 5：DSL 执行面活体（R1 UI 驱动）

| 编号 | 目的 | 操作 | 预期 | 优先级 |
|---|---|---|---|---|
| TC-CUT5-01 | kb-platform→dsl hop | 浏览器 /agents 建agent（e2e-p1-agent）→开画布→组件调试 | 调试请求 200；kb-platform/dsl 日志命中（X-DSL-Token 链）；dsl healthz 边界注记 | P1 |

## 执行顺序

组1 → 组2 → 组4（重启后批次）→ 组3 → 组5（UI 最后，破坏性/新建数据收尾）。
每用例证据落 results/cutover-p1-batch/，命名 `<TC编号>-<步>-<序>.<txt|png>`。
