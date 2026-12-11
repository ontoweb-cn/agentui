// unified-app-access §2.6:「系统服务」页面组件测试。
// 覆盖:列表渲染、启用、停用、URL 校验、audience 必填、只读。

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockFetchSystemServices = jest.fn();
const mockUpdateSystemService = jest.fn();
const mockEnableSystemService = jest.fn();
const mockDisableSystemService = jest.fn();
const mockCheckSystemService = jest.fn();

jest.mock('@/services/system-services', () => ({
  SYSTEM_SERVICE_IDS: [
    'team',
    'kb-app',
    'rag',
    'dsl',
    'mem',
    'aistack',
    'aidevops',
  ],
  SYSTEM_SERVICE_AUTH_MODES: ['uid_assertion', 'casdoor_oidc', 'service_token'],
  fetchSystemServices: () => mockFetchSystemServices(),
  updateSystemService: (id: string, payload: unknown) =>
    mockUpdateSystemService(id, payload),
  enableSystemService: (id: string) => mockEnableSystemService(id),
  disableSystemService: (id: string) => mockDisableSystemService(id),
  checkSystemService: (id: string) => mockCheckSystemService(id),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// 配置中心 P0:页面新增 use-feature-flags 依赖(运行时状态段);
// 该 hook 链路会拖入 i18n 初始化,单测中直接桩掉。
const mockUseFeatureFlags = jest.fn();
jest.mock('@/hooks/use-feature-flags', () => ({
  FeaturesQueryKey: 'bff-features',
  useFeatureFlags: () =>
    mockUseFeatureFlags() ?? {
      features: undefined,
      isLoading: false,
      error: undefined,
      refetch: jest.fn(),
    },
}));

import type { SystemService } from '@/services/system-services';
import SystemServicesPage from '../pages/system-services';

function buildService(
  id: SystemService['id'],
  overrides: Partial<SystemService> = {},
): SystemService {
  return {
    id,
    enabled: false,
    baseUrl: '',
    authMode: 'uid_assertion',
    audience: '',
    timeoutMs: 30000,
    secretEnv: '',
    secretConfigured: false,
    updatedAt: '',
    revision: 0,
    health: {
      status: 'unknown',
      checkedAt: null,
      latencyMs: null,
      message: null,
    },
    ...overrides,
  };
}

function buildList(
  canWrite: boolean,
  overrides: Partial<SystemService>[] = [],
) {
  const ids: SystemService['id'][] = [
    'team',
    'kb-app',
    'rag',
    'dsl',
    'mem',
    'aistack',
    'aidevops',
  ];
  return {
    canWrite,
    role: canWrite ? 'admin' : 'viewer',
    services: ids.map((id, index) => buildService(id, overrides[index] ?? {})),
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SystemServicesPage />
    </QueryClientProvider>,
  );
}

describe('SystemServicesPage', () => {
  beforeAll(() => {
    const resizeObserver = {
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn(),
    };
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver =
      resizeObserver;
    Element.prototype.scrollIntoView = jest.fn();
  });

  beforeEach(() => {
    mockFetchSystemServices.mockReset();
    mockUpdateSystemService.mockReset();
    mockEnableSystemService.mockReset();
    mockDisableSystemService.mockReset();
    mockCheckSystemService.mockReset();
  });

  it('lists all seven services with their parameters', async () => {
    mockFetchSystemServices.mockResolvedValue(
      buildList(true, [
        {
          baseUrl: 'https://team.example',
          audience: 'team',
          authMode: 'casdoor_oidc',
          updatedAt: '2026-12-06T00:00:00Z',
        },
      ]),
    );

    renderPage();

    expect(
      await screen.findByTestId('system-services-page'),
    ).toBeInTheDocument();
    for (const id of [
      'team',
      'kb-app',
      'rag',
      'dsl',
      'mem',
      'aistack',
      'aidevops',
    ]) {
      expect(
        screen.getByTestId(`system-service-card-${id}`),
      ).toBeInTheDocument();
    }
    expect(
      screen.getByTestId('system-service-summary-base-url-team'),
    ).toHaveTextContent('https://team.example');
    expect(
      screen.getByTestId('system-service-summary-auth-mode-team'),
    ).toHaveTextContent('applications.services.authModes.casdoor_oidc');
    expect(
      screen.getByTestId('system-service-summary-audience-team'),
    ).toHaveTextContent('team');
    expect(
      screen.getByTestId('system-service-summary-updated-at-team'),
    ).toHaveTextContent('2026-12-06T00:00:00Z');
    // 密钥只显示配置状态
    expect(
      screen.getByTestId('system-service-summary-secret-team'),
    ).toHaveTextContent('applications.services.secretNotConfigured');
  });

  it('enables a configured service', async () => {
    mockFetchSystemServices.mockResolvedValue(
      buildList(true, [
        {
          baseUrl: 'https://team.example',
          audience: 'team',
        },
      ]),
    );
    mockUpdateSystemService.mockResolvedValue(
      buildService('team', {
        baseUrl: 'https://team.example',
        audience: 'team',
      }),
    );
    mockEnableSystemService.mockResolvedValue(
      buildService('team', {
        enabled: true,
        baseUrl: 'https://team.example',
        audience: 'team',
      }),
    );

    renderPage();

    const toggle = await screen.findByTestId('system-service-switch-team');
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(mockUpdateSystemService).toHaveBeenCalledWith('team', {
        baseUrl: 'https://team.example',
        authMode: 'uid_assertion',
        audience: 'team',
        timeoutMs: 30000,
        secretEnv: '',
        revision: 0,
      });
      expect(mockEnableSystemService).toHaveBeenCalledWith('team');
    });
  });

  it('disables an enabled service', async () => {
    mockFetchSystemServices.mockResolvedValue(
      buildList(true, [
        {
          enabled: true,
          baseUrl: 'https://team.example',
          audience: 'team',
        },
      ]),
    );
    mockDisableSystemService.mockResolvedValue(
      buildService('team', {
        baseUrl: 'https://team.example',
        audience: 'team',
      }),
    );

    renderPage();

    const toggle = await screen.findByTestId('system-service-switch-team');
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(mockDisableSystemService).toHaveBeenCalledWith('team');
    });
    expect(mockEnableSystemService).not.toHaveBeenCalled();
  });

  it('rejects an invalid base url when saving', async () => {
    mockFetchSystemServices.mockResolvedValue(buildList(true));

    renderPage();

    fireEvent.click(await screen.findByTestId('system-service-switch-dsl'));

    const baseUrl = (await screen.findByTestId(
      'system-service-base-url-dsl',
    )) as HTMLInputElement;
    fireEvent.change(baseUrl, { target: { value: 'ftp://dsl.example' } });
    fireEvent.change(screen.getByTestId('system-service-audience-dsl'), {
      target: { value: 'dsl' },
    });
    fireEvent.click(screen.getByTestId('system-service-save-dsl'));

    await waitFor(() => {
      expect(screen.getByTestId('system-service-error-dsl')).toHaveTextContent(
        'applications.services.error.invalidUrl',
      );
    });
    expect(mockUpdateSystemService).not.toHaveBeenCalled();
  });

  it('requires a non-empty audience when saving', async () => {
    mockFetchSystemServices.mockResolvedValue(buildList(true));

    renderPage();

    fireEvent.click(await screen.findByTestId('system-service-switch-rag'));
    fireEvent.change(screen.getByTestId('system-service-base-url-rag'), {
      target: { value: 'https://rag.example' },
    });
    fireEvent.change(screen.getByTestId('system-service-audience-rag'), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByTestId('system-service-save-rag'));

    await waitFor(() => {
      expect(screen.getByTestId('system-service-error-rag')).toHaveTextContent(
        'applications.services.error.audienceRequired',
      );
    });
    expect(mockUpdateSystemService).not.toHaveBeenCalled();
  });

  it('is read-only for ordinary members', async () => {
    mockFetchSystemServices.mockResolvedValue(buildList(false));

    renderPage();

    expect(
      await screen.findByTestId('system-services-readonly'),
    ).toBeInTheDocument();
    const toggle = screen.getByTestId('system-service-switch-team');
    expect(toggle).toBeDisabled();
    expect(
      screen.queryByTestId('system-service-form-team'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('system-service-save-team'),
    ).not.toBeInTheDocument();
  });
});
