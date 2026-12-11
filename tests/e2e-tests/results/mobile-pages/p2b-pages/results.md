# mobile-pages 执行结果 · p2b-pages

> 构建：`.tmp/dist-mobile-overlays` · 改动前：`.tmp/dist-base-7324541` · 2026-12-11T01:43:07.183Z
> 合计 **PASS 39 / FAIL 0**

| 用例 | 验证点 | 结果 | 说明 |
|---|---|---|---|
| TC-MP-01-01 | 390px 文件列表：卡片在屏内、内容不超出屏幕，8 行，不显示分块数与元数据，分页排在表格下方 | PASS | 卡片 366×724@(12,168)；内容不超出屏幕；8 行；表头：名称、上传日期、启用、解析、动作；表格容器 326×440@(32,396)在屏内；分页「1」在最后一行下方、在屏内（TC-MP-01-01-files.png） |
| TC-MP-01-02 | 「新增文件」在首屏内且可点，点击后展开菜单 | PASS | 按钮 104×32@(32,256)，可点；菜单 4 项：上传文件、新建空文件、下载 FAQ 模板、下载文档模板（TC-MP-01-02-add-file-menu.png） |
| TC-MP-01-03 | 文件名：普通名字完整显示，超长名字单行截断，行高一致 | PASS | 「E2E 壳层文档 1.pdf」完整显示（名称列 121px）；超长名单行截断；行高 48～48px（TC-MP-01-03-file-names.png） |
| TC-MP-01-04 | 表格在卡片内左右滑动：动作列滚入可见，卡片与页面不横移 | PASS | 表格 843/326px，在卡片内滑动 517px 后动作列完整可见；卡片位置不变（TC-MP-01-04-table-after-swipe.png） |
| TC-MP-01-05 | 触屏上文件列表的「动作」列始终显示，不需要悬停 | PASS | 动作列透明度 1（TC-MP-01-05-actions-visible.png） |
| TC-MP-01-06 | 检索测试：「测试设置」在上、「测试结果」在下，内容不超出屏幕 | PASS | 测试设置 366×774@(12,344)，测试结果 366×223@(12,1118)，上下排；内容不超出屏幕（TC-MP-01-06-retrieval.png） |
| TC-MP-01-07 | 检索测试：向下滚到底，在提问框里输入问题后「运行」可点，「测试结果」可见 | PASS | 内容区可滚动，已滚 509/509px；输入「e2e 检索测试问题」后「运行」76×32@(282,557) 已启用、可点，「测试结果」366×223@(12,609) 可点（TC-MP-01-07-retrieval-bottom.png） |
| TC-MP-01-08 | 日志：三张统计卡片竖排且在屏内；「文件」页签不显示来源、数据管道 | PASS | 三张卡片竖排：326×114@(32,188)、326×114@(32,318)、326×114@(32,448)；表头：ID、文件名、开始时间、任务、状态、操作；内容不超出屏幕（TC-MP-01-08-logs.png） |
| TC-MP-01-09 | 日志：点「知识库」页签后列齐全，操作列触屏常显，表格容器在屏内 | PASS | 表头：ID、开始时间、处理类型、状态、操作；操作列触屏常显；表格容器 326×368@(32,642) 在屏内（TC-MP-01-09-logs-dataset-tab.png） |
| TC-MP-01-10 | 配置：表单占满宽度，标签在上、控件在下且互不压占，输入框不伸出屏幕，右侧说明栏不显示 | PASS | 21 个输入控件都在屏内；25 个字段标签都排在控件上方、文字放得下；表单 366×2572@(12,284)；说明栏未显示；内容不超出屏幕（TC-MP-01-10-configuration.png） |
| TC-MP-01-11 | 配置：向下滚到底后「保存」「取消」可见、可点 | PASS | 内容区可滚动，已滚 2024/2024px；「保存」52×32@(306,780) 可点（TC-MP-01-11-configuration-bottom.png） |
| TC-MP-01-12 | 历史版本：列表不显示说明、创建人，删除按钮在屏内，表格不用左右滑 | PASS | 3 行；表头：版本号、条目数、创建时间；删除按钮 44×28@(326,647) 在屏内；表格 390/390px（TC-MP-01-12-versions.png） |
| TC-MP-01-13 | 360px：五个子页的内容都不超出屏幕右边缘 | PASS | 文件列表、检索测试、日志、配置、历史版本的内容都不超出 360px 屏宽（TC-MP-01-13-files-360.png） |
| TC-MP-01-14 | 768px：五个子页仍是桌面布局（固定宽度、两栏、卡片横排、手机上隐藏的列都在） | PASS | 文件列表 880px，配置表单 768px，日志 880px，检索测试左右两栏；分块数、元数据、来源、数据管道、说明、创建人各列都在 |
| TC-MP-01-15 | 820px 触屏：文件列表「动作」列同样常显 | PASS | 动作列透明度 1（TC-MP-01-15-actions-tablet.png） |
| TC-MP-02-01 | 390px：接口报错的提示出现在顶栏下方，不盖住顶栏 | PASS | 4 条提示，最上一条距顶 76px；顶栏高 68px（TC-MP-02-01-toasts-390.png） |
| TC-MP-02-02 | 390px：提示出现期间「菜单」按钮仍可点，抽屉能打开 | PASS | 5 条提示在屏时，菜单按钮可点，抽屉已打开（TC-MP-02-02-menu-open.png） |
| TC-MP-02-03 | 390px：顶部居中的提示同样避开顶栏 | PASS | 居中提示距顶 76px，顶栏高 68px（TC-MP-02-03-toast-top-center.png） |
| TC-MP-02-04 | 820px 触屏：提示同样出现在顶栏下方 | PASS | 4 条提示，最上一条距顶 76px；顶栏高 68px（TC-MP-02-04-toasts-820.png） |
| TC-MP-02-05 | 1024px：提示位置不变（右上角，距顶、距右各 32px） | PASS | 距顶 32px，距右 32px（TC-MP-02-05-toasts-1024.png） |
| TC-MP-03-files-1440 | 1440px 桌面回归：文件列表（/dataset/files/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-retrieval-1440 | 1440px 桌面回归：检索测试（/dataset/retrieval/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-logs-1440 | 1440px 桌面回归：日志（/dataset/logs/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-configuration-1440 | 1440px 桌面回归：配置（/dataset/configuration/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-versions-1440 | 1440px 桌面回归：历史版本（/dataset/versions/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-files-1024 | 1024px 桌面回归：文件列表（/dataset/files/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-retrieval-1024 | 1024px 桌面回归：检索测试（/dataset/retrieval/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-logs-1024 | 1024px 桌面回归：日志（/dataset/logs/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-configuration-1024 | 1024px 桌面回归：配置（/dataset/configuration/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-versions-1024 | 1024px 桌面回归：历史版本（/dataset/versions/e2e-shell-kb-1） | PASS | 整图变化 0.001%；顶栏几何一致；侧栏几何一致；差异集中在 (400,0)×3 |
| TC-MP-03-files-768 | 768px 桌面回归：文件列表（/dataset/files/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-retrieval-768 | 768px 桌面回归：检索测试（/dataset/retrieval/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-logs-768 | 768px 桌面回归：日志（/dataset/logs/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-configuration-768 | 768px 桌面回归：配置（/dataset/configuration/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-03-versions-768 | 768px 桌面回归：历史版本（/dataset/versions/e2e-shell-kb-1） | PASS | 整图变化 0%；顶栏几何一致；侧栏几何一致 |
| TC-MP-04-01 | 锁定目录 src/components/ui 无改动 | PASS | 无改动 |
| TC-MP-04-02 | 产物反查：触屏常显规则、顶栏下沿变量已在产物里 | PASS | 产物包含 pointer:coarse 规则、--app-topbar-bottom 变量 |
| TC-MP-04-03 | jest：知识库详情与布局相关套件 | PASS | Test Suites: 16 passed, 16 total；Tests:       107 passed, 107 total |
| TC-MP-04-04 | tsc --noEmit | PASS | 0 报错 |
