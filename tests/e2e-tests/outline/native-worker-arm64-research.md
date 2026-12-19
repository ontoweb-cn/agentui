# W-D native worker 出图轨 arm64 本机实施——调研笔记与修正版 runbook(2026-12-18)

> 九步交付步骤 1 产物。评审对象=rag docs/native-worker-arm64-handoff-2026-12-18.md(P0×2/P1×4/P2×3/P3×1)
> + agentui docs/ingest-go-wave6-parse-chain-analysis.md(W1-W3)。本文=评审修正后的本机实施 runbook。

## 权威依据(优先级序)

1. **预演实录版脚本** `git -C intellect-kb-app show 66368b0:ci/build-rag-go.sh`(§118-300)——十八轮全绿形态,
   本 runbook 的骨架;HEAD=6433bc2 已回滚,不可直接复用现文件。
2. handoff 文档 §4 坑位表(实录同步,但第 4 行因果错误,见 F-NWD-03)。
3. rag scripts/build-native.sh(原生五依赖装配,arm64 Linux 下载逻辑在 L74-81/307-323/351-360)。

## 评审缺陷清单(实施须规避)

| 编号 | 级别 | 内容 | 本 runbook 规避 |
|---|---|---|---|
| F-NWD-01 | P0 | §3.1 selfcheck 无 infinity 容器→五 caps 永不全真(装配全或无级联,本机 CGO=0 实证) | 阶段 E 先起 infinity→/dev/tcp 等就绪→再 selfcheck |
| F-NWD-02 | P0 | §2"build-rag-go.sh 重写可复用"已过时(HEAD 回滚) | 以 66368b0 历史版为骨架 |
| F-NWD-03 | P1 | §4 行4"arm64 原生节点正常"错误——真因=镜像站快照漂移(daocloud trixie libc6=deb13u5 旧快照 lzma alloc;1ms/1panel 新快照通过) | 基座三源探测(daocloud→1ms→1panel),探测口径=apt 实装 build-essential |
| F-NWD-04 | P1 | §3.1 clone --depth 1 后 checkout 任意 SHA 必失败 | `--branch upstream-lock-b05535a8c`(tag 已验证) |
| F-NWD-05 | P1 | crate 父仓源码不在裸 go mod download 闭包内 | 显式 `go mod download office_oxide@v0.1.17 pdf_oxide@v0.3.78` |
| F-NWD-06 | P1 | pcre2 10.47 安装形态:make install 落 /usr/local 链接口径不一;预演/Dockerfile 覆盖 .a 均硬编码 x86_64 路径 | 覆盖式安装+uname 定 lib 目录(aarch64→/usr/lib/aarch64-linux-gnu) |
| F-NWD-07 | P2 | 词典束路径机器漂移:本机=resource/v1/{rag,jieba,ik,…},marker=v1/rag/huqie.trie | DICT 根=resource/v1(注入后 RAGFLOW_DICT_PATH 指注入根) |
| F-NWD-08 | P2 | §3.1 容器内 GH_PROXY 拉 pdfium/ORT 与坑位表第3行自相矛盾 | 宿主预下载→docker cp 预置 $BUILD(pdfium-arm64.tgz/ort-linux-aarch64.zip),脚本预置跳过逻辑在 |
| F-NWD-09 | P2 | 翻转步缺 preflight 勘验(部署轨,不在本轨;REPORT 登记) | 翻转窗口执行 `rag-worker -preflight`(wave6 批已交付,随镜像) |
| F-NWD-10 | P2 | 实施轮:脚本缺 set -e 断言失败即 commit;恢复时 rmi tail-1 误删唯一 tag 镜像 | -e+镜像内验证步入脚本本体+删清理行 |
| F-NWD-11 | P2 | 实施轮:rustup shim 需 RUSTUP_HOME 定位 toolchain(仅 PATH 不够);exec 会话 env 不随 commit 持久化 | 断言块 export env+`docker commit --change ENV`(run+exec+commit 路线必走 --change,Dockerfile 路线天然规避) |
| F-NWD-12 | P2 | 实施轮:commit 继承探测容器 Entrypoint=/bin.sh→run 传参被当 sh 脚本;`--change 'ENTRYPOINT []'` 空数组=畸形 config | `--change 'ENTRYPOINT ["/bin/bash"]'` 真实数组值;消费方一律显式 --entrypoint |
| F-NWD-13 | P1 | 实施轮:run+exec+commit 路线丢 Dockerfile WORKDIR(/src /opt/ragflow-fork 不存在)→tar 注入全炸;脚本缺 set -e 一路漏到底 | 注入前 `docker exec mkdir -p` 全前置目录+set -euo pipefail |

