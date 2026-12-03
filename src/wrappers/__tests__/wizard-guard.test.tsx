import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type * as WizardService from '@/services/wizard-service';

/**
 * WizardGuard 单测
 *
 * 覆盖 2026-12-03 修复的核心回归：
 *   `/login` 等公开路由此前**不挂** WizardGuard（只挂 AuthWrapper 用的），
 *   导致后端未配置（needsSetup=true）时用户会先看到邮箱登录页而不是安装向导。
 *
 * 现在 `LazyRouteConfig.wizardGuard` 与 `authRequired` 正交：
 *   /login 挂 WizardGuard 但不挂 AuthWrapper。
 *
 * 本文件验证 WizardGuard 自身的两种判定：
 *   1. needsSetup=true  → 重定向到 /wizard
 *   2. needsSetup=false → 渲染 children（登录页正常显示）
 *   3. 查询失败/超时    → 降级放行，不把页面永久卡在 loading
 */

jest.mock('@/services/wizard-service', () => ({
  fetchWizardStatus: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const wizardService = require('@/services/wizard-service') as typeof WizardService;
// 必须在 mock 之后 require，确保拿到被替换的实现
// eslint-disable-next-line @typescript-eslint/no-require-imports
const WizardGuard = require('../wizard-guard').default as typeof import('../wizard-guard').default;

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}</span>;
}

function renderAt(entry: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // 组件内显式设了 retry:1；这里保持默认，避免两处设置打架导致
        // error 状态延迟（曾使「降级放行」用例在 1s 内仍读到 loading）。
        retryDelay: 0,
      },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route
            path="/login"
            element={
              <WizardGuard>
                <div data-testid="login-page" />
                <LocationProbe />
              </WizardGuard>
            }
          />
          <Route path="/wizard" element={<div data-testid="wizard-page"><LocationProbe /></div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('WizardGuard（公开路由 /login）', () => {
  afterEach(() => jest.clearAllMocks());

  it('needsSetup=true 时把 /login 重定向到 /wizard', async () => {
    (wizardService.fetchWizardStatus as jest.Mock).mockResolvedValue({
      data: { needsSetup: true, bootstrapEnabled: true, backendCount: 0 },
    });

    renderAt('/login');

    await waitFor(() => {
      expect(screen.getByTestId('wizard-page')).toBeTruthy();
    });
    expect(screen.queryByTestId('login-page')).toBeNull();
    expect(screen.getByTestId('location').textContent).toBe('/wizard');
  });

  it('needsSetup=false 时正常渲染登录页', async () => {
    (wizardService.fetchWizardStatus as jest.Mock).mockResolvedValue({
      data: { needsSetup: false, bootstrapEnabled: true, backendCount: 1 },
    });

    renderAt('/login');

    await waitFor(() => {
      expect(screen.getByTestId('login-page')).toBeTruthy();
    });
    expect(screen.queryByTestId('wizard-page')).toBeNull();
    expect(screen.getByTestId('location').textContent).toBe('/login');
  });

  it('查询失败时降级放行（不让登录页永久空白）', async () => {
    (wizardService.fetchWizardStatus as jest.Mock).mockRejectedValue(
      new Error('network down'),
    );

    renderAt('/login');

    await waitFor(() => {
      expect(screen.getByTestId('login-page')).toBeTruthy();
    });
    expect(screen.queryByTestId('wizard-page')).toBeNull();
  });

  it('mode=add 时即使 needsSetup=true 也不重定向（主动新增后端）', async () => {
    (wizardService.fetchWizardStatus as jest.Mock).mockResolvedValue({
      data: { needsSetup: true, bootstrapEnabled: true, backendCount: 0 },
    });

    renderAt('/login?mode=add');

    await waitFor(() => {
      expect(screen.getByTestId('login-page')).toBeTruthy();
    });
    expect(screen.getByTestId('location').textContent).toBe('/login');
  });
});
