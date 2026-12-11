# TC-STY-01 编译验证
目的：改造后类名体系完整生效。
前置：node 可用；用例夹具 check-classes.mjs。
步骤：1) node fixtures/style-tokens/check-classes.mjs 2) 检查输出全 PASS。
预期：三类抽样类名（设计令牌 text-text-secondary、shadcn text-muted-foreground、扩展 bg-border-button）及透明度变体、border-0.5 系列、rounded-sm/md/lg/xl 全部生成规则；rounded-xs/2xl/3xl、rounded-trae-*、bg-bg-secondary 不生成。
结果：PASS：62 个应生成类全部生效、15 个应删类全部不生成、圆角四档取值正确（check-classes.mjs）。