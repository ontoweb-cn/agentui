import { describe, it, expect } from 'vitest';
import { resolveFeatures } from '../services/features';
import type { HieduConfigResult } from '../services/hiedu-assertion';
import type { AihubConfigResult } from '../services/aihub-assertion';
import type { KgConfigResult } from '../services/kg-config';
import type { TgcAihubConfigResult } from '../services/tgc-aihub-config';
import type { AistackConfigResult } from '../services/aistack-config';

const okConfig: HieduConfigResult = {
  ok: true,
  config: {
    baseUrl: 'http://hiedu.test',
    iss: 'agentui-bff',
    aud: 'hiedu',
    org: 'wust',
    keys: [],
  },
};

const disabledConfig: HieduConfigResult = {
  ok: false,
  statusCode: 503,
  error: 'HIEDU_PROXY_DISABLED',
  message: 'disabled',
};

const okAihub: AihubConfigResult = {
  ok: true,
  config: {
    baseUrl: 'http://aihub.test',
    iss: 'gateway',
    aud: 'aihub',
    kid: 'kid-test',
    privateKey: {} as never,
  },
};

const disabledAihub: AihubConfigResult = {
  ok: false,
  statusCode: 503,
  error: 'AIHUB_PROXY_MISCONFIGURED',
  message: 'disabled',
};

const okKg: KgConfigResult = {
  ok: true,
  config: { baseUrl: 'http://ontoweb.test:8089' },
};

const disabledKg: KgConfigResult = {
  ok: false,
  statusCode: 503,
  error: 'KG_PROXY_MISCONFIGURED',
  message: 'missing ONTOWEB_KG_BASE_URL',
};

const disabledTgcAihub: TgcAihubConfigResult = {
  ok: false,
  statusCode: 503,
  error: 'TGC_AIHUB_PROXY_MISCONFIGURED',
  message: 'missing TGC_AIHUB_BASE_URL',
};

const disabledAistack: AistackConfigResult = {
  ok: false,
  statusCode: 503,
  error: 'AISTACK_PROXY_MISCONFIGURED',
  message: 'missing AISTACK_BASE_URL / AISTACK_API_KEY',
};

const okAistack: AistackConfigResult = {
  ok: true,
  config: { baseUrl: 'http://aistack.test', apiKey: 'sk-test' },
};

const allDisabled = [
  () => disabledConfig,
  () => disabledAihub,
  () => disabledKg,
  () => disabledTgcAihub,
  () => disabledAistack,
] as const;

