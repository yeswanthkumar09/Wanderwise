import { Link, Navigate, useLocation } from 'react-router-dom';
import { Button, ErrorState, LoadingState } from '@/components/ui';
import { getRoleHomeRoute, useAuthStore } from '@/stores/useAuthStore';

/**
 * Frontend UX route guard.
 * Note: Server-side RBAC middleware remains the authoritative security boundary.
 */
export function ProtectedRoute({ allowedRoles = null, children }) {
  const location = useLocation();
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);

  if (status === 'idle' || status === 'loading') {
    return (
      <div className="mx-auto max-w-wide px-4 sm:px-6 lg:px-8 py-12">
        <LoadingState count={2} />
      </div>
    );
  }

  if (status !== 'authenticated' || !user) {
    return <Navigate to="/auth/login" state={{ from: location.pathname }} replace />;
  }

  if (Array.isArray(allowedRoles) && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-narrow px-4 py-16 space-y-4">
        <ErrorState
          title="Access Restricted (403)"
          description={`Your account role (${user.role}) does not have permission to open this workspace.`}
        />
        <div className="flex justify-center">
          <Link to={getRoleHomeRoute(user.role)}>
            <Button variant="primary">Return to Your Workspace</Button>
          </Link>
        </div>
      </div>
    );
  }

  return children;
}
