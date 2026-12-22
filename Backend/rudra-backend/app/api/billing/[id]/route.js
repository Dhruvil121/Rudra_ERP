import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import CommercialDoc from "../../../models/CommercialDoc";
import { requireAuth } from "../../../../lib/auth";

export async function PUT(req, context) {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { id } = await context.params;
        const body = await req.json();

        const existing = await CommercialDoc.findById(id);
        if (!existing) {
            return NextResponse.json({ error: "Document not found" }, { status: 404 });
        }

        const paidAmount =
            body.paidAmount !== undefined ? Math.max(0, Number(body.paidAmount)) : existing.paidAmount;
        const grandTotal =
            body.grandTotal !== undefined ? Number(body.grandTotal) : existing.grandTotal;
        const status =
            body.status ||
            (paidAmount >= grandTotal && grandTotal > 0
                ? "Paid"
                : paidAmount > 0
                ? "Partial"
                : "Unpaid");

        const updated = await CommercialDoc.findByIdAndUpdate(
            id,
            { ...body, paidAmount, status },
            { new: true }
        );

        return NextResponse.json(updated, { status: 200 });
    } catch (error) {
        console.error("Update commercial doc error:", error);
        return NextResponse.json({ error: "Failed to update document" }, { status: 500 });
    }
}

export async function DELETE(_req, context) {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { id } = await context.params;
        const deleted = await CommercialDoc.findByIdAndDelete(id);
        if (!deleted) {
            return NextResponse.json({ error: "Document not found" }, { status: 404 });
        }
        return NextResponse.json({ deleted: true, id }, { status: 200 });
    } catch (error) {
        console.error("Delete commercial doc error:", error);
        return NextResponse.json({ error: "Failed to delete document" }, { status: 500 });
    }
}
