# TC-ROS-2 owner 门放行探针（工号账号）+ TC-ROS-3 非 owner 负例 + TC-ROS-4 零漂移

> 组：rag-owner-sync；P0；R6 口径=API 探针替代浏览器（生产 IdP 挡自动化登录）；
> 探针=fixtures/rag-owner-sync/probe-owner-gate.sh（BFF 身份头忠实复刻 + PATCH 回选同值）；
> 探针角色 mem_968ab9af0c8f3e87=Simon 工号账号（今日 404 会话），负例 mem_2195dd817a4832fa=王晓峰（member）

| # | 目的 | 操作 | 预期结果 | 证据 |
|---|---|---|---|---|
| 2-1 | 修复前基线（FAIL 取证） | 工号账号身份 PATCH 回选同值 | HTTP 404 + `{"code":40401,...}`（缺陷复现） | tc-ros-2-before.txt |
| 2-2 | 止血后放行 | 同探针重跑 | HTTP 200 + `{"code":0,...}` | tc-ros-2-after.txt |
| 3-1 | 非 owner 仍拒（止血后） | 王晓峰身份 PATCH 回选同值 | HTTP 404 + code 40401（门 fail-closed 不放宽） | tc-ros-3-neg.txt |
| 3-2 | 非 owner role 头不变性 | 王晓峰探针带 X-Intellect-Role=member | 同上（member 不投影） | 同上 |
| 4-1 | GET 前基线 | GET /api/v1/models/default（两身份各一） | 200，记录三默认模型列值 | tc-ros-4-get-before.txt |
| 4-2 | PATCH 后复读 | 同 GET 重跑 | 三列值与 4-1 逐字节一致（零漂移） | tc-ros-4-get-after.txt |
