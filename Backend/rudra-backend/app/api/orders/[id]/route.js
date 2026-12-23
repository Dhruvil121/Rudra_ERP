import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import Order from "../../../models/Order";
import { checkPermission, ACTIONS } from "../../../../lib/auth";
import { resolveOrganizationContext, withOrgFilter } from "../../../../lib/orgContext";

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

        const updatedOrder = await Order.findOneAndUpdate(
            withOrgFilter(org, { _id: id }),
            body,
            { new: true }
        );

        if (!updatedOrder) {
            return NextResponse.json({ error: "Order not found" }, { status: 404 });
        }

        return NextResponse.json(updatedOrder, { status: 200 });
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

        return NextResponse.json({ message: "Order deleted successfully" }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error: "Failed to delete order" }, { status: 500 });
    }
}
