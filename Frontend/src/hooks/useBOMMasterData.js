import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api/apiClient';

export const useBOMs = () => {
    return useQuery({
        queryKey: ['boms'],
        queryFn: async () => {
            const res = await api.get('/bom');
            return res.data || res;
        }
    });
};

export const useSaveBOM = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (bomData) => {
            const targetId = bomData._versionSourceId || bomData._id;
            if (targetId) {
                const payload = { ...bomData };
                delete payload._versionSourceId;
                delete payload._isNewVersionClone;
                return await api.put(`/bom/${targetId}`, payload);
            }
            const payload = { ...bomData };
            delete payload._id;
            delete payload._versionSourceId;
            delete payload._isNewVersionClone;
            return await api.post('/bom', payload);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['boms'] });
            queryClient.invalidateQueries({ queryKey: ['order-bom'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard_summary'] });
        }
    });
};

export const useDeleteBOM = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id) => await api.delete(`/bom/${id}`),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['boms'] });
            queryClient.invalidateQueries({ queryKey: ['order-bom'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard_summary'] });
        }
    });
};