import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useGuest } from '../../context/GuestContext.jsx';

export const Navbar = () => {
  const { isAuthenticated, user, logout } = useAuth();
  const { isGuestAuthenticated, guest, joinedWeddings } = useGuest();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const firstGuestWedding = joinedWeddings[0]?.wedding;
  const isGuestRoute =
    pathname.startsWith('/wedding/') || pathname.startsWith('/guest/');

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand-logo">
          WedWish
          <span className="brand-pill">India</span>
        </Link>

        <nav className="nav-actions" aria-label="Primary navigation">
          {isAuthenticated ? (
            <>
              <Link to="/dashboard" className="btn btn-ghost nav-truncate">
                {user?.full_name || 'Dashboard'}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-secondary"
              >
                Sign out
              </button>
            </>
          ) : isGuestRoute ? (
            isGuestAuthenticated && firstGuestWedding ? (
              <Link
                to={`/guest/weddings/${firstGuestWedding.id}`}
                className="nav-guest-pill nav-truncate"
              >
                Guest: {guest?.displayName}
              </Link>
            ) : (
              <span className="nav-guest-pill">Guest Invite</span>
            )
          ) : (
            <>
              {isGuestAuthenticated && firstGuestWedding && (
                <Link
                  to={`/guest/weddings/${firstGuestWedding.id}`}
                  className="btn btn-ghost nav-truncate hide-sm"
                >
                  {firstGuestWedding.weddingName}
                </Link>
              )}
              <Link to="/login" className="btn btn-ghost">
                <span className="hide-xs">Couple </span>Login
              </Link>
              <Link to="/register" className="btn btn-primary">
                Create<span className="hide-xs"> Registry</span>
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
};
