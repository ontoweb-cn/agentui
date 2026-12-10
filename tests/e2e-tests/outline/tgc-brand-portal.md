# 测试大纲：tgc 品牌门户（品牌包 + sanzhi 风格 + 锁定卡）

> 九步交付④｜2026-12-10｜手册：`docs/tgc-brand-portal-manual.md`｜调研：`outline/tgc-brand-portal-research.md`

## 组结构与场景矩阵

| 组 | 覆盖 | 方法 | 手册章节 |
|---|---|---|---|
| TC-BP 构建注入 | 缺省形态/tgc 形态产物判据（title、brand/tgc 引用、校徽资产、校训/校名进 bundle、字体切片） | 构建产物检查（技术印证） | §4 |
| TC-BP 防呆 | CI 第四道防呆（tgc 缺品牌包 → error）；verify 脚本 title 参数化 | Jenkinsfile/shell 逻辑级 | §4 |
| TC-UI 登录页品牌元素 | 缺省实例（INTELLECT）/品牌化实例（产品名+大标题+校徽）真实 UI | 浏览器实测（dev :9391 / 第二实例带 env） | §4 |
| TC-UI 门户卡片三态 | 可用-门户内/可用-跳转/未开通锁定（虚线+金棕章+点击 toast 不跳转） | 组件级渲染验证（jest+RTL，withEnv 模拟品牌构建） | §3 |
| TC-UI 门户壳层 | 顶栏构成/页签高亮/窄屏降级 | 受限：需登录态（R6-1），以代码审查+jest nav 测试代偿 | §1 |
| TC-RT 回归 | type-check/jest 全量/lint/双构建复跑 | 本地 CI parity | 全文 |

## 隔离与现状声明

- R3/R5：本模块无业务数据写入，不涉及命名空间隔离；品牌包 assets 为只读夹具。
- **夹具唯一事实源 = tgc-aihub-web 仓 `brand/tgc/`**（校徽等标识资产**严禁拷入 agentui 仓**——
  `public/brand/*/` 已 gitignore，TC-UI-02 验证时临时拷入并在用例末尾删除）。
- R6-1：门户内页截图级 E2E 需登录态，本环境无 SSO 凭据 → 门户壳层以代码审查+组件级/jest 代偿；
  R6-2：verify-image-brand.sh 需 docker 守护进程，若本机不可用则以同判据的产物检查代偿。
- 原生弹窗：无；上传场景：无。
