import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import StockLedger from "../../models/StockLedger";
import Inventory from "../../models/Inventory";
import { requireAuth } from "../../../lib/auth";
import { resolveOrganizationContext, withOrgFilter } from "../../../lib/orgContext";

export async function GET(req) {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });

        const { searchParams } = new URL(req.url);
        const itemCode = (searchParams.get("itemCode") || "").trim();
        const subItemId = (searchParams.get("subItemId") || "").trim();
        const from = searchParams.get("from");
        const to = searchParams.get("to");

        const extra = {};
        if (subItemId) extra.inventorySubItemId = subItemId;
        else if (itemCode) extra.itemCode = itemCode;

        if (from || to) {
            extra.date = {};
            if (from) extra.date.$gte = new Date(from);
            if (to) {
                const end = new Date(to);
                end.setHours(23, 59, 59, 999);
                extra.date.$lte = end;
            }
        }

        const rows = await StockLedger.find(withOrgFilter(org, extra)).sort({ date: -1, createdAt: -1 }).limit(500).lean();

        const totalIn = rows.reduce((s, r) => s + Number(r.inQty || 0), 0);
        const totalOut = rows.reduce((s, r) => s + Number(r.outQty || 0), 0);

        return NextResponse.json(
            {
                rows,
                summary: {
                    totalIn: Number(totalIn.toFixed(3)),
                    totalOut: Number(totalOut.toFixed(3)),
                    netMovement: Number((totalIn - totalOut).toFixed(3)),
                },
            },
            { status: 200 }
        );
    } catch (error) {
        console.error("Fetch stock ledger error:", error);
        return NextResponse.json({ error: "Failed to load stock movement ledger" }, { status: 500 });
    }
}

export async function POST(req) {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const body = await req.json();
        const inQty = Math.max(0, Number(body.inQty || 0));
        const outQty = Math.max(0, Number(body.outQty || 0));
        let closingQty = Number(body.closingQty ?? 0);

        if (body.inventoryGroupId && body.inventorySubItemId) {
            const grp = await Inventory.findOne(withOrgFilter(org, { _id: body.inventoryGroupId }));
            const sub = grp?.subItems?.find((s) => String(s._id) === String(body.inventorySubItemId));
            if (sub) {
                closingQty = Number(sub.stock || 0);
            }
        }

        const entry = await StockLedger.create({
            organizationId: org._id,
            date: body.date ? new Date(body.date) : new Date(),
            itemCode: body.itemCode || "",
            itemName: body.itemName || "Inventory Item",
            inventoryGroupId: body.inventoryGroupId || "",
            inventorySubItemId: body.inventorySubItemId || "",
            refType: body.refType || (inQty >= outQty ? "manual_in" : "manual_out"),
            refNo: body.refNo || "MANUAL",
            refId: body.refId || "",
            partyName: body.partyName || "",
            inQty,
            outQty,
            closingQty,
            rate: Number(body.rate || 0),
            amount: Number(body.amount || Number((Math.max(inQty, outQty) * Number(body.rate || 0)).toFixed(2))),
            note: body.note || "",
        });

        return NextResponse.json(entry, { status: 201 });
    } catch (error) {
        console.error("Create stock ledger entry error:", error);
        return NextResponse.json({ error: "Failed to log stock movement" }, { status: 500 });
    }
}
