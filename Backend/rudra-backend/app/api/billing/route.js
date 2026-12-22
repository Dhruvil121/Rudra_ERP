import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import CommercialDoc from "../../models/CommercialDoc";
import Inventory from "../../models/Inventory";
import { requireAuth } from "../../../lib/auth";

const DOC_PREFIX = {
    sales_invoice: "INV",
    challan: "DC",
    purchase_bill: "PUR",
    sales_return: "SR",
    credit_note: "CN",
    debit_note: "DN",
};

function computeTotals(items = [], gstType = "CGST_SGST") {
    let subtotal = 0;
    let totalTax = 0;

    const normalizedItems = items
        .filter((it) => it && String(it.description || "").trim())
        .map((it) => {
            const qty = Math.max(0, Number(it.qty || 0));
            const rate = Math.max(0, Number(it.rate || 0));
            const gstRate = gstType === "EXEMPT" ? 0 : Math.max(0, Number(it.gstRate ?? 18));
            const taxableAmount = Number((qty * rate).toFixed(2));
            const taxAmount = Number(((taxableAmount * gstRate) / 100).toFixed(2));
            const lineTotal = Number((taxableAmount + taxAmount).toFixed(2));
            subtotal += taxableAmount;
            totalTax += taxAmount;
            return {
                itemCode: String(it.itemCode || "").trim(),
                description: String(it.description || "").trim(),
                hsnCode: String(it.hsnCode || "").trim(),
                qty,
                uom: String(it.uom || "Pcs").trim(),
                rate,
                gstRate,
                taxableAmount,
                taxAmount,
                lineTotal,
                inventoryGroupId: String(it.inventoryGroupId || ""),
                inventorySubItemId: String(it.inventorySubItemId || ""),
            };
        });

    subtotal = Number(subtotal.toFixed(2));
    totalTax = Number(totalTax.toFixed(2));

    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;

    if (gstType === "CGST_SGST") {
        cgstTotal = Number((totalTax / 2).toFixed(2));
        sgstTotal = Number((totalTax - cgstTotal).toFixed(2));
    } else if (gstType === "IGST") {
        igstTotal = totalTax;
    }

    const rawGrand = subtotal + cgstTotal + sgstTotal + igstTotal;
    const roundedGrand = Math.round(rawGrand);
    const roundOff = Number((roundedGrand - rawGrand).toFixed(2));

    return {
        items: normalizedItems,
        subtotal,
        cgstTotal,
        sgstTotal,
        igstTotal,
        roundOff,
        grandTotal: roundedGrand,
    };
}

export async function GET(req) {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { searchParams } = new URL(req.url);
        const docType = searchParams.get("docType");
        const query = docType && docType !== "all" ? { docType } : {};

        const docs = await CommercialDoc.find(query).sort({ date: -1, createdAt: -1 });
        return NextResponse.json(docs, { status: 200 });
    } catch (error) {
        console.error("Fetch commercial docs error:", error);
        return NextResponse.json({ error: "Failed to fetch billing documents" }, { status: 500 });
    }
}

export async function POST(req) {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const body = await req.json();
        const docType = body.docType || "sales_invoice";
        const prefix = DOC_PREFIX[docType] || "DOC";

        let docNo = String(body.docNo || "").trim();
        if (!docNo) {
            const count = await CommercialDoc.countDocuments({ docType });
            docNo = `${prefix}-${1001 + count}`;
            // Ensure uniqueness if previous records were deleted
            while (await CommercialDoc.exists({ docNo })) {
                docNo = `${prefix}-${1001 + Math.floor(Math.random() * 9000)}`;
            }
        }

        const gstType = body.gstType || "CGST_SGST";
        const totals = computeTotals(body.items || [], gstType);
        const paidAmount = Math.max(0, Number(body.paidAmount || 0));
        const status =
            body.status === "Cancelled"
                ? "Cancelled"
                : paidAmount >= totals.grandTotal && totals.grandTotal > 0
                ? "Paid"
                : paidAmount > 0
                ? "Partial"
                : "Unpaid";

        // Auto-add stock to Master Inventory for Purchase Bills & Sales Returns if linked
        let stockSynced = false;
        if ((docType === "purchase_bill" || docType === "sales_return") && body.syncStock !== false) {
            for (const item of totals.items) {
                if (item.inventoryGroupId && item.inventorySubItemId && item.qty > 0) {
                    const grp = await Inventory.findById(item.inventoryGroupId);
                    if (grp && Array.isArray(grp.subItems)) {
                        const sub = grp.subItems.find(
                            (s) =>
                                String(s._id) === String(item.inventorySubItemId) ||
                                (item.itemCode && s.itemCode === item.itemCode)
                        );
                        if (sub) {
                            sub.stock = Number(sub.stock || 0) + Number(item.qty);
                            if (docType === "purchase_bill" && item.rate > 0) {
                                sub.unitCost = item.rate;
                            }
                            await grp.save();
                            stockSynced = true;
                        }
                    }
                }
            }
        }

        const created = await CommercialDoc.create({
            docType,
            docNo,
            date: body.date ? new Date(body.date) : new Date(),
            dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
            partyId: body.partyId || "",
            partyName: body.partyName || "Walk-in Party",
            partyCode: body.partyCode || "",
            partyGstin: body.partyGstin || "",
            partyCity: body.partyCity || "",
            partyType: docType === "purchase_bill" || docType === "debit_note" ? "vendor" : "customer",
            linkedOrderId: body.linkedOrderId || "",
            linkedPiNo: body.linkedPiNo || "",
            placeOfSupply: body.placeOfSupply || "Gujarat (24)",
            gstType,
            ...totals,
            paidAmount,
            status,
            stockSynced,
            notes: body.notes || "",
        });

        return NextResponse.json(created, { status: 201 });
    } catch (error) {
        console.error("Create commercial doc error:", error);
        if (error.code === 11000) {
            return NextResponse.json({ error: "Document number already exists" }, { status: 400 });
        }
        return NextResponse.json({ error: error.message || "Failed to create document" }, { status: 500 });
    }
}
