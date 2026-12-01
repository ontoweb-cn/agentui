# B6d / G12 / G13 调研笔记（九步交付 · 步骤 1）

> 日期：2026-12-01 | 模块：`b6d-g12-g13` | 主仓：`agentui`（前端为主）
> 需求行：#176/#180/#201/#205/#210/#211/#212（G10）+ #144（G12）+ #132（G13）
> 上游方案：`tgc-aihub-web/docs/requirement-mapping.md`；G13 语义见 `hiedu-menu-placement-analysis.md` §3.1

---

## 1. 结论摘要（逐行现状）

| 行 | 需求 | 现状 | 判定 |
|---|---|---|---|
| 176 | FAQ 高级搜索（标准问/发布状态/知识分类/相似问/创建时间） | 后端 `GET /documents` 支持 `keywords`/`run`/`create_time_from,to`/`metadata_condition`；前端有 `documentFilter` 拉选项；**无高级搜索 UI** | **D-G10-1 缺 UI** |
| 201 | 文档高级搜索（+创建人/失效时间） | 同 176；kb-app 文档表**无失效时间字段** | **D-G10-2 缺 UI；失效时间为字段缺口** |
| 180 | FAQ 下载导入模板 | **完全没有** | **D-G10-3 缺** |
| 205 | 文档下载导入模板 | **完全没有** | **D-G10-4 缺** |
| 210 | 文档解析详情（原始文档 + 解析片段，可编辑删除） | 有 parsed-result/chunk-result/result-view 三视图，**片段可编辑删除已具备**；**无原始文档预览** | **D-G10-5 部分缺（原始预览）** |
| 211 | 解析设置（重新解析，OCR 识别层级） | `ReparseDialog` 存在（文档列表解析状态按钮）；文档查看界面无入口 | **D-G10-6 入口缺** |
| 212 | 文档片段生效配置 | `chunk-card` 已有 `available` 开关（`switchChunk`） | **✅ 已实现**（仅需验收） |
| 144 | 关联对话流（卡片列表单选） | 应用设置页有「关联知识库」(`dataset_ids`)；**无「对话流」概念**；canvas 有 `AgentCategory.agent_canvas` | **D-G12-1 缺** |
| 132 | 加入项目（成员加入所选系统/应用/知识/数据的成员列表） | 后端 `dataset_member`（G5）已就绪；应用/知识/系统**无成员关系表** | **D-G13-1 缺（仅数据集可落地）** |

---

## 2. 关键代码定位

### 2.1 G10 知识中心

| 关注点 | 位置 |
|---|---|
| 文档列表页 | `src/pages/dataset/dataset/index.tsx`、`dataset-table.tsx`、`use-dataset-table-columns.tsx` |
| 文档筛选选项 | `src/services/knowledge-service.ts:documentFilter` → `GET /datasets/{id}/documents?type=filter` |
| 文档列表请求体 | `src/interfaces/request/knowledge.ts:IFetchDocumentListRequestBody`（`suffix/run_status/metadata/return_empty_metadata`） |
| 后端筛选能力 | `intellect-kb-app/.../document_api.py:_get_docs_with_request`（`keywords/page/orderby/suffix/types/run/create_time_from/create_time_to/metadata_condition`） |
| 解析片段视图 | `src/pages/chunk/parsed-result/`（片段列表、编辑、删除、批量） |
| 片段生效开关 | `src/pages/chunk/parsed-result/add-knowledge/components/knowledge-chunk/components/chunk-card/index.tsx:44-66`（`available_int` ↔ `switchChunk`） |
| 重新解析 | `src/pages/dataset/dataset/reparse-dialog.tsx` + `parsing-status-cell.tsx`（`ReparseDialog`） |
| 上传 | `src/pages/dataset/dataset/use-upload-document.ts`、`services/knowledge-service.ts:uploadDocument`（FormData） |
| 文档预览组件 | `src/components/document-preview/pdf-preview.tsx`、`src/pages/next-search/document-preview-modal.tsx`（存在但未接入 chunk 页） |

### 2.2 G12 关联对话流

| 关注点 | 位置 |
|---|---|
| 应用设置 | `src/pages/next-chats/chat/app-settings/chat-settings.tsx`（表单 `dataset_ids` 等） |
| 关联知识库 UI | 同上 `chat-basic-settings.tsx:71`（`dataset_ids` 选择器） |
| 应用列表 API | `src/services/agent-service.ts:listAgents` → `GET /api/bff/canvas`（`AgentCategory.agent_canvas/dataflow_canvas`） |
| 应用保存 | `src/services/agent-service.ts:updateAgent` → `PUT /api/bff/canvas/:id`（`SaveCanvasBody` 含 `[key:string]:unknown` → **可透传扩展字段**） |
| 应用类型枚举 | `src/constants/agent.tsx:AgentCategory` |

