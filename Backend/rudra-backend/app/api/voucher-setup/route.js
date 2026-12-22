import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import VoucherSetup from "../../models/VoucherSetup";
import { requireAuth } from "../../../lib/auth";

export async function GET() {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        let setup = await VoucherSetup.findOne({ key: "default" });
        if (!setup) {
            setup = await VoucherSetup.create({ key: "default" });
        }
        return NextResponse.json(setup, { status: 200 });
    } catch (error) {
        console.error("Fetch voucher setup error:", error);
        return NextResponse.json({ error: "Failed to load voucher setup" }, { status: 500 });
    }
}

export async function PUT(req) {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const body = await req.json();

        if (body.reset === true) {
            await VoucherSetup.deleteOne({ key: "default" });
            const fresh = await VoucherSetup.create({ key: "default" });
            return NextResponse.json(fresh, { status: 200 });
        }

        const allowedKeys = [
            "sales_invoice",
            "challan",
            "purchase_bill",
            "sales_return",
            "credit_note",
            "debit_note",
            "receipt",
            "payment",
        ];
        const patch = {};
        allowedKeys.forEach((k) => {
            if (body[k] && typeof body[k] === "object") {
                patch[k] = body[k];
            }
        });

        const updated = await VoucherSetup.findOneAndUpdate(
            { key: "default" },
            { $set: patch },
            { upsert: true, new: true }
        );
        return NextResponse.json(updated, { status: 200 });
    } catch (error) {
        console.error("Update voucher setup error:", error);
        return NextResponse.json({ error: "Failed to save voucher setup" }, { status: 500 });
    }
}
