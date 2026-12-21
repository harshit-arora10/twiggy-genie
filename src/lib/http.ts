import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, signSessionValue } from "./auth-crypto";
import { CommerceError } from "./commerce";

export function jsonError(err: unknown, fallbackStatus = 500) {
  if (err instanceof CommerceError) {
    return NextResponse.json(
      { error: { code: err.code, message: err.message, details: err.details } },
      { status: err.status }
    );
  }
  const message = err instanceof Error ? err.message : "Unexpected server error";
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message } },
    { status: fallbackStatus }
  );
}

export function attachSessionCookie(res: NextResponse, userId: string): NextResponse {
  const signed = signSessionValue(userId);
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: signed,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
