import mongoose from 'mongoose';

const OrderItemSchema = new mongoose.Schema({
    rudraCode: String,
    partyCode: String,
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
    piNo: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    partyCode: String,
    date: String,
    brandName: String,
    box: String,
    city: String,
    remarks: String,
    status: { type: String, default: 'Pending' }, // Pending → Approved → Dispatched
    orderPriority: { type: String, enum: ['normal', 'urgent', 'mixed'], default: 'normal' },
    inventorySynced: { type: Boolean, default: false },
    inventorySyncedAt: { type: Date },
    items: [OrderItemSchema]
}, { timestamps: true });

if (mongoose.models.Order && !mongoose.models.Order.schema.path('items')?.schema?.path('leftQty')) {
    delete mongoose.models.Order;
}

export default mongoose.models.Order || mongoose.model('Order', OrderSchema);