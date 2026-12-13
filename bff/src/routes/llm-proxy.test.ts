// llm-proxy 上游 base path（2026-12-13）：现网 Rust gateway 按 INTELLECT_BASE_PATH
// 分流（根路径全 404），llm-proxy 必须支持 INTELLECT_TEAM_BASE_PATH 注入前缀，
// 否则 Gateway 模式下面板拿不到 providers（models-recutover 续期轮实证）。
import { describe, expect, it } from 'vitest';
import { buildLlmBase } from './llm-proxy';

describe('buildLlmBase', () => {
  it('缺省 base path 时为根路径直连（旧形态兼容）', () => {
    expect(buildLlmBase('localhost', '9091')).toBe('http://localhost:9091');
    expect(buildLlmBase('localhost', '9091', undefined)).toBe(
      'http://localhost:9091',
    );
  });

  it('注入 /intellect-gateway 时拼入前缀且去除尾斜杠', () => {
    expect(
      buildLlmBase(
        'intellect-gateway.intellect.svc.cluster.local',
        '9091',
        '/intellect-gateway/',
      ),
    ).toBe(
      'http://intellect-gateway.intellect.svc.cluster.local:9091/intellect-gateway',
    );
  });

  it('前缀仅含斜杠时等价于空', () => {
    expect(buildLlmBase('h', '1', '///')).toBe('http://h:1');
  });
});
