import { NextResponse } from "next/server";
import { getAllDishes, getAllRestaurants } from "@/lib/catalog";
import { isMongoConfigured } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "twiggy-genie",
    catalog: {
      restaurants: getAllRestaurants().length,
      dishes: getAllDishes().length,
    },
    config: {
      mongoConfigured: isMongoConfigured(),
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
      ),
    },
    endpoints: {
      mcp: "/mcp",
      evalToken: "/api/eval/token",
      chat: "/api/chat",
    },
  });
}
