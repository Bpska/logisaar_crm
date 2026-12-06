import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/page-header';
import { NotificationPreferencesPanel } from './notification-preferences-panel';

/** /settings/notifications: the signed-in user's own notification preferences. */
export default function NotificationPreferencesPage() {
  return (
    <div>
      <PageHeader
        title="Notification preferences"
        description={
          <>
            <Link to="/settings" className="text-primary underline-offset-2 hover:underline">
              Settings
            </Link>{' '}
            / Notifications
          </>
        }
      />
      <NotificationPreferencesPanel />
    </div>
  );
}
