import mongoose from "mongoose";

const LedgerVoucherSchema = new mongoose.Schema(
    {
        voucherNo: { type: String, required: true, unique: true },
        voucherType: {
            type: String,
            enum: ["receipt", "payment", "contra", "journal"],
            required: true,
            index: true,
        },
        date: { type: Date, default: Date.now },
        partyId: { type: String, default: "" },
        partyName: { type: String, required: true },
        partyCode: { type: String, default: "" },
        paymentMode: {
            type: String,
            enum: ["Cash", "Bank Transfer", "UPI", "Cheque"],
            default: "Cash",
        },
        bankName: { type: String, default: "" },
        referenceNo: { type: String, default: "" },
        amount: { type: Number, required: true, min: 0 },
        linkedDocId: { type: String, default: "" },
        linkedDocNo: { type: String, default: "" },
        narration: { type: String, default: "" },
    },
    { timestamps: true }
);

export default mongoose.models.LedgerVoucher ||
    mongoose.model("LedgerVoucher", LedgerVoucherSchema);
