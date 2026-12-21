# simon 同名双账号与「错挂 email」深度分析（2026-12-22）

> 缘起：忘记密码闭环评估中发现的 auth 库两处数据疑点——"simon 同名双账号其一空
> email、1302031 错挂 simon@wust.edu.cn"。本分析以五层身份图全据采集还原成因链，
> 并修正前批一处定性。

## 1. 全据身份图（同一自然人=顾进广/Simon Gu，五层五记录）

| 层 | 记录 | 创建时点 | email/备注 |
|---|---|---|---|
| **auth(Casdoor) user ①** | owner=**built-in**/name=simon/Simon/**email=simon@ontoweb.wust.edu.cn**（2026-12-22 用户令补齐，行备份=auth-db pod /tmp/bak-user-builtin-simon.csv） | 2026-10-03 | **pre-uid 时代手工建的管理员本地账号**（Casdoor 初装期的 built-in 组织账号；email 原空） |
| **auth user ②** | owner=wust/name=simon/Simon Gu/simon@ontoweb.wust.edu.cn | 2026-10-23 | wust 组织账号（10-23 手工/早期流创建，ontoweb 邮箱） |
| **auth user ③** | owner=wust/name=**1302031**/顾进广/simon@wust.edu.cn | 2026-12-08 | **uid 建号产物**（Name=account_name=工号 1302031；email=uid person.email 原样写入） |
| **uid person ①** | id=1/account=simon/name=**Simon Gu**/email=simon@ontoweb.wust.edu.cn/unified=simon | 初版种子 | 门户管理员（owner 已授予此人记录） |
| **uid person ②** | id=2/person_no=**1302031**/account=1302031/name=**顾进广**/email=simon@wust.edu.cn/unified=1302031 | HR 主数据导入 | 工号档案记录 |
| **team member** | **mem_a4e3d7e16e2ad0cb**/display=simon/email=simon@ontoweb.wust.edu.cn（唯一 member 行；mem_52b7f3b5… 为 uid external_identity 的第二条绑定线索，members 表无此行=该绑定指向空 member） | — | SSO 登录身份 |
| **kb identity_user ×2** | f818a3a8（Simon Gu/owner/uid）+ a1a068be（顾进广/normal/uid） | 同步投影 | 双行并立已由 3c 处置（local 双行停用） |

**登录身份链实证**：gateway identities（team 库）= `wust-sso|simon→mem_a4e3d7e16e2ad0cb` 与
`tgc-sso|simon→mem_a4e3d7e16e2ad0cb`——**双 SSO 通道（wust-sso/tgc-sso）登录名均为
`simon`**，命中同一 member。即：该自然人实际登录用的 Casdoor 账号=`simon`（不是
1302031）。

## 2. 成因链还原

1. **2026-10-03**：Casdoor 初装，手工建 built-in/simon 管理员（无 email——本地管理
   账号，当时无邮件需求）。
2. **2026-10-23**：手工建 wust/simon（Simon Gu，ontoweb 邮箱）——正式使用账号。
3. **2026-12-08**：uid 建号流水为 HR 主数据人员批量建号——顾进广（工号 1302031）
   生成 **wust/1302031**，email 原样写入 HR 主数据的 person.email=simon@wust.edu.cn。
4. **双 uid person 成因**：person 1（Simon Gu/account=simon）与 person 2（顾进广/
   工号 1302031）= 同一自然人的两条主数据记录——**English 名记录与工号档案记录
   未合并**（A1 S-4/R-05 场景：account_name 唯一键按两条记录各自成立，无合并工具）。
5. **"错挂"定性修正**：1302031 的 email=simon@wust.edu.cn **不是错挂**——该自然人的
   员工邮箱即 simon@wust.edu.cn（display=simon 与 Gu 姓氏吻合）；真正的问题是
   **同一自然人两条 person 记录各自持 email**（ontoweb 与 wust 两邮箱并存），
   触发 A1 S-4 双账号判定。前批"错挂"措辞修正为"双记录并存"。

## 3. 影响面

