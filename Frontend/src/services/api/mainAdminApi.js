import api from './apiClient';

const mainAdminApi = {
    getOverview: () => api.get('/main-admin/overview'),
};

export default mainAdminApi;
