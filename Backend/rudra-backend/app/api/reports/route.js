import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import Order from "../../models/Order";
import ProcessSequence from "../../models/ProcessSequence";
import InventoryGroup from "../../models/Inventory";
import Assembly from "../../models/Assembly";
import Customer from "../../models/Customer";
import BOM from "../../models/BOM";
import Lead from "../../models/Lead";
import { checkPermission, ACTIONS } from "../../../lib/auth";
import { resolveOrganizationContext, withOrgFilter } from "../../../lib/orgContext";

const toIsoDate = (d) => {
    if (!d) return "";
    if (typeof d === "string") {
        const trimmed = d.trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    }
    try {
        const parsed = new Date(d);
        if (Number.isNaN(parsed.getTime())) return String(d);
        return new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Kolkata",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).format(parsed);
    } catch {
        return String(d);
    }
};

export async function GET(req) {
    try {
        const auth = await checkPermission("reports", ACTIONS.VIEW);
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });

        const { searchParams } = new URL(req.url);
        const type = searchParams.get("type") || "daily"; // 'daily' | 'monthly' | 'range' | 'all'
        const dateParam = searchParams.get("date") || "";
        const fromParam = searchParams.get("from") || "";
        const toParam = searchParams.get("to") || "";

        const matchesDate = (...candidates) => {
            if (type === "all") return true;
            const isoDates = candidates.map(toIsoDate).filter(Boolean);
            if (isoDates.length === 0) return false;

            if (type === "daily") {
                if (!dateParam) return true;
                return isoDates.some((d) => d === dateParam);
            }
            if (type === "monthly") {
                if (!dateParam) return true;
                return isoDates.some((d) => d.startsWith(dateParam));
            }
            if (type === "range") {
                if (!fromParam && !toParam) return true;
                return isoDates.some((d) => {
                    if (fromParam && d < fromParam) return false;
                    if (toParam && d > toParam) return false;
                    return true;
                });
            }
            return true;
        };

        const [orders, sequences, inventoryGroups, assemblies, customers, boms, leads] =
            await Promise.all([
                Order.find(withOrgFilter(org)).sort({ createdAt: -1 }).lean(),
                ProcessSequence.find(withOrgFilter(org)).sort({ updatedAt: -1 }).lean(),
                InventoryGroup.find(withOrgFilter(org)).sort({ createdAt: -1 }).lean(),
                Assembly.find(withOrgFilter(org)).sort({ createdAt: -1 }).lean(),
                Customer.find(withOrgFilter(org)).sort({ firmName: 1 }).lean(),
                BOM.find(withOrgFilter(org)).sort({ finishedItemCode: 1 }).lean(),
                Lead.find(withOrgFilter(org)).sort({ createdAt: -1 }).lean()
            ]);

        const seqListByOrderId = new Map();
        sequences.forEach((s) => {
            const key = String(s.orderId || "");
            if (!seqListByOrderId.has(key)) seqListByOrderId.set(key, []);
            seqListByOrderId.get(key).push(s);
        });

        const asmByOrderId = new Map();
        assemblies.forEach((a) => {
            const key = String(a.orderId || "");
            if (!asmByOrderId.has(key)) asmByOrderId.set(key, []);
            asmByOrderId.get(key).push(a);
        });

        let totalInputPcs = 0;
        let totalOutputPcs = 0;
        let totalExtraPcs = 0;
        let totalRejectionPcs = 0;
        let totalBoxes = 0;
        let totalRawKg = 0;
        let totalProcessCost = 0;

        const logs = [];
        const ordersReport = [];
        const stageMap = new Map();
        const processStepsReport = [];

        orders.forEach((order) => {
            const orderIdStr = order._id.toString();
            const orderSeqs = seqListByOrderId.get(orderIdStr) || [];
            const primarySeq = orderSeqs[0] || null;
            const orderAsms = asmByOrderId.get(orderIdStr) || [];

            const orderMatches = matchesDate(
                primarySeq?.updatedAt || primarySeq?.createdAt,
                order.date || order.createdAt,
                order.updatedAt
            );
            if (!orderMatches) return;

            const steps = orderSeqs.flatMap((s) => s.steps || []);
            const orderSetQty = (order.items || []).reduce(
                (acc, item) => acc + Number(item.qty || 0),
                0
            );
            const rudraCodes = (order.items || [])
                .map((i) => i.rudraCode)
                .filter(Boolean)
                .join(", ");
            const sizes = (order.items || [])
                .map((i) => i.size)
                .filter(Boolean)
                .join(", ");

            let orderInput = 0;
            let orderOutput = 0;
            let orderExtra = 0;
            let orderRejection = 0;
            let orderBoxes = orderAsms.reduce((s, a) => s + Number(a.totalBoxes || 0), 0);
            let orderKg = 0;
            let orderCost = 0;

            orderSeqs.forEach((seq) => {
                const matchingOrderItem = (order.items || []).find(
                    (it) => it._id?.toString() === String(seq.orderItemId || "")
                );
                const seqRudraCode =
                    matchingOrderItem?.rudraCode || rudraCodes || "-";

                (seq.steps || []).forEach((step, idx) => {
                    const f = step.fields || {};
                    const stepInput = Number(step.givenQty || f.inputQty || 0);
                    const stepRej = Number(f.rejection || 0);
                    const stepExt = Number(f.extra || 0);
                    const stepOut =
                        f.output !== undefined
                            ? Number(f.output || 0)
                            : Math.max(0, stepInput - stepRej - stepExt);
                    const stepRec = Number(step.receivedQty || stepOut || 0);
                    const stepPend = Math.max(
                        0,
                        Number(step.pendingQty ?? stepInput - stepRec)
                    );
                    const stepKg = Number(f.kg || 0);
                    const stepRate = Number(f.rate || 0);
                    const stepCost =
                        Number(f.totalCost || 0) || Number((stepInput * stepRate).toFixed(2));
                    const stepBoxes = Number(f.totalBoxes || 0);

                    if (orderInput === 0 && stepInput > 0) {
                        orderInput = stepInput;
                    }
                    if (stepOut > 0 || idx === (seq.steps || []).length - 1) {
                        orderOutput = stepOut;
                    }

                    orderExtra += stepExt;
                    orderRejection += stepRej;
                    orderKg += stepKg;
                    orderCost += stepCost;

                    if (step.activeFields?.includes("totalBoxes") || stepBoxes > 0) {
                        orderBoxes = stepBoxes;
                    }

                    const stageName = (step.processName || "General Process").trim();
                    if (!stageMap.has(stageName)) {
                        stageMap.set(stageName, {
                            stageName,
                            ordersCount: 0,
                            inputPcs: 0,
                            outputPcs: 0,
                            pendingPcs: 0,
                            extraPcs: 0,
                            rejectionPcs: 0,
                            rawKg: 0,
                            totalCost: 0
                        });
                    }
                    const st = stageMap.get(stageName);
                    st.ordersCount += 1;
                    st.inputPcs += stepInput;
                    st.outputPcs += stepOut;
                    st.pendingPcs += stepPend;
                    st.extraPcs += stepExt;
                    st.rejectionPcs += stepRej;
                    st.rawKg = Number((st.rawKg + stepKg).toFixed(2));
                    st.totalCost = Number((st.totalCost + stepCost).toFixed(2));

                    processStepsReport.push({
                        id: `${seq._id?.toString()}_${step.stepId || idx}`,
                        orderId: orderIdStr,
                        piNo: order.piNo || "N/A",
                        customerName: order.name || "-",
                        partyCode: order.partyCode || "-",
                        rudraCode: seqRudraCode,
                        sizeVariant: seq.sizeVariant || matchingOrderItem?.size || "-",
                        priority: seq.priority || order.orderPriority || "normal",
                        stepNo: idx + 1,
                        processName: stageName,
                        processType: step.processType || "Standard",
                        partyName: step.partyName || "In-House",
                        givenQty: stepInput,
                        receivedQty: stepRec,
                        pendingQty: stepPend,
                        rejection: stepRej,
                        extra: stepExt,
                        outputQty: stepOut,
                        kg: Number(stepKg.toFixed(2)),
                        rate: Number(stepRate.toFixed(2)),
                        totalCost: Number(stepCost.toFixed(2)),
                        seqStatus: seq.status || "In Progress",
                        date: seq.updatedAt || order.date || order.createdAt
                    });
                });
            });

            if (steps.length === 0) {
                orderInput = orderSetQty;
            }

            totalInputPcs += orderInput;
            totalOutputPcs += orderOutput;
            totalExtraPcs += orderExtra;
            totalRejectionPcs += orderRejection;
            totalBoxes += orderBoxes;
            totalRawKg = Number((totalRawKg + orderKg).toFixed(2));
            totalProcessCost = Number((totalProcessCost + orderCost).toFixed(2));

            const latestStep =
                steps.length > 0 ? steps[steps.length - 1].processName : "Not Started";

            const isDispatched =
                order.status === "Dispatched" || orderAsms.some((a) => a.status === "Dispatched");
            const isCompleted =
                isDispatched ||
                orderAsms.length > 0 ||
                (order.status === "Approved" &&
                    steps.length > 0 &&
                    (orderBoxes > 0 || orderOutput > 0));

            const effectiveDate =
                primarySeq?.updatedAt ||
                order.date ||
                order.createdAt ||
                new Date().toISOString();

            logs.push({
                id: primarySeq?._id?.toString() || orderIdStr,
                orderId: orderIdStr,
                batchNo: order.piNo || "N/A",
                partyCode: order.partyCode || "-",
                customerName: order.name || "-",
                brandName: order.brandName || "-",
                city: order.city || "-",
                priority: order.orderPriority || "normal",
                rudraCode: rudraCodes || "-",
                orderSets: orderSetQty,
                stepsCount: steps.length,
                stage: isDispatched
                    ? "Dispatched"
                    : orderAsms.length > 0
                    ? "Assembled / Packed"
                    : latestStep,
                inputQty: orderInput,
                outputQty:
                    orderOutput ||
                    orderAsms.reduce((s, a) => s + Number(a.assembledSets || 0), 0),
                extraQty: orderExtra,
                rejectionQty:
                    orderRejection + orderAsms.reduce((s, a) => s + Number(a.rejectedQty || 0), 0),
                rawKg: Number(orderKg.toFixed(2)),
                boxes: Number(orderBoxes.toFixed(2)),
                totalCost: Number(orderCost.toFixed(2)),
                status: isDispatched
                    ? "Dispatched"
                    : isCompleted
                    ? "Completed"
                    : steps.length > 0
                    ? "In Progress"
                    : order.status || "Pending",
                date: effectiveDate
            });

            ordersReport.push({
                id: orderIdStr,
                piNo: order.piNo || "N/A",
                date: order.date || toIsoDate(order.createdAt),
                customerName: order.name || "-",
                partyCode: order.partyCode || "-",
                brandName: order.brandName || "-",
                city: order.city || "-",
                rudraCodes: rudraCodes || "-",
                sizes: sizes || "-",
                itemsCount: (order.items || []).length,
                totalQty: orderSetQty,
                orderPriority: order.orderPriority || "normal",
                status: order.status || "Pending",
                inventorySynced: Boolean(order.inventorySynced) ? "Synced" : "Pending",
                box: order.box || "-",
                remarks: order.remarks || "-",
                createdAt: order.createdAt
            });
        });

        const stageBreakdown = Array.from(stageMap.values()).map((st) => ({
            ...st,
            yieldPct:
                st.inputPcs > 0
                    ? Number(((st.outputPcs / st.inputPcs) * 100).toFixed(1))
                    : 0
        }));

        // Assembling & Packaging Batches Report
        const assemblingReport = assemblies
            .filter((a) => matchesDate(a.createdAt, a.updatedAt, a.dispatchedAt))
            .map((a) => ({
                id: a._id.toString(),
                batchNo: a.batchNo || "-",
                piNo: a.piNo || "-",
                customerName: a.customerName || "-",
                partyCode: a.partyCode || "-",
                finishedItemCode: a.finishedItemCode || "-",
                productName: a.productName || a.finishedItemCode || "-",
                receivedQty: Number(a.receivedQty || 0),
                rejectedQty: Number(a.rejectedQty || 0),
                assembledSets: Number(a.assembledSets || 0),
                piecesPerBox: Number(a.piecesPerBox || 1),
                totalBoxes: Number(a.totalBoxes || 0),
                boxTypeName: a.boxTypeName || "-",
                boxesPerCarton: Number(a.boxesPerCarton || 0),
                totalCartons: Number(a.totalCartons || 0),
                cartonTypeName: a.cartonTypeName || "-",
                stockSource: a.stockSource || "buffing",
                dispatchCity: a.dispatchCity || "-",
                transportName: a.transportName || "-",
                dispatchedAt: a.dispatchedAt || null,
                status: a.status || "Completed",
                remarks: a.remarks || "-",
                date: a.createdAt || a.updatedAt
            }));

        // Dispatch & Logistics Report (Dispatched Assemblies + Direct Dispatched Orders without Dispatched Assembly)
        const dispatchedOrderIds = new Set();
        const dispatchReport = [];

        assemblies
            .filter((a) => a.status === "Dispatched")
            .filter((a) => matchesDate(a.dispatchedAt, a.updatedAt, a.createdAt))
            .forEach((a) => {
                if (a.orderId) dispatchedOrderIds.add(String(a.orderId));
                dispatchReport.push({
                    id: a._id.toString(),
                    piNo: a.piNo || "-",
                    batchNo: a.batchNo || "-",
                    customerName: a.customerName || "-",
                    partyCode: a.partyCode || "-",
                    rudraCode: a.finishedItemCode || "-",
                    productName: a.productName || a.finishedItemCode || "-",
                    dispatchedSets: Number(a.assembledSets || 0),
                    totalBoxes: Number(a.totalBoxes || 0),
                    totalCartons: Number(a.totalCartons || 0),
                    dispatchCity: a.dispatchCity || "-",
                    transportName: a.transportName || "-",
                    dispatchedAt: a.dispatchedAt || a.updatedAt || a.createdAt,
                    sourceType: "Assembly Dispatch",
                    remarks: a.remarks || "-",
                    date: a.dispatchedAt || a.updatedAt || a.createdAt
                });
            });

        orders
            .filter((o) => o.status === "Dispatched" && !dispatchedOrderIds.has(o._id.toString()))
            .filter((o) => matchesDate(o.updatedAt, o.date, o.createdAt))
            .forEach((o) => {
                const sets = (o.items || []).reduce((s, it) => s + Number(it.qty || 0), 0);
                dispatchReport.push({
                    id: `ord_${o._id.toString()}`,
                    piNo: o.piNo || "-",
                    batchNo: "Direct PI",
                    customerName: o.name || "-",
                    partyCode: o.partyCode || "-",
                    rudraCode: (o.items || []).map((i) => i.rudraCode).filter(Boolean).join(", ") || "-",
                    productName: (o.items || []).map((i) => i.rudraCode).filter(Boolean).join(", ") || "-",
                    dispatchedSets: sets,
                    totalBoxes: 0,
                    totalCartons: 0,
                    dispatchCity: o.city || "-",
                    transportName: "Direct / Order Flow",
                    dispatchedAt: o.updatedAt || o.createdAt,
                    sourceType: "Direct Order",
                    remarks: o.remarks || "-",
                    date: o.updatedAt || o.date || o.createdAt
                });
            });

        // Inventory Report & Rejected Pool Report
        const inventoryReport = [];
        const rejectedPoolReport = [];
        let totalInventoryValue = 0;
        let rejectedPoolStock = 0;
        let lowStockCount = 0;

        inventoryGroups.forEach((grp) => {
            (grp.subItems || []).forEach((item) => {
                const stock = Number(item.stock || 0);
                const reserved = Number(item.reservedInProcess || 0);
                const netAvailable = Math.max(0, stock - reserved);
                const minStock = Number(item.minStockQty ?? 50);
                const cost = Number(item.unitCost || 0);
                const totalValue = Number((stock * cost).toFixed(2));
                const isLowStock = stock <= minStock;

                totalInventoryValue += totalValue;
                if (isLowStock && item.category !== "Rejected") lowStockCount += 1;

                const row = {
                    id: item._id?.toString() || `${grp.groupId}_${item.itemCode}`,
                    groupId: grp.groupId,
                    groupName: grp.groupName,
                    itemCode: item.itemCode || "-",
                    name: item.name || "-",
                    category: item.category || "General",
                    inventoryType: item.inventoryType || "process",
                    uom: item.uom || "Pcs",
                    packType: item.packType || "-",
                    fitCapacity: Number(item.fitCapacity || 0),
                    stock,
                    reservedInProcess: reserved,
                    netAvailable,
                    minStockQty: minStock,
                    isLowStock: isLowStock ? "Low Stock" : "Healthy",
                    unitCost: Number(cost.toFixed(2)),
                    totalValue,
                    weightPer1000: Number(item.weightPer1000 || 0),
                    totalWeightKg: Number(item.totalWeightKg || 0),
                    location: [item.wh, item.side, item.row, item.mc].filter(Boolean).join(" / ") || "-",
                    date: grp.updatedAt || grp.createdAt
                };

                inventoryReport.push(row);

                if (item.category === "Rejected" || reserved > 0) {
                    rejectedPoolStock += stock;
                    rejectedPoolReport.push(row);
                }
            });
        });

        // Customer / Party Summary (with timeframe-filtered Order & Process KPIs)
        const custStatsMap = new Map();
        const getOrCreateCustStat = (key, fallback = {}) => {
            if (!custStatsMap.has(key)) {
                custStatsMap.set(key, {
                    id: fallback.id || key,
                    partyCode: fallback.partyCode || "-",
                    firmName: fallback.firmName || key,
                    brandName: fallback.brandName || "-",
                    group: fallback.group || "sundry_debtors",
                    city: fallback.city || "-",
                    state: fallback.state || "-",
                    mobileNo: fallback.mobileNo || "-",
                    status: fallback.status || "Active",
                    openingBalance: Number(fallback.openingBalance || 0),
                    balanceType: fallback.balanceType || "Debit",
                    totalOrders: 0,
                    totalSets: 0,
                    dispatchedOrders: 0,
                    dispatchedSets: 0,
                    pendingOrders: 0,
                    assignedProcessSteps: 0,
                    pendingProcessPcs: 0
                });
            }
            return custStatsMap.get(key);
        };

        const custByCode = new Map();
        const custByName = new Map();
        const custById = new Map();

        customers.forEach((c) => {
            const key = c._id.toString();
            const entry = getOrCreateCustStat(key, {
                id: key,
                partyCode: c.partyCode || "-",
                firmName: c.firmName,
                brandName: c.brandName || "-",
                group: c.group || "sundry_debtors",
                city: c.city || "-",
                state: c.state || "-",
                mobileNo: c.mobileNo || "-",
                status: c.status || "Active",
                openingBalance: c.openingBalance || 0,
                balanceType: c.balanceType || "Debit"
            });
            custById.set(key, entry);
            if (c.partyCode) custByCode.set(c.partyCode.trim().toUpperCase(), entry);
            if (c.firmName) custByName.set(c.firmName.trim().toUpperCase(), entry);
        });

        ordersReport.forEach((o) => {
            const codeKey = String(o.partyCode || "").trim().toUpperCase();
            const nameKey = String(o.customerName || "").trim().toUpperCase();
            const target =
                (codeKey && custByCode.get(codeKey)) ||
                (nameKey && custByName.get(nameKey)) ||
                getOrCreateCustStat(`UNLINKED_${codeKey || nameKey || o.id}`, {
                    id: `unlinked_${o.id}`,
                    partyCode: o.partyCode || "-",
                    firmName: o.customerName || "-",
                    brandName: o.brandName || "-",
                    city: o.city || "-",
                    group: "sundry_debtors"
                });

            target.totalOrders += 1;
            target.totalSets += Number(o.totalQty || 0);
            if (o.status === "Dispatched") {
                target.dispatchedOrders += 1;
                target.dispatchedSets += Number(o.totalQty || 0);
            } else {
                target.pendingOrders += 1;
            }
        });

        processStepsReport.forEach((st) => {
            const nameKey = String(st.partyName || "").trim().toUpperCase();
            if (!nameKey || nameKey === "IN-HOUSE") return;
            const target = custByName.get(nameKey);
            if (target) {
                target.assignedProcessSteps += 1;
                target.pendingProcessPcs += Number(st.pendingQty || 0);
            }
        });

        const customerSummary = Array.from(custStatsMap.values());

        // BOM Costing Report
        const bomReport = boms.map((b) => {
            const inHouseParts = b.inHouseParts || [];
            const components = b.components || [];
            const packaging = b.packaging || [];

            const inHousePcsPerSet = inHouseParts.reduce(
                (s, p) => s + Number(p.qtyInPieces || 0),
                0
            );
            const fittingKitCost = components.reduce(
                (s, c) => s + (Number(c.total || 0) || Number(c.quantity || 0) * Number(c.rate || 0)),
                0
            );
            const packagingCost = packaging.reduce(
                (s, p) => s + (Number(p.total || 0) || Number(p.quantity || 0) * Number(p.rate || 0)),
                0
            );

            return {
                id: b._id.toString(),
                finishedItemCode: b.finishedItemCode,
                productName: b.productName || b.finishedItemCode,
                defaultSize: b.defaultSize || "-",
                defaultFinishing: b.defaultFinishing || "-",
                hsnSac: b.hsnSac || "-",
                version: b.version || "1.0",
                isActive: b.isActive !== false ? "Active" : "Inactive",
                inHouseCount: inHouseParts.length,
                inHousePcsPerSet,
                fittingKitCount: components.length,
                fittingKitCost: Number(fittingKitCost.toFixed(2)),
                packagingCount: packaging.length,
                packagingCost: Number(packagingCost.toFixed(2)),
                totalUnitCost: Number((fittingKitCost + packagingCost).toFixed(2)),
                date: b.updatedAt || b.createdAt
            };
        });

        // Marketplace Leads Report
        const leadsReport = leads
            .filter((l) => matchesDate(l.createdAt, l.updatedAt))
            .map((l) => ({
                id: l._id.toString(),
                source: l.source || "OTHER",
                customerName: l.customerName || "-",
                company: l.company || "-",
                mobile: l.mobile || "-",
                email: l.email || "-",
                city: l.city || "-",
                state: l.state || "-",
                product: l.product || "-",
                status: l.status || "NEW",
                message: l.message || "-",
                date: l.createdAt || l.updatedAt
            }));

        const scrapRate =
            totalInputPcs > 0
                ? Number(((totalRejectionPcs / totalInputPcs) * 100).toFixed(2))
                : 0;

        const totalOrderSets = ordersReport.reduce((s, o) => s + Number(o.totalQty || 0), 0);
        const totalAssembledSets = assemblingReport.reduce((s, a) => s + Number(a.assembledSets || 0), 0);
        const totalCartons = assemblingReport.reduce((s, a) => s + Number(a.totalCartons || 0), 0);
        const dispatchedSets = dispatchReport.reduce((s, d) => s + Number(d.dispatchedSets || 0), 0);

        return NextResponse.json(
            {
                summary: {
                    production: `${totalInputPcs} Pcs`,
                    goodOutput: `${totalOutputPcs} Pcs`,
                    extraInventory: `${totalExtraPcs} Pcs`,
                    assembly: `${Number(totalBoxes.toFixed(2))} Boxes`,
                    waste: `${totalRejectionPcs} Pcs`,
                    scrapRate: `${scrapRate}%`,
                    rawKg: `${totalRawKg} Kg`,
                    totalCost: totalProcessCost,
                    inventoryValuation: Number(totalInventoryValue.toFixed(2)),
                    totalOrders: ordersReport.length,
                    totalOrderSets,
                    totalAssembledSets,
                    totalCartons,
                    dispatchedCount: dispatchReport.length,
                    dispatchedSets,
                    pendingOrdersCount: ordersReport.filter((o) => o.status !== "Dispatched").length,
                    rejectedPoolStock,
                    lowStockCount,
                    totalCustomers: customerSummary.length,
                    totalBOMs: bomReport.length,
                    totalLeads: leadsReport.length
                },
                logs,
                ordersReport,
                processStepsReport,
                stageBreakdown,
                assemblingReport,
                dispatchReport,
                inventoryReport,
                rejectedPoolReport,
                customerSummary,
                bomReport,
                leadsReport
            },
            { status: 200 }
        );
    } catch (error) {
        console.error("Failed to generate report:", error);
        return NextResponse.json(
            { error: "Failed to generate report: " + error.message },
            { status: 500 }
        );
    }
}
