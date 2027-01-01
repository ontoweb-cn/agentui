import { act, renderHook } from '@testing-library/react';
import {
  EditType,
  modalTitleKey,
  normalizeTimezoneId,
  useProfile,
} from '../hooks/use-profile';

const mockUpdateProfile = jest.fn();
let mockUserInfo: Record<string, unknown> = {};

jest.mock('@/hooks/use-user-setting-request', () => ({
  useFetchUserInfo: () => ({ data: mockUserInfo, loading: false }),
  useUpdateProfile: () => ({
    updateProfile: mockUpdateProfile,
    loading: false,
    data: undefined,
  }),
}));

describe('normalizeTimezoneId', () => {
  it('parses backend legacy "UTC+8\\tAsia/Shanghai"', () => {
    expect(normalizeTimezoneId('UTC+8\tAsia/Shanghai')).toBe('Asia/Shanghai');
  });

  it('parses the display name "GMT+08:00 Asia/Shanghai"', () => {
    expect(normalizeTimezoneId('GMT+08:00 Asia/Shanghai')).toBe(
      'Asia/Shanghai',
    );
  });

  it('keeps an IANA id as-is', () => {
    expect(normalizeTimezoneId('Asia/Shanghai')).toBe('Asia/Shanghai');
  });

  it('returns empty for unknown values', () => {
    expect(normalizeTimezoneId('not-a-zone')).toBe('');
    expect(normalizeTimezoneId('')).toBe('');
    expect(normalizeTimezoneId(undefined)).toBe('');
  });
});

describe('modalTitleKey', () => {
  it('exposes i18n keys for every edit dialog', () => {
    expect(modalTitleKey[EditType.editName]).toBe('editNameTitle');
    expect(modalTitleKey[EditType.editTimeZone]).toBe('editTimeZoneTitle');
    expect(modalTitleKey[EditType.editPassword]).toBe('editPasswordTitle');
  });
});

describe('useProfile', () => {
  beforeEach(() => {
    mockUpdateProfile.mockReset();
    mockUpdateProfile.mockResolvedValue(0);
    mockUserInfo = {
      nickname: 'Alice',
      display_name: 'Alice',
      avatar: 'data:image/png;base64,OLD',
      timezone: 'UTC+8\tAsia/Shanghai',
      email: 'alice@example.com',
    };
  });

  it('loads profile from the merged /auth/me payload', () => {
    const { result } = renderHook(() => useProfile());
    expect(result.current.profile.userName).toBe('Alice');
    expect(result.current.profile.timeZone).toBe('Asia/Shanghai');
    expect(result.current.profile.avatar).toBe('data:image/png;base64,OLD');
    expect(result.current.profile.email).toBe('alice@example.com');
  });

  it('falls back to display_name when nickname is missing', () => {
    mockUserInfo = {
      display_name: 'Gateway Name',
      timezone: null,
      email: 'alice@example.com',
    };
    const { result } = renderHook(() => useProfile());
    expect(result.current.profile.userName).toBe('Gateway Name');
    expect(result.current.profile.timeZone).not.toBe('');
  });

  it('saves the timezone as an IANA id', async () => {
    const { result } = renderHook(() => useProfile());
    act(() => result.current.handleEditClick(EditType.editTimeZone));
    await act(async () => {
      result.current.handleSave({
        ...result.current.profile,
        timeZone: 'Asia/Shanghai',
      });
    });
    expect(mockUpdateProfile).toHaveBeenCalledWith({
      timezone: 'Asia/Shanghai',
    });
  });

  it('saves the edited username', async () => {
    const { result } = renderHook(() => useProfile());
    act(() => result.current.handleEditClick(EditType.editName));
    await act(async () => {
      result.current.handleSave({
        ...result.current.profile,
        userName: '顾进广',
      });
    });
    expect(mockUpdateProfile).toHaveBeenCalledWith({ nickname: '顾进广' });
    expect(result.current.profile.userName).toBe('顾进广');
  });

  it('saves an uploaded avatar and reverts it when the request fails', async () => {
    const { result } = renderHook(() => useProfile());
    await act(async () => {
      await result.current.handleAvatarUpload('data:image/png;base64,NEW');
    });
    expect(mockUpdateProfile).toHaveBeenCalledWith({
      avatar: 'data:image/png;base64,NEW',
    });
    expect(result.current.profile.avatar).toBe('data:image/png;base64,NEW');

    mockUpdateProfile.mockResolvedValueOnce(1);
    await act(async () => {
      await result.current.handleAvatarUpload('data:image/png;base64,BAD');
    });
    expect(result.current.profile.avatar).toBe('data:image/png;base64,NEW');
  });
});
