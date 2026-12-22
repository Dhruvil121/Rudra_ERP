import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import Customer from "../../models/Customer";
import Order from "../../models/Order";
import Inventory from "../../models/Inventory";
import BOM from "../../models/BOM";
import Assembly from "../../models/Assembly";
import CommercialDoc from "../../models/CommercialDoc";
import LedgerVoucher from "../../models/LedgerVoucher";
import { requireAuth } from "../../../lib/auth";

export async function GET() {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const [customers, orders, inventory, boms, assemblies, commercialDocs, ledgerVouchers] =
            await Promise.all([
                Customer.find({}).lean(),
                Order.find({}).lean(),
                Inventory.find({}).lean(),
                BOM.find({}).lean(),
                Assembly.find({}).lean(),
                CommercialDoc.find({}).lean(),
                LedgerVoucher.find({}).lean(),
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
                    commercialDocs: commercialDocs.length,
                    ledgerVouchers: ledgerVouchers.length,
                },
                data: {
                    customers,
                    orders,
                    inventory,
                    boms,
                    assemblies,
                    commercialDocs,
                    ledgerVouchers,
                },
            },
            { status: 200 }
        );
    } catch (error) {
        console.error("Backup export error:", error);
        return NextResponse.json({ error: "Failed to generate backup" }, { status: 500 });
    }
}
