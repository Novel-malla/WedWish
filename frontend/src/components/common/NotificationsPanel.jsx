import { formatDateIST } from '../../utils/formatters.js';

export const NotificationsPanel = ({
  notifications,
  unreadCount,
  loading,
  onMarkRead,
  onMarkAllRead
}) => {
  if (loading) {
    return <div className="spinner-wrap">Loading notifications...</div>;
  }

  return (
    <section className="card">
      <div className="page-header" style={{ marginBottom: '0.75rem' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
            Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
          </h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            Real-time updates for reservations, suggestions, and wedding activity.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onMarkAllRead}
          >
            Mark All Read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          You&apos;re all caught up—no notifications yet.
        </p>
      ) : (
        notifications.map((n) => (
          <div
            key={n.id}
            className={`list-row notif-row ${n.isRead ? '' : 'notif-unread'}`}
          >
            <div style={{ flex: 1, minWidth: '220px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                {!n.isRead && <span className="notif-dot" aria-label="Unread" />}
                <strong>{n.title}</strong>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  {formatDateIST(n.createdAt)}
                </span>
              </div>
              <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                {n.message}
              </div>
            </div>

            {!n.isRead && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onMarkRead(n.id)}
              >
                Mark read
              </button>
            )}
          </div>
        ))
      )}
    </section>
  );
};
