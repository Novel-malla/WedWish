import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../../api/client.js';
import { NotificationsPanel } from '../../components/common/NotificationsPanel.jsx';
import { CoupleRegistryTab } from '../../components/couple/CoupleRegistryTab.jsx';
import { CoupleReservationsTab } from '../../components/couple/CoupleReservationsTab.jsx';
import { CoupleSuggestionsTab } from '../../components/couple/CoupleSuggestionsTab.jsx';
import { buildWhatsAppShareUrl, formatDateIST } from '../../utils/formatters.js';
import { useDocumentTitle } from '../../utils/useDocumentTitle.js';

export const WeddingWorkspacePage = () => {
  const { weddingId } = useParams();
  const navigate = useNavigate();

  const [tab, setTab] = useState('gifts');
  const [wedding, setWedding] = useState(null);
  useDocumentTitle(wedding?.weddingName);
  const [owners, setOwners] = useState([]);
  const [guests, setGuests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [copiedGuestLink, setCopiedGuestLink] = useState(false);
  const [partnerEmail, setPartnerEmail] = useState('');
  const [partnerInvite, setPartnerInvite] = useState(null);
  const [copiedPartnerLink, setCopiedPartnerLink] = useState(false);

  const [settingsForm, setSettingsForm] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const [stats, setStats] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshDashboardAndNotifications = useCallback(async () => {
    try {
      const [dashRes, notifRes] = await Promise.all([
        apiRequest(`/weddings/${encodeURIComponent(weddingId)}/dashboard`, { auth: true }),
        apiRequest(`/notifications?weddingId=${encodeURIComponent(weddingId)}`, {
          auth: true
        })
      ]);
      setStats(dashRes.stats);
      setNotifications(notifRes.notifications || []);
      setUnreadCount(notifRes.unreadCount || 0);
    } catch {
      // Non-fatal background stats refresh
    }
  }, [weddingId]);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [overviewRes, guestsRes] = await Promise.all([
        apiRequest(`/weddings/${encodeURIComponent(weddingId)}`, { auth: true }),
        apiRequest(`/weddings/${encodeURIComponent(weddingId)}/guests`, { auth: true })
      ]);

      setWedding(overviewRes.wedding);
      setOwners(overviewRes.owners || []);
      setGuests(guestsRes.guests || []);
      setSettingsForm({
        weddingName: overviewRes.wedding.weddingName,
        partner1Name: overviewRes.wedding.partner1Name,
        partner2Name: overviewRes.wedding.partner2Name,
        weddingDate: overviewRes.wedding.weddingDate,
        weddingLocation: overviewRes.wedding.weddingLocation,
        description: overviewRes.wedding.description || '',
        coverImageUrl: overviewRes.wedding.coverImageUrl || '',
        reservationExpiryDays: overviewRes.wedding.reservationExpiryDays
      });
      await refreshDashboardAndNotifications();
    } catch (err) {
      setError(err.message || 'Unable to load wedding workspace.');
    } finally {
      setLoading(false);
    }
  }, [weddingId, refreshDashboardAndNotifications]);

  const handleMarkNotificationRead = async (notificationId) => {
    await apiRequest(`/notifications/${notificationId}/read`, {
      method: 'PATCH',
      auth: true
    });
    await refreshDashboardAndNotifications();
  };

  const handleMarkAllNotificationsRead = async () => {
    await apiRequest('/notifications/read-all', {
      method: 'PATCH',
      auth: true,
      body: { weddingId }
    });
    await refreshDashboardAndNotifications();
  };

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleCopyGuestLink = async () => {
    if (!wedding?.invitationUrl) return;
    await navigator.clipboard.writeText(wedding.invitationUrl);
    setCopiedGuestLink(true);
    setTimeout(() => setCopiedGuestLink(false), 2000);
  };

  const handleRegenerateInvite = async () => {
    setFeedback('');
    setError('');
    try {
      const res = await apiRequest(`/weddings/${weddingId}/invitations`, {
        method: 'POST',
        auth: true,
        body: { action: 'regenerate' }
      });
      setWedding((prev) => ({
        ...prev,
        invitationCode: res.invitationCode,
        invitationUrl: res.invitationUrl
      }));
      setFeedback('Generated a new invitation link. Previous link is now deactivated.');
    } catch (err) {
      setError(err.message || 'Failed to regenerate invitation link.');
    }
  };

  const handleToggleInvites = async () => {
    setFeedback('');
    setError('');
    try {
      const res = await apiRequest(`/weddings/${weddingId}/invitations`, {
        method: 'POST',
        auth: true,
        body: {
          action: 'toggle',
          invitationsEnabled: !wedding.invitationsEnabled
        }
      });
      setWedding((prev) => ({ ...prev, invitationsEnabled: res.invitationsEnabled }));
      setFeedback(
        res.invitationsEnabled
          ? 'Guest invitations enabled.'
          : 'Guest invitations paused.'
      );
    } catch (err) {
      setError(err.message || 'Failed to update invitation status.');
    }
  };

  const handleCreatePartnerInvite = async (e) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      const res = await apiRequest(`/weddings/${weddingId}/partner-invitations`, {
        method: 'POST',
        auth: true,
        body: { invitedEmail: partnerEmail.trim() || undefined }
      });
      setPartnerInvite(res);
      setPartnerEmail('');
      setFeedback('Partner co-owner invite created (valid for 7 days).');
    } catch (err) {
      setError(err.message || 'Failed to generate partner invitation.');
    }
  };

  const handleRemoveGuest = async (guestId, guestName) => {
    if (!window.confirm(`Remove ${guestName} from this wedding registry?`)) return;
    setError('');
    setFeedback('');
    try {
      await apiRequest(`/weddings/${weddingId}/guests/${guestId}`, {
        method: 'DELETE',
        auth: true
      });
      setGuests((prev) => prev.filter((g) => g.id !== guestId));
      setFeedback(`${guestName} has been removed.`);
    } catch (err) {
      setError(err.message || 'Failed to remove guest.');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiRequest(`/weddings/${weddingId}`, {
        method: 'PUT',
        auth: true,
        body: {
          ...settingsForm,
          description: settingsForm.description.trim() || null,
          coverImageUrl: settingsForm.coverImageUrl.trim() || null,
          reservationExpiryDays: Number(settingsForm.reservationExpiryDays)
        }
      });
      setWedding(res.wedding);
      setFeedback('Wedding settings saved.');
    } catch (err) {
      setError(err.message || 'Failed to save wedding settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDeleteWedding = async () => {
    if (
      !window.confirm(
        `Delete "${wedding.weddingName}" permanently? All gifts, invitations, and reservations will be removed.`
      )
    ) {
      return;
    }

    try {
      await apiRequest(`/weddings/${weddingId}`, { method: 'DELETE', auth: true });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Failed to delete wedding.');
    }
  };

  if (loading) {
    return <div className="spinner-wrap">Loading wedding workspace...</div>;
  }

  if (error && !wedding) {
    return (
      <main className="container" style={{ padding: '2rem 1rem' }}>
        <div className="alert alert-error">{error}</div>
        <Link to="/dashboard" className="btn btn-secondary" style={{ marginTop: '1rem' }}>
          Back to Dashboard
        </Link>
      </main>
    );
  }

  return (
    <main className="container" style={{ padding: '2rem 1rem 3rem' }}>
      <div className="page-header">
        <div>
          <Link to="/dashboard" style={{ fontSize: '0.85rem', color: 'var(--brand-primary)', fontWeight: 600 }}>
            ← All Weddings
          </Link>
          <h1 className="auth-title" style={{ marginTop: '0.35rem' }}>
            {wedding?.weddingName}
          </h1>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            {wedding?.partner1Name} &amp; {wedding?.partner2Name} •{' '}
            {formatDateIST(wedding?.weddingDate)} • {wedding?.weddingLocation}
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          <span
            className={
              wedding?.invitationsEnabled ? 'badge badge-success' : 'badge badge-warning'
            }
          >
            {wedding?.invitationsEnabled ? 'Guest Invites Active' : 'Guest Invites Paused'}
          </span>
          {wedding?.invitationUrl && (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleCopyGuestLink}
              >
                {copiedGuestLink ? 'Link Copied!' : 'Copy Guest Link'}
              </button>
              <a
                href={buildWhatsAppShareUrl({
                  weddingName: wedding.weddingName,
                  invitationUrl: wedding.invitationUrl
                })}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm"
              >
                Share on WhatsApp
              </a>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}
      {feedback && (
        <div className="alert alert-info" role="status" style={{ marginBottom: '1rem' }}>
          {feedback}
        </div>
      )}

      {stats && (
        <section className="stats-grid" aria-label="Wedding summary statistics">
          <div className="stat-card">
            <div className="stat-label">Total Gifts</div>
            <div className="stat-value">{stats.totalGifts}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Available</div>
            <div className="stat-value" style={{ color: 'var(--status-success)' }}>
              {stats.availableGifts}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Reserved</div>
            <div className="stat-value" style={{ color: 'var(--status-warning)' }}>
              {stats.reservedGifts}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Purchased</div>
            <div className="stat-value" style={{ color: '#1f5389' }}>
              {stats.purchasedGifts}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Received</div>
            <div className="stat-value">{stats.receivedGifts}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Pending Ideas</div>
            <div className="stat-value">{stats.pendingSuggestions}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Guests</div>
            <div className="stat-value">{stats.totalGuests}</div>
          </div>
        </section>
      )}

      <div className="tabs-bar">
        <button
          type="button"
          className={`tab-btn ${tab === 'gifts' ? 'active' : ''}`}
          onClick={() => setTab('gifts')}
        >
          Gift Registry
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'reservations' ? 'active' : ''}`}
          onClick={() => setTab('reservations')}
        >
          Reservations
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'suggestions' ? 'active' : ''}`}
          onClick={() => setTab('suggestions')}
        >
          Suggestions{stats?.pendingSuggestions ? ` (${stats.pendingSuggestions})` : ''}
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'activity' ? 'active' : ''}`}
          onClick={() => setTab('activity')}
        >
          Activity{unreadCount > 0 ? ` (${unreadCount})` : ''}
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'overview' ? 'active' : ''}`}
          onClick={() => setTab('overview')}
        >
          Invitations &amp; Partner
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'guests' ? 'active' : ''}`}
          onClick={() => setTab('guests')}
        >
          Joined Guests ({guests.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'settings' ? 'active' : ''}`}
          onClick={() => setTab('settings')}
        >
          Wedding Settings
        </button>
      </div>

      {tab === 'gifts' && <CoupleRegistryTab weddingId={weddingId} />}
      {tab === 'reservations' && <CoupleReservationsTab weddingId={weddingId} />}
      {tab === 'suggestions' && <CoupleSuggestionsTab weddingId={weddingId} />}
      {tab === 'activity' && (
        <NotificationsPanel
          notifications={notifications}
          unreadCount={unreadCount}
          loading={false}
          onMarkRead={handleMarkNotificationRead}
          onMarkAllRead={handleMarkAllNotificationsRead}
        />
      )}

      {tab === 'overview' && (
        <div className="cards-grid">
          <section className="card">
            <h2 style={{ margin: '0 0 0.5rem', fontSize: '1.15rem' }}>Guest Invitation Link</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: 0 }}>
              Share this WhatsApp-friendly link with friends and family. No guest login required.
            </p>

            <div className="copy-box" style={{ marginBottom: '0.85rem' }}>
              <span className="copy-code">{wedding?.invitationUrl}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleCopyGuestLink}
              >
                {copiedGuestLink ? 'Copied!' : 'Copy Link'}
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <a
                href={buildWhatsAppShareUrl({
                  weddingName: wedding.weddingName,
                  invitationUrl: wedding.invitationUrl
                })}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm"
              >
                Share on WhatsApp
              </a>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleToggleInvites}
              >
                {wedding?.invitationsEnabled ? 'Disable Invites' : 'Enable Invites'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleRegenerateInvite}
              >
                Regenerate Link
              </button>
            </div>
          </section>

          <section className="card">
            <h2 style={{ margin: '0 0 0.5rem', fontSize: '1.15rem' }}>Partner Co-Owners</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: 0 }}>
              Up to 2 partners can co-manage this registry with full owner permissions.
            </p>

            <div style={{ marginBottom: '1rem' }}>
              {owners.map((owner) => (
                <div key={owner.id} className="list-row">
                  <div>
                    <div style={{ fontWeight: 600 }}>{owner.fullName}</div>
                    <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                      {owner.email}
                    </div>
                  </div>
                  <span className="badge badge-success">Owner</span>
                </div>
              ))}
            </div>

            {owners.length < 2 ? (
              <form onSubmit={handleCreatePartnerInvite} className="form-stack">
                <div className="form-field">
                  <label htmlFor="partner-email" className="form-label">
                    Partner&apos;s email (optional restriction)
                  </label>
                  <input
                    id="partner-email"
                    type="email"
                    className="form-input"
                    placeholder="partner@example.com"
                    value={partnerEmail}
                    onChange={(e) => setPartnerEmail(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-sm">
                  Generate Partner Invite Link
                </button>
              </form>
            ) : (
              <div className="alert alert-info">
                Both partners are connected to this wedding registry.
              </div>
            )}

            {partnerInvite && (
              <div style={{ marginTop: '1rem' }}>
                <div className="form-label" style={{ marginBottom: '0.35rem' }}>
                  Single-use Partner Invite (expires {formatDateIST(partnerInvite.expiresAt)})
                </div>
                <div className="copy-box">
                  <span className="copy-code">{partnerInvite.inviteUrl}</span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={async () => {
                      await navigator.clipboard.writeText(partnerInvite.inviteUrl);
                      setCopiedPartnerLink(true);
                      setTimeout(() => setCopiedPartnerLink(false), 2000);
                    }}
                  >
                    {copiedPartnerLink ? 'Copied!' : 'Copy'}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'guests' && (
        <section className="card">
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.15rem' }}>Joined Guests</h2>
          {guests.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
              No guests have joined yet. Share your invitation link on WhatsApp to get started.
            </p>
          ) : (
            guests.map((guest) => (
              <div key={guest.id} className="list-row">
                <div>
                  <div style={{ fontWeight: 600 }}>{guest.guestName}</div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    {[guest.guestPhone, guest.guestEmail].filter(Boolean).join(' • ') ||
                      'No contact info provided'}{' '}
                    • Joined {formatDateIST(guest.joinedAt)}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    {guest.activeReservationsCount} active gift(s)
                  </span>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleRemoveGuest(guest.id, guest.guestName)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {tab === 'settings' && settingsForm && (
        <section className="card">
          <h2 style={{ margin: '0 0 1rem', fontSize: '1.15rem' }}>Wedding Settings</h2>
          <form onSubmit={handleSaveSettings} className="form-stack">
            <div className="form-field">
              <label htmlFor="s-name" className="form-label">
                Wedding title
              </label>
              <input
                id="s-name"
                type="text"
                required
                className="form-input"
                value={settingsForm.weddingName}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, weddingName: e.target.value })
                }
              />
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label htmlFor="s-p1" className="form-label">
                  Partner 1 name
                </label>
                <input
                  id="s-p1"
                  type="text"
                  required
                  className="form-input"
                  value={settingsForm.partner1Name}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, partner1Name: e.target.value })
                  }
                />
              </div>
              <div className="form-field">
                <label htmlFor="s-p2" className="form-label">
                  Partner 2 name
                </label>
                <input
                  id="s-p2"
                  type="text"
                  required
                  className="form-input"
                  value={settingsForm.partner2Name}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, partner2Name: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label htmlFor="s-date" className="form-label">
                  Wedding date
                </label>
                <input
                  id="s-date"
                  type="date"
                  required
                  className="form-input"
                  value={settingsForm.weddingDate}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, weddingDate: e.target.value })
                  }
                />
              </div>
              <div className="form-field">
                <label htmlFor="s-loc" className="form-label">
                  Location
                </label>
                <input
                  id="s-loc"
                  type="text"
                  required
                  className="form-input"
                  value={settingsForm.weddingLocation}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, weddingLocation: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label htmlFor="s-cover" className="form-label">
                  Cover image URL
                </label>
                <input
                  id="s-cover"
                  type="url"
                  className="form-input"
                  value={settingsForm.coverImageUrl}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, coverImageUrl: e.target.value })
                  }
                />
              </div>
              <div className="form-field">
                <label htmlFor="s-expiry" className="form-label">
                  Reservation expiry (days)
                </label>
                <input
                  id="s-expiry"
                  type="number"
                  min={1}
                  max={60}
                  required
                  className="form-input"
                  value={settingsForm.reservationExpiryDays}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      reservationExpiryDays: e.target.value
                    })
                  }
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="s-desc" className="form-label">
                Description
              </label>
              <textarea
                id="s-desc"
                rows={3}
                className="form-input"
                value={settingsForm.description}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, description: e.target.value })
                }
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleDeleteWedding}
              >
                Delete Wedding
              </button>
              <button
                type="submit"
                disabled={savingSettings}
                className="btn btn-primary"
              >
                {savingSettings ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </section>
      )}
    </main>
  );
};
