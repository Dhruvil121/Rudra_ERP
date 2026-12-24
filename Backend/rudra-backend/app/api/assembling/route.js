import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import Assembly from "../../models/Assembly";
import InventoryGroup from "../../models/Inventory";
import Order from "../../models/Order";
import ProcessSequence from "../../models/ProcessSequence";
import { checkPermission, ACTIONS } from "../../../lib/auth";
import { resolveOrganizationContext, withOrgFilter } from "../../../lib/orgContext";

export async function GET() {
    try {
        let auth = await checkPermission("assembling", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("dispatch", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("order", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("process", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("inventory", ACTIONS.VIEW);
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });

        const records = await Assembly.find(withOrgFilter(org)).sort({ createdAt: -1 });
        return NextResponse.json(records, { status: 200 });
    } catch (error) {
        console.error("GET Assembling error:", error);
        return NextResponse.json({ error: "Failed to fetch assembly logs" }, { status: 500 });
    }
}

export async function POST(req) {
    try {
        let auth = await checkPermission("assembling", ACTIONS.ADD);
        if (!auth.authorized) auth = await checkPermission("assembling", ACTIONS.EDIT);
        if (!auth.authorized) auth = await checkPermission("process", ACTIONS.ADD);
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const body = await req.json();

        const {
            orderId,
            orderItemId = "",
            piNo,
            customerName,
            partyCode,
            finishedItemCode,
            finishing = "",
            unitType = "Set",
            productName,
            receivedQty = 0,
            rejectedQty = 0,
            assembledSets,
            piecesPerBox = 1,
            boxTypeId = "",
            boxTypeName = "",
            cartonTypeId = "",
            cartonTypeName = "",
            boxesPerCarton = 0,
            totalCartons: incomingTotalCartons,
            dispatchNow = false,
            dispatchCity = "",
            transportName = "",
            trackingNo = "",
            dispatchedAt,
            stockSource = "buffing",
            inHouseConsumed = [],
            afterMarketConsumed = [],
            remarks = ""
        } = body;

        if (!finishedItemCode || !assembledSets || Number(assembledSets) <= 0) {
            return NextResponse.json(
                { error: "Finished Product Code (Rudra Code) and valid Assembly Quantity are required" },
                { status: 400 }
            );
        }

        const setsNum = Number(assembledSets);
        const ppbNum = Math.max(1, Number(piecesPerBox) || 1);
        const totalBoxes = Number((setsNum / ppbNum).toFixed(2));
        const bpcNum = Number(boxesPerCarton) || 0;
        const totalCartons = incomingTotalCartons !== undefined
            ? Number(incomingTotalCartons)
            : (bpcNum > 0 ? Number((Math.ceil(totalBoxes) / bpcNum).toFixed(2)) : 0);
        const cleanCode = finishedItemCode.trim().toUpperCase();

        // 1. Deduct After-Market Components from Master Inventory (skip items already deducted at Order time)
        const orderObj = orderId ? await Order.findById(orderId).lean() : null;
        const preDeductedAtOrderIds = new Set(
            orderObj?.orderStockDeducted
                ? (orderObj.orderInventoryDeductions || []).map((d) => String(d.inventorySubItemId))
                : []
        );

        const alreadyDeductedIds = new Set();
        for (const mat of afterMarketConsumed) {
            const qty = Number(mat.consumedQty || mat.requiredQuantity || 0);
            const subId = mat.inventorySubItemId ? String(mat.inventorySubItemId) : "";
            if (subId && qty > 0 && !preDeductedAtOrderIds.has(subId)) {
                alreadyDeductedIds.add(subId);
                await InventoryGroup.updateOne(
                    { "subItems._id": mat.inventorySubItemId },
                    { $inc: { "subItems.$.stock": -Math.abs(qty) } }
                );
            } else if (subId) {
                alreadyDeductedIds.add(subId);
            }
        }

        // 1b. Deduct selected Box Type & Carton Type from Inventory if not already deducted in BOM
        if (boxTypeId && totalBoxes > 0 && !alreadyDeductedIds.has(String(boxTypeId))) {
            await InventoryGroup.updateOne(
                { "subItems._id": boxTypeId },
                { $inc: { "subItems.$.stock": -Math.ceil(totalBoxes) } }
            );
        }
        if (cartonTypeId && totalCartons > 0 && !alreadyDeductedIds.has(String(cartonTypeId))) {
            await InventoryGroup.updateOne(
                { "subItems._id": cartonTypeId },
                { $inc: { "subItems.$.stock": -Math.ceil(totalCartons) } }
            );
        }

        // 2. If Stock Source is 'inventory', also deduct In-House Semi-Finished parts from Inventory
        if (stockSource === "inventory") {
            for (const part of inHouseConsumed) {
                const qty = Number(part.requiredPieces || 0);
                if (qty <= 0) continue;
                if (part.inventorySubItemId && preDeductedAtOrderIds.has(String(part.inventorySubItemId))) {
                    continue;
                }

                if (part.inventorySubItemId) {
                    await InventoryGroup.updateOne(
                        { "subItems._id": part.inventorySubItemId },
                        { $inc: { "subItems.$.stock": -Math.abs(qty) } }
                    );
                } else if (part.partCode && part.partCode !== "-") {
                    await InventoryGroup.updateOne(
                        { "subItems.itemCode": part.partCode.trim().toUpperCase() },
                        { $inc: { "subItems.$.stock": -Math.abs(qty) } }
                    );
                }
            }
        }

        // 3. Increment (or create) Finished Good Stock in Master Inventory (scoped to org)
        const fgGroup = await InventoryGroup.findOne(withOrgFilter(org, { "subItems.itemCode": cleanCode }));
        if (fgGroup) {
            await InventoryGroup.updateOne(
                withOrgFilter(org, { "subItems.itemCode": cleanCode }),
                { $inc: { "subItems.$.stock": setsNum } }
            );
        } else {
            let targetFgGroup = await InventoryGroup.findOne(withOrgFilter(org, { groupName: "Finished Goods" }));
            if (!targetFgGroup) {
                const count = await InventoryGroup.countDocuments(withOrgFilter(org));
                targetFgGroup = await InventoryGroup.create({
                    organizationId: org._id,
                    groupId: `G-${(count + 101).toString()}`,
                    groupName: "Finished Goods",
                    details: "Assembled Finished Products",
                    subItems: []
                });
            }
            targetFgGroup.subItems.push({
                itemCode: cleanCode,
                name: productName || cleanCode,
                category: "Finished Good",
                uom: "Set",
                stock: setsNum,
                unitCost: 0
            });
            await targetFgGroup.save();
        }

        // 3b. If any pieces were rejected during Assembly, store them in Inventory under Product (Rudra Code) group
        const rejNum = Number(rejectedQty) || 0;
        if (rejNum > 0) {
            const rejCode = `${cleanCode}-REJ`;
            const existingRejGroup = await InventoryGroup.findOne(withOrgFilter(org, { "subItems.itemCode": rejCode }));
            if (existingRejGroup) {
                await InventoryGroup.updateOne(
                    withOrgFilter(org, { "subItems.itemCode": rejCode }),
                    { $inc: { "subItems.$.stock": rejNum } }
                );
            } else {
                let productGroup = await InventoryGroup.findOne(
                    withOrgFilter(org, { groupName: { $regex: new RegExp(`^${cleanCode}$`, "i") } })
                );
                if (!productGroup) {
                    const grpCount = await InventoryGroup.countDocuments(withOrgFilter(org));
                    productGroup = await InventoryGroup.create({
                        organizationId: org._id,
                        groupId: `G-${(grpCount + 101).toString()}`,
                        groupName: cleanCode,
                        details: `Product group for ${productName || cleanCode} (Rejected & WIP Stock)`,
                        subItems: []
                    });
                }
                productGroup.subItems.push({
                    itemCode: rejCode,
                    name: `${productName || cleanCode} (Rejected)`,
                    category: "Rejected",
                    inventoryType: "process",
                    uom: "Pcs",
                    stock: rejNum,
                    unitCost: 0
                });
                await productGroup.save();
            }
        }

        // 4. Sync with ProcessSequence & Order if an Order was selected
        if (orderId) {
            const existingSeq = await ProcessSequence.findOne({ orderId });
            const assemblyStep = {
                stepId: Math.random().toString(36).substring(2, 10),
                processName: `Final Assembly (${stockSource === "buffing" ? "Buffing WIP" : "Inventory Stock"})`,
                processType: "custom",
                activeFields: ["inputQty", "piecesPerBox", "totalBoxes", "output"],
                fields: {
                    inputQty: setsNum,
                    piecesPerBox: ppbNum,
                    totalBoxes,
                    output: setsNum
                }
            };

            if (existingSeq) {
                existingSeq.steps.push(assemblyStep);
                if (!existingSeq.organizationId) existingSeq.organizationId = org._id;
                await existingSeq.save();
            } else {
                await ProcessSequence.create({
                    organizationId: org._id,
                    orderId,
                    steps: [assemblyStep],
                    status: "In Progress"
                });
            }

            await Order.findByIdAndUpdate(orderId, {
                $set: {
                    inventorySynced: true,
                    inventorySyncedAt: new Date(),
                    ...(dispatchNow ? { status: "Dispatched" } : {}),
                    ...(dispatchCity ? { city: dispatchCity } : {})
                }
            });
        }

        // 5. Create Assembly Log Record
        const count = await Assembly.countDocuments(withOrgFilter(org));
        const batchNo = `ASM-${1000 + count + 1}`;

        const newAssembly = await Assembly.create({
            organizationId: org._id,
            batchNo,
            orderId: orderId || "",
            orderItemId: orderItemId || "",
            piNo: piNo || "Stock Assembly",
            customerName: customerName || "In-House Inventory",
            partyCode: partyCode || "-",
            finishedItemCode: cleanCode,
            finishing: finishing || "",
            unitType: unitType || "Set",
            productName: productName || cleanCode,
            receivedQty: Number(receivedQty) || setsNum,
            rejectedQty: rejNum,
            assembledSets: setsNum,
            piecesPerBox: ppbNum,
            totalBoxes,
            boxTypeId,
            boxTypeName,
            cartonTypeId,
            cartonTypeName,
            boxesPerCarton: bpcNum,
            totalCartons,
            dispatchCity,
            transportName,
            trackingNo,
            dispatchedAt: dispatchNow ? (dispatchedAt ? new Date(dispatchedAt) : new Date()) : undefined,
            stockSource,
            inHouseConsumed,
            afterMarketConsumed,
            remarks,
            status: dispatchNow ? "Dispatched" : "Completed"
        });

        return NextResponse.json(newAssembly, { status: 201 });
    } catch (error) {
        console.error("POST Assembling error:", error);
        return NextResponse.json(
            { error: error.message || "Failed to confirm assembly" },
            { status: 500 }
        );
    }
}

// PATCH: Dispatch an existing Completed Assembly batch or update Dispatch City & Transport
export async function PATCH(req) {
    try {
        let auth = await checkPermission("dispatch", ACTIONS.EDIT);
        if (!auth.authorized) auth = await checkPermission("assembling", ACTIONS.EDIT);
        if (!auth.authorized) auth = await checkPermission("order", ACTIONS.EDIT);
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const { assemblyId, dispatchCity = "", transportName = "", trackingNo = "", dispatchedAt } = await req.json();

        if (!assemblyId) {
            return NextResponse.json({ error: "Assembly ID is required" }, { status: 400 });
        }

        const existing = await Assembly.findOne(withOrgFilter(org, { _id: assemblyId }));
        if (!existing) {
            return NextResponse.json({ error: "Assembly record not found" }, { status: 404 });
        }

        const resolvedDispatchedAt = existing.dispatchedAt
            ? existing.dispatchedAt
            : (dispatchedAt ? new Date(dispatchedAt) : new Date());

        const updated = await Assembly.findByIdAndUpdate(
            assemblyId,
            {
                $set: {
                    status: "Dispatched",
                    dispatchCity,
                    transportName,
                    trackingNo,
                    dispatchedAt: resolvedDispatchedAt
                }
            },
            { new: true }
        );

        if (updated.orderId) {
            await Order.findByIdAndUpdate(updated.orderId, {
                $set: {
                    status: "Dispatched",
                    ...(dispatchCity ? { city: dispatchCity } : {})
                }
            });
        }

        return NextResponse.json(updated, { status: 200 });
    } catch (error) {
        console.error("PATCH Assembling dispatch error:", error);
        return NextResponse.json(
            { error: error.message || "Failed to dispatch assembly batch" },
            { status: 500 }
        );
    }
}