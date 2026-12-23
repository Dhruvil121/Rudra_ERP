import { useAuth } from '../../context/authStore';
import Dashboard from '../../pages/Dashboard';
import MainAdminDashboard from '../../pages/MainAdminDashboard';

export function HomeEntry() {
    const { user, isInspectingOrg } = useAuth();

    if (user?.role === 'super_admin' && !isInspectingOrg) {
        return <MainAdminDashboard />;
    }

    return <Dashboard />;
}
