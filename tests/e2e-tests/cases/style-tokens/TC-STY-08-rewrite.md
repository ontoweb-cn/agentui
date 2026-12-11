# TC-STY-08 直读与类名改写复核
目的：T6 步 5 清单与 T12 类名改写无残留。
步骤：grep rgb(var( -- hsl(var( -- 'var(--)' -- 'rounded-trae-' -- 'rounded-xs' -- 'rounded-2xl|rounded-3xl' -- 'variant="accent"'；node 直跑 parseColorToRGB 新实现的 6 个样例。
预期：业务代码残留 0（variable.less 允许保留 --trae-error 别名行）；解析样例（hex/rgb/hsl/var 链）输出正确 RGB。
结果：PASS：源码直读三元组残留 0（解析器与未引用的 jsonjoy-builder 按设计保留）、空变量 0、trae 圆角类 0、variant="accent" 0；parseColorToRGB 13 用例全过。