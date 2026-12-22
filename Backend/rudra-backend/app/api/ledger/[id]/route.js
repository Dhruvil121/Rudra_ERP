import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import LedgerVoucher from "../../../models/LedgerVoucher";
import CommercialDoc from "../../../models/CommercialDoc";
import { requireAuth } from "../../../../lib/auth";

export async function DELETE(_req, context) {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { id } = await context.params;
        const deleted = await LedgerVoucher.findByIdAndDelete(id);
        if (!deleted) {
            return NextResponse.json({ error: "Voucher not found" }, { status: 404 });
        }

        // CLOSED LOOP: Revert settled amount & status on linked bill/invoice
        if (deleted.linkedDocId) {
            const doc = await CommercialDoc.findById(deleted.linkedDocId);
            if (doc) {
                const nextPaid = Math.max(0, Number((Number(doc.paidAmount || 0) - Number(deleted.amount || 0)).toFixed(2)));
                doc.paidAmount = nextPaid;
                doc.status =
                    nextPaid >= Number(doc.grandTotal || 0) && Number(doc.grandTotal || 0) > 0
                        ? "Paid"
                        : nextPaid > 0
                        ? "Partial"
                        : "Unpaid";
                if (String(doc.linkedVoucherId) === String(deleted._id)) {
                    doc.linkedVoucherId = "";
                }
                await doc.save();
            }
        }

        return NextResponse.json({ deleted: true, id }, { status: 200 });
    } catch (error) {
        console.error("Delete voucher error:", error);
        return NextResponse.json({ error: "Failed to delete voucher" }, { status: 500 });
    }
}
