# U4 生产浏览器走查记录（kbapp-profile Phase 1，2027-01-01）

- 环境：生产 https://ai.wust.edu.cn/setting/profile（agentui v0.8.26 / kb-app v0.42.47，`BFF_PROFILE_SOURCE=kbapp` + `BFF_PROFILE_WRITE=kbapp`）
- 登录身份：Simon Gu（simon@ontoweb.wust.edu.cn，uid 行 `f818a3a84ea99a8015524a78e961de6c`；企业 SSO）
- 执行方式：浏览器自动化（真实 UI 操作；文件上传走 `File + DataTransfer → input.files + change` 夹具直传，符合 R2）；账号为本人生产账号，测试后已还原（时区 Asia/Shanghai、语言 zh-Hans、头像移除）。
- 证据截图：本目录 `01`–`08`。

## 结果矩阵

| # | 走查项 | 操作 | 预期 | 结果 | 证据 |
|---|---|---|---|---|---|
| 1 | 页面基础布局（用户名框宽与对齐） | 打开 `/setting/profile` | 用户名/时区输入框等宽对齐，无挤压 | ✅ 用户名框与时区框同宽（约 295px）、对齐一致 | `01-profile-initial.png` |
| 2 | 企业用户名只读 + 提示 | 观察用户名区域 | 无编辑按钮；提示「用户名由统一身份认证管理」 | ✅ 显示 `Simon Gu` + 提示文案，无编辑入口 | `01-profile-initial.png` |
| 3 | 时区弹窗本地化标题 | 点「编辑」 | 中文标题「编辑时区」（不再出现英文硬编码） | ✅ 弹窗标题「编辑时区」，选项为 `GMT+xx:xx <IANA>` | `02-timezone-dialog.png` |
| 4 | 时区保存（写 kb-app） | 选 `GMT+09:00 Asia/Tokyo` → 保存 | 提示「更新成功」，页面显示 Tokyo；`kb_user_preferences.timezone=Asia/Tokyo` | ✅ toast「更新成功」；DB `timezone=Asia/Tokyo`、`updated_by=self:identity-header` | `03-timezone-saved-tokyo.png` |
| 5 | 头像上传（裁剪+保存） | 选 `e2e-avatar-200.png` → 裁剪弹窗确认 | 裁剪弹窗「剪裁图片」→ 确认后头像显示、toast「更新成功」、顶栏/侧栏头像同步 | ✅ 裁剪弹窗正常；上传后表单头像、顶栏头像、侧栏头像同步更新为蓝底 E2E 图；DB `avatar` data URL（2142 字符，`data:image/png;base64,...`） | `04-avatar-crop-dialog.png`、`05-avatar-after-upload.png` |
| 6 | 密码区 SSO 提示 | 观察密码区域 | 企业模式显示「当前通过统一身份认证登录，密码由统一身份认证服务管理。」 | ✅ 一致 | `01`/`03` 截图 |
| 7 | 语言菜单切换（写 BFF `/auth/me` → kb-app） | 顶栏 Language → English | UI 切英文；DB `language=en` | ✅ 页面切英文（导航/资料页全英文：Account/Name/Time zone/Edit 等）；DB `language=en` | （英文界面快照见运行记录；截图未单存） |
| 8 | 英文界面文案核对 | 英文资料页 | 英文标题「Edit Time Zone」「Username is managed by Single Sign-On」「You are signed in with Single Sign-On…」 | ✅ 文案本地化正确 | 运行记录（domSnapshot） |
| 9 | 时区还原 | 选回 `GMT+08:00 Asia/Shanghai` → 保存 | DB 还原 Asia/Shanghai；toast（英文界面「Modified」） | ✅ DB `timezone=Asia/Shanghai` | `06-timezone-reverted-shanghai.png` |
| 10 | 语言还原 + 刷新持久化 | 语言切回简体中文 → 刷新页面 | 界面中文；时区/头像/语言均从 kb-app 偏好持久回显（刷新后头像仍在） | ✅ 刷新后中文界面、头像仍在（`avatar` 持久化生效）、时区 Asia/Shanghai。复测真实指针点击 English→简体中文**即时生效**（合成 click 曾仅更新按钮/存储/DB 需刷新，确认为自动化合成事件时序，非缺陷） | `07-language-reverted-zh.png` |
| 11 | 头像移除（恢复初始态） | 点头像右上「×」移除 | toast「更新成功」；头像清空、顶栏/侧栏回退字母头像；DB avatar 空 | ✅ 已还原（顶栏/侧栏恢复「S」圆形头像） | `08-avatar-removed-restored.png` |

## 数据库与审计核查（只读）

- 终态 `kb_user_preferences`（`f818a3a84ea99a8015524a78e961de6c`）：avatar 空、timezone=`Asia/Shanghai`、language=`zh-Hans`、updated_by=`self:identity-header`（与走查前初始态一致）。
- `/tmp/intellect-kb-app/admin-audit.log`：走查期间新增 6 条 `PATCH /api/v1/users/me` JSONL（`actor=f818a3a8…`、`status=200`、`code=0`）——对应时区保存/头像上传/语言切英/时区还原/语言还原/头像移除，全部入审计。

## 注记（R6）

- 生产 SSO 登录由用户本人完成；自动化在登录后执行。
- 自动化点击在英文界面偶发 Playwright actionability 超时（页面弹窗/toast 覆盖），改用坐标或页面内 `click()` 完成操作（同一 UI 控件，非绕过业务）。
- 走查用头像夹具 `tests/e2e-tests/fixtures/kbapp-profile/e2e-avatar-200.png`（200×200，e2e 命名）；测试后已移除还原。
