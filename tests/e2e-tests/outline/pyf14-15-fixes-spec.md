# pyf14-15-fixes 调研+大纲+Spec（2026-12-13，紧凑批）

> 模块=端到端复核 v2 的两发现修复。批准门：用户指令「调用九步交付技能实施 D-PYF-14/15」=预授权，取舍记入本 spec 后连续执行。

## D-PYF-14 BFF chats/sessions 410 短路先于 RULES

- 现状：proxy.ts:134-149 对 `chats`/`sessions` 前缀全方法 410（迁移期废弃信号）——早于 resolveRagBaseUrl 生效。rag-go 已挂完整 chats 面（POST create/PUT update/PATCH/sessions/GET list+detail，chat_routes.go:39-58），RULES `/api/v1/chats→9382` 在 BFF 内永远打不到。
- 消费方审计：**前端零调用方**（createChat/listChats/getChat/updateChat/patchChat/deleteChat 六个 api.ts 常量无任何组件引用；无直构 URL）——410 保护的是已迁走的形状，现已无人受保护。
- **裁决：整体摘除 410 块，放行 RULES**（评审建议的「直接放行」分支；窄化 POST/PUT 会留下无意义的 GET 410）。proxy.test.ts 无 410 钉子（`['chats', false]` 行属 MODEL_MANAGEMENT_PATH_RE 无关）；新增一条「POST /proxy/v1/chats 不再 410 且转发上游」钉子。
- 附带：`sessions` 前缀同删（同批理由）；保留 chat/audio、chat/mindmap 等透传注释原样。

## D-PYF-15 rag-go createDialog 缺 do_refer

- 现状：entity.Dialog 无 DoRefer 字段；dialogColumns SELECT 缺；CreateDialog INSERT 缺 → `dialog.do_refer`（varchar(1) NOT NULL 无默认）插入必炸 50001（真机实证）。
- Python 契约：`do_refer = CharField(max_length=1, null=False, default="1")`（"是否在答案中插入引用索引"，默认 **"1"**）。
- **修复**：entity 加 `DoRefer string`；dialogColumns+scanDialog 加列；CreateDialog INSERT 加列（d.DoRefer，handleCreateDialog 缺省 "1"、body `do_refer` 可覆写）；PatchDialog 的 UPDATE 不动（Python PATCH 亦不切该键，契约一致）。
- chatbots list 语义钉子：bot_routes_test 增 `GET /api/v1/chatbots → 40401 not found`（钉住 list 路由的刻意缺席——消费方只走 {id}/info+{id}/completions）。

## 大纲

| # | 用例 | 预期 |
|---|---|---|
| 1 | BFF POST /proxy/v1/chats → rag-go 建 dialog | code:0 + id（410 消失） |
| 2 | chatbots/{id}/info 经 BFF（新对话框） | code:0 投影（title/prologue/llm_id） |
| 3 | do_refer 缺省 | 新行 do_refer='1'（SQL 取证） |
| 4 | body do_refer 覆写 | 落库为 body 值 |
| 5 | chatbots list 缺席钉 | rag-go GET /chatbots → 40401 |
| 6 | 旧前缀回归 | 九探针不回归 |

## 归档

EXEC/REPORT：`tests/e2e-tests/{results,reports}/pyf14-15-fixes/`；提交：agentui（proxy.ts+测试）+ intellect-rag（dialog do_refer 链）。
