import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateCredentials,
  issueBearerToken,
  toPublicUser,
} from "@/lib/auth";
import { attachSessionCookie, jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "INVALID_INPUT", message: "Valid email and password are required." } },
        { status: 400 }
      );
    }

    const user = await authenticateCredentials(
      parsed.data.email,
      parsed.data.password
    );
    if (!user) {
      return NextResponse.json(
        { error: { code: "INVALID_CREDENTIALS", message: "Incorrect email or password." } },
        { status: 401 }
      );
    }

    const { token } = await issueBearerToken(user._id, "web-login", 7);
    const res = NextResponse.json({ user: toPublicUser(user), token });
    return attachSessionCookie(res, user._id);
  } catch (err) {
    return jsonError(err);
  }
}
