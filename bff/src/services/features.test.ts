import { describe, expect, it } from 'vitest';
import type { AihubConfigResult } from '../services/aihub-assertion';
import type { AistackConfigResult } from '../services/aistack-config';
import { resolveFeatures } from '../services/features';
import type { KgConfigResult } from '../services/kg-config';
import type { TgcAihubConfigResult } from '../services/tgc-aihub-config';
import type { UidConfigResult } from '../services/uid-assertion';

const okConfig: UidConfigResult = {
  ok: true,
  config: {
    baseUrl: 'http://uid.test',
    iss: 'agentui-bff',
    aud: 'intellect-uid',
    org: 'wust',
    keys: [],
  },
};

const disabledConfig: UidConfigResult = {
  ok: false,
  statusCode: 503,
  error: 'UID_PROXY_DISABLED',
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
  it('缺省（未设置任何开关）：intellect-uid / aihub 缺省开启为 true，其余三项 false', () => {
    expect(
      resolveFeatures(
        {},
        () => okConfig,
        () => okAihub,
        () => okKg,
        () => disabledTgcAihub,
        () => disabledAistack,
      ),
    ).toMatchObject({
      'intellect-uid': true,
      aihub: true,
      kg: false,
      tgcAihub: false,
      aistack: false,
    });
  });

  it('intellect-uid 缺省开启但配置不完整时仍为 false（fail-closed）', () => {
    expect(
      resolveFeatures(
        {},
        () => disabledConfig,
        () => disabledAihub,
        () => okKg,
        () => disabledTgcAihub,
        () => disabledAistack,
      ),
    ).toMatchObject({
      'intellect-uid': false,
      aihub: false,
      kg: false,
      tgcAihub: false,
      aistack: false,
    });
  });

  it('aihub 缺省开启但配置不完整时仍为 false（fail-closed）', () => {
    expect(
      resolveFeatures(
        // intellect-uid 缺省开启，本用例只验证 aihub 语义，显式关闭以隔离
        { INTELLECT_UID_ENABLED: 'false' },
        () => okConfig,
        () => disabledAihub,
        () => okKg,
        () => disabledTgcAihub,
        () => disabledAistack,
      ),
    ).toMatchObject({
      'intellect-uid': false,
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
          INTELLECT_UID_ENABLED: 'false',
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
    ).toMatchObject({
      'intellect-uid': false,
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
          INTELLECT_UID_ENABLED: 'true',
          AIHUB_ENABLED: 'true',
          ONTOWEB_KG_ENABLED: 'true',
          TGC_AIHUB_ENABLED: 'true',
          AISTACK_ENABLED: 'true',
        },
        ...allDisabled,
      ),
    ).toMatchObject({
      'intellect-uid': false,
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
          INTELLECT_UID_ENABLED: ' TRUE ',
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
    ).toMatchObject({
      'intellect-uid': true,
      aihub: true,
      kg: true,
      tgcAihub: true,
      aistack: true,
    });
  });

  it('aihub 独立于统一身份：仅 AIHUB 配置完整时为 true', () => {
    expect(
      resolveFeatures(
        { AIHUB_ENABLED: 'true' },
        () => disabledConfig,
        () => okAihub,
        () => okKg,
        () => disabledTgcAihub,
        () => disabledAistack,
      ),
    ).toMatchObject({
      'intellect-uid': false,
      aihub: true,
      kg: false,
      tgcAihub: false,
      aistack: false,
    });
  });

  it('kg 独立于统一身份与 aihub：仅 ONTOWEB_KG 配置完整时为 true', () => {
    expect(
      resolveFeatures(
        { ONTOWEB_KG_ENABLED: 'true' },
        () => disabledConfig,
        () => disabledAihub,
        () => okKg,
        () => disabledTgcAihub,
        () => disabledAistack,
      ),
    ).toMatchObject({
      'intellect-uid': false,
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
    ).toMatchObject({
      'intellect-uid': false,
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
    ).toMatchObject({
      'intellect-uid': false,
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
          // aihub / intellect-uid 缺省开启，本用例只验证 kg 语义，显式关闭以隔离
          AIHUB_ENABLED: 'false',
          INTELLECT_UID_ENABLED: 'false',
        },
        () => okConfig,
        () => okAihub,
        () => okKg,
        () => disabledTgcAihub,
        () => disabledAistack,
      ),
    ).toMatchObject({
      'intellect-uid': false,
      aihub: false,
      kg: false,
      tgcAihub: false,
      aistack: false,
    });
  });

  it('aidevops 需要开关、合法地址和联调凭据齐备', () => {
    const loaders = [
      () => okConfig,
      () => okAihub,
      () => okKg,
      () => disabledTgcAihub,
      () => disabledAistack,
    ] as const;

    expect(
      resolveFeatures(
        {
          AIDEVOPS_ENABLED: 'true',
          AIDEVOPS_BASE_URL: 'http://aidevops.test',
          AIDEVOPS_USERNAME: 'admin',
          AIDEVOPS_PASSWORD: 'secret',
        },
        ...loaders,
      ).aidevops,
    ).toBe(true);

    expect(
      resolveFeatures(
        {
          AIDEVOPS_ENABLED: 'true',
          AIDEVOPS_BASE_URL: 'http://aidevops.test',
        },
        ...loaders,
      ).aidevops,
    ).toBe(false);
  });

  it('gatewayModelProviders 仅在 BFF_MODEL_PROVIDER_SOURCE=gateway 时开启', () => {
    const loaders = [
      () => okConfig,
      () => okAihub,
      () => okKg,
      () => disabledTgcAihub,
      () => disabledAistack,
    ] as const;

    // 显式 gateway（大小写/空白容忍）
    expect(
      resolveFeatures({ BFF_MODEL_PROVIDER_SOURCE: ' Gateway ' }, ...loaders)
        .gatewayModelProviders,
    ).toBe(true);
    // 缺省与显式 rag/非法值一律 false（面板必须与 llm-proxy 挂载同源）
    expect(resolveFeatures({}, ...loaders).gatewayModelProviders).toBe(false);
    expect(
      resolveFeatures({ BFF_MODEL_PROVIDER_SOURCE: 'rag' }, ...loaders)
        .gatewayModelProviders,
    ).toBe(false);
    expect(
      resolveFeatures({ BFF_MODEL_PROVIDER_SOURCE: 'bogus' }, ...loaders)
        .gatewayModelProviders,
    ).toBe(false);
  });

  it('aidevops 支持 M2M 服务账号凭据（生产主用）', () => {
    const loaders = [
      () => okConfig,
      () => okAihub,
      () => okKg,
      () => disabledTgcAihub,
      () => disabledAistack,
    ] as const;

    expect(
      resolveFeatures(
        {
          AIDEVOPS_ENABLED: 'true',
          AIDEVOPS_BASE_URL: 'http://aidevops.test',
          AIDEVOPS_CLIENT_ID: 'ia-ai-devops-service',
          AIDEVOPS_CLIENT_SECRET: 'secret',
        },
        ...loaders,
      ).aidevops,
    ).toBe(true);

    expect(
      resolveFeatures(
        {
          AIDEVOPS_ENABLED: 'true',
          AIDEVOPS_BASE_URL: 'http://aidevops.test',
          AIDEVOPS_CLIENT_ID: 'ia-ai-devops-service',
        },
        ...loaders,
      ).aidevops,
    ).toBe(false);
  });
});
