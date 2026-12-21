import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveUserFromRequest } from "@/lib/auth";
import {
  addToCartForUser,
  clearCartForUser,
  updateCartItemQuantity,
  viewCartForUser,
} from "@/lib/commerce";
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
    const cart = await viewCartForUser(user);
    return NextResponse.json({ cart });
  } catch (err) {
    return jsonError(err);
  }
}

const addSchema = z.object({
  restaurantId: z.string().min(1),
  dishId: z.string().min(1),
  quantity: z.number().int().min(1).max(50).optional().default(1),
  replaceCartIfDifferentRestaurant: z.boolean().optional(),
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
    const parsed = addSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "INVALID_INPUT", message: "restaurantId and dishId are required." } },
        { status: 400 }
      );
    }
    const res = await addToCartForUser(user, parsed.data);
    return NextResponse.json(res);
  } catch (err) {
    return jsonError(err);
  }
}

const patchSchema = z.object({
  dishId: z.string().min(1),
  quantity: z.number().int().min(0).max(50),
});

export async function PATCH(request: Request) {
  try {
    const user = await resolveUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Please log in." } },
        { status: 401 }
      );
    }
    const body = await request.json().catch(() => ({}));
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "INVALID_INPUT", message: "dishId and quantity are required." } },
        { status: 400 }
      );
    }
    const cart = await updateCartItemQuantity(
      user,
      parsed.data.dishId,
      parsed.data.quantity
    );
    return NextResponse.json({ cart });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await resolveUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Please log in." } },
        { status: 401 }
      );
    }
    const cart = await clearCartForUser(user);
    return NextResponse.json({ cart });
  } catch (err) {
    return jsonError(err);
  }
}
