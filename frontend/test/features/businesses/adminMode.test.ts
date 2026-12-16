import { act, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { adminSearch, isAdminMode, useAdminMode } from '../../../src/features/businesses/adminMode.ts';
import { renderWithRouter } from '../../renderWithRouter.tsx';

// Business-editing spec, "Admin mode": only the `admin` query parameter turns it on.
describe('isAdminMode', () => {
  it('is on with ?admin', () => {
    expect(isAdminMode('?admin')).toBe(true);
  });

  it('is on with ?admin=1, whatever the value', () => {
    expect(isAdminMode('?admin=1')).toBe(true);
  });

  it('is on when admin comes with other parameters', () => {
    expect(isAdminMode('?utm_source=x&admin')).toBe(true);
  });

  it('is off with other parameters only', () => {
    expect(isAdminMode('?administrator=1&q=admin')).toBe(false);
  });

  it('is off with no query string', () => {
    expect(isAdminMode('')).toBe(false);
  });
});

// Business-editing spec, "Admin mode"; edit-hours-on-store-page design D-1: admin mode follows the router's address.
describe('useAdminMode', () => {
  function AdminModeProbe() {
    return createElement('p', null, useAdminMode() ? 'admin' : 'visitor');
  }

  it.each([
    ['/?admin', 'admin'],
    ['/?admin=1', 'admin'],
    ['/store/abc?admin', 'admin'],
    ['/', 'visitor'],
    ['/store/abc', 'visitor'],
    ['/?q=admin', 'visitor'],
  ])('at %s is in %s mode', async (path, mode) => {
    renderWithRouter(createElement(AdminModeProbe), { path });

    expect(await screen.findByText(mode)).toBeInTheDocument();
  });

  it('follows a navigation', async () => {
    const { router } = renderWithRouter(createElement(AdminModeProbe), { path: '/?admin' });
    await screen.findByText('admin');

    await act(() => router.navigate({ href: '/store/abc' }));
    expect(await screen.findByText('visitor')).toBeInTheDocument();

    await act(async () => router.history.back());
    expect(await screen.findByText('admin')).toBeInTheDocument();
  });
});

describe('adminSearch', () => {
  it('keeps the admin parameter in admin mode, and no parameter outside it', () => {
    expect(adminSearch(true)).toEqual({ admin: '' });
    expect(adminSearch(false)).toEqual({});
  });
});
