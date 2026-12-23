import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import ProcessSequence from "../../../models/ProcessSequence";
import { requireAdminOrSuperAdmin } from "../../../../lib/auth";
import { resolveOrganizationContext, withOrgFilter } from "../../../../lib/orgContext";

export async function GET() {
    try {
        const auth = await requireAdminOrSuperAdmin();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });

        const result = await ProcessSequence.aggregate([
            { $match: withOrgFilter(org) },
            { $unwind: "$steps" },
            { $group: { _id: "$steps.processName" } },
            { $sort: { _id: 1 } }
        ]);

        const stepNames = result.map(r => r._id);

        return NextResponse.json({ steps: stepNames }, { status: 200 });
    } catch (error) {
        console.error("Fetch process step names error:", error);
        return NextResponse.json({ error: "Failed to fetch process step names" }, { status: 500 });
    }
}