**「对话流」的映射判断**：agentui 无独立对话流实体。最贴近的是 **canvas 应用中的对话型应用**（`agent_canvas`，DSL 以 Begin 为入口、无 Retrieval 节点）。本批按此映射，并在手册明确口径。

### 2.3 G13 加入项目

| 关注点 | 位置 |
|---|---|
| 团队页成员表 | `src/pages/user-setting/setting-team/index.tsx`、`user-table.tsx` |
| 成员数据 | `src/hooks/use-user-setting-request.tsx:useListTenantUser`（`ITenantUser{id,nickname,email,role,...}`） |
| 数据集成员 API | `src/services/`（经 `datasets` 域）→ 后端 `internal/datasets` `POST /datasets/:id/members` |
| 应用/知识/系统成员关系 | **不存在**（无表、无 API） |

---

## 3. 本批范围与边界（关键取舍）

### 3.1 包含

| ID | 内容 | 落地位置 |
|---|---|---|
| **B6d-1** | 文档/FAQ **高级搜索面板**（关键字 + 处理状态 + 时间范围 + 扩展筛选选项），条件组合后调用 `listDocument` | `dataset/dataset/` 新增 `advanced-search.tsx` |
| **B6d-2** | **导入模板下载**（FAQ 两列 CSV、文档两列 CSV），纯前端生成 Blob 下载 | `dataset/dataset/` 新增 `download-template.ts` |
| **B6d-3** | 文档查看界面加**解析设置入口**（复用 `ReparseDialog`） | `chunk/index.tsx` 工具栏 |
| **B6d-4** | 片段生效配置**验收**（既有能力，补用例） | `chunk-card`（不改代码） |
| G12 | 应用设置新增**关联对话流**选择器（卡片列表单选），存入 canvas 扩展字段 | `app-settings/related-flow-selector.tsx` |
| G13 | 团队页成员行新增**加入项目**，弹窗多选数据集 → 调 `dataset_member` 批量写入 | `setting-team/join-project-dialog.tsx` |

### 3.2 不包含（受限注记）

| 项 | 理由 |
|---|---|
| #210 **原始文档预览** | 需接入 PDF/图片预览链路（`pdf-preview` 组件存在但未接 chunk 页），且需真实文档存储服务；本批记 R6，留 B6d-2 |
| #201 **文档失效时间**筛选 | kb-app 文档表无该字段（只支持 `create_time`），属上游字段缺口 |
| #176 **FAQ 标准问/相似问**高级搜索 | 需按 `question_kwd` 检索 chunk —— 是 chunk 级而非 document 级搜索，属上游接口缺口 |
| G13 应用/知识/系统**成员关系** | 无对应表与 API；需后端新增通用 `resource_member` 域（约 2 人日），本批只做数据集 |
| G12 对话流**运行时编排** | 本批只做"关联"（引用关系），不做对话流的执行/串联 |

---

## 4. 环境与验收口径

| 项 | 值 |
|---|---|
| 主仓 | `agentui`（前端 + BFF 同仓） |
| 前端单测 | `npx jest`（当前 82 套件 910 用例） |
| BFF 单测 | `cd bff && npx vitest run`（当前 85 文件 1522 用例） |
| 类型检查 | `npm run type-check`（含 hiedu-shared / color-tokens / web-search-providers 三守卫） |
| 构建 | `npx vite build`（双入口） |
| 真实运行库 | **intellect-rag/kb-app 未在本机运行**（9380/8000 均 000）→ 端到端联调不可行 |

**验收口径确定**：本批以**前端单元/组件测试 + 类型检查 + 构建**为主证据；真实 kb-app 联调列入受限注记（N1）。这与 §R6「如实记录」一致——不伪造端到端通过。

---

## 5. 施工注意点

1. **高级搜索不要新造接口**：`listDocument` 已支持 `keywords`/`run_status`/`suffix`/`create_time` 组合，UI 只做条件拼装。
2. **模板下载用 Blob，不请求后端**：FAQ/文档模板都是固定表头，纯前端生成最省且无依赖。
3. **ReparseDialog 已在文档列表页**，chunk 页复用它需要 `documentId`/`datasetId` 与回调，注意 `handleOperationIconClick` 的 `delete/apply_kb` 语义。
4. **关联对话流存哪里**：`SaveCanvasBody` 是 `[key:string]:unknown` 透传，最稳的是存 `ext`（`IAgentInfo.ext` 已存在）承 JSON 字符串，避免动 DSL 结构。
5. **G13 的成员写入**：后端 `dataset_member` 是 `(tenant_id,dataset_id,member_id)` 唯一，重复写入即 upsert（`ON DUPLICATE KEY UPDATE`），可安全重放。
6. **团队页成员是 `ITenantUser.id`**，与数据集成员的 `member_id` 是否同源需在手册说明（同为企业版 member id）。
