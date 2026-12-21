import { NextResponse } from "next/server";
import { issueBearerToken, resolveUserFromRequest } from "@/lib/auth";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const user = await resolveUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Please log in first." } },
        { status: 401 }
      );
    }
    const { token, expiresAt } = await issueBearerToken(user._id, "mcp-client", 7);
    return NextResponse.json({
      token,
      expiresAt: expiresAt.toISOString(),
      mcpEndpoint: "/mcp",
    });
  } catch (err) {
    return jsonError(err);
  }
}
