# TC-V83-U1 线上 UI 验证(只读)

- 组头:截图目录=results/v083-gateway-sync/;前置=v0.8.3 已上线+登录态;隔离=只读不写;R6=生产快照口径

| # | 目的 | 操作(UI/无头 Chrome) | 预期 | 截图 |
|---|---|---|---|---|
| U1-1 | 新路由直达 | 登录态打开 https://ai.wust.edu.cn/setting/model | 页面正常渲染,「已添加模型」列表显示网关登记模型(2026-12-19 快照=15) | U1-1-model-page.png |
| U1-2 | 旧路径 302 | 打开 /user-setting/model | 地址栏变 /setting/model,渲染同一页 | U1-2-legacy-redirect.png |
| U1-3 | 面板双轨文案 | 同页下方 Gateway Managed Providers 卡片 | 顶部有一行说明:变更只影响会话/任务路径,直连 chat-completions 走网关固定配置 | U1-3-panel-note.png |
| U1-4 | 主列表数据源 | (辅助)GET /api/bff/proxy/v1/models 带 200/数组非空 | code=0,data 含 provider 字段=aistack 的行 | API 对账记录(只读诊断,允许) |
