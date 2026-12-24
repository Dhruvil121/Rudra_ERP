import InventoryGroup from "../app/models/Inventory.js";
import { withOrgFilter } from "./orgContext.js";

// Exact defaults from user's Excel sheets:
// Photo 1: FITTINGN KIT (12 items, Total Rs 45.50 / set)
export const STANDARD_FITTING_KIT = [
    { itemCode: "AM-PVC-RING", fieldName: "PVC RING WHITE", quantity: 2, rate: 0.35, total: 0.70, unit: "Pcs" },
    { itemCode: "AM-SPRING", fieldName: "SPRING", quantity: 2, rate: 1.75, total: 3.50, unit: "Pcs" },
    { itemCode: "AM-LOCK-CAME", fieldName: "LOCK CAME", quantity: 2, rate: 1.75, total: 3.50, unit: "Pcs" },
    { itemCode: "AM-SLIM-VOSOR", fieldName: "0.5MM SLIM VOSOR", quantity: 4, rate: 0.50, total: 2.00, unit: "Pcs" },
    { itemCode: "AM-SIRCLIP-15", fieldName: "15MM SIRCLIP", quantity: 2, rate: 0.85, total: 1.70, unit: "Pcs" },
    { itemCode: "AM-SPINDLE-8", fieldName: "8mm SQUARE ROAD (SPINDL)", quantity: 1, rate: 7.50, total: 7.50, unit: "Pcs" },
    { itemCode: "AM-M5-GRUB", fieldName: "M5 GRUB BOLT", quantity: 10, rate: 0.75, total: 7.50, unit: "Pcs" },
    { itemCode: "AM-MALE-FEMALE", fieldName: "MALE-FEMALE", quantity: 4, rate: 3.50, total: 14.00, unit: "Pcs" },
    { itemCode: "AM-SCREW-4X19", fieldName: "4*19 SCREW", quantity: 10, rate: 0.15, total: 1.50, unit: "Pcs" },
    { itemCode: "AM-KEY-25", fieldName: "2.5mm KEY", quantity: 1, rate: 1.10, total: 1.10, unit: "Pcs" },
    { itemCode: "AM-KEY-20", fieldName: "2mm KEY", quantity: 1, rate: 1.00, total: 1.00, unit: "Pcs" },
    { itemCode: "AM-BEG-PACK", fieldName: "BEG AND PACKING", quantity: 1, rate: 1.50, total: 1.50, unit: "Pcs" },
];

// Photo 2: PAKING (9 items, Total Rs 74.20 / set)
export const STANDARD_PACKAGING = [
    { itemCode: "PKG-CLOTH-MORT", fieldName: "CLOTH BAG MORTISH", quantity: 2, rate: 10.00, total: 20.00, unit: "Pcs" },
    { itemCode: "PKG-LD-MORT", fieldName: "LD BAG MORTISH", quantity: 2, rate: 0.60, total: 1.20, unit: "Pcs" },
    { itemCode: "PKG-CLOTH-ROSE", fieldName: "CLOTH BAG ROSE", quantity: 2, rate: 3.00, total: 6.00, unit: "Pcs" },
    { itemCode: "PKG-FOAM", fieldName: "FOAM", quantity: 1, rate: 12.00, total: 12.00, unit: "Pcs" },
    { itemCode: "PKG-PRINT-BOX", fieldName: "PRINT BOX", quantity: 1, rate: 20.00, total: 20.00, unit: "Box", packType: "box", fitCapacity: 1 },
    { itemCode: "PKG-CILING", fieldName: "CILING", quantity: 1, rate: 2.00, total: 2.00, unit: "Pcs" },
    { itemCode: "PKG-SILING", fieldName: "SILING", quantity: 1, rate: 1.50, total: 1.50, unit: "Pcs" },
    { itemCode: "PKG-CARTUN", fieldName: "CARTUN", quantity: 1, rate: 8.50, total: 8.50, unit: "Box", packType: "carton", fitCapacity: 20 },
    { itemCode: "PKG-BHIDA-PATI", fieldName: "BHIDA PATI", quantity: 1, rate: 3.00, total: 3.00, unit: "Pcs" },
];

async function generateGroupId(org = null) {
    const groups = await InventoryGroup.find(org ? withOrgFilter(org) : {}, { groupId: 1 }).lean();
    let maxNum = groups.length;
    groups.forEach((g) => {
        const match = String(g.groupId || "").match(/(\d+)/);
        if (match) {
            const num = parseInt(match[1], 10);
            if (num > maxNum) maxNum = num;
        }
    });
    return `G-${String(maxNum + 1).padStart(3, "0")}`;
}

const inflightKitSeedByOrg = new Map();

