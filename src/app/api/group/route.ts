import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveUserFromRequest } from "@/lib/auth";
import { createGroupOrder } from "@/lib/commerce";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ restaurantId: z.string().min(1) });

export async function POST(request: Request) {
  try {
    const user = await resolveUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Please log in to start a group order." } },
        { status: 401 }
      );
    }
    const body = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "INVALID_INPUT", message: "restaurantId is required." } },
        { status: 400 }
      );
    }
    const group = await createGroupOrder(user, parsed.data.restaurantId);
    return NextResponse.json(
      { group, sharePath: `/group/${group._id}` },
      { status: 201 }
    );
  } catch (err) {
    return jsonError(err);
  }
}
