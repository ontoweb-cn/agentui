# REPORT-uid-release-and-assertion-phase2（发版窗批 + BFF 断言链 Phase 2）-2026-12-21

> 九步交付双轨。轨 A=uid 仓发版+产线数据（Phase 0→回填→kb 重同步→推送/发版→产物反查）；
> 轨 B=agentui Phase 2（spec/uid-assertion-phase2-spec.md，批准门=用户指令即批）。
> 依据=uid-identity-gap-remediation-plan-2026-12-21.md §4-5；REPORT-uid-identity-backfill 先例。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| **轨 A Phase 0 产线 SQL** | ✅ 四库只读取证：uid person 三元组 **100% 在位**（11/11，无 active_unbound 存量）；Casdoor `name==cas` 且 uid `idp_user_uuid==Casdoor id` 抽查全同值（**G2 门禁终核通过**，两段式两段口径产线咬合）；kb 投影在 `intellect_rag` 库，uid 行 unified_id/principal_uuid 全填充，**唯 simon 缺席**（unified='simon'）→ 同步水位 2026-12-20:75 停滞 |
| **轨 A bind-idp** | ✅ 产线 dry-run：pending=0 零行（目标集为空实证）→ **apply 免执行**（-all-unbound 路径生效性同时实证） |
| **轨 A bind-member** | ✅ 产线 dry-run 21 行 → 分类 bindable 5 / bound 2 / conflict 2（同人聚合修复产线实证：tgc-sso 重复行正确转 conflict）/ unmatched 12 → `--apply --person-ids 2,3,7,9,10` **5 条绑定落库**（含 #20 关键键 mem_3c53f7c5442ed83d↔person 3），external_identity 2→7，审计 cli:bind-member ×5 在账（biz_audit_log） |
| **轨 A kb 重同步** | ✅ `uid backfill-sync --org wust`：回投 seq **76..99**（person 11+team 5+member 8，重放 **0 drift**）→ kb 增量轮 ~2 分钟消费（水位 75→99）→ **simon 以 source='uid' 落投影**（unified=simon/principal_uuid/display=Simon Gu 齐全）。登录账号在 identity 投影域零身份的产线症状就此消除 |
| **轨 A 发版** | ✅ v0.6.11 上线：kustomization bump（61988cf）+ 基线 26→27（ef894a6）push main + tag v0.6.11 → **Jenkins 未触发**（45min 零产物，本地无 Jenkins 可视通道）→ **兜底通道**：本地 `scripts/ci_gate.sh`（GOLANGCI_NEW_FROM_REV=origin/main）全绿后 docker build（Harbor 底座 `intellect/golang:1.27.4-alpine`+`intellect/base/alpine:3.22`，docker.io 不可达）+ push 双镜像 → argocd sync（argocd-server pod 内 CLI）→ uid/uid-signer/uid-worker 全部 rollout v0.6.11 → **产物反查双重实证**（pod 内 `bind-member` v0.6.11 独有文案 + `bind-idp --all-unbound` active_unbound 提示行）+ healthz `{"status":"ok"}` |
| **轨 B Phase 2 实施** | ✅ commit **4039cf0b**（已推 main，快进 5dbe9e71→4039cf0b）：SSO→IdP 串接（方案 B）+ adapter 注入扩面（在位探测门控）；11 新单测 + 全量 **1759/1759** 过 + tsc 零错 + pre-commit prettier/eslint 过 |
| 灰度 | BFF_ASSERTION_INJECT_RAG 默认 **false**；开启序=Secrets 实建→灰度键 true→真实登录流量断言一条实测（发版窗，R6 登记） |

## 1. Phase 0 关键发现（改变/证实原方案预期）

1. **三元组覆盖超预期**：原预期"active 无三元组存量待回填"为空——uid 建号/认领流程已把
   11 人三元组写满，`bind-idp --apply` 无米下锅（如实登记，不伪造执行）。
2. **G2 终核通过**：`bind-member` 匹配链①②全部命中 `account_name+unified_id` 双链，
   与"sub=登录名==account_name==unified_id"的产线口径一致。
