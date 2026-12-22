import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import CommercialDoc from "../../../models/CommercialDoc";
import Inventory from "../../../models/Inventory";
import StockLedger from "../../../models/StockLedger";
import LedgerVoucher from "../../../models/LedgerVoucher";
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
        const doc = await CommercialDoc.findById(id);
        if (!doc) {
            return NextResponse.json({ error: "Document not found" }, { status: 404 });
        }

        // 1. Reverse Inventory stock movements if synced
        if (doc.stockSynced && doc.stockDirection) {
            const ledgerRows = await StockLedger.find({ refId: String(doc._id) });
            for (const row of ledgerRows) {
                if (!row.inventoryGroupId || !row.inventorySubItemId) continue;
                const grp = await Inventory.findById(row.inventoryGroupId);
                const sub = grp?.subItems?.find((s) => String(s._id) === String(row.inventorySubItemId));
                if (sub) {
                    sub.stock = Number(sub.stock || 0) - Number(row.inQty || 0) + Number(row.outQty || 0);
                    await grp.save();
                }
            }
            await StockLedger.deleteMany({ refId: String(doc._id) });
        }

        // 2. Delete auto-generated Cash voucher if created with this document
        if (doc.linkedVoucherId) {
            await LedgerVoucher.findByIdAndDelete(doc.linkedVoucherId);
        }

        // 3. Unlink any manual vouchers pointing to this deleted doc
        await LedgerVoucher.updateMany(
            { linkedDocId: String(doc._id) },
            { $set: { linkedDocId: "", linkedDocNo: `${doc.docNo} (Deleted)` } }
        );

        await CommercialDoc.findByIdAndDelete(id);
        return NextResponse.json({ deleted: true, id, stockReversed: Boolean(doc.stockSynced) }, { status: 200 });
    } catch (error) {
        console.error("Delete commercial doc error:", error);
        return NextResponse.json({ error: "Failed to delete document" }, { status: 500 });
    }
}
