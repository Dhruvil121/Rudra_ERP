import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import Order from "../../models/Order"
import { checkPermission, ACTIONS } from "../../../lib/auth"
import { resolveOrganizationContext, withOrgFilter } from "../../../lib/orgContext"
import { applyOrderInventoryDeduction } from "../../../lib/orderInventorySync"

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

export async function POST(req) {
    try {
        const auth = await checkPermission('order', ACTIONS.ADD);
        if (!auth.authorized) return NextResponse.json({ error: auth.error }, { status: auth.status });

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const body = await req.json();

        // Strictly allow Current Day (Today) or Next Day (Tomorrow) orders only
        const todayIso = getIstIsoDate(0);
        const tomorrowIso = getIstIsoDate(1);
        const normalizedOrderDate = normalizeIsoDateOnly(body.date) || todayIso;
        if (normalizedOrderDate !== todayIso && normalizedOrderDate !== tomorrowIso) {
            return NextResponse.json(
                { error: `Order date can only be Today (${todayIso}) or Tomorrow (${tomorrowIso})` },
                { status: 400 }
            );
        }
        body.date = normalizedOrderDate;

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
        const syncedOrder = await applyOrderInventoryDeduction(newOrder, org);
        return NextResponse.json(syncedOrder || newOrder, { status: 201 });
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