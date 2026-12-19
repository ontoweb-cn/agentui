# TC-PCP-LOCAL：本地可执行组（S1 构建原料 / S4-01 渲染 / S5-01 抢占隔离 / S6-01,02 退役演练）

> 九步交付步骤 4 产物。**截图目录**=`results/pyexit-critical-path/local/`（本组证据以命令输出
> 日志为主，文件名=`TC-PCP-<编号>.log`）。**前置依赖**=本机 docker（OrbStack arm64）、
> builder 镜像 `-full`、infinity 镜像、rag/dsl/kb-app 检出。
> **隔离声明**：全部在本机临时目录与容器内完成，零生产写、零推送（R3/R5）。
> **原生弹窗**：无。**R6 现状口径**：Jenkins 节点内部状态本机不可见，以列车日志为准；
> 本组用例在 Spec 批准门之前执行，结论用于 Spec 的修复方案取舍。

## S1 构建原料与出图脚本（#1，关联手册 §2）

| # | 编号 | 目的 | 前置 | 测试数据 | 优先级 |
|---|---|---|---|---|---|
| 1 | TC-PCP-S1-01 | 宿主缺词典束时脚本 fail-fast 且指引文案正确 | 现行 `ci/build-rag-go.sh`（重放台副本） | `RAGFLOW_NATIVE_LIBS_HOME=/tmp/pcp/empty-native-libs` | P0 |
| 2 | TC-PCP-S1-02 | 重建后的 builder 镜像含词典束与模型，标志文件与校验值正确 | D-PCP-02 重建镜像 | 镜像内 `/opt/ragflow-native-libs` | P0 |
| 3 | TC-PCP-S1-03 | 宿主→镜像回退：空宿主目录下全链重放绿（五 caps×2 闸） | TC-PCP-S1-02 通过 | 同 S1-01 的空目录 | P0 |
| 4 | TC-PCP-S1-04 | 宿主优先：宿主有原料时仍用宿主（日志有分支标识） | 修复后脚本 | 本机 `~/ragflow-native-libs` | P1 |
| 5 | TC-PCP-S1-05 | 运行镜像卫生：无 `._*`、属主非 uid 501、全局可读 | TC-PCP-S1-03 产物 | 成品镜像 | P2 |

### TC-PCP-S1-01 步骤

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `RELEASE_TAG=v0.42.16-rehearsal REGISTRY=hub.wust.edu.cn RAG_GO_SKIP_PUSH=1 RAGFLOW_NATIVE_LIBS_HOME=/tmp/pcp/empty-native-libs bash .build-rag-go-from-release.sh` | 非零退出；stderr 含 `缺少词典束 marker rag/huqie.trie` 与 `§12.1` | TC-PCP-S1-01.log |
| 2 | 检查 `.rag-go-out/` | 未产出 `rag-go-image.txt`；无新镜像 | 同上 |

### TC-PCP-S1-02 步骤

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `docker run --rm --entrypoint sh < rebuilt -full> -c 'ls /opt/ragflow-native-libs/resource/rag/huqie.trie'` | 文件在位 | TC-PCP-S1-02.log |
| 2 | 同上 `sha256sum /opt/ragflow-native-libs/resource/rag/huqie.txt` | =`c0b19769…bab0a`（manual §12.2 钉值） | 同上 |
| 3 | 同上 `find /opt/ragflow-native-libs -name "._*" \| wc -l` 与 `ls -ln deepdoc-models/v1` | 0；属主 uid 0 | 同上 |

### TC-PCP-S1-03 步骤

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 同 S1-01 的命令，换修复后脚本+重建镜像 | 退出 0；日志含「词典束取自 builder 镜像」类分支标识 | TC-PCP-S1-03.log |
| 2 | 读日志中两处 selfcheck | 构建容器与成品镜像各一次，caps 五项全 true；`DeepDoc analyzer ready` | 同上 |
| 3 | `.rag-go-out/rag-go-image.txt` | 存在且为 `…intellect-rag-go:v0.42.16-rehearsal-arm64` | 同上 |

### TC-PCP-S1-04 步骤

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 同 S1-03，但不设 `RAGFLOW_NATIVE_LIBS_HOME` | 退出 0；日志显示宿主分支 | TC-PCP-S1-04.log |

### TC-PCP-S1-05 步骤

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `docker run --rm --entrypoint sh <image> -c 'find /opt/ragflow-native-libs -name "._*" \| wc -l; ls -ln /opt/ragflow-native-libs/deepdoc-models/v1 \| head -3'` | 0；属主 uid 0；`a+rX` | TC-PCP-S1-05.log |

