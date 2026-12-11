import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client.js';
import { GIFT_PRIORITIES } from '../../constants/gifts.js';
import { formatDateIST, formatINR } from '../../utils/formatters.js';

const SUGGESTION_BADGE = {
  PENDING: 'badge-warning',
  APPROVED: 'badge-success',
  REJECTED: 'badge-neutral'
};

export const CoupleSuggestionsTab = ({ weddingId }) => {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [priorityById, setPriorityById] = useState({});

  const loadSuggestions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(
        `/weddings/${encodeURIComponent(weddingId)}/suggestions`,
        { auth: true }
      );
      setSuggestions(data.suggestions || []);
    } catch (err) {
      setError(err.message || 'Unable to load gift suggestions.');
    } finally {
      setLoading(false);
    }
  }, [weddingId]);

  useEffect(() => {
    loadSuggestions();
  }, [loadSuggestions]);

  const handleApprove = async (sug) => {
    setError('');
    setFeedback('');
    try {
      const priority = priorityById[sug.id] || 'MEDIUM';
      await apiRequest(`/suggestions/${sug.id}/approve`, {
        method: 'POST',
        auth: true,
        body: { priority }
      });
      setFeedback(`Approved "${sug.giftName}" and added it to your gift registry!`);
      await loadSuggestions();
    } catch (err) {
      setError(err.message || 'Could not approve suggestion.');
    }
  };

  const handleReject = async (sug) => {
    const reason = window.prompt(
      `Optional note for declining "${sug.giftName}" (leave blank if none):`
    );
    if (reason === null) return;

    setError('');
    setFeedback('');
    try {
      await apiRequest(`/suggestions/${sug.id}/reject`, {
        method: 'POST',
        auth: true,
        body: { rejectionReason: reason.trim() || undefined }
      });
      setFeedback(`Declined "${sug.giftName}".`);
      await loadSuggestions();
    } catch (err) {
      setError(err.message || 'Could not decline suggestion.');
    }
  };

  if (loading) {
    return <div className="spinner-wrap">Loading gift suggestions...</div>;
  }

  return (
    <section className="card">
      <div className="page-header" style={{ marginBottom: '0.75rem' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Guest Gift Suggestions</h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            Approve suggestions to automatically add them as available gifts in your registry.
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

      {suggestions.length === 0 ? (
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          No guest suggestions yet.
        </p>
      ) : (
        suggestions.map((sug) => (
          <div key={sug.id} className="list-row">
            <div style={{ flex: 1, minWidth: '240px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <strong>{sug.giftName}</strong>
                <span className={`badge ${SUGGESTION_BADGE[sug.approvalStatus] || 'badge-neutral'}`}>
                  {sug.approvalStatus}
                </span>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  {sug.category}
                </span>
                {sug.estimatedPrice && (
                  <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                    {formatINR(sug.estimatedPrice, sug.currency)}
                  </span>
                )}
              </div>

              {sug.guest && (
                <div style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
                  Suggested by <strong>{sug.guest.name}</strong>
                  {[sug.guest.phone, sug.guest.email].filter(Boolean).length > 0 &&
                    ` (${[sug.guest.phone, sug.guest.email].filter(Boolean).join(' • ')})`}
                  {` • ${formatDateIST(sug.createdAt)}`}
                </div>
              )}

              {sug.description && (
                <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  {sug.description}
                </div>
              )}

              {sug.productUrl && (
                <div style={{ marginTop: '0.25rem' }}>
                  <a
                    href={sug.productUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: '0.83rem', color: 'var(--brand-primary)', fontWeight: 600 }}
                  >
                    View Suggested Product ↗
                  </a>
                </div>
              )}
            </div>

            {sug.approvalStatus === 'PENDING' && (
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  aria-label="Gift priority"
                  className="form-input"
                  style={{ width: 'auto', padding: '0.4rem 0.65rem', fontSize: '0.84rem' }}
                  value={priorityById[sug.id] || 'MEDIUM'}
                  onChange={(e) =>
                    setPriorityById((prev) => ({ ...prev, [sug.id]: e.target.value }))
                  }
                >
                  {GIFT_PRIORITIES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleApprove(sug)}
                >
                  Approve &amp; Add
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => handleReject(sug)}
                >
                  Decline
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </section>
  );
};
