import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import Organization from "../../../models/Organization";
import User from "../../../models/User";
import { requireSuperAdmin } from "../../../../lib/auth";

// PUT: Dynamically update organization details, active status, modules & settings (super_admin only)
export async function PUT(req, { params }) {
    try {
        const auth = await requireSuperAdmin();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { id } = await params;
        const body = await req.json();

        const target = await Organization.findById(id);
        if (!target) {
            return NextResponse.json({ error: "Organization not found" }, { status: 404 });
        }

        if (body.orgCode !== undefined) {
            const cleanCode = String(body.orgCode || "").trim().toUpperCase();
            if (!cleanCode) {
                return NextResponse.json({ error: "Organization Code cannot be empty" }, { status: 400 });
            }
            const dup = await Organization.findOne({ orgCode: cleanCode, _id: { $ne: id } });
            if (dup) {
                return NextResponse.json(
                    { error: `Organization Code "${cleanCode}" already exists` },
                    { status: 409 }
                );
            }
            body.orgCode = cleanCode;
        }

        if (body.isDefault === true) {
            await Organization.updateMany({ _id: { $ne: id } }, { $set: { isDefault: false } });
            body.isActive = true;
        } else if (body.isDefault === false && target.isDefault) {
            return NextResponse.json(
                { error: "Cannot unset default organization directly — mark another organization as default instead" },
                { status: 400 }
            );
        }

        if (target.isDefault && body.isActive === false) {
            return NextResponse.json(
                { error: "Cannot deactivate the primary default organization" },
                { status: 400 }
            );
        }

        const updateDoc = {};
        const scalarFields = ["orgCode", "name", "shortName", "financialYear", "gstin", "mobile", "email", "address", "city", "state", "isDefault", "isActive"];
        scalarFields.forEach((f) => {
            if (body[f] !== undefined) updateDoc[f] = body[f];
        });
        if (Array.isArray(body.enabledModules)) {
            updateDoc.enabledModules = body.enabledModules;
        }
        if (body.settings && typeof body.settings === "object") {
            updateDoc.settings = { ...(target.settings || {}), ...body.settings };
        }

        const updated = await Organization.findByIdAndUpdate(id, { $set: updateDoc }, { new: true });
        return NextResponse.json(updated, { status: 200 });
    } catch (error) {
        console.error("Update organization error:", error);
        return NextResponse.json({ error: error.message || "Failed to update organization" }, { status: 500 });
    }
}

// DELETE: Delete a non-default organization and detach it from users (super_admin only)
export async function DELETE(req, { params }) {
    try {
        const auth = await requireSuperAdmin();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { id } = await params;

        const target = await Organization.findById(id);
        if (!target) {
            return NextResponse.json({ error: "Organization not found" }, { status: 404 });
        }

        if (target.isDefault) {
            return NextResponse.json(
                { error: "Primary default organization cannot be deleted" },
                { status: 400 }
            );
        }

        await Organization.findByIdAndDelete(id);
        await User.updateMany(
            { organizationIds: id },
            { $pull: { organizationIds: id } }
        );
        await User.updateMany(
            { defaultOrganizationId: id },
            { $unset: { defaultOrganizationId: "" } }
        );

        return NextResponse.json({ message: "Organization deleted successfully" }, { status: 200 });
    } catch (error) {
        console.error("Delete organization error:", error);
        return NextResponse.json({ error: "Failed to delete organization" }, { status: 500 });
    }
}
