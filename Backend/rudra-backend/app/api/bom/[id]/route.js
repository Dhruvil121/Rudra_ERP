import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import BOM from "../../../models/BOM";
import { checkPermission, ACTIONS } from "../../../../lib/auth";
import {
    sanitizeBomPayload,
    didInHousePartsChange,
    computeNextBomVersion,
} from "../../../../lib/bomUtils";
import { resolveOrganizationContext, withOrgFilter } from "../../../../lib/orgContext";

export async function GET(req, { params }) {
    try {
        let auth = await checkPermission("BOM", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("bom", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("inventory", ACTIONS.VIEW);

        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const { id } = await params;
        const bom = await BOM.findOne(withOrgFilter(org, { _id: id }));

        if (!bom) {
            return NextResponse.json({ error: "BOM not found" }, { status: 404 });
        }
        return NextResponse.json(bom, { status: 200 });
    } catch (error) {
        console.error("GET BOM by ID error:", error);
        return NextResponse.json({ error: "Failed to fetch BOM" }, { status: 500 });
    }
}

export async function PUT(req, { params }) {
    try {
        let auth = await checkPermission("BOM", ACTIONS.EDIT);
        if (!auth.authorized) auth = await checkPermission("bom", ACTIONS.EDIT);
        if (!auth.authorized) auth = await checkPermission("BOM", ACTIONS.ADD);
        if (!auth.authorized) auth = await checkPermission("bom", ACTIONS.ADD);
        if (!auth.authorized) auth = await checkPermission("inventory", ACTIONS.EDIT);

        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const { id } = await params;
        const rawBody = await req.json();
        const saveAsNewVersion = Boolean(rawBody.saveAsNewVersion);
        const forceOverwrite = Boolean(rawBody.forceOverwrite);
        const body = sanitizeBomPayload(rawBody);
        delete body.saveAsNewVersion;
        delete body.forceOverwrite;

        const existingBom = await BOM.findOne(withOrgFilter(org, { _id: id }));
        if (!existingBom) {
            return NextResponse.json({ error: "BOM not found" }, { status: 404 });
        }

        if (body.finishedItemCode !== undefined) body.finishedItemCode = String(body.finishedItemCode || "").trim().toUpperCase();
        if (body.partyCode !== undefined) body.partyCode = String(body.partyCode || "").trim().toUpperCase();
        if (body.partyItemCode !== undefined) body.partyItemCode = String(body.partyItemCode || "").trim().toUpperCase();
        if (body.partyName !== undefined) body.partyName = String(body.partyName || "").trim();

        const partsChanged =
            Array.isArray(body.inHouseParts) &&
            didInHousePartsChange(existingBom.inHouseParts, body.inHouseParts);

        if ((saveAsNewVersion || partsChanged) && !forceOverwrite) {
            const baseCode = existingBom.finishedItemCode;
            const escaped = baseCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const siblings = await BOM.find(
                withOrgFilter(org, {
                    finishedItemCode: { $regex: new RegExp(`^${escaped}$`, "i") },
                }),
                { version: 1 }
            ).lean();
            const nextVersion = computeNextBomVersion(siblings.map((b) => b.version));

            const newDocData = {
                ...existingBom.toObject(),
                ...body,
                organizationId: org._id,
                finishedItemCode: baseCode,
                productName: existingBom.productName || body.productName || "",
                defaultSize: existingBom.defaultSize || body.defaultSize || "",
                version: nextVersion,
                parentBomId: existingBom.parentBomId || existingBom._id,
                changeNote:
                    body.changeNote ||
                    (partsChanged
                        ? `Updated In-House Parts from v${existingBom.version || "1.0"}`
                        : `New version from v${existingBom.version || "1.0"}`),
                isActive: body.isActive !== undefined ? body.isActive : true,
            };
            delete newDocData._id;
            delete newDocData.createdAt;
            delete newDocData.updatedAt;
            delete newDocData.__v;

            const createdVersion = await BOM.create(newDocData);
            return NextResponse.json(
                {
                    ...createdVersion.toObject(),
                    _createdNewVersion: true,
                    _previousVersion: existingBom.version || "1.0",
                },
                { status: 201 }
            );
        }

        const updatedBom = await BOM.findOneAndUpdate(withOrgFilter(org, { _id: id }), body, { new: true });

        if (!updatedBom) {
            return NextResponse.json({ error: "BOM not found" }, { status: 404 });
        }
        return NextResponse.json(updatedBom, { status: 200 });
    } catch (error) {
        console.error("PUT BOM error:", error);
        return NextResponse.json({ error: error.message || "Failed to update BOM" }, { status: 500 });
    }
}

export async function DELETE(req, { params }) {
    try {
        let auth = await checkPermission("BOM", ACTIONS.DELETE);
        if (!auth.authorized) auth = await checkPermission("bom", ACTIONS.DELETE);
        if (!auth.authorized) auth = await checkPermission("inventory", ACTIONS.DELETE);

        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const { id } = await params;

        const deletedBom = await BOM.findOneAndDelete(withOrgFilter(org, { _id: id }));
        if (!deletedBom) {
            return NextResponse.json({ error: "BOM not found" }, { status: 404 });
        }
        return NextResponse.json({ message: "BOM deleted successfully" }, { status: 200 });
    } catch (error) {
        console.error("DELETE BOM error:", error);
        return NextResponse.json({ error: "Failed to delete BOM" }, { status: 500 });
    }
}