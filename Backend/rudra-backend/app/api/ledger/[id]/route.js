import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import LedgerVoucher from "../../../models/LedgerVoucher";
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
        return NextResponse.json({ deleted: true, id }, { status: 200 });
    } catch (error) {
        console.error("Delete voucher error:", error);
        return NextResponse.json({ error: "Failed to delete voucher" }, { status: 500 });
    }
}
