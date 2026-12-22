# TC-ROS-5 治本单测 + TC-ROS-7 产线验证 + TC-ROS-8 三方一致

> 组：rag-owner-sync；5/6=P0 单测（intellect-rag 仓），7=P1 探针（随部署），8=P1 检视

| # | 目的 | 操作 | 预期结果 | 证据 |
|---|---|---|---|---|
| 5-1 | EnsureTenantOwner 幂等+双方言 | adminusers 新增单测：首插 created=true；复跑 created=false 不覆盖；PG/MySQL 两方言 rebind | 全绿 | go test 输出 |
| 5-2 | 挂点行为矩阵 | httpapi 挂点单测（fake store）：role=admin 触发、role=member 不触发、role 空/身份空不触发、store 失败不阻断请求、TTL 缓存去重（同身份二次请求不再触 store） | 全绿 | go test 输出 |
| 5-3 | 回归无损 | rag-go 全量 go build/vet/gofmt + gatecheck 四闸 + 相关包测试 | 零红 | 构建/门禁输出 |
| 7-1 | 新镜像身份确认 | 部署后 pod 内版本/日志反查新代码标识 | 新镜像运行 | tc-ros-7-image.txt |
| 7-2 | admin 幂等不重建 | admin 身份（mem_a4e3d7e16e2ad0cb，已有 owner 行）探针 PATCH | 200；行数不变（幂等命中缓存/已存在分支） | tc-ros-7-admin.txt |
| 7-3 | 治本日志可观察 | 查 pod 日志 ensure 输出（首见 admin 触发一条，后续静默） | 结构化日志在位 | tc-ros-7-log.txt |
| 8-1 | 手册↔用例↔实测一致 | 按 §3 错误路径逐条核对 | 无口径漂移 | 报告终检节 |
