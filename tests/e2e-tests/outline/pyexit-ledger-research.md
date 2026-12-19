# pyexit-ledger（五项另批台账）——调研笔记（2026-12-18）

与 pyexit-critical-path（列车 #145 在跑）并行的九步交付批。五项来自临界路径批的另批台账。
约束提醒：**列车 GitOps 提版提交落地前，不向 kb-app main 推送任何提交**（避免 bump push 撞车）；
rag/dsl 的 tag 已被列车参数钉死（v0.42.16），本批只动 main 不动 tag。

## 1. D-PCP-14 设默认模型静默丢写（rag）

- 入口：`PATCH /api/v1/models/default` → `handleSetDefaultModels`（internal/httpapi/batch3.go:549）
  → `Store.SetTenantDefaultModel`（internal/metadata/batch3.go）。
- 现状：`UPDATE tenant SET <col> = ? WHERE id = ?` **不看 RowsAffected**；租户无行时改 0 行仍回
  `{code:0}`。前端收到 success 即认为已保存。
- 旧入口 `PATCH /users/me/models`（handleUserPatchModels → UpdateTenantModels）有 owner 守卫，
  租户无行时报 `Tenant not found!`（ErrNotFound → pyDataError）——两入口行为不一致。
- 错误映射：`writeFileError`：`metadata.ErrNotFound` → **404 CodeNotFound**。故修复=RowsAffected==0
  时返回 `fmt.Errorf("%w: tenant …", ErrNotFound)`，自动得到诚实的 404。
- Python 对照：v0.42.10 未见 `set_tenant_default_models` 独立文件（grep 无命中；Go 注释引用的
  models_api_service.py:233-299 是 list 侧）。Python peewee 对缺失 id 的 update 同样静默 0 行——
  Go 侧取**更强语义**（显式 404），不属于行为回归。
- 影响面：企业成员会话数据面租户=公共租户（有行）→ 不受影响；`X-Intellect-Tenant` 指向无行租户
  的调用（个人租户 id 直打）从假 success 变 404——这正是修复目的。
- 测试：`model_config_e2e_test.go` 加真库回归（无 tenant 行 → ErrNotFound；有行 → 更新生效）。

## 2. 建库提醒过宽（agentui 前端）

- 武装点：`useFetchTenantInfo(showEmptyModelWarn)`（src/hooks/use-user-setting-request.tsx:61-87）
  → `useWarnEmptyModel(show, embd_id, llm_id, loading)`（src/hooks/use-warn-empty-model.tsx）。
  条件 `isEmpty(embdId) || isEmpty(llmId)`，首次渲染后（string 类型守卫）弹 confirmDialog。
- 调用面：`useSelectParserList`（dataset 相关页面通用）也传 true——提醒不限于建库对话框。
- 生产触发：公共租户 embd_id 已设、**llm_id 空** → 每个成员建库都弹「请先在模型提供商中添加嵌入
  模型和LLM…」。模型页已改 gateway-managed（AIStack 卡+Key），**UI 无路径给公共租户的 RAG 链加
  chat 模型**（tenant_model 仅 embedding+rerank 两行）→「配一个默认 LLM」无 UI 可达，需写库（敏感，
  不做）。
- 业务事实：建库/解析只需 embedding 默认；LLM 是聊天/Agent 域需求。上游 ragflow 同为双条件
  （web/src/hooks 同款），属继承的过宽。
- 修复（方案 A，推荐）：条件收窄为 `isEmpty(embdId)`；文案 zh/en 改为只提嵌入模型。
  方案 B（不推荐）：维持双条件、DB 手工给公共租户补 llm_id。

## 3. dsl 门禁 7 包未登记（dsl）

- 断言：`ci/check_pkg_coverage.sh`（G-COV）扫 `go list ./...` vs `ci/go_pkg_patterns.sh` GO_GATE_PKGS。
- 实测未登记 7 包：`cmd/sync-runner`、`internal/dao`、`internal/syncer`、`internal/syncer/connector`、
  `internal/syncer/connector/mock`、`internal/syncer/connector/webdavfixture`、`internal/testutil`。
- 4 个模式即可全覆盖：`./cmd/sync-runner/...`、`./internal/dao/...`、`./internal/syncer/...`、
  `./internal/testutil/...`。四组包 CGO_ENABLED=0 go build 通过（21:49 实测）。
- Jenkins `intellect-dsl-go-platform` #67/#68（v0.42.15/v0.42.16 tag）红于此断言；不拦 kb-app 列车。
- 修复后本地跑 `bash ci/check_pkg_coverage.sh` → 0 + 新登记包的 gofmt/vet/单测。

## 4. TestDocumentForWorkerReturnsRun schema 漂移（rag）

- 复现（21:50，pcp-pg 重建后）：`pq: column "suffix" does not exist`。
- 根因：`docColumns`（internal/metadata/metadata.go:382）29 列；测试 DDL（model_config_e2e_test.go
  a2Schema 的 document 表）只有 20 列，缺 `suffix, thumbnail, process_begin_at, process_duration,
  create_time, create_date, update_time, update_date` 8 列。coalescedDocColumns 从左到右 COALESCE，
  首个缺失列=suffix 即报错。生产 PG 表列全 → 仅测试夹具漂移，非产品缺陷。
- 修复：DDL 补 8 列（类型对照 python db_models：suffix/thumbnail varchar、process_begin_at timestamp、
  process_duration real、create_time/update_time bigint、create_date/update_date text）。

## 5. CoreDNS nameserver 写死（kb-app）

- 位置：helm/templates/rag-go.yaml 两处（rag-go server + worker 的 dnsConfig.nameservers）。
- 为什么存在（git 6f3212a，v0.41.10 #53-#58）：rag-go 标签触发的 CNI 策略执行异常挡死
  ClusterIP:53 路径 → **故意直连 CoreDNS pod IP 绕行**。删 dnsConfig / 换 ClusterIP 都会重踩坑，
  方案 B/C 否决。
- 现状脆弱点：单点 pod IP 写死；CoreDNS 3 副本（172.17.25.87 @519d / 172.17.103.119 @9d /
  172.17.104.146 @519d，kube-system svc=10.247.3.10）——任一副本重排即断该 pod 的 DNS。
  resolv.conf nameservers 支持多值（最多 3），天然可冗余。
- 修复（方案 A，推荐）：nameservers 参数化 `ragGo.dnsNameservers`（values 默认=三副本 IP 全量），
  模板 `with` 取值缺省回退现值；渲染产物 diff 仅 nameservers 行。**随下一版发版生效**（本批不动
  v0.42.16；生产翻转期不引入额外 pod 重排）。

## 6. 环境事实

- pcp-pg 已重建（21:50）：127.0.0.1:55432，user=a2，db=a2test（口令不外传）。
- 列车 #145 21:49 时仍在 combined 段（50m）；本批 rag/dsl/agentui 提交不影响列车；kb-app 提交
  待提版落地后再推。
