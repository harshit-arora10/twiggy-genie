import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  TOOL_DESCRIPTIONS,
  executeTwiggyTool,
  toolSchemas,
  type ToolName,
} from "./mcp-tools";
import type { UserDoc } from "./types";

const genericOutputSchema = {
  ok: z.boolean(),
  data: z.record(z.string(), z.unknown()).optional(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
      details: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
};

function toMcpResponse(result: Awaited<ReturnType<typeof executeTwiggyTool>>) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(result, null, 2),
      },
    ],
    structuredContent: result as unknown as Record<string, unknown>,
    isError: !result.ok,
  };
}

/**
 * Creates a fresh, isolated McpServer instance scoped strictly to one authenticated user.
 * Works cleanly in stateless Streamable HTTP mode on Vercel serverless.
 */
export function createTwiggyMcpServer(user: UserDoc): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  const register = (name: ToolName) => {
    const schema = toolSchemas[name];
    server.registerTool(
      name,
      {
        title: name.replace(/_/g, " "),
        description: TOOL_DESCRIPTIONS[name],
        inputSchema: schema.shape,
        outputSchema: genericOutputSchema,
      },
      async (args: Record<string, unknown>) => {
        const result = await executeTwiggyTool(user, name, args);
        return toMcpResponse(result);
      }
    );
  };

  // All 8 required contract tools + 2 multi-turn cart helpers
  register("search_restaurants");
  register("get_menu");
  register("add_to_cart");
  register("view_cart");
  register("preview_order");
  register("place_order");
  register("track_order");
  register("cancel_order");
  register("update_cart_item");
  register("clear_cart");

  return server;
}
