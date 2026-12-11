# mobile-overlays 执行结果 · final

> 构建：`.tmp/dist-mobile-overlays` · 改动前：`.tmp/dist-86d6069` · 2026-12-11T01:35:33.144Z
> 合计 **PASS 39 / FAIL 0**

| 用例 | 验证点 | 结果 | 说明 |
|---|---|---|---|
| TC-MO-01-01 | 390px 触屏：知识库卡片的「⋯」按钮常显，点开有菜单 | PASS | 「⋯」透明度 1；点击后菜单 128×83@(262,301)（TC-MO-01-01-more-before.png / TC-MO-01-01-more-menu.png） |
| TC-MO-01-03 | 390px 触屏：文件行「详情」点击可展开 | PASS | 「详情」点击展开 156×226@(180,492)，在屏内（TC-MO-01-03-detail-hovercard.png） |
| TC-MO-01-04 | 390px 触屏：模板卡可点，预览抽屉里的「使用」可见、可点 | PASS | 点卡片打开预览抽屉（宽 390px，不出屏），「使用」341×32@(25,108) 可点（TC-MO-01-04-template-card.png） |
| TC-MO-01-05 | 1280px 鼠标：知识库卡片「⋯」仍是悬停出现，桌面行为不变 | PASS | 桌面未悬停时「⋯」透明度 0（TC-MO-01-05-more-desktop.png） |
| TC-MO-02-01 | 390px：文件行「重命名」弹窗不出屏、输入框可见 | PASS | 重命名弹窗 390×234@(0,305) 在屏内（TC-MO-02-01-rename-dialog.png） |
| TC-MO-02-02 | 390px：「新增文件 → 上传文件」弹窗保持全宽可用（不回归） | PASS | 上传弹窗 390×566@(0,139) 在屏内（TC-MO-02-02-upload-dialog.png） |
| TC-MO-02-03 | 产物反查：解析方法弹窗的 50vw 定宽已收口 | PASS | 桌面 50vw 规则 1 处、手机断点收口 1 处（解析方法与 API 两个弹窗类串相同，共用规则） |
| TC-MO-02-04 | 产物反查：弹窗宽度收口（min(...,calc(100vw...)) 相比基线增加） | PASS | 宽度收口规则相比基线增加 18 处（应 ≥6） |
| TC-MO-03-01 | 390px：安装向导的内容不超出屏幕 | PASS | 向导内容都在屏内（TC-MO-03-01-wizard.png） |
| TC-MO-03-03 | 390px：记忆页的侧栏变横向导航，内容不溢出 | PASS | 侧栏 346×64@(22,144) 在上方、占满宽度；内容不超出屏幕（TC-MO-03-03-memory.png） |
| TC-MO-03-04 | 390px：模板页无侧栏、卡片网格不出屏，点卡片打开的预览抽屉不出屏 | PASS | 侧栏手机上隐藏；卡片网格在屏内；点卡片打开的预览抽屉宽 390px 不出屏；内容不超出屏幕（TC-MO-03-04-templates.png） |
| TC-MO-03-05 | 390px：搜索页主区占满宽度，内容不溢出 | PASS | 搜索页内容都在屏内（TC-MO-03-05-search.png） |
| TC-MO-03-06 | 任务中心：表格手机上只显示主要列 | PASS | 表头 3 列：任务、状态、操作（TC-MO-03-06-tasks.png） |
| TC-MO-03-07 | 360px：两栏改排后的页面都不超出屏幕 | PASS | wizard、memory、templates、search 的内容都在 360px 屏内（admin 在登录墙内，见受限注记） |
| TC-MO-04-01 | 390px：知识图谱页出现「建议在桌面端使用」提示 | PASS | 提示条 370×37@(0,168)：「此页面交互较重，建议在桌面端使用」；画布不在（TC-MO-04-01-graph-hint.png） |
| TC-MO-04-02 | 1440px：知识图谱页不出现提示条 | PASS | 桌面无提示条 |
| TC-MO-04-03 | 聊天输入区：底部安全区已处理（产物 + 实测内边距） | PASS | 产物 CSS 含 env(safe-area-inset-bottom)；输入区容器 padding-bottom 20px（TC-MO-04-03-chat-safe-area.png） |
| TC-MO-05-datasets-1440 | 1440px 桌面回归：datasets（/knowledge/dataset） | PASS | 整图变化 0% |
| TC-MO-05-chat-1440 | 1440px 桌面回归：chat（/chat/e2e-shell-s-1） | PASS | 整图变化 0% |
| TC-MO-05-wizard-1440 | 1440px 桌面回归：wizard（/wizard） | PASS | 整图变化 0% |
| TC-MO-05-search-1440 | 1440px 桌面回归：search（/search） | PASS | 整图变化 0% |
| TC-MO-05-memory-1440 | 1440px 桌面回归：memory（/knowledge/memory） | PASS | 整图变化 0% |
| TC-MO-05-templates-1440 | 1440px 桌面回归：templates（/dev/agents/templates） | PASS | 整图变化 0% |
| TC-MO-05-datasets-1024 | 1024px 桌面回归：datasets（/knowledge/dataset） | PASS | 整图变化 0% |
| TC-MO-05-chat-1024 | 1024px 桌面回归：chat（/chat/e2e-shell-s-1） | PASS | 整图变化 0% |
| TC-MO-05-wizard-1024 | 1024px 桌面回归：wizard（/wizard） | PASS | 整图变化 0% |
| TC-MO-05-search-1024 | 1024px 桌面回归：search（/search） | PASS | 整图变化 0% |
| TC-MO-05-memory-1024 | 1024px 桌面回归：memory（/knowledge/memory） | PASS | 整图变化 0% |
| TC-MO-05-templates-1024 | 1024px 桌面回归：templates（/dev/agents/templates） | PASS | 整图变化 0% |
| TC-MO-05-datasets-768 | 768px 桌面回归：datasets（/knowledge/dataset） | PASS | 整图变化 0% |
| TC-MO-05-chat-768 | 768px 桌面回归：chat（/chat/e2e-shell-s-1） | PASS | 整图变化 0% |
| TC-MO-05-wizard-768 | 768px 桌面回归：wizard（/wizard） | PASS | 整图变化 0% |
| TC-MO-05-search-768 | 768px 桌面回归：search（/search） | PASS | 整图变化 0% |
| TC-MO-05-memory-768 | 768px 桌面回归：memory（/knowledge/memory） | PASS | 整图变化 0% |
| TC-MO-05-templates-768 | 768px 桌面回归：templates（/dev/agents/templates） | PASS | 整图变化 0% |
| TC-MO-06-01 | 锁定目录 src/components/ui 无改动 | PASS | 无改动 |
| TC-MO-06-02 | 产物反查：触屏常显规则与底部安全区、桌面提示已进包 | PASS | pointer-coarse 相比基线增加 19 处；底部安全区与桌面提示都在产物里 |
| TC-MO-06-03 | jest：布局、共享组件与本批页面相关套件 | PASS | Test Suites: 33 passed, 33 total；Tests:       417 passed, 417 total |
| TC-MO-06-04 | tsc --noEmit | PASS | 0 报错 |
