# v0.8.3 网关同步激活批 — 调研笔记（9步-1）

- 日期:2026-12-19
- 模块:`v083-gateway-sync`(发版 v0.8.3:模型页主列表聚合 + aistack 目录同步器激活 + /setting 路由改名 + 同步器小修 + S3b 文案)
- 调研基础:本会话 2026-12-19 前两轮分析(含 2215 隧道活体取证),`docs/aistack-model-consumption-analysis.md`(2026-12-16)

## 1. 现状事实(全部本会话 grep/pod 实证)

### 1.1 生产(ai-prod `intellect/agentui`,镜像 0.8.2,Recreate 单副本)
- BFF 已是 gateway 模式:五 env(d29c9a6)在线(pod env 实证 `BFF_MODEL_PROVIDER_SOURCE=gateway` 等)。
- env 来源:manifest 显式 env + `envFrom`(configMap `agentui-config` + secret `agentui-secrets`,**带外管理,不在 git**)。
- ConfigMap 现值:`AISTACK_SYNC_ENABLED=true`、`AISTACK_SYNC_DRY_RUN=true`、`AISTACK_SYNC_INTERVAL_MINUTES=30`、`AISTACK_ENABLED=true`。
- 网关 registry:`aistack` provider(enabled,base_url=https://ai.wust.edu.cn/aistack/v1)+15 模型,与 aistack ready 目录**差集为零**(三方对账 26/15/15)。
- 镜像 0.8.2(12-13 构建)**缺**:48dd8d2(/proxy/v1/models 网关聚合→模型页主列表空)、bcb6a9e(同步器本体→env 惰性)。
- ArgoCD Application `agentui` 跟踪 main `deploy/k8s`,**自动同步关闭**,需手动 patch(pod env 实证历史已同步过)。

### 1.2 代码(本地 simon=a91a07a=origin/simon,已含 48dd8d2+bcb6a9e)
- 同步器 `bff/src/services/aistack-sync.ts`(391 行)+测试 `aistack-sync.test.ts`;调度挂载 `bff/src/index.ts:515-523`(boot 后 30s 首轮,默认间隔 30min,ENABLED 才启动)。
- 聚合 `bff/src/routes/llm-proxy.ts`:`/proxy/v1/models` 精确路径 gateway 分支,非 admin 只见 enabled 模型;写方法(POST/PUT/DELETE)ADMIN_ROLES 门控。
- **缺陷(本轮修复对象)**:`runSyncCycle` 调 `buildSyncPlan(routes, true)` 硬编码 providerExists=true→`createProvider` 恒 false,与文件头"缺则 PUT 创建"注释矛盾;`gatewayGet` 依赖已注入但从未调用(死代码)。后果:全新部署(registry 无 aistack 行)时模型 PUT 全 404;现网因人工已登记而无症状。
- 附带发现(拍板项,本批一并处理):
  - key 每轮 PUT(覆盖运维手工换的 key)→ 改为**仅本轮实际 createProvider 时写**;
  - 模型每轮 PUT enabled=true(回滚运维手工 disable)→ 改为**已存在的模型跳过(存在即不动)**,只 PUT 新模型;当前差集为零,上线首轮行为=零 PUT。

### 1.3 main/simon 拓扑
- merge-base c670395;main 独有 2 笔 docs(65867e6、12be172),simon 独有 8 笔。发版按既有链路:工作批提交 simon → simon merge main → chore/release-0.8.3 升版 --no-ff 合 main → tag → push --atomic。

## 2. 变更清单(9步-6 修复范围)

| # | 项 | 文件 | 性质 |
|---|---|---|---|
| F-1 | createProvider 兑现(拉 providers 判存在)+存在即不动(跳过已存在模型)+key 仅创建轮写 | `bff/src/services/aistack-sync.ts`(+测试) | 修复 |
| F-2 | S3b 双轨显式化:GatewayProviderPanel 顶部加一行说明(registry 变更只影响 /v1/runs·session;直连 chat-completions 走静态腿) | `src/pages/user-setting/setting-model/components/gateway-provider-panel.tsx`(+locale 如有) | 文案 |
| F-3 | 路由改名 /user-setting→/setting(常量+legacy 302+挂载黑名单双侧+测试+e2e fixtures,本会话已完成自测) | 12 文件(工作区现存) | 随版 |
| D-1 | S3a 立项评估文档(chat-completions 查 registry 的 Rust 改动评估) | `docs/gateway-chat-dual-track-s3a-assessment.md` | 文档 |
| — | wave2(kb 三表)不动(待 D1b),S3c/S3d 不采纳 | — | 裁决 |

## 3. 发版与部署链路(照 [[agentui-release-chain]] 执行)
1. 本地校验:`npm run type-check`;`npm test -- --maxWorkers=4`(jest 全量);`cd bff && npm run type-check && npm test -- --maxWorkers=3`(vitest 全量);本机生产构建校验(NODE_OPTIONS=--max-old-space-size=6144 输出 .tmp/)。
2. 升版本:package.json + bff/package.json → 0.8.3(kustomization/agentui.yaml 镜像 tag **镜像进 Harbor 后**第二笔改)。
3. chore/release-0.8.3 --no-ff 合 main → 附注 tag v0.8.3 → `git push --atomic origin main v0.8.3`(Gitee;github 远端不推)。
4. Jenkins Multibranch `intellect/agentui-release`:等扫出 v0.8.3 子任务(~1-2min)→ `POST .../job/v0.8.3/build` 主动触发(~15min)→ `docker manifest inspect` 判 Harbor 就绪。
5. 第二笔:deploy/k8s 镜像 tag → 0.8.3 推 main。
6. ArgoCD:先 dry-run patch 后正式 patch(application `agentui`,同步到 main);Recreate 单副本短暂中断。
7. ConfigMap 拨档:**dry-run 观察期间**保持 `AISTACK_SYNC_DRY_RUN=true`;先 `kubectl patch configmap agentui-config` 把 `AISTACK_SYNC_INTERVAL_MINUTES` 调 5min(加速观察)→ rollout restart → 观察 2-3 轮日志 → 观察通过后 patch `AISTACK_SYNC_DRY_RUN=false` + INTERVAL 回 30 → rollout restart → 激活。
   - 注:ConfigMap 变更不会自动滚 pod(不带 checksum 注解),必须手动 rollout restart。

## 4. 验证与回归口径(9步-5/8)
- 单测:vitest `aistack-sync.test.ts` 扩例(provider 缺失创建+写 key/存在不写 key/新模型 PUT/已存在跳过)+既有回归。
- 路由:jest 定向(bell-button/use-nav-menu/root-layout/plugins runtime)+bff plugins.test.ts(本会话已绿)。
- 线上:pod 日志 `[aistack-sync] cycle done dryRun=true` ≥2 轮;拨档后 `dryRun=false` 一轮 + `GET /v1/admin/providers/aistack/models` 计数不变(幂等零写实证)+ 人工加一个 standby→ready 转换不现实(生产目录稳定),以"差集为零+PUT 零错误"为激活验收;模型页主列表聚合 15 项(入口 hash 变化+前端 chunk 递归抓取验新串;登录态浏览器验证/setting/model 直达+旧路径 302)。
- smoke:`bash scripts/smoke-deploy.sh` 的 authorize 404 为既有缺陷,不算回归(记忆明载)。

## 5. 风险
- Recreate 单副本发版中断窗口(既有口径,可接受)。
- 同步器写路径首启即真写:差集为零→首轮零 PUT,风险窗口极小;若 aistack 目录在这期间变化,PUT 是幂等 upsert。
- 路由改名影响面:书签/外链经 legacy 302 兜底;/portal* 类边缘 ingress 截走问题不适用(/user-setting 不在边缘特殊规则内——nginx 层无此规则,已查)。
