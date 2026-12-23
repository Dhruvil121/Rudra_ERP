import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import dbConnect from "../../../../lib/mongodb";
import User from "../../../models/User";
import Organization from "../../../models/Organization";
import { normalizePermissionsMap } from "../../../../lib/auth";
import { ensureDefaultOrganization, userCanAccessOrg } from "../../../../lib/orgContext";

const JWT_SECRET = process.env.NEXTAUTH_SECRET || "rudra-erp-secret-key";

// POST: Login with email and password, return JWT token
export async function POST(req) {
    try {
        await dbConnect();
        await ensureDefaultOrganization();
        const { email, password } = await req.json();

        if (!email || !password) {
            return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
        }

        const cleanEmail = String(email).trim().toLowerCase();
        const user = await User.findOne({ email: cleanEmail });
        if (!user) {
            return NextResponse.json({ error: "No user found with this email" }, { status: 401 });
        }

        // Block deactivated users from logging in
        if (user.isActive === false) {
            return NextResponse.json(
                { error: "Your account has been deactivated. Contact your administrator." },
                { status: 403 }
            );
        }

        const isValidPassword = await bcrypt.compare(password, user.password);
        if (!isValidPassword) {
            return NextResponse.json({ error: "Invalid password" }, { status: 401 });
        }

        const plainUser = {
            id: user._id.toString(),
            email: user.email,
            name: user.name,
            role: user.role,
            department: user.department || "",
            phone: user.phone || "",
            organizationIds: Array.isArray(user.organizationIds)
                ? user.organizationIds.map((oid) => String(oid))
                : [],
            defaultOrganizationId: user.defaultOrganizationId
                ? String(user.defaultOrganizationId)
                : "",
            allOrganizations: Boolean(user.allOrganizations),
            permissions: normalizePermissionsMap(user.permissions),
        };

        // Block client users whose assigned organizations are all suspended
        if (plainUser.role !== "super_admin") {
            const allOrgs = await Organization.find({}).lean();
            const accessibleActive = allOrgs.filter((org) => userCanAccessOrg(plainUser, org));
            if (accessibleActive.length === 0) {
                return NextResponse.json(
                    { error: "Your organization is currently suspended or unavailable. Contact Main Admin." },
                    { status: 403 }
                );
            }
        }

        const token = jwt.sign(plainUser, JWT_SECRET, { expiresIn: '7d' });

        return NextResponse.json({ token, user: plainUser }, { status: 200 });
    } catch (error) {
        console.error("Login error:", error);
        return NextResponse.json({ error: "Login failed" }, { status: 500 });
    }
}
