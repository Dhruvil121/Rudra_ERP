import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import CommercialDoc from "../../models/CommercialDoc";
import LedgerVoucher from "../../models/LedgerVoucher";
import Inventory from "../../models/Inventory";
import StockLedger from "../../models/StockLedger";
import VoucherSetup from "../../models/VoucherSetup";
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
            const freeQty = Math.max(0, Number(it.freeQty || 0));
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
                freeQty,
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

        let setupDoc = await VoucherSetup.findOne({ key: "default" });
        if (!setupDoc) setupDoc = await VoucherSetup.create({ key: "default" });
        const rule = setupDoc[docType] || {};
        const prefix = rule.prefix || DOC_PREFIX[docType] || "DOC";

        let docNo = String(body.docNo || "").trim();
        if (!docNo) {
            let seq = Number(rule.nextNumber || 1001);
            docNo = `${prefix}-${seq}`;
            while (await CommercialDoc.exists({ docNo })) {
                seq += 1;
                docNo = `${prefix}-${seq}`;
            }
            if (setupDoc[docType]) {
                setupDoc[docType].nextNumber = seq + 1;
                await setupDoc.save();
            }
        }

        const gstType = body.gstType || "CGST_SGST";
        const cashOrDebit = body.cashOrDebit || rule.defaultCashDebit || "Debit";
        const totals = computeTotals(body.items || [], gstType);
        const docDate = body.date ? new Date(body.date) : new Date();

        // Determine stock movement direction
        let stockDirection = "";
        let shouldSyncStock = false;
        if (docType === "purchase_bill" && body.syncStock !== false) {
            stockDirection = "in";
            shouldSyncStock = true;
        } else if (docType === "sales_return" && body.syncStock === true) {
            stockDirection = "in";
            shouldSyncStock = true;
        } else if ((docType === "sales_invoice" || docType === "challan") && body.syncStock === true) {
            stockDirection = "out";
            shouldSyncStock = true;
        }

        // Negative stock validation if blockNegativeStock enabled in Voucher Setup
        const stockWarnings = [];
        if (shouldSyncStock && stockDirection === "out") {
            for (const item of totals.items) {
                if (!item.inventoryGroupId || !item.inventorySubItemId) continue;
                const moveQty = Number(item.qty || 0) + Number(item.freeQty || 0);
                if (moveQty <= 0) continue;
                const grp = await Inventory.findById(item.inventoryGroupId);
                const sub = grp?.subItems?.find((s) => String(s._id) === String(item.inventorySubItemId));
                if (sub && Number(sub.stock || 0) < moveQty) {
                    if (rule.blockNegativeStock) {
                        return NextResponse.json(
                            {
                                error: `Insufficient stock for ${sub.name} (Available: ${sub.stock}, Required: ${moveQty})`,
                            },
                            { status: 400 }
                        );
                    }
                    stockWarnings.push(`${sub.name}: available ${sub.stock}, issued ${moveQty}`);
                }
            }
        }

        const isCashAutoPaid =
            cashOrDebit === "Cash" &&
            docType !== "challan" &&
            totals.grandTotal > 0;
        const paidAmount = isCashAutoPaid
            ? totals.grandTotal
            : Math.max(0, Number(body.paidAmount || 0));

        const status =
            body.status === "Cancelled"
                ? "Cancelled"
                : docType === "challan"
                ? "Unpaid"
                : paidAmount >= totals.grandTotal && totals.grandTotal > 0
                ? "Paid"
                : paidAmount > 0
                ? "Partial"
                : "Unpaid";

        const created = await CommercialDoc.create({
            docType,
            docNo,
            date: docDate,
            dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
            cashOrDebit,
            invType: body.invType || (docType === "challan" ? "Challan" : "Tax Invoice"),
            saleAccount: body.saleAccount || (docType === "purchase_bill" ? "Purchase A/c." : "Sales A/c."),
            docRefNo: body.docRefNo || body.linkedPiNo || "",
            docRefDate: body.docRefDate ? new Date(body.docRefDate) : undefined,
            revisedVoucher: Boolean(body.revisedVoucher),
            transportName: body.transportName || "",
            lrNo: body.lrNo || "",
            lrDate: body.lrDate ? new Date(body.lrDate) : undefined,
            deliveryAt: body.deliveryAt || body.partyCity || "",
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
            stockSynced: false,
            stockDirection,
            notes: body.notes || "",
        });

        // Apply Inventory Stock Sync + Write StockLedger audit rows
        let stockSynced = false;
        if (shouldSyncStock) {
            for (const item of totals.items) {
                if (!item.inventoryGroupId || !item.inventorySubItemId) continue;
                const moveQty = Number(item.qty || 0) + Number(item.freeQty || 0);
                if (moveQty <= 0) continue;

                const grp = await Inventory.findById(item.inventoryGroupId);
                if (!grp || !Array.isArray(grp.subItems)) continue;
                const sub = grp.subItems.find(
                    (s) =>
                        String(s._id) === String(item.inventorySubItemId) ||
                        (item.itemCode && s.itemCode === item.itemCode)
                );
                if (!sub) continue;

                if (stockDirection === "in") {
                    sub.stock = Number(sub.stock || 0) + moveQty;
                    if (docType === "purchase_bill" && rule.autoUpdateMasterRate !== false && item.rate > 0) {
                        sub.unitCost = item.rate;
                    }
                } else {
                    sub.stock = Number(sub.stock || 0) - moveQty;
                    if (docType === "sales_invoice" && rule.autoUpdateMasterRate !== false && item.rate > 0) {
                        sub.salesRate = item.rate;
                    }
                }
                await grp.save();
                stockSynced = true;

                await StockLedger.create({
                    date: docDate,
                    itemCode: sub.itemCode || item.itemCode || "",
                    itemName: sub.name || item.description,
                    inventoryGroupId: String(grp._id),
                    inventorySubItemId: String(sub._id),
                    refType: docType,
                    refNo: docNo,
                    refId: String(created._id),
                    partyName: created.partyName,
                    inQty: stockDirection === "in" ? moveQty : 0,
                    outQty: stockDirection === "out" ? moveQty : 0,
                    closingQty: Number(sub.stock || 0),
                    rate: Number(item.rate || 0),
                    amount: Number((moveQty * Number(item.rate || 0)).toFixed(2)),
                    note: body.notes || "",
                });
            }
            if (stockSynced) {
                created.stockSynced = true;
                await created.save();
            }
        }

        // Auto-create Cash Receipt / Payment Voucher when Cash mode is selected
        if (isCashAutoPaid) {
            const voucherType = docType === "purchase_bill" || docType === "sales_return" || docType === "credit_note" ? "payment" : "receipt";
            const vPrefix = voucherType === "receipt" ? "REC" : "PAY";
            const count = await LedgerVoucher.countDocuments({ voucherType });
            let voucherNo = `${vPrefix}-${1001 + count}`;
            while (await LedgerVoucher.exists({ voucherNo })) {
                voucherNo = `${vPrefix}-${1001 + Math.floor(Math.random() * 9000)}`;
            }
            const autoVoucher = await LedgerVoucher.create({
                voucherNo,
                voucherType,
                date: docDate,
                partyId: created.partyId,
                partyName: created.partyName,
                partyCode: created.partyCode,
                paymentMode: "Cash",
                accountName: "Cash Account",
                amount: totals.grandTotal,
                linkedDocId: String(created._id),
                linkedDocNo: created.docNo,
                isAutoGenerated: true,
                narration: `Auto Cash ${voucherType} for ${created.docNo}`,
            });
            created.linkedVoucherId = String(autoVoucher._id);
            await created.save();
        }

        return NextResponse.json(
            { ...created.toObject(), stockWarnings },
            { status: 201 }
        );
    } catch (error) {
        console.error("Create commercial doc error:", error);
        if (error.code === 11000) {
            return NextResponse.json({ error: "Document number already exists" }, { status: 400 });
        }
        return NextResponse.json({ error: error.message || "Failed to create document" }, { status: 500 });
    }
}
