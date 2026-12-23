import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Shield, Building2, Users, Plus, ArrowRight, Power, Search,
    Loader2, Package, Boxes, UserCheck, AlertCircle, Sliders
} from 'lucide-react';
import { useAuth } from '../context/authStore';
import { useMainAdminOverview } from '../hooks/useMainAdminData';
import { useUpdateOrganization } from '../hooks/useOrganizationData';
import { useCreateUser, useUpdateUser } from '../hooks/useUserData';
import { useAllProcessStepNames } from '../hooks/useProcessData';
import { useFeedback } from '../context/FeedbackContext';
import UserControlModal from '../components/settings/UserControlModal';
import { ROLE_BADGE_MAP } from '../components/settings/adminPresets';

export default function MainAdminDashboard() {
    const { user, enterOrgWorkspace } = useAuth();
    const navigate = useNavigate();
    const { showToast, showConfirm } = useFeedback();

    const { data, isLoading, isError, refetch } = useMainAdminOverview(user?.role === 'super_admin');
    const updateOrgMutation = useUpdateOrganization();
    const createUserMutation = useCreateUser();
    const updateUserMutation = useUpdateUser();
    const { data: activeProcessSteps = [] } = useAllProcessStepNames();

    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'suspended'
    const [showUserModal, setShowUserModal] = useState(false);

    if (user?.role !== 'super_admin') {
        return null;
    }

    const kpis = data?.kpis || {
        totalOrgs: 0,
        activeOrgs: 0,
        suspendedOrgs: 0,
        totalClientUsers: 0,
        activeClientUsers: 0,
        suspendedClientUsers: 0
    };
    const organizations = data?.organizations || [];
    const recentUsers = data?.recentUsers || [];

    const filteredOrgs = organizations.filter((org) => {
        if (statusFilter === 'active' && org.isActive === false) return false;
        if (statusFilter === 'suspended' && org.isActive !== false) return false;
        if (!searchTerm.trim()) return true;
        const q = searchTerm.trim().toLowerCase();
        return (
            org.name?.toLowerCase().includes(q) ||
            org.orgCode?.toLowerCase().includes(q) ||
            org.city?.toLowerCase().includes(q) ||
            org.shortName?.toLowerCase().includes(q)
        );
    });

    const handleToggleOrgStatus = async (org) => {
        if (org.isDefault) {
            showToast('Primary default organization stays active as fallback.', 'info');
            return;
        }
        const nextActive = org.isActive === false;
        const ok = await showConfirm({
            title: nextActive ? 'Activate Organization' : 'Suspend Organization',
            message: nextActive
                ? `Re-enable workspace "${org.orgCode} : ${org.name}" so its client users can sign in?`
                : `Suspend "${org.orgCode} : ${org.name}"? Client users assigned only to this organization will be blocked until reactivated.`,
            type: nextActive ? 'info' : 'danger',
            confirmText: nextActive ? 'Activate' : 'Suspend'
        });
        if (!ok) return;
        try {
            await updateOrgMutation.mutateAsync({ id: org._id, isActive: nextActive });
            showToast(nextActive ? `Activated "${org.name}"` : `Suspended "${org.name}"`, 'success');
            refetch();
        } catch (err) {
            showToast(err.message || 'Status update failed', 'error');
        }
    };

    const handleEnterOrg = (org) => {
        enterOrgWorkspace(org);
        showToast(`Entered client workspace: ${org.orgCode} : ${org.name}`, 'info');
    };

    return (
        <div className="space-y-4 w-full max-w-full min-w-0">
            {/* Top Platform Master Banner */}
            <div className="bg-[#0f2942] text-white rounded-xl p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-lg bg-teal-500/20 border border-teal-400/30 text-teal-300 shrink-0">
                        <Shield className="w-6 h-6" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-lg sm:text-xl font-black tracking-tight">
                                Main Admin Dashboard
                            </h1>
                            <span className="px-2 py-0.5 rounded bg-purple-500/30 border border-purple-300/40 text-purple-100 text-[10px] font-extrabold uppercase tracking-wider">
                                Main Admin (Super Admin)
                            </span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-300 mt-1">
                            Central platform control for all Client Organizations (e.g. Rudra Hardware Enterprise), module access, and ERP user accounts.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => navigate('/admin?tab=organizations&create=1')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-black cursor-pointer transition-colors"
                    >
                        <Plus className="w-4 h-4" /> + New Organization
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowUserModal(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-[#0f2942] hover:bg-slate-100 text-xs font-black cursor-pointer transition-colors"
                    >
                        <Users className="w-4 h-4" /> Create ERP User
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate('/admin')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold cursor-pointer transition-colors"
                    >
                        <Sliders className="w-4 h-4 text-teal-300" /> Full Control Panel
                    </button>
                </div>
            </div>

            {/* Platform KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white rounded-lg border border-slate-300 p-3.5 shadow-2xs">
                    <div className="text-[11px] font-extrabold text-slate-500 uppercase">Total Organizations</div>
                    <div className="text-2xl font-black text-[#0f2942] tabular-nums mt-1">{kpis.totalOrgs}</div>
                    <div className="text-[11px] font-semibold text-slate-500 mt-0.5">Isolated client workspaces</div>
                </div>
                <div className="bg-white rounded-lg border border-emerald-200 p-3.5 shadow-2xs">
                    <div className="text-[11px] font-extrabold text-emerald-700 uppercase">Active Clients</div>
                    <div className="text-2xl font-black text-emerald-700 tabular-nums mt-1">{kpis.activeOrgs}</div>
                    <div className="text-[11px] font-semibold text-emerald-600 mt-0.5">Running ERP access</div>
                </div>
                <div className="bg-white rounded-lg border border-rose-200 p-3.5 shadow-2xs">
                    <div className="text-[11px] font-extrabold text-rose-700 uppercase">Suspended Clients</div>
                    <div className="text-2xl font-black text-rose-700 tabular-nums mt-1">{kpis.suspendedOrgs}</div>
                    <div className="text-[11px] font-semibold text-rose-600 mt-0.5">Blocked from client sign-in</div>
                </div>
                <div className="bg-white rounded-lg border border-slate-300 p-3.5 shadow-2xs">
                    <div className="text-[11px] font-extrabold text-slate-500 uppercase">Client ERP Users</div>
                    <div className="text-2xl font-black text-slate-900 tabular-nums mt-1">{kpis.totalClientUsers}</div>
                    <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                        {kpis.activeClientUsers} Active • {kpis.suspendedClientUsers} Suspended
                    </div>
                </div>
            </div>

            {isLoading && (
                <div className="flex justify-center p-12 bg-white rounded-lg border border-slate-200">
                    <Loader2 className="w-7 h-7 animate-spin text-[#0d9488]" />
                </div>
            )}

            {isError && (
                <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" />
                    Failed to load Main Admin platform overview.
                </div>
            )}

            {!isLoading && !isError && (
                <>
                    {/* Client Organizations Control Section */}
                    <div className="bg-white rounded-xl border border-slate-300 p-4 shadow-2xs space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-200">
                            <div>
                                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                    <Building2 className="w-4 h-4 text-[#0d9488]" />
                                    Client Organizations ({organizations.length})
                                </h2>
                                <p className="text-xs text-slate-500">
                                    Select which client organization you want to enter, inspect, suspend, or configure.
                                </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <div className="relative min-w-[200px]">
                                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
                                    <input
                                        type="text"
                                        placeholder="Search client org or city..."
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md outline-none focus:border-[#0d9488]"
                                    />
                                </div>
                                <select
                                    value={statusFilter}
                                    onChange={(e) => setStatusFilter(e.target.value)}
                                    className="px-2.5 py-1.5 text-xs font-bold bg-slate-50 border border-slate-200 rounded-md"
                                >
                                    <option value="all">All Status</option>
                                    <option value="active">Active Only</option>
                                    <option value="suspended">Suspended Only</option>
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                            {filteredOrgs.map((org) => {
                                const m = org.metrics || {};
                                const isActiveOrg = org.isActive !== false;
                                return (
                                    <div
                                        key={org._id}
                                        className={`rounded-xl border p-4 space-y-3 transition-all ${
                                            isActiveOrg
                                                ? 'border-slate-300 bg-slate-50/40 hover:border-[#0d9488]'
                                                : 'border-rose-200 bg-rose-50/30 opacity-90'
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <div className="w-10 h-10 rounded-lg bg-[#0f2942] text-teal-300 font-black text-sm flex items-center justify-center shrink-0">
                                                    {org.orgCode}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <h3 className="text-sm font-black text-slate-900 truncate">{org.name}</h3>
                                                        {org.isDefault && (
                                                            <span className="px-1.5 py-0.5 text-[9px] font-extrabold bg-indigo-100 text-indigo-800 rounded uppercase">
                                                                Default Client
                                                            </span>
                                                        )}
                                                        <span
                                                            className={`px-1.5 py-0.5 text-[9px] font-extrabold rounded uppercase ${
                                                                isActiveOrg
                                                                    ? 'bg-emerald-100 text-emerald-800'
                                                                    : 'bg-rose-100 text-rose-800'
                                                            }`}
                                                        >
                                                            {isActiveOrg ? 'Active' : 'Suspended'}
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] text-slate-500">
                                                        FY {org.financialYear || '2026-2027'}
                                                        {org.city ? ` • ${org.city}` : ''}
                                                        {org.shortName ? ` • ${org.shortName}` : ''}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Live per-organization counters */}
                                        <div className="grid grid-cols-4 gap-2 text-center bg-white rounded-lg border border-slate-200 p-2 text-[11px]">
                                            <div>
                                                <div className="font-black text-slate-900 flex items-center justify-center gap-1">
                                                    <Package className="w-3 h-3 text-blue-600" /> {m.ordersCount ?? 0}
                                                </div>
                                                <div className="text-[10px] text-slate-500">Orders ({m.pendingOrdersCount ?? 0} P)</div>
                                            </div>
                                            <div>
                                                <div className="font-black text-slate-900 flex items-center justify-center gap-1">
                                                    <UserCheck className="w-3 h-3 text-teal-600" /> {m.customersCount ?? 0}
                                                </div>
                                                <div className="text-[10px] text-slate-500">Parties</div>
                                            </div>
                                            <div>
                                                <div className="font-black text-slate-900 flex items-center justify-center gap-1">
                                                    <Boxes className="w-3 h-3 text-amber-600" /> {m.inventoryGroupsCount ?? 0}
                                                </div>
                                                <div className="text-[10px] text-slate-500">Stock Groups</div>
                                            </div>
                                            <div>
                                                <div className="font-black text-slate-900 flex items-center justify-center gap-1">
                                                    <Users className="w-3 h-3 text-indigo-600" /> {m.userCount ?? 0}
                                                </div>
                                                <div className="text-[10px] text-slate-500">Users</div>
                                            </div>
                                        </div>

                                        {/* Card Actions */}
                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                            <button
                                                type="button"
                                                onClick={() => navigate('/admin?tab=organizations')}
                                                className="px-2.5 py-1.5 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                                            >
                                                Modules &amp; Settings
                                            </button>

                                            <div className="flex items-center gap-1.5">
                                                {!org.isDefault && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleToggleOrgStatus(org)}
                                                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs font-bold cursor-pointer ${
                                                            isActiveOrg
                                                                ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                                                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                                        }`}
                                                    >
                                                        <Power className="w-3 h-3" />
                                                        {isActiveOrg ? 'Suspend' : 'Activate'}
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => handleEnterOrg(org)}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold cursor-pointer"
                                                >
                                                    Enter Org Workspace <ArrowRight className="w-3.5 h-3.5 text-teal-300" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Recent ERP Accounts Summary */}
                    <div className="bg-white rounded-xl border border-slate-300 p-4 shadow-2xs space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                <Users className="w-4 h-4 text-[#0d9488]" />
                                ERP Accounts Overview
                            </h2>
                            <button
                                type="button"
                                onClick={() => navigate('/admin')}
                                className="text-xs font-bold text-[#0d9488] hover:underline cursor-pointer"
                            >
                                Manage All Users &amp; Permissions →
                            </button>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase">
                                        <th className="p-2.5">User</th>
                                        <th className="p-2.5">Email</th>
                                        <th className="p-2.5">Role</th>
                                        <th className="p-2.5">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {recentUsers.map((u) => {
                                        const r = ROLE_BADGE_MAP[u.role] || ROLE_BADGE_MAP.manager;
                                        return (
                                            <tr key={u._id} className="hover:bg-slate-50/70">
                                                <td className="p-2.5 font-bold text-slate-900">{u.name}</td>
                                                <td className="p-2.5 text-slate-600">{u.email}</td>
                                                <td className="p-2.5">
                                                    <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full border uppercase ${r.badgeClass}`}>
                                                        {r.label}
                                                    </span>
                                                </td>
                                                <td className="p-2.5">
                                                    <span
                                                        className={`px-2 py-0.5 text-[10px] font-bold rounded-full uppercase ${
                                                            u.isActive !== false
                                                                ? 'bg-emerald-100 text-emerald-700'
                                                                : 'bg-rose-100 text-rose-700'
                                                        }`}
                                                    >
                                                        {u.isActive !== false ? 'Active' : 'Suspended'}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {showUserModal && (
                <UserControlModal
                    userToEdit={null}
                    organizations={organizations}
                    activeProcessSteps={activeProcessSteps}
                    onClose={() => setShowUserModal(false)}
                    createMutation={createUserMutation}
                    updateMutation={updateUserMutation}
                    onSaved={() => {
                        setShowUserModal(false);
                        refetch();
                    }}
                />
            )}
        </div>
    );
}
