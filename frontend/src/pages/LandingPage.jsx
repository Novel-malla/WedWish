import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export const LandingPage = () => {
  const { isAuthenticated } = useAuth();

  return (
    <main className="container">
      <section className="hero">
        <span className="hero-badge">Built for Indian Weddings • ₹ INR • WhatsApp-Ready</span>
        <h1 className="hero-title">
          Gifts you will truly love, without the awkward duplicates.
        </h1>
        <p className="hero-subtitle">
          Curate your wedding wishlist together as a couple, share one simple link on WhatsApp,
          and let friends and family reserve gifts without creating an account.
        </p>

        <div className="hero-actions">
          {isAuthenticated ? (
            <Link to="/dashboard" className="btn btn-primary">
              Go to Couple Dashboard
            </Link>
          ) : (
            <>
              <Link to="/register" className="btn btn-primary">
                Start Your Registry Free
              </Link>
              <Link to="/login" className="btn btn-secondary">
                Sign In as a Couple
              </Link>
            </>
          )}
        </div>
      </section>

      <section className="feature-grid">
        <article className="card">
          <h2 className="feature-title">Zero Guest Friction</h2>
          <p className="feature-desc">
            Guests open your invite link, enter their name, and browse immediately—no passwords or
            sign-up forms required.
          </p>
        </article>
        <article className="card">
          <h2 className="feature-title">No Duplicate Gifts</h2>
          <p className="feature-desc">
            Atomic reservations lock gifts the moment a guest confirms, with automatic 7-day
            expiry so nothing stays stuck.
          </p>
        </article>
        <article className="card">
          <h2 className="feature-title">Private &amp; Thoughtful</h2>
          <p className="feature-desc">
            Only you and your partner see who reserved each gift. Other guests only see whether a
            gift is available or taken.
          </p>
        </article>
      </section>
    </main>
  );
};
