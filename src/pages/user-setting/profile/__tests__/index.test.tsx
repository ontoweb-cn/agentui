import translationZh from '@/locales/zh';
import { fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import ProfilePage from '../index';

const mockSaveSetting = jest.fn();
let mockUserInfo: Record<string, unknown> = {};
let mockAuthModeConfig: {
  authMode: string;
  postLoginPath: string;
  sso: { enabled: boolean; autoRedirect: boolean; defaultProvider: string };
  loading: boolean;
} = {
  authMode: 'intellect-enterprise',
  postLoginPath: '/',
  sso: { enabled: true, autoRedirect: true, defaultProvider: 'wust-sso' },
  loading: false,
};

jest.mock('@/hooks/use-user-setting-request', () => ({
  useFetchUserInfo: () => ({ data: mockUserInfo, loading: false }),
  useUpdateProfile: () => ({
    updateProfile: mockSaveSetting,
    loading: false,
    data: undefined,
  }),
}));

jest.mock('@/hooks/use-login-request', () => ({
  useAuthMode: () => mockAuthModeConfig,
}));

jest.mock('@/components/spotlight', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/components/avatar-upload', () => ({
  AvatarUpload: () => <div data-testid="avatar-upload" />,
}));

beforeAll(() => {
  i18n.addResourceBundle(
    'zh',
    'translation',
    translationZh.translation,
    true,
    true,
  );
});

beforeEach(async () => {
  await i18n.changeLanguage('zh');
  mockSaveSetting.mockReset();
  mockSaveSetting.mockResolvedValue(0);
  mockAuthModeConfig = {
    authMode: 'intellect-enterprise',
    postLoginPath: '/',
    sso: { enabled: true, autoRedirect: true, defaultProvider: 'wust-sso' },
    loading: false,
  };
  mockUserInfo = {
    nickname: '顾进广',
    display_name: '顾进广',
    avatar: '',
    timezone: 'Asia/Shanghai',
    email: 'simon@ontoweb.wust.edu.cn',
  };
});

afterAll(async () => {
  await i18n.changeLanguage('en');
});

describe('ProfilePage', () => {
  it('renders merged profile fields with consistent display box sizing', () => {
    render(<ProfilePage />);
    const usernameBox = screen.getByText('顾进广');
    expect(usernameBox).toHaveClass('flex-1');
    expect(usernameBox).toHaveClass('min-w-0');
    expect(usernameBox).toHaveClass('min-h-[34px]');
    expect(screen.getByText('GMT+08:00 Asia/Shanghai')).toBeInTheDocument();
    expect(screen.getByText('simon@ontoweb.wust.edu.cn')).toBeInTheDocument();
  });

  it('hides username/password edit in enterprise SSO mode and shows managed hints', () => {
    render(<ProfilePage />);
    expect(screen.getByText('用户名由统一身份认证管理')).toBeInTheDocument();
    expect(
      screen.getByText(
        '当前通过统一身份认证登录，密码由统一身份认证服务管理。',
      ),
    ).toBeInTheDocument();
    // Only the timezone row keeps an edit button in enterprise mode.
    expect(screen.getAllByRole('button', { name: '编辑' })).toHaveLength(1);
  });

  it('uses localized timezone dialog title in enterprise mode (zh)', () => {
    render(<ProfilePage />);
    fireEvent.click(screen.getAllByRole('button', { name: '编辑' })[0]);
    expect(screen.getByText('编辑时区')).toBeInTheDocument();
  });

  it('keeps username/timezone/password editors in community mode with localized titles', () => {
    mockAuthModeConfig = {
      authMode: 'intellect-community',
      postLoginPath: '/',
      sso: { enabled: false, autoRedirect: false, defaultProvider: '' },
      loading: false,
    };
    render(<ProfilePage />);
    expect(
      screen.queryByText('用户名由统一身份认证管理'),
    ).not.toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: '编辑' });
    expect(buttons).toHaveLength(3);

    fireEvent.click(buttons[0]);
    expect(screen.getByText('编辑用户名')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));

    fireEvent.click(screen.getAllByRole('button', { name: '编辑' })[1]);
    expect(screen.getByText('编辑时区')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));

    fireEvent.click(screen.getAllByRole('button', { name: '编辑' })[2]);
    expect(screen.getByText('编辑密码')).toBeInTheDocument();
  });
});
