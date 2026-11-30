import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

import {
  LegacyOntowebRedirect,
  resolveLegacyOntowebTarget,
} from '../legacy-redirect';

describe('resolveLegacyOntowebTarget', () => {
  it('maps the legacy plugin prefix to the built-in module', () => {
    expect(resolveLegacyOntowebTarget('/ontoweb')).toBe('/knowledge/kg');
    expect(resolveLegacyOntowebTarget('/ontoweb/')).toBe('/knowledge/kg');
    expect(resolveLegacyOntowebTarget('/ontoweb/build')).toBe('/knowledge/kg');
  });

  it('ignores look-alike paths', () => {
    expect(resolveLegacyOntowebTarget('/ontowebx')).toBeUndefined();
    expect(resolveLegacyOntowebTarget('/knowledge/kg')).toBeUndefined();
  });
});

function LocationProbe() {
  const location = useLocation();
  return (
    <span data-testid="location">{`${location.pathname}${location.search}`}</span>
  );
}

function renderAt(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/ontoweb" element={<LegacyOntowebRedirect />} />
        <Route path="/ontoweb/*" element={<LegacyOntowebRedirect />} />
        <Route
          path="/knowledge/kg"
          element={
            <>
              <div data-testid="kg-page" />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('LegacyOntowebRedirect', () => {
  it.each(['/ontoweb', '/ontoweb/', '/ontoweb/build'])(
    'redirects %s to the kg module',
    (entry) => {
      renderAt(entry);
      expect(screen.getByTestId('kg-page')).toBeInTheDocument();
    },
  );

  it('preserves the query string', () => {
    renderAt('/ontoweb/build?task=42');
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/knowledge/kg?task=42',
    );
  });
});
