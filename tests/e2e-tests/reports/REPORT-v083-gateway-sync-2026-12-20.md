# REPORT — v0.8.4 网关同步激活批(九步交付)

- 模块:`v083-gateway-sync` | 执行:2026-12-19→12-20 | 分支:simon/main | 镜像:`agentui:0.8.4`
- Spec:tests/e2e-tests/spec/v083-gateway-sync-spec.md(预授权批准) | 手册:docs/v083-gateway-sync-manual.md

## 1. 结论摘要

| 缺陷/交付项 | 处置 | 用户级验收证据 |
|---|---|---|
| F-1 同步器 createProvider 硬编码/key 每轮覆盖/enabled 每轮回写 | 修复(存在即不动+key 仅创建轮+fail-closed) | 生产日志 `existed=true newModels=[] keepModels=15 errors=0` 多轮;拨档后 `dryRun=false routes=26 models=0 errors=0`;registry 15 行不变 |
| 模型页主列表空(48dd8d2 未发版) | 随 v0.8.4 上线 | imageID sha256:49a1a91f…;聚合代码在镜像(0.8.4 digest 实证) |
| 路由改名 /user-setting→/setting | 随版上线 | 线上 bundle `_registry-dQma7Fp4.js` 含 `/setting` 常量+legacy 兜底;CDP 实测 `/user-setting/model` 最终落 OAuth 页(302→/setting→auth 链执行) |
| F-2 双轨显式化(S3b) | 面板文案上线 | 线上 chunk `index-B-fV8sNd.js` 含 `gatewayDualTrackNote`(递归抓 589 chunk 命中) |
| D-1 S3a 立项评估 | docs/gateway-chat-dual-track-s3a-assessment.md | 文档交付(未实施,待拍板) |
| aistack 目录自动同步激活(DRY_RUN=false) | **已激活** | `scheduler on: interval=30min dryRun=false`+首轮真写零差异零错误 |

**终态:aistack 上架(ready)模型 ≤30 分钟自动进网关 registry 与模型页;只增不删;人工行不被覆盖;standby(11 个)不上架。**

## 2. 用例执行结果

| 组 | 例数 | 结果 | 说明 |
|---|---|---|---|
| TC-V83-G1 同步器修复行为(vitest) | 4 新+8 存量=12 | 全绿 | G1-vitest.txt;新增=创建轮/key 不覆盖/存在即不动/零写早退/fail-closed×2 |
| TC-V83-G2 存量语义回归 | 8 | 全绿 | G2-baseline-vitest.txt |
| TC-V83-R1 路由改名定向 | 43 | 全绿 | R1-route-rename-jest.txt;另 bff plugins 65 绿 |
| TC-V83-B1 全量门禁 | — | 全绿 | bff vitest 1739/jest 1402/双 type-check/本机构建 1m45s |
| TC-V83-U1 线上 UI | U1-2 过;U1-1/3/4 替代证据 | 见受限注记 | bundle-grep.txt+CDP redirect |
| TC-V83-D1 线上激活 | 5 | 全过 | D1-activation-logs.txt;dry-run 多轮→拨档→零写→registry 15 不变 |

## 3. 交付物清单

- 代码:1faf08c(F-1)/d04de10(路由改名)/16515dd(S3b)/389592f(资产)/129a6af+fbdf57b(发版合并)/f875b8f(bff 黑名单补)/5901f54(deploy tag)/e82fabf(拨档)——main 至 e82fabf,simon 至 174448b(含 origin/simon 并入)。
- 文档:手册/S3a 评估/research/spec/cases/results/REPORT 全部落盘。
- 镜像:hub.wust.edu.cn/intellect/agentui:0.8.4(Jenkins build #1,ArgoCD 两轮同步均 dry-run→正式)。

## 4. 受限注记(编号归档)

- **R6-1(登录态走查缺)**:U1-1(模型页主列表 15 项渲染)与 U1-3(面板文案可见)需登录会话,本会话无生产凭据——替代证据=live bundle 含聚合代码与文案串+gateway registry 15 行(数据源)+路由单测 43 绿。待用户下次登录走查补截图。
- **R6-2(版本跳号)**:发版按计划为 v0.8.3,但该 tag 已被 12-17 并发会话误推至 docs 提交 757b1d6(Jenkins 子任务存在但 builds=[],Harbor 无镜像=悬空)——按「同 tag 不同内容」红线跳号发 v0.8.4。悬空 tag v0.8.3 保留未动,清理待用户发话(删远端 tag 属外发操作)。
- **R6-3(ConfigMap 归属勘误)**:此前记录称 agentui-config 带外管理——实际 `deploy/k8s/agentui-config.yaml` 在 git(ArgoCD 管);AISTACK_ADMIN_API_KEY 等凭据在带外 secret `agentui-secrets`。拨档走 git 提交;ConfigMap 变更需手动 rollout restart。本会话 patch 的 5min 观察间隔被同步冲掉即此因(dry-run 观察改由 30min 多轮满足)。
- **R6-4(发版过程两次误操作,自愈)**:①bff plugins.ts 补丁漏暂存,后又被 reset --hard 冲掉一次、commit 落错分支一次,第三轮补回并入 tag(tag 树四项 grep 验证后才推送);教训=打 tag 前验树+禁带未提交改动 reset --hard,已并入发版记忆。
- **R6-5(D-PCP-19 不在本版)**:并发会话的文档上传串行修复(390ebc9)在镜像构建后才落 simon,随下版上线。
- **R6-6(smoke 脚本既有缺陷)**:smoke-deploy.sh authorize 404 为脚本已知问题(任何版本),未回归。

## 5. 遗留建议(不阻塞)

1. 悬空 tag v0.8.3 清理(需用户发话:push origin :refs/tags/v0.8.3 或保留留档)。
2. S3a 立项拍板(评估文档 §6 三个拍板项)。
3. wave2(kb 三表)待 D1b 每租户 key 发放启动。
4. 下次登录走查补 U1-1/U1-3 截图。

## 6. 九步闭环声明

九步 1-9 全部执行:调研/手册/双向检视/大纲用例/基线执行/spec 批准门(预授权)/修复/审查+构建+部署/回归/终检报告。三方一致:手册§1-§5 ↔ 用例 G1/G2/R1/U1/D1 ↔ 实测(单测绿+生产日志+bundle 反查+CDP 实测)成立;受限注记 6 条如实登记。
