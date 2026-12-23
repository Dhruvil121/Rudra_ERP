import { useState } from 'react';
import { useAuth } from '../context/authStore';
import {
    useUsers, useUpdateUser, useUpdatePermissions, useCreateUser,
    useDeleteUser, useReactivateUser
} from '../hooks/useUserData';
import { useOrganizations } from '../hooks/useOrganizationData';
import { useAllProcessStepNames } from '../hooks/useProcessData';
import {
    Shield, User, Check, AlertCircle, Loader2, CheckCircle2,
    Trash2, Lock, RefreshCw, Settings as SettingsIcon, Search, Plus,
    Building2, Edit2, Users as UsersIcon
} from 'lucide-react';
import { ERP_MODULES } from '../config/modules';
import { useFeedback } from '../context/FeedbackContext';
import OrganizationControlTab from '../components/settings/OrganizationControlTab';
import UserControlModal from '../components/settings/UserControlModal';
import { ROLE_BADGE_MAP, normalizeUserPerms } from '../components/settings/adminPresets';

export default function SettingsModule() {
    const { user, activeOrg } = useAuth();
    const isMainAdmin = user?.role === 'super_admin';
    const isOrgAdmin = user?.role === 'admin';
    const [activeTab, setActiveTab] = useState('users'); // 'users' | 'organizations' | 'modules' | 'process'
    const [searchTerm, setSearchTerm] = useState('');
    const [orgFilter, setOrgFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [showCreateUser, setShowCreateUser] = useState(false);
    const [editingUser, setEditingUser] = useState(null);
    const [triggerCreateOrg, setTriggerCreateOrg] = useState(false);

    const { data: usersFromDb = [] } = useUsers();
    const { data: orgData } = useOrganizations();
    const { data: activeProcessSteps = [] } = useAllProcessStepNames();
    const createUserMutation = useCreateUser();
    const updateUserMutation = useUpdateUser();

    if (!isMainAdmin && !isOrgAdmin) {
        return (
            <div className="w-full">
                <div className="flex flex-col items-center justify-center p-24 text-red-500 max-w-7xl mx-auto">
                    <AlertCircle className="w-16 h-16 mb-4" />
                    <h2 className="text-2xl font-bold">Access Denied</h2>
                    <p>Only Main Admin or your Organization Admin can manage team access.</p>
                </div>
            </div>
        );
    }

    const organizations = orgData?.organizations || [];
    const totalUsers = usersFromDb.length;
    const activeUsers = usersFromDb.filter((u) => u.isActive !== false).length;
    const disabledUsers = totalUsers - activeUsers;

    const tabs = [
        { id: 'users', label: isMainAdmin ? 'ERP Users Control' : 'Team Users', icon: UsersIcon },
        ...(isMainAdmin
            ? [{ id: 'organizations', label: `Client Organizations (${organizations.length})`, icon: Building2 }]
            : []),
        { id: 'modules', label: 'Module Matrix', icon: Shield },
        { id: 'process', label: 'Process Access', icon: SettingsIcon },
    ];

    const effectiveTab = !isMainAdmin && activeTab === 'organizations' ? 'users' : activeTab;

    return (
        <div className="w-full max-w-full min-w-0">
            <div className="space-y-3.5 max-w-7xl mx-auto w-full min-w-0">
                {/* Admin Panel Top Header */}
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3 border-b border-slate-300">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-[#0f2942] text-teal-300 rounded-md shrink-0">
                            <Shield className="w-5 h-5" />
                        </div>
                        <div>
                            <h1 className="text-lg sm:text-xl font-black text-slate-900">
                                {isMainAdmin
                                    ? 'Main Admin Control Panel'
                                    : `Organization Team Control — ${activeOrg?.name || 'Workspace'}`}
                            </h1>
                            <p className="text-xs sm:text-sm text-slate-500">
                                {isMainAdmin
                                    ? 'Platform Master: manage all client organizations, module visibility, user accounts & roles'
                                    : `Scoped strictly inside ${activeOrg ? `${activeOrg.orgCode} : ${activeOrg.name}` : 'your organization'} — manage staff users & permissions`}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                        {isMainAdmin && (
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab('organizations');
                                    setTriggerCreateOrg(true);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-[#0d9488] text-slate-800 text-xs sm:text-sm font-bold rounded-md cursor-pointer"
                            >
                                <Building2 className="w-4 h-4 text-[#0d9488]" /> + New Organization
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setShowCreateUser(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs sm:text-sm font-bold rounded-md shadow-2xs cursor-pointer"
                        >
                            <Plus className="w-4 h-4 text-teal-300" /> {isMainAdmin ? 'Create ERP User' : 'Add Team User'}
                        </button>
                    </div>
                </div>

                {/* Live Summary Strip */}
                <div className={`grid grid-cols-2 ${isMainAdmin ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-2.5`}>
                    <div className="bg-white rounded-md border border-slate-300 px-3.5 py-2.5">
                        <div className="text-[10px] font-extrabold text-slate-500 uppercase">
                            {isMainAdmin ? 'Total ERP Users' : 'Organization Users'}
                        </div>
                        <div className="text-xl font-black text-slate-900 tabular-nums">{totalUsers}</div>
                    </div>
                    <div className="bg-white rounded-md border border-slate-300 px-3.5 py-2.5">
                        <div className="text-[10px] font-extrabold text-emerald-700 uppercase">Active Accounts</div>
                        <div className="text-xl font-black text-emerald-700 tabular-nums">{activeUsers}</div>
                    </div>
                    <div className="bg-white rounded-md border border-slate-300 px-3.5 py-2.5">
                        <div className="text-[10px] font-extrabold text-rose-700 uppercase">Suspended / Off</div>
                        <div className="text-xl font-black text-rose-700 tabular-nums">{disabledUsers}</div>
                    </div>
                    {isMainAdmin && (
                        <div className="bg-white rounded-md border border-slate-300 px-3.5 py-2.5">
                            <div className="text-[10px] font-extrabold text-[#0f766e] uppercase">Client Organizations</div>
                            <div className="text-xl font-black text-[#0f2942] tabular-nums">{organizations.length}</div>
                        </div>
                    )}
                </div>

                {/* Search, Filter & Tabs Bar */}
                <div className="bg-white p-2.5 rounded-md shadow-2xs border border-slate-300 flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-2.5 w-full">
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                        <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
                            <Search className="w-4 h-4 absolute left-3 top-2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search user, email, dept or org..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-[#0d9488]"
                            />
                        </div>

                        {effectiveTab === 'users' && (
                            <>
                                {isMainAdmin && (
                                    <select
                                        value={orgFilter}
                                        onChange={(e) => setOrgFilter(e.target.value)}
                                        className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-md"
                                    >
                                        <option value="all">All Organizations</option>
                                        {organizations.map((o) => (
                                            <option key={o._id} value={String(o._id)}>{o.orgCode} : {o.name}</option>
                                        ))}
                                    </select>
                                )}
                                <select
                                    value={statusFilter}
                                    onChange={(e) => setStatusFilter(e.target.value)}
                                    className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-md"
                                >
                                    <option value="all">All Status</option>
                                    <option value="active">Active Only</option>
                                    <option value="inactive">Disabled Only</option>
                                </select>
                            </>
                        )}
                    </div>

                    <div className="flex gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                        {tabs.map((tab) => {
                            const Icon = tab.icon;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-bold text-xs whitespace-nowrap transition-all cursor-pointer ${
                                        effectiveTab === tab.id
                                            ? 'bg-white text-[#0f2942] shadow-xs'
                                            : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                >
                                    <Icon className="w-3.5 h-3.5 shrink-0 text-[#0d9488]" />
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Tab Content */}
                {effectiveTab === 'users' && (
                    <UserManagementTab
                        searchTerm={searchTerm}
                        orgFilter={isMainAdmin ? orgFilter : 'all'}
                        statusFilter={statusFilter}
                        organizations={organizations}
                        isMainAdmin={isMainAdmin}
                        onEditUser={(u) => setEditingUser(u)}
                    />
                )}
                {isMainAdmin && effectiveTab === 'organizations' && (
                    <OrganizationControlTab
                        searchTerm={searchTerm}
                        triggerCreateOpen={triggerCreateOrg}
                        onClearCreateTrigger={() => setTriggerCreateOrg(false)}
                    />
                )}
                {effectiveTab === 'modules' && <ModuleAccessTab searchTerm={searchTerm} isMainAdmin={isMainAdmin} activeOrg={activeOrg} />}
                {effectiveTab === 'process' && <ProcessAccessTab searchTerm={searchTerm} isMainAdmin={isMainAdmin} />}
            </div>

            {(showCreateUser || editingUser) && (
                <UserControlModal
                    userToEdit={editingUser}
                    organizations={organizations}
                    activeProcessSteps={activeProcessSteps}
                    onClose={() => {
                        setShowCreateUser(false);
                        setEditingUser(null);
                    }}
                    createMutation={createUserMutation}
                    updateMutation={updateUserMutation}
                />
            )}
        </div>
    );
}

// ==========================================
// TAB 1: FULL ERP USERS CONTROL
// ==========================================
function UserManagementTab({ searchTerm, orgFilter, statusFilter, organizations = [], isMainAdmin = false, onEditUser }) {
    const { data: usersFromDb, isLoading, isError } = useUsers();
    const updateUserMutation = useUpdateUser();
    const deleteMutation = useDeleteUser();
    const reactivateMutation = useReactivateUser();
    const { showToast, showConfirm } = useFeedback();

    if (isLoading) {
        return (
            <div className="flex justify-center p-12">
                <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            </div>
        );
    }

    if (isError) {
        return (
            <div className="p-6 text-red-500 bg-red-50 rounded-xl border border-red-200">
                Failed to load users. Make sure the backend is running.
            </div>
        );
    }

    const orgById = new Map(organizations.map((o) => [String(o._id), o]));

    const filteredUsers = (usersFromDb || []).filter((u) => {
        if (searchTerm) {
            const q = searchTerm.toLowerCase();
            const matchText =
                u.name?.toLowerCase().includes(q) ||
                u.email?.toLowerCase().includes(q) ||
                u.department?.toLowerCase().includes(q) ||
                u.role?.toLowerCase().includes(q);
            if (!matchText) return false;
        }
        if (statusFilter === 'active' && u.isActive === false) return false;
        if (statusFilter === 'inactive' && u.isActive !== false) return false;
        if (orgFilter !== 'all') {
            if (u.role === 'super_admin' || u.allOrganizations) return true;
            const assigned = (u.organizationIds || []).map(String);
            if (assigned.length === 0) {
                const target = orgById.get(orgFilter);
                return Boolean(target?.isDefault);
            }
            return assigned.includes(orgFilter);
        }
        return true;
    });

    const handleToggleActive = async (targetUser) => {
        if (targetUser.role === 'super_admin') return;
        const nextState = targetUser.isActive === false;
        try {
            if (nextState) {
                await reactivateMutation.mutateAsync(targetUser._id);
                showToast(`${targetUser.name} enabled`, 'success');
            } else {
                await updateUserMutation.mutateAsync({ userId: targetUser._id, isActive: false });
                showToast(`${targetUser.name} suspended`, 'info');
            }
        } catch (err) {
            showToast(err.message || 'Status update failed', 'error');
        }
    };

    const handlePermanentDelete = async (targetUser) => {
        const ok = await showConfirm({
            title: 'Delete ERP User Permanently',
            message: `Permanently delete user "${targetUser.name}" (${targetUser.email})? This cannot be undone.`,
            type: 'danger',
            confirmText: 'Delete User'
        });
        if (!ok) return;
        try {
            await deleteMutation.mutateAsync({ userId: targetUser._id, permanent: true });
            showToast(`Deleted user "${targetUser.name}"`, 'success');
        } catch (err) {
            showToast(err.message || 'Delete failed', 'error');
        }
    };

    const renderOrgChips = (u) => {
        if (u.role === 'super_admin' || u.allOrganizations) {
            return (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-teal-50 text-teal-800 border border-teal-200">
                    All Organizations
                </span>
            );
        }
        const ids = (u.organizationIds || []).map(String);
        if (ids.length === 0) {
            const defOrg = organizations.find((o) => o.isDefault);
            return (
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-600">
                    {defOrg ? `${defOrg.orgCode} : ${defOrg.shortName || defOrg.name}` : 'Default Org'}
                </span>
            );
        }
        return (
            <div className="flex flex-wrap gap-1">
                {ids.map((id) => {
                    const org = orgById.get(id);
                    return (
                        <span key={id} className="px-2 py-0.5 text-[10px] font-bold rounded bg-slate-100 text-slate-700 border border-slate-200">
                            {org ? `${org.orgCode} : ${org.shortName || org.name}` : 'Org'}
                        </span>
                    );
                })}
            </div>
        );
    };

    const summarizeModules = (u) => {
        if (u.role === 'super_admin') return 'Full System Access';
        const perms = normalizeUserPerms(u.permissions);
        const activeMods = ERP_MODULES.filter((m) => (perms[m.id] || []).length > 0).map((m) => m.title);
        return activeMods.length > 0 ? activeMods.join(', ') : 'No modules granted';
    };

    return (
        <div className="bg-white rounded-lg border border-slate-300 overflow-hidden shadow-2xs">
            {/* Mobile Cards View */}
            <div className="block lg:hidden divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                    const isSuper = u.role === 'super_admin';
                    const roleMeta = ROLE_BADGE_MAP[u.role] || ROLE_BADGE_MAP.manager;
                    return (
                        <div key={u._id} className="p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <div className={`w-8 h-8 ${isSuper ? 'bg-purple-600' : 'bg-[#0f2942]'} text-white rounded-full flex items-center justify-center font-bold text-xs shrink-0`}>
                                        {u.name?.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2) || <User className="w-3.5 h-3.5" />}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="font-bold text-slate-900 text-xs truncate">
                                            {u.name} {isSuper && '(You)'}
                                        </div>
                                        <div className="text-[11px] text-slate-500 truncate">{u.email}</div>
                                    </div>
                                </div>
                                <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full border uppercase shrink-0 ${roleMeta.badgeClass}`}>
                                    {roleMeta.label}
                                </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">{renderOrgChips(u)}</div>
                            <div className="text-[11px] text-slate-500 truncate">{summarizeModules(u)}</div>

                            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                                <button
                                    type="button"
                                    disabled={isSuper}
                                    onClick={() => handleToggleActive(u)}
                                    className={`px-2.5 py-1 text-[10px] font-bold rounded-full uppercase cursor-pointer disabled:opacity-70 ${
                                        u.isActive !== false ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                                    }`}
                                >
                                    {u.isActive !== false ? 'Active' : 'Suspended'}
                                </button>
                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => onEditUser(u)}
                                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded cursor-pointer"
                                    >
                                        Edit &amp; Control
                                    </button>
                                    {!isSuper && (
                                        <button
                                            type="button"
                                            onClick={() => handlePermanentDelete(u)}
                                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                            title="Delete Permanently"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Desktop Table View */}
            <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[880px]">
                    <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                            <th className="p-3.5">ERP User</th>
                            <th className="p-3.5">Role &amp; Dept</th>
                            <th className="p-3.5">Organizations</th>
                            <th className="p-3.5">Module Access</th>
                            <th className="p-3.5">Status</th>
                            <th className="p-3.5 text-right">Dynamic Controls</th>
                        </tr>
                    </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                        {filteredUsers.map((u) => {
                            const isSuper = u.role === 'super_admin';
                            const isLockedAdmin = !isMainAdmin && u.role === 'admin';
                            const roleMeta = ROLE_BADGE_MAP[u.role] || ROLE_BADGE_MAP.manager;
                            const isActive = u.isActive !== false;
                            return (
                                <tr key={u._id} className="hover:bg-slate-50/80 transition-colors">
                                    <td className="p-3.5">
                                        <div className="flex items-center gap-2.5">
                                            <div className={`w-8 h-8 ${isSuper ? 'bg-purple-600' : 'bg-[#0f2942]'} text-white rounded-full flex items-center justify-center font-bold text-xs shrink-0`}>
                                                {u.name?.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2) || <User className="w-4 h-4" />}
                                            </div>
                                            <div>
                                                <div className="font-bold text-slate-900 text-sm">
                                                    {u.name} {isSuper && <span className="text-xs text-purple-600">(You)</span>}
                                                </div>
                                                <div className="text-[11px] text-slate-500">
                                                    {u.email}{u.phone ? ` • ${u.phone}` : ''}
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="p-3.5">
                                        <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full border uppercase ${roleMeta.badgeClass}`}>
                                            {roleMeta.label}
                                        </span>
                                        {u.department && (
                                            <div className="text-[11px] text-slate-500 mt-1">{u.department}</div>
                                        )}
                                    </td>
                                    <td className="p-3.5 max-w-[210px]">{renderOrgChips(u)}</td>
                                    <td className="p-3.5 max-w-[230px]">
                                        <div className="text-[11px] text-slate-600 font-medium line-clamp-2" title={summarizeModules(u)}>
                                            {summarizeModules(u)}
                                        </div>
                                    </td>
                                    <td className="p-3.5">
                                        {isSuper ? (
                                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 text-[10px] font-bold rounded-full uppercase">
                                                Active Owner
                                            </span>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => handleToggleActive(u)}
                                                className={`px-2.5 py-0.5 text-[10px] font-bold rounded-full uppercase cursor-pointer transition-colors ${
                                                    isActive
                                                        ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                                        : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                                                }`}
                                                title="Click to toggle Active / Suspended"
                                            >
                                                {isActive ? 'Active' : 'Suspended'}
                                            </button>
                                        )}
                                    </td>
                                    <td className="p-3.5 text-right whitespace-nowrap">
                                        <div className="inline-flex items-center gap-1.5">
                                            {!isLockedAdmin && (
                                                <button
                                                    type="button"
                                                    onClick={() => onEditUser(u)}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-[#0f2942] hover:text-white text-slate-800 text-xs font-bold rounded transition-colors cursor-pointer"
                                                >
                                                    <Edit2 className="w-3.5 h-3.5" /> Edit &amp; Control
                                                </button>
                                            )}
                                            {!isSuper && !isLockedAdmin && (
                                                <button
                                                    type="button"
                                                    onClick={() => handlePermanentDelete(u)}
                                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                                                    title="Delete User Permanently"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                        {filteredUsers.length === 0 && (
                            <tr>
                                <td colSpan={6} className="p-12 text-center text-slate-400">
                                    No ERP users match your filters.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ==========================================
// TAB 3: BULK MODULE ACCESS MATRIX
// ==========================================
function ModuleAccessTab({ searchTerm, isMainAdmin = false, activeOrg = null }) {
    const { data: usersFromDb, isLoading, isError } = useUsers();
    const updateMutation = useUpdatePermissions();
    const [dirtyPermissions, setDirtyPermissions] = useState({});
    const [saveMessages, setSaveMessages] = useState({});

    if (isLoading) {
        return <div className="flex justify-center p-12"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>;
    }
    if (isError) {
        return <div className="p-6 text-red-500 bg-red-50 rounded-xl">Failed to load users.</div>;
    }

    const managers = (usersFromDb || [])
        .filter((u) => u.role !== 'super_admin' && (isMainAdmin || u.role !== 'admin') && u.isActive !== false)
        .filter((u) =>
            !searchTerm ||
            u.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            u.email?.toLowerCase().includes(searchTerm.toLowerCase())
        );

    const getPerms = (u) => dirtyPermissions[u._id] || normalizeUserPerms(u.permissions);

    const togglePermission = (manager, moduleId, action) => {
        const base = getPerms(manager);
        const current = [...(base[moduleId] || [])];
        const nextMod = current.includes(action)
            ? current.filter((p) => p !== action)
            : [...current, action];
        const updated = { ...base, [moduleId]: nextMod };
        if (String(moduleId).toLowerCase() === 'bom') {
            updated.BOM = nextMod;
            updated.bom = nextMod;
        }
        setDirtyPermissions((prev) => ({ ...prev, [manager._id]: updated }));
        setSaveMessages((prev) => ({ ...prev, [manager._id]: null }));
    };

    const toggleModuleAll = (manager, moduleId, allActions) => {
        const base = getPerms(manager);
        const current = base[moduleId] || [];
        const customSteps = current.filter((p) => !allActions.includes(p));
        const allGranted = allActions.every((a) => current.includes(a));
        const nextMod = allGranted ? customSteps : [...new Set([...customSteps, ...allActions])];
        const updated = { ...base, [moduleId]: nextMod };
        if (String(moduleId).toLowerCase() === 'bom') {
            updated.BOM = nextMod;
            updated.bom = nextMod;
        }
        setDirtyPermissions((prev) => ({ ...prev, [manager._id]: updated }));
        setSaveMessages((prev) => ({ ...prev, [manager._id]: null }));
    };

    const savePermissions = async (manager) => {
        try {
            await updateMutation.mutateAsync({ userId: manager._id, permissions: getPerms(manager) });
            setSaveMessages((prev) => ({ ...prev, [manager._id]: { type: 'success', text: 'Saved!' } }));
        } catch (err) {
            setSaveMessages((prev) => ({ ...prev, [manager._id]: { type: 'error', text: err.message } }));
        }
    };

    if (managers.length === 0) {
        return <div className="p-12 text-center text-slate-400 bg-white rounded-xl border border-slate-200">No active ERP users match your search.</div>;
    }

    return (
        <div className="space-y-4">
            {managers.map((manager) => {
                const perms = getPerms(manager);
                const msg = saveMessages[manager._id];
                return (
                    <div key={manager._id} className="bg-white rounded-xl shadow-xs border border-slate-300 overflow-hidden">
                        <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 bg-[#0f2942] text-white rounded-full flex items-center justify-center font-bold text-xs">
                                    {manager.name?.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2) || <User className="w-4 h-4" />}
                                </div>
                                <div>
                                    <h3 className="font-bold text-slate-800 text-sm">{manager.name}</h3>
                                    <p className="text-xs text-slate-500">{manager.email}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                {msg && (
                                    <span className={`text-xs font-bold flex items-center gap-1 ${msg.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>
                                        {msg.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                                        {msg.text}
                                    </span>
                                )}
                                <button
                                    type="button"
                                    onClick={() => savePermissions(manager)}
                                    disabled={updateMutation.isPending}
                                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded-md disabled:opacity-50 cursor-pointer"
                                >
                                    {updateMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                    Save Access
                                </button>
                            </div>
                        </div>

                        <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                            {(isMainAdmin || !Array.isArray(activeOrg?.enabledModules) || activeOrg.enabledModules.length === 0
                                ? ERP_MODULES
                                : ERP_MODULES.filter((m) =>
                                    activeOrg.enabledModules.some((em) => String(em).trim().toLowerCase() === m.id.toLowerCase())
                                  )
                            ).map((mod) => {
                                const modulePerms = perms[mod.id] || [];
                                const allGranted = mod.actions.every((a) => modulePerms.includes(a));
                                return (
                                    <div key={mod.id} className="p-3 border border-slate-200 rounded-lg bg-slate-50/50">
                                        <div className="flex items-center justify-between mb-2">
                                            <h5 className="font-bold text-slate-700 text-xs flex items-center gap-1.5">
                                                <mod.icon className="w-3.5 h-3.5 text-indigo-600" />
                                                {mod.title}
                                            </h5>
                                            <button
                                                type="button"
                                                onClick={() => toggleModuleAll(manager, mod.id, mod.actions)}
                                                className={`text-[10px] font-bold px-2 py-0.5 rounded cursor-pointer ${
                                                    allGranted ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-200 text-slate-600'
                                                }`}
                                            >
                                                {allGranted ? 'Revoke All' : 'Grant All'}
                                            </button>
                                        </div>
                                        <div className="flex flex-wrap gap-2.5">
                                            {mod.actions.map((action) => (
                                                <label key={action} className="flex items-center gap-1 text-xs font-medium text-slate-600 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        className="rounded text-indigo-600"
                                                        checked={modulePerms.includes(action)}
                                                        onChange={() => togglePermission(manager, mod.id, action)}
                                                    />
                                                    <span className="capitalize">{action}</span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

// ==========================================
// TAB 4: PROCESS STEP ACCESS
// ==========================================
function ProcessAccessTab({ searchTerm, isMainAdmin = false }) {
    const { data: usersFromDb, isLoading, isError } = useUsers();
    const { data: activeProcessSteps = [], isLoading: stepsLoading } = useAllProcessStepNames();
    const updateMutation = useUpdatePermissions();
    const [dirtyPermissions, setDirtyPermissions] = useState({});
    const [saveMessages, setSaveMessages] = useState({});

    if (isLoading || stepsLoading) {
        return <div className="flex justify-center p-12"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>;
    }
    if (isError) {
        return <div className="p-6 text-red-500 bg-red-50 rounded-xl">Failed to load users.</div>;
    }

    const managers = (usersFromDb || [])
        .filter((u) => u.role !== 'super_admin' && (isMainAdmin || u.role !== 'admin') && u.isActive !== false)
        .filter((u) =>
            !searchTerm ||
            u.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            u.email?.toLowerCase().includes(searchTerm.toLowerCase())
        );

    const getPerms = (u) => dirtyPermissions[u._id] || normalizeUserPerms(u.permissions);

    const toggleProcessPermission = (manager, processName) => {
        const base = getPerms(manager);
        const proc = [...(base.process || [])];
        base.process = proc.includes(processName)
            ? proc.filter((p) => p !== processName)
            : [...proc, processName];
        setDirtyPermissions((prev) => ({ ...prev, [manager._id]: base }));
        setSaveMessages((prev) => ({ ...prev, [manager._id]: null }));
    };

    const toggleAllProcesses = (manager) => {
        const base = getPerms(manager);
        const proc = base.process || [];
        const allGranted = activeProcessSteps.every((p) => proc.includes(p));
        base.process = allGranted
            ? proc.filter((p) => !activeProcessSteps.includes(p))
            : [...new Set([...proc, ...activeProcessSteps])];
        setDirtyPermissions((prev) => ({ ...prev, [manager._id]: base }));
        setSaveMessages((prev) => ({ ...prev, [manager._id]: null }));
    };

    const savePermissions = async (manager) => {
        try {
            await updateMutation.mutateAsync({ userId: manager._id, permissions: getPerms(manager) });
            setSaveMessages((prev) => ({ ...prev, [manager._id]: { type: 'success', text: 'Saved!' } }));
        } catch (err) {
            setSaveMessages((prev) => ({ ...prev, [manager._id]: { type: 'error', text: err.message } }));
        }
    };

    if (managers.length === 0) {
        return <div className="p-12 text-center text-slate-400 bg-white rounded-xl border border-slate-200">No active ERP users match your search.</div>;
    }

    return (
        <div className="space-y-4">
            {managers.map((manager) => {
                const processPerms = getPerms(manager).process || [];
                const msg = saveMessages[manager._id];
                const allGranted = activeProcessSteps.length > 0 && activeProcessSteps.every((p) => processPerms.includes(p));
                const assignedCount = activeProcessSteps.filter((p) => processPerms.includes(p)).length;

                return (
                    <div key={manager._id} className="bg-white rounded-xl shadow-xs border border-slate-300 overflow-hidden">
                        <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 bg-[#0f2942] text-white rounded-full flex items-center justify-center font-bold text-xs">
                                    {manager.name?.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)}
                                </div>
                                <div>
                                    <h3 className="font-bold text-slate-800 text-sm">{manager.name}</h3>
                                    <p className="text-xs text-slate-500">
                                        {assignedCount} of {activeProcessSteps.length} process steps assigned
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                {msg && (
                                    <span className={`text-xs font-bold flex items-center gap-1 ${msg.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>
                                        {msg.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                                        {msg.text}
                                    </span>
                                )}
                                <button
                                    type="button"
                                    onClick={() => savePermissions(manager)}
                                    disabled={updateMutation.isPending}
                                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded-md disabled:opacity-50 cursor-pointer"
                                >
                                    {updateMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                    Save Process Access
                                </button>
                            </div>
                        </div>

                        <div className="p-4">
                            <div className="flex flex-wrap gap-3 mb-4 pb-3 border-b border-slate-100">
                                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider w-full">Module Access</p>
                                {['view', 'add'].map((action) => (
                                    <label key={action} className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer px-3 py-1 bg-slate-50 rounded border border-slate-200">
                                        <input
                                            type="checkbox"
                                            className="rounded text-indigo-600"
                                            checked={processPerms.includes(action)}
                                            onChange={() => toggleProcessPermission(manager, action)}
                                        />
                                        <span className="capitalize">{action} Process Module</span>
                                    </label>
                                ))}
                            </div>

                            <div className="flex items-center justify-between mb-2.5">
                                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Editable Process Steps</p>
                                <button
                                    type="button"
                                    onClick={() => toggleAllProcesses(manager)}
                                    className={`text-xs font-bold px-2.5 py-1 rounded cursor-pointer ${
                                        allGranted ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'
                                    }`}
                                >
                                    {allGranted ? 'Revoke All Steps' : 'Grant All Steps'}
                                </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
                                {activeProcessSteps.length === 0 && (
                                    <div className="col-span-full py-4 text-center text-xs text-slate-400">
                                        No process steps have been created yet.
                                    </div>
                                )}
                                {activeProcessSteps.map((processName) => {
                                    const isGranted = processPerms.includes(processName);
                                    return (
                                        <label
                                            key={processName}
                                            className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-all ${
                                                isGranted ? 'border-indigo-200 bg-indigo-50/70' : 'border-slate-200 bg-white hover:bg-slate-50'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                className="rounded text-indigo-600"
                                                checked={isGranted}
                                                onChange={() => toggleProcessPermission(manager, processName)}
                                            />
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                {isGranted ? (
                                                    <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                                ) : (
                                                    <Lock className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                                                )}
                                                <span className={`text-xs font-semibold truncate ${isGranted ? 'text-indigo-700' : 'text-slate-600'}`}>
                                                    {processName}
                                                </span>
                                            </div>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
