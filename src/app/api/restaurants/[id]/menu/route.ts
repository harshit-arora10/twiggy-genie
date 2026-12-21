import { NextResponse } from "next/server";
import { normalizeDiet, resolveUserFromRequest } from "@/lib/auth";
import { getRestaurantMenuFormatted } from "@/lib/catalog";
import { CITY_COORDS } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const user = await resolveUserFromRequest(request);
  const coords = CITY_COORDS[user?.city ?? "Bengaluru"];

  const menu = getRestaurantMenuFormatted(
    id,
    {
      query: searchParams.get("q") ?? undefined,
      diet: searchParams.get("diet")
        ? normalizeDiet(searchParams.get("diet") ?? undefined)
        : user?.diet ?? "nonveg",
      maxPrice: searchParams.get("maxPrice")
        ? Number(searchParams.get("maxPrice"))
        : undefined,
      maxSpice: searchParams.get("maxSpice")
        ? Number(searchParams.get("maxSpice"))
        : undefined,
      minSpice: searchParams.get("minSpice")
        ? Number(searchParams.get("minSpice"))
        : undefined,
      includeUnsafeForDisplay: searchParams.get("includeUnsafe") !== "false",
    },
    {
      lat: user?.lat ?? coords.lat,
      lng: user?.lng ?? coords.lng,
      diet: user?.diet ?? "nonveg",
      allergens: user?.allergens ?? [],
    }
  );

  if (!menu) {
    return NextResponse.json(
      { error: { code: "RESTAURANT_NOT_FOUND", message: "Restaurant not found." } },
      { status: 404 }
    );
  }
  return NextResponse.json(menu);
}
