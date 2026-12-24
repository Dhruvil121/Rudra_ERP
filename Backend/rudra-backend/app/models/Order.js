import mongoose from 'mongoose';

const OrderItemSchema = new mongoose.Schema({
    rudraCode: String,
    partyCode: String,
    bomId: String,
    bomVersion: String,
    finishing: String,
    color: String,
    hsnSac: String,
    size: String,
    unitType: { type: String, enum: ['Set', 'Pieces'], default: 'Set' },
    qty: String,
    leftQty: { type: Number, default: 0 },
    rightQty: { type: Number, default: 0 },
    dispatchedQty: { type: Number, default: 0 },
    dispatchLogs: [{
        date: String,
        qty: { type: Number, default: 0 },
        note: String
    }],
    priority: { type: String, enum: ['normal', 'urgent'], default: 'normal' }
});

const OrderSchema = new mongoose.Schema({
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', index: true },
    piNo: { type: String, required: true },
    name: { type: String, required: true },
    partyCode: String,
    date: String,
    brandName: String,
    box: String,
    city: String,
    state: String,
    remarks: String,
    status: { type: String, default: 'Pending' }, // Pending → Approved → Dispatched
    orderPriority: { type: String, enum: ['normal', 'urgent', 'mixed'], default: 'normal' },
    inventorySynced: { type: Boolean, default: false },
    inventorySyncedAt: { type: Date },
    orderStockDeducted: { type: Boolean, default: false },
    orderInventoryDeductions: [{
        inventoryGroupId: String,
        inventorySubItemId: String,
        groupName: String,
        itemCode: String,
        itemName: String,
        rudraCode: String,
        size: String,
        finishing: String,
        unitType: String,
        leftQty: { type: Number, default: 0 },
        rightQty: { type: Number, default: 0 },
        orderQty: { type: Number, default: 0 },
        deductedQty: { type: Number, default: 0 },
        source: String
    }],
    items: [OrderItemSchema]
}, { timestamps: true });

OrderSchema.index({ organizationId: 1, piNo: 1 }, { unique: true, sparse: true });

if (
    mongoose.models.Order &&
    (!mongoose.models.Order.schema.path('items')?.schema?.path('leftQty') ||
        !mongoose.models.Order.schema.path('items')?.schema?.path('bomId') ||
        !mongoose.models.Order.schema.path('state') ||
        !mongoose.models.Order.schema.path('organizationId') ||
        !mongoose.models.Order.schema.path('orderInventoryDeductions'))
) {
    delete mongoose.models.Order;
}

export default mongoose.models.Order || mongoose.model('Order', OrderSchema);