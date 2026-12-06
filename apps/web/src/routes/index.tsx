import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { AppShell } from '@/components/layout/app-shell';
import { PortalLayout } from '@/components/layout/portal-layout';
import { Skeleton } from '@/components/ui/skeleton';
import { PortalOnly, RequireAuth, RequirePermission, StaffOnly } from './guards';
import InvoiceDetailPage from '@/features/invoices/invoice-detail-page';

const lazyPage = (factory: () => Promise<{ default: React.ComponentType }>) => {
  const C = lazy(factory);
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <C />
    </Suspense>
  );
};

const lazyNamed = <K extends string>(factory: () => Promise<Record<K, React.ComponentType>>, name: K) => lazyPage(() => factory().then((m) => ({ default: m[name] })));

export const routes: RouteObject[] = [
  { path: '/login', element: lazyPage(() => import('@/features/auth/login-page')) },
  // Public, unauthenticated: no login, no app shell. The token itself is the credential.
  { path: '/onboarding/:token', element: lazyPage(() => import('@/features/onboarding/public-onboarding-page')) },
  { path: '/p/:token', element: lazyPage(() => import('@/features/proposals/public-proposal-page')) },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <StaffOnly />,
        children: [
          {
            element: <AppShell />,
            children: [
              { index: true, element: lazyPage(() => import('@/features/reports/dashboard-page')) },
              {
                element: <RequirePermission permission="leads:read" />,
                children: [
                  { path: 'leads', element: lazyPage(() => import('@/features/leads/leads-page')) },
                  { path: 'leads/:id', element: lazyPage(() => import('@/features/leads/lead-detail-page')) },
                ],
              },
              {
                element: <RequirePermission permission="clients:read" />,
                children: [
                  { path: 'clients', element: lazyPage(() => import('@/features/clients/clients-page')) },
                  { path: 'clients/:id', element: lazyPage(() => import('@/features/clients/client-detail-page')) },
                ],
              },
              { element: <RequirePermission permission="deals:read" />, children: [{ path: 'deals', element: lazyPage(() => import('@/features/deals/deals-page')) }] },
              {
                element: <RequirePermission permission="proposals:read" />,
                children: [
                  { path: 'proposals', element: lazyPage(() => import('@/features/proposals/proposals-page')) },
                  { path: 'proposals/new', element: lazyPage(() => import('@/features/proposals/proposal-builder-page')) },
                  { path: 'proposals/:id', element: lazyPage(() => import('@/features/proposals/proposal-detail-page')) },
                  { path: 'proposals/:id/edit', element: lazyPage(() => import('@/features/proposals/proposal-builder-page')) },
                ],
              },
              {
                element: <RequirePermission permission="projects:read" />,
                children: [
                  { path: 'projects', element: lazyPage(() => import('@/features/projects/projects-page')) },
                  { path: 'projects/:id', element: lazyPage(() => import('@/features/projects/project-detail-page')) },
                ],
              },
              { element: <RequirePermission permission="tasks:read" />, children: [{ path: 'tasks', element: lazyPage(() => import('@/features/tasks/tasks-page')) }] },
              { element: <RequirePermission permission="comms:read" />, children: [{ path: 'inbox', element: lazyPage(() => import('@/features/comms/inbox-page')) }] },
              { element: <RequirePermission permission="comms:read" />, children: [{ path: 'email-sequences', element: lazyPage(() => import('@/features/email-sequences/email-sequences-page')) }] },
              {
                element: <RequirePermission permission="invoices:read" />,
                children: [
                  { path: 'invoices', element: lazyPage(() => import('@/features/invoices/invoices-page')) },
                  { path: 'invoices/ageing', element: lazyPage(() => import('@/features/invoices/ageing-report-page')) },
                  { path: 'invoices/:id', element: <InvoiceDetailPage /> },
                ],
              },
              {
                element: <RequirePermission permission="reports:read" />,
                children: [
                  {
                    path: 'reports',
                    element: lazyPage(() => import('@/features/reports/reports-hub-layout')),
                    children: [
                      { index: true, element: lazyPage(() => import('@/features/reports/reports-page')) },
                      { path: 'sales-funnel', element: lazyPage(() => import('@/features/reports/analytics/sales-funnel-page')) },
                      { path: 'lead-source-roi', element: lazyPage(() => import('@/features/reports/analytics/lead-source-roi-page')) },
                      { path: 'revenue-by-service', element: lazyPage(() => import('@/features/reports/analytics/revenue-by-service-page')) },
                      { path: 'utilization', element: lazyPage(() => import('@/features/reports/analytics/utilization-page')) },
                      { path: 'project-profitability', element: lazyPage(() => import('@/features/reports/analytics/project-profitability-page')) },
                      { path: 'client-ltv', element: lazyPage(() => import('@/features/reports/analytics/client-ltv-page')) },
                      { path: 'retention', element: lazyPage(() => import('@/features/reports/analytics/retention-page')) },
                      { path: 'sla', element: lazyPage(() => import('@/features/reports/analytics/sla-page')) },
                      { path: 'custom', element: lazyPage(() => import('@/features/reports/custom-report-builder-page')) },
                      { path: 'scheduled', element: lazyPage(() => import('@/features/reports/scheduled-reports-page')) },
                    ],
                  },
                ],
              },
              {
                element: <RequirePermission permission="automations:read" />,
                children: [
                  { path: 'automations', element: lazyPage(() => import('@/features/automations/automations-page')) },
                  { path: 'automations/new', element: lazyPage(() => import('@/features/automations/automation-builder-page')) },
                  { path: 'automations/:id', element: lazyPage(() => import('@/features/automations/automation-builder-page')) },
                ],
              },
              { path: 'settings', element: lazyPage(() => import('@/features/settings/settings-page')) },
              { path: 'settings/notifications', element: lazyPage(() => import('@/features/notifications/notification-preferences-page')) },
            ],
          },
        ],
      },
      {
        path: 'portal',
        element: <PortalOnly />,
        children: [
          {
            element: <PortalLayout />,
            children: [
              { index: true, element: lazyNamed(() => import('@/features/portal/portal-pages'), 'PortalProjectsPage') },
              { path: 'approvals', element: lazyNamed(() => import('@/features/portal/portal-pages'), 'PortalApprovalsPage') },
              { path: 'files', element: lazyNamed(() => import('@/features/portal/portal-pages'), 'PortalFilesPage') },
              { path: 'invoices', element: lazyNamed(() => import('@/features/portal/portal-pages'), 'PortalInvoicesPage') },
              { path: 'invoices/:id', element: <InvoiceDetailPage /> },
              { path: 'reports', element: lazyNamed(() => import('@/features/portal/portal-pages'), 'PortalSeoReportsPage') },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
];

export const router = createBrowserRouter(routes);
