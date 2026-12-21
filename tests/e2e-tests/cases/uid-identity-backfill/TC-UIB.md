# TC-UIB：uid-identity-backfill 用例矩阵（2026-12-21）

> 模块=uid 回填批（bind-idp 扩描 / bind-member CLI / autoBind 两段式）。后端批：
> 用例=Go 单测（fakeIdP + memory store），构建三闸为门；无 UI/浏览器面（R6-UG-05 先例）。
> 隔离声明：单测内存仓，用例间无共享状态（R3/R5 等价满足）；无原生弹窗面。
> 截图目录：不适用（纯后端，证据=测试输出+构建日志，按 R6-UG-05 承担）。

| 编号 | 目的 | 优先级 | 关联手册/方案 | 断言要点 |
|---|---|---|---|---|
| TC-UIB-1-1 | autoBind 两段式：idp_user_uuid 命中优先 | P0 | 方案 §3.3 | sub=intellect:m1 + idp_sub=uuid → 绑定成功，account_name 链不触发 |
| TC-UIB-1-2 | autoBuild 两段式：uuid 未命中回落 account_name | P0 | 方案 §3.3 | idp_sub=登录名（≠uuid）→ 经 account_name 唯一命中 → 绑定成功+审计 |
| TC-UIB-1-3 | account_name 多命中防御（脏数据） | P1 | 方案 §3.3 F3 | 双行同 account_name → 不绑定保持 403 语义（bound=false） |
| TC-UIB-1-4 | 两段皆未命中 | P1 | 手册 §4 铁律 2 | 保持 fail-closed，无写入 |
| TC-UIB-1-5 | 非 active 人员不绑 | P1 | identity.go 现有语义 | pending_account 人员命中也不绑 |
| TC-UIB-1-6 | 已绑其它成员键不覆盖 | P0 | identity.go:113-119 | 跨键冲突保持不绑 |
| TC-UIB-2-1 | Survey --all-unbound 纳入 active 无三元组人员 | P0 | 方案 §3.1 | active_unbound 类别出现；已绑定 active 不出现 |
| TC-UIB-2-2 | active 人员认领需 --allow-active | P0 | 方案 §3.1 | 无 AllowActive → ErrInvalidTransition；有 → 三元组写入+状态不变 |
| TC-UIB-2-3 | pending 认领回归不破坏 | P0 | 既有行为 | 既有 claim 用例全绿（回归） |
| TC-UIB-3-1 | bind-member 链① account_name 命中 | P0 | 手册 §3 | 分类 bindable，--apply 写 external_identity+审计 cli:bind-member |
| TC-UIB-3-2 | bind-member 链② unified_id/学工号命中 | P0 | 手册 §3 | sub=学工号 → bindable |
| TC-UIB-3-3 | 链③ --resolve-cas 桥接 | P1 | 手册 §3 | IdP cas 反查命中 → bindable；未开启时不命中 |
| TC-UIB-3-4 | 弱链 email/姓名只报告 | P1 | 手册 §3 链④ | 分类 candidate_only，--apply 不写 |
| TC-UIB-3-5 | 双链命中不同人员=ambiguous | P0 | 手册 §3 错误路径 | 不绑，退出码 1（--apply 白名单含它时） |
| TC-UIB-3-6 | 已绑其它键=conflict 不覆盖 | P0 | 手册 §3 | 不绑，明细含既有键 |
| TC-UIB-3-7 | left/graduated=skipped | P2 | 手册 §3 | 不绑 |
| TC-UIB-3-8 | 未匹配=unmatched | P2 | 手册 §3 | 明细列出，--apply 不计失败 |
| TC-UIB-3-9 | provider='uid' 行排除 | P1 | team 契约 §2 | uid principal 行不参与匹配 |
| TC-UIB-3-10 | 幂等：已绑重复 apply 跳过 | P1 | 手册 §3 | 二次 apply 该行 skipped、退出码 0 |
| TC-UIB-3-11 | 同人聚合：多条 bindable 只留行序首条 | P1 | 手册 §3（评审 Q2） | 第二条转 conflict 且 reason 注明在先成员键 |
| TC-UIB-4-1 | 评审 Q5：autobind 审计含 matched_stage | P2 | 手册 §4 | stage1=uuid / stage2=account_name 分别断言 |
| TC-UIB-4-2 | 评审 S-2：readOnlyTeamDSN 拼接四态 | P2 | 手册 §3 数据来源 | 无参追加 / 带 ? 用 & / 显式设置不覆盖 |
| TC-UIB-4-3 | 评审 S-3：members-file 8MB 上限 | P2 | 手册 §3 数据来源 | 小文件解析成功；8MB+1 拒绝提示拆分 |

执行载体：`go test ./internal/app/ ./internal/store/ ./cmd/uid/`；构建三闸
`go build ./... && go vet ./... && gofmt -l .`。
（4-x 组为评审清理随手批新增，随 REPORT「评审清理」章节归档。）
