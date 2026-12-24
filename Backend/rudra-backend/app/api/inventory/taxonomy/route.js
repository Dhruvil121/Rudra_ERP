import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import Organization from "../../../models/Organization";
import InventoryGroup from "../../../models/Inventory";
import { checkPermission, ACTIONS } from "../../../../lib/auth";
import { resolveOrganizationContext, withOrgFilter } from "../../../../lib/orgContext";

export const DEFAULT_INVENTORY_STORES = [
    { key: "process", label: "Process Store", isDefault: true },
    { key: "aftermarket", label: "After-Market", isDefault: true },
];

export const DEFAULT_INVENTORY_CATEGORIES = [
    { name: "Raw Material", storeKey: "process", isDefault: true },
    { name: "Semi-Finished", storeKey: "process", isDefault: true },
    { name: "Component", storeKey: "process", isDefault: true },
    { name: "Consumable", storeKey: "process", isDefault: true },
    { name: "Rejected", storeKey: "process", isDefault: true },
    { name: "After-Market", storeKey: "aftermarket", isDefault: true },
    { name: "Packaging", storeKey: "aftermarket", isDefault: true },
    { name: "Finished Good", storeKey: "aftermarket", isDefault: true },
];

function sanitizeTaxonomy(raw = {}) {
    const stores = Array.isArray(raw.stores) && raw.stores.length > 0
        ? raw.stores
              .map((s) => ({
                  key: String(s?.key || s?.label || "")
                      .trim()
                      .toLowerCase()
                      .replace(/[^a-z0-9_-]+/g, "_"),
                  label: String(s?.label || s?.key || "").trim(),
                  isDefault: Boolean(s?.isDefault),
              }))
              .filter((s) => s.key && s.label)
        : DEFAULT_INVENTORY_STORES;

    const validStoreKeys = new Set(stores.map((s) => s.key));

    const categories = Array.isArray(raw.categories) && raw.categories.length > 0
        ? raw.categories
              .map((c) => {
                  const name = String(c?.name || "").trim();
                  const storeKey = validStoreKeys.has(c?.storeKey)
                      ? c.storeKey
                      : stores[0]?.key || "process";
                  return {
                      name,
                      storeKey,
                      isDefault: Boolean(c?.isDefault),
                  };
              })
              .filter((c) => c.name)
        : DEFAULT_INVENTORY_CATEGORIES;

    return { stores, categories };
}

export async function GET() {
    try {
        let auth = await checkPermission("inventory", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("bom", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("order", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("process", ACTIONS.VIEW);
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden || !org) {
            return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        }

        const saved = org.settings?.inventoryTaxonomy || {};
        return NextResponse.json(sanitizeTaxonomy(saved), { status: 200 });
    } catch (error) {
        console.error("GET inventory taxonomy error:", error);
        return NextResponse.json({ error: "Failed to load categories and stores" }, { status: 500 });
    }
}

export async function PUT(req) {
    try {
        let auth = await checkPermission("inventory", ACTIONS.EDIT);
        if (!auth.authorized) auth = await checkPermission("inventory", ACTIONS.ADD);
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden || !org) {
            return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        }

        const body = await req.json();
        const cleaned = sanitizeTaxonomy(body);

        // Propagate category / store renames cleanly to existing inventory items in this organization
        if (Array.isArray(body.renamedCategories)) {
            for (const pair of body.renamedCategories) {
                if (pair?.oldName && pair?.newName && pair.oldName !== pair.newName) {
                    await InventoryGroup.updateMany(
                        withOrgFilter(org, { "subItems.category": pair.oldName }),
                        { $set: { "subItems.$[elem].category": pair.newName } },
                        { arrayFilters: [{ "elem.category": pair.oldName }] }
                    );
                }
            }
        }
        if (Array.isArray(body.renamedStores)) {
            for (const pair of body.renamedStores) {
                if (pair?.oldKey && pair?.newKey && pair.oldKey !== pair.newKey) {
                    await InventoryGroup.updateMany(
                        withOrgFilter(org, { "subItems.inventoryType": pair.oldKey }),
                        { $set: { "subItems.$[elem].inventoryType": pair.newKey } },
                        { arrayFilters: [{ "elem.inventoryType": pair.oldKey }] }
                    );
                }
            }
        }

        const nextSettings = {
            ...(org.settings || {}),
            inventoryTaxonomy: cleaned,
        };

        await Organization.findByIdAndUpdate(org._id, {
            $set: { settings: nextSettings },
        });

        return NextResponse.json(cleaned, { status: 200 });
    } catch (error) {
        console.error("PUT inventory taxonomy error:", error);
        return NextResponse.json({ error: "Failed to save categories and stores" }, { status: 500 });
    }
}