describe('resolveFeatures', () => {
  it('缺省（未设置任何开关）：aihub 缺省开启为 true，其余四项 false', () => {
    expect(
      resolveFeatures(
        {},
        () => okConfig,
        () => okAihub,
        () => okKg,
        () => disabledTgcAihub,
        () => disabledAistack,
      ),
    ).toEqual({
      'intellect-auth': false,
      aihub: true,
      kg: false,
      tgcAihub: false,
      aistack: false,
    });
  });

  it('aihub 缺省开启但配置不完整时仍为 false（fail-closed）', () => {
    expect(
      resolveFeatures(
        {},
        () => okConfig,
        () => disabledAihub,
        () => okKg,
        () => disabledTgcAihub,
        () => disabledAistack,
      ),
    ).toEqual({
      'intellect-auth': false,
      aihub: false,
      kg: false,
      tgcAihub: false,
      aistack: false,
    });
  });

  it('显式 false 为 false，即使配置完整', () => {
    expect(
      resolveFeatures(
        {
          INTELLECT_AUTH_ENABLED: 'false',
          AIHUB_ENABLED: 'false',
          ONTOWEB_KG_ENABLED: 'false',
          TGC_AIHUB_ENABLED: 'false',
          AISTACK_ENABLED: 'false',
        },
        () => okConfig,
        () => okAihub,
        () => okKg,
        () => okKg,
        () => okAistack,
      ),
    ).toEqual({
      'intellect-auth': false,
      aihub: false,
      kg: false,
      tgcAihub: false,
      aistack: false,
    });
  });

  it('开关 true 但配置不完整时为 false', () => {
    expect(
      resolveFeatures(
        {
          INTELLECT_AUTH_ENABLED: 'true',
          AIHUB_ENABLED: 'true',
          ONTOWEB_KG_ENABLED: 'true',
          TGC_AIHUB_ENABLED: 'true',
          AISTACK_ENABLED: 'true',
        },
        ...allDisabled,
      ),
    ).toEqual({
      'intellect-auth': false,
      aihub: false,
      kg: false,
      tgcAihub: false,
      aistack: false,
    });
  });

  it('开关 true 且配置完整时为 true（大小写不敏感）', () => {
    expect(
      resolveFeatures(
        {
          INTELLECT_AUTH_ENABLED: ' TRUE ',
          AIHUB_ENABLED: ' TRUE ',
          ONTOWEB_KG_ENABLED: ' TRUE ',
          TGC_AIHUB_ENABLED: ' TRUE ',
          AISTACK_ENABLED: ' TRUE ',
        },
        () => okConfig,
        () => okAihub,
        () => okKg,
        () => okKg,
        () => okAistack,
      ),
    ).toEqual({
      'intellect-auth': true,
      aihub: true,
      kg: true,
      tgcAihub: true,
      aistack: true,
    });
  });

  it('aihub 独立于统一认证：仅 AIHUB 配置完整时为 true', () => {
    expect(
      resolveFeatures(
        { AIHUB_ENABLED: 'true' },
        () => disabledConfig,
        () => okAihub,
        () => okKg,
        () => disabledTgcAihub,
        () => disabledAistack,
      ),
    ).toEqual({
      'intellect-auth': false,
      aihub: true,
      kg: false,
      tgcAihub: false,
      aistack: false,
    });
  });

  it('kg 独立于统一认证与 aihub：仅 ONTOWEB_KG 配置完整时为 true', () => {
    expect(
      resolveFeatures(
        { ONTOWEB_KG_ENABLED: 'true' },
        () => disabledConfig,
        () => disabledAihub,
        () => okKg,
        () => disabledTgcAihub,
        () => disabledAistack,
      ),
    ).toEqual({
      'intellect-auth': false,
      aihub: false,
      kg: true,
      tgcAihub: false,
      aistack: false,
    });
  });

  it('tgcAihub 独立开关：TGC_AIHUB 配置完整且开关开启时为 true', () => {
    expect(
      resolveFeatures(
        { TGC_AIHUB_ENABLED: 'true' },
        () => disabledConfig,
        () => disabledAihub,
        () => disabledKg,
        () => okKg,
        () => disabledAistack,
      ),
    ).toEqual({
      'intellect-auth': false,
      aihub: false,
      kg: false,
      tgcAihub: true,
      aistack: false,
    });
  });

  it('aistack 独立开关：AISTACK 配置完整且开关开启时为 true', () => {
    expect(
      resolveFeatures(
        { AISTACK_ENABLED: 'true' },
        () => disabledConfig,
        () => disabledAihub,
        () => disabledKg,
        () => disabledTgcAihub,
        () => okAistack,
      ),
    ).toEqual({
      'intellect-auth': false,
      aihub: false,
      kg: false,
      tgcAihub: false,
      aistack: true,
    });
  });

  it('kg 配置完整但开关未开启时不生效（fail-closed）', () => {
    expect(
      resolveFeatures(
        {
          ONTOWEB_KG_BASE_URL: 'http://ontoweb.test:8089',
          // aihub 缺省开启，本用例只验证 kg 语义，显式关闭以隔离
          AIHUB_ENABLED: 'false',
        },
        () => okConfig,
        () => okAihub,
        () => okKg,
        () => disabledTgcAihub,
        () => disabledAistack,
      ),
    ).toEqual({
      'intellect-auth': false,
      aihub: false,
      kg: false,
      tgcAihub: false,
      aistack: false,
    });
  });
});