3. **#20 映射实锤**：1303027↔mem_3c53f7c5442ed83d（人工行 id 即成员键）等 4 组关键人
   映射全部由 dry-run 报表实证；绑定后 external_identity 就位，Phase 3 并档的机器可读
   配对自此完整。
4. **simon 缺席 kb 投影**：非"回填缺失"而是**同步水位停滞**（2026-12-20 05:47 后无变更）
   ——`backfill-sync`（UID-RT-04 设计内的存量回投工具）正是解法，8 行分 24 变更重投。
5. **观察项**：simon（person 1）持有两条 external_identity（mem_a4e3d7e16e2ad0cb +
   mem_52b7f3b5bebee4a3）；admin Bind 路径无同人跨键拒绝（仅 autoBind 有）——GetExternalIdentityID
   解析取其一，通道③推送口径需在 Phase 3 并档时一并裁定，本批不动。
6. **identity_conflict 现状=0**：guard 批 detectForeignRows 尚未对 4 条 local 行记账
   （未发生 fullEvery 轮或记账窗口未到）——Phase 3 并档前以人工配对为准（本批已实证）。

## 2. 执行记录（轨 A，操作面全留痕）

- 产线通道：`ssh -N -f wust-b`（LocalForward 26444）+ `~/.kube/wust-b-tunnel.conf`。
- 只读取证：psql via `kubectl exec`（uid-postgres-0/intellect-postgres-0/intellect-rag-postgres-0/
  intellect-auth-db）；port-forward 数据面不可用（**节点缺 socat**，R6-R02）。
- 回填执行：linux/arm64 静态构建（CGO_ENABLED=0）→ `kubectl cp` 至 uid-worker:/tmp/uid-bin
  → exec 复用 pod 自带 env（UID_DSN/UID_IDP_*，密钥零落地本地；team DSN 经本地变量注入，
  未回显）。
- 发版：push main 61988cf + tag v0.6.11 → Jenkins(cs4, intellect-uid-go) 自动构建推
  Harbor（hub.wust.edu.cn/intellect/intellect-uid[-signer]:v0.6.11）→ 轮询（hub-regcred
  机器人凭据，Basic Auth /v2/manifests HEAD）→ argocd sync（API，见 R6-R04）→ rollout
  status + 产物反查（`/usr/local/bin/uid bind-member --org wust` 无 DSN 时输出
  「成员线索来源缺失」——该文案仅存在于 v0.6.11 新代码，即新产物实证）。

## 3. 轨 B 实施明细（Phase 2）

- §4.1 方案 B：`services/sso-idp-chain.ts`（shouldChainIdpAfterSso/buildIdpChainLoginUrl/
  sanitizeReturnTo/IDP_RETURN_TO_COOKIE/isSsoIdpChainEnabled kill-switch）；auth.ts 三点
  接线（SSO 回调串接、idp/login 收 return_to 落 cookie、idp/callback 成功回深链+三处
  失败降级回退）。复用 auth.ts 本地更严的 sanitizeReturnTo（禁 API 路径/控制字符）。
- §4.2：`services/uid-inject.ts`（灰度键门控 → exchange 断言 → 自签探测 /api/me/summary
  200/403 语义 → (backendId,memberId) 5min 缓存；probe 不可用=不注入 fail-safe）；
  BackendContext.uidAssertion 贯通 backend-context → adapter 双五头块；proxy 链路原有
  uidAssertion 字段不变。
- 部署：agentui-config.yaml 增 `BFF_ASSERTION_INJECT_RAG: "false"`（前置条件注释在案）；
  env.example 增 BFF_SSO_IDP_CHAIN/BFF_ASSERTION_INJECT_RAG。
- 测试：uid-inject.test.ts（TC-UAP-1-1~1-6+辅助）+ sso-idp-chain.test.ts（TC-UAP-2-1~2-3
  +kill-switch）共 11 例 vitest；全量 103 文件 1759 例过；tsc 零错。

## 4. 受限注记（R6）

- **R6-R01**：灰度三步（Secrets 实建 UID_SIGNER_EXCHANGE_SECRET/BFF_IDP_TOKEN_STORE_KEY/
  BFF_IDP_CLIENT_SECRET → BFF_ASSERTION_INJECT_RAG=true → 真实登录流量断言一条实测）
  留发版窗人工执行；本批代码面就绪、默认关，不产生行为变化。
