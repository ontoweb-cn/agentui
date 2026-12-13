# models-recutover 测试大纲（2026-12-13）

> 执行环境：ai-prod 生产集群（kubectl 经 2215 隧道）；探针=BFF pod 内 node fetch（R1 例外：
> 诊断性只读 GET）；UI 走查=浏览器自动化（R1），登录凭据不可得时按 R6-N 转 C5-01 用户走查。
> 隔离：本模块为只读验证+GitOps 翻转，不制造业务数据（R3/R5 天然满足）。
> 截图目录：results/models-recutover/（UI 走查项；服务端探针以 JSON 取证文件留痕）。

## 组 T5-A 服务端活体（rag-go v0.41.12 上线后、复切前）

| 编号 | 目的 | 操作 | 预期 | 取证 |
|---|---|---|---|---|
| TC-MR-A1 | 新镜像生效 | 查 rag-go pod image 与启动日志 | intellect-rag-go:v0.41.12-arm64 | EXEC 记录 |
| TC-MR-A2 | 路由活体 | BFF pod 直探 rag-go `/api/v1/models`（服务令牌+身份头） | HTTP 200 且 code=0 | JSON 留痕 a2-raggo.json |
| TC-MR-A3 | **契约比对（r33 核心）** | 同租户同一时刻：rag-go 响应 vs python 响应 | 两侧 data 均为裸数组；条目 6 键一致；内容=已加模型集合等价（非默认模型） | a3-contract-diff.txt |
| TC-MR-A4 | 鉴权严 | 假租户身份头探 rag-go | 拒绝（404/401），绝不 200+数据 | a4-fake-tenant.json |
| TC-MR-A5 | type 过滤 | `?type=embedding` 探 rag-go | data 子集且条目类型含 embedding | a5-type-filter.json |

## 组 T5-B 复切（agentui RULES 加回 models 前缀）

| 编号 | 目的 | 操作 | 预期 | 取证 |
|---|---|---|---|---|
| TC-MR-B1 | GitOps 翻转 | agentui.yaml RULES 加回 models→9382，push+ArgoCD 同步 | sync revision 前进、BFF pod 滚动、env 含 models 前缀 | EXEC 记录 |
| TC-MR-B2 | 复切后契约 | BFF `/api/v1/models`（服务令牌身份）→ 应落 rag-go | 裸数组形状与 python 期一致 | b2-post-cutover.json |
| TC-MR-B3 | rag-go 日志见证 | rag-go 日志出现 /models 流量 | 有请求记录、无错误刷屏 | EXEC 记录 |

## 组 T5-C 真实用户走查（UI）

| 编号 | 目的 | 操作 | 预期 | 取证 |
|---|---|---|---|---|
| TC-MR-C1 | 模型管理页 | 登录 → 系统设置→模型管理 | 页面渲染、模型树有数据、无 ErrorBoundary | c1-model-page.png |
| TC-MR-C2 | 默认模型设置 | 任一类型树选择器展开选默认 | 下拉树正常、可选可存 | c2-default-select.png |
| TC-MR-C3 | 聊天模型选择器 | 进聊天页展开模型下拉 | 列表正常 | c3-chat-selector.png |

> C 组凭据不在本机：浏览器自动化登录不可行时按 R6-N01 转 C5-01 用户走查清单。

## 现状注记预登记

- N-01：kb-app main 既有 identity 测试回归（非本模块面），发版管道不拦截。
- N-02：intellect-rag-go-platform job 12-11 起红（历史遗留）。
- N-03：本次 PROD_BUMP_DISABLED=true，combined/mem-go v0.41.12 镜像出 Harbor 但不提版
  （下次发版窗口随车）。
