import { describe, it, expect } from 'vitest';
import { resolveFeatures } from '../services/features';
import type { HieduConfigResult } from '../services/hiedu-assertion';
import type { AihubConfigResult } from '../services/aihub-assertion';
import type { KgConfigResult } from '../services/kg-config';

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

describe('resolveFeatures', () => {
  it('缺省（未设置任何开关）三项均为 false', () => {
    expect(
      resolveFeatures(
        {},
        () => okConfig,
        () => okAihub,
        () => okKg,
      ),
    ).toEqual({ 'intellect-auth': false, aihub: false, kg: false });
  });

  it('显式 false 为 false，即使配置完整', () => {
    expect(
      resolveFeatures(
        {
          INTELLECT_AUTH_ENABLED: 'false',
          AIHUB_ENABLED: 'false',
          ONTOWEB_KG_ENABLED: 'false',
        },
        () => okConfig,
        () => okAihub,
        () => okKg,
      ),
    ).toEqual({ 'intellect-auth': false, aihub: false, kg: false });
  });

  it('开关 true 但配置不完整时为 false', () => {
    expect(
      resolveFeatures(
        {
          INTELLECT_AUTH_ENABLED: 'true',
          AIHUB_ENABLED: 'true',
          ONTOWEB_KG_ENABLED: 'true',
        },
        () => disabledConfig,
        () => disabledAihub,
        () => disabledKg,
      ),
    ).toEqual({ 'intellect-auth': false, aihub: false, kg: false });
  });

  it('开关 true 且配置完整时为 true（大小写不敏感）', () => {
    expect(
      resolveFeatures(
        {
          INTELLECT_AUTH_ENABLED: ' TRUE ',
          AIHUB_ENABLED: ' TRUE ',
          ONTOWEB_KG_ENABLED: ' TRUE ',
        },
        () => okConfig,
        () => okAihub,
        () => okKg,
      ),
    ).toEqual({ 'intellect-auth': true, aihub: true, kg: true });
  });

  it('aihub 独立于统一认证：仅 AIHUB 配置完整时为 true', () => {
    expect(
      resolveFeatures(
        { AIHUB_ENABLED: 'true' },
        () => disabledConfig,
        () => okAihub,
        () => okKg,
      ),
    ).toEqual({ 'intellect-auth': false, aihub: true, kg: false });
  });

  it('kg 独立于统一认证与 aihub：仅 ONTOWEB_KG 配置完整时为 true', () => {
    expect(
      resolveFeatures(
        { ONTOWEB_KG_ENABLED: 'true' },
        () => disabledConfig,
        () => disabledAihub,
        () => okKg,
      ),
    ).toEqual({ 'intellect-auth': false, aihub: false, kg: true });
  });

  it('kg 配置完整但开关未开启时不生效（fail-closed）', () => {
    expect(
      resolveFeatures(
        { ONTOWEB_KG_BASE_URL: 'http://ontoweb.test:8089' },
        () => okConfig,
        () => okAihub,
        () => okKg,
      ),
    ).toEqual({ 'intellect-auth': false, aihub: false, kg: false });
  });
});
