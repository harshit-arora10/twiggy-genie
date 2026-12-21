import { NextResponse } from "next/server";
import { z } from "zod";
import { createEvalUserWithToken } from "@/lib/auth";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const evalTokenBodySchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional().default("veg"),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().optional().default("Bengaluru"),
  budget: z.number().positive().optional().default(500),
  name: z.string().optional(),
  address: z.string().optional(),
});

/**
 * Required evaluation contract:
 * POST /api/eval/token
 * Creates a fresh isolated user with the given profile and returns { token }.
 */
export async function POST(request: Request) {
  try {
    const raw = await request.json().catch(() => ({}));
    const parsed = evalTokenBodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_PROFILE",
            message: parsed.error.issues
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("; "),
          },
        },
        { status: 400 }
      );
    }

    const { user, token, expiresAt } = await createEvalUserWithToken(parsed.data);
    return NextResponse.json(
      {
        token,
        expiresAt,
        user,
        mcpEndpoint: "/mcp",
      },
      { status: 201 }
    );
  } catch (err) {
    return jsonError(err);
  }
}
