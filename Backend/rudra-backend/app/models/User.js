import mongoose from 'mongoose';

const UserSchema = new mongoose.Schema({
    email: {
        type: String,
        required: true,
        unique: true,
    },
    password: {
        type: String,
        required: true,
    },
    name: {
        type: String,
        required: true,
    },
    role: {
        type: String,
        default: 'manager',
    },
    department: {
        type: String,
        default: '',
    },
    phone: {
        type: String,
        default: '',
    },
    organizationIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Organization',
    }],
    defaultOrganizationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Organization',
    },
    allOrganizations: {
        type: Boolean,
        default: false,
    },
    isActive: {
        type: Boolean,
        default: true,
    },
    permissions: {
        type: Map,
        of: [String],
        default: {},
    }
}, { timestamps: true });

if (mongoose.models.User && !mongoose.models.User.schema.path('organizationIds')) {
    delete mongoose.models.User;
}

export default mongoose.models.User || mongoose.model('User', UserSchema);