## 本机环境基线(实测)

- darwin arm64 / OrbStack 已装未启(docker daemon 停);`~/.orbstack/bin/docker` + `/usr/local/bin/docker`
- `~/ragflow-native-libs/`:resource/v1 ✅(198M,rag/huqie.trie marker 在)+deepdoc-models/v1 ✅(det/layout/tsr/rec.ort+ocr.res)
  +office_oxide/onnxruntime/pdf_oxide/pdfium-dynamic(**darwin 形态,Linux 容器不可复用**)
- `~/.wd-assets/` 不存在(pcre2 tarball 须下载;rust/go tarball 不需要——容器内 rsproxy/golang.google.cn 直下)
- 网络:gitee/goproxy.cn/rsproxy 全 200;pdfium/ORT 走 github(宿主预下载,必要时代理)
- rag 仓工作树含未提交 wave6 批(preflight 等)——本轨产物从工作树构建,**镜像含 preflight=翻转勘验工具随车**;
  发版构建走 git ref,提交顺序:wave6 批先提交
- 上游源码:`~/workspace/ragflow`(build-native.sh SRC 默认);fork 注入形态=独立检出 /opt/ragflow-fork

## 修正版 runbook(阶段序)

- **A 基座**:orb start→docker arm64 断言→三源基座探测→选中基座续用同容器
- **B 宿主资产**:pcre2-10.47.tar.gz + pdfium-linux-arm64-static.tgz(chromium/PDFIUM_STATIC_VER)
  + onnxruntime-linux-aarch64.zip(ort-v1.29.0-patch2) 预下载
- **C fork**:clone --branch upstream-lock-b05535a8c → /tmp 随 tar 流注入
- **D 装配**:apt 工具链(clang/lld-19+libsimde-dev+…)→go1.27.5(arm64)→rustup stable@rsproxy
  →pcre2 10.47 覆盖式静态装(aarch64 路径)→toolchain 断言→docker commit rag-native-build-arm64:2026-12-18
- **E 构建+闸**:tar 注入源码+fork+词典(v1 根)+模型+.build 预置资产→safe.directory→go mod download×2
  →build-native.sh→CGO=1 rag-worker→起 infinity(v0.7.5-arm64-glibc239-r2)→/dev/tcp 等待
  →RAGFLOW_DICT_PATH=/opt/ragflow-native-libs/resource→selfcheck 五 caps 全真→产物落 .rag-go-out/
- **F 产物**:本机留存 worker 二进制+构建日志;Harbor push 需凭据(用户操作或提供后执行)

## 用例矩阵(构建轨适配)

| 编号 | 验证点 | 证据形态 |
|---|---|---|
| TC-NWD-A1 | 基座探测:daocloud 失败时自动切 1ms/1panel,apt 实装 build-essential 成功 | 探测日志 |
| TC-NWD-D1 | 工具链断言:go/clang/lld/cmake/cargo 版本+simde/pcre2-dev dpkg 在 | 装配日志 |
| TC-NWD-D2 | pcre2 10.47 覆盖 .a 后 `strings` 版本断言(aarch64 路径) | 装配日志 |
| TC-NWD-E1 | build-native.sh 五依赖产物齐( librag_tokenizer_c_api.a/office_oxide/pdf_oxide/pdfium/ORT ) | 装配日志+ls |
| TC-NWD-E2 | CGO=1 rag-worker 二进制 file=arm64 aarch64 + -selfcheck 五 caps 全真 exit 0 | selfcheck JSON |
| TC-NWD-E3 | infinity 临时容器健康后 selfcheck index=true(对照 F-NWD-01) | selfcheck JSON |
