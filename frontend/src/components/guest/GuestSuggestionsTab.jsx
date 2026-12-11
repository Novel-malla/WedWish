import { formatDateIST, formatINR } from '../../utils/formatters.js';

const SUGGESTION_BADGE = {
  PENDING: 'badge-warning',
  APPROVED: 'badge-success',
  REJECTED: 'badge-neutral'
};

export const GuestSuggestionsTab = ({
  suggestions,
  loading,
  onOpenSuggestModal,
  onViewRegistry
}) => {
  if (loading) {
    return <div className="spinner-wrap">Loading your suggestions...</div>;
  }

  return (
    <section className="card">
      <div className="page-header" style={{ marginBottom: '0.75rem' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>My Gift Suggestions</h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            Track suggestions you&apos;ve sent to the couple.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={onOpenSuggestModal}
        >
          + Suggest a Gift
        </button>
      </div>

      {suggestions.length === 0 ? (
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          You haven&apos;t suggested any gifts yet.
        </p>
      ) : (
        suggestions.map((sug) => (
          <div key={sug.id} className="list-row">
            <div style={{ flex: 1, minWidth: '220px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <strong>{sug.giftName}</strong>
                <span className={`badge ${SUGGESTION_BADGE[sug.approvalStatus] || 'badge-neutral'}`}>
                  {sug.approvalStatus}
                </span>
              </div>

              <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                {sug.category}
                {sug.estimatedPrice ? ` • ${formatINR(sug.estimatedPrice, sug.currency)}` : ''}
                {` • Suggested ${formatDateIST(sug.createdAt)}`}
              </div>

              {sug.description && (
                <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  {sug.description}
                </div>
              )}

              {sug.approvalStatus === 'REJECTED' && sug.rejectionReason && (
                <div style={{ fontSize: '0.82rem', color: 'var(--status-danger)', marginTop: '0.25rem' }}>
                  Note: {sug.rejectionReason}
                </div>
              )}
            </div>

            {sug.approvalStatus === 'APPROVED' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onViewRegistry}
              >
                View in Wishlist
              </button>
            )}
          </div>
        ))
      )}
    </section>
  );
};
