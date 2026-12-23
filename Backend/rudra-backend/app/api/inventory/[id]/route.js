import { NextResponse } from "next/server";
import dbConnect from "../../../../lib/mongodb";
import InventoryGroup from "../../../models/Inventory";
import { checkPermission, ACTIONS } from "../../../../lib/auth";
import { resolveOrganizationContext, withOrgFilter } from "../../../../lib/orgContext";

export async function PUT(req, { params }) {
    try {
        const auth = await checkPermission('inventory', ACTIONS.EDIT);
        if (!auth.authorized) return NextResponse.json({ error: auth.error }, { status: auth.status });

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const { id } = await params;
        const body = await req.json();

        const updatedGroup = await InventoryGroup.findOneAndUpdate(
            withOrgFilter(org, { _id: id }),
            body,
            { new: true }
        );

        if (!updatedGroup) {
            return NextResponse.json({ error: "Inventory group not found" }, { status: 404 });
        }

        return NextResponse.json(updatedGroup, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error: "Failed to update inventory" }, { status: 500 });
    }
}

export async function DELETE(req, { params }) {
    try {
        const auth = await checkPermission('inventory', ACTIONS.DELETE);
        if (!auth.authorized) return NextResponse.json({ error: auth.error }, { status: auth.status });

        await dbConnect();
        const { org, forbidden } = await resolveOrganizationContext(auth.user);
        if (forbidden) return NextResponse.json({ error: "Forbidden: Organization access denied" }, { status: 403 });
        const { id } = await params;

        const deletedGroup = await InventoryGroup.findOneAndDelete(withOrgFilter(org, { _id: id }));

        if (!deletedGroup) {
            return NextResponse.json({ error: "Inventory group not found" }, { status: 404 });
        }

        return NextResponse.json({ message: "Inventory group deleted" }, { status: 200 });
    } catch (error) {
        return NextResponse.json({ error: "Failed to delete inventory group" }, { status: 500 });
    }
}