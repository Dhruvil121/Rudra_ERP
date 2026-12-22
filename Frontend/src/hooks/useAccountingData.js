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
            queryClient.invalidateQueries({ queryKey: ['stock-ledger'] });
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
            queryClient.invalidateQueries({ queryKey: ['inventory'] });
            queryClient.invalidateQueries({ queryKey: ['stock-ledger'] });
        },
    });
}

export function useLedgerData(params = {}) {
    const qs = new URLSearchParams();
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    const queryString = qs.toString();

    return useQuery({
        queryKey: ['ledger', queryString],
        queryFn: () => api.get(queryString ? `/ledger?${queryString}` : '/ledger'),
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

export function useVoucherSetup() {
    return useQuery({
        queryKey: ['voucher-setup'],
        queryFn: () => api.get('/voucher-setup'),
        staleTime: 1000 * 60 * 5,
    });
}

export function useSaveVoucherSetup() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload) => api.put('/voucher-setup', payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['voucher-setup'] });
        },
    });
}

export function useStockLedger(params = {}) {
    const qs = new URLSearchParams();
    if (params.subItemId) qs.set('subItemId', params.subItemId);
    else if (params.itemCode) qs.set('itemCode', params.itemCode);
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    const queryString = qs.toString();

    return useQuery({
        queryKey: ['stock-ledger', queryString],
        queryFn: () => api.get(queryString ? `/stock-ledger?${queryString}` : '/stock-ledger'),
        staleTime: 1000 * 20,
    });
}

