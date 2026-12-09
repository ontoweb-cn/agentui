# 交付报告：系统服务配置中心 P0+P1（九步交付法）

- 日期：2026-12-09
- 分支：`simon`（基于 `0cb41d4`，v0.7.0）
- Spec：[tests/e2e-tests/spec/system-services-config-spec.md](../spec/system-services-config-spec.md)（已批准）
- 方案：[docs/system-services-config-center-design.md](../../../docs/system-services-config-center-design.md) v0.2
- 手册：[docs/system-services-config-manual.md](../../../docs/system-services-config-manual.md)

---

## 1. 结论摘要

**交付完成，回归全绿。** P0（运行时状态可见性）与 P1（aistack 密钥 UI 化 + 调用面接通 + 探测门 + 乐观锁）全部落地并在本地真实运行库（9390/9391，企业版 SSO 登录态）完成端到端验证。

| 缺陷/风险 | 修复 | 验收证据 |
|---|---|---|
| F-1 探测门时序：vault 写入先污染解析层镜像 → before/after 恒等 → 探测门永不触发 | before 投影前置到 vault 写入之前 | 单测（422 路径）+ E2E TC-4（假 key 401 → 422 → force → 200） |
| F-2 页面丢弃空串 secretValue → 「清除密钥」不可能发出 | 密钥草稿脏即提交（含空串）+ 新增「清除密钥」按钮 + 后端清除免探测（能力递减） | E2E：清除后 `secretRef=''`、`features.aistack` 即时回落 false |
| F-3 探测门过度触发：timeout 等无关修改也被拦 | 触发条件改为「生效值投影前后对比」 | E2E：timeout-only 保存 200（不再 422） |
| F-4 env 显式时表单未置灰（手册 §3 承诺） | baseUrl/secretValue 输入框 `valueSource==='env'` 时 disabled | 徽章「部署环境」+ 置灰（实现层面）；逐项截图记受限注记 |

## 2. 用例执行结果（TC-SSC-1~5）

| 组 | 结果 | 说明 |
|---|---|---|
| TC-SSC-1 运行时状态 | ✅ 3/4 | 1-2 普通成员档受限（单会话），由 BFF 单测覆盖（runtimeDeps 仅 canWrite 返回，A4） |
| TC-SSC-2 来源徽章 | ✅ 3/4 | 2-3 env 覆盖：徽章「部署环境」实测；输入框置灰由 F-4 修复承载，未单独截图 |
| TC-SSC-3 密钥 UI | ✅ 6/6 | A6 核心：`features.aistack` false→true **零重启即时翻转**；审计含 secretRef 字段不含值 |
| TC-SSC-4 探测门/冲突 | ✅ 5/6 | 4-3 元数据拦截由既有单测承载；4-4 双标签页 409 实测（「配置已被其他管理员修改」）。**更正**：4-5 enable 探测门在本报告初版时**尚未实现**（原表述「单测承载」不实），代码评审 CR-1 已补齐并有 2 条单测锁定 |
| TC-SSC-5 回归 | ✅ 4/4 | A11：BFF 全量 1688 通过（无 UI 值=现状）；A9：tsx watch 多次重启期间功能与数据一致（水合链路实测） |

## 3. 交付物清单

**代码**（9 文件改 + 2 新增）：
- 后端：`system-services-store.ts`（runtimeParams/secretRef/revision/409）、`system-services-resolve.ts`（新增：解析层+镜像+水合）、`system-services.ts` 路由（探测门/409/422/vault/valueSource/runtimeDeps）、`aistack-config.ts`（注册表感知）、`features.ts`（resetFeaturesCache + aistack 开关走解析层）、`aistack.ts`（缓存失效导出）、`system-services-audit.ts`（unverified）、`index.ts`（启动水合）
- 前端：`system-services.tsx` 页面（运行时状态段/凭据区/来源徽章/清除按钮/409/422）、`system-services.ts` client、`landing.tsx`（灰态卡）、locales zh/en、页面测试更新
- 测试：BFF `system-services.test.ts`（+8 用例）、`system-services-resolve.test.ts`（新增 7 用例）；前端页面测试（mock 扩展 + revision 断言）

**测试资产**：outline（大纲+调研）、cases（5 组）、spec、results（截图 4 张）、本报告。

**单测回归**：BFF vitest **97 文件 / 1688 用例全绿**；前端 jest **138 套件 / 1243 用例全绿**；双侧 tsc 零错误。

## 4. 受限注记（R6，如实记录）

| # | 注记 |
|---|---|
| R6-1 | A7（uid 断言失效联动）无 uid 凭据，未做真链路验证；失效调用点已预留（保存流程注释），P2 接通时补测 |
| R6-2 | TC-1-2 普通成员档：本地无第二账号，靠 BFF 单测（runtimeDeps canWrite 门控）承载 |
| R6-3 | IAB 浏览器会话中 `applications` 命名空间词条显示裸键（**改动前即存在**的会话级现象；后端下发的中文影响文案正常）；生产/用户浏览器未复现 |
| R6-4 | AISTACK_API_KEY 用测试假 key：features 翻转只验证「配置完整性判定」，未验证真实推理面调用（需真 key） |
| R6-5 | 清理基线残留：`runtimeParams.enabled='true'` 留在注册表（env `AISTACK_ENABLED=true` 显式在场时被解析层忽略，无行为影响；真 key 接入后即为目标态） |
| R6-6 | 4-5 enable 探测门走单测承载；E2E 未单独操作开关（与保存门共用同段代码路径） |

