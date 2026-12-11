import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useGuest } from '../../context/GuestContext.jsx';

export const Navbar = () => {
  const { isAuthenticated, user, logout } = useAuth();
  const { isGuestAuthenticated, guest, joinedWeddings } = useGuest();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const firstGuestWedding = joinedWeddings[0]?.wedding;

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand-logo">
          WedWish
          <span className="brand-pill">India</span>
        </Link>

        <nav className="nav-actions">
          {isAuthenticated ? (
            <>
              <Link to="/dashboard" className="btn btn-ghost">
                {user?.full_name || 'Dashboard'}
              </Link>
              <button type="button" onClick={handleLogout} className="btn btn-secondary">
                Sign out
              </button>
            </>
          ) : (
            <>
              {isGuestAuthenticated && firstGuestWedding && (
                <Link
                  to={`/guest/weddings/${firstGuestWedding.id}`}
                  className="btn btn-ghost"
                >
                  {guest?.displayName}: {firstGuestWedding.weddingName}
                </Link>
              )}
              <Link to="/login" className="btn btn-ghost">
                Couple Login
              </Link>
              <Link to="/register" className="btn btn-primary">
                Create Registry
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
};
