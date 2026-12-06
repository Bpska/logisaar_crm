import { NavLink, Outlet, useLocation } from 'react-router-dom';
import type { Permission } from '@logisaar/shared-types';
import { useCan } from '@/lib/permissions';
import { cn } from '@/lib/utils';

interface HubTab {
  to: string;
  label: string;
  permission?: Permission;
  /** Keep the shared ?from=&to= range when switching to this tab. */
  ranged?: boolean;
}

export const REPORT_TABS: HubTab[] = [
  { to: '/reports', label: 'Overview' },
  { to: '/reports/sales-funnel', label: 'Sales funnel', ranged: true },
  { to: '/reports/lead-source-roi', label: 'Lead source ROI', ranged: true },
  { to: '/reports/revenue-by-service', label: 'Revenue by service', ranged: true },
  { to: '/reports/utilization', label: 'Team utilization', ranged: true },
  { to: '/reports/project-profitability', label: 'Project profitability', ranged: true },
  { to: '/reports/client-ltv', label: 'Client LTV', ranged: true },
  { to: '/reports/retention', label: 'Retention', ranged: true },
  { to: '/reports/sla', label: 'SLA', ranged: true },
  { to: '/reports/custom', label: 'Custom builder' },
  { to: '/reports/scheduled', label: 'Scheduled' },
];

/** Tab strip shared by every /reports/* page (Overview is the original reports page, unchanged). */
export default function ReportsHubLayout() {
  const can = useCan();
  const { search } = useLocation();
  const sp = new URLSearchParams(search);
  const range = new URLSearchParams();
  for (const k of ['from', 'to']) {
    const v = sp.get(k);
    if (v) range.set(k, v);
  }
  const rangeSearch = range.toString() ? `?${range.toString()}` : '';

  return (
    <div className="space-y-6">
      <nav aria-label="Reports" className="-mx-1 overflow-x-auto border-b">
        <ul className="flex min-w-max gap-1 px-1">
          {REPORT_TABS.filter((t) => !t.permission || can(t.permission)).map((t) => (
            <li key={t.to}>
              <NavLink
                to={{ pathname: t.to, search: t.ranged ? rangeSearch : '' }}
                end
                className={({ isActive }) =>
                  cn(
                    '-mb-px inline-block whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                    isActive ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                  )
                }
              >
                {t.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  );
}
