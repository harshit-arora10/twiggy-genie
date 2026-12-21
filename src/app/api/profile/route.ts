import { NextResponse } from "next/server";
import { z } from "zod";
import {
  resolveUserFromRequest,
  toPublicUser,
  updateUserProfile,
} from "@/lib/auth";
import { getUserPreferenceMemory } from "@/lib/commerce";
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
    const preferenceMemory = await getUserPreferenceMemory(user);
    return NextResponse.json({ user: toPublicUser(user), preferenceMemory });
  } catch (err) {
    return jsonError(err);
  }
}

const patchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  address: z.string().max(200).optional(),
  city: z.string().optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().positive().max(20000).optional(),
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
        {
          error: {
            code: "INVALID_INPUT",
            message: parsed.error.issues.map((i) => i.message).join("; "),
          },
        },
        { status: 400 }
      );
    }
    const updated = await updateUserProfile(user._id, parsed.data);
    if (!updated) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "User not found." } },
        { status: 404 }
      );
    }
    return NextResponse.json({ user: toPublicUser(updated) });
  } catch (err) {
    return jsonError(err);
  }
}
