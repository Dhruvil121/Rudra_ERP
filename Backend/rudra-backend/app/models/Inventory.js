// models/Inventory.js
import mongoose from 'mongoose';

const SubItemSchema = new mongoose.Schema({
    itemCode: { type: String, required: true },
    name: { type: String, required: true },
    category: {
        type: String,
        enum: ['Raw Material', 'Semi-Finished', 'After-Market', 'Packaging', 'Finished Good', 'Consumable', 'Component', 'Rejected'],
        default: 'Raw Material'
    },
    inventoryType: {
        type: String,
        enum: ['process', 'aftermarket'],
        default: 'process'
    },
    uom: { type: String, required: true, default: 'Pcs' },
    packType: { type: String, enum: ['', 'box', 'carton', 'other'], default: '' }, // Packaging sub-type
    fitCapacity: { type: Number, default: 0 }, // Box: sets/pcs per box | Carton: boxes per carton
    unitCost: { type: Number, default: 0 },
    salesRate: { type: Number, default: 0 },
    details: { type: String },
    stock: { type: Number, default: 0 },
    minStockQty: { type: Number, default: 50 },
    wh: { type: String, default: '' },        // Warehouse / Rack No. (e.g. 302)
    side: { type: String, default: '' },      // Left / Right (e.g. A, B, C)
    row: { type: String, default: '' },       // Row No. (e.g. 1, 2, 3)
    mc: { type: String, default: '' },        // Machine No. (e.g. 32/33)
    reservedInProcess: { type: Number, default: 0 }, // Soft-reserved rejected pieces used in active (not yet dispatched) orders
    weightPer1000: { type: Number, default: 0 }, // Weight of 1000 pieces in KG
    totalWeightKg: { type: Number, default: 0 }  // Total weight in KG
});

const InventoryGroupSchema = new mongoose.Schema({
    groupId: { type: String, required: true, unique: true },
    groupName: { type: String, required: true },
    details: { type: String },
    subItems: [SubItemSchema]
}, { timestamps: true });

export default mongoose.models.InventoryGroup || mongoose.model('InventoryGroup', InventoryGroupSchema);
