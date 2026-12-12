# REPORT-pyf14-15-fixes-2026-12-13

> 模块：端到端复核 v2 两发现（D-PYF-14/15）+ 回归中连带发现并修复的 D-PYF-16。紧凑批（九步，spec 即批准门：用户指令预授权）。

## 1. 结论摘要

| 缺陷 | 修复 | 用户级验收证据 |
|---|---|---|
| D-PYF-14 BFF chats/sessions 410 短路先于 RULES（全方法 startsWith） | **整体摘除 410**（前端零调用方审计；放行 RULES→9382） | 真机 POST /proxy/v1/chats → code:0 建 dialog（此前 410）；proxy.test.ts +2 钉（POST 不再 410 且转发 9382/GET sessions 放行） |
| D-PYF-15 createDialog 缺 do_refer 列映射（INSERT 50001） | entity+dialogColumns+scan+INSERT+handler 全链补 DoRefer（缺省 "1"=Python Dialog 缺省，body 可覆写） | 真机建 dialog → SQL 取证 do_refer='1'；单测 TestCreateDialogSetsDoRefer（缺省+覆写双断言） |
| D-PYF-16（连带发现，P1）Go conversation 存储按幻影 schema 写就：7 条语句引用 conversation.tenant_id、INSERT 引 owner_principal_uuid——**prod/本地表均无此二列**（Python Conversation 模型即无） | Go 对齐 Python schema：去两幻影列；租户域改 dialog 子查询承载（get/list/update/delete/cascade 五处）；sessionResponse 去幻影 tenant_id 键；测试 DDL/种子同步；删除钉住幻影行为的单测 | 真机 POST /chats/{id}/sessions → code:0（此前必 50001）；DELETE 级联 → code:0（此前必 50001）；响应无 tenant_id（Python 形状） |
| chatbots list 缺席语义 | 单测钉住（TestChatbotListRouteDeliberatelyAbsent，40401） | 绿 |

## 2. 用例执行

真机 4 点（create/session/delete/info）全过；单测：rag httpapi+metadata+entity 绿、BFF **1710/1710**（+3 钉）、proxy 37/37、rag-base-url 36/36。

## 3. 交付物

- intellect-rag：entity/dialog.go、metadata/dialog.go（5 处 SQL+columns+scan）、httpapi/chat_routes.go（响应形状）、测试 DDL/种子/钉子×4 文件
- agentui：bff/src/routes/proxy.ts（410 摘除）+ proxy.test.ts（+2 钉）
- 资产：outline/pyf14-15-fixes-spec.md（调研+大纲+spec 合并）、本报告

## 4. 受限注记

- R6-1 conversation.owner_principal_uuid 系 Go 侧虚构列——A15 审计的 owner 记录在 conversation 域不可用（表无此列）；task/api_token 两域不受影响（列真实存在，测试保留）。
- R6-2 prod conversation 表若与本地 schema 不同（旧版本 Python 建表），本批 SQL 仍兼容（去列引用对两种形态皆真）。

## 5. 遗留建议

- bot completion 的 iframe session 校验链（TestChatbotCompletionsValidatesIframeSession）依赖 session 面——本批修复使其在 prod 可用后建议做一次真机 bot completions 走查。

## 6. 九步闭环声明

调研（消费方审计=零调用方/幻影列双向判定）→spec（合并批准门）→修复→重建部署（rag-server 新二进制+产物反查）→回归全通（真机 4 点+双仓套件）→报告归档记忆。提交见 git log，推送待指令。
