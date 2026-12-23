import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import dbConnect from "../../../lib/mongodb";
import User from "../../models/User";
import { requireAdminOrSuperAdmin } from "../../../lib/auth";
import { resolveOrganizationContext, userCanAccessOrg } from "../../../lib/orgContext";

const ORG_STAFF_ROLES = new Set(['manager', 'supervisor', 'operator', 'staff']);
const ALL_MANAGED_ROLES = new Set(['admin', 'manager', 'supervisor', 'operator', 'staff']);

function filterPermsToOrgModules(rawPerms, org) {
    if (!rawPerms || typeof rawPerms !== 'object') return {};
    const enabled = Array.isArray(org?.enabledModules) && org.enabledModules.length > 0
        ? new Set(org.enabledModules.map((m) => String(m).trim().toLowerCase()))
        : null;

    const out = {};
    Object.keys(rawPerms).forEach((k) => {
        if (enabled && !enabled.has(String(k).trim().toLowerCase())) return;
        out[k] = Array.isArray(rawPerms[k]) ? [...rawPerms[k]] : [];
    });
    if (out.BOM !== undefined || out.bom !== undefined) {
        const bomPerms = Array.from(new Set([...(out.BOM || []), ...(out.bom || [])]));
        out.BOM = bomPerms;
        out.bom = bomPerms;
    }
    return out;
}

// GET: List users (Main Admin sees all orgs; Client Org Admin sees ONLY their own organization's users)
export async function GET() {
    try {
        const auth = await requireAdminOrSuperAdmin();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();

        if (auth.user.role === 'super_admin') {
            const users = await User.find({}, { password: 0 }).sort({ createdAt: -1 });
            return NextResponse.json(users, { status: 200 });
        }

        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden || !org) {
            return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        }

        const allNonSuper = await User.find(
            { role: { $ne: 'super_admin' }, allOrganizations: { $ne: true } },
            { password: 0 }
        ).sort({ createdAt: -1 }).lean();

        const orgUsers = allNonSuper.filter((u) => {
            const plainUser = {
                ...u,
                organizationIds: (u.organizationIds || []).map(String),
                allOrganizations: Boolean(u.allOrganizations),
            };
            return userCanAccessOrg(plainUser, org);
        });

        return NextResponse.json(orgUsers, { status: 200 });
    } catch (error) {
        console.error("Fetch users error:", error);
        return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
    }
}

// POST: Create a new ERP user account (Main Admin = multi-org; Client Org Admin = strictly own org staff)
export async function POST(req) {
    try {
        const auth = await requireAdminOrSuperAdmin();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const body = await req.json();
        const {
            name,
            email,
            password,
            role = 'manager',
            department = '',
            phone = '',
            organizationIds = [],
            defaultOrganizationId = '',
            allOrganizations = false,
            isActive = true,
            permissions,
        } = body;

        // --- Validation ---
        if (!name || !email || !password) {
            return NextResponse.json(
                { error: "Name, email, and password are required" },
                { status: 400 }
            );
        }

        if (password.length < 6) {
            return NextResponse.json(
                { error: "Password must be at least 6 characters" },
                { status: 400 }
            );
        }

        // Check for duplicate email
        const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
        if (existingUser) {
            return NextResponse.json(
                { error: "A user with this email already exists" },
                { status: 409 }
            );
        }

        const isMainAdmin = auth.user.role === 'super_admin';
        let callerOrg = null;
        if (!isMainAdmin) {
            const ctx = await resolveOrganizationContext(auth.user);
            if (ctx.forbidden || !ctx.org) {
                return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
            }
            callerOrg = ctx.org;
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        let userPermissions = permissions ? { ...permissions } : {};
        if (userPermissions.BOM !== undefined || userPermissions.bom !== undefined) {
            const bomPerms = Array.from(new Set([
                ...(Array.isArray(userPermissions.BOM) ? userPermissions.BOM : []),
                ...(Array.isArray(userPermissions.bom) ? userPermissions.bom : [])
            ]));
            userPermissions.BOM = bomPerms;
            userPermissions.bom = bomPerms;
        }
        if (!isMainAdmin) {
            userPermissions = filterPermsToOrgModules(userPermissions, callerOrg);
        }

        const requestedRole = String(role || 'manager').trim().toLowerCase();
        const safeRole = isMainAdmin
            ? (ALL_MANAGED_ROLES.has(requestedRole) ? requestedRole : 'manager')
            : (ORG_STAFF_ROLES.has(requestedRole) ? requestedRole : 'manager');

        const cleanOrgIds = isMainAdmin
            ? (Array.isArray(organizationIds) ? organizationIds.filter(Boolean) : [])
            : [callerOrg._id];

        const newUser = new User({
            name: name.trim(),
            email: email.toLowerCase().trim(),
            password: hashedPassword,
            role: safeRole,
            department: String(department || '').trim(),
            phone: String(phone || '').trim(),
            organizationIds: cleanOrgIds,
            defaultOrganizationId: isMainAdmin
                ? (defaultOrganizationId || cleanOrgIds[0] || undefined)
                : callerOrg._id,
            allOrganizations: isMainAdmin ? Boolean(allOrganizations) : false,
            isActive: isActive !== false,
            permissions: userPermissions,
        });

        await newUser.save();

        const userResponse = newUser.toObject();
        delete userResponse.password;

        return NextResponse.json(userResponse, { status: 201 });
    } catch (error) {
        console.error("Create user error:", error);
        return NextResponse.json({ error: error.message || "Failed to create user" }, { status: 500 });
    }
}