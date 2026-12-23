import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import BOM from "../../models/BOM";
import { checkPermission, ACTIONS } from "../../../lib/auth";
import { sanitizeBomPayload, extractBomPartyMappings } from "../../../lib/bomUtils";
import { resolveOrganizationContext, withOrgFilter } from "../../../lib/orgContext";
import {
    STANDARD_FITTING_KIT,
    STANDARD_PACKAGING,
    buildBomPresetRows,
    ensureDefaultKitInventory,
} from "../../../lib/defaultKitPresets";

let bomIndexChecked = false;
async function ensureMultiPartyBomIndex() {
    if (bomIndexChecked) return;
    try {
        await BOM.collection.dropIndex("finishedItemCode_1");
    } catch {
        // Ignore if index already dropped or missing
    }
    bomIndexChecked = true;
}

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
        await ensureMultiPartyBomIndex();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const { existingByName } = await ensureDefaultKitInventory(org);
        const boms = await BOM.find(withOrgFilter(org)).sort({ createdAt: -1 });

        // Auto-backfill legacy BOMs missing Fitting Kit, Packaging, or partyMappings array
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
            if ((!Array.isArray(bom.partyMappings) || bom.partyMappings.length === 0) && (bom.partyName || bom.partyCode || bom.partyItemCode)) {
                bom.partyMappings = [{
                    partyId: bom.partyId || "",
                    partyName: bom.partyName || "",
                    partyCode: bom.partyCode || "",
                    partyItemCode: bom.partyItemCode || "",
                }];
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
        await ensureMultiPartyBomIndex();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const { existingByName } = await ensureDefaultKitInventory(org);
        const rawBody = await req.json();
        const body = sanitizeBomPayload(rawBody);
        body.organizationId = org._id;

        body.finishedItemCode = String(body.finishedItemCode || "").trim().toUpperCase();
        body.partyCode = String(body.partyCode || "").trim().toUpperCase();
        body.partyItemCode = String(body.partyItemCode || "").trim().toUpperCase();
        body.partyName = String(body.partyName || "").trim();
        body.partyId = String(body.partyId || "").trim();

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

        const sameRudraBoms = await BOM.find(withOrgFilter(org, { finishedItemCode: body.finishedItemCode }));
        const incomingMappings = extractBomPartyMappings(body);
        const existingBom = sameRudraBoms.find((b) => {
            const bMappings = extractBomPartyMappings(b);
            if (incomingMappings.length === 0) {
                return bMappings.length === 0;
            }
            return incomingMappings.some((inc) =>
                bMappings.some(
                    (ex) =>
                        (ex.partyCode || "") === (inc.partyCode || "") &&
                        (ex.partyItemCode || "") === (inc.partyItemCode || "")
                )
            );
        });

        if (existingBom) {
            return NextResponse.json(
                {
                    error: incomingMappings.length > 0
                        ? "A BOM for this Rudra Code & Party / Party Item Code already exists — edit the existing BOM to add more parties."
                        : "A generic BOM for this Rudra Code already exists — edit that BOM and click + Add Party to add party mappings.",
                },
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