# REPORT-uid-sync-guard 受限注记（R6）深度分析（2026-12-21）

> 对象=REPORT-uid-sync-guard-2026-12-21.md §2 受限注记 R6-UG-01~05 五项。
> 方法：逐条实证复核（scheduler 默认值/dsl env secret 原子性/rag-go.yaml 分隔符病灶/
> detectForeignRows 失败路径不对称），两处事实修正已回写 REPORT（R6-UG-01/UG-03）。
> 结论：五项均为"受限登记"而非未修缺陷——四项无清除必要，一项（lint）随下批顺手清。

---

## R6-UG-01：provision 实跑+helm upgrade 留发版窗

**事实链（终审精化）**：dsl-service 环境注入分两层——
1. `dslService.env`（13 键）→ Helm **同 release** 渲染的 `intellect-rag-dsl-service-env`
   secret（templates/dsl-service.yaml:14-21 从同一 values map 原子生成）+ deployment
   secretKeyRef 逐键引用；
2. `dsl-service-secrets`（敏感 9 键）→ provision 脚本管（helm 之外）+ envFrom 整挂。

**风险面精化**（原表述"键缺失 pod 起不来"过保守，已回写 REPORT）：
- ISS/AUD 两键**无先后风险**：env secret 与 deployment 同 chart 同 release 原子渲染，
  不存在"values 加了键而 secret 缺键"的窗口；
- 公钥键走 envFrom **整挂语义**：`DSL_UID_ASSERTION_PUBLIC_KEY` 后到不产生
  CreateContainerConfigError（envFrom 无键级失败面）；先 upgrade 后 provision 的实际
  后果=公钥缺席多活一轮（nil verifier=旧头姿态，dsl 本就不信任 X-Intellect-* 头、
  X-DSL-Token 通道不受影响）=零破坏，只是"多一次重启才武装"；
- 真正的硬纪律是 **R-DSS-07 家族**：provision 的 delete+recreate 分支（token 轮换）
  才需要"双 Deployment 协调重启"；本批的增量补写键（NEED 数组缺键才补）不触发轮换。

**清除路径（发版窗执行序）**：
```
provision（幂等，8→9 键）→ helm upgrade → kubectl exec dsl-service env | grep DSL_UID
三键实证 + healthz 13 real 复验
```
**为何留窗不立即跑**：dsl-service-secrets 是共享面，与 v0.8.7/下一班列车窗口撞车会
增加变量；且公钥武装在 dsl 无断言注入方前无收益。

---

## helm lint 预存怪癖（rag-go.yaml）

**事实**：`templates/rag-go.yaml` 六个 `---` 分隔符（行 21/43/225/379/399/433），helm lint
在 "apiVersion: networking.k8s.io/v1"（ragGo Ingress 文档）处报 invalid document
separator；**stash 验证=与本批无关**（guard 批未触 rag-go.yaml）。

**定性**：工具层缺陷而非部署缺陷——`helm template` 渲染成功（ArgoCD/helm upgrade 同
渲染器，v0.42.19 实证在产），仅 `helm lint` 的严格解析器拒绝。**影响面**=该 chart 的
lint 不可用作 CI 闸（guard 批被迫以 template 渲染为闸，已在 REPORT 声明）。

**清除路径**：一行级修复（`{{- end }}` 与 `---` 之间补换行/空行）+全 chart lint 绿验证。
纯清理项，建议随下一班 chart 改动顺手带走，不单独开批。

---

## detectForeignRows 增量轮匹配限制

**事实（终审修正批内假设）**：原表述"uid 模式只有单一周期"不完整——
`NewScheduler(syncer, UIDSyncInterval, 0)` 的 fullEvery=0 触发兜底
`defaultFullEvery=24h`（scheduler.go:11,32：`fullEvery<=0 → default`）。真实覆盖=

```
启动全量 + 每 24h 周期全量 + 每 5min 增量批次
```

**风险面**：跨源同身份对（如 #20 的 1303027 双行）在两次全量之间若"外来行已存在、
上游成员无变更"，`cross_source_identity` 记账最迟延迟 24h（`foreign_source_row`
每轮即时）。**非永久漏检**。

**清除路径（若要即时化，均为增强项非缺陷）**：
1. uid 模式缩 fullEvery（`KB_IDENTITY_UID_SYNC_INTERVAL` 同族加 full 键）——代价=
   uid `/api/sync/*` 全量拉取频率上升；
2. 或专门 reconcile sweep 对账 identity_link ∪ 人工行。
当前登记不动。

---

## 记账失败不 fail 同步（语义钉）

**设计权衡的精确边界**：detectForeignRows 内两类失败刻意不对称——

| 失败 | 处置 | 理由 |
|---|---|---|
| 读投影失败（identity_user SELECT） | **fail 整轮** | 成员真源读取是核心链路，静默降级=检测完全失效且无人知晓 |
| 写冲突台账失败（conflictExists/recordConflict） | 只记日志，同步继续 | 记账是可观测性附属；identity 同步是身份供应生命线，为诊断表挂起整轮=本末倒置 |

**残余风险**：conflict 表持续损坏时检测静默失能。缓解=sync stats 的 `Conflicts`
计数与 WARN 日志——运维口径：`/sync/*` stats 中 Conflicts 长时间不增 + 日志出现
conflict lookup/write 失败即台账面异常。

**语义钉的价值**：TestDetectForeignRowsSkipsOnConflictLookupFailure 把"记账软失败"
钉为显式契约——防止未来"顺手加固"成 fail-closed，把检测增强变成同步可用性风险
（A1 评审文化 D-PYF-16 家族：测试钉住语义的标准动作）。

---

## 后端批 UI 手册不适用

**方法论适配**：九步步骤 2/3（业务手册+双向检视）针对用户可见模块；guard 批改动面=
identity 同步器内部行为（无新用户可见口径）。等价承担物：

| 九步步骤 | 后端批承担物 |
|---|---|
| 步骤 2 业务手册 | 分析文档（机制真源）=uid-team-sync-mechanism-and-conflict-analysis-2026-12-21.md |
| 步骤 3 双向检视 | spec 缺陷清单四项 F-UDS-01~04 ↔ 分析 §7 建议逐条对映 |
| 步骤 4-5 用例/执行 | 单测 7 例（SQLite 夹具）+构建三闸+helm 渲染 |

**风险面**=无用户口径漂移可漏（无 UI 面）。**保留纪律**=spec 批准门+锚点抽查
（本批 10 处全验）照常执行——与 wave1-6 各后端批同一先例。

---

## 汇总

| 注记 | 定性 | 清除必要性 |
|---|---|---|
| R6-UG-01 | 精化（原子性边界+真实约束=R-DSS-07 家族） | 发版窗执行即可清 |
| lint 怪癖 | 工具层预存 | 随下批 chart 改动顺手清 |
| R6-UG-03 | 精化（24h 全量兜底，非永久漏检） | 无需清（增强项登记） |
| 记账语义钉 | 刻意权衡有测试钉 | 无需清 |
| UI 手册不适用 | 方法论适配有先例 | 无需清 |

关联：REPORT-uid-sync-guard-2026-12-21.md（§2 注记原文，UG-01/UG-03 已按本分析精化）、
uid-team-sync-mechanism-and-conflict-analysis-2026-12-21.md（机制真源）、
kb-app e34d30a（guard 批代码）。
