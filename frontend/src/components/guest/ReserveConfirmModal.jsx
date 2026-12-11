import { useState } from 'react';
import { formatINR } from '../../utils/formatters.js';

export const ReserveConfirmModal = ({ gift, onClose, onConfirm }) => {
  const [confirmedPolicy, setConfirmedPolicy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!confirmedPolicy) {
      setError('Please confirm that you understand your name will be visible to the couple.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      await onConfirm(gift.id);
    } catch (err) {
      setError(err.message || 'Could not reserve this gift.');
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="card modal-card" style={{ maxWidth: '480px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.25rem', fontFamily: 'var(--font-serif)' }}>
            Confirm Gift Reservation
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            ✕
          </button>
        </div>

        <p style={{ margin: '0 0 0.75rem', fontWeight: 600 }}>
          {gift.name}{' '}
          {gift.estimatedPrice ? `(${formatINR(gift.estimatedPrice, gift.currency)})` : ''}
        </p>

        <div className="alert alert-info" style={{ marginBottom: '1rem', fontSize: '0.88rem' }}>
          <strong>Privacy Notice:</strong> Your name and optional contact details will be visible
          to the couple so they know who is gifting this item. Other guests will only see that the
          gift is reserved.
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="form-stack">
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.55rem',
              fontSize: '0.9rem',
              cursor: 'pointer'
            }}
          >
            <input
              type="checkbox"
              checked={confirmedPolicy}
              onChange={(e) => setConfirmedPolicy(e.target.checked)}
              style={{ marginTop: '0.2rem' }}
            />
            <span>I understand my name will be visible to the couple for this reservation.</span>
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn btn-primary">
              {submitting ? 'Reserving...' : 'Confirm & Reserve'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
