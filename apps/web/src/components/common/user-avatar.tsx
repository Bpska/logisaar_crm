import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { initials } from '@/lib/format';

export function UserAvatar({ user, className }: { user?: { firstName: string; lastName?: string | null } | null; className?: string }) {
  return (
    <Avatar className={className}>
      <AvatarFallback>{initials(user)}</AvatarFallback>
    </Avatar>
  );
}
