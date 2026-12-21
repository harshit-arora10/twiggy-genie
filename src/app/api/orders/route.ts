import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveUserFromRequest } from "@/lib/auth";
import { listOrdersForUser, placeOrderForUser } from "@/lib/commerce";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await resolveUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Please log in." } },
        { status: 401 }
      );
    }
    const orders = await listOrdersForUser(user, 25);
    return NextResponse.json({ orders });
  } catch (err) {
    return jsonError(err);
  }
}

const placeSchema = z.object({
  confirmationId: z.string().min(1),
  confirmHighValue: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await resolveUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Please log in." } },
        { status: 401 }
      );
    }
    const body = await request.json().catch(() => ({}));
    const parsed = placeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "MISSING_CONFIRMATION_ID",
            message: "A valid confirmationId from /api/orders/preview is required.",
          },
        },
        { status: 400 }
      );
    }
    const order = await placeOrderForUser(user, parsed.data);
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
