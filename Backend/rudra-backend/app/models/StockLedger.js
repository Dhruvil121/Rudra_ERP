import mongoose from "mongoose";

const StockLedgerSchema = new mongoose.Schema(
    {
        date: { type: Date, default: Date.now, index: true },
        itemCode: { type: String, default: "", index: true },
        itemName: { type: String, required: true },
        inventoryGroupId: { type: String, default: "", index: true },
        inventorySubItemId: { type: String, default: "", index: true },
        refType: {
            type: String,
            enum: [
                "purchase_bill",
                "sales_invoice",
                "challan",
                "sales_return",
                "manual_in",
                "manual_out",
                "assembly",
                "opening",
            ],
            required: true,
        },
        refNo: { type: String, default: "" },
        refId: { type: String, default: "", index: true },
        partyName: { type: String, default: "" },
        inQty: { type: Number, default: 0 },
        outQty: { type: Number, default: 0 },
        closingQty: { type: Number, default: 0 },
        rate: { type: Number, default: 0 },
        amount: { type: Number, default: 0 },
        note: { type: String, default: "" },
    },
    { timestamps: true }
);

export default mongoose.models.StockLedger ||
    mongoose.model("StockLedger", StockLedgerSchema);
