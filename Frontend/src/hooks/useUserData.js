import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import userApi from '../services/api/userApi';

const syncBomPerms = (permissions) => {
    if (!permissions) return permissions;
    const normalized = { ...permissions };
    if (normalized.BOM !== undefined || normalized.bom !== undefined) {
        const bomPerms = Array.from(new Set([
            ...(Array.isArray(normalized.BOM) ? normalized.BOM : []),
            ...(Array.isArray(normalized.bom) ? normalized.bom : [])
        ]));
        normalized.BOM = bomPerms;
        normalized.bom = bomPerms;
    }
    return normalized;
};

/** Fetch all users (super_admin only) */
export const useUsers = () => {
    return useQuery({
        queryKey: ['users'],
        queryFn: () => userApi.getAll(),
    });
};

/** Fetch the current user's fresh profile from DB */
export const useCurrentUser = () => {
    return useQuery({
        queryKey: ['currentUser'],
        queryFn: () => userApi.getMe(),
        staleTime: 10 * 1000,
    });
};

/** Create a new ERP user account */
export const useCreateUser = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (userData) => userApi.create({
            ...userData,
            ...(userData.permissions ? { permissions: syncBomPerms(userData.permissions) } : {}),
        }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['users'] });
            queryClient.invalidateQueries({ queryKey: ['organizations'] });
        },
    });
};

/** Dynamically update any ERP user (profile, role, orgs, password, permissions, status) */
export const useUpdateUser = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ userId, ...data }) => userApi.update(userId, {
            ...data,
            ...(data.permissions ? { permissions: syncBomPerms(data.permissions) } : {}),
        }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['users'] });
            queryClient.invalidateQueries({ queryKey: ['currentUser'] });
            queryClient.invalidateQueries({ queryKey: ['organizations'] });
        },
    });
};

/** Update a user's permissions */
export const useUpdatePermissions = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ userId, permissions }) =>
            userApi.updatePermissions(userId, syncBomPerms(permissions)),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['users'] });
            queryClient.invalidateQueries({ queryKey: ['currentUser'] });
        },
    });
};

/** Deactivate or permanently delete a user */
export const useDeleteUser = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (arg) => {
            const userId = typeof arg === 'object' ? arg.userId : arg;
            const permanent = typeof arg === 'object' ? Boolean(arg.permanent) : false;
            return permanent ? userApi.removePermanently(userId) : userApi.deactivate(userId);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['users'] });
            queryClient.invalidateQueries({ queryKey: ['organizations'] });
        },
    });
};

/** Reactivate a deactivated user */
export const useReactivateUser = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (userId) => userApi.reactivate(userId),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['users'] });
        },
    });
};
