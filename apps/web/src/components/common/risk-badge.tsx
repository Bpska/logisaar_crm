import { Badge, type BadgeProps } from '@/components/ui/badge';
import type { RiskLevel } from '@/types';

type Variant = NonNullable<BadgeProps['variant']>;

/** Pure: which badge variant a project risk level renders as. */
export function riskBadgeVariant(level: RiskLevel | null | undefined): Variant {
  switch (level) {
    case 'high':
      return 'destructive';
    case 'medium':
      return 'warning';
    case 'low':
      return 'secondary';
    default:
      return 'success';
  }
}

/** Pure: the label shown on the risk badge. */
export function riskBadgeLabel(level: RiskLevel | null | undefined): string {
  if (!level || level === 'none') return 'On track';
  return `${level.charAt(0).toUpperCase()}${level.slice(1)} risk`;
}

export function RiskBadge({ level, className }: { level: RiskLevel | null | undefined; className?: string }) {
  return (
    <Badge variant={riskBadgeVariant(level)} className={className}>
      {riskBadgeLabel(level)}
    </Badge>
  );
}
