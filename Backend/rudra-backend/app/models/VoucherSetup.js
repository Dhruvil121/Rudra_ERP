import mongoose from "mongoose";

const VoucherRuleSchema = new mongoose.Schema(
    {
        defaultCashDebit: { type: String, enum: ["Debit", "Cash"], default: "Debit" },
        freeQtyRequired: { type: Boolean, default: true },
        negativeStockWarning: { type: Boolean, default: true },
        blockNegativeStock: { type: Boolean, default: false },
        autoUpdateMasterRate: { type: Boolean, default: true },
        autoAlignNumber: { type: Boolean, default: true },
        defaultGstRate: { type: Number, default: 18 },
        prefix: { type: String, default: "DOC" },
        nextNumber: { type: Number, default: 1001 },
    },
    { _id: false }
);

const VoucherSetupSchema = new mongoose.Schema(
    {
        key: { type: String, unique: true, default: "default" },
        sales_invoice: {
            type: VoucherRuleSchema,
            default: () => ({ prefix: "INV", defaultCashDebit: "Debit", freeQtyRequired: true }),
        },
        challan: {
            type: VoucherRuleSchema,
            default: () => ({ prefix: "DC", defaultCashDebit: "Debit", defaultGstRate: 0, freeQtyRequired: true }),
        },
        purchase_bill: {
            type: VoucherRuleSchema,
            default: () => ({ prefix: "PUR", defaultCashDebit: "Debit", autoUpdateMasterRate: true, freeQtyRequired: false }),
        },
        sales_return: {
            type: VoucherRuleSchema,
            default: () => ({ prefix: "SR", defaultCashDebit: "Debit", freeQtyRequired: false }),
        },
        credit_note: {
            type: VoucherRuleSchema,
            default: () => ({ prefix: "CN", defaultCashDebit: "Debit", freeQtyRequired: false }),
        },
        debit_note: {
            type: VoucherRuleSchema,
            default: () => ({ prefix: "DN", defaultCashDebit: "Debit", freeQtyRequired: false }),
        },
        receipt: {
            type: VoucherRuleSchema,
            default: () => ({ prefix: "REC", defaultCashDebit: "Cash", defaultGstRate: 0 }),
        },
        payment: {
            type: VoucherRuleSchema,
            default: () => ({ prefix: "PAY", defaultCashDebit: "Cash", defaultGstRate: 0 }),
        },
    },
    { timestamps: true }
);

export default mongoose.models.VoucherSetup ||
    mongoose.model("VoucherSetup", VoucherSetupSchema);
