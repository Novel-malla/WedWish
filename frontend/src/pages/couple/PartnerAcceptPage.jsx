import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatDateIST } from '../../utils/formatters.js';

export const PartnerAcceptPage = () => {
  const { code } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user, refreshUser } = useAuth();

  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest(`/invitations/${encodeURIComponent(code)}`)
      .then((data) => {
        if (!active) return;
        if (data.inviteType !== 'PARTNER') {
          setError('This link is not a partner co-owner invitation.');
        } else {
          setPreview(data);
        }
      })
      .catch((err) => {
        if (active) setError(err.message || 'Invalid or expired partner invitation.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [code]);

  const handleAccept = async () => {
    setAccepting(true);
    setError('');
    try {
      const res = await apiRequest(`/invitations/partner/${encodeURIComponent(code)}/accept`, {
        method: 'POST',
        auth: true
      });
      await refreshUser();
      navigate(`/dashboard/weddings/${res.wedding.id}`, { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to accept partner invitation.');
    } finally {
      setAccepting(false);
    }
  };

  if (loading) {
    return <div className="spinner-wrap">Loading partner invitation...</div>;
  }

  return (
    <main className="auth-page">
      <div className="card auth-card" style={{ maxWidth: '480px' }}>
        <span className="hero-badge">Partner Co-Owner Invitation</span>
        {error && (
          <div className="alert alert-error" style={{ marginTop: '1rem' }}>
            {error}
          </div>
        )}

        {preview?.wedding && (
          <>
            <h1 className="auth-title" style={{ marginTop: '0.5rem' }}>
              {preview.wedding.weddingName}
            </h1>
            <p className="auth-subtitle">
              {preview.wedding.partner1Name} &amp; {preview.wedding.partner2Name} •{' '}
              {formatDateIST(preview.wedding.weddingDate)} • {preview.wedding.weddingLocation}
            </p>

            {isAuthenticated ? (
              <div className="form-stack">
                <div className="alert alert-info">
                  Signed in as <strong>{user?.email}</strong>. Accepting grants full co-owner
                  permissions to manage gifts, reservations, and guests.
                </div>
                <button
                  type="button"
                  disabled={accepting}
                  onClick={handleAccept}
                  className="btn btn-primary btn-full"
                >
                  {accepting ? 'Joining as Partner...' : 'Accept Co-Owner Invitation'}
                </button>
              </div>
            ) : (
              <div className="form-stack">
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
                  Sign in or create your couple account to accept this co-owner invitation.
                </p>
                <Link
                  to="/login"
                  state={{ from: location }}
                  className="btn btn-primary btn-full"
                >
                  Sign In to Accept
                </Link>
                <Link
                  to="/register"
                  state={{ from: location }}
                  className="btn btn-secondary btn-full"
                >
                  Create Couple Account
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
};
