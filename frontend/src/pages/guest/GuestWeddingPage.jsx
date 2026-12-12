import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../../api/client.js';
import { GiftFiltersBar } from '../../components/common/GiftFiltersBar.jsx';
import { GiftThumb } from '../../components/common/GiftThumb.jsx';
import { NotificationsPanel } from '../../components/common/NotificationsPanel.jsx';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { GuestReservationsTab } from '../../components/guest/GuestReservationsTab.jsx';
import { GuestSuggestionsTab } from '../../components/guest/GuestSuggestionsTab.jsx';
import { ReserveConfirmModal } from '../../components/guest/ReserveConfirmModal.jsx';
import { SuggestionFormModal } from '../../components/guest/SuggestionFormModal.jsx';
import { GIFT_CATEGORIES } from '../../constants/gifts.js';
import { useGuest } from '../../context/GuestContext.jsx';
import { formatDateIST, formatINR } from '../../utils/formatters.js';
import { useDocumentTitle } from '../../utils/useDocumentTitle.js';

export const GuestWeddingPage = () => {
  const { weddingId } = useParams();
  const navigate = useNavigate();
  const { joinedWeddings, leaveGuestSession } = useGuest();

  const [tab, setTab] = useState('wishlist');
  const [data, setData] = useState(null);
  useDocumentTitle(
    data?.wedding?.weddingName ? `${data.wedding.weddingName} Wishlist` : 'Wedding Registry'
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionFeedback, setActionFeedback] = useState('');
  const [actionError, setActionError] = useState('');

  const [gifts, setGifts] = useState([]);
  const [giftsLoading, setGiftsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [sort, setSort] = useState('newest');

  const [reservations, setReservations] = useState([]);
  const [reservationsLoading, setReservationsLoading] = useState(false);
  const [reserveTarget, setReserveTarget] = useState(null);

  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestModalOpen, setSuggestModalOpen] = useState(false);

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    apiRequest(`/weddings/${encodeURIComponent(weddingId)}`)
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'You do not have access to this wedding registry.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [weddingId]);

  const loadGifts = useCallback(async () => {
    if (!data?.wedding?.id) return;
    setGiftsLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (category !== 'ALL') params.set('category', category);
      if (status !== 'ALL') params.set('status', status);
      if (sort) params.set('sort', sort);

      const res = await apiRequest(
        `/weddings/${encodeURIComponent(weddingId)}/gifts?${params.toString()}`
      );
      setGifts(res.gifts || []);
    } catch {
      // Top-level access errors already handled
    } finally {
      setGiftsLoading(false);
    }
  }, [data?.wedding?.id, weddingId, search, category, status, sort]);

  const loadReservations = useCallback(async () => {
    if (!data?.wedding?.id) return;
    setReservationsLoading(true);
    try {
      const res = await apiRequest(
        `/weddings/${encodeURIComponent(weddingId)}/reservations`
      );
      setReservations(res.reservations || []);
    } catch {
      // Top-level access errors already handled
    } finally {
      setReservationsLoading(false);
    }
  }, [data?.wedding?.id, weddingId]);

  const loadSuggestions = useCallback(async () => {
    if (!data?.wedding?.id) return;
    setSuggestionsLoading(true);
    try {
      const res = await apiRequest(
        `/weddings/${encodeURIComponent(weddingId)}/suggestions`
      );
      setSuggestions(res.suggestions || []);
    } catch {
      // Top-level access errors already handled
    } finally {
      setSuggestionsLoading(false);
    }
  }, [data?.wedding?.id, weddingId]);

  const loadNotifications = useCallback(async () => {
    if (!data?.wedding?.id) return;
    setNotificationsLoading(true);
    try {
      const res = await apiRequest(
        `/notifications?weddingId=${encodeURIComponent(weddingId)}`
      );
      setNotifications(res.notifications || []);
      setUnreadCount(res.unreadCount || 0);
    } catch {
      // Top-level access errors already handled
    } finally {
      setNotificationsLoading(false);
    }
  }, [data?.wedding?.id, weddingId]);

  useEffect(() => {
    loadGifts();
    loadReservations();
    loadSuggestions();
    loadNotifications();
  }, [loadGifts, loadReservations, loadSuggestions, loadNotifications]);

  const refreshGuestData = async () => {
    await Promise.all([
      loadGifts(),
      loadReservations(),
      loadSuggestions(),
      loadNotifications()
    ]);
  };

  const handleMarkNotificationRead = async (notificationId) => {
    await apiRequest(`/notifications/${notificationId}/read`, { method: 'PATCH' });
    await loadNotifications();
  };

  const handleMarkAllNotificationsRead = async () => {
    await apiRequest('/notifications/read-all', {
      method: 'PATCH',
      body: { weddingId }
    });
    await loadNotifications();
  };

  const handleSubmitSuggestion = async (payload) => {
    setActionError('');
    setActionFeedback('');
    const res = await apiRequest(`/weddings/${encodeURIComponent(weddingId)}/suggestions`, {
      method: 'POST',
      body: payload
    });
    setSuggestModalOpen(false);
    setActionFeedback(`Submitted suggestion "${res.suggestion.giftName}" for couple review!`);
    await refreshGuestData();
  };

  const handleConfirmReserve = async (giftId) => {
    setActionError('');
    setActionFeedback('');
    const res = await apiRequest(`/gifts/${giftId}/reserve`, {
      method: 'POST',
      body: { confirmIdentityVisibility: true }
    });
    setReserveTarget(null);
    setActionFeedback(`Reserved "${res.gift.name}"! Remember to mark it purchased once bought.`);
    await refreshGuestData();
  };

  const handleMarkPurchased = async (reservationId) => {
    setActionError('');
    setActionFeedback('');
    try {
      const res = await apiRequest(`/reservations/${reservationId}/purchase`, {
        method: 'PATCH'
      });
      setActionFeedback(`Marked "${res.gift.name}" as Purchased!`);
      await refreshGuestData();
    } catch (err) {
      setActionError(err.message || 'Could not mark reservation as purchased.');
    }
  };

  const handleCancelReservation = async (reservationId, giftName) => {
    if (!window.confirm(`Cancel your reservation for "${giftName || 'this gift'}"?`)) {
      return;
    }
    setActionError('');
    setActionFeedback('');
    try {
      await apiRequest(`/reservations/${reservationId}`, {
        method: 'DELETE'
      });
      setActionFeedback(`Cancelled reservation for "${giftName || 'gift'}".`);
      await refreshGuestData();
    } catch (err) {
      setActionError(err.message || 'Could not cancel reservation.');
    }
  };

  const handleLeaveSession = async () => {
    await leaveGuestSession();
    navigate('/');
  };

  if (loading) {
    return <div className="spinner-wrap">Loading wedding registry...</div>;
  }

  if (error) {
    return (
      <main className="auth-page">
        <div className="card auth-card" style={{ textAlign: 'center' }}>
          <h1 className="auth-title">Access Required</h1>
          <p className="auth-subtitle">{error}</p>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
            Please open the invitation link shared by the couple to join this wedding.
          </p>
          <Link to="/" className="btn btn-secondary">
            Return Home
          </Link>
        </div>
      </main>
    );
  }

  const wedding = data?.wedding;
  const membership = data?.myMembership;
  const myLiveCount = reservations.filter((r) =>
    ['ACTIVE', 'PURCHASED'].includes(r.status)
  ).length;
  const hasExpiringSoon = reservations.some((r) => r.expiringSoon);

  return (
    <main className="container" style={{ padding: '2rem 1rem 3rem' }}>
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div>
            <span className="hero-badge">Guest Access Active</span>
            <h1 className="auth-title" style={{ marginTop: '0.35rem' }}>
              {wedding?.weddingName}
            </h1>
            <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
              {wedding?.partner1Name} &amp; {wedding?.partner2Name} •{' '}
              {formatDateIST(wedding?.weddingDate)} • {wedding?.weddingLocation}
            </p>
          </div>

          <button type="button" onClick={handleLeaveSession} className="btn btn-secondary btn-sm">
            Clear Guest Session
          </button>
        </div>

        {wedding?.description && (
          <p style={{ marginTop: '1rem', color: 'var(--text-secondary)' }}>
            {wedding.description}
          </p>
        )}

        {membership && (
          <div className="alert alert-info" style={{ marginTop: '1rem', padding: '0.6rem 0.85rem' }}>
            Joined as <strong>{membership.guestName}</strong>. Only the couple can see who
            reserves a gift.
          </div>
        )}

        {hasExpiringSoon && (
          <div className="alert alert-error" style={{ marginTop: '0.75rem', padding: '0.6rem 0.85rem' }}>
            You have a reservation expiring within 24 hours. Check <strong>My Reservations</strong>{' '}
            to mark it purchased before it releases!
          </div>
        )}
      </div>

      {joinedWeddings.length > 1 && (
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1rem', margin: '0 0 0.75rem' }}>Your Joined Weddings</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {joinedWeddings.map((entry) => (
              <Link
                key={entry.wedding.id}
                to={`/guest/weddings/${entry.wedding.id}`}
                className={
                  entry.wedding.id === weddingId ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'
                }
              >
                {entry.wedding.weddingName}
              </Link>
            ))}
          </div>
        </div>
      )}

      {actionError && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
          {actionError}
        </div>
      )}
      {actionFeedback && (
        <div className="alert alert-info" role="status" style={{ marginBottom: '1rem' }}>
          {actionFeedback}
        </div>
      )}

      <div className="tabs-bar" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            className={`tab-btn ${tab === 'wishlist' ? 'active' : ''}`}
            onClick={() => setTab('wishlist')}
          >
            Wishlist ({gifts.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'reservations' ? 'active' : ''}`}
            onClick={() => setTab('reservations')}
          >
            My Reservations ({myLiveCount})
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'suggestions' ? 'active' : ''}`}
            onClick={() => setTab('suggestions')}
          >
            My Suggestions ({suggestions.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'notifications' ? 'active' : ''}`}
            onClick={() => setTab('notifications')}
          >
            Alerts{unreadCount > 0 ? ` (${unreadCount})` : ''}
          </button>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setSuggestModalOpen(true)}
        >
          + Suggest a Gift
        </button>
      </div>

      {tab === 'wishlist' && (
        <>
          <div className="category-chips" role="tablist" aria-label="Gift categories">
            <button
              type="button"
              className={`chip-btn ${category === 'ALL' ? 'active' : ''}`}
              onClick={() => setCategory('ALL')}
            >
              All
            </button>
            {GIFT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`chip-btn ${category === cat ? 'active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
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

          {giftsLoading ? (
            <div className="spinner-wrap">Loading wishlist...</div>
          ) : gifts.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '2rem 1rem' }}>
              <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
                No gifts found matching your filters.
              </p>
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
                    <StatusBadge status={gift.status} isReservedByMe={gift.isReservedByMe} />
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

                  {gift.isReservedByMe && gift.myReservation?.status === 'ACTIVE' && (
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      Hold expires on {formatDateIST(gift.myReservation.expiresAt)}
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

                    {gift.status === 'AVAILABLE' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setReserveTarget(gift)}
                      >
                        Reserve Gift
                      </button>
                    )}

                    {gift.isReservedByMe && gift.myReservation?.status === 'ACTIVE' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleMarkPurchased(gift.myReservation.id)}
                        >
                          Mark Purchased
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            handleCancelReservation(gift.myReservation.id, gift.name)
                          }
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'reservations' && (
        <GuestReservationsTab
          reservations={reservations}
          loading={reservationsLoading}
          onMarkPurchased={handleMarkPurchased}
          onCancel={handleCancelReservation}
        />
      )}

      {tab === 'suggestions' && (
        <GuestSuggestionsTab
          suggestions={suggestions}
          loading={suggestionsLoading}
          onOpenSuggestModal={() => setSuggestModalOpen(true)}
          onViewRegistry={() => setTab('wishlist')}
        />
      )}

      {tab === 'notifications' && (
        <NotificationsPanel
          notifications={notifications}
          unreadCount={unreadCount}
          loading={notificationsLoading}
          onMarkRead={handleMarkNotificationRead}
          onMarkAllRead={handleMarkAllNotificationsRead}
        />
      )}

      {reserveTarget && (
        <ReserveConfirmModal
          gift={reserveTarget}
          onClose={() => setReserveTarget(null)}
          onConfirm={handleConfirmReserve}
        />
      )}

      {suggestModalOpen && (
        <SuggestionFormModal
          onClose={() => setSuggestModalOpen(false)}
          onSubmit={handleSubmitSuggestion}
        />
      )}
    </main>
  );
};
