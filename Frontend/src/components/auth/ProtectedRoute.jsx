import { Navigate, Outlet } from 'react-router-dom';
import { useAuth, ACTIONS } from '../../context/authStore';

export function ProtectedRoute({ module, requireMainAdmin = false }) {
    const { user, hasPermission, loading } = useAuth();

    // Wait while localStorage session is being restored on page refresh
    if (loading) return null;

    if (!user) return <Navigate to="/login" replace />;

    if (requireMainAdmin && user.role !== 'super_admin') {
        return <Navigate to="/" replace />;
    }

    // Always normalize module key to lowercase so "BOM" matches "bom" in user.permissions
    if (module) {
        const key = module.toLowerCase();
        const allowed =
            key === 'dispatch'
                ? hasPermission('dispatch', ACTIONS.VIEW) ||
                  hasPermission('assembling', ACTIONS.VIEW) ||
                  hasPermission('order', ACTIONS.VIEW)
                : hasPermission(key, ACTIONS.VIEW);
        if (!allowed) {
            return <Navigate to="/" replace />;
        }
    }

    return <Outlet />;
}
