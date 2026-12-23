import { useQuery } from '@tanstack/react-query';
import mainAdminApi from '../services/api/mainAdminApi';

export function useMainAdminOverview(enabled = true) {
    return useQuery({
        queryKey: ['main-admin-overview'],
        queryFn: mainAdminApi.getOverview,
        enabled,
        refetchInterval: 30000,
    });
}
