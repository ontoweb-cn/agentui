import { act, renderHook } from '@testing-library/react';

const mockUpdateProfile = jest.fn();
const mockChangeLanguageAsync = jest.fn();

jest.mock('../use-user-setting-request', () => ({
  useUpdateProfile: () => ({
    updateProfile: mockUpdateProfile,
    loading: false,
    data: undefined,
  }),
}));

jest.mock('@/locales/config', () => ({
  changeLanguageAsync: (...args: unknown[]) => mockChangeLanguageAsync(...args),
}));

import { useChangeLanguage } from '../logic-hooks';

describe('useChangeLanguage (QA-KBP-07)', () => {
  beforeEach(() => {
    mockUpdateProfile.mockReset();
    mockUpdateProfile.mockResolvedValue(0);
    mockChangeLanguageAsync.mockReset();
  });

  it('writes the language through the BFF profile hook and switches i18n', async () => {
    const { result } = renderHook(() => useChangeLanguage());
    await act(async () => {
      result.current('zh');
    });
    expect(mockChangeLanguageAsync).toHaveBeenCalledWith('zh');
    expect(mockUpdateProfile).toHaveBeenCalledWith({ language: 'zh' });
  });

  it('swallows request rejections (toast handled by the request layer)', async () => {
    mockUpdateProfile.mockRejectedValueOnce(new Error('network'));
    const { result } = renderHook(() => useChangeLanguage());
    await act(async () => {
      result.current('en');
    });
    expect(mockUpdateProfile).toHaveBeenCalledWith({ language: 'en' });
  });
});
