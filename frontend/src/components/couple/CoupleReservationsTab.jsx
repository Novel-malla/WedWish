import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client.js';
import { formatDateIST, formatINR } from '../../utils/formatters.js';

const RESERVATION_BADGE = {
  ACTIVE: 'badge-warning',
  PURCHASED: 'badge-info',
  RECEIVED: 'badge-success',
  CANCELLED: 'badge-neutral',
  EXPIRED: 'badge-neutral',
  RESET_BY_COUPLE: 'badge-neutral'
};

export const CoupleReservationsTab = ({ weddingId }) => {
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadReservations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(
        `/weddings/${encodeURIComponent(weddingId)}/reservations`,
        { auth: true }
      );
      setReservations(data.reservations || []);
    } catch (err) {
      setError(err.message || 'Unable to load reservations.');
    } finally {
      setLoading(false);
    }
  }, [weddingId]);

  useEffect(() => {
    loadReservations();
  }, [loadReservations]);

  const handleReset = async (res) => {
    if (
      !window.confirm(
        `Reset reservation for "${res.gift?.name}" and make it Available again?`
      )
    ) {
      return;
    }
    setError('');
    setFeedback('');
    try {
      await apiRequest(`/reservations/${res.id}/reset`, {
        method: 'POST',
        auth: true,
        body: {}
      });
      setFeedback(`"${res.gift?.name}" is now Available again.`);
      await loadReservations();
    } catch (err) {
      setError(err.message || 'Could not reset reservation.');
    }
  };

  const handleReceive = async (res) => {
    setError('');
    setFeedback('');
    try {
      await apiRequest(`/gifts/${res.giftId}/receive`, {
        method: 'PATCH',
        auth: true
      });
      setFeedback(`Marked "${res.gift?.name}" as Received!`);
      await loadReservations();
    } catch (err) {
      setError(err.message || 'Could not mark gift as received.');
    }
  };

  if (loading) {
    return <div className="spinner-wrap">Loading reservations...</div>;
  }

  return (
    <section className="card">
      <div className="page-header" style={{ marginBottom: '0.75rem' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Gift Reservations &amp; History</h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            See who reserved or purchased each gift, mark items received, or reset holds if
            needed.
          </p>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '0.85rem' }}>
          {error}
        </div>
      )}
      {feedback && (
        <div className="alert alert-info" role="status" style={{ marginBottom: '0.85rem' }}>
          {feedback}
        </div>
      )}

      {reservations.length === 0 ? (
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          No reservations have been made yet.
        </p>
      ) : (
        reservations.map((res) => (
          <div key={res.id} className="list-row">
            <div style={{ flex: 1, minWidth: '240px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <strong>{res.gift?.name || 'Gift'}</strong>
                <span className={`badge ${RESERVATION_BADGE[res.status] || 'badge-neutral'}`}>
                  {res.status}
                </span>
                {res.gift?.estimatedPrice && (
                  <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    {formatINR(res.gift.estimatedPrice, res.gift.currency)}
                  </span>
                )}
              </div>

              {res.guest && (
                <div style={{ fontSize: '0.86rem', marginTop: '0.25rem' }}>
                  Guest: <strong>{res.guest.name}</strong>
                  {[res.guest.phone, res.guest.email].filter(Boolean).length > 0 &&
                    ` (${[res.guest.phone, res.guest.email].filter(Boolean).join(' • ')})`}
                </div>
              )}

              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                Reserved {formatDateIST(res.reservedAt)}
                {res.status === 'ACTIVE' && ` • Expires ${formatDateIST(res.expiresAt)}`}
                {res.purchasedAt && ` • Purchased ${formatDateIST(res.purchasedAt)}`}
                {res.receivedAt && ` • Received ${formatDateIST(res.receivedAt)}`}
                {res.cancelledAt && ` • Cancelled ${formatDateIST(res.cancelledAt)}`}
                {res.expiredAt && ` • Expired ${formatDateIST(res.expiredAt)}`}
                {res.resetAt && ` • Reset ${formatDateIST(res.resetAt)}`}
              </div>
            </div>

            {['ACTIVE', 'PURCHASED'].includes(res.status) && (
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleReceive(res)}
                >
                  Mark Received
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleReset(res)}
                >
                  Reset to Available
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </section>
  );
};
