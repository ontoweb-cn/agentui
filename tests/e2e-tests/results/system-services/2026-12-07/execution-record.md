# system-services 执行记录（九步交付 · 步骤 5）

- 日期：2026-12-07
- 环境：BFF `127.0.0.1:9390`、前端 `localhost:9391`、已登录用户浏览器
- 用例：TC-SYS-A/B/C/D/E/F

## 1. 自动化执行结果

| 组 | 方式 | 结果 | 证据 |
|---|---|---|---|
| BFF 路由单测 | `npx vitest run src/routes/system-services.test.ts` | **15/15 通过** | 输出：`Tests 15 passed (15)` |
| BFF 类型检查 | `npx tsc --noEmit` | 通过 | 退出码 0 |
| 前端组件测试 | `npx jest .../system-services.test.tsx` | **6/6 通过** | 输出：`Tests: 6 passed` |
| 注册表基线加载 | `tsx` 读取 store | 通过 | team/kb-app/aistack 启用；rag/dsl/mem/aidevops 停用 |

## 2. 用例逐条结果

| 用例 | 结果 | 说明 |
|---|---|---|
| TC-SYS-A-01 管理员可编辑 | 受限 | 自动化无登录态，未执行 |
| TC-SYS-A-02 普通成员只读 | 受限 | 需可登录会话 |
| TC-SYS-A-03 未登录访问 | **通过（部分）** | 浏览器访问 `/applications/services` 被重定向到 SSO 登录页（`https://ai.wust.edu.cn/auth/login/...`，含“统一身份认证”），未渲染服务列表 |
| TC-SYS-B-01 ~ 04 | 未执行 | 依赖登录与写权限 |
| TC-SYS-C-01 ~ 03 | 部分 | C-02 的能力校验由单测覆盖（PUT/enable 均返回 400） |
| TC-SYS-D-01 ~ 03 | 部分 | 健康语义由代码与单测覆盖；说明：team/kb-app 301、aistack 302 现应显示“可达（能力未验证）” |
| TC-SYS-E-01 | **通过（静态）** | 注册表：仅 kb-app 启用，rag/dsl/mem 停用且 aud=kb-app |
| TC-SYS-E-02 | **现状注记** | signer `AUD_MAP=/intellect-kb=rag`；kb-app chart 默认 `uidAssertion` 为空，`values-aiwust.yaml` 中为注释态（值为 rag）。目标值需同窗口切换 |
| TC-SYS-F-01 | 受限 | 本机无 uid 断言私钥；features 预期 `intellect-uid=false`，菜单不显示 |

## 3. 缺陷编号与处置

| 编号 | 描述 | 状态 |
|---|---|---|
| F-01 | kb 组身份模型错位（rag/dsl/mem 独立启用） | 已修复（本地注册表基线） |
| F-02 | signer/ kb-app 的 aud 仍为 rag | 待同窗口部署（受限：无集群权限） |
| F-03 | aidevops 不支持 uid 断言却被允许配置 | 已修复（能力校验拒绝 + 默认停用） |
| F-04 | signer 白名单缺 aidevops | 待接入后补（依赖 F-03 方案） |
| F-05 | exchange Secret 未注入 | 待运维 |
| F-06 | 注册表无能力校验 | 已修复（PUT/enable 400） |
| F-07 | 健康语义误导 | 已修复（reachable 状态 + 文案） |

## 4. R6 受限注记

| 编号 | 受限项 | 原因 | 后续 |
|---|---|---|---|
| R6-01 | 浏览器 UI 用例（A/B/C/D） | 自动化浏览器无 SSO 账号，访问即被重定向登录 | 需测试账号或用户已登录浏览器接管 |
| R6-02 | signer/kb-app/aidevops 运行态验收 | 本机无集群权限与部署通道 | 需运维部署窗口 |
| R6-03 | 门户菜单可用性 | 缺 `agentui-uid-assertion` 私钥 | 需集群 Secret 导出 |
| R6-04 | 截图证据 | UI 用例未执行，无截图 | 随 UI 用例补拍 |

> 执行口径：R1 未被违反（未用 API 直调制造业务数据）；受限项均按 R6 如实记录。

## 5. 步骤 6–8 补充记录

| 项 | 结果 |
|---|---|
| signer 补丁 | `AUD_MAP=/intellect-kb=kb-app`、白名单追加 `aidevops`；YAML 解析通过 |
| kb-app 补丁 | values 注释 aud 改为 `kb-app`；YAML 解析通过 |
| aidevops 路线 A | EdDSA/JWKS 验签分支落地；`test_bearer_auth.py` **60/60**；`py_compile` 通过 |
| 前端构建 | `npm run build` 成功（约 1m07s） |
| ESLint（改动文件） | 0 错误 |
| BFF 全量回归 | **95 文件 / 1641 用例通过** |
| UI 回归 | BLOCKED：外部浏览器工具在当前环境不可用，未生成截图（R6-01/04） |

## 6. 代码评审修复（追加）

| 项 | 结果 |
|---|---|
| CR-1 本地覆盖生产防护 | 改为正向本地信号（development 或 localhost origin）；新增 2 条单测 |
| CR-2 JWKS 未知 kid 放大 | 缓存键查找 + kid 负缓存 + 刷新限频；新增 2 条单测 |
| CR-3 默认白名单缺 aidevops | 默认值补齐；新增接受用例 |
| CR-4 leeway 非法值启动失败 | 两个 config.py 改容错解析，回落 60s |
| CR-5 断言 aud 仍为 rag | proxy.ts 默认值与 agentui-config.yaml 同步为 kb-app |
| CR-6 配置变更无审计 | 新增审计 sink，记录 update/enable/disable 与操作者 |
| 回归 | BFF **1645 用例通过**；aidevops **62/62**；tsc/py_compile 通过 |


