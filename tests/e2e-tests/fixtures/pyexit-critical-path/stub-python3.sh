#!/bin/bash
# stub for TC-PCP-S6-01: records every python invocation, emulates the two shapes
# the entrypoint uses — one-shot (-c / heredoc) and the persistent task executor.
echo "python3 $*" >> "${TRACE:?}"
case "$*" in
  *rag.svr.task_executor*) exec -a "python3 $*" sleep infinity ;;
  *) [ "$1" = "-" ] && { cat >/dev/null; echo "postgres://stub:stub@127.0.0.1:5432/stub?sslmode=disable"; }; exit 0 ;;
esac
