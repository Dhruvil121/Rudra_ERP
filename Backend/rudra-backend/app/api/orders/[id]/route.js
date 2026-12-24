import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import Order from "../../../models/Order";
import ProcessSequence from "../../../models/ProcessSequence";
import { checkPermission, ACTIONS } from "../../../../lib/auth";
import { resolveOrganizationContext, withOrgFilter } from "../../../../lib/orgContext";
import { applyOrderInventoryDeduction, reverseOrderInventoryDeduction } from "../../../../lib/orderInventorySync";

function buildOrderItemsSignature(items = []) {
    return (items || []).map((it) => ({
        rudraCode: String(it.rudraCode || '').trim().toUpperCase(),
        partyCode: String(it.partyCode || '').trim().toUpperCase(),
        bomId: String(it.bomId || '').trim(),
        bomVersion: String(it.bomVersion || '').trim(),
        size: String(it.size || '').trim().toUpperCase(),
        unitType: String(it.unitType || 'Set'),
        qty: String(it.qty || ''),
        leftQty: Number(it.leftQty || 0),
        rightQty: Number(it.rightQty || 0),
    }));
}

// Helper: compute order-level priority from items
function computeOrderPriority(items) {
    if (!items || items.length === 0) return 'normal';
    const hasUrgent = items.some(item => item.priority === 'urgent');
    const allUrgent = items.every(item => item.priority === 'urgent');
    if (allUrgent) return 'urgent';
    if (hasUrgent) return 'mixed';
    return 'normal';
}

// GET: Fetch a single order by ID
export async function GET(req, { params }) {
    try {
        // Allow access with either order.view or process.view
        let auth = await checkPermission('order', ACTIONS.VIEW);
        if (!auth.authorized) {
            auth = await checkPermission('process', ACTIONS.VIEW);
        }
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const { id } = await params;
        const order = await Order.findOne(withOrgFilter(org, { _id: id }));

        if (!order) {
            return NextResponse.json({ error: "Order not found" }, { status: 404 });
        }

        return NextResponse.json(order, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error: "Failed to fetch order" }, { status: 500 });
    }
}

function getIstIsoDate(offsetDays = 0) {
    const dt = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(dt);
}

function normalizeIsoDateOnly(val) {
    if (!val) return "";
    const str = String(val).trim();
    const m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    const d = new Date(str);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(d);
}

// PUT: Update an order
export async function PUT(req, { params }) {
    try {
        const auth = await checkPermission('order', ACTIONS.EDIT);
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const { id } = await params;
        const body = await req.json();

        const existingOrder = await Order.findOne(withOrgFilter(org, { _id: id }));
        if (!existingOrder) {
            return NextResponse.json({ error: "Order not found" }, { status: 404 });
        }

        if (body.date !== undefined) {
            const incomingDate = normalizeIsoDateOnly(body.date);
            const currentDate = normalizeIsoDateOnly(existingOrder.date);
            if (incomingDate && incomingDate !== currentDate) {
                const todayIso = getIstIsoDate(0);
                const tomorrowIso = getIstIsoDate(1);
                if (incomingDate !== todayIso && incomingDate !== tomorrowIso) {
                    return NextResponse.json(
                        { error: `Order date can only be changed to Today (${todayIso}) or Tomorrow (${tomorrowIso})` },
                        { status: 400 }
                    );
                }
            }
            if (incomingDate) body.date = incomingDate;
        }

        // Auto-compute order-level priority & normalize Pieces L/R quantities on update
        if (body.items) {
            body.items = body.items.map((item) => {
                if (item.unitType === 'Pieces') {
                    const l = Math.max(0, Number(item.leftQty || 0));
                    const r = Math.max(0, Number(item.rightQty || 0));
                    return {
                        ...item,
                        leftQty: l,
                        rightQty: r,
                        qty: (l > 0 || r > 0) ? String(l + r) : String(Number(item.qty || 0))
                    };
                }
                return { ...item, leftQty: 0, rightQty: 0 };
            });
            body.orderPriority = computeOrderPriority(body.items);
        }

        const itemsChanged =
            Boolean(body.items) &&
            JSON.stringify(buildOrderItemsSignature(existingOrder.items)) !==
                JSON.stringify(buildOrderItemsSignature(body.items));

        if (itemsChanged && existingOrder.orderStockDeducted) {
            await reverseOrderInventoryDeduction(existingOrder, org);
        }

        const updatedOrder = await Order.findOneAndUpdate(
            withOrgFilter(org, { _id: id }),
            body,
            { new: true }
        );

        if (!updatedOrder) {
            return NextResponse.json({ error: "Order not found" }, { status: 404 });
        }

        const finalOrder = itemsChanged
            ? await applyOrderInventoryDeduction(updatedOrder, org)
            : updatedOrder;

        return NextResponse.json(finalOrder, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error: "Failed to update order" }, { status: 500 });
    }
}

// DELETE: Remove an order
export async function DELETE(req, { params }) {
    try {
        const auth = await checkPermission('order', ACTIONS.DELETE);
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const { id } = await params;

        const deletedOrder = await Order.findOneAndDelete(withOrgFilter(org, { _id: id }));

        if (!deletedOrder) {
            return NextResponse.json({ error: "Order not found" }, { status: 404 });
        }

        if (deletedOrder.orderStockDeducted) {
            await reverseOrderInventoryDeduction(deletedOrder, org);
        }

        await ProcessSequence.deleteMany({ orderId: String(id) });

        return NextResponse.json({ message: "Order deleted successfully" }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error: "Failed to delete order" }, { status: 500 });
    }
}
