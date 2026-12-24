import mongoose from 'mongoose';

// Section 1: In-House Factory Parts -> Process Module
const InHousePartSchema = new mongoose.Schema({
    fieldName: { type: String, required: true }, // e.g., "Round Dabi", "Key Hole" (from Inventory Particulars)
    sizeDetails: { type: String, default: '' }, // Inventory Size / Details
    partCode: { type: String },
    inventoryGroupId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryGroup' },
    inventorySubItemId: { type: mongoose.Schema.Types.ObjectId },
    qtyInPieces: { type: Number, required: true, default: 1 },
    weightPerPcGrams: { type: Number, default: 0 },
    processName: { type: String }
});

// Section 2: After-Market Requirements (Bolt & Fitting Kit) -> Inventory Module
const BOMItemSchema = new mongoose.Schema({
    fieldName: { type: String },
    inventorySubItemId: { type: mongoose.Schema.Types.ObjectId },
    inventoryGroupId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryGroup' },
    quantity: { type: Number, required: true, default: 1 },
    rate: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    unit: { type: String, required: true, default: 'Pcs' },
    remarks: { type: String }
});

// Section 3: Packaging Requirements (Paking - Bags, Print Boxes, Cartons, Bhida Pati)
const PackagingItemSchema = new mongoose.Schema({
    fieldName: { type: String, required: true }, // e.g. "Cloth Bag Mortish", "Print Box", "Cartun", "Bhida Pati"
    inventorySubItemId: { type: mongoose.Schema.Types.ObjectId },
    inventoryGroupId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryGroup' },
    quantity: { type: Number, required: true, default: 1 },
    rate: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    unit: { type: String, default: 'Pcs' },
    remarks: { type: String }
});

// Party-Specific Mapping Entry (one BOM can map to multiple parties & their own item codes)
const PartyMappingSchema = new mongoose.Schema({
    partyId: { type: String, default: '' },
    partyName: { type: String, default: '' },
    partyCode: { type: String, uppercase: true, trim: true, default: '' },
    partyItemCode: { type: String, uppercase: true, trim: true, default: '' }
});

const BOMSchema = new mongoose.Schema({
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', index: true },
    finishedItemCode: { type: String, required: true, uppercase: true, trim: true, index: true },
    partyId: { type: String, default: '' },
    partyName: { type: String, default: '' },
    partyCode: { type: String, uppercase: true, trim: true, default: '' },
    partyItemCode: { type: String, uppercase: true, trim: true, default: '' },
    partyMappings: [PartyMappingSchema],
    productName: { type: String },
    defaultSize: { type: String },
    defaultFinishing: { type: String },
    hsnSac: { type: String },
    version: { type: String, default: '1.0' },
    parentBomId: { type: mongoose.Schema.Types.ObjectId, ref: 'BOM' },
    changeNote: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    inHouseParts: [InHousePartSchema],
    components: [BOMItemSchema], // After-Market / Fitting Kit
    packaging: [PackagingItemSchema] // Packaging Requirements
}, { timestamps: true });

if (
    mongoose.models.BOM &&
    (!mongoose.models.BOM.schema.path('partyItemCode') ||
        !mongoose.models.BOM.schema.path('partyMappings') ||
        !mongoose.models.BOM.schema.path('parentBomId') ||
        !mongoose.models.BOM.schema.path('inHouseParts')?.schema?.path('sizeDetails') ||
        !mongoose.models.BOM.schema.path('organizationId'))
) {
    delete mongoose.models.BOM;
}

export default mongoose.models.BOM || mongoose.model('BOM', BOMSchema);
