# mobile-overlays 执行结果 · baseline

> 构建：`.tmp/dist-86d6069` · 改动前：`.tmp/dist-86d6069` · 2026-12-11T00:13:50.413Z
> 合计 **PASS 22 / FAIL 15**

| 用例 | 验证点 | 结果 | 说明 |
|---|---|---|---|
| TC-MO-01-01 | 390px 触屏：知识库卡片的「⋯」按钮常显，点开有菜单 | FAIL | 找不到「⋯」按钮或未常显：{"btn":{"x":336,"y":283,"w":14,"h":14,"right":350,"bottom":297},"btnCls":"inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm outline-0 disabled:pointer-events-none","opacity":0,"menu":null}（TC-MO-01-01-more-before.png） |
| TC-MO-01-03 | 390px 触屏：文件行「详情」点击可展开 | FAIL | 触屏点击「详情」后没有内容展开（TC-MO-01-03-detail-hovercard.png） |
| TC-MO-01-04 | 390px 触屏：模板卡「使用模板」可见、可点 | FAIL | 「使用模板」找不到（TC-MO-01-04-template-card.png） |
| TC-MO-01-05 | 1280px 鼠标：知识库卡片「⋯」仍是悬停出现，桌面行为不变 | PASS | 桌面未悬停时「⋯」透明度 0（TC-MO-01-05-more-desktop.png） |
| TC-MO-02-01 | 390px：文件行「重命名」弹窗不出屏、输入框可见 | FAIL | 重命名弹窗390×234@(0,305)，、过宽（TC-MO-02-01-rename-dialog.png） |
| TC-MO-02-02 | 390px：「新增文件 → 上传文件」弹窗保持全宽可用（不回归） | FAIL | 菜单里找不到「上传文件」；菜单项：（无） |
| TC-MO-02-03 | 产物反查：解析方法弹窗的 50vw 定宽已收口 | FAIL | 产物 CSS 里 max-w-[50vw] 出现 1 次（应清零：390px 下只有 195px）；50vw 合计 9（基线 9） |
| TC-MO-02-04 | 产物反查：弹窗宽度收口（min(...,calc(100vw...)) 相比基线增加） | FAIL | 宽度收口规则只增加了 0 处（应 ≥6：!w 系列 8 处 + 面板若干） |
| TC-MO-03-01 | 390px：安装向导的内容不超出屏幕 | FAIL | 超出屏幕的元素 19 个：div「安装向导 连接你的第一个 harness」 右边缘 472；div「安装向导 连接你的第一个 harness」 右边缘 472；div「安装向导 连接你的第一个 harness」 右边缘 448（TC-MO-03-01-wizard.png） |
| TC-MO-03-03 | 390px：记忆页的侧栏变横向导航，内容不溢出 | FAIL | 侧栏200×64@(30,152)，在上方；超出屏幕的元素 0 个（TC-MO-03-03-memory.png） |
| TC-MO-03-04 | 390px：模板页侧栏变横向导航，「使用模板」在屏内 | FAIL | 侧栏390×776@(0,68)，还在左侧；「使用模板」找不到；超出屏幕的元素 0 个（TC-MO-03-04-templates.png） |
| TC-MO-03-05 | 390px：搜索页主区占满宽度，内容不溢出 | PASS | 搜索页内容都在屏内（TC-MO-03-05-search.png） |
| TC-MO-03-06 | 任务中心：表格手机上只显示主要列 | FAIL | 表头 7 列没收敛：任务、来源、类型、状态、进度、创建时间、操作（TC-MO-03-06-tasks.png） |
| TC-MO-03-07 | 360px：两栏改排后的页面都不超出屏幕 | FAIL | wizard：div「安装向导 连接你的第一个 harness」 右边缘 472；div「安装向导 连接你的第一个 harness」 右边缘 472；div「安装向导 连接你的第一个 harness」 右边缘 448 |
| TC-MO-04-01 | 390px：知识图谱页出现「建议在桌面端使用」提示 | FAIL | 图谱页没有出现提示条（TC-MO-04-01-graph-hint.png） |
| TC-MO-04-02 | 1440px：知识图谱页不出现提示条 | PASS | 桌面无提示条 |
| TC-MO-04-03 | 聊天输入区：底部安全区已处理（产物 + 实测内边距） | FAIL | ；输入区容器 padding-bottom 0px（TC-MO-04-03-chat-safe-area.png） |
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
| TC-MO-06-02 | 产物反查：触屏常显规则与底部安全区、桌面提示已进包 | FAIL | pointer-coarse 只增加 0 处（应 ≥15）；缺桌面提示 |
