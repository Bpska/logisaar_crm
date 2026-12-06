import {
  BarChart3,
  CheckSquare,
  FileSignature,
  FileText,
  FolderKanban,
  Handshake,
  Inbox,
  LayoutDashboard,
  Settings,
  UserPlus,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { Permission } from '@logisaar/shared-types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  permission?: Permission;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/leads', label: 'Leads', icon: UserPlus, permission: 'leads:read' },
  { to: '/clients', label: 'Clients', icon: Users, permission: 'clients:read' },
  { to: '/deals', label: 'Deals', icon: Handshake, permission: 'deals:read' },
  { to: '/proposals', label: 'Proposals', icon: FileSignature, permission: 'proposals:read' },
  { to: '/projects', label: 'Projects', icon: FolderKanban, permission: 'projects:read' },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare, permission: 'tasks:read' },
  { to: '/inbox', label: 'Inbox', icon: Inbox, permission: 'comms:read' },
  { to: '/invoices', label: 'Invoices', icon: FileText, permission: 'invoices:read' },
  { to: '/reports', label: 'Reports', icon: BarChart3, permission: 'reports:read' },
  { to: '/automations', label: 'Automations', icon: Zap, permission: 'automations:read' },
  { to: '/settings', label: 'Settings', icon: Settings },
];

