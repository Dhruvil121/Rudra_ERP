import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import BOM from "../../models/BOM";
import { checkPermission, ACTIONS } from "../../../lib/auth";
import { sanitizeBomPayload } from "../../../lib/bomUtils";

export async function GET() {
    try {
        let auth = await checkPermission("BOM", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("bom", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("inventory", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("order", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("process", ACTIONS.VIEW);
        if (!auth.authorized) auth = await checkPermission("assembling", ACTIONS.VIEW);

        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const boms = await BOM.find({}).sort({ createdAt: -1 });
        return NextResponse.json(boms, { status: 200 });
    } catch (error) {
        console.error("GET BOMs error:", error);
        return NextResponse.json({ error: "Failed to fetch BOMs" }, { status: 500 });
    }
}

export async function POST(req) {
    try {
        let auth = await checkPermission("BOM", ACTIONS.ADD);
        if (!auth.authorized) auth = await checkPermission("bom", ACTIONS.ADD);
        if (!auth.authorized) auth = await checkPermission("inventory", ACTIONS.ADD);

        if (!auth.authorized) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        await dbConnect();
        const rawBody = await req.json();
        const body = sanitizeBomPayload(rawBody);

        const existingBom = await BOM.findOne({
            finishedItemCode: { $regex: new RegExp(`^${body.finishedItemCode.trim()}$`, "i") }
        });

        if (existingBom) {
            return NextResponse.json(
                { error: "A BOM for this Rudra Code already exists." },
                { status: 400 }
            );
        }

        const newBom = await BOM.create(body);
        return NextResponse.json(newBom, { status: 201 });
    } catch (error) {
        console.error("POST BOM error:", error);
        return NextResponse.json({ error: error.message || "Failed to create BOM" }, { status: 500 });
    }
}