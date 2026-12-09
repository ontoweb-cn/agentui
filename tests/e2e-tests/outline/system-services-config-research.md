# 调研笔记：系统服务配置中心化（P0+P1 实施范围）

- 日期：2026-12-09
- 模块：`system-services-config`（系统服务页新能力：运行时状态 / 来源徽章 / aistack 密钥 UI）
- 上游方案：[docs/system-services-config-center-design.md](../../../docs/system-services-config-center-design.md)（v0.2，评审后修订版）
- 权限与部署分析：[docs/system-services-permission-and-deployment-analysis.md](../../../docs/system-services-permission-and-deployment-analysis.md)

---

## 1. 实施范围（本次交付 = P0 + P1）

| 阶段 | 内容 | 出处 |
|---|---|---|
| P0 可见性止血 | 服务卡「运行时状态」只读段（依赖清单+缺失提示，纯前端静态映射）；`/system` 隐藏专区灰态+原因；依赖明细仅 canWrite 渲染 | 设计 §10 P0 / 评审 R3 |
| P1 aistack 打通 | aistack 卡 API Key 写入（vault）+ runtimeParams 覆盖（env 未设时）+ features 受控失效 + 代理消费 UI 值 + 保存探测门 + revision 乐观锁 + valueSource 徽章 | 设计 §6 C2 / §15.1 / §15.3 |

P2-P4（其余服务收敛、kb 融合、uid 私钥 vault）不在本次范围。

## 2. 前端组件树（改动定位）

| 文件 | 角色 | 改动 |
|---|---|---|
| `src/ee/features/applications/pages/system-services.tsx` | 服务卡页面（668 行） | 卡片新增③运行时状态段+②凭据段（P1 先对 aistack 启用）；保存载荷带 revision/secretValue；409/422 处理 |
| `src/services/system-services.ts` | API client | `SystemService` 类型扩展（valueSource/runtimeDeps/revision）；payload 扩展；409/422 错误分类 |
| `src/ee/features/system/landing.tsx` | /system 专区首页 | 模型专区灰态卡+缺失原因（数据来自 features+依赖映射） |
| `src/ee/features/system/zones.ts` | 专区单一事实源 | `availableSystemZones` 支持灰态输出（不改变现有过滤行为） |
| `src/ee/features/applications/locales/zh.ts` / `en.ts` | 词条 | 新增运行时状态/来源徽章/凭据文案（zh+en 双语，评审 R9） |
| 依赖映射表（新增常量模块） | P0 数据源 | 每服务依赖项→features 键→缺失提示文案（静态常量，评审 §14.3 跟踪漂移） |

前端门控真源：`useModelsAvailability()` = `features.aistack && features['intellect-uid']`（`src/ee/features/models/availability.ts:19-21`）——P1 后端接通后**前端零改动**即生效。

## 3. 后端改动点清单

| 文件 | 改动 | 关键既有事实 |
|---|---|---|
| `bff/src/services/system-services-store.ts` | record 扩展 `runtimeParams?` / `secretRef?` / `revision`；update 带 revision 校验（不匹配抛冲突）；原子写不变 | 现有 `update()` 无锁（`system-services-store.ts:192-205`）；原子写 234-248 |
| `bff/src/routes/system-services.ts` | PUT 扩展 body（runtimeParams/secretValue/revision/force）+ 409/422；值类型校验（R2：URL 键走 isUrlSafe+元数据黑名单）；探测门（保存消费面参数先 check，失败 422 需 force，审计 unverified）；GET 扩展 valueSource + runtimeDeps（canWrite 门控）；注入 tokenVault | 权限 resolveActor :279-304；aud 白名单 :204-233；enable 静态校验 :480-523 无活体探测 |
| `bff/src/services/system-services-resolve.ts`（新增） | 解析层：`resolveParam(serviceId, key)` = UI 值→env 兜底→默认；显式 env 判定按设计 §15.2 清单 | 无 UI 值=现状行为（硬验收 A11） |
| `bff/src/services/features.ts` | `resolveFeatures` 的 aistack 分支改走解析层；导出 `resetFeaturesCache()`（改造 resetFeaturesCacheForTests，含 kgProbeFailed 复位） | `cachedFeatures` 永久缓存 :122-124；`kgProbeFailed` :111 |
| `bff/src/services/aistack-config.ts` | `loadAistackConfig` 增加「解析层覆盖」入口（env 未设时读注册表 runtimeParams） | env 判定 :50-52（无默认）/:77-80（Key 必填） |
| `bff/src/routes/aistack.ts` + `bff/src/index.ts` | 代理消费解析层配置；保存后失效联动 | aistack 路由现有 env 消费 |
| `bff/src/index.ts` | `c.set('tokenVault', tokenVault)` 注入 systemServicesRoutes（先例 `index.ts:150` kb-connection 同款）；`systemServicesStore.load()` :440 不变 | vault 单例 `index.ts:93` |
| `bff/src/services/system-services-audit.ts` | 审计事件扩字段：`changedFields`/`valueSource`/`unverified`（不含值） | 现有 sink :console 单行 JSON |
| 单测 | `system-services.test.ts`（现 19 例）+ `features.test.ts` 扩展 | 运行口径：**从 bff/ 目录跑 jest**（项目记忆） |

