import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { Can, hasPermission } from './permissions';
import { useAuthStore } from '@/stores/auth';

const base = { id: '1', email: 'a@b.co', firstName: 'A', lastName: 'B', organizationId: 'o', role: 'member' as const };

describe('hasPermission', () => {
  it('checks single, any and all', () => {
    const user = { permissions: ['leads:read', 'leads:write'] as const };
    const u = { permissions: [...user.permissions] };
    expect(hasPermission(u, 'leads:read')).toBe(true);
    expect(hasPermission(u, 'leads:delete')).toBe(false);
    expect(hasPermission(u, ['leads:delete', 'leads:write'])).toBe(true);
    expect(hasPermission(u, ['leads:delete', 'leads:write'], 'all')).toBe(false);
    expect(hasPermission(u, ['leads:read', 'leads:write'], 'all')).toBe(true);
  });

  it('denies when there is no user, allows when no permission is required', () => {
    expect(hasPermission(null, 'leads:read')).toBe(false);
    expect(hasPermission(null, undefined)).toBe(true);
    expect(hasPermission(null, [])).toBe(true);
  });
});

describe('<Can>', () => {
  beforeEach(() => useAuthStore.getState().logout());

  it('renders children only when permitted, otherwise the fallback', () => {
    useAuthStore.getState().setSession({ accessToken: 't', refreshToken: 'r' }, { ...base, permissions: ['invoices:read'] });
    render(
      <>
        <Can permission="invoices:read">
          <span>can-read</span>
        </Can>
        <Can permission="invoices:write" fallback={<span>no-write</span>}>
          <span>can-write</span>
        </Can>
      </>,
    );
    expect(screen.getByText('can-read')).toBeInTheDocument();
    expect(screen.getByText('no-write')).toBeInTheDocument();
    expect(screen.queryByText('can-write')).not.toBeInTheDocument();
  });
});