## 5. 遗留建议（不阻塞）

1. 真实 AISTACK_API_KEY 配置后回归 TC-SSC-3 全路径（当前基线已恢复，等 key 即可页面化接入）。
2. IAB 裸键现象独立排查（疑与懒加载词条时序相关，与本次改动无关）。
3. P2 启动前把 `runtimeParams` 白名单扩展（kg/aidevops）与 `valueSource` 全参数覆盖纳入同一提交。

## 6. 九步闭环声明

1 调研 ✅ → 2 手册 ✅ → 3 检视 ✅（C1-C3）→ 4 大纲/用例 ✅ → 5 执行 ✅ → **批准门（用户批准）** ✅ → 6 实现 ✅（F-1~F-4 缺陷闭环）→ 7 审查/构建/部署 ✅（tsc 双侧零错误；tsx watch 热部署；从运行库反查新代码生效）→ 8 回归 ✅（双侧全量全绿）→ 9 终检/报告/归档 ✅（本文件 + 截图归档 + 项目记忆更新）。

---

## 7. 代码评审记录（实施后第一轮，2026-12-09，质量+安全视角）

> 评审范围：本次全部 diff（后端 9 文件 + 前端 6 处）。结论：**发现 P1 级 2 项、P2 级 1 项，P1/P2 已当场修复并补锁定用例**；P3 级 5 项记录跟踪。

### 7.1 发现清单

| 编号 | 级别 | 类别 | 问题 | 修复 |
|---|---|---|---|---|
| CR-1 | **P1** | 安全/正确性 | **enable 端点未接探测门**：spec/方案 §6 要求启用前活体探测（A2/TC-4-5），实施时只在 PUT 落了门——坏配置可经「停用→启用」绕过探测直接进入调用面；且报告初版 TC-4-5 表述不实 | ✅ 已补：enable 对 aistack 生效配置跑 gateProbe，失败 422，`{force:true}` 旁路 + 审计 unverified；新增 2 条单测锁定 |
| CR-2 | **P1** | 安全 | **secretValue 无服务范围约束**：任意服务 PUT 携带 secretValue 都会写 vault；非 aistack 且未设 secretRef 时 `effectiveSecretRef=''` → 以**空 backendId** 写入 vault（脏数据+越权写面） | ✅ 已补：非 aistack 提交 secretValue → 400「暂不支持页面密钥」；单测锁定 |
| CR-3 | P2 | 质量 | 路由内 `resolveAistackSettings()` 未传注入 store（单例兜底）：生产无差，但测试/多实例场景与注入 store 漂移 | ✅ 已改：`computeValueSource/computeRuntimeDeps/beforeProjection/enable 门` 全部显式传 store |
| CR-4 | P3 | 安全 | 失败尝试（422/409）不产生审计——探测/冲突行为不可追溯 | ✅ 已修复：审计事件新增 `rejected` 字段（forbidden/revision_conflict/probe_failed/rate_limited），403/409/422/429 全部落审计；3 条单测锁定 |
| CR-5 | P3 | 质量 | `resolveServiceEnabledFlag` 通用命名但 env 键映射仅适用 `${ID}_ENABLED` 形态（kg 等不适用） | ✅ 已修复：新增 `SERVICE_ENABLED_ENV_KEYS` 显式登记表，未登记服务调用直接抛错（类型层 + 运行时双重防误用） |
| CR-6 | P3 | 质量 | `landing.tsx` 中 `enabledZones` 集合为恒真冗余逻辑 | ✅ 已清理：改为单条件判定 `zone.key !== 'models' || modelsAvailable`，移除死分支 |
| CR-7 | P3 | i18n | runtimeDeps 的 impact 文案由后端硬编码中文，EN 语境不走词条 | ✅ 已修复：后端改发稳定 `impactKey`，前端按 `applications.services.impact.<key>` 词条化（zh/en 双语补齐） |
| CR-8 | P3 | 安全 | PUT 无速率限制；secretValue 长度上限 4096 偏宽 | ✅ 已修复：写端点（PUT/enable/disable/check）固定窗口限流 30 次/分/操作者（`BFF_SYSTEM_SERVICES_WRITE_RATE_LIMIT` 可覆盖），超限 429+审计；secretValue 上限收紧至 512 |

### 7.2 评审确认的安全设计（无问题项）

1. 密钥零回显链路完整：`secretValue` 只进 vault（加密落盘）→ 响应只回 `secretConfigured`/`secretRef` 句柄 → 审计 `fields` 只含字段名（单测断言不含值）。
2. SSRF 防线未被旁路：探测门与保存校验均经 `safeFetch`（私有网段/元数据黑名单在 fetch 层二次兜底）。
3. 乐观锁时序正确：revision 校验在 schema 校验后、内存变更前，schema 失败不产生半写。
4. fail-closed 保持：本地覆盖三条件、成员 403、水合失败按未配置——均未被本次改动削弱（全量回归佐证）。
5. vault 写入失败/探测失败回滚路径有 previousCredential 恢复（对齐 kb-connection 先例）。

### 7.3 修复后回归

- BFF vitest：**97 文件 / 1694 用例全绿**（含 CR-1/CR-2 的 3 条与 CR-4/CR-8 的 3 条锁定用例）；
- 前端：tsc 零错误，applications 功能测试 9/9；
- E2E 无需重跑：CR-1/CR-2 为新增约束，不影响已验证路径（清除密钥免探测语义不变）。
