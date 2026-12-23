import { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import api from '../services/api/apiClient';
import organizationApi from '../services/api/organizationApi';
import { AuthContext, ACTIONS } from './authStore';

const MODULE_LEVEL_ACTIONS = ['view', 'add', 'edit', 'delete', 'print', 'export', 'approve'];

export function AuthProvider({ children }) {
    const queryClient = useQueryClient();
    const [user, setUser] = useState(null);
    const [organizations, setOrganizations] = useState([]);
    const [activeOrg, setActiveOrg] = useState(null);
    const [inspectedOrgId, setInspectedOrgId] = useState(() => localStorage.getItem('rudra_inspected_org_id') || '');
    const [loading, setLoading] = useState(true);

    const logout = useCallback(() => {
        localStorage.removeItem('rudra_token');
        localStorage.removeItem('rudra_user');
        localStorage.removeItem('rudra_active_org_id');
        localStorage.removeItem('rudra_inspected_org_id');
        setUser(null);
        setOrganizations([]);
        setActiveOrg(null);
        setInspectedOrgId('');
    }, []);

    const refreshOrganizations = useCallback(async () => {
        try {
            const token = localStorage.getItem('rudra_token');
            if (!token) return [];
            const res = await organizationApi.getAll();
            const list = Array.isArray(res?.organizations) ? res.organizations : [];
            setOrganizations(list);

            const savedId = localStorage.getItem('rudra_active_org_id');
            const matchedSaved = savedId ? list.find((o) => String(o._id) === String(savedId)) : null;
            const resolved = matchedSaved || res?.activeOrganization || list.find((o) => o.isDefault) || list[0] || null;
            if (resolved?._id) {
                localStorage.setItem('rudra_active_org_id', String(resolved._id));
                setActiveOrg(resolved);
            }
            return list;
        } catch {
            return [];
        }
    }, []);

    const switchOrganization = useCallback((orgOrId) => {
        const targetId = typeof orgOrId === 'string' ? orgOrId : orgOrId?._id;
        if (!targetId) return;
        const found = organizations.find((o) => String(o._id) === String(targetId)) || (typeof orgOrId === 'object' ? orgOrId : null);
        localStorage.setItem('rudra_active_org_id', String(targetId));
        if (found) setActiveOrg(found);
        queryClient.invalidateQueries();
    }, [organizations, queryClient]);

    const enterOrgWorkspace = useCallback((orgOrId) => {
        const targetId = typeof orgOrId === 'string' ? orgOrId : orgOrId?._id;
        if (!targetId) return;
        const found = organizations.find((o) => String(o._id) === String(targetId)) || (typeof orgOrId === 'object' ? orgOrId : null);
        localStorage.setItem('rudra_inspected_org_id', String(targetId));
        localStorage.setItem('rudra_active_org_id', String(targetId));
        setInspectedOrgId(String(targetId));
        if (found) setActiveOrg(found);
        queryClient.invalidateQueries();
    }, [organizations, queryClient]);

    const exitToMainAdmin = useCallback(() => {
        localStorage.removeItem('rudra_inspected_org_id');
        setInspectedOrgId('');
        queryClient.invalidateQueries();
    }, [queryClient]);

    const refreshUser = useCallback(async () => {
        try {
            const token = localStorage.getItem('rudra_token');
            if (!token) return null;

            const res = await api.get('/users/me');
            const payload = res?.data || res;
            const freshUser = payload?.user || payload;
            const freshToken = payload?.token;

            if (freshUser && (freshUser.id || freshUser._id)) {
                if (freshToken) {
                    localStorage.setItem('rudra_token', freshToken);
                }
                localStorage.setItem('rudra_user', JSON.stringify(freshUser));
                setUser(freshUser);
                await refreshOrganizations();
                return freshUser;
            }
            return null;
        } catch (err) {
            if (err.message?.includes('deactivated') || err.message?.includes('403')) {
                logout();
                window.location.href = '/login';
            }
            console.error('Failed to refresh user:', err);
            return null;
        }
    }, [logout, refreshOrganizations]);

    useEffect(() => {
        const initAuth = async () => {
            try {
                const savedUser = localStorage.getItem('rudra_user');
                const savedToken = localStorage.getItem('rudra_token');
                if (savedUser && savedToken) {
                    setUser(JSON.parse(savedUser));
                    if (window.location.pathname !== '/login') {
                        await refreshUser();
                    }
                }
            } catch {
                localStorage.removeItem('rudra_user');
                localStorage.removeItem('rudra_token');
            } finally {
                setLoading(false);
            }
        };
        initAuth();
    }, [refreshUser]);

    useEffect(() => {
        const handleFocus = () => {
            if (localStorage.getItem('rudra_token') && window.location.pathname !== '/login') {
                refreshUser();
            }
        };
        window.addEventListener('focus', handleFocus);
        return () => window.removeEventListener('focus', handleFocus);
    }, [refreshUser]);

    const login = async (email, password) => {
        const res = await api.post('/auth/login', { email, password });
        const data = res.data || res;

        localStorage.setItem('rudra_token', data.token);
        localStorage.setItem('rudra_user', JSON.stringify(data.user));
        localStorage.removeItem('rudra_inspected_org_id');
        setInspectedOrgId('');
        if (data.user?.defaultOrganizationId) {
            localStorage.setItem('rudra_active_org_id', String(data.user.defaultOrganizationId));
        } else {
            localStorage.removeItem('rudra_active_org_id');
        }
        setUser(data.user);
        await refreshOrganizations();

        return data.user;
    };

    const hasPermission = (module, action) => {
        if (!user) return false;
        if (user.role === 'super_admin') return true;
        if (!module) return true;

        const targetModule = String(module).trim().toLowerCase();
        if (
            Array.isArray(activeOrg?.enabledModules) &&
            activeOrg.enabledModules.length > 0 &&
            !['dashboard', 'settings', 'admin'].includes(targetModule)
        ) {
            const orgAllowed = activeOrg.enabledModules.some(
                (m) => String(m).trim().toLowerCase() === targetModule
            );
            if (!orgAllowed) return false;
        }

        const permsObj =
            user.permissions instanceof Map
                ? Object.fromEntries(user.permissions)
                : user.permissions || {};

        const targetAction = String(action || 'view').trim().toLowerCase();

        // Collect permissions from any matching key regardless of case ('BOM' and 'bom')
        const matchingKeys = Object.keys(permsObj).filter(
            k => k.trim().toLowerCase() === targetModule
        );

        const combinedPerms = matchingKeys.flatMap(k =>
            Array.isArray(permsObj[k]) ? permsObj[k] : []
        );

        const normalizedPerms = combinedPerms.map(p => String(p).trim().toLowerCase());

        if (targetModule === 'process' && targetAction === 'edit' && normalizedPerms.includes('add')) {
            return true;
        }

        return normalizedPerms.includes(targetAction);
    };

    /**
     * Step-level RBAC check for ProcessModule:
     * 1. Super Admin always has access.
     * 2. If specific steps are assigned in Settings -> Process Access (e.g. 'Cutting', 'Drilling', 'test'),
     *    checks if this step matches any assigned step (exact or stage-part match).
     * 3. If no specific steps were restricted in Tab 3, falls back to checking if the user has 'add' or 'edit' on Process.
     */
    const hasProcessStepPermission = (stepName) => {
        if (!user || !stepName) return false;
        if (user.role === 'super_admin') return true;

        const permsObj =
            user.permissions instanceof Map
                ? Object.fromEntries(user.permissions)
                : user.permissions || {};

        const matchingKeys = Object.keys(permsObj).filter(
            k => k.trim().toLowerCase() === 'process'
        );
        const rawProcessPerms = matchingKeys.flatMap(k =>
            Array.isArray(permsObj[k]) ? permsObj[k] : []
        );

        const processPerms = rawProcessPerms.map(p => String(p).trim().toLowerCase());
        const assignedStepNames = processPerms.filter(p => !MODULE_LEVEL_ACTIONS.includes(p));

        const cleanStepName = String(stepName).trim().toLowerCase();
        // Strip size suffix like "Round Dabi - Turning (4mm)" -> ["round dabi", "turning"]
        const withoutParens = cleanStepName.replace(/\([^)]*\)/g, '').trim();
        const stepParts = withoutParens.split(' - ').map(s => s.trim());

        if (assignedStepNames.length > 0) {
            return assignedStepNames.some(
                perm =>
                    cleanStepName === perm ||
                    withoutParens === perm ||
                    stepParts.includes(perm)
            );
        }

        return processPerms.includes('add') || processPerms.includes('edit');
    };

    const isAdmin = user?.role === 'super_admin';
    const inspectedOrg = isAdmin && inspectedOrgId
        ? (organizations.find((o) => String(o._id) === String(inspectedOrgId)) || activeOrg)
        : null;
    const isInspectingOrg = Boolean(isAdmin && inspectedOrgId);

    return (
        <AuthContext.Provider
            value={{
                user,
                organizations,
                activeOrg,
                inspectedOrg,
                isInspectingOrg,
                switchOrganization,
                enterOrgWorkspace,
                exitToMainAdmin,
                refreshOrganizations,
                login,
                logout,
                hasPermission,
                hasProcessStepPermission,
                refreshUser,
                isAdmin,
                loading
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}