| 面 | 影响 |
|---|---|
| 登录 | 实际登录=wust/simon（identities 双通道实证）；built-in/simon 与 wust/1302031 为休眠账号 |
| 密码重置（门户，按 person） | 重置 person 1 → 改 **wust/simon** 密码（登录账号，邮件可达 ontoweb ✓）；重置 person 2 → 改 **wust/1302031**（休眠账号，邮件可达 wust ✓）——**改哪个取决于管理员选哪条 person 记录**，选错则"重置了但登录不上" |
| 忘记密码（自助） | 登录名=simon → Casdoor 按登录名找回 → **两条 name='simon' 记录歧义**（built-in 无 email 必然失败；wust/simon 可达）——Casdoor 找回按 name 精确匹配时的多行行为=验证码发往第一行，用户感知不可控 |
| 权限 | owner 在 person 1（f818a3a8）与 local 行（已停用）；person 2（顾进广）= normal——若登录链改绑 person 2，权限跌 normal（F2 同款） |
| idp_unified_id | person 1 unified=simon、person 2 unified=1302031——kb 断言链 sub=学工号口径下登录解析命中 **1302031→person 2（normal）**，与 G1 结论的"天然咬合"存在例外（unified 口径因人而异） |

## 3.5 用户裁定（2026-12-22，推翻合并建议）

**两条 uid person 记录=有意设计**：person 1（simon/Simon Gu，platform_admin+owner）
为**管理员账号**，person 2（1302031/顾进广，TEACHER）为**实际工作账号**——管理员
账号与工作账号分离（最小权限惯例：日常作业不携带管理特权）。据此：

- **§4 的合并建议（P1 主数据合并）撤销**——双记录非数据质量问题，不作合并；
- §4 其余条目重新定性：
  - P0 止绑：mem_a4e3d7e16e2ad0cb↔person 1 已绑 ✓（管理员账号的登录绑定，符合设计）；
  - mem_52b7f3b5bebee4a3 空 member 死绑定清理=仍有效（低优先级卫生项）；
  - P1 休眠账号治理：built-in/simon email 已补✓；wust/1302031=工作账号的登录
    通道**保留不禁用**（非休眠——是其本人第二登录口令通道）；
  - P2 三层键口径统一：键分层（登录名 simon ↔ 工号 1302031）=设计使然，不统一；
- **影响面重估**：密码重置按 person 选行=双账号设计的正确行为（管理员账号重置
  管理员密码/工作账号重置工作密码），"选错则改错账号"不再是缺陷而是操作语义；
- **巡检口径**：detectForeignRows 对双记录的 foreign_source_row 记账=仍正确
  （记录来源标签），但后续分析/排障不得再据此判"待合并"。

## 4. 收敛路径（建议，按优先级）

1. **P0 止绑**：bind-member 对该自然人补 `mem_a4e3d7e16e2ad0cb ↔ person 1` 绑定
   （若尚未绑——external_identity 2 条预存绑定疑似含此键，先查再补）；统一
   "登录 member ↔ uid person 1"的机器可读配对。
2. **P1 主数据合并：已撤销**（§3.5 用户裁定——双账号为有意设计）。本条原建议
   作废留痕；若未来出现真正的误建双记录（非管理员/工作分离），按当时数据另行评估。
3. **P1 休眠账号治理**：built-in/simon email 已补齐（2026-12-22 用户令执行，
   simon@ontoweb.wust.edu.cn——忘记密码邮件通道对该账号打通）；wust/1302031 待
   person 合并后自然收敛。
4. **P2 三层唯一性对齐**：auth user.name（登录名）↔ uid person.account_name ↔
   team identities.sub 三层的键口径统一为 account_name（工号）或统一为统一登录名，
   避免"同一人多层不同键"再生产。
5. **P2 忘记密码歧义**：Casdoor 按 name 找回的多行行为实测（两行 name=simon 时
   验证码去向）——合并后自然消除。

## 5. 与既有台账的关系

- A1 S-4/R-05（双账号不合并）=本例的机制级预告；本例=该机制在主管理员账号上的
  实际发生。
- A1 S-3/R-02（external_identity 绑定缺口）=bind-member 批已部分闭环（5 条绑定），
  但 person 1 与登录 member 的配对仍需 P0 止绑确认。
- S7/5.4（mem_ 前缀入库保留/解析剥离）=双行投影的旁因之一。

关联：uid-team-sync-mechanism-and-conflict-analysis-2026-12-21.md §6.2、
REPORT-uid-smtp-forgot-closure-2026-12-22.md（email 数据质量初报——本分析修正
"错挂"定性）、A1 全文（机制底档）。
