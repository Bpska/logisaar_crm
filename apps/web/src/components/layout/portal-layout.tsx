import { NavLink, Outlet } from 'react-router-dom';
import { Brand } from './brand';
import { ThemeToggle } from './theme-toggle';
import { UserMenu } from './user-menu';
import { cn, hexToHslTriple } from '@/lib/utils';
import { ErrorBoundary } from '@/components/common/error-boundary';
import { usePortalMe } from '@/features/portal/api';

const LINKS = [
  { to: '/portal', label: 'Projects', end: true },
  { to: '/portal/approvals', label: 'Approvals' },
  { to: '/portal/files', label: 'Files' },
  { to: '/portal/invoices', label: 'Invoices' },
  { to: '/portal/reports', label: 'Reports' },
];

export function PortalLayout() {
  const { data: me } = usePortalMe();
  const org = me?.organization;
  return (
    <div className="min-h-screen bg-background" style={org ? ({ '--primary': hexToHslTriple(org.primaryColor) } as React.CSSProperties) : undefined}>
      <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-4">
          {org?.logoUrl ? (
            <img src={org.logoUrl} alt={org.name} className="h-7 w-7 rounded object-contain" onError={(e) => (e.currentTarget.style.display = 'none')} />
          ) : (
            <Brand />
          )}
          <span className="hidden rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary sm:inline">Client portal</span>
          <div className="flex-1" />
          <ThemeToggle />
          <UserMenu portal />
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4" aria-label="Portal">
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                cn('border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground', isActive && 'border-primary text-foreground')
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl p-4 md:p-6">
        <ErrorBoundary>
          <Outlet />
        </ErrorBoundary>
      </main>
    </div>
  );
}
