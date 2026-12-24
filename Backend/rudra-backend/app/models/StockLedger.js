import mongoose from "mongoose";

const StockLedgerSchema = new mongoose.Schema(
    {
        organizationId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", index: true },
        date: { type: Date, default: Date.now, index: true },
        itemCode: { type: String, default: "", index: true },
        itemName: { type: String, required: true },
        inventoryGroupId: { type: String, default: "", index: true },
        inventorySubItemId: { type: String, default: "", index: true },
        groupName: { type: String, default: "" },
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
                "order_deduct",
                "order_restore",
            ],
            required: true,
        },
        refNo: { type: String, default: "" },
        refId: { type: String, default: "", index: true },
        partyName: { type: String, default: "" },
        rudraCode: { type: String, default: "" },
        size: { type: String, default: "" },
        finishing: { type: String, default: "" },
        unitType: { type: String, default: "" },
        leftQty: { type: Number, default: 0 },
        rightQty: { type: Number, default: 0 },
        inQty: { type: Number, default: 0 },
        outQty: { type: Number, default: 0 },
        closingQty: { type: Number, default: 0 },
        rate: { type: Number, default: 0 },
        amount: { type: Number, default: 0 },
        note: { type: String, default: "" },
    },
    { timestamps: true }
);

if (
    mongoose.models.StockLedger &&
    (!mongoose.models.StockLedger.schema.path("organizationId") ||
        !mongoose.models.StockLedger.schema.path("rudraCode"))
) {
    delete mongoose.models.StockLedger;
}

export default mongoose.models.StockLedger ||
    mongoose.model("StockLedger", StockLedgerSchema);
