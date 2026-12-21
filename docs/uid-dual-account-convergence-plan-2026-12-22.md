# uid 双账号收敛实施方案（顾进广/Simon Gu 五层五记录，2026-12-22）

> 依据=docs/uid-dual-account-analysis-2026-12-22.md（五层身份图+成因链）。
> 本方案把收敛路径五条落成可执行的四 Phase（A 止绑核验/B merge-person 工具批/
> C 产线执行序/D 休眠账号治理），附验证矩阵与风险边界。
> 产线实据（2026-12-22 采集）见 §1。

---

## 0. 结论速览

| Phase | 仓/面 | 性质 | 内容 | 前置 |
|---|---|---|---|---|
| **A 止绑核验** | 产线数据 | 只读+一条补绑 | mem_a4e3d7e16e2ad0cb↔person 1 绑定核验（已绑✓）；**mem_52b7f3b5bebee4a3=空 member 死绑定→删除** | 无 |
| **B merge-person 工具** | intellect-uid | 代码批 | `uid merge-person --keep 1 --drop 2`：绑定/角色/单位关系迁移+HR 键（person_no=1302031）迁入 keep+drop 侧停用（status=left）+审计；kb 侧零改动（同步链自动收敛） | A |
| **C 产线执行序** | 产线数据+发版 | 数据动作+sync | merge --apply → backfill-sync person 重投 → 增量轮消费 → 投影终态断言（f818a3a8 owner kept/a1a068be disabled） | B 发版 |
| **D 休眠账号治理** | auth 库 | 决策+一条 UPDATE | wust/1302031 Casdoor 账号 is_forbidden 决策点（合并后为休眠；建议保留不禁用=保留 1302031 登录口令通道，登记 break-glass 定位）；built-in/simon email 已补✓ | C |

关键裁定（本方案与原分析 §4 的差异）：**合并方向=person 2→person 1（person 1 为
canonical）**。理由：登录链（Casdoor sub=simon→external_identity→person 1）与
owner/platform_admin 全部锚定 person 1；person 2 的 HR 键（person_no=1302031/staff_no）
**迁入** person 1，person 2 停用——反向（person 2 canonical）会迁移登录绑定与
owner，且断言链 sub=simon 的解析（account_name 两段式）需要改道，登录链风险不可控。

---

## 1. 现状身份图（产线实据 2026-12-22）

```
人类=顾进广（Simon Gu，一人）
├─ auth(Casdoor) 三账号
│   ├─ built-in/simon        email=simon@ontoweb.wust.edu.cn（本批补齐✓）  休眠管理账号
│   ├─ wust/simon            email=simon@ontoweb.wust.edu.cn               ← 实际登录账号
│   └─ wust/1302031          email=simon@wust.edu.cn                       休眠（uid 建号 12-08）
├─ uid person ×2
│   ├─ person 1  account=simon   person_no=simon*  name=Simon Gu  owner(platform_admin+tenant_role)
│   └─ person 2  account=1302031 person_no=1302031 name=顾进广    TEACHER（HR 档案）
├─ external_identity
│   ├─ person 1 ← mem_a4e3d7e16e2ad0cb（登录 member ✓）+ mem_52b7f3b5bebee4a3（空 member 死绑定）
│   └─ person 2 ← mem_968ab9af0c8f3e87（顾进广 member）
└─ team members（登录面）
    └─ mem_a4e3d7e16e2ad0cb（identities: wust-sso|simon + tgc-sso|simon 双通道 → 此 member）
* person 1.person_no 当前='simon'（非工号）——Phase B 迁入 1302031。
```

---

## 2. Phase A：止绑核验+死绑定清理（产线数据，只读+一条 DELETE）

| # | 动作 | 结果 |
|---|---|---|
| A-1 | external_identity 实查（§1 已采） | mem_a4e3d7e16e2ad0cb↔person 1 **已绑 active** ✓——P0 止绑目标已达，无需补绑 |
| A-2 | mem_52b7f3b5bebee4a3 死绑定判定 | team members 表无此行（§1 实证）→ uid 侧删除该 external_identity 行（GetExternalIdentityID 取序歧义随此消除，Phase 2 遗留建议同步闭合） |
| A-3 | mem_968ab9af0c8f3e87↔person 2 | 保持（Phase B 迁移对象） |

A-2 的 SQL：`DELETE FROM external_identity WHERE provider='intellect' AND external_id='mem_52b7f3b5bebee4a3' AND person_id=1;`（前置 SELECT 留痕）。

---

## 3. Phase B：`uid merge-person` 工具批（intellect-uid 代码）

### 3.1 CLI 形态（对齐 bind-member 风格）

```
uid merge-person --org wust --keep 1 --drop 2 [--apply]
```
缺省 dry-run 出迁移清单；`--apply` 分步执行（单事务不可行——跨 IdP/DB 双写，按步
幂等+每步审计）；一人一令牌（--keep/--drop 必须同 org 且同人核验：email/display
交叉命中或人工 `--force` 确认）。

### 3.2 迁移清单（drop→keep）

