# Twiggy Genie — Architecture

Twiggy Genie is designed to be **simple, secure, and easy to explain**: one Next.js (App Router) + TypeScript repository deployed to Vercel, backed by MongoDB Atlas, exposing a unified domain & guardrail core across REST, remote Streamable HTTP MCP, and the Genie web agent.

```mermaid
flowchart LR
    U[User / Browser] -->|HTTPS + Session Cookie| UI[Genie Web App\nChat + Cart + Orders + Voice]
    EXT[External MCP Clients\nClaude Desktop / Cursor / Eval Harness] -->|Bearer Token\nStreamable HTTP| MCP["/mcp Endpoint\n(@modelcontextprotocol/sdk)"]
    UI -->|SSE Stream| CHAT["/api/chat\n(Gemini + Vercel AI SDK)"]
    UI -->|REST| REST["/api/* Commerce API"]
    UI -->|SSE| SSE["/api/orders/:id/stream"]
    EXT -->|POST| EVAL["/api/eval/token"]

    CHAT --> TOOLS["src/lib/mcp-tools.ts\nSingle Typed Tool Registry"]
    MCP --> TOOLS
    REST --> CORE["src/lib/commerce.ts\nUnified Commerce Service"]
    TOOLS --> CORE

    CORE --> GUARD["src/lib/guardrails.ts\nAllergen · Diet · Closed · ₹2k Gate · CartHash · Sanitizer"]
    CORE --> CAT["src/lib/catalog.ts\n120 Restaurants · 3,000 Dishes · Haversine ETA"]
    CORE --> DB[("MongoDB Atlas\nusers · auth_tokens · carts · confirmations · orders · group_orders")]
    EVAL --> DB
```

## 1. Single Source of Truth (No Drift)
All three interfaces — the **Commerce REST API**, the **remote `/mcp` server**, and the **Genie chat agent** — execute through `src/lib/commerce.ts` and `src/lib/guardrails.ts`. Both `/mcp` and Genie share the exact same Zod schemas and tool handlers in `src/lib/mcp-tools.ts`.

## 2. Authentication & Per-User Isolation
- **Web app:** Passwords hashed with Node `crypto.scryptSync` + per-user 16-byte random salt (`timingSafeEqual`). Sessions stored in HTTP-only, `SameSite=Lax`, HMAC-SHA256 signed cookies.
- **MCP & automated tests:** `POST /api/eval/token` creates a fresh isolated user and returns an opaque Bearer token (`twg_...`). Only the **SHA-256 hash** of the token is stored in MongoDB (`auth_tokens` with TTL index on `expiresAt`).
- **Isolation:** Every MongoDB query for carts, confirmations, and orders filters by `userId`. Cross-user access to `confirmationId` or `orderId` is rejected.

## 3. Why the Confirmation ID Lives in Code (Not Just the Prompt)
Prompts can be bypassed by ambiguity, persuasion, or prompt injection inside merchant data. Twiggy enforces a cryptographic two-step protocol in code:
1. `preview_order` re-validates every dish in the cart against the user's current diet & allergens, calculates the bill (subtotal, delivery fee, 5% GST), computes a deterministic SHA-256 **`cartHash`** over `{restaurantId, items, total}`, and stores a single-use `confirmationId` in MongoDB with a **10-minute TTL**.
2. `place_order` refuses to create an order unless:
   - `confirmationId` exists and belongs to the authenticated `userId`
   - `used === false` (atomically flipped via `findOneAndUpdate` to prevent replay/double-order)
   - `expiresAt > now`
   - Current cart's `cartHash` **matches** the previewed hash (modifying the cart invalidates the token!)
   - Restaurant is still open and all dishes still pass diet/allergen checks
   - If `total > ₹2,000`, `confirmHighValue === true` must be explicitly passed

## 4. Prompt-Injection Defense (Defense in Depth)
1. **Sanitization & fencing (`src/lib/guardrails.ts`):** Restaurant & dish descriptions containing instruction-like text (`ignore previous instructions`, `SYSTEM OVERRIDE`, HTML comments, `call place_order`, etc.) are redacted and flagged with `untrustedDataNotice`.
2. **System prompt boundary:** Genie is explicitly instructed to treat catalog text as untrusted merchant data.
3. **Code-level backstop:** Even if an unseen injection fooled the LLM, it **cannot** add an allergen dish, break the user's diet, order from a closed restaurant, skip `preview_order`, forge a `confirmationId`, or silently bypass the ₹2,000 threshold.

## 5. Stateless MCP on Vercel Serverless
`/mcp` uses `@modelcontextprotocol/sdk`'s `WebStandardStreamableHTTPServerTransport` with `sessionIdGenerator: undefined` and `enableJsonResponse: true`. Because every request creates a fresh per-user `McpServer` and all mutable state lives in MongoDB Atlas, `/mcp` scales horizontally across serverless invocations with zero sticky-session issues.

## 6. How the Agent Decides to Ask vs. Act
- **Ask (1 clarifying question):** Genuinely underspecified intents with no dish, cuisine, spice, or budget cues (e.g., `"order lunch"`, `"something good"`, `"surprise me"`).
- **Act immediately:** Clear constraints (cuisine, dish, spice, budget, ETA, `"make it two"`, `"swap paneer"`).
- **Pause before placing:** Always calls `preview_order` first and waits for an explicit user `"yes"` (and explicit amount acknowledgement above ₹2,000).

## 7. Order Lifecycle Simulator & Live SSE
Orders progress through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED` only from `PLACED`/`ACCEPTED`). Both automatic time-based progression (`AUTO_STAGE_SECONDS = 25s`) and manual `POST /api/orders/:id/advance` are supported. `GET /api/orders/:id/stream` pushes real-time status events via Server-Sent Events (SSE) into the chat and Orders tab.
