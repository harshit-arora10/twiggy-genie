import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { stepCountIs, streamText, type ModelMessage } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  DEFAULT_GEMINI_MODEL,
  buildGenieSystemPrompt,
  buildGenieTools,
} from "@/lib/agent";
import { resolveUserFromRequest } from "@/lib/auth";
import { viewCartForUser } from "@/lib/commerce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const chatBodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .min(1)
    .max(40),
});

export async function POST(request: Request) {
  const user = await resolveUserFromRequest(request);
  if (!user) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Please log in to chat with Genie." } },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const parsed = chatBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "INVALID_INPUT", message: "Messages array is required." } },
      { status: 400 }
    );
  }

  const apiKey =
    process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error: {
          code: "LLM_NOT_CONFIGURED",
          message:
            "GEMINI_API_KEY is not configured yet. Add your Google AI Studio key to .env.local (local) or Vercel Environment Variables (prod). You can still browse restaurants, test cart guardrails, and use /mcp right now!",
        },
      },
      { status: 503 }
    );
  }

  const google = createGoogleGenerativeAI({ apiKey });
  const system = await buildGenieSystemPrompt(user);
  const modelMessages: ModelMessage[] = parsed.data.messages.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // stream already closed
        }
      };

      try {
        const tools = buildGenieTools(user, (trace) => {
          send("tool_trace", trace);
        });

        const result = streamText({
          model: google(DEFAULT_GEMINI_MODEL),
          system,
          messages: modelMessages,
          tools,
          stopWhen: stepCountIs(8),
          temperature: 0.2,
        });

        for await (const part of result.fullStream) {
          if (part.type === "text-delta") {
            const delta =
              "text" in part
                ? part.text
                : "textDelta" in part
                  ? (part as { textDelta: string }).textDelta
                  : "";
            if (delta) send("text", { delta });
          } else if (part.type === "tool-call") {
            send("tool_call", {
              toolCallId: part.toolCallId,
              toolName: part.toolName,
              input: "input" in part ? part.input : undefined,
            });
          } else if (part.type === "tool-result") {
            const output = "output" in part ? part.output : undefined;
            send("tool_result", {
              toolCallId: part.toolCallId,
              toolName: part.toolName,
              output,
            });
            if (
              part.toolName === "place_order" &&
              output &&
              typeof output === "object" &&
              "ok" in output &&
              (output as { ok: boolean }).ok
            ) {
              const order = (output as { data?: { order?: unknown } }).data?.order;
              if (order) send("order_placed", order);
            }
          } else if (part.type === "error") {
            send("error", {
              message:
                part.error instanceof Error
                  ? part.error.message
                  : "Model streaming error",
            });
          }
        }

        // Always push fresh cart state at the end of every agent turn
        const cart = await viewCartForUser(user).catch(() => null);
        if (cart) send("cart_update", cart);
        send("done", { ok: true });
      } catch (err) {
        send("error", {
          message: err instanceof Error ? err.message : "Agent execution error",
        });
      } finally {
        try {
          controller.close();
        } catch {
          // ignore
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
