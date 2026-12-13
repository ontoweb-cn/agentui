# REPORT-provider-unification-2026-12-14（九步交付终检报告）

## 1. 结论摘要

LLM Provider API 双实现/三实现分岔收敛完成：**管理面唯一真相=rag-go**（kb-app python
死路由 5 文件已删）、**读/解析面唯一真相=rag 仓 metadataapi 共享包**（dsl 复制品已删、
改一行委托）、**mem=合理现状**（prod 关闭期 env 驱动；激活时经 ports.ModelConfig 注入）。
随车产出：路由台账治理机制（防 0.42.0 类事故复发的结构性方案）。

### 缺陷/债 × 处置 × 证据

| 编号 | 项 | 处置 | 证据 |
|---|---|---|---|
| D-PU-01 | kb-app models/provider 死路由 5 文件（第二真相） | 删除 `2491a7a`（随下次 kb-suite 发版生效；当版 prod 不受影响=死路由本就不达） | boot 注册模拟 20→18/18、89/89 py_compile、import BFS 零活引用 |
| D-PU-02 | dsl gormcredstore 70 行逐字复制品（第三真相） | 删除，`Host.ResolveTenantModelContext` 一行委托共享包 `a2de6d9` | dsl 门禁测试全绿（composite hit+错误传播七子例）；共享包 sqlite 单测 6/6 |
| D-PU-03 | 真相分裂的功能性代价实证 | 记录在案：python chat completion 链读 tenant_llm 旧表（0 行）→ agents LLM 节点 python 面功能性不可用 | 逐表查证（tenant_llm 全库 0） |
| F-MR-03 | rag-go 假租户 200+[] ≠ python 404 | `bdfa6dc` 随 v0.42.1 **已上线** | 活体：假租户 404 ✓（v0421-final-probe.json） |
| N-01 | kb-app identity 测试回归（双层根因） | 497e0cc+6ad1d85 **已上线（随 v0.42.1）** | 本机双方言真库复现→修复 4 轮绿 + **Jenkins go-platform #146 SUCCESS 双阶段 identity ok** |

## 2. 验证结果

| 验证 | 结果 |
|---|---|
| kb-app：py_compile 89/89 + boot 注册模拟 18/18（删 5 文件精确 -2） | ✓ |
| rag：metadataapi sqlite 单测 6/6（复合解析/owner 兜底/非 active 过滤/UUID 直取/空守卫/目录长度） | ✓ |
| rag：pre-push 全门禁（含 golangci-lint 安装+run、全包 test、棘轮） | ✓（落地 4024dd6） |
| dsl：gormcredstore+modelcontext 测试（委托后） | ✓ |
| dsl：run_go_tests 全量门禁（含闸⑨ 跨仓列同步——do_refer 夹具补列后通过） | ✓ |

## 3. 交付物清单

- kb-app `2491a7a`（删 5 文件）；rag `bfe40e1`（metadataapi/modelconfig+单测）+`4024dd6`
  （基线上调，teammate 59a1ae9 的 env 辅助随车认定）；dsl `a2de6d9`（委托+闸⑨ 夹具补列）
- 资产：`agentui tests/e2e-tests/outline/provider-unification-research.md` + 本报告

## 4. 受限注记

- N-PU-01 rag-go internal/metadata 与共享包为「同仓两份查询层」（database/sql vs gorm，
  引擎热路径不动）——同仓同 PR 可维护，完全归一为后续项
- N-PU-02 dsl `store_intellect.go` 查询 helper 保留（ingestion 组件 M2-B3 缝在用），
  上移至共享包为后续项（Host 已先行）
- N-PU-03 dsl GetModelContextLength 保留进程内目录版本（models.GetProviderManager），
  共享包提供 llm_factories 表版本——两者语义互补（宿主目录装配 vs 库表）
- N-PU-04 kb-app python live 面（memories/files/tenants/agents/chat completions/healthz）
  保留至 RULES 逐前缀翻转，删除由路由台账驱动

## 5. 遗留建议

1. **路由台账机制**：RULES 前缀 → 实现文件映射入 CI 守卫——任何清扫/删除对照路由活体
   （0.42.0 事故的结构性预防）
2. **schema 冲突预警**：rag `internal/upstream/dao` 的 model_type int 位掩码查询与现网
   varchar 列不兼容——该包仅限上游镜像用途，禁引现网库（已在共享包注释宣示）
3. **Gateway 目录收敛**单独立项（intellect-team 目录 vs rag-go 管理面最终归属）
4. mem-go 激活批次：ports.ModelConfig 注入共享 resolver（tenant_llm_id 解析断链修复）

## 6. 九步闭环声明

调研（research 四方深读）→ 手册（models-recutover-manual 已含 provider 口径）→ 检视
（Q1/Q2 逐文件路由×导入双证据）→ 大纲（本文件即验证矩阵）→ 执行（三仓实施+两事故
处置 I-01/I-02/I-03 全留痕）→ Spec（用户 2026-12-13/14 指令=预授权）→ 修复（D-PU-01/
02 落地+F-MR-03/N-01 前轮闭环）→ 构建部署（rag 门禁落地 4024dd6；dsl/kb-app 随各自
发版窗口）→ 回归（三仓门禁全绿）→ 终检报告+记忆（本文件+记忆更新）——闭环。
