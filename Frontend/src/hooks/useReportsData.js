import { useQuery } from '@tanstack/react-query';
import api from '../services/api/apiClient';

export const useReports = (reportType = 'daily', date = '', fromDate = '', toDate = '') => {
    return useQuery({
        queryKey: ['reports', reportType, date, fromDate, toDate],
        queryFn: async () => {
            const params = new URLSearchParams({
                type: reportType,
                date: date || '',
                from: fromDate || '',
                to: toDate || ''
            });
            const res = await api.get(`/reports?${params.toString()}`);
            return res.data || res;
        },
        refetchOnWindowFocus: true,
        staleTime: 0
    });
};
