import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { checkAdmin } from "@/lib/checkAdmin";
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const extras = await prisma.extra.findMany({
       orderBy: { createdAt: "desc" }
    });
    return NextResponse.json(extras);
  } catch (e) {
    return new NextResponse("Internal server error", { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    if (!(await checkAdmin())) {
       return new NextResponse("Unauthorized", { status: 403 });
    }

    const json = await req.json();
    const extra = await prisma.extra.create({
       data: {
          name: json.name,
          description: json.description,
          pricePerDay: json.pricePerDay,
          type: json.type,
          active: json.active !== undefined ? json.active : true,
          imageUrl: json.imageUrl
       }
    });

    return NextResponse.json(extra);
  } catch (e) {
    return new NextResponse("Internal server error", { status: 500 });
  }
}
