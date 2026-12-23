import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import dbConnect from "../../../../lib/mongodb";
import User from "../../../models/User";
import { requireSuperAdmin } from "../../../../lib/auth";

const ALLOWED_MANAGED_ROLES = new Set(['manager', 'supervisor', 'operator', 'staff']);

// PUT: Update ERP user account or Main Admin profile (Main Admin / super_admin ONLY)
export async function PUT(req, { params }) {
    try {
        const auth = await requireSuperAdmin();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { id } = await params;
        const body = await req.json();

        const targetUser = await User.findById(id);
        if (!targetUser) {
            return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        const updateData = {};
        const unsetData = {};

        if (body.permissions !== undefined && targetUser.role !== 'super_admin') {
            const perms = { ...body.permissions };
            if (perms.BOM !== undefined || perms.bom !== undefined) {
                const bomPerms = Array.from(new Set([
                    ...(Array.isArray(perms.BOM) ? perms.BOM : []),
                    ...(Array.isArray(perms.bom) ? perms.bom : [])
                ]));
                perms.BOM = bomPerms;
                perms.bom = bomPerms;
            }
            updateData.permissions = perms;
        }
        if (body.name !== undefined && body.name.trim()) {
            updateData.name = body.name.trim();
        }
        if (body.email !== undefined && body.email.trim()) {
            const cleanEmail = body.email.toLowerCase().trim();
            const existing = await User.findOne({ email: cleanEmail, _id: { $ne: id } });
            if (existing) {
                return NextResponse.json(
                    { error: "A user with this email already exists" },
                    { status: 409 }
                );
            }
            updateData.email = cleanEmail;
        }
        if (body.department !== undefined) {
            updateData.department = String(body.department || '').trim();
        }
        if (body.phone !== undefined) {
            updateData.phone = String(body.phone || '').trim();
        }
        if (body.role !== undefined && targetUser.role !== 'super_admin') {
            const nextRole = String(body.role || '').trim().toLowerCase();
            if (ALLOWED_MANAGED_ROLES.has(nextRole)) {
                updateData.role = nextRole;
            }
        }
        if (targetUser.role !== 'super_admin') {
            if (body.organizationIds !== undefined) {
                updateData.organizationIds = Array.isArray(body.organizationIds)
                    ? body.organizationIds.filter(Boolean)
                    : [];
            }
            if (body.defaultOrganizationId !== undefined) {
                if (body.defaultOrganizationId) {
                    updateData.defaultOrganizationId = body.defaultOrganizationId;
                } else {
                    unsetData.defaultOrganizationId = "";
                }
            }
            if (body.allOrganizations !== undefined) {
                updateData.allOrganizations = Boolean(body.allOrganizations);
            }
        }
        if (body.isActive !== undefined) {
            if (targetUser.role === 'super_admin' && body.isActive === false) {
                return NextResponse.json({ error: "Cannot deactivate Main Admin account" }, { status: 400 });
            }
            updateData.isActive = Boolean(body.isActive);
        }

        const rawNewPass = body.newPassword || body.password;
        if (rawNewPass) {
            if (String(rawNewPass).length < 6) {
                return NextResponse.json({ error: "New password must be at least 6 characters" }, { status: 400 });
            }
            updateData.password = await bcrypt.hash(String(rawNewPass), 10);
        }

        const mongoUpdate = {
            ...(Object.keys(updateData).length > 0 ? { $set: updateData } : {}),
            ...(Object.keys(unsetData).length > 0 ? { $unset: unsetData } : {}),
        };

        const updatedUser = await User.findByIdAndUpdate(
            id,
            mongoUpdate,
            { new: true, select: '-password' }
        );

        return NextResponse.json(updatedUser, { status: 200 });
    } catch (error) {
        console.error("Update user error:", error);
        return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
    }
}

// DELETE: Deactivate or permanently delete a non-super_admin account (Main Admin / super_admin ONLY)
export async function DELETE(req, { params }) {
    try {
        const auth = await requireSuperAdmin();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { id } = await params;
        const { searchParams } = new URL(req.url);
        const permanent = searchParams.get("permanent") === "true";

        if (auth.user.id === id) {
            return NextResponse.json(
                { error: "Cannot delete your own account" },
                { status: 400 }
            );
        }

        const targetUser = await User.findById(id);
        if (!targetUser) {
            return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        if (targetUser.role === 'super_admin') {
            return NextResponse.json(
                { error: "Cannot delete Main Admin account" },
                { status: 403 }
            );
        }

        if (permanent) {
            await User.findByIdAndDelete(id);
            return NextResponse.json(
                { message: "User permanently deleted" },
                { status: 200 }
            );
        }

        await User.findByIdAndUpdate(id, { isActive: false });

        return NextResponse.json(
            { message: "User deactivated successfully" },
            { status: 200 }
        );
    } catch (error) {
        console.error("Delete user error:", error);
        return NextResponse.json({ error: "Failed to delete user" }, { status: 500 });
    }
}