## S4-01 翻转渲染（关联手册 §5）

| # | 编号 | 目的 | 前置 | 测试数据 | 优先级 |
|---|---|---|---|---|---|
| 1 | TC-PCP-S4-01A | 现值渲染=灰度 profile（基线） | kb-app 检出 | `helm/values-aiwust.yaml` | P0 |
| 2 | TC-PCP-S4-01B | 四键覆写后渲染=生产 profile | `fixtures/pyexit-critical-path/values-flip.yaml` | 同 | P0 |
| 3 | TC-PCP-S4-01C | 回滚渲染：撤掉覆写后与基线逐字节一致 | 同 | 同 | P1 |

### TC-PCP-S4-01 步骤

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `helm template intellect-rag helm -n intellect -f helm/values-aiwust.yaml -s templates/rag-go.yaml` | worker Deployment replicas=0；args=`-stream-prefix w1e2e -group intellect_svr_task_broker_test -i $(POD_NAME)`；无 `-allow-production-queue` | TC-PCP-S4-01A.log |
| 2 | 加 `-f tests/e2e-tests/fixtures/pyexit-critical-path/values-flip.yaml` | replicas=1；args 含 `te`、`intellect_svr_task_broker`、`-allow-production-queue`；env 含 `RAG_GO_TASK_STALE_CLAIM_IDLE` | TC-PCP-S4-01B.log |
| 3 | 去掉覆写重渲染，与步骤 1 输出 `diff` | 无差异 | TC-PCP-S4-01C.log |

## S5-01 抢占隔离（关联手册 §6；D-PCP-01）

| # | 编号 | 目的 | 前置 | 测试数据 | 优先级 |
|---|---|---|---|---|---|
| 1 | TC-PCP-S5-01A | **复现隐患**：现行代码下 Go 会抢走 python 在途 >阈值 的条目 | 真实 redis（容器） | `REDIS_E2E_ADDR` 指向本机容器 | P0 |
| 2 | TC-PCP-S5-01B | 修复后：他族（python）在途不被抢；本族死消费者条目可收回 | 修复后代码 | 同 | P0 |
| 3 | TC-PCP-S5-01C | `-1s` 退出口仍整体关闭抢占（方案 A 的语义钉） | 现行代码 | env 覆写 | P1 |

### TC-PCP-S5-01 步骤

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 起一次性 redis；`XADD` 两条；消费者 `task_executor_common_pod_0`（python 名）`XREADGROUP` 领走不 ACK；等待/伪造 idle 超过阈值后 Go 消费者 `ClaimStale` | A：Go **拿到**该条目（隐患复现） | TC-PCP-S5-01A.log |
| 2 | 同场景跑修复后实现 | Go 拿不到 python 的条目；`XPENDING` 仍归 python | TC-PCP-S5-01B.log |
| 3 | Go 自己的旧消费者 `task_executor_go_common_old` 留下在途条目 | 修复后实现能收回（死 worker 恢复不丢） | 同上 |
| 4 | 设 `RAG_GO_TASK_STALE_CLAIM_IDLE=-1s` | `ClaimStale` 返回空 | TC-PCP-S5-01C.log |

## S6-01 / S6-02 退役演练（关联手册 §7）

| # | 编号 | 目的 | 前置 | 测试数据 | 优先级 |
|---|---|---|---|---|---|
| 1 | TC-PCP-S6-01 | `--disable-taskexecutor --disable-datasync` 下 entrypoint 进程树无常驻 python | combined 镜像或等价 entrypoint 环境 | `fixtures/pyexit-critical-path/stub-python3.sh` | P0 |
| 2 | TC-PCP-S6-02 | values 渲染：combined extraArgs 含两个 disable | kb-app 检出 | `values-flip.yaml`（retire 段） | P0 |
| 3 | TC-PCP-S6-01N | 对照：只带 `--disable-datasync` 时有 1 个 `task_executor` python | 同 S6-01 | 同 | P1 |

### TC-PCP-S6-01 步骤

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 以 stub `python3` 置于 PATH 前，`bash docker/entrypoint.sh --disable-datasync --disable-taskexecutor` 后台运行 8s | 进程树中无 `rag.svr.task_executor`；一次性 python 调用均已退出 | TC-PCP-S6-01.log |
| 2 | 对照组只带 `--disable-datasync` | 进程树中有 `python3 -m rag.svr.task_executor …` | TC-PCP-S6-01N.log |

> 回归修订记录：（留空，回归时追加）
