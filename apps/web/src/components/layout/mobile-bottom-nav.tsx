import { NavLink } from 'react-router-dom';
import { FolderKanban, Inbox, LayoutDashboard, Menu, UserPlus } from 'lucide-react';
import { useCan } from '@/lib/permissions';
import { cn } from '@/lib/utils';

export function MobileBottomNav({ onOpenMenu }: { onOpenMenu: () => void }) {
  const can = useCan();

  const items = [
    { to: '/', label: 'Home', icon: LayoutDashboard, exact: true },
    ...(can('leads:read') ? [{ to: '/leads', label: 'Leads', icon: UserPlus }] : []),
    ...(can('projects:read') ? [{ to: '/projects', label: 'Projects', icon: FolderKanban }] : []),
    ...(can('comms:read') ? [{ to: '/inbox', label: 'Inbox', icon: Inbox }] : []),
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-40 flex h-16 items-center justify-around border-t bg-card/95 px-2 backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.exact}
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors',
              isActive
                ? 'text-primary'
                : 'text-muted-foreground hover:text-foreground'
            )
          }
        >
          <item.icon className="h-5 w-5" />
          <span>{item.label}</span>
        </NavLink>
      ))}

      <button
        type="button"
        onClick={onOpenMenu}
        className="flex flex-col items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground active:scale-95"
        aria-label="Open full menu"
      >
        <Menu className="h-5 w-5" />
        <span>Menu</span>
      </button>
    </nav>
  );
}
