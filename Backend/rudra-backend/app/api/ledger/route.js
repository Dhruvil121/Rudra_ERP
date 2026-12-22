import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import LedgerVoucher from "../../models/LedgerVoucher";
import CommercialDoc from "../../models/CommercialDoc";
import { requireAuth } from "../../../lib/auth";

const VOUCHER_PREFIX = {
    receipt: "REC",
    payment: "PAY",
    contra: "CON",
    journal: "JRN",
};

export async function GET() {
    try {
        const auth = await requireAuth();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const [vouchers, docs] = await Promise.all([
            LedgerVoucher.find({}).sort({ date: -1, createdAt: -1 }),
            CommercialDoc.find({ status: { $ne: "Cancelled" } }).sort({ date: -1 }),
        ]);

        // Compute Cash/Bank balances and Party Receivable/Payable Khata
        let cashBalance = 0;
        let bankBalance = 0;
        const partyMap = new Map();

        const ensureParty = (name, code = "", type = "customer") => {
            const key = (code || name || "UNKNOWN").trim().toUpperCase();
            if (!partyMap.has(key)) {
                partyMap.set(key, {
                    key,
                    partyName: name || "Unnamed Party",
                    partyCode: code || "",
                    partyType: type,
                    totalDebit: 0, // Customer owes us (Sales Invoice, Debit Note, Payment)
                    totalCredit: 0, // We owe party / Party paid us (Purchase Bill, Sales Return, Credit Note, Receipt)
                    entries: [],
                });
            }
            return partyMap.get(key);
        };

        docs.forEach((doc) => {
            if (doc.docType === "challan") return; // Delivery challan is non-financial
            const p = ensureParty(doc.partyName, doc.partyCode, doc.partyType);
            const amt = Number(doc.grandTotal || 0);
            if (doc.docType === "sales_invoice" || doc.docType === "debit_note") {
                p.totalDebit += amt;
                p.entries.push({
                    id: String(doc._id),
                    date: doc.date || doc.createdAt,
                    refNo: doc.docNo,
                    type: doc.docType.replace("_", " ").toUpperCase(),
                    debit: amt,
                    credit: 0,
                    note: doc.notes || doc.linkedPiNo || "",
                });
            } else {
                // purchase_bill, sales_return, credit_note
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

        vouchers.forEach((v) => {
            const amt = Number(v.amount || 0);
            const isCash = v.paymentMode === "Cash";
            if (v.voucherType === "receipt") {
                if (isCash) cashBalance += amt;
                else bankBalance += amt;
                const p = ensureParty(v.partyName, v.partyCode, "customer");
                p.totalCredit += amt;
                p.entries.push({
                    id: String(v._id),
                    date: v.date || v.createdAt,
                    refNo: v.voucherNo,
                    type: `RECEIPT (${v.paymentMode})`,
                    debit: 0,
                    credit: amt,
                    note: v.narration || v.referenceNo || "",
                });
            } else if (v.voucherType === "payment") {
                if (isCash) cashBalance -= amt;
                else bankBalance -= amt;
                const p = ensureParty(v.partyName, v.partyCode, "vendor");
                p.totalDebit += amt;
                p.entries.push({
                    id: String(v._id),
                    date: v.date || v.createdAt,
                    refNo: v.voucherNo,
                    type: `PAYMENT (${v.paymentMode})`,
                    debit: amt,
                    credit: 0,
                    note: v.narration || v.referenceNo || "",
                });
            }
        });

        const partyLedgers = Array.from(partyMap.values()).map((p) => {
            const netBalance = Number((p.totalDebit - p.totalCredit).toFixed(2));
            return {
                ...p,
                totalDebit: Number(p.totalDebit.toFixed(2)),
                totalCredit: Number(p.totalCredit.toFixed(2)),
                netBalance, // > 0 => Receivable (Dr), < 0 => Payable (Cr)
                entries: p.entries.sort((a, b) => new Date(b.date) - new Date(a.date)),
            };
        });

        const totalReceivable = partyLedgers
            .filter((p) => p.netBalance > 0)
            .reduce((s, p) => s + p.netBalance, 0);
        const totalPayable = partyLedgers
            .filter((p) => p.netBalance < 0)
            .reduce((s, p) => s + Math.abs(p.netBalance), 0);

        return NextResponse.json(
            {
                summary: {
                    totalReceivable: Number(totalReceivable.toFixed(2)),
                    totalPayable: Number(totalPayable.toFixed(2)),
                    cashBalance: Number(cashBalance.toFixed(2)),
                    bankBalance: Number(bankBalance.toFixed(2)),
                },
                partyLedgers,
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

        const created = await LedgerVoucher.create({
            voucherNo,
            voucherType,
            date: body.date ? new Date(body.date) : new Date(),
            partyId: body.partyId || "",
            partyName: body.partyName || "Cash / General",
            partyCode: body.partyCode || "",
            paymentMode: body.paymentMode || "Cash",
            bankName: body.bankName || "",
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