function escapeRegex(text) {
    return String(text || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Ensures every standard Fitting Kit (12) and Packaging (9) item exists in Master Inventory
 * for the specified organization and returns lookup maps by uppercase name/code.
 * Serialized per organization so parallel GET /inventory & GET /bom calls never collide on groupId.
 */
export async function ensureDefaultKitInventory(org = null) {
    const orgKey = org?._id ? String(org._id) : "default";
    if (inflightKitSeedByOrg.has(orgKey)) {
        return inflightKitSeedByOrg.get(orgKey);
    }

    const promise = runEnsureDefaultKitInventory(org).finally(() => {
        inflightKitSeedByOrg.delete(orgKey);
    });
    inflightKitSeedByOrg.set(orgKey, promise);
    return promise;
}

async function runEnsureDefaultKitInventory(org = null) {
    const orgScope = org ? withOrgFilter(org) : {};
    const groups = await InventoryGroup.find(orgScope);
    const existingByName = new Map();
    const existingByCode = new Map();

    groups.forEach((g) => {
        (g.subItems || []).forEach((s) => {
            if (s.name) existingByName.set(s.name.trim().toUpperCase(), { groupId: g._id, subItem: s });
            if (s.itemCode) existingByCode.set(s.itemCode.trim().toUpperCase(), { groupId: g._id, subItem: s });
        });
    });

    if (org?.settings?.skipDefaultKitSeed) {
        return { existingByName, existingByCode };
    }

    const ensureGroup = async (groupName, details) => {
        let grp = groups.find((g) => (g.groupName || "").trim().toLowerCase() === groupName.toLowerCase());
        if (grp) return grp;

        const nameFilter = withOrgFilter(org, {
            groupName: { $regex: new RegExp(`^${escapeRegex(groupName)}$`, "i") },
        });

        for (let attempt = 0; attempt < 5; attempt++) {
            const existingInDb = await InventoryGroup.findOne(nameFilter);
            if (existingInDb) {
                groups.push(existingInDb);
                return existingInDb;
            }
            const groupId = await generateGroupId(org);
            try {
                grp = await InventoryGroup.create({
                    ...(org?._id ? { organizationId: org._id } : {}),
                    groupId,
                    groupName,
                    details,
                    subItems: [],
                });
                groups.push(grp);
                return grp;
            } catch (err) {
                if (err?.code === 11000) {
                    const createdConcurrently = await InventoryGroup.findOne(nameFilter);
                    if (createdConcurrently) {
                        groups.push(createdConcurrently);
                        return createdConcurrently;
                    }
                    continue;
                }
                throw err;
            }
        }
        throw new Error(`Could not create inventory group "${groupName}" due to concurrent key conflict`);
    };

    const seedCategory = async (presets, groupName, details, category, defaultStock) => {
        const missing = presets.filter(
            (p) => !existingByName.has(p.fieldName.toUpperCase()) && !existingByCode.has(p.itemCode.toUpperCase())
        );
        if (missing.length === 0) return;

        const grp = await ensureGroup(groupName, details);
        missing.forEach((p) => {
            grp.subItems.push({
                itemCode: p.itemCode,
                name: p.fieldName,
                category,
                inventoryType: "aftermarket",
                uom: p.unit || "Pcs",
                packType: p.packType || "",
                fitCapacity: Number(p.fitCapacity || 0),
                unitCost: Number(p.rate || 0),
                salesRate: Number(p.rate || 0),
                stock: defaultStock,
                minStockQty: 50,
            });
        });
        await grp.save();
        grp.subItems.forEach((s) => {
            if (s.name) existingByName.set(s.name.trim().toUpperCase(), { groupId: grp._id, subItem: s });
            if (s.itemCode) existingByCode.set(s.itemCode.trim().toUpperCase(), { groupId: grp._id, subItem: s });
        });
    };

    await seedCategory(
        STANDARD_FITTING_KIT,
        "Standard Bolt & Fitting Kit (AM)",
        "Default Fitting Kit components from Excel standard",
        "After-Market",
        1000
    );
    await seedCategory(
        STANDARD_PACKAGING,
        "Standard Packaging (Paking)",
        "Default Packaging materials (Bags, Foam, Boxes, Cartons)",
        "Packaging",
        500
    );

    return { existingByName, existingByCode };
}

export function buildBomPresetRows(presets, lookupByName) {
    return presets.map((p) => {
        const match = lookupByName?.get(p.fieldName.toUpperCase());
        return {
            fieldName: p.fieldName,
            inventoryGroupId: match?.groupId || undefined,
            inventorySubItemId: match?.subItem?._id || undefined,
            quantity: p.quantity,
            rate: p.rate,
            total: Number((p.quantity * p.rate).toFixed(2)),
            unit: p.unit || "Pcs",
        };
    });
}
