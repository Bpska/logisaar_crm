import { Bell, LogOut, Settings } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { UserAvatar } from '@/components/common/user-avatar';
import { logoutRequest } from '@/features/auth/api';
import { humanize } from '@/lib/format';
import { useAuthStore } from '@/stores/auth';

export function UserMenu({ portal }: { portal?: boolean }) {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  if (!user) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-9 gap-2 px-1.5" aria-label="User menu">
          <UserAvatar user={user} />
          <span className="hidden text-sm font-medium md:inline">{user.firstName}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <div className="truncate">
            {user.firstName} {user.lastName}
          </div>
          <div className="truncate text-xs font-normal text-muted-foreground">{user.email}</div>
          <div className="text-xs font-normal text-muted-foreground">{humanize(user.role)}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {!portal && (
          <DropdownMenuItem onClick={() => navigate('/settings')}>
            <Settings /> Settings
          </DropdownMenuItem>
        )}
        {!portal && (
          <DropdownMenuItem onClick={() => navigate('/settings/notifications')}>
            <Bell /> Notification preferences
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={async () => {
            await logoutRequest();
            navigate('/login', { replace: true });
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
