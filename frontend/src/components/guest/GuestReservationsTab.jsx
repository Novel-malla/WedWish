import { formatDateIST, formatINR } from '../../utils/formatters.js';

const RESERVATION_BADGE = {
  ACTIVE: 'badge-warning',
  PURCHASED: 'badge-info',
  RECEIVED: 'badge-success',
  CANCELLED: 'badge-neutral',
  EXPIRED: 'badge-neutral',
  RESET_BY_COUPLE: 'badge-neutral'
};

export const GuestReservationsTab = ({
  reservations,
  loading,
  onMarkPurchased,
  onCancel
}) => {
  if (loading) {
    return <div className="spinner-wrap">Loading your reservations...</div>;
  }

  if (reservations.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '2rem 1rem' }}>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          You haven&apos;t reserved any gifts for this wedding yet.
        </p>
      </div>
    );
  }

  return (
    <section className="card">
      <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.15rem' }}>My Reservations</h2>
      {reservations.map((res) => (
        <div key={res.id} className="list-row">
          <div style={{ flex: 1, minWidth: '220px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <strong>{res.gift?.name || 'Gift'}</strong>
              <span className={`badge ${RESERVATION_BADGE[res.status] || 'badge-neutral'}`}>
                {res.status}
              </span>
              {res.expiringSoon && (
                <span className="badge badge-warning">Expiring within 24h</span>
              )}
            </div>

            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
              {res.gift?.estimatedPrice
                ? `${formatINR(res.gift.estimatedPrice, res.gift.currency)} • `
                : ''}
              Reserved on {formatDateIST(res.reservedAt)}
              {res.status === 'ACTIVE' && ` • Expires on ${formatDateIST(res.expiresAt)}`}
              {res.purchasedAt && ` • Purchased on ${formatDateIST(res.purchasedAt)}`}
              {res.receivedAt && ` • Received on ${formatDateIST(res.receivedAt)}`}
            </div>

            {res.status === 'PURCHASED' && (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                Marked as purchased. Contact the couple if this needs to be reset.
              </div>
            )}
          </div>

          {res.status === 'ACTIVE' && (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onMarkPurchased(res.id)}
              >
                Mark Purchased
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onCancel(res.id, res.gift?.name)}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
};
