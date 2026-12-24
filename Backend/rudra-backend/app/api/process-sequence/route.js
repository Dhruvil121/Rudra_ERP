import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import ProcessSequence from "../../models/ProcessSequence";
import { checkPermission, ACTIONS } from "../../../lib/auth";
import { resolveOrganizationContext, withOrgFilter } from "../../../lib/orgContext";
import { hasProcessWorkStarted } from "../../../lib/processStatus";

export async function GET() {
    try {
        let auth = await checkPermission("process", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("order", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("assembling", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("dispatch", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("reports", ACTIONS.VIEW);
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
            { orderId: 1, status: 1, routeCardMeta: 1, steps: 1, updatedAt: 1, dispatchedAt: 1 }
        ).lean();

        const summaryMap = new Map();

        sequences.forEach((seq) => {
            const oid = String(seq.orderId || "");
            if (!oid) return;

            const existing = summaryMap.get(oid) || {
                orderId: oid,
                status: "",
                startDate: "",
                endDate: "",
                hasStarted: false,
                stepsCount: 0,
                updatedAt: null,
            };

            const steps = Array.isArray(seq.steps) ? seq.steps : [];
            const meta = seq.routeCardMeta || {};

            let earliestStepDate = "";
            steps.forEach((s) => {
                const sd = String(s?.fields?.startDate || "").trim();
                if (sd && (!earliestStepDate || sd < earliestStepDate)) {
                    earliestStepDate = sd;
                }
            });

            const seqStart = String(meta.startDate || earliestStepDate || "").trim();
            const seqEnd = String(meta.endDate || "").trim();

            if (seqStart && (!existing.startDate || seqStart < existing.startDate)) {
                existing.startDate = seqStart;
            }
            if (seqEnd && (!existing.endDate || seqEnd > existing.endDate)) {
                existing.endDate = seqEnd;
            }

            existing.stepsCount += steps.length;
            if (hasProcessWorkStarted(steps, meta)) {
                existing.hasStarted = true;
            }

            const seqStatus = String(seq.status || "");
            if (!existing.status || seqStatus === "Dispatched" || seqStatus === "Ready for Assembly" || existing.status === "New") {
                existing.status = seqStatus;
            }
            if (seq.updatedAt && (!existing.updatedAt || new Date(seq.updatedAt) > new Date(existing.updatedAt))) {
                existing.updatedAt = seq.updatedAt;
            }

            summaryMap.set(oid, existing);
        });

        return NextResponse.json(Array.from(summaryMap.values()), { status: 200 });
    } catch (error) {
        console.error("Fetch process sequence summaries error:", error);
        return NextResponse.json({ error: "Failed to fetch process summaries" }, { status: 500 });
    }
}
