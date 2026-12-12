import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { buildWhatsAppShareUrl, formatDateIST } from '../../utils/formatters.js';
import { useDocumentTitle } from '../../utils/useDocumentTitle.js';

const EMPTY_FORM = {
  weddingName: '',
  partner1Name: '',
  partner2Name: '',
  weddingDate: '',
  weddingLocation: '',
  description: '',
  coverImageUrl: '',
  reservationExpiryDays: 7
};

export const CoupleDashboardPage = () => {
  useDocumentTitle('Couple Dashboard');
  const { user, refreshUser } = useAuth();
  const [weddings, setWeddings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  const loadWeddings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/weddings', { auth: true });
      setWeddings(data.weddings || []);
    } catch (err) {
      setError(err.message || 'Unable to load weddings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWeddings();
  }, [loadWeddings]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    try {
      await apiRequest('/weddings', {
        method: 'POST',
        auth: true,
        body: {
          ...form,
          description: form.description.trim() || undefined,
          coverImageUrl: form.coverImageUrl.trim() || undefined,
          reservationExpiryDays: Number(form.reservationExpiryDays)
        }
      });
      setForm(EMPTY_FORM);
      setShowCreateForm(false);
      await Promise.all([loadWeddings(), refreshUser()]);
    } catch (err) {
      setFormError(err.message || 'Failed to create wedding.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (wedding) => {
    try {
      await navigator.clipboard.writeText(wedding.invitationUrl);
      setCopiedId(wedding.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <main className="container" style={{ padding: '2rem 1rem 3rem' }}>
      <div className="page-header">
        <div>
          <span className="hero-badge">Couple Workspace</span>
          <h1 className="auth-title" style={{ marginTop: '0.35rem' }}>
            Namaste, {user?.full_name}
          </h1>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            Manage your wedding registries, invitation links, and co-owner access.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowCreateForm((prev) => !prev)}
        >
          {showCreateForm ? 'Close Form' : '+ Create Wedding'}
        </button>
      </div>

      {showCreateForm && (
        <section className="card" style={{ marginBottom: '1.75rem' }}>
          <h2 style={{ margin: '0 0 1rem', fontSize: '1.2rem' }}>Create a New Wedding</h2>

          {formError && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
              {formError}
            </div>
          )}

          <form onSubmit={handleCreate} className="form-stack">
            <div className="form-field">
              <label htmlFor="w-name" className="form-label">
                Wedding title *
              </label>
              <input
                id="w-name"
                type="text"
                required
                className="form-input"
                placeholder="Aarav & Meera's Wedding"
                value={form.weddingName}
                onChange={(e) => setForm({ ...form, weddingName: e.target.value })}
              />
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label htmlFor="w-p1" className="form-label">
                  Partner 1 name *
                </label>
                <input
                  id="w-p1"
                  type="text"
                  required
                  className="form-input"
                  placeholder="Aarav Sharma"
                  value={form.partner1Name}
                  onChange={(e) => setForm({ ...form, partner1Name: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="w-p2" className="form-label">
                  Partner 2 name *
                </label>
                <input
                  id="w-p2"
                  type="text"
                  required
                  className="form-input"
                  placeholder="Meera Kapoor"
                  value={form.partner2Name}
                  onChange={(e) => setForm({ ...form, partner2Name: e.target.value })}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label htmlFor="w-date" className="form-label">
                  Wedding date *
                </label>
                <input
                  id="w-date"
                  type="date"
                  required
                  className="form-input"
                  value={form.weddingDate}
                  onChange={(e) => setForm({ ...form, weddingDate: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="w-location" className="form-label">
                  Wedding location *
                </label>
                <input
                  id="w-location"
                  type="text"
                  required
                  className="form-input"
                  placeholder="Jaipur, Rajasthan"
                  value={form.weddingLocation}
                  onChange={(e) => setForm({ ...form, weddingLocation: e.target.value })}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label htmlFor="w-cover" className="form-label">
                  Cover image URL (optional)
                </label>
                <input
                  id="w-cover"
                  type="url"
                  className="form-input"
                  placeholder="https://images.example.com/wedding.jpg"
                  value={form.coverImageUrl}
                  onChange={(e) => setForm({ ...form, coverImageUrl: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="w-expiry" className="form-label">
                  Reservation expiry (days)
                </label>
                <input
                  id="w-expiry"
                  type="number"
                  min={1}
                  max={60}
                  required
                  className="form-input"
                  value={form.reservationExpiryDays}
                  onChange={(e) =>
                    setForm({ ...form, reservationExpiryDays: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="w-desc" className="form-label">
                Welcome message for guests (optional)
              </label>
              <textarea
                id="w-desc"
                rows={3}
                className="form-input"
                placeholder="Your presence is the greatest gift! If you'd like to pick something for our new home, browse below."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowCreateForm(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="btn btn-primary">
                {submitting ? 'Creating...' : 'Create Wedding Registry'}
              </button>
            </div>
          </form>
        </section>
      )}

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="spinner-wrap">Loading your weddings...</div>
      ) : weddings.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <h2 style={{ margin: '0 0 0.5rem', fontFamily: 'var(--font-serif)', fontSize: '1.7rem' }}>
            No wedding registry yet
          </h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '460px', margin: '0 auto 1.25rem' }}>
            Create your first wedding registry in under a minute and get a WhatsApp-ready invite
            link for your friends and family.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowCreateForm(true)}
          >
            + Create Your First Wedding
          </button>
        </div>
      ) : (
        <section className="cards-grid">
          {weddings.map((wedding) => (
            <article key={wedding.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.25rem', fontFamily: 'var(--font-serif)' }}>
                    {wedding.weddingName}
                  </h2>
                  <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                    {wedding.partner1Name} &amp; {wedding.partner2Name}
                  </div>
                </div>
                <span
                  className={
                    wedding.invitationsEnabled ? 'badge badge-success' : 'badge badge-warning'
                  }
                >
                  {wedding.invitationsEnabled ? 'Invites Active' : 'Invites Paused'}
                </span>
              </div>

              <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                <div>Date: {formatDateIST(wedding.weddingDate)}</div>
                <div>Location: {wedding.weddingLocation}</div>
              </div>

              <div className="copy-box">
                <span className="copy-code">{wedding.invitationUrl}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleCopy(wedding)}
                >
                  {copiedId === wedding.id ? 'Copied!' : 'Copy'}
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: 'auto' }}>
                <Link
                  to={`/dashboard/weddings/${wedding.id}`}
                  className="btn btn-primary btn-sm"
                  style={{ flex: 1 }}
                >
                  Manage Wedding
                </Link>
                <a
                  href={buildWhatsAppShareUrl({
                    weddingName: wedding.weddingName,
                    invitationUrl: wedding.invitationUrl
                  })}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary btn-sm"
                >
                  Share on WhatsApp
                </a>
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
};
