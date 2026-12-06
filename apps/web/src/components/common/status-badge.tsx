import { Badge, type BadgeProps } from '@/components/ui/badge';
import { humanize } from '@/lib/format';

type Variant = NonNullable<BadgeProps['variant']>;

const MAP: Record<string, Variant> = {
  // lead
  new: 'default',
  contacted: 'secondary',
  qualified: 'default',
  proposal_sent: 'warning',
  negotiation: 'warning',
  won: 'success',
  lost: 'destructive',
  // client
  prospect: 'secondary',
  onboarding: 'warning',
  active: 'success',
  paused: 'secondary',
  churned: 'destructive',
  // project
  planning: 'secondary',
  in_progress: 'default',
  on_hold: 'warning',
  in_review: 'warning',
  completed: 'success',
  cancelled: 'destructive',
  // task
  todo: 'secondary',
  blocked: 'destructive',
  done: 'success',
  // invoice
  draft: 'secondary',
  sent: 'default',
  partially_paid: 'warning',
  paid: 'success',
  overdue: 'destructive',
  void: 'secondary',
  // priority
  low: 'secondary',
  medium: 'default',
  high: 'warning',
  urgent: 'destructive',
  // approvals
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
};

export function StatusBadge({ value, className }: { value: string | null | undefined; className?: string }) {
  if (!value) return null;
  return (
    <Badge variant={MAP[value] ?? 'secondary'} className={className}>
      {humanize(value)}
    </Badge>
  );
}
