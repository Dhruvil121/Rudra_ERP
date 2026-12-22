import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import Customer from "../../models/Customer";
import Order from "../../models/Order";
import Inventory from "../../models/Inventory";
import BOM from "../../models/BOM";
import Assembly from "../../models/Assembly";
import ProcessSequence from "../../models/ProcessSequence";
import CommercialDoc from "../../models/CommercialDoc";
import LedgerVoucher from "../../models/LedgerVoucher";
import StockLedger from "../../models/StockLedger";
import VoucherSetup from "../../models/VoucherSetup";
import { requireAuth } from "../../../lib/auth";

export async function GET() {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const [
            customers,
            orders,
            inventory,
            boms,
            assemblies,
            processSequences,
            commercialDocs,
            ledgerVouchers,
            stockLedger,
            voucherSetup,
        ] = await Promise.all([
            Customer.find({}).lean(),
            Order.find({}).lean(),
            Inventory.find({}).lean(),
            BOM.find({}).lean(),
            Assembly.find({}).lean(),
            ProcessSequence.find({}).lean(),
            CommercialDoc.find({}).lean(),
            LedgerVoucher.find({}).lean(),
            StockLedger.find({}).lean(),
            VoucherSetup.find({}).lean(),
        ]);

        return NextResponse.json(
            {
                exportedAt: new Date().toISOString(),
                app: "Rudra ERP — Industrial Suite",
                counts: {
                    customers: customers.length,
                    orders: orders.length,
                    inventoryGroups: inventory.length,
                    boms: boms.length,
                    assemblies: assemblies.length,
                    processSequences: processSequences.length,
                    commercialDocs: commercialDocs.length,
                    ledgerVouchers: ledgerVouchers.length,
                    stockLedgerRows: stockLedger.length,
                    voucherSetup: voucherSetup.length,
                },
                data: {
                    customers,
                    orders,
                    inventory,
                    boms,
                    assemblies,
                    processSequences,
                    commercialDocs,
                    ledgerVouchers,
                    stockLedger,
                    voucherSetup,
                },
            },
            { status: 200 }
        );
    } catch (error) {
        console.error("Backup export error:", error);
        return NextResponse.json({ error: "Failed to generate backup" }, { status: 500 });
    }
}
