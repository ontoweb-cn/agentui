#!/usr/bin/env bash
# TC-IGW2-S2-01 编排：起 webdavfixture(Go 预编译二进制)→python slim 快照→与 manifest 黄金源对拍。
# P3 加固:结果经文件传递(py_names.json/gold_names.json),不经 shell 插值。
# 用法: bash run_parity.sh <rag_repo_root> <dsl_repo_root>
set -euo pipefail
RAG_ROOT="${1:?rag repo root}"
DSL_ROOT="${2:?dsl repo root}"
HERE="$(cd "$(dirname "$0")" && pwd)"
PORT=$(( 9400 + RANDOM % 200 ))
BASE="http://127.0.0.1:${PORT}"
BIN=/tmp/webdavfixture
if [[ ! -x "$BIN" ]]; then
  (cd "${DSL_ROOT}" && go build -o "$BIN" ./internal/syncer/connector/webdavfixture)
fi

cleanup() { [[ -n "${SRV_PID:-}" ]] && kill "${SRV_PID}" 2>/dev/null || true; }
trap cleanup EXIT

"${BIN}" -addr "127.0.0.1:${PORT}" -dir "${HERE}/seed" -manifest "${HERE}/manifest.json" &
SRV_PID=$!
for i in $(seq 1 30); do curl -sS -m 2 -o /dev/null "${BASE}/" && break; sleep 0.3; done
curl -sS -m 3 -o /dev/null "${BASE}/" || { echo "FAIL: fixture not reachable"; exit 1; }

(cd "${RAG_ROOT}" && uv run python "${HERE}/parity_webdav.py" \
  "${BASE}" "/" "${HERE}/manifest.json" >"${HERE}/py_names.json" 2>/tmp/parity_py_err.log)
echo "python names: $(cat "${HERE}/py_names.json")"

python3 - "${HERE}/manifest.json" "${HERE}/gold_names.json" <<'PYGO'
import json, sys
d = json.load(open(sys.argv[1]))
names = sorted({e["rel_path"].split("/")[-1] for e in d["documents"]
                if not e["rel_path"].endswith(".bin") and e["rel_path"] != "manifest.json"})
open(sys.argv[2], "w").write(json.dumps(names))
PYGO
echo "gold   names: $(cat "${HERE}/gold_names.json")"

python3 - "${HERE}/py_names.json" "${HERE}/gold_names.json" <<'PYCMP'
import json, sys
a = json.load(open(sys.argv[1]))
b = json.load(open(sys.argv[2]))
if a == b:
    print("PARITY-OK")
else:
    print("PARITY-FAIL")
    sys.exit(1)
PYCMP
