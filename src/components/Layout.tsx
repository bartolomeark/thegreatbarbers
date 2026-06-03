import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export function Layout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();

  const dashboardPath =
    profile?.role === 'head'
      ? '/head'
      : profile?.role === 'barber'
        ? '/barber'
        : profile?.role === 'client'
          ? '/client'
          : null;

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-gold/30 bg-ink-soft/90 backdrop-blur sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <Link to="/" className="text-xl font-bold tracking-wide text-gold-light">
            thegreatbarbers
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link to="/book" className="hover:text-gold-light transition">
              Book
            </Link>
            {profile && (
              <Link to="/account/contact" className="hover:text-gold-light transition">
                Contact
              </Link>
            )}
            {dashboardPath && (
              <Link to={dashboardPath} className="hover:text-gold-light transition">
                Dashboard
              </Link>
            )}
            {profile ? (
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  navigate('/');
                }}
                className="px-3 py-1.5 rounded border border-gold/50 hover:bg-gold/10 transition"
              >
                Sign out
              </button>
            ) : (
              <Link
                to="/login"
                className="px-3 py-1.5 rounded bg-gold text-ink font-medium hover:bg-gold-light transition"
              >
                Login
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-gold/20 py-6 text-center text-sm text-cream/60">
        © {new Date().getFullYear()} The Great Barbers — Schedule with confidence
      </footer>
    </div>
  );
}
