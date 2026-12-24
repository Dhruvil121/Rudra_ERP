import InventoryGroup from "../app/models/Inventory.js";
import BOM from "../app/models/BOM.js";
import Order from "../app/models/Order.js";
import StockLedger from "../app/models/StockLedger.js";
import { withOrgFilter } from "./orgContext.js";
import { pickMatchingBom } from "./bomUtils.js";

const normalizeToken = (val) => String(val || "").trim().toUpperCase();

export function resolveOrderItemQty(item = {}) {
    if (String(item.unitType || "").trim().toLowerCase() === "pieces") {
        const l = Math.max(0, Number(item.leftQty || 0));
        const r = Math.max(0, Number(item.rightQty || 0));
        if (l > 0 || r > 0) return l + r;
    }
    return Math.max(0, Number(item.qty || 0));
}

function sizeMatchesDetails(details = "", targetSize = "") {
    const cleanDet = normalizeToken(details);
    const cleanTarget = normalizeToken(targetSize);
    if (!cleanDet || !cleanTarget) return false;
    if (cleanDet === cleanTarget) return true;
    const strippedDet = cleanDet.replace(/["'\s-]/g, "");
    const strippedTarget = cleanTarget.replace(/["'\s-]/g, "");
    if (!strippedDet || !strippedTarget) return false;
    return strippedDet === strippedTarget || cleanDet.includes(cleanTarget) || cleanTarget.includes(cleanDet);
}

/**
 * Restores previously auto-deducted inventory stock when an Order is edited or deleted,
 * and logs an "order_restore" audit row in StockLedger.
 */
export async function reverseOrderInventoryDeduction(order, org = null) {
    if (!order || !Array.isArray(order.orderInventoryDeductions) || order.orderInventoryDeductions.length === 0) {
        return;
    }

    const scope = org ? withOrgFilter(org) : {};
    const ledgerDate = order.date ? new Date(order.date) : new Date();

    for (const ded of order.orderInventoryDeductions) {
        const qty = Number(ded.deductedQty || 0);
        if (!ded.inventorySubItemId || qty <= 0) continue;

        const grp = await InventoryGroup.findOneAndUpdate(
            { ...scope, "subItems._id": ded.inventorySubItemId },
            { $inc: { "subItems.$.stock": Math.abs(qty) } },
            { new: true }
        );
        const sub = grp?.subItems?.find((s) => String(s._id) === String(ded.inventorySubItemId));
        if (sub && Number(sub.weightPer1000 || 0) > 0) {
            const nextTot = Number((Math.max(0, Number(sub.stock || 0)) * Number(sub.weightPer1000)).toFixed(3));
            await InventoryGroup.updateOne(
                { "subItems._id": ded.inventorySubItemId },
                { $set: { "subItems.$.totalWeightKg": nextTot } }
            );
        }

        await StockLedger.create({
            organizationId: org?._id || order.organizationId || undefined,
            date: Number.isNaN(ledgerDate.getTime()) ? new Date() : ledgerDate,
            itemCode: ded.itemCode || "",
            itemName: ded.itemName || "Inventory Item",
            inventoryGroupId: ded.inventoryGroupId || String(grp?._id || ""),
            inventorySubItemId: String(ded.inventorySubItemId),
            groupName: ded.groupName || grp?.groupName || "",
            refType: "order_restore",
            refNo: order.piNo || "",
            refId: String(order._id || ""),
            partyName: order.name || "",
            rudraCode: ded.rudraCode || "",
            size: ded.size || "",
            finishing: ded.finishing || "",
            unitType: ded.unitType || "",
            leftQty: Number(ded.leftQty || 0),
            rightQty: Number(ded.rightQty || 0),
            inQty: Math.abs(qty),
            outQty: 0,
            closingQty: Number(sub?.stock ?? 0),
            rate: Number(sub?.unitCost || 0),
            amount: Number((Math.abs(qty) * Number(sub?.unitCost || 0)).toFixed(2)),
            note: `Order ${order.piNo || ""} modified/deleted — restored ${ded.rudraCode || ""} (${ded.unitType || "Set"})`,
        });
    }
}

/**
 * Automatically deducts stock from Master Inventory when an Order is created or updated:
 *  1) BOM items for matching Rudra Code (Bolt & Fitting Kit + Packaging + linked In-House Parts), qty * orderQty
 *  2) Matching Inventory Group whose Group Name equals 2. (Company / Rudra) code (size-aware if sub-items specify size)
 * Avoids double-deducting the exact same sub-item twice on the same line item.
 */
export async function applyOrderInventoryDeduction(order, org = null) {
    if (!order || !Array.isArray(order.items) || order.items.length === 0) {
        return order;
    }

    const scope = org ? withOrgFilter(org) : {};
    const orgGroups = await InventoryGroup.find(scope);
    const orgBoms = await BOM.find({ ...scope, isActive: true });

    const bySubId = new Map();
    const byName = new Map();
    const byCode = new Map();

    orgGroups.forEach((grp) => {
        (grp.subItems || []).forEach((sub) => {
            const payload = { group: grp, subItem: sub };
            bySubId.set(String(sub._id), payload);
            if (sub.name) byName.set(normalizeToken(sub.name), payload);
            if (sub.itemCode) byCode.set(normalizeToken(sub.itemCode), payload);
        });
    });

    const resolveInvItem = (subItemId, codeOrNameA, codeOrNameB = "") => {
        if (subItemId && bySubId.has(String(subItemId))) {
            return bySubId.get(String(subItemId));
        }
        const a = normalizeToken(codeOrNameA);
        const b = normalizeToken(codeOrNameB);
        if (a && byCode.has(a)) return byCode.get(a);
        if (a && byName.has(a)) return byName.get(a);
        if (b && byCode.has(b)) return byCode.get(b);
        if (b && byName.has(b)) return byName.get(b);
        return null;
    };

    const deductionRecords = [];

    for (const item of order.items) {
        const cleanCode = normalizeToken(item.rudraCode);
        const orderQty = resolveOrderItemQty(item);
        if (!cleanCode || orderQty <= 0) continue;

        const cleanSize = String(item.size || "").trim();
        const lineUnitType = String(item.unitType || "Set");
        const lQty = lineUnitType === "Pieces" ? Number(item.leftQty || 0) : 0;
        const rQty = lineUnitType === "Pieces" ? Number(item.rightQty || 0) : 0;

        // Per-line map to prevent deducting the same subItem twice between BOM and Group match
        const lineMap = new Map();

        const addLineDeduction = (resolved, qty, source) => {
            if (!resolved?.subItem?._id || qty <= 0) return;
            const subId = String(resolved.subItem._id);
            const existing = lineMap.get(subId);
            if (existing) {
                if (source.startsWith("BOM") && !existing.source.startsWith("BOM")) {
                    // Prefer BOM's exact formula if item is both in Group and BOM
                    existing.deductedQty = qty;
                    existing.source = source;
                } else if (existing.source === source) {
                    existing.deductedQty += qty;
                }
                return;
            }
            lineMap.set(subId, {
                inventoryGroupId: String(resolved.group._id),
                inventorySubItemId: subId,
                groupName: resolved.group.groupName || "",
                itemCode: resolved.subItem.itemCode || "",
                itemName: resolved.subItem.name || "",
                rudraCode: cleanCode,
                size: cleanSize,
                finishing: String(item.finishing || "").trim(),
                unitType: lineUnitType,
                leftQty: lQty,
                rightQty: rQty,
                orderQty,
                deductedQty: Number(qty.toFixed(4)),
                source,
            });
        };

        // 1. BOM items (Bolt & Fitting Kit + Packaging + linked In-House Parts) * orderQty
        const bomsForCode = orgBoms.filter(
            (b) => normalizeToken(b.finishedItemCode) === cleanCode
        );
        const explicitBom = item.bomId
            ? orgBoms.find((b) => String(b._id) === String(item.bomId)) || null
            : null;
        const matchedBom =
            explicitBom ||
            pickMatchingBom(bomsForCode, order.partyCode, item.partyCode) ||
            bomsForCode[0] ||
            null;

        if (matchedBom) {
            (matchedBom.inHouseParts || []).forEach((part) => {
                if (!part.inventorySubItemId && !part.partCode) return;
                const resolved = resolveInvItem(part.inventorySubItemId, part.partCode, part.fieldName);
                if (!resolved) return;
                const qty = (Number(part.qtyInPieces) || 1) * orderQty;
                addLineDeduction(resolved, qty, "BOM In-House");
            });

            (matchedBom.components || []).forEach((comp) => {
                const resolved = resolveInvItem(comp.inventorySubItemId, comp.fieldName);
                if (!resolved) return;
                const qty = (Number(comp.quantity) || 1) * orderQty;
                addLineDeduction(resolved, qty, "BOM Fitting Kit");
            });

            (matchedBom.packaging || []).forEach((pack) => {
                const resolved = resolveInvItem(pack.inventorySubItemId, pack.fieldName);
                if (!resolved) return;
                const qty = (Number(pack.quantity) || 1) * orderQty;
                addLineDeduction(resolved, qty, "BOM Packaging");
            });
        }

        // 2. Inventory Group where Group Name === 2. (Company / Rudra) code
        const matchingGroups = orgGroups.filter(
            (g) => normalizeToken(g.groupName) === cleanCode
        );
        matchingGroups.forEach((grp) => {
            const activeSubs = (grp.subItems || []).filter(
                (s) => normalizeToken(s.category) !== "REJECTED"
            );
            const hasExplicitSizeMatch = cleanSize
                ? activeSubs.some((s) => sizeMatchesDetails(s.details, cleanSize))
                : false;

            activeSubs.forEach((sub) => {
                if (hasExplicitSizeMatch && sub.details?.trim() && !sizeMatchesDetails(sub.details, cleanSize)) {
                    return;
                }
                addLineDeduction({ group: grp, subItem: sub }, orderQty, "Group Name Match");
            });
        });

        for (const entry of lineMap.values()) {
            deductionRecords.push(entry);
        }
    }

    if (deductionRecords.length === 0) {
        await Order.findByIdAndUpdate(order._id, {
            $set: { orderStockDeducted: false, orderInventoryDeductions: [] },
        });
        return order;
    }

    const ledgerDate = order.date ? new Date(order.date) : new Date();

    for (const entry of deductionRecords) {
        const qty = Number(entry.deductedQty || 0);
        if (qty <= 0) continue;

        const grp = await InventoryGroup.findOneAndUpdate(
            { ...scope, "subItems._id": entry.inventorySubItemId },
            { $inc: { "subItems.$.stock": -Math.abs(qty) } },
            { new: true }
        );
        const sub = grp?.subItems?.find((s) => String(s._id) === String(entry.inventorySubItemId));
        if (sub && Number(sub.weightPer1000 || 0) > 0) {
            const nextTot = Number((Math.max(0, Number(sub.stock || 0)) * Number(sub.weightPer1000)).toFixed(3));
            await InventoryGroup.updateOne(
                { "subItems._id": entry.inventorySubItemId },
                { $set: { "subItems.$.totalWeightKg": nextTot } }
            );
        }

        const lrNote = entry.unitType === "Pieces" && (entry.leftQty > 0 || entry.rightQty > 0)
            ? ` (L:${entry.leftQty} R:${entry.rightQty})`
            : "";

        await StockLedger.create({
            organizationId: org?._id || order.organizationId || undefined,
            date: Number.isNaN(ledgerDate.getTime()) ? new Date() : ledgerDate,
            itemCode: entry.itemCode || "",
            itemName: entry.itemName || "Inventory Item",
            inventoryGroupId: entry.inventoryGroupId,
            inventorySubItemId: entry.inventorySubItemId,
            groupName: entry.groupName,
            refType: "order_deduct",
            refNo: order.piNo || "",
            refId: String(order._id || ""),
            partyName: order.name || "",
            rudraCode: entry.rudraCode,
            size: entry.size,
            finishing: entry.finishing,
            unitType: entry.unitType,
            leftQty: entry.leftQty,
            rightQty: entry.rightQty,
            inQty: 0,
            outQty: Math.abs(qty),
            closingQty: Number(sub?.stock ?? 0),
            rate: Number(sub?.unitCost || 0),
            amount: Number((Math.abs(qty) * Number(sub?.unitCost || 0)).toFixed(2)),
            note: `Order ${order.piNo || ""} [${entry.source}] — ${entry.rudraCode}${entry.size ? ` ${entry.size}` : ""} (${entry.orderQty} ${entry.unitType}${lrNote})`,
        });
    }

    const updatedOrder = await Order.findByIdAndUpdate(
        order._id,
        {
            $set: {
                orderStockDeducted: true,
                orderInventoryDeductions: deductionRecords,
            },
        },
        { new: true }
    );

    return updatedOrder || order;
}
