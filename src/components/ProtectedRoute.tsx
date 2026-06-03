import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { hasValidContact } from '../pages/AccountContact';
import type { UserRole } from '../types';

export function ProtectedRoute({
  children,
  roles,
  requireContact = true,
}: {
  children: React.ReactNode;
  roles?: UserRole[];
  requireContact?: boolean;
}) {
  const { user, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <p className="text-gold animate-pulse">Loading…</p>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (roles && profile && !roles.includes(profile.role)) {
    return <Navigate to="/" replace />;
  }

  if (requireContact && profile && !hasValidContact(profile)) {
    const returnPath = encodeURIComponent(location.pathname);
    return <Navigate to={`/account/contact?return=${returnPath}`} replace />;
  }

  return <>{children}</>;
}
