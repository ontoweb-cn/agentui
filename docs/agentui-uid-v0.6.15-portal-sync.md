# agentui 内置门户同步 uid v0.6.15：移植清单、适配口径与评审修正

- 日期：2026-12-24
- 上游基线：intellect-uid `v0.6.15`（tag `5750bef`；功能①②③、独立代码审查 F-14~F-16、两轮质量/安全评审修复 R-01~R-12，见 uid 仓 `tests/e2e-tests/reports/REPORT-uid-app-perm-tier-2026-12-24.md`）
- 本仓落点：提交 `b90ee1ca`（功能同步）+ 评审修正提交（本文第 4 节），分支 `simon`（= origin/main + 2，**未推送、未提版**）
- 关联：`docs/analysis/2026-12-05-agentui-uid-portal-integration-design.md`（内置化方案；shared 层快照口径）

## 1. 背景

内置门户（`src/pages/portal/`）在 2026-12-11 从 uid 前端移植（i18n 化、风格化对话框），此后 uid 侧交付了「应用权限点档位」三功能与两轮评审修复并发布 v0.6.15。本文记录把该批前端功能同步进 agentui 的移植面、适配口径、质量/安全评审结论与修正。**后端能力已随 uid v0.6.15 上线，本次只动门户前端；所有授权判定仍由 uid 服务端执行，页面门只是可见性。**

## 2. 移植清单（按功能）

| 功能 | uid 改动 | agentui 落点 |
|---|---|---|
| ① 角色只带平台档 + 服务端失效清单 | `RoleDetail.tsx` + 后端 `stale_permissions` | `portal/roles.tsx` RoleEditor：项目/团队档置灰（同码去重、platform 优先）；失效点照常显示、保存时剔除并提示数量；应用注销后的残留点单独「已失效的权限点」分组（固定 key `stale`）；目录读取失败/未登记/全停用三种空态；确认框去掉「立即生效」改为通道口径 |
| ② 项目写入（仅本人负责） | `Projects.tsx`/`ProjectDetail.tsx` + `canWriteProject` | `portal/projects.tsx`：入口/读取门含 `project:write:own`；负责人/邀请人对仅本人持有者固定本人（下拉禁用 + 说明）；建项目默认本人任职部门；按 `unit:read`/`person:read` 权限点取数（少写 `api.reject` 审计）；发布按钮逐项目 `canManage`；邀请撤销按钮改用服务端 `can_manage`；`portal/project-detail.tsx`：成员名册不随数据范围放开、缺 `person:read` 不发请求并明示、应用映射/直授面板仍只认 `project:write`、成员操作按 `canManage` |
| ③ 自动建链 | `AppDetail.tsx` 编辑对话框 | `portal/app-detail.tsx`：概览新增状态行 +「自动建链设置」对话框（开关 ×2、项目范围、预览影响范围——按表单值、清单 ≤20、注明关闭维度不建映射、保存走 `patchApp` 仅 4 字段）；项目映射页签开启时说明来路；「角色引用」只对平台档列引用 |
| 评审修复 | R-03/R-05/R-06/R-08/R-10、F-10、F-13 | 名册收紧（上条）、邀请人固定本人、`can_manage` 撤销按钮、预览文案、按权限取数；手工建映射自动填名 DNS-1123 归一（`normalizeLinkName`）；邀请 `revoked` 徽标显示「已撤销」（`StatusBadge` 增 `label` 覆盖参数） |
| shared 快照 | `permissions/format/contract/resources` | 增量同步：`ProjectWriteOwn`、`canWriteProject`、`Invitation.can_manage`、`RoleSummary.stale_permissions`、自动建链字段、`AutoLinkPreview`、`api.appAutoLinkPreview`。字段均为可选，`SHARED_VERSION` 1.0.0 不变 |

适配约定（与 12-11 移植一致）：全部新文案走 i18n（`portal.roles.*`/`portal.projects.*`/`portal.appDetail.autoLink.*`，zh/en 双份）；`window.confirm` 换 `confirmDialog`；agentui 应用详情**没有移植 uid 的「编辑」对话框**（显示名/通道等），自动建链做成概览里的独立设置入口，其余编辑面维持现状（非新功能范围，未顺手补旧账）。

## 3. 质量/安全评审（提交 `b90ee1ca` 后的一轮）

结论：**无高危/阻断项**。安全面核过：无新增危险 sink；客户端门只是可见性，写操作全部由 uid 服务端独立复核（`patchApp`→role:admin+校级、建邀请→路由门+`CheckOwnOnlyInviter`+目标校验、名册→服务层判定）；`can_manage`/`stale_permissions` 均为服务端事实源，前端不再自判授权；鉴权层（client.ts/BFF 断言注入/ee 面）未被触碰；`patchApp` 部分字段 PATCH 语义与 `requestJSON` params 支持已核实。

发现与处置（本批修正提交）：

| 级别 | 发现 | 处置 |
|---|---|---|
| 中 | 移植的门控逻辑无测试 | 补 4 组用例：`shared/format.test.ts`（canWriteProject 6 例）、`normalize-link-name.test.ts`（归一 5 例）、`__tests__/role-editor-stale.test.tsx`（失效点标注/禁用、保存提交 effective、提示带数量、不弹确认框、残留点分组）、`__tests__/projects-self-invite.test.tsx`（邀请人下拉禁用=本人、提交 `inviter_person_id`=本人） |
| 低中 | project-detail 的 `degradeNotice` 被应用面板结果覆盖，成员失败与应用失败并存时只显示后者 | 改为本次加载内收集（`membersNotice` + `appsNotice` 合并），加载开始重置。**uid 源页同样形态，两侧待下一批各自修正** |
| 低 | `autoLinkScopeLabel` 对未知枚举回退成 team_units 文案 | 改回退显示原始值（uid 同款） |
| 低 | 失效分组 key 用本地化标题 | 改固定 key `stale`（uid 同款），标题仍走 t() |
| 撤回 | 评审初判「建映射对话框缺客户端 DNS-1123 校验」 | **误报**：`plinks.errorDnsFormat`/`ulinks.errorDnsFormat` 校验本就存在（行内正则），评审 grep 关键字未覆盖 |
| 观察 | `roleGrantable` 的 `loadFailed ||` 为不可达分支 | 保留（与 uid 对齐的语义），加注释说明非清理对象 |

## 4. 验证

- `tsc --noEmit` 0 错误；`eslint`（改动文件）0 错误（`mockT` use-before-define warning 与仓内既有测试同款，jest.mock 提升所需）；
- jest：门户 + 数据专区 **17 套件 / 117 用例全过**（含本批新增 3 套件 10 用例）；
- `vite build`（production）通过。

## 5. 发布注意

1. **镜像构建前先 bump 版本**（0.8.8 → 0.8.9，仓内铁律），走 agentui-release 流水线；
2. uid 后端 v0.6.15 已在线，门户前后端无版本耦合（新门户对旧后端的功能面退化为旧行为，不会报错；当前后端已是新版）；
3. 独立 uid-portal 镜像维持不发，门户新界面以 agentui 端为准。
