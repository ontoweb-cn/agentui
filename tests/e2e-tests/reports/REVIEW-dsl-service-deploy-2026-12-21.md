# REVIEW-dsl-service-deploy（质量+安全评审）-2026-12-21

> 评审对象=D-T6-04 P0+P1 批全部代码（kb-app 6 提交：helm/templates/dsl-service.yaml、
> values.yaml/values-aiwust.yaml dslService 块+combined 切流三处、
> ci/provision-dsl-service-secrets.sh）。评审轮整改已随评随修（a36a7d4→3348dd3）。

## 0. 总评

安全 posture 良好：密钥零 GitOps 落盘（values 全非敏感键）、匿名面收窄（/healthz 仅
NP 白名单内可达且无路径泄露——上游作者已处理）、容器三件套对齐 rag-go、认证负路径
实锤（POST /run 无 token=401）。发现项无 P0/P1 可利用项；P2 两项已随评整改，P3 三项
记录在案。

## 1. 发现项清单

| 编号 | 级 | 发现 | 处置 |
|---|---|---|---|
| R-DSS-06 | P2 | dsl-service 容器缺加固三件套（rag-go 模板有 readOnlyRootFilesystem/capdrop/allowPrivilegeEscalation=false，dsl-service 缺——一致性+攻击面） | **已修**：三件套+emptyDir 可写卷两处（/tmp、/data/files——镜像 RUN mkdir 位点），渲染断言过 |
| R-DSS-07 | P2 | provision 密钥经 `--from-literal` 进程 argv（本机 ps 窗口期可见） | **已修**：tempfile(0600)+stdin apply 重写；连带修掉自查出的两个映射 bug（F-DSS-06：KB_PLATFORM 键缺 P_ 前缀适配；F-DSS-07：P_SECRET/P_NS 未导出）——重建/幂等双路径产线实测绿 |
| R-DSS-08 | P2 | 双键并存姿态（JWT_HMAC+共享 token）=服务切 JWT 态、X-DSL-Token 401（部署期已发现 F-DSS-05） | **已修**：脚本不发 JWT 键+data null 补丁删历史键+rollout 收敛，boundary `auth:"token"` 复验+401 负路径实证 |
| R-DSS-09 | P3 | delete+recreate=token 全键轮换→运行中两消费方持旧值，任一方先重启即 401 窗口 | 脚本加轮换警示行（须对两个 Deployment restart 收敛）；本批已按此收敛 |
| R-DSS-10 | P3 | /healthz 匿名端点信息面（boundary 表暴露依赖拓扑） | 认可现状：NP 仅两调用方可达+Service ClusterIP 无 ingress 路由+上游作者已去绝对路径；跨集群暴露面为零 |
| R-DSS-11 | P3 | KB_IDENTITY_MODE 疑似死配置 | 核验非死键：dsl `internal/permission/identity_source.go` 在读 |
| R-DSS-12 | P3 | 容器无 curl/wget+sh 无 /dev/tcp——诊断探针姿势受限（POST 裸探针会挂：服务器等 body） | 记录：探针一律 GET+经由 combined bash 中继 |

## 2. 质量面

- 模板注释承载坑位史（quote 包整个引用/整列表 toYaml/Ingress-only 三处都有缘由注记）
  ——与 ragGo 先例同风格，后续维护者可追溯
- 渲染契约断言在库（资产四件/checksum/镜像/双探针/DSL_ADDR/envFrom/NP 双调用方/
  加固三件套——本次评审复跑全绿）
- provision 幂等语义清晰（7 键齐=零操作；缺键=recreate+轮换警示）+双路径产线实测
- 供应链零增量：go.mod 未动、无新镜像源、无新三方依赖
- 与兄弟组件一致性：env Secret 渲染/checksum/dnsConfig/seccomp 结构全部对齐 ragGo 形态
  （差异处=dslService 为 CGO=0→RuntimeDefault+单容器，各有注记说明）

## 3. 遗留（不阻塞）

- R-DSS-13：节点 CNI 升级后 NP 可再收窄出向（模板注记在案）
- R-DSS-14：/healthz 若未来经 ingress 暴露（不应发生），须先加鉴权——台账一句话级提醒
  已在阻塞项文档 B-4
- R-DSS-15：dsl-service boundary 的 fake 件（document_store=sqlite/prompts/tokenizer
  word-fit）生产语义判定随 P2 真实画布回归进行（REPORT R6-DSS-02 同源）

## 4. 评审轮回归

- 渲染断言复跑全绿（加固后）
- provision 双路径（幂等/重建）产线实测绿
- 三 pod 收敛（combined 2/2+dsl 1/1+rag-go 1/1）+401 负路径+boundary auth:token 复验绿

## 5. 整改二轮（同日，评审批注的三个可落地项）

| 项 | 修法 |
|---|---|
| R-DSS-07 二轮 | tempfile 失败路径残留密钥材料——set -e 下行尾 rm 走不到，改 `if ! apply` 显式失败清理（FATAL+rm+exit 1） |
| R-DSS-14 | 模板探针处补匿名面前置条件注记（未来经 ingress 暴露须先加鉴权+改探针口径） |
| R-DSS-15 | 台账 P2 段补 boundary fake 件生产语义判定项（document_store=sqlite/prompts/tokenizer word-fit，随真实画布用例判定） |

回归：provision 幂等复跑绿；渲染断言复跑绿。
