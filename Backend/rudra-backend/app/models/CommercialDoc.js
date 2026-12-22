import mongoose from "mongoose";

const CommercialItemSchema = new mongoose.Schema(
    {
        itemCode: { type: String, default: "" },
        description: { type: String, required: true },
        hsnCode: { type: String, default: "" },
        qty: { type: Number, default: 1 },
        freeQty: { type: Number, default: 0 },
        uom: { type: String, default: "Pcs" },
        rate: { type: Number, default: 0 },
        gstRate: { type: Number, default: 18 },
        taxableAmount: { type: Number, default: 0 },
        taxAmount: { type: Number, default: 0 },
        lineTotal: { type: Number, default: 0 },
        inventoryGroupId: { type: String, default: "" },
        inventorySubItemId: { type: String, default: "" },
    },
    { _id: false }
);

const CommercialDocSchema = new mongoose.Schema(
    {
        docType: {
            type: String,
            enum: [
                "sales_invoice",
                "challan",
                "purchase_bill",
                "sales_return",
                "credit_note",
                "debit_note",
            ],
            required: true,
            index: true,
        },
        docNo: { type: String, required: true, unique: true },
        date: { type: Date, default: Date.now },
        dueDate: { type: Date },
        cashOrDebit: { type: String, enum: ["Debit", "Cash"], default: "Debit" },
        invType: { type: String, default: "Tax Invoice" },
        saleAccount: { type: String, default: "" },
        docRefNo: { type: String, default: "" },
        docRefDate: { type: Date },
        revisedVoucher: { type: Boolean, default: false },
        transportName: { type: String, default: "" },
        lrNo: { type: String, default: "" },
        lrDate: { type: Date },
        deliveryAt: { type: String, default: "" },
        partyId: { type: String, default: "" },
        partyName: { type: String, required: true },
        partyCode: { type: String, default: "" },
        partyGstin: { type: String, default: "" },
        partyCity: { type: String, default: "" },
        partyType: {
            type: String,
            enum: ["customer", "vendor"],
            default: "customer",
        },
        linkedOrderId: { type: String, default: "" },
        linkedPiNo: { type: String, default: "" },
        placeOfSupply: { type: String, default: "Gujarat (24)" },
        gstType: {
            type: String,
            enum: ["CGST_SGST", "IGST", "EXEMPT"],
            default: "CGST_SGST",
        },
        items: { type: [CommercialItemSchema], default: [] },
        subtotal: { type: Number, default: 0 },
        cgstTotal: { type: Number, default: 0 },
        sgstTotal: { type: Number, default: 0 },
        igstTotal: { type: Number, default: 0 },
        roundOff: { type: Number, default: 0 },
        grandTotal: { type: Number, default: 0 },
        paidAmount: { type: Number, default: 0 },
        status: {
            type: String,
            enum: ["Unpaid", "Partial", "Paid", "Cancelled"],
            default: "Unpaid",
        },
        stockSynced: { type: Boolean, default: false },
        stockDirection: { type: String, enum: ["", "in", "out"], default: "" },
        linkedVoucherId: { type: String, default: "" },
        notes: { type: String, default: "" },
    },
    { timestamps: true }
);

export default mongoose.models.CommercialDoc ||
    mongoose.model("CommercialDoc", CommercialDocSchema);