| 对象 | 迁移动作 | 表 |
|---|---|---|
| external_identity | mem_968ab9af… 等 drop 侧全部 active 绑定 → person_id=keep | external_identity |
| role_assignment | drop 侧角色（TEACHER）→ keep；与 keep 既有角色取并集（platform_admin 不受影响） | role_assignment |
| unit_member | drop 侧单位关系 → keep（unit_id 不变，person_id 改指） | unit_member |
| project 成员 | drop 侧项目成员（如有）→ keep | 项目成员表 |
| HR 键迁入 | keep.person_no/staff_no ← drop 侧值（keep 当前 person_no='simon' 非工号）；unified_id 保持 keep 侧（=simon，登录解析锚） | person |
| drop 停用 | drop.status='left'（既有词表，触发 sync 投影停用+墓碑） | person |
| 审计 | biz_audit_log `person.merge`（keep/drop/迁移清单） | biz_audit_log |

### 3.3 明确不迁移（决策点）

- **tenant_role**：owner 已在 keep（person 1）✓；drop 侧无 tenant_role——零动作。
- **idp 绑定**：drop 的 IdP 账号（wust/1302031）不迁（休眠治理=Phase D）。
- **sync_change 历史**：不动（水位语义）。

### 3.4 回归钉（单测）

- 迁移后 keep 持有全部绑定+角色+HR 键；drop=left+零残留绑定。
- drop 侧变更投递（status=left）→ kb 投影 a1a068be enabled_upstream=0。
- keep 侧 person_no 迁入后 → kb 投影 f818a3a8 unified 保持 simon（登录解析锚不变）。
- 幂等：重跑零迁移零报错。

---

## 4. Phase C：产线执行序（B 发版后）

1. `uid merge-person --org wust --keep 1 --drop 2 --apply`（dry-run 报表留痕→apply）；
2. `uid backfill-sync --org wust --objects person`（重投含 drop=left+keep HR 键的变更）；
3. 增量轮（≤5m）消费 → 投影终态断言：
   - f818a3a8：enabled_upstream=1、tenant_role=owner、person_no='1302031'（HR 键在档）；
   - a1a068be：enabled_upstream=0（drop 停用传播）；
   - effective 视图：owner 由 f818a3a8 承载、a1a068be 退出；
4. 登录链回归：sub=simon → unified=simon → f818a3a8（owner）——解析不断；
5. 门户回归：人员管理搜"顾进广"（应显示停用）+搜"Simon Gu"（owner，详情含工号 1302031）。

---

## 5. Phase D：休眠账号治理（决策点，C 后）

| 账号 | 建议 | 理由 |
|---|---|---|
| built-in/simon | 保留（email 已补✓） | Casdoor 管理面 break-glass 账号；忘记密码通道已通 |
| wust/1302031 | **保留不禁用**（登记） | uid 建号的 HR 档案登录口令通道；合并后 person 2=left，该账号登录会因 uid principal 失效而 403（fail-closed 自保护）——禁用收益低 |

---

## 6. P2 登记（不阻塞，长期项）

1. **三层键口径统一**：auth user.name（登录名）↔ person.account_name ↔ identities.sub
   ——统一为 account_name（工号）或统一登录名，方向需产品决策（涉及存量登录名迁移）。
2. **HR 源回流防回头**：person 2 由 HR 导入产生——若 HR 源仍含顾进广记录，下轮导入
   可能重建/复活 → HR 源侧同步合并（uid 导入管道对重复自然人的合并规则，A1 S-4
   的源头治理）。
3. **忘记密码歧义**：合并后登录名=simon 唯一 → Casdoor 找回歧义自然消除。

---

## 7. 验证矩阵（TC-UDE）

| 编号 | 断言 | 层 |
|---|---|---|
| 1-1 | merge dry-run：迁移清单=绑定 1+角色 1+HR 键+停用 1，零写 | uid |
| 1-2 | apply 后：keep 持 mem_968ab9af 绑定+TEACHER 并集；drop=left 零绑定 | uid |
| 1-3 | 幂等重跑零迁移 | uid |
| 1-4 | backfill 重投 → kb a1a068be enabled_upstream=0、f818a3a8 person_no=1302031 | kb |
| 1-5 | 登录回归：sub=simon → f818a3a8（owner）解析不断 | 产线 |
| 1-6 | 门户回归：人员管理双记录状态（Simon Gu 启用/顾进广停用）+详情工号 | 产线 |

---

## 8. 风险与边界

| 风险 | 缓解 |
|---|---|
| HR 源回流复活 person 2 | Phase B 后 HR 源侧合并登记（§6.2）；uid 导入管道对 status=left 人员默认不复活（复核） |
| 登录链中断 | 合并方向锚定 person 1（登录链零改动）；keep 的 unified_id/account_name 不动 |
| 权限回归 | keep 侧 platform_admin+owner 保持；drop 侧 TEACHER 迁入为并集（只增不减） |
| 跨 IdP/DB 无分布式事务 | 分步幂等+每步审计+dry-run 前置；失败重跑（绑定迁移幂等） |
| mem_52b7f3b5 死绑定来源不明 | Phase A 删除前 SELECT 留痕；若后续出现该 member 的真实用户再重建绑定 |

---

## 9. 发版窗执行序（总）

1. Phase A 止绑清理（DELETE 一条死绑定，留痕）；
2. Phase B 代码批（uid 仓：merge-person CLI+单测）→ ci_gate → v0.6.14 发版（Jenkins/兜底同 R6-R09 渠道）→ argocd sync uid；
3. Phase C 执行序（merge --apply → backfill-sync → 增量轮 → 投影断言 → 登录/门户回归）；
4. Phase D 决策落档（wust/1302031 保留登记）；
5. REPORT=REPORT-uid-dual-account-convergence-<date>.md + 台账 + 记忆。
