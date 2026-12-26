import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import ProcessSequence from "../../../models/ProcessSequence";
import { checkPermission, ACTIONS } from "../../../../lib/auth";
import { resolveOrganizationContext, withOrgFilter } from "../../../../lib/orgContext";

export async function GET() {
    try {
        let auth = await checkPermission("process", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("process", ACTIONS.ADD);
        if (!auth.authorized) auth = await checkPermission("process", ACTIONS.EDIT);
        if (!auth.authorized) auth = await checkPermission("order", ACTIONS.VIEW);
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) {
            return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        }

        const sequences = await ProcessSequence.find(
            withOrgFilter(org),
            { "steps.processName": 1, "steps.partyName": 1, "steps.fields.partyName": 1 }
        ).lean();

        const mapByProcess = new Map();
        sequences.forEach((seq) => {
            (Array.isArray(seq.steps) ? seq.steps : []).forEach((s) => {
                const procKey = String(s?.processName || "").trim().toUpperCase();
                const name = String(s?.partyName || s?.fields?.partyName || "").trim();
                if (!procKey || !name) return;

                if (!mapByProcess.has(procKey)) {
                    mapByProcess.set(procKey, new Map());
                }
                const namesMap = mapByProcess.get(procKey);
                const lower = name.toLowerCase();
                if (!namesMap.has(lower)) {
                    namesMap.set(lower, name);
                }
            });
        });

        const byProcess = {};
        mapByProcess.forEach((namesMap, procKey) => {
            byProcess[procKey] = Array.from(namesMap.values()).sort((a, b) =>
                a.localeCompare(b, "en", { sensitivity: "base" })
            );
        });

        return NextResponse.json({ byProcess }, { status: 200 });
    } catch (error) {
        console.error("Fetch process operators error:", error);
        return NextResponse.json({ error: "Failed to fetch process operators" }, { status: 500 });
    }
}
