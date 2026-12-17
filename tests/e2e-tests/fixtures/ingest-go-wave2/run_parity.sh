#!/usr/bin/env bash
# TC-IGW2-S2-01 编排：起 webdavfixture(Go 预编译二进制)→python slim 快照→与 manifest 黄金源对拍。
# 用法: bash run_parity.sh <rag_repo_root> <dsl_repo_root>
set -euo pipefail
RAG_ROOT="${1:?rag repo root}"
DSL_ROOT="${2:?dsl repo root}"
HERE="$(cd "$(dirname "$0")" && pwd)"
PORT=$(( 9400 + RANDOM % 200 ))   # 随机端口,避免竞态换手
BASE="http://127.0.0.1:${PORT}"
BIN=/tmp/webdavfixture
if [[ ! -x "$BIN" ]]; then
  (cd "${DSL_ROOT}" && go build -o "$BIN" ./internal/syncer/connector/webdavfixture)
fi

cleanup() { [[ -n "${SRV_PID:-}" ]] && kill "${SRV_PID}" 2>/dev/null || true; }
trap cleanup EXIT

# 1) 起 fixture serve(种子目录;写 manifest 黄金源)
"${BIN}" -addr "127.0.0.1:${PORT}" -dir "${HERE}/seed" -manifest "${HERE}/manifest.json" &
SRV_PID=$!
for i in $(seq 1 30); do curl -sS -m 2 -o /dev/null "${BASE}/" && break; sleep 0.3; done
curl -sS -m 3 -o /dev/null "${BASE}/" || { echo "FAIL: fixture not reachable"; exit 1; }

# 2) python slim 快照(uv 环境;NO_PROXY=* 对回环绕代理,见手册 §6)
PY_OUT=$(cd "${RAG_ROOT}" && uv run python "${HERE}/parity_webdav.py" \
  "${BASE}" "/" "${HERE}/manifest.json" 2>/tmp/parity_py_err.log)
echo "python names: ${PY_OUT}"

# 3) manifest 黄金源 basename 集合(排除 .bin=扩展白名单过滤项与 manifest 自身)
GOLD=$(python3 - <<PYEOF
import json
d=json.load(open("${HERE}/manifest.json"))
names=sorted({e["rel_path"].split("/")[-1] for e in d["documents"] if not e["rel_path"].endswith(".bin") and e["rel_path"]!="manifest.json"})
print(json.dumps(names))
PYEOF
)
echo "gold   names: ${GOLD}"

# 4) 对拍
python3 -c "
import json,sys
a=json.loads('''${PY_OUT}'''); b=json.loads('''${GOLD}''')
sys.exit(0 if a==b else 1)
" && echo "PARITY-OK" || { echo "PARITY-FAIL"; diff <(echo "${PY_OUT}") <(echo "${GOLD}") || true; exit 1; }
