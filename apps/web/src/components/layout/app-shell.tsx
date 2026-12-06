import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Brand } from './brand';
import { CommandPalette } from './command-palette';
import { MobileBottomNav } from './mobile-bottom-nav';
import { NotificationsBell } from './notifications-bell';
import { ThemeToggle } from './theme-toggle';
import { UserMenu } from './user-menu';
import { NAV_ITEMS } from '@/lib/nav';
import { useCan } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { ErrorBoundary } from '@/components/common/error-boundary';
import { usePersistedState } from '@/lib/use-persisted-state';

function NavList({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const can = useCan();
  return (
    <nav className="flex flex-1 flex-col gap-1 p-3" aria-label="Main">
      {NAV_ITEMS.filter((n) => !n.permission || can(n.permission)).map((item) => {
        const link = (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
                isActive && 'bg-accent text-accent-foreground',
                collapsed && 'justify-center px-2',
              )
            }
          >
            <item.icon className="h-4 w-4 shrink-0" />
            {!collapsed && <span>{item.label}</span>}
            {collapsed && <span className="sr-only">{item.label}</span>}
          </NavLink>
        );
        if (!collapsed) return link;
        return (
          <Tooltip key={item.to} delayDuration={100}>
            <TooltipTrigger asChild>{link}</TooltipTrigger>
            <TooltipContent side="right">{item.label}</TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
}

export function AppShell() {
  const [collapsed, setCollapsed] = usePersistedState('logisaar-sidebar-collapsed', false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <TooltipProvider>
      <div className="flex min-h-screen bg-background">
        <aside
          className={cn('sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-card transition-[width] duration-200 md:flex', collapsed ? 'w-16' : 'w-60')}
        >
          <div className={cn('flex h-14 items-center border-b px-4', collapsed && 'justify-center px-2')}>
            <Brand collapsed={collapsed} />
          </div>
          <NavList collapsed={collapsed} />
          <div className="border-t p-3">
            <Button variant="ghost" size={collapsed ? 'icon' : 'sm'} className="w-full justify-start" onClick={() => setCollapsed(!collapsed)} aria-label="Toggle sidebar">
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              {!collapsed && <span>Collapse</span>}
            </Button>
          </div>
        </aside>

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="p-0">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SheetDescription className="sr-only">Main navigation</SheetDescription>
            <div className="flex h-14 items-center border-b px-4">
              <Brand />
            </div>
            <NavList onNavigate={() => setMobileOpen(false)} />
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur">
            <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu />
            </Button>
            <div className="flex-1">
              <CommandPalette />
            </div>
            <ThemeToggle />
            <NotificationsBell />
            <UserMenu />
          </header>
          <main className="flex-1 p-3 pb-24 md:p-6 md:pb-6">
            <ErrorBoundary>
              <Outlet />
            </ErrorBoundary>
          </main>
          <MobileBottomNav onOpenMenu={() => setMobileOpen(true)} />
        </div>
      </div>
    </TooltipProvider>
  );
}
