import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api/apiClient';

export function useBillingDocs(docType = 'all') {
    return useQuery({
        queryKey: ['billing', docType],
        queryFn: () => api.get(docType && docType !== 'all' ? `/billing?docType=${docType}` : '/billing'),
        staleTime: 1000 * 30,
    });
}

export function useCreateBillingDoc() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload) => api.post('/billing', payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['billing'] });
            queryClient.invalidateQueries({ queryKey: ['ledger'] });
            queryClient.invalidateQueries({ queryKey: ['inventory'] });
        },
    });
}

export function useUpdateBillingDoc() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ id, ...payload }) => api.put(`/billing/${id}`, payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['billing'] });
            queryClient.invalidateQueries({ queryKey: ['ledger'] });
        },
    });
}

export function useDeleteBillingDoc() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (id) => api.delete(`/billing/${id}`),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['billing'] });
            queryClient.invalidateQueries({ queryKey: ['ledger'] });
        },
    });
}

export function useLedgerData() {
    return useQuery({
        queryKey: ['ledger'],
        queryFn: () => api.get('/ledger'),
        staleTime: 1000 * 30,
    });
}

export function useCreateLedgerVoucher() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload) => api.post('/ledger', payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['ledger'] });
            queryClient.invalidateQueries({ queryKey: ['billing'] });
        },
    });
}

export function useDeleteLedgerVoucher() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (id) => api.delete(`/ledger/${id}`),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['ledger'] });
            queryClient.invalidateQueries({ queryKey: ['billing'] });
        },
    });
}
