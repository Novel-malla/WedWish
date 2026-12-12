import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../../api/client.js';
import { useGuest } from '../../context/GuestContext.jsx';
import { formatDateIST } from '../../utils/formatters.js';
import { useDocumentTitle } from '../../utils/useDocumentTitle.js';

export const InviteJoinPage = () => {
  const { code } = useParams();
  const navigate = useNavigate();
  const { guest, refreshGuestSession } = useGuest();

  const [preview, setPreview] = useState(null);
  useDocumentTitle(
    preview?.wedding?.weddingName
      ? `${preview.wedding.weddingName} Invitation`
      : 'Wedding Invitation'
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');

    apiRequest(`/invitations/${encodeURIComponent(code)}`)
      .then((data) => {
        if (!active) return;
        setPreview(data);
        if (data.alreadyJoined && data.wedding?.id) {
          navigate(`/guest/weddings/${data.wedding.id}`, { replace: true });
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err.message || 'This invitation link is invalid or expired.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [code, navigate]);

  useEffect(() => {
    if (guest?.displayName && !name) {
      setName(guest.displayName);
    }
    if (guest?.phone && !phone) {
      setPhone(guest.phone);
    }
    if (guest?.email && !email) {
      setEmail(guest.email);
    }
  }, [guest, name, phone, email]);

  const handleJoin = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitting(true);

    try {
      const result = await apiRequest(`/invitations/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        body: {
          name,
          phone: phone.trim() || undefined,
          email: email.trim() || undefined
        }
      });
      await refreshGuestSession();
      navigate(`/guest/weddings/${result.wedding.id}`, { replace: true });
    } catch (err) {
      setSubmitError(err.message || 'Could not join this wedding registry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="spinner-wrap">Opening your wedding invitation...</div>;
  }

  if (loadError) {
    return (
      <main className="auth-page">
        <div className="card auth-card" style={{ textAlign: 'center' }}>
          <h1 className="auth-title">Invitation Unavailable</h1>
          <p className="auth-subtitle">{loadError}</p>
          <Link to="/" className="btn btn-secondary">
            Return to WedWish Home
          </Link>
        </div>
      </main>
    );
  }

  const wedding = preview?.wedding;

  return (
    <main className="auth-page">
      <div className="card auth-card" style={{ maxWidth: '500px' }}>
        {wedding?.coverImageUrl && (
          <img
            src={wedding.coverImageUrl}
            alt={wedding.weddingName}
            style={{
              width: '100%',
              height: '180px',
              objectFit: 'cover',
              borderRadius: 'var(--radius-sm)',
              marginBottom: '1rem'
            }}
          />
        )}

        <span className="hero-badge">Wedding Gift Registry Invitation</span>
        <h1 className="auth-title" style={{ marginTop: '0.35rem' }}>
          {wedding?.weddingName}
        </h1>
        <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0.75rem' }}>
          {wedding?.partner1Name} &amp; {wedding?.partner2Name} •{' '}
          {formatDateIST(wedding?.weddingDate)} • {wedding?.weddingLocation}
        </p>

        {wedding?.description && (
          <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
            {wedding.description}
          </p>
        )}

        {!preview?.invitationsEnabled ? (
          <div className="alert alert-error">
            The couple has temporarily paused new guest joins via this link.
          </div>
        ) : (
          <>
            <div className="alert alert-info" style={{ marginBottom: '1rem' }}>
              No account or password needed. Enter your name to view the wishlist and reserve a
              gift.
            </div>

            {submitError && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
                {submitError}
              </div>
            )}

            <form onSubmit={handleJoin} className="form-stack">
              <div className="form-field">
                <label htmlFor="guest-name" className="form-label">
                  Your full name *
                </label>
                <input
                  id="guest-name"
                  type="text"
                  required
                  className="form-input"
                  placeholder="Rohan Deshmukh"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label htmlFor="guest-phone" className="form-label">
                  Mobile number (optional)
                </label>
                <input
                  id="guest-phone"
                  type="tel"
                  className="form-input"
                  placeholder="+91 98765 43210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <span className="form-hint">
                  Shared only with the couple if you reserve a gift.
                </span>
              </div>

              <div className="form-field">
                <label htmlFor="guest-email" className="form-label">
                  Email address (optional)
                </label>
                <input
                  id="guest-email"
                  type="email"
                  className="form-input"
                  placeholder="rohan@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <button type="submit" disabled={submitting} className="btn btn-primary btn-full">
                {submitting ? 'Joining registry...' : 'View Gift Registry'}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
};
