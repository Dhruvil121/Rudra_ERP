import mongoose from 'mongoose';

const AssemblySchema = new mongoose.Schema({
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', index: true },
    batchNo: { type: String, required: true },
    orderId: { type: String },
    orderItemId: { type: String, default: '' },
    piNo: { type: String },
    customerName: { type: String },
    partyCode: { type: String },
    finishedItemCode: { type: String, required: true, uppercase: true, trim: true }, // Rudra Code
    finishing: { type: String, default: '' },
    unitType: { type: String, default: 'Set' },
    productName: { type: String },
    receivedQty: { type: Number, default: 0 },
    rejectedQty: { type: Number, default: 0 },
    assembledSets: { type: Number, required: true },
    piecesPerBox: { type: Number, default: 1 },
    totalBoxes: { type: Number, default: 0 },
    boxTypeId: { type: String, default: '' },
    boxTypeName: { type: String, default: '' },
    cartonTypeId: { type: String, default: '' },
    cartonTypeName: { type: String, default: '' },
    boxesPerCarton: { type: Number, default: 0 },
    totalCartons: { type: Number, default: 0 },
    dispatchCity: { type: String, default: '' },
    transportName: { type: String, default: '' },
    trackingNo: { type: String, default: '' },
    dispatchedAt: { type: Date },
    stockSource: {
        type: String,
        enum: ['buffing', 'inventory'],
        default: 'buffing'
    }, // 'buffing' (Process WIP) | 'inventory' (Master Inventory)
    inHouseConsumed: [{
        fieldName: String,
        partCode: String,
        requiredPieces: Number
    }],
    afterMarketConsumed: [{
        inventorySubItemId: String,
        materialName: String,
        materialCode: String,
        consumedQty: Number,
        unit: String
    }],
    remarks: { type: String },
    status: { type: String, default: 'Completed' }
}, { timestamps: true });

if (mongoose.models.Assembly && !mongoose.models.Assembly.schema.path('organizationId')) {
    delete mongoose.models.Assembly;
}

export default mongoose.models.Assembly || mongoose.model('Assembly', AssemblySchema);