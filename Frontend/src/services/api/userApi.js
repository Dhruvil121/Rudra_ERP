import api from './apiClient';

/**
 * User & Admin management API methods — require super_admin JWT.
 */
export const userApi = {
    getAll: () => api.get('/users'),
    getMe: () => api.get('/users/me'),

    /** Create an ERP user with role, org access & initial permissions */
    create: (payload) => api.post('/users', payload),

    /** Dynamically update profile, role, password reset, active flag, orgs, or permissions */
    update: (userId, data) => api.put(`/users/${userId}`, data),

    updatePermissions: (userId, permissions) =>
        api.put(`/users/${userId}`, { permissions }),

    deactivate: (userId) => api.delete(`/users/${userId}`),

    removePermanently: (userId) => api.delete(`/users/${userId}?permanent=true`),

    reactivate: (userId) => api.put(`/users/${userId}`, { isActive: true }),
};

export default userApi;
