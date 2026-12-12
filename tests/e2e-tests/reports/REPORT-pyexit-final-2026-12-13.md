# REPORT-pyexit-final-2026-12-13

> 模块：Python 交付层退场最后一役（nine-step，用户预授权+批准门 Q1 删 tokens 页/Q4 本地退场+生产交付物）。
> 继承：py-face-retirement-spec（12-10，其 ①-⑥ 中 ①②③④ 已由后续批次执行，⑤⑥ 本批落地）。

## 1. 结论摘要

| 缺陷/工作包 | 处置 | 用户级验收证据 |
|---|---|---|
| D-PYF-01 searchapp completion 无 userauth（切流阻断，P1） | 补挂中间件+单测 | 修复前 109 恒现→修复后真机 completion 200 SSE |
| D-PYF-02 mcp test map/list 契约分歧 | toolsList 对齐 Python | 单测绿（enabled:true list） |
| D-PYF-03 KB_RAG_API_BASE 未接线 | dev-loop start-kbapp-go.sh 补 | completion 直连腿 9382 生效 |
| D-PYF-04 openapi 工件化 | 工件抓取入 build/（先批已切离线默认） | 20,778B build/openapi.json |
| D-PYF-05 system tokens 页（F-S1，Q1 批准） | 前端页+api-service+embed-dialog+canvas editor 嵌入面全摘+两侧路由删 | tsc 零错+1705 绿+9380/9382 路由 404/无 |
| D-PYF-06 rag.flow 注册迁 boot | 迁 rag worker main() | task_executor boot 注册+log |
| D-PYF-07 BFF 社区 auth 腿绕 RULES | 六处改 resolveRagBaseUrl | /auth/login/channels→rag-go 信封 |
| D-PYF-08 webui 直连 9380 三腿 | .env 切 9382+带身份头实测 | models/storage-config code:0 真 data |
| D-PYF-09 模型目录 base_url/模型名漂移（当场发现） | 本地 SQL 对齐 aistack Qwen3+T6 登记 | completion 全链通 |
| D-PYF-10 completion_rag SSE 解码缺失（当场发现） | 补 SSE data: 帧解码（裸 response 对象） | 帧序正确 |
| D-PYF-11 rag-go Citation 缺 json tags（当场发现） | 补 id/document_id/document_name/snippet | reference chunks 真 data |
| 切流：RULES+6 前缀 | searches→9381/searchbots→9382/mcp→9381/tasks→9382/auth→9382/thumbnails→9382 | 九探针全 Go 落点 |
| P6 删码 | git rm 56 文件（9 路由面+服务层 5+channels 树+孤儿测试 10+杂项） | pytest 279/279；9380 路由 404 取证 |
| **停机演练** | **kill 9380，全链回归** | 登录/九探针/completion SSE/searchbots ask/聊天 run/检索 全绿；BFF 日志零 9380 引用 |

**结论：Python 交付层本地已退场（9380 进程停、路由面删净）；endgame 五判据本地全部达成，生产侧=T6 checklist 交付。**

## 2. 用例执行结果

TC-PYF-1~6 共 24 验证点：23 PASS + 1 R6（auth login RSA 全链留 T6 走查）。全量：BFF 1705/1705、kb-app go ./... exit 0、rag chatsvc/kcompiler/httpapi 绿、pytest 279/279、tsc 0 错。

## 3. 交付物

- **intellect-kb-app**：Go 修复（searchapp/mcpapi/completion_rag）+ Python 删码 56 文件 + apps/__init__·intellect_server 清理 + 测试连带
- **intellect-rag**：Citation json tags（契约对齐）+ worker boot rag.flow 注册
- **agentui**：前端 tokens/embed 链全摘（setting-api 页/api-service/embed-dialog/canvas editor 嵌入面）+ auth.ts RULES 感知 + build/openapi.json 工件 + 手册/checklist/spec/outline/EXEC/REPORT
- dev-loop：start-kbapp-go.sh KB_RAG_API_BASE+RAG_API_KEY、webui .env 切 9382（不入库）
- 运行库：9380 停、kb-platform/rag-server/BFF 重启（新二进制）、webui 刹 9382

## 4. 受限注记

- R6-1 auth login RSA 全链留 T6 浏览器走查（channels/me/logout 已 RULES 感知验证）。
- R6-2 SSE 伪流式观感差异（按句）——维持接受裁定。
- R6-3 生产 T6（kb-platform 上 prod+RULES 扩 11→23+双跑 ≥1 周+entrypoint 收尾）=部署窗口，checklist：docs/pyexit-final-t6-checklist.md。
- R6-4 kb-platform catalog 9380 旧实例行待退役（ping 404→stale，无害）。
- R6-5 build/openapi.json 一次性工件（9380 已死，重抓不可，git 留档）。
- R6-6 9380 进程保留启动壳（intellect_server.py 空面可跑）至 combined entrypoint 收尾（T6 §1.3）。

## 5. 遗留建议

- rag-go chats/completions SSE 帧建议带 code/message 信封（现为裸对象），或 kb-platform 侧保持本批的兼容解码——两侧择一固化契约。
- gen:api-types 的工件随 Python 面冻结；Go 面路由演进后工件不再自动更新（一次性契约快照）。

## 5b. 评审轮（2026-12-13，质量+安全评审后修复）

| 级别 | 发现 | 处置 |
|---|---|---|
| P1 | kb-app 误提交本地 `.zcode/plans/` 会话文件（git add -A 扫入） | 摘除+`.gitignore` 补 `.zcode/`（b5c0692） |
| P2 | completion_rag SSE 体无上限读取 | io.LimitReader 32MB 上限 |
| P2 | Python 反代兜底已成死路 | **摘除**（completionProxy 仅 rag 路径；Options.PythonBaseURL/KB_PYTHON_API_BASE 接线/proxySearchCompletion 全清；未配 KB_RAG_API_BASE=显式 503；proxy 两测删除+harness 简化） |
| P2 | RULES 感知切流无契约钉子 | rag-base-url.test.ts 增 3 测（五前缀分流/段边界/回落旧行为）36/36 |
| P3 | decoded 标志冗余/worker 失败日志/IToken 孤儿/i18n 孤儿键（16 语言 70 行） | 全清 |

回归：tsc 0 错、locales jest 141/141、searchapp 测试绿。教训：多形态词条键清扫须先回滚重做——首轮行级脚本误伤 487 行合法多行值（git checkout 挽回），二轮按 key 锚定+多行值闭合检测精准清除。

## 6. 九步闭环声明

调研（三路深挖+四真源核对）→手册→检视→大纲用例→执行→spec 批准门（Q1/Q4 用户拍板）→修复→构建部署（产物反查：9380 路由 404、BFF 日志零命中、KB_RAG_API_BASE env、SSE 帧真 data）→回归全通（含停机演练）→报告归档记忆。三仓提交见 git log，推送待用户指令。
