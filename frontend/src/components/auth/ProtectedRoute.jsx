import { Navigate, Outlet, useLocation } from "react-router-dom";
import { PageTransition } from "../ui";
import { useAuth } from "../../context/AuthContext";
import { getDashboardPathForRole } from "../../utils/authRoutes";

function AuthLoadingView({ message = "Verifying your session..." }) {
  return (
    <main className="auth-guard-screen">
      <div className="auth-guard-card" role="status" aria-live="polite">
        <span className="loading-dot" aria-hidden="true" />
        <p>{message}</p>
      </div>
    </main>
  );
}

export function ProtectedRoute({ allowedRoles }) {
  const { user, role, loading, roleLoading, authError, signOut } = useAuth();
  const location = useLocation();

  if (loading || roleLoading) {
    return <AuthLoadingView message="Checking access permissions..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (authError || !role) {
    return (
      <main className="auth-guard-screen">
        <div className="auth-guard-card auth-guard-error" role="alert">
          <h2>Access Verification Failed</h2>
          <p>
            {authError ||
              "No verified role was found for your account in user_roles."}
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={() => signOut()}
          >
            Sign Out & Return to Login
          </button>
        </div>
      </main>
    );
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={getDashboardPathForRole(role)} replace />;
  }

  return (
    <PageTransition>
      <Outlet />
    </PageTransition>
  );
}

export function PublicOnlyRoute() {
  const { user, role, loading, roleLoading, roleCheckPending } = useAuth();

  if (loading || (roleLoading && !roleCheckPending)) {
    return <AuthLoadingView />;
  }

  if (user && role && !roleCheckPending) {
    return <Navigate to={getDashboardPathForRole(role)} replace />;
  }

  return (
    <PageTransition>
      <Outlet />
    </PageTransition>
  );
}

export function RoleHomeRedirect() {
  const { user, role, loading, roleLoading, authError } = useAuth();

  if (loading || roleLoading) {
    return <AuthLoadingView />;
  }

  if (!user || authError || !role) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={getDashboardPathForRole(role)} replace />;
}
