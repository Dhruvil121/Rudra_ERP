import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import LedgerVoucher from "../../models/LedgerVoucher";
import CommercialDoc from "../../models/CommercialDoc";
import Customer from "../../models/Customer";
import { requireAuth } from "../../../lib/auth";

const VOUCHER_PREFIX = {
    receipt: "REC",
    payment: "PAY",
    contra: "CON",
    journal: "JRN",
};

const formatGroupLabel = (grp = "") => {
    const g = String(grp || "").toLowerCase().trim();
    if (g === "sundry_debtors") return "Sundry Debtors";
    if (g === "sundry_creditors") return "Sundry Creditors";
    if (!g) return "General";
    return g.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
};

export async function GET(req) {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { searchParams } = new URL(req.url);
        const from = searchParams.get("from");
        const to = searchParams.get("to");

        const dateQuery = {};
        if (from || to) {
            dateQuery.date = {};
            if (from) dateQuery.date.$gte = new Date(from);
            if (to) {
                const end = new Date(to);
                end.setHours(23, 59, 59, 999);
                dateQuery.date.$lte = end;
            }
        }

        const [customers, vouchers, docs] = await Promise.all([
            Customer.find({}).sort({ firmName: 1 }).lean(),
            LedgerVoucher.find(dateQuery).sort({ date: -1, createdAt: -1 }).lean(),
            CommercialDoc.find({ status: { $ne: "Cancelled" }, ...dateQuery }).sort({ date: -1 }).lean(),
        ]);

        let cashBalance = 0;
        let bankBalance = 0;
        let cgstInput = 0, sgstInput = 0, igstInput = 0;
        let cgstOutput = 0, sgstOutput = 0, igstOutput = 0;
        let salesAccount = 0;
        let purchaseAccount = 0;

        const partyMap = new Map();
        const ensureParty = (name, meta = {}) => {
            const code = String(meta.partyCode || "").trim().toUpperCase();
            const cleanName = String(name || "Unnamed Party").trim();
            const key = code || cleanName.toUpperCase();
            if (!partyMap.has(key)) {
                partyMap.set(key, {
                    key,
                    partyId: meta.partyId || "",
                    partyName: cleanName,
                    partyCode: meta.partyCode || "",
                    city: meta.city || "",
                    group: meta.group || "Sundry Debtors",
                    openingDebit: 0,
                    openingCredit: 0,
                    totalDebit: 0,
                    totalCredit: 0,
                    entries: [],
                });
            }
            const p = partyMap.get(key);
            if (!p.city && meta.city) p.city = meta.city;
            if (!p.partyCode && meta.partyCode) p.partyCode = meta.partyCode;
            return p;
        };

        // Seed all Customers & Vendors from Customer collection (including Opening Balance!)
        customers.forEach((c) => {
            const p = ensureParty(c.firmName || c.personalName, {
                partyId: String(c._id),
                partyCode: c.partyCode || "",
                city: c.city || "",
                group: formatGroupLabel(c.group),
            });
            const op = Number(c.openingBalance || 0);
            if (op > 0) {
                if ((c.balanceType || "Debit").toLowerCase() === "credit") {
                    p.openingCredit += op;
                } else {
                    p.openingDebit += op;
                }
            }
        });

        // Post Commercial Docs to Party Ledgers + GST Duties & Taxes + Sales/Purchase A/c.
        docs.forEach((doc) => {
            if (doc.docType === "challan") return;
            const amt = Number(doc.grandTotal || 0);
            const sub = Number(doc.subtotal || 0);
            const cg = Number(doc.cgstTotal || 0);
            const sg = Number(doc.sgstTotal || 0);
            const ig = Number(doc.igstTotal || 0);

            const p = ensureParty(doc.partyName, {
                partyId: doc.partyId,
                partyCode: doc.partyCode,
                city: doc.partyCity,
                group: doc.partyType === "vendor" ? "Sundry Creditors" : "Sundry Debtors",
            });

            if (doc.docType === "sales_invoice") {
                salesAccount += sub;
                cgstOutput += cg;
                sgstOutput += sg;
                igstOutput += ig;
                p.totalDebit += amt;
                p.entries.push({
                    id: String(doc._id),
                    date: doc.date || doc.createdAt,
                    refNo: doc.docNo,
                    type: `SALES (${doc.cashOrDebit || "Debit"})`,
                    debit: amt,
                    credit: 0,
                    note: doc.notes || doc.linkedPiNo || "",
                });
            } else if (doc.docType === "debit_note") {
                cgstInput -= cg;
                sgstInput -= sg;
                igstInput -= ig;
                p.totalDebit += amt;
                p.entries.push({
                    id: String(doc._id),
                    date: doc.date || doc.createdAt,
                    refNo: doc.docNo,
                    type: "DEBIT NOTE",
                    debit: amt,
                    credit: 0,
                    note: doc.notes || "",
                });
            } else if (doc.docType === "purchase_bill") {
                purchaseAccount += sub;
                cgstInput += cg;
                sgstInput += sg;
                igstInput += ig;
                p.totalCredit += amt;
                p.entries.push({
                    id: String(doc._id),
                    date: doc.date || doc.createdAt,
                    refNo: doc.docNo,
                    type: `PURCHASE (${doc.cashOrDebit || "Debit"})`,
                    debit: 0,
                    credit: amt,
                    note: doc.notes || "",
                });
            } else {
                // sales_return, credit_note
                cgstOutput -= cg;
                sgstOutput -= sg;
                igstOutput -= ig;
                p.totalCredit += amt;
                p.entries.push({
                    id: String(doc._id),
                    date: doc.date || doc.createdAt,
                    refNo: doc.docNo,
                    type: doc.docType.replace("_", " ").toUpperCase(),
                    debit: 0,
                    credit: amt,
                    note: doc.notes || "",
                });
            }
        });

        // Post Cash / Bank Vouchers
        vouchers.forEach((v) => {
            const amt = Number(v.amount || 0);
            const isCash = v.paymentMode === "Cash";
            if (v.voucherType === "receipt") {
                if (isCash) cashBalance += amt;
                else bankBalance += amt;
                const p = ensureParty(v.partyName, { partyCode: v.partyCode, group: "Sundry Debtors" });
                p.totalCredit += amt;
                p.entries.push({
                    id: String(v._id),
                    date: v.date || v.createdAt,
                    refNo: v.voucherNo,
                    type: `RECEIPT (${v.paymentMode})`,
                    debit: 0,
                    credit: amt,
                    note: v.narration || v.chequeNo || v.referenceNo || "",
                });
            } else if (v.voucherType === "payment") {
                if (isCash) cashBalance -= amt;
                else bankBalance -= amt;
                const p = ensureParty(v.partyName, { partyCode: v.partyCode, group: "Sundry Creditors" });
                p.totalDebit += amt;
                p.entries.push({
                    id: String(v._id),
                    date: v.date || v.createdAt,
                    refNo: v.voucherNo,
                    type: `PAYMENT (${v.paymentMode})`,
                    debit: amt,
                    credit: 0,
                    note: v.narration || v.chequeNo || v.referenceNo || "",
                });
            }
        });

        const partyLedgers = Array.from(partyMap.values())
            .map((p) => {
                const openingNet = Number((p.openingDebit - p.openingCredit).toFixed(2));
                const netBalance = Number((openingNet + p.totalDebit - p.totalCredit).toFixed(2));
                return {
                    ...p,
                    openingNet,
                    totalDebit: Number(p.totalDebit.toFixed(2)),
                    totalCredit: Number(p.totalCredit.toFixed(2)),
                    netBalance,
                    entries: p.entries.sort((a, b) => new Date(b.date) - new Date(a.date)),
                };
            })
            .sort((a, b) => a.partyName.localeCompare(b.partyName));

        const receivables = partyLedgers
            .filter((p) => p.netBalance > 0.01)
            .map((p) => ({
                key: p.key,
                partyName: p.partyName,
                partyCode: p.partyCode,
                city: p.city,
                pendingAmount: p.netBalance,
            }))
            .sort((a, b) => b.pendingAmount - a.pendingAmount);

        const payables = partyLedgers
            .filter((p) => p.netBalance < -0.01)
            .map((p) => ({
                key: p.key,
                partyName: p.partyName,
                partyCode: p.partyCode,
                city: p.city,
                pendingAmount: Number(Math.abs(p.netBalance).toFixed(2)),
            }))
            .sort((a, b) => b.pendingAmount - a.pendingAmount);

        const systemAccounts = [
            { key: "SYS-CASH", partyName: "Cash Account", group: "Cash-in-hand", city: "", openingNet: 0, netBalance: Number(cashBalance.toFixed(2)), entries: [] },
            { key: "SYS-BANK", partyName: "Bank / UPI Account", group: "Bank Accounts", city: "", openingNet: 0, netBalance: Number(bankBalance.toFixed(2)), entries: [] },
            { key: "SYS-SALES", partyName: "Sales A/c.", group: "Income", city: "", openingNet: 0, netBalance: -Number(salesAccount.toFixed(2)), entries: [] },
            { key: "SYS-PURCH", partyName: "Purchase A/c.", group: "Expense", city: "", openingNet: 0, netBalance: Number(purchaseAccount.toFixed(2)), entries: [] },
            { key: "SYS-CGST-IN", partyName: "CGST Input A/c.", group: "Duties & Taxes", city: "", openingNet: 0, netBalance: Number(cgstInput.toFixed(2)), entries: [] },
            { key: "SYS-SGST-IN", partyName: "SGST Input A/c.", group: "Duties & Taxes", city: "", openingNet: 0, netBalance: Number(sgstInput.toFixed(2)), entries: [] },
            { key: "SYS-IGST-IN", partyName: "IGST Input A/c.", group: "Duties & Taxes", city: "", openingNet: 0, netBalance: Number(igstInput.toFixed(2)), entries: [] },
            { key: "SYS-CGST-OUT", partyName: "CGST Output A/c.", group: "Duties & Taxes", city: "", openingNet: 0, netBalance: -Number(cgstOutput.toFixed(2)), entries: [] },
            { key: "SYS-SGST-OUT", partyName: "SGST Output A/c.", group: "Duties & Taxes", city: "", openingNet: 0, netBalance: -Number(sgstOutput.toFixed(2)), entries: [] },
            { key: "SYS-IGST-OUT", partyName: "IGST Output A/c.", group: "Duties & Taxes", city: "", openingNet: 0, netBalance: -Number(igstOutput.toFixed(2)), entries: [] },
        ];

        const totalReceivable = receivables.reduce((s, r) => s + r.pendingAmount, 0);
        const totalPayable = payables.reduce((s, r) => s + r.pendingAmount, 0);

        return NextResponse.json(
            {
                summary: {
                    totalReceivable: Number(totalReceivable.toFixed(2)),
                    totalPayable: Number(totalPayable.toFixed(2)),
                    cashBalance: Number(cashBalance.toFixed(2)),
                    bankBalance: Number(bankBalance.toFixed(2)),
                    salesTotal: Number(salesAccount.toFixed(2)),
                    purchaseTotal: Number(purchaseAccount.toFixed(2)),
                },
                partyLedgers,
                receivables,
                payables,
                systemAccounts,
                accountMaster: [...systemAccounts, ...partyLedgers],
                vouchers,
            },
            { status: 200 }
        );
    } catch (error) {
        console.error("Fetch ledger error:", error);
        return NextResponse.json({ error: "Failed to fetch ledger" }, { status: 500 });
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
        const voucherType = body.voucherType || "receipt";
        const prefix = VOUCHER_PREFIX[voucherType] || "VCH";

        let voucherNo = String(body.voucherNo || "").trim();
        if (!voucherNo) {
            const count = await LedgerVoucher.countDocuments({ voucherType });
            voucherNo = `${prefix}-${1001 + count}`;
            while (await LedgerVoucher.exists({ voucherNo })) {
                voucherNo = `${prefix}-${1001 + Math.floor(Math.random() * 9000)}`;
            }
        }

        const amount = Math.max(0, Number(body.amount || 0));
        if (amount <= 0) {
            return NextResponse.json({ error: "Amount must be greater than 0" }, { status: 400 });
        }

        const paymentMode = body.paymentMode || "Cash";
        const created = await LedgerVoucher.create({
            voucherNo,
            voucherType,
            date: body.date ? new Date(body.date) : new Date(),
            partyId: body.partyId || "",
            partyName: body.partyName || "Cash / General",
            partyCode: body.partyCode || "",
            paymentMode,
            accountName: body.accountName || (paymentMode === "Cash" ? "Cash Account" : "Bank / UPI Account"),
            bankName: body.bankName || "",
            chequeNo: body.chequeNo || "",
            referenceNo: body.referenceNo || "",
            amount,
            linkedDocId: body.linkedDocId || "",
            linkedDocNo: body.linkedDocNo || "",
            narration: body.narration || "",
        });

        // Auto-settle linked Invoice / Purchase Bill if specified
        if (body.linkedDocId) {
            const doc = await CommercialDoc.findById(body.linkedDocId);
            if (doc) {
                const nextPaid = Number((Number(doc.paidAmount || 0) + amount).toFixed(2));
                doc.paidAmount = nextPaid;
                doc.status = nextPaid >= Number(doc.grandTotal || 0) ? "Paid" : "Partial";
                await doc.save();
            }
        }

        return NextResponse.json(created, { status: 201 });
    } catch (error) {
        console.error("Create ledger voucher error:", error);
        return NextResponse.json({ error: error.message || "Failed to save voucher" }, { status: 500 });
    }
}
