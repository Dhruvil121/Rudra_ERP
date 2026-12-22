import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import BOM from "../../models/BOM";
import { checkPermission, ACTIONS } from "../../../lib/auth";
import { sanitizeBomPayload } from "../../../lib/bomUtils";
import {
    STANDARD_FITTING_KIT,
    STANDARD_PACKAGING,
    buildBomPresetRows,
    ensureDefaultKitInventory,
} from "../../../lib/defaultKitPresets";

export async function GET() {
    try {
        let auth = await checkPermission("BOM", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("bom", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("inventory", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("order", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("process", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("assembling", ACTIONS.VIEW);

        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { existingByName } = await ensureDefaultKitInventory();
        const boms = await BOM.find({}).sort({ createdAt: -1 });

        // Auto-backfill any legacy BOMs that were saved with empty Fitting Kit or Packaging
        for (const bom of boms) {
            let changed = false;
            if (!Array.isArray(bom.components) || bom.components.length === 0) {
                bom.components = buildBomPresetRows(STANDARD_FITTING_KIT, existingByName);
                changed = true;
            }
            if (!Array.isArray(bom.packaging) || bom.packaging.length === 0) {
                bom.packaging = buildBomPresetRows(STANDARD_PACKAGING, existingByName);
                changed = true;
            }
            if (changed) await bom.save();
        }

        return NextResponse.json(boms, { status: 200 });
    } catch (error) {
        console.error("GET BOMs error:", error);
        return NextResponse.json({ error: "Failed to fetch BOMs" }, { status: 500 });
    }
}

export async function POST(req) {
    try {
        let auth = await checkPermission("BOM", ACTIONS.ADD);
        if (!auth.authorized) auth = await checkPermission("bom", ACTIONS.ADD);
        if (!auth.authorized) auth = await checkPermission("inventory", ACTIONS.ADD);

        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { existingByName } = await ensureDefaultKitInventory();
        const rawBody = await req.json();
        const body = sanitizeBomPayload(rawBody);

        if (!Array.isArray(body.components) || body.components.length === 0) {
            body.components = buildBomPresetRows(STANDARD_FITTING_KIT, existingByName);
        } else {
            body.components = body.components.map((c) => {
                if (c.inventorySubItemId) return c;
                const match = existingByName.get((c.fieldName || "").trim().toUpperCase());
                return match ? { ...c, inventoryGroupId: match.groupId, inventorySubItemId: match.subItem._id } : c;
            });
        }
        if (!Array.isArray(body.packaging) || body.packaging.length === 0) {
            body.packaging = buildBomPresetRows(STANDARD_PACKAGING, existingByName);
        } else {
            body.packaging = body.packaging.map((p) => {
                if (p.inventorySubItemId) return p;
                const match = existingByName.get((p.fieldName || "").trim().toUpperCase());
                return match ? { ...p, inventoryGroupId: match.groupId, inventorySubItemId: match.subItem._id } : p;
            });
        }

        const existingBom = await BOM.findOne({
            finishedItemCode: { $regex: new RegExp(`^${body.finishedItemCode.trim()}$`, "i") }
        });

        if (existingBom) {
            return NextResponse.json(
                { error: "A BOM for this Rudra Code already exists." },
                { status: 400 }
            );
        }

        const newBom = await BOM.create(body);
        return NextResponse.json(newBom, { status: 201 });
    } catch (error) {
        console.error("POST BOM error:", error);
        return NextResponse.json({ error: error.message || "Failed to create BOM" }, { status: 500 });
    }
}