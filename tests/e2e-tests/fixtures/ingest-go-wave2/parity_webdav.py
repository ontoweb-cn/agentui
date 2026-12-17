"""TC-IGW2-S2-01 python 对拍驱动：WebDAV slim 快照 vs manifest.json。

用法（rag 仓根，uv 环境）：
    uv run python /path/to/parity_webdav.py <base_url> <remote_path> <manifest.json>

输出：排序后的 basename 集合 JSON；供编排脚本与 manifest 对拍。
"""
import json
import os
import sys

# 对拍夹具走本机回环；rag 仓 .env 若注入 HTTP(S)_PROXY（clash 等），代理无法
# 回达本机回环→502/超时。这里对回环地址显式绕过（wave2 夹具口径,非生产姿态）。
os.environ.setdefault("NO_PROXY", "*")
os.environ["NO_PROXY"] = "*"


def main() -> None:
    base_url, remote_path, manifest_path = sys.argv[1], sys.argv[2], sys.argv[3]

    from common.data_source.webdav_connector import WebDAVConnector

    connector = WebDAVConnector(base_url=base_url, remote_path=remote_path)
    result = connector.load_credentials({"username": "e2et6", "password": "e2et6"})
    print(f"load_credentials -> {result}", file=sys.stderr)

    names: set[str] = set()
    batches = connector.retrieve_all_slim_docs_perm_sync()
    for batch in batches:
        for doc in batch:
            # id 形如 webdav:{base_url}:{file_path}；取末段路径再取 basename
            tail = doc.id.rsplit(":", 1)[-1]
            names.add(os.path.basename(tail))
    print(json.dumps(sorted(names)))


if __name__ == "__main__":
    main()