## 4. token-vault 事实（P1 密钥落盘复用）

```ts
interface ITokenVault {           // token-vault.ts:44-70
  getCredentials(backendId): Promise<Credential | null>;
  setCredentials(backendId, credential): Promise<void>;
  deleteCredentials(backendId): Promise<void>;
  listBackendIds(): Promise<string[]>;
}
type Credential = { kind: 'bearer-token'; token: string } | { kind: 'email-password'; ... }
```

- 密钥文件：`HARNESS_TOKEN_ENCRYPTION_KEY` env 或自动生成 `bff/data/vault-key.txt`（本地当前为自动生成，BFF 启动日志已确认）；
- backendId 约定：用 `system-service:aistack` 命名空间，避免与 harness backend id 冲突；
- 写入回滚先例：kb-connection `:600-625`（vault 写失败回滚 previousCredential）——P1 同款；
- 409 文案先例：`'配置已被其他管理员修改,请重新加载后再保存'`（`kb-connection.ts:528`）。

## 5. 运行库与验证环境（真实运行库口径）

| 项 | 值 |
|---|---|
| 本地 BFF | `127.0.0.1:9390`，`tsx watch`（只监听 `bff/src/`，改动即重启） |
| 本地前端 | `localhost:9391`，vite（HMR） |
| 部署真源 | dev 模式=源码直跑，无构建产物缓存问题；生产口径另记（Harbor 特征串） |
| 登录态 | 浏览器已登录（企业版 SSO，用户 simon；LOCAL_ADMIN=1 → canWrite=true） |
| 现状基线 | features 六项全 false（AISTACK_API_KEY 空、uid 四要素缺）——P1 验收的翻转目标 |
| 单测 | BFF：**vitest**（`cd bff && npx vitest run src/routes/system-services.test.ts …`；回归口径 `cd bff && npx vitest run`）；前端：仓库根 `npx jest` |

## 6. 约束适用声明

- R1 纯用户等价：业务操作走浏览器 UI；诊断性只读 GET（features/system-services）允许；
- R2 夹具：本模块无文件上传，无夹具；测试数据=表单输入；
- R3/R5：测试数据用 `e2e-` 前缀标记（aistack Key 值用 `e2e-test-key-*`）；测试后清理（停用/恢复基线）；
- R6：受限项如实注记（uid 四要素无凭据 → A7 等用例受限降级）。

## 7. 手册↔代码检视差异清单（步骤 3 产物）

| # | 差异 | 处置 |
|---|---|---|
| C1 | 现有手册（system-services-manual.md §6）写「检查连通性=只读角色不可用」，与本次保留口径一致，无需改；但「运行时状态」为新能力，旧手册无条目 | 新能力写入新手册（docs/system-services-config-manual.md），步骤 9 终检时回头在旧手册补一行指引 |
| C2 | 设计文档 §8 写「/system 隐藏专区灰态」，但 zones.ts 现状是**直接过滤掉**模型专区（`availableSystemZones` filter）——手册按「灰态可见」写，代码按此实现 | 无差异，实现目标即灰态 |
| C3 | valueSource 徽章全员可见（GET view），但「依赖明细 runtimeDeps」仅 canWrite——手册需明确两档可见性 | 已在手册 §2/§3 分档写明 |
