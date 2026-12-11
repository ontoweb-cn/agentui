# TC-STY-03 jest 全量回归
目的：改造不破坏既有行为。
步骤：CI=1 npx jest --silent --forceExit。
预期：通过数 ≥ 基线（步 5 记录），无新增失败；收尾 worker 告警为既有现象。
结果：PASS：1319/1319（含新增 parseColorToRGB 13 用例）；收尾 worker 告警为既有现象。