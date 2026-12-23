import { useState } from 'react';
import {
    Building2, Plus, Edit2, Trash2, CheckCircle2, X, Loader2,
    Users, MapPin, Phone, Mail, Check, Shield
} from 'lucide-react';
import { ERP_MODULES } from '../../config/modules';
import { useAuth } from '../../context/authStore';
import { useFeedback } from '../../context/FeedbackContext';
import {
    useOrganizations,
    useCreateOrganization,
    useUpdateOrganization,
    useDeleteOrganization
} from '../../hooks/useOrganizationData';

export default function OrganizationControlTab({ searchTerm = '', triggerCreateOpen, onClearCreateTrigger }) {
    const { activeOrg, switchOrganization, refreshOrganizations } = useAuth();
    const { data, isLoading } = useOrganizations();
    const createMutation = useCreateOrganization();
    const updateMutation = useUpdateOrganization();
    const deleteMutation = useDeleteOrganization();
    const { showToast, showConfirm } = useFeedback();

    const [editingOrg, setEditingOrg] = useState(null);
    const [showCreateModal, setShowCreateModal] = useState(false);

    const orgList = (data?.organizations || []).filter((o) => {
        if (!searchTerm.trim()) return true;
        const q = searchTerm.trim().toLowerCase();
        return (
            o.name?.toLowerCase().includes(q) ||
            o.orgCode?.toLowerCase().includes(q) ||
            o.city?.toLowerCase().includes(q) ||
            o.gstin?.toLowerCase().includes(q)
        );
    });

    const isModalOpen = showCreateModal || triggerCreateOpen || Boolean(editingOrg);

    const handleCloseModal = () => {
        setShowCreateModal(false);
        setEditingOrg(null);
        if (onClearCreateTrigger) onClearCreateTrigger();
    };

    const handleDelete = async (org) => {
        const ok = await showConfirm({
            title: 'Delete Organization',
            message: `Delete organization "${org.orgCode} : ${org.name}"? Existing documents keep their historical IDs, and users will be detached from this workspace.`,
            type: 'danger',
            confirmText: 'Delete Organization'
        });
        if (!ok) return;
        try {
            await deleteMutation.mutateAsync(org._id);
            await refreshOrganizations();
            if (String(activeOrg?._id) === String(org._id)) {
                const defaultOrg = (data?.organizations || []).find((o) => o.isDefault);
                if (defaultOrg) switchOrganization(defaultOrg);
            }
            showToast(`Deleted "${org.name}"`, 'success');
        } catch (err) {
            showToast(err.message || 'Failed to delete organization', 'error');
        }
    };

    if (isLoading) {
        return (
            <div className="flex justify-center p-12">
                <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="bg-white rounded-md border border-slate-300 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                    Active Workspace:{' '}
                    <strong className="text-[#0f2942]">
                        {activeOrg ? `${activeOrg.orgCode} : ${activeOrg.name} (FY ${activeOrg.financialYear || '2026-2027'})` : 'Loading...'}
                    </strong>
                    <span className="ml-2 text-slate-400">• Main Admin Only: each client organization (e.g. Rudra Hardware Enterprise) stays strictly isolated inside its own workspace.</span>
                </div>
                <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded-md cursor-pointer"
                >
                    <Plus className="w-4 h-4 text-teal-300" /> New Organization
                </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {orgList.map((org) => {
                    const isCurrent = String(org._id) === String(activeOrg?._id);
                    const enabledSet = new Set((org.enabledModules || []).map((m) => String(m).toLowerCase()));
                    return (
                        <div
                            key={org._id}
                            className={`bg-white rounded-lg border p-4 shadow-2xs space-y-3 transition-all ${
                                isCurrent ? 'border-[#0d9488] ring-1 ring-[#0d9488]/30' : 'border-slate-300'
                            }`}
                        >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="flex items-start gap-2.5 min-w-0">
                                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center font-black text-sm shrink-0 ${
                                        isCurrent ? 'bg-[#0f2942] text-teal-300' : 'bg-slate-100 text-slate-700'
                                    }`}>
                                        {org.orgCode}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <h3 className="text-sm font-black text-slate-900 truncate">{org.name}</h3>
                                            {org.isDefault && (
                                                <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                                    Primary Default
                                                </span>
                                            )}
                                            <span className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded ${
                                                org.isActive !== false ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                                            }`}>
                                                {org.isActive !== false ? 'Active' : 'Inactive'}
                                            </span>
                                        </div>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            FY {org.financialYear || '2026-2027'}
                                            {org.shortName ? ` • Logo: ${org.shortName}` : ''}
                                            {org.gstin ? ` • GSTIN: ${org.gstin}` : ''}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                    {isCurrent ? (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-teal-50 border border-teal-300 text-[#0f2942] text-[11px] font-bold">
                                            <CheckCircle2 className="w-3.5 h-3.5 text-[#0d9488]" /> Active Workspace
                                        </span>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={org.isActive === false}
                                            onClick={() => {
                                                switchOrganization(org);
                                                showToast(`Switched workspace to "${org.orgCode} : ${org.name}"`, 'success');
                                            }}
                                            className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold disabled:opacity-40 cursor-pointer"
                                        >
                                            Switch Here
                                        </button>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded border border-slate-200/80">
                                <div className="flex items-center gap-1.5 truncate">
                                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span className="truncate">{[org.city, org.state].filter(Boolean).join(', ') || 'No City'}</span>
                                </div>
                                <div className="flex items-center gap-1.5 truncate">
                                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span className="truncate">{org.mobile || '-'}</span>
                                </div>
                                <div className="flex items-center gap-1.5 truncate">
                                    <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span>{org.userCount ?? 1} Assigned Users</span>
                                </div>
                                {org.email && (
                                    <div className="col-span-full flex items-center gap-1.5 truncate">
                                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                        <span className="truncate">{org.email}</span>
                                    </div>
                                )}
                            </div>

                            <div>
                                <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mb-1.5">
                                    Enabled ERP Modules
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {ERP_MODULES.map((m) => {
                                        const on = enabledSet.size === 0 || enabledSet.has(m.id.toLowerCase());
                                        return (
                                            <span
                                                key={m.id}
                                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                                    on
                                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                        : 'bg-slate-100 text-slate-400 border-slate-200 line-through'
                                                }`}
                                            >
                                                {m.title}
                                            </span>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setEditingOrg(org)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                                >
                                    <Edit2 className="w-3.5 h-3.5" /> Edit &amp; Modules
                                </button>
                                {!org.isDefault && (
                                    <button
                                        type="button"
                                        onClick={() => handleDelete(org)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded cursor-pointer"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" /> Delete
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            {isModalOpen && (
                <OrganizationModal
                    org={editingOrg}
                    onClose={handleCloseModal}
                    createMutation={createMutation}
                    updateMutation={updateMutation}
                    onSaved={async () => {
                        await refreshOrganizations();
                        handleCloseModal();
                    }}
                />
            )}
        </div>
    );
}

function OrganizationModal({ org, onClose, createMutation, updateMutation, onSaved }) {
    const isEdit = Boolean(org?._id);
    const { showToast } = useFeedback();
    const [form, setForm] = useState({
        orgCode: org?.orgCode || '',
        name: org?.name || '',
        shortName: org?.shortName || '',
        financialYear: org?.financialYear || '2026-2027',
        gstin: org?.gstin || '',
        mobile: org?.mobile || '',
        email: org?.email || '',
        address: org?.address || '',
        city: org?.city || '',
        state: org?.state || 'Gujarat',
        isDefault: Boolean(org?.isDefault),
        isActive: org?.isActive !== false,
        enabledModules:
            Array.isArray(org?.enabledModules) && org.enabledModules.length > 0
                ? org.enabledModules
                : ERP_MODULES.map((m) => m.id),
    });
    const [error, setError] = useState('');

    const toggleModule = (modId) => {
        setForm((p) => {
            const exists = p.enabledModules.includes(modId);
            return {
                ...p,
                enabledModules: exists
                    ? p.enabledModules.filter((m) => m !== modId)
                    : [...p.enabledModules, modId]
            };
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        if (!form.name.trim()) {
            setError('Organization Name is required.');
            return;
        }
        try {
            if (isEdit) {
                await updateMutation.mutateAsync({ id: org._id, ...form });
                showToast(`Updated "${form.name}"`, 'success');
            } else {
                await createMutation.mutateAsync(form);
                showToast(`Created organization "${form.name}"!`, 'success');
            }
            await onSaved();
        } catch (err) {
            setError(err.message || 'Failed to save organization');
        }
    };

    const isPending = createMutation.isPending || updateMutation.isPending;

    return (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-300 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
                <div className="px-5 py-3.5 bg-[#0f2942] text-white flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-teal-300" />
                        <h3 className="font-bold text-sm">
                            {isEdit ? `Edit Organization — ${org.name}` : 'Create New Organization'}
                        </h3>
                    </div>
                    <button type="button" onClick={onClose} className="text-slate-300 hover:text-white cursor-pointer">
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
                    {error && (
                        <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold rounded">
                            {error}
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                            <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Organization Name *</label>
                            <input
                                type="text"
                                value={form.name}
                                onChange={(e) => setForm({ ...form, name: e.target.value })}
                                placeholder="e.g. Rudra Exports Pvt Ltd"
                                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-blue-600 outline-none font-semibold"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Org Code</label>
                            <input
                                type="text"
                                value={form.orgCode}
                                onChange={(e) => setForm({ ...form, orgCode: e.target.value.toUpperCase() })}
                                placeholder="Auto (2, 3...) or RE2"
                                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-blue-600 outline-none font-bold uppercase"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                            <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Short / Brand Logo</label>
                            <input
                                type="text"
                                value={form.shortName}
                                onChange={(e) => setForm({ ...form, shortName: e.target.value })}
                                placeholder="e.g. RUDRA"
                                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded outline-none"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Financial Year</label>
                            <input
                                type="text"
                                value={form.financialYear}
                                onChange={(e) => setForm({ ...form, financialYear: e.target.value })}
                                placeholder="2026-2027"
                                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded outline-none font-semibold"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">GSTIN</label>
                            <input
                                type="text"
                                value={form.gstin}
                                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                                placeholder="Optional"
                                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded outline-none uppercase"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                            <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">City</label>
                            <input
                                type="text"
                                value={form.city}
                                onChange={(e) => setForm({ ...form, city: e.target.value })}
                                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded outline-none"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">State</label>
                            <input
                                type="text"
                                value={form.state}
                                onChange={(e) => setForm({ ...form, state: e.target.value })}
                                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded outline-none"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Mobile No.</label>
                            <input
                                type="text"
                                value={form.mobile}
                                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded outline-none"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1.5 flex items-center gap-1">
                            <Shield className="w-3.5 h-3.5 text-indigo-600" /> Dynamic Module Visibility for this Organization
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 bg-slate-50 rounded border border-slate-200">
                            {ERP_MODULES.map((m) => {
                                const checked = form.enabledModules.includes(m.id);
                                return (
                                    <label key={m.id} className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggleModule(m.id)}
                                            className="rounded text-indigo-600"
                                        />
                                        <span>{m.title}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-5 pt-1">
                        <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={form.isActive}
                                disabled={org?.isDefault}
                                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                                className="rounded text-emerald-600"
                            />
                            <span>Organization Active</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={form.isDefault}
                                disabled={org?.isDefault}
                                onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                                className="rounded text-indigo-600"
                            />
                            <span>Primary Default Workspace</span>
                        </label>
                    </div>

                    <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-1.5 border border-slate-300 rounded text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isPending}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white rounded text-xs font-bold disabled:opacity-50 cursor-pointer"
                        >
                            {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            {isEdit ? 'Save Organization' : 'Create Organization'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
