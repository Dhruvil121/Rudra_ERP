import mongoose from 'mongoose';

const OrganizationSchema = new mongoose.Schema({
    orgCode: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        unique: true,
    },
    name: {
        type: String,
        required: true,
        trim: true,
    },
    shortName: {
        type: String,
        trim: true,
        default: '',
    },
    financialYear: {
        type: String,
        trim: true,
        default: '2026-2027',
    },
    gstin: {
        type: String,
        trim: true,
        uppercase: true,
        default: '',
    },
    mobile: {
        type: String,
        trim: true,
        default: '',
    },
    email: {
        type: String,
        trim: true,
        default: '',
    },
    address: {
        type: String,
        trim: true,
        default: '',
    },
    city: {
        type: String,
        trim: true,
        default: '',
    },
    state: {
        type: String,
        trim: true,
        default: '',
    },
    isDefault: {
        type: Boolean,
        default: false,
    },
    isActive: {
        type: Boolean,
        default: true,
    },
    enabledModules: {
        type: [String],
        default: ['customer', 'order', 'inventory', 'BOM', 'process', 'assembling', 'dispatch', 'reports', 'leads'],
    },
    settings: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
    },
}, { timestamps: true });

if (mongoose.models.Organization && !mongoose.models.Organization.schema.path('enabledModules')) {
    delete mongoose.models.Organization;
}

export default mongoose.models.Organization || mongoose.model('Organization', OrganizationSchema);
