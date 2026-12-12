import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client.js';
import { formatINR } from '../../utils/formatters.js';
import { GiftFiltersBar } from '../common/GiftFiltersBar.jsx';
import { GiftThumb } from '../common/GiftThumb.jsx';
import { StatusBadge } from '../common/StatusBadge.jsx';
import { GiftFormModal } from './GiftFormModal.jsx';

export const CoupleRegistryTab = ({ weddingId }) => {
  const [gifts, setGifts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [sort, setSort] = useState('newest');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGift, setEditingGift] = useState(null);

  const loadGifts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (category !== 'ALL') params.set('category', category);
      if (status !== 'ALL') params.set('status', status);
      if (sort) params.set('sort', sort);

      const data = await apiRequest(
        `/weddings/${encodeURIComponent(weddingId)}/gifts?${params.toString()}`,
        { auth: true }
      );
      setGifts(data.gifts || []);
    } catch (err) {
      setError(err.message || 'Failed to load gifts.');
    } finally {
      setLoading(false);
    }
  }, [weddingId, search, category, status, sort]);

  useEffect(() => {
    loadGifts();
  }, [loadGifts]);

  const handleSaveGift = async (payload) => {
    if (editingGift) {
      await apiRequest(`/gifts/${editingGift.id}`, {
        method: 'PUT',
        auth: true,
        body: payload
      });
    } else {
      await apiRequest(`/weddings/${weddingId}/gifts`, {
        method: 'POST',
        auth: true,
        body: payload
      });
    }
    setModalOpen(false);
    setEditingGift(null);
    await loadGifts();
  };

  const handleDeleteGift = async (gift) => {
    if (!window.confirm(`Delete "${gift.name}" from your registry?`)) return;
    setError('');
    try {
      await apiRequest(`/gifts/${gift.id}`, { method: 'DELETE', auth: true });
      await loadGifts();
    } catch (err) {
      setError(err.message || 'Could not delete gift.');
    }
  };

  const handleMarkReceived = async (gift) => {
    setError('');
    try {
      await apiRequest(`/gifts/${gift.id}/receive`, {
        method: 'PATCH',
        auth: true
      });
      await loadGifts();
    } catch (err) {
      setError(err.message || 'Could not mark gift as received.');
    }
  };

  const handleResetReservation = async (gift) => {
    if (!gift.activeReservation?.id) return;
    if (!window.confirm(`Reset reservation for "${gift.name}" back to Available?`)) return;
    setError('');
    try {
      await apiRequest(`/reservations/${gift.activeReservation.id}/reset`, {
        method: 'POST',
        auth: true,
        body: {}
      });
      await loadGifts();
    } catch (err) {
      setError(err.message || 'Could not reset reservation.');
    }
  };

  return (
    <section>
      <div className="page-header" style={{ marginBottom: '1rem' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Wedding Gift Wishlist</h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            Add items you need, organize by category, and set priorities.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setEditingGift(null);
            setModalOpen(true);
          }}
        >
          + Add Gift
        </button>
      </div>

      <GiftFiltersBar
        search={search}
        onSearchChange={setSearch}
        category={category}
        onCategoryChange={setCategory}
        status={status}
        onStatusChange={setStatus}
        sort={sort}
        onSortChange={setSort}
      />

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="spinner-wrap">Loading registry gifts...</div>
      ) : gifts.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem 1rem' }}>
          <p style={{ color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
            No gifts match your current filters.
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setEditingGift(null);
              setModalOpen(true);
            }}
          >
            + Add Your First Gift
          </button>
        </div>
      ) : (
        <div className="cards-grid">
          {gifts.map((gift) => (
            <article key={gift.id} className="card gift-card">
              <GiftThumb
                imageUrl={gift.imageUrl}
                name={gift.name}
                category={gift.category}
              />

              <div className="gift-card-top">
                <span className="gift-category">{gift.category}</span>
                <StatusBadge status={gift.status} />
              </div>

              <h3 className="gift-title">{gift.name}</h3>

              {gift.description && <p className="gift-desc">{gift.description}</p>}

              <div className="gift-meta-row">
                <strong className="gift-price">
                  {formatINR(gift.estimatedPrice, gift.currency)}
                </strong>
                <span className="gift-meta-pill">
                  {gift.priority} • Qty {gift.quantity}
                </span>
              </div>

              {gift.activeReservation?.guest && (
                <div className="alert alert-info" style={{ padding: '0.55rem 0.75rem', fontSize: '0.82rem' }}>
                  Reserved by <strong>{gift.activeReservation.guest.name}</strong>
                  {gift.activeReservation.guest.phone
                    ? ` (${gift.activeReservation.guest.phone})`
                    : ''}
                </div>
              )}

              <div className="gift-actions">
                {gift.productUrl && (
                  <a
                    href={gift.productUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    View Product ↗
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setEditingGift(gift);
                    setModalOpen(true);
                  }}
                >
                  Edit
                </button>
                {gift.status !== 'RECEIVED' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleMarkReceived(gift)}
                  >
                    Mark Received
                  </button>
                )}
                {gift.activeReservation &&
                  ['ACTIVE', 'PURCHASED'].includes(gift.activeReservation.status) && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleResetReservation(gift)}
                    >
                      Reset Hold
                    </button>
                  )}
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => handleDeleteGift(gift)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {modalOpen && (
        <GiftFormModal
          initialGift={editingGift}
          onClose={() => {
            setModalOpen(false);
            setEditingGift(null);
          }}
          onSave={handleSaveGift}
        />
      )}
    </section>
  );
};