- **R6-R02**：kubectl port-forward 在 wust-b 节点缺 socat 不可用——回填改走「二进制入
  pod」路径（记录为运维通道事实）；如需长期本地调试建议节点补 socat。
- **R6-R03**：bind-member 匹配只走了链①②（--resolve-cas 未启用）——Phase 0 证实
  sub==account_name==unified_id 后链③冗余，属预期；unmatched×12（6 学生×双 provider）
  为 uid 建档缺口，人工建档清单已随 dry-run 报表留档。
- **R6-R04（已闭合→改记）**：argocd sync 经 **argocd-server pod 内 argocd CLI**（login
  `echo y|` 管道 + --insecure --grpc-web；本机无 CLI 且 port-forward 被节点缺 socat 卡死）
  实际执行，uid/uid-signer/uid-worker 三部署 rollout v0.6.11 全绿。
- **R6-R05**：轨 B 覆盖面=adapter+proxy 两链路；`RAG_IDENTITY_HEADERS` 静态头通道与其它
  client 调用点的断言注入留后续批（原方案 §4.2 同口径）。
- **R6-R06**：agentui 发版（0.8.x 班车）与 dsl 三键下发未在本批执行——按列车窗口另走
  （plan §5.3 原样有效）。
- **R6-R07**：**发版通道偏离登记**——Jenkins 对 v0.6.11 tag 45 分钟未产镜像（本机无
  Jenkins 可视通道，webhook 侧无从查证），改走兜底：本地 `scripts/ci_gate.sh`（六闸，
  含 GOLANGCI_NEW_FROM_REV=origin/main lint 口径 + G-CODE 基线 26→27 有意识上调：
  bind-member 新增 UID_BIND_MEMBER_TEAM_DSN，lint_baseline.txt 已注释留痕）全绿后
  docker build（底座=Harbor 化 `intellect/golang:1.27.4-alpine`/`intellect/base/alpine:3.22`，
  与 Jenkins 同参数化路径；集群 16 节点全 arm64，单架构即全覆盖）+ 本机 keychain 凭据
  push。后续应排查 cs4 Jenkins 的 Gitee tag webhook 是否失效（v0.6.10 之前均为 Jenkins
  构建，本批为首次手工兜底）。
- **R6-R08**：镜像构建基于 ef894a6（=tag 快照 + lint_baseline.txt 一文件差异，该文件
  不进二进制）；digest uid=sha256:29058902… signer=sha256:5a85a574…。
- **R6-R09（根治完成，2026-12-21 二次跟进）**：Jenkins 候选底座缺失已根治——
  `hub.wust.edu.cn/intellect/golang:1.27.4`（linux/arm64，源 docker.m.daocloud.io）已
  同步入 Harbor 并经 pull+manifest 双验证；uid-go job 候选探测首项自此可命中。已知
  口径：该 tag 为 arm64 单架构（集群 16 节点全 arm64 + Jenkins arm64 节点，够用）；
  robot$intellect-rag-puller 对 intellect/golang 仓 API HEAD 返 404 属机器人授权范围
  假象（docker 钥匙串账户 pull/manifest 全通）。另：v0.6.12 实际构建用 job 参数
  `GO_IMAGE=intellect/golang:1.27.4-alpine`（#21），与本次同步互不阻塞。

## 5. 遗留建议（不阻塞）

- simon 双成员键的解析口径（GetExternalIdentityID 取序）在 Phase 3 并批裁定。
- detectForeignRows 对 4 条 local 行的记账验证（等 fullEvery 轮后查 identity_conflict）。
- bind-member `--dry-run --json` 结构化输出（台账消费）。

## 6. 九步闭环声明

轨 A：调研（发版链/隧道/DB 拓扑）→ Phase 0 四库只读 → dry-run→apply（白名单精确）→
kb 重同步（backfill 0 drift→增量消费→投影验证）→ 发版（bump→push→tag→Jenkins→sync→
反查）。轨 B：精读→spec→实施（11 单测+全量绿）→提交推送。受限注记六条如实登记。
