import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import Order from "../../models/Order"
import { checkPermission, ACTIONS } from "../../../lib/auth"
import { resolveOrganizationContext, withOrgFilter } from "../../../lib/orgContext"

// Helper: compute order-level priority from items
function computeOrderPriority(items) {
    if (!items || items.length === 0) return 'normal';
    const hasUrgent = items.some(item => item.priority === 'urgent');
    const allUrgent = items.every(item => item.priority === 'urgent');
    if (allUrgent) return 'urgent';
    if (hasUrgent) return 'mixed';
    return 'normal';
}

export async function GET(req) {
    try {
        // Orders are viewed from both the Order module AND the Process module.
        // Allow access if user has EITHER order.view OR process.view permission.
        let auth = await checkPermission('order', ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission('process', ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission('assembling', ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission('dispatch', ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission('reports', ACTIONS.VIEW);
        if (!auth.authorized) return NextResponse.json({ error: auth.error }, { status: auth.status });

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });

        const orders = await Order.find(withOrgFilter(org)).sort({ createdAt: -1 });
        return NextResponse.json(orders, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 });
    }
}

export async function POST(req) {
    try {
        const auth = await checkPermission('order', ACTIONS.ADD);
        if (!auth.authorized) return NextResponse.json({ error: auth.error }, { status: auth.status });

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const body = await req.json();

        // Auto-generate PI Number if not provided (scoped to current organization)
        if (!body.piNo) {
            const count = await Order.countDocuments(withOrgFilter(org));
            let seq = 1000 + count + 1;
            while (await Order.exists(withOrgFilter(org, { piNo: `PI-${seq}` }))) {
                seq += 1;
            }
            body.piNo = `PI-${seq}`;
        }

        // Auto-compute order-level priority and normalize Pieces L/R quantities
        body.items = (body.items || []).map((item) => {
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

        body.organizationId = org._id;
        const newOrder = await Order.create(body);
        return NextResponse.json(newOrder, { status: 201 });
    } catch (error) {
        console.error("Order Creation Error:", error);
        
        // Handle Mongoose Validation Errors
        if (error.name === 'ValidationError') {
            const messages = Object.values(error.errors).map(val => val.message);
            return NextResponse.json({ error: messages.join(', ') }, { status: 400 });
        }
        
        // Handle MongoDB Duplicate Key Errors
        if (error.code === 11000) {
            const field = Object.keys(error.keyValue)[0];
            return NextResponse.json({ error: `An order with this ${field} already exists.` }, { status: 400 });
        }

        return NextResponse.json({ error: "Failed to create order" }, { status: 500 });
    }
}