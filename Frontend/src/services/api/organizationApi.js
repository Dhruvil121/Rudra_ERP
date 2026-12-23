import api from './apiClient';

export const organizationApi = {
    getAll: () => api.get('/organizations'),
    create: (payload) => api.post('/organizations', payload),
    update: (id, payload) => api.put(`/organizations/${id}`, payload),
    remove: (id) => api.delete(`/organizations/${id}`),
};

export default organizationApi;
