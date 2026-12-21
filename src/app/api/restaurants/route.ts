import { NextResponse } from "next/server";
import { normalizeCity, normalizeDiet, resolveUserFromRequest } from "@/lib/auth";
import { searchCatalog } from "@/lib/catalog";
import { CITY_COORDS } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const user = await resolveUserFromRequest(request);

  const cityParam = searchParams.get("city") ?? undefined;
  const city = cityParam === "all" ? "all" : normalizeCity(cityParam ?? user?.city);
  const coords =
    city === "all"
      ? CITY_COORDS[user?.city ?? "Bengaluru"]
      : CITY_COORDS[city];

  const dietParam = searchParams.get("diet");
  const diet = dietParam ? normalizeDiet(dietParam) : user?.diet ?? "nonveg";

  const results = searchCatalog(
    {
      query: searchParams.get("q") ?? undefined,
      cuisine: searchParams.get("cuisine") ?? undefined,
      diet,
      maxPrice: searchParams.get("maxPrice")
        ? Number(searchParams.get("maxPrice"))
        : undefined,
      minRating: searchParams.get("minRating")
        ? Number(searchParams.get("minRating"))
        : undefined,
      maxEtaMinutes: searchParams.get("maxEta")
        ? Number(searchParams.get("maxEta"))
        : undefined,
      city,
      onlyOpen: searchParams.get("onlyOpen") === "true",
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 20,
    },
    {
      lat: user?.lat ?? coords.lat,
      lng: user?.lng ?? coords.lng,
      city: city === "all" ? "all" : city,
      diet,
      allergens: user?.allergens ?? [],
    }
  );

  return NextResponse.json({
    city,
    count: results.length,
    restaurants: results,
  });
}
