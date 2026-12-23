import { ERP_MODULES } from '../../config/modules';

export const USER_ROLE_OPTIONS = [
    { value: 'admin', label: 'Org Admin (Client)', badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
    { value: 'manager', label: 'Manager', badgeClass: 'bg-blue-100 text-blue-800 border-blue-200' },
    { value: 'supervisor', label: 'Supervisor', badgeClass: 'bg-teal-100 text-teal-800 border-teal-200' },
    { value: 'operator', label: 'Floor Operator', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
    { value: 'staff', label: 'Staff', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
];

export const ORG_STAFF_ROLE_OPTIONS = USER_ROLE_OPTIONS.filter((r) => r.value !== 'admin');

export const ROLE_BADGE_MAP = {
    super_admin: { label: 'Main Admin', badgeClass: 'bg-purple-100 text-purple-800 border-purple-200' },
    ...Object.fromEntries(USER_ROLE_OPTIONS.map((r) => [r.value, { label: r.label, badgeClass: r.badgeClass }])),
};

export function normalizeUserPerms(rawPermissions) {
    if (!rawPermissions) return {};
    const plain = rawPermissions instanceof Map
        ? Object.fromEntries(rawPermissions)
        : { ...rawPermissions };

    const out = {};
    Object.keys(plain).forEach((k) => {
        out[k] = Array.isArray(plain[k]) ? [...plain[k]] : [];
    });

    if (out.BOM !== undefined || out.bom !== undefined) {
        const merged = Array.from(new Set([...(out.BOM || []), ...(out.bom || [])]));
        out.BOM = merged;
        out.bom = merged;
    }
    return out;
}

export function buildPermissionPreset(presetKey) {
    const perms = {};
    if (presetKey === 'none') return perms;

    ERP_MODULES.forEach((mod) => {
        const id = mod.id;
        if (presetKey === 'full') {
            perms[id] = [...mod.actions];
        } else if (presetKey === 'view_only') {
            perms[id] = ['view'];
        } else if (presetKey === 'orders_parties') {
            if (['customer', 'order'].includes(id)) perms[id] = [...mod.actions];
            else if (['BOM', 'reports'].includes(id)) perms[id] = ['view'];
        } else if (presetKey === 'production') {
            if (['process', 'assembling', 'dispatch'].includes(id)) perms[id] = [...mod.actions];
            else if (['order', 'inventory', 'BOM'].includes(id)) perms[id] = ['view'];
        } else if (presetKey === 'inventory_bom') {
            if (['inventory', 'BOM'].includes(id)) perms[id] = [...mod.actions];
            else if (['order', 'process'].includes(id)) perms[id] = ['view'];
        }
    });

    if (perms.BOM) perms.bom = [...perms.BOM];
    return perms;
}
