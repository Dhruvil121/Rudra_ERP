import { headers } from "next/headers";
import Organization from "../app/models/Organization";
import Order from "../app/models/Order";
import InventoryGroup from "../app/models/Inventory";

export const DEFAULT_CORE_MODULES = [
    "customer",
    "order",
    "inventory",
    "BOM",
    "process",
    "assembling",
    "dispatch",
    "reports",
    "leads",
];

let multiOrgIndexesChecked = false;

export async function ensureMultiOrgIndexes() {
    if (multiOrgIndexesChecked) return;
    multiOrgIndexesChecked = true;
    try {
        await Order.collection.dropIndex("piNo_1");
    } catch {
        // Ignore if index already dropped or not created yet
    }
    try {
        await InventoryGroup.collection.dropIndex("groupId_1");
    } catch {
        // Ignore if index already dropped or not created yet
    }
}

export async function ensureDefaultOrganization() {
    await ensureMultiOrgIndexes();

    let defaultOrg = await Organization.findOne({ isDefault: true });
    if (defaultOrg) return defaultOrg;

    const firstOrg = await Organization.findOne({}).sort({ createdAt: 1 });
    if (firstOrg) {
        firstOrg.isDefault = true;
        if (firstOrg.isActive === false) firstOrg.isActive = true;
        await firstOrg.save();
        return firstOrg;
    }

    defaultOrg = await Organization.create({
        orgCode: "1",
        name: "Rudra Hardware Enterprise",
        shortName: "RUDRA",
        financialYear: "2026-2027",
        city: "Rajkot",
        state: "Gujarat",
        isDefault: true,
        isActive: true,
        enabledModules: DEFAULT_CORE_MODULES,
        settings: {},
    });

    return defaultOrg;
}

/**
 * Determine if a user has access to a given organization document.
 */
export function userCanAccessOrg(user, org) {
    if (!user || !org) return false;
    if (user.role === "super_admin") return true;
    if (user.allOrganizations) return org.isActive !== false;

    const assigned = Array.isArray(user.organizationIds)
        ? user.organizationIds.map((id) => String(id))
        : [];

    // Backward-compatible: users created before multi-org inherit access to the default org
    if (assigned.length === 0) {
        return org.isDefault === true && org.isActive !== false;
    }

    return org.isActive !== false && assigned.includes(String(org._id));
}

/**
 * Resolve the active organization for the current HTTP request via `x-organization-id` header
 * (or user's defaultOrganizationId / system default organization).
 */
export async function resolveOrganizationContext(authUser) {
    const defaultOrg = await ensureDefaultOrganization();
    const headersList = await headers();
    const requestedOrgId = headersList.get("x-organization-id")?.trim();

    if (requestedOrgId) {
        try {
            const found = await Organization.findById(requestedOrgId);
            if (found) {
                if (userCanAccessOrg(authUser, found)) {
                    return { org: found, forbidden: false };
                }
                return { org: null, forbidden: true };
            }
        } catch {
            // Invalid ObjectId -> fall back cleanly
        }
    }

    if (authUser?.defaultOrganizationId) {
        try {
            const userDefault = await Organization.findById(authUser.defaultOrganizationId);
            if (userDefault && userCanAccessOrg(authUser, userDefault)) {
                return { org: userDefault, forbidden: false };
            }
        } catch {
            // Fallback to first permitted org
        }
    }

    if (authUser && authUser.role !== "super_admin" && !authUser.allOrganizations) {
        const assigned = Array.isArray(authUser.organizationIds) ? authUser.organizationIds : [];
        if (assigned.length > 0) {
            const firstPermitted = await Organization.findOne({
                _id: { $in: assigned },
                isActive: { $ne: false },
            }).sort({ isDefault: -1, createdAt: 1 });
            if (firstPermitted) {
                return { org: firstPermitted, forbidden: false };
            }
            return { org: null, forbidden: true };
        }
    }

    if (authUser && authUser.role !== "super_admin" && !userCanAccessOrg(authUser, defaultOrg)) {
        return { org: null, forbidden: true };
    }

    return { org: defaultOrg, forbidden: false };
}

/**
 * Scope MongoDB queries cleanly per organization.
 * Default organization includes legacy documents without organizationId so existing data stays intact.
 */
export function buildOrgFilter(org) {
    if (!org?._id) return {};
    if (org.isDefault) {
        return {
            $or: [
                { organizationId: org._id },
                { organizationId: { $exists: false } },
                { organizationId: null },
            ],
        };
    }
    return { organizationId: org._id };
}

/**
 * Combine an organization scope filter with additional MongoDB query criteria without $or collisions.
 */
export function withOrgFilter(org, extraFilter = {}) {
    const scope = buildOrgFilter(org);
    const hasExtra = extraFilter && Object.keys(extraFilter).length > 0;
    const hasScope = scope && Object.keys(scope).length > 0;
    if (!hasScope) return extraFilter || {};
    if (!hasExtra) return scope;
    return { $and: [scope, extraFilter] };
}
