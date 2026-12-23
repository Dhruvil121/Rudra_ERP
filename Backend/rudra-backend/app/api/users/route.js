import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import dbConnect from "../../../lib/mongodb";
import User from "../../models/User";
import { requireSuperAdmin } from "../../../lib/auth";

const ALLOWED_MANAGED_ROLES = new Set(['manager', 'supervisor', 'operator', 'staff']);

// GET: List all ERP users across all organizations (Main Admin / super_admin ONLY)
export async function GET() {
    try {
        const auth = await requireSuperAdmin();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const users = await User.find({}, { password: 0 }).sort({ createdAt: -1 });
        return NextResponse.json(users, { status: 200 });
    } catch (error) {
        console.error("Fetch users error:", error);
        return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
    }
}

// POST: Create a new ERP user account (Main Admin / super_admin ONLY)
export async function POST(req) {
    try {
        const auth = await requireSuperAdmin();
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const body = await req.json();
        const {
            name,
            email,
            password,
            role = 'manager',
            department = '',
            phone = '',
            organizationIds = [],
            defaultOrganizationId = '',
            allOrganizations = false,
            isActive = true,
            permissions,
        } = body;

        if (!name || !email || !password) {
            return NextResponse.json(
                { error: "Name, email, and password are required" },
                { status: 400 }
            );
        }

        if (password.length < 6) {
            return NextResponse.json(
                { error: "Password must be at least 6 characters" },
                { status: 400 }
            );
        }

        const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
        if (existingUser) {
            return NextResponse.json(
                { error: "A user with this email already exists" },
                { status: 409 }
            );
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const userPermissions = permissions ? { ...permissions } : {};
        if (userPermissions.BOM !== undefined || userPermissions.bom !== undefined) {
            const bomPerms = Array.from(new Set([
                ...(Array.isArray(userPermissions.BOM) ? userPermissions.BOM : []),
                ...(Array.isArray(userPermissions.bom) ? userPermissions.bom : [])
            ]));
            userPermissions.BOM = bomPerms;
            userPermissions.bom = bomPerms;
        }

        const requestedRole = String(role || 'manager').trim().toLowerCase();
        const safeRole = ALLOWED_MANAGED_ROLES.has(requestedRole) ? requestedRole : 'manager';
        const cleanOrgIds = Array.isArray(organizationIds) ? organizationIds.filter(Boolean) : [];

        const newUser = new User({
            name: name.trim(),
            email: email.toLowerCase().trim(),
            password: hashedPassword,
            role: safeRole,
            department: String(department || '').trim(),
            phone: String(phone || '').trim(),
            organizationIds: cleanOrgIds,
            defaultOrganizationId: defaultOrganizationId || cleanOrgIds[0] || undefined,
            allOrganizations: Boolean(allOrganizations),
            isActive: isActive !== false,
            permissions: userPermissions,
        });

        await newUser.save();

        const userResponse = newUser.toObject();
        delete userResponse.password;

        return NextResponse.json(userResponse, { status: 201 });
    } catch (error) {
        console.error("Create user error:", error);
        return NextResponse.json({ error: error.message || "Failed to create user" }, { status: 500 });
    }
}