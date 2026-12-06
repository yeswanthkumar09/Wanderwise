import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notifications.api';

export function NotificationsPage() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchNotifications({ unreadOnly: unreadOnly ? 'true' : 'false' });
      setItems(res.data?.items || []);
      setUnreadCount(res.data?.unreadCount ?? res.meta?.unreadCount ?? 0);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [unreadOnly]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkOne = async (id) => {
    try {
      await markNotificationRead(id);
      await loadNotifications();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to mark notification as read.');
    }
  };

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead();
      await loadNotifications();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to mark all notifications as read.');
    }
  };

  if (loading) return <LoadingState count={3} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Activity Feed
          </p>
          <div className="flex items-center gap-3 mt-1">
            <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary">Notifications</h2>
            <Badge tone={unreadCount > 0 ? 'warning' : 'neutral'}>{unreadCount} unread</Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={unreadOnly ? 'primary' : 'secondary'}
            onClick={() => setUnreadOnly((v) => !v)}
          >
            {unreadOnly ? 'Showing Unread Only' : 'Filter Unread'}
          </Button>
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="secondary"
              leftIcon={<CheckCheck className="h-4 w-4" />}
              onClick={handleMarkAll}
            >
              Mark All Read
            </Button>
          )}
        </div>
      </div>

      {errorMsg && (
        <ErrorState
          title="Notifications error"
          description={errorMsg}
          onRetry={loadNotifications}
        />
      )}

      {items.length === 0 ? (
        <EmptyState
          title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          description="Updates on listing moderation, verification reviews, inquiries, and booking requests appear here."
        />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <Card
              key={n.id}
              radius="md"
              className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                !n.read ? 'border-action-primary/40 bg-surface-elevated' : 'opacity-90'
              }`}
            >
              <div className="flex items-start gap-3">
                <Bell
                  className={`h-4 w-4 shrink-0 mt-1 ${
                    !n.read ? 'text-action-primary' : 'text-ink-secondary'
                  }`}
                />
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-ink-primary">{n.title}</h3>
                    {!n.read && <Badge tone="warning">Unread</Badge>}
                  </div>
                  <p className="text-xs text-ink-secondary">{n.message}</p>
                  <p className="text-[11px] text-ink-secondary">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {n.linkRoute && (
                  <Link to={n.linkRoute}>
                    <Button variant="secondary">Open</Button>
                  </Link>
                )}
                {!n.read && (
                  <Button variant="primary" onClick={() => handleMarkOne(n.id)}>
                    Mark Read
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
