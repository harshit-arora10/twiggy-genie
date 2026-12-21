import { NextResponse } from "next/server";
import { z } from "zod";
import { getRestaurantMenuFormatted } from "@/lib/catalog";
import { addItemToGroupOrder, getGroupOrder } from "@/lib/commerce";
import { jsonError } from "@/lib/http";
import { CITY_COORDS } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const group = await getGroupOrder(code);
    if (!group) {
      return NextResponse.json(
        { error: { code: "GROUP_NOT_FOUND", message: "Group order link not found." } },
        { status: 404 }
      );
    }
    const coords = CITY_COORDS[group.city];
    const menu = getRestaurantMenuFormatted(
      group.restaurantId,
      { includeUnsafeForDisplay: true },
      { lat: coords.lat, lng: coords.lng, diet: "nonveg", allergens: [] }
    );
    return NextResponse.json({ group, menu: menu?.dishes ?? [] });
  } catch (err) {
    return jsonError(err);
  }
}

const addItemSchema = z.object({
  dishId: z.string().min(1),
  quantity: z.number().int().min(1).max(20).optional().default(1),
  addedBy: z.string().min(1).max(40),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = addItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "INVALID_INPUT", message: "dishId and addedBy are required." } },
        { status: 400 }
      );
    }
    const group = await addItemToGroupOrder(code, parsed.data);
    return NextResponse.json({ group });
  } catch (err) {
    return jsonError(err);
  }
}
