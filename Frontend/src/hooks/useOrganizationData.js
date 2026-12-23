import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import organizationApi from '../services/api/organizationApi';

export const useOrganizations = (enabled = true) => {
    return useQuery({
        queryKey: ['organizations'],
        queryFn: () => organizationApi.getAll(),
        enabled,
        staleTime: 30 * 1000,
    });
};

export const useCreateOrganization = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload) => organizationApi.create(payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['organizations'] });
        },
    });
};

export const useUpdateOrganization = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ id, ...payload }) => organizationApi.update(id, payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['organizations'] });
        },
    });
};

export const useDeleteOrganization = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (id) => organizationApi.remove(id),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['organizations'] });
        },
    });
};
