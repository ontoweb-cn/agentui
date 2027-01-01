/**
 * Phase 2 U11: legacy admin/team paths redirect to the UID portal with a notice.
 */
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import PortalMigrated from '../migrated';

function renderMigrated(to: string) {
  return render(
    <MemoryRouter initialEntries={['/legacy']}>
      <Routes>
        <Route path="/legacy" element={<PortalMigrated to={to} />} />
        <Route path={to.split('?')[0]} element={<div>PORTAL_TARGET</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('PortalMigrated', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders the notice and redirects to the portal after the delay', () => {
    renderMigrated('/uid/org');
    expect(screen.getByTestId('portal-migrated-notice')).toBeInTheDocument();
    expect(screen.getByText(/UID 门户|UID portal/)).toBeInTheDocument();
    act(() => {
      jest.advanceTimersByTime(1600);
    });
    expect(screen.getByText('PORTAL_TARGET')).toBeInTheDocument();
  });

  it('redirects immediately when the button is clicked', () => {
    renderMigrated('/uid/org');
    act(() => {
      screen.getByTestId('portal-migrated-go').click();
    });
    expect(screen.getByText('PORTAL_TARGET')).toBeInTheDocument();
  });
});
