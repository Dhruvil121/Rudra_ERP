import { useState } from 'react';
import {
    X, Loader2, Check, UserPlus, AlertCircle, Eye, EyeOff,
    Building2, Shield, KeyRound, Settings as SettingsIcon
} from 'lucide-react';
import { ERP_MODULES } from '../../config/modules';
import { useAuth } from '../../context/authStore';
import { USER_ROLE_OPTIONS, ORG_STAFF_ROLE_OPTIONS, normalizeUserPerms, buildPermissionPreset } from './adminPresets';

export default function UserControlModal({
    userToEdit = null,
    organizations = [],
    activeProcessSteps = [],
    onClose,
    createMutation,
    updateMutation,
    onSaved
}) {
    const { user: currentUser, activeOrg } = useAuth();
    const isMainAdmin = currentUser?.role === 'super_admin';
    const isEdit = Boolean(userToEdit?._id);
    const isSuperTarget = userToEdit?.role === 'super_admin';
    const isAdminTargetLocked = !isMainAdmin && userToEdit?.role === 'admin';

    const scopedModules = isMainAdmin || !Array.isArray(activeOrg?.enabledModules) || activeOrg.enabledModules.length === 0
        ? ERP_MODULES
        : ERP_MODULES.filter((m) =>
            activeOrg.enabledModules.some((em) => String(em).trim().toLowerCase() === m.id.toLowerCase())
        );

    const roleChoices = isMainAdmin ? USER_ROLE_OPTIONS : ORG_STAFF_ROLE_OPTIONS;

    const [form, setForm] = useState(() => {
        const defaultOrgIds = organizations
            .filter((o) => o.isDefault)
            .map((o) => String(o._id));

        return {
            name: userToEdit?.name || '',
            email: userToEdit?.email || '',
            phone: userToEdit?.phone || '',
            department: userToEdit?.department || '',
            role: userToEdit?.role || 'manager',
            password: '',
            isActive: userToEdit ? userToEdit.isActive !== false : true,
            allOrganizations: userToEdit ? Boolean(userToEdit.allOrganizations) : false,
            organizationIds: userToEdit
                ? (userToEdit.organizationIds || []).map(String)
                : defaultOrgIds,
            defaultOrganizationId: userToEdit?.defaultOrganizationId
                ? String(userToEdit.defaultOrganizationId)
                : (defaultOrgIds[0] || ''),
            permissions: userToEdit
                ? normalizeUserPerms(userToEdit.permissions)
                : buildPermissionPreset('orders_parties'),
        };
    });

    const [showPassword, setShowPassword] = useState(false);
    const [activeSection, setActiveSection] = useState('profile'); // 'profile' | 'permissions' | 'process'
    const [error, setError] = useState('');

    const toggleOrgAccess = (orgId) => {
        const idStr = String(orgId);
        setForm((p) => {
            const exists = p.organizationIds.includes(idStr);
            const nextIds = exists
                ? p.organizationIds.filter((x) => x !== idStr)
                : [...p.organizationIds, idStr];
            const nextDefault = nextIds.includes(p.defaultOrganizationId)
                ? p.defaultOrganizationId
                : (nextIds[0] || '');
            return { ...p, organizationIds: nextIds, defaultOrganizationId: nextDefault };
        });
    };

    const toggleModuleAction = (moduleId, action) => {
        setForm((p) => {
            const perms = { ...(p.permissions || {}) };
            const current = [...(perms[moduleId] || [])];
            const nextMod = current.includes(action)
                ? current.filter((a) => a !== action)
                : [...current, action];
            perms[moduleId] = nextMod;
            if (String(moduleId).toLowerCase() === 'bom') {
                perms.BOM = nextMod;
                perms.bom = nextMod;
            }
            return { ...p, permissions: perms };
        });
    };

    const toggleModuleAll = (moduleId, actions) => {
        setForm((p) => {
            const perms = { ...(p.permissions || {}) };
            const current = perms[moduleId] || [];
            const customSteps = current.filter((a) => !actions.includes(a));
            const allOn = actions.every((a) => current.includes(a));
            const nextMod = allOn ? customSteps : [...new Set([...customSteps, ...actions])];
            perms[moduleId] = nextMod;
            if (String(moduleId).toLowerCase() === 'bom') {
                perms.BOM = nextMod;
                perms.bom = nextMod;
            }
            return { ...p, permissions: perms };
        });
    };

    const toggleProcessStep = (stepName) => {
        setForm((p) => {
            const perms = { ...(p.permissions || {}) };
            const proc = [...(perms.process || [])];
            perms.process = proc.includes(stepName)
                ? proc.filter((s) => s !== stepName)
                : [...proc, stepName];
            return { ...p, permissions: perms };
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        if (!form.name.trim() || !form.email.trim()) {
            setError('Name and Email are required.');
            return;
        }
        if (!isEdit && (!form.password || form.password.length < 6)) {
            setError('Initial password must be at least 6 characters.');
            return;
        }
        if (isEdit && form.password && form.password.length < 6) {
            setError('New password must be at least 6 characters.');
            return;
        }

        const payload = {
            name: form.name.trim(),
            email: form.email.trim(),
            phone: form.phone.trim(),
            department: form.department.trim(),
            ...(isSuperTarget || isAdminTargetLocked ? {} : { role: form.role, isActive: form.isActive, permissions: form.permissions }),
            ...(isMainAdmin
                ? {
                    allOrganizations: form.allOrganizations,
                    organizationIds: form.allOrganizations ? [] : form.organizationIds,
                    defaultOrganizationId: form.defaultOrganizationId || (form.organizationIds[0] || ''),
                }
                : {
                    allOrganizations: false,
                    organizationIds: activeOrg?._id ? [String(activeOrg._id)] : form.organizationIds,
                    defaultOrganizationId: activeOrg?._id ? String(activeOrg._id) : form.defaultOrganizationId,
                }),
            ...(form.password ? { password: form.password, newPassword: form.password } : {}),
        };

        try {
            if (isEdit) {
                await updateMutation.mutateAsync({ userId: userToEdit._id, ...payload });
            } else {
                await createMutation.mutateAsync(payload);
            }
            if (onSaved) onSaved();
            onClose();
        } catch (err) {
            setError(err.message || 'Failed to save ERP user');
        }
    };

    const isPending = createMutation.isPending || updateMutation.isPending;

    return (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-4">
            <div className="bg-white rounded-xl border border-slate-300 w-full max-w-4xl max-h-[92vh] shadow-2xl flex flex-col overflow-hidden">
                <div className="px-5 py-3.5 bg-[#0f2942] text-white flex justify-between items-center shrink-0">
                    <div>
                        <h2 className="text-base font-bold flex items-center gap-2">
                            <UserPlus className="w-4 h-4 text-teal-300" />
                            {isEdit ? `Edit ERP User — ${userToEdit.name}` : 'Create ERP User & Access Control'}
                        </h2>
                        <p className="text-[11px] text-slate-300">
                            Control profile, password reset, organizations, module actions &amp; floor process access
                        </p>
                    </div>
                    <button type="button" onClick={onClose} className="p-1.5 text-slate-300 hover:text-white rounded cursor-pointer">
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Section Tabs inside Modal */}
                {!isSuperTarget && (
                    <div className="px-5 py-2 bg-slate-100 border-b border-slate-200 flex items-center gap-2 shrink-0 overflow-x-auto">
                        {[
                            { id: 'profile', label: '1. Account, Role & Orgs', icon: Building2 },
                            { id: 'permissions', label: '2. Module Permissions', icon: Shield },
                            { id: 'process', label: '3. Process Step Access', icon: SettingsIcon },
                        ].map((tab) => {
                            const Icon = tab.icon;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setActiveSection(tab.id)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold whitespace-nowrap cursor-pointer ${
                                        activeSection === tab.id
                                            ? 'bg-white text-[#0f2942] shadow-2xs border border-slate-300'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    <Icon className="w-3.5 h-3.5 text-[#0d9488]" />
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
                    {error && (
                        <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded text-xs font-semibold flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
                        </div>
                    )}

                    {activeSection === 'profile' && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                <div>
                                    <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Full Name *</label>
                                    <input
                                        type="text"
                                        value={form.name}
                                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                                        placeholder="e.g. Rajesh Kumar"
                                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded outline-none focus:border-blue-600 font-semibold"
                                    />
                                </div>
                                <div>
                                    <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Email Address *</label>
                                    <input
                                        type="email"
                                        value={form.email}
                                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                                        placeholder="e.g. rajesh@rudra.com"
                                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded outline-none focus:border-blue-600"
                                    />
                                </div>
                                <div>
                                    <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Phone / Mobile</label>
                                    <input
                                        type="text"
                                        value={form.phone}
                                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                                        placeholder="Optional"
                                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded outline-none focus:border-blue-600"
                                    />
                                </div>
                                <div>
                                    <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Role</label>
                                    <select
                                        value={form.role}
                                        disabled={isSuperTarget || isAdminTargetLocked}
                                        onChange={(e) => setForm({ ...form, role: e.target.value })}
                                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded outline-none focus:border-blue-600 font-semibold bg-white disabled:bg-slate-100"
                                    >
                                        {isSuperTarget && <option value="super_admin">Main Admin (Platform)</option>}
                                        {isAdminTargetLocked && <option value="admin">Org Admin (Client)</option>}
                                        {!isSuperTarget && !isAdminTargetLocked && roleChoices.map((r) => (
                                            <option key={r.value} value={r.value}>{r.label}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Department / Section</label>
                                    <input
                                        type="text"
                                        value={form.department}
                                        onChange={(e) => setForm({ ...form, department: e.target.value })}
                                        placeholder="e.g. Production, Buffing, Orders"
                                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded outline-none focus:border-blue-600"
                                    />
                                </div>
                                <div>
                                    <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1 flex items-center gap-1">
                                        <KeyRound className="w-3 h-3 text-slate-400" />
                                        {isEdit ? 'Reset Password (Optional)' : 'Password *'}
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showPassword ? 'text' : 'password'}
                                            value={form.password}
                                            onChange={(e) => setForm({ ...form, password: e.target.value })}
                                            placeholder={isEdit ? 'Leave blank to keep unchanged' : 'Min. 6 characters'}
                                            className="w-full px-3 py-1.5 pr-9 text-sm border border-slate-300 rounded outline-none focus:border-blue-600"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword((v) => !v)}
                                            className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                                        >
                                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {!isSuperTarget && (
                                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={form.isActive}
                                        onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                                        className="rounded text-emerald-600"
                                    />
                                    <span>Account Active (Uncheck to suspend user login immediately)</span>
                                </label>
                            )}

                            {/* Organization Access Section */}
                            {isMainAdmin ? (
                                <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                                            <Building2 className="w-3.5 h-3.5 text-[#0d9488]" /> Assigned Organizations
                                        </span>
                                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={form.allOrganizations}
                                                onChange={(e) => setForm({ ...form, allOrganizations: e.target.checked })}
                                                className="rounded text-indigo-600"
                                            />
                                            <span>Allow Access to ALL Organizations</span>
                                        </label>
                                    </div>

                                    {!form.allOrganizations && (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            {organizations.map((org) => {
                                                const checked = form.organizationIds.includes(String(org._id));
                                                return (
                                                    <label
                                                        key={org._id}
                                                        className={`flex items-center justify-between p-2 rounded border text-xs cursor-pointer ${
                                                            checked ? 'bg-white border-[#0d9488] font-bold text-slate-900' : 'bg-white/60 border-slate-200 text-slate-600'
                                                        }`}
                                                    >
                                                        <span className="flex items-center gap-2 truncate">
                                                            <input
                                                                type="checkbox"
                                                                checked={checked}
                                                                onChange={() => toggleOrgAccess(org._id)}
                                                                className="rounded text-[#0d9488]"
                                                            />
                                                            <span className="truncate">{org.orgCode} : {org.name}</span>
                                                        </span>
                                                        {org.isDefault && (
                                                            <span className="text-[10px] px-1.5 py-0.5 bg-slate-100 text-slate-500 rounded">Default</span>
                                                        )}
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {organizations.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-2 pt-1">
                                            <span className="text-[11px] font-bold text-slate-500 uppercase">Default Startup Org:</span>
                                            <select
                                                value={form.defaultOrganizationId}
                                                onChange={(e) => setForm({ ...form, defaultOrganizationId: e.target.value })}
                                                className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white font-semibold"
                                            >
                                                <option value="">System Default</option>
                                                {(form.allOrganizations
                                                    ? organizations
                                                    : organizations.filter((o) => form.organizationIds.includes(String(o._id)))
                                                ).map((o) => (
                                                    <option key={o._id} value={o._id}>
                                                        {o.orgCode} : {o.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="p-3 bg-teal-50/70 rounded-lg border border-teal-200 text-xs text-slate-700 flex items-center gap-2">
                                    <Building2 className="w-4 h-4 text-[#0d9488] shrink-0" />
                                    <span>
                                        Client Workspace Lock: User operates strictly inside{' '}
                                        <strong>{activeOrg ? `${activeOrg.orgCode} : ${activeOrg.name}` : 'your organization'}</strong>.
                                    </span>
                                </div>
                            )}
                        </div>
                    )}

                    {activeSection === 'permissions' && !isSuperTarget && (
                        <div className="space-y-3">
                            <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 p-2.5 rounded border border-slate-200">
                                <span className="text-[10px] font-extrabold text-slate-500 uppercase mr-1">Quick Presets:</span>
                                {[
                                    ['full', 'Full ERP Access'],
                                    ['orders_parties', 'Orders & Parties'],
                                    ['production', 'Production Floor'],
                                    ['inventory_bom', 'Inventory & BOM'],
                                    ['view_only', 'View Only'],
                                    ['none', 'Clear All'],
                                ].map(([k, label]) => (
                                    <button
                                        key={k}
                                        type="button"
                                        onClick={() => setForm((p) => ({ ...p, permissions: buildPermissionPreset(k) }))}
                                        className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-[11px] font-bold text-slate-700 cursor-pointer"
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                {scopedModules.map((mod) => {
                                    const current = form.permissions[mod.id] || [];
                                    const allOn = mod.actions.every((a) => current.includes(a));
                                    return (
                                        <div key={mod.id} className="p-3 border border-slate-200 rounded-lg bg-slate-50/50 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                                    <mod.icon className="w-3.5 h-3.5 text-indigo-600" />
                                                    {mod.title}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => toggleModuleAll(mod.id, mod.actions)}
                                                    className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                                        allOn ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-200 text-slate-600'
                                                    }`}
                                                >
                                                    {allOn ? 'Revoke' : 'All'}
                                                </button>
                                            </div>
                                            <div className="flex flex-wrap gap-2.5">
                                                {mod.actions.map((action) => (
                                                    <label key={action} className="flex items-center gap-1 text-[11px] font-medium text-slate-700 cursor-pointer">
                                                        <input
                                                            type="checkbox"
                                                            checked={current.includes(action)}
                                                            onChange={() => toggleModuleAction(mod.id, action)}
                                                            className="rounded text-indigo-600"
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
                    )}

                    {activeSection === 'process' && !isSuperTarget && (
                        <div className="space-y-3">
                            <p className="text-xs text-slate-500">
                                Restrict which floor process steps this user can modify. Leave all unchecked to allow any step whenever Process Edit/Add is granted.
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                                {activeProcessSteps.length === 0 && (
                                    <div className="col-span-full p-6 text-center text-xs text-slate-400 bg-slate-50 rounded border border-slate-200">
                                        No custom process stages created in orders yet.
                                    </div>
                                )}
                                {activeProcessSteps.map((stepName) => {
                                    const checked = (form.permissions.process || []).includes(stepName);
                                    return (
                                        <label
                                            key={stepName}
                                            className={`flex items-center gap-2 p-2.5 rounded border text-xs font-semibold cursor-pointer ${
                                                checked ? 'bg-indigo-50 border-indigo-300 text-indigo-800' : 'bg-white border-slate-200 text-slate-700'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => toggleProcessStep(stepName)}
                                                className="rounded text-indigo-600"
                                            />
                                            <span className="truncate">{stepName}</span>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-1.5 border border-slate-300 text-slate-700 text-xs font-bold rounded hover:bg-slate-50 cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isPending}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded disabled:opacity-50 cursor-pointer"
                        >
                            {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            {isEdit ? 'Save All User Changes' : 'Create ERP User'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
