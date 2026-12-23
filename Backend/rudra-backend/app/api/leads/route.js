import { NextResponse } from 'next/server';
import dbConnect from '../../../lib/mongodb';
import Lead from '../../../app/models/Lead';
import { checkPermission, ACTIONS } from '../../../lib/auth';
import { resolveOrganizationContext, withOrgFilter } from '../../../lib/orgContext';

export async function GET(req) {
    try {
        const auth = await checkPermission('leads', ACTIONS.VIEW);
        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: 'Forbidden: Organization access denied' }, { status: 403 });

        const { searchParams } = new URL(req.url);
        const search = searchParams.get('search') || '';
        const source = searchParams.get('source');
        const status = searchParams.get('status');

        let query = {};
        if (search) {
            query.$or = [
                { customerName: { $regex: search, $options: 'i' } },
                { mobile: { $regex: search, $options: 'i' } },
                { product: { $regex: search, $options: 'i' } }
            ];
        }
        if (source && source !== 'All') {
            query.source = source;
        }
        if (status && status !== 'All') {
            query.status = status;
        }

        const leads = await Lead.find(withOrgFilter(org, query)).sort({ createdAt: -1 }).limit(100);

        return NextResponse.json(leads, { status: 200 });
    } catch (error) {
        console.error('Error fetching leads:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
