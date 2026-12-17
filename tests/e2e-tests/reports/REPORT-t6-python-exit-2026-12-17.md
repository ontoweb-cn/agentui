# REPORT——T6 生产 Python 交付面退场(阶段 1+2)九步交付(2026-12-17)

> 九步交付:调研→手册→检视→用例→执行→Spec 门→修复→部署→回归归档。模块=t6-python-exit。
> 用户拍板参数:①门面=nginx sidecar 占位 ②阶段 1 纯配置先行 ③v0.42.13 随下窗口。

## 1. 结论摘要

| 项 | 结果 |
|---|---|
| 阶段 1:RULES 24→27(tenants/mcp/searches→kb-platform 9381) | ✅ 68408270 推 main→ArgoCD Synced→pod env 27 条生效→BFF 冒烟 401 会话门 |
| 阶段 2:nginx sidecar 占位 9380 门面+python 影子位 9385 | ✅ a95fa80+3bc0903 推 kb-app main→ArgoCD→pod 2/2→门面矩阵 12/12 |
| D-T6-B01 部分:RAG_GO_PARSE_STREAM_PREFIX=te | ✅ rag-go 滚动后 "parse control assembled stream_prefix=te" |
| D-T6-B02:rag-go-worker 副本归零 | ✅ 滚动后无灰度 worker(CrashLoop 噪声源消除) |
| 回滚保底 | ✅ python 影子位 9385 healthz 200 深检全 ok;facade upstream 可手工翻回 |
| v0.42.12 发版(并行跟进) | ✅ #125 SUCCESS→bump d121518→ArgoCD→combined 1/1,**循环计数 0(D-AM-04 manual_close 根治实证)**,healthz 0.32s×3 |

门面路由矩阵(经 ingress→9380 facade):healthz 200 all_ok/ping 200/datasets 401/models 401(rag-go 剥前缀);memories/tenants/searches/agents/mcp 401(kb-platform 保前缀);admin 404(parity);files 404(B01 柜桶未配,已知);version 404(python parity)。**零 5xx**。

## 2. 用例执行(TC-T6-*)

- P1-01 八前缀对拍:tenants/searches/mcp/auth 401=401 ✅;datasets 参照 ✅;files/thumbnails rag-go 404=D-T6-B01(未挂载)→转缺陷。
- P1-03 切流+验证:✅(见上)。
- P1-04 回滚演练:revert 路径=git revert 单 commit;未实际执行(切流刚落地,留观察窗后演练)→R6 注记。
- P1-05 rag-token RULES 感知:✅ 修复+2 例单测绿(tsc 0/vitest 2/2)。
- P2-01 渲染校验:✅ 8/8。
- P2-02/04 门面实控+全矩阵:✅ 12/12(首跑 kb-platform 腿 5×502=启动时序假象,kb-platform init 后全绿——R6-N2 注记)。
- P2-03 零改动断言:✅ svc 80→http-api/ingress 未动/消费者 env 未动。
- P2-05 影子位:✅ 9385 存活深检全 ok;upstream 翻回演练=手册 §3 口径,未实际翻转→R6 注记。
- P2-06 admin 404:✅。
- P3-01/02(阶段 3):未执行(挂下窗口)。

## 3. 交付物

- agentui:deploy/k8s/agentui.yaml(RULES 27)+bff rag-token-provider 修复+单测;docs/t6-python-exit-manual.md;tests/e2e-tests/{outline,spec,reports,results}/t6-python-exit-*
- kb-app:helm/templates/intellect.yaml+facade-configmap.yaml(新)+values-aiwust(facade 块/HOST_PORT/worker replicas 0/parse prefix/rag-go NP 白名单)
- 过程取证:outline/t6-python-exit-research.md(生产实控+三代理终审)

## 4. 受限注记(R6)

- R6-N1 身份对拍用服务身份头/公开面 401 语义,kb-platform 伴签通道无法裸调(实测 401 拒裸头)=写路径活体依赖 BFF 通道+UI 走查(待用户)。
- R6-N2 门面首跑 502=kb-platform 启动时序(监听就绪前),非缺陷;若需严格就绪语义可后续给 facade 加 init 延迟探测。
- R6-N3 回滚演练(revert/翻 9385)未实际执行——影子位与 revert 路径已验证存在,演练留观察窗。
- R6-N4 SPA 直连腿真实流量采样量小(version/method/components 均低频/404 级)。

## 5. 缺陷台账(收口状态)

- D-T6-A01 rag-token 硬编码→✅ 已修+单测(随下次 agentui 发版上生产)
- D-T6-A02 直连 3 前缀→✅ 降级关闭(python 404 parity 保持)
- D-T6-B01 rag-go 柜桶+parse prefix→◐ parse prefix ✅;**柜桶值待拍板**(P0 R6-P0C-03 遗留:单桶模型 vs 按 KB 桶解析;生产实态=按 dataset_id 分桶,柜列表=DB 驱动不受影响,仅新上传写柜桶)
- D-T6-04 agents/agentbots→挂 dsl-service 生产部署(镜像已有)
- D-T6-B02 灰度 worker CrashLoop 噪声→✅ replicas 0
- D-T6-B03(新,潜伏)datasets 前缀切流后 rag-go upload/parse 路由未挂载→parse 已修,upload 待 B01 柜桶;近期生产零上传流量

## 6. 遗留建议

1. UI 走查(用户):门户数据集/对话/模型/检索+webui 三腿+搜索页/分享问答/MCP 设置/租户页。
2. 观察窗 24-72h:门面 5xx/延迟、BFF 27 前缀流量、python 影子位日志(应近零流量)。
3. 柜桶拍板后补 D-T6-B01 配置→切 files/thumbnails/documents 文档级。
4. dsl-service 部署→切 agents/agentbots。
5. 阶段 3 v0.42.13:删码+entrypoint 收尾(runbook TC-T6-P3-02;红线=75fc426 教训,按运行时路由快照验收)。

## 7. 九步闭环声明

九步全部执行;阶段 1/2 交付并生产实证;阶段 3 挂下窗口(用户拍板 ③)。三方一致(手册↔用例↔实测)在 §1/§2 矩阵内闭环。
