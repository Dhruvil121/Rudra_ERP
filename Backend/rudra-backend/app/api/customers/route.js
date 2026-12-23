import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import Customer from "../../models/Customer";
import { checkPermission, ACTIONS } from "../../../lib/auth";
import { resolveOrganizationContext, withOrgFilter } from "../../../lib/orgContext";

export async function GET() {
    try {
        let auth = await checkPermission('customer', ACTIONS.VIEW);
        if (!auth.authorized) {
            auth = await checkPermission('order', ACTIONS.VIEW);
        }
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });

        const customers = await Customer.find(withOrgFilter(org)).sort({ createdAt: -1 });

        return NextResponse.json(customers, { status: 200 });
    } catch {
        return NextResponse.json({ error: "Failed to fetch customers" }, { status: 500 });
    }
}

export async function POST(req) {
    try {
        let auth = await checkPermission('customer', ACTIONS.ADD);
        if (!auth.authorized) {
            // Allow quick-creating a customer while creating an Order
            auth = await checkPermission('order', ACTIONS.ADD);
        }
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const body = await req.json();

        // Auto-generate Party Code if not provided: {FIRM_INITIALS}-{NUMBER}-{CITY_INITIAL} (e.g. RE-9-R)
        if (!body.partyCode || !body.partyCode.trim()) {
            const allCustomers = await Customer.find(withOrgFilter(org), { partyCode: 1 }).lean();
            const firmInitials = String(body.firmName || '')
                .trim()
                .split(/[\s\-_&.,/\\()]+/)
                .filter(Boolean)
                .map((w) => w.replace(/[^a-zA-Z0-9]/g, '')[0])
                .filter(Boolean)
                .join('')
                .toUpperCase() || 'P';
            const cityClean = String(body.city || '').trim().replace(/[^a-zA-Z0-9]/g, '');
            const cityInitial = cityClean ? cityClean[0].toUpperCase() : '';

            const existingCodes = new Set(
                allCustomers.map((c) => String(c.partyCode || '').trim().toUpperCase()).filter(Boolean)
            );
            let maxAutoSeq = 0;
            for (const code of existingCodes) {
                const middleMatch = code.match(/^[A-Z0-9]+-(\d+)-[A-Z0-9]+$/);
                if (middleMatch) {
                    const num = parseInt(middleMatch[1], 10);
                    if (!Number.isNaN(num) && num > maxAutoSeq) maxAutoSeq = num;
                    continue;
                }
                if (!/^(PC|VN)-/i.test(code)) {
                    const tailMatch = code.match(/^[A-Z0-9]+-(\d+)$/);
                    if (tailMatch) {
                        const num = parseInt(tailMatch[1], 10);
                        if (!Number.isNaN(num) && num > maxAutoSeq) maxAutoSeq = num;
                        continue;
                    }
                }
                const plainMatch = code.match(/^[A-Z]+(\d+)$/);
                if (plainMatch) {
                    const num = parseInt(plainMatch[1], 10);
                    if (!Number.isNaN(num) && num > maxAutoSeq) maxAutoSeq = num;
                }
            }
            const formatCode = (n) => (cityInitial ? `${firmInitials}-${n}-${cityInitial}` : `${firmInitials}-${n}`);
            let seq = Math.max(allCustomers.length + 1, maxAutoSeq + 1);
            while (existingCodes.has(formatCode(seq))) {
                seq += 1;
            }
            body.partyCode = formatCode(seq);
        } else {
            body.partyCode = body.partyCode.trim().toUpperCase();
        }

        if (!body.group) body.group = 'sundry_debtors';

        const existing = await Customer.findOne(
            withOrgFilter(org, {
                partyCode: { $regex: new RegExp(`^${body.partyCode}$`, 'i') }
            })
        );
        if (existing) {
            return NextResponse.json({ error: `Party Code "${body.partyCode}" already exists.` }, { status: 400 });
        }

        const newCustomer = await Customer.create({ ...body, organizationId: org._id });
        return NextResponse.json(newCustomer, { status: 201 });
    } catch (error) {
        console.error("Create customer error:", error);
        return NextResponse.json({ error: error.message || "Failed to create customer" }, { status: 500 });
    }
}