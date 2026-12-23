import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import Organization from "../../models/Organization";
import User from "../../models/User";
import { requireAuth, requireSuperAdmin } from "../../../lib/auth";
import {
    DEFAULT_CORE_MODULES,
    ensureDefaultOrganization,
    resolveOrganizationContext,
    userCanAccessOrg,
} from "../../../lib/orgContext";

// GET: List organizations accessible to the current user (or ALL orgs for super_admin)
export async function GET() {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const defaultOrg = await ensureDefaultOrganization();
        const { org: activeOrg } = await resolveOrganizationContext(auth.user);

        const allOrgs = await Organization.find({}).sort({ isDefault: -1, createdAt: 1 }).lean();

        let visibleOrgs = allOrgs;
        if (auth.user.role !== "super_admin") {
            visibleOrgs = allOrgs.filter((o) => userCanAccessOrg(auth.user, o));
        } else {
            // Attach per-org assigned user counts for Super Admin overview
            const users = await User.find({}, { role: 1, organizationIds: 1, allOrganizations: 1, isActive: 1 }).lean();
            visibleOrgs = allOrgs.map((o) => {
                const orgIdStr = String(o._id);
                const userCount = users.filter((u) => {
                    if (u.role === "super_admin" || u.allOrganizations) return true;
                    const assigned = (u.organizationIds || []).map(String);
                    if (assigned.length === 0) return Boolean(o.isDefault);
                    return assigned.includes(orgIdStr);
                }).length;
                return { ...o, userCount };
            });
        }

        return NextResponse.json(
            {
                organizations: visibleOrgs,
                activeOrganization: activeOrg || defaultOrg,
            },
            { status: 200 }
        );
    } catch (error) {
        console.error("GET organizations error:", error);
        return NextResponse.json({ error: "Failed to fetch organizations" }, { status: 500 });
    }
}

// POST: Create a new organization (super_admin only)
export async function POST(req) {
    try {
        const auth = await requireSuperAdmin();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        await ensureDefaultOrganization();
        const body = await req.json();

        const name = String(body.name || "").trim();
        if (!name) {
            return NextResponse.json({ error: "Organization Name is required" }, { status: 400 });
        }

        let orgCode = String(body.orgCode || "").trim().toUpperCase();
        if (!orgCode) {
            const count = await Organization.countDocuments();
            let seq = count + 1;
            while (await Organization.exists({ orgCode: String(seq) })) {
                seq += 1;
            }
            orgCode = String(seq);
        } else {
            const duplicate = await Organization.findOne({ orgCode });
            if (duplicate) {
                return NextResponse.json(
                    { error: `Organization Code "${orgCode}" already exists` },
                    { status: 409 }
                );
            }
        }

        const enabledModules = Array.isArray(body.enabledModules) && body.enabledModules.length > 0
            ? body.enabledModules
            : DEFAULT_CORE_MODULES;

        if (body.isDefault === true) {
            await Organization.updateMany({}, { $set: { isDefault: false } });
        }

        const created = await Organization.create({
            orgCode,
            name,
            shortName: String(body.shortName || "").trim() || name.slice(0, 12).toUpperCase(),
            financialYear: String(body.financialYear || "2026-2027").trim() || "2026-2027",
            gstin: String(body.gstin || "").trim().toUpperCase(),
            mobile: String(body.mobile || "").trim(),
            email: String(body.email || "").trim(),
            address: String(body.address || "").trim(),
            city: String(body.city || "").trim(),
            state: String(body.state || "").trim(),
            isDefault: Boolean(body.isDefault),
            isActive: body.isActive !== false,
            enabledModules,
            settings: body.settings && typeof body.settings === "object" ? body.settings : {},
        });

        return NextResponse.json(created, { status: 201 });
    } catch (error) {
        console.error("Create organization error:", error);
        return NextResponse.json({ error: error.message || "Failed to create organization" }, { status: 500 });
    }
}
