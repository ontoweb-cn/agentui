import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * R6-08 静态守卫：本机/CI 无 nginx 时无法执行 `nginx -t`，
 * 至少保证「旧 /ontoweb 302」规则不被误删、花括号成对。
 * 语法级校验仍由容器启动（nginx 配置错误会 fail-fast）承担。
 */
const conf = readFileSync(resolve(process.cwd(), 'nginx/default.conf'), 'utf8');
const subpathConf = readFileSync(
  resolve(process.cwd(), 'deploy/subpath/default.conf'),
  'utf8',
);

describe('nginx /ontoweb 302', () => {
  it('redirects the exact legacy path', () => {
    expect(conf).toMatch(
      /location = \/ontoweb \{\s*return 302 \/knowledge\/kg;/,
    );
  });

  it('redirects nested legacy paths', () => {
    expect(conf).toMatch(
      /location \^~ \/ontoweb\/ \{\s*return 302 \/knowledge\/kg;/,
    );
  });

  it('keeps braces balanced', () => {
    const open = (conf.match(/{/g) ?? []).length;
    const close = (conf.match(/}/g) ?? []).length;
    expect(open).toBe(close);
  });
});

describe('nginx /${SUBPATH}/ontoweb 302', () => {
  it('redirects the exact subpath legacy path', () => {
    expect(subpathConf).toMatch(
      /location = \/\$\{SUBPATH\}\/ontoweb \{\s*return 302 \/\$\{SUBPATH\}\/knowledge\/kg;/,
    );
  });

  it('redirects nested subpath legacy paths', () => {
    expect(subpathConf).toMatch(
      /location \^~ \/\$\{SUBPATH\}\/ontoweb\/ \{\s*return 302 \/\$\{SUBPATH\}\/knowledge\/kg;/,
    );
  });

  it('keeps braces balanced', () => {
    const open = (subpathConf.match(/{/g) ?? []).length;
    const close = (subpathConf.match(/}/g) ?? []).length;
    expect(open).toBe(close);
  });
});
