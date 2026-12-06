import { describe, expect, it } from 'vitest';

import {
  isCrossAppCode,
  isOrgCode,
  isPrincipalUuid,
  validateCrossAppIds,
} from './cross-app-id';

const PRINCIPAL = '0193fa10-7c2e-7c3a-9f10-2b7c9d1e4a55';

describe('cross-app ID contract', () => {
  it('accepts a complete valid payload', () => {
    expect(
      validateCrossAppIds({
        orgCode: 'wust',
        unitId: 'AI-LAB',
        projectId: 'PROJ-X',
        principalUuid: PRINCIPAL,
        localId: 'local-1',
      }),
    ).toEqual([]);
  });

  it('keeps exact case: ai-lab is not AI-LAB', () => {
    expect(isCrossAppCode('AI-LAB')).toBe(true);
    expect(isCrossAppCode('ai-lab')).toBe(false);
    expect(isOrgCode('wust')).toBe(true);
    expect(isOrgCode('WUST')).toBe(false);
  });

  it('rejects invalid org, codes and principal', () => {
    expect(
      validateCrossAppIds({
        orgCode: 'WUST',
        unitId: 'ai-lab',
        projectId: 'proj x',
        principalUuid: 'not-a-uuid',
      }),
    ).toHaveLength(4);
  });

  it('allows omitted unit/project but rejects empty strings', () => {
    expect(
      validateCrossAppIds({ orgCode: 'wust', principalUuid: PRINCIPAL }),
    ).toEqual([]);
    expect(
      validateCrossAppIds({
        orgCode: 'wust',
        unitId: '',
        principalUuid: PRINCIPAL,
      }),
    ).toContain('unitId 必须匹配 ^[A-Z0-9][A-Z0-9_-]{0,31}$');
  });

  it('validates UUID shape only (v4 and v7 both pass)', () => {
    expect(isPrincipalUuid(PRINCIPAL)).toBe(true);
    expect(isPrincipalUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(isPrincipalUuid(PRINCIPAL.toUpperCase())).toBe(false);
  });
});
