import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { Permission } from '@logisaar/shared-types';
import { fetchMe } from '@/features/auth/api';
import { hasPermission } from '@/lib/permissions';
import { isPortalUser, useAuthStore } from '@/stores/auth';

/** Requires a session. Refreshes the user profile + permissions once per mount. */
export function RequireAuth() {
  const token = useAuthStore((s) => s.accessToken);
  const location = useLocation();

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetchMe()
      .then((u) => !cancelled && useAuthStore.getState().setUser(u))
      .catch(() => {
        /* a 401 triggers refresh/logout inside the api client */
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!token) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

/** Staff area: client-role users are sent to the portal. */
export function StaffOnly() {
  const user = useAuthStore((s) => s.user);
  if (isPortalUser(user)) return <Navigate to="/portal" replace />;
  return <Outlet />;
}

/** Portal area: only client-role users. */
export function PortalOnly() {
  const user = useAuthStore((s) => s.user);
  if (user && !isPortalUser(user)) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function Forbidden() {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-center">
      <h2 className="text-xl font-semibold">Access denied</h2>
      <p className="text-sm text-muted-foreground">You don't have permission to view this page.</p>
    </div>
  );
}

export function RequirePermission({ permission }: { permission: Permission | Permission[] }) {
  const user = useAuthStore((s) => s.user);
  if (!hasPermission(user, permission)) return <Forbidden />;
  return <Outlet />;
}
