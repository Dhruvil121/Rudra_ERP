import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import Organization from "../../../models/Organization";
import User from "../../../models/User";
import Order from "../../../models/Order";
import Customer from "../../../models/Customer";
import InventoryGroup from "../../../models/Inventory";
import { requireSuperAdmin } from "../../../../lib/auth";
import { buildOrgFilter, ensureDefaultOrganization, withOrgFilter } from "../../../../lib/orgContext";

// GET: Platform-level KPIs and live per-organization metrics (Main Admin / super_admin ONLY)
export async function GET() {
    try {
        const auth = await requireSuperAdmin();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        await ensureDefaultOrganization();

        const [organizations, users] = await Promise.all([
            Organization.find({}).sort({ isDefault: -1, createdAt: 1 }).lean(),
            User.find({}, { password: 0 }).sort({ createdAt: -1 }).lean(),
        ]);

        const orgStats = await Promise.all(
            organizations.map(async (org) => {
                const orgFilter = buildOrgFilter(org);
                const orgIdStr = String(org._id);

                const [ordersCount, pendingOrdersCount, customersCount, inventoryGroupsCount] =
                    await Promise.all([
                        Order.countDocuments(orgFilter),
                        Order.countDocuments(withOrgFilter(org, { status: { $ne: "Dispatched" } })),
                        Customer.countDocuments(orgFilter),
                        InventoryGroup.countDocuments(orgFilter),
                    ]);

                const assignedUsers = users.filter((u) => {
                    if (u.role === "super_admin") return false;
                    if (u.allOrganizations) return true;
                    const assigned = (u.organizationIds || []).map(String);
                    if (assigned.length === 0) return Boolean(org.isDefault);
                    return assigned.includes(orgIdStr);
                });

                return {
                    ...org,
                    metrics: {
                        ordersCount,
                        pendingOrdersCount,
                        customersCount,
                        inventoryGroupsCount,
                        userCount: assignedUsers.length,
                        activeUserCount: assignedUsers.filter((u) => u.isActive !== false).length,
                    },
                };
            })
        );

        const nonSuperUsers = users.filter((u) => u.role !== "super_admin");
        const kpis = {
            totalOrgs: organizations.length,
            activeOrgs: organizations.filter((o) => o.isActive !== false).length,
            suspendedOrgs: organizations.filter((o) => o.isActive === false).length,
            totalClientUsers: nonSuperUsers.length,
            activeClientUsers: nonSuperUsers.filter((u) => u.isActive !== false).length,
            suspendedClientUsers: nonSuperUsers.filter((u) => u.isActive === false).length,
        };

        return NextResponse.json(
            {
                kpis,
                organizations: orgStats,
                recentUsers: users.slice(0, 12),
            },
            { status: 200 }
        );
    } catch (error) {
        console.error("Main Admin overview error:", error);
        return NextResponse.json(
            { error: "Failed to load Main Admin overview" },
            { status: 500 }
        );
    }
}
