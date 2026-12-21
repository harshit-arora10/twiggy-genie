import { NextResponse } from "next/server";
import { z } from "zod";
import { createUser, issueBearerToken, toPublicUser } from "@/lib/auth";
import { attachSessionCookie, jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, "Password must be at least 6 characters"),
  name: z.string().min(1).max(80),
  address: z.string().max(200).optional(),
  city: z.string().optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().positive().optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = signupSchema.safeParse(body);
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

    const user = await createUser(parsed.data);
    const { token } = await issueBearerToken(user._id, "web-signup", 7);
    const res = NextResponse.json(
      { user: toPublicUser(user), token },
      { status: 201 }
    );
    return attachSessionCookie(res, user._id);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Signup failed";
    const status = message.includes("already exists") ? 409 : 500;
    return jsonError(err, status);
  }
}
