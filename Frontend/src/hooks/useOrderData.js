import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import api from '../services/api/apiClient';

const fetchOrders = async () => {
    return await api.get('/orders');
};

const saveOrder = async (orderData) => {
    if (orderData._id) {
        return await api.put(`/orders/${orderData._id}`, orderData);
    } else {
        const { _id, ...postData } = orderData; // Remove empty _id
        return await api.post('/orders', postData);
    }
};

const deleteOrder = async (orderId) => {
    return await api.delete(`/orders/${orderId}`);
};

const invalidateOrderCaches = (queryClient) => {
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    queryClient.invalidateQueries({ queryKey: ['inventory'] });
    queryClient.invalidateQueries({ queryKey: ['stock-ledger'] });
    queryClient.invalidateQueries({ queryKey: ['process-sequence-summaries'] });
    queryClient.invalidateQueries({ queryKey: ['assemblies'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard_summary'] });
    queryClient.invalidateQueries({ queryKey: ['reports'] });
    queryClient.invalidateQueries({ queryKey: ['order-bom'] });
};

export const useOrders = () => {
    return useQuery({ queryKey: ['orders'], queryFn: fetchOrders });
};

export const useSaveOrder = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: saveOrder,
        onSuccess: () => invalidateOrderCaches(queryClient),
    });
};

export const useDeleteOrder = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: deleteOrder,
        onSuccess: () => invalidateOrderCaches(queryClient),
    });
};