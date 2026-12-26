import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api/apiClient';

// Fetch a specific order's process sequence (backward compatible — single sequence per order)
export const useProcessSequence = (orderId) => {
    return useQuery({
        queryKey: ['process-sequence', orderId],
        queryFn: () => api.get(`/process-sequence/${orderId}`),
        enabled: !!orderId, // Only run if an orderId is provided
    });
};

// Fetch a specific order item's process sequence (for multi-size support)
export const useProcessSequenceByItem = (orderId, orderItemId) => {
    return useQuery({
        queryKey: ['process-sequence', orderId, orderItemId],
        queryFn: () => api.get(`/process-sequence/${orderId}?itemId=${orderItemId}`),
        enabled: !!orderId && !!orderItemId,
    });
};

// Fetch lightweight summaries (startDate, endDate, status, hasStarted) for all orders in org
export const useProcessSequenceSummaries = () => {
    return useQuery({
        queryKey: ['process-sequence-summaries'],
        queryFn: () => api.get('/process-sequence'),
        staleTime: 15 * 1000,
    });
};

// Fetch ALL process sequences for an order (multi-size: one per variant)
export const useAllProcessSequences = (orderId) => {
    return useQuery({
        queryKey: ['process-sequences-all', orderId],
        queryFn: async () => {
            const res = await api.get(`/process-sequence/${orderId}?mode=all`);
            return res.sequences || [];
        },
        enabled: !!orderId,
    });
};

export const useSaveProcessSequence = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({ orderId, sequence, orderItemId, sizeVariant, priority, rejectedUsage, routeCardMeta }) => {
            // Uses the centralized api client which auto-attaches the JWT auth token
            return api.post(`/process-sequence/${orderId}`, {
                steps: sequence,
                orderItemId,
                sizeVariant,
                priority,
                rejectedUsage,
                routeCardMeta
            });
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ['process-sequence', variables.orderId] });
            queryClient.invalidateQueries({ queryKey: ['process-sequences-all', variables.orderId] });
            queryClient.invalidateQueries({ queryKey: ['process-sequence-summaries'] });
            queryClient.invalidateQueries({ queryKey: ['process-step-names'] });
            queryClient.invalidateQueries({ queryKey: ['process-operators-by-step'] });
            queryClient.invalidateQueries({ queryKey: ['orders'] });
            queryClient.invalidateQueries({ queryKey: ['reports'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard_summary'] });
            if (variables.orderItemId) {
                queryClient.invalidateQueries({ queryKey: ['process-sequence', variables.orderId, variables.orderItemId] });
            }
        },
    });
};

// Send an order to Assembling — confirms rejected piece deductions and marks Ready for Assembly
export const useDispatchOrder = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({ orderId, action = 'send_to_assembly' }) => {
            return api.post(`/process-sequence/${orderId}`, { action });
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ['process-sequence', variables.orderId] });
            queryClient.invalidateQueries({ queryKey: ['process-sequences-all', variables.orderId] });
            queryClient.invalidateQueries({ queryKey: ['process-sequence-summaries'] });
            queryClient.invalidateQueries({ queryKey: ['orders'] });
            queryClient.invalidateQueries({ queryKey: ['assemblies'] });
            queryClient.invalidateQueries({ queryKey: ['inventory'] });
            queryClient.invalidateQueries({ queryKey: ['reports'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard_summary'] });
        },
    });
};

/**
 * Fetch all unique process step names across all orders.
 * Used by Settings → Process Access tab so admin can assign permissions
 * based on the ACTUAL step names that exist in the system.
 */
export const useAllProcessStepNames = () => {
    return useQuery({
        queryKey: ['process-step-names'],
        queryFn: async () => {
            const data = await api.get('/process-sequence/steps');
            return data.steps || [];
        },
        staleTime: 30 * 1000, // Cache for 30 seconds
    });
};

/**
 * Fetch previously entered Operator / Party names grouped by exact Process Name
 * (e.g. { MACHINING: ['JAKIR'], BUFF: ['Patel Buffing Works'] }).
 */
export const useProcessOperatorsByStep = () => {
    return useQuery({
        queryKey: ['process-operators-by-step'],
        queryFn: async () => {
            const data = await api.get('/process-sequence/operators');
            return data?.byProcess || {};
        },
        staleTime: 15 * 1000,
    });
};