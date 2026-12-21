import { NextResponse } from "next/server";
import { resolveUserFromRequest } from "@/lib/auth";
import { cancelOrderForUser } from "@/lib/commerce";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await resolveUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Please log in." } },
        { status: 401 }
      );
    }
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const order = await cancelOrderForUser(user, id, body?.reason);
    return NextResponse.json({ order });
  } catch (err) {
    return jsonError(err);
  }
}
