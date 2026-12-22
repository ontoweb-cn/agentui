# TC-ROS-1 止血 owner 行落位与幂等

> 组：rag-owner-sync；P0；隔离=授权数据变更（spec 批准项）；夹具=fixtures/rag-owner-sync/stopgap-owner-row.sql

| # | 目的 | 操作 | 预期结果 | 证据 |
|---|---|---|---|---|
| 1-1 | 落库前置状态 | psql 查 tenant_membership 0000 行集 | mem_968ab9af0c8f3e87 无行；mem_a4e3d7e16e2ad0cb/mem_3c53f7c5442ed83d owner 行在位（12-21 修复） | tc-ros-1-pre.txt |
| 1-2 | 执行止血 SQL | stdin 管道执行 stopgap-owner-row.sql | INSERT 1 行；ON CONFLICT 分支 0 行 | tc-ros-1-exec.txt |
| 1-3 | 幂等复跑 | 同 SQL 再执行一次 | 0 行新增（行数不变=22+1） | tc-ros-1-idem.txt |
| 1-4 | 行形态核对 | 查新行五列 | id=32hex、tenant=0000 全零、member=mem_968ab9af0c8f3e87（带前缀原样）、role=owner、时间戳 ms | tc-ros-1-row.txt |
