import { resolveUserFromRequest } from "@/lib/auth";
import { trackOrderForUser } from "@/lib/commerce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Live order tracking pushed over Server-Sent Events (G3).
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await resolveUserFromRequest(request);
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { id } = await context.params;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      let closed = false;
      request.signal.addEventListener("abort", () => {
        closed = true;
      });

      let lastStatus = "";
      let ticks = 0;

      while (!closed && ticks < 40) {
        try {
          const order = await trackOrderForUser(user, id);
          if (order.status !== lastStatus) {
            lastStatus = order.status;
            send("status", order);
          } else {
            send("heartbeat", { status: order.status, ts: Date.now() });
          }
          if (order.status === "DELIVERED" || order.status === "CANCELLED") {
            send("done", order);
            break;
          }
        } catch (err) {
          send("error", {
            message: err instanceof Error ? err.message : "Tracking error",
          });
          break;
        }
        ticks++;
        await new Promise((r) => setTimeout(r, 4000));
      }

      if (!closed) {
        controller.close();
